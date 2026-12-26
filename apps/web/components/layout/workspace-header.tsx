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
        "relative z-[var(--z-header)] border-b border-white/[0.07] bg-[#1b2026]/90 shadow-[0_8px_24px_rgb(0_0_0/0.45),inset_0_-1px_0_rgb(255_255_255/0.04)] backdrop-blur-md md:sticky md:top-0",
        className,
      )}
    >
      <div className="mx-auto flex min-h-16 w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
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
          <div className="order-2 flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2 lg:order-3 lg:shrink-0">
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  );
}
