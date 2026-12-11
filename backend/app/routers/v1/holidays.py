"""Company holiday calendar endpoints."""

from __future__ import annotations

import json
import secrets
import uuid

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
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


class HolidayCreate(BaseModel):
    title: str = Field(..., min_length=1)
    holidayDate: str = Field(..., min_length=8)
    category: str = "Public"
    location: str = "All Locations"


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
        "createdAt": h.created_at,
    }


@router.get("")
def list_holidays(_user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(select(Holiday).order_by(Holiday.holiday_date.asc())).all()
    items = [_serialize_holiday(h) for h in rows]
    return {"count": len(items), "data": items}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_holiday(
    payload: HolidayCreate,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    if not is_valid_iso_date(payload.holidayDate):
        raise AppError(status.HTTP_400_BAD_REQUEST, "holidayDate must be YYYY-MM-DD.")
    holiday = Holiday(
        id=f"HOL_{secrets.token_hex(4)}",
        title=payload.title.strip(),
        holiday_date=payload.holidayDate,
        category=payload.category.strip() or "Public",
        location=payload.location.strip() or "All Locations",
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
            is_read=False,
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


@router.delete("/{holiday_id}")
def delete_holiday(
    holiday_id: str,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    holiday = db.get(Holiday, holiday_id)
    if not holiday:
        raise AppError(status.HTTP_404_NOT_FOUND, "Holiday not found.")
    db.delete(holiday)
    db.commit()
    return {"success": True, "id": holiday_id}
