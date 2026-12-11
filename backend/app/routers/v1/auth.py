"""Authentication, session profile, and account access endpoints."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    AppError,
    CurrentUser,
    authenticate,
    ensure_tenant_access,
    get_employee_access_status,
    issue_access_token,
    resolve_employee_tenant_context,
    verify_pbkdf2_password,
)
from app.models.core import Employee, UserAccount

router = APIRouter(prefix="/auth", tags=["Auth & Access"])


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=1, examples=["sa@company.in"])
    password: str = Field(..., min_length=1, examples=["Super@123"])


class ProfileUpdateRequest(BaseModel):
    name: str | None = None
    phone: str | None = None
    profile: dict[str, Any] | None = None


@router.post("/login")
def swagger_login(payload: LoginRequest, db: Session = Depends(get_db)):
    """Sign in with Email or Employee ID + Password to obtain a Bearer token for Swagger UI & APIs."""
    ident = payload.identifier.strip().lower()
    user = db.scalars(
        select(UserAccount).where(
            or_(
                func.lower(UserAccount.email) == ident,
                func.lower(UserAccount.employee_id) == ident,
            )
        )
    ).first()

    if not user or not verify_pbkdf2_password(payload.password, user.password_hash):
        raise AppError(status.HTTP_401_UNAUTHORIZED, "Invalid credentials.")

    if user.is_locked:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Your account is locked. Contact the administration.",
            {"code": "ACCOUNT_LOCKED"},
        )

    employee = db.get(Employee, user.employee_id)
    if not employee:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Employee account could not be verified.",
            {"code": "EMPLOYEE_NOT_FOUND"},
        )
    organization, tenant = resolve_employee_tenant_context(db, employee)
    ensure_tenant_access(employee.role, organization, tenant)

    access = get_employee_access_status(db, user.employee_id)
    if not access["canLogin"]:
        raise AppError(status.HTTP_403_FORBIDDEN, "Account access is restricted.", {"access": access})

    token = issue_access_token(user.id, user.employee_id, user.email, user.role)
    return {
        "success": True,
        "accessToken": token,
        "tokenType": "bearer",
        "user": {
            "id": user.id,
            "employeeId": user.employee_id,
            "email": user.email,
            "role": user.role,
        },
    }


@router.get("/me")
def get_me(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    emp = db.get(Employee, user.employee_id)
    return {
        "success": True,
        "user": {
            "id": user.id,
            "employeeId": user.employee_id,
            "name": emp.name if emp else user.email,
            "email": user.email,
            "role": user.role,
            "department": emp.department if emp else None,
            "designation": emp.designation if emp else None,
            "phone": emp.phone if emp else None,
            "profile": json.loads((emp.profile_json if emp else None) or "{}"),
            "accountStatus": user.account_status,
            "canCheckIn": user.can_check_in,
            "canCheckOut": user.can_check_out,
        },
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
