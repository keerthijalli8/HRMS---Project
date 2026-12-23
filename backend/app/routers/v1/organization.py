"""Organization profile, branding theme, locations, floors, and HR configuration endpoints."""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    AppError,
    CurrentUser,
    authenticate,
    require_roles,
    require_verified_tenant_context,
    resolve_platform_scope,
)
from app.models.core import Organization

router = APIRouter(prefix="/organization", tags=["Organization & Branding"])


class OrganizationUpdate(BaseModel):
    name: str | None = None
    tagline: str | None = None
    domain: str | None = None
    planName: str | None = None
    status: str | None = None
    theme: dict[str, Any] | None = None
    config: dict[str, Any] | None = None


class FloorPayload(BaseModel):
    id: str | None = None
    name: str = Field(..., min_length=1)
    floorNumber: str = ""
    capacity: int = 0
    department: str = ""
    notes: str = ""


class LocationUpsert(BaseModel):
    name: str = Field(..., min_length=1)
    image: str | None = None
    manager: str | None = None
    pincode: str | None = None
    address: str | None = None
    city: str | None = None
    state: str | None = None
    country: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    status: str = "Active"
    floors: list[FloorPayload] | None = None


def _get_primary_org(db: Session) -> Organization:
    org = db.scalars(select(Organization).order_by(Organization.created_at.asc())).first()
    if not org:
        raise AppError(status.HTTP_404_NOT_FOUND, "Organization record not initialized.")
    return org


def _get_actor_org(db: Session, user: CurrentUser) -> Organization:
    """Resolve organization writes from verified tenant context, never global first-row state."""
    tenant_id = require_verified_tenant_context(db, user)
    if not user.organization_id:
        raise AppError(status.HTTP_403_FORBIDDEN, "A verified organization relationship is required.", {"code": "TENANT_CONTEXT_INVALID"})
    org = db.get(Organization, user.organization_id)
    if not org or org.tenant_id != tenant_id:
        raise AppError(status.HTTP_403_FORBIDDEN, "The target organization is outside the authenticated tenant.", {"code": "TENANT_CONTEXT_INVALID"})
    if (org.status or "").strip().casefold() != "active":
        raise AppError(status.HTTP_403_FORBIDDEN, "Organization access is inactive.", {"code": "ORGANIZATION_INACTIVE"})
    return org


def _normalize_location(raw: dict[str, Any], idx: int = 0) -> dict[str, Any]:
    floors_raw = raw.get("floors") if isinstance(raw.get("floors"), list) else []
    floors = [
        {
            "id": str(f.get("id") or f"FLR_{idx}_{fidx + 1}"),
            "name": str(f.get("name") or f"Floor {fidx + 1}"),
            "floorNumber": str(f.get("floorNumber") or fidx + 1),
            "capacity": int(f.get("capacity") or 0),
            "department": str(f.get("department") or ""),
            "notes": str(f.get("notes") or ""),
        }
        for fidx, f in enumerate(floors_raw)
        if isinstance(f, dict)
    ]
    return {
        "id": str(raw.get("id") or f"LOC_{idx + 1}"),
        "name": str(raw.get("name") or f"Office {idx + 1}"),
        "image": raw.get("image") or "",
        "manager": raw.get("manager") or "",
        "pincode": raw.get("pincode") or "",
        "address": raw.get("address") or "",
        "city": raw.get("city") or "",
        "state": raw.get("state") or "",
        "country": raw.get("country") or "India",
        "latitude": raw.get("latitude"),
        "longitude": raw.get("longitude"),
        "status": raw.get("status") or "Active",
        "floors": floors,
    }


def _read_locations_from_cfg(cfg: dict[str, Any]) -> list[dict[str, Any]]:
    raw_locs = cfg.get("locations") if isinstance(cfg.get("locations"), list) else []
    result: list[dict[str, Any]] = []
    for idx, item in enumerate(raw_locs):
        if isinstance(item, str) and item.strip():
            result.append(_normalize_location({"id": f"LOC_{idx + 1}", "name": item.strip()}, idx))
        elif isinstance(item, dict) and item.get("name"):
            result.append(_normalize_location(item, idx))
    return result


@router.get("")
def get_organization(
    tenantId: str | None = Query(default=None),
    organizationId: str | None = Query(default=None),
    _user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    if (_user.role or "").strip().upper() == "SUPER_ADMIN":
        _tenant_id, org_id = resolve_platform_scope(
            db, _user, tenant_id=tenantId, organization_id=organizationId
        )
        org = db.get(Organization, org_id)
    else:
        org = _get_actor_org(db, _user)
    cfg = json.loads(org.config_json or "{}")
    return {
        "success": True,
        "data": {
            "id": org.id,
            "name": org.name,
            "tagline": org.tagline,
            "domain": org.domain,
            "planName": org.plan_name,
            "status": org.status,
            "theme": json.loads(org.theme_json or "{}"),
            "config": cfg,
            "locations": _read_locations_from_cfg(cfg),
            "updatedAt": org.updated_at,
        },
    }


@router.put("")
def update_organization(
    payload: OrganizationUpdate,
    _user: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    org = _get_actor_org(db, _user)

    if payload.name is not None:
        org.name = payload.name.strip()
    if payload.tagline is not None:
        org.tagline = payload.tagline.strip()
    if payload.domain is not None:
        org.domain = payload.domain.strip()
    if payload.planName is not None:
        org.plan_name = payload.planName.strip()
    if payload.status is not None:
        org.status = payload.status.strip()
    if payload.theme is not None:
        org.theme_json = json.dumps(payload.theme)
    if payload.config is not None:
        existing_cfg = json.loads(org.config_json or "{}")
        merged_cfg = {**existing_cfg, **payload.config}
        org.config_json = json.dumps(merged_cfg)

    db.commit()
    return {"success": True, "id": org.id}


@router.get("/locations")
def list_locations(
    tenantId: str | None = Query(default=None),
    organizationId: str | None = Query(default=None),
    _user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    if (_user.role or "").strip().upper() == "SUPER_ADMIN":
        _tenant_id, org_id = resolve_platform_scope(
            db, _user, tenant_id=tenantId, organization_id=organizationId
        )
        org = db.get(Organization, org_id)
    else:
        org = _get_actor_org(db, _user)
    cfg = json.loads(org.config_json or "{}")
    locations = _read_locations_from_cfg(cfg)
    return {"success": True, "count": len(locations), "data": locations}


@router.post("/locations", status_code=status.HTTP_201_CREATED)
def create_location(
    payload: LocationUpsert,
    _user: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    org = _get_actor_org(db, _user)
    cfg = json.loads(org.config_json or "{}")
    locations = _read_locations_from_cfg(cfg)
    loc_id = f"LOC_{secrets.token_hex(4).upper()}"
    new_loc = _normalize_location(
        {
            "id": loc_id,
            "name": payload.name.strip(),
            "image": payload.image or "",
            "manager": payload.manager or "",
            "pincode": payload.pincode or "",
            "address": payload.address or "",
            "city": payload.city or "",
            "state": payload.state or "",
            "country": payload.country or "India",
            "latitude": payload.latitude,
            "longitude": payload.longitude,
            "status": payload.status or "Active",
            "floors": [f.model_dump() for f in (payload.floors or [])],
        },
        len(locations),
    )
    locations.append(new_loc)
    cfg["locations"] = locations
    org.config_json = json.dumps(cfg)
    db.commit()
    return {"success": True, "id": loc_id, "data": new_loc}


@router.patch("/locations/{location_id}")
def update_location(
    location_id: str,
    payload: LocationUpsert,
    _user: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    org = _get_actor_org(db, _user)
    cfg = json.loads(org.config_json or "{}")
    locations = _read_locations_from_cfg(cfg)
    idx = next((i for i, loc in enumerate(locations) if loc["id"] == location_id), -1)
    if idx < 0:
        raise AppError(status.HTTP_404_NOT_FOUND, "Location not found.")
    existing = locations[idx]
    updated = _normalize_location(
        {
            "id": location_id,
            "name": payload.name.strip(),
            "image": payload.image if payload.image is not None else existing.get("image", ""),
            "manager": payload.manager if payload.manager is not None else existing.get("manager", ""),
            "pincode": payload.pincode if payload.pincode is not None else existing.get("pincode", ""),
            "address": payload.address if payload.address is not None else existing.get("address", ""),
            "city": payload.city if payload.city is not None else existing.get("city", ""),
            "state": payload.state if payload.state is not None else existing.get("state", ""),
            "country": payload.country if payload.country is not None else existing.get("country", "India"),
            "latitude": payload.latitude if payload.latitude is not None else existing.get("latitude"),
            "longitude": payload.longitude if payload.longitude is not None else existing.get("longitude"),
            "status": payload.status or existing.get("status", "Active"),
            "floors": [f.model_dump() for f in payload.floors] if payload.floors is not None else existing.get("floors", []),
        },
        idx,
    )
    locations[idx] = updated
    cfg["locations"] = locations
    org.config_json = json.dumps(cfg)
    db.commit()
    return {"success": True, "data": updated}


@router.delete("/locations/{location_id}")
def delete_location(
    location_id: str,
    _user: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    org = _get_actor_org(db, _user)
    cfg = json.loads(org.config_json or "{}")
    locations = _read_locations_from_cfg(cfg)
    next_locs = [loc for loc in locations if loc["id"] != location_id]
    if len(next_locs) == len(locations):
        raise AppError(status.HTTP_404_NOT_FOUND, "Location not found.")
    cfg["locations"] = next_locs
    org.config_json = json.dumps(cfg)
    db.commit()
    return {"success": True, "id": location_id}


@router.post("/locations/{location_id}/floors", status_code=status.HTTP_201_CREATED)
def add_location_floor(
    location_id: str,
    payload: FloorPayload,
    _user: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    org = _get_actor_org(db, _user)
    cfg = json.loads(org.config_json or "{}")
    locations = _read_locations_from_cfg(cfg)
    loc = next((item for item in locations if item["id"] == location_id), None)
    if not loc:
        raise AppError(status.HTTP_404_NOT_FOUND, "Location not found.")
    floor_id = payload.id or f"FLR_{secrets.token_hex(4).upper()}"
    floor_obj = {
        "id": floor_id,
        "name": payload.name.strip(),
        "floorNumber": payload.floorNumber.strip(),
        "capacity": int(payload.capacity or 0),
        "department": payload.department.strip(),
        "notes": payload.notes.strip(),
    }
    floors = loc.get("floors") or []
    existing_idx = next((i for i, f in enumerate(floors) if f["id"] == floor_id), -1)
    if existing_idx >= 0:
        floors[existing_idx] = floor_obj
    else:
        floors.append(floor_obj)
    loc["floors"] = floors
    cfg["locations"] = locations
    org.config_json = json.dumps(cfg)
    db.commit()
    return {"success": True, "data": loc}


@router.delete("/locations/{location_id}/floors/{floor_id}")
def delete_location_floor(
    location_id: str,
    floor_id: str,
    user: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    org = _get_actor_org(db, user)
    cfg = json.loads(org.config_json or "{}")
    locations = _read_locations_from_cfg(cfg)
    loc = next((item for item in locations if item["id"] == location_id), None)
    if not loc:
        raise AppError(status.HTTP_404_NOT_FOUND, "Location not found.")
    floors = loc.get("floors") or []
    loc["floors"] = [f for f in floors if f["id"] != floor_id]
    cfg["locations"] = locations
    org.config_json = json.dumps(cfg)
    db.commit()
    return {"success": True, "data": loc}
