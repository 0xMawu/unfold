"use client";

import { create } from "zustand";
import { EMPTY_DESIGN, type Design, type FurnitureType } from "@/lib/design";

const HISTORY_LIMIT = 100;

export type DesignSelection = { type: "room"; index: number } | { type: "item"; id: string } | null;

interface DesignState {
  design: Design;
  saved: Design;
  past: Design[];
  future: Design[];
  selected: DesignSelection;
  /** catalog item waiting to be placed with the next click on the floor */
  placing: FurnitureType | null;
  /** true while a piece is being dragged (orbit controls pause) */
  dragging: boolean;
  load: (d: Design) => void;
  markSaved: () => void;
  select: (s: DesignSelection) => void;
  setPlacing: (t: FurnitureType | null) => void;
  setDragging: (v: boolean) => void;
  checkpoint: () => void;
  mutate: (fn: (d: Design) => Design) => void;
  change: (fn: (d: Design) => Design) => void;
  undo: () => void;
  redo: () => void;
}

export const useDesign = create<DesignState>((set, get) => ({
  design: EMPTY_DESIGN,
  saved: EMPTY_DESIGN,
  past: [],
  future: [],
  selected: null,
  placing: null,
  dragging: false,
  load: (design) => set({ design, saved: design, past: [], future: [], selected: null, placing: null }),
  markSaved: () => set({ saved: get().design }),
  select: (selected) => set({ selected }),
  setPlacing: (placing) => set({ placing, selected: placing ? null : get().selected }),
  setDragging: (dragging) => set({ dragging }),
  checkpoint: () => set({ past: [...get().past, get().design].slice(-HISTORY_LIMIT), future: [] }),
  mutate: (fn) => set({ design: fn(get().design) }),
  change: (fn) => {
    get().checkpoint();
    get().mutate(fn);
  },
  undo: () => {
    const { past, design, future } = get();
    if (past.length) set({ design: past[past.length - 1], past: past.slice(0, -1), future: [design, ...future] });
  },
  redo: () => {
    const { past, design, future } = get();
    if (future.length) set({ design: future[0], future: future.slice(1), past: [...past, design] });
  },
}));
