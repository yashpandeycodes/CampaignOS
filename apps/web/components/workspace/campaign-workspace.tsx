"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  GitCompareArrows,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { Alert, Button, Panel, PanelContent } from "@/components/ui";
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
import { PlanApprovalDialog } from "@/components/workspace/plan-approval-dialog";
import { PlanComparisonView } from "@/components/workspace/plan-comparison-view";
import { PlanRevisionStrip } from "@/components/workspace/plan-revision-strip";
import { PredictionDetailsDrawer } from "@/components/workspace/prediction-details-drawer";
import { RefinementComposer } from "@/components/workspace/refinement-composer";
import { SpecialistEvidenceDrawer } from "@/components/workspace/specialist-evidence-drawer";
import { SpecialistOverview } from "@/components/workspace/specialist-overview";
import { formatIsoDateTime } from "@/lib/formatters";
import type {
  ApprovalErrorState,
  DraftVerificationStatus,
  RefinementActivityItem,
  RefinementErrorState,
  StagedCreatorConstraints,
} from "@/lib/hooks/use-campaign-intake";
import { getComparableRevisions } from "@/lib/plan-comparison";
import { buildCampaignPredictionViewModel } from "@/lib/prediction-adapter";
import { buildSpecialistAssessmentViewModel } from "@/lib/specialist-adapter";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";
import type { AgentName, CampaignPlanResponse, CreatorProfile } from "@/types/contracts";

export interface WorkspaceRefinementProps {
  latestPlan: CampaignPlanResponse;
  revisions: readonly CampaignPlanResponse[];
  activeRevisionIndex: number;
  isViewingHistoricalRevision: boolean;
  intermediateParentMap?: Readonly<Record<string, string>>;
  compareMode?: boolean;
  onSelectRevisionIndex: (index: number) => void;
  onToggleCompareMode?: () => void;
  onSetCompareMode?: (value: boolean) => void;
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

export interface WorkspaceApprovalProps {
  isApproving: boolean;
  isCheckingStatus?: boolean;
  approvalError: ApprovalErrorState | null;
  integrationAvailable: boolean;
  onConfirmApprove: (expectedPlanId: string) => Promise<boolean> | boolean;
  onCheckSavedStatus: (planId: string) => Promise<boolean> | boolean;
  onClearApprovalError: () => void;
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
  approval?: WorkspaceApprovalProps;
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
  approval,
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

  const [approveDialogState, setApproveDialogState] = useState<{
    open: boolean;
    confirmingPlanId: string | null;
  }>({ open: false, confirmingPlanId: null });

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

  const openPredictionDrawer = (creatorId: string, targetPlanId?: string) => {
    const resolvedPlanId = targetPlanId ?? plan.plan_id;
    setSelectionState({ planId: resolvedPlanId, creatorId });
    setDrawerState({ planId: resolvedPlanId, drawer: { kind: "prediction", creatorId } });
  };

  const openEvidenceDrawer = (
    creatorId: string,
    focusAgent?: AgentName,
    targetPlanId?: string,
  ) => {
    const resolvedPlanId = targetPlanId ?? plan.plan_id;
    setSelectionState({ planId: resolvedPlanId, creatorId });
    setDrawerState({
      planId: resolvedPlanId,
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

  const comparableRevisions = useMemo(
    () => (refinement ? getComparableRevisions(refinement.revisions) : []),
    [refinement],
  );
  const comparableCount = comparableRevisions.length;
  const compareMode = Boolean(refinement?.compareMode && comparableCount >= 2);
  const latestPlan = refinement?.latestPlan ?? plan;
  const isMutating = Boolean(
    refinement?.isSubmitting ||
      refinement?.isSubmittingClarification ||
      approval?.isApproving ||
      approval?.isCheckingStatus,
  );
  const canApprovePlan = Boolean(
    approval &&
      !refinement?.isViewingHistoricalRevision &&
      latestPlan.status === "draft" &&
      Boolean(latestPlan.allocation) &&
      latestPlan.allocation?.optimizer_status !== "infeasible" &&
      plan.plan_id === latestPlan.plan_id,
  );
  const isApproveDialogOpen = Boolean(
    approveDialogState.open &&
      canApprovePlan &&
      approveDialogState.confirmingPlanId === latestPlan.plan_id,
  );
  const hasUnsubmittedRefinements = Boolean(
    refinement &&
      (refinement.instruction.trim().length > 0 ||
        refinement.stagedConstraints.pinnedIds.length > 0 ||
        refinement.stagedConstraints.excludedIds.length > 0 ||
        refinement.pendingClarification !== null),
  );

  const handleOpenApproveDialog = () => {
    if (!canApprovePlan) {
      return;
    }
    approval?.onClearApprovalError();
    setApproveDialogState({ open: true, confirmingPlanId: latestPlan.plan_id });
  };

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

      {!compareMode && plan.status === "approved" ? (
        <Alert
          variant="positive"
          icon={<CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive-text" aria-hidden="true" />}
          title="Campaign plan approved"
          description={`Plan ${plan.plan_id} was approved${
            plan.approved_at ? ` on ${formatIsoDateTime(plan.approved_at)}` : ""
          } and is locked in read-only mode. Refinement and further changes are disabled, while version comparison and evidence inspection remain available.`}
          action={
            comparableCount >= 2 && refinement?.onToggleCompareMode ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={refinement.onToggleCompareMode}
                leadingIcon={<GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Compare versions
              </Button>
            ) : undefined
          }
        />
      ) : null}

      {!compareMode ? (
        <DecisionOverview
          plan={plan}
          originalBrief={originalBrief}
          verifyStatus={verifyStatus}
          verifyError={verifyError}
          contextCollapsed={contextCollapsed}
          onExpandContext={onExpandContext}
          onVerifyPlan={onVerifyPlan}
          comparableCount={comparableCount}
          onEnterCompareMode={refinement?.onToggleCompareMode}
          canApprovePlan={canApprovePlan}
          approveDisabled={Boolean(!approval?.integrationAvailable)}
          onOpenApproveDialog={handleOpenApproveDialog}
          isMutating={isMutating}
        />
      ) : null}

      {refinement ? (
        <>
          <PlanRevisionStrip
            revisions={refinement.revisions}
            activeIndex={refinement.activeRevisionIndex}
            onSelectRevision={refinement.onSelectRevisionIndex}
            comparableCount={comparableCount}
            compareMode={compareMode}
            isMutating={isMutating}
            onToggleCompareMode={refinement.onToggleCompareMode}
          />

          {compareMode ? (
            <PlanComparisonView
              revisions={refinement.revisions}
              creatorsById={creatorsById}
              intermediateParentMap={refinement.intermediateParentMap}
              refinementActivities={refinement.activities}
              onReturnToCurrentPlan={() =>
                refinement.onSetCompareMode
                  ? refinement.onSetCompareMode(false)
                  : refinement.onToggleCompareMode?.()
              }
              onInspectCreatorForecast={(creatorId, targetPlanId) => {
                const idx = refinement.revisions.findIndex((r) => r.plan_id === targetPlanId);
                if (idx >= 0) {
                  refinement.onSelectRevisionIndex(idx);
                } else if (refinement.onSetCompareMode) {
                  refinement.onSetCompareMode(false);
                } else {
                  refinement.onToggleCompareMode?.();
                }
                openPredictionDrawer(creatorId, targetPlanId);
              }}
              onInspectCreatorEvidence={(creatorId, targetPlanId) => {
                const idx = refinement.revisions.findIndex((r) => r.plan_id === targetPlanId);
                if (idx >= 0) {
                  refinement.onSelectRevisionIndex(idx);
                } else if (refinement.onSetCompareMode) {
                  refinement.onSetCompareMode(false);
                } else {
                  refinement.onToggleCompareMode?.();
                }
                openEvidenceDrawer(creatorId, undefined, targetPlanId);
              }}
            />
          ) : (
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
          )}
        </>
      ) : null}

      {!compareMode ? (
        <>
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
                refinement.isSubmitting ||
                Boolean(approval?.isApproving)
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
            refinement.isSubmitting ||
            Boolean(approval?.isApproving)
          }
          onTogglePinCreator={refinement?.onTogglePinCreator}
          onToggleExcludeCreator={refinement?.onToggleExcludeCreator}
        />
      </div>

          {canApprovePlan && approval ? (
            <Panel padding="md" className="border-accent-border bg-subtle/60">
              <PanelContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <p className="font-heading text-sm font-semibold text-foreground">
                    Ready to finalize draft {latestPlan.plan_id}?
                  </p>
                  <p className="text-xs leading-relaxed text-secondary-text">
                    Approving locks this version in read-only mode so no further refinements can be applied to it.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  disabled={isMutating || !approval.integrationAvailable}
                  onClick={handleOpenApproveDialog}
                  leadingIcon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
                  className="shrink-0"
                >
                  Approve plan
                </Button>
              </PanelContent>
            </Panel>
          ) : null}
        </>
      ) : null}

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

      {approval ? (
        <PlanApprovalDialog
          open={isApproveDialogOpen}
          onOpenChange={(open) => {
            if (!open) {
              approval.onClearApprovalError();
              setApproveDialogState({ open: false, confirmingPlanId: null });
            }
          }}
          plan={latestPlan}
          isApproving={approval.isApproving}
          isCheckingStatus={approval.isCheckingStatus}
          approvalError={approval.approvalError}
          hasUnsubmittedRefinements={hasUnsubmittedRefinements}
          reviewFlaggedCreatorCount={specialistModel.review_flagged_creator_count}
          onConfirmApprove={(expectedPlanId) => {
            if (!approval.integrationAvailable) {
              return;
            }
            void approval.onConfirmApprove(expectedPlanId);
          }}
          onCheckSavedStatus={(planId) => {
            void approval.onCheckSavedStatus(planId);
          }}
        />
      ) : null}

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
