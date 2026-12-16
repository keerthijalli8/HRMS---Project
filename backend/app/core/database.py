"""SQLAlchemy engine, session factory, and automatic table creation."""

from __future__ import annotations

from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    """Declarative base shared across all HRMS SQLAlchemy ORM models."""
    pass

def build_engine(database_url: str | None = None, db_ssl: bool | None = None):
    target_url = database_url or settings.sqlalchemy_database_url
    use_ssl = settings.db_ssl if db_ssl is None else db_ssl
    connect_args: dict = {}

    if target_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    elif use_ssl:
        connect_args["sslmode"] = "require"

    return create_engine(
        target_url,
        connect_args=connect_args,
        pool_pre_ping=True,
        future=True,
    )


engine = build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _ensure_column(
    conn,
    table_name: str,
    column_name: str,
    column_def: str,
    schema: str | None = None,
) -> None:
    """Safely add new columns to already-existing PostgreSQL or SQLite tables."""
    dialect = conn.dialect.name
    if dialect == "postgresql":
        qualified = f"{schema}.{table_name}" if schema else table_name
        conn.execute(
            text(f"ALTER TABLE IF EXISTS {qualified} ADD COLUMN IF NOT EXISTS {column_name} {column_def}")
        )
        return

    rows = conn.execute(text(f"PRAGMA table_info({table_name})")).fetchall()
    existing_cols = {row[1] for row in rows}
    if column_name not in existing_cols:
        conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {column_name} {column_def}"))


def init_db(target_engine=None) -> None:
    """Create all declared tables, missing columns, and custom partial indexes."""
    import app.models.core  # noqa: F401  Ensure all models are registered on Base.metadata

    active_engine = target_engine or engine
    if active_engine.dialect.name == "postgresql":
        with active_engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS btree_gist"))

    Base.metadata.create_all(bind=active_engine)

    with active_engine.begin() as conn:
        _ensure_column(conn, "employees", "phone", "TEXT", schema="core")
        _ensure_column(conn, "employees", "work_mode", "TEXT NOT NULL DEFAULT 'office'", schema="core")
        _ensure_column(conn, "employees", "joining_date", "TEXT", schema="core")
        _ensure_column(conn, "employees", "profile_json", "TEXT NOT NULL DEFAULT '{}'", schema="core")
        _ensure_column(conn, "employees", "employment_status", "TEXT NOT NULL DEFAULT 'ACTIVE'", schema="core")
        _ensure_column(conn, "employees", "last_working_date", "DATE", schema="core")
        _ensure_column(conn, "employees", "termination_type", "TEXT", schema="core")
        _ensure_column(conn, "employees", "token_version", "INTEGER NOT NULL DEFAULT 0", schema="core")
        _ensure_column(conn, "departments", "status", "TEXT NOT NULL DEFAULT 'Active'")
        _ensure_column(conn, "departments", "manager_id", "TEXT")
        _ensure_column(conn, "attendance_records", "break_minutes", "INTEGER NOT NULL DEFAULT 0", schema="workforce")
        _ensure_column(conn, "attendance_records", "breaks_json", "TEXT NOT NULL DEFAULT '[]'", schema="workforce")
        _ensure_column(conn, "attendance_records", "location_json", "TEXT NOT NULL DEFAULT '{}'", schema="workforce")
        _ensure_column(conn, "attendance_records", "check_in_location_json", "TEXT NOT NULL DEFAULT '{}'", schema="workforce")
        _ensure_column(conn, "attendance_records", "check_out_location_json", "TEXT NOT NULL DEFAULT '{}'", schema="workforce")
        _ensure_column(conn, "attendance_records", "day_status", "TEXT", schema="workforce")
        _ensure_column(conn, "attendance_records", "payroll_deduction", "BOOLEAN NOT NULL DEFAULT FALSE", schema="workforce")
        _ensure_column(conn, "leave_requests", "review_comment", "TEXT")
        _ensure_column(conn, "job_applicants", "role_title", "TEXT")
        _ensure_column(conn, "job_applicants", "rating", "TEXT")
        _ensure_column(conn, "job_applicants", "expected_ctc", "TEXT")
        _ensure_column(conn, "offboarding_records", "employee_name", "TEXT")
        _ensure_column(conn, "offboarding_records", "role_title", "TEXT")
        _ensure_column(conn, "offboarding_records", "department", "TEXT")
        _ensure_column(conn, "offboarding_records", "resignation_date", "TEXT")
        _ensure_column(conn, "offboarding_records", "checklist_json", "TEXT NOT NULL DEFAULT '{}'")
        _ensure_column(conn, "announcements", "category", "TEXT NOT NULL DEFAULT 'General'")
        _ensure_column(conn, "announcements", "status", "TEXT NOT NULL DEFAULT 'Published'")
        _ensure_column(conn, "announcements", "publish_at", "TEXT")
        _ensure_column(conn, "announcements", "expires_at", "TEXT")
        _ensure_column(conn, "announcements", "meta_json", "TEXT NOT NULL DEFAULT '{}'")
        _ensure_column(conn, "company_licenses", "organization_id", "TEXT")
        _ensure_column(conn, "company_licenses", "assigned_admin_id", "TEXT")
        _ensure_column(conn, "company_licenses", "assigned_admin_email", "TEXT")
        _ensure_column(conn, "company_licenses", "assigned_admin_name", "TEXT")
        _ensure_column(conn, "company_licenses", "license_type", "TEXT NOT NULL DEFAULT 'Standard'")
        _ensure_column(conn, "company_licenses", "allowed_employee_count", "INTEGER NOT NULL DEFAULT 50")
        _ensure_column(conn, "company_licenses", "allowed_modules_json", "TEXT NOT NULL DEFAULT '[]'")
        _ensure_column(conn, "company_licenses", "validity_days", "INTEGER NOT NULL DEFAULT 365")
        _ensure_column(conn, "company_licenses", "assignment_status", "TEXT NOT NULL DEFAULT 'Unassigned'")
        _ensure_column(conn, "company_licenses", "subscription_status", "TEXT NOT NULL DEFAULT 'Pending'")
        _ensure_column(conn, "company_licenses", "consumed_by_subscription_id", "TEXT")
        _ensure_column(conn, "company_licenses", "consumed_at", "TEXT")
        _ensure_column(conn, "company_licenses", "revoked_at", "TEXT")
        _ensure_column(conn, "company_licenses", "revoked_reason", "TEXT")
        _ensure_column(conn, "company_licenses", "created_by", "TEXT NOT NULL DEFAULT 'Super Admin'")
        _ensure_column(conn, "company_licenses", "updated_at", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "subscription_plans", "employee_limit", "INTEGER NOT NULL DEFAULT 50")
        _ensure_column(conn, "subscription_plans", "trial_days", "INTEGER NOT NULL DEFAULT 0")
        _ensure_column(conn, "subscription_plans", "display_order", "INTEGER NOT NULL DEFAULT 0")
        _ensure_column(conn, "subscription_plans", "is_archived", "BOOLEAN NOT NULL DEFAULT FALSE")
        _ensure_column(conn, "subscription_plans", "archived_at", "TEXT")
        _ensure_column(conn, "subscription_plans", "updated_at", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "sa_invoices", "subscription_id", "TEXT")
        _ensure_column(conn, "sa_invoices", "license_id", "TEXT")
        _ensure_column(conn, "sa_invoices", "organization_id", "TEXT")
        _ensure_column(conn, "sa_invoices", "billing_cycle", "TEXT NOT NULL DEFAULT 'Monthly'")
        _ensure_column(conn, "holidays", "description", "TEXT")
        _ensure_column(conn, "holidays", "department", "TEXT")

        if conn.dialect.name == "postgresql":
            conn.execute(
                text(
                    """
                    DO $$
                    BEGIN
                        IF NOT EXISTS (
                            SELECT 1 FROM pg_constraint WHERE conname = 'excl_no_overlapping_active_suspension'
                        ) THEN
                            ALTER TABLE employee_restrictions
                            ADD CONSTRAINT excl_no_overlapping_active_suspension
                            EXCLUDE USING gist (
                                employee_id WITH =,
                                daterange(start_date, end_date, '[]') WITH &&
                            )
                            WHERE (status = 'ACTIVE' AND type = 'SUSPENSION');
                        END IF;
                    END
                    $$;
                    """
                )
            )

        conn.execute(
            text(
                """
                CREATE UNIQUE INDEX IF NOT EXISTS idx_access_pending_request
                ON employee_access_requests(action_id, request_type)
                WHERE approval_status = 'PENDING'
                """
            )
        )


def ping_db(db: Session) -> bool:
    """Verify live database connectivity."""
    db.execute(text("SELECT 1"))
    return True
