"use client";

import { ArrowUpRight } from "lucide-react";
import { ContextPanel } from "@/components/layout";
import { Badge, Divider } from "@/components/ui";
import { formatIsoDate, formatObjectiveLabel } from "@/lib/formatters";
import type { RefinementActivityItem } from "@/lib/hooks/use-campaign-intake";
import { describePlanProvenance } from "@/lib/provenance";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";
import type { CampaignPlanResponse } from "@/types/contracts";

export interface DecisionContextPanelProps {
  plan: CampaignPlanResponse;
  originalBrief: string;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  refinementActivities?: readonly RefinementActivityItem[];
  onOpenModelEvaluation?: () => void;
}

export function DecisionContextPanel({
  plan,
  originalBrief,
  collapsed,
  onCollapsedChange,
  refinementActivities = [],
  onOpenModelEvaluation,
}: DecisionContextPanelProps) {
  const { interpreted_goal: interpretedGoal, allocation, metadata } = plan;
  const provenance = describePlanProvenance(metadata);

  return (
    <ContextPanel
      title="Decision context"
      subtitle="Goal, optimizer & provenance"
      collapsed={collapsed}
      onCollapsedChange={onCollapsedChange}
    >
      <div className="space-y-4 text-xs">
        <section aria-label="Submitted campaign brief" className="space-y-1.5">
          <h3 className="font-medium text-muted-text">Submitted brief</h3>
          <p className="whitespace-pre-wrap break-words rounded-[var(--radius-sm)] border border-border bg-subtle p-2.5 leading-relaxed text-secondary-text">
            {originalBrief || interpretedGoal?.summary || "Unavailable"}
          </p>
        </section>

        <Divider />

        <section aria-label="Goal and constraints" className="space-y-2">
          <h3 className="font-medium text-muted-text">Interpreted parameters</h3>
          <dl className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <dt className="text-muted-text">Objective</dt>
              <dd
                className="min-w-0 break-words text-right font-medium text-foreground"
                title={interpretedGoal?.objective}
              >
                {interpretedGoal ? formatObjectiveLabel(interpretedGoal.objective) : "Unavailable"}
              </dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <dt className="text-muted-text">Target audience</dt>
              <dd className="min-w-0 break-words text-right font-medium text-foreground">
                {interpretedGoal?.target_audience ?? "Not specified"}
              </dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <dt className="text-muted-text">Data cutoff</dt>
              <dd className="tabular-nums font-medium text-foreground">
                {formatIsoDate(plan.as_of_date)}
              </dd>
            </div>
          </dl>
        </section>

        <Divider />

        <section aria-label="Optimizer and tradeoffs" className="space-y-2">
          <h3 className="font-medium text-muted-text">Optimizer status</h3>
          {allocation ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  variant={allocation.optimizer_status === "infeasible" ? "review" : "neutral"}
                  size="sm"
                >
                  {allocation.optimizer_status}
                </Badge>
                <span
                  className="text-xs font-medium text-foreground"
                  title={`Backend objective_used: ${allocation.objective_used}`}
                >
                  {formatObjectiveLabel(allocation.objective_used)}
                </span>
              </div>

              {allocation.tradeoffs.length > 0 ? (
                <ul className="list-disc space-y-1.5 pl-4 text-secondary-text">
                  {allocation.tradeoffs.map((tradeoff, index) => (
                    <li key={index} className="leading-relaxed">
                      {tradeoff}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-text">No tradeoffs reported.</p>
              )}
            </div>
          ) : (
            <p className="text-muted-text">Allocation unavailable.</p>
          )}
        </section>

        <Divider />

        <section aria-label="Model and data provenance" className="space-y-2">
          <h3 className="font-medium text-muted-text">Provenance</h3>
          <dl className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
              <dt className="text-muted-text">ML engine</dt>
              <dd className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 break-all text-right font-mono text-[11px] text-foreground">
                <span>
                  {metadata.ml_model_name} {metadata.ml_model_version}
                </span>
                <Badge
                  variant={provenance.mlStatusKind === "trained" ? "neutral" : "review"}
                  size="sm"
                >
                  {provenance.mlBadgeLabel}
                </Badge>
              </dd>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
              <dt className="text-muted-text">Language model</dt>
              <dd className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 break-all text-right font-mono text-[11px] text-foreground">
                <span>{metadata.llm_provider}</span>
                <Badge
                  variant={provenance.llmStatusKind === "live" ? "neutral" : "review"}
                  size="sm"
                >
                  {provenance.llmBadgeLabel}
                </Badge>
              </dd>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
              <dt className="text-muted-text">Creator data</dt>
              <dd className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 text-right font-medium text-foreground">
                <span>
                  {metadata.data_contains_simulated_fields ? "Simulated" : "Real dataset"}
                </span>
                {metadata.data_contains_simulated_fields ? (
                  <Badge variant="review" size="sm">
                    Simulated
                  </Badge>
                ) : null}
              </dd>
            </div>
          </dl>
          {onOpenModelEvaluation ? (
            <button
              type="button"
              onClick={onOpenModelEvaluation}
              className={cn(
                "-ml-2 mt-1.5 inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-[11px] font-medium text-accent-hover hover:underline",
                FOCUS_RING_CLASS,
              )}
            >
              <span>View benchmark &amp; calibration</span>
              <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
            </button>
          ) : null}
        </section>

        {refinementActivities.length > 0 ? (
          <>
            <Divider />
            <section aria-label="Session refinement activity" className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium text-muted-text">Session refinement activity</h3>
                <Badge variant="neutral" size="sm" className="tabular-nums">
                  {refinementActivities.length}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-text">
                Client-side session log (not persistent history).
              </p>
              <ul className="space-y-2">
                {refinementActivities.slice(0, 5).map((item) => (
                  <li
                    key={item.id}
                    className="rounded-[var(--radius-sm)] border border-border bg-subtle p-2 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-1.5">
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
                            ? "Clarification"
                            : "Failed"}
                      </Badge>
                      {item.resultPlanId ? (
                        <span className="break-all font-mono text-muted-text">{item.resultPlanId}</span>
                      ) : null}
                    </div>
                    <p className="mt-1 line-clamp-2 font-medium text-foreground">
                      {item.instructionText}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          </>
        ) : null}

        <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3 leading-relaxed text-secondary-text">
          {plan.status === "approved"
            ? "Approved campaign plan. Locked from further refinements; no external outreach or expenditure is executed automatically."
            : "Planning draft only. No creator outreach, contracts, or real financial expenditure are executed."}
        </div>
      </div>
    </ContextPanel>
  );
}
