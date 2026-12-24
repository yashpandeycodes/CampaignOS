import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { cn, CONTROL_FIELD_CLASS } from "@/lib/utils";

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  size?: "sm" | "md";
  invalid?: boolean;
  tabular?: boolean;
  leadingIcon?: ReactNode;
  trailingAdornment?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    className,
    size = "md",
    invalid = false,
    tabular = false,
    leadingIcon,
    trailingAdornment,
    type = "text",
    ...props
  },
  ref,
) {
  const sizeClass = size === "sm" ? "h-8 text-xs" : "h-9 text-sm";

  if (!leadingIcon && !trailingAdornment) {
    return (
      <input
        ref={ref}
        type={type}
        aria-invalid={invalid || undefined}
        className={cn(
          CONTROL_FIELD_CLASS,
          sizeClass,
          "px-3",
          invalid && "border-destructive-accent focus-visible:ring-destructive-accent",
          tabular && "tabular-nums",
          className,
        )}
        {...props}
      />
    );
  }

  return (
    <div className="relative flex items-center">
      {leadingIcon ? (
        <span
          className="pointer-events-none absolute left-3 flex items-center text-muted-text"
          aria-hidden="true"
        >
          {leadingIcon}
        </span>
      ) : null}
      <input
        ref={ref}
        type={type}
        aria-invalid={invalid || undefined}
        className={cn(
          CONTROL_FIELD_CLASS,
          sizeClass,
          leadingIcon ? "pl-9" : "pl-3",
          trailingAdornment ? "pr-9" : "pr-3",
          invalid && "border-destructive-accent focus-visible:ring-destructive-accent",
          tabular && "tabular-nums",
          className,
        )}
        {...props}
      />
      {trailingAdornment ? (
        <span className="absolute right-3 flex items-center text-muted-text">{trailingAdornment}</span>
      ) : null}
    </div>
  );
});
