const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

/** ₹1,34,995 */
export const formatINR = (value) => inrFormatter.format(Math.round(value || 0));

/** +₹2,000 / −₹3,500 */
export const formatDelta = (value) =>
  value === 0 ? "Same price" : `${value > 0 ? "+" : "−"}${formatINR(Math.abs(value))}`;

/** 450 → "4.5 m" */
export const formatMeters = (cm) => `${(cm / 100).toFixed(cm % 100 === 0 ? 0 : 1)} m`;

/** W × D × H in cm (Ø for round pieces; height left out when the store doesn't list it) */
export function formatDims(item) {
  const w = Math.round(item.width_cm);
  const d = Math.round(item.depth_cm);
  const h = item.height_cm ? Math.round(item.height_cm) : null;
  const base = item.shape === "round" && w === d ? `Ø ${w}` : `${w} × ${d}`;
  return h ? `${base} × ${h} cm` : `${base} cm`;
}

/** "2026-12" → "Dec 2026" */
export function formatMonth(value) {
  if (!value) return "";
  const [year, month] = value.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
}

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export const CM_PER_FOOT = 30.48;
