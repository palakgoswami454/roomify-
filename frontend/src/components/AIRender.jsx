import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Download, Eye, LayoutGrid, Loader2, ScanLine, Sparkles } from "lucide-react";
import BeforeAfter from "./BeforeAfter";
import FloorShape from "./render/FloorShape";
import LayoutThumb from "./render/LayoutThumb";
import { prepareRender } from "../lib/api";
import { layoutOptions, wallsInView } from "../lib/arrange";
import { CATEGORIES } from "../lib/constants";
import { analyzeFloor, checkServerUrl, drawScene, previewScene, serverHealth } from "../lib/renderServer";
import { useDesign } from "../context/DesignContext";
import { useToast } from "../context/ToastContext";

const URL_KEY = "roomify.renderUrl";
const NOTEBOOK_URL = "https://colab.research.google.com/github/palakgoswami454/roomify-/blob/main/ai_render/roomify_render_colab.ipynb";
const DEFAULT_QUAD = [[0.22, 0.52], [0.78, 0.52], [1.1, 0.95], [-0.1, 0.95]];
const WALL_NAMES = { top: "Top", right: "Right", bottom: "Bottom", left: "Left" };
const MAX_RESULTS = 4;

function readUrl() {
  try {
    return localStorage.getItem(URL_KEY) ?? "";
  } catch {
    return "";
  }
}

function usePhotoAspect(photo) {
  const [aspect, setAspect] = useState(null);
  useEffect(() => {
    if (!photo) return undefined;
    let live = true;
    const img = new Image();
    img.onload = () => live && setAspect(img.naturalWidth / img.naturalHeight);
    img.src = photo;
    return () => {
      live = false;
    };
  }, [photo]);
  return aspect;
}

const pieceName = (pieces, id) => {
  const p = pieces.find((x) => x.id === id);
  return p ? (CATEGORIES[p.category]?.label ?? p.category) : id;
};

/**
 * "See it in your room": draws the plan's furniture into the room photo.
 * The room itself stays exactly as photographed; only each piece's outline is painted.
 */
export default function AIRender() {
  const { design, room, pieces, setLayout, setRender } = useDesign();
  const { notify } = useToast();
  const { setup, layout, openings = [] } = design;
  const stored = design.render?.calibration ? design.render : null;

  const [url, setUrl] = useState(readUrl);
  const [server, setServer] = useState(null); // { status, mode, detail } | { error }
  const [checking, setChecking] = useState(false);
  const [facing, setFacing] = useState(stored?.calibration.facing ?? "top");
  const [quad, setQuad] = useState(stored?.calibration.quad ?? DEFAULT_QUAD);
  const [detecting, setDetecting] = useState(false);
  const [clearFurniture, setClearFurniture] = useState(!(setup.owned?.length > 0));
  const [previews, setPreviews] = useState({});
  const [previewing, setPreviewing] = useState(false);
  const [jobs, setJobs] = useState({});
  const [showGuide, setShowGuide] = useState({});
  const aspect = usePhotoAspect(setup.photo);
  const detectedOnce = useRef(Boolean(stored));

  const ready = server && !server.error && server.status === "ready";
  const results = stored?.results ?? [];
  const options = useMemo(
    () => layoutOptions(pieces, room, openings, facing, layout),
    [pieces, room, openings, facing, layout],
  );
  const view = wallsInView(facing);

  // Keep the calibration with the design (saved designs reopen lined up).
  useEffect(() => {
    setRender((r) => ({ results: r?.calibration ? r.results ?? [] : [], ...r, calibration: { facing, quad } }));
  }, [facing, quad, setRender]);

  const saveUrl = (value) => {
    setUrl(value);
    setServer(null);
    try {
      localStorage.setItem(URL_KEY, value.trim());
    } catch {
      // Not remembered between visits; still works for this one.
    }
  };

  const detect = useCallback(async () => {
    setDetecting(true);
    try {
      const found = await analyzeFloor(url, setup.photo);
      setQuad(found.quad);
      notify(found.detected
        ? "Floor found. Check the shape matches your photo and adjust if needed."
        : "Couldn't see enough floor to find it. Drag the shape onto the floor by hand.", found.detected ? "success" : "error");
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setDetecting(false);
    }
  }, [url, setup.photo, notify]);

  const check = async () => {
    setChecking(true);
    try {
      checkServerUrl(url);
      const health = await serverHealth(url);
      setServer(health);
      if (health.status === "ready" && !detectedOnce.current) {
        detectedOnce.current = true;
        detect();
      }
    } catch (error) {
      setServer({ error: error.message });
    } finally {
      setChecking(false);
    }
  };

  const buildScene = useCallback(async (option) => {
    const prepared = await prepareRender({
      setup, pieces, layout: option.layout, facing, includeOwned: clearFurniture && setup.owned?.length > 0,
    });
    return {
      image: setup.photo,
      room: prepared.room,
      quad,
      pieces: prepared.pieces,
      clear_furniture: clearFurniture,
      style_prompt: prepared.style_prompt,
      negative_prompt: prepared.negative_prompt,
    };
  }, [setup, pieces, facing, quad, clearFurniture]);

  // Placement previews on the photo whenever the shape, the wall or the options change.
  const previewKey = JSON.stringify([ready, facing, quad, clearFurniture, options.map((o) => [o.key, o.layout])]);
  useEffect(() => {
    if (!ready) return undefined;
    let live = true;
    const timer = setTimeout(async () => {
      setPreviewing(true);
      const next = {};
      for (const option of options) {
        try {
          next[option.key] = await previewScene(url, await buildScene(option));
        } catch (error) {
          next[option.key] = { error: error.message };
        }
        if (!live) return;
      }
      setPreviews(next);
      setPreviewing(false);
    }, 500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey]);

  const draw = async (option) => {
    setJobs((j) => ({ ...j, [option.key]: { status: "queued", progress: "Sending to the render server" } }));
    try {
      const scene = await buildScene(option);
      const result = await drawScene(url, scene, (job) => setJobs((j) => ({ ...j, [option.key]: job })));
      const entry = {
        id: `${option.key}-${Date.now()}`,
        key: option.key,
        label: option.label,
        layout: option.layout,
        image: result.image,
        guide: result.guide,
        placed: result.placed,
        skipped: result.skipped,
        cleared: result.cleared,
        seconds: result.seconds,
        createdAt: new Date().toISOString(),
      };
      setRender((r) => ({ ...r, results: [entry, ...(r?.results ?? []).filter((x) => x.key !== option.key)].slice(0, MAX_RESULTS) }));
      notify(`${option.label}: ready in ${Math.round(result.seconds)} seconds.`);
    } catch (error) {
      notify(`${option.label}: ${error.message}`, "error");
    } finally {
      setJobs((j) => {
        const { [option.key]: _done, ...rest } = j;
        return rest;
      });
    }
  };

  const drawAll = () => options.filter((o) => !jobs[o.key] && !previews[o.key]?.error).forEach((o) => draw(o));

  const applyLayout = (entry) => {
    setLayout(entry.layout);
    notify(`Floor plan updated to "${entry.label}".`);
  };

  if (!setup.photo) {
    return (
      <section className="panel mt-6 p-6" aria-labelledby="ai-heading">
        <h2 id="ai-heading" className="text-2xl">See it in your room</h2>
        <p className="mt-2 text-sm text-ink/65">
          Draws this furniture into a photo of your room, with the room itself left exactly as it is.{" "}
          <Link to="/setup" className="text-olive underline underline-offset-4">Add a room photo</Link> to use it.
        </p>
      </section>
    );
  }

  const firstPreview = options.map((o) => previews[o.key]).find((p) => p && !p.error);
  const shapeError = options.map((o) => previews[o.key]).find((p) => p?.error)?.error;
  const busyCount = Object.keys(jobs).length;

  return (
    <section className="panel mt-6 p-6 sm:p-7" aria-labelledby="ai-heading">
      <div className="max-w-2xl">
        <h2 id="ai-heading" className="text-2xl">See it in your room</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink/65">
          Draws the furniture into your photo at its real size and position. Your walls, floor, windows and doors stay
          exactly as photographed: only the space each piece takes up is painted. The pieces are AI drawings in the
          same type, colours and style, not photos of the exact products. It runs on a free Google Colab GPU:{" "}
          <a href={NOTEBOOK_URL} target="_blank" rel="noreferrer" className="text-olive underline underline-offset-4">
            open the notebook in Colab
          </a>
          , choose a T4 GPU, run all cells, and paste the address it prints here.
        </p>
      </div>

      {/* 1. Connect */}
      <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_auto]">
        <label className="block">
          <span className="label">Render server address</span>
          <input
            className="field mt-2"
            placeholder="https://something.trycloudflare.com"
            value={url}
            onChange={(e) => saveUrl(e.target.value)}
            spellCheck={false}
          />
        </label>
        <div className="flex items-end">
          <button type="button" className="btn btn-secondary" onClick={check} disabled={!url.trim() || checking}>
            {checking && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Connect
          </button>
        </div>
      </div>
      {server && (
        <p className={`mt-3 text-sm ${server.error || server.status === "error" ? "text-alert" : "text-sage-deep"}`} role="status">
          {server.error
            ? server.error
            : server.status === "ready"
              ? server.mode === "fake"
                ? "Connected to the preview server: pieces are drawn as flat shapes, no AI."
                : "Connected. The models are loaded."
              : server.status === "error"
                ? `The server couldn't load its models: ${server.detail}`
                : `Connected, still loading: ${server.detail ?? "starting"}. Connect again in a minute.`}
        </p>
      )}

      {/* 2. Line up the photo */}
      <div className="mt-8 border-t border-ink/10 pt-6">
        <h3 className="text-xl">Line up your photo with the floor plan</h3>
        <div className="mt-4 grid gap-6 lg:grid-cols-[220px_1fr]">
          <div>
            <p className="text-sm font-medium">Which wall is your photo looking at?</p>
            <p className="mt-1 text-[0.8rem] text-ink/55">Tap a wall on the plan. The dot is you, taking the photo.</p>
            <LayoutThumb room={room} pieces={pieces} layout={layout} openings={openings} facing={facing}
              onPickWall={setFacing} className="mt-3 w-full" />
            <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Wall the photo looks at">
              {Object.entries(WALL_NAMES).map(([wall, name]) => (
                <button
                  key={wall}
                  type="button"
                  role="radio"
                  aria-checked={facing === wall}
                  onClick={() => setFacing(wall)}
                  className={`rounded-full border px-3 py-1.5 text-[0.8rem] ${facing === wall ? "border-olive bg-olive text-ivory" : "border-sand bg-paper"}`}
                >
                  {name} wall
                </button>
              ))}
            </div>
            <p className="mt-3 text-[0.78rem] leading-relaxed text-ink/55">
              In your photo, the plan&apos;s {view.left} wall is on the left and its {view.right} wall on the right.
            </p>
          </div>

          <div>
            <p className="text-sm font-medium">Mark the floor in your photo</p>
            <p className="mt-1 text-[0.8rem] leading-relaxed text-ink/55">
              Drag the round handles onto the two back corners, where the back wall meets the floor. Drag the square
              handles so the dashed lines run along the bottom of the side walls. If a corner is out of the photo,
              put it where it would be.
            </p>
            <div className="mt-3">
              <FloorShape photo={setup.photo} aspect={aspect} quad={quad} onChange={setQuad} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="button" className="btn btn-secondary btn-sm" onClick={detect} disabled={!ready || detecting}>
                {detecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ScanLine className="h-3.5 w-3.5" aria-hidden />}
                Find the floor for me
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuad(DEFAULT_QUAD)}>Reset shape</button>
              {previewing && <span className="text-[0.8rem] text-ink/55">Checking placement…</span>}
            </div>
            {shapeError && <p className="mt-2 text-sm text-alert" role="alert">{shapeError}</p>}
            {firstPreview && !shapeError && (
              <p className="mt-2 text-[0.8rem] text-ink/60" role="status">
                From this shape, your camera is about {(firstPreview.camera.height_cm / 100).toFixed(1)} m above the floor
                and {(firstPreview.camera.v_cm / 100).toFixed(1)} m from the back wall. If that sounds wrong, adjust the handles.
                {firstPreview.warnings.map((w) => <span key={w} className="mt-1 block text-alert">{w}</span>)}
                {firstPreview.camera.v_cm > (facing === "top" || facing === "bottom" ? room.widthCm : room.lengthCm) + 60 && (
                  <span className="mt-1 block text-alert">
                    That&apos;s further than the room is deep ({((facing === "top" || facing === "bottom" ? room.widthCm : room.lengthCm) / 100).toFixed(1)} m).
                    Check the back corners sit on the back wall&apos;s bottom edge, and that the room size and the wall chosen are right.
                  </span>
                )}
              </p>
            )}
            {!ready && <p className="mt-2 text-[0.8rem] text-ink/55">Connect to the render server to see where each piece will go.</p>}
          </div>
        </div>
      </div>

      {/* 3. Layout options */}
      <div className="mt-8 border-t border-ink/10 pt-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-xl">Layout options</h3>
            <p className="mt-1 text-sm text-ink/60">Check where each piece lands, then draw the ones you like.</p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--color-olive)]" checked={clearFurniture}
                onChange={(e) => setClearFurniture(e.target.checked)} />
              <span>
                Remove the furniture already in the photo
                <span className="block text-[0.75rem] text-ink/50">
                  {setup.owned?.length ? "Your own pieces are then drawn in their plan spots." : "Windows and doors are never touched."}
                </span>
              </span>
            </label>
            <button type="button" className="btn btn-primary" onClick={drawAll} disabled={!ready || busyCount > 0 || !options.length}>
              <Sparkles className="h-4 w-4" aria-hidden /> Draw all {options.length}
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {options.map((option) => {
            const preview = previews[option.key];
            const job = jobs[option.key];
            return (
              <article key={option.key} className="rounded-[22px] border border-ink/10 bg-paper p-4">
                <div className="flex items-start gap-4">
                  <LayoutThumb room={room} pieces={pieces} layout={option.layout} openings={openings} facing={facing}
                    className="w-24 shrink-0" />
                  <div className="min-w-0">
                    <h4 className="font-medium">{option.label}</h4>
                    <p className="text-[0.8rem] text-ink/55">{option.note}</p>
                  </div>
                </div>
                {preview?.guide && (
                  <img src={preview.guide} alt={`Where each piece goes for ${option.label}`}
                    className="mt-3 w-full rounded-2xl" style={aspect ? { aspectRatio: aspect } : undefined} />
                )}
                {preview?.skipped?.length > 0 && (
                  <p className="mt-2 text-[0.78rem] text-ink/55">
                    Not in the photo: {preview.skipped.map((s) => `${pieceName(pieces, s.id).toLowerCase()} (${s.reason})`).join(", ")}.
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => draw(option)}
                    disabled={!ready || Boolean(job) || Boolean(preview?.error) || preview?.placed?.length === 0}>
                    {job ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Sparkles className="h-3.5 w-3.5" aria-hidden />}
                    {job ? "Drawing…" : "Draw this layout"}
                  </button>
                  {job && (
                    <span className="text-[0.8rem] text-ink/60" role="status">
                      {job.status === "queued" && job.queue_position ? `Waiting (number ${job.queue_position} in line)` : job.progress}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* 4. Pictures */}
      {results.length > 0 && (
        <div className="mt-8 border-t border-ink/10 pt-6">
          <h3 className="text-xl">Your pictures</h3>
          <div className="mt-4 space-y-8">
            {results.map((entry) => (
              <figure key={entry.id}>
                <BeforeAfter before={setup.photo} after={showGuide[entry.id] && entry.guide ? entry.guide : entry.image}
                  beforeLabel="Your photo" afterLabel={entry.label} aspect={aspect} muted={false} />
                <figcaption className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="max-w-xl text-[0.78rem] leading-relaxed text-ink/55">
                    {entry.label}. AI drawings of similar pieces{entry.cleared ? "; existing furniture removed first" : ""}.
                    {entry.skipped?.length > 0 && ` Not in view: ${entry.skipped.map((s) => pieceName(pieces, s.id).toLowerCase()).join(", ")}.`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {entry.guide && (
                      <button type="button" className="btn btn-ghost btn-sm" aria-pressed={Boolean(showGuide[entry.id])}
                        onClick={() => setShowGuide((g) => ({ ...g, [entry.id]: !g[entry.id] }))}>
                        <Eye className="h-3.5 w-3.5" aria-hidden /> {showGuide[entry.id] ? "Show picture" : "Show placement"}
                      </button>
                    )}
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => applyLayout(entry)}>
                      {entry.key === "current" ? <Check className="h-3.5 w-3.5" aria-hidden /> : <LayoutGrid className="h-3.5 w-3.5" aria-hidden />}
                      Use this layout
                    </button>
                    <a href={entry.image} download={`roomify-${entry.key}.jpg`} className="btn btn-secondary btn-sm">
                      <Download className="h-3.5 w-3.5" aria-hidden /> Download
                    </a>
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
