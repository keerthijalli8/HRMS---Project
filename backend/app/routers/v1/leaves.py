"""Leave requests, leave balance ledger, and HR/Manager approval endpoints."""

from __future__ import annotations

import secrets
from datetime import datetime

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

import json
import uuid
from app.core.database import get_db
from app.core.security import AppError, CurrentUser, HR_ROLES, LEADERSHIP_ROLES, authenticate, is_valid_iso_date, require_hr, require_leadership
from app.models.core import Employee, LeaveRequest, NotificationItem

router = APIRouter(prefix="/leaves", tags=["Leaves"])

DEFAULT_QUOTAS = {"casual": 12.0, "sick": 10.0, "earned": 15.0}


class LeaveApplyPayload(BaseModel):
    employeeId: str | None = None
    leaveType: str = Field(..., min_length=2)
    startDate: str = Field(..., min_length=8)
    endDate: str = Field(..., min_length=8)
    days: float | None = None
    reason: str = Field(..., min_length=2)


class LeaveUpdatePayload(BaseModel):
    leaveType: str | None = None
    startDate: str | None = None
    endDate: str | None = None
    days: float | None = None
    reason: str | None = None
    status: str | None = None


class LeaveReviewPayload(BaseModel):
    status: str = Field(..., min_length=3)
    comment: str | None = None


def _bucket_for_type(leave_type: str) -> str:
    low = (leave_type or "").lower()
    if "sick" in low or "medical" in low:
        return "sick"
    if "earned" in low or "privilege" in low:
        return "earned"
    return "casual"


def _serialize_leave(r: LeaveRequest, emp_name: str | None = None, emp_dept: str | None = None) -> dict:
    return {
        "id": r.id,
        "employeeId": r.employee_id,
        "employeeName": emp_name or r.employee_id,
        "department": emp_dept or "",
        "leaveType": r.leave_type,
        "startDate": r.start_date,
        "fromDate": r.start_date,
        "endDate": r.end_date,
        "toDate": r.end_date,
        "days": r.days,
        "daysCount": r.days,
        "reason": r.reason or "",
        "appliedReason": r.reason or "",
        "status": r.status,
        "reviewedBy": r.reviewed_by,
        "reviewComment": r.review_comment,
        "createdAt": r.created_at,
        "submittedDate": (r.created_at or "")[:10],
    }


def _calculate_balances(db: Session, employee_id: str) -> dict:
    used = {"casual": 0.0, "sick": 0.0, "earned": 0.0}
    rows = db.scalars(
        select(LeaveRequest).where(
            LeaveRequest.employee_id == employee_id,
            LeaveRequest.status.in_(["Approved", "Pending"]),
        )
    ).all()
    for r in rows:
        bucket = _bucket_for_type(r.leave_type)
        used[bucket] += float(r.days or 0.0)

    casual_avail = max(0.0, DEFAULT_QUOTAS["casual"] - used["casual"])
    sick_avail = max(0.0, DEFAULT_QUOTAS["sick"] - used["sick"])
    earned_avail = max(0.0, DEFAULT_QUOTAS["earned"] - used["earned"])
    return {
        "casual": {"total": DEFAULT_QUOTAS["casual"], "used": used["casual"], "available": casual_avail},
        "sick": {"total": DEFAULT_QUOTAS["sick"], "used": used["sick"], "available": sick_avail},
        "earned": {"total": DEFAULT_QUOTAS["earned"], "used": used["earned"], "available": earned_avail},
        "cl": casual_avail,
        "sl": sick_avail,
        "el": earned_avail,
        "totalAvailable": casual_avail + sick_avail + earned_avail,
    }


@router.get("")
def list_leaves(
    employeeId: str | None = Query(default=None),
    statusFilter: str | None = Query(default=None, alias="status"),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    stmt = select(LeaveRequest, Employee).outerjoin(Employee, LeaveRequest.employee_id == Employee.id)
    if user.role.upper() in LEADERSHIP_ROLES:
        if employeeId:
            stmt = stmt.where(LeaveRequest.employee_id == employeeId.strip())
    else:
        stmt = stmt.where(LeaveRequest.employee_id == user.employee_id)

    if statusFilter:
        stmt = stmt.where(LeaveRequest.status == statusFilter.strip())

    rows = db.execute(stmt.order_by(LeaveRequest.created_at.desc())).all()
    items = [_serialize_leave(r, emp.name if emp else None, emp.department if emp else None) for r, emp in rows]
    return {"count": len(items), "data": items}


@router.get("/balances")
def get_leave_balances(
    employeeId: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    target_emp = employeeId.strip() if (employeeId and user.role.upper() in HR_ROLES) else user.employee_id
    return {"success": True, "employeeId": target_emp, "data": _calculate_balances(db, target_emp)}


@router.post("", status_code=status.HTTP_201_CREATED)
def apply_leave(
    payload: LeaveApplyPayload,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    if not is_valid_iso_date(payload.startDate) or not is_valid_iso_date(payload.endDate):
        raise AppError(status.HTTP_400_BAD_REQUEST, "startDate and endDate must be YYYY-MM-DD.")
    if payload.endDate < payload.startDate:
        raise AppError(status.HTTP_400_BAD_REQUEST, "endDate must be on or after startDate.")

    d1 = datetime.strptime(payload.startDate, "%Y-%m-%d").date()
    d2 = datetime.strptime(payload.endDate, "%Y-%m-%d").date()
    days = float(payload.days) if payload.days is not None else float((d2 - d1).days + 1)
    if days <= 0:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Leave days must be positive.")

    target_emp = (
        payload.employeeId.strip()
        if payload.employeeId and (user.role or "").strip().upper() in HR_ROLES
        else user.employee_id
    )

    overlap = db.scalars(
        select(LeaveRequest).where(
            LeaveRequest.employee_id == target_emp,
            LeaveRequest.status.in_(["Pending", "Approved"]),
            LeaveRequest.start_date <= payload.endDate,
            LeaveRequest.end_date >= payload.startDate,
        )
    ).first()
    if overlap:
        raise AppError(status.HTTP_409_CONFLICT, "Overlapping leave request already exists.")

    leave = LeaveRequest(
        id=f"LV_{secrets.token_hex(4)}",
        employee_id=target_emp,
        leave_type=payload.leaveType.strip(),
        start_date=payload.startDate,
        end_date=payload.endDate,
        days=days,
        reason=payload.reason.strip(),
        status="Pending",
    )
    db.add(leave)
    db.commit()
    emp = db.get(Employee, target_emp)
    return {
        "success": True,
        "id": leave.id,
        "data": _serialize_leave(leave, emp.name if emp else None, emp.department if emp else None),
        "balances": _calculate_balances(db, target_emp),
    }


@router.patch("/{leave_id}/review")
def review_leave(
    leave_id: str,
    payload: LeaveReviewPayload,
    user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    leave = db.get(LeaveRequest, leave_id)
    if not leave:
        raise AppError(status.HTTP_404_NOT_FOUND, "Leave request not found.")
    next_status = payload.status.strip().title()
    if next_status not in {"Approved", "Rejected"}:
        raise AppError(status.HTTP_400_BAD_REQUEST, "status must be Approved or Rejected.")

    leave.status = next_status
    leave.reviewed_by = user.employee_id
    leave.review_comment = payload.comment

    reviewer = db.get(Employee, user.employee_id)
    reviewer_name = reviewer.name if reviewer else (user.employee_id or "Manager")
    notif = NotificationItem(
        id=f"NOTIF_{uuid.uuid4().hex[:8]}",
        employee_id=leave.employee_id,
        category="leave",
        icon="check-circle" if next_status == "Approved" else "x-circle",
        title=f"Leave Request {next_status}",
        message=f"Your {leave.leave_type} ({leave.start_date} to {leave.end_date}) was {next_status.lower()} by {reviewer_name}.",
        is_read=False,
        meta_json=json.dumps({
            "leaveId": leave.id,
            "leaveType": leave.leave_type,
            "status": next_status,
            "reviewedBy": user.employee_id,
            "reviewedByName": reviewer_name,
        }),
    )
    db.add(notif)
    db.commit()
    emp = db.get(Employee, leave.employee_id)
    serialized = _serialize_leave(leave, emp.name if emp else None, emp.department if emp else None)
    serialized["reviewedByName"] = reviewer_name
    return {
        "success": True,
        "id": leave.id,
        "data": serialized,
        "balances": _calculate_balances(db, leave.employee_id),
    }


@router.post("/{leave_id}/withdraw")
def withdraw_leave(
    leave_id: str,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    leave = db.get(LeaveRequest, leave_id)
    if not leave:
        raise AppError(status.HTTP_404_NOT_FOUND, "Leave request not found.")
    if leave.employee_id != user.employee_id and user.role.upper() not in HR_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "You can only withdraw your own leave requests.")
    if leave.status != "Pending":
        raise AppError(status.HTTP_400_BAD_REQUEST, "Only Pending leave requests can be withdrawn.")

    leave.status = "Withdrawn"
    db.commit()
    return {
        "success": True,
        "id": leave.id,
        "status": leave.status,
        "balances": _calculate_balances(db, leave.employee_id),
    }


@router.patch("/{leave_id}")
def update_leave(
    leave_id: str,
    payload: LeaveUpdatePayload,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    leave = db.get(LeaveRequest, leave_id)
    if not leave:
        raise AppError(status.HTTP_404_NOT_FOUND, "Leave request not found.")
    next_start = payload.startDate or leave.start_date
    next_end = payload.endDate or leave.end_date
    if payload.startDate and not is_valid_iso_date(payload.startDate):
        raise AppError(status.HTTP_400_BAD_REQUEST, "startDate must be YYYY-MM-DD.")
    if payload.endDate and not is_valid_iso_date(payload.endDate):
        raise AppError(status.HTTP_400_BAD_REQUEST, "endDate must be YYYY-MM-DD.")
    if next_end < next_start:
        raise AppError(status.HTTP_400_BAD_REQUEST, "endDate must be on or after startDate.")

    if payload.leaveType is not None:
        leave.leave_type = payload.leaveType.strip()
    leave.start_date = next_start
    leave.end_date = next_end
    if payload.days is not None:
        leave.days = float(payload.days)
    elif payload.startDate is not None or payload.endDate is not None:
        d1 = datetime.strptime(next_start, "%Y-%m-%d").date()
        d2 = datetime.strptime(next_end, "%Y-%m-%d").date()
        leave.days = float((d2 - d1).days + 1)
    if payload.reason is not None:
        leave.reason = payload.reason.strip()
    if payload.status is not None:
        leave.status = payload.status.strip().title()

    db.commit()
    emp = db.get(Employee, leave.employee_id)
    return {
        "success": True,
        "id": leave.id,
        "data": _serialize_leave(leave, emp.name if emp else None, emp.department if emp else None),
        "balances": _calculate_balances(db, leave.employee_id),
    }


@router.delete("/{leave_id}")
def delete_leave(
    leave_id: str,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    leave = db.get(LeaveRequest, leave_id)
    if not leave:
        raise AppError(status.HTTP_404_NOT_FOUND, "Leave request not found.")
    db.delete(leave)
    db.commit()
    return {"success": True, "id": leave_id}
