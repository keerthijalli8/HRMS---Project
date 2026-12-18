"""Admin subscription plans, licenses, platform modules, and registration endpoints."""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, authenticate, require_roles, require_verified_tenant_context, today_ist
from app.models.core import (
    CompanyLicense,
    Organization,
    PlatformModule,
    SubscriptionPlan,
    SubscriptionRequest,
    TenantRecord,
)

router = APIRouter(prefix="/platform", tags=["Platform Plans, Licenses & Modules"])


class PlanUpsert(BaseModel):
    name: str = Field(..., min_length=1)
    tier: str | None = None
    price: float = 0.0
    annualPrice: float = 0.0
    employeeLimit: int = 50
    branches: int = 1
    storage: int = 5
    trialDays: int = 0
    displayOrder: int = 0
    status: str = "Active"
    description: str = ""
    features: list[Any] = Field(default_factory=list)
    dashboardModules: dict[str, Any] = Field(default_factory=dict)
    customFeatures: list[Any] = Field(default_factory=list)


class LicenseCreate(BaseModel):
    licenseKey: str | None = None
    tenantId: str | None = None
    organizationId: str | None = None
    company: str = Field(..., min_length=1)
    planName: str = "Starter"
    status: str = "Active"
    issuedAt: str | None = None
    expiresAt: str | None = None
    meta: dict[str, Any] = Field(default_factory=dict)


class LicenseValidatePayload(BaseModel):
    licenseKey: str = Field(..., min_length=1)


class ModuleUpsert(BaseModel):
    name: str = Field(..., min_length=1)
    description: str = ""
    category: str = "Core HR"
    status: bool = True


class SubscriptionRequestCreate(BaseModel):
    company: str = Field(..., min_length=1)
    contactPerson: str = Field(..., min_length=1)
    email: str = Field(..., min_length=3)
    phone: str = ""
    address: str = ""
    employees: int = Field(default=1, ge=1)
    plan: str = "Starter"
    billing: str = "Annual"
    perEmployeeRate: float = 0.0
    amount: float = 0.0
    licenseKey: str | None = None
    licenseTenantId: str | None = None


def _serialize_plan(p: SubscriptionPlan) -> dict[str, Any]:
    return {
        "id": p.id,
        "name": p.name,
        "tier": p.tier,
        "price": p.price,
        "annualPrice": p.annual_price,
        "employeeLimit": getattr(p, "employee_limit", 50),
        "branches": p.branches,
        "storage": p.storage_gb,
        "trialDays": getattr(p, "trial_days", 0),
        "displayOrder": getattr(p, "display_order", 0),
        "isArchived": bool(getattr(p, "is_archived", False)),
        "archivedAt": getattr(p, "archived_at", None),
        "status": p.status,
        "description": p.description,
        "features": json.loads(p.features_json or "[]"),
        "dashboardModules": json.loads(p.dashboard_modules_json or "{}"),
        "customFeatures": json.loads(p.custom_features_json or "[]"),
        "createdAt": p.created_at,
        "updatedAt": getattr(p, "updated_at", p.created_at),
    }


def _serialize_license(lic: CompanyLicense) -> dict[str, Any]:
    return {
        "id": lic.id,
        "key": lic.license_key,
        "licenseKey": lic.license_key,
        "tenantId": lic.tenant_id,
        "organizationId": lic.organization_id,
        "company": lic.company,
        "planName": lic.plan_name,
        "status": lic.status,
        "issuedAt": lic.issued_at,
        "expiresAt": lic.expires_at,
        "meta": json.loads(lic.meta_json or "{}"),
        "createdAt": lic.created_at,
    }


def _serialize_module(m: PlatformModule) -> dict[str, Any]:
    return {
        "id": m.id,
        "name": m.name,
        "description": m.description,
        "category": m.category,
        "status": bool(m.status),
        "createdAt": m.created_at,
    }


def _serialize_sub_req(r: SubscriptionRequest) -> dict[str, Any]:
    return {
        "requestId": r.id,
        "company": r.company,
        "contactPerson": r.contact_person,
        "email": r.email,
        "phone": r.phone,
        "address": r.address,
        "employees": r.employees_count,
        "plan": r.plan_name,
        "billing": r.billing_cycle,
        "perEmployeeRate": r.per_employee_rate,
        "amount": r.amount,
        "licenseKey": r.license_key,
        "licenseTenantId": r.license_tenant_id,
        "status": r.status,
        "submittedAt": r.submitted_at,
    }


# ---------- Plans ----------


@router.get("/plans")
def list_plans(_user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(select(SubscriptionPlan).order_by(SubscriptionPlan.price.asc())).all()
    return {"count": len(rows), "data": [_serialize_plan(p) for p in rows]}


# ---------- Licenses ----------


@router.get("/licenses")
def list_licenses(
    user: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    rows = db.scalars(
        select(CompanyLicense)
        .where(CompanyLicense.tenant_id == tenant_id)
        .order_by(CompanyLicense.created_at.desc())
    ).all()
    return {"count": len(rows), "data": [_serialize_license(l) for l in rows]}


@router.post("/validate-license")
def validate_license(
    payload: LicenseValidatePayload,
    _user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    key = payload.licenseKey.strip().upper()
    lic = db.scalars(
        select(CompanyLicense).where(func.upper(CompanyLicense.license_key) == key)
    ).first()
    if not lic:
        return {"valid": False, "message": "License key not found. Check the key and try again."}
    if lic.status in {"Revoked", "Suspended", "Expired"} or (lic.expires_at and lic.expires_at < today_ist()):
        return {"valid": False, "message": f"License key is {lic.status.lower()}."}
    tenant = db.get(TenantRecord, lic.tenant_id) if lic.tenant_id else None
    if tenant and tenant.status in {"Suspended", "Revoked"}:
        return {"valid": False, "message": f"Organization status is {tenant.status}."}
    return {
        "valid": True,
        "license": _serialize_license(lic),
        "tenant": {
            "id": tenant.id,
            "name": tenant.name,
            "planName": tenant.plan_name,
            "status": tenant.status,
        }
        if tenant
        else None,
    }


# ---------- Platform Modules ----------


@router.get("/modules")
def list_modules(_user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    rows = db.scalars(select(PlatformModule).order_by(PlatformModule.created_at.asc())).all()
    return {"count": len(rows), "data": [_serialize_module(m) for m in rows]}


# ---------- Subscription Registration Requests ----------


@router.get("/subscription-requests")
def list_subscription_requests(
    user: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    rows = db.scalars(
        select(SubscriptionRequest)
        .where(SubscriptionRequest.license_tenant_id == tenant_id)
        .order_by(SubscriptionRequest.submitted_at.desc())
    ).all()
    return {"count": len(rows), "data": [_serialize_sub_req(r) for r in rows]}


@router.post("/subscription-requests", status_code=status.HTTP_201_CREATED)
def submit_subscription_request(
    payload: SubscriptionRequestCreate,
    user: CurrentUser = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    req = SubscriptionRequest(
        id=f"REQ-{secrets.token_hex(4).upper()}",
        company=payload.company.strip(),
        contact_person=payload.contactPerson.strip(),
        email=payload.email.strip().lower(),
        phone=payload.phone.strip(),
        address=payload.address.strip(),
        employees_count=int(payload.employees),
        plan_name=payload.plan.strip() or "Starter",
        billing_cycle=payload.billing.strip() or "Annual",
        per_employee_rate=float(payload.perEmployeeRate or 0),
        amount=float(payload.amount or 0),
        license_key=payload.licenseKey,
        license_tenant_id=tenant_id,
        status="Pending",
    )
    db.add(req)
    db.commit()
    return {"success": True, "id": req.id, "data": _serialize_sub_req(req)}
