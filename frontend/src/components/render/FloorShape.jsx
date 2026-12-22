import { useEffect, useRef, useState } from "react";

// Stage around the photo so the side-edge handles can sit beside or below it.
const MARGIN_X = 0.14;
const MARGIN_BOTTOM = 0.12;
const LABELS = ["Back left corner", "Back right corner", "Right side edge", "Left side edge"];

const inStage = ([x, y]) => x >= -MARGIN_X && x <= 1 + MARGIN_X && y >= 0 && y <= 1 + MARGIN_BOTTOM;

/** Slide side-edge points that sit outside the stage back along their edge (same line, so same floor). */
export function fitToStage(quad) {
  const [bl, br, fr, fl] = quad;
  const slide = (back, front) => {
    if (inStage(front)) return front;
    let t = 1;
    for (let i = 0; i < 40 && t > 0.05; i += 1) {
      t *= 0.92;
      const p = [back[0] + (front[0] - back[0]) * t, back[1] + (front[1] - back[1]) * t];
      if (inStage(p)) return p.map((v) => Number(v.toFixed(4)));
    }
    return front;
  };
  return [bl, br, slide(br, fr), slide(bl, fl)];
}

/** Far point along the line a -> b (for drawing the side edges to the stage's edge). */
const extend = (a, b, k = 6) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/**
 * Line up a shape with the floor in the photo: two round handles on the back
 * corners (where the back wall meets the floor) and two square handles that
 * set the direction of the side walls' floor edges. Coordinates are 0-1 of
 * the photo's width and height; points may sit outside the photo.
 */
export default function FloorShape({ photo, aspect, quad, onChange, disabled = false }) {
  const svgRef = useRef(null);
  const [draft, setDraft] = useState(() => fitToStage(quad));
  const [dragging, setDragging] = useState(null);
  useEffect(() => setDraft(fitToStage(quad)), [quad]);

  const A = aspect || 4 / 3;
  const toSvg = ([x, y]) => [x * A, y];
  const vb = { x: -MARGIN_X * A, y: 0, w: (1 + 2 * MARGIN_X) * A, h: 1 + MARGIN_BOTTOM };

  const pointerToNorm = (event) => {
    const svg = svgRef.current;
    const pt = svg.createSVGPoint();
    pt.x = event.clientX;
    pt.y = event.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    const x = Math.min(Math.max(p.x / A, -MARGIN_X), 1 + MARGIN_X);
    const y = Math.min(Math.max(p.y, 0), 1 + MARGIN_BOTTOM);
    return [Number(x.toFixed(4)), Number(y.toFixed(4))];
  };

  const move = (event) => {
    if (dragging === null) return;
    const next = draft.map((p, i) => (i === dragging ? pointerToNorm(event) : p));
    setDraft(next);
  };
  const end = () => {
    if (dragging === null) return;
    setDragging(null);
    onChange(draft);
  };

  const nudge = (index, event) => {
    const step = event.shiftKey ? 0.02 : 0.005;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!d) return;
    event.preventDefault();
    const next = draft.map((p, i) => (i === index ? [Number((p[0] + d[0]).toFixed(4)), Number((p[1] + d[1]).toFixed(4))] : p));
    setDraft(next);
    onChange(next);
  };

  const [bl, br, fr, fl] = draft.map(toSvg);
  const r = 0.022;

  return (
    <svg
      ref={svgRef}
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      className="w-full touch-none select-none rounded-[20px] bg-linen"
      onPointerMove={move}
      onPointerUp={end}
      onPointerLeave={end}
      role="group"
      aria-label="Floor shape on your photo"
    >
      <defs>
        <pattern id="floor-stage" width={0.04} height={0.04} patternUnits="userSpaceOnUse">
          <circle cx={0.02} cy={0.02} r={0.003} fill="#C8B69A" />
        </pattern>
        <clipPath id="floor-stage-clip">
          <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} />
        </clipPath>
      </defs>
      <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="url(#floor-stage)" />
      <image href={photo} x={0} y={0} width={A} height={1} preserveAspectRatio="none" />
      <g clipPath="url(#floor-stage-clip)">
        <polygon points={[bl, br, extend(br, fr), extend(bl, fl)].map((p) => p.join(",")).join(" ")}
          fill="#A7B29A" fillOpacity={0.28} />
        <line x1={bl[0]} y1={bl[1]} x2={br[0]} y2={br[1]} stroke="#FDFBF7" strokeWidth={0.008} />
        {[[bl, fl], [br, fr]].map(([a, b], i) => {
          const far = extend(a, b);
          return <line key={i} x1={a[0]} y1={a[1]} x2={far[0]} y2={far[1]} stroke="#FDFBF7" strokeWidth={0.008} strokeDasharray="0.025 0.015" />;
        })}
      </g>
      {[bl, br, fr, fl].map(([x, y], i) => {
        const corner = i < 2;
        return (
          <g
            key={i}
            tabIndex={disabled ? -1 : 0}
            role="slider"
            aria-label={`${LABELS[i]}. Use the arrow keys to move it.`}
            aria-valuetext={`${Math.round((x / A) * 100)}% across, ${Math.round(y * 100)}% down`}
            onPointerDown={(event) => {
              if (disabled) return;
              event.currentTarget.ownerSVGElement.setPointerCapture?.(event.pointerId);
              setDragging(i);
            }}
            onKeyDown={(event) => !disabled && nudge(i, event)}
            style={{ cursor: disabled ? "default" : "grab", outline: "none" }}
            className="group"
          >
            <circle cx={x} cy={y} r={r * 2.2} fill="transparent" />
            {corner ? (
              <circle cx={x} cy={y} r={r} fill="#3D4531" stroke="#FDFBF7" strokeWidth={0.007}
                className="group-focus-visible:stroke-[#A8844A]" />
            ) : (
              <rect x={x - r * 0.85} y={y - r * 0.85} width={r * 1.7} height={r * 1.7} rx={0.004} fill="#FDFBF7"
                stroke="#3D4531" strokeWidth={0.007} className="group-focus-visible:stroke-[#A8844A]" />
            )}
          </g>
        );
      })}
    </svg>
  );
}
