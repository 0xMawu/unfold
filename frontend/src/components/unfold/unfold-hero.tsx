"use client";

/*
 * The landing page's hero: a folded paper floor plan drops in, unfolds flat, and the drawing rises into a
 * furnished 3D house. It then folds itself back up and plays again. With reduced motion it shows the finished house.
 */

import { Canvas, useFrame } from "@react-three/fiber";
import { Edges } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

// ---------- the plan (metres; x right, y down the page) ----------
const BW = 12; // building width
const BD = 8; // building depth
const PAPER_W = 14.4;
const PAPER_D = 10.2;
const OFF_X = (PAPER_W - BW) / 2; // building's offset on the paper
const OFF_Y = (PAPER_D - BD) / 2;
const WALL_T = 0.2;
const WALL_H = 2.5;
const PANELS = 3;
const PANEL_W = PAPER_W / PANELS;

type Seg = { x1: number; y1: number; x2: number; y2: number; window?: boolean };

// Walls, already split around door openings; windows are their own segments in outside walls.
const WALLS: Seg[] = [
  // outside: top
  { x1: 0, y1: 0, x2: 1.6, y2: 0 },
  { x1: 1.6, y1: 0, x2: 4.2, y2: 0, window: true },
  { x1: 4.2, y1: 0, x2: 7.4, y2: 0 },
  { x1: 7.4, y1: 0, x2: 10.2, y2: 0, window: true },
  { x1: 10.2, y1: 0, x2: 12, y2: 0 },
  // outside: right
  { x1: 12, y1: 0, x2: 12, y2: 1.2 },
  { x1: 12, y1: 1.2, x2: 12, y2: 2.8, window: true },
  { x1: 12, y1: 2.8, x2: 12, y2: 8 },
  // outside: bottom (front door between 6.2 and 7.2)
  { x1: 12, y1: 8, x2: 10.4, y2: 8 },
  { x1: 10.4, y1: 8, x2: 8.8, y2: 8, window: true },
  { x1: 8.8, y1: 8, x2: 7.2, y2: 8 },
  { x1: 6.2, y1: 8, x2: 4.6, y2: 8 },
  { x1: 4.6, y1: 8, x2: 2, y2: 8, window: true },
  { x1: 2, y1: 8, x2: 0, y2: 8 },
  // outside: left
  { x1: 0, y1: 8, x2: 0, y2: 6.4 },
  { x1: 0, y1: 6.4, x2: 0, y2: 5 },
  { x1: 0, y1: 5, x2: 0, y2: 3.6 },
  { x1: 0, y1: 3.6, x2: 0, y2: 1.6, window: true },
  { x1: 0, y1: 1.6, x2: 0, y2: 0 },
  // inside
  { x1: 0, y1: 4.6, x2: 3.4, y2: 4.6 },
  { x1: 4.4, y1: 4.6, x2: 6, y2: 4.6 },
  { x1: 6, y1: 0, x2: 6, y2: 2.4 },
  { x1: 6, y1: 3.4, x2: 6, y2: 8 },
  { x1: 6, y1: 4.2, x2: 7.6, y2: 4.2 },
  { x1: 8.6, y1: 4.2, x2: 12, y2: 4.2 },
  { x1: 9, y1: 4.2, x2: 9, y2: 5.6 },
  { x1: 9, y1: 6.6, x2: 9, y2: 8 },
];

const DOORS = [
  { x: 3.4, y: 4.6, w: 1, dir: "h" as const },
  { x: 6, y: 2.4, w: 1, dir: "v" as const },
  { x: 7.6, y: 4.2, w: 1, dir: "h" as const },
  { x: 9, y: 5.6, w: 1, dir: "v" as const },
  { x: 6.2, y: 8, w: 1, dir: "h" as const },
];

const ROOMS = [
  { name: "LIVING", x: 0, y: 0, w: 6, h: 4.6, color: "#ecdcc6" },
  { name: "BEDROOM", x: 6, y: 0, w: 6, h: 4.2, color: "#cbd9e5" },
  { name: "KITCHEN", x: 0, y: 4.6, w: 6, h: 3.4, color: "#e9cdb9" },
  { name: "HALL", x: 6, y: 4.2, w: 3, h: 3.8, color: "#efe7da" },
  { name: "BATH", x: 9, y: 4.2, w: 3, h: 3.8, color: "#d0e2da" },
];

// Furniture: [x, y, w, d, h, colour] in plan metres (centre point)
const FURNITURE: [number, number, number, number, number, string][] = [
  [2.4, 1.3, 2.4, 0.9, 0.75, "#9fb08f"], // sofa
  [2.4, 2.8, 1.3, 0.7, 0.42, "#b98a5e"], // coffee table
  [2.4, 2.8, 2.8, 1.9, 0.02, "#d8c8ad"], // rug
  [9, 1.6, 1.7, 2.1, 0.55, "#f4efe6"], // bed
  [9, 0.45, 1.8, 0.2, 1.0, "#8d6a4c"], // headboard
  [11.2, 3.6, 1.4, 0.55, 2.0, "#d9c9b3"], // wardrobe
  [3, 7.45, 4.6, 0.65, 0.9, "#ede6db"], // kitchen counter
  [2.6, 6, 1.7, 0.9, 0.76, "#a7774f"], // dining table
  [10.5, 7.3, 1.6, 0.75, 0.55, "#f7f7f5"], // bath
  [10.6, 4.75, 0.9, 0.45, 0.85, "#c9b8a3"], // vanity
];
const PLANTS: [number, number][] = [
  [5.3, 0.6],
  [0.6, 4.1],
  [8.4, 7.4],
];

// ---------- timeline (seconds) ----------
const T = { drop: 0.9, unfold: 3.4, rise: 4.0, riseEnd: 6.4, furnish: 6.4, furnishEnd: 7.6, hold: 12.2, lower: 13.6, refold: 15.6, loop: 16.4 };
export type HeroPhase = "folded" | "unfolding" | "building" | "ready";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (t: number) => {
  const c1 = 1.4;
  return 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

/** fold: 1 = folded, 0 = flat; build: 0..1 walls; furnish: 0..1 */
function stateAt(t: number) {
  const unfold = easeInOut(span(t, T.drop, T.unfold));
  const refold = easeInOut(span(t, T.lower, T.refold));
  const fold = t < T.lower ? 1 - unfold : refold;
  const build = t < T.hold ? span(t, T.rise, T.riseEnd) : 1 - span(t, T.hold, T.lower - 0.3);
  const furnish = t < T.hold ? span(t, T.furnish, T.furnishEnd) : 1 - span(t, T.hold, T.hold + 0.6);
  const drop = t < T.lower ? easeInOut(span(t, 0, T.unfold)) : 1 - easeInOut(span(t, T.refold - 0.4, T.loop));
  const phase: HeroPhase = t < T.drop || t > T.lower ? "folded" : t < T.rise ? "unfolding" : t < T.furnishEnd ? "building" : t < T.hold ? "ready" : "unfolding";
  return { fold, build, furnish, drop, phase };
}

// ---------- the drawing ----------
function drawPlan(): HTMLCanvasElement {
  const k = 110; // px per metre
  const c = document.createElement("canvas");
  c.width = Math.round(PAPER_W * k);
  c.height = Math.round(PAPER_D * k);
  const g = c.getContext("2d")!;
  g.fillStyle = "#fbf9f4";
  g.fillRect(0, 0, c.width, c.height);
  // faint grid
  g.strokeStyle = "rgba(28,31,36,0.06)";
  g.lineWidth = 1;
  for (let x = 0; x < c.width; x += k / 2) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, c.height);
    g.stroke();
  }
  for (let y = 0; y < c.height; y += k / 2) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(c.width, y);
    g.stroke();
  }
  const X = (x: number) => (x + OFF_X) * k;
  const Y = (y: number) => (y + OFF_Y) * k;
  // room tints and labels
  for (const r of ROOMS) {
    g.fillStyle = r.color + "88";
    g.fillRect(X(r.x), Y(r.y), r.w * k, r.h * k);
  }
  g.fillStyle = "rgba(28,31,36,0.55)";
  g.font = `600 ${0.24 * k}px ui-monospace, Menlo, monospace`;
  g.textAlign = "center";
  for (const r of ROOMS) {
    g.fillText(r.name, X(r.x + r.w / 2), Y(r.y + r.h / 2));
    g.font = `400 ${0.17 * k}px ui-monospace, Menlo, monospace`;
    g.fillText(`${(r.w * r.h).toFixed(1)} m²`, X(r.x + r.w / 2), Y(r.y + r.h / 2) + 0.3 * k);
    g.font = `600 ${0.24 * k}px ui-monospace, Menlo, monospace`;
  }
  // walls and windows
  g.lineCap = "square";
  for (const s of WALLS) {
    g.beginPath();
    g.moveTo(X(s.x1), Y(s.y1));
    g.lineTo(X(s.x2), Y(s.y2));
    if (s.window) {
      g.strokeStyle = "#4f86b5";
      g.lineWidth = WALL_T * k;
      g.stroke();
      g.strokeStyle = "#fbf9f4";
      g.lineWidth = WALL_T * k * 0.45;
      g.stroke();
    } else {
      g.strokeStyle = "#2b2f36";
      g.lineWidth = WALL_T * k;
      g.stroke();
    }
  }
  // door swings
  g.strokeStyle = "#d9822b";
  g.lineWidth = 2.5;
  for (const d of DOORS) {
    g.beginPath();
    if (d.dir === "h") {
      g.moveTo(X(d.x), Y(d.y));
      g.lineTo(X(d.x), Y(d.y) - d.w * k);
      g.arc(X(d.x), Y(d.y), d.w * k, -Math.PI / 2, 0);
    } else {
      g.moveTo(X(d.x), Y(d.y));
      g.lineTo(X(d.x) + d.w * k, Y(d.y));
      g.arc(X(d.x), Y(d.y), d.w * k, 0, Math.PI / 2);
    }
    g.stroke();
  }
  // dimension lines
  g.strokeStyle = "rgba(28,31,36,0.45)";
  g.fillStyle = "rgba(28,31,36,0.6)";
  g.lineWidth = 1.5;
  g.font = `500 ${0.2 * k}px ui-monospace, Menlo, monospace`;
  const dimY = Y(-0.6);
  g.beginPath();
  g.moveTo(X(0), dimY);
  g.lineTo(X(BW), dimY);
  g.moveTo(X(0), dimY - 8);
  g.lineTo(X(0), dimY + 8);
  g.moveTo(X(BW), dimY - 8);
  g.lineTo(X(BW), dimY + 8);
  g.stroke();
  g.fillText("12 000", X(BW / 2), dimY - 10);
  const dimX = X(-0.6);
  g.beginPath();
  g.moveTo(dimX, Y(0));
  g.lineTo(dimX, Y(BD));
  g.moveTo(dimX - 8, Y(0));
  g.lineTo(dimX + 8, Y(0));
  g.moveTo(dimX - 8, Y(BD));
  g.lineTo(dimX + 8, Y(BD));
  g.stroke();
  g.save();
  g.translate(dimX - 10, Y(BD / 2));
  g.rotate(-Math.PI / 2);
  g.fillText("8 000", 0, 0);
  g.restore();
  // title block
  g.textAlign = "right";
  g.font = `600 ${0.17 * k}px ui-monospace, Menlo, monospace`;
  g.fillText("GROUND FLOOR · 1:100", X(BW), Y(BD + 0.75));
  // fold creases
  g.strokeStyle = "rgba(28,31,36,0.08)";
  g.lineWidth = 2;
  for (let i = 1; i < PANELS; i++) {
    g.beginPath();
    g.moveTo(i * PANEL_W * k, 0);
    g.lineTo(i * PANEL_W * k, c.height);
    g.stroke();
  }
  return c;
}

// plan metres -> world (paper centred on the origin, lying in the XZ plane)
const wx = (x: number) => x + OFF_X - PAPER_W / 2;
const wz = (y: number) => y + OFF_Y - PAPER_D / 2;

// ---------- 3D pieces ----------
function Paper({ fold }: { fold: React.RefObject<number> }) {
  const hinge1 = useRef<THREE.Group>(null);
  const hinge2 = useRef<THREE.Group>(null);
  const textures = useMemo(() => {
    const base = new THREE.CanvasTexture(drawPlan());
    base.colorSpace = THREE.SRGBColorSpace;
    base.anisotropy = 8;
    return Array.from({ length: PANELS }, (_, i) => {
      const t = base.clone();
      t.repeat.set(1 / PANELS, 1);
      t.offset.set(i / PANELS, 0);
      t.needsUpdate = true;
      return t;
    });
  }, []);
  useEffect(() => () => textures.forEach((t) => t.dispose()), [textures]);

  useFrame(() => {
    const f = fold.current ?? 0;
    const a = Math.PI * 0.965 * f;
    if (hinge1.current) hinge1.current.rotation.z = a;
    if (hinge2.current) hinge2.current.rotation.z = -a;
  });

  const panel = (i: number) => (
    <group position={[PANEL_W / 2, 0, 0]}>
      <mesh rotation-x={-Math.PI / 2} receiveShadow castShadow>
        <planeGeometry args={[PANEL_W, PAPER_D]} />
        <meshStandardMaterial map={textures[i]} roughness={0.9} side={THREE.FrontSide} />
      </mesh>
      <mesh rotation-x={Math.PI / 2} position={[0, -0.004, 0]} castShadow>
        <planeGeometry args={[PANEL_W, PAPER_D]} />
        <meshStandardMaterial color="#f3efe7" roughness={0.95} side={THREE.FrontSide} />
      </mesh>
    </group>
  );

  return (
    <group position={[-PAPER_W / 2, 0, 0]}>
      {panel(0)}
      <group ref={hinge1} position={[PANEL_W, 0, 0]}>
        {panel(1)}
        <group ref={hinge2} position={[PANEL_W, 0, 0]}>
          {panel(2)}
        </group>
      </group>
    </group>
  );
}

function Walls({ build }: { build: React.RefObject<number> }) {
  const groups = useRef<(THREE.Group | null)[]>([]);
  const order = useMemo(() => WALLS.map((_, i) => i).sort((a, b) => wz(WALLS[a].y1) - wz(WALLS[b].y1)), []);
  useFrame(() => {
    const b = build.current ?? 0;
    order.forEach((wi, rank) => {
      const g = groups.current[wi];
      if (!g) return;
      const start = (rank / WALLS.length) * 0.55;
      const s = clamp01((b - start) / 0.45);
      const e = s <= 0 ? 0.0001 : easeOutBack(s);
      g.scale.y = Math.max(0.0001, e);
      g.visible = s > 0;
    });
  });
  return (
    <>
      {WALLS.map((s, i) => {
        const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1) + (s.window ? 0 : WALL_T);
        const cx = wx((s.x1 + s.x2) / 2);
        const cz = wz((s.y1 + s.y2) / 2);
        const rot = -Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
        return (
          <group key={i} ref={(g) => void (groups.current[i] = g)} position={[cx, 0.002, cz]} rotation-y={rot}>
            {s.window ? (
              <>
                <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
                  <boxGeometry args={[len, 0.9, WALL_T]} />
                  <meshStandardMaterial color="#f4f0ea" roughness={0.85} />
                  <Edges color="#2b2f36" threshold={20} />
                </mesh>
                <mesh position={[0, 1.5, 0]}>
                  <boxGeometry args={[len, 1.2, 0.04]} />
                  <meshStandardMaterial color="#9cc3e2" transparent opacity={0.45} roughness={0.1} metalness={0.1} />
                  <Edges color="#4f86b5" threshold={20} />
                </mesh>
                <mesh position={[0, 2.3, 0]} castShadow>
                  <boxGeometry args={[len, 0.4, WALL_T]} />
                  <meshStandardMaterial color="#f4f0ea" roughness={0.85} />
                  <Edges color="#2b2f36" threshold={20} />
                </mesh>
              </>
            ) : (
              <mesh position={[0, WALL_H / 2, 0]} castShadow receiveShadow>
                <boxGeometry args={[len, WALL_H, WALL_T]} />
                <meshStandardMaterial color="#f4f0ea" roughness={0.85} />
                <Edges color="#2b2f36" threshold={20} />
              </mesh>
            )}
          </group>
        );
      })}
    </>
  );
}

function Floors({ build }: { build: React.RefObject<number> }) {
  const mats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  useFrame(() => {
    const o = clamp01((build.current ?? 0) * 1.6);
    mats.current.forEach((m) => m && (m.opacity = o));
  });
  const floorColors = ["#c9a073", "#e3d3bf", "#ece9e4", "#c9a073", "#dfe6e3"];
  return (
    <>
      {ROOMS.map((r, i) => (
        <mesh key={r.name} rotation-x={-Math.PI / 2} position={[wx(r.x + r.w / 2), 0.006, wz(r.y + r.h / 2)]} receiveShadow>
          <planeGeometry args={[r.w, r.h]} />
          <meshStandardMaterial ref={(m) => void (mats.current[i] = m)} color={floorColors[i]} transparent opacity={0} roughness={0.8} />
        </mesh>
      ))}
    </>
  );
}

function Furniture({ furnish }: { furnish: React.RefObject<number> }) {
  const items = useRef<(THREE.Group | null)[]>([]);
  const count = FURNITURE.length + PLANTS.length;
  useFrame(() => {
    const f = furnish.current ?? 0;
    items.current.forEach((g, i) => {
      if (!g) return;
      const s = clamp01((f - (i / count) * 0.5) / 0.5);
      const e = s <= 0 ? 0.0001 : easeOutBack(s);
      g.scale.setScalar(Math.max(0.0001, e));
      g.visible = s > 0;
    });
  });
  return (
    <>
      {FURNITURE.map(([x, y, w, d, h, color], i) => (
        <group key={i} ref={(g) => void (items.current[i] = g)} position={[wx(x), 0.008, wz(y)]}>
          <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color={color} roughness={0.8} />
          </mesh>
        </group>
      ))}
      {PLANTS.map(([x, y], j) => (
        <group key={`p${j}`} ref={(g) => void (items.current[FURNITURE.length + j] = g)} position={[wx(x), 0.008, wz(y)]}>
          <mesh position={[0, 0.22, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.14, 0.44, 16]} />
            <meshStandardMaterial color="#c2622d" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.85, 0]} castShadow>
            <icosahedronGeometry args={[0.42, 1]} />
            <meshStandardMaterial color="#7d9a6c" roughness={0.9} flatShading />
          </mesh>
        </group>
      ))}
    </>
  );
}

function Model({ reduced, onPhase }: { reduced: boolean; onPhase: (p: HeroPhase) => void }) {
  const root = useRef<THREE.Group>(null);
  const fold = useRef(1);
  const build = useRef(0);
  const furnish = useRef(0);
  const phase = useRef<HeroPhase>("folded");

  useFrame((state) => {
    const t = reduced ? T.furnishEnd + 1 : state.clock.elapsedTime % T.loop;
    const s = stateAt(t);
    fold.current = s.fold;
    build.current = s.build;
    furnish.current = s.furnish;
    if (s.phase !== phase.current) {
      phase.current = s.phase;
      onPhase(s.phase);
    }
    if (root.current) {
      const time = reduced ? 0 : state.clock.elapsedTime;
      root.current.position.y = (1 - s.drop) * 2.2;
      root.current.rotation.x = (1 - s.drop) * 0.35;
      root.current.rotation.y = -0.55 + Math.sin(time * 0.18) * 0.22 + (1 - s.drop) * 0.5;
    }
  });

  return (
    <group ref={root}>
      <Paper fold={fold} />
      <Floors build={build} />
      <Walls build={build} />
      <Furniture furnish={furnish} />
    </group>
  );
}

export function UnfoldHero({ onPhase }: { onPhase?: (p: HeroPhase) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [reduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // Stop rendering while the hero is scrolled out of view.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={wrap} className="absolute inset-0" aria-hidden="true">
      <Canvas
        shadows
        dpr={[1, 2]}
        frameloop={visible ? "always" : "never"}
        gl={{ alpha: true, antialias: true }}
        camera={{ position: [16.5, 17.5, 21.5], fov: 30, near: 0.1, far: 200 }}
        onCreated={({ camera }) => camera.lookAt(0, 0.6, 0)}
      >
        <hemisphereLight args={["#fffaf2", "#d8cbb8", 1.35]} />
        <directionalLight
          position={[8, 16, 9]}
          intensity={2.1}
          color="#fff3e2"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-12}
          shadow-camera-right={12}
          shadow-camera-top={12}
          shadow-camera-bottom={-12}
          shadow-bias={-0.0005}
          shadow-normalBias={0.03}
        />
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow>
          <planeGeometry args={[80, 80]} />
          <shadowMaterial opacity={0.13} />
        </mesh>
        <Model reduced={reduced} onPhase={onPhase ?? (() => undefined)} />
      </Canvas>
    </div>
  );
}

export const HERO_STATS = { walls: WALLS.length, rooms: ROOMS.length, windows: WALLS.filter((w) => w.window).length, doors: DOORS.length };
