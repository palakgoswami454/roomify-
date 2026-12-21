export default function SampleBadge({ className = "" }) {
  return (
    <span
      title="Sample product from the roomify demo catalogue. Not for sale; the photo is illustrative."
      className={`inline-flex items-center rounded-full bg-paper/90 px-2.5 py-1 text-[0.72rem] font-medium text-ink/75 backdrop-blur ${className}`}
    >
      Sample product
    </span>
  );
}
