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
    <div className={cn("relative min-h-screen overflow-x-clip bg-canvas text-foreground flex flex-col", className)}>
      {/* Editorial lifestyle backdrop & ambient champagne-gold glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[560px] overflow-hidden"
      >
        <div
          className="cos-backdrop-img absolute inset-0 bg-cover bg-center bg-no-repeat opacity-[0.42] blur-[1px]"
          style={{ backgroundImage: "url('/images/hero-backdrop.jpg')" }}
        />
        <div className="cos-backdrop-vignette absolute inset-0 bg-gradient-to-b from-[#0c0907]/65 via-[#0c0907]/72 to-[#0c0907]" />
        <div className="cos-ambient-glow absolute left-1/2 top-0 h-[440px] w-[1100px] max-w-none" />
      </div>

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
          "relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:items-start",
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
