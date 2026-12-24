"use client";

import { useRef, useState } from "react";
import { HelpCircle } from "lucide-react";
import { BriefComposer } from "@/components/campaign/brief-composer";
import { ClarificationPanel } from "@/components/campaign/clarification-panel";
import { ExamplePrompts, type ExamplePromptItem } from "@/components/campaign/example-prompts";
import { SpecialistAgents } from "@/components/campaign/specialist-agents";
import { AppShell, DecisionRegion, WorkspaceHeader } from "@/components/layout";
import { Button, Dialog, Divider } from "@/components/ui";
import { isApiConfigured } from "@/lib/env";
import type { ApiResult } from "@/types/api";

/**
 * Component-local UI presentation shape for a backend-provided clarification prompt.
 * Kept strictly local until canonical schemas are published under `contracts/`.
 */
export interface ClarificationPromptView {
  question: string;
  helperText?: string;
}

export type BriefSubmissionOutcome =
  | { status: "clarification_needed"; clarification: ClarificationPromptView }
  | { status: "accepted" }
  | void;

export interface CampaignIntakeProps {
  integrationAvailable?: boolean;
  initialBrief?: string;
  initialClarification?: ClarificationPromptView | null;
  onSubmitBrief?: (brief: string) => Promise<ApiResult<BriefSubmissionOutcome> | BriefSubmissionOutcome>;
  onSubmitClarification?: (
    answer: string,
    brief: string,
  ) => Promise<ApiResult<BriefSubmissionOutcome> | BriefSubmissionOutcome>;
}

function isApiResult(value: unknown): value is ApiResult<BriefSubmissionOutcome> {
  return typeof value === "object" && value !== null && "ok" in value;
}

function CampaignLogoMark() {
  return (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-accent text-accent-foreground shadow-xs"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3.5" y="4.5" width="7" height="15" rx="1.5" />
        <rect x="13.5" y="4.5" width="7" height="6.5" rx="1.5" />
        <rect x="13.5" y="13.5" width="7" height="6" rx="1.5" />
      </svg>
    </span>
  );
}

export function CampaignIntake({
  integrationAvailable,
  initialBrief = "",
  initialClarification = null,
  onSubmitBrief,
  onSubmitClarification,
}: CampaignIntakeProps) {
  const isAvailable = integrationAvailable ?? isApiConfigured();

  const [brief, setBrief] = useState(initialBrief);
  const [selectedExampleId, setSelectedExampleId] = useState<string | null>(null);
  const [briefValidationError, setBriefValidationError] = useState<string | null>(null);
  const [briefSubmitError, setBriefSubmitError] = useState<string | null>(null);

  const [clarification, setClarification] = useState<ClarificationPromptView | null>(
    initialClarification,
  );
  const [clarificationAnswer, setClarificationAnswer] = useState("");
  const [clarificationValidationError, setClarificationValidationError] = useState<string | null>(
    null,
  );
  const [clarificationSubmitError, setClarificationSubmitError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const submitLockRef = useRef(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const clarificationRef = useRef<HTMLTextAreaElement>(null);

  const handleBriefChange = (nextValue: string) => {
    setBrief(nextValue);
    if (briefValidationError) {
      setBriefValidationError(null);
    }
    if (briefSubmitError) {
      setBriefSubmitError(null);
    }
    if (selectedExampleId) {
      setSelectedExampleId(null);
    }
  };

  const handleSelectExample = (example: ExamplePromptItem) => {
    setBrief(example.prompt);
    setSelectedExampleId(example.id);
    setBriefValidationError(null);
    setBriefSubmitError(null);
    window.requestAnimationFrame(() => {
      const el = composerRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(example.prompt.length, example.prompt.length);
      }
    });
  };

  const handleClearBrief = () => {
    setBrief("");
    setSelectedExampleId(null);
    setBriefValidationError(null);
    setBriefSubmitError(null);
    composerRef.current?.focus();
  };

  const handleBriefSubmit = async () => {
    if (submitLockRef.current || isSubmitting) {
      return;
    }

    if (brief.trim().length === 0) {
      setBriefValidationError("Please describe your campaign goal before generating a plan.");
      composerRef.current?.focus();
      return;
    }

    if (!isAvailable || !onSubmitBrief) {
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setBriefValidationError(null);
    setBriefSubmitError(null);

    try {
      const outcome = await onSubmitBrief(brief.trim());
      if (isApiResult(outcome)) {
        if (!outcome.ok) {
          setBriefSubmitError(outcome.error.message);
          return;
        }
        if (outcome.data && outcome.data.status === "clarification_needed") {
          setClarification(outcome.data.clarification);
          setClarificationAnswer("");
          setClarificationValidationError(null);
          setClarificationSubmitError(null);
        }
        return;
      }

      if (outcome && outcome.status === "clarification_needed") {
        setClarification(outcome.clarification);
        setClarificationAnswer("");
        setClarificationValidationError(null);
        setClarificationSubmitError(null);
      }
    } catch (error) {
      setBriefSubmitError(
        error instanceof Error ? error.message : "Unable to submit your campaign brief right now.",
      );
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleClarificationSubmit = async () => {
    if (submitLockRef.current || isSubmitting) {
      return;
    }

    if (clarificationAnswer.trim().length === 0) {
      setClarificationValidationError("Please enter an answer before continuing.");
      clarificationRef.current?.focus();
      return;
    }

    if (!isAvailable || !onSubmitClarification) {
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setClarificationValidationError(null);
    setClarificationSubmitError(null);

    try {
      const outcome = await onSubmitClarification(clarificationAnswer.trim(), brief.trim());
      if (isApiResult(outcome)) {
        if (!outcome.ok) {
          setClarificationSubmitError(outcome.error.message);
          return;
        }
        if (outcome.data && outcome.data.status === "clarification_needed") {
          setClarification(outcome.data.clarification);
          setClarificationAnswer("");
        }
        return;
      }

      if (outcome && outcome.status === "clarification_needed") {
        setClarification(outcome.clarification);
        setClarificationAnswer("");
      }
    } catch (error) {
      setClarificationSubmitError(
        error instanceof Error ? error.message : "Unable to submit your clarification right now.",
      );
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleEditBrief = () => {
    setClarification(null);
    setClarificationValidationError(null);
    setClarificationSubmitError(null);
    window.requestAnimationFrame(() => {
      composerRef.current?.focus();
    });
  };

  return (
    <AppShell
      header={
        <WorkspaceHeader
          title="CampaignOS"
          brandMark={<CampaignLogoMark />}
          actions={
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<HelpCircle className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setHelpOpen(true)}
            >
              How it works
            </Button>
          }
        />
      }
      contentClassName="max-w-3xl py-8 sm:py-12"
    >
      <DecisionRegion className="space-y-8">
        <div className="space-y-2">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-[28px] sm:leading-tight">
            What are we planning today?
          </h1>
          <p className="text-sm leading-relaxed text-secondary-text sm:text-base">
            Describe your campaign goal. We&apos;ll help you decide where your creator budget should
            go.
          </p>
        </div>

        {clarification ? (
          <ClarificationPanel
            originalBrief={brief}
            question={clarification.question}
            helperText={clarification.helperText}
            answer={clarificationAnswer}
            onAnswerChange={(next) => {
              setClarificationAnswer(next);
              if (clarificationValidationError) {
                setClarificationValidationError(null);
              }
              if (clarificationSubmitError) {
                setClarificationSubmitError(null);
              }
            }}
            onSubmitAnswer={handleClarificationSubmit}
            onEditBrief={handleEditBrief}
            answerTextareaRef={clarificationRef}
            isSubmitting={isSubmitting}
            integrationAvailable={isAvailable && Boolean(onSubmitClarification)}
            validationError={clarificationValidationError}
            errorMessage={clarificationSubmitError}
          />
        ) : (
          <>
            <BriefComposer
              value={brief}
              onChange={handleBriefChange}
              onSubmit={handleBriefSubmit}
              onClear={handleClearBrief}
              textareaRef={composerRef}
              isSubmitting={isSubmitting}
              integrationAvailable={isAvailable && Boolean(onSubmitBrief)}
              validationError={briefValidationError}
              submitError={briefSubmitError}
            />

            <ExamplePrompts
              selectedId={selectedExampleId}
              disabled={isSubmitting}
              onSelect={handleSelectExample}
            />
          </>
        )}

        <SpecialistAgents />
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
            Start by describing what you are launching, who you want to reach, and your budget in
            ordinary language—no filter forms required.
          </p>
          <p>
            If a critical detail is missing, the planner asks a focused clarification question
            while keeping your original brief editable.
          </p>
          <Divider />
          <p className="text-xs text-muted-text">
            Keyboard shortcuts: press <code className="font-mono">Enter</code> for a new line and{" "}
            <code className="font-mono">Ctrl/Cmd + Enter</code> to submit when plan generation is
            connected.
          </p>
        </div>
      </Dialog>
    </AppShell>
  );
}
