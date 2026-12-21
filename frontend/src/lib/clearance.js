// Floor-plan checks: overlaps, doors, windows, walkways and space in front of storage.
// Each issue is { kind, severity: "error" | "warning", ids: [pieceIds], message }.
// Rules follow common interior-design guidance (75 cm to walk past furniture,
// 40-50 cm between sofa and coffee table, ~60 cm in front of drawers and doors).

import { CATEGORIES } from "./constants";
import { bounds, findOverlaps } from "./layout";
import { swingZone, windowZone } from "./openings";

const WALKWAY = 75; // comfortable to walk through
const TIGHT = 55; // below this, warn
const TOUCHING = 8; // pieces placed side by side on purpose
const STORAGE_FRONT = 60;
const TALL_CM = 110;

const DEFAULT_HEIGHT = { wardrobe: 200, bookshelf: 180, dresser: 85, tv_unit: 50, floor_lamp: 150, planter: 120 };
const NO_WALKWAY_CHECK = new Set(["rug", "floor_lamp", "planter", "side_table", "nightstand", "office_chair"]);
const STORAGE = new Set(["wardrobe", "dresser", "bookshelf", "tv_unit"]);
// Pairs that are meant to sit close together.
const CLOSE_PAIRS = [["sofa", "coffee_table"], ["armchair", "coffee_table"], ["desk", "office_chair"], ["bed", "nightstand"], ["sofa", "side_table"], ["armchair", "side_table"]];

const label = (piece) => (CATEGORIES[piece.category]?.label ?? piece.category).toLowerCase();
const solid = (piece) => !CATEGORIES[piece.category]?.underlay;
const heightOf = (piece) => piece.height_cm || DEFAULT_HEIGHT[piece.category] || 80;
const intersects = (a, b) => a.x1 < b.x2 - 0.5 && a.x2 > b.x1 + 0.5 && a.y1 < b.y2 - 0.5 && a.y2 > b.y1 + 0.5;
const isPair = (a, b, pair) =>
  (a.category === pair[0] && b.category === pair[1]) || (a.category === pair[1] && b.category === pair[0]);

/** Gap between two boxes when they face each other with at least `minOverlap` cm side by side, else null. */
function facingGap(a, b, minOverlap = 30) {
  const overlapX = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const overlapY = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (overlapX >= minOverlap) {
    const gap = Math.max(b.y1 - a.y2, a.y1 - b.y2);
    if (gap > 0) return gap;
  }
  if (overlapY >= minOverlap) {
    const gap = Math.max(b.x1 - a.x2, a.x1 - b.x2);
    if (gap > 0) return gap;
  }
  return null;
}

/** Area just in front of a piece (the side facing into the room). */
function frontZone(piece, placement, depth) {
  const b = bounds(piece, placement);
  switch (((Math.round(placement.rotation / 90) % 4) + 4) % 4) {
    case 0: return { x1: b.x1, y1: b.y2, x2: b.x2, y2: b.y2 + depth }; // back on the top wall, faces down
    case 1: return { x1: b.x1 - depth, y1: b.y1, x2: b.x1, y2: b.y2 }; // back on the right wall
    case 2: return { x1: b.x1, y1: b.y1 - depth, x2: b.x2, y2: b.y1 }; // back on the bottom wall
    default: return { x1: b.x2, y1: b.y1, x2: b.x2 + depth, y2: b.y2 }; // back on the left wall
  }
}

export function checkLayout(pieces, layout, room, openings = []) {
  const issues = [];
  const placed = pieces.filter((p) => layout[p.id]);
  const box = (p) => bounds(p, layout[p.id]);

  // 1. Overlaps
  for (const [a, b] of findOverlaps(placed, layout).pairs) {
    issues.push({ kind: "overlap", severity: "error", ids: [a.id, b.id], message: `The ${label(a)} and ${label(b)} overlap.` });
  }

  // 2. Doors and windows
  for (const opening of openings) {
    const zone = opening.type === "door" ? swingZone(opening, room) : windowZone(opening, room);
    for (const p of placed) {
      if (!solid(p) || !intersects(box(p), zone)) continue;
      if (opening.type === "door") {
        issues.push({ kind: "door", severity: "error", ids: [p.id], message: `The ${label(p)} is in the way of a door.` });
      } else if (heightOf(p) >= TALL_CM && !["floor_lamp", "planter"].includes(p.category)) {
        issues.push({ kind: "window", severity: "warning", ids: [p.id], message: `The ${label(p)} stands in front of a window and blocks light.` });
      }
    }
  }

  // 3. Walkways between large pieces, and between them and the walls
  const big = placed.filter((p) => solid(p) && !NO_WALKWAY_CHECK.has(p.category));
  for (let i = 0; i < big.length; i += 1) {
    for (let j = i + 1; j < big.length; j += 1) {
      const a = big[i];
      const b = big[j];
      const gap = facingGap(box(a), box(b));
      if (gap === null) continue;
      if (isPair(a, b, ["sofa", "coffee_table"]) || isPair(a, b, ["armchair", "coffee_table"])) {
        if (gap < 30) {
          issues.push({ kind: "walkway", severity: "warning", ids: [a.id, b.id], message: `The coffee table is only ${Math.round(gap)} cm from the ${a.category === "coffee_table" ? label(b) : label(a)}. 40 to 50 cm is comfortable.` });
        }
        continue;
      }
      if (CLOSE_PAIRS.some((pair) => isPair(a, b, pair))) continue;
      if (gap > TOUCHING && gap < TIGHT) {
        issues.push({ kind: "walkway", severity: "warning", ids: [a.id, b.id], message: `Only ${Math.round(gap)} cm between the ${label(a)} and the ${label(b)}. Leave about ${WALKWAY} cm to walk through.` });
      }
    }
  }
  for (const p of big) {
    const b = box(p);
    const gaps = [b.y1, room.widthCm - b.y2, b.x1, room.lengthCm - b.x2];
    const tight = gaps.find((g) => g > TOUCHING && g < 45);
    if (tight !== undefined && p.category === "bed") {
      issues.push({ kind: "walkway", severity: "warning", ids: [p.id], message: `Only ${Math.round(tight)} cm between the bed and a wall. Push it against the wall or leave about 60 cm to get in.` });
    }
  }

  // 4. Space in front of storage so doors and drawers open
  for (const p of placed.filter((x) => STORAGE.has(x.category) && solid(x))) {
    const zone = frontZone(p, layout[p.id], STORAGE_FRONT);
    const outside = zone.x1 < -0.5 || zone.y1 < -0.5 || zone.x2 > room.lengthCm + 0.5 || zone.y2 > room.widthCm + 0.5;
    const blocker = placed.find((q) => q.id !== p.id && solid(q) && !["floor_lamp", "planter"].includes(q.category) && intersects(box(q), zone));
    if (outside) {
      issues.push({ kind: "access", severity: "warning", ids: [p.id], message: `The ${label(p)} faces a wall. Rotate it so its doors or shelves face the room.` });
    } else if (blocker) {
      issues.push({ kind: "access", severity: "warning", ids: [p.id, blocker.id], message: `The ${label(blocker)} is in front of the ${label(p)}. Leave about ${STORAGE_FRONT} cm so it opens.` });
    }
  }

  return issues;
}
