import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import Modal from "./Modal";
import SmartImage from "./SmartImage";
import SampleBadge from "./SampleBadge";
import { getAlternatives } from "../lib/api";
import { CATEGORIES, STYLE_BY_ID } from "../lib/constants";
import { formatDelta, formatDims, formatINR } from "../lib/format";

/**
 * Replace one piece, or add a new one, from products that suit the room and style.
 * Options that would push the design over budget are shown but can't be chosen.
 */
export default function AlternativesModal({ open, onClose, mode, item, addableCategories, setup, items, onPick }) {
  const [category, setCategory] = useState(null);
  const [options, setOptions] = useState([]);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");

  // Pick the category to load whenever the modal opens.
  useEffect(() => {
    if (!open) return;
    setCategory(mode === "replace" ? item?.category : addableCategories?.[0] ?? null);
  }, [open, mode, item, addableCategories]);

  useEffect(() => {
    if (!open || !category) return undefined;
    let cancelled = false;
    setStatus("loading");
    setError("");
    getAlternatives(setup, category, items.map((i) => i.id))
      .then((data) => {
        if (cancelled) return;
        setOptions(data);
        setStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message);
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [open, category, setup, items]);

  const currentTotal = items.reduce((sum, i) => sum + i.price * (i.quantity ?? 1), 0);
  const quantity = mode === "replace" && item ? item.quantity ?? 1 : 1;
  const basePrice = mode === "replace" && item ? item.price * quantity : 0;
  const categoryLabel = category ? CATEGORIES[category]?.label.toLowerCase() : "item";

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={mode === "replace" ? `Replace ${item?.name ?? "item"}` : "Add an item"}
      subtitle={`${STYLE_BY_ID[setup.style]?.label} and related styles that fit your room. Budget left after the current pieces: ${formatINR(setup.budget - currentTotal)}.`}
    >
      {mode === "add" && (
        <div className="mb-5 flex flex-wrap gap-2" role="radiogroup" aria-label="Item to add">
          {addableCategories.length === 0 && (
            <p className="text-sm text-ink/60">Every item offered for this room is already in your design.</p>
          )}
          {addableCategories.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={category === c}
              onClick={() => setCategory(c)}
              className={`rounded-full border px-4 py-2 text-sm transition-colors ${
                category === c ? "border-olive bg-olive text-ivory" : "border-sand bg-paper hover:border-olive"
              }`}
            >
              {CATEGORIES[c].label}
            </button>
          ))}
        </div>
      )}

      {status === "loading" && (
        <div className="flex items-center gap-2 py-16 text-ink/60 justify-center">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Finding pieces
        </div>
      )}

      {status === "error" && <p className="rounded-2xl bg-alert-soft px-4 py-3 text-sm text-alert">{error}</p>}

      {status === "ready" && options.length === 0 && (
        <p className="py-10 text-center text-ink/60">
          No other sample {categoryLabel} fits this room and style. Try a larger room size or a different style.
        </p>
      )}

      {status === "ready" && options.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {options.map((option) => {
            const newTotal = currentTotal - basePrice + option.price * quantity;
            const over = newTotal - setup.budget;
            const disabled = over > 0;
            return (
              <li key={option.id}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onPick(option)}
                  className="group flex h-full w-full flex-col overflow-hidden rounded-[18px] border border-linen bg-paper text-left transition-colors enabled:hover:border-olive disabled:opacity-55"
                >
                  <div className="relative">
                    <SmartImage src={option.image_url} alt={option.name} category={option.category} className="aspect-[3/2]" />
                    <SampleBadge item={option} className="absolute left-2.5 top-2.5" />
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-display text-xl leading-tight">{option.name}</span>
                      <span className="shrink-0 pt-0.5 text-sm font-medium tabular-nums">{formatINR(option.price)}</span>
                    </div>
                    <span className="mt-1 text-[0.8rem] text-ink/55">
                      {STYLE_BY_ID[option.style]?.label}. {option.material}. {formatDims(option)}
                    </span>
                    <span className={`mt-3 text-[0.82rem] font-medium ${disabled ? "text-alert" : "text-sage-deep"}`}>
                      {disabled
                        ? `Over budget by ${formatINR(over)}`
                        : mode === "replace"
                          ? formatDelta(option.price * quantity - basePrice)
                          : `Adds ${formatINR(option.price)}`}
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
