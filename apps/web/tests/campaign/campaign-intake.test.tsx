import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import { CampaignIntake, EXAMPLE_CAMPAIGN_PROMPTS } from "@/components/campaign";
import type { IntakeServices } from "@/lib/hooks/use-campaign-intake";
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

function makeServices(overrides: Partial<IntakeServices> = {}): Partial<IntakeServices> {
  return {
    isConfigured: () => true,
    getHealth: vi.fn().mockResolvedValue({ ok: true, data: mockHealth, status: 200 }),
    createPlan: vi.fn().mockResolvedValue({ ok: true, data: draftPlan, status: 200 }),
    clarifyPlan: vi.fn().mockResolvedValue({ ok: true, data: draftPlan, status: 200 }),
    getPlan: vi.fn().mockResolvedValue({ ok: true, data: draftPlan, status: 200 }),
    ...overrides,
  };
}

describe("CampaignIntake (Phase 3B Live Flow)", () => {
  it("shows API not configured and disables submission when NEXT_PUBLIC_API_BASE_URL is unset", () => {
    const services = makeServices({ isConfigured: () => false });
    render(<CampaignIntake services={services} />);

    expect(screen.getByText("API not configured")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Campaign brief"), {
      target: { value: "Launch sunscreen for college students with ₹10 lakh." },
    });
    expect(screen.getByRole("button", { name: "Generate plan" })).toBeDisabled();
    expect(services.getHealth).not.toHaveBeenCalled();
  });

  it("handles backend health failure and retries successfully", async () => {
    const getHealth = vi
      .fn<NonNullable<IntakeServices["getHealth"]>>()
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "NETWORK_ERROR", message: "ECONNREFUSED", status: null },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: mockHealth,
        status: 200,
      });

    render(<CampaignIntake services={makeServices({ getHealth })} />);

    await waitFor(() => {
      expect(screen.getByText("Backend offline")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Generate plan" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Retry connection" }));

    await waitFor(() => {
      expect(screen.getByText(/Connected · Mock ML\/LLM · simulated creators/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Campaign brief"), {
      target: { value: "Launch sunscreen with ₹10 lakh." },
    });
    expect(screen.getByRole("button", { name: "Generate plan" })).not.toBeDisabled();
  });

  it("validates whitespace-only input and keeps Generate plan disabled", async () => {
    const services = makeServices();
    render(<CampaignIntake services={services} />);

    await waitFor(() => {
      expect(screen.getByText(/Connected ·/i)).toBeInTheDocument();
    });

    const textarea = screen.getByLabelText("Campaign brief");
    fireEvent.change(textarea, { target: { value: "   \n  " } });

    expect(
      screen.getByText("Please enter campaign details rather than spaces only."),
    ).toBeInTheDocument();
    expect(textarea).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Generate plan" })).toBeDisabled();

    fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
    expect(services.createPlan).not.toHaveBeenCalled();
  });

  it("populates example prompt without auto-submitting, allows editing, and transitions to draft plan", async () => {
    const services = makeServices();
    render(<CampaignIntake services={services} />);

    await waitFor(() => {
      expect(screen.getByText(/Connected ·/i)).toBeInTheDocument();
    });

    const example = EXAMPLE_CAMPAIGN_PROMPTS[0]!;
    fireEvent.click(screen.getByRole("button", { name: new RegExp(example.label, "i") }));

    const textarea = screen.getByLabelText("Campaign brief") as HTMLTextAreaElement;
    expect(textarea.value).toBe(example.prompt);
    expect(services.createPlan).not.toHaveBeenCalled();

    fireEvent.change(textarea, { target: { value: `${example.prompt} Prefer tutorial creators.` } });
    fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));

    await waitFor(() => {
      expect(screen.getByText("Draft plan ready")).toBeInTheDocument();
    });

    expect(services.createPlan).toHaveBeenCalledWith(
      { goal_text: `${example.prompt} Prefer tutorial creators.` },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(screen.getByText("Demo mode · Mock & simulated outputs")).toBeInTheDocument();
    expect(screen.getByText(draftPlan.plan_id)).toBeInTheDocument();
    expect(screen.getByText("₹10,00,000")).toBeInTheDocument();
    expect(screen.getByText("₹3,00,000")).toBeInTheDocument();
    expect(screen.getByText("₹7,00,000")).toBeInTheDocument();

    // Verify saved plan retrieval via getPlan
    fireEvent.click(screen.getByRole("button", { name: "Verify saved plan" }));
    await waitFor(() => {
      expect(screen.getByText("Verified via backend plan retrieval")).toBeInTheDocument();
    });
    expect(services.getPlan).toHaveBeenCalledWith(
      draftPlan.plan_id,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("handles multi-round clarification, preserves new draft plan_id, and supports keyboard shortcuts", async () => {
    const round1Plan: CampaignPlanResponse = {
      ...draftPlan,
      plan_id: "plan_round_1",
      status: "needs_clarification",
      interpreted_goal: null,
      allocation: null,
      plan_explanation: null,
      clarifying_questions: [
        {
          question_id: "q_budget",
          field_target: "budget_inr",
          question: "What is your total campaign budget in INR?",
          why_it_matters: "Budget is required to compute a valid spending plan.",
          options: ["₹5 lakh", "₹10 lakh"],
        },
      ],
    };

    const round2Plan: CampaignPlanResponse = {
      ...round1Plan,
      plan_id: "plan_round_1",
      clarifying_questions: [
        {
          question_id: "q_goal",
          field_target: "goal_text",
          question: "What is your campaign goal (product, audience, and desired outcome)?",
          why_it_matters: "Without a goal, the system cannot infer relevant topics or creator fit.",
          options: [],
        },
      ],
    };

    const finalDraft: CampaignPlanResponse = {
      ...draftPlan,
      plan_id: "plan_final_draft_99",
      parent_plan_id: "plan_round_1",
    };

    const createPlan = vi.fn().mockResolvedValue({ ok: true, data: round1Plan, status: 200 });
    const clarifyPlan = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, data: round2Plan, status: 200 })
      .mockResolvedValueOnce({ ok: true, data: finalDraft, status: 200 });
    const getPlan = vi.fn().mockResolvedValue({ ok: true, data: finalDraft, status: 200 });

    render(<CampaignIntake services={makeServices({ createPlan, clarifyPlan, getPlan })} />);

    await waitFor(() => {
      expect(screen.getByText(/Connected ·/i)).toBeInTheDocument();
    });

    const textarea = screen.getByLabelText("Campaign brief");
    fireEvent.change(textarea, { target: { value: "Sunscreen launch for college students." } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(createPlan).not.toHaveBeenCalled();

    fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "What is your total campaign budget in INR?" }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "₹10 lakh" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", {
          name: "What is your campaign goal (product, audience, and desired outcome)?",
        }),
      ).toBeInTheDocument();
    });

    expect(clarifyPlan).toHaveBeenNthCalledWith(
      1,
      "plan_round_1",
      { answers: [{ question_id: "q_budget", answer: "₹10 lakh" }] },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    const goalAnswerInput = screen.getByLabelText("Your answer");
    fireEvent.change(goalAnswerInput, {
      target: { value: "Launching sunscreen for college students with ₹10 lakh." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(screen.getByText("Draft plan ready")).toBeInTheDocument();
    });

    expect(screen.getByText("plan_final_draft_99")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Verify saved plan" }));
    await waitFor(() => {
      expect(getPlan).toHaveBeenCalledWith(
        "plan_final_draft_99",
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });
  });

  it("prevents duplicate submissions and preserves draft text on backend failure", async () => {
    let resolvePending: (val: unknown) => void = () => {};
    const createPlan = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePending = resolve;
          }),
      )
      .mockResolvedValueOnce({
        ok: false,
        error: {
          code: "SCHEMA_VALIDATION_ERROR",
          message: "Backend response failed contract schema validation.",
          status: 200,
        },
      });

    render(<CampaignIntake services={makeServices({ createPlan })} />);

    await waitFor(() => {
      expect(screen.getByText(/Connected ·/i)).toBeInTheDocument();
    });

    const draftText = "Launch sunscreen for college students with ₹10 lakh.";
    const textarea = screen.getByLabelText("Campaign brief") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: draftText } });

    fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: /Generating plan/i }));

    expect(createPlan).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolvePending({
        ok: false,
        error: {
          code: "HTTP_ERROR",
          backendCode: "INFEASIBLE_BUDGET",
          requestId: "req_infeasible_01",
          message: "Budget too low",
          status: 409,
        },
      });
    });

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/cannot fund a valid creator allocation/i);
    });
    expect(screen.getByText("Request ID: req_infeasible_01")).toBeInTheDocument();
    expect((screen.getByLabelText("Campaign brief") as HTMLTextAreaElement).value).toBe(draftText);

    // Second submit tests malformed response rejection
    fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/did not match the v1\.0\.0 contract schema/i);
    });
    expect((screen.getByLabelText("Campaign brief") as HTMLTextAreaElement).value).toBe(draftText);
  });

  it("opens and closes the How it works dialog", () => {
    render(<CampaignIntake integrationAvailable={false} />);

    fireEvent.click(screen.getByRole("button", { name: "How it works" }));
    expect(screen.getByRole("dialog", { name: "How CampaignOS works" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
