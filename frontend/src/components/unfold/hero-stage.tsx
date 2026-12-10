"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { HERO_STATS, type HeroPhase } from "./unfold-hero";
import { FloorPlanDrawing } from "./architectural-art";

const UnfoldHero = dynamic(() => import("./unfold-hero").then((m) => m.UnfoldHero), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-[18%] rotate-[-6deg] opacity-60">
      <FloorPlanDrawing />
    </div>
  ),
});

const PHASE_LABEL: Record<HeroPhase, string> = {
  folded: "Reading your drawing",
  unfolding: "Unfolding the plan",
  building: "Raising walls and openings",
  ready: "3D model ready",
};

/** The hero's 3D stage: a paper plan that unfolds into a furnished house, with live status chips. */
export function HeroStage() {
  const [phase, setPhase] = useState<HeroPhase>("folded");
  const ready = phase === "ready";
  return (
    <div className="relative mx-auto aspect-[1.2/1] w-full max-w-[760px]">
      <div className="absolute inset-[4%] rounded-[2rem] border border-border/70 bg-card/50 shadow-elegant backdrop-blur-sm" />
      <div className="absolute inset-[4%] overflow-hidden rounded-[2rem]">
        <div className="absolute inset-0 dot-paper opacity-30" />
        <UnfoldHero onPhase={setPhase} />
      </div>
      <div className="absolute right-[2%] top-[8%] flex items-center gap-2 rounded-full border border-border bg-card/90 px-3 py-2 text-xs font-medium shadow-elegant backdrop-blur-sm">
        <span className="relative flex size-2">
          <span className={cn("absolute inline-flex size-full rounded-full opacity-50", ready ? "animate-ping bg-success" : "animate-pulse bg-primary")} />
          <span className={cn("relative size-2 rounded-full", ready ? "bg-success" : "bg-primary")} />
        </span>
        <span aria-live="polite">{PHASE_LABEL[phase]}</span>
      </div>
      <div className="absolute bottom-[7%] left-[1%] rounded-xl border border-border bg-card/90 px-3 py-2.5 shadow-elegant backdrop-blur-sm sm:left-[7%]">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Detected automatically</p>
        <div className="mt-1.5 flex gap-3 text-xs font-medium">
          <span>{HERO_STATS.walls} walls</span>
          <span>{HERO_STATS.rooms} rooms</span>
          <span>{HERO_STATS.windows} windows</span>
        </div>
      </div>
    </div>
  );
}
