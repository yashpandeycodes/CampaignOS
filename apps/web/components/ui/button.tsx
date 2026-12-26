import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";

export const buttonVariants = cva(
  [
    "inline-flex max-w-full items-center justify-center gap-2 whitespace-normal text-center sm:whitespace-nowrap rounded-[var(--radius-md)] font-medium",
    "transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
    "disabled:pointer-events-none disabled:bg-none disabled:bg-[#1d2229] disabled:border-white/[0.06] disabled:text-[#6d7b8f] disabled:shadow-[var(--shadow-neu-inset)]",
    "cursor-pointer select-none",
    FOCUS_RING_CLASS,
  ].join(" "),
  {
    variants: {
      variant: {
        primary:
          "border border-[#4db8ff]/40 bg-[linear-gradient(180deg,#24a8ff_0%,#0074e4_100%)] text-accent-foreground shadow-[var(--shadow-skeuo-btn)] hover:brightness-110 active:translate-y-[1px] active:shadow-[var(--shadow-skeuo-btn-pressed)]",
        secondary:
          "border border-white/[0.08] bg-[linear-gradient(145deg,#2a313b,#1c2128)] text-foreground shadow-[var(--shadow-neu-raised-sm)] hover:brightness-110 active:translate-y-[1px] active:shadow-[var(--shadow-neu-inset)]",
        outline:
          "border border-white/[0.12] bg-[linear-gradient(180deg,#272d36_0%,#1b1f26_100%)] text-foreground shadow-[var(--shadow-neu-raised-sm)] hover:border-accent-border hover:brightness-110 active:translate-y-[1px] active:shadow-[var(--shadow-neu-inset)]",
        ghost:
          "bg-transparent text-secondary-text hover:bg-hover hover:text-foreground active:shadow-[var(--shadow-neu-inset)]",
        destructive:
          "border border-red-400/40 bg-[linear-gradient(180deg,#ef4444_0%,#b91c1c_100%)] text-destructive-foreground shadow-[0_0_16px_rgb(239_68_68/0.35),0_4px_10px_rgb(0_0_0/0.45),inset_0_1px_0_rgb(255_255_255/0.35)] hover:brightness-110 active:translate-y-[1px]",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-4 text-sm",
        lg: "h-10 px-5 text-sm",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    className,
    variant,
    size,
    type = "button",
    loading = false,
    disabled,
    leadingIcon,
    trailingIcon,
    children,
    ...props
  },
  ref,
) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
      ) : (
        leadingIcon
      )}
      <span>{children}</span>
      {!loading ? trailingIcon : null}
    </button>
  );
});
