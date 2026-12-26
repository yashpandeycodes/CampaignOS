"""Secure password hashing (stdlib scrypt), opaque session tokens, and rate limiting."""

from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets
import threading
import time
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from backend.app.schemas.errors import DomainError

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_SCRYPT_N = 2**14
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_DKLEN = 32


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def normalize_email(email: str) -> str:
    cleaned = email.strip().lower()
    if not cleaned or len(cleaned) > 254 or not _EMAIL_RE.match(cleaned):
        raise DomainError(
            code="VALIDATION_ERROR",
            message="Please enter a valid email address.",
            status_code=422,
            details=[{"field": "email", "issue": "invalid_email"}],
        )
    return cleaned


def validate_password(password: str) -> None:
    if len(password) < 8 or len(password) > 128:
        raise DomainError(
            code="VALIDATION_ERROR",
            message="Password must be between 8 and 128 characters.",
            status_code=422,
            details=[{"field": "password", "issue": "password_length"}],
        )


def hash_password(password: str) -> str:
    """Hash a password using memory-hard stdlib scrypt (RFC 7914)."""
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=_SCRYPT_DKLEN,
    )
    salt_b64 = base64.b64encode(salt).decode("ascii")
    dk_b64 = base64.b64encode(derived).decode("ascii")
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${salt_b64}${dk_b64}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a stored scrypt hash in constant time."""
    try:
        algo, n_s, r_s, p_s, salt_b64, dk_b64 = stored_hash.split("$", 5)
        if algo != "scrypt":
            return False
        salt = base64.b64decode(salt_b64.encode("ascii"))
        expected = base64.b64decode(dk_b64.encode("ascii"))
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=int(n_s),
            r=int(r_s),
            p=int(p_s),
            dklen=len(expected),
        )
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def generate_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_csrf_token() -> str:
    return secrets.token_urlsafe(24)


def compute_expiry(ttl_hours: int) -> datetime:
    return utc_now() + timedelta(hours=max(1, ttl_hours))


@dataclass(frozen=True)
class AuthenticatedUser:
    id: str
    email: str
    display_name: str
    account_status: str
    created_at: str
    updated_at: str
    csrf_token: str | None = None


class AuthRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter for auth endpoints."""

    def __init__(self, max_requests: int = 20, window_seconds: int = 60) -> None:
        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._buckets: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self._window_seconds
        with self._lock:
            bucket = self._buckets.setdefault(key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self._max_requests:
                raise DomainError(
                    code="VALIDATION_ERROR",
                    message="Too many authentication attempts. Please try again shortly.",
                    status_code=429,
                    details=[{"retry_after_seconds": self._window_seconds}],
                )
            bucket.append(now)
