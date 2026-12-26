import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { AccountWorkspaceBar } from "@/components/workspace/account-workspace-bar";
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
        "cos-header relative z-[var(--z-header)] border-b border-border bg-[#0c0907]/82 backdrop-blur-md md:sticky md:top-0",
        className,
      )}
    >
      <div className="mx-auto flex min-h-14 w-full max-w-[1440px] flex-wrap items-center justify-between gap-2.5 px-4 py-2 sm:gap-3 sm:px-6">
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

        <div className="order-2 flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2 lg:order-3 lg:shrink-0">
          {actions}
          <AccountWorkspaceBar />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
