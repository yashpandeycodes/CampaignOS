import { BarChart3, ShieldCheck, TrendingUp } from "lucide-react";
import { Badge, Panel, PanelContent, PanelDescription, PanelHeader, PanelTitle } from "@/components/ui";
import type { AgentName, AgentRecommendation } from "@/types/contracts";

const AGENT_META: ReadonlyArray<{
  key: AgentName;
  name: string;
  role: string;
  Icon: typeof TrendingUp;
}> = [
  {
    key: "trend_scout",
    name: "Trend Scout",
    role: "Identifies relevant topic momentum.",
    Icon: TrendingUp,
  },
  {
    key: "influencer_intel",
    name: "Influencer Intel",
    role: "Estimates creator performance using the prediction model.",
    Icon: BarChart3,
  },
  {
    key: "campaign_auditor",
    name: "Campaign Auditor",
    role: "Evaluates content suitability and unusual patterns.",
    Icon: ShieldCheck,
  },
];

export interface SpecialistAgentsSummaryProps {
  recommendations: readonly AgentRecommendation[];
}

export function SpecialistAgentsSummary({ recommendations }: SpecialistAgentsSummaryProps) {
  return (
    <Panel padding="md" className="sm:p-6" aria-labelledby="specialist-agents-workspace-heading">
      <PanelHeader>
        <PanelTitle as="h2" id="specialist-agents-workspace-heading">
          Specialist agent foundation
        </PanelTitle>
        <PanelDescription>
          High-level signals returned by the three specialist agents for this draft. Detailed
          evidence breakdowns and conflict inspection arrive in a later phase.
        </PanelDescription>
      </PanelHeader>

      <PanelContent>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {AGENT_META.map(({ key, name, role, Icon }) => {
            const agentRecs = recommendations.filter((rec) => rec.agent === key);
            const hasMock = agentRecs.some((rec) => rec.is_mock);
            const sample = agentRecs[0];

            return (
              <div
                key={key}
                className="flex flex-col justify-between rounded-[var(--radius-md)] border border-border bg-subtle p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-border bg-surface text-accent">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <h3 className="font-heading text-sm font-semibold text-foreground">{name}</h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      <Badge variant="neutral" size="sm" className="tabular-nums">
                        {agentRecs.length} {agentRecs.length === 1 ? "note" : "notes"}
                      </Badge>
                      {hasMock ? (
                        <Badge variant="review" size="sm">
                          Mock
                        </Badge>
                      ) : null}
                    </div>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-muted-text">{role}</p>
                </div>

                {sample ? (
                  <div className="mt-3 border-t border-border pt-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-muted-text">
                      <span className="font-mono">{sample.creator_id}</span>
                      <Badge
                        variant={
                          sample.verdict === "caution" || sample.verdict === "needs_review"
                            ? "review"
                            : "neutral"
                        }
                        size="sm"
                      >
                        {sample.verdict.replace("_", " ")}
                      </Badge>
                    </div>
                    <p className="mt-1.5 line-clamp-2 leading-relaxed text-secondary-text">
                      {sample.summary}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 border-t border-border pt-2.5 text-xs text-muted-text">
                    No separate notes returned for this draft.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </PanelContent>
    </Panel>
  );
}
