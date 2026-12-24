from pathlib import Path

from ml.modeling.contract_adapter import (
    InvalidPredictionRequest,
    validate_request,
    validate_response,
)
from ml.modeling.mock_predictor import predict_mock


class ModelNotReadyError(RuntimeError):
    pass


def predict(request: dict, *, mode: str = "real") -> dict:
    """Public, thin prediction interface."""
    if mode not in {"real", "mock"}:
        raise ValueError("mode must be 'real' or 'mock'")

    validated = validate_request(request)
    if mode == "mock":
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