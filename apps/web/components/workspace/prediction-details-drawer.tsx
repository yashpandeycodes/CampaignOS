"use client";

import { AlertTriangle, Info } from "lucide-react";
import { Alert, Badge, Button, Divider, Drawer } from "@/components/ui";
import {
  formatConfidenceLevel,
  formatInr,
  formatIsoDate,
  formatNullableCount,
  formatNullableCpvInr,
  formatNullableRate,
  formatViewsCount,
} from "@/lib/formatters";
import type {
  CampaignPredictionViewModel,
  CreatorPredictionViewModel,
} from "@/lib/prediction-adapter";
import { isFallbackIdentifier } from "@/lib/provenance";

export interface PredictionDetailsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  predictionModel: CampaignPredictionViewModel;
  creator: CreatorPredictionViewModel | null;
}

export function PredictionDetailsDrawer({
  open,
  onOpenChange,
  predictionModel,
  creator,
}: PredictionDetailsDrawerProps) {
  return (
    <Drawer
      open={open && creator !== null}
      onOpenChange={onOpenChange}
      side="right"
      size="lg"
      title={creator ? creator.display_alias : "Prediction details"}
      description={
        creator
          ? `${creator.creator_id} · ${creator.allocation_scope_label}`
          : undefined
      }
      headerBadge={
        creator ? (
          <Badge variant={predictionModel.ml_is_mock ? "review" : "neutral"} size="sm">
            {predictionModel.ml_is_mock
              ? isFallbackIdentifier(predictionModel.ml_model_name)
                ? "Mock ML fallback"
                : "Mock ML prediction"
              : "Model prediction"}
          </Badge>
        ) : undefined
      }
      footer={
        <div className="flex justify-end">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      }
    >
      {creator ? (
        <div className="space-y-5 text-sm">
          {creator.interval_state === "invalid" ? (
            <Alert
              variant="review"
              icon={<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
              title="Invalid interval ordering returned"
              description="The predicted low, likely, and high values appear out of order and are shown as returned."
            />
          ) : null}

          <section aria-label="Allocated forecast summary" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-heading text-sm font-semibold text-foreground">
                Allocated forecast ({creator.allocation_scope_label})
              </h3>
              <Badge
                variant={creator.confidence_level === "low" ? "review" : "neutral"}
                size="sm"
              >
                Confidence: {formatConfidenceLevel(creator.confidence_level)}
              </Badge>
            </div>

            <div className="grid grid-cols-1 gap-2.5 min-[400px]:grid-cols-3">
              <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3">
                <p className="text-xs text-muted-text">Low ({creator.posts_allocated}p)</p>
                <p className="mt-1 tabular-nums text-base font-semibold text-foreground">
                  {formatViewsCount(creator.expected_views.low)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-text">views</p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-accent-border bg-selected p-3">
                <p className="text-xs font-medium text-accent-hover">
                  Median p50 ({creator.posts_allocated}p)
                </p>
                <p className="mt-1 tabular-nums text-base font-semibold text-foreground">
                  {formatViewsCount(creator.expected_views.p50)}
                </p>
                <p className="mt-0.5 text-[11px] text-secondary-text">views</p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3">
                <p className="text-xs text-muted-text">High ({creator.posts_allocated}p)</p>
                <p className="mt-1 tabular-nums text-base font-semibold text-foreground">
                  {formatViewsCount(creator.expected_views.high)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-text">views</p>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-secondary-text">
              {creator.posts_allocated > 1
                ? `This range covers ${creator.posts_allocated} allocated posts together (${formatInr(creator.total_cost_inr)} total spend). Per-post predictions, baseline lift percentages, and uncertainty reasons are not included separately in the current campaign plan response.`
                : `This range covers 1 allocated post (${formatInr(creator.total_cost_inr)} total spend). Per-post baseline lift percentages and uncertainty reasons are not included separately in the current campaign plan response.`}
            </p>
          </section>

          <Divider />

          <section aria-label="Historical baseline and efficiency" className="space-y-2.5">
            <h3 className="font-heading text-sm font-semibold text-foreground">
              1-post historical baseline & 1st-post efficiency
            </h3>
            <dl className="space-y-2 text-xs">
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                <dt className="text-muted-text">
                  Historical avg baseline (1 post
                  {!creator.has_no_historical_posts &&
                  creator.recent_k_used &&
                  (predictionModel.ml_is_mock || creator.creator_profile?.data_source !== "simulated")
                    ? `, last ${creator.recent_k_used} posts`
                    : ""}
                  )
                </dt>
                <dd className="tabular-nums font-medium text-foreground sm:text-right">
                  {creator.has_no_historical_posts
                    ? "No historical posts"
                    : creator.baseline_recent_avg_views !== null
                      ? `${formatViewsCount(creator.baseline_recent_avg_views)} views`
                      : "Unavailable"}
                </dd>
              </div>

              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                <dt className="text-muted-text">Historical median baseline (1 post)</dt>
                <dd className="tabular-nums font-medium text-foreground sm:text-right">
                  {creator.has_no_historical_posts
                    ? "No historical posts"
                    : creator.baseline_median_views !== null
                      ? `${formatViewsCount(creator.baseline_median_views)} views`
                      : "Unavailable"}
                </dd>
              </div>

              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                <dt className="text-muted-text">1st-post predicted CPV (INR per predicted view)</dt>
                <dd className="tabular-nums font-medium text-foreground sm:text-right">
                  {creator.predicted_cpv_inr !== null
                    ? `${formatNullableCpvInr(creator.predicted_cpv_inr)} / view`
                    : "Unavailable"}
                </dd>
              </div>

              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                <dt className="text-muted-text">Expected engagement rate (allocated scope)</dt>
                <dd className="tabular-nums font-medium text-foreground sm:text-right">
                  {creator.expected_engagement_rate === null
                    ? "Unavailable"
                    : formatNullableRate(creator.expected_engagement_rate)}
                </dd>
              </div>

              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                <dt className="text-muted-text">
                  {predictionModel.ml_is_mock
                    ? "Historical sample size"
                    : "ML inference sample size"}
                </dt>
                <dd className="tabular-nums font-medium text-foreground sm:text-right">
                  {creator.sample_size_posts !== null
                    ? `${formatNullableCount(creator.sample_size_posts)} ${
                        creator.sample_size_posts === 1 ? "post" : "posts"
                      }`
                    : "Unavailable"}
                </dd>
              </div>

              {creator.performance_consistency ? (
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                  <dt className="text-muted-text">Historical consistency</dt>
                  <dd className="font-medium text-foreground sm:text-right">
                    {creator.performance_consistency.replace(/_/g, " ")}
                  </dd>
                </div>
              ) : null}

              {creator.topic_overlap !== null ? (
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                  <dt className="text-muted-text">Topic overlap</dt>
                  <dd className="tabular-nums font-medium text-foreground sm:text-right">
                    {formatNullableRate(creator.topic_overlap)}
                  </dd>
                </div>
              ) : null}
            </dl>

            {creator.has_no_historical_posts ? (
              <Alert
                variant="review"
                icon={<Info className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
                title={
                  predictionModel.ml_is_mock
                    ? "No historical posts available"
                    : "Cold-start inference (0 historical posts in ML dataset)"
                }
                description={
                  !predictionModel.ml_is_mock && creator.creator_profile?.data_source === "simulated"
                    ? `No cutoff-safe posts matched ${creator.creator_id} in the trained model history (sample size: 0 posts), so the model returned a low-confidence cold-start forecast. Simulated catalog stats (avg ${
                        creator.catalog_recent_avg_views !== null
                          ? `${formatViewsCount(creator.catalog_recent_avg_views)} views`
                          : "Unavailable"
                      }, ${
                        creator.catalog_sample_size_posts !== null
                          ? `${formatNullableCount(creator.catalog_sample_size_posts)} catalog posts`
                          : "sample unavailable"
                      }) are synthetic profile fields, not ML inference history.`
                    : `No historical posts were available for this creator prior to cutoff (sample size: 0 posts). Raw backend placeholder baseline values (avg ${
                        creator.baseline_recent_avg_views !== null
                          ? `${formatViewsCount(creator.baseline_recent_avg_views)} views`
                          : "Unavailable"
                      }, median ${
                        creator.baseline_median_views !== null
                          ? `${formatViewsCount(creator.baseline_median_views)} views`
                          : "Unavailable"
                      }) are preserved in provenance details rather than treated as measured zero performance.`
                }
              />
            ) : creator.baseline_is_zero ? (
              <Alert
                variant="review"
                icon={<Info className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
                title="Zero historical recent-average baseline"
                description="Because this creator's recent historical average is 0 views across recorded posts, percentage lift relative to baseline is undefined."
              />
            ) : null}
          </section>

          {creator.agent_summary ? (
            <>
              <Divider />
              <section aria-label="Influencer Intel assessment" className="space-y-1.5">
                <h3 className="font-heading text-sm font-semibold text-foreground">
                  Influencer Intel assessment
                </h3>
                <p className="text-xs leading-relaxed text-secondary-text">
                  {creator.agent_summary}
                </p>
              </section>
            </>
          ) : null}

          <Divider />

          <section aria-label="Model and data provenance" className="space-y-2 text-xs">
            <h3 className="font-heading text-sm font-semibold text-foreground">
              Provenance & technical details
            </h3>
            <dl className="space-y-2">
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                <dt className="text-muted-text">Creator ID</dt>
                <dd className="break-all font-mono text-foreground sm:text-right">{creator.creator_id}</dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                <dt className="text-muted-text">Raw historical avg / median (backend)</dt>
                <dd className="tabular-nums font-mono text-foreground sm:text-right">
                  {creator.baseline_recent_avg_views !== null
                    ? `${formatViewsCount(creator.baseline_recent_avg_views)} views`
                    : "Unavailable"}{" "}
                  /{" "}
                  {creator.baseline_median_views !== null
                    ? `${formatViewsCount(creator.baseline_median_views)} views`
                    : "Unavailable"}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                <dt className="text-muted-text">ML engine</dt>
                <dd className="break-words font-mono text-foreground sm:text-right">
                  {predictionModel.ml_model_name} {predictionModel.ml_model_version}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                <dt className="text-muted-text">Prediction source</dt>
                <dd className="font-medium text-foreground sm:text-right">
                  {predictionModel.ml_is_mock
                    ? isFallbackIdentifier(predictionModel.ml_model_name)
                      ? "Demo fallback estimate"
                      : "Demo placeholder estimate"
                    : "Trained model"}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                <dt className="text-muted-text">Data cutoff</dt>
                <dd className="tabular-nums font-medium text-foreground sm:text-right">
                  {formatIsoDate(predictionModel.as_of_date)}
                </dd>
              </div>
              {creator.creator_profile ? (
                <>
                  <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                    <dt className="text-muted-text">Creator profile source</dt>
                    <dd className="font-medium text-foreground sm:text-right">
                      {creator.creator_profile.data_source === "simulated"
                        ? "Simulated profile"
                        : creator.creator_profile.data_source}
                    </dd>
                  </div>
                  {creator.creator_profile.data_source === "simulated" &&
                  creator.catalog_sample_size_posts !== null ? (
                    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                      <dt className="text-muted-text">
                        Simulated catalog summary (not ML history)
                      </dt>
                      <dd className="tabular-nums font-mono text-foreground sm:text-right">
                        {formatNullableCount(creator.catalog_sample_size_posts)} catalog posts
                        {creator.catalog_recent_avg_views !== null
                          ? ` · ${formatViewsCount(creator.catalog_recent_avg_views)} avg`
                          : ""}
                      </dd>
                    </div>
                  ) : null}
                </>
              ) : null}
            </dl>
          </section>
        </div>
      ) : null}
    </Drawer>
  );
}
