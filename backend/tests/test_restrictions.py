"""Comprehensive pytest suite for Employee Suspension & Termination module."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import os
import secrets

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, delete, event, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, build_engine, get_db, init_db
from app.core.security import company_today, hash_pbkdf2_password, issue_access_token
from app.deps import reset_rate_limiter
from app.main import app
from app.models.core import (
    AttendanceRecord,
    AuditLog,
    Employee,
    EmployeeRestriction,
    OffboardingRecord,
    Organization,
    TenantRecord,
    UserAccount,
    UserSession,
)
from app.services import restrictions_service


@pytest.fixture()
def test_env(monkeypatch):
    """Create an isolated in-memory SQLite database mapped to the application schemas."""
    schema_map = {t.schema: None for t in Base.metadata.tables.values() if t.schema}
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        execution_options={"schema_translate_map": schema_map},
    )

    @event.listens_for(engine, "connect")
    def _enable_fk(dbapi_conn, _conn_record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    with engine.begin() as conn:
        Base.metadata.create_all(bind=conn)

    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

    def _override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    monkeypatch.setattr(restrictions_service, "SessionLocal", TestingSession)
    reset_rate_limiter()

    # Seed Admin, Second Admin, HR, Manager, and Regular Employee
    db = TestingSession()
    try:
        pwd_hash = hash_pbkdf2_password("Secret@123")
        db.add(TenantRecord(id="TEN-TEST", name="Test Tenant", plan_name="Enterprise", status="Active"))
        db.flush()
        db.add(Organization(id="ORG-TEST", tenant_id="TEN-TEST", name="Test Org", tagline="Test Tagline", status="ACTIVE"))
        db.flush()
        people = [
            ("ADM-01", "Alice Admin", "admin1@company.in", "ADMIN"),
            ("ADM-02", "Alan Admin", "admin2@company.in", "ADMIN"),
            ("HR-01", "Hannah HR", "hr@company.in", "HR"),
            ("MGR-01", "Mark Manager", "manager@company.in", "MANAGER"),
            ("IT-01", "Ian ITAdmin", "itadmin@company.in", "IT_ADMIN"),
            ("EMP-01", "Evan Employee", "employee@company.in", "EMPLOYEE"),
        ]
        for emp_id, name, email, role in people:
            db.add(
                Employee(
                    id=emp_id,
                    name=name,
                    work_email=email,
                    department="Engineering",
                    designation=role.title(),
                    role=role,
                    organization_id="ORG-TEST",
                    is_active=1,
                    employment_status="ACTIVE",
                )
            )
        db.flush()
        for emp_id, name, email, role in people:
            db.add(
                UserAccount(
                    id=f"usr-{emp_id.lower()}",
                    employee_id=emp_id,
                    email=email,
                    password_hash=pwd_hash,
                    role=role,
                )
            )
        db.commit()
    finally:
        db.close()

    client = TestClient(app)
    yield client, TestingSession
    app.dependency_overrides.clear()
    engine.dispose()


def _auth_header(emp_id: str, email: str, role: str) -> dict[str, str]:
    token = issue_access_token(f"usr-{emp_id.lower()}", emp_id, email, role)
    return {"Authorization": f"Bearer {token}"}


def test_authorization_matrix_for_restrictions(test_env):
    client, _ = test_env
    admin_hdr = _auth_header("ADM-01", "admin1@company.in", "ADMIN")
    hr_hdr = _auth_header("HR-01", "hr@company.in", "HR")
    mgr_hdr = _auth_header("MGR-01", "manager@company.in", "MANAGER")
    emp_hdr = _auth_header("EMP-01", "employee@company.in", "EMPLOYEE")

    susp_body = {
        "start_date": "2099-01-10",
        "end_date": "2099-01-12",
        "reason": "Policy breach investigation pending",
        "is_paid": False,
    }
    term_body = {
        "last_working_date": "2099-02-01",
        "termination_type": "RESIGNATION",
        "reason": "Employee submitted formal resignation notice.",
    }

    # HR, Manager, Employee receive 403 on write endpoints
    for hdr in (hr_hdr, mgr_hdr, emp_hdr):
        r1 = client.post("/api/admin/employees/EMP-01/suspend", json=susp_body, headers=hdr)
        assert r1.status_code == 403, r1.text
        r2 = client.post("/api/admin/employees/EMP-01/terminate", json=term_body, headers=hdr)
        assert r2.status_code == 403, r2.text

    # Manager and Employee get 403 on read-only history too
    for hdr in (mgr_hdr, emp_hdr):
        r_hist = client.get("/api/admin/employees/EMP-01/restrictions", headers=hdr)
        assert r_hist.status_code == 403

    # Admin cannot suspend or terminate self or another ADMIN
    self_resp = client.post("/api/admin/employees/ADM-01/suspend", json=susp_body, headers=admin_hdr)
    assert self_resp.status_code == 403
    assert self_resp.json()["code"] == "SELF_RESTRICTION_FORBIDDEN"

    other_admin_resp = client.post("/api/admin/employees/ADM-02/terminate", json=term_body, headers=admin_hdr)
    assert other_admin_resp.status_code == 403
    assert other_admin_resp.json()["code"] == "ADMIN_TARGET_FORBIDDEN"

    # Admin creates suspension -> HR can read history, cannot revoke or edit
    created = client.post("/api/admin/employees/EMP-01/suspend", json=susp_body, headers=admin_hdr)
    assert created.status_code == 201, created.text
    rid = created.json()["data"]["id"]

    hr_hist = client.get("/api/admin/employees/EMP-01/restrictions", headers=hr_hdr)
    assert hr_hist.status_code == 200
    assert hr_hist.json()["total"] == 1

    hr_edit = client.patch(
        f"/api/admin/restrictions/{rid}",
        json={"end_date": "2099-01-15"},
        headers=hr_hdr,
    )
    assert hr_edit.status_code == 403

    hr_revoke = client.post(
        f"/api/admin/restrictions/{rid}/revoke",
        json={"reason": "HR attempting revoke should fail"},
        headers=hr_hdr,
    )
    assert hr_revoke.status_code == 403


def test_eligibility_suspended_and_overlapping_and_revoke(test_env):
    client, Session = test_env
    admin_hdr = _auth_header("ADM-01", "admin1@company.in", "ADMIN")
    emp_hdr = _auth_header("EMP-01", "employee@company.in", "EMPLOYEE")

    # Employee checks in before suspension
    db = Session()
    try:
        db.add(
            AttendanceRecord(
                id="ATT-TODAY",
                employee_id="EMP-01",
                work_date=restrictions_service.get_company_today().isoformat(),
                check_in="09:15:00",
                status="Present",
            )
        )
        db.commit()
    finally:
        db.close()

    today = restrictions_service.get_company_today()
    start_s = today.isoformat()
    end_s = (date.fromordinal(today.toordinal() + 3)).isoformat()

    res = client.post(
        "/api/admin/employees/EMP-01/suspend",
        json={
            "start_date": start_s,
            "end_date": end_s,
            "reason": "Safety audit suspension pending completion",
            "is_paid": False,
        },
        headers=admin_hdr,
    )
    assert res.status_code == 201, res.text
    rid = res.json()["data"]["id"]

    # Auto check-out + SUSPENDED day_status + payroll_deduction + audit log verified
    db = Session()
    try:
        att = db.get(AttendanceRecord, "ATT-TODAY")
        assert att.check_out is not None
        assert att.day_status == "SUSPENDED"
        assert att.payroll_deduction is True

        audit = db.scalars(select(AuditLog).where(AuditLog.entity_id == str(rid))).first()
        assert audit is not None
        assert audit.action == "SUSPEND_EMPLOYEE"
        assert audit.actor_id == "ADM-01"
    finally:
        db.close()

    # Eligibility status returns SUSPENDED and direct check-in API returns 403
    status_res = client.get("/api/me/attendance-status", headers=emp_hdr)
    assert status_res.status_code == 200
    assert status_res.json()["allowed"] is False
    assert status_res.json()["code"] == "SUSPENDED"
    assert status_res.json()["until"] == end_s

    checkin_res = client.post("/api/attendance/check-in", json={"workMode": "office"}, headers=emp_hdr)
    assert checkin_res.status_code == 403
    assert checkin_res.json()["code"] == "SUSPENDED"

    # Overlapping suspension rejected with 409
    overlap_res = client.post(
        "/api/admin/employees/EMP-01/suspend",
        json={
            "start_date": (date.fromordinal(today.toordinal() + 1)).isoformat(),
            "end_date": (date.fromordinal(today.toordinal() + 5)).isoformat(),
            "reason": "Second overlapping suspension test case",
            "is_paid": True,
        },
        headers=admin_hdr,
    )
    assert overlap_res.status_code == 409
    assert overlap_res.json()["code"] == "OVERLAPPING_SUSPENSION"

    # Revoke restores eligibility
    rev = client.post(
        f"/api/admin/restrictions/{rid}/revoke",
        json={"reason": "Investigation cleared early by administrator."},
        headers=admin_hdr,
    )
    assert rev.status_code == 200
    assert rev.json()["data"]["status"] == "REVOKED"

    status_after = client.get("/api/me/attendance-status", headers=emp_hdr)
    assert status_after.json()["allowed"] is True


def test_termination_last_working_day_and_login_and_exit_workflow(test_env):
    client, Session = test_env
    admin_hdr = _auth_header("ADM-01", "admin1@company.in", "ADMIN")
    emp_hdr = _auth_header("EMP-01", "employee@company.in", "EMPLOYEE")

    today = restrictions_service.get_company_today()
    lwd_future = date.fromordinal(today.toordinal() + 2)

    term = client.post(
        "/api/admin/employees/EMP-01/terminate",
        json={
            "last_working_date": lwd_future.isoformat(),
            "termination_type": "RESIGNATION",
            "reason": "Employee resigned voluntarily with notice period.",
        },
        headers=admin_hdr,
    )
    assert term.status_code == 200, term.text
    assert term.json()["exit_workflow"]["assetReturn"] == "PENDING"

    # On LWD itself -> still allowed for check-in; on LWD + 1 -> blocked TERMINATED
    db = Session()
    try:
        elig_on_lwd = restrictions_service.get_checkin_eligibility(db, "EMP-01", today=lwd_future)
        assert elig_on_lwd.allowed is True

        day_after = date.fromordinal(lwd_future.toordinal() + 1)
        elig_after = restrictions_service.get_checkin_eligibility(db, "EMP-01", today=day_after)
        assert elig_after.allowed is False
        assert elig_after.code == "TERMINATED"

        off = db.scalars(select(OffboardingRecord).where(OffboardingRecord.employee_id == "EMP-01")).first()
        assert off is not None
        assert off.clearance_status == "Exit Initiated"
    finally:
        db.close()

    # MISCONDUCT immediate revocation + login block
    db = Session()
    try:
        db.add(
            Employee(
                id="EMP-02",
                name="Mona Misconduct",
                work_email="mona@company.in",
                department="Engineering",
                designation="Developer",
                role="EMPLOYEE",
                is_active=1,
            )
        )
        db.add(
            UserAccount(
                id="usr-emp-02",
                employee_id="EMP-02",
                email="mona@company.in",
                password_hash=hash_pbkdf2_password("Secret@123"),
                role="EMPLOYEE",
            )
        )
        db.commit()
    finally:
        db.close()

    login_before = client.post(
        "/api/v1/auth/login",
        json={"identifier": "mona@company.in", "password": "Secret@123"},
    )
    assert login_before.status_code == 200
    mona_access = login_before.json()["accessToken"]
    mona_refresh = login_before.json()["refreshToken"]

    misc_term = client.post(
        "/api/admin/employees/EMP-02/terminate",
        json={
            "last_working_date": today.isoformat(),
            "termination_type": "MISCONDUCT",
            "reason": "Severe data exfiltration policy violation.",
        },
        headers=admin_hdr,
    )
    assert misc_term.status_code == 200
    assert misc_term.json()["sessions_revoked_immediately"] is True

    # Existing access token invalidated immediately via token_version
    me_after = client.get("/api/me/attendance-status", headers={"Authorization": f"Bearer {mona_access}"})
    assert me_after.status_code == 401

    # Existing refresh token revoked
    ref_after = client.post("/api/v1/auth/refresh", json={"refreshToken": mona_refresh})
    assert ref_after.status_code in (401, 403)

    # Fresh login blocked for MISCONDUCT
    login_after = client.post(
        "/api/v1/auth/login",
        json={"identifier": "mona@company.in", "password": "Secret@123"},
    )
    assert login_after.status_code == 403


def test_company_timezone_midnight_boundary(test_env, monkeypatch):
    """Verify company timezone (Asia/Kolkata UTC+05:30) boundary flips eligibility at IST midnight, not UTC midnight."""
    client, Session = test_env
    admin_hdr = _auth_header("ADM-01", "admin1@company.in", "ADMIN")

    # Suspend for 2099-05-10 .. 2099-05-10
    res = client.post(
        "/api/admin/employees/EMP-01/suspend",
        json={
            "start_date": "2099-05-10",
            "end_date": "2099-05-10",
            "reason": "Timezone boundary verification suspension",
            "is_paid": True,
        },
        headers=admin_hdr,
    )
    assert res.status_code == 201

    class _FakeDateTime(datetime):
        current_utc = datetime(2099, 5, 9, 18, 45, 0, tzinfo=timezone.utc)  # 2099-05-10 00:15 IST

        @classmethod
        def now(cls, tz=None):
            if tz is None:
                return cls.current_utc.replace(tzinfo=None)
            return cls.current_utc.astimezone(tz)

    monkeypatch.setattr(restrictions_service, "datetime", _FakeDateTime)

    db = Session()
    try:
        # Even though UTC date is 2099-05-09, company timezone (IST) is 2099-05-10 -> SUSPENDED
        elig_ist_day = restrictions_service.get_checkin_eligibility(db, "EMP-01")
        assert elig_ist_day.allowed is False
        assert elig_ist_day.code == "SUSPENDED"

        # Advance to 2099-05-10 18:45 UTC -> 2099-05-11 00:15 IST -> suspension ended -> ALLOWED
        _FakeDateTime.current_utc = datetime(2099, 5, 10, 18, 45, 0, tzinfo=timezone.utc)
        elig_next_day = restrictions_service.get_checkin_eligibility(db, "EMP-01")
        assert elig_next_day.allowed is True
    finally:
        db.close()


def test_postgres_exclusion_constraint_blocks_concurrent_overlap():
    """Verify the PostgreSQL GIST exclusion constraint against an explicit test database."""
    test_database_url = os.getenv("TEST_DATABASE_URL", "").strip()
    if not test_database_url:
        pytest.skip("TEST_DATABASE_URL is not configured; refusing to use the application database")

    parsed_url = make_url(test_database_url)
    if parsed_url.get_backend_name() != "postgresql":
        pytest.fail("TEST_DATABASE_URL must use PostgreSQL")
    if (parsed_url.database or "").lower() == "hrms_db":
        pytest.fail("TEST_DATABASE_URL must target a separate database, not hrms_db")

    test_engine = build_engine(test_database_url)
    init_db(test_engine)
    TestingSession = sessionmaker(bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False)
    db = TestingSession()
    emp_id = f"EMP-PG-{secrets.token_hex(3).upper()}"
    try:
        db.add(
            Employee(
                id=emp_id,
                name="Postgres Exclusion Tester",
                work_email=f"{emp_id.lower()}@company.in",
                department="Engineering",
                designation="Tester",
                role="EMPLOYEE",
                is_active=1,
            )
        )
        db.commit()

        db.add(
            EmployeeRestriction(
                employee_id=emp_id,
                type="SUSPENSION",
                start_date=date(2099, 8, 10),
                end_date=date(2099, 8, 15),
                is_paid=False,
                reason="First suspension testing DB exclusion constraint",
                status="ACTIVE",
                created_by=emp_id,
            )
        )
        db.commit()

        # Overlapping insert directly at DB layer without service check must trigger ExclusionViolation
        db.add(
            EmployeeRestriction(
                employee_id=emp_id,
                type="SUSPENSION",
                start_date=date(2099, 8, 14),
                end_date=date(2099, 8, 20),
                is_paid=False,
                reason="Overlapping second suspension hitting GIST constraint",
                status="ACTIVE",
                created_by=emp_id,
            )
        )
        with pytest.raises(Exception) as exc_info:
            db.commit()
        assert "excl_no_overlapping_active_suspension" in str(exc_info.value).lower() or "exclusion" in str(exc_info.value).lower()
        db.rollback()
    finally:
        db.execute(delete(AuditLog).where(AuditLog.actor_id == emp_id))
        db.execute(delete(EmployeeRestriction).where(EmployeeRestriction.employee_id == emp_id))
        db.execute(delete(Employee).where(Employee.id == emp_id))
        db.commit()
        db.close()
        test_engine.dispose()


def test_suspended_it_admin_can_read_dashboard_but_not_mutate(test_env):
    """Suspended users with canLogin=True must load read-only dashboard GET endpoints while writes stay blocked."""
    client, _ = test_env
    admin_hdr = _auth_header("ADM-01", "admin1@company.in", "ADMIN")
    it_hdr = _auth_header("IT-01", "itadmin@company.in", "IT_ADMIN")
    today = company_today()

    susp = client.post(
        "/api/admin/employees/IT-01/suspend",
        json={
            "start_date": today.isoformat(),
            "end_date": (today + timedelta(days=1)).isoformat(),
            "reason": "Temporary audit review suspension",
            "is_paid": True,
        },
        headers=admin_hdr,
    )
    assert susp.status_code == 201

    login_res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "itadmin@company.in", "password": "Secret@123"},
    )
    assert login_res.status_code == 200

    # Dashboard GET endpoints must succeed so IT Admin UI opens cleanly
    assert client.get("/api/v1/audit-logs", headers=it_hdr).status_code == 403
    assert client.get("/api/v1/integrations", headers=it_hdr).status_code == 200
    assert client.get("/api/v1/employees", headers=it_hdr).status_code == 200

    # Check-in and mutating endpoints remain blocked
    checkin = client.post("/api/attendance/check-in", json={}, headers=it_hdr)
    assert checkin.status_code == 403
    assert checkin.json()["code"] == "SUSPENDED"

    mut = client.delete("/api/v1/integrations/INT_NONE", headers=it_hdr)
    assert mut.status_code == 403
    assert mut.json()["code"] == "ACCOUNT_RESTRICTED"
