"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, RotateCcw } from "lucide-react";
import { Alert, Button } from "@/components/ui";
import { AgentDisagreementsSection } from "@/components/workspace/agent-disagreements-section";
import { BudgetSummary } from "@/components/workspace/budget-summary";
import { CampaignPerformanceOverview } from "@/components/workspace/campaign-performance-overview";
import { CreatorAllocationTable } from "@/components/workspace/creator-allocation-table";
import { CreatorPredictionComparison } from "@/components/workspace/creator-prediction-comparison";
import {
  CreatorSpecialistMatrix,
  DEFAULT_SPECIALIST_FILTERS,
  type SpecialistFilterState,
} from "@/components/workspace/creator-specialist-matrix";
import { DecisionOverview } from "@/components/workspace/decision-overview";
import { PlanRevisionStrip } from "@/components/workspace/plan-revision-strip";
import { PredictionDetailsDrawer } from "@/components/workspace/prediction-details-drawer";
import { RefinementComposer } from "@/components/workspace/refinement-composer";
import { SpecialistEvidenceDrawer } from "@/components/workspace/specialist-evidence-drawer";
import { SpecialistOverview } from "@/components/workspace/specialist-overview";
import type {
  DraftVerificationStatus,
  RefinementActivityItem,
  RefinementErrorState,
  StagedCreatorConstraints,
} from "@/lib/hooks/use-campaign-intake";
import { buildCampaignPredictionViewModel } from "@/lib/prediction-adapter";
import { buildSpecialistAssessmentViewModel } from "@/lib/specialist-adapter";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";
import type { AgentName, CampaignPlanResponse, CreatorProfile } from "@/types/contracts";

export interface WorkspaceRefinementProps {
  latestPlan: CampaignPlanResponse;
  revisions: readonly CampaignPlanResponse[];
  activeRevisionIndex: number;
  isViewingHistoricalRevision: boolean;
  onSelectRevisionIndex: (index: number) => void;
  instruction: string;
  onInstructionChange: (value: string) => void;
  onPopulateSuggestion: (suggestion: string) => void;
  stagedConstraints: StagedCreatorConstraints;
  onTogglePinCreator: (creatorId: string) => void;
  onToggleExcludeCreator: (creatorId: string) => void;
  onClearStagedConstraints: () => void;
  validationError: string | null;
  submitError: RefinementErrorState | null;
  isSubmitting: boolean;
  integrationAvailable: boolean;
  onSubmit: () => void;
  pendingClarification: CampaignPlanResponse | null;
  clarificationAnswers: Record<string, string>;
  clarificationValidationErrors: Record<string, string>;
  isSubmittingClarification: boolean;
  clarificationError: RefinementErrorState | null;
  onClarificationAnswerChange: (questionId: string, value: string) => void;
  onSubmitClarification: () => void;
  onDismissClarification: () => void;
  activities: readonly RefinementActivityItem[];
}

export interface CampaignWorkspaceProps {
  plan: CampaignPlanResponse;
  originalBrief: string;
  verifyStatus: DraftVerificationStatus;
  verifyError?: string | null;
  creatorsById?: Readonly<Record<string, CreatorProfile>>;
  contextCollapsed?: boolean;
  onExpandContext?: () => void;
  onVerifyPlan: () => void;
  onEditBrief: () => void;
  onStartNewBrief: () => void;
  refinement?: WorkspaceRefinementProps;
}

type ActiveDrawerState =
  | { kind: "prediction"; creatorId: string }
  | { kind: "evidence"; creatorId: string; focusAgent?: AgentName }
  | null;

export function CampaignWorkspace({
  plan,
  originalBrief,
  verifyStatus,
  verifyError = null,
  creatorsById,
  contextCollapsed = false,
  onExpandContext,
  onVerifyPlan,
  onEditBrief,
  onStartNewBrief,
  refinement,
}: CampaignWorkspaceProps) {
  const [selectionState, setSelectionState] = useState<{
    planId: string;
    creatorId: string | null;
  }>({ planId: plan.plan_id, creatorId: null });

  const [drawerState, setDrawerState] = useState<{
    planId: string;
    drawer: ActiveDrawerState;
  }>({ planId: plan.plan_id, drawer: null });

  const [filterState, setFilterState] = useState<{
    planId: string;
    filters: SpecialistFilterState;
  }>({ planId: plan.plan_id, filters: DEFAULT_SPECIALIST_FILTERS });

  const selectedCreatorId =
    selectionState.planId === plan.plan_id ? selectionState.creatorId : null;
  const activeDrawer =
    drawerState.planId === plan.plan_id ? drawerState.drawer : null;
  const specialistFilters =
    filterState.planId === plan.plan_id
      ? filterState.filters
      : DEFAULT_SPECIALIST_FILTERS;

  const setSelectedCreatorId = (creatorId: string | null) => {
    setSelectionState({ planId: plan.plan_id, creatorId });
  };

  const setSpecialistFilters = (filters: SpecialistFilterState) => {
    setFilterState({ planId: plan.plan_id, filters });
  };

  const handleToggleOverviewAgentFilter = (agent: AgentName) => {
    const nextAgent = specialistFilters.agent === agent ? "all" : agent;
    setSpecialistFilters({
      ...specialistFilters,
      agent: nextAgent,
    });
  };

  const openPredictionDrawer = (creatorId: string) => {
    setSelectionState({ planId: plan.plan_id, creatorId });
    setDrawerState({ planId: plan.plan_id, drawer: { kind: "prediction", creatorId } });
  };

  const openEvidenceDrawer = (creatorId: string, focusAgent?: AgentName) => {
    setSelectionState({ planId: plan.plan_id, creatorId });
    setDrawerState({
      planId: plan.plan_id,
      drawer: { kind: "evidence", creatorId, focusAgent },
    });
  };

  const handleDrawerOpenChange = (open: boolean) => {
    if (!open) {
      setDrawerState({ planId: plan.plan_id, drawer: null });
    }
  };

  const predictionModel = useMemo(
    () => buildCampaignPredictionViewModel(plan, creatorsById),
    [plan, creatorsById],
  );

  const specialistModel = useMemo(
    () => buildSpecialistAssessmentViewModel(plan, creatorsById),
    [plan, creatorsById],
  );

  const inspectedPredictionCreator = useMemo(
    () =>
      activeDrawer?.kind === "prediction"
        ? (predictionModel.creator_predictions.find(
            (row) => row.creator_id === activeDrawer.creatorId,
          ) ?? null)
        : null,
    [activeDrawer, predictionModel.creator_predictions],
  );

  const inspectedEvidenceCreator = useMemo(
    () =>
      activeDrawer?.kind === "evidence"
        ? (specialistModel.creators.find(
            (row) => row.creator_id === activeDrawer.creatorId,
          ) ?? null)
        : null,
    [activeDrawer, specialistModel.creators],
  );

  const { metadata, allocation, plan_explanation: explanation } = plan;
  const hasSimulatedOrMock =
    metadata.ml_is_mock || metadata.llm_is_mock || metadata.data_contains_simulated_fields;

  const provenanceSummary = [
    metadata.ml_is_mock
      ? `ML: Mock (${metadata.ml_model_name} ${metadata.ml_model_version})`
      : `ML: ${metadata.ml_model_name} ${metadata.ml_model_version}`,
    metadata.llm_is_mock ? `LLM: Mock (${metadata.llm_provider})` : `LLM: ${metadata.llm_provider}`,
    metadata.data_contains_simulated_fields
      ? "Creators: Simulated profiles & pricing"
      : "Creators: Real dataset",
  ].join(" · ");

  const hasDisagreementOrReview =
    specialistModel.disagreements.length > 0 || specialistModel.review_flagged_creator_count > 0;

  return (
    <div className="space-y-5">
      {hasSimulatedOrMock ? (
        <Alert
          variant="review"
          title="Demo mode · Mock & simulated outputs"
          description={
            explanation?.simulated_data_notice ??
            "This draft contains mock or simulated outputs and does not represent verified historical performance or real spend."
          }
        >
          <p className="mt-1.5 text-xs text-muted-text">{provenanceSummary}</p>
        </Alert>
      ) : null}

      <DecisionOverview
        plan={plan}
        originalBrief={originalBrief}
        verifyStatus={verifyStatus}
        verifyError={verifyError}
        contextCollapsed={contextCollapsed}
        onExpandContext={onExpandContext}
        onVerifyPlan={onVerifyPlan}
      />

      {refinement ? (
        <>
          <PlanRevisionStrip
            revisions={refinement.revisions}
            activeIndex={refinement.activeRevisionIndex}
            onSelectRevision={refinement.onSelectRevisionIndex}
          />

          <RefinementComposer
            latestPlan={refinement.latestPlan}
            isViewingHistoricalRevision={refinement.isViewingHistoricalRevision}
            onReturnToLatest={() =>
              refinement.onSelectRevisionIndex(refinement.revisions.length - 1)
            }
            instruction={refinement.instruction}
            onInstructionChange={refinement.onInstructionChange}
            onPopulateSuggestion={refinement.onPopulateSuggestion}
            stagedConstraints={refinement.stagedConstraints}
            onTogglePin={refinement.onTogglePinCreator}
            onToggleExclude={refinement.onToggleExcludeCreator}
            onClearStaged={refinement.onClearStagedConstraints}
            validationError={refinement.validationError}
            submitError={refinement.submitError}
            isSubmitting={refinement.isSubmitting}
            integrationAvailable={refinement.integrationAvailable}
            onSubmit={refinement.onSubmit}
            pendingClarification={refinement.pendingClarification}
            clarificationAnswers={refinement.clarificationAnswers}
            clarificationValidationErrors={refinement.clarificationValidationErrors}
            isSubmittingClarification={refinement.isSubmittingClarification}
            clarificationError={refinement.clarificationError}
            onClarificationAnswerChange={refinement.onClarificationAnswerChange}
            onSubmitClarification={refinement.onSubmitClarification}
            onDismissClarification={refinement.onDismissClarification}
            activities={refinement.activities}
            creatorsById={creatorsById}
            revisions={refinement.revisions}
            onSelectRevisionIndex={refinement.onSelectRevisionIndex}
          />
        </>
      ) : null}

      {/* Compact in-page section anchors */}
      <nav
        aria-label="Decision workspace sections"
        className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2 text-xs shadow-[var(--shadow-card)]"
      >
        <span className="font-medium text-muted-text">Jump to:</span>
        {refinement ? (
          <a
            href="#refine-section"
            className={cn(
              "rounded-[var(--radius-sm)] px-2 py-1 font-medium text-secondary-text hover:bg-hover hover:text-foreground",
              FOCUS_RING_CLASS,
            )}
          >
            Refine plan
          </a>
        ) : null}
        <a
          href="#budget-section"
          className={cn(
            "rounded-[var(--radius-sm)] px-2 py-1 font-medium text-secondary-text hover:bg-hover hover:text-foreground",
            FOCUS_RING_CLASS,
          )}
        >
          Budget & allocation
        </a>
        <a
          href="#predictions-section"
          className={cn(
            "rounded-[var(--radius-sm)] px-2 py-1 font-medium text-secondary-text hover:bg-hover hover:text-foreground",
            FOCUS_RING_CLASS,
          )}
        >
          Predictions
        </a>
        <a
          href="#agent-disagreements"
          className={cn(
            "rounded-[var(--radius-sm)] px-2 py-1 font-medium text-secondary-text hover:bg-hover hover:text-foreground",
            FOCUS_RING_CLASS,
          )}
        >
          Disagreements ({specialistModel.disagreements.length})
        </a>
        <a
          href="#specialist-assessment"
          className={cn(
            "rounded-[var(--radius-sm)] px-2 py-1 font-medium text-secondary-text hover:bg-hover hover:text-foreground",
            FOCUS_RING_CLASS,
          )}
        >
          Specialist assessment ({specialistModel.total_recommendations})
        </a>
      </nav>

      {hasDisagreementOrReview ? (
        <Alert
          variant="review"
          icon={
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />
          }
          title={
            specialistModel.disagreements.length > 0
              ? `${specialistModel.disagreements.length} specialist ${
                  specialistModel.disagreements.length === 1 ? "disagreement" : "disagreements"
                } recorded`
              : `${specialistModel.review_flagged_creator_count} ${
                  specialistModel.review_flagged_creator_count === 1 ? "creator has" : "creators have"
                } specialist review checks`
          }
          description={
            specialistModel.disagreements.length > 0
              ? "Review the recorded specialist conflicts, backend resolutions, and allocation impacts before finalizing this draft."
              : "One or more creators carry review-recommended or hold notes (such as insufficient topic series or sample size checks) to verify."
          }
        >
          <div className="mt-2 flex flex-wrap gap-3 text-xs font-medium">
            {specialistModel.disagreements.length > 0 ? (
              <a
                href="#agent-disagreements"
                className={cn("rounded-[var(--radius-sm)] text-review-text underline", FOCUS_RING_CLASS)}
              >
                View disagreements & resolutions
              </a>
            ) : null}
            <a
              href="#specialist-matrix"
              className={cn("rounded-[var(--radius-sm)] text-review-text underline", FOCUS_RING_CLASS)}
            >
              Inspect creator evidence
            </a>
          </div>
        </Alert>
      ) : null}

      <div id="budget-section" className="scroll-mt-20 space-y-5">
        <BudgetSummary
          allocation={allocation}
          selectedCreatorId={selectedCreatorId}
          onSelectCreator={setSelectedCreatorId}
        />
      </div>

      <div id="predictions-section" className="scroll-mt-20 space-y-5">
        <CampaignPerformanceOverview predictionModel={predictionModel} />

        {allocation ? (
          <>
            <CreatorPredictionComparison
              predictionModel={predictionModel}
              selectedCreatorId={selectedCreatorId}
              onSelectCreator={setSelectedCreatorId}
              onInspectCreator={openPredictionDrawer}
            />

            <CreatorAllocationTable
              allocations={allocation.allocations}
              skippedCandidates={allocation.skipped_candidates}
              creatorsById={creatorsById}
              selectedCreatorId={selectedCreatorId}
              onSelectCreator={setSelectedCreatorId}
              onInspectCreator={openPredictionDrawer}
              stagedConstraints={refinement?.stagedConstraints}
              constraintActionsDisabled={
                !refinement ||
                refinement.latestPlan.status === "approved" ||
                refinement.isViewingHistoricalRevision ||
                refinement.isSubmitting
              }
              onTogglePinCreator={refinement?.onTogglePinCreator}
              onToggleExcludeCreator={refinement?.onToggleExcludeCreator}
            />
          </>
        ) : null}
      </div>

      <AgentDisagreementsSection
        disagreements={specialistModel.disagreements}
        onInspectCreatorEvidence={(creatorId) => openEvidenceDrawer(creatorId)}
      />

      <div id="specialist-assessment" className="scroll-mt-20 space-y-5">
        <SpecialistOverview
          agents={specialistModel.agents}
          totalRecommendations={specialistModel.total_recommendations}
          activeAgentFilter={specialistFilters.agent}
          onToggleAgentFilter={handleToggleOverviewAgentFilter}
        />

        <CreatorSpecialistMatrix
          creators={specialistModel.creators}
          filters={specialistFilters}
          onFiltersChange={setSpecialistFilters}
          selectedCreatorId={selectedCreatorId}
          onSelectCreator={setSelectedCreatorId}
          onInspectCreatorEvidence={openEvidenceDrawer}
          stagedConstraints={refinement?.stagedConstraints}
          constraintActionsDisabled={
            !refinement ||
            refinement.latestPlan.status === "approved" ||
            refinement.isViewingHistoricalRevision ||
            refinement.isSubmitting
          }
          onTogglePinCreator={refinement?.onTogglePinCreator}
          onToggleExcludeCreator={refinement?.onToggleExcludeCreator}
        />
      </div>

      <PredictionDetailsDrawer
        open={inspectedPredictionCreator !== null}
        onOpenChange={handleDrawerOpenChange}
        predictionModel={predictionModel}
        creator={inspectedPredictionCreator}
      />

      <SpecialistEvidenceDrawer
        open={inspectedEvidenceCreator !== null}
        onOpenChange={handleDrawerOpenChange}
        creator={inspectedEvidenceCreator}
        focusAgent={activeDrawer?.kind === "evidence" ? activeDrawer.focusAgent : undefined}
        asOfDate={specialistModel.as_of_date}
        onSwitchToPrediction={(creatorId) => openPredictionDrawer(creatorId)}
      />

      <div className="flex flex-col-reverse items-stretch justify-between gap-2 pt-1 sm:flex-row sm:items-center">
        <Button
          type="button"
          variant="ghost"
          size="md"
          onClick={onEditBrief}
          leadingIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
          className="w-full sm:w-auto"
        >
          Edit brief
        </Button>
        <Button
          type="button"
          variant="outline"
          size="md"
          onClick={onStartNewBrief}
          leadingIcon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
          className="w-full sm:w-auto"
        >
          Start new campaign
        </Button>
      </div>
    </div>
  );
}
