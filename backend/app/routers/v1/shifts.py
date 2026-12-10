"""Shift templates and employee shift assignment endpoints."""

from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, HR_ROLES, authenticate, is_valid_iso_date, require_hr, today_ist
from app.models.core import Shift, ShiftAssignment

router = APIRouter(prefix="/shifts", tags=["Shifts"])


class ShiftCreate(BaseModel):
    name: str = Field(..., min_length=1)
    code: str = Field(..., min_length=1)
    startTime: str = Field(..., min_length=3)
    endTime: str = Field(..., min_length=3)
    graceMinutes: int = Field(default=15, ge=0, le=120)
    workMode: str = "Office"


class ShiftUpdate(BaseModel):
    name: str | None = None
    startTime: str | None = None
    endTime: str | None = None
    graceMinutes: int | None = None
    workMode: str | None = None
    isActive: int | None = None


class ShiftAssignPayload(BaseModel):
    employeeId: str = Field(..., min_length=1)
    shiftId: str = Field(..., min_length=1)
    effectiveDate: str | None = None


def _serialize_shift(s: Shift) -> dict:
    return {
        "id": s.id,
        "name": s.name,
        "code": s.code,
        "startTime": s.start_time,
        "endTime": s.end_time,
        "graceMinutes": s.grace_minutes,
        "workMode": s.work_mode,
        "isActive": bool(s.is_active),
        "createdAt": s.created_at,
    }


@router.get("")
def list_shifts(
    includeInactive: bool = Query(default=False),
    _user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    stmt = select(Shift)
    if not includeInactive:
        stmt = stmt.where(Shift.is_active == 1)
    rows = db.scalars(stmt.order_by(Shift.start_time.asc())).all()
    return {"count": len(rows), "data": [_serialize_shift(s) for s in rows]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_shift(
    payload: ShiftCreate,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    shift = Shift(
        id=f"SHF_{secrets.token_hex(4)}",
        name=payload.name.strip(),
        code=payload.code.strip().upper(),
        start_time=payload.startTime.strip(),
        end_time=payload.endTime.strip(),
        grace_minutes=payload.graceMinutes,
        work_mode=payload.workMode.strip(),
        is_active=1,
    )
    db.add(shift)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_400_BAD_REQUEST, f"Shift code already exists: {exc.orig}")
    return {"success": True, "id": shift.id, "data": _serialize_shift(shift)}


@router.patch("/{shift_id}")
def update_shift(
    shift_id: str,
    payload: ShiftUpdate,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    shift = db.get(Shift, shift_id)
    if not shift:
        raise AppError(status.HTTP_404_NOT_FOUND, "Shift not found.")
    if payload.name is not None:
        shift.name = payload.name.strip()
    if payload.startTime is not None:
        shift.start_time = payload.startTime.strip()
    if payload.endTime is not None:
        shift.end_time = payload.endTime.strip()
    if payload.graceMinutes is not None:
        shift.grace_minutes = payload.graceMinutes
    if payload.workMode is not None:
        shift.work_mode = payload.workMode.strip()
    if payload.isActive is not None:
        shift.is_active = 1 if payload.isActive else 0
    db.commit()
    return {"success": True, "data": _serialize_shift(shift)}


@router.get("/assignments")
def list_shift_assignments(
    employeeId: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    stmt = select(ShiftAssignment, Shift).join(Shift, ShiftAssignment.shift_id == Shift.id)
    if user.role.upper() in HR_ROLES:
        if employeeId:
            stmt = stmt.where(ShiftAssignment.employee_id == employeeId.strip())
    else:
        stmt = stmt.where(ShiftAssignment.employee_id == user.employee_id)

    rows = db.execute(stmt.order_by(ShiftAssignment.effective_date.desc())).all()
    data = [
        {
            "id": a.id,
            "employeeId": a.employee_id,
            "shiftId": a.shift_id,
            "effectiveDate": a.effective_date,
            "assignedBy": a.assigned_by,
            "shift": _serialize_shift(s),
            "createdAt": a.created_at,
        }
        for a, s in rows
    ]
    return {"count": len(data), "data": data}


@router.post("/assignments", status_code=status.HTTP_201_CREATED)
def assign_shift(
    payload: ShiftAssignPayload,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    shift = db.get(Shift, payload.shiftId)
    if not shift:
        raise AppError(status.HTTP_404_NOT_FOUND, "Shift not found.")
    effective = payload.effectiveDate or today_ist()
    if not is_valid_iso_date(effective):
        raise AppError(status.HTTP_400_BAD_REQUEST, "effectiveDate must be YYYY-MM-DD.")

    assignment = ShiftAssignment(
        id=f"SHFA_{secrets.token_hex(4)}",
        employee_id=payload.employeeId.strip(),
        shift_id=payload.shiftId,
        effective_date=effective,
        assigned_by=user.employee_id,
    )
    db.add(assignment)
    db.commit()
    return {"success": True, "id": assignment.id, "shift": _serialize_shift(shift)}


@router.delete("/{shift_id}")
def delete_shift(
    shift_id: str,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    shift = db.get(Shift, shift_id)
    if not shift:
        raise AppError(status.HTTP_404_NOT_FOUND, "Shift not found.")
    db.delete(shift)
    db.commit()
    return {"success": True, "id": shift_id}
