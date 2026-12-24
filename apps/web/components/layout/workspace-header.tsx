import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface WorkspaceHeaderProps {
  title: string;
  subtitle?: string;
  brandMark?: ReactNode;
  navigation?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function WorkspaceHeader({
  title,
  subtitle,
  brandMark,
  navigation,
  actions,
  className,
}: WorkspaceHeaderProps) {
  return (
    <header
      className={cn(
        "sticky top-0 z-[var(--z-header)] border-b border-border bg-surface/95 backdrop-blur-xs",
        className,
      )}
    >
      <div className="mx-auto flex min-h-14 w-full max-w-[1360px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {brandMark}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-heading truncate text-base font-semibold tracking-tight text-foreground">
                {title}
              </span>
            </div>
            {subtitle ? (
              <p className="truncate text-xs text-muted-text">{subtitle}</p>
            ) : null}
          </div>
        </div>

        {navigation ? <div className="order-3 w-full lg:order-2 lg:w-auto">{navigation}</div> : null}

        {actions ? (
          <div className="order-2 flex shrink-0 flex-wrap items-center gap-2 lg:order-3">
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  );
}
