"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Database,
  Info,
  Layers,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Panel,
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import {
  CoverageCalibrationChart,
  MetricComparisonGroup,
} from "@/components/evaluation/metric-comparison-bar";
import { ExecutiveEvaluationView } from "@/components/evaluation/executive-evaluation-view";
import {
  formatBenchmarkViews,
  type ModelEvaluationViewModel,
} from "@/lib/evaluation-adapter";
import {
  formatInr,
  formatIsoDate,
  formatIsoDateTime,
  formatNullableCpvInr,
  formatNullableRate,
  formatSignedPercentDelta,
  formatWapeRate,
} from "@/lib/formatters";
import { cn } from "@/lib/utils";

export interface ModelEvaluationViewProps {
  evaluation: ModelEvaluationViewModel;
  returnLabel?: string;
  onReturnToCampaign?: () => void;
}

const SPLIT_SEGMENT_CLASSES: Record<string, string> = {
  train: "bg-border-control border-r border-surface",
  validation: "bg-info-accent border-r border-surface",
  calibration: "bg-review-accent border-r border-surface",
  test: "bg-accent",
};

const SPLIT_DOT_CLASSES: Record<string, string> = {
  train: "bg-border-control",
  validation: "bg-info-accent",
  calibration: "bg-review-accent",
  test: "bg-accent",
};

export function ModelEvaluationView({
  evaluation,
  returnLabel,
  onReturnToCampaign,
}: ModelEvaluationViewProps) {
  const [selectedSegment, setSelectedSegment] = useState<"overall" | "warm" | "cold">("overall");
  const [viewMode, setViewMode] = useState<"executive" | "technical">("executive");

  const { runtimeContext, creatorAlignment, llmBaseline } = evaluation;
  const isMockRuntime =
    runtimeContext.runtimeMlMode === "mock" || runtimeContext.activePlanMlIsMock === true;

  return (
    <div className="space-y-6">
      {/* Top Bar: Return Context + Executive / Technical View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-border bg-surface px-4 py-2.5 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center gap-2 text-xs text-secondary-text">
          {onReturnToCampaign && returnLabel ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onReturnToCampaign}
                leadingIcon={<ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {returnLabel}
              </Button>
              {runtimeContext.activePlanId ? (
                <Badge
                  variant={
                    runtimeContext.activePlanStatus === "approved"
                      ? "positive"
                      : runtimeContext.activePlanStatus === "needs_clarification"
                        ? "review"
                        : "neutral"
                  }
                  size="sm"
                  dot
                >
                  {runtimeContext.activePlanStatus === "approved"
                    ? "Approved · Locked"
                    : runtimeContext.activePlanStatus === "needs_clarification"
                      ? "Clarification pending"
                      : "Active draft"}
                </Badge>
              ) : null}
            </>
          ) : (
            <span className="font-medium text-foreground">Model Evaluation</span>
          )}
        </div>

        <div
          role="group"
          aria-label="Evaluation view mode"
          className="inline-flex items-center rounded-[var(--radius-md)] border border-border bg-subtle p-0.5"
        >
          <button
            type="button"
            aria-pressed={viewMode === "executive"}
            onClick={() => setViewMode("executive")}
            className={cn(
              "cursor-pointer rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-semibold transition-colors",
              viewMode === "executive"
                ? "bg-surface text-foreground shadow-xs"
                : "text-secondary-text hover:text-foreground",
            )}
          >
            Executive View
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "technical"}
            onClick={() => setViewMode("technical")}
            className={cn(
              "cursor-pointer rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-semibold transition-colors",
              viewMode === "technical"
                ? "bg-surface text-foreground shadow-xs"
                : "text-secondary-text hover:text-foreground",
            )}
          >
            Technical Audit
          </button>
        </div>
      </div>

      {/* Runtime provenance distinction notice (shown in Technical Audit only) */}
      {viewMode === "technical" && isMockRuntime ? (
        <Alert
          variant="review"
          icon={<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
          title={
            runtimeContext.activePlanIsMlFallback
              ? "Active plan used Mock ML fallback — this benchmark covers the offline trained CatBoost artifact"
              : runtimeContext.runtimeMlMode === "live" && runtimeContext.activePlanMlIsMock
                ? "Active saved plan uses Mock ML — this benchmark covers the offline trained CatBoost artifact"
                : "Active runtime uses Mock ML — this benchmark covers the offline trained CatBoost artifact"
          }
          description={`The connected campaign runtime currently reports ml_mode=${runtimeContext.runtimeMlMode}, llm_mode=${runtimeContext.runtimeLlmMode}, creator_data_source=${runtimeContext.runtimeCreatorDataSource ?? "simulated"}. ${
            runtimeContext.runtimeMlMode === "live" && runtimeContext.activePlanMlIsMock
              ? "The currently displayed plan retains its historical mock ML provenance."
              : "Plan forecasts in the active campaign workspace do not invoke the trained CatBoost artifact evaluated below unless live ML mode runs cleanly without fallback."
          }`}
        />
      ) : runtimeContext.modelVersionMismatchWithRuntime ? (
        <Alert
          variant="review"
          icon={<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
          title="Model version mismatch between active plan and offline evaluation artifact"
          description={`Active plan used ${runtimeContext.activePlanMlModelName ?? "unknown"} ${runtimeContext.activePlanMlModelVersion ?? ""}, whereas the verified evaluation artifact covers ${
            evaluation.status === "ready"
              ? `${evaluation.bundle.evaluationMetrics.model_name} ${evaluation.bundle.evaluationMetrics.model_version}`
              : "a different model artifact"
          }.`}
        />
      ) : !runtimeContext.backendAvailable ? (
        <Alert
          variant="info"
          icon={<Info className="mt-0.5 h-4 w-4 shrink-0 text-info-accent" aria-hidden="true" />}
          title="Offline aggregate evaluation artifacts (backend API offline)"
          description="Displaying verified static evaluation artifacts bundled from repository ML outputs. Live backend health status is currently unavailable."
        />
      ) : runtimeContext.runtimeMlMode === "live" &&
        runtimeContext.runtimeCreatorDataSource === "simulated" ? (
        <Alert
          variant="info"
          icon={<Info className="mt-0.5 h-4 w-4 shrink-0 text-info-accent" aria-hidden="true" />}
          title="Live CatBoost ML active with simulated creators — active catalog runs cold-start inference"
          description={`Connected runtime reports ml_mode=${runtimeContext.runtimeMlMode}, llm_mode=${runtimeContext.runtimeLlmMode}, creator_data_source=simulated. Because simulated catalog IDs do not match historical USvideos channels (0 / 7 matched), live ML predictions default to cold-start inference rather than warm-history performance.`}
        />
      ) : runtimeContext.runtimeMlMode === "live" && runtimeContext.runtimeLlmMode === "mock" ? (
        <Alert
          variant="info"
          icon={<Info className="mt-0.5 h-4 w-4 shrink-0 text-info-accent" aria-hidden="true" />}
          title="Live CatBoost ML active · Mock LLM explanations"
          description="Connected runtime uses live CatBoost forecasts alongside deterministic mock LLM goal parsing and explanations."
        />
      ) : null}

      {evaluation.status === "invalid" ? (
        <Panel padding="md" className="space-y-4 sm:p-6">
          <PanelTitle as="h1" className="text-xl sm:text-2xl">
            Model evaluation &amp; scientific methodology
          </PanelTitle>
          <ErrorState
            headingAs="h2"
            title="ML evaluation artifacts unavailable or invalid"
            message="The evaluation artifacts failed structural, cohort, temporal-order, or provenance validation checks and cannot be displayed safely."
            details={evaluation.issues
              .map((issue) => `${issue.code}: ${issue.message}`)
              .join(" | ")}
            action={
              onReturnToCampaign && returnLabel ? (
                <Button variant="outline" size="sm" onClick={onReturnToCampaign}>
                  {returnLabel}
                </Button>
              ) : undefined
            }
          />
        </Panel>
      ) : viewMode === "executive" ? (
        <ExecutiveEvaluationView
          evaluation={evaluation}
          onOpenTechnicalAudit={() => setViewMode("technical")}
        />
      ) : (
        <EvaluationBody
          evaluation={evaluation}
          selectedSegment={selectedSegment}
          onSelectSegment={setSelectedSegment}
          creatorAlignment={creatorAlignment}
          llmBaseline={llmBaseline}
        />
      )}
    </div>
  );
}

function EvaluationBody({
  evaluation,
  selectedSegment,
  onSelectSegment,
  creatorAlignment,
  llmBaseline,
}: {
  evaluation: Extract<ModelEvaluationViewModel, { status: "ready" }>;
  selectedSegment: "overall" | "warm" | "cold";
  onSelectSegment: (segment: "overall" | "warm" | "cold") => void;
  creatorAlignment: ModelEvaluationViewModel["creatorAlignment"];
  llmBaseline: ModelEvaluationViewModel["llmBaseline"];
}) {
  const { bundle, segments, coverageRows, splits, backtest, runtimeContext } = evaluation;
  const metrics = bundle.evaluationMetrics;
  const metadata = bundle.modelMetadata;
  const manifest = bundle.splitManifest;

  const overallCal = metrics.test_overall_calibrated.catboost_quantile;
  const coldMetrics = metrics.test_cold_start.catboost_quantile;
  const coldBaseline =
    metrics.test_cold_start.baseline_recent_median ?? metrics.test_cold_start.baseline_recent_mean;

  const jumpSections = [
    { id: "eval-section-overview", label: "Overview" },
    { id: "eval-section-baselines", label: "Baselines" },
    { id: "eval-section-llm", label: "LLM Baseline" },
    { id: "eval-section-calibration", label: "Calibration" },
    { id: "eval-section-cohorts", label: "Warm vs Cold" },
    { id: "eval-section-temporal", label: "Splits" },
    { id: "eval-section-backtest", label: "Backtest" },
    { id: "eval-section-limits", label: "Limits" },
  ];

  return (
    <div className="space-y-6">
      {/* Sticky Section Jump Bar */}
      <nav
        aria-label="Model evaluation sections"
        className="sticky top-[65px] z-20 -mx-1 flex items-center gap-1.5 overflow-x-auto rounded-[var(--radius-lg)] border border-border/90 bg-surface/90 px-2 py-2 shadow-[var(--shadow-card)] backdrop-blur-md"
      >
        <span className="shrink-0 pl-1.5 pr-1 text-[11px] font-semibold uppercase tracking-wider text-muted-text">
          Jump to
        </span>
        {jumpSections.map((sec) => (
          <a
            key={sec.id}
            href={`#${sec.id}`}
            className="shrink-0 whitespace-nowrap rounded-full border border-transparent bg-subtle px-3 py-1 text-xs font-medium text-secondary-text transition-colors hover:border-accent-border hover:bg-accent-tint hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {sec.label}
          </a>
        ))}
      </nav>

      {/* 1. Model & Evaluation Context */}
      <Panel id="eval-section-overview" padding="md" className="scroll-mt-32 sm:p-6" aria-labelledby="eval-context-heading">
        <PanelHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent" size="sm">
              {metrics.model_name} v{metrics.model_version}
            </Badge>
            <Badge variant="neutral" size="sm">
              Schema {manifest.schema_version}
            </Badge>
            <Badge variant="neutral" size="sm">
              Real public dataset · US Trending YouTube
            </Badge>
            <Badge variant="review" size="sm">
              Evaluated offline · Not Indian creator catalog
            </Badge>
          </div>
          <PanelTitle as="h1" id="eval-context-heading" className="mt-3 text-xl sm:text-2xl">
            Model evaluation &amp; scientific methodology
          </PanelTitle>
          <PanelDescription className="mt-1.5 text-sm sm:text-[15px]">
            Held-out chronological evaluation of CampaignOS&apos;s quantile view-prediction model,
            split-conformal intervals, baseline benchmarks, and proxy budget backtest.
          </PanelDescription>
        </PanelHeader>

        <PanelContent className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
              <p className="text-xs text-muted-text">Model architecture</p>
              <p className="mt-1 text-sm font-semibold text-foreground">
                3 CatBoost Quantile regressors
              </p>
              <p className="mt-1 text-xs text-secondary-text tabular-nums">
                P10 ({metadata.trees.q10} trees) · P50 ({metadata.trees.q50} trees) · P90 (
                {metadata.trees.q90} trees) on <code className="font-mono">log1p(views)</code>
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
              <p className="text-xs text-muted-text">Dataset &amp; unique posts</p>
              <p className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                {formatBenchmarkViews(bundle.totalPosts)} unique US trending videos
              </p>
              <p className="mt-1 text-xs text-secondary-text tabular-nums">
                Held-out test cohort: {formatBenchmarkViews(metrics.test_overall_calibrated.n_rows)} posts (
                {formatBenchmarkViews(metrics.test_warm_history.n_rows)} warm ·{" "}
                {formatBenchmarkViews(metrics.test_cold_start.n_rows)} cold)
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
              <p className="text-xs text-muted-text">Conformal interval coverage</p>
              <p className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                {formatNullableRate(overallCal.coverage, 2)} observed vs{" "}
                {formatNullableRate(metrics.nominal_coverage, 0)} nominal
              </p>
              <p className="mt-1 text-xs text-secondary-text tabular-nums">
                {metrics.calibration_method.replace(/_/g, " ")} (
                <code className="font-mono">q_hat={metrics.calibration_q_hat_log1p.toFixed(4)}</code>)
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
              <p className="text-xs text-muted-text">Model data cutoff (UTC)</p>
              <p className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                {formatIsoDate(bundle.derivedModelDataCutoffUtc)}
              </p>
              <p className="mt-1 text-xs text-secondary-text">
                Test window: {formatIsoDate(metadata.split_date_ranges.test.prediction_at_min)} –{" "}
                {formatIsoDate(metadata.split_date_ranges.test.target_observed_at_max)}
              </p>
            </div>
          </div>

          <div className="rounded-[var(--radius-md)] border border-accent-border bg-selected/50 p-4 text-xs">
            <h2 className="font-heading text-xs font-semibold uppercase tracking-wide text-accent-hover">
              Key evaluation takeaways
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-4 leading-relaxed text-secondary-text">
              <li>
                <strong className="font-medium text-foreground">Point accuracy &amp; calibration:</strong>{" "}
                On held-out US trending posts (n = {formatBenchmarkViews(metrics.test_overall_calibrated.n_rows)}),{" "}
                {metrics.model_name} achieves {formatNullableRate(overallCal.coverage, 2)} empirical P10–P90 coverage against a{" "}
                {formatNullableRate(metrics.nominal_coverage, 0)} nominal target.
              </li>
              <li>
                <strong className="font-medium text-foreground">Cold-start limitation:</strong>{" "}
                Where creators have zero prior observed trending snapshots (n = {formatBenchmarkViews(metrics.test_cold_start.n_rows)}), coverage drops to{" "}
                {formatNullableRate(coldMetrics.coverage, 2)} and CatBoost trails the simpler training-median fallback.
              </li>
              <li>
                <strong className="font-medium text-foreground">Catalog representativeness:</strong>{" "}
                Evaluated on public US YouTube Trending videos, with 0 / {creatorAlignment.backendCatalogCreators} simulated Indian catalog IDs matching historical channel IDs.
              </li>
            </ul>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-[var(--radius-md)] border border-border bg-surface p-4">
              <h2 className="font-heading text-xs font-semibold uppercase tracking-wide text-muted-text">
                Prediction target &amp; representativeness scope
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-secondary-text">
                <strong className="font-medium text-foreground">Exact target:</strong>{" "}
                {metrics.target_definition}. In this dataset, observation lag varies across{" "}
                <span className="tabular-nums font-medium text-foreground">0.46 to 28.17 days</span>{" "}
                (median ~2.1 days) — it is not a fixed 7-day window or guaranteed final sponsored
                campaign views.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-secondary-text">
                <strong className="font-medium text-foreground">Dataset scope:</strong>{" "}
                {metrics.source}. It reflects English/US YouTube Trending uploads and does{" "}
                <strong className="font-medium text-foreground">not</strong> generalize cleanly to
                non-trending uploads, Indian creator catalogs, Instagram Reels, or paid brand posts.
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-border bg-surface p-4">
              <h2 className="font-heading text-xs font-semibold uppercase tracking-wide text-muted-text">
                Cutoff-safe input features &amp; quantile structure
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-secondary-text">
                Every feature is computed strictly before <code className="font-mono">publish_time</code>{" "}
                from observed past outcomes, with zero post-hoc follower counts:
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {metadata.features.map((feat) => (
                  <Badge
                    key={feat}
                    variant={metadata.categorical_features.includes(feat) ? "accent" : "neutral"}
                    size="sm"
                    className="font-mono"
                  >
                    {feat}
                    {metadata.categorical_features.includes(feat) ? " (cat)" : ""}
                  </Badge>
                ))}
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-muted-text">
                <strong className="font-medium text-foreground">How quantiles work:</strong> P10
                estimates a conservative lower scenario, P50 estimates the median (50th percentile,
                not arithmetic mean), and P90 estimates an upper scenario adjusted via split-conformal
                calibration.
              </p>
            </div>
          </div>
        </PanelContent>
      </Panel>

      {/* 2. Historical Baseline & CatBoost ML Comparison */}
      <Panel
        id="eval-section-baselines"
        role="region"
        padding="md"
        className="scroll-mt-32 sm:p-6"
        aria-labelledby="eval-baselines-heading"
      >
        <PanelHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PanelTitle as="h2" id="eval-baselines-heading">
              Historical baseline &amp; CatBoost ML comparison
            </PanelTitle>
            <Badge variant="neutral" size="sm" className="tabular-nums">
              Full test split · n = {formatBenchmarkViews(metrics.test_overall_calibrated.n_rows)}
            </Badge>
          </div>
          <PanelDescription>
            Held-out point accuracy of CatBoost P50 against simple historical estimators across the
            complete {formatBenchmarkViews(metrics.test_overall_calibrated.n_rows)}-row test split.
            For MAE, RMSE, and WAPE, lower numbers indicate smaller prediction error.
          </PanelDescription>
        </PanelHeader>

        <PanelContent className="space-y-5">
          <Tabs value={selectedSegment} onValueChange={(v) => onSelectSegment(v as "overall" | "warm" | "cold")}>
            <TabsList aria-label="Evaluation cohort slice">
              {segments.map((seg) => (
                <TabsTrigger key={seg.key} value={seg.key}>
                  {seg.label}
                </TabsTrigger>
              ))}
            </TabsList>

            {segments.map((seg) => (
              <TabsContent key={seg.key} value={seg.key} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-subtle px-3.5 py-2.5 text-xs">
                  <span className="text-secondary-text">{seg.description}</span>
                  <Badge
                    variant={seg.catboostOutperformsAllBaselines ? "accent" : "review"}
                    size="sm"
                  >
                    {seg.winnerBadge}
                  </Badge>
                </div>

                <p className="text-xs leading-relaxed text-secondary-text">{seg.winnerSummary}</p>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  <MetricComparisonGroup
                    title="MAE (Mean Absolute Error)"
                    subtitle="Average absolute miss in views per post"
                    items={seg.maeBars}
                  />
                  <MetricComparisonGroup
                    title="RMSE (Root Mean Squared Error)"
                    subtitle="Penalizes large tail misses more heavily"
                    items={seg.rmseBars}
                  />
                  <MetricComparisonGroup
                    title="WAPE (Weighted Abs. % Error)"
                    subtitle="Total absolute error divided by total actual views"
                    items={seg.wapeBars}
                  />
                </div>

                {/* Exact tabular summary matching artifact figures */}
                <div className="overflow-x-auto rounded-[var(--radius-md)] border border-border">
                  <table className="w-full border-collapse text-left text-xs">
                    <caption className="sr-only">
                      Held-out {seg.label} error metrics comparing CatBoost quantile P50 with historical baselines
                    </caption>
                    <thead>
                      <tr className="border-b border-border bg-subtle text-muted-text">
                        <th scope="col" className="px-3.5 py-2.5 font-medium">
                          Estimator ({seg.label})
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-right font-medium">
                          MAE (views ↓)
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-right font-medium">
                          RMSE (views ↓)
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-right font-medium">
                          WAPE (↓)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-surface">
                      {seg.maeBars.map((row, idx) => {
                        const rmseRow = seg.rmseBars[idx];
                        const wapeRow = seg.wapeBars[idx];
                        return (
                          <tr key={row.id}>
                            <td className="px-3.5 py-2.5 font-medium text-foreground">
                              {row.label}
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-foreground">
                              {row.formattedValue}
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-foreground">
                              {rmseRow?.formattedValue ?? "Unavailable"}
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-foreground">
                              {wapeRow?.formattedValue ?? "Unavailable"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </TabsContent>
            ))}
          </Tabs>
        </PanelContent>
      </Panel>

      {/* 2B. Standalone LLM-Only Forecasting Benchmark */}
      <Panel
        id="eval-section-llm"
        role="region"
        padding="md"
        className="scroll-mt-32 sm:p-6"
        aria-labelledby="eval-llm-benchmark-heading"
      >
        <PanelHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <PanelTitle as="h2" id="eval-llm-benchmark-heading">
                LLM-only forecasting benchmark
              </PanelTitle>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={llmBaseline.status === "ready" ? "review" : "neutral"} size="sm">
                {llmBaseline.statusLabel}
              </Badge>
              {llmBaseline.status === "ready" ? (
                <Badge variant="neutral" size="sm">
                  Paired n = {llmBaseline.evaluatedRows} subset only
                </Badge>
              ) : null}
            </div>
          </div>
          <PanelDescription>
            Offline prompt-only view prediction benchmark evaluated on anonymized pre-publication
            features. Strictly separated from full-split (n ={" "}
            {formatBenchmarkViews(metrics.test_overall_calibrated.n_rows)}) CatBoost metrics.
          </PanelDescription>
        </PanelHeader>

        <PanelContent className="space-y-5">
          {llmBaseline.status === "missing" ? (
            <div className="space-y-3">
              <EmptyState
                headingAs="h3"
                icon={<Sparkles className="h-5 w-5" aria-hidden="true" />}
                title="LLM-only forecasting benchmark unavailable"
                description={llmBaseline.reason}
              />
              <Alert
                variant="info"
                icon={<Info className="mt-0.5 h-4 w-4 shrink-0 text-info-text" aria-hidden="true" />}
                title="Runtime LLM role remains distinct from view forecasting"
                description={`${llmBaseline.note} (Current runtime llm_mode: ${runtimeContext.runtimeLlmMode}).`}
              />
            </div>
          ) : llmBaseline.status === "invalid" ? (
            <ErrorState
              headingAs="h3"
              title="LLM-only forecasting benchmark failed validation"
              message={llmBaseline.reason}
              details={llmBaseline.issues
                .map((issue) => `${issue.code}: ${issue.message}`)
                .join(" | ")}
            />
          ) : (
            <>
              <Alert
                variant="review"
                icon={
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-review-accent"
                    aria-hidden="true"
                  />
                }
                title={`Partial sample (${llmBaseline.evaluatedRows} of ${llmBaseline.requestedRows} evaluated; ${llmBaseline.failedRows} failed) — not comparable to full-test CatBoost (n = ${llmBaseline.totalTestRows})`}
                description={`Metrics describe only the ${llmBaseline.evaluatedRows} successfully evaluated rows (${llmBaseline.completionRatePct.toFixed(0)}% completion) from a deterministic ${llmBaseline.requestedRows}-row sample of the ${llmBaseline.totalTestRows}-row held-out test split. Because ${llmBaseline.failedRows} requested evaluations failed and are excluded, selection bias may affect these point estimates. Compare ${llmBaseline.model} strictly against recent mean and recent median computed on this identical ${llmBaseline.evaluatedRows}-row subset — never rank against full-test ${metrics.model_name} (n = ${llmBaseline.totalTestRows}).`}
              />

              {/* Scope, Completion, Cohort & Privacy Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="min-w-0 rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
                  <p className="text-xs text-muted-text">Evaluated model &amp; sample</p>
                  <p className="mt-1 break-words font-mono text-sm font-semibold text-foreground">
                    {llmBaseline.model}
                  </p>
                  <p className="mt-1 text-xs text-secondary-text">
                    Split: <code className="font-mono">{llmBaseline.split}</code> (
                    {formatBenchmarkViews(llmBaseline.totalTestRows)} held-out rows) ·{" "}
                    <code className="break-all font-mono">{llmBaseline.sampling}</code>
                  </p>
                </div>

                <div className="min-w-0 rounded-[var(--radius-md)] border border-review-border bg-review-tint/60 p-3.5">
                  <p className="text-xs text-muted-text">Evaluation completion</p>
                  <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                    {llmBaseline.evaluatedRows} / {llmBaseline.requestedRows} (
                    {llmBaseline.completionRatePct.toFixed(0)}% completion)
                  </p>
                  <p className="mt-1 text-xs text-secondary-text">
                    {llmBaseline.failedRows} failed &amp; excluded · completion rate is distinct from
                    prediction accuracy
                  </p>
                </div>

                <div className="min-w-0 rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
                  <p className="text-xs text-muted-text">Cohort &amp; uncertainty scope</p>
                  <p className="mt-1 text-sm font-semibold text-foreground">
                    Point estimates only
                  </p>
                  <p className="mt-1 text-xs text-secondary-text">
                    Covers {llmBaseline.sampleShareOfTestPct.toFixed(1)}% of test split · no
                    calibrated P10–P90 intervals
                  </p>
                </div>

                <div className="min-w-0 rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
                  <p className="text-xs text-muted-text">Creator privacy disclosure</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-foreground">
                    creator_names_sent: {String(llmBaseline.creatorNamesSent)}
                  </p>
                  <p className="mt-1 text-xs text-secondary-text">
                    {llmBaseline.featuresProvided.length} pre-publication features only · zero
                    creator names or targets sent
                  </p>
                </div>
              </div>

              {/* Same-Subset Metric Comparison (n = 82) */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-subtle px-3.5 py-2.5 text-xs">
                  <h3 className="font-heading text-xs font-semibold text-foreground">
                    Paired same-subset comparison (n = {llmBaseline.evaluatedRows} evaluated rows)
                  </h3>
                  <Badge
                    variant={llmBaseline.llmLowestAcrossAll ? "accent" : "review"}
                    size="sm"
                  >
                    {llmBaseline.comparisonBadge}
                  </Badge>
                </div>

                <p className="text-xs leading-relaxed text-secondary-text">
                  {llmBaseline.comparisonSummary}
                </p>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  <MetricComparisonGroup
                    title="MAE (Mean Absolute Error)"
                    subtitle={`Paired n = ${llmBaseline.evaluatedRows} subset · views`}
                    items={llmBaseline.maeBars}
                  />
                  <MetricComparisonGroup
                    title="RMSE (Root Mean Squared Error)"
                    subtitle={`Paired n = ${llmBaseline.evaluatedRows} subset · views`}
                    items={llmBaseline.rmseBars}
                  />
                  <MetricComparisonGroup
                    title="WAPE (Weighted Abs. % Error)"
                    subtitle={`Paired n = ${llmBaseline.evaluatedRows} subset · ratio × 100%`}
                    items={llmBaseline.wapeBars}
                  />
                </div>

                <div className="overflow-x-auto rounded-[var(--radius-md)] border border-border">
                  <table className="w-full border-collapse text-left text-xs">
                    <caption className="sr-only">
                      Same-subset (n = {llmBaseline.evaluatedRows}) point prediction error metrics
                      comparing {llmBaseline.model} with recent mean and recent median baselines
                    </caption>
                    <thead>
                      <tr className="border-b border-border bg-subtle text-muted-text">
                        <th scope="col" className="px-3.5 py-2.5 font-medium">
                          Estimator (n = {llmBaseline.evaluatedRows} subset)
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-right font-medium">
                          MAE (views ↓)
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-right font-medium">
                          RMSE (views ↓)
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-right font-medium">
                          WAPE (↓)
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 font-medium">
                          Calibrated interval?
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-surface">
                      {llmBaseline.maeBars.map((row, idx) => {
                        const rmseRow = llmBaseline.rmseBars[idx];
                        const wapeRow = llmBaseline.wapeBars[idx];
                        return (
                          <tr key={row.id}>
                            <td className="px-3.5 py-2.5 font-medium text-foreground">
                              {row.label}
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-foreground">
                              {row.formattedValue}
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-foreground">
                              {rmseRow?.formattedValue ?? "Unavailable"}
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-foreground">
                              {wapeRow?.formattedValue ?? "Unavailable"}
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-2.5 text-secondary-text">
                              No (point estimate only)
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Methodology, Privacy, Cold-Start Handling & Limitations */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="min-w-0 rounded-[var(--radius-md)] border border-border bg-surface p-4 text-xs">
                  <h3 className="font-heading text-xs font-semibold uppercase tracking-wide text-muted-text">
                    Pre-publication inputs &amp; privacy
                  </h3>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {llmBaseline.featuresProvided.map((feat) => (
                      <Badge key={feat} variant="neutral" size="sm" className="font-mono">
                        {feat}
                      </Badge>
                    ))}
                  </div>
                  <p className="mt-2.5 break-words leading-relaxed text-secondary-text">
                    <strong className="font-medium text-foreground">Source disclaimer:</strong>{" "}
                    {llmBaseline.disclaimer}
                  </p>
                  <p className="mt-2 break-all font-mono text-[11px] text-muted-text">
                    Source: {llmBaseline.sourceLabel} · Dataset SHA-256:{" "}
                    {llmBaseline.datasetFingerprint}
                  </p>
                </div>

                <div className="min-w-0 rounded-[var(--radius-md)] border border-border bg-surface p-4 text-xs">
                  <h3 className="font-heading text-xs font-semibold uppercase tracking-wide text-muted-text">
                    Partial-evaluation &amp; runtime caveats
                  </h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 leading-relaxed text-secondary-text">
                    <li>
                      <strong className="font-medium text-foreground">Incomplete subset:</strong>{" "}
                      {llmBaseline.failedRows} of {llmBaseline.requestedRows} requested predictions
                      failed and are omitted from MAE/RMSE/WAPE, introducing possible selection
                      bias across the {llmBaseline.evaluatedRows}-row cohort.
                    </li>
                    <li>
                      <strong className="font-medium text-foreground">Cohort boundary:</strong>{" "}
                      Do not compare n = {llmBaseline.evaluatedRows} subset error directly against
                      the full n = {llmBaseline.totalTestRows} held-out CatBoost split or rank them
                      as equivalent populations.
                    </li>
                    <li>
                      <strong className="font-medium text-foreground">Live planning separation:</strong>{" "}
                      {llmBaseline.runtimeBoundaryNote} (Active runtime{" "}
                      <code className="font-mono">llm_mode</code>:{" "}
                      <code className="font-mono">{runtimeContext.runtimeLlmMode}</code>).
                    </li>
                  </ul>
                </div>
              </div>
            </>
          )}
        </PanelContent>
      </Panel>

      {/* 3. Conformal Calibration & Cold-Start Evaluation */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel id="eval-section-calibration" padding="md" className="scroll-mt-32 sm:p-6" aria-labelledby="eval-calibration-heading">
          <PanelHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <PanelTitle as="h2" id="eval-calibration-heading">
                Prediction interval calibration
              </PanelTitle>
              <Badge variant="neutral" size="sm" className="tabular-nums">
                Nominal target: {formatNullableRate(metrics.nominal_coverage, 0)}
              </Badge>
            </div>
            <PanelDescription>
              Coverage measures how often actual outcomes land between P10 and P90. Lower observed
              coverage indicates wider temporal shift or higher uncertainty for that cohort.
            </PanelDescription>
          </PanelHeader>

          <PanelContent className="space-y-4">
            <CoverageCalibrationChart
              nominalCoverage={metrics.nominal_coverage}
              rows={coverageRows}
            />

            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5 text-xs">
              <p className="font-medium text-foreground">
                Held-out quantile pinball losses (overall n = {metrics.test_overall_calibrated.n_rows})
              </p>
              <dl className="mt-2 grid grid-cols-1 gap-2 min-[375px]:grid-cols-3">
                <div>
                  <dt className="text-muted-text">q10 loss (↓)</dt>
                  <dd className="mt-0.5 tabular-nums font-medium text-foreground">
                    {formatBenchmarkViews(overallCal.pinball_q10, 2)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-text">q50 loss (↓)</dt>
                  <dd className="mt-0.5 tabular-nums font-medium text-foreground">
                    {formatBenchmarkViews(overallCal.pinball_q50, 2)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-text">q90 loss (↓)</dt>
                  <dd className="mt-0.5 tabular-nums font-medium text-foreground">
                    {formatBenchmarkViews(overallCal.pinball_q90, 2)}
                  </dd>
                </div>
              </dl>
            </div>

            <p className="text-xs leading-relaxed text-muted-text">
              Important distinction:{" "}
              {overallCal.coverage !== null
                ? `${formatNullableRate(overallCal.coverage, 2)} coverage`
                : "observed coverage"}{" "}
              is empirical interval containment across individual posts — it is not point prediction
              accuracy, and per-post calibration does not establish calibrated probability bounds for
              summed campaign totals.
            </p>
          </PanelContent>
        </Panel>

        <Panel id="eval-section-cohorts" padding="md" className="scroll-mt-32 sm:p-6" aria-labelledby="eval-cold-start-heading">
          <PanelHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <PanelTitle as="h2" id="eval-cold-start-heading">
                Cold-start evaluation (n = {metrics.test_cold_start.n_rows})
              </PanelTitle>
              <Badge variant="review" size="sm">
                history_count == 0
              </Badge>
            </div>
            <PanelDescription>
              Evaluates posts published by creators with zero prior observed trending snapshots before{" "}
              <code className="font-mono">publish_time</code>.
            </PanelDescription>
          </PanelHeader>

          <PanelContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
                <p className="text-muted-text">CatBoost cold-start MAE</p>
                <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                  {formatBenchmarkViews(coldMetrics.mae, 2)} views
                </p>
                <p className="mt-1 text-muted-text">
                  WAPE: <span className="tabular-nums">{formatWapeRate(coldMetrics.wape, 2)}</span>
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
                <p className="text-muted-text">Train-median fallback MAE</p>
                <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                  {formatBenchmarkViews(coldBaseline?.mae, 2)} views
                </p>
                <p className="mt-1 text-muted-text">
                  WAPE: <span className="tabular-nums">{formatWapeRate(coldBaseline?.wape, 2)}</span>{" "}
                  (constant {formatBenchmarkViews(metrics.train_cold_start_median_fallback_views)})
                </p>
              </div>
            </div>

            <Alert
              variant="review"
              icon={<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
              title={
                coldMetrics.coverage !== null && Number.isFinite(coldMetrics.coverage)
                  ? `Cold-start coverage drops to ${formatNullableRate(coldMetrics.coverage, 2)} (${((coldMetrics.coverage - metrics.nominal_coverage) * 100).toFixed(1)} pp vs ${formatNullableRate(metrics.nominal_coverage, 0)} nominal)`
                  : `Cold-start coverage unavailable (vs ${formatNullableRate(metrics.nominal_coverage, 0)} nominal)`
              }
              description="Without creator track record, CatBoost intervals under-cover outcomes and trail the simpler training-median fallback. In CampaignOS, missing creator history is never coerced to zero measured performance and stays explicitly flagged for manager review."
            />

            <div className="rounded-[var(--radius-md)] border border-border bg-surface p-3.5 text-xs">
              <p className="font-medium text-foreground">Categorical confidence rule (sample sufficiency)</p>
              <dl className="mt-2 space-y-1.5 text-secondary-text">
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                  <dt className="font-medium text-foreground">High</dt>
                  <dd className="break-words text-left font-mono sm:text-right">{metadata.confidence_rule.high}</dd>
                </div>
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                  <dt className="font-medium text-foreground">Medium</dt>
                  <dd className="break-words text-left font-mono sm:text-right">{metadata.confidence_rule.medium}</dd>
                </div>
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                  <dt className="font-medium text-foreground">Low</dt>
                  <dd className="break-words text-left font-mono sm:text-right">{metadata.confidence_rule.low}</dd>
                </div>
              </dl>
              <p className="mt-2 text-[11px] text-muted-text">{metadata.confidence_rule.note}</p>
            </div>
          </PanelContent>
        </Panel>
      </div>

      {/* 4. Temporal Validation & Creator Identity Alignment */}
      <Panel id="eval-section-temporal" padding="md" className="scroll-mt-32 sm:p-6" aria-labelledby="eval-temporal-heading">
        <PanelHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PanelTitle as="h2" id="eval-temporal-heading">
              Temporal validity, leakage checks &amp; creator identity alignment
            </PanelTitle>
            <Badge variant="neutral" size="sm">
              Zero chronological split overlap
            </Badge>
          </div>
          <PanelDescription>
            Verifies that training, validation, conformal calibration, and held-out test partitions
            follow strict forward time boundaries with zero post-cutoff feature leakage.
          </PanelDescription>
        </PanelHeader>

        <PanelContent className="space-y-5">
          {/* Proportional stacked chronological split bar */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-foreground">
                Chronological partitions ({formatBenchmarkViews(bundle.totalPosts)} total unique posts)
              </span>
              <span className="text-muted-text">
                Invariant verified: <code className="font-mono">prev.target_observed_at_max &lt; next.prediction_at_min</code>
              </span>
            </div>
            <div
              role="img"
              aria-label={`Dataset split distribution across ${formatBenchmarkViews(bundle.totalPosts)} unique posts: ${splits
                .map((s) => `${s.label} ${s.rows} posts (${s.sharePct.toFixed(1)}%)`)
                .join(", ")}`}
              className="flex h-4 w-full overflow-hidden rounded-[var(--radius-sm)] border border-border bg-subtle"
            >
              {splits.map((split) => (
                <div
                  key={split.name}
                  className={cn("h-full", SPLIT_SEGMENT_CLASSES[split.name] ?? "bg-subtle")}
                  style={{ width: `${split.sharePct}%` }}
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-secondary-text">
              {splits.map((split) => (
                <span key={split.name} className="inline-flex items-center gap-1.5 tabular-nums">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "h-2.5 w-2.5 shrink-0 rounded-[2px]",
                      SPLIT_DOT_CLASSES[split.name] ?? "bg-subtle",
                    )}
                  />
                  <span>
                    {split.label}: {split.sharePct.toFixed(1)}%
                  </span>
                </span>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-[var(--radius-md)] border border-border">
            <table className="w-full border-collapse text-left text-xs">
              <caption className="sr-only">
                Chronological dataset split boundaries and unique post counts
              </caption>
              <thead>
                <tr className="border-b border-border bg-subtle text-muted-text">
                  <th scope="col" className="px-3.5 py-2.5 font-medium">
                    Split
                  </th>
                  <th scope="col" className="px-3.5 py-2.5 text-right font-medium">
                    Unique posts
                  </th>
                  <th scope="col" className="px-3.5 py-2.5 text-right font-medium">
                    Share
                  </th>
                  <th scope="col" className="px-3.5 py-2.5 font-medium">
                    <code className="font-mono">prediction_at</code> window (UTC)
                  </th>
                  <th scope="col" className="px-3.5 py-2.5 font-medium">
                    Max <code className="font-mono">target_observed_at</code>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-surface">
                {splits.map((split) => (
                  <tr key={split.name}>
                    <td className="px-3.5 py-2.5 font-medium text-foreground">{split.label}</td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums font-medium text-foreground">
                      {formatBenchmarkViews(split.rows)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums text-secondary-text">
                      {split.sharePct.toFixed(1)}%
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-secondary-text">
                      {formatIsoDate(split.predictionMin)} – {formatIsoDate(split.predictionMax)}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-foreground">
                      {formatIsoDateTime(split.targetObservedMax)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-4 text-xs">
              <div className="flex items-center gap-2 font-medium text-foreground">
                <CheckCircle2 className="h-4 w-4 text-accent" aria-hidden="true" />
                <span>Verified leakage controls</span>
              </div>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 leading-relaxed text-secondary-text">
                <li>
                  <strong className="text-foreground">Earliest-snapshot deduplication:</strong> Each{" "}
                  <code className="font-mono">video_id</code> keeps only its earliest trending snapshot within{" "}
                  <code className="font-mono">(0, 30]</code> days after publication.
                </li>
                <li>
                  <strong className="text-foreground">As-of historical features:</strong> Creator rolling history only reads posts with{" "}
                  <code className="font-mono">target_observed_at &lt;= prediction_at</code> (excluding the target post itself).
                </li>
                <li>
                  <strong className="text-foreground">Post-hoc follower exclusion:</strong> Current catalog follower counts are excluded from all model inputs.
                </li>
                <li>
                  <strong className="text-foreground">Backtest cutoff gating:</strong> Real inference &amp; historical evaluation reject timestamps prior to{" "}
                  <code className="font-mono">{formatIsoDate(bundle.derivedModelDataCutoffUtc)}</code> or outcomes observed on/before the planning cutoff.
                </li>
              </ul>
              <p className="mt-2 text-[11px] text-muted-text">
                These checks prevent the verified chronological leakage paths above, though temporal shifts across future periods remain possible.
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-review-border bg-review-tint/60 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-medium text-foreground">
                  <ShieldAlert className="h-4 w-4 text-review-accent" aria-hidden="true" />
                  <span>Creator identity alignment ({creatorAlignment.cutoffDateUtc} audit)</span>
                </div>
                <Badge variant="review" size="sm">
                  0 / {creatorAlignment.backendCatalogCreators} matched (0.0%)
                </Badge>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2.5">
                <div>
                  <dt className="text-muted-text">Simulated catalog IDs</dt>
                  <dd className="tabular-nums font-semibold text-foreground">
                    {creatorAlignment.backendCatalogCreators}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-text">Historical channel IDs</dt>
                  <dd className="tabular-nums font-semibold text-foreground">
                    {formatBenchmarkViews(creatorAlignment.mlHistoryCreators)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-text">Exact ID matches</dt>
                  <dd className="tabular-nums font-semibold text-review-text">
                    {creatorAlignment.exactMatchingIds} (0% overlap)
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-text">Eligible posts matched</dt>
                  <dd className="tabular-nums font-semibold text-foreground">
                    {creatorAlignment.eligiblePostsForBackendCreators} /{" "}
                    {formatBenchmarkViews(creatorAlignment.eligibleHistoricalPostsByCutoff)}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 leading-relaxed text-secondary-text">
                {creatorAlignment.explanation} Source:{" "}
                <code className="font-mono text-[11px]">{creatorAlignment.sourceDocument}</code>.
              </p>
              <p className="mt-1.5 text-[11px] text-muted-text">{creatorAlignment.auditNote}</p>
            </div>
          </div>
        </PanelContent>
      </Panel>

      {/* 5. Proxy Budget Allocation Backtest */}
      <Panel id="eval-section-backtest" padding="md" className="scroll-mt-32 sm:p-6" aria-labelledby="eval-backtest-heading">
        <PanelHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PanelTitle as="h2" id="eval-backtest-heading">
              Proxy budget allocation backtest
            </PanelTitle>
            <Badge variant="review" size="sm">
              Simulated flat pricing · Proxy replay
            </Badge>
          </div>
          <PanelDescription>
            Historical top-K post selection replay over the held-out test split using simulated equal
            per-post pricing. Distinct from live OR-Tools campaign allocations and real campaign ROI.
          </PanelDescription>
        </PanelHeader>

        <PanelContent className="space-y-4">
          {backtest.status === "missing" ? (
            <EmptyState
              title="Proxy backtest report unavailable"
              description={backtest.reason ?? "The backtest artifact could not be found."}
            />
          ) : backtest.status === "invalid" ? (
            <ErrorState
              title="Proxy backtest artifact failed validation"
              message={backtest.reason ?? "The backtest artifact contains inconsistent cohort or budget figures."}
            />
          ) : (
            <>
              <Alert
                variant="review"
                icon={<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
                title="Simulated flat-pricing proxy backtest — does not establish real ROI or causal lift"
                description={backtest.disclaimer}
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
                  <p className="text-muted-text">Simulated budget</p>
                  <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                    {formatInr(backtest.budgetInrSimulated!)}
                  </p>
                  <p className="mt-1 text-muted-text">Simulated flat pricing</p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
                  <p className="text-muted-text">Simulated cost / post</p>
                  <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                    {formatInr(backtest.costPerPostInrSimulated!)}
                  </p>
                  <p className="mt-1 text-muted-text tabular-nums">
                    {backtest.modelSelection!.postsSelected} posts selected (
                    {formatInr(backtest.modelSelection!.unallocatedInrSimulated)} unallocated)
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-accent-border bg-selected p-3.5">
                  <p className="text-accent-hover font-medium">Realized views difference</p>
                  <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                    {formatSignedPercentDelta(backtest.realizedViewsDiffPct)}
                  </p>
                  <p className="mt-1 text-secondary-text">
                    CatBoost Top-K vs Recent Mean Top-K
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
                  <p className="text-muted-text">Simulated CPV difference (↓)</p>
                  <p className="mt-1 tabular-nums text-sm font-semibold text-foreground">
                    {formatSignedPercentDelta(backtest.simulatedCpvDiffPct)}
                  </p>
                  <p className="mt-1 text-muted-text tabular-nums">
                    {formatNullableCpvInr(backtest.modelSelection!.realizedCpvInrSimulated, 4)} vs{" "}
                    {formatNullableCpvInr(backtest.baselineSelection!.realizedCpvInrSimulated, 4)}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-[var(--radius-md)] border border-border">
                <table className="w-full border-collapse text-left text-xs">
                  <caption className="sr-only">
                    Proxy budget allocation backtest comparing CatBoost P50 Top-K and Recent Mean Top-K
                  </caption>
                  <thead>
                    <tr className="border-b border-border bg-subtle text-muted-text">
                      <th scope="col" className="px-3.5 py-2.5 font-medium">
                        Top-K strategy ({formatBenchmarkViews(backtest.testRowsEvaluated)} candidates)
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 text-right font-medium">
                        Posts selected
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 text-right font-medium">
                        Simulated spend
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 text-right font-medium">
                        Predicted views sum
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 text-right font-medium">
                        Realized trending views (↑)
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 text-right font-medium">
                        Simulated CPV (↓)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-surface">
                    <tr>
                      <td className="px-3.5 py-2.5 font-semibold text-foreground">
                        CatBoost P50 Top-K
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums text-foreground">
                        {backtest.modelSelection!.postsSelected}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums text-foreground">
                        {formatInr(backtest.modelSelection!.spendInrSimulated)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums text-secondary-text">
                        {formatBenchmarkViews(backtest.modelSelection!.predictedViewsSum, 2)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums font-semibold text-foreground">
                        {formatBenchmarkViews(backtest.modelSelection!.realizedViewsSum)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums font-semibold text-foreground">
                        {formatNullableCpvInr(backtest.modelSelection!.realizedCpvInrSimulated, 4)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2.5 font-medium text-secondary-text">
                        Recent Mean Baseline Top-K
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums text-secondary-text">
                        {backtest.baselineSelection!.postsSelected}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums text-secondary-text">
                        {formatInr(backtest.baselineSelection!.spendInrSimulated)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums text-secondary-text">
                        {formatBenchmarkViews(backtest.baselineSelection!.predictedViewsSum, 2)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums text-secondary-text">
                        {formatBenchmarkViews(backtest.baselineSelection!.realizedViewsSum)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums text-secondary-text">
                        {formatNullableCpvInr(backtest.baselineSelection!.realizedCpvInrSimulated, 4)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2.5 text-muted-text">
                        Follower-first baseline
                      </td>
                      <td colSpan={5} className="px-3.5 py-2.5 text-muted-text">
                        Unavailable (not evaluated) — {backtest.followerFirstNote}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
        </PanelContent>
      </Panel>

      {/* 6. Honest Limitations & Provenance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel id="eval-section-limits" padding="md" className="scroll-mt-32 sm:p-6" aria-labelledby="eval-limitations-heading">
          <PanelHeader>
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-review-accent" aria-hidden="true" />
              <PanelTitle as="h2" id="eval-limitations-heading">
                Methodology limitations &amp; interpretation
              </PanelTitle>
            </div>
            <PanelDescription>
              Reported directly from held-out model cards, validation audits, and runtime inspections.
            </PanelDescription>
          </PanelHeader>
          <PanelContent>
            <ul className="space-y-2.5 text-xs leading-relaxed text-secondary-text">
              {metrics.limitations.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-review-accent"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
              <li className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-review-accent"
                  aria-hidden="true"
                />
                <span>
                  Cold-start underperformance: on zero-history creators (n ={" "}
                  {metrics.test_cold_start.n_rows}), empirical coverage is{" "}
                  {formatNullableRate(coldMetrics.coverage, 2)} and CatBoost trails the{" "}
                  {formatBenchmarkViews(metrics.train_cold_start_median_fallback_views)}-view training-median
                  fallback.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-review-accent"
                  aria-hidden="true"
                />
                <span>
                  Catalog identity alignment pending: 0 / {creatorAlignment.backendCatalogCreators}{" "}
                  simulated catalog IDs match historical channel IDs, so active live CatBoost calls
                  default to cold-start inference.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-review-accent"
                  aria-hidden="true"
                />
                <span>
                  {llmBaseline.status === "ready"
                    ? `Partial LLM baseline scope: ${llmBaseline.model} completed ${llmBaseline.evaluatedRows} of ${llmBaseline.requestedRows} sampled test rows (${llmBaseline.failedRows} failed) without prediction intervals and is benchmarked only on its paired n = ${llmBaseline.evaluatedRows} subset.`
                    : `LLM-only forecasting baseline (${llmBaseline.status}): ${llmBaseline.reason}`}
                </span>
              </li>
            </ul>
          </PanelContent>
        </Panel>

        <Panel padding="md" className="sm:p-6" aria-labelledby="eval-provenance-heading">
          <PanelHeader>
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-accent" aria-hidden="true" />
              <PanelTitle as="h2" id="eval-provenance-heading">
                Evaluation provenance &amp; artifact audit
              </PanelTitle>
            </div>
            <PanelDescription>
              Authoritative aggregate sources synchronized from the repository (no raw data or local
              machine paths exposed).
            </PanelDescription>
          </PanelHeader>
          <PanelContent className="space-y-3 text-xs">
            <dl className="space-y-2 rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                <dt className="text-muted-text">Evaluation metrics source</dt>
                <dd className="break-all text-left font-mono text-foreground sm:text-right">{bundle.sourceLabels.evaluationMetrics}</dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                <dt className="text-muted-text">Model metadata source</dt>
                <dd className="break-all text-left font-mono text-foreground sm:text-right">{bundle.sourceLabels.modelMetadata}</dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                <dt className="text-muted-text">Split manifest source</dt>
                <dd className="break-all text-left font-mono text-foreground sm:text-right">{bundle.sourceLabels.splitManifest}</dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                <dt className="text-muted-text">Backtest source</dt>
                <dd className="break-all text-left font-mono text-foreground sm:text-right">
                  {backtest.status === "ready"
                    ? bundle.sourceLabels.backtestReport
                    : `${bundle.sourceLabels.backtestReport} (${backtest.status})`}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                <dt className="text-muted-text">LLM baseline source</dt>
                <dd className="break-all text-left font-mono text-foreground sm:text-right">
                  {llmBaseline.status === "ready"
                    ? bundle.sourceLabels.llmBaselineResults
                    : `${bundle.sourceLabels.llmBaselineResults} (${llmBaseline.status})`}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                <dt className="text-muted-text">Artifact trained timestamp</dt>
                <dd className="tabular-nums text-left font-mono text-foreground sm:text-right">
                  {formatIsoDateTime(metadata.trained_at)}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                <dt className="text-muted-text">Training libraries</dt>
                <dd className="break-words text-left font-mono text-foreground sm:text-right">
                  catboost {metadata.catboost_version} · numpy {metadata.numpy_version} · pandas{" "}
                  {metadata.pandas_version}
                </dd>
              </div>
              <div className="space-y-1 pt-1">
                <dt className="text-muted-text">Dataset SHA-256 fingerprint</dt>
                <dd className="break-all font-mono text-[11px] text-secondary-text">
                  {manifest.dataset_fingerprint}
                </dd>
              </div>
            </dl>

            {bundle.warnings.length > 0 ? (
              <div className="rounded-[var(--radius-md)] border border-border bg-surface p-3 text-[11px] text-muted-text">
                <p className="font-medium text-secondary-text">Metadata &amp; scope notes</p>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {bundle.warnings.map((warning, idx) => (
                    <li key={idx}>{warning}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </PanelContent>
        </Panel>
      </div>
    </div>
  );
}
