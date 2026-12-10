"use client";

import { ArrowUpRight, Info, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Logo } from "@/components/unfold/logo";
import { Alert, Spinner } from "@/components/unfold/ui";
import { ModelViewer } from "@/components/viewer/ModelViewer";
import { api, errorMessage, type SharedProject } from "@/lib/api";

function SharedWalkthrough() {
  const { token } = useParams<{ token: string }>();
  const [project, setProject] = useState<SharedProject | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState(false);

  useEffect(() => {
    api<SharedProject>(`/api/share/${encodeURIComponent(token)}`)
      .then(setProject)
      .catch((e) => setError(errorMessage(e)));
  }, [token]);

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden bg-canvas">
      {project && <title>{`${project.name} · walkthrough · Unfold`}</title>}
      <header className="flex h-[73px] shrink-0 items-center justify-between border-b border-border bg-background px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/" aria-label="Unfold home">
            <Logo />
          </Link>
          <span className="hidden h-5 w-px bg-border sm:block" />
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold">{project?.name ?? "Walkthrough"}</h1>
            <p className="hidden text-[11px] text-muted-foreground sm:block">Shared architectural walkthrough</p>
          </div>
        </div>
        <button
          onClick={() => setInfo(!info)}
          className="flex size-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground shadow-sm transition hover:text-foreground"
          aria-label="About this walkthrough"
          aria-expanded={info}
        >
          {info ? <X className="size-4" /> : <Info className="size-4" />}
        </button>
      </header>
      <div className="relative min-h-0 flex-1">
        {error ? (
          <div className="mx-auto max-w-xl px-4 py-16">
            <Alert>{error}</Alert>
            <p className="mt-4 text-sm text-muted-foreground">The link may have been turned off by the person who shared it. Ask them for a new one.</p>
          </div>
        ) : !project?.stats ? (
          <Spinner label="Loading walkthrough…" />
        ) : (
          <>
            <ModelViewer url={project.model_url} stats={project.stats} design={project.design} name={project.name} className="h-full rounded-none border-0" />
            <Link
              href="/"
              className="absolute bottom-4 left-4 hidden items-center gap-1.5 rounded-full border border-border bg-card/85 px-3 py-2 text-[10px] font-medium text-muted-foreground shadow-sm backdrop-blur-md transition hover:text-foreground sm:flex"
            >
              Made with{" "}
              <span className="font-semibold text-foreground">
                Un<span className="text-primary">fold</span>
              </span>
              <ArrowUpRight className="size-3" />
            </Link>
          </>
        )}
      </div>
      {info && (
        <aside className="absolute right-4 top-[85px] z-20 w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-border bg-card p-5 shadow-float">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Welcome inside</p>
          <h2 className="mt-2 text-xl font-semibold tracking-tight">{project?.name}</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Explore the model in Overview, choose Walk through to step inside, or press Video tour to sit back and be shown every room. Use Roof to take the roof off or put it back. Click a room on the floor plan to jump there. On a phone, use the joystick to walk and drag
            the view to look around.
          </p>
          <p className="mt-4 border-t border-border pt-4 text-xs text-muted-foreground">Read-only view · No account required</p>
        </aside>
      )}
    </main>
  );
}

export default function SharePage() {
  return (
    <Suspense fallback={<Spinner label="Loading walkthrough…" />}>
      <SharedWalkthrough />
    </Suspense>
  );
}
