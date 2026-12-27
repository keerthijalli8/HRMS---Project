"""Opt-in, idempotent local demo seed for Phase 4 SalaryStructure records.

Usage (local development ONLY — never runs automatically in production):
    backend\\.venv\\Scripts\\python.exe -m app.db.seed_payroll_demo
"""

from __future__ import annotations

import secrets
from decimal import Decimal

from sqlalchemy import select

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.core import Employee, Organization, SalaryStructure
from app.services.payroll_service import compute_salary_structure_from_ctc, now_iso


def seed_local_salary_structures(tenant_id: str = "TEN-TECHNOMOLD", default_annual_ctc: Decimal = Decimal("900000.00")) -> int:
    """Create active SalaryStructure rows for active employees in tenant_id who lack one."""
    if settings.env.lower() == "production":
        raise RuntimeError("Refusing to run demo payroll seed in production.")

    created = 0
    with SessionLocal() as db:
        employees = db.scalars(
            select(Employee)
            .join(Organization, Employee.organization_id == Organization.id)
            .where(Organization.tenant_id == tenant_id, Employee.is_active == 1)
            .order_by(Employee.id.asc())
        ).all()

        for emp in employees:
            existing = db.scalars(
                select(SalaryStructure).where(
                    SalaryStructure.tenant_id == tenant_id,
                    SalaryStructure.employee_id == emp.id,
                    SalaryStructure.status == "Active",
                )
            ).first()
            if existing:
                continue

            calc = compute_salary_structure_from_ctc(default_annual_ctc)
            now = now_iso()
            db.add(
                SalaryStructure(
                    id=f"SAL_{secrets.token_hex(4)}",
                    tenant_id=tenant_id,
                    organization_id=emp.organization_id,
                    employee_id=emp.id,
                    department=emp.department,
                    location="Hyderabad",
                    grade="L2",
                    effective_from="2026-01-01",
                    status="Active",
                    notes="Seeded for local development payroll testing.",
                    created_by="LOCAL_SEED",
                    updated_by="LOCAL_SEED",
                    created_at=now,
                    updated_at=now,
                    **calc,
                )
            )
            created += 1

        if created:
            db.commit()
    return created


if __name__ == "__main__":
    count = seed_local_salary_structures()
    print(f"Created {count} active salary structure(s) for local tenant TEN-TECHNOMOLD.")
