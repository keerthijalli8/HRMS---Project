"""Admin Organization Integrations and Approval Workflows endpoints."""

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
    AppError,
    CurrentUser,
    require_roles,
    require_tenant_context,
)
from app.models.core import ApprovalWorkflow, OrgIntegration

router = APIRouter(tags=["Admin Integrations & Approval Workflows"])


class IntegrationUpsert(BaseModel):
    id: str | None = None
    name: str = Field(..., min_length=1)
    category: str = "Communication"
    provider: str = "Custom Third-Party Application"
    description: str = ""
    connectionStatus: str = "Disconnected"
    syncStatus: str = "Not configured"
    lastSync: str | None = None
    approvalStatus: str = "Pending approval"
    credentialsConfigured: bool = False
    active: bool = False
    endpoint: str = ""
    authMethod: str = "API Key"
    frequency: str = "Daily"
    direction: str = "Outbound"
    meta: dict[str, Any] = Field(default_factory=dict)


class WorkflowUpsert(BaseModel):
    id: str | None = None
    tenantId: str = "org-001"
    kind: str = "workflows"
    name: str = ""
    payload: dict[str, Any] = Field(default_factory=dict)


def _workflow_tenant_id(user: CurrentUser, requested_tenant_id: str | None = None) -> str | None:
    if user.role == "SUPER_ADMIN":
        if requested_tenant_id is None:
            return None
        return (requested_tenant_id or "org-001").strip() or "org-001"
    return require_tenant_context(user).tenant_id


def _serialize_integration(row: OrgIntegration) -> dict[str, Any]:
    return {
        "id": row.id,
        "name": row.name,
        "category": row.category,
        "provider": row.provider,
        "description": row.description,
        "connectionStatus": row.connection_status,
        "syncStatus": row.sync_status,
        "lastSync": row.last_sync,
        "approvalStatus": row.approval_status,
        "credentialsConfigured": bool(row.credentials_configured),
        "active": bool(row.is_active),
        "endpoint": row.endpoint,
        "authMethod": row.auth_method,
        "frequency": row.frequency,
        "direction": row.direction,
        "meta": json.loads(row.meta_json or "{}"),
        "updatedAt": row.updated_at,
    }


@router.get("/integrations")
def list_integrations(
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN", "ADMIN", "HR", "HR_ADMIN", "IT_ADMIN")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(OrgIntegration).order_by(OrgIntegration.updated_at.desc())).all()
    return {"count": len(rows), "data": [_serialize_integration(r) for r in rows]}


@router.put("/integrations")
def upsert_integration(
    payload: IntegrationUpsert,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN", "ADMIN", "IT_ADMIN")),
    db: Session = Depends(get_db),
):
    int_id = (payload.id or f"INT_{secrets.token_hex(4)}").strip()
    row = db.get(OrgIntegration, int_id)
    if not row:
        row = OrgIntegration(id=int_id, name=payload.name.strip())
        db.add(row)
    row.name = payload.name.strip()
    row.category = payload.category.strip()
    row.provider = payload.provider.strip()
    row.description = payload.description.strip()
    row.connection_status = payload.connectionStatus.strip()
    row.sync_status = payload.syncStatus.strip()
    row.last_sync = payload.lastSync
    row.approval_status = payload.approvalStatus.strip()
    row.credentials_configured = 1 if payload.credentialsConfigured else 0
    row.is_active = 1 if payload.active else 0
    row.endpoint = payload.endpoint.strip()
    row.auth_method = payload.authMethod.strip()
    row.frequency = payload.frequency.strip()
    row.direction = payload.direction.strip()
    row.meta_json = json.dumps(payload.meta or {})
    db.commit()
    return {"success": True, "id": row.id, "data": _serialize_integration(row)}


@router.delete("/integrations/{integration_id}")
def delete_integration(
    integration_id: str,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN", "ADMIN", "IT_ADMIN")),
    db: Session = Depends(get_db),
):
    row = db.get(OrgIntegration, integration_id)
    if not row:
        raise AppError(status.HTTP_404_NOT_FOUND, "Integration record not found.")
    db.delete(row)
    db.commit()
    return {"success": True, "id": integration_id}


@router.get("/workflows")
def list_workflows(
    tenantId: str = Query(default="org-001"),
    user: CurrentUser = Depends(require_roles("SUPER_ADMIN", "ADMIN", "HR", "HR_ADMIN")),
    db: Session = Depends(get_db),
):
    tenant_id = _workflow_tenant_id(user, tenantId)
    rows = db.scalars(
        select(ApprovalWorkflow).where(ApprovalWorkflow.tenant_id == tenant_id)
    ).all()
    grouped: dict[str, list[dict[str, Any]]] = {
        "workflows": [],
        "approvers": [],
        "escalations": [],
        "history": [],
    }
    for r in rows:
        bucket = r.kind if r.kind in grouped else "workflows"
        data = json.loads(r.payload_json or "{}")
        data["id"] = r.id
        grouped[bucket].append(data)
    return {"success": True, "data": grouped}


@router.post("/workflows", status_code=status.HTTP_201_CREATED)
def save_workflow_record(
    payload: WorkflowUpsert,
    user: CurrentUser = Depends(require_roles("SUPER_ADMIN", "ADMIN")),
    db: Session = Depends(get_db),
):
    tenant_id = _workflow_tenant_id(user, payload.tenantId)
    kind = payload.kind if payload.kind in {"workflows", "approvers", "escalations", "history"} else "workflows"
    rec_id = (payload.id or payload.payload.get("id") or f"WF_{secrets.token_hex(4)}").strip()
    body = {**payload.payload, "id": rec_id}
    row = db.get(ApprovalWorkflow, rec_id)
    if row and user.role != "SUPER_ADMIN" and row.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Workflow configuration not found.")
    if not row:
        row = ApprovalWorkflow(
            id=rec_id,
            tenant_id=tenant_id,
            kind=kind,
            name=payload.name or str(body.get("name") or rec_id),
            payload_json=json.dumps(body),
        )
        db.add(row)
    else:
        row.tenant_id = tenant_id
        row.kind = kind
        row.name = payload.name or str(body.get("name") or row.name)
        row.payload_json = json.dumps(body)
    db.commit()
    return {"success": True, "id": row.id, "data": body}


@router.delete("/workflows/{record_id}")
def delete_workflow_record(
    record_id: str,
    user: CurrentUser = Depends(require_roles("SUPER_ADMIN", "ADMIN")),
    db: Session = Depends(get_db),
):
    tenant_id = _workflow_tenant_id(user)
    row = db.get(ApprovalWorkflow, record_id)
    if not row or (tenant_id is not None and row.tenant_id != tenant_id):
        raise AppError(status.HTTP_404_NOT_FOUND, "Workflow configuration not found.")
    db.delete(row)
    db.commit()
    return {"success": True, "id": record_id}
