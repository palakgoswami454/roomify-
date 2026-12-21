"""Dominant colours of a room photo, with a plain-language tone summary."""

import colorsys
from typing import Dict, List

from PIL import Image

SAMPLE_EDGE = 160  # small copy is plenty for colour statistics and keeps this instant


def to_hex(rgb) -> str:
    return "#{:02X}{:02X}{:02X}".format(*rgb)


def extract_palette(image: Image.Image, colours: int = 6) -> List[Dict]:
    """Return up to `colours` colours ordered by how much of the photo they cover."""
    small = image.convert("RGB")
    small.thumbnail((SAMPLE_EDGE, SAMPLE_EDGE))
    quantized = small.quantize(colors=colours, method=Image.Quantize.MEDIANCUT)
    raw_palette = quantized.getpalette()[: colours * 3]
    counts = sorted(quantized.getcolors() or [], reverse=True)
    total = sum(count for count, _ in counts) or 1

    result = []
    for count, index in counts:
        rgb = tuple(raw_palette[index * 3: index * 3 + 3])
        result.append({"hex": to_hex(rgb), "share": round(count / total, 3)})
    return result


def describe_tone(palette: List[Dict]) -> Dict:
    """Overall lightness and warmth, weighted by how much of the photo each colour covers."""
    lightness = warmth = saturation = 0.0
    for colour in palette:
        r, g, b = (int(colour["hex"][i:i + 2], 16) / 255 for i in (1, 3, 5))
        h, l, s = colorsys.rgb_to_hls(r, g, b)
        lightness += l * colour["share"]
        saturation += s * colour["share"]
        warmth += (r - b) * colour["share"]  # >0 warm (reds/yellows), <0 cool (blues)

    light = "light" if lightness > 0.62 else "dark" if lightness < 0.38 else "mid-toned"
    temperature = "warm" if warmth > 0.06 else "cool" if warmth < -0.03 else "neutral"
    return {
        "lightness": round(lightness, 3),
        "warmth": round(warmth, 3),
        "saturation": round(saturation, 3),
        "summary": f"{light.capitalize()}, {temperature} room",
    }
