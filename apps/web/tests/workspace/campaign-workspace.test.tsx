import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import { CampaignWorkspace, DecisionContextPanel } from "@/components/workspace";
import type { CampaignPlanResponse, CreatorProfile } from "@/types/contracts";

const examplePlan = campaignPlanExample as CampaignPlanResponse;

const testCreatorProfile: CreatorProfile = {
  creator_id: "cr_001",
  display_alias: "Creator A (Skincare Tutorials)",
  platform: "youtube",
  primary_topics: ["skincare", "sunscreen", "tutorial"],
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

describe("CampaignWorkspace (Phase 4)", () => {
  it("renders a validated campaign plan, budget summary, stacked bar, creator rows, and provenance", () => {
    const onVerifyPlan = vi.fn();
    render(
      <CampaignWorkspace
        plan={examplePlan}
        originalBrief="Launching sunscreen for college students with ₹10 lakh."
        verifyStatus="idle"
        creatorsById={{ cr_001: testCreatorProfile }}
        onVerifyPlan={onVerifyPlan}
        onEditBrief={vi.fn()}
        onStartNewBrief={vi.fn()}
      />,
    );

    expect(screen.getByText("Demo mode · Mock & simulated outputs")).toBeInTheDocument();
    expect(screen.getByText(examplePlan.plan_explanation!.headline)).toBeInTheDocument();
    expect(screen.getByText(examplePlan.plan_id)).toBeInTheDocument();
    expect(screen.getByText("Why this plan")).toBeInTheDocument();
    expect(screen.getByText("What could prove it wrong")).toBeInTheDocument();

    // Budget summary & allocation visualization
    expect(screen.getByText("₹10,00,000")).toBeInTheDocument();
    expect(screen.getAllByText(/₹7,00,000/).length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByRole("img", {
        name: /Total budget ₹10,00,000: ₹3,00,000 allocated across 1 creator\(s\), ₹7,00,000 unallocated\./i,
      }),
    ).toBeInTheDocument();

    // Creator allocation & enrichment without exposing real names
    expect(screen.getAllByText("Creator A (Skincare Tutorials)").length).toBeGreaterThan(0);
    expect(screen.getAllByText("cr_001").length).toBeGreaterThan(0);
    expect(screen.getAllByText("youtube").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Simulated price").length).toBeGreaterThan(0);

    // Interactive legend selection toggles aria-pressed across bar legend and creator row
    const creatorButtons = screen.getAllByRole("button", {
      name: /Creator A \(Skincare Tutorials\)/i,
    });
    expect(creatorButtons[0]).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(creatorButtons[0]!);
    for (const btn of creatorButtons) {
      expect(btn).toHaveAttribute("aria-pressed", "true");
    }

    // Collapsible skipped candidates
    const skippedBtn = screen.getByRole("button", { name: /Skipped candidates \(1\)/i });
    expect(skippedBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(skippedBtn);
    expect(skippedBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByText("Creator F (Mega Lifestyle)").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("cr_006").length).toBeGreaterThanOrEqual(2);

    // Specialist assessment section renders backend recommendations & disagreements faithfully
    expect(screen.getByText("Specialist assessment")).toBeInTheDocument();
    expect(screen.getByText("1 recommendation")).toBeInTheDocument();

    // Verify saved plan callback
    fireEvent.click(screen.getByRole("button", { name: "Verify saved plan" }));
    expect(onVerifyPlan).toHaveBeenCalledTimes(1);
  });

  it("handles empty allocations and 100% unallocated budgets safely", () => {
    const emptyAllocPlan: CampaignPlanResponse = {
      ...examplePlan,
      allocation: {
        ...examplePlan.allocation!,
        optimizer_status: "infeasible",
        budget_inr: 500_000,
        total_spend_inr: 0,
        unallocated_budget_inr: 500_000,
        allocations: [],
        skipped_candidates: [],
      },
    };

    render(
      <CampaignWorkspace
        plan={emptyAllocPlan}
        originalBrief="Budget ₹5 lakh."
        verifyStatus="idle"
        onVerifyPlan={vi.fn()}
        onEditBrief={vi.fn()}
        onStartNewBrief={vi.fn()}
      />,
    );

    expect(screen.getByText("No creators allocated")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Total budget ₹5,00,000, 100% unallocated." }),
    ).toBeInTheDocument();
  });

  it("handles zero-denominator budget_inr and missing optional fields without NaN or crashes", () => {
    const sparsePlan: CampaignPlanResponse = {
      ...examplePlan,
      parent_plan_id: null,
      interpreted_goal: null,
      plan_explanation: null,
      allocation: {
        ...examplePlan.allocation!,
        budget_inr: 0,
        total_spend_inr: 0,
        unallocated_budget_inr: 0,
        expected_cpv_inr: null,
        allocations: [],
        skipped_candidates: [],
      },
      agent_recommendations: [],
    };

    render(
      <CampaignWorkspace
        plan={sparsePlan}
        originalBrief="Fallback brief text."
        verifyStatus="error"
        verifyError="Plan was not found."
        contextCollapsed
        onExpandContext={vi.fn()}
        onVerifyPlan={vi.fn()}
        onEditBrief={vi.fn()}
        onStartNewBrief={vi.fn()}
      />,
    );

    expect(screen.getByText("Fallback brief text.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Budget distribution bar is unavailable because total campaign budget is ₹0 or invalid.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Plan was not found.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show decision context" })).toBeInTheDocument();
  });

  it("handles completely null allocation and renders DecisionContextPanel collapse action", () => {
    const onCollapsedChange = vi.fn();
    const nullAllocPlan: CampaignPlanResponse = {
      ...examplePlan,
      allocation: null,
    };

    render(
      <div>
        <CampaignWorkspace
          plan={nullAllocPlan}
          originalBrief="Brief"
          verifyStatus="verified"
          onVerifyPlan={vi.fn()}
          onEditBrief={vi.fn()}
          onStartNewBrief={vi.fn()}
        />
        <DecisionContextPanel
          plan={nullAllocPlan}
          originalBrief="Brief"
          collapsed={false}
          onCollapsedChange={onCollapsedChange}
        />
      </div>,
    );

    expect(screen.getByText("Budget allocation unavailable")).toBeInTheDocument();
    expect(screen.getByText("Verified via backend plan retrieval")).toBeInTheDocument();
    expect(screen.getByText("Decision context")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Collapse Decision context" }));
    expect(onCollapsedChange).toHaveBeenCalledWith(true);
  });
});
