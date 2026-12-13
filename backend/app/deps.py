"""FastAPI dependencies for RBAC role checks and endpoint rate limiting."""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from fastapi import Depends, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, _canonical_role, authenticate
from app.services.permissions_service import has_effective_permission

# Simple sliding-window rate limiter state (per employee + IP)
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_RATE_LOCK = threading.Lock()


def reset_rate_limiter() -> None:
    """Clear in-memory rate-limit counters (useful in test suites)."""
    with _RATE_LOCK:
        _RATE_BUCKETS.clear()


def get_current_user(user: CurrentUser = Depends(authenticate)) -> CurrentUser:
    return user


def _normalize_required_role(role: str) -> str:
    upper = (role or "").strip().upper()
    if upper == "HR_ADMIN":
        return "HR"
    return _canonical_role(upper)


_READ_ONLY_METHODS = {"GET", "HEAD", "OPTIONS"}


def require_role(*allowed_roles: str):
    """Strict role guard dependency. e.g. require_role('ADMIN') or require_role('ADMIN', 'HR')."""
    normalized_allowed = {_normalize_required_role(r) for r in allowed_roles}

    def _dependency(request: Request, user: CurrentUser = Depends(authenticate)) -> CurrentUser:
        user_role = _normalize_required_role(user.role)
        if user_role not in normalized_allowed:
            raise AppError(
                status.HTTP_403_FORBIDDEN,
                f"Access denied. Required role: {', '.join(sorted(normalized_allowed))}.",
                code="FORBIDDEN",
            )
        if user.account_status != "ACTIVE" and request.method.upper() not in _READ_ONLY_METHODS:
            raise AppError(
                status.HTTP_403_FORBIDDEN,
                "Account access is currently restricted.",
                code=user.account_status or "ACCOUNT_RESTRICTED",
            )
        return user

    return _dependency


def assert_permission(
    db: Session,
    user: CurrentUser,
    module_name: str,
    action_name: str | None = None,
    *,
    allow_suspended_read: bool = False,
) -> CurrentUser:
    """Assert that the user has Admin-configured module/action access."""
    if user.account_status != "ACTIVE" and not (allow_suspended_read and user.can_login):
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Account access is currently restricted.",
            code=user.account_status or "ACCOUNT_RESTRICTED",
        )
    allowed, _effective = has_effective_permission(
        db,
        employee_id=user.employee_id,
        role=user.role,
        module_name=module_name,
        action_name=action_name,
    )
    if not allowed:
        target = f"{module_name} -> {action_name}" if action_name else module_name
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            f"Access denied by organization permission policy: missing '{target}' permission.",
            code="PERMISSION_DENIED",
        )
    return user


def require_permission(module_name: str, action_name: str | None = None):
    """FastAPI dependency enforcing Admin-managed Role/User permissions from PostgreSQL."""

    def _dependency(
        request: Request,
        user: CurrentUser = Depends(authenticate),
        db: Session = Depends(get_db),
    ) -> CurrentUser:
        return assert_permission(
            db,
            user,
            module_name,
            action_name,
            allow_suspended_read=request.method.upper() in _READ_ONLY_METHODS,
        )

    return _dependency


def rate_limit_checkin(
    request: Request,
    user: CurrentUser = Depends(authenticate),
    max_requests: int = 20,
    window_seconds: int = 60,
) -> CurrentUser:
    """Rate limit attendance check-in attempts per employee + client IP."""
    client_ip = request.client.host if request.client else "unknown"
    key = f"{user.employee_id}:{client_ip}"
    now = time.monotonic()
    cutoff = now - window_seconds

    with _RATE_LOCK:
        bucket = _RATE_BUCKETS[key]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= max_requests:
            raise AppError(
                status.HTTP_429_TOO_MANY_REQUESTS,
                "Too many check-in attempts. Please wait a moment before trying again.",
                code="RATE_LIMITED",
            )
        bucket.append(now)
    return user
