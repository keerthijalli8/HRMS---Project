"""Verify backend database connectivity, target, RLS context, and user account presence without exposing secrets."""

from __future__ import annotations

from sqlalchemy import func, select, text
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.core.database import SessionLocal, _resolve_pg_rls_secret, apply_pg_rls_context, ping_db
from app.models.core import Employee, UserAccount


def main() -> None:
    print(f"Backend env exists: {(settings.root_dir / '.env').exists()}")
    print(f"Root env exists: {(settings.root_dir.parent / '.env').exists()}")
    print(f"Database engine: {'postgres' if settings.is_postgres else 'sqlite'}")
    print(f"Database target: {settings.database_target}")

    with SessionLocal() as db:
        try:
            ping_db(db)
            total_users = db.scalar(select(func.count()).select_from(UserAccount)) or 0
            total_emps = db.scalar(select(func.count()).select_from(Employee)) or 0
        except SQLAlchemyError as exc:
            db.rollback()
            print(
                "Database schema is not initialized. Start the backend once to create "
                f"the schema, then rerun this diagnostic. ({exc.__class__.__name__})"
            )
            return
        print(f"Direct query (before RLS context) | users={total_users} | employees={total_emps}")
        if settings.is_postgres:
            has_rls_secret = _resolve_pg_rls_secret(db) is not None
            print(f"PostgreSQL RLS context secret available: {has_rls_secret}")

        for email in (
            "admin@company.in",
            "hr@company.in",
            "itadmin@company.in",
            "manager@company.in",
            "tl@company.in",
            "employee@company.in",
        ):
            usr = db.scalars(
                select(UserAccount).where(func.lower(func.trim(UserAccount.email)) == email)
            ).first()
            source = "direct"
            if not usr and settings.is_postgres:
                try:
                    row = db.execute(
                        text(
                            "SELECT id, employee_id, email, password_hash, role, is_locked "
                            "FROM security.resolve_login_account(:ident)"
                        ),
                        {"ident": email},
                    ).fetchone()
                    if row:
                        usr = UserAccount(
                            id=row[0],
                            employee_id=row[1],
                            email=row[2],
                            password_hash=row[3],
                            role=row[4],
                            is_locked=row[5],
                        )
                        source = "security.resolve_login_account"
                except Exception:
                    db.rollback()

            if usr and settings.is_postgres:
                apply_pg_rls_context(db, usr.id)
            emp = db.get(Employee, usr.employee_id) if usr else None
            print(
                f"  {email}: user_exists={usr is not None} ({source}), "
                f"employee_exists={emp is not None}, "
                f"locked={bool(usr.is_locked) if usr else None}, "
                f"has_hash={bool((usr.password_hash or '').strip()) if usr else False}"
            )


if __name__ == "__main__":
    main()
