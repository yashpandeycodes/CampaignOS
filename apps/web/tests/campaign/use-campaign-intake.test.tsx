import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import { useCampaignIntake, type IntakeServices } from "@/lib/hooks/use-campaign-intake";
import type { CampaignPlanResponse, HealthResponse } from "@/types/contracts";

const mockHealth: HealthResponse = {
  status: "ok",
  schema_version: "1.0.0",
  ml_mode: "mock",
  llm_mode: "mock",
  optimizer_mode: "ortools",
  creator_data_source: "simulated",
};

const draftPlan = campaignPlanExample as CampaignPlanResponse;

describe("useCampaignIntake", () => {
  it("marks health unsupported_version on UNSUPPORTED_SCHEMA_VERSION", async () => {
    const getHealth = vi.fn().mockResolvedValue({
      ok: false,
      error: {
        code: "UNSUPPORTED_SCHEMA_VERSION",
        message: "Unsupported schema_version",
        status: 200,
      },
    });

    const { result } = renderHook(() =>
      useCampaignIntake({
        services: { isConfigured: () => true, getHealth },
      }),
    );

    await waitFor(() => {
      expect(result.current.healthStatus).toBe("unsupported_version");
    });
    expect(result.current.isBackendAvailable).toBe(false);
  });

  it("ignores stale responses when reset is called before an in-flight createPlan settles", async () => {
    let resolvePending: (val: unknown) => void = () => {};
    const createPlan = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        }),
    );

    const services: Partial<IntakeServices> = {
      isConfigured: () => true,
      getHealth: vi.fn().mockResolvedValue({ ok: true, data: mockHealth, status: 200 }),
      createPlan,
    };

    const { result } = renderHook(() => useCampaignIntake({ services }));

    await waitFor(() => {
      expect(result.current.healthStatus).toBe("available");
    });

    act(() => {
      result.current.updateBrief("Sunscreen launch with ₹10 lakh.");
    });

    act(() => {
      void result.current.submitBrief();
    });
    expect(result.current.uiStatus).toBe("submitting_plan");

    act(() => {
      result.current.reset();
    });
    expect(result.current.uiStatus).toBe("idle");
    expect(result.current.brief).toBe("");

    await act(async () => {
      resolvePending({ ok: true, data: draftPlan, status: 200 });
    });

    expect(result.current.uiStatus).toBe("idle");
    expect(result.current.plan).toBeNull();
  });

  it("maps numeric budget clarification answers to top-level budget_inr as well as answers[]", async () => {
    const clarifyQuestionPlan: CampaignPlanResponse = {
      ...draftPlan,
      plan_id: "plan_q_1",
      status: "needs_clarification",
      interpreted_goal: null,
      allocation: null,
      plan_explanation: null,
      clarifying_questions: [
        {
          question_id: "q_budget",
          field_target: "budget_inr",
          question: "What is your total campaign budget in INR?",
          why_it_matters: "Needed for optimization.",
          options: [],
        },
      ],
    };

    const clarifyPlan = vi.fn().mockResolvedValue({
      ok: true,
      data: draftPlan,
      status: 200,
    });

    const { result } = renderHook(() =>
      useCampaignIntake({
        initialBrief: "Launch sunscreen.",
        initialPlan: clarifyQuestionPlan,
        services: {
          isConfigured: () => true,
          getHealth: vi.fn().mockResolvedValue({ ok: true, data: mockHealth, status: 200 }),
          listCreators: vi.fn().mockResolvedValue({
            ok: true,
            data: { creators: [], total_count: 0, contains_simulated_data: false },
            status: 200,
          }),
          clarifyPlan,
        },
      }),
    );

    await waitFor(() => {
      expect(result.current.healthStatus).toBe("available");
    });

    act(() => {
      result.current.updateAnswer("q_budget", "10,00,000");
    });

    await act(async () => {
      await result.current.submitClarification();
    });

    expect(clarifyPlan).toHaveBeenCalledWith(
      "plan_q_1",
      {
        budget_inr: 1_000_000,
        answers: [{ question_id: "q_budget", answer: "10,00,000" }],
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result.current.uiStatus).toBe("draft_ready");
  });
});
