import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import upstreamLlmBaselineResults from "../../../../reports/llm_baseline_results.json";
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
    llmBaselineResults: Record<string, unknown>;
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
    expect(validated.llmBaseline.status).toBe("ready");
    if (validated.llmBaseline.status === "ready") {
      expect(validated.llmBaseline.report).toEqual(upstreamLlmBaselineResults);
      expect(validated.llmBaseline.report.creator_names_sent).toBe(false);
    }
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
    fireEvent.click(screen.getByRole("button", { name: "Technical Audit" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Technical Audit" }));
    expect(screen.getByText(/Proxy backtest artifact failed validation/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/50 rows, which differs from the 821-row test cohort/i).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("rejects inconsistent LLM counts, invalid metrics, fingerprint drift, and privacy violations without crashing CatBoost evaluation", () => {
    const mismatchedCounts = cloneArtifacts();
    mismatchedCounts.llmBaselineResults.failed_rows = 10;
    const countCheck = validateEvaluationBundle(mismatchedCounts);
    expect(countCheck.ok).toBe(true);
    if (countCheck.ok) {
      expect(countCheck.llmBaseline.status).toBe("invalid");
      if (countCheck.llmBaseline.status === "invalid") {
        expect(countCheck.llmBaseline.issues.some((i) => i.code === "INVARIANT_ERROR")).toBe(true);
      }
    }

    const oversizedSample = cloneArtifacts();
    oversizedSample.llmBaselineResults.requested_rows = 900;
    const oversizedCheck = validateEvaluationBundle(oversizedSample);
    expect(oversizedCheck.ok).toBe(true);
    if (oversizedCheck.ok) {
      expect(oversizedCheck.llmBaseline.status).toBe("invalid");
    }

    const subCohortDrift = cloneArtifacts();
    (subCohortDrift.llmBaselineResults.same_subset_recent_mean_baseline as Record<string, unknown>).n_rows = 80;
    const driftCheck = validateEvaluationBundle(subCohortDrift);
    expect(driftCheck.ok).toBe(true);
    if (driftCheck.ok) {
      expect(driftCheck.llmBaseline.status).toBe("invalid");
    }

    const negativeMetric = cloneArtifacts();
    (negativeMetric.llmBaselineResults.llm_baseline_metrics as Record<string, unknown>).mae = -5;
    const metricCheck = validateEvaluationBundle(negativeMetric);
    expect(metricCheck.ok).toBe(true);
    if (metricCheck.ok) {
      expect(metricCheck.llmBaseline.status).toBe("invalid");
    }

    const leakedNames = cloneArtifacts();
    leakedNames.llmBaselineResults.creator_names_sent = true;
    const privacyCheck = validateEvaluationBundle(leakedNames);
    expect(privacyCheck.ok).toBe(true);
    if (privacyCheck.ok) {
      expect(privacyCheck.llmBaseline.status).toBe("invalid");
      if (privacyCheck.llmBaseline.status === "invalid") {
        expect(
          privacyCheck.llmBaseline.issues.some((i) => i.code === "PRIVACY_OR_PATH_LEAK"),
        ).toBe(true);
      }
    }

    const badRenderModel = buildModelEvaluationViewModel(leakedNames, {
      health: healthOk,
      activePlan: null,
    });
    expect(badRenderModel.status).toBe("ready");
    render(<ModelEvaluationView evaluation={badRenderModel} />);
    fireEvent.click(screen.getByRole("button", { name: "Technical Audit" }));
    expect(
      screen.getByText(/LLM-only forecasting benchmark failed validation/i),
    ).toBeInTheDocument();

    const missingLlm = cloneArtifacts();
    const missingModel = buildModelEvaluationViewModel(
      {
        evaluationMetrics: missingLlm.evaluationMetrics,
        backtestReport: missingLlm.backtestReport,
        modelMetadata: missingLlm.modelMetadata,
        splitManifest: missingLlm.splitManifest,
        llmBaselineResults: null,
      },
      { health: healthOk, activePlan: null },
    );
    expect(missingModel.status).toBe("ready");
    render(<ModelEvaluationView evaluation={missingModel} />);
    const auditButtons = screen.getAllByRole("button", { name: "Technical Audit" });
    fireEvent.click(auditButtons[auditButtons.length - 1]!);
    expect(screen.getAllByText(/LLM-only forecasting benchmark unavailable/i).length).toBeGreaterThanOrEqual(1);
  });
});

describe("Phase 9 — ModelEvaluationView Scientific Rigor & Navigation Preservation", () => {
  it("renders authoritative CatBoost metrics, synchronized LLM subset benchmark with exact WAPE %, cohort separation, and limitations", () => {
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

    // Executive View is default with plain-English verdict & humanized figures
    expect(screen.getByRole("button", { name: "Executive View" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Ready for directional planning/i)).toBeInTheDocument();
    expect(screen.getByText(/86\.0M views/i)).toBeInTheDocument();
    expect(screen.getByText(/\+28\.2% more views/i)).toBeInTheDocument();
    expect(screen.getByText(/Creator names kept private/i)).toBeInTheDocument();

    // Switch to Technical Audit to verify all detailed scientific audit metrics remain intact
    fireEvent.click(screen.getByRole("button", { name: "Technical Audit" }));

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

    // Dedicated LLM-only forecasting benchmark (paired n = 82 subset only; strict separation from n = 821 CatBoost)
    const llmRegion = screen.getByRole("region", { name: /LLM-only forecasting benchmark/i });
    expect(
      within(llmRegion).getByRole("heading", { level: 2, name: /LLM-only forecasting benchmark/i }),
    ).toBeInTheDocument();
    expect(within(llmRegion).getByText("gemini-3.1-flash-lite")).toBeInTheDocument();
    expect(within(llmRegion).getByText(/82 \/ 100 \(82% completion\)/i)).toBeInTheDocument();
    expect(within(llmRegion).getByText(/18 failed & excluded/i)).toBeInTheDocument();
    expect(within(llmRegion).getByText(/creator_names_sent: false/i)).toBeInTheDocument();
    expect(within(llmRegion).getByText(/not comparable to full-test CatBoost \(n = 821\)/i)).toBeInTheDocument();
    expect(within(llmRegion).getAllByText("11,13,725.74").length).toBeGreaterThan(0);
    expect(within(llmRegion).getAllByText("24,68,727.16").length).toBeGreaterThan(0);
    expect(within(llmRegion).getAllByText("70.4055%").length).toBeGreaterThan(0);
    expect(within(llmRegion).getAllByText("72.3821%").length).toBeGreaterThan(0);
    expect(within(llmRegion).getAllByText("70.9743%").length).toBeGreaterThan(0);
    expect(within(llmRegion).getAllByText(/Same-subset recent mean baseline/i).length).toBeGreaterThanOrEqual(4);
    expect(within(llmRegion).getAllByText(/Same-subset recent median baseline/i).length).toBeGreaterThanOrEqual(4);
    expect(within(llmRegion).getAllByText("No (point estimate only)").length).toBe(3);

    // Ensure no shared CatBoost-vs-Gemini leaderboard exists in either benchmark table
    const catboostRegion = screen.getByRole("region", {
      name: /Historical baseline & CatBoost ML comparison/i,
    });
    expect(within(catboostRegion).queryByText(/gemini-3\.1-flash-lite/i)).not.toBeInTheDocument();
    const llmTable = within(llmRegion).getByRole("table");
    expect(within(llmTable).queryByText(/CatBoost/i)).not.toBeInTheDocument();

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
    expect(screen.getByText(/Ready for directional planning/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Technical Audit" }));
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
    expect(screen.getByText(/Ready for directional planning/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Technical Audit" }));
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
    expect(screen.getByText(/Ready for directional planning/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Technical Audit" }));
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
