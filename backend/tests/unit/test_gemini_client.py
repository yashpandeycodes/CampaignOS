"""Unit tests for GeminiLLMClient adapter (uses fake transport; never hits live API)."""

from __future__ import annotations

import pytest

from backend.app.schemas.allocation import AllocationResult, ScenarioViewsEstimate
from backend.app.schemas.errors import DomainError
from backend.app.schemas.plan import InterpretedGoal
from backend.app.services.gemini_client import build_gemini_llm_client


def test_gemini_client_requires_api_key_when_fallback_disabled() -> None:
    with pytest.raises(DomainError) as exc:
        build_gemini_llm_client(api_key="", model="gemini-3.1-flash-lite", allow_mock_fallback=False)
    assert exc.value.status_code == 503
    assert exc.value.code == "UPSTREAM_UNAVAILABLE"


def test_gemini_client_parse_goal_refinement_and_explain_plan() -> None:
    seen_models: list[str] = []

    def fake_transport(prompt: str, api_key: str, model: str, timeout: float) -> dict:
        assert api_key == "test-key"
        seen_models.append(model)
        if "campaign-goal parser" in prompt:
            return {
                "summary": "Sunscreen launch for college students",
                "inferred_topics": ["sunscreen", "college"],
                "target_audience": "college students",
                "avoided_topics": [],
                "objective": "views",
                "inferred_budget_inr": 1_000_000,
            }
        if "refinement parser" in prompt:
            return {
                "budget_inr": 600_000,
                "excluded_creator_ids": ["cr_001"],
                "pinned_creator_ids": [],
                "ask_about_creator_id": None,
                "max_posts_per_creator": 2,
                "notes": "Budget cut.",
            }
        return {
            "headline": "Plan allocates ₹0 of ₹600,000.",
            "why_this_plan": ["No creators allocated in this unit fixture."],
            "what_could_prove_it_wrong": ["Historical data may shift."],
            "simulated_data_notice": "Simulated pricing used.",
        }

    client = build_gemini_llm_client(
        api_key="test-key",
        model="gemini-3.1-flash-lite",
        transport=fake_transport,
    )
    assert client.is_mock is False
    assert client.provider_name == "gemini:gemini-3.1-flash-lite"

    goal = client.parse_goal("Sunscreen launch for college students", None)
    assert goal.inferred_budget_inr == 1_000_000
    assert goal.interpreted_goal.objective == "views"

    ref = client.parse_refinement("Cut to 6 lakh and exclude cr_001", 1_000_000)
    assert ref.budget_inr == 600_000
    assert ref.excluded_creator_ids == ["cr_001"]

    alloc = AllocationResult(
        optimizer_status="optimal",
        objective_used="maximize_risk_adjusted_views",
        budget_inr=600_000,
        total_spend_inr=0,
        unallocated_budget_inr=600_000,
        scenario_views_estimate=ScenarioViewsEstimate(
            low=0, p50=0, high=0, is_calibrated_campaign_interval=False, note="scenario"
        ),
        allocations=[],
        skipped_candidates=[],
        tradeoffs=[],
    )
    exp = client.explain_plan(
        interpreted_goal=goal.interpreted_goal,
        allocation=alloc,
        recommendations=[],
        disagreements=[],
    )
    assert "600,000" in exp.headline
    assert seen_models == ["gemini-3.1-flash-lite"] * 3


def test_gemini_client_timeout_does_not_leak_key() -> None:
    def failing_transport(prompt: str, api_key: str, model: str, timeout: float) -> dict:
        del prompt, api_key, model, timeout
        raise TimeoutError("timed out")

    client = build_gemini_llm_client(
        api_key="super-secret-value",
        model="gemini-3.1-flash-lite",
        allow_mock_fallback=False,
        transport=failing_transport,
    )
    with pytest.raises(DomainError) as exc:
        client.parse_goal("Sunscreen launch", 500_000)
    assert exc.value.status_code == 503
    assert "super-secret-value" not in exc.value.message
