/* The guided video tour: a camera route planned from the model's rooms and doors.
   It circles the house, walks in through the front door, visits every room (moving through the real
   doorways between them), looks around each one, then rises back out for a last view. */

import * as THREE from "three";
import type { DoorStat, ProjectStats } from "@/lib/api";
import { pointInPolygon, roomAt, roomName, type Design, type RoomInfo } from "@/lib/design";

export const TOUR_EYE = 1.6;
const WALK = 1.15; // m/s along paths
const LOOK_RATE = 1.45; // seconds per radian when looking around a room
const MIN_ROOM_AREA = 2; // smaller spaces (closets) are walked through, not toured

export interface Shot {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fade: number;
}
export interface Caption {
  title: string;
  detail?: string;
}
export interface TourSegment {
  duration: number;
  caption: Caption;
  /** marks the start of a chapter (a room, the outside, the finale) */
  chapter?: string;
  /** a cut: snap the camera instead of easing towards the new view */
  cut?: boolean;
  sample: (u: number, out: Shot) => void;
}
export interface TourPlan {
  segments: TourSegment[];
  starts: number[];
  total: number;
  chapters: { t: number; label: string }[];
}

const ease = (u: number) => 0.5 - Math.cos(Math.PI * Math.min(1, Math.max(0, u))) / 2;
/** Gentle start and stop on a walk, but never stands still in the middle. */
const walkEase = (u: number) => u - (Math.sin(2 * Math.PI * u) / (2 * Math.PI)) * 0.7;
const yawOf = (dx: number, dz: number) => Math.atan2(dx, -dz);
const v = (x: number, z: number, y = TOUR_EYE) => new THREE.Vector3(x, y, z);

function centre(r: RoomInfo): { x: number; z: number } {
  if (!r.polygon || r.polygon.length < 3) return { x: r.x, z: r.z };
  let a = 0;
  let cx = 0;
  let cz = 0;
  const p = r.polygon;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const f = p[j][0] * p[i][1] - p[i][0] * p[j][1];
    a += f;
    cx += (p[j][0] + p[i][0]) * f;
    cz += (p[j][1] + p[i][1]) * f;
  }
  if (Math.abs(a) < 1e-6) return { x: r.x, z: r.z };
  const c = { x: cx / (3 * a), z: cz / (3 * a) };
  return pointInPolygon(c.x, c.z, p) ? c : { x: r.x, z: r.z };
}

function pathSegment(points: THREE.Vector3[], caption: Caption): TourSegment {
  const curve = new THREE.CatmullRomCurve3(points, false, "centripetal", 0.5);
  const length = Math.max(curve.getLength(), 0.01);
  const tangent = new THREE.Vector3();
  return {
    duration: Math.max(1.6, length / WALK),
    caption,
    sample: (u, out) => {
      const s = walkEase(u);
      curve.getPointAt(s, out.pos);
      const ahead = s + 1.6 / length;
      if (ahead <= 1) curve.getPointAt(ahead, out.look);
      else out.look.copy(out.pos).add(curve.getTangentAt(1, tangent).setY(0).normalize());
      out.look.y = TOUR_EYE - 0.05;
      out.fade = 0;
    },
  };
}

function lookSegment(at: { x: number; z: number }, fromYaw: number, toYaw: number, caption: Caption, chapter: string): TourSegment {
  // Turn in whichever direction gives close to a full look around, ending towards the way out.
  const d = (((toYaw - fromYaw) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const sweep = [d, d + 2 * Math.PI, d - 2 * Math.PI, d - 4 * Math.PI].sort((a, b) => Math.abs(Math.abs(a) - 1.6 * Math.PI) - Math.abs(Math.abs(b) - 1.6 * Math.PI))[0];
  return {
    duration: Math.max(4, Math.abs(sweep) * LOOK_RATE),
    caption,
    chapter,
    sample: (u, out) => {
      const yaw = fromYaw + sweep * ease(u);
      out.pos.set(at.x, TOUR_EYE, at.z);
      out.look.set(at.x + Math.sin(yaw), TOUR_EYE - 0.12, at.z - Math.cos(yaw));
      out.fade = 0;
    },
  };
}

function flySegment(from: Shot, to: Shot, duration: number, caption: Caption, chapter?: string): TourSegment {
  return {
    duration,
    caption,
    chapter,
    sample: (u, out) => {
      const s = ease(u);
      out.pos.lerpVectors(from.pos, to.pos, s);
      out.look.lerpVectors(from.look, to.look, s);
      out.fade = 0;
    },
  };
}

function cutSegment(from: Shot, to: Shot, caption: Caption): TourSegment {
  return {
    duration: 1.4,
    caption,
    cut: true,
    sample: (u, out) => {
      const src = u < 0.5 ? from : to;
      out.pos.copy(src.pos);
      out.look.copy(src.look);
      out.fade = u < 0.5 ? u * 2 : (1 - u) * 2;
    },
  };
}

const shot = (pos: THREE.Vector3, look: THREE.Vector3): Shot => ({ pos, look, fade: 0 });
const endOf = (seg: TourSegment): Shot => {
  const s = shot(new THREE.Vector3(), new THREE.Vector3());
  seg.sample(1, s);
  return s;
};

const endOfStart = (seg: TourSegment): Shot => {
  const s = shot(new THREE.Vector3(), new THREE.Vector3());
  seg.sample(0, s);
  return s;
};

export function buildTour(stats: ProjectStats, design?: Design | null): TourPlan {
  const segments: TourSegment[] = [];
  const H = stats.wall_height_m;
  const { min_x, max_x, min_z, max_z } = stats.bounds;
  const cx = (min_x + max_x) / 2;
  const cz = (min_z + max_z) / 2;
  const size = Math.max(max_x - min_x, max_z - min_z, 4);
  const houseLook = v(cx, cz, H * 0.35);

  const rooms = stats.rooms.filter((r) => r.area_m2 >= MIN_ROOM_AREA || stats.rooms.length === 1);
  const doors = stats.doors ?? [];
  const caption = (r: RoomInfo): Caption => ({ title: roomName(design, r), detail: `${r.area_m2.toFixed(1)} m²` });

  // Which rooms each door joins.
  const sideRoom = (d: DoorStat, s: number) => roomAt(stats, d.x + d.nx * 0.7 * s, d.z + d.nz * 0.7 * s);
  const links = new Map<number, { door: DoorStat; to: RoomInfo; dir: number }[]>();
  for (const d of doors) {
    if (d.exterior) continue;
    const a = sideRoom(d, 1);
    const b = sideRoom(d, -1);
    if (!a || !b || a.index === b.index) continue;
    links.set(a.index, [...(links.get(a.index) ?? []), { door: d, to: b, dir: -1 }]);
    links.set(b.index, [...(links.get(b.index) ?? []), { door: d, to: a, dir: 1 }]);
  }
  const front = doors.filter((d) => d.exterior).sort((a, b) => b.z - a.z)[0];
  const frontRoom = front ? sideRoom(front, 1) : undefined;
  const start = frontRoom ?? roomAt(stats, stats.spawn.x, stats.spawn.z) ?? [...stats.rooms].sort((a, b) => b.area_m2 - a.area_m2)[0];

  // Visiting order: depth-first through the doors from the entrance, nearest rooms first;
  // rooms that no detected door reaches come last.
  const order: RoomInfo[] = [];
  const seen = new Set<number>();
  const visit = (r: RoomInfo) => {
    if (seen.has(r.index)) return;
    seen.add(r.index);
    order.push(r);
    const c = centre(r);
    const next = [...(links.get(r.index) ?? [])].sort((a, b) => Math.hypot(a.door.x - c.x, a.door.z - c.z) - Math.hypot(b.door.x - c.x, b.door.z - c.z));
    for (const l of next) visit(l.to);
  };
  if (start) visit(start);
  for (const r of [...stats.rooms].sort((a, b) => b.area_m2 - a.area_m2)) visit(r);
  const tourRooms = order.filter((r) => rooms.some((x) => x.index === r.index));

  /** Shortest route between two rooms through doorways, as waypoints; null when no doors connect them. */
  const route = (from: RoomInfo, to: RoomInfo): THREE.Vector3[] | null => {
    const prev = new Map<number, { room: RoomInfo; door: DoorStat; dir: number }>();
    const queue = [from];
    const reached = new Set([from.index]);
    while (queue.length) {
      const r = queue.shift()!;
      if (r.index === to.index) break;
      for (const l of links.get(r.index) ?? []) {
        if (reached.has(l.to.index)) continue;
        reached.add(l.to.index);
        prev.set(l.to.index, { room: r, door: l.door, dir: l.dir });
        queue.push(l.to);
      }
    }
    if (!reached.has(to.index)) return null;
    const hops: { room: RoomInfo; door: DoorStat; dir: number }[] = [];
    for (let at = to; at.index !== from.index; ) {
      const p = prev.get(at.index)!;
      hops.unshift({ room: at, door: p.door, dir: p.dir });
      at = p.room;
    }
    const pts = [v(centre(from).x, centre(from).z)];
    hops.forEach((h, i) => {
      const { door: d, dir } = h;
      // dir points from the current room towards the next one, across the wall.
      pts.push(v(d.x - d.nx * 0.75 * dir, d.z - d.nz * 0.75 * dir), v(d.x, d.z), v(d.x + d.nx * 0.75 * dir, d.z + d.nz * 0.75 * dir));
      if (i < hops.length - 1) pts.push(v(centre(h.room).x, centre(h.room).z));
    });
    pts.push(v(centre(to).x, centre(to).z));
    return pts;
  };

  // 1. Outside: circle the house, ending in front of the entrance.
  const R = Math.max(size * 1.05, 9);
  const camH = H + size * 0.45;
  const outward = front ? Math.atan2(-front.nz, -front.nx) : Math.PI / 2;
  const a0 = outward - 1.15 * Math.PI;
  const orbitAt = (a: number) => v(cx + R * Math.cos(a), cz + R * Math.sin(a), camH);
  const intro: Caption = { title: "Welcome home", detail: `${stats.room_count} ${stats.room_count === 1 ? "room" : "rooms"} · ${stats.floor_area_m2} m²` };
  segments.push({
    duration: 10,
    caption: intro,
    chapter: "Outside",
    sample: (u, out) => {
      out.pos.copy(orbitAt(a0 + (outward - a0) * u));
      out.look.copy(houseLook);
      out.fade = u < 0.08 ? 1 - u / 0.08 : 0;
    },
  });

  // 2. Walk in through the front door.
  let here: Shot = endOf(segments[0]);
  let current: RoomInfo | undefined;
  if (front && frontRoom && tourRooms.length) {
    const outside = v(front.x - front.nx * 3.2, front.z - front.nz * 3.2);
    const toDoor = shot(outside, v(front.x, front.z, TOUR_EYE - 0.1));
    segments.push(flySegment(here, toDoor, 4.5, { title: "Arriving", detail: "Through the front door" }));
    const inPath = pathSegment(
      [outside, v(front.x - front.nx * 0.8, front.z - front.nz * 0.8), v(front.x, front.z), v(front.x + front.nx * 0.8, front.z + front.nz * 0.8), v(centre(frontRoom).x, centre(frontRoom).z)],
      caption(frontRoom),
    );
    segments.push(inPath);
    here = endOf(inPath);
    current = frontRoom;
  }

  // 3. Each room: arrive, look around, move on.
  tourRooms.forEach((room, i) => {
    const c = centre(room);
    if (!current || current.index !== room.index) {
      const pts = current ? route(current, room) : null;
      if (pts && pts.length >= 2) {
        const p = pathSegment(pts, caption(room));
        segments.push(p);
        here = endOf(p);
      } else {
        const next = tourRooms[i + 1];
        const facing = next ? yawOf(centre(next).x - c.x, centre(next).z - c.z) : yawOf(cx - c.x, cz - c.z);
        const to = shot(v(c.x, c.z), v(c.x + Math.sin(facing), c.z - Math.cos(facing), TOUR_EYE - 0.1));
        segments.push(cutSegment(here, to, caption(room)));
        here = to;
      }
      current = room;
    }
    const fromYaw = yawOf(here.look.x - here.pos.x, here.look.z - here.pos.z);
    const next = tourRooms[i + 1];
    let toYaw = fromYaw;
    if (next) {
      const pts = route(room, next);
      const aim = pts && pts.length > 1 ? pts[1] : v(centre(next).x, centre(next).z);
      toYaw = yawOf(aim.x - c.x, aim.z - c.z);
    }
    const look = lookSegment(c, fromYaw, toYaw, caption(room), roomName(design, room));
    segments.push(look);
    here = endOf(look);
  });

  // 4. Fade out of the house for a last slow look at the whole of it.
  const finale: Caption = { title: "That's the tour", detail: "Thanks for walking through" };
  const fa0 = outward + 0.25 * Math.PI;
  const fa1 = fa0 + 0.55 * Math.PI;
  const finalAt = (a: number) => v(cx + R * 0.95 * Math.cos(a), cz + R * 0.95 * Math.sin(a), camH * 1.1);
  const lastOrbit: TourSegment = {
    duration: 8,
    caption: finale,
    sample: (u, out) => {
      out.pos.copy(finalAt(fa0 + (fa1 - fa0) * ease(u)));
      out.look.copy(houseLook);
      out.fade = 0;
    },
  };
  segments.push({ ...cutSegment(here, endOfStart(lastOrbit), finale), chapter: "Finale" });
  segments.push(lastOrbit);

  const starts: number[] = [];
  let t = 0;
  for (const s of segments) {
    starts.push(t);
    t += s.duration;
  }
  const chapters = segments.flatMap((s, i) => (s.chapter ? [{ t: starts[i], label: s.chapter }] : []));
  return { segments, starts, total: t, chapters };
}
