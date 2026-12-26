import { ArrowUpRight, Rocket, Target, Users } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";

export interface ExamplePromptItem {
  id: string;
  label: string;
  budgetHint: string;
  prompt: string;
}

export const EXAMPLE_CAMPAIGN_PROMPTS: readonly ExamplePromptItem[] = [
  {
    id: "product-launch",
    label: "Product launch",
    budgetHint: "₹10 lakh",
    prompt:
      "We're launching an affordable sunscreen for college students with a budget of ₹10 lakh. Help us maximize awareness through relevant creators.",
  },
  {
    id: "audience-growth",
    label: "Audience growth",
    budgetHint: "₹5 lakh",
    prompt:
      "We want to reach young fitness enthusiasts with an educational creator campaign and a budget of ₹5 lakh.",
  },
  {
    id: "budget-efficiency",
    label: "Budget efficiency",
    budgetHint: "₹3 lakh",
    prompt:
      "We have ₹3 lakh for a lifestyle product campaign. Help us allocate the budget efficiently while prioritizing reliable creator performance.",
  },
] as const;

const PROMPT_VISUALS: Record<
  string,
  { Icon: typeof Rocket; tintClass: string }
> = {
  "product-launch": {
    Icon: Rocket,
    tintClass: "border-accent-border bg-accent-tint text-accent",
  },
  "audience-growth": {
    Icon: Users,
    tintClass: "border-positive-border bg-positive-tint text-positive-text",
  },
  "budget-efficiency": {
    Icon: Target,
    tintClass: "border-review-border bg-review-tint text-review-text",
  },
};

export interface ExamplePromptsProps {
  selectedId?: string | null;
  disabled?: boolean;
  onSelect: (example: ExamplePromptItem) => void;
}

export function ExamplePrompts({
  selectedId = null,
  disabled = false,
  onSelect,
}: ExamplePromptsProps) {
  return (
    <section aria-labelledby="example-prompts-heading" className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="example-prompts-heading"
          className="text-xs font-semibold uppercase tracking-wider text-muted-text"
        >
          Try an example campaign brief
        </h2>
        <span className="text-xs text-muted-text">
          Click any template to populate the composer
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        {EXAMPLE_CAMPAIGN_PROMPTS.map((item) => {
          const isSelected = selectedId === item.id;
          const visual = PROMPT_VISUALS[item.id] ?? {
            Icon: Rocket,
            tintClass: "border-accent-border bg-accent-tint text-accent",
          };
          const Icon = visual.Icon;

          return (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => onSelect(item)}
              className={cn(
                "group flex cursor-pointer flex-col items-start justify-between gap-3 rounded-[var(--radius-lg)] border p-4 text-left transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)]",
                "disabled:pointer-events-none disabled:border-border-disabled disabled:bg-disabled-bg disabled:text-disabled-text",
                FOCUS_RING_CLASS,
                  isSelected
                    ? "border-accent-border bg-[linear-gradient(145deg,#192a3d,#131d29)] shadow-[0_0_18px_rgb(14_150_255/0.18),var(--shadow-neu-inset)]"
                    : "border-white/[0.07] bg-[linear-gradient(145deg,#272d36,#1a1e24)] shadow-[var(--shadow-neu-raised)] hover:-translate-y-0.5 hover:border-accent-border hover:shadow-[0_0_20px_rgb(14_150_255/0.16),var(--shadow-neu-raised)] active:translate-y-0 active:shadow-[var(--shadow-neu-inset)]",
              )}
            >
              <div className="w-full space-y-2.5">
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={cn(
                      "icon-groove flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)]",
                      visual.tintClass,
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <Badge variant={isSelected ? "accent" : "neutral"} className="tabular-nums">
                    {item.budgetHint}
                  </Badge>
                </div>

                <div>
                  <span className="font-heading text-sm font-semibold text-foreground">
                    {item.label}
                  </span>
                  <p className="mt-1 text-xs leading-relaxed text-secondary-text">
                    {item.prompt}
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 text-xs font-medium text-accent opacity-80 transition-opacity group-hover:opacity-100">
                {isSelected ? "Selected" : "Use template"}
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
