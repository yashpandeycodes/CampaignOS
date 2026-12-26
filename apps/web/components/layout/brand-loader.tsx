"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const STAGES = [
  "Initializing CampaignOS workspace",
  "Warming up specialist views",
  "Preparing prediction interface",
  "Ready to plan your campaign",
] as const;

const AGENTS = ["Trend Scout", "Influencer Intel", "Campaign Auditor"] as const;

export interface BrandLoaderProps {
  className?: string;
}

export function BrandLoader({ className }: BrandLoaderProps) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setStep((prev) => (prev + 1) % STAGES.length);
    }, 680);
    return () => window.clearInterval(id);
  }, []);

  const activeAgentIndex = step % AGENTS.length;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading CampaignOS"
      className={cn(
        "cos-loader-shell relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-canvas px-6 text-foreground",
        className,
      )}
    >
      {/* Theme-aware ambient glow */}
      <div
        aria-hidden="true"
        className="cos-ambient-glow pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[760px] -translate-y-1/2"
      />

      <div className="relative z-10 flex flex-col items-center">
        {/* Unique CampaignOS Emblem: 3-Segment Allocation Ring + Orbit + 3 Signal Bars */}
        <div className="relative flex h-28 w-28 items-center justify-center">
          <div
            aria-hidden="true"
            className="cos-loader-halo absolute inset-0 rounded-full border border-accent-border/45"
          />

          <svg
            aria-hidden="true"
            viewBox="0 0 120 120"
            className="h-28 w-28 text-accent"
            fill="none"
          >
            {/* Outer 3-segment budget allocation ring */}
            <g className="cos-loader-spin origin-center">
              <circle
                cx="60"
                cy="60"
                r="48"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray="82 18 54 18 110 20"
                opacity="0.92"
              />
            </g>

            {/* Counter-rotating prediction orbit arc */}
            <g className="cos-loader-spin-reverse origin-center">
              <circle
                cx="60"
                cy="60"
                r="38"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeDasharray="10 10"
                opacity="0.48"
              />
              <circle cx="60" cy="22" r="3.5" fill="currentColor" />
            </g>

            {/* Center tile */}
            <rect
              x="36"
              y="36"
              width="48"
              height="48"
              rx="14"
              fill="var(--bg-surface)"
              stroke="var(--accent-primary-border)"
              strokeWidth="1.4"
            />

            {/* 3 Animated Specialist Signal Bars */}
            <rect
              x="46"
              y="56"
              width="6"
              height="18"
              rx="3"
              fill="currentColor"
              className="cos-loader-bar cos-loader-bar-1"
            />
            <rect
              x="57"
              y="46"
              width="6"
              height="28"
              rx="3"
              fill="currentColor"
              className="cos-loader-bar cos-loader-bar-2"
            />
            <rect
              x="68"
              y="52"
              width="6"
              height="22"
              rx="3"
              fill="currentColor"
              className="cos-loader-bar cos-loader-bar-3"
            />
          </svg>
        </div>

        {/* Wordmark */}
        <h1 className="font-heading mt-6 text-2xl font-bold tracking-tight text-foreground">
          Campaign<span className="cos-gold-heading">OS</span>
        </h1>

        {/* Live cycling status line */}
        <p
          key={step}
          className="cos-fade-up mt-2 min-h-[20px] text-sm font-medium text-secondary-text"
        >
          {STAGES[step]}
        </p>

        {/* Continuous sweeping shimmer bar */}
        <div className="relative mt-5 h-1.5 w-56 overflow-hidden rounded-full border border-border bg-subtle">
          <div className="cos-loader-sweep absolute inset-y-0 w-1/2 rounded-full" />
        </div>

        {/* 3 Specialist chips lighting up sequentially */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {AGENTS.map((agent, index) => {
            const isActive = index === activeAgentIndex;
            return (
              <span
                key={agent}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs transition-all duration-300",
                  isActive
                    ? "border-accent-border bg-accent-tint font-semibold text-foreground shadow-[0_0_16px_-6px_var(--accent-primary)]"
                    : "border-border bg-surface/75 font-medium text-muted-text",
                )}
              >
                {agent}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
