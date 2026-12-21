"""Combine palette analysis and the optional ML models into one result."""

import base64
import binascii
import io
import logging
from typing import Dict

from PIL import Image, UnidentifiedImageError

from app.services.vision import models
from app.services.vision.palette import describe_tone, extract_palette

log = logging.getLogger("roomify.vision")

MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_EDGE = 1024


class PhotoError(ValueError):
    """The uploaded photo can't be read."""


def decode_data_url(data_url: str) -> Image.Image:
    """Accept a data URL (data:image/jpeg;base64,...) or bare base64."""
    payload = data_url.split(",", 1)[1] if data_url.startswith("data:") else data_url
    try:
        raw = base64.b64decode(payload, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise PhotoError("The photo data is not valid base64.") from exc
    if len(raw) > MAX_IMAGE_BYTES:
        raise PhotoError("The photo is larger than 8 MB.")
    try:
        image = Image.open(io.BytesIO(raw))
        image.load()
    except (UnidentifiedImageError, OSError) as exc:
        raise PhotoError("That file isn't a readable image.") from exc
    image = image.convert("RGB")
    image.thumbnail((MAX_EDGE, MAX_EDGE))
    return image


def analyze_photo(image: Image.Image) -> Dict:
    palette = extract_palette(image)
    result = {
        "palette": palette,
        "tone": describe_tone(palette),
        "ml_available": models.available(),
        "room_type": None,
        "style": None,
        "detected": None,
        "message": None,
    }
    if not result["ml_available"]:
        result["message"] = (
            "Room-type and furniture detection are off. To turn them on, run "
            "`pip install -r requirements-ml.txt` in the backend folder and restart the API."
        )
        return result
    try:
        result["room_type"] = models.classify_room(image)
        result["style"] = models.classify_style(image)
        result["detected"] = models.detect_furniture(image)
        result["models"] = models.model_names()
    except Exception as exc:  # noqa: BLE001 - model download/load problems must not break setup
        log.exception("Photo models failed")
        result["ml_available"] = False
        result["message"] = f"The photo models couldn't run ({exc.__class__.__name__}). Colours were still read."
    return result
