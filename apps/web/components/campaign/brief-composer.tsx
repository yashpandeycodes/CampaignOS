"use client";

import { useId, useRef, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { ArrowRight, Eraser, RotateCw } from "lucide-react";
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
    >
      <Panel
        padding="none"
        className="overflow-hidden focus-within:border-accent-border"
      >
        <PanelContent className="mt-0 space-y-2.5 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={textareaId}
              className="text-xs font-semibold uppercase tracking-wider text-muted-text"
            >
              Campaign brief
            </label>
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
            className="min-h-[96px] resize-none text-sm leading-relaxed sm:text-[15px]"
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

        <PanelFooter className="mt-0 flex-col-reverse items-stretch justify-between gap-3 border-t border-border/80 bg-subtle/80 px-4 py-3 sm:flex-row sm:items-center sm:px-6">
          <p id={hintId} className="text-xs text-muted-text">
            Press{" "}
            <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] shadow-2xs">
              Enter
            </kbd>{" "}
            for a new line ·{" "}
            <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] shadow-2xs">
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
            className="w-full shadow-sm sm:w-auto"
          >
            {isSubmitting ? "Generating plan…" : "Generate plan"}
          </Button>
        </PanelFooter>
      </Panel>
    </form>
  );
}
