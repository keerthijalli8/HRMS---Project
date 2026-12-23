"""One-time initial database seeding without overwriting real data."""

from __future__ import annotations

import hashlib
import json
import secrets

from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.core import (
    Announcement,
    BenefitConfig,
    CompanyLicense,
    Department,
    Employee,
    Holiday,
    ItAsset,
    ItSoftware,
    JobPosting,
    OnboardingCandidate,
    Organization,
    PlatformModule,
    Shift,
    SubscriptionPlan,
    TenantRecord,
    UserAccount,
)


def _hash_password(password: str) -> str:
    salt = secrets.token_hex(8)
    digest = hashlib.pbkdf2_hmac("sha512", password.encode("utf-8"), salt.encode("utf-8"), 1000, dklen=64).hex()
    return f"{salt}:{digest}"


def seed_database(db: Session | None = None) -> None:
    """Insert initial reference records only when each target table is empty."""
    own_session = db is None
    session = db or SessionLocal()

    try:
        bind = session.get_bind()
        if bind is not None and bind.dialect.name == "postgresql":
            try:
                existing_rls = session.execute(
                    text("SELECT id FROM security.resolve_login_account('admin@company.in')")
                ).fetchone()
                if existing_rls:
                    return
            except Exception:
                session.rollback()

        emp_count = session.scalar(select(func.count()).select_from(Employee)) or 0
        if emp_count == 0:
            session.add_all(
                [
                    Employee(
                        id="HR-9002",
                        name="Pooja Patel",
                        work_email="hr.admin@company.in",
                        department="Human Resources",
                        designation="HR Admin",
                        role="HR_ADMIN",
                        organization_id="ORG-TECHNOMOLD",
                        work_mode="office",
                        joining_date="2023-03-15",
                        is_active=1,
                    ),
                    Employee(
                        id="MGR-9003",
                        name="Priya Nair",
                        work_email="priya.nair@company.in",
                        department="Engineering",
                        designation="Engineering Manager",
                        role="MANAGER",
                        organization_id="ORG-TECHNOMOLD",
                        work_mode="hybrid",
                        joining_date="2022-06-01",
                        is_active=1,
                    ),
                    Employee(
                        id="EMP-9004",
                        name="Rohan Varma",
                        work_email="rohan.varma@company.in",
                        department="Engineering",
                        designation="Software Engineer",
                        role="EMPLOYEE",
                        organization_id="ORG-TECHNOMOLD",
                        work_mode="office",
                        joining_date="2024-02-01",
                        is_active=1,
                    ),
                ]
            )

        user_count = session.scalar(select(func.count()).select_from(UserAccount)) or 0
        if user_count == 0:
            session.add_all(
                [
                    UserAccount(
                        id="usr-hr-seed",
                        employee_id="HR-9002",
                        email="hr.admin@company.in",
                        password_hash=_hash_password("Admin@123"),
                        role="HR_ADMIN",
                        is_locked=0,
                    ),
                    UserAccount(
                        id="usr-mgr-seed",
                        employee_id="MGR-9003",
                        email="priya.nair@company.in",
                        password_hash=_hash_password("Employee@123"),
                        role="MANAGER",
                        is_locked=0,
                    ),
                    UserAccount(
                        id="usr-emp-seed",
                        employee_id="EMP-9004",
                        email="rohan.varma@company.in",
                        password_hash=_hash_password("Employee@123"),
                        role="EMPLOYEE",
                        is_locked=0,
                    ),
                ]
            )

        session.flush()
        canonical_accounts = [
            ("EMP-1187", "usr-1", "Lokesh Kumar Duba", "lokeshkumarduba123@gmail.com", "Engineering", "Frontend Developer", "EMPLOYEE", "Duba@2003"),
            ("MGR-1042", "usr-2", "Priya Nair", "priya.nair@company.in", "Engineering", "Engineering Manager", "MANAGER", "Employee@123"),
            ("HR-1001", "usr-3", "Rohit Verma", "hr.admin@company.in", "Human Resources", "HR Operations Lead", "HR_ADMIN", "Admin@123"),
            ("SA-1001", "usr-sa-1", "Super Admin", "sa@company.in", "Platform Operations", "Platform Super Administrator", "SUPER_ADMIN", "Super@123"),
            ("ADM-1001", "usr-adm-1", "Organization Admin", "admin@company.in", "Administration", "Organization Administrator", "ADMIN", "Admin@123"),
            ("IT-1001", "usr-it-1", "IT Administrator", "itadmin@company.in", "IT Infrastructure", "IT Systems Lead", "IT_ADMIN", "ITAdmin@123"),
            ("HR-1002", "usr-hr-2", "HR Manager", "hr@company.in", "Human Resources", "HR Lead", "HR", "HR@123"),
            ("MGR-1043", "usr-mgr-2", "Department Manager", "manager@company.in", "Engineering", "Engineering Manager", "MANAGER", "Manager@123"),
            ("TL-1001", "usr-tl-1", "Team Lead", "tl@company.in", "Engineering", "Tech Lead", "TEAM_LEAD", "TL@123"),
            ("EMP-1002", "usr-emp-2", "Employee User", "employee@company.in", "Engineering", "Software Engineer", "EMPLOYEE", "Employee@123"),
        ]
        for emp_id, usr_id, emp_name, emp_email, emp_dept, emp_desig, emp_role, emp_pwd in canonical_accounts:
            existing_emp = session.get(Employee, emp_id) or session.scalars(
                select(Employee).where(func.lower(Employee.work_email) == emp_email.lower())
            ).first()
            if not existing_emp:
                session.add(
                    Employee(
                        id=emp_id,
                        name=emp_name,
                        work_email=emp_email,
                        department=emp_dept,
                        designation=emp_desig,
                        role=emp_role,
                        organization_id="ORG-TECHNOMOLD",
                        work_mode="office",
                        joining_date="2024-01-15",
                        is_active=1,
                    )
                )
            elif existing_emp.organization_id is None:
                existing_emp.organization_id = "ORG-TECHNOMOLD"
            existing_usr = (
                session.get(UserAccount, usr_id)
                or session.scalars(
                    select(UserAccount).where(func.lower(func.trim(UserAccount.email)) == emp_email.lower())
                ).first()
                or session.scalars(
                    select(UserAccount).where(
                        UserAccount.employee_id == (existing_emp.id if existing_emp else emp_id)
                    )
                ).first()
            )
            if not existing_usr:
                target_emp_id = existing_emp.id if existing_emp else emp_id
                session.add(
                    UserAccount(
                        id=usr_id,
                        employee_id=target_emp_id,
                        email=emp_email,
                        password_hash=_hash_password(emp_pwd),
                        role=emp_role,
                        is_locked=0,
                    )
                )
            elif not (existing_usr.password_hash or "").strip():
                existing_usr.password_hash = _hash_password(emp_pwd)

        dept_count = session.scalar(select(func.count()).select_from(Department)) or 0
        if dept_count == 0:
            session.add_all(
                [
                    Department(
                        id="DEPT-ENG",
                        name="Engineering",
                        code="ENG",
                        head_name="Priya Nair",
                        description="Product & Platform Engineering",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                    Department(
                        id="DEPT-HR",
                        name="Human Resources",
                        code="HR",
                        head_name="Pooja Patel",
                        description="People Operations & Compliance",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                    Department(
                        id="DEPT-FIN",
                        name="Finance & Accounts",
                        code="FIN",
                        head_name="Kavita Rao",
                        description="Payroll, Audit & Statutory Finance",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                ]
            )

        holiday_count = session.scalar(select(func.count()).select_from(Holiday)) or 0
        if holiday_count == 0:
            session.add_all(
                [
                    Holiday(
                        id="HOL-2026-01",
                        title="Republic Day",
                        holiday_date="2026-01-26",
                        category="National",
                        location="All Locations",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                    Holiday(
                        id="HOL-2026-02",
                        title="Holi (Festival of Colors)",
                        holiday_date="2026-03-04",
                        category="Festival",
                        location="All Locations",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                    Holiday(
                        id="HOL-2026-03",
                        title="Independence Day",
                        holiday_date="2026-08-15",
                        category="National",
                        location="All Locations",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                    Holiday(
                        id="HOL-2026-04",
                        title="Gandhi Jayanti",
                        holiday_date="2026-10-02",
                        category="National",
                        location="All Locations",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                    Holiday(
                        id="HOL-2026-05",
                        title="Diwali Festival",
                        holiday_date="2026-11-08",
                        category="Festival",
                        location="All Locations",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                ]
            )

        existing_org = session.get(Organization, "ORG-TECHNOMOLD")
        if not existing_org:
            org_count = session.scalar(select(func.count()).select_from(Organization)) or 0
            if org_count == 0:
                session.add(
                    Organization(
                        id="ORG-TECHNOMOLD",
                        tenant_id="TEN-TECHNOMOLD",
                        name="Technomold IT Solutions",
                    tagline="Enterprise IT Services",
                    domain="technomold.in",
                    plan_name="Enterprise",
                    status="ACTIVE",
                    theme_json=json.dumps({"accent": "#0f766e", "defaultTheme": "light"}),
                    config_json=json.dumps(
                        {
                            "workingDays": ["Mon", "Tue", "Wed", "Thu", "Fri"],
                            "shiftStart": "09:30",
                            "shiftEnd": "18:30",
                            "timezone": "Asia/Kolkata",
                        }
                    ),
                )
            )
        elif existing_org.tenant_id is None:
            existing_org.tenant_id = "TEN-TECHNOMOLD"

        job_count = session.scalar(select(func.count()).select_from(JobPosting)) or 0
        if job_count == 0:
            session.add_all(
                [
                    JobPosting(
                        id="JOB-2026-01",
                        title="Full Stack Software Engineer",
                        department="Engineering",
                        location="Hyderabad",
                        employment_type="Full-Time",
                        openings=2,
                        status="OPEN",
                        tenant_id="TEN-TECHNOMOLD",
                        created_by="SYSTEM",
                    ),
                    JobPosting(
                        id="JOB-2026-02",
                        title="Senior UI/UX Designer",
                        department="Product & Design",
                        location="Bengaluru",
                        employment_type="Full-Time",
                        openings=1,
                        status="OPEN",
                        tenant_id="TEN-TECHNOMOLD",
                        created_by="SYSTEM",
                    ),
                ]
            )

        tenant_count = session.scalar(select(func.count()).select_from(TenantRecord)) or 0
        if tenant_count == 0:
            session.add(
                TenantRecord(
                    id="TEN-TECHNOMOLD",
                    name="Technomold IT Solutions",
                    domain="technomold.in",
                    plan_name="Enterprise",
                    status="Active",
                    employees_count=50,
                    theme_json=json.dumps({"accent": "#0f766e", "mode": "light"}),
                    modules_json=json.dumps({"attendance": True, "leave": True, "payroll": True}),
                )
            )

        shift_count = session.scalar(select(func.count()).select_from(Shift)) or 0
        if shift_count == 0:
            session.add_all(
                [
                    Shift(
                        id="SHF-GEN",
                        name="General / Day Shift",
                        code="GEN",
                        start_time="09:30",
                        end_time="18:30",
                        grace_minutes=15,
                        work_mode="Office",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                    Shift(
                        id="SHF-MRN",
                        name="Morning Shift",
                        code="MRN",
                        start_time="06:00",
                        end_time="15:00",
                        grace_minutes=15,
                        work_mode="Office",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                    Shift(
                        id="SHF-EVE",
                        name="Evening Shift",
                        code="EVE",
                        start_time="14:00",
                        end_time="23:00",
                        grace_minutes=15,
                        work_mode="Hybrid",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                ]
            )

        benefits_count = session.scalar(select(func.count()).select_from(BenefitConfig)) or 0
        if benefits_count == 0:
            session.add(
                BenefitConfig(
                    company_id="NEX-IND",
                    tenant_id="TEN-TECHNOMOLD",
                    active_keys_json=json.dumps(
                        [
                            "basic_salary",
                            "hra",
                            "conveyance_allowance",
                            "medical_allowance",
                            "special_allowance",
                            "pf_employee",
                            "professional_tax",
                            "tds",
                        ]
                    ),
                    updated_by="SYSTEM",
                )
            )
        else:
            existing_benefit = session.get(BenefitConfig, "NEX-IND")
            if existing_benefit and existing_benefit.tenant_id is None:
                existing_benefit.tenant_id = "TEN-TECHNOMOLD"

        ann_count = session.scalar(select(func.count()).select_from(Announcement)) or 0
        if ann_count == 0:
            session.add(
                Announcement(
                    id="ANN-2026-01",
                    title="Welcome to Technomold HRMS Portal",
                    message="All attendance punches, leave requests, payroll runs, and documents sync directly with PostgreSQL.",
                    audience="ALL",
                    priority="Important",
                    category="Company Updates",
                    status="Published",
                    tenant_id="TEN-TECHNOMOLD",
                    created_by="SA-1001",
                )
            )

        onb_count = session.scalar(select(func.count()).select_from(OnboardingCandidate)) or 0
        if onb_count == 0:
            session.add(
                OnboardingCandidate(
                    id="ONB-2026-01",
                    tenant_id="TEN-TECHNOMOLD",
                    name="Aarav Mehta",
                    email="aarav.mehta@company.in",
                    role_title="Backend Engineer",
                    department="Engineering",
                    status="Documents Pending",
                    round1_status="Pending",
                    round2_status="Pending",
                    joining_date="2026-12-15",
                )
            )

        asset_count = session.scalar(select(func.count()).select_from(ItAsset)) or 0
        if asset_count == 0:
            session.add_all(
                [
                    ItAsset(
                        id="AST-1001",
                        asset_tag="TM-LPT-001",
                        name="MacBook Pro 14 M3",
                        category="Laptop",
                        serial_number="C02X1234ABCD",
                        assigned_to_id="EMP-1187",
                        assigned_to_name="Lokesh Kumar",
                        status="assigned",
                        location="Hyderabad",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                    ItAsset(
                        id="AST-1002",
                        asset_tag="TM-LPT-002",
                        name="ThinkPad X1 Carbon Gen 11",
                        category="Laptop",
                        serial_number="PF4X9876WXYZ",
                        status="available",
                        location="Hyderabad",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                ]
            )

        sw_count = session.scalar(select(func.count()).select_from(ItSoftware)) or 0
        if sw_count == 0:
            session.add_all(
                [
                    ItSoftware(
                        id="SW-M365",
                        name="Microsoft 365 Business",
                        vendor="Microsoft",
                        total_seats=100,
                        used_seats=54,
                        renewal_date="2027-03-31",
                        status="active",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                    ItSoftware(
                        id="SW-FIGMA",
                        name="Figma Organization",
                        vendor="Figma",
                        total_seats=25,
                        used_seats=14,
                        renewal_date="2027-01-15",
                        status="active",
                        tenant_id="TEN-TECHNOMOLD",
                    ),
                ]
            )

        plan_count = session.scalar(select(func.count()).select_from(SubscriptionPlan)) or 0
        if plan_count == 0:
            session.add_all(
                [
                    SubscriptionPlan(
                        id="PLN-STARTER",
                        name="Starter",
                        tier="Starter",
                        price=99,
                        annual_price=999,
                        branches=1,
                        storage_gb=5,
                        status="Active",
                        description="Essential HR tools for small teams.",
                        features_json=json.dumps(["Dashboard", "Employee Management", "Attendance", "Leave Management"]),
                    ),
                    SubscriptionPlan(
                        id="PLN-PRO",
                        name="Professional",
                        tier="Professional",
                        price=199,
                        annual_price=1999,
                        branches=5,
                        storage_gb=50,
                        status="Active",
                        description="Advanced HR tools for growing businesses.",
                        features_json=json.dumps(["Dashboard", "Employee Management", "Payroll", "Attendance", "Leave Management", "Performance", "Document Management"]),
                    ),
                    SubscriptionPlan(
                        id="PLN-ENT",
                        name="Enterprise",
                        tier="Enterprise",
                        price=349,
                        annual_price=3499,
                        branches=25,
                        storage_gb=250,
                        status="Active",
                        description="Complete HR management with advanced access.",
                        features_json=json.dumps(["Dashboard", "Employee Management", "Payroll", "Attendance", "Leave Management", "Recruitment", "Performance", "Reports & Analytics", "Document Management", "API Access", "Audit Logs"]),
                    ),
                ]
            )

        lic_count = session.scalar(select(func.count()).select_from(CompanyLicense)) or 0
        if lic_count == 0:
            session.add(
                CompanyLicense(
                    id="LIC-TECH-001",
                    license_key="TMHR-TECH-2026-IND1-0001",
                    tenant_id="TEN-TECH-001",
                    company="Technomold IT Solutions",
                    plan_name="Enterprise",
                    status="Active",
                    issued_at="2026-01-01",
                    expires_at="2028-12-31",
                )
            )

        mod_count = session.scalar(select(func.count()).select_from(PlatformModule)) or 0
        if mod_count == 0:
            session.add_all(
                [
                    PlatformModule(id="MOD-1", name="Employee Management", description="Employee records and profiles", category="Core HR", status=1),
                    PlatformModule(id="MOD-2", name="Payroll", description="Salary and payroll processing", category="Finance", status=1),
                    PlatformModule(id="MOD-3", name="Attendance", description="Attendance and shift tracking", category="Workforce", status=1),
                    PlatformModule(id="MOD-4", name="Leave Management", description="Leave requests and approvals", category="Workforce", status=1),
                    PlatformModule(id="MOD-5", name="Recruitment", description="Hiring and applicant tracking", category="Talent", status=1),
                    PlatformModule(id="MOD-6", name="Performance", description="Employee performance reviews", category="Talent", status=1),
                    PlatformModule(id="MOD-7", name="Reports & Analytics", description="HR reports and business insights", category="Analytics", status=1),
                    PlatformModule(id="MOD-8", name="Document Management", description="Employee documents and records", category="Core HR", status=1),
                    PlatformModule(id="MOD-9", name="Audit Logs", description="System activities and security audit trail", category="Security", status=1),
                ]
            )

        session.commit()
    except IntegrityError:
        # Safe for concurrent startup against a shared PostgreSQL database.
        session.rollback()
    except Exception:
        session.rollback()
        raise
    finally:
        if own_session:
            session.close()
