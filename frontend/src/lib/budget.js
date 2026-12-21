import { CATEGORIES } from "./constants";

/**
 * Recalculate every budget figure from the current list of items.
 * Runs in the browser so changes (replace / remove / add) update instantly.
 */
export function summarizeBudget(items, budget) {
  const total = items.reduce((sum, item) => sum + item.price, 0);
  const breakdown = items
    .map((item) => ({
      category: item.category,
      label: CATEGORIES[item.category]?.label ?? item.category,
      amount: item.price,
      share: total ? item.price / total : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  return {
    total,
    remaining: budget - total,
    utilization: budget ? total / budget : 0,
    overBudget: total > budget,
    breakdown,
  };
}
