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
    <section aria-labelledby="example-prompts-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="example-prompts-heading" className="text-xs font-medium text-muted-text">
          Try an example campaign brief
        </h2>
        <span className="text-xs text-muted-text">
          Populates composer for editing (omit budget to preview clarification)
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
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
                "flex cursor-pointer flex-col items-start gap-2 rounded-[var(--radius-lg)] border p-4 text-left transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                "disabled:pointer-events-none disabled:border-border-disabled disabled:bg-disabled-bg disabled:text-disabled-text",
                FOCUS_RING_CLASS,
                isSelected
                  ? "border-accent-border bg-selected"
                  : "border-border bg-surface shadow-[var(--shadow-card)] hover:bg-hover",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="font-heading text-sm font-semibold text-foreground">
                  {item.label}
                </span>
                <Badge variant={isSelected ? "accent" : "neutral"} className="tabular-nums">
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
