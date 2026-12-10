"use client";

import { Suspense, type ReactNode } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { AppShell } from "./app-shell";
import { Spinner } from "./ui";

/** Signed-in page: app header, then the content once the session is confirmed (the API checks access on every call). */
export function ProtectedPage({ children, workspace = false, footer = false }: { children: ReactNode; workspace?: boolean; footer?: boolean }) {
  return (
    <Suspense fallback={<Spinner />}>
      <AppShell workspace={workspace} footer={footer}>
        <RequireAuth>{children}</RequireAuth>
      </AppShell>
    </Suspense>
  );
}
