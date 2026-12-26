import { BarChart3, ShieldCheck, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

const SPECIALIST_AGENTS = [
  {
    id: "trend-scout",
    name: "Trend Scout",
    description: "Identifies relevant topic momentum.",
    Icon: TrendingUp,
    tintClass: "border-info-border bg-info-tint text-info-text",
  },
  {
    id: "influencer-intel",
    name: "Influencer Intel",
    description: "Estimates creator performance using the trained prediction model.",
    Icon: BarChart3,
    tintClass: "border-positive-border bg-positive-tint text-positive-text",
  },
  {
    id: "campaign-auditor",
    name: "Campaign Auditor",
    description: "Evaluates content suitability and unusual patterns.",
    Icon: ShieldCheck,
    tintClass: "border-review-border bg-review-tint text-review-text",
  },
] as const;

export function SpecialistAgents() {
  return (
    <section
      aria-labelledby="specialist-agents-heading"
      className="rounded-[var(--radius-lg)] border border-white/[0.07] bg-[linear-gradient(145deg,#252b33,#181c21)] p-4 shadow-[var(--shadow-neu-raised)] sm:p-5"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <h2
          id="specialist-agents-heading"
          className="text-xs font-semibold uppercase tracking-wider text-muted-text"
        >
          How CampaignOS evaluates your brief
        </h2>
        <span className="text-xs text-muted-text">
          Three specialist perspectives combined into one plan
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {SPECIALIST_AGENTS.map(({ id, name, description, Icon, tintClass }) => (
          <div
            key={id}
            className="flex items-start gap-3 rounded-[var(--radius-md)] border border-border/70 bg-subtle/80 px-3.5 py-3 transition-colors hover:bg-hover/70"
          >
            <span
              className={cn(
                "icon-groove mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)]",
                tintClass,
              )}
            >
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
