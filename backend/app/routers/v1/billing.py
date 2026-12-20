"""Super Admin billing invoices and credit adjustments endpoints."""

from __future__ import annotations

import secrets
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, require_roles
from app.models.core import SaCredit, SaInvoice

router = APIRouter(prefix="/billing", tags=["Super Admin Billing"])


class InvoiceCreate(BaseModel):
    company: str = Field(..., min_length=1)
    plan: str = "Starter"
    amount: float = Field(..., gt=0)
    tax: float = Field(default=0.0, ge=0)
    date: str
    dueDate: str
    status: str = "Pending"
    paymentMethod: str = ""
    notes: str = ""


class InvoiceUpdate(BaseModel):
    company: str | None = None
    plan: str | None = None
    amount: float | None = None
    tax: float | None = None
    date: str | None = None
    dueDate: str | None = None
    status: str | None = None
    paymentMethod: str | None = None
    paidAmount: float | None = None
    outstandingAmount: float | None = None
    notes: str | None = None


class CreditCreate(BaseModel):
    company: str = Field(..., min_length=1)
    type: str = "Add"
    amount: float = Field(..., gt=0)
    reason: str = Field(..., min_length=1)


def _serialize_invoice(inv: SaInvoice) -> dict[str, Any]:
    return {
        "id": inv.id,
        "company": inv.company,
        "plan": inv.plan,
        "amount": inv.amount,
        "tax": inv.tax,
        "date": inv.invoice_date,
        "dueDate": inv.due_date,
        "status": inv.status,
        "paymentMethod": inv.payment_method,
        "paidAmount": inv.paid_amount,
        "outstandingAmount": inv.outstanding_amount,
        "notes": inv.notes,
        "createdAt": inv.created_at,
    }


def _serialize_credit(cr: SaCredit) -> dict[str, Any]:
    return {
        "id": cr.id,
        "company": cr.company,
        "type": cr.credit_type,
        "amount": cr.amount,
        "reason": cr.reason,
        "date": cr.created_at,
        "performedBy": cr.performed_by,
    }


@router.get("/invoices")
def list_invoices(
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(SaInvoice).order_by(SaInvoice.created_at.desc())).all()
    items = [_serialize_invoice(r) for r in rows]
    return {"count": len(items), "data": items}


@router.post("/invoices", status_code=status.HTTP_201_CREATED)
def create_invoice(
    payload: InvoiceCreate,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    total = float(payload.amount) + float(payload.tax or 0)
    paid_amt = total if payload.status.strip() == "Paid" else 0.0
    out_amt = 0.0 if payload.status.strip() == "Paid" else total
    inv = SaInvoice(
        id=f"INV-{secrets.randbelow(9000) + 1000}",
        company=payload.company.strip(),
        plan=payload.plan.strip() or "Starter",
        amount=float(payload.amount),
        tax=float(payload.tax or 0),
        invoice_date=payload.date.strip(),
        due_date=payload.dueDate.strip(),
        status=payload.status.strip() or "Pending",
        payment_method=payload.paymentMethod.strip(),
        paid_amount=paid_amt,
        outstanding_amount=out_amt,
        notes=payload.notes.strip(),
    )
    db.add(inv)
    db.commit()
    return {"success": True, "id": inv.id, "data": _serialize_invoice(inv)}


@router.patch("/invoices/{invoice_id}")
def update_invoice(
    invoice_id: str,
    payload: InvoiceUpdate,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    inv = db.get(SaInvoice, invoice_id)
    if not inv:
        raise AppError(status.HTTP_404_NOT_FOUND, "Invoice not found.")
    if payload.company is not None:
        inv.company = payload.company.strip()
    if payload.plan is not None:
        inv.plan = payload.plan.strip()
    if payload.amount is not None:
        inv.amount = float(payload.amount)
    if payload.tax is not None:
        inv.tax = float(payload.tax)
    if payload.date is not None:
        inv.invoice_date = payload.date.strip()
    if payload.dueDate is not None:
        inv.due_date = payload.dueDate.strip()
    if payload.status is not None:
        inv.status = payload.status.strip()
    if payload.paymentMethod is not None:
        inv.payment_method = payload.paymentMethod.strip()
    if payload.notes is not None:
        inv.notes = payload.notes.strip()

    total = float(inv.amount) + float(inv.tax)
    if payload.paidAmount is not None:
        inv.paid_amount = float(payload.paidAmount)
    elif inv.status == "Paid":
        inv.paid_amount = total

    if payload.outstandingAmount is not None:
        inv.outstanding_amount = float(payload.outstandingAmount)
    elif inv.status == "Paid":
        inv.outstanding_amount = 0.0
    else:
        inv.outstanding_amount = max(0.0, total - float(inv.paid_amount))

    db.commit()
    return {"success": True, "data": _serialize_invoice(inv)}


@router.delete("/invoices/{invoice_id}")
def delete_invoice(
    invoice_id: str,
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    inv = db.get(SaInvoice, invoice_id)
    if not inv:
        raise AppError(status.HTTP_404_NOT_FOUND, "Invoice not found.")
    db.delete(inv)
    db.commit()
    return {"success": True, "id": invoice_id}


@router.get("/credits")
def list_credits(
    _user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(SaCredit).order_by(SaCredit.created_at.desc())).all()
    items = [_serialize_credit(r) for r in rows]
    return {"count": len(items), "data": items}


@router.post("/credits", status_code=status.HTTP_201_CREATED)
def create_credit(
    payload: CreditCreate,
    user: CurrentUser = Depends(require_roles("SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    cr_type = "Deduct" if payload.type.strip().lower() == "deduct" else "Add"
    cr = SaCredit(
        id=f"CR-{secrets.token_hex(4).upper()}",
        company=payload.company.strip(),
        credit_type=cr_type,
        amount=float(payload.amount),
        reason=payload.reason.strip(),
        performed_by=user.email or "Super Admin",
    )
    db.add(cr)
    db.commit()
    return {"success": True, "id": cr.id, "data": _serialize_credit(cr)}
