"use client";

import {
  cloneElement,
  isValidElement,
  useId,
  useState,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

export interface TooltipProps {
  content: ReactNode;
  side?: "top" | "bottom";
  children: ReactElement<HTMLAttributes<HTMLElement>>;
  className?: string;
}

export function Tooltip({ content, side = "top", children, className }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  const triggerProps = children.props;
  const existingDescribedBy = triggerProps["aria-describedby"];
  const combinedDescribedBy = open
    ? [existingDescribedBy, tooltipId].filter(Boolean).join(" ")
    : existingDescribedBy;

  const enhancedChild = isValidElement(children)
    ? cloneElement(children, {
        "aria-describedby": combinedDescribedBy,
        onMouseEnter: (event) => {
          setOpen(true);
          triggerProps.onMouseEnter?.(event);
        },
        onMouseLeave: (event) => {
          setOpen(false);
          triggerProps.onMouseLeave?.(event);
        },
        onFocus: (event) => {
          setOpen(true);
          triggerProps.onFocus?.(event);
        },
        onBlur: (event) => {
          setOpen(false);
          triggerProps.onBlur?.(event);
        },
        onKeyDown: (event) => {
          if (event.key === "Escape" && open) {
            event.stopPropagation();
            setOpen(false);
          }
          triggerProps.onKeyDown?.(event);
        },
      })
    : children;

  return (
    <span
      data-tooltip-open={open ? "true" : undefined}
      className={cn("relative inline-flex", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      {enhancedChild}
      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          className={cn(
            "absolute left-1/2 z-[var(--z-tooltip)] w-max max-w-[min(18rem,calc(100vw-2rem))] -translate-x-1/2 rounded-[var(--radius-sm)] bg-foreground px-2.5 py-1.5 text-xs font-medium text-surface shadow-[var(--shadow-popover)]",
            side === "top" ? "bottom-full mb-2" : "top-full mt-2",
          )}
        >
          {content}
        </span>
      ) : null}
    </span>
  );
}
