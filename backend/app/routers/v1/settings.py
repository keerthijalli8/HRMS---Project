"""User settings, role permissions, and Super Admin tenant management endpoints."""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, authenticate, require_roles
from app.models.core import AuditEvent, CompanyLicense, Employee, Organization, RolePermission, TenantRecord, UserSetting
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


class TenantUpdate(BaseModel):
    name: str | None = None
    domain: str | None = None
    planName: str | None = None
    status: str | None = None
    employeesCount: int | None = None
    theme: dict[str, Any] | None = None
    modules: dict[str, Any] | None = None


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
def list_permissions(_user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(select(RolePermission).order_by(RolePermission.role_key.asc())).all()
    return {
        "count": len(rows),
        "data": {r.role_key: json.loads(r.permissions_json or "{}") for r in rows},
    }


@router.put("/permissions")
def upsert_permissions(
    payload: PermissionsPayload,
    user: CurrentUser = Depends(require_roles("SUPER_ADMIN", "ADMIN", "IT_ADMIN")),
    db: Session = Depends(get_db),
):
    key = payload.roleKey.strip().upper()
    row = db.get(RolePermission, key)
    now_str = _now_iso()
    old_snapshot = json.loads(row.permissions_json or "{}") if row else None
    if row:
        row.permissions_json = json.dumps(payload.permissions)
        row.updated_by = user.employee_id
        row.updated_at = now_str
    else:
        db.add(
            RolePermission(
                role_key=key,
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
                        "expiresAt": licenses_by_tenant[t.id].expires_at,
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
    tenant = TenantRecord(
        id=f"TEN_{secrets.token_hex(4)}",
        name=payload.name.strip(),
        domain=payload.domain,
        plan_name=payload.planName.strip(),
        status=payload.status.strip(),
        employees_count=payload.employeesCount,
        theme_json=json.dumps(payload.theme or {}),
        modules_json=json.dumps(payload.modules or {}),
    )
    db.add(tenant)
    db.commit()
    return {"success": True, "id": tenant.id}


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
    db.commit()
    return {"success": True, "id": tenant.id}
