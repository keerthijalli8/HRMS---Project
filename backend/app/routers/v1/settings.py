"""User settings and role permissions endpoints."""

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
    user: CurrentUser = Depends(require_roles("ADMIN", "IT_ADMIN")),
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
