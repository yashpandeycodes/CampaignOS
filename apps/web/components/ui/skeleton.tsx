import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  shape?: "line" | "block" | "circle";
}

export function Skeleton({ className, shape = "line", ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "bg-hover motion-safe:animate-pulse",
        shape === "line" && "h-4 w-full rounded-[var(--radius-sm)]",
        shape === "block" && "h-24 w-full rounded-[var(--radius-md)]",
        shape === "circle" && "h-10 w-10 rounded-full",
        className,
      )}
      {...props}
    />
  );
}
