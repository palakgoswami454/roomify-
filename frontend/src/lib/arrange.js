// Auto-arrange: a rule-based furniture layout, the way a designer would start.
//
//  * the largest anchor (bed, sofa or desk) goes against the wall with the most
//    free length, away from doors
//  * related pieces are placed relative to it: nightstands beside the bed,
//    coffee table 45 cm in front of the sofa, TV unit opposite the sofa,
//    chair at the desk, rug under the anchor, lamp in a corner by the anchor
//  * remaining pieces go against free walls; tall ones avoid windows
//  * nothing goes into a door's swing
//
// The result is a placement map { pieceId: { cx, cy, rotation } } (same shape as
// the manual layout), so a smarter optimiser can replace this later.

import { CATEGORIES } from "./constants";
import { bounds, clampToRoom, footprint, fitsInRoom } from "./layout";
import { swingZone, wallLength, windowZone } from "./openings";

const WALLS = ["top", "right", "bottom", "left"];
const WALL_ROTATION = { top: 0, right: 90, bottom: 180, left: 270 };
const OPPOSITE = { top: "bottom", bottom: "top", left: "right", right: "left" };
const TALL = new Set(["wardrobe", "bookshelf"]);
const STEP = 10;

const intersects = (a, b) => a.x1 < b.x2 - 0.5 && a.x2 > b.x1 + 0.5 && a.y1 < b.y2 - 0.5 && a.y2 > b.y1 + 0.5;
const isRug = (p) => Boolean(CATEGORIES[p.category]?.underlay);

/** Placement with the piece's back against `wall`, centred at `along` cm along that wall. */
function onWall(piece, wall, along, room) {
  const rotation = WALL_ROTATION[wall];
  const { w, h } = footprint(piece, rotation);
  switch (wall) {
    case "top": return { cx: along, cy: h / 2, rotation };
    case "bottom": return { cx: along, cy: room.widthCm - h / 2, rotation };
    case "left": return { cx: w / 2, cy: along, rotation };
    default: return { cx: room.lengthCm - w / 2, cy: along, rotation };
  }
}

/** Unit vector pointing out of a piece's front for a wall placement. */
const FRONT = { top: [0, 1], bottom: [0, -1], left: [1, 0], right: [-1, 0] };

class Arranger {
  constructor(room, openings) {
    this.room = room;
    this.openings = openings;
    this.placed = []; // { piece, placement, box }
    this.result = {};
    this.doorZones = openings.filter((o) => o.type === "door").map((o) => swingZone(o, room));
    this.windowZones = openings.filter((o) => o.type === "window").map((o) => windowZone(o, room));
  }

  free(piece, placement) {
    const box = bounds(piece, placement);
    if (box.x1 < -0.5 || box.y1 < -0.5 || box.x2 > this.room.lengthCm + 0.5 || box.y2 > this.room.widthCm + 0.5) return false;
    if (isRug(piece)) return true;
    if (this.doorZones.some((z) => intersects(box, z))) return false;
    if (TALL.has(piece.category) && this.windowZones.some((z) => intersects(box, z))) return false;
    return this.placed.every(({ piece: other, box: b }) => isRug(other) || !intersects(box, b));
  }

  put(piece, placement) {
    this.placed.push({ piece, placement, box: bounds(piece, placement) });
    this.result[piece.id] = placement;
    return placement;
  }

  /** Try positions along a wall, nearest to `prefer` first. */
  alongWall(piece, wall, prefer) {
    if (!fitsInRoom(piece, WALL_ROTATION[wall], this.room)) return null;
    const length = wallLength(wall, this.room);
    const target = prefer ?? length / 2;
    const offsets = [];
    for (let d = 0; d <= length; d += STEP) offsets.push(target + d, target - d);
    for (const along of offsets) {
      if (along < 0 || along > length) continue;
      const placement = onWall(piece, wall, along, this.room);
      if (this.free(piece, placement)) return placement;
    }
    return null;
  }

  /** Free wall length, ignoring door spans (and window spans for tall pieces). */
  wallsByFreeLength(piece, exclude = []) {
    return WALLS.filter((w) => !exclude.includes(w))
      .map((wall) => {
        const blocked = this.openings
          .filter((o) => o.wall === wall && (o.type === "door" || TALL.has(piece.category)))
          .reduce((sum, o) => sum + o.width + 20, 0);
        return { wall, free: wallLength(wall, this.room) - blocked };
      })
      .sort((a, b) => b.free - a.free)
      .map((x) => x.wall);
  }

  againstBestWall(piece, exclude = [], prefer) {
    for (const wall of this.wallsByFreeLength(piece, exclude)) {
      const placement = this.alongWall(piece, wall, prefer?.[wall]);
      if (placement) return { wall, placement: this.put(piece, placement) };
    }
    return null;
  }

  /** Distance between two boxes (0 if touching or overlapping). */
  static gap(a, b) {
    const dx = Math.max(0, Math.max(a.x1, b.x1) - Math.min(a.x2, b.x2));
    const dy = Math.max(0, Math.max(a.y1, b.y1) - Math.min(a.y2, b.y2));
    return Math.hypot(dx, dy);
  }

  /**
   * Best spot on any of `walls` for a piece that needs room in front of it
   * (storage): most space to the nearest other piece, with its front clear.
   */
  roomiest(piece, walls) {
    let best = null;
    for (const wall of walls) {
      if (!fitsInRoom(piece, WALL_ROTATION[wall], this.room)) continue;
      const length = wallLength(wall, this.room);
      for (let along = 0; along <= length; along += STEP) {
        const placement = onWall(piece, wall, along, this.room);
        if (!this.free(piece, placement)) continue;
        const box = bounds(piece, placement);
        const others = this.placed.filter(({ piece: o }) => !isRug(o)).map((o) => o.box);
        const nearest = others.length ? Math.min(...others.map((b) => Arranger.gap(box, b))) : 200;
        // Space directly in front (doors/drawers): 60 cm deep strip.
        const [fx, fy] = FRONT[wall];
        const front = {
          x1: fx > 0 ? box.x2 : fx < 0 ? box.x2 - 60 - (box.x2 - box.x1) : box.x1,
          x2: fx > 0 ? box.x2 + 60 : fx < 0 ? box.x1 : box.x2,
          y1: fy > 0 ? box.y2 : fy < 0 ? box.y1 - 60 : box.y1,
          y2: fy > 0 ? box.y2 + 60 : fy < 0 ? box.y1 : box.y2,
        };
        const frontClear = others.every((b) => !intersects(front, b)) ? 1 : 0;
        const score = Math.min(nearest, 90) + frontClear * 60;
        if (!best || score > best.score) best = { score, placement };
      }
    }
    return best ? this.put(piece, best.placement) : null;
  }

  /** Anywhere free, scanning from the room centre outwards. */
  anywhere(piece) {
    const { lengthCm: L, widthCm: W } = this.room;
    const spots = [];
    for (const rotation of [0, 90]) {
      if (!fitsInRoom(piece, rotation, this.room)) continue;
      const { w, h } = footprint(piece, rotation);
      for (let y = h / 2; y <= W - h / 2 + 0.5; y += STEP) {
        for (let x = w / 2; x <= L - w / 2 + 0.5; x += STEP) spots.push({ cx: x, cy: y, rotation });
      }
    }
    spots.sort((a, b) => Math.hypot(a.cx - L / 2, a.cy - W / 2) - Math.hypot(b.cx - L / 2, b.cy - W / 2));
    const spot = spots.find((s) => this.free(piece, s));
    return this.put(piece, spot ?? clampToRoom(piece, { cx: L / 2, cy: W / 2, rotation: 0 }, this.room));
  }

  /** A piece directly in front of an anchor, `gap` cm away, facing the same way (or turned around). */
  inFront(piece, anchor, wall, gap, faceBack = false) {
    const [fx, fy] = FRONT[wall];
    const a = bounds(anchor.piece, anchor.placement);
    const rotation = faceBack ? WALL_ROTATION[OPPOSITE[wall]] : WALL_ROTATION[wall];
    const { w, h } = footprint(piece, rotation);
    const cx = fx === 0 ? (a.x1 + a.x2) / 2 : fx > 0 ? a.x2 + gap + w / 2 : a.x1 - gap - w / 2;
    const cy = fy === 0 ? (a.y1 + a.y2) / 2 : fy > 0 ? a.y2 + gap + h / 2 : a.y1 - gap - h / 2;
    const placement = { cx, cy, rotation };
    return this.free(piece, placement) ? this.put(piece, placement) : null;
  }

  /** Beside an anchor on the same wall (left or right side), touching with a small gap. */
  beside(piece, anchor, wall, side, gap = 4) {
    const a = bounds(anchor.piece, anchor.placement);
    const rotation = WALL_ROTATION[wall];
    const { w, h } = footprint(piece, rotation);
    const horizontal = wall === "top" || wall === "bottom";
    const along = horizontal
      ? side < 0 ? a.x1 - gap - w / 2 : a.x2 + gap + w / 2
      : side < 0 ? a.y1 - gap - h / 2 : a.y2 + gap + h / 2;
    const placement = onWall(piece, wall, along, this.room);
    return this.free(piece, placement) ? this.put(piece, placement) : null;
  }
}

const ANCHORS = ["bed", "sofa", "desk"];

export function autoArrange(pieces, room, openings = [], { anchorWall } = {}) {
  const arr = new Arranger(room, openings);
  const left = [...pieces];
  const take = (category) => {
    const i = left.findIndex((p) => p.category === category);
    return i >= 0 ? left.splice(i, 1)[0] : null;
  };
  const takeAll = (category) => {
    const found = left.filter((p) => p.category === category);
    found.forEach((p) => left.splice(left.indexOf(p), 1));
    return found;
  };

  // Biggest anchor first.
  const anchorPiece = ANCHORS.map((c) => pieces.find((p) => p.category === c)).find(Boolean);
  let anchor = null;
  if (anchorPiece) {
    take(anchorPiece.category);
    // A bed goes where it leaves the most open floor in front of it; sofas and
    // desks go on the longest free wall.
    const prefer = anchorPiece.category === "bed"
      ? [...WALLS].sort((a, b) => {
          const open = (wall) => (wall === "top" || wall === "bottom" ? room.widthCm : room.lengthCm) - anchorPiece.depth_cm;
          return open(b) - open(a);
        })
      : null;
    let placed = null;
    if (anchorWall) {
      const spot = arr.alongWall(anchorPiece, anchorWall);
      if (spot) placed = { wall: anchorWall, placement: arr.put(anchorPiece, spot) };
    }
    if (placed) {
      // Placed on the requested wall.
    } else if (prefer) {
      for (const wall of prefer) {
        const spot = arr.alongWall(anchorPiece, wall);
        if (spot) {
          placed = { wall, placement: arr.put(anchorPiece, spot) };
          break;
        }
      }
    } else {
      placed = arr.againstBestWall(anchorPiece);
    }
    if (placed) anchor = { piece: anchorPiece, placement: placed.placement, wall: placed.wall };
    else arr.anywhere(anchorPiece);
  }

  if (anchor?.piece.category === "bed") {
    takeAll("nightstand").forEach((n, i) => {
      if (!arr.beside(n, anchor, anchor.wall, i % 2 === 0 ? -1 : 1)) arr.againstBestWall(n) ?? arr.anywhere(n);
    });
    const tv = take("tv_unit");
    if (tv) {
      const spot = arr.alongWall(tv, OPPOSITE[anchor.wall]);
      if (spot) arr.put(tv, spot);
      else arr.againstBestWall(tv, [anchor.wall]) ?? arr.anywhere(tv);
    }
  }

  if (anchor?.piece.category === "sofa") {
    const table = take("coffee_table");
    if (table) arr.inFront(table, anchor, anchor.wall, 45) ?? arr.anywhere(table);
    const tv = take("tv_unit");
    if (tv) {
      const along = anchor.wall === "top" || anchor.wall === "bottom" ? anchor.placement.cx : anchor.placement.cy;
      const spot = arr.alongWall(tv, OPPOSITE[anchor.wall], along);
      if (spot) arr.put(tv, spot);
      else arr.againstBestWall(tv, [anchor.wall]) ?? arr.anywhere(tv);
    }
    takeAll("side_table").forEach((t, i) => arr.beside(t, anchor, anchor.wall, i % 2 === 0 ? 1 : -1) ?? arr.anywhere(t));
    // Armchairs at the ends of the coffee table, facing it.
    const tableEntry = arr.placed.find((x) => x.piece.category === "coffee_table");
    takeAll("armchair").forEach((chair, i) => {
      if (tableEntry) {
        const t = tableEntry.box;
        const horizontal = anchor.wall === "top" || anchor.wall === "bottom";
        const side = i % 2 === 0 ? 1 : -1;
        const rotation = horizontal ? (side > 0 ? 90 : 270) : side > 0 ? 180 : 0;
        const { w, h } = footprint(chair, rotation);
        const placement = horizontal
          ? { cx: side > 0 ? t.x2 + 30 + w / 2 : t.x1 - 30 - w / 2, cy: (t.y1 + t.y2) / 2, rotation }
          : { cx: (t.x1 + t.x2) / 2, cy: side > 0 ? t.y2 + 30 + h / 2 : t.y1 - 30 - h / 2, rotation };
        if (arr.free(chair, placement)) return arr.put(chair, placement);
      }
      return arr.againstBestWall(chair) ?? arr.anywhere(chair);
    });
  }

  // Desk (anchor or not): prefer a wall with a window, chair in front facing it.
  const desk = anchor?.piece.category === "desk" ? anchor : null;
  const deskPiece = desk ? null : take("desk");
  let deskEntry = desk;
  if (deskPiece) {
    const windowWalls = openings.filter((o) => o.type === "window").map((o) => o.wall);
    const walls = [...new Set([...windowWalls, ...arr.wallsByFreeLength(deskPiece)])];
    for (const wall of walls) {
      const placement = arr.alongWall(deskPiece, wall);
      if (placement) {
        arr.put(deskPiece, placement);
        deskEntry = { piece: deskPiece, placement, wall };
        break;
      }
    }
    if (!deskEntry) arr.anywhere(deskPiece);
  }
  takeAll("office_chair").forEach((chair) => {
    if (deskEntry && arr.inFront(chair, deskEntry, deskEntry.wall, 2, true)) return;
    arr.anywhere(chair);
  });

  // Rug under the anchor's front half.
  takeAll("rug").forEach((rug) => {
    const base = arr.placed.find((x) => x.piece.category === "coffee_table") ?? (anchor ? { box: bounds(anchor.piece, anchor.placement) } : null);
    if (!base) return arr.anywhere(rug);
    const b = base.box;
    // Long side of the rug parallel to the anchor's wall (along the sofa, across the bed).
    const alongX = !anchor || anchor.wall === "top" || anchor.wall === "bottom";
    const longIsWidth = rug.width_cm >= rug.depth_cm;
    const rotation = alongX === longIsWidth ? 0 : 90;
    const placement = clampToRoom(rug, { cx: (b.x1 + b.x2) / 2, cy: (b.y1 + b.y2) / 2, rotation: fitsInRoom(rug, rotation, room) ? rotation : 0 }, room);
    if (anchor?.piece.category === "bed") {
      const [fx, fy] = FRONT[anchor.wall];
      placement.cx += fx * 0.25 * (b.x2 - b.x1);
      placement.cy += fy * 0.25 * (b.y2 - b.y1);
    }
    return arr.put(rug, clampToRoom(rug, placement, room));
  });

  // Storage where it has the most room to open, not on the anchor's wall when possible.
  for (const category of ["wardrobe", "dresser", "bookshelf", "tv_unit"]) {
    takeAll(category).forEach((p) =>
      arr.roomiest(p, WALLS.filter((w) => w !== anchor?.wall)) ?? arr.roomiest(p, WALLS) ?? arr.anywhere(p));
  }

  // Lamps beside the anchor, then planters in corners, then anything else.
  takeAll("floor_lamp").forEach((lamp, i) => {
    if (anchor && arr.beside(lamp, anchor, anchor.wall, i % 2 === 0 ? 1 : -1, 10)) return;
    arr.againstBestWall(lamp) ?? arr.anywhere(lamp);
  });
  takeAll("planter").forEach((plant) => {
    const corners = [["top", 0], ["top", Infinity], ["bottom", 0], ["bottom", Infinity]];
    for (const [wall, end] of corners) {
      const spot = arr.alongWall(plant, wall, end === 0 ? 0 : room.lengthCm);
      if (spot) return arr.put(plant, spot);
    }
    return arr.anywhere(plant);
  });
  left.forEach((p) => arr.againstBestWall(p) ?? arr.anywhere(p));

  return arr.result;
}

// --------------------------------------------------------------------------- //
// Layout options for the AI picture: the user's own floor plan plus arrangements
// with the main piece on each wall the photo shows (never the wall behind the camera).
// --------------------------------------------------------------------------- //
const VIEW_LEFT = { top: "left", right: "top", bottom: "right", left: "bottom" };
const VIEW_RIGHT = { top: "right", right: "bottom", bottom: "left", left: "top" };

/** The plan walls as seen in a photo facing `facing`: { back, left, right, camera }. */
export const wallsInView = (facing) => ({
  back: facing,
  left: VIEW_LEFT[facing],
  right: VIEW_RIGHT[facing],
  camera: OPPOSITE[facing],
});

const layoutKey = (layout, ids) =>
  ids.map((id) => {
    const p = layout[id];
    return p ? `${Math.round(p.cx / 5)},${Math.round(p.cy / 5)},${p.rotation}` : "-";
  }).join("|");

const touchesWall = (box, wall, room) => ({
  top: box.y1 < 1,
  bottom: box.y2 > room.widthCm - 1,
  left: box.x1 < 1,
  right: box.x2 > room.lengthCm - 1,
})[wall];

export function layoutOptions(pieces, room, openings, facing, current) {
  const ids = pieces.map((p) => p.id).sort();
  const anchor = ANCHORS.map((c) => pieces.find((p) => p.category === c && !p.owned)).find(Boolean);
  const view = wallsInView(facing);
  const candidates = [{ key: "current", label: "Your floor plan", note: "As arranged on the Floor plan page", layout: current }];
  if (anchor) {
    const name = CATEGORIES[anchor.category]?.label ?? "Main piece";
    for (const [where, wall] of [["back", view.back], ["left", view.left], ["right", view.right]]) {
      const layout = autoArrange(pieces, room, openings, { anchorWall: wall });
      if (!layout[anchor.id] || !touchesWall(bounds(anchor, layout[anchor.id]), wall, room)) continue;
      candidates.push({
        key: where,
        label: `${name} on the ${where === "back" ? "far" : where} wall`,
        note: where === "back" ? "Facing the camera" : `Along the ${where} wall of your photo`,
        layout,
      });
    }
  } else {
    candidates.push({ key: "auto", label: "Auto-arranged", note: "A designer-style starting layout", layout: autoArrange(pieces, room, openings) });
  }
  const seen = new Set();
  return candidates.filter((c) => {
    const key = layoutKey(c.layout, ids);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
