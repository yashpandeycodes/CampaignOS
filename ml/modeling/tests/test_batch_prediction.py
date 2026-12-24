import copy
import json
from pathlib import Path

import pytest

from ml.modeling.contract_adapter import InvalidPredictionRequest
from ml.predict import predict


def item(creator, item_id):
    return {
        "creator_id": creator,
        "item_id": item_id,
        "cutoff_date": "2026-01-10T00:00:00Z",
        "history": [],
    }


def test_valid_batch():
    request = {"items": [item("DEMO_CREATOR_A", "ITEM_1"), item("DEMO_CREATOR_B", "ITEM_2")]}
    response = predict(request, mode="mock")
    assert len(response["predictions"]) == 2
    assert [row["item_id"] for row in response["predictions"]] == ["ITEM_1", "ITEM_2"]


def test_multiple_items_same_creator():
    request = {"items": [item("DEMO_CREATOR_A", "ITEM_A"), item("DEMO_CREATOR_A", "ITEM_B")]}
    response = predict(request, mode="mock")
    assert len(response["predictions"]) == 2
    assert response["predictions"][0]["creator_id"] == "DEMO_CREATOR_A"
    assert response["predictions"][1]["creator_id"] == "DEMO_CREATOR_A"


def test_duplicate_item_id_rejected():
    request = {"items": [item("DEMO_CREATOR_A", "ITEM_X"), item("DEMO_CREATOR_B", "ITEM_X")]}
    with pytest.raises(InvalidPredictionRequest, match="Duplicate item_id"):
        predict(request, mode="mock")


def test_batch_request_remains_unmodified():
    request = {"items": [item("DEMO_CREATOR_A", "ITEM_1")]}
    original = copy.deepcopy(request)
    predict(request, mode="mock")
    assert request == original


def test_batch_sample_matches_actual_output():
    examples = Path(__file__).resolve().parents[1] / "examples"
    request = json.loads((examples / "batch_prediction_request.json").read_text(encoding="utf-8"))
    expected = json.loads((examples / "batch_prediction_response.json").read_text(encoding="utf-8"))
    assert predict(request, mode="mock") == expected
