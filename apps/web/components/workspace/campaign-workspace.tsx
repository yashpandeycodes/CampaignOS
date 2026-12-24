"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { Alert, Button } from "@/components/ui";
import { BudgetSummary } from "@/components/workspace/budget-summary";
import { CampaignPerformanceOverview } from "@/components/workspace/campaign-performance-overview";
import { CreatorAllocationTable } from "@/components/workspace/creator-allocation-table";
import { CreatorPredictionComparison } from "@/components/workspace/creator-prediction-comparison";
import { DecisionOverview } from "@/components/workspace/decision-overview";
import { PredictionDetailsDrawer } from "@/components/workspace/prediction-details-drawer";
import { SpecialistAgentsSummary } from "@/components/workspace/specialist-agents-summary";
import type { DraftVerificationStatus } from "@/lib/hooks/use-campaign-intake";
import { buildCampaignPredictionViewModel } from "@/lib/prediction-adapter";
import type { CampaignPlanResponse, CreatorProfile } from "@/types/contracts";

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
}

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
}: CampaignWorkspaceProps) {
  const [selectionState, setSelectionState] = useState<{
    planId: string;
    creatorId: string | null;
  }>({ planId: plan.plan_id, creatorId: null });
  const [drawerState, setDrawerState] = useState<{
    planId: string;
    creatorId: string | null;
  }>({ planId: plan.plan_id, creatorId: null });

  const selectedCreatorId =
    selectionState.planId === plan.plan_id ? selectionState.creatorId : null;
  const inspectedCreatorId =
    drawerState.planId === plan.plan_id ? drawerState.creatorId : null;

  const setSelectedCreatorId = (creatorId: string | null) => {
    setSelectionState({ planId: plan.plan_id, creatorId });
  };

  const openCreatorDrawer = (creatorId: string) => {
    setSelectionState({ planId: plan.plan_id, creatorId });
    setDrawerState({ planId: plan.plan_id, creatorId });
  };

  const handleDrawerOpenChange = (open: boolean) => {
    if (!open) {
      setDrawerState({ planId: plan.plan_id, creatorId: null });
    }
  };

  const predictionModel = useMemo(
    () => buildCampaignPredictionViewModel(plan, creatorsById),
    [plan, creatorsById],
  );

  const inspectedCreator = useMemo(
    () =>
      inspectedCreatorId
        ? (predictionModel.creator_predictions.find(
            (row) => row.creator_id === inspectedCreatorId,
          ) ?? null)
        : null,
    [inspectedCreatorId, predictionModel.creator_predictions],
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

      <BudgetSummary
        allocation={allocation}
        selectedCreatorId={selectedCreatorId}
        onSelectCreator={setSelectedCreatorId}
      />

      <CampaignPerformanceOverview predictionModel={predictionModel} />

      {allocation ? (
        <>
          <CreatorPredictionComparison
            predictionModel={predictionModel}
            selectedCreatorId={selectedCreatorId}
            onSelectCreator={setSelectedCreatorId}
            onInspectCreator={openCreatorDrawer}
          />

          <CreatorAllocationTable
            allocations={allocation.allocations}
            skippedCandidates={allocation.skipped_candidates}
            creatorsById={creatorsById}
            selectedCreatorId={selectedCreatorId}
            onSelectCreator={setSelectedCreatorId}
            onInspectCreator={openCreatorDrawer}
          />
        </>
      ) : null}

      <SpecialistAgentsSummary recommendations={plan.agent_recommendations} />

      <PredictionDetailsDrawer
        open={inspectedCreator !== null}
        onOpenChange={handleDrawerOpenChange}
        predictionModel={predictionModel}
        creator={inspectedCreator}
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
