"""Payroll runs, employee payslips, LOP deductions, and statutory benefits endpoints."""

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
from app.core.security import (
    AppError,
    CurrentUser,
    authenticate,
    get_leave_accessible_employee_ids,
    require_verified_tenant_context,
)
from app.deps import require_permission
from app.models.core import BenefitConfig, LopRecord, PayrollRun, PayslipRecord

router = APIRouter(tags=["Payroll, LOP & Benefits"])


def _payroll_employee_ids(db: Session, user: CurrentUser) -> set[str]:
    """Resolve payroll visibility from verified tenant/team scope."""
    return set(get_leave_accessible_employee_ids(db, user) or [])


def _require_payroll_employee(db: Session, user: CurrentUser, employee_id: str) -> str:
    employee_id = employee_id.strip()
    if employee_id not in _payroll_employee_ids(db, user):
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee is outside the authorized payroll scope.")
    return employee_id


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


class PayrollRunCreate(BaseModel):
    payPeriod: str = Field(..., min_length=3)
    status: str = "processed"
    employeeCount: int = 0
    totalGross: float = 0.0
    totalDeductions: float = 0.0
    totalNet: float = 0.0


class PayrollRunUpdate(BaseModel):
    status: str = Field(..., min_length=3)


class PayslipCreate(BaseModel):
    payrollRunId: str | None = None
    employeeId: str = Field(..., min_length=1)
    employeeName: str | None = None
    payPeriod: str = Field(..., min_length=3)
    grossSalary: float = 0.0
    totalDeductions: float = 0.0
    netSalary: float = 0.0
    status: str = "Processed"
    breakdown: dict[str, Any] | None = None


class LopCreate(BaseModel):
    employeeId: str = Field(..., min_length=1)
    employeeName: str | None = None
    department: str | None = None
    payrollMonth: str = Field(..., min_length=3)
    fromDate: str = Field(..., min_length=8)
    toDate: str = Field(..., min_length=8)
    days: float = 1.0
    lopType: str = "Full Day"
    reason: str | None = None
    deductionAmount: float = 0.0


class LopUpdate(BaseModel):
    status: str = Field(..., min_length=3)


class BenefitsUpdate(BaseModel):
    companyId: str = "NEX-IND"
    activeKeys: list[str]


def _serialize_run(r: PayrollRun) -> dict[str, Any]:
    return {
        "id": r.id,
        "payPeriod": r.pay_period,
        "pay_period": r.pay_period,
        "status": r.status,
        "employeeCount": r.employee_count,
        "employee_count": r.employee_count,
        "totalGross": r.total_gross,
        "total_gross": r.total_gross,
        "totalDeductions": r.total_deductions,
        "total_deductions": r.total_deductions,
        "totalNet": r.total_net,
        "total_net": r.total_net,
        "createdAt": r.created_at,
        "created_at": r.created_at,
    }


def _serialize_payslip(p: PayslipRecord) -> dict[str, Any]:
    return {
        "id": p.id,
        "payrollRunId": p.payroll_run_id,
        "employeeId": p.employee_id,
        "employeeName": p.employee_name or p.employee_id,
        "payPeriod": p.pay_period,
        "grossSalary": p.gross_salary,
        "totalDeductions": p.total_deductions,
        "netSalary": p.net_salary,
        "status": p.status,
        "breakdown": json.loads(p.breakdown_json or "{}"),
        "createdAt": p.created_at,
    }


def _serialize_lop(l: LopRecord) -> dict[str, Any]:
    return {
        "id": l.id,
        "employeeId": l.employee_id,
        "employeeName": l.employee_name or l.employee_id,
        "department": l.department or "Engineering",
        "payrollMonth": l.payroll_month,
        "fromDate": l.from_date,
        "toDate": l.to_date,
        "days": l.days,
        "lopType": l.lop_type,
        "reason": l.reason or "",
        "deductionAmount": l.deduction_amount,
        "status": l.status,
        "reviewedBy": l.reviewed_by,
        "createdAt": l.created_at,
    }


@router.get("/payroll/runs")
def list_payroll_runs(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    accessible_ids = _payroll_employee_ids(db, user)
    linked_run_ids = select(PayslipRecord.payroll_run_id).where(
        PayslipRecord.employee_id.in_(accessible_ids),
        PayslipRecord.payroll_run_id.is_not(None),
    )
    stmt = select(PayrollRun).where(PayrollRun.id.in_(linked_run_ids))
    rows = db.scalars(stmt.order_by(PayrollRun.created_at.desc())).all()
    items = [_serialize_run(r) for r in rows]
    return {"count": len(items), "data": items}


@router.patch("/payroll/runs/{run_id}")
def update_payroll_run(
    run_id: str,
    payload: PayrollRunUpdate,
    user: CurrentUser = Depends(require_permission("Payroll", "Process Payroll")),
    db: Session = Depends(get_db),
):
    accessible_ids = _payroll_employee_ids(db, user)
    linked = db.scalar(
        select(PayslipRecord.id).where(
            PayslipRecord.payroll_run_id == run_id,
            PayslipRecord.employee_id.in_(accessible_ids),
        )
    )
    run = db.get(PayrollRun, run_id)
    if not run or not linked:
        raise AppError(status.HTTP_404_NOT_FOUND, "Payroll run not found.")
    run.status = payload.status.strip()
    db.commit()
    return {"success": True, "id": run.id, "data": _serialize_run(run)}


@router.post("/payroll/runs", status_code=status.HTTP_201_CREATED)
def create_payroll_run(
    payload: PayrollRunCreate,
    _user: CurrentUser = Depends(require_permission("Payroll", "Process Payroll")),
    db: Session = Depends(get_db),
):
    run = PayrollRun(
        id=f"RUN_{secrets.token_hex(4)}",
        pay_period=payload.payPeriod.strip(),
        status=payload.status.strip(),
        employee_count=payload.employeeCount,
        total_gross=payload.totalGross,
        total_deductions=payload.totalDeductions,
        total_net=payload.totalNet,
    )
    db.add(run)
    db.commit()
    return {"success": True, "id": run.id, "data": _serialize_run(run)}


@router.get("/payroll/payslips")
def list_payslips(
    employeeId: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    accessible_ids = _payroll_employee_ids(db, user)
    stmt = select(PayslipRecord).where(PayslipRecord.employee_id.in_(accessible_ids))
    if employeeId:
        target_id = _require_payroll_employee(db, user, employeeId)
        stmt = stmt.where(PayslipRecord.employee_id == target_id)
    rows = db.scalars(stmt.order_by(PayslipRecord.created_at.desc())).all()
    items = [_serialize_payslip(p) for p in rows]
    return {"count": len(items), "data": items}


@router.post("/payroll/payslips", status_code=status.HTTP_201_CREATED)
def create_payslip(
    payload: PayslipCreate,
    user: CurrentUser = Depends(require_permission("Payroll", "Generate Payslips")),
    db: Session = Depends(get_db),
):
    employee_id = _require_payroll_employee(db, user, payload.employeeId)
    slip = PayslipRecord(
        id=f"SLP_{secrets.token_hex(4)}",
        payroll_run_id=payload.payrollRunId,
        employee_id=employee_id,
        employee_name=payload.employeeName,
        pay_period=payload.payPeriod.strip(),
        gross_salary=payload.grossSalary,
        total_deductions=payload.totalDeductions,
        net_salary=payload.netSalary,
        status=payload.status.strip(),
        breakdown_json=json.dumps(payload.breakdown or {}),
    )
    db.add(slip)
    db.commit()
    return {"success": True, "id": slip.id, "data": _serialize_payslip(slip)}


@router.get("/payroll/lop")
def list_lop_records(user: CurrentUser = Depends(authenticate), db: Session = Depends(get_db)):
    stmt = select(LopRecord).where(LopRecord.employee_id.in_(_payroll_employee_ids(db, user)))
    rows = db.scalars(stmt.order_by(LopRecord.created_at.desc())).all()
    items = [_serialize_lop(l) for l in rows]
    return {"count": len(items), "data": items}


@router.post("/payroll/lop", status_code=status.HTTP_201_CREATED)
def create_lop_record(
    payload: LopCreate,
    user: CurrentUser = Depends(require_permission("Payroll", "Edit Salary Details")),
    db: Session = Depends(get_db),
):
    employee_id = _require_payroll_employee(db, user, payload.employeeId)
    rec = LopRecord(
        id=f"LOP_{secrets.token_hex(4)}",
        employee_id=employee_id,
        employee_name=payload.employeeName,
        department=payload.department,
        payroll_month=payload.payrollMonth.strip(),
        from_date=payload.fromDate.strip(),
        to_date=payload.toDate.strip(),
        days=payload.days,
        lop_type=payload.lopType.strip(),
        reason=payload.reason,
        deduction_amount=payload.deductionAmount,
        status="Pending",
    )
    db.add(rec)
    db.commit()
    return {"success": True, "id": rec.id, "data": _serialize_lop(rec)}


@router.patch("/payroll/lop/{lop_id}")
def review_lop_record(
    lop_id: str,
    payload: LopUpdate,
    user: CurrentUser = Depends(require_permission("Payroll", "Edit Salary Details")),
    db: Session = Depends(get_db),
):
    rec = db.get(LopRecord, lop_id)
    if not rec:
        raise AppError(status.HTTP_404_NOT_FOUND, "LOP record not found.")
    if rec.employee_id not in _payroll_employee_ids(db, user):
        raise AppError(status.HTTP_404_NOT_FOUND, "LOP record not found.")
    rec.status = payload.status.strip().title()
    rec.reviewed_by = user.employee_id
    db.commit()
    return {"success": True, "data": _serialize_lop(rec)}


@router.get("/benefits")
def get_benefits_config(
    companyId: str = Query(default="NEX-IND"),
    _user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    cfg = db.get(BenefitConfig, companyId.strip())
    return {
        "success": True,
        "companyId": companyId.strip(),
        "activeKeys": json.loads(cfg.active_keys_json) if cfg else [],
    }


@router.put("/benefits")
def save_benefits_config(
    payload: BenefitsUpdate,
    user: CurrentUser = Depends(require_permission("Payroll", "Manage Salary Structures")),
    db: Session = Depends(get_db),
):
    cid = payload.companyId.strip() or "NEX-IND"
    cfg = db.get(BenefitConfig, cid)
    now_str = _now_iso()
    if cfg:
        cfg.active_keys_json = json.dumps(payload.activeKeys)
        cfg.updated_by = user.employee_id
        cfg.updated_at = now_str
    else:
        db.add(
            BenefitConfig(
                company_id=cid,
                active_keys_json=json.dumps(payload.activeKeys),
                updated_by=user.employee_id,
                updated_at=now_str,
            )
        )
    db.commit()
    return {"success": True, "companyId": cid, "activeKeys": payload.activeKeys}
