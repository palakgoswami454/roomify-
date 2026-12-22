"""
Roomify AI render server: draws the plan's furniture into a photo of the room,
keeping the room itself exactly as photographed.

How a picture is made
  1. The photo is segmented (SegFormer, ADE20K classes): walls, floor, ceiling,
     windows, doors and furniture.
  2. Optional: furniture already in the room is removed with LaMa, a model made
     for erasing objects (windows, doors and the ceiling are never touched).
  3. The floor shape the user lined up gives the camera (room_geometry.py), so
     every piece of the floor plan gets an outline in the photo at its real
     size and position, in perspective.
  4. Each piece is painted inside its own outline only, back to front, with
     SDXL inpainting. Everything outside the outlines is copied from the
     photo pixel for pixel, and windows, doors and the ceiling are never painted.

Run:
  python render_server.py            # real models (CUDA GPU, e.g. Colab's free T4)
  python render_server.py --fake     # no models: flat coloured shapes, for testing the app flow

API (JSON, CORS open so the Roomify site can call it directly):
  GET  /health                 {"status": "ready" | "loading" | "error", "mode": "sdxl" | "fake", "detail"}
  POST /analyze  {image}       -> {"quad": [[x, y] x4] (0-1 image coords), "detected": bool}
  POST /preview  Scene         -> {"guide", "placed", "skipped", "camera", "warnings"}   (fast, no AI)
  POST /jobs     Scene         -> {"id"}                                                (starts a picture)
  GET  /jobs/{id}              -> {"status": "queued" | "running" | "done" | "error", "progress", "step",
                                   "steps", "result": {"image", "guide", "placed", "skipped", "camera",
                                   "warnings", "cleared", "seconds", "seed"}, "error"}
Pictures take a minute or more, longer than a tunnel lets one request stay open,
so they run as jobs that the site polls.
"""

import argparse
import base64
import hashlib
import io
import os
import queue
import random
import threading
import time
import uuid
from collections import OrderedDict
from typing import Dict, List, Optional

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, ImageDraw, ImageFilter, ImageOps
from pydantic import BaseModel, Field, field_validator

import room_geometry as rg

INPAINT_MODEL = os.environ.get("RENDER_INPAINT_MODEL", "diffusers/stable-diffusion-xl-1.0-inpainting-0.1")
VAE_MODEL = os.environ.get("RENDER_VAE_MODEL", "madebyollin/sdxl-vae-fp16-fix")
SEG_MODEL = os.environ.get("RENDER_SEG_MODEL", "nvidia/segformer-b5-finetuned-ade-640-640")
LAMA_URL = os.environ.get(
    "RENDER_LAMA_URL", "https://github.com/enesmsahin/simple-lama-inpainting/releases/download/v0.1.0/big-lama.pt")
MAX_EDGE = int(os.environ.get("RENDER_MAX_EDGE", "1280"))   # the Roomify site stores photos at 1280 px
CROP_EDGE = int(os.environ.get("RENDER_CROP_EDGE", "1024"))  # SDXL works best near 1024 px

# ADE20K class names (as SegFormer spells them, lower-cased and trimmed).
PROTECTED = {"windowpane", "window", "door", "screen door", "double door", "ceiling", "curtain", "blind",
             "radiator", "fireplace", "chandelier", "sconce", "skylight"}
FLOOR = {"floor", "rug"}
FURNITURE = {"bed", "cabinet", "table", "chair", "sofa", "shelf", "armchair", "seat", "desk", "wardrobe", "lamp",
             "cushion", "box", "chest of drawers", "bookcase", "coffee table", "bench", "swivel chair",
             "television receiver", "ottoman", "stool", "basket", "bag", "pillow", "plant", "flower", "vase",
             "case", "buffet", "monitor", "computer", "crt screen", "blanket", "apparel", "towel", "plaything",
             "book", "pot", "fan", "counter", "kitchen island", "pool table", "cradle", "bottle", "tray"}
NEGATIVE = ("people, person, text, watermark, logo, blurry, distorted, deformed, cartoon, lowres, extra objects, "
            "duplicate, floating, cut off, wall art, window")
CLEAR_PROMPT = "empty room, bare floor, plain wall, nothing on the floor, interior photo, natural light"

app = FastAPI(title="Roomify render server")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

STATE = {"status": "loading", "mode": "sdxl", "detail": None}
MODELS: Dict[str, object] = {}
_gpu_lock = threading.Lock()  # one model call at a time on one GPU


# --------------------------------------------------------------------------- #
# Requests
# --------------------------------------------------------------------------- #
class ImageRequest(BaseModel):
    image: str = Field(min_length=100, description="Room photo as a data URL")


class Piece(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    label: str = Field(default="", max_length=80)
    prompt: str = Field(min_length=3, max_length=400)
    footprint: List[List[float]] = Field(min_length=3, max_length=16, description="[[u, v], ...] in cm")
    height_cm: float = Field(default=80, gt=0, le=400)
    flat: bool = False


class Room(BaseModel):
    width_cm: float = Field(gt=50, le=3000, description="Back wall length (u)")
    depth_cm: float = Field(gt=50, le=3000, description="Back wall to opposite wall (v)")


class Scene(ImageRequest):
    room: Room
    quad: List[List[float]] = Field(min_length=4, max_length=4, description="BL, BR, FR, FL in 0-1 image coords")
    pieces: List[Piece] = Field(min_length=1, max_length=30)
    fov: float = Field(default=rg.DEFAULT_FOV_DEG, ge=30, le=120)
    clear_furniture: bool = False
    style_prompt: str = Field(default="", max_length=300)
    negative_prompt: str = Field(default=NEGATIVE, max_length=500)
    steps: int = Field(default=20, ge=8, le=40)
    seed: Optional[int] = None

    @field_validator("quad")
    @classmethod
    def _quad_points(cls, quad):
        if any(len(p) != 2 or not (-3 <= p[0] <= 4 and -3 <= p[1] <= 4) for p in quad):
            raise ValueError("Each floor point needs x and y near the photo.")
        return quad


# --------------------------------------------------------------------------- #
# Images
# --------------------------------------------------------------------------- #
def decode(data_url: str) -> Image.Image:
    payload = data_url.split(",", 1)[1] if data_url.startswith("data:") else data_url
    try:
        image = Image.open(io.BytesIO(base64.b64decode(payload)))
        image = ImageOps.exif_transpose(image).convert("RGB")
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="The photo couldn't be read.") from exc
    if max(image.size) > MAX_EDGE:
        scale = MAX_EDGE / max(image.size)
        image = image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS)
    return image


def encode(image: Image.Image, quality: int = 94) -> str:
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=quality)
    return "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode()


class PhotoCache:
    """Per photo: the decoded image, its segmentation and the cleared version (shared by layout options)."""

    def __init__(self, size: int = 4):
        self.items: "OrderedDict[str, Dict]" = OrderedDict()
        self.size = size
        self.lock = threading.Lock()

    def get(self, data_url: str) -> Dict:
        key = hashlib.sha1(data_url.encode()).hexdigest()
        with self.lock:
            if key in self.items:
                self.items.move_to_end(key)
                return self.items[key]
            entry = {"image": decode(data_url), "labels": None, "cleared": None}
            self.items[key] = entry
            while len(self.items) > self.size:
                self.items.popitem(last=False)
            return entry


PHOTOS = PhotoCache()


# --------------------------------------------------------------------------- #
# Segmentation
# --------------------------------------------------------------------------- #
def segment(image: Image.Image) -> Optional[np.ndarray]:
    """ADE20K class id per pixel, or None without the model (fake mode)."""
    if "seg" not in MODELS:
        return None
    torch = MODELS["torch"]
    processor, model = MODELS["seg_processor"], MODELS["seg"]
    with _gpu_lock, torch.inference_mode():
        inputs = processor(images=image, return_tensors="pt").to("cuda")
        logits = model(**inputs).logits
        logits = torch.nn.functional.interpolate(logits, size=(image.height, image.width), mode="bilinear",
                                                 align_corners=False)
        return logits.argmax(dim=1)[0].cpu().numpy()


def class_mask(labels: Optional[np.ndarray], names: set, shape) -> np.ndarray:
    if labels is None:
        return np.zeros(shape, bool)
    ids = [i for i, name in MODELS["seg_names"].items() if name in names]
    return np.isin(labels, ids)


def labels_for(entry: Dict) -> Optional[np.ndarray]:
    if entry["labels"] is None and "seg" in MODELS:
        entry["labels"] = segment(entry["image"])
    return entry["labels"]


def protected_mask(entry: Dict) -> np.ndarray:
    image = entry["image"]
    mask = class_mask(labels_for(entry), PROTECTED, (image.height, image.width))
    # A little margin so window and door frames stay crisp.
    grow = max(1, image.width // 300)
    return np.array(Image.fromarray(mask.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(grow * 2 + 1))) > 0


# --------------------------------------------------------------------------- #
# Models
# --------------------------------------------------------------------------- #
def load_lama(torch):
    path = os.path.join(torch.hub.get_dir(), "checkpoints", "big-lama.pt")
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        torch.hub.download_url_to_file(LAMA_URL, path, progress=False)
    return torch.jit.load(path, map_location="cuda").eval()


def lama_inpaint(image: Image.Image, mask: np.ndarray) -> Image.Image:
    torch = MODELS["torch"]
    img = np.asarray(image, dtype=np.float32).transpose(2, 0, 1) / 255.0
    msk = mask.astype(np.float32)[None]
    h, w = img.shape[1:]
    ph, pw = (8 - h % 8) % 8, (8 - w % 8) % 8
    img = np.pad(img, ((0, 0), (0, ph), (0, pw)), mode="symmetric")
    msk = np.pad(msk, ((0, 0), (0, ph), (0, pw)), mode="symmetric")
    with _gpu_lock, torch.inference_mode():
        out = MODELS["lama"](torch.from_numpy(img)[None].cuda(), torch.from_numpy((msk > 0).astype(np.float32))[None].cuda())
        out = out[0].permute(1, 2, 0).cpu().numpy()[:h, :w]
    return Image.fromarray(np.clip(out * 255, 0, 255).astype(np.uint8))


def load_models() -> None:
    try:
        import torch
        from diffusers import AutoencoderKL, AutoPipelineForInpainting
        from transformers import AutoImageProcessor, AutoModelForSemanticSegmentation

        if not torch.cuda.is_available():
            raise RuntimeError("No CUDA GPU found. In Colab: Runtime > Change runtime type > T4 GPU.")
        MODELS["torch"] = torch
        STATE["detail"] = "Loading the room segmentation model"
        MODELS["seg_processor"] = AutoImageProcessor.from_pretrained(SEG_MODEL)
        MODELS["seg"] = AutoModelForSemanticSegmentation.from_pretrained(SEG_MODEL).to("cuda").eval()
        MODELS["seg_names"] = {int(i): str(n).strip().lower() for i, n in MODELS["seg"].config.id2label.items()}

        STATE["detail"] = "Loading the furniture remover (LaMa)"
        try:
            MODELS["lama"] = load_lama(torch)
        except Exception as exc:  # noqa: BLE001  (clearing falls back to SDXL)
            print("LaMa unavailable, clearing will use SDXL:", exc)

        STATE["detail"] = "Loading Stable Diffusion XL inpainting (about 7 GB, a few minutes the first time)"
        vae = AutoencoderKL.from_pretrained(VAE_MODEL, torch_dtype=torch.float16)
        try:
            pipe = AutoPipelineForInpainting.from_pretrained(INPAINT_MODEL, vae=vae, torch_dtype=torch.float16,
                                                             variant="fp16", use_safetensors=True)
        except (OSError, ValueError):
            pipe = AutoPipelineForInpainting.from_pretrained(INPAINT_MODEL, vae=vae, torch_dtype=torch.float16,
                                                             use_safetensors=True)
        pipe = pipe.to("cuda")
        pipe.set_progress_bar_config(disable=True)
        MODELS["inpaint"] = pipe
        STATE.update(status="ready", detail=None)
    except Exception as exc:  # noqa: BLE001
        STATE.update(status="error", detail=f"{exc.__class__.__name__}: {exc}")
        raise


def sdxl_inpaint(image: Image.Image, mask: Image.Image, prompt: str, negative: str, steps: int, seed: int) -> Image.Image:
    """Inpaint a crop at SDXL's preferred size and return it at the crop's size."""
    torch = MODELS["torch"]
    long_side = CROP_EDGE if max(image.size) >= 512 else 768
    scale = long_side / max(image.size)
    size = (max(512, round(image.width * scale / 8) * 8), max(512, round(image.height * scale / 8) * 8))
    with _gpu_lock:
        out = MODELS["inpaint"](
            prompt=prompt, negative_prompt=negative,
            image=image.resize(size, Image.LANCZOS), mask_image=mask.resize(size, Image.LANCZOS),
            width=size[0], height=size[1], strength=0.99, num_inference_steps=steps, guidance_scale=7.5,
            generator=torch.Generator("cuda").manual_seed(seed),
        ).images[0]
    return out.resize(image.size, Image.LANCZOS)


# --------------------------------------------------------------------------- #
# Clearing and painting
# --------------------------------------------------------------------------- #
def blend(base: Image.Image, new: Image.Image, alpha: np.ndarray) -> Image.Image:
    a = alpha[..., None].astype(np.float32)
    out = np.asarray(new, np.float32) * a + np.asarray(base, np.float32) * (1 - a)
    return Image.fromarray(np.clip(out + 0.5, 0, 255).astype(np.uint8))


def soft_alpha(mask: np.ndarray, radius: int, keep: np.ndarray) -> np.ndarray:
    """Feathered 0-1 alpha that is exactly 0 on `keep` pixels and well outside the mask."""
    img = Image.fromarray(mask.astype(np.uint8) * 255)
    img = img.filter(ImageFilter.MaxFilter(radius * 2 + 1)).filter(ImageFilter.GaussianBlur(radius))
    alpha = np.asarray(img, np.float32) / 255.0
    alpha[alpha < 0.02] = 0.0
    alpha[keep] = 0.0
    return alpha


def cleared_photo(entry: Dict, protect: np.ndarray) -> Optional[Image.Image]:
    """The photo with its furniture removed (cached), or None if there's nothing to remove."""
    if entry["cleared"] is False:
        return None
    if entry["cleared"] is not None:
        return entry["cleared"]
    image = entry["image"]
    furniture = class_mask(labels_for(entry), FURNITURE, (image.height, image.width))
    if furniture.mean() < 0.003:
        entry["cleared"] = False
        return None
    grow = max(4, int(max(image.size) * 0.012))
    mask = np.array(Image.fromarray(furniture.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(grow * 2 + 1))) > 0
    mask &= ~protect
    if "lama" in MODELS:
        filled = lama_inpaint(image, mask)
    else:
        filled = sdxl_inpaint(image, Image.fromarray(mask.astype(np.uint8) * 255), CLEAR_PROMPT,
                              "furniture, objects, " + NEGATIVE, 25, 1234)
    entry["cleared"] = blend(image, filled, soft_alpha(mask, 2, protect))
    return entry["cleared"]


def crop_box(mask: np.ndarray, pad_share: float = 0.35) -> tuple:
    ys, xs = np.where(mask)
    x1, x2, y1, y2 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    pad = int(max(x2 - x1, y2 - y1) * pad_share) + 16
    h, w = mask.shape
    return max(0, x1 - pad), max(0, y1 - pad), min(w, x2 + pad), min(h, y2 + pad)


def fake_paint(crop: Image.Image, mask: Image.Image, piece: Piece) -> Image.Image:
    shade = int(hashlib.md5(piece.id.encode()).hexdigest()[:6], 16)
    colour = (120 + shade % 100, 100 + (shade >> 8) % 90, 80 + (shade >> 16) % 80)
    out = crop.copy()
    out.paste(Image.new("RGB", crop.size, colour), (0, 0), mask)
    return out


def paint_piece(image: Image.Image, outline: rg.Outline, piece: Piece, protect: np.ndarray, style: str,
                negative: str, steps: int, seed: int) -> Image.Image:
    region = np.asarray(rg.polygon_mask(image.size, outline.polygon)) > 0
    region &= ~protect
    if region.sum() < 60:
        return image
    x1, y1, x2, y2 = crop_box(region)
    crop = image.crop((x1, y1, x2, y2))
    local = region[y1:y2, x1:x2]
    grow = max(2, int(max(image.size) * 0.006))
    gen_mask = Image.fromarray(local.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(grow * 2 + 1))
    if "inpaint" in MODELS:
        where = "lying flat on the floor, seen at an angle" if piece.flat else "standing on the floor"
        prompt = f"{piece.prompt}, {where}, {style}, photorealistic interior photo, matching the room's light and perspective"
        painted = sdxl_inpaint(crop, gen_mask, prompt, negative, steps, seed)
    else:
        painted = fake_paint(crop, Image.fromarray(local.astype(np.uint8) * 255), piece)
    alpha = soft_alpha(local, max(1, grow // 2), protect[y1:y2, x1:x2])
    out = image.copy()
    out.paste(blend(crop, painted, alpha), (x1, y1))
    return out


# --------------------------------------------------------------------------- #
# Scenes
# --------------------------------------------------------------------------- #
def scene_camera(scene: Scene, image: Image.Image) -> rg.FloorCamera:
    try:
        return rg.FloorCamera.from_quad(rg.to_pixels(scene.quad, image.width, image.height),
                                        image.width, image.height, scene.room.width_cm, scene.fov)
    except rg.GeometryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def layout_of(scene: Scene, cam: rg.FloorCamera):
    pieces = [p.model_dump() for p in scene.pieces]
    outlines, skipped = rg.layout_outlines(cam, pieces)
    return outlines, skipped


def guide_for(scene: Scene, image: Image.Image, cam: rg.FloorCamera, outlines) -> Image.Image:
    labels = {p.id: p.label or p.id for p in scene.pieces}
    return rg.draw_guide(image, cam, outlines, labels, scene.room.depth_cm)


def camera_info(cam: rg.FloorCamera) -> Dict:
    return {k: round(v, 1) for k, v in cam.camera_position().items()}


def render_scene(scene: Scene, job: Dict) -> Dict:
    started = time.time()
    entry = PHOTOS.get(scene.image)
    image = entry["image"]
    cam = scene_camera(scene, image)
    outlines, skipped = layout_of(scene, cam)
    if not outlines:
        raise HTTPException(status_code=400, detail="None of the pieces land inside the photo. Check the floor shape.")
    seed = scene.seed if scene.seed is not None else random.randint(0, 2**31 - 1)
    pieces = {p.id: p for p in scene.pieces}
    job.update(steps=len(outlines) + 2, step=0)

    job.update(progress="Reading the room", step=1)
    protect = protected_mask(entry)
    base, cleared = image, False
    if scene.clear_furniture:
        job.update(progress="Clearing the furniture already in the room")
        found = cleared_photo(entry, protect)
        if found is not None:
            base, cleared = found, True
    job["step"] = 2

    result = base
    for i, outline in enumerate(outlines):
        piece = pieces[outline.id]
        job.update(progress=f"Drawing the {(piece.label or 'piece').lower()} ({i + 1} of {len(outlines)})", step=2 + i)
        result = paint_piece(result, outline, piece, protect, scene.style_prompt, scene.negative_prompt,
                             scene.steps, seed + i)
        if STATE["mode"] == "fake":
            time.sleep(0.4)
    job["step"] = job["steps"]
    return {
        "image": encode(result),
        "guide": encode(guide_for(scene, image, cam, outlines), quality=85),
        "placed": [o.id for o in outlines],
        "skipped": skipped,
        "camera": camera_info(cam),
        "warnings": cam.warnings,
        "cleared": cleared,
        "seconds": round(time.time() - started, 1),
        "seed": seed,
    }


# --------------------------------------------------------------------------- #
# Jobs
# --------------------------------------------------------------------------- #
JOBS: "OrderedDict[str, Dict]" = OrderedDict()
JOB_QUEUE: "queue.Queue[tuple]" = queue.Queue()
_jobs_lock = threading.Lock()


def worker() -> None:
    while True:
        job_id, scene = JOB_QUEUE.get()
        job = JOBS.get(job_id)
        if job is None:
            continue
        job.update(status="running", progress="Starting")
        try:
            job["result"] = render_scene(scene, job)
            job.update(status="done", progress="Done")
        except HTTPException as exc:
            job.update(status="error", error=str(exc.detail))
        except Exception as exc:  # noqa: BLE001
            job.update(status="error", error=f"The picture failed: {exc.__class__.__name__}: {exc}")
        finally:
            job["finished"] = time.time()


def public_job(job: Dict) -> Dict:
    position = None
    if job["status"] == "queued":
        queued = [j["id"] for j in JOBS.values() if j["status"] == "queued"]
        position = queued.index(job["id"]) + 1 if job["id"] in queued else None
    return {k: job.get(k) for k in ("id", "status", "progress", "step", "steps", "result", "error")} | {
        "queue_position": position}


# --------------------------------------------------------------------------- #
# API
# --------------------------------------------------------------------------- #
def require_ready():
    if STATE["status"] != "ready":
        raise HTTPException(status_code=503, detail=STATE["detail"] or "The models are still loading.")


@app.get("/health")
def health():
    return {**STATE, "clearing": "lama" if "lama" in MODELS else ("sdxl" if "inpaint" in MODELS else "preview")}


@app.post("/analyze")
def analyze(request: ImageRequest):
    """Guess the floor shape from the photo (the user can adjust it)."""
    require_ready()
    entry = PHOTOS.get(request.image)
    image = entry["image"]
    labels = labels_for(entry)
    quad = None
    if labels is not None:
        quad = rg.quad_from_floor_mask(class_mask(labels, FLOOR, (image.height, image.width)))
    return {"quad": quad or rg.default_quad(), "detected": quad is not None, "width": image.width,
            "height": image.height}


@app.post("/preview")
def preview(scene: Scene):
    """Where each piece will go, drawn on the photo. No AI, so it's instant."""
    entry = PHOTOS.get(scene.image)
    image = entry["image"]
    cam = scene_camera(scene, image)
    outlines, skipped = layout_of(scene, cam)
    return {"guide": encode(guide_for(scene, image, cam, outlines), quality=85),
            "placed": [o.id for o in outlines], "skipped": skipped, "camera": camera_info(cam),
            "warnings": cam.warnings}


@app.post("/jobs")
def create_job(scene: Scene):
    require_ready()
    image = PHOTOS.get(scene.image)["image"]
    scene_camera(scene, image)  # reject an impossible floor shape now, not after waiting in the queue
    job_id = uuid.uuid4().hex[:12]
    with _jobs_lock:
        now = time.time()
        for old in [k for k, j in JOBS.items() if j.get("finished") and now - j["finished"] > 1800]:
            JOBS.pop(old, None)
        JOBS[job_id] = {"id": job_id, "status": "queued", "progress": "Waiting for the GPU", "step": 0,
                        "steps": len(scene.pieces) + 2, "result": None, "error": None, "created": now}
    JOB_QUEUE.put((job_id, scene))
    return {"id": job_id}


@app.get("/jobs/{job_id}")
def get_job(job_id: str):
    job = JOBS.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="That picture isn't on this server any more. "
                                                    "The notebook may have restarted; draw it again.")
    return public_job(job)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--fake", action="store_true", help="no models; flat coloured shapes")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8100")))
    args = parser.parse_args()

    threading.Thread(target=worker, daemon=True).start()
    if args.fake:
        STATE.update(status="ready", mode="fake", detail=None)
    else:
        threading.Thread(target=load_models, daemon=True).start()

    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=args.port)


if __name__ == "__main__":
    main()
