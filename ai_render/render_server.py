"""
Roomify AI render server: redraws a room photo with new furniture.

Pipeline (Stable Diffusion XL on a GPU, e.g. Google Colab's free T4):
  1. (optional) clear the room: OWL-ViT finds furniture already in the photo,
     SDXL inpainting paints those areas as empty floor and wall
  2. depth map of the room with Depth Anything V2
  3. SDXL + ControlNet (depth) img2img: keeps the walls, window and camera
     angle from the depth map, and draws new furniture from the text prompt

Run:
  python render_server.py            # real models (needs a CUDA GPU, ~12 GB VRAM)
  python render_server.py --fake     # no models: returns a tinted preview, for testing the app flow

API (JSON):
  GET  /health -> {"status": "ready" | "loading" | "error", "mode": "sdxl" | "fake", "detail": ...}
  POST /render {image, prompt, negative_prompt, clear_furniture, strength, steps, seed}
       -> {"image": data URL (JPEG), "seconds": float, "seed": int, "cleared": bool}
"""

import argparse
import base64
import io
import os
import random
import threading
import time
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, ImageDraw, ImageFilter, ImageOps
from pydantic import BaseModel, Field

BASE_MODEL = os.environ.get("RENDER_BASE_MODEL", "stabilityai/stable-diffusion-xl-base-1.0")
CONTROLNET_MODEL = os.environ.get("RENDER_CONTROLNET_MODEL", "diffusers/controlnet-depth-sdxl-1.0-small")
VAE_MODEL = os.environ.get("RENDER_VAE_MODEL", "madebyollin/sdxl-vae-fp16-fix")
DEPTH_MODEL = os.environ.get("RENDER_DEPTH_MODEL", "depth-anything/Depth-Anything-V2-Small-hf")
DETECTOR_MODEL = os.environ.get("RENDER_DETECTOR_MODEL", "google/owlvit-base-patch32")
MAX_EDGE = int(os.environ.get("RENDER_MAX_EDGE", "1024"))
FURNITURE_QUERIES = [
    "a bed", "a sofa", "an armchair", "a chair", "a wardrobe", "a desk", "a table", "a bookshelf",
    "a cabinet", "a shelf", "a lamp", "a bag", "clothes", "a television",
]
CLEAR_PROMPT = "empty room, bare floor, plain wall, nothing on the floor, interior photo, natural light"

app = FastAPI(title="Roomify render server")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

STATE = {"status": "loading", "mode": "sdxl", "detail": None}
MODELS = {}
_render_lock = threading.Lock()  # one image at a time on one GPU


class RenderRequest(BaseModel):
    image: str = Field(description="Room photo as a data URL")
    prompt: str
    negative_prompt: str = "people, text, watermark, blurry, distorted, cartoon, lowres, deformed furniture"
    clear_furniture: bool = False
    strength: float = Field(default=0.75, ge=0.3, le=0.95)
    steps: int = Field(default=30, ge=10, le=60)
    seed: Optional[int] = None


# --------------------------------------------------------------------------- #
# Image helpers
# --------------------------------------------------------------------------- #
def decode(data_url: str) -> Image.Image:
    payload = data_url.split(",", 1)[1] if data_url.startswith("data:") else data_url
    try:
        image = Image.open(io.BytesIO(base64.b64decode(payload)))
        image = ImageOps.exif_transpose(image).convert("RGB")
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="The photo couldn't be read.") from exc
    return image


def encode(image: Image.Image) -> str:
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=90)
    return "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode()


def fit_size(image: Image.Image) -> Image.Image:
    """Scale so the long side is MAX_EDGE and both sides are multiples of 8 (SDXL needs that)."""
    scale = MAX_EDGE / max(image.size)
    w = max(512, int(image.width * scale) // 8 * 8)
    h = max(512, int(image.height * scale) // 8 * 8)
    return image.resize((w, h), Image.LANCZOS)


# --------------------------------------------------------------------------- #
# Fake mode: no GPU, used to test the app end to end
# --------------------------------------------------------------------------- #
def fake_render(request: RenderRequest) -> Image.Image:
    image = fit_size(decode(request.image))
    tint = Image.new("RGB", image.size, (196, 170, 130))
    out = Image.blend(image.filter(ImageFilter.GaussianBlur(2)), tint, 0.25 + request.strength * 0.2)
    draw = ImageDraw.Draw(out)
    draw.rectangle([0, out.height - 56, out.width, out.height], fill=(35, 39, 29))
    draw.text((18, out.height - 40), "Preview mode: no AI model loaded. Run the Colab notebook for real renders.",
              fill=(248, 244, 236))
    time.sleep(1.5)
    return out


# --------------------------------------------------------------------------- #
# Real models
# --------------------------------------------------------------------------- #
def load_models() -> None:
    try:
        import torch
        from diffusers import (AutoencoderKL, ControlNetModel, StableDiffusionXLControlNetImg2ImgPipeline,
                               StableDiffusionXLInpaintPipeline)
        from transformers import pipeline as hf_pipeline

        if not torch.cuda.is_available():
            raise RuntimeError("No CUDA GPU found. In Colab: Runtime > Change runtime type > T4 GPU.")
        dtype = torch.float16
        STATE["detail"] = "Loading depth model"
        MODELS["depth"] = hf_pipeline("depth-estimation", model=DEPTH_MODEL, device=0)
        STATE["detail"] = "Loading furniture detector"
        MODELS["detector"] = hf_pipeline("zero-shot-object-detection", model=DETECTOR_MODEL, device=0)
        STATE["detail"] = "Loading Stable Diffusion XL (about 7 GB, a few minutes the first time)"
        controlnet = ControlNetModel.from_pretrained(CONTROLNET_MODEL, torch_dtype=dtype)
        vae = AutoencoderKL.from_pretrained(VAE_MODEL, torch_dtype=dtype)
        pipe = StableDiffusionXLControlNetImg2ImgPipeline.from_pretrained(
            BASE_MODEL, controlnet=controlnet, vae=vae, torch_dtype=dtype, variant="fp16", use_safetensors=True,
        ).to("cuda")
        pipe.set_progress_bar_config(disable=True)
        MODELS["controlnet"] = pipe
        # Inpainting reuses the same weights, so it costs no extra memory.
        MODELS["inpaint"] = StableDiffusionXLInpaintPipeline(
            vae=pipe.vae, text_encoder=pipe.text_encoder, text_encoder_2=pipe.text_encoder_2,
            tokenizer=pipe.tokenizer, tokenizer_2=pipe.tokenizer_2, unet=pipe.unet, scheduler=pipe.scheduler,
        )
        MODELS["inpaint"].set_progress_bar_config(disable=True)
        MODELS["torch"] = torch
        STATE.update(status="ready", detail=None)
    except Exception as exc:  # noqa: BLE001
        STATE.update(status="error", detail=f"{exc.__class__.__name__}: {exc}")
        raise


def furniture_mask(image: Image.Image) -> Optional[Image.Image]:
    hits = MODELS["detector"](image, candidate_labels=FURNITURE_QUERIES)
    boxes = [h["box"] for h in hits if h["score"] >= 0.12]
    if not boxes:
        return None
    mask = Image.new("L", image.size, 0)
    draw = ImageDraw.Draw(mask)
    pad = int(max(image.size) * 0.03)
    for b in boxes:
        draw.rectangle([b["xmin"] - pad, b["ymin"] - pad, b["xmax"] + pad, b["ymax"] + pad], fill=255)
    return mask.filter(ImageFilter.GaussianBlur(pad // 2 or 1))


def depth_map(image: Image.Image) -> Image.Image:
    depth = MODELS["depth"](image)["depth"].convert("L").resize(image.size)
    return ImageOps.autocontrast(depth).convert("RGB")


def real_render(request: RenderRequest) -> tuple:
    torch = MODELS["torch"]
    image = fit_size(decode(request.image))
    generator = torch.Generator("cuda").manual_seed(request.seed)
    cleared = False

    if request.clear_furniture:
        mask = furniture_mask(image)
        if mask is not None:
            image = MODELS["inpaint"](
                prompt=CLEAR_PROMPT, negative_prompt="furniture, " + request.negative_prompt,
                image=image, mask_image=mask, width=image.width, height=image.height,
                strength=0.99, num_inference_steps=max(20, request.steps - 5), guidance_scale=7.0,
                generator=generator,
            ).images[0]
            cleared = True

    result = MODELS["controlnet"](
        prompt=request.prompt, negative_prompt=request.negative_prompt,
        image=image, control_image=depth_map(image), width=image.width, height=image.height,
        strength=request.strength, num_inference_steps=request.steps, guidance_scale=6.5,
        controlnet_conditioning_scale=0.6, generator=generator,
    ).images[0]
    return result, cleared


# --------------------------------------------------------------------------- #
# API
# --------------------------------------------------------------------------- #
@app.get("/health")
def health():
    return STATE


@app.post("/render")
def render(request: RenderRequest):
    if STATE["status"] != "ready":
        raise HTTPException(status_code=503, detail=STATE["detail"] or "The models are still loading.")
    request.seed = request.seed if request.seed is not None else random.randint(0, 2**31 - 1)
    started = time.time()
    with _render_lock:
        if STATE["mode"] == "fake":
            image, cleared = fake_render(request), False
        else:
            image, cleared = real_render(request)
    return {"image": encode(image), "seconds": round(time.time() - started, 1), "seed": request.seed,
            "cleared": cleared}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--fake", action="store_true", help="no models; return tinted previews")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8100")))
    args = parser.parse_args()

    if args.fake:
        STATE.update(status="ready", mode="fake", detail=None)
    else:
        threading.Thread(target=load_models, daemon=True).start()

    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=args.port)


if __name__ == "__main__":
    main()
