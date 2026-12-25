"use client";

import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Check, ChevronDown, Lock, Send, Sparkles, X } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Divider,
  Input,
  Panel,
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  Textarea,
} from "@/components/ui";
import { formatShortAlias } from "@/lib/formatters";
import type {
  RefinementActivityItem,
  RefinementErrorState,
  StagedCreatorConstraints,
} from "@/lib/hooks/use-campaign-intake";
import { isFallbackIdentifier } from "@/lib/provenance";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";
import type { CampaignPlanResponse, CreatorProfile } from "@/types/contracts";

export interface RefinementComposerProps {
  latestPlan: CampaignPlanResponse;
  isViewingHistoricalRevision: boolean;
  onReturnToLatest?: () => void;
  instruction: string;
  onInstructionChange: (value: string) => void;
  onPopulateSuggestion: (suggestion: string) => void;
  stagedConstraints: StagedCreatorConstraints;
  onTogglePin: (creatorId: string) => void;
  onToggleExclude: (creatorId: string) => void;
  onClearStaged: () => void;
  validationError: string | null;
  submitError: RefinementErrorState | null;
  isSubmitting: boolean;
  integrationAvailable: boolean;
  onSubmit: () => void;
  onCancel?: () => void;
  pendingClarification: CampaignPlanResponse | null;
  clarificationAnswers: Record<string, string>;
  clarificationValidationErrors: Record<string, string>;
  isSubmittingClarification: boolean;
  clarificationError: RefinementErrorState | null;
  onClarificationAnswerChange: (questionId: string, value: string) => void;
  onSubmitClarification: () => void;
  onDismissClarification: () => void;
  activities: readonly RefinementActivityItem[];
  creatorsById?: Readonly<Record<string, CreatorProfile>>;
  revisions: readonly CampaignPlanResponse[];
  onSelectRevisionIndex?: (index: number) => void;
}

function resolveCreatorAlias(
  creatorId: string,
  plan: CampaignPlanResponse,
  creatorsById?: Readonly<Record<string, CreatorProfile>>,
): string {
  const fromAlloc = plan.allocation?.allocations.find((a) => a.creator_id === creatorId)?.display_alias;
  const fromSkip = plan.allocation?.skipped_candidates.find((s) => s.creator_id === creatorId)?.display_alias;
  const fromCatalog = creatorsById?.[creatorId]?.display_alias;
  return fromAlloc ?? fromSkip ?? fromCatalog ?? creatorId;
}

function buildSuggestions(
  plan: CampaignPlanResponse,
  creatorsById?: Readonly<Record<string, CreatorProfile>>,
): Array<{ label: string; prompt: string }> {
  const suggestions: Array<{ label: string; prompt: string }> = [
    {
      label: "Cut budget to ₹6 lakh",
      prompt: "Cut budget to ₹6 lakh",
    },
    {
      label: "Max 2 posts per creator",
      prompt: "Max 2 posts per creator",
    },
    {
      label: "Focus on engagement",
      prompt: "Switch to engagement objective",
    },
  ];

  const firstAllocated = plan.allocation?.allocations[0];
  const firstSkipped = plan.allocation?.skipped_candidates[0];
  if (firstAllocated) {
    suggestions.push({
      label: `Exclude ${formatShortAlias(firstAllocated.display_alias)} (${firstAllocated.creator_id})`,
      prompt: `Exclude ${firstAllocated.creator_id}`,
    });
  }
  if (firstSkipped) {
    suggestions.push({
      label: `Keep ${formatShortAlias(firstSkipped.display_alias)} (${firstSkipped.creator_id})`,
      prompt: `Pin ${firstSkipped.creator_id}`,
    });
  } else if (creatorsById) {
    const firstNonAlloc = Object.values(creatorsById).find(
      (c) => !plan.allocation?.allocations.some((a) => a.creator_id === c.creator_id),
    );
    if (firstNonAlloc) {
      suggestions.push({
        label: `Keep ${formatShortAlias(firstNonAlloc.display_alias)} (${firstNonAlloc.creator_id})`,
        prompt: `Pin ${firstNonAlloc.creator_id}`,
      });
    }
  }

  return suggestions;
}

export function RefinementComposer({
  latestPlan,
  isViewingHistoricalRevision,
  onReturnToLatest,
  instruction,
  onInstructionChange,
  onPopulateSuggestion,
  stagedConstraints,
  onTogglePin,
  onToggleExclude,
  onClearStaged,
  validationError,
  submitError,
  isSubmitting,
  integrationAvailable,
  onSubmit,
  onCancel,
  pendingClarification,
  clarificationAnswers,
  clarificationValidationErrors,
  isSubmittingClarification,
  clarificationError,
  onClarificationAnswerChange,
  onSubmitClarification,
  onDismissClarification,
  activities,
  creatorsById,
  revisions,
  onSelectRevisionIndex,
}: RefinementComposerProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [activityOpen, setActivityOpen] = useState(false);

  const textareaId = useId();
  const helperId = useId();
  const errorId = useId();
  const activityListId = useId();

  const isApproved = latestPlan.status === "approved";
  const hasStaged =
    stagedConstraints.pinnedIds.length > 0 || stagedConstraints.excludedIds.length > 0;
  const isLocked = isApproved || isViewingHistoricalRevision;
  const canEdit = !isLocked && !isSubmitting && !isSubmittingClarification;

  const suggestions = buildSuggestions(latestPlan, creatorsById);

  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isLocked && !isSubmitting) {
      onSubmit();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!isLocked && integrationAvailable && !isSubmitting) {
        formRef.current?.requestSubmit();
      }
    }
  };

  const handleSuggestionClick = (prompt: string) => {
    onPopulateSuggestion(prompt);
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(prompt.length, prompt.length);
      }
    });
  };

  const describedByIds = [
    helperId,
    validationError ? errorId : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <Panel
      id="refine-section"
      padding="md"
      className="scroll-mt-28 sm:p-6 lg:scroll-mt-20"
      aria-labelledby="refine-campaign-heading"
    >
      <PanelHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <PanelTitle as="h2" id="refine-campaign-heading">
              Refine your campaign
            </PanelTitle>
            <Badge variant="neutral" size="sm" className="font-mono">
              Target: {latestPlan.plan_id}
            </Badge>
          </div>
          {isApproved ? (
            <Badge variant="positive" size="sm" icon={<Lock className="h-3 w-3" aria-hidden="true" />}>
              Approved & locked
            </Badge>
          ) : null}
        </div>
        <PanelDescription>
          Request budget changes, creator exclusions or pins, post limits, or objective shifts in
          plain language. Your current valid draft stays preserved if a request fails or needs
          clarification.
        </PanelDescription>
      </PanelHeader>

      <PanelContent className="space-y-4">
        {isApproved ? (
          <Alert
            variant="positive"
            icon={<Lock className="mt-0.5 h-4 w-4 shrink-0 text-positive-text" aria-hidden="true" />}
            title="Plan approved and locked"
            description="This campaign plan is approved and immutable. Refinements and creator constraint edits are disabled."
          />
        ) : null}

        {!isApproved && isViewingHistoricalRevision ? (
          <Alert
            variant="info"
            title="Viewing an earlier revision"
            description={`Refinements apply to the current draft (${latestPlan.plan_id}). Switch back to the latest draft to continue refining.`}
            action={
              onReturnToLatest ? (
                <Button type="button" variant="outline" size="sm" onClick={onReturnToLatest}>
                  Return to latest
                </Button>
              ) : undefined
            }
          />
        ) : null}

        {!integrationAvailable && !isApproved ? (
          <Alert
            variant="review"
            title="Backend offline — refinement unavailable"
            description="Connect to the CampaignOS backend to submit plan refinements. Your draft text and staged selections remain preserved."
          />
        ) : null}

        {!isApproved ? (
          <form ref={formRef} onSubmit={handleFormSubmit} className="space-y-3" noValidate>
            {/* Editable suggested refinement chips */}
            <div className="space-y-1.5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-text">
                <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>Quick editable prompts (populates below without submitting):</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleSuggestionClick(item.prompt)}
                    className={cn(
                      "min-h-7 max-w-full cursor-pointer rounded-[var(--radius-sm)] border border-border bg-subtle px-2.5 py-1 text-left text-xs font-medium text-secondary-text transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:bg-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-50",
                      FOCUS_RING_CLASS,
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Staged creator pin / exclude chips */}
            {hasStaged ? (
              <div
                aria-label="Staged creator constraints"
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-accent-border bg-selected/60 px-3 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-foreground">Staged for next plan:</span>
                  {stagedConstraints.pinnedIds.map((id) => (
                    <button
                      key={`pin-${id}`}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => onTogglePin(id)}
                      className={cn(
                        "inline-flex min-h-7 max-w-full cursor-pointer items-center gap-1 whitespace-normal break-words rounded-[var(--radius-sm)] border border-accent-border bg-surface px-2.5 py-1 text-left font-medium text-accent-hover transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:bg-hover disabled:opacity-50",
                        FOCUS_RING_CLASS,
                      )}
                      aria-label={`Remove staged keep for ${id}`}
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      <span>
                        Keep {formatShortAlias(resolveCreatorAlias(id, latestPlan, creatorsById))} ({id})
                      </span>
                      <X className="h-3 w-3 text-muted-text" aria-hidden="true" />
                    </button>
                  ))}
                  {stagedConstraints.excludedIds.map((id) => (
                    <button
                      key={`excl-${id}`}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => onToggleExclude(id)}
                      className={cn(
                        "inline-flex min-h-7 max-w-full cursor-pointer items-center gap-1 whitespace-normal break-words rounded-[var(--radius-sm)] border border-review-border bg-review-tint px-2.5 py-1 text-left font-medium text-review-text transition-opacity duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:opacity-90 disabled:opacity-50",
                        FOCUS_RING_CLASS,
                      )}
                      aria-label={`Remove staged exclude for ${id}`}
                    >
                      <span>
                        Exclude {formatShortAlias(resolveCreatorAlias(id, latestPlan, creatorsById))} ({id})
                      </span>
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={onClearStaged}
                  className={cn(
                    "min-h-7 cursor-pointer rounded-[var(--radius-sm)] px-2 py-1 text-xs font-medium text-muted-text transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:text-foreground disabled:opacity-50",
                    FOCUS_RING_CLASS,
                  )}
                >
                  Clear staged
                </button>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label htmlFor={textareaId} className="block text-xs font-medium text-foreground">
                Refinement instruction
              </label>
              <Textarea
                ref={textareaRef}
                id={textareaId}
                rows={3}
                value={instruction}
                onChange={(e) => onInstructionChange(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={!canEdit}
                invalid={Boolean(validationError)}
                aria-describedby={describedByIds}
                placeholder='e.g. "Cut budget to ₹6 lakh, exclude cr_003" or "Max 2 posts per creator"'
              />
              {validationError ? (
                <p id={errorId} role="alert" className="text-xs font-medium text-destructive-text">
                  {validationError}
                </p>
              ) : null}
            </div>

            {isSubmitting ? (
              <Alert
                variant="info"
                title="Updating campaign plan…"
                description="Running refinement parsing, ML forecasts, and OR-Tools optimization. With live AI active, this can take up to ~2 minutes; your current draft and inputs remain preserved."
                action={
                  onCancel ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onCancel();
                        window.requestAnimationFrame(() => {
                          textareaRef.current?.focus();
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
                title="Could not update plan"
                description={submitError.message}
              >
                {submitError.requestId ? (
                  <p className="mt-1 font-mono text-[11px] text-muted-text">
                    Request ID: {submitError.requestId}
                  </p>
                ) : null}
              </Alert>
            ) : null}

            <div className="flex flex-col-reverse items-stretch justify-between gap-2 sm:flex-row sm:items-center">
              <p id={helperId} className="text-xs text-muted-text">
                Press <code className="font-mono">Enter</code> for a new line ·{" "}
                <code className="font-mono">Ctrl/Cmd + Enter</code> to update plan
              </p>

              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={isSubmitting}
                disabled={isLocked || !integrationAvailable || isSubmittingClarification}
                leadingIcon={<Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                className="w-full shrink-0 sm:w-auto"
              >
                {isSubmitting ? "Updating plan…" : "Update plan"}
              </Button>
            </div>
          </form>
        ) : null}

        {/* Inline refinement clarification (when backend returns status: "needs_clarification") */}
        {pendingClarification ? (
          <div
            role="region"
            aria-label="Refinement clarification required"
            className="space-y-3 rounded-[var(--radius-md)] border border-review-border bg-review-tint p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="review" size="sm">
                    Clarification needed
                  </Badge>
                  <span className="break-all font-mono text-[11px] text-muted-text">
                    {pendingClarification.plan_id}
                  </span>
                </div>
                <p className="text-xs text-secondary-text">
                  Your previous valid draft ({latestPlan.plan_id}) remains intact below while we
                  resolve this question.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onDismissClarification}
                disabled={isSubmittingClarification}
              >
                Dismiss
              </Button>
            </div>

            {pendingClarification.clarifying_questions.map((q) => {
              const value = clarificationAnswers[q.question_id] ?? "";
              const qError = clarificationValidationErrors[q.question_id];

              return (
                <div
                  key={q.question_id}
                  className="space-y-2.5 rounded-[var(--radius-sm)] border border-border bg-surface p-3.5"
                >
                  <p className="text-sm font-medium text-foreground">{q.question}</p>
                  <p className="text-xs leading-relaxed text-secondary-text">{q.why_it_matters}</p>

                  {q.options && q.options.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Clarification options">
                      {q.options.map((opt) => {
                        const isChosen = value === opt;
                        const alias = resolveCreatorAlias(opt, latestPlan, creatorsById);
                        const display =
                          alias !== opt ? `${formatShortAlias(alias)} (${opt})` : opt;

                        return (
                          <button
                            key={opt}
                            type="button"
                            aria-pressed={isChosen}
                            disabled={isSubmittingClarification}
                            onClick={() => onClarificationAnswerChange(q.question_id, opt)}
                            className={cn(
                              "min-h-7 max-w-full cursor-pointer whitespace-normal break-words rounded-[var(--radius-sm)] border px-2.5 py-1 text-left text-xs transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                              FOCUS_RING_CLASS,
                              isChosen
                                ? "border-accent-border bg-selected font-semibold text-foreground"
                                : "border-border bg-subtle text-secondary-text hover:bg-hover",
                            )}
                          >
                            {display}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}

                  <div className="space-y-1">
                    <label
                      htmlFor={`clarify-${q.question_id}`}
                      className="block text-xs font-medium text-muted-text"
                    >
                      Clarification answer
                    </label>
                    <Input
                      id={`clarify-${q.question_id}`}
                      size="sm"
                      value={value}
                      onChange={(e) => onClarificationAnswerChange(q.question_id, e.target.value)}
                      invalid={Boolean(qError)}
                      aria-describedby={qError ? `clarify-error-${q.question_id}` : undefined}
                      disabled={isSubmittingClarification}
                      placeholder="Select an option above or enter your answer"
                    />
                    {qError ? (
                      <p
                        id={`clarify-error-${q.question_id}`}
                        role="alert"
                        className="text-xs font-medium text-destructive-text"
                      >
                        {qError}
                      </p>
                    ) : null}
                  </div>
                </div>
              );
            })}

            {isSubmittingClarification ? (
              <Alert
                variant="info"
                title="Submitting clarification…"
                description="Applying your selection and regenerating the draft. Live AI calls can take up to ~2 minutes; your previous draft stays intact."
                action={
                  onCancel ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={onCancel}
                    >
                      Cancel request
                    </Button>
                  ) : null
                }
              />
            ) : null}

            {clarificationError ? (
              <Alert
                variant="destructive"
                title="Could not submit clarification"
                description={clarificationError.message}
              >
                {clarificationError.requestId ? (
                  <p className="mt-1 font-mono text-[11px] text-muted-text">
                    Request ID: {clarificationError.requestId}
                  </p>
                ) : null}
              </Alert>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={isSubmittingClarification}
                disabled={!integrationAvailable || isSubmittingClarification}
                onClick={onSubmitClarification}
              >
                {isSubmittingClarification ? "Submitting…" : "Submit clarification"}
              </Button>
            </div>
          </div>
        ) : null}

        {/* Client-side refinement activity summary */}
        {activities.length > 0 ? (
          <>
            <Divider />
            <div>
              <button
                type="button"
                aria-expanded={activityOpen}
                aria-controls={activityListId}
                onClick={() => setActivityOpen((prev) => !prev)}
                className={cn(
                  "-ml-2 flex min-h-7 cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1 text-xs font-medium text-secondary-text transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:text-foreground",
                  FOCUS_RING_CLASS,
                )}
              >
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-[var(--duration-fast)]",
                    activityOpen && "rotate-180",
                  )}
                  aria-hidden="true"
                />
                <span>Session refinement activity ({activities.length})</span>
              </button>

              {activityOpen ? (
                <div id={activityListId} className="mt-2.5 space-y-2">
                  <p className="text-[11px] text-muted-text">
                    Client-side record of instructions submitted during this workspace session (not
                    persistent backend audit history).
                  </p>
                  <ul className="space-y-2">
                    {activities.map((item) => {
                      const revIdx = item.resultPlanId
                        ? revisions.findIndex((r) => r.plan_id === item.resultPlanId)
                        : -1;
                      return (
                        <li
                          key={item.id}
                          className="rounded-[var(--radius-sm)] border border-border bg-subtle p-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-foreground">
                              &ldquo;{item.instructionText}&rdquo;
                            </span>
                            <div className="flex items-center gap-1.5">
                              <Badge
                                variant={
                                  item.status === "applied"
                                    ? "positive"
                                    : item.status === "needs_clarification"
                                      ? "review"
                                      : "destructive"
                                }
                                size="sm"
                              >
                                {item.status === "applied"
                                  ? "Updated"
                                  : item.status === "needs_clarification"
                                    ? "Clarification needed"
                                    : "Failed"}
                              </Badge>
                              {item.status === "applied" &&
                              item.llmIsMock &&
                              isFallbackIdentifier(item.llmProvider) ? (
                                <Badge variant="review" size="sm">
                                  Mock fallback
                                </Badge>
                              ) : null}
                              {revIdx >= 0 && onSelectRevisionIndex ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectRevisionIndex(revIdx)}
                                  className={cn(
                                    "inline-flex min-h-6 cursor-pointer items-center rounded px-1.5 py-0.5 font-mono text-[11px] text-accent-hover hover:underline",
                                    FOCUS_RING_CLASS,
                                  )}
                                >
                                  {item.resultPlanId}
                                </button>
                              ) : item.resultPlanId ? (
                                <span className="font-mono text-[11px] text-muted-text">
                                  {item.resultPlanId}
                                </span>
                              ) : null}
                            </div>
                          </div>
                          {item.headline || item.detailMessage ? (
                            <p className="mt-1 text-secondary-text">
                              {item.headline ?? item.detailMessage}
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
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
