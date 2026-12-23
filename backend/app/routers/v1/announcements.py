"""Company announcement publishing and feed endpoints."""

from __future__ import annotations

import json
import secrets
import uuid
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    AppError,
    CurrentUser,
    authenticate,
    require_hr,
    require_verified_tenant_context,
)
from app.deps import require_permission
from app.models.core import Announcement, NotificationItem
from app.routers.v1.notifications import _require_notification_recipient

router = APIRouter(prefix="/announcements", tags=["Announcements"])


class AnnouncementCreate(BaseModel):
    title: str = Field(..., min_length=1)
    message: str = Field(..., min_length=1)
    audience: str = "ALL"
    priority: str = "Normal"
    category: str = "General"
    status: str = "Published"
    publishAt: str | None = None
    expiresAt: str | None = None
    meta: dict[str, Any] | None = None


class AnnouncementUpdate(BaseModel):
    title: str | None = None
    message: str | None = None
    audience: str | None = None
    priority: str | None = None
    category: str | None = None
    status: str | None = None
    publishAt: str | None = None
    expiresAt: str | None = None
    meta: dict[str, Any] | None = None


def _serialize_announcement(a: Announcement) -> dict[str, Any]:
    return {
        "id": a.id,
        "title": a.title,
        "message": a.message,
        "content": a.message,
        "description": a.message,
        "audience": a.audience,
        "priority": a.priority,
        "category": a.category,
        "status": a.status,
        "publishAt": a.publish_at,
        "expiresAt": a.expires_at,
        "meta": json.loads(a.meta_json or "{}"),
        "createdBy": a.created_by,
        "createdAt": a.created_at,
    }


@router.get("")
def list_announcements(
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    rows = db.scalars(
        select(Announcement)
        .where(Announcement.tenant_id == tenant_id)
        .order_by(Announcement.created_at.desc())
    ).all()
    items = [_serialize_announcement(a) for a in rows]
    return {"count": len(items), "data": items}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_announcement(
    payload: AnnouncementCreate,
    user: CurrentUser = Depends(require_permission("Announcements", "Create Announcement")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    ann = Announcement(
        id=f"ANN_{secrets.token_hex(4)}",
        title=payload.title.strip(),
        message=payload.message.strip(),
        audience=payload.audience.strip() or "ALL",
        priority=payload.priority.strip() or "Normal",
        category=payload.category.strip() or "General",
        status=payload.status.strip() or "Published",
        tenant_id=tenant_id,
        publish_at=payload.publishAt,
        expires_at=payload.expiresAt,
        meta_json=json.dumps(payload.meta or {}),
        created_by=user.employee_id,
    )
    db.add(ann)
    if ann.status == "Published":
        recipients = (
            payload.meta.get("recipients")
            if isinstance(payload.meta, dict) and isinstance(payload.meta.get("recipients"), list)
            else []
        )
        targets = recipients if (ann.audience.upper() == "SELECTED" and recipients) else ["all"]
        for target_id in targets:
            recipient_id = str(target_id).strip()
            if recipient_id != "all":
                _require_notification_recipient(db, user, recipient_id)
            db.add(
                NotificationItem(
                    id=f"NOTIF_{uuid.uuid4().hex[:8]}",
                    employee_id=recipient_id,
                    category="announcement",
                    icon="megaphone",
                    title=ann.title,
                    message=ann.message,
                    is_read=0,
                    meta_json=json.dumps({
                        "announcementId": ann.id,
                        "priority": ann.priority,
                        "category": ann.category,
                        "tenantId": tenant_id,
                    }),
                )
            )
    db.commit()
    return {"success": True, "id": ann.id, "data": _serialize_announcement(ann)}


@router.patch("/{ann_id}")
def update_announcement(
    ann_id: str,
    payload: AnnouncementUpdate,
    user: CurrentUser = Depends(require_permission("Announcements", "Edit Announcement")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    ann = db.get(Announcement, ann_id)
    if not ann or ann.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Announcement not found.")
    if payload.title is not None:
        ann.title = payload.title.strip()
    if payload.message is not None:
        ann.message = payload.message.strip()
    if payload.audience is not None:
        ann.audience = payload.audience.strip()
    if payload.priority is not None:
        ann.priority = payload.priority.strip()
    if payload.category is not None:
        ann.category = payload.category.strip()
    prev_status = ann.status
    if payload.status is not None:
        ann.status = payload.status.strip()
    if payload.publishAt is not None:
        ann.publish_at = payload.publishAt
    if payload.expiresAt is not None:
        ann.expires_at = payload.expiresAt
    if payload.meta is not None:
        merged = json.loads(ann.meta_json or "{}")
        merged.update(payload.meta)
        ann.meta_json = json.dumps(merged)
    if prev_status != "Published" and ann.status == "Published":
        db.add(
            NotificationItem(
                id=f"NOTIF_{uuid.uuid4().hex[:8]}",
                employee_id="all",
                category="announcement",
                icon="megaphone",
                title=ann.title,
                message=ann.message,
                is_read=0,
                meta_json=json.dumps({
                    "announcementId": ann.id,
                    "priority": ann.priority,
                    "category": ann.category,
                    "tenantId": tenant_id,
                }),
            )
        )
    db.commit()
    return {"success": True, "data": _serialize_announcement(ann)}


@router.delete("/{ann_id}")
def delete_announcement(
    ann_id: str,
    user: CurrentUser = Depends(require_permission("Announcements", "Delete Announcement")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    ann = db.get(Announcement, ann_id)
    if not ann or ann.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Announcement not found.")
    db.delete(ann)
    db.commit()
    return {"success": True, "id": ann_id}
