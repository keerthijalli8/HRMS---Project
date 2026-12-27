"""Task assignment, tracking, checklists, time logs, and review endpoints."""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    AppError,
    CurrentUser,
    HR_ROLES,
    _canonical_role,
    authenticate,
    get_task_team_employee_ids,
    require_verified_tenant_context,
)
from app.models.core import Employee, NotificationItem, Organization, TaskItem

router = APIRouter(prefix="/tasks", tags=["Tasks"])


class TaskCreate(BaseModel):
    title: str = Field(..., min_length=1)
    description: str | None = ""
    assigneeId: str = Field(..., min_length=1)
    priority: str = "Medium"
    status: str = "To do"
    dueDate: str | None = None
    checklist: list[dict[str, Any]] | None = None
    meta: dict[str, Any] | None = None


class TaskUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    assigneeId: str | None = None
    priority: str | None = None
    status: str | None = None
    progress: int | None = Field(default=None, ge=0, le=100)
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


def _is_tenant_employee(db: Session, user: CurrentUser, employee_id: str) -> bool:
    tenant_id = require_verified_tenant_context(db, user)
    return (
        db.scalars(
            select(Employee.id)
            .join(Employee.organization)
            .where(
                Employee.id == employee_id,
                Organization.tenant_id == tenant_id,
                func.lower(func.trim(Organization.status)) == "active",
            )
        ).first()
        is not None
    )


def _resolve_active_assignee(db: Session, user: CurrentUser, employee_id: str) -> Employee:
    role = _canonical_role(user.role)
    target_id = employee_id.strip()
    if not target_id:
        raise AppError(status.HTTP_400_BAD_REQUEST, "An employee must be selected.")
    if role not in HR_ROLES and role != "TEAM_LEAD":
        raise AppError(status.HTTP_403_FORBIDDEN, "Only managers and HR can assign tasks.")

    if role in {"MANAGER", "TEAM_LEAD"}:
        allowed_ids = set(get_task_team_employee_ids(db, user))
        if target_id not in allowed_ids or target_id == user.employee_id:
            raise AppError(status.HTTP_403_FORBIDDEN, "You can assign tasks only to active members of your team.")
    elif not _is_tenant_employee(db, user, target_id):
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee is not available in your organization.")

    employee = db.get(Employee, target_id)
    if (
        not employee
        or employee.is_active != 1
        or (employee.employment_status or "").strip().upper() != "ACTIVE"
    ):
        raise AppError(status.HTTP_404_NOT_FOUND, "Active employee not found.")
    return employee


def _require_task_manager_access(db: Session, task: TaskItem, user: CurrentUser) -> None:
    if task.assignee_id == user.employee_id:
        return
    role = _canonical_role(user.role)
    if role == "MANAGER" or role == "TEAM_LEAD":
        if task.assignee_id not in set(get_task_team_employee_ids(db, user)):
            raise AppError(status.HTTP_403_FORBIDDEN, "Task is outside your assigned team.")
        return
    if role in HR_ROLES:
        if not _is_tenant_employee(db, user, task.assignee_id):
            raise AppError(status.HTTP_404_NOT_FOUND, "Task not found in your organization.")
        return
    if task.assignee_id != user.employee_id:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to modify this task.")


@router.get("")
def list_tasks(
    assigneeId: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    stmt = select(TaskItem)
    role = _canonical_role(user.role)
    if role in {"MANAGER", "TEAM_LEAD"}:
        team_ids = get_task_team_employee_ids(db, user)
        stmt = stmt.where(TaskItem.assignee_id.in_(team_ids)) if team_ids else stmt.where(False)
        if assigneeId:
            if assigneeId.strip() not in set(team_ids):
                raise AppError(status.HTTP_403_FORBIDDEN, "Employee is outside your assigned team.")
            stmt = stmt.where(TaskItem.assignee_id == assigneeId.strip())
    elif role in HR_ROLES:
        tenant_id = require_verified_tenant_context(db, user)
        tenant_employee_ids = (
            select(Employee.id)
            .join(Employee.organization)
            .where(Organization.tenant_id == tenant_id)
        )
        stmt = stmt.where(
            or_(
                TaskItem.assignee_id.in_(tenant_employee_ids),
                TaskItem.assigned_by.in_(tenant_employee_ids),
            )
        )
    else:
        stmt = stmt.where(TaskItem.assignee_id == user.employee_id)
    rows = db.scalars(stmt.order_by(TaskItem.created_at.desc())).all()
    items = [_serialize_task(r) for r in rows]
    return {"count": len(items), "data": items}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_task(
    payload: TaskCreate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    assignee = _resolve_active_assignee(db, user, payload.assigneeId)
    task_id = f"TSK_{secrets.token_hex(4)}"
    assigner = db.get(Employee, user.employee_id)
    task = TaskItem(
        id=task_id,
        title=payload.title.strip(),
        description=payload.description or "",
        assignee_id=assignee.id,
        assignee_name=assignee.name,
        assigned_by=user.employee_id,
        assigned_by_name=assigner.name if assigner else user.email,
        priority=payload.priority.strip(),
        status=payload.status.strip(),
        progress=0,
        due_date=payload.dueDate,
        checklist_json=json.dumps(payload.checklist or []),
        comments_json="[]",
        time_logs_json="[]",
        meta_json=json.dumps(payload.meta or {}),
    )
    notification = NotificationItem(
        id=f"NOTIF_{secrets.token_hex(4)}",
        employee_id=assignee.id,
        category="task",
        icon="check-square",
        title="New sprint task assigned",
        message=f'{assigner.name if assigner else user.email} assigned you "{task.title}".',
        is_read=0,
        meta_json=json.dumps({"taskId": task_id}),
    )
    db.add(task)
    db.add(notification)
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
    role = (user.role or "").strip().upper()
    provided = payload.model_fields_set
    is_manager = role in HR_ROLES or role in {"MANAGER", "TEAM_LEAD"}
    if is_manager:
        _require_task_manager_access(db, task, user)
    elif task.assignee_id != user.employee_id:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to modify this task.")

    if not is_manager:
        employee_fields = {
            "status",
            "progress",
            "waitingForManager",
            "checklist",
            "comments",
            "timeLogs",
            "meta",
        }
        if provided - employee_fields:
            raise AppError(status.HTTP_403_FORBIDDEN, "Employees may update progress only on their own tasks.")
        if payload.status is not None and payload.status.strip().casefold() not in {
            "to do",
            "in progress",
            "in review",
        }:
            raise AppError(status.HTTP_403_FORBIDDEN, "Employees cannot complete or reassign tasks.")
        if payload.waitingForManager is not None:
            status_value = (payload.status or task.status).strip().casefold()
            if payload.waitingForManager != (status_value == "in review"):
                raise AppError(status.HTTP_400_BAD_REQUEST, "Review status must match the task status.")
        if payload.meta is not None and set(payload.meta) - {"extensionRequested"}:
            raise AppError(status.HTTP_403_FORBIDDEN, "Employees may only request task deadline extensions.")

    if payload.assigneeId is not None:
        assignee = _resolve_active_assignee(db, user, payload.assigneeId)
        task.assignee_id = assignee.id
        task.assignee_name = assignee.name

    if payload.title is not None:
        task.title = payload.title.strip()
    if payload.description is not None:
        task.description = payload.description
    if payload.priority is not None:
        task.priority = payload.priority.strip()
    if payload.status is not None:
        task.status = payload.status.strip()
        if is_manager:
            task.waiting_for_manager = 1 if task.status.casefold() == "in review" else 0
            if task.status.casefold() == "done":
                task.progress = 100
        else:
            task.waiting_for_manager = 1 if task.status.casefold() == "in review" else 0
            if task.waiting_for_manager:
                task.progress = 100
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
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    role = (user.role or "").strip().upper()
    if role not in HR_ROLES and role not in {"MANAGER", "TEAM_LEAD"}:
        raise AppError(status.HTTP_403_FORBIDDEN, "Only authorized managers or HR can delete tasks.")
    task = db.get(TaskItem, task_id)
    if not task:
        raise AppError(status.HTTP_404_NOT_FOUND, "Task not found.")
    _require_task_manager_access(db, task, user)
    db.delete(task)
    db.commit()
    return {"success": True, "id": task_id}
