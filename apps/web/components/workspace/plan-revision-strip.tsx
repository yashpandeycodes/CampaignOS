"use client";

import { GitCompareArrows, History, RotateCw } from "lucide-react";
import { Alert, Badge, Button } from "@/components/ui";
import { formatInr } from "@/lib/formatters";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";
import type { CampaignPlanResponse } from "@/types/contracts";

export interface PlanRevisionStripProps {
  revisions: readonly CampaignPlanResponse[];
  activeIndex: number;
  onSelectRevision: (index: number) => void;
  comparableCount?: number;
  compareMode?: boolean;
  isMutating?: boolean;
  onToggleCompareMode?: () => void;
}

export function PlanRevisionStrip({
  revisions,
  activeIndex,
  onSelectRevision,
  comparableCount = 0,
  compareMode = false,
  isMutating = false,
  onToggleCompareMode,
}: PlanRevisionStripProps) {
  if (revisions.length <= 1 && !compareMode) {
    return null;
  }

  const latestIndex = revisions.length - 1;
  const isViewingHistorical = activeIndex < latestIndex;
  const canCompare = comparableCount >= 2 && Boolean(onToggleCompareMode);

  return (
    <div className="space-y-3" aria-label="In-session plan revisions">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-4 py-3 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-2 text-xs font-medium text-secondary-text">
          <History className="h-4 w-4 text-accent" aria-hidden="true" />
          <span>Session plan revisions ({revisions.length})</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Select plan revision">
            {revisions.map((rev, index) => {
              const isActive = index === activeIndex && !compareMode;
              const isOriginal = index === 0;
              const isLatest = index === latestIndex;
              const label = isOriginal
                ? "v1 · Original"
                : isLatest
                  ? `v${index + 1} · Current`
                  : `v${index + 1}`;
              const budgetLabel = rev.allocation ? formatInr(rev.allocation.budget_inr) : null;

              return (
                <button
                  key={`${rev.plan_id}-${index}`}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onSelectRevision(index)}
                  className={cn(
                    "inline-flex min-h-8 max-w-full cursor-pointer flex-wrap items-center gap-2 rounded-[var(--radius-md)] border px-3 py-1.5 text-left text-xs transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                    FOCUS_RING_CLASS,
                    isActive
                      ? "border-accent-border bg-selected font-semibold text-foreground"
                      : "border-border bg-subtle text-secondary-text hover:bg-hover hover:text-foreground",
                  )}
                >
                  <span>{label}</span>
                  <span className="break-all font-mono text-[11px] text-muted-text">
                    {rev.plan_id}
                  </span>
                  {rev.status === "approved" ? (
                    <Badge variant="positive" size="sm">
                      Approved
                    </Badge>
                  ) : null}
                  {budgetLabel ? (
                    <Badge variant={isActive ? "accent" : "neutral"} size="sm" className="tabular-nums">
                      {budgetLabel}
                    </Badge>
                  ) : null}
                </button>
              );
            })}
          </div>

          {canCompare ? (
            <Button
              type="button"
              variant={compareMode ? "primary" : "outline"}
              size="sm"
              disabled={isMutating}
              onClick={onToggleCompareMode}
              leadingIcon={<GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {compareMode ? "Close comparison" : "Compare versions"}
            </Button>
          ) : null}
        </div>
      </div>

      {isViewingHistorical && !compareMode ? (
        <Alert
          variant="info"
          title={`Inspecting ${activeIndex === 0 ? "original draft" : `revision v${activeIndex + 1}`} (read-only)`}
          description="You are viewing an earlier in-session snapshot. Return to the current draft before requesting additional refinements."
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              leadingIcon={<RotateCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              onClick={() => onSelectRevision(latestIndex)}
            >
              Return to latest
            </Button>
          }
        />
      ) : null}
    </div>
  );
}
