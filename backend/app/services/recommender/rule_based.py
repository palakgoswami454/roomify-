"""
Rule-based recommender.

Pipeline for each brief:
  1. Candidates   - per item type, products that fit the room and mix with the style
                    (real products first; samples only fill gaps in "real" mode).
  2. Scoring      - style match + closeness to the item's share of the budget
                    (+ the room photo's colours when given).
  3. Optimiser    - one product per item type (times its quantity), maximising the
                    total score without going over the plan's spending cap.
                    Multiple-choice knapsack, solved exactly by dynamic programming.
  4. Coherence    - local search that swaps pieces when it makes colours and metal
                    finishes go together better, still within the cap.
  5. Three plans  - Save, Balanced and Splurge aim at different shares of the budget.
  6. Fallbacks    - if nothing fits, explain why and suggest one-click fixes.
"""

import itertools
import math
from typing import Dict, List, Optional, Sequence, Tuple

from app.core.config import (
    CATEGORIES,
    COHERENCE_WEIGHT,
    MAX_FURNISHED_SHARE,
    MIN_STYLE_AFFINITY,
    PLAN_TIERS,
    ROOM_TYPES,
    STYLE_AFFINITY,
    STYLES,
)
from app.schemas import (
    AlternativesRequest,
    CategorySpend,
    Plan,
    Product,
    RecommendedProduct,
    RecommendRequest,
    RecommendResponse,
    Suggestion,
)
from app.services.catalog import FurnitureCatalog
from app.services.recommender.base import BaseRecommender
from app.services.recommender.colour import pair_fit
from app.services.recommender.optimizer import choose_one_per_group
from app.services.recommender.scoring import (
    budget_targets,
    explain,
    fits_room,
    product_score,
    style_score,
)
from app.utils import inr

MAX_CANDIDATES_PER_CATEGORY = 12
COHERENCE_PASSES = 2

WARM_METALS = ("brass", "gold", "copper", "bronze")
COOL_METALS = ("chrome", "nickel", "steel", "galvanised", "aluminium", "silver")


def label(category: str) -> str:
    return CATEGORIES[category]["label"]


def lower_label(category: str) -> str:
    return label(category).lower().replace("tv ", "TV ")


def metal_finish(product: Product) -> Optional[str]:
    text = f"{product.material} {product.colour}".lower()
    if any(m in text for m in WARM_METALS):
        return "warm"
    if any(m in text for m in COOL_METALS):
        return "cool"
    return None


def pair_harmony(a: Product, b: Product) -> float:
    """0-1: colours that sit together, and no brass next to chrome."""
    score = pair_fit(a.colour, b.colour)
    fa, fb = metal_finish(a), metal_finish(b)
    if fa and fb and fa != fb:
        score *= 0.7
    return score


def coherence(products: Sequence[Product]) -> float:
    """Average harmony over every pair of pieces (1.0 for a single piece)."""
    pairs = list(itertools.combinations(products, 2))
    if not pairs:
        return 1.0
    return sum(pair_harmony(a, b) for a, b in pairs) / len(pairs)


class RuleBasedRecommender(BaseRecommender):
    name = "rule_based_knapsack_v2"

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
    # One plan
    # ------------------------------------------------------------------ #
    def _build_plan(self, request: RecommendRequest, plannable: List[str],
                    candidates: Dict[str, List[Product]], tier: dict) -> Optional[Tuple[Dict[str, Product], Dict[str, float], Dict[str, float]]]:
        """Return ({category: product}, per-unit targets, scores) for a tier, or None if nothing fits."""
        qty = {c: request.quantity(c) for c in plannable}
        targets = budget_targets(plannable, request.budget * tier["spend"], qty)

        scores: Dict[str, float] = {}
        groups = {}
        for c in plannable:
            scored = sorted(
                ((p.id, p.price * qty[c], product_score(p, request.style, targets[c], request.room_palette,
                                               tier.get("eager", 0.5)))
                 for p in candidates[c]),
                key=lambda t: t[2], reverse=True,
            )[:MAX_CANDIDATES_PER_CATEGORY]
            groups[c] = scored
            scores.update({pid: score for pid, _, score in scored})

        cap = int(request.budget * tier["cap"])
        chosen = choose_one_per_group(groups, cap)
        if chosen is None and cap < request.budget:
            cap = request.budget
            chosen = choose_one_per_group(groups, cap)
        if chosen is None:
            # Rounding in the optimiser can miss plans that fit by a few rupees.
            cheapest = {c: min(groups[c], key=lambda t: t[1]) for c in plannable}
            if sum(t[1] for t in cheapest.values()) > request.budget:
                return None
            chosen, cap = cheapest, request.budget

        selection = {c: self.catalog.get(chosen[c][0]) for c in plannable}
        selection = self._improve_coherence(selection, groups, scores, qty, cap)
        return selection, targets, scores

    def _improve_coherence(self, selection: Dict[str, Product], groups, scores: Dict[str, float],
                           qty: Dict[str, int], cap: int) -> Dict[str, Product]:
        """Swap single pieces while the combined score (match + coherence) improves and stays under the cap."""
        if len(selection) < 2:
            return selection

        def objective(sel: Dict[str, Product]) -> float:
            fit = sum(scores[p.id] for p in sel.values())
            return fit + COHERENCE_WEIGHT * len(sel) * coherence(list(sel.values()))

        def cost(sel: Dict[str, Product]) -> int:
            return sum(p.price * qty[c] for c, p in sel.items())

        best = objective(selection)
        for _ in range(COHERENCE_PASSES):
            improved = False
            for c in list(selection):
                for pid, _, _ in groups[c]:
                    if pid == selection[c].id:
                        continue
                    trial = {**selection, c: self.catalog.get(pid)}
                    if cost(trial) > cap:
                        continue
                    value = objective(trial)
                    if value > best + 1e-9:
                        selection, best, improved = trial, value, True
            if not improved:
                break
        return selection

    def _plan_model(self, request: RecommendRequest, tier: dict, selection: Dict[str, Product],
                    targets: Dict[str, float], scores: Dict[str, float]) -> Plan:
        items = [
            RecommendedProduct(
                **product.model_dump(),
                score=scores.get(product.id, 0.0),
                reason=explain(product, request.style, targets[c], request.room_palette),
                quantity=request.quantity(c),
            )
            for c, product in selection.items()
        ]
        total = sum(p.price * p.quantity for p in items)
        return Plan(
            id=tier["id"], label=tier["label"], description=tier["description"], items=items,
            total_cost=total, remaining_budget=request.budget - total,
            utilization=round(total / request.budget, 4),
            category_breakdown=self._breakdown(items, total),
            coherence=round(coherence(list(selection.values())), 3),
        )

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

        # Build every tier, then merge identical plans (the catalogue may not have
        # pricier pieces in this style). A merged plan keeps the most useful label.
        priority = {"balanced": 0, "splurge": 1, "save": 2}
        by_items: Dict[tuple, Plan] = {}
        for tier in PLAN_TIERS:
            built = self._build_plan(request, plannable, candidates, tier)
            if built is None:
                continue
            plan = self._plan_model(request, tier, *built)
            key = tuple(sorted(p.id for p in plan.items))
            if key not in by_items or priority[plan.id] < priority[by_items[key].id]:
                by_items[key] = plan
        plans = sorted(by_items.values(), key=lambda p: p.total_cost)

        if not plans:
            min_total = sum(min(p.price for p in candidates[c]) * request.quantity(c) for c in plannable)
            suggestions = self._suggestions(request, plannable, candidates, min_total)
            return self._empty_response(
                request, palette, unavailable, warnings, suggestions=suggestions,
                message=(
                    f"The selected items cost at least {inr(min_total)} together, which is more than your "
                    f"{inr(request.budget)} budget. Pick one of the options below to continue."
                ),
            )

        selected = next((p for p in plans if p.id == "balanced"), plans[0])

        floor_area = request.length_cm * request.width_cm
        furnished = sum(p.width_cm * p.depth_cm * p.quantity for p in selected.items
                        if CATEGORIES[p.category]["floor"])
        furnished += sum(o.width_cm * o.depth_cm for o in request.owned if CATEGORIES[o.category]["floor"])
        if furnished > MAX_FURNISHED_SHARE * floor_area:
            warnings.append(
                "These pieces cover more than half the floor. The room may feel crowded; "
                "consider removing an item or two."
            )

        return RecommendResponse(
            feasible=True,
            message=(f"{len(plans)} plan{'s' if len(plans) > 1 else ''} within your {inr(request.budget)} budget. "
                     f"Showing {selected.label}: {inr(selected.total_cost)}."),
            items=selected.items,
            total_cost=selected.total_cost,
            budget=request.budget,
            remaining_budget=selected.remaining_budget,
            utilization=selected.utilization,
            category_breakdown=selected.category_breakdown,
            unavailable_categories=unavailable,
            warnings=warnings,
            suggestions=[],
            palette=palette,
            algorithm=self.name,
            plans=plans,
            selected_plan=selected.id,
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
    def _breakdown(items: List[RecommendedProduct], total: int) -> List[CategorySpend]:
        rows = [
            CategorySpend(category=p.category, label=label(p.category), amount=p.price * p.quantity,
                          share=round(p.price * p.quantity / total, 4) if total else 0.0)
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
        cheapest = {c: min(p.price for p in candidates[c]) * request.quantity(c) for c in plannable}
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
                other_min += min(prices) * request.quantity(c)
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
