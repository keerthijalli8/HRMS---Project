"""Organization profile, branding theme, and HR configuration endpoints."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, authenticate, require_roles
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


@router.get("")
def get_organization(_user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    org = db.scalars(select(Organization).order_by(Organization.created_at.asc())).first()
    if not org:
        raise AppError(status.HTTP_404_NOT_FOUND, "Organization record not initialized.")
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
            "config": json.loads(org.config_json or "{}"),
            "updatedAt": org.updated_at,
        },
    }


@router.put("")
def update_organization(
    payload: OrganizationUpdate,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN", "ADMIN")),
    db: Session = Depends(get_db),
):
    org = db.scalars(select(Organization).order_by(Organization.created_at.asc())).first()
    if not org:
        raise AppError(status.HTTP_404_NOT_FOUND, "Organization record not found.")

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
        org.config_json = json.dumps(payload.config)

    db.commit()
    return {"success": True, "id": org.id}
