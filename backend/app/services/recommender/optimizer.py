"""
Budget optimiser: pick exactly one product per category so that the total
match score is as high as possible without going over budget.

This is the classic "multiple-choice knapsack" problem, solved with dynamic
programming over the budget (in small rupee steps). It is exact for the
discretised budget and fast for a few hundred candidates.

Future: replace `choose_one_per_group` with an OR-Tools CP-SAT model to add
constraints such as floor area, colour harmony or quantities.
"""

import math
from typing import Dict, List, Optional, Sequence, Tuple

Candidate = Tuple[str, int, float]  # (product_id, price, score)


def choose_one_per_group(groups: Dict[str, Sequence[Candidate]], budget: int,
                         max_steps: int = 2000) -> Optional[Dict[str, Candidate]]:
    """
    Return {group: chosen_candidate} maximising total score with total price <= budget,
    or None if no combination fits.
    """
    group_names = [g for g in groups if groups[g]]
    if not group_names:
        return {}

    # Each "step" is `unit` rupees. Prices round UP, so the result never exceeds the budget.
    unit = max(1, math.ceil(budget / max_steps))
    capacity = budget // unit
    neg_inf = float("-inf")

    best = [neg_inf] * (capacity + 1)
    best[0] = 0.0
    choices: List[List[int]] = []  # per group: chosen candidate index for each spent amount

    for name in group_names:
        options = groups[name]
        costs = [math.ceil(price / unit) for _, price, _ in options]
        new_best = [neg_inf] * (capacity + 1)
        pick = [-1] * (capacity + 1)
        for spent, value in enumerate(best):
            if value == neg_inf:
                continue
            for idx, (_, _, score) in enumerate(options):
                total = spent + costs[idx]
                if total <= capacity and value + score > new_best[total]:
                    new_best[total] = value + score
                    pick[total] = idx
        best = new_best
        choices.append(pick)

    # Best final state; ties go to the cheaper plan.
    final_value = max(best)
    if final_value == neg_inf:
        return None
    spent = best.index(final_value)

    # Walk back through the groups to recover each choice.
    result: Dict[str, Candidate] = {}
    for g_index in range(len(group_names) - 1, -1, -1):
        name = group_names[g_index]
        idx = choices[g_index][spent]
        candidate = groups[name][idx]
        result[name] = candidate
        spent -= math.ceil(candidate[1] / unit)
    return result
