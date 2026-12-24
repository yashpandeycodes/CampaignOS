"""Comprehensive Phase 2 unit tests for OrToolsBudgetOptimizer.

Tests 1-21 cover mathematical invariants, constraints, edge cases, objective modes,
risk-aversion monotonicity, and Pydantic schema compliance.

Solver-execution tests run whenever ortools.sat.python.cp_model can be loaded.
If the OS blocks or lacks OR-Tools native libraries (e.g., Windows Application Control
WinError 4551), those tests are explicitly skipped rather than mocked.
"""

from __future__ import annotations

from datetime import date

import pytest

from backend.app.schemas.allocation import AllocationResult
from backend.app.schemas.campaign import PlanConstraints
from backend.app.schemas.creator import CreatorProfile, HistorySummary
from backend.app.schemas.errors import DomainError
from backend.app.schemas.ml_prediction import CreatorPrediction
from backend.app.services.optimizer import (
    OptimizerConfig,
    OrToolsBudgetOptimizer,
    _compute_scaled_post_scores,
    compute_risk_adjusted_views,
    is_ortools_available,
    meets_confidence,
    normalize_objective_mode,
)

ORTOOLS_OK = is_ortools_available()
requires_ortools = pytest.mark.skipif(
    not ORTOOLS_OK,
    reason="OR-Tools CP-SAT native library unavailable or blocked by OS policy on this host.",
)


def _creator(
    cid: str,
    price: int,
    alias: str | None = None,
    eng: float = 0.05,
) -> CreatorProfile:
    return CreatorProfile(
        creator_id=cid,
        display_alias=alias or f"Creator {cid}",
        platform="youtube",
        primary_topics=["skincare"],
        follower_count=10_000,
        follower_count_is_post_hoc=True,
        price_per_post_inr=price,
        price_is_simulated=True,
        data_source="simulated",
        history_summary=HistorySummary(
            post_count=10,
            date_start=date(2026, 1, 1),
            date_end=date(2026, 5, 1),
            median_views=10_000,
            avg_views_recent_k=10_000,
            recent_k_used=5,
            median_engagement_rate=eng,
        ),
    )


def _pred(
    cid: str,
    post_idx: int,
    low: int,
    p50: int,
    high: int,
    eng: float | None = 0.05,
    conf: str = "medium",
) -> CreatorPrediction:
    return CreatorPrediction(
        item_id=f"{cid}_post_{post_idx}",
        creator_id=cid,
        predicted_views_low=low,
        predicted_views_p50=p50,
        predicted_views_high=high,
        predicted_engagement_rate=eng,
        baseline_recent_avg_views=p50,
        lift_vs_baseline_pct=0.0 if p50 > 0 else None,
        confidence_level=conf,  # type: ignore[arg-type]
        sample_size_posts=10,
        data_source="mock_stub",
    )


def _assert_invariants(res: AllocationResult, budget: int, constraints: PlanConstraints) -> None:
    # Schema validation round-trip
    AllocationResult.model_validate(res.model_dump())
    assert res.budget_inr == budget
    assert res.total_spend_inr <= budget
    assert res.total_spend_inr == sum(item.total_cost_inr for item in res.allocations)
    assert res.unallocated_budget_inr == budget - res.total_spend_inr
    assert res.unallocated_budget_inr >= 0
    assert res.scenario_views_estimate.is_calibrated_campaign_interval is False

    excluded = set(constraints.excluded_creator_ids)
    selected_ids = {item.creator_id for item in res.allocations}
    assert selected_ids.isdisjoint(excluded)

    if constraints.max_creators is not None:
        assert len(res.allocations) <= constraints.max_creators

    max_posts = constraints.max_posts_per_creator or 2
    for item in res.allocations:
        assert item.total_cost_inr == item.posts_allocated * item.unit_price_inr
        assert 1 <= item.posts_allocated <= max_posts
        if constraints.max_share_per_creator is not None:
            assert item.total_cost_inr <= int(budget * constraints.max_share_per_creator) + 1


# --- Pure math / validation tests (run on every host) ---

def test_risk_adjusted_views_formula() -> None:
    p = _pred("c1", 1, low=60, p50=100, high=140)
    assert compute_risk_adjusted_views(p, 0.0) == 100.0
    assert compute_risk_adjusted_views(p, 0.5) == 80.0
    assert compute_risk_adjusted_views(p, 1.0) == 60.0
    assert compute_risk_adjusted_views(p, 5.0) == 0.0


def test_confidence_ordering_deterministic() -> None:
    assert meets_confidence("high", "low") is True
    assert meets_confidence("medium", "medium") is True
    assert meets_confidence("low", "medium") is False
    assert meets_confidence("low", None) is True


def test_objective_normalization_modes() -> None:
    assert normalize_objective_mode("views") == "maximize_risk_adjusted_views"
    assert normalize_objective_mode("engagement") == "maximize_engagement"
    assert normalize_objective_mode("balanced") == "balanced"
    with pytest.raises(DomainError) as exc:
        normalize_objective_mode("invalid_mode")
    assert exc.value.code == "VALIDATION_ERROR"


def test_balanced_objective_normalizes_without_raw_addition() -> None:
    cfg = OptimizerConfig(balanced_views_weight=0.5, balanced_engagement_weight=0.5)
    posts = [
        ("c_views", 1, _pred("c_views", 1, 100_000, 100_000, 100_000, eng=0.01)),
        ("c_eng", 1, _pred("c_eng", 1, 10_000, 10_000, 10_000, eng=0.10)),
    ]
    scores = _compute_scaled_post_scores(posts, "balanced", 0.0, cfg)
    # Equal weights: c_views = 0.5*(1.0 + 0.1) = 0.55 -> 5500; c_eng = 0.5*(0.1 + 1.0) = 0.55 -> 5500
    assert scores[("c_views", 1)] == 5500
    assert scores[("c_eng", 1)] == 5500


def test_invalid_budget_and_pinned_infeasibility_checks() -> None:
    opt = OrToolsBudgetOptimizer()
    creators = [_creator("cr_a", 100), _creator("cr_b", 200)]
    preds = {"cr_a": [_pred("cr_a", 1, 80, 100, 120)], "cr_b": [_pred("cr_b", 1, 80, 100, 120)]}

    with pytest.raises(DomainError) as exc:
        opt.optimize(0, creators, preds, PlanConstraints(), set())
    assert exc.value.code == "VALIDATION_ERROR"

    with pytest.raises(DomainError) as exc:
        opt.optimize(
            300,
            creators,
            preds,
            PlanConstraints(pinned_creator_ids=["cr_a"], excluded_creator_ids=["cr_a"]),
            set(),
        )
    assert exc.value.code == "INFEASIBLE_BUDGET"

    with pytest.raises(DomainError) as exc:
        opt.optimize(
            150,
            creators,
            preds,
            PlanConstraints(pinned_creator_ids=["cr_b"]),
            set(),
        )
    assert exc.value.code == "INFEASIBLE_BUDGET"

    with pytest.raises(DomainError) as exc:
        opt.optimize(
            1000,
            creators,
            preds,
            PlanConstraints(pinned_creator_ids=["cr_a", "cr_b"], max_creators=1),
            set(),
        )
    assert exc.value.code == "INFEASIBLE_BUDGET"

    with pytest.raises(DomainError) as exc:
        opt.optimize(
            1000,
            [_creator("cr_low", 100)],
            {"cr_low": [_pred("cr_low", 1, 80, 100, 120, conf="low")]},
            PlanConstraints(pinned_creator_ids=["cr_low"], min_confidence="high"),
            set(),
        )
    assert exc.value.code == "INFEASIBLE_BUDGET"


def test_empty_creators_returns_valid_optimal_result() -> None:
    opt = OrToolsBudgetOptimizer()
    res = opt.optimize(500_000, [], {}, PlanConstraints(), set())
    assert res.optimizer_status == "optimal"
    assert res.allocations == []
    assert res.total_spend_inr == 0
    assert res.unallocated_budget_inr == 500_000
    assert res.expected_cpv_inr is None


# --- OR-Tools CP-SAT solver execution tests ---

@requires_ortools
def test_basic_budget_allocation_hand_calculated() -> None:
    opt = OrToolsBudgetOptimizer(OptimizerConfig(risk_aversion_lambda=0.0))
    creators = [_creator("cr_a", 100), _creator("cr_b", 150)]
    preds = {
        "cr_a": [_pred("cr_a", 1, 1000, 1000, 1000)],
        "cr_b": [_pred("cr_b", 1, 1200, 1200, 1200)],
    }
    constraints = PlanConstraints(max_posts_per_creator=1)
    # Budget 200: only cr_a (100, 1000 views) or cr_b (150, 1200 views) fits -> optimal is cr_b.
    res = opt.optimize(200, creators, preds, constraints, set())
    _assert_invariants(res, 200, constraints)
    assert res.optimizer_status == "optimal"
    assert [(a.creator_id, a.posts_allocated) for a in res.allocations] == [("cr_b", 1)]
    assert res.total_spend_inr == 150
    assert res.unallocated_budget_inr == 50
    assert res.expected_cpv_inr == round(150 / 1200, 2)


@requires_ortools
def test_post_limits_max_creators_and_max_share() -> None:
    opt = OrToolsBudgetOptimizer(OptimizerConfig(risk_aversion_lambda=0.0))
    creators = [_creator("cr_a", 100), _creator("cr_b", 100), _creator("cr_c", 100)]
    preds = {
        "cr_a": [_pred("cr_a", 1, 500, 500, 500), _pred("cr_a", 2, 500, 500, 500)],
        "cr_b": [_pred("cr_b", 1, 400, 400, 400), _pred("cr_b", 2, 400, 400, 400)],
        "cr_c": [_pred("cr_c", 1, 300, 300, 300), _pred("cr_c", 2, 300, 300, 300)],
    }
    constraints = PlanConstraints(max_posts_per_creator=2, max_creators=2, max_share_per_creator=0.4)
    # Budget 300 -> max_share_inr = 120 -> at most 1 post per creator, max 2 creators -> cr_a(1), cr_b(1)
    res = opt.optimize(300, creators, preds, constraints, set())
    _assert_invariants(res, 300, constraints)
    assert {a.creator_id for a in res.allocations} == {"cr_a", "cr_b"}
    assert all(a.posts_allocated == 1 for a in res.allocations)


@requires_ortools
def test_excluded_and_pinned_and_min_confidence() -> None:
    opt = OrToolsBudgetOptimizer(OptimizerConfig(risk_aversion_lambda=0.0))
    creators = [_creator("cr_a", 100), _creator("cr_b", 100), _creator("cr_c", 100)]
    preds = {
        "cr_a": [_pred("cr_a", 1, 900, 900, 900, conf="high")],
        "cr_b": [_pred("cr_b", 1, 800, 800, 800, conf="low")],
        "cr_c": [_pred("cr_c", 1, 200, 200, 200, conf="medium")],
    }
    constraints = PlanConstraints(
        max_posts_per_creator=1,
        excluded_creator_ids=["cr_a"],
        pinned_creator_ids=["cr_c"],
        min_confidence="medium",
    )
    res = opt.optimize(200, creators, preds, constraints, set())
    _assert_invariants(res, 200, constraints)
    assert [a.creator_id for a in res.allocations] == ["cr_c"]


@requires_ortools
def test_zero_views_null_cpv_and_all_exceed_budget() -> None:
    opt = OrToolsBudgetOptimizer()
    creators = [_creator("cr_zero", 100)]
    preds = {"cr_zero": [_pred("cr_zero", 1, 0, 0, 0)]}
    res = opt.optimize(100, creators, preds, PlanConstraints(pinned_creator_ids=["cr_zero"]), set())
    assert res.scenario_views_estimate.p50 == 0
    assert res.expected_cpv_inr is None

    res_over = opt.optimize(50, creators, preds, PlanConstraints(), set())
    assert res_over.optimizer_status == "optimal"
    assert res_over.allocations == []
    assert res_over.unallocated_budget_inr == 50


@requires_ortools
def test_deterministic_tie_breaking() -> None:
    opt = OrToolsBudgetOptimizer(OptimizerConfig(risk_aversion_lambda=0.0))
    creators = [_creator("cr_b", 100), _creator("cr_a", 100)]
    preds = {
        "cr_a": [_pred("cr_a", 1, 500, 500, 500)],
        "cr_b": [_pred("cr_b", 1, 500, 500, 500)],
    }
    res1 = opt.optimize(100, creators, preds, PlanConstraints(max_posts_per_creator=1), set())
    res2 = opt.optimize(100, list(reversed(creators)), preds, PlanConstraints(max_posts_per_creator=1), set())
    assert res1.model_dump() == res2.model_dump()
    assert [a.creator_id for a in res1.allocations] == ["cr_a"]


@requires_ortools
def test_risk_aversion_and_objective_modes() -> None:
    opt = OrToolsBudgetOptimizer()
    creators = [_creator("cr_risky", 100), _creator("cr_steady", 100)]
    preds = {
        "cr_risky": [_pred("cr_risky", 1, low=200, p50=1000, high=1800, eng=0.02)],
        "cr_steady": [_pred("cr_steady", 1, low=800, p50=850, high=900, eng=0.08)],
    }
    constraints = PlanConstraints(max_posts_per_creator=1)

    # lambda=0 favors higher p50 (cr_risky: 1000 > 850)
    res_neutral = opt.optimize(100, creators, preds, constraints, set(), risk_aversion_lambda=0.0)
    assert [a.creator_id for a in res_neutral.allocations] == ["cr_risky"]

    # lambda=1 favors higher low (cr_steady: 800 > 200)
    res_averse = opt.optimize(100, creators, preds, constraints, set(), risk_aversion_lambda=1.0)
    assert [a.creator_id for a in res_averse.allocations] == ["cr_steady"]

    # engagement objective picks cr_steady (0.08 > 0.02)
    res_eng = opt.optimize(100, creators, preds, constraints, set(), objective="maximize_engagement")
    assert res_eng.objective_used == "maximize_engagement"
    assert [a.creator_id for a in res_eng.allocations] == ["cr_steady"]

    # balanced objective runs and records objective_used
    res_bal = opt.optimize(100, creators, preds, constraints, set(), objective="balanced")
    assert res_bal.objective_used == "balanced"
    _assert_invariants(res_bal, 100, constraints)
