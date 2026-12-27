"""FastAPI router for Admin Suspension/Termination management, HR history view, and Employee check-in gating."""

from __future__ import annotations

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import CurrentUser
from app.deps import get_current_user, rate_limit_checkin, require_role
from app.schemas.restrictions import (
    AttendanceEligibilityOut,
    CheckInRequest,
    PaginatedRestrictionsResponse,
    RestrictionUpdateRequest,
    RevokeRestrictionRequest,
    SuspendCreateRequest,
    TerminateEmployeeRequest,
)
from app.services import restrictions_service

router = APIRouter(prefix="/api", tags=["Employee Restrictions & Attendance Gate"])


def _client_meta(request: Request) -> tuple[str, str]:
    ip = request.client.host if request.client else "unknown"
    ua = request.headers.get("user-agent", "Unknown")
    return ip, ua


@router.post(
    "/admin/employees/{employee_id}/suspend",
    status_code=status.HTTP_201_CREATED,
)
def suspend_employee_endpoint(
    employee_id: str,
    payload: SuspendCreateRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    actor: CurrentUser = Depends(require_role("ADMIN")),
    db: Session = Depends(get_db),
):
    ip, ua = _client_meta(request)
    data = restrictions_service.suspend_employee(
        db,
        target_employee_id=employee_id,
        actor=actor,
        payload=payload,
        ip_address=ip,
        user_agent=ua,
        background_tasks=background_tasks,
    )
    return {"success": True, "message": "Employee suspended successfully.", "data": data}


@router.patch("/admin/restrictions/{restriction_id}")
def update_restriction_endpoint(
    restriction_id: int,
    payload: RestrictionUpdateRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    actor: CurrentUser = Depends(require_role("ADMIN")),
    db: Session = Depends(get_db),
):
    ip, ua = _client_meta(request)
    data = restrictions_service.update_restriction(
        db,
        restriction_id=restriction_id,
        actor=actor,
        payload=payload,
        ip_address=ip,
        user_agent=ua,
        background_tasks=background_tasks,
    )
    return {"success": True, "message": "Restriction updated successfully.", "data": data}


@router.post("/admin/restrictions/{restriction_id}/revoke")
def revoke_restriction_endpoint(
    restriction_id: int,
    payload: RevokeRestrictionRequest | None = None,
    request: Request = None,
    background_tasks: BackgroundTasks = None,
    actor: CurrentUser = Depends(require_role("ADMIN")),
    db: Session = Depends(get_db),
):
    ip, ua = _client_meta(request) if request else ("unknown", "Unknown")
    body = payload or RevokeRestrictionRequest()
    data = restrictions_service.revoke_restriction(
        db,
        restriction_id=restriction_id,
        actor=actor,
        payload=body,
        ip_address=ip,
        user_agent=ua,
        background_tasks=background_tasks,
    )
    return {"success": True, "message": "Suspension revoked successfully.", "data": data}


@router.post("/admin/employees/{employee_id}/terminate")
def terminate_employee_endpoint(
    employee_id: str,
    payload: TerminateEmployeeRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    actor: CurrentUser = Depends(require_role("ADMIN")),
    db: Session = Depends(get_db),
):
    ip, ua = _client_meta(request)
    result = restrictions_service.terminate_employee(
        db,
        target_employee_id=employee_id,
        actor=actor,
        payload=payload,
        ip_address=ip,
        user_agent=ua,
        background_tasks=background_tasks,
    )
    return {"success": True, "message": "Employee termination recorded.", **result}


@router.get(
    "/admin/employees/{employee_id}/restrictions",
    response_model=PaginatedRestrictionsResponse,
)
def get_employee_restrictions_endpoint(
    employee_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _viewer: CurrentUser = Depends(require_role("ADMIN", "HR")),
    db: Session = Depends(get_db),
):
    return restrictions_service.list_employee_restrictions(
        db,
        employee_id=employee_id,
        actor=_viewer,
        page=page,
        page_size=page_size,
    )


@router.get("/me/attendance-status", response_model=AttendanceEligibilityOut)
def get_my_attendance_status(
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return restrictions_service.get_checkin_eligibility(db, user.employee_id)


@router.post("/attendance/check-in", status_code=status.HTTP_201_CREATED)
def check_in_endpoint(
    payload: CheckInRequest | None = None,
    user: CurrentUser = Depends(rate_limit_checkin),
    db: Session = Depends(get_db),
):
    body = payload or CheckInRequest()
    return restrictions_service.perform_checkin(
        db,
        user=user,
        work_mode=body.workMode,
        location=body.location,
        notes=body.notes,
    )
