"""Phase 4 unit tests for RealMLClient adapter, validation, fallback, and planner integration."""

from __future__ import annotations

from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app.main import create_app
from backend.app.schemas.errors import DomainError
from backend.app.schemas.ml_prediction import MLPredictionRequest, PredictionInputItem
from backend.app.services.ml_client import MockMLClient, RealMLClient, validate_ml_response
from backend.app.storage.memory_store import MemoryStore

ROOT = Path(__file__).resolve().parents[3]
ARTIFACTS_DIR = ROOT / "artifacts" / "ml"
SIMULATED_CREATORS = ROOT / "data" / "simulated" / "creators.json"


def _sample_request(items: list[PredictionInputItem] | None = None) -> MLPredictionRequest:
    return MLPredictionRequest(
        schema_version="1.0.0",
        as_of_date=date(2018, 4, 22),
        target_metric="views",
        interval_coverage=0.80,
        items=items
        or [
            PredictionInputItem(item_id="i1", creator_id="cr_001", topic_tags=["skincare"]),
            PredictionInputItem(item_id="i2", creator_id="cr_002", topic_tags=["sunscreen"]),
        ],
    )


def _valid_real_response(req: dict, **kwargs) -> dict:
    del kwargs
    preds = []
    for item in req["items"]:
        preds.append(
            {
                "item_id": item["item_id"],
                "creator_id": item["creator_id"],
                "predicted_views_low": 40_000,
                "predicted_views_p50": 55_000,
                "predicted_views_high": 75_000,
                "predicted_engagement_rate": None,
                "baseline_recent_avg_views": 50_000,
                "lift_vs_baseline_pct": 10.0,
                "confidence_level": "high",
                "sample_size_posts": 12,
                "uncertainty_reason": None,
                "key_drivers": ["recent_mean_views"],
                "data_source": "trained_model",
            }
        )
    return {
        "schema_version": "1.0.0",
        "model_name": "catboost_quantile_log1p",
        "model_version": "1.0.0",
        "is_mock": False,
        "interval_coverage": 0.80,
        "predictions": preds,
    }


def test_real_adapter_loads_and_preserves_version_and_ids() -> None:
    seen: list[dict] = []

    def fake_predict(payload: dict, *, mode: str = "real") -> dict:
        assert mode == "real"
        seen.append(payload)
        return _valid_real_response(payload)

    client = RealMLClient(predictor=fake_predict)
    req = _sample_request()
    resp = client.predict(req)

    assert seen[0]["as_of_date"] == "2018-04-22"
    assert resp.model_name == "catboost_quantile_log1p"
    assert resp.model_version == "1.0.0"
    assert resp.is_mock is False
    assert [p.item_id for p in resp.predictions] == ["i1", "i2"]
    assert all(p.data_source == "trained_model" for p in resp.predictions)


def test_missing_duplicate_and_unknown_creator_rejected() -> None:
    req = _sample_request()
    # Missing prediction
    missing = _valid_real_response(req.model_dump(mode="json"))
    missing["predictions"] = missing["predictions"][:1]
    with pytest.raises(DomainError) as exc:
        validate_ml_response(req, missing)
    assert exc.value.code == "UPSTREAM_UNAVAILABLE"

    # Duplicate item_id
    dup = _valid_real_response(req.model_dump(mode="json"))
    dup["predictions"][1]["item_id"] = "i1"
    with pytest.raises(DomainError):
        validate_ml_response(req, dup)

    # Mismatched / unknown creator_id
    bad_creator = _valid_real_response(req.model_dump(mode="json"))
    bad_creator["predictions"][0]["creator_id"] = "cr_UNKNOWN"
    with pytest.raises(DomainError):
        validate_ml_response(req, bad_creator)


def test_quantile_order_negative_views_and_engagement_bounds_rejected() -> None:
    req = _sample_request([PredictionInputItem(item_id="i1", creator_id="cr_001")])

    # low > p50
    bad_order = _valid_real_response(req.model_dump(mode="json"))
    bad_order["predictions"][0]["predicted_views_low"] = 60_000
    with pytest.raises(DomainError):
        validate_ml_response(req, bad_order)

    # negative views
    neg = _valid_real_response(req.model_dump(mode="json"))
    neg["predictions"][0]["predicted_views_low"] = -10
    with pytest.raises(DomainError):
        validate_ml_response(req, neg)

    # engagement > 1.0
    bad_eng = _valid_real_response(req.model_dump(mode="json"))
    bad_eng["predictions"][0]["predicted_engagement_rate"] = 1.5
    with pytest.raises(DomainError):
        validate_ml_response(req, bad_eng)


def test_provenance_tampering_rejected() -> None:
    req = _sample_request([PredictionInputItem(item_id="i1", creator_id="cr_001")])

    # Claiming is_mock=False while returning mock_stub data_source
    tampered = _valid_real_response(req.model_dump(mode="json"))
    tampered["predictions"][0]["data_source"] = "mock_stub"
    with pytest.raises(DomainError):
        validate_ml_response(req, tampered)

    # Claiming is_mock=True while labeling prediction trained_model
    tampered2 = _valid_real_response(req.model_dump(mode="json"))
    tampered2["is_mock"] = True
    with pytest.raises(DomainError):
        validate_ml_response(req, tampered2)


def test_load_and_inference_failures_with_fallback_disabled_and_enabled() -> None:
    store = MemoryStore(creators_path=SIMULATED_CREATORS)
    mock_fb = MockMLClient(store=store)
    req = _sample_request()

    def failing_loader(payload: dict, *, mode: str = "real") -> dict:
        del payload, mode
        raise RuntimeError("Model artifact missing")

    # Fallback disabled -> standardized 503 UPSTREAM_UNAVAILABLE
    strict_client = RealMLClient(
        predictor=failing_loader,
        fallback_client=mock_fb,
        allow_mock_fallback=False,
    )
    with pytest.raises(DomainError) as exc:
        strict_client.predict(req)
    assert exc.value.status_code == 503
    assert exc.value.code == "UPSTREAM_UNAVAILABLE"

    # Fallback enabled -> explicit mock provenance + warning
    fb_client = RealMLClient(
        predictor=failing_loader,
        fallback_client=mock_fb,
        allow_mock_fallback=True,
    )
    fb_resp = fb_client.predict(req)
    assert fb_resp.is_mock is True
    assert fb_resp.model_name == "mock_stub_fallback"
    assert all(p.data_source == "mock_stub" for p in fb_resp.predictions)
    assert fb_client.last_fallback_warning is not None


def test_planner_uses_real_ml_adapter_when_available() -> None:
    real_client = RealMLClient(predictor=_valid_real_response)
    app = create_app(ml_client=real_client)
    http = TestClient(app)

    resp = http.post(
        "/api/v1/plans",
        json={
            "goal_text": "Sunscreen launch for college students.",
            "budget_inr": 600_000,
            "as_of_date": "2018-04-22",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["metadata"]["ml_is_mock"] is False
    assert body["metadata"]["ml_model_name"] == "catboost_quantile_log1p"
    assert body["metadata"]["ml_model_version"] == "1.0.0"


@pytest.mark.skipif(
    not (ARTIFACTS_DIR / "model_metadata.json").is_file(),
    reason="Real artifacts not present in artifacts/ml/.",
)
def test_real_member1_catboost_model_end_to_end_via_adapter() -> None:
    client = RealMLClient()
    req = MLPredictionRequest(
        schema_version="1.0.0",
        as_of_date=date(2018, 4, 22),
        target_metric="views",
        interval_coverage=0.80,
        items=[
            PredictionInputItem(item_id="m1_i1", creator_id="cr_001"),
            PredictionInputItem(item_id="m1_i2", creator_id="UNKNOWN_CHANNEL_XYZ"),
        ],
    )
    resp = client.predict(req)
    assert resp.is_mock is False
    assert resp.model_name == "catboost_quantile_log1p"
    assert resp.model_version == "1.0.0"
    assert [p.item_id for p in resp.predictions] == ["m1_i1", "m1_i2"]
    assert all(p.data_source == "trained_model" for p in resp.predictions)
    assert resp.predictions[1].lift_vs_baseline_pct is None
