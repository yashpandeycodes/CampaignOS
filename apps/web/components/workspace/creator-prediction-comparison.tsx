"use client";

import { AlertTriangle, BarChart3, Eye } from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  Panel,
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
} from "@/components/ui";
import { getCreatorColorClass, getCreatorPatternStyle } from "@/lib/creator-colors";
import {
  formatCompactViews,
  formatConfidenceLevel,
  formatNullableCpvInr,
  formatShortAlias,
  formatViewsCount,
} from "@/lib/formatters";
import type {
  CampaignPredictionViewModel,
  CreatorPredictionViewModel,
} from "@/lib/prediction-adapter";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";

export interface CreatorPredictionComparisonProps {
  predictionModel: CampaignPredictionViewModel;
  selectedCreatorId: string | null;
  onSelectCreator: (creatorId: string | null) => void;
  onInspectCreator: (creatorId: string) => void;
}

function getScalePercent(value: number, scaleMax: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(scaleMax) || scaleMax <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, (value / scaleMax) * 100));
}

function PredictionRow({
  row,
  scaleMax,
  isSelected,
  onSelectCreator,
  onInspectCreator,
}: {
  row: CreatorPredictionViewModel;
  scaleMax: number;
  isSelected: boolean;
  onSelectCreator: (creatorId: string | null) => void;
  onInspectCreator: (creatorId: string) => void;
}) {
  const { low, p50, high } = row.expected_views;
  const canPlot =
    row.interval_state === "valid" ||
    row.interval_state === "collapsed" ||
    row.interval_state === "zero";

  const lowPct = canPlot && scaleMax > 0 ? getScalePercent(low, scaleMax) : 0;
  const p50Pct = canPlot && scaleMax > 0 ? getScalePercent(p50, scaleMax) : 0;
  const highPct = canPlot && scaleMax > 0 ? getScalePercent(high, scaleMax) : 0;
  const whiskerWidthPct = Math.max(0, highPct - lowPct);

  const confidenceLabel = formatConfidenceLevel(row.confidence_level);
  const postUnit = row.posts_allocated === 1 ? "1 allocated post" : `${row.posts_allocated} allocated posts`;

  const chartAriaLabel =
    row.interval_state === "invalid"
      ? `${row.display_alias}: invalid prediction interval (${formatViewsCount(low)}, ${formatViewsCount(p50)}, ${formatViewsCount(high)} views).`
      : row.interval_state === "zero"
        ? `${row.display_alias} (${postUnit}): 0 predicted views across low, p50, and high.`
        : `${row.display_alias} (${postUnit}): low ${formatViewsCount(low)} views, median p50 ${formatViewsCount(p50)} views, high ${formatViewsCount(high)} views.`;

  return (
    <div
      className={cn(
        "rounded-[var(--radius-md)] border p-4 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
        isSelected ? "border-accent-border bg-selected" : "border-border bg-surface",
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              aria-hidden="true"
              style={getCreatorPatternStyle(row.creator_id)}
              className={cn("h-3 w-3 shrink-0 rounded-full", getCreatorColorClass(row.creator_id))}
            />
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
            <span className="font-mono text-xs text-muted-text">{row.creator_id}</span>
            <Badge variant="neutral" size="sm" className="tabular-nums">
              {row.allocation_scope_label}
            </Badge>
            <Badge
              variant={row.confidence_level === "low" ? "review" : "neutral"}
              size="sm"
            >
              Confidence: {confidenceLabel}
            </Badge>
          </div>
          {row.agent_summary ? (
            <p className="text-xs leading-relaxed text-secondary-text">{row.agent_summary}</p>
          ) : null}
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="shrink-0 self-start"
          leadingIcon={<Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          onClick={() => onInspectCreator(row.creator_id)}
          aria-label={`Inspect prediction details for ${formatShortAlias(row.display_alias)} (${row.creator_id})`}
        >
          Inspect details
        </Button>
      </div>

      {/* Shared zero-based allocated-post forecast chart (excludes 1-post historical baselines) */}
      <div className="mt-4 space-y-2.5">
        {row.interval_state === "invalid" ? (
          <div
            role="status"
            className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-review-border bg-review-tint px-3 py-2 text-xs text-review-text"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Invalid interval bounds returned (low {formatViewsCount(low)}, p50{" "}
              {formatViewsCount(p50)}, high {formatViewsCount(high)} views). Not plotted on shared
              scale.
            </span>
          </div>
        ) : (
          <div className="space-y-1">
            <div
              role="img"
              aria-label={chartAriaLabel}
              className="relative h-8 w-full rounded-[var(--radius-sm)] bg-subtle px-1"
            >
              {/* Zero-based track reference line */}
              <div
                aria-hidden="true"
                className="absolute inset-x-3 top-1/2 h-px -translate-y-1/2 bg-border"
              />

              {/* Low-to-high uncertainty whisker & p50 dot on shared 0-based scale */}
              <div className="relative mx-2 h-full">
                {row.interval_state === "valid" && scaleMax > 0 ? (
                  <div
                    aria-hidden="true"
                    className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full border border-[#29a8ff]/50 bg-[linear-gradient(90deg,rgb(0_116_228/0.35),rgb(41_176_255/0.45))] shadow-[0_0_10px_rgb(14_150_255/0.3),inset_0_1px_0_rgb(255_255_255/0.18)]"
                    style={{
                      left: `${lowPct}%`,
                      width: `${Math.max(whiskerWidthPct, 0.75)}%`,
                    }}
                  />
                ) : null}

                <div
                  aria-hidden="true"
                  className="absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-border-control"
                  style={{ left: `${lowPct}%` }}
                />
                <div
                  aria-hidden="true"
                  className="absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-border-control"
                  style={{ left: `${highPct}%` }}
                />

                <div
                  aria-hidden="true"
                  className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/60 bg-[linear-gradient(180deg,#3ab5ff_0%,#0074e4_100%)] shadow-[0_0_12px_rgb(14_150_255/0.65),inset_0_1px_0_rgb(255_255_255/0.5)]"
                  style={{ left: `${p50Pct}%` }}
                />
              </div>
            </div>
            {row.interval_state === "zero" ? (
              <p className="text-[11px] text-muted-text">
                0 predicted views across low, p50, and high ({postUnit}).
              </p>
            ) : null}
          </div>
        )}

        {/* Explicitly scoped numeric metrics with units */}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-border pt-3 text-xs sm:grid-cols-3 xl:grid-cols-5">
          <div>
            <dt className="text-muted-text">Low ({postUnit})</dt>
            <dd className="mt-0.5 tabular-nums font-medium text-foreground">
              {formatViewsCount(low)} views
            </dd>
          </div>
          <div>
            <dt className="font-medium text-accent-hover">Median p50 ({postUnit})</dt>
            <dd className="mt-0.5 tabular-nums font-semibold text-foreground">
              {formatViewsCount(p50)} views
            </dd>
          </div>
          <div>
            <dt className="text-muted-text">High ({postUnit})</dt>
            <dd className="mt-0.5 tabular-nums font-medium text-foreground">
              {formatViewsCount(high)} views
            </dd>
          </div>
          <div>
            <dt className="text-muted-text">Historical avg (1 post, ref.)</dt>
            <dd className="mt-0.5 tabular-nums font-medium text-foreground">
              {row.has_no_historical_posts
                ? "No historical posts"
                : row.baseline_recent_avg_views !== null
                  ? `${formatViewsCount(row.baseline_recent_avg_views)} views`
                  : "Unavailable"}
              {row.has_no_historical_posts ? (
                <span className="mt-0.5 block font-normal text-[11px] text-review-text">
                  0 historical posts · not compared to forecast
                </span>
              ) : row.baseline_is_zero ? (
                <span className="mt-0.5 block font-normal text-[11px] text-review-text">
                  Zero historical baseline ({row.sample_size_posts ?? "unknown"} posts)
                </span>
              ) : row.baseline_recent_avg_views !== null ? (
                <span className="mt-0.5 block font-normal text-[11px] text-muted-text">
                  1 post · pre-campaign history
                </span>
              ) : null}
            </dd>
          </div>
          <div>
            <dt className="text-muted-text">1st-post predicted CPV</dt>
            <dd className="mt-0.5 tabular-nums font-medium text-foreground">
              {row.predicted_cpv_inr !== null
                ? `${formatNullableCpvInr(row.predicted_cpv_inr)} / view`
                : "Unavailable"}
              {row.predicted_cpv_inr !== null ? (
                <span className="mt-0.5 block font-normal text-[11px] text-muted-text">
                  INR per predicted view · 1st post only
                </span>
              ) : null}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

export function CreatorPredictionComparison({
  predictionModel,
  selectedCreatorId,
  onSelectCreator,
  onInspectCreator,
}: CreatorPredictionComparisonProps) {
  const { creator_predictions: rows, scale_max_high: scaleMax } = predictionModel;
  const midpoint = scaleMax > 0 ? Math.round(scaleMax / 2) : 0;

  return (
    <Panel padding="md" className="sm:p-6" aria-labelledby="creator-prediction-comparison-heading">
      <PanelHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PanelTitle as="h2" id="creator-prediction-comparison-heading">
            Creator prediction comparison
          </PanelTitle>
          <Badge variant="neutral" size="sm" className="tabular-nums">
            Shared 0-based scale
            {scaleMax > 0 ? ` · 0 to ${formatCompactViews(scaleMax)} views` : " · 0 views"}
          </Badge>
        </div>
        <PanelDescription>
          Allocated-post view forecasts (low, p50 median, high) plotted on one consistent zero-based
          views axis across all creator rows. Pre-campaign 1-post historical averages are shown
          separately below and are not plotted against multi-post forecasts.
        </PanelDescription>
      </PanelHeader>

      <PanelContent className="space-y-4">
        {predictionModel.all_cold_start_on_simulated && rows.length > 0 ? (
          <div
            role="status"
            className="rounded-[var(--radius-sm)] border border-review-border bg-review-tint px-3 py-2 text-xs leading-relaxed text-review-text"
          >
            {rows.length === 1
              ? "This allocated creator uses a simulated catalog ID with 0 historical matches in the trained model dataset, producing a low-confidence cold-start forecast."
              : `All ${rows.length} allocated creators use simulated catalog IDs with 0 historical matches in the trained model dataset, so per-post cold-start forecasts are identical; row totals scale with allocated posts.`}
          </div>
        ) : null}

        {rows.length === 0 ? (
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
            title="No creator predictions to compare"
            description="Creator-level view intervals appear once creators are allocated to the plan."
          />
        ) : (
          <>
            {/* Legend & shared axis header */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-border bg-subtle px-3 py-2 text-xs text-secondary-text">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 rounded-full border-2 border-surface bg-accent"
                  />
                  <span>Median p50 (allocated posts)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-5 rounded-full border border-accent bg-accent/25"
                  />
                  <span>Low – high scenario range (allocated posts)</span>
                </span>
              </div>

              {scaleMax > 0 ? (
                <div
                  aria-hidden="true"
                  className="flex w-full items-center justify-between gap-4 tabular-nums text-[11px] font-medium text-muted-text sm:w-auto sm:gap-6"
                >
                  <span>0 views</span>
                  <span>{formatCompactViews(midpoint)} views</span>
                  <span>{formatCompactViews(scaleMax)} views</span>
                </div>
              ) : null}
            </div>

            <div className="space-y-3">
              {rows.map((row) => (
                <PredictionRow
                  key={row.creator_id}
                  row={row}
                  scaleMax={scaleMax}
                  isSelected={selectedCreatorId === row.creator_id}
                  onSelectCreator={onSelectCreator}
                  onInspectCreator={onInspectCreator}
                />
              ))}
            </div>
          </>
        )}
      </PanelContent>
    </Panel>
  );
}
