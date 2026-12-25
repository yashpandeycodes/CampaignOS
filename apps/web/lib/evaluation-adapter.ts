import backtestReportJson from "@/data/ml-evidence/backtest_report.json";
import evaluationMetricsJson from "@/data/ml-evidence/evaluation_metrics.json";
import modelMetadataJson from "@/data/ml-evidence/model_metadata.json";
import splitManifestJson from "@/data/ml-evidence/split_manifest.json";
import { formatWapeRate } from "@/lib/formatters";
import { validateEvaluationBundle } from "@/lib/validation/evaluation-validator";
import type { CampaignPlanResponse, HealthResponse } from "@/types/contracts";
import type {
  CreatorAlignmentStatus,
  EvaluationArtifactBundle,
  EvaluationSegmentMetrics,
  EvaluationValidationIssue,
  LlmBaselineStatus,
  RuntimeEvaluationContext,
  SplitName,
  ValidatedBacktestState,
  ValidatedEvaluationBundle,
} from "@/types/evaluation";

export const DEFAULT_EVALUATION_ARTIFACTS: EvaluationArtifactBundle = {
  evaluationMetrics: evaluationMetricsJson,
  backtestReport: backtestReportJson,
  modelMetadata: modelMetadataJson,
  splitManifest: splitManifestJson,
};

export interface BaselineMetricBarItem {
  id: "catboost" | "recent_median" | "recent_mean";
  label: string;
  role: "model" | "baseline";
  value: number | null;
  formattedValue: string;
  widthPct: number;
  isLowest: boolean;
}

export interface BaselineSegmentComparison {
  key: "overall" | "warm" | "cold";
  label: string;
  nRows: number;
  description: string;
  winnerBadge: string;
  winnerSummary: string;
  catboostOutperformsAllBaselines: boolean;
  maeBars: BaselineMetricBarItem[];
  rmseBars: BaselineMetricBarItem[];
  wapeBars: BaselineMetricBarItem[];
}

export interface CoverageBarRow {
  id: string;
  label: string;
  sublabel: string;
  nRows: number | null;
  coverageRate: number | null;
  gapFromNominalPp: number | null;
  medianWidthViews: number | null;
  tone: "model" | "model_uncalibrated" | "warm" | "cold";
}

export interface SplitRowItem {
  name: SplitName;
  label: string;
  rows: number;
  sharePct: number;
  predictionMin: string;
  predictionMax: string;
  targetObservedMax: string;
}

export interface BacktestComparisonViewModel {
  status: ValidatedBacktestState["status"];
  reason?: string;
  budgetInrSimulated?: number;
  costPerPostInrSimulated?: number;
  testRowsEvaluated?: number;
  disclaimer?: string;
  modelSelection?: {
    postsSelected: number;
    spendInrSimulated: number;
    unallocatedInrSimulated: number;
    predictedViewsSum: number;
    realizedViewsSum: number;
    realizedCpvInrSimulated: number | null;
  };
  baselineSelection?: {
    postsSelected: number;
    spendInrSimulated: number;
    unallocatedInrSimulated: number;
    predictedViewsSum: number;
    realizedViewsSum: number;
    realizedCpvInrSimulated: number | null;
  };
  realizedViewsDiffPct: number | null;
  simulatedCpvDiffPct: number | null;
  followerFirstBaselineAvailable: false;
  followerFirstNote: string;
}

export type ModelEvaluationViewModel =
  | {
      status: "invalid";
      issues: EvaluationValidationIssue[];
      runtimeContext: RuntimeEvaluationContext;
      creatorAlignment: CreatorAlignmentStatus;
      llmBaseline: LlmBaselineStatus;
    }
  | {
      status: "ready";
      bundle: ValidatedEvaluationBundle;
      runtimeContext: RuntimeEvaluationContext;
      creatorAlignment: CreatorAlignmentStatus;
      llmBaseline: LlmBaselineStatus;
      segments: BaselineSegmentComparison[];
      coverageRows: CoverageBarRow[];
      splits: SplitRowItem[];
      backtest: BacktestComparisonViewModel;
    };

const integerViewsFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

const twoDecimalViewsFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats benchmark views/MAE/RMSE/pinball cleanly without coercing null to zero.
 */
export function formatBenchmarkViews(
  value: number | null | undefined,
  decimals: 0 | 2 = 0,
  fallback = "Unavailable",
): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return decimals === 2
    ? twoDecimalViewsFormatter.format(value)
    : integerViewsFormatter.format(Math.round(value));
}

export function buildCreatorAlignmentStatus(): CreatorAlignmentStatus {
  return {
    status: "pending_alignment",
    cutoffDateUtc: "2018-04-22",
    backendCatalogCreators: 7,
    mlHistoryCreators: 1_969,
    exactMatchingIds: 0,
    unmatchedBackendIds: 7,
    unmatchedHistoryIds: 1_969,
    eligibleHistoricalPostsByCutoff: 4_695,
    eligiblePostsForBackendCreators: 0,
    warmStartBackendCreators: 0,
    coldStartBackendCreators: 7,
    identityMatchRatePct: 0,
    sourceDocument: "ml/modeling/reports/CREATOR_ALIGNMENT.md",
    explanation:
      "None of the 7 simulated backend catalog IDs (cr_001–cr_007) match the 1,969 channel-title IDs in historical USvideos records. Active demo creators lack verified historical post linkage and fall back to cold-start inference when real ML mode runs.",
    auditNote:
      "Document-sourced audit snapshot from CREATOR_ALIGNMENT.md (2018-04-22 cutoff); re-run audit_creator_alignment if creator catalogs or processed splits change.",
  };
}

export function buildLlmBaselineStatus(): LlmBaselineStatus {
  return {
    available: false,
    statusLabel: "LLM baseline evaluation unavailable",
    reason:
      "No held-out LLM-only view forecasting or creator selection benchmark has been run or committed in repository evaluation artifacts.",
    pendingHandoff:
      "Requires Member 1B & Member 4 to evaluate an LLM-only baseline on the identical 821-post held-out test split (2018-04-23 to 2018-06-14 UTC).",
    note:
      "Existing backend Gemini / MockLLM / GroundedLLM adapters only parse goals and explain optimizer allocations; explanation quality is not a substitute for an ML forecasting baseline.",
  };
}

export function buildRuntimeEvaluationContext(
  health: HealthResponse | null | undefined,
  activePlan: CampaignPlanResponse | null | undefined,
  trainedModel?: { name: string; version: string } | null,
): RuntimeEvaluationContext {
  const runtimeMlMode: "mock" | "live" | "unknown" = health?.ml_mode ?? "unknown";
  const activePlanMlIsMock = activePlan ? activePlan.metadata.ml_is_mock : null;
  const activeModelName = activePlan?.metadata.ml_model_name ?? null;
  const activeModelVersion = activePlan?.metadata.ml_model_version ?? null;
  const activePlanIsMlFallback = Boolean(
    activePlan?.metadata.ml_is_mock && activeModelName?.toLowerCase().includes("fallback"),
  );
  const activePlanIsLlmFallback = Boolean(
    activePlan?.metadata.llm_is_mock &&
      activePlan.metadata.llm_provider.toLowerCase().includes("fallback"),
  );

  const modelVersionMismatchWithRuntime = Boolean(
    trainedModel &&
      activePlan &&
      !activePlan.metadata.ml_is_mock &&
      (activePlan.metadata.ml_model_name !== trainedModel.name ||
        activePlan.metadata.ml_model_version !== trainedModel.version),
  );

  return {
    backendAvailable: Boolean(health && health.status === "ok"),
    runtimeMlMode,
    runtimeLlmMode: health?.llm_mode ?? activePlan?.metadata.llm_provider ?? "unknown",
    runtimeOptimizerMode: health?.optimizer_mode ?? activePlan?.allocation?.objective_used ?? null,
    runtimeCreatorDataSource:
      health?.creator_data_source ??
      (activePlan
        ? activePlan.metadata.data_contains_simulated_fields
          ? "simulated"
          : "real_dataset"
        : null),
    activePlanId: activePlan?.plan_id ?? null,
    activePlanStatus: activePlan?.status ?? null,
    activePlanMlIsMock,
    activePlanMlModelName: activeModelName,
    activePlanMlModelVersion: activeModelVersion,
    activePlanIsMlFallback,
    activePlanIsLlmFallback,
    modelVersionMismatchWithRuntime,
  };
}

function buildMetricBars(
  entries: Array<{
    id: BaselineMetricBarItem["id"];
    label: string;
    role: "model" | "baseline";
    value: number | null | undefined;
  }>,
  formatter: (val: number | null | undefined) => string,
): BaselineMetricBarItem[] {
  const validValues = entries
    .map((e) => e.value)
    .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v) && v >= 0);

  const maxVal = validValues.length > 0 ? Math.max(...validValues) : 0;
  const minVal = validValues.length > 0 ? Math.min(...validValues) : null;

  return entries.map((entry) => {
    const cleanVal =
      entry.value !== null && entry.value !== undefined && Number.isFinite(entry.value) && entry.value >= 0
        ? entry.value
        : null;
    const widthPct =
      cleanVal !== null && maxVal > 0 ? Math.round((cleanVal / maxVal) * 1000) / 10 : 0;
    const isLowest = cleanVal !== null && minVal !== null && cleanVal === minVal;

    return {
      id: entry.id,
      label: entry.label,
      role: entry.role,
      value: cleanVal,
      formattedValue: formatter(cleanVal),
      widthPct,
      isLowest,
    };
  });
}

function buildSegmentComparison(
  key: "overall" | "warm" | "cold",
  label: string,
  description: string,
  segment: EvaluationSegmentMetrics,
  fallbackViews: number,
): BaselineSegmentComparison {
  const medianLabel =
    key === "cold"
      ? `Train-median fallback (${formatBenchmarkViews(fallbackViews)} views)`
      : "Recent median baseline";

  const rowsInput = [
    {
      id: "catboost" as const,
      label: "CatBoost Quantile P50",
      role: "model" as const,
      valueKey: "catboost",
      metrics: segment.catboost_quantile,
    },
    ...(key !== "cold"
      ? [
          {
            id: "recent_median" as const,
            label: medianLabel,
            role: "baseline" as const,
            valueKey: "median",
            metrics: segment.baseline_recent_median,
          },
          {
            id: "recent_mean" as const,
            label: "Recent mean baseline",
            role: "baseline" as const,
            valueKey: "mean",
            metrics: segment.baseline_recent_mean,
          },
        ]
      : [
          {
            id: "recent_median" as const,
            label: medianLabel,
            role: "baseline" as const,
            valueKey: "median",
            metrics: segment.baseline_recent_median ?? segment.baseline_recent_mean,
          },
        ]),
  ];

  const maeBars = buildMetricBars(
    rowsInput.map((r) => ({ id: r.id, label: r.label, role: r.role, value: r.metrics?.mae })),
    (val) => formatBenchmarkViews(val, 2),
  );
  const rmseBars = buildMetricBars(
    rowsInput.map((r) => ({ id: r.id, label: r.label, role: r.role, value: r.metrics?.rmse })),
    (val) => formatBenchmarkViews(val, 2),
  );
  const wapeBars = buildMetricBars(
    rowsInput.map((r) => ({ id: r.id, label: r.label, role: r.role, value: r.metrics?.wape })),
    (val) => formatWapeRate(val, 2),
  );

  const catWinsMae = maeBars.find((b) => b.id === "catboost")?.isLowest === true;
  const catWinsRmse = rmseBars.find((b) => b.id === "catboost")?.isLowest === true;
  const catWinsWape = wapeBars.find((b) => b.id === "catboost")?.isLowest === true;
  const catboostWinsAll = catWinsMae && catWinsRmse && catWinsWape;
  const maeWinner = maeBars.find((b) => b.isLowest)?.label;
  const rmseWinner = rmseBars.find((b) => b.isLowest)?.label;
  const wapeWinner = wapeBars.find((b) => b.isLowest)?.label;

  let winnerBadge = "Mixed across MAE, RMSE & WAPE";
  let winnerSummary = "Mixed across metrics — inspect MAE, RMSE, and WAPE individually.";

  if (catboostWinsAll) {
    winnerBadge = "CatBoost lowest across MAE, RMSE & WAPE";
    winnerSummary =
      "CatBoost achieves the lowest measured error across all three evaluated metrics (MAE, RMSE, and WAPE) in this cohort.";
  } else if (!catWinsMae && !catWinsRmse && !catWinsWape && maeWinner) {
    winnerBadge = `${maeWinner} leads on this slice`;
    winnerSummary = `${maeWinner} outperforms CatBoost across MAE, RMSE, and WAPE on this evaluated slice.`;
  } else if (catWinsRmse && maeWinner && maeWinner !== "CatBoost Quantile P50") {
    winnerBadge = `CatBoost wins RMSE · ${maeWinner} edges ${!catWinsWape && wapeWinner === maeWinner ? "MAE/WAPE" : "MAE"}`;
    winnerSummary = `Mixed result: CatBoost achieves lowest RMSE (${rmseWinner}), while ${maeWinner} edges CatBoost on MAE${!catWinsWape && wapeWinner === maeWinner ? " and WAPE" : ""}.`;
  }

  return {
    key,
    label,
    nRows: segment.n_rows,
    description,
    winnerBadge,
    winnerSummary,
    catboostOutperformsAllBaselines: catboostWinsAll,
    maeBars,
    rmseBars,
    wapeBars,
  };
}

function buildBacktestViewModel(backtest: ValidatedBacktestState): BacktestComparisonViewModel {
  const followerFirstNote =
    "No follower-first baseline is available in the authoritative backtest artifact (USvideos.csv lacks historical as-of follower counts; follower counts in simulated catalogs are marked post-hoc).";

  if (backtest.status !== "ready") {
    return {
      status: backtest.status,
      reason: backtest.reason,
      realizedViewsDiffPct: null,
      simulatedCpvDiffPct: null,
      followerFirstBaselineAvailable: false,
      followerFirstNote,
    };
  }

  const r = backtest.report;
  const m = r.model_top_k_selection;
  const b = r.recent_mean_baseline_top_k_selection;

  const realizedViewsDiffPct =
    b.realized_views_sum > 0
      ? ((m.realized_views_sum - b.realized_views_sum) / b.realized_views_sum) * 100
      : null;

  const simulatedCpvDiffPct =
    m.realized_cpv_inr_simulated !== null &&
    b.realized_cpv_inr_simulated !== null &&
    b.realized_cpv_inr_simulated > 0
      ? ((m.realized_cpv_inr_simulated - b.realized_cpv_inr_simulated) /
          b.realized_cpv_inr_simulated) *
        100
      : null;

  return {
    status: "ready",
    budgetInrSimulated: r.budget_inr_simulated,
    costPerPostInrSimulated: r.cost_per_post_inr_simulated,
    testRowsEvaluated: r.test_rows_evaluated,
    disclaimer: r.disclaimer,
    modelSelection: {
      postsSelected: m.posts_selected,
      spendInrSimulated: m.spend_inr_simulated,
      unallocatedInrSimulated: m.unallocated_inr_simulated,
      predictedViewsSum: m.predicted_views_sum,
      realizedViewsSum: m.realized_views_sum,
      realizedCpvInrSimulated: m.realized_cpv_inr_simulated,
    },
    baselineSelection: {
      postsSelected: b.posts_selected,
      spendInrSimulated: b.spend_inr_simulated,
      unallocatedInrSimulated: b.unallocated_inr_simulated,
      predictedViewsSum: b.predicted_views_sum,
      realizedViewsSum: b.realized_views_sum,
      realizedCpvInrSimulated: b.realized_cpv_inr_simulated,
    },
    realizedViewsDiffPct,
    simulatedCpvDiffPct,
    followerFirstBaselineAvailable: false,
    followerFirstNote,
  };
}

export function buildModelEvaluationViewModel(
  artifactsInput: EvaluationArtifactBundle = DEFAULT_EVALUATION_ARTIFACTS,
  options?: {
    health?: HealthResponse | null;
    activePlan?: CampaignPlanResponse | null;
  },
): ModelEvaluationViewModel {
  const creatorAlignment = buildCreatorAlignmentStatus();
  const llmBaseline = buildLlmBaselineStatus();
  const validation = validateEvaluationBundle(artifactsInput);

  if (!validation.ok) {
    return {
      status: "invalid",
      issues: validation.issues,
      runtimeContext: buildRuntimeEvaluationContext(options?.health, options?.activePlan, null),
      creatorAlignment,
      llmBaseline,
    };
  }

  const metrics = validation.evaluationMetrics;
  const meta = validation.modelMetadata;
  const manifest = validation.splitManifest;
  const runtimeContext = buildRuntimeEvaluationContext(options?.health, options?.activePlan, {
    name: metrics.model_name,
    version: metrics.model_version,
  });

  const nominalPct = metrics.nominal_coverage * 100;
  const coverageGap = (cov: number | null | undefined) =>
    cov !== null && cov !== undefined && Number.isFinite(cov)
      ? cov * 100 - nominalPct
      : null;

  const coverageRows: CoverageBarRow[] = [
    {
      id: "overall_uncalibrated",
      label: "Uncalibrated overall",
      sublabel: "Raw CatBoost Q10–Q90 before conformal adjustment",
      nRows: metrics.test_overall_calibrated.n_rows,
      coverageRate: metrics.test_overall_uncalibrated.coverage,
      gapFromNominalPp: coverageGap(metrics.test_overall_uncalibrated.coverage),
      medianWidthViews: metrics.test_overall_uncalibrated.median_interval_width,
      tone: "model_uncalibrated",
    },
    {
      id: "overall_calibrated",
      label: "Calibrated overall",
      sublabel: "All held-out test posts with split-conformal adjustment",
      nRows: metrics.test_overall_calibrated.n_rows,
      coverageRate: metrics.test_overall_calibrated.catboost_quantile.coverage,
      gapFromNominalPp: coverageGap(metrics.test_overall_calibrated.catboost_quantile.coverage),
      medianWidthViews: metrics.test_overall_calibrated.catboost_quantile.median_interval_width,
      tone: "model",
    },
    {
      id: "warm_calibrated",
      label: "Warm history (≥ 1 prior post)",
      sublabel: "Creators with at least 1 strictly past trending snapshot",
      nRows: metrics.test_warm_history.n_rows,
      coverageRate: metrics.test_warm_history.catboost_quantile.coverage,
      gapFromNominalPp: coverageGap(metrics.test_warm_history.catboost_quantile.coverage),
      medianWidthViews: metrics.test_warm_history.catboost_quantile.median_interval_width,
      tone: "warm",
    },
    {
      id: "cold_calibrated",
      label: "Cold start (0 prior posts)",
      sublabel: "Zero-history creators evaluated without creator track record",
      nRows: metrics.test_cold_start.n_rows,
      coverageRate: metrics.test_cold_start.catboost_quantile.coverage,
      gapFromNominalPp: coverageGap(metrics.test_cold_start.catboost_quantile.coverage),
      medianWidthViews: metrics.test_cold_start.catboost_quantile.median_interval_width,
      tone: "cold",
    },
  ];

  const segments: BaselineSegmentComparison[] = [
    buildSegmentComparison(
      "overall",
      `Overall (n = ${metrics.test_overall_calibrated.n_rows})`,
      "Complete chronological held-out test split (2018-04-23 to 2018-06-14 UTC).",
      metrics.test_overall_calibrated,
      metrics.train_cold_start_median_fallback_views,
    ),
    buildSegmentComparison(
      "warm",
      `Warm history (n = ${metrics.test_warm_history.n_rows})`,
      "Posts from creators with one or more strictly prior observed snapshots before publish_time.",
      metrics.test_warm_history,
      metrics.train_cold_start_median_fallback_views,
    ),
    buildSegmentComparison(
      "cold",
      `Cold start (n = ${metrics.test_cold_start.n_rows})`,
      "Posts from zero-history creators (history_count = 0) compared against the training-set median fallback.",
      metrics.test_cold_start,
      metrics.train_cold_start_median_fallback_views,
    ),
  ];

  const splitMeta: Array<{ key: SplitName; label: string }> = [
    { key: "train", label: "Train" },
    { key: "validation", label: "Validation" },
    { key: "calibration", label: "Calibration" },
    { key: "test", label: "Test (held-out)" },
  ];

  const splits: SplitRowItem[] = splitMeta.map(({ key, label }) => {
    const rows = manifest.split_counts[key];
    const range = meta.split_date_ranges[key];
    return {
      name: key,
      label,
      rows,
      sharePct: validation.totalPosts > 0 ? (rows / validation.totalPosts) * 100 : 0,
      predictionMin: range.prediction_at_min,
      predictionMax: range.prediction_at_max,
      targetObservedMax: range.target_observed_at_max,
    };
  });

  return {
    status: "ready",
    bundle: validation,
    runtimeContext,
    creatorAlignment,
    llmBaseline,
    segments,
    coverageRows,
    splits,
    backtest: buildBacktestViewModel(validation.backtest),
  };
}
