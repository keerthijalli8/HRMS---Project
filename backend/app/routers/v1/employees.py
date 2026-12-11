"""Employee directory and profile management endpoints."""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    HR_ROLES,
    AppError,
    CurrentUser,
    authenticate,
    require_roles,
    require_tenant_context,
)
from app.models.core import Employee, Organization, UserAccount

VALID_SYSTEM_ROLES = {
    "EMPLOYEE",
    "TEAM_LEAD",
    "MANAGER",
    "HR",
    "HR_ADMIN",
    "IT_ADMIN",
    "ADMIN",
    "SUPER_ADMIN",
}


def _normalize_system_role(raw_role: str | None, actor: CurrentUser) -> str:
    normalized = (raw_role or "").strip().upper()
    if normalized not in VALID_SYSTEM_ROLES:
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            f"Invalid system role '{raw_role}'. Must be one of: {', '.join(sorted(VALID_SYSTEM_ROLES))}.",
        )
    if normalized == "SUPER_ADMIN" and actor.role != "SUPER_ADMIN":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Only Super Admin can assign the platform role.",
            {"code": "PLATFORM_ROLE_REQUIRED"},
        )
    return normalized

router = APIRouter(prefix="/employees", tags=["Employees"])


class EmployeeCreate(BaseModel):
    id: str | None = None
    name: str = Field(..., min_length=1)
    workEmail: str = Field(..., min_length=3)
    department: str = Field(..., min_length=1)
    designation: str = Field(..., min_length=1)
    role: str = "EMPLOYEE"
    phone: str | None = None
    workMode: str = "office"
    joiningDate: str | None = None
    profile: dict[str, Any] | None = None


class EmployeeUpdate(BaseModel):
    name: str | None = None
    department: str | None = None
    designation: str | None = None
    role: str | None = None
    isActive: int | None = None
    phone: str | None = None
    workMode: str | None = None
    joiningDate: str | None = None
    profile: dict[str, Any] | None = None


def _serialize_employee(e: Employee) -> dict[str, Any]:
    return {
        "id": e.id,
        "name": e.name,
        "work_email": e.work_email,
        "department": e.department,
        "designation": e.designation,
        "role": e.role,
        "is_active": e.is_active,
        "face_enrolled": e.face_enrolled,
        "phone": e.phone,
        "work_mode": e.work_mode,
        "joining_date": e.joining_date,
        "profile": json.loads(e.profile_json or "{}"),
        "created_at": e.created_at,
    }


def _tenant_scope(user: CurrentUser) -> str | None:
    if user.role == "SUPER_ADMIN":
        return None
    return require_tenant_context(user).tenant_id


def _employee_for_user(db: Session, employee_id: str, user: CurrentUser) -> Employee | None:
    tenant_id = _tenant_scope(user)
    if tenant_id is None:
        return db.get(Employee, employee_id)

    return db.scalars(
        select(Employee)
        .join(Employee.organization)
        .where(
            Employee.id == employee_id,
            Organization.tenant_id == tenant_id,
        )
    ).first()


def _creation_organization_id(user: CurrentUser) -> str:
    require_tenant_context(user)
    if not user.organization_id or user.organization_status is None or user.tenant_status is None:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "An active organization and tenant are required to create employees.",
            {"code": "TENANT_CONTEXT_REQUIRED"},
        )
    if user.organization_status.strip().casefold() != "active":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Organization access is inactive.",
            {"code": "ORGANIZATION_INACTIVE"},
        )
    if user.tenant_status.strip().casefold() != "active":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Tenant access is inactive.",
            {"code": "TENANT_INACTIVE"},
        )
    return user.organization_id


@router.get("")
def list_employees(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    tenant_id = _tenant_scope(user)
    stmt = select(Employee)
    if tenant_id is not None:
        stmt = stmt.join(Employee.organization).where(Organization.tenant_id == tenant_id)
    rows = db.scalars(stmt.order_by(Employee.name.asc())).all()
    items = [_serialize_employee(e) for e in rows]
    return {"count": len(items), "data": items}


@router.get("/{employee_id}")
def get_employee(
    employee_id: str,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, employee_id, user)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee not found.")
    return {"success": True, "data": _serialize_employee(emp)}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_employee(
    payload: EmployeeCreate,
    user: CurrentUser = Depends(require_roles(*HR_ROLES, "IT_ADMIN")),
    db: Session = Depends(get_db),
):
    organization_id = _creation_organization_id(user)
    emp_id = (payload.id or f"EMP-{secrets.randbelow(8000) + 2000}").strip()
    emp = Employee(
        id=emp_id,
        name=payload.name.strip(),
        work_email=payload.workEmail.strip().lower(),
        department=payload.department.strip(),
        designation=payload.designation.strip(),
        role=_normalize_system_role(payload.role, user),
        phone=payload.phone,
        work_mode=payload.workMode.strip().lower(),
        joining_date=payload.joiningDate,
        profile_json=json.dumps(payload.profile or {}),
        is_active=1,
        face_enrolled=0,
        organization_id=organization_id,
    )
    db.add(emp)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_400_BAD_REQUEST, f"Employee already exists or invalid data: {exc.orig}")

    return {"success": True, "id": emp_id, "data": _serialize_employee(emp)}


@router.patch("/{employee_id}")
def update_employee(
    employee_id: str,
    payload: EmployeeUpdate,
    user: CurrentUser = Depends(require_roles(*HR_ROLES, "IT_ADMIN")),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, employee_id, user)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee not found.")

    if payload.name is not None:
        emp.name = payload.name.strip()
    if payload.department is not None:
        emp.department = payload.department.strip()
    if payload.designation is not None:
        emp.designation = payload.designation.strip()
    if payload.role is not None:
        normalized_role = _normalize_system_role(payload.role, user)
        emp.role = normalized_role
        user_account = db.scalars(
            select(UserAccount).where(UserAccount.employee_id == emp.id)
        ).first()
        if user_account:
            user_account.role = normalized_role
    if payload.isActive is not None:
        emp.is_active = 1 if payload.isActive else 0
    if payload.phone is not None:
        emp.phone = payload.phone.strip()
    if payload.workMode is not None:
        emp.work_mode = payload.workMode.strip().lower()
    if payload.joiningDate is not None:
        emp.joining_date = payload.joiningDate
    if payload.profile is not None:
        merged = json.loads(emp.profile_json or "{}")
        merged.update(payload.profile)
        emp.profile_json = json.dumps(merged)

    db.commit()
    return {"success": True, "id": emp.id, "data": _serialize_employee(emp)}


@router.delete("/{employee_id}")
def deactivate_employee(
    employee_id: str,
    user: CurrentUser = Depends(require_roles(*HR_ROLES, "IT_ADMIN")),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, employee_id, user)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee not found.")
    emp.is_active = 0
    db.commit()
    return {"success": True, "id": emp.id}
