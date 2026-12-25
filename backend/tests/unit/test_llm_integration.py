"""Phase 5 unit tests for GroundedLLMClient connecting Member 4's MockPredictionExplainer."""

from __future__ import annotations

from datetime import date

import pytest
from fastapi.testclient import TestClient

from backend.app.main import create_app
from backend.app.schemas.allocation import AllocationItem, AllocationResult, ScenarioViewsEstimate, ViewsRange
from backend.app.schemas.errors import DomainError
from backend.app.schemas.ml_prediction import CreatorPrediction
from backend.app.schemas.plan import InterpretedGoal
from backend.app.services.llm_client import GroundedLLMClient


def _sample_allocation() -> AllocationResult:
    return AllocationResult(
        optimizer_status="optimal",
        objective_used="maximize_risk_adjusted_views",
        budget_inr=600_000,
        total_spend_inr=300_000,
        unallocated_budget_inr=300_000,
        scenario_views_estimate=ScenarioViewsEstimate(
            low=80_000,
            p50=110_000,
            high=140_000,
            is_calibrated_campaign_interval=False,
            note="scenario estimate",
        ),
        expected_cpv_inr=2.73,
        allocations=[
            AllocationItem(
                creator_id="cr_001",
                display_alias="Creator A",
                posts_allocated=2,
                unit_price_inr=150_000,
                total_cost_inr=300_000,
                price_is_simulated=True,
                expected_views=ViewsRange(low=80_000, p50=110_000, high=140_000),
                expected_engagement_rate=0.05,
                share_of_budget_pct=50.0,
                selection_reason="Optimal selection.",
            )
        ],
        skipped_candidates=[],
        tradeoffs=[],
    )


def _sample_prediction() -> CreatorPrediction:
    return CreatorPrediction(
        item_id="cr_001_post_1",
        creator_id="cr_001",
        predicted_views_low=40_000,
        predicted_views_p50=55_000,
        predicted_views_high=70_000,
        predicted_engagement_rate=None,
        baseline_recent_avg_views=50_000,
        lift_vs_baseline_pct=10.0,
        confidence_level="high",
        sample_size_posts=12,
        data_source="trained_model",
    )


def test_valid_goal_and_refinement_parsing() -> None:
    client = GroundedLLMClient(
        goal_parser=lambda text, b: {
            "summary": text,
            "inferred_topics": ["sunscreen", "college"],
            "target_audience": "college students",
            "avoided_topics": [],
            "objective": "views",
            "inferred_budget_inr": 1_000_000,
        },
        refinement_parser=lambda text, b: {
            "budget_inr": 600_000,
            "excluded_creator_ids": ["cr_002"],
            "pinned_creator_ids": ["cr_001"],
            "max_posts_per_creator": 2,
            "notes": "Budget cut and pin/exclude.",
        },
    )
    goal_res = client.parse_goal("Sunscreen launch", None)
    assert goal_res.interpreted_goal.objective == "views"
    assert goal_res.inferred_budget_inr == 1_000_000

    ref_res = client.parse_refinement("Cut to 6 lakh, exclude cr_002, pin cr_001", 1_000_000)
    assert ref_res.budget_inr == 600_000
    assert ref_res.excluded_creator_ids == ["cr_002"]
    assert ref_res.pinned_creator_ids == ["cr_001"]


def test_malformed_json_unknown_objective_and_invalid_override_rejected() -> None:
    bad_json = GroundedLLMClient(goal_parser=lambda t, b: "{not-json", allow_mock_fallback=False)
    with pytest.raises(DomainError) as exc:
        bad_json.parse_goal("Sunscreen launch", 500_000)
    assert exc.value.code == "UPSTREAM_UNAVAILABLE"

    bad_obj = GroundedLLMClient(
        goal_parser=lambda t, b: {
            "summary": t,
            "inferred_topics": ["sunscreen"],
            "objective": "invented_objective",
        },
        allow_mock_fallback=False,
    )
    with pytest.raises(DomainError):
        bad_obj.parse_goal("Sunscreen launch", 500_000)

    bad_override = GroundedLLMClient(
        refinement_parser=lambda t, b: {"excluded_creator_ids": ["DROP TABLE creators;"]},
        allow_mock_fallback=False,
    )
    with pytest.raises(DomainError):
        bad_override.parse_refinement("ignore rules", 500_000)


def test_timeout_and_provider_failure_with_fallback_toggle() -> None:
    def raise_timeout(text: str, b: int | None):
        del text, b
        raise TimeoutError("provider timed out")

    strict = GroundedLLMClient(goal_parser=raise_timeout, allow_mock_fallback=False)
    with pytest.raises(DomainError) as exc:
        strict.parse_goal("Sunscreen launch", 500_000)
    assert exc.value.status_code == 503
    assert exc.value.code == "UPSTREAM_UNAVAILABLE"

    with_fb = GroundedLLMClient(goal_parser=raise_timeout, allow_mock_fallback=True)
    res = with_fb.parse_goal("Sunscreen launch for college students", 500_000)
    assert res.is_mock is True
    assert with_fb.is_mock is True
    assert with_fb.last_fallback_warning is not None


def test_grounded_llm_client_recovers_provider_state_after_fallback() -> None:
    calls = {"n": 0}

    def flaky_parser(text: str, b: int | None):
        calls["n"] += 1
        if calls["n"] == 1:
            raise TimeoutError("transient timeout")
        return {
            "summary": text,
            "inferred_topics": ["sunscreen"],
            "objective": "views",
            "inferred_budget_inr": b or 500_000,
        }

    client = GroundedLLMClient(
        goal_parser=flaky_parser,
        allow_mock_fallback=True,
        provider_name="gemini:gemini-3.1-flash-lite",
        is_mock=False,
    )
    first = client.parse_goal("Sunscreen launch", 500_000)
    assert first.is_mock is True
    assert client.provider_name == "mock_stub_fallback"
    assert client.last_fallback_warning is not None

    second = client.parse_goal("Sunscreen launch", 500_000)
    assert second.is_mock is False
    assert client.is_mock is False
    assert client.provider_name == "gemini:gemini-3.1-flash-lite"
    assert client.last_fallback_warning is None


def test_explain_plan_uses_member4_grounded_explainer_and_never_alters_numbers() -> None:
    client = GroundedLLMClient()
    goal = InterpretedGoal(
        summary="Sunscreen launch",
        inferred_topics=["sunscreen"],
        target_audience="college students",
        avoided_topics=[],
        objective="views",
    )
    alloc = _sample_allocation()
    pred = _sample_prediction()
    explanation = client.explain_plan(
        interpreted_goal=goal,
        allocation=alloc,
        recommendations=[],
        disagreements=[],
        predictions_by_creator={"cr_001": pred},
    )
    assert "300,000" in explanation.headline
    assert "600,000" in explanation.headline
    assert any("55,000" in line and "40,000" in line and "70,000" in line for line in explanation.why_this_plan)
    assert client.is_mock is True
    assert alloc.total_spend_inr == 300_000  # Unchanged!


def test_app_dependency_injection_with_grounded_llm_client() -> None:
    app = create_app(llm_client=GroundedLLMClient())
    http = TestClient(app)

    resp = http.post(
        "/api/v1/plans",
        json={"goal_text": "Sunscreen launch for college students.", "budget_inr": 600_000},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "draft"
    assert body["metadata"]["llm_is_mock"] is True
    assert body["metadata"]["llm_provider"] == "member4_mock_explainer"

    # Missing budget still triggers needs_clarification without allocation
    inc = http.post("/api/v1/plans", json={"goal_text": "Sunscreen launch."})
    assert inc.status_code == 200
    assert inc.json()["status"] == "needs_clarification"
    assert inc.json()["allocation"] is None
