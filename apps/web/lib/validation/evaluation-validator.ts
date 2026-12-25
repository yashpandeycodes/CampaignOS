import Ajv2020, { type ValidateFunction } from "ajv/dist/2020";
import addFormats from "ajv-formats";
import type {
  BacktestReportArtifact,
  EvaluationArtifactBundle,
  EvaluationMetricsArtifact,
  EvaluationRegressionMetrics,
  EvaluationSegmentMetrics,
  EvaluationValidationIssue,
  EvaluationValidationResult,
  LlmBaselineResultsArtifact,
  ModelMetadataArtifact,
  SplitManifestArtifact,
  SplitName,
  ValidatedBacktestState,
  ValidatedLlmBaselineState,
} from "@/types/evaluation";

const SPLIT_ORDER: readonly SplitName[] = ["train", "validation", "calibration", "test"];
const LOCAL_PATH_LEAK_RE = /(?:^|[\s"'`])[A-Za-z]:\\|\/Users\/|\/home\//;

const NULLABLE_NON_NEG_NUMBER = {
  type: ["number", "null"],
  minimum: 0,
} as const;

const NULLABLE_UNIT_RATE = {
  type: ["number", "null"],
  minimum: 0,
  maximum: 1,
} as const;

const REGRESSION_METRICS_SCHEMA = {
  type: "object",
  additionalProperties: true,
  required: ["mae", "rmse", "wape"],
  properties: {
    mae: NULLABLE_NON_NEG_NUMBER,
    rmse: NULLABLE_NON_NEG_NUMBER,
    wape: NULLABLE_NON_NEG_NUMBER,
  },
} as const;

const QUANTILE_METRICS_SCHEMA = {
  type: "object",
  additionalProperties: true,
  required: ["mae", "rmse", "wape", "coverage", "median_interval_width"],
  properties: {
    mae: NULLABLE_NON_NEG_NUMBER,
    rmse: NULLABLE_NON_NEG_NUMBER,
    wape: NULLABLE_NON_NEG_NUMBER,
    coverage: NULLABLE_UNIT_RATE,
    median_interval_width: NULLABLE_NON_NEG_NUMBER,
    pinball_q10: NULLABLE_NON_NEG_NUMBER,
    pinball_q50: NULLABLE_NON_NEG_NUMBER,
    pinball_q90: NULLABLE_NON_NEG_NUMBER,
  },
} as const;

const SEGMENT_METRICS_SCHEMA = {
  type: "object",
  additionalProperties: true,
  required: ["n_rows", "catboost_quantile"],
  properties: {
    n_rows: { type: "integer", minimum: 0 },
    catboost_quantile: QUANTILE_METRICS_SCHEMA,
    baseline_recent_mean: { anyOf: [REGRESSION_METRICS_SCHEMA, { type: "null" }] },
    baseline_recent_median: { anyOf: [REGRESSION_METRICS_SCHEMA, { type: "null" }] },
  },
} as const;

const EVALUATION_METRICS_SCHEMA = {
  $id: "https://campaignos.local/schemas/evaluation_metrics.json",
  type: "object",
  additionalProperties: true,
  required: [
    "model_name",
    "model_version",
    "synthetic",
    "dataset_fingerprint",
    "source",
    "target_definition",
    "nominal_coverage",
    "calibration_method",
    "calibration_q_hat_log1p",
    "test_overall_calibrated",
    "test_overall_uncalibrated",
    "test_cold_start",
    "test_warm_history",
    "train_cold_start_median_fallback_views",
    "limitations",
  ],
  properties: {
    model_name: { type: "string", minLength: 1 },
    model_version: { type: "string", minLength: 1 },
    synthetic: { type: "boolean" },
    dataset_fingerprint: { type: "string", minLength: 16 },
    source: { type: "string", minLength: 1 },
    target_definition: { type: "string", minLength: 1 },
    nominal_coverage: { type: "number", minimum: 0, maximum: 1 },
    calibration_method: { type: "string", minLength: 1 },
    calibration_q_hat_log1p: { type: "number", minimum: 0 },
    test_overall_calibrated: SEGMENT_METRICS_SCHEMA,
    test_overall_uncalibrated: {
      type: "object",
      additionalProperties: true,
      required: ["coverage", "median_interval_width"],
      properties: {
        coverage: NULLABLE_UNIT_RATE,
        median_interval_width: NULLABLE_NON_NEG_NUMBER,
      },
    },
    test_cold_start: SEGMENT_METRICS_SCHEMA,
    test_warm_history: SEGMENT_METRICS_SCHEMA,
    train_cold_start_median_fallback_views: { type: "number", minimum: 0 },
    limitations: {
      type: "array",
      items: { type: "string", minLength: 1 },
    },
  },
} as const;

const SPLIT_MANIFEST_SCHEMA = {
  $id: "https://campaignos.local/schemas/split_manifest.json",
  type: "object",
  additionalProperties: true,
  required: [
    "synthetic",
    "schema_version",
    "source",
    "target_definition",
    "dataset_fingerprint",
    "reviewed",
    "split_counts",
  ],
  properties: {
    synthetic: { type: "boolean" },
    schema_version: { type: "string", minLength: 1 },
    source: { type: "string", minLength: 1 },
    target_definition: { type: "string", minLength: 1 },
    dataset_fingerprint: { type: "string", minLength: 16 },
    reviewed: { type: "boolean" },
    split_counts: {
      type: "object",
      additionalProperties: false,
      required: ["train", "validation", "calibration", "test"],
      properties: {
        train: { type: "integer", minimum: 0 },
        validation: { type: "integer", minimum: 0 },
        calibration: { type: "integer", minimum: 0 },
        test: { type: "integer", minimum: 0 },
      },
    },
  },
} as const;

const SPLIT_RANGE_RECORD_SCHEMA = {
  type: "object",
  additionalProperties: true,
  required: [
    "rows",
    "prediction_at_min",
    "prediction_at_max",
    "target_observed_at_min",
    "target_observed_at_max",
  ],
  properties: {
    rows: { type: "integer", minimum: 0 },
    prediction_at_min: { type: "string", format: "date-time" },
    prediction_at_max: { type: "string", format: "date-time" },
    target_observed_at_min: { type: "string", format: "date-time" },
    target_observed_at_max: { type: "string", format: "date-time" },
  },
} as const;

const MODEL_METADATA_SCHEMA = {
  $id: "https://campaignos.local/schemas/model_metadata.json",
  type: "object",
  additionalProperties: true,
  required: [
    "model_name",
    "model_version",
    "synthetic",
    "trained_at",
    "random_seed",
    "catboost_version",
    "features",
    "categorical_features",
    "target_column",
    "target_transform",
    "nominal_coverage",
    "calibration_q_hat_log1p",
    "train_cold_start_median_fallback_views",
    "trees",
    "source_manifest",
    "split_date_ranges",
    "confidence_rule",
  ],
  properties: {
    model_name: { type: "string", minLength: 1 },
    model_version: { type: "string", minLength: 1 },
    synthetic: { type: "boolean" },
    trained_at: { type: "string", format: "date-time" },
    random_seed: { type: "integer" },
    catboost_version: { type: "string", minLength: 1 },
    features: { type: "array", items: { type: "string", minLength: 1 }, minItems: 1 },
    categorical_features: { type: "array", items: { type: "string", minLength: 1 } },
    target_column: { type: "string", minLength: 1 },
    target_transform: { type: "string", minLength: 1 },
    nominal_coverage: { type: "number", minimum: 0, maximum: 1 },
    calibration_q_hat_log1p: { type: "number", minimum: 0 },
    train_cold_start_median_fallback_views: { type: "number", minimum: 0 },
    trees: {
      type: "object",
      required: ["q10", "q50", "q90"],
      properties: {
        q10: { type: "integer", minimum: 1 },
        q50: { type: "integer", minimum: 1 },
        q90: { type: "integer", minimum: 1 },
      },
    },
    source_manifest: SPLIT_MANIFEST_SCHEMA,
    split_date_ranges: {
      type: "object",
      required: ["train", "validation", "calibration", "test"],
      properties: {
        train: SPLIT_RANGE_RECORD_SCHEMA,
        validation: SPLIT_RANGE_RECORD_SCHEMA,
        calibration: SPLIT_RANGE_RECORD_SCHEMA,
        test: SPLIT_RANGE_RECORD_SCHEMA,
      },
    },
    confidence_rule: {
      type: "object",
      required: ["high", "medium", "low", "note"],
      properties: {
        high: { type: "string", minLength: 1 },
        medium: { type: "string", minLength: 1 },
        low: { type: "string", minLength: 1 },
        note: { type: "string", minLength: 1 },
      },
    },
  },
} as const;

const BACKTEST_STRATEGY_SCHEMA = {
  type: "object",
  additionalProperties: true,
  required: [
    "posts_selected",
    "spend_inr_simulated",
    "unallocated_inr_simulated",
    "predicted_views_sum",
    "realized_views_sum",
    "realized_cpv_inr_simulated",
  ],
  properties: {
    posts_selected: { type: "integer", minimum: 0 },
    spend_inr_simulated: { type: "integer", minimum: 0 },
    unallocated_inr_simulated: { type: "integer", minimum: 0 },
    predicted_views_sum: { type: "number", minimum: 0 },
    realized_views_sum: { type: "number", minimum: 0 },
    realized_cpv_inr_simulated: NULLABLE_NON_NEG_NUMBER,
  },
} as const;

const BACKTEST_REPORT_SCHEMA = {
  $id: "https://campaignos.local/schemas/backtest_report.json",
  type: "object",
  additionalProperties: true,
  required: [
    "budget_inr_simulated",
    "cost_per_post_inr_simulated",
    "is_simulated_pricing",
    "dataset_fingerprint",
    "test_rows_evaluated",
    "model_metrics",
    "model_top_k_selection",
    "recent_mean_baseline_top_k_selection",
    "disclaimer",
  ],
  properties: {
    budget_inr_simulated: { type: "integer", minimum: 1 },
    cost_per_post_inr_simulated: { type: "integer", minimum: 1 },
    is_simulated_pricing: { type: "boolean" },
    dataset_fingerprint: { type: "string", minLength: 16 },
    test_rows_evaluated: { type: "integer", minimum: 0 },
    model_metrics: {
      type: "object",
      additionalProperties: true,
      required: ["mae", "rmse", "wape", "coverage", "median_interval_width"],
      properties: {
        mae: NULLABLE_NON_NEG_NUMBER,
        rmse: NULLABLE_NON_NEG_NUMBER,
        wape: NULLABLE_NON_NEG_NUMBER,
        coverage: NULLABLE_UNIT_RATE,
        median_interval_width: NULLABLE_NON_NEG_NUMBER,
      },
    },
    model_top_k_selection: BACKTEST_STRATEGY_SCHEMA,
    recent_mean_baseline_top_k_selection: BACKTEST_STRATEGY_SCHEMA,
    disclaimer: { type: "string", minLength: 1 },
  },
} as const;

const LLM_SUBSET_METRICS_SCHEMA = {
  type: "object",
  additionalProperties: true,
  required: ["n_rows", "mae", "rmse", "wape"],
  properties: {
    n_rows: { type: "integer", minimum: 1 },
    mae: NULLABLE_NON_NEG_NUMBER,
    rmse: NULLABLE_NON_NEG_NUMBER,
    wape: NULLABLE_NON_NEG_NUMBER,
  },
} as const;

const LLM_BASELINE_SCHEMA = {
  $id: "https://campaignos.local/schemas/llm_baseline_results.json",
  type: "object",
  additionalProperties: true,
  required: [
    "model",
    "dataset_fingerprint",
    "split",
    "total_test_rows",
    "requested_rows",
    "evaluated_rows",
    "failed_rows",
    "sampling",
    "features_provided",
    "creator_names_sent",
    "llm_baseline_metrics",
    "same_subset_recent_mean_baseline",
    "same_subset_recent_median_baseline",
    "disclaimer",
  ],
  properties: {
    model: { type: "string", minLength: 1 },
    dataset_fingerprint: { type: "string", minLength: 16 },
    split: { type: "string", minLength: 1 },
    total_test_rows: { type: "integer", minimum: 1 },
    requested_rows: { type: "integer", minimum: 1 },
    evaluated_rows: { type: "integer", minimum: 0 },
    failed_rows: { type: "integer", minimum: 0 },
    sampling: { type: "string", minLength: 1 },
    features_provided: {
      type: "array",
      minItems: 1,
      uniqueItems: true,
      items: { type: "string", minLength: 1 },
    },
    creator_names_sent: { type: "boolean" },
    llm_baseline_metrics: LLM_SUBSET_METRICS_SCHEMA,
    same_subset_recent_mean_baseline: LLM_SUBSET_METRICS_SCHEMA,
    same_subset_recent_median_baseline: LLM_SUBSET_METRICS_SCHEMA,
    disclaimer: { type: "string", minLength: 1 },
  },
} as const;

function createEvaluationAjv(): Ajv2020 {
  const ajv = new Ajv2020({
    allErrors: true,
    allowUnionTypes: true,
    strict: false,
  });
  addFormats(ajv);
  return ajv;
}

const evalAjv = createEvaluationAjv();
const validateMetricsSchema = evalAjv.compile(EVALUATION_METRICS_SCHEMA);
const validateManifestSchema = evalAjv.compile(SPLIT_MANIFEST_SCHEMA);
const validateMetadataSchema = evalAjv.compile(MODEL_METADATA_SCHEMA);
const validateBacktestSchema = evalAjv.compile(BACKTEST_REPORT_SCHEMA);
const validateLlmBaselineSchema = evalAjv.compile(LLM_BASELINE_SCHEMA);

function formatAjvIssues(
  validator: ValidateFunction,
  artifact: string,
): EvaluationValidationIssue[] {
  return (validator.errors ?? []).map((err) => ({
    code: "SCHEMA_ERROR",
    artifact,
    message: `${artifact}${err.instancePath || "/"}: ${err.message ?? "schema validation error"}`,
  }));
}

function scanForLocalPaths(value: unknown, artifact: string, issues: EvaluationValidationIssue[]): void {
  if (typeof value === "string") {
    if (LOCAL_PATH_LEAK_RE.test(value)) {
      issues.push({
        code: "PRIVACY_OR_PATH_LEAK",
        artifact,
        message: `${artifact} contains a local filesystem path string that must not be exposed.`,
      });
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      scanForLocalPaths(item, artifact, issues);
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const entry of Object.values(value)) {
      scanForLocalPaths(entry, artifact, issues);
    }
  }
}

function assertFiniteRegressionMetrics(
  metrics: EvaluationRegressionMetrics | null | undefined,
  label: string,
  issues: EvaluationValidationIssue[],
  artifact = "evaluation_metrics.json",
): void {
  if (!metrics) return;
  for (const key of ["mae", "rmse", "wape"] as const) {
    const val = metrics[key];
    if (val !== null && (!Number.isFinite(val) || val < 0)) {
      issues.push({
        code: "INVARIANT_ERROR",
        artifact,
        message: `${label}.${key} must be a non-negative finite number or null.`,
      });
    }
  }
}

function assertFiniteSegment(
  segment: EvaluationSegmentMetrics,
  label: string,
  issues: EvaluationValidationIssue[],
): void {
  assertFiniteRegressionMetrics(segment.catboost_quantile, `${label}.catboost_quantile`, issues);
  assertFiniteRegressionMetrics(segment.baseline_recent_mean, `${label}.baseline_recent_mean`, issues);
  assertFiniteRegressionMetrics(segment.baseline_recent_median, `${label}.baseline_recent_median`, issues);
  const { coverage, median_interval_width } = segment.catboost_quantile;
  if (coverage !== null && (!Number.isFinite(coverage) || coverage < 0 || coverage > 1)) {
    issues.push({
      code: "INVARIANT_ERROR",
      artifact: "evaluation_metrics.json",
      message: `${label}.catboost_quantile.coverage must be within [0, 1].`,
    });
  }
  if (
    median_interval_width !== null &&
    (!Number.isFinite(median_interval_width) || median_interval_width < 0)
  ) {
    issues.push({
      code: "INVARIANT_ERROR",
      artifact: "evaluation_metrics.json",
      message: `${label}.catboost_quantile.median_interval_width must be >= 0.`,
    });
  }
}

function validateBacktestSection(
  rawBacktest: unknown,
  metrics: EvaluationMetricsArtifact,
): ValidatedBacktestState {
  if (rawBacktest === null || rawBacktest === undefined) {
    return {
      status: "missing",
      reason: "Proxy backtest report artifact is not present in this evaluation bundle.",
    };
  }

  const issues: EvaluationValidationIssue[] = [];
  scanForLocalPaths(rawBacktest, "backtest_report.json", issues);
  if (!validateBacktestSchema(rawBacktest)) {
    issues.push(...formatAjvIssues(validateBacktestSchema, "backtest_report.json"));
    return {
      status: "invalid",
      reason: "Proxy backtest report failed schema validation.",
      issues,
    };
  }

  const report = rawBacktest as BacktestReportArtifact;
  if (report.dataset_fingerprint !== metrics.dataset_fingerprint) {
    issues.push({
      code: "FINGERPRINT_MISMATCH",
      artifact: "backtest_report.json",
      message: "Backtest dataset fingerprint does not match held-out evaluation metrics.",
    });
  }
  if (report.test_rows_evaluated !== metrics.test_overall_calibrated.n_rows) {
    issues.push({
      code: "COHORT_MISMATCH",
      artifact: "backtest_report.json",
      message: `Backtest evaluated ${report.test_rows_evaluated} rows, which differs from the ${metrics.test_overall_calibrated.n_rows}-row test cohort.`,
    });
  }
  if (
    report.model_top_k_selection.spend_inr_simulated +
      report.model_top_k_selection.unallocated_inr_simulated !==
    report.budget_inr_simulated
  ) {
    issues.push({
      code: "INVARIANT_ERROR",
      artifact: "backtest_report.json",
      message: "Model Top-K backtest spend and unallocated budget do not sum to total simulated budget.",
    });
  }
  if (
    report.recent_mean_baseline_top_k_selection.spend_inr_simulated +
      report.recent_mean_baseline_top_k_selection.unallocated_inr_simulated !==
    report.budget_inr_simulated
  ) {
    issues.push({
      code: "INVARIANT_ERROR",
      artifact: "backtest_report.json",
      message: "Baseline Top-K backtest spend and unallocated budget do not sum to total simulated budget.",
    });
  }
  if (!report.is_simulated_pricing) {
    issues.push({
      code: "INVARIANT_ERROR",
      artifact: "backtest_report.json",
      message: "Backtest artifact must preserve simulated pricing disclosure (is_simulated_pricing=true).",
    });
  }

  if (issues.length > 0) {
    return {
      status: "invalid",
      reason: issues.map((item) => item.message).join(" "),
      issues,
    };
  }

  return {
    status: "ready",
    report,
    sourceLabel: "artifacts/ml/backtest_report.json",
  };
}

function validateLlmBaselineSection(
  rawLlmBaseline: unknown,
  metrics: EvaluationMetricsArtifact,
  metadata: ModelMetadataArtifact,
): ValidatedLlmBaselineState {
  if (rawLlmBaseline === null || rawLlmBaseline === undefined) {
    return {
      status: "missing",
      reason: "LLM-only baseline results artifact is not present in this evaluation bundle.",
    };
  }

  const issues: EvaluationValidationIssue[] = [];
  scanForLocalPaths(rawLlmBaseline, "llm_baseline_results.json", issues);
  if (!validateLlmBaselineSchema(rawLlmBaseline)) {
    issues.push(...formatAjvIssues(validateLlmBaselineSchema, "llm_baseline_results.json"));
    return {
      status: "invalid",
      reason: "LLM baseline results failed schema validation.",
      issues,
    };
  }

  const report = rawLlmBaseline as LlmBaselineResultsArtifact;

  if (report.dataset_fingerprint !== metrics.dataset_fingerprint) {
    issues.push({
      code: "FINGERPRINT_MISMATCH",
      artifact: "llm_baseline_results.json",
      message: "LLM baseline dataset fingerprint does not match held-out evaluation metrics.",
    });
  }

  if (report.split !== "test") {
    issues.push({
      code: "COHORT_MISMATCH",
      artifact: "llm_baseline_results.json",
      message: `LLM baseline split '${String(report.split)}' must equal 'test'.`,
    });
  }

  if (report.total_test_rows !== metrics.test_overall_calibrated.n_rows) {
    issues.push({
      code: "COHORT_MISMATCH",
      artifact: "llm_baseline_results.json",
      message: `LLM baseline total_test_rows (${report.total_test_rows}) does not match held-out test split size (${metrics.test_overall_calibrated.n_rows}).`,
    });
  }

  if (report.requested_rows > report.total_test_rows) {
    issues.push({
      code: "COHORT_MISMATCH",
      artifact: "llm_baseline_results.json",
      message: `Requested LLM sample (${report.requested_rows}) exceeds total test rows (${report.total_test_rows}).`,
    });
  }

  if (report.evaluated_rows <= 0) {
    issues.push({
      code: "INVARIANT_ERROR",
      artifact: "llm_baseline_results.json",
      message: "LLM baseline must record at least one successfully evaluated row.",
    });
  }

  if (report.evaluated_rows + report.failed_rows !== report.requested_rows) {
    issues.push({
      code: "INVARIANT_ERROR",
      artifact: "llm_baseline_results.json",
      message: `LLM evaluated (${report.evaluated_rows}) and failed (${report.failed_rows}) rows do not sum to requested_rows (${report.requested_rows}).`,
    });
  }

  for (const [label, sub] of [
    ["llm_baseline_metrics", report.llm_baseline_metrics],
    ["same_subset_recent_mean_baseline", report.same_subset_recent_mean_baseline],
    ["same_subset_recent_median_baseline", report.same_subset_recent_median_baseline],
  ] as const) {
    if (sub.n_rows !== report.evaluated_rows) {
      issues.push({
        code: "COHORT_MISMATCH",
        artifact: "llm_baseline_results.json",
        message: `${label}.n_rows (${sub.n_rows}) must match evaluated_rows (${report.evaluated_rows}).`,
      });
    }
    assertFiniteRegressionMetrics(sub, label, issues, "llm_baseline_results.json");
  }

  if (report.creator_names_sent !== false) {
    issues.push({
      code: "PRIVACY_OR_PATH_LEAK",
      artifact: "llm_baseline_results.json",
      message: "LLM baseline must preserve creator privacy (creator_names_sent=false).",
    });
  }

  const unapprovedFeatures = report.features_provided.filter(
    (feature) => !metadata.features.includes(feature),
  );
  if (unapprovedFeatures.length > 0) {
    issues.push({
      code: "COHORT_MISMATCH",
      artifact: "llm_baseline_results.json",
      message: `LLM baseline includes features outside cutoff-safe model metadata features: ${unapprovedFeatures.join(", ")}.`,
    });
  }

  if (issues.length > 0) {
    return {
      status: "invalid",
      reason: issues.map((item) => item.message).join(" "),
      issues,
    };
  }

  return {
    status: "ready",
    report,
    sourceLabel: "reports/llm_baseline_results.json",
  };
}

/**
 * Validates the allowlisted ML evaluation artifact bundle structurally and semantically.
 * Rejects cohort mismatches, fingerprint drift, temporal overlap, or leaked local paths.
 */
export function validateEvaluationBundle(bundle: EvaluationArtifactBundle): EvaluationValidationResult {
  const issues: EvaluationValidationIssue[] = [];

  if (!bundle.evaluationMetrics) {
    issues.push({
      code: "MISSING_ARTIFACT",
      artifact: "evaluation_metrics.json",
      message: "Held-out evaluation metrics artifact is unavailable.",
    });
  }
  if (!bundle.modelMetadata) {
    issues.push({
      code: "MISSING_ARTIFACT",
      artifact: "model_metadata.json",
      message: "Trained model metadata artifact is unavailable.",
    });
  }
  if (!bundle.splitManifest) {
    issues.push({
      code: "MISSING_ARTIFACT",
      artifact: "split_manifest.json",
      message: "Dataset split manifest artifact is unavailable.",
    });
  }
  if (issues.length > 0) {
    return { ok: false, issues };
  }

  scanForLocalPaths(bundle.evaluationMetrics, "evaluation_metrics.json", issues);
  scanForLocalPaths(bundle.modelMetadata, "model_metadata.json", issues);
  scanForLocalPaths(bundle.splitManifest, "split_manifest.json", issues);

  if (!validateMetricsSchema(bundle.evaluationMetrics)) {
    issues.push(...formatAjvIssues(validateMetricsSchema, "evaluation_metrics.json"));
  }
  if (!validateMetadataSchema(bundle.modelMetadata)) {
    issues.push(...formatAjvIssues(validateMetadataSchema, "model_metadata.json"));
  }
  if (!validateManifestSchema(bundle.splitManifest)) {
    issues.push(...formatAjvIssues(validateManifestSchema, "split_manifest.json"));
  }
  if (issues.length > 0) {
    return { ok: false, issues };
  }

  const metrics = bundle.evaluationMetrics as EvaluationMetricsArtifact;
  const metadata = bundle.modelMetadata as ModelMetadataArtifact;
  const manifest = bundle.splitManifest as SplitManifestArtifact;

  if (
    metrics.dataset_fingerprint !== manifest.dataset_fingerprint ||
    metadata.source_manifest.dataset_fingerprint !== manifest.dataset_fingerprint
  ) {
    issues.push({
      code: "FINGERPRINT_MISMATCH",
      message: "Dataset SHA-256 fingerprint disagrees across evaluation_metrics, model_metadata, and split_manifest.",
    });
  }

  if (
    metrics.model_name !== metadata.model_name ||
    metrics.model_version !== metadata.model_version
  ) {
    issues.push({
      code: "MODEL_VERSION_MISMATCH",
      message: `Model identity mismatch between evaluation_metrics (${metrics.model_name} ${metrics.model_version}) and model_metadata (${metadata.model_name} ${metadata.model_version}).`,
    });
  }

  if (metrics.synthetic || metadata.synthetic || manifest.synthetic || !manifest.reviewed) {
    issues.push({
      code: "INVARIANT_ERROR",
      message: "Offline benchmark artifacts must come from reviewed non-synthetic splits.",
    });
  }

  // Cohort consistency across splits and test breakdown
  const overallN = metrics.test_overall_calibrated.n_rows;
  const warmN = metrics.test_warm_history.n_rows;
  const coldN = metrics.test_cold_start.n_rows;

  if (overallN === 0 || warmN + coldN !== overallN) {
    issues.push({
      code: "COHORT_MISMATCH",
      artifact: "evaluation_metrics.json",
      message: `Test sample counts are inconsistent: overall=${overallN}, warm=${warmN}, cold=${coldN}.`,
    });
  }

  if (manifest.split_counts.test !== overallN) {
    issues.push({
      code: "COHORT_MISMATCH",
      message: `Split manifest test rows (${manifest.split_counts.test}) do not match evaluated test rows (${overallN}).`,
    });
  }

  for (const splitName of SPLIT_ORDER) {
    if (metadata.split_date_ranges[splitName].rows !== manifest.split_counts[splitName]) {
      issues.push({
        code: "COHORT_MISMATCH",
        message: `Row count mismatch for split '${splitName}' between model_metadata and split_manifest.`,
      });
    }
  }

  // Chronological non-overlap verification: prev.target_observed_at_max < next.prediction_at_min
  let prevTargetMaxMs: number | null = null;
  let derivedModelDataCutoffUtc = metadata.split_date_ranges.calibration.target_observed_at_max;
  let maxPreTestMs = Number.NEGATIVE_INFINITY;

  for (const splitName of SPLIT_ORDER) {
    const range = metadata.split_date_ranges[splitName];
    const predMin = Date.parse(range.prediction_at_min);
    const predMax = Date.parse(range.prediction_at_max);
    const obsMin = Date.parse(range.target_observed_at_min);
    const obsMax = Date.parse(range.target_observed_at_max);

    if (
      Number.isNaN(predMin) ||
      Number.isNaN(predMax) ||
      Number.isNaN(obsMin) ||
      Number.isNaN(obsMax) ||
      predMin > predMax ||
      obsMin > obsMax
    ) {
      issues.push({
        code: "TEMPORAL_LEAKAGE",
        artifact: "model_metadata.json",
        message: `Invalid date ordering inside split '${splitName}'.`,
      });
      break;
    }

    if (prevTargetMaxMs !== null && prevTargetMaxMs >= predMin) {
      issues.push({
        code: "TEMPORAL_LEAKAGE",
        artifact: "model_metadata.json",
        message: `Chronological split overlap detected entering split '${splitName}'.`,
      });
      break;
    }

    if (splitName !== "test" && obsMax > maxPreTestMs) {
      maxPreTestMs = obsMax;
      derivedModelDataCutoffUtc = range.target_observed_at_max;
    }
    prevTargetMaxMs = obsMax;
  }

  assertFiniteSegment(metrics.test_overall_calibrated, "test_overall_calibrated", issues);
  assertFiniteSegment(metrics.test_warm_history, "test_warm_history", issues);
  assertFiniteSegment(metrics.test_cold_start, "test_cold_start", issues);

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  const totalPosts = SPLIT_ORDER.reduce((sum, key) => sum + manifest.split_counts[key], 0);
  const backtest = validateBacktestSection(bundle.backtestReport, metrics);
  const llmBaseline = validateLlmBaselineSection(bundle.llmBaselineResults, metrics, metadata);

  const warnings: string[] = [
    `Legacy model_metadata.json omits an explicit model_data_cutoff field; cutoff (${derivedModelDataCutoffUtc}) is derived from max train/validation/calibration target observation bounds rather than trained_at.`,
  ];
  if (backtest.status === "missing" || backtest.status === "invalid") {
    warnings.push(backtest.reason);
  }
  if (llmBaseline.status === "missing" || llmBaseline.status === "invalid") {
    warnings.push(llmBaseline.reason);
  }

  return {
    ok: true,
    evaluationMetrics: metrics,
    modelMetadata: metadata,
    splitManifest: manifest,
    backtest,
    llmBaseline,
    derivedModelDataCutoffUtc,
    totalPosts,
    warnings,
    sourceLabels: {
      evaluationMetrics: "artifacts/ml/evaluation_metrics.json",
      modelMetadata: "artifacts/ml/model_metadata.json",
      splitManifest: "data/processed/split_manifest.json",
      backtestReport: "artifacts/ml/backtest_report.json",
      llmBaselineResults: "reports/llm_baseline_results.json",
    },
  };
}
