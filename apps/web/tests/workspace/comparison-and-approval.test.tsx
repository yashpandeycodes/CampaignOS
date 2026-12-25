import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import { CampaignIntake } from "@/components/campaign/campaign-intake";
import { PlanComparisonView } from "@/components/workspace";
import type { IntakeServices } from "@/lib/hooks/use-campaign-intake";
import {
  buildPlanComparison,
  getComparableRevisions,
  safePercentDelta,
} from "@/lib/plan-comparison";
import type {
  CampaignPlanResponse,
  CreatorListResponse,
  HealthResponse,
} from "@/types/contracts";

const originalDraft = campaignPlanExample as CampaignPlanResponse;

const healthOk: HealthResponse = {
  status: "ok",
  schema_version: "1.0.0",
  ml_mode: "mock",
  llm_mode: "mock",
  optimizer_mode: "ortools",
  creator_data_source: "simulated",
};

const creatorCatalog: CreatorListResponse = {
  total_count: 2,
  contains_simulated_data: true,
  creators: [
    {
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
    },
    {
      creator_id: "cr_003",
      display_alias: "Creator C (College Vlogs)",
      platform: "instagram",
      primary_topics: ["college", "sunscreen"],
      follower_count: null,
      follower_count_is_post_hoc: true,
      price_per_post_inr: 100_000,
      price_is_simulated: true,
      data_source: "simulated",
      history_summary: {
        post_count: 9,
        date_start: "2026-01-01",
        date_end: "2026-05-20",
        median_views: 34_000,
        avg_views_recent_k: 36_000,
        recent_k_used: 5,
        median_engagement_rate: 0.061,
      },
      recent_posts: [],
    },
  ],
};

function buildBaselinePlanWithTwoCreators(): CampaignPlanResponse {
  const firstAlloc = originalDraft.allocation!.allocations[0]!;
  return {
    ...originalDraft,
    allocation: {
      ...originalDraft.allocation!,
      total_spend_inr: 400_000,
      unallocated_budget_inr: 600_000,
      allocations: [
        firstAlloc,
        {
          creator_id: "cr_003",
          display_alias: "Creator C (College Vlogs)",
          posts_allocated: 1,
          unit_price_inr: 100_000,
          total_cost_inr: 100_000,
          price_is_simulated: true,
          expected_views: { low: 25_000, p50: 35_000, high: 50_000 },
          expected_engagement_rate: 0.055,
          share_of_budget_pct: 10,
          selection_reason: "Initial college relevance.",
        },
      ],
    },
  };
}

function buildBudgetReducedPlan(overrides?: Partial<CampaignPlanResponse>): CampaignPlanResponse {
  const firstAlloc = originalDraft.allocation!.allocations[0]!;
  return {
    ...originalDraft,
    plan_id: "plan_02_budget_600k",
    parent_plan_id: originalDraft.plan_id,
    allocation: {
      ...originalDraft.allocation!,
      optimizer_status: "optimal",
      budget_inr: 600_000,
      total_spend_inr: 500_000,
      unallocated_budget_inr: 100_000,
      scenario_views_estimate: {
        low: 105_000,
        p50: 150_000,
        high: 210_000,
        is_calibrated_campaign_interval: false,
        note: "Uncalibrated campaign scenario sum across revised allocations.",
      },
      expected_cpv_inr: 3.33,
      allocations: [
        {
          ...firstAlloc,
          // Deliberately keep identical cost & posts to confirm classification keys on INR/posts (not budget share %)
          share_of_budget_pct: 50,
        },
        {
          creator_id: "cr_004",
          display_alias: "Creator D (Dorm Finds)",
          posts_allocated: 2,
          unit_price_inr: 100_000,
          total_cost_inr: 200_000,
          price_is_simulated: true,
          expected_views: { low: 40_000, p50: 55_000, high: 75_000 },
          expected_engagement_rate: 0.048,
          share_of_budget_pct: 33.33,
          selection_reason: "Added under tighter ₹6,00,000 budget cap for college relevance.",
        },
      ],
      skipped_candidates: [
        ...originalDraft.allocation!.skipped_candidates,
        {
          creator_id: "cr_003",
          display_alias: "Creator C (College Vlogs)",
          reason: "Excluded by campaign manager constraint.",
        },
      ],
      tradeoffs: ["Reduced total creator roster to fit ₹6,00,000 cap."],
    },
    plan_explanation: {
      ...originalDraft.plan_explanation!,
      headline: "Revised plan fits ₹5,00,000 spend within ₹6,00,000 budget.",
    },
    ...overrides,
  };
}

function makeServices(overrides?: Partial<IntakeServices>): IntakeServices {
  return {
    isConfigured: () => true,
    getHealth: vi.fn().mockResolvedValue({ ok: true, data: healthOk, status: 200 }),
    listCreators: vi.fn().mockResolvedValue({ ok: true, data: creatorCatalog, status: 200 }),
    createPlan: vi.fn().mockResolvedValue({ ok: true, data: originalDraft, status: 200 }),
    clarifyPlan: vi.fn(),
    getPlan: vi.fn().mockResolvedValue({ ok: true, data: originalDraft, status: 200 }),
    refinePlan: vi.fn().mockResolvedValue({ ok: true, data: buildBudgetReducedPlan(), status: 200 }),
    approvePlan: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        ...originalDraft,
        status: "approved",
        approved_at: "2026-12-25T11:28:01Z",
      },
      status: 200,
    }),
    ...overrides,
  };
}

describe("Phase 8 — Plan Comparison Engine", () => {
  it("guards safePercentDelta against zero denominators and non-finite inputs", () => {
    expect(safePercentDelta(1_000_000, 600_000)).toBe(-40);
    expect(safePercentDelta(0, 500_000)).toBeNull();
    expect(safePercentDelta(0, 0)).toBeNull();
    expect(safePercentDelta(null, 100)).toBeNull();
    expect(safePercentDelta(100, Number.NaN)).toBeNull();
  });

  it("filters clarification-only records out of comparable revisions", () => {
    const clarifyOnly: CampaignPlanResponse = {
      ...originalDraft,
      plan_id: "plan_clarify_tmp",
      parent_plan_id: originalDraft.plan_id,
      status: "needs_clarification",
      allocation: null,
    };
    const revised = buildBudgetReducedPlan({ parent_plan_id: clarifyOnly.plan_id });

    const comparable = getComparableRevisions([originalDraft, clarifyOnly, revised]);
    expect(comparable.map((r) => r.plan_id)).toEqual([originalDraft.plan_id, revised.plan_id]);
  });

  it("classifies creator changes by INR/posts rather than budget share percentage and tracks lineage through clarifications", () => {
    const baselineTwo = buildBaselinePlanWithTwoCreators();
    const clarifyId = "plan_clarify_01";
    const revised = buildBudgetReducedPlan({ parent_plan_id: clarifyId });
    const outcome = buildPlanComparison(baselineTwo, revised, {
      intermediateParentMap: { [clarifyId]: baselineTwo.plan_id },
    });

    expect(outcome.eligible).toBe(true);
    if (!outcome.eligible) return;

    expect(outcome.lineageLabel).toBe("Revised via clarification step");
    expect(outcome.budget.original).toBe(1_000_000);
    expect(outcome.budget.revised).toBe(600_000);
    expect(outcome.budget.delta).toBe(-400_000);
    expect(outcome.budget.percentDelta).toBe(-40);

    // cr_001 kept ₹3,00,000 / 2 posts even though share_of_budget_pct changed from 30% to 50%
    const creatorOne = outcome.creatorChanges.find((c) => c.creator_id === "cr_001");
    expect(creatorOne?.category).toBe("unchanged");
    expect(creatorOne?.original_share_pct).toBe(30);
    expect(creatorOne?.revised_share_pct).toBe(50);

    const creatorFour = outcome.creatorChanges.find((c) => c.creator_id === "cr_004");
    expect(creatorFour?.category).toBe("newly_selected");

    const creatorThree = outcome.creatorChanges.find((c) => c.creator_id === "cr_003");
    expect(creatorThree?.category).toBe("no_longer_selected");
    expect(creatorThree?.explicitly_excluded).toBe(true);
  });

  it("handles zero-view null CPV and surfaces compatibility warnings when provenance changes", () => {
    const revised = buildBudgetReducedPlan({
      as_of_date: "2026-06-15",
      metadata: {
        ...originalDraft.metadata,
        ml_is_mock: false,
        ml_model_version: "2.0.0",
        data_contains_simulated_fields: false,
      },
      allocation: {
        ...buildBudgetReducedPlan().allocation!,
        scenario_views_estimate: {
          low: 0,
          p50: 0,
          high: 0,
          is_calibrated_campaign_interval: false,
          note: "No predicted views.",
        },
        expected_cpv_inr: 0,
      },
    });

    const outcome = buildPlanComparison(originalDraft, revised);
    expect(outcome.eligible).toBe(true);
    if (!outcome.eligible) return;

    expect(outcome.predictedCpvInr.revised).toBeNull();
    expect(outcome.compatibilityWarnings.length).toBeGreaterThanOrEqual(3);
    expect(outcome.compatibilityWarnings.join(" ")).toContain("ML mode changed");
    expect(outcome.compatibilityWarnings.join(" ")).toContain("Data cutoff date changed");
  });

  it("rejects cross-campaign and clarification-only comparisons cleanly", () => {
    const otherCampaign = buildBudgetReducedPlan({ campaign_id: "camp_other_999" });
    const crossOutcome = buildPlanComparison(originalDraft, otherCampaign);
    expect(crossOutcome.eligible).toBe(false);

    const clarifyOnly: CampaignPlanResponse = {
      ...originalDraft,
      plan_id: "plan_clarify_only",
      status: "needs_clarification",
      allocation: null,
    };
    const clarifyOutcome = buildPlanComparison(originalDraft, clarifyOnly);
    expect(clarifyOutcome.eligible).toBe(false);
  });
});

describe("Phase 8 — PlanComparisonView & Workspace Approval Integration", () => {
  it("renders PlanComparisonView budget deltas, distribution mode toggle, and returns cleanly", () => {
    const baselineTwo = buildBaselinePlanWithTwoCreators();
    const revised = buildBudgetReducedPlan();
    const onReturnToCurrentPlan = vi.fn();

    render(
      <PlanComparisonView
        revisions={[baselineTwo, revised]}
        creatorsById={Object.fromEntries(creatorCatalog.creators.map((c) => [c.creator_id, c]))}
        onReturnToCurrentPlan={onReturnToCurrentPlan}
      />,
    );

    expect(
      screen.getByRole("heading", { name: /Compare campaign plan versions/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("-₹4,00,000").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/-40\.0%/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^Excluded$/i).length).toBeGreaterThan(0);

    // Distribution mode toggle
    const shareBtn = screen.getByRole("button", { name: /Normalized share \(100%\)/i });
    fireEvent.click(shareBtn);
    expect(shareBtn).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getAllByRole("button", { name: /Return to current plan/i })[0]!);
    expect(onReturnToCurrentPlan).toHaveBeenCalledTimes(1);
  });

  it("supports compare versions, cancel-safe confirmation, explicit {} approval, and approved read-only state", async () => {
    const revisedDraft = buildBudgetReducedPlan();
    const approvedRevised: CampaignPlanResponse = {
      ...revisedDraft,
      status: "approved",
      approved_at: "2026-12-25T11:28:01Z",
    };

    const approvePlan = vi.fn().mockResolvedValue({
      ok: true,
      data: approvedRevised,
      status: 200,
    });
    const refinePlan = vi.fn().mockResolvedValue({
      ok: true,
      data: revisedDraft,
      status: 200,
    });

    const services = makeServices({ refinePlan, approvePlan });
    render(<CampaignIntake services={services} initialPlan={originalDraft} initialBrief="Launch sunscreen" />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Update plan/i })).toBeEnabled();
    });

    // Refine budget from ₹10,00,000 to ₹6,00,000
    fireEvent.change(screen.getByLabelText(/Refinement instruction/i), {
      target: { value: "Reduce the campaign budget to ₹6 lakh." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Update plan/i }));

    await waitFor(() => {
      expect(screen.getAllByText(revisedDraft.plan_id).length).toBeGreaterThan(0);
    });

    // Enter comparison mode from revision strip
    fireEvent.click(screen.getAllByRole("button", { name: /Compare versions/i })[0]!);
    expect(
      screen.getByRole("heading", { name: /Compare campaign plan versions/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("-₹4,00,000").length).toBeGreaterThan(0);

    // Return to current plan
    fireEvent.click(screen.getAllByRole("button", { name: /Return to current plan/i })[0]!);
    expect(
      screen.queryByRole("heading", { name: /Compare campaign plan versions/i }),
    ).not.toBeInTheDocument();

    // Check historical revision hides/disallows approval for historical snapshot
    fireEvent.click(screen.getByRole("button", { name: /v1 · Original/i }));
    expect(screen.getByText(/Inspecting original draft/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve plan/i })).not.toBeInTheDocument();

    // Return to latest v2 draft
    fireEvent.click(screen.getAllByRole("button", { name: /Return to latest/i })[0]!);
    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: /Approve plan/i }).length).toBeGreaterThan(0);
    });

    // Open approval confirmation dialog -> Cancel keeps draft unchanged and does not call approvePlan
    fireEvent.click(screen.getAllByRole("button", { name: /Approve plan/i })[0]!);
    const dialog = await screen.findByRole("dialog", { name: /Approve this campaign plan\?/i });
    const cancelBtn = within(dialog).getByRole("button", { name: /^Cancel$/i });
    await waitFor(() => {
      expect(cancelBtn).toHaveFocus();
    });
    fireEvent.click(cancelBtn);
    expect(approvePlan).not.toHaveBeenCalled();

    // Re-open dialog and confirm explicit approval
    fireEvent.click(screen.getAllByRole("button", { name: /Approve plan/i })[0]!);
    const confirmDialog = await screen.findByRole("dialog", {
      name: /Approve this campaign plan\?/i,
    });
    expect(within(confirmDialog).getByText(/Contains mock or simulated data/i)).toBeInTheDocument();

    fireEvent.click(within(confirmDialog).getByRole("button", { name: /Confirm approval/i }));

    await waitFor(() => {
      expect(approvePlan).toHaveBeenCalledTimes(1);
      expect(approvePlan).toHaveBeenCalledWith(revisedDraft.plan_id, {}, expect.any(Object));
      expect(screen.getByText(/Campaign plan approved/i)).toBeInTheDocument();
    });

    // Verify approved state is read-only for refinement, retains mock provenance & comparison
    expect(screen.getByText(/Demo mode · Mock & simulated outputs/i)).toBeInTheDocument();
    expect(screen.getByText(/Plan approved and locked/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Approve plan$/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Compare versions/i }).length).toBeGreaterThan(0);

    // Original v1 snapshot remains intact as draft
    fireEvent.click(screen.getByRole("button", { name: /v1 · Original/i }));
    expect(screen.getAllByText(originalDraft.plan_id).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Campaign plan approved/i)).not.toBeInTheDocument();
  });

  it("prevents double submission during in-flight approval and recovers via Check saved status after uncertain timeout", async () => {
    let resolveApprove: (val: Awaited<ReturnType<IntakeServices["approvePlan"]>>) => void = () => {};
    const approvePlan = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveApprove = resolve;
        }),
    );

    const services = makeServices({
      approvePlan,
      getPlan: vi.fn().mockResolvedValue({
        ok: true,
        data: {
          ...originalDraft,
          status: "approved",
          approved_at: "2026-12-25T11:30:00Z",
        },
        status: 200,
      }),
    });

    render(<CampaignIntake services={services} initialPlan={originalDraft} initialBrief="Launch sunscreen" />);

    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: /Approve plan/i }).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByRole("button", { name: /Approve plan/i })[0]!);
    const dialog = await screen.findByRole("dialog", { name: /Approve this campaign plan\?/i });
    const confirmBtn = within(dialog).getByRole("button", { name: /Confirm approval/i });

    // Click twice before promise settles -> only 1 POST call issued
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);
    expect(approvePlan).toHaveBeenCalledTimes(1);

    // Resolve with TIMEOUT (uncertain outcome)
    await act(async () => {
      resolveApprove({
        ok: false,
        error: {
          code: "TIMEOUT",
          status: null,
          message: "Request timed out",
        },
      });
    });

    const checkBtn = await within(dialog).findByRole("button", { name: /Check saved status/i });
    await waitFor(() => {
      expect(within(dialog).getByText(/Approval status uncertain/i)).toBeInTheDocument();
      // Blind retry via Confirm approval must stay disabled until Check saved status resolves uncertainty
      expect(within(dialog).getByRole("button", { name: /Confirm approval/i })).toBeDisabled();
    });
    expect(approvePlan).toHaveBeenCalledTimes(1);

    fireEvent.click(checkBtn);
    await waitFor(() => {
      expect(services.getPlan).toHaveBeenCalledWith(originalDraft.plan_id, expect.any(Object));
      expect(screen.getByText(/Campaign plan approved/i)).toBeInTheDocument();
    });
  });

  it("blocks approval on infeasible or null-allocation draft plans", async () => {
    const infeasibleDraft: CampaignPlanResponse = {
      ...originalDraft,
      plan_id: "plan_infeasible",
      allocation: {
        ...originalDraft.allocation!,
        optimizer_status: "infeasible",
      },
    };
    const { unmount } = render(
      <CampaignIntake
        services={makeServices()}
        initialPlan={infeasibleDraft}
        initialBrief="Impossible constraint"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(infeasibleDraft.plan_id)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /^Approve plan$/i })).not.toBeInTheDocument();

    unmount();
    const nullAllocDraft: CampaignPlanResponse = {
      ...originalDraft,
      plan_id: "plan_null_alloc",
      allocation: null,
    };
    render(
      <CampaignIntake
        services={makeServices()}
        initialPlan={nullAllocDraft}
        initialBrief="Null allocation draft"
      />,
    );
    await waitFor(() => {
      expect(screen.getByText(nullAllocDraft.plan_id)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /^Approve plan$/i })).not.toBeInTheDocument();
  });
});
