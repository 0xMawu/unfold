"use client";

import { create } from "zustand";

export type ViewMode = "orbit" | "walk" | "tour";

type Touch = { forward: number; strafe: number; turn: number };

interface ViewerState {
  mode: ViewMode;
  autoRotate: boolean;
  locked: boolean;
  showLabels: boolean;
  setMode: (m: ViewMode) => void;
  setAutoRotate: (v: boolean) => void;
  setLocked: (v: boolean) => void;
  setShowLabels: (v: boolean) => void;
  /** Touch / on-screen movement input, -1..1 */
  touch: Touch;
  setTouch: (t: Partial<Touch>) => void;
  /** Walker position (plan metres) and heading, for the minimap; updated a few times a second. */
  player: { x: number; z: number; yaw: number } | null;
  setPlayer: (p: ViewerState["player"]) => void;
  /** Jump the walker here (minimap click). The walk controls consume it. */
  teleport: { x: number; z: number; n: number } | null;
  teleportTo: (x: number, z: number) => void;
  /** Roof shown over the building */
  showRoof: boolean;
  setShowRoof: (v: boolean) => void;
  /** Guided tour playback */
  tour: TourState;
  setTour: (t: Partial<TourState>) => void;
  /** Jump the tour to a time (seconds); the tour camera consumes it. */
  tourSeek: { t: number; n: number } | null;
  seekTour: (t: number) => void;
}

export interface TourState {
  playing: boolean;
  speed: number;
  t: number;
  total: number;
  ended: boolean;
  recording: boolean;
  caption: { title: string; detail?: string } | null;
  chapters: { t: number; label: string }[];
}

const TOUR_START: TourState = { playing: true, speed: 1, t: 0, total: 0, ended: false, recording: false, caption: null, chapters: [] };

export const useViewer = create<ViewerState>((set, get) => ({
  mode: "orbit",
  autoRotate: false,
  locked: false,
  showLabels: true,
  setMode: (mode) =>
    set((s) => ({
      mode,
      locked: false,
      player: null,
      teleport: null,
      tour: mode === "tour" ? { ...TOUR_START, speed: s.tour.speed } : { ...s.tour, playing: false, recording: false },
      tourSeek: mode === "tour" ? { t: 0, n: (s.tourSeek?.n ?? 0) + 1 } : s.tourSeek,
    })),
  setAutoRotate: (autoRotate) => set({ autoRotate }),
  setLocked: (locked) => set({ locked }),
  setShowLabels: (showLabels) => set({ showLabels }),
  touch: { forward: 0, strafe: 0, turn: 0 },
  setTouch: (t) => set((s) => ({ touch: { ...s.touch, ...t } })),
  player: null,
  setPlayer: (player) => set({ player }),
  teleport: null,
  teleportTo: (x, z) => set({ teleport: { x, z, n: (get().teleport?.n ?? 0) + 1 }, mode: "walk", tour: { ...get().tour, playing: false, recording: false } }),
  showRoof: true,
  setShowRoof: (showRoof) => set({ showRoof }),
  tour: TOUR_START,
  setTour: (t) => set((s) => ({ tour: { ...s.tour, ...t } })),
  tourSeek: null,
  seekTour: (t) => set((s) => ({ tourSeek: { t, n: (s.tourSeek?.n ?? 0) + 1 }, tour: { ...s.tour, t, ended: false } })),
}));
