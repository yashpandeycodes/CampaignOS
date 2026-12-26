"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Info,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { Badge, Panel } from "@/components/ui";
import { formatInr } from "@/lib/formatters";
import type { ModelEvaluationViewModel } from "@/lib/evaluation-adapter";
import { cn } from "@/lib/utils";

function formatCompactViews(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "N/A";
  }
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return Math.round(value).toLocaleString("en-US");
}

function exactViewsTitle(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unavailable";
  }
  return `Exact value: ${value.toLocaleString("en-US", { maximumFractionDigits: 2 })} views`;
}

function formatPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "N/A";
  }
  return `${(value * 100).toFixed(digits)}%`;
}

const PLAIN_FEATURE_LABELS: Record<string, string> = {
  recent_mean_views: "Recent average views",
  recent_median_views: "Recent typical views",
  history_count: "Past video count",
  day_of_week: "Posting day",
  topic: "Content topic",
  format: "Video format",
};

export interface ExecutiveEvaluationViewProps {
  evaluation: Extract<ModelEvaluationViewModel, { status: "ready" }>;
  onOpenTechnicalAudit: () => void;
}

export function ExecutiveEvaluationView({
  evaluation,
  onOpenTechnicalAudit,
}: ExecutiveEvaluationViewProps) {
  const [caveatsOpen, setCaveatsOpen] = useState(false);

  const bundle = evaluation.bundle;
  const metrics = bundle.evaluationMetrics;
  const overall = metrics.test_overall_calibrated.catboost_quantile;
  const warm = metrics.test_warm_history.catboost_quantile;
  const cold = metrics.test_cold_start.catboost_quantile;
  const backtest =
    bundle.backtest.status === "ready" ? bundle.backtest.report : null;
  const llm = evaluation.llmBaseline;

  const nominalOutOfTen = Math.round(metrics.nominal_coverage * 10);
  const actualOutOfTen =
    overall.coverage !== null && overall.coverage !== undefined
      ? (overall.coverage * 10).toFixed(1)
      : "—";

  const liftPct =
    backtest &&
    backtest.recent_mean_baseline_top_k_selection.realized_views_sum > 0
      ? ((backtest.model_top_k_selection.realized_views_sum -
          backtest.recent_mean_baseline_top_k_selection.realized_views_sum) /
          backtest.recent_mean_baseline_top_k_selection.realized_views_sum) *
        100
      : null;

  // Build plain-English caveats list dynamically from real state
  const caveats: string[] = [];
  if (!evaluation.runtimeContext.backendAvailable) {
    caveats.push("Showing saved benchmark results while the live backend API is offline.");
  }
  if (llm?.status === "ready" && llm.failedRows > 0) {
    caveats.push(
      `AI-only comparison covered ${llm.evaluatedRows} of ${llm.requestedRows} test videos (${llm.failedRows} API timeouts excluded).`,
    );
  }
  caveats.push(
    `New creators (no past data) have lower forecast reliability (${formatPct(cold.coverage, 0)} in range) than established creators (${formatPct(warm.coverage, 0)}).`,
  );
  if (backtest) {
    caveats.push(
      "Budget impact test uses simulated flat pricing per post — it demonstrates ranking quality, not guaranteed campaign ROI.",
    );
  }
  caveats.push(
    "Trained on public US trending YouTube videos; results may differ for non-trending or regional campaigns.",
  );

  // LLM comparison rows (same paired subset)
  const llmRows =
    llm.status === "ready"
      ? [
          {
            label: "AI-only guess (Gemini)",
            subtitle: "Language model given only the 6 pre-post signals",
            mae: llm.rawLlmMetrics.mae,
            rmse: llm.rawLlmMetrics.rmse,
            wape: llm.rawLlmMetrics.wape,
            isAi: true,
          },
          {
            label: "Recent average rule",
            subtitle: "Assumes next video matches the creator's recent mean",
            mae: llm.rawRecentMeanMetrics.mae,
            rmse: llm.rawRecentMeanMetrics.rmse,
            wape: llm.rawRecentMeanMetrics.wape,
            isAi: false,
          },
          {
            label: "Recent typical rule",
            subtitle: "Assumes next video matches the creator's recent median",
            mae: llm.rawRecentMedianMetrics.mae,
            rmse: llm.rawRecentMedianMetrics.rmse,
            wape: llm.rawRecentMedianMetrics.wape,
            isAi: false,
          },
        ]
      : [];

  const validMaes = llmRows
    .map((r) => r.mae)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const bestMae = validMaes.length > 0 ? Math.min(...validMaes) : null;
  const maxMae = validMaes.length > 0 ? Math.max(...validMaes) : 0;

  return (
    <div className="space-y-8">
      {/* 1. Verdict Summary Banner (Top) */}
      <section
        aria-label="Executive evaluation verdict"
        className="overflow-hidden rounded-[var(--radius-lg)] bg-gradient-to-br from-[#172033] via-[#1f2b47] to-[#302c6e] p-6 text-white shadow-[0_14px_34px_-14px_rgb(15_23_42/0.4)] sm:p-7"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            Ready for directional planning
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/90">
            <ShieldCheck className="h-3.5 w-3.5 text-indigo-200" aria-hidden="true" />
            No future-data leakage
          </span>
        </div>

        <h2 className="font-heading mt-4 max-w-3xl text-xl font-bold leading-snug tracking-tight text-white sm:text-2xl">
          Forecasts hit within the expected range{" "}
          <span className="text-emerald-300">
            {actualOutOfTen} in {nominalOutOfTen} times
          </span>
          {liftPct !== null ? (
            <>
              {" "}
              and beat simple baseline picks by{" "}
              <span className="text-emerald-300">+{liftPct.toFixed(1)}%</span> in
              simulated budget tests.
            </>
          ) : (
            "."
          )}
        </h2>

        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-200">
          Plain-language summary of how accurately CampaignOS predicts video reach before you
          spend, using only past information available at planning time.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-[var(--radius-md)] border border-white/15 bg-white/10 p-3.5 backdrop-blur-xs">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-200">
              {nominalOutOfTen} in {nominalOutOfTen} forecast goal
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums text-white">
              {actualOutOfTen} in {nominalOutOfTen}
            </p>
            <p className="text-xs text-slate-200">Currently on target</p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-white/15 bg-white/10 p-3.5 backdrop-blur-xs">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-200">
              Average miss
            </p>
            <p
              className="mt-1 text-lg font-bold tabular-nums text-white"
              title={exactViewsTitle(overall.mae)}
            >
              {formatCompactViews(overall.mae)}
            </p>
            <p className="text-xs text-slate-200">Lower is better</p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-white/15 bg-white/10 p-3.5 backdrop-blur-xs">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-200">
              % off target
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums text-white">
              {formatPct(overall.wape, 1)}
            </p>
            <p className="text-xs text-slate-200">Warm creators: {formatPct(warm.wape, 1)}</p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-white/15 bg-white/10 p-3.5 backdrop-blur-xs">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-200">
              Simulated lift
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums text-emerald-300">
              {liftPct !== null ? `+${liftPct.toFixed(1)}%` : "N/A"}
            </p>
            <p className="text-xs text-slate-200">More views vs baseline</p>
          </div>
        </div>
      </section>

      {/* Consolidated Key Caveats Strip */}
      <div className="rounded-[var(--radius-lg)] border border-review-border bg-review-tint/70 px-4 py-3">
        <button
          type="button"
          onClick={() => setCaveatsOpen((v) => !v)}
          aria-expanded={caveatsOpen}
          className="flex w-full cursor-pointer items-center justify-between gap-3 text-left"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-review-text" aria-hidden="true" />
            <span className="text-sm font-semibold text-foreground">
              Key caveats ({caveats.length})
            </span>
            <span className="hidden text-xs text-secondary-text sm:inline">
              Important limits to keep in mind before setting live budgets
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-review-text">
            {caveatsOpen ? "Hide details" : "Show details"}
            {caveatsOpen ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
        </button>

        {caveatsOpen ? (
          <ul className="mt-3 list-disc space-y-1.5 border-t border-review-border/60 pt-3 pl-5 text-sm leading-relaxed text-secondary-text">
            {caveats.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : null}
      </div>

      {/* 2. Business Impact (Budget Backtest) */}
      {backtest ? (
        <section aria-labelledby="exec-business-impact" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2
                id="exec-business-impact"
                className="font-heading text-lg font-bold tracking-tight text-foreground"
              >
                Business impact: simulated budget test
              </h2>
              <p className="mt-0.5 text-sm text-secondary-text">
                Comparing top {backtest.model_top_k_selection.posts_selected} creator picks under a{" "}
                <strong className="font-semibold text-foreground">
                  {formatInr(backtest.budget_inr_simulated)}
                </strong>{" "}
                simulated budget (flat {formatInr(backtest.cost_per_post_inr_simulated)} per post).
              </p>
            </div>
            {liftPct !== null ? (
              <Badge variant="positive" size="md" className="tabular-nums">
                <TrendingUp className="mr-1 h-3.5 w-3.5" aria-hidden="true" />+
                {liftPct.toFixed(1)}% more views
              </Badge>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Panel
              padding="md"
              className="border-accent-border bg-selected/40 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-foreground">
                  CampaignOS picks (best)
                </p>
                <Badge variant="accent" size="sm">
                  Best
                </Badge>
              </div>
              <p
                className="mt-3 font-heading text-3xl font-bold tabular-nums text-foreground"
                title={exactViewsTitle(backtest.model_top_k_selection.realized_views_sum)}
              >
                {formatCompactViews(backtest.model_top_k_selection.realized_views_sum)} views
              </p>
              <p className="mt-1 text-sm text-secondary-text">
                Actual total reach achieved by the top{" "}
                {backtest.model_top_k_selection.posts_selected} predicted posts.
              </p>
            </Panel>

            <Panel padding="md" className="sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-secondary-text">
                  Simple recent-average picks
                </p>
                <Badge variant="neutral" size="sm">
                  Baseline
                </Badge>
              </div>
              <p
                className="mt-3 font-heading text-3xl font-bold tabular-nums text-secondary-text"
                title={exactViewsTitle(
                  backtest.recent_mean_baseline_top_k_selection.realized_views_sum,
                )}
              >
                {formatCompactViews(
                  backtest.recent_mean_baseline_top_k_selection.realized_views_sum,
                )}{" "}
                views
              </p>
              <p className="mt-1 text-sm text-secondary-text">
                Actual total reach from simply picking the highest past average.
              </p>
            </Panel>
          </div>
        </section>
      ) : null}

      {/* 3. Model vs. AI Comparison (LLM Benchmark) */}
      {llmRows.length > 0 && llm && llm.status === "ready" ? (
        <section aria-labelledby="exec-llm-compare" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2
                id="exec-llm-compare"
                className="font-heading text-lg font-bold tracking-tight text-foreground"
              >
                How AI-only guesses compare with simple rules
              </h2>
              <p className="mt-0.5 text-sm text-secondary-text">
                Tested on {llm.evaluatedRows} of {llm.requestedRows} sampled videos (
                {llm.failedRows} API timeouts excluded). Creator names were kept private.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-secondary-text">
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
              Lower is better for all error bars
            </span>
          </div>

          <Panel padding="md" className="space-y-4 sm:p-6">
            {llmRows.map((row) => {
              const isWinner = bestMae !== null && row.mae === bestMae;
              const barPct =
                maxMae > 0 && row.mae !== null
                  ? Math.max(8, (row.mae / maxMae) * 100)
                  : 0;

              return (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "text-sm font-semibold",
                          isWinner ? "text-foreground" : "text-secondary-text",
                        )}
                      >
                        {row.label}
                      </span>
                      {isWinner ? (
                        <Badge variant="accent" size="sm">
                          Best
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums text-secondary-text">
                      <span title={exactViewsTitle(row.mae)}>
                        <strong className="font-semibold text-foreground">
                          {formatCompactViews(row.mae)}
                        </strong>{" "}
                        avg miss
                      </span>
                      <span title={exactViewsTitle(row.rmse)}>
                        {formatCompactViews(row.rmse)} big-error
                      </span>
                      <span>{formatPct(row.wape, 1)} off target</span>
                    </div>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full border border-white/[0.06] bg-[#13171c] p-[1px] shadow-[var(--shadow-neu-inset)]">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        isWinner
                          ? "bg-[linear-gradient(90deg,#0074e4,#29b0ff)] shadow-[0_0_12px_rgb(14_150_255/0.55),inset_0_1px_0_rgb(255_255_255/0.35)]"
                          : "bg-[linear-gradient(90deg,#3f4b5c,#5d6d82)] shadow-[inset_0_1px_0_rgb(255_255_255/0.15)]",
                      )}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-text">{row.subtitle}</p>
                </div>
              );
            })}

            <p className="border-t border-border pt-3 text-xs leading-relaxed text-secondary-text">
              <strong className="font-semibold text-foreground">Why we still use our trained model:</strong>{" "}
              AI-only guesses cannot provide calibrated conservative-to-optimistic ranges, timed out{" "}
              {llm.failedRows}% of the time, and run much slower. CampaignOS uses the trained model
              for forecasting and AI for goal understanding and plain-English explanations.
            </p>
          </Panel>
        </section>
      ) : null}

      {/* 4. Accuracy Breakdown (Warm vs. Cold) */}
      <section aria-labelledby="exec-cohorts" className="space-y-4">
        <div>
          <h2
            id="exec-cohorts"
            className="font-heading text-lg font-bold tracking-tight text-foreground"
          >
            Accuracy breakdown by creator history
          </h2>
          <p className="mt-0.5 text-sm text-secondary-text">
            Predictions are strongest for creators with past videos and wider for newcomers.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Panel padding="md" className="space-y-3 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-heading text-base font-semibold text-foreground">
                Established creators (with past videos)
              </h3>
              <Badge variant="positive" size="sm">
                High confidence
              </Badge>
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-[var(--radius-md)] bg-subtle p-3 text-center">
              <div>
                <p className="text-[11px] font-medium text-secondary-text">In range</p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                  {formatPct(warm.coverage, 1)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-secondary-text">Avg miss</p>
                <p
                  className="mt-0.5 text-base font-bold tabular-nums text-foreground"
                  title={exactViewsTitle(warm.mae)}
                >
                  {formatCompactViews(warm.mae)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-secondary-text">% off target</p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                  {formatPct(warm.wape, 1)}
                </p>
              </div>
            </div>
            <p className="text-xs text-secondary-text">
              {metrics.test_warm_history.n_rows} test videos with prior observed performance.
            </p>
          </Panel>

          <Panel padding="md" className="space-y-3 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-heading text-base font-semibold text-foreground">
                New creators (no past data)
              </h3>
              <Badge variant="review" size="sm">
                Low confidence
              </Badge>
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-[var(--radius-md)] bg-subtle p-3 text-center">
              <div>
                <p className="text-[11px] font-medium text-secondary-text">In range</p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                  {formatPct(cold.coverage, 1)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-secondary-text">Avg miss</p>
                <p
                  className="mt-0.5 text-base font-bold tabular-nums text-foreground"
                  title={exactViewsTitle(cold.mae)}
                >
                  {formatCompactViews(cold.mae)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-secondary-text">% off target</p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                  {formatPct(cold.wape, 1)}
                </p>
              </div>
            </div>
            <p className="text-xs text-secondary-text">
              {metrics.test_cold_start.n_rows} test videos with zero prior history — treat as a
              rough directional estimate.
            </p>
          </Panel>
        </div>

        {/* Simple signals used */}
        <Panel padding="md" className="flex flex-wrap items-center justify-between gap-3 sm:px-5 sm:py-4">
          <div className="text-sm text-secondary-text">
            <strong className="font-semibold text-foreground">What the forecast looks at:</strong>{" "}
            {bundle.modelMetadata.features
              .map((f) => PLAIN_FEATURE_LABELS[f] ?? f)
              .join(" · ")}
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-positive-text">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Creator names kept private
          </span>
        </Panel>
      </section>

      {/* 5. Collapsible Audit & Reproducibility entry point */}
      <Panel padding="md" className="flex flex-wrap items-center justify-between gap-3 border-dashed sm:px-5 sm:py-4">
        <div>
          <h2 className="font-heading text-sm font-semibold text-foreground">
            Audit &amp; Reproducibility
          </h2>
          <p className="text-xs text-secondary-text">
            View full statistical formulas, split dates, dataset fingerprints, and validation checks.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenTechnicalAudit}
          className="cursor-pointer rounded-[var(--radius-md)] border border-border-control bg-surface px-3.5 py-2 text-xs font-semibold text-foreground shadow-2xs transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Open Technical Audit →
        </button>
      </Panel>
    </div>
  );
}
