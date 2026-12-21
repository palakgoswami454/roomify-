"""
Scoring helpers: how well a product suits a room, a style and a budget.

These are deliberately simple, explainable rules. A learned model (for
example CLIP image-text similarity) can later replace `style_score` without
changing the optimiser.
"""

from typing import Dict, List, Optional, Sequence

from app.core.config import CATEGORIES, STYLE_AFFINITY, STYLES
from app.schemas import Product
from app.utils import inr
from app.services.recommender.colour import colour_to_rgb, is_neutral, room_fit

STYLE_WEIGHT = 0.6
BUDGET_WEIGHT = 0.4
# When the user uploaded a photo, part of the weight goes to matching its colours.
ROOM_COLOUR_WEIGHT = 0.12


def style_score(product_style: str, wanted_style: str) -> float:
    return STYLE_AFFINITY.get(wanted_style, {}).get(product_style, 0.0)


def fits_room(product: Product, length_cm: float, width_cm: float) -> bool:
    """True if the item fits inside the room (either orientation) and isn't oversized."""
    long_side, short_side = max(length_cm, width_cm), min(length_cm, width_cm)
    item_long = max(product.width_cm, product.depth_cm)
    item_short = min(product.width_cm, product.depth_cm)
    if item_long > long_side or item_short > short_side:
        return False
    max_share = CATEGORIES[product.category]["max_area"]
    return product.width_cm * product.depth_cm <= max_share * length_cm * width_cm


def budget_targets(categories: List[str], budget: int) -> Dict[str, float]:
    """Split the budget across categories by their typical share of spend."""
    total_weight = sum(CATEGORIES[c]["weight"] for c in categories) or 1
    return {c: budget * CATEGORIES[c]["weight"] / total_weight for c in categories}


def budget_fit(price: float, target: float) -> float:
    """1.0 at the target; cheaper items still score well, pricier ones drop fast."""
    if target <= 0:
        return 0.0
    if price <= target:
        return 0.5 + 0.5 * price / target
    return max(0.0, 1.0 - (price - target) / target)


def product_score(product: Product, wanted_style: str, target: float,
                  room_palette: Optional[Sequence[str]] = None) -> float:
    base = (STYLE_WEIGHT * style_score(product.style, wanted_style)
            + BUDGET_WEIGHT * budget_fit(product.price, target))
    if room_palette:
        base = (1 - ROOM_COLOUR_WEIGHT) * base + ROOM_COLOUR_WEIGHT * room_fit(product.colour, room_palette)
    return round(base, 4)


def explain(product: Product, wanted_style: str, target: float,
            room_palette: Optional[Sequence[str]] = None) -> str:
    style_label = STYLES[wanted_style]["label"]
    if product.style == wanted_style:
        style_part = f"A {style_label} piece"
    else:
        style_part = f"A {STYLES[product.style]['label']} piece that pairs well with {style_label}"
    target_text = inr(round(target, -2))
    if product.price <= target:
        text = f"{style_part}, within the {target_text} set aside for this item."
    else:
        text = f"{style_part}, slightly above the {target_text} set aside, balanced by savings elsewhere."
    rgb = colour_to_rgb(product.colour)
    if room_palette and rgb and not is_neutral(rgb) and room_fit(product.colour, room_palette) >= 0.75:
        text += " Its colour picks up tones from your room photo."
    return text
