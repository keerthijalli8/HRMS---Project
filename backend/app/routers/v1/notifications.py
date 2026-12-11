"""Notification feed and read-state management endpoints."""

from __future__ import annotations

import json
import secrets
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
    require_verified_tenant_context,
)
from app.models.core import Employee, NotificationItem, Organization, TenantRecord

router = APIRouter(prefix="/notifications", tags=["Notifications"])


class NotificationCreate(BaseModel):
    employeeId: str = "all"
    category: str = "system"
    icon: str = "bell"
    title: str = Field(..., min_length=1)
    message: str = Field(..., min_length=1)
    meta: dict[str, Any] | None = None


class ReadStateUpdate(BaseModel):
    isRead: bool = True


def _serialize_notification(n: NotificationItem) -> dict[str, Any]:
    return {
        "id": n.id,
        "employeeId": n.employee_id,
        "targetEmployeeId": n.employee_id,
        "category": n.category,
        "type": n.category,
        "icon": n.icon,
        "title": n.title,
        "message": n.message,
        "desc": n.message,
        "isRead": bool(n.is_read),
        "unread": not bool(n.is_read),
        "meta": json.loads(n.meta_json or "{}"),
        "createdAt": n.created_at,
    }


def _notification_tenant_id(n: NotificationItem) -> str | None:
    try:
        meta = json.loads(n.meta_json or "{}")
    except (TypeError, json.JSONDecodeError):
        return None
    tenant_id = meta.get("tenantId") if isinstance(meta, dict) else None
    return str(tenant_id).strip() if tenant_id else None


def _notification_is_visible_to_user(
    db: Session,
    notification: NotificationItem,
    user: CurrentUser,
) -> bool:
    if user.role.upper() == "SUPER_ADMIN":
        return True

    tenant_id = require_verified_tenant_context(db, user)
    if notification.employee_id == user.employee_id:
        return True
    if notification.employee_id == "all":
        return _notification_tenant_id(notification) == tenant_id
    return False


def _require_notification_recipient(
    db: Session,
    user: CurrentUser,
    employee_id: str,
) -> Employee:
    tenant_id = require_verified_tenant_context(db, user)
    employee = db.get(Employee, employee_id)
    if not employee or employee.is_active != 1:
        raise AppError(status.HTTP_404_NOT_FOUND, "Notification recipient not found.")

    organization = db.get(Organization, employee.organization_id)
    tenant = db.get(TenantRecord, organization.tenant_id) if organization else None
    if (
        not organization
        or organization.tenant_id != tenant_id
        or not tenant
        or tenant.id != tenant_id
        or (organization.status or "").strip().casefold() != "active"
        or (tenant.status or "").strip().casefold() != "active"
    ):
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Notification recipient is outside the authenticated tenant.",
        )
    return employee


@router.get("")
def list_notifications(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    stmt = select(NotificationItem)
    if user.role.upper() != "SUPER_ADMIN":
        require_verified_tenant_context(db, user)
    rows = db.scalars(stmt.order_by(NotificationItem.created_at.desc())).all()
    items = [
        _serialize_notification(n)
        for n in rows
        if _notification_is_visible_to_user(db, n, user)
    ]
    return {"count": len(items), "data": items}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_notification(
    payload: NotificationCreate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    if payload.category.strip().casefold() == "leave":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Leave notifications are created only by authorized leave actions.",
        )
    recipient_id = payload.employeeId.strip()
    if not recipient_id or recipient_id == "all":
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            "A verified employee recipient is required.",
        )
    _require_notification_recipient(db, user, recipient_id)
    notif = NotificationItem(
        id=f"NOTIF_{secrets.token_hex(4)}",
        employee_id=recipient_id,
        category=payload.category.strip() or "system",
        icon=payload.icon.strip() or "bell",
        title=payload.title.strip(),
        message=payload.message.strip(),
        is_read=0,
        meta_json=json.dumps(payload.meta or {}),
    )
    db.add(notif)
    db.commit()
    return {"success": True, "id": notif.id, "data": _serialize_notification(notif)}


@router.patch("/{notif_id}/read")
def set_notification_read_state(
    notif_id: str,
    payload: ReadStateUpdate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    notif = db.get(NotificationItem, notif_id)
    if not notif:
        raise AppError(status.HTTP_404_NOT_FOUND, "Notification not found.")
    if not _notification_is_visible_to_user(db, notif, user):
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to update this notification.")
    notif.is_read = 1 if payload.isRead else 0
    db.commit()
    return {"success": True, "data": _serialize_notification(notif)}


@router.post("/read-all")
def mark_all_notifications_read(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(select(NotificationItem).where(NotificationItem.is_read == 0)).all()
    rows = [
        row
        for row in rows
        if _notification_is_visible_to_user(db, row, user)
    ]
    for row in rows:
        row.is_read = 1
    db.commit()
    return {"success": True, "updated": len(rows)}
