import Link from "next/link";
import { Logo } from "./logo";

export function SiteFooter({ compact = false }: { compact?: boolean }) {
  return (
    <footer className="border-t border-border">
      <div
        className={`mx-auto flex max-w-[1280px] flex-col gap-6 px-5 sm:flex-row sm:items-center sm:justify-between sm:px-8 ${compact ? "py-5" : "py-8"}`}
      >
        {compact ? (
          <Logo className="scale-90 opacity-80" />
        ) : (
          <div>
            <Logo />
            <p className="mt-2 text-xs text-muted-foreground">Architecture, made easier to understand.</p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted-foreground">
          {!compact && (
            <>
              <Link href="/#how-it-works" className="hover:text-foreground">
                How it works
              </Link>
              <Link href="/#features" className="hover:text-foreground">
                Features
              </Link>
              <Link href="/login" className="hover:text-foreground">
                Log in
              </Link>
            </>
          )}
          <span>© 2026 Mawuenam Anyawoe. All rights reserved.</span>
        </div>
      </div>
    </footer>
  );
}
