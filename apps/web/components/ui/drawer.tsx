"use client";

import { useId, useRef, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { useOverlayBehavior } from "@/lib/hooks/use-overlay-behavior";
import { cn } from "@/lib/utils";

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

export interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  headerBadge?: ReactNode;
  side?: "right" | "left" | "bottom";
  size?: "sm" | "md" | "lg";
  closeOnBackdropClick?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

const horizontalWidthClasses = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
} as const;

export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  headerBadge,
  side = "right",
  size = "md",
  closeOnBackdropClick = true,
  initialFocusRef,
  children,
  footer,
  className,
}: DrawerProps) {
  const isClient = useIsClient();
  const containerRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useOverlayBehavior({
    open: open && isClient,
    onClose: () => onOpenChange(false),
    containerRef,
    initialFocusRef,
  });

  if (!open || !isClient) {
    return null;
  }

  const positionClass =
    side === "left"
      ? cn("inset-y-0 left-0 h-dvh max-h-dvh w-full border-r", horizontalWidthClasses[size])
      : side === "bottom"
        ? "inset-x-0 bottom-0 max-h-[90dvh] w-full rounded-t-[var(--radius-lg)] border-t"
        : cn("inset-y-0 right-0 h-dvh max-h-dvh w-full border-l", horizontalWidthClasses[size]);

  return createPortal(
    <div data-overlay-portal="true" className="fixed inset-0 z-[var(--z-modal)]">
      <div
        className="fixed inset-0 bg-[var(--bg-backdrop)] transition-opacity duration-[var(--duration-normal)] ease-[var(--ease-standard)]"
        aria-hidden="true"
        onClick={closeOnBackdropClick ? () => onOpenChange(false) : undefined}
      />
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          "fixed z-10 flex flex-col border-border bg-surface shadow-[var(--shadow-drawer)] outline-none transition-transform duration-[var(--duration-normal)] ease-[var(--ease-standard)]",
          positionClass,
          className,
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3.5 sm:gap-4 sm:px-6 sm:py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id={titleId} className="font-heading break-words text-base font-semibold text-foreground">
                {title}
              </h2>
              {headerBadge}
            </div>
            {description ? (
              <p id={descriptionId} className="mt-1 text-sm text-secondary-text">
                {description}
              </p>
            ) : null}
          </div>
          <IconButton
            size="sm"
            variant="ghost"
            aria-label="Close drawer"
            onClick={() => onOpenChange(false)}
            icon={<X className="h-4 w-4" aria-hidden="true" />}
          />
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>

        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-subtle px-4 py-3.5 sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
