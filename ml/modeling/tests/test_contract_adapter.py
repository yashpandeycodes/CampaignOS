import pytest

from ml.modeling.contract_adapter import (
    InvalidPredictionRequest,
    validate_request,
    validate_response,
)


def valid_request():
    return {
        "creator_id": "DEMO_CREATOR_A",
        "item_id": "DEMO_ITEM_001",
        "cutoff_date": "2026-01-10T00:00:00Z",
        "history": [],
    }


def valid_response():
    return {
        "creator_id": "DEMO_CREATOR_A",
        "item_id": "DEMO_ITEM_001",
        "low_views": 1250,
        "p50_views": 1600,
        "high_views": 1920,
        "historical_baseline": 1610,
        "confidence": "medium",
        "model_version": "mock-v0.1.0",
    }


def test_valid_request():
    assert validate_request(valid_request()) == valid_request()


def test_invalid_request_missing_field():
    request = valid_request()
    del request["item_id"]
    with pytest.raises(InvalidPredictionRequest):
        validate_request(request)


def test_invalid_request_history():
    request = valid_request()
    request["history"] = [{"published_at": "2026-01-01T00:00:00Z"}]
    with pytest.raises(InvalidPredictionRequest):
        validate_request(request)


def test_valid_response_shape():
    assert validate_response(valid_response()) == valid_response()


def test_invalid_response_bounds():
    response = valid_response()
    response["low_views"] = 2000
    with pytest.raises(ValueError):
        validate_response(response)
