import type { HTMLAttributes, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertCircle, CheckCircle2, Info, ShieldAlert, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

const alertVariants = cva(
  "flex items-start gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-sm",
  {
    variants: {
      variant: {
        info: "border-info-border bg-info-tint text-foreground",
        positive: "border-positive-border bg-positive-tint text-foreground",
        review: "border-review-border bg-review-tint text-foreground",
        destructive: "border-destructive-border bg-destructive-tint text-foreground",
      },
    },
    defaultVariants: {
      variant: "info",
    },
  },
);

const iconMap = {
  info: <Info className="mt-0.5 h-4 w-4 shrink-0 text-info-text" aria-hidden="true" />,
  positive: (
    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive-text" aria-hidden="true" />
  ),
  review: <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-review-text" aria-hidden="true" />,
  destructive: (
    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive-text" aria-hidden="true" />
  ),
} as const;

const titleColorMap = {
  info: "text-info-text",
  positive: "text-positive-text",
  review: "text-review-text",
  destructive: "text-destructive-text",
} as const;

export interface AlertProps
  extends HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {
  title?: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
}

export function Alert({
  className,
  variant = "info",
  title,
  description,
  icon,
  action,
  onDismiss,
  dismissLabel = "Dismiss alert",
  children,
  ...props
}: AlertProps) {
  const resolvedVariant = variant ?? "info";
  const role = resolvedVariant === "review" || resolvedVariant === "destructive" ? "alert" : "status";

  return (
    <div role={role} className={cn(alertVariants({ variant: resolvedVariant }), className)} {...props}>
      {icon ?? iconMap[resolvedVariant]}
      <div className="min-w-0 flex-1">
        {title ? (
          <p className={cn("font-medium", titleColorMap[resolvedVariant])}>{title}</p>
        ) : null}
        {description ? (
          <p className={cn("text-secondary-text leading-relaxed", title && "mt-0.5")}>
            {description}
          </p>
        ) : null}
        {children}
        {action ? <div className="mt-2.5">{action}</div> : null}
      </div>
      {onDismiss ? (
        <IconButton
          size="sm"
          variant="ghost"
          aria-label={dismissLabel}
          onClick={onDismiss}
          icon={<X className="h-4 w-4" aria-hidden="true" />}
        />
      ) : null}
    </div>
  );
}
