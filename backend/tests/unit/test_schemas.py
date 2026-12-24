"""Unit tests validating Pydantic schemas and contract example payloads."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from backend.app.schemas.allocation import AllocationItem, AllocationResult, ScenarioViewsEstimate, ViewsRange
from backend.app.schemas.campaign import CampaignPlanRequest, PlanRefineRequest
from backend.app.schemas.creator import CreatorProfile
from backend.app.schemas.errors import ErrorResponse
from backend.app.schemas.ml_prediction import (
    CreatorPrediction,
    MLPredictionRequest,
    MLPredictionResponse,
)
from backend.app.schemas.plan import CampaignPlanResponse

ROOT = Path(__file__).resolve().parents[3]
CONTRACTS_DIR = ROOT / "contracts"
EXAMPLES_DIR = CONTRACTS_DIR / "examples"
SIMULATED_CREATORS_PATH = ROOT / "data" / "simulated" / "creators.json"


def test_all_contract_json_schemas_parse() -> None:
    schema_files = sorted(CONTRACTS_DIR.glob("*.schema.json"))
    assert len(schema_files) == 7
    for path in schema_files:
        parsed = json.loads(path.read_text(encoding="utf-8"))
        assert "$schema" in parsed
        assert "title" in parsed


def test_contract_examples_match_pydantic_models() -> None:
    CampaignPlanRequest.model_validate_json(
        (EXAMPLES_DIR / "campaign_request.example.json").read_text(encoding="utf-8")
    )
    CampaignPlanRequest.model_validate_json(
        (EXAMPLES_DIR / "campaign_request_incomplete.example.json").read_text(encoding="utf-8")
    )
    MLPredictionRequest.model_validate_json(
        (EXAMPLES_DIR / "ml_prediction_request.example.json").read_text(encoding="utf-8")
    )
    MLPredictionResponse.model_validate_json(
        (EXAMPLES_DIR / "ml_prediction_response.example.json").read_text(encoding="utf-8")
    )
    CampaignPlanResponse.model_validate_json(
        (EXAMPLES_DIR / "campaign_plan_response.example.json").read_text(encoding="utf-8")
    )
    ErrorResponse.model_validate_json(
        (EXAMPLES_DIR / "error_response.example.json").read_text(encoding="utf-8")
    )


def test_simulated_creators_valid_and_labeled() -> None:
    raw = json.loads(SIMULATED_CREATORS_PATH.read_text(encoding="utf-8"))
    assert len(raw) >= 5
    for entry in raw:
        profile = CreatorProfile.model_validate(entry)
        assert profile.data_source == "simulated"
        assert profile.price_is_simulated is True
        assert profile.follower_count_is_post_hoc is True
        assert profile.display_alias.startswith("Creator ")


def test_ml_prediction_invariants_enforced() -> None:
    # Reject duplicate item_id
    with pytest.raises(ValidationError):
        MLPredictionRequest(
            as_of_date="2026-06-01",
            items=[
                {"item_id": "dup", "creator_id": "cr_001"},
                {"item_id": "dup", "creator_id": "cr_001"},
            ],
        )

    # Reject out-of-range interval_coverage
    with pytest.raises(ValidationError):
        MLPredictionRequest(
            as_of_date="2026-06-01",
            interval_coverage=1.0,
            items=[{"item_id": "a", "creator_id": "cr_001"}],
        )

    # Reject low > p50
    with pytest.raises(ValidationError):
        CreatorPrediction(
            item_id="a",
            creator_id="cr_001",
            predicted_views_low=500,
            predicted_views_p50=400,
            predicted_views_high=600,
            baseline_recent_avg_views=400,
            lift_vs_baseline_pct=0.0,
            confidence_level="low",
            sample_size_posts=5,
            data_source="mock_stub",
        )

    # Reject non-null lift when baseline is zero
    with pytest.raises(ValidationError):
        CreatorPrediction(
            item_id="a",
            creator_id="cr_007",
            predicted_views_low=100,
            predicted_views_p50=200,
            predicted_views_high=300,
            baseline_recent_avg_views=0,
            lift_vs_baseline_pct=10.0,
            confidence_level="low",
            sample_size_posts=0,
            data_source="mock_stub",
        )


def test_allocation_accounting_invariants_enforced() -> None:
    with pytest.raises(ValidationError):
        AllocationItem(
            creator_id="cr_001",
            display_alias="Creator A",
            posts_allocated=2,
            unit_price_inr=100000,
            total_cost_inr=150000,  # Wrong!
            price_is_simulated=True,
            expected_views=ViewsRange(low=10, p50=20, high=30),
            share_of_budget_pct=15.0,
            selection_reason="test",
        )

    with pytest.raises(ValidationError):
        AllocationResult(
            optimizer_status="mock_heuristic",
            objective_used="test",
            budget_inr=100000,
            total_spend_inr=50000,
            unallocated_budget_inr=40000,  # Wrong! Should be 50000
            scenario_views_estimate=ScenarioViewsEstimate(
                low=10,
                p50=20,
                high=30,
                is_calibrated_campaign_interval=False,
                note="scenario",
            ),
            allocations=[],
            skipped_candidates=[],
            tradeoffs=[],
        )


def test_refine_request_forbids_extra_plan_id() -> None:
    with pytest.raises(ValidationError):
        PlanRefineRequest.model_validate(
            {"plan_id": "should_not_be_here", "instruction_text": "Cut budget to 6 lakh"}
        )
