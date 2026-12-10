import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Box,
  Check,
  DraftingCompass,
  Layers3,
  Link2,
  MessageSquareText,
  MousePointer2,
  ScanLine,
  Share2,
  Smartphone,
  Sparkles,
  Upload,
  WandSparkles,
} from "lucide-react";
import { FloorPlanDrawing, HouseIllustration } from "@/components/unfold/architectural-art";
import { HeroStage } from "@/components/unfold/hero-stage";
import { LandingNav } from "@/components/unfold/landing-nav";
import { Logo } from "@/components/unfold/logo";
import { SiteFooter } from "@/components/unfold/footer";
import { buttonVariants } from "@/components/unfold/variants";

export const metadata: Metadata = {
  title: { absolute: "Unfold · Walk through a building before it's built" },
  description: "Turn architectural floor plans into interactive 3D walkthroughs your clients can explore on any device.",
};

const steps = [
  { number: "01", title: "Upload your plan", text: "Drop in a PNG, JPG, PDF or DXF. Add the building's width if you know it and Unfold takes care of scale.", icon: Upload },
  { number: "02", title: "Generate your model", text: "Walls, doors and windows are detected, then turned into an accurate 3D space you can correct and rebuild.", icon: Box },
  { number: "03", title: "Share the feeling", text: "Design the interior and send a private walkthrough link. No software or login for your client.", icon: Share2 },
];

export default function LandingPage() {
  return (
    <div className="overflow-hidden bg-background">
      <header className="absolute inset-x-0 top-0 z-30">
        <div className="mx-auto flex h-20 max-w-[1440px] items-center justify-between px-5 sm:px-8 lg:px-12">
          <Link href="/" aria-label="Unfold home">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex" aria-label="Main navigation">
            <a href="#how-it-works" className="transition hover:text-foreground">
              How it works
            </a>
            <a href="#features" className="transition hover:text-foreground">
              Features
            </a>
            <Link href="/projects" className="transition hover:text-foreground">
              Projects
            </Link>
          </nav>
          <LandingNav />
        </div>
      </header>

      <main>
        <section className="relative min-h-[850px] pt-32 sm:pt-40 lg:flex lg:min-h-[820px] lg:items-center lg:pt-24">
          <div className="absolute inset-0 grid-paper opacity-30 [mask-image:linear-gradient(to_bottom,black,transparent_88%)]" />
          <div className="absolute -right-40 -top-32 size-[620px] rounded-full bg-primary-soft/60 blur-[120px]" />
          <div className="relative mx-auto grid w-full max-w-[1440px] items-center gap-8 px-5 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:px-12">
            <div className="relative z-10 max-w-[650px] pb-8 lg:pb-0">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-3 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur-sm">
                <Sparkles className="size-3.5 text-primary" />
                From flat drawing to spatial understanding
              </div>
              <h1 className="text-balance text-[48px] font-semibold leading-[0.99] tracking-[-0.06em] sm:text-[66px] lg:text-[72px] xl:text-[82px]">
                Walk through a building <span className="text-primary">before it&apos;s built.</span>
              </h1>
              <p className="mt-7 max-w-[540px] text-balance text-lg leading-8 text-muted-foreground">
                Unfold turns your 2D floor plans into interactive 3D walkthroughs, so every client can understand the space, not just read the drawing.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/signup" className={buttonVariants({ size: "lg" })}>
                  Start with a floor plan
                  <ArrowRight className="size-4" />
                </Link>
                <a href="#how-it-works" className={buttonVariants({ size: "lg", variant: "secondary" })}>
                  See how it works
                  <Box className="size-4" />
                </a>
              </div>
              <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Check className="size-3.5 text-success" />
                  No modelling experience needed
                </span>
                <span className="flex items-center gap-1.5">
                  <Check className="size-3.5 text-success" />
                  Ready in minutes
                </span>
              </div>
            </div>
            <div className="relative -mx-3 lg:-mr-14 lg:ml-0">
              <HeroStage />
            </div>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-8 border-y border-border bg-card/60 py-24 sm:py-32">
          <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
            <div className="mb-14 flex flex-col justify-between gap-5 md:flex-row md:items-end">
              <div>
                <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-primary">A simpler way to present</p>
                <h2 className="text-balance text-4xl font-semibold tracking-[-0.045em] sm:text-5xl">
                  One drawing. Three steps.
                  <br />A space you can step into.
                </h2>
              </div>
              <p className="max-w-sm text-sm leading-6 text-muted-foreground">
                Stay in your design flow. Unfold handles the technical translation from lines on a page to a walkable place.
              </p>
            </div>
            <div className="grid gap-5 md:grid-cols-3">
              {steps.map((step, index) => (
                <article
                  key={step.number}
                  className="group relative rounded-2xl border border-border bg-background p-7 transition duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-elegant"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-secondary text-foreground transition group-hover:bg-primary-soft group-hover:text-primary">
                      <step.icon className="size-5" />
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">{step.number}</span>
                  </div>
                  <h3 className="mt-8 text-xl font-semibold tracking-tight">{step.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">{step.text}</p>
                  {index < 2 && <ArrowRight className="absolute -right-[18px] top-1/2 z-10 hidden size-5 text-border md:block" />}
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-8 py-24 sm:py-32">
          <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
            <div className="mx-auto mb-14 max-w-2xl text-center">
              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-primary">Everything between plan and place</p>
              <h2 className="text-balance text-4xl font-semibold tracking-[-0.045em] sm:text-5xl">
                Less time modelling.
                <br />
                More time designing.
              </h2>
            </div>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              <article className="panel relative overflow-hidden p-7 md:col-span-2">
                <div className="relative z-10 max-w-sm">
                  <span className="feature-icon">
                    <ScanLine />
                  </span>
                  <h3 className="feature-title">AI plan detection</h3>
                  <p className="feature-copy">Walls, openings, rooms and scale, read from your drawing automatically. You stay in control of every correction.</p>
                </div>
                <div className="absolute -bottom-12 -right-5 w-[52%] rotate-[-4deg] opacity-80">
                  <FloorPlanDrawing detected />
                </div>
              </article>
              <article className="panel p-7">
                <span className="feature-icon">
                  <DraftingCompass />
                </span>
                <h3 className="feature-title">Precise 2D correction</h3>
                <p className="feature-copy">Adjust walls and openings with familiar drafting tools. Rebuild only when you&apos;re happy.</p>
                <div className="mt-8 rounded-xl border border-border bg-canvas p-4">
                  <div className="flex items-center gap-2 text-xs">
                    <MousePointer2 className="size-4 text-primary" />
                    <span className="h-px flex-1 bg-wall" />
                    <span className="size-3 rounded-full border-2 border-primary bg-card" />
                  </div>
                </div>
              </article>
              <article className="panel overflow-hidden p-7">
                <span className="feature-icon">
                  <Layers3 />
                </span>
                <h3 className="feature-title">Interior design, built in</h3>
                <p className="feature-copy">Try wall colours and floor finishes, place furniture and make the space feel like home.</p>
                <div className="-mx-7 -mb-7 mt-4 h-44">
                  <HouseIllustration labels={false} />
                </div>
              </article>
              <article className="panel p-7">
                <span className="feature-icon">
                  <WandSparkles />
                </span>
                <h3 className="feature-title">An AI interior designer</h3>
                <p className="feature-copy">Describe the atmosphere. Get a considered starting point with rooms named, styled and furnished.</p>
                <div className="mt-7 flex flex-wrap gap-2">
                  <span className="rounded-full bg-primary-soft px-3 py-1.5 text-xs text-primary">Contemporary African</span>
                  <span className="rounded-full bg-secondary px-3 py-1.5 text-xs text-muted-foreground">Warm Scandinavian</span>
                  <span className="rounded-full bg-secondary px-3 py-1.5 text-xs text-muted-foreground">Family home</span>
                </div>
              </article>
              <article className="panel flex flex-col justify-between bg-foreground p-7 text-background">
                <span className="flex size-11 items-center justify-center rounded-xl bg-background/10 text-background">
                  <Link2 className="size-5" />
                </span>
                <div>
                  <h3 className="mt-8 text-xl font-semibold tracking-tight">A link, not a large attachment</h3>
                  <p className="mt-3 text-sm leading-6 text-background/65">Share a read-only walkthrough. Clients open it in their browser and explore at their own pace.</p>
                </div>
                <div className="mt-8 flex items-center gap-2 rounded-xl border border-background/15 bg-background/5 px-3 py-2.5 text-xs text-background/70">
                  <span className="truncate font-mono">/share/9DD6mwyDxTya…</span>
                  <Check className="ml-auto size-4 text-sage" />
                </div>
              </article>
              <article className="panel p-7 md:col-span-2 lg:col-span-1">
                <span className="feature-icon">
                  <Smartphone />
                </span>
                <h3 className="feature-title">Made to move</h3>
                <p className="feature-copy">Walk through on site, in a meeting, or from your phone. A joystick and drag-to-look make every space easy to explore.</p>
                <div className="mt-7 flex items-center gap-3 rounded-xl bg-secondary p-3">
                  <Smartphone className="size-8 text-primary" />
                  <div className="text-xs">
                    <p className="font-semibold">Client-friendly by default</p>
                    <p className="mt-1 text-muted-foreground">No app. No login. No learning curve.</p>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className="px-5 pb-24 sm:px-8 sm:pb-32">
          <div className="relative mx-auto max-w-[1280px] overflow-hidden rounded-[2rem] bg-primary-soft px-6 py-16 text-center sm:px-12 sm:py-20">
            <div className="absolute inset-0 dot-paper opacity-40" />
            <div className="relative">
              <MessageSquareText className="mx-auto mb-6 size-8 text-primary" />
              <h2 className="text-balance text-4xl font-semibold tracking-[-0.045em] sm:text-5xl">
                Help them see it.
                <br />
                Before they have to imagine it.
              </h2>
              <p className="mx-auto mt-5 max-w-lg text-sm leading-6 text-muted-foreground">
                Bring your next floor plan to life and give your client a new way to say yes.
              </p>
              <Link href="/signup" className={buttonVariants({ size: "lg", className: "mt-8" })}>
                Unfold your first plan
                <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
