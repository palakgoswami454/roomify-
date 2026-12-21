import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Loader2, Sparkles } from "lucide-react";
import BeforeAfter from "./BeforeAfter";
import { renderRoom, renderServerHealth } from "../lib/api";
import { useToast } from "../context/ToastContext";

const URL_KEY = "roomify.renderUrl";
const NOTEBOOK_PATH = "ai_render/roomify_render_colab.ipynb";

function readUrl() {
  try {
    return localStorage.getItem(URL_KEY) ?? "";
  } catch {
    return "";
  }
}

/**
 * "See it in your room": sends the room photo and the plan to the AI render
 * server and shows the result next to the original.
 */
export default function AIRender({ setup, items, render, onRendered }) {
  const { notify } = useToast();
  const [url, setUrl] = useState(readUrl);
  const [server, setServer] = useState(null); // { status, mode, detail } | { error }
  const [checking, setChecking] = useState(false);
  const [clearFurniture, setClearFurniture] = useState(!(setup.owned?.length > 0));
  const [strength, setStrength] = useState(0.75);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const timer = useRef();

  useEffect(() => () => clearInterval(timer.current), []);

  const saveUrl = (value) => {
    setUrl(value);
    setServer(null);
    try {
      localStorage.setItem(URL_KEY, value.trim());
    } catch {
      // Not remembered between visits; still works for this one.
    }
  };

  const check = async () => {
    setChecking(true);
    try {
      setServer(await renderServerHealth(url.trim()));
    } catch (error) {
      setServer({ error: error.message });
    } finally {
      setChecking(false);
    }
  };

  const generate = async () => {
    setBusy(true);
    setElapsed(0);
    const started = Date.now();
    timer.current = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    try {
      const result = await renderRoom({ renderUrl: url.trim(), photo: setup.photo, setup, items, clearFurniture, strength });
      onRendered({ image: result.image, prompt: result.prompt, seed: result.seed, cleared: result.cleared, createdAt: new Date().toISOString() });
      notify(`Picture ready in ${Math.round(result.seconds)} seconds.`);
    } catch (error) {
      notify(error.message, "error");
    } finally {
      clearInterval(timer.current);
      setBusy(false);
    }
  };

  if (!setup.photo) {
    return (
      <section className="panel mt-6 p-6" aria-labelledby="ai-heading">
        <h2 id="ai-heading" className="text-2xl">See it in your room</h2>
        <p className="mt-2 text-sm text-ink/65">
          The AI picture redraws a photo of your room with this furniture.{" "}
          <Link to="/setup" className="text-olive underline underline-offset-4">Add a room photo</Link> to use it.
        </p>
      </section>
    );
  }

  const ready = server && !server.error && server.status === "ready";

  return (
    <section className="panel mt-6 p-6 sm:p-7" aria-labelledby="ai-heading">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h2 id="ai-heading" className="text-2xl">See it in your room</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink/65">
            An AI concept render of your photo with furniture like the pieces above, in the same style and colours.
            It shows similar pieces, not the exact products. It runs on a free Google Colab GPU: open{" "}
            <code className="rounded bg-linen px-1.5 py-0.5 text-[0.8rem]">{NOTEBOOK_PATH}</code> from the repo in Colab,
            choose a T4 GPU, run all cells, and paste the address it prints here.
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_auto]">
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
            {checking && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Check connection
          </button>
        </div>
      </div>

      {server && (
        <p className={`mt-3 text-sm ${server.error || server.status === "error" ? "text-alert" : "text-sage-deep"}`} role="status">
          {server.error
            ? server.error
            : server.status === "ready"
              ? server.mode === "fake"
                ? "Connected to the preview server (no AI model). Pictures will be tinted copies of your photo."
                : "Connected. The models are loaded."
              : server.status === "error"
                ? `The server couldn't load its models: ${server.detail}`
                : `Connected, still loading: ${server.detail ?? "starting"}. Check again in a minute.`}
        </p>
      )}

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <label className="flex cursor-pointer items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[var(--color-olive)]"
            checked={clearFurniture}
            onChange={(e) => setClearFurniture(e.target.checked)}
          />
          <span>
            Clear the furniture in the photo first
            <span className="block text-[0.8rem] text-ink/55">
              {setup.owned?.length ? "Off by default because you're keeping some pieces." : "Best for rooms that aren't empty."}
            </span>
          </span>
        </label>
        <label className="block text-sm">
          <span className="flex justify-between">
            <span>How much to change</span>
            <span className="text-ink/55 tabular-nums">{Math.round(strength * 100)}%</span>
          </span>
          <input
            type="range"
            min={0.5}
            max={0.9}
            step={0.05}
            value={strength}
            onChange={(e) => setStrength(Number(e.target.value))}
            className="mt-2 w-full accent-[var(--color-olive)]"
            aria-label="How much to change the photo"
          />
          <span className="flex justify-between text-[0.75rem] text-ink/45">
            <span>Keep my room</span>
            <span>Reimagine it</span>
          </span>
        </label>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary" onClick={generate} disabled={!ready || busy || !items.length}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
          {busy ? `Drawing your room (${elapsed}s)` : render ? "Draw it again" : "Draw my room"}
        </button>
        {!ready && <span className="text-sm text-ink/55">Check the connection first.</span>}
      </div>

      {render && (
        <div className="mt-6">
          <BeforeAfter before={setup.photo} after={render.image} beforeLabel="Your photo" afterLabel="AI concept render" />
          <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
            <p className="max-w-2xl text-[0.78rem] leading-relaxed text-ink/50">
              AI concept render{render.cleared ? " (existing furniture cleared first)" : ""}. Prompt: {render.prompt}
            </p>
            <a href={render.image} download="roomify-ai-render.jpg" className="btn btn-secondary btn-sm">
              <Download className="h-3.5 w-3.5" aria-hidden /> Download
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
