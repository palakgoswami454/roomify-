import { useState } from "react";
import { MoveHorizontal } from "lucide-react";
import SmartImage from "./SmartImage";

/**
 * Drag (or use arrow keys) to compare two photos. A transparent range input
 * covers the image, so mouse, touch and keyboard all work without extra code.
 */
export default function BeforeAfter({ before, after, beforeLabel = "Before", afterLabel = "After", aspect, muted = true }) {
  const [position, setPosition] = useState(52);

  return (
    <div
      className={`relative w-full select-none overflow-hidden rounded-[26px] bg-linen ${aspect ? "" : "aspect-[4/3] sm:aspect-[16/10]"}`}
      style={aspect ? { aspectRatio: aspect } : undefined}
    >
      <SmartImage src={after} alt={afterLabel} className="absolute inset-0 h-full w-full" />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
        <SmartImage src={before} alt={beforeLabel} className="h-full w-full" imgClassName={muted ? "saturate-[0.6]" : ""} />
      </div>

      <span className="pointer-events-none absolute left-4 top-4 rounded-full bg-paper/90 px-3 py-1 text-xs font-medium">
        {beforeLabel}
      </span>
      <span className="pointer-events-none absolute right-4 top-4 rounded-full bg-olive/90 px-3 py-1 text-xs font-medium text-ivory">
        {afterLabel}
      </span>

      <div className="pointer-events-none absolute inset-y-0 w-px bg-paper" style={{ left: `${position}%` }}>
        <span className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-paper text-olive shadow-[0_6px_20px_-8px_rgba(35,39,29,0.5)]">
          <MoveHorizontal className="h-5 w-5" aria-hidden />
        </span>
      </div>

      <input
        type="range"
        min={0}
        max={100}
        value={position}
        onChange={(event) => setPosition(Number(event.target.value))}
        aria-label="Compare before and after"
        className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}
