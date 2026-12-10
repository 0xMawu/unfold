"use client";

import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, type ReactNode } from "react";
import { useAuth } from "@/store/auth";
import { Spinner } from "@/components/unfold/ui";

function Guard({ children }: { children: ReactNode }) {
  const { status, load } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (status === "anonymous") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, router, pathname]);

  if (status !== "authenticated") return <Spinner />;
  return <>{children}</>;
}

/** Client-side gate for signed-in pages. The API enforces access on every request; this only handles redirects. */
export function RequireAuth({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Spinner />}>
      <Guard>{children}</Guard>
    </Suspense>
  );
}
