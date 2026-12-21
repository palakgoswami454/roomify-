import { motion } from "framer-motion";
import { ExternalLink, RefreshCw, Trash2 } from "lucide-react";
import SmartImage from "./SmartImage";
import SampleBadge from "./SampleBadge";
import { CATEGORIES } from "../lib/constants";
import { formatDims, formatINR, formatMonth } from "../lib/format";

export default function ProductCard({ item, onReplace, onRemove }) {
  const category = CATEGORIES[item.category]?.label ?? item.category;

  return (
    <motion.article
      layout
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="group flex flex-col overflow-hidden rounded-[22px] border border-linen bg-paper"
    >
      <div className="relative">
        <SmartImage src={item.image_url} alt={item.name} category={item.category} className="aspect-[4/3]" />
        <SampleBadge item={item} className="absolute left-3 top-3" />
      </div>

      <div className="flex flex-1 flex-col p-5">
        <p className="text-[0.8rem] text-sage-deep">{category}</p>
        <div className="mt-1 flex items-start justify-between gap-3">
          <h3 className="text-[1.45rem] leading-tight">{item.name}</h3>
          <p className="shrink-0 pt-1 font-medium tabular-nums">{formatINR(item.price)}</p>
        </div>
        {item.is_sample === false && item.price_checked && (
          <p className="mt-1 text-[0.78rem] text-ink/50">Price as of {formatMonth(item.price_checked)}</p>
        )}

        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[0.85rem] text-ink/70">
          <dt className="text-ink/45">Size</dt>
          <dd className="tabular-nums">{formatDims(item)}</dd>
          <dt className="text-ink/45">Material</dt>
          <dd>{item.material}</dd>
          <dt className="text-ink/45">Colour</dt>
          <dd>{item.colour}</dd>
        </dl>

        {item.reason && <p className="mt-3 text-[0.85rem] leading-relaxed text-ink/60">{item.reason}</p>}

        {item.is_sample === false && item.product_url && (
          <a
            href={item.product_url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-1.5 self-start text-[0.88rem] font-medium text-olive underline decoration-sand underline-offset-4 hover:decoration-olive"
          >
            View on {item.source} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        )}

        <div className="mt-auto flex gap-2 pt-5">
          <button type="button" className="btn btn-secondary btn-sm flex-1" onClick={() => onReplace(item)}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Replace
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onRemove(item)}
            aria-label={`Remove ${item.name}`}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove
          </button>
        </div>
      </div>
    </motion.article>
  );
}
