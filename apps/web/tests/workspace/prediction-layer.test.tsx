import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import {
  CampaignPerformanceOverview,
  CampaignWorkspace,
  CreatorPredictionComparison,
  PredictionDetailsDrawer,
} from "@/components/workspace";
import {
  buildCampaignPredictionViewModel,
  classifyInterval,
} from "@/lib/prediction-adapter";
import type { CampaignPlanResponse, CreatorProfile } from "@/types/contracts";

const basePlan = campaignPlanExample as CampaignPlanResponse;

const creatorProfileOne: CreatorProfile = {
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
};

function buildMultiCreatorEdgePlan(): CampaignPlanResponse {
  return {
    ...basePlan,
    plan_id: "plan_phase5_edge",
    allocation: {
      ...basePlan.allocation!,
      expected_cpv_inr: null,
      scenario_views_estimate: {
        low: 70_000,
        p50: 99_500,
        high: 135_000,
        is_calibrated_campaign_interval: false,
        note: "Sum of creator-level intervals is a scenario estimate, not a calibrated campaign interval.",
      },
      allocations: [
        {
          creator_id: "cr_valid",
          display_alias: "Creator B (Valid Range)",
          posts_allocated: 2,
          unit_price_inr: 100_000,
          total_cost_inr: 200_000,
          price_is_simulated: true,
          expected_views: { low: 40_000, p50: 65_000, high: 100_000 },
          expected_engagement_rate: 0.048,
          share_of_budget_pct: 40,
          selection_reason: "Balanced cost efficiency across 2 posts.",
        },
        {
          creator_id: "cr_collapsed",
          display_alias: "Creator C (Equal Bounds)",
          posts_allocated: 1,
          unit_price_inr: 80_000,
          total_cost_inr: 80_000,
          price_is_simulated: true,
          expected_views: { low: 30_000, p50: 30_000, high: 30_000 },
          expected_engagement_rate: null,
          share_of_budget_pct: 20,
          selection_reason: "Single-point forecast.",
        },
        {
          creator_id: "cr_zero",
          display_alias: "Creator D (Zero Baseline)",
          posts_allocated: 1,
          unit_price_inr: 50_000,
          total_cost_inr: 50_000,
          price_is_simulated: true,
          expected_views: { low: 0, p50: 0, high: 0 },
          expected_engagement_rate: null,
          share_of_budget_pct: 10,
          selection_reason: "Zero-baseline edge test.",
        },
        {
          creator_id: "cr_invalid",
          display_alias: "Creator E (Invalid Ordering)",
          posts_allocated: 1,
          unit_price_inr: 40_000,
          total_cost_inr: 40_000,
          price_is_simulated: true,
          expected_views: { low: 90_000, p50: 50_000, high: 60_000 },
          expected_engagement_rate: null,
          share_of_budget_pct: 10,
          selection_reason: "Tests invalid interval ordering.",
        },
      ],
    },
    agent_recommendations: [
      {
        creator_id: "cr_valid",
        agent: "influencer_intel",
        verdict: "back",
        score: 0.81,
        confidence_level: "high",
        summary: "Strong predicted views across 2 posts.",
        evidence: [
          {
            metric_name: "historical_recent_avg_views",
            value: 31_000,
            unit: "views",
            source: "simulated",
          },
          {
            metric_name: "historical_median_views",
            value: 29_500,
            unit: "views",
            source: "simulated",
          },
          {
            metric_name: "predicted_cpv_inr",
            value: 2.95,
            unit: "INR/view",
            source: "mock_stub",
          },
          {
            metric_name: "sample_size_posts",
            value: 14,
            unit: "posts",
            source: "simulated",
          },
          {
            metric_name: "performance_consistency",
            value: "consistent",
            unit: "label",
            source: "simulated",
          },
          {
            metric_name: "topic_overlap",
            value: 0.75,
            unit: "rate",
            source: "simulated",
          },
        ],
        is_mock: true,
      },
      {
        creator_id: "cr_collapsed",
        agent: "influencer_intel",
        verdict: "back",
        score: 0.6,
        confidence_level: "medium",
        summary: "Collapsed prediction bounds with large 1-post historical baseline.",
        evidence: [
          {
            metric_name: "historical_recent_avg_views",
            value: 250_000,
            unit: "views",
            source: "simulated",
          },
          {
            metric_name: "sample_size_posts",
            value: 10,
            unit: "posts",
            source: "simulated",
          },
        ],
        is_mock: true,
      },
      {
        creator_id: "cr_zero",
        agent: "influencer_intel",
        verdict: "caution",
        score: 0.2,
        confidence_level: "low",
        summary: "Zero-history creator with 0 historical posts.",
        evidence: [
          {
            metric_name: "historical_recent_avg_views",
            value: 0,
            unit: "views",
            source: "simulated",
          },
          {
            metric_name: "historical_median_views",
            value: 0,
            unit: "views",
            source: "simulated",
          },
          {
            metric_name: "predicted_cpv_inr",
            value: "null",
            unit: "status",
            source: "mock_stub",
          },
          {
            metric_name: "sample_size_posts",
            value: 0,
            unit: "posts",
            source: "simulated",
          },
        ],
        is_mock: true,
      },
    ],
  };
}

describe("prediction-adapter", () => {
  it("classifies valid, collapsed, zero, invalid, and missing intervals without reordering bounds", () => {
    expect(classifyInterval({ low: 100, p50: 200, high: 350 })).toBe("valid");
    expect(classifyInterval({ low: 200, p50: 200, high: 200 })).toBe("collapsed");
    expect(classifyInterval({ low: 0, p50: 0, high: 0 })).toBe("zero");
    expect(classifyInterval({ low: 500, p50: 200, high: 300 })).toBe("invalid");
    expect(classifyInterval({ low: 100, p50: 250, high: 200 })).toBe("invalid");
    expect(classifyInterval({ low: -1, p50: 100, high: 200 })).toBe("invalid");
    expect(classifyInterval({ low: Number.NaN, p50: 100, high: 200 })).toBe("missing");
    expect(classifyInterval(null)).toBe("missing");
  });

  it("extracts authoritative predictions, isolates shared scale from 1-post baselines, and flags zero-history creators", () => {
    const edgePlan = buildMultiCreatorEdgePlan();
    const vm = buildCampaignPredictionViewModel(edgePlan);

    // 1-post baseline (250,000 on cr_collapsed) must NOT inflate the allocated-post chart scale (100,000)
    expect(vm.scale_max_high).toBe(100_000);
    expect(vm.expected_cpv_inr).toBeNull();
    expect(vm.is_calibrated_campaign_interval).toBe(false);
    expect(vm.has_per_post_contract_fields).toBe(false);

    const validCreator = vm.creator_predictions.find((c) => c.creator_id === "cr_valid")!;
    expect(validCreator.allocation_scope_label).toBe("2 allocated posts");
    expect(validCreator.baseline_scope_label).toBe("1 post · pre-campaign history");
    expect(validCreator.baseline_recent_avg_views).toBe(31_000);
    expect(validCreator.predicted_cpv_inr).toBe(2.95);
    expect(validCreator.confidence_level).toBe("high");

    const zeroCreator = vm.creator_predictions.find((c) => c.creator_id === "cr_zero")!;
    expect(zeroCreator.interval_state).toBe("zero");
    expect(zeroCreator.has_no_historical_posts).toBe(true);
    expect(zeroCreator.baseline_is_zero).toBe(false);
    expect(zeroCreator.predicted_cpv_inr).toBeNull();
    expect(zeroCreator.confidence_level).toBe("low");

    const invalidCreator = vm.creator_predictions.find((c) => c.creator_id === "cr_invalid")!;
    expect(invalidCreator.interval_state).toBe("invalid");
    expect(invalidCreator.expected_views.low).toBe(90_000);
    expect(invalidCreator.expected_views.p50).toBe(50_000);
  });
});

describe("Phase 5 prediction visualization components", () => {
  it("renders campaign overview with Central scenario (sum of p50), explicit units, disclaimer, and null CPV as Unavailable", () => {
    const vm = buildCampaignPredictionViewModel(buildMultiCreatorEdgePlan());
    render(<CampaignPerformanceOverview predictionModel={vm} />);

    expect(screen.getByText("Campaign prediction overview")).toBeInTheDocument();
    expect(screen.getByText("Central scenario (sum of p50)")).toBeInTheDocument();
    expect(screen.queryByText("Median prediction (p50)")).not.toBeInTheDocument();
    expect(screen.getByText(/70,000/)).toBeInTheDocument();
    expect(screen.getByText(/99,500/)).toBeInTheDocument();
    expect(screen.getByText(/1,35,000/)).toBeInTheDocument();
    expect(screen.getByText("Campaign predicted CPV")).toBeInTheDocument();
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
    expect(
      screen.getByText("Unavailable when predicted views are zero or missing"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Uncalibrated scenario range — not a calibrated probability interval"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Mock ML · mock_stub 0\.1\.0-stub/)).toBeInTheDocument();
    expect(screen.getByText("Simulated creators")).toBeInTheDocument();
  });

  it("renders CreatorPredictionComparison without baseline chart markers, preserves shared scale across rows, and aligns Inspect details", () => {
    const vm = buildCampaignPredictionViewModel(buildMultiCreatorEdgePlan());
    const onSelect = vi.fn();
    const onInspect = vi.fn();

    render(
      <CreatorPredictionComparison
        predictionModel={vm}
        selectedCreatorId="cr_valid"
        onSelectCreator={onSelect}
        onInspectCreator={onInspect}
      />,
    );

    // Shared 0-based scale badge & no single-post baseline marker in chart legend
    expect(screen.getByText(/Shared 0-based scale · 0 to 1L views/i)).toBeInTheDocument();
    expect(screen.queryByText("1-post recent avg baseline")).not.toBeInTheDocument();

    // Shared zero-based scale bar rendered consistently across valid, collapsed, and zero rows (3 img bars)
    expect(screen.getAllByRole("img")).toHaveLength(3);

    // Categorical confidence only, never percentage probabilities
    expect(screen.getByText("Confidence: High")).toBeInTheDocument();
    expect(screen.getByText("Confidence: Medium")).toBeInTheDocument();
    expect(screen.getByText("Confidence: Low")).toBeInTheDocument();
    expect(screen.getByText("Confidence: Unavailable")).toBeInTheDocument();

    // Zero-history creator communicates no historical posts rather than measured 0 views
    expect(
      screen.getByText("0 predicted views across low, p50, and high (1 allocated post)."),
    ).toBeInTheDocument();
    expect(screen.getByText("No historical posts")).toBeInTheDocument();
    expect(
      screen.getByText("0 historical posts · not compared to forecast"),
    ).toBeInTheDocument();

    // Invalid ordering rendered honestly with warning, without reordering
    expect(
      screen.getByText(
        /Invalid interval bounds returned \(low 90,000, p50 50,000, high 60,000 views\)/,
      ),
    ).toBeInTheDocument();

    // Inspect details button renders icon directly in Button flex row alongside label span
    const inspectBtn = screen.getByRole("button", {
      name: "Inspect prediction details for Creator B (cr_valid)",
    });
    expect(inspectBtn.querySelector("svg")?.parentElement).toBe(inspectBtn);
    fireEvent.click(inspectBtn);
    expect(onInspect).toHaveBeenCalledWith("cr_valid");
  });

  it("opens PredictionDetailsDrawer for zero-history creator preserving raw values cleanly and closes via Escape", () => {
    const vm = buildCampaignPredictionViewModel(buildMultiCreatorEdgePlan());
    const zeroCreator = vm.creator_predictions.find((c) => c.creator_id === "cr_zero")!;
    const onOpenChange = vi.fn();

    render(
      <PredictionDetailsDrawer
        open
        onOpenChange={onOpenChange}
        predictionModel={vm}
        creator={zeroCreator}
      />,
    );

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Creator D (Zero Baseline)")).toBeInTheDocument();
    expect(within(dialog).getByText("No historical posts available")).toBeInTheDocument();
    expect(within(dialog).getAllByText("No historical posts").length).toBe(2);
    expect(within(dialog).getByText(/0 views \/ 0 views/)).toBeInTheDocument();
    expect(within(dialog).getByText("0 posts")).toBeInTheDocument();
    expect(within(dialog).getByText("Demo placeholder estimate")).toBeInTheDocument();
    expect(within(dialog).getAllByText("Unavailable").length).toBeGreaterThanOrEqual(2);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("integrates overview, comparison, allocation table, and drawer inside CampaignWorkspace and resets selection on plan change", () => {
    const { rerender } = render(
      <CampaignWorkspace
        plan={basePlan}
        originalBrief="Launching sunscreen for college students."
        verifyStatus="idle"
        creatorsById={{ cr_001: creatorProfileOne }}
        onVerifyPlan={vi.fn()}
        onEditBrief={vi.fn()}
        onStartNewBrief={vi.fn()}
      />,
    );

    // Phase 4 objective readability improvement without losing raw enum semantics
    expect(screen.getByText("Objective: Maximize reach (views)")).toBeInTheDocument();

    // Synchronized inspection from comparison or allocation table opens PredictionDetailsDrawer
    fireEvent.click(
      screen.getByRole("button", {
        name: "Inspect prediction details for Creator A (cr_001)",
      }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Allocated forecast (2 allocated posts)")).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Historical avg baseline \(1 post, last 5 posts\)/),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("48,500 views")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Also verify allocation table Inspect button opens drawer
    fireEvent.click(
      screen.getAllByRole("button", {
        name: "Inspect forecast details for Creator A (cr_001)",
      })[0]!,
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Changing plan_id cleanly resets selection & closes drawer
    rerender(
      <CampaignWorkspace
        plan={{ ...basePlan, plan_id: "plan_02_revised" }}
        originalBrief="Revised brief."
        verifyStatus="idle"
        creatorsById={{ cr_001: creatorProfileOne }}
        onVerifyPlan={vi.fn()}
        onEditBrief={vi.fn()}
        onStartNewBrief={vi.fn()}
      />,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
