"""Unit tests for the Member 4 grounded LLM explainer interface."""
from __future__ import annotations

import pytest

from backend.app.llm import MockPredictionExplainer, PredictionInput


def test_mock_explainer_preserves_exact_values_and_flags_mock() -> None:
    payload = {
        "creator_id": "DEMO_CREATOR_A",
        "item_id": "DEMO_ITEM_001",
        "low_views": 1300,
        "p50_views": 1600,
        "high_views": 1920,
        "historical_baseline": 1610,
        "confidence": "high",
        "model_version": "mock-v0.1.0",
    }
    pred = PredictionInput.from_dict(payload)
    out = MockPredictionExplainer().explain(pred)

    assert out.is_mock is True
    assert out.creator_id == "DEMO_CREATOR_A"
    assert out.item_id == "DEMO_ITEM_001"
    assert out.cited_values["low_views"] == 1300.0
    assert out.cited_values["p50_views"] == 1600.0
    assert out.cited_values["high_views"] == 1920.0
    assert out.cited_values["historical_baseline"] == 1610.0
    assert "1,300" in out.summary
    assert "1,600" in out.summary
    assert "1,920" in out.summary
    assert "mock prediction fixture" in out.summary.lower()


def test_mock_explainer_handles_missing_baseline_honestly() -> None:
    pred = PredictionInput.from_dict(
        {
            "creator_id": "NEW_CREATOR",
            "item_id": "ITEM_002",
            "low_views": 100,
            "p50_views": 250,
            "high_views": 500,
            "historical_baseline": None,
            "confidence": None,
            "model_version": "real-v1.0.0",
        }
    )
    out = MockPredictionExplainer().explain(pred)
    assert out.cited_values["historical_baseline"] is None
    assert "unavailable" in out.summary.lower()
    assert "mock prediction fixture" not in out.summary.lower()


def test_invalid_quantile_order_raises() -> None:
    with pytest.raises(ValueError, match="low_views <= p50_views <= high_views"):
        PredictionInput.from_dict(
            {
                "creator_id": "C1",
                "item_id": "I1",
                "low_views": 2000,
                "p50_views": 1500,
                "high_views": 1900,
                "model_version": "v1",
            }
        )


def test_missing_required_field_raises() -> None:
    with pytest.raises(ValueError, match="Missing required prediction fields"):
        PredictionInput.from_dict({"creator_id": "C1"})
