"use client";

import { useId, useRef, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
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

export interface ClarificationPanelProps {
  originalBrief: string;
  question: string;
  helperText?: string;
  answer: string;
  onAnswerChange: (nextValue: string) => void;
  onSubmitAnswer: () => void;
  onEditBrief: () => void;
  answerTextareaRef?: RefObject<HTMLTextAreaElement | null>;
  isSubmitting?: boolean;
  integrationAvailable?: boolean;
  validationError?: string | null;
  errorMessage?: string | null;
  unavailableNotice?: string;
}

export function ClarificationPanel({
  originalBrief,
  question,
  helperText,
  answer,
  onAnswerChange,
  onSubmitAnswer,
  onEditBrief,
  answerTextareaRef,
  isSubmitting = false,
  integrationAvailable = false,
  validationError = null,
  errorMessage = null,
  unavailableNotice = "Clarification submission is not connected yet. You can review or edit your campaign brief while workspace integration is pending.",
}: ClarificationPanelProps) {
  const answerId = useId();
  const questionId = useId();
  const errorId = useId();
  const formRef = useRef<HTMLFormElement>(null);

  const trimmedLength = answer.trim().length;
  const isWhitespaceOnly = answer.length > 0 && trimmedLength === 0;
  const effectiveValidationError =
    validationError ??
    (isWhitespaceOnly ? "Please provide an answer rather than spaces only." : null);
  const canSubmit = integrationAvailable && trimmedLength > 0 && !isSubmitting;

  const describedBy = [questionId, effectiveValidationError ? errorId : null]
    .filter(Boolean)
    .join(" ");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    onSubmitAnswer();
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
    <form ref={formRef} onSubmit={handleSubmit} noValidate aria-label="Campaign clarification">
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

          {/* Backend-provided clarification request */}
          <div className="space-y-2">
            <Badge variant="info" dot>
              Clarification requested
            </Badge>
            <h2 id={questionId} className="font-heading text-base font-semibold text-foreground">
              {question}
            </h2>
            {helperText ? (
              <p className="text-sm leading-relaxed text-secondary-text">{helperText}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <label htmlFor={answerId} className="block text-xs font-medium text-muted-text">
              Your answer
            </label>
            <Textarea
              ref={answerTextareaRef}
              id={answerId}
              value={answer}
              onChange={(event) => onAnswerChange(event.target.value)}
              onKeyDown={handleKeyDown}
              rows={3}
              disabled={isSubmitting}
              invalid={Boolean(effectiveValidationError)}
              aria-describedby={describedBy}
              placeholder="Share the detail that should guide the plan..."
            />
            <p className="text-xs text-muted-text">
              Press <kbd className="rounded border border-border bg-subtle px-1 py-0.5 font-mono text-[11px]">Enter</kbd> for a new line ·{" "}
              <kbd className="rounded border border-border bg-subtle px-1 py-0.5 font-mono text-[11px]">Ctrl/Cmd + Enter</kbd> to submit
            </p>

            {effectiveValidationError ? (
              <p id={errorId} role="alert" className="text-xs font-medium text-destructive-text">
                {effectiveValidationError}
              </p>
            ) : null}
          </div>

          {errorMessage ? (
            <Alert
              variant="destructive"
              title="Could not submit clarification"
              description={errorMessage}
            />
          ) : null}

          {!integrationAvailable ? (
            <Alert variant="info" description={unavailableNotice} />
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
            Continue
          </Button>
        </PanelFooter>
      </Panel>
    </form>
  );
}
