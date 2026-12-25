"use client";

import { useState } from "react";
import { ArrowRight, TrendingUp } from "lucide-react";
import { EvidenceDrawer } from "@/components/layout";
import {
  Badge,
  Button,
  Divider,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import { SpecialistEvidenceCard } from "@/components/workspace/specialist-evidence-groups";
import {
  SPECIALIST_AGENTS,
  type CreatorSpecialistRowViewModel,
} from "@/lib/specialist-adapter";
import type { AgentName } from "@/types/contracts";

export interface SpecialistEvidenceDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  creator: CreatorSpecialistRowViewModel | null;
  focusAgent?: AgentName;
  asOfDate: string;
  onSwitchToPrediction?: (creatorId: string) => void;
}

function DrawerBody({
  creator,
  initialTab,
  asOfDate,
}: {
  creator: CreatorSpecialistRowViewModel;
  initialTab: "all" | AgentName;
  asOfDate: string;
}) {
  const [activeTab, setActiveTab] = useState<string>(initialTab);

  return (
    <div className="space-y-5 text-sm">
      {/* Allocation status & anonymized profile note */}
      <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium text-foreground">
            {creator.allocation_status === "selected"
              ? `Selected in plan (${creator.posts_allocated} ${
                  creator.posts_allocated === 1 ? "post" : "posts"
                })`
              : creator.allocation_status === "skipped"
                ? "Skipped candidate"
                : creator.allocation_status === "no_allocation"
                  ? "No allocation data"
                  : "Not included in allocation"}
          </span>
          {creator.creator_profile ? (
            <Badge variant="neutral" size="sm">
              {creator.creator_profile.platform}
            </Badge>
          ) : null}
        </div>
        {creator.skipped_reason ? (
          <p className="mt-1.5 leading-relaxed text-secondary-text">{creator.skipped_reason}</p>
        ) : null}
      </div>

      {/* Preserved creator disagreements, if any */}
      {creator.disagreements.length > 0 ? (
        <section aria-label="Creator disagreements" className="space-y-2.5">
          <h3 className="font-heading text-sm font-semibold text-foreground">
            Recorded disagreements ({creator.disagreements.length})
          </h3>
          {creator.disagreements.map((dis) => (
            <div
              key={dis.key}
              className="space-y-2 rounded-[var(--radius-md)] border border-review-border bg-review-tint p-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-review-text">
                  {dis.involved_positions.map((p) => p.agent_name).join(" vs. ")}
                </span>
                <Badge variant={dis.impact.variant} size="sm">
                  {dis.impact.label}
                </Badge>
              </div>
              <p className="leading-relaxed text-foreground">{dis.description}</p>
              <p className="border-t border-review-border pt-2 leading-relaxed text-secondary-text">
                <strong className="font-medium text-foreground">Resolution: </strong>
                {dis.resolution}
              </p>
            </div>
          ))}
        </section>
      ) : null}

      <Divider />

      <Tabs value={activeTab} onValueChange={setActiveTab} variant="pill">
        <TabsList aria-label="Select specialist evidence view">
          <TabsTrigger value="all">All specialists</TabsTrigger>
          <TabsTrigger value="trend_scout">Trend Scout</TabsTrigger>
          <TabsTrigger value="influencer_intel">Influencer Intel</TabsTrigger>
          <TabsTrigger value="campaign_auditor">Campaign Auditor</TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="space-y-4 pt-3">
          {SPECIALIST_AGENTS.map((agent) => (
            <SpecialistEvidenceCard
              key={agent}
              agent={agent}
              recommendations={creator.recommendations_by_agent[agent]}
              asOfDate={asOfDate}
            />
          ))}
        </TabsContent>

        {SPECIALIST_AGENTS.map((agent) => (
          <TabsContent key={agent} value={agent} className="pt-3">
            <SpecialistEvidenceCard
              agent={agent}
              recommendations={creator.recommendations_by_agent[agent]}
              asOfDate={asOfDate}
            />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

export function SpecialistEvidenceDrawer({
  open,
  onOpenChange,
  creator,
  focusAgent,
  asOfDate,
  onSwitchToPrediction,
}: SpecialistEvidenceDrawerProps) {
  const isSelected = creator?.allocation_status === "selected";

  return (
    <EvidenceDrawer
      open={open && creator !== null}
      onOpenChange={onOpenChange}
      title={creator ? creator.display_alias : "Specialist evidence"}
      description={
        creator ? `${creator.creator_id} · Cutoff ${asOfDate}` : undefined
      }
      badge={
        creator?.has_disagreement ? (
          <Badge variant="review" size="sm">
            Disagreement recorded
          </Badge>
        ) : undefined
      }
      footer={
        <div className="flex w-full flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
          {creator && isSelected && onSwitchToPrediction ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              leadingIcon={<TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              trailingIcon={<ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              onClick={() => onSwitchToPrediction(creator.creator_id)}
            >
              View prediction details
            </Button>
          ) : (
            <span className="hidden sm:inline" />
          )}
          <Button
            type="button"
            variant="secondary"
            className="w-full sm:w-auto"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </div>
      }
    >
      {creator ? (
        <DrawerBody
          key={`${creator.creator_id}-${focusAgent ?? "all"}`}
          creator={creator}
          initialTab={focusAgent ?? "all"}
          asOfDate={asOfDate}
        />
      ) : null}
    </EvidenceDrawer>
  );
}
