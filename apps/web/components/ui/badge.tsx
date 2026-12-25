import type { HTMLAttributes, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-[var(--radius-sm)] border font-medium whitespace-normal break-words text-left leading-snug",
  {
    variants: {
      variant: {
        neutral: "border-border bg-subtle text-secondary-text",
        accent: "border-accent-border bg-accent-tint text-accent-hover",
        positive: "border-positive-border bg-positive-tint text-positive-text",
        review: "border-review-border bg-review-tint text-review-text",
        info: "border-info-border bg-info-tint text-info-text",
        destructive: "border-destructive-border bg-destructive-tint text-destructive-text",
        outline: "border-border-control bg-surface text-foreground",
      },
      size: {
        sm: "px-2 py-0.5 text-xs",
        md: "px-2.5 py-1 text-xs",
      },
    },
    defaultVariants: {
      variant: "neutral",
      size: "sm",
    },
  },
);

const dotColorMap: Record<NonNullable<VariantProps<typeof badgeVariants>["variant"]>, string> = {
  neutral: "bg-muted-text",
  accent: "bg-accent",
  positive: "bg-positive-accent",
  review: "bg-review-accent",
  info: "bg-info-accent",
  destructive: "bg-destructive-accent",
  outline: "bg-foreground",
};

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  dot?: boolean;
  icon?: ReactNode;
}

export function Badge({
  className,
  variant = "neutral",
  size = "sm",
  dot = false,
  icon,
  children,
  ...props
}: BadgeProps) {
  const resolvedVariant = variant ?? "neutral";

  return (
    <span className={cn(badgeVariants({ variant: resolvedVariant, size }), className)} {...props}>
      {dot ? (
        <span
          className={cn("h-1.5 w-1.5 shrink-0 rounded-full", dotColorMap[resolvedVariant])}
          aria-hidden="true"
        />
      ) : null}
      {icon}
      <span className="min-w-0">{children}</span>
    </span>
  );
}
