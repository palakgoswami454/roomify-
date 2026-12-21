"""
Rule-based recommender (MVP).

Pipeline:
  1. Candidates  - per category, keep products that fit the room and mix with the style.
  2. Scoring     - style match (60%) + closeness to the category's budget share (40%).
  3. Optimiser   - choose one product per category, maximising score within budget.
  4. Fallbacks   - if nothing fits, explain why and suggest one-click alternatives.
"""

import math
from typing import Dict, List, Optional

from app.core.config import (
    CATEGORIES,
    MAX_FURNISHED_SHARE,
    MIN_STYLE_AFFINITY,
    ROOM_TYPES,
    STYLE_AFFINITY,
    STYLES,
)
from app.schemas import (
    AlternativesRequest,
    CategorySpend,
    Product,
    RecommendedProduct,
    RecommendRequest,
    RecommendResponse,
    Suggestion,
)
from app.services.catalog import FurnitureCatalog
from app.utils import inr
from app.services.recommender.base import BaseRecommender
from app.services.recommender.optimizer import choose_one_per_group
from app.services.recommender.scoring import (
    budget_targets,
    explain,
    fits_room,
    product_score,
    style_score,
)

MAX_CANDIDATES_PER_CATEGORY = 12


def label(category: str) -> str:
    return CATEGORIES[category]["label"]


def lower_label(category: str) -> str:
    return label(category).lower().replace("tv ", "TV ")


class RuleBasedRecommender(BaseRecommender):
    name = "rule_based_knapsack_v1"

    def __init__(self, catalog: FurnitureCatalog):
        self.catalog = catalog

    # ------------------------------------------------------------------ #
    # Candidates
    # ------------------------------------------------------------------ #
    def _matching(self, category: str, style: str, length_cm: float, width_cm: float,
                  source: str) -> List[Product]:
        return [
            p for p in self.catalog.filter(category=category, source=source)
            if style_score(p.style, style) >= MIN_STYLE_AFFINITY and fits_room(p, length_cm, width_cm)
        ]

    def _candidates(self, category: str, style: str, length_cm: float, width_cm: float,
                    catalog: str = "real") -> List[Product]:
        """Products for one item type. In "real" mode, samples fill in only when no real product fits."""
        if catalog == "real":
            real = self._matching(category, style, length_cm, width_cm, "real")
            return real or self._matching(category, style, length_cm, width_cm, "sample")
        return self._matching(category, style, length_cm, width_cm, catalog)

    # ------------------------------------------------------------------ #
    # Main entry point
    # ------------------------------------------------------------------ #
    def recommend(self, request: RecommendRequest) -> RecommendResponse:
        palette = STYLES[request.style]["palette"]
        candidates = {
            c: self._candidates(c, request.style, request.length_cm, request.width_cm, request.catalog)
            for c in request.categories
        }
        unavailable = [c for c, items in candidates.items() if not items]
        plannable = [c for c in request.categories if c not in unavailable]

        warnings: List[str] = []
        if unavailable:
            names = ", ".join(lower_label(c) for c in unavailable)
            warnings.append(
                f"No {names} fits a {request.length_cm / 100:.1f} m × {request.width_cm / 100:.1f} m room "
                "in this style, so it was left out."
            )
        if request.catalog == "real":
            stand_ins = [c for c, items in candidates.items() if items and all(p.is_sample for p in items)]
            if stand_ins:
                names = ", ".join(lower_label(c) for c in stand_ins)
                warnings.append(
                    f"No real {names} suits this room and style yet, so a sample product stands in. "
                    "Sample products can't be bought."
                )

        if not plannable:
            return self._empty_response(
                request, palette, unavailable, warnings,
                message="None of the selected items fit this room. Try a larger room size or different items.",
            )

        targets = budget_targets(plannable, request.budget)
        groups = {}
        for c in plannable:
            scored = sorted(
                ((p.id, p.price, product_score(p, request.style, targets[c], request.room_palette))
                 for p in candidates[c]),
                key=lambda t: t[2], reverse=True,
            )
            groups[c] = scored[:MAX_CANDIDATES_PER_CATEGORY]

        chosen = choose_one_per_group(groups, request.budget)

        # Rounding in the optimiser can miss plans that fit by a few rupees; fall back to the cheapest set.
        min_total = sum(min(p.price for p in candidates[c]) for c in plannable)
        if chosen is None and min_total <= request.budget:
            chosen = {c: min(groups[c], key=lambda t: t[1]) for c in plannable}

        if chosen is None:
            suggestions = self._suggestions(request, plannable, candidates, min_total)
            return self._empty_response(
                request, palette, unavailable, warnings, suggestions=suggestions,
                message=(
                    f"The selected items cost at least {inr(min_total)} together, which is more than your "
                    f"{inr(request.budget)} budget. Pick one of the options below to continue."
                ),
            )

        items: List[RecommendedProduct] = []
        for c in plannable:
            product_id, _, score = chosen[c]
            product = self.catalog.get(product_id)
            items.append(RecommendedProduct(
                **product.model_dump(), score=score, reason=explain(product, request.style, targets[c], request.room_palette),
            ))

        furnished = sum(p.width_cm * p.depth_cm for p in items if CATEGORIES[p.category]["floor"])
        if furnished > MAX_FURNISHED_SHARE * request.length_cm * request.width_cm:
            warnings.append(
                "These pieces cover more than half the floor. The room may feel crowded; "
                "consider removing an item or two."
            )

        total = sum(p.price for p in items)
        return RecommendResponse(
            feasible=True,
            message=f"{len(items)} pieces selected for {inr(total)}, within your {inr(request.budget)} budget.",
            items=items,
            total_cost=total,
            budget=request.budget,
            remaining_budget=request.budget - total,
            utilization=round(total / request.budget, 4),
            category_breakdown=self._breakdown(items, total),
            unavailable_categories=unavailable,
            warnings=warnings,
            suggestions=[],
            palette=palette,
            algorithm=self.name,
        )

    # ------------------------------------------------------------------ #
    # Alternatives for the "replace" / "add item" flow
    # ------------------------------------------------------------------ #
    def alternatives(self, request: AlternativesRequest) -> List[Product]:
        items = [
            p for p in self._candidates(request.category, request.style, request.length_cm, request.width_cm,
                                        request.catalog)
            if p.id not in request.exclude_ids
        ]
        items.sort(key=lambda p: (-style_score(p.style, request.style), p.price))
        return items[: request.limit]

    # ------------------------------------------------------------------ #
    # Helpers
    # ------------------------------------------------------------------ #
    @staticmethod
    def _breakdown(items: List[Product], total: int) -> List[CategorySpend]:
        rows = [
            CategorySpend(category=p.category, label=label(p.category), amount=p.price,
                          share=round(p.price / total, 4) if total else 0.0)
            for p in items
        ]
        return sorted(rows, key=lambda r: r.amount, reverse=True)

    def _suggestions(self, request: RecommendRequest, plannable: List[str],
                     candidates: Dict[str, List[Product]], min_total: int) -> List[Suggestion]:
        suggestions: List[Suggestion] = []

        # 1. Raise the budget to the minimum that works.
        needed = int(math.ceil(min_total / 1000.0) * 1000)
        suggestions.append(Suggestion(
            kind="increase_budget", budget=needed,
            message=f"Increase your budget to {inr(needed)} to keep every item.",
        ))

        # 2. Drop the priciest non-essential items until the rest fits.
        essential = set(ROOM_TYPES[request.room_type]["essential"])
        cheapest = {c: min(p.price for p in candidates[c]) for c in plannable}
        removable = sorted((c for c in plannable if c not in essential), key=lambda c: -cheapest[c])
        remaining_total, removed = min_total, []
        for c in removable:
            if remaining_total <= request.budget:
                break
            removed.append(c)
            remaining_total -= cheapest[c]
        if removed and remaining_total <= request.budget and len(removed) < len(plannable):
            names = " and ".join(lower_label(c) for c in removed)
            suggestions.append(Suggestion(
                kind="remove_categories", categories=removed,
                message=f"Skip the {names} for now to stay within {inr(request.budget)}.",
            ))

        # 3. A related style whose pieces cost less.
        for other in sorted(STYLES, key=lambda s: -STYLE_AFFINITY[request.style][s]):
            if other == request.style:
                continue
            other_min: Optional[int] = 0
            for c in plannable:
                prices = [p.price for p in self._candidates(c, other, request.length_cm, request.width_cm,
                                                           request.catalog)]
                if not prices:
                    other_min = None
                    break
                other_min += min(prices)
            if other_min is not None and other_min <= request.budget:
                suggestions.append(Suggestion(
                    kind="change_style", style=other,
                    message=f"Try the {STYLES[other]['label']} style, where these items start at {inr(other_min)}.",
                ))
                break

        return suggestions

    def _empty_response(self, request: RecommendRequest, palette: List[str], unavailable: List[str],
                        warnings: List[str], message: str,
                        suggestions: Optional[List[Suggestion]] = None) -> RecommendResponse:
        return RecommendResponse(
            feasible=False, message=message, items=[], total_cost=0, budget=request.budget,
            remaining_budget=request.budget, utilization=0.0, category_breakdown=[],
            unavailable_categories=unavailable, warnings=warnings, suggestions=suggestions or [],
            palette=palette, algorithm=self.name,
        )
