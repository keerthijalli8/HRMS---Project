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


def _ensure_column(conn, table_name: str, column_name: str, column_def: str) -> None:
    """Safely add new columns to already-existing PostgreSQL or SQLite tables."""
    dialect = conn.dialect.name
    if dialect == "postgresql":
        conn.execute(
            text(f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS {column_name} {column_def}")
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
    Base.metadata.create_all(bind=active_engine)

    with active_engine.begin() as conn:
        _ensure_column(conn, "employees", "phone", "TEXT")
        _ensure_column(conn, "employees", "work_mode", "TEXT NOT NULL DEFAULT 'office'")
        _ensure_column(conn, "employees", "joining_date", "TEXT")
        _ensure_column(conn, "employees", "profile_json", "TEXT NOT NULL DEFAULT '{}'")
        _ensure_column(conn, "departments", "status", "TEXT NOT NULL DEFAULT 'Active'")
        _ensure_column(conn, "departments", "manager_id", "TEXT")
        _ensure_column(conn, "attendance_records", "break_minutes", "INTEGER NOT NULL DEFAULT 0")
        _ensure_column(conn, "attendance_records", "breaks_json", "TEXT NOT NULL DEFAULT '[]'")
        _ensure_column(conn, "attendance_records", "location_json", "TEXT NOT NULL DEFAULT '{}'")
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
