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


@router.post("/plans", status_code=status.HTTP_201_CREATED)
def create_plan(
    payload: PlanUpsert,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    exists = db.scalars(
        select(SubscriptionPlan).where(func.lower(SubscriptionPlan.name) == payload.name.strip().lower())
    ).first()
    if exists:
        raise AppError(status.HTTP_400_BAD_REQUEST, "A plan with this name already exists.")
    plan = SubscriptionPlan(
        id=f"PLN_{secrets.token_hex(4)}",
        name=payload.name.strip(),
        tier=(payload.tier or payload.name).strip(),
        price=float(payload.price or 0),
        annual_price=float(payload.annualPrice or 0),
        employee_limit=int(payload.employeeLimit or 50),
        branches=int(payload.branches or 1),
        storage_gb=int(payload.storage or 5),
        trial_days=int(payload.trialDays or 0),
        display_order=int(payload.displayOrder or 0),
        status=payload.status.strip() or "Active",
        description=payload.description.strip(),
        features_json=json.dumps(payload.features),
        dashboard_modules_json=json.dumps(payload.dashboardModules),
        custom_features_json=json.dumps(payload.customFeatures),
    )
    db.add(plan)
    db.commit()
    return {"success": True, "id": plan.id, "data": _serialize_plan(plan)}


@router.put("/plans/{plan_id}")
def update_plan(
    plan_id: str,
    payload: PlanUpsert,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    plan = db.get(SubscriptionPlan, plan_id)
    if not plan:
        raise AppError(status.HTTP_404_NOT_FOUND, "Plan not found.")
    plan.name = payload.name.strip()
    plan.tier = (payload.tier or payload.name).strip()
    plan.price = float(payload.price or 0)
    plan.annual_price = float(payload.annualPrice or 0)
    plan.employee_limit = int(payload.employeeLimit or 50)
    plan.branches = int(payload.branches or 1)
    plan.storage_gb = int(payload.storage or 5)
    plan.trial_days = int(payload.trialDays or 0)
    plan.display_order = int(payload.displayOrder or 0)
    plan.status = payload.status.strip() or plan.status
    plan.description = payload.description.strip()
    plan.features_json = json.dumps(payload.features)
    plan.dashboard_modules_json = json.dumps(payload.dashboardModules)
    plan.custom_features_json = json.dumps(payload.customFeatures)
    db.commit()
    return {"success": True, "data": _serialize_plan(plan)}


@router.delete("/plans/{plan_id}")
def delete_plan(
    plan_id: str,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    plan = db.get(SubscriptionPlan, plan_id)
    if not plan:
        raise AppError(status.HTTP_404_NOT_FOUND, "Plan not found.")
    db.delete(plan)
    db.commit()
    return {"success": True, "id": plan_id}


# ---------- Licenses ----------


@router.get("/licenses")
def list_licenses(
    user: CurrentUser = Depends(require_roles("SUPER_ADMIN", "ADMIN")),
    db: Session = Depends(get_db),
):
    if (user.role or "").strip().upper() == "SUPER_ADMIN":
        rows = db.scalars(select(CompanyLicense).order_by(CompanyLicense.created_at.desc())).all()
        return {"count": len(rows), "data": [_serialize_license(l) for l in rows]}
    tenant_id = require_verified_tenant_context(db, user)
    rows = db.scalars(
        select(CompanyLicense)
        .where(CompanyLicense.tenant_id == tenant_id)
        .order_by(CompanyLicense.created_at.desc())
    ).all()
    return {"count": len(rows), "data": [_serialize_license(l) for l in rows]}


@router.post("/licenses", status_code=status.HTTP_201_CREATED)
def create_license(
    payload: LicenseCreate,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    if not payload.tenantId:
        raise AppError(status.HTTP_400_BAD_REQUEST, "A tenant is required to generate a license.")

    tenant = db.scalars(
        select(TenantRecord)
        .where(TenantRecord.id == payload.tenantId)
        .with_for_update()
    ).first()
    if not tenant:
        raise AppError(status.HTTP_404_NOT_FOUND, "Tenant not found.")

    existing = db.scalars(
        select(CompanyLicense).where(CompanyLicense.tenant_id == tenant.id)
    ).first()
    if existing:
        raise AppError(status.HTTP_409_CONFLICT, "This tenant already has a license.")

    organization = db.scalars(
        select(Organization).where(Organization.tenant_id == tenant.id)
    ).first()
    if payload.organizationId:
        requested_organization = db.get(Organization, payload.organizationId)
        organization_matches = requested_organization and (
            requested_organization.tenant_id == tenant.id
            or (
                requested_organization.tenant_id is None
                and (
                    requested_organization.name.strip().lower() == tenant.name.strip().lower()
                    or (
                        tenant.domain
                        and requested_organization.domain
                        and requested_organization.domain.strip().lower() == tenant.domain.strip().lower()
                    )
                )
            )
        )
        organization = requested_organization if organization_matches else None
    elif not organization:
        organization = db.scalars(
            select(Organization).where(
                func.lower(Organization.name) == tenant.name.strip().lower(),
                Organization.tenant_id.is_(None),
            )
        ).first()
    if organization and organization.tenant_id is None:
        organization.tenant_id = tenant.id
    if not organization:
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            "The tenant is not linked to the requested organization.",
        )

    plan_name = payload.planName.strip() or "Starter"
    plan = db.scalars(
        select(SubscriptionPlan).where(func.lower(SubscriptionPlan.name) == plan_name.lower())
    ).first()
    if not plan or plan.status.strip().lower() != "active":
        raise AppError(status.HTTP_400_BAD_REQUEST, "Select an active subscription plan.")

    key = (payload.licenseKey or f"TMHR-{secrets.token_hex(2)}-{secrets.token_hex(2)}-{secrets.token_hex(2)}-{secrets.token_hex(2)}").strip().upper()
    if db.scalar(select(CompanyLicense.id).where(func.upper(CompanyLicense.license_key) == key)):
        raise AppError(status.HTTP_409_CONFLICT, "The license key is already in use.")

    lic = CompanyLicense(
        id=f"LIC_{secrets.token_hex(4)}",
        license_key=key,
        tenant_id=tenant.id,
        organization_id=organization.id,
        company=tenant.name,
        plan_name=plan.name,
        status=payload.status.strip() or "Active",
        issued_at=payload.issuedAt or today_ist(),
        expires_at=payload.expiresAt,
        meta_json=json.dumps(payload.meta or {}),
    )
    db.add(lic)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_409_CONFLICT, "A license was already generated for this tenant.") from exc
    return {"success": True, "id": lic.id, "data": _serialize_license(lic)}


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


@router.post("/modules", status_code=status.HTTP_201_CREATED)
def create_module(
    payload: ModuleUpsert,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    mod = PlatformModule(
        id=f"MOD_{secrets.token_hex(4)}",
        name=payload.name.strip(),
        description=payload.description.strip(),
        category=payload.category.strip() or "Core HR",
        status=1 if payload.status else 0,
    )
    db.add(mod)
    db.commit()
    return {"success": True, "id": mod.id, "data": _serialize_module(mod)}


@router.patch("/modules/{mod_id}")
def update_module(
    mod_id: str,
    payload: ModuleUpsert,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    mod = db.get(PlatformModule, mod_id)
    if not mod:
        raise AppError(status.HTTP_404_NOT_FOUND, "Module not found.")
    mod.name = payload.name.strip()
    mod.description = payload.description.strip()
    mod.category = payload.category.strip() or mod.category
    mod.status = 1 if payload.status else 0
    db.commit()
    return {"success": True, "data": _serialize_module(mod)}


@router.delete("/modules/{mod_id}")
def delete_module(
    mod_id: str,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    mod = db.get(PlatformModule, mod_id)
    if not mod:
        raise AppError(status.HTTP_404_NOT_FOUND, "Module not found.")
    db.delete(mod)
    db.commit()
    return {"success": True, "id": mod_id}


# ---------- Subscription Registration Requests ----------


@router.get("/subscription-requests")
def list_subscription_requests(
    user: CurrentUser = Depends(require_roles("SUPER_ADMIN", "ADMIN")),
    db: Session = Depends(get_db),
):
    if (user.role or "").strip().upper() == "SUPER_ADMIN":
        rows = db.scalars(select(SubscriptionRequest).order_by(SubscriptionRequest.submitted_at.desc())).all()
        return {"count": len(rows), "data": [_serialize_sub_req(r) for r in rows]}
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
    user: CurrentUser = Depends(require_roles("SUPER_ADMIN", "ADMIN")),
    db: Session = Depends(get_db),
):
    tenant_id = (
        payload.licenseTenantId
        if (user.role or "").strip().upper() == "SUPER_ADMIN"
        else require_verified_tenant_context(db, user)
    )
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
