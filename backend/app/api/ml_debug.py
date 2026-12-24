"""Internal/debug ML contract validation endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Request

from backend.app.schemas.ml_prediction import MLPredictionRequest, MLPredictionResponse

router = APIRouter(prefix="/api/v1/ml", tags=["ml-debug"])


@router.post("/predict", response_model=MLPredictionResponse)
def predict_debug(
    payload: MLPredictionRequest,
    request: Request,
) -> MLPredictionResponse:
    return request.app.state.ml_client.predict(payload)
