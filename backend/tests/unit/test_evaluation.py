"""Phase 8 unit tests for backend historical campaign backtesting & evaluation service."""

from __future__ import annotations

from datetime import date, datetime, timezone

import pytest

from backend.app.schemas.ml_prediction import CreatorPrediction
from backend.app.services.evaluation import (
    BacktestCampaignRecord,
    BacktestEvaluationConfig,
    HistoricalOutcomeRecord,
    evaluate_backtest,
)


def _pred(item_id: str, cid: str, low: int, p50: int, high: int) -> CreatorPrediction:
    return CreatorPrediction(
        item_id=item_id,
        creator_id=cid,
        predicted_views_low=low,
        predicted_views_p50=p50,
        predicted_views_high=high,
        baseline_recent_avg_views=p50,
        lift_vs_baseline_pct=0.0 if p50 > 0 else None,
        confidence_level="medium",
        sample_size_posts=10,
        data_source="trained_model",
    )


def _outcome(
    item_id: str,
    cid: str,
    views: int,
    obs_day: int = 10,
    obs_month: int = 6,
    source: str = "real_dataset",
) -> HistoricalOutcomeRecord:
    return HistoricalOutcomeRecord(
        item_id=item_id,
        creator_id=cid,
        published_at=datetime(2026, 6, 2, 12, 0, tzinfo=timezone.utc),
        observed_at=datetime(2026, obs_month, obs_day, 12, 0, tzinfo=timezone.utc),
        actual_views=views,
        data_source=source,  # type: ignore[arg-type]
    )


def _cfg(split: str = "test", min_obs: int = 1) -> BacktestEvaluationConfig:
    return BacktestEvaluationConfig(
        dataset_version="1b-v1",
        split_label=split,  # type: ignore[arg-type]
        model_name="catboost_quantile_log1p",
        model_version="1.0.0",
        optimizer_config={"lambda": 0.5},
        min_observations=min_obs,
    )


def test_metrics_budget_cpv_mae_wape_coverage_baseline_and_feasibility() -> None:
    camps = [
        BacktestCampaignRecord(
            campaign_id="c1",
            as_of_date=date(2026, 6, 1),
            budget_inr=1000,
            spend_inr=800,
            constraints_satisfied=True,
            predictions=[
                _pred("i1", "cr_1", low=80, p50=100, high=120),
                _pred("i2", "cr_2", low=150, p50=200, high=250),
            ],
            baseline_actual_views=250,
        )
    ]
    outs = [
        _outcome("i1", "cr_1", views=110),  # err=10, covered
        _outcome("i2", "cr_2", views=290),  # err=90, NOT covered
    ]
    report = evaluate_backtest(camps, outs, _cfg())
    assert report.status == "ok"
    assert report.budget_utilization_pct == 80.0
    assert report.actual_cpv_inr == round(800 / 400, 4)
    assert report.mae == 50.0
    assert report.wape == round(100 / 400, 6)
    assert report.interval_coverage == 0.5
    assert report.baseline_improvement_pct == 60.0
    assert report.allocation_feasibility == 1.0
    assert report.real_source_proportion == 1.0
    assert report.simulated_source_proportion == 0.0
    assert report.contains_simulated_data is False


def test_zero_actual_views_and_zero_baseline_return_null() -> None:
    camps = [
        BacktestCampaignRecord(
            campaign_id="c1",
            as_of_date=date(2026, 6, 1),
            budget_inr=500,
            spend_inr=500,
            predictions=[_pred("i1", "cr_1", low=0, p50=10, high=20)],
            baseline_actual_views=0,
        )
    ]
    outs = [_outcome("i1", "cr_1", views=0)]
    report = evaluate_backtest(camps, outs, _cfg())
    assert report.actual_cpv_inr is None
    assert report.wape is None
    assert report.baseline_improvement_pct is None


def test_temporal_leakage_before_cutoff_rejected() -> None:
    camps = [
        BacktestCampaignRecord(
            campaign_id="c1",
            as_of_date=date(2026, 6, 1),
            budget_inr=500,
            spend_inr=500,
            predictions=[_pred("i1", "cr_1", low=80, p50=100, high=120)],
        )
    ]
    # Observed ON cutoff date (before end of day) -> leakage!
    bad_out = [_outcome("i1", "cr_1", views=100, obs_day=1, obs_month=6)]
    with pytest.raises(ValueError, match="Temporal leakage"):
        evaluate_backtest(camps, bad_out, _cfg())


def test_empty_dataset_missing_outcomes_and_simulated_labels() -> None:
    empty = evaluate_backtest([], [], _cfg())
    assert empty.status == "insufficient_data"

    camps = [
        BacktestCampaignRecord(
            campaign_id="c1",
            as_of_date=date(2026, 6, 1),
            budget_inr=500,
            spend_inr=600,  # budget violation!
            constraints_satisfied=False,
            predictions=[_pred("i1", "cr_1", low=80, p50=100, high=120)],
        )
    ]
    missing = evaluate_backtest(camps, [], _cfg())
    assert missing.status == "insufficient_data"
    assert missing.missing_actual_outcomes == 1
    assert missing.budget_violations == 1
    assert missing.constraint_violations == 1
    assert missing.allocation_feasibility == 0.0

    sim_report = evaluate_backtest(camps, [_outcome("i1", "cr_1", 100, source="simulated")], _cfg(split="train"))
    assert sim_report.contains_simulated_data is True
    assert sim_report.simulated_source_proportion == 1.0
    assert sim_report.is_in_sample_warning is True


def test_evaluation_is_reproducible() -> None:
    camps = [
        BacktestCampaignRecord(
            campaign_id="c1",
            as_of_date=date(2026, 6, 1),
            budget_inr=1000,
            spend_inr=700,
            predictions=[_pred("i1", "cr_1", low=80, p50=100, high=120)],
            baseline_actual_views=90,
        )
    ]
    outs = [_outcome("i1", "cr_1", views=105)]
    r1 = evaluate_backtest(camps, outs, _cfg())
    r2 = evaluate_backtest(camps, outs, _cfg())
    assert r1.model_dump() == r2.model_dump()
