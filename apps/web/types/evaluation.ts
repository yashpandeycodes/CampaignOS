export interface EvaluationRegressionMetrics {
  mae: number | null;
  rmse: number | null;
  wape: number | null;
}

export interface EvaluationQuantileMetrics extends EvaluationRegressionMetrics {
  coverage: number | null;
  median_interval_width: number | null;
  pinball_q10?: number | null;
  pinball_q50?: number | null;
  pinball_q90?: number | null;
}

export interface EvaluationSegmentMetrics {
  n_rows: number;
  catboost_quantile: EvaluationQuantileMetrics;
  baseline_recent_mean?: EvaluationRegressionMetrics | null;
  baseline_recent_median?: EvaluationRegressionMetrics | null;
}

export interface EvaluationMetricsArtifact {
  model_name: string;
  model_version: string;
  synthetic: boolean;
  dataset_fingerprint: string;
  source: string;
  target_definition: string;
  nominal_coverage: number;
  calibration_method: string;
  calibration_q_hat_log1p: number;
  test_overall_calibrated: EvaluationSegmentMetrics;
  test_overall_uncalibrated: {
    coverage: number | null;
    median_interval_width: number | null;
  };
  test_cold_start: EvaluationSegmentMetrics;
  test_warm_history: EvaluationSegmentMetrics;
  train_cold_start_median_fallback_views: number;
  limitations: string[];
}

export interface BacktestStrategySummary {
  posts_selected: number;
  spend_inr_simulated: number;
  unallocated_inr_simulated: number;
  predicted_views_sum: number;
  realized_views_sum: number;
  realized_cpv_inr_simulated: number | null;
}

export interface BacktestReportArtifact {
  budget_inr_simulated: number;
  cost_per_post_inr_simulated: number;
  is_simulated_pricing: boolean;
  dataset_fingerprint: string;
  test_rows_evaluated: number;
  model_metrics: {
    mae: number | null;
    rmse: number | null;
    wape: number | null;
    coverage: number | null;
    median_interval_width: number | null;
  };
  model_top_k_selection: BacktestStrategySummary;
  recent_mean_baseline_top_k_selection: BacktestStrategySummary;
  disclaimer: string;
}

export interface SplitDateRangeRecord {
  rows: number;
  prediction_at_min: string;
  prediction_at_max: string;
  target_observed_at_min: string;
  target_observed_at_max: string;
}

export type SplitName = "train" | "validation" | "calibration" | "test";

export interface SplitManifestArtifact {
  synthetic: boolean;
  schema_version: string;
  source: string;
  target_definition: string;
  dataset_fingerprint: string;
  reviewed: boolean;
  split_counts: Record<SplitName, number>;
}

export interface ModelMetadataArtifact {
  model_name: string;
  model_version: string;
  synthetic: boolean;
  trained_at: string;
  random_seed: number;
  catboost_version: string;
  numpy_version: string;
  pandas_version: string;
  features: string[];
  categorical_features: string[];
  target_column: string;
  target_transform: string;
  nominal_coverage: number;
  calibration_q_hat_log1p: number;
  train_cold_start_median_fallback_views: number;
  trees: {
    q10: number;
    q50: number;
    q90: number;
  };
  source_manifest: SplitManifestArtifact;
  split_date_ranges: Record<SplitName, SplitDateRangeRecord>;
  confidence_rule: {
    high: string;
    medium: string;
    low: string;
    note: string;
  };
}

export interface LlmBaselineRegressionMetrics extends EvaluationRegressionMetrics {
  n_rows: number;
}

export interface LlmBaselineResultsArtifact {
  model: string;
  dataset_fingerprint: string;
  split: "test";
  total_test_rows: number;
  requested_rows: number;
  evaluated_rows: number;
  failed_rows: number;
  sampling: string;
  features_provided: string[];
  creator_names_sent: boolean;
  llm_baseline_metrics: LlmBaselineRegressionMetrics;
  same_subset_recent_mean_baseline: LlmBaselineRegressionMetrics;
  same_subset_recent_median_baseline: LlmBaselineRegressionMetrics;
  disclaimer: string;
}

export interface EvaluationArtifactBundle {
  evaluationMetrics: unknown;
  backtestReport?: unknown;
  modelMetadata: unknown;
  splitManifest: unknown;
  llmBaselineResults?: unknown;
}

export type EvaluationValidationCode =
  | "MISSING_ARTIFACT"
  | "SCHEMA_ERROR"
  | "FINGERPRINT_MISMATCH"
  | "MODEL_VERSION_MISMATCH"
  | "COHORT_MISMATCH"
  | "TEMPORAL_LEAKAGE"
  | "INVARIANT_ERROR"
  | "PRIVACY_OR_PATH_LEAK";

export interface EvaluationValidationIssue {
  code: EvaluationValidationCode;
  message: string;
  artifact?: string;
}

export type ValidatedBacktestState =
  | { status: "ready"; report: BacktestReportArtifact; sourceLabel: string }
  | { status: "missing"; reason: string }
  | { status: "invalid"; reason: string; issues: EvaluationValidationIssue[] };

export type ValidatedLlmBaselineState =
  | { status: "ready"; report: LlmBaselineResultsArtifact; sourceLabel: string }
  | { status: "missing"; reason: string }
  | { status: "invalid"; reason: string; issues: EvaluationValidationIssue[] };

export interface ValidatedEvaluationBundle {
  ok: true;
  evaluationMetrics: EvaluationMetricsArtifact;
  modelMetadata: ModelMetadataArtifact;
  splitManifest: SplitManifestArtifact;
  backtest: ValidatedBacktestState;
  llmBaseline: ValidatedLlmBaselineState;
  derivedModelDataCutoffUtc: string;
  totalPosts: number;
  warnings: string[];
  sourceLabels: {
    evaluationMetrics: string;
    modelMetadata: string;
    splitManifest: string;
    backtestReport: string;
    llmBaselineResults: string;
  };
}

export interface InvalidEvaluationBundle {
  ok: false;
  issues: EvaluationValidationIssue[];
}

export type EvaluationValidationResult = ValidatedEvaluationBundle | InvalidEvaluationBundle;

export interface CreatorAlignmentStatus {
  status: "pending_alignment";
  cutoffDateUtc: string;
  backendCatalogCreators: number;
  mlHistoryCreators: number;
  exactMatchingIds: number;
  unmatchedBackendIds: number;
  unmatchedHistoryIds: number;
  eligibleHistoricalPostsByCutoff: number;
  eligiblePostsForBackendCreators: number;
  warmStartBackendCreators: number;
  coldStartBackendCreators: number;
  identityMatchRatePct: number;
  sourceDocument: string;
  explanation: string;
  auditNote: string;
}

export type LlmBaselineStatus =
  | {
      status: "ready";
      available: true;
      statusLabel: string;
      sourceLabel: string;
      model: string;
      datasetFingerprint: string;
      split: "test";
      totalTestRows: number;
      requestedRows: number;
      evaluatedRows: number;
      failedRows: number;
      completionRatePct: number;
      sampleShareOfTestPct: number;
      sampling: string;
      featuresProvided: string[];
      creatorNamesSent: boolean;
      disclaimer: string;
      rawLlmMetrics: LlmBaselineRegressionMetrics;
      rawRecentMeanMetrics: LlmBaselineRegressionMetrics;
      rawRecentMedianMetrics: LlmBaselineRegressionMetrics;
      maeBars: Array<{
        id: "llm" | "recent_median" | "recent_mean";
        label: string;
        role: "model" | "baseline";
        value: number | null;
        formattedValue: string;
        widthPct: number;
        isLowest: boolean;
      }>;
      rmseBars: Array<{
        id: "llm" | "recent_median" | "recent_mean";
        label: string;
        role: "model" | "baseline";
        value: number | null;
        formattedValue: string;
        widthPct: number;
        isLowest: boolean;
      }>;
      wapeBars: Array<{
        id: "llm" | "recent_median" | "recent_mean";
        label: string;
        role: "model" | "baseline";
        value: number | null;
        formattedValue: string;
        widthPct: number;
        isLowest: boolean;
      }>;
      comparisonSummary: string;
      comparisonBadge: string;
      llmLowestAcrossAll: boolean;
      runtimeBoundaryNote: string;
    }
  | {
      status: "missing";
      available: false;
      statusLabel: "LLM baseline evaluation unavailable";
      reason: string;
      note: string;
    }
  | {
      status: "invalid";
      available: false;
      statusLabel: "LLM baseline evaluation invalid";
      reason: string;
      issues: EvaluationValidationIssue[];
      note: string;
    };

export interface RuntimeEvaluationContext {
  backendAvailable: boolean;
  runtimeMlMode: "mock" | "live" | "unknown";
  runtimeLlmMode: "mock" | "grounded" | "gemini" | string;
  runtimeOptimizerMode: string | null;
  runtimeCreatorDataSource: "simulated" | "real_dataset" | string | null;
  activePlanId: string | null;
  activePlanStatus: "draft" | "approved" | "needs_clarification" | null;
  activePlanMlIsMock: boolean | null;
  activePlanMlModelName: string | null;
  activePlanMlModelVersion: string | null;
  activePlanIsMlFallback: boolean;
  activePlanIsLlmFallback: boolean;
  modelVersionMismatchWithRuntime: boolean;
}
