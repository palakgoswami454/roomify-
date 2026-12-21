import { Check } from "lucide-react";
import SmartImage from "./SmartImage";
import { formatINR } from "../lib/format";

/**
 * The recommender's Save / Balanced / Splurge plans side by side.
 * `customised` is true once the user has changed pieces, so no plan is shown as current.
 */
export default function PlanPicker({ plans, selectedPlan, customised, budget, onSelect }) {
  if (!plans?.length) return null;

  return (
    <section className="mt-10" aria-labelledby="plans-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="plans-heading" className="text-[1.9rem] text-olive">
          {plans.length > 1 ? `${plans.length} ways to furnish it` : "Your plan"}
        </h2>
        {customised && (
          <p className="text-sm text-ink/60">You&apos;ve changed some pieces. Pick a plan to start from it again.</p>
        )}
      </div>

      <div className={`mt-5 grid gap-4 ${plans.length > 1 ? "md:grid-cols-3" : "md:max-w-md"}`} role="radiogroup" aria-label="Plans">
        {plans.map((plan) => {
          const current = !customised && plan.id === selectedPlan;
          return (
            <button
              key={plan.id}
              type="button"
              role="radio"
              aria-checked={current}
              onClick={() => onSelect(plan.id)}
              className={`group flex flex-col rounded-[22px] border p-5 text-left transition-colors ${
                current ? "border-olive bg-paper ring-1 ring-olive" : "border-linen bg-paper hover:border-sand"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="font-display text-[1.6rem] leading-none">{plan.label}</span>
                  <p className="mt-1.5 text-[0.82rem] leading-snug text-ink/60">{plan.description}</p>
                </div>
                {current && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-olive text-ivory">
                    <Check className="h-4 w-4" aria-hidden />
                  </span>
                )}
              </div>

              <div className="mt-4 flex -space-x-3">
                {plan.items.slice(0, 6).map((item) => (
                  <SmartImage
                    key={item.id}
                    src={item.image_url}
                    alt=""
                    category={item.category}
                    className="h-12 w-12 rounded-full border-2 border-paper"
                  />
                ))}
              </div>

              <div className="mt-4 flex items-baseline justify-between gap-3">
                <span className="font-display text-[1.7rem] leading-none tabular-nums lining-nums">{formatINR(plan.total_cost)}</span>
                <span className="text-[0.8rem] text-ink/55 tabular-nums">{Math.round(plan.utilization * 100)}% of {formatINR(budget)}</span>
              </div>
              <p className="mt-2 text-[0.78rem] text-ink/50">
                Colours and finishes go together: {Math.round(plan.coherence * 100)}%
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
