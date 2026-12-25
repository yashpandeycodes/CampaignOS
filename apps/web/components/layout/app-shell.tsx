import type { ReactNode } from "react";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";

export interface AppShellProps {
  header?: ReactNode;
  contextPanel?: ReactNode;
  drawer?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}

export function AppShell({
  header,
  contextPanel,
  drawer,
  children,
  className,
  contentClassName,
}: AppShellProps) {
  return (
    <div className={cn("min-h-screen bg-canvas text-foreground flex flex-col", className)}>
      <a
        href="#main-content"
        className={cn(
          "sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[var(--z-tooltip)] focus:rounded-[var(--radius-md)] focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-[var(--shadow-popover)]",
          FOCUS_RING_CLASS,
        )}
      >
        Skip to main workspace
      </a>

      {header}

      <div
        className={cn(
          "mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:items-start",
          contentClassName,
        )}
      >
        {children}
        {contextPanel}
      </div>

      {drawer}
    </div>
  );
}
