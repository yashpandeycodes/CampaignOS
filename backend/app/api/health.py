"""Health check route."""

from __future__ import annotations

from fastapi import APIRouter, Request

from backend.app.schemas.common import SCHEMA_VERSION
from backend.app.schemas.plan import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health_check(request: Request) -> HealthResponse:
    ml_client = request.app.state.ml_client
    llm_client = request.app.state.llm_client
    creators = request.app.state.store.list_creators()
    source = (
        "simulated"
        if any(c.data_source == "simulated" for c in creators)
        else "real_dataset"
    )
    return HealthResponse(
        status="ok",
        schema_version=SCHEMA_VERSION,
        ml_mode="mock" if ml_client.is_mock else "live",
        llm_mode="mock" if llm_client.is_mock else "live",
        optimizer_mode="mock_heuristic",
        creator_data_source=source,  # type: ignore[arg-type]
    )
