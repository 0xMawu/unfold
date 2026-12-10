"use client";

import {
  ArrowLeft,
  Box,
  Check,
  Copy,
  ExternalLink,
  FileWarning,
  Link2,
  Maximize2,
  PencilRuler,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  WandSparkles,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ProtectedPage } from "@/components/unfold/protected-page";
import { Alert, Button, ConfirmDialog, Field, Input, ProgressBar, Skeleton, StatusBadge } from "@/components/unfold/ui";
import { buttonVariants } from "@/components/unfold/variants";
import { ModelViewer } from "@/components/viewer/ModelViewer";
import { api, errorMessage, type Project, type PublicConfig } from "@/lib/api";
import type { Design } from "@/lib/design";
import { detectionLabel, friendlyDate } from "@/lib/format";
import { fieldErrors, generationSchema } from "@/lib/validation";

const SCALE_LABEL: Record<string, string> = {
  reference_width: "From your width",
  dxf_units: "From the CAD file",
  ai_dimensions: "Read by AI",
  wall_thickness: "From wall thickness",
  default_width: "Estimated",
  manual: "Set by hand",
};

const STEPS = ["Reading drawing", "Detecting walls, doors and windows", "Building 3D model", "Saving"];

function GenerationState({ project }: { project: Project }) {
  const p = project.progress;
  const active = project.status === "queued" ? -1 : p < 25 ? 0 : p < 65 ? 1 : p < 90 ? 2 : 3;
  return (
    <section className="panel flex min-h-[500px] flex-col items-center justify-center p-6 text-center sm:p-10">
      <div className="relative mb-8 flex size-20 items-center justify-center rounded-3xl bg-primary-soft text-primary">
        <Box className="size-8" />
        <span className="absolute inset-0 animate-ping rounded-3xl border border-primary/20" />
      </div>
      <h2 className="text-2xl font-semibold tracking-tight">{project.status === "queued" ? "Your plan is in the queue" : "Your plan is unfolding"}</h2>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        We&apos;re translating the drawing into a spatial model. It usually takes under a minute, and you can leave this page.
      </p>
      <div className="mt-8 w-full max-w-xl">
        <div className="mb-3 flex justify-between text-xs font-medium">
          <span>{project.stage || STEPS[Math.max(active, 0)]}</span>
          <span className="text-primary">{p}%</span>
        </div>
        <ProgressBar value={Math.max(p, 4)} className="h-2" />
        <div className="mt-7 space-y-3 text-left">
          {STEPS.map((step, index) => (
            <div
              key={step}
              className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${index === active ? "bg-primary-soft/60 text-foreground" : index < active ? "text-muted-foreground" : "text-muted-foreground/55"}`}
            >
              <span
                className={`flex size-5 items-center justify-center rounded-full border text-[10px] ${index < active ? "border-success bg-success-soft text-success" : index === active ? "border-primary text-primary" : "border-border"}`}
              >
                {index < active ? <Check className="size-3" /> : index + 1}
              </span>
              {step}
              {index === active && <span className="ml-auto text-xs text-primary">In progress</span>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function FailedState({ project, aiAvailable, onRun }: { project: Project; aiAvailable: boolean; onRun: (mode: "detect" | "detect_ai") => void }) {
  return (
    <section className="panel flex min-h-[500px] items-center justify-center p-6 sm:p-10">
      <div className="max-w-xl">
        <span className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <FileWarning className="size-6" />
        </span>
        <h2 className="text-2xl font-semibold tracking-tight">We couldn&apos;t read this drawing clearly</h2>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">{project.error ?? "Generation failed."} Your original file is safe; nothing has been changed.</p>
        <div className="mt-6 rounded-xl border border-border bg-canvas p-5">
          <p className="text-sm font-semibold">A few things that usually help</p>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            <li>• Export at a higher resolution, ideally 300 dpi.</li>
            <li>• Include the full floor outline, and enter the building&apos;s width.</li>
            <li>• Remove title blocks, notes and neighbouring floors.</li>
            {project.has_plan && <li>• Or open the plan editor and fix the walls by hand.</li>}
          </ul>
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          {aiAvailable && (
            <Button onClick={() => onRun("detect_ai")}>
              <WandSparkles className="size-4" />
              Try again with AI
            </Button>
          )}
          <Button variant={aiAvailable ? "secondary" : "primary"} onClick={() => onRun("detect")}>
            <RefreshCw className="size-4" />
            Try detection again
          </Button>
          {project.has_plan && (
            <Link href={`/projects/${project.id}/correct`} className={buttonVariants({ variant: "secondary" })}>
              <PencilRuler className="size-4" />
              Correct the plan
            </Link>
          )}
          <Link href="/projects#new" className={buttonVariants({ variant: "ghost" })}>
            <ArrowLeft className="size-4" />
            Upload another plan
          </Link>
        </div>
      </div>
    </section>
  );
}

function SharePanel({ project, onChange }: { project: Project; onChange: (p: Project) => void }) {
  const [busy, setBusy] = useState(false);
  const url = project.share_token && typeof window !== "undefined" ? `${window.location.origin}/share/${project.share_token}` : "";

  const call = async (method: "POST" | "DELETE", message: string) => {
    setBusy(true);
    try {
      onChange(await api<Project>(`/api/projects/${project.id}/share`, { method }));
      toast.success(message);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    await navigator.clipboard.writeText(url);
    toast.success("Walkthrough link copied", { description: "Anyone with the link can view, but not edit." });
  };

  return (
    <section className="panel p-5">
      <div className="flex items-center gap-2">
        <Share2 className="size-4 text-primary" />
        <h2 className="text-sm font-semibold">Share with your client</h2>
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">A read-only walkthrough. No Unfold account needed.</p>
      {url ? (
        <>
          <div className="mt-4 flex gap-2">
            <Input readOnly value={url} className="h-9 min-w-0 font-mono text-[10px]" onFocus={(e) => e.target.select()} aria-label="Walkthrough link" />
            <Button size="iconSm" variant="secondary" onClick={copy} aria-label="Copy walkthrough link" className="size-9">
              <Copy className="size-3.5" />
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-3">
              <button disabled={busy} onClick={() => call("DELETE", "Sharing stopped")} className="text-xs font-medium text-destructive hover:underline disabled:opacity-50">
                Stop sharing
              </button>
              <button
                disabled={busy}
                onClick={() => call("POST", "New link created. The old one no longer works.")}
                className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline disabled:opacity-50"
              >
                New link
              </button>
            </div>
            <a href={url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              Open link
              <ExternalLink className="size-3" />
            </a>
          </div>
        </>
      ) : (
        <div className="mt-4 rounded-xl bg-secondary p-4 text-center">
          <Link2 className="mx-auto size-5 text-muted-foreground" />
          <p className="mt-2 text-xs text-muted-foreground">This project isn&apos;t shared yet.</p>
          <Button size="sm" variant="secondary" className="mt-3" loading={busy} disabled={project.status !== "ready"} onClick={() => call("POST", "Walkthrough link is active")}>
            Create share link
          </Button>
        </div>
      )}
    </section>
  );
}

function RegeneratePanel({
  project,
  aiAvailable,
  onRun,
}: {
  project: Project;
  aiAvailable: boolean;
  onRun: (mode: "rebuild" | "detect" | "detect_ai", values: { wallHeight: string; width: string }) => void;
}) {
  const [height, setHeight] = useState(String(project.wall_height_m));
  const [width, setWidth] = useState(project.reference_width_m ? String(project.reference_width_m) : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const busy = project.status === "queued" || project.status === "processing";

  const run = (mode: "rebuild" | "detect" | "detect_ai") => {
    const parsed = generationSchema.safeParse({ wallHeight: height, referenceWidth: width });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    onRun(mode, { wallHeight: height, width });
  };

  return (
    <section className="panel p-5">
      <h2 className="text-sm font-semibold">Adjust and regenerate</h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">Fine-tune the model without going back to the drawing.</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label="Wall height (m)" error={errors.wallHeight}>
          <Input inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} className="h-10" aria-invalid={!!errors.wallHeight} />
        </Field>
        <Field label="Width (m)" error={errors.referenceWidth}>
          <Input inputMode="decimal" placeholder="auto" value={width} onChange={(e) => setWidth(e.target.value)} className="h-10" aria-invalid={!!errors.referenceWidth} />
        </Field>
      </div>
      <div className="mt-4 grid gap-2">
        {project.has_plan && (
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => run("rebuild")} title="Keep the current plan and apply the new wall height">
            <RefreshCw className="size-3.5" />
            Rebuild 3D
          </Button>
        )}
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => run("detect")} title="Read the drawing again">
          <RotateCcw className="size-3.5" />
          Re-detect
        </Button>
        {aiAvailable && (
          <Button variant="soft" size="sm" disabled={busy} onClick={() => run("detect_ai")} title="Read the drawing with AI">
            <WandSparkles className="size-3.5" />
            Re-detect with AI
          </Button>
        )}
      </div>
    </section>
  );
}

function ProjectView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState("");
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [design, setDesign] = useState<Design | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pending, setPending] = useState<{ mode: "detect" | "detect_ai"; wallHeight: string; width: string } | null>(null);

  useEffect(() => {
    api<PublicConfig>("/api/config").then(setConfig).catch(() => undefined);
    api<Design>(`/api/projects/${id}/design`).then(setDesign).catch(() => undefined);
  }, [id]);

  const load = useCallback(async () => {
    try {
      setProject(await api<Project>(`/api/projects/${id}`));
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch; state is set after the request resolves
    load();
  }, [load]);

  const working = project?.status === "queued" || project?.status === "processing";
  useEffect(() => {
    if (!working) return;
    const t = setInterval(load, 1200);
    return () => clearInterval(t);
  }, [working, load]);

  // Tell the user when a running job finishes.
  const lastStatus = useRef<string | undefined>(undefined);
  useEffect(() => {
    const was = lastStatus.current;
    lastStatus.current = project?.status;
    if (was !== "queued" && was !== "processing") return;
    if (project?.status === "ready") toast.success("Your 3D model is ready");
    else if (project?.status === "failed") toast.error("We couldn't build the model", { description: project.error ?? undefined });
  }, [project?.status, project?.error]);

  async function regenerate(mode: "rebuild" | "detect" | "detect_ai", v: { wallHeight: string; width: string }) {
    try {
      const p = await api<Project>(`/api/projects/${id}/regenerate`, {
        method: "POST",
        json: {
          mode,
          wall_height_m: v.wallHeight ? Number(v.wallHeight) : null,
          reference_width_m: v.width ? Number(v.width) : null,
          clear_reference_width: !v.width,
        },
      });
      setProject(p);
      toast.success(mode === "rebuild" ? "Rebuilding the 3D model" : mode === "detect_ai" ? "AI is reading your drawing" : "Reading your drawing again");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const requestRun = (mode: "rebuild" | "detect" | "detect_ai", v: { wallHeight: string; width: string }) => {
    const edited = project?.stats?.detection?.endsWith("+edited");
    if (mode !== "rebuild" && edited) setPending({ mode, ...v });
    else regenerate(mode, v);
  };

  async function remove() {
    try {
      await api(`/api/projects/${id}`, { method: "DELETE" });
      toast.success("Project deleted");
      router.replace("/projects");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  if (error && !project)
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <Alert>{error}</Alert>
        <Link href="/projects" className={buttonVariants({ variant: "secondary", className: "mt-4" })}>
          <ArrowLeft className="size-4" />
          All projects
        </Link>
      </main>
    );
  if (!project)
    return (
      <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
        <Skeleton className="mb-6 h-10 w-72" />
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <Skeleton className="h-[68vh]" />
          <div className="space-y-4">
            <Skeleton className="h-48" />
            <Skeleton className="h-48" />
          </div>
        </div>
      </main>
    );

  const s = project.stats;
  const aiAvailable = !!config?.ai_available;
  return (
    <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <title>{`${project.name} · Unfold`}</title>
      <Link href="/projects" className="mb-5 inline-flex items-center gap-2 text-xs font-medium text-muted-foreground transition hover:text-foreground">
        <ArrowLeft className="size-3.5" />
        All projects
      </Link>
      <div className="mb-6 flex flex-col justify-between gap-5 xl:flex-row xl:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="truncate text-3xl font-semibold tracking-[-0.04em]">{project.name}</h1>
            <StatusBadge status={project.status} progress={project.status === "processing" ? project.progress : undefined} />
          </div>
          <p className="mt-2 truncate text-sm text-muted-foreground">
            {project.original_filename} · Updated {friendlyDate(project.updated_at).replace(/^([A-Z])/, (c) => c.toLowerCase())}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {project.status === "ready" && (
            <Link href={`/projects/${project.id}/design`} className={buttonVariants()}>
              <Sparkles className="size-4" />
              Design interior
            </Link>
          )}
          {project.has_plan && !working && (
            <Link href={`/projects/${project.id}/correct`} className={buttonVariants({ variant: "secondary" })}>
              <PencilRuler className="size-4" />
              Correct the plan
            </Link>
          )}
          <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="size-4" />
            <span className="sm:hidden lg:inline">Delete</span>
          </Button>
        </div>
      </div>

      {project.status === "failed" ? (
        <FailedState project={project} aiAvailable={aiAvailable} onRun={(mode) => requestRun(mode, { wallHeight: String(project.wall_height_m), width: project.reference_width_m ? String(project.reference_width_m) : "" })} />
      ) : working ? (
        <GenerationState project={project} />
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">
            {project.model_url && s ? (
              <ModelViewer key={project.model_url} url={project.model_url} stats={s} design={design} name={project.name} className="h-[68vh] min-h-[390px]" />
            ) : (
              <Alert>The model file is missing. Try Rebuild 3D.</Alert>
            )}
            <div className="mt-3 flex items-center justify-between px-1 text-xs text-muted-foreground">
              <span>Drag to orbit · scroll to zoom · click the minimap to jump into a room</span>
              <span className="hidden items-center gap-1.5 sm:flex">
                <Maximize2 className="size-3.5" />
                Perspective model
              </span>
            </div>
          </div>
          <aside className="grid gap-4 md:grid-cols-2 xl:grid-cols-1">
            {s && (
              <section className="panel p-5">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-sm font-semibold">Model</h2>
                  <span className="rounded-md bg-secondary px-2 py-1 font-mono text-[10px] text-muted-foreground">{(s.triangles / 1000).toFixed(1)}k tris</span>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
                  {[
                    ["Footprint", `${s.width_m} × ${s.depth_m} m`],
                    ["Floor area", `${s.floor_area_m2} m²`],
                    ["Rooms", String(s.room_count)],
                    ["Doors", String(s.door_count ?? s.opening_count)],
                    ["Windows", String(s.window_count ?? 0)],
                    ["Detected by", detectionLabel(s.detection)],
                    ["Wall height", `${s.wall_height_m} m`],
                    ["Scale", SCALE_LABEL[s.scale_method] ?? "Estimated"],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="mt-1 font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
                {s.warnings.map((w) => (
                  <Alert key={w} tone="warn" className="mt-4 text-xs">
                    {w}
                  </Alert>
                ))}
              </section>
            )}
            {project.preview_url && (
              <section className="panel p-5">
                <h2 className="text-sm font-semibold">Detected plan</h2>
                <div className="mt-3 overflow-hidden rounded-xl border border-border bg-canvas p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={project.preview_url} alt="Walls, doors, windows and rooms detected in the drawing" className="w-full mix-blend-multiply" />
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <span className="h-1 w-3 bg-wall" />
                    Walls
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-1 w-3 bg-door" />
                    Doors
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-1 w-3 bg-window" />
                    Windows
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-1 w-3 bg-room-bedroom" />
                    Rooms
                  </span>
                </div>
              </section>
            )}
            <RegeneratePanel key={project.updated_at} project={project} aiAvailable={aiAvailable} onRun={requestRun} />
            <SharePanel project={project} onChange={setProject} />
          </aside>
        </div>
      )}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${project.name}?`}
        description="The drawing, model, corrections, interior design and shared walkthrough will be permanently removed."
        confirmLabel="Delete project"
        destructive
        onConfirm={remove}
      />
      <ConfirmDialog
        open={!!pending}
        onOpenChange={(open) => !open && setPending(null)}
        title="Re-detect the original drawing?"
        description="Re-detecting reads the drawing again and replaces your plan corrections. Your interior design is kept where the rooms still match."
        confirmLabel="Re-detect plan"
        onConfirm={() => {
          if (pending) regenerate(pending.mode, pending);
          setPending(null);
        }}
      />
    </main>
  );
}

export default function ProjectPage() {
  return (
    <ProtectedPage workspace>
      <ProjectView />
    </ProtectedPage>
  );
}
