"""Workspace Projects, Meetings, and Weekly Timesheets endpoints."""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    LEADERSHIP_ROLES,
    AppError,
    CurrentUser,
    authenticate,
    require_leadership,
)
from app.models.core import Employee, TimesheetEntry, WorkspaceMeeting, WorkspaceProject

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


def _serialize_meeting(m: WorkspaceMeeting) -> dict[str, Any]:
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
        "meta": json.loads(m.meta_json or "{}"),
        "createdAt": m.created_at,
    }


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
def list_projects(_user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(select(WorkspaceProject).order_by(WorkspaceProject.created_at.desc())).all()
    return {"count": len(rows), "data": [_serialize_project(p) for p in rows]}


@router.post("/projects", status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectUpsert,
    user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    emp = db.get(Employee, user.employee_id)
    proj = WorkspaceProject(
        id=f"PRJ_{secrets.token_hex(4)}",
        code=(payload.code or "PRJ").strip().upper(),
        name=payload.name.strip(),
        department=payload.department.strip(),
        description=payload.description.strip(),
        lead_id=payload.leadId or user.employee_id,
        lead_name=payload.leadName or (emp.name if emp else user.email),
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


@router.patch("/projects/{project_id}")
def update_project(
    project_id: str,
    payload: ProjectUpsert,
    _user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    proj = db.get(WorkspaceProject, project_id)
    if not proj:
        raise AppError(status.HTTP_404_NOT_FOUND, "Project not found.")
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
    _user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    proj = db.get(WorkspaceProject, project_id)
    if not proj:
        raise AppError(status.HTTP_404_NOT_FOUND, "Project not found.")
    db.delete(proj)
    db.commit()
    return {"success": True, "id": project_id}


# ---------- Meetings ----------


@router.get("/meetings")
def list_meetings(_user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(select(WorkspaceMeeting).order_by(WorkspaceMeeting.meeting_date.asc())).all()
    return {"count": len(rows), "data": [_serialize_meeting(m) for m in rows]}


@router.post("/meetings", status_code=status.HTTP_201_CREATED)
def create_meeting(
    payload: MeetingUpsert,
    user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    emp = db.get(Employee, user.employee_id)
    mtg = WorkspaceMeeting(
        id=f"MTG_{secrets.token_hex(4)}",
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
        attendees_json=json.dumps(payload.attendees),
        meta_json=json.dumps(payload.meta or {}),
    )
    db.add(mtg)
    db.commit()
    return {"success": True, "id": mtg.id, "data": _serialize_meeting(mtg)}


@router.patch("/meetings/{meeting_id}")
def update_meeting(
    meeting_id: str,
    payload: MeetingUpsert,
    _user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    mtg = db.get(WorkspaceMeeting, meeting_id)
    if not mtg:
        raise AppError(status.HTTP_404_NOT_FOUND, "Meeting not found.")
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
    mtg.meta_json = json.dumps(payload.meta or {})
    db.commit()
    return {"success": True, "data": _serialize_meeting(mtg)}


# ---------- Timesheets ----------


@router.get("/timesheets")
def list_timesheets(
    employeeId: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    stmt = select(TimesheetEntry)
    if user.role.upper() in LEADERSHIP_ROLES:
        if employeeId:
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
    emp = db.get(Employee, user.employee_id)
    ts = TimesheetEntry(
        id=f"TS_{secrets.token_hex(4)}",
        employee_id=user.employee_id,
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
    ts = db.get(TimesheetEntry, timesheet_id)
    if not ts:
        raise AppError(status.HTTP_404_NOT_FOUND, "Timesheet record not found.")
    next_status = payload.status.strip().title()
    if next_status not in {"Approved", "Rejected"}:
        raise AppError(status.HTTP_400_BAD_REQUEST, "status must be Approved or Rejected.")
    ts.status = next_status
    ts.reviewed_by = user.employee_id
    ts.review_comment = payload.comment
    db.commit()
    return {"success": True, "data": _serialize_timesheet(ts)}
