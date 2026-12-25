import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface DecisionRegionProps {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  as?: "main" | "section";
}

export function DecisionRegion({
  title,
  description,
  actions,
  children,
  className,
  as = "main",
}: DecisionRegionProps) {
  const Component = as;

  return (
    <Component
      id={as === "main" ? "main-content" : undefined}
      tabIndex={as === "main" ? -1 : undefined}
      className={cn(
        "min-w-0 flex-1 scroll-mt-28 space-y-5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas lg:scroll-mt-20",
        className,
      )}
    >
      {title || description || actions ? (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title ? (
              <h1 className="font-heading text-xl font-semibold tracking-tight text-foreground">
                {title}
              </h1>
            ) : null}
            {description ? (
              <p className="mt-1 text-sm leading-relaxed text-secondary-text">{description}</p>
            ) : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}

      {children}
    </Component>
  );
}
