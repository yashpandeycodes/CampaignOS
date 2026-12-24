import { BarChart3, ShieldCheck, TrendingUp } from "lucide-react";

const SPECIALIST_AGENTS = [
  {
    id: "trend-scout",
    name: "Trend Scout",
    description: "Identifies relevant topic momentum.",
    Icon: TrendingUp,
  },
  {
    id: "influencer-intel",
    name: "Influencer Intel",
    description: "Estimates creator performance using the trained prediction model.",
    Icon: BarChart3,
  },
  {
    id: "campaign-auditor",
    name: "Campaign Auditor",
    description: "Evaluates content suitability and unusual patterns.",
    Icon: ShieldCheck,
  },
] as const;

export function SpecialistAgents() {
  return (
    <section
      aria-labelledby="specialist-agents-heading"
      className="border-t border-border pt-6"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="specialist-agents-heading" className="text-xs font-medium text-muted-text">
          How CampaignOS evaluates your brief
        </h2>
        <span className="text-xs text-muted-text">
          Three specialist perspectives combined into one plan
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {SPECIALIST_AGENTS.map(({ id, name, description, Icon }) => (
          <div
            key={id}
            className="flex items-start gap-3 rounded-[var(--radius-md)] border border-border bg-subtle px-3.5 py-3"
          >
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-border bg-surface text-accent">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-heading text-xs font-semibold text-foreground">{name}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-secondary-text">{description}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
