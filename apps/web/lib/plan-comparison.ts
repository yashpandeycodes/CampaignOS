import { isFallbackIdentifier } from "@/lib/provenance";
import {
  buildSpecialistAssessmentViewModel,
  SPECIALIST_AGENTS,
} from "@/lib/specialist-adapter";
import type {
  AgentName,
  AllocationItem,
  CampaignPlanResponse,
  CreatorProfile,
  DisagreementRecord,
  ObjectiveType,
  SkippedCandidate,
  Verdict,
} from "@/types/contracts";

export type CreatorChangeCategory =
  | "newly_selected"
  | "no_longer_selected"
  | "increased"
  | "reduced"
  | "unchanged";

export interface NumericDeltaMetric {
  original: number | null;
  revised: number | null;
  delta: number | null;
  percentDelta: number | null;
}

export interface CreatorAllocationChangeRow {
  creator_id: string;
  display_alias: string;
  category: CreatorChangeCategory;
  explicitly_excluded: boolean;
  original_posts: number;
  revised_posts: number;
  delta_posts: number;
  original_cost_inr: number;
  revised_cost_inr: number;
  delta_cost_inr: number;
  original_share_pct: number | null;
  revised_share_pct: number | null;
  original_reason: string | null;
  revised_reason: string | null;
  revised_skipped_reason: string | null;
}

export interface SpecialistVerdictShift {
  creator_id: string;
  display_alias: string;
  agent: AgentName;
  baseline_verdict: Verdict | null;
  revised_verdict: Verdict | null;
}

export interface DisagreementChangeItem {
  key: string;
  creator_id: string;
  display_alias: string;
  status: "new" | "persisted" | "no_longer_present";
  record: DisagreementRecord;
}

export interface PlanComparisonResult {
  eligible: true;
  baseline: CampaignPlanResponse;
  revised: CampaignPlanResponse;
  lineageLabel: string;
  compatibilityWarnings: string[];
  budget: NumericDeltaMetric;
  allocatedSpend: NumericDeltaMetric;
  unallocatedBudget: NumericDeltaMetric;
  selectedCreatorCount: {
    original: number;
    revised: number;
    delta: number;
  };
  totalPostsAllocated: {
    original: number;
    revised: number;
    delta: number;
  };
  scenarioViews: {
    low: NumericDeltaMetric;
    p50: NumericDeltaMetric;
    high: NumericDeltaMetric;
    baselineCalibrated: boolean;
    revisedCalibrated: boolean;
    note: string;
  };
  predictedCpvInr: NumericDeltaMetric;
  creatorChanges: CreatorAllocationChangeRow[];
  constraintsComparison: {
    baselineObjective: ObjectiveType | null;
    revisedObjective: ObjectiveType | null;
    baselineObjectiveUsed: string;
    revisedObjectiveUsed: string;
    baselineOptimizerStatus: string;
    revisedOptimizerStatus: string;
    baselineSkippedCount: number;
    revisedSkippedCount: number;
    newlySkipped: SkippedCandidate[];
  };
  specialistChanges: {
    baselineDisagreementCount: number;
    revisedDisagreementCount: number;
    baselineReviewFlaggedCount: number;
    revisedReviewFlaggedCount: number;
    disagreementItems: DisagreementChangeItem[];
    verdictShifts: SpecialistVerdictShift[];
  };
  tradeoffs: {
    baselineTradeoffs: readonly string[];
    revisedTradeoffs: readonly string[];
    addedTradeoffs: string[];
    removedTradeoffs: string[];
    revisedWhyThisPlan: readonly string[];
    revisedWhatCouldProveItWrong: readonly string[];
  };
}

export interface PlanComparisonIneligible {
  eligible: false;
  reason: string;
}

export type PlanComparisonOutcome = PlanComparisonResult | PlanComparisonIneligible;

/**
 * Computes `((revised - original) / original) * 100` safely.
 * Returns `null` when either input is missing/non-finite or when `original === 0`.
 */
export function safePercentDelta(
  original: number | null | undefined,
  revised: number | null | undefined,
): number | null {
  if (
    original === null ||
    original === undefined ||
    revised === null ||
    revised === undefined ||
    !Number.isFinite(original) ||
    !Number.isFinite(revised) ||
    original === 0
  ) {
    return null;
  }
  const pct = ((revised - original) / original) * 100;
  return Number.isFinite(pct) ? pct : null;
}

export function buildNumericDelta(
  original: number | null | undefined,
  revised: number | null | undefined,
): NumericDeltaMetric {
  const cleanOrig =
    original !== null && original !== undefined && Number.isFinite(original) ? original : null;
  const cleanRev =
    revised !== null && revised !== undefined && Number.isFinite(revised) ? revised : null;

  return {
    original: cleanOrig,
    revised: cleanRev,
    delta: cleanOrig !== null && cleanRev !== null ? cleanRev - cleanOrig : null,
    percentDelta: safePercentDelta(cleanOrig, cleanRev),
  };
}

export function getComparableRevisions(
  revisions: readonly CampaignPlanResponse[],
): CampaignPlanResponse[] {
  return revisions.filter(
    (rev) => (rev.status === "draft" || rev.status === "approved") && rev.allocation !== null,
  );
}

function classifyCreatorChange(
  origItem: AllocationItem | undefined,
  revItem: AllocationItem | undefined,
): CreatorChangeCategory {
  if (!origItem && revItem) return "newly_selected";
  if (origItem && !revItem) return "no_longer_selected";
  if (!origItem && !revItem) return "unchanged";

  if (
    revItem!.total_cost_inr > origItem!.total_cost_inr ||
    revItem!.posts_allocated > origItem!.posts_allocated
  ) {
    return "increased";
  }
  if (
    revItem!.total_cost_inr < origItem!.total_cost_inr ||
    revItem!.posts_allocated < origItem!.posts_allocated
  ) {
    return "reduced";
  }
  return "unchanged";
}

function isExplicitExclusion(
  creatorId: string,
  skippedItem: SkippedCandidate | undefined,
  revisedDisagreements: readonly DisagreementRecord[],
): boolean {
  if (revisedDisagreements.some((d) => d.creator_id === creatorId && d.impact_on_plan === "excluded")) {
    return true;
  }
  if (!skippedItem) {
    return false;
  }
  return /\b(exclud|constraint|blocked)\w*/i.test(skippedItem.reason);
}

function buildCompatibilityWarnings(
  baseline: CampaignPlanResponse,
  revised: CampaignPlanResponse,
): string[] {
  const warnings: string[] = [];
  if (
    baseline.metadata.ml_model_name !== revised.metadata.ml_model_name ||
    baseline.metadata.ml_model_version !== revised.metadata.ml_model_version
  ) {
    warnings.push(
      `ML model changed (${baseline.metadata.ml_model_name} ${baseline.metadata.ml_model_version} → ${revised.metadata.ml_model_name} ${revised.metadata.ml_model_version}).`,
    );
  }
  if (baseline.metadata.ml_is_mock !== revised.metadata.ml_is_mock) {
    warnings.push(
      `ML mode changed (${baseline.metadata.ml_is_mock ? "mock" : "trained"} → ${revised.metadata.ml_is_mock ? "mock" : "trained"}).`,
    );
  }
  if (baseline.metadata.llm_is_mock !== revised.metadata.llm_is_mock) {
    warnings.push(
      `LLM mode changed (${baseline.metadata.llm_is_mock ? "mock" : "live"} → ${revised.metadata.llm_is_mock ? "mock" : "live"}).`,
    );
  }
  if (
    baseline.metadata.data_contains_simulated_fields !==
    revised.metadata.data_contains_simulated_fields
  ) {
    warnings.push(
      `Creator data source changed (${baseline.metadata.data_contains_simulated_fields ? "simulated" : "real dataset"} → ${revised.metadata.data_contains_simulated_fields ? "simulated" : "real dataset"}).`,
    );
  }
  if (baseline.as_of_date !== revised.as_of_date) {
    warnings.push(`Data cutoff date changed (${baseline.as_of_date} → ${revised.as_of_date}).`);
  }
  if (baseline.metadata.llm_provider !== revised.metadata.llm_provider) {
    warnings.push(
      `LLM provider changed (${baseline.metadata.llm_provider} → ${revised.metadata.llm_provider}).`,
    );
  }
  const baselineHasFallback =
    (baseline.metadata.ml_is_mock && isFallbackIdentifier(baseline.metadata.ml_model_name)) ||
    (baseline.metadata.llm_is_mock && isFallbackIdentifier(baseline.metadata.llm_provider));
  const revisedHasFallback =
    (revised.metadata.ml_is_mock && isFallbackIdentifier(revised.metadata.ml_model_name)) ||
    (revised.metadata.llm_is_mock && isFallbackIdentifier(revised.metadata.llm_provider));
  if (revisedHasFallback && !baselineHasFallback) {
    warnings.push(
      "Revised plan includes a live-provider mock fallback and may differ from live-only runs.",
    );
  } else if (baselineHasFallback && !revisedHasFallback) {
    warnings.push(
      "Baseline plan used a live-provider mock fallback while the revised plan did not.",
    );
  } else if (baselineHasFallback && revisedHasFallback) {
    warnings.push("Both compared plans include live-provider mock fallbacks.");
  }
  return warnings;
}

function resolveLineageLabel(
  baseline: CampaignPlanResponse,
  revised: CampaignPlanResponse,
  intermediateParentMap?: Readonly<Record<string, string | null>>,
): string {
  if (revised.parent_plan_id === baseline.plan_id) {
    return "Direct parent revision";
  }
  if (
    revised.parent_plan_id &&
    intermediateParentMap &&
    intermediateParentMap[revised.parent_plan_id] === baseline.plan_id
  ) {
    return "Revised via clarification step";
  }
  return "Same-campaign snapshot comparison";
}

function effectiveScenarioCpv(plan: CampaignPlanResponse): number | null {
  const alloc = plan.allocation;
  if (
    !alloc ||
    alloc.allocations.length === 0 ||
    alloc.total_spend_inr <= 0 ||
    alloc.expected_cpv_inr === null ||
    alloc.expected_cpv_inr === undefined
  ) {
    return null;
  }
  const { low, p50, high } = alloc.scenario_views_estimate;
  if (
    !Number.isFinite(alloc.expected_cpv_inr) ||
    alloc.expected_cpv_inr < 0 ||
    !Number.isFinite(low) ||
    !Number.isFinite(p50) ||
    !Number.isFinite(high) ||
    low < 0 ||
    low > p50 ||
    p50 > high ||
    p50 <= 0
  ) {
    return null;
  }
  return alloc.expected_cpv_inr;
}

export function buildPlanComparison(
  baseline: CampaignPlanResponse | null | undefined,
  revised: CampaignPlanResponse | null | undefined,
  options?: {
    creatorsById?: Readonly<Record<string, CreatorProfile>>;
    intermediateParentMap?: Readonly<Record<string, string | null>>;
  },
): PlanComparisonOutcome {
  if (!baseline || !revised) {
    return {
      eligible: false,
      reason: "Two campaign plans are required for comparison.",
    };
  }
  if (baseline.plan_id === revised.plan_id) {
    return {
      eligible: false,
      reason: "Select two different plan revisions to inspect changes.",
    };
  }
  if (baseline.campaign_id !== revised.campaign_id) {
    return {
      eligible: false,
      reason: "Only revisions belonging to the same campaign can be compared.",
    };
  }
  if (
    baseline.status === "needs_clarification" ||
    revised.status === "needs_clarification" ||
    !baseline.allocation ||
    !revised.allocation
  ) {
    return {
      eligible: false,
      reason: "Clarification-only responses without allocations cannot be compared as spending plans.",
    };
  }

  const baseAlloc = baseline.allocation;
  const revAlloc = revised.allocation;
  const baseMap = new Map(baseAlloc.allocations.map((a) => [a.creator_id, a]));
  const revMap = new Map(revAlloc.allocations.map((a) => [a.creator_id, a]));
  const baseSkipMap = new Map(baseAlloc.skipped_candidates.map((s) => [s.creator_id, s]));
  const revSkipMap = new Map(revAlloc.skipped_candidates.map((s) => [s.creator_id, s]));

  const creatorIds: string[] = [];
  const seen = new Set<string>();
  const addId = (id: string) => {
    if (!seen.has(id)) {
      seen.add(id);
      creatorIds.push(id);
    }
  };
  for (const item of revAlloc.allocations) addId(item.creator_id);
  for (const item of baseAlloc.allocations) addId(item.creator_id);

  const resolveAlias = (id: string): string =>
    revMap.get(id)?.display_alias ??
    baseMap.get(id)?.display_alias ??
    revSkipMap.get(id)?.display_alias ??
    baseSkipMap.get(id)?.display_alias ??
    options?.creatorsById?.[id]?.display_alias ??
    id;

  const creatorChanges: CreatorAllocationChangeRow[] = creatorIds.map((id) => {
    const origItem = baseMap.get(id);
    const revItem = revMap.get(id);
    const revSkip = revSkipMap.get(id);
    const category = classifyCreatorChange(origItem, revItem);
    const origPosts = origItem?.posts_allocated ?? 0;
    const revPosts = revItem?.posts_allocated ?? 0;
    const origCost = origItem?.total_cost_inr ?? 0;
    const revCost = revItem?.total_cost_inr ?? 0;

    return {
      creator_id: id,
      display_alias: resolveAlias(id),
      category,
      explicitly_excluded:
        category === "no_longer_selected" &&
        isExplicitExclusion(id, revSkip, revised.disagreements),
      original_posts: origPosts,
      revised_posts: revPosts,
      delta_posts: revPosts - origPosts,
      original_cost_inr: origCost,
      revised_cost_inr: revCost,
      delta_cost_inr: revCost - origCost,
      original_share_pct: origItem ? origItem.share_of_budget_pct : null,
      revised_share_pct: revItem ? revItem.share_of_budget_pct : null,
      original_reason: origItem?.selection_reason ?? null,
      revised_reason: revItem?.selection_reason ?? null,
      revised_skipped_reason: revSkip?.reason ?? null,
    };
  });

  const basePostsTotal = baseAlloc.allocations.reduce((sum, a) => sum + a.posts_allocated, 0);
  const revPostsTotal = revAlloc.allocations.reduce((sum, a) => sum + a.posts_allocated, 0);

  const baseSpec = buildSpecialistAssessmentViewModel(baseline, options?.creatorsById);
  const revSpec = buildSpecialistAssessmentViewModel(revised, options?.creatorsById);

  const baseRecLookup = new Map<string, Verdict>();
  for (const rec of baseline.agent_recommendations) {
    baseRecLookup.set(`${rec.creator_id}::${rec.agent}`, rec.verdict);
  }
  const revRecLookup = new Map<string, Verdict>();
  for (const rec of revised.agent_recommendations) {
    revRecLookup.set(`${rec.creator_id}::${rec.agent}`, rec.verdict);
  }

  const allSpecCreatorIds = Array.from(
    new Set([...baseSpec.creators.map((c) => c.creator_id), ...revSpec.creators.map((c) => c.creator_id)]),
  );
  const verdictShifts: SpecialistVerdictShift[] = [];
  for (const cid of allSpecCreatorIds) {
    for (const agent of SPECIALIST_AGENTS) {
      const bVerdict = baseRecLookup.get(`${cid}::${agent}`) ?? null;
      const rVerdict = revRecLookup.get(`${cid}::${agent}`) ?? null;
      if (bVerdict !== rVerdict) {
        verdictShifts.push({
          creator_id: cid,
          display_alias: resolveAlias(cid),
          agent,
          baseline_verdict: bVerdict,
          revised_verdict: rVerdict,
        });
      }
    }
  }

  const disSignature = (d: DisagreementRecord) =>
    `${d.creator_id}::${[...d.agents_involved].sort().join(",")}::${d.impact_on_plan}`;
  const baseDisSet = new Set(baseline.disagreements.map(disSignature));
  const revDisSet = new Set(revised.disagreements.map(disSignature));
  const disagreementItems: DisagreementChangeItem[] = [];

  revised.disagreements.forEach((d, idx) => {
    const sig = disSignature(d);
    disagreementItems.push({
      key: `rev-${d.creator_id}-${idx}`,
      creator_id: d.creator_id,
      display_alias: resolveAlias(d.creator_id),
      status: baseDisSet.has(sig) ? "persisted" : "new",
      record: d,
    });
  });
  baseline.disagreements.forEach((d, idx) => {
    const sig = disSignature(d);
    if (!revDisSet.has(sig)) {
      disagreementItems.push({
        key: `base-${d.creator_id}-${idx}`,
        creator_id: d.creator_id,
        display_alias: resolveAlias(d.creator_id),
        status: "no_longer_present",
        record: d,
      });
    }
  });

  const baseTradeSet = new Set(baseAlloc.tradeoffs);
  const revTradeSet = new Set(revAlloc.tradeoffs);
  const newlySkipped = revAlloc.skipped_candidates.filter((s) => !baseSkipMap.has(s.creator_id));

  return {
    eligible: true,
    baseline,
    revised,
    lineageLabel: resolveLineageLabel(baseline, revised, options?.intermediateParentMap),
    compatibilityWarnings: buildCompatibilityWarnings(baseline, revised),
    budget: buildNumericDelta(baseAlloc.budget_inr, revAlloc.budget_inr),
    allocatedSpend: buildNumericDelta(baseAlloc.total_spend_inr, revAlloc.total_spend_inr),
    unallocatedBudget: buildNumericDelta(
      baseAlloc.unallocated_budget_inr,
      revAlloc.unallocated_budget_inr,
    ),
    selectedCreatorCount: {
      original: baseAlloc.allocations.length,
      revised: revAlloc.allocations.length,
      delta: revAlloc.allocations.length - baseAlloc.allocations.length,
    },
    totalPostsAllocated: {
      original: basePostsTotal,
      revised: revPostsTotal,
      delta: revPostsTotal - basePostsTotal,
    },
    scenarioViews: {
      low: buildNumericDelta(
        baseAlloc.scenario_views_estimate.low,
        revAlloc.scenario_views_estimate.low,
      ),
      p50: buildNumericDelta(
        baseAlloc.scenario_views_estimate.p50,
        revAlloc.scenario_views_estimate.p50,
      ),
      high: buildNumericDelta(
        baseAlloc.scenario_views_estimate.high,
        revAlloc.scenario_views_estimate.high,
      ),
      baselineCalibrated: baseAlloc.scenario_views_estimate.is_calibrated_campaign_interval,
      revisedCalibrated: revAlloc.scenario_views_estimate.is_calibrated_campaign_interval,
      note: revAlloc.scenario_views_estimate.note,
    },
    predictedCpvInr: buildNumericDelta(
      effectiveScenarioCpv(baseline),
      effectiveScenarioCpv(revised),
    ),
    creatorChanges,
    constraintsComparison: {
      baselineObjective: baseline.interpreted_goal?.objective ?? null,
      revisedObjective: revised.interpreted_goal?.objective ?? null,
      baselineObjectiveUsed: baseAlloc.objective_used,
      revisedObjectiveUsed: revAlloc.objective_used,
      baselineOptimizerStatus: baseAlloc.optimizer_status,
      revisedOptimizerStatus: revAlloc.optimizer_status,
      baselineSkippedCount: baseAlloc.skipped_candidates.length,
      revisedSkippedCount: revAlloc.skipped_candidates.length,
      newlySkipped,
    },
    specialistChanges: {
      baselineDisagreementCount: baseline.disagreements.length,
      revisedDisagreementCount: revised.disagreements.length,
      baselineReviewFlaggedCount: baseSpec.review_flagged_creator_count,
      revisedReviewFlaggedCount: revSpec.review_flagged_creator_count,
      disagreementItems,
      verdictShifts,
    },
    tradeoffs: {
      baselineTradeoffs: baseAlloc.tradeoffs,
      revisedTradeoffs: revAlloc.tradeoffs,
      addedTradeoffs: revAlloc.tradeoffs.filter((t) => !baseTradeSet.has(t)),
      removedTradeoffs: baseAlloc.tradeoffs.filter((t) => !revTradeSet.has(t)),
      revisedWhyThisPlan: revised.plan_explanation?.why_this_plan ?? [],
      revisedWhatCouldProveItWrong: revised.plan_explanation?.what_could_prove_it_wrong ?? [],
    },
  };
}
