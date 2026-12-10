"use client";

import { ArrowLeft, Save } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PlanEditor } from "@/components/editor/PlanEditor";
import { WorkspaceTopbar } from "@/components/unfold/app-shell";
import { ProtectedPage } from "@/components/unfold/protected-page";
import { Alert, Button, ConfirmDialog, Spinner } from "@/components/unfold/ui";
import { buttonVariants } from "@/components/unfold/variants";
import { api, errorMessage, type Project } from "@/lib/api";
import type { PlanDoc } from "@/lib/plan";
import { useEditor } from "@/store/editor";

function CorrectView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { plan, load } = useEditor();
  const dirty = useEditor((s) => s.plan !== s.savedPlan);
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([api<Project>(`/api/projects/${id}`), api<PlanDoc>(`/api/projects/${id}/plan-data`)])
      .then(([p, doc]) => {
        if (!alive) return;
        setProject(p);
        load(doc);
      })
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [id, load]);

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  async function save() {
    if (!plan) return;
    if (!plan.walls.length) return toast.error("The plan needs at least one wall.");
    setSaving(true);
    try {
      await api<Project>(`/api/projects/${id}/plan-data`, { method: "PUT", json: plan });
      useEditor.getState().load(plan); // mark clean before navigating
      toast.success("Plan saved", { description: "Your 3D model is rebuilding with these corrections." });
      router.push(`/projects/${id}`);
    } catch (e) {
      toast.error(errorMessage(e));
      setSaving(false);
    }
  }

  if (error && !plan)
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <Alert>{error}</Alert>
      </main>
    );
  if (!plan || !project) return <Spinner label="Loading plan…" />;

  return (
    <>
      <title>{`Correct the plan · ${project.name} · Unfold`}</title>
      <WorkspaceTopbar title="Correct the plan" subtitle={`${project.name} · Fix any walls, doors or windows the detector got wrong, then rebuild the 3D model.`}>
        <Link href={`/projects/${id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <ArrowLeft className="size-4" />
          Back to model
        </Link>
        <Button variant="secondary" size="sm" disabled={!dirty || saving} onClick={() => setDiscardOpen(true)}>
          Discard changes
        </Button>
        <Button size="sm" onClick={save} loading={saving}>
          {!saving && <Save className="size-4" />}
          Save and rebuild 3D
        </Button>
      </WorkspaceTopbar>
      <main className="mx-auto flex min-h-[calc(100vh-150px)] max-w-[1600px] flex-col p-4 lg:p-6">
        <PlanEditor imageUrl={project.source_url} />
      </main>
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Discard your changes?"
        description="The plan goes back to how it was when you last saved."
        confirmLabel="Discard changes"
        destructive
        onConfirm={() => {
          useEditor.getState().load(useEditor.getState().savedPlan!);
          toast.success("Changes discarded");
        }}
      />
    </>
  );
}

export default function CorrectPlanPage() {
  return (
    <ProtectedPage workspace>
      <CorrectView />
    </ProtectedPage>
  );
}
