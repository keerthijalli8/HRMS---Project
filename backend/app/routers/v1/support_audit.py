"""Employee helpdesk support tickets and system audit event endpoints."""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, HR_ROLES, IT_TICKET_ROLES, authenticate, require_hr, require_roles
from app.models.core import AuditEvent, Employee, SupportTicket

router = APIRouter(tags=["Support & Audit Logs"])


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


class TicketCreate(BaseModel):
    category: str = "General"
    subject: str = Field(..., min_length=2)
    description: str = Field(..., min_length=2)
    priority: str = "Normal"


class TicketUpdate(BaseModel):
    status: str | None = None
    rating: int | None = None
    replyText: str | None = None
    assignedTo: str | None = None
    priority: str | None = None
    subject: str | None = None


class AuditCreate(BaseModel):
    category: str = "Data changes"
    action: str = Field(..., min_length=1)
    module: str = "General"
    entityType: str | None = None
    entityId: str | None = None
    summary: str = Field(..., min_length=1)
    details: dict[str, Any] | None = None


def _serialize_ticket(t: SupportTicket) -> dict[str, Any]:
    return {
        "id": t.id,
        "employeeId": t.employee_id,
        "employeeName": t.employee_name or t.employee_id,
        "category": t.category,
        "subject": t.subject,
        "description": t.description,
        "priority": t.priority,
        "status": t.status,
        "assignedTo": t.assigned_to,
        "rating": t.rating,
        "created": (t.created_at or "")[:10],
        "lastUpdate": (t.updated_at or "")[:10],
        "messages": json.loads(t.messages_json or "[]"),
        "createdAt": t.created_at,
        "updatedAt": t.updated_at,
    }


def _serialize_audit(e: AuditEvent) -> dict[str, Any]:
    return {
        "id": e.id,
        "actorId": e.actor_id,
        "actor": e.actor_name or e.actor_id,
        "category": e.category,
        "action": e.action,
        "module": e.module,
        "entityType": e.entity_type,
        "entityId": e.entity_id,
        "summary": e.summary,
        "description": e.summary,
        "details": json.loads(e.details_json or "{}"),
        "timestamp": e.created_at,
        "createdAt": e.created_at,
        "status": "Success",
    }


@router.get("/support/tickets")
def list_tickets(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    stmt = select(SupportTicket)
    if user.role.upper() not in IT_TICKET_ROLES:
        stmt = stmt.where(SupportTicket.employee_id == user.employee_id)
    rows = db.scalars(stmt.order_by(SupportTicket.created_at.desc())).all()
    items = [_serialize_ticket(r) for r in rows]
    return {"count": len(items), "data": items}


@router.post("/support/tickets", status_code=status.HTTP_201_CREATED)
def create_ticket(
    payload: TicketCreate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    emp = db.get(Employee, user.employee_id)
    actor_name = emp.name if emp else user.email
    now_str = _now_iso()
    initial_messages = [
        {
            "id": f"m_{secrets.token_hex(4)}",
            "sender": actor_name,
            "role": user.role,
            "time": now_str,
            "text": payload.description.strip(),
        }
    ]
    ticket = SupportTicket(
        id=f"TKT_{secrets.token_hex(4)}",
        employee_id=user.employee_id,
        employee_name=actor_name,
        category=payload.category.strip(),
        subject=payload.subject.strip(),
        description=payload.description.strip(),
        priority=payload.priority.strip() or "Normal",
        status="Open",
        assigned_to="HR Triage Queue",
        messages_json=json.dumps(initial_messages),
        created_at=now_str,
        updated_at=now_str,
    )
    db.add(ticket)
    db.commit()
    return {"success": True, "id": ticket.id, "data": _serialize_ticket(ticket)}


@router.patch("/support/tickets/{ticket_id}")
def update_ticket(
    ticket_id: str,
    payload: TicketUpdate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    ticket = db.get(SupportTicket, ticket_id)
    if not ticket:
        raise AppError(status.HTTP_404_NOT_FOUND, "Support ticket not found.")
    if ticket.employee_id != user.employee_id and user.role.upper() not in IT_TICKET_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to update this ticket.")

    now_str = _now_iso()
    if payload.status is not None:
        ticket.status = payload.status.strip()
    if payload.rating is not None:
        ticket.rating = int(payload.rating)
    if payload.assignedTo is not None:
        ticket.assigned_to = payload.assignedTo.strip() or None
    if payload.priority is not None:
        ticket.priority = payload.priority.strip()
    if payload.subject is not None:
        ticket.subject = payload.subject.strip()
    if payload.replyText:
        emp = db.get(Employee, user.employee_id)
        msgs = json.loads(ticket.messages_json or "[]")
        msgs.append(
            {
                "id": f"m_{secrets.token_hex(4)}",
                "sender": emp.name if emp else user.email,
                "role": user.role,
                "time": now_str,
                "text": payload.replyText.strip(),
            }
        )
        ticket.messages_json = json.dumps(msgs)
    ticket.updated_at = now_str
    db.commit()
    return {"success": True, "data": _serialize_ticket(ticket)}


@router.delete("/support/tickets/{ticket_id}")
def delete_ticket(
    ticket_id: str,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    ticket = db.get(SupportTicket, ticket_id)
    if not ticket:
        raise AppError(status.HTTP_404_NOT_FOUND, "Support ticket not found.")
    if ticket.employee_id != user.employee_id and user.role.upper() not in IT_TICKET_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to delete this ticket.")
    db.delete(ticket)
    db.commit()
    return {"success": True, "id": ticket_id}


@router.get("/audit-logs")
def list_audit_logs(
    category: str | None = Query(default=None),
    actorId: str | None = Query(default=None),
    _user: CurrentUser = Depends(require_roles(*IT_TICKET_ROLES)),
    db: Session = Depends(get_db),
):
    stmt = select(AuditEvent)
    if category:
        stmt = stmt.where(AuditEvent.category == category.strip())
    if actorId:
        stmt = stmt.where(AuditEvent.actor_id == actorId.strip())
    rows = db.scalars(stmt.order_by(AuditEvent.created_at.desc()).limit(500)).all()
    items = [_serialize_audit(r) for r in rows]
    return {"count": len(items), "data": items}


@router.post("/audit-logs", status_code=status.HTTP_201_CREATED)
def record_audit_log(
    payload: AuditCreate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    emp = db.get(Employee, user.employee_id)
    evt = AuditEvent(
        id=f"AUD_{secrets.token_hex(5)}",
        actor_id=user.employee_id,
        actor_name=emp.name if emp else user.email,
        category=payload.category.strip(),
        action=payload.action.strip(),
        module=payload.module.strip(),
        entity_type=payload.entityType,
        entity_id=payload.entityId,
        summary=payload.summary.strip(),
        details_json=json.dumps(payload.details or {}),
    )
    db.add(evt)
    db.commit()
    return {"success": True, "id": evt.id, "data": _serialize_audit(evt)}
