// Doors and windows on the room's walls. All units are centimetres.
//
// An opening is { id, type: "door" | "window", wall: "top" | "right" | "bottom" | "left",
//                 offset, width, hinge?: "start" | "end" }
// `offset` is the opening's centre along its wall, measured from the left end
// (top/bottom walls) or the top end (left/right walls). Doors swing into the room.

export const DOOR_WIDTH = 90;
export const WINDOW_WIDTH = 120;
const WINDOW_ZONE = 35; // tall furniture this close to a window blocks it

export const wallLength = (wall, room) => (wall === "top" || wall === "bottom" ? room.lengthCm : room.widthCm);

export function clampOpening(opening, room) {
  const length = wallLength(opening.wall, room);
  const width = Math.min(Math.max(opening.width, 50), length - 10);
  const offset = Math.min(Math.max(opening.offset, width / 2 + 5), length - width / 2 - 5);
  return { ...opening, width, offset };
}

export function newOpening(type, wall, room, existing = []) {
  const width = type === "door" ? DOOR_WIDTH : WINDOW_WIDTH;
  const length = wallLength(wall, room);
  // First free spot along the wall, starting near one end for doors and the middle for windows.
  const starts = type === "door" ? [width / 2 + 15, length - width / 2 - 15, length / 2] : [length / 2, length / 4, (3 * length) / 4];
  const taken = existing.filter((o) => o.wall === wall);
  const offset = starts.find((s) => taken.every((o) => Math.abs(o.offset - s) > (o.width + width) / 2 + 5)) ?? length / 2;
  return clampOpening(
    { id: `${type}-${Date.now().toString(36)}`, type, wall, offset, width, hinge: "start" },
    room,
  );
}

/** Rectangle on the floor covered by the door as it swings open (x1, y1, x2, y2). */
export function swingZone(door, room) {
  const a = door.offset - door.width / 2;
  const b = door.offset + door.width / 2;
  const r = door.width;
  switch (door.wall) {
    case "top": return { x1: a, y1: 0, x2: b, y2: r };
    case "bottom": return { x1: a, y1: room.widthCm - r, x2: b, y2: room.widthCm };
    case "left": return { x1: 0, y1: a, x2: r, y2: b };
    default: return { x1: room.lengthCm - r, y1: a, x2: room.lengthCm, y2: b };
  }
}

/** Strip of floor in front of a window that tall furniture shouldn't stand in. */
export function windowZone(win, room) {
  const a = win.offset - win.width / 2;
  const b = win.offset + win.width / 2;
  switch (win.wall) {
    case "top": return { x1: a, y1: 0, x2: b, y2: WINDOW_ZONE };
    case "bottom": return { x1: a, y1: room.widthCm - WINDOW_ZONE, x2: b, y2: room.widthCm };
    case "left": return { x1: 0, y1: a, x2: WINDOW_ZONE, y2: b };
    default: return { x1: room.lengthCm - WINDOW_ZONE, y1: a, x2: room.lengthCm, y2: b };
  }
}

/** Start and end points of the opening on the wall line, for drawing. */
export function openingSegment(opening, room) {
  const a = opening.offset - opening.width / 2;
  const b = opening.offset + opening.width / 2;
  switch (opening.wall) {
    case "top": return [[a, 0], [b, 0]];
    case "bottom": return [[a, room.widthCm], [b, room.widthCm]];
    case "left": return [[0, a], [0, b]];
    default: return [[room.lengthCm, a], [room.lengthCm, b]];
  }
}

/** Nearest wall and position along it for a point (used when dragging an opening). */
export function snapToWall(x, y, room) {
  const distances = {
    top: Math.abs(y),
    bottom: Math.abs(room.widthCm - y),
    left: Math.abs(x),
    right: Math.abs(room.lengthCm - x),
  };
  const wall = Object.keys(distances).reduce((a, b) => (distances[a] <= distances[b] ? a : b));
  const offset = wall === "top" || wall === "bottom" ? x : y;
  return { wall, offset };
}

export const WALL_LABEL = { top: "top", right: "right", bottom: "bottom", left: "left" };
