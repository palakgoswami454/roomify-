// Saved designs live in the browser's localStorage for the MVP.
// Swap these functions for API calls when a database is added.

const DESIGNS_KEY = "roomify.designs.v1";
const DRAFT_KEY = "roomify.draft.v1";

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

/** AI pictures are large: keep the two newest, without their placement guides, so storage doesn't fill up. */
function compact(design) {
  if (!design?.render?.results?.length) return design;
  const results = design.render.results.slice(0, 2).map(({ guide: _guide, ...rest }) => rest);
  return { ...design, render: { ...design.render, results } };
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    if (error?.name === "QuotaExceededError") {
      throw new Error("Browser storage is full. Delete an older saved design and try again.");
    }
    throw new Error("Your browser blocked saving. Check that site storage is allowed.");
  }
}

export const listDesigns = () =>
  read(DESIGNS_KEY, []).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

export const getDesign = (id) => listDesigns().find((d) => d.id === id) ?? null;

/** Insert or update a design; returns the stored copy. */
export function saveDesign(design) {
  const designs = read(DESIGNS_KEY, []);
  const now = new Date().toISOString();
  const id = design.id ?? (crypto.randomUUID?.() ?? String(Date.now()));
  const existing = designs.find((d) => d.id === id);
  const stored = { ...compact(design), id, createdAt: existing?.createdAt ?? now, updatedAt: now };
  write(DESIGNS_KEY, [stored, ...designs.filter((d) => d.id !== id)]);
  return stored;
}

export function deleteDesign(id) {
  write(DESIGNS_KEY, read(DESIGNS_KEY, []).filter((d) => d.id !== id));
}

// The design in progress, so a page refresh doesn't lose work.
export const loadDraft = () => read(DRAFT_KEY, null);
export function saveDraft(draft) {
  try {
    write(DRAFT_KEY, compact(draft));
  } catch {
    // A full disk shouldn't interrupt editing; the draft just isn't kept.
  }
}
