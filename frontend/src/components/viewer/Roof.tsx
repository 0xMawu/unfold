"use client";

/* The roof over the building. The backend picks the roof type from the building outline and sends a few
   rectangles that lie wholly inside it and together cover it, with the eave overhang for each side (only
   sides on an outside wall get one). A roof is drawn on each rectangle; where they overlap they intersect
   the way a real cross-hip or cross-gable roof does, and nothing reaches out over open ground.

   Each pitched roof is built from its planes: the height above the walls is PITCH × the distance in from
   the nearest wall (all four walls for a hip, the two long ones for a gable). Every plane is clipped to the
   area where it is the lowest, inside the eaves, so hips meet cleanly whatever the overhangs are. */

import { useMemo } from "react";
import * as THREE from "three";
import type { ProjectStats, RoofPlan } from "@/lib/api";
import { DEFAULT_EXTERIOR, DEFAULT_FLAT_ROOF_COLOR, DEFAULT_ROOF_COLOR, type Design, type RoofStyle } from "@/lib/design";

const PITCH = 0.55; // rise per metre of run (about 29°)
const OLD_OVERHANG = 0.3; // for models built before per-side eaves existed
const FLAT_SLAB = 0.18;
const FLAT_PARAPET = 0.45;
const HIDDEN_PARAPET = 0.95; // tall enough to hide the low roof from the street
const HIDDEN_RISE = 0.7; // highest point of a hidden roof above the walls
const WALL_INSET = 0.2; // wall thickness, for roofs that sit inside a parapet
const CEILING = "#f4f0e9";

export type ResolvedRoof = Exclude<RoofStyle, "auto">;
type Pt = [number, number]; // (x, z)

/** The plan to build from: the model's detected roof, or the building's bounds for older models. */
export function roofPlan(stats: ProjectStats): RoofPlan {
  if (stats.roof) return stats.roof;
  const { min_x, max_x, min_z, max_z } = stats.bounds;
  const w = max_x - min_x;
  const d = max_z - min_z;
  const ring = (i: number) => [
    [min_x + i, min_z + i],
    [max_x - i, min_z + i],
    [max_x - i, max_z - i],
    [min_x + i, max_z - i],
  ];
  return {
    recommended: Math.max(w, d) / Math.max(Math.min(w, d), 0.1) >= 1.8 ? "gable" : "hip",
    parts: [[min_x, min_z, max_x, max_z]],
    fill: [],
    outline: ring(0),
    inner: ring(WALL_INSET),
  };
}

export function resolveRoof(stats: ProjectStats, design?: Design | null): ResolvedRoof {
  const style = design?.roof_style ?? "auto";
  return style === "auto" ? roofPlan(stats).recommended : style;
}

/** Clip a convex polygon to the half-plane a·x + b·z + c ≤ 0. */
function clip(poly: Pt[], a: number, b: number, c: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const fp = a * p[0] + b * p[1] + c;
    const fq = a * q[0] + b * q[1] + c;
    if (fp <= 1e-9) out.push(p);
    if ((fp < -1e-9 && fq > 1e-9) || (fp > 1e-9 && fq < -1e-9)) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** Distance in from one wall line: d(x, z) = a·x + b·z + c (positive inside the building). */
type Plane = [number, number, number];

/** Triangles of a roof made of `planes`, over the eave rectangle, `rise` metres per metre in from the walls. */
function roofFaces(planes: Plane[], eave: [number, number, number, number], base: number, rise: number, out: number[]) {
  const [ex0, ez0, ex1, ez1] = eave;
  planes.forEach((pl, k) => {
    let poly: Pt[] = [
      [ex0, ez0],
      [ex1, ez0],
      [ex1, ez1],
      [ex0, ez1],
    ];
    // This plane is the roof surface where it is the lowest of all the planes.
    planes.forEach((other, j) => {
      if (j === k || !poly.length) return;
      poly = clip(poly, pl[0] - other[0], pl[1] - other[1], pl[2] - other[2]);
    });
    if (poly.length < 3) return;
    const y = ([x, z]: Pt) => base + rise * (pl[0] * x + pl[1] * z + pl[2]);
    for (let i = 1; i < poly.length - 1; i++) out.push(poly[0][0], y(poly[0]), poly[0][1], poly[i][0], y(poly[i]), poly[i][1], poly[i + 1][0], y(poly[i + 1]), poly[i + 1][1]);
  });
}

/** One rectangle's roof: [min x, min z, max x, max z, eave overhangs on those four sides]. */
function partRoof(part: number[], H: number, kind: "hip" | "gable" | "hidden", roof: number[], ends: number[]) {
  const [x0, z0, x1, z1] = part;
  const o = part.length >= 8 ? part.slice(4, 8) : [OLD_OVERHANG, OLD_OVERHANG, OLD_OVERHANG, OLD_OVERHANG];
  const alongX = x1 - x0 >= z1 - z0;
  if (kind === "hidden") {
    // Inside the parapet: start at the inner face of outside walls, no eaves, a low slope.
    const w = [x0 + (o[0] ? WALL_INSET : 0), z0 + (o[1] ? WALL_INSET : 0), x1 - (o[2] ? WALL_INSET : 0), z1 - (o[3] ? WALL_INSET : 0)];
    const half = Math.min(w[2] - w[0], w[3] - w[1]) / 2;
    const planes: Plane[] = [
      [1, 0, -w[0]],
      [0, 1, -w[1]],
      [-1, 0, w[2]],
      [0, -1, w[3]],
    ];
    roofFaces(planes, w as [number, number, number, number], H + 0.04, Math.min(0.3, HIDDEN_RISE / Math.max(half, 0.1)), roof);
    return;
  }
  const eave: [number, number, number, number] = [x0 - o[0], z0 - o[1], x1 + o[2], z1 + o[3]];
  const sides: Plane[] = [
    [1, 0, -x0],
    [0, 1, -z0],
    [-1, 0, x1],
    [0, -1, z1],
  ];
  const planes = kind === "hip" ? sides : alongX ? [sides[1], sides[3]] : [sides[0], sides[2]];
  roofFaces(planes, eave, H, PITCH, roof);
  if (kind === "gable") {
    // Triangular end walls, flush with the walls below.
    const span = alongX ? z1 - z0 : x1 - x0;
    const top = H + (PITCH * span) / 2;
    if (alongX) for (const x of [x0, x1]) ends.push(x, H, z0, x, H, z1, x, top, (z0 + z1) / 2);
    else for (const z of [z0, z1]) ends.push(x0, H, z, x1, H, z, (x0 + x1) / 2, top, z);
  }
}

/** Turn every triangle to face upwards, so the outside gets the roof colour and the inside the ceiling. */
function faceUp(positions: number[]) {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < positions.length; i += 9) {
    a.fromArray(positions, i);
    b.fromArray(positions, i + 3);
    c.fromArray(positions, i + 6);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.y < 0) {
      for (let k = 0; k < 3; k++) {
        const t = positions[i + 3 + k];
        positions[i + 3 + k] = positions[i + 6 + k];
        positions[i + 6 + k] = t;
      }
    }
  }
  return positions;
}

function geometryFrom(positions: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

/** A shape in the floor plane: three.js shapes live in XY, so z is stored as -y and the mesh is laid flat. */
function planShape(ring: number[][], hole?: number[][] | null) {
  const s = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  if (hole) s.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z))));
  return s;
}
const slab = (rings: number[][][], depth: number) => new THREE.ExtrudeGeometry(rings.map((r) => planShape(r)), { depth, bevelEnabled: false });

const noRaycast = () => null;

export function Roof({ stats, design }: { stats: ProjectStats; design?: Design | null }) {
  const kind = resolveRoof(stats, design);
  const plan = roofPlan(stats);
  const H = stats.wall_height_m;
  const wallColor = design?.exterior_color || DEFAULT_EXTERIOR;
  const roofColor = design?.roof_color || (kind === "flat" ? DEFAULT_FLAT_ROOF_COLOR : DEFAULT_ROOF_COLOR);

  const geo = useMemo(() => {
    const fills = plan.fill ?? [];
    if (kind === "flat" || kind === "hidden") {
      const parapetH = kind === "flat" ? FLAT_PARAPET : HIDDEN_PARAPET;
      const roof: number[] = [];
      if (kind === "hidden") {
        for (const p of plan.parts) partRoof(p, H, "hidden", roof, []);
      }
      return {
        deck: slab([plan.outline], kind === "flat" ? FLAT_SLAB : 0.04),
        parapet: new THREE.ExtrudeGeometry(planShape(plan.outline, plan.inner), { depth: parapetH, bevelEnabled: false }),
        ceiling: new THREE.ShapeGeometry(planShape(plan.outline)),
        roof: roof.length ? geometryFrom(faceUp(roof)) : null,
        fill: kind === "hidden" && fills.length ? slab(fills, 0.06) : null,
        ends: null,
      };
    }
    const roof: number[] = [];
    const ends: number[] = [];
    for (const p of plan.parts) partRoof(p, H, kind, roof, ends);
    return {
      deck: null,
      parapet: null,
      ceiling: fills.length ? new THREE.ShapeGeometry(fills.map((r) => planShape(r))) : null,
      roof: roof.length ? geometryFrom(faceUp(roof)) : null,
      // any corner the rectangles miss gets a flat piece, so the roof is never open
      fill: fills.length ? slab(fills, 0.12) : null,
      ends: ends.length ? geometryFrom(ends) : null,
    };
  }, [kind, plan, H]);

  return (
    <group>
      <group rotation-x={-Math.PI / 2} position-y={H}>
        {geo.deck && (
          <mesh geometry={geo.deck} raycast={noRaycast} receiveShadow>
            <meshStandardMaterial color={kind === "hidden" ? "#8d9096" : roofColor} roughness={0.95} />
          </mesh>
        )}
        {geo.fill && (
          <mesh geometry={geo.fill} raycast={noRaycast} receiveShadow>
            <meshStandardMaterial color={roofColor} roughness={0.9} />
          </mesh>
        )}
        {geo.ceiling && (
          <mesh geometry={geo.ceiling} raycast={noRaycast} position-z={-0.002}>
            <meshStandardMaterial color={CEILING} roughness={0.95} side={THREE.DoubleSide} />
          </mesh>
        )}
        {geo.parapet && (
          <mesh geometry={geo.parapet} raycast={noRaycast} castShadow receiveShadow>
            <meshStandardMaterial color={wallColor} roughness={0.9} />
          </mesh>
        )}
      </group>
      {geo.roof && (
        <>
          <mesh geometry={geo.roof} raycast={noRaycast} receiveShadow>
            <meshStandardMaterial color={roofColor} roughness={0.8} flatShading />
          </mesh>
          {/* seen from inside the house: a plain sloped ceiling */}
          {kind !== "hidden" && (
            <mesh geometry={geo.roof} raycast={noRaycast}>
              <meshStandardMaterial color={CEILING} roughness={0.95} side={THREE.BackSide} />
            </mesh>
          )}
        </>
      )}
      {geo.ends && (
        <mesh geometry={geo.ends} raycast={noRaycast} receiveShadow>
          <meshStandardMaterial color={wallColor} roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}
