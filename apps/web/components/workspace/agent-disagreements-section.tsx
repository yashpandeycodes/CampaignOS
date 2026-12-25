"use client";

import { ArrowRight, FileSearch, Scale } from "lucide-react";
import {
  Badge,
  Button,
  Panel,
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
} from "@/components/ui";
import {
  formatShortAlias,
} from "@/lib/formatters";
import {
  formatVerdictMeta,
  type CreatorAllocationStatus,
  type DisagreementViewModel,
} from "@/lib/specialist-adapter";

function formatAllocationOutcomeLabel(
  status: CreatorAllocationStatus,
  postsAllocated: number,
): string {
  if (status === "selected") {
    return `Selected (${postsAllocated} ${postsAllocated === 1 ? "post" : "posts"})`;
  }
  if (status === "skipped") return "Skipped in allocation";
  if (status === "no_allocation") return "No allocation data";
  return "Not in allocation";
}

export interface AgentDisagreementsSectionProps {
  disagreements: readonly DisagreementViewModel[];
  onInspectCreatorEvidence: (creatorId: string) => void;
}

export function AgentDisagreementsSection({
  disagreements,
  onInspectCreatorEvidence,
}: AgentDisagreementsSectionProps) {
  return (
    <Panel
      id="agent-disagreements"
      padding="md"
      className="scroll-mt-28 sm:p-6 lg:scroll-mt-20"
      aria-labelledby="agent-disagreements-heading"
    >
      <PanelHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PanelTitle as="h2" id="agent-disagreements-heading">
            Agent disagreements & decision trade-offs
          </PanelTitle>
          <Badge variant={disagreements.length > 0 ? "review" : "neutral"} size="sm" className="tabular-nums">
            {disagreements.length} {disagreements.length === 1 ? "disagreement" : "disagreements"}
          </Badge>
        </div>
        <PanelDescription>
          Authoritative conflicts recorded between specialist agents, their backend resolutions,
          and resulting plan impacts. Original recommendations remain preserved alongside every
          resolution.
        </PanelDescription>
      </PanelHeader>

      <PanelContent>
        {disagreements.length === 0 ? (
          <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-border bg-subtle p-4 text-sm">
            <Scale className="mt-0.5 h-4 w-4 shrink-0 text-muted-text" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-medium text-foreground">
                No agent disagreements were reported for this plan.
              </p>
              <p className="text-xs leading-relaxed text-muted-text">
                When specialists diverge on a candidate creator, the backend records both original
                positions, the resolution rationale, and the allocation impact here. Absence of a
                disagreement record does not guarantee full specialist consensus.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {disagreements.map((record) => (
              <article
                key={record.key}
                className="rounded-[var(--radius-md)] border border-border bg-surface p-4"
              >
                <div className="flex flex-col gap-3 border-b border-border pb-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-heading text-sm font-semibold text-foreground">
                        {record.display_alias}
                      </h3>
                      <span className="font-mono text-xs text-muted-text">
                        {record.creator_id}
                      </span>
                      <Badge variant="neutral" size="sm">
                        {formatAllocationOutcomeLabel(
                          record.allocation_status,
                          record.posts_allocated,
                        )}
                      </Badge>
                      <Badge variant={record.impact.variant} size="sm">
                        Plan impact: {record.impact.label}
                      </Badge>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="shrink-0 self-start"
                    leadingIcon={<FileSearch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                    onClick={() => onInspectCreatorEvidence(record.creator_id)}
                    aria-label={`Inspect disagreement evidence for ${formatShortAlias(record.display_alias)} (${record.creator_id})`}
                  >
                    Inspect evidence
                  </Button>
                </div>

                {/* Explicit 4-step decision chain */}
                <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
                  {/* Step 1: Preserved specialist positions */}
                  <div className="rounded-[var(--radius-sm)] border border-border bg-subtle p-3">
                    <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-text">
                      <span>1. Specialist positions</span>
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </p>
                    <ul className="mt-2 space-y-2">
                      {record.involved_positions.map((pos) => {
                        const verdictMeta = formatVerdictMeta(pos.recommendation?.verdict);
                        return (
                          <li key={pos.agent} className="space-y-1 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="font-medium text-foreground">{pos.agent_name}</span>
                              <Badge variant={verdictMeta.variant} size="sm">
                                {verdictMeta.label}
                              </Badge>
                            </div>
                            <p className="leading-relaxed text-secondary-text">
                              {pos.recommendation?.summary ??
                                "Original recommendation record unavailable."}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {/* Step 2: Disagreement description */}
                  <div className="rounded-[var(--radius-sm)] border border-border bg-subtle p-3">
                    <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-text">
                      <span>2. Disagreement</span>
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-foreground">
                      {record.description}
                    </p>
                  </div>

                  {/* Step 3 & 4: Backend resolution & impact */}
                  <div className="rounded-[var(--radius-sm)] border border-review-border bg-review-tint p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-review-text">
                      3. Resolution & 4. Plan impact
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-foreground">
                      {record.resolution}
                    </p>
                    {record.skipped_reason ? (
                      <p className="mt-2 border-t border-review-border pt-2 text-[11px] text-secondary-text">
                        Allocation note: {record.skipped_reason}
                      </p>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </PanelContent>
    </Panel>
  );
}
