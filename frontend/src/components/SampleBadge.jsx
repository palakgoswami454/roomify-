import { formatMonth } from "../lib/format";

/**
 * Tells the user whether a product is real (and where it's sold) or a sample.
 * Pass the product; old saved designs without `is_sample` count as samples.
 */
export default function SampleBadge({ item, className = "" }) {
  const real = item && item.is_sample === false;
  const title = real
    ? `Real product from ${item.source}. Price recorded ${formatMonth(item.price_checked)}; check the store for today's price.`
    : "Sample product from the roomify demo catalogue. Not for sale; the photo is illustrative.";

  return (
    <span
      title={title}
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[0.72rem] font-medium backdrop-blur ${
        real ? "bg-olive/90 text-ivory" : "bg-paper/90 text-ink/75"
      } ${className}`}
    >
      {real ? item.source : "Sample product"}
    </span>
  );
}
