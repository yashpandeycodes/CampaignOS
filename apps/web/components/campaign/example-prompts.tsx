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
    <section aria-labelledby="example-prompts-heading" className="cos-fade-up cos-delay-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="example-prompts-heading" className="font-heading text-sm font-semibold text-foreground">
          Try an example campaign brief
        </h2>
        <span className="text-xs text-muted-text">
          Click an example to try it — or remove the budget to see follow-up questions
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        {EXAMPLE_CAMPAIGN_PROMPTS.map((item) => {
          const isSelected = selectedId === item.id;

          return (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => onSelect(item)}
              className={cn(
                "cos-example-card group flex cursor-pointer flex-col items-start gap-2 rounded-[var(--radius-lg)] border p-4 text-left transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)]",
                "disabled:pointer-events-none disabled:border-border-disabled disabled:bg-disabled-bg disabled:text-disabled-text",
                FOCUS_RING_CLASS,
                isSelected
                  ? "border-accent-border bg-selected shadow-[0_0_24px_-10px_rgba(229,179,114,0.4)]"
                  : "border-border bg-[#14100d]/85 hover:-translate-y-0.5 hover:border-accent-border hover:bg-[#1c1611]",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="font-heading text-sm font-semibold text-foreground">
                  {item.label}
                </span>
                <Badge
                  variant={isSelected ? "accent" : "neutral"}
                  className="border-transparent bg-transparent px-0 text-xs font-semibold text-accent tabular-nums"
                >
                  {item.budgetHint}
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-secondary-text">{item.prompt}</p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
