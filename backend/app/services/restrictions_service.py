"""Business logic for Employee Suspension & Termination, audit logging, attendance reconciliation, and exit workflows."""

from __future__ import annotations

import json
import logging
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import BackgroundTasks, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.attendance_gps import apply_punch_locations
from app.core.config import settings
from app.core.database import SessionLocal
from app.core.live_sync import live_sync_broker
from app.core.security import (
    AppError,
    CurrentUser,
    _canonical_role,
    require_verified_tenant_context,
    resolve_employee_tenant_context,
    revoke_employee_sessions,
)
from app.models.core import (
    AttendanceRecord,
    AuditLog,
    Employee,
    EmployeeRestriction,
    NotificationItem,
    OffboardingRecord,
    Organization,
)
from app.schemas.restrictions import (
    AttendanceEligibilityOut,
    RestrictionUpdateRequest,
    RevokeRestrictionRequest,
    SuspendCreateRequest,
    TerminateEmployeeRequest,
)

logger = logging.getLogger("hrms.restrictions")

DEFAULT_COMPANY_TZ = ZoneInfo(settings.company_timezone)


def get_company_today(today: date | None = None) -> date:
    if today is not None:
        return today
    return datetime.now(ZoneInfo(settings.company_timezone)).date()


def _get_company_time_str() -> str:
    return datetime.now(ZoneInfo(settings.company_timezone)).strftime("%H:%M:%S")


def _parse_iso_date(val: str | None) -> date | None:
    if not val:
        return None
    try:
        return date.fromisoformat(str(val)[:10])
    except ValueError:
        return None


def _compute_restriction_display_status(r: EmployeeRestriction, today: date) -> str:
    if r.status == "REVOKED":
        return "REVOKED"
    if r.status == "COMPLETED":
        return "COMPLETED"
    if r.type == "TERMINATION":
        end_or_start = r.end_date or r.start_date
        return "TERMINATED" if today > end_or_start else "SCHEDULED"
    if r.end_date is not None and today > r.end_date:
        return "COMPLETED"
    if today < r.start_date:
        return "SCHEDULED"
    return "ACTIVE"


def _serialize_restriction(
    r: EmployeeRestriction,
    emp_name: str | None = None,
    creator_name: str | None = None,
    termination_type: str | None = None,
    today: date | None = None,
) -> dict[str, Any]:
    ref_today = get_company_today(today)
    return {
        "id": r.id,
        "employee_id": r.employee_id,
        "employee_name": emp_name,
        "type": r.type,
        "start_date": r.start_date.isoformat(),
        "end_date": r.end_date.isoformat() if r.end_date else None,
        "is_paid": bool(r.is_paid),
        "reason": r.reason,
        "status": r.status,
        "computed_status": _compute_restriction_display_status(r, ref_today),
        "termination_type": termination_type if r.type == "TERMINATION" else None,
        "created_by": r.created_by,
        "created_by_name": creator_name,
        "revoked_by": r.revoked_by,
        "revoked_at": r.revoked_at.isoformat() if r.revoked_at else None,
        "created_at": r.created_at.isoformat() if r.created_at else None,
        "updated_at": r.updated_at.isoformat() if r.updated_at else None,
    }


def _restriction_snapshot(r: EmployeeRestriction | None) -> dict[str, Any] | None:
    if r is None:
        return None
    return {
        "id": r.id,
        "employee_id": r.employee_id,
        "type": r.type,
        "start_date": r.start_date.isoformat(),
        "end_date": r.end_date.isoformat() if r.end_date else None,
        "is_paid": bool(r.is_paid),
        "reason": r.reason,
        "status": r.status,
        "revoked_by": r.revoked_by,
        "revoked_at": r.revoked_at.isoformat() if r.revoked_at else None,
    }


def _record_audit_log(
    db: Session,
    *,
    actor_id: str,
    action: str,
    entity_type: str,
    entity_id: str,
    old_value: dict[str, Any] | None,
    new_value: dict[str, Any] | None,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> None:
    db.add(
        AuditLog(
            actor_id=actor_id,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id),
            old_value=old_value,
            new_value=new_value,
            ip_address=ip_address,
            user_agent=user_agent,
        )
    )


def _assert_target_manageable(db: Session, actor: CurrentUser, target_employee_id: str) -> Employee:
    target = db.scalars(
        select(Employee).where(func.lower(Employee.id) == target_employee_id.strip().lower())
    ).first()
    if not target:
        raise AppError(
            status.HTTP_404_NOT_FOUND,
            f"Employee '{target_employee_id}' not found.",
            code="EMPLOYEE_NOT_FOUND",
        )
    if _canonical_role(actor.role) != "SUPER_ADMIN" and actor.tenant_id and target.organization_id:
        tenant_id = require_verified_tenant_context(db, actor)
        target_org = db.get(Organization, target.organization_id)
        if not target_org or target_org.tenant_id != tenant_id:
            raise AppError(
                status.HTTP_404_NOT_FOUND,
                f"Employee '{target_employee_id}' not found.",
                code="EMPLOYEE_NOT_FOUND",
            )
    if target.id.lower() == actor.employee_id.lower():
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Administrators cannot suspend or terminate their own account.",
            code="SELF_RESTRICTION_FORBIDDEN",
        )
    if actor.tenant_id and target.organization_id:
        _, target_tenant = resolve_employee_tenant_context(db, target)
        if not target_tenant or target_tenant.id != actor.tenant_id:
            raise AppError(
                status.HTTP_404_NOT_FOUND,
                f"Employee '{target_employee_id}' not found.",
                code="EMPLOYEE_NOT_FOUND",
            )
    target_role = _canonical_role(target.role)
    if target_role == "ADMIN":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Cannot impose suspension or termination on another administrator.",
            code="ADMIN_TARGET_FORBIDDEN",
        )
    return target


def _check_overlapping_suspension(
    db: Session,
    *,
    employee_id: str,
    start_date: date,
    end_date: date,
    exclude_restriction_id: int | None = None,
) -> None:
    stmt = select(EmployeeRestriction).where(
        EmployeeRestriction.employee_id == employee_id,
        EmployeeRestriction.type == "SUSPENSION",
        EmployeeRestriction.status == "ACTIVE",
        EmployeeRestriction.start_date <= end_date,
        (EmployeeRestriction.end_date.is_(None)) | (EmployeeRestriction.end_date >= start_date),
    )
    if exclude_restriction_id is not None:
        stmt = stmt.where(EmployeeRestriction.id != exclude_restriction_id)
    conflict = db.scalars(stmt).first()
    if conflict:
        raise AppError(
            status.HTTP_409_CONFLICT,
            "Overlapping active suspension exists for this employee and date range.",
            code="OVERLAPPING_SUSPENSION",
        )


def _reconcile_suspension_attendance(
    db: Session,
    *,
    employee_id: str,
    start_date: date,
    end_date: date,
    is_paid: bool,
    today: date,
    reason: str,
) -> None:
    """
    - If suspension includes today and employee is checked in without check-out, auto check-out.
    - Mark suspended days up to today as SUSPENDED (never ABSENT) and flag payroll_deduction when unpaid.
    """
    now_time = _get_company_time_str()
    reconcile_end = min(end_date, today)
    if start_date > reconcile_end:
        return

    cursor = start_date
    while cursor <= reconcile_end:
        day_str = cursor.isoformat()
        att = db.scalars(
            select(AttendanceRecord).where(
                AttendanceRecord.employee_id == employee_id,
                AttendanceRecord.work_date == day_str,
            )
        ).first()
        if att:
            if cursor == today and att.check_in and not att.check_out:
                att.check_out = now_time
                att.notes = f"{(att.notes + ' · ') if att.notes else ''}Auto checked-out on suspension start"
            att.status = "Suspended"
            att.day_status = "SUSPENDED"
            att.payroll_deduction = not bool(is_paid)
        else:
            db.add(
                AttendanceRecord(
                    id=f"ATT_SUSP_{secrets.token_hex(4)}",
                    employee_id=employee_id,
                    work_date=day_str,
                    check_in=None,
                    check_out=None,
                    work_mode="office",
                    status="Suspended",
                    day_status="SUSPENDED",
                    payroll_deduction=not bool(is_paid),
                    notes=f"Suspended: {reason[:160]}",
                )
            )
        cursor += timedelta(days=1)


def _clear_revoked_suspension_attendance(
    db: Session,
    *,
    employee_id: str,
    start_date: date,
    end_date: date,
    from_date: date,
) -> None:
    """Clear future or post-revoke SUSPENDED placeholders after revocation or shortening."""
    if from_date > end_date:
        return
    start_bound = max(start_date, from_date).isoformat()
    end_bound = end_date.isoformat()
    rows = db.scalars(
        select(AttendanceRecord).where(
            AttendanceRecord.employee_id == employee_id,
            AttendanceRecord.work_date >= start_bound,
            AttendanceRecord.work_date <= end_bound,
            AttendanceRecord.day_status == "SUSPENDED",
        )
    ).all()
    for row in rows:
        if not row.check_in:
            db.delete(row)
        else:
            row.day_status = "PRESENT"
            row.status = "Present"
            row.payroll_deduction = False


def _trigger_exit_workflow(
    db: Session,
    *,
    employee: Employee,
    last_working_date: date,
    termination_type: str,
    reason: str,
) -> dict[str, Any]:
    """Create or update exit-workflow record for asset return, final settlement, and relieving letter."""
    checklist = {
        "assetReturn": "PENDING",
        "finalSettlement": "PENDING",
        "relievingLetter": "PENDING",
        "terminationType": termination_type,
        "lastWorkingDate": last_working_date.isoformat(),
        "reason": reason,
    }
    existing = db.scalars(
        select(OffboardingRecord).where(OffboardingRecord.employee_id == employee.id)
    ).first()
    if existing:
        existing.exit_type = termination_type
        existing.resignation_date = last_working_date.isoformat()
        existing.last_working_day = last_working_date.isoformat()
        existing.reason = reason
        existing.clearance_status = "Exit Initiated"
        existing.checklist_json = json.dumps(checklist)
        return checklist

    db.add(
        OffboardingRecord(
            id=f"OFF_{secrets.token_hex(4)}",
            employee_id=employee.id,
            employee_name=employee.name,
            role_title=employee.designation,
            department=employee.department,
            exit_type=termination_type,
            resignation_date=last_working_date.isoformat(),
            last_working_day=last_working_date.isoformat(),
            reason=reason,
            clearance_status="Exit Initiated",
            checklist_json=json.dumps(checklist),
        )
    )
    return checklist


def dispatch_restriction_notifications(
    *,
    employee_id: str,
    employee_name: str,
    employee_email: str,
    event_type: str,
    title: str,
    message: str,
    meta: dict[str, Any],
) -> None:
    """Background task persisting in-app notifications for employee + HR and logging email delivery."""
    db = SessionLocal()
    try:
        db.add(
            NotificationItem(
                id=f"NOTIF_{secrets.token_hex(5)}",
                employee_id=employee_id,
                category="restriction",
                icon="shield-alert",
                title=title,
                message=message,
                is_read=0,
                meta_json=json.dumps({"event": event_type, **meta}),
            )
        )
        hr_users = db.scalars(
            select(Employee).where(
                Employee.is_active == 1,
                func.upper(Employee.role).in_(["HR", "HR_ADMIN"]),
            )
        ).all()
        for hr_emp in hr_users:
            if hr_emp.id == employee_id:
                continue
            db.add(
                NotificationItem(
                    id=f"NOTIF_{secrets.token_hex(5)}",
                    employee_id=hr_emp.id,
                    category="restriction",
                    icon="shield",
                    title=f"[HR Copy] {title} · {employee_name}",
                    message=message,
                    is_read=0,
                    meta_json=json.dumps({"event": event_type, "targetEmployeeId": employee_id, **meta}),
                )
            )
        db.commit()
        logger.info(
            "Email + In-App Notification queued: to=%s (HR copied=%d) subject=%r",
            employee_email,
            len(hr_users),
            title,
        )
    except Exception:
        logger.exception("Failed sending restriction notification for employee_id=%s", employee_id)
        db.rollback()
    finally:
        db.close()


def get_checkin_eligibility(
    db: Session,
    employee_id: str,
    today: date | None = None,
) -> AttendanceEligibilityOut:
    """
    Evaluate check-in eligibility dynamically from restriction date ranges in company timezone:
      a) Terminated and today > last_working_date -> blocked (TERMINATED)
      b) Active suspension where start_date <= today <= end_date (or end_date is NULL) -> blocked (SUSPENDED)
      c) Otherwise -> allowed
    """
    ref_today = get_company_today(today)
    emp = db.get(Employee, employee_id)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee not found.", code="EMPLOYEE_NOT_FOUND")

    term_restriction = db.scalars(
        select(EmployeeRestriction)
        .where(
            EmployeeRestriction.employee_id == employee_id,
            EmployeeRestriction.type == "TERMINATION",
            EmployeeRestriction.status == "ACTIVE",
        )
        .order_by(EmployeeRestriction.id.desc())
    ).first()

    emp_status = (getattr(emp, "employment_status", "ACTIVE") or "ACTIVE").upper()
    last_working = getattr(emp, "last_working_date", None)
    if last_working is None and term_restriction is not None:
        last_working = term_restriction.end_date or term_restriction.start_date

    # Rule (a): Terminated and today > last_working_date -> TERMINATED
    if (emp_status == "TERMINATED" or term_restriction is not None) and last_working is not None:
        if ref_today > last_working:
            return AttendanceEligibilityOut(
                allowed=False,
                code="TERMINATED",
                message=(
                    f"Employment terminated (last working date: {last_working.isoformat()}). "
                    f"Reason: {term_restriction.reason if term_restriction else 'Termination recorded.'}"
                ),
                until=None,
                type="TERMINATION",
                reason=term_restriction.reason if term_restriction else None,
                start_date=term_restriction.start_date if term_restriction else last_working,
                end_date=None,
                last_working_date=last_working,
                termination_type=getattr(emp, "termination_type", None),
                is_paid=False,
            )

    # Rule (b): Active suspension where start_date <= today <= end_date -> SUSPENDED
    active_suspensions = db.scalars(
        select(EmployeeRestriction)
        .where(
            EmployeeRestriction.employee_id == employee_id,
            EmployeeRestriction.type == "SUSPENSION",
            EmployeeRestriction.status == "ACTIVE",
        )
        .order_by(EmployeeRestriction.start_date.asc())
    ).all()

    active_susp = next(
        (
            r
            for r in active_suspensions
            if r.start_date <= ref_today and (r.end_date is None or ref_today <= r.end_date)
        ),
        None,
    )
    if active_susp is not None:
        until_text = active_susp.end_date.isoformat() if active_susp.end_date else "further notice"
        return AttendanceEligibilityOut(
            allowed=False,
            code="SUSPENDED",
            message=(
                f"Account is suspended from {active_susp.start_date.isoformat()} to {until_text}. "
                f"Reason: {active_susp.reason}"
            ),
            until=active_susp.end_date,
            type="SUSPENSION",
            reason=active_susp.reason,
            start_date=active_susp.start_date,
            end_date=active_susp.end_date,
            last_working_date=last_working,
            termination_type=getattr(emp, "termination_type", None),
            is_paid=bool(active_susp.is_paid),
        )

    # Rule (c): Allowed (also surface any upcoming scheduled termination/suspension details if present)
    scheduled = next((r for r in active_suspensions if r.start_date > ref_today), None)
    notice_source = scheduled or term_restriction
    return AttendanceEligibilityOut(
        allowed=True,
        code="ALLOWED",
        message="Eligible for attendance check-in.",
        until=notice_source.end_date if notice_source else None,
        type=notice_source.type if notice_source else None,
        reason=notice_source.reason if notice_source else None,
        start_date=notice_source.start_date if notice_source else None,
        end_date=notice_source.end_date if notice_source else None,
        last_working_date=last_working,
        termination_type=getattr(emp, "termination_type", None),
        is_paid=bool(notice_source.is_paid) if notice_source else None,
    )


def suspend_employee(
    db: Session,
    *,
    target_employee_id: str,
    actor: CurrentUser,
    payload: SuspendCreateRequest,
    ip_address: str | None = None,
    user_agent: str | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> dict[str, Any]:
    target = _assert_target_manageable(db, actor, target_employee_id)
    if (getattr(target, "employment_status", "ACTIVE") or "ACTIVE").upper() == "TERMINATED":
        raise AppError(
            status.HTTP_409_CONFLICT,
            "Cannot suspend an employee who is already terminated.",
            code="EMPLOYEE_TERMINATED",
        )

    _check_overlapping_suspension(
        db,
        employee_id=target.id,
        start_date=payload.start_date,
        end_date=payload.end_date,
    )

    today = get_company_today()
    restriction = EmployeeRestriction(
        employee_id=target.id,
        type="SUSPENSION",
        start_date=payload.start_date,
        end_date=payload.end_date,
        is_paid=payload.is_paid,
        reason=payload.reason,
        status="ACTIVE",
        created_by=actor.employee_id,
    )
    db.add(restriction)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        msg = str(exc.orig).lower()
        if "excl_no_overlapping_active_suspension" in msg or "exclusion" in msg or "gist" in msg:
            raise AppError(
                status.HTTP_409_CONFLICT,
                "Overlapping active suspension exists for this employee and date range.",
                code="OVERLAPPING_SUSPENSION",
            ) from exc
        raise AppError(status.HTTP_400_BAD_REQUEST, "Could not save suspension.", code="DB_CONSTRAINT_ERROR") from exc

    _reconcile_suspension_attendance(
        db,
        employee_id=target.id,
        start_date=payload.start_date,
        end_date=payload.end_date,
        is_paid=payload.is_paid,
        today=today,
        reason=payload.reason,
    )

    _record_audit_log(
        db,
        actor_id=actor.employee_id,
        action="SUSPEND_EMPLOYEE",
        entity_type="employee_restriction",
        entity_id=str(restriction.id),
        old_value=None,
        new_value=_restriction_snapshot(restriction),
        ip_address=ip_address,
        user_agent=user_agent,
    )

    db.commit()
    db.refresh(restriction)
    live_sync_broker.bump(["employees", "attendance", "notifications", "audit"], path="/api/admin/suspend")

    if background_tasks is not None:
        paid_label = "Paid" if payload.is_paid else "Unpaid"
        background_tasks.add_task(
            dispatch_restriction_notifications,
            employee_id=target.id,
            employee_name=target.name,
            employee_email=target.work_email,
            event_type="SUSPENDED",
            title=f"Suspension Notice ({paid_label})",
            message=(
                f"Your account has been suspended from {payload.start_date.isoformat()} to "
                f"{payload.end_date.isoformat()} ({paid_label}). Reason: {payload.reason}"
            ),
            meta={"restrictionId": restriction.id, "startDate": payload.start_date.isoformat(), "endDate": payload.end_date.isoformat()},
        )

    actor_emp = db.get(Employee, actor.employee_id)
    return _serialize_restriction(
        restriction,
        emp_name=target.name,
        creator_name=actor_emp.name if actor_emp else actor.employee_id,
    )


def update_restriction(
    db: Session,
    *,
    restriction_id: int,
    actor: CurrentUser,
    payload: RestrictionUpdateRequest,
    ip_address: str | None = None,
    user_agent: str | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> dict[str, Any]:
    restriction = db.get(EmployeeRestriction, restriction_id)
    if not restriction:
        raise AppError(status.HTTP_404_NOT_FOUND, "Restriction record not found.", code="RESTRICTION_NOT_FOUND")
    if restriction.status != "ACTIVE":
        raise AppError(status.HTTP_409_CONFLICT, "Only ACTIVE restrictions can be modified.", code="INVALID_STATUS")
    if restriction.type != "SUSPENSION":
        raise AppError(status.HTTP_400_BAD_REQUEST, "Only suspensions can have dates extended or shortened.", code="INVALID_TYPE")

    target = _assert_target_manageable(db, actor, restriction.employee_id)
    old_snap = _restriction_snapshot(restriction)

    new_start = payload.start_date if payload.start_date is not None else restriction.start_date
    new_end = payload.end_date if payload.end_date is not None else restriction.end_date
    if new_end is not None and new_end < new_start:
        raise AppError(status.HTTP_422_UNPROCESSABLE_ENTITY, "end_date must be on or after start_date.", code="INVALID_DATES")

    today = get_company_today()
    if payload.start_date is not None and payload.start_date < today and not payload.backdate:
        raise AppError(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "start_date cannot be set in the past unless backdate=true.",
            code="BACKDATE_REQUIRED",
        )

    if new_end is not None:
        _check_overlapping_suspension(
            db,
            employee_id=restriction.employee_id,
            start_date=new_start,
            end_date=new_end,
            exclude_restriction_id=restriction.id,
        )

    old_end = restriction.end_date
    restriction.start_date = new_start
    restriction.end_date = new_end
    if payload.is_paid is not None:
        restriction.is_paid = payload.is_paid
    if payload.reason is not None:
        restriction.reason = payload.reason

    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        msg = str(exc.orig).lower()
        if "excl_no_overlapping_active_suspension" in msg or "exclusion" in msg or "gist" in msg:
            raise AppError(
                status.HTTP_409_CONFLICT,
                "Overlapping active suspension exists for this employee and date range.",
                code="OVERLAPPING_SUSPENSION",
            ) from exc
        raise AppError(status.HTTP_400_BAD_REQUEST, "Failed updating restriction dates.", code="DB_CONSTRAINT_ERROR") from exc

    if old_end and new_end and new_end < old_end:
        _clear_revoked_suspension_attendance(
            db,
            employee_id=target.id,
            start_date=new_start,
            end_date=old_end,
            from_date=new_end + timedelta(days=1),
        )
    if new_end is not None:
        _reconcile_suspension_attendance(
            db,
            employee_id=target.id,
            start_date=new_start,
            end_date=new_end,
            is_paid=bool(restriction.is_paid),
            today=today,
            reason=restriction.reason,
        )

    _record_audit_log(
        db,
        actor_id=actor.employee_id,
        action="UPDATE_SUSPENSION",
        entity_type="employee_restriction",
        entity_id=str(restriction.id),
        old_value=old_snap,
        new_value=_restriction_snapshot(restriction),
        ip_address=ip_address,
        user_agent=user_agent,
    )
    db.commit()
    db.refresh(restriction)
    live_sync_broker.bump(["employees", "attendance", "notifications", "audit"], path="/api/admin/restrictions")

    if background_tasks is not None:
        background_tasks.add_task(
            dispatch_restriction_notifications,
            employee_id=target.id,
            employee_name=target.name,
            employee_email=target.work_email,
            event_type="SUSPENSION_UPDATED",
            title="Suspension Schedule Updated",
            message=(
                f"Your suspension period has been updated to {restriction.start_date.isoformat()} – "
                f"{restriction.end_date.isoformat() if restriction.end_date else 'N/A'}. Reason: {restriction.reason}"
            ),
            meta={"restrictionId": restriction.id},
        )

    creator = db.get(Employee, restriction.created_by)
    return _serialize_restriction(
        restriction,
        emp_name=target.name,
        creator_name=creator.name if creator else restriction.created_by,
    )


def revoke_restriction(
    db: Session,
    *,
    restriction_id: int,
    actor: CurrentUser,
    payload: RevokeRestrictionRequest,
    ip_address: str | None = None,
    user_agent: str | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> dict[str, Any]:
    restriction = db.get(EmployeeRestriction, restriction_id)
    if not restriction:
        raise AppError(status.HTTP_404_NOT_FOUND, "Restriction record not found.", code="RESTRICTION_NOT_FOUND")
    if restriction.status != "ACTIVE":
        raise AppError(status.HTTP_409_CONFLICT, "Restriction is no longer ACTIVE.", code="ALREADY_FINALIZED")
    if restriction.type != "SUSPENSION":
        raise AppError(status.HTTP_400_BAD_REQUEST, "Only active suspensions can be revoked.", code="INVALID_TYPE")

    target = _assert_target_manageable(db, actor, restriction.employee_id)
    old_snap = _restriction_snapshot(restriction)
    today = get_company_today()

    restriction.status = "REVOKED"
    restriction.revoked_by = actor.employee_id
    restriction.revoked_at = datetime.now(timezone.utc)
    if restriction.end_date is None or restriction.end_date > today:
        _clear_revoked_suspension_attendance(
            db,
            employee_id=target.id,
            start_date=restriction.start_date,
            end_date=restriction.end_date or today,
            from_date=today,
        )

    _record_audit_log(
        db,
        actor_id=actor.employee_id,
        action="REVOKE_SUSPENSION",
        entity_type="employee_restriction",
        entity_id=str(restriction.id),
        old_value=old_snap,
        new_value={**_restriction_snapshot(restriction), "revoke_reason": payload.reason},
        ip_address=ip_address,
        user_agent=user_agent,
    )
    db.commit()
    db.refresh(restriction)
    live_sync_broker.bump(["employees", "attendance", "notifications", "audit"], path="/api/admin/restrictions/revoke")

    if background_tasks is not None:
        background_tasks.add_task(
            dispatch_restriction_notifications,
            employee_id=target.id,
            employee_name=target.name,
            employee_email=target.work_email,
            event_type="SUSPENSION_REVOKED",
            title="Suspension Revoked Early",
            message=f"Your suspension was revoked early. You may resume attendance check-in. Note: {payload.reason}",
            meta={"restrictionId": restriction.id},
        )

    creator = db.get(Employee, restriction.created_by)
    return _serialize_restriction(
        restriction,
        emp_name=target.name,
        creator_name=creator.name if creator else restriction.created_by,
    )


def terminate_employee(
    db: Session,
    *,
    target_employee_id: str,
    actor: CurrentUser,
    payload: TerminateEmployeeRequest,
    ip_address: str | None = None,
    user_agent: str | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> dict[str, Any]:
    target = _assert_target_manageable(db, actor, target_employee_id)
    if (getattr(target, "employment_status", "ACTIVE") or "ACTIVE").upper() == "TERMINATED":
        raise AppError(
            status.HTTP_409_CONFLICT,
            "Employee is already terminated.",
            code="ALREADY_TERMINATED",
        )

    today = get_company_today()
    old_emp_state = {
        "employment_status": getattr(target, "employment_status", "ACTIVE"),
        "last_working_date": target.last_working_date.isoformat() if target.last_working_date else None,
        "termination_type": getattr(target, "termination_type", None),
        "is_active": target.is_active,
    }

    target.employment_status = "TERMINATED"
    target.last_working_date = payload.last_working_date
    target.termination_type = payload.termination_type.value

    # Revoke any open active suspensions once terminated
    open_suspensions = db.scalars(
        select(EmployeeRestriction).where(
            EmployeeRestriction.employee_id == target.id,
            EmployeeRestriction.type == "SUSPENSION",
            EmployeeRestriction.status == "ACTIVE",
        )
    ).all()
    for s in open_suspensions:
        s.status = "COMPLETED"

    restriction = EmployeeRestriction(
        employee_id=target.id,
        type="TERMINATION",
        start_date=payload.last_working_date,
        end_date=payload.last_working_date,
        is_paid=False,
        reason=payload.reason,
        status="ACTIVE",
        created_by=actor.employee_id,
    )
    db.add(restriction)
    db.flush()

    immediate_revoke = payload.termination_type.value == "MISCONDUCT" or today > payload.last_working_date
    if immediate_revoke:
        revoke_employee_sessions(db, target.id, bump_token_version=True)
        if payload.termination_type.value == "MISCONDUCT" or today > payload.last_working_date:
            target.is_active = 0 if today > payload.last_working_date else target.is_active

    exit_checklist = _trigger_exit_workflow(
        db,
        employee=target,
        last_working_date=payload.last_working_date,
        termination_type=payload.termination_type.value,
        reason=payload.reason,
    )

    _record_audit_log(
        db,
        actor_id=actor.employee_id,
        action="TERMINATE_EMPLOYEE",
        entity_type="employee_restriction",
        entity_id=str(restriction.id),
        old_value=old_emp_state,
        new_value={
            **_restriction_snapshot(restriction),
            "termination_type": payload.termination_type.value,
            "last_working_date": payload.last_working_date.isoformat(),
            "sessions_revoked_immediately": immediate_revoke,
            "exit_workflow": exit_checklist,
        },
        ip_address=ip_address,
        user_agent=user_agent,
    )
    db.commit()
    db.refresh(restriction)
    live_sync_broker.bump(["employees", "attendance", "notifications", "audit", "documents"], path="/api/admin/terminate")

    if background_tasks is not None:
        background_tasks.add_task(
            dispatch_restriction_notifications,
            employee_id=target.id,
            employee_name=target.name,
            employee_email=target.work_email,
            event_type="TERMINATED",
            title=f"Employment Termination Notice ({payload.termination_type.value})",
            message=(
                f"Employment termination has been recorded ({payload.termination_type.value}) with "
                f"last working date {payload.last_working_date.isoformat()}. Reason: {payload.reason}"
            ),
            meta={
                "restrictionId": restriction.id,
                "lastWorkingDate": payload.last_working_date.isoformat(),
                "terminationType": payload.termination_type.value,
            },
        )

    actor_emp = db.get(Employee, actor.employee_id)
    serialized = _serialize_restriction(
        restriction,
        emp_name=target.name,
        creator_name=actor_emp.name if actor_emp else actor.employee_id,
        termination_type=payload.termination_type.value,
        today=today,
    )
    return {
        "restriction": serialized,
        "exit_workflow": exit_checklist,
        "sessions_revoked_immediately": immediate_revoke,
    }


def list_employee_restrictions(
    db: Session,
    *,
    employee_id: str,
    actor: CurrentUser | None = None,
    page: int = 1,
    page_size: int = 20,
) -> dict[str, Any]:
    emp = db.scalars(
        select(Employee).where(func.lower(Employee.id) == employee_id.strip().lower())
    ).first()
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, f"Employee '{employee_id}' not found.", code="EMPLOYEE_NOT_FOUND")
    if actor is not None and _canonical_role(actor.role) != "SUPER_ADMIN" and actor.tenant_id:
        _, emp_tenant = resolve_employee_tenant_context(db, emp)
        if not emp_tenant or emp_tenant.id != actor.tenant_id:
            raise AppError(status.HTTP_404_NOT_FOUND, f"Employee '{employee_id}' not found.", code="EMPLOYEE_NOT_FOUND")

    base_stmt = select(EmployeeRestriction).where(EmployeeRestriction.employee_id == emp.id)
    total = db.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0

    rows = db.scalars(
        base_stmt.order_by(EmployeeRestriction.created_at.desc(), EmployeeRestriction.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    creator_ids = {r.created_by for r in rows}
    creators = (
        {
            e.id: e.name
            for e in db.scalars(select(Employee).where(Employee.id.in_(creator_ids))).all()
        }
        if creator_ids
        else {}
    )
    today = get_company_today()
    items = [
        _serialize_restriction(
            r,
            emp_name=emp.name,
            creator_name=creators.get(r.created_by, r.created_by),
            termination_type=getattr(emp, "termination_type", None),
            today=today,
        )
        for r in rows
    ]
    return {
        "success": True,
        "employee_id": emp.id,
        "employment_status": getattr(emp, "employment_status", "ACTIVE") or "ACTIVE",
        "last_working_date": emp.last_working_date.isoformat() if getattr(emp, "last_working_date", None) else None,
        "termination_type": getattr(emp, "termination_type", None),
        "page": page,
        "page_size": page_size,
        "total": int(total),
        "data": items,
    }


def perform_checkin(
    db: Session,
    *,
    user: CurrentUser,
    work_mode: str = "office",
    location: dict[str, Any] | None = None,
    notes: str | None = None,
) -> dict[str, Any]:
    today = get_company_today()
    eligibility = get_checkin_eligibility(db, user.employee_id, today=today)
    if not eligibility.allowed:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            eligibility.message,
            code=eligibility.code,
            extra={
                "until": eligibility.until.isoformat() if eligibility.until else None,
                "eligibility": eligibility.model_dump(mode="json"),
            },
        )

    work_date = today.isoformat()
    existing = db.scalars(
        select(AttendanceRecord).where(
            AttendanceRecord.employee_id == user.employee_id,
            AttendanceRecord.work_date == work_date,
        )
    ).first()
    if existing and existing.check_in:
        if existing.check_out:
            raise AppError(
                status.HTTP_409_CONFLICT,
                "Only one check-in is allowed per day. Submit Attendance Regularisation if needed.",
                code="ALREADY_CHECKED_OUT",
            )
        raise AppError(
            status.HTTP_409_CONFLICT,
            "You are already checked in for today.",
            code="ALREADY_CHECKED_IN",
        )

    now_time = datetime.now(ZoneInfo(settings.company_timezone)).strftime("%I:%M %p")
    rec = existing or AttendanceRecord(
        id=f"ATT_{secrets.token_hex(4)}",
        employee_id=user.employee_id,
        work_date=work_date,
        check_in=now_time,
        check_out=None,
        work_mode=(work_mode or "office").strip().lower(),
        status="Present",
        day_status="PRESENT",
        payroll_deduction=False,
        notes=notes,
    )
    if existing:
        rec.check_in = now_time
        rec.work_mode = (work_mode or rec.work_mode or "office").strip().lower()
        rec.status = "Present"
        rec.day_status = "PRESENT"
        rec.payroll_deduction = False
        if notes is not None:
            rec.notes = notes
    else:
        db.add(rec)

    apply_punch_locations(rec, location, is_check_in=True)
    db.commit()
    db.refresh(rec)
    live_sync_broker.bump(["attendance"], path="/api/attendance/check-in")
    return {
        "success": True,
        "id": rec.id,
        "workDate": rec.work_date,
        "checkIn": rec.check_in,
        "status": rec.status,
        "dayStatus": rec.day_status,
    }
