"""Notification feed and read-state management endpoints."""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, HR_ROLES, authenticate
from app.models.core import NotificationItem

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


@router.get("")
def list_notifications(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    stmt = select(NotificationItem)
    if user.role.upper() not in HR_ROLES:
        stmt = stmt.where(
            or_(
                NotificationItem.employee_id == "all",
                NotificationItem.employee_id == user.employee_id,
            )
        )
    rows = db.scalars(stmt.order_by(NotificationItem.created_at.desc())).all()
    items = [_serialize_notification(n) for n in rows]
    return {"count": len(items), "data": items}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_notification(
    payload: NotificationCreate,
    _user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    notif = NotificationItem(
        id=f"NOTIF_{secrets.token_hex(4)}",
        employee_id=payload.employeeId.strip() or "all",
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
    if notif.employee_id not in {"all", user.employee_id} and user.role.upper() not in HR_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to update this notification.")
    notif.is_read = 1 if payload.isRead else 0
    db.commit()
    return {"success": True, "data": _serialize_notification(notif)}


@router.post("/read-all")
def mark_all_notifications_read(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(NotificationItem).where(
            NotificationItem.is_read == 0,
            or_(
                NotificationItem.employee_id == "all",
                NotificationItem.employee_id == user.employee_id,
            ),
        )
    ).all()
    for row in rows:
        row.is_read = 1
    db.commit()
    return {"success": True, "updated": len(rows)}
