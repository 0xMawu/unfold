import { cva } from "class-variance-authority";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-xl text-sm font-medium transition-all duration-200 outline-none focus-visible:ring-3 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98]",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 hover:shadow-md",
        secondary: "border border-border bg-card text-foreground shadow-sm hover:bg-secondary",
        ghost: "text-muted-foreground hover:bg-secondary hover:text-foreground",
        soft: "bg-primary-soft text-primary hover:bg-primary-soft/70",
        danger: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        dangerGhost: "text-destructive hover:bg-destructive/10",
        dark: "bg-foreground text-background hover:bg-foreground/90",
      },
      size: {
        sm: "h-9 px-3",
        md: "h-11 px-4",
        lg: "h-12 px-5 text-[15px]",
        icon: "size-10 p-0",
        iconSm: "size-8 rounded-lg p-0",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);
