"use client";

import { create } from "zustand";
import type { Opening, PlanDoc, Wall } from "@/lib/plan";

export type Tool = "select" | "wall" | "door" | "window";
export type Selection = { type: "wall" | "opening"; id: string } | null;

const HISTORY_LIMIT = 100;

interface EditorState {
  plan: PlanDoc | null;
  savedPlan: PlanDoc | null;
  past: PlanDoc[];
  future: PlanDoc[];
  tool: Tool;
  selected: Selection;
  load: (plan: PlanDoc) => void;
  setTool: (t: Tool) => void;
  select: (s: Selection) => void;
  /** Take an undo snapshot. Call once at the start of a drag, then use `mutate` while dragging. */
  checkpoint: () => void;
  mutate: (fn: (p: PlanDoc) => PlanDoc) => void;
  /** checkpoint + mutate, for one-shot edits */
  change: (fn: (p: PlanDoc) => PlanDoc) => void;
  undo: () => void;
  redo: () => void;
  deleteSelected: () => void;
  dirty: () => boolean;
}

export const useEditor = create<EditorState>((set, get) => ({
  plan: null,
  savedPlan: null,
  past: [],
  future: [],
  tool: "select",
  selected: null,
  load: (plan) => set({ plan, savedPlan: plan, past: [], future: [], selected: null, tool: "select" }),
  setTool: (tool) => set({ tool, selected: tool === "select" ? get().selected : null }),
  select: (selected) => set({ selected }),
  checkpoint: () => {
    const { plan, past } = get();
    if (plan) set({ past: [...past, plan].slice(-HISTORY_LIMIT), future: [] });
  },
  mutate: (fn) => {
    const { plan } = get();
    if (plan) set({ plan: fn(plan) });
  },
  change: (fn) => {
    get().checkpoint();
    get().mutate(fn);
  },
  undo: () => {
    const { past, plan, future } = get();
    if (!past.length || !plan) return;
    set({ plan: past[past.length - 1], past: past.slice(0, -1), future: [plan, ...future], selected: null });
  },
  redo: () => {
    const { past, plan, future } = get();
    if (!future.length || !plan) return;
    set({ plan: future[0], future: future.slice(1), past: [...past, plan], selected: null });
  },
  deleteSelected: () => {
    const { selected } = get();
    if (!selected) return;
    get().change((p) =>
      selected.type === "wall"
        ? { ...p, walls: p.walls.filter((w) => w.id !== selected.id), openings: p.openings.filter((o) => o.wall_id !== selected.id) }
        : { ...p, openings: p.openings.filter((o) => o.id !== selected.id) },
    );
    set({ selected: null });
  },
  dirty: () => get().plan !== get().savedPlan,
}));

export const updateWall = (p: PlanDoc, id: string, patch: Partial<Wall>): PlanDoc => ({
  ...p,
  walls: p.walls.map((w) => (w.id === id ? { ...w, ...patch } : w)),
});

export const updateOpening = (p: PlanDoc, id: string, patch: Partial<Opening>): PlanDoc => ({
  ...p,
  openings: p.openings.map((o) => (o.id === id ? { ...o, ...patch } : o)),
});
