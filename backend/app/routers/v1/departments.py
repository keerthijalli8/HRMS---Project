"""Department management endpoints."""

from __future__ import annotations

import json
import secrets

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, authenticate, require_hr, require_verified_tenant_context, resolve_employee_tenant_context
from app.deps import require_permission
from app.models.core import Department, Employee, Organization

router = APIRouter(prefix="/departments", tags=["Departments"])


class DepartmentCreate(BaseModel):
    name: str = Field(..., min_length=1)
    code: str = Field(..., min_length=1)
    headName: str | None = None
    description: str | None = None
    status: str = "Active"
    managerId: str | None = None


class DepartmentUpdate(BaseModel):
    name: str | None = None
    headName: str | None = None
    description: str | None = None
    status: str | None = None
    managerId: str | None = None


def _serialize_dept(d: Department, employee_count: int = 0) -> dict:
    return {
        "id": d.id,
        "name": d.name,
        "code": d.code,
        "head_name": d.head_name,
        "description": d.description,
        "status": d.status,
        "manager_id": d.manager_id,
        "employee_count": employee_count,
        "employeeCount": employee_count,
        "created_at": d.created_at,
    }


@router.get("")
def list_departments(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    tenant_id = require_verified_tenant_context(db, user)
    rows = db.scalars(
        select(Department)
        .where(Department.tenant_id == tenant_id)
        .order_by(Department.name.asc())
    ).all()
    employees = db.scalars(
        select(Employee)
        .join(Organization, Employee.organization_id == Organization.id)
        .where(Organization.tenant_id == tenant_id)
    ).all()
    counts: dict[str, int] = {}
    for emp in employees:
        key = (emp.department or "").strip().lower()
        if key:
            counts[key] = counts.get(key, 0) + 1
    items = [_serialize_dept(d, counts.get(d.name.strip().lower(), 0)) for d in rows]
    return {"count": len(items), "data": items}


def _classify_role_bucket(role: str | None) -> str:
    r = (role or "EMPLOYEE").strip().upper()
    if r == "MANAGER":
        return "managers"
    if r == "TEAM_LEAD":
        return "teamLeads"
    if r in {"HR", "HR_ADMIN"}:
        return "hr"
    if r == "EMPLOYEE":
        return "employees"
    return "other"


@router.get("/{dept_id}")
def get_department_detail(
    dept_id: str,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    dept = db.get(Department, dept_id)
    if dept and dept.tenant_id != tenant_id:
        dept = None
    if not dept:
        dept = db.scalars(
            select(Department).where(
                Department.tenant_id == tenant_id,
                Department.name.ilike(dept_id.strip()),
            )
        ).first()
    if not dept:
        raise AppError(status.HTTP_404_NOT_FOUND, "Department not found.")
    employees = db.scalars(
        select(Employee)
        .join(Organization, Employee.organization_id == Organization.id)
        .where(
            Organization.tenant_id == tenant_id,
            Employee.department.ilike(dept.name.strip()),
        )
        .order_by(Employee.name.asc())
    ).all()
    designations: dict[str, int] = {}
    role_counts = {
        "managers": 0,
        "teamLeads": 0,
        "hr": 0,
        "employees": 0,
        "other": 0,
    }
    emp_list = []
    for emp in employees:
        desig = (emp.designation or "Employee").strip()
        designations[desig] = designations.get(desig, 0) + 1
        bucket = _classify_role_bucket(emp.role)
        role_counts[bucket] += 1
        profile = {}
        try:
            profile = json.loads(emp.profile_json or "{}")
            if not isinstance(profile, dict):
                profile = {}
        except Exception:
            profile = {}
        location = (
            profile.get("location")
            or profile.get("workLocation")
            or profile.get("officeLocation")
            or emp.work_mode
            or ""
        )
        reporting_manager = (
            profile.get("reportingManager")
            or profile.get("managerName")
            or profile.get("manager")
            or ""
        )
        emp_list.append(
            {
                "id": emp.id,
                "name": emp.name,
                "workEmail": emp.work_email,
                "phone": emp.phone or "",
                "department": emp.department,
                "designation": emp.designation,
                "role": emp.role,
                "workMode": emp.work_mode,
                "location": location,
                "reportingManager": reporting_manager,
                "reportingManagerId": profile.get("reportingManagerId") or profile.get("managerId") or "",
                "isActive": bool(emp.is_active),
                "status": "Active" if emp.is_active else "Inactive",
            }
        )
    return {
        "success": True,
        "data": {
            **_serialize_dept(dept, len(emp_list)),
            "roleCounts": role_counts,
            "employees": emp_list,
            "designations": [{"title": k, "count": v} for k, v in sorted(designations.items())],
        },
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_department(
    payload: DepartmentCreate,
    user: CurrentUser = Depends(require_permission("Departments", "Create Department")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    if payload.managerId:
        mgr = db.get(Employee, payload.managerId.strip())
        _, mgr_tenant = resolve_employee_tenant_context(db, mgr) if mgr else (None, None)
        if not mgr or not mgr_tenant or mgr_tenant.id != tenant_id:
            raise AppError(status.HTTP_403_FORBIDDEN, "Manager does not belong to your organization.")
    dept_id = f"DEPT_{secrets.token_hex(4)}"
    dept = Department(
        id=dept_id,
        name=payload.name.strip(),
        code=payload.code.strip().upper(),
        head_name=payload.headName,
        description=payload.description,
        status=payload.status.strip() or "Active",
        manager_id=payload.managerId,
        tenant_id=tenant_id,
    )
    db.add(dept)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_400_BAD_REQUEST, f"Department already exists: {exc.orig}")
    return {"success": True, "id": dept_id, "data": _serialize_dept(dept)}


@router.patch("/{dept_id}")
def update_department(
    dept_id: str,
    payload: DepartmentUpdate,
    user: CurrentUser = Depends(require_permission("Departments", "Edit Department")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    dept = db.get(Department, dept_id)
    if not dept or dept.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Department not found.")
    if payload.managerId is not None and payload.managerId:
        mgr = db.get(Employee, payload.managerId.strip())
        _, mgr_tenant = resolve_employee_tenant_context(db, mgr) if mgr else (None, None)
        if not mgr or not mgr_tenant or mgr_tenant.id != tenant_id:
            raise AppError(status.HTTP_403_FORBIDDEN, "Manager does not belong to your organization.")
    if payload.name is not None:
        dept.name = payload.name.strip()
    if payload.headName is not None:
        dept.head_name = payload.headName
    if payload.description is not None:
        dept.description = payload.description
    if payload.status is not None:
        dept.status = payload.status.strip()
    if payload.managerId is not None:
        dept.manager_id = payload.managerId
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_409_CONFLICT, "A department with those details already exists.") from exc
    return {"success": True, "id": dept.id, "data": _serialize_dept(dept)}


@router.delete("/{dept_id}")
def delete_department(
    dept_id: str,
    user: CurrentUser = Depends(require_permission("Departments", "Delete Department")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    dept = db.get(Department, dept_id)
    if not dept or dept.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Department not found.")
    db.delete(dept)
    db.commit()
    return {"success": True, "id": dept_id}
