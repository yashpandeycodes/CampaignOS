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
      className="cos-fade-up cos-delay-4 border-t border-border pt-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 id="specialist-agents-heading" className="font-heading text-sm font-semibold text-foreground">
          How CampaignOS evaluates your brief
        </h2>
        <span className="text-xs text-muted-text">
          Three specialist perspectives combined into one plan
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {SPECIALIST_AGENTS.map(({ id, name, description, Icon }) => (
          <div
            key={id}
            className="group flex items-start gap-3 rounded-[var(--radius-md)] px-1 py-1.5 transition-colors duration-[var(--duration-normal)]"
          >
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-accent transition-transform duration-[var(--duration-normal)] group-hover:scale-105">
              <Icon className="h-5 w-5 drop-shadow-[0_0_8px_rgba(229,179,114,0.35)]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-heading text-sm font-semibold text-foreground">{name}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-secondary-text">{description}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
