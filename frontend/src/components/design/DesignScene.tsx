"use client";

/* The design editor's furniture inside the 3D canvas: select, drag along the floor, and a ghost for placing. */

import type { ThreeEvent } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import type { ProjectStats } from "@/lib/api";
import type { FurnitureItem, FurnitureType } from "@/lib/design";
import { useDesign } from "@/store/design";
import { FurniturePiece } from "@/components/viewer/Furniture";

const FLOOR_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const snap = (v: number) => Math.round(v / 0.05) * 0.05;

function floorPoint(e: ThreeEvent<PointerEvent>): THREE.Vector3 | null {
  return e.ray.intersectPlane(FLOOR_PLANE, new THREE.Vector3());
}

function RoomHighlight({ polygon }: { polygon: number[][] }) {
  const geo = useMemo(() => {
    const shape = new THREE.Shape(polygon.map(([x, z]) => new THREE.Vector2(x, -z)));
    return new THREE.ShapeGeometry(shape);
  }, [polygon]);
  return (
    <mesh geometry={geo} rotation-x={-Math.PI / 2} position-y={0.015} raycast={() => null}>
      <meshBasicMaterial color="#c2622d" transparent opacity={0.28} depthWrite={false} />
    </mesh>
  );
}

export function DesignScene({ stats, ghost }: { stats: ProjectStats; ghost: { type: FurnitureType; x: number; z: number } | null }) {
  const items = useDesign((s) => s.design.furniture);
  const selected = useDesign((s) => s.selected);
  const placing = useDesign((s) => s.placing);
  const room = selected?.type === "room" ? stats.rooms.find((r) => r.index === selected.index) : undefined;

  const down = (item: FurnitureItem) => (e: ThreeEvent<PointerEvent>) => {
    if (placing) return; // let the click reach the floor under it
    e.stopPropagation();
    const st = useDesign.getState();
    st.select({ type: "item", id: item.id });
    const p = floorPoint(e);
    if (!p) return;
    (e.target as unknown as Element).setPointerCapture(e.pointerId);
    st.checkpoint();
    st.setDragging(true);
    const offset = { x: item.x - p.x, z: item.z - p.z };
    (e.eventObject.userData as { drag?: typeof offset }).drag = offset;
  };
  const move = (item: FurnitureItem) => (e: ThreeEvent<PointerEvent>) => {
    const off = (e.eventObject.userData as { drag?: { x: number; z: number } }).drag;
    if (!off || !useDesign.getState().dragging) return;
    e.stopPropagation();
    const p = floorPoint(e);
    if (!p) return;
    const x = snap(p.x + off.x);
    const z = snap(p.z + off.z);
    useDesign.getState().mutate((d) => ({ ...d, furniture: d.furniture.map((f) => (f.id === item.id ? { ...f, x, z } : f)) }));
  };
  const up = (e: ThreeEvent<PointerEvent>) => {
    (e.eventObject.userData as { drag?: unknown }).drag = undefined;
    if (useDesign.getState().dragging) useDesign.getState().setDragging(false);
  };

  return (
    <>
      {room?.polygon && <RoomHighlight polygon={room.polygon} />}
      {items.map((it) => (
        <FurniturePiece
          key={it.id}
          item={it}
          selected={selected?.type === "item" && selected.id === it.id}
          onPointerDown={down(it)}
          onPointerMove={move(it)}
          onPointerUp={up}
          onPointerCancel={up}
        />
      ))}
      {ghost && (
        <group raycast={() => null}>
          <FurniturePiece item={{ id: "ghost", type: ghost.type, x: ghost.x, z: ghost.z, rotation: 0 }} selected />
        </group>
      )}
    </>
  );
}
