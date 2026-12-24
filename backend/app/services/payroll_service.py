"""Server-side Decimal payroll calculation engine, lifecycle validation, and audit helper.

Mirrors the existing HRMS policy parameters from frontend/src/modules/hr/utils/payrollCalc.js
without inventing new statutory tax rates.
"""

from __future__ import annotations

import calendar
import json
import secrets
from datetime import date, datetime, timedelta, timezone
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
    "cutoffStartDay": 1,  # 1 = full calendar month; e.g. 26 = 26th prev month -> 25th current month
    "requireAttendanceForConfirmation": True,  # Explicit gate: do not silently assume 0 LOP without attendance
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


def resolve_payroll_cutoff(pay_period: str, policy_overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    """Resolve attendance cutoff window for 'Month YYYY' based on company cutoffStartDay.

    Default (cutoffStartDay=1): full calendar month (1st -> last day of month).
    Example (cutoffStartDay=26): 26th of previous month -> 25th of current month.
    """
    p = {**DEFAULT_POLICY, **(policy_overrides or {})}
    raw_day = int(p.get("cutoffStartDay") or 1)
    cutoff_start_day = max(1, min(28, raw_day))

    text = (pay_period or "").strip()
    dt: datetime | None = None
    for fmt in ("%B %Y", "%b %Y"):
        try:
            dt = datetime.strptime(text, fmt)
            break
        except ValueError:
            continue
    if dt is None:
        return {
            "cutoff_start": None,
            "cutoff_end": None,
            "period_days": int(p.get("lopDivisor") or 30),
            "cutoff_start_day": cutoff_start_day,
            "cutoff_label": text or "Unknown Period",
        }

    year, month = dt.year, dt.month
    if cutoff_start_day == 1:
        start_dt = date(year, month, 1)
        last_day = calendar.monthrange(year, month)[1]
        end_dt = date(year, month, last_day)
    else:
        prev_year = year - 1 if month == 1 else year
        prev_month = 12 if month == 1 else month - 1
        prev_last = calendar.monthrange(prev_year, prev_month)[1]
        start_dt = date(prev_year, prev_month, min(cutoff_start_day, prev_last))
        end_dt = date(year, month, cutoff_start_day - 1)

    period_days = (end_dt - start_dt).days + 1
    return {
        "cutoff_start": start_dt.isoformat(),
        "cutoff_end": end_dt.isoformat(),
        "period_days": period_days,
        "cutoff_start_day": cutoff_start_day,
        "cutoff_label": f"{start_dt.strftime('%d %b %Y')} – {end_dt.strftime('%d %b %Y')}",
    }


def _parse_iso_date(value: Any) -> date | None:
    if not value:
        return None
    text = str(value).strip()[:10]
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def _is_unpaid_leave_type(leave_type: str | None) -> bool:
    norm = (leave_type or "").strip().lower()
    return any(tok in norm for tok in ("unpaid", "lop", "loss of pay", "lwp", "without pay"))


def compute_attendance_summary(
    *,
    cutoff_start: str | None,
    cutoff_end: str | None,
    attendance_records: list[Any],
    approved_leaves: list[Any],
    holiday_dates: set[str],
    explicit_lop_days: Decimal = ZERO,
    joining_date: str | None = None,
    exit_date: str | None = None,
    default_period_days: int = 30,
) -> dict[str, Any]:
    """Derive attendance metrics, eligible payable days, and non-duplicated LOP days."""
    explicit_lop = q2(explicit_lop_days)
    start_dt = _parse_iso_date(cutoff_start)
    end_dt = _parse_iso_date(cutoff_end)

    if not start_dt or not end_dt or end_dt < start_dt:
        eligible = max(ZERO, q2(Decimal(default_period_days) - explicit_lop))
        return {
            "cutoffStart": cutoff_start,
            "cutoffEnd": cutoff_end,
            "periodDays": default_period_days,
            "presentDays": 0.0,
            "absentDays": 0.0,
            "halfDays": 0.0,
            "paidLeaveDays": 0.0,
            "unpaidLeaveDays": 0.0,
            "holidays": 0,
            "weeklyOffs": 0,
            "ineligibleDays": 0,
            "eligiblePayableDays": float(eligible),
            "attendanceRecordCount": len(attendance_records),
            "lopDaysFromAttendance": 0.0,
            "lopDaysFromRecords": float(explicit_lop),
            "effectiveLopDays": float(explicit_lop),
            "warnings": ["NO_ATTENDANCE_RECORDS"] if not attendance_records else [],
        }

    join_dt = _parse_iso_date(joining_date)
    exit_dt = _parse_iso_date(exit_date)

    # Index attendance records by work_date (latest wins if duplicated)
    att_by_date: dict[str, str] = {}
    for rec in attendance_records:
        wd = str(getattr(rec, "work_date", "") or "").strip()[:10]
        if wd:
            att_by_date[wd] = str(getattr(rec, "status", "") or "").strip().lower()

    # Expand approved leaves into date -> unpaid boolean
    leave_by_date: dict[str, bool] = {}
    for lv in approved_leaves:
        lv_start = _parse_iso_date(getattr(lv, "start_date", None))
        lv_end = _parse_iso_date(getattr(lv, "end_date", None))
        if not lv_start or not lv_end:
            continue
        is_unpaid = _is_unpaid_leave_type(getattr(lv, "leave_type", ""))
        cur = max(lv_start, start_dt)
        lim = min(lv_end, end_dt)
        while cur <= lim:
            leave_by_date[cur.isoformat()] = is_unpaid
            cur += timedelta(days=1)

    period_days = (end_dt - start_dt).days + 1
    present_days = ZERO
    absent_days = ZERO
    half_days = ZERO
    paid_leave_days = ZERO
    unpaid_leave_days = ZERO
    holidays = 0
    weekly_offs = 0
    ineligible_days = 0
    lop_from_att = ZERO

    cur = start_dt
    while cur <= end_dt:
        iso = cur.isoformat()
        if (join_dt and cur < join_dt) or (exit_dt and cur > exit_dt):
            ineligible_days += 1
            cur += timedelta(days=1)
            continue

        if iso in holiday_dates:
            holidays += 1
        elif cur.weekday() in (5, 6):
            weekly_offs += 1
        elif iso in leave_by_date:
            if leave_by_date[iso]:
                unpaid_leave_days += Decimal("1")
            else:
                paid_leave_days += Decimal("1")
        elif iso in att_by_date:
            st = att_by_date[iso]
            if "half" in st:
                half_days += Decimal("1")
                present_days += Decimal("0.5")
                lop_from_att += Decimal("0.5")
            elif "absent" in st:
                absent_days += Decimal("1")
                lop_from_att += Decimal("1")
            elif any(tok in st for tok in ("present", "wfh", "remote", "on duty", "late")):
                present_days += Decimal("1")
            elif "leave" in st:
                paid_leave_days += Decimal("1")

        cur += timedelta(days=1)

    derived_lop = q2(unpaid_leave_days + lop_from_att)
    # Prevent duplicate LOP deduction between explicit LopRecord and derived attendance/unpaid leave
    non_dup_lop = max(explicit_lop, derived_lop)
    effective_lop = min(Decimal(period_days), q2(non_dup_lop + Decimal(ineligible_days)))
    eligible_payable = max(ZERO, q2(Decimal(period_days) - effective_lop))

    warnings: list[str] = []
    if len(attendance_records) == 0:
        warnings.append("NO_ATTENDANCE_RECORDS")

    return {
        "cutoffStart": cutoff_start,
        "cutoffEnd": cutoff_end,
        "periodDays": period_days,
        "presentDays": float(q2(present_days)),
        "absentDays": float(q2(absent_days)),
        "halfDays": float(q2(half_days)),
        "paidLeaveDays": float(q2(paid_leave_days)),
        "unpaidLeaveDays": float(q2(unpaid_leave_days)),
        "holidays": holidays,
        "weeklyOffs": weekly_offs,
        "ineligibleDays": ineligible_days,
        "eligiblePayableDays": float(eligible_payable),
        "attendanceRecordCount": len(attendance_records),
        "lopDaysFromAttendance": float(derived_lop),
        "lopDaysFromRecords": float(explicit_lop),
        "effectiveLopDays": float(effective_lop),
        "warnings": warnings,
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
