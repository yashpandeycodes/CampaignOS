import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import { CampaignIntake } from "@/components/campaign/campaign-intake";
import { ModelEvaluationView } from "@/components/evaluation";
import {
  buildModelEvaluationViewModel,
  DEFAULT_EVALUATION_ARTIFACTS,
} from "@/lib/evaluation-adapter";
import type { IntakeServices } from "@/lib/hooks/use-campaign-intake";
import { validateEvaluationBundle } from "@/lib/validation/evaluation-validator";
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

const emptyCatalog: CreatorListResponse = {
  total_count: 0,
  contains_simulated_data: true,
  creators: [],
};

function cloneArtifacts() {
  return structuredClone(DEFAULT_EVALUATION_ARTIFACTS) as {
    evaluationMetrics: Record<string, unknown>;
    backtestReport: Record<string, unknown>;
    modelMetadata: Record<string, unknown>;
    splitManifest: Record<string, unknown>;
  };
}

function makeServices(overrides?: Partial<IntakeServices>): IntakeServices {
  return {
    isConfigured: () => true,
    getHealth: vi.fn().mockResolvedValue({ ok: true, data: healthOk, status: 200 }),
    listCreators: vi.fn().mockResolvedValue({ ok: true, data: emptyCatalog, status: 200 }),
    createPlan: vi.fn().mockResolvedValue({ ok: true, data: originalDraft, status: 200 }),
    clarifyPlan: vi.fn(),
    getPlan: vi.fn().mockResolvedValue({ ok: true, data: originalDraft, status: 200 }),
    refinePlan: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        ...originalDraft,
        plan_id: "plan_02_revised",
        parent_plan_id: originalDraft.plan_id,
        allocation: {
          ...originalDraft.allocation!,
          budget_inr: 600_000,
          total_spend_inr: 300_000,
          unallocated_budget_inr: 300_000,
        },
      },
      status: 200,
    }),
    approvePlan: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        ...originalDraft,
        status: "approved",
        approved_at: "2026-12-25T12:00:00Z",
      },
      status: 200,
    }),
    ...overrides,
  };
}

describe("Phase 9 — ML Evaluation Artifact Validation & Adapter", () => {
  it("validates the synced aggregate artifacts cleanly with exact split totals and derived cutoff", () => {
    const validated = validateEvaluationBundle(DEFAULT_EVALUATION_ARTIFACTS);
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;

    expect(validated.totalPosts).toBe(5_516);
    expect(validated.splitManifest.split_counts).toEqual({
      train: 3_437,
      validation: 682,
      calibration: 576,
      test: 821,
    });
    expect(validated.derivedModelDataCutoffUtc).toBe("2018-04-22T23:59:59+00:00");
    expect(validated.backtest.status).toBe("ready");
  });

  it("rejects missing artifacts, fingerprint mismatches, cohort mismatches, model version drift, temporal overlap, and leaked local paths", () => {
    const missing = validateEvaluationBundle({
      evaluationMetrics: null,
      modelMetadata: DEFAULT_EVALUATION_ARTIFACTS.modelMetadata,
      splitManifest: DEFAULT_EVALUATION_ARTIFACTS.splitManifest,
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.issues.some((i) => i.code === "MISSING_ARTIFACT")).toBe(true);
    }

    const fpMismatch = cloneArtifacts();
    fpMismatch.splitManifest.dataset_fingerprint = "deadbeefdeadbeefdeadbeefdeadbeef";
    const fpResult = validateEvaluationBundle(fpMismatch);
    expect(fpResult.ok).toBe(false);
    if (!fpResult.ok) {
      expect(fpResult.issues.some((i) => i.code === "FINGERPRINT_MISMATCH")).toBe(true);
    }

    const cohortMismatch = cloneArtifacts();
    (cohortMismatch.evaluationMetrics.test_warm_history as Record<string, unknown>).n_rows = 500;
    const cohortResult = validateEvaluationBundle(cohortMismatch);
    expect(cohortResult.ok).toBe(false);
    if (!cohortResult.ok) {
      expect(cohortResult.issues.some((i) => i.code === "COHORT_MISMATCH")).toBe(true);
    }

    const versionMismatch = cloneArtifacts();
    versionMismatch.evaluationMetrics.model_version = "9.9.9";
    const versionResult = validateEvaluationBundle(versionMismatch);
    expect(versionResult.ok).toBe(false);
    if (!versionResult.ok) {
      expect(versionResult.issues.some((i) => i.code === "MODEL_VERSION_MISMATCH")).toBe(true);
    }

    const leakage = cloneArtifacts();
    const ranges = leakage.modelMetadata.split_date_ranges as Record<
      string,
      Record<string, unknown>
    >;
    ranges.validation!.prediction_at_min = "2018-02-01T00:00:00+00:00";
    const leakageResult = validateEvaluationBundle(leakage);
    expect(leakageResult.ok).toBe(false);
    if (!leakageResult.ok) {
      expect(leakageResult.issues.some((i) => i.code === "TEMPORAL_LEAKAGE")).toBe(true);
    }

    const leakedPath = cloneArtifacts();
    leakedPath.evaluationMetrics.source = "D:\\Users\\Private\\USvideos.csv";
    const pathResult = validateEvaluationBundle(leakedPath);
    expect(pathResult.ok).toBe(false);
    if (!pathResult.ok) {
      expect(pathResult.issues.some((i) => i.code === "PRIVACY_OR_PATH_LEAK")).toBe(true);
    }
  });

  it("handles missing backtest and null metric values gracefully without fabricating zeros", () => {
    const partial = cloneArtifacts();
    const overallCatboost = (
      partial.evaluationMetrics.test_overall_calibrated as Record<string, Record<string, unknown>>
    ).catboost_quantile!;
    overallCatboost.mae = null;
    overallCatboost.wape = null;

    const model = buildModelEvaluationViewModel(
      {
        evaluationMetrics: partial.evaluationMetrics,
        backtestReport: null,
        modelMetadata: partial.modelMetadata,
        splitManifest: partial.splitManifest,
      },
      { health: null, activePlan: null },
    );

    expect(model.status).toBe("ready");
    if (model.status !== "ready") return;
    expect(model.backtest.status).toBe("missing");

    render(<ModelEvaluationView evaluation={model} />);
    expect(screen.getByText(/Offline aggregate evaluation artifacts \(backend API offline\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Proxy backtest report unavailable/i)).toBeInTheDocument();
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThanOrEqual(2);
  });

  it("surfaces backtest cohort incompatibility cleanly without breaking metrics sections", () => {
    const badBacktest = cloneArtifacts();
    badBacktest.backtestReport.test_rows_evaluated = 50;

    const model = buildModelEvaluationViewModel(badBacktest, { health: healthOk, activePlan: null });
    expect(model.status).toBe("ready");
    if (model.status !== "ready") return;
    expect(model.backtest.status).toBe("invalid");

    render(<ModelEvaluationView evaluation={model} />);
    expect(screen.getByText(/Proxy backtest artifact failed validation/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/50 rows, which differs from the 821-row test cohort/i).length,
    ).toBeGreaterThanOrEqual(1);
  });
});

describe("Phase 9 — ModelEvaluationView Scientific Rigor & Navigation Preservation", () => {
  it("renders authoritative metrics, calibration, cold-start, temporal splits, 0/7 alignment, simulated backtest, and missing LLM baseline", () => {
    const model = buildModelEvaluationViewModel(DEFAULT_EVALUATION_ARTIFACTS, {
      health: healthOk,
      activePlan: originalDraft,
    });

    render(
      <ModelEvaluationView
        evaluation={model}
        returnLabel="Return to current plan"
        onReturnToCampaign={vi.fn()}
      />,
    );

    // Runtime distinction: mock ML vs offline CatBoost evaluation
    expect(
      screen.getByText(/Active runtime uses Mock ML — this benchmark covers the offline trained CatBoost artifact/i),
    ).toBeInTheDocument();

    // Model & dataset context
    expect(
      screen.getByRole("heading", { name: /Model evaluation & scientific methodology/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/5,516 unique US trending videos/i)).toBeInTheDocument();

    // Held-out overall metrics (Indian grouping formatting) & lower-is-better semantics
    expect(screen.getAllByText("11,23,116.83").length).toBeGreaterThan(0);
    expect(screen.getAllByText("28,87,717.24").length).toBeGreaterThan(0);
    expect(screen.getAllByText("72.84%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("11,19,751.54").length).toBeGreaterThan(0);
    expect(screen.getAllByText("72.62%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("↓ Lower is better").length).toBeGreaterThanOrEqual(3);

    // LLM baseline unavailable
    expect(screen.getAllByText(/LLM baseline evaluation unavailable/i).length).toBeGreaterThanOrEqual(1);

    // Conformal coverage & cold start gap
    expect(screen.getAllByText("75.88%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("78.11%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("61.95%").length).toBeGreaterThan(0);
    expect(screen.getByText("-18.0 pp vs nominal")).toBeInTheDocument();

    // Switch to Cold start tab -> fallback beats CatBoost cleanly communicated
    fireEvent.click(screen.getByRole("tab", { name: /Cold start \(n = 113\)/i }));
    expect(
      screen.getByText(/Train-median fallback .* outperforms CatBoost across MAE, RMSE, and WAPE/i),
    ).toBeInTheDocument();

    // Temporal splits & 0/7 creator identity alignment (privacy preserved)
    expect(screen.getByText("3,437")).toBeInTheDocument();
    expect(screen.getByText("682")).toBeInTheDocument();
    expect(screen.getByText("576")).toBeInTheDocument();
    expect(screen.getByText("821")).toBeInTheDocument();
    expect(screen.getByText(/0 \/ 7 matched \(0\.0%\)/i)).toBeInTheDocument();

    // Proxy backtest with simulated pricing & 4-decimal CPV + unavailable follower-first baseline
    expect(
      screen.getByText(/Simulated flat-pricing proxy backtest — does not establish real ROI or causal lift/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText("₹0.0116").length).toBeGreaterThan(0);
    expect(screen.getAllByText("₹0.0149").length).toBeGreaterThan(0);
    expect(screen.getByText(/Unavailable \(not evaluated\)/i)).toBeInTheDocument();
  });

  it("alerts when an active non-mock plan uses a different model version than the benchmark artifact", () => {
    const mismatchedPlan: CampaignPlanResponse = {
      ...originalDraft,
      metadata: {
        ...originalDraft.metadata,
        ml_is_mock: false,
        ml_model_version: "2.5.0",
      },
    };
    const model = buildModelEvaluationViewModel(DEFAULT_EVALUATION_ARTIFACTS, {
      health: { ...healthOk, ml_mode: "live" },
      activePlan: mismatchedPlan,
    });

    render(<ModelEvaluationView evaluation={model} />);
    expect(
      screen.getByText(/Model version mismatch between active plan and offline evaluation artifact/i),
    ).toBeInTheDocument();
  });

  it("preserves brief text when navigating to Model evaluation and back with no active campaign", async () => {
    render(<CampaignIntake services={makeServices()} />);

    const briefInput = screen.getByLabelText("Campaign brief") as HTMLTextAreaElement;
    fireEvent.change(briefInput, { target: { value: "Launching botanical sunscreen with ₹10L." } });

    fireEvent.click(screen.getByRole("button", { name: "Model evaluation" }));
    expect(
      screen.getByRole("heading", { name: /Model evaluation & scientific methodology/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Back to campaign brief/i }));
    expect((screen.getByLabelText("Campaign brief") as HTMLTextAreaElement).value).toBe(
      "Launching botanical sunscreen with ₹10L.",
    );
  });

  it("preserves draft, revised compare state, and approved plan state across Model evaluation visits", async () => {
    const services = makeServices();
    const { unmount } = render(
      <CampaignIntake
        services={services}
        initialPlan={originalDraft}
        initialBrief="Launch sunscreen for college students"
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Update plan/i })).toBeEnabled();
    });

    // Type refinement instruction & open Model evaluation via DecisionContextPanel link
    const refineInput = screen.getByLabelText(/Refinement instruction/i) as HTMLTextAreaElement;
    fireEvent.change(refineInput, { target: { value: "Reduce budget to ₹6L" } });

    fireEvent.click(screen.getByRole("button", { name: /View benchmark & calibration/i }));
    expect(
      screen.getByRole("heading", { name: /Model evaluation & scientific methodology/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Return to current plan/i }));
    expect((screen.getByLabelText(/Refinement instruction/i) as HTMLTextAreaElement).value).toBe(
      "Reduce budget to ₹6L",
    );

    // Refine to v2, enter Compare versions mode, visit Model evaluation, and confirm Compare mode survives
    fireEvent.click(screen.getByRole("button", { name: /Update plan/i }));
    await waitFor(() => {
      expect(screen.getAllByText("plan_02_revised").length).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getAllByRole("button", { name: /Compare versions/i })[0]!);
    expect(
      screen.getByRole("heading", { name: /Compare campaign plan versions/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Model evaluation" }));
    expect(
      screen.getByRole("heading", { name: /Model evaluation & scientific methodology/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Return to current plan/i }));
    expect(
      screen.getByRole("heading", { name: /Compare campaign plan versions/i }),
    ).toBeInTheDocument();

    // Test Approved state preservation
    unmount();
    const approvedPlan: CampaignPlanResponse = {
      ...originalDraft,
      status: "approved",
      approved_at: "2026-12-25T12:00:00Z",
    };
    render(
      <CampaignIntake
        services={services}
        initialPlan={approvedPlan}
        initialBrief="Approved sunscreen campaign"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Campaign plan approved/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Model evaluation" }));
    const navBar = screen.getByRole("button", { name: /Return to approved plan/i }).closest("div")!;
    expect(within(navBar).getByText(/Approved · Locked/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Return to approved plan/i }));
    expect(screen.getByText(/Campaign plan approved/i)).toBeInTheDocument();
    expect(screen.getByText(/Plan approved and locked/i)).toBeInTheDocument();
  });
});
