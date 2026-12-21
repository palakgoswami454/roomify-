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

/** W × D × H in cm */
export const formatDims = (item) =>
  `${Math.round(item.width_cm)} × ${Math.round(item.depth_cm)} × ${Math.round(item.height_cm)} cm`;

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export const CM_PER_FOOT = 30.48;
