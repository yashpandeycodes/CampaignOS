"use client";

import { Ban, FileSearch, Pin, RotateCcw, Users } from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  Panel,
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  Select,
} from "@/components/ui";
import { formatConfidenceLevel, formatShortAlias } from "@/lib/formatters";
import type { StagedCreatorConstraints } from "@/lib/hooks/use-campaign-intake";
import {
  formatVerdictMeta,
  SPECIALIST_AGENT_META,
  SPECIALIST_AGENTS,
  type CreatorAllocationStatus,
  type CreatorSpecialistRowViewModel,
} from "@/lib/specialist-adapter";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";
import type { AgentName, AgentRecommendation, Verdict } from "@/types/contracts";

export type AllocationFilterValue = "all" | "selected" | "skipped";

export interface SpecialistFilterState {
  allocation: AllocationFilterValue;
  agent: AgentName | "all";
  verdict: Verdict | "all";
  disagreementsOnly: boolean;
}

export const DEFAULT_SPECIALIST_FILTERS: SpecialistFilterState = {
  allocation: "all",
  agent: "all",
  verdict: "all",
  disagreementsOnly: false,
};

function formatStatusBadge(status: CreatorAllocationStatus, posts: number) {
  if (status === "selected") {
    return {
      label: `Selected (${posts} ${posts === 1 ? "post" : "posts"})`,
      variant: "accent" as const,
    };
  }
  if (status === "skipped") {
    return { label: "Skipped", variant: "review" as const };
  }
  if (status === "no_allocation") {
    return { label: "No allocation", variant: "neutral" as const };
  }
  return { label: "Not in allocation", variant: "neutral" as const };
}

function SpecialistCell({
  agentName,
  recs,
  highlighted,
  clampSummary = true,
}: {
  agentName: string;
  recs: readonly AgentRecommendation[];
  highlighted: boolean;
  clampSummary?: boolean;
}) {
  const primary = recs[0] ?? null;
  if (!primary) {
    return (
      <div
        className={cn(
          "rounded-[var(--radius-sm)] border border-dashed border-border bg-subtle px-2.5 py-2 text-xs",
          highlighted && "border-accent-border",
        )}
      >
        <Badge variant="neutral" size="sm">
          Unavailable
        </Badge>
        <p className="mt-1 text-[11px] text-muted-text">No {agentName} note returned.</p>
      </div>
    );
  }

  const verdictMeta = formatVerdictMeta(primary.verdict);
  return (
    <div
      className={cn(
        "space-y-1.5 rounded-[var(--radius-sm)] border border-transparent p-1",
        highlighted && "border-accent-border bg-selected/60 p-2",
      )}
    >
      <div className="flex flex-wrap items-center gap-1">
        <Badge variant={verdictMeta.variant} size="sm" title={`Raw verdict: ${primary.verdict}`}>
          {verdictMeta.label}
        </Badge>
        <Badge variant={primary.confidence_level === "low" ? "review" : "neutral"} size="sm">
          {formatConfidenceLevel(primary.confidence_level)}
        </Badge>
        {recs.length > 1 ? (
          <Badge variant="neutral" size="sm" className="tabular-nums">
            +{recs.length - 1} more
          </Badge>
        ) : null}
      </div>
      <p
        className={cn(
          "text-xs leading-relaxed text-secondary-text",
          clampSummary && "line-clamp-2",
        )}
      >
        {primary.summary}
      </p>
    </div>
  );
}

export interface CreatorSpecialistMatrixProps {
  creators: readonly CreatorSpecialistRowViewModel[];
  filters: SpecialistFilterState;
  onFiltersChange: (next: SpecialistFilterState) => void;
  selectedCreatorId: string | null;
  onSelectCreator: (creatorId: string | null) => void;
  onInspectCreatorEvidence: (creatorId: string, focusAgent?: AgentName) => void;
  stagedConstraints?: StagedCreatorConstraints;
  constraintActionsDisabled?: boolean;
  onTogglePinCreator?: (creatorId: string) => void;
  onToggleExcludeCreator?: (creatorId: string) => void;
}

export function filterSpecialistCreators(
  creators: readonly CreatorSpecialistRowViewModel[],
  filters: SpecialistFilterState,
): CreatorSpecialistRowViewModel[] {
  return creators.filter((row) => {
    if (filters.allocation === "selected" && row.allocation_status !== "selected") {
      return false;
    }
    if (filters.allocation === "skipped" && row.allocation_status !== "skipped") {
      return false;
    }
    if (filters.disagreementsOnly && !row.has_disagreement) {
      return false;
    }

    if (filters.agent !== "all") {
      const agentRecs = row.recommendations_by_agent[filters.agent];
      if (agentRecs.length === 0) {
        return false;
      }
      if (
        filters.verdict !== "all" &&
        !agentRecs.some((rec) => rec.verdict === filters.verdict)
      ) {
        return false;
      }
    } else if (filters.verdict !== "all") {
      const matchesAnyAgent = SPECIALIST_AGENTS.some((agent) =>
        row.recommendations_by_agent[agent].some((rec) => rec.verdict === filters.verdict),
      );
      if (!matchesAnyAgent) {
        return false;
      }
    }

    return true;
  });
}

export function CreatorSpecialistMatrix({
  creators,
  filters,
  onFiltersChange,
  selectedCreatorId,
  onSelectCreator,
  onInspectCreatorEvidence,
  stagedConstraints,
  constraintActionsDisabled = false,
  onTogglePinCreator,
  onToggleExcludeCreator,
}: CreatorSpecialistMatrixProps) {
  const filteredCreators = filterSpecialistCreators(creators, filters);
  const disagreementCount = creators.filter((row) => row.has_disagreement).length;
  const hasActiveFilters =
    filters.allocation !== "all" ||
    filters.agent !== "all" ||
    filters.verdict !== "all" ||
    filters.disagreementsOnly;

  const visibleAgents =
    filters.agent === "all" ? SPECIALIST_AGENTS : ([filters.agent] as const);

  return (
    <Panel
      id="specialist-matrix"
      padding="md"
      className="scroll-mt-28 sm:p-6 lg:scroll-mt-20"
      aria-labelledby="creator-specialist-matrix-heading"
    >
      <PanelHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PanelTitle as="h2" id="creator-specialist-matrix-heading">
            Creator evidence matrix
          </PanelTitle>
          <Badge variant="neutral" size="sm" className="tabular-nums">
            Showing {filteredCreators.length} of {creators.length}
          </Badge>
        </div>
        <PanelDescription>
          Compare Trend Scout, Influencer Intel, and Campaign Auditor positions per creator,
          including skipped or unallocated candidates, and inspect raw evidence details.
        </PanelDescription>
      </PanelHeader>

      <PanelContent className="space-y-4">
        {/* Lightweight filter toolbar */}
        <div
          aria-label="Filter specialist recommendations"
          className="grid grid-cols-1 gap-2 rounded-[var(--radius-md)] border border-border bg-subtle p-3 sm:flex sm:flex-wrap sm:items-center"
        >
          <div className="w-full sm:w-auto sm:min-w-[140px]">
            <Select
              aria-label="Filter by allocation status"
              size="sm"
              value={filters.allocation}
              onChange={(e) =>
                onFiltersChange({
                  ...filters,
                  allocation: e.target.value as AllocationFilterValue,
                })
              }
              options={[
                { value: "all", label: "All creators" },
                { value: "selected", label: "Selected creators" },
                { value: "skipped", label: "Skipped creators" },
              ]}
            />
          </div>

          <div className="w-full sm:w-auto sm:min-w-[155px]">
            <Select
              aria-label="Filter by specialist"
              size="sm"
              value={filters.agent}
              onChange={(e) =>
                onFiltersChange({
                  ...filters,
                  agent: e.target.value as AgentName | "all",
                })
              }
              options={[
                { value: "all", label: "All specialists" },
                { value: "trend_scout", label: "Trend Scout" },
                { value: "influencer_intel", label: "Influencer Intel" },
                { value: "campaign_auditor", label: "Campaign Auditor" },
              ]}
            />
          </div>

          <div className="w-full sm:w-auto sm:min-w-[175px]">
            <Select
              aria-label="Filter by verdict"
              size="sm"
              value={filters.verdict}
              onChange={(e) =>
                onFiltersChange({
                  ...filters,
                  verdict: e.target.value as Verdict | "all",
                })
              }
              options={[
                { value: "all", label: "All verdicts" },
                { value: "back", label: "Supports selection" },
                { value: "caution", label: "Caution" },
                { value: "needs_review", label: "Review recommended" },
                { value: "skip", label: "Hold" },
              ]}
            />
          </div>

          <Button
            type="button"
            variant={filters.disagreementsOnly ? "primary" : "secondary"}
            size="sm"
            aria-pressed={filters.disagreementsOnly}
            onClick={() =>
              onFiltersChange({
                ...filters,
                disagreementsOnly: !filters.disagreementsOnly,
              })
            }
          >
            Disagreements only ({disagreementCount})
          </Button>

          {hasActiveFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leadingIcon={<RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              onClick={() => onFiltersChange(DEFAULT_SPECIALIST_FILTERS)}
            >
              Reset filters
            </Button>
          ) : null}
        </div>

        {creators.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            title="No specialist recommendations returned"
            description="No creator-level specialist agent recommendations were included in this campaign plan."
          />
        ) : filteredCreators.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            title="No creators match the current filters"
            description="Adjust or reset the active allocation, specialist, verdict, or disagreement filters."
            action={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leadingIcon={<RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                onClick={() => onFiltersChange(DEFAULT_SPECIALIST_FILTERS)}
              >
                Reset filters
              </Button>
            }
          />
        ) : (
          <>
            {/* Desktop comparison table (xl+ to avoid narrow horizontal scroll when ContextPanel is open at lg) */}
            <div className="hidden overflow-x-auto xl:block">
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">
                  Creator specialist recommendations from Trend Scout, Influencer Intel, and
                  Campaign Auditor
                </caption>
                <thead>
                  <tr className="border-b border-border text-xs font-medium text-muted-text">
                    <th scope="col" className="py-2.5 pr-3">
                      Creator & outcome
                    </th>
                    {visibleAgents.map((agent) => (
                      <th key={agent} scope="col" className="px-2.5 py-2.5">
                        {SPECIALIST_AGENT_META[agent].name}
                      </th>
                    ))}
                    <th scope="col" className="py-2.5 pl-3 text-right">
                      Evidence
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredCreators.map((row) => {
                    const isSelected = selectedCreatorId === row.creator_id;
                    const statusBadge = formatStatusBadge(
                      row.allocation_status,
                      row.posts_allocated,
                    );

                    return (
                      <tr
                        key={row.creator_id}
                        className={cn(
                          "align-top transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                          isSelected ? "bg-selected" : "hover:bg-hover",
                        )}
                      >
                        <td
                          className={cn(
                            "min-w-[180px] py-3.5 pr-3",
                            isSelected && "border-l-2 border-l-accent pl-2.5",
                          )}
                        >
                          <div className="space-y-1.5">
                            <button
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() =>
                                onSelectCreator(isSelected ? null : row.creator_id)
                              }
                              className={cn(
                                "min-h-6 cursor-pointer rounded-[var(--radius-sm)] py-0.5 text-left text-sm font-semibold text-foreground hover:underline",
                                FOCUS_RING_CLASS,
                              )}
                            >
                              {row.display_alias}
                            </button>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs text-muted-text">
                                {row.creator_id}
                              </span>
                              <Badge variant={statusBadge.variant} size="sm">
                                {statusBadge.label}
                              </Badge>
                              {row.has_disagreement ? (
                                <Badge variant="review" size="sm">
                                  Disagreement
                                </Badge>
                              ) : null}
                            </div>
                            {row.skipped_reason ? (
                              <p className="text-[11px] leading-relaxed text-muted-text">
                                {row.skipped_reason}
                              </p>
                            ) : null}
                            {onTogglePinCreator || onToggleExcludeCreator ? (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {onTogglePinCreator ? (
                                  <button
                                    type="button"
                                    disabled={constraintActionsDisabled}
                                    aria-pressed={stagedConstraints?.pinnedIds.includes(row.creator_id) ?? false}
                                    onClick={() => onTogglePinCreator(row.creator_id)}
                                    className={cn(
                                      "inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] disabled:pointer-events-none disabled:opacity-50",
                                      FOCUS_RING_CLASS,
                                      stagedConstraints?.pinnedIds.includes(row.creator_id)
                                        ? "border-accent-border bg-accent-tint text-accent-hover"
                                        : "border-border bg-surface text-secondary-text hover:bg-hover",
                                    )}
                                    aria-label={`Keep ${formatShortAlias(row.display_alias)} (${row.creator_id}) in next plan`}
                                  >
                                    <Pin className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span>Keep in next plan</span>
                                  </button>
                                ) : null}
                                {onToggleExcludeCreator ? (
                                  <button
                                    type="button"
                                    disabled={constraintActionsDisabled}
                                    aria-pressed={stagedConstraints?.excludedIds.includes(row.creator_id) ?? false}
                                    onClick={() => onToggleExcludeCreator(row.creator_id)}
                                    className={cn(
                                      "inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] disabled:pointer-events-none disabled:opacity-50",
                                      FOCUS_RING_CLASS,
                                      stagedConstraints?.excludedIds.includes(row.creator_id)
                                        ? "border-review-border bg-review-tint text-review-text"
                                        : "border-border bg-surface text-secondary-text hover:bg-hover",
                                    )}
                                    aria-label={`Exclude ${formatShortAlias(row.display_alias)} (${row.creator_id}) from next plan`}
                                  >
                                    <Ban className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span>Exclude from next plan</span>
                                  </button>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </td>

                        {visibleAgents.map((agent) => (
                          <td key={agent} className="min-w-[165px] max-w-[230px] px-2.5 py-3.5">
                            <SpecialistCell
                              agentName={SPECIALIST_AGENT_META[agent].name}
                              recs={row.recommendations_by_agent[agent]}
                              highlighted={filters.agent === agent}
                            />
                          </td>
                        ))}

                        <td className="py-3.5 pl-3 text-right">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="shrink-0"
                            leadingIcon={
                              <FileSearch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            }
                            onClick={() =>
                              onInspectCreatorEvidence(
                                row.creator_id,
                                filters.agent === "all" ? undefined : filters.agent,
                              )
                            }
                            aria-label={`Inspect specialist evidence for ${formatShortAlias(row.display_alias)} (${row.creator_id})`}
                          >
                            Inspect evidence
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Stacked creator evidence cards (mobile, tablet, and lg when ContextPanel shares row) */}
            <div className="space-y-3 xl:hidden">
              {filteredCreators.map((row) => {
                const isSelected = selectedCreatorId === row.creator_id;
                const statusBadge = formatStatusBadge(
                  row.allocation_status,
                  row.posts_allocated,
                );

                return (
                  <div
                    key={row.creator_id}
                    className={cn(
                      "space-y-3 rounded-[var(--radius-md)] border p-4 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                      isSelected ? "border-accent-border bg-selected" : "border-border bg-surface",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => onSelectCreator(isSelected ? null : row.creator_id)}
                          className={cn(
                            "min-h-6 cursor-pointer rounded-[var(--radius-sm)] py-0.5 text-left text-sm font-semibold text-foreground hover:underline",
                            FOCUS_RING_CLASS,
                          )}
                        >
                          {row.display_alias}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs text-muted-text">
                            {row.creator_id}
                          </span>
                          <Badge variant={statusBadge.variant} size="sm">
                            {statusBadge.label}
                          </Badge>
                          {row.has_disagreement ? (
                            <Badge variant="review" size="sm">
                              Disagreement
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {row.skipped_reason ? (
                      <p className="text-xs leading-relaxed text-muted-text">
                        {row.skipped_reason}
                      </p>
                    ) : null}

                    <div
                      className={cn(
                        "grid grid-cols-1 gap-2.5 border-t border-border pt-2.5",
                        visibleAgents.length > 1 && "md:grid-cols-3",
                      )}
                    >
                      {visibleAgents.map((agent) => (
                        <div key={agent} className="space-y-1">
                          <p className="text-[11px] font-semibold text-muted-text">
                            {SPECIALIST_AGENT_META[agent].name}
                          </p>
                          <SpecialistCell
                            agentName={SPECIALIST_AGENT_META[agent].name}
                            recs={row.recommendations_by_agent[agent]}
                            highlighted={filters.agent === agent}
                            clampSummary={false}
                          />
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
                      {onTogglePinCreator ? (
                        <button
                          type="button"
                          disabled={constraintActionsDisabled}
                          aria-pressed={stagedConstraints?.pinnedIds.includes(row.creator_id) ?? false}
                          onClick={() => onTogglePinCreator(row.creator_id)}
                          className={cn(
                            "inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border px-2.5 py-1 text-[11px] font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] disabled:pointer-events-none disabled:opacity-50",
                            FOCUS_RING_CLASS,
                            stagedConstraints?.pinnedIds.includes(row.creator_id)
                              ? "border-accent-border bg-accent-tint text-accent-hover"
                              : "border-border bg-subtle text-secondary-text hover:bg-hover",
                          )}
                          aria-label={`Keep ${formatShortAlias(row.display_alias)} (${row.creator_id}) in next plan`}
                        >
                          <Pin className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>Keep in next plan</span>
                        </button>
                      ) : null}
                      {onToggleExcludeCreator ? (
                        <button
                          type="button"
                          disabled={constraintActionsDisabled}
                          aria-pressed={stagedConstraints?.excludedIds.includes(row.creator_id) ?? false}
                          onClick={() => onToggleExcludeCreator(row.creator_id)}
                          className={cn(
                            "inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border px-2.5 py-1 text-[11px] font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] disabled:pointer-events-none disabled:opacity-50",
                            FOCUS_RING_CLASS,
                            stagedConstraints?.excludedIds.includes(row.creator_id)
                              ? "border-review-border bg-review-tint text-review-text"
                              : "border-border bg-subtle text-secondary-text hover:bg-hover",
                          )}
                          aria-label={`Exclude ${formatShortAlias(row.display_alias)} (${row.creator_id}) from next plan`}
                        >
                          <Ban className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>Exclude from next plan</span>
                        </button>
                      ) : null}
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="w-full sm:ml-auto sm:w-auto"
                        leadingIcon={
                          <FileSearch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        }
                        onClick={() =>
                          onInspectCreatorEvidence(
                            row.creator_id,
                            filters.agent === "all" ? undefined : filters.agent,
                          )
                        }
                        aria-label={`Inspect specialist evidence for ${formatShortAlias(row.display_alias)} (${row.creator_id})`}
                      >
                        Inspect evidence
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </PanelContent>
    </Panel>
  );
}
