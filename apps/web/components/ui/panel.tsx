import type { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const panelVariants = cva("rounded-[var(--radius-lg)] border border-border", {
  variants: {
    variant: {
      default: "bg-surface shadow-[var(--shadow-card)]",
      subtle: "bg-subtle",
      selected: "border-accent-border bg-selected",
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
  return <div className={cn("flex flex-col gap-1.5", className)} {...props} />;
}

export interface PanelTitleProps extends HTMLAttributes<HTMLHeadingElement> {
  as?: "h1" | "h2" | "h3";
}

export function PanelTitle({ as: Heading = "h3", className, ...props }: PanelTitleProps) {
  return (
    <Heading
      className={cn(
        "cos-panel-title font-heading text-[17px] font-semibold tracking-tight text-[#fff5e6] sm:text-lg",
        className,
      )}
      {...props}
    />
  );
}

export function PanelDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn("cos-panel-desc text-[14.5px] leading-relaxed text-[#dfd3c3]", className)}
      {...props}
    />
  );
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
