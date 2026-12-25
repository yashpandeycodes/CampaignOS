"use client";

import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  GitCompareArrows,
  PanelRightOpen,
  ShieldCheck,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Divider,
  Panel,
  PanelContent,
  PanelDescription,
  PanelHeader,
} from "@/components/ui";
import { formatIsoDate, formatIsoDateTime, formatObjectiveLabel } from "@/lib/formatters";
import type { DraftVerificationStatus } from "@/lib/hooks/use-campaign-intake";
import { describePlanProvenance } from "@/lib/provenance";
import type { CampaignPlanResponse } from "@/types/contracts";

export interface DecisionOverviewProps {
  plan: CampaignPlanResponse;
  originalBrief: string;
  verifyStatus: DraftVerificationStatus;
  verifyError?: string | null;
  contextCollapsed?: boolean;
  onExpandContext?: () => void;
  onVerifyPlan: () => void;
  comparableCount?: number;
  onEnterCompareMode?: () => void;
  canApprovePlan?: boolean;
  approveDisabled?: boolean;
  onOpenApproveDialog?: () => void;
  isMutating?: boolean;
}

export function DecisionOverview({
  plan,
  originalBrief,
  verifyStatus,
  verifyError = null,
  contextCollapsed = false,
  onExpandContext,
  onVerifyPlan,
  comparableCount = 0,
  onEnterCompareMode,
  canApprovePlan = false,
  approveDisabled = false,
  onOpenApproveDialog,
  isMutating = false,
}: DecisionOverviewProps) {
  const { interpreted_goal: interpretedGoal, plan_explanation: explanation } = plan;
  const provenance = describePlanProvenance(plan.metadata);

  return (
    <Panel padding="md" className="sm:p-6" aria-labelledby="decision-overview-heading">
      <PanelHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={plan.status === "approved" ? "positive" : "neutral"} dot>
              {plan.status === "approved" ? "Approved plan" : "Draft plan"}
            </Badge>
            {plan.status === "approved" && plan.approved_at ? (
              <span className="text-xs font-medium text-positive-text">
                Approved {formatIsoDateTime(plan.approved_at)}
              </span>
            ) : null}
            <span className="rounded-[var(--radius-sm)] border border-border bg-subtle px-2 py-0.5 font-mono text-xs text-secondary-text">
              {plan.plan_id}
            </span>
            {plan.parent_plan_id ? (
              <span className="rounded-[var(--radius-sm)] border border-border bg-subtle px-2 py-0.5 font-mono text-xs text-muted-text">
                Parent: {plan.parent_plan_id}
              </span>
            ) : null}
            <span className="text-xs text-muted-text">
              Data as of {formatIsoDate(plan.as_of_date)}
            </span>
            <Badge variant={provenance.llmStatusKind === "live" ? "neutral" : "review"} size="sm">
              {provenance.llmStatusKind === "live"
                ? `Live · ${plan.metadata.llm_provider}`
                : provenance.llmStatusKind === "mock_fallback"
                  ? `Fallback · ${plan.metadata.llm_provider}`
                  : "Mock LLM"}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {contextCollapsed && onExpandContext ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onExpandContext}
                leadingIcon={<PanelRightOpen className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Show decision context
              </Button>
            ) : null}
            {comparableCount >= 2 && onEnterCompareMode ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isMutating}
                onClick={onEnterCompareMode}
                leadingIcon={<GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Compare versions
              </Button>
            ) : null}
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
            {canApprovePlan && onOpenApproveDialog ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={isMutating || approveDisabled}
                onClick={onOpenApproveDialog}
                leadingIcon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Approve plan
              </Button>
            ) : null}
          </div>
        </div>

        <h1
          id="decision-overview-heading"
          className="font-heading mt-3 text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
        >
          {explanation?.headline ?? "Campaign plan draft generated"}
        </h1>

        <PanelDescription className="mt-1.5 text-sm sm:text-[15px]">
          {interpretedGoal?.summary ?? originalBrief}
        </PanelDescription>
      </PanelHeader>

      <PanelContent className="space-y-4">
        {interpretedGoal ? (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent" title={`Contract objective: ${interpretedGoal.objective}`}>
              Objective: {formatObjectiveLabel(interpretedGoal.objective)}
            </Badge>
            {interpretedGoal.target_audience ? (
              <Badge variant="neutral">Audience: {interpretedGoal.target_audience}</Badge>
            ) : null}
            {interpretedGoal.inferred_topics.map((topic) => (
              <span
                key={topic}
                className="rounded-[var(--radius-sm)] border border-border bg-subtle px-2 py-0.5 text-xs text-secondary-text"
              >
                {topic}
              </span>
            ))}
            {interpretedGoal.avoided_topics.map((topic) => (
              <Badge key={`avoid-${topic}`} variant="review" size="sm">
                Avoid: {topic}
              </Badge>
            ))}
          </div>
        ) : null}

        {verifyStatus === "verified" ? (
          <Alert
            variant="positive"
            icon={<CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive-text" aria-hidden="true" />}
            title="Verified via backend plan retrieval"
            description={`Plan ${plan.plan_id} was retrieved and validated against contract v${plan.schema_version}.`}
          />
        ) : null}

        {verifyStatus === "error" && verifyError ? (
          <Alert
            variant="destructive"
            title="Could not verify saved plan"
            description={verifyError}
          />
        ) : null}

        {explanation &&
        (explanation.why_this_plan.length > 0 ||
          explanation.what_could_prove_it_wrong.length > 0) ? (
          <>
            <Divider />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {explanation.why_this_plan.length > 0 ? (
                <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-4">
                  <h2 className="font-heading text-xs font-semibold uppercase tracking-wide text-muted-text">
                    Why this plan
                  </h2>
                  <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-secondary-text">
                    {explanation.why_this_plan.map((point, index) => (
                      <li key={index} className="flex items-start gap-2">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent"
                          aria-hidden="true"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {explanation.what_could_prove_it_wrong.length > 0 ? (
                <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-4">
                  <h2 className="font-heading text-xs font-semibold uppercase tracking-wide text-muted-text">
                    What could prove it wrong
                  </h2>
                  <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-secondary-text">
                    {explanation.what_could_prove_it_wrong.map((point, index) => (
                      <li key={index} className="flex items-start gap-2">
                        <AlertTriangle
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-review-accent"
                          aria-hidden="true"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </PanelContent>
    </Panel>
  );
}
