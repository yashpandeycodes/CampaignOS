"use client";

import { Badge } from "@/components/ui";
import { formatBenchmarkViews } from "@/lib/evaluation-adapter";
import type { BaselineMetricBarItem, CoverageBarRow } from "@/lib/evaluation-adapter";
import { formatNullableRate } from "@/lib/formatters";
import { cn } from "@/lib/utils";

export interface MetricComparisonGroupProps {
  title: string;
  subtitle: string;
  directionLabel?: string;
  items: readonly BaselineMetricBarItem[];
}

export function MetricComparisonGroup({
  title,
  subtitle,
  directionLabel = "↓ Lower is better",
  items,
}: MetricComparisonGroupProps) {
  return (
    <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-heading text-sm font-semibold text-foreground">{title}</h3>
          <p className="mt-0.5 text-xs text-muted-text">{subtitle}</p>
        </div>
        <Badge variant="neutral" size="sm">
          {directionLabel}
        </Badge>
      </div>

      <div className="mt-3.5 space-y-3">
        {items.map((item) => {
          const isModel = item.role === "model";
          const isMedian = item.id === "recent_median";
          const isUnavailable = item.value === null;

          return (
            <div key={item.id} className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "h-2.5 w-2.5 shrink-0 rounded-full",
                      isModel
                        ? "bg-accent"
                        : isMedian
                          ? "bg-border-control"
                          : "border-2 border-border-control bg-secondary-text",
                    )}
                  />
                  <span
                    className={cn(
                      "min-w-0 break-words",
                      isModel ? "font-semibold text-foreground" : "font-medium text-secondary-text",
                    )}
                  >
                    {item.label}
                  </span>
                  {item.isLowest ? (
                    <Badge variant="neutral" size="sm">
                      Lowest error
                    </Badge>
                  ) : null}
                </div>
                <span
                  className={cn(
                    "tabular-nums shrink-0 font-mono sm:text-right",
                    isUnavailable
                      ? "text-muted-text"
                      : isModel
                        ? "font-semibold text-foreground"
                        : "text-secondary-text",
                  )}
                >
                  {item.formattedValue}
                </span>
              </div>

              <div
                role="img"
                aria-label={
                  isUnavailable
                    ? `${item.label} ${title}: Unavailable`
                    : `${item.label} ${title}: ${item.formattedValue} (${directionLabel})`
                }
                className="h-3 w-full overflow-hidden rounded-full border border-white/[0.06] bg-[#13171c] p-[1px] shadow-[var(--shadow-neu-inset)]"
              >
                {!isUnavailable ? (
                  <div
                    className={cn(
                      "h-full rounded-full transition-[width] duration-[var(--duration-normal)] ease-[var(--ease-standard)]",
                      isModel
                        ? "bg-[linear-gradient(90deg,#0074e4,#29b0ff)] shadow-[0_0_12px_rgb(14_150_255/0.55),inset_0_1px_0_rgb(255_255_255/0.35)]"
                        : isMedian
                          ? "bg-[linear-gradient(90deg,#3f4b5c,#607085)] shadow-[inset_0_1px_0_rgb(255_255_255/0.16)]"
                          : "bg-[linear-gradient(90deg,#333d4b,#4d5b6e)] shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]",
                    )}
                    style={{ width: `${Math.max(item.widthPct, 2)}%` }}
                  />
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface CoverageCalibrationChartProps {
  nominalCoverage: number | null;
  rows: readonly CoverageBarRow[];
}

export function CoverageCalibrationChart({
  nominalCoverage,
  rows,
}: CoverageCalibrationChartProps) {
  const hasValidNominal =
    nominalCoverage !== null &&
    Number.isFinite(nominalCoverage) &&
    nominalCoverage > 0 &&
    nominalCoverage <= 1;
  const nominalPct = hasValidNominal ? nominalCoverage * 100 : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-text">
        <span>Scale: 0% to 100% empirical interval coverage</span>
        {nominalPct !== null ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <span
              aria-hidden="true"
              className="inline-block h-3.5 border-l-2 border-dashed border-foreground/75"
            />
            Nominal target: {nominalPct.toFixed(0)}%
          </span>
        ) : null}
      </div>

      <div className="relative space-y-3.5 rounded-[var(--radius-md)] border border-border bg-subtle p-4">
        {rows.map((row) => {
          const covPct =
            row.coverageRate !== null &&
            Number.isFinite(row.coverageRate) &&
            row.coverageRate >= 0 &&
            row.coverageRate <= 1
              ? row.coverageRate * 100
              : null;

          const hasShortfall =
            covPct !== null && nominalPct !== null && covPct < nominalPct;
          const shortfallWidthPct = hasShortfall ? nominalPct! - covPct! : 0;

          const gapLabel =
            row.gapFromNominalPp !== null && Number.isFinite(row.gapFromNominalPp)
              ? `${row.gapFromNominalPp >= 0 ? "+" : ""}${row.gapFromNominalPp.toFixed(1)} pp vs nominal`
              : null;

          return (
            <div key={row.id} className="space-y-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-foreground">{row.label}</span>
                  {row.nRows !== null ? (
                    <span className="ml-1.5 text-muted-text tabular-nums">(n = {row.nRows})</span>
                  ) : null}
                  <p className="text-[11px] text-muted-text">{row.sublabel}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-right">
                  <span className="tabular-nums font-semibold text-foreground">
                    {formatNullableRate(row.coverageRate, 2)}
                  </span>
                  {gapLabel ? (
                    <Badge
                      variant={row.gapFromNominalPp !== null && row.gapFromNominalPp < 0 ? "review" : "neutral"}
                      size="sm"
                      className="tabular-nums"
                    >
                      {gapLabel}
                    </Badge>
                  ) : null}
                </div>
              </div>

              <div
                role="img"
                aria-label={`${row.label}: observed coverage ${formatNullableRate(row.coverageRate, 2)}${
                  nominalPct !== null ? ` against ${nominalPct.toFixed(0)}% nominal target` : ""
                }`}
                className="relative h-4 w-full overflow-hidden rounded-full border border-white/[0.06] bg-[#13171c] p-[1px] shadow-[var(--shadow-neu-inset)]"
              >
                {covPct !== null ? (
                  <div
                    className={cn(
                      "h-full rounded-full transition-[width] duration-[var(--duration-normal)] ease-[var(--ease-standard)]",
                      row.tone === "model_uncalibrated"
                        ? "border-r border-[#4db8ff]/60 bg-[linear-gradient(90deg,#0b5ca8,#248ce8)] shadow-[0_0_10px_rgb(14_150_255/0.35)]"
                        : row.tone === "cold"
                          ? "bg-[linear-gradient(90deg,#b45309,#fbbf24)] shadow-[0_0_12px_rgb(245_158_11/0.45),inset_0_1px_0_rgb(255_255_255/0.3)]"
                          : "bg-[linear-gradient(90deg,#0074e4,#29b0ff)] shadow-[0_0_12px_rgb(14_150_255/0.55),inset_0_1px_0_rgb(255_255_255/0.35)]",
                    )}
                    style={{ width: `${covPct}%` }}
                  />
                ) : null}

                {hasShortfall && shortfallWidthPct > 0 ? (
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 border-y border-r border-dashed border-review-border bg-review-tint/85"
                    style={{
                      left: `${covPct}%`,
                      width: `${shortfallWidthPct}%`,
                    }}
                  />
                ) : null}

                {nominalPct !== null ? (
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 border-l-2 border-dashed border-foreground/75"
                    style={{ left: `${nominalPct}%` }}
                  />
                ) : null}
              </div>

              <p className="text-[11px] text-muted-text tabular-nums">
                Median interval width: {formatBenchmarkViews(row.medianWidthViews)} views
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
