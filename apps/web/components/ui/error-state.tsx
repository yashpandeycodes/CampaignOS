import type { HTMLAttributes, ReactNode } from "react";
import { AlertTriangle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";

export interface ErrorStateProps extends HTMLAttributes<HTMLDivElement> {
  title: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
  details?: string;
  action?: ReactNode;
  headingAs?: "h2" | "h3" | "h4";
}

export function ErrorState({
  className,
  title,
  message,
  retryLabel = "Retry",
  onRetry,
  details,
  action,
  headingAs = "h3",
  ...props
}: ErrorStateProps) {
  const Heading = headingAs;
  return (
    <div
      role="alert"
      className={cn(
        "rounded-[var(--radius-lg)] border border-destructive-border bg-destructive-tint p-5 text-foreground",
        className,
      )}
      {...props}
    >
      <div className="flex items-start gap-3">
        <AlertTriangle
          className="mt-0.5 h-5 w-5 shrink-0 text-destructive-text"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <Heading className="font-heading text-sm font-semibold text-destructive-text">{title}</Heading>
          <p className="mt-1 text-sm leading-relaxed text-secondary-text">{message}</p>

          {details ? (
            <details className="mt-3 rounded-[var(--radius-md)] border border-destructive-border bg-surface px-3 py-2 text-xs text-muted-text">
              <summary
                className={cn(
                  "inline-flex min-h-7 cursor-pointer items-center rounded-[var(--radius-sm)] px-1.5 py-1 font-medium text-secondary-text hover:text-foreground",
                  FOCUS_RING_CLASS,
                )}
              >
                Diagnostic context
              </summary>
              <pre className="mt-2 overflow-x-auto font-mono text-xs whitespace-pre-wrap">
                {details}
              </pre>
            </details>
          ) : null}

          {onRetry || action ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {onRetry ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onRetry}
                  leadingIcon={<RotateCw className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  {retryLabel}
                </Button>
              ) : null}
              {action}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
