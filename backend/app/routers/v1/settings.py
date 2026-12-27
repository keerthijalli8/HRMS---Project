"""User settings and role permissions endpoints."""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    AppError,
    CurrentUser,
    authenticate,
    hash_pbkdf2_password,
    require_roles,
    require_verified_tenant_context,
)
from app.models.core import AuditEvent, CompanyLicense, Employee, Organization, RolePermission, TenantBranch, TenantRecord, UserAccount, UserSetting
from app.services.permissions_service import get_effective_permissions

router = APIRouter(tags=["Settings, Permissions & Tenants"])


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


class SettingsPayload(BaseModel):
    settings: dict[str, Any]


class PermissionsPayload(BaseModel):
    roleKey: str = Field(..., min_length=1)
    permissions: dict[str, Any]


class TenantCreate(BaseModel):
    name: str = Field(..., min_length=1)
    domain: str | None = None
    planName: str = "Enterprise"
    status: str = "Active"
    employeesCount: int = 0
    theme: dict[str, Any] | None = None
    modules: dict[str, Any] | None = None
    initialAdminPassword: str | None = None
    contactPerson: str | None = None
    email: str | None = None
    phone: str | None = None
    location: str | None = None
    address: str | None = None
    licenseKey: str | None = None
    licenseStartDate: str | None = None
    licenseExpiryDate: str | None = None


class TenantUpdate(BaseModel):
    name: str | None = None
    domain: str | None = None
    tagline: str | None = None
    planName: str | None = None
    status: str | None = None
    createdAt: str | None = None
    employeesCount: int | None = None
    theme: dict[str, Any] | None = None
    modules: dict[str, Any] | None = None


class TenantAdminUpdate(BaseModel):
    name: str = Field(..., min_length=1)
    email: str = Field(..., min_length=3)
    phone: str = ""
    designation: str = "Tenant Admin"
    status: str = "Active"


class BranchCreate(BaseModel):
    tenantId: str = Field(..., min_length=1)
    organizationId: str | None = None
    name: str = Field(..., min_length=1)
    code: str = Field(..., min_length=1)
    city: str = ""
    address: str = ""
    email: str = ""
    phone: str = ""
    manager: str = ""
    employees: int = 0
    status: str = "Active"


class BranchUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    city: str | None = None
    address: str | None = None
    email: str | None = None
    phone: str | None = None
    manager: str | None = None
    employees: int | None = None
    status: str | None = None


def _serialize_branch(branch: TenantBranch) -> dict[str, Any]:
    return {
        "id": branch.id,
        "tenantId": branch.tenant_id,
        "organizationId": branch.organization_id,
        "name": branch.name,
        "code": branch.code,
        "city": branch.city,
        "address": branch.address,
        "email": branch.email,
        "phone": branch.phone,
        "manager": branch.manager,
        "employees": branch.employees,
        "status": branch.status,
        "createdAt": branch.created_at,
    }


@router.get("/settings/me")
def get_my_settings(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    row = db.get(UserSetting, user.employee_id)
    return {
        "success": True,
        "data": json.loads(row.settings_json) if row else {},
        "updatedAt": row.updated_at if row else None,
    }


@router.put("/settings/me")
def update_my_settings(
    payload: SettingsPayload,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    row = db.get(UserSetting, user.employee_id)
    now_str = _now_iso()
    if row:
        merged = json.loads(row.settings_json or "{}")
        merged.update(payload.settings)
        row.settings_json = json.dumps(merged)
        row.updated_at = now_str
    else:
        row = UserSetting(
            employee_id=user.employee_id,
            settings_json=json.dumps(payload.settings),
            updated_at=now_str,
        )
        db.add(row)
    db.commit()
    return {"success": True, "data": json.loads(row.settings_json)}


@router.get("/permissions/me")
def get_my_permissions(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    emp = db.get(Employee, user.employee_id)
    effective = get_effective_permissions(
        db,
        employee_id=user.employee_id,
        role=user.role,
        designation=emp.designation if emp else None,
    )
    return {"success": True, "data": effective}


@router.get("/permissions")
def list_permissions(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    tenant_id = require_verified_tenant_context(db, user)
    rows = db.scalars(
        select(RolePermission)
        .where(RolePermission.tenant_id == tenant_id)
        .order_by(RolePermission.role_key.asc())
    ).all()
    prefix = f"{tenant_id}::"
    return {
        "count": len(rows),
        "data": {
            (r.role_key[len(prefix):] if r.role_key.startswith(prefix) else r.role_key): json.loads(r.permissions_json or "{}")
            for r in rows
        },
    }


@router.put("/permissions")
def upsert_permissions(
    payload: PermissionsPayload,
    user: CurrentUser = Depends(require_roles("ADMIN", "IT_ADMIN")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    key = payload.roleKey.strip().upper()
    if key == "SUPER_ADMIN" and (user.role or "").strip().upper() != "SUPER_ADMIN":
        raise AppError(status.HTTP_403_FORBIDDEN, "Cannot modify platform administrator permissions.")
    scoped_key = f"{tenant_id}::{key}"
    row = db.get(RolePermission, scoped_key)
    now_str = _now_iso()
    old_snapshot = json.loads(row.permissions_json or "{}") if row else None
    if row:
        row.permissions_json = json.dumps(payload.permissions)
        row.tenant_id = tenant_id
        row.updated_by = user.employee_id
        row.updated_at = now_str
    else:
        db.add(
            RolePermission(
                role_key=scoped_key,
                tenant_id=tenant_id,
                permissions_json=json.dumps(payload.permissions),
                updated_by=user.employee_id,
                updated_at=now_str,
            )
        )
    actor_emp = db.get(Employee, user.employee_id)
    actor_name = actor_emp.name if actor_emp else user.employee_id
    db.add(
        AuditEvent(
            id=f"AUD_{secrets.token_hex(5)}",
            actor_id=user.employee_id,
            actor_name=actor_name,
            category="Security & permissions",
            action="permissions.updated",
            module="Permissions",
            entity_type="RolePermission",
            entity_id=key,
            summary=f"{actor_name} updated permissions for {key}.",
            details_json=json.dumps({"roleKey": key, "hadPrevious": old_snapshot is not None}),
            created_at=now_str,
        )
    )
    db.commit()
    return {"success": True, "roleKey": key}


@router.get("/tenants")
def list_tenants(
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(TenantRecord).order_by(TenantRecord.created_at.desc())).all()
    organizations = db.scalars(select(Organization)).all()
    licenses = db.scalars(select(CompanyLicense)).all()
    branches = db.scalars(select(TenantBranch).order_by(TenantBranch.created_at.desc())).all()
    organization_ids = {
        organization.tenant_id: organization.id
        for organization in organizations
        if organization.tenant_id
    }
    organization_ids.update({
        tenant.id: organization.id
        for tenant in rows
        for organization in organizations
        if tenant.id not in organization_ids
        and (
            organization.tenant_id is None
            and (
                organization.name.strip().lower() == tenant.name.strip().lower()
                or (
                    tenant.domain
                    and organization.domain
                    and organization.domain.strip().lower() == tenant.domain.strip().lower()
                )
            )
        )
    })
    licenses_by_tenant = {
        license.tenant_id: license
        for license in licenses
        if license.tenant_id
    }
    organizations_by_id = {organization.id: organization for organization in organizations}
    employees = db.scalars(select(Employee)).all()
    accounts = db.scalars(select(UserAccount)).all()
    accounts_by_employee = {account.employee_id: account for account in accounts}
    admins_by_org = {}
    for employee in employees:
        if employee.organization_id and employee.role in {"TENANT_ADMIN", "ADMIN"}:
            account = accounts_by_employee.get(employee.id)
            admins_by_org[employee.organization_id] = {
                "id": employee.id,
                "name": employee.name,
                "email": account.email if account else employee.work_email,
                "phone": employee.phone or "",
                "designation": employee.designation or "Tenant Admin",
                "status": "Active" if employee.is_active else "Inactive",
            }
    return {
        "count": len(rows),
        "data": [
            {
                "id": t.id,
                "name": t.name,
                "domain": t.domain,
                "planName": t.plan_name,
                "status": t.status,
                "employeesCount": t.employees_count,
                "theme": json.loads(t.theme_json or "{}"),
                "modules": json.loads(t.modules_json or "{}"),
                "organizationId": organization_ids.get(t.id),
                "organization": (
                    {
                        "id": organizations_by_id[organization_ids[t.id]].id,
                        "name": organizations_by_id[organization_ids[t.id]].name,
                        "tagline": organizations_by_id[organization_ids[t.id]].tagline,
                        "domain": organizations_by_id[organization_ids[t.id]].domain,
                        "planName": organizations_by_id[organization_ids[t.id]].plan_name,
                        "status": organizations_by_id[organization_ids[t.id]].status,
                        "theme": json.loads(organizations_by_id[organization_ids[t.id]].theme_json or "{}"),
                        "config": json.loads(organizations_by_id[organization_ids[t.id]].config_json or "{}"),
                        "createdAt": organizations_by_id[organization_ids[t.id]].created_at,
                    }
                    if t.id in organization_ids and organization_ids[t.id] in organizations_by_id
                    else None
                ),
                "admin": admins_by_org.get(organization_ids.get(t.id)),
                "branches": [
                    _serialize_branch(branch)
                    for branch in branches
                    if branch.tenant_id == t.id
                ],
                "license": (
                    {
                        "id": licenses_by_tenant[t.id].id,
                        "key": licenses_by_tenant[t.id].license_key,
                        "tenantId": licenses_by_tenant[t.id].tenant_id,
                        "organizationId": licenses_by_tenant[t.id].organization_id,
                        "company": licenses_by_tenant[t.id].company,
                        "planName": licenses_by_tenant[t.id].plan_name,
                        "status": licenses_by_tenant[t.id].status,
                        "issuedAt": licenses_by_tenant[t.id].issued_at,
                        "tenantCreatedAt": t.created_at,
                        "expiresAt": licenses_by_tenant[t.id].expires_at,
                        "meta": json.loads(licenses_by_tenant[t.id].meta_json or "{}"),
                    }
                    if t.id in licenses_by_tenant
                    else None
                ),
                "createdAt": t.created_at,
            }
            for t in rows
        ],
    }


@router.post("/tenants", status_code=status.HTTP_201_CREATED)
def create_tenant(
    payload: TenantCreate,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    theme = payload.theme or {}
    admin_email = (payload.email or theme.get("email") or "").strip().lower()
    admin_name = (payload.contactPerson or theme.get("contact") or "Tenant Admin").strip()
    if payload.initialAdminPassword and (not admin_email or "@" not in admin_email):
        raise AppError(status.HTTP_400_BAD_REQUEST, "A valid tenant admin email is required when provisioning credentials.")
    if payload.initialAdminPassword and (
        len(payload.initialAdminPassword) < 8
        or not any(char.isupper() for char in payload.initialAdminPassword)
        or not any(char.islower() for char in payload.initialAdminPassword)
        or not any(char.isdigit() for char in payload.initialAdminPassword)
        or not any(not char.isalnum() for char in payload.initialAdminPassword)
    ):
        raise AppError(status.HTTP_400_BAD_REQUEST, "Initial Admin Password must include upper, lower, number, and special characters.")
    if payload.initialAdminPassword and db.scalars(
        select(UserAccount).where(func.lower(UserAccount.email) == admin_email)
    ).first():
        raise AppError(status.HTTP_409_CONFLICT, "A user account already exists for this email address.")

    tenant = TenantRecord(
        id=f"TEN-{secrets.token_hex(4).upper()}",
        name=payload.name.strip(),
        domain=payload.domain,
        plan_name=payload.planName.strip(),
        status=payload.status.strip(),
        employees_count=payload.employeesCount,
        theme_json=json.dumps(theme),
        modules_json=json.dumps(payload.modules or {}),
    )
    db.add(tenant)
    db.flush()
    organization = Organization(
        id=f"ORG-{secrets.token_hex(4).upper()}",
        name=tenant.name,
        tagline=(theme.get("tagline") or "").strip(),
        tenant_id=tenant.id,
        domain=tenant.domain,
        plan_name=tenant.plan_name,
        status=tenant.status,
        config_json=json.dumps({
            "contactPerson": admin_name,
            "email": admin_email,
            "phone": (payload.phone or theme.get("phone") or "").strip(),
            "locations": [payload.location or theme.get("location") or ""],
            "address": (payload.address or theme.get("address") or "").strip(),
        }),
    )
    db.add(organization)
    provisioned_admin_id = None
    if payload.initialAdminPassword:
        provisioned_admin_id = f"EMP-{secrets.token_hex(5).upper()}"
        db.add(Employee(
            id=provisioned_admin_id,
            name=admin_name,
            work_email=admin_email,
            department="Administration",
            designation="Tenant Admin",
            role="TENANT_ADMIN",
            is_active=1,
            organization_id=organization.id,
            phone=(payload.phone or theme.get("phone") or "").strip() or None,
        ))
        db.add(UserAccount(
            id=f"usr-{secrets.token_hex(6)}",
            employee_id=provisioned_admin_id,
            email=admin_email,
            password_hash=hash_pbkdf2_password(payload.initialAdminPassword),
            role="TENANT_ADMIN",
            face_login_policy="OPTIONAL",
            failed_face_attempts=0,
            is_locked=0,
        ))
    created_license = None
    if payload.licenseKey:
        license_key = payload.licenseKey.strip().upper()
        if db.scalar(select(CompanyLicense).where(CompanyLicense.license_key == license_key)):
            raise AppError(status.HTTP_409_CONFLICT, "A license with this key already exists.")
        created_license = CompanyLicense(
            id=f"LIC-{secrets.token_hex(5).upper()}",
            license_key=license_key,
            tenant_id=tenant.id,
            organization_id=organization.id,
            company=tenant.name,
            assigned_admin_id=provisioned_admin_id,
            assigned_admin_email=admin_email,
            assigned_admin_name=admin_name,
            plan_name=tenant.plan_name,
            assignment_status="Assigned",
            status="Pending Activation",
            issued_at=payload.licenseStartDate or _now_iso(),
            expires_at=payload.licenseExpiryDate,
            meta_json=json.dumps({"startsAt": payload.licenseStartDate, "dashboardModules": {}}),
        )
        db.add(created_license)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_409_CONFLICT, "Tenant or tenant admin details already exist.") from exc
    return {
        "success": True,
        "id": tenant.id,
        "organizationId": organization.id,
        "adminEmployeeId": provisioned_admin_id,
        "createdAt": tenant.created_at,
        "license": {
            "id": created_license.id,
            "key": created_license.license_key,
            "tenantId": created_license.tenant_id,
            "organizationId": created_license.organization_id,
            "company": created_license.company,
            "planName": created_license.plan_name,
            "status": created_license.status,
            "issuedAt": created_license.issued_at,
            "expiresAt": created_license.expires_at,
        } if created_license else None,
    }


@router.patch("/tenants/{tenant_id}")
def update_tenant(
    tenant_id: str,
    payload: TenantUpdate,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    tenant = db.get(TenantRecord, tenant_id)
    if not tenant:
        raise AppError(status.HTTP_404_NOT_FOUND, "Tenant not found.")
    if payload.createdAt is not None:
        value = payload.createdAt.strip()
        try:
            datetime.strptime(value, "%Y-%m-%d")
        except ValueError as exc:
            raise AppError(status.HTTP_422_UNPROCESSABLE_CONTENT, "createdAt must be YYYY-MM-DD.") from exc
        tenant.created_at = value
    if payload.name is not None:
        tenant.name = payload.name.strip()
    if payload.domain is not None:
        tenant.domain = payload.domain
    if payload.planName is not None:
        tenant.plan_name = payload.planName.strip()
    if payload.status is not None:
        tenant.status = payload.status.strip()
    if payload.employeesCount is not None:
        tenant.employees_count = payload.employeesCount
    if payload.theme is not None:
        tenant.theme_json = json.dumps(payload.theme)
    if payload.modules is not None:
        tenant.modules_json = json.dumps(payload.modules)
    organization = tenant.organization
    if organization:
        if payload.name is not None:
            organization.name = payload.name.strip()
        if payload.tagline is not None:
            organization.tagline = payload.tagline.strip()
        if payload.domain is not None:
            organization.domain = payload.domain.strip()
        if payload.planName is not None:
            organization.plan_name = payload.planName.strip()
        if payload.status is not None:
            organization.status = payload.status.strip().upper()
        if payload.theme is not None:
            organization.theme_json = json.dumps(payload.theme)
        organization.updated_at = _now_iso()
    db.commit()
    return {
        "success": True,
        "id": tenant.id,
        "organizationId": organization.id if organization else None,
        "createdAt": tenant.created_at,
    }


@router.patch("/tenants/{tenant_id}/admin")
def update_tenant_admin(
    tenant_id: str,
    payload: TenantAdminUpdate,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    tenant = db.get(TenantRecord, tenant_id)
    if not tenant or not tenant.organization:
        raise AppError(status.HTTP_404_NOT_FOUND, "Tenant or organization not found.")
    employee = db.scalars(
        select(Employee).where(
            Employee.organization_id == tenant.organization.id,
            Employee.role.in_(["TENANT_ADMIN", "ADMIN"]),
        )
    ).first()
    if not employee:
        raise AppError(status.HTTP_404_NOT_FOUND, "Tenant admin account not found.")
    if db.scalar(select(UserAccount).where(func.lower(UserAccount.email) == payload.email.strip().lower(), UserAccount.employee_id != employee.id)):
        raise AppError(status.HTTP_409_CONFLICT, "A user account already exists for this email address.")
    employee.name = payload.name.strip()
    employee.work_email = payload.email.strip().lower()
    employee.phone = payload.phone.strip() or None
    employee.designation = payload.designation.strip() or "Tenant Admin"
    employee.is_active = 1 if payload.status.strip().lower() == "active" else 0
    account = db.scalars(select(UserAccount).where(UserAccount.employee_id == employee.id)).first()
    if account:
        account.email = employee.work_email
    theme = json.loads(tenant.theme_json or "{}")
    theme.update({"contact": employee.name, "email": employee.work_email, "phone": employee.phone or "", "adminDesignation": employee.designation, "adminStatus": payload.status.strip()})
    tenant.theme_json = json.dumps(theme)
    db.commit()
    return {"success": True, "id": employee.id}


@router.get("/branches")
def list_branches(
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(TenantBranch).order_by(TenantBranch.created_at.desc())).all()
    return {"count": len(rows), "data": [_serialize_branch(row) for row in rows]}


@router.post("/branches", status_code=status.HTTP_201_CREATED)
def create_branch(
    payload: BranchCreate,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    tenant = db.get(TenantRecord, payload.tenantId)
    if not tenant:
        raise AppError(status.HTTP_404_NOT_FOUND, "Tenant not found.")
    organization = db.get(Organization, payload.organizationId) if payload.organizationId else tenant.organization
    if organization and organization.tenant_id not in {None, tenant.id}:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Organization does not belong to the selected tenant.")
    branch = TenantBranch(
        id=f"BR_{secrets.token_hex(4)}",
        tenant_id=tenant.id,
        organization_id=organization.id if organization else None,
        name=payload.name.strip(),
        code=payload.code.strip().upper(),
        city=payload.city.strip(),
        address=payload.address.strip(),
        email=payload.email.strip(),
        phone=payload.phone.strip(),
        manager=payload.manager.strip(),
        employees=max(0, payload.employees),
        status=payload.status.strip() or "Active",
    )
    db.add(branch)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_409_CONFLICT, "Branch code already exists for this tenant.") from exc
    return {"success": True, "id": branch.id, "data": _serialize_branch(branch)}


@router.patch("/branches/{branch_id}")
def update_branch(
    branch_id: str,
    payload: BranchUpdate,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    branch = db.get(TenantBranch, branch_id)
    if not branch:
        raise AppError(status.HTTP_404_NOT_FOUND, "Branch not found.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        if field == "code":
            value = value.strip().upper()
        elif isinstance(value, str):
            value = value.strip()
        setattr(branch, field, value)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_409_CONFLICT, "Branch code already exists for this tenant.") from exc
    return {"success": True, "id": branch.id, "data": _serialize_branch(branch)}


@router.delete("/branches/{branch_id}")
def delete_branch(
    branch_id: str,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    branch = db.get(TenantBranch, branch_id)
    if not branch:
        raise AppError(status.HTTP_404_NOT_FOUND, "Branch not found.")
    if branch.employees > 0:
        raise AppError(status.HTTP_409_CONFLICT, "Branch has related employees and cannot be deleted.")
    db.delete(branch)
    db.commit()
    return {"success": True, "id": branch_id}
