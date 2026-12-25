"use client";

import { useRef } from "react";
import { AlertTriangle, CheckCircle2, HelpCircle, ShieldCheck } from "lucide-react";
import { Alert, Badge, Button, Dialog, Divider } from "@/components/ui";
import { formatInr, formatViewsCount } from "@/lib/formatters";
import type { ApprovalErrorState } from "@/lib/hooks/use-campaign-intake";
import { describePlanProvenance } from "@/lib/provenance";
import type { CampaignPlanResponse } from "@/types/contracts";

export interface PlanApprovalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: CampaignPlanResponse;
  isApproving: boolean;
  isCheckingStatus?: boolean;
  approvalError: ApprovalErrorState | null;
  hasUnsubmittedRefinements: boolean;
  reviewFlaggedCreatorCount: number;
  onConfirmApprove: (expectedPlanId: string) => void;
  onCheckSavedStatus: (planId: string) => void;
}

export function PlanApprovalDialog({
  open,
  onOpenChange,
  plan,
  isApproving,
  isCheckingStatus = false,
  approvalError,
  hasUnsubmittedRefinements,
  reviewFlaggedCreatorCount,
  onConfirmApprove,
  onCheckSavedStatus,
}: PlanApprovalDialogProps) {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  const allocation = plan.allocation ?? null;
  const provenance = describePlanProvenance(plan.metadata);
  const isDraftEligible =
    plan.status === "draft" &&
    allocation !== null &&
    allocation.optimizer_status !== "infeasible" &&
    allocation.allocations.length > 0 &&
    allocation.total_spend_inr > 0;
  const isBusy = isApproving || isCheckingStatus;
  const confirmBlockedByUncertainState = Boolean(approvalError?.isUncertain);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isBusy) {
          onOpenChange(nextOpen);
        }
      }}
      title="Approve this campaign plan?"
      description="Confirming marks this draft as approved and locks it from further refinements."
      size="md"
      closeOnBackdropClick={!isBusy}
      initialFocusRef={cancelButtonRef}
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            ref={cancelButtonRef}
            type="button"
            variant="outline"
            size="md"
            disabled={isBusy}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            loading={isApproving}
            disabled={!isDraftEligible || isBusy || confirmBlockedByUncertainState}
            leadingIcon={<CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
            onClick={() => onConfirmApprove(plan.plan_id)}
          >
            {isApproving ? "Approving plan…" : "Confirm approval"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        {/* Selected plan summary */}
        <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
            <span className="font-mono font-medium text-foreground">{plan.plan_id}</span>
            <Badge variant={plan.status === "approved" ? "positive" : "neutral"} size="sm">
              {plan.status === "approved" ? "Approved" : "Draft"}
            </Badge>
          </div>
          {allocation ? (
            <dl className="mt-2.5 grid grid-cols-2 gap-2.5">
              <div>
                <dt className="text-muted-text">Total budget</dt>
                <dd className="mt-0.5 tabular-nums font-semibold text-foreground">
                  {formatInr(allocation.budget_inr)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-text">Allocated spend</dt>
                <dd className="mt-0.5 tabular-nums font-semibold text-foreground">
                  {formatInr(allocation.total_spend_inr)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-text">Selected creators</dt>
                <dd className="mt-0.5 tabular-nums font-medium text-foreground">
                  {allocation.allocations.length}
                </dd>
              </div>
              <div>
                <dt className="text-muted-text">Central scenario (sum of p50)</dt>
                <dd className="mt-0.5 tabular-nums font-medium text-foreground">
                  {formatViewsCount(allocation.scenario_views_estimate.p50)} views
                </dd>
              </div>
            </dl>
          ) : null}
        </div>

        <p className="text-xs leading-relaxed text-secondary-text">
          Approval records the chosen campaign plan inside CampaignOS. It{" "}
          <strong className="font-medium text-foreground">
            does not execute creator outreach, contracts, payments, or actual campaign expenditure
          </strong>
          .
        </p>

        {allocation && (allocation.allocations.length === 0 || allocation.total_spend_inr <= 0) ? (
          <Alert
            variant="review"
            icon={<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
            title="Cannot approve an empty allocation"
            description="No creator posts were allocated under the current budget or constraints. Increase the budget or adjust constraints via refinement before approving."
          />
        ) : null}

        {provenance.hasSimulatedOrMock || provenance.hasAnyFallback ? (
          <Alert
            variant="review"
            icon={<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
            title={provenance.approvalTitle}
            description={provenance.approvalDescription}
          >
            <p className="mt-1 text-[11px] text-muted-text">{provenance.summaryLine}</p>
          </Alert>
        ) : null}

        {plan.disagreements.length > 0 || reviewFlaggedCreatorCount > 0 ? (
          <Alert
            variant="review"
            icon={<ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
            title="Specialist review notes present"
            description={`${plan.disagreements.length} specialist ${
              plan.disagreements.length === 1 ? "disagreement" : "disagreements"
            } and ${reviewFlaggedCreatorCount} ${
              reviewFlaggedCreatorCount === 1 ? "creator review item" : "creator review items"
            } remain recorded on this draft.`}
          />
        ) : null}

        {hasUnsubmittedRefinements ? (
          <Alert
            variant="info"
            title="Unsubmitted refinement changes detected"
            description="You have draft refinement text or staged creator Keep/Exclude selections that have not been submitted. They will not be included in this approval."
          />
        ) : null}

        {approvalError ? (
          <>
            <Divider />
            <Alert
              variant={approvalError.isUncertain ? "review" : "destructive"}
              icon={
                approvalError.isUncertain ? (
                  <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />
                ) : undefined
              }
              title={
                approvalError.isUncertain
                  ? "Approval status uncertain"
                  : "Could not approve campaign plan"
              }
              description={approvalError.message}
              action={
                approvalError.isUncertain ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={isCheckingStatus}
                    disabled={isBusy}
                    onClick={() => onCheckSavedStatus(plan.plan_id)}
                  >
                    {isCheckingStatus ? "Checking status…" : "Check saved status"}
                  </Button>
                ) : undefined
              }
            >
              {approvalError.requestId ? (
                <p className="mt-1 font-mono text-[11px] text-muted-text">
                  Request ID: {approvalError.requestId}
                </p>
              ) : null}
            </Alert>
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
