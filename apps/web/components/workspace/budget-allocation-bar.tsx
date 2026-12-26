"use client";

import { useMemo } from "react";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";
import { getCreatorColorClass, getCreatorPatternStyle } from "@/lib/creator-colors";
import { formatInr, formatPercent, formatShortAlias } from "@/lib/formatters";
import type { AllocationItem } from "@/types/contracts";

export interface BudgetAllocationBarProps {
  budgetInr: number;
  totalSpendInr: number;
  unallocatedBudgetInr: number;
  allocations: readonly AllocationItem[];
  selectedCreatorId: string | null;
  onSelectCreator: (creatorId: string | null) => void;
}

interface BarSegment {
  creator_id: string;
  display_alias: string;
  total_cost_inr: number;
  share_pct: number;
  width_pct: number;
  colorClass: string;
}

export function BudgetAllocationBar({
  budgetInr,
  totalSpendInr,
  unallocatedBudgetInr,
  allocations,
  selectedCreatorId,
  onSelectCreator,
}: BudgetAllocationBarProps) {
  const hasValidBudget = Number.isFinite(budgetInr) && budgetInr > 0;

  const { segments, unallocatedWidthPct, unallocatedSharePct } = useMemo(() => {
    if (!hasValidBudget) {
      return {
        segments: [] as BarSegment[],
        unallocatedWidthPct: 0,
        unallocatedSharePct: 0,
      };
    }

    const rawSegments: BarSegment[] = allocations.map((item) => {
      const derivedPct =
        Number.isFinite(item.total_cost_inr) && item.total_cost_inr >= 0
          ? (item.total_cost_inr / budgetInr) * 100
          : 0;
      const clampedShare = Math.min(100, Math.max(0, derivedPct));

      return {
        creator_id: item.creator_id,
        display_alias: item.display_alias,
        total_cost_inr: item.total_cost_inr,
        share_pct: clampedShare,
        width_pct: clampedShare,
        colorClass: getCreatorColorClass(item.creator_id),
      };
    });

    const rawUnallocated =
      Number.isFinite(unallocatedBudgetInr) && unallocatedBudgetInr >= 0
        ? Math.min(100, Math.max(0, (unallocatedBudgetInr / budgetInr) * 100))
        : 0;

    const totalWidth =
      rawSegments.reduce((acc, seg) => acc + seg.width_pct, 0) + rawUnallocated;

    if (totalWidth > 100) {
      const scale = 100 / totalWidth;
      return {
        segments: rawSegments.map((seg) => ({ ...seg, width_pct: seg.width_pct * scale })),
        unallocatedWidthPct: rawUnallocated * scale,
        unallocatedSharePct: rawUnallocated,
      };
    }

    return {
      segments: rawSegments,
      unallocatedWidthPct: rawUnallocated,
      unallocatedSharePct: rawUnallocated,
    };
  }, [allocations, budgetInr, hasValidBudget, unallocatedBudgetInr]);

  if (!hasValidBudget) {
    return (
      <div className="rounded-[var(--radius-md)] border border-border bg-subtle px-4 py-3 text-xs text-muted-text">
        Budget distribution bar is unavailable because total campaign budget is ₹0 or invalid.
      </div>
    );
  }

  const barSummary =
    allocations.length === 0 || totalSpendInr <= 0
      ? `Total budget ${formatInr(budgetInr)}, 100% unallocated.`
      : `Total budget ${formatInr(budgetInr)}: ${formatInr(totalSpendInr)} allocated across ${allocations.length} creator(s), ${formatInr(unallocatedBudgetInr)} unallocated.`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-muted-text">Budget distribution</h3>
        <span className="tabular-nums text-xs text-secondary-text">
          {formatInr(totalSpendInr)} allocated · {formatInr(unallocatedBudgetInr)} unallocated
        </span>
      </div>

      {/* Stacked visual bar paired with accessible summary & interactive legend below */}
      <div
        role="img"
        aria-label={barSummary}
        className="flex h-5 w-full overflow-hidden rounded-full border border-white/[0.06] bg-[#13171c] p-[2px] shadow-[var(--shadow-neu-inset)]"
      >
        {segments.map((seg) => {
          const isSelected = selectedCreatorId === seg.creator_id;
          const isDimmed = selectedCreatorId !== null && !isSelected;

          return (
            <div
              key={seg.creator_id}
              style={{ width: `${seg.width_pct}%`, ...getCreatorPatternStyle(seg.creator_id) }}
              title={`${seg.display_alias} (${seg.creator_id}): ${formatInr(seg.total_cost_inr)} (${formatPercent(seg.share_pct)})`}
              className={cn(
                "h-full border-r border-surface transition-opacity duration-[var(--duration-fast)] ease-[var(--ease-standard)] last:border-r-0",
                seg.colorClass,
                isDimmed ? "opacity-55" : "opacity-100",
                isSelected && "ring-2 ring-inset ring-surface",
              )}
            />
          );
        })}

        {unallocatedWidthPct > 0 ? (
          <div
            style={{
              width: `${unallocatedWidthPct}%`,
              backgroundImage:
                "repeating-linear-gradient(-45deg, transparent, transparent 4px, var(--border-subtle) 4px, var(--border-subtle) 8px)",
            }}
            title={`Unallocated reserve: ${formatInr(unallocatedBudgetInr)} (${formatPercent(unallocatedSharePct)})`}
            className={cn(
              "h-full bg-subtle transition-opacity duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
              selectedCreatorId !== null ? "opacity-45" : "opacity-100",
            )}
          />
        ) : null}
      </div>

      <ul
        aria-label="Budget allocation breakdown"
        className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3"
      >
        {segments.map((seg) => {
          const isSelected = selectedCreatorId === seg.creator_id;
          return (
            <li key={seg.creator_id} className="min-w-0">
              <button
                type="button"
                aria-pressed={isSelected}
                aria-label={`${seg.display_alias} · ${formatInr(seg.total_cost_inr)} (${formatPercent(seg.share_pct)})`}
                title={seg.display_alias}
                onClick={() => onSelectCreator(isSelected ? null : seg.creator_id)}
                className={cn(
                  "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-left transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                  FOCUS_RING_CLASS,
                  isSelected
                    ? "border-accent-border bg-selected"
                    : "border-border bg-surface hover:bg-hover",
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    style={getCreatorPatternStyle(seg.creator_id)}
                    className={cn("h-3 w-3 shrink-0 rounded-full", seg.colorClass)}
                  />
                  <span className="min-w-0 truncate text-xs font-medium text-foreground">
                    {formatShortAlias(seg.display_alias)}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-xs text-secondary-text">
                  {formatInr(seg.total_cost_inr)}{" "}
                  <span className="text-muted-text">({formatPercent(seg.share_pct)})</span>
                </span>
              </button>
            </li>
          );
        })}

        <li className="min-w-0">
          <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-dashed border-border bg-subtle px-3 py-2 text-xs">
            <span className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full border border-border-control bg-surface"
              />
              <span className="truncate font-medium text-secondary-text">Unallocated</span>
            </span>
            <span className="shrink-0 tabular-nums text-secondary-text">
              {formatInr(unallocatedBudgetInr)}{" "}
              <span className="text-muted-text">({formatPercent(unallocatedSharePct)})</span>
            </span>
          </div>
        </li>
      </ul>
    </div>
  );
}
