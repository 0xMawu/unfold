"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { useAuth } from "@/store/auth";
import { Button } from "./ui";

/** Log in / Get started for visitors; a shortcut to their projects for signed-in users. */
export function LandingNav() {
  const status = useAuth((s) => s.status);
  const load = useAuth((s) => s.load);
  useEffect(() => {
    load();
  }, [load]);

  if (status === "authenticated")
    return (
      <Link href="/projects">
        <Button size="sm">
          My projects
          <ArrowRight className="size-4" />
        </Button>
      </Link>
    );
  return (
    <div className="flex items-center gap-2">
      <Link href="/login">
        <Button variant="ghost" size="sm">
          Log in
        </Button>
      </Link>
      <Link href="/signup">
        <Button size="sm">
          Get started
          <ArrowRight className="size-4" />
        </Button>
      </Link>
    </div>
  );
}
