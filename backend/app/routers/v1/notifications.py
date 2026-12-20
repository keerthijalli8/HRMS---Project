"""Notification feed and per-user read/dismiss state management endpoints."""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    AppError,
    CurrentUser,
    HR_ROLES,
    authenticate,
    require_verified_tenant_context,
)
from app.models.core import (
    Employee,
    NotificationItem,
    NotificationReadState,
    Organization,
    TenantRecord,
)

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


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _effective_is_read(n: NotificationItem, state: NotificationReadState | None) -> bool:
    if state is not None:
        return bool(state.is_read)
    return bool(n.is_read)


def _notif_dedupe_key(n: NotificationItem) -> tuple[str, str, str]:
    return (
        (n.category or "system").strip().casefold(),
        (n.title or "").strip().casefold(),
        (n.message or "").strip().casefold(),
    )


def _sibling_user_notifications(
    db: Session,
    user: CurrentUser,
    source: NotificationItem,
) -> list[NotificationItem]:
    """Return duplicate rows visible to `user` that share the same normalized content key."""
    target_key = _notif_dedupe_key(source)
    candidates = db.scalars(
        select(NotificationItem).where(
            or_(
                NotificationItem.employee_id == "all",
                NotificationItem.employee_id == user.employee_id,
                NotificationItem.id == source.id,
            )
        )
    ).all()
    siblings: list[NotificationItem] = []
    for item in candidates:
        if item.id == source.id or (
            _notif_dedupe_key(item) == target_key and _notification_is_visible_to_user(db, item, user)
        ):
            siblings.append(item)
    return siblings


def _serialize_notification(n: NotificationItem, state: NotificationReadState | None = None) -> dict[str, Any]:
    is_read = _effective_is_read(n, state)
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
        "isRead": is_read,
        "unread": not is_read,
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

    if notification.employee_id not in {"all", user.employee_id}:
        return False

    if not user.tenant_id:
        return True

    tenant_id = require_verified_tenant_context(db, user)
    if notification.employee_id == user.employee_id:
        return True
    if notification.employee_id == "all":
        notif_tenant = _notification_tenant_id(notification)
        return notif_tenant is None or notif_tenant == tenant_id
    return False


def _require_notification_recipient(
    db: Session,
    user: CurrentUser,
    employee_id: str,
) -> Employee:
    employee = db.get(Employee, employee_id)
    if not employee or employee.is_active != 1:
        raise AppError(status.HTTP_404_NOT_FOUND, "Notification recipient not found.")

    if not user.tenant_id:
        return employee

    tenant_id = require_verified_tenant_context(db, user)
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


def _get_or_create_read_state(
    db: Session,
    notification_id: str,
    employee_id: str,
) -> NotificationReadState:
    row = db.scalars(
        select(NotificationReadState).where(
            NotificationReadState.notification_id == notification_id,
            NotificationReadState.employee_id == employee_id,
        )
    ).first()
    if row is None:
        row = NotificationReadState(
            id=f"NREAD_{secrets.token_hex(6)}",
            notification_id=notification_id,
            employee_id=employee_id,
            is_read=0,
            is_dismissed=0,
            updated_at=_now_iso(),
        )
        db.add(row)
    return row


@router.get("")
def list_notifications(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    if user.role.upper() != "SUPER_ADMIN" and user.tenant_id:
        require_verified_tenant_context(db, user)
    rows = db.scalars(
        select(NotificationItem)
        .where(
            or_(
                NotificationItem.employee_id == "all",
                NotificationItem.employee_id == user.employee_id,
            )
        )
        .order_by(NotificationItem.created_at.desc())
    ).all()
    rows = [n for n in rows if _notification_is_visible_to_user(db, n, user)]

    notif_ids = [n.id for n in rows]
    states_by_id: dict[str, NotificationReadState] = {}
    if notif_ids:
        state_rows = db.scalars(
            select(NotificationReadState).where(
                NotificationReadState.employee_id == user.employee_id,
                NotificationReadState.notification_id.in_(notif_ids),
            )
        ).all()
        states_by_id = {s.notification_id: s for s in state_rows}

    items: list[dict[str, Any]] = []
    seen_keys: set[tuple[str, str, str]] = set()
    for n in rows:
        st = states_by_id.get(n.id)
        if st is not None and bool(st.is_dismissed):
            continue
        key = _notif_dedupe_key(n)
        if key in seen_keys:
            continue
        seen_keys.add(key)
        items.append(_serialize_notification(n, st))

    unread_count = sum(1 for item in items if not item["isRead"])
    return {"count": len(items), "unreadCount": unread_count, "data": items}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_notification(
    payload: NotificationCreate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    category = payload.category.strip() or "system"
    if category.casefold() == "leave":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "Leave notifications are created only by authorized leave actions.",
        )
    target_emp = (payload.employeeId or "").strip()
    if not target_emp or (target_emp == "all" and user.role.upper() not in HR_ROLES):
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            "A verified employee recipient is required.",
        )
    if target_emp != "all":
        _require_notification_recipient(db, user, target_emp)

    title = payload.title.strip()
    message = payload.message.strip()
    meta_payload = dict(payload.meta or {})
    if target_emp == "all" and user.tenant_id and "tenantId" not in meta_payload:
        meta_payload["tenantId"] = require_verified_tenant_context(db, user)

    existing = db.scalars(
        select(NotificationItem).where(
            NotificationItem.employee_id == target_emp,
            func.lower(func.trim(NotificationItem.category)) == category.casefold(),
            func.lower(func.trim(NotificationItem.title)) == title.casefold(),
            func.lower(func.trim(NotificationItem.message)) == message.casefold(),
        )
    ).first()
    if existing:
        return {"success": True, "id": existing.id, "data": _serialize_notification(existing), "deduplicated": True}

    notif = NotificationItem(
        id=f"NOTIF_{secrets.token_hex(4)}",
        employee_id=target_emp,
        category=category,
        icon=payload.icon.strip() or "bell",
        title=title,
        message=message,
        is_read=0,
        meta_json=json.dumps(meta_payload),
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

    now_str = _now_iso()
    primary_state: NotificationReadState | None = None
    for item in _sibling_user_notifications(db, user, notif):
        state = _get_or_create_read_state(db, item.id, user.employee_id)
        state.is_read = 1 if payload.isRead else 0
        state.updated_at = now_str
        if item.employee_id == user.employee_id or (item.employee_id != "all" and user.role.upper() in HR_ROLES):
            item.is_read = 1 if payload.isRead else 0
        if item.id == notif.id:
            primary_state = state
    db.commit()
    return {"success": True, "data": _serialize_notification(notif, primary_state)}


@router.post("/read-all")
def mark_all_notifications_read(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(NotificationItem).where(
            or_(
                NotificationItem.employee_id == "all",
                NotificationItem.employee_id == user.employee_id,
            )
        )
    ).all()
    rows = [row for row in rows if _notification_is_visible_to_user(db, row, user)]
    if not rows:
        return {"success": True, "updated": 0, "unreadCount": 0}

    notif_ids = [r.id for r in rows]
    existing_states = {
        s.notification_id: s
        for s in db.scalars(
            select(NotificationReadState).where(
                NotificationReadState.employee_id == user.employee_id,
                NotificationReadState.notification_id.in_(notif_ids),
            )
        ).all()
    }

    now_str = _now_iso()
    updated = 0
    for row in rows:
        st = existing_states.get(row.id)
        if st is not None and bool(st.is_dismissed):
            continue
        was_read = _effective_is_read(row, st)
        if not was_read:
            updated += 1
        if st is None:
            st = NotificationReadState(
                id=f"NREAD_{secrets.token_hex(6)}",
                notification_id=row.id,
                employee_id=user.employee_id,
                is_read=1,
                is_dismissed=0,
                updated_at=now_str,
            )
            db.add(st)
        else:
            st.is_read = 1
            st.updated_at = now_str
        if row.employee_id == user.employee_id:
            row.is_read = 1

    db.commit()
    return {"success": True, "updated": updated, "unreadCount": 0}


@router.delete("/{notif_id}")
def dismiss_notification(
    notif_id: str,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    notif = db.get(NotificationItem, notif_id)
    if not notif:
        raise AppError(status.HTTP_404_NOT_FOUND, "Notification not found.")
    if notif.employee_id not in {"all", user.employee_id} and user.role.upper() not in HR_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to dismiss this notification.")

    now_str = _now_iso()
    for item in _sibling_user_notifications(db, user, notif):
        state = _get_or_create_read_state(db, item.id, user.employee_id)
        state.is_dismissed = 1
        state.is_read = 1
        state.updated_at = now_str
        if item.employee_id == user.employee_id:
            item.is_read = 1
    db.commit()
    return {"success": True, "id": notif_id}
