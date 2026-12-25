"use client";

import { useState } from "react";
import { ChevronDown, Info } from "lucide-react";
import { Alert, Badge } from "@/components/ui";
import { formatConfidenceLevel, formatIsoDate } from "@/lib/formatters";
import {
  formatEvidenceItem,
  formatVerdictMeta,
  SPECIALIST_AGENT_META,
  type FormattedEvidenceItem,
} from "@/lib/specialist-adapter";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";
import type { AgentName, AgentRecommendation } from "@/types/contracts";

function EvidenceItemCard({ item }: { item: FormattedEvidenceItem }) {
  return (
    <div className="rounded-[var(--radius-sm)] border border-border bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-text">{item.label}</p>
          <p
            className={cn(
              "mt-0.5 tabular-nums text-sm font-semibold",
              item.is_missing_or_insufficient ? "text-review-text" : "text-foreground",
            )}
          >
            {item.formatted_value}
          </p>
          {item.unit_label ? (
            <p className="mt-0.5 text-[11px] text-muted-text">{item.unit_label}</p>
          ) : null}
        </div>
        <Badge
          variant={
            item.source === "simulated" || item.source === "mock_stub" ? "review" : "neutral"
          }
          size="sm"
        >
          {item.source_label}
        </Badge>
      </div>
      {item.note ? (
        <p className="mt-2 border-t border-border pt-2 text-xs leading-relaxed text-secondary-text">
          {item.note}
        </p>
      ) : null}
    </div>
  );
}

export interface SpecialistEvidenceCardProps {
  agent: AgentName;
  recommendations: readonly AgentRecommendation[];
  asOfDate: string;
}

export function SpecialistEvidenceCard({
  agent,
  recommendations,
  asOfDate,
}: SpecialistEvidenceCardProps) {
  const [techOpen, setTechOpen] = useState(false);
  const meta = SPECIALIST_AGENT_META[agent];

  if (recommendations.length === 0) {
    return (
      <section
        aria-label={`${meta.name} evidence`}
        className="rounded-[var(--radius-md)] border border-border bg-subtle p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-heading text-sm font-semibold text-foreground">{meta.name}</h3>
          <Badge variant="neutral" size="sm">
            Unavailable
          </Badge>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-text">
          No recommendation or supporting evidence was returned by {meta.name} for this creator.
          Missing evidence is not treated as approval.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {recommendations.map((rec, recIdx) => {
        const verdictMeta = formatVerdictMeta(rec.verdict);
        const formattedItems = rec.evidence.map((item, idx) => formatEvidenceItem(item, idx));
        const hasSimulatedEvidence = rec.evidence.some((ev) => ev.source === "simulated");
        const hasInsufficientTrend =
          agent === "trend_scout" &&
          rec.evidence.some(
            (ev) => ev.metric_name.startsWith("topic_trend_") && ev.value === "insufficient_data",
          );

        return (
          <section
            key={`${agent}-${recIdx}`}
            aria-label={`${meta.name} evidence`}
            className="space-y-3 rounded-[var(--radius-md)] border border-border bg-subtle p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-heading text-sm font-semibold text-foreground">
                    {meta.name}
                    {recommendations.length > 1 ? ` (Note ${recIdx + 1})` : ""}
                  </h3>
                  <Badge variant={verdictMeta.variant} size="sm" title={`Raw verdict: ${rec.verdict}`}>
                    {verdictMeta.label}
                  </Badge>
                  <Badge
                    variant={rec.confidence_level === "low" ? "review" : "neutral"}
                    size="sm"
                  >
                    Confidence: {formatConfidenceLevel(rec.confidence_level)}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-text">{meta.role}</p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant={rec.is_mock ? "review" : "neutral"} size="sm">
                  {rec.is_mock ? "Mock agent stub" : "Deterministic rules"}
                </Badge>
                {hasSimulatedEvidence ? (
                  <Badge variant="review" size="sm">
                    Simulated inputs
                  </Badge>
                ) : null}
              </div>
            </div>

            <p className="text-xs leading-relaxed text-foreground">{rec.summary}</p>

            {agent === "trend_scout" && hasInsufficientTrend ? (
              <Alert
                variant="review"
                icon={<Info className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
                title="Insufficient topic time-series observations"
                description={`At cutoff ${formatIsoDate(asOfDate)}, chronological topic observations were absent or below the minimum window required to determine trend direction. No trend chart is fabricated from missing data.`}
              />
            ) : null}

            {agent === "campaign_auditor" ? (
              <p className="rounded-[var(--radius-sm)] border border-border bg-surface px-3 py-2 text-[11px] leading-relaxed text-secondary-text">
                Neutral audit checks flag items to verify manually — statistical signals are never
                presented as accusations of misconduct.
              </p>
            ) : null}

            {formattedItems.length === 0 ? (
              <p className="text-xs text-muted-text">No structured evidence items attached.</p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {formattedItems.map((item) => (
                  <EvidenceItemCard key={item.key} item={item} />
                ))}
              </div>
            )}

            <div className="border-t border-border pt-2.5">
              <button
                type="button"
                aria-expanded={techOpen}
                onClick={() => setTechOpen((prev) => !prev)}
                className={cn(
                  "-ml-2 flex min-h-7 cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1 text-xs font-medium text-muted-text hover:text-foreground",
                  FOCUS_RING_CLASS,
                )}
              >
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-[var(--duration-fast)]",
                    techOpen && "rotate-180",
                  )}
                  aria-hidden="true"
                />
                <span>Technical details & provenance</span>
              </button>

              {techOpen ? (
                <div className="mt-2 space-y-2 rounded-[var(--radius-sm)] border border-border bg-surface p-3 text-xs">
                  <dl className="grid grid-cols-2 gap-2">
                    <div>
                      <dt className="text-muted-text">Raw verdict</dt>
                      <dd className="font-mono text-foreground">{rec.verdict}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-text">Agent score (0–1)</dt>
                      <dd className="tabular-nums font-mono text-foreground">
                        {rec.score !== null && rec.score !== undefined
                          ? rec.score.toFixed(2)
                          : "Unavailable"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-text">Agent is_mock</dt>
                      <dd className="font-mono text-foreground">{String(rec.is_mock)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-text">Cutoff date</dt>
                      <dd className="tabular-nums font-mono text-foreground">{asOfDate}</dd>
                    </div>
                  </dl>
                  <div className="border-t border-border pt-2">
                    <p className="mb-1 text-[11px] font-medium text-muted-text">
                      Raw evidence keys ({rec.evidence.length})
                    </p>
                    <ul className="space-y-1 font-mono text-[11px] text-secondary-text">
                      {rec.evidence.map((raw, i) => (
                        <li key={`${raw.metric_name}-${i}`} className="break-all">
                          {raw.metric_name} = {String(raw.value)}
                          {raw.unit ? ` (${raw.unit})` : ""} [{raw.source}]
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}
