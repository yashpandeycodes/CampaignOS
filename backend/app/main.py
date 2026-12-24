"""FastAPI application factory for CampaignOS Phase 1 backend foundation."""

from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from backend.app.api import creators, health, ml_debug, plans
from backend.app.schemas.common import SCHEMA_VERSION
from backend.app.schemas.errors import DomainError, ErrorBody, ErrorResponse
from backend.app.services.llm_client import MockLLMClient
from backend.app.services.ml_client import MockMLClient
from backend.app.services.optimizer import OrToolsBudgetOptimizer
from backend.app.services.planner import PlannerService
from backend.app.storage.memory_store import MemoryStore

DEFAULT_CREATORS_PATH = (
    Path(__file__).resolve().parents[2] / "data" / "simulated" / "creators.json"
)


def _request_id(request: Request) -> str:
    return getattr(request.state, "request_id", None) or f"req_{uuid.uuid4().hex[:12]}"


def create_app(creators_path: Path | None = DEFAULT_CREATORS_PATH) -> FastAPI:
    app = FastAPI(
        title="CampaignOS Backend API",
        version=SCHEMA_VERSION,
        description=(
            "CampaignOS backend API using deterministic mock ML, mock LLM, "
            "OR-Tools CP-SAT budget optimization, and synthetic anonymized creator data."
        ),
    )

    store = MemoryStore(creators_path=creators_path)
    ml_client = MockMLClient(store=store)
    llm_client = MockLLMClient()
    optimizer = OrToolsBudgetOptimizer()
    planner = PlannerService(
        store=store,
        ml_client=ml_client,
        llm_client=llm_client,
        optimizer=optimizer,
    )

    app.state.store = store
    app.state.ml_client = ml_client
    app.state.llm_client = llm_client
    app.state.optimizer = optimizer
    app.state.planner = planner

    @app.middleware("http")
    async def attach_request_id(request: Request, call_next):
        request.state.request_id = request.headers.get("X-Request-ID") or f"req_{uuid.uuid4().hex[:12]}"
        response = await call_next(request)
        response.headers["X-Request-ID"] = request.state.request_id
        return response

    @app.exception_handler(DomainError)
    async def handle_domain_error(request: Request, exc: DomainError) -> JSONResponse:
        body = ErrorResponse(
            error=ErrorBody(
                code=exc.code,
                message=exc.message,
                request_id=_request_id(request),
                details=exc.details,
            )
        )
        return JSONResponse(status_code=exc.status_code, content=body.model_dump())

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details = [
            {
                "field": ".".join(str(p) for p in err.get("loc", [])),
                "issue": err.get("type", "invalid"),
                "message": err.get("msg", "Invalid value"),
            }
            for err in exc.errors()
        ]
        body = ErrorResponse(
            error=ErrorBody(
                code="VALIDATION_ERROR",
                message="Request payload failed schema validation.",
                request_id=_request_id(request),
                details=details,
            )
        )
        return JSONResponse(status_code=422, content=body.model_dump())

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        del exc  # Do not leak internal tracebacks in API responses.
        body = ErrorResponse(
            error=ErrorBody(
                code="INTERNAL_ERROR",
                message="An unexpected internal error occurred.",
                request_id=_request_id(request),
                details=[],
            )
        )
        return JSONResponse(status_code=500, content=body.model_dump())

    app.include_router(health.router)
    app.include_router(creators.router)
    app.include_router(plans.router)
    app.include_router(ml_debug.router)

    return app


app = create_app()
