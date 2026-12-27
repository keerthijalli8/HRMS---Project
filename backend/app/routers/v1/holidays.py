"""Company holiday calendar endpoints."""

from __future__ import annotations

import json
import secrets
import uuid

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.database import _ensure_column, get_db
from app.core.security import (
    AppError,
    CurrentUser,
    authenticate,
    is_valid_iso_date,
    require_hr,
    require_verified_tenant_context,
)
from app.models.core import Holiday, NotificationItem

router = APIRouter(prefix="/holidays", tags=["Holidays"])
_HOLIDAY_COLS_READY = False


def _ensure_holiday_columns(db: Session) -> None:
    global _HOLIDAY_COLS_READY
    if _HOLIDAY_COLS_READY:
        return
    try:
        bind = db.get_bind()
        with bind.begin() as conn:
            table_ref = "workforce.holidays" if conn.dialect.name == "postgresql" else "holidays"
            _ensure_column(conn, table_ref, "description", "TEXT")
            _ensure_column(conn, table_ref, "department", "TEXT")
        _HOLIDAY_COLS_READY = True
    except Exception:
        _HOLIDAY_COLS_READY = True


class HolidayCreate(BaseModel):
    title: str = Field(..., min_length=1)
    holidayDate: str = Field(..., min_length=8)
    category: str = "Public"
    location: str = "All Locations"
    description: str | None = None
    department: str | None = None


class HolidayUpdate(BaseModel):
    title: str | None = None
    holidayDate: str | None = None
    category: str | None = None
    location: str | None = None
    description: str | None = None
    department: str | None = None


def _serialize_holiday(h: Holiday) -> dict:
    return {
        "id": h.id,
        "title": h.title,
        "name": h.title,
        "festivalName": h.title,
        "holidayDate": h.holiday_date,
        "date": h.holiday_date,
        "category": h.category,
        "type": h.category,
        "location": h.location,
        "description": h.description or "",
        "department": h.department or "All departments",
        "createdAt": h.created_at,
    }


@router.get("")
def list_holidays(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    tenant_id = require_verified_tenant_context(db, user)
    _ensure_holiday_columns(db)
    rows = db.scalars(
        select(Holiday)
        .where(Holiday.tenant_id == tenant_id)
        .order_by(Holiday.holiday_date.asc())
    ).all()
    items = [_serialize_holiday(h) for h in rows]
    return {"count": len(items), "data": items}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_holiday(
    payload: HolidayCreate,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    _ensure_holiday_columns(db)
    if not is_valid_iso_date(payload.holidayDate):
        raise AppError(status.HTTP_400_BAD_REQUEST, "holidayDate must be YYYY-MM-DD.")
    holiday = Holiday(
        id=f"HOL_{secrets.token_hex(4)}",
        title=payload.title.strip(),
        holiday_date=payload.holidayDate,
        category=payload.category.strip() or "Public",
        location=payload.location.strip() or "All Locations",
        description=(payload.description or "").strip() or None,
        department=(payload.department or "").strip() or "All departments",
        tenant_id=tenant_id,
    )
    db.add(holiday)
    db.add(
        NotificationItem(
            id=f"NOTIF_{uuid.uuid4().hex[:8]}",
            employee_id="all",
            category="announcement",
            icon="calendar",
            title=f"Holiday Announced: {holiday.title}",
            message=f"{holiday.title} ({holiday.holiday_date}) has been added to the Holiday Calendar.",
            is_read=0,
            meta_json=json.dumps({
                "holidayId": holiday.id,
                "holidayDate": holiday.holiday_date,
                "category": holiday.category,
                "tenantId": tenant_id,
            }),
        )
    )
    db.commit()
    return {"success": True, "id": holiday.id, "data": _serialize_holiday(holiday)}


@router.patch("/{holiday_id}")
def update_holiday(
    holiday_id: str,
    payload: HolidayUpdate,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    _ensure_holiday_columns(db)
    holiday = db.get(Holiday, holiday_id)
    if not holiday or holiday.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Holiday not found.")
    if payload.title is not None and payload.title.strip():
        holiday.title = payload.title.strip()
    if payload.holidayDate is not None:
        if not is_valid_iso_date(payload.holidayDate):
            raise AppError(status.HTTP_400_BAD_REQUEST, "holidayDate must be YYYY-MM-DD.")
        holiday.holiday_date = payload.holidayDate
    if payload.category is not None and payload.category.strip():
        holiday.category = payload.category.strip()
    if payload.location is not None and payload.location.strip():
        holiday.location = payload.location.strip()
    if payload.description is not None:
        holiday.description = payload.description.strip() or None
    if payload.department is not None:
        holiday.department = payload.department.strip() or "All departments"
    db.commit()
    return {"success": True, "id": holiday.id, "data": _serialize_holiday(holiday)}


@router.delete("/{holiday_id}")
def delete_holiday(
    holiday_id: str,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    _ensure_holiday_columns(db)
    holiday = db.get(Holiday, holiday_id)
    if not holiday or holiday.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Holiday not found.")
    db.delete(holiday)
    db.commit()
    return {"success": True, "id": holiday_id}
