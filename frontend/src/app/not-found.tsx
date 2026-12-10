import Link from "next/link";
import { FloorPlanDrawing } from "@/components/unfold/architectural-art";
import { Logo } from "@/components/unfold/logo";
import { buttonVariants } from "@/components/unfold/variants";

export default function NotFound() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4">
      <div className="absolute inset-0 grid-paper opacity-30 [mask-image:radial-gradient(circle_at_center,black,transparent_70%)]" />
      <div className="relative max-w-md text-center">
        <Link href="/" className="mb-10 inline-flex" aria-label="Unfold home">
          <Logo />
        </Link>
        <div className="mx-auto mb-8 w-56 rotate-[-4deg] opacity-60">
          <FloorPlanDrawing />
        </div>
        <p className="font-mono text-sm text-primary">404</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.04em]">This room isn&apos;t on the plan</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">The page you&apos;re looking for doesn&apos;t exist or has been moved.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2">
          <Link href="/projects" className={buttonVariants()}>
            Go to my projects
          </Link>
          <Link href="/" className={buttonVariants({ variant: "secondary" })}>
            Back home
          </Link>
        </div>
      </div>
    </main>
  );
}
