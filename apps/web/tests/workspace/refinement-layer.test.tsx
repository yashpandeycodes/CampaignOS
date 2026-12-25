import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import { CampaignIntake } from "@/components/campaign/campaign-intake";
import { CampaignWorkspace } from "@/components/workspace";
import type { IntakeServices } from "@/lib/hooks/use-campaign-intake";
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

function buildRevisedPlan(overrides?: Partial<CampaignPlanResponse>): CampaignPlanResponse {
  return {
    ...originalDraft,
    plan_id: "plan_02_revised",
    parent_plan_id: originalDraft.plan_id,
    allocation: {
      ...originalDraft.allocation!,
      optimizer_status: "optimal",
      budget_inr: 600_000,
      total_spend_inr: 300_000,
      unallocated_budget_inr: 300_000,
      allocations: [
        {
          ...originalDraft.allocation!.allocations[0]!,
          share_of_budget_pct: 50,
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
    },
    plan_explanation: {
      ...originalDraft.plan_explanation!,
      headline: "Revised draft allocates ₹300,000 of ₹600,000 across 1 creator.",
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
    refinePlan: vi.fn().mockResolvedValue({ ok: true, data: buildRevisedPlan(), status: 200 }),
    approvePlan: vi.fn().mockResolvedValue({ ok: true, data: originalDraft, status: 200 }),
    ...overrides,
  };
}

describe("Phase 7 — Conversational Campaign Refinement", () => {
  it("submits natural-language budget refinement, updates to revised plan, preserves original revision, and supports switching", async () => {
    const refinePlan = vi
      .fn()
      .mockResolvedValue({ ok: true, data: buildRevisedPlan(), status: 200 });
    const services = makeServices({ refinePlan });

    render(
      <CampaignIntake
        initialBrief="Launching sunscreen for college students with ₹10 lakh."
        initialPlan={originalDraft}
        services={services}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Connected ·/i)).toBeInTheDocument();
    });

    const input = screen.getByLabelText("Refinement instruction") as HTMLTextAreaElement;

    // Plain Enter retains multiline editing without submitting
    fireEvent.keyDown(input, { key: "Enter" });
    expect(refinePlan).not.toHaveBeenCalled();

    // Whitespace-only submit triggers inline validation
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Update plan" }));
    expect(
      screen.getByText(
        "Enter a refinement instruction or stage a creator constraint before updating.",
      ),
    ).toBeInTheDocument();
    expect(refinePlan).not.toHaveBeenCalled();

    // Editable quick suggestion populates input without executing mutation
    fireEvent.click(screen.getByRole("button", { name: "Cut budget to ₹6 lakh" }));
    expect(input.value).toBe("Cut budget to ₹6 lakh");
    expect(refinePlan).not.toHaveBeenCalled();

    // Edit instruction and submit via Ctrl+Enter
    fireEvent.change(input, { target: { value: "Cut budget to ₹6L, exclude cr_003" } });
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });

    await waitFor(() => {
      expect(screen.getAllByText("₹6,00,000").length).toBeGreaterThanOrEqual(2);
    });

    expect(refinePlan).toHaveBeenCalledTimes(1);
    expect(refinePlan).toHaveBeenCalledWith(
      originalDraft.plan_id,
      { instruction_text: "Cut budget to ₹6L, exclude cr_003" },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(screen.getByText("Parent: plan_01example")).toBeInTheDocument();
    expect(input.value).toBe("");

    // Revision switcher preserves original draft and locks edits when inspecting historical snapshot
    fireEvent.click(screen.getByRole("button", { name: /v1 · Original/i }));
    expect(screen.getAllByText("₹10,00,000").length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByText("Inspecting original draft (read-only)"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update plan" })).toBeDisabled();

    fireEvent.click(screen.getAllByRole("button", { name: "Return to latest" })[0]!);
    expect(screen.getAllByText("₹6,00,000").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("button", { name: "Update plan" })).toBeEnabled();
  });

  it("stages Keep/Exclude creator actions cleanly without optimistic removal and serializes parsed_overrides", async () => {
    const refinePlan = vi
      .fn()
      .mockResolvedValue({ ok: true, data: buildRevisedPlan(), status: 200 });
    const services = makeServices({ refinePlan });

    render(
      <CampaignIntake
        initialBrief="Sunscreen launch"
        initialPlan={originalDraft}
        services={services}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Connected ·/i)).toBeInTheDocument();
    });

    // Stage Keep for skipped cr_006 and Exclude for allocated cr_001
    const keepButtons = screen.getAllByRole("button", { name: /Keep Creator A \(cr_001\) in next plan/i });
    const excludeButtons = screen.getAllByRole("button", {
      name: /Exclude Creator A \(cr_001\) from next plan/i,
    });

    fireEvent.click(keepButtons[0]!);
    const stagedTray = screen.getByLabelText("Staged creator constraints");
    expect(within(stagedTray).getByText("Keep Creator A (cr_001)")).toBeInTheDocument();

    // Mutually exclusive: clicking Exclude replaces staged Keep for cr_001 without hiding row
    fireEvent.click(excludeButtons[0]!);
    expect(within(stagedTray).queryByText("Keep Creator A (cr_001)")).not.toBeInTheDocument();
    expect(within(stagedTray).getByText("Exclude Creator A (cr_001)")).toBeInTheDocument();
    // Authoritative row still displayed until backend responds
    expect(screen.getAllByText("cr_001").length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: "Update plan" }));

    await waitFor(() => {
      expect(refinePlan).toHaveBeenCalledWith(
        originalDraft.plan_id,
        {
          instruction_text: "Exclude cr_001",
          parsed_overrides: {
            excluded_creator_ids: ["cr_001"],
            pinned_creator_ids: [],
          },
        },
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });
  });

  it("handles unknown creator clarification inline while keeping the valid draft intact", async () => {
    const unknownClarifyPlan: CampaignPlanResponse = {
      ...originalDraft,
      plan_id: "plan_clarify_unknown",
      parent_plan_id: originalDraft.plan_id,
      status: "needs_clarification",
      allocation: null,
      agent_recommendations: [],
      disagreements: [],
      plan_explanation: null,
      clarifying_questions: [
        {
          question_id: "q_unknown_creator",
          field_target: "constraint",
          question: "Unknown creator ID(s): cr_99999. Which creator from the catalog did you mean?",
          why_it_matters:
            "Refinement cannot proceed with unrecognized creator IDs; the previous draft revision was kept unchanged.",
          options: ["cr_001", "cr_003"],
        },
      ],
    };

    const refinePlan = vi
      .fn()
      .mockResolvedValue({ ok: true, data: unknownClarifyPlan, status: 200 });
    const clarifyPlan = vi
      .fn()
      .mockResolvedValue({ ok: true, data: buildRevisedPlan({ plan_id: "plan_03_clarified", parent_plan_id: "plan_clarify_unknown" }), status: 200 });

    render(
      <CampaignIntake
        initialBrief="Sunscreen launch"
        initialPlan={originalDraft}
        services={makeServices({ refinePlan, clarifyPlan })}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Connected ·/i)).toBeInTheDocument();
    });

    const input = screen.getByLabelText("Refinement instruction");
    fireEvent.change(input, { target: { value: "Exclude cr_99999" } });
    fireEvent.click(screen.getByRole("button", { name: "Update plan" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Unknown creator ID(s): cr_99999. Which creator from the catalog did you mean?",
        ),
      ).toBeInTheDocument();
    });

    // Previous valid draft remains mounted and visible!
    expect(screen.getByText("Budget summary & allocation")).toBeInTheDocument();
    expect(screen.getByText("₹10,00,000")).toBeInTheDocument();

    // Select catalog option and submit clarification via clarifyPlan using the returned clarify plan_id
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Creator C (cr_003)" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Creator C (cr_003)" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit clarification" }));

    await waitFor(() => {
      expect(clarifyPlan).toHaveBeenCalledWith(
        "plan_clarify_unknown",
        { answers: [{ question_id: "q_unknown_creator", answer: "cr_003" }] },
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });
    expect(screen.getAllByText("plan_03_clarified").length).toBeGreaterThanOrEqual(2);
  });

  it("preserves draft and instruction on INFEASIBLE_BUDGET / network errors and rejects mismatched parent_plan_id", async () => {
    const refinePlan = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        error: {
          code: "HTTP_ERROR",
          backendCode: "INFEASIBLE_BUDGET",
          requestId: "req_infeasible_ref",
          message: "Pinned creator exceeds budget.",
          status: 409,
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: buildRevisedPlan({ parent_plan_id: "plan_unrelated_parent" }),
        status: 200,
      });

    render(
      <CampaignIntake
        initialBrief="Sunscreen launch"
        initialPlan={originalDraft}
        services={makeServices({ refinePlan })}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Connected ·/i)).toBeInTheDocument();
    });

    const input = screen.getByLabelText("Refinement instruction") as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: "Cut budget to ₹100000 and pin cr_006" } });
    fireEvent.click(screen.getByRole("button", { name: "Update plan" }));

    await waitFor(() => {
      expect(screen.getByText("Could not update plan")).toBeInTheDocument();
    });
    expect(screen.getByText(/Request ID: req_infeasible_ref/i)).toBeInTheDocument();
    // Preserves instruction and draft budget
    expect(input.value).toBe("Cut budget to ₹100000 and pin cr_006");
    expect(screen.getByText("₹10,00,000")).toBeInTheDocument();

    // Parent-plan linkage guard rejects mismatched parent_plan_id
    fireEvent.click(screen.getByRole("button", { name: "Update plan" }));
    await waitFor(() => {
      expect(
        screen.getByText(/unexpected parent plan/i),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("₹10,00,000")).toBeInTheDocument();
  });

  it("prevents duplicate refinement submissions while in-flight and updates provenance dynamically on revised plans", async () => {
    let resolvePending: (val: unknown) => void = () => {};
    const refinePlan = vi.fn().mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        }),
    );

    render(
      <CampaignIntake
        initialBrief="Sunscreen launch"
        initialPlan={originalDraft}
        services={makeServices({ refinePlan })}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Connected ·/i)).toBeInTheDocument();
    });

    const input = screen.getByLabelText("Refinement instruction");
    fireEvent.change(input, { target: { value: "Cut budget to ₹6 lakh" } });
    fireEvent.click(screen.getByRole("button", { name: "Update plan" }));
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });

    expect(refinePlan).toHaveBeenCalledTimes(1);

    const liveModelRevised = buildRevisedPlan({
      metadata: {
        ml_model_name: "catboost_quantile_v1",
        ml_model_version: "1.0.0",
        ml_is_mock: false,
        llm_provider: "gemini-3.1-flash-lite",
        llm_is_mock: false,
        data_contains_simulated_fields: true,
      },
    });

    await act(async () => {
      resolvePending({ ok: true, data: liveModelRevised, status: 200 });
    });

    expect(screen.getByText(/ML: catboost_quantile_v1 1\.0\.0/)).toBeInTheDocument();
    expect(screen.getByText(/LLM: gemini-3\.1-flash-lite/)).toBeInTheDocument();
  });

  it("ignores stale refinement responses after reset and preserves instruction on network error", async () => {
    let resolveStale: (val: unknown) => void = () => {};
    const refinePlan = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        error: {
          code: "NETWORK_ERROR",
          message: "Network failure",
          status: null,
        },
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStale = resolve;
          }),
      );

    render(
      <CampaignIntake
        initialBrief="Sunscreen launch"
        initialPlan={originalDraft}
        services={makeServices({ refinePlan })}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Connected ·/i)).toBeInTheDocument();
    });

    const input = screen.getByLabelText("Refinement instruction") as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: "Cut budget to ₹6 lakh" } });
    fireEvent.click(screen.getByRole("button", { name: "Update plan" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Unable to reach the CampaignOS backend. Check that the API server is running.",
        ),
      ).toBeInTheDocument();
    });
    // Preserves instruction on network failure
    expect(input.value).toBe("Cut budget to ₹6 lakh");

    // Trigger second refinement then reset campaign before it resolves
    fireEvent.click(screen.getByRole("button", { name: "Update plan" }));
    fireEvent.click(screen.getByRole("button", { name: "New campaign" }));

    await act(async () => {
      resolveStale({ ok: true, data: buildRevisedPlan(), status: 200 });
    });

    // Stale response must NOT return user to the workspace after resetting
    expect(screen.getByLabelText("Campaign brief")).toBeInTheDocument();
    expect(screen.queryByText("₹6,00,000")).not.toBeInTheDocument();
  });

  it("locks refinement controls and creator staging actions when plan status is approved", async () => {
    const approvedPlan: CampaignPlanResponse = {
      ...originalDraft,
      status: "approved",
      approved_at: "2026-06-02T12:00:00Z",
    };
    const refinePlan = vi.fn();

    render(
      <CampaignIntake
        initialBrief="Sunscreen launch"
        initialPlan={approvedPlan}
        services={makeServices({ refinePlan })}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Connected ·/i)).toBeInTheDocument();
    });

    expect(screen.getByText("Plan approved and locked")).toBeInTheDocument();
    expect(screen.queryByLabelText("Refinement instruction")).not.toBeInTheDocument();
    const keepButtons = screen.getAllByRole("button", {
      name: /Keep Creator A \(cr_001\) in next plan/i,
    });
    for (const btn of keepButtons) {
      expect(btn).toBeDisabled();
    }
    expect(refinePlan).not.toHaveBeenCalled();
  });

  it("renders Session refinement activity inside DecisionContextPanel when passed", () => {
    const { container } = render(
      <CampaignWorkspace
        plan={originalDraft}
        originalBrief="Brief"
        verifyStatus="idle"
        onVerifyPlan={vi.fn()}
        onEditBrief={vi.fn()}
        onStartNewBrief={vi.fn()}
      />,
    );
    expect(container).toBeTruthy();
    expect(within(container).queryByText("Refine your campaign")).not.toBeInTheDocument();
  });
});
