import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import { CampaignIntake } from "@/components/campaign/campaign-intake";
import { ApiClient } from "@/lib/api-client";
import { formatApiErrorForUser, type IntakeServices } from "@/lib/hooks/use-campaign-intake";
import {
  API_TIMEOUT_MS,
  approvePlan,
  clarifyPlan,
  createPlan,
  getCreator,
  getHealth,
  getPlan,
  listCreators,
  refinePlan,
} from "@/lib/services";
import type {
  CampaignPlanResponse,
  CreatorListResponse,
  HealthResponse,
} from "@/types/contracts";

const basePlan = campaignPlanExample as CampaignPlanResponse;

const healthLiveGemini: HealthResponse = {
  status: "ok",
  schema_version: "1.0.0",
  ml_mode: "live",
  llm_mode: "live",
  optimizer_mode: "ortools",
  creator_data_source: "simulated",
};

const emptyCatalog: CreatorListResponse = {
  total_count: 0,
  contains_simulated_data: true,
  creators: [],
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeAbortAwarePendingFetch(onResolved?: () => Response): typeof fetch {
  return (_input, init) =>
    new Promise((resolve, reject) => {
      if (init?.signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      init?.signal?.addEventListener(
        "abort",
        () => {
          reject(new DOMException("Aborted", "AbortError"));
        },
        { once: true },
      );
      void onResolved;
    });
}

describe("Phase 10C — Operation Timeouts, Cancellation & Gemini Error Diagnostics", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("applies operation-specific finite timeout budgets while preserving 15s ApiClient default", async () => {
    const observedTimeouts: Array<{ path: string; timeoutMs: number | undefined }> = [];
    const okStub = { ok: true, data: basePlan, status: 200 } as const;
    const fakeClient = {
      request: vi.fn(async (path: string, opts?: { timeoutMs?: number }) => {
        observedTimeouts.push({ path, timeoutMs: opts?.timeoutMs });
        if (path === "/health") {
          return { ok: true, data: healthLiveGemini, status: 200 };
        }
        if (path.startsWith("/api/v1/creators?")) {
          return { ok: true, data: emptyCatalog, status: 200 };
        }
        if (path === "/api/v1/creators/cr_001") {
          return { ok: false, error: { code: "HTTP_ERROR", status: 404, message: "not found" } };
        }
        return okStub;
      }),
    } as unknown as ApiClient;

    await getHealth(undefined, fakeClient);
    await listCreators({ topic: "sunscreen" }, undefined, fakeClient);
    await getCreator("cr_001", undefined, fakeClient);
    await getPlan("plan_01example", undefined, fakeClient);
    await createPlan({ goal_text: "Sunscreen launch ₹10 lakh" }, undefined, fakeClient);
    await clarifyPlan(
      "plan_01example",
      { answers: [{ question_id: "q_budget", answer: "10 lakh" }] },
      undefined,
      fakeClient,
    );
    await refinePlan("plan_01example", { instruction_text: "Cut budget to ₹6L" }, undefined, fakeClient);
    await approvePlan("plan_01example", {}, undefined, fakeClient);
    await createPlan({ goal_text: "Custom override" }, { timeoutMs: 42_000 }, fakeClient);

    expect(observedTimeouts).toEqual([
      { path: "/health", timeoutMs: API_TIMEOUT_MS.health },
      { path: "/api/v1/creators?topic=sunscreen", timeoutMs: API_TIMEOUT_MS.readOnly },
      { path: "/api/v1/creators/cr_001", timeoutMs: API_TIMEOUT_MS.readOnly },
      { path: "/api/v1/plans/plan_01example", timeoutMs: API_TIMEOUT_MS.readOnly },
      { path: "/api/v1/plans", timeoutMs: API_TIMEOUT_MS.createPlan },
      { path: "/api/v1/plans/plan_01example/clarify", timeoutMs: API_TIMEOUT_MS.clarifyPlan },
      { path: "/api/v1/plans/plan_01example/refine", timeoutMs: API_TIMEOUT_MS.refinePlan },
      { path: "/api/v1/plans/plan_01example/approve", timeoutMs: API_TIMEOUT_MS.approvePlan },
      { path: "/api/v1/plans", timeoutMs: 42_000 },
    ]);

    expect(API_TIMEOUT_MS.health).toBe(5_000);
    expect(API_TIMEOUT_MS.readOnly).toBe(15_000);
    expect(API_TIMEOUT_MS.approvePlan).toBe(15_000);
    expect(API_TIMEOUT_MS.createPlan).toBe(95_000);
    expect(API_TIMEOUT_MS.refinePlan).toBe(135_000);
    expect(API_TIMEOUT_MS.clarifyPlan).toBe(135_000);

    // Invalid/non-positive timeoutMs safely falls back to 15_000ms default
    vi.useFakeTimers();
    const client = new ApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: makeAbortAwarePendingFetch(),
    });
    const pendingInvalidTimeout = client.request("/direct", { timeoutMs: 0 });
    await vi.advanceTimersByTimeAsync(14_999);
    let settled = false;
    void pendingInvalidTimeout.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const directRes = await pendingInvalidTimeout;
    expect(directRes.ok).toBe(false);
    if (!directRes.ok) {
      expect(directRes.error.code).toBe("TIMEOUT");
      expect(directRes.error.message).toContain("15000ms");
    }
  });

  it("allows slow createPlan (45s), clarifyPlan (95s), and refinePlan (45s) without premature 15s timeout", async () => {
    vi.useFakeTimers();

    const makeDelayedFetch = (delayMs: number, payload: unknown): typeof fetch =>
      (_input, init) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            resolve(jsonResponse(payload, 200));
          }, delayMs);
          init?.signal?.addEventListener(
            "abort",
            () => {
              clearTimeout(timer);
              reject(new DOMException("Aborted", "AbortError"));
            },
            { once: true },
          );
        });

    const slowCreateClient = new ApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: makeDelayedFetch(45_000, basePlan),
    });
    const createPromise = createPlan({ goal_text: "Sunscreen ₹10L" }, undefined, slowCreateClient);
    await vi.advanceTimersByTimeAsync(45_000);
    const createRes = await createPromise;
    expect(createRes.ok).toBe(true);

    const slowClarifyClient = new ApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: makeDelayedFetch(95_000, basePlan),
    });
    const clarifyPromise = clarifyPlan(
      "plan_01example",
      { answers: [{ question_id: "q_budget", answer: "10 lakh" }] },
      undefined,
      slowClarifyClient,
    );
    await vi.advanceTimersByTimeAsync(95_000);
    const clarifyRes = await clarifyPromise;
    expect(clarifyRes.ok).toBe(true);

    const slowRefineClient = new ApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: makeDelayedFetch(95_000, basePlan),
    });
    const refinePromise = refinePlan(
      "plan_01example",
      { instruction_text: "Cut budget to ₹6L" },
      undefined,
      slowRefineClient,
    );
    await vi.advanceTimersByTimeAsync(95_000);
    const refineRes = await refinePromise;
    expect(refineRes.ok).toBe(true);
  });

  it("times out cleanly after createPlan timeout budget, preserves brief, and does not auto-retry", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(makeAbortAwarePendingFetch());
    const client = new ApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
    });

    const pending = createPlan({ goal_text: "Sunscreen ₹10L" }, undefined, client);
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS.createPlan);
    const res = await pending;

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("TIMEOUT");
      const formatted = formatApiErrorForUser(res.error);
      expect(formatted.message).toMatch(/timed out in the browser after 95s/i);
      expect(formatted.message).toMatch(/Server processing may still complete/i);
    }
  });

  it("supports user-initiated cancellation on slow brief submission, ignores stale response, and prevents duplicate submits", async () => {
    let resolveLate: ((val: unknown) => void) | null = null;
    const createMock = vi.fn(
      (_payload: unknown, opts?: { signal?: AbortSignal }) =>
        new Promise((resolve) => {
          resolveLate = resolve;
          opts?.signal?.addEventListener(
            "abort",
            () => {
              // Simulate late network resolution even after abort signal fires
            },
            { once: true },
          );
        }),
    );

    const services: IntakeServices = {
      isConfigured: () => true,
      getHealth: vi.fn().mockResolvedValue({ ok: true, data: healthLiveGemini, status: 200 }),
      listCreators: vi.fn().mockResolvedValue({ ok: true, data: emptyCatalog, status: 200 }),
      createPlan: createMock as IntakeServices["createPlan"],
      clarifyPlan: vi.fn(),
      getPlan: vi.fn(),
      refinePlan: vi.fn(),
      approvePlan: vi.fn(),
    };

    render(<CampaignIntake services={services} />);
    await waitFor(() => {
      expect(screen.getByText(/Connected · ML: live · LLM: live/i)).toBeInTheDocument();
    });

    const briefInput = screen.getByLabelText("Campaign brief") as HTMLTextAreaElement;
    const briefText = "Launching sunscreen for college students with ₹10 lakh.";
    fireEvent.change(briefInput, { target: { value: briefText } });

    fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));
    // Duplicate submission attempt via Ctrl+Enter while in flight
    fireEvent.keyDown(briefInput, { key: "Enter", ctrlKey: true });
    expect(createMock).toHaveBeenCalledTimes(1);

    // Loading status note and cancel button appear cleanly without fake progress percentages
    expect(screen.getByText("Generating campaign plan…")).toBeInTheDocument();
    const cancelBtn = screen.getByRole("button", { name: "Cancel request" });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(screen.getByText(/Request cancelled in the browser/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Backend processing may still complete on the server/i)).toBeInTheDocument();
    expect(briefInput.value).toBe(briefText);
    expect(screen.getByRole("button", { name: "Generate plan" })).toBeEnabled();

    // Late resolution from the cancelled call must be ignored (stale-response guard)
    await act(async () => {
      resolveLate?.({ ok: true, data: basePlan, status: 200 });
    });
    expect(screen.queryByText("Budget summary & allocation")).not.toBeInTheDocument();
    expect(briefInput.value).toBe(briefText);
  });

  it("supports cancellation during refinement with staged constraints and delayed clarification while ignoring stale responses", async () => {
    const draftV1: CampaignPlanResponse = {
      ...basePlan,
      plan_id: "plan_v1_stable",
      metadata: {
        ml_model_name: "catboost_quantile_log1p",
        ml_model_version: "1.0.0",
        ml_is_mock: false,
        llm_provider: "gemini:gemini-3.1-flash-lite",
        llm_is_mock: false,
        data_contains_simulated_fields: true,
      },
    };
    const revisedLate: CampaignPlanResponse = {
      ...draftV1,
      plan_id: "plan_v2_stale",
      parent_plan_id: draftV1.plan_id,
    };

    let resolveLateRefine: ((val: unknown) => void) | null = null;
    const refineMock = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLateRefine = resolve;
        }),
    );

    const services: IntakeServices = {
      isConfigured: () => true,
      getHealth: vi.fn().mockResolvedValue({ ok: true, data: healthLiveGemini, status: 200 }),
      listCreators: vi.fn().mockResolvedValue({ ok: true, data: emptyCatalog, status: 200 }),
      createPlan: vi.fn(),
      clarifyPlan: vi.fn(),
      getPlan: vi.fn().mockResolvedValue({ ok: true, data: draftV1, status: 200 }),
      refinePlan: refineMock,
      approvePlan: vi.fn(),
    };

    const { unmount } = render(
      <CampaignIntake
        services={services}
        initialPlan={draftV1}
        initialBrief="Sunscreen ₹10L"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Connected · ML: live · LLM: live/i)).toBeInTheDocument();
    });

    // Stage creator constraint + refinement text, submit, then cancel
    const excludeBtn = screen.getAllByRole("button", {
      name: /Exclude Creator A \(cr_001\) from next plan/i,
    })[0]!;
    fireEvent.click(excludeBtn);
    const refineInput = screen.getByLabelText("Refinement instruction") as HTMLTextAreaElement;
    fireEvent.change(refineInput, { target: { value: "Cut budget to ₹6 lakh" } });
    fireEvent.click(screen.getByRole("button", { name: "Update plan" }));

    expect(refineMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Updating campaign plan…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));

    await waitFor(() => {
      expect(screen.getByText(/Request cancelled in the browser/i)).toBeInTheDocument();
    });
    expect(screen.getAllByText("plan_v1_stable").length).toBeGreaterThanOrEqual(1);
    expect(refineInput.value).toBe("Cut budget to ₹6 lakh");
    expect(
      screen.getByRole("button", { name: "Remove staged exclude for cr_001" }),
    ).toBeInTheDocument();

    // Stale late refinement response must be ignored
    await act(async () => {
      resolveLateRefine?.({ ok: true, data: revisedLate, status: 200 });
    });
    expect(screen.queryByText("plan_v2_stale")).not.toBeInTheDocument();

    unmount();

    // Delayed initial clarification cancellation in ClarificationPanel
    const clarifyPromptPlan: CampaignPlanResponse = {
      ...basePlan,
      plan_id: "plan_clarify_delay",
      status: "needs_clarification",
      interpreted_goal: null,
      allocation: null,
      plan_explanation: null,
      clarifying_questions: [
        {
          question_id: "q_budget",
          field_target: "budget_inr",
          question: "What is your total campaign budget in INR?",
          why_it_matters: "Budget is required.",
          options: [],
        },
      ],
    };
    let resolveLateClarify: ((val: unknown) => void) | null = null;
    const clarifyMock = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLateClarify = resolve;
        }),
    );

    render(
      <CampaignIntake
        services={{
          ...services,
          clarifyPlan: clarifyMock,
        }}
        initialPlan={clarifyPromptPlan}
        initialBrief="Sunscreen launch"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Connected · ML: live · LLM: live/i)).toBeInTheDocument();
    });

    const answerInput = screen.getByLabelText("Your answer") as HTMLTextAreaElement;
    fireEvent.change(answerInput, { target: { value: "₹10 lakh" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(clarifyMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Updating plan with your clarification…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));

    await waitFor(() => {
      expect(screen.getByText(/Request cancelled in the browser/i)).toBeInTheDocument();
    });
    expect(answerInput.value).toBe("₹10 lakh");

    await act(async () => {
      resolveLateClarify?.({ ok: true, data: draftV1, status: 200 });
    });
    expect(screen.queryByText("Budget summary & allocation")).not.toBeInTheDocument();
  });

  it("recovers cleanly in CampaignIntake UI after 503 UPSTREAM_UNAVAILABLE while preserving brief and rendering Request ID", async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        error: {
          code: "HTTP_ERROR",
          status: 503,
          backendCode: "UPSTREAM_UNAVAILABLE",
          requestId: "req_live_503_ui",
          message: "LLM goal parsing failed or returned invalid structured output.",
          details: [
            {
              error: "validation_error",
              invalid_fields: ["objective"],
              mock_fallback_enabled: false,
            },
          ],
        },
      })
      .mockResolvedValueOnce({ ok: true, data: basePlan, status: 200 });

    const services: IntakeServices = {
      isConfigured: () => true,
      getHealth: vi.fn().mockResolvedValue({ ok: true, data: healthLiveGemini, status: 200 }),
      listCreators: vi.fn().mockResolvedValue({ ok: true, data: emptyCatalog, status: 200 }),
      createPlan: createMock,
      clarifyPlan: vi.fn(),
      getPlan: vi.fn().mockResolvedValue({ ok: true, data: basePlan, status: 200 }),
      refinePlan: vi.fn(),
      approvePlan: vi.fn(),
    };

    render(<CampaignIntake services={services} />);
    await waitFor(() => {
      expect(screen.getByText(/Connected · ML: live · LLM: live/i)).toBeInTheDocument();
    });

    const briefInput = screen.getByLabelText("Campaign brief") as HTMLTextAreaElement;
    const goal = "Sunscreen campaign for college students with ₹10 lakh.";
    fireEvent.change(briefInput, { target: { value: goal } });
    fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));

    await waitFor(() => {
      expect(screen.getByText(/invalid structured fields \(objective\)/i)).toBeInTheDocument();
    });
    expect(screen.getByText("Request ID: req_live_503_ui")).toBeInTheDocument();
    expect(briefInput.value).toBe(goal);

    // Manual retry succeeds without retyping
    fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));
    await waitFor(() => {
      expect(screen.getByText("Budget summary & allocation")).toBeInTheDocument();
    });
    expect(createMock).toHaveBeenCalledTimes(2);
  });

  it("formats updated backend UPSTREAM_UNAVAILABLE, VALIDATION_ERROR, and INVALID_STATE safely without leaking URLs or assuming quota", () => {
    const invalidFieldsMsg = formatApiErrorForUser({
      code: "HTTP_ERROR",
      status: 503,
      backendCode: "UPSTREAM_UNAVAILABLE",
      requestId: "req_schema_01",
      message: "LLM goal parsing failed or returned invalid structured output.",
      details: [
        {
          error: "validation_error",
          invalid_fields: ["objective", "inferred_budget_inr"],
          mock_fallback_enabled: false,
        },
      ],
    });
    expect(invalidFieldsMsg.requestId).toBe("req_schema_01");
    expect(invalidFieldsMsg.message).toContain("objective, inferred_budget_inr");
    expect(invalidFieldsMsg.message).not.toMatch(/quota/i);

    const providerTimeoutMsg = formatApiErrorForUser({
      code: "HTTP_ERROR",
      status: 503,
      backendCode: "UPSTREAM_UNAVAILABLE",
      requestId: "req_timeout_02",
      message: "Gemini plan explanation failed: TimeoutError",
      details: [
        {
          provider: "gemini",
          model: "gemini-3.1-flash-lite",
          error_type: "TimeoutError",
        },
      ],
    });
    expect(providerTimeoutMsg.requestId).toBe("req_timeout_02");
    expect(providerTimeoutMsg.message).toMatch(/timed out/i);
    expect(providerTimeoutMsg.message).toContain("gemini:gemini-3.1-flash-lite");

    // Verify unsafe details (URLs, scheme-less endpoints, stack traces, secrets) are stripped
    const unsafeDetailsMsg = formatApiErrorForUser({
      code: "HTTP_ERROR",
      status: 503,
      backendCode: "UPSTREAM_UNAVAILABLE",
      requestId: "req_unsafe_03",
      message: "Upstream error",
      details: [
        {
          provider: "generativelanguage.googleapis.com/v1beta/models",
          error_type: "Traceback line 1\nKeyError",
        },
      ],
    });
    expect(unsafeDetailsMsg.message).not.toMatch(/googleapis|v1beta|Traceback/i);
    expect(unsafeDetailsMsg.requestId).toBe("req_unsafe_03");

    const validationMsg = formatApiErrorForUser({
      code: "HTTP_ERROR",
      status: 422,
      backendCode: "VALIDATION_ERROR",
      requestId: "req_val_04",
      message: "Request payload failed schema validation.",
      details: [{ field: "body.budget_inr", issue: "greater_than", message: "Input should be > 0" }],
    });
    expect(validationMsg.message).toContain("budget_inr");
    expect(validationMsg.requestId).toBe("req_val_04");

    const invalidStateMsg = formatApiErrorForUser({
      code: "HTTP_ERROR",
      status: 409,
      backendCode: "INVALID_STATE",
      requestId: "req_state_05",
      message: "Cannot refine an approved plan.",
    });
    expect(invalidStateMsg.requestId).toBe("req_state_05");
    expect(invalidStateMsg.message).toMatch(/current status/i);
  });
});
