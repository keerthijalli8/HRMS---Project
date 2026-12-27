"""Employee directory and profile management endpoints."""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    HR_ROLES,
    AppError,
    CurrentUser,
    _canonical_role,
    authenticate,
    get_task_team_employee_ids,
    hash_pbkdf2_password,
    require_hr,
    require_roles,
    require_tenant_context,
    revoke_employee_sessions,
)
from app.deps import require_permission
from app.models.core import Employee, NotificationItem, Organization, UserAccount
from app.services.email_delivery import send_employee_credentials_email

VALID_SYSTEM_ROLES = {
    "EMPLOYEE",
    "TEAM_LEAD",
    "MANAGER",
    "HR",
    "HR_ADMIN",
    "IT_ADMIN",
    "ADMIN",
    "TENANT_ADMIN",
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
    password: str | None = None
    profile: dict[str, Any] | None = None
    sendCredentialsEmail: bool = True
    loginUrl: str | None = None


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
        if not user.tenant_id:
            raise AppError(
                403,
                "An explicit tenant context is required for employee access.",
                {"code": "PLATFORM_SCOPE_REQUIRED"},
            )
        return user.tenant_id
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
def list_employees(
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
    includeInactive: bool = Query(default=False),
    taskAssignees: bool = Query(default=False),
):
    tenant_id = _tenant_scope(user)
    stmt = select(Employee)
    # Never expose platform SUPER_ADMIN accounts as regular HR employees
    if (user.role or "").strip().upper() != "SUPER_ADMIN" or taskAssignees:
        stmt = stmt.where(func.upper(func.trim(Employee.role)) != "SUPER_ADMIN")
    if taskAssignees:
        role = _canonical_role(user.role)
        if role not in HR_ROLES and role != "TEAM_LEAD":
            raise AppError(status.HTTP_403_FORBIDDEN, "Only managers and HR can load task assignees.")
        stmt = stmt.where(
            Employee.is_active == 1,
            func.upper(func.trim(Employee.employment_status)) == "ACTIVE",
        )
        if role in {"MANAGER", "TEAM_LEAD"}:
            employee_ids = [
                employee_id
                for employee_id in get_task_team_employee_ids(db, user)
                if employee_id != user.employee_id
            ]
            if not employee_ids:
                return {"count": 0, "data": []}
            stmt = stmt.where(Employee.id.in_(employee_ids))
    if tenant_id is not None:
        stmt = stmt.join(Employee.organization).where(Organization.tenant_id == tenant_id)
    rows = db.scalars(stmt.order_by(Employee.name.asc())).all()
    show_inactive = includeInactive and not taskAssignees
    items = [
        _serialize_employee(e)
        for e in rows
        if show_inactive or getattr(e, "is_active", 1) != 0
    ]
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
    user: CurrentUser = Depends(require_permission("Employees", "Add Employee")),
    db: Session = Depends(get_db),
):
    organization_id = _creation_organization_id(user)
    emp_id = (payload.id or f"EMP-{secrets.randbelow(8000) + 2000}").strip()
    work_email = payload.workEmail.strip().lower()
    normalized_role = _normalize_system_role(payload.role, user)

    if isinstance(db, Session):
        existing_emp = db.scalars(
            select(Employee).where(
                or_(
                    func.lower(Employee.id) == emp_id.lower(),
                    func.lower(Employee.work_email) == work_email,
                )
            )
        ).first()
        if existing_emp:
            raise AppError(
                status.HTTP_409_CONFLICT,
                f"Employee already exists with ID '{existing_emp.id}' or email '{existing_emp.work_email}'.",
            )

    emp = Employee(
        id=emp_id,
        name=payload.name.strip(),
        work_email=work_email,
        department=payload.department.strip(),
        designation=payload.designation.strip(),
        role=normalized_role,
        phone=payload.phone.strip() if payload.phone else None,
        work_mode=payload.workMode.strip().lower(),
        joining_date=payload.joiningDate,
        profile_json=json.dumps(payload.profile or {}),
        is_active=1,
        face_enrolled=0,
        organization_id=organization_id,
    )
    db.add(emp)
    if isinstance(db, Session):
        db.flush()
        existing_user = db.scalars(
            select(UserAccount).where(
                or_(
                    UserAccount.employee_id == emp_id,
                    func.lower(UserAccount.email) == work_email,
                )
            )
        ).first()
    else:
        existing_user = True
    created_initial_password: str | None = None
    if not existing_user:
        initial_password = (payload.password or "").strip() or "Employee@123"
        created_initial_password = initial_password
        db.add(
            UserAccount(
                id=f"usr-{secrets.token_hex(6)}",
                employee_id=emp_id,
                email=work_email,
                password_hash=hash_pbkdf2_password(initial_password),
                role=normalized_role,
                face_login_policy="OPTIONAL",
                failed_face_attempts=0,
                is_locked=0,
            )
        )
        db.add(
            NotificationItem(
                id=f"notif_{secrets.token_hex(5)}",
                employee_id=emp_id,
                category="system",
                icon="user-check",
                title=f"Welcome to TechnoMold HRMS ({emp_id})",
                message=(
                    f"Your employee login account ({work_email}) has been activated for {payload.designation.strip()} ({payload.department.strip()})."
                ),
                is_read=0,
                meta_json=json.dumps({"employeeId": emp_id, "tenantId": organization_id}),
            )
        )

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_400_BAD_REQUEST, f"Employee already exists or invalid data: {exc.orig}")

    email_result: dict[str, Any] = {
        "emailStatus": "skipped",
        "emailSent": False,
        "mailtoUrl": None,
        "emailMessage": None,
    }
    if created_initial_password and payload.sendCredentialsEmail:
        sent_meta = send_employee_credentials_email(
            to_email=work_email,
            employee_id=emp_id,
            employee_name=payload.name.strip(),
            department=payload.department.strip(),
            designation=payload.designation.strip(),
            role=normalized_role,
            initial_password=created_initial_password,
            joining_date=payload.joiningDate,
            login_url=payload.loginUrl,
        )
        email_result = {
            "emailStatus": sent_meta.get("emailStatus"),
            "emailSent": bool(sent_meta.get("emailSent")),
            "mailtoUrl": sent_meta.get("mailtoUrl"),
            "emailMessage": sent_meta.get("message"),
        }

    return {
        "success": True,
        "id": emp_id,
        "data": _serialize_employee(emp),
        **email_result,
    }


class SendCredentialsPayload(BaseModel):
    password: str | None = None
    loginUrl: str | None = None
    role: str | None = None


@router.post("/{employee_id}/send-credentials")
def send_or_reset_employee_credentials(
    employee_id: str,
    payload: SendCredentialsPayload,
    user: CurrentUser = Depends(require_permission("Employees", "Edit Employee")),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, employee_id, user)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee not found.")

    initial_password = (payload.password or "").strip() or "Employee@123"
    normalized_role = _normalize_system_role(payload.role, user) if payload.role else (emp.role or "EMPLOYEE")
    emp.is_active = 1
    emp.role = normalized_role

    user_account = db.scalars(
        select(UserAccount).where(
            or_(
                func.lower(UserAccount.employee_id) == emp.id.lower(),
                func.lower(UserAccount.email) == emp.work_email.lower(),
            )
        )
    ).first()
    if user_account:
        user_account.password_hash = hash_pbkdf2_password(initial_password)
        user_account.role = normalized_role
        user_account.is_locked = 0
        user_account.failed_face_attempts = 0
    else:
        db.add(
            UserAccount(
                id=f"usr-{secrets.token_hex(6)}",
                employee_id=emp.id,
                email=emp.work_email.lower(),
                password_hash=hash_pbkdf2_password(initial_password),
                role=normalized_role,
                face_login_policy="OPTIONAL",
                failed_face_attempts=0,
                is_locked=0,
            )
        )

    db.commit()

    sent_meta = send_employee_credentials_email(
        to_email=emp.work_email,
        employee_id=emp.id,
        employee_name=emp.name,
        department=emp.department,
        designation=emp.designation,
        role=normalized_role,
        initial_password=initial_password,
        joining_date=emp.joining_date,
        login_url=payload.loginUrl,
    )
    return {
        "success": True,
        "id": emp.id,
        "data": _serialize_employee(emp),
        "emailStatus": sent_meta.get("emailStatus"),
        "emailSent": bool(sent_meta.get("emailSent")),
        "mailtoUrl": sent_meta.get("mailtoUrl"),
        "emailMessage": sent_meta.get("message"),
    }


@router.patch("/{employee_id}")
def update_employee(
    employee_id: str,
    payload: EmployeeUpdate,
    user: CurrentUser = Depends(require_permission("Employees", "Edit Employee")),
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
        if not payload.isActive and isinstance(db, Session):
            user_account = db.scalars(
                select(UserAccount).where(UserAccount.employee_id == emp.id)
            ).first()
            if user_account:
                user_account.is_locked = 1
            revoke_employee_sessions(db, emp.id, bump_token_version=True)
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
    user: CurrentUser = Depends(require_permission("Employees", "Delete Employee")),
    db: Session = Depends(get_db),
):
    emp = _employee_for_user(db, employee_id, user)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee not found.")
    if emp.id.strip().lower() == (user.employee_id or "").strip().lower():
        raise AppError(status.HTTP_400_BAD_REQUEST, "You cannot delete your own account.")
    emp.is_active = 0
    if isinstance(db, Session):
        user_account = db.scalars(
            select(UserAccount).where(UserAccount.employee_id == emp.id)
        ).first()
        if user_account:
            user_account.is_locked = 1
        revoke_employee_sessions(db, emp.id, bump_token_version=True)
    db.commit()
    return {"success": True, "id": emp.id}
