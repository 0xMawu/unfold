"use client";

import * as Tabs from "@radix-ui/react-tabs";
import {
  Archive,
  Armchair,
  ArrowLeft,
  Bath,
  BedDouble,
  BedSingle,
  Check,
  CookingPot,
  Copy,
  DoorClosed,
  House,
  LampDesk,
  LampFloor,
  Leaf,
  Library,
  Palette,
  Redo2,
  Refrigerator,
  RotateCcw,
  RotateCw,
  Save,
  ShowerHead,
  Sofa,
  Sparkles,
  Square,
  Table2,
  Toilet,
  Trash2,
  Tv,
  Undo2,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { DesignScene } from "@/components/design/DesignScene";
import { WorkspaceTopbar } from "@/components/unfold/app-shell";
import { ProtectedPage } from "@/components/unfold/protected-page";
import { Alert, Button, ConfirmDialog, Field, Input, Spinner, Textarea } from "@/components/unfold/ui";
import { buttonVariants } from "@/components/unfold/variants";
import { ModelViewer } from "@/components/viewer/ModelViewer";
import { api, errorMessage, type Project, type PublicConfig } from "@/lib/api";
import {
  CATALOG,
  CATEGORIES,
  DEFAULT_EXTERIOR,
  DEFAULT_FLOOR,
  DEFAULT_WALL,
  DEFAULT_FLAT_ROOF_COLOR,
  DEFAULT_ROOF_COLOR,
  FLOORS,
  ROOF_COLORS,
  ROOF_STYLES,
  WALL_SWATCHES,
  newItemId,
  roomName,
  styleFor,
  withRoomStyle,
  type Design,
  type FloorFinish,
  type FurnitureType,
  type RoofStyle,
} from "@/lib/design";
import { resolveRoof, roofPlan } from "@/components/viewer/Roof";
import { useViewer } from "@/store/viewer";
import { cn } from "@/lib/utils";
import { useDesign } from "@/store/design";

type Tab = "rooms" | "furniture" | "ai";

const BRIEFS = [
  { label: "Modern minimalist", brief: "Modern minimalist: white and warm grey walls, light oak floors, clean-lined furniture" },
  { label: "Warm Scandinavian", brief: "Warm Scandinavian: soft whites, pale wood, cosy textiles and plants" },
  { label: "Contemporary African", brief: "Contemporary African: warm earth tones, terracotta and ochre accents, rich wood" },
  { label: "Family home", brief: "Family home: practical, bright and durable, with a big dining table" },
];

const ICONS: Record<FurnitureType, LucideIcon> = {
  bed_double: BedDouble,
  bed_single: BedSingle,
  nightstand: Archive,
  wardrobe: DoorClosed,
  dresser: Archive,
  desk: LampDesk,
  office_chair: Armchair,
  sofa: Sofa,
  armchair: Armchair,
  coffee_table: Table2,
  tv_unit: Tv,
  bookshelf: Library,
  dining_table: Table2,
  dining_chair: Armchair,
  kitchen_counter: CookingPot,
  kitchen_island: Table2,
  fridge: Refrigerator,
  stove: CookingPot,
  toilet: Toilet,
  bathtub: Bath,
  shower: ShowerHead,
  vanity: Bath,
  rug: Square,
  plant: Leaf,
  floor_lamp: LampFloor,
};

/** Dark swatches need a light tick. */
const isDark = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 140;
};

function Swatches({ value, onPick, label, colors = WALL_SWATCHES }: { value: string; onPick: (c: string) => void; label: string; colors?: string[] }) {
  const current = value.toLowerCase();
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
      {colors.map((c) => (
        <button
          key={c}
          role="radio"
          aria-checked={current === c}
          onClick={() => onPick(c)}
          title={c}
          aria-label={`Colour ${c}`}
          className={cn(
            "flex size-8 items-center justify-center rounded-full border border-border transition hover:scale-110",
            current === c && "ring-2 ring-primary ring-offset-2 ring-offset-card",
          )}
          style={{ backgroundColor: c }}
        >
          {current === c && <Check className={cn("size-3.5", isDark(c) ? "text-white" : "text-foreground")} />}
        </button>
      ))}
      <label
        className={cn(
          "relative flex size-8 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-dashed border-input text-muted-foreground transition hover:scale-110",
          !colors.includes(current) && "ring-2 ring-primary ring-offset-2 ring-offset-card",
        )}
        title="Any colour"
        style={!colors.includes(current) ? { backgroundColor: current } : undefined}
      >
        {colors.includes(current) && <span className="text-lg leading-none">+</span>}
        <input type="color" value={current} onChange={(e) => onPick(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label="Pick any colour" />
      </label>
    </div>
  );
}

function FloorPicker({ value, onPick }: { value: FloorFinish; onPick: (f: FloorFinish) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {(Object.keys(FLOORS) as FloorFinish[]).map((f) => (
        <button
          key={f}
          onClick={() => onPick(f)}
          aria-pressed={value === f}
          className={cn(
            "flex items-center gap-2 rounded-xl border p-2 text-left transition",
            value === f ? "border-primary bg-primary-soft/40" : "border-border hover:border-primary/40",
          )}
        >
          <span
            className="h-9 w-10 shrink-0 rounded-lg border border-border/50"
            style={{ background: `linear-gradient(135deg, ${FLOORS[f].color} 55%, ${FLOORS[f].accent})` }}
          />
          <span className="text-[11px] font-medium leading-4">{FLOORS[f].label}</span>
        </button>
      ))}
    </div>
  );
}

function DesignView() {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<Tab>("rooms");
  const [brief, setBrief] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<{ rooms: number; pieces: number } | null>(null);
  const [confirmAi, setConfirmAi] = useState(false);
  const [ghost, setGhost] = useState<{ type: FurnitureType; x: number; z: number } | null>(null);

  const { design, selected, placing, dragging, load, select, setPlacing, change, undo, redo, past, future } = useDesign();
  const dirty = useDesign((s) => s.design !== s.saved);
  const stats = project?.stats ?? null;
  const showRoof = useViewer((s) => s.showRoof);
  const setShowRoof = useViewer((s) => s.setShowRoof);

  useEffect(() => {
    let alive = true;
    Promise.all([api<Project>(`/api/projects/${id}`), api<Design>(`/api/projects/${id}/design`), api<PublicConfig>("/api/config")])
      .then(([p, d, c]) => {
        if (!alive) return;
        setProject(p);
        setConfig(c);
        load(d);
        setBrief(d.style_prompt ?? "");
      })
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [id, load]);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const selectedItem = selected?.type === "item" ? design.furniture.find((f) => f.id === selected.id) : undefined;
  const selectedRoom = selected?.type === "room" && stats ? stats.rooms.find((r) => r.index === selected.index) : undefined;

  const removeSelected = useCallback(() => {
    const s = useDesign.getState().selected;
    if (s?.type !== "item") return;
    useDesign.getState().change((d) => ({ ...d, furniture: d.furniture.filter((f) => f.id !== s.id) }));
    useDesign.getState().select(null);
  }, []);
  const rotateSelected = useCallback((deg: number) => {
    const s = useDesign.getState().selected;
    if (s?.type !== "item") return;
    useDesign.getState().change((d) => ({
      ...d,
      furniture: d.furniture.map((f) => (f.id === s.id ? { ...f, rotation: (((f.rotation + deg) % 360) + 360) % 360 } : f)),
    }));
  }, []);
  const cancelPlacing = useCallback(() => {
    setPlacing(null);
    setGhost(null);
  }, [setPlacing]);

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
      } else if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        document.getElementById("save-design")?.click();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        removeSelected();
      } else if (e.key.toLowerCase() === "r" && !mod) {
        rotateSelected(e.shiftKey ? -15 : 90);
      } else if (e.key === "Escape") {
        cancelPlacing();
        select(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, removeSelected, rotateSelected, cancelPlacing, select]);

  const handlers = useMemo(
    () => ({
      ownFurniture: true,
      orbitEnabled: !dragging,
      onFloorDown: (room: number | null, p: { x: number; z: number }) => {
        const st = useDesign.getState();
        if (st.placing) {
          if (room === null) return; // clicked a wall: wait for a click on the floor
          const type = st.placing;
          const nid = newItemId();
          st.change((d) => ({
            ...d,
            furniture: [...d.furniture, { id: nid, type, x: Math.round(p.x / 0.05) * 0.05, z: Math.round(p.z / 0.05) * 0.05, rotation: 0 }],
          }));
          st.setPlacing(null);
          st.select({ type: "item", id: nid });
          setGhost(null);
          setTab("furniture");
          toast.success(`${CATALOG[type].label} placed`, { description: "Drag it to move, press R to rotate." });
        } else if (room !== null && room >= 0) {
          st.select({ type: "room", index: room });
          setTab("rooms");
        } else st.select(null);
      },
      onFloorMove: (p: { x: number; z: number }) => {
        const t = useDesign.getState().placing;
        if (t) setGhost({ type: t, x: p.x, z: p.z });
      },
      children: stats ? <DesignScene stats={stats} ghost={ghost} /> : null,
    }),
    [dragging, ghost, stats],
  );

  async function save() {
    setSaving(true);
    try {
      const saved = await api<Design>(`/api/projects/${id}/design`, { method: "PUT", json: design });
      useDesign.getState().load(saved);
      toast.success("Interior design saved", { description: "It now shows in the walkthrough and on share links." });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  function askAI() {
    if (brief.trim().length < 3) return toast.error("Describe the style you'd like first.");
    if (design.furniture.length || design.rooms.length) setConfirmAi(true);
    else designWithAI();
  }

  async function designWithAI() {
    setAiBusy(true);
    setAiResult(null);
    try {
      const d = await api<Design>(`/api/projects/${id}/design/ai`, { method: "POST", json: { brief: brief.trim() } });
      change(() => d);
      select(null);
      setAiResult({ rooms: d.rooms.length, pieces: d.furniture.length });
      toast.success("Your AI design is ready", { description: `${d.rooms.length} rooms designed and ${d.furniture.length} pieces placed. Save to keep it.` });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setAiBusy(false);
    }
  }

  if (error && !project)
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <Alert>{error}</Alert>
      </main>
    );
  if (!project) return <Spinner label="Loading the model…" />;
  if (project.status !== "ready" || !stats || !project.model_url)
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <Alert tone="warn">The 3D model isn&apos;t ready yet. Go back and wait for it to finish generating.</Alert>
        <Link href={`/projects/${id}`} className={buttonVariants({ variant: "secondary", className: "mt-4" })}>
          <ArrowLeft className="size-4" />
          Back to the project
        </Link>
      </main>
    );
  const oldModel = !stats.rooms.some((r) => r.polygon);
  const aiAvailable = !!config?.ai_available;
  const roomWall = (r: (typeof stats.rooms)[number]) => styleFor(design, r)?.wall_color || design.default_wall_color || DEFAULT_WALL;

  return (
    <>
      <title>{`Design the interior · ${project.name} · Unfold`}</title>
      <WorkspaceTopbar title="Design the interior" subtitle={`${project.name} · Click a room to style it, place furniture, or let AI design it`}>
        <Link href={`/projects/${id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <ArrowLeft className="size-4" />
          Back to model
        </Link>
        <div className="flex rounded-xl border border-border bg-card p-0.5">
          <Button variant="ghost" size="iconSm" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!past.length} onClick={undo}>
            <Undo2 className="size-4" />
          </Button>
          <Button variant="ghost" size="iconSm" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!future.length} onClick={redo}>
            <Redo2 className="size-4" />
          </Button>
        </div>
        <Button id="save-design" size="sm" onClick={save} loading={saving} disabled={!dirty}>
          {!saving && (dirty ? <Save className="size-4" /> : <Check className="size-4" />)}
          {dirty ? "Save design" : "Saved"}
        </Button>
      </WorkspaceTopbar>
      <main className="mx-auto grid max-w-[1600px] items-start gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:p-6">
        <section className="min-w-0 lg:sticky lg:top-[88px]">
          {oldModel && (
            <Alert tone="warn" className="mb-3">
              This model was generated before room design existed. Go back and click <b>Rebuild 3D</b> once so each room can be styled separately.
            </Alert>
          )}
          <ModelViewer
            url={project.model_url}
            stats={stats}
            design={design}
            handlers={handlers}
            name={project.name}
            defaultRoof={false}
            className={cn("h-[68vh] min-h-[420px]", placing && "cursor-copy")}
            overlay={
              placing && (
                <div className="absolute left-1/2 top-20 z-10 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-full bg-foreground px-4 py-2.5 text-xs font-medium text-background shadow-float">
                  <span className="size-2 shrink-0 animate-pulse rounded-full bg-primary" />
                  <span className="truncate">Placing {CATALOG[placing].label}: click the floor · Esc to cancel</span>
                  <button onClick={cancelPlacing} className="text-background/70 underline underline-offset-2 hover:text-background">
                    Cancel
                  </button>
                </div>
              )
            }
          />
          <div className="mt-3 flex items-center justify-between px-1 text-xs text-muted-foreground">
            <span>
              {design.furniture.length} furniture {design.furniture.length === 1 ? "piece" : "pieces"} · {design.rooms.length} styled{" "}
              {design.rooms.length === 1 ? "room" : "rooms"}
            </span>
            <span className="hidden sm:block">R rotates · Delete removes · Ctrl+Z undoes · Ctrl+S saves</span>
          </div>
        </section>

        <Tabs.Root value={tab} onValueChange={(v) => setTab(v as Tab)} className="panel overflow-hidden">
          <Tabs.List className="grid grid-cols-3 border-b border-border bg-secondary/50 p-1.5" aria-label="Interior design tools">
            {(
              [
                ["rooms", "Rooms", Palette],
                ["furniture", "Furniture", Sofa],
                ["ai", "AI designer", WandSparkles],
              ] as const
            ).map(([value, label, Icon]) => (
              <Tabs.Trigger
                key={value}
                value={value}
                className="flex h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-medium text-muted-foreground transition data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm"
              >
                <Icon className="size-3.5" />
                {label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <div className="lg:max-h-[calc(100vh-190px)] lg:overflow-y-auto">
            <Tabs.Content value="rooms" className="p-5 outline-none">
              {selectedRoom ? (
                <section>
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Selected room</h2>
                    <span className="text-xs text-muted-foreground">{selectedRoom.area_m2.toFixed(1)} m²</span>
                  </div>
                  <Field label="Room name">
                    <Input
                      key={selectedRoom.index}
                      defaultValue={styleFor(design, selectedRoom)?.name ?? ""}
                      placeholder={roomName(design, selectedRoom)}
                      maxLength={40}
                      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                      onBlur={(e) => {
                        const name = e.target.value.trim() || null;
                        if (name !== (styleFor(design, selectedRoom)?.name ?? null)) change((d) => withRoomStyle(d, selectedRoom, { name }));
                      }}
                    />
                  </Field>
                  <div className="mt-5">
                    <p className="text-sm font-medium">Wall colour</p>
                    <div className="mt-3">
                      <Swatches label="Wall colour" value={roomWall(selectedRoom)} onPick={(c) => change((d) => withRoomStyle(d, selectedRoom, { wall_color: c }))} />
                    </div>
                  </div>
                  <div className="mt-6">
                    <p className="text-sm font-medium">Floor finish</p>
                    <div className="mt-3">
                      <FloorPicker
                        value={styleFor(design, selectedRoom)?.floor || design.default_floor || DEFAULT_FLOOR}
                        onPick={(f) => change((d) => withRoomStyle(d, selectedRoom, { floor: f }))}
                      />
                    </div>
                  </div>
                </section>
              ) : (
                <div className="rounded-xl border border-dashed border-input bg-canvas/60 p-5 text-center">
                  <House className="mx-auto size-6 text-muted-foreground" />
                  <p className="mt-2 text-sm font-medium">Choose a room</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">Click a room&apos;s floor in the 3D view, or pick one from the list below.</p>
                </div>
              )}
              <section className="mt-7 border-t border-border pt-5">
                <h2 className="mb-3 text-sm font-semibold">Rooms</h2>
                <div className="space-y-1">
                  {stats.rooms.map((r) => (
                    <button
                      key={r.index}
                      onClick={() => select({ type: "room", index: r.index })}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition",
                        selectedRoom?.index === r.index ? "bg-primary-soft/60" : "hover:bg-secondary",
                      )}
                    >
                      <span className="size-3 rounded-full border border-foreground/10" style={{ backgroundColor: roomWall(r) }} />
                      <span className="flex-1 truncate text-xs font-medium">{roomName(design, r)}</span>
                      <span className="text-[11px] text-muted-foreground">{r.area_m2.toFixed(1)} m²</span>
                    </button>
                  ))}
                </div>
              </section>
              <section className="mt-5 space-y-5 rounded-xl border border-border bg-canvas p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold">Whole house</h2>
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Defaults</span>
                </div>
                <div>
                  <p className="mb-2.5 text-xs font-medium text-muted-foreground">Outside walls</p>
                  <Swatches label="Outside wall colour" value={design.exterior_color || DEFAULT_EXTERIOR} onPick={(c) => change((d) => ({ ...d, exterior_color: c }))} />
                </div>
                <div>
                  <p className="mb-2.5 text-xs font-medium text-muted-foreground">Default inside walls</p>
                  <Swatches label="Default inside wall colour" value={design.default_wall_color || DEFAULT_WALL} onPick={(c) => change((d) => ({ ...d, default_wall_color: c }))} />
                </div>
                <div>
                  <p className="mb-2.5 text-xs font-medium text-muted-foreground">Default floor</p>
                  <FloorPicker value={design.default_floor || DEFAULT_FLOOR} onPick={(f) => change((d) => ({ ...d, default_floor: f }))} />
                </div>
              </section>
              <section className="mt-5 space-y-4 rounded-xl border border-border bg-canvas p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold">Roof</h2>
                  <button
                    onClick={() => setShowRoof(!showRoof)}
                    className="text-[11px] font-medium text-primary underline-offset-2 hover:underline"
                  >
                    {showRoof ? "Hide roof" : "Show roof"}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(["auto", "hip", "gable", "hidden", "flat"] as RoofStyle[]).map((r) => {
                    const active = (design.roof_style ?? "auto") === r;
                    const detected = roofPlan(stats).recommended;
                    return (
                      <button
                        key={r}
                        onClick={() => {
                          change((d) => ({ ...d, roof_style: r }));
                          setShowRoof(true);
                        }}
                        aria-pressed={active}
                        className={cn(
                          "rounded-xl border p-2.5 text-left transition",
                          r === "auto" && "col-span-2",
                          active ? "border-primary bg-primary-soft/40" : "border-border bg-card hover:border-primary/40",
                        )}
                      >
                        <span className="block text-xs font-semibold">{r === "auto" ? "Detected" : ROOF_STYLES[r].label}</span>
                        <span className="mt-0.5 block text-[10px] leading-4 text-muted-foreground">
                          {r === "auto" ? `${ROOF_STYLES[detected].label}, chosen from the outline` : ROOF_STYLES[r].hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div>
                  <p className="mb-2.5 text-xs font-medium text-muted-foreground">Roof colour</p>
                  <Swatches
                    label="Roof colour"
                    colors={ROOF_COLORS}
                    value={design.roof_color || (resolveRoof(stats, design) === "flat" ? DEFAULT_FLAT_ROOF_COLOR : DEFAULT_ROOF_COLOR)}
                    onPick={(c) => {
                      change((d) => ({ ...d, roof_color: c }));
                      setShowRoof(true);
                    }}
                  />
                </div>
              </section>
            </Tabs.Content>

            <Tabs.Content value="furniture" className="p-5 outline-none">
              {selectedItem ? (
                <section className="mb-5 rounded-xl border border-primary/20 bg-primary-soft/40 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">Selected item</p>
                      <h2 className="mt-1 text-sm font-semibold">{CATALOG[selectedItem.type].label}</h2>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">Drag it in the 3D view to move it.</p>
                    </div>
                    {(() => {
                      const Icon = ICONS[selectedItem.type];
                      return <Icon className="size-5 text-primary" />;
                    })()}
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <Button variant="secondary" size="iconSm" onClick={() => rotateSelected(-90)} aria-label="Rotate left 90°" title="Rotate left 90°">
                      <RotateCcw className="size-3.5" />
                    </Button>
                    <span className="w-12 text-center font-mono text-[10px] text-muted-foreground">{Math.round(selectedItem.rotation)}°</span>
                    <Button variant="secondary" size="iconSm" onClick={() => rotateSelected(90)} aria-label="Rotate right 90°" title="Rotate right 90° (R)">
                      <RotateCw className="size-3.5" />
                    </Button>
                    <Button variant="secondary" size="sm" className="h-8 px-2 text-[11px]" onClick={() => rotateSelected(15)} title="Rotate 15°">
                      +15°
                    </Button>
                    <label
                      className="relative ml-auto flex size-8 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-border"
                      title="Furniture colour"
                      style={{ backgroundColor: selectedItem.color || CATALOG[selectedItem.type].color }}
                    >
                      <Palette className={cn("size-3.5", isDark(selectedItem.color || CATALOG[selectedItem.type].color) ? "text-white" : "text-foreground")} />
                      <input
                        type="color"
                        value={selectedItem.color || CATALOG[selectedItem.type].color}
                        onChange={(e) => {
                          const c = e.target.value;
                          change((d) => ({ ...d, furniture: d.furniture.map((f) => (f.id === selectedItem.id ? { ...f, color: c } : f)) }));
                        }}
                        className="absolute inset-0 size-full cursor-pointer opacity-0"
                        aria-label="Furniture colour"
                      />
                    </label>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        const nid = newItemId();
                        change((d) => ({ ...d, furniture: [...d.furniture, { ...selectedItem, id: nid, x: selectedItem.x + 0.3, z: selectedItem.z + 0.3 }] }));
                        select({ type: "item", id: nid });
                      }}
                    >
                      <Copy className="size-3.5" />
                      Duplicate
                    </Button>
                    <Button variant="dangerGhost" size="sm" onClick={removeSelected}>
                      <Trash2 className="size-3.5" />
                      Delete
                    </Button>
                  </div>
                </section>
              ) : (
                <p className="mb-5 rounded-xl bg-secondary px-3.5 py-3 text-xs leading-5 text-muted-foreground">
                  Pick a piece below, then click the floor in the 3D view to place it. Click a placed piece to select it.
                </p>
              )}
              {CATEGORIES.map((cat) => (
                <section key={cat} className="mb-5">
                  <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">{cat}</h2>
                  <div className="grid grid-cols-2 gap-2">
                    {(Object.keys(CATALOG) as FurnitureType[])
                      .filter((t) => CATALOG[t].category === cat)
                      .map((t) => {
                        const Icon = ICONS[t];
                        return (
                          <button
                            key={t}
                            onClick={() => (placing === t ? cancelPlacing() : setPlacing(t))}
                            aria-pressed={placing === t}
                            className={cn(
                              "rounded-xl border bg-card p-3 text-left transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-sm",
                              placing === t && "border-primary bg-primary-soft/40",
                            )}
                          >
                            <span className="mb-3 flex size-9 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                              <Icon className="size-5" />
                            </span>
                            <p className="text-xs font-semibold">{CATALOG[t].label}</p>
                            <p className="mt-1 text-[10px] text-muted-foreground">
                              {CATALOG[t].w} × {CATALOG[t].d} m
                            </p>
                          </button>
                        );
                      })}
                  </div>
                </section>
              ))}
            </Tabs.Content>

            <Tabs.Content value="ai" className="p-5 outline-none">
              <div className="mb-6 flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
                <WandSparkles className="size-6" />
              </div>
              <h2 className="text-xl font-semibold tracking-tight">Describe the feeling.</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                The AI designer names each room, chooses wall colours and floors, and arranges furniture around your architecture.
              </p>
              {!aiAvailable ? (
                <Alert tone="info" className="mt-6">
                  The AI designer isn&apos;t switched on for this server. Add an Anthropic API key to the backend to use it.
                </Alert>
              ) : (
                <>
                  <div className="mt-6">
                    <Field label="Your design brief">
                      <Textarea
                        value={brief}
                        onChange={(e) => setBrief(e.target.value)}
                        maxLength={600}
                        rows={5}
                        placeholder="e.g. A light-filled family home, sage green bedrooms, marble kitchen…"
                      />
                    </Field>
                  </div>
                  <div className="mt-5">
                    <p className="text-xs font-medium text-muted-foreground">Start with a direction</p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {BRIEFS.map((b) => (
                        <button
                          key={b.label}
                          onClick={() => setBrief(b.brief)}
                          className={cn(
                            "rounded-full border px-3 py-2 text-[11px] font-medium transition",
                            brief === b.brief ? "border-primary bg-primary-soft text-primary" : "border-border bg-card text-muted-foreground hover:border-primary/40",
                          )}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Button size="lg" className="mt-6 w-full" loading={aiBusy} disabled={!brief.trim() || oldModel} onClick={askAI}>
                    {aiBusy ? "Designing… up to a minute" : "Design with AI"}
                    {!aiBusy && <Sparkles className="size-4" />}
                  </Button>
                  {aiBusy && (
                    <div className="mt-4 rounded-xl bg-secondary p-4">
                      <p className="text-xs font-medium">Composing your rooms…</p>
                      <p className="mt-2 text-[11px] leading-5 text-muted-foreground">Balancing circulation, materials, colour and furniture scale.</p>
                    </div>
                  )}
                  {aiResult && !aiBusy && (
                    <div className="mt-4 rounded-xl border border-success/20 bg-success-soft p-4">
                      <div className="flex gap-3">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-card text-success">
                          <Check className="size-4" />
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-success">Your design is ready</p>
                          <p className="mt-1 text-xs leading-5 text-success/80">
                            AI designed {aiResult.rooms} rooms and placed {aiResult.pieces} pieces. Refine anything, then save.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                  <p className="mt-5 text-center text-[10px] leading-4 text-muted-foreground">
                    AI suggestions are a starting point. Nothing is saved until you press Save, and Undo brings back your previous design.
                  </p>
                </>
              )}
            </Tabs.Content>
          </div>
        </Tabs.Root>
      </main>
      <ConfirmDialog
        open={confirmAi}
        onOpenChange={setConfirmAi}
        title="Replace the current design?"
        description="The AI design replaces your current colours and furniture. You can undo it, and nothing is saved until you press Save."
        confirmLabel="Design with AI"
        onConfirm={designWithAI}
      />
    </>
  );
}

export default function DesignPage() {
  return (
    <ProtectedPage workspace>
      <DesignView />
    </ProtectedPage>
  );
}
