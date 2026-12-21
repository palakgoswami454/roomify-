import { motion } from "framer-motion";
import { formatINR } from "../lib/format";

/** Total, remaining, a utilisation bar and spend by category. */
export default function BudgetPanel({ summary, budget }) {
  const pct = Math.min(summary.utilization * 100, 100);
  const tone = summary.overBudget ? "bg-alert" : summary.utilization > 0.92 ? "bg-brass" : "bg-olive";

  return (
    <section className="panel p-6 sm:p-7" aria-labelledby="budget-heading">
      <h2 id="budget-heading" className="text-2xl">Budget</h2>

      <div className="mt-5 grid grid-cols-2 gap-4">
        <div>
          <p className="label">Estimated total</p>
          <p className="mt-1 font-display text-[2.1rem] leading-none tabular-nums lining-nums">{formatINR(summary.total)}</p>
        </div>
        <div>
          <p className="label">{summary.overBudget ? "Over budget by" : "Remaining"}</p>
          <p
            className={`mt-1 font-display text-[2.1rem] leading-none tabular-nums lining-nums ${
              summary.overBudget ? "text-alert" : "text-sage-deep"
            }`}
          >
            {formatINR(Math.abs(summary.remaining))}
          </p>
        </div>
      </div>

      <div className="mt-6">
        <div className="flex justify-between text-[0.82rem] text-ink/60">
          <span>{Math.round(summary.utilization * 100)}% of {formatINR(budget)} used</span>
        </div>
        <div
          className="mt-2 h-2.5 overflow-hidden rounded-full bg-linen"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pct)}
          aria-label="Budget used"
        >
          <motion.div
            className={`h-full rounded-full ${tone}`}
            initial={false}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
      </div>

      {summary.breakdown.length > 0 && (
        <div className="mt-7">
          <h3 className="font-sans text-[0.9rem] font-medium text-ink/80">Spend by item</h3>
          <ul className="mt-3 space-y-3">
            {summary.breakdown.map((row) => (
              <li key={row.category + row.amount}>
                <div className="flex justify-between gap-3 text-[0.85rem]">
                  <span className="text-ink/75">{row.label}{row.quantity > 1 ? ` × ${row.quantity}` : ""}</span>
                  <span className="tabular-nums text-ink/60">
                    {formatINR(row.amount)} <span className="text-ink/40">({Math.round(row.share * 100)}%)</span>
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-linen">
                  <motion.div
                    className="h-full rounded-full bg-sage"
                    initial={false}
                    animate={{ width: `${row.share * 100}%` }}
                    transition={{ duration: 0.5 }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
