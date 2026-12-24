from copy import deepcopy
from pathlib import Path

from ml.modeling.contract_adapter import (
    InvalidPredictionRequest,
    validate_request,
    validate_batch_request,
    validate_response,
)
from ml.modeling.mock_predictor import predict_mock


class ModelNotReadyError(RuntimeError):
    pass


def predict(request: dict, *, mode: str = "real") -> dict:
    """Public, thin prediction interface."""
    if mode not in {"real", "mock"}:
        raise ValueError("mode must be 'real' or 'mock'")

    if not isinstance(request, dict):
        raise InvalidPredictionRequest("Prediction request must be a JSON object")

    request_copy = deepcopy(request)
    is_batch = "items" in request_copy

    if is_batch:
        validated = validate_batch_request(request_copy)
    else:
        validated = validate_request(request_copy)

    if mode == "mock":
        if is_batch:
            predictions = [predict_mock(item) for item in validated["items"]]
            response = {
                "predictions": [validate_response(item) for item in predictions],
                "mode": "mock",
                "model_version": "mock-v0.1.0",
            }
            return response

        response = predict_mock(validated)
        return validate_response(response)

    model_path = Path(__file__).resolve().parents[1] / "artifacts" / "ml"
    if not model_path.is_dir() or not any(model_path.iterdir()):
        raise ModelNotReadyError(
            "Real prediction model is not ready. Use mode='mock' only for "
            "fictional development predictions."
        )

    raise ModelNotReadyError(
        "A real model artifact exists, but the trained prediction provider "
        "has not been implemented."
    )