"use client";

import { BarChart3, Filter, ShieldCheck, TrendingUp } from "lucide-react";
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
  formatAgentProvenanceSummary,
  formatSpecialistConfidenceList,
  formatVerdictMeta,
  type SpecialistOverviewAgentSummary,
} from "@/lib/specialist-adapter";
import { cn } from "@/lib/utils";
import type { AgentName, Verdict } from "@/types/contracts";

const AGENT_ICONS: Readonly<Record<AgentName, typeof TrendingUp>> = {
  trend_scout: TrendingUp,
  influencer_intel: BarChart3,
  campaign_auditor: ShieldCheck,
};

const VERDICT_ORDER: readonly Verdict[] = ["back", "caution", "needs_review", "skip"];

export interface SpecialistOverviewProps {
  agents: readonly SpecialistOverviewAgentSummary[];
  totalRecommendations: number;
  activeAgentFilter: AgentName | "all";
  onToggleAgentFilter: (agent: AgentName) => void;
}

export function SpecialistOverview({
  agents,
  totalRecommendations,
  activeAgentFilter,
  onToggleAgentFilter,
}: SpecialistOverviewProps) {
  return (
    <Panel padding="md" className="sm:p-6" aria-labelledby="specialist-assessment-heading">
      <PanelHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PanelTitle as="h2" id="specialist-assessment-heading">
            Specialist assessment
          </PanelTitle>
          <Badge variant="neutral" size="sm" className="tabular-nums">
            {totalRecommendations}{" "}
            {totalRecommendations === 1 ? "recommendation" : "recommendations"}
          </Badge>
        </div>
        <PanelDescription>
          Combined evaluations from Trend Scout, Influencer Intel, and Campaign Auditor. Mock stubs
          and deterministic rules operating on simulated creator inputs are labeled explicitly.
        </PanelDescription>
      </PanelHeader>

      <PanelContent>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => {
            const Icon = AGENT_ICONS[agent.agent];
            const isActiveFilter = activeAgentFilter === agent.agent;
            const provenanceSummary = formatAgentProvenanceSummary(agent);
            const hasSimulatedOrMock =
              agent.has_mock_agent ||
              agent.evidence_sources.includes("simulated") ||
              agent.evidence_sources.includes("mock_stub");

            return (
              <div
                key={agent.agent}
                className={cn(
                  "flex flex-col justify-between rounded-[var(--radius-md)] border p-4 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                  isActiveFilter
                    ? "border-accent-border bg-selected"
                    : "border-border bg-subtle",
                )}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-border bg-surface text-accent">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <h3 className="font-heading text-sm font-semibold text-foreground">
                        {agent.name}
                      </h3>
                    </div>

                    <Badge variant="neutral" size="sm" className="tabular-nums">
                      {agent.recommendation_count}{" "}
                      {agent.recommendation_count === 1 ? "creator" : "creators"}
                    </Badge>
                  </div>

                  <p className="text-xs leading-relaxed text-muted-text">{agent.role}</p>

                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant={hasSimulatedOrMock ? "review" : "neutral"} size="sm">
                      {provenanceSummary}
                    </Badge>
                  </div>

                  {/* Verdict distribution derived strictly from returned recommendations */}
                  <div className="space-y-1.5 border-t border-border pt-2.5">
                    <p className="text-[11px] font-medium text-muted-text">Returned verdicts</p>
                    {agent.recommendation_count === 0 ? (
                      <p className="text-xs text-secondary-text">No recommendations returned.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {VERDICT_ORDER.filter((verdict) => agent.verdict_counts[verdict] > 0).map(
                          (verdict) => {
                            const meta = formatVerdictMeta(verdict);
                            return (
                              <Badge
                                key={verdict}
                                variant={meta.variant}
                                size="sm"
                                className="tabular-nums"
                                title={`Raw verdict: ${verdict}`}
                              >
                                {agent.verdict_counts[verdict]} {meta.label}
                              </Badge>
                            );
                          },
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-muted-text">Confidence labels</span>
                    <span className="font-medium text-foreground">
                      {formatSpecialistConfidenceList(agent.confidence_levels)}
                    </span>
                  </div>
                </div>

                <div className="mt-3 border-t border-border pt-3">
                  <Button
                    type="button"
                    variant={isActiveFilter ? "primary" : "secondary"}
                    size="sm"
                    className="w-full"
                    aria-pressed={isActiveFilter}
                    leadingIcon={<Filter className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                    onClick={() => onToggleAgentFilter(agent.agent)}
                  >
                    {isActiveFilter ? `Filtering by ${agent.name}` : `Filter to ${agent.name}`}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </PanelContent>
    </Panel>
  );
}
