"""Authentication, session profile, and account access endpoints."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from typing import Any

import jwt
from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import apply_pg_rls_context, bind_tenant_context, get_db
from app.core.security import (
    AppError,
    CurrentUser,
    authenticate,
    ensure_tenant_access,
    get_employee_access_status,
    hash_pbkdf2_password,
    issue_access_token,
    issue_refresh_token,
    resolve_employee_tenant_context,
    revoke_employee_sessions,
    verify_pbkdf2_password,
)
from app.models.core import Employee, UserAccount, UserSession

router = APIRouter(prefix="/auth", tags=["Auth & Access"])


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=1, examples=["admin@company.in"])
    password: str = Field(..., min_length=1, examples=["Admin@123"])


class RefreshRequest(BaseModel):
    refreshToken: str = Field(..., min_length=10)


class LogoutRequest(BaseModel):
    refreshToken: str | None = None
    allDevices: bool = False


class ProfileUpdateRequest(BaseModel):
    name: str | None = None
    phone: str | None = None
    profile: dict[str, Any] | None = None


class ChangePasswordRequest(BaseModel):
    currentPassword: str = Field(..., min_length=1, max_length=256)
    newPassword: str = Field(..., min_length=8, max_length=128)


class RevokeOtherSessionsRequest(BaseModel):
    refreshToken: str | None = None


def _build_auth_user_payload(
    *,
    user_id: str | None,
    employee_id: str,
    email: str,
    role: str,
    emp: Employee | None,
    account_status: str = "ACTIVE",
    can_check_in: bool = True,
    can_check_out: bool = True,
) -> dict[str, Any]:
    """Serialize an authenticated user with complete employee identity and profile fields."""
    try:
        profile_data = json.loads((emp.profile_json if emp else None) or "{}")
        if not isinstance(profile_data, dict):
            profile_data = {}
    except Exception:
        profile_data = {}

    resolved_name = (emp.name.strip() if emp and getattr(emp, "name", None) else "") or email
    resolved_role = (emp.role if emp and getattr(emp, "role", None) else None) or role
    return {
        "id": user_id,
        "employeeId": employee_id,
        "name": resolved_name,
        "email": email,
        "role": resolved_role,
        "department": emp.department if emp else None,
        "designation": emp.designation if emp else None,
        "phone": emp.phone if emp else None,
        "profile": profile_data,
        "accountStatus": account_status,
        "canCheckIn": can_check_in,
        "canCheckOut": can_check_out,
    }


@router.post("/login")
def swagger_login(payload: LoginRequest, db: Session = Depends(get_db)):
    """Sign in with Email or Employee ID + Password to obtain a Bearer token for Swagger UI & APIs."""
    ident = payload.identifier.strip().lower()
    user = None
    bind = db.get_bind() if hasattr(db, "get_bind") else None
    if bind is not None and bind.dialect.name == "postgresql":
        try:
            row = db.execute(
                text(
                    "SELECT id, employee_id, email, password_hash, role, is_locked "
                    "FROM security.resolve_login_account(:ident)"
                ),
                {"ident": ident},
            ).mappings().first()
            if row:
                user = UserAccount(
                    id=row["id"],
                    employee_id=row["employee_id"],
                    email=row["email"],
                    password_hash=row["password_hash"],
                    role=row["role"],
                    is_locked=row["is_locked"],
                )
        except Exception:
            db.rollback()
    if user is None:
        user = db.scalars(
            select(UserAccount).where(
                or_(
                    func.lower(func.trim(UserAccount.email)) == ident,
                    func.lower(func.trim(UserAccount.employee_id)) == ident,
                )
            )
        ).first()
    if user is None:
        matched_emp = db.scalars(
            select(Employee).where(func.lower(func.trim(Employee.work_email)) == ident)
        ).first()
        if matched_emp:
            user = db.scalars(
                select(UserAccount).where(UserAccount.employee_id == matched_emp.id)
            ).first()

    if not user or not verify_pbkdf2_password(payload.password, user.password_hash):
        raise AppError(status.HTTP_401_UNAUTHORIZED, "Invalid credentials.")

    if user.is_locked:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Your account is locked. Contact the administration.",
            {"code": "ACCOUNT_LOCKED"},
        )

    if hasattr(db, "info"):
        bind_tenant_context(db, user.id)
    apply_pg_rls_context(db, user.id)
    employee = db.get(Employee, user.employee_id)
    if not employee:
        if settings.is_postgres:
            raise AppError(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                "Database row-level security blocked employee lookup. Configure TENANT_CONTEXT_SECRET or database RLS permissions.",
                {"code": "RLS_CONTEXT_REQUIRED"},
            )
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Employee account could not be verified.",
            {"code": "EMPLOYEE_NOT_FOUND"},
        )
    organization, tenant = resolve_employee_tenant_context(db, employee)
    ensure_tenant_access(employee.role, organization, tenant, db)

    access = get_employee_access_status(db, user.employee_id)
    if not access["canLogin"]:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            access.get("reason") or "Account access is restricted.",
            extra={"access": access},
            code=access.get("status") or "ACCOUNT_RESTRICTED",
        )

    emp = db.get(Employee, user.employee_id)
    if (
        emp
        and (getattr(emp, "employment_status", "ACTIVE") or "ACTIVE").upper() == "TERMINATED"
        and getattr(emp, "termination_type", None) == "MISCONDUCT"
    ):
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Access blocked due to misconduct termination.",
            code="TERMINATED",
        )

    effective_emp = emp or employee
    effective_role = (effective_emp.role if effective_emp and getattr(effective_emp, "role", None) else None) or user.role
    tv = int(getattr(effective_emp, "token_version", 0) or 0) if effective_emp else 0
    token = issue_access_token(user.id, user.employee_id, user.email, effective_role, token_version=tv)
    response: dict[str, Any] = {
        "success": True,
        "accessToken": token,
        "tokenType": "bearer",
        "user": _build_auth_user_payload(
            user_id=user.id,
            employee_id=user.employee_id,
            email=user.email,
            role=effective_role,
            emp=effective_emp,
            account_status=access.get("status") or "ACTIVE",
            can_check_in=bool(access.get("canCheckIn", True)),
            can_check_out=bool(access.get("canCheckOut", True)),
        ),
    }
    if hasattr(db, "add") and hasattr(db, "commit"):
        response["refreshToken"] = issue_refresh_token(
            db, user.id, user.employee_id, user.email, effective_role, token_version=tv
        )
        db.commit()
    return response


@router.post("/refresh")
def refresh_access_token(payload: RefreshRequest, db: Session = Depends(get_db)):
    """Exchange a valid unrevoked refresh token for a fresh access token."""
    try:
        decoded = jwt.decode(
            payload.refreshToken.strip(),
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
        )
    except jwt.PyJWTError:
        raise AppError(status.HTTP_401_UNAUTHORIZED, "Invalid or expired refresh token.", code="INVALID_REFRESH_TOKEN")

    if decoded.get("type") != "refresh" or not decoded.get("jti"):
        raise AppError(status.HTTP_401_UNAUTHORIZED, "Invalid refresh token.", code="INVALID_REFRESH_TOKEN")

    if isinstance(decoded.get("userId"), str) and decoded["userId"].strip() and hasattr(db, "info"):
        bind_tenant_context(db, decoded["userId"].strip())

    session_row = db.scalars(
        select(UserSession).where(UserSession.refresh_token_jti == decoded["jti"])
    ).first()
    if not session_row or session_row.revoked_at is not None:
        raise AppError(status.HTTP_401_UNAUTHORIZED, "Refresh session has been revoked.", code="SESSION_REVOKED")

    now_utc = datetime.now(timezone.utc)
    if session_row.expires_at is not None:
        exp_dt = session_row.expires_at
        if exp_dt.tzinfo is None:
            exp_dt = exp_dt.replace(tzinfo=timezone.utc)
        if exp_dt <= now_utc:
            raise AppError(status.HTTP_401_UNAUTHORIZED, "Refresh session has expired.", code="SESSION_EXPIRED")

    emp = db.get(Employee, decoded.get("employeeId"))
    if not emp:
        raise AppError(status.HTTP_403_FORBIDDEN, "Employee account not found.", code="EMPLOYEE_NOT_FOUND")

    access = get_employee_access_status(db, emp.id)
    if not access["canLogin"]:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            access.get("reason") or "Account access is restricted.",
            extra={"access": access},
            code=access.get("status") or "ACCOUNT_RESTRICTED",
        )

    tv = int(getattr(emp, "token_version", 0) or 0)
    if decoded.get("tv") is None or int(decoded["tv"]) != tv:
        raise AppError(status.HTTP_401_UNAUTHORIZED, "Session invalidated.", code="TOKEN_REVOKED")

    session_row.revoked_at = now_utc
    new_access = issue_access_token(decoded.get("userId"), emp.id, emp.work_email, emp.role, token_version=tv)
    new_refresh = issue_refresh_token(db, decoded.get("userId") or "", emp.id, emp.work_email, emp.role, token_version=tv)
    db.commit()
    return {"success": True, "accessToken": new_access, "refreshToken": new_refresh, "tokenType": "bearer"}


@router.post("/logout")
def logout_session(
    payload: LogoutRequest | None = None,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    """Revoke server-side session(s) and invalidate active access tokens."""
    now_utc = datetime.now(timezone.utc)
    if payload and payload.refreshToken and not payload.allDevices:
        try:
            decoded = jwt.decode(
                payload.refreshToken.strip(),
                settings.jwt_secret,
                algorithms=[settings.jwt_algorithm],
            )
            jti = decoded.get("jti")
            if jti:
                sess = db.scalars(
                    select(UserSession).where(
                        UserSession.refresh_token_jti == jti,
                        UserSession.employee_id == user.employee_id,
                    )
                ).first()
                if sess and sess.revoked_at is None:
                    sess.revoked_at = now_utc
        except jwt.PyJWTError:
            pass
        emp = db.get(Employee, user.employee_id)
        if emp:
            emp.token_version = int(getattr(emp, "token_version", 0) or 0) + 1
    else:
        revoke_employee_sessions(db, user.employee_id, bump_token_version=True)
    db.commit()
    return {"success": True, "message": "Signed out successfully."}


@router.delete("/sessions/{session_id}")
def revoke_single_session(
    session_id: int,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    """Revoke a specific refresh session owned by the authenticated user."""
    sess = db.get(UserSession, session_id)
    if not sess or sess.employee_id != user.employee_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Session not found.")
    if sess.revoked_at is None:
        sess.revoked_at = datetime.now(timezone.utc)
        db.commit()
    return {"success": True, "id": session_id}


@router.get("/me")
def get_me(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    emp = db.get(Employee, user.employee_id)
    return {
        "success": True,
        "user": _build_auth_user_payload(
            user_id=user.id,
            employee_id=user.employee_id,
            email=user.email,
            role=user.role,
            emp=emp,
            account_status=user.account_status,
            can_check_in=user.can_check_in,
            can_check_out=user.can_check_out,
        ),
    }


@router.put("/profile")
def update_my_profile(
    payload: ProfileUpdateRequest,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    emp = db.get(Employee, user.employee_id)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee profile not found.")
    if payload.name is not None and payload.name.strip():
        emp.name = payload.name.strip()
    if payload.phone is not None:
        emp.phone = payload.phone.strip()
    if payload.profile is not None:
        current_profile = json.loads(emp.profile_json or "{}")
        current_profile.update(payload.profile)
        emp.profile_json = json.dumps(current_profile)
    db.commit()
    return {
        "success": True,
        "user": {
            "employeeId": emp.id,
            "name": emp.name,
            "phone": emp.phone,
            "profile": json.loads(emp.profile_json or "{}"),
        },
    }


@router.get("/access-status")
def get_my_access_status(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    return {"success": True, "data": get_employee_access_status(db, user.employee_id)}


@router.post("/change-password")
def change_my_password(
    payload: ChangePasswordRequest,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    if not user.can_login:
        raise AppError(status.HTTP_403_FORBIDDEN, "Account access is restricted.")

    account = db.scalars(
        select(UserAccount)
        .where(
            UserAccount.id == user.id,
            UserAccount.employee_id == user.employee_id,
        )
        .with_for_update()
    ).first()
    if not account or account.is_locked:
        raise AppError(status.HTTP_403_FORBIDDEN, "Account is unavailable.")
    if not verify_pbkdf2_password(payload.currentPassword, account.password_hash):
        raise AppError(status.HTTP_400_BAD_REQUEST, "Current password is incorrect.")

    password = payload.newPassword
    if password == payload.currentPassword:
        raise AppError(status.HTTP_400_BAD_REQUEST, "New password must be different from current password.")
    if not (
        any(c.isupper() for c in password)
        and any(c.isdigit() for c in password)
        and any(not c.isalnum() and not c.isspace() for c in password)
    ):
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            "Password must contain an uppercase letter, number and special character.",
        )

    account.password_hash = hash_pbkdf2_password(password)
    revoke_employee_sessions(db, user.employee_id, bump_token_version=True)
    emp = db.get(Employee, user.employee_id)
    tv = int(getattr(emp, "token_version", 0) or 0) if emp else 0
    new_access = issue_access_token(
        user.id, user.employee_id, user.email, emp.role if emp else user.role, token_version=tv
    )
    new_refresh = issue_refresh_token(
        db, user.id, user.employee_id, user.email, emp.role if emp else user.role, token_version=tv
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise AppError(status.HTTP_500_INTERNAL_SERVER_ERROR, "Unable to save password. Please try again.")
    return {
        "success": True,
        "message": "Password updated successfully.",
        "accessToken": new_access,
        "refreshToken": new_refresh,
    }


@router.get("/sessions")
def list_my_sessions(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    now_utc = datetime.now(timezone.utc)
    rows = db.scalars(
        select(UserSession)
        .where(
            UserSession.employee_id == user.employee_id,
            UserSession.revoked_at.is_(None),
        )
        .order_by(UserSession.created_at.desc())
    ).all()
    active_rows = []
    for s in rows:
        exp_dt = s.expires_at
        if exp_dt is not None:
            if exp_dt.tzinfo is None:
                exp_dt = exp_dt.replace(tzinfo=timezone.utc)
            if exp_dt <= now_utc:
                continue
        active_rows.append(s)
    items = [
        {
            "id": s.id,
            "device": f"Web Session ({str(s.id)[-6:]})",
            "ip": "Authenticated Session",
            "lastActive": str(s.created_at),
            "createdAt": s.created_at.isoformat() if s.created_at else None,
            "expiresAt": s.expires_at.isoformat() if s.expires_at else None,
            "current": idx == 0,
        }
        for idx, s in enumerate(active_rows)
    ]
    return {"count": len(items), "data": items}


@router.post("/sessions/{session_id}/revoke")
def revoke_my_session(
    session_id: str,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    try:
        parsed_id: Any = int(session_id)
    except ValueError:
        parsed_id = session_id
    sess = db.get(UserSession, parsed_id)
    if not sess or sess.employee_id != user.employee_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Session not found.")
    sess.revoked_at = datetime.now(timezone.utc)
    db.commit()
    return {"success": True, "id": sess.id}


@router.post("/sessions/revoke-others")
def revoke_other_my_sessions(
    payload: RevokeOtherSessionsRequest | None = None,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    keep_jti = None
    if payload and payload.refreshToken:
        try:
            decoded = jwt.decode(
                payload.refreshToken.strip(),
                settings.jwt_secret,
                algorithms=[settings.jwt_algorithm],
            )
            keep_jti = decoded.get("jti")
        except jwt.PyJWTError:
            keep_jti = None
    rows = db.scalars(
        select(UserSession).where(
            UserSession.employee_id == user.employee_id,
            UserSession.revoked_at.is_(None),
        )
    ).all()
    now_utc = datetime.now(timezone.utc)
    revoked_count = 0
    for s in rows:
        if keep_jti and s.refresh_token_jti == keep_jti:
            continue
        s.revoked_at = now_utc
        revoked_count += 1
    db.commit()
    return {"success": True, "revokedCount": revoked_count}
