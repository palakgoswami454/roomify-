import { CATEGORIES } from "./constants";

/**
 * Recalculate every budget figure from the current list of items.
 * Runs in the browser so changes (replace / remove / add) update instantly.
 */
export function summarizeBudget(items, budget) {
  const lineTotal = (item) => item.price * (item.quantity ?? 1);
  const total = items.reduce((sum, item) => sum + lineTotal(item), 0);
  const breakdown = items
    .map((item) => ({
      category: item.category,
      label: CATEGORIES[item.category]?.label ?? item.category,
      quantity: item.quantity ?? 1,
      amount: lineTotal(item),
      share: total ? lineTotal(item) / total : 0,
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
