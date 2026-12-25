"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  GitCompare,
  Info,
  ShieldAlert,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Divider,
  EmptyState,
  IconButton,
  Panel,
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  Select,
} from "@/components/ui";
import { getCreatorColorClass, getCreatorPatternStyle } from "@/lib/creator-colors";
import {
  formatInr,
  formatIsoDate,
  formatNullableCpvInr,
  formatObjectiveLabel,
  formatPercent,
  formatShortAlias,
  formatSignedInrDelta,
  formatSignedPercentDelta,
  formatSignedViewsDelta,
  formatViewsCount,
} from "@/lib/formatters";
import type { RefinementActivityItem } from "@/lib/hooks/use-campaign-intake";
import {
  buildPlanComparison,
  getComparableRevisions,
  type CreatorAllocationChangeRow,
  type CreatorChangeCategory,
  type PlanComparisonResult,
} from "@/lib/plan-comparison";
import { isFallbackIdentifier } from "@/lib/provenance";
import {
  formatImpactMeta,
  formatVerdictMeta,
  SPECIALIST_AGENT_META,
} from "@/lib/specialist-adapter";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";
import type { CampaignPlanResponse, CreatorProfile } from "@/types/contracts";

export interface PlanComparisonViewProps {
  revisions: readonly CampaignPlanResponse[];
  creatorsById?: Readonly<Record<string, CreatorProfile>>;
  intermediateParentMap?: Readonly<Record<string, string | null>>;
  refinementActivities?: readonly RefinementActivityItem[];
  onReturnToCurrentPlan: () => void;
  onInspectCreatorForecast?: (creatorId: string, targetPlanId: string) => void;
  onInspectCreatorEvidence?: (creatorId: string, targetPlanId: string) => void;
}

function CreatorInspectLinks({
  creatorId,
  canInspectForecast,
  forecastTargetPlanId,
  evidenceTargetPlanId,
  onInspectCreatorForecast,
  onInspectCreatorEvidence,
}: {
  creatorId: string;
  canInspectForecast: boolean;
  forecastTargetPlanId: string;
  evidenceTargetPlanId: string;
  onInspectCreatorForecast?: (creatorId: string, targetPlanId: string) => void;
  onInspectCreatorEvidence?: (creatorId: string, targetPlanId: string) => void;
}) {
  if (!(onInspectCreatorForecast && canInspectForecast) && !onInspectCreatorEvidence) {
    return null;
  }
  return (
    <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
      {onInspectCreatorForecast && canInspectForecast ? (
        <button
          type="button"
          onClick={() => onInspectCreatorForecast(creatorId, forecastTargetPlanId)}
          className={cn(
            "inline-flex min-h-6 cursor-pointer items-center rounded px-2 py-0.5 text-accent-hover hover:underline",
            FOCUS_RING_CLASS,
          )}
        >
          Forecast
        </button>
      ) : null}
      {onInspectCreatorEvidence ? (
        <button
          type="button"
          onClick={() => onInspectCreatorEvidence(creatorId, evidenceTargetPlanId)}
          className={cn(
            "inline-flex min-h-6 cursor-pointer items-center rounded px-2 py-0.5 text-secondary-text hover:text-foreground hover:underline",
            FOCUS_RING_CLASS,
          )}
        >
          Evidence
        </button>
      ) : null}
    </div>
  );
}

type CreatorFilterKind = "all" | "changed" | "added_removed";

function formatCategoryBadge(row: CreatorAllocationChangeRow): {
  label: string;
  variant: "positive" | "review" | "accent" | "neutral";
} {
  const map: Record<
    CreatorChangeCategory,
    { label: string; variant: "positive" | "review" | "accent" | "neutral" }
  > = {
    newly_selected: { label: "Newly selected", variant: "accent" },
    no_longer_selected: { label: "No longer selected", variant: "review" },
    increased: { label: "Increased allocation", variant: "accent" },
    reduced: { label: "Reduced allocation", variant: "review" },
    unchanged: { label: "Unchanged", variant: "neutral" },
  };
  return map[row.category];
}

function DualDistributionBar({
  label,
  plan,
  scaleDenominator,
  scaleMode,
}: {
  label: string;
  plan: CampaignPlanResponse;
  scaleDenominator: number;
  scaleMode: "budget_inr" | "normalized";
}) {
  const alloc = plan.allocation!;
  const denominator =
    scaleMode === "budget_inr" ? Math.max(scaleDenominator, 1) : Math.max(alloc.budget_inr, 1);

  const barWidthPct =
    scaleMode === "budget_inr"
      ? Math.min(100, Math.max(0, (alloc.budget_inr / denominator) * 100))
      : 100;

  return (
    <div className="space-y-2 rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-foreground">{label}</span>
          <span className="break-all font-mono text-[11px] text-muted-text">{plan.plan_id}</span>
        </div>
        <span className="tabular-nums font-medium text-foreground">
          {formatInr(alloc.total_spend_inr)} spent of {formatInr(alloc.budget_inr)}
        </span>
      </div>

      {/* Outer track scaled to max budget when in INR scale mode */}
      <div className="relative h-5 w-full rounded-[var(--radius-sm)] bg-surface/60">
        <div
          role="img"
          aria-label={`${label}: ${formatInr(alloc.total_spend_inr)} spent of ${formatInr(
            alloc.budget_inr,
          )} (${formatInr(alloc.unallocated_budget_inr)} unallocated).`}
          className="flex h-full overflow-hidden rounded-[var(--radius-sm)] border border-border bg-surface"
          style={{ width: `${barWidthPct}%` }}
        >
          {alloc.allocations.map((item) => {
            const widthWithinPlan =
              alloc.budget_inr > 0
                ? Math.min(100, Math.max(0, (item.total_cost_inr / alloc.budget_inr) * 100))
                : 0;
            return (
              <div
                key={item.creator_id}
                className={cn(
                  "h-full border-r border-surface/60 last:border-r-0",
                  getCreatorColorClass(item.creator_id),
                )}
                style={{ width: `${widthWithinPlan}%`, ...getCreatorPatternStyle(item.creator_id) }}
                title={`${item.display_alias}: ${formatInr(item.total_cost_inr)} (${formatPercent(
                  item.share_of_budget_pct,
                )})`}
              />
            );
          })}
          {alloc.unallocated_budget_inr > 0 && alloc.budget_inr > 0 ? (
            <div
              className="h-full flex-1"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(135deg, var(--bg-disabled), var(--bg-disabled) 6px, var(--bg-surface) 6px, var(--bg-surface) 12px)",
              }}
              title={`Unallocated: ${formatInr(alloc.unallocated_budget_inr)}`}
            />
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {alloc.allocations.map((item) => (
          <span
            key={item.creator_id}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-surface px-2 py-0.5 text-secondary-text"
          >
            <span
              aria-hidden="true"
              style={getCreatorPatternStyle(item.creator_id)}
              className={cn("h-2.5 w-2.5 shrink-0 rounded-full", getCreatorColorClass(item.creator_id))}
            />
            <span className="font-medium text-foreground">
              {formatShortAlias(item.display_alias)}
            </span>
            <span className="tabular-nums">
              {formatInr(item.total_cost_inr)} ({formatPercent(item.share_of_budget_pct)})
            </span>
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-dashed border-border bg-surface px-2 py-0.5 text-muted-text">
          Unallocated: <span className="tabular-nums">{formatInr(alloc.unallocated_budget_inr)}</span>
        </span>
      </div>
    </div>
  );
}

function ComparisonContent({
  comparison,
  baselineLabel,
  revisedLabel,
  refinementActivities,
  onInspectCreatorForecast,
  onInspectCreatorEvidence,
}: {
  comparison: PlanComparisonResult;
  baselineLabel: string;
  revisedLabel: string;
  refinementActivities: readonly RefinementActivityItem[];
  onInspectCreatorForecast?: (creatorId: string, targetPlanId: string) => void;
  onInspectCreatorEvidence?: (creatorId: string, targetPlanId: string) => void;
}) {
  const [scaleMode, setScaleMode] = useState<"budget_inr" | "normalized">(
    comparison.baseline.allocation!.budget_inr !== comparison.revised.allocation!.budget_inr
      ? "budget_inr"
      : "normalized",
  );
  const [creatorFilter, setCreatorFilter] = useState<CreatorFilterKind>("all");

  const maxBudget = Math.max(
    comparison.baseline.allocation!.budget_inr,
    comparison.revised.allocation!.budget_inr,
  );

  const filteredCreatorRows = comparison.creatorChanges.filter((row) => {
    if (creatorFilter === "changed") return row.category !== "unchanged";
    if (creatorFilter === "added_removed") {
      return row.category === "newly_selected" || row.category === "no_longer_selected";
    }
    return true;
  });

  const matchingSessionActivity = refinementActivities.find(
    (item) => item.resultPlanId === comparison.revised.plan_id,
  );

  const cpvImproved =
    comparison.predictedCpvInr.delta !== null && comparison.predictedCpvInr.delta < 0;

  return (
    <div className="space-y-5">
      {/* Compatibility & provenance notices */}
      {comparison.compatibilityWarnings.length > 0 ? (
        <Alert
          variant="review"
          icon={<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
          title="Version comparability caveats detected"
          description={comparison.compatibilityWarnings.join(" ")}
        />
      ) : null}

      {/* 1. Decision trade-off summary */}
      <Panel padding="md" className="sm:p-6" aria-labelledby="comparison-tradeoff-heading">
        <PanelHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PanelTitle as="h2" id="comparison-tradeoff-heading">
              Decision trade-off summary
            </PanelTitle>
            <Badge variant="neutral" size="sm">
              {comparison.lineageLabel}
            </Badge>
          </div>
          <PanelDescription>
            Quantitative differences are derived transparently from validated backend allocations
            and scenario forecasts; qualitative trade-offs come verbatim from the backend plan.
          </PanelDescription>
        </PanelHeader>

        <PanelContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
              <p className="text-xs text-muted-text">Total budget</p>
              <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                {formatInr(comparison.budget.original ?? 0)} →{" "}
                {formatInr(comparison.budget.revised ?? 0)}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <Badge variant="neutral" size="sm" className="tabular-nums">
                  {comparison.budget.delta !== null
                    ? formatSignedInrDelta(comparison.budget.delta)
                    : "Unavailable"}
                </Badge>
                <span className="tabular-nums text-muted-text">
                  ({formatSignedPercentDelta(comparison.budget.percentDelta)})
                </span>
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
              <p className="text-xs text-muted-text">Allocated spend</p>
              <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                {formatInr(comparison.allocatedSpend.original ?? 0)} →{" "}
                {formatInr(comparison.allocatedSpend.revised ?? 0)}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <Badge variant="neutral" size="sm" className="tabular-nums">
                  {comparison.allocatedSpend.delta !== null
                    ? formatSignedInrDelta(comparison.allocatedSpend.delta)
                    : "Unavailable"}
                </Badge>
                <span className="tabular-nums text-muted-text">
                  ({formatSignedPercentDelta(comparison.allocatedSpend.percentDelta)})
                </span>
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-accent-border bg-selected p-3.5">
              <p className="text-xs font-medium text-accent-hover">
                Central scenario (sum of p50)
              </p>
              <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                {formatViewsCount(comparison.scenarioViews.p50.original)} →{" "}
                {formatViewsCount(comparison.scenarioViews.p50.revised)} views
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="tabular-nums font-medium text-secondary-text">
                  {comparison.scenarioViews.p50.delta !== null
                    ? formatSignedViewsDelta(comparison.scenarioViews.p50.delta)
                    : "Unavailable"}
                </span>
                <span className="tabular-nums text-muted-text">
                  ({formatSignedPercentDelta(comparison.scenarioViews.p50.percentDelta)})
                </span>
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
              <p className="text-xs text-muted-text">Campaign predicted CPV</p>
              <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                {formatNullableCpvInr(comparison.predictedCpvInr.original)} →{" "}
                {formatNullableCpvInr(comparison.predictedCpvInr.revised)}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                {cpvImproved ? (
                  <Badge variant="positive" size="sm" className="tabular-nums">
                    Lower est. CPV ({formatSignedPercentDelta(comparison.predictedCpvInr.percentDelta)})
                  </Badge>
                ) : (
                  <span className="tabular-nums text-muted-text">
                    {formatSignedPercentDelta(comparison.predictedCpvInr.percentDelta)}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5 text-xs">
              <p className="font-medium text-foreground">Backend-reported trade-offs ({revisedLabel})</p>
              {comparison.tradeoffs.revisedTradeoffs.length > 0 ? (
                <ul className="mt-2 space-y-1 text-secondary-text">
                  {comparison.tradeoffs.revisedTradeoffs.map((item, idx) => (
                    <li key={idx}>• {item}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-muted-text">No trade-offs reported.</p>
              )}
            </div>

            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-foreground">Backend rationale ({revisedLabel})</p>
                <span className="font-mono text-[11px] text-muted-text">
                  {comparison.revised.metadata.llm_provider} ·{" "}
                  {comparison.revised.metadata.llm_is_mock
                    ? isFallbackIdentifier(comparison.revised.metadata.llm_provider)
                      ? "Mock fallback"
                      : "Mock LLM"
                    : "Live LLM"}
                </span>
              </div>
              {comparison.tradeoffs.revisedWhyThisPlan.length > 0 ? (
                <ul className="mt-2 space-y-1 text-secondary-text">
                  {comparison.tradeoffs.revisedWhyThisPlan.map((item, idx) => (
                    <li key={idx}>• {item}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-muted-text">No plan rationale returned.</p>
              )}
            </div>
          </div>
        </PanelContent>
      </Panel>

      {/* 2. Budget & visual distribution comparison */}
      <Panel padding="md" className="sm:p-6" aria-labelledby="comparison-budget-heading">
        <PanelHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <PanelTitle as="h2" id="comparison-budget-heading">
                Budget allocation comparison
              </PanelTitle>
              <PanelDescription>
                Consistent creator colors let you track budget shifts across {baselineLabel} and{" "}
                {revisedLabel}.
              </PanelDescription>
            </div>

            <div
              role="group"
              aria-label="Comparison bar scale mode"
              className="inline-flex rounded-[var(--radius-md)] border border-border bg-subtle p-0.5 text-xs"
            >
              <button
                type="button"
                aria-pressed={scaleMode === "budget_inr"}
                onClick={() => setScaleMode("budget_inr")}
                className={cn(
                  "min-h-8 cursor-pointer rounded-[var(--radius-sm)] px-2.5 py-1 font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                  FOCUS_RING_CLASS,
                  scaleMode === "budget_inr"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-secondary-text hover:text-foreground",
                )}
              >
                Scaled by budget (₹)
              </button>
              <button
                type="button"
                aria-pressed={scaleMode === "normalized"}
                onClick={() => setScaleMode("normalized")}
                className={cn(
                  "min-h-8 cursor-pointer rounded-[var(--radius-sm)] px-2.5 py-1 font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                  FOCUS_RING_CLASS,
                  scaleMode === "normalized"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-secondary-text hover:text-foreground",
                )}
              >
                Normalized share (100%)
              </button>
            </div>
          </div>
        </PanelHeader>

        <PanelContent className="space-y-4">
          {scaleMode === "normalized" &&
          comparison.baseline.allocation!.budget_inr !==
            comparison.revised.allocation!.budget_inr ? (
            <Alert
              variant="info"
              icon={<Info className="mt-0.5 h-4 w-4 shrink-0 text-info-text" aria-hidden="true" />}
              title="Normalized percentage view"
              description="Each bar spans 100% of its own plan budget so you can compare creator share splits; switch to Scaled by budget (₹) to see the actual INR budget difference."
            />
          ) : null}

          <DualDistributionBar
            label={baselineLabel}
            plan={comparison.baseline}
            scaleDenominator={maxBudget}
            scaleMode={scaleMode}
          />
          <DualDistributionBar
            label={revisedLabel}
            plan={comparison.revised}
            scaleDenominator={maxBudget}
            scaleMode={scaleMode}
          />

          <dl className="grid grid-cols-1 gap-3 border-t border-border pt-3 text-xs min-[390px]:grid-cols-2 xl:grid-cols-4">
            <div>
              <dt className="text-muted-text">Unallocated budget</dt>
              <dd className="mt-0.5 tabular-nums font-medium text-foreground">
                {formatInr(comparison.unallocatedBudget.original ?? 0)} →{" "}
                {formatInr(comparison.unallocatedBudget.revised ?? 0)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-text">Unallocated change</dt>
              <dd className="mt-0.5 tabular-nums font-medium text-foreground">
                {comparison.unallocatedBudget.delta !== null
                  ? formatSignedInrDelta(comparison.unallocatedBudget.delta)
                  : "Unavailable"}{" "}
                ({formatSignedPercentDelta(comparison.unallocatedBudget.percentDelta)})
              </dd>
            </div>
            <div>
              <dt className="text-muted-text">Selected creators</dt>
              <dd className="mt-0.5 tabular-nums font-medium text-foreground">
                {comparison.selectedCreatorCount.original} →{" "}
                {comparison.selectedCreatorCount.revised}
              </dd>
            </div>
            <div>
              <dt className="text-muted-text">Total allocated posts</dt>
              <dd className="mt-0.5 tabular-nums font-medium text-foreground">
                {comparison.totalPostsAllocated.original} → {comparison.totalPostsAllocated.revised}{" "}
                posts
              </dd>
            </div>
          </dl>
        </PanelContent>
      </Panel>

      {/* 3. Creator-level allocation changes */}
      <Panel padding="md" className="sm:p-6" aria-labelledby="comparison-creators-heading">
        <PanelHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PanelTitle as="h2" id="comparison-creators-heading">
              Creator-level allocation changes
            </PanelTitle>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter creator changes">
              {(
                [
                  { id: "all", label: `All (${comparison.creatorChanges.length})` },
                  {
                    id: "changed",
                    label: `Changed (${
                      comparison.creatorChanges.filter((c) => c.category !== "unchanged").length
                    })`,
                  },
                  {
                    id: "added_removed",
                    label: `Added / dropped (${
                      comparison.creatorChanges.filter(
                        (c) =>
                          c.category === "newly_selected" || c.category === "no_longer_selected",
                      ).length
                    })`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={creatorFilter === tab.id}
                  onClick={() => setCreatorFilter(tab.id)}
                  className={cn(
                    "min-h-8 cursor-pointer rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                    FOCUS_RING_CLASS,
                    creatorFilter === tab.id
                      ? "border-accent-border bg-selected text-foreground"
                      : "border-border bg-subtle text-secondary-text hover:bg-hover",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          <PanelDescription>
            Creators are matched strictly by anonymized creator_id. Change statuses reflect
            allocated posts and INR spend rather than percentage share alone.
          </PanelDescription>
        </PanelHeader>

        <PanelContent>
          {filteredCreatorRows.length === 0 ? (
            <EmptyState
              title="No creator allocation changes in this filter"
              description="All creators in the selected view remain unchanged or outside this filter."
              action={
                creatorFilter !== "all" ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setCreatorFilter("all")}
                  >
                    Show all creators
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              {/* Desktop xl+ comparison table */}
              <div className="hidden overflow-x-auto xl:block">
                <table className="w-full border-collapse text-left text-sm">
                  <caption className="sr-only">
                    Creator allocation changes between baseline and revised plan versions
                  </caption>
                  <thead>
                    <tr className="border-b border-border text-xs font-medium text-muted-text">
                      <th scope="col" className="py-2.5 pr-3">
                        Creator
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        Status
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        Posts
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        Spend (INR)
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        Spend delta
                      </th>
                      <th scope="col" className="py-2.5 pl-3">
                        Backend rationale / outcome
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredCreatorRows.map((row) => {
                      const badge = formatCategoryBadge(row);
                      return (
                        <tr key={row.creator_id} className="align-top">
                          <td className="py-3 pr-3">
                            <div className="flex items-center gap-2">
                              <span
                                aria-hidden="true"
                                style={getCreatorPatternStyle(row.creator_id)}
                                className={cn(
                                  "h-2.5 w-2.5 shrink-0 rounded-full",
                                  getCreatorColorClass(row.creator_id),
                                )}
                              />
                              <span className="font-medium text-foreground">
                                {row.display_alias}
                              </span>
                            </div>
                            <span className="mt-0.5 block font-mono text-xs text-muted-text">
                              {row.creator_id}
                            </span>
                            <CreatorInspectLinks
                              creatorId={row.creator_id}
                              canInspectForecast={row.revised_posts > 0 || row.original_posts > 0}
                              forecastTargetPlanId={
                                row.revised_posts > 0
                                  ? comparison.revised.plan_id
                                  : comparison.baseline.plan_id
                              }
                              evidenceTargetPlanId={
                                comparison.revised.agent_recommendations.some(
                                  (r) => r.creator_id === row.creator_id,
                                )
                                  ? comparison.revised.plan_id
                                  : comparison.baseline.plan_id
                              }
                              onInspectCreatorForecast={onInspectCreatorForecast}
                              onInspectCreatorEvidence={onInspectCreatorEvidence}
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-col items-start gap-1">
                              <Badge variant={badge.variant} size="sm">
                                {badge.label}
                              </Badge>
                              {row.explicitly_excluded ? (
                                <Badge variant="review" size="sm">
                                  Excluded
                                </Badge>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-foreground">
                            {row.original_posts} → {row.revised_posts}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-foreground">
                            {formatInr(row.original_cost_inr)} → {formatInr(row.revised_cost_inr)}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums font-semibold text-foreground">
                            {formatSignedInrDelta(row.delta_cost_inr)}
                          </td>
                          <td className="max-w-xs py-3 pl-3 text-xs leading-relaxed text-secondary-text">
                            {row.revised_reason ??
                              row.revised_skipped_reason ??
                              row.original_reason ??
                              "Unavailable"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Stacked cards below xl */}
              <div className="space-y-3 xl:hidden">
                {filteredCreatorRows.map((row) => {
                  const badge = formatCategoryBadge(row);
                  return (
                    <div
                      key={row.creator_id}
                      className="space-y-2.5 rounded-[var(--radius-md)] border border-border bg-subtle p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              style={getCreatorPatternStyle(row.creator_id)}
                              className={cn(
                                "h-2.5 w-2.5 shrink-0 rounded-full",
                                getCreatorColorClass(row.creator_id),
                              )}
                            />
                            <span className="font-semibold text-foreground">
                              {row.display_alias}
                            </span>
                          </div>
                          <span className="font-mono text-muted-text">{row.creator_id}</span>
                          <CreatorInspectLinks
                            creatorId={row.creator_id}
                            canInspectForecast={row.revised_posts > 0 || row.original_posts > 0}
                            forecastTargetPlanId={
                              row.revised_posts > 0
                                ? comparison.revised.plan_id
                                : comparison.baseline.plan_id
                            }
                            evidenceTargetPlanId={
                              comparison.revised.agent_recommendations.some(
                                (r) => r.creator_id === row.creator_id,
                              )
                                ? comparison.revised.plan_id
                                : comparison.baseline.plan_id
                            }
                            onInspectCreatorForecast={onInspectCreatorForecast}
                            onInspectCreatorEvidence={onInspectCreatorEvidence}
                          />
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <Badge variant={badge.variant} size="sm">
                            {badge.label}
                          </Badge>
                          {row.explicitly_excluded ? (
                            <Badge variant="review" size="sm">
                              Excluded
                            </Badge>
                          ) : null}
                        </div>
                      </div>

                      <dl className="grid grid-cols-2 gap-2.5 border-t border-border pt-2 sm:grid-cols-3">
                        <div>
                          <dt className="text-muted-text">Posts</dt>
                          <dd className="mt-0.5 tabular-nums font-medium text-foreground">
                            {row.original_posts} → {row.revised_posts}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-text">Spend</dt>
                          <dd className="mt-0.5 tabular-nums font-medium text-foreground">
                            {formatInr(row.original_cost_inr)} → {formatInr(row.revised_cost_inr)}
                          </dd>
                        </div>
                        <div className="col-span-2 sm:col-span-1">
                          <dt className="text-muted-text">Delta</dt>
                          <dd className="mt-0.5 tabular-nums font-semibold text-foreground">
                            {formatSignedInrDelta(row.delta_cost_inr)}
                          </dd>
                        </div>
                      </dl>

                      <p className="border-t border-border pt-2 leading-relaxed text-secondary-text">
                        {row.revised_reason ??
                          row.revised_skipped_reason ??
                          row.original_reason ??
                          "Unavailable"}
                      </p>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </PanelContent>
      </Panel>

      {/* 4. Prediction scenario comparison */}
      <Panel padding="md" className="sm:p-6" aria-labelledby="comparison-predictions-heading">
        <PanelHeader>
          <PanelTitle as="h2" id="comparison-predictions-heading">
            Prediction scenario comparison
          </PanelTitle>
          <PanelDescription>
            Summed scenario estimates across allocated creators. Summed creator p50s are not a
            statistically established campaign-level median, and differences may reflect both budget
            and roster/constraint adjustments.
          </PanelDescription>
        </PanelHeader>

        <PanelContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5 text-xs">
              <p className="text-muted-text">Low scenario</p>
              <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                {formatViewsCount(comparison.scenarioViews.low.original)} →{" "}
                {formatViewsCount(comparison.scenarioViews.low.revised)} views
              </p>
              <p className="mt-1 tabular-nums text-muted-text">
                {comparison.scenarioViews.low.delta !== null
                  ? formatSignedViewsDelta(comparison.scenarioViews.low.delta)
                  : "Unavailable"}{" "}
                ({formatSignedPercentDelta(comparison.scenarioViews.low.percentDelta)})
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-accent-border bg-selected p-3.5 text-xs">
              <p className="font-medium text-accent-hover">Central scenario (sum of p50)</p>
              <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                {formatViewsCount(comparison.scenarioViews.p50.original)} →{" "}
                {formatViewsCount(comparison.scenarioViews.p50.revised)} views
              </p>
              <p className="mt-1 tabular-nums text-secondary-text">
                {comparison.scenarioViews.p50.delta !== null
                  ? formatSignedViewsDelta(comparison.scenarioViews.p50.delta)
                  : "Unavailable"}{" "}
                ({formatSignedPercentDelta(comparison.scenarioViews.p50.percentDelta)})
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5 text-xs">
              <p className="text-muted-text">High scenario</p>
              <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                {formatViewsCount(comparison.scenarioViews.high.original)} →{" "}
                {formatViewsCount(comparison.scenarioViews.high.revised)} views
              </p>
              <p className="mt-1 tabular-nums text-muted-text">
                {comparison.scenarioViews.high.delta !== null
                  ? formatSignedViewsDelta(comparison.scenarioViews.high.delta)
                  : "Unavailable"}{" "}
                ({formatSignedPercentDelta(comparison.scenarioViews.high.percentDelta)})
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5 text-xs">
              <p className="text-muted-text">Campaign predicted CPV</p>
              <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                {formatNullableCpvInr(comparison.predictedCpvInr.original)} →{" "}
                {formatNullableCpvInr(comparison.predictedCpvInr.revised)}
              </p>
              <p className="mt-1 tabular-nums text-muted-text">
                {formatSignedPercentDelta(comparison.predictedCpvInr.percentDelta)}
              </p>
            </div>
          </div>

          <Alert
            variant={
              comparison.scenarioViews.baselineCalibrated &&
              comparison.scenarioViews.revisedCalibrated
                ? "info"
                : "review"
            }
            icon={
              <Info
                className={cn(
                  "mt-0.5 h-4 w-4 shrink-0",
                  comparison.scenarioViews.baselineCalibrated &&
                    comparison.scenarioViews.revisedCalibrated
                    ? "text-info-text"
                    : "text-review-accent",
                )}
                aria-hidden="true"
              />
            }
            title={
              comparison.scenarioViews.baselineCalibrated &&
              comparison.scenarioViews.revisedCalibrated
                ? "Calibrated campaign-level interval"
                : "Uncalibrated scenario range — not a calibrated probability interval"
            }
            description={comparison.scenarioViews.note}
          />
        </PanelContent>
      </Panel>

      {/* 5. Constraints & specialist assessment changes */}
      <Panel padding="md" className="sm:p-6" aria-labelledby="comparison-constraints-heading">
        <PanelHeader>
          <PanelTitle as="h2" id="comparison-constraints-heading">
            Constraint & specialist assessment changes
          </PanelTitle>
          <PanelDescription>
            Authoritative interpreted parameters, disagreement count changes, and backend-recorded
            specialist recommendation shifts.
          </PanelDescription>
        </PanelHeader>

        <PanelContent className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-2 rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
              <p className="font-semibold text-foreground">Authoritative plan parameters</p>
              <dl className="space-y-1.5">
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                  <dt className="text-muted-text">Objective</dt>
                  <dd className="break-words text-left font-medium text-foreground sm:text-right">
                    {formatObjectiveLabel(comparison.constraintsComparison.baselineObjective)} →{" "}
                    {formatObjectiveLabel(comparison.constraintsComparison.revisedObjective)}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                  <dt className="text-muted-text">Optimizer objective used</dt>
                  <dd className="break-all text-left font-mono text-foreground sm:text-right">
                    {comparison.constraintsComparison.baselineObjectiveUsed} →{" "}
                    {comparison.constraintsComparison.revisedObjectiveUsed}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                  <dt className="text-muted-text">Optimizer status</dt>
                  <dd className="break-all text-left font-mono text-foreground sm:text-right">
                    {comparison.constraintsComparison.baselineOptimizerStatus} →{" "}
                    {comparison.constraintsComparison.revisedOptimizerStatus}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                  <dt className="text-muted-text">Skipped candidates</dt>
                  <dd className="tabular-nums text-left font-medium text-foreground sm:text-right">
                    {comparison.constraintsComparison.baselineSkippedCount} →{" "}
                    {comparison.constraintsComparison.revisedSkippedCount}
                  </dd>
                </div>
              </dl>

              {matchingSessionActivity ? (
                <div className="border-t border-border pt-2">
                  <p className="text-muted-text">Session instruction submitted for revised draft:</p>
                  <p className="mt-0.5 font-medium text-foreground">
                    &ldquo;{matchingSessionActivity.instructionText}&rdquo;
                  </p>
                </div>
              ) : null}
            </div>

            <div className="space-y-2 rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
              <p className="font-semibold text-foreground">Specialist & disagreement shifts</p>
              <dl className="space-y-1.5">
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                  <dt className="text-muted-text">Reported disagreements</dt>
                  <dd className="tabular-nums text-left font-medium text-foreground sm:text-right">
                    {comparison.specialistChanges.baselineDisagreementCount} →{" "}
                    {comparison.specialistChanges.revisedDisagreementCount}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                  <dt className="text-muted-text">Creators with review / hold checks</dt>
                  <dd className="tabular-nums text-left font-medium text-foreground sm:text-right">
                    {comparison.specialistChanges.baselineReviewFlaggedCount} →{" "}
                    {comparison.specialistChanges.revisedReviewFlaggedCount}
                  </dd>
                </div>
              </dl>

              {comparison.specialistChanges.disagreementItems.length === 0 ? (
                <p className="border-t border-border pt-2 text-muted-text">
                  No agent disagreements were reported in either compared plan.
                </p>
              ) : (
                <ul className="space-y-1.5 border-t border-border pt-2">
                  {comparison.specialistChanges.disagreementItems.map((item) => {
                    const impact = formatImpactMeta(item.record.impact_on_plan);
                    return (
                      <li key={item.key} className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={item.status === "new" ? "review" : "neutral"}
                            size="sm"
                          >
                            {item.status === "new"
                              ? "New"
                              : item.status === "persisted"
                                ? "Persisted"
                                : "No longer in plan"}
                          </Badge>
                          <span className="font-medium text-foreground">{item.display_alias}</span>
                          <Badge variant={impact.variant} size="sm">
                            {impact.label}
                          </Badge>
                        </div>
                        <p className="text-secondary-text">{item.record.resolution}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {comparison.specialistChanges.verdictShifts.length > 0 ? (
            <>
              <Divider />
              <div className="space-y-2">
                <p className="font-medium text-foreground">
                  Specialist verdict changes ({comparison.specialistChanges.verdictShifts.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {comparison.specialistChanges.verdictShifts.map((shift) => {
                    const fromMeta = formatVerdictMeta(shift.baseline_verdict);
                    const toMeta = formatVerdictMeta(shift.revised_verdict);
                    return (
                      <div
                        key={`${shift.creator_id}-${shift.agent}`}
                        className="flex flex-wrap items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-subtle px-2.5 py-1.5"
                      >
                        <span className="font-medium text-foreground">{shift.display_alias}</span>
                        <span className="text-muted-text">
                          ({SPECIALIST_AGENT_META[shift.agent].name}):
                        </span>
                        <Badge variant={fromMeta.variant} size="sm">
                          {fromMeta.label}
                        </Badge>
                        <span aria-hidden="true">→</span>
                        <Badge variant={toMeta.variant} size="sm">
                          {toMeta.label}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : null}
        </PanelContent>
      </Panel>
    </div>
  );
}

export function PlanComparisonView({
  revisions,
  creatorsById,
  intermediateParentMap,
  refinementActivities = [],
  onReturnToCurrentPlan,
  onInspectCreatorForecast,
  onInspectCreatorEvidence,
}: PlanComparisonViewProps) {
  const comparableRevisions = getComparableRevisions(revisions);
  const defaultBaselineId = comparableRevisions[0]?.plan_id ?? "";
  const defaultRevisedId =
    comparableRevisions[comparableRevisions.length - 1]?.plan_id ?? "";

  const [selectedBaselineId, setSelectedBaselineId] = useState<string>(defaultBaselineId);
  const [selectedRevisedId, setSelectedRevisedId] = useState<string>(defaultRevisedId);

  const baselinePlan =
    comparableRevisions.find((r) => r.plan_id === selectedBaselineId) ??
    comparableRevisions[0] ??
    null;
  const revisedPlan =
    comparableRevisions.find((r) => r.plan_id === selectedRevisedId) ??
    comparableRevisions[comparableRevisions.length - 1] ??
    null;

  if (comparableRevisions.length < 2 || !baselinePlan || !revisedPlan) {
    return (
      <Panel padding="md" className="sm:p-6">
        <PanelTitle as="h1" className="sr-only">
          Compare campaign plan versions
        </PanelTitle>
        <EmptyState
          headingAs="h2"
          icon={<GitCompare className="h-5 w-5" aria-hidden="true" />}
          title="At least two valid plans are needed to compare"
          description="Submit a refinement instruction first so you can compare the original and revised campaign drafts side-by-side."
          action={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leadingIcon={<ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              onClick={onReturnToCurrentPlan}
            >
              Return to current plan
            </Button>
          }
        />
      </Panel>
    );
  }

  const formatRevLabel = (rev: CampaignPlanResponse, idx: number) => {
    const isLatest = idx === comparableRevisions.length - 1;
    const prefix = idx === 0 ? "v1 · Original" : isLatest ? `v${idx + 1} · Current` : `v${idx + 1}`;
    const statusTag = rev.status === "approved" ? " [Approved]" : "";
    return `${prefix} (${rev.plan_id} · ${formatInr(rev.allocation!.budget_inr)})${statusTag}`;
  };

  const baselineIndex = comparableRevisions.findIndex((r) => r.plan_id === baselinePlan.plan_id);
  const revisedIndex = comparableRevisions.findIndex((r) => r.plan_id === revisedPlan.plan_id);
  const baselineShort = baselineIndex === 0 ? "v1 · Original" : `v${baselineIndex + 1}`;
  const revisedShort =
    revisedIndex === comparableRevisions.length - 1
      ? `v${revisedIndex + 1} · Current`
      : `v${revisedIndex + 1}`;

  const outcome = buildPlanComparison(baselinePlan, revisedPlan, {
    creatorsById,
    intermediateParentMap,
  });

  const handleSwap = () => {
    const bId = baselinePlan.plan_id;
    const rId = revisedPlan.plan_id;
    setSelectedBaselineId(rId);
    setSelectedRevisedId(bId);
  };

  return (
    <div className="space-y-5">
      <Panel padding="md" className="sm:p-6" aria-labelledby="plan-comparison-header">
        <PanelHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <PanelTitle as="h1" id="plan-comparison-header">
                Compare campaign plan versions
              </PanelTitle>
              <PanelDescription>
                In-session revision labels (v1, v2) reflect snapshots stored during this session;{" "}
                <code className="font-mono text-xs">plan_id</code> and{" "}
                <code className="font-mono text-xs">as_of_date</code> are authoritative.
              </PanelDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 self-start"
              leadingIcon={<ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              onClick={onReturnToCurrentPlan}
            >
              Return to current plan
            </Button>
          </div>
        </PanelHeader>

        <PanelContent>
          <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border bg-subtle p-3.5 lg:flex-row lg:items-end">
            <div className="min-w-0 flex-1 space-y-1">
              <label htmlFor="compare-baseline-select" className="block text-xs font-medium text-muted-text">
                Baseline version (From)
              </label>
              <Select
                id="compare-baseline-select"
                size="sm"
                value={baselinePlan.plan_id}
                onChange={(e) => setSelectedBaselineId(e.target.value)}
                options={comparableRevisions.map((rev, idx) => ({
                  value: rev.plan_id,
                  label: formatRevLabel(rev, idx),
                }))}
              />
            </div>

            <div className="flex justify-center lg:pb-0.5">
              <IconButton
                type="button"
                variant="outline"
                size="sm"
                aria-label="Swap compared revisions"
                title="Swap compared revisions"
                icon={<ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={handleSwap}
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <label htmlFor="compare-revised-select" className="block text-xs font-medium text-muted-text">
                Revised version (To)
              </label>
              <Select
                id="compare-revised-select"
                size="sm"
                value={revisedPlan.plan_id}
                onChange={(e) => setSelectedRevisedId(e.target.value)}
                options={comparableRevisions.map((rev, idx) => ({
                  value: rev.plan_id,
                  label: formatRevLabel(rev, idx),
                }))}
              />
            </div>
          </div>

          {baselinePlan.status === "approved" || revisedPlan.status === "approved" ? (
            <div className="mt-3 flex items-center gap-2 text-xs text-positive-text">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                One of the compared versions is approved ({formatIsoDate(revisedPlan.approved_at ?? baselinePlan.approved_at ?? "")}).
              </span>
            </div>
          ) : null}
        </PanelContent>
      </Panel>

      {!outcome.eligible ? (
        <Panel padding="md" className="sm:p-6">
          <EmptyState
            headingAs="h2"
            icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
            title="Select two distinct comparable drafts"
            description={outcome.reason}
          />
        </Panel>
      ) : (
        <ComparisonContent
          key={`${outcome.baseline.plan_id}-${outcome.revised.plan_id}`}
          comparison={outcome}
          baselineLabel={baselineShort}
          revisedLabel={revisedShort}
          refinementActivities={refinementActivities}
          onInspectCreatorForecast={onInspectCreatorForecast}
          onInspectCreatorEvidence={onInspectCreatorEvidence}
        />
      )}
    </div>
  );
}
