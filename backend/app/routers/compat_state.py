"""Compatibility router preserving /api/state/* shared dashboard state persistence."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from urllib.parse import unquote

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import AppError, CurrentUser, authenticate, require_verified_tenant_context
from app.models.core import DashboardState

router = APIRouter(prefix="/api/state", tags=["Dashboard State Persistence (/api/state)"])

ATTENDANCE_EXCLUDED_KEYS = {
    "hrms_emp_attendance_today",
    "hrms_emp_attendance_history",
    "hrms_emp_regularisations",
    "hrms_employee_avatar_url",
    "hrms_employee_profile_overrides",
}
ATTENDANCE_EXCLUDED_PREFIXES = ("hrms_emp_attendance_", "hrms_emp_regularisations")


def _is_attendance_excluded_key(store_key: str) -> bool:
    k = str(store_key or "").strip().lower()
    if k in ATTENDANCE_EXCLUDED_KEYS:
        return True
    return any(k.startswith(prefix) for prefix in ATTENDANCE_EXCLUDED_PREFIXES)


def _is_user_scoped_key(store_key: str, dashboard: str) -> bool:
    k = str(store_key or "").strip().lower()
    return dashboard == "employee" or k.startswith("hrms_emp")


def infer_dashboard(store_key: str) -> str:
    k = str(store_key or "").lower()
    if k.startswith("super") or k.startswith("sa_") or "tenant" in k or "subscription" in k or "plan" in k:
        return "super-admin"
    if k.startswith("it_") or "it_admin" in k or "asset" in k or "helpdesk" in k:
        return "it-admin"
    if k.startswith("admin_") or "branding" in k or "workflow" in k or "department_hierarchy" in k:
        return "admin"
    if k.startswith("hr_") or "payroll" in k or "onboarding" in k or "offboarding" in k or "lop" in k:
        return "hr"
    if k.startswith("mgr_") or k.startswith("manager_"):
        return "manager"
    if k.startswith("tl_") or "team_lead" in k or "teamlead" in k:
        return "team-lead"
    if k.startswith("emp_") or k.startswith("hrms_emp") or "employee_" in k:
        return "employee"
    return "shared"


def _upsert_entry(db: Session, key: str, value_text: str, employee_id: str, tenant_id: str) -> None:
    if _is_attendance_excluded_key(key):
        return
    scoped_key = f"{tenant_id}::{key}"
    updated_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    dashboard = infer_dashboard(key)
    existing = db.get(DashboardState, scoped_key)
    if existing:
        existing.dashboard = dashboard
        existing.value_text = value_text
        existing.tenant_id = tenant_id
        existing.updated_by = employee_id
        existing.updated_at = updated_at
    else:
        db.add(
            DashboardState(
                store_key=scoped_key,
                dashboard=dashboard,
                value_text=value_text,
                tenant_id=tenant_id,
                updated_by=employee_id,
                updated_at=updated_at,
            )
        )


@router.get("")
@router.get("/")
def get_all_state(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    tenant_id = require_verified_tenant_context(db, user)
    rows = db.scalars(
        select(DashboardState)
        .where(DashboardState.tenant_id == tenant_id)
        .order_by(DashboardState.store_key.asc())
    ).all()
    prefix = f"{tenant_id}::"
    data: dict[str, str] = {}
    for row in rows:
        logical_key = row.store_key[len(prefix):] if row.store_key.startswith(prefix) else row.store_key
        if _is_attendance_excluded_key(logical_key):
            continue
        if _is_user_scoped_key(logical_key, row.dashboard) and row.updated_by != user.employee_id:
            continue
        data[logical_key] = row.value_text
    return {
        "count": len(data),
        "database": "postgres" if settings.is_postgres else "sqlite",
        "data": data,
    }


@router.post("/bulk")
async def bulk_upsert_state(
    request: Request,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    body = await request.json()
    entries = body.get("entries")
    if not isinstance(entries, dict):
        raise AppError(status.HTTP_400_BAD_REQUEST, "entries object is required.")

    keys = [k for k in entries.keys() if k]
    for key in keys:
        raw_val = entries[key]
        val_text = raw_val if isinstance(raw_val, str) else json.dumps(raw_val)
        _upsert_entry(db, key, val_text, user.employee_id, tenant_id)

    db.commit()
    return {"success": True, "count": len(keys)}


@router.put("/{key:path}")
async def put_state_entry(
    key: str,
    request: Request,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    clean_key = unquote(key or "").strip()
    if not clean_key:
        raise AppError(status.HTTP_400_BAD_REQUEST, "State key is required.")

    body = await request.json()
    if "value" not in body or body["value"] is None:
        raise AppError(status.HTTP_400_BAD_REQUEST, "value is required.")

    raw_val = body["value"]
    val_text = raw_val if isinstance(raw_val, str) else json.dumps(raw_val)
    _upsert_entry(db, clean_key, val_text, user.employee_id, tenant_id)
    db.commit()
    return {"success": True, "key": clean_key}


@router.delete("/{key:path}")
def delete_state_entry(
    key: str,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    clean_key = unquote(key or "").strip()
    if not clean_key:
        raise AppError(status.HTTP_400_BAD_REQUEST, "State key is required.")

    scoped_key = f"{tenant_id}::{clean_key}"
    row = db.get(DashboardState, scoped_key)
    if row:
        if row.tenant_id != tenant_id:
            raise AppError(status.HTTP_403_FORBIDDEN, "Access denied.")
        db.delete(row)
        db.commit()
    return {"success": True, "key": clean_key}
