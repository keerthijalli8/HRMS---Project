"""Department management endpoints."""

from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, authenticate, require_hr
from app.deps import require_permission
from app.models.core import Department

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


def _serialize_dept(d: Department) -> dict:
    return {
        "id": d.id,
        "name": d.name,
        "code": d.code,
        "head_name": d.head_name,
        "description": d.description,
        "status": d.status,
        "manager_id": d.manager_id,
        "created_at": d.created_at,
    }


@router.get("")
def list_departments(_user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(select(Department).order_by(Department.name.asc())).all()
    items = [_serialize_dept(d) for d in rows]
    return {"count": len(items), "data": items}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_department(
    payload: DepartmentCreate,
    _user: CurrentUser = Depends(require_permission("Departments", "Create Department")),
    db: Session = Depends(get_db),
):
    dept_id = f"DEPT_{secrets.token_hex(4)}"
    dept = Department(
        id=dept_id,
        name=payload.name.strip(),
        code=payload.code.strip().upper(),
        head_name=payload.headName,
        description=payload.description,
        status=payload.status.strip() or "Active",
        manager_id=payload.managerId,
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
    _user: CurrentUser = Depends(require_permission("Departments", "Edit Department")),
    db: Session = Depends(get_db),
):
    dept = db.get(Department, dept_id)
    if not dept:
        raise AppError(status.HTTP_404_NOT_FOUND, "Department not found.")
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
    db.commit()
    return {"success": True, "id": dept.id, "data": _serialize_dept(dept)}


@router.delete("/{dept_id}")
def delete_department(
    dept_id: str,
    _user: CurrentUser = Depends(require_permission("Departments", "Delete Department")),
    db: Session = Depends(get_db),
):
    dept = db.get(Department, dept_id)
    if not dept:
        raise AppError(status.HTTP_404_NOT_FOUND, "Department not found.")
    db.delete(dept)
    db.commit()
    return {"success": True, "id": dept_id}
