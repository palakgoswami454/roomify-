// Geometry for the 2D floor planner. All units are centimetres.
// The room's length runs left-right (x) and its width runs top-bottom (y).
// Each placement is { cx, cy, rotation } where (cx, cy) is the item's centre.
//
// Rotation is in 90° steps, so every footprint is an axis-aligned rectangle and
// boundary and overlap checks stay exact. A future auto-placement algorithm only
// needs to return placements in this same shape.

import { CATEGORIES } from "./constants";

const EPS = 0.5; // touching edges don't count as overlapping

export function footprint(item, rotation = 0) {
  const quarter = Math.round(rotation / 90) % 2 !== 0;
  return quarter
    ? { w: item.depth_cm, h: item.width_cm }
    : { w: item.width_cm, h: item.depth_cm };
}

export function bounds(item, placement) {
  const { w, h } = footprint(item, placement.rotation);
  return {
    x1: placement.cx - w / 2,
    y1: placement.cy - h / 2,
    x2: placement.cx + w / 2,
    y2: placement.cy + h / 2,
  };
}

/** Keep an item fully inside the room (centred if it is larger than the room). */
export function clampToRoom(item, placement, room) {
  const { w, h } = footprint(item, placement.rotation);
  const clampAxis = (value, size, limit) =>
    size >= limit ? limit / 2 : Math.min(Math.max(value, size / 2), limit - size / 2);
  return {
    ...placement,
    cx: clampAxis(placement.cx, w, room.lengthCm),
    cy: clampAxis(placement.cy, h, room.widthCm),
  };
}

export function fitsInRoom(item, rotation, room) {
  const { w, h } = footprint(item, rotation);
  return w <= room.lengthCm + EPS && h <= room.widthCm + EPS;
}

const isUnderlay = (item) => Boolean(CATEGORIES[item.category]?.underlay);

function intersects(a, b) {
  return a.x1 < b.x2 - EPS && a.x2 > b.x1 + EPS && a.y1 < b.y2 - EPS && a.y2 > b.y1 + EPS;
}

/** Ids of items that overlap another item (rugs are ignored). */
export function findOverlaps(items, layout) {
  const solid = items.filter((item) => !isUnderlay(item) && layout[item.id]);
  const hits = new Set();
  const pairs = [];
  for (let i = 0; i < solid.length; i += 1) {
    for (let j = i + 1; j < solid.length; j += 1) {
      const a = solid[i];
      const b = solid[j];
      if (intersects(bounds(a, layout[a.id]), bounds(b, layout[b.id]))) {
        hits.add(a.id);
        hits.add(b.id);
        pairs.push([a, b]);
      }
    }
  }
  return { ids: hits, pairs };
}

// Starting-layout hints. Rotation 0 puts an item's back against the top wall,
// 90 the right wall, 180 the bottom wall and 270 the left wall.
const WALL_ROTATION = { top: 0, right: 90, bottom: 180, left: 270 };
const WALL_PREFERENCES = {
  sofa: ["top", "left", "right", "bottom"],
  tv_unit: ["bottom", "top", "right", "left"], // faces the sofa
  bed: ["top", "left", "right", "bottom"],
  desk: ["left", "right", "top", "bottom"],
  wardrobe: ["right", "left", "bottom", "top"],
  bookshelf: ["right", "left", "bottom", "top"],
  dresser: ["bottom", "left", "right", "top"],
  nightstand: ["top", "left", "right", "bottom"],
  floor_lamp: ["top", "left", "right", "bottom"],
  planter: ["bottom", "right", "left", "top"],
};
const CENTRE_ITEMS = new Set(["coffee_table", "side_table", "armchair", "office_chair"]);

const isClear = (item, candidate, placed) => {
  const box = bounds(item, candidate);
  return placed.every(({ item: other, placement }) => !intersects(box, bounds(other, placement)));
};

/** Positions along each preferred wall, starting from the middle of the wall. */
function wallCandidates(item, room, step) {
  const candidates = [];
  for (const wall of WALL_PREFERENCES[item.category] ?? []) {
    const rotation = WALL_ROTATION[wall];
    if (!fitsInRoom(item, rotation, room)) continue;
    const { w, h } = footprint(item, rotation);
    const horizontal = wall === "top" || wall === "bottom";
    const span = horizontal ? room.lengthCm : room.widthCm;
    const size = horizontal ? w : h;
    const offsets = [];
    for (let o = 0; o <= span / 2; o += step) offsets.push(o, -o);
    for (const o of offsets) {
      const along = Math.min(Math.max(span / 2 + o, size / 2), span - size / 2);
      candidates.push(
        horizontal
          ? { cx: along, cy: wall === "top" ? h / 2 : room.widthCm - h / 2, rotation }
          : { cx: wall === "left" ? w / 2 : room.lengthCm - w / 2, cy: along, rotation },
      );
    }
  }
  return candidates;
}

/** Grid positions, nearest the room centre first. */
function centreCandidates(item, room, step) {
  const candidates = [];
  for (const rotation of [0, 90]) {
    if (!fitsInRoom(item, rotation, room)) continue;
    const { w, h } = footprint(item, rotation);
    for (let y = h / 2; y <= room.widthCm - h / 2 + EPS; y += step) {
      for (let x = w / 2; x <= room.lengthCm - w / 2 + EPS; x += step) {
        candidates.push({ cx: x, cy: y, rotation });
      }
    }
  }
  const mx = room.lengthCm / 2;
  const my = room.widthCm / 2;
  return candidates.sort((a, b) => Math.hypot(a.cx - mx, a.cy - my) - Math.hypot(b.cx - mx, b.cy - my));
}

/** A free spot: against a suitable wall, near the centre for tables, else anywhere. */
function findFreeSpot(item, placed, room) {
  const step = Math.max(10, Math.round(Math.max(room.lengthCm, room.widthCm) / 60));
  const preferred = CENTRE_ITEMS.has(item.category)
    ? centreCandidates(item, room, step)
    : wallCandidates(item, room, step);
  const hit = preferred.find((candidate) => isClear(item, candidate, placed));
  if (hit) return hit;

  for (const rotation of [0, 90]) {
    if (!fitsInRoom(item, rotation, room)) continue;
    const { w, h } = footprint(item, rotation);
    for (let y = h / 2; y <= room.widthCm - h / 2 + EPS; y += step) {
      for (let x = w / 2; x <= room.lengthCm - w / 2 + EPS; x += step) {
        const candidate = { cx: x, cy: y, rotation };
        if (isClear(item, candidate, placed)) return candidate;
      }
    }
  }
  return clampToRoom(item, { cx: room.lengthCm / 2, cy: room.widthCm / 2, rotation: 0 }, room);
}

/**
 * Place items that don't have a position yet. Existing placements are kept
 * (re-clamped in case the room size changed). Rugs go in the middle.
 */
export function completeLayout(items, layout, room) {
  const next = {};
  const placed = [];

  for (const item of items) {
    if (layout?.[item.id]) {
      next[item.id] = clampToRoom(item, layout[item.id], room);
      if (!isUnderlay(item)) placed.push({ item, placement: next[item.id] });
    }
  }

  // Wall pieces first (largest first), then tables and chairs in the space left.
  const missing = items
    .filter((item) => !next[item.id])
    .sort((a, b) =>
      Number(CENTRE_ITEMS.has(a.category)) - Number(CENTRE_ITEMS.has(b.category))
      || b.width_cm * b.depth_cm - a.width_cm * a.depth_cm);

  for (const item of missing) {
    if (isUnderlay(item)) {
      const rotation = fitsInRoom(item, 0, room) ? 0 : 90;
      next[item.id] = clampToRoom(item, { cx: room.lengthCm / 2, cy: room.widthCm / 2, rotation }, room);
    } else {
      next[item.id] = findFreeSpot(item, placed, room);
      placed.push({ item, placement: next[item.id] });
    }
  }
  return next;
}

// --------------------------------------------------------------------------- //
// Pieces: what actually stands in the room.
//   * an item with quantity 2 becomes two pieces ("id" and "id#2")
//   * furniture the user already owns becomes a piece too ("owned-bed")
// The layout is keyed by piece id. The first copy keeps the product id, so
// layouts saved before quantities existed still work.
// --------------------------------------------------------------------------- //
export function expandPieces(items, owned = []) {
  const pieces = [];
  for (const item of items) {
    const count = Math.max(1, item.quantity ?? 1);
    for (let k = 1; k <= count; k += 1) {
      pieces.push({ ...item, id: k === 1 ? item.id : `${item.id}#${k}`, productId: item.id, copy: k });
    }
  }
  for (const o of owned) {
    pieces.push({
      id: `owned-${o.category}`,
      productId: null,
      category: o.category,
      name: `Your ${(CATEGORIES[o.category]?.label ?? o.category).toLowerCase()}`,
      width_cm: o.width_cm,
      depth_cm: o.depth_cm,
      height_cm: null,
      shape: ["floor_lamp", "planter"].includes(o.category) ? "round" : "rect",
      owned: true,
      price: 0,
    });
  }
  return pieces;
}

/** Move every copy of one product's placements to a new product id (used by Replace). */
export function renameLayout(layout, oldId, newId) {
  const next = {};
  for (const [key, placement] of Object.entries(layout)) {
    if (key === oldId) next[newId] = placement;
    else if (key.startsWith(`${oldId}#`)) next[`${newId}${key.slice(oldId.length)}`] = placement;
    else next[key] = placement;
  }
  return next;
}

/** Keep placements only for pieces that still exist. */
export function pruneLayout(layout, pieces) {
  const keep = new Set(pieces.map((p) => p.id));
  return Object.fromEntries(Object.entries(layout).filter(([key]) => keep.has(key)));
}
