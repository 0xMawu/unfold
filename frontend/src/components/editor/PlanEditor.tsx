"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { newId, nearestWall, orthoLock, planBounds, pointAt, project, snapPoint, wallLength, type PlanDoc, type Pt, type Wall } from "@/lib/plan";
import { updateOpening, updateWall, useEditor, type Tool } from "@/store/editor";
import { BrickWall, Check, DoorOpen, Keyboard, Maximize, MousePointer2, PanelTop, Redo2, Trash2, Undo2 } from "lucide-react";
import { Button, Switch } from "@/components/unfold/ui";
import { cn } from "@/lib/utils";

type View = { x: number; y: number; w: number; h: number };
type Drag =
  | { kind: "pan"; sx: number; sy: number; view: View }
  | { kind: "end"; wallId: string; end: 1 | 2 }
  | { kind: "wall"; wallId: string; start: Pt; orig: Wall }
  | { kind: "opening"; openingId: string }
  | { kind: "draw"; from: Pt; to: Pt };

const TOOLS: { id: Tool; label: string; hint: string; icon: typeof MousePointer2 }[] = [
  { id: "select", label: "Select", icon: MousePointer2, hint: "Click to select. Drag walls, wall ends or openings. Drag empty space to pan, scroll to zoom." },
  { id: "wall", label: "Wall", icon: BrickWall, hint: "Drag to draw a wall. It snaps to wall ends and straight lines (hold Alt to draw at an angle)." },
  { id: "door", label: "Door", icon: DoorOpen, hint: "Click on a wall to add a door." },
  { id: "window", label: "Window", icon: PanelTop, hint: "Click on a wall to add a window." },
];

function fitView(plan: PlanDoc | null): View {
  if (!plan) return { x: -5, y: -5, w: 10, h: 10 };
  const b = planBounds(plan);
  const pad = Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.05 + 0.5;
  return { x: b.minX - pad, y: b.minY - pad, w: b.maxX - b.minX + 2 * pad, h: b.maxY - b.minY + 2 * pad };
}

export function PlanEditor({ imageUrl }: { imageUrl: string | null }) {
  const { plan, tool, selected, setTool, select, checkpoint, mutate, change, undo, redo, deleteSelected, past, future } = useEditor();
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<{ from: Pt; to: Pt } | null>(null);
  const [showImage, setShowImage] = useState(true);

  const [view, setView] = useState<View>(() => fitView(plan));
  const [panning, setPanning] = useState(false);

  const defaultThickness = useMemo(() => {
    const t = (plan?.walls ?? []).map((w) => w.thickness).sort((a, b) => a - b);
    return t.length ? t[Math.floor(t.length / 2)] : 0.2;
  }, [plan?.walls]);

  const toPlan = useCallback((e: { clientX: number; clientY: number }): Pt => {
    const svg = svgRef.current!;
    const ctm = svg.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm);
    return { x: p.x, y: p.y };
  }, []);

  const snapR = view.w / 60;

  // ------------------------------------------------------------------ keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deleteSelected();
      } else if (e.key === "Escape") {
        select(null);
        setPreview(null);
        drag.current = null;
      } else if (!mod) {
        const t = ({ v: "select", w: "wall", d: "door", n: "window" } as Record<string, Tool>)[e.key.toLowerCase()];
        if (t) setTool(t);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, deleteSelected, select, setTool]);

  // ------------------------------------------------------------------ zoom
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toPlan(e);
      const f = Math.exp(e.deltaY * 0.0015);
      setView((v) => {
        const w = Math.min(Math.max(v.w * f, 1), 1000);
        const k = w / v.w;
        return { x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k, w, h: v.h * k };
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [toPlan]);

  if (!plan) return null;
  const wallsById = new Map(plan.walls.map((w) => [w.id, w]));

  // ------------------------------------------------------------------ pointer handling
  function onBackgroundDown(e: React.PointerEvent) {
    svgRef.current?.setPointerCapture(e.pointerId);
    const p = toPlan(e);
    if (tool === "wall") {
      const from = snapPoint(p, plan!.walls, snapR);
      drag.current = { kind: "draw", from, to: from };
      setPreview({ from, to: from });
    } else if (tool === "door" || tool === "window") {
      const hit = nearestWall(plan!.walls, p, snapR * 2);
      if (!hit) return;
      const width = Math.min(tool === "door" ? 0.9 : 1.2, wallLength(hit.wall) * 0.9);
      if (width < 0.3) return;
      const id = newId();
      change((pl) => ({ ...pl, openings: [...pl.openings, { id, wall_id: hit.wall.id, t: hit.t, width, kind: tool }] }));
      select({ type: "opening", id });
    } else {
      select(null);
      setPanning(true);
      drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, view };
    }
  }

  function startWallDrag(e: React.PointerEvent, w: Wall) {
    e.stopPropagation(); // the svg's own handler would run this click a second time
    if (tool !== "select") return onBackgroundDown(e);
    svgRef.current?.setPointerCapture(e.pointerId);
    select({ type: "wall", id: w.id });
    checkpoint();
    drag.current = { kind: "wall", wallId: w.id, start: toPlan(e), orig: w };
  }

  function startEndDrag(e: React.PointerEvent, w: Wall, end: 1 | 2) {
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    checkpoint();
    drag.current = { kind: "end", wallId: w.id, end };
  }

  function startOpeningDrag(e: React.PointerEvent, id: string) {
    e.stopPropagation(); // the svg's own handler would run this click a second time
    if (tool !== "select") return onBackgroundDown(e);
    svgRef.current?.setPointerCapture(e.pointerId);
    select({ type: "opening", id });
    checkpoint();
    drag.current = { kind: "opening", openingId: id };
  }

  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const p = toPlan(e);
    if (d.kind === "pan") {
      const rect = svgRef.current!.getBoundingClientRect();
      const k = d.view.w / rect.width;
      setView({ ...d.view, x: d.view.x - (e.clientX - d.sx) * k, y: d.view.y - (e.clientY - d.sy) * k });
    } else if (d.kind === "draw") {
      let to = snapPoint(p, plan!.walls, snapR);
      if (!e.altKey) to = orthoLock(d.from, to);
      d.to = to;
      setPreview({ from: d.from, to });
    } else if (d.kind === "end") {
      const w = wallsById.get(d.wallId);
      if (!w) return;
      const other = d.end === 1 ? { x: w.x2, y: w.y2 } : { x: w.x1, y: w.y1 };
      let q = snapPoint(p, plan!.walls, snapR, w.id);
      if (!e.altKey) q = orthoLock(other, q);
      mutate((pl) => updateWall(pl, w.id, d.end === 1 ? { x1: q.x, y1: q.y } : { x2: q.x, y2: q.y }));
    } else if (d.kind === "wall") {
      const dx = Math.round((p.x - d.start.x) / 0.05) * 0.05;
      const dy = Math.round((p.y - d.start.y) / 0.05) * 0.05;
      const o = d.orig;
      mutate((pl) => updateWall(pl, o.id, { x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy }));
    } else if (d.kind === "opening") {
      const op = plan!.openings.find((o) => o.id === d.openingId);
      const w = op && wallsById.get(op.wall_id);
      if (!op || !w) return;
      const L = wallLength(w);
      const half = op.width / 2 / L;
      const t = Math.min(Math.max(project(w, p).t, half), 1 - half);
      mutate((pl) => updateOpening(pl, op.id, { t }));
    }
  }

  function onUp() {
    const d = drag.current;
    drag.current = null;
    setPanning(false);
    if (d?.kind === "draw") {
      setPreview(null);
      if (Math.hypot(d.to.x - d.from.x, d.to.y - d.from.y) >= 0.2) {
        const id = newId();
        change((pl) => ({ ...pl, walls: [...pl.walls, { id, x1: d.from.x, y1: d.from.y, x2: d.to.x, y2: d.to.y, thickness: defaultThickness }] }));
        select({ type: "wall", id });
      }
    }
  }

  // ------------------------------------------------------------------ render
  const img = plan.image;
  const handleR = view.w / 110;
  const selWall = selected?.type === "wall" ? wallsById.get(selected.id) : undefined;
  const selOpening = selected?.type === "opening" ? plan.openings.find((o) => o.id === selected.id) : undefined;
  const cursor = tool === "select" ? (panning ? "grabbing" : "default") : "crosshair";

  const activeTool = TOOLS.find((t) => t.id === tool) ?? TOOLS[0];
  const iconBtn = "flex size-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:opacity-30";
  const doors = plan.openings.filter((o) => o.kind === "door").length;
  const windows = plan.openings.filter((o) => o.kind === "window").length;

  return (
    <div className="grid h-full gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-elegant">
        <div className="flex flex-wrap items-center gap-1 border-b border-border p-2.5">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTool(t.id)}
              title={t.hint}
              className={cn(
                "flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium transition",
                tool === t.id ? "bg-primary-soft text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
              )}
            >
              <t.icon className="size-4" />
              {t.label}
            </button>
          ))}
          <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
          <button onClick={undo} disabled={!past.length} className={iconBtn} aria-label="Undo" title="Undo (Ctrl+Z)">
            <Undo2 className="size-4" />
          </button>
          <button onClick={redo} disabled={!future.length} className={iconBtn} aria-label="Redo" title="Redo (Ctrl+Y)">
            <Redo2 className="size-4" />
          </button>
          <button onClick={() => setView(fitView(plan))} className="flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground">
            <Maximize className="size-4" />
            Fit
          </button>
          {img && imageUrl && (
            <div className="ml-auto flex items-center gap-2 px-2">
              <span className="hidden text-xs text-muted-foreground sm:inline">Show drawing</span>
              <Switch checked={showImage} onChange={setShowImage} label="Show the original drawing" />
            </div>
          )}
        </div>
        <div className="relative min-h-[450px] flex-1 bg-canvas">
          <div className="pointer-events-none absolute inset-0 dot-paper opacity-60" />
          <svg
            ref={svgRef}
            viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
            preserveAspectRatio="xMidYMid meet"
            className="absolute inset-0 size-full touch-none select-none"
            style={{ cursor }}
            onPointerDown={onBackgroundDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            aria-label="Plan correction canvas"
          >
            {img && imageUrl && showImage && (
              <image
                href={imageUrl}
                x={-img.cx * img.mpp}
                y={-img.cy * img.mpp}
                width={img.width_px * img.mpp}
                height={img.height_px * img.mpp}
                opacity={0.3}
                style={{ pointerEvents: "none", filter: "grayscale(1)" }}
              />
            )}
            {plan.walls.map((w) => {
              const sel = selected?.type === "wall" && selected.id === w.id;
              return (
                <g key={w.id} onPointerDown={(e) => startWallDrag(e, w)} style={{ cursor: tool === "select" ? "move" : undefined }} className="group">
                  <line x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke="transparent" strokeWidth={Math.max(w.thickness, view.w / 60)} />
                  <line
                    x1={w.x1}
                    y1={w.y1}
                    x2={w.x2}
                    y2={w.y2}
                    className={cn("transition-colors", sel ? "stroke-primary" : "stroke-wall group-hover:stroke-primary/70")}
                    strokeOpacity={0.92}
                    strokeWidth={w.thickness}
                    strokeLinecap="square"
                  />
                </g>
              );
            })}
            {plan.openings.map((o) => {
              const w = wallsById.get(o.wall_id);
              if (!w) return null;
              const L = wallLength(w) || 1;
              const a = pointAt(w, Math.max(0, o.t - o.width / 2 / L));
              const b = pointAt(w, Math.min(1, o.t + o.width / 2 / L));
              const sel = selected?.type === "opening" && selected.id === o.id;
              return (
                <line
                  key={o.id}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className={sel ? "stroke-primary" : o.kind === "door" ? "stroke-door" : "stroke-window"}
                  strokeWidth={w.thickness + 0.06}
                  style={{ cursor: tool === "select" ? "ew-resize" : undefined, outline: "none" }}
                  onPointerDown={(e) => startOpeningDrag(e, o.id)}
                />
              );
            })}
            {selWall &&
              tool === "select" &&
              ([1, 2] as const).map((end) => (
                <circle
                  key={end}
                  cx={end === 1 ? selWall.x1 : selWall.x2}
                  cy={end === 1 ? selWall.y1 : selWall.y2}
                  r={handleR}
                  className="fill-card stroke-primary"
                  strokeWidth={handleR / 2.5}
                  style={{ cursor: "crosshair" }}
                  // eslint-disable-next-line react-hooks/refs -- event handler, not render
                  onPointerDown={(e) => startEndDrag(e, selWall, end)}
                />
              ))}
            {preview && (
              <line x1={preview.from.x} y1={preview.from.y} x2={preview.to.x} y2={preview.to.y} className="stroke-primary" strokeOpacity={0.7} strokeWidth={defaultThickness} strokeLinecap="square" />
            )}
          </svg>
          <div className="pointer-events-none absolute bottom-4 left-4 rounded-xl border border-border bg-card/90 px-3 py-1.5 text-[11px] text-muted-foreground shadow-sm backdrop-blur-md">
            {plan.walls.length} walls · {doors} doors · {windows} windows
          </div>
        </div>
        <div className="flex items-center gap-2 border-t border-border bg-card px-4 py-3 text-xs text-muted-foreground">
          <activeTool.icon className="size-4 shrink-0 text-primary" />
          <span>{activeTool.hint}</span>
        </div>
      </section>

      <aside className="space-y-4">
        <section className="panel p-5">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Selected item</h2>
            {(selWall || selOpening) && (
              <span className="rounded-md bg-secondary px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                {selWall ? "wall" : selOpening?.kind}
              </span>
            )}
          </div>
          {selWall ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-canvas p-3 text-xs">
                <div>
                  <p className="text-muted-foreground">Length</p>
                  <p className="mt-1 font-mono">{wallLength(selWall).toFixed(2)} m</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Thickness</p>
                  <p className="mt-1 font-mono">{(selWall.thickness * 1000).toFixed(0)} mm</p>
                </div>
              </div>
              <NumberField
                label="Wall thickness"
                unit="m"
                value={selWall.thickness}
                min={0.05}
                max={1}
                step={0.01}
                onCommit={(v) => change((p) => updateWall(p, selWall.id, { thickness: v }))}
              />
              <Button variant="dangerGhost" size="sm" className="w-full" onClick={deleteSelected}>
                <Trash2 className="size-4" />
                Delete wall
              </Button>
            </div>
          ) : selOpening ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-secondary p-1">
                {(["door", "window"] as const).map((k) => (
                  <button
                    key={k}
                    onClick={() => change((p) => updateOpening(p, selOpening.id, { kind: k }))}
                    className={cn(
                      "rounded-lg px-2 py-2 text-xs font-medium capitalize transition",
                      selOpening.kind === k ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {k}
                  </button>
                ))}
              </div>
              <NumberField
                label="Opening width"
                unit="m"
                value={selOpening.width}
                min={0.3}
                max={5}
                step={0.05}
                onCommit={(v) => {
                  const w = wallsById.get(selOpening.wall_id);
                  change((p) => updateOpening(p, selOpening.id, { width: w ? Math.min(v, wallLength(w)) : v }));
                }}
              />
              <Button variant="dangerGhost" size="sm" className="w-full" onClick={deleteSelected}>
                <Trash2 className="size-4" />
                Delete {selOpening.kind}
              </Button>
            </div>
          ) : (
            <div className="py-8 text-center">
              <MousePointer2 className="mx-auto size-6 text-muted-foreground" />
              <p className="mt-3 text-sm font-medium">Nothing selected</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">Choose a wall, door or window on the canvas to see its properties.</p>
            </div>
          )}
        </section>
        <section className="panel p-5">
          <div className="flex items-center gap-2">
            <Keyboard className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">Keyboard shortcuts</h2>
          </div>
          <dl className="mt-4 space-y-3 text-xs">
            {[
              ["Select tool", "V"],
              ["Wall tool", "W"],
              ["Door tool", "D"],
              ["Window tool", "N"],
              ["Undo / redo", "Ctrl Z / Y"],
              ["Delete item", "Del"],
              ["Deselect", "Esc"],
            ].map(([label, key]) => (
              <div key={label} className="flex items-center justify-between">
                <dt className="text-muted-foreground">{label}</dt>
                <dd>
                  <kbd className="rounded-md border border-border bg-secondary px-2 py-1 font-mono text-[10px]">{key}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <div className="flex gap-2 rounded-xl bg-sage-soft p-3 text-xs leading-5 text-success">
          <Check className="mt-0.5 size-4 shrink-0" />
          Your corrections are checked before the 3D model is rebuilt.
        </div>
      </aside>
    </div>
  );
}

function NumberField({
  label,
  unit,
  value,
  min,
  max,
  step,
  onCommit,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onCommit: (v: number) => void;
}) {
  const [text, setText] = useState(value.toFixed(2));
  const [error, setError] = useState("");
  // Re-sync when a different item is selected or the value changes elsewhere (e.g. undo).
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(value.toFixed(2));
    setError("");
  }
  const commit = () => {
    const v = Number(text);
    if (!Number.isFinite(v) || v < min || v > max) return setError(`Enter a value between ${min} and ${max}`);
    setError("");
    if (Math.abs(v - value) > 1e-9) onCommit(v);
  };
  return (
    <label className="block space-y-2">
      <span className="text-sm font-medium">{label}</span>
      <div className="relative">
        <input
          type="number"
          value={text}
          min={min}
          max={max}
          step={step}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && commit()}
          aria-invalid={!!error}
          className="h-11 w-full rounded-xl border border-input bg-card px-3.5 pr-10 text-sm shadow-sm outline-none transition focus:border-primary focus:ring-3 focus:ring-ring/20 aria-[invalid=true]:border-destructive"
        />
        <span className="pointer-events-none absolute right-3.5 top-3 text-sm text-muted-foreground">{unit}</span>
      </div>
      {error ? <span className="block text-xs text-destructive">{error}</span> : <span className="block text-xs text-muted-foreground">Press Enter to apply</span>}
    </label>
  );
}
