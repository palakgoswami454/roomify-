"""
AI room render: turn the floor plan into a scene for the render server
(ai_render/render_server.py, usually running on Google Colab).

The browser sends the scene to the render server itself (pictures take a
minute or more, longer than a hosted API request may stay open). This module
does the part that needs the catalogue's vocabulary:

  * converts floor-plan positions into the photo's frame ("view" coordinates):
      u: along the back wall (the wall the photo faces), left to right as seen in the photo
      v: from the back wall towards the camera
  * gives every piece its real height and a short description for the AI
"""

import math
import re
from typing import Dict, List, Tuple

from app.core.config import CATEGORIES, ROOM_TYPES, STYLES

STYLE_WORDS = {
    "minimalist": "minimalist style, clean lines, pale oak and white",
    "japandi": "japandi style, light ash wood, linen, calm neutral tones",
    "bohemian": "bohemian style, rattan, layered patterned textiles, warm earthy colours",
    "modern": "modern style, sleek, walnut and matte black metal",
    "luxury": "luxurious style, velvet, marble, brushed brass",
    "cozy": "cozy style, warm wood, soft boucle, warm tones",
}

NEGATIVE_PROMPT = ("people, person, text, watermark, logo, blurry, distorted, deformed, cartoon, lowres, "
                   "extra objects, duplicate, floating, cut off, wall art, window")

# Typical heights when a product doesn't list one (cm).
DEFAULT_HEIGHT_CM = {
    "sofa": 85, "armchair": 80, "coffee_table": 45, "tv_unit": 55, "side_table": 55, "bed": 100,
    "wardrobe": 200, "nightstand": 55, "dresser": 85, "desk": 75, "office_chair": 100, "bookshelf": 180,
    "floor_lamp": 160, "rug": 1, "planter": 90,
}

_DIMENSIONS = re.compile(r"\b\d+\s*[x×]\s*\d+(\s*[x×]\s*\d+)?\s*(cm)?\b", re.IGNORECASE)


def to_view(x: float, y: float, facing: str, length: float, width: float) -> Tuple[float, float]:
    """Floor-plan point (x along the room's length, y top to bottom) -> (u, v) as seen in the photo."""
    if facing == "top":
        return x, y
    if facing == "bottom":
        return length - x, width - y
    if facing == "left":
        return width - y, x
    return y, length - x  # right


def view_size(facing: str, length: float, width: float) -> Tuple[float, float]:
    """(back wall length U, room depth V) for the wall the photo faces."""
    return (length, width) if facing in ("top", "bottom") else (width, length)


def footprint(piece: Dict) -> List[Tuple[float, float]]:
    """Floor-plan outline of a piece (rotation in 90° steps; round pieces as an octagon)."""
    quarter = round(piece.get("rotation", 0) / 90) % 2 == 1
    w, d = (piece["depth_cm"], piece["width_cm"]) if quarter else (piece["width_cm"], piece["depth_cm"])
    cx, cy = piece["cx"], piece["cy"]
    if piece.get("shape") == "round":
        return [(cx + w / 2 * math.cos(a), cy + d / 2 * math.sin(a))
                for a in (math.pi / 8 + i * math.pi / 4 for i in range(8))]
    return [(cx - w / 2, cy - d / 2), (cx + w / 2, cy - d / 2), (cx + w / 2, cy + d / 2), (cx - w / 2, cy + d / 2)]


def describe(piece: Dict) -> str:
    """Short description for the AI, e.g. 'a grey-beige 3-seat sofa, fabric, wooden legs'."""
    label = CATEGORIES[piece["category"]]["label"].lower()
    if piece.get("owned"):
        return ("an " if label[0] in "aeiou" else "a ") + label
    words = (piece.get("name") or "").split()
    if words and words[0].isupper() and len(words) > 1:  # drop the store's product name (MANNARP, SLATTUM, ...)
        words = words[1:]
    noun = _DIMENSIONS.sub("", " ".join(words)).strip(" ,").lower() or label
    if label.split()[-1] not in noun:
        noun = f"{noun} {label}"
    colour = (piece.get("colour") or "").split("/")[0].strip().lower()
    if colour in ("", "multicolour"):
        colour = ""
    shape = "round " if piece.get("shape") == "round" and "round" not in noun else ""
    material = (piece.get("material") or "").strip().lower()
    head = " ".join(w for w in (colour, shape + noun) if w)
    article = "an" if head[:1] in "aeiou" else "a"
    return f"{article} {head}" + (f", {material}" if material else "")


def prepare_scene(request: Dict) -> Dict:
    length, width, facing = request["room_length_cm"], request["room_width_cm"], request["facing_wall"]
    U, V = view_size(facing, length, width)
    pieces = []
    for piece in request["pieces"]:
        if piece.get("owned") and not request.get("include_owned"):
            continue
        category = piece["category"]
        flat = bool(CATEGORIES[category].get("floor") is False)
        height = 1.0 if flat else float(piece.get("height_cm") or DEFAULT_HEIGHT_CM.get(category, 80))
        points = [to_view(x, y, facing, length, width) for x, y in footprint(piece)]
        pieces.append({
            "id": piece["id"],
            "label": CATEGORIES[category]["label"],
            "prompt": describe(piece),
            "footprint": [[round(u, 1), round(v, 1)] for u, v in points],
            "height_cm": height,
            "flat": flat,
        })
    room = ROOM_TYPES[request["room_type"]]["label"].lower()
    style = STYLE_WORDS.get(request["style"], STYLES[request["style"]]["label"])
    return {
        "room": {"width_cm": U, "depth_cm": V},
        "pieces": pieces,
        "style_prompt": f"{style}, in a {room}",
        "negative_prompt": NEGATIVE_PROMPT,
    }
