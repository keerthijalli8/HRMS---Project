"""Enterprise License Management, Dynamic Subscription Plans, Checkout & Payment Verification."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, Header, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import AppError, CurrentUser, authenticate, require_roles, today_ist
from app.models.core import (
    CompanyLicense,
    Employee,
    Organization,
    OrganizationSubscription,
    SaInvoice,
    SubscriptionPayment,
    SubscriptionPlan,
    TenantRecord,
    UserAccount,
)

router = APIRouter(tags=["License Management & Subscriptions"])

GST_RATE = 0.18


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _add_days(base_date_str: str, days: int) -> str:
    try:
        dt = datetime.strptime(base_date_str[:10], "%Y-%m-%d").date()
    except ValueError:
        dt = datetime.now(timezone.utc).date()
    return (dt + timedelta(days=max(1, int(days)))).isoformat()


def _days_remaining(expires_at: str | None) -> int | None:
    if not expires_at:
        return None
    try:
        exp = datetime.strptime(expires_at[:10], "%Y-%m-%d").date()
        today = datetime.strptime(today_ist(), "%Y-%m-%d").date()
        return (exp - today).days
    except ValueError:
        return None


def _mask_license_key(key: str | None) -> str:
    clean = str(key or "").strip().upper()
    if not clean:
        return ""
    parts = clean.split("-")
    if len(parts) >= 3:
        return f"{parts[0]}-****-****-{parts[-1]}"
    if len(clean) <= 8:
        return f"{clean[:2]}****{clean[-2:]}"
    return f"{clean[:4]}****{clean[-4:]}"


def _generate_license_key() -> str:
    # 16 hex chars (64 bits of cryptographic entropy) formatted as TMHR-XXXX-XXXX-XXXX-XXXX
    raw = secrets.token_hex(8).upper()
    return f"TMHR-{raw[0:4]}-{raw[4:8]}-{raw[8:12]}-{raw[12:16]}"


def _json_list(raw: str | None) -> list[Any]:
    try:
        parsed = json.loads(raw or "[]")
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def _json_dict(raw: str | None) -> dict[str, Any]:
    try:
        parsed = json.loads(raw or "{}")
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def _extract_modules_from_plan(plan: SubscriptionPlan) -> list[str]:
    modules: list[str] = []
    dashboard_mods = _json_dict(plan.dashboard_modules_json)
    for val in dashboard_mods.values():
        if isinstance(val, list):
            for item in val:
                name = item if isinstance(item, str) else item.get("name") if isinstance(item, dict) else None
                if name and name not in modules:
                    modules.append(name)
        elif isinstance(val, dict):
            if val.get("enabled"):
                label = val.get("label") or val.get("name")
                if label and label not in modules:
                    modules.append(label)
    if not modules:
        for f in _json_list(plan.features_json):
            name = f if isinstance(f, str) else f.get("name") if isinstance(f, dict) else None
            if name and name not in modules:
                modules.append(name)
    return modules


def _serialize_plan(p: SubscriptionPlan) -> dict[str, Any]:
    features = _json_list(p.features_json)
    custom_features = _json_list(p.custom_features_json)
    dashboard_modules = _json_dict(p.dashboard_modules_json)
    modules_list = _extract_modules_from_plan(p)
    return {
        "id": p.id,
        "name": p.name,
        "tier": p.tier,
        "description": p.description,
        "price": p.price,
        "monthlyPrice": p.price,
        "annualPrice": p.annual_price,
        "yearlyPrice": p.annual_price,
        "employeeLimit": p.employee_limit,
        "branches": p.branches,
        "storage": p.storage_gb,
        "trialDays": p.trial_days,
        "trialDuration": p.trial_days,
        "displayOrder": p.display_order,
        "status": p.status,
        "isArchived": bool(p.is_archived),
        "archivedAt": p.archived_at,
        "features": features,
        "customFeatures": custom_features,
        "dashboardModules": dashboard_modules,
        "includedModules": modules_list,
        "createdAt": p.created_at,
        "updatedAt": p.updated_at or p.created_at,
    }


def _serialize_license(
    lic: CompanyLicense,
    *,
    include_full_key: bool = True,
    sub: OrganizationSubscription | None = None,
    payment: SubscriptionPayment | None = None,
) -> dict[str, Any]:
    masked = _mask_license_key(lic.license_key)
    effective_status = lic.status
    remaining = _days_remaining(lic.expires_at)
    if effective_status == "Active" and remaining is not None and remaining < 0:
        effective_status = "Expired"

    payload: dict[str, Any] = {
        "id": lic.id,
        "licenseId": lic.id,
        "maskedKey": masked,
        "licenseKeyMasked": masked,
        "tenantId": lic.tenant_id,
        "organizationId": lic.organization_id,
        "company": lic.company,
        "assignedAdminId": lic.assigned_admin_id,
        "assignedAdminEmail": lic.assigned_admin_email,
        "assignedAdminName": lic.assigned_admin_name,
        "planName": lic.plan_name,
        "licenseType": lic.license_type,
        "allowedEmployeeCount": lic.allowed_employee_count,
        "allowedModules": _json_list(lic.allowed_modules_json),
        "issuedAt": lic.issued_at,
        "expiresAt": lic.expires_at,
        "validityDays": lic.validity_days,
        "remainingDays": max(0, remaining) if remaining is not None else None,
        "status": effective_status,
        "assignmentStatus": lic.assignment_status,
        "subscriptionStatus": sub.status if sub else lic.subscription_status,
        "paymentStatus": payment.status if payment else (sub.payment_status if sub else "Pending"),
        "consumedBySubscriptionId": lic.consumed_by_subscription_id,
        "consumedAt": lic.consumed_at,
        "revokedAt": lic.revoked_at,
        "revokedReason": lic.revoked_reason,
        "createdBy": lic.created_by,
        "createdAt": lic.created_at,
        "updatedAt": lic.updated_at or lic.created_at,
        "meta": _json_dict(lic.meta_json),
    }
    if include_full_key:
        payload["key"] = lic.license_key
        payload["licenseKey"] = lic.license_key
    return payload


def _serialize_subscription(
    sub: OrganizationSubscription,
    *,
    used_seats: int = 0,
) -> dict[str, Any]:
    limit = max(0, int(sub.employee_limit or 0))
    return {
        "id": sub.id,
        "subscriptionId": sub.id,
        "organizationId": sub.organization_id,
        "tenantId": sub.tenant_id,
        "company": sub.company,
        "adminUserId": sub.admin_user_id,
        "adminEmail": sub.admin_email,
        "planId": sub.plan_id,
        "planName": sub.plan_name,
        "billingCycle": sub.billing_cycle,
        "unitPrice": sub.unit_price,
        "taxAmount": sub.tax_amount,
        "totalAmount": sub.total_amount,
        "currency": sub.currency,
        "employeeLimit": limit,
        "usedEmployeeSeats": used_seats,
        "remainingEmployeeSeats": max(0, limit - used_seats),
        "includedModules": _json_list(sub.modules_json),
        "features": _json_list(sub.features_json),
        "licenseId": sub.license_id,
        "maskedLicenseKey": sub.license_key_masked,
        "status": sub.status,
        "paymentStatus": sub.payment_status,
        "startDate": sub.start_date,
        "expiryDate": sub.expiry_date,
        "nextRenewalDate": sub.next_renewal_date,
        "invoiceId": sub.invoice_id,
        "createdAt": sub.created_at,
        "updatedAt": sub.updated_at,
    }


def _serialize_payment(p: SubscriptionPayment) -> dict[str, Any]:
    return {
        "id": p.id,
        "paymentId": p.id,
        "subscriptionId": p.subscription_id,
        "organizationId": p.organization_id,
        "company": p.company,
        "licenseId": p.license_id,
        "planId": p.plan_id,
        "planName": p.plan_name,
        "billingCycle": p.billing_cycle,
        "subtotalAmount": p.subtotal_amount,
        "taxAmount": p.tax_amount,
        "amount": p.amount,
        "currency": p.currency,
        "gateway": p.gateway,
        "gatewayOrderId": p.gateway_order_id,
        "gatewayPaymentId": p.gateway_payment_id,
        "status": p.status,
        "failureReason": p.failure_reason,
        "invoiceId": p.invoice_id,
        "verifiedAt": p.verified_at,
        "createdBy": p.created_by,
        "createdAt": p.created_at,
    }


def _resolve_admin_org_context(db: Session, user: CurrentUser) -> tuple[Organization | None, TenantRecord | None, int]:
    """Resolve the logged-in Admin's organization, tenant, and active employee count."""
    emp = db.get(Employee, user.employee_id)
    org: Organization | None = None
    if emp and emp.organization_id:
        org = db.get(Organization, emp.organization_id)
    if not org:
        # Fallback: check if a license is directly assigned to this admin
        assigned_lic = db.scalars(
            select(CompanyLicense)
            .where(
                (CompanyLicense.assigned_admin_id == user.employee_id)
                | (func.lower(CompanyLicense.assigned_admin_email) == user.email.lower())
            )
            .order_by(CompanyLicense.created_at.desc())
        ).first()
        if assigned_lic and assigned_lic.organization_id:
            org = db.get(Organization, assigned_lic.organization_id)
    if not org:
        org = db.scalars(select(Organization).order_by(Organization.created_at.asc())).first()

    tenant: TenantRecord | None = None
    if org and org.tenant_id:
        tenant = db.get(TenantRecord, org.tenant_id)
    if not tenant and org:
        tenant = db.scalars(
            select(TenantRecord).where(func.lower(TenantRecord.name) == org.name.strip().lower())
        ).first()

    emp_query = select(func.count(Employee.id)).where(Employee.is_active.is_(True))
    if org:
        emp_query = emp_query.where(Employee.organization_id == org.id)
    used_seats = int(db.scalar(emp_query) or 0)
    return org, tenant, used_seats


def _is_razorpay_configured() -> bool:
    return bool(settings.razorpay_key_id and settings.razorpay_key_secret)


def _create_razorpay_order(amount_inr: float, receipt: str, notes: dict[str, Any]) -> dict[str, Any]:
    amount_paise = max(100, int(round(amount_inr * 100)))
    body = json.dumps({
        "amount": amount_paise,
        "currency": "INR",
        "receipt": receipt[:40],
        "notes": notes,
    }).encode("utf-8")
    creds = base64.b64encode(f"{settings.razorpay_key_id}:{settings.razorpay_key_secret}".encode("utf-8")).decode("ascii")
    req = urllib.request.Request(
        "https://api.razorpay.com/v1/orders",
        data=body,
        headers={
            "Authorization": f"Basic {creds}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore")
        raise AppError(status.HTTP_502_BAD_GATEWAY, f"Payment gateway order creation failed: {detail or exc.reason}") from exc
    except Exception as exc:
        raise AppError(status.HTTP_502_BAD_GATEWAY, "Unable to reach payment gateway.") from exc


def _verify_razorpay_signature(order_id: str, payment_id: str, signature: str) -> bool:
    if not settings.razorpay_key_secret:
        return False
    msg = f"{order_id}|{payment_id}".encode("utf-8")
    expected = hmac.new(settings.razorpay_key_secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, (signature or "").strip())


def _activate_subscription_tx(
    db: Session,
    sub: OrganizationSubscription,
    payment: SubscriptionPayment,
    lic: CompanyLicense,
    *,
    gateway_payment_id: str | None = None,
    payment_status: str = "Paid",
) -> SaInvoice:
    now = _now_iso()
    today = today_ist()
    days = 365 if sub.billing_cycle.lower() in {"yearly", "annual"} else 30
    if payment_status == "Trial":
        plan = db.get(SubscriptionPlan, sub.plan_id)
        days = max(1, int(plan.trial_days or 14)) if plan else 14
    expiry = _add_days(today, days)

    # Supersede any previous active subscription for the same organization
    if sub.organization_id:
        prev_subs = db.scalars(
            select(OrganizationSubscription).where(
                OrganizationSubscription.organization_id == sub.organization_id,
                OrganizationSubscription.status == "Active",
                OrganizationSubscription.id != sub.id,
            )
        ).all()
        for prev in prev_subs:
            prev.status = "Superseded"
            prev.updated_at = now

    invoice_id = sub.invoice_id or f"INV-{secrets.token_hex(4).upper()}"
    invoice = db.get(SaInvoice, invoice_id)
    if not invoice:
        invoice = SaInvoice(
            id=invoice_id,
            company=sub.company,
            plan=sub.plan_name,
            amount=sub.unit_price,
            tax=sub.tax_amount,
            invoice_date=today,
            due_date=today,
            status="Paid",
            payment_method="Trial" if payment_status == "Trial" else payment.gateway.capitalize(),
            paid_amount=sub.total_amount,
            outstanding_amount=0.0,
            notes=f"Subscription {sub.id} ({sub.billing_cycle}) · License {lic.id}",
            subscription_id=sub.id,
            license_id=lic.id,
            organization_id=sub.organization_id,
            billing_cycle=sub.billing_cycle,
        )
        db.add(invoice)

    payment.status = payment_status
    if gateway_payment_id:
        payment.gateway_payment_id = gateway_payment_id
    payment.invoice_id = invoice_id
    payment.verified_at = now
    payment.updated_at = now

    sub.status = "Active"
    sub.payment_status = payment_status
    sub.start_date = today
    sub.expiry_date = expiry
    sub.next_renewal_date = expiry
    sub.invoice_id = invoice_id
    sub.updated_at = now

    lic.assignment_status = "Consumed"
    lic.subscription_status = "Active"
    lic.consumed_by_subscription_id = sub.id
    lic.consumed_at = now
    lic.updated_at = now

    if sub.organization_id:
        org = db.get(Organization, sub.organization_id)
        if org:
            org.plan_name = sub.plan_name
            org.status = "ACTIVE"
            org.updated_at = now
    if sub.tenant_id:
        tenant = db.get(TenantRecord, sub.tenant_id)
        if tenant:
            tenant.plan_name = sub.plan_name
            tenant.status = "Active"

    return invoice


def _validate_license_for_admin(
    db: Session,
    license_key: str,
    user: CurrentUser,
    plan: SubscriptionPlan | None = None,
) -> tuple[CompanyLicense, Organization | None, TenantRecord | None, int]:
    clean_key = str(license_key or "").strip().upper()
    if not clean_key:
        raise AppError(status.HTTP_400_BAD_REQUEST, "License key is required.")

    lic = db.scalars(
        select(CompanyLicense).where(func.upper(CompanyLicense.license_key) == clean_key)
    ).first()
    if not lic:
        raise AppError(status.HTTP_404_NOT_FOUND, "Invalid license key. License does not exist.")

    if lic.status == "Revoked" or lic.revoked_at:
        raise AppError(status.HTTP_400_BAD_REQUEST, "This license has been revoked and cannot be used.")

    if lic.status in {"Inactive", "Suspended"}:
        raise AppError(status.HTTP_400_BAD_REQUEST, f"This license is currently {lic.status.lower()}.")

    remaining = _days_remaining(lic.expires_at)
    if lic.status == "Expired" or (remaining is not None and remaining < 0):
        raise AppError(status.HTTP_400_BAD_REQUEST, "This license has expired. Contact Super Admin to extend validity.")

    if lic.consumed_by_subscription_id or lic.assignment_status == "Consumed":
        raise AppError(status.HTTP_409_CONFLICT, "This license key has already been consumed by another subscription.")

    org, tenant, used_seats = _resolve_admin_org_context(db, user)

    # Check ownership: license must be assigned to this Admin's organization or this Admin user
    is_super_admin = (user.role or "").upper() == "SUPER_ADMIN"
    if not is_super_admin:
        if lic.assignment_status == "Unassigned":
            raise AppError(
                status.HTTP_403_FORBIDDEN,
                "This license has not been assigned to your organization yet.",
            )
        org_matches = bool(org and lic.organization_id and lic.organization_id == org.id)
        tenant_matches = bool(tenant and lic.tenant_id and lic.tenant_id == tenant.id)
        admin_matches = bool(
            (lic.assigned_admin_id and lic.assigned_admin_id == user.employee_id)
            or (lic.assigned_admin_email and lic.assigned_admin_email.lower() == user.email.lower())
        )
        if not (org_matches or tenant_matches or admin_matches):
            raise AppError(
                status.HTTP_403_FORBIDDEN,
                "This license key is assigned to a different organization.",
            )

    if plan:
        if plan.is_archived or plan.status.strip().lower() != "active":
            raise AppError(status.HTTP_400_BAD_REQUEST, "Selected subscription plan is not active.")
        if lic.allowed_employee_count and plan.employee_limit and used_seats > min(lic.allowed_employee_count, plan.employee_limit):
            raise AppError(
                status.HTTP_400_BAD_REQUEST,
                f"Active employee count ({used_seats}) exceeds the allowed employee limit ({min(lic.allowed_employee_count, plan.employee_limit)}).",
            )
    elif lic.allowed_employee_count and used_seats > lic.allowed_employee_count:
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            f"Active employee count ({used_seats}) exceeds the license employee limit ({lic.allowed_employee_count}).",
        )

    return lic, org, tenant, used_seats


# ============================================================
# PAYLOAD SCHEMAS
# ============================================================


class SuperAdminLicenseCreate(BaseModel):
    organizationId: str | None = None
    tenantId: str | None = None
    company: str = Field(..., min_length=1)
    assignedAdminId: str | None = None
    assignedAdminEmail: str | None = None
    assignedAdminName: str | None = None
    planName: str = "Starter"
    licenseType: str = "Standard"
    allowedEmployeeCount: int = Field(default=50, ge=1)
    allowedModules: list[str] = Field(default_factory=list)
    validityDays: int = Field(default=365, ge=1)
    expiresAt: str | None = None
    status: str = "Active"


class SuperAdminLicenseUpdate(BaseModel):
    licenseType: str | None = None
    allowedEmployeeCount: int | None = Field(default=None, ge=1)
    allowedModules: list[str] | None = None
    validityDays: int | None = Field(default=None, ge=1)
    expiresAt: str | None = None
    status: str | None = None
    planName: str | None = None


class SuperAdminLicenseAssign(BaseModel):
    organizationId: str | None = None
    tenantId: str | None = None
    company: str | None = None
    assignedAdminId: str | None = None
    assignedAdminEmail: str | None = None
    assignedAdminName: str | None = None
    allowedEmployeeCount: int | None = Field(default=None, ge=1)
    allowedModules: list[str] | None = None
    validityDays: int | None = Field(default=None, ge=1)
    expiresAt: str | None = None


class SuperAdminLicenseRevoke(BaseModel):
    reason: str = "Revoked by Super Admin"


class SuperAdminPlanCreate(BaseModel):
    name: str = Field(..., min_length=1)
    tier: str | None = None
    description: str = ""
    price: float = Field(default=0.0, ge=0)
    annualPrice: float = Field(default=0.0, ge=0)
    employeeLimit: int = Field(default=50, ge=1)
    branches: int = Field(default=1, ge=1)
    storage: int = Field(default=5, ge=1)
    trialDays: int = Field(default=0, ge=0)
    displayOrder: int = 0
    status: str = "Active"
    features: list[Any] = Field(default_factory=list)
    dashboardModules: dict[str, Any] = Field(default_factory=dict)
    customFeatures: list[Any] = Field(default_factory=list)


class SuperAdminPlanUpdate(BaseModel):
    name: str | None = None
    tier: str | None = None
    description: str | None = None
    price: float | None = Field(default=None, ge=0)
    annualPrice: float | None = Field(default=None, ge=0)
    employeeLimit: int | None = Field(default=None, ge=1)
    branches: int | None = Field(default=None, ge=1)
    storage: int | None = Field(default=None, ge=1)
    trialDays: int | None = Field(default=None, ge=0)
    displayOrder: int | None = None
    status: str | None = None
    features: list[Any] | None = None
    dashboardModules: dict[str, Any] | None = None
    customFeatures: list[Any] | None = None


class AdminLicenseVerifyRequest(BaseModel):
    licenseKey: str = Field(..., min_length=1)
    planId: str | None = None


class AdminCheckoutRequest(BaseModel):
    planId: str = Field(..., min_length=1)
    billingCycle: str = "Monthly"
    licenseKey: str = Field(..., min_length=1)


class AdminPaymentVerifyRequest(BaseModel):
    subscriptionId: str = Field(..., min_length=1)
    paymentId: str = Field(..., min_length=1)
    gatewayOrderId: str = Field(..., min_length=1)
    gatewayPaymentId: str = Field(..., min_length=1)
    gatewaySignature: str = Field(..., min_length=1)


class AdminPaymentCancelRequest(BaseModel):
    subscriptionId: str = Field(..., min_length=1)
    paymentId: str = Field(..., min_length=1)
    reason: str = "Payment cancelled by user"
    status: str = "Cancelled"


# ============================================================
# SUPER ADMIN ENDPOINTS
# ============================================================


@router.get("/super-admin/admins")
def list_company_admins_and_orgs(
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    orgs = db.scalars(select(Organization).order_by(Organization.name.asc())).all()
    tenants = db.scalars(select(TenantRecord).order_by(TenantRecord.name.asc())).all()
    admin_employees = db.scalars(
        select(Employee).where(Employee.is_active.is_(True)).order_by(Employee.name.asc())
    ).all()
    admins = []
    for emp in admin_employees:
        acct = db.scalars(select(UserAccount).where(UserAccount.employee_id == emp.id)).first()
        role_upper = str(emp.role or "").upper()
        acct_role = str(acct.role or "").upper() if acct else ""
        if "ADMIN" in role_upper or "ADMIN" in acct_role:
            admins.append({
                "id": emp.id,
                "name": emp.name,
                "email": emp.work_email,
                "organizationId": emp.organization_id,
                "role": emp.role,
            })
    return {
        "organizations": [
            {"id": o.id, "name": o.name, "tenantId": o.tenant_id, "domain": o.domain, "planName": o.plan_name}
            for o in orgs
        ],
        "tenants": [
            {"id": t.id, "name": t.name, "domain": t.domain, "planName": t.plan_name, "status": t.status}
            for t in tenants
        ],
        "admins": admins,
    }


@router.get("/super-admin/licenses")
def sa_list_licenses(
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(CompanyLicense).order_by(CompanyLicense.created_at.desc())).all()
    subs = {
        s.id: s
        for s in db.scalars(select(OrganizationSubscription)).all()
    }
    payments_by_sub = {
        p.subscription_id: p
        for p in db.scalars(select(SubscriptionPayment).order_by(SubscriptionPayment.created_at.desc())).all()
    }
    data = []
    for lic in rows:
        sub = subs.get(lic.consumed_by_subscription_id) if lic.consumed_by_subscription_id else None
        payment = payments_by_sub.get(sub.id) if sub else None
        data.append(_serialize_license(lic, include_full_key=True, sub=sub, payment=payment))
    return {"count": len(data), "data": data}


@router.post("/super-admin/licenses", status_code=status.HTTP_201_CREATED)
def sa_create_license(
    payload: SuperAdminLicenseCreate,
    user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    now = _now_iso()
    today = today_ist()
    expires_at = payload.expiresAt or _add_days(today, payload.validityDays)

    org: Organization | None = db.get(Organization, payload.organizationId) if payload.organizationId else None
    tenant: TenantRecord | None = db.get(TenantRecord, payload.tenantId) if payload.tenantId else None

    if org and not tenant and org.tenant_id:
        tenant = db.get(TenantRecord, org.tenant_id)
    if tenant and not org:
        org = db.scalars(select(Organization).where(Organization.tenant_id == tenant.id)).first()

    company_name = (org.name if org else tenant.name if tenant else payload.company).strip()

    # Resolve assigned admin if specified
    admin_id = payload.assignedAdminId
    admin_email = payload.assignedAdminEmail
    admin_name = payload.assignedAdminName
    if admin_id and (not admin_email or not admin_name):
        emp = db.get(Employee, admin_id)
        if emp:
            admin_email = admin_email or emp.work_email
            admin_name = admin_name or emp.name

    # Prevent duplicate active/unconsumed assignment to same organization
    if org or tenant:
        conflict = db.scalars(
            select(CompanyLicense).where(
                CompanyLicense.status == "Active",
                CompanyLicense.assignment_status.in_(["Assigned", "Consumed"]),
                (CompanyLicense.organization_id == org.id) if org else (CompanyLicense.tenant_id == tenant.id),
            )
        ).first()
        if conflict:
            raise AppError(
                status.HTTP_409_CONFLICT,
                f"{company_name} already has an active license ({conflict.id}). Revoke or deactivate it before assigning a new one.",
            )

    assignment_status = "Assigned" if (org or tenant or admin_id or admin_email) else "Unassigned"
    lic = CompanyLicense(
        id=f"LIC_{secrets.token_hex(4).upper()}",
        license_key=_generate_license_key(),
        tenant_id=tenant.id if tenant else None,
        organization_id=org.id if org else None,
        company=company_name,
        assigned_admin_id=admin_id,
        assigned_admin_email=admin_email,
        assigned_admin_name=admin_name,
        plan_name=payload.planName.strip() or "Starter",
        license_type=payload.licenseType.strip() or "Standard",
        allowed_employee_count=int(payload.allowedEmployeeCount),
        allowed_modules_json=json.dumps(payload.allowedModules or []),
        validity_days=int(payload.validityDays),
        status=payload.status.strip() or "Active",
        assignment_status=assignment_status,
        subscription_status="Pending",
        issued_at=today,
        expires_at=expires_at,
        created_by=getattr(user, "name", None) or user.email or "Super Admin",
        updated_at=now,
    )
    db.add(lic)
    db.commit()
    return {"success": True, "id": lic.id, "data": _serialize_license(lic, include_full_key=True)}


@router.get("/super-admin/licenses/{license_id}")
def sa_get_license(
    license_id: str,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    lic = db.get(CompanyLicense, license_id)
    if not lic:
        raise AppError(status.HTTP_404_NOT_FOUND, "License not found.")
    sub = db.get(OrganizationSubscription, lic.consumed_by_subscription_id) if lic.consumed_by_subscription_id else None
    return {"data": _serialize_license(lic, include_full_key=True, sub=sub)}


@router.patch("/super-admin/licenses/{license_id}")
def sa_update_license(
    license_id: str,
    payload: SuperAdminLicenseUpdate,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    lic = db.get(CompanyLicense, license_id)
    if not lic:
        raise AppError(status.HTTP_404_NOT_FOUND, "License not found.")
    if lic.status == "Revoked":
        raise AppError(status.HTTP_400_BAD_REQUEST, "Revoked licenses cannot be modified.")

    if payload.licenseType is not None:
        lic.license_type = payload.licenseType.strip()
    if payload.allowedEmployeeCount is not None:
        lic.allowed_employee_count = int(payload.allowedEmployeeCount)
    if payload.allowedModules is not None:
        lic.allowed_modules_json = json.dumps(payload.allowedModules)
    if payload.validityDays is not None:
        lic.validity_days = int(payload.validityDays)
        if not payload.expiresAt:
            lic.expires_at = _add_days(lic.issued_at, payload.validityDays)
    if payload.expiresAt is not None:
        lic.expires_at = payload.expiresAt
    if payload.status is not None:
        next_status = payload.status.strip()
        if next_status not in {"Active", "Inactive", "Suspended"}:
            raise AppError(status.HTTP_400_BAD_REQUEST, "Status must be Active, Inactive, or Suspended.")
        lic.status = next_status
    if payload.planName is not None:
        lic.plan_name = payload.planName.strip()

    lic.updated_at = _now_iso()
    db.commit()
    return {"success": True, "data": _serialize_license(lic, include_full_key=True)}


@router.post("/super-admin/licenses/{license_id}/assign")
def sa_assign_license(
    license_id: str,
    payload: SuperAdminLicenseAssign,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    lic = db.scalars(select(CompanyLicense).where(CompanyLicense.id == license_id).with_for_update()).first()
    if not lic:
        raise AppError(status.HTTP_404_NOT_FOUND, "License not found.")
    if lic.status == "Revoked":
        raise AppError(status.HTTP_400_BAD_REQUEST, "Cannot assign a revoked license.")
    if lic.consumed_by_subscription_id or lic.assignment_status == "Consumed":
        raise AppError(status.HTTP_409_CONFLICT, "Consumed licenses cannot be transferred to another organization.")

    org = db.get(Organization, payload.organizationId) if payload.organizationId else None
    tenant = db.get(TenantRecord, payload.tenantId) if payload.tenantId else None
    if org and not tenant and org.tenant_id:
        tenant = db.get(TenantRecord, org.tenant_id)
    if tenant and not org:
        org = db.scalars(select(Organization).where(Organization.tenant_id == tenant.id)).first()

    if org or tenant:
        conflict = db.scalars(
            select(CompanyLicense).where(
                CompanyLicense.id != lic.id,
                CompanyLicense.status == "Active",
                CompanyLicense.assignment_status.in_(["Assigned", "Consumed"]),
                (CompanyLicense.organization_id == org.id) if org else (CompanyLicense.tenant_id == tenant.id),
            )
        ).first()
        if conflict:
            raise AppError(status.HTTP_409_CONFLICT, f"Organization already has an active license ({conflict.id}).")

    if org:
        lic.organization_id = org.id
        lic.company = org.name
    elif tenant:
        lic.company = tenant.name
    elif payload.company:
        lic.company = payload.company.strip()

    if tenant:
        lic.tenant_id = tenant.id

    if payload.assignedAdminId:
        lic.assigned_admin_id = payload.assignedAdminId
        emp = db.get(Employee, payload.assignedAdminId)
        if emp:
            lic.assigned_admin_email = payload.assignedAdminEmail or emp.work_email
            lic.assigned_admin_name = payload.assignedAdminName or emp.name
    if payload.assignedAdminEmail is not None:
        lic.assigned_admin_email = payload.assignedAdminEmail
    if payload.assignedAdminName is not None:
        lic.assigned_admin_name = payload.assignedAdminName
    if payload.allowedEmployeeCount is not None:
        lic.allowed_employee_count = int(payload.allowedEmployeeCount)
    if payload.allowedModules is not None:
        lic.allowed_modules_json = json.dumps(payload.allowedModules)
    if payload.validityDays is not None:
        lic.validity_days = int(payload.validityDays)
        lic.expires_at = payload.expiresAt or _add_days(lic.issued_at, payload.validityDays)
    elif payload.expiresAt is not None:
        lic.expires_at = payload.expiresAt

    lic.assignment_status = "Assigned"
    lic.updated_at = _now_iso()
    db.commit()
    return {"success": True, "data": _serialize_license(lic, include_full_key=True)}


@router.post("/super-admin/licenses/{license_id}/revoke")
def sa_revoke_license(
    license_id: str,
    payload: SuperAdminLicenseRevoke,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    lic = db.get(CompanyLicense, license_id)
    if not lic:
        raise AppError(status.HTTP_404_NOT_FOUND, "License not found.")
    now = _now_iso()
    lic.status = "Revoked"
    lic.assignment_status = "Revoked"
    lic.revoked_at = now
    lic.revoked_reason = payload.reason.strip() or "Revoked by Super Admin"
    lic.updated_at = now
    db.commit()
    return {"success": True, "data": _serialize_license(lic, include_full_key=True)}


# ---------- Super Admin Subscription Plans ----------


@router.get("/super-admin/subscription-plans")
def sa_list_plans(
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(SubscriptionPlan).order_by(SubscriptionPlan.display_order.asc(), SubscriptionPlan.price.asc())
    ).all()
    return {"count": len(rows), "data": [_serialize_plan(p) for p in rows]}


@router.post("/super-admin/subscription-plans", status_code=status.HTTP_201_CREATED)
def sa_create_plan(
    payload: SuperAdminPlanCreate,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    exists = db.scalars(
        select(SubscriptionPlan).where(func.lower(SubscriptionPlan.name) == payload.name.strip().lower())
    ).first()
    if exists:
        raise AppError(status.HTTP_400_BAD_REQUEST, "A subscription plan with this name already exists.")

    now = _now_iso()
    plan = SubscriptionPlan(
        id=f"PLN_{secrets.token_hex(4).upper()}",
        name=payload.name.strip(),
        tier=(payload.tier or payload.name).strip(),
        description=payload.description.strip(),
        price=float(payload.price),
        annual_price=float(payload.annualPrice),
        employee_limit=int(payload.employeeLimit),
        branches=int(payload.branches),
        storage_gb=int(payload.storage),
        trial_days=int(payload.trialDays),
        display_order=int(payload.displayOrder),
        status=payload.status.strip() or "Active",
        is_archived=False,
        features_json=json.dumps(payload.features),
        dashboard_modules_json=json.dumps(payload.dashboardModules),
        custom_features_json=json.dumps(payload.customFeatures),
        updated_at=now,
    )
    db.add(plan)
    db.commit()
    return {"success": True, "id": plan.id, "data": _serialize_plan(plan)}


@router.patch("/super-admin/subscription-plans/{plan_id}")
def sa_update_plan(
    plan_id: str,
    payload: SuperAdminPlanUpdate,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    plan = db.get(SubscriptionPlan, plan_id)
    if not plan:
        raise AppError(status.HTTP_404_NOT_FOUND, "Subscription plan not found.")

    if payload.name is not None:
        plan.name = payload.name.strip()
    if payload.tier is not None:
        plan.tier = payload.tier.strip()
    if payload.description is not None:
        plan.description = payload.description.strip()
    if payload.price is not None:
        plan.price = float(payload.price)
    if payload.annualPrice is not None:
        plan.annual_price = float(payload.annualPrice)
    if payload.employeeLimit is not None:
        plan.employee_limit = int(payload.employeeLimit)
    if payload.branches is not None:
        plan.branches = int(payload.branches)
    if payload.storage is not None:
        plan.storage_gb = int(payload.storage)
    if payload.trialDays is not None:
        plan.trial_days = int(payload.trialDays)
    if payload.displayOrder is not None:
        plan.display_order = int(payload.displayOrder)
    if payload.status is not None:
        plan.status = payload.status.strip()
    if payload.features is not None:
        plan.features_json = json.dumps(payload.features)
    if payload.dashboardModules is not None:
        plan.dashboard_modules_json = json.dumps(payload.dashboardModules)
    if payload.customFeatures is not None:
        plan.custom_features_json = json.dumps(payload.customFeatures)

    plan.updated_at = _now_iso()
    db.commit()
    return {"success": True, "data": _serialize_plan(plan)}


@router.post("/super-admin/subscription-plans/{plan_id}/archive")
def sa_archive_plan(
    plan_id: str,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    plan = db.get(SubscriptionPlan, plan_id)
    if not plan:
        raise AppError(status.HTTP_404_NOT_FOUND, "Subscription plan not found.")
    now = _now_iso()
    plan.is_archived = True
    plan.status = "Archived"
    plan.archived_at = now
    plan.updated_at = now
    db.commit()
    return {"success": True, "data": _serialize_plan(plan)}


@router.get("/super-admin/subscriptions")
def sa_list_subscriptions(
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(OrganizationSubscription).order_by(OrganizationSubscription.created_at.desc())
    ).all()
    return {"count": len(rows), "data": [_serialize_subscription(s) for s in rows]}


# ============================================================
# ADMIN ENDPOINTS
# ============================================================


@router.get("/admin/license")
def admin_get_assigned_license(
    user: CurrentUser = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    org, tenant, used_seats = _resolve_admin_org_context(db, user)

    stmt = select(CompanyLicense)
    filters = []
    if org:
        filters.append(CompanyLicense.organization_id == org.id)
    if tenant:
        filters.append(CompanyLicense.tenant_id == tenant.id)
    filters.append(CompanyLicense.assigned_admin_id == user.employee_id)
    filters.append(func.lower(CompanyLicense.assigned_admin_email) == user.email.lower())

    from sqlalchemy import or_
    lic = db.scalars(
        stmt.where(or_(*filters)).order_by(CompanyLicense.created_at.desc())
    ).first()

    if not lic:
        return {
            "assigned": False,
            "message": "No license has been assigned to your organization yet.",
            "data": None,
        }

    sub = None
    if lic.consumed_by_subscription_id:
        sub = db.get(OrganizationSubscription, lic.consumed_by_subscription_id)
    elif org:
        sub = db.scalars(
            select(OrganizationSubscription)
            .where(OrganizationSubscription.organization_id == org.id, OrganizationSubscription.status == "Active")
            .order_by(OrganizationSubscription.created_at.desc())
        ).first()

    payment = None
    if sub:
        payment = db.scalars(
            select(SubscriptionPayment)
            .where(SubscriptionPayment.subscription_id == sub.id)
            .order_by(SubscriptionPayment.created_at.desc())
        ).first()

    return {
        "assigned": True,
        "usedEmployeeSeats": used_seats,
        "data": _serialize_license(lic, include_full_key=True, sub=sub, payment=payment),
    }


@router.post("/admin/license/verify")
def admin_verify_license(
    payload: AdminLicenseVerifyRequest,
    user: CurrentUser = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    plan = db.get(SubscriptionPlan, payload.planId) if payload.planId else None
    if payload.planId and not plan:
        raise AppError(status.HTTP_404_NOT_FOUND, "Selected subscription plan not found.")

    lic, org, tenant, used_seats = _validate_license_for_admin(db, payload.licenseKey, user, plan=plan)
    return {
        "valid": True,
        "message": "License verified successfully for your organization.",
        "usedEmployeeSeats": used_seats,
        "license": _serialize_license(lic, include_full_key=False),
        "organization": {"id": org.id, "name": org.name} if org else None,
        "tenant": {"id": tenant.id, "name": tenant.name} if tenant else None,
    }


@router.get("/admin/subscription-plans")
def admin_list_active_plans(
    _user: CurrentUser = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(SubscriptionPlan)
        .where(
            func.lower(SubscriptionPlan.status) == "active",
            SubscriptionPlan.is_archived.is_(False),
        )
        .order_by(SubscriptionPlan.display_order.asc(), SubscriptionPlan.price.asc())
    ).all()
    return {
        "count": len(rows),
        "gatewayConfigured": _is_razorpay_configured(),
        "gatewayProvider": "razorpay" if _is_razorpay_configured() else "unconfigured",
        "data": [_serialize_plan(p) for p in rows],
    }


@router.post("/admin/subscriptions/checkout")
def admin_create_checkout(
    payload: AdminCheckoutRequest,
    user: CurrentUser = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    plan = db.get(SubscriptionPlan, payload.planId)
    if not plan:
        raise AppError(status.HTTP_404_NOT_FOUND, "Selected subscription plan not found.")

    # Lock license row for concurrency safety
    clean_key = payload.licenseKey.strip().upper()
    locked_lic = db.scalars(
        select(CompanyLicense)
        .where(func.upper(CompanyLicense.license_key) == clean_key)
        .with_for_update()
    ).first()
    if not locked_lic:
        raise AppError(status.HTTP_404_NOT_FOUND, "Invalid license key. License does not exist.")

    lic, org, tenant, used_seats = _validate_license_for_admin(db, clean_key, user, plan=plan)

    cycle = "Yearly" if payload.billingCycle.strip().lower() in {"yearly", "annual"} else "Monthly"
    unit_price = float(plan.annual_price if cycle == "Yearly" else plan.price)
    tax_amount = round(unit_price * GST_RATE, 2) if unit_price > 0 else 0.0
    total_amount = round(unit_price + tax_amount, 2)

    effective_limit = min(int(plan.employee_limit or 50), int(lic.allowed_employee_count or 50))
    modules = _json_list(lic.allowed_modules_json) or _extract_modules_from_plan(plan)
    features = [f if isinstance(f, str) else f.get("name") for f in _json_list(plan.features_json) if f]

    now = _now_iso()
    sub_id = f"SUB_{secrets.token_hex(4).upper()}"
    pay_id = f"PAY_{secrets.token_hex(4).upper()}"

    sub = OrganizationSubscription(
        id=sub_id,
        organization_id=org.id if org else lic.organization_id,
        tenant_id=tenant.id if tenant else lic.tenant_id,
        company=org.name if org else lic.company,
        admin_user_id=user.employee_id,
        admin_email=user.email,
        plan_id=plan.id,
        plan_name=plan.name,
        billing_cycle=cycle,
        unit_price=unit_price,
        tax_amount=tax_amount,
        total_amount=total_amount,
        currency="INR",
        employee_limit=effective_limit,
        modules_json=json.dumps(modules),
        features_json=json.dumps(features),
        license_id=lic.id,
        license_key_masked=_mask_license_key(lic.license_key),
        status="Pending",
        payment_status="Pending",
        updated_at=now,
    )
    db.add(sub)

    # Explicitly configured free/trial plan activation
    if total_amount == 0 or (plan.trial_days > 0 and unit_price == 0):
        pay_status = "Trial" if plan.trial_days > 0 else "Paid"
        payment = SubscriptionPayment(
            id=pay_id,
            subscription_id=sub.id,
            organization_id=sub.organization_id,
            company=sub.company,
            license_id=lic.id,
            plan_id=plan.id,
            plan_name=plan.name,
            billing_cycle=cycle,
            subtotal_amount=unit_price,
            tax_amount=tax_amount,
            amount=total_amount,
            currency="INR",
            gateway="trial",
            status=pay_status,
            created_by=user.employee_id,
            updated_at=now,
        )
        db.add(payment)
        invoice = _activate_subscription_tx(db, sub, payment, lic, payment_status=pay_status)
        db.commit()
        return {
            "activated": True,
            "gatewayConfigured": True,
            "gateway": "trial",
            "message": "Subscription activated successfully.",
            "subscription": _serialize_subscription(sub, used_seats=used_seats),
            "payment": _serialize_payment(payment),
            "invoiceId": invoice.id,
        }

    # Paid plan: check if Razorpay gateway is configured
    if _is_razorpay_configured():
        order = _create_razorpay_order(
            total_amount,
            receipt=sub_id,
            notes={"subscriptionId": sub_id, "licenseId": lic.id, "company": sub.company},
        )
        payment = SubscriptionPayment(
            id=pay_id,
            subscription_id=sub.id,
            organization_id=sub.organization_id,
            company=sub.company,
            license_id=lic.id,
            plan_id=plan.id,
            plan_name=plan.name,
            billing_cycle=cycle,
            subtotal_amount=unit_price,
            tax_amount=tax_amount,
            amount=total_amount,
            currency="INR",
            gateway="razorpay",
            gateway_order_id=order.get("id"),
            status="Pending",
            created_by=user.employee_id,
            updated_at=now,
        )
        db.add(payment)
        db.commit()
        return {
            "activated": False,
            "gatewayConfigured": True,
            "gateway": "razorpay",
            "keyId": settings.razorpay_key_id,
            "orderId": order.get("id"),
            "amountPaise": order.get("amount"),
            "currency": "INR",
            "subscription": _serialize_subscription(sub, used_seats=used_seats),
            "payment": _serialize_payment(payment),
        }

    # Payment gateway not configured -> persist Pending order, do NOT fake success
    payment = SubscriptionPayment(
        id=pay_id,
        subscription_id=sub.id,
        organization_id=sub.organization_id,
        company=sub.company,
        license_id=lic.id,
        plan_id=plan.id,
        plan_name=plan.name,
        billing_cycle=cycle,
        subtotal_amount=unit_price,
        tax_amount=tax_amount,
        amount=total_amount,
        currency="INR",
        gateway="unconfigured",
        status="Pending",
        failure_reason="Payment gateway credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured on the backend.",
        created_by=user.employee_id,
        updated_at=now,
    )
    db.add(payment)
    db.commit()
    return {
        "activated": False,
        "gatewayConfigured": False,
        "requiresGatewayConfig": True,
        "gateway": "unconfigured",
        "requiredConfig": ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"],
        "message": "Pending checkout order created. Configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in backend/.env to complete live payment.",
        "subscription": _serialize_subscription(sub, used_seats=used_seats),
        "payment": _serialize_payment(payment),
    }


@router.post("/admin/payments/verify")
def admin_verify_payment(
    payload: AdminPaymentVerifyRequest,
    user: CurrentUser = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    payment = db.scalars(
        select(SubscriptionPayment).where(SubscriptionPayment.id == payload.paymentId).with_for_update()
    ).first()
    if not payment:
        raise AppError(status.HTTP_404_NOT_FOUND, "Payment record not found.")

    sub = db.scalars(
        select(OrganizationSubscription).where(OrganizationSubscription.id == payload.subscriptionId).with_for_update()
    ).first()
    if not sub or sub.id != payment.subscription_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Subscription order not found.")

    # Idempotent handling for duplicate payment verification callbacks
    if payment.status == "Paid" and payment.gateway_payment_id == payload.gatewayPaymentId:
        _, _, used_seats = _resolve_admin_org_context(db, user)
        return {
            "verified": True,
            "duplicate": True,
            "message": "Payment already verified.",
            "subscription": _serialize_subscription(sub, used_seats=used_seats),
            "payment": _serialize_payment(payment),
        }

    if payment.gateway != "razorpay" or not _is_razorpay_configured():
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            "Payment gateway is not configured on the server. Payment cannot be verified.",
        )

    if payment.gateway_order_id != payload.gatewayOrderId:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Gateway order ID mismatch.")

    if not _verify_razorpay_signature(payload.gatewayOrderId, payload.gatewayPaymentId, payload.gatewaySignature):
        now = _now_iso()
        payment.status = "Failed"
        payment.failure_reason = "Invalid payment gateway signature."
        payment.updated_at = now
        sub.status = "Failed"
        sub.payment_status = "Failed"
        sub.updated_at = now
        db.commit()
        raise AppError(status.HTTP_400_BAD_REQUEST, "Payment signature verification failed.")

    lic = db.scalars(
        select(CompanyLicense).where(CompanyLicense.id == sub.license_id).with_for_update()
    ).first()
    if not lic or lic.consumed_by_subscription_id not in {None, sub.id}:
        raise AppError(status.HTTP_409_CONFLICT, "License is no longer available for activation.")

    invoice = _activate_subscription_tx(
        db,
        sub,
        payment,
        lic,
        gateway_payment_id=payload.gatewayPaymentId,
        payment_status="Paid",
    )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_409_CONFLICT, "Duplicate payment reference detected.") from exc

    _, _, used_seats = _resolve_admin_org_context(db, user)
    return {
        "verified": True,
        "message": "Payment verified and subscription activated.",
        "subscription": _serialize_subscription(sub, used_seats=used_seats),
        "payment": _serialize_payment(payment),
        "invoiceId": invoice.id,
    }


@router.post("/admin/payments/cancel")
def admin_cancel_or_fail_payment(
    payload: AdminPaymentCancelRequest,
    _user: CurrentUser = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    payment = db.get(SubscriptionPayment, payload.paymentId)
    sub = db.get(OrganizationSubscription, payload.subscriptionId)
    if not payment or not sub or payment.subscription_id != sub.id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Payment or subscription order not found.")
    if payment.status == "Paid":
        raise AppError(status.HTTP_409_CONFLICT, "Paid transactions cannot be marked cancelled.")

    next_status = "Failed" if payload.status.strip().lower() == "failed" else "Cancelled"
    now = _now_iso()
    payment.status = next_status
    payment.failure_reason = payload.reason.strip() or f"Payment {next_status.lower()}"
    payment.updated_at = now
    sub.status = next_status
    sub.payment_status = next_status
    sub.updated_at = now
    db.commit()
    return {"success": True, "payment": _serialize_payment(payment)}


@router.post("/payments/webhook")
async def payment_gateway_webhook(
    request: Request,
    x_razorpay_signature: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    if not settings.razorpay_webhook_secret:
        raise AppError(status.HTTP_503_SERVICE_UNAVAILABLE, "Payment webhook secret is not configured.")

    raw_body = await request.body()
    expected = hmac.new(
        settings.razorpay_webhook_secret.encode("utf-8"), raw_body, hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(expected, (x_razorpay_signature or "").strip()):
        raise AppError(status.HTTP_400_BAD_REQUEST, "Invalid webhook signature.")

    event = json.loads(raw_body.decode("utf-8"))
    event_name = str(event.get("event") or "")
    entity = event.get("payload", {}).get("payment", {}).get("entity", {})
    order_id = entity.get("order_id")
    gateway_payment_id = entity.get("id")
    if not order_id:
        return {"received": True, "ignored": True}

    payment = db.scalars(
        select(SubscriptionPayment).where(SubscriptionPayment.gateway_order_id == order_id).with_for_update()
    ).first()
    if not payment:
        return {"received": True, "ignored": True}

    sub = db.get(OrganizationSubscription, payment.subscription_id)
    lic = db.get(CompanyLicense, sub.license_id) if sub else None
    if not sub or not lic:
        return {"received": True, "ignored": True}

    if event_name in {"payment.captured", "order.paid"}:
        if payment.status == "Paid":
            return {"received": True, "duplicate": True}
        _activate_subscription_tx(db, sub, payment, lic, gateway_payment_id=gateway_payment_id, payment_status="Paid")
        db.commit()
    elif event_name == "payment.failed" and payment.status != "Paid":
        now = _now_iso()
        payment.status = "Failed"
        payment.failure_reason = entity.get("error_description") or "Payment failed at gateway."
        payment.updated_at = now
        sub.status = "Failed"
        sub.payment_status = "Failed"
        sub.updated_at = now
        db.commit()

    return {"received": True}


@router.get("/admin/subscriptions/current")
def admin_current_subscription(
    user: CurrentUser = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    org, _, used_seats = _resolve_admin_org_context(db, user)
    stmt = select(OrganizationSubscription).where(OrganizationSubscription.status == "Active")
    if org:
        stmt = stmt.where(OrganizationSubscription.organization_id == org.id)
    else:
        stmt = stmt.where(OrganizationSubscription.admin_user_id == user.employee_id)
    sub = db.scalars(stmt.order_by(OrganizationSubscription.created_at.desc())).first()
    return {
        "hasActiveSubscription": bool(sub),
        "usedEmployeeSeats": used_seats,
        "data": _serialize_subscription(sub, used_seats=used_seats) if sub else None,
    }


@router.get("/admin/subscriptions/history")
def admin_subscription_history(
    user: CurrentUser = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    org, _, used_seats = _resolve_admin_org_context(db, user)
    stmt = select(OrganizationSubscription)
    if org:
        stmt = stmt.where(OrganizationSubscription.organization_id == org.id)
    else:
        stmt = stmt.where(OrganizationSubscription.admin_user_id == user.employee_id)
    rows = db.scalars(stmt.order_by(OrganizationSubscription.created_at.desc())).all()
    return {
        "count": len(rows),
        "data": [_serialize_subscription(s, used_seats=used_seats) for s in rows],
    }


@router.get("/admin/payments/history")
def admin_payment_history(
    user: CurrentUser = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    org, _, _ = _resolve_admin_org_context(db, user)
    stmt = select(SubscriptionPayment)
    if org:
        stmt = stmt.where(SubscriptionPayment.organization_id == org.id)
    else:
        stmt = stmt.where(SubscriptionPayment.created_by == user.employee_id)
    rows = db.scalars(stmt.order_by(SubscriptionPayment.created_at.desc())).all()
    return {"count": len(rows), "data": [_serialize_payment(p) for p in rows]}


@router.get("/admin/invoices/{invoice_id}")
def admin_get_invoice(
    invoice_id: str,
    user: CurrentUser = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    inv = db.get(SaInvoice, invoice_id)
    if not inv:
        raise AppError(status.HTTP_404_NOT_FOUND, "Invoice not found.")
    org, _, _ = _resolve_admin_org_context(db, user)
    if (user.role or "").upper() != "SUPER_ADMIN" and org and inv.organization_id and inv.organization_id != org.id:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not authorized to view this invoice.")
    return {
        "data": {
            "id": inv.id,
            "company": inv.company,
            "plan": inv.plan,
            "billingCycle": inv.billing_cycle,
            "amount": inv.amount,
            "tax": inv.tax,
            "total": round(float(inv.amount) + float(inv.tax), 2),
            "invoiceDate": inv.invoice_date,
            "dueDate": inv.due_date,
            "status": inv.status,
            "paymentMethod": inv.payment_method,
            "paidAmount": inv.paid_amount,
            "outstandingAmount": inv.outstanding_amount,
            "subscriptionId": inv.subscription_id,
            "licenseId": inv.license_id,
            "notes": inv.notes,
        }
    }
