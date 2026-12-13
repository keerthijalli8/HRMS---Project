"""Add Employee Suspension & Termination schema (employee_restrictions, audit_logs, employees/attendance updates).

Revision ID: 20261211_01
Revises:
Create Date: 2026-12-11
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261211_01"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    if is_pg:
        op.execute("CREATE EXTENSION IF NOT EXISTS btree_gist")
        op.execute(
            """
            DO $$ BEGIN
                CREATE TYPE restriction_type AS ENUM ('SUSPENSION', 'TERMINATION');
            EXCEPTION WHEN duplicate_object THEN NULL; END $$;
            DO $$ BEGIN
                CREATE TYPE restriction_status AS ENUM ('ACTIVE', 'REVOKED', 'COMPLETED');
            EXCEPTION WHEN duplicate_object THEN NULL; END $$;
            DO $$ BEGIN
                CREATE TYPE employment_status AS ENUM ('ACTIVE', 'TERMINATED');
            EXCEPTION WHEN duplicate_object THEN NULL; END $$;
            DO $$ BEGIN
                CREATE TYPE termination_type AS ENUM ('RESIGNATION', 'MISCONDUCT', 'REDUNDANCY', 'CONTRACT_END', 'RETIREMENT');
            EXCEPTION WHEN duplicate_object THEN NULL; END $$;
            """
        )

    # Alter core.employees
    op.add_column(
        "employees",
        sa.Column("employment_status", sa.Text(), nullable=False, server_default="ACTIVE"),
        schema="core",
    )
    op.add_column(
        "employees",
        sa.Column("last_working_date", sa.Date(), nullable=True),
        schema="core",
    )
    op.add_column(
        "employees",
        sa.Column("termination_type", sa.Text(), nullable=True),
        schema="core",
    )
    op.add_column(
        "employees",
        sa.Column("token_version", sa.Integer(), nullable=False, server_default="0"),
        schema="core",
    )

    if is_pg:
        op.create_check_constraint(
            "ck_employees_employment_status",
            "employees",
            "employment_status IN ('ACTIVE', 'TERMINATED')",
            schema="core",
        )
        op.create_check_constraint(
            "ck_employees_termination_type",
            "employees",
            "termination_type IS NULL OR termination_type IN ('RESIGNATION', 'MISCONDUCT', 'REDUNDANCY', 'CONTRACT_END', 'RETIREMENT')",
            schema="core",
        )

    # Alter workforce.attendance_records
    op.add_column(
        "attendance_records",
        sa.Column("day_status", sa.Text(), nullable=True),
        schema="workforce",
    )
    op.add_column(
        "attendance_records",
        sa.Column("payroll_deduction", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        schema="workforce",
    )
    if is_pg:
        op.create_check_constraint(
            "ck_attendance_day_status",
            "attendance_records",
            "day_status IS NULL OR day_status IN ('PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'SUSPENDED', 'LEAVE', 'HOLIDAY', 'WEEKLY_OFF')",
            schema="workforce",
        )

    # Create employee_restrictions
    op.create_table(
        "employee_restrictions",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("employee_id", sa.Text(), sa.ForeignKey("core.employees.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("type", sa.Text(), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=True),
        sa.Column("is_paid", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False, server_default="ACTIVE"),
        sa.Column("created_by", sa.Text(), sa.ForeignKey("core.employees.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("revoked_by", sa.Text(), sa.ForeignKey("core.employees.id", ondelete="SET NULL"), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint("type IN ('SUSPENSION', 'TERMINATION')", name="ck_emp_restr_type"),
        sa.CheckConstraint("status IN ('ACTIVE', 'REVOKED', 'COMPLETED')", name="ck_emp_restr_status"),
        sa.CheckConstraint("end_date IS NULL OR end_date >= start_date", name="ck_emp_restr_date_order"),
        sa.CheckConstraint("length(trim(reason)) >= 10", name="ck_emp_restr_reason_len"),
    )

    op.create_index(
        "idx_employee_restrictions_emp_status_dates",
        "employee_restrictions",
        ["employee_id", "status", "start_date", "end_date"],
    )

    if is_pg:
        op.execute(
            """
            ALTER TABLE employee_restrictions
            ADD CONSTRAINT excl_no_overlapping_active_suspension
            EXCLUDE USING gist (
                employee_id WITH =,
                daterange(start_date, end_date, '[]') WITH &&
            )
            WHERE (status = 'ACTIVE' AND type = 'SUSPENSION')
            """
        )

    # Create audit_logs
    json_type = postgresql.JSONB(astext_type=sa.Text()) if is_pg else sa.JSON()
    op.create_table(
        "audit_logs",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("actor_id", sa.Text(), nullable=False),
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column("entity_type", sa.Text(), nullable=False),
        sa.Column("entity_id", sa.Text(), nullable=False),
        sa.Column("old_value", json_type, nullable=True),
        sa.Column("new_value", json_type, nullable=True),
        sa.Column("ip_address", sa.Text(), nullable=True),
        sa.Column("user_agent", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("idx_audit_logs_entity", "audit_logs", ["entity_type", "entity_id", "created_at"])

    # Create user_sessions for refresh token & termination session revocation
    op.create_table(
        "user_sessions",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("employee_id", sa.Text(), sa.ForeignKey("core.employees.id", ondelete="CASCADE"), nullable=False),
        sa.Column("refresh_token_jti", sa.Text(), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("idx_user_sessions_emp", "user_sessions", ["employee_id", "revoked_at"])


def downgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    op.drop_index("idx_user_sessions_emp", table_name="user_sessions")
    op.drop_table("user_sessions")

    op.drop_index("idx_audit_logs_entity", table_name="audit_logs")
    op.drop_table("audit_logs")

    if is_pg:
        op.execute(
            "ALTER TABLE employee_restrictions DROP CONSTRAINT IF EXISTS excl_no_overlapping_active_suspension"
        )
    op.drop_index("idx_employee_restrictions_emp_status_dates", table_name="employee_restrictions")
    op.drop_table("employee_restrictions")

    if is_pg:
        op.drop_constraint("ck_attendance_day_status", "attendance_records", schema="workforce", type_="check")
    op.drop_column("attendance_records", "payroll_deduction", schema="workforce")
    op.drop_column("attendance_records", "day_status", schema="workforce")

    if is_pg:
        op.drop_constraint("ck_employees_termination_type", "employees", schema="core", type_="check")
        op.drop_constraint("ck_employees_employment_status", "employees", schema="core", type_="check")
    op.drop_column("employees", "token_version", schema="core")
    op.drop_column("employees", "termination_type", schema="core")
    op.drop_column("employees", "last_working_date", schema="core")
    op.drop_column("employees", "employment_status", schema="core")

    if is_pg:
        op.execute(
            """
            DROP TYPE IF EXISTS termination_type;
            DROP TYPE IF EXISTS employment_status;
            DROP TYPE IF EXISTS restriction_status;
            DROP TYPE IF EXISTS restriction_type;
            """
        )
