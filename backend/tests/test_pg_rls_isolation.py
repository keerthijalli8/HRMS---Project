"""PostgreSQL integration tests executing as least-privilege role hrms_app against hrms_test.

Verifies:
1. Least-privilege table, sequence, function, and secret isolation for hrms_app.
2. Cross-tenant read/write isolation across RLS-protected tables using signed HMAC context.
3. Same-tenant per-employee restrictions (dashboard_state_scoped, announcements, FastAPI payroll RBAC).
4. Transaction-local context cleanup across pooled connections (zero context leakage).
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path
from urllib.parse import urlparse

import jwt
import psycopg
import pytest
from dotenv import dotenv_values
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select, text
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import QueuePool

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core import config, database  # noqa: E402
from app.core.database import (  # noqa: E402
    bind_tenant_context,
    get_db,
    sign_tenant_context,
)
from app.core.security import hash_pbkdf2_password  # noqa: E402
from app.main import create_app  # noqa: E402


def _resolve_hrms_test_config() -> tuple[str | None, str | None]:
    env_vals = dotenv_values(BACKEND_ROOT / ".env")
    raw_url = (
        os.getenv("HRMS_PG_TEST_URL")
        or env_vals.get("DATABASE_URL")
        or ""
    ).strip()
    if not raw_url.startswith(("postgres://", "postgresql://", "postgresql+")):
        return None, None
    parsed = urlparse(raw_url)
    host = parsed.hostname or "localhost"
    port = parsed.port or 5433
    user = parsed.username or "postgres"
    password = parsed.password or ""
    if host not in {"localhost", "127.0.0.1", "::1"}:
        return None, None
    if os.getenv("HRMS_PG_TEST_URL"):
        target_db = (parsed.path or "").lstrip("/")
        assert target_db == "hrms_test", f"Refusing to run PostgreSQL RLS tests on '{target_db}'; expected 'hrms_test'."
        pg_url = config.normalize_database_url(raw_url, BACKEND_ROOT / "data" / "unused.sqlite")[0]
    else:
        pg_url = f"postgresql+psycopg://{user}:{password}@{host}:{port}/hrms_test"

    hmac_secret = (
        (env_vals.get("TENANT_CONTEXT_HMAC_SECRET") or "").strip()
        or (env_vals.get("TENANT_CONTEXT_SECRET") or "").strip()
        or config.settings.tenant_context_hmac_secret
    )
    return pg_url, hmac_secret


def _get_pg_test_engine():
    pg_url, hmac_secret = _resolve_hrms_test_config()
    if not pg_url or not hmac_secret:
        pytest.skip("PostgreSQL hrms_test configuration or TENANT_CONTEXT_SECRET not available.")
    eng = create_engine(pg_url, pool_pre_ping=True, future=True)
    try:
        with eng.connect() as conn:
            cur_db = conn.execute(text("SELECT current_database()")).scalar()
            assert cur_db == "hrms_test"
    except Exception as exc:
        eng.dispose()
        pytest.skip(f"hrms_test database not reachable: {exc}")
    return eng, hmac_secret


def _set_signed_context(conn, user_id: str, secret_key: bytes, *, ts: int | None = None) -> None:
    uid, ts_text, sig_hex = sign_tenant_context(
        user_id,
        timestamp=ts if ts is not None else int(time.time()),
        secret_key=secret_key,
    )
    conn.execute(
        text(
            "SELECT set_config('app.user_id', :uid, true), "
            "set_config('app.context_ts', :ts, true), "
            "set_config('app.context_sig', :sig, true)"
        ),
        {"uid": uid, "ts": ts_text, "sig": sig_hex},
    )


def _clear_context(conn) -> None:
    conn.execute(
        text(
            "SELECT set_config('app.user_id', '', true), "
            "set_config('app.context_ts', '', true), "
            "set_config('app.context_sig', '', true)"
        )
    )


def _seed_synthetic_tenants(conn) -> None:
    now_str = "2026-12-23 12:00:00"
    pw_hash = hash_pbkdf2_password("TestPass@123")

    conn.execute(
        text(
            """
            INSERT INTO core.tenants (id, name, domain, plan_name, status, employees_count, theme_json, modules_json, created_at)
            VALUES
              ('TNT-PGTEST-A', 'PG Test Tenant A', 'pgtest-a.local', 'Enterprise', 'active', 2, '{}', '[]', :now),
              ('TNT-PGTEST-B', 'PG Test Tenant B', 'pgtest-b.local', 'Enterprise', 'active', 1, '{}', '[]', :now)
            """
        ),
        {"now": now_str},
    )
    conn.execute(
        text(
            """
            INSERT INTO core.organizations (id, tenant_id, name, tagline, domain, plan_name, status, theme_json, config_json, updated_at, created_at)
            VALUES
              ('ORG-PGTEST-A', 'TNT-PGTEST-A', 'PG Test Org A', 'Test A', 'pgtest-a.local', 'Enterprise', 'active', '{}', '{}', :now, :now),
              ('ORG-PGTEST-B', 'TNT-PGTEST-B', 'PG Test Org B', 'Test B', 'pgtest-b.local', 'Enterprise', 'active', '{}', '{}', :now, :now)
            """
        ),
        {"now": now_str},
    )
    conn.execute(
        text(
            """
            INSERT INTO core.employees (id, name, work_email, department, designation, role, organization_id, is_active, work_mode, profile_json, created_at)
            VALUES
              ('EMP-PGTEST-A1', 'Alice TenantA', 'alice.a@pgtest.local', 'Engineering', 'Engineer', 'EMPLOYEE', 'ORG-PGTEST-A', 1, 'office', '{}', :now),
              ('EMP-PGTEST-A2', 'Bob TenantA', 'bob.a@pgtest.local', 'Engineering', 'HR Admin', 'HR_ADMIN', 'ORG-PGTEST-A', 1, 'office', '{}', :now),
              ('EMP-PGTEST-B1', 'Carol TenantB', 'carol.b@pgtest.local', 'Finance', 'Manager', 'MANAGER', 'ORG-PGTEST-B', 1, 'office', '{}', :now)
            """
        ),
        {"now": now_str},
    )
    conn.execute(
        text(
            """
            INSERT INTO core.users (id, employee_id, email, password_hash, role, is_locked)
            VALUES
              ('USR-PGTEST-A1', 'EMP-PGTEST-A1', 'alice.a@pgtest.local', :pw, 'EMPLOYEE', 0),
              ('USR-PGTEST-A2', 'EMP-PGTEST-A2', 'bob.a@pgtest.local', :pw, 'HR_ADMIN', 0),
              ('USR-PGTEST-B1', 'EMP-PGTEST-B1', 'carol.b@pgtest.local', :pw, 'MANAGER', 0)
            """
        ),
        {"pw": pw_hash},
    )
    conn.execute(
        text(
            """
            INSERT INTO core.branches (id, tenant_id, organization_id, name, code, city, address, email, phone, manager, employees, status, created_at)
            VALUES
              ('BR-PGTEST-A', 'TNT-PGTEST-A', 'ORG-PGTEST-A', 'Branch A', 'BRA', 'CityA', 'Addr A', 'a@pgtest.local', '1111111111', 'Bob TenantA', 2, 'Active', :now),
              ('BR-PGTEST-B', 'TNT-PGTEST-B', 'ORG-PGTEST-B', 'Branch B', 'BRB', 'CityB', 'Addr B', 'b@pgtest.local', '2222222222', 'Carol TenantB', 1, 'Active', :now)
            """
        ),
        {"now": now_str},
    )
    conn.execute(
        text(
            """
            INSERT INTO payroll.payslips (id, employee_id, employee_name, pay_period, gross_salary, total_deductions, net_salary, status, breakdown_json, created_at)
            VALUES
              ('SLP-PGTEST-A1', 'EMP-PGTEST-A1', 'Alice TenantA', '2026-12', 50000, 5000, 45000, 'Processed', '{}', :now),
              ('SLP-PGTEST-A2', 'EMP-PGTEST-A2', 'Bob TenantA', '2026-12', 80000, 8000, 72000, 'Processed', '{}', :now),
              ('SLP-PGTEST-B1', 'EMP-PGTEST-B1', 'Carol TenantB', '2026-12', 90000, 9000, 81000, 'Processed', '{}', :now)
            """
        ),
        {"now": now_str},
    )
    conn.execute(
        text(
            """
            INSERT INTO core.otp_codes (id, employee_id, purpose, code_hash, expires_at)
            VALUES
              ('OTP-PGTEST-A1', 'EMP-PGTEST-A1', 'LOGIN', 'hash-a1', 1999999999999),
              ('OTP-PGTEST-B1', 'EMP-PGTEST-B1', 'LOGIN', 'hash-b1', 1999999999999)
            """
        )
    )
    conn.execute(
        text(
            """
            INSERT INTO workforce.leave_requests (id, employee_id, leave_type, start_date, end_date, days, reason, status)
            VALUES
              ('LV-PGTEST-A1', 'EMP-PGTEST-A1', 'Casual', '2026-12-28', '2026-12-29', 2, 'Test A', 'Pending'),
              ('LV-PGTEST-B1', 'EMP-PGTEST-B1', 'Casual', '2026-12-28', '2026-12-29', 2, 'Test B', 'Pending')
            """
        )
    )
    conn.execute(
        text(
            """
            INSERT INTO core.audit_logs (actor_id, action, entity_type, entity_id)
            VALUES
              ('EMP-PGTEST-A1', 'TEST_EVT', 'Employee', 'EMP-PGTEST-A1'),
              ('EMP-PGTEST-B1', 'TEST_EVT', 'Employee', 'EMP-PGTEST-B1')
            """
        )
    )
    conn.execute(
        text(
            """
            INSERT INTO operations.dashboard_state_scoped (scope_type, scope_id, store_key, organization_id, employee_id, dashboard, value_text, updated_by, updated_at)
            VALUES
              ('employee', 'EMP-PGTEST-A1', 'prefs', 'ORG-PGTEST-A', 'EMP-PGTEST-A1', 'employee', '{"secret":"A1"}', 'EMP-PGTEST-A1', :now),
              ('employee', 'EMP-PGTEST-A2', 'prefs', 'ORG-PGTEST-A', 'EMP-PGTEST-A2', 'employee', '{"secret":"A2"}', 'EMP-PGTEST-A2', :now),
              ('employee', 'EMP-PGTEST-B1', 'prefs', 'ORG-PGTEST-B', 'EMP-PGTEST-B1', 'employee', '{"secret":"B1"}', 'EMP-PGTEST-B1', :now)
            """
        ),
        {"now": now_str},
    )
    conn.execute(
        text(
            """
            INSERT INTO workforce.announcements (id, title, message, audience, priority, created_by, category, status, meta_json)
            VALUES
              ('ANN-PGTEST-DRAFT', 'Draft Secret', 'Hidden draft', 'ALL', 'Normal', 'EMP-PGTEST-A2', 'General', 'Draft', '{}'),
              ('ANN-PGTEST-SEL-A2', 'Bob Only', 'Secret for Bob', 'selected', 'Normal', 'EMP-PGTEST-A2', 'General', 'Published', '{"recipients":["EMP-PGTEST-A2"]}'),
              ('ANN-PGTEST-ALL-A', 'All Org A', 'Visible Org A', 'ALL', 'Normal', 'EMP-PGTEST-A2', 'General', 'Published', '{}'),
              ('ANN-PGTEST-ALL-B', 'All Org B', 'Hidden Org B', 'ALL', 'Normal', 'EMP-PGTEST-B1', 'General', 'Published', '{}')
            """
        )
    )


def test_hrms_app_least_privilege_restrictions(monkeypatch):
    eng, hmac_secret = _get_pg_test_engine()
    monkeypatch.setattr(config.settings, "tenant_context_hmac_secret", hmac_secret)
    secret_key = config.settings.tenant_context_hmac_key
    assert secret_key is not None

    try:
        with eng.connect() as conn:
            trans = conn.begin()
            try:
                _seed_synthetic_tenants(conn)
                conn.execute(text("SET LOCAL ROLE hrms_app"))
                assert conn.execute(text("SELECT current_user")).scalar() == "hrms_app"

                # Secret tables remain completely unreadable to hrms_app
                for secret_tbl in ("security.tenant_context_secret", "core.v_secret"):
                    sp = conn.begin_nested()
                    with pytest.raises(Exception) as exc_info:
                        conn.execute(text(f"SELECT count(*) FROM {secret_tbl}")).scalar()
                    assert isinstance(exc_info.value.orig, psycopg.errors.InsufficientPrivilege)
                    sp.rollback()

                # core.alembic_version is SELECT-only for hrms_app
                assert conn.execute(text("SELECT count(*) FROM core.alembic_version")).scalar() >= 0
                for dml in (
                    "INSERT INTO core.alembic_version (version_num) VALUES ('bad_rev')",
                    "UPDATE core.alembic_version SET version_num = 'bad_rev'",
                    "DELETE FROM core.alembic_version",
                ):
                    sp = conn.begin_nested()
                    with pytest.raises(Exception) as exc_info:
                        conn.execute(text(dml))
                    assert isinstance(exc_info.value.orig, psycopg.errors.InsufficientPrivilege)
                    sp.rollback()

                # Audit tables disallow UPDATE/DELETE for hrms_app
                _set_signed_context(conn, "USR-PGTEST-A1", secret_key)
                for stmt in (
                    "UPDATE core.audit_logs SET action = 'TAMPERED' WHERE actor_id = 'EMP-PGTEST-A1'",
                    "DELETE FROM core.audit_logs WHERE actor_id = 'EMP-PGTEST-A1'",
                    "UPDATE core.login_audit SET status = 'TAMPERED'",
                    "DELETE FROM core.login_audit",
                    "UPDATE core.face_attempt_log SET reason = 'TAMPERED'",
                    "DELETE FROM core.face_attempt_log",
                    "UPDATE operations.audit_events SET action = 'TAMPERED'",
                    "DELETE FROM operations.audit_events",
                ):
                    sp = conn.begin_nested()
                    with pytest.raises(Exception) as exc_info:
                        conn.execute(text(stmt))
                    assert isinstance(exc_info.value.orig, psycopg.errors.InsufficientPrivilege)
                    sp.rollback()

                # Sequence: nextval works for INSERT into audit_logs, setval is denied
                conn.execute(
                    text(
                        "INSERT INTO core.audit_logs (actor_id, action, entity_type, entity_id) "
                        "VALUES ('EMP-PGTEST-A1', 'LEGIT_INSERT', 'Employee', 'EMP-PGTEST-A1')"
                    )
                )
                sp = conn.begin_nested()
                with pytest.raises(Exception) as exc_info:
                    conn.execute(text("SELECT setval('core.audit_logs_id_seq', 1, false)"))
                assert isinstance(exc_info.value.orig, psycopg.errors.InsufficientPrivilege)
                sp.rollback()

                # No TRUNCATE / REFERENCES / TRIGGER / MAINTAIN on any app table for hrms_app
                excess = conn.execute(
                    text(
                        """
                        SELECT n.nspname || '.' || c.relname
                        FROM pg_class c
                        JOIN pg_namespace n ON n.oid = c.relnamespace
                        WHERE n.nspname IN ('core','workforce','operations','payroll','platform','talent','it_assets')
                          AND c.relkind IN ('r', 'p')
                          AND (
                            has_table_privilege('hrms_app', c.oid, 'TRUNCATE')
                            OR has_table_privilege('hrms_app', c.oid, 'REFERENCES')
                            OR has_table_privilege('hrms_app', c.oid, 'TRIGGER')
                            OR has_table_privilege('hrms_app', c.oid, 'MAINTAIN')
                          )
                        """
                    )
                ).fetchall()
                assert excess == []
            finally:
                trans.rollback()
    finally:
        eng.dispose()


def test_hrms_app_cross_tenant_read_and_write_isolation(monkeypatch):
    eng, hmac_secret = _get_pg_test_engine()
    monkeypatch.setattr(config.settings, "tenant_context_hmac_secret", hmac_secret)
    secret_key = config.settings.tenant_context_hmac_key
    assert secret_key is not None

    try:
        with eng.connect() as conn:
            trans = conn.begin()
            try:
                _seed_synthetic_tenants(conn)
                conn.execute(text("SET LOCAL ROLE hrms_app"))

                # 1. Missing, tampered, or expired context sees 0 rows
                _clear_context(conn)
                assert conn.execute(text("SELECT security.current_organization_id()")).scalar() is None
                assert conn.execute(text("SELECT count(*) FROM core.employees")).scalar() == 0
                assert conn.execute(text("SELECT count(*) FROM payroll.payslips")).scalar() == 0

                conn.execute(
                    text(
                        "SELECT set_config('app.user_id', 'USR-PGTEST-A1', true), "
                        "set_config('app.context_ts', :ts, true), "
                        "set_config('app.context_sig', :sig, true)"
                    ),
                    {"ts": f"{int(time.time()):010d}", "sig": "0" * 64},
                )
                assert conn.execute(text("SELECT security.current_organization_id()")).scalar() is None
                assert conn.execute(text("SELECT count(*) FROM core.employees")).scalar() == 0

                _set_signed_context(conn, "USR-PGTEST-A1", secret_key, ts=int(time.time()) - 120)
                assert conn.execute(text("SELECT security.current_organization_id()")).scalar() is None
                assert conn.execute(text("SELECT count(*) FROM core.employees")).scalar() == 0

                # 2. Valid Tenant A context isolates reads away from Tenant B
                _set_signed_context(conn, "USR-PGTEST-A1", secret_key)
                assert conn.execute(text("SELECT security.current_organization_id()")).scalar() == "ORG-PGTEST-A"

                assert conn.execute(text("SELECT count(*) FROM core.employees WHERE id = 'EMP-PGTEST-B1'")).scalar() == 0
                assert conn.execute(text("SELECT count(*) FROM core.users WHERE id = 'USR-PGTEST-B1'")).scalar() == 0
                assert conn.execute(text("SELECT count(*) FROM core.branches WHERE id = 'BR-PGTEST-B'")).scalar() == 0
                assert conn.execute(text("SELECT count(*) FROM payroll.payslips WHERE id = 'SLP-PGTEST-B1'")).scalar() == 0
                assert conn.execute(text("SELECT count(*) FROM core.otp_codes WHERE id = 'OTP-PGTEST-B1'")).scalar() == 0
                assert conn.execute(text("SELECT count(*) FROM workforce.leave_requests WHERE id = 'LV-PGTEST-B1'")).scalar() == 0
                assert conn.execute(text("SELECT count(*) FROM core.audit_logs WHERE actor_id = 'EMP-PGTEST-B1'")).scalar() == 0

                # Sees own Tenant A records
                assert conn.execute(text("SELECT count(*) FROM core.employees WHERE organization_id = 'ORG-PGTEST-A'")).scalar() == 2
                assert conn.execute(text("SELECT count(*) FROM core.branches WHERE id = 'BR-PGTEST-A'")).scalar() == 1

                # 3. Cross-tenant UPDATE/DELETE affects 0 rows; cross-tenant INSERT is blocked by RLS WITH CHECK
                res_upd = conn.execute(text("UPDATE core.employees SET department = 'Hacked' WHERE id = 'EMP-PGTEST-B1'"))
                assert res_upd.rowcount == 0
                res_del = conn.execute(text("DELETE FROM payroll.payslips WHERE id = 'SLP-PGTEST-B1'"))
                assert res_del.rowcount == 0

                for bad_insert in (
                    "INSERT INTO core.branches (id, tenant_id, organization_id, name, code, city, address, email, phone, manager, employees, status, created_at) "
                    "VALUES ('BR-PGTEST-BAD', 'TNT-PGTEST-B', 'ORG-PGTEST-B', 'Bad', 'BAD', 'C', 'A', 'x@y.z', '1', 'M', 0, 'Active', '2026-12-23')",
                    "INSERT INTO payroll.payslips (id, employee_id, pay_period, gross_salary, total_deductions, net_salary, status, breakdown_json, created_at) "
                    "VALUES ('SLP-PGTEST-BAD', 'EMP-PGTEST-B1', '2026-12', 100, 0, 100, 'Processed', '{}', '2026-12-23')",
                    "INSERT INTO workforce.leave_requests (id, employee_id, leave_type, start_date, end_date) "
                    "VALUES ('LV-PGTEST-BAD', 'EMP-PGTEST-B1', 'Casual', '2026-12-28', '2026-12-29')",
                ):
                    sp = conn.begin_nested()
                    with pytest.raises(Exception) as exc_info:
                        conn.execute(text(bad_insert))
                    assert isinstance(exc_info.value.orig, psycopg.errors.InsufficientPrivilege)
                    sp.rollback()
            finally:
                trans.rollback()
    finally:
        eng.dispose()


def test_hrms_app_same_tenant_employee_isolation_and_audit_trigger(monkeypatch):
    eng, hmac_secret = _get_pg_test_engine()
    monkeypatch.setattr(config.settings, "tenant_context_hmac_secret", hmac_secret)
    secret_key = config.settings.tenant_context_hmac_key
    assert secret_key is not None

    try:
        with eng.connect() as conn:
            trans = conn.begin()
            try:
                _seed_synthetic_tenants(conn)
                conn.execute(text("SET LOCAL ROLE hrms_app"))

                # Authenticated as Employee A1 (same org as HR Admin A2)
                _set_signed_context(conn, "USR-PGTEST-A1", secret_key)
                assert conn.execute(text("SELECT security.current_employee_id()")).scalar() == "EMP-PGTEST-A1"

                # Employee-scoped dashboard_state_scoped blocks reading/writing coworker A2's row
                rows = conn.execute(
                    text("SELECT scope_id FROM operations.dashboard_state_scoped WHERE scope_type = 'employee' AND scope_id LIKE 'EMP-PGTEST-%'")
                ).fetchall()
                assert [r[0] for r in rows] == ["EMP-PGTEST-A1"]

                assert conn.execute(
                    text("UPDATE operations.dashboard_state_scoped SET value_text = :val WHERE scope_id = 'EMP-PGTEST-A2'"),
                    {"val": '{"hack":1}'},
                ).rowcount == 0
                assert conn.execute(
                    text("DELETE FROM operations.dashboard_state_scoped WHERE scope_id = 'EMP-PGTEST-A2'")
                ).rowcount == 0

                sp = conn.begin_nested()
                with pytest.raises(Exception) as exc_info:
                    conn.execute(
                        text(
                            "INSERT INTO operations.dashboard_state_scoped "
                            "(scope_type, scope_id, store_key, organization_id, employee_id, dashboard, value_text, updated_by, updated_at) "
                            "VALUES ('employee', 'EMP-PGTEST-A2', 'other', 'ORG-PGTEST-A', 'EMP-PGTEST-A2', 'employee', '{}', 'EMP-PGTEST-A1', '2026-12-23')"
                        )
                    )
                assert isinstance(exc_info.value.orig, psycopg.errors.InsufficientPrivilege)
                sp.rollback()

                # Announcements RLS: Employee A1 cannot see Draft or Bob-only announcements, nor Org B announcements
                visible_ids = [
                    r[0]
                    for r in conn.execute(
                        text("SELECT id FROM workforce.announcements WHERE id LIKE 'ANN-PGTEST-%' ORDER BY id")
                    ).fetchall()
                ]
                assert visible_ids == ["ANN-PGTEST-ALL-A"]

                # Switch to A2 (recipient of ANN-PGTEST-SEL-A2 and creator) -> sees Bob-only announcement & can insert/update/delete
                _set_signed_context(conn, "USR-PGTEST-A2", secret_key)
                visible_a2 = [
                    r[0]
                    for r in conn.execute(
                        text("SELECT id FROM workforce.announcements WHERE id LIKE 'ANN-PGTEST-%' ORDER BY id")
                    ).fetchall()
                ]
                assert visible_a2 == ["ANN-PGTEST-ALL-A", "ANN-PGTEST-SEL-A2"]

                conn.execute(
                    text(
                        "INSERT INTO workforce.announcements (id, title, message, audience, priority, created_by, category, status, meta_json) "
                        "VALUES ('ANN-PGTEST-NEW', 'New', 'Body', 'ALL', 'Normal', 'EMP-PGTEST-A2', 'General', 'Published', '{}')"
                    )
                )
                assert conn.execute(
                    text("UPDATE workforce.announcements SET title = 'Updated' WHERE id = 'ANN-PGTEST-NEW'")
                ).rowcount == 1
                assert conn.execute(
                    text("DELETE FROM workforce.announcements WHERE id = 'ANN-PGTEST-NEW'")
                ).rowcount == 1

                # Trigger audit_row_change() resolves current_employee_id() cleanly under hrms_app FORCE RLS
                _set_signed_context(conn, "USR-PGTEST-A1", secret_key)
                conn.execute(
                    text(
                        "INSERT INTO operations.workspace_projects "
                        "(id, code, name, department, description, lead_id, lead_name, priority, status, health, progress, members_json, milestones_json, blockers_json, meta_json, created_at) "
                        "VALUES ('PRJ-PGTEST-1', 'PGT-1', 'RLS Trigger Test', 'Engineering', 'Desc', 'EMP-PGTEST-A1', 'Alice TenantA', 'Medium', 'Active', 'Green', 0, '[]', '[]', '[]', '{}', '2026-12-23')"
                    )
                )
                evt_actor = conn.execute(
                    text("SELECT actor_id FROM operations.audit_events WHERE entity_id = 'PRJ-PGTEST-1'")
                ).scalar()
                assert evt_actor == "EMP-PGTEST-A1"

                # FastAPI end-to-end RBAC + DB RLS test running as hrms_app inside this rolled-back transaction
                app = create_app()

                def _override_pg_db():
                    db = Session(bind=conn, join_transaction_mode="create_savepoint", autoflush=False, expire_on_commit=False)
                    try:
                        yield db
                    finally:
                        db.info.pop("tenant_user_id", None)
                        db.close()

                app.dependency_overrides[get_db] = _override_pg_db
                try:
                    with TestClient(app) as client:
                        tok_a1 = jwt.encode(
                            {
                                "userId": "USR-PGTEST-A1",
                                "employeeId": "EMP-PGTEST-A1",
                                "email": "alice.a@pgtest.local",
                                "role": "EMPLOYEE",
                            },
                            config.settings.jwt_secret,
                            algorithm="HS256",
                        )
                        headers = {"Authorization": f"Bearer {tok_a1}"}

                        r_own = client.get("/api/v1/payroll/payslips", headers=headers)
                        assert r_own.status_code == 200
                        slip_ids = [s["id"] for s in r_own.json()["data"]]
                        assert "SLP-PGTEST-A1" in slip_ids
                        assert "SLP-PGTEST-A2" not in slip_ids
                        assert "SLP-PGTEST-B1" not in slip_ids

                        r_coworker = client.get("/api/v1/payroll/payslips?employeeId=EMP-PGTEST-A2", headers=headers)
                        assert r_coworker.status_code in {403, 404}

                        r_other_tenant = client.get("/api/v1/payroll/payslips?employeeId=EMP-PGTEST-B1", headers=headers)
                        assert r_other_tenant.status_code in {403, 404}

                        r_create = client.post(
                            "/api/v1/payroll/payslips",
                            json={"employeeId": "EMP-PGTEST-A1", "payPeriod": "2026-12", "grossSalary": 1000, "netSalary": 900},
                            headers=headers,
                        )
                        assert r_create.status_code == 403
                finally:
                    app.dependency_overrides.clear()
            finally:
                trans.rollback()
    finally:
        eng.dispose()


def test_pool_checkout_does_not_leak_tenant_context_as_hrms_app(monkeypatch):
    pg_url, hmac_secret = _resolve_hrms_test_config()
    if not pg_url or not hmac_secret:
        pytest.skip("PostgreSQL hrms_test configuration or TENANT_CONTEXT_SECRET not available.")
    monkeypatch.setattr(config.settings, "tenant_context_hmac_secret", hmac_secret)

    pool_eng = create_engine(
        pg_url,
        poolclass=QueuePool,
        pool_size=1,
        max_overflow=0,
        pool_pre_ping=True,
        future=True,
    )
    try:
        with pool_eng.connect() as probe:
            assert probe.execute(text("SELECT current_database()")).scalar() == "hrms_test"
    except Exception as exc:
        pool_eng.dispose()
        pytest.skip(f"hrms_test database not reachable: {exc}")

    # Seed isolated synthetic rows for pooled cross-commit testing, then clean up strictly by PGBIND IDs
    with pool_eng.begin() as setup_conn:
        now_str = "2026-12-23 12:00:00"
        pw_hash = hash_pbkdf2_password("PoolPass@123")
        setup_conn.execute(
            text(
                """
                INSERT INTO core.tenants (id, name, domain, plan_name, status, employees_count, theme_json, modules_json, created_at)
                VALUES
                  ('TNT-PGBIND-A', 'Pool A', 'pool-a.local', 'Enterprise', 'active', 1, '{}', '[]', :now),
                  ('TNT-PGBIND-B', 'Pool B', 'pool-b.local', 'Enterprise', 'active', 1, '{}', '[]', :now)
                """
            ),
            {"now": now_str},
        )
        setup_conn.execute(
            text(
                """
                INSERT INTO core.organizations (id, tenant_id, name, tagline, domain, plan_name, status, theme_json, config_json, updated_at, created_at)
                VALUES
                  ('ORG-PGBIND-A', 'TNT-PGBIND-A', 'Pool Org A', 'A', 'pool-a.local', 'Enterprise', 'active', '{}', '{}', :now, :now),
                  ('ORG-PGBIND-B', 'TNT-PGBIND-B', 'Pool Org B', 'B', 'pool-b.local', 'Enterprise', 'active', '{}', '{}', :now, :now)
                """
            ),
            {"now": now_str},
        )
        setup_conn.execute(
            text(
                """
                INSERT INTO core.employees (id, name, work_email, department, designation, role, organization_id, is_active, work_mode, profile_json, created_at)
                VALUES
                  ('EMP-PGBIND-A', 'Pool Alice', 'pool.a@local', 'Eng', 'Dev', 'EMPLOYEE', 'ORG-PGBIND-A', 1, 'office', '{}', :now),
                  ('EMP-PGBIND-B', 'Pool Bob', 'pool.b@local', 'Eng', 'Dev', 'EMPLOYEE', 'ORG-PGBIND-B', 1, 'office', '{}', :now)
                """
            ),
            {"now": now_str},
        )
        setup_conn.execute(
            text(
                """
                INSERT INTO core.users (id, employee_id, email, password_hash, role, is_locked)
                VALUES
                  ('USR-PGBIND-A', 'EMP-PGBIND-A', 'pool.a@local', :pw, 'EMPLOYEE', 0),
                  ('USR-PGBIND-B', 'EMP-PGBIND-B', 'pool.b@local', :pw, 'EMPLOYEE', 0)
                """
            ),
            {"pw": pw_hash},
        )

    PoolSession = sessionmaker(bind=pool_eng, autoflush=False, autocommit=False, expire_on_commit=False)
    try:
        # Checkout 1: bind Tenant A on single pooled backend PID
        with PoolSession() as s1:
            bind_tenant_context(s1, "USR-PGBIND-A")
            pid1 = s1.execute(text("SELECT pg_backend_pid()")).scalar()
            s1.execute(text("SET LOCAL ROLE hrms_app"))
            assert s1.execute(text("SELECT current_user")).scalar() == "hrms_app"
            assert s1.execute(text("SELECT security.current_organization_id()")).scalar() == "ORG-PGBIND-A"
            assert s1.execute(text("SELECT count(*) FROM core.employees WHERE id = 'EMP-PGBIND-A'")).scalar() == 1
            assert s1.execute(text("SELECT count(*) FROM core.employees WHERE id = 'EMP-PGBIND-B'")).scalar() == 0
            s1.commit()

        # Checkout 2 on the SAME pooled connection without tenant binding -> context MUST be NULL
        with PoolSession() as s2:
            pid2 = s2.execute(text("SELECT pg_backend_pid()")).scalar()
            assert pid2 == pid1
            s2.execute(text("SET LOCAL ROLE hrms_app"))
            assert s2.execute(text("SELECT security.current_organization_id()")).scalar() is None
            assert s2.execute(text("SELECT count(*) FROM core.employees")).scalar() == 0
            s2.rollback()

        # Checkout 3 on the SAME pooled connection bound to Tenant B -> only Tenant B visible
        with PoolSession() as s3:
            bind_tenant_context(s3, "USR-PGBIND-B")
            pid3 = s3.execute(text("SELECT pg_backend_pid()")).scalar()
            assert pid3 == pid1
            s3.execute(text("SET LOCAL ROLE hrms_app"))
            assert s3.execute(text("SELECT security.current_organization_id()")).scalar() == "ORG-PGBIND-B"
            assert s3.execute(text("SELECT count(*) FROM core.employees WHERE id = 'EMP-PGBIND-B'")).scalar() == 1
            assert s3.execute(text("SELECT count(*) FROM core.employees WHERE id = 'EMP-PGBIND-A'")).scalar() == 0
            s3.commit()
    finally:
        with pool_eng.begin() as clean_conn:
            clean_conn.execute(text("DELETE FROM core.users WHERE id IN ('USR-PGBIND-A', 'USR-PGBIND-B')"))
            clean_conn.execute(text("DELETE FROM core.employees WHERE id IN ('EMP-PGBIND-A', 'EMP-PGBIND-B')"))
            clean_conn.execute(text("DELETE FROM core.organizations WHERE id IN ('ORG-PGBIND-A', 'ORG-PGBIND-B')"))
            clean_conn.execute(text("DELETE FROM core.tenants WHERE id IN ('TNT-PGBIND-A', 'TNT-PGBIND-B')"))
        pool_eng.dispose()
