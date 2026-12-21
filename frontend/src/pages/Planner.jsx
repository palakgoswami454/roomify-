import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle, Bookmark, CircleCheck, DoorOpen, Download, FlipHorizontal, Grid3x3, RotateCw, Sparkles,
  SquareDashed, Trash2,
} from "lucide-react";
import PageTransition from "../components/PageTransition";
import EmptyState from "../components/EmptyState";
import FloorPlanCanvas from "../components/planner/FloorPlanCanvas";
import SaveDesignDialog from "../components/SaveDesignDialog";
import { useDesign } from "../context/DesignContext";
import { useToast } from "../context/ToastContext";
import { CATEGORIES, ROOM_BY_ID, STYLE_BY_ID } from "../lib/constants";
import { clampToRoom, completeLayout, findOverlaps, fitsInRoom } from "../lib/layout";
import { checkLayout } from "../lib/clearance";
import { export3dPng, exportPlanPng } from "../lib/exportPlan";
import { formatMeters } from "../lib/format";

// three.js is large, so the 3D view loads only when it is opened.
const Room3D = lazy(() => import("../components/planner/Room3D"));

const WALLS = [["top", "Top"], ["right", "Right"], ["bottom", "Bottom"], ["left", "Left"]];

export default function Planner() {
  const { design, room, pieces, setLayout, resetLayout, addOpening, updateOpening, removeOpening } = useDesign();
  const { notify } = useToast();
  const { setup } = design;
  const openings = design.openings ?? [];
  const items = pieces; // products × quantity, plus furniture the user already owns
  const [selectedId, setSelectedId] = useState(null);
  const [selectedOpeningId, setSelectedOpeningId] = useState(null);
  const [showGrid, setShowGrid] = useState(true);
  const [view, setView] = useState("2d");
  const [saveOpen, setSaveOpen] = useState(false);
  const [newWall, setNewWall] = useState("bottom");
  const svgRef = useRef(null);
  const view3dRef = useRef(null);

  // Make sure every piece has a position (e.g. after items changed on the dashboard).
  useEffect(() => {
    if (items.some((item) => !design.layout[item.id])) {
      setLayout((current) => completeLayout(items, current, room));
    }
  }, [items, design.layout, room, setLayout]);

  const palette = design.palette?.length ? design.palette : STYLE_BY_ID[setup.style]?.palette ?? [];
  const overlaps = useMemo(() => findOverlaps(items, design.layout), [items, design.layout]);
  const issues = useMemo(() => checkLayout(items, design.layout, room, openings), [items, design.layout, room, openings]);
  const warningIds = useMemo(() => new Set(issues.filter((i) => i.severity === "warning").flatMap((i) => i.ids)), [issues]);
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const selectedOpening = openings.find((o) => o.id === selectedOpeningId) ?? null;
  const title = `${STYLE_BY_ID[setup.style]?.label} ${ROOM_BY_ID[setup.roomType]?.label.toLowerCase()}`;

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

  const selectPiece = (id) => {
    setSelectedId(id);
    if (id) setSelectedOpeningId(null);
  };
  const selectOpening = (id) => {
    setSelectedOpeningId(id);
    if (id) setSelectedId(null);
  };

  const add = (type) => {
    addOpening(type, newWall);
    notify(`${type === "door" ? "Door" : "Window"} added to the ${newWall} wall. Drag it into place.`);
  };

  const exportPng = async () => {
    try {
      const subtitle = `${formatMeters(setup.lengthCm)} by ${formatMeters(setup.widthCm)}. Drawn to scale by roomify.`;
      if (view === "3d") await export3dPng(view3dRef.current, title);
      else await exportPlanPng(svgRef.current, title, subtitle);
      notify(view === "3d" ? "3D view downloaded." : "Floor plan downloaded.");
    } catch (error) {
      notify(error.message, "error");
    }
  };

  if (!items.length) {
    return (
      <EmptyState
        title="Nothing to arrange yet"
        text="Generate a design first. Its furniture appears here, drawn to scale, ready to drag into place."
        action={{ to: "/setup", label: "Design your space" }}
      />
    );
  }

  const issuesFor = (id) => issues.filter((i) => i.ids.includes(id));
  const errors = issues.filter((i) => i.severity === "error");

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-5 pt-10 sm:px-8 lg:pt-14">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-[clamp(2.4rem,5vw,4rem)] text-olive">Floor plan</h1>
            <p className="mt-2 max-w-2xl text-ink/60">
              {title}, {formatMeters(setup.lengthCm)} by {formatMeters(setup.widthCm)}. Add your doors and windows,
              then drag pieces into place or let auto-arrange do it. Select a piece and press R to rotate.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/design" className="btn btn-ghost">Back to design</Link>
            <button type="button" className="btn btn-primary" onClick={() => setSaveOpen(true)}>
              <Bookmark className="h-4 w-4" aria-hidden /> {design.id ? "Save changes" : "Save design"}
            </button>
          </div>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="panel overflow-hidden">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-2 border-b border-linen px-4 py-3">
              <div className="mr-1 inline-flex rounded-full border border-sand bg-paper p-1" role="tablist" aria-label="View">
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
              {view === "2d" && (
                <>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => selected && rotateItem(selected.id)} disabled={!selected}>
                    <RotateCw className="h-3.5 w-3.5" aria-hidden /> Rotate
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${showGrid ? "btn-secondary" : "btn-ghost"}`}
                    onClick={() => setShowGrid((v) => !v)}
                    aria-pressed={showGrid}
                  >
                    <Grid3x3 className="h-3.5 w-3.5" aria-hidden /> Grid and snap
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  resetLayout();
                  setSelectedId(null);
                  notify("Arranged. Doors are kept clear and storage has room to open.");
                }}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden /> Auto-arrange
              </button>
              <button type="button" className="btn btn-ghost btn-sm ml-auto" onClick={exportPng}>
                <Download className="h-3.5 w-3.5" aria-hidden /> Download PNG
              </button>
            </div>

            <div className="bg-ivory/50 p-3 sm:p-6">
              {view === "3d" ? (
                <Suspense fallback={<div className="flex aspect-[4/3] items-center justify-center text-sm text-ink/55">Loading 3D view</div>}>
                  <div ref={view3dRef}>
                    <Room3D room={room} pieces={items} layout={design.layout} palette={palette} openings={openings} />
                  </div>
                  <p className="mt-3 text-center text-[0.8rem] text-ink/50">
                    Drag to orbit, scroll to zoom. Simple shapes at real sizes; switch to 2D to move pieces.
                  </p>
                </Suspense>
              ) : (
                <FloorPlanCanvas
                  svgRef={svgRef}
                  items={items}
                  layout={design.layout}
                  room={room}
                  palette={palette}
                  selectedId={selectedId}
                  overlapIds={overlaps.ids}
                  warningIds={warningIds}
                  showGrid={showGrid}
                  snap={showGrid}
                  onSelect={selectPiece}
                  onMove={moveItem}
                  onRotate={rotateItem}
                  openings={openings}
                  selectedOpeningId={selectedOpeningId}
                  onSelectOpening={selectOpening}
                  onMoveOpening={updateOpening}
                />
              )}
            </div>
          </div>

          <aside className="space-y-4">
            {/* Checks */}
            <section className="panel p-5" aria-labelledby="checks-heading">
              <h2 id="checks-heading" className="flex items-center gap-2 text-xl">
                {issues.length ? (
                  <AlertTriangle className={`h-5 w-5 ${errors.length ? "text-alert" : "text-[#B7791F]"}`} aria-hidden />
                ) : (
                  <CircleCheck className="h-5 w-5 text-sage-deep" aria-hidden />
                )}
                {issues.length ? `${issues.length} thing${issues.length > 1 ? "s" : ""} to check` : "Layout looks good"}
              </h2>
              {issues.length === 0 ? (
                <p className="mt-2 text-sm leading-relaxed text-ink/60">
                  No overlaps, doors are clear, and there&apos;s room to walk and open storage.
                  {openings.length === 0 && " Add your doors and windows below so they're checked too."}
                </p>
              ) : (
                <ul className="mt-3 space-y-2" role="status">
                  {issues.map((issue, i) => (
                    <li key={`${issue.kind}-${i}`}>
                      <button
                        type="button"
                        onClick={() => selectPiece(issue.ids[0])}
                        className={`w-full rounded-xl px-3 py-2 text-left text-[0.85rem] leading-snug ${
                          issue.severity === "error" ? "bg-alert-soft text-alert" : "bg-[#F6EBD6] text-[#7A5414]"
                        }`}
                      >
                        {issue.message}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Doors and windows */}
            <section className="panel p-5" aria-labelledby="openings-heading">
              <h2 id="openings-heading" className="text-xl">Doors and windows</h2>
              <div className="mt-3 flex items-center gap-2">
                <label className="text-sm text-ink/60" htmlFor="new-wall">Wall</label>
                <select
                  id="new-wall"
                  value={newWall}
                  onChange={(e) => setNewWall(e.target.value)}
                  className="rounded-full border border-sand bg-paper px-3 py-1.5 text-sm"
                >
                  {WALLS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
                </select>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => add("door")}>
                  <DoorOpen className="h-3.5 w-3.5" aria-hidden /> Add door
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => add("window")}>
                  <SquareDashed className="h-3.5 w-3.5" aria-hidden /> Add window
                </button>
              </div>

              {selectedOpening ? (
                <div className="mt-4 rounded-2xl bg-ivory p-4">
                  <p className="text-sm font-medium">
                    {selectedOpening.type === "door" ? "Door" : "Window"} on the {selectedOpening.wall} wall
                  </p>
                  <label className="mt-3 block text-sm">
                    <span className="flex justify-between text-ink/60">
                      <span>Width</span>
                      <span className="tabular-nums">{Math.round(selectedOpening.width)} cm</span>
                    </span>
                    <input
                      type="range"
                      min={selectedOpening.type === "door" ? 60 : 50}
                      max={selectedOpening.type === "door" ? 180 : 300}
                      step={5}
                      value={selectedOpening.width}
                      onChange={(e) => updateOpening(selectedOpening.id, { width: Number(e.target.value) })}
                      className="mt-1 w-full accent-[var(--color-olive)]"
                    />
                  </label>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {selectedOpening.type === "door" && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => updateOpening(selectedOpening.id, { hinge: selectedOpening.hinge === "end" ? "start" : "end" })}
                      >
                        <FlipHorizontal className="h-3.5 w-3.5" aria-hidden /> Flip swing
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        removeOpening(selectedOpening.id);
                        setSelectedOpeningId(null);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove
                    </button>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-[0.8rem] leading-relaxed text-ink/50">
                  {openings.length
                    ? "Select a door or window on the plan to resize, flip or remove it. Drag it along any wall."
                    : "Doors keep their swing clear; tall furniture is flagged if it blocks a window."}
                </p>
              )}
            </section>

            {/* Pieces */}
            <section className="panel p-5" aria-labelledby="pieces-heading">
              <h2 id="pieces-heading" className="text-xl">Pieces</h2>
              <ul className="mt-3 divide-y divide-linen">
                {items.map((item) => {
                  const own = issuesFor(item.id);
                  const isRug = CATEGORIES[item.category]?.underlay;
                  const tone = own.some((i) => i.severity === "error") ? "bg-alert" : own.length ? "bg-[#B7791F]" : "bg-sage";
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => selectPiece(item.id)}
                        className={`flex w-full items-start gap-3 rounded-xl px-2 py-3 text-left transition-colors ${
                          selectedId === item.id ? "bg-linen" : "hover:bg-linen/50"
                        }`}
                      >
                        <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${tone}`} aria-hidden />
                        <span className="min-w-0">
                          <span className="block text-[0.92rem] font-medium">{CATEGORIES[item.category]?.label}</span>
                          <span className="block truncate text-[0.8rem] text-ink/55">{item.name}</span>
                          <span className="block text-[0.78rem] text-ink/45">
                            {item.owned
                              ? `Already yours, about ${Math.round(item.width_cm)} × ${Math.round(item.depth_cm)} cm`
                              : isRug
                                ? "Sits under other pieces"
                                : `${Math.round(item.width_cm)} × ${Math.round(item.depth_cm)} cm`}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>

            <p className="px-1 text-[0.8rem] leading-relaxed text-ink/50">
              Keyboard: Tab to a piece, door or window; arrow keys move it 5 cm (Shift for 25 cm); R rotates a piece.
            </p>
          </aside>
        </div>
      </div>
      <SaveDesignDialog open={saveOpen} onClose={() => setSaveOpen(false)} />
    </PageTransition>
  );
}
