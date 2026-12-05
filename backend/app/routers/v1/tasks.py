"""Task assignment, tracking, checklists, time logs, and review endpoints."""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, HR_ROLES, LEADERSHIP_ROLES, authenticate, require_leadership
from app.models.core import TaskItem

router = APIRouter(prefix="/tasks", tags=["Tasks"])


class TaskCreate(BaseModel):
    title: str = Field(..., min_length=1)
    description: str | None = ""
    assigneeId: str | None = None
    assigneeName: str | None = None
    priority: str = "Medium"
    status: str = "To do"
    dueDate: str | None = None
    checklist: list[dict[str, Any]] | None = None
    meta: dict[str, Any] | None = None


class TaskUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    assigneeId: str | None = None
    assigneeName: str | None = None
    priority: str | None = None
    status: str | None = None
    progress: int | None = None
    dueDate: str | None = None
    waitingForManager: bool | None = None
    checklist: list[dict[str, Any]] | None = None
    comments: list[dict[str, Any]] | None = None
    timeLogs: list[dict[str, Any]] | None = None
    meta: dict[str, Any] | None = None


def _serialize_task(t: TaskItem) -> dict[str, Any]:
    return {
        "id": t.id,
        "title": t.title,
        "description": t.description or "",
        "assigneeId": t.assignee_id,
        "assigneeName": t.assignee_name or t.assignee_id,
        "assignedBy": t.assigned_by,
        "assignedByName": t.assigned_by_name,
        "priority": t.priority,
        "status": t.status,
        "progress": t.progress,
        "dueDate": t.due_date,
        "waitingForManager": bool(t.waiting_for_manager),
        "checklist": json.loads(t.checklist_json or "[]"),
        "comments": json.loads(t.comments_json or "[]"),
        "timeLogs": json.loads(t.time_logs_json or "[]"),
        "meta": json.loads(t.meta_json or "{}"),
        "createdAt": t.created_at,
    }


@router.get("")
def list_tasks(
    assigneeId: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    stmt = select(TaskItem)
    if user.role.upper() in HR_ROLES or user.role.upper() == "TEAM_LEAD":
        if assigneeId:
            stmt = stmt.where(TaskItem.assignee_id == assigneeId.strip())
    else:
        stmt = stmt.where(
            or_(
                TaskItem.assignee_id == user.employee_id,
                TaskItem.assigned_by == user.employee_id,
            )
        )
    rows = db.scalars(stmt.order_by(TaskItem.created_at.desc())).all()
    items = [_serialize_task(r) for r in rows]
    return {"count": len(items), "data": items}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_task(
    payload: TaskCreate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    task = TaskItem(
        id=f"TSK_{secrets.token_hex(4)}",
        title=payload.title.strip(),
        description=payload.description or "",
        assignee_id=(payload.assigneeId or user.employee_id).strip(),
        assignee_name=payload.assigneeName,
        assigned_by=user.employee_id,
        assigned_by_name=user.email,
        priority=payload.priority.strip(),
        status=payload.status.strip(),
        progress=0,
        due_date=payload.dueDate,
        checklist_json=json.dumps(payload.checklist or []),
        comments_json="[]",
        time_logs_json="[]",
        meta_json=json.dumps(payload.meta or {}),
    )
    db.add(task)
    db.commit()
    return {"success": True, "id": task.id, "data": _serialize_task(task)}


@router.patch("/{task_id}")
def update_task(
    task_id: str,
    payload: TaskUpdate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    task = db.get(TaskItem, task_id)
    if not task:
        raise AppError(status.HTTP_404_NOT_FOUND, "Task not found.")
    if (
        user.role.upper() not in HR_ROLES
        and user.role.upper() != "TEAM_LEAD"
        and task.assignee_id != user.employee_id
        and task.assigned_by != user.employee_id
    ):
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to modify this task.")

    if payload.title is not None:
        task.title = payload.title.strip()
    if payload.description is not None:
        task.description = payload.description
    if payload.assigneeId is not None:
        task.assignee_id = payload.assigneeId.strip()
    if payload.assigneeName is not None:
        task.assignee_name = payload.assigneeName
    if payload.priority is not None:
        task.priority = payload.priority.strip()
    if payload.status is not None:
        task.status = payload.status.strip()
    if payload.progress is not None:
        task.progress = max(0, min(100, int(payload.progress)))
    if payload.dueDate is not None:
        task.due_date = payload.dueDate
    if payload.waitingForManager is not None:
        task.waiting_for_manager = 1 if payload.waitingForManager else 0
    if payload.checklist is not None:
        task.checklist_json = json.dumps(payload.checklist)
    if payload.comments is not None:
        task.comments_json = json.dumps(payload.comments)
    if payload.timeLogs is not None:
        task.time_logs_json = json.dumps(payload.timeLogs)
    if payload.meta is not None:
        merged = json.loads(task.meta_json or "{}")
        merged.update(payload.meta)
        task.meta_json = json.dumps(merged)

    db.commit()
    return {"success": True, "data": _serialize_task(task)}


@router.delete("/{task_id}")
def delete_task(
    task_id: str,
    _user: CurrentUser = Depends(require_leadership),
    db: Session = Depends(get_db),
):
    task = db.get(TaskItem, task_id)
    if not task:
        raise AppError(status.HTTP_404_NOT_FOUND, "Task not found.")
    db.delete(task)
    db.commit()
    return {"success": True, "id": task_id}
