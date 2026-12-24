"""Tests for real CatBoost quantile artifacts, split conformal calibration,
metrics edge cases, official contract compliance, and ml.predict real/mock behavior.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from ml.calibrate import apply_calibrated_bounds, conformal_quantile_adjustment
from ml.evaluate import compute_interval_metrics, compute_lift_pct, compute_regression_metrics, pinball_loss
from ml.modeling.contract_adapter import (
    InvalidPredictionRequest,
    validate_official_request,
    validate_official_response,
)
from ml.modeling.data_loader import REAL, load
from ml.predict import ARTIFACTS_DIR, ModelNotReadyError, clear_model_cache, predict

ROOT = Path(__file__).resolve().parents[2]
EXAMPLES_DIR = ROOT / "contracts" / "examples"


def test_conformal_calibration_and_non_crossing() -> None:
    actual = np.array([100.0, 200.0, 300.0, 400.0, 500.0])
    q10 = np.log1p(np.array([120.0, 180.0, 280.0, 350.0, 450.0]))
    q50 = np.log1p(np.array([110.0, 200.0, 300.0, 390.0, 500.0]))
    q90 = np.log1p(np.array([100.0, 220.0, 320.0, 430.0, 550.0]))
    q_hat = conformal_quantile_adjustment(actual, q10, q90, coverage=0.80)
    assert q_hat >= 0.0
    low, p50, high = apply_calibrated_bounds(q10, q50, q90, q_hat=q_hat)
    assert (low >= 0).all()
    assert (low <= p50).all()
    assert (p50 <= high).all()


def test_metrics_edge_cases() -> None:
    assert compute_regression_metrics(np.array([0.0, 0.0]), np.array([1.0, 2.0]))["wape"] is None
    assert compute_lift_pct(500.0, 0.0) is None
    assert compute_lift_pct(500.0, None) is None
    assert compute_lift_pct(150.0, 100.0) == 50.0
    cov = compute_interval_metrics(np.array([10.0, 50.0]), np.array([5.0, 10.0]), np.array([20.0, 40.0]))
    assert cov["coverage"] == 0.5
    assert pinball_loss(np.array([100.0]), np.array([100.0]), 0.5) == 0.0


def test_official_contract_examples_validate() -> None:
    req = json.loads((EXAMPLES_DIR / "ml_prediction_request.example.json").read_text(encoding="utf-8"))
    resp = json.loads((EXAMPLES_DIR / "ml_prediction_response.example.json").read_text(encoding="utf-8"))
    validate_official_request(req)
    validate_official_response(resp)


def test_official_mock_mode_validates_and_preserves_ids() -> None:
    req = {
        "schema_version": "1.0.0",
        "as_of_date": "2026-06-01",
        "target_metric": "views",
        "interval_coverage": 0.80,
        "items": [
            {"item_id": "i1", "creator_id": "DEMO_CREATOR_A"},
            {"item_id": "i2", "creator_id": "UNKNOWN_CREATOR"},
        ],
    }
    resp = predict(req, mode="mock")
    validate_official_response(resp)
    assert resp["is_mock"] is True
    assert resp["model_name"] == "mock_stub"
    assert [p["item_id"] for p in resp["predictions"]] == ["i1", "i2"]
    assert resp["predictions"][1]["baseline_recent_avg_views"] == 0
    assert resp["predictions"][1]["lift_vs_baseline_pct"] is None
    assert resp["predictions"][1]["data_source"] == "mock_stub"


def test_official_duplicate_item_id_rejected() -> None:
    req = {
        "schema_version": "1.0.0",
        "as_of_date": "2026-06-01",
        "items": [
            {"item_id": "dup", "creator_id": "cr_1"},
            {"item_id": "dup", "creator_id": "cr_2"},
        ],
    }
    with pytest.raises(InvalidPredictionRequest):
        predict(req, mode="mock")


@pytest.mark.skipif(
    not (ARTIFACTS_DIR / "model_metadata.json").is_file(),
    reason="Real artifacts not yet generated in artifacts/ml/.",
)
def test_real_model_inference_and_contract_compliance() -> None:
    clear_model_cache()
    frames, _ = load(REAL, real=True, include_test=True)
    test_row = frames["test"].iloc[0]
    warm_creator = str(test_row["creator_id"])
    req = {
        "schema_version": "1.0.0",
        "as_of_date": "2018-04-22",
        "target_metric": "views",
        "interval_coverage": 0.80,
        "items": [
            {"item_id": "real_item_1", "creator_id": warm_creator, "topic_tags": [str(test_row["topic"])]},
            {"item_id": "real_item_2", "creator_id": "NEVER_SEEN_CREATOR_XYZ"},
        ],
    }
    resp = predict(req, mode="real")
    validate_official_response(resp)
    assert resp["is_mock"] is False
    assert resp["model_name"] == "catboost_quantile_log1p"
    assert resp["model_version"] == "1.0.0"
    assert [p["item_id"] for p in resp["predictions"]] == ["real_item_1", "real_item_2"]
    for p in resp["predictions"]:
        assert p["data_source"] == "trained_model"
        assert 0 <= p["predicted_views_low"] <= p["predicted_views_p50"] <= p["predicted_views_high"]
    cold = resp["predictions"][1]
    assert cold["sample_size_posts"] == 0
    assert cold["baseline_recent_avg_views"] == 0
    assert cold["lift_vs_baseline_pct"] is None
    assert cold["confidence_level"] == "low"
    assert ModelNotReadyError is not None
