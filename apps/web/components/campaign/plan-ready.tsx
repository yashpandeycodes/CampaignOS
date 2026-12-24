"use client";

import { ArrowLeft, CheckCircle2, FileCheck2, RotateCcw } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Divider,
  Panel,
  PanelContent,
  PanelDescription,
  PanelFooter,
  PanelHeader,
  PanelTitle,
} from "@/components/ui";
import { formatInr, formatIsoDate } from "@/lib/formatters";
import type { DraftVerificationStatus } from "@/lib/hooks/use-campaign-intake";
import type { CampaignPlanResponse } from "@/types/contracts";

export interface PlanReadyProps {
  plan: CampaignPlanResponse;
  originalBrief: string;
  verifyStatus: DraftVerificationStatus;
  verifyError?: string | null;
  onVerifyPlan: () => void;
  onEditBrief: () => void;
  onStartNewBrief: () => void;
}

export function PlanReady({
  plan,
  originalBrief,
  verifyStatus,
  verifyError = null,
  onVerifyPlan,
  onEditBrief,
  onStartNewBrief,
}: PlanReadyProps) {
  const { metadata, allocation, interpreted_goal: interpretedGoal, plan_explanation: explanation } =
    plan;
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
    <div className="space-y-4">
      {hasSimulatedOrMock ? (
        <Alert
          variant="review"
          title="Demo mode · Mock & simulated outputs"
          description={
            explanation?.simulated_data_notice ??
            "This draft uses mock or simulated data and does not represent real spend or measured campaign outcomes."
          }
        >
          <p className="mt-1.5 text-xs text-muted-text">{provenanceSummary}</p>
        </Alert>
      ) : null}

      <Panel padding="md" className="sm:p-6">
        <PanelHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="positive" dot>
                Draft plan ready
              </Badge>
              <Badge variant="neutral">Status: {plan.status}</Badge>
              <span className="rounded-[var(--radius-sm)] border border-border bg-subtle px-2 py-0.5 font-mono text-xs text-secondary-text">
                {plan.plan_id}
              </span>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={verifyStatus === "verifying"}
              onClick={onVerifyPlan}
              leadingIcon={<FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {verifyStatus === "verified" ? "Re-verify saved plan" : "Verify saved plan"}
            </Button>
          </div>

          <PanelTitle className="mt-2">
            {explanation?.headline ?? "Campaign plan draft generated"}
          </PanelTitle>
          <PanelDescription>
            {interpretedGoal?.summary ?? originalBrief}
          </PanelDescription>
        </PanelHeader>

        <PanelContent className="space-y-4">
          {interpretedGoal ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-secondary-text">
              <Badge variant="neutral">Objective: {interpretedGoal.objective}</Badge>
              {interpretedGoal.target_audience ? (
                <Badge variant="neutral">Audience: {interpretedGoal.target_audience}</Badge>
              ) : null}
              <span className="text-muted-text">As of {formatIsoDate(plan.as_of_date)}</span>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3">
              <p className="text-xs text-muted-text">Budget</p>
              <p className="mt-1 tabular-nums text-base font-semibold text-foreground">
                {allocation ? formatInr(allocation.budget_inr) : "Unavailable"}
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3">
              <p className="text-xs text-muted-text">Allocated spend</p>
              <p className="mt-1 tabular-nums text-base font-semibold text-foreground">
                {allocation ? formatInr(allocation.total_spend_inr) : "Unavailable"}
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3">
              <p className="text-xs text-muted-text">Unallocated</p>
              <p className="mt-1 tabular-nums text-base font-semibold text-foreground">
                {allocation ? formatInr(allocation.unallocated_budget_inr) : "Unavailable"}
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3">
              <p className="text-xs text-muted-text">Selected creators</p>
              <p className="mt-1 tabular-nums text-base font-semibold text-foreground">
                {allocation ? allocation.allocations.length : "Unavailable"}
              </p>
            </div>
          </div>

          {verifyStatus === "verified" ? (
            <Alert
              variant="positive"
              icon={<CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive-text" aria-hidden="true" />}
              title="Verified via backend plan retrieval"
              description={`Plan ${plan.plan_id} was retrieved and validated against v${plan.schema_version} contract schemas.`}
            />
          ) : null}

          {verifyStatus === "error" && verifyError ? (
            <Alert
              variant="destructive"
              title="Could not verify saved plan"
              description={verifyError}
            />
          ) : null}

          <Divider />

          <p className="text-xs leading-relaxed text-muted-text">
            No spend or creator commitment is executed at this draft stage. The full creator
            comparison, prediction ranges, specialist evidence, refinement, and approval workspace
            will connect in Phase 4.
          </p>
        </PanelContent>

        <PanelFooter className="flex-col-reverse items-stretch justify-between gap-2 sm:flex-row sm:items-center">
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
            Start new brief
          </Button>
        </PanelFooter>
      </Panel>
    </div>
  );
}
