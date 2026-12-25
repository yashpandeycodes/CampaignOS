import { forwardRef, type SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import { cn, CONTROL_FIELD_CLASS } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  size?: "sm" | "md";
  invalid?: boolean;
  options?: SelectOption[];
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, size = "md", invalid = false, options, children, ...props },
  ref,
) {
  const sizeClass = size === "sm" ? "h-8 text-xs" : "h-9 text-sm";

  return (
    <div className="relative w-full min-w-0">
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          CONTROL_FIELD_CLASS,
          sizeClass,
          "min-w-0 appearance-none truncate pl-3 pr-9",
          invalid && "border-destructive-accent focus-visible:ring-destructive-accent",
          className,
        )}
        {...props}
      >
        {options
          ? options.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))
          : children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-text"
        aria-hidden="true"
      />
    </div>
  );
});
