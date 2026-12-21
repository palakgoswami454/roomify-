import { useRef } from "react";
import { CATEGORIES } from "../../lib/constants";
import { clampToRoom, footprint } from "../../lib/layout";
import { openingSegment, snapToWall } from "../../lib/openings";
import { formatMeters } from "../../lib/format";

const ROUND = (value) => Math.round(value);

/** Top-down detail drawn inside each piece (local coords, back edge at the top). */
function PieceDetail({ category, w, d, stroke }) {
  const common = { fill: "none", stroke, strokeWidth: Math.max(1, Math.min(w, d) * 0.025), opacity: 0.55 };
  const x = -w / 2;
  const y = -d / 2;
  switch (category) {
    case "sofa":
      return (
        <g {...common}>
          <rect x={x + w * 0.04} y={y + d * 0.06} width={w * 0.92} height={d * 0.22} rx={4} />
          <rect x={x + w * 0.02} y={y + d * 0.06} width={w * 0.08} height={d * 0.86} rx={4} />
          <rect x={x + w * 0.9} y={y + d * 0.06} width={w * 0.08} height={d * 0.86} rx={4} />
          <line x1={0} y1={y + d * 0.28} x2={0} y2={y + d * 0.92} />
        </g>
      );
    case "armchair":
    case "office_chair":
      return (
        <g {...common}>
          <rect x={x + w * 0.1} y={y + d * 0.08} width={w * 0.8} height={d * 0.22} rx={6} />
          <circle cx={0} cy={d * 0.08} r={Math.min(w, d) * 0.22} />
        </g>
      );
    case "bed":
      return (
        <g {...common}>
          <rect x={x + w * 0.08} y={y + d * 0.06} width={w * 0.38} height={d * 0.12} rx={6} />
          <rect x={x + w * 0.54} y={y + d * 0.06} width={w * 0.38} height={d * 0.12} rx={6} />
          <line x1={x} y1={y + d * 0.3} x2={x + w} y2={y + d * 0.3} />
        </g>
      );
    case "wardrobe":
      return (
        <g {...common}>
          <line x1={0} y1={y + d * 0.1} x2={0} y2={y + d * 0.9} />
          <line x1={x + w * 0.05} y1={y + d * 0.9} x2={x + w * 0.95} y2={y + d * 0.9} />
        </g>
      );
    case "floor_lamp":
      return <circle {...common} cx={0} cy={0} r={Math.min(w, d) * 0.22} />;
    case "planter":
      return (
        <g {...common}>
          <path d={`M0 0 L${-w * 0.3} ${-d * 0.25} M0 0 L${w * 0.3} ${-d * 0.2} M0 0 L${w * 0.05} ${d * 0.32}`} />
        </g>
      );
    case "rug":
      return <rect {...common} x={x + 8} y={y + 8} width={w - 16} height={d - 16} strokeDasharray="6 6" rx={4} />;
    case "bookshelf":
    case "tv_unit":
    case "dresser":
    case "nightstand":
      return <line {...common} x1={x + w * 0.06} y1={y + d * 0.85} x2={x + w * 0.94} y2={y + d * 0.85} />;
    default:
      return <rect {...common} x={x + w * 0.08} y={y + d * 0.12} width={w * 0.84} height={d * 0.76} rx={4} />;
  }
}

/**
 * Scaled SVG plan. One SVG unit is one centimetre; the viewBox handles scaling.
 * Pieces are dragged with the pointer and kept inside the room.
 */
const INWARD = { top: [0, 1], bottom: [0, -1], left: [1, 0], right: [-1, 0] };
const WARN = "#B7791F";

/** A door (gap, leaf and swing arc) or a window (glazing in the wall). */
function Opening({ opening, room, wall, selected, stroke, onPointerDown, onKeyDown, onFocus }) {
  const [[ax, ay], [bx, by]] = openingSegment(opening, room);
  const colour = selected ? "#A8844A" : stroke;
  const [nx, ny] = INWARD[opening.wall];
  const horizontal = opening.wall === "top" || opening.wall === "bottom";
  let shape;
  if (opening.type === "door") {
    const [hx, hy, ox, oy] = opening.hinge === "end" ? [bx, by, ax, ay] : [ax, ay, bx, by];
    const r = opening.width;
    const lx = hx + nx * r;
    const ly = hy + ny * r;
    const cross = (lx - hx) * (oy - hy) - (ly - hy) * (ox - hx);
    shape = (
      <>
        <line x1={hx} y1={hy} x2={lx} y2={ly} stroke={colour} strokeWidth={Math.max(2, wall * 0.35)} strokeLinecap="round" />
        <path d={`M ${lx} ${ly} A ${r} ${r} 0 0 ${cross > 0 ? 1 : 0} ${ox} ${oy}`} fill="none" stroke={colour} strokeWidth={Math.max(1, wall * 0.18)} strokeDasharray="6 5" />
      </>
    );
  } else {
    const t = wall * 0.9;
    shape = (
      <rect
        x={Math.min(ax, bx) - (horizontal ? 0 : t / 2)}
        y={Math.min(ay, by) - (horizontal ? t / 2 : 0)}
        width={horizontal ? Math.abs(bx - ax) : t}
        height={horizontal ? t : Math.abs(by - ay)}
        fill="#DCE6EA"
        stroke={colour}
        strokeWidth={Math.max(1.5, wall * 0.25)}
      />
    );
  }
  const label = `${opening.type === "door" ? "Door" : "Window"} on the ${opening.wall} wall, ${Math.round(opening.width)} cm wide. Drag along the walls or use arrow keys.`;
  return (
    <g
      tabIndex={0}
      role="button"
      aria-label={label}
      aria-pressed={selected}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      className="cursor-grab outline-none"
    >
      {/* Cut the wall where the opening is */}
      <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#FDFBF7" strokeWidth={wall + 2} />
      {shape}
      {/* Wider invisible hit area for easier dragging */}
      <line x1={ax} y1={ay} x2={bx} y2={by} stroke="transparent" strokeWidth={wall * 4} />
    </g>
  );
}

export default function FloorPlanCanvas({
  items, layout, room, palette, selectedId, overlapIds, showGrid, snap, onSelect, onMove, onRotate,
  openings = [], selectedOpeningId = null, onSelectOpening = () => {}, onMoveOpening = () => {},
  warningIds = new Set(), svgRef: externalRef,
}) {
  const localRef = useRef(null);
  const svgRef = externalRef ?? localRef;
  const drag = useRef(null);

  const longest = Math.max(room.lengthCm, room.widthCm);
  const pad = longest * 0.09;
  const wall = Math.max(6, longest * 0.012);
  const fontSize = Math.max(9, longest / 42);
  const gridStep = longest > 900 ? 100 : 50;

  const [fill, stroke] = [palette[1] ?? "#C8B69A", palette[3] ?? "#33302A"];

  const toRoomCoords = (event) => {
    const svg = svgRef.current;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    return point.matrixTransform(svg.getScreenCTM().inverse());
  };

  const startDrag = (event, item) => {
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true }); // so arrow keys and R work after a click
    onSelect(item.id);
    const p = toRoomCoords(event);
    const placement = layout[item.id];
    drag.current = { id: item.id, dx: p.x - placement.cx, dy: p.y - placement.cy, pointerId: event.pointerId };
    svgRef.current.setPointerCapture(event.pointerId);
  };

  const startOpeningDrag = (event, opening) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus({ preventScroll: true });
    onSelectOpening(opening.id);
    drag.current = { openingId: opening.id, pointerId: event.pointerId };
    svgRef.current.setPointerCapture(event.pointerId);
  };

  const openingKey = (event, opening) => {
    const step = event.shiftKey ? 25 : 5;
    const delta = { ArrowLeft: -step, ArrowUp: -step, ArrowRight: step, ArrowDown: step }[event.key];
    if (delta) {
      event.preventDefault();
      onMoveOpening(opening.id, { offset: opening.offset + delta });
    } else if (event.key === "Escape") {
      onSelectOpening(null);
    }
  };

  const moveDrag = (event) => {
    if (!drag.current) return;
    if (drag.current.openingId) {
      const p = toRoomCoords(event);
      const { wall: side, offset } = snapToWall(p.x, p.y, room);
      onMoveOpening(drag.current.openingId, { wall: side, offset: snap ? Math.round(offset / 5) * 5 : offset });
      return;
    }
    const item = items.find((i) => i.id === drag.current.id);
    if (!item) return;
    const p = toRoomCoords(event);
    let cx = p.x - drag.current.dx;
    let cy = p.y - drag.current.dy;
    if (snap) {
      cx = Math.round(cx / 5) * 5;
      cy = Math.round(cy / 5) * 5;
    }
    onMove(item.id, clampToRoom(item, { ...layout[item.id], cx, cy }, room));
  };

  const endDrag = () => {
    if (drag.current && svgRef.current?.hasPointerCapture(drag.current.pointerId)) {
      svgRef.current.releasePointerCapture(drag.current.pointerId);
    }
    drag.current = null;
  };

  const handleKey = (event, item) => {
    const step = event.shiftKey ? 25 : 5;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[event.key]) {
      event.preventDefault();
      const [dx, dy] = moves[event.key];
      const current = layout[item.id];
      onMove(item.id, clampToRoom(item, { ...current, cx: current.cx + dx, cy: current.cy + dy }, room));
    } else if (event.key === "r" || event.key === "R") {
      event.preventDefault();
      onRotate(item.id);
    } else if (event.key === "Escape") {
      onSelect(null);
    }
  };

  // Rugs first so they sit underneath everything else.
  const ordered = [...items].sort(
    (a, b) => Number(Boolean(CATEGORIES[b.category]?.underlay)) - Number(Boolean(CATEGORIES[a.category]?.underlay)),
  );

  return (
    <svg
      ref={svgRef}
      viewBox={`${-pad} ${-pad} ${room.lengthCm + pad * 2} ${room.widthCm + pad * 2}`}
      className="mx-auto block h-auto max-h-[72vh] w-full touch-none select-none"
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) {
          onSelect(null);
          onSelectOpening(null);
        }
      }}
      role="application"
      aria-label={`Floor plan, ${formatMeters(room.lengthCm)} by ${formatMeters(room.widthCm)}`}
    >
      <defs>
        <pattern id="plan-grid" width={gridStep} height={gridStep} patternUnits="userSpaceOnUse">
          <path d={`M ${gridStep} 0 L 0 0 0 ${gridStep}`} fill="none" stroke="#DCCFB8" strokeWidth={Math.max(0.6, longest / 900)} />
        </pattern>
      </defs>

      {/* Floor and walls */}
      <rect x={0} y={0} width={room.lengthCm} height={room.widthCm} fill="#FDFBF7" onPointerDown={() => { onSelect(null); onSelectOpening(null); }} />
      {showGrid && (
        <rect x={0} y={0} width={room.lengthCm} height={room.widthCm} fill="url(#plan-grid)" pointerEvents="none" />
      )}
      <rect
        x={-wall / 2}
        y={-wall / 2}
        width={room.lengthCm + wall}
        height={room.widthCm + wall}
        fill="none"
        stroke="#3D4531"
        strokeWidth={wall}
        rx={2}
        pointerEvents="none"
      />

      {/* Dimensions */}
      <g fill="#6F7C63" fontSize={fontSize} fontFamily="Figtree, sans-serif" pointerEvents="none">
        <text x={room.lengthCm / 2} y={-pad * 0.42} textAnchor="middle">{formatMeters(room.lengthCm)}</text>
        <text
          x={-pad * 0.42}
          y={room.widthCm / 2}
          textAnchor="middle"
          transform={`rotate(-90 ${-pad * 0.42} ${room.widthCm / 2})`}
        >
          {formatMeters(room.widthCm)}
        </text>
        {/* 1 m scale bar */}
        <g transform={`translate(${room.lengthCm - 100} ${room.widthCm + pad * 0.3})`}>
          <line x1={0} y1={0} x2={100} y2={0} stroke="#6F7C63" strokeWidth={Math.max(1.5, longest / 400)} />
          <line x1={0} y1={-fontSize * 0.4} x2={0} y2={fontSize * 0.4} stroke="#6F7C63" strokeWidth={Math.max(1.5, longest / 400)} />
          <line x1={100} y1={-fontSize * 0.4} x2={100} y2={fontSize * 0.4} stroke="#6F7C63" strokeWidth={Math.max(1.5, longest / 400)} />
          <text x={50} y={fontSize * 1.3} textAnchor="middle" fontSize={fontSize * 0.85}>1 m</text>
        </g>
      </g>

      {/* Doors and windows */}
      {openings.map((opening) => (
        <Opening
          key={opening.id}
          opening={opening}
          room={room}
          wall={wall}
          stroke="#3D4531"
          selected={opening.id === selectedOpeningId}
          onPointerDown={(event) => startOpeningDrag(event, opening)}
          onKeyDown={(event) => openingKey(event, opening)}
          onFocus={() => onSelectOpening(opening.id)}
        />
      ))}

      {/* Furniture */}
      {ordered.map((item) => {
        const placement = layout[item.id];
        if (!placement) return null;
        const isRug = CATEGORIES[item.category]?.underlay;
        const selected = selectedId === item.id;
        const overlapping = overlapIds.has(item.id);
        const warned = !overlapping && warningIds.has(item.id);
        const { w: fw, h: fh } = footprint(item, placement.rotation);
        const round = item.shape === "round" || ["floor_lamp", "planter"].includes(item.category);
        const label = CATEGORIES[item.category]?.label ?? item.category;
        // Shrink the label to fit narrow pieces, within readable limits.
        const labelSize = Math.max(7, Math.min(fontSize, Math.min(fw, fh) * 0.22, (fw * 0.9) / (label.length * 0.52)));

        return (
          <g
            key={item.id}
            tabIndex={0}
            role="button"
            aria-label={`${label}, ${item.name}. ${overlapping ? "Overlaps another piece. " : ""}Arrow keys move, R rotates.`}
            aria-pressed={selected}
            onPointerDown={(event) => startDrag(event, item)}
            onKeyDown={(event) => handleKey(event, item)}
            onFocus={() => onSelect(item.id)}
            className="cursor-grab outline-none active:cursor-grabbing"
          >
            <g transform={`translate(${placement.cx} ${placement.cy}) rotate(${placement.rotation})`}>
              {round ? (
                <ellipse
                  rx={item.width_cm / 2}
                  ry={item.depth_cm / 2}
                  fill={overlapping ? "#F4E2DA" : item.owned ? "#E4E1DA" : fill}
                  fillOpacity={overlapping ? 1 : 0.55}
                  stroke={overlapping ? "#A3472F" : warned ? WARN : selected ? "#A8844A" : stroke}
                  strokeWidth={selected || overlapping || warned ? 3 : 1.5}
                />
              ) : (
                <rect
                  x={-item.width_cm / 2}
                  y={-item.depth_cm / 2}
                  width={item.width_cm}
                  height={item.depth_cm}
                  rx={isRug ? 2 : Math.min(8, Math.min(item.width_cm, item.depth_cm) * 0.08)}
                  fill={overlapping ? "#F4E2DA" : item.owned ? "#E4E1DA" : isRug ? palette[0] ?? "#EDE4D3" : fill}
                  fillOpacity={isRug ? 0.9 : overlapping ? 1 : 0.55}
                  stroke={overlapping ? "#A3472F" : warned ? WARN : selected ? "#A8844A" : stroke}
                  strokeWidth={selected || overlapping || warned ? 3 : 1.5}
                  strokeDasharray={selected ? "8 5" : item.owned ? "3 4" : undefined}
                />
              )}
              <PieceDetail category={item.category} w={item.width_cm} d={item.depth_cm} stroke={stroke} />
            </g>
            {/* Labels stay upright whatever the rotation */}
            <text
              x={placement.cx}
              y={placement.cy}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={labelSize}
              fontFamily="Figtree, sans-serif"
              fontWeight={500}
              fill={overlapping ? "#A3472F" : "#23271D"}
              stroke="#FDFBF7"
              strokeWidth={labelSize * 0.28}
              strokeLinejoin="round"
              paintOrder="stroke"
              pointerEvents="none"
            >
              {label}
            </text>
            {selected && (
              <text
                x={placement.cx}
                y={placement.cy + labelSize * 1.25}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={labelSize * 0.8}
                fontFamily="Figtree, sans-serif"
                fill="#6F7C63"
                stroke="#FDFBF7"
                strokeWidth={labelSize * 0.22}
                paintOrder="stroke"
                pointerEvents="none"
              >
                {ROUND(fw)} × {ROUND(fh)} cm
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
