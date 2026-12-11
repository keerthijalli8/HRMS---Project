"""JWT authentication, RBAC role guards, and employee access restrictions."""

from __future__ import annotations

import hashlib
import hmac
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

import jwt
from fastapi import Depends, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.models.core import (
    Department,
    Employee,
    EmployeeAccessAction,
    EmployeeAccessRequest,
    Organization,
    TenantRecord,
    UserAccount,
)

HR_ROLES = {"SUPER_ADMIN", "ADMIN", "HR_ADMIN", "HR", "MANAGER"}
LEADERSHIP_ROLES = HR_ROLES | {"TEAM_LEAD"}
IT_TICKET_ROLES = HR_ROLES | {"IT_ADMIN"}


def _canonical_role(role: str | None) -> str:
    upper = (role or "EMPLOYEE").strip().upper()
    if upper in {"ADMINISTRATION", "ORGANIZATION ADMIN", "ORGANIZATION_ADMIN", "SYSTEM ADMINISTRATOR", "COMPANY ADMIN", "ADMINISTRATOR"}:
        return "ADMIN"
    return upper
TEMPORARY_SUSPENSION = "TEMPORARY_SUSPENSION"
PERMANENT_TERMINATION = "PERMANENT_TERMINATION"
IST = ZoneInfo("Asia/Kolkata")
bearer_scheme = HTTPBearer(auto_error=False)


def verify_pbkdf2_password(password: str, stored_hash: str) -> bool:
    """Verify passwords hashed with Node crypto.pbkdf2Sync(pwd, salt, 1000, 64, 'sha512')."""
    if ":" not in (stored_hash or ""):
        return False
    salt, original_hash = stored_hash.split(":", 1)
    derived = hashlib.pbkdf2_hmac("sha512", password.encode("utf-8"), salt.encode("utf-8"), 1000, dklen=64)
    return hmac.compare_digest(derived.hex(), original_hash)


def issue_access_token(
    user_id: str,
    employee_id: str,
    email: str,
    role: str,
    expires_hours: int = 12,
) -> str:
    now_utc = datetime.now(timezone.utc)
    payload = {
        "userId": user_id,
        "employeeId": employee_id,
        "email": email,
        "role": role,
        "iat": int(now_utc.timestamp()),
        "exp": int((now_utc + timedelta(hours=expires_hours)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


class AppError(Exception):
    """Domain/HTTP error formatted consistently for frontend apiClient."""

    def __init__(self, status_code: int, message: str, extra: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.extra = extra or {}


def today_ist() -> str:
    return datetime.now(IST).strftime("%Y-%m-%d")


def is_valid_iso_date(value: Any) -> bool:
    if not isinstance(value, str) or len(value) != 10:
        return False
    try:
        parsed = datetime.strptime(value, "%Y-%m-%d")
        return parsed.strftime("%Y-%m-%d") == value
    except ValueError:
        return False


def format_access_action(
    action: EmployeeAccessAction,
    employee: Employee,
    has_approved_reversal: bool,
    has_pending_request: bool,
    ref_date: str | None = None,
) -> dict[str, Any]:
    date_str = ref_date or today_ist()
    if action.record_status != "CONFIRMED":
        effective = action.record_status
    elif has_approved_reversal:
        effective = "REVERSED" if action.action_type == PERMANENT_TERMINATION else "CANCELLED"
    elif action.start_date > date_str:
        effective = "SCHEDULED"
    elif action.action_type == PERMANENT_TERMINATION:
        effective = "TERMINATED"
    elif action.end_date is not None and action.end_date < date_str:
        effective = "EXPIRED"
    else:
        effective = "SUSPENDED"

    return {
        "id": action.id,
        "employee_id": action.employee_id,
        "action_type": action.action_type,
        "reason": action.reason,
        "remarks": action.remarks,
        "start_date": action.start_date,
        "end_date": action.end_date,
        "original_end_date": action.original_end_date,
        "record_status": action.record_status,
        "previous_active_status": action.previous_active_status,
        "created_by": action.created_by,
        "created_by_role": action.created_by_role,
        "updated_by": action.updated_by,
        "updated_at": action.updated_at,
        "created_at": action.created_at,
        "employee_name": employee.name,
        "employee_role": employee.role,
        "department": employee.department,
        "designation": employee.designation,
        "has_approved_reversal": 1 if has_approved_reversal else 0,
        "has_pending_request": 1 if has_pending_request else 0,
        "effective_status": effective,
        "cancellation_pending": has_pending_request,
    }


def query_formatted_actions(
    db: Session,
    employee_id: str | None = None,
    role: str | None = None,
    action_id: str | None = None,
) -> list[dict[str, Any]]:
    stmt = select(EmployeeAccessAction, Employee).join(
        Employee, Employee.id == EmployeeAccessAction.employee_id
    )
    if employee_id:
        stmt = stmt.where(EmployeeAccessAction.employee_id == employee_id)
    if role and role != "ALL":
        stmt = stmt.where(Employee.role == role)
    if action_id:
        stmt = stmt.where(EmployeeAccessAction.id == action_id)

    rows = db.execute(stmt.order_by(EmployeeAccessAction.created_at.desc())).all()
    if not rows:
        return []

    action_ids = [action.id for action, _ in rows]
    reqs = db.scalars(
        select(EmployeeAccessRequest).where(EmployeeAccessRequest.action_id.in_(action_ids))
    ).all()

    reqs_by_action: dict[str, list[EmployeeAccessRequest]] = {}
    for req in reqs:
        reqs_by_action.setdefault(req.action_id, []).append(req)

    formatted: list[dict[str, Any]] = []
    for action, emp in rows:
        action_reqs = reqs_by_action.get(action.id, [])
        has_reversal = any(
            r.approval_status == "APPROVED"
            and (
                (
                    action.action_type == TEMPORARY_SUSPENSION
                    and r.request_type in ("CANCELLATION", "EARLY_REINSTATEMENT")
                )
                or (
                    action.action_type == PERMANENT_TERMINATION
                    and r.request_type == "TERMINATION_REVERSAL"
                )
            )
            for r in action_reqs
        )
        has_pending = any(r.approval_status == "PENDING" for r in action_reqs)
        formatted.append(format_access_action(action, emp, has_reversal, has_pending))

    return formatted


def get_employee_access_status(db: Session, employee_id: str) -> dict[str, Any]:
    emp = db.get(Employee, employee_id)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee ID not found.")

    actions = query_formatted_actions(db, employee_id=employee_id)
    termination = next((a for a in actions if a["effective_status"] == "TERMINATED"), None)
    suspension = next((a for a in actions if a["effective_status"] == "SUSPENDED"), None)
    scheduled_list = sorted(
        (a for a in actions if a["effective_status"] == "SCHEDULED"),
        key=lambda a: a["start_date"],
    )
    scheduled = scheduled_list[0] if scheduled_list else None

    if termination:
        return {
            "employeeId": employee_id,
            "employeeName": emp.name,
            "role": emp.role,
            "status": "TERMINATED",
            "canLogin": False,
            "canCheckIn": False,
            "canCheckOut": False,
            "actionId": termination["id"],
            "effectiveDate": termination["start_date"],
            "cancellationPending": termination["cancellation_pending"],
        }

    if int(emp.is_active) != 1:
        return {
            "employeeId": employee_id,
            "employeeName": emp.name,
            "role": emp.role,
            "status": "INACTIVE",
            "canLogin": False,
            "canCheckIn": False,
            "canCheckOut": False,
        }

    if suspension:
        return {
            "employeeId": employee_id,
            "employeeName": emp.name,
            "role": emp.role,
            "status": "SUSPENDED",
            "canLogin": True,
            "canCheckIn": False,
            "canCheckOut": False,
            "actionId": suspension["id"],
            "startDate": suspension["start_date"],
            "endDate": suspension["end_date"],
            "cancellationPending": suspension["cancellation_pending"],
        }

    return {
        "employeeId": employee_id,
        "employeeName": emp.name,
        "role": emp.role,
        "status": "ACTIVE",
        "canLogin": True,
        "canCheckIn": True,
        "canCheckOut": True,
        "scheduledAction": (
            {
                "id": scheduled["id"],
                "type": scheduled["action_type"],
                "startDate": scheduled["start_date"],
                "endDate": scheduled["end_date"],
            }
            if scheduled
            else None
        ),
    }


def resolve_employee_tenant_context(
    db: Session,
    employee: Employee,
) -> tuple[Organization | None, TenantRecord | None]:
    organization = (
        db.get(Organization, employee.organization_id)
        if employee.organization_id
        else None
    )
    tenant = (
        db.get(TenantRecord, organization.tenant_id)
        if organization and organization.tenant_id
        else None
    )
    return organization, tenant


def ensure_tenant_access(
    role: str,
    organization: Organization | None,
    tenant: TenantRecord | None,
) -> None:
    if role == "SUPER_ADMIN":
        return
    if organization and organization.status.strip().casefold() != "active":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Organization access is inactive.",
            {"code": "ORGANIZATION_INACTIVE"},
        )
    if tenant and tenant.status.strip().casefold() != "active":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Tenant access is inactive.",
            {"code": "TENANT_INACTIVE"},
        )


@dataclass
class CurrentUser:
    id: str | None
    employee_id: str
    email: str
    role: str
    account_status: str
    can_login: bool
    can_check_in: bool
    can_check_out: bool
    suspension: dict[str, Any] | None
    organization_id: str | None = None
    tenant_id: str | None = None
    organization_status: str | None = None
    tenant_status: str | None = None


def authenticate(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> CurrentUser:
    """Validate Bearer JWT issued by server/ or /api/v1/auth/login and verify employee access."""
    if not credentials or not credentials.credentials:
        raise AppError(
            status.HTTP_401_UNAUTHORIZED,
            "Authentication required. Missing Bearer token.",
        )

    token = credentials.credentials.strip()
    try:
        decoded = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise AppError(status.HTTP_401_UNAUTHORIZED, "Invalid or expired session token.")

    employee_id = decoded.get("employeeId")
    if not isinstance(employee_id, str) or not employee_id.strip():
        raise AppError(
            status.HTTP_401_UNAUTHORIZED,
            "Employee identity is missing from the session.",
        )

    employee_id = employee_id.strip()
    emp = db.get(Employee, employee_id)
    if not emp and isinstance(decoded.get("email"), str) and decoded["email"].strip():
        emp = db.scalars(
            select(Employee).where(func.lower(Employee.work_email) == decoded["email"].strip().lower())
        ).first()
    if not emp:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Employee account could not be verified.",
            {"code": "EMPLOYEE_NOT_FOUND"},
        )
    employee_id = emp.id

    account = db.scalars(
        select(UserAccount).where(UserAccount.employee_id == employee_id)
    ).first()
    if not account:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "User account could not be verified.",
            {"code": "USER_ACCOUNT_NOT_FOUND"},
        )
    if account.is_locked:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Your account is locked. Contact the administration.",
            {"code": "ACCOUNT_LOCKED"},
        )

    access = get_employee_access_status(db, employee_id)
    if access["status"] == "TERMINATED":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Your account access has been permanently revoked.",
            {
                "code": "ACCOUNT_TERMINATED",
                "status": access["status"],
                "effectiveDate": access.get("effectiveDate"),
                "canLogin": False,
                "canCheckIn": False,
                "canCheckOut": False,
            },
        )

    if not access["canLogin"]:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Your account is inactive. Contact the administration.",
            {"code": "ACCOUNT_INACTIVE"},
        )

    token_role = decoded.get("role") or "EMPLOYEE"
    if token_role != emp.role:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Your account permissions have changed. Please sign in again.",
            {"code": "ROLE_CHANGED"},
        )

    organization, tenant = resolve_employee_tenant_context(db, emp)
    ensure_tenant_access(emp.role, organization, tenant)

    suspension = (
        {
            "actionId": access["actionId"],
            "startDate": access["startDate"],
            "endDate": access["endDate"],
        }
        if access["status"] == "SUSPENDED"
        else None
    )

    return CurrentUser(
        id=decoded.get("userId"),
        employee_id=emp.id,
        email=emp.work_email,
        role=emp.role,
        account_status=access["status"],
        can_login=access["canLogin"],
        can_check_in=access["canCheckIn"],
        can_check_out=access["canCheckOut"],
        suspension=suspension,
        organization_id=organization.id if organization else None,
        tenant_id=tenant.id if tenant else None,
        organization_status=organization.status if organization else None,
        tenant_status=tenant.status if tenant else None,
    )


def require_tenant_context(user: CurrentUser = Depends(authenticate)) -> CurrentUser:
    if not user.tenant_id:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Tenant context is required for this resource.",
            {"code": "TENANT_CONTEXT_REQUIRED"},
        )
    return user


def require_verified_tenant_context(db: Session, user: CurrentUser) -> str:
    require_tenant_context(user)
    if not user.organization_id:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "A verified organization relationship is required for this resource.",
            {"code": "TENANT_CONTEXT_INVALID"},
        )

    employee = db.get(Employee, user.employee_id)
    if not employee or employee.organization_id != user.organization_id:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "The authenticated employee is not linked to the verified organization.",
            {"code": "TENANT_CONTEXT_INVALID"},
        )

    organization, tenant = resolve_employee_tenant_context(db, employee)
    if not organization or not tenant or tenant.id != user.tenant_id:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "The authenticated employee does not have a verified tenant relationship.",
            {"code": "TENANT_CONTEXT_INVALID"},
        )
    if (organization.status or "").strip().casefold() != "active":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Organization access is inactive.",
            {"code": "ORGANIZATION_INACTIVE"},
        )
    if (tenant.status or "").strip().casefold() != "active":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Tenant access is inactive.",
            {"code": "TENANT_INACTIVE"},
        )
    return tenant.id


def get_leave_accessible_employee_ids(
    db: Session,
    user: CurrentUser,
) -> list[str] | None:
    role = (user.role or "").strip().upper()
    if role == "SUPER_ADMIN":
        return None

    tenant_id = require_verified_tenant_context(db, user)
    if role not in {"ADMIN", "HR", "HR_ADMIN", "MANAGER", "TEAM_LEAD"}:
        return [user.employee_id]

    stmt = (
        select(Employee.id)
        .join(Organization, Employee.organization_id == Organization.id)
        .join(TenantRecord, Organization.tenant_id == TenantRecord.id)
        .where(
            Organization.tenant_id == tenant_id,
            func.lower(func.trim(Organization.status)) == "active",
            func.lower(func.trim(TenantRecord.status)) == "active",
        )
    )

    if role == "MANAGER":
        stmt = (
            stmt.join(
                Department,
                func.lower(func.trim(Department.name))
                == func.lower(func.trim(Employee.department)),
            )
            .where(
                Department.manager_id == user.employee_id,
                func.lower(func.trim(Department.status)) == "active",
            )
        )
        employee_ids = list(db.scalars(stmt).all())
        if user.employee_id not in employee_ids:
            employee_ids.append(user.employee_id)
        return employee_ids
    if role == "TEAM_LEAD":
        return [user.employee_id]

    return list(db.scalars(stmt).all())


def require_hr(user: CurrentUser = Depends(authenticate)) -> CurrentUser:
    if _canonical_role(user.role) not in HR_ROLES:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Access denied. HR/Admin permissions required.",
        )
    if user.account_status != "ACTIVE":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Administrative access is restricted for this account.",
            {"code": "ACCOUNT_RESTRICTED"},
        )
    return user


def require_leadership(user: CurrentUser = Depends(authenticate)) -> CurrentUser:
    if _canonical_role(user.role) not in LEADERSHIP_ROLES:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Access denied. Leadership/HR permissions required.",
        )
    if user.account_status != "ACTIVE":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Administrative access is restricted for this account.",
            {"code": "ACCOUNT_RESTRICTED"},
        )
    return user


def require_super_admin(user: CurrentUser = Depends(authenticate)) -> CurrentUser:
    if _canonical_role(user.role) != "SUPER_ADMIN" or user.account_status != "ACTIVE":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Super Admin permission required.",
        )
    return user


def require_roles(*allowed_roles: str):
    """Reusable FastAPI dependency factory for dashboard-level RBAC."""

    normalized_allowed = {_canonical_role(r) for r in allowed_roles}

    def _checker(user: CurrentUser = Depends(authenticate)) -> CurrentUser:
        if _canonical_role(user.role) not in normalized_allowed:
            raise AppError(
                status.HTTP_403_FORBIDDEN,
                "Insufficient permissions for this resource.",
            )
        if user.account_status != "ACTIVE":
            raise AppError(
                status.HTTP_403_FORBIDDEN,
                "Access is restricted for this account.",
                {"code": "ACCOUNT_RESTRICTED"},
            )
        return user

    return _checker
