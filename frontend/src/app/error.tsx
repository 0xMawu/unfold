"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Logo } from "@/components/unfold/logo";
import { Button } from "@/components/unfold/ui";
import { buttonVariants } from "@/components/unfold/variants";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md text-center">
        <Link href="/" className="mb-10 inline-flex" aria-label="Unfold home">
          <Logo />
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">This page didn&apos;t load</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Something went wrong on our end. Try again, or head back home.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button onClick={() => retry()}>Try again</Button>
          <Link href="/" className={buttonVariants({ variant: "secondary" })}>
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}
