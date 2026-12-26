import type { ReactNode } from "react";
import { PanelLeftClose } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

export interface ContextPanelProps {
  title: string;
  subtitle?: string;
  ariaLabel?: string;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  headerActions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function ContextPanel({
  title,
  subtitle,
  ariaLabel,
  collapsed = false,
  onCollapsedChange,
  headerActions,
  children,
  className,
}: ContextPanelProps) {
  if (collapsed) {
    return null;
  }

  return (
    <aside
      id="decision-context"
      aria-label={ariaLabel ?? title}
      className={cn(
        "w-full shrink-0 scroll-mt-28 rounded-[var(--radius-lg)] border border-border bg-surface shadow-[var(--shadow-card)] lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:w-80 lg:scroll-mt-20 lg:overflow-y-auto xl:w-[340px] 2xl:w-96",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h2 className="font-heading text-sm font-semibold text-foreground">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-xs text-muted-text">{subtitle}</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {headerActions}
          {onCollapsedChange ? (
            <IconButton
              size="sm"
              variant="ghost"
              aria-label={`Collapse ${title}`}
              onClick={() => onCollapsedChange(true)}
              icon={<PanelLeftClose className="h-4 w-4" aria-hidden="true" />}
            />
          ) : null}
        </div>
      </div>

      <div className="p-5">{children}</div>
    </aside>
  );
}
