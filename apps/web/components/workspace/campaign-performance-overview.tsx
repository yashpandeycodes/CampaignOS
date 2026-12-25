"use client";

import { AlertTriangle, Info, TrendingUp } from "lucide-react";
import {
  Alert,
  Badge,
  EmptyState,
  Panel,
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
} from "@/components/ui";
import {
  formatIsoDate,
  formatNullableCpvInr,
  formatViewsCount,
} from "@/lib/formatters";
import type { CampaignPredictionViewModel } from "@/lib/prediction-adapter";
import { isFallbackIdentifier } from "@/lib/provenance";

export interface CampaignPerformanceOverviewProps {
  predictionModel: CampaignPredictionViewModel;
}

export function CampaignPerformanceOverview({
  predictionModel,
}: CampaignPerformanceOverviewProps) {
  const {
    has_allocation,
    has_allocated_posts,
    goal_objective: goalObjective,
    objective_used: objectiveUsed,
    all_engagement_predictions_missing: allEngagementMissing,
    all_cold_start_on_simulated: allColdStartOnSimulated,
    scenario_views_estimate: scenario,
    scenario_interval_state: intervalState,
    expected_cpv_inr: expectedCpvInr,
    is_calibrated_campaign_interval: isCalibrated,
    scenario_note: scenarioNote,
    ml_model_name: modelName,
    ml_model_version: modelVersion,
    ml_is_mock: mlIsMock,
    data_contains_simulated_fields: hasSimulatedData,
    as_of_date: asOfDate,
  } = predictionModel;

  if (!has_allocation || !scenario || !has_allocated_posts) {
    return (
      <Panel padding="md" className="sm:p-6" aria-labelledby="campaign-performance-heading">
        <PanelHeader>
          <PanelTitle as="h2" id="campaign-performance-heading">
            Campaign prediction overview
          </PanelTitle>
          <PanelDescription>
            Scenario-level view projections and predicted cost efficiency from the backend plan.
          </PanelDescription>
        </PanelHeader>
        <PanelContent>
          <EmptyState
            icon={<TrendingUp className="h-5 w-5" aria-hidden="true" />}
            title={has_allocation ? "No creator posts allocated" : "Prediction overview unavailable"}
            description={
              has_allocation
                ? "Predicted views and campaign CPV are omitted because 0 creator posts (₹0 spend) were allocated under the current budget and constraints."
                : "No campaign-level scenario prediction was returned for this plan."
            }
          />
        </PanelContent>
      </Panel>
    );
  }

  return (
    <Panel padding="md" className="sm:p-6" aria-labelledby="campaign-performance-heading">
      <PanelHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PanelTitle as="h2" id="campaign-performance-heading">
            Campaign prediction overview
          </PanelTitle>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={mlIsMock ? "review" : "neutral"} size="sm">
              {mlIsMock
                ? isFallbackIdentifier(modelName)
                  ? `Mock fallback · ${modelName} ${modelVersion}`
                  : `Mock ML · ${modelName} ${modelVersion}`
                : `${modelName} ${modelVersion}`}
            </Badge>
            {hasSimulatedData ? (
              <Badge variant="review" size="sm">
                Simulated creators
              </Badge>
            ) : null}
            <Badge variant="neutral" size="sm" className="tabular-nums">
              As of {formatIsoDate(asOfDate)}
            </Badge>
          </div>
        </div>
        <PanelDescription>
          Scenario totals summed across allocated creator forecasts (views). Low sums lower
          bounds, central scenario sums creator p50 values, and high sums upper bounds.
        </PanelDescription>
      </PanelHeader>

      <PanelContent className="space-y-4">
        {allColdStartOnSimulated ? (
          <Alert
            variant="review"
            icon={<Info className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
            title="Cold-start inference on simulated creator IDs"
            description="The trained model ran live, but 0 historical creator IDs matched these simulated catalog profiles (sample size: 0 posts). Each allocated post receives a low-confidence cold-start forecast rather than creator-specific history."
          />
        ) : null}

        {allEngagementMissing &&
        (goalObjective === "engagement" ||
          goalObjective === "balanced" ||
          objectiveUsed === "maximize_engagement" ||
          objectiveUsed === "balanced") ? (
          <Alert
            variant="info"
            icon={<Info className="mt-0.5 h-4 w-4 shrink-0 text-info-text" aria-hidden="true" />}
            title="Post-level engagement predictions unavailable"
            description="Predicted engagement rates are null because the active ML model forecasts views only. Engagement-oriented objectives are constrained by missing per-post engagement estimates."
          />
        ) : null}

        {intervalState === "invalid" ? (
          <Alert
            variant="review"
            icon={<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-review-accent" aria-hidden="true" />}
            title="Inconsistent campaign scenario bounds returned"
            description="The returned scenario bounds do not satisfy low ≤ p50 ≤ high. Values are displayed verbatim without reordering."
          />
        ) : null}

        <div className="grid grid-cols-1 gap-3 min-[390px]:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
            <p className="text-xs text-muted-text">Low scenario</p>
            <p className="mt-1 tabular-nums text-base font-semibold text-foreground sm:text-lg">
              {formatViewsCount(scenario.low)}{" "}
              <span className="text-xs font-normal text-muted-text">views</span>
            </p>
            <p className="mt-0.5 text-xs text-muted-text">Sum of creator lower estimates</p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-accent-border bg-selected p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-accent-hover">Central scenario (sum of p50)</p>
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full bg-accent"
              />
            </div>
            <p className="mt-1 tabular-nums text-base font-semibold text-foreground sm:text-lg">
              {formatViewsCount(scenario.p50)}{" "}
              <span className="text-xs font-normal text-secondary-text">views</span>
            </p>
            <p className="mt-0.5 text-xs text-secondary-text">
              Mid-case expected views (sum of creator p50s); not a campaign-level median
            </p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
            <p className="text-xs text-muted-text">High scenario</p>
            <p className="mt-1 tabular-nums text-base font-semibold text-foreground sm:text-lg">
              {formatViewsCount(scenario.high)}{" "}
              <span className="text-xs font-normal text-muted-text">views</span>
            </p>
            <p className="mt-0.5 text-xs text-muted-text">Sum of creator upper estimates</p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
            <p className="text-xs text-muted-text">Campaign predicted CPV</p>
            <p className="mt-1 tabular-nums text-base font-semibold text-foreground sm:text-lg">
              {formatNullableCpvInr(expectedCpvInr)}
              {expectedCpvInr !== null ? (
                <span className="ml-1 text-xs font-normal text-muted-text">/ view</span>
              ) : null}
            </p>
            <p className="mt-0.5 text-xs text-muted-text">
              {expectedCpvInr === null
                ? "Unavailable when predicted views are zero or missing"
                : "INR per predicted view · total spend ÷ central scenario"}
            </p>
          </div>
        </div>

        <Alert
          variant={isCalibrated ? "info" : "review"}
          icon={
            <Info
              className={
                isCalibrated
                  ? "mt-0.5 h-4 w-4 shrink-0 text-info-text"
                  : "mt-0.5 h-4 w-4 shrink-0 text-review-accent"
              }
              aria-hidden="true"
            />
          }
          title={
            isCalibrated
              ? "Calibrated campaign-level interval"
              : "Uncalibrated scenario range — not a calibrated probability interval"
          }
          description={
            scenarioNote ??
            "Sum of creator-level intervals is a scenario estimate, not a statistically calibrated campaign-level prediction interval."
          }
        />
      </PanelContent>
    </Panel>
  );
}
