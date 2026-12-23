"""Leave requests, leave balance ledger, and HR/Manager approval endpoints."""

from __future__ import annotations

import json
import hashlib
import logging
import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    AppError,
    CurrentUser,
    HR_ROLES,
    LEADERSHIP_ROLES,
    authenticate,
    get_leave_accessible_employee_ids,
    is_valid_iso_date,
    require_hr,
    require_leadership,
    require_verified_tenant_context,
)
from app.deps import assert_permission, require_permission
from app.models.core import (
    Employee,
    LeaveRequest,
    NotificationItem,
    Organization,
    TenantRecord,
    UserAccount,
)

router = APIRouter(prefix="/leaves", tags=["Leaves"])

DEFAULT_QUOTAS = {"casual": 12.0, "sick": 10.0, "earned": 15.0}
LEAVE_NOTIFICATION_ROLES = {"ADMIN", "HR", "HR_ADMIN"}
logger = logging.getLogger(__name__)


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


class LeaveDecisionPayload(BaseModel):
    comment: str | None = None
    reason: str | None = None


MANAGER_APPROVAL_ROLES = {"SUPER_ADMIN", "ADMIN", "HR_ADMIN", "HR", "MANAGER"}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _require_manager_reviewer(user: CurrentUser = Depends(authenticate)) -> CurrentUser:
    role = (user.role or "").strip().upper()
    if role not in MANAGER_APPROVAL_ROLES:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Access denied. Manager role required for leave approval.",
        )
    return user


def _bucket_for_type(leave_type: str) -> str:
    low = (leave_type or "").lower()
    if "sick" in low or "medical" in low:
        return "sick"
    if "earned" in low or "privilege" in low or "annual" in low:
        return "earned"
    return "casual"


def _serialize_leave(
    r: LeaveRequest,
    emp_name: str | None = None,
    emp_dept: str | None = None,
    emp_role: str | None = None,
) -> dict:
    return {
        "id": r.id,
        "employeeId": r.employee_id,
        "employeeName": emp_name or r.employee_id,
        "department": emp_dept or "",
        "role": emp_role or "",
        "designation": emp_role or "",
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
        "reviewedAt": getattr(r, "reviewed_at", None),
        "reviewComment": r.review_comment,
        "rejectionReason": r.review_comment if r.status == "Rejected" else None,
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


def _leave_notification_recipients(
    db: Session,
    tenant_id: str | None,
    leave_id: str,
) -> list[str]:
    if not tenant_id:
        logger.warning(
            "Leave request %s was created without notification: authenticated employee has no tenant context.",
            leave_id,
        )
        return []

    employee_role = func.upper(func.trim(Employee.role))
    account_role = func.upper(func.trim(UserAccount.role))
    stmt = (
        select(Employee, UserAccount, Organization, TenantRecord)
        .join(UserAccount, UserAccount.employee_id == Employee.id)
        .join(Organization, Employee.organization_id == Organization.id)
        .join(TenantRecord, Organization.tenant_id == TenantRecord.id)
        .where(
            Employee.is_active == 1,
            UserAccount.is_locked == 0,
            employee_role.in_(LEAVE_NOTIFICATION_ROLES),
            account_role == employee_role,
            Organization.tenant_id == tenant_id,
            func.lower(func.trim(Organization.status)) == "active",
            func.lower(func.trim(TenantRecord.status)) == "active",
        )
    )

    recipients = []
    for employee, account, organization, tenant in db.execute(stmt).all():
        role = (employee.role or "").strip().upper()
        if (
            int(employee.is_active) != 1
            or role not in LEAVE_NOTIFICATION_ROLES
            or account is None
            or int(account.is_locked) != 0
            or (account.role or "").strip().upper() != role
            or account.employee_id != employee.id
            or organization is None
            or organization.tenant_id != tenant_id
            or (organization.status or "").strip().lower() != "active"
            or tenant is None
            or tenant.id != tenant_id
            or (tenant.status or "").strip().lower() != "active"
        ):
            continue
        recipients.append(employee.id)

    if not recipients:
        logger.warning(
            "Leave request %s was created without notification: no active HR, HR_ADMIN, or ADMIN employee "
            "has a verified link to the authenticated tenant.",
            leave_id,
        )
    return recipients


def _add_leave_notification_once(
    db: Session,
    *,
    leave_id: str,
    recipient_id: str,
    event: str,
    title: str,
    message: str,
    icon: str,
    meta: dict,
) -> None:
    notification_id = "NOTIF_" + hashlib.sha256(
        f"{leave_id}:{recipient_id}:{event}".encode("utf-8")
    ).hexdigest()[:32]
    if db.get(NotificationItem, notification_id):
        return
    db.add(
        NotificationItem(
            id=notification_id,
            employee_id=recipient_id,
            category="leave",
            icon=icon,
            title=title,
            message=message,
            is_read=0,
            meta_json=json.dumps(meta),
        )
    )


def _notify_leave_applicants(
    db: Session,
    *,
    tenant_id: str | None,
    leave: LeaveRequest,
    employee_name: str,
) -> None:
    message = (
        f"{employee_name} submitted a {leave.leave_type} request "
        f"from {leave.start_date} to {leave.end_date}."
    )
    for recipient_id in _leave_notification_recipients(db, tenant_id, leave.id):
        _add_leave_notification_once(
            db,
            leave_id=leave.id,
            recipient_id=recipient_id,
            event="submitted",
            title=f"New Leave Request: {employee_name}",
            message=message,
            icon="calendar",
            meta={
                "leaveId": leave.id,
                "leaveType": leave.leave_type,
                "employeeId": leave.employee_id,
                "tenantId": tenant_id,
            },
        )


def _notify_leave_decision(
    db: Session,
    *,
    leave: LeaveRequest,
    status_value: str,
    reviewer_id: str,
    reviewer_name: str,
    tenant_id: str,
) -> None:
    _add_leave_notification_once(
        db,
        leave_id=leave.id,
        recipient_id=leave.employee_id,
        event=status_value.casefold(),
        icon="check-circle" if status_value == "Approved" else "x-circle",
        title=f"Leave Request {status_value}",
        message=(
            f"Your {leave.leave_type} ({leave.start_date} to {leave.end_date}) "
            f"was {status_value.lower()} by {reviewer_name}."
        ),
        meta={
            "leaveId": leave.id,
            "leaveType": leave.leave_type,
            "status": status_value,
            "reviewedBy": reviewer_id,
            "reviewedByName": reviewer_name,
            "tenantId": tenant_id,
        },
    )


@router.get("")
def list_leaves(
    employeeId: str | None = Query(default=None),
    statusFilter: str | None = Query(default=None, alias="status"),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    employee_ids = get_leave_accessible_employee_ids(db, user)
    role = (user.role or "").strip().upper()
    requested_employee_id = (employeeId or "").strip()
    if requested_employee_id and role in {
        "ADMIN",
        "HR",
        "HR_ADMIN",
        "MANAGER",
        "TEAM_LEAD",
    } and employee_ids is not None:
        employee_ids = (
            [requested_employee_id]
            if requested_employee_id in employee_ids
            else []
        )

    stmt = select(LeaveRequest, Employee).outerjoin(Employee, LeaveRequest.employee_id == Employee.id)
    if employee_ids is not None:
        stmt = stmt.where(LeaveRequest.employee_id.in_(employee_ids))
    elif requested_employee_id:
        stmt = stmt.where(LeaveRequest.employee_id == requested_employee_id)

    if statusFilter:
        stmt = stmt.where(LeaveRequest.status == statusFilter.strip())

    rows = db.execute(stmt.order_by(LeaveRequest.created_at.desc())).all()
    items = [
        _serialize_leave(
            r,
            emp.name if emp else None,
            emp.department if emp else None,
            emp.designation if emp else None,
        )
        for r, emp in rows
    ]
    return {"count": len(items), "data": items}


def _manager_scope_employee_ids(db: Session, user: CurrentUser) -> list[str]:
    employee_ids = get_leave_accessible_employee_ids(db, user)
    if employee_ids is None:
        all_ids = db.scalars(select(Employee.id)).all()
        return [eid for eid in all_ids if eid != user.employee_id]
    return [eid for eid in employee_ids if eid != user.employee_id]


def _manager_leave_counts(db: Session, scoped_ids: list[str]) -> dict[str, int]:
    if not scoped_ids:
        return {"pending": 0, "approved": 0, "rejected": 0}
    rows = db.execute(
        select(LeaveRequest.status, func.count(LeaveRequest.id))
        .where(
            LeaveRequest.employee_id.in_(scoped_ids),
            LeaveRequest.status.in_(["Pending", "Approved", "Rejected"]),
        )
        .group_by(LeaveRequest.status)
    ).all()
    counts = {"pending": 0, "approved": 0, "rejected": 0}
    for st, cnt in rows:
        key = (st or "").strip().lower()
        if key in counts:
            counts[key] = int(cnt or 0)
    return counts


@router.get("/manager/pending")
def list_manager_pending_leaves(
    user: CurrentUser = Depends(_require_manager_reviewer),
    db: Session = Depends(get_db),
):
    scoped_ids = _manager_scope_employee_ids(db, user)
    counts = _manager_leave_counts(db, scoped_ids)
    if not scoped_ids:
        return {"count": 0, "counts": counts, "data": []}
    rows = db.execute(
        select(LeaveRequest, Employee)
        .outerjoin(Employee, LeaveRequest.employee_id == Employee.id)
        .where(
            LeaveRequest.employee_id.in_(scoped_ids),
            LeaveRequest.status == "Pending",
        )
        .order_by(LeaveRequest.created_at.desc())
    ).all()
    items = [
        _serialize_leave(
            r,
            emp.name if emp else None,
            emp.department if emp else None,
            emp.designation if emp else None,
        )
        for r, emp in rows
    ]
    return {"count": len(items), "counts": counts, "data": items}


@router.get("/manager/history")
def list_manager_leave_history(
    statusFilter: str | None = Query(default=None, alias="status"),
    user: CurrentUser = Depends(_require_manager_reviewer),
    db: Session = Depends(get_db),
):
    scoped_ids = _manager_scope_employee_ids(db, user)
    counts = _manager_leave_counts(db, scoped_ids)
    if not scoped_ids:
        return {"count": 0, "counts": counts, "data": []}
    target_statuses = ["Approved", "Rejected"]
    if statusFilter and statusFilter.strip().title() in {"Approved", "Rejected"}:
        target_statuses = [statusFilter.strip().title()]
    rows = db.execute(
        select(LeaveRequest, Employee)
        .outerjoin(Employee, LeaveRequest.employee_id == Employee.id)
        .where(
            LeaveRequest.employee_id.in_(scoped_ids),
            LeaveRequest.status.in_(target_statuses),
        )
        .order_by(LeaveRequest.created_at.desc())
    ).all()
    items = [
        _serialize_leave(
            r,
            emp.name if emp else None,
            emp.department if emp else None,
            emp.designation if emp else None,
        )
        for r, emp in rows
    ]
    return {"count": len(items), "counts": counts, "data": items}


def _process_manager_decision(
    db: Session,
    leave_id: str,
    next_status: str,
    comment_text: str | None,
    user: CurrentUser,
) -> dict:
    required_action = "Approve Leave" if next_status == "Approved" else "Reject Leave"
    if isinstance(db, Session):
        assert_permission(db, user, "Leaves", required_action)

    employee_ids = get_leave_accessible_employee_ids(db, user)
    stmt = select(LeaveRequest).where(LeaveRequest.id == leave_id)
    if employee_ids is not None:
        stmt = stmt.where(LeaveRequest.employee_id.in_(employee_ids))
    leave = db.scalars(stmt).first()
    if not leave:
        raise AppError(status.HTTP_404_NOT_FOUND, "Leave request not found.")
    if leave.employee_id == user.employee_id:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "You cannot approve or reject your own leave request.",
            {"code": "SELF_REVIEW_FORBIDDEN"},
        )
    if leave.status != "Pending":
        raise AppError(
            status.HTTP_409_CONFLICT,
            f"Leave request has already been {leave.status.lower()}.",
            {"code": "ALREADY_REVIEWED"},
        )

    leave.status = next_status
    leave.reviewed_by = user.employee_id
    leave.reviewed_at = _now_iso()
    leave.review_comment = (comment_text or "").strip() or (
        "Approved by Manager" if next_status == "Approved" else "Rejected by Manager"
    )

    reviewer = db.get(Employee, user.employee_id)
    reviewer_name = reviewer.name if reviewer else (user.employee_id or "Manager")
    _notify_leave_decision(
        db,
        leave=leave,
        status_value=next_status,
        reviewer_id=user.employee_id,
        reviewer_name=reviewer_name,
        tenant_id=user.tenant_id,
    )
    db.commit()

    emp = db.get(Employee, leave.employee_id)
    serialized = _serialize_leave(
        leave,
        emp.name if emp else None,
        emp.department if emp else None,
        emp.designation if emp else None,
    )
    serialized["reviewedByName"] = reviewer_name
    return {
        "success": True,
        "id": leave.id,
        "data": serialized,
        "balances": _calculate_balances(db, leave.employee_id),
    }


@router.post("/{leave_id}/approve")
def approve_leave_manager(
    leave_id: str,
    payload: LeaveDecisionPayload | None = None,
    user: CurrentUser = Depends(_require_manager_reviewer),
    db: Session = Depends(get_db),
):
    comment_text = payload.comment if payload else None
    return _process_manager_decision(db, leave_id, "Approved", comment_text, user)


@router.post("/{leave_id}/reject")
def reject_leave_manager(
    leave_id: str,
    payload: LeaveDecisionPayload | None = None,
    user: CurrentUser = Depends(_require_manager_reviewer),
    db: Session = Depends(get_db),
):
    reason_text = (payload.reason or payload.comment) if payload else None
    return _process_manager_decision(db, leave_id, "Rejected", reason_text, user)


@router.get("/balances")
def get_leave_balances(
    employeeId: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    employee_ids = get_leave_accessible_employee_ids(db, user)
    role = (user.role or "").strip().upper()
    requested_employee_id = (employeeId or "").strip()
    can_select_other_employee = role in {
        "ADMIN",
        "HR",
        "HR_ADMIN",
        "MANAGER",
        "TEAM_LEAD",
    }
    target_emp = (
        requested_employee_id
        if requested_employee_id and can_select_other_employee
        else user.employee_id
    )
    if employee_ids is not None and target_emp not in employee_ids:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee leave balance not found.")
    if not db.get(Employee, target_emp):
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee leave balance not found.")
    return {"success": True, "employeeId": target_emp, "data": _calculate_balances(db, target_emp)}


@router.post("", status_code=status.HTTP_201_CREATED)
def apply_leave(
    payload: LeaveApplyPayload,
    user: CurrentUser = Depends(require_permission("Leaves", "Apply for Leave")),
    db: Session = Depends(get_db),
):
    require_verified_tenant_context(db, user)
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
    if target_emp != user.employee_id:
        accessible_ids = get_leave_accessible_employee_ids(db, user)
        if target_emp not in accessible_ids:
            raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to apply leave for this employee.")

    balance = _calculate_balances(db, target_emp)
    available = float(balance[_bucket_for_type(payload.leaveType)]["available"])
    if days > available:
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            f"Requested leave exceeds the available balance ({available} days available).",
            {"code": "INSUFFICIENT_LEAVE_BALANCE"},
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


    emp = db.get(Employee, target_emp)
    employee_name = emp.name if emp else target_emp

    _notify_leave_applicants(
        db,
        tenant_id=user.tenant_id,
        leave=leave,
        employee_name=employee_name,
    )

    db.commit()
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
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    next_status = payload.status.strip().title()
    if next_status not in {"Approved", "Rejected", "Revoked"}:
        raise AppError(status.HTTP_400_BAD_REQUEST, "status must be Approved, Rejected, or Revoked.")
    if isinstance(db, Session):
        required_action = "Approve Leave" if next_status == "Approved" else "Reject Leave"
        assert_permission(db, user, "Leaves", required_action)

    employee_ids = get_leave_accessible_employee_ids(db, user)
    stmt = select(LeaveRequest).where(LeaveRequest.id == leave_id)
    if employee_ids is not None:
        stmt = stmt.where(LeaveRequest.employee_id.in_(employee_ids))
    leave = db.scalars(stmt).first()
    if not leave:
        raise AppError(status.HTTP_404_NOT_FOUND, "Leave request not found.")
    if leave.employee_id == user.employee_id:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "You cannot review your own leave request.",
            {"code": "SELF_REVIEW_FORBIDDEN"},
        )
    if leave.status == next_status and leave.reviewed_by == user.employee_id:
        emp = db.get(Employee, leave.employee_id)
        reviewer = db.get(Employee, user.employee_id)
        serialized = _serialize_leave(leave, emp.name if emp else None, emp.department if emp else None)
        serialized["reviewedByName"] = reviewer.name if reviewer else user.employee_id
        return {
            "success": True,
            "id": leave.id,
            "data": serialized,
            "balances": _calculate_balances(db, leave.employee_id),
        }
    role = (user.role or "").strip().upper()
    if next_status == "Revoked":
        if role not in {"ADMIN", "HR", "HR_ADMIN"}:
            raise AppError(status.HTTP_403_FORBIDDEN, "Only HR/Admin can revoke approved leave.")
        if leave.status != "Approved":
            raise AppError(status.HTTP_409_CONFLICT, "Only approved leave requests can be revoked.")
        if len((payload.comment or "").strip()) < 5:
            raise AppError(status.HTTP_400_BAD_REQUEST, "A revocation reason is required (minimum 5 characters).")
    elif leave.status != "Pending":
        raise AppError(status.HTTP_409_CONFLICT, "Leave request has already been reviewed.")

    leave.status = next_status
    leave.reviewed_by = user.employee_id
    leave.reviewed_at = _now_iso()
    leave.review_comment = (payload.comment or "").strip() or None

    reviewer = db.get(Employee, user.employee_id)
    reviewer_name = reviewer.name if reviewer else (user.employee_id or "Manager")
    _notify_leave_decision(
        db,
        leave=leave,
        status_value=next_status,
        reviewer_id=user.employee_id,
        reviewer_name=reviewer_name,
        tenant_id=user.tenant_id,
    )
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
    employee_ids = get_leave_accessible_employee_ids(db, user)
    stmt = select(LeaveRequest).where(LeaveRequest.id == leave_id)
    if employee_ids is not None:
        stmt = stmt.where(LeaveRequest.employee_id.in_(employee_ids))
    leave = db.scalars(stmt).first()
    if not leave:
        raise AppError(status.HTTP_404_NOT_FOUND, "Leave request not found.")
    if leave.employee_id != user.employee_id:
        raise AppError(status.HTTP_403_FORBIDDEN, "You can only withdraw your own leave request.")
    if leave.status == "Withdrawn" and leave.reviewed_by == user.employee_id:
        return {
            "success": True,
            "id": leave.id,
            "status": leave.status,
            "balances": _calculate_balances(db, leave.employee_id),
        }
    if leave.status != "Pending":
        raise AppError(status.HTTP_400_BAD_REQUEST, "Only Pending leave requests can be withdrawn.")

    leave.status = "Withdrawn"
    leave.reviewed_by = user.employee_id
    employee = db.get(Employee, leave.employee_id)
    employee_name = employee.name if employee else leave.employee_id
    message = (
        f"{employee_name} withdrew a {leave.leave_type} request "
        f"for {leave.start_date} to {leave.end_date}."
    )
    for recipient_id in _leave_notification_recipients(db, user.tenant_id, leave.id):
        _add_leave_notification_once(
            db,
            leave_id=leave.id,
            recipient_id=recipient_id,
            event="withdrawn",
            title=f"Leave Request Withdrawn: {employee_name}",
            message=message,
            icon="x-circle",
            meta={
                "leaveId": leave.id,
                "leaveType": leave.leave_type,
                "employeeId": leave.employee_id,
                "status": "Withdrawn",
            },
        )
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
    user: CurrentUser = Depends(require_permission("Leaves", "Manage Leave Policies")),
    db: Session = Depends(get_db),
):
    leave = db.get(LeaveRequest, leave_id)
    if not leave:
        raise AppError(status.HTTP_404_NOT_FOUND, "Leave request not found.")
    accessible = get_leave_accessible_employee_ids(db, user)
    if accessible is not None and leave.employee_id not in accessible:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to modify this leave request.")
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
    user: CurrentUser = Depends(require_permission("Leaves", "Manage Leave Policies")),
    db: Session = Depends(get_db),
):
    leave = db.get(LeaveRequest, leave_id)
    if not leave:
        raise AppError(status.HTTP_404_NOT_FOUND, "Leave request not found.")
    accessible = get_leave_accessible_employee_ids(db, user)
    if accessible is not None and leave.employee_id not in accessible:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to delete this leave request.")
    db.delete(leave)
    db.commit()
    return {"success": True, "id": leave_id}
