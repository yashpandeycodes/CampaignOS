import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import { BackendStatus } from "@/components/campaign/backend-status";
import { ModelEvaluationView } from "@/components/evaluation";
import { Button, Drawer, Tooltip } from "@/components/ui";
import {
  BudgetSummary,
  CampaignWorkspace,
  CreatorPredictionComparison,
  PlanComparisonView,
} from "@/components/workspace";
import {
  CREATOR_PALETTE_CLASSES,
  getCreatorColorClass,
  getCreatorPatternStyle,
} from "@/lib/creator-colors";
import {
  buildModelEvaluationViewModel,
  DEFAULT_EVALUATION_ARTIFACTS,
} from "@/lib/evaluation-adapter";
import { buildCampaignPredictionViewModel } from "@/lib/prediction-adapter";
import type { CampaignPlanResponse, HealthResponse } from "@/types/contracts";

const basePlan = campaignPlanExample as CampaignPlanResponse;

const mockHealth: HealthResponse = {
  status: "ok",
  schema_version: "1.0.0",
  ml_mode: "mock",
  llm_mode: "mock",
  optimizer_mode: "ortools",
  creator_data_source: "simulated",
};

function DetachedTriggerDrawerHarness() {
  const [open, setOpen] = useState(false);
  const [showTrigger, setShowTrigger] = useState(true);

  return (
    <div>
      <main id="main-content" tabIndex={-1}>
        <p>Main region</p>
        {showTrigger ? (
          <Button
            type="button"
            onClick={() => {
              setOpen(true);
              setShowTrigger(false);
            }}
          >
            Detached Open
          </Button>
        ) : null}
      </main>
      <Drawer open={open} onOpenChange={setOpen} title="Test Overlay Drawer">
        <p>Drawer body</p>
        <Button type="button" onClick={() => setOpen(false)}>
          Dismiss Drawer
        </Button>
      </Drawer>
    </div>
  );
}

describe("Phase 11 — Responsive Design, Color & Pattern Separation, and Accessibility", () => {
  it("assigns distinct palette colors and pattern overlays across all 7 simulated creators without cr_001/cr_007 collision", () => {
    expect(CREATOR_PALETTE_CLASSES.length).toBeGreaterThanOrEqual(8);

    const creatorIds = [
      "cr_001",
      "cr_002",
      "cr_003",
      "cr_004",
      "cr_005",
      "cr_006",
      "cr_007",
    ];
    const mappedColors = creatorIds.map((id) => getCreatorColorClass(id));
    expect(new Set(mappedColors).size).toBe(creatorIds.length);

    const patternOverlays = creatorIds
      .map((id) => getCreatorPatternStyle(id)?.backgroundImage)
      .filter(Boolean);
    expect(patternOverlays.length).toBeGreaterThanOrEqual(6);
  });

  it("maintains proper h1 -> h2 heading hierarchy in empty and invalid state views", () => {
    render(
      <div>
        <h1>Workspace Overview</h1>
        <BudgetSummary allocation={null} selectedCreatorId={null} onSelectCreator={vi.fn()} />
      </div>,
    );
    expect(screen.getByRole("heading", { level: 2, name: /Budget allocation unavailable/i })).toBeInTheDocument();

    const { rerender } = render(
      <PlanComparisonView revisions={[basePlan]} onReturnToCurrentPlan={vi.fn()} />,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: /Compare campaign plan versions/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: /At least two valid plans are needed/i }),
    ).toBeInTheDocument();

    const invalidEvaluation = buildModelEvaluationViewModel(
      {
        ...DEFAULT_EVALUATION_ARTIFACTS,
        evaluationMetrics: {},
      },
      { health: mockHealth },
    );
    expect(invalidEvaluation.status).toBe("invalid");

    rerender(<ModelEvaluationView evaluation={invalidEvaluation} />);
    expect(
      screen.getByRole("heading", { level: 1, name: /Model evaluation & scientific methodology/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: /ML evaluation artifacts unavailable or invalid/i }),
    ).toBeInTheDocument();
  });

  it("preserves full connected status text for screen readers and exposes technical provenance", () => {
    render(<BackendStatus status="available" health={mockHealth} />);
    expect(
      screen.getByText(/Connected · Mock ML\/LLM · simulated creators/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Schema v1\.0\.0 · ML: mock · LLM: mock · Optimizer: ortools · Creators: simulated/i),
    ).toBeInTheDocument();
  });

  it("keeps Tooltip interactive on hover and isolates Escape key handling when open", () => {
    const outerKeyDown = vi.fn();
    render(
      <div onKeyDown={outerKeyDown}>
        <Tooltip content="Detailed explanation text">
          <button type="button">Hover target</button>
        </Tooltip>
      </div>,
    );

    const trigger = screen.getByRole("button", { name: "Hover target" });
    fireEvent.mouseEnter(trigger);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Detailed explanation text");

    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(outerKeyDown).not.toHaveBeenCalled();
  });

  it("renders Drawer as a non-aside dialog, marks background siblings hidden, and falls back to #main-content when trigger unmounts", async () => {
    render(<DetachedTriggerDrawerHarness />);

    const trigger = screen.getByRole("button", { name: "Detached Open" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "Test Overlay Drawer" });
    expect(dialog.tagName).toBe("DIV");
    expect(dialog.closest("[data-overlay-portal='true']")).not.toBeNull();

    const mainEl = document.getElementById("main-content")!;
    expect(mainEl.closest("[aria-hidden='true'], [inert]")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss Drawer" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(document.activeElement).toBe(mainEl);
    });
  });

  it("renders valid whisker bound ticks in CreatorPredictionComparison using bg-border-control", () => {
    const predictionModel = buildCampaignPredictionViewModel(basePlan);
    const { container } = render(
      <CreatorPredictionComparison
        predictionModel={predictionModel}
        selectedCreatorId={null}
        onSelectCreator={vi.fn()}
        onInspectCreator={vi.fn()}
      />,
    );

    expect(container.querySelectorAll(".bg-border-control").length).toBeGreaterThanOrEqual(2);
    expect(container.querySelectorAll(".bg-control-border").length).toBe(0);
  });

  it("orders budget/prediction/specialist evaluation before conversational refinement in CampaignWorkspace", () => {
    const { container } = render(
      <CampaignWorkspace
        plan={basePlan}
        originalBrief="Launch sunscreen campaign"
        verifyStatus="idle"
        onVerifyPlan={vi.fn()}
        onEditBrief={vi.fn()}
        onStartNewBrief={vi.fn()}
        refinement={{
          latestPlan: basePlan,
          revisions: [basePlan],
          activeRevisionIndex: 0,
          isViewingHistoricalRevision: false,
          onSelectRevisionIndex: vi.fn(),
          instruction: "",
          onInstructionChange: vi.fn(),
          onPopulateSuggestion: vi.fn(),
          stagedConstraints: { pinnedIds: [], excludedIds: [] },
          onTogglePinCreator: vi.fn(),
          onToggleExcludeCreator: vi.fn(),
          onClearStagedConstraints: vi.fn(),
          validationError: null,
          submitError: null,
          isSubmitting: false,
          integrationAvailable: true,
          onSubmit: vi.fn(),
          pendingClarification: null,
          clarificationAnswers: {},
          clarificationValidationErrors: {},
          isSubmittingClarification: false,
          clarificationError: null,
          onClarificationAnswerChange: vi.fn(),
          onSubmitClarification: vi.fn(),
          onDismissClarification: vi.fn(),
          activities: [],
        }}
      />,
    );

    const budgetSection = container.querySelector("#budget-section");
    const specialistSection = container.querySelector("#specialist-assessment");
    const refineSection = container.querySelector("#refine-section");

    expect(budgetSection).not.toBeNull();
    expect(specialistSection).not.toBeNull();
    expect(refineSection).not.toBeNull();

    const budgetBeforeSpecialist = Boolean(
      budgetSection!.compareDocumentPosition(specialistSection!) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const specialistBeforeRefine = Boolean(
      specialistSection!.compareDocumentPosition(refineSection!) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(budgetBeforeSpecialist).toBe(true);
    expect(specialistBeforeRefine).toBe(true);

    expect(
      screen.getByRole("link", { name: /Context & provenance/i }),
    ).toHaveAttribute("href", "#decision-context");
  });
});
