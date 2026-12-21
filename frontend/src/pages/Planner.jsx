import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, Grid3x3, RotateCw, Undo2 } from "lucide-react";
import PageTransition from "../components/PageTransition";
import EmptyState from "../components/EmptyState";
import FloorPlanCanvas from "../components/planner/FloorPlanCanvas";

// three.js is large, so the 3D view loads only when it is opened.
const Room3D = lazy(() => import("../components/planner/Room3D"));
import SaveDesignDialog from "../components/SaveDesignDialog";
import { useDesign } from "../context/DesignContext";
import { useToast } from "../context/ToastContext";
import { CATEGORIES, ROOM_BY_ID, STYLE_BY_ID } from "../lib/constants";
import { clampToRoom, completeLayout, findOverlaps, fitsInRoom } from "../lib/layout";
import { formatMeters } from "../lib/format";

export default function Planner() {
  const { design, room, pieces, setLayout, resetLayout } = useDesign();
  const { notify } = useToast();
  const { setup } = design;
  const items = pieces; // products × quantity, plus furniture the user already owns
  const [selectedId, setSelectedId] = useState(null);
  const [showGrid, setShowGrid] = useState(true);
  const [view, setView] = useState("2d");
  const [saveOpen, setSaveOpen] = useState(false);

  // Make sure every piece has a position (e.g. after items changed on the dashboard).
  useEffect(() => {
    if (items.some((item) => !design.layout[item.id])) {
      setLayout((current) => completeLayout(items, current, room));
    }
  }, [items, design.layout, room, setLayout]);

  const palette = design.palette?.length ? design.palette : STYLE_BY_ID[setup.style]?.palette ?? [];
  const overlaps = useMemo(() => findOverlaps(items, design.layout), [items, design.layout]);
  const selected = items.find((item) => item.id === selectedId) ?? null;

  const moveItem = useCallback(
    (id, placement) => setLayout((current) => ({ ...current, [id]: placement })),
    [setLayout],
  );

  const rotateItem = useCallback(
    (id) => {
      const item = items.find((i) => i.id === id);
      const current = design.layout[id];
      if (!item || !current) return;
      const rotation = (current.rotation + 90) % 360;
      if (!fitsInRoom(item, rotation, room)) {
        notify(`The ${item.name} is too long to turn that way in this room.`, "error");
        return;
      }
      moveItem(id, clampToRoom(item, { ...current, rotation }, room));
    },
    [items, design.layout, room, moveItem, notify],
  );

  if (!items.length) {
    return (
      <EmptyState
        title="Nothing to arrange yet"
        text="Generate a design first. Its furniture appears here, drawn to scale, ready to drag into place."
        action={{ to: "/setup", label: "Design your space" }}
      />
    );
  }

  const overlapPartner = (id) =>
    overlaps.pairs
      .filter(([a, b]) => a.id === id || b.id === id)
      .map(([a, b]) => CATEGORIES[(a.id === id ? b : a).category]?.label.toLowerCase());

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-5 pt-10 sm:px-8 lg:pt-14">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-[clamp(2.4rem,5vw,4rem)] text-olive">Floor plan</h1>
            <p className="mt-2 text-ink/60">
              {STYLE_BY_ID[setup.style]?.label} {ROOM_BY_ID[setup.roomType]?.label.toLowerCase()},{" "}
              {formatMeters(setup.lengthCm)} by {formatMeters(setup.widthCm)}. Drag pieces to move them; select one
              and press R to rotate.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/design" className="btn btn-ghost">Back to design</Link>
            <button type="button" className="btn btn-primary" onClick={() => setSaveOpen(true)}>
              <Bookmark className="h-4 w-4" aria-hidden /> {design.id ? "Save changes" : "Save design"}
            </button>
          </div>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_300px]">
          <div className="panel overflow-hidden">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-2 border-b border-linen px-4 py-3">
              <div className="mr-2 inline-flex rounded-full border border-sand bg-paper p-1" role="tablist" aria-label="View">
                {[["2d", "2D plan"], ["3d", "3D view"]].map(([id, text]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={view === id}
                    onClick={() => setView(id)}
                    className={`rounded-full px-3.5 py-1 text-sm transition-colors ${view === id ? "bg-olive text-ivory" : "text-ink/70"}`}
                  >
                    {text}
                  </button>
                ))}
              </div>
              {view === "2d" && (<>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => selected && rotateItem(selected.id)}
                disabled={!selected}
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden /> Rotate 90°
              </button>
              <button
                type="button"
                className={`btn btn-sm ${showGrid ? "btn-secondary" : "btn-ghost"}`}
                onClick={() => setShowGrid((v) => !v)}
                aria-pressed={showGrid}
              >
                <Grid3x3 className="h-3.5 w-3.5" aria-hidden /> Grid and snap
              </button>
              </>)}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  resetLayout();
                  setSelectedId(null);
                  notify("Layout reset.");
                }}
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden /> Reset layout
              </button>
              <span className="ml-auto text-sm text-ink/55">
                {selected ? selected.name : "Select a piece to rotate it"}
              </span>
            </div>

            <div className="bg-ivory/50 p-3 sm:p-6">
              {view === "3d" ? (
                <Suspense fallback={<div className="flex aspect-[4/3] items-center justify-center text-sm text-ink/55">Loading 3D view</div>}>
                  <Room3D room={room} pieces={items} layout={design.layout} palette={palette} />
                  <p className="mt-3 text-center text-[0.8rem] text-ink/50">
                    Drag to orbit, scroll to zoom. Simple shapes at real sizes; switch to 2D to move pieces.
                  </p>
                </Suspense>
              ) : (
              <FloorPlanCanvas
                items={items}
                layout={design.layout}
                room={room}
                palette={palette}
                selectedId={selectedId}
                overlapIds={overlaps.ids}
                showGrid={showGrid}
                snap={showGrid}
                onSelect={setSelectedId}
                onMove={moveItem}
                onRotate={rotateItem}
              />
              )}
            </div>
          </div>

          <aside className="space-y-4">
            <div
              className={`rounded-[20px] px-5 py-4 text-sm leading-relaxed ${
                overlaps.pairs.length ? "bg-alert-soft text-alert" : "bg-sage-soft text-olive"
              }`}
              role="status"
            >
              {overlaps.pairs.length
                ? `${overlaps.ids.size} pieces overlap. Drag the highlighted pieces apart.`
                : "No overlaps. Every piece sits inside the room."}
            </div>

            <div className="panel p-5">
              <h2 className="text-xl">Pieces</h2>
              <ul className="mt-3 divide-y divide-linen">
                {items.map((item) => {
                  const partners = overlapPartner(item.id);
                  const isRug = CATEGORIES[item.category]?.underlay;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className={`flex w-full items-start gap-3 rounded-xl px-2 py-3 text-left transition-colors ${
                          selectedId === item.id ? "bg-linen" : "hover:bg-linen/50"
                        }`}
                      >
                        <span
                          className={`mt-1 h-3 w-3 shrink-0 rounded-full ${partners.length ? "bg-alert" : "bg-sage"}`}
                          aria-hidden
                        />
                        <span className="min-w-0">
                          <span className="block text-[0.92rem] font-medium">{CATEGORIES[item.category]?.label}</span>
                          <span className="block truncate text-[0.8rem] text-ink/55">{item.name}</span>
                          <span className={`block text-[0.78rem] ${partners.length ? "text-alert" : "text-ink/45"}`}>
                            {partners.length
                              ? `Overlaps the ${partners.join(" and ")}`
                              : isRug
                                ? "Sits under other pieces"
                                : item.owned
                                  ? `Already yours, about ${Math.round(item.width_cm)} × ${Math.round(item.depth_cm)} cm`
                                  : `${Math.round(item.width_cm)} × ${Math.round(item.depth_cm)} cm`}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <p className="px-1 text-[0.8rem] leading-relaxed text-ink/50">
              Keyboard: Tab to a piece, arrow keys move it 5 cm (Shift for 25 cm), R rotates. Rugs can sit under
              other furniture.
            </p>
          </aside>
        </div>
      </div>
      <SaveDesignDialog open={saveOpen} onClose={() => setSaveOpen(false)} />
    </PageTransition>
  );
}
