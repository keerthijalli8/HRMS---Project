"""Compatibility router preserving all /api/hrms/* endpoints in FastAPI."""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import func, or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.attendance_gps import apply_punch_locations, resolve_record_locations
from app.core.config import settings
from app.core.database import get_db, ping_db
from app.routers.v1.leaves import _notify_leave_applicants, _notify_leave_decision
from app.services.restrictions_service import get_checkin_eligibility
from app.core.security import (
    HR_ROLES,
    LEADERSHIP_ROLES,
    PERMANENT_TERMINATION,
    TEMPORARY_SUSPENSION,
    AppError,
    CurrentUser,
    _canonical_role,
    authenticate,
    get_leave_accessible_employee_ids,
    get_employee_access_status,
    hash_pbkdf2_password,
    is_valid_iso_date,
    query_formatted_actions,
    require_hr,
    require_leadership,
    require_roles,
    require_tenant_context,
    require_verified_tenant_context,
    today_ist,
)
from app.models.core import (
    Announcement,
    AttendanceRecord,
    DashboardState,
    Department,
    Employee,
    EmployeeAccessAction,
    EmployeeAccessRequest,
    Holiday,
    LeaveRequest,
    Organization,
    UserAccount,
)

router = APIRouter(prefix="/api/hrms", tags=["HRMS Core & Access Compatibility (/api/hrms)"])

ELIGIBLE_ROLES = {"EMPLOYEE", "HR", "HR_ADMIN"}


def _clean(value: Any) -> str:
    return value.strip() if isinstance(value, str) else ""


def _gen_id(prefix: str) -> str:
    ts = int(datetime.now(timezone.utc).timestamp() * 1000)
    return f"{prefix}_{ts}_{secrets.token_hex(3)}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _row_to_emp(e: Employee) -> dict[str, Any]:
    return {
        "id": e.id,
        "name": e.name,
        "work_email": e.work_email,
        "department": e.department,
        "designation": e.designation,
        "role": e.role,
        "is_active": e.is_active,
        "created_at": e.created_at,
    }


def _tenant_id_for_user(user: CurrentUser) -> str:
    return require_tenant_context(user).tenant_id


def _tenant_employee_ids_set(db: Session, user: CurrentUser) -> set[str]:
    tenant_id = require_verified_tenant_context(db, user)
    return set(
        db.scalars(
            select(Employee.id)
            .join(Organization, Employee.organization_id == Organization.id)
            .where(Organization.tenant_id == tenant_id)
        ).all()
    )


def _assert_same_tenant_employee(db: Session, user: CurrentUser, employee_id: str) -> None:
    if employee_id not in _tenant_employee_ids_set(db, user):
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee not found in your organization.")


def _creation_organization_id(user: CurrentUser) -> str:
    require_tenant_context(user)
    if (
        not user.organization_id
        or user.organization_status is None
        or user.tenant_status is None
    ):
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


def _has_overlapping_active_restriction(
    db: Session,
    employee_id: str,
    window_start: str,
    window_end: str,
) -> bool:
    actions = query_formatted_actions(db, employee_id=employee_id)
    for action in actions:
        if action["record_status"] != "CONFIRMED":
            continue
        if action["has_approved_reversal"] == 1:
            continue
        end_val = action["end_date"] or "9999-12-31"
        if action["start_date"] <= window_end and end_val >= window_start:
            return True
    return False


# ============================================================
# HEALTH & OVERVIEW
# ============================================================


@router.get("/health")
def health(db: Session = Depends(get_db)):
    try:
        ping_db(db)
        return {
            "status": "UP",
            "service": "hrms-dashboards-backend",
            "database": {
                "engine": "postgres" if settings.is_postgres else "sqlite",
                "connected": True,
            },
        }
    except Exception as exc:
        raise AppError(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            str(exc),
            {
                "status": "DOWN",
                "service": "hrms-dashboards-backend",
                "database": {
                    "engine": "postgres" if settings.is_postgres else "sqlite",
                    "connected": False,
                    "error": str(exc),
                },
            },
        )


@router.get("/overview")
def overview(_user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    return {
        "database": "postgres" if settings.is_postgres else "sqlite",
        "counts": {
            "employees": db.scalar(
                select(func.count()).select_from(Employee).where(Employee.is_active == 1)
            )
            or 0,
            "departments": db.scalar(select(func.count()).select_from(Department)) or 0,
            "pendingLeaves": db.scalar(
                select(func.count()).select_from(LeaveRequest).where(LeaveRequest.status == "Pending")
            )
            or 0,
            "holidays": db.scalar(select(func.count()).select_from(Holiday)) or 0,
            "announcements": db.scalar(select(func.count()).select_from(Announcement)) or 0,
            "persistedKeys": db.scalar(select(func.count()).select_from(DashboardState)) or 0,
        },
    }


# ============================================================
# EMPLOYEES & ACCESS PROFILES
# ============================================================


@router.get("/employees")
def get_employees(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    tenant_id = _tenant_id_for_user(user)
    stmt = select(Employee)
    if tenant_id is not None:
        stmt = stmt.join(Employee.organization).where(
            Organization.tenant_id == tenant_id
        )
    rows = db.scalars(stmt.order_by(Employee.name.asc())).all()
    data = [_row_to_emp(e) for e in rows if getattr(e, "is_active", 1) != 0]
    return {"count": len(data), "data": data}


@router.post("/employees", status_code=status.HTTP_201_CREATED)
async def post_employee(
    request: Request,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    organization_id = _creation_organization_id(user)
    body = await request.json()
    name = _clean(body.get("name"))
    work_email = _clean(body.get("workEmail")).lower()
    department = _clean(body.get("department"))
    designation = _clean(body.get("designation"))
    role = _clean(body.get("role")) or "EMPLOYEE"
    emp_id = _clean(body.get("id")) or f"EMP-{secrets.randbelow(8000) + 2000}"

    if not name or not work_email or not department or not designation:
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            "name, workEmail, department, and designation are required.",
        )

    db.add(
        Employee(
            id=emp_id,
            name=name,
            work_email=work_email,
            department=department,
            designation=designation,
            role=role,
            is_active=1,
            face_enrolled=0,
            organization_id=organization_id,
        )
    )
    if hasattr(db, "get_bind") and not db.scalars(select(UserAccount).where(UserAccount.employee_id == emp_id)).first():
        initial_pw = _clean(body.get("password")) or "Employee@123"
        db.add(
            UserAccount(
                id=f"usr-{secrets.token_hex(6)}",
                employee_id=emp_id,
                email=work_email,
                password_hash=hash_pbkdf2_password(initial_pw),
                role=role,
                face_login_policy="OPTIONAL",
                failed_face_attempts=0,
                is_locked=0,
            )
        )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_400_BAD_REQUEST, str(exc.orig))

    return {"success": True, "id": emp_id}


@router.get("/employees/{employee_id}/access-profile")
def employee_access_profile(
    employee_id: str,
    admin: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    target_id = _clean(employee_id)
    _assert_same_tenant_employee(db, admin, target_id)
    emp = db.get(Employee, target_id)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee ID not found.")
    if emp.role not in ELIGIBLE_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "Only Employee and HR accounts are eligible.")

    access = get_employee_access_status(db, emp.id)
    return {"success": True, "employee": _row_to_emp(emp), "access": access}


@router.get("/employees/{employee_id}/access-status")
def employee_access_status(
    employee_id: str,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    _tenant_id_for_user(user)
    target_id = _clean(employee_id)
    if user.employee_id != target_id:
        if _canonical_role(user.role) != "ADMIN" or user.account_status != "ACTIVE":
            raise AppError(status.HTTP_403_FORBIDDEN, "Admin permission required.")
        _assert_same_tenant_employee(db, user, target_id)

    access = get_employee_access_status(db, target_id)
    return {"success": True, "data": access}


# ============================================================
# SUSPENSIONS & TERMINATIONS
# ============================================================


@router.post("/suspensions", status_code=status.HTTP_201_CREATED)
async def create_suspension(
    request: Request,
    actor: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    body = await request.json()
    employee_id = _clean(body.get("employeeId"))
    confirm_employee_id = _clean(body.get("confirmEmployeeId"))
    action_type = _clean(body.get("actionType"))
    reason = _clean(body.get("reason"))
    remarks = _clean(body.get("remarks"))
    start_date = _clean(body.get("startDate"))
    end_date = _clean(body.get("endDate"))

    if not employee_id:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Employee ID is required.")
    _assert_same_tenant_employee(db, actor, employee_id)
    if employee_id != confirm_employee_id:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Employee ID confirmation does not match.")
    if employee_id == actor.employee_id:
        raise AppError(status.HTTP_403_FORBIDDEN, "You cannot restrict your own account.")
    if action_type not in (TEMPORARY_SUSPENSION, PERMANENT_TERMINATION):
        raise AppError(status.HTTP_400_BAD_REQUEST, "Invalid action type.")
    if not reason or len(reason) > 500:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Enter a valid reason.")
    if len(remarks) > 2000:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Remarks cannot exceed 2000 characters.")
    if not is_valid_iso_date(start_date) or start_date < today_ist():
        raise AppError(status.HTTP_400_BAD_REQUEST, "Select today or a future start date.")
    if action_type == TEMPORARY_SUSPENSION and (not is_valid_iso_date(end_date) or end_date < start_date):
        raise AppError(status.HTTP_400_BAD_REQUEST, "End date must be on or after start date.")
    if action_type == PERMANENT_TERMINATION and end_date:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Permanent termination cannot have an end date.")

    emp = db.get(Employee, employee_id)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee ID not found.")
    if emp.role not in ELIGIBLE_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "Only Employee and HR accounts are eligible.")
    if int(emp.is_active) != 1:
        raise AppError(status.HTTP_409_CONFLICT, "Employee account is already inactive.")

    window_end = "9999-12-31" if action_type == PERMANENT_TERMINATION else end_date
    if _has_overlapping_active_restriction(db, employee_id, start_date, window_end):
        raise AppError(
            status.HTTP_409_CONFLICT,
            "An overlapping restriction exists or the employee account has changed.",
        )

    action_id = _gen_id("ACCESS")
    action = EmployeeAccessAction(
        id=action_id,
        employee_id=emp.id,
        action_type=action_type,
        reason=reason,
        remarks=remarks or None,
        start_date=start_date,
        end_date=end_date if action_type == TEMPORARY_SUSPENSION else None,
        original_end_date=end_date if action_type == TEMPORARY_SUSPENSION else None,
        record_status="CONFIRMED",
        previous_active_status=emp.is_active,
        created_by=actor.employee_id,
        created_by_role=actor.role,
    )
    db.add(action)
    db.commit()

    formatted = query_formatted_actions(db, action_id=action_id)[0]
    access = get_employee_access_status(db, employee_id)
    return {
        "success": True,
        "message": (
            "Suspension recorded successfully."
            if action_type == TEMPORARY_SUSPENSION
            else "Termination recorded successfully."
        ),
        "data": formatted,
        "access": access,
    }


@router.get("/suspensions")
def list_suspensions(
    employeeId: str = "",
    status_filter: str = "",
    role: str = "",
    search: str = "",
    request: Request = None,
    admin: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    tenant_emp_ids = _tenant_employee_ids_set(db, admin)
    eff_status = _clean(request.query_params.get("status") if request else status_filter)
    records = [
        item
        for item in query_formatted_actions(
            db,
            employee_id=_clean(employeeId) or None,
            role=_clean(role) or None,
        )
        if item["employee_id"] in tenant_emp_ids
    ]
    if eff_status and eff_status != "ALL":
        records = [item for item in records if item["effective_status"] == eff_status]
    search_term = _clean(search).lower()
    if search_term:
        records = [
            item
            for item in records
            if search_term
            in f"{item['employee_id']} {item['employee_name']} {item['employee_role']} {item['department']}".lower()
        ]
    return {"success": True, "count": len(records), "data": records}


@router.get("/suspensions/summary")
def suspensions_summary(
    admin: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    tenant_emp_ids = _tenant_employee_ids_set(db, admin)
    records = [item for item in query_formatted_actions(db) if item["employee_id"] in tenant_emp_ids]

    def count_status(target: str) -> int:
        return sum(1 for item in records if item["effective_status"] == target)

    pending_cnt = (
        db.scalar(
            select(func.count())
            .select_from(EmployeeAccessRequest)
            .join(EmployeeAccessAction, EmployeeAccessAction.id == EmployeeAccessRequest.action_id)
            .where(
                EmployeeAccessRequest.approval_status == "PENDING",
                EmployeeAccessAction.employee_id.in_(tenant_emp_ids) if tenant_emp_ids else False,
            )
        )
        or 0
    )

    return {
        "success": True,
        "counts": {
            "totalRecords": len(records),
            "activeSuspensions": count_status("SUSPENDED"),
            "scheduledActions": count_status("SCHEDULED"),
            "terminatedUsers": count_status("TERMINATED"),
            "expiredSuspensions": count_status("EXPIRED"),
            "cancelledSuspensions": count_status("CANCELLED"),
            "reinstatedUsers": count_status("REINSTATED"),
            "reversedTerminations": count_status("REVERSED"),
            "pendingApprovals": int(pending_cnt),
        },
    }


@router.post("/suspensions/{action_id}/requests", status_code=status.HTTP_201_CREATED)
async def submit_cancellation_request(
    action_id: str,
    request: Request,
    actor: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    actions = query_formatted_actions(db, action_id=_clean(action_id))
    if not actions:
        raise AppError(status.HTTP_404_NOT_FOUND, "Suspension record not found.")
    action = actions[0]

    is_org_admin = _canonical_role(actor.role) == "ADMIN" and actor.account_status == "ACTIVE"
    is_own_record = action["employee_id"] == actor.employee_id
    if not is_org_admin and not is_own_record:
        raise AppError(status.HTTP_403_FORBIDDEN, "You cannot request changes to this account.")
    if is_org_admin and not is_own_record:
        _assert_same_tenant_employee(db, actor, action["employee_id"])

    if action["effective_status"] not in ("SCHEDULED", "SUSPENDED", "TERMINATED"):
        raise AppError(status.HTTP_409_CONFLICT, "This action is no longer eligible for cancellation.")

    body = await request.json()
    reason = _clean(body.get("reason"))
    remarks = _clean(body.get("remarks"))
    if not reason or len(reason) > 500:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Cancellation reason is required.")
    if len(remarks) > 2000:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Remarks cannot exceed 2000 characters.")

    req_type = "TERMINATION_REVERSAL" if action["action_type"] == PERMANENT_TERMINATION else "CANCELLATION"
    req_id = _gen_id("REQ")

    db.add(
        EmployeeAccessRequest(
            id=req_id,
            action_id=action["id"],
            request_type=req_type,
            reason=reason,
            remarks=remarks or None,
            approval_status="PENDING",
            requested_by=actor.employee_id,
            requested_by_role=actor.role,
        )
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(status.HTTP_409_CONFLICT, "A cancellation request is already pending.")

    return {
        "success": True,
        "message": "Cancellation request submitted successfully.",
        "id": req_id,
        "status": "PENDING",
    }


@router.get("/approval-requests")
def list_approval_requests(
    request: Request,
    admin: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, admin)
    eff_status = _clean(request.query_params.get("status"))
    stmt = (
        select(EmployeeAccessRequest, EmployeeAccessAction, Employee)
        .join(EmployeeAccessAction, EmployeeAccessAction.id == EmployeeAccessRequest.action_id)
        .join(Employee, Employee.id == EmployeeAccessAction.employee_id)
        .join(Organization, Organization.id == Employee.organization_id)
        .where(Organization.tenant_id == tenant_id)
    )
    if eff_status and eff_status != "ALL":
        stmt = stmt.where(EmployeeAccessRequest.approval_status == eff_status)

    rows = db.execute(stmt.order_by(EmployeeAccessRequest.created_at.desc())).all()
    data = [
        {
            "id": r.id,
            "action_id": r.action_id,
            "request_type": r.request_type,
            "reason": r.reason,
            "remarks": r.remarks,
            "requested_end_date": r.requested_end_date,
            "approval_status": r.approval_status,
            "requested_by": r.requested_by,
            "requested_by_role": r.requested_by_role,
            "reviewed_by": r.reviewed_by,
            "reviewed_by_role": r.reviewed_by_role,
            "review_reason": r.review_reason,
            "reviewed_at": r.reviewed_at,
            "created_at": r.created_at,
            "updated_at": r.updated_at,
            "employee_id": a.employee_id,
            "action_type": a.action_type,
            "start_date": a.start_date,
            "end_date": a.end_date,
            "employee_name": e.name,
            "employee_role": e.role,
            "department": e.department,
        }
        for r, a, e in rows
    ]
    return {"success": True, "count": len(data), "data": data}


@router.patch("/approval-requests/{request_id}")
async def review_approval_request(
    request_id: str,
    request: Request,
    actor: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    body = await request.json()
    decision = _clean(body.get("decision"))
    review_reason = _clean(body.get("reviewReason"))

    if decision not in ("APPROVED", "REJECTED"):
        raise AppError(status.HTTP_400_BAD_REQUEST, "Invalid approval decision.")
    if not review_reason or len(review_reason) > 500:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Review reason is required.")

    req_row = db.get(EmployeeAccessRequest, _clean(request_id))
    if not req_row:
        raise AppError(status.HTTP_404_NOT_FOUND, "Approval request not found.")
    if req_row.approval_status != "PENDING":
        raise AppError(status.HTTP_409_CONFLICT, "Request has already been reviewed.")
    if req_row.requested_by == actor.employee_id:
        raise AppError(status.HTTP_403_FORBIDDEN, "You cannot review your own request.")

    actions = query_formatted_actions(db, action_id=req_row.action_id)
    if not actions:
        raise AppError(status.HTTP_404_NOT_FOUND, "Original suspension record not found.")
    action = actions[0]
    _assert_same_tenant_employee(db, actor, action["employee_id"])

    expected_type = (
        "TERMINATION_REVERSAL" if action["action_type"] == PERMANENT_TERMINATION else "CANCELLATION"
    )
    if req_row.request_type != expected_type:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Unsupported request type.")
    if decision == "APPROVED" and action["effective_status"] not in ("SCHEDULED", "SUSPENDED", "TERMINATED"):
        raise AppError(status.HTTP_409_CONFLICT, "This restriction is no longer eligible for cancellation.")

    ts = _now_iso()
    req_row.approval_status = decision
    req_row.reviewed_by = actor.employee_id
    req_row.reviewed_by_role = actor.role
    req_row.review_reason = review_reason
    req_row.reviewed_at = ts
    req_row.updated_at = ts
    db.commit()

    access = get_employee_access_status(db, action["employee_id"])
    return {
        "success": True,
        "message": (
            "Cancellation request approved."
            if decision == "APPROVED"
            else "Cancellation request rejected."
        ),
        "requestId": req_row.id,
        "approvalStatus": decision,
        "access": access,
    }


@router.patch("/approval-requests/{request_id}/withdraw")
def withdraw_approval_request(
    request_id: str,
    actor: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    req_row = db.get(EmployeeAccessRequest, _clean(request_id))
    if (
        not req_row
        or req_row.requested_by != actor.employee_id
        or req_row.approval_status != "PENDING"
    ):
        raise AppError(status.HTTP_409_CONFLICT, "Pending request could not be withdrawn.")

    req_row.approval_status = "WITHDRAWN"
    req_row.updated_at = _now_iso()
    db.commit()
    return {"success": True, "message": "Request withdrawn successfully."}


# ============================================================
# DEPARTMENTS, ATTENDANCE, LEAVES, ANNOUNCEMENTS, HOLIDAYS
# ============================================================


@router.get("/departments")
def get_departments(_user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(select(Department).order_by(Department.name.asc())).all()
    data = [
        {
            "id": d.id,
            "name": d.name,
            "code": d.code,
            "head_name": d.head_name,
            "description": d.description,
            "created_at": d.created_at,
        }
        for d in rows
    ]
    return {"count": len(data), "data": data}


@router.post("/departments", status_code=status.HTTP_201_CREATED)
async def post_department(
    request: Request,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    body = await request.json()
    name = _clean(body.get("name"))
    code = _clean(body.get("code"))
    if not name or not code:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Department name and code are required.")

    dept_id = _gen_id("DEPT")
    db.add(
        Department(
            id=dept_id,
            name=name,
            code=code.upper(),
            head_name=body.get("headName"),
            description=body.get("description"),
        )
    )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_400_BAD_REQUEST, str(exc.orig))
    return {"success": True, "id": dept_id}


@router.patch("/departments/{dept_id}")
async def patch_department(
    dept_id: str,
    request: Request,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    dept = db.get(Department, dept_id)
    if not dept:
        raise AppError(status.HTTP_404_NOT_FOUND, "Department not found.")
    body = await request.json()
    if body.get("name") is not None:
        dept.name = _clean(body.get("name")) or dept.name
    if body.get("code") is not None:
        dept.code = (_clean(body.get("code")) or dept.code).upper()
    if body.get("headName") is not None:
        dept.head_name = body.get("headName")
    if body.get("description") is not None:
        dept.description = body.get("description")
    if body.get("status") is not None:
        dept.status = _clean(body.get("status")) or dept.status
    if body.get("managerId") is not None:
        dept.manager_id = body.get("managerId") or None
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_409_CONFLICT, "Department details already exist.") from exc
    return {"success": True, "id": dept.id}


@router.delete("/departments/{dept_id}")
def delete_compat_department(
    dept_id: str,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    dept = db.get(Department, dept_id)
    if not dept:
        raise AppError(status.HTTP_404_NOT_FOUND, "Department not found.")
    db.delete(dept)
    db.commit()
    return {"success": True, "id": dept_id}


@router.get("/attendance")
def get_attendance(
    employeeId: str = "",
    workDate: str = "",
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    tenant_id = _tenant_id_for_user(user)
    is_hr = (user.role or "").strip().upper() in LEADERSHIP_ROLES and user.account_status == "ACTIVE"
    requested_id = _clean(employeeId)

    if is_hr:
        target_id = requested_id
        if target_id:
            employee_stmt = select(Employee).where(
                func.lower(Employee.id) == target_id.lower()
            )
            if tenant_id is not None:
                employee_stmt = employee_stmt.join(Employee.organization).where(
                    Organization.tenant_id == tenant_id
                )
            target_emp = db.scalars(employee_stmt).first()
            if not target_emp:
                raise AppError(
                    status.HTTP_404_NOT_FOUND,
                    f"Employee '{target_id}' not found.",
                )
            target_id = target_emp.id
    else:
        if not user.employee_id:
            raise AppError(status.HTTP_403_FORBIDDEN, "Employee identity is required.")
        if requested_id and requested_id.lower() != user.employee_id.lower():
            raise AppError(
                status.HTTP_403_FORBIDDEN,
                "Access denied. You can only view your own attendance records.",
            )
        target_id = user.employee_id

    stmt = select(AttendanceRecord, Employee).outerjoin(
        Employee, Employee.id == AttendanceRecord.employee_id
    )
    if tenant_id is not None:
        stmt = stmt.join(Employee.organization).where(
            Organization.tenant_id == tenant_id
        )
    if target_id:
        stmt = stmt.where(AttendanceRecord.employee_id == target_id)
    if _clean(workDate):
        stmt = stmt.where(AttendanceRecord.work_date == _clean(workDate))

    rows = db.execute(
        stmt.order_by(AttendanceRecord.work_date.desc(), AttendanceRecord.created_at.desc()).limit(200)
    ).all()

    data = []
    for a, e in rows:
        try:
            breaks = json.loads(getattr(a, "breaks_json", None) or "[]")
            if not isinstance(breaks, list):
                breaks = []
        except Exception:
            breaks = []
        active_break = next((b for b in reversed(breaks) if isinstance(b, dict) and not b.get("end")), None)
        check_in_loc, check_out_loc, unified_loc = resolve_record_locations(a)
        data.append(
            {
                "id": a.id,
                "employee_id": a.employee_id,
                "work_date": a.work_date,
                "check_in": a.check_in,
                "check_out": a.check_out,
                "work_mode": a.work_mode,
                "status": a.status,
                "notes": a.notes,
                "break_minutes": a.break_minutes,
                "breaks": breaks,
                "activeBreak": active_break,
                "location": unified_loc,
                "checkInLocation": check_in_loc or None,
                "checkOutLocation": check_out_loc or None,
                "check_in_location": check_in_loc or None,
                "check_out_location": check_out_loc or None,
                "created_at": a.created_at,
                "employee_name": e.name if e else None,
                "department": e.department if e else None,
            }
        )
    return {"count": len(data), "data": data}


@router.post("/attendance", status_code=status.HTTP_201_CREATED)
async def post_attendance(
    request: Request,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    _tenant_id_for_user(user)
    body = await request.json()
    current_date = today_ist()
    date_str = _clean(body.get("workDate")) or current_date
    if not is_valid_iso_date(date_str):
        raise AppError(status.HTTP_400_BAD_REQUEST, "Invalid attendance date.")

    access = get_employee_access_status(db, user.employee_id)
    eligibility = get_checkin_eligibility(db, user.employee_id)
    if not eligibility.allowed:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            eligibility.message,
            code=eligibility.code,
            extra={"until": eligibility.until.isoformat() if eligibility.until else None, "access": access},
        )

    if not access["canCheckIn"] or not access["canCheckOut"]:
        code = "EMPLOYEE_SUSPENDED" if access["status"] == "SUSPENDED" else "EMPLOYEE_ACCESS_RESTRICTED"
        msg = (
            "Attendance access is disabled during suspension."
            if access["status"] == "SUSPENDED"
            else "Employee account is not eligible for attendance."
        )
        raise AppError(status.HTTP_403_FORBIDDEN, msg, {"code": code, "access": access})

    if _has_overlapping_active_restriction(db, user.employee_id, date_str, date_str):
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Attendance is restricted for this account or selected date.",
            {"code": "ATTENDANCE_RESTRICTED"},
        )

    existing = db.scalars(
        select(AttendanceRecord)
        .where(
            AttendanceRecord.employee_id == user.employee_id,
            AttendanceRecord.work_date == date_str,
        )
        .order_by(AttendanceRecord.created_at.desc())
    ).first()

    incoming_loc = body.get("location") if isinstance(body.get("location"), dict) else None
    explicit_in_loc = body.get("checkInLocation") if isinstance(body.get("checkInLocation"), dict) else None
    explicit_out_loc = body.get("checkOutLocation") if isinstance(body.get("checkOutLocation"), dict) else None
    is_check_out_punch = bool(body.get("checkOut"))
    is_check_in_punch = bool(body.get("checkIn")) and not is_check_out_punch

    if existing:
        if body.get("checkIn") and not existing.check_in:
            existing.check_in = body.get("checkIn")
        if body.get("checkOut"):
            existing.check_out = body.get("checkOut")
        if body.get("workMode"):
            existing.work_mode = str(body.get("workMode"))
        if body.get("status"):
            existing.status = str(body.get("status"))
        if body.get("notes") is not None:
            existing.notes = body.get("notes")
        if isinstance(body.get("breaks"), list):
            existing.breaks_json = json.dumps(body.get("breaks"))
        if body.get("breakMinutes") is not None:
            try:
                existing.break_minutes = int(body.get("breakMinutes") or 0)
            except Exception:
                pass
        apply_punch_locations(
            existing,
            incoming_loc,
            explicit_check_in=explicit_in_loc,
            explicit_check_out=explicit_out_loc,
            is_check_in=is_check_in_punch,
            is_check_out=is_check_out_punch,
        )
        db.commit()
        check_in_loc, check_out_loc, unified_loc = resolve_record_locations(existing)
        return {
            "success": True,
            "id": existing.id,
            "updated": True,
            "checkInLocation": check_in_loc or None,
            "checkOutLocation": check_out_loc or None,
            "location": unified_loc,
        }

    att_id = _gen_id("att")
    new_rec = AttendanceRecord(
        id=att_id,
        employee_id=user.employee_id,
        work_date=date_str,
        check_in=body.get("checkIn"),
        check_out=body.get("checkOut"),
        work_mode=body.get("workMode") or "office",
        status=body.get("status") or "Present",
        notes=body.get("notes"),
    )
    apply_punch_locations(
        new_rec,
        incoming_loc,
        explicit_check_in=explicit_in_loc,
        explicit_check_out=explicit_out_loc,
        is_check_in=is_check_in_punch or bool(body.get("checkIn")),
        is_check_out=is_check_out_punch,
    )
    db.add(new_rec)
    db.commit()
    check_in_loc, check_out_loc, unified_loc = resolve_record_locations(new_rec)
    return {
        "success": True,
        "id": att_id,
        "updated": False,
        "checkInLocation": check_in_loc or None,
        "checkOutLocation": check_out_loc or None,
        "location": unified_loc,
    }


@router.get("/leaves")
def get_leaves(
    employeeId: str = "",
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    employee_ids = get_leave_accessible_employee_ids(db, user)
    role = _canonical_role(user.role)
    target_id = _clean(employeeId)
    if target_id and role in {
        "ADMIN",
        "HR",
        "HR_ADMIN",
        "MANAGER",
        "TEAM_LEAD",
    } and employee_ids is not None:
        employee_ids = [target_id] if target_id in employee_ids else []

    stmt = select(LeaveRequest, Employee).outerjoin(Employee, Employee.id == LeaveRequest.employee_id)
    if employee_ids is not None:
        stmt = stmt.where(LeaveRequest.employee_id.in_(employee_ids))
    elif target_id:
        stmt = stmt.where(LeaveRequest.employee_id == target_id)

    rows = db.execute(stmt.order_by(LeaveRequest.created_at.desc()).limit(200)).all()
    data = [
        {
            "id": lv.id,
            "employee_id": lv.employee_id,
            "leave_type": lv.leave_type,
            "start_date": lv.start_date,
            "end_date": lv.end_date,
            "days": lv.days,
            "reason": lv.reason,
            "status": lv.status,
            "reviewed_by": lv.reviewed_by,
            "created_at": lv.created_at,
            "employee_name": e.name if e else None,
            "department": e.department if e else None,
        }
        for lv, e in rows
    ]
    return {"count": len(data), "data": data}


@router.post("/leaves", status_code=status.HTTP_201_CREATED)
async def post_leave(
    request: Request,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    require_verified_tenant_context(db, user)
    body = await request.json()
    leave_type = _clean(body.get("leaveType"))
    start_date = _clean(body.get("startDate"))
    end_date = _clean(body.get("endDate"))
    if not leave_type or not start_date or not end_date:
        raise AppError(status.HTTP_400_BAD_REQUEST, "leaveType, startDate, and endDate are required.")
    if not is_valid_iso_date(start_date) or not is_valid_iso_date(end_date) or end_date < start_date:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Valid leave dates are required.")
    overlap = db.scalars(
        select(LeaveRequest).where(
            LeaveRequest.employee_id == user.employee_id,
            LeaveRequest.status.in_(["Pending", "Approved"]),
            LeaveRequest.start_date <= end_date,
            LeaveRequest.end_date >= start_date,
        )
    ).first()
    if overlap:
        raise AppError(status.HTTP_409_CONFLICT, "Overlapping leave request already exists.")

    lv_id = _gen_id("lv")
    leave = LeaveRequest(
        id=lv_id,
        employee_id=user.employee_id,
        leave_type=leave_type,
        start_date=start_date,
        end_date=end_date,
        days=float(body.get("days", 1)),
        reason=body.get("reason") or "",
        status="Pending",
    )
    db.add(leave)
    applicant = db.get(Employee, user.employee_id)
    _notify_leave_applicants(
        db,
        tenant_id=user.tenant_id,
        leave=leave,
        employee_name=applicant.name if applicant else user.employee_id,
    )
    db.commit()
    return {"success": True, "id": lv_id}


@router.patch("/leaves/{leave_id}")
async def patch_leave(
    leave_id: str,
    request: Request,
    user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    body = await request.json()
    next_status = _clean(body.get("status"))
    if next_status not in ("Pending", "Approved", "Rejected"):
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            "Invalid status. Must be Pending, Approved, or Rejected.",
        )

    employee_ids = get_leave_accessible_employee_ids(db, user)
    stmt = select(LeaveRequest).where(LeaveRequest.id == _clean(leave_id))
    if employee_ids is not None:
        stmt = stmt.where(LeaveRequest.employee_id.in_(employee_ids))
    lv = db.scalars(stmt).first()
    if not lv:
        raise AppError(status.HTTP_404_NOT_FOUND, "Leave request not found.")
    if lv.employee_id == user.employee_id:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "You cannot review your own leave request.",
            {"code": "SELF_REVIEW_FORBIDDEN"},
        )

    lv.status = next_status
    lv.reviewed_by = user.employee_id
    reviewer = db.get(Employee, user.employee_id)
    if next_status in {"Approved", "Rejected"}:
        _notify_leave_decision(
            db,
            leave=lv,
            status_value=next_status,
            reviewer_id=user.employee_id,
            reviewer_name=reviewer.name if reviewer else user.employee_id,
            tenant_id=user.tenant_id or "",
        )
    db.commit()
    return {"success": True, "id": lv.id, "status": next_status}


@router.get("/announcements")
def get_announcements(_user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(select(Announcement).order_by(Announcement.created_at.desc()).limit(100)).all()
    data = [
        {
            "id": a.id,
            "title": a.title,
            "message": a.message,
            "audience": a.audience,
            "priority": a.priority,
            "created_by": a.created_by,
            "created_at": a.created_at,
        }
        for a in rows
    ]
    return {"count": len(data), "data": data}


@router.post("/announcements", status_code=status.HTTP_201_CREATED)
async def post_announcement(
    request: Request,
    user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    body = await request.json()
    title = _clean(body.get("title"))
    message = _clean(body.get("message"))
    if not title or not message:
        raise AppError(status.HTTP_400_BAD_REQUEST, "title and message are required.")

    ann_id = _gen_id("ann")
    db.add(
        Announcement(
            id=ann_id,
            title=title,
            message=message,
            audience=_clean(body.get("audience")) or "ALL",
            priority=_clean(body.get("priority")) or "normal",
            created_by=user.employee_id,
        )
    )
    db.commit()
    return {"success": True, "id": ann_id}


@router.get("/holidays")
def get_holidays(_user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(select(Holiday).order_by(Holiday.holiday_date.asc())).all()
    data = [
        {
            "id": h.id,
            "title": h.title,
            "holiday_date": h.holiday_date,
            "category": h.category,
            "location": h.location,
            "created_at": h.created_at,
        }
        for h in rows
    ]
    return {"count": len(data), "data": data}


@router.post("/holidays", status_code=status.HTTP_201_CREATED)
async def post_holiday(
    request: Request,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    body = await request.json()
    title = _clean(body.get("title"))
    holiday_date = _clean(body.get("holidayDate"))
    if not title or not holiday_date:
        raise AppError(status.HTTP_400_BAD_REQUEST, "title and holidayDate are required.")

    hol_id = _gen_id("HOL")
    db.add(
        Holiday(
            id=hol_id,
            title=title,
            holiday_date=holiday_date,
            category=_clean(body.get("category")) or "Public",
            location=_clean(body.get("location")) or "All Locations",
        )
    )
    db.commit()
    return {"success": True, "id": hol_id}
