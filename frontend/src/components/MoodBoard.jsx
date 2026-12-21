import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import Modal from "./Modal";
import SmartImage from "./SmartImage";
import { boardGrid, renderMoodBoard } from "../lib/moodboard";
import { formatINR } from "../lib/format";
import { useToast } from "../context/ToastContext";

/** The chosen pieces as a collage with the palette; downloadable as a PNG. */
export default function MoodBoard({ open, onClose, title, subtitle, items, palette }) {
  const { notify } = useToast();
  const [saving, setSaving] = useState(false);
  const { cols, rows, cells } = boardGrid(items.length);
  const pieces = items.slice(0, cells);

  const download = async () => {
    setSaving(true);
    try {
      const blob = await renderMoodBoard({ title, subtitle, items, palette });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-moodboard.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      notify("Mood board downloaded.");
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} wide title="Mood board" subtitle="Your pieces and palette on one page.">
      <div className="rounded-[22px] bg-ivory p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-display text-[2rem] leading-none text-olive">{title}</p>
            <p className="mt-2 text-sm text-ink/55">{subtitle}</p>
          </div>
          <div className="flex gap-1.5" aria-label="Colour palette">
            {palette.slice(0, 5).map((c) => (
              <span key={c} className="h-8 w-8 rounded-full border border-ink/5" style={{ background: c }} />
            ))}
          </div>
        </div>

        <div
          className="mt-5 grid gap-2.5"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
        >
          {pieces.map((item, i) => (
            <figure
              key={item.id}
              className={`relative overflow-hidden rounded-[16px] ${i === 0 ? "col-span-2 row-span-2" : ""}`}
            >
              <SmartImage src={item.image_url} alt={item.name} category={item.category} className={i === 0 ? "aspect-square h-full" : "aspect-square"} />
              <figcaption className="absolute inset-x-0 bottom-0 flex justify-between gap-2 bg-paper/90 px-3 py-2 text-[0.75rem]">
                <span className="truncate">{item.name}{(item.quantity ?? 1) > 1 ? ` × ${item.quantity}` : ""}</span>
                <span className="shrink-0 tabular-nums">{formatINR(item.price * (item.quantity ?? 1))}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
      {items.length > cells && (
        <p className="mt-3 text-sm text-ink/55">The board shows the first {cells} pieces.</p>
      )}
      <div className="mt-5 flex justify-end">
        <button type="button" className="btn btn-primary" onClick={download} disabled={saving || !items.length}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
          Download PNG
        </button>
      </div>
    </Modal>
  );
}
