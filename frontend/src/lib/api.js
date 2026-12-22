// All calls to the FastAPI backend go through here.
// In development Vite proxies /api to http://127.0.0.1:8000 (see vite.config.js).
// For a deployed backend, set VITE_API_URL, e.g. https://roomify-api.example.com/api

const API_BASE = import.meta.env.VITE_API_URL || "/api";
// A deployed free backend sleeps when idle and takes up to a minute to wake.
const DEPLOYED = Boolean(import.meta.env.VITE_API_URL);
const TIMEOUT_MS = DEPLOYED ? 75000 : 15000;
const UNREACHABLE = DEPLOYED
  ? "Can't reach the Roomify server. It may be waking up after being idle; try again in a few seconds."
  : "Can't reach the Roomify server. Start the backend (uvicorn app.main:app --port 8000) and try again.";

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, { method = "GET", body, timeout = TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    throw new ApiError(
      error.name === "AbortError"
        ? "The Roomify server took too long to respond. Try again."
        : UNREACHABLE,
      0,
    );
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // Non-JSON response (e.g. the proxy's 502 page when the backend is down).
  }

  if (!response.ok) {
    if (response.status >= 500 && !data?.detail) {
      throw new ApiError(
        UNREACHABLE,
        response.status,
      );
    }
    throw new ApiError(data?.detail || `Request failed (${response.status}).`, response.status);
  }
  return data;
}

/** Build a full room plan within budget. */
export const getRecommendations = (setup) =>
  request("/recommend", {
    method: "POST",
    body: {
      room_type: setup.roomType,
      length_cm: setup.lengthCm,
      width_cm: setup.widthCm,
      budget: setup.budget,
      style: setup.style,
      categories: setup.categories,
      catalog: setup.catalog ?? "real",
      room_palette: setup.matchRoomColours && setup.roomPalette?.length ? setup.roomPalette : null,
      quantities: setup.quantities ?? {},
      owned: setup.owned ?? [],
    },
  });

/** Other products for one category (used by Replace and Add item). */
export const getAlternatives = (setup, category, excludeIds = []) =>
  request("/alternatives", {
    method: "POST",
    body: {
      room_type: setup.roomType,
      length_cm: setup.lengthCm,
      width_cm: setup.widthCm,
      style: setup.style,
      catalog: setup.catalog ?? "real",
      category,
      exclude_ids: excludeIds,
      limit: 12,
    },
  });

export const checkHealth = () => request("/health");

/** A product photo served through our API (same origin), so canvases can export it. */
export const proxiedImage = (url) => (url ? `${API_BASE}/image?url=${encodeURIComponent(url)}` : null);

/**
 * Colours, tone and (when the ML extras are installed) room type, style and the
 * furniture already in the photo. The first call can take a while because the
 * backend loads its models, so this gets a long timeout.
 */
export const analyzePhoto = (dataUrl) =>
  request("/analyze-photo", { method: "POST", body: { image: dataUrl }, timeout: 180000 });

/** Floor plan -> scene for the AI render server (positions as seen in the photo, heights, descriptions). */
export const prepareRender = ({ setup, pieces, layout, facing, includeOwned }) =>
  request("/render/prepare", {
    method: "POST",
    body: {
      style: setup.style,
      room_type: setup.roomType,
      room_length_cm: setup.lengthCm,
      room_width_cm: setup.widthCm,
      facing_wall: facing,
      include_owned: includeOwned,
      pieces: pieces.filter((p) => layout[p.id]).map((p) => ({
        id: p.id,
        category: p.category,
        name: p.name ?? "",
        colour: p.colour ?? "",
        material: p.material ?? "",
        width_cm: p.width_cm,
        depth_cm: p.depth_cm,
        height_cm: p.height_cm ?? null,
        shape: p.shape === "round" ? "round" : "rect",
        cx: layout[p.id].cx,
        cy: layout[p.id].cy,
        rotation: layout[p.id].rotation ?? 0,
        owned: Boolean(p.owned),
      })),
    },
  });
