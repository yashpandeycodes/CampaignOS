import type { HTMLAttributes, ReactNode } from "react";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps extends HTMLAttributes<HTMLDivElement> {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  headingAs?: "h2" | "h3" | "h4";
}

export function EmptyState({
  className,
  icon,
  title,
  description,
  action,
  headingAs = "h3",
  ...props
}: EmptyStateProps) {
  const Heading = headingAs;
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-[var(--radius-lg)] border border-dashed border-border bg-subtle px-4 py-8 text-center sm:px-6 sm:py-10",
        className,
      )}
      {...props}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-border bg-surface text-muted-text">
        {icon ?? <Inbox className="h-5 w-5" aria-hidden="true" />}
      </div>
      <Heading className="font-heading text-sm font-semibold text-foreground">{title}</Heading>
      {description ? (
        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-secondary-text">{description}</p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
