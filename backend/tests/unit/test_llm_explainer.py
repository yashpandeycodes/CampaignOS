"""Unit tests for the Member 4 grounded LLM explainer (v1.0.0 contract)."""
from __future__ import annotations

import pytest

from backend.app.llm import MockPredictionExplainer, PredictionInput


def test_mock_explainer_preserves_exact_v1_values_and_flags_mock_stub() -> None:
    payload = {
        "item_id": "DEMO_ITEM_001",
        "creator_id": "DEMO_CREATOR_A",
        "predicted_views_low": 1300,
        "predicted_views_p50": 1600,
        "predicted_views_high": 1920,
        "baseline_recent_avg_views": 1600,
        "lift_vs_baseline_pct": 0.0,
        "confidence_level": "high",
        "sample_size_posts": 10,
        "data_source": "mock_stub",
    }
    pred = PredictionInput.from_dict(payload, model_version="mock-v0.1.0")
    out = MockPredictionExplainer().explain(pred)

    assert out.is_mock is True
    assert out.data_source == "mock_stub"
    assert out.cited_values["predicted_views_low"] == 1300
    assert out.cited_values["predicted_views_p50"] == 1600
    assert out.cited_values["predicted_views_high"] == 1920
    assert out.cited_values["baseline_recent_avg_views"] == 1600
    assert "1,300" in out.summary
    assert "1,600" in out.summary
    assert "1,920" in out.summary
    assert "mock prediction stub" in out.summary.lower()


def test_mock_explainer_handles_zero_baseline_and_trained_model() -> None:
    pred = PredictionInput.from_dict(
        {
            "item_id": "ITEM_002",
            "creator_id": "NEW_CREATOR",
            "predicted_views_low": 100,
            "predicted_views_p50": 250,
            "predicted_views_high": 500,
            "baseline_recent_avg_views": 0,
            "lift_vs_baseline_pct": None,
            "confidence_level": "low",
            "sample_size_posts": 0,
            "data_source": "trained_model",
        },
        model_version="catboost-q-v1",
    )
    out = MockPredictionExplainer().explain(pred)
    assert out.cited_values["lift_vs_baseline_pct"] is None
    assert "unavailable" in out.summary.lower()
    assert "mock prediction stub" not in out.summary.lower()


def test_invalid_quantile_order_raises() -> None:
    with pytest.raises(ValueError, match="predicted_views_low <= predicted_views_p50 <= predicted_views_high"):
        PredictionInput.from_dict(
            {
                "item_id": "I1",
                "creator_id": "C1",
                "predicted_views_low": 2000,
                "predicted_views_p50": 1500,
                "predicted_views_high": 1900,
                "baseline_recent_avg_views": 1000,
                "confidence_level": "medium",
                "sample_size_posts": 5,
                "data_source": "trained_model",
            }
        )


def test_zero_baseline_with_non_null_lift_raises() -> None:
    with pytest.raises(ValueError, match="lift_vs_baseline_pct must be null"):
        PredictionInput.from_dict(
            {
                "item_id": "I1",
                "creator_id": "C1",
                "predicted_views_low": 100,
                "predicted_views_p50": 200,
                "predicted_views_high": 300,
                "baseline_recent_avg_views": 0,
                "lift_vs_baseline_pct": 10.0,
                "confidence_level": "low",
                "sample_size_posts": 0,
                "data_source": "trained_model",
            }
        )


def test_missing_required_field_raises() -> None:
    with pytest.raises(ValueError, match="Missing required prediction fields"):
        PredictionInput.from_dict({"creator_id": "C1"})
