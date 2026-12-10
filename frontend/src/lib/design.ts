import type { ProjectStats } from "@/lib/api";

export type FloorFinish =
  | "oak"
  | "walnut"
  | "light_wood"
  | "tile_white"
  | "tile_grey"
  | "marble"
  | "terrazzo"
  | "concrete"
  | "carpet_beige"
  | "carpet_grey";

export interface RoomStyle {
  x: number;
  z: number;
  name?: string | null;
  wall_color?: string | null;
  floor?: FloorFinish | null;
}

export interface FurnitureItem {
  id: string;
  type: FurnitureType;
  x: number;
  z: number;
  /** degrees, clockwise seen from above */
  rotation: number;
  color?: string | null;
}

export interface Design {
  exterior_color?: string | null;
  default_wall_color?: string | null;
  default_floor?: FloorFinish | null;
  rooms: RoomStyle[];
  furniture: FurnitureItem[];
  style_prompt?: string | null;
  roof_style?: RoofStyle;
  roof_color?: string | null;
}

export type RoofStyle = "auto" | "hip" | "gable" | "hidden" | "flat";
export const ROOF_STYLES: Record<Exclude<RoofStyle, "auto">, { label: string; hint: string }> = {
  hip: { label: "Hip", hint: "Slopes on all four sides" },
  gable: { label: "Gable", hint: "Two slopes with triangular ends" },
  hidden: { label: "Hidden", hint: "Low roof tucked behind a parapet wall" },
  flat: { label: "Flat", hint: "Flat deck behind a low parapet" },
};
export const ROOF_COLORS = ["#9c4f35", "#b8693f", "#3d4148", "#6b7178", "#4c6a4f", "#c9b79c"];
export const DEFAULT_ROOF_COLOR = "#9c4f35";
export const DEFAULT_FLAT_ROOF_COLOR = "#8d9096";

export const EMPTY_DESIGN: Design = { rooms: [], furniture: [] };

export const DEFAULT_WALL = "#ece8e0";
export const DEFAULT_EXTERIOR = "#ece8e0";
export const DEFAULT_FLOOR: FloorFinish = "oak";

export type Pattern = "planks" | "tiles" | "large_tiles" | "speckle" | "plain" | "fabric";

export const FLOORS: Record<FloorFinish, { label: string; color: string; accent: string; roughness: number; pattern: Pattern }> = {
  oak: { label: "Oak", color: "#b8875a", accent: "#9c6f45", roughness: 0.65, pattern: "planks" },
  walnut: { label: "Walnut", color: "#6b4a33", accent: "#553826", roughness: 0.6, pattern: "planks" },
  light_wood: { label: "Light wood", color: "#d9bf98", accent: "#c4a67c", roughness: 0.7, pattern: "planks" },
  tile_white: { label: "White tile", color: "#f1efea", accent: "#cfcac0", roughness: 0.3, pattern: "tiles" },
  tile_grey: { label: "Grey tile", color: "#9a9a98", accent: "#7c7c7a", roughness: 0.35, pattern: "tiles" },
  marble: { label: "Marble", color: "#ecebe8", accent: "#c9c6c0", roughness: 0.15, pattern: "large_tiles" },
  terrazzo: { label: "Terrazzo", color: "#e2ddd3", accent: "#8f857a", roughness: 0.35, pattern: "speckle" },
  concrete: { label: "Polished concrete", color: "#b4b2ad", accent: "#a3a19c", roughness: 0.5, pattern: "plain" },
  carpet_beige: { label: "Beige carpet", color: "#cdbb9f", accent: "#bfae93", roughness: 1, pattern: "fabric" },
  carpet_grey: { label: "Grey carpet", color: "#8d8f93", accent: "#7f8185", roughness: 1, pattern: "fabric" },
};

export const WALL_SWATCHES = [
  "#ece8e0", "#ffffff", "#f3ead8", "#e8d9c4", "#d8c3a5", "#c9d6c3", "#a9bfa8", "#cfe0e8",
  "#a7c4d4", "#d6d0e8", "#f0d1c9", "#e3b8a4", "#c6b8a9", "#8f9c8a", "#5f7a8a", "#3f4a55",
];

export type FurnitureType =
  | "bed_double" | "bed_single" | "nightstand" | "wardrobe" | "dresser" | "desk" | "office_chair"
  | "sofa" | "armchair" | "coffee_table" | "tv_unit" | "bookshelf"
  | "dining_table" | "dining_chair" | "kitchen_counter" | "kitchen_island" | "fridge" | "stove"
  | "toilet" | "bathtub" | "shower" | "vanity" | "rug" | "plant" | "floor_lamp";

export interface CatalogEntry {
  label: string;
  w: number;
  d: number;
  h: number;
  category: "Bedroom" | "Living" | "Kitchen & dining" | "Bathroom" | "Decor";
  color: string;
  /** walkers pass over it */
  walkable?: boolean;
}

/** Sizes in metres; must match the backend's catalog (app/services/design.py). */
export const CATALOG: Record<FurnitureType, CatalogEntry> = {
  bed_double: { label: "Double bed", w: 1.6, d: 2.1, h: 0.55, category: "Bedroom", color: "#e9e4da" },
  bed_single: { label: "Single bed", w: 0.95, d: 2.0, h: 0.55, category: "Bedroom", color: "#e9e4da" },
  nightstand: { label: "Nightstand", w: 0.5, d: 0.4, h: 0.55, category: "Bedroom", color: "#8a6a4f" },
  wardrobe: { label: "Wardrobe", w: 1.2, d: 0.6, h: 2.1, category: "Bedroom", color: "#d8cbb8" },
  dresser: { label: "Dresser", w: 1.0, d: 0.5, h: 0.85, category: "Bedroom", color: "#8a6a4f" },
  desk: { label: "Desk", w: 1.2, d: 0.6, h: 0.75, category: "Bedroom", color: "#a07b58" },
  office_chair: { label: "Desk chair", w: 0.6, d: 0.6, h: 1.0, category: "Bedroom", color: "#3d4248" },
  sofa: { label: "Sofa", w: 2.1, d: 0.9, h: 0.85, category: "Living", color: "#7d8a96" },
  armchair: { label: "Armchair", w: 0.85, d: 0.85, h: 0.85, category: "Living", color: "#b07d5b" },
  coffee_table: { label: "Coffee table", w: 1.1, d: 0.6, h: 0.42, category: "Living", color: "#6b4a33" },
  tv_unit: { label: "TV unit", w: 1.6, d: 0.45, h: 1.1, category: "Living", color: "#4a4038" },
  bookshelf: { label: "Bookshelf", w: 0.9, d: 0.35, h: 1.9, category: "Living", color: "#8a6a4f" },
  dining_table: { label: "Dining table", w: 1.6, d: 0.9, h: 0.75, category: "Kitchen & dining", color: "#8a6a4f" },
  dining_chair: { label: "Dining chair", w: 0.45, d: 0.5, h: 0.9, category: "Kitchen & dining", color: "#6b4a33" },
  kitchen_counter: { label: "Kitchen counter", w: 2.4, d: 0.6, h: 0.9, category: "Kitchen & dining", color: "#f2f0ec" },
  kitchen_island: { label: "Kitchen island", w: 1.8, d: 0.9, h: 0.9, category: "Kitchen & dining", color: "#f2f0ec" },
  fridge: { label: "Fridge", w: 0.75, d: 0.7, h: 1.85, category: "Kitchen & dining", color: "#d9dcde" },
  stove: { label: "Stove", w: 0.6, d: 0.6, h: 0.9, category: "Kitchen & dining", color: "#cfd2d4" },
  toilet: { label: "Toilet", w: 0.4, d: 0.7, h: 0.8, category: "Bathroom", color: "#fbfbfb" },
  bathtub: { label: "Bathtub", w: 1.7, d: 0.75, h: 0.55, category: "Bathroom", color: "#fbfbfb" },
  shower: { label: "Shower", w: 0.9, d: 0.9, h: 2.0, category: "Bathroom", color: "#fbfbfb" },
  vanity: { label: "Basin vanity", w: 0.8, d: 0.45, h: 0.85, category: "Bathroom", color: "#d8cbb8" },
  rug: { label: "Rug", w: 2.0, d: 1.4, h: 0.01, category: "Decor", color: "#b9a58c", walkable: true },
  plant: { label: "Plant", w: 0.45, d: 0.45, h: 1.2, category: "Decor", color: "#4f7a4a" },
  floor_lamp: { label: "Floor lamp", w: 0.4, d: 0.4, h: 1.6, category: "Decor", color: "#2f3236" },
};

export const CATEGORIES = ["Living", "Bedroom", "Kitchen & dining", "Bathroom", "Decor"] as const;

export type RoomInfo = NonNullable<ProjectStats["rooms"]>[number];

export function pointInPolygon(x: number, z: number, poly: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-12) + xi) inside = !inside;
  }
  return inside;
}

export function roomAt(stats: ProjectStats, x: number, z: number): RoomInfo | undefined {
  return stats.rooms.find((r) => r.polygon && pointInPolygon(x, z, r.polygon));
}

/** The style that applies to a room: the one whose anchor point lies inside it. */
export function styleFor(design: Design | null | undefined, room: RoomInfo): RoomStyle | undefined {
  if (!design || !room.polygon) return undefined;
  return design.rooms.find((s) => pointInPolygon(s.x, s.z, room.polygon!));
}

export function roomName(design: Design | null | undefined, room: RoomInfo): string {
  return styleFor(design, room)?.name || `Room ${room.index + 1}`;
}

/** Set fields on a room's style, creating it (anchored at the room's centre point) if needed. */
export function withRoomStyle(design: Design, room: RoomInfo, patch: Partial<RoomStyle>): Design {
  const existing = styleFor(design, room);
  const rooms = existing
    ? design.rooms.map((s) => (s === existing ? { ...s, ...patch } : s))
    : [...design.rooms, { x: room.x, z: room.z, ...patch }];
  return { ...design, rooms };
}

export const newItemId = () => Math.random().toString(36).slice(2, 12);
