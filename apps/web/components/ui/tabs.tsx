"use client";

import {
  createContext,
  useContext,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";

interface TabsContextValue {
  baseId: string;
  activeValue: string;
  setActiveValue: (value: string) => void;
  variant: "underline" | "pill";
  listRef: React.RefObject<HTMLDivElement | null>;
}

const TabsContext = createContext<TabsContextValue | null>(null);

function useTabsContext(): TabsContextValue {
  const ctx = useContext(TabsContext);
  if (!ctx) {
    throw new Error("Tabs subcomponents must be rendered inside <Tabs>.");
  }
  return ctx;
}

export interface TabsProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  variant?: "underline" | "pill";
  children: ReactNode;
  className?: string;
}

export function Tabs({
  value,
  defaultValue = "",
  onValueChange,
  variant = "underline",
  children,
  className,
}: TabsProps) {
  const [internalValue, setInternalValue] = useState(defaultValue);
  const baseId = useId();
  const listRef = useRef<HTMLDivElement>(null);

  const activeValue = value !== undefined ? value : internalValue;

  const setActiveValue = (nextValue: string) => {
    if (value === undefined) {
      setInternalValue(nextValue);
    }
    onValueChange?.(nextValue);
  };

  return (
    <TabsContext.Provider value={{ baseId, activeValue, setActiveValue, variant, listRef }}>
      <div className={cn("w-full min-w-0", className)}>{children}</div>
    </TabsContext.Provider>
  );
}

export interface TabsListProps {
  "aria-label"?: string;
  children: ReactNode;
  className?: string;
}

export function TabsList({ "aria-label": ariaLabel, children, className }: TabsListProps) {
  const { variant, listRef } = useTabsContext();

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      aria-orientation="horizontal"
      className={cn(
        variant === "underline"
          ? "flex max-w-full items-center gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_0_var(--border-subtle)]"
          : "inline-flex max-w-full items-center gap-1 overflow-x-auto overflow-y-hidden rounded-[var(--radius-md)] border border-border bg-subtle p-1",
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface TabsTriggerProps {
  value: string;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}

export function TabsTrigger({ value, disabled = false, children, className }: TabsTriggerProps) {
  const { baseId, activeValue, setActiveValue, variant, listRef } = useTabsContext();
  const isSelected = activeValue === value;
  const isFocusable = isSelected || activeValue.length === 0;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const list = listRef.current;
    if (!list) {
      return;
    }

    const tabs = Array.from(
      list.querySelectorAll<HTMLButtonElement>("[role='tab']:not([disabled])"),
    );
    const currentIndex = tabs.indexOf(event.currentTarget);
    if (currentIndex === -1 || tabs.length === 0) {
      return;
    }

    let targetIndex = -1;
    if (event.key === "ArrowRight") {
      targetIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      targetIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      targetIndex = 0;
    } else if (event.key === "End") {
      targetIndex = tabs.length - 1;
    }

    if (targetIndex === -1) {
      return;
    }

    event.preventDefault();
    const targetTab = tabs[targetIndex];
    if (!targetTab) {
      return;
    }
    targetTab.focus();
    const nextValue = targetTab.dataset.tabValue;
    if (nextValue) {
      setActiveValue(nextValue);
    }
  };

  return (
    <button
      id={`${baseId}-tab-${value}`}
      type="button"
      role="tab"
      data-tab-value={value}
      aria-selected={isSelected}
      aria-controls={`${baseId}-panel-${value}`}
      tabIndex={isFocusable && !disabled ? 0 : -1}
      disabled={disabled}
      onClick={() => setActiveValue(value)}
      onKeyDown={handleKeyDown}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none disabled:text-disabled-text",
        variant === "underline"
          ? cn(
              "border-b-2 px-3 py-2 text-sm",
              isSelected
                ? "border-accent text-accent-hover"
                : "border-transparent text-secondary-text hover:text-foreground",
            )
          : cn(
              "rounded-[var(--radius-sm)] px-3 py-1.5 text-xs",
              isSelected
                ? "border border-border-control bg-surface text-foreground shadow-xs"
                : "border border-transparent text-secondary-text hover:text-foreground",
            ),
        className,
      )}
    >
      {children}
    </button>
  );
}

export interface TabsContentProps {
  value: string;
  children: ReactNode;
  className?: string;
}

export function TabsContent({ value, children, className }: TabsContentProps) {
  const { baseId, activeValue } = useTabsContext();
  const isSelected = activeValue === value;

  return (
    <div
      id={`${baseId}-panel-${value}`}
      role="tabpanel"
      aria-labelledby={`${baseId}-tab-${value}`}
      tabIndex={isSelected ? 0 : -1}
      hidden={!isSelected}
      className={cn("mt-4 outline-none", FOCUS_RING_CLASS, className)}
    >
      {children}
    </div>
  );
}
