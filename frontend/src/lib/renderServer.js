// Talks to the AI render server (ai_render/render_server.py) directly from the
// browser. It runs on the user's Colab GPU behind a temporary tunnel address.
// Pictures take a minute or more, so they run as jobs that we poll.

const TUNNEL_SUFFIXES = [".trycloudflare.com", ".ngrok-free.app", ".ngrok.io", ".ngrok.app", ".gradio.live"];

/** The cleaned-up address, or throws with a message the user can act on. */
export function checkServerUrl(raw) {
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Paste the full address the Colab notebook prints, starting with https://");
  }
  const host = url.hostname.toLowerCase();
  const local = url.protocol === "http:" && (host === "localhost" || host === "127.0.0.1");
  const tunnel = url.protocol === "https:" && TUNNEL_SUFFIXES.some((s) => host.endsWith(s));
  if (!local && !tunnel) {
    throw new Error("Use the https://...trycloudflare.com address the Colab notebook prints "
      + "(or http://localhost:8100 for the preview server).");
  }
  return `${url.protocol}//${url.host}`;
}

async function call(base, path, { method = "GET", body, timeout = 30000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  let response;
  try {
    response = await fetch(`${checkServerUrl(base)}${path}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    if (error.name === "AbortError") throw new Error("The render server took too long to answer. Try again.");
    if (error.message?.startsWith("Paste") || error.message?.startsWith("Use the")) throw error;
    throw new Error("Can't reach the render server. Check the Colab notebook is still running and the address "
      + "is the current one (it changes every time the notebook restarts).");
  } finally {
    clearTimeout(timer);
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    // Tunnels answer with an HTML page when the notebook has stopped.
  }
  if (!response.ok) {
    const detail = Array.isArray(data?.detail)
      ? data.detail.map((d) => d.msg).join(" ")
      : data?.detail;
    throw new Error(detail || (response.status >= 500
      ? "The render server isn't answering. The Colab notebook may have stopped; run it again."
      : `The render server answered ${response.status}.`));
  }
  return data;
}

export const serverHealth = (base) => call(base, "/health", { timeout: 15000 });

/** Guess the floor shape from the photo. */
export const analyzeFloor = (base, image) => call(base, "/analyze", { method: "POST", body: { image }, timeout: 120000 });

/** Where every piece will go, drawn on the photo (no AI, quick). */
export const previewScene = (base, scene) => call(base, "/preview", { method: "POST", body: scene, timeout: 60000 });

export const startJob = (base, scene) => call(base, "/jobs", { method: "POST", body: scene, timeout: 60000 });

export const jobStatus = (base, id) => call(base, `/jobs/${id}`, { timeout: 30000 });

/** Start a picture and wait for it, reporting progress. Resolves with the result. */
export async function drawScene(base, scene, onProgress, { signal } = {}) {
  const { id } = await startJob(base, scene);
  let failures = 0;
  for (;;) {
    if (signal?.aborted) throw new Error("Stopped.");
    await new Promise((resolve) => setTimeout(resolve, 2500));
    let job;
    try {
      job = await jobStatus(base, id);
      failures = 0;
    } catch (error) {
      failures += 1;
      if (failures >= 4) throw error;   // a few blips in a tunnel are normal
      continue;
    }
    onProgress?.(job);
    if (job.status === "done") return job.result;
    if (job.status === "error") throw new Error(job.error || "The picture failed.");
  }
}
