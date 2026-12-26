import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import { CampaignIntake } from "@/components/campaign/campaign-intake";
import { PlanApprovalDialog } from "@/components/workspace";
import { useCampaignIntake, type IntakeServices } from "@/lib/hooks/use-campaign-intake";
import { buildCampaignPredictionViewModel } from "@/lib/prediction-adapter";
import { describePlanProvenance } from "@/lib/provenance";
import { formatEvidenceItem } from "@/lib/specialist-adapter";
import type {
  CampaignPlanResponse,
  CreatorListResponse,
  CreatorProfile,
  HealthResponse,
} from "@/types/contracts";

const basePlan = campaignPlanExample as CampaignPlanResponse;

const healthRealMlMockLlm: HealthResponse = {
  status: "ok",
  schema_version: "1.0.0",
  ml_mode: "live",
  llm_mode: "mock",
  optimizer_mode: "ortools",
  creator_data_source: "simulated",
};

const emptyCatalog: CreatorListResponse = {
  total_count: 0,
  contains_simulated_data: true,
  creators: [],
};

const simulatedCreatorProfile: CreatorProfile = {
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
    median_views: 48_000,
    avg_views_recent_k: 48_500,
    recent_k_used: 5,
    median_engagement_rate: 0.052,
  },
  recent_posts: [],
};

function makeEmptyAllocationPlan(overrides: Partial<CampaignPlanResponse> = {}): CampaignPlanResponse {
  return {
    ...basePlan,
    plan_id: "plan_empty_100",
    status: "draft",
    allocation: {
      optimizer_status: "optimal",
      objective_used: "maximize_risk_adjusted_views",
      budget_inr: 100,
      total_spend_inr: 0,
      unallocated_budget_inr: 100,
      scenario_views_estimate: {
        low: 0,
        p50: 0,
        high: 0,
        is_calibrated_campaign_interval: false,
        note: "Sum of creator-level intervals is a scenario estimate, not a statistically calibrated campaign-level 80% interval.",
      },
      expected_cpv_inr: null,
      allocations: [],
      skipped_candidates: [
        {
          creator_id: "cr_001",
          display_alias: "Creator A (Skincare Tutorials)",
          reason: "Unit price exceeds campaign budget.",
        },
      ],
      tradeoffs: ["Left ₹100 unallocated because no additional eligible post fit active constraints."],
    },
    agent_recommendations: [],
    disagreements: [],
    plan_explanation: {
      headline: "Mock draft plan allocates ₹0 of ₹100 (0 creator(s)).",
      why_this_plan: [
        "Allocated ₹0 of ₹100 across 0 creator(s) using deterministic mock heuristic.",
      ],
      what_could_prove_it_wrong: ["Creator pricing and profiles are synthetic placeholders."],
      simulated_data_notice:
        "CONTAINS SIMULATED DATA: Creator profiles/prices are synthetic, and LLM parsing/explanations are mocked.",
    },
    ...overrides,
  };
}

describe("Phase 10B — Post-Merge Integration Corrections", () => {
  it("blocks approval on optimal empty allocations in both UI and hook handler while allowing refinement", async () => {
    const emptyPlan = makeEmptyAllocationPlan({
      metadata: {
        ml_model_name: "catboost_quantile_log1p",
        ml_model_version: "1.0.0",
        ml_is_mock: false,
        llm_provider: "mock_stub",
        llm_is_mock: true,
        data_contains_simulated_fields: true,
      },
    });
    const refinedPlan: CampaignPlanResponse = {
      ...basePlan,
      plan_id: "plan_refined_non_empty",
      parent_plan_id: emptyPlan.plan_id,
      status: "draft",
    };
    const approvedPlan: CampaignPlanResponse = {
      ...refinedPlan,
      status: "approved",
      approved_at: "2026-12-25T14:00:00Z",
    };

    const approveSpy = vi.fn().mockResolvedValue({ ok: true, data: approvedPlan, status: 200 });
    const refineSpy = vi.fn().mockResolvedValue({ ok: true, data: refinedPlan, status: 200 });

    const services: IntakeServices = {
      isConfigured: () => true,
      getHealth: vi.fn().mockResolvedValue({ ok: true, data: healthRealMlMockLlm, status: 200 }),
      listCreators: vi.fn().mockResolvedValue({ ok: true, data: emptyCatalog, status: 200 }),
      createPlan: vi.fn().mockResolvedValue({ ok: true, data: emptyPlan, status: 200 }),
      clarifyPlan: vi.fn(),
      getPlan: vi.fn().mockResolvedValue({ ok: true, data: emptyPlan, status: 200 }),
      refinePlan: refineSpy,
      approvePlan: approveSpy,
    };

    // 1. Hook-level safeguard: calling approveCurrentPlan directly cannot invoke approvePlan API
    const { result } = renderHook(() =>
      useCampaignIntake({
        services,
        initialPlan: emptyPlan,
        initialBrief: "Sunscreen ₹100",
      }),
    );

    await waitFor(() => {
      expect(result.current.isBackendAvailable).toBe(true);
    });

    let approvedEmpty = true;
    await act(async () => {
      approvedEmpty = await result.current.approveCurrentPlan(emptyPlan.plan_id);
    });
    expect(approvedEmpty).toBe(false);
    expect(approveSpy).not.toHaveBeenCalled();
    expect(result.current.approvalError?.message).toMatch(/zero allocated creator posts/i);

    // 2. UI safeguard: Approve button is disabled, optimal status preserved, refinement succeeds
    render(
      <CampaignIntake
        services={services}
        initialPlan={emptyPlan}
        initialBrief="Sunscreen ₹100"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Connected · ML: live/i)).toBeInTheDocument();
    });

    expect(
      screen.getByText(/No creator posts could be allocated \(optimizer status: optimal\)/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/valid optimizer outcome rather than a solver crash/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Predicted views and campaign CPV are omitted because 0 creator posts/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Unit price exceeds campaign budget.").length).toBeGreaterThanOrEqual(1);

    const disabledApproveBtn = screen.getByRole("button", { name: "Approve plan" });
    expect(disabledApproveBtn).toBeDisabled();

    // Refine budget to ₹6,00,000 -> plan becomes approvable
    const refineInput = screen.getByLabelText("Refinement instruction");
    fireEvent.change(refineInput, { target: { value: "Increase budget to ₹6,00,000" } });
    fireEvent.click(screen.getByRole("button", { name: "Update plan" }));

    await waitFor(() => {
      expect(refineSpy).toHaveBeenCalledTimes(1);
      expect(screen.getAllByText(refinedPlan.plan_id).length).toBeGreaterThanOrEqual(1);
    });

    const enabledApproveButtons = screen.getAllByRole("button", { name: "Approve plan" });
    expect(enabledApproveButtons[0]).toBeEnabled();
    fireEvent.click(enabledApproveButtons[0]!);

    const dialog = screen.getByRole("dialog");
    const confirmBtn = within(dialog).getByRole("button", { name: "Confirm approval" });
    expect(confirmBtn).toBeEnabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledTimes(1);
      expect(approveSpy).toHaveBeenCalledWith(refinedPlan.plan_id, {}, expect.any(Object));
    });
  });

  it("disables Confirm approval in PlanApprovalDialog if passed an empty allocation", () => {
    const emptyPlan = makeEmptyAllocationPlan();
    render(
      <PlanApprovalDialog
        open
        onOpenChange={vi.fn()}
        plan={emptyPlan}
        isApproving={false}
        approvalError={null}
        hasUnsubmittedRefinements={false}
        reviewFlaggedCreatorCount={0}
        onConfirmApprove={vi.fn()}
        onCheckSavedStatus={vi.fn()}
      />,
    );

    expect(screen.getByText("Cannot approve an empty allocation")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm approval" })).toBeDisabled();
  });

  it("renders null engagement predictions as Unavailable, preserves numeric 0%, and warns on engagement objectives", async () => {
    // Specialist normalization: string sentinel "null" vs numeric 0
    const normalizedNull = formatEvidenceItem(
      { metric_name: "predicted_engagement_rate", value: "null", unit: "status", source: "trained_model" },
      0,
    );
    const normalizedZero = formatEvidenceItem(
      { metric_name: "predicted_engagement_rate", value: 0, unit: "ratio", source: "trained_model" },
      1,
    );
    expect(normalizedNull.formatted_value).toBe("Unavailable");
    expect(normalizedNull.is_missing_or_insufficient).toBe(true);
    expect(normalizedZero.formatted_value).toBe("0.00%");
    expect(normalizedZero.is_missing_or_insufficient).toBe(false);

    const engNullPlan: CampaignPlanResponse = {
      ...basePlan,
      plan_id: "plan_eng_null_01",
      interpreted_goal: {
        ...basePlan.interpreted_goal!,
        objective: "engagement",
      },
      allocation: {
        ...basePlan.allocation!,
        objective_used: "maximize_engagement",
        allocations: [
          {
            ...basePlan.allocation!.allocations[0]!,
            creator_id: "cr_001",
            expected_engagement_rate: null,
          },
          {
            ...basePlan.allocation!.allocations[0]!,
            creator_id: "cr_002",
            display_alias: "Creator B (Dermatology Explainers)",
            expected_engagement_rate: 0,
            share_of_budget_pct: 25,
          },
        ],
      },
    };

    // When all allocated creators have null engagement rate
    const allNullPlan: CampaignPlanResponse = {
      ...engNullPlan,
      allocation: {
        ...engNullPlan.allocation!,
        allocations: [engNullPlan.allocation!.allocations[0]!],
      },
    };

    const services: IntakeServices = {
      isConfigured: () => true,
      getHealth: vi.fn().mockResolvedValue({ ok: true, data: healthRealMlMockLlm, status: 200 }),
      listCreators: vi.fn().mockResolvedValue({ ok: true, data: emptyCatalog, status: 200 }),
      createPlan: vi.fn(),
      clarifyPlan: vi.fn(),
      getPlan: vi.fn().mockResolvedValue({ ok: true, data: allNullPlan, status: 200 }),
      refinePlan: vi.fn(),
      approvePlan: vi.fn(),
    };

    const { unmount } = render(
      <CampaignIntake
        services={services}
        initialPlan={allNullPlan}
        initialBrief="Maximize audience engagement"
      />,
    );

    expect(screen.getByText("Objective: Maximize engagement")).toBeInTheDocument();
    expect(screen.getByText("Optimizer: Maximize engagement")).toBeInTheDocument();
    expect(screen.getByText("Engagement predictions unavailable for this objective")).toBeInTheDocument();
    expect(screen.getByText("Post-level engagement predictions unavailable")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Inspect prediction details for Creator A (cr_001)" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Expected engagement rate (allocated scope)").nextElementSibling).toHaveTextContent("Unavailable");
    expect(within(dialog).queryByText("0.0%")).not.toBeInTheDocument();

    unmount();

    // Verify numeric 0 stays "0.0%" when backend returns 0
    render(
      <CampaignIntake
        services={services}
        initialPlan={engNullPlan}
        initialBrief="Mixed null and zero engagement"
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Inspect prediction details for Creator B (cr_002)" }),
    );
    const dialogZero = screen.getByRole("dialog");
    expect(within(dialogZero).getByText("Expected engagement rate (allocated scope)").nextElementSibling).toHaveTextContent("0.0%");
  });

  it("distinguishes simulated catalog stats from ML sample_size_posts=0 and explains identical real-ML cold-start forecasts", async () => {
    const realColdStartPlan: CampaignPlanResponse = {
      ...basePlan,
      plan_id: "plan_real_cold_start",
      metadata: {
        ml_model_name: "catboost_quantile_log1p",
        ml_model_version: "1.0.0",
        ml_is_mock: false,
        llm_provider: "mock_stub",
        llm_is_mock: true,
        data_contains_simulated_fields: true,
      },
      allocation: {
        ...basePlan.allocation!,
        budget_inr: 1_000_000,
        total_spend_inr: 550_000,
        unallocated_budget_inr: 450_000,
        expected_cpv_inr: 2.47,
        scenario_views_estimate: {
          low: 19_260,
          p50: 222_930,
          high: 2_271_363,
          is_calibrated_campaign_interval: false,
          note: "Sum of creator-level intervals is a scenario estimate, not a statistically calibrated campaign-level 80% interval.",
        },
        allocations: [
          {
            creator_id: "cr_001",
            display_alias: "Creator A (Skincare Tutorials)",
            posts_allocated: 2,
            unit_price_inr: 150_000,
            total_cost_inr: 300_000,
            price_is_simulated: true,
            expected_views: { low: 12_840, p50: 148_620, high: 1_514_242 },
            expected_engagement_rate: null,
            share_of_budget_pct: 30,
            selection_reason: "Selected by OR-Tools.",
          },
          {
            creator_id: "cr_002",
            display_alias: "Creator B (Dermatology Explainers)",
            posts_allocated: 1,
            unit_price_inr: 250_000,
            total_cost_inr: 250_000,
            price_is_simulated: true,
            expected_views: { low: 6_420, p50: 74_310, high: 757_121 },
            expected_engagement_rate: null,
            share_of_budget_pct: 25,
            selection_reason: "Selected by OR-Tools.",
          },
        ],
      },
      agent_recommendations: [
        {
          creator_id: "cr_001",
          agent: "influencer_intel",
          verdict: "needs_review",
          score: 0.42,
          confidence_level: "low",
          summary: "Cold start (0 posts in USvideos dataset).",
          evidence: [
            { metric_name: "sample_size_posts", value: 0, unit: "posts", source: "trained_model" },
            { metric_name: "historical_recent_avg_views", value: 0, unit: "views", source: "simulated" },
            { metric_name: "historical_median_views", value: 0, unit: "views", source: "simulated" },
            { metric_name: "predicted_cpv_inr", value: 2.02, unit: "INR/view", source: "trained_model" },
          ],
          is_mock: false,
        },
        {
          creator_id: "cr_002",
          agent: "influencer_intel",
          verdict: "needs_review",
          score: 0.4,
          confidence_level: "low",
          summary: "Cold start (0 posts in USvideos dataset).",
          evidence: [
            { metric_name: "sample_size_posts", value: 0, unit: "posts", source: "trained_model" },
            { metric_name: "historical_recent_avg_views", value: 0, unit: "views", source: "simulated" },
            { metric_name: "historical_median_views", value: 0, unit: "views", source: "simulated" },
            { metric_name: "predicted_cpv_inr", value: 3.36, unit: "INR/view", source: "trained_model" },
          ],
          is_mock: false,
        },
      ],
      plan_explanation: {
        headline: "Mock draft plan allocates ₹550,000 of ₹1,000,000 (2 creator(s)).",
        why_this_plan: [
          "Allocated ₹550,000 of ₹1,000,000 across 2 creator(s) using deterministic mock heuristic.",
        ],
        what_could_prove_it_wrong: ["Creator pricing and profiles are synthetic placeholders."],
        simulated_data_notice:
          "CONTAINS SIMULATED DATA: Creator profiles/prices are synthetic, and LLM parsing/explanations are mocked.",
      },
    };

    // Adapter-level invariant: never substitute simulated catalog post_count into model sample_size_posts
    const modelNoEvidence: CampaignPlanResponse = {
      ...realColdStartPlan,
      agent_recommendations: [],
    };
    const vmNoEvidence = buildCampaignPredictionViewModel(modelNoEvidence, {
      cr_001: simulatedCreatorProfile,
    });
    expect(vmNoEvidence.creator_predictions[0]!.sample_size_posts).toBeNull();
    expect(vmNoEvidence.creator_predictions[0]!.catalog_sample_size_posts).toBe(18);

    const services: IntakeServices = {
      isConfigured: () => true,
      getHealth: vi.fn().mockResolvedValue({ ok: true, data: healthRealMlMockLlm, status: 200 }),
      listCreators: vi.fn().mockResolvedValue({
        ok: true,
        data: { total_count: 1, contains_simulated_data: true, creators: [simulatedCreatorProfile] },
        status: 200,
      }),
      createPlan: vi.fn(),
      clarifyPlan: vi.fn(),
      getPlan: vi.fn().mockResolvedValue({ ok: true, data: realColdStartPlan, status: 200 }),
      refinePlan: vi.fn(),
      approvePlan: vi.fn(),
    };

    render(
      <CampaignIntake
        services={services}
        initialPlan={realColdStartPlan}
        initialBrief="Sunscreen ₹10L"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Connected · ML: live/i)).toBeInTheDocument();
    });

    // Task 4: Mixed-runtime attribution preserves backend headline while separating Mock LLM from Trained ML
    expect(
      screen.getByText("Mock draft plan allocates ₹550,000 of ₹1,000,000 (2 creator(s))."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Headline & explanation generated by/i),
    ).toBeInTheDocument();
    expect(screen.getByText("via mock_stub (Mock)")).toBeInTheDocument();

    // Task 3: Cold-start disclosure in Overview & Comparison
    expect(screen.getByText("Cold-start inference on simulated creator IDs")).toBeInTheDocument();
    expect(
      screen.getByText(/per-post cold-start forecasts are identical; row totals scale with allocated posts/i),
    ).toBeInTheDocument();

    // Task 3: Details drawer separates ML inference sample size (0 posts) from Simulated catalog summary (18 posts)
    fireEvent.click(
      screen.getByRole("button", { name: "Inspect prediction details for Creator A (cr_001)" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Cold-start inference (0 historical posts in ML dataset)"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("ML inference sample size").nextElementSibling).toHaveTextContent(
      "0 posts",
    );
    expect(
      within(dialog).getByText("Simulated catalog summary (not ML history)").nextElementSibling,
    ).toHaveTextContent("18 catalog posts · 48,500 avg");
  });

  it("handles LLM fallback during refinement followed by recovery to live provider without losing provenance", async () => {
    const provMixedFallback = describePlanProvenance({
      ml_model_name: "catboost_quantile_log1p",
      ml_model_version: "1.0.0",
      ml_is_mock: false,
      llm_provider: "mock_stub_fallback",
      llm_is_mock: true,
      data_contains_simulated_fields: true,
    });
    expect(provMixedFallback.bannerTitle).toBe(
      "Trained ML · LLM fell back to mock & simulated creators",
    );

    const liveInitial: CampaignPlanResponse = {
      ...basePlan,
      plan_id: "plan_live_v1",
      metadata: {
        ml_model_name: "catboost_quantile_log1p",
        ml_model_version: "1.0.0",
        ml_is_mock: false,
        llm_provider: "gemini:gemini-3.1-flash-lite",
        llm_is_mock: false,
        data_contains_simulated_fields: true,
      },
      plan_explanation: {
        ...basePlan.plan_explanation!,
        headline: "Live Gemini draft allocates ₹650,000 of ₹1,000,000.",
        simulated_data_notice:
          "Generated by configured LLM provider using strictly grounded backend/ML figures.",
      },
    };
    const fallbackV2: CampaignPlanResponse = {
      ...liveInitial,
      plan_id: "plan_fallback_v2",
      parent_plan_id: "plan_live_v1",
      metadata: {
        ...liveInitial.metadata,
        llm_provider: "mock_stub_fallback",
        llm_is_mock: true,
      },
      plan_explanation: {
        ...basePlan.plan_explanation!,
        headline: "Mock fallback draft allocates ₹600,000 of ₹600,000.",
        simulated_data_notice: "Mock fallback explanation used after transient timeout.",
      },
    };
    const recoveredV3: CampaignPlanResponse = {
      ...liveInitial,
      plan_id: "plan_recovered_v3",
      parent_plan_id: "plan_fallback_v2",
      metadata: {
        ...liveInitial.metadata,
        llm_provider: "gemini:gemini-3.1-flash-lite",
        llm_is_mock: false,
      },
      plan_explanation: {
        ...basePlan.plan_explanation!,
        headline: "Recovered Gemini draft allocates ₹500,000 of ₹500,000.",
        simulated_data_notice:
          "Generated by configured LLM provider using strictly grounded backend/ML figures.",
      },
    };

    const refineMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, data: fallbackV2, status: 200 })
      .mockResolvedValueOnce({ ok: true, data: recoveredV3, status: 200 });

    const services: IntakeServices = {
      isConfigured: () => true,
      getHealth: vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        data: {
          status: "ok",
          schema_version: "1.0.0",
          ml_mode: "live",
          llm_mode: "live",
          optimizer_mode: "ortools",
          creator_data_source: "simulated",
        },
      }),
      listCreators: vi.fn().mockResolvedValue({ ok: true, data: emptyCatalog, status: 200 }),
      createPlan: vi.fn(),
      clarifyPlan: vi.fn(),
      getPlan: vi.fn().mockResolvedValue({ ok: true, data: liveInitial, status: 200 }),
      refinePlan: refineMock,
      approvePlan: vi.fn(),
    };

    render(
      <CampaignIntake
        services={services}
        initialPlan={liveInitial}
        initialBrief="Launch sunscreen ₹10L"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Connected · AI & Model live/i)).toBeInTheDocument();
    });

    const refineInput = screen.getByLabelText("Refinement instruction");
    fireEvent.change(refineInput, { target: { value: "Cut budget to ₹6L" } });
    fireEvent.click(screen.getByRole("button", { name: "Update plan" }));

    await waitFor(() => {
      expect(screen.getByText("Trained ML · LLM fell back to mock & simulated creators")).toBeInTheDocument();
    });

    // Second refinement recovers to live Gemini provider
    fireEvent.change(refineInput, { target: { value: "Cut budget to ₹5L" } });
    fireEvent.click(screen.getByRole("button", { name: "Update plan" }));

    await waitFor(() => {
      expect(screen.getByText("Trained ML & live LLM · Simulated creator catalog")).toBeInTheDocument();
    });

    // Session activity records the fallback badge on the v2 attempt while v3 shows recovered
    fireEvent.click(screen.getByRole("button", { name: /Session refinement activity \(2\)/i }));
    expect(screen.getByText("Mock fallback")).toBeInTheDocument();
  });
});
