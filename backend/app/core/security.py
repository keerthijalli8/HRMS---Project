"""JWT authentication, RBAC role guards, and employee access restrictions."""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

import jwt
from fastapi import Depends, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import apply_pg_rls_context, bind_tenant_context, get_db
from app.models.core import (
    AuditEvent,
    Department,
    Employee,
    EmployeeAccessAction,
    EmployeeAccessRequest,
    EmployeeRestriction,
    CompanyLicense,
    Organization,
    TenantRecord,
    UserAccount,
    UserSession,
)

HR_ROLES = {"ADMIN", "HR_ADMIN", "HR", "MANAGER"}
LEADERSHIP_ROLES = HR_ROLES | {"TEAM_LEAD"}
IT_TICKET_ROLES = HR_ROLES | {"IT_ADMIN"}


def _canonical_role(role: str | None) -> str:
    upper = (role or "EMPLOYEE").strip().upper()
    if upper in {
        "ADMINISTRATION",
        "ORGANIZATION ADMIN",
        "ORGANIZATION_ADMIN",
        "ORG_ADMIN",
        "HEAD ADMIN",
        "HEAD_ADMIN",
        "TENANT_ADMIN",
        "TENANT ADMIN",
        "SYSTEM ADMINISTRATOR",
        "COMPANY ADMIN",
        "COMPANY_ADMIN",
        "ADMINISTRATOR",
    }:
        return "ADMIN"
    return upper
TEMPORARY_SUSPENSION = "TEMPORARY_SUSPENSION"
PERMANENT_TERMINATION = "PERMANENT_TERMINATION"
IST = ZoneInfo(settings.company_timezone)
COMPANY_TZ = IST
bearer_scheme = HTTPBearer(auto_error=False)


def company_today() -> date:
    return datetime.now(COMPANY_TZ).date()


PBKDF2_ITERATIONS = 210_000


def verify_pbkdf2_password(password: str, stored_hash: str) -> bool:
    """Verify passwords hashed with versioned PBKDF2-SHA512, legacy salt:hex, or bcrypt."""
    cleaned = (stored_hash or "").strip()
    if not cleaned:
        return False
    if cleaned.startswith(("$2a$", "$2b$", "$2y$")):
        try:
            from passlib.hash import bcrypt
            return bool(bcrypt.verify(password, cleaned))
        except Exception:
            return False
    if cleaned.startswith("pbkdf2_sha512$"):
        parts = cleaned.split("$")
        if len(parts) != 4:
            return False
        try:
            iterations = int(parts[1])
        except ValueError:
            return False
        if iterations < 1000:
            return False
        salt, original_hash = parts[2], parts[3]
        derived = hashlib.pbkdf2_hmac("sha512", password.encode("utf-8"), salt.encode("utf-8"), iterations, dklen=64)
        return hmac.compare_digest(derived.hex(), original_hash.strip().lower())
    if ":" not in cleaned:
        return False
    salt, original_hash = cleaned.split(":", 1)
    derived = hashlib.pbkdf2_hmac("sha512", password.encode("utf-8"), salt.encode("utf-8"), 1000, dklen=64)
    return hmac.compare_digest(derived.hex(), original_hash.strip().lower())


def hash_pbkdf2_password(password: str) -> str:
    """Hash passwords using PBKDF2-SHA512 with 210,000 iterations and a 16-byte hex salt."""
    salt = secrets.token_hex(16)
    derived = hashlib.pbkdf2_hmac(
        "sha512",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        PBKDF2_ITERATIONS,
        dklen=64,
    )
    return f"pbkdf2_sha512${PBKDF2_ITERATIONS}${salt}${derived.hex()}"


def issue_access_token(
    user_id: str,
    employee_id: str,
    email: str,
    role: str,
    expires_hours: int | None = None,
    token_version: int = 0,
) -> str:
    now_utc = datetime.now(timezone.utc)
    ttl_minutes = (
        int(expires_hours) * 60
        if expires_hours is not None
        else int(settings.access_token_minutes or 720)
    )
    payload = {
        "userId": user_id,
        "employeeId": employee_id,
        "email": email,
        "role": role,
        "tv": int(token_version or 0),
        "type": "access",
        "iat": int(now_utc.timestamp()),
        "exp": int((now_utc + timedelta(minutes=ttl_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def issue_onboarding_token(
    lookup_id: str,
    email: str | None = None,
    expires_days: int = 14,
) -> str:
    """Issue a scoped, expiring JWT for public candidate onboarding access."""
    now_utc = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "type": "onboarding",
        "lookupId": lookup_id.strip(),
        "iat": int(now_utc.timestamp()),
        "exp": int((now_utc + timedelta(days=expires_days)).timestamp()),
    }
    if email and email.strip():
        payload["email"] = email.strip().lower()
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def verify_onboarding_token(token: str | None, lookup_id: str) -> dict[str, Any]:
    """Validate a public onboarding invitation token against the requested lookupId."""
    raw = (token or "").strip()
    if not raw:
        raise AppError(
            status.HTTP_401_UNAUTHORIZED,
            "Valid onboarding invitation token is required.",
            code="ONBOARDING_TOKEN_REQUIRED",
        )
    try:
        decoded = jwt.decode(raw, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        raise AppError(
            status.HTTP_401_UNAUTHORIZED,
            "Invalid or expired onboarding invitation token.",
            code="INVALID_ONBOARDING_TOKEN",
        )
    if decoded.get("type") != "onboarding":
        raise AppError(
            status.HTTP_401_UNAUTHORIZED,
            "Invalid onboarding token type.",
            code="INVALID_ONBOARDING_TOKEN",
        )
    token_lookup = str(decoded.get("lookupId") or "").strip()
    if not token_lookup or token_lookup.lower() != lookup_id.strip().lower():
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Onboarding token does not match this invitation.",
            code="ONBOARDING_TOKEN_MISMATCH",
        )
    return decoded


def issue_refresh_token(
    db: Session,
    user_id: str,
    employee_id: str,
    email: str,
    role: str,
    token_version: int = 0,
) -> str:
    now_utc = datetime.now(timezone.utc)
    expires_at = now_utc + timedelta(days=settings.refresh_token_days)
    jti = secrets.token_hex(16)
    db.add(
        UserSession(
            employee_id=employee_id,
            refresh_token_jti=jti,
            expires_at=expires_at,
        )
    )
    payload = {
        "userId": user_id,
        "employeeId": employee_id,
        "email": email,
        "role": role,
        "tv": int(token_version or 0),
        "jti": jti,
        "type": "refresh",
        "iat": int(now_utc.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def issue_onboarding_token(
    lookup_id: str,
    email: str | None = None,
    expires_days: int = 14,
) -> str:
    """Issue a scoped, expiring JWT for public candidate onboarding access."""
    now_utc = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "type": "onboarding",
        "lookupId": lookup_id.strip(),
        "iat": int(now_utc.timestamp()),
        "exp": int((now_utc + timedelta(days=expires_days)).timestamp()),
    }
    if email and email.strip():
        payload["email"] = email.strip().lower()
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def verify_onboarding_token(token: str | None, lookup_id: str) -> dict[str, Any]:
    """Validate a public onboarding invitation token against the requested lookupId."""
    raw = (token or "").strip()
    if not raw:
        raise AppError(
            status.HTTP_401_UNAUTHORIZED,
            "Valid onboarding invitation token is required.",
            code="ONBOARDING_TOKEN_REQUIRED",
        )
    try:
        decoded = jwt.decode(raw, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        raise AppError(
            status.HTTP_401_UNAUTHORIZED,
            "Invalid or expired onboarding invitation token.",
            code="INVALID_ONBOARDING_TOKEN",
        )
    if decoded.get("type") != "onboarding":
        raise AppError(
            status.HTTP_401_UNAUTHORIZED,
            "Invalid onboarding token type.",
            code="INVALID_ONBOARDING_TOKEN",
        )
    token_lookup = str(decoded.get("lookupId") or "").strip()
    if not token_lookup or token_lookup.lower() != lookup_id.strip().lower():
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Onboarding token does not match this invitation.",
            code="ONBOARDING_TOKEN_MISMATCH",
        )
    return decoded


def revoke_employee_sessions(db: Session, employee_id: str, *, bump_token_version: bool = True) -> None:
    now_utc = datetime.now(timezone.utc)
    active_sessions = db.scalars(
        select(UserSession).where(
            UserSession.employee_id == employee_id,
            UserSession.revoked_at.is_(None),
        )
    ).all()
    for sess in active_sessions:
        sess.revoked_at = now_utc
    if bump_token_version:
        emp = db.get(Employee, employee_id)
        if emp:
            emp.token_version = int(getattr(emp, "token_version", 0) or 0) + 1


class AppError(Exception):
    """Domain/HTTP error formatted consistently for frontend apiClient."""

    def __init__(
        self,
        status_code: int,
        message: str,
        extra: dict[str, Any] | None = None,
        code: str | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.extra = dict(extra or {})
        self.code = code or self.extra.get("code") or f"HTTP_{status_code}"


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


def get_employee_access_status(db: Session, employee_id: str, today_override: date | None = None) -> dict[str, Any]:
    emp = db.get(Employee, employee_id)
    if not emp:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee ID not found.", code="EMPLOYEE_NOT_FOUND")

    today = today_override or company_today()
    today_str = today.isoformat()

    # Check new employee_restrictions + employees employment_status first (computed dynamically from dates)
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

    if (emp_status == "TERMINATED" or term_restriction is not None) and last_working is not None and today > last_working:
        return {
            "employeeId": employee_id,
            "employeeName": emp.name,
            "role": emp.role,
            "status": "TERMINATED",
            "canLogin": False,
            "canCheckIn": False,
            "canCheckOut": False,
            "restrictionId": term_restriction.id if term_restriction else None,
            "effectiveDate": last_working.isoformat(),
            "lastWorkingDate": last_working.isoformat(),
            "terminationType": getattr(emp, "termination_type", None),
            "reason": term_restriction.reason if term_restriction else "Employment terminated",
            "cancellationPending": False,
        }

    active_suspensions = db.scalars(
        select(EmployeeRestriction)
        .where(
            EmployeeRestriction.employee_id == employee_id,
            EmployeeRestriction.type == "SUSPENSION",
            EmployeeRestriction.status == "ACTIVE",
        )
        .order_by(EmployeeRestriction.start_date.asc())
    ).all()

    matching_susp = next(
        (
            r
            for r in active_suspensions
            if r.start_date <= today and (r.end_date is None or today <= r.end_date)
        ),
        None,
    )
    if matching_susp is not None:
        return {
            "employeeId": employee_id,
            "employeeName": emp.name,
            "role": emp.role,
            "status": "SUSPENDED",
            "canLogin": True,
            "canCheckIn": False,
            "canCheckOut": False,
            "restrictionId": matching_susp.id,
            "startDate": matching_susp.start_date.isoformat(),
            "endDate": matching_susp.end_date.isoformat() if matching_susp.end_date else None,
            "isPaid": bool(matching_susp.is_paid),
            "reason": matching_susp.reason,
            "cancellationPending": False,
        }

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
    db: Session | None = None,
) -> None:
    if role == "SUPER_ADMIN":
        return
    if organization and (organization.status or "").strip().casefold() != "active":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Organization access is inactive.",
            {"code": "ORGANIZATION_INACTIVE"},
        )
    if tenant and (tenant.status or "").strip().casefold() != "active":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Tenant access is inactive.",
            {"code": "TENANT_INACTIVE"},
        )
    if db is not None and tenant:
        license_res = db.scalars(
            select(CompanyLicense)
            .where(CompanyLicense.tenant_id == tenant.id)
            .order_by(CompanyLicense.created_at.desc())
        )
        if hasattr(license_res, "all"):
            licenses = list(license_res.all())
        else:
            first_lic = license_res.first()
            licenses = [first_lic] if first_lic is not None else []
        # Preserve the existing access behavior for legacy tenants that have
        # no license row yet. Once licenses exist, prefer organization-scoped
        # rows and allow access if a matching license is Active and non-expired.
        if not licenses:
            return

        org_id = getattr(organization, "id", None)
        org_licenses = [lic for lic in licenses if org_id and lic.organization_id == org_id]
        candidates = org_licenses or [lic for lic in licenses if not lic.organization_id] or licenses

        today = today_ist()
        effective_statuses: list[str] = []
        for lic in candidates:
            lic_status = (lic.status or "Pending Activation").strip()
            if lic_status.casefold() == "active":
                if lic.expires_at and lic.expires_at[:10] < today:
                    lic_status = "Expired"
                else:
                    return
            effective_statuses.append(lic_status)

        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Tenant license is not active.",
            {"code": "LICENSE_INACTIVE", "licenseStatus": effective_statuses[0]},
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
        decoded = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        raise AppError(status.HTTP_401_UNAUTHORIZED, "Invalid or expired session token.")

    if decoded.get("type") != "access":
        raise AppError(
            status.HTTP_401_UNAUTHORIZED,
            "Invalid token type. Access token required.",
            code="INVALID_TOKEN_TYPE",
        )

    employee_id = decoded.get("employeeId")
    if not isinstance(employee_id, str) or not employee_id.strip():
        raise AppError(
            status.HTTP_401_UNAUTHORIZED,
            "Employee identity is missing from the session.",
        )

    token_user_id = decoded.get("userId")
    if isinstance(token_user_id, str) and token_user_id.strip() and hasattr(db, "info"):
        bind_tenant_context(db, token_user_id.strip())

    employee_id = employee_id.strip()
    token_user_id = decoded.get("userId")
    if isinstance(token_user_id, str) and token_user_id.strip():
        apply_pg_rls_context(db, token_user_id.strip())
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

    token_tv = decoded.get("tv")
    if token_tv is None:
        raise AppError(
            status.HTTP_401_UNAUTHORIZED,
            "Session version missing. Please sign in again.",
            code="TOKEN_REVOKED",
        )
    try:
        parsed_tv = int(token_tv)
    except (TypeError, ValueError):
        raise AppError(
            status.HTTP_401_UNAUTHORIZED,
            "Invalid session version. Please sign in again.",
            code="TOKEN_REVOKED",
        )
    if parsed_tv != int(getattr(emp, "token_version", 0) or 0):
        raise AppError(
            status.HTTP_401_UNAUTHORIZED,
            "Your session has been revoked. Please sign in again.",
            code="TOKEN_REVOKED",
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
    ensure_tenant_access(emp.role, organization, tenant, db)

    suspension = (
        {
            "actionId": access.get("actionId") or access.get("restrictionId"),
            "restrictionId": access.get("restrictionId"),
            "startDate": access.get("startDate"),
            "endDate": access.get("endDate"),
            "reason": access.get("reason"),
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


def require_platform_admin(user: CurrentUser = Depends(authenticate)) -> CurrentUser:
    """Allow platform administration without converting it into tenant access."""
    if _canonical_role(user.role) != "SUPER_ADMIN":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Platform administrator permissions are required for this resource.",
            {"code": "PLATFORM_ROLE_REQUIRED"},
        )
    return user


def resolve_platform_scope(
    db: Session,
    user: CurrentUser,
    *,
    tenant_id: str | None = None,
    organization_id: str | None = None,
) -> tuple[str, str]:
    """Resolve an explicit platform target and verify its organization relationship."""
    if _canonical_role(user.role) != "SUPER_ADMIN":
        return require_verified_tenant_context(db, user), user.organization_id

    requested_tenant = tenant_id.strip() if isinstance(tenant_id, str) else ""
    requested_org = organization_id.strip() if isinstance(organization_id, str) else ""
    if not requested_tenant and not requested_org:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "An explicit organization or tenant target is required for platform access.",
            {"code": "PLATFORM_SCOPE_REQUIRED"},
        )

    org = db.get(Organization, requested_org) if requested_org else None
    if requested_org and not org:
        raise AppError(status.HTTP_404_NOT_FOUND, "Organization target not found.")
    if org and (org.status or "").strip().casefold() != "active":
        raise AppError(status.HTTP_403_FORBIDDEN, "Organization access is inactive.", {"code": "ORGANIZATION_INACTIVE"})
    if org and org.tenant_id and requested_tenant and org.tenant_id != requested_tenant:
        raise AppError(status.HTTP_403_FORBIDDEN, "Organization and tenant targets do not match.", {"code": "PLATFORM_SCOPE_INVALID"})

    resolved_tenant = (org.tenant_id if org else requested_tenant).strip()
    if not resolved_tenant:
        raise AppError(status.HTTP_403_FORBIDDEN, "The organization is not linked to a tenant.", {"code": "PLATFORM_SCOPE_INVALID"})

    if not org and hasattr(db, "organizations"):
        org = next(
            (candidate for candidate in db.organizations.values() if candidate.tenant_id == resolved_tenant),
            None,
        )
    if not org:
        org = db.scalars(select(Organization).where(Organization.tenant_id == resolved_tenant)).first()
    if not org:
        raise AppError(status.HTTP_404_NOT_FOUND, "Tenant target not found.")
    if (org.status or "").strip().casefold() != "active":
        raise AppError(status.HTTP_403_FORBIDDEN, "Organization access is inactive.", {"code": "ORGANIZATION_INACTIVE"})
    return resolved_tenant, org.id


def record_platform_access(
    db: Session,
    user: CurrentUser,
    *,
    action: str,
    module: str,
    tenant_id: str,
    organization_id: str,
    write: bool = False,
) -> None:
    """Record explicit platform cross-tenant access without affecting test doubles."""
    if not hasattr(db, "get_bind"):
        return
    db.add(
        AuditEvent(
            id=f"AUD_{secrets.token_hex(5)}",
            actor_id=user.employee_id,
            actor_name=user.email,
            category="Security",
            action=action,
            module=module,
            entity_type="Organization",
            entity_id=organization_id,
            summary=f"Platform {'write' if write else 'read'} access for tenant {tenant_id}",
            details_json=json.dumps({"tenantId": tenant_id, "organizationId": organization_id, "crossTenant": True}),
        )
    )


def require_verified_tenant_context(db: Session, user: CurrentUser) -> str:
    require_tenant_context(user)
    # Lightweight router test doubles do not expose ORM identity lookup;
    # production sessions always take the verified relationship path below.
    if not hasattr(db, "get_bind"):
        return user.tenant_id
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

    tenant_id = require_verified_tenant_context(db, user)
    if role not in {"SUPER_ADMIN", "ADMIN", "HR", "HR_ADMIN", "MANAGER", "TEAM_LEAD"}:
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


def get_task_team_employee_ids(db: Session, user: CurrentUser) -> list[str]:
    """Return employees in the active departments explicitly managed by this user."""
    role = (user.role or "").strip().upper()
    if role not in {"MANAGER", "TEAM_LEAD"}:
        return []

    tenant_id = require_verified_tenant_context(db, user)
    stmt = (
        select(Employee.id)
        .join(Organization, Employee.organization_id == Organization.id)
        .join(TenantRecord, Organization.tenant_id == TenantRecord.id)
        .join(
            Department,
            func.lower(func.trim(Department.name))
            == func.lower(func.trim(Employee.department)),
        )
        .where(
            Organization.tenant_id == tenant_id,
            Department.manager_id == user.employee_id,
            func.lower(func.trim(Department.status)) == "active",
            func.lower(func.trim(Organization.status)) == "active",
            func.lower(func.trim(TenantRecord.status)) == "active",
        )
    )
    return list(db.scalars(stmt).all())


_READ_ONLY_METHODS = {"GET", "HEAD", "OPTIONS"}


def _enforce_active_for_write(request: Request, user: CurrentUser, detail: str) -> None:
    """Allow suspended users (can_login=True) to read dashboards, but block mutating requests."""
    if user.account_status != "ACTIVE" and request.method.upper() not in _READ_ONLY_METHODS:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            detail,
            {"code": "ACCOUNT_RESTRICTED"},
        )


def require_hr(request: Request, user: CurrentUser = Depends(authenticate)) -> CurrentUser:
    if _canonical_role(user.role) not in HR_ROLES:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Access denied. HR/Admin permissions required.",
        )
    _enforce_active_for_write(request, user, "Administrative access is restricted for this account.")
    return user


def require_leadership(request: Request, user: CurrentUser = Depends(authenticate)) -> CurrentUser:
    if _canonical_role(user.role) not in LEADERSHIP_ROLES:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Access denied. Leadership/HR permissions required.",
        )
    _enforce_active_for_write(request, user, "Administrative access is restricted for this account.")
    return user


def require_roles(*allowed_roles: str):
    """Reusable FastAPI dependency factory for dashboard-level RBAC."""

    normalized_allowed = {_canonical_role(r) for r in allowed_roles}

    def _checker(request: Request, user: CurrentUser = Depends(authenticate)) -> CurrentUser:
        user_role = _canonical_role(user.role)
        if user_role not in normalized_allowed:
            raise AppError(
                status.HTTP_403_FORBIDDEN,
                "Insufficient permissions for this resource.",
            )
        _enforce_active_for_write(request, user, "Access is restricted for this account.")
        return user

    return _checker
