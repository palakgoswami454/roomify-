import { Loader2, ScanSearch } from "lucide-react";
import { CATEGORIES, ROOM_BY_ID, STYLE_BY_ID } from "../lib/constants";

const pct = (value) => `${Math.round(value * 100)}%`;

/** Boxes drawn over the room photo for furniture the detector found. */
export function DetectionOverlay({ detected }) {
  if (!detected?.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {detected.map((d) => (
        <div
          key={d.category}
          className="absolute rounded-md border-2 border-paper/90 shadow-[0_0_0_1px_rgba(35,39,29,0.35)]"
          style={{ left: pct(d.box.x), top: pct(d.box.y), width: pct(d.box.w), height: pct(d.box.h) }}
        >
          <span className="absolute -top-px left-0 -translate-y-full rounded-t-md bg-paper/90 px-1.5 py-0.5 text-[0.68rem] font-medium text-ink">
            {CATEGORIES[d.category]?.label}
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * What roomify read from the photo, with one-click ways to use it.
 * analysis: { status: "loading" | "ready" | "error", data?, error? }
 */
export default function PhotoInsights({ analysis, roomType, style, matchColours, onUseRoomType, onUseStyle, onToggleColours, children }) {
  if (!analysis) return null;

  if (analysis.status === "loading") {
    return (
      <div className="mt-4 flex max-w-xl items-center gap-2 rounded-2xl bg-linen/70 px-4 py-3 text-sm text-ink/70">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Reading your photo. The first time can take a minute while the models load.
      </div>
    );
  }
  if (analysis.status === "error") {
    return <p className="mt-4 max-w-xl text-sm text-ink/60">Couldn&apos;t read the photo: {analysis.error}</p>;
  }

  const { palette, tone, room_type: room, style: styleGuess, ml_available: ml, message } = analysis.data;
  const roomLabel = room && ROOM_BY_ID[room.id]?.label.toLowerCase();
  const styleLabel = styleGuess && STYLE_BY_ID[styleGuess.id]?.label;

  return (
    <div className="mt-4 max-w-xl rounded-[20px] border border-linen bg-paper p-5">
      <div className="flex items-center gap-2 text-[0.95rem] font-medium">
        <ScanSearch className="h-4 w-4 text-sage-deep" aria-hidden /> From your photo
      </div>

      {room && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>
            Looks like a <strong className="font-medium">{roomLabel}</strong>{" "}
            <span className="text-ink/50">({pct(room.confidence)} confident)</span>
          </span>
          {room.id !== roomType ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUseRoomType(room.id)}>
              Set room to {roomLabel}
            </button>
          ) : (
            <span className="text-sage-deep">Room type matches</span>
          )}
        </div>
      )}

      {styleGuess && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>
            Closest style: <strong className="font-medium">{styleLabel}</strong>{" "}
            <span className="text-ink/50">({pct(styleGuess.confidence)})</span>
          </span>
          {styleGuess.id !== style && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onUseStyle(styleGuess.id)}>
              Use {styleLabel}
            </button>
          )}
        </div>
      )}

      <div className="mt-4">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-ink/70">Colours in your room: {tone.summary.toLowerCase()}</span>
        </div>
        <div className="mt-2 flex h-7 overflow-hidden rounded-full border border-ink/5">
          {palette.map((c) => (
            <span key={c.hex} title={c.hex} style={{ background: c.hex, flexGrow: Math.max(c.share, 0.04) }} />
          ))}
        </div>
        <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={matchColours}
            onChange={(e) => onToggleColours(e.target.checked)}
            className="h-4 w-4 accent-[var(--color-olive)]"
          />
          Favour furniture that suits these colours
        </label>
      </div>

      {children}

      {!ml && message && <p className="mt-4 text-[0.8rem] leading-relaxed text-ink/50">{message}</p>}
    </div>
  );
}
