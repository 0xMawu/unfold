"use client";

/* Simple, light-weight furniture built from primitives. Local frame: centred on the item's footprint,
   floor at y=0, back of the item toward -z, front toward +z. */

import { forwardRef, type ReactNode } from "react";
import type { ThreeElements } from "@react-three/fiber";
import * as THREE from "three";
import { CATALOG, type FurnitureItem, type FurnitureType } from "@/lib/design";

type V3 = [number, number, number];

function B({ p, s, c, r = 0.8, m = 0 }: { p: V3; s: V3; c: string; r?: number; m?: number }) {
  return (
    <mesh position={p} castShadow receiveShadow>
      <boxGeometry args={s} />
      <meshStandardMaterial color={c} roughness={r} metalness={m} />
    </mesh>
  );
}

function Cyl({ p, rad, h, c, r = 0.8, rt }: { p: V3; rad: number; h: number; c: string; r?: number; rt?: number }) {
  return (
    <mesh position={p} castShadow receiveShadow>
      <cylinderGeometry args={[rt ?? rad, rad, h, 20]} />
      <meshStandardMaterial color={c} roughness={r} />
    </mesh>
  );
}

const shade = (hex: string, k: number) => {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return `#${c.getHexString()}`;
};

function legs(w: number, d: number, h: number, c: string, inset = 0.05, t = 0.05) {
  const xs = [-w / 2 + inset, w / 2 - inset];
  const zs = [-d / 2 + inset, d / 2 - inset];
  return xs.flatMap((x) => zs.map((z) => <B key={`${x}${z}`} p={[x, h / 2, z]} s={[t, h, t]} c={c} />));
}

function build(type: FurnitureType, color: string): ReactNode {
  const { w, d, h } = CATALOG[type];
  const dark = shade(color, 0.75);
  const wood = "#8a6a4f";
  switch (type) {
    case "bed_double":
    case "bed_single":
      return (
        <>
          <B p={[0, 0.15, 0]} s={[w, 0.3, d]} c={wood} />
          <B p={[0, 0.4, 0.05]} s={[w - 0.04, 0.22, d - 0.12]} c="#f7f5f0" r={0.95} />
          <B p={[0, 0.52, 0.25]} s={[w - 0.02, 0.04, d * 0.62]} c={color} r={1} />
          <B p={[0, 0.55, -d / 2 + 0.06]} s={[w, 1.1, 0.08]} c={wood} />
          {(type === "bed_double" ? [-w / 4, w / 4] : [0]).map((x) => (
            <B key={x} p={[x, 0.58, -d / 2 + 0.3]} s={[type === "bed_double" ? w / 2 - 0.12 : w - 0.25, 0.14, 0.38]} c="#ffffff" r={1} />
          ))}
        </>
      );
    case "nightstand":
    case "dresser":
      return (
        <>
          <B p={[0, h / 2, 0]} s={[w, h, d]} c={color} r={0.6} />
          {[0.3, 0.7].map((f) => (
            <B key={f} p={[0, h * f, d / 2 + 0.005]} s={[w * 0.85, h * 0.3, 0.01]} c={shade(color, 1.1)} r={0.5} />
          ))}
        </>
      );
    case "wardrobe":
      return (
        <>
          <B p={[0, h / 2, 0]} s={[w, h, d]} c={color} r={0.6} />
          <B p={[0, h / 2, d / 2 + 0.004]} s={[0.01, h - 0.1, 0.01]} c={dark} />
          {[-0.06, 0.06].map((x) => <B key={x} p={[x, h * 0.5, d / 2 + 0.02]} s={[0.02, 0.25, 0.02]} c="#9a9a9a" m={0.8} r={0.3} />)}
        </>
      );
    case "desk":
    case "dining_table":
    case "coffee_table":
      return (
        <>
          <B p={[0, h - 0.02, 0]} s={[w, 0.04, d]} c={color} r={0.5} />
          {legs(w, d, h - 0.04, dark)}
        </>
      );
    case "office_chair":
      return (
        <>
          <Cyl p={[0, 0.03, 0]} rad={0.28} h={0.05} c="#222" />
          <Cyl p={[0, 0.25, 0]} rad={0.03} h={0.4} c="#555" />
          <B p={[0, 0.48, 0.03]} s={[0.5, 0.08, 0.48]} c={color} />
          <B p={[0, 0.78, -0.22]} s={[0.46, 0.5, 0.06]} c={color} />
        </>
      );
    case "dining_chair":
      return (
        <>
          <B p={[0, 0.45, 0.02]} s={[w, 0.05, d - 0.04]} c={color} r={0.6} />
          {legs(w, d - 0.04, 0.43, color, 0.04, 0.035)}
          <B p={[0, 0.68, -d / 2 + 0.04]} s={[w, 0.42, 0.04]} c={color} r={0.6} />
        </>
      );
    case "sofa":
    case "armchair":
      return (
        <>
          <B p={[0, 0.22, 0.05]} s={[w - 0.3, 0.3, d - 0.2]} c={color} r={1} />
          <B p={[0, 0.42, 0.08]} s={[w - 0.32, 0.12, d - 0.28]} c={shade(color, 1.08)} r={1} />
          <B p={[0, 0.5, -d / 2 + 0.12]} s={[w, 0.7, 0.24]} c={color} r={1} />
          {[-1, 1].map((sx) => <B key={sx} p={[sx * (w / 2 - 0.08), 0.32, 0.03]} s={[0.16, 0.6, d - 0.06]} c={color} r={1} />)}
        </>
      );
    case "tv_unit":
      return (
        <>
          <B p={[0, 0.25, 0]} s={[w, 0.5, d]} c={color} r={0.5} />
          <B p={[0, 0.82, -0.05]} s={[1.2, 0.68, 0.04]} c="#111" r={0.2} m={0.3} />
          <B p={[0, 0.54, -0.05]} s={[0.3, 0.06, 0.15]} c="#222" />
        </>
      );
    case "bookshelf":
      return (
        <>
          <B p={[0, h / 2, -d / 2 + 0.01]} s={[w, h, 0.02]} c={color} />
          {[-1, 1].map((sx) => <B key={sx} p={[sx * (w / 2 - 0.01), h / 2, 0]} s={[0.02, h, d]} c={color} />)}
          {[0.02, 0.4, 0.78, 1.16, 1.54, 1.88].map((y) => <B key={y} p={[0, y, 0]} s={[w, 0.025, d]} c={color} />)}
          {[0.4, 0.78, 1.16, 1.54].map((y, i) => (
            <B key={`b${y}`} p={[(i % 2 ? -0.15 : 0.12), y + 0.13, 0]} s={[w * 0.55, 0.24, d * 0.75]} c={["#8b3a3a", "#3a5a8b", "#5f7a4a", "#c4a15a"][i]} />
          ))}
        </>
      );
    case "kitchen_counter":
    case "kitchen_island":
      return (
        <>
          <B p={[0, 0.43, 0]} s={[w, 0.86, d]} c={color} r={0.6} />
          <B p={[0, 0.88, 0]} s={[w + 0.02, 0.04, d + 0.02]} c="#3b3b3b" r={0.25} />
          {type === "kitchen_counter" && <B p={[w / 4, 0.905, 0.02]} s={[0.5, 0.01, 0.36]} c="#b8bcbf" m={0.9} r={0.2} />}
        </>
      );
    case "fridge":
      return (
        <>
          <B p={[0, h / 2, 0]} s={[w, h, d]} c={color} r={0.3} m={0.4} />
          <B p={[0, h * 0.62, d / 2 + 0.002]} s={[w - 0.02, 0.01, 0.004]} c="#9aa" />
          <B p={[w / 2 - 0.08, h * 0.75, d / 2 + 0.025]} s={[0.025, 0.35, 0.03]} c="#999" m={0.8} />
        </>
      );
    case "stove":
      return (
        <>
          <B p={[0, 0.45, 0]} s={[w, 0.9, d]} c={color} r={0.4} m={0.5} />
          {[-0.14, 0.14].flatMap((x) => [-0.14, 0.14].map((z) => <Cyl key={`${x}${z}`} p={[x, 0.905, z]} rad={0.09} h={0.01} c="#222" />))}
          <B p={[0, 0.45, d / 2 + 0.003]} s={[w - 0.1, 0.4, 0.006]} c="#1d1d1d" r={0.15} />
        </>
      );
    case "toilet":
      return (
        <>
          <B p={[0, 0.6, -d / 2 + 0.1]} s={[0.38, 0.4, 0.18]} c={color} r={0.2} />
          <Cyl p={[0, 0.2, 0.08]} rad={0.15} rt={0.19} h={0.4} c={color} r={0.2} />
          <Cyl p={[0, 0.42, 0.08]} rad={0.2} h={0.03} c={color} r={0.2} />
        </>
      );
    case "bathtub":
      return (
        <>
          <B p={[0, h / 2, 0]} s={[w, h, d]} c={color} r={0.2} />
          <B p={[0, h - 0.04, 0]} s={[w - 0.14, 0.02, d - 0.14]} c="#cfe6f0" r={0.1} />
        </>
      );
    case "shower":
      return (
        <>
          <B p={[0, 0.04, 0]} s={[w, 0.08, d]} c={color} r={0.2} />
          <mesh position={[0, 1.04, d / 2 - 0.01]}>
            <boxGeometry args={[w, 1.9, 0.01]} />
            <meshStandardMaterial color="#cfe6f0" transparent opacity={0.3} roughness={0.05} />
          </mesh>
          <Cyl p={[0, 1.95, -d / 2 + 0.15]} rad={0.1} h={0.02} c="#bbb" />
        </>
      );
    case "vanity":
      return (
        <>
          <B p={[0, 0.4, 0]} s={[w, 0.8, d]} c={color} r={0.6} />
          <B p={[0, 0.83, 0]} s={[w, 0.06, d]} c="#fbfbfb" r={0.2} />
          <B p={[0, 1.4, -d / 2 + 0.01]} s={[w * 0.8, 0.7, 0.02]} c="#dfe9ee" r={0.05} m={0.6} />
        </>
      );
    case "rug":
      return <B p={[0, 0.006, 0]} s={[w, 0.012, d]} c={color} r={1} />;
    case "plant":
      return (
        <>
          <Cyl p={[0, 0.2, 0]} rad={0.15} rt={0.2} h={0.4} c="#c9b8a6" />
          <mesh position={[0, 0.8, 0]} castShadow>
            <sphereGeometry args={[0.28, 14, 12]} />
            <meshStandardMaterial color={color} roughness={0.9} />
          </mesh>
          <mesh position={[0.05, 1.05, 0.03]} castShadow>
            <sphereGeometry args={[0.18, 12, 10]} />
            <meshStandardMaterial color={shade(color, 1.15)} roughness={0.9} />
          </mesh>
        </>
      );
    case "floor_lamp":
      return (
        <>
          <Cyl p={[0, 0.02, 0]} rad={0.15} h={0.03} c={color} />
          <Cyl p={[0, 0.75, 0]} rad={0.015} h={1.45} c={color} />
          <Cyl p={[0, 1.48, 0]} rad={0.2} rt={0.13} h={0.25} c="#f3ead8" r={1} />
          <pointLight position={[0, 1.35, 0]} intensity={1.2} distance={4} decay={2} color="#ffe2b8" />
        </>
      );
  }
}

export const FurniturePiece = forwardRef<THREE.Group, { item: FurnitureItem; selected?: boolean } & Omit<ThreeElements["group"], "ref">>(
  function FurniturePiece({ item, selected, ...rest }, ref) {
    const entry = CATALOG[item.type];
    if (!entry) return null;
    return (
      <group ref={ref} position={[item.x, 0, item.z]} rotation={[0, (-item.rotation * Math.PI) / 180, 0]} name={`furniture_${item.id}`} {...rest}>
        {build(item.type, item.color || entry.color)}
        {selected && (
          <mesh position={[0, 0.01, 0]} rotation-x={-Math.PI / 2}>
            <planeGeometry args={[entry.w + 0.12, entry.d + 0.12]} />
            <meshBasicMaterial color="#c2622d" transparent opacity={0.35} depthWrite={false} />
          </mesh>
        )}
      </group>
    );
  },
);

/** All the design's furniture. In the walkthrough, `collidable` collects solid pieces for collision. */
export function Furnishings({ items, onCollidable }: { items: FurnitureItem[]; onCollidable?: (o: THREE.Object3D[]) => void }) {
  return (
    <group
      ref={(g) => {
        if (!g || !onCollidable) return;
        onCollidable(g.children.filter((c) => !CATALOG[(c.userData.type as FurnitureType) ?? "rug"]?.walkable));
      }}
    >
      {items.map((it) => (
        <FurniturePiece key={it.id} item={it} userData={{ type: it.type }} />
      ))}
    </group>
  );
}
