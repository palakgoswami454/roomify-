import { bounds } from "../../lib/layout";
import { openingSegment } from "../../lib/openings";
import { wallsInView } from "../../lib/arrange";

const WALL_LINE = {
  top: (r) => [0, 0, r.lengthCm, 0],
  bottom: (r) => [0, r.widthCm, r.lengthCm, r.widthCm],
  left: (r) => [0, 0, 0, r.widthCm],
  right: (r) => [r.lengthCm, 0, r.lengthCm, r.widthCm],
};

/** Where the camera stands (just inside the wall opposite `facing`) and which way it looks. */
function cameraMark(facing, room) {
  const { lengthCm: L, widthCm: W } = room;
  const inset = Math.min(L, W) * 0.1;
  return {
    top: { x: L / 2, y: W - inset, dx: 0, dy: -1 },
    bottom: { x: L / 2, y: inset, dx: 0, dy: 1 },
    left: { x: L - inset, y: W / 2, dx: -1, dy: 0 },
    right: { x: inset, y: W / 2, dx: 1, dy: 0 },
  }[facing];
}

/**
 * A small floor plan: the room, its doors and windows, the furniture, the wall
 * the photo looks at (thick) and the camera. Walls can be clickable (onPickWall).
 */
export default function LayoutThumb({ room, pieces, layout, openings = [], facing, onPickWall, className = "" }) {
  const { lengthCm: L, widthCm: W } = room;
  const pad = Math.max(L, W) * 0.08;
  const stroke = Math.max(L, W) / 140;
  const cam = facing ? cameraMark(facing, room) : null;
  const view = facing ? wallsInView(facing) : null;
  const cone = Math.min(L, W) * 0.16;

  return (
    <svg viewBox={`${-pad} ${-pad} ${L + pad * 2} ${W + pad * 2}`} className={className} role="img"
      aria-label={facing ? `Floor plan, photo looking at the ${facing} wall` : "Floor plan"}>
      <rect x={0} y={0} width={L} height={W} fill="#FDFBF7" stroke="#3D4531" strokeWidth={stroke} />
      {pieces.map((p) => {
        const at = layout?.[p.id];
        if (!at) return null;
        const b = bounds(p, at);
        const rug = p.category === "rug";
        return p.shape === "round" ? (
          <ellipse key={p.id} cx={at.cx} cy={at.cy} rx={(b.x2 - b.x1) / 2} ry={(b.y2 - b.y1) / 2}
            fill={rug ? "#EDE4D3" : "#C8B69A"} stroke="#6F7C63" strokeWidth={stroke * 0.5} />
        ) : (
          <rect key={p.id} x={b.x1} y={b.y1} width={b.x2 - b.x1} height={b.y2 - b.y1} rx={stroke}
            fill={rug ? "#EDE4D3" : p.owned ? "#E4E1DA" : "#C8B69A"} stroke="#6F7C63" strokeWidth={stroke * 0.5} />
        );
      })}
      {openings.map((o) => {
        const [[x1, y1], [x2, y2]] = openingSegment(o, room);
        return (
          <line key={o.id} x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={stroke * 2.4}
            stroke={o.type === "door" ? "#A8844A" : "#8FB3C4"} />
        );
      })}
      {view && (
        <line {...Object.fromEntries(["x1", "y1", "x2", "y2"].map((k, i) => [k, WALL_LINE[view.back](room)[i]]))}
          stroke="#3D4531" strokeWidth={stroke * 3.2} strokeLinecap="round" />
      )}
      {cam && (
        <g>
          <path
            d={`M ${cam.x} ${cam.y} L ${cam.x + cam.dx * cone - cam.dy * cone * 0.8} ${cam.y + cam.dy * cone - cam.dx * cone * 0.8}
                L ${cam.x + cam.dx * cone + cam.dy * cone * 0.8} ${cam.y + cam.dy * cone + cam.dx * cone * 0.8} Z`}
            fill="#3D4531" opacity={0.18} />
          <circle cx={cam.x} cy={cam.y} r={stroke * 2.6} fill="#3D4531" />
        </g>
      )}
      {onPickWall && ["top", "right", "bottom", "left"].map((wall) => {
        const [x1, y1, x2, y2] = WALL_LINE[wall](room);
        return (
          <line key={wall} x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={pad * 1.6}
            style={{ cursor: "pointer" }} onClick={() => onPickWall(wall)}>
            <title>{`The photo looks at the ${wall} wall`}</title>
          </line>
        );
      })}
    </svg>
  );
}
