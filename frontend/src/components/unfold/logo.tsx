import { cn } from "@/lib/utils";

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg width="29" height="29" viewBox="0 0 29 29" fill="none" aria-hidden="true">
        <path d="M3 21.5 14.5 15 26 21.5 14.5 27 3 21.5Z" className="fill-primary-soft stroke-primary" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M3 21.5V10L14.5 3.5V15L3 21.5Z" className="fill-card stroke-foreground" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M14.5 3.5 26 10v11.5L14.5 15V3.5Z" className="fill-sand stroke-foreground" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="m8 12.7 6.5-3.8 6.5 3.8" className="stroke-primary" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {!compact && (
        <span className="text-[22px] font-semibold tracking-[-0.045em]">
          Un<span className="text-primary">fold</span>
        </span>
      )}
    </span>
  );
}
