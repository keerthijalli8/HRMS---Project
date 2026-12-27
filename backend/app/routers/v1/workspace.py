"""Workspace Projects, Meetings, and Weekly Timesheets endpoints."""

from __future__ import annotations

import json
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    HR_ROLES,
    LEADERSHIP_ROLES,
    AppError,
    CurrentUser,
    _canonical_role,
    authenticate,
    get_task_team_employee_ids,
    require_leadership,
    resolve_platform_scope,
    require_verified_tenant_context,
)
from app.models.core import (
    Employee,
    NotificationItem,
    Organization,
    TimesheetEntry,
    WorkspaceMeeting,
    WorkspaceProject,
)

router = APIRouter(tags=["Workspace Projects, Meetings & Timesheets"])


class ProjectUpsert(BaseModel):
    code: str = "PRJ"
    name: str = Field(..., min_length=1)
    department: str = "Engineering"
    description: str = ""
    leadId: str | None = None
    leadName: str | None = None
    priority: str = "Medium"
    status: str = "On Track"
    health: str = "on-track"
    progress: int = 0
    startDate: str | None = None
    targetDate: str | None = None
    members: list[Any] = Field(default_factory=list)
    milestones: list[Any] = Field(default_factory=list)
    blockers: list[Any] = Field(default_factory=list)
    meta: dict[str, Any] = Field(default_factory=dict)


class MeetingUpsert(BaseModel):
    title: str = Field(..., min_length=1)
    type: str = "Team sync"
    date: str
    startTime: str = "10:00 AM"
    endTime: str = "11:00 AM"
    location: str = ""
    link: str = ""
    agenda: str = ""
    notes: str = ""
    status: str = "Upcoming"
    attendees: list[Any] = Field(default_factory=list)
    recurrence: str = "None"
    meta: dict[str, Any] = Field(default_factory=dict)


class TimesheetCreate(BaseModel):
    weekStart: str
    weekEnd: str
    totalHours: float = 0.0
    entries: list[Any] = Field(default_factory=list)
    reason: str = ""


class TimesheetReview(BaseModel):
    status: str = Field(..., min_length=3)
    comment: str | None = None


def _serialize_project(p: WorkspaceProject) -> dict[str, Any]:
    return {
        "id": p.id,
        "code": p.code,
        "name": p.name,
        "title": p.name,
        "department": p.department,
        "description": p.description,
        "leadId": p.lead_id,
        "leadName": p.lead_name,
        "priority": p.priority,
        "status": p.status,
        "health": p.health,
        "progress": p.progress,
        "startDate": p.start_date,
        "targetDate": p.target_date,
        "teamMembers": json.loads(p.members_json or "[]"),
        "milestones": json.loads(p.milestones_json or "[]"),
        "blockers": json.loads(p.blockers_json or "[]"),
        "meta": json.loads(p.meta_json or "{}"),
        "createdAt": p.created_at,
    }


def _resolve_active_project_lead(db: Session, user: CurrentUser, employee_id: str) -> Employee:
    target_id = employee_id.strip()
    role = (user.role or "").strip().upper()
    if not target_id:
        raise AppError(status.HTTP_400_BAD_REQUEST, "A lead engineer must be selected.")

    if role in {"MANAGER", "TEAM_LEAD"}:
        if target_id != user.employee_id and target_id not in set(get_task_team_employee_ids(db, user)):
            raise AppError(status.HTTP_403_FORBIDDEN, "You can select only an active employee in your team.")
    elif True:
        tenant_id = require_verified_tenant_context(db, user)
        in_tenant = db.scalars(
            select(Employee.id)
            .join(Employee.organization)
            .where(
                Employee.id == target_id,
                Organization.tenant_id == tenant_id,
                func.lower(func.trim(Organization.status)) == "active",
            )
        ).first()
        if in_tenant is None:
            raise AppError(status.HTTP_404_NOT_FOUND, "Lead engineer is not available in your organization.")

    employee = db.get(Employee, target_id)
    if (
        not employee
        or employee.is_active != 1
        or (employee.employment_status or "").strip().upper() != "ACTIVE"
    ):
        raise AppError(status.HTTP_404_NOT_FOUND, "Active lead engineer not found.")
    return employee


def _serialize_meeting(m: WorkspaceMeeting) -> dict[str, Any]:
    meta = json.loads(m.meta_json or "{}")
    return {
        "id": m.id,
        "title": m.title,
        "type": m.meeting_type,
        "date": m.meeting_date,
        "startTime": m.start_time,
        "endTime": m.end_time,
        "location": m.location,
        "link": m.link,
        "agenda": m.agenda,
        "notes": m.notes,
        "status": m.status,
        "organizerId": m.organizer_id,
        "organizerName": m.organizer_name,
        "attendees": json.loads(m.attendees_json or "[]"),
        "recurrence": meta.get("recurrence", "None"),
        "timeZone": meta.get("timeZone", "Asia/Kolkata"),
        "meta": meta,
        "createdAt": m.created_at,
    }


def _meeting_scope_employee_ids(db: Session, user: CurrentUser) -> set[str] | None:
    role = _canonical_role(user.role)
    if role in {"MANAGER", "TEAM_LEAD"}:
        team_ids = set(get_task_team_employee_ids(db, user))
        active_ids = db.scalars(
            select(Employee.id).where(
                Employee.id.in_(team_ids),
                Employee.is_active == 1,
                func.upper(func.trim(Employee.employment_status)) == "ACTIVE",
            )
        ).all() if team_ids else []
        return set(active_ids) | {user.employee_id}
    if role not in LEADERSHIP_ROLES:
        return {user.employee_id}

    tenant_id = require_verified_tenant_context(db, user)
    employee_ids = db.scalars(
        select(Employee.id)
        .join(Employee.organization)
        .where(
            Organization.tenant_id == tenant_id,
            func.lower(func.trim(Organization.status)) == "active",
            Employee.is_active == 1,
            func.upper(func.trim(Employee.employment_status)) == "ACTIVE",
        )
    ).all()
    return set(employee_ids) | {user.employee_id}


def _active_meeting_attendees(db: Session, user: CurrentUser) -> list[Employee]:
    scope_ids = _meeting_scope_employee_ids(db, user)
    stmt = select(Employee).where(
        Employee.is_active == 1,
        func.upper(func.trim(Employee.employment_status)) == "ACTIVE",
    )
    if scope_ids is not None:
        scope_ids.discard(user.employee_id)
        if not scope_ids:
            return []
        stmt = stmt.where(Employee.id.in_(scope_ids))
    return list(db.scalars(stmt.order_by(Employee.name.asc())).all())


def _parse_meeting_time(value: str) -> int:
    raw = value.strip()
    for pattern in ("%H:%M", "%H:%M:%S", "%I:%M %p", "%I:%M%p"):
        try:
            parsed = datetime.strptime(raw.upper() if "%p" in pattern else raw, pattern)
            return parsed.hour * 60 + parsed.minute
        except ValueError:
            continue
    raise AppError(status.HTTP_422_UNPROCESSABLE_CONTENT, "Meeting times must use HH:MM or h:mm AM/PM format.")


def _validate_meeting_schedule(payload: MeetingUpsert) -> None:
    if not payload.title.strip():
        raise AppError(status.HTTP_422_UNPROCESSABLE_CONTENT, "Meeting title is required.")
    if not payload.type.strip():
        raise AppError(status.HTTP_422_UNPROCESSABLE_CONTENT, "Meeting type is required.")
    try:
        meeting_date = date.fromisoformat(payload.date)
    except (TypeError, ValueError):
        raise AppError(status.HTTP_422_UNPROCESSABLE_CONTENT, "Meeting date must be a valid ISO date.")
    ist = timezone(timedelta(hours=5, minutes=30))
    if meeting_date < datetime.now(ist).date():
        raise AppError(status.HTTP_422_UNPROCESSABLE_CONTENT, "Meeting date cannot be in the past (IST).")
    if _parse_meeting_time(payload.endTime) <= _parse_meeting_time(payload.startTime):
        raise AppError(status.HTTP_422_UNPROCESSABLE_CONTENT, "Meeting end time must be later than its start time.")
    if not payload.location.strip() and not payload.link.strip():
        raise AppError(status.HTTP_422_UNPROCESSABLE_CONTENT, "Provide a meeting location or video link.")


def _serialize_timesheet(t: TimesheetEntry) -> dict[str, Any]:
    return {
        "id": t.id,
        "employeeId": t.employee_id,
        "employeeName": t.employee_name or t.employee_id,
        "department": t.department or "Engineering",
        "weekStart": t.week_start,
        "weekEnd": t.week_end,
        "totalHours": t.total_hours,
        "entries": json.loads(t.entries_json or "[]"),
        "reason": t.reason,
        "status": t.status,
        "reviewedBy": t.reviewed_by,
        "reviewComment": t.review_comment,
        "createdAt": t.created_at,
    }


# ---------- Projects ----------


@router.get("/projects")
def list_projects(
    tenantId: str | None = Query(default=None),
    organizationId: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(WorkspaceProject).order_by(WorkspaceProject.created_at.desc())).all()
    role = (user.role or "").strip().upper()
    if role == "SUPER_ADMIN":
        # Platform users must still select a tenant/org before a cross-tenant
        # workspace read. The project table stores employee references, so
        # scope through active employees in the selected verified tenant.
        tenant_id, organization_id = resolve_platform_scope(
            db,
            user,
            tenant_id=tenantId,
            organization_id=organizationId,
        )
        scoped_ids = set(db.scalars(
            select(Employee.id)
            .join(Employee.organization)
            .where(
                Organization.tenant_id == tenant_id,
                Organization.id == organization_id,
                func.lower(func.trim(Organization.status)) == "active",
            )
        ).all())
        rows = [p for p in rows if p.lead_id in scoped_ids or any(
            str(member.get("id", "")) in scoped_ids
            for member in json.loads(p.members_json or "[]") if isinstance(member, dict)
        )]
    elif role not in LEADERSHIP_ROLES:
        rows = [p for p in rows if p.lead_id == user.employee_id or any(
            str(member.get("id", "")) == user.employee_id
            for member in json.loads(p.members_json or "[]") if isinstance(member, dict)
        )]
    elif role in {"MANAGER", "TEAM_LEAD"}:
        scoped_ids = set(get_task_team_employee_ids(db, user)) | {user.employee_id}
        rows = [p for p in rows if p.lead_id in scoped_ids or any(
            str(member.get("id", "")) in scoped_ids
            for member in json.loads(p.members_json or "[]") if isinstance(member, dict)
        )]
    else:
        # Organization-level leadership remains tenant-bound. Do not return
        # the global project table to ADMIN/HR users.
        tenant_id = require_verified_tenant_context(db, user)
        scoped_ids = set(db.scalars(
            select(Employee.id)
            .join(Employee.organization)
            .where(
                Organization.tenant_id == tenant_id,
                func.lower(func.trim(Organization.status)) == "active",
            )
        ).all())
        rows = [p for p in rows if p.lead_id in scoped_ids or any(
            str(member.get("id", "")) in scoped_ids
            for member in json.loads(p.members_json or "[]") if isinstance(member, dict)
        )]
    return {"count": len(rows), "data": [_serialize_project(p) for p in rows]}


@router.post("/projects", status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectUpsert,
    user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    lead = _resolve_active_project_lead(db, user, payload.leadId or user.employee_id)
    proj = WorkspaceProject(
        id=f"PRJ_{secrets.token_hex(4)}",
        tenant_id=tenant_id,
        code=(payload.code or "PRJ").strip().upper(),
        name=payload.name.strip(),
        department=payload.department.strip(),
        description=payload.description.strip(),
        lead_id=lead.id,
        lead_name=lead.name,
        priority=payload.priority.strip(),
        status=payload.status.strip(),
        health=payload.health.strip(),
        progress=max(0, min(100, int(payload.progress or 0))),
        start_date=payload.startDate,
        target_date=payload.targetDate,
        members_json=json.dumps(payload.members),
        milestones_json=json.dumps(payload.milestones),
        blockers_json=json.dumps(payload.blockers),
        meta_json=json.dumps(payload.meta or {}),
    )
    db.add(proj)
    db.commit()
    return {"success": True, "id": proj.id, "data": _serialize_project(proj)}


def _require_project_tenant_access(db: Session, user: CurrentUser, proj: WorkspaceProject) -> None:
    if _canonical_role(user.role) == "SUPER_ADMIN" or not user.tenant_id or not proj.lead_id:
        return
    tenant_id = require_verified_tenant_context(db, user)
    lead_emp = db.get(Employee, proj.lead_id)
    if lead_emp and lead_emp.organization_id:
        org = db.get(Organization, lead_emp.organization_id)
        if not org or org.tenant_id != tenant_id:
            raise AppError(status.HTTP_404_NOT_FOUND, "Project not found.")


def _tenant_scope_employee_ids(db: Session, user: CurrentUser) -> set[str] | None:
    if _canonical_role(user.role) == "SUPER_ADMIN" or not user.tenant_id:
        return None
    tenant_id = require_verified_tenant_context(db, user)
    employee_ids = db.scalars(
        select(Employee.id)
        .join(Employee.organization)
        .where(
            Organization.tenant_id == tenant_id,
            func.lower(func.trim(Organization.status)) == "active",
        )
    ).all()
    return set(employee_ids) | {user.employee_id}


@router.patch("/projects/{project_id}")
def update_project(
    project_id: str,
    payload: ProjectUpsert,
    user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    proj = db.get(WorkspaceProject, project_id)
    if not proj or proj.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Project not found.")
    _require_project_tenant_access(db, user, proj)
    proj.code = (payload.code or proj.code).strip().upper()
    proj.name = payload.name.strip()
    proj.department = payload.department.strip()
    proj.description = payload.description.strip()
    proj.priority = payload.priority.strip()
    proj.status = payload.status.strip()
    proj.health = payload.health.strip()
    proj.progress = max(0, min(100, int(payload.progress or 0)))
    proj.start_date = payload.startDate or proj.start_date
    proj.target_date = payload.targetDate or proj.target_date
    proj.members_json = json.dumps(payload.members)
    proj.milestones_json = json.dumps(payload.milestones)
    proj.blockers_json = json.dumps(payload.blockers)
    proj.meta_json = json.dumps(payload.meta or {})
    db.commit()
    return {"success": True, "data": _serialize_project(proj)}


@router.delete("/projects/{project_id}")
def delete_project(
    project_id: str,
    user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    proj = db.get(WorkspaceProject, project_id)
    if not proj or proj.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Project not found.")
    _require_project_tenant_access(db, user, proj)
    db.delete(proj)
    db.commit()
    return {"success": True, "id": project_id}


# ---------- Meetings ----------


@router.get("/meetings")
def list_meetings(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(select(WorkspaceMeeting).order_by(WorkspaceMeeting.meeting_date.asc())).all()
    scope_ids = _meeting_scope_employee_ids(db, user)
    if scope_ids is not None:
        rows = [
            meeting
            for meeting in rows
            if meeting.organizer_id in scope_ids
            or any(
                str(attendee.get("id", "")) in scope_ids
                for attendee in json.loads(meeting.attendees_json or "[]")
                if isinstance(attendee, dict)
            )
        ]
    items = [_serialize_meeting(meeting) for meeting in rows]
    return {"count": len(items), "data": items}


@router.post("/meetings", status_code=status.HTTP_201_CREATED)
def create_meeting(
    payload: MeetingUpsert,
    user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    _validate_meeting_schedule(payload)
    emp = db.get(Employee, user.employee_id)
    attendees = _active_meeting_attendees(db, user)
    if not attendees:
        raise AppError(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "There are no active employees in your authorized scope to invite.",
        )
    attendee_data = [
        {
            "id": attendee.id,
            "name": attendee.name,
            "rsvp": "Pending",
        }
        for attendee in attendees
    ]
    meeting_meta = dict(payload.meta)
    meeting_meta.update(
        {
            "recurrence": payload.recurrence.strip() or "None",
            "timeZone": "Asia/Kolkata",
        }
    )
    tenant_id = require_verified_tenant_context(db, user)
    mtg = WorkspaceMeeting(
        id=f"MTG_{secrets.token_hex(4)}",
        tenant_id=tenant_id,
        title=payload.title.strip(),
        meeting_type=payload.type.strip(),
        meeting_date=payload.date.strip(),
        start_time=payload.startTime.strip(),
        end_time=payload.endTime.strip(),
        location=payload.location.strip(),
        link=payload.link.strip(),
        agenda=payload.agenda.strip(),
        notes=payload.notes.strip(),
        status=payload.status.strip() or "Upcoming",
        organizer_id=user.employee_id,
        organizer_name=emp.name if emp else user.email,
        attendees_json=json.dumps(attendee_data),
        meta_json=json.dumps(meeting_meta),
    )
    db.add(mtg)
    for attendee in attendees:
        db.add(
            NotificationItem(
                id=f"NOTIF_{secrets.token_hex(4)}",
                employee_id=attendee.id,
                category="meeting",
                icon="calendar",
                title="New engineering meeting scheduled",
                message=(
                    f'{emp.name if emp else user.email} scheduled "{mtg.title}" '
                    f"for {mtg.meeting_date} at {mtg.start_time} IST."
                ),
                is_read=0,
                meta_json=json.dumps(
                    {
                        "meetingId": mtg.id,
                        "timeZone": "Asia/Kolkata",
                    }
                ),
            )
        )
    db.commit()
    return {"success": True, "id": mtg.id, "data": _serialize_meeting(mtg)}


@router.patch("/meetings/{meeting_id}")
def update_meeting(
    meeting_id: str,
    payload: MeetingUpsert,
    user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    mtg = db.get(WorkspaceMeeting, meeting_id)
    if not mtg:
        raise AppError(status.HTTP_404_NOT_FOUND, "Meeting not found.")
    scope_ids = _meeting_scope_employee_ids(db, user)
    attendee_ids = {
        str(attendee.get("id", ""))
        for attendee in json.loads(mtg.attendees_json or "[]")
        if isinstance(attendee, dict)
    }
    if scope_ids is not None and mtg.organizer_id != user.employee_id and not attendee_ids.intersection(scope_ids):
        raise AppError(status.HTTP_404_NOT_FOUND, "Meeting not found in your authorized scope.")
    mtg.title = payload.title.strip()
    mtg.meeting_type = payload.type.strip()
    mtg.meeting_date = payload.date.strip()
    mtg.start_time = payload.startTime.strip()
    mtg.end_time = payload.endTime.strip()
    mtg.location = payload.location.strip()
    mtg.link = payload.link.strip()
    mtg.agenda = payload.agenda.strip()
    mtg.notes = payload.notes.strip()
    mtg.status = payload.status.strip()
    mtg.attendees_json = json.dumps(payload.attendees)
    meeting_meta = json.loads(mtg.meta_json or "{}")
    meeting_meta.update(payload.meta)
    meeting_meta["recurrence"] = payload.recurrence.strip() or meeting_meta.get("recurrence", "None")
    meeting_meta.setdefault("timeZone", "Asia/Kolkata")
    mtg.meta_json = json.dumps(meeting_meta)
    db.commit()
    return {"success": True, "data": _serialize_meeting(mtg)}


# ---------- Timesheets ----------


def _timesheet_team_ids(db: Session, user: CurrentUser, tenant_id: str) -> set[str]:
    team_ids = set(get_task_team_employee_ids(db, user))
    if (user.role or "").strip().upper() == "TEAM_LEAD":
        actor = db.get(Employee, user.employee_id)
        if actor and actor.department and actor.department.strip():
            dept_ids = db.scalars(
                select(Employee.id)
                .join(Employee.organization)
                .where(
                    Organization.tenant_id == tenant_id,
                    func.lower(func.trim(Employee.department)) == actor.department.strip().lower(),
                    Employee.is_active == 1,
                )
            ).all()
            team_ids.update(dept_ids)
    return team_ids


@router.get("/timesheets")
def list_timesheets(
    employeeId: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    stmt = select(TimesheetEntry).where(TimesheetEntry.tenant_id == tenant_id)
    role = _canonical_role(user.role)
    if role in HR_ROLES or role == "SUPER_ADMIN":
        if employeeId:
            stmt = stmt.where(TimesheetEntry.employee_id == employeeId.strip())
    elif role in {"MANAGER", "TEAM_LEAD"}:
        team_ids = _timesheet_team_ids(db, user, tenant_id) | {user.employee_id}
        stmt = stmt.where(TimesheetEntry.employee_id.in_(team_ids))
        if employeeId:
            if employeeId.strip() not in team_ids:
                raise AppError(status.HTTP_403_FORBIDDEN, "Employee is outside your authorized team.")
            stmt = stmt.where(TimesheetEntry.employee_id == employeeId.strip())
    else:
        stmt = stmt.where(TimesheetEntry.employee_id == user.employee_id)
    rows = db.scalars(stmt.order_by(TimesheetEntry.created_at.desc())).all()
    return {"count": len(rows), "data": [_serialize_timesheet(t) for t in rows]}


@router.post("/timesheets", status_code=status.HTTP_201_CREATED)
def submit_timesheet(
    payload: TimesheetCreate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    emp = db.get(Employee, user.employee_id)
    ts = TimesheetEntry(
        id=f"TS_{secrets.token_hex(4)}",
        employee_id=user.employee_id,
        tenant_id=tenant_id,
        employee_name=emp.name if emp else user.email,
        department=emp.department if emp else "Engineering",
        week_start=payload.weekStart.strip(),
        week_end=payload.weekEnd.strip(),
        total_hours=float(payload.totalHours or 0),
        entries_json=json.dumps(payload.entries),
        reason=payload.reason.strip(),
        status="Pending",
    )
    db.add(ts)
    db.commit()
    return {"success": True, "id": ts.id, "data": _serialize_timesheet(ts)}


@router.patch("/timesheets/{timesheet_id}/review")
def review_timesheet(
    timesheet_id: str,
    payload: TimesheetReview,
    user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    ts = db.get(TimesheetEntry, timesheet_id)
    if not ts or ts.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Timesheet record not found.")
    if ts.employee_id == user.employee_id:
        raise AppError(status.HTTP_403_FORBIDDEN, "You cannot approve or reject your own timesheet.")
    role = _canonical_role(user.role)
    if role in {"MANAGER", "TEAM_LEAD"}:
        team_ids = _timesheet_team_ids(db, user, tenant_id)
        if ts.employee_id not in team_ids:
            raise AppError(status.HTTP_403_FORBIDDEN, "Timesheet is outside your authorized team scope.")
    if ts.status != "Pending":
        raise AppError(status.HTTP_409_CONFLICT, f"Timesheet is already {ts.status}.")
    next_status = payload.status.strip().title()
    if next_status not in {"Approved", "Rejected"}:
        raise AppError(status.HTTP_400_BAD_REQUEST, "status must be Approved or Rejected.")
    ts.status = next_status
    ts.reviewed_by = user.employee_id
    ts.review_comment = payload.comment
    db.commit()
    return {"success": True, "data": _serialize_timesheet(ts)}
