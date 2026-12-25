import type {
  AgentRecommendation,
  AllocationItem,
  CampaignPlanResponse,
  ConfidenceLevel,
  CreatorProfile,
  ObjectiveType,
  ScenarioViewsEstimate,
  Verdict,
  ViewsRange,
} from "@/types/contracts";

export type IntervalState = "valid" | "collapsed" | "zero" | "invalid" | "missing";

export interface CreatorPredictionViewModel {
  creator_id: string;
  display_alias: string;
  posts_allocated: number;
  total_cost_inr: number;
  expected_views: ViewsRange;
  interval_state: IntervalState;
  allocation_scope_label: string;
  expected_engagement_rate: number | null;
  predicted_cpv_inr: number | null;
  predicted_cpv_scope: string | null;
  confidence_level: ConfidenceLevel | null;
  agent_summary: string | null;
  agent_verdict: Verdict | null;
  agent_is_mock: boolean | null;
  baseline_recent_avg_views: number | null;
  baseline_median_views: number | null;
  baseline_scope_label: string | null;
  baseline_is_zero: boolean;
  has_no_historical_posts: boolean;
  sample_size_posts: number | null;
  catalog_sample_size_posts: number | null;
  catalog_recent_avg_views: number | null;
  catalog_median_views: number | null;
  recent_k_used: number | null;
  performance_consistency: string | null;
  topic_overlap: number | null;
  creator_profile: CreatorProfile | null;
  per_post_prediction_available: false;
}

export interface CampaignPredictionViewModel {
  has_allocation: boolean;
  has_allocated_posts: boolean;
  total_spend_inr: number | null;
  allocated_posts_count: number;
  goal_objective: ObjectiveType | null;
  objective_used: string | null;
  all_engagement_predictions_missing: boolean;
  all_cold_start_on_simulated: boolean;
  scenario_views_estimate: ScenarioViewsEstimate | null;
  scenario_interval_state: IntervalState;
  expected_cpv_inr: number | null;
  is_calibrated_campaign_interval: boolean;
  scenario_note: string | null;
  scale_max_high: number;
  creator_predictions: CreatorPredictionViewModel[];
  ml_model_name: string;
  ml_model_version: string;
  ml_is_mock: boolean;
  data_contains_simulated_fields: boolean;
  as_of_date: string;
  has_per_post_contract_fields: false;
}

/**
 * Classifies a `low` / `p50` / `high` quantile interval without silently reordering invalid bounds.
 */
export function classifyInterval(range: ViewsRange | null | undefined): IntervalState {
  if (!range) {
    return "missing";
  }
  const { low, p50, high } = range;
  if (!Number.isFinite(low) || !Number.isFinite(p50) || !Number.isFinite(high)) {
    return "missing";
  }
  if (low < 0 || p50 < 0 || high < 0 || low > p50 || p50 > high) {
    return "invalid";
  }
  if (low === 0 && p50 === 0 && high === 0) {
    return "zero";
  }
  if (low === p50 && p50 === high) {
    return "collapsed";
  }
  return "valid";
}

function findEvidenceNumber(
  rec: AgentRecommendation | undefined,
  metricName: string,
): number | null {
  const item = rec?.evidence.find((ev) => ev.metric_name === metricName);
  if (!item || typeof item.value !== "number" || !Number.isFinite(item.value)) {
    return null;
  }
  return item.value;
}

function findEvidenceString(
  rec: AgentRecommendation | undefined,
  metricName: string,
): string | null {
  const item = rec?.evidence.find((ev) => ev.metric_name === metricName);
  if (!item || typeof item.value !== "string" || item.value.trim().length === 0) {
    return null;
  }
  return item.value;
}

function buildCreatorPredictionViewModel(
  item: AllocationItem,
  influencerRec: AgentRecommendation | undefined,
  profile: CreatorProfile | undefined,
  mlIsMock: boolean,
): CreatorPredictionViewModel {
  const intervalState = classifyInterval(item.expected_views);

  const evidenceRecentAvg = findEvidenceNumber(influencerRec, "historical_recent_avg_views");
  const profileRecentAvg =
    profile && Number.isFinite(profile.history_summary.avg_views_recent_k)
      ? profile.history_summary.avg_views_recent_k
      : null;
  const baselineRecentAvg = evidenceRecentAvg ?? (mlIsMock ? profileRecentAvg : null);

  const evidenceMedian = findEvidenceNumber(influencerRec, "historical_median_views");
  const profileMedian =
    profile && Number.isFinite(profile.history_summary.median_views)
      ? profile.history_summary.median_views
      : null;
  const baselineMedian = evidenceMedian ?? (mlIsMock ? profileMedian : null);

  const evidenceSampleSize = findEvidenceNumber(influencerRec, "sample_size_posts");
  const catalogSampleSize =
    profile && Number.isFinite(profile.history_summary.post_count)
      ? profile.history_summary.post_count
      : null;
  // Never infer real ML model training/inference sample size from unrelated catalog history fields.
  const sampleSizePosts = evidenceSampleSize ?? (mlIsMock ? catalogSampleSize : null);

  const rawEvidenceCpv = findEvidenceNumber(influencerRec, "predicted_cpv_inr");
  // Preserve null when expected p50 views are zero or invalid instead of coercing to ₹0.
  const predictedCpvInr =
    intervalState === "zero" || intervalState === "invalid" || intervalState === "missing"
      ? null
      : rawEvidenceCpv !== null && rawEvidenceCpv >= 0
        ? rawEvidenceCpv
        : null;

  const consistency = findEvidenceString(influencerRec, "performance_consistency");
  const topicOverlap = findEvidenceNumber(influencerRec, "topic_overlap");

  return {
    creator_id: item.creator_id,
    display_alias: item.display_alias,
    posts_allocated: item.posts_allocated,
    total_cost_inr: item.total_cost_inr,
    expected_views: item.expected_views,
    interval_state: intervalState,
    allocation_scope_label:
      item.posts_allocated === 1
        ? "1 allocated post"
        : `${item.posts_allocated} allocated posts`,
    expected_engagement_rate:
      item.expected_engagement_rate !== undefined ? item.expected_engagement_rate : null,
    predicted_cpv_inr: predictedCpvInr,
    predicted_cpv_scope: predictedCpvInr !== null ? "1st allocated post only" : null,
    confidence_level: influencerRec?.confidence_level ?? null,
    agent_summary: influencerRec?.summary ?? null,
    agent_verdict: influencerRec?.verdict ?? null,
    agent_is_mock: influencerRec ? influencerRec.is_mock : null,
    baseline_recent_avg_views: baselineRecentAvg,
    baseline_median_views: baselineMedian,
    baseline_scope_label:
      sampleSizePosts === 0
        ? "No historical posts"
        : baselineRecentAvg !== null
          ? "1 post · pre-campaign history"
          : null,
    baseline_is_zero: baselineRecentAvg === 0 && sampleSizePosts !== 0,
    has_no_historical_posts: sampleSizePosts === 0,
    sample_size_posts: sampleSizePosts,
    catalog_sample_size_posts: catalogSampleSize,
    catalog_recent_avg_views: profileRecentAvg,
    catalog_median_views: profileMedian,
    recent_k_used: profile ? profile.history_summary.recent_k_used : null,
    performance_consistency: consistency,
    topic_overlap: topicOverlap,
    creator_profile: profile ?? null,
    per_post_prediction_available: false,
  };
}

/**
 * Derives presentation view models strictly from validated `CampaignPlanResponse` fields and
 * optional `CreatorProfile` records without inventing per-post `MLPredictionResponse` fields.
 */
export function buildCampaignPredictionViewModel(
  plan: CampaignPlanResponse,
  creatorsById?: Readonly<Record<string, CreatorProfile>>,
): CampaignPredictionViewModel {
  const allocation = plan.allocation ?? null;
  const scenarioEstimate = allocation?.scenario_views_estimate ?? null;
  const scenarioIntervalState = classifyInterval(scenarioEstimate);

  const influencerRecsByCreator = new Map<string, AgentRecommendation>();
  for (const rec of plan.agent_recommendations) {
    if (rec.agent === "influencer_intel" && !influencerRecsByCreator.has(rec.creator_id)) {
      influencerRecsByCreator.set(rec.creator_id, rec);
    }
  }

  const creatorPredictions = (allocation?.allocations ?? []).map((item) =>
    buildCreatorPredictionViewModel(
      item,
      influencerRecsByCreator.get(item.creator_id),
      creatorsById?.[item.creator_id],
      plan.metadata.ml_is_mock,
    ),
  );

  // Shared zero-based scale reflects allocated-post prediction bounds only;
  // 1-post historical baselines are displayed separately and never plotted on this axis.
  let scaleMaxHigh = 0;
  for (const row of creatorPredictions) {
    if (
      (row.interval_state === "valid" || row.interval_state === "collapsed") &&
      row.expected_views.high > scaleMaxHigh
    ) {
      scaleMaxHigh = row.expected_views.high;
    }
  }

  const allocatedPostsCount = creatorPredictions.reduce((sum, row) => sum + row.posts_allocated, 0);
  const hasAllocatedPosts = Boolean(
    allocation && allocation.allocations.length > 0 && allocation.total_spend_inr > 0,
  );

  const expectedCpvInr =
    allocation &&
    hasAllocatedPosts &&
    allocation.expected_cpv_inr !== null &&
    allocation.expected_cpv_inr !== undefined &&
    Number.isFinite(allocation.expected_cpv_inr) &&
    allocation.expected_cpv_inr >= 0 &&
    scenarioIntervalState !== "zero" &&
    scenarioIntervalState !== "invalid" &&
    scenarioIntervalState !== "missing"
      ? allocation.expected_cpv_inr
      : null;

  const allEngagementPredictionsMissing =
    creatorPredictions.length > 0 &&
    creatorPredictions.every((row) => row.expected_engagement_rate === null);

  const allColdStartOnSimulated =
    !plan.metadata.ml_is_mock &&
    plan.metadata.data_contains_simulated_fields &&
    creatorPredictions.length > 0 &&
    creatorPredictions.every((row) => row.sample_size_posts === 0);

  return {
    has_allocation: allocation !== null,
    has_allocated_posts: hasAllocatedPosts,
    total_spend_inr: allocation ? allocation.total_spend_inr : null,
    allocated_posts_count: allocatedPostsCount,
    goal_objective: plan.interpreted_goal?.objective ?? null,
    objective_used: allocation?.objective_used ?? null,
    all_engagement_predictions_missing: allEngagementPredictionsMissing,
    all_cold_start_on_simulated: allColdStartOnSimulated,
    scenario_views_estimate: scenarioEstimate,
    scenario_interval_state: scenarioIntervalState,
    expected_cpv_inr: expectedCpvInr,
    is_calibrated_campaign_interval: scenarioEstimate?.is_calibrated_campaign_interval ?? false,
    scenario_note: scenarioEstimate?.note ?? null,
    scale_max_high: scaleMaxHigh,
    creator_predictions: creatorPredictions,
    ml_model_name: plan.metadata.ml_model_name,
    ml_model_version: plan.metadata.ml_model_version,
    ml_is_mock: plan.metadata.ml_is_mock,
    data_contains_simulated_fields: plan.metadata.data_contains_simulated_fields,
    as_of_date: plan.as_of_date,
    has_per_post_contract_fields: false,
  };
}
