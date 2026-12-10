export interface Wall {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
}

export type OpeningKind = "door" | "window";

export interface Opening {
  id: string;
  wall_id: string;
  /** centre of the opening along the wall, 0..1 */
  t: number;
  width: number;
  kind: OpeningKind;
}

export interface SourceImage {
  width_px: number;
  height_px: number;
  mpp: number;
  cx: number;
  cy: number;
}

export interface PlanDoc {
  walls: Wall[];
  openings: Opening[];
  image: SourceImage | null;
  scale_method: string;
  detection: string;
  warnings: string[];
}

export type Pt = { x: number; y: number };

export const newId = () => Math.random().toString(36).slice(2, 12);
export const wallLength = (w: Wall) => Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
export const pointAt = (w: Wall, t: number): Pt => ({ x: w.x1 + (w.x2 - w.x1) * t, y: w.y1 + (w.y2 - w.y1) * t });

/** Project p onto wall w: returns t (clamped 0..1) and distance from the centre line. */
export function project(w: Wall, p: Pt): { t: number; dist: number } {
  const dx = w.x2 - w.x1;
  const dy = w.y2 - w.y1;
  const L2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((p.x - w.x1) * dx + (p.y - w.y1) * dy) / L2));
  const q = pointAt(w, t);
  return { t, dist: Math.hypot(p.x - q.x, p.y - q.y) };
}

export function nearestWall(walls: Wall[], p: Pt, maxDist = 0.5): { wall: Wall; t: number } | null {
  let best: { wall: Wall; t: number; dist: number } | null = null;
  for (const w of walls) {
    const { t, dist } = project(w, p);
    if (dist <= Math.max(maxDist, w.thickness) && (!best || dist < best.dist)) best = { wall: w, t, dist };
  }
  return best && { wall: best.wall, t: best.t };
}

/** Snap to nearby wall end points, otherwise to a 5 cm grid. */
export function snapPoint(p: Pt, walls: Wall[], radius: number, excludeId?: string): Pt {
  let best: Pt | null = null;
  let bestD = radius;
  for (const w of walls) {
    if (w.id === excludeId) continue;
    for (const q of [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]) {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
  }
  if (best) return { ...best };
  return { x: Math.round(p.x / 0.05) * 0.05, y: Math.round(p.y / 0.05) * 0.05 };
}

/** Keep a new or dragged wall straight when it's close to horizontal / vertical. */
export function orthoLock(from: Pt, to: Pt, toleranceDeg = 8): Pt {
  const ang = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  const a = ((ang % 180) + 180) % 180;
  if (a < toleranceDeg || a > 180 - toleranceDeg) return { x: to.x, y: from.y };
  if (Math.abs(a - 90) < toleranceDeg) return { x: from.x, y: to.y };
  return to;
}

export function planBounds(plan: PlanDoc) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const w of plan.walls) {
    minX = Math.min(minX, w.x1, w.x2);
    maxX = Math.max(maxX, w.x1, w.x2);
    minY = Math.min(minY, w.y1, w.y2);
    maxY = Math.max(maxY, w.y1, w.y2);
  }
  if (plan.image) {
    const { width_px, height_px, mpp, cx, cy } = plan.image;
    minX = Math.min(minX, -cx * mpp);
    minY = Math.min(minY, -cy * mpp);
    maxX = Math.max(maxX, (width_px - cx) * mpp);
    maxY = Math.max(maxY, (height_px - cy) * mpp);
  }
  if (!Number.isFinite(minX)) return { minX: -5, minY: -5, maxX: 5, maxY: 5 };
  return { minX, minY, maxX, maxY };
}
