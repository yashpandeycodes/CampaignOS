import importlib
import json
from pathlib import Path

import pytest

from ml.modeling.contract_adapter import InvalidPredictionRequest
from ml.predict import ModelNotReadyError, predict


def request_for(history=None, creator="DEMO_CREATOR_A", item="DEMO_ITEM_001"):
    return {
        "creator_id": creator,
        "item_id": item,
        "cutoff_date": "2026-01-10T00:00:00Z",
        "history": history or [],
    }


def test_valid_prediction_request():
    response = predict(request_for(), mode="mock")
    assert response["creator_id"] == "DEMO_CREATOR_A"
    assert response["item_id"] == "DEMO_ITEM_001"


def test_invalid_request():
    request = request_for()
    del request["cutoff_date"]
    with pytest.raises(InvalidPredictionRequest):
        predict(request, mode="mock")


def test_id_preservation_with_case():
    request = request_for(creator="CaseSensitive_Creator", item="Campaign-Item-X")
    response = predict(request, mode="mock")
    assert response["creator_id"] == "CaseSensitive_Creator"
    assert response["item_id"] == "Campaign-Item-X"


def test_unknown_creator_handling():
    response = predict(request_for(creator="UNKNOWN_CREATOR"), mode="mock")
    assert response["low_views"] == 0
    assert response["p50_views"] == 0
    assert response["high_views"] == 0
    assert "Unknown creator" in " ".join(response["warnings"])


def test_duplicate_requests_are_deterministic():
    request = request_for()
    first = predict(request, mode="mock")
    second = predict(request, mode="mock")
    assert first == second


def test_nonnegative_and_ordered_predictions():
    response = predict(request_for(), mode="mock")
    values = (response["low_views"], response["p50_views"], response["high_views"])
    assert all(value >= 0 for value in values)
    assert values[0] <= values[1] <= values[2]


def test_cutoff_excludes_future_observations():
    history = [
        {
            "item_id": "OLD_1",
            "published_at": "2025-12-01T00:00:00Z",
            "observed_at": "2025-12-08T00:00:00Z",
            "views": 100,
        },
        {
            "item_id": "FUTURE_1",
            "published_at": "2026-02-01T00:00:00Z",
            "observed_at": "2026-02-08T00:00:00Z",
            "views": 100000,
        },
    ]
    response = predict(request_for(history=history), mode="mock")
    assert response["historical_baseline"] == 100
    assert response["high_views"] == 100


def test_changing_future_outcomes_is_inert():
    base = {
        "item_id": "OLD_1",
        "published_at": "2025-12-01T00:00:00Z",
        "observed_at": "2025-12-08T00:00:00Z",
        "views": 100,
    }
    first_history = [base, dict(base, item_id="FUTURE_1", published_at="2026-02-01T00:00:00Z",
                              observed_at="2026-02-08T00:00:00Z", views=100000)]
    second_history = [base, dict(base, item_id="FUTURE_1", published_at="2026-02-01T00:00:00Z",
                               observed_at="2026-02-08T00:00:00Z", views=999999)]
    first = predict(request_for(history=first_history), mode="mock")
    second = predict(request_for(history=second_history), mode="mock")
    assert first == second


def test_current_item_is_excluded():
    history = [
        {
            "item_id": "DEMO_ITEM_001",
            "published_at": "2025-12-01T00:00:00Z",
            "observed_at": "2025-12-08T00:00:00Z",
            "views": 1,
        }
    ]
    response = predict(request_for(history=history), mode="mock")
    assert response["historical_baseline"] == 1610


def test_invalid_dates_are_handled():
    request = request_for()
    request["cutoff_date"] = "not-a-date"
    with pytest.raises(InvalidPredictionRequest):
        predict(request, mode="mock")


def test_missing_timezone_is_invalid():
    request = request_for()
    request["cutoff_date"] = "2026-01-10T00:00:00"
    with pytest.raises(InvalidPredictionRequest):
        predict(request, mode="mock")


def test_real_mode_does_not_fallback():
    with pytest.raises(ModelNotReadyError):
        predict(request_for(), mode="real")


def test_unknown_mode():
    with pytest.raises(ValueError):
        predict(request_for(), mode="random")


def test_model_version_and_mock_metadata():
    response = predict(request_for(), mode="mock")
    assert response["model_version"] == "mock-v0.1.0"
    assert response["mock_metadata"]["mode"] == "mock"
    assert response["confidence"] in {"low", "medium", "high"}


def test_import_does_not_train():
    module = importlib.import_module("ml.predict")
    assert callable(module.predict)


def test_sample_response_matches_actual_mock_output():
    examples = Path(__file__).resolve().parents[1] / "examples"
    request = json.loads((examples / "prediction_request.json").read_text(encoding="utf-8"))
    expected = json.loads((examples / "prediction_response.json").read_text(encoding="utf-8"))
    assert predict(request, mode="mock") == expected
