"""Shift templates and employee shift assignment endpoints."""

from __future__ import annotations

import json
import secrets

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, HR_ROLES, LEADERSHIP_ROLES, authenticate, get_leave_accessible_employee_ids, is_valid_iso_date, require_hr, require_leadership, today_ist
from app.models.core import Employee, Organization, Shift, ShiftAssignment, ShiftSwapRequest

router = APIRouter(prefix="/shifts", tags=["Shifts"])
_SWAP_TABLE_READY = False


def _ensure_swap_table(db: Session) -> None:
    global _SWAP_TABLE_READY
    if _SWAP_TABLE_READY:
        return
    ShiftSwapRequest.__table__.create(bind=db.get_bind(), checkfirst=True)
    _SWAP_TABLE_READY = True


class ShiftCreate(BaseModel):
    name: str = Field(..., min_length=1)
    code: str = Field(..., min_length=1)
    startTime: str = Field(..., min_length=3)
    endTime: str = Field(..., min_length=3)
    graceMinutes: int = Field(default=15, ge=0, le=120)
    breakMinutes: int = Field(default=60, ge=0, le=240)
    weeklyOffs: str = "Saturday, Sunday"
    description: str = ""
    shiftType: str = "Custom"
    workMode: str = "Office"


class ShiftUpdate(BaseModel):
    name: str | None = None
    startTime: str | None = None
    endTime: str | None = None
    graceMinutes: int | None = None
    breakMinutes: int | None = None
    weeklyOffs: str | None = None
    description: str | None = None
    shiftType: str | None = None
    workMode: str | None = None
    isActive: int | None = None


class ShiftAssignPayload(BaseModel):
    employeeId: str = Field(..., min_length=1)
    shiftId: str = Field(..., min_length=1)
    effectiveDate: str | None = None


class ShiftSwapCreate(BaseModel):
    targetDate: str = Field(..., min_length=8)
    requestedShift: str = Field(..., min_length=1)
    currentShift: str | None = None
    swapWithId: str | None = None
    swapWithName: str | None = None
    reason: str = Field(..., min_length=3)


class ShiftSwapReview(BaseModel):
    status: str = Field(..., min_length=3)
    comment: str | None = None


def _read_shift_meta(db: Session) -> dict[str, dict]:
    org = db.scalars(select(Organization).order_by(Organization.created_at.asc())).first()
    if not org:
        return {}
    cfg = json.loads(org.config_json or "{}")
    meta = cfg.get("shiftMeta")
    return meta if isinstance(meta, dict) else {}


def _write_shift_meta(db: Session, shift_id: str, data: dict) -> None:
    org = db.scalars(select(Organization).order_by(Organization.created_at.asc())).first()
    if not org:
        return
    cfg = json.loads(org.config_json or "{}")
    meta = cfg.get("shiftMeta") if isinstance(cfg.get("shiftMeta"), dict) else {}
    meta[shift_id] = {**(meta.get(shift_id) or {}), **data}
    cfg["shiftMeta"] = meta
    org.config_json = json.dumps(cfg)


PREDEFINED_SHIFTS = [
    {
        "id": "SHF_GEN",
        "name": "General Shift",
        "code": "GEN",
        "startTime": "09:00",
        "endTime": "18:00",
        "graceMinutes": 15,
        "breakMinutes": 60,
        "weeklyOffs": "Saturday, Sunday",
        "description": "Standard office shift (09:00 AM - 06:00 PM)",
        "shiftType": "General",
        "workMode": "Office",
    },
    {
        "id": "SHF_B",
        "name": "B Shift",
        "code": "BSH",
        "startTime": "14:00",
        "endTime": "23:00",
        "graceMinutes": 15,
        "breakMinutes": 60,
        "weeklyOffs": "Saturday, Sunday",
        "description": "Afternoon shift (02:00 PM - 11:00 PM)",
        "shiftType": "B Shift",
        "workMode": "Office",
    },
    {
        "id": "SHF_C",
        "name": "C Shift",
        "code": "CSH",
        "startTime": "22:00",
        "endTime": "07:00",
        "graceMinutes": 15,
        "breakMinutes": 60,
        "weeklyOffs": "Saturday, Sunday",
        "description": "Overnight shift (10:00 PM - 07:00 AM next day)",
        "shiftType": "C Shift",
        "workMode": "Office",
    },
]


def _parse_hhmm_minutes(value: str | None) -> int | None:
    try:
        parts = str(value or "").strip().split(":")
        if len(parts) < 2:
            return None
        return int(parts[0]) * 60 + int(parts[1])
    except Exception:
        return None


def _compute_shift_timing(start_time: str, end_time: str, break_minutes: int) -> tuple[bool, float]:
    start_m = _parse_hhmm_minutes(start_time)
    end_m = _parse_hhmm_minutes(end_time)
    if start_m is None or end_m is None:
        return False, 8.0
    is_overnight = end_m <= start_m
    span_m = (end_m + 24 * 60 - start_m) if is_overnight else (end_m - start_m)
    net_m = max(span_m - max(break_minutes, 0), 0)
    return is_overnight, round(net_m / 60.0, 2)


def _ensure_predefined_shifts(db: Session) -> None:
    existing = db.scalars(select(Shift)).all()
    existing_names = {(s.name or "").strip().lower() for s in existing}
    existing_codes = {(s.code or "").strip().upper() for s in existing}
    created = False
    for spec in PREDEFINED_SHIFTS:
        if spec["name"].lower() in existing_names or spec["code"].upper() in existing_codes:
            continue
        shift = Shift(
            id=spec["id"],
            name=spec["name"],
            code=spec["code"],
            start_time=spec["startTime"],
            end_time=spec["endTime"],
            grace_minutes=spec["graceMinutes"],
            work_mode=spec["workMode"],
            is_active=1,
        )
        db.add(shift)
        _write_shift_meta(
            db,
            shift.id,
            {
                "breakMinutes": spec["breakMinutes"],
                "weeklyOffs": spec["weeklyOffs"],
                "description": spec["description"],
                "shiftType": spec["shiftType"],
            },
        )
        existing_names.add(spec["name"].lower())
        existing_codes.add(spec["code"].upper())
        created = True
    if created:
        db.commit()


def _serialize_shift(s: Shift, meta: dict | None = None) -> dict:
    m = meta or {}
    break_minutes = int(m.get("breakMinutes", 60))
    is_overnight, duration_hours = _compute_shift_timing(s.start_time, s.end_time, break_minutes)
    return {
        "id": s.id,
        "name": s.name,
        "code": s.code,
        "startTime": s.start_time,
        "endTime": s.end_time,
        "isOvernight": is_overnight,
        "durationHours": duration_hours,
        "graceMinutes": s.grace_minutes,
        "breakMinutes": break_minutes,
        "weeklyOffs": m.get("weeklyOffs", "Saturday, Sunday"),
        "description": m.get("description", ""),
        "shiftType": m.get("shiftType", "General" if "general" in s.name.lower() else "Custom"),
        "workMode": s.work_mode,
        "isActive": bool(s.is_active),
        "createdAt": s.created_at,
    }


@router.get("")
def list_shifts(
    includeInactive: bool = Query(default=False),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    from app.core.security import require_verified_tenant_context
    tenant_id = require_verified_tenant_context(db, user)
    _ensure_predefined_shifts(db)
    stmt = select(Shift).where(Shift.tenant_id == tenant_id)
    if not includeInactive:
        stmt = stmt.where(Shift.is_active == 1)
    rows = db.scalars(stmt.order_by(Shift.start_time.asc())).all()
    meta_map = _read_shift_meta(db)
    return {"count": len(rows), "data": [_serialize_shift(s, meta_map.get(s.id)) for s in rows]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_shift(
    payload: ShiftCreate,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    from app.core.security import require_verified_tenant_context
    tenant_id = require_verified_tenant_context(db, user)
    clean_name = payload.name.strip()
    clean_code = payload.code.strip().upper()
    dup = db.scalars(
        select(Shift).where(
            Shift.tenant_id == tenant_id,
            (func.lower(Shift.name) == clean_name.lower()) | (func.upper(Shift.code) == clean_code),
        )
    ).first()
    if dup:
        raise AppError(status.HTTP_409_CONFLICT, f"Shift '{clean_name}' or code '{clean_code}' already exists.")
    shift = Shift(
        id=f"SHF_{secrets.token_hex(4)}",
        name=clean_name,
        code=clean_code,
        start_time=payload.startTime.strip(),
        end_time=payload.endTime.strip(),
        grace_minutes=payload.graceMinutes,
        work_mode=payload.workMode.strip(),
        tenant_id=tenant_id,
        is_active=1,
    )
    db.add(shift)
    meta = {
        "breakMinutes": payload.breakMinutes,
        "weeklyOffs": payload.weeklyOffs.strip() or "Saturday, Sunday",
        "description": payload.description.strip(),
        "shiftType": payload.shiftType.strip() or "Custom",
    }
    _write_shift_meta(db, shift.id, meta)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_400_BAD_REQUEST, f"Shift code already exists: {exc.orig}")
    return {"success": True, "id": shift.id, "data": _serialize_shift(shift, meta)}


@router.patch("/{shift_id}")
def update_shift(
    shift_id: str,
    payload: ShiftUpdate,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    from app.core.security import require_verified_tenant_context
    tenant_id = require_verified_tenant_context(db, user)
    shift = db.get(Shift, shift_id)
    if not shift or shift.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Shift not found.")
    if payload.name is not None:
        shift.name = payload.name.strip()
    if payload.startTime is not None:
        shift.start_time = payload.startTime.strip()
    if payload.endTime is not None:
        shift.end_time = payload.endTime.strip()
    if payload.graceMinutes is not None:
        shift.grace_minutes = payload.graceMinutes
    if payload.workMode is not None:
        shift.work_mode = payload.workMode.strip()
    if payload.isActive is not None:
        shift.is_active = 1 if payload.isActive else 0
    meta_updates = {}
    if payload.breakMinutes is not None:
        meta_updates["breakMinutes"] = payload.breakMinutes
    if payload.weeklyOffs is not None:
        meta_updates["weeklyOffs"] = payload.weeklyOffs.strip()
    if payload.description is not None:
        meta_updates["description"] = payload.description.strip()
    if payload.shiftType is not None:
        meta_updates["shiftType"] = payload.shiftType.strip()
    if meta_updates:
        _write_shift_meta(db, shift.id, meta_updates)
    db.commit()
    meta_map = _read_shift_meta(db)
    return {"success": True, "data": _serialize_shift(shift, meta_map.get(shift.id))}


@router.delete("/{shift_id}")
def delete_shift(
    shift_id: str,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    shift = db.get(Shift, shift_id)
    if not shift:
        raise AppError(status.HTTP_404_NOT_FOUND, "Shift not found.")
    db.delete(shift)
    db.commit()
    return {"success": True, "id": shift_id}


@router.get("/assignments")
def list_shift_assignments(
    employeeId: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    accessible_ids = set(get_leave_accessible_employee_ids(db, user) or [])
    stmt = select(ShiftAssignment, Shift).join(Shift, ShiftAssignment.shift_id == Shift.id).where(
        ShiftAssignment.employee_id.in_(accessible_ids)
    )
    if employeeId:
        target_id = employeeId.strip()
        if target_id not in accessible_ids:
            raise AppError(status.HTTP_404_NOT_FOUND, "Employee is outside the authorized shift scope.")
        stmt = stmt.where(ShiftAssignment.employee_id == target_id)

    rows = db.execute(stmt.order_by(ShiftAssignment.effective_date.desc())).all()
    meta_map = _read_shift_meta(db)
    data = [
        {
            "id": a.id,
            "employeeId": a.employee_id,
            "shiftId": a.shift_id,
            "effectiveDate": a.effective_date,
            "assignedBy": a.assigned_by,
            "shift": _serialize_shift(s, meta_map.get(s.id)),
            "createdAt": a.created_at,
        }
        for a, s in rows
    ]
    return {"count": len(data), "data": data}


@router.post("/assignments", status_code=status.HTTP_201_CREATED)
def assign_shift(
    payload: ShiftAssignPayload,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    from app.core.security import require_verified_tenant_context
    role = (user.role or "").strip().upper()
    if role not in HR_ROLES and role != "MANAGER":
        raise AppError(status.HTTP_403_FORBIDDEN, "Only HR, Admin, or Manager can assign shifts.")
    tenant_id = require_verified_tenant_context(db, user)
    shift = db.scalars(
        select(Shift).where(
            Shift.tenant_id == tenant_id,
            (Shift.id == payload.shiftId.strip()) | (func.upper(Shift.code) == payload.shiftId.strip().upper()),
        )
    ).first()
    if not shift:
        raise AppError(status.HTTP_404_NOT_FOUND, "Shift not found.")
    accessible_ids = set(get_leave_accessible_employee_ids(db, user) or [])
    if payload.employeeId.strip() not in accessible_ids:
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee is outside the authorized shift scope.")
    effective = payload.effectiveDate or today_ist()
    if not is_valid_iso_date(effective):
        raise AppError(status.HTTP_400_BAD_REQUEST, "effectiveDate must be YYYY-MM-DD.")

    assignment = ShiftAssignment(
        id=f"SHFA_{secrets.token_hex(4)}",
        employee_id=payload.employeeId.strip(),
        shift_id=shift.id,
        effective_date=effective,
        assigned_by=user.employee_id,
    )
    db.add(assignment)
    db.commit()
    return {"success": True, "id": assignment.id, "shift": _serialize_shift(shift)}


def _serialize_swap(row: ShiftSwapRequest) -> dict:
    is_swap = bool(row.swap_with_id or (row.swap_with_name and not row.swap_with_name.lower().startswith("none")))
    return {
        "id": row.id,
        "employeeId": row.employee_id,
        "requesterName": row.employee_name or row.employee_id,
        "requesterRole": row.requester_role or "Employee",
        "type": "Swap" if is_swap else "Change",
        "date": row.target_date,
        "targetDate": row.target_date,
        "currentShift": row.current_shift or "General Shift",
        "requestedShift": row.requested_shift,
        "swapWithId": row.swap_with_id,
        "swapWithName": row.swap_with_name,
        "swapWith": row.swap_with_name or "None (Schedule change)",
        "reason": row.reason,
        "status": row.status,
        "reviewedBy": row.reviewed_by,
        "reviewComment": row.review_comment,
        "appliedOn": row.applied_on,
        "createdAt": row.created_at,
    }


@router.get("/swaps")
def list_shift_swaps(
    mine: bool = Query(default=False),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    _ensure_swap_table(db)
    accessible_ids = set(get_leave_accessible_employee_ids(db, user) or [])
    stmt = select(ShiftSwapRequest).where(ShiftSwapRequest.employee_id.in_(accessible_ids))
    if mine or user.role.upper() not in (HR_ROLES | LEADERSHIP_ROLES):
        stmt = stmt.where(ShiftSwapRequest.employee_id == user.employee_id)
    rows = db.scalars(stmt.order_by(ShiftSwapRequest.created_at.desc())).all()
    data = [_serialize_swap(r) for r in rows]
    return {"count": len(data), "data": data}


@router.post("/swaps", status_code=status.HTTP_201_CREATED)
def create_shift_swap(
    payload: ShiftSwapCreate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    from app.core.security import require_verified_tenant_context, resolve_employee_tenant_context
    tenant_id = require_verified_tenant_context(db, user)
    _ensure_swap_table(db)
    target_date = payload.targetDate.strip()
    if not is_valid_iso_date(target_date):
        raise AppError(status.HTTP_400_BAD_REQUEST, "Target date must be YYYY-MM-DD.")
    reason = payload.reason.strip()
    if len(reason) < 3:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Please provide a valid reason for the shift change.")

    requester = db.get(Employee, user.employee_id)
    swap_with_id = (payload.swapWithId or "").strip() or None
    swap_with_name = (payload.swapWithName or "").strip() or None
    if swap_with_id:
        if swap_with_id == user.employee_id:
            raise AppError(status.HTTP_400_BAD_REQUEST, "Cannot propose a shift swap with yourself.")
        colleague = db.get(Employee, swap_with_id)
        _, colleague_tenant = resolve_employee_tenant_context(db, colleague) if colleague else (None, None)
        if not colleague or not colleague_tenant or colleague_tenant.id != tenant_id:
            raise AppError(status.HTTP_403_FORBIDDEN, "Shift swap colleague must belong to your organization.")
        swap_with_name = f"{colleague.name} ({colleague.designation})"

    record = ShiftSwapRequest(
        id=f"SHSW_{secrets.token_hex(4)}",
        employee_id=user.employee_id,
        employee_name=requester.name if requester else (user.email or user.employee_id),
        requester_role=requester.designation if requester else user.role,
        target_date=target_date,
        current_shift=(payload.currentShift or "").strip() or "General Shift",
        requested_shift=payload.requestedShift.strip(),
        swap_with_id=swap_with_id,
        swap_with_name=swap_with_name,
        reason=reason,
        status="Pending",
        applied_on=today_ist(),
    )
    db.add(record)
    db.commit()
    return {"success": True, "id": record.id, "data": _serialize_swap(record)}


@router.post("/swaps/{swap_id}/withdraw")
def withdraw_shift_swap(
    swap_id: str,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    _ensure_swap_table(db)
    record = db.get(ShiftSwapRequest, swap_id)
    if not record:
        raise AppError(status.HTTP_404_NOT_FOUND, "Shift swap request not found.")
    if record.employee_id != user.employee_id and user.role.upper() not in HR_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "You can only withdraw your own shift swap request.")
    if record.status != "Pending":
        raise AppError(status.HTTP_400_BAD_REQUEST, "Only pending shift swap requests can be withdrawn.")
    record.status = "Withdrawn"
    db.commit()
    return {"success": True, "data": _serialize_swap(record)}


@router.post("/swaps/{swap_id}/restore")
def restore_shift_swap(
    swap_id: str,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    _ensure_swap_table(db)
    record = db.get(ShiftSwapRequest, swap_id)
    if not record:
        raise AppError(status.HTTP_404_NOT_FOUND, "Shift swap request not found.")
    if record.employee_id != user.employee_id and user.role.upper() not in HR_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "You can only restore your own shift swap request.")
    if record.status != "Withdrawn":
        raise AppError(status.HTTP_400_BAD_REQUEST, "Only withdrawn requests can be restored.")
    record.status = "Pending"
    db.commit()
    return {"success": True, "data": _serialize_swap(record)}


@router.post("/swaps/{swap_id}/review")
def review_shift_swap(
    swap_id: str,
    payload: ShiftSwapReview,
    user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    _ensure_swap_table(db)
    record = db.get(ShiftSwapRequest, swap_id)
    if not record:
        raise AppError(status.HTTP_404_NOT_FOUND, "Shift swap request not found.")
    accessible_ids = set(get_leave_accessible_employee_ids(db, user) or [])
    if record.employee_id not in accessible_ids:
        raise AppError(status.HTTP_404_NOT_FOUND, "Shift swap request not found.")
    if record.employee_id == user.employee_id:
        raise AppError(status.HTTP_403_FORBIDDEN, "You cannot approve or reject your own shift swap request.")
    if record.status != "Pending":
        raise AppError(status.HTTP_409_CONFLICT, f"Shift swap request is already {record.status}.")
    next_status = payload.status.strip().capitalize()
    if next_status not in {"Approved", "Rejected"}:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Status must be Approved or Rejected.")
    record.status = next_status
    record.reviewed_by = user.employee_id
    record.review_comment = (payload.comment or "").strip() or None
    db.commit()
    return {"success": True, "data": _serialize_swap(record)}
