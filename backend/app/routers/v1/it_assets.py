"""IT asset inventory and software license allocation endpoints."""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    AppError,
    CurrentUser,
    authenticate,
    require_roles,
    require_verified_tenant_context,
    resolve_employee_tenant_context,
)
from app.models.core import Employee, ItAsset, ItSoftware

router = APIRouter(prefix="/it", tags=["IT Assets & Software"])


class AssetCreate(BaseModel):
    assetTag: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1)
    category: str = "Laptop"
    serialNumber: str | None = None
    assignedToId: str | None = None
    assignedToName: str | None = None
    status: str = "available"
    location: str = "Hyderabad"
    meta: dict[str, Any] | None = None


class AssetUpdate(BaseModel):
    assetTag: str | None = None
    name: str | None = None
    category: str | None = None
    serialNumber: str | None = None
    assignedToId: str | None = None
    assignedToName: str | None = None
    status: str | None = None
    location: str | None = None
    meta: dict[str, Any] | None = None


class SoftwareCreate(BaseModel):
    name: str = Field(..., min_length=1)
    vendor: str = "Enterprise"
    totalSeats: int = Field(default=10, ge=1)
    usedSeats: int = Field(default=0, ge=0)
    renewalDate: str | None = None
    status: str = "active"
    meta: dict[str, Any] | None = None


class SoftwareUpdate(BaseModel):
    totalSeats: int | None = None
    usedSeats: int | None = None
    renewalDate: str | None = None
    status: str | None = None
    meta: dict[str, Any] | None = None


def _serialize_asset(a: ItAsset) -> dict[str, Any]:
    return {
        "id": a.id,
        "assetTag": a.asset_tag,
        "name": a.name,
        "category": a.category,
        "serialNumber": a.serial_number,
        "assignedToId": a.assigned_to_id,
        "assignedToName": a.assigned_to_name,
        "status": a.status,
        "location": a.location,
        "meta": json.loads(a.meta_json or "{}"),
        "createdAt": a.created_at,
    }


def _serialize_software(s: ItSoftware) -> dict[str, Any]:
    return {
        "id": s.id,
        "name": s.name,
        "vendor": s.vendor,
        "totalSeats": s.total_seats,
        "usedSeats": s.used_seats,
        "renewalDate": s.renewal_date,
        "status": s.status,
        "meta": json.loads(s.meta_json or "{}"),
        "createdAt": s.created_at,
    }


@router.get("/assets")
def list_assets(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    tenant_id = require_verified_tenant_context(db, user)
    rows = db.scalars(
        select(ItAsset)
        .where(ItAsset.tenant_id == tenant_id)
        .order_by(ItAsset.created_at.desc())
    ).all()
    items = [_serialize_asset(a) for a in rows]
    return {"count": len(items), "data": items}


@router.post("/assets", status_code=status.HTTP_201_CREATED)
def create_asset(
    payload: AssetCreate,
    user: CurrentUser = Depends(require_roles("ADMIN", "IT_ADMIN", "HR_ADMIN", "HR")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    if payload.assignedToId:
        target = db.get(Employee, payload.assignedToId.strip())
        _, target_tenant = resolve_employee_tenant_context(db, target) if target else (None, None)
        if not target or not target_tenant or target_tenant.id != tenant_id:
            raise AppError(status.HTTP_403_FORBIDDEN, "Assignee does not belong to your organization.")
    asset = ItAsset(
        id=f"AST_{secrets.token_hex(4)}",
        asset_tag=payload.assetTag.strip().upper(),
        tenant_id=tenant_id,
        name=payload.name.strip(),
        category=payload.category.strip(),
        serial_number=payload.serialNumber,
        assigned_to_id=payload.assignedToId,
        assigned_to_name=payload.assignedToName,
        status=payload.status.strip(),
        location=payload.location.strip(),
        meta_json=json.dumps(payload.meta or {}),
    )
    db.add(asset)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_400_BAD_REQUEST, f"Asset tag already exists: {exc.orig}")
    return {"success": True, "id": asset.id, "data": _serialize_asset(asset)}


@router.patch("/assets/{asset_id}")
def update_asset(
    asset_id: str,
    payload: AssetUpdate,
    user: CurrentUser = Depends(require_roles("ADMIN", "IT_ADMIN", "HR_ADMIN", "HR")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    asset = db.get(ItAsset, asset_id)
    if not asset or asset.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "IT Asset not found.")
    if payload.assignedToId is not None and payload.assignedToId:
        target = db.get(Employee, payload.assignedToId.strip())
        _, target_tenant = resolve_employee_tenant_context(db, target) if target else (None, None)
        if not target or not target_tenant or target_tenant.id != tenant_id:
            raise AppError(status.HTTP_403_FORBIDDEN, "Assignee does not belong to your organization.")
    if payload.assetTag is not None:
        asset.asset_tag = payload.assetTag.strip().upper()
    if payload.name is not None:
        asset.name = payload.name.strip()
    if payload.category is not None:
        asset.category = payload.category.strip()
    if payload.serialNumber is not None:
        asset.serial_number = payload.serialNumber.strip() or None
    if payload.assignedToId is not None:
        asset.assigned_to_id = payload.assignedToId or None
    if payload.assignedToName is not None:
        asset.assigned_to_name = payload.assignedToName or None
    if payload.status is not None:
        asset.status = payload.status.strip()
    if payload.location is not None:
        asset.location = payload.location.strip()
    if payload.meta is not None:
        merged = json.loads(asset.meta_json or "{}")
        merged.update(payload.meta)
        asset.meta_json = json.dumps(merged)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_409_CONFLICT, "Asset tag already exists.") from exc
    return {"success": True, "data": _serialize_asset(asset)}


@router.get("/software")
def list_software(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    tenant_id = require_verified_tenant_context(db, user)
    rows = db.scalars(
        select(ItSoftware)
        .where(ItSoftware.tenant_id == tenant_id)
        .order_by(ItSoftware.name.asc())
    ).all()
    items = [_serialize_software(s) for s in rows]
    return {"count": len(items), "data": items}


@router.post("/software", status_code=status.HTTP_201_CREATED)
def create_software(
    payload: SoftwareCreate,
    user: CurrentUser = Depends(require_roles("ADMIN", "IT_ADMIN", "HR_ADMIN", "HR")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    sw = ItSoftware(
        id=f"SW_{secrets.token_hex(4)}",
        tenant_id=tenant_id,
        name=payload.name.strip(),
        vendor=payload.vendor.strip(),
        total_seats=payload.totalSeats,
        used_seats=payload.usedSeats,
        renewal_date=payload.renewalDate,
        status=payload.status.strip(),
        meta_json=json.dumps(payload.meta or {}),
    )
    db.add(sw)
    db.commit()
    return {"success": True, "id": sw.id, "data": _serialize_software(sw)}


@router.patch("/software/{sw_id}")
def update_software(
    sw_id: str,
    payload: SoftwareUpdate,
    user: CurrentUser = Depends(require_roles("ADMIN", "IT_ADMIN", "HR_ADMIN", "HR")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    sw = db.get(ItSoftware, sw_id)
    if not sw or sw.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Software licence not found.")
    if payload.totalSeats is not None:
        sw.total_seats = payload.totalSeats
    if payload.usedSeats is not None:
        sw.used_seats = payload.usedSeats
    if payload.renewalDate is not None:
        sw.renewal_date = payload.renewalDate
    if payload.status is not None:
        sw.status = payload.status.strip()
    if payload.meta is not None:
        merged = json.loads(sw.meta_json or "{}")
        merged.update(payload.meta)
        sw.meta_json = json.dumps(merged)
    db.commit()
    return {"success": True, "data": _serialize_software(sw)}
