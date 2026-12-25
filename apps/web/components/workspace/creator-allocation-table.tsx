"use client";

import { useState } from "react";
import { Ban, ChevronDown, Eye, Pin, Users } from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  Panel,
  PanelContent,
  PanelDescription,
  PanelFooter,
  PanelHeader,
  PanelTitle,
} from "@/components/ui";
import { getCreatorColorClass, getCreatorPatternStyle } from "@/lib/creator-colors";
import { formatInr, formatPercent, formatShortAlias, formatViewsCount } from "@/lib/formatters";
import type { StagedCreatorConstraints } from "@/lib/hooks/use-campaign-intake";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";
import type { AllocationItem, CreatorProfile, SkippedCandidate } from "@/types/contracts";

export interface CreatorAllocationTableProps {
  allocations: readonly AllocationItem[];
  skippedCandidates: readonly SkippedCandidate[];
  creatorsById?: Readonly<Record<string, CreatorProfile>>;
  selectedCreatorId: string | null;
  onSelectCreator: (creatorId: string | null) => void;
  onInspectCreator?: (creatorId: string) => void;
  stagedConstraints?: StagedCreatorConstraints;
  constraintActionsDisabled?: boolean;
  onTogglePinCreator?: (creatorId: string) => void;
  onToggleExcludeCreator?: (creatorId: string) => void;
}

export function CreatorAllocationTable({
  allocations,
  skippedCandidates,
  creatorsById,
  selectedCreatorId,
  onSelectCreator,
  onInspectCreator,
  stagedConstraints,
  constraintActionsDisabled = false,
  onTogglePinCreator,
  onToggleExcludeCreator,
}: CreatorAllocationTableProps) {
  const [skippedOpen, setSkippedOpen] = useState(
    allocations.length === 0 && skippedCandidates.length > 0,
  );
  const showSkippedList =
    skippedOpen || (allocations.length === 0 && skippedCandidates.length > 0);

  return (
    <Panel padding="md" className="sm:p-6" aria-labelledby="creator-allocations-heading">
      <PanelHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PanelTitle as="h2" id="creator-allocations-heading">
            Creator allocation & comparison
          </PanelTitle>
          <Badge variant="neutral" className="tabular-nums">
            {allocations.length} selected
          </Badge>
        </div>
        <PanelDescription>
          Anonymized creator roster, allocated posts, unit pricing, and backend selection
          rationale. Real creator identities are withheld.
        </PanelDescription>
      </PanelHeader>

      <PanelContent>
        {allocations.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            title="No creators allocated"
            description="No creators were selected under the current campaign budget and constraints."
          />
        ) : (
          <>
            {/* Desktop comparison table (xl+ to avoid narrow horizontal scroll when ContextPanel is open at lg) */}
            <div className="hidden overflow-x-auto xl:block">
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">
                  Allocated creators, spend breakdown, view forecasts, and selection reasons
                </caption>
                <thead>
                  <tr className="border-b border-border text-xs font-medium text-muted-text">
                    <th scope="col" className="py-2.5 pr-4">
                      Creator
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right">
                      Posts
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right">
                      Unit price
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right">
                      Total spend
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right">
                      Budget share
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right">
                      Allocated forecast
                    </th>
                    <th scope="col" className="py-2.5 pl-4">
                      Selection reason
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {allocations.map((item) => {
                    const profile = creatorsById?.[item.creator_id];
                    const isSelected = selectedCreatorId === item.creator_id;
                    const shareClamped = Math.min(100, Math.max(0, item.share_of_budget_pct));

                    return (
                      <tr
                        key={item.creator_id}
                        className={cn(
                          "align-top transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                          isSelected ? "bg-selected" : "hover:bg-hover",
                        )}
                      >
                        <td className={cn("py-3.5 pr-4", isSelected && "border-l-2 border-l-accent pl-3")}>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                aria-hidden="true"
                                style={getCreatorPatternStyle(item.creator_id)}
                                className={cn(
                                  "h-2.5 w-2.5 shrink-0 rounded-full",
                                  getCreatorColorClass(item.creator_id),
                                )}
                              />
                              <button
                                type="button"
                                aria-pressed={isSelected}
                                onClick={() => onSelectCreator(isSelected ? null : item.creator_id)}
                                className={cn(
                                  "min-h-6 cursor-pointer rounded-[var(--radius-sm)] py-0.5 text-left font-medium text-foreground hover:underline",
                                  FOCUS_RING_CLASS,
                                )}
                              >
                                {item.display_alias}
                              </button>
                              {isSelected ? (
                                <Badge variant="accent" size="sm">
                                  Selected
                                </Badge>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs text-muted-text">
                                {item.creator_id}
                              </span>
                              {profile ? (
                                <Badge variant="neutral" size="sm">
                                  {profile.platform}
                                </Badge>
                              ) : null}
                              {profile?.data_source === "simulated" ? (
                                <Badge variant="review" size="sm">
                                  Simulated profile
                                </Badge>
                              ) : null}
                            </div>
                            {profile && profile.primary_topics.length > 0 ? (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {profile.primary_topics.slice(0, 3).map((topic) => (
                                  <span
                                    key={topic}
                                    className="rounded bg-subtle px-1.5 py-0.5 text-[11px] text-secondary-text"
                                  >
                                    {topic}
                                  </span>
                                ))}
                              </div>
                            ) : null}
                            {onTogglePinCreator || onToggleExcludeCreator ? (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                {onTogglePinCreator ? (
                                  <button
                                    type="button"
                                    disabled={constraintActionsDisabled}
                                    aria-pressed={stagedConstraints?.pinnedIds.includes(item.creator_id) ?? false}
                                    onClick={() => onTogglePinCreator(item.creator_id)}
                                    className={cn(
                                      "inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] disabled:pointer-events-none disabled:opacity-50",
                                      FOCUS_RING_CLASS,
                                      stagedConstraints?.pinnedIds.includes(item.creator_id)
                                        ? "border-accent-border bg-accent-tint text-accent-hover"
                                        : "border-border bg-surface text-secondary-text hover:bg-hover hover:text-foreground",
                                    )}
                                    aria-label={`Keep ${formatShortAlias(item.display_alias)} (${item.creator_id}) in next plan`}
                                  >
                                    <Pin className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span>Keep in next plan</span>
                                  </button>
                                ) : null}
                                {onToggleExcludeCreator ? (
                                  <button
                                    type="button"
                                    disabled={constraintActionsDisabled}
                                    aria-pressed={stagedConstraints?.excludedIds.includes(item.creator_id) ?? false}
                                    onClick={() => onToggleExcludeCreator(item.creator_id)}
                                    className={cn(
                                      "inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] disabled:pointer-events-none disabled:opacity-50",
                                      FOCUS_RING_CLASS,
                                      stagedConstraints?.excludedIds.includes(item.creator_id)
                                        ? "border-review-border bg-review-tint text-review-text"
                                        : "border-border bg-surface text-secondary-text hover:bg-hover hover:text-foreground",
                                    )}
                                    aria-label={`Exclude ${formatShortAlias(item.display_alias)} (${item.creator_id}) from next plan`}
                                  >
                                    <Ban className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span>Exclude from next plan</span>
                                  </button>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </td>

                        <td className="px-3 py-3.5 text-right tabular-nums font-medium text-foreground">
                          {item.posts_allocated}{" "}
                          <span className="text-xs font-normal text-muted-text">
                            {item.posts_allocated === 1 ? "post" : "posts"}
                          </span>
                        </td>

                        <td className="px-3 py-3.5 text-right">
                          <div className="tabular-nums text-foreground">
                            {formatInr(item.unit_price_inr)}
                          </div>
                          {item.price_is_simulated ? (
                            <span className="mt-0.5 inline-block text-[11px] font-medium text-review-text">
                              Simulated price
                            </span>
                          ) : null}
                        </td>

                        <td className="px-3 py-3.5 text-right tabular-nums font-semibold text-foreground">
                          {formatInr(item.total_cost_inr)}
                        </td>

                        <td className="px-3 py-3.5 text-right">
                          <div className="tabular-nums font-medium text-foreground">
                            {formatPercent(item.share_of_budget_pct)}
                          </div>
                          <div
                            aria-hidden="true"
                            className="ml-auto mt-1.5 h-1.5 w-16 overflow-hidden rounded-full bg-disabled-bg"
                          >
                            <div
                              className="h-full bg-accent"
                              style={{ width: `${shareClamped}%` }}
                            />
                          </div>
                        </td>

                        <td className="px-3 py-3.5 text-right">
                          <div className="tabular-nums font-semibold text-foreground">
                            p50 {formatViewsCount(item.expected_views.p50)}{" "}
                            <span className="text-xs font-normal text-muted-text">views</span>
                          </div>
                          <div className="mt-0.5 tabular-nums text-[11px] text-muted-text">
                            {formatViewsCount(item.expected_views.low)} –{" "}
                            {formatViewsCount(item.expected_views.high)} views (
                            {item.posts_allocated}{" "}
                            {item.posts_allocated === 1 ? "post" : "posts"} allocated)
                          </div>
                          {onInspectCreator ? (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectCreator(item.creator_id);
                                onInspectCreator(item.creator_id);
                              }}
                              className={cn(
                                "mt-1 inline-flex min-h-6 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] font-medium text-accent-hover hover:underline",
                                FOCUS_RING_CLASS,
                              )}
                              aria-label={`Inspect forecast details for ${formatShortAlias(item.display_alias)} (${item.creator_id})`}
                            >
                              <Eye className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>Inspect</span>
                            </button>
                          ) : null}
                        </td>

                        <td className="max-w-xs py-3.5 pl-4 text-xs leading-relaxed text-secondary-text">
                          {item.selection_reason}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Stacked comparison cards (mobile, tablet, and lg when ContextPanel shares row) */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-1 xl:hidden">
              {allocations.map((item) => {
                const profile = creatorsById?.[item.creator_id];
                const isSelected = selectedCreatorId === item.creator_id;

                return (
                  <div
                    key={item.creator_id}
                    className={cn(
                      "rounded-[var(--radius-md)] border p-4 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                      isSelected ? "border-accent-border bg-selected" : "border-border bg-surface",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            style={getCreatorPatternStyle(item.creator_id)}
                            className={cn(
                              "h-2.5 w-2.5 shrink-0 rounded-full",
                              getCreatorColorClass(item.creator_id),
                            )}
                          />
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => onSelectCreator(isSelected ? null : item.creator_id)}
                            className={cn(
                              "min-h-6 cursor-pointer rounded-[var(--radius-sm)] py-0.5 text-left font-medium text-foreground hover:underline",
                              FOCUS_RING_CLASS,
                            )}
                          >
                            {item.display_alias}
                          </button>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs text-muted-text">
                            {item.creator_id}
                          </span>
                          {profile ? (
                            <Badge variant="neutral" size="sm">
                              {profile.platform}
                            </Badge>
                          ) : null}
                          {profile?.data_source === "simulated" ? (
                            <Badge variant="review" size="sm">
                              Simulated profile
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Badge variant={isSelected ? "accent" : "neutral"} className="tabular-nums">
                          {formatPercent(item.share_of_budget_pct)}
                        </Badge>
                        {isSelected ? (
                          <Badge variant="accent" size="sm">
                            Selected
                          </Badge>
                        ) : null}
                      </div>
                    </div>

                    {profile && profile.primary_topics.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {profile.primary_topics.slice(0, 3).map((topic) => (
                          <span
                            key={topic}
                            className="rounded bg-subtle px-1.5 py-0.5 text-[11px] text-secondary-text"
                          >
                            {topic}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    <dl className="mt-3 grid grid-cols-2 gap-2.5 border-t border-border pt-3 text-xs sm:grid-cols-3">
                      <div>
                        <dt className="text-muted-text">Posts</dt>
                        <dd className="mt-0.5 tabular-nums font-medium text-foreground">
                          {item.posts_allocated}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-text">Unit price</dt>
                        <dd className="mt-0.5 tabular-nums font-medium text-foreground">
                          {formatInr(item.unit_price_inr)}
                          {item.price_is_simulated ? (
                            <span className="mt-0.5 block font-normal text-[11px] text-review-text">
                              Simulated
                            </span>
                          ) : null}
                        </dd>
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <dt className="text-muted-text">Total spend</dt>
                        <dd className="mt-0.5 tabular-nums font-semibold text-foreground">
                          {formatInr(item.total_cost_inr)}
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
                      <div>
                        <span className="text-muted-text">
                          Forecast ({item.posts_allocated}{" "}
                          {item.posts_allocated === 1 ? "post" : "posts"} allocated):{" "}
                        </span>
                        <span className="tabular-nums font-semibold text-foreground">
                          p50 {formatViewsCount(item.expected_views.p50)} views
                        </span>{" "}
                        <span className="tabular-nums text-muted-text">
                          ({formatViewsCount(item.expected_views.low)} –{" "}
                          {formatViewsCount(item.expected_views.high)} views)
                        </span>
                      </div>
                      {onInspectCreator ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="shrink-0"
                          leadingIcon={<Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                          onClick={() => {
                            onSelectCreator(item.creator_id);
                            onInspectCreator(item.creator_id);
                          }}
                          aria-label={`Inspect forecast details for ${formatShortAlias(item.display_alias)} (${item.creator_id})`}
                        >
                          Inspect
                        </Button>
                      ) : null}
                    </div>

                    <p className="mt-2.5 border-t border-border pt-2.5 text-xs leading-relaxed text-secondary-text">
                      {item.selection_reason}
                    </p>
                    {onTogglePinCreator || onToggleExcludeCreator ? (
                      <div className="mt-2.5 flex flex-wrap gap-2 border-t border-border pt-2.5">
                        {onTogglePinCreator ? (
                          <button
                            type="button"
                            disabled={constraintActionsDisabled}
                            aria-pressed={stagedConstraints?.pinnedIds.includes(item.creator_id) ?? false}
                            onClick={() => onTogglePinCreator(item.creator_id)}
                            className={cn(
                              "inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border px-2.5 py-1 text-[11px] font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] disabled:pointer-events-none disabled:opacity-50",
                              FOCUS_RING_CLASS,
                              stagedConstraints?.pinnedIds.includes(item.creator_id)
                                ? "border-accent-border bg-accent-tint text-accent-hover"
                                : "border-border bg-subtle text-secondary-text hover:bg-hover",
                            )}
                            aria-label={`Keep ${formatShortAlias(item.display_alias)} (${item.creator_id}) in next plan`}
                          >
                            <Pin className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>Keep in next plan</span>
                          </button>
                        ) : null}
                        {onToggleExcludeCreator ? (
                          <button
                            type="button"
                            disabled={constraintActionsDisabled}
                            aria-pressed={stagedConstraints?.excludedIds.includes(item.creator_id) ?? false}
                            onClick={() => onToggleExcludeCreator(item.creator_id)}
                            className={cn(
                              "inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border px-2.5 py-1 text-[11px] font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] disabled:pointer-events-none disabled:opacity-50",
                              FOCUS_RING_CLASS,
                              stagedConstraints?.excludedIds.includes(item.creator_id)
                                ? "border-review-border bg-review-tint text-review-text"
                                : "border-border bg-subtle text-secondary-text hover:bg-hover",
                            )}
                            aria-label={`Exclude ${formatShortAlias(item.display_alias)} (${item.creator_id}) from next plan`}
                          >
                            <Ban className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>Exclude from next plan</span>
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </PanelContent>

      {skippedCandidates.length > 0 ? (
        <PanelFooter className="block border-t border-border pt-4">
          <button
            type="button"
            aria-expanded={showSkippedList}
            aria-controls="skipped-candidates-list"
            onClick={() => setSkippedOpen((prev) => !prev)}
            className={cn(
              "flex min-h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-left text-xs font-medium text-secondary-text hover:text-foreground",
              FOCUS_RING_CLASS,
            )}
          >
            <span>Skipped candidates ({skippedCandidates.length})</span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "h-4 w-4 transition-transform duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                showSkippedList && "rotate-180",
              )}
            />
          </button>

          {showSkippedList ? (
            <ul id="skipped-candidates-list" className="mt-3 space-y-2">
              {skippedCandidates.map((candidate) => (
                <li
                  key={candidate.creator_id}
                  className="rounded-[var(--radius-md)] border border-border bg-subtle px-3.5 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">{candidate.display_alias}</span>
                      <span className="font-mono text-muted-text">{candidate.creator_id}</span>
                    </div>
                    {onTogglePinCreator ? (
                      <button
                        type="button"
                        disabled={constraintActionsDisabled}
                        aria-pressed={stagedConstraints?.pinnedIds.includes(candidate.creator_id) ?? false}
                        onClick={() => onTogglePinCreator(candidate.creator_id)}
                        className={cn(
                          "inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] disabled:pointer-events-none disabled:opacity-50",
                          FOCUS_RING_CLASS,
                          stagedConstraints?.pinnedIds.includes(candidate.creator_id)
                            ? "border-accent-border bg-accent-tint text-accent-hover"
                            : "border-border bg-surface text-secondary-text hover:bg-hover",
                        )}
                        aria-label={`Keep ${formatShortAlias(candidate.display_alias)} (${candidate.creator_id}) in next plan`}
                      >
                        <Pin className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Keep in next plan</span>
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-1 leading-relaxed text-secondary-text">{candidate.reason}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </PanelFooter>
      ) : null}
    </Panel>
  );
}
