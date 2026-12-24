import { forwardRef, type TextareaHTMLAttributes } from "react";
import { cn, CONTROL_FIELD_CLASS } from "@/lib/utils";

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
  resize?: "none" | "vertical";
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, invalid = false, resize = "vertical", rows = 4, ...props },
  ref,
) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={invalid || undefined}
      className={cn(
        CONTROL_FIELD_CLASS,
        "min-h-24 px-3 py-2 text-sm leading-relaxed",
        resize === "none" ? "resize-none" : "resize-y",
        invalid && "border-destructive-accent focus-visible:ring-destructive-accent",
        className,
      )}
      {...props}
    />
  );
});
