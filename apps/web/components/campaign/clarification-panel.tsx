"use client";

import { useId, useRef, type FormEvent, type KeyboardEvent } from "react";
import { ArrowLeft, ArrowRight, RotateCw } from "lucide-react";
import type { ComposerStatusNotice } from "@/components/campaign/brief-composer";
import {
  Alert,
  Badge,
  Button,
  Divider,
  Panel,
  PanelContent,
  PanelFooter,
  Textarea,
} from "@/components/ui";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";
import type { ClarifyingQuestion } from "@/types/contracts";

const FIELD_TARGET_LABELS: Record<ClarifyingQuestion["field_target"], string> = {
  goal_text: "Goal",
  budget_inr: "Budget",
  constraint: "Constraints",
  other: "Detail",
};

export interface ClarificationPanelProps {
  planId: string;
  originalBrief: string;
  questions: readonly ClarifyingQuestion[];
  answers: Record<string, string>;
  onAnswerChange: (questionId: string, nextValue: string) => void;
  onSubmitAnswers: () => void;
  onCancel?: () => void;
  onEditBrief: () => void;
  onRetryHealth?: () => void;
  registerTextareaRef?: (questionId: string, node: HTMLTextAreaElement | null) => void;
  isSubmitting?: boolean;
  integrationAvailable?: boolean;
  validationErrors?: Record<string, string>;
  errorMessage?: string | null;
  errorRequestId?: string | null;
  statusNotice?: ComposerStatusNotice | null;
}

export function ClarificationPanel({
  planId,
  originalBrief,
  questions,
  answers,
  onAnswerChange,
  onSubmitAnswers,
  onCancel,
  onEditBrief,
  onRetryHealth,
  registerTextareaRef,
  isSubmitting = false,
  integrationAvailable = false,
  validationErrors = {},
  errorMessage = null,
  errorRequestId = null,
  statusNotice = null,
}: ClarificationPanelProps) {
  const baseId = useId();
  const formRef = useRef<HTMLFormElement>(null);

  const allAnswered =
    questions.length > 0 &&
    questions.every((q) => (answers[q.question_id] ?? "").trim().length > 0);
  const canSubmit = integrationAvailable && allAnswered && !isSubmitting;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    onSubmitAnswers();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key === "Enter" &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      if (!isSubmitting) {
        formRef.current?.requestSubmit();
      }
    }
  };

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      aria-busy={isSubmitting}
      aria-label="Campaign clarification"
    >
      <Panel padding="md" className="sm:p-6">
        <PanelContent className="mt-0 space-y-5">
          {/* Preserved original brief */}
          <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-text">Your campaign brief</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isSubmitting}
                onClick={onEditBrief}
                leadingIcon={<ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Edit brief
              </Button>
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-secondary-text">
              {originalBrief}
            </p>
          </div>

          <Divider />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info" dot>
                Clarification needed
              </Badge>
              {questions.length > 1 ? (
                <Badge variant="neutral">{questions.length} questions</Badge>
              ) : null}
            </div>
            <span className="break-all font-mono text-xs text-muted-text">{planId}</span>
          </div>

          <div className="space-y-5">
            {questions.map((item, index) => {
              const answer = answers[item.question_id] ?? "";
              const isWhitespaceOnly = answer.length > 0 && answer.trim().length === 0;
              const fieldError =
                validationErrors[item.question_id] ??
                (isWhitespaceOnly ? "Please provide an answer rather than spaces only." : null);

              const questionHeadingId = `${baseId}-q-${item.question_id}`;
              const inputId = `${baseId}-input-${item.question_id}`;
              const errorId = `${baseId}-err-${item.question_id}`;
              const options = item.options ?? [];

              return (
                <div key={item.question_id} className="space-y-3">
                  {index > 0 ? <Divider /> : null}

                  <div className="space-y-1.5">
                    <Badge variant="neutral" size="sm">
                      {FIELD_TARGET_LABELS[item.field_target]}
                    </Badge>
                    <h2
                      id={questionHeadingId}
                      className="font-heading text-base font-semibold text-foreground"
                    >
                      {item.question}
                    </h2>
                    <p className="text-sm leading-relaxed text-secondary-text">
                      {item.why_it_matters}
                    </p>
                  </div>

                  {options.length > 0 ? (
                    <div
                      role="group"
                      aria-label="Suggested options"
                      className="flex flex-wrap gap-2"
                    >
                      {options.map((option) => {
                        const selected = answer.trim() === option;
                        return (
                          <button
                            key={option}
                            type="button"
                            disabled={isSubmitting}
                            aria-pressed={selected}
                            onClick={() => onAnswerChange(item.question_id, option)}
                            className={cn(
                              "min-h-8 max-w-full cursor-pointer whitespace-normal break-words rounded-[var(--radius-md)] border px-3 py-1.5 text-left text-xs font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] disabled:pointer-events-none disabled:opacity-60",
                              FOCUS_RING_CLASS,
                              selected
                                ? "border-accent-border bg-selected text-accent-hover"
                                : "border-border bg-surface text-foreground hover:bg-hover",
                            )}
                          >
                            {option}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}

                  <div className="space-y-1.5">
                    <label htmlFor={inputId} className="block text-xs font-medium text-muted-text">
                      Your answer
                    </label>
                    <Textarea
                      ref={(node) => registerTextareaRef?.(item.question_id, node)}
                      id={inputId}
                      value={answer}
                      onChange={(event) => onAnswerChange(item.question_id, event.target.value)}
                      onKeyDown={handleKeyDown}
                      rows={questions.length > 1 ? 2 : 3}
                      disabled={isSubmitting}
                      invalid={Boolean(fieldError)}
                      aria-describedby={[questionHeadingId, fieldError ? errorId : null]
                        .filter(Boolean)
                        .join(" ")}
                      placeholder="Share the detail that should guide the plan..."
                    />
                    {fieldError ? (
                      <p id={errorId} role="alert" className="text-xs font-medium text-destructive-text">
                        {fieldError}
                      </p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-xs text-muted-text">
            Press{" "}
            <kbd className="rounded border border-border bg-subtle px-1 py-0.5 font-mono text-[11px]">
              Enter
            </kbd>{" "}
            for a new line ·{" "}
            <kbd className="rounded border border-border bg-subtle px-1 py-0.5 font-mono text-[11px]">
              Ctrl/Cmd + Enter
            </kbd>{" "}
            to submit
          </p>

          {isSubmitting ? (
            <Alert
              variant="info"
              title="Updating plan with your clarification…"
              description="Applying your answers across goal parsing, ML prediction, and budget optimization. With live AI active, this can take up to ~2 minutes; your inputs remain preserved."
              action={
                onCancel ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onCancel();
                      window.requestAnimationFrame(() => {
                        formRef.current?.querySelector("textarea")?.focus();
                      });
                    }}
                  >
                    Cancel request
                  </Button>
                ) : null
              }
            />
          ) : null}

          {errorMessage ? (
            <Alert
              variant="destructive"
              title="Could not submit clarification"
              description={errorMessage}
            >
              {errorRequestId ? (
                <p className="mt-1 font-mono text-xs text-muted-text">
                  Request ID: {errorRequestId}
                </p>
              ) : null}
            </Alert>
          ) : null}

          {statusNotice ? (
            <Alert
              variant={statusNotice.variant}
              description={statusNotice.message}
              action={
                statusNotice.canRetry && onRetryHealth ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onRetryHealth}
                    leadingIcon={<RotateCw className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    Retry connection
                  </Button>
                ) : null
              }
            />
          ) : null}
        </PanelContent>

        <PanelFooter className="mt-5 flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
          <Button
            type="button"
            variant="outline"
            size="md"
            disabled={isSubmitting}
            onClick={onEditBrief}
            className="w-full sm:w-auto"
          >
            Back to brief
          </Button>

          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={isSubmitting}
            disabled={!canSubmit}
            trailingIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
            className="w-full sm:w-auto"
          >
            {isSubmitting ? "Updating plan…" : "Continue"}
          </Button>
        </PanelFooter>
      </Panel>
    </form>
  );
}
