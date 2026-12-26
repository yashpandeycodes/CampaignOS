"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { HelpCircle, RotateCcw } from "lucide-react";
import { BackendStatus } from "@/components/campaign/backend-status";
import { BriefComposer, type ComposerStatusNotice } from "@/components/campaign/brief-composer";
import { ClarificationPanel } from "@/components/campaign/clarification-panel";
import { ExamplePrompts, type ExamplePromptItem } from "@/components/campaign/example-prompts";
import { SpecialistAgents } from "@/components/campaign/specialist-agents";
import { ModelEvaluationView } from "@/components/evaluation";
import { CampaignWorkspace, DecisionContextPanel } from "@/components/workspace";
import { AppShell, DecisionRegion, WorkspaceHeader } from "@/components/layout";
import { Button, Dialog, Divider } from "@/components/ui";
import {
  buildModelEvaluationViewModel,
  DEFAULT_EVALUATION_ARTIFACTS,
} from "@/lib/evaluation-adapter";
import { formatInr } from "@/lib/formatters";
import {
  useCampaignIntake,
  type HealthStatus,
  type IntakeServices,
} from "@/lib/hooks/use-campaign-intake";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";
import type { CampaignPlanResponse } from "@/types/contracts";
import type { EvaluationArtifactBundle } from "@/types/evaluation";

export interface CampaignIntakeProps {
  integrationAvailable?: boolean;
  initialBrief?: string;
  initialPlan?: CampaignPlanResponse | null;
  services?: Partial<IntakeServices>;
  evaluationArtifacts?: EvaluationArtifactBundle;
}

function CampaignLogoMark() {
  return (
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#4db8ff]/45 bg-[linear-gradient(180deg,#24a8ff_0%,#0074e4_100%)] text-accent-foreground shadow-[0_0_18px_rgb(14_150_255/0.48),0_4px_12px_rgb(0_0_0/0.5),inset_0_1px_0_rgb(255_255_255/0.45)]"
    >
      <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3.5" y="4.5" width="7" height="15" rx="1.5" />
        <rect x="13.5" y="4.5" width="7" height="6.5" rx="1.5" />
        <rect x="13.5" y="13.5" width="7" height="6" rx="1.5" />
      </svg>
    </span>
  );
}

function buildStatusNotice(
  healthStatus: HealthStatus,
  healthError: string | null,
): ComposerStatusNotice | null {
  switch (healthStatus) {
    case "available":
      return null;
    case "checking":
      return {
        variant: "info",
        message: "Checking backend connection… You can start drafting your brief while we verify.",
      };
    case "misconfigured":
      return {
        variant: "info",
        message:
          healthError ??
          "Live plan generation is not configured (NEXT_PUBLIC_API_BASE_URL is unset). You can still draft and explore example briefs here.",
      };
    case "unsupported_version":
      return {
        variant: "review",
        message:
          healthError ??
          "Backend schema version is incompatible with this frontend. Please align versions and retry.",
        canRetry: true,
      };
    case "unavailable":
      return {
        variant: "destructive",
        message:
          healthError ??
          "Unable to reach the CampaignOS backend. Check that the API server is running and retry.",
        canRetry: true,
      };
  }
}

export function CampaignIntake({
  integrationAvailable,
  initialBrief = "",
  initialPlan = null,
  services,
  evaluationArtifacts,
}: CampaignIntakeProps) {
  const intake = useCampaignIntake({
    initialBrief,
    initialPlan,
    integrationAvailableOverride: integrationAvailable,
    services,
  });

  const [helpOpen, setHelpOpen] = useState(false);
  const [contextCollapsed, setContextCollapsed] = useState(false);

  const composerRef = useRef<HTMLTextAreaElement>(null);
  const questionRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const previousPlanIdRef = useRef<string | null>(initialPlan?.plan_id ?? null);

  useEffect(() => {
    const currentPlanId = intake.plan?.plan_id ?? null;
    if (
      intake.uiStatus === "needs_clarification" &&
      intake.plan &&
      currentPlanId !== previousPlanIdRef.current
    ) {
      const firstQ = intake.plan.clarifying_questions[0];
      if (firstQ) {
        window.requestAnimationFrame(() => {
          questionRefs.current[firstQ.question_id]?.focus();
        });
      }
    }
    previousPlanIdRef.current = currentPlanId;
  }, [intake.plan, intake.uiStatus]);

  const handleSelectExample = (example: ExamplePromptItem) => {
    intake.selectExample(example.id, example.prompt);
    window.requestAnimationFrame(() => {
      const el = composerRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(example.prompt.length, example.prompt.length);
      }
    });
  };

  const handleClearBrief = () => {
    intake.clearBrief();
    composerRef.current?.focus();
  };

  const handleBriefSubmit = async () => {
    if (intake.brief.trim().length === 0) {
      await intake.submitBrief();
      composerRef.current?.focus();
      return;
    }
    await intake.submitBrief();
  };

  const handleClarificationSubmit = async () => {
    const firstInvalidId = await intake.submitClarification();
    if (firstInvalidId) {
      questionRefs.current[firstInvalidId]?.focus();
    }
  };

  const handleEditBrief = () => {
    intake.editBrief();
    window.requestAnimationFrame(() => {
      composerRef.current?.focus();
    });
  };

  const handleStartNewBrief = () => {
    setContextCollapsed(false);
    intake.reset();
    window.requestAnimationFrame(() => {
      composerRef.current?.focus();
    });
  };

  const evaluationModel = useMemo(
    () =>
      buildModelEvaluationViewModel(evaluationArtifacts ?? DEFAULT_EVALUATION_ARTIFACTS, {
        health: intake.health,
        activePlan: intake.plan,
      }),
    [evaluationArtifacts, intake.health, intake.plan],
  );

  const statusNotice = buildStatusNotice(intake.healthStatus, intake.healthError);
  const showEvaluation = intake.workspaceView === "evaluation";
  const hasDraftPlan =
    Boolean(intake.plan) &&
    (intake.plan?.status === "draft" || intake.plan?.status === "approved");
  const showClarification =
    Boolean(intake.plan) &&
    !showEvaluation &&
    (intake.uiStatus === "needs_clarification" ||
      intake.uiStatus === "submitting_clarification" ||
      (intake.uiStatus === "error" && intake.errorState?.origin === "clarification"));
  const showWorkspace =
    hasDraftPlan && intake.workspaceView === "plan" && !showClarification && Boolean(intake.plan);

  const evaluationReturnLabel = hasDraftPlan
    ? intake.preEvaluationView === "brief"
      ? "Back to campaign brief"
      : intake.plan?.status === "approved"
        ? "Return to approved plan"
        : "Return to current plan"
    : intake.plan?.status === "needs_clarification"
      ? "Resume clarification"
      : "Back to campaign brief";

  const headerSubtitle = showEvaluation
    ? "Model evaluation & calibration"
    : showWorkspace && intake.plan
      ? `Campaign ${intake.plan.campaign_id} · ${intake.plan.status === "approved" ? "Approved plan" : "Draft workspace"}${
          intake.plan.allocation ? ` · ${formatInr(intake.plan.allocation.budget_inr)}` : ""
        }`
      : undefined;

  const focusMainRegion = () => {
    window.requestAnimationFrame(() => {
      const main = document.getElementById("main-content");
      if (main instanceof HTMLElement) {
        main.focus();
      }
    });
  };

  return (
    <AppShell
      header={
        <WorkspaceHeader
          title="CampaignOS"
          subtitle={headerSubtitle}
          brandMark={<CampaignLogoMark />}
          navigation={
            <nav
              aria-label="Workspace views"
              className="flex max-w-full items-center gap-1 overflow-x-auto rounded-[var(--radius-md)] border border-border bg-subtle p-0.5"
            >
              <button
                type="button"
                aria-current={intake.workspaceView === "brief" ? "page" : undefined}
                onClick={() => {
                  intake.switchToBrief();
                  window.requestAnimationFrame(() => {
                    composerRef.current?.focus();
                  });
                }}
                className={cn(
                  "min-h-8 shrink-0 cursor-pointer whitespace-nowrap rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] sm:px-3",
                  FOCUS_RING_CLASS,
                  intake.workspaceView === "brief"
                    ? "border-border-control bg-surface text-foreground shadow-xs"
                    : "border-transparent text-secondary-text hover:text-foreground",
                )}
              >
                {!hasDraftPlan && intake.plan?.status === "needs_clarification"
                  ? "Clarification"
                  : "Brief"}
              </button>
              {hasDraftPlan ? (
                <button
                  type="button"
                  aria-current={intake.workspaceView === "plan" ? "page" : undefined}
                  onClick={() => {
                    intake.switchToPlan();
                    focusMainRegion();
                  }}
                  className={cn(
                    "min-h-8 shrink-0 cursor-pointer whitespace-nowrap rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] sm:px-3",
                    FOCUS_RING_CLASS,
                    intake.workspaceView === "plan"
                      ? "border-border-control bg-surface text-foreground shadow-xs"
                      : "border-transparent text-secondary-text hover:text-foreground",
                  )}
                >
                  Current plan
                </button>
              ) : null}
              <button
                type="button"
                aria-current={intake.workspaceView === "evaluation" ? "page" : undefined}
                onClick={() => {
                  intake.switchToEvaluation();
                  focusMainRegion();
                }}
                className={cn(
                  "min-h-8 shrink-0 cursor-pointer whitespace-nowrap rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] sm:px-3",
                  FOCUS_RING_CLASS,
                  intake.workspaceView === "evaluation"
                    ? "border-border-control bg-surface text-foreground shadow-xs"
                    : "border-transparent text-secondary-text hover:text-foreground",
                )}
              >
                Model evaluation
              </button>
            </nav>
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <BackendStatus
                status={intake.healthStatus}
                health={intake.health}
                errorMessage={intake.healthError}
                onRetry={intake.retryHealth}
              />
              {hasDraftPlan ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leadingIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={handleStartNewBrief}
                >
                  New campaign
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />}
                onClick={() => setHelpOpen(true)}
              >
                <span className={hasDraftPlan ? "sr-only sm:not-sr-only" : undefined}>
                  How it works
                </span>
              </Button>
            </div>
          }
        />
      }
      contextPanel={
        showWorkspace && intake.plan && !intake.compareMode ? (
          <DecisionContextPanel
            plan={intake.plan}
            originalBrief={intake.brief}
            collapsed={contextCollapsed}
            onCollapsedChange={setContextCollapsed}
            refinementActivities={intake.refinementActivities}
            onOpenModelEvaluation={intake.switchToEvaluation}
          />
        ) : undefined
      }
      contentClassName={
        showWorkspace || showEvaluation ? "py-6 sm:py-8" : "max-w-4xl py-4 sm:py-5"
      }
    >
      <DecisionRegion className="space-y-5">
        {!showWorkspace && !showEvaluation ? (
          <div className="relative overflow-hidden rounded-[var(--radius-lg)] border border-white/[0.06] bg-[#12151a] px-5 py-4 shadow-[var(--shadow-neu-raised)] sm:px-7 sm:py-5">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_65%_80%_at_75%_50%,rgb(14_150_255/0.14),transparent_65%)]"
            />
            <div className="relative z-10 flex flex-col items-center gap-4 text-center md:flex-row md:justify-between md:text-left">
              <div className="space-y-2 md:max-w-md">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-border bg-accent-tint px-2.5 py-0.5 text-[11px] font-medium text-info-text shadow-[0_0_14px_rgb(14_150_255/0.2)]">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[#24a8ff] shadow-[0_0_8px_#24a8ff]"
                    aria-hidden="true"
                  />
                  AI-Native Creator Campaign Planner
                </span>
                <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-[30px] sm:leading-[1.12]">
                  What are we planning today?
                </h1>
                <p className="text-xs leading-relaxed text-secondary-text sm:text-sm">
                  Describe your campaign goal. We&apos;ll help you decide where your creator budget
                  should go.
                </p>
              </div>
              <div className="relative flex w-full shrink-0 items-center justify-center md:w-[300px]">
                <img
                  src="/images/hero-studio.jpg"
                  alt=""
                  aria-hidden="true"
                  className="block aspect-[16/9] max-h-36 w-full object-contain object-center opacity-95 sm:max-h-40"
                  style={{
                    maskImage:
                      "radial-gradient(ellipse 80% 84% at 50% 50%, black 56%, transparent 98%)",
                    WebkitMaskImage:
                      "radial-gradient(ellipse 80% 84% at 50% 50%, black 56%, transparent 98%)",
                  }}
                />
              </div>
            </div>
          </div>
        ) : null}

        {showEvaluation ? (
          <ModelEvaluationView
            evaluation={evaluationModel}
            returnLabel={evaluationReturnLabel}
            onReturnToCampaign={intake.returnFromEvaluation}
          />
        ) : showWorkspace && intake.plan ? (
          <CampaignWorkspace
            plan={intake.plan}
            originalBrief={intake.brief}
            verifyStatus={intake.verifyStatus}
            verifyError={intake.verifyError}
            creatorsById={intake.creatorsById}
            contextCollapsed={contextCollapsed}
            onExpandContext={() => setContextCollapsed(false)}
            onVerifyPlan={intake.verifySavedPlan}
            onEditBrief={handleEditBrief}
            onStartNewBrief={handleStartNewBrief}
            refinement={{
              latestPlan: intake.latestPlan ?? intake.plan,
              revisions: intake.revisions,
              activeRevisionIndex: intake.activeRevisionIndex,
              isViewingHistoricalRevision: intake.isViewingHistoricalRevision,
              intermediateParentMap: intake.intermediateParentMap,
              compareMode: intake.compareMode,
              onSelectRevisionIndex: intake.selectRevisionIndex,
              onToggleCompareMode: intake.toggleCompareMode,
              onSetCompareMode: intake.setCompareMode,
              instruction: intake.refinementInstruction,
              onInstructionChange: intake.updateRefinementInstruction,
              onPopulateSuggestion: intake.populateRefinementSuggestion,
              stagedConstraints: intake.stagedConstraints,
              onTogglePinCreator: intake.togglePinCreator,
              onToggleExcludeCreator: intake.toggleExcludeCreator,
              onClearStagedConstraints: intake.clearStagedConstraints,
              validationError: intake.refinementValidationError,
              submitError: intake.refinementError,
              isSubmitting: intake.isRefining,
              integrationAvailable: intake.isBackendAvailable,
              onSubmit: intake.submitRefinement,
              onCancel: intake.cancelRefinementRequest,
              pendingClarification: intake.refinementClarification,
              clarificationAnswers: intake.refinementClarifyAnswers,
              clarificationValidationErrors: intake.refinementClarifyValidationErrors,
              isSubmittingClarification: intake.isSubmittingRefinementClarification,
              clarificationError: intake.refinementClarifyError,
              onClarificationAnswerChange: intake.updateRefinementClarifyAnswer,
              onSubmitClarification: intake.submitRefinementClarification,
              onDismissClarification: intake.dismissRefinementClarification,
              activities: intake.refinementActivities,
            }}
            approval={{
              isApproving: intake.isApproving,
              isCheckingStatus: intake.isCheckingApprovalStatus,
              approvalError: intake.approvalError,
              integrationAvailable: intake.isBackendAvailable,
              onConfirmApprove: intake.approveCurrentPlan,
              onCheckSavedStatus: intake.checkApprovalStatus,
              onClearApprovalError: intake.clearApprovalError,
            }}
          />
        ) : showClarification && intake.plan ? (
          <ClarificationPanel
            planId={intake.plan.plan_id}
            originalBrief={intake.brief}
            questions={intake.plan.clarifying_questions}
            answers={intake.answers}
            onAnswerChange={intake.updateAnswer}
            onSubmitAnswers={handleClarificationSubmit}
            onCancel={intake.cancelPlanRequest}
            onEditBrief={handleEditBrief}
            onRetryHealth={intake.retryHealth}
            registerTextareaRef={(questionId, node) => {
              questionRefs.current[questionId] = node;
            }}
            isSubmitting={intake.isSubmitting}
            integrationAvailable={intake.isBackendAvailable}
            validationErrors={intake.answerValidationErrors}
            errorMessage={
              intake.errorState?.origin === "clarification" ? intake.errorState.message : null
            }
            errorRequestId={
              intake.errorState?.origin === "clarification"
                ? (intake.errorState.requestId ?? null)
                : null
            }
            statusNotice={statusNotice}
          />
        ) : (
          <>
            <BriefComposer
              value={intake.brief}
              onChange={intake.updateBrief}
              onSubmit={handleBriefSubmit}
              onCancel={intake.cancelPlanRequest}
              onClear={handleClearBrief}
              onRetryHealth={intake.retryHealth}
              textareaRef={composerRef}
              isSubmitting={intake.isSubmitting}
              integrationAvailable={intake.isBackendAvailable}
              validationError={intake.briefValidationError}
              submitError={intake.errorState?.origin === "brief" ? intake.errorState.message : null}
              submitRequestId={
                intake.errorState?.origin === "brief"
                  ? (intake.errorState.requestId ?? null)
                  : null
              }
              statusNotice={statusNotice}
            />

            <ExamplePrompts
              selectedId={intake.selectedExampleId}
              disabled={intake.isSubmitting}
              onSelect={handleSelectExample}
            />

            <SpecialistAgents />
          </>
        )}
      </DecisionRegion>

      <Dialog
        open={helpOpen}
        onOpenChange={setHelpOpen}
        title="How CampaignOS works"
        description="AI-native creator campaign planning from plain-language goals."
        footer={
          <Button variant="primary" size="sm" onClick={() => setHelpOpen(false)}>
            Got it
          </Button>
        }
      >
        <div className="space-y-3 text-sm leading-relaxed text-secondary-text">
          <p>
            1. <strong className="font-medium text-foreground">Describe your goal:</strong> Enter
            what you are launching, target audience, and budget in plain language. If key details
            are missing, the backend asks focused clarification questions while keeping your brief
            editable.
          </p>
          <p>
            2. <strong className="font-medium text-foreground">Review allocation &amp; forecasts:</strong>{" "}
            Inspect optimized creator spend, quantile view ranges (low / p50 / high), historical
            baselines, and uncalibrated interval disclosures.
          </p>
          <p>
            3. <strong className="font-medium text-foreground">Audit specialists &amp; refine:</strong>{" "}
            Review Trend Scout, Influencer Intel, and Campaign Auditor evidence or disagreements,
            then adjust budget or pin/exclude creators conversationally.
          </p>
          <p>
            4. <strong className="font-medium text-foreground">Compare &amp; approve:</strong>{" "}
            Compare revised drafts side by side, approve an eligible non-empty plan, and inspect
            offline model benchmarks in Model evaluation.
          </p>
          <Divider />
          <p className="text-xs text-muted-text">
            Keyboard shortcuts: press <code className="font-mono">Enter</code> for a new line and{" "}
            <code className="font-mono">Ctrl/Cmd + Enter</code> to submit when the backend is
            connected.
          </p>
        </div>
      </Dialog>
    </AppShell>
  );
}
