"use client";

import { useId, useRef, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { ArrowRight, Eraser } from "lucide-react";
import { Alert, Button, Panel, PanelContent, PanelFooter, Textarea } from "@/components/ui";

export interface BriefComposerProps {
  value: string;
  onChange: (nextValue: string) => void;
  onSubmit: () => void;
  onClear?: () => void;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  isSubmitting?: boolean;
  integrationAvailable?: boolean;
  validationError?: string | null;
  submitError?: string | null;
  unavailableNotice?: string;
}

export function BriefComposer({
  value,
  onChange,
  onSubmit,
  onClear,
  textareaRef,
  isSubmitting = false,
  integrationAvailable = false,
  validationError = null,
  submitError = null,
  unavailableNotice = "Live plan generation is not connected yet. You can draft and refine your campaign brief here while workspace integration is being completed.",
}: BriefComposerProps) {
  const textareaId = useId();
  const hintId = useId();
  const errorId = useId();
  const formRef = useRef<HTMLFormElement>(null);

  const trimmedLength = value.trim().length;
  const isWhitespaceOnly = value.length > 0 && trimmedLength === 0;
  const effectiveValidationError =
    validationError ?? (isWhitespaceOnly ? "Please enter campaign details rather than spaces only." : null);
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
    <form ref={formRef} onSubmit={handleFormSubmit} noValidate aria-label="Campaign brief composer">
      <Panel padding="md" className="sm:p-6">
        <PanelContent className="mt-0 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={textareaId} className="text-xs font-medium text-muted-text">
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
            rows={5}
            disabled={isSubmitting}
            invalid={Boolean(effectiveValidationError)}
            aria-describedby={describedBy}
            placeholder="Describe your product, target audience, timeline, and budget in plain language..."
            className="min-h-[136px] text-sm sm:text-[15px]"
          />

          {effectiveValidationError ? (
            <p id={errorId} role="alert" className="text-xs font-medium text-destructive-text">
              {effectiveValidationError}
            </p>
          ) : null}

          {submitError ? (
            <Alert
              variant="destructive"
              title="Could not submit campaign brief"
              description={submitError}
            />
          ) : null}

          {!integrationAvailable ? (
            <Alert variant="info" description={unavailableNotice} />
          ) : null}
        </PanelContent>

        <PanelFooter className="mt-4 flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
          <p id={hintId} className="text-xs text-muted-text">
            Press <kbd className="rounded border border-border bg-subtle px-1 py-0.5 font-mono text-[11px]">Enter</kbd> for a new line ·{" "}
            <kbd className="rounded border border-border bg-subtle px-1 py-0.5 font-mono text-[11px]">Ctrl/Cmd + Enter</kbd> to submit
          </p>

          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={isSubmitting}
            disabled={!canSubmit}
            trailingIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
            className="w-full sm:w-auto"
          >
            Generate plan
          </Button>
        </PanelFooter>
      </Panel>
    </form>
  );
}
