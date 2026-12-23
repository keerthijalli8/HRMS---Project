"""Server-side Decimal payroll calculation engine, lifecycle validation, and audit helper.

Mirrors the existing HRMS policy parameters from frontend/src/modules/hr/utils/payrollCalc.js
without inventing new statutory tax rates.
"""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from sqlalchemy.orm import Session

from app.models.core import AuditEvent

TWO_DP = Decimal("0.01")
ZERO = Decimal("0.00")

# Exact mirror of existing policy defaults in frontend/src/modules/hr/utils/payrollCalc.js
DEFAULT_POLICY: dict[str, Any] = {
    "basicPercentOfCTC": Decimal("0.50"),
    "hraPercentOfBasic": Decimal("0.40"),
    "conveyance": Decimal("1600.00"),
    "pfRate": Decimal("0.12"),
    "pfWageCeiling": Decimal("15000.00"),
    "gratuityRate": (Decimal("15") / Decimal("26") / Decimal("12")),
    "insuranceAnnual": Decimal("12000.00"),
    "lopDivisor": Decimal("30"),
    "standardDeduction": Decimal("75000.00"),
    "rebateLimitTaxable": Decimal("1200000.00"),
    "cess": Decimal("0.04"),
}

# Allowed PayrollRun state transitions
PAYROLL_ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "Draft": {"Calculated", "Pending Approval"},
    "Calculated": {"Calculated", "Pending Approval", "Rejected"},
    "Pending Approval": {"Approved", "Rejected"},
    "Approved": {"Locked", "Rejected"},
    "Rejected": {"Draft", "Calculated"},
    "Locked": {"Paid", "Approved"},  # Locked -> Approved requires authorized Unlock
    "Paid": set(),  # Terminal immutable state
}

BONUS_APPROVAL_LIMIT = Decimal("500000.00")

BONUS_ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "Draft": {"Pending Approval", "Approved"},
    "Pending Approval": {"Approved", "Rejected"},
    "Approved": {"Paid", "Rejected"},
    "Rejected": {"Draft"},
    "Paid": set(),
}

REIMBURSEMENT_ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "Draft": {"Pending Manager", "Pending HR"},
    "Pending Manager": {"Pending HR", "Approved", "Rejected"},
    "Pending HR": {"Approved", "Rejected"},
    "Approved": {"Paid", "Rejected"},
    "Rejected": {"Draft"},
    "Paid": set(),
}


def q2(value: Any) -> Decimal:
    """Safely convert any numeric input to a 2-decimal-place Decimal."""
    if value is None or value == "":
        return ZERO
    if isinstance(value, Decimal):
        return value.quantize(TWO_DP, rounding=ROUND_HALF_UP)
    return Decimal(str(value)).quantize(TWO_DP, rounding=ROUND_HALF_UP)


def q0(value: Any) -> Decimal:
    """Round to nearest whole currency unit as Decimal with .00 scale."""
    return Decimal(str(value or 0)).quantize(Decimal("1"), rounding=ROUND_HALF_UP).quantize(TWO_DP)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def professional_tax_telangana(monthly_gross: Decimal) -> Decimal:
    """Exact mirror of professionalTaxTelangana in existing payrollCalc.js."""
    if monthly_gross <= Decimal("15000"):
        return ZERO
    if monthly_gross <= Decimal("20000"):
        return Decimal("150.00")
    return Decimal("200.00")


def annual_tax_new_regime(annual_gross: Decimal, policy: dict[str, Any] | None = None) -> Decimal:
    """Exact mirror of annualTaxNewRegime in existing payrollCalc.js."""
    p = {**DEFAULT_POLICY, **(policy or {})}
    taxable = max(ZERO, annual_gross - Decimal(str(p["standardDeduction"])))
    if taxable <= Decimal(str(p["rebateLimitTaxable"])):
        return ZERO

    slabs: list[tuple[Decimal | None, Decimal]] = [
        (Decimal("400000"), Decimal("0")),
        (Decimal("800000"), Decimal("0.05")),
        (Decimal("1200000"), Decimal("0.10")),
        (Decimal("1600000"), Decimal("0.15")),
        (Decimal("2000000"), Decimal("0.20")),
        (Decimal("2400000"), Decimal("0.25")),
        (None, Decimal("0.30")),
    ]
    tax = ZERO
    prev = ZERO
    for upto, rate in slabs:
        if upto is None:
            if taxable > prev:
                tax += (taxable - prev) * rate
            break
        if taxable > prev:
            tax += (min(taxable, upto) - prev) * rate
        prev = upto
    return q0(tax * (Decimal("1") + Decimal(str(p["cess"]))))


def compute_salary_structure_from_ctc(
    annual_ctc: Decimal,
    *,
    pf_applicable: bool = True,
    pt_applicable: bool = True,
    pf_on_actual: bool = False,
    da: Decimal = ZERO,
    medical_allowance: Decimal = ZERO,
    other_allowances: Decimal = ZERO,
    other_deductions: Decimal = ZERO,
    policy_overrides: dict[str, Any] | None = None,
) -> dict[str, Decimal]:
    """Compute monthly salary components from annual CTC using Decimal precision."""
    p = {**DEFAULT_POLICY, **(policy_overrides or {})}
    annual = q2(annual_ctc)
    monthly_ctc = q2(annual / Decimal("12"))
    basic = q0(monthly_ctc * Decimal(str(p["basicPercentOfCTC"])))
    hra = q0(basic * Decimal(str(p["hraPercentOfBasic"])))
    conveyance = q2(p["conveyance"])
    da_amt = q2(da)
    med_amt = q2(medical_allowance)
    other_allow = q2(other_allowances)

    pf_wage = basic if pf_on_actual else min(basic, Decimal(str(p["pfWageCeiling"])))
    employer_pf = q0(pf_wage * Decimal(str(p["pfRate"]))) if pf_applicable else ZERO
    employee_pf = q0(pf_wage * Decimal(str(p["pfRate"]))) if pf_applicable else ZERO
    gratuity = q0(basic * Decimal(str(p["gratuityRate"])))
    insurance = q0(Decimal(str(p["insuranceAnnual"])) / Decimal("12"))

    special_allowance = max(
        ZERO,
        q0(monthly_ctc) - (basic + hra + da_amt + conveyance + med_amt + other_allow + employer_pf + gratuity + insurance),
    )
    gross_salary = q2(basic + hra + da_amt + conveyance + med_amt + other_allow + special_allowance)
    pt = professional_tax_telangana(gross_salary) if pt_applicable else ZERO
    tds = q0(annual_tax_new_regime(gross_salary * Decimal("12"), p) / Decimal("12"))
    other_ded = q2(other_deductions)
    net_salary = max(ZERO, q2(gross_salary - (employee_pf + pt + tds + other_ded)))

    return {
        "annual_ctc": annual,
        "monthly_ctc": monthly_ctc,
        "basic_salary": basic,
        "hra": hra,
        "da": da_amt,
        "conveyance_allowance": conveyance,
        "medical_allowance": med_amt,
        "other_allowances": other_allow,
        "special_allowance": special_allowance,
        "gross_salary": gross_salary,
        "employee_pf": employee_pf,
        "employer_pf": employer_pf,
        "gratuity": gratuity,
        "insurance": insurance,
        "professional_tax": pt,
        "tds": tds,
        "other_deductions": other_ded,
        "net_salary": net_salary,
    }


def compute_employee_payroll_item(
    *,
    basic_salary: Decimal,
    hra: Decimal,
    da: Decimal,
    conveyance_allowance: Decimal,
    medical_allowance: Decimal,
    other_allowances: Decimal,
    special_allowance: Decimal,
    employer_pf: Decimal,
    gratuity: Decimal,
    insurance: Decimal,
    other_deductions: Decimal,
    pf_applicable: bool,
    pt_applicable: bool,
    pf_on_actual: bool,
    lop_days: Decimal,
    bonus_amount: Decimal,
    benefit_amount: Decimal,
    reimbursement_amount: Decimal,
    policy_overrides: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Compute one employee's monthly payroll item server-side with Decimal precision."""
    p = {**DEFAULT_POLICY, **(policy_overrides or {})}
    fixed_gross = q2(
        basic_salary + hra + da + conveyance_allowance + medical_allowance + other_allowances + special_allowance
    )
    bonus = q2(bonus_amount)
    benefit = q2(benefit_amount)
    reimb = q2(reimbursement_amount)
    gross_salary = q2(fixed_gross + bonus + benefit + reimb)

    lop_divisor = Decimal(str(p["lopDivisor"])) or Decimal("30")
    lop_deduction = q0((fixed_gross / lop_divisor) * q2(lop_days)) if lop_days > ZERO else ZERO

    pf_wage = basic_salary if pf_on_actual else min(basic_salary, Decimal(str(p["pfWageCeiling"])))
    employee_pf = q0(pf_wage * Decimal(str(p["pfRate"]))) if pf_applicable else ZERO
    pt = professional_tax_telangana(fixed_gross) if pt_applicable else ZERO

    # Reimbursements are excluded from projected taxable gross unless policy explicitly taxes them
    annual_projected = q2(fixed_gross * Decimal("12") + bonus)
    tds = q0(annual_tax_new_regime(annual_projected, p) / Decimal("12"))
    other_ded = q2(other_deductions)

    total_deductions = q2(lop_deduction + employee_pf + pt + tds + other_ded)
    employer_contributions = q2(employer_pf + gratuity + insurance)
    net_salary = max(ZERO, q2(gross_salary - total_deductions))

    return {
        "fixed_gross": fixed_gross,
        "gross_salary": gross_salary,
        "lop_days": q2(lop_days),
        "lop_deduction": lop_deduction,
        "bonus_amount": bonus,
        "benefit_amount": benefit,
        "reimbursement_amount": reimb,
        "employee_pf": employee_pf,
        "employer_pf": q2(employer_pf),
        "gratuity": q2(gratuity),
        "insurance": q2(insurance),
        "professional_tax": pt,
        "tds": tds,
        "other_deductions": other_ded,
        "total_deductions": total_deductions,
        "employer_contributions": employer_contributions,
        "net_salary": net_salary,
    }


def date_ranges_overlap(start_a: str, end_a: str | None, start_b: str, end_b: str | None) -> bool:
    """Return True if two inclusive ISO date ranges overlap (None means open-ended)."""
    a_end = end_a or "9999-12-31"
    b_end = end_b or "9999-12-31"
    return start_a <= b_end and start_b <= a_end


def record_payroll_audit(
    db: Session,
    *,
    action: str,
    actor_id: str,
    actor_name: str,
    actor_role: str,
    target_id: str,
    target_name: str,
    details: dict[str, Any] | None = None,
) -> None:
    db.add(
        AuditEvent(
            id=f"AUD_{secrets.token_hex(6)}",
            actor_id=actor_id,
            actor_name=actor_name,
            category="Payroll",
            action=action,
            module="Payroll",
            entity_type="Payroll",
            entity_id=target_id,
            summary=f"{action} on {target_name} ({actor_role})",
            details_json=json.dumps({**(details or {}), "actorRole": actor_role, "targetName": target_name}, default=str),
            created_at=now_iso(),
        )
    )
