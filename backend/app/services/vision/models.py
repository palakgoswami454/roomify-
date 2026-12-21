"""
Optional ML models for room photos (CPU is fine; first use downloads them).

  * CLIP (openai/clip-vit-base-patch32): zero-shot room type and style
  * OWL-ViT (google/owlvit-base-patch32): zero-shot detection of furniture
    already in the room

Install with:  pip install -r requirements-ml.txt
Turn off with: set the environment variable ROOMIFY_ML=off

If the packages are missing, `available()` is False and the rest of the app
works exactly as before.
"""

import importlib.util
import os
import threading
from typing import Dict, List, Optional

from PIL import Image

CLIP_MODEL = os.environ.get("ROOMIFY_CLIP_MODEL", "openai/clip-vit-base-patch32")
DETECTOR_MODEL = os.environ.get("ROOMIFY_DETECTOR_MODEL", "google/owlvit-base-patch32")

ROOM_PROMPTS = {
    "bedroom": "a photo of a bedroom",
    "living_room": "a photo of a living room",
    "study_room": "a photo of a study room or home office",
}

STYLE_PROMPTS = {
    "minimalist": "a minimalist interior with clean lines and few objects",
    "japandi": "a japandi interior with light wood, linen and calm neutral tones",
    "bohemian": "a bohemian interior with plants, rattan and colourful patterned textiles",
    "modern": "a modern interior with sleek dark surfaces and metal",
    "luxury": "a luxurious interior with velvet, marble and brass",
    "cozy": "a cozy interior with warm wood, soft throws and warm lighting",
}

# Text queries for the detector, mapped to Roomify furniture categories.
FURNITURE_QUERIES = {
    "a bed": "bed",
    "a sofa": "sofa",
    "an armchair": "armchair",
    "a wardrobe": "wardrobe",
    "a study desk": "desk",
    "an office chair": "office_chair",
    "a bookshelf": "bookshelf",
    "a coffee table": "coffee_table",
    "a tv cabinet": "tv_unit",
    "a bedside table": "nightstand",
    "a chest of drawers": "dresser",
    "a floor lamp": "floor_lamp",
    "a rug on the floor": "rug",
    "a potted plant": "planter",
}
DETECTION_THRESHOLD = float(os.environ.get("ROOMIFY_DETECTION_THRESHOLD", "0.15"))

_lock = threading.Lock()
_pipelines: Dict[str, object] = {}


def available() -> bool:
    if os.environ.get("ROOMIFY_ML", "on").lower() in ("off", "0", "false", "no"):
        return False
    return all(importlib.util.find_spec(m) is not None for m in ("torch", "transformers"))


def _pipeline(task: str, model: str):
    """Load a Hugging Face pipeline once and reuse it (thread-safe)."""
    with _lock:
        if task not in _pipelines:
            from transformers import pipeline  # imported lazily: heavy and optional

            _pipelines[task] = pipeline(task, model=model, device=-1)
        return _pipelines[task]


def _zero_shot(image: Image.Image, prompts: Dict[str, str]) -> Dict[str, float]:
    classifier = _pipeline("zero-shot-image-classification", CLIP_MODEL)
    labels = list(prompts.values())
    results = classifier(image, candidate_labels=labels)
    by_label = {r["label"]: float(r["score"]) for r in results}
    return {key: round(by_label.get(text, 0.0), 4) for key, text in prompts.items()}


def classify_room(image: Image.Image) -> Dict:
    scores = _zero_shot(image, ROOM_PROMPTS)
    best = max(scores, key=scores.get)
    return {"id": best, "confidence": scores[best], "scores": scores}


def classify_style(image: Image.Image) -> Dict:
    scores = _zero_shot(image, STYLE_PROMPTS)
    best = max(scores, key=scores.get)
    return {"id": best, "confidence": scores[best], "scores": scores}


def detect_furniture(image: Image.Image) -> List[Dict]:
    """Furniture already visible in the photo: best box per category above the threshold."""
    detector = _pipeline("zero-shot-object-detection", DETECTOR_MODEL)
    width, height = image.size
    found: Dict[str, Dict] = {}
    for hit in detector(image, candidate_labels=list(FURNITURE_QUERIES)):
        score = float(hit["score"])
        category = FURNITURE_QUERIES.get(hit["label"])
        if category is None or score < DETECTION_THRESHOLD:
            continue
        if category not in found or score > found[category]["confidence"]:
            box = hit["box"]
            found[category] = {
                "category": category,
                "confidence": round(score, 4),
                # Box as fractions of the photo, so the frontend can draw it at any size.
                "box": {
                    "x": round(box["xmin"] / width, 4),
                    "y": round(box["ymin"] / height, 4),
                    "w": round((box["xmax"] - box["xmin"]) / width, 4),
                    "h": round((box["ymax"] - box["ymin"]) / height, 4),
                },
            }
    return sorted(found.values(), key=lambda d: d["confidence"], reverse=True)


def warm_up() -> None:
    """Download and load both models (used by scripts/download_models.py)."""
    _pipeline("zero-shot-image-classification", CLIP_MODEL)
    _pipeline("zero-shot-object-detection", DETECTOR_MODEL)


def model_names() -> Optional[Dict[str, str]]:
    return {"classifier": CLIP_MODEL, "detector": DETECTOR_MODEL} if available() else None
