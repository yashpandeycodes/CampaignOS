"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      !el.hasAttribute("disabled") &&
      el.getAttribute("aria-hidden") !== "true" &&
      !el.closest("[aria-hidden='true']") &&
      !el.closest("[hidden]"),
  );
}

let activeOverlayCount = 0;
let previousBodyOverflow: string | null = null;
const inertedSiblings = new Set<HTMLElement>();

function setSiblingInert(el: HTMLElement, inert: boolean): void {
  const maybeInertEl = el as unknown as { inert?: boolean };
  if (typeof maybeInertEl.inert === "boolean") {
    maybeInertEl.inert = inert;
    return;
  }
  if (inert) {
    el.setAttribute("aria-hidden", "true");
  } else {
    el.removeAttribute("aria-hidden");
  }
}

export interface UseOverlayBehaviorOptions {
  open: boolean;
  onClose: () => void;
  containerRef: RefObject<HTMLElement | null>;
  initialFocusRef?: RefObject<HTMLElement | null>;
}

/**
 * Shared accessible overlay behavior for Dialog and Drawer primitives:
 * - Saves and restores previously focused element on close
 * - Moves focus inside the overlay when opened
 * - Traps Tab / Shift+Tab within focusable elements
 * - Closes on Escape (stopping propagation for nested overlays)
 * - Reference-counts document.body scroll locking
 */
export function useOverlayBehavior({
  open,
  onClose,
  containerRef,
  initialFocusRef,
}: UseOverlayBehaviorOptions): void {
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    if (!open) {
      return;
    }

    if (activeOverlayCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      for (const child of Array.from(document.body.children)) {
        if (
          child instanceof HTMLElement &&
          child.dataset.overlayPortal !== "true" &&
          child.tagName !== "SCRIPT"
        ) {
          setSiblingInert(child, true);
          inertedSiblings.add(child);
        }
      }
    }
    activeOverlayCount += 1;

    return () => {
      activeOverlayCount = Math.max(0, activeOverlayCount - 1);
      if (activeOverlayCount === 0) {
        document.body.style.overflow = previousBodyOverflow ?? "";
        previousBodyOverflow = null;
        for (const el of inertedSiblings) {
          setSiblingInert(el, false);
        }
        inertedSiblings.clear();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const rawActive =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previouslyFocused =
      rawActive && rawActive !== document.body && rawActive !== document.documentElement
        ? rawActive
        : null;

    const focusTimer = window.requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container) {
        return;
      }

      if (initialFocusRef?.current) {
        initialFocusRef.current.focus();
        return;
      }

      const focusables = getFocusableElements(container);
      const first = focusables[0];
      if (first) {
        first.focus();
      } else {
        container.focus();
      }
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (containerRef.current?.querySelector("[data-tooltip-open='true']")) {
          return;
        }
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const container = containerRef.current;
      if (!container) {
        return;
      }

      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) {
        return;
      }

      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !container.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !container.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.removeEventListener("keydown", handleKeyDown, true);

      if (
        previouslyFocused &&
        document.contains(previouslyFocused) &&
        previouslyFocused !== document.body
      ) {
        previouslyFocused.focus();
      } else if (activeOverlayCount === 0) {
        const mainRegion = document.getElementById("main-content");
        if (mainRegion instanceof HTMLElement) {
          mainRegion.focus();
        }
      }
    };
  }, [open, containerRef, initialFocusRef]);
}
