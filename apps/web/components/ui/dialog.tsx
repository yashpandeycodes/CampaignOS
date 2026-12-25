"use client";

import {
  useId,
  useRef,
  useSyncExternalStore,
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
} from "react";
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

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  size?: "sm" | "md" | "lg";
  closeOnBackdropClick?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

const sizeClasses = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
} as const;

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  size = "md",
  closeOnBackdropClick = true,
  initialFocusRef,
  children,
  footer,
  className,
}: DialogProps) {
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

  return createPortal(
    <div
      data-overlay-portal="true"
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-3 sm:p-4"
    >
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
          "relative z-10 flex max-h-[90dvh] w-full flex-col rounded-[var(--radius-lg)] border border-border bg-surface shadow-[var(--shadow-modal)] outline-none",
          sizeClasses[size],
          className,
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3.5 sm:gap-4 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="font-heading break-words text-base font-semibold text-foreground">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1 text-sm text-secondary-text">
                {description}
              </p>
            ) : null}
          </div>
          <IconButton
            size="sm"
            variant="ghost"
            aria-label="Close dialog"
            onClick={() => onOpenChange(false)}
            icon={<X className="h-4 w-4" aria-hidden="true" />}
          />
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">{children}</div>

        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3.5 sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

export function DialogSection({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("space-y-3", className)} {...props} />;
}
