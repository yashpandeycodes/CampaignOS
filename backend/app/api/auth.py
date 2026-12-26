"""Authentication API endpoints (register, login, logout, current user) using HttpOnly cookies."""

from __future__ import annotations

import os

from fastapi import APIRouter, Request, Response

from backend.app.schemas.errors import DomainError
from backend.app.schemas.workspace import (
    AuthLoginRequest,
    AuthRegisterRequest,
    AuthSessionResponse,
    UserPublic,
)
from backend.app.services.auth import (
    AuthenticatedUser,
    hash_password,
    normalize_email,
    validate_password,
    verify_password,
)

SESSION_COOKIE_NAME = "campaignos_session"
router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def _client_key(request: Request, action: str) -> str:
    host = request.client.host if request.client else "unknown"
    return f"{action}:{host}"


def _cookie_secure() -> bool:
    return os.getenv("CAMPAIGNOS_COOKIE_SECURE", "false").lower() == "true"


def _cookie_samesite() -> str:
    val = os.getenv("CAMPAIGNOS_COOKIE_SAMESITE", "lax").lower()
    return val if val in ("lax", "strict", "none") else "lax"


def _session_ttl_hours() -> int:
    try:
        return max(1, int(os.getenv("CAMPAIGNOS_SESSION_TTL_HOURS", "168")))
    except ValueError:
        return 168


def get_optional_user(request: Request) -> AuthenticatedUser | None:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    return request.app.state.workspace_store.get_user_by_session_token(token)


def require_user(request: Request) -> AuthenticatedUser:
    user = get_optional_user(request)
    if user is None:
        raise DomainError(
            code="VALIDATION_ERROR",
            message="Authentication required. Please sign in to access your workspace.",
            status_code=401,
        )
    return user


def _set_session_cookie(response: Response, raw_token: str, ttl_hours: int) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=_cookie_secure(),
        samesite=_cookie_samesite(),  # type: ignore[arg-type]
        max_age=ttl_hours * 3600,
        path="/",
    )


def _to_public(user: AuthenticatedUser) -> UserPublic:
    return UserPublic(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        account_status=user.account_status,
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


@router.post("/register", response_model=AuthSessionResponse, status_code=201)
def register(payload: AuthRegisterRequest, request: Request, response: Response) -> AuthSessionResponse:
    request.app.state.auth_rate_limiter.check(_client_key(request, "register"))
    email = normalize_email(payload.email)
    validate_password(payload.password)
    display_name = (payload.display_name or email.split("@", 1)[0]).strip() or "Business User"
    password_hash = hash_password(payload.password)

    ws = request.app.state.workspace_store
    user = ws.create_user(email=email, password_hash=password_hash, display_name=display_name)
    ttl_hours = _session_ttl_hours()
    raw_token, csrf_token = ws.create_session(user.id, ttl_hours=ttl_hours)
    _set_session_cookie(response, raw_token, ttl_hours)
    return AuthSessionResponse(user=_to_public(user), csrf_token=csrf_token)


@router.post("/login", response_model=AuthSessionResponse)
def login(payload: AuthLoginRequest, request: Request, response: Response) -> AuthSessionResponse:
    request.app.state.auth_rate_limiter.check(_client_key(request, "login"))
    try:
        email = normalize_email(payload.email)
    except DomainError:
        raise DomainError(
            code="VALIDATION_ERROR",
            message="Invalid email or password.",
            status_code=401,
        ) from None

    ws = request.app.state.workspace_store
    found = ws.get_user_credentials_by_email(email)
    if found is None or not verify_password(payload.password, found[1]):
        raise DomainError(
            code="VALIDATION_ERROR",
            message="Invalid email or password.",
            status_code=401,
        )
    user = found[0]
    ttl_hours = _session_ttl_hours()
    raw_token, csrf_token = ws.create_session(user.id, ttl_hours=ttl_hours)
    _set_session_cookie(response, raw_token, ttl_hours)
    ws.log_activity(user.id, "account", user.id, "login", {})
    return AuthSessionResponse(user=_to_public(user), csrf_token=csrf_token)


@router.post("/logout")
def logout(request: Request, response: Response) -> dict[str, str]:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    ws = request.app.state.workspace_store
    user = ws.get_user_by_session_token(token)
    ws.delete_session(token)
    if user is not None:
        ws.log_activity(user.id, "account", user.id, "logout", {})
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"status": "logged_out"}


@router.get("/me", response_model=AuthSessionResponse)
def me(request: Request) -> AuthSessionResponse:
    user = require_user(request)
    return AuthSessionResponse(user=_to_public(user), csrf_token=user.csrf_token)
