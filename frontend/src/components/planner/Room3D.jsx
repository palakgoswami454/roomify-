// 3D view of the floor plan (React Three Fiber). Units are metres; the plan's
// x runs along the room's length and its y becomes depth (z) here.
// Every piece is a simple low-poly model built from boxes and cylinders, sized
// from the product's real width, depth and height.

import { Component, useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { colourHex, accentHex } from "../../lib/colour";

const DEFAULT_HEIGHT_CM = {
  sofa: 82, armchair: 85, coffee_table: 42, tv_unit: 50, side_table: 52, bed: 95, wardrobe: 200,
  nightstand: 55, dresser: 85, desk: 75, office_chair: 100, bookshelf: 180, floor_lamp: 150, rug: 1, planter: 120,
};
const WALL_HEIGHT = 2.7;
const WALL = 0.1;
const OWNED_COLOUR = "#CFCBC2";
const WOOD_LEG = "#6B5440";

const m = (cm) => cm / 100;

function Box({ size, position, color, opacity = 1, rotation }) {
  return (
    <mesh position={position} rotation={rotation} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.85} transparent={opacity < 1} opacity={opacity} />
    </mesh>
  );
}

function Cylinder({ radius, height, position, color, radiusTop, opacity = 1, emissive }) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <cylinderGeometry args={[radiusTop ?? radius, radius, height, 32]} />
      <meshStandardMaterial
        color={color}
        roughness={0.8}
        transparent={opacity < 1}
        opacity={opacity}
        emissive={emissive ?? "#000000"}
        emissiveIntensity={emissive ? 0.35 : 0}
      />
    </mesh>
  );
}

function Legs({ w, d, h, inset = 0.05, radius = 0.02, color = WOOD_LEG }) {
  const xs = [-w / 2 + inset, w / 2 - inset];
  const zs = [-d / 2 + inset, d / 2 - inset];
  return xs.flatMap((x) => zs.map((z) => (
    <Cylinder key={`${x}${z}`} radius={radius} height={h} position={[x, h / 2, z]} color={color} />
  )));
}

/** One piece of furniture, centred on its footprint, back towards -z. */
function Piece({ piece }) {
  const w = m(piece.width_cm);
  const d = m(piece.depth_cm);
  const h = m(piece.height_cm || DEFAULT_HEIGHT_CM[piece.category] || 80);
  const main = piece.owned ? OWNED_COLOUR : colourHex(piece.colour);
  const accent = piece.owned ? OWNED_COLOUR : accentHex(piece.colour) ?? WOOD_LEG;
  const opacity = piece.owned ? 0.75 : 1;
  const round = piece.shape === "round";

  switch (piece.category) {
    case "sofa":
    case "armchair": {
      const seatH = Math.min(0.45, h * 0.55);
      const arm = Math.min(0.16, w * 0.14);
      return (
        <group>
          <Box size={[w, seatH - 0.12, d]} position={[0, 0.12 + (seatH - 0.12) / 2, 0]} color={main} opacity={opacity} />
          <Box size={[w, h - 0.12, d * 0.22]} position={[0, 0.12 + (h - 0.12) / 2, -d / 2 + d * 0.11]} color={main} opacity={opacity} />
          <Box size={[arm, seatH + 0.12, d]} position={[-w / 2 + arm / 2, 0.12 + (seatH + 0.12) / 2, 0]} color={main} opacity={opacity} />
          <Box size={[arm, seatH + 0.12, d]} position={[w / 2 - arm / 2, 0.12 + (seatH + 0.12) / 2, 0]} color={main} opacity={opacity} />
          <Legs w={w} d={d} h={0.12} radius={0.018} color={accent} />
        </group>
      );
    }
    case "bed": {
      const base = 0.32;
      return (
        <group>
          <Box size={[w, base, d]} position={[0, base / 2, 0]} color={main} opacity={opacity} />
          <Box size={[w - 0.08, 0.2, d - 0.14]} position={[0, base + 0.1, 0.04]} color="#F3EFE6" opacity={opacity} />
          <Box size={[w, h, 0.08]} position={[0, h / 2, -d / 2 + 0.04]} color={main} opacity={opacity} />
          <Box size={[w * 0.38, 0.12, 0.4]} position={[-w * 0.22, base + 0.26, -d / 2 + 0.35]} color="#FFFFFF" opacity={opacity} />
          <Box size={[w * 0.38, 0.12, 0.4]} position={[w * 0.22, base + 0.26, -d / 2 + 0.35]} color="#FFFFFF" opacity={opacity} />
        </group>
      );
    }
    case "coffee_table":
    case "side_table":
    case "desk": {
      const top = 0.035;
      if (round) {
        return (
          <group>
            <Cylinder radius={w / 2} height={top} position={[0, h - top / 2, 0]} color={main} opacity={opacity} />
            <Cylinder radius={0.03} height={h - top} position={[0, (h - top) / 2, 0]} color={accent} />
            <Cylinder radius={w / 4} height={0.02} position={[0, 0.01, 0]} color={accent} />
          </group>
        );
      }
      return (
        <group>
          <Box size={[w, top, d]} position={[0, h - top / 2, 0]} color={main} opacity={opacity} />
          <Legs w={w} d={d} h={h - top} color={accent} />
        </group>
      );
    }
    case "office_chair": {
      const seat = 0.48;
      return (
        <group>
          <Cylinder radius={w * 0.42} height={0.04} position={[0, 0.06, 0]} color="#2B2B2B" />
          <Cylinder radius={0.025} height={seat - 0.08} position={[0, (seat + 0.08) / 2, 0]} color="#2B2B2B" />
          <Box size={[w * 0.75, 0.08, d * 0.7]} position={[0, seat, 0.03]} color={main} opacity={opacity} />
          <Box size={[w * 0.7, h - seat - 0.05, 0.06]} position={[0, seat + (h - seat) / 2, -d * 0.3]} color={main} opacity={opacity} />
        </group>
      );
    }
    case "floor_lamp": {
      const shade = Math.max(0.22, Math.min(w, 0.5));
      return (
        <group>
          <Cylinder radius={Math.min(w / 2, 0.17)} height={0.03} position={[0, 0.015, 0]} color={accent} />
          <Cylinder radius={0.012} height={h - 0.25} position={[0, (h - 0.25) / 2, 0]} color={accent} />
          <Cylinder radius={shade / 2} radiusTop={shade / 2.6} height={0.3} position={[0, h - 0.15, 0]} color={main} emissive="#FFE9C2" opacity={0.95} />
          {!piece.owned && <pointLight position={[0, h - 0.2, 0]} intensity={0.6} distance={3} color="#FFE2B0" />}
        </group>
      );
    }
    case "planter": {
      const pot = Math.max(0.12, w / 2);
      return (
        <group>
          <Cylinder radius={pot * 0.85} radiusTop={pot} height={0.32} position={[0, 0.16, 0]} color={piece.owned ? OWNED_COLOUR : "#D8CFC0"} />
          <mesh position={[0, Math.max(0.5, h * 0.62), 0]} castShadow>
            <sphereGeometry args={[Math.max(0.22, h * 0.22), 16, 12]} />
            <meshStandardMaterial color={piece.owned ? OWNED_COLOUR : "#5E7A54"} roughness={1} transparent={piece.owned} opacity={opacity} />
          </mesh>
          <Cylinder radius={0.015} height={h * 0.5} position={[0, 0.32 + h * 0.25, 0]} color="#6B5440" />
        </group>
      );
    }
    case "rug":
      return <Box size={[w, 0.012, d]} position={[0, 0.006, 0]} color={piece.owned ? OWNED_COLOUR : colourHex(piece.colour, "#D8C8AE")} opacity={opacity} />;
    default: {
      // Storage: wardrobe, dresser, nightstand, bookshelf, TV unit.
      const plinth = 0.06;
      return (
        <group>
          <Box size={[w, h - plinth, d]} position={[0, plinth + (h - plinth) / 2, 0]} color={main} opacity={opacity} />
          <Box size={[w * 0.96, plinth, d * 0.9]} position={[0, plinth / 2, 0]} color={accent} opacity={opacity} />
          {piece.category === "bookshelf" &&
            [0.25, 0.5, 0.75].map((f) => (
              <Box key={f} size={[w * 0.92, 0.015, 0.01]} position={[0, plinth + (h - plinth) * f, d / 2 + 0.002]} color="#7A6E5E" />
            ))}
        </group>
      );
    }
  }
}

/** Doors and windows on the two full-height walls (top and left in the plan). */
function Openings({ openings, room }) {
  const W = m(room.widthCm);
  return openings
    .filter((o) => o.wall === "top" || o.wall === "left")
    .map((o) => {
      const door = o.type === "door";
      const h = door ? 2.1 : 1.2;
      const y = door ? h / 2 : 0.9 + h / 2;
      const span = m(o.width);
      const along = m(o.offset);
      const colour = door ? "#A88A68" : "#CFE0EA";
      return o.wall === "top" ? (
        <Box key={o.id} size={[span, h, 0.03]} position={[along, y, 0.016]} color={colour} opacity={door ? 1 : 0.85} />
      ) : (
        <Box key={o.id} size={[0.03, h, span]} position={[0.016, y, Math.min(along, W)]} color={colour} opacity={door ? 1 : 0.85} />
      );
    });
}

function Room({ room, pieces, layout, wallColour, openings }) {
  const L = m(room.lengthCm);
  const W = m(room.widthCm);
  return (
    <group position={[-L / 2, 0, -W / 2]}>
      {/* Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[L / 2, 0, W / 2]} receiveShadow>
        <planeGeometry args={[L, W]} />
        <meshStandardMaterial color="#D9C7A8" roughness={0.9} />
      </mesh>
      {/* Back and left walls; the front and right are low skirting so the room stays visible. */}
      <Box size={[L + WALL * 2, WALL_HEIGHT, WALL]} position={[L / 2, WALL_HEIGHT / 2, -WALL / 2]} color={wallColour} />
      <Box size={[WALL, WALL_HEIGHT, W]} position={[-WALL / 2, WALL_HEIGHT / 2, W / 2]} color={wallColour} />
      <Box size={[L + WALL * 2, 0.12, WALL]} position={[L / 2, 0.06, W + WALL / 2]} color={wallColour} />
      <Box size={[WALL, 0.12, W]} position={[L + WALL / 2, 0.06, W / 2]} color={wallColour} />
      <Openings openings={openings} room={room} />

      {pieces.map((piece) => {
        const p = layout[piece.id];
        if (!p) return null;
        return (
          <group key={piece.id} position={[m(p.cx), 0, m(p.cy)]} rotation={[0, (-p.rotation * Math.PI) / 180, 0]}>
            <Piece piece={piece} />
          </group>
        );
      })}
    </group>
  );
}

class WebGLBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="flex aspect-[4/3] items-center justify-center rounded-2xl bg-linen px-6 text-center text-sm text-ink/60">
          3D view isn&apos;t available in this browser (WebGL is off). The 2D plan still works.
        </div>
      );
    }
    return this.props.children;
  }
}

export default function Room3D({ room, pieces, layout, palette, openings = [] }) {
  const longest = Math.max(room.lengthCm, room.widthCm) / 100;
  const camera = useMemo(() => ({ position: [longest * 0.55, longest * 1.45, longest * 1.15], fov: 45 }), [longest]);
  const wallColour = palette?.[0] ?? "#EFE9DE";

  return (
    <WebGLBoundary>
      <div className="aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#EEE8DC]">
        <Canvas shadows camera={camera} dpr={[1, 2]} gl={{ preserveDrawingBuffer: true }}>
          <color attach="background" args={["#EEE8DC"]} />
          <hemisphereLight args={["#FFF8EC", "#B9A98E", 0.9]} />
          <directionalLight
            position={[longest, longest * 2, longest * 1.2]}
            intensity={1.4}
            castShadow
            shadow-mapSize={[2048, 2048]}
            shadow-camera-left={-longest}
            shadow-camera-right={longest}
            shadow-camera-top={longest}
            shadow-camera-bottom={-longest}
          />
          <Room room={room} pieces={pieces} layout={layout} wallColour={wallColour} openings={openings} />
          <ContactShadows position={[0, 0.002, 0]} scale={longest * 2} opacity={0.35} blur={2.2} far={2} />
          <OrbitControls
            makeDefault
            target={[0, 0.6, 0]}
            maxPolarAngle={Math.PI / 2.05}
            minDistance={1.5}
            maxDistance={longest * 3}
            enableDamping
          />
        </Canvas>
      </div>
    </WebGLBoundary>
  );
}
