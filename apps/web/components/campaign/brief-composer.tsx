"use client";

import { useId, useRef, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { ArrowRight, CalendarDays, CircleDollarSign, Eraser, Pencil, RotateCw, Target, Users } from "lucide-react";
import { Alert, Button, Panel, PanelContent, PanelFooter, Textarea } from "@/components/ui";

export interface ComposerStatusNotice {
  variant: "info" | "review" | "destructive";
  message: string;
  canRetry?: boolean;
}

export interface BriefComposerProps {
  value: string;
  onChange: (nextValue: string) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  onClear?: () => void;
  onRetryHealth?: () => void;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  isSubmitting?: boolean;
  integrationAvailable?: boolean;
  validationError?: string | null;
  submitError?: string | null;
  submitRequestId?: string | null;
  statusNotice?: ComposerStatusNotice | null;
}

export function BriefComposer({
  value,
  onChange,
  onSubmit,
  onCancel,
  onClear,
  onRetryHealth,
  textareaRef,
  isSubmitting = false,
  integrationAvailable = false,
  validationError = null,
  submitError = null,
  submitRequestId = null,
  statusNotice = null,
}: BriefComposerProps) {
  const textareaId = useId();
  const hintId = useId();
  const errorId = useId();
  const formRef = useRef<HTMLFormElement>(null);

  const trimmedLength = value.trim().length;
  const isWhitespaceOnly = value.length > 0 && trimmedLength === 0;
  const effectiveValidationError =
    validationError ??
    (isWhitespaceOnly ? "Please enter campaign details rather than spaces only." : null);
  const canSubmit = integrationAvailable && trimmedLength > 0 && !isSubmitting;

  const describedBy = [hintId, effectiveValidationError ? errorId : null]
    .filter(Boolean)
    .join(" ");

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    onSubmit();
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
      onSubmit={handleFormSubmit}
      noValidate
      aria-busy={isSubmitting}
      aria-label="Campaign brief composer"
      className="cos-fade-up cos-delay-2"
    >
      <Panel padding="md" className="cos-hero-composer rounded-[var(--radius-lg)] sm:p-5">
        <PanelContent className="relative z-10 mt-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={textareaId}
              className="inline-flex items-center gap-2 text-sm font-semibold text-foreground"
            >
              <Pencil className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Campaign brief</span>
            </label>
            <div className="flex items-center gap-3">
              <div className="hidden items-center gap-3.5 text-xs text-muted-text sm:flex" aria-hidden="true">
                <span className="inline-flex items-center gap-1">
                  <Target className="h-3.5 w-3.5 text-secondary-text" />
                  Goal
                </span>
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5 text-secondary-text" />
                  Audience
                </span>
                <span className="inline-flex items-center gap-1">
                  <CalendarDays className="h-3.5 w-3.5 text-secondary-text" />
                  Timeline
                </span>
                <span className="inline-flex items-center gap-1">
                  <CircleDollarSign className="h-3.5 w-3.5 text-secondary-text" />
                  Budget ₹
                </span>
              </div>
              {value.length > 0 && onClear ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isSubmitting}
                  onClick={onClear}
                  leadingIcon={<Eraser className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Clear
                </Button>
              ) : null}
            </div>
          </div>

          <Textarea
            ref={textareaRef}
            id={textareaId}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            rows={4}
            disabled={isSubmitting}
            invalid={Boolean(effectiveValidationError)}
            aria-describedby={describedBy}
            placeholder="Describe your product, target audience, timeline, and budget in plain language..."
            className="min-h-[112px] border-transparent bg-transparent px-0 text-sm text-foreground placeholder:text-secondary-text/75 focus-visible:border-transparent focus-visible:ring-0 sm:text-[15px]"
          />

          {effectiveValidationError ? (
            <p id={errorId} role="alert" className="text-xs font-medium text-destructive-text">
              {effectiveValidationError}
            </p>
          ) : null}

          {isSubmitting ? (
            <Alert
              variant="info"
              title="Generating campaign plan…"
              description="Running goal parsing, creator view predictions, and budget optimization. With live AI active, this can take up to 90 seconds; your brief remains preserved."
              action={
                onCancel ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onCancel();
                      window.requestAnimationFrame(() => {
                        (
                          textareaRef?.current ??
                          formRef.current?.querySelector("textarea")
                        )?.focus();
                      });
                    }}
                  >
                    Cancel request
                  </Button>
                ) : null
              }
            />
          ) : null}

          {submitError ? (
            <Alert
              variant="destructive"
              title="Could not submit campaign brief"
              description={submitError}
            >
              {submitRequestId ? (
                <p className="mt-1 font-mono text-xs text-muted-text">
                  Request ID: {submitRequestId}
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

        <PanelFooter className="relative z-10 mt-4 flex-col-reverse items-stretch justify-between gap-3 border-t border-border/60 pt-3 sm:flex-row sm:items-center">
          <p id={hintId} className="text-xs text-muted-text">
            Press{" "}
            <kbd className="rounded border border-border-control/60 bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-secondary-text">
              Enter
            </kbd>{" "}
            for a new line ·{" "}
            <kbd className="rounded border border-border-control/60 bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-secondary-text">
              Ctrl/Cmd + Enter
            </kbd>{" "}
            to submit
          </p>

          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={isSubmitting}
            disabled={!canSubmit}
            trailingIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
            className="cos-gold-btn w-full sm:w-auto"
          >
            {isSubmitting ? "Generating plan…" : "Generate plan"}
          </Button>
        </PanelFooter>
      </Panel>
    </form>
  );
}
