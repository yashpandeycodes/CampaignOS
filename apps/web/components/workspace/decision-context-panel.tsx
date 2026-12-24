"use client";

import { ContextPanel } from "@/components/layout";
import { Badge, Divider } from "@/components/ui";
import { formatIsoDate, formatObjectiveLabel } from "@/lib/formatters";
import type { CampaignPlanResponse } from "@/types/contracts";

export interface DecisionContextPanelProps {
  plan: CampaignPlanResponse;
  originalBrief: string;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
}

export function DecisionContextPanel({
  plan,
  originalBrief,
  collapsed,
  onCollapsedChange,
}: DecisionContextPanelProps) {
  const { interpreted_goal: interpretedGoal, allocation, metadata } = plan;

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
          <dl className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-text">Objective</dt>
              <dd className="text-right font-medium text-foreground">
                {interpretedGoal ? (
                  <>
                    <span>{formatObjectiveLabel(interpretedGoal.objective)}</span>
                    <span className="ml-1.5 font-mono text-[11px] text-muted-text">
                      ({interpretedGoal.objective})
                    </span>
                  </>
                ) : (
                  "Unavailable"
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-text">Target audience</dt>
              <dd className="text-right font-medium text-foreground">
                {interpretedGoal?.target_audience ?? "Not specified"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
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
                <span className="text-xs font-medium text-foreground">
                  {formatObjectiveLabel(allocation.objective_used)}
                </span>
                <span className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-secondary-text">
                  {allocation.objective_used}
                </span>
              </div>

              {allocation.tradeoffs.length > 0 ? (
                <ul className="space-y-1.5 text-secondary-text">
                  {allocation.tradeoffs.map((tradeoff, index) => (
                    <li key={index} className="leading-relaxed">
                      • {tradeoff}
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
          <dl className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-text">ML engine</dt>
              <dd className="flex items-center gap-1.5 font-mono text-[11px] text-foreground">
                <span>
                  {metadata.ml_model_name} {metadata.ml_model_version}
                </span>
                {metadata.ml_is_mock ? (
                  <Badge variant="review" size="sm">
                    Mock
                  </Badge>
                ) : null}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-text">Language model</dt>
              <dd className="flex items-center gap-1.5 font-mono text-[11px] text-foreground">
                <span>{metadata.llm_provider}</span>
                {metadata.llm_is_mock ? (
                  <Badge variant="review" size="sm">
                    Mock
                  </Badge>
                ) : null}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-text">Creator data</dt>
              <dd className="font-medium text-foreground">
                {metadata.data_contains_simulated_fields ? "Simulated" : "Real dataset"}
              </dd>
            </div>
          </dl>
        </section>

        <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3 leading-relaxed text-secondary-text">
          Planning draft only. No creator outreach, contracts, or real financial expenditure are
          executed.
        </div>
      </div>
    </ContextPanel>
  );
}
