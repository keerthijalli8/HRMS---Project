"""SQLAlchemy engine, session factory, and automatic table creation."""

from __future__ import annotations

from collections.abc import Generator
import hashlib
import hmac
import time

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    """Declarative base shared across all HRMS SQLAlchemy ORM models."""
    pass


def sign_tenant_context(
    user_id: str,
    *,
    timestamp: int | None = None,
    secret_key: bytes | None = None,
) -> tuple[str, str, str] | None:
    """Sign PostgreSQL RLS session context (app.user_id, app.context_ts, app.context_sig)."""
    clean_user_id = (user_id or "").strip()
    key = secret_key if secret_key is not None else settings.tenant_context_hmac_key
    if not clean_user_id or not key:
        return None
    ts_value = int(timestamp if timestamp is not None else time.time())
    ts_text = f"{ts_value:010d}"
    message = f"{clean_user_id}|{ts_text}".encode("utf-8")
    sig_hex = hmac.new(key, message, hashlib.sha256).hexdigest()
    return clean_user_id, ts_text, sig_hex


def apply_transaction_tenant_context(db: Session, user_id: str | None = None) -> bool:
    """Apply transaction-local (SET LOCAL) signed tenant GUCs on the active PostgreSQL transaction."""
    target_user_id = (user_id if user_id is not None else db.info.get("tenant_user_id")) or ""
    target_user_id = str(target_user_id).strip()
    if not target_user_id:
        return False
    bind = db.get_bind()
    if bind is None or bind.dialect.name != "postgresql":
        return False
    signed = sign_tenant_context(target_user_id)
    if signed is None:
        return False
    uid, ts_text, sig_hex = signed
    db.execute(
        text(
            "SELECT set_config('app.user_id', :uid, true), "
            "set_config('app.context_ts', :ts, true), "
            "set_config('app.context_sig', :sig, true)"
        ),
        {"uid": uid, "ts": ts_text, "sig": sig_hex},
    )
    return True


def bind_tenant_context(db: Session, user_id: str | None) -> None:
    """Bind authenticated user ID to the Session and apply transaction-local GUCs if active."""
    clean = (user_id or "").strip() or None
    if clean:
        db.info["tenant_user_id"] = clean
        if db.in_transaction():
            apply_transaction_tenant_context(db, clean)
    else:
        db.info.pop("tenant_user_id", None)


@event.listens_for(Session, "after_begin")
def _apply_tenant_context_after_begin(session: Session, _transaction, connection) -> None:
    """Ensure every newly started PostgreSQL transaction receives fresh signed SET LOCAL GUCs."""
    user_id = session.info.get("tenant_user_id")
    if not user_id or connection.dialect.name != "postgresql":
        return
    signed = sign_tenant_context(str(user_id))
    if signed is None:
        return
    uid, ts_text, sig_hex = signed
    connection.execute(
        text(
            "SELECT set_config('app.user_id', :uid, true), "
            "set_config('app.context_ts', :ts, true), "
            "set_config('app.context_sig', :sig, true)"
        ),
        {"uid": uid, "ts": ts_text, "sig": sig_hex},
    )

def build_engine(database_url: str | None = None, db_ssl: bool | None = None):
    target_url = database_url or settings.sqlalchemy_database_url
    use_ssl = settings.db_ssl if db_ssl is None else db_ssl
    connect_args: dict = {}
    engine_kwargs: dict = {
        "connect_args": connect_args,
        "pool_pre_ping": True,
        "future": True,
    }

    if target_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
        engine_kwargs["execution_options"] = {
            "schema_translate_map": {
                "core": None,
                "workforce": None,
                "payroll": None,
                "operations": None,
                "talent": None,
                "it_assets": None,
            }
        }
    elif use_ssl:
        connect_args["sslmode"] = "require"

    return create_engine(target_url, **engine_kwargs)


engine = build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.info.pop("tenant_user_id", None)
        db.close()


_CACHED_PG_RLS_SECRET: bytes | None = None


def _resolve_pg_rls_secret(db: Session) -> bytes | None:
    global _CACHED_PG_RLS_SECRET
    if settings.tenant_context_secret:
        raw = settings.tenant_context_secret
        if raw.startswith("hex:"):
            return bytes.fromhex(raw[4:].strip())
        return raw.encode("utf-8")
    if _CACHED_PG_RLS_SECRET is not None:
        return _CACHED_PG_RLS_SECRET
    try:
        row = db.execute(text("SELECT secret FROM security.tenant_context_secret WHERE id = 1")).scalar()
        if row is not None:
            _CACHED_PG_RLS_SECRET = bytes(row)
            return _CACHED_PG_RLS_SECRET
    except Exception:
        db.rollback()
    return None


def apply_pg_rls_context(db: Session, user_id: str | None) -> bool:
    """Set signed PostgreSQL RLS session variables when connected to an RLS-enforced Postgres DB."""
    if not user_id:
        return False
    try:
        bind = db.get_bind()
        if bind is None or bind.dialect.name != "postgresql":
            return False
    except Exception:
        return False

    secret = _resolve_pg_rls_secret(db)
    if not secret:
        return False

    ts_text = str(int(time.time()))
    sig = hmac.new(secret, f"{user_id}|{ts_text}".encode("utf-8"), hashlib.sha256).hexdigest()
    db.execute(
        text(
            "SELECT set_config('app.user_id', :uid, true), "
            "set_config('app.context_ts', :ts, true), "
            "set_config('app.context_sig', :sig, true)"
        ),
        {"uid": user_id, "ts": ts_text, "sig": sig},
    )
    return True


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
    if active_engine.dialect.name == "sqlite":
        schemas = sorted(
            {
                table.schema
                for table in Base.metadata.tables.values()
                if table.schema
            }
        )

        def attach_sqlite_schemas(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            try:
                for schema in schemas:
                    try:
                        shared_name = f"file:hrms_{id(active_engine)}_{schema}?mode=memory&cache=shared"
                        cursor.execute(f"ATTACH DATABASE '{shared_name}' AS {schema}")
                    except Exception as exc:  # SQLite reports already-attached schemas per connection.
                        if "already" not in str(exc).lower():
                            raise
            finally:
                cursor.close()

        if not getattr(active_engine, "_hrms_sqlite_schemas_attached", False):
            event.listen(active_engine, "connect", attach_sqlite_schemas)
            setattr(active_engine, "_hrms_sqlite_schemas_attached", True)
        with active_engine.connect() as conn:
            attach_sqlite_schemas(conn.connection.driver_connection, None)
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
        _ensure_column(conn, "departments", "status", "TEXT NOT NULL DEFAULT 'Active'", schema="core")
        _ensure_column(conn, "departments", "manager_id", "TEXT", schema="core")
        _ensure_column(conn, "departments", "tenant_id", "TEXT", schema="core")
        _ensure_column(conn, "role_permissions", "tenant_id", "TEXT", schema="core")
        _ensure_column(conn, "attendance_records", "break_minutes", "INTEGER NOT NULL DEFAULT 0", schema="workforce")
        _ensure_column(conn, "attendance_records", "breaks_json", "TEXT NOT NULL DEFAULT '[]'", schema="workforce")
        _ensure_column(conn, "attendance_records", "location_json", "TEXT NOT NULL DEFAULT '{}'", schema="workforce")
        _ensure_column(conn, "attendance_records", "check_in_location_json", "TEXT NOT NULL DEFAULT '{}'", schema="workforce")
        _ensure_column(conn, "attendance_records", "check_out_location_json", "TEXT NOT NULL DEFAULT '{}'", schema="workforce")
        _ensure_column(conn, "attendance_records", "day_status", "TEXT", schema="workforce")
        _ensure_column(conn, "attendance_records", "payroll_deduction", "BOOLEAN NOT NULL DEFAULT FALSE", schema="workforce")
        _ensure_column(conn, "leave_requests", "review_comment", "TEXT", schema="workforce")
        _ensure_column(conn, "leave_requests", "reviewed_at", "TEXT", schema="workforce")
        _ensure_column(conn, "support_tickets", "history_json", "TEXT NOT NULL DEFAULT '[]'")
        _ensure_column(conn, "support_tickets", "escalation_level", "TEXT NOT NULL DEFAULT 'None'")
        _ensure_column(conn, "support_tickets", "escalation_reason", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "shifts", "tenant_id", "TEXT", schema="workforce")
        _ensure_column(conn, "holidays", "tenant_id", "TEXT", schema="workforce")
        _ensure_column(conn, "job_postings", "experience", "TEXT", schema="talent")
        _ensure_column(conn, "job_postings", "work_mode", "TEXT", schema="talent")
        _ensure_column(conn, "job_postings", "salary_range", "TEXT", schema="talent")
        _ensure_column(conn, "job_postings", "description", "TEXT", schema="talent")
        _ensure_column(conn, "job_postings", "eligibility_criteria", "TEXT", schema="talent")
        _ensure_column(conn, "job_postings", "requirements", "TEXT", schema="talent")
        _ensure_column(conn, "job_postings", "application_deadline", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "role_title", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "rating", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "expected_ctc", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "experience", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "address", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "references_info", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "resume_url", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "resume_file_name", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "resume_mime_type", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "resume_data_base64", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "cover_letter_text", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "cover_letter_file_name", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "cover_letter_mime_type", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "cover_letter_data_base64", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "interviews_json", "TEXT NOT NULL DEFAULT '[]'", schema="talent")
        _ensure_column(conn, "job_applicants", "feedback_json", "TEXT NOT NULL DEFAULT '[]'", schema="talent")
        _ensure_column(conn, "offboarding_records", "employee_name", "TEXT", schema="talent")
        _ensure_column(conn, "offboarding_records", "role_title", "TEXT", schema="talent")
        _ensure_column(conn, "offboarding_records", "department", "TEXT", schema="talent")
        _ensure_column(conn, "offboarding_records", "resignation_date", "TEXT", schema="talent")
        _ensure_column(conn, "offboarding_records", "checklist_json", "TEXT NOT NULL DEFAULT '{}'", schema="talent")
        _ensure_column(conn, "offboarding_records", "tenant_id", "TEXT", schema="talent")
        _ensure_column(conn, "job_postings", "tenant_id", "TEXT", schema="talent")
        _ensure_column(conn, "job_applicants", "tenant_id", "TEXT", schema="talent")
        _ensure_column(conn, "onboarding_candidates", "tenant_id", "TEXT", schema="talent")
        _ensure_column(conn, "announcements", "category", "TEXT NOT NULL DEFAULT 'General'", schema="workforce")
        _ensure_column(conn, "announcements", "status", "TEXT NOT NULL DEFAULT 'Published'", schema="workforce")
        _ensure_column(conn, "announcements", "publish_at", "TEXT", schema="workforce")
        _ensure_column(conn, "announcements", "expires_at", "TEXT", schema="workforce")
        _ensure_column(conn, "announcements", "meta_json", "TEXT NOT NULL DEFAULT '{}'", schema="workforce")
        _ensure_column(conn, "announcements", "tenant_id", "TEXT", schema="workforce")
        _ensure_column(conn, "shift_swap_requests", "tenant_id", "TEXT", schema="workforce")
        _ensure_column(conn, "tasks", "tenant_id", "TEXT")
        _ensure_column(conn, "lop_records", "tenant_id", "TEXT", schema="payroll")
        _ensure_column(conn, "performance_reviews", "tenant_id", "TEXT", schema="talent")
        _ensure_column(conn, "employee_documents", "tenant_id", "TEXT")
        _ensure_column(conn, "benefit_configs", "tenant_id", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "tenant_id", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "organization_id", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "total_employer_contributions", "NUMERIC(14,2) NOT NULL DEFAULT 0", schema="payroll")
        _ensure_column(conn, "payroll_runs", "policy_json", "TEXT NOT NULL DEFAULT '{}'", schema="payroll")
        _ensure_column(conn, "payroll_runs", "created_by", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "updated_by", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "submitted_by", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "submitted_at", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "approved_by", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "approved_at", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "approval_comment", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "rejected_by", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "rejected_at", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "rejection_reason", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "locked_by", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "locked_at", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "unlocked_by", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "unlocked_at", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "unlock_reason", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "paid_by", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "paid_at", "TEXT", schema="payroll")
        _ensure_column(conn, "payroll_runs", "updated_at", "TEXT", schema="payroll")
        _ensure_column(conn, "payslips", "tenant_id", "TEXT", schema="payroll")
        _ensure_column(conn, "payslips", "salary_structure_id", "TEXT", schema="payroll")
        _ensure_column(conn, "lop_records", "daily_rate", "NUMERIC(14,2) NOT NULL DEFAULT 0", schema="payroll")
        _ensure_column(conn, "lop_records", "reviewed_comment", "TEXT", schema="payroll")
        _ensure_column(conn, "lop_records", "approved_at", "TEXT", schema="payroll")
        _ensure_column(conn, "lop_records", "updated_at", "TEXT", schema="payroll")
        _ensure_column(conn, "it_assets", "tenant_id", "TEXT", schema="it_assets")
        _ensure_column(conn, "it_software", "tenant_id", "TEXT", schema="it_assets")
        _ensure_column(conn, "dashboard_state", "tenant_id", "TEXT")
        _ensure_column(conn, "organization_integrations", "tenant_id", "TEXT")
        _ensure_column(conn, "support_tickets", "tenant_id", "TEXT")
        _ensure_column(conn, "workspace_projects", "tenant_id", "TEXT")
        _ensure_column(conn, "workspace_meetings", "tenant_id", "TEXT")
        _ensure_column(conn, "timesheet_entries", "tenant_id", "TEXT")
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
        _ensure_column(conn, "company_licenses", "created_by", "TEXT NOT NULL DEFAULT 'Organization Admin'")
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
        _ensure_column(conn, "holidays", "description", "TEXT", schema="workforce")
        _ensure_column(conn, "holidays", "department", "TEXT", schema="workforce")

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
