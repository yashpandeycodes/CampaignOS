import type { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const panelVariants = cva(
  "rounded-[var(--radius-lg)] border border-white/[0.07] transition-shadow duration-[var(--duration-normal)]",
  {
    variants: {
      variant: {
        default:
          "bg-[linear-gradient(145deg,#272d36,#1a1e24)] shadow-[var(--shadow-neu-raised)]",
        subtle:
          "border-white/[0.05] bg-[#161a1f] shadow-[var(--shadow-neu-inset)]",
        selected:
          "border-accent-border bg-[linear-gradient(145deg,#1b2c40,#141e2b)] shadow-[0_0_20px_rgb(14_150_255/0.14),var(--shadow-neu-raised)]",
      },
    padding: {
      none: "p-0",
      sm: "p-4",
      md: "p-5",
      lg: "p-6",
    },
  },
  defaultVariants: {
    variant: "default",
    padding: "md",
  },
});

export interface PanelProps
  extends HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof panelVariants> {}

export function Panel({ className, variant, padding, ...props }: PanelProps) {
  return <div className={cn(panelVariants({ variant, padding }), className)} {...props} />;
}

export function PanelHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1", className)} {...props} />;
}

export interface PanelTitleProps extends HTMLAttributes<HTMLHeadingElement> {
  as?: "h1" | "h2" | "h3";
}

export function PanelTitle({ as: Heading = "h3", className, ...props }: PanelTitleProps) {
  return (
    <Heading
      className={cn("font-heading text-base font-semibold tracking-tight text-foreground", className)}
      {...props}
    />
  );
}

export function PanelDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm leading-relaxed text-secondary-text", className)} {...props} />;
}

export function PanelContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mt-4", className)} {...props} />;
}

export function PanelFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4", className)}
      {...props}
    />
  );
}
