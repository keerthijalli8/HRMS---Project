"""Attendance logs, punch-in/punch-out, and regularization endpoints."""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, HR_ROLES, IST, LEADERSHIP_ROLES, authenticate, is_valid_iso_date, require_hr, require_leadership, today_ist
from app.models.core import AttendanceRecord, AttendanceRegularization, Employee

router = APIRouter(prefix="/attendance", tags=["Attendance & Regularization"])


def _now_time_str() -> str:
    return datetime.now(IST).strftime("%I:%M %p")


class PunchPayload(BaseModel):
    workDate: str | None = None
    workMode: str = "office"
    location: dict[str, Any] | None = None
    notes: str | None = None
    breakMinutes: int = 0


class RegularizationCreate(BaseModel):
    workDate: str = Field(..., min_length=8)
    issueType: str = Field(..., min_length=1)
    correctedCheckIn: str | None = None
    correctedCheckOut: str | None = None
    reason: str = Field(..., min_xlength=2)


class RegularizationReview(BaseModel):
    status: str = Field(..., min_length=3)
    comment: str | None = None


def _serialize_attendance(r: AttendanceRecord) -> dict[str, Any]:
    return {
        "id": r.id,
        "employeeId": r.employee_id,
        "workDate": r.work_date,
        "checkIn": r.check_in,
        "checkOut": r.check_out,
        "workMode": r.work_mode,
        "status": r.status,
        "notes": r.notes,
        "breakMinutes": r.break_minutes,
        "location": json.loads(r.location_json or "{}"),
        "createdAt": r.created_at,
    }


def _serialize_reg(r: AttendanceRegularization) -> dict[str, Any]:
    return {
        "id": r.id,
        "employeeId": r.employee_id,
        "workDate": r.work_date,
        "date": r.work_date,
        "issueType": r.issue_type,
        "correctedCheckIn": r.corrected_check_in,
        "correctedCheckOut": r.corrected_check_out,
        "reason": r.reason,
        "status": r.status,
        "reviewedBy": r.reviewed_by,
        "reviewComment": r.review_comment,
        "createdAt": r.created_at,
    }


@router.get("")
def list_attendance(
    employeeId: str | None = Query(default=None),
    fromDate: str | None = Query(default=None),
    toDate: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    requested_employee_id = (employeeId or "").strip()
    from_date = (fromDate or "").strip()
    to_date = (toDate or "").strip()

    if from_date and not is_valid_iso_date(from_date):
        raise AppError(status.HTTP_400_BAD_REQUEST, "fromDate must be YYYY-MM-DD.")
    if to_date and not is_valid_iso_date(to_date):
        raise AppError(status.HTTP_400_BAD_REQUEST, "toDate must be YYYY-MM-DD.")
    if from_date and to_date and from_date > to_date:
        raise AppError(status.HTTP_400_BAD_REQUEST, "fromDate cannot be after toDate.")

    is_hr = (user.role or "").strip().upper() in LEADERSHIP_ROLES and user.account_status == "ACTIVE"

    stmt = select(AttendanceRecord)
    if is_hr:
        if requested_employee_id:
            target_emp = db.scalars(
                select(Employee).where(func.lower(Employee.id) == requested_employee_id.lower())
            ).first()
            if not target_emp:
                raise AppError(
                    status.HTTP_404_NOT_FOUND,
                    f"Employee '{requested_employee_id}' not found.",
                )
            stmt = stmt.where(AttendanceRecord.employee_id == target_emp.id)
    else:
        if requested_employee_id and requested_employee_id.lower() != user.employee_id.lower():
            raise AppError(
                status.HTTP_403_FORBIDDEN,
                "Access denied. You can only view your own attendance records.",
            )
        stmt = stmt.where(AttendanceRecord.employee_id == user.employee_id)

    if from_date:
        stmt = stmt.where(AttendanceRecord.work_date >= from_date)
    if to_date:
        stmt = stmt.where(AttendanceRecord.work_date <= to_date)

    rows = db.scalars(
        stmt.order_by(AttendanceRecord.work_date.desc(), AttendanceRecord.created_at.desc())
    ).all()
    items = [_serialize_attendance(r) for r in rows]
    return {"count": len(items), "data": items}


@router.post("/punch-in", status_code=status.HTTP_201_CREATED)
def punch_in(
    payload: PunchPayload,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    if not user.can_check_in:
        raise AppError(status.HTTP_403_FORBIDDEN, "Check-in is restricted for your account.")

    work_date = payload.workDate or today_ist()
    if not is_valid_iso_date(work_date):
        raise AppError(status.HTTP_400_BAD_REQUEST, "workDate must be YYYY-MM-DD.")

    rec = db.scalars(
        select(AttendanceRecord).where(
            AttendanceRecord.employee_id == user.employee_id,
            AttendanceRecord.work_date == work_date,
        )
    ).first()

    now_time = _now_time_str()
    if rec:
        if not rec.check_in:
            rec.check_in = now_time
        rec.work_mode = payload.workMode or rec.work_mode
        if payload.location:
            rec.location_json = json.dumps(payload.location)
        if payload.notes is not None:
            rec.notes = payload.notes
    else:
        rec = AttendanceRecord(
            id=f"ATT_{secrets.token_hex(4)}",
            employee_id=user.employee_id,
            work_date=work_date,
            check_in=now_time,
            check_out=None,
            work_mode=payload.workMode,
            status="Present",
            notes=payload.notes,
            break_minutes=payload.breakMinutes,
            location_json=json.dumps(payload.location or {}),
        )
        db.add(rec)

    db.commit()
    return {"success": True, "data": _serialize_attendance(rec)}


@router.post("/punch-out")
def punch_out(
    payload: PunchPayload,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    if not user.can_check_out:
        raise AppError(status.HTTP_403_FORBIDDEN, "Check-out is restricted for your account.")

    work_date = payload.workDate or today_ist()
    rec = db.scalars(
        select(AttendanceRecord).where(
            AttendanceRecord.employee_id == user.employee_id,
            AttendanceRecord.work_date == work_date,
        )
    ).first()
    if not rec or not rec.check_in:
        raise AppError(status.HTTP_400_BAD_REQUEST, "No active check-in record found for this date.")

    rec.check_out = _now_time_str()
    rec.break_minutes = payload.breakMinutes or rec.break_minutes
    if payload.notes is not None:
        rec.notes = payload.notes
    db.commit()
    return {"success": True, "data": _serialize_attendance(rec)}


@router.get("/regularizations")
def list_regularizations(
    employeeId: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    requested_employee_id = (employeeId or "").strip()
    is_hr = (user.role or "").strip().upper() in LEADERSHIP_ROLES and user.account_status == "ACTIVE"

    stmt = select(AttendanceRegularization)
    if is_hr:
        if requested_employee_id:
            target_emp = db.scalars(
                select(Employee).where(func.lower(Employee.id) == requested_employee_id.lower())
            ).first()
            if not target_emp:
                raise AppError(
                    status.HTTP_404_NOT_FOUND,
                    f"Employee '{requested_employee_id}' not found.",
                )
            stmt = stmt.where(AttendanceRegularization.employee_id == target_emp.id)
    else:
        if requested_employee_id and requested_employee_id.lower() != user.employee_id.lower():
            raise AppError(
                status.HTTP_403_FORBIDDEN,
                "Access denied. You can only view your own regularization requests.",
            )
        stmt = stmt.where(AttendanceRegularization.employee_id == user.employee_id)
    rows = db.scalars(stmt.order_by(AttendanceRegularization.created_at.desc())).all()
    items = [_serialize_reg(r) for r in rows]
    return {"count": len(items), "data": items}


@router.post("/regularizations", status_code=status.HTTP_201_CREATED)
def submit_regularization(
    payload: RegularizationCreate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    if not is_valid_iso_date(payload.workDate):
        raise AppError(status.HTTP_400_BAD_REQUEST, "workDate must be YYYY-MM-DD.")

    reg = AttendanceRegularization(
        id=f"REG_{secrets.token_hex(4)}",
        employee_id=user.employee_id,
        work_date=payload.workDate,
        issue_type=payload.issueType.strip(),
        corrected_check_in=payload.correctedCheckIn,
        corrected_check_out=payload.correctedCheckOut,
        reason=payload.reason.strip(),
        status="Pending",
    )
    db.add(reg)
    db.commit()
    return {"success": True, "id": reg.id, "data": _serialize_reg(reg)}


@router.patch("/regularizations/{reg_id}")
def review_regularization(
    reg_id: str,
    payload: RegularizationReview,
    user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    reg = db.get(AttendanceRegularization, reg_id)
    if not reg:
        raise AppError(status.HTTP_404_NOT_FOUND, "Regularization request not found.")
    normalized_status = payload.status.strip().title()
    if normalized_status not in {"Approved", "Rejected"}:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Status must be Approved or Rejected.")

    reg.status = normalized_status
    reg.reviewed_by = user.employee_id
    reg.review_comment = payload.comment

    if normalized_status == "Approved":
        att = db.scalars(
            select(AttendanceRecord).where(
                AttendanceRecord.employee_id == reg.employee_id,
                AttendanceRecord.work_date == reg.work_date,
            )
        ).first()
        if att:
            if reg.corrected_check_in:
                att.check_in = reg.corrected_check_in
            if reg.corrected_check_out:
                att.check_out = reg.corrected_check_out
            att.status = "Present"
        else:
            db.add(
                AttendanceRecord(
                    id=f"ATT_{secrets.token_hex(4)}",
                    employee_id=reg.employee_id,
                    work_date=reg.work_date,
                    check_in=reg.corrected_check_in or "09:30 AM",
                    check_out=reg.corrected_check_out or "06:30 PM",
                    work_mode="office",
                    status="Present",
                    notes=f"Regularized: {reg.issue_type}",
                )
            )

    db.commit()
    return {"success": True, "id": reg.id, "data": _serialize_reg(reg)}
