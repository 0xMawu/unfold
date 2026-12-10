"use client";

/* Procedural floor textures (no image downloads) and the code that restyles the generated model. */

import * as THREE from "three";
import { DEFAULT_EXTERIOR, DEFAULT_FLOOR, DEFAULT_WALL, FLOORS, styleFor, type Design, type FloorFinish } from "@/lib/design";
import type { ProjectStats } from "@/lib/api";

const SIZE = 512; // texture covers 1 m x 1 m (UVs are world metres)
const textures = new Map<FloorFinish, THREE.CanvasTexture>();

function rand(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function floorTexture(finish: FloorFinish): THREE.CanvasTexture {
  const cached = textures.get(finish);
  if (cached) return cached;
  const f = FLOORS[finish];
  const cv = document.createElement("canvas");
  cv.width = cv.height = SIZE;
  const g = cv.getContext("2d")!;
  const r = rand(finish.length * 7919 + 17);
  g.fillStyle = f.color;
  g.fillRect(0, 0, SIZE, SIZE);
  const base = new THREE.Color(f.color);
  const tint = (k: number) => `#${base.clone().multiplyScalar(k).getHexString()}`;

  if (f.pattern === "planks") {
    const rows = 6; // ~16 cm boards
    const h = SIZE / rows;
    for (let i = 0; i < rows; i++) {
      const off = r() * SIZE;
      for (let x = -SIZE; x < SIZE * 2; x += SIZE * 0.75) {
        g.fillStyle = tint(0.9 + r() * 0.2);
        g.fillRect(x + off - SIZE, i * h, SIZE * 0.75, h);
        g.fillRect(x + off, i * h, SIZE * 0.75, h);
        g.fillStyle = f.accent;
        g.fillRect((x + off) % SIZE, i * h, 2, h);
      }
      for (let k = 0; k < 14; k++) {
        g.strokeStyle = `rgba(0,0,0,${0.03 + r() * 0.05})`;
        g.beginPath();
        const y = i * h + r() * h;
        g.moveTo(0, y);
        g.bezierCurveTo(SIZE * 0.3, y + (r() - 0.5) * 6, SIZE * 0.6, y + (r() - 0.5) * 6, SIZE, y);
        g.stroke();
      }
      g.fillStyle = f.accent;
      g.fillRect(0, i * h, SIZE, 2);
    }
  } else if (f.pattern === "tiles" || f.pattern === "large_tiles") {
    const n = f.pattern === "tiles" ? 2 : 1; // 50 cm or 1 m tiles
    const t = SIZE / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        g.fillStyle = tint(0.96 + r() * 0.06);
        g.fillRect(i * t, j * t, t, t);
        if (finish === "marble")
          for (let k = 0; k < 6; k++) {
            g.strokeStyle = `rgba(120,115,110,${0.08 + r() * 0.12})`;
            g.lineWidth = 1 + r() * 2;
            g.beginPath();
            g.moveTo(i * t + r() * t, j * t);
            g.bezierCurveTo(i * t + r() * t, j * t + t * 0.3, i * t + r() * t, j * t + t * 0.7, i * t + r() * t, j * t + t);
            g.stroke();
          }
      }
    g.fillStyle = f.accent;
    for (let i = 0; i <= n; i++) {
      g.fillRect(i * t - 2, 0, 4, SIZE);
      g.fillRect(0, i * t - 2, SIZE, 4);
    }
  } else if (f.pattern === "speckle") {
    for (let k = 0; k < 900; k++) {
      g.fillStyle = ["#8f857a", "#b5a99a", "#6f6a64", "#c9a98a", "#ffffff"][Math.floor(r() * 5)];
      g.beginPath();
      g.arc(r() * SIZE, r() * SIZE, 1 + r() * 4, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    // plain / fabric: subtle noise
    const img = g.getImageData(0, 0, SIZE, SIZE);
    const amp = f.pattern === "fabric" ? 22 : 10;
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (r() - 0.5) * amp;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  textures.set(finish, tex);
  return tex;
}

const floorMaterials = new Map<FloorFinish, THREE.MeshStandardMaterial>();
export function floorMaterial(finish: FloorFinish): THREE.MeshStandardMaterial {
  let m = floorMaterials.get(finish);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: floorTexture(finish), roughness: FLOORS[finish].roughness, metalness: 0 });
    m.name = `floor:${finish}`;
    floorMaterials.set(finish, m);
  }
  return m;
}

const paints = new Map<string, THREE.MeshStandardMaterial>();
export function paintMaterial(color: string): THREE.MeshStandardMaterial {
  let m = paints.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.92 });
    m.name = `paint:${color}`;
    paints.set(color, m);
  }
  return m;
}

/** World-space planar UVs (1 unit = 1 m) so textures tile at real-world scale. The model has no UVs of its own. */
function ensureFloorUVs(mesh: THREE.Mesh) {
  const geo = mesh.geometry as THREE.BufferGeometry;
  if (geo.userData.planarUV) return;
  mesh.updateWorldMatrix(true, false);
  const pos = geo.getAttribute("position");
  const uv = new Float32Array(pos.count * 2);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    uv[i * 2] = v.x;
    uv[i * 2 + 1] = v.z;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.userData.planarUV = true;
}

/** Restyle the loaded model in place according to the design. Cheap enough to run on every change. */
export function applyDesign(root: THREE.Object3D, stats: ProjectStats, design: Design | null | undefined) {
  const exterior = paintMaterial(design?.exterior_color || DEFAULT_EXTERIOR);
  const defWall = design?.default_wall_color || DEFAULT_WALL;
  const defFloor = design?.default_floor || DEFAULT_FLOOR;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const name = mesh.name;
    let m: RegExpMatchArray | null;
    if ((m = name.match(/^floor_(\d+)/))) {
      const room = stats.rooms.find((r) => r.index === Number(m![1]));
      ensureFloorUVs(mesh);
      mesh.material = floorMaterial((room && styleFor(design, room)?.floor) || defFloor);
    } else if ((m = name.match(/^paint_(\d+)/))) {
      const room = stats.rooms.find((r) => r.index === Number(m![1]));
      mesh.material = paintMaterial((room && styleFor(design, room)?.wall_color) || defWall);
    } else if (/^floor/.test(name)) {
      ensureFloorUVs(mesh);
      mesh.material = floorMaterial(defFloor);
    } else if (/^(walls|lintels|sills)/.test(name)) {
      mesh.material = exterior;
    }
  });
}
