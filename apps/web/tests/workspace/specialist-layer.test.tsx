import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import {
  AgentDisagreementsSection,
  CampaignWorkspace,
  CreatorSpecialistMatrix,
  DEFAULT_SPECIALIST_FILTERS,
  SpecialistEvidenceDrawer,
  SpecialistOverview,
} from "@/components/workspace";
import {
  buildSpecialistAssessmentViewModel,
  formatAgentProvenanceSummary,
  formatEvidenceItem,
  formatImpactMeta,
  formatVerdictMeta,
} from "@/lib/specialist-adapter";
import type { CampaignPlanResponse, CreatorProfile } from "@/types/contracts";

const basePlan = campaignPlanExample as CampaignPlanResponse;

const creatorProfiles: Readonly<Record<string, CreatorProfile>> = {
  cr_001: {
    creator_id: "cr_001",
    display_alias: "Creator A (Skincare Tutorials)",
    platform: "youtube",
    primary_topics: ["skincare", "sunscreen"],
    follower_count: null,
    follower_count_is_post_hoc: true,
    price_per_post_inr: 150_000,
    price_is_simulated: true,
    data_source: "simulated",
    history_summary: {
      post_count: 18,
      date_start: "2025-12-01",
      date_end: "2026-05-20",
      median_views: 46_000,
      avg_views_recent_k: 48_500,
      recent_k_used: 5,
      median_engagement_rate: 0.052,
    },
    recent_posts: [],
  },
  cr_006: {
    creator_id: "cr_006",
    display_alias: "Creator F (Mega Lifestyle)",
    platform: "instagram",
    primary_topics: ["lifestyle"],
    follower_count: 1_200_000,
    follower_count_is_post_hoc: true,
    price_per_post_inr: 650_000,
    price_is_simulated: true,
    data_source: "simulated",
    history_summary: {
      post_count: 30,
      date_start: "2025-11-01",
      date_end: "2026-05-20",
      median_views: 115_000,
      avg_views_recent_k: 120_000,
      recent_k_used: 5,
      median_engagement_rate: 0.011,
    },
    recent_posts: [],
  },
};

function buildPhase6FixturePlan(): CampaignPlanResponse {
  return {
    ...basePlan,
    plan_id: "plan_phase6_fixture",
    allocation: {
      ...basePlan.allocation!,
      skipped_candidates: [
        {
          creator_id: "cr_006",
          display_alias: "Creator F (Mega Lifestyle)",
          reason: "Higher cost per expected view and flagged engagement spike to review.",
        },
        {
          creator_id: "cr_hold",
          display_alias: "Creator H (Hold Example)",
          reason: "Held for manual check.",
        },
      ],
    },
    agent_recommendations: [
      {
        creator_id: "cr_001",
        agent: "trend_scout",
        verdict: "needs_review",
        score: 0.5,
        confidence_level: "low",
        summary: "Topic history time series is absent or insufficient; cannot confirm trend direction.",
        evidence: [
          {
            metric_name: "topic_relevance",
            value: 0.6667,
            unit: "ratio",
            source: "simulated",
            note: "2 of 3 campaign topic(s) matched (college, sunscreen).",
          },
          {
            metric_name: "topic_trend_sunscreen",
            value: "insufficient_data",
            unit: "category",
            source: "mock_stub",
            note: "obs=0, cutoff=2026-06-01, growth_t=missing.",
          },
        ],
        is_mock: true,
      },
      {
        creator_id: "cr_001",
        agent: "influencer_intel",
        verdict: "back",
        score: 0.85,
        confidence_level: "medium",
        summary: "Strong topic overlap and predicted views efficiency.",
        evidence: [
          {
            metric_name: "historical_recent_avg_views",
            value: 48_500,
            unit: "views",
            source: "simulated",
          },
          {
            metric_name: "predicted_cpv_inr",
            value: 2.92,
            unit: "INR/view",
            source: "mock_stub",
          },
          {
            metric_name: "custom_experimental_signal",
            value: 42,
            unit: "points",
            source: "simulated",
            note: "Unknown metric fallback check.",
          },
        ],
        is_mock: true,
      },
      {
        creator_id: "cr_001",
        agent: "campaign_auditor",
        verdict: "caution",
        score: 0.72,
        confidence_level: "medium",
        summary: "Minor data-quality caveat(s) noted (post_hoc_follower_count); no extreme anomaly.",
        evidence: [
          {
            metric_name: "follower_count_is_post_hoc",
            value: true,
            unit: "boolean",
            source: "simulated",
            note: "Post-hoc follower snapshot detected.",
          },
          {
            metric_name: "sample_size_posts",
            value: 18,
            unit: "posts",
            source: "simulated",
          },
        ],
        is_mock: false,
      },
      {
        creator_id: "cr_006",
        agent: "trend_scout",
        verdict: "back",
        score: 0.75,
        confidence_level: "medium",
        summary: "1 matched topic shows rising momentum.",
        evidence: [
          {
            metric_name: "mean_topic_momentum",
            value: 0.145,
            unit: "growth_ratio",
            source: "simulated",
          },
          {
            metric_name: "mean_rolling_slope",
            value: 12.5,
            unit: "units_per_bucket",
            source: "simulated",
          },
        ],
        is_mock: false,
      },
      {
        creator_id: "cr_006",
        agent: "campaign_auditor",
        verdict: "needs_review",
        score: 0.4,
        confidence_level: "high",
        summary: "Flagged for manual review (extreme_view_spike). Checks to verify, not accusations.",
        evidence: [
          {
            metric_name: "views_max_abs_robust_z",
            value: 4.12,
            unit: "robust_z",
            source: "simulated",
          },
          {
            metric_name: "median_engagement_rate",
            value: 0.011,
            unit: "ratio",
            source: "simulated",
          },
        ],
        is_mock: false,
      },
      {
        creator_id: "cr_hold",
        agent: "campaign_auditor",
        verdict: "skip",
        score: 0.25,
        confidence_level: "low",
        summary: "Insufficient post history (0 posts) and missing engagement fields.",
        evidence: [
          {
            metric_name: "sample_size_posts",
            value: 0,
            unit: "posts",
            source: "simulated",
          },
          {
            metric_name: "historical_engagement_rate",
            value: "missing",
            unit: "status",
            source: "simulated",
          },
        ],
        is_mock: false,
      },
      {
        creator_id: "cr_006",
        agent: "campaign_auditor",
        verdict: "caution",
        score: 0.65,
        confidence_level: "medium",
        summary: "Second audit note preserved for multiple-recommendation handling.",
        evidence: [],
        is_mock: false,
      },
    ],
    disagreements: [
      {
        creator_id: "cr_006",
        agents_involved: ["trend_scout", "campaign_auditor"],
        description:
          "trend_scout rated this creator 'back' on topic momentum, while campaign_auditor returned 'needs_review'.",
        resolution: "Held out of primary allocation for manual review; original findings preserved.",
        impact_on_plan: "excluded",
      },
    ],
  };
}

describe("specialist-adapter", () => {
  it("maps verdicts, impacts, provenance, and unknown evidence items accurately without fabricating data", () => {
    expect(formatVerdictMeta("back").label).toBe("Supports selection");
    expect(formatVerdictMeta("caution").label).toBe("Caution");
    expect(formatVerdictMeta("needs_review").label).toBe("Review recommended");
    expect(formatVerdictMeta("skip").label).toBe("Hold");
    expect(formatVerdictMeta(null).label).toBe("Unavailable");

    expect(formatImpactMeta("kept_with_warning").label).toBe("Kept with warning");
    expect(formatImpactMeta("reduced_allocation").label).toBe("Reduced allocation");
    expect(formatImpactMeta("excluded").label).toBe("Excluded from allocation");

    const customEv = formatEvidenceItem(
      {
        metric_name: "custom_experimental_signal",
        value: 42,
        unit: "points",
        source: "simulated",
      },
      0,
    );
    expect(customEv.label).toBe("Custom Experimental Signal");
    expect(customEv.formatted_value).toBe("42 points");

    const zeroSample = formatEvidenceItem(
      {
        metric_name: "sample_size_posts",
        value: 0,
        unit: "posts",
        source: "simulated",
      },
      1,
    );
    expect(zeroSample.formatted_value).toBe("0 posts");

    const missingEng = formatEvidenceItem(
      {
        metric_name: "historical_engagement_rate",
        value: "missing",
        unit: "status",
        source: "simulated",
      },
      2,
    );
    expect(missingEng.formatted_value).toBe("Unavailable (missing)");

    const vm = buildSpecialistAssessmentViewModel(buildPhase6FixturePlan(), creatorProfiles);
    expect(vm.total_recommendations).toBe(7);

    const auditor = vm.agents.find((a) => a.agent === "campaign_auditor")!;
    // Campaign Auditor has is_mock=false while consuming simulated inputs: must not label as real data
    expect(auditor.has_non_mock_agent).toBe(true);
    expect(formatAgentProvenanceSummary(auditor)).toBe("Deterministic rules · simulated inputs");

    // Multiple recommendations from same agent for cr_006 are preserved
    const cr006 = vm.creators.find((c) => c.creator_id === "cr_006")!;
    expect(cr006.recommendations_by_agent.campaign_auditor).toHaveLength(2);
    expect(cr006.recommendations_by_agent.influencer_intel).toHaveLength(0);
    expect(cr006.has_disagreement).toBe(true);
  });
});

describe("Phase 6 specialist components & disagreement resolution", () => {
  it("renders all three specialist overview cards, exact verdict counts, and agent filter toggle", () => {
    const vm = buildSpecialistAssessmentViewModel(buildPhase6FixturePlan(), creatorProfiles);
    const onToggle = vi.fn();

    render(
      <SpecialistOverview
        agents={vm.agents}
        totalRecommendations={vm.total_recommendations}
        activeAgentFilter="all"
        onToggleAgentFilter={onToggle}
      />,
    );

    expect(screen.getByText("Specialist assessment")).toBeInTheDocument();
    expect(screen.getByText("7 recommendations")).toBeInTheDocument();
    expect(screen.getByText("Trend Scout")).toBeInTheDocument();
    expect(screen.getByText("Influencer Intel")).toBeInTheDocument();
    expect(screen.getByText("Campaign Auditor")).toBeInTheDocument();
    expect(screen.getByText("Deterministic rules · simulated inputs")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Filter to Campaign Auditor" }));
    expect(onToggle).toHaveBeenCalledWith("campaign_auditor");
  });

  it("renders disagreements preserving original specialist positions, backend resolution, impact, and empty state", () => {
    const vm = buildSpecialistAssessmentViewModel(buildPhase6FixturePlan(), creatorProfiles);
    const onInspect = vi.fn();

    const { rerender } = render(
      <AgentDisagreementsSection
        disagreements={vm.disagreements}
        onInspectCreatorEvidence={onInspect}
      />,
    );

    expect(screen.getByText("Agent disagreements & decision trade-offs")).toBeInTheDocument();
    expect(screen.getByText("1 disagreement")).toBeInTheDocument();
    expect(screen.getByText("Plan impact: Excluded from allocation")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Held out of primary allocation for manual review; original findings preserved.",
      ),
    ).toBeInTheDocument();
    // Original conflicting recommendations remain preserved side-by-side
    expect(screen.getByText("Supports selection")).toBeInTheDocument();
    expect(screen.getByText("Review recommended")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Inspect disagreement evidence for Creator F (cr_006)",
      }),
    );
    expect(onInspect).toHaveBeenCalledWith("cr_006");

    rerender(
      <AgentDisagreementsSection disagreements={[]} onInspectCreatorEvidence={onInspect} />,
    );
    expect(
      screen.getByText("No agent disagreements were reported for this plan."),
    ).toBeInTheDocument();
  });

  it("filters creator specialist matrix accurately and handles empty filter results with Reset filters", () => {
    const vm = buildSpecialistAssessmentViewModel(buildPhase6FixturePlan(), creatorProfiles);
    const onFiltersChange = vi.fn();

    const { rerender } = render(
      <CreatorSpecialistMatrix
        creators={vm.creators}
        filters={DEFAULT_SPECIALIST_FILTERS}
        onFiltersChange={onFiltersChange}
        selectedCreatorId={null}
        onSelectCreator={vi.fn()}
        onInspectCreatorEvidence={vi.fn()}
      />,
    );

    expect(screen.getByText("Showing 3 of 3")).toBeInTheDocument();
    // Missing Influencer Intel note for cr_006 displays Unavailable, never approval
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThanOrEqual(1);
    // Zero-based Hold verdict never uses destructive red wording
    expect(screen.getAllByText("Hold").length).toBeGreaterThanOrEqual(1);

    fireEvent.change(screen.getByLabelText("Filter by allocation status"), {
      target: { value: "skipped" },
    });
    expect(onFiltersChange).toHaveBeenCalledWith({
      ...DEFAULT_SPECIALIST_FILTERS,
      allocation: "skipped",
    });

    // Render empty filter result
    rerender(
      <CreatorSpecialistMatrix
        creators={vm.creators}
        filters={{
          allocation: "selected",
          agent: "all",
          verdict: "all",
          disagreementsOnly: true,
        }}
        onFiltersChange={onFiltersChange}
        selectedCreatorId={null}
        onSelectCreator={vi.fn()}
        onInspectCreatorEvidence={vi.fn()}
      />,
    );
    expect(screen.getByText("No creators match the current filters")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Reset filters" })[0]!);
    expect(onFiltersChange).toHaveBeenCalledWith(DEFAULT_SPECIALIST_FILTERS);
  });

  it("renders SpecialistEvidenceDrawer with insufficient trend notice, neutral audit language, technical toggle, and Escape dismissal", () => {
    const vm = buildSpecialistAssessmentViewModel(buildPhase6FixturePlan(), creatorProfiles);
    const creatorOne = vm.creators.find((c) => c.creator_id === "cr_001")!;
    const onOpenChange = vi.fn();

    render(
      <SpecialistEvidenceDrawer
        open
        onOpenChange={onOpenChange}
        creator={creatorOne}
        asOfDate={vm.as_of_date}
        onSwitchToPrediction={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Creator A (Skincare Tutorials)")).toBeInTheDocument();
    expect(
      within(dialog).getAllByText("Insufficient topic time-series observations").length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      within(dialog).getAllByText(
        /statistical signals are never presented as accusations of misconduct/i,
      ).length,
    ).toBeGreaterThanOrEqual(1);
    expect(within(dialog).getAllByText("Custom Experimental Signal").length).toBeGreaterThanOrEqual(
      1,
    );

    // Open technical disclosure
    fireEvent.click(
      within(dialog).getAllByRole("button", { name: "Technical details & provenance" })[0]!,
    );
    expect(within(dialog).getAllByText(/topic_relevance/).length).toBeGreaterThanOrEqual(1);

    // Escape closes cleanly
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("coordinates drawers without focus conflicts and resets filters/drawers when plan changes inside CampaignWorkspace", () => {
    const fixturePlan = buildPhase6FixturePlan();
    const { rerender } = render(
      <CampaignWorkspace
        plan={fixturePlan}
        originalBrief="Launching sunscreen for college students."
        verifyStatus="idle"
        creatorsById={creatorProfiles}
        onVerifyPlan={vi.fn()}
        onEditBrief={vi.fn()}
        onStartNewBrief={vi.fn()}
      />,
    );

    // Top disagreement summary alert is visible near DecisionOverview
    expect(screen.getByText("1 specialist disagreement recorded")).toBeInTheDocument();

    // Open specialist evidence drawer from disagreements section
    fireEvent.click(
      screen.getByRole("button", {
        name: "Inspect disagreement evidence for Creator F (cr_006)",
      }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Recorded disagreements (1)")).toBeInTheDocument();

    // Switch to allocated creator prediction drawer seamlessly (single active dialog)
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Inspect prediction details for Creator A (cr_001)" }),
    );
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByText("Allocated forecast (2 allocated posts)")).toBeInTheDocument();

    // Plan change closes active drawer & resets filters cleanly
    rerender(
      <CampaignWorkspace
        plan={{ ...fixturePlan, plan_id: "plan_phase6_next", disagreements: [] }}
        originalBrief="Revised brief."
        verifyStatus="idle"
        creatorsById={creatorProfiles}
        onVerifyPlan={vi.fn()}
        onEditBrief={vi.fn()}
        onStartNewBrief={vi.fn()}
      />,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.getByText("No agent disagreements were reported for this plan."),
    ).toBeInTheDocument();
  });
});
