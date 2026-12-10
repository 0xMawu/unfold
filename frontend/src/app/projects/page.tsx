"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ArrowRight, Check, CloudUpload, FileImage, FolderOpen, MoreHorizontal, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { FloorPlanDrawing } from "@/components/unfold/architectural-art";
import { ProtectedPage } from "@/components/unfold/protected-page";
import { Alert, Button, ConfirmDialog, Field, Input, ProgressBar, Skeleton, StatusBadge } from "@/components/unfold/ui";
import { api, errorMessage, uploadPlan, type Project } from "@/lib/api";
import { friendlyDate, greeting } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ACCEPTED_EXT, fieldErrors, generationSchema, MAX_UPLOAD_MB, validatePlanFile } from "@/lib/validation";
import { useAuth } from "@/store/auth";

function ProjectCard({ project, onRename, onDelete }: { project: Project; onRename: () => void; onDelete: () => void }) {
  const href = `/projects/${project.id}`;
  const s = project.stats;
  return (
    <article className="group panel overflow-hidden transition duration-300 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-float">
      <Link href={href} className="relative block aspect-[1.65/1] overflow-hidden border-b border-border bg-canvas" aria-label={`Open ${project.name}`}>
        <div className="absolute inset-0 dot-paper opacity-40" />
        {project.preview_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={project.preview_url}
            alt=""
            loading="lazy"
            className={cn(
              "absolute inset-0 size-full object-contain p-5 mix-blend-multiply transition-transform duration-500 group-hover:scale-105",
              project.status === "failed" && "opacity-45 grayscale",
            )}
          />
        ) : (
          <FloorPlanDrawing
            detected={project.status === "ready"}
            className={cn("p-8 transition-transform duration-500 group-hover:scale-105", project.status === "failed" && "opacity-45 grayscale")}
          />
        )}
        <div className="absolute left-3 top-3">
          <StatusBadge status={project.status} progress={project.status === "processing" ? project.progress : undefined} />
        </div>
        <span className="absolute bottom-3 right-3 flex size-9 translate-y-2 items-center justify-center rounded-xl bg-card text-foreground opacity-0 shadow-elegant transition-all group-hover:translate-y-0 group-hover:opacity-100">
          <ArrowRight className="size-4" />
        </span>
      </Link>
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={href} className="block truncate text-[15px] font-semibold tracking-tight hover:text-primary">
              {project.name}
            </Link>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {friendlyDate(project.updated_at)}
              {project.status === "ready" && s ? ` · ${s.floor_area_m2} m² · ${s.room_count} rooms` : ""}
            </p>
          </div>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground"
                aria-label={`Actions for ${project.name}`}
              >
                <MoreHorizontal className="size-4" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={5}
                className="z-50 min-w-40 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-float data-[state=open]:animate-in data-[state=open]:fade-in data-[state=open]:zoom-in-95"
              >
                <DropdownMenu.Item onSelect={onRename} className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-secondary">
                  <Pencil className="size-3.5" />
                  Rename
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={onDelete}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-destructive outline-none data-[highlighted]:bg-destructive/10"
                >
                  <Trash2 className="size-3.5" />
                  Delete
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
        {project.status === "processing" && <ProgressBar value={project.progress} className="mt-4" />}
        {project.status === "failed" && <p className="mt-3 line-clamp-2 text-xs text-destructive">{project.error ?? "Generation failed."}</p>}
      </div>
    </article>
  );
}

function UploadPanel({ fileInput }: { fileInput: React.RefObject<HTMLInputElement | null> }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [projectName, setProjectName] = useState("");
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("2.7");
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [loadingSample, setLoadingSample] = useState(false);

  const accept = (f?: File) => {
    if (!f) return;
    const err = validatePlanFile(f);
    if (err) {
      toast.error("That file can't be used", { description: err });
      return;
    }
    setErrors((e) => ({ ...e, file: "" }));
    setFile(f);
    if (!projectName) setProjectName(f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
  };

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    accept(event.dataTransfer.files[0]);
  };

  const useSample = async () => {
    setLoadingSample(true);
    try {
      const blob = await fetch("/samples/sample-plan.png").then((r) => {
        if (!r.ok) throw new Error("The sample plan couldn't be loaded.");
        return r.blob();
      });
      setFile(new File([blob], "sample-plan.png", { type: "image/png" }));
      setProjectName((n) => n || "Sample residence");
      setWidth((w) => w || "12");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLoadingSample(false);
    }
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError("");
    const parsed = generationSchema.safeParse({ wallHeight: height, referenceWidth: width });
    const errs = parsed.success ? {} : fieldErrors(parsed.error);
    if (!file) errs.file = "Choose a floor plan to upload.";
    if (!projectName.trim()) errs.name = "Give the project a name.";
    if (Object.values(errs).some(Boolean)) return setErrors(errs);
    setErrors({});
    const form = new FormData();
    form.append("file", file!);
    form.append("name", projectName.trim());
    if (height) form.append("wall_height_m", height);
    if (width) form.append("reference_width_m", width);
    setProgress(0);
    try {
      const project = await uploadPlan(form, setProgress);
      toast.success("Plan uploaded", { description: "We've started detecting the architecture." });
      router.push(`/projects/${project.id}`);
    } catch (err) {
      setFormError(errorMessage(err));
      setProgress(null);
    }
  }

  const uploading = progress !== null;
  return (
    <section id="new" className="panel mb-12 scroll-mt-24 overflow-hidden" aria-labelledby="upload-title">
      <form onSubmit={submit} noValidate className="grid lg:grid-cols-[1.05fr_0.95fr]">
        <div className="p-5 sm:p-7">
          <div className="mb-5">
            <h2 id="upload-title" className="text-lg font-semibold tracking-tight">
              Start a new project
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">Upload a single-storey floor plan. We&apos;ll handle the third dimension.</p>
          </div>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={drop}
            className={cn(
              "relative flex min-h-[220px] flex-col items-center justify-center rounded-2xl border border-dashed bg-canvas/60 px-5 py-8 text-center transition",
              dragging ? "border-primary bg-primary-soft/50" : errors.file ? "border-destructive" : "border-input hover:border-primary/60",
            )}
          >
            <input ref={fileInput} type="file" className="sr-only" accept={ACCEPTED_EXT.join(",")} onChange={(e) => accept(e.target.files?.[0])} tabIndex={-1} />
            {file ? (
              <>
                <span className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-success-soft text-success">
                  <FileImage className="size-6" />
                </span>
                <p className="max-w-full truncate text-sm font-semibold">{file.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB · ready to upload</p>
                <button type="button" disabled={uploading} onClick={() => setFile(null)} className="mt-3 text-xs font-medium text-primary hover:underline">
                  Choose a different drawing
                </button>
              </>
            ) : (
              <>
                <span className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
                  <CloudUpload className="size-6" />
                </span>
                <p className="text-sm font-semibold">Drop your floor plan here</p>
                <p className="mt-1.5 text-xs leading-5 text-muted-foreground">PNG, JPG, PDF or DXF · up to {MAX_UPLOAD_MB} MB · single storey</p>
                <div className="mt-4 flex gap-2">
                  <Button variant="secondary" size="sm" onClick={() => fileInput.current?.click()}>
                    Browse files
                  </Button>
                  <Button variant="ghost" size="sm" loading={loadingSample} onClick={useSample}>
                    Use sample plan
                  </Button>
                </div>
              </>
            )}
          </div>
          {errors.file && <p className="mt-2 text-xs text-destructive">{errors.file}</p>}
        </div>
        <div className="flex flex-col justify-center border-t border-border bg-card p-5 sm:p-7 lg:border-l lg:border-t-0">
          <div className="space-y-4">
            <Field label="Project name" error={errors.name}>
              <Input placeholder="e.g. Asante residence" maxLength={200} value={projectName} onChange={(e) => setProjectName(e.target.value)} aria-invalid={!!errors.name} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Building width" hint={errors.referenceWidth ? undefined : "Optional, in metres"} error={errors.referenceWidth}>
                <Input inputMode="decimal" placeholder="12.4" value={width} onChange={(e) => setWidth(e.target.value)} aria-invalid={!!errors.referenceWidth} />
              </Field>
              <Field label="Wall height" hint={errors.wallHeight ? undefined : "In metres"} error={errors.wallHeight}>
                <Input inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} aria-invalid={!!errors.wallHeight} />
              </Field>
            </div>
          </div>
          {formError && <Alert className="mt-5">{formError}</Alert>}
          {uploading && (
            <div className="mt-5">
              <div className="mb-2 flex justify-between text-xs">
                <span className="font-medium">{progress < 100 ? "Uploading your drawing…" : "Starting detection…"}</span>
                <span className="text-muted-foreground">{progress}%</span>
              </div>
              <ProgressBar value={progress} />
            </div>
          )}
          <Button type="submit" size="lg" className="mt-6 w-full" loading={uploading}>
            {uploading ? "Uploading…" : "Upload and generate"}
            {!uploading && <ArrowRight className="size-4" />}
          </Button>
          <p className="mt-3 text-center text-[11px] text-muted-foreground">The building&apos;s outside width helps us set an accurate scale.</p>
        </div>
      </form>
    </section>
  );
}

function Dashboard() {
  const user = useAuth((s) => s.user);
  const fileInput = useRef<HTMLInputElement>(null);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState("");
  const [renameProject, setRenameProject] = useState<Project | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteProject, setDeleteProject] = useState<Project | null>(null);
  const [hello] = useState(() => greeting());

  const load = useCallback(async () => {
    try {
      const list = await api<Project[]>("/api/projects");
      setProjects([...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch; state is set after the request resolves
    load();
  }, [load]);

  const working = projects?.some((p) => p.status === "queued" || p.status === "processing");
  useEffect(() => {
    const t = setInterval(load, working ? 2000 : 15000);
    return () => clearInterval(t);
  }, [load, working]);

  async function rename() {
    if (!renameProject || !renameValue.trim()) return;
    try {
      const updated = await api<Project>(`/api/projects/${renameProject.id}`, { method: "PATCH", json: { name: renameValue.trim() } });
      setProjects((list) => list?.map((p) => (p.id === updated.id ? updated : p)) ?? null);
      setRenameProject(null);
      toast.success("Project renamed");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function remove(p: Project) {
    try {
      await api(`/api/projects/${p.id}`, { method: "DELETE" });
      setProjects((list) => list?.filter((x) => x.id !== p.id) ?? null);
      toast.success(`${p.name} deleted`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const startNew = () => {
    document.getElementById("new")?.scrollIntoView({ behavior: "smooth" });
    fileInput.current?.click();
  };

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">Your studio</p>
          <h1 className="text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">
            {hello}
            {user ? `, ${user.name.split(" ")[0]}` : ""}.
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">What would you like to bring to life today?</p>
        </div>
        <Button onClick={startNew}>
          <Plus className="size-4" />
          New project
        </Button>
      </div>

      <UploadPanel fileInput={fileInput} />

      <section aria-labelledby="recent-projects">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 id="recent-projects" className="text-xl font-semibold tracking-tight">
              Recent projects
            </h2>
            {projects && (
              <p className="mt-1 text-xs text-muted-foreground">
                {projects.length} {projects.length === 1 ? "project" : "projects"} in your studio
              </p>
            )}
          </div>
          <span className="hidden items-center gap-1.5 text-xs font-medium text-muted-foreground sm:flex">
            <FolderOpen className="size-4" />
            Last updated first
          </span>
        </div>
        {error && <Alert className="mb-5">{error}</Alert>}
        {!projects && !error ? (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="panel overflow-hidden">
                <Skeleton className="aspect-[1.65/1] rounded-none" />
                <div className="space-y-2 p-4">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        ) : projects?.length ? (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {projects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onRename={() => {
                  setRenameProject(project);
                  setRenameValue(project.name);
                }}
                onDelete={() => setDeleteProject(project)}
              />
            ))}
          </div>
        ) : projects ? (
          <div className="panel flex flex-col items-center px-5 py-16 text-center">
            <span className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
              <FolderOpen className="size-6" />
            </span>
            <h3 className="text-lg font-semibold">A clean slate</h3>
            <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">Upload your first floor plan above and watch it unfold into a walkable space.</p>
            <Button className="mt-5" onClick={startNew}>
              <Upload className="size-4" />
              Upload a plan
            </Button>
          </div>
        ) : null}
      </section>

      <Dialog.Root open={!!renameProject} onOpenChange={(open) => !open && setRenameProject(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/25 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in" />
          <Dialog.Content className="panel fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 p-6 shadow-float data-[state=open]:animate-in data-[state=open]:fade-in data-[state=open]:zoom-in-95">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                rename();
              }}
            >
              <div className="flex items-start justify-between">
                <div>
                  <Dialog.Title className="text-xl font-semibold tracking-tight">Rename project</Dialog.Title>
                  <Dialog.Description className="mt-1 text-sm text-muted-foreground">Choose a name you and your client will recognise.</Dialog.Description>
                </div>
                <Dialog.Close className="rounded-lg p-1 text-muted-foreground hover:bg-secondary" aria-label="Close">
                  <X className="size-4" />
                </Dialog.Close>
              </div>
              <Input className="mt-5" value={renameValue} maxLength={200} onChange={(e) => setRenameValue(e.target.value)} autoFocus />
              <div className="mt-6 flex justify-end gap-2">
                <Dialog.Close asChild>
                  <Button variant="secondary">Cancel</Button>
                </Dialog.Close>
                <Button type="submit" disabled={!renameValue.trim()}>
                  Save name
                  <Check className="size-4" />
                </Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <ConfirmDialog
        open={!!deleteProject}
        onOpenChange={(open) => !open && setDeleteProject(null)}
        title={`Delete ${deleteProject?.name ?? "project"}?`}
        description="This removes the drawing, the 3D model, your plan corrections, the interior design and any shared link. This can't be undone."
        confirmLabel="Delete project"
        destructive
        onConfirm={() => {
          if (deleteProject) remove(deleteProject);
          setDeleteProject(null);
        }}
      />
    </main>
  );
}

export default function ProjectsPage() {
  return (
    <ProtectedPage footer>
      <Dashboard />
    </ProtectedPage>
  );
}
