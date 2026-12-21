"""
Colour helpers for matching furniture to the room photo and to each other.

Products describe colour in words ("Light beige", "Brown walnut / clear glass"),
so the first colour word is mapped to an approximate RGB value. Distances are
measured in CIE Lab space, where equal distances look roughly equally different.
"""

import math
from typing import Iterable, Optional, Tuple

RGB = Tuple[int, int, int]

# Longest phrases first when matching, so "light beige" wins over "beige".
COLOUR_WORDS = {
    "off-white": (238, 233, 223), "chalk white": (242, 240, 234), "white": (242, 242, 238),
    "ivory": (242, 235, 221), "cream": (239, 230, 210), "oatmeal": (217, 205, 184),
    "light beige": (228, 216, 195), "grey-beige": (184, 174, 156), "dark grey-beige": (150, 140, 124),
    "beige": (216, 200, 174), "warm sand": (214, 194, 161), "stone": (201, 194, 181),
    "natural ash": (205, 184, 148), "ash": (205, 184, 148), "birch": (217, 196, 160),
    "natural oak": (196, 160, 112), "oak": (184, 148, 103), "natural": (203, 181, 143),
    "light grey": (200, 200, 196), "cement grey": (154, 154, 149), "galvanised": (167, 169, 168),
    "grey-green": (140, 152, 132), "grey-turquoise": (110, 140, 138), "dark grey": (74, 74, 74),
    "grey": (140, 140, 140), "anthracite": (60, 63, 65), "charcoal": (58, 58, 56),
    "graphite": (75, 78, 82), "matte black": (38, 38, 38), "black-brown": (59, 47, 42),
    "black-blue": (40, 46, 60), "black": (34, 34, 34),
    "medium brown": (138, 100, 70), "light brown": (170, 128, 90), "brown walnut": (94, 68, 48),
    "walnut": (94, 68, 48), "caramel": (176, 122, 69), "warm brown": (120, 82, 55),
    "brown": (123, 90, 64), "rust": (155, 74, 44), "terracotta": (185, 100, 63),
    "dark yellow": (184, 144, 47), "mustard": (201, 154, 46), "yellow": (217, 180, 74),
    "champagne gold": (216, 195, 154), "gold": (184, 149, 74), "brass": (184, 149, 74),
    "red": (163, 59, 50), "pink": (214, 160, 160),
    "pale green": (191, 208, 181), "dark green": (47, 74, 58), "deep olive": (74, 82, 51),
    "emerald": (31, 107, 78), "moss": (110, 123, 74), "green": (94, 122, 84),
    "dark blue": (36, 54, 79), "indigo": (59, 74, 122), "blue": (62, 92, 138),
}
_ORDERED = sorted(COLOUR_WORDS, key=len, reverse=True)


def colour_to_rgb(text: str) -> Optional[RGB]:
    """First recognised colour word in a product's colour description, or None (e.g. 'Multicolour')."""
    first = text.lower().split("/")[0]
    for phrase in _ORDERED:
        if phrase in first:
            return COLOUR_WORDS[phrase]
    return None


def hex_to_rgb(value: str) -> RGB:
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


def _lab(rgb: RGB) -> Tuple[float, float, float]:
    def lin(c: float) -> float:
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = (lin(c) for c in rgb)
    x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883

    def f(t: float) -> float:
        return t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116

    fx, fy, fz = f(x), f(y), f(z)
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


def distance(a: RGB, b: RGB) -> float:
    """CIE76 colour difference (0 = identical, ~100 = black vs white)."""
    return math.dist(_lab(a), _lab(b))


def is_neutral(rgb: RGB) -> bool:
    _, a, b = _lab(rgb)
    return math.hypot(a, b) < 14  # whites, greys, blacks and pale beiges go with anything


def room_fit(product_colour: str, room_hexes: Iterable[str]) -> float:
    """0-1: how well a product's colour sits with the room photo's palette."""
    rgb = colour_to_rgb(product_colour)
    room = [hex_to_rgb(h) for h in room_hexes]
    if rgb is None or not room:
        return 0.6  # unknown or patterned: no opinion
    if is_neutral(rgb):
        return 0.8
    nearest = min(distance(rgb, r) for r in room)
    return max(0.0, 1.0 - nearest / 60)


def pair_fit(colour_a: str, colour_b: str) -> float:
    """0-1: how well two products' colours sit together (neutrals pair with anything)."""
    a, b = colour_to_rgb(colour_a), colour_to_rgb(colour_b)
    if a is None or b is None:
        return 0.6
    if is_neutral(a) or is_neutral(b):
        return 0.85
    return max(0.0, 1.0 - distance(a, b) / 70)
