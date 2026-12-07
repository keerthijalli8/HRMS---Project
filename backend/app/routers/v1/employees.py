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
from app.core.security import HR_ROLES, AppError, CurrentUser, authenticate, require_hr, require_roles
from app.models.core import Employee, UserAccount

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


def _normalize_system_role(raw_role: str | None) -> str:
    normalized = (raw_role or "").strip().upper()
    if normalized not in VALID_SYSTEM_ROLES:
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            f"Invalid system role '{raw_role}'. Must be one of: {', '.join(sorted(VALID_SYSTEM_ROLES))}.",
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


@router.get("")
def list_employees(_user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(select(Employee).order_by(Employee.name.asc())).all()
    items = [_serialize_employee(e) for e in rows]
    return {"count": len(items), "data": items}


@router.get("/{employee_id}")
def get_employee(
    employee_id: str,
    _user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    emp = db.get(Employee, employee_id)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee not found.")
    return {"success": True, "data": _serialize_employee(emp)}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_employee(
    payload: EmployeeCreate,
    _user: CurrentUser = Depends(require_roles(*HR_ROLES, "IT_ADMIN")),
    db: Session = Depends(get_db),
):
    emp_id = (payload.id or f"EMP-{secrets.randbelow(8000) + 2000}").strip()
    emp = Employee(
        id=emp_id,
        name=payload.name.strip(),
        work_email=payload.workEmail.strip().lower(),
        department=payload.department.strip(),
        designation=payload.designation.strip(),
        role=_normalize_system_role(payload.role),
        phone=payload.phone,
        work_mode=payload.workMode.strip().lower(),
        joining_date=payload.joiningDate,
        profile_json=json.dumps(payload.profile or {}),
        is_active=1,
        face_enrolled=0,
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
    _user: CurrentUser = Depends(require_roles(*HR_ROLES, "IT_ADMIN")),
    db: Session = Depends(get_db),
):
    emp = db.get(Employee, employee_id)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee not found.")

    if payload.name is not None:
        emp.name = payload.name.strip()
    if payload.department is not None:
        emp.department = payload.department.strip()
    if payload.designation is not None:
        emp.designation = payload.designation.strip()
    if payload.role is not None:
        normalized_role = _normalize_system_role(payload.role)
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
    _user: CurrentUser = Depends(require_roles(*HR_ROLES, "IT_ADMIN")),
    db: Session = Depends(get_db),
):
    emp = db.get(Employee, employee_id)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee not found.")
    emp.is_active = 0
    db.commit()
    return {"success": True, "id": emp.id}
