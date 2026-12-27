"""Employee helpdesk support tickets and system audit event endpoints."""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, HR_ROLES, IT_TICKET_ROLES, _canonical_role, authenticate, require_hr, require_roles, require_verified_tenant_context
from app.models.core import AuditEvent, Employee, Organization, SupportTicket, TenantRecord

router = APIRouter(tags=["Support & Audit Logs"])


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


class TicketCreate(BaseModel):
    tenantId: str | None = None
    assignedToId: str | None = None
    assignedTo: str | None = None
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
    category: str | None = None
    description: str | None = None
    escalationLevel: str | None = None
    escalationReason: str | None = None


class AuditCreate(BaseModel):
    category: str = "Data changes"
    action: str = Field(..., min_length=1)
    module: str = "General"
    entityType: str | None = None
    entityId: str | None = None
    summary: str = Field(..., min_length=1)
    details: dict[str, Any] | None = None


def _serialize_ticket(t: SupportTicket) -> dict[str, Any]:
    history = json.loads(t.history_json or "[]")
    metadata = next((item.get("metadata", {}) for item in history if isinstance(item, dict) and isinstance(item.get("metadata"), dict)), {})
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
        "assignedToId": metadata.get("assignedToId"),
        "tenantId": metadata.get("tenantId"),
        "rating": t.rating,
        "created": (t.created_at or "")[:10],
        "lastUpdate": (t.updated_at or "")[:10],
        "messages": json.loads(t.messages_json or "[]"),
        "createdAt": t.created_at,
        "updatedAt": t.updated_at,
        "history": history,
        "escalationLevel": t.escalation_level,
        "escalationReason": t.escalation_reason,
    }


_SENSITIVE_AUDIT_KEYS = {
    "password", "passwordhash", "password_hash", "token", "accesstoken",
    "refreshtoken", "authorization", "secret", "clientsecret", "hash",
}


def _safe_audit_value(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            key: _safe_audit_value(item)
            for key, item in value.items()
            if str(key).replace("_", "").replace("-", "").lower() not in _SENSITIVE_AUDIT_KEYS
        }
    if isinstance(value, list):
        return [_safe_audit_value(item) for item in value]
    return value


def _serialize_audit(e: AuditEvent, actor: Employee | None = None) -> dict[str, Any]:
    details = _safe_audit_value(json.loads(e.details_json or "{}"))
    return {
        "id": e.id,
        "actorId": e.actor_id,
        "actor": actor.name if actor else e.actor_name or e.actor_id,
        "actorRole": actor.role if actor else None,
        "category": e.category,
        "action": e.action,
        "module": e.module,
        "entityType": e.entity_type,
        "entityId": e.entity_id,
        "summary": e.summary,
        "description": e.summary,
        "details": details,
        "timestamp": e.created_at,
        "createdAt": e.created_at,
        "status": details.get("status") or details.get("outcome") or "Success",
        "requestId": details.get("requestId") or details.get("request_id"),
    }


def _ticket_in_tenant_scope(db: Session, user: CurrentUser, ticket: SupportTicket) -> bool:
    if _canonical_role(user.role) == "SUPER_ADMIN" or not user.tenant_id:
        return True
    tenant_id = require_verified_tenant_context(db, user)
    owner = db.get(Employee, ticket.employee_id)
    if owner and owner.organization_id:
        org = db.get(Organization, owner.organization_id)
        return bool(org and org.tenant_id == tenant_id)
    return True


@router.get("/support/tickets")
def list_tickets(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    role = _canonical_role(user.role)
    stmt = select(SupportTicket)
    if role == "SUPER_ADMIN":
        if user.tenant_id:
            stmt = stmt.where(SupportTicket.tenant_id == user.tenant_id)
    else:
        tenant_id = require_verified_tenant_context(db, user)
        stmt = stmt.where(SupportTicket.tenant_id == tenant_id)
        if role not in IT_TICKET_ROLES:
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
    role = (user.role or "").strip().upper()
    if role == "SUPER_ADMIN":
        tenant_id = (payload.tenantId or "").strip()
        if not tenant_id or not db.get(TenantRecord, tenant_id):
            raise AppError(status.HTTP_400_BAD_REQUEST, "A valid tenant is required for a Super Admin ticket.")
    else:
        tenant_id = require_verified_tenant_context(db, user)
        if payload.tenantId and payload.tenantId.strip() != tenant_id:
            raise AppError(status.HTTP_403_FORBIDDEN, "The selected tenant does not match the authenticated tenant.")

    assigned = None
    assigned_id = (payload.assignedToId or "").strip()
    if assigned_id:
        assigned = db.get(Employee, assigned_id)
        eligible_roles = IT_TICKET_ROLES
        if not assigned or assigned.is_active == 0 or (assigned.role or "").strip().upper() not in eligible_roles:
            raise AppError(status.HTTP_400_BAD_REQUEST, "The selected support user is not eligible for ticket assignment.")
        if role != "SUPER_ADMIN":
            from app.core.security import resolve_employee_tenant_context
            _, assigned_tenant = resolve_employee_tenant_context(db, assigned)
            if not assigned_tenant or assigned_tenant.id != tenant_id:
                raise AppError(status.HTTP_403_FORBIDDEN, "Assignee does not belong to your tenant.")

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
        tenant_id=tenant_id,
        employee_name=actor_name,
        category=payload.category.strip(),
        subject=payload.subject.strip(),
        description=payload.description.strip(),
        priority=payload.priority.strip() or "Normal",
        status="Open",
        assigned_to=assigned.name if assigned else (payload.assignedTo or "HR Triage Queue").strip(),
        messages_json=json.dumps(initial_messages),
        history_json=json.dumps([{
            "date": now_str,
            "action": "Ticket created",
            "details": "New support request submitted",
            "metadata": {
                "tenantId": tenant_id,
                "assignedToId": assigned.id if assigned else None,
            },
        }]),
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
    if not ticket or not _ticket_in_tenant_scope(db, user, ticket):
        raise AppError(status.HTTP_404_NOT_FOUND, "Support ticket not found.")
    role = _canonical_role(user.role)
    if role != "SUPER_ADMIN":
        tenant_id = require_verified_tenant_context(db, user)
        if ticket.tenant_id != tenant_id:
            raise AppError(status.HTTP_404_NOT_FOUND, "Support ticket not found.")
    if ticket.employee_id != user.employee_id and role not in IT_TICKET_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to update this ticket.")

    now_str = _now_iso()
    history = json.loads(ticket.history_json or "[]")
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
    if payload.category is not None:
        ticket.category = payload.category.strip()
    if payload.description is not None:
        ticket.description = payload.description.strip()
    if payload.escalationLevel is not None:
        ticket.escalation_level = payload.escalationLevel.strip() or "None"
    if payload.escalationReason is not None:
        ticket.escalation_reason = payload.escalationReason.strip()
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
    history.append({
        "date": now_str,
        "action": "Ticket updated",
        "details": "Support ticket information was updated.",
    })
    ticket.history_json = json.dumps(history)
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
    if not ticket or not _ticket_in_tenant_scope(db, user, ticket):
        raise AppError(status.HTTP_404_NOT_FOUND, "Support ticket not found.")
    role = _canonical_role(user.role)
    if role != "SUPER_ADMIN":
        tenant_id = require_verified_tenant_context(db, user)
        if ticket.tenant_id != tenant_id:
            raise AppError(status.HTTP_404_NOT_FOUND, "Support ticket not found.")
    if ticket.employee_id != user.employee_id and role not in IT_TICKET_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to delete this ticket.")
    db.delete(ticket)
    db.commit()
    return {"success": True, "id": ticket_id}


@router.get("/audit-logs")
def list_audit_logs(
    category: str | None = Query(default=None),
    actorId: str | None = Query(default=None),
    outcome: str | None = Query(default=None),
    search: str | None = Query(default=None),
    startDate: str | None = Query(default=None),
    endDate: str | None = Query(default=None),
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    # AuditEvent is shared by tenant/employee workflows. The actor join and
    # role predicate are deliberately part of the database query so an
    # unrelated event cannot reach this Super Admin-only API or its exports.
    stmt = (
        select(AuditEvent, Employee)
        .join(Employee, Employee.id == AuditEvent.actor_id)
        .where(func.upper(Employee.role) == "SUPER_ADMIN")
    )
    if category:
        stmt = stmt.where(AuditEvent.category == category.strip())
    if actorId:
        stmt = stmt.where(AuditEvent.actor_id == actorId.strip())
    if search:
        term = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(AuditEvent.action).like(term),
                func.lower(AuditEvent.module).like(term),
                func.lower(AuditEvent.summary).like(term),
                func.lower(AuditEvent.category).like(term),
            )
        )
    if startDate:
        stmt = stmt.where(AuditEvent.created_at >= startDate.strip())
    if endDate:
        stmt = stmt.where(AuditEvent.created_at < f"{endDate.strip()}T23:59:59.999999")
    rows = db.execute(stmt.order_by(AuditEvent.created_at.desc()).limit(500)).all()
    items = [_serialize_audit(event, actor) for event, actor in rows]
    if outcome:
        normalized_outcome = outcome.strip().lower()
        if normalized_outcome in {"success", "failed", "warning", "critical"}:
            items = [item for item in items if str(item["status"]).lower() == normalized_outcome]
    return {"count": len(items), "data": items}


@router.get("/tenant/audit-logs")
def list_tenant_audit_logs(
    category: str | None = Query(default=None),
    actorId: str | None = Query(default=None),
    outcome: str | None = Query(default=None),
    search: str | None = Query(default=None),
    startDate: str | None = Query(default=None),
    endDate: str | None = Query(default=None),
    user: CurrentUser = Depends(require_roles("ADMIN", "HR", "HR_ADMIN", "IT_ADMIN")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    stmt = (
        select(AuditEvent, Employee)
        .join(Employee, Employee.id == AuditEvent.actor_id)
        .join(Organization, Employee.organization_id == Organization.id)
        .where(Organization.tenant_id == tenant_id)
    )
    if category:
        stmt = stmt.where(AuditEvent.category == category.strip())
    if actorId:
        stmt = stmt.where(AuditEvent.actor_id == actorId.strip())
    if search:
        term = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(AuditEvent.action).like(term),
                func.lower(AuditEvent.module).like(term),
                func.lower(AuditEvent.summary).like(term),
                func.lower(AuditEvent.category).like(term),
            )
        )
    if startDate:
        stmt = stmt.where(AuditEvent.created_at >= startDate.strip())
    if endDate:
        stmt = stmt.where(AuditEvent.created_at < f"{endDate.strip()}T23:59:59.999999")
    rows = db.execute(stmt.order_by(AuditEvent.created_at.desc()).limit(500)).all()
    items = [_serialize_audit(event, actor) for event, actor in rows]
    if outcome:
        normalized_outcome = outcome.strip().lower()
        if normalized_outcome in {"success", "failed", "warning", "critical"}:
            items = [item for item in items if str(item["status"]).lower() == normalized_outcome]
    return {"count": len(items), "data": items}


@router.post("/audit-logs", status_code=status.HTTP_201_CREATED)
def record_audit_log(
    payload: AuditCreate,
    user: CurrentUser = Depends(require_roles("SUPER_ADMIN", "ADMIN", "IT_ADMIN", "HR", "HR_ADMIN")),
    db: Session = Depends(get_db),
):
    emp = db.get(Employee, user.employee_id)
    details_payload = dict(payload.details or {})
    details_payload["clientReported"] = True
    details_payload["actorRole"] = user.role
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
        details_json=json.dumps(details_payload),
    )
    db.add(evt)
    db.commit()
    return {"success": True, "id": evt.id, "data": _serialize_audit(evt)}
