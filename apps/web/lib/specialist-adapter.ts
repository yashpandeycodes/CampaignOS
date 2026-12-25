import {
  formatConfidenceLevel,
  formatInr,
  formatLiftPct,
  formatNullableCount,
  formatNullableCpvInr,
  formatRate,
  formatViewsCount,
} from "@/lib/formatters";
import type {
  AgentName,
  AgentRecommendation,
  CampaignPlanResponse,
  ConfidenceLevel,
  CreatorProfile,
  DataSource,
  DisagreementRecord,
  EvidenceItem,
  Verdict,
} from "@/types/contracts";

export const SPECIALIST_AGENTS: readonly AgentName[] = [
  "trend_scout",
  "influencer_intel",
  "campaign_auditor",
] as const;

export interface AgentMetadataDisplay {
  key: AgentName;
  name: string;
  role: string;
}

export const SPECIALIST_AGENT_META: Readonly<Record<AgentName, AgentMetadataDisplay>> = {
  trend_scout: {
    key: "trend_scout",
    name: "Trend Scout",
    role: "Topic relevance and cutoff-safe momentum signals.",
  },
  influencer_intel: {
    key: "influencer_intel",
    name: "Influencer Intel",
    role: "Per-post historical fit and predicted view efficiency.",
  },
  campaign_auditor: {
    key: "campaign_auditor",
    name: "Campaign Auditor",
    role: "Neutral data-quality, sample-size, and anomaly checks.",
  },
};

export type SemanticBadgeVariant = "positive" | "review" | "neutral" | "accent" | "info";

export interface VerdictDisplayMeta {
  raw: Verdict | null;
  label: string;
  variant: SemanticBadgeVariant;
}

export function formatVerdictMeta(verdict: Verdict | null | undefined): VerdictDisplayMeta {
  switch (verdict) {
    case "back":
      return { raw: "back", label: "Supports selection", variant: "positive" };
    case "caution":
      return { raw: "caution", label: "Caution", variant: "review" };
    case "needs_review":
      return { raw: "needs_review", label: "Review recommended", variant: "review" };
    case "skip":
      return { raw: "skip", label: "Hold", variant: "neutral" };
    default:
      return { raw: null, label: "Unavailable", variant: "neutral" };
  }
}

export interface ImpactDisplayMeta {
  raw: DisagreementRecord["impact_on_plan"];
  label: string;
  variant: SemanticBadgeVariant;
}

export function formatImpactMeta(
  impact: DisagreementRecord["impact_on_plan"],
): ImpactDisplayMeta {
  switch (impact) {
    case "kept_with_warning":
      return { raw: impact, label: "Kept with warning", variant: "review" };
    case "reduced_allocation":
      return { raw: impact, label: "Reduced allocation", variant: "review" };
    case "excluded":
      return { raw: impact, label: "Excluded from allocation", variant: "neutral" };
  }
}

export function formatDataSourceLabel(source: DataSource): string {
  switch (source) {
    case "real_dataset":
      return "Real dataset";
    case "trained_model":
      return "Trained model";
    case "user_input":
      return "User input";
    case "simulated":
      return "Simulated data";
    case "mock_stub":
      return "Mock stub";
  }
}

export interface FormattedEvidenceItem {
  key: string;
  metric_name: string;
  label: string;
  formatted_value: string;
  unit_label: string | null;
  source: DataSource;
  source_label: string;
  note: string | null;
  raw_value: EvidenceItem["value"];
  is_missing_or_insufficient: boolean;
}

function humanizeMetricName(metricName: string): string {
  return metricName
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatTrendCategory(value: string): string {
  switch (value) {
    case "rising":
      return "Rising";
    case "stable":
      return "Stable";
    case "declining":
      return "Declining";
    case "insufficient_data":
      return "Insufficient data";
    default:
      return humanizeMetricName(value);
  }
}

function formatConsistencyLabel(value: string): string {
  switch (value) {
    case "consistent":
      return "Consistent";
    case "moderate":
      return "Moderate variance";
    case "volatile":
      return "Volatile";
    case "zero_views":
      return "Zero views recorded";
    case "insufficient_data":
      return "Insufficient data";
    default:
      return humanizeMetricName(value);
  }
}

export function formatEvidenceItem(item: EvidenceItem, index: number): FormattedEvidenceItem {
  const { metric_name, value, unit, source, note } = item;
  const sourceLabel = formatDataSourceLabel(source);
  const key = `${metric_name}-${index}`;

  const isNullOrUndefined = value === null || value === undefined;
  const stringSentinel =
    isNullOrUndefined ||
    (typeof value === "string" &&
      (value === "missing" || value === "null" || value === "insufficient_data"));

  if (metric_name.startsWith("topic_trend_")) {
    const topicName = metric_name.slice("topic_trend_".length).replace(/_/g, " ");
    const direction = typeof value === "string" ? formatTrendCategory(value) : String(value);
    return {
      key,
      metric_name,
      label: `Topic trend (${topicName})`,
      formatted_value: direction,
      unit_label: "Trend category",
      source,
      source_label: sourceLabel,
      note: note ?? null,
      raw_value: value,
      is_missing_or_insufficient: value === "insufficient_data",
    };
  }

  switch (metric_name) {
    case "topic_relevance":
    case "topic_overlap":
      return {
        key,
        metric_name,
        label: metric_name === "topic_relevance" ? "Topic relevance" : "Topic overlap",
        formatted_value: typeof value === "number" ? formatRate(value) : String(value),
        unit_label: "Matched campaign topic ratio",
        source,
        source_label: sourceLabel,
        note: note ?? null,
        raw_value: value,
        is_missing_or_insufficient: stringSentinel,
      };

    case "mean_topic_momentum":
      return {
        key,
        metric_name,
        label: "Mean topic momentum",
        formatted_value:
          typeof value === "number" ? formatLiftPct(value * 100, 1) : String(value),
        unit_label: "Latest step growth",
        source,
        source_label: sourceLabel,
        note: note ?? null,
        raw_value: value,
        is_missing_or_insufficient: stringSentinel,
      };

    case "mean_rolling_slope":
      return {
        key,
        metric_name,
        label: "Mean rolling slope",
        formatted_value:
          typeof value === "number"
            ? `${value > 0 ? "+" : ""}${value.toFixed(2)} / bucket`
            : String(value),
        unit_label: "OLS trend slope",
        source,
        source_label: sourceLabel,
        note: note ?? null,
        raw_value: value,
        is_missing_or_insufficient: stringSentinel,
      };

    case "historical_median_views":
    case "historical_recent_avg_views":
      return {
        key,
        metric_name,
        label:
          metric_name === "historical_median_views"
            ? "Historical median views (1 post)"
            : "Historical recent avg views (1 post)",
        formatted_value:
          typeof value === "number" ? `${formatViewsCount(value)} views` : String(value),
        unit_label: "1 post · pre-campaign history",
        source,
        source_label: sourceLabel,
        note: note ?? null,
        raw_value: value,
        is_missing_or_insufficient: stringSentinel,
      };

    case "historical_engagement_rate":
    case "median_engagement_rate":
    case "predicted_engagement_rate":
      return {
        key,
        metric_name,
        label:
          metric_name === "historical_engagement_rate"
            ? "Historical engagement rate"
            : metric_name === "median_engagement_rate"
              ? "Median engagement rate"
              : "Predicted engagement rate",
        formatted_value:
          typeof value === "number"
            ? formatRate(value, 2)
            : value === "missing"
              ? "Unavailable (missing)"
              : isNullOrUndefined || value === "null" || stringSentinel
                ? "Unavailable"
                : String(value),
        unit_label: typeof value === "number" ? "Engagement ratio" : null,
        source,
        source_label: sourceLabel,
        note: note ?? null,
        raw_value: value,
        is_missing_or_insufficient: stringSentinel,
      };

    case "performance_consistency":
      return {
        key,
        metric_name,
        label: "Performance consistency",
        formatted_value:
          typeof value === "string" ? formatConsistencyLabel(value) : String(value),
        unit_label: null,
        source,
        source_label: sourceLabel,
        note: note ?? null,
        raw_value: value,
        is_missing_or_insufficient: value === "insufficient_data",
      };

    case "predicted_cpv_inr": {
      const decimals = typeof value === "number" && value > 0 && value < 1 ? 4 : 2;
      return {
        key,
        metric_name,
        label: "1st-post predicted CPV",
        formatted_value:
          typeof value === "number"
            ? `${formatNullableCpvInr(value, decimals)} / view`
            : "Unavailable",
        unit_label: "INR per predicted view · 1st post only",
        source,
        source_label: sourceLabel,
        note: note ?? null,
        raw_value: value,
        is_missing_or_insufficient: stringSentinel,
      };
    }

    case "follower_count_is_post_hoc":
      return {
        key,
        metric_name,
        label: "Follower count timing",
        formatted_value:
          value === true
            ? "Post-hoc snapshot (excluded from predictors)"
            : value === false
              ? "Recorded prior to cutoff"
              : String(value),
        unit_label: null,
        source,
        source_label: sourceLabel,
        note: note ?? null,
        raw_value: value,
        is_missing_or_insufficient: false,
      };

    case "sample_size_posts":
    case "missing_engagement_field_posts":
    case "inconsistent_zero_view_posts":
    case "extreme_view_spike_posts": {
      const labels: Record<string, string> = {
        sample_size_posts: "Historical sample size",
        missing_engagement_field_posts: "Posts missing engagement fields",
        inconsistent_zero_view_posts: "Zero-view posts with interactions",
        extreme_view_spike_posts: "Posts flagged for high view variance",
      };
      const postCount = typeof value === "number" ? value : null;
      return {
        key,
        metric_name,
        label: labels[metric_name] ?? humanizeMetricName(metric_name),
        formatted_value:
          postCount !== null
            ? `${formatNullableCount(postCount)} ${postCount === 1 ? "post" : "posts"}`
            : String(value),
        unit_label: "Cutoff-safe post records",
        source,
        source_label: sourceLabel,
        note: note ?? null,
        raw_value: value,
        is_missing_or_insufficient: stringSentinel,
      };
    }

    case "views_mad":
      return {
        key,
        metric_name,
        label: "Views spread (MAD)",
        formatted_value:
          typeof value === "number"
            ? `${formatViewsCount(value)} views`
            : value === "insufficient_data"
              ? "Insufficient data (< 3 posts)"
              : String(value),
        unit_label: typeof value === "number" ? "Median absolute deviation" : null,
        source,
        source_label: sourceLabel,
        note: note ?? null,
        raw_value: value,
        is_missing_or_insufficient: stringSentinel,
      };

    case "views_max_abs_robust_z":
      return {
        key,
        metric_name,
        label: "Max robust view z-score",
        formatted_value: typeof value === "number" ? `${value.toFixed(2)} robust z` : String(value),
        unit_label: "Item to check against MAD threshold",
        source,
        source_label: sourceLabel,
        note: note ?? null,
        raw_value: value,
        is_missing_or_insufficient: stringSentinel,
      };

    default: {
      let formattedValue: string;
      if (typeof value === "boolean") {
        formattedValue = value ? "Yes" : "No";
      } else if (typeof value === "number") {
        if (unit === "ratio") {
          formattedValue = formatRate(value, 2);
        } else if (unit === "growth_ratio") {
          formattedValue = formatLiftPct(value * 100, 1);
        } else if (unit === "INR" && Number.isInteger(value)) {
          formattedValue = formatInr(value);
        } else if (unit === "views") {
          formattedValue = `${formatViewsCount(value)} views`;
        } else {
          formattedValue = unit ? `${value} ${unit}` : String(value);
        }
      } else if (stringSentinel) {
        formattedValue = value === "insufficient_data" ? "Insufficient data" : "Unavailable";
      } else {
        formattedValue = String(value);
      }
      return {
        key,
        metric_name,
        label: humanizeMetricName(metric_name),
        formatted_value: formattedValue,
        unit_label: unit && unit !== "status" && unit !== "category" ? unit : null,
        source,
        source_label: sourceLabel,
        note: note ?? null,
        raw_value: value,
        is_missing_or_insufficient: stringSentinel,
      };
    }
  }
}

export type CreatorAllocationStatus = "selected" | "skipped" | "unlisted" | "no_allocation";

export interface SpecialistOverviewAgentSummary {
  agent: AgentName;
  name: string;
  role: string;
  recommendation_count: number;
  verdict_counts: Record<Verdict, number>;
  confidence_levels: ConfidenceLevel[];
  has_mock_agent: boolean;
  has_non_mock_agent: boolean;
  evidence_sources: DataSource[];
  sample_summary: string | null;
}

export interface DisagreementViewModel {
  key: string;
  creator_id: string;
  display_alias: string;
  allocation_status: CreatorAllocationStatus;
  posts_allocated: number;
  skipped_reason: string | null;
  agents_involved: AgentName[];
  involved_positions: Array<{
    agent: AgentName;
    agent_name: string;
    recommendation: AgentRecommendation | null;
  }>;
  description: string;
  resolution: string;
  resolution_missing: boolean;
  impact: ImpactDisplayMeta;
}

export interface CreatorSpecialistRowViewModel {
  creator_id: string;
  display_alias: string;
  allocation_status: CreatorAllocationStatus;
  posts_allocated: number;
  skipped_reason: string | null;
  recommendations_by_agent: Record<AgentName, AgentRecommendation[]>;
  disagreements: DisagreementViewModel[];
  has_review_flag: boolean;
  has_disagreement: boolean;
  creator_profile: CreatorProfile | null;
}

export interface SpecialistAssessmentViewModel {
  agents: SpecialistOverviewAgentSummary[];
  creators: CreatorSpecialistRowViewModel[];
  disagreements: DisagreementViewModel[];
  total_recommendations: number;
  review_flagged_creator_count: number;
  as_of_date: string;
  plan_uses_mock_ml: boolean;
  plan_uses_simulated_data: boolean;
}

function getAllocationOrderRank(row: CreatorSpecialistRowViewModel): number {
  if (row.allocation_status === "selected") return 0;
  if (row.allocation_status === "skipped") return 1;
  if (row.has_disagreement) return 2;
  return 3;
}

export function buildSpecialistAssessmentViewModel(
  plan: CampaignPlanResponse,
  creatorsById?: Readonly<Record<string, CreatorProfile>>,
): SpecialistAssessmentViewModel {
  const allocation = plan.allocation ?? null;
  const allocatedMap = new Map(
    (allocation?.allocations ?? []).map((item) => [item.creator_id, item]),
  );
  const skippedMap = new Map(
    (allocation?.skipped_candidates ?? []).map((item) => [item.creator_id, item]),
  );

  // Preserve creator_id order across allocations, skipped candidates, recommendations, and disagreements
  const creatorIds: string[] = [];
  const seen = new Set<string>();
  const addCreatorId = (id: string) => {
    if (!seen.has(id)) {
      seen.add(id);
      creatorIds.push(id);
    }
  };

  for (const item of allocation?.allocations ?? []) addCreatorId(item.creator_id);
  for (const item of allocation?.skipped_candidates ?? []) addCreatorId(item.creator_id);
  for (const rec of plan.agent_recommendations) addCreatorId(rec.creator_id);
  for (const dis of plan.disagreements) addCreatorId(dis.creator_id);

  // Index recommendations by creator_id and agent, preserving multiple entries if present
  const recIndex = new Map<string, Record<AgentName, AgentRecommendation[]>>();
  for (const rec of plan.agent_recommendations) {
    let byAgent = recIndex.get(rec.creator_id);
    if (!byAgent) {
      byAgent = { trend_scout: [], influencer_intel: [], campaign_auditor: [] };
      recIndex.set(rec.creator_id, byAgent);
    }
    byAgent[rec.agent].push(rec);
  }

  const resolveAlias = (creatorId: string): string =>
    allocatedMap.get(creatorId)?.display_alias ??
    skippedMap.get(creatorId)?.display_alias ??
    creatorsById?.[creatorId]?.display_alias ??
    creatorId;

  const resolveStatus = (
    creatorId: string,
  ): {
    status: CreatorAllocationStatus;
    posts: number;
    skippedReason: string | null;
  } => {
    if (!allocation) {
      return { status: "no_allocation", posts: 0, skippedReason: null };
    }
    const allocated = allocatedMap.get(creatorId);
    if (allocated) {
      return { status: "selected", posts: allocated.posts_allocated, skippedReason: null };
    }
    const skipped = skippedMap.get(creatorId);
    if (skipped) {
      return { status: "skipped", posts: 0, skippedReason: skipped.reason };
    }
    return { status: "unlisted", posts: 0, skippedReason: null };
  };

  const disagreementsVm: DisagreementViewModel[] = plan.disagreements.map((record, index) => {
    const statusInfo = resolveStatus(record.creator_id);
    const byAgent = recIndex.get(record.creator_id);
    const resolutionTrimmed = record.resolution?.trim() ?? "";

    return {
      key: `${record.creator_id}-${index}`,
      creator_id: record.creator_id,
      display_alias: resolveAlias(record.creator_id),
      allocation_status: statusInfo.status,
      posts_allocated: statusInfo.posts,
      skipped_reason: statusInfo.skippedReason,
      agents_involved: record.agents_involved,
      involved_positions: record.agents_involved.map((agent) => ({
        agent,
        agent_name: SPECIALIST_AGENT_META[agent].name,
        recommendation: byAgent?.[agent]?.[0] ?? null,
      })),
      description: record.description,
      resolution:
        resolutionTrimmed.length > 0
          ? resolutionTrimmed
          : "Resolution details were not provided by the backend.",
      resolution_missing: resolutionTrimmed.length === 0,
      impact: formatImpactMeta(record.impact_on_plan),
    };
  });

  const disagreementsByCreator = new Map<string, DisagreementViewModel[]>();
  for (const dis of disagreementsVm) {
    const existing = disagreementsByCreator.get(dis.creator_id) ?? [];
    existing.push(dis);
    disagreementsByCreator.set(dis.creator_id, existing);
  }

  const creators: CreatorSpecialistRowViewModel[] = creatorIds.map((creatorId) => {
    const statusInfo = resolveStatus(creatorId);
    const recsByAgent = recIndex.get(creatorId) ?? {
      trend_scout: [],
      influencer_intel: [],
      campaign_auditor: [],
    };
    const creatorDisagreements = disagreementsByCreator.get(creatorId) ?? [];

    const hasReviewFlag = SPECIALIST_AGENTS.some((agent) =>
      recsByAgent[agent].some(
        (rec) => rec.verdict === "needs_review" || rec.verdict === "caution" || rec.verdict === "skip",
      ),
    );

    return {
      creator_id: creatorId,
      display_alias: resolveAlias(creatorId),
      allocation_status: statusInfo.status,
      posts_allocated: statusInfo.posts,
      skipped_reason: statusInfo.skippedReason,
      recommendations_by_agent: recsByAgent,
      disagreements: creatorDisagreements,
      has_review_flag: hasReviewFlag,
      has_disagreement: creatorDisagreements.length > 0,
      creator_profile: creatorsById?.[creatorId] ?? null,
    };
  });

  creators.sort((a, b) => getAllocationOrderRank(a) - getAllocationOrderRank(b));

  const agents: SpecialistOverviewAgentSummary[] = SPECIALIST_AGENTS.map((agent) => {
    const recs = plan.agent_recommendations.filter((rec) => rec.agent === agent);
    const verdictCounts: Record<Verdict, number> = {
      back: 0,
      caution: 0,
      needs_review: 0,
      skip: 0,
    };
    const confidenceSet = new Set<ConfidenceLevel>();
    const sourceSet = new Set<DataSource>();
    let hasMock = false;
    let hasNonMock = false;

    for (const rec of recs) {
      verdictCounts[rec.verdict] += 1;
      confidenceSet.add(rec.confidence_level);
      if (rec.is_mock) hasMock = true;
      else hasNonMock = true;
      for (const ev of rec.evidence) {
        sourceSet.add(ev.source);
      }
    }

    return {
      agent,
      name: SPECIALIST_AGENT_META[agent].name,
      role: SPECIALIST_AGENT_META[agent].role,
      recommendation_count: recs.length,
      verdict_counts: verdictCounts,
      confidence_levels: Array.from(confidenceSet),
      has_mock_agent: hasMock,
      has_non_mock_agent: hasNonMock,
      evidence_sources: Array.from(sourceSet),
      sample_summary: recs[0]?.summary ?? null,
    };
  });

  const reviewFlaggedCreatorCount = creators.filter((row) =>
    SPECIALIST_AGENTS.some((agent) =>
      row.recommendations_by_agent[agent].some(
        (rec) => rec.verdict === "needs_review" || rec.verdict === "skip",
      ),
    ),
  ).length;

  return {
    agents,
    creators,
    disagreements: disagreementsVm,
    total_recommendations: plan.agent_recommendations.length,
    review_flagged_creator_count: reviewFlaggedCreatorCount,
    as_of_date: plan.as_of_date,
    plan_uses_mock_ml: plan.metadata.ml_is_mock,
    plan_uses_simulated_data: plan.metadata.data_contains_simulated_fields,
  };
}

export function formatAgentProvenanceSummary(agent: SpecialistOverviewAgentSummary): string {
  if (agent.recommendation_count === 0) {
    return "No records returned";
  }
  const hasSim = agent.evidence_sources.includes("simulated");
  const hasMockEv = agent.evidence_sources.includes("mock_stub");
  const hasTrained = agent.evidence_sources.includes("trained_model");

  if (agent.has_mock_agent) {
    return hasSim ? "Mock stub · simulated inputs" : "Mock stub";
  }
  if (agent.has_non_mock_agent && hasTrained) {
    return hasSim ? "Trained model + simulated inputs" : "Trained model";
  }
  if (agent.has_non_mock_agent && (hasSim || hasMockEv)) {
    return "Deterministic rules · simulated inputs";
  }
  if (agent.has_non_mock_agent && agent.evidence_sources.includes("real_dataset")) {
    return "Deterministic rules · real dataset";
  }
  return "Deterministic rules";
}

export function formatSpecialistConfidenceList(levels: readonly ConfidenceLevel[]): string {
  if (levels.length === 0) return "Unavailable";
  return levels.map((lvl) => formatConfidenceLevel(lvl)).join(", ");
}
