"""Core HRMS SQLAlchemy ORM models matching existing PostgreSQL tables plus Step 1 modules."""

from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utc_now_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


class Employee(Base):
    __tablename__ = "employees"
    __table_args__ = (
        Index("idx_employees_organization_id", "organization_id"),
        {"schema": "core"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    work_email: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    department: Mapped[str] = mapped_column(Text, nullable=False)
    designation: Mapped[str] = mapped_column(Text, nullable=False)
    role: Mapped[str] = mapped_column(Text, nullable=False, default="EMPLOYEE")
    is_active: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    face_enrolled: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    enrollment_status: Mapped[str] = mapped_column(Text, nullable=False, default="NONE")
    profile_thumbnail_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    phone: Mapped[str | None] = mapped_column(Text, nullable=True)
    work_mode: Mapped[str] = mapped_column(Text, nullable=False, default="office")
    joining_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    profile_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    employment_status: Mapped[str] = mapped_column(Text, nullable=False, default="ACTIVE")
    last_working_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    termination_type: Mapped[str | None] = mapped_column(Text, nullable=True)
    token_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    organization_id: Mapped[str | None] = mapped_column(
        String,
        ForeignKey("core.organizations.id"),
        nullable=True,
    )
    organization: Mapped["Organization | None"] = relationship(
        "Organization",
        back_populates="employees",
    )

class UserAccount(Base):
    __tablename__ = "users"
    __table_args__ = {"schema": "core"}

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("core.employees.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    email: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    role: Mapped[str] = mapped_column(Text, nullable=False, default="EMPLOYEE")
    face_login_policy: Mapped[str] = mapped_column(Text, nullable=False, default="OPTIONAL")
    failed_face_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_locked: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    locked_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default=utc_now_str,
        server_default=text("CURRENT_TIMESTAMP"),
    )

class Department(Base):
    __tablename__ = "departments"
    __table_args__ = {"schema": "core"}

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    code: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    head_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Active")
    manager_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class AttendanceRecord(Base):
    __tablename__ = "attendance_records"
    __table_args__ = (
        Index("idx_attendance_emp_date", "employee_id", "work_date"),
        {"schema": "workforce"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False)
    work_date: Mapped[str] = mapped_column(Text, nullable=False)
    check_in: Mapped[str | None] = mapped_column(Text, nullable=True)
    check_out: Mapped[str | None] = mapped_column(Text, nullable=True)
    work_mode: Mapped[str] = mapped_column(Text, nullable=False, default="office")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Present")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    break_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    breaks_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    location_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    check_in_location_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    check_out_location_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    day_status: Mapped[str | None] = mapped_column(Text, nullable=True)
    payroll_deduction: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class LeaveRequest(Base):
    __tablename__ = "leave_requests"
    __table_args__ = (
        Index("idx_leave_emp_status", "employee_id", "status"),
        {"schema": "workforce"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False)
    leave_type: Mapped[str] = mapped_column(Text, nullable=False)
    start_date: Mapped[str] = mapped_column(Text, nullable=False)
    end_date: Mapped[str] = mapped_column(Text, nullable=False)
    days: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending")
    reviewed_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    review_comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class Announcement(Base):
    __tablename__ = "announcements"
    __table_args__ = {"schema": "workforce"}

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    audience: Mapped[str] = mapped_column(Text, nullable=False, default="ALL")
    priority: Mapped[str] = mapped_column(Text, nullable=False, default="normal")
    category: Mapped[str] = mapped_column(Text, nullable=False, default="General")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Published")
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    publish_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    expires_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    meta_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class Holiday(Base):
    __tablename__ = "holidays"
    __table_args__ = {"schema": "workforce"}

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    holiday_date: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(Text, nullable=False, default="Public")
    location: Mapped[str] = mapped_column(Text, nullable=False, default="All Locations")
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    department: Mapped[str | None] = mapped_column(Text, nullable=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class PayrollRun(Base):
    __tablename__ = "payroll_runs"
    __table_args__ = (
        Index("idx_payroll_runs_tenant_period", "tenant_id", "pay_period"),
        {"schema": "payroll"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    organization_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    pay_period: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Draft")
    employee_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_gross: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_deductions: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_net: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_employer_contributions: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    policy_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    submitted_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    submitted_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    approved_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    approved_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    approval_comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    rejected_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    rejected_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    locked_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    locked_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    unlocked_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    unlocked_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    unlock_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    paid_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    paid_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    updated_at: Mapped[str | None] = mapped_column(Text, nullable=True)


class DashboardState(Base):
    __tablename__ = "dashboard_state"
    __table_args__ = (Index("idx_dashboard_state_dash", "dashboard"),)

    store_key: Mapped[str] = mapped_column(Text, primary_key=True)
    dashboard: Mapped[str] = mapped_column(Text, nullable=False, default="shared")
    value_text: Mapped[str] = mapped_column(Text, nullable=False)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    updated_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class EmployeeAccessAction(Base):
    __tablename__ = "employee_access_actions"
    __table_args__ = (
        CheckConstraint(
            "action_type IN ('TEMPORARY_SUSPENSION', 'PERMANENT_TERMINATION')",
            name="ck_access_action_type",
        ),
        CheckConstraint("length(trim(reason)) > 0", name="ck_access_action_reason"),
        CheckConstraint(
            "record_status IN ('CONFIRMED', 'CANCELLED', 'REINSTATED', 'REVERSED')",
            name="ck_access_action_record_status",
        ),
        CheckConstraint(
            "(action_type = 'TEMPORARY_SUSPENSION' AND end_date IS NOT NULL AND end_date >= start_date)"
            " OR (action_type = 'PERMANENT_TERMINATION' AND end_date IS NULL)",
            name="ck_access_action_dates",
        ),
        Index("idx_access_actions_employee", "employee_id"),
        Index("idx_access_actions_status", "record_status"),
        Index("idx_access_actions_dates", "employee_id", "start_date", "end_date"),
        Index("idx_access_actions_type", "action_type"),
        {"schema": "operations"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(
        Text, ForeignKey("core.employees.id", ondelete="RESTRICT"), nullable=False
    )
    action_type: Mapped[str] = mapped_column(Text, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
    start_date: Mapped[str] = mapped_column(Text, nullable=False)
    end_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    original_end_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    record_status: Mapped[str] = mapped_column(Text, nullable=False, default="CONFIRMED")
    previous_active_status: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_by: Mapped[str] = mapped_column(Text, nullable=False)
    created_by_role: Mapped[str] = mapped_column(Text, nullable=False)
    updated_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class EmployeeAccessRequest(Base):
    __tablename__ = "employee_access_requests"
    __table_args__ = (
        CheckConstraint(
            "request_type IN ('CANCELLATION', 'EARLY_REINSTATEMENT', 'EXTENSION', 'TERMINATION_REVERSAL', 'APPEAL')",
            name="ck_access_req_type",
        ),
        CheckConstraint("length(trim(reason)) > 0", name="ck_access_req_reason"),
        CheckConstraint(
            "approval_status IN ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN')",
            name="ck_access_req_status",
        ),
        CheckConstraint(
            "request_type <> 'EXTENSION' OR requested_end_date IS NOT NULL",
            name="ck_access_req_extension",
        ),
        CheckConstraint(
            "approval_status NOT IN ('APPROVED', 'REJECTED') OR "
            "(reviewed_by IS NOT NULL AND reviewed_by <> requested_by AND reviewed_at IS NOT NULL "
            "AND review_reason IS NOT NULL AND length(trim(review_reason)) > 0)",
            name="ck_access_req_review",
        ),
        Index("idx_access_requests_action", "action_id"),
        Index("idx_access_requests_status", "approval_status"),
        Index("idx_access_requests_creator", "requested_by"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    action_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("operations.employee_access_actions.id", ondelete="RESTRICT"),
        nullable=False,
    )
    request_type: Mapped[str] = mapped_column(Text, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
    requested_end_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    approval_status: Mapped[str] = mapped_column(Text, nullable=False, default="PENDING")
    requested_by: Mapped[str] = mapped_column(Text, nullable=False)
    requested_by_role: Mapped[str] = mapped_column(Text, nullable=False)
    reviewed_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_by_role: Mapped[str | None] = mapped_column(Text, nullable=True)
    review_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


# ============================================================
# STEP 1 NEW DASHBOARD MODULE TABLES (ORG, BRANDING, HR CONFIG, RECRUITMENT, OFFBOARDING)
# ============================================================


class Organization(Base):
    __tablename__ = "organizations"
    __table_args__ = {"schema": "core"}

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    tagline: Mapped[str] = mapped_column(Text, nullable=False)
    tenant_id: Mapped[str | None] = mapped_column(
        String,
        ForeignKey("core.tenants.id"),
        unique=True,
        nullable=True,
    )
    domain: Mapped[str | None] = mapped_column(Text, nullable=True)
    plan_name: Mapped[str] = mapped_column(Text, nullable=False, default="Enterprise")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="ACTIVE")
    theme_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    config_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    tenant: Mapped["TenantRecord | None"] = relationship(
        "TenantRecord",
        back_populates="organization",
        uselist=False,
    )
    employees: Mapped[list["Employee"]] = relationship(
        "Employee",
        back_populates="organization",
    )


class TenantBranch(Base):
    __tablename__ = "branches"
    __table_args__ = (
        Index("idx_branches_tenant", "tenant_id"),
        Index("uq_branches_tenant_code", "tenant_id", "code", unique=True),
        {"schema": "core"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str] = mapped_column(Text, ForeignKey("core.tenants.id", ondelete="CASCADE"), nullable=False)
    organization_id: Mapped[str | None] = mapped_column(Text, ForeignKey("core.organizations.id", ondelete="SET NULL"), nullable=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    code: Mapped[str] = mapped_column(Text, nullable=False)
    city: Mapped[str] = mapped_column(Text, nullable=False, default="")
    address: Mapped[str] = mapped_column(Text, nullable=False, default="")
    email: Mapped[str] = mapped_column(Text, nullable=False, default="")
    phone: Mapped[str] = mapped_column(Text, nullable=False, default="")
    manager: Mapped[str] = mapped_column(Text, nullable=False, default="")
    employees: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Active")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)

class JobPosting(Base):
    __tablename__ = "job_postings"
    __table_args__ = {"schema": "talent"}

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    department: Mapped[str] = mapped_column(Text, nullable=False)
    location: Mapped[str] = mapped_column(Text, nullable=False, default="Hyderabad")
    employment_type: Mapped[str] = mapped_column(Text, nullable=False, default="Full-Time")
    openings: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    experience: Mapped[str | None] = mapped_column(Text, nullable=True)
    work_mode: Mapped[str | None] = mapped_column(Text, nullable=True)
    salary_range: Mapped[str | None] = mapped_column(Text, nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    eligibility_criteria: Mapped[str | None] = mapped_column(Text, nullable=True)
    requirements: Mapped[str | None] = mapped_column(Text, nullable=True)
    application_deadline: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="OPEN")
    created_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class JobApplicant(Base):
    __tablename__ = "job_applicants"
    __table_args__ = (
        Index("idx_applicants_job", "job_id"),
        {"schema": "talent"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    job_id: Mapped[str] = mapped_column(
        Text, ForeignKey("talent.job_postings.id", ondelete="CASCADE"), nullable=False
    )
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    full_name: Mapped[str] = mapped_column(Text, nullable=False)
    email: Mapped[str] = mapped_column(Text, nullable=False)
    phone: Mapped[str | None] = mapped_column(Text, nullable=True)
    role_title: Mapped[str | None] = mapped_column(Text, nullable=True)
    rating: Mapped[str | None] = mapped_column(Text, nullable=True)
    expected_ctc: Mapped[str | None] = mapped_column(Text, nullable=True)
    experience: Mapped[str | None] = mapped_column(Text, nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    references_info: Mapped[str | None] = mapped_column(Text, nullable=True)
    resume_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    resume_file_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    resume_mime_type: Mapped[str | None] = mapped_column(Text, nullable=True)
    resume_data_base64: Mapped[str | None] = mapped_column(Text, nullable=True)
    cover_letter_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    cover_letter_file_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    cover_letter_mime_type: Mapped[str | None] = mapped_column(Text, nullable=True)
    cover_letter_data_base64: Mapped[str | None] = mapped_column(Text, nullable=True)
    interviews_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    feedback_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    stage: Mapped[str] = mapped_column(Text, nullable=False, default="Applied")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class OffboardingRecord(Base):
    __tablename__ = "offboarding_records"
    __table_args__ = (
        Index("idx_offboarding_emp", "employee_id"),
        {"schema": "talent"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(
        Text, ForeignKey("core.employees.id", ondelete="RESTRICT"), nullable=False
    )
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    employee_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    role_title: Mapped[str | None] = mapped_column(Text, nullable=True)
    department: Mapped[str | None] = mapped_column(Text, nullable=True)
    exit_type: Mapped[str] = mapped_column(Text, nullable=False, default="RESIGNATION")
    resignation_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_working_day: Mapped[str] = mapped_column(Text, nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    clearance_status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending Approval")
    checklist_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    initiated_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class UserSetting(Base):
    __tablename__ = "user_settings"
    __table_args__ = {"schema": "core"}

    employee_id: Mapped[str] = mapped_column(Text, primary_key=True)
    settings_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class RolePermission(Base):
    __tablename__ = "role_permissions"
    __table_args__ = {"schema": "core"}

    role_key: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    permissions_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    updated_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)

class TenantRecord(Base):
    __tablename__ = "tenants"
    __table_args__ = {"schema": "core"}

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    domain: Mapped[str | None] = mapped_column(Text, nullable=True)
    plan_name: Mapped[str] = mapped_column(Text, nullable=False, default="Enterprise")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Active")
    employees_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    theme_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    modules_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    organization: Mapped["Organization | None"] = relationship(
        "Organization",
        back_populates="tenant",
        uselist=False,
    )


class Shift(Base):
    __tablename__ = "shifts"
    __table_args__ = {"schema": "workforce"}

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    code: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    start_time: Mapped[str] = mapped_column(Text, nullable=False)
    end_time: Mapped[str] = mapped_column(Text, nullable=False)
    grace_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=15)
    work_mode: Mapped[str] = mapped_column(Text, nullable=False, default="Office")
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    is_active: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class ShiftAssignment(Base):
    __tablename__ = "shift_assignments"
    __table_args__ = (
        Index("idx_shift_assign_emp", "employee_id"),
        {"schema": "workforce"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False)
    shift_id: Mapped[str] = mapped_column(
        Text, ForeignKey("workforce.shifts.id", ondelete="CASCADE"), nullable=False
    )
    effective_date: Mapped[str] = mapped_column(Text, nullable=False)
    assigned_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class AttendanceRegularization(Base):
    __tablename__ = "attendance_regularizations"
    __table_args__ = (
        Index("idx_att_reg_emp_status", "employee_id", "status"),
        {"schema": "workforce"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False)
    work_date: Mapped[str] = mapped_column(Text, nullable=False)
    issue_type: Mapped[str] = mapped_column(Text, nullable=False)
    corrected_check_in: Mapped[str | None] = mapped_column(Text, nullable=True)
    corrected_check_out: Mapped[str | None] = mapped_column(Text, nullable=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending")
    reviewed_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    review_comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class ShiftSwapRequest(Base):
    __tablename__ = "shift_swap_requests"
    __table_args__ = (
        Index("idx_shift_swap_emp_status", "employee_id", "status"),
        {"schema": "workforce"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    employee_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    requester_role: Mapped[str | None] = mapped_column(Text, nullable=True)
    target_date: Mapped[str] = mapped_column(Text, nullable=False)
    current_shift: Mapped[str | None] = mapped_column(Text, nullable=True)
    requested_shift: Mapped[str] = mapped_column(Text, nullable=False)
    swap_with_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    swap_with_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending")
    reviewed_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    review_comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    applied_on: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


# ============================================================
# STEP 3: TASKS, NOTIFICATIONS, SUPPORT TICKETS, AUDIT LOGS
# ============================================================


class TaskItem(Base):
    __tablename__ = "tasks"
    __table_args__ = (Index("idx_tasks_assignee", "assignee_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    assignee_id: Mapped[str] = mapped_column(Text, nullable=False)
    assignee_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    assigned_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    assigned_by_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    priority: Mapped[str] = mapped_column(Text, nullable=False, default="Medium")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="To do")
    progress: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    due_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    waiting_for_manager: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    checklist_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    comments_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    time_logs_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    meta_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class NotificationItem(Base):
    __tablename__ = "notifications"
    __table_args__ = (Index("idx_notif_emp_read", "employee_id", "is_read"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False, default="all")
    category: Mapped[str] = mapped_column(Text, nullable=False, default="system")
    icon: Mapped[str] = mapped_column(Text, nullable=False, default="bell")
    title: Mapped[str] = mapped_column(Text, nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    is_read: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    meta_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class NotificationReadState(Base):
    __tablename__ = "notification_reads"
    __table_args__ = (
        Index("idx_notif_read_emp", "employee_id", "notification_id", unique=True),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    notification_id: Mapped[str] = mapped_column(Text, nullable=False)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False)
    is_read: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_dismissed: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class SupportTicket(Base):
    __tablename__ = "support_tickets"
    __table_args__ = (Index("idx_tickets_emp", "employee_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    employee_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(Text, nullable=False, default="General")
    subject: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    priority: Mapped[str] = mapped_column(Text, nullable=False, default="Normal")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Open")
    assigned_to: Mapped[str] = mapped_column(Text, nullable=False, default="HR Triage Queue")
    rating: Mapped[int | None] = mapped_column(Integer, nullable=True)
    messages_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    history_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    escalation_level: Mapped[str] = mapped_column(Text, nullable=False, default="None")
    escalation_reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class AuditEvent(Base):
    __tablename__ = "audit_events"
    __table_args__ = (Index("idx_audit_actor", "actor_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    actor_id: Mapped[str] = mapped_column(Text, nullable=False)
    actor_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(Text, nullable=False, default="Data changes")
    action: Mapped[str] = mapped_column(Text, nullable=False)
    module: Mapped[str] = mapped_column(Text, nullable=False, default="General")
    entity_type: Mapped[str | None] = mapped_column(Text, nullable=True)
    entity_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    details_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


# ============================================================
# STEP 4: PAYROLL, LOP, BENEFITS, PERFORMANCE, DOCUMENTS, ONBOARDING
# ============================================================


class PayslipRecord(Base):
    __tablename__ = "payslips"
    __table_args__ = (
        Index("idx_payslip_emp_period", "employee_id", "pay_period"),
        {"schema": "payroll"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    payroll_run_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    salary_structure_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False)
    employee_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    pay_period: Mapped[str] = mapped_column(Text, nullable=False)
    gross_salary: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_deductions: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    net_salary: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Processed")
    breakdown_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class LopRecord(Base):
    __tablename__ = "lop_records"
    __table_args__ = (
        Index("idx_lop_emp_month", "employee_id", "payroll_month"),
        {"schema": "payroll"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    employee_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    department: Mapped[str | None] = mapped_column(Text, nullable=True)
    payroll_month: Mapped[str] = mapped_column(Text, nullable=False)
    from_date: Mapped[str] = mapped_column(Text, nullable=False)
    to_date: Mapped[str] = mapped_column(Text, nullable=False)
    days: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    lop_type: Mapped[str] = mapped_column(Text, nullable=False, default="Full Day")
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    daily_rate: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    deduction_amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending")
    reviewed_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    approved_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    updated_at: Mapped[str | None] = mapped_column(Text, nullable=True)


class BenefitConfig(Base):
    __tablename__ = "benefit_configs"
    __table_args__ = {"schema": "payroll"}

    company_id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    active_keys_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    updated_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class SalaryStructure(Base):
    __tablename__ = "salary_structures"
    __table_args__ = (
        Index("idx_salary_struct_tenant_emp", "tenant_id", "employee_id"),
        Index("idx_salary_struct_emp_status", "employee_id", "status"),
        {"schema": "payroll"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    organization_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    department: Mapped[str | None] = mapped_column(Text, nullable=True)
    location: Mapped[str | None] = mapped_column(Text, nullable=True)
    grade: Mapped[str | None] = mapped_column(Text, nullable=True)
    effective_from: Mapped[str] = mapped_column(Text, nullable=False)
    effective_to: Mapped[str | None] = mapped_column(Text, nullable=True)

    annual_ctc: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    monthly_ctc: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    basic_salary: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    hra: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    da: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    special_allowance: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    conveyance_allowance: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    medical_allowance: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    other_allowances: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    gross_salary: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))

    employee_pf: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    employer_pf: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    gratuity: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    insurance: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    professional_tax: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    tds: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    other_deductions: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    net_salary: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))

    pf_applicable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    pt_applicable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    pf_on_actual: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Active")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class PayrollRunItem(Base):
    __tablename__ = "payroll_run_items"
    __table_args__ = (
        Index("idx_payroll_run_items_run_emp", "payroll_run_id", "employee_id"),
        {"schema": "payroll"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    payroll_run_id: Mapped[str] = mapped_column(
        Text, ForeignKey("payroll.payroll_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    tenant_id: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    employee_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    department: Mapped[str | None] = mapped_column(Text, nullable=True)
    salary_structure_id: Mapped[str | None] = mapped_column(Text, nullable=True)

    basic_salary: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    hra: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    da: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    special_allowance: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    conveyance_allowance: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    medical_allowance: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    other_allowances: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    gross_salary: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))

    lop_days: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False, default=Decimal("0.00"))
    lop_deduction: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    bonus_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    benefit_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    reimbursement_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))

    employee_pf: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    employer_pf: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    gratuity: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    insurance: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    professional_tax: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    tds: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    other_deductions: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    total_deductions: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    employer_contributions: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    net_salary: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))

    breakdown_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    warnings_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Calculated")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class EmployeeBenefitAssignment(Base):
    __tablename__ = "employee_benefit_assignments"
    __table_args__ = (
        Index("idx_emp_benefit_tenant_emp", "tenant_id", "employee_id"),
        {"schema": "payroll"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    benefit_key: Mapped[str] = mapped_column(Text, nullable=False)
    benefit_name: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(Text, nullable=False, default="Benefit")
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    is_taxable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    effective_from: Mapped[str] = mapped_column(Text, nullable=False)
    effective_to: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Active")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    assigned_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class BonusBatch(Base):
    __tablename__ = "bonus_batches"
    __table_args__ = (
        Index("idx_bonus_batches_tenant_cycle", "tenant_id", "pay_cycle"),
        {"schema": "payroll"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    bonus_type: Mapped[str] = mapped_column(Text, nullable=False, default="Performance")
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    pay_cycle: Mapped[str] = mapped_column(Text, nullable=False)
    amount_mode: Mapped[str] = mapped_column(Text, nullable=False, default="fixed")
    fixed_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    payment_timing: Mapped[str] = mapped_column(Text, nullable=False, default="payroll")
    payment_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    total_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    total_tds: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    total_net: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Draft")
    payroll_run_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    review_comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class BonusItem(Base):
    __tablename__ = "bonus_items"
    __table_args__ = (
        Index("idx_bonus_items_batch_emp", "batch_id", "employee_id"),
        {"schema": "payroll"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    batch_id: Mapped[str] = mapped_column(
        Text, ForeignKey("payroll.bonus_batches.id", ondelete="CASCADE"), nullable=False, index=True
    )
    tenant_id: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    employee_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    department: Mapped[str | None] = mapped_column(Text, nullable=True)
    basic_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    tds_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    net_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class Reimbursement(Base):
    __tablename__ = "reimbursements"
    __table_args__ = (
        Index("idx_reimb_tenant_emp", "tenant_id", "employee_id"),
        {"schema": "payroll"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    employee_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    department: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(Text, nullable=False, default="General")
    title: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    expense_date: Mapped[str] = mapped_column(Text, nullable=False)
    pay_period: Mapped[str | None] = mapped_column(Text, nullable=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    currency: Mapped[str] = mapped_column(Text, nullable=False, default="INR")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending HR")
    include_in_payroll: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    payroll_run_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    manager_reviewed_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    manager_reviewed_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    hr_reviewed_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    hr_reviewed_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    paid_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    payment_reference: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class ReimbursementAttachment(Base):
    __tablename__ = "reimbursement_attachments"
    __table_args__ = (
        Index("idx_reimb_att_reimb_id", "reimbursement_id"),
        {"schema": "payroll"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    reimbursement_id: Mapped[str] = mapped_column(
        Text, ForeignKey("payroll.reimbursements.id", ondelete="CASCADE"), nullable=False
    )
    tenant_id: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    file_name: Mapped[str] = mapped_column(Text, nullable=False)
    mime_type: Mapped[str | None] = mapped_column(Text, nullable=True)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    data_base64: Mapped[str | None] = mapped_column(Text, nullable=True)
    uploaded_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class PerformanceReview(Base):
    __tablename__ = "performance_reviews"
    __table_args__ = (
        Index("idx_perf_emp_cycle", "employee_id", "cycle"),
        {"schema": "talent"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    employee_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    department: Mapped[str | None] = mapped_column(Text, nullable=True)
    cycle: Mapped[str] = mapped_column(Text, nullable=False, default="Q3 FY27")
    overall_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    rating: Mapped[str] = mapped_column(Text, nullable=False, default="Meets Expectations")
    goals_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    feedback_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    self_review_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Active")
    reviewed_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class PerformanceKpi(Base):
    __tablename__ = "performance_kpis"
    __table_args__ = (
        Index("idx_performance_kpis_employee_period", "employee_id", "evaluation_period"),
        CheckConstraint("target_value > 0", name="ck_performance_kpis_target_positive"),
        CheckConstraint("actual_value >= 0", name="ck_performance_kpis_actual_nonnegative"),
        {"schema": "talent"},
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("core.employees.id", ondelete="CASCADE"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    target_value: Mapped[float] = mapped_column(Float, nullable=False)
    actual_value: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    unit: Mapped[str] = mapped_column(Text, nullable=False, default="")
    evaluation_period: Mapped[str] = mapped_column(Text, nullable=False)
    due_date: Mapped[str] = mapped_column(Text, nullable=False)
    created_by: Mapped[str] = mapped_column(
        Text,
        ForeignKey("core.employees.id", ondelete="RESTRICT"),
        nullable=False,
    )
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class EmployeeDocument(Base):
    __tablename__ = "employee_documents"
    __table_args__ = (Index("idx_emp_docs_emp", "employee_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    employee_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(Text, nullable=False, default="Personal")
    file_size: Mapped[str] = mapped_column(Text, nullable=False, default="1.0 MB")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending verification")
    expiry_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    uploaded_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    meta_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class OnboardingCandidate(Base):
    __tablename__ = "onboarding_candidates"
    __table_args__ = {"schema": "talent"}

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    email: Mapped[str] = mapped_column(Text, nullable=False)
    role_title: Mapped[str] = mapped_column(Text, nullable=False, default="Employee")
    department: Mapped[str] = mapped_column(Text, nullable=False, default="Engineering")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Documents Pending")
    round1_status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending")
    round2_status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending")
    joining_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    documents_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    offer_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


# ============================================================
# STEP 5: IT ASSETS & SOFTWARE INVENTORY
# ============================================================


class ItAsset(Base):
    __tablename__ = "it_assets"
    __table_args__ = {"schema": "it_assets"}

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    asset_tag: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(Text, nullable=False, default="Laptop")
    serial_number: Mapped[str | None] = mapped_column(Text, nullable=True)
    assigned_to_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    assigned_to_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="available")
    location: Mapped[str] = mapped_column(Text, nullable=False, default="Hyderabad")
    meta_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class ItSoftware(Base):
    __tablename__ = "it_software"
    __table_args__ = {"schema": "it_assets"}

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    vendor: Mapped[str] = mapped_column(Text, nullable=False, default="Enterprise")
    total_seats: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    used_seats: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    renewal_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="active")
    meta_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


# ============================================================
# STEP 6: BILLING, PLANS, LICENSES & MODULES
# ============================================================


class SaInvoice(Base):
    __tablename__ = "sa_invoices"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    company: Mapped[str] = mapped_column(Text, nullable=False)
    plan: Mapped[str] = mapped_column(Text, nullable=False, default="Starter")
    amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    tax: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    invoice_date: Mapped[str] = mapped_column(Text, nullable=False)
    due_date: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending")
    payment_method: Mapped[str] = mapped_column(Text, nullable=False, default="")
    paid_amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    outstanding_amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    subscription_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    license_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    organization_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    billing_cycle: Mapped[str] = mapped_column(Text, nullable=False, default="Monthly")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class SaCredit(Base):
    __tablename__ = "sa_credits"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    company: Mapped[str] = mapped_column(Text, nullable=False)
    credit_type: Mapped[str] = mapped_column(Text, nullable=False, default="Add")
    amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    performed_by: Mapped[str] = mapped_column(Text, nullable=False, default="Organization Admin")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class SubscriptionPlan(Base):
    __tablename__ = "subscription_plans"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    tier: Mapped[str] = mapped_column(Text, nullable=False, default="Starter")
    price: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    annual_price: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    branches: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    storage_gb: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Active")
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    features_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    dashboard_modules_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    custom_features_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    employee_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=50)
    trial_days: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    display_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_archived: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    archived_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class CompanyLicense(Base):
    __tablename__ = "company_licenses"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    license_key: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    organization_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    company: Mapped[str] = mapped_column(Text, nullable=False)
    assigned_admin_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    assigned_admin_email: Mapped[str | None] = mapped_column(Text, nullable=True)
    assigned_admin_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    plan_name: Mapped[str] = mapped_column(Text, nullable=False, default="Starter")
    license_type: Mapped[str] = mapped_column(Text, nullable=False, default="Standard")
    allowed_employee_count: Mapped[int] = mapped_column(Integer, nullable=False, default=50)
    allowed_modules_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    validity_days: Mapped[int] = mapped_column(Integer, nullable=False, default=365)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Active")
    assignment_status: Mapped[str] = mapped_column(Text, nullable=False, default="Unassigned")
    subscription_status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending")
    consumed_by_subscription_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    consumed_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    revoked_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    revoked_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    issued_at: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    meta_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_by: Mapped[str] = mapped_column(Text, nullable=False, default="Organization Admin")
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class OrganizationSubscription(Base):
    __tablename__ = "organization_subscriptions"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    organization_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    company: Mapped[str] = mapped_column(Text, nullable=False)
    admin_user_id: Mapped[str] = mapped_column(Text, nullable=False)
    admin_email: Mapped[str] = mapped_column(Text, nullable=False, default="")
    plan_id: Mapped[str] = mapped_column(Text, ForeignKey("subscription_plans.id"), nullable=False)
    plan_name: Mapped[str] = mapped_column(Text, nullable=False)
    billing_cycle: Mapped[str] = mapped_column(Text, nullable=False, default="Monthly")
    unit_price: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    tax_amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    currency: Mapped[str] = mapped_column(Text, nullable=False, default="INR")
    employee_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=50)
    modules_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    features_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    license_id: Mapped[str] = mapped_column(Text, ForeignKey("company_licenses.id"), nullable=False)
    license_key_masked: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending")
    payment_status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending")
    start_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    expiry_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    next_renewal_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    invoice_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class SubscriptionPayment(Base):
    __tablename__ = "subscription_payments"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    subscription_id: Mapped[str] = mapped_column(
        Text, ForeignKey("organization_subscriptions.id", ondelete="CASCADE"), nullable=False
    )
    organization_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    company: Mapped[str] = mapped_column(Text, nullable=False)
    license_id: Mapped[str] = mapped_column(Text, nullable=False)
    plan_id: Mapped[str] = mapped_column(Text, nullable=False)
    plan_name: Mapped[str] = mapped_column(Text, nullable=False)
    billing_cycle: Mapped[str] = mapped_column(Text, nullable=False, default="Monthly")
    subtotal_amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    tax_amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    currency: Mapped[str] = mapped_column(Text, nullable=False, default="INR")
    gateway: Mapped[str] = mapped_column(Text, nullable=False, default="unconfigured")
    gateway_order_id: Mapped[str | None] = mapped_column(Text, unique=True, nullable=True)
    gateway_payment_id: Mapped[str | None] = mapped_column(Text, unique=True, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending")
    failure_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    invoice_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    verified_at: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[str] = mapped_column(Text, nullable=False)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class PlatformModule(Base):
    __tablename__ = "platform_modules"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    category: Mapped[str] = mapped_column(Text, nullable=False, default="Core HR")
    status: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class SubscriptionRequest(Base):
    __tablename__ = "subscription_requests"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    company: Mapped[str] = mapped_column(Text, nullable=False)
    contact_person: Mapped[str] = mapped_column(Text, nullable=False)
    email: Mapped[str] = mapped_column(Text, nullable=False)
    phone: Mapped[str] = mapped_column(Text, nullable=False, default="")
    address: Mapped[str] = mapped_column(Text, nullable=False, default="")
    employees_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    plan_name: Mapped[str] = mapped_column(Text, nullable=False, default="Starter")
    billing_cycle: Mapped[str] = mapped_column(Text, nullable=False, default="Annual")
    per_employee_rate: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    license_key: Mapped[str | None] = mapped_column(Text, nullable=True)
    license_tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending")
    submitted_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


# ============================================================
# STEP 7: ADMIN INTEGRATIONS & APPROVAL WORKFLOWS
# ============================================================


class OrgIntegration(Base):
    __tablename__ = "organization_integrations"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(Text, nullable=False, default="Communication")
    provider: Mapped[str] = mapped_column(Text, nullable=False, default="Custom Third-Party Application")
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    connection_status: Mapped[str] = mapped_column(Text, nullable=False, default="Disconnected")
    sync_status: Mapped[str] = mapped_column(Text, nullable=False, default="Not configured")
    last_sync: Mapped[str | None] = mapped_column(Text, nullable=True)
    approval_status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending approval")
    credentials_configured: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_active: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    endpoint: Mapped[str] = mapped_column(Text, nullable=False, default="")
    auth_method: Mapped[str] = mapped_column(Text, nullable=False, default="API Key")
    frequency: Mapped[str] = mapped_column(Text, nullable=False, default="Daily")
    direction: Mapped[str] = mapped_column(Text, nullable=False, default="Outbound")
    meta_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class ApprovalWorkflow(Base):
    __tablename__ = "approval_workflows"
    __table_args__ = (Index("idx_workflows_tenant_kind", "tenant_id", "kind"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str] = mapped_column(Text, nullable=False, default="org-001")
    kind: Mapped[str] = mapped_column(Text, nullable=False, default="workflows")
    name: Mapped[str] = mapped_column(Text, nullable=False, default="")
    payload_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


# ============================================================
# STEP 8: WORKSPACE PROJECTS, MEETINGS & TIMESHEETS
# ============================================================


class WorkspaceProject(Base):
    __tablename__ = "workspace_projects"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    code: Mapped[str] = mapped_column(Text, nullable=False, default="PRJ")
    name: Mapped[str] = mapped_column(Text, nullable=False)
    department: Mapped[str] = mapped_column(Text, nullable=False, default="Engineering")
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    lead_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    lead_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    priority: Mapped[str] = mapped_column(Text, nullable=False, default="Medium")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="On Track")
    health: Mapped[str] = mapped_column(Text, nullable=False, default="on-track")
    progress: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    start_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    target_date: Mapped[str | None] = mapped_column(Text, nullable=True)
    members_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    milestones_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    blockers_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    meta_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class WorkspaceMeeting(Base):
    __tablename__ = "workspace_meetings"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    meeting_type: Mapped[str] = mapped_column(Text, nullable=False, default="Team sync")
    meeting_date: Mapped[str] = mapped_column(Text, nullable=False)
    start_time: Mapped[str] = mapped_column(Text, nullable=False, default="10:00 AM")
    end_time: Mapped[str] = mapped_column(Text, nullable=False, default="11:00 AM")
    location: Mapped[str] = mapped_column(Text, nullable=False, default="")
    link: Mapped[str] = mapped_column(Text, nullable=False, default="")
    agenda: Mapped[str] = mapped_column(Text, nullable=False, default="")
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Upcoming")
    organizer_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    organizer_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    attendees_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    meta_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


class TimesheetEntry(Base):
    __tablename__ = "timesheet_entries"
    __table_args__ = (Index("idx_timesheet_emp_week", "employee_id", "week_start"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    employee_id: Mapped[str] = mapped_column(Text, nullable=False)
    tenant_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    employee_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    department: Mapped[str | None] = mapped_column(Text, nullable=True)
    week_start: Mapped[str] = mapped_column(Text, nullable=False)
    week_end: Mapped[str] = mapped_column(Text, nullable=False)
    total_hours: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    entries_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Pending")
    reviewed_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    review_comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, default=utc_now_str)


# ============================================================
# EMPLOYEE SUSPENSION & TERMINATION MODULE MODELS
# ============================================================


def _utc_now_dt() -> datetime:
    return datetime.now(timezone.utc)


class EmployeeRestriction(Base):
    __tablename__ = "employee_restrictions"
    __table_args__ = (
        CheckConstraint("type IN ('SUSPENSION', 'TERMINATION')", name="ck_emp_restr_type"),
        CheckConstraint("status IN ('ACTIVE', 'REVOKED', 'COMPLETED')", name="ck_emp_restr_status"),
        CheckConstraint("end_date IS NULL OR end_date >= start_date", name="ck_emp_restr_date_order"),
        CheckConstraint("length(trim(reason)) >= 10", name="ck_emp_restr_reason_len"),
        Index("idx_employee_restrictions_emp_status_dates", "employee_id", "status", "start_date", "end_date"),
    )

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        primary_key=True,
        autoincrement=True,
    )
    employee_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("core.employees.id", ondelete="RESTRICT"),
        nullable=False,
    )
    type: Mapped[str] = mapped_column(Text, nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_paid: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="ACTIVE")
    created_by: Mapped[str] = mapped_column(
        Text,
        ForeignKey("core.employees.id", ondelete="RESTRICT"),
        nullable=False,
    )
    revoked_by: Mapped[str | None] = mapped_column(
        Text,
        ForeignKey("core.employees.id", ondelete="SET NULL"),
        nullable=True,
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now_dt,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now_dt,
        onupdate=_utc_now_dt,
        server_default=func.now(),
    )


class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (Index("idx_audit_logs_entity", "entity_type", "entity_id", "created_at"),)

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        primary_key=True,
        autoincrement=True,
    )
    actor_id: Mapped[str] = mapped_column(Text, nullable=False)
    action: Mapped[str] = mapped_column(Text, nullable=False)
    entity_type: Mapped[str] = mapped_column(Text, nullable=False)
    entity_id: Mapped[str] = mapped_column(Text, nullable=False)
    old_value: Mapped[dict[str, Any] | None] = mapped_column(
        JSON().with_variant(postgresql.JSONB(astext_type=Text()), "postgresql"),
        nullable=True,
    )
    new_value: Mapped[dict[str, Any] | None] = mapped_column(
        JSON().with_variant(postgresql.JSONB(astext_type=Text()), "postgresql"),
        nullable=True,
    )
    ip_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    user_agent: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now_dt,
        server_default=func.now(),
    )


class UserSession(Base):
    __tablename__ = "user_sessions"
    __table_args__ = (Index("idx_user_sessions_emp", "employee_id", "revoked_at"),)

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        primary_key=True,
        autoincrement=True,
    )
    employee_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("core.employees.id", ondelete="CASCADE"),
        nullable=False,
    )
    refresh_token_jti: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now_dt,
        server_default=func.now(),
    )
