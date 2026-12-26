"""FastAPI application factory for CampaignOS Phase 1 backend foundation."""

from __future__ import annotations

import os
import sys
import uuid
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.app.api import auth, creators, health, ml_debug, plans, workspace
from backend.app.schemas.common import SCHEMA_VERSION
from backend.app.schemas.errors import DomainError, ErrorBody, ErrorResponse
from backend.app.services.auth import AuthRateLimiter
from backend.app.services.gemini_client import build_gemini_llm_client
from backend.app.services.llm_client import GroundedLLMClient, LLMClientProtocol, MockLLMClient
from backend.app.services.ml_client import MLClientProtocol, MockMLClient, RealMLClient
from backend.app.services.optimizer import OrToolsBudgetOptimizer
from backend.app.services.planner import PlannerService
from backend.app.storage.memory_store import MemoryStore
from backend.app.storage.postgres_store import PostgresStore
from backend.app.storage.sqlite_store import SQLiteStore
from backend.app.storage.workspace_store import WorkspaceStore

DEFAULT_CREATORS_PATH = (
    Path(__file__).resolve().parents[2] / "data" / "simulated" / "creators.json"
)
DEFAULT_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"


def _load_dotenv_file(env_path: Path) -> None:
    """Minimal stdlib .env loader (setdefault so explicit env vars always win)."""
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key:
            os.environ.setdefault(key, value)


def _request_id(request: Request) -> str:
    return getattr(request.state, "request_id", None) or f"req_{uuid.uuid4().hex[:12]}"


def create_app(
    creators_path: Path | None = DEFAULT_CREATORS_PATH,
    ml_client: MLClientProtocol | None = None,
    llm_client: LLMClientProtocol | None = None,
    db_path: Path | str | None = None,
    load_dotenv: bool = False,
) -> FastAPI:
    if load_dotenv:
        _load_dotenv_file(DEFAULT_ENV_PATH)

    app = FastAPI(
        title="CampaignOS Backend API",
        version=SCHEMA_VERSION,
        description=(
            "CampaignOS backend API using Member 1 ML adapter (real or deterministic mock), "
            "Member 4 grounded LLM adapter, OR-Tools CP-SAT budget optimization, and SQLite persistence."
        ),
    )

    database_url = os.getenv("DATABASE_URL", "").strip()
    if db_path is None and database_url.startswith(("postgresql://", "postgres://")):
        store: MemoryStore | SQLiteStore | PostgresStore = PostgresStore(
            database_url=database_url,
            creators_path=creators_path,
        )
    else:
        resolved_db = db_path if db_path is not None else os.getenv("CAMPAIGNOS_DB_PATH", ":memory:")
        store = SQLiteStore(
            db_path=resolved_db,
            creators_path=creators_path,
        )
    if ml_client is None:
        ml_mode = os.getenv(
            "CAMPAIGNOS_ML_MODE",
            os.getenv("CAMPAIGNOS_PREDICTION_MODE", "mock"),
        ).lower()
        allow_fallback = os.getenv("CAMPAIGNOS_ML_ALLOW_MOCK_FALLBACK", "false").lower() == "true"
        mock_ml = MockMLClient(store=store)
        ml_client = (
            RealMLClient(
                fallback_client=mock_ml,
                allow_mock_fallback=allow_fallback,
            )
            if ml_mode == "real"
            else mock_ml
        )
    if llm_client is None:
        llm_mode = os.getenv("CAMPAIGNOS_LLM_PROVIDER", "mock").lower()
        allow_llm_fallback = os.getenv("CAMPAIGNOS_LLM_ALLOW_MOCK_FALLBACK", "false").lower() == "true"
        if llm_mode == "gemini":
            llm_client = build_gemini_llm_client(allow_mock_fallback=allow_llm_fallback)
        elif llm_mode in ("grounded", "member4"):
            llm_client = GroundedLLMClient(allow_mock_fallback=allow_llm_fallback)
        else:
            llm_client = MockLLMClient()
    optimizer = OrToolsBudgetOptimizer()
    planner = PlannerService(
        store=store,
        ml_client=ml_client,
        llm_client=llm_client,
        optimizer=optimizer,
    )

    workspace_store = WorkspaceStore(store)
    auth_rate_limiter = AuthRateLimiter(
        max_requests=int(os.getenv("CAMPAIGNOS_AUTH_RATE_LIMIT", "20")),
        window_seconds=int(os.getenv("CAMPAIGNOS_AUTH_RATE_WINDOW_SECONDS", "60")),
    )

    app.state.store = store
    app.state.workspace_store = workspace_store
    app.state.auth_rate_limiter = auth_rate_limiter
    app.state.ml_client = ml_client
    app.state.llm_client = llm_client
    app.state.optimizer = optimizer
    app.state.planner = planner

    cors_env = os.getenv(
        "CAMPAIGNOS_CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3099,http://127.0.0.1:3099",
    )
    allowed_origins = [o.strip() for o in cors_env.split(",") if o.strip()]

    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Request-ID", "X-CSRF-Token", "X-Idempotency-Key"],
        expose_headers=["X-Request-ID", "X-Workspace-Save-Status"],
    )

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
    app.include_router(auth.router)
    app.include_router(workspace.router)
    app.include_router(creators.router)
    app.include_router(plans.router)
    app.include_router(ml_debug.router)

    return app


app = create_app(load_dotenv=("pytest" not in sys.modules))
