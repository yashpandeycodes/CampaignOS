"""Backend-side historical campaign backtesting & evaluation service (Phase 8).

Kept strictly separate from production CampaignPlanResponse schemas.
Never invents outcomes, never claims causality, and clearly labels simulated
data and in-sample splits.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.app.schemas.ml_prediction import CreatorPrediction


class HistoricalOutcomeRecord(BaseModel):
    """Observed post-campaign outcome joined strictly AFTER plan generation."""

    model_config = ConfigDict(extra="forbid")

    item_id: str = Field(min_length=1)
    creator_id: str = Field(min_length=1)
    published_at: datetime
    observed_at: datetime
    actual_views: int = Field(ge=0)
    data_source: Literal["real_dataset", "simulated"]


class BacktestCampaignRecord(BaseModel):
    """Frozen plan generated using only information available on or before as_of_date."""

    model_config = ConfigDict(extra="forbid")

    campaign_id: str = Field(min_length=1)
    as_of_date: date
    budget_inr: int = Field(gt=0)
    spend_inr: int = Field(ge=0)
    constraints_satisfied: bool = True
    predictions: list[CreatorPrediction]
    baseline_actual_views: int | None = Field(default=None, ge=0)


class BacktestEvaluationConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset_version: str = Field(min_length=1)
    split_label: Literal["test", "validation", "train", "simulated"]
    model_name: str = Field(min_length=1)
    model_version: str = Field(min_length=1)
    optimizer_config: dict[str, Any] = Field(default_factory=dict)
    min_observations: int = Field(default=1, ge=1)


class BacktestEvaluationReport(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["ok", "insufficient_data"]
    reason: str | None = None
    cutoff_dates: list[date]
    dataset_version: str
    split_label: str
    is_in_sample_warning: bool
    model_name: str
    model_version: str
    optimizer_config: dict[str, Any]
    campaigns_evaluated: int = Field(ge=0)
    creator_post_predictions: int = Field(ge=0)
    matched_observations: int = Field(ge=0)
    missing_actual_outcomes: int = Field(ge=0)
    budget_violations: int = Field(ge=0)
    constraint_violations: int = Field(ge=0)
    allocation_feasibility: float | None = None
    budget_utilization_pct: float | None = None
    actual_cpv_inr: float | None = None
    mae: float | None = None
    wape: float | None = None
    interval_coverage: float | None = None
    baseline_improvement_pct: float | None = None
    real_source_proportion: float | None = None
    simulated_source_proportion: float | None = None
    contains_simulated_data: bool
    disclaimer: str


_DISCLAIMER = (
    "Historical observational evaluation only; does not establish causal lift or real ROI. "
    "Simulated data must not be treated as real evaluation evidence."
)


def evaluate_backtest(
    campaigns: list[BacktestCampaignRecord],
    outcomes: list[HistoricalOutcomeRecord],
    config: BacktestEvaluationConfig,
) -> BacktestEvaluationReport:
    """Evaluate frozen campaign plans against post-cutoff historical outcomes."""
    cutoff_dates = sorted({c.as_of_date for c in campaigns})
    is_in_sample = config.split_label == "train"

    if not campaigns:
        return BacktestEvaluationReport(
            status="insufficient_data",
            reason="No campaign records supplied for evaluation.",
            cutoff_dates=[],
            dataset_version=config.dataset_version,
            split_label=config.split_label,
            is_in_sample_warning=is_in_sample,
            model_name=config.model_name,
            model_version=config.model_version,
            optimizer_config=config.optimizer_config,
            campaigns_evaluated=0,
            creator_post_predictions=0,
            matched_observations=0,
            missing_actual_outcomes=0,
            budget_violations=0,
            constraint_violations=0,
            contains_simulated_data=(config.split_label == "simulated"),
            disclaimer=_DISCLAIMER,
        )

    outcome_by_key: dict[tuple[str, str], HistoricalOutcomeRecord] = {}
    for rec in outcomes:
        if rec.published_at.tzinfo is None or rec.observed_at.tzinfo is None:
            raise ValueError("Outcome timestamps must be timezone-aware UTC datetimes.")
        outcome_by_key[(rec.item_id, rec.creator_id)] = rec

    total_budget = 0
    total_spend = 0
    budget_violations = 0
    constraint_violations = 0
    feasible_plans = 0
    total_predictions = 0
    missing_outcomes = 0

    abs_errors: list[float] = []
    actual_vals: list[int] = []
    covered_count = 0
    real_count = 0
    sim_count = 0

    system_views_for_baseline = 0
    baseline_views_total = 0
    has_baseline_comparison = False

    for camp in campaigns:
        cutoff_end = datetime(
            camp.as_of_date.year,
            camp.as_of_date.month,
            camp.as_of_date.day,
            23,
            59,
            59,
            tzinfo=timezone.utc,
        )
        total_budget += camp.budget_inr
        total_spend += camp.spend_inr
        b_violated = camp.spend_inr > camp.budget_inr
        if b_violated:
            budget_violations += 1
        if not camp.constraints_satisfied:
            constraint_violations += 1
        if not b_violated and camp.constraints_satisfied:
            feasible_plans += 1

        camp_actual_views = 0
        for pred in camp.predictions:
            total_predictions += 1
            key = (pred.item_id, pred.creator_id)
            out = outcome_by_key.get(key)
            if out is None:
                missing_outcomes += 1
                continue
            # Strictly reject outcomes observed on or before the planning cutoff (temporal leakage).
            obs_utc = out.observed_at.astimezone(timezone.utc)
            if obs_utc <= cutoff_end:
                raise ValueError(
                    f"Temporal leakage detected: outcome for item '{out.item_id}' "
                    f"observed at {obs_utc.isoformat()} is not after cutoff {cutoff_end.isoformat()}."
                )

            actual = out.actual_views
            actual_vals.append(actual)
            camp_actual_views += actual
            abs_errors.append(abs(actual - pred.predicted_views_p50))
            if pred.predicted_views_low <= actual <= pred.predicted_views_high:
                covered_count += 1
            if out.data_source == "real_dataset":
                real_count += 1
            else:
                sim_count += 1

        if camp.baseline_actual_views is not None:
            has_baseline_comparison = True
            system_views_for_baseline += camp_actual_views
            baseline_views_total += camp.baseline_actual_views

    matched = len(actual_vals)
    feasibility = round(feasible_plans / len(campaigns), 4)
    utilization = round((total_spend / total_budget) * 100.0, 2) if total_budget > 0 else None

    if matched < config.min_observations:
        return BacktestEvaluationReport(
            status="insufficient_data",
            reason=(
                f"Matched {matched} post-cutoff outcome(s); "
                f"minimum required is {config.min_observations}."
            ),
            cutoff_dates=cutoff_dates,
            dataset_version=config.dataset_version,
            split_label=config.split_label,
            is_in_sample_warning=is_in_sample,
            model_name=config.model_name,
            model_version=config.model_version,
            optimizer_config=config.optimizer_config,
            campaigns_evaluated=len(campaigns),
            creator_post_predictions=total_predictions,
            matched_observations=matched,
            missing_actual_outcomes=missing_outcomes,
            budget_violations=budget_violations,
            constraint_violations=constraint_violations,
            allocation_feasibility=feasibility,
            budget_utilization_pct=utilization,
            contains_simulated_data=(sim_count > 0 or config.split_label == "simulated"),
            disclaimer=_DISCLAIMER,
        )

    actual_sum = sum(actual_vals)
    actual_cpv = round(total_spend / actual_sum, 4) if actual_sum > 0 else None
    mae = round(sum(abs_errors) / matched, 2)
    wape = round(sum(abs_errors) / actual_sum, 6) if actual_sum > 0 else None
    coverage = round(covered_count / matched, 4)

    baseline_imp: float | None = None
    if has_baseline_comparison and baseline_views_total > 0:
        baseline_imp = round(
            ((system_views_for_baseline - baseline_views_total) / baseline_views_total) * 100.0,
            2,
        )

    real_prop = round(real_count / matched, 4)
    sim_prop = round(sim_count / matched, 4)

    return BacktestEvaluationReport(
        status="ok",
        reason=None,
        cutoff_dates=cutoff_dates,
        dataset_version=config.dataset_version,
        split_label=config.split_label,
        is_in_sample_warning=is_in_sample,
        model_name=config.model_name,
        model_version=config.model_version,
        optimizer_config=config.optimizer_config,
        campaigns_evaluated=len(campaigns),
        creator_post_predictions=total_predictions,
        matched_observations=matched,
        missing_actual_outcomes=missing_outcomes,
        budget_violations=budget_violations,
        constraint_violations=constraint_violations,
        allocation_feasibility=feasibility,
        budget_utilization_pct=utilization,
        actual_cpv_inr=actual_cpv,
        mae=mae,
        wape=wape,
        interval_coverage=coverage,
        baseline_improvement_pct=baseline_imp,
        real_source_proportion=real_prop,
        simulated_source_proportion=sim_prop,
        contains_simulated_data=(sim_count > 0 or config.split_label == "simulated"),
        disclaimer=_DISCLAIMER,
    )
