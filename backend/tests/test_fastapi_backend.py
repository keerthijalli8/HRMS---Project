"""Pytest suite for HRMS FastAPI backend (/api/v1/*, /api/hrms/*, and /api/state/*)."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import cast

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

# Force isolated SQLite database for automated test runs before importing app modules
TEST_DB_PATH = BACKEND_ROOT / "data" / "pytest_hrms.sqlite"
os.environ["DATABASE_URL"] = ""
os.environ["SQLITE_FALLBACK_PATH"] = "./data/pytest_hrms.sqlite"
os.environ["NODE_ENV"] = "test"

from app.core.config import normalize_database_url, resolve_database_url, settings  # noqa: E402
from app.core.database import Base, engine as default_engine, get_db, init_db  # noqa: E402
from app.core.security import CurrentUser  # noqa: E402
from app.db.seed import seed_database  # noqa: E402
from app.main import create_app  # noqa: E402


def _make_token(employee_id: str, email: str, role: str, user_id: str = "usr-test") -> str:
    return jwt.encode(
        {
            "userId": user_id,
            "employeeId": employee_id,
            "email": email,
            "role": role,
            "type": "access",
            "tv": 0,
        },
        settings.jwt_secret,
        algorithm="HS256",
    )


@pytest.fixture()
def client():
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()
    TEST_DB_PATH.parent.mkdir(parents=True, exist_ok=True)

    test_engine = create_engine(
        f"sqlite:///{TEST_DB_PATH.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    TestingSession = sessionmaker(
        bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    Base.metadata.drop_all(bind=test_engine)
    init_db(test_engine)
    with TestingSession() as db:
        seed_database(db)
        _attach_synthetic_tenant_context(
            db,
            [
                "SA-9001", "HR-9002", "MGR-9003", "EMP-9004",
                "EMP-1187", "MGR-1042", "HR-1001", "SA-1001",
                "ADM-1001", "IT-1001", "HR-1002", "MGR-1043",
                "TL-1001", "EMP-1002",
            ],
        )
        db.commit()

    app = create_app()

    open_sessions = []

    def override_get_db():
        db = TestingSession()
        open_sessions.append(db)
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as tc:
        yield tc

    for sess in open_sessions:
        sess.close()
    default_engine.dispose()
    test_engine.dispose()
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()


def test_postgres_url_normalization():
    url, is_pg = normalize_database_url(
        "postgresql://postgres:secret@localhost:5433/hrms_db",
        TEST_DB_PATH,
    )
    assert is_pg is True
    assert url == "postgresql+psycopg://postgres:secret@localhost:5433/hrms_db"


def test_development_database_rejects_remote_postgres_and_accepts_local_postgres():
    remote_url, remote_is_pg = resolve_database_url(
        environment="development",
        backend_env_url="",
        process_env_url="postgresql://user:secret@100.102.159.106:5433/hrms_db",
        sqlite_fallback_path=TEST_DB_PATH,
    )
    assert remote_is_pg is False
    assert remote_url.startswith("sqlite:///")

    local_url, local_is_pg = resolve_database_url(
        environment="development",
        backend_env_url="",
        process_env_url="postgresql://user:secret@127.0.0.1:5432/hrms_db",
        sqlite_fallback_path=TEST_DB_PATH,
    )
    assert local_is_pg is True
    assert local_url == "postgresql+psycopg://user:secret@127.0.0.1:5432/hrms_db"


def test_super_admin_can_generate_one_license_for_tenant(client: TestClient):
    from app.models.core import CompanyLicense, Organization, TenantRecord

    override_fn = client.app.dependency_overrides[get_db]
    db_gen = override_fn()
    db = next(db_gen)
    db.add(
        TenantRecord(
            id="TEN-LICENSE-GEN",
            name="License Test Company",
            domain="license-test.in",
            plan_name="Enterprise",
            status="Active",
            employees_count=25,
        )
    )
    db.add(
        Organization(
            id="ORG-LICENSE-GEN",
            name="License Test Company",
            tagline="License test organization",
            tenant_id=None,
            domain="license-test.in",
            plan_name="Enterprise",
            status="ACTIVE",
        )
    )
    db.commit()
    try:
        next(db_gen)
    except StopIteration:
        pass

    sa_token = _make_token("SA-1001", "sa@company.in", "SUPER_ADMIN", "usr-sa-1")
    hr_token = _make_token("HR-1002", "hr@company.in", "HR", "usr-hr-1")
    headers = {"Authorization": f"Bearer {sa_token}"}
    payload = {
        "tenantId": "TEN-LICENSE-GEN",
        "organizationId": "ORG-LICENSE-GEN",
        "company": "License Test Company",
        "planName": "Enterprise",
        "status": "Pending Activation",
        "issuedAt": "2026-12-11",
        "expiresAt": "2027-12-11",
        "meta": {"startsAt": "2026-12-11"},
    }

    created = client.post("/api/v1/platform/licenses", json=payload, headers=headers)
    assert created.status_code == 201
    assert created.json()["success"] is True
    assert created.json()["data"]["tenantId"] == "TEN-LICENSE-GEN"
    assert created.json()["data"]["organizationId"] == "ORG-LICENSE-GEN"
    assert created.json()["data"]["licenseKey"].startswith("TMHR-")

    tenant_list = client.get("/api/v1/tenants", headers=headers)
    assert tenant_list.status_code == 200
    tenant = next(
        item for item in tenant_list.json()["data"]
        if item["id"] == "TEN-LICENSE-GEN"
    )
    assert tenant["license"]["key"] == created.json()["data"]["licenseKey"]
    assert tenant["license"]["organizationId"] == "ORG-LICENSE-GEN"

    db_gen = override_fn()
    db = next(db_gen)
    persisted = db.scalars(
        select(CompanyLicense).where(CompanyLicense.tenant_id == "TEN-LICENSE-GEN")
    ).first()
    assert persisted is not None
    assert persisted.organization_id == "ORG-LICENSE-GEN"
    try:
        next(db_gen)
    except StopIteration:
        pass

    duplicate = client.post("/api/v1/platform/licenses", json=payload, headers=headers)
    assert duplicate.status_code == 409

    mismatched = client.post(
        "/api/v1/platform/licenses",
        json={**payload, "organizationId": "ORG-TECHNOMOLD"},
        headers=headers,
    )
    assert mismatched.status_code == 400

    forbidden = client.post(
        "/api/v1/platform/licenses",
        json=payload,
        headers={"Authorization": f"Bearer {hr_token}"},
    )
    assert forbidden.status_code == 403


def test_v1_and_compat_hrms_flow(client: TestClient):
    # Health checks
    v1_health = client.get("/api/v1/health")
    assert v1_health.status_code == 200
    assert v1_health.json()["service"] == "hrms-fastapi-backend"
    assert v1_health.json()["database"]["connected"] is True

    compat_health = client.get("/api/hrms/health")
    assert compat_health.status_code == 200
    assert compat_health.json()["service"] == "hrms-dashboards-backend"

    sa_token = _make_token("SA-1001", "sa@technomold.in", "SUPER_ADMIN", "usr-sa")
    hr_token = _make_token("HR-1002", "hr@technomold.in", "HR", "usr-hr")
    emp_token = _make_token("EMP-1187", "lokesh@technomold.in", "EMPLOYEE", "usr-emp")

    login_res = client.post(
        "/api/v1/auth/login",
            json={"identifier": "sa@company.in", "password": "Super@123"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["accessToken"]
    sa_token = login_res.json()["accessToken"]

    admin_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "admin@company.in", "password": "Admin@123"},
    )
    assert admin_login.status_code == 200
    admin_token = admin_login.json()["accessToken"]

    # Verify /api/v1/auth/me and /api/v1/organization seeded row
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {hr_token}"})
    assert me.status_code == 200
    assert me.json()["user"]["employeeId"] == "HR-1002"

    org = client.get(
        "/api/v1/organization?tenantId=TEN-TECHNOMOLD",
        headers={"Authorization": f"Bearer {sa_token}"},
    )
    assert org.status_code == 200
    assert org.json()["data"]["name"] == "Technomold IT Solutions"

    # Create department & employee via /api/hrms/*
    dept = client.post(
        "/api/hrms/departments",
        headers={"Authorization": f"Bearer {hr_token}"},
        json={"name": "Product Design", "code": "DES", "headName": "Asha"},
    )
    assert dept.status_code == 201

    emp = client.post(
        "/api/hrms/employees",
        headers={"Authorization": f"Bearer {hr_token}"},
        json={
            "id": "EMP-1187",
            "name": "Lokesh",
            "workEmail": "lokesh@technomold.in",
            "department": "Engineering",
            "designation": "Developer",
        },
    )
    # EMP-1187 is supplied by the test seed; creation must reject the duplicate.
    assert emp.status_code == 400

    # Employee creates leave request & HR approves
    lv = client.post(
        "/api/hrms/leaves",
        headers={"Authorization": f"Bearer {emp_token}"},
        json={"leaveType": "Casual", "startDate": "2026-12-01", "endDate": "2026-12-02", "days": 2},
    )
    assert lv.status_code == 201
    lv_id = lv.json()["id"]

    approve = client.patch(
        f"/api/hrms/leaves/{lv_id}",
        headers={"Authorization": f"Bearer {hr_token}"},
        json={"status": "Approved"},
    )
    assert approve.status_code == 200

    # Recruitment & Offboarding endpoints (v1)
    job = client.post(
        "/api/v1/recruitment/jobs",
        headers={"Authorization": f"Bearer {hr_token}"},
        json={"title": "QA Engineer", "department": "Engineering"},
    )
    assert job.status_code == 201

    off = client.post(
        "/api/v1/offboarding",
        headers={"Authorization": f"Bearer {hr_token}"},
        json={"employeeId": "EMP-1187", "lastWorkingDay": "2026-12-31"},
    )
    assert off.status_code == 201

    # State endpoint compatibility
    put_state = client.put(
        "/api/state/sa_tenants_v1",
        headers={"Authorization": f"Bearer {hr_token}"},
        json={"value": '[{"id":"TEN-1","name":"Technomold"}]'},
    )
    assert put_state.status_code == 200

    get_state = client.get("/api/state", headers={"Authorization": f"Bearer {emp_token}"})
    assert get_state.status_code == 200
    assert "Technomold" in get_state.json()["data"]["sa_tenants_v1"]

    # Employee Check-In then Check-Out persistence (same day updates one record)
    from app.core.security import today_ist

    today_str = today_ist()
    att_in = client.post(
        "/api/hrms/attendance",
        headers={"Authorization": f"Bearer {emp_token}"},
        json={"workDate": today_str, "checkIn": "09:30:00", "workMode": "office"},
    )
    assert att_in.status_code == 201
    att_id = att_in.json()["id"]

    att_out = client.post(
        "/api/hrms/attendance",
        headers={"Authorization": f"Bearer {emp_token}"},
        json={"workDate": today_str, "checkOut": "18:30:00", "workMode": "office"},
    )
    assert att_out.status_code == 201
    assert att_out.json()["id"] == att_id
    assert att_out.json()["updated"] is True

    att_list = client.get(
        f"/api/hrms/attendance?workDate={today_str}",
        headers={"Authorization": f"Bearer {emp_token}"},
    )
    assert att_list.status_code == 200
    assert att_list.json()["count"] == 1
    assert att_list.json()["data"][0]["check_in"] == "09:30:00"
    assert att_list.json()["data"][0]["check_out"] == "18:30:00"

    # Suspension + attendance guard + approval reversal flow
    susp = client.post(
        "/api/hrms/suspensions",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "employeeId": "EMP-1187",
            "confirmEmployeeId": "EMP-1187",
            "actionType": "TEMPORARY_SUSPENSION",
            "reason": "Audit review",
            "remarks": "Temporary block",
            "startDate": today_str,
            "endDate": "2099-12-31",
        },
    )
    assert susp.status_code == 201
    action_id = susp.json()["data"]["id"]

    blocked_att = client.post(
        "/api/hrms/attendance",
        headers={"Authorization": f"Bearer {emp_token}"},
        json={"workDate": today_str, "checkIn": "09:30"},
    )
    assert blocked_att.status_code == 403
    assert blocked_att.json()["code"] == "EMPLOYEE_SUSPENDED"

    cancel_req = client.post(
        f"/api/hrms/suspensions/{action_id}/requests",
        headers={"Authorization": f"Bearer {emp_token}"},
        json={"reason": "Cleared"},
    )
    assert cancel_req.status_code == 201
    req_id = cancel_req.json()["id"]

    approve_req = client.patch(
        f"/api/hrms/approval-requests/{req_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"decision": "APPROVED", "reviewReason": "Approved"},
    )
    assert approve_req.status_code == 200
    assert approve_req.json()["access"]["canCheckIn"] is True


def _seed_test_employee(client: TestClient, suffix: str = "") -> None:
    """Insert test employee EMP-1187 without duplicating seeded SA-9001 (sa@company.in)."""
    import hashlib
    from app.models.core import Employee, UserAccount

    salt = f"testsalt{suffix}"
    emp_hash = hashlib.pbkdf2_hmac("sha512", b"Employee@123", salt.encode("utf-8"), 1000, dklen=64).hex()

    override_fn = client.app.dependency_overrides[get_db]
    db_gen = override_fn()
    db = next(db_gen)
    try:
        employee = db.query(Employee).filter(Employee.id == "EMP-1187").first()
        if not employee:
            employee = Employee(id="EMP-1187")
            db.add(employee)
        employee.name = "Lokesh Kumar"
        employee.work_email = "lokesh@company.in"
        employee.department = "Engineering"
        employee.designation = "Software Engineer"
        employee.role = "EMPLOYEE"
        employee.is_active = 1

        account = db.query(UserAccount).filter(UserAccount.employee_id == "EMP-1187").first()
        if not account:
            account = UserAccount(id=f"usr-emp{suffix}", employee_id="EMP-1187")
            db.add(account)
        account.email = "lokesh@company.in"
        account.password_hash = f"{salt}:{emp_hash}"
        account.role = "EMPLOYEE"
        account.is_locked = 0
        db.commit()
    finally:
        db_gen.close()


def _attach_synthetic_tenant_context(db: Session, employee_ids: list[str]) -> None:
    """Give synthetic JWT identities the same verified tenant context as production users."""
    from app.models.core import Employee, Organization, TenantRecord, UserAccount

    tenant = db.get(TenantRecord, "TEN-TECHNOMOLD") or db.get(TenantRecord, "TEN-SYNTHETIC")
    if not tenant:
        tenant = TenantRecord(id="TEN-SYNTHETIC", name="Synthetic Test Tenant", status="Active")
        db.add(tenant)
        db.flush()
    organization = db.query(Organization).filter(Organization.tenant_id == tenant.id).first()
    if not organization:
        organization = Organization(
            id="ORG-SYNTHETIC",
            name="Synthetic Test Organization",
            tagline="Test organization",
            tenant_id=tenant.id,
            status="ACTIVE",
        )
        db.add(organization)
        db.flush()

    db.flush()
    for employee_id in employee_ids:
        employee = db.get(Employee, employee_id)
        if not employee:
            continue
        employee.organization_id = organization.id
        account = db.query(UserAccount).filter(UserAccount.employee_id == employee_id).first()
        if not account:
            db.add(
                UserAccount(
                    id=f"usr-synthetic-{employee_id}",
                    employee_id=employee_id,
                    email=employee.work_email,
                    password_hash="synthetic-test-only",
                    role=employee.role,
                    is_locked=0,
                )
            )


def test_step1_extended_and_step2_v1_endpoints(client: TestClient):
    _seed_test_employee(client, "2")

    sa_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "sa@company.in", "password": "Super@123"},
    )
    assert sa_login.status_code == 200
    sa_headers = {"Authorization": f"Bearer {sa_login.json()['accessToken']}"}

    admin_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "admin@company.in", "password": "Admin@123"},
    )
    assert admin_login.status_code == 200
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['accessToken']}"}

    emp_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "EMP-1187", "password": "Employee@123"},
    )
    assert emp_login.status_code == 200
    emp_headers = {"Authorization": f"Bearer {emp_login.json()['accessToken']}"}

    # Step 1: profile update, settings, permissions, tenants, dept patch/delete, applicants, offboarding
    prof_res = client.put(
        "/api/v1/auth/profile",
        headers=emp_headers,
        json={"phone": "+91 90000 12345", "profile": {"city": "Hyderabad", "bloodGroup": "O+"}},
    )
    assert prof_res.status_code == 200
    assert prof_res.json()["user"]["phone"] == "+91 90000 12345"

    me_res = client.get("/api/v1/auth/me", headers=emp_headers)
    assert me_res.status_code == 200
    assert me_res.json()["user"]["profile"]["city"] == "Hyderabad"

    settings_put = client.put(
        "/api/v1/settings/me",
        headers=emp_headers,
        json={"settings": {"density": "compact", "timezone": "Asia/Kolkata (IST UTC+5:30)"}},
    )
    assert settings_put.status_code == 200
    assert client.get("/api/v1/settings/me", headers=emp_headers).json()["data"]["density"] == "compact"

    perm_put = client.put(
        "/api/v1/permissions",
        headers=admin_headers,
        json={"roleKey": "HR MANAGER", "permissions": {"modules": {"Leaves": True}}},
    )
    assert perm_put.status_code == 200
    assert "HR MANAGER" in client.get("/api/v1/permissions", headers=admin_headers).json()["data"]

    tenant_create = client.post(
        "/api/v1/tenants",
        headers=sa_headers,
        json={"name": "Acme Tech", "domain": "acme.in", "planName": "Growth"},
    )
    assert tenant_create.status_code == 201
    tenant_id = tenant_create.json()["id"]
    assert client.patch(
        f"/api/v1/tenants/{tenant_id}",
        headers=sa_headers,
        json={"employeesCount": 42},
    ).status_code == 200
    assert any(t["id"] == tenant_id for t in client.get("/api/v1/tenants", headers=sa_headers).json()["data"])

    dept_post = client.post(
        "/api/v1/departments",
        headers=admin_headers,
        json={"name": "Platform QA", "code": "PQA", "description": "Quality Engineering"},
    )
    assert dept_post.status_code == 201
    dept_id = dept_post.json()["id"]
    assert client.patch(
        f"/api/v1/departments/{dept_id}",
        headers=admin_headers,
        json={"status": "Active", "headName": "Priya Nair"},
    ).status_code == 200
    assert client.delete(f"/api/v1/departments/{dept_id}", headers=admin_headers).status_code == 200

    job_res = client.post(
        "/api/v1/recruitment/jobs",
        headers=admin_headers,
        json={"title": "FastAPI Engineer", "department": "Engineering"},
    )
    assert job_res.status_code == 201
    job_id = job_res.json()["id"]

    app_res = client.post(
        "/api/v1/recruitment/applicants",
        headers=admin_headers,
        json={"jobId": job_id, "fullName": "Kiran Rao", "email": "kiran@example.com"},
    )
    assert app_res.status_code == 201
    app_id = app_res.json()["id"]
    assert client.patch(
        f"/api/v1/recruitment/applicants/{app_id}",
        headers=admin_headers,
        json={"stage": "Interview"},
    ).status_code == 200
    assert client.get("/api/v1/recruitment/applicants", headers=admin_headers).json()["count"] >= 1

    off_res = client.post(
        "/api/v1/offboarding",
        headers=admin_headers,
        json={"employeeId": "EMP-9999", "employeeName": "Test Exit", "lastWorkingDay": "2026-12-31"},
    )
    assert off_res.status_code == 201
    off_id = off_res.json()["id"]
    assert client.patch(
        f"/api/v1/offboarding/{off_id}",
        headers=admin_headers,
        json={"clearanceStatus": "Clearance Pending", "checklist": {"itAssets": True}},
    ).status_code == 200

    # Step 2: Shifts + Assignments, Attendance Punch + Regularizations, Leaves, Holidays
    shift_res = client.post(
        "/api/v1/shifts",
        headers=admin_headers,
        json={"name": "Night", "code": "NGT", "startTime": "22:00", "endTime": "07:00"},
    )
    assert shift_res.status_code == 201
    shift_id = shift_res.json()["id"]

    assign_res = client.post(
        "/api/v1/shifts/assignments",
        headers=admin_headers,
        json={"employeeId": "EMP-1187", "shiftId": shift_id, "effectiveDate": "2026-12-01"},
    )
    assert assign_res.status_code == 201
    assert client.get("/api/v1/shifts/assignments", headers=emp_headers).json()["count"] >= 1

    from app.core.security import today_ist
    today_str = today_ist()
    assert client.post("/api/v1/attendance/punch-in", headers=emp_headers, json={"workDate": today_str}).status_code == 201
    assert client.post("/api/v1/attendance/punch-out", headers=emp_headers, json={"workDate": today_str}).status_code == 200
    assert client.get("/api/v1/attendance", headers=emp_headers).json()["count"] >= 1

    reg_res = client.post(
        "/api/v1/attendance/regularizations",
        headers=emp_headers,
        json={"workDate": "2026-12-01", "issueType": "Missed Punch", "correctedCheckIn": "09:15 AM", "reason": "Biometric offline"},
    )
    assert reg_res.status_code == 201
    reg_id = reg_res.json()["id"]
    assert client.patch(
        f"/api/v1/attendance/regularizations/{reg_id}",
        headers=admin_headers,
        json={"status": "Approved", "comment": "Verified"},
    ).status_code == 200

    lv_res = client.post(
        "/api/v1/leaves",
        headers=emp_headers,
        json={"leaveType": "Casual Leave", "startDate": "2026-12-20", "endDate": "2026-12-21", "days": 2, "reason": "Family trip"},
    )
    assert lv_res.status_code == 201
    lv_id = lv_res.json()["id"]
    assert lv_res.json()["balances"]["cl"] == 10.0

    assert client.patch(
        f"/api/v1/leaves/{lv_id}/review",
        headers=admin_headers,
        json={"status": "Approved", "comment": "Enjoy your break"},
    ).status_code == 200

    lv2 = client.post(
        "/api/v1/leaves",
        headers=emp_headers,
        json={"leaveType": "Sick Leave", "startDate": "2026-12-28", "endDate": "2026-12-28", "days": 1, "reason": "Clinic visit"},
    )
    assert lv2.status_code == 201
    assert client.post(f"/api/v1/leaves/{lv2.json()['id']}/withdraw", headers=emp_headers, json={}).status_code == 200

    hol_res = client.post(
        "/api/v1/holidays",
        headers=admin_headers,
        json={"title": "Year End Eve", "holidayDate": "2026-12-31", "category": "Company"},
    )
    assert hol_res.status_code == 201
    hol_id = hol_res.json()["id"]
    assert any(h["id"] == hol_id for h in client.get("/api/v1/holidays", headers=emp_headers).json()["data"])
    assert client.delete(f"/api/v1/holidays/{hol_id}", headers=admin_headers).status_code == 200


def test_step3_v1_endpoints(client: TestClient):
    _seed_test_employee(client, "3")

    sa_headers = {
        "Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'identifier': 'sa@company.in', 'password': 'Super@123'}).json()['accessToken']}"
    }
    admin_headers = {
        "Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'identifier': 'admin@company.in', 'password': 'Admin@123'}).json()['accessToken']}"
    }
    emp_headers = {
        "Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'identifier': 'EMP-1187', 'password': 'Employee@123'}).json()['accessToken']}"
    }

    # Tasks CRUD
    tsk_res = client.post(
        "/api/v1/tasks",
        headers=admin_headers,
        json={"title": "Verify Q4 Compliance", "assigneeId": "EMP-1187", "priority": "High", "dueDate": "2026-12-20"},
    )
    assert tsk_res.status_code == 201
    tsk_id = tsk_res.json()["id"]
    assert client.get("/api/v1/tasks", headers=emp_headers).json()["count"] >= 1
    assert client.patch(
        f"/api/v1/tasks/{tsk_id}",
        headers=emp_headers,
        json={"status": "In review", "progress": 100, "waitingForManager": True},
    ).status_code == 200
    assert client.delete(f"/api/v1/tasks/{tsk_id}", headers=admin_headers).status_code == 200

    # Announcements CRUD
    ann_res = client.post(
        "/api/v1/announcements",
        headers=admin_headers,
        json={"title": "Year End Town Hall", "message": "Join us on Friday", "priority": "Important"},
    )
    assert ann_res.status_code == 201
    ann_id = ann_res.json()["id"]
    assert client.get("/api/v1/announcements", headers=emp_headers).json()["count"] >= 1
    assert client.patch(
        f"/api/v1/announcements/{ann_id}",
        headers=admin_headers,
        json={"priority": "Urgent"},
    ).status_code == 200
    assert client.delete(f"/api/v1/announcements/{ann_id}", headers=admin_headers).status_code == 200

    # Notifications + read state
    notif_res = client.post(
        "/api/v1/notifications",
        headers=admin_headers,
        json={"employeeId": "EMP-1187", "title": "Payroll Note", "message": "Payslip updated"},
    )
    assert notif_res.status_code == 201
    notif_id = notif_res.json()["id"]
    assert client.patch(f"/api/v1/notifications/{notif_id}/read", headers=emp_headers, json={"isRead": True}).status_code == 200
    assert client.post("/api/v1/notifications/read-all", headers=emp_headers, json={}).status_code == 200

    # Support tickets
    tkt_res = client.post(
        "/api/v1/support/tickets",
        headers=emp_headers,
        json={"category": "Payroll", "subject": "Form 16 Query", "description": "Need Q3 certificate"},
    )
    assert tkt_res.status_code == 201
    tkt_id = tkt_res.json()["id"]
    assert client.patch(
        f"/api/v1/support/tickets/{tkt_id}",
        headers=emp_headers,
        json={"replyText": "Please check", "status": "Resolved", "rating": 5},
    ).status_code == 200
    assert client.get("/api/v1/support/tickets", headers=emp_headers).json()["count"] >= 1
    assert client.delete(f"/api/v1/support/tickets/{tkt_id}", headers=emp_headers).status_code == 200

    # Audit logs
    aud_res = client.post(
        "/api/v1/audit-logs",
        headers=sa_headers,
        json={"action": "policy.updated", "module": "Settings", "summary": "Updated attendance policy"},
    )
    assert aud_res.status_code == 201
    assert client.get("/api/v1/audit-logs", headers=sa_headers).json()["count"] >= 1


def test_step4_v1_endpoints(client: TestClient):
    _seed_test_employee(client, "4")

    sa_headers = {
        # Payroll and onboarding are tenant-scoped; use the organization admin fixture.
        "Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'identifier': 'admin@company.in', 'password': 'Admin@123'}).json()['accessToken']}"
    }
    emp_headers = {
        "Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'identifier': 'EMP-1187', 'password': 'Employee@123'}).json()['accessToken']}"
    }

    # Payroll run & payslip
    run_res = client.post(
        "/api/v1/payroll/runs",
        headers=sa_headers,
        json={"payPeriod": "2026-12-01", "employeeCount": 1, "totalGross": 70000, "totalDeductions": 5000, "totalNet": 65000},
    )
    assert run_res.status_code == 201
    run_id = run_res.json()["id"]
    # Phase 4 adds tenant_id directly to PayrollRun, so the owning tenant sees its own run immediately.
    assert client.get("/api/v1/payroll/runs", headers=sa_headers).json()["count"] == 1

    slip_res = client.post(
        "/api/v1/payroll/payslips",
        headers=sa_headers,
        json={
            "payrollRunId": run_id,
            "employeeId": "EMP-1187",
            "employeeName": "Lokesh Kumar",
            "payPeriod": "2026-12-01",
            "grossSalary": 70000,
            "totalDeductions": 5000,
            "netSalary": 65000,
        },
    )
    assert slip_res.status_code == 201
    assert client.get("/api/v1/payroll/runs", headers=sa_headers).json()["count"] >= 1
    assert client.get("/api/v1/payroll/payslips", headers=emp_headers).json()["count"] >= 1

    # LOP & Benefits
    lop_res = client.post(
        "/api/v1/payroll/lop",
        headers=sa_headers,
        json={
            "employeeId": "EMP-1187",
            "employeeName": "Lokesh Kumar",
            "payrollMonth": "December 2026",
            "fromDate": "2026-12-15",
            "toDate": "2026-12-15",
            "days": 1,
            "reason": "Unpaid absence",
            "deductionAmount": 2500,
        },
    )
    assert lop_res.status_code == 201
    lop_id = lop_res.json()["id"]
    assert client.patch(f"/api/v1/payroll/lop/{lop_id}", headers=sa_headers, json={"status": "Approved"}).status_code == 200
    assert client.get("/api/v1/payroll/lop", headers=emp_headers).json()["count"] >= 1

    assert client.put(
        "/api/v1/benefits",
        headers=sa_headers,
        json={"companyId": "NEX-IND", "activeKeys": ["basic_salary", "hra", "pf_employee"]},
    ).status_code == 200
    assert "hra" in client.get("/api/v1/benefits?companyId=NEX-IND", headers=emp_headers).json()["activeKeys"]

    # Performance
    perf_res = client.post(
        "/api/v1/performance",
        headers=emp_headers,
        json={"cycle": "Q3 FY27", "goals": [{"id": "G-1", "title": "API Migration"}], "overallScore": 88},
    )
    assert perf_res.status_code == 201
    perf_id = perf_res.json()["id"]
    assert client.patch(
        f"/api/v1/performance/{perf_id}",
        headers=sa_headers,
        json={"rating": "Outstanding", "overallScore": 92},
    ).status_code == 200
    assert client.get("/api/v1/performance", headers=emp_headers).json()["count"] >= 1

    # Documents & Onboarding
    doc_res = client.post(
        "/api/v1/documents",
        headers=emp_headers,
        json={"name": "PAN_Card.pdf", "category": "Identity", "fileSize": "0.5 MB"},
    )
    assert doc_res.status_code == 201
    doc_id = doc_res.json()["id"]
    assert client.patch(f"/api/v1/documents/{doc_id}", headers=sa_headers, json={"status": "Verified"}).status_code == 200
    assert client.get("/api/v1/documents", headers=emp_headers).json()["count"] >= 1
    assert client.delete(f"/api/v1/documents/{doc_id}", headers=sa_headers).status_code == 200

    onb_res = client.post(
        "/api/v1/onboarding/candidates",
        headers=sa_headers,
        json={"name": "Asha Nair", "email": "asha@company.in", "roleTitle": "Backend Dev"},
    )
    assert onb_res.status_code == 201
    onb_id = onb_res.json()["id"]
    assert client.patch(
        f"/api/v1/onboarding/candidates/{onb_id}",
        headers=sa_headers,
        json={"round1Status": "Approved", "status": "Ready to Join"},
    ).status_code == 200
    assert client.get("/api/v1/onboarding/candidates", headers=sa_headers).json()["count"] >= 1


def test_step5_it_assets_and_seed(client: TestClient):
    sa_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "admin@company.in", "password": "Admin@123"},
    )
    assert sa_login.status_code == 200
    sa_headers = {"Authorization": f"Bearer {sa_login.json()['accessToken']}"}

    # Verify seeded benefits, announcements, holidays, shifts, assets, software
    assert client.get("/api/v1/benefits?companyId=NEX-IND", headers=sa_headers).json()["activeKeys"]
    assert client.get("/api/v1/announcements", headers=sa_headers).json()["count"] >= 1
    assert client.get("/api/v1/holidays", headers=sa_headers).json()["count"] >= 5
    assert client.get("/api/v1/shifts", headers=sa_headers).json()["count"] >= 3
    assert client.get("/api/v1/it/assets", headers=sa_headers).json()["count"] >= 2
    assert client.get("/api/v1/it/software", headers=sa_headers).json()["count"] >= 2

    asset_res = client.post(
        "/api/v1/it/assets",
        headers=sa_headers,
        json={"assetTag": "TM-MON-009", "name": "Dell UltraSharp 27", "category": "Monitor"},
    )
    assert asset_res.status_code == 201
    asset_id = asset_res.json()["id"]
    assert client.patch(
        f"/api/v1/it/assets/{asset_id}",
        headers=sa_headers,
        json={"assignedToId": "EMP-9004", "assignedToName": "Rohan Varma", "status": "assigned"},
    ).status_code == 200

    sw_res = client.post(
        "/api/v1/it/software",
        headers=sa_headers,
        json={"name": "JetBrains All Products", "vendor": "JetBrains", "totalSeats": 30, "usedSeats": 12},
    )
    assert sw_res.status_code == 201
    sw_id = sw_res.json()["id"]
    assert client.patch(
        f"/api/v1/it/software/{sw_id}",
        headers=sa_headers,
        json={"usedSeats": 15},
    ).status_code == 200


def test_attendance_authorization_and_filtering(client: TestClient):
    _seed_test_employee(client, "att")

    emp_a_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "rohan.varma@company.in", "password": "Employee@123"},
    )
    assert emp_a_login.status_code == 200
    emp_a_headers = {"Authorization": f"Bearer {emp_a_login.json()['accessToken']}"}

    emp_b_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "EMP-1187", "password": "Employee@123"},
    )
    assert emp_b_login.status_code == 200
    emp_b_headers = {"Authorization": f"Bearer {emp_b_login.json()['accessToken']}"}

    hr_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "hr.admin@company.in", "password": "Admin@123"},
    )
    assert hr_login.status_code == 200
    hr_headers = {"Authorization": f"Bearer {hr_login.json()['accessToken']}"}

    # Seed distinct attendance dates for Employee A (EMP-9004), Employee B (EMP-1187), and HR (HR-9002)
    assert client.post("/api/v1/attendance/punch-in", headers=emp_a_headers, json={"workDate": "2026-11-10"}).status_code == 201
    assert client.post("/api/v1/attendance/punch-in", headers=emp_a_headers, json={"workDate": "2026-11-20"}).status_code == 201
    assert client.post("/api/v1/attendance/punch-in", headers=emp_b_headers, json={"workDate": "2026-11-15"}).status_code == 201
    assert client.post("/api/v1/attendance/punch-in", headers=hr_headers, json={"workDate": "2026-11-18"}).status_code == 201

    # 1. Employee A retrieves own attendance (no employeeId, exact employeeId, case-insensitive employeeId)
    own_default = client.get("/api/v1/attendance", headers=emp_a_headers)
    assert own_default.status_code == 200
    assert own_default.json()["count"] == 2
    assert {row["employeeId"] for row in own_default.json()["data"]} == {"EMP-9004"}

    own_explicit = client.get("/api/v1/attendance?employeeId=emp-9004", headers=emp_a_headers)
    assert own_explicit.status_code == 200
    assert own_explicit.json()["count"] == 2
    assert {row["employeeId"] for row in own_explicit.json()["data"]} == {"EMP-9004"}

    # 2. Employee A cannot query Employee B, HR, or arbitrary IDs (must return 403, never 200 with Employee A data)
    other_emp_res = client.get("/api/v1/attendance?employeeId=EMP-1187", headers=emp_a_headers)
    assert other_emp_res.status_code == 403
    hr_emp_res = client.get("/api/v1/attendance?employeeId=HR-9002", headers=emp_a_headers)
    assert hr_emp_res.status_code == 403

    # 3. HR retrieves Employee A's attendance
    hr_emp_a = client.get("/api/v1/attendance?employeeId=EMP-9004", headers=hr_headers)
    assert hr_emp_a.status_code == 200
    assert hr_emp_a.json()["count"] == 2
    assert {row["employeeId"] for row in hr_emp_a.json()["data"]} == {"EMP-9004"}

    # 4. HR retrieves Employee B's attendance next
    hr_emp_b = client.get("/api/v1/attendance?employeeId=EMP-1187", headers=hr_headers)
    assert hr_emp_b.status_code == 200
    assert hr_emp_b.json()["count"] == 1
    assert [row["workDate"] for row in hr_emp_b.json()["data"]] == ["2026-11-15"]
    assert {row["employeeId"] for row in hr_emp_b.json()["data"]} == {"EMP-1187"}

    # 5. HR retrieves Employee A's attendance again (and HR's own ID) - must not return Employee B's records
    hr_emp_a_again = client.get("/api/v1/attendance?employeeId=EMP-9004", headers=hr_headers)
    assert hr_emp_a_again.status_code == 200
    assert hr_emp_a_again.json()["count"] == 2
    assert {row["employeeId"] for row in hr_emp_a_again.json()["data"]} == {"EMP-9004"}

    hr_own = client.get("/api/v1/attendance?employeeId=HR-9002", headers=hr_headers)
    assert hr_own.status_code == 200
    assert hr_own.json()["count"] == 1
    assert [row["workDate"] for row in hr_own.json()["data"]] == ["2026-11-18"]

    # 6. Date range filters (fromDate & toDate) and invalid date validation
    range_res = client.get(
        "/api/v1/attendance?employeeId=EMP-9004&fromDate=2026-11-12&toDate=2026-11-25",
        headers=hr_headers,
    )
    assert range_res.status_code == 200
    assert [row["workDate"] for row in range_res.json()["data"]] == ["2026-11-20"]

    upper_res = client.get(
        "/api/v1/attendance?fromDate=2026-11-01&toDate=2026-11-12",
        headers=emp_a_headers,
    )
    assert upper_res.status_code == 200
    assert [row["workDate"] for row in upper_res.json()["data"]] == ["2026-11-10"]

    assert client.get("/api/v1/attendance?fromDate=25-11-2026", headers=hr_headers).status_code == 400
    assert client.get("/api/v1/attendance?fromDate=2026-11-20&toDate=2026-11-10", headers=hr_headers).status_code == 400

    # 7. Invalid employee ID returns 404 for HR
    invalid_emp_res = client.get("/api/v1/attendance?employeeId=INVALID-999", headers=hr_headers)
    assert invalid_emp_res.status_code == 404


def test_multi_employee_attendance_and_state_isolation(client: TestClient):
    _seed_test_employee(client, "iso")

    emp1_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "rohan.varma@company.in", "password": "Employee@123"},
    )
    assert emp1_login.status_code == 200
    emp1_headers = {"Authorization": f"Bearer {emp1_login.json()['accessToken']}"}

    emp2_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "EMP-1187", "password": "Employee@123"},
    )
    assert emp2_login.status_code == 200
    emp2_headers = {"Authorization": f"Bearer {emp2_login.json()['accessToken']}"}

    work_date = "2026-12-02"

    # Employee 1 checks in & checks out via /api/hrms/attendance
    p1_in = client.post(
        "/api/hrms/attendance",
        headers=emp1_headers,
        json={"workDate": work_date, "checkIn": "09:10:00", "workMode": "office"},
    )
    assert p1_in.status_code == 201
    p1_out = client.post(
        "/api/hrms/attendance",
        headers=emp1_headers,
        json={"workDate": work_date, "checkIn": "09:10:00", "checkOut": "18:05:00", "workMode": "office"},
    )
    assert p1_out.status_code == 201

    # Even if an old client attempts to sync attendance cache or employee-scoped keys into /api/state
    client.post(
        "/api/state/bulk",
        headers=emp1_headers,
        json={
            "entries": {
                "hrms_emp_attendance_today": '{"checkIn":"09:10:00","checkOut":"18:05:00"}',
                "hrms_emp_notifications": '[{"id":"n1"}]',
            }
        },
    )

    # Employee 2 logs in: must NOT receive Employee 1's attendance in /api/hrms/attendance, /api/v1/attendance, or /api/state
    emp2_state = client.get("/api/state", headers=emp2_headers)
    assert emp2_state.status_code == 200
    assert "hrms_emp_attendance_today" not in emp2_state.json()["data"]
    assert "hrms_emp_notifications" not in emp2_state.json()["data"]

    emp2_today = client.get(f"/api/hrms/attendance?workDate={work_date}", headers=emp2_headers)
    assert emp2_today.status_code == 200
    assert emp2_today.json()["count"] == 0

    # Cross-employee query attempts from Employee 2 targeting Employee 1 (EMP-9004) are rejected with 403
    assert client.get(f"/api/hrms/attendance?employeeId=EMP-9004&workDate={work_date}", headers=emp2_headers).status_code == 403
    assert client.get("/api/v1/attendance/regularizations?employeeId=EMP-9004", headers=emp2_headers).status_code == 403

    # Employee 2 punches in/out even if body tries to spoof employeeId -> saved strictly under EMP-1187
    p2_in = client.post(
        "/api/hrms/attendance",
        headers=emp2_headers,
        json={"employeeId": "EMP-9004", "workDate": work_date, "checkIn": "10:15:00", "checkOut": "19:20:00"},
    )
    assert p2_in.status_code == 201

    emp2_check = client.get(f"/api/hrms/attendance?workDate={work_date}", headers=emp2_headers)
    assert emp2_check.json()["count"] == 1
    assert emp2_check.json()["data"][0]["employee_id"] == "EMP-1187"
    assert emp2_check.json()["data"][0]["check_in"] == "10:15:00"
    assert emp2_check.json()["data"][0]["check_out"] == "19:20:00"

    # Employee 1 logs back in -> original check-in/check-out remains completely unchanged
    emp1_recheck = client.get(f"/api/hrms/attendance?workDate={work_date}", headers=emp1_headers)
    assert emp1_recheck.json()["count"] == 1
    assert emp1_recheck.json()["data"][0]["employee_id"] == "EMP-9004"
    assert emp1_recheck.json()["data"][0]["check_in"] == "09:10:00"
    assert emp1_recheck.json()["data"][0]["check_out"] == "18:05:00"


def test_cross_dashboard_sync_and_rbac_across_all_portals(client: TestClient):
    """Verify Tests 1-5 across Employee, Team Lead, Manager, HR, Admin, IT Admin, and Super Admin."""
    from app.models.core import Department, Employee

    override_fn = client.app.dependency_overrides[get_db]
    db_gen = override_fn()
    db = next(db_gen)
    db.add_all(
        [
            Employee(id="SA-10", name="Super User", work_email="sa10@technomold.in", department="Executive", designation="Super Admin", role="SUPER_ADMIN", is_active=1),
            Employee(id="ADM-10", name="Admin User", work_email="adm10@technomold.in", department="Administration", designation="Admin", role="ADMIN", is_active=1),
            Employee(id="HR-10", name="HR Lead", work_email="hr10@technomold.in", department="Human Resources", designation="HR Manager", role="HR", is_active=1),
            Employee(id="MGR-10", name="Eng Manager", work_email="mgr10@technomold.in", department="Engineering", designation="Engineering Manager", role="MANAGER", is_active=1),
            Employee(id="TL-10", name="Team Lead", work_email="tl10@technomold.in", department="Engineering", designation="Tech Lead", role="TEAM_LEAD", is_active=1),
            Employee(id="IT-10", name="IT Admin", work_email="it10@technomold.in", department="IT", designation="IT Administrator", role="IT_ADMIN", is_active=1),
            Employee(id="EMP-A", name="Employee A", work_email="empa@technomold.in", department="Engineering", designation="Developer", role="EMPLOYEE", is_active=1),
            Employee(id="EMP-B", name="Employee B", work_email="empb@technomold.in", department="Engineering", designation="Developer", role="EMPLOYEE", is_active=1),
        ]
    )
    _attach_synthetic_tenant_context(
        db,
        ["SA-10", "ADM-10", "HR-10", "MGR-10", "TL-10", "IT-10", "EMP-A", "EMP-B"],
    )
    engineering = db.query(Department).filter(Department.name == "Engineering").first()
    if engineering:
        engineering.manager_id = "TL-10"
    db.commit()
    try:
        next(db_gen)
    except StopIteration:
        pass

    h = lambda eid, mail, role: {"Authorization": f"Bearer {_make_token(eid, mail, role, f'usr-{eid}')}"}
    sa_h = h("SA-10", "sa10@technomold.in", "SUPER_ADMIN")
    adm_h = h("ADM-10", "adm10@technomold.in", "ADMIN")
    hr_h = h("HR-10", "hr10@technomold.in", "HR")
    mgr_h = h("MGR-10", "mgr10@technomold.in", "MANAGER")
    tl_h = h("TL-10", "tl10@technomold.in", "TEAM_LEAD")
    it_h = h("IT-10", "it10@technomold.in", "IT_ADMIN")
    empa_h = h("EMP-A", "empa@technomold.in", "EMPLOYEE")
    empb_h = h("EMP-B", "empb@technomold.in", "EMPLOYEE")

    # Test 1 & Test 2: Employee A checks in via /v1/attendance/punch-in -> reflected in HR, Admin, Manager, Team Lead; blocked for Employee B
    work_date = "2026-12-03"
    pin = client.post("/api/v1/attendance/punch-in", headers=empa_h, json={"workDate": work_date, "workMode": "office"})
    assert pin.status_code == 201

    for portal_name, portal_headers in [("HR", hr_h), ("Admin", adm_h), ("Manager", mgr_h), ("Team Lead", tl_h)]:
        res = client.get(f"/api/v1/attendance?employeeId=EMP-A&fromDate={work_date}&toDate={work_date}", headers=portal_headers)
        assert res.status_code == 200, f"{portal_name} failed to view Employee A attendance: {res.text}"
        assert res.json()["count"] == 1
        assert res.json()["data"][0]["employeeId"] == "EMP-A"

    assert client.get(f"/api/v1/attendance?employeeId=EMP-A&fromDate={work_date}&toDate={work_date}", headers=empb_h).status_code == 403

    # Test 3: Leave Workflow (Employee A applies -> HR reviews -> Employee A balance updated)
    bal_before = client.get("/api/v1/leaves/balances", headers=empa_h).json()["data"]["casual"]["available"]
    lv = client.post("/api/v1/leaves", headers=empa_h, json={"leaveType": "Casual", "startDate": "2026-12-10", "endDate": "2026-12-11", "days": 2, "reason": "Personal trip"})
    assert lv.status_code == 201
    lv_id = lv.json()["id"]

    hr_leaves = client.get("/api/v1/leaves?employeeId=EMP-A", headers=hr_h)
    assert hr_leaves.status_code == 200
    assert any(item["id"] == lv_id for item in hr_leaves.json()["data"])

    hr_rev = client.patch(f"/api/v1/leaves/{lv_id}/review", headers=hr_h, json={"status": "Approved", "comment": "Approved by HR"})
    assert hr_rev.status_code == 200
    assert hr_rev.json()["data"]["status"] == "Approved"

    bal_after = client.get("/api/v1/leaves/balances", headers=empa_h).json()["data"]["casual"]["available"]
    assert bal_after == bal_before - 2

    # Team Lead can also list/review regularizations, submit performance feedback, and delete tasks
    reg = client.post("/api/v1/attendance/regularizations", headers=empa_h, json={"workDate": work_date, "issueType": "Missed Check-out", "correctedCheckOut": "06:30 PM", "reason": "System rebooted before punch out"})
    assert reg.status_code == 201
    reg_id = reg.json()["id"]
    assert client.patch(f"/api/v1/attendance/regularizations/{reg_id}", headers=tl_h, json={"status": "Approved", "comment": "Verified"}).status_code == 200

    perf = client.post("/api/v1/performance", headers=tl_h, json={"employeeId": "EMP-A", "cycle": "Q3 FY27", "overallScore": 90, "feedback": [{"text": "Strong delivery"}]})
    assert perf.status_code == 201

    tsk = client.post("/api/v1/tasks", headers=tl_h, json={"title": "Audit Sprint Task", "assigneeId": "EMP-A"})
    assert tsk.status_code == 201
    assert client.delete(f"/api/v1/tasks/{tsk.json()['id']}", headers=tl_h).status_code == 200

    # Test 4: Employee Creation & Visibility across portals
    created = client.post(
        "/api/v1/employees",
        headers=adm_h,
        json={"id": "EMP-NEW1", "name": "New Joiner", "workEmail": "new.joiner@technomold.in", "department": "Engineering", "designation": "QA Engineer", "role": "EMPLOYEE"},
    )
    assert created.status_code == 201
    for portal_headers in [hr_h, adm_h, mgr_h, tl_h, it_h, sa_h]:
        emps = client.get("/api/v1/employees", headers=portal_headers)
        assert emps.status_code == 200
        assert any(e["id"] == "EMP-NEW1" for e in emps.json()["data"])

    # IT Admin: Assets create/update/assign, Software create/update, Audit logs read, Support tickets list/update
    asset_res = client.post("/api/v1/it/assets", headers=it_h, json={"assetTag": "TM-LAP-901", "name": "ThinkPad X1", "category": "Laptop", "serialNumber": "SN901"})
    assert asset_res.status_code == 201
    asset_id = asset_res.json()["id"]
    assert client.patch(f"/api/v1/it/assets/{asset_id}", headers=it_h, json={"assignedToId": "EMP-A", "assignedToName": "Employee A", "status": "assigned"}).status_code == 200

    sw_res = client.post("/api/v1/it/software", headers=it_h, json={"name": "Figma Enterprise", "vendor": "Figma", "totalSeats": 25, "usedSeats": 10})
    assert sw_res.status_code == 201
    assert client.patch(f"/api/v1/it/software/{sw_res.json()['id']}", headers=it_h, json={"usedSeats": 12}).status_code == 200

    tkt = client.post("/api/v1/support/tickets", headers=adm_h, json={"category": "Database", "subject": "Check DB backup", "description": "Verify pg_dump cron", "priority": "High"})
    assert tkt.status_code == 201
    tkt_id = tkt.json()["id"]
    assert client.get("/api/v1/support/tickets", headers=it_h).status_code == 200
    assert client.patch(f"/api/v1/support/tickets/{tkt_id}", headers=it_h, json={"status": "In Progress", "assignedTo": "IT-10", "replyText": "Investigating now"}).status_code == 200
    assert client.get("/api/v1/audit-logs", headers=it_h).status_code == 403

    # Super Admin Organization update & HR Payroll run/payslip persistence
    assert client.put("/api/v1/organization", headers=adm_h, json={"name": "Technomold Corp", "tagline": "Updated Tagline"}).status_code == 200
    run_res = client.post("/api/v1/payroll/runs", headers=hr_h, json={"payPeriod": "December 2026", "status": "Disbursed", "employeeCount": 1, "totalGross": 80000, "totalDeductions": 5000, "totalNet": 75000})
    assert run_res.status_code == 201
    assert client.post("/api/v1/payroll/payslips", headers=hr_h, json={"payrollRunId": run_res.json()["id"], "employeeId": "EMP-A", "employeeName": "Employee A", "payPeriod": "December 2026", "grossSalary": 80000, "totalDeductions": 5000, "netSalary": 75000, "status": "Paid"}).status_code == 201


def test_pending_superadmin_admin_workspace_modules(client: TestClient):
    """Verify Super Admin billing/plans/licenses/modules, Admin integrations/workflows/subs, and Manager/TL projects/meetings/timesheets."""
    from app.models.core import Department, Employee

    override_fn = client.app.dependency_overrides[get_db]
    db_gen = override_fn()
    db = next(db_gen)
    db.add_all(
        [
            Employee(id="SA-20", name="Super Admin", work_email="sa20@technomold.in", department="Executive", designation="Super Admin", role="SUPER_ADMIN", is_active=1),
            Employee(id="ADM-20", name="Org Admin", work_email="adm20@technomold.in", department="Administration", designation="Admin", role="ADMIN", is_active=1),
            Employee(id="MGR-20", name="Eng Manager", work_email="mgr20@technomold.in", department="Engineering", designation="Manager", role="MANAGER", is_active=1),
            Employee(id="TL-20", name="Team Lead", work_email="tl20@technomold.in", department="Engineering", designation="Tech Lead", role="TEAM_LEAD", is_active=1),
            Employee(id="EMP-20", name="Developer A", work_email="emp20@technomold.in", department="Engineering", designation="Developer", role="EMPLOYEE", is_active=1),
            Employee(id="EMP-21", name="Developer B", work_email="emp21@technomold.in", department="Engineering", designation="Developer", role="EMPLOYEE", is_active=1),
        ]
    )
    _attach_synthetic_tenant_context(db, ["SA-20", "ADM-20", "MGR-20", "TL-20", "EMP-20", "EMP-21"])
    engineering = db.query(Department).filter(Department.name == "Engineering").first()
    if engineering:
        engineering.manager_id = "MGR-20"
    db.commit()
    try:
        next(db_gen)
    except StopIteration:
        pass

    h = lambda eid, mail, role: {"Authorization": f"Bearer {_make_token(eid, mail, role, f'usr-{eid}')}"}
    sa_h = h("SA-20", "sa20@technomold.in", "SUPER_ADMIN")
    adm_h = h("ADM-20", "adm20@technomold.in", "ADMIN")
    mgr_h = h("MGR-20", "mgr20@technomold.in", "MANAGER")
    tl_h = h("TL-20", "tl20@technomold.in", "TEAM_LEAD")
    emp20_h = h("EMP-20", "emp20@technomold.in", "EMPLOYEE")
    emp21_h = h("EMP-21", "emp21@technomold.in", "EMPLOYEE")

    # 1. Super Admin Billing
    assert client.get("/api/v1/billing/invoices", headers=adm_h).status_code == 403
    inv = client.post("/api/v1/billing/invoices", headers=sa_h, json={"company": "Technomold", "plan": "Enterprise", "amount": 5000, "tax": 900, "date": "2026-12-01", "dueDate": "2026-12-15"}).json()
    assert "id" in inv, inv
    invoice_id = inv["id"]
    assert client.patch(f"/api/v1/billing/invoices/{invoice_id}", headers=sa_h, json={"status": "Paid"}).json()["data"]["status"] == "Paid"
    assert client.post("/api/v1/billing/credits", headers=sa_h, json={"company": "Technomold", "type": "Add", "amount": 1000, "reason": "Promo credit"}).status_code == 201
    assert client.get("/api/v1/billing/credits", headers=sa_h).json()["count"] == 1
    assert client.delete(f"/api/v1/billing/invoices/{invoice_id}", headers=sa_h).status_code == 200

    # 2. Platform Plans, Licenses, Modules & Subscription Flow
    assert len(client.get("/api/v1/platform/plans", headers=adm_h).json()["data"]) >= 3
    pln = client.post("/api/v1/platform/plans", headers=sa_h, json={"name": "CustomScale", "price": 499, "annualPrice": 4999, "branches": 50, "storage": 500}).json()
    assert client.put(f"/api/v1/platform/plans/{pln['id']}", headers=sa_h, json={"name": "CustomScale", "price": 549, "status": "Active"}).status_code == 200
    assert client.delete(f"/api/v1/platform/plans/{pln['id']}", headers=sa_h).status_code == 200

    val_ok = client.post("/api/v1/platform/validate-license", headers=adm_h, json={"licenseKey": "TMHR-TECH-2026-IND1-0001"})
    assert val_ok.status_code == 200 and val_ok.json()["valid"] is True
    val_bad = client.post("/api/v1/platform/validate-license", headers=adm_h, json={"licenseKey": "INVALID-KEY"})
    assert val_bad.status_code == 200 and val_bad.json()["valid"] is False

    sub = client.post("/api/v1/platform/subscription-requests", headers=adm_h, json={"company": "Technomold", "contactPerson": "Admin", "email": "adm20@technomold.in", "phone": "9876543210", "address": "Hyderabad", "employees": 25, "plan": "Enterprise", "billing": "Annual", "perEmployeeRate": 3499, "amount": 87475}).json()
    assert sub["id"].startswith("REQ-")
    assert any(r["requestId"] == sub["id"] for r in client.get("/api/v1/platform/subscription-requests", headers=sa_h).json()["data"])

    mod = client.post("/api/v1/platform/modules", headers=sa_h, json={"name": "AI Copilot", "description": "HRMS Assistant", "category": "Analytics", "status": True}).json()
    assert client.patch(f"/api/v1/platform/modules/{mod['id']}", headers=sa_h, json={"name": "AI Copilot", "description": "Updated", "category": "Analytics", "status": False}).json()["data"]["status"] is False
    assert client.delete(f"/api/v1/platform/modules/{mod['id']}", headers=sa_h).status_code == 200

    # 3. Admin Integrations & Workflows
    integ = client.put("/api/v1/integrations", headers=adm_h, json={"name": "Slack Notify", "category": "Communication", "provider": "Slack", "connectionStatus": "Connected", "active": True}).json()
    assert any(i["id"] == integ["id"] for i in client.get("/api/v1/integrations", headers=adm_h).json()["data"])
    assert client.delete(f"/api/v1/integrations/{integ['id']}", headers=adm_h).status_code == 200

    wf = client.post("/api/v1/workflows", headers=adm_h, json={"tenantId": "org-001", "kind": "workflows", "name": "Leave Chain", "payload": {"name": "Leave Chain", "requestType": "Leave", "status": "Active"}}).json()
    assert len(client.get("/api/v1/workflows?tenantId=org-001", headers=adm_h).json()["data"]["workflows"]) == 1
    assert client.delete(f"/api/v1/workflows/{wf['id']}", headers=adm_h).status_code == 200

    # 4. Manager & Team Lead Projects, Meetings, and Timesheets
    prj = client.post("/api/v1/projects", headers=mgr_h, json={"code": "HRMS2", "name": "HRMS v2", "department": "Engineering", "priority": "High", "progress": 20}).json()
    assert prj["id"].startswith("PRJ_")
    assert client.patch(f"/api/v1/projects/{prj['id']}", headers=tl_h, json={"code": "HRMS2", "name": "HRMS v2", "department": "Engineering", "progress": 60, "status": "On Track"}).json()["data"]["progress"] == 60
    assert client.delete(f"/api/v1/projects/{prj['id']}", headers=tl_h).status_code == 200

    mtg = client.post("/api/v1/meetings", headers=mgr_h, json={"title": "Sprint Review", "type": "Team sync", "date": "2099-12-20", "startTime": "10:00 AM", "endTime": "11:00 AM", "location": "Conference Room"}).json()
    assert client.patch(f"/api/v1/meetings/{mtg['id']}", headers=mgr_h, json={"title": "Sprint Review Updated", "type": "Team sync", "date": "2099-12-21", "startTime": "11:00 AM", "endTime": "12:00 PM", "status": "Upcoming"}).json()["data"]["date"] == "2099-12-21"

    ts = client.post("/api/v1/timesheets", headers=emp20_h, json={"weekStart": "2026-11-23", "weekEnd": "2026-11-29", "totalHours": 40, "entries": [{"hours": 8}], "reason": "Sprint dev work"}).json()
    assert len(client.get("/api/v1/timesheets", headers=emp21_h).json()["data"]) == 0
    assert any(t["id"] == ts["id"] for t in client.get("/api/v1/timesheets", headers=tl_h).json()["data"])
    assert client.patch(f"/api/v1/timesheets/{ts['id']}/review", headers=tl_h, json={"status": "Approved", "comment": "Good work"}).json()["data"]["status"] == "Approved"


def test_employee_role_validation_and_user_sync(client: TestClient):
    override_fn = client.app.dependency_overrides[get_db]
    db_gen = override_fn()
    db = next(db_gen)
    try:
        _attach_synthetic_tenant_context(db, ["HR-1002"])
        db.commit()
    finally:
        db_gen.close()

    hr_h = {"Authorization": f"Bearer {_make_token('HR-1002', 'hr@company.in', 'HR', 'usr-hr-2')}"}
    admin_h = {"Authorization": f"Bearer {_make_token('ADM-1001', 'admin@company.in', 'ADMIN', 'usr-adm-1')}"}

    # HR profile endpoint works cleanly
    me = client.get("/api/v1/auth/me", headers=hr_h)
    assert me.status_code == 200
    assert me.json()["user"]["employeeId"] == "HR-1002"
    assert me.json()["user"]["role"] == "HR"

    # Reject placeholder / invalid role values (e.g. Swagger default "string")
    bad_patch = client.patch(
        "/api/v1/employees/HR-1002",
        headers=admin_h,
        json={"role": "string"},
    )
    assert bad_patch.status_code == 400

    # Valid role update keeps employee and user roles synchronized
    ok_patch = client.patch(
        "/api/v1/employees/HR-1002",
        headers=admin_h,
        json={"role": "hr_admin"},
    )
    assert ok_patch.status_code == 200
    assert ok_patch.json()["data"]["role"] == "HR_ADMIN"

    # New token with synced HR_ADMIN role authenticates cleanly
    hr_admin_h = {"Authorization": f"Bearer {_make_token('HR-1002', 'hr@company.in', 'HR_ADMIN', 'usr-hr-2')}"}
    assert client.get("/api/v1/employees", headers=hr_admin_h).status_code == 200
    assert client.get("/api/v1/announcements", headers=hr_admin_h).status_code == 200


class _AuthScalars:
    def __init__(self, value):
        self.value = value

    def first(self):
        return self.value


class _AuthSession:
    def __init__(self, account, employee, organization=None, tenant=None):
        from app.models.core import Employee, Organization, TenantRecord, UserAccount

        self.account = account
        self.employee = employee
        self.organization = organization
        self.tenant = tenant
        self.models = {
            Employee: employee,
            Organization: organization,
            TenantRecord: tenant,
            UserAccount: account,
        }

    def get(self, model, identity):
        record = self.models.get(model)
        return record if record is not None and record.id == identity else None

    def scalars(self, statement):
        from app.models.core import Employee, UserAccount

        model = statement.column_descriptions[0]["entity"]
        if model is UserAccount:
            return _AuthScalars(self.account)
        if model is Employee:
            return _AuthScalars(self.employee)
        return _AuthScalars(None)


def _make_auth_session(
    role="EMPLOYEE",
    organization_id="org-auth-test",
    tenant_id="tenant-auth-test",
    organization_status="ACTIVE",
    tenant_status="Active",
    is_locked=0,
):
    from app.models.core import Employee, Organization, TenantRecord, UserAccount

    employee = Employee(
        id="EMP-AUTH-TEST",
        name="Auth Test",
        work_email="auth-test@example.test",
        department="Engineering",
        designation="Engineer",
        role=role,
        is_active=1,
        organization_id=organization_id,
    )
    account = UserAccount(
        id="USR-AUTH-TEST",
        employee_id=employee.id,
        email="auth-test@example.test",
        password_hash="salt:hash",
        role=role,
        is_locked=is_locked,
    )
    organization = (
        Organization(
            id=organization_id,
            name="Auth Test Organization",
            tagline="",
            tenant_id=tenant_id,
            status=organization_status,
        )
        if organization_id
        else None
    )
    tenant = (
        TenantRecord(id=tenant_id, name="Auth Test Tenant", status=tenant_status)
        if tenant_id
        else None
    )
    return _AuthSession(account, employee, organization, tenant), account


def _patch_auth_access_status(monkeypatch):
    from app.core import security
    from app.routers.v1 import auth as auth_router

    def active_access(db, employee_id):
        assert db is not None
        return {
            "employeeId": employee_id,
            "status": "ACTIVE",
            "canLogin": True,
            "canCheckIn": True,
            "canCheckOut": True,
        }

    def verify_password(password, stored_hash):
        return bool(password and stored_hash)

    monkeypatch.setattr(security, "get_employee_access_status", active_access)
    monkeypatch.setattr(auth_router, "get_employee_access_status", active_access)
    monkeypatch.setattr(auth_router, "verify_pbkdf2_password", verify_password)


def _authenticate_test_account(session, account):
    from fastapi.security import HTTPAuthorizationCredentials

    from app.core.security import authenticate, issue_access_token

    token = issue_access_token(account.id, account.employee_id, account.email, account.role)
    return authenticate(HTTPAuthorizationCredentials(scheme="Bearer", credentials=token), session)


def _login_test_account(session, account):
    from app.routers.v1 import auth as auth_router

    return auth_router.swagger_login(
        auth_router.LoginRequest(identifier=account.email, password="pass"),
        session,
    )


def test_phase1_authentication_resolves_valid_tenant_context(monkeypatch):
    _patch_auth_access_status(monkeypatch)
    session, account = _make_auth_session()

    user = _authenticate_test_account(session, account)
    assert user.organization_id == "org-auth-test"
    assert user.tenant_id == "tenant-auth-test"
    assert user.organization_status == "ACTIVE"
    assert user.tenant_status == "Active"

    login = _login_test_account(session, account)
    assert set(login) == {"success", "accessToken", "tokenType", "user"}
    assert {"id", "employeeId", "name", "email", "role"}.issubset(set(login["user"]))
    assert login["user"]["employeeId"] == account.employee_id
    assert login["user"]["role"] == account.role


def test_phase1_authentication_allows_employee_without_organization(monkeypatch):
    from app.core.security import AppError, require_tenant_context

    _patch_auth_access_status(monkeypatch)
    session, account = _make_auth_session(organization_id=None, tenant_id=None)

    user = _authenticate_test_account(session, account)
    assert user.organization_id is None
    assert user.tenant_id is None
    assert user.organization_status is None
    assert user.tenant_status is None
    assert _login_test_account(session, account)["success"] is True
    with pytest.raises(AppError) as error:
        require_tenant_context(user)
    assert error.value.extra["code"] == "TENANT_CONTEXT_REQUIRED"


def test_phase1_authentication_allows_organization_without_tenant(monkeypatch):
    _patch_auth_access_status(monkeypatch)
    session, account = _make_auth_session(tenant_id=None)

    user = _authenticate_test_account(session, account)
    assert user.organization_id == "org-auth-test"
    assert user.tenant_id is None
    assert user.organization_status == "ACTIVE"
    assert user.tenant_status is None
    assert _login_test_account(session, account)["success"] is True


def test_phase1_authentication_rejects_suspended_tenant_on_login_and_requests(monkeypatch):
    from app.core.security import AppError

    _patch_auth_access_status(monkeypatch)
    session, account = _make_auth_session(tenant_status="Suspended")

    with pytest.raises(AppError) as auth_error:
        _authenticate_test_account(session, account)
    assert auth_error.value.extra["code"] == "TENANT_INACTIVE"

    with pytest.raises(AppError) as login_error:
        _login_test_account(session, account)
    assert login_error.value.extra["code"] == "TENANT_INACTIVE"


def test_phase1_authentication_rejects_suspended_organization(monkeypatch):
    from app.core.security import AppError

    _patch_auth_access_status(monkeypatch)
    session, account = _make_auth_session(organization_status="SUSPENDED")

    with pytest.raises(AppError) as error:
        _authenticate_test_account(session, account)
    assert error.value.extra["code"] == "ORGANIZATION_INACTIVE"
    with pytest.raises(AppError) as login_error:
        _login_test_account(session, account)
    assert login_error.value.extra["code"] == "ORGANIZATION_INACTIVE"


def test_phase1_authentication_rejects_locked_account_on_login_and_requests(monkeypatch):
    from app.core.security import AppError

    _patch_auth_access_status(monkeypatch)
    session, account = _make_auth_session(is_locked=1)

    with pytest.raises(AppError) as auth_error:
        _authenticate_test_account(session, account)
    assert auth_error.value.extra["code"] == "ACCOUNT_LOCKED"

    with pytest.raises(AppError) as login_error:
        _login_test_account(session, account)
    assert login_error.value.extra["code"] == "ACCOUNT_LOCKED"


def test_phase1_super_admin_authentication_preserves_platform_access(monkeypatch):
    _patch_auth_access_status(monkeypatch)
    session, account = _make_auth_session(
        role="SUPER_ADMIN",
        organization_status="SUSPENDED",
        tenant_status="Revoked",
    )

    user = _authenticate_test_account(session, account)
    assert user.role == "SUPER_ADMIN"
    assert user.organization_id == "org-auth-test"
    assert user.tenant_id == "tenant-auth-test"
    assert user.organization_status == "SUSPENDED"
    assert user.tenant_status == "Revoked"
    assert _login_test_account(session, account)["success"] is True


class _EmployeeCrudScalars:
    def __init__(self, rows):
        self.rows = rows

    def all(self):
        return self.rows

    def first(self):
        return self.rows[0] if self.rows else None


class _EmployeeCrudSession:
    def __init__(self, employees, organizations):
        self.employees = {employee.id: employee for employee in employees}
        self.organizations = organizations
        self.tenant_ids = {organization.tenant_id for organization in organizations.values()}
        self.added = []
        self.commit_count = 0

    def get(self, model, identity):
        from app.models.core import Employee, Organization

        if model is Employee:
            return self.employees.get(identity)
        if model is Organization:
            return self.organizations.get(identity)
        return None

    def scalars(self, statement):
        params = statement.compile().params
        tenant_id = next((value for value in params.values() if value in self.tenant_ids), None)
        employee_id = next((value for value in params.values() if value in self.employees), None)
        rows = list(self.employees.values())
        if tenant_id is not None:
            rows = [
                employee
                for employee in rows
                if self.organizations[employee.organization_id].tenant_id == tenant_id
            ]
        if employee_id is not None:
            rows = [employee for employee in rows if employee.id == employee_id]
        return _EmployeeCrudScalars(rows)

    def add(self, record):
        self.added.append(record)
        self.employees[record.id] = record

    def commit(self):
        self.commit_count += 1

    def rollback(self):
        pass


def _employee_crud_case():
    from types import SimpleNamespace

    from app.models.core import Employee

    organizations = {
        "ORG-A": SimpleNamespace(id="ORG-A", tenant_id="TEN-A", status="ACTIVE"),
        "ORG-B": SimpleNamespace(id="ORG-B", tenant_id="TEN-B", status="ACTIVE"),
    }
    employees = [
        Employee(
            id="A1",
            name="Employee A1",
            work_email="a1@example.test",
            department="Engineering",
            designation="Engineer",
            role="EMPLOYEE",
            is_active=1,
            organization_id="ORG-A",
        ),
        Employee(
            id="A2",
            name="Employee A2",
            work_email="a2@example.test",
            department="Engineering",
            designation="Engineer",
            role="EMPLOYEE",
            is_active=1,
            organization_id="ORG-A",
        ),
        Employee(
            id="B1",
            name="Employee B1",
            work_email="b1@example.test",
            department="Engineering",
            designation="Engineer",
            role="EMPLOYEE",
            is_active=1,
            organization_id="ORG-B",
        ),
    ]
    return _EmployeeCrudSession(employees, organizations)


def _employee_crud_db(session: _EmployeeCrudSession) -> Session:
    return cast(Session, session)


def _employee_crud_user(
    role,
    organization_id="ORG-A",
    tenant_id="TEN-A",
) -> CurrentUser:
    from app.core.security import CurrentUser

    return CurrentUser(
        id=f"usr-{role.lower()}",
        employee_id=f"{role}-TEST",
        email=f"{role.lower()}@example.test",
        role=role,
        account_status="ACTIVE",
        can_login=True,
        can_check_in=True,
        can_check_out=True,
        suspension=None,
        organization_id=organization_id,
        tenant_id=tenant_id,
        organization_status="ACTIVE" if organization_id else None,
        tenant_status="Active" if tenant_id else None,
    )


def test_phase2_tenant_a_lists_only_own_employees():
    from app.routers.v1.employees import list_employees

    response = list_employees(
        _employee_crud_user("HR"),
        _employee_crud_db(_employee_crud_case()),
    )
    assert [employee["id"] for employee in response["data"]] == ["A1", "A2"]
    assert response["count"] == 2


def test_phase2_tenant_b_lists_only_own_employees():
    from app.routers.v1.employees import list_employees

    response = list_employees(
        _employee_crud_user("HR", "ORG-B", "TEN-B"),
        _employee_crud_db(_employee_crud_case()),
    )
    assert [employee["id"] for employee in response["data"]] == ["B1"]
    assert response["count"] == 1


@pytest.mark.parametrize("role", ["ADMIN", "HR", "MANAGER"])
def test_phase2_tenant_user_cannot_retrieve_other_tenant_employee(role):
    from app.core.security import AppError
    from app.routers.v1.employees import get_employee

    with pytest.raises(AppError) as error:
        get_employee(
            "B1",
            _employee_crud_user(role),
            _employee_crud_db(_employee_crud_case()),
        )
    assert error.value.status_code == 404
    assert error.value.message == "Employee not found."


def test_phase2_tenant_a_cannot_update_other_tenant_employee():
    from app.core.security import AppError
    from app.routers.v1.employees import EmployeeUpdate, update_employee

    session = _employee_crud_case()
    with pytest.raises(AppError) as error:
        update_employee(
            "B1",
            EmployeeUpdate(name="Changed"),
            _employee_crud_user("HR"),
            _employee_crud_db(session),
        )
    assert error.value.status_code == 404
    assert session.employees["B1"].name == "Employee B1"
    assert session.commit_count == 0


def test_phase2_update_cannot_change_employee_organization():
    from app.routers.v1.employees import EmployeeUpdate, update_employee

    session = _employee_crud_case()
    payload = EmployeeUpdate.model_validate(
        {"name": "Updated A1", "organization_id": "ORG-B"}
    )
    update_employee("A1", payload, _employee_crud_user("HR"), _employee_crud_db(session))
    assert session.employees["A1"].name == "Updated A1"
    assert session.employees["A1"].organization_id == "ORG-A"


def test_phase2_tenant_a_cannot_deactivate_other_tenant_employee():
    from app.core.security import AppError
    from app.routers.v1.employees import deactivate_employee

    session = _employee_crud_case()
    with pytest.raises(AppError) as error:
        deactivate_employee("B1", _employee_crud_user("HR"), _employee_crud_db(session))
    assert error.value.status_code == 404
    assert session.employees["B1"].is_active == 1
    assert session.commit_count == 0


def test_phase2_creation_uses_authenticated_organization_not_client_input():
    from app.routers.v1.employees import EmployeeCreate, create_employee

    session = _employee_crud_case()
    payload = EmployeeCreate.model_validate(
        {
            "id": "A3",
            "name": "Employee A3",
            "workEmail": "a3@example.test",
            "department": "Engineering",
            "designation": "Engineer",
            "organization_id": "ORG-B",
            "tenant_id": "TEN-B",
        }
    )
    response = create_employee(payload, _employee_crud_user("HR"), _employee_crud_db(session))
    assert response["id"] == "A3"
    assert session.employees["A3"].organization_id == "ORG-A"
    assert session.commit_count == 1


@pytest.mark.parametrize(
    ("status_field", "status_value", "error_code"),
    [
        ("organization_status", "Suspended", "ORGANIZATION_INACTIVE"),
        ("tenant_status", "Suspended", "TENANT_INACTIVE"),
    ],
)
def test_phase2_creation_rejects_inactive_tenant_context(
    status_field,
    status_value,
    error_code,
):
    from app.core.security import AppError
    from app.routers.v1.employees import EmployeeCreate, create_employee

    session = _employee_crud_case()
    user = _employee_crud_user("SUPER_ADMIN")
    setattr(user, status_field, status_value)
    payload = EmployeeCreate(
        id="A3",
        name="Employee A3",
        workEmail="a3@example.test",
        department="Engineering",
        designation="Engineer",
    )
    with pytest.raises(AppError) as error:
        create_employee(payload, user, _employee_crud_db(session))
    assert error.value.extra["code"] == error_code
    assert session.commit_count == 0


def test_phase2_missing_tenant_context_fails_closed():
    from app.core.security import AppError
    from app.routers.v1.employees import (
        EmployeeCreate,
        EmployeeUpdate,
        create_employee,
        deactivate_employee,
        get_employee,
        list_employees,
        update_employee,
    )

    user = _employee_crud_user("HR", organization_id=None, tenant_id=None)
    session = _employee_crud_case()
    with pytest.raises(AppError) as list_error:
        list_employees(user, _employee_crud_db(session))
    assert list_error.value.extra["code"] == "TENANT_CONTEXT_REQUIRED"

    for operation in (
        lambda: get_employee("A1", user, _employee_crud_db(session)),
        lambda: update_employee(
            "A1",
            EmployeeUpdate(name="Changed"),
            user,
            _employee_crud_db(session),
        ),
        lambda: deactivate_employee("A1", user, _employee_crud_db(session)),
    ):
        with pytest.raises(AppError) as operation_error:
            operation()
        assert operation_error.value.extra["code"] == "TENANT_CONTEXT_REQUIRED"

    payload = EmployeeCreate(
        id="A3",
        name="Employee A3",
        workEmail="a3@example.test",
        department="Engineering",
        designation="Engineer",
    )
    with pytest.raises(AppError) as create_error:
        create_employee(payload, user, _employee_crud_db(session))
    assert create_error.value.extra["code"] == "TENANT_CONTEXT_REQUIRED"


def test_phase2_super_admin_requires_explicit_employee_tenant_scope():
    from app.core.security import AppError
    from app.routers.v1.employees import (
        EmployeeUpdate,
        deactivate_employee,
        get_employee,
        list_employees,
        update_employee,
    )

    session = _employee_crud_case()
    platform_user = _employee_crud_user(
        "SUPER_ADMIN",
        organization_id=None,
        tenant_id=None,
    )
    for operation in (
        lambda: list_employees(platform_user, _employee_crud_db(session)),
        lambda: get_employee("B1", platform_user, _employee_crud_db(session)),
        lambda: update_employee("B1", EmployeeUpdate(name="Platform Update"), platform_user, _employee_crud_db(session)),
        lambda: deactivate_employee("B1", platform_user, _employee_crud_db(session)),
    ):
        with pytest.raises(AppError) as error:
            operation()
        assert error.value.extra["code"] == "PLATFORM_SCOPE_REQUIRED"
    assert session.employees["B1"].name == "Employee B1"
    assert session.employees["B1"].is_active == 1


class _Phase3CrudSession(_EmployeeCrudSession):
    def __init__(self):
        from app.models.core import (
            ApprovalWorkflow,
            AttendanceRecord,
            AttendanceRegularization,
        )

        base = _employee_crud_case()
        super().__init__(list(base.employees.values()), base.organizations)
        self.attendance = [
            AttendanceRecord(
                id="ATT-A1",
                employee_id="A1",
                work_date="2026-12-01",
                check_in="09:00 AM",
                check_out="06:00 PM",
                work_mode="office",
                status="Present",
                location_json="{}",
            ),
            AttendanceRecord(
                id="ATT-B1",
                employee_id="B1",
                work_date="2026-12-01",
                check_in="09:00 AM",
                check_out="06:00 PM",
                work_mode="office",
                status="Present",
                location_json="{}",
            ),
        ]
        self.regularizations = [
            AttendanceRegularization(
                id="REG-A1",
                employee_id="A1",
                work_date="2026-12-01",
                issue_type="Missed punch",
                reason="Test",
                status="Pending",
            ),
            AttendanceRegularization(
                id="REG-B1",
                employee_id="B1",
                work_date="2026-12-01",
                issue_type="Missed punch",
                reason="Test",
                status="Pending",
            ),
        ]
        self.workflows = {
            "WF-A": ApprovalWorkflow(
                id="WF-A",
                tenant_id="TEN-A",
                kind="workflows",
                name="Tenant A",
                payload_json='{"name":"Tenant A"}',
            ),
            "WF-B": ApprovalWorkflow(
                id="WF-B",
                tenant_id="TEN-B",
                kind="workflows",
                name="Tenant B",
                payload_json='{"name":"Tenant B"}',
            ),
        }

    def add(self, record):
        from app.models.core import ApprovalWorkflow

        if isinstance(record, ApprovalWorkflow):
            self.workflows[record.id] = record
            return
        super().add(record)

    def _query_rows(self, statement):
        from app.models.core import (
            ApprovalWorkflow,
            AttendanceRecord,
            AttendanceRegularization,
            Employee,
        )

        entity = statement.column_descriptions[0]["entity"]
        params = statement.compile().params
        tenant_id = next(
            (value for value in params.values() if value in self.tenant_ids),
            None,
        )
        employee_id = next(
            (
                employee_id
                for value in params.values()
                for employee_id in self.employees
                if str(value).casefold() == employee_id.casefold()
            ),
            None,
        )
        if entity is Employee:
            rows = list(self.employees.values())
            if tenant_id is not None:
                rows = [
                    employee
                    for employee in rows
                    if self.organizations[employee.organization_id].tenant_id
                    == tenant_id
                ]
            if employee_id is not None:
                rows = [e for e in rows if e.id == employee_id]
            return rows
        if entity is AttendanceRecord:
            rows = list(self.attendance)
        elif entity is AttendanceRegularization:
            rows = list(self.regularizations)
        elif entity is ApprovalWorkflow:
            rows = list(self.workflows.values())
            if tenant_id is not None:
                rows = [row for row in rows if row.tenant_id == tenant_id]
            return rows
        else:
            return []

        if tenant_id is not None:
            rows = [
                row
                for row in rows
                if self.organizations[
                    self.employees[row.employee_id].organization_id
                ].tenant_id
                == tenant_id
            ]
        if employee_id is not None:
            rows = [row for row in rows if row.employee_id == employee_id]
        return rows

    def scalars(self, statement):
        return _EmployeeCrudScalars(self._query_rows(statement))

    def execute(self, statement):
        rows = []
        params = statement.compile().params
        tenant_id = next(
            (value for value in params.values() if value in self.tenant_ids),
            None,
        )
        employee_id = next(
            (
                employee_id
                for value in params.values()
                for employee_id in self.employees
                if str(value).casefold() == employee_id.casefold()
            ),
            None,
        )
        work_date = next(
            (value for value in params.values() if value == "2026-12-01"),
            None,
        )
        for record in self.attendance:
            employee = self.employees[record.employee_id]
            if tenant_id and self.organizations[employee.organization_id].tenant_id != tenant_id:
                continue
            if employee_id and record.employee_id != employee_id:
                continue
            if work_date and record.work_date != work_date:
                continue
            rows.append((record, employee))
        return _EmployeeCrudScalars(rows)

    def get(self, model, identity):
        from app.models.core import ApprovalWorkflow, AttendanceRegularization

        if model is ApprovalWorkflow:
            return self.workflows.get(identity)
        if model is AttendanceRegularization:
            return next(
                (record for record in self.regularizations if record.id == identity),
                None,
            )
        return super().get(model, identity)

    def delete(self, record):
        self.workflows.pop(record.id, None)


def _phase3_crud_db(session: _Phase3CrudSession) -> Session:
    return cast(Session, session)


class _JsonRequest:
    def __init__(self, value):
        self.value = value

    async def json(self):
        return self.value


def test_phase3_compat_employee_list_is_tenant_scoped():
    from app.routers.compat_hrms import get_employees

    session = _Phase3CrudSession()
    result = get_employees(
        _employee_crud_user("HR"),
        _phase3_crud_db(session),
    )
    assert [row["id"] for row in result["data"]] == ["A1", "A2"]


def test_phase3_compat_employee_create_uses_current_user_organization():
    import asyncio

    from app.routers.compat_hrms import post_employee

    session = _Phase3CrudSession()
    result = asyncio.run(
        post_employee(
            _JsonRequest(
                {
                    "id": "A3",
                    "name": "Employee A3",
                    "workEmail": "a3@example.test",
                    "department": "Engineering",
                    "designation": "Engineer",
                    "organizationId": "ORG-B",
                    "tenantId": "TEN-B",
                }
            ),
            _employee_crud_user("HR"),
            _phase3_crud_db(session),
        )
    )
    assert result["id"] == "A3"
    assert session.employees["A3"].organization_id == "ORG-A"


def test_phase3_compat_employee_access_status_rejects_another_employee():
    from app.core.security import AppError
    from app.routers.compat_hrms import employee_access_status

    with pytest.raises(AppError) as error:
        employee_access_status(
            "B1",
            _employee_crud_user("HR"),
            _phase3_crud_db(_Phase3CrudSession()),
        )
    assert error.value.status_code == 403


def test_phase3_compat_employee_requires_tenant_context():
    from app.core.security import AppError
    from app.routers.compat_hrms import get_employees

    user = _employee_crud_user("HR", organization_id=None, tenant_id=None)
    with pytest.raises(AppError) as error:
        get_employees(user, _phase3_crud_db(_Phase3CrudSession()))
    assert error.value.extra["code"] == "TENANT_CONTEXT_REQUIRED"


def test_phase3_attendance_and_regularization_reads_are_tenant_scoped():
    from app.core.security import AppError
    from app.routers.v1.attendance import list_attendance, list_regularizations

    session = _Phase3CrudSession()
    db = _phase3_crud_db(session)
    user = _employee_crud_user("HR")
    assert [
        row["employeeId"]
        for row in list_attendance(
            employeeId=None,
            fromDate=None,
            toDate=None,
            user=user,
            db=db,
        )["data"]
    ] == ["A1"]
    assert [
        row["employeeId"]
        for row in list_regularizations(employeeId=None, user=user, db=db)["data"]
    ] == ["A1"]

    with pytest.raises(AppError) as attendance_error:
        list_attendance(
            employeeId="B1",
            fromDate=None,
            toDate=None,
            user=user,
            db=db,
        )
    assert attendance_error.value.status_code == 404
    with pytest.raises(AppError) as regularization_error:
        list_regularizations(employeeId="B1", user=user, db=db)
    assert regularization_error.value.status_code == 404


def test_phase3_compat_attendance_is_tenant_scoped():
    from app.core.security import AppError
    from app.routers.compat_hrms import get_attendance

    session = _Phase3CrudSession()
    result = get_attendance(user=_employee_crud_user("HR"), db=_phase3_crud_db(session))
    assert [row["employee_id"] for row in result["data"]] == ["A1"]
    with pytest.raises(AppError) as error:
        get_attendance(
            employeeId="B1",
            user=_employee_crud_user("HR"),
            db=_phase3_crud_db(session),
        )
    assert error.value.status_code == 404


def test_phase3_regularization_review_cannot_modify_another_tenant():
    from app.core.security import AppError
    from app.routers.v1.attendance import RegularizationReview, review_regularization

    session = _Phase3CrudSession()
    regularization = session.regularizations[1]
    with pytest.raises(AppError) as error:
        review_regularization(
            regularization.id,
            RegularizationReview(status="Approved"),
            _employee_crud_user("HR"),
            _phase3_crud_db(session),
        )
    assert error.value.status_code == 404
    assert regularization.status == "Pending"
    assert session.commit_count == 0


def test_phase3_workflow_tenant_id_is_derived_from_authenticated_user():
    from app.core.security import AppError
    from app.routers.v1.admin_ops import (
        WorkflowUpsert,
        delete_workflow_record,
        list_workflows,
        save_workflow_record,
    )

    session = _Phase3CrudSession()
    db = _phase3_crud_db(session)
    user = _employee_crud_user("ADMIN")
    result = list_workflows(tenantId="TEN-B", user=user, db=db)
    assert [row["id"] for row in result["data"]["workflows"]] == ["WF-A"]

    saved = save_workflow_record(
        WorkflowUpsert(
            id="WF-A3",
            tenantId="TEN-B",
            name="Tenant A new workflow",
            payload={"name": "Tenant A new workflow"},
        ),
        user,
        db,
    )
    assert saved["id"] == "WF-A3"
    assert session.workflows["WF-A3"].tenant_id == "TEN-A"

    with pytest.raises(AppError) as update_error:
        save_workflow_record(
            WorkflowUpsert(
                id="WF-B",
                tenantId="TEN-A",
                name="Attempted overwrite",
            ),
            user,
            db,
        )
    assert update_error.value.status_code == 404
    with pytest.raises(AppError) as delete_error:
        delete_workflow_record("WF-B", user, db)
    assert delete_error.value.status_code == 404
    assert session.workflows["WF-B"].name == "Tenant B"


def test_phase3_missing_tenant_context_fails_closed_for_attendance_and_workflows():
    from app.core.security import AppError
    from app.routers.v1.admin_ops import list_workflows
    from app.routers.v1.attendance import list_attendance

    user = _employee_crud_user("ADMIN", organization_id=None, tenant_id=None)
    db = _phase3_crud_db(_Phase3CrudSession())
    with pytest.raises(AppError) as attendance_error:
        list_attendance(user=user, db=db)
    assert attendance_error.value.extra["code"] == "TENANT_CONTEXT_REQUIRED"
    with pytest.raises(AppError) as workflow_error:
        list_workflows(user=user, db=db)
    assert workflow_error.value.extra["code"] == "TENANT_CONTEXT_REQUIRED"


def test_phase3_super_admin_requires_explicit_attendance_and_workflow_scope():
    from app.core.security import AppError
    from app.routers.v1.admin_ops import (
        WorkflowUpsert,
        delete_workflow_record,
        list_workflows,
        save_workflow_record,
    )
    from app.routers.v1.attendance import list_attendance

    session = _Phase3CrudSession()
    db = _phase3_crud_db(session)
    user = _employee_crud_user("SUPER_ADMIN", organization_id=None, tenant_id=None)
    with pytest.raises(AppError) as attendance_error:
        list_attendance(employeeId=None, fromDate=None, toDate=None, user=user, db=db)
    assert attendance_error.value.extra["code"] == "PLATFORM_SCOPE_REQUIRED"

    attendance = list_attendance(
        employeeId=None,
        tenantId="TEN-B",
        organizationId=None,
        fromDate=None,
        toDate=None,
        user=user,
        db=db,
    )
    assert [row["employeeId"] for row in attendance["data"]] == ["B1"]
    workflows = list_workflows(tenantId="TEN-B", user=user, db=db)
    assert [row["id"] for row in workflows["data"]["workflows"]] == ["WF-B"]
    created = save_workflow_record(
        WorkflowUpsert(
            id="WF-SA",
            tenantId="TEN-B",
            name="Platform workflow",
        ),
        user,
        db,
    )
    assert created["id"] == "WF-SA"
    assert session.workflows["WF-SA"].tenant_id == "TEN-B"
    assert delete_workflow_record("WF-B", user, db, tenantId="TEN-B")["success"] is True
    assert "WF-B" not in session.workflows


class _LeaveNotificationRows:
    def __init__(self, rows):
        self.rows = rows

    def all(self):
        return self.rows


class _LeaveNotificationScalars:
    def __init__(self, rows):
        self.rows = rows

    def all(self):
        return self.rows

    def first(self):
        return self.rows[0] if self.rows else None


class _LeaveNotificationSession:
    def __init__(self, recipient_rows):
        from types import SimpleNamespace

        self.recipient_rows = recipient_rows
        self.recipient_statement = None
        self.last_scalar_statement = None
        self.applicant = SimpleNamespace(
            id="EMPLOYEE-TEST",
            name="Tenant A Applicant",
            department="People",
            organization_id="ORG-A",
        )
        self.organization = SimpleNamespace(
            id="ORG-A",
            tenant_id="TEN-A",
            status="ACTIVE",
        )
        self.tenant = SimpleNamespace(id="TEN-A", status="Active")
        self.added = []
        self.notifications = {}
        self.commit_count = 0

    def execute(self, statement):
        self.recipient_statement = statement
        return _LeaveNotificationRows(self.recipient_rows)

    def scalars(self, statement):
        self.last_scalar_statement = statement
        return _LeaveNotificationScalars([])

    def get(self, model, identity):
        from app.models.core import Employee, NotificationItem, Organization, TenantRecord

        if model is NotificationItem:
            return self.notifications.get(identity)
        if model is Employee and identity == self.applicant.id:
            return self.applicant
        if model is Organization and identity == self.organization.id:
            return self.organization
        if model is TenantRecord and identity == self.tenant.id:
            return self.tenant
        return None

    def add(self, record):
        self.added.append(record)
        from app.models.core import NotificationItem

        if isinstance(record, NotificationItem):
            self.notifications[record.id] = record

    def commit(self):
        self.commit_count += 1


def _leave_notification_db(session):
    return cast(Session, session)


def _leave_notification_test_rows():
    from types import SimpleNamespace

    def recipient(
        employee_id,
        role,
        *,
        active=1,
        locked=0,
        tenant_id="TEN-A",
        organization_status="ACTIVE",
        tenant_status="Active",
        account_role=None,
        organization_id=None,
    ):
        organization_id = organization_id or f"ORG-{employee_id}"
        employee = SimpleNamespace(
            id=employee_id,
            role=role,
            is_active=active,
            organization_id=organization_id,
        )
        account = SimpleNamespace(
            employee_id=employee_id,
            role=account_role or role,
            is_locked=locked,
        )
        organization = SimpleNamespace(
            id=organization_id,
            tenant_id=tenant_id,
            status=organization_status,
        )
        tenant = SimpleNamespace(id=tenant_id, status=tenant_status)
        return employee, account, organization, tenant

    return [
        recipient("HR-A", "HR"),
        recipient("HR-ADMIN-A", "HR_ADMIN"),
        recipient("ADMIN-INACTIVE", "ADMIN", active=0),
        recipient("HR-LOCKED", "HR", locked=1),
        recipient("HR-B", "HR", tenant_id="TEN-B"),
        recipient("SUPER-ADMIN-A", "SUPER_ADMIN"),
        recipient("HR-SUSPENDED-ORG", "HR", organization_status="SUSPENDED"),
        recipient("HR-SUSPENDED-TENANT", "HR", tenant_status="Suspended"),
        recipient("HR-MISMATCHED-ROLE", "HR", account_role="EMPLOYEE"),
        (
            SimpleNamespace(
                id="HR-UNLINKED",
                role="HR",
                is_active=1,
                organization_id=None,
            ),
            None,
            None,
            None,
        ),
    ]


def test_leave_notifications_only_target_active_hr_roles_in_authenticated_tenant():
    from app.routers.v1.leaves import _leave_notification_recipients

    session = _LeaveNotificationSession(_leave_notification_test_rows())
    recipients = _leave_notification_recipients(
        _leave_notification_db(session),
        "TEN-A",
        "LV-test",
    )

    assert recipients == ["HR-A", "HR-ADMIN-A"]
    statement = session.recipient_statement
    sql = str(statement)
    params = statement.compile().params
    assert "core.users" in sql
    assert "core.organizations.tenant_id" in sql
    assert "core.tenants.status" in sql
    assert "core.employees.is_active" in sql
    assert "core.users.is_locked" in sql
    assert "TEN-A" in params.values()


def test_leave_notification_without_tenant_context_fails_closed(caplog):
    from app.routers.v1.leaves import _leave_notification_recipients

    session = _LeaveNotificationSession(_leave_notification_test_rows())
    assert _leave_notification_recipients(
        _leave_notification_db(session),
        None,
        "LV-no-tenant",
    ) == []
    assert session.recipient_statement is None
    assert "has no tenant context" in caplog.text


def test_apply_leave_notifies_all_eligible_recipients_and_keeps_leave_creation():
    from app.models.core import LeaveRequest, NotificationItem
    from app.routers.v1.leaves import LeaveApplyPayload, apply_leave

    session = _LeaveNotificationSession(
        [
            row
            for row in _leave_notification_test_rows()
            if row[0].id in {"HR-A", "HR-ADMIN-A"}
        ]
    )
    user = _employee_crud_user("EMPLOYEE", organization_id="ORG-A", tenant_id="TEN-A")
    response = apply_leave(
        LeaveApplyPayload.model_validate(
            {
                "leaveType": "Casual Leave",
                "startDate": "2026-07-01",
                "endDate": "2026-07-01",
                "reason": "Personal work",
                "employeeId": "CLIENT-EMPLOYEE",
                "tenantId": "TEN-B",
            }
        ),
        user,
        _leave_notification_db(session),
    )

    leave = next(record for record in session.added if isinstance(record, LeaveRequest))
    notifications = [
        record for record in session.added if isinstance(record, NotificationItem)
    ]
    assert response["success"] is True
    assert leave.employee_id == user.employee_id
    assert session.commit_count == 1
    assert {item.employee_id for item in notifications} == {"HR-A", "HR-ADMIN-A"}
    assert all(item.category == "leave" for item in notifications)
    assert all(item.employee_id != "all" for item in notifications)
    assert all(user.employee_id in item.meta_json for item in notifications)


def test_apply_leave_without_notification_recipients_still_saves_and_logs(caplog):
    from app.models.core import LeaveRequest, NotificationItem
    from app.routers.v1.leaves import LeaveApplyPayload, apply_leave

    session = _LeaveNotificationSession([])
    user = _employee_crud_user("EMPLOYEE", organization_id="ORG-A", tenant_id="TEN-A")
    response = apply_leave(
        LeaveApplyPayload(
            leaveType="Casual Leave",
            startDate="2026-07-02",
            endDate="2026-07-02",
            reason="Personal work",
        ),
        user,
        _leave_notification_db(session),
    )

    assert response["success"] is True
    assert any(isinstance(record, LeaveRequest) for record in session.added)
    assert not any(isinstance(record, NotificationItem) for record in session.added)
    assert session.commit_count == 1
    assert "no active HR, HR_ADMIN, or ADMIN employee" in caplog.text


def test_leave_notification_retry_does_not_create_duplicates():
    from app.routers.v1.leaves import _add_leave_notification_once
    from app.models.core import NotificationItem

    session = _LeaveNotificationSession([])
    notification = {
        "leave_id": "LV-retry",
        "recipient_id": "HR-A",
        "event": "approved",
        "title": "Leave Request Approved",
        "message": "Leave request approved.",
        "icon": "check-circle",
        "meta": {"leaveId": "LV-retry"},
    }

    _add_leave_notification_once(_leave_notification_db(session), **notification)
    _add_leave_notification_once(_leave_notification_db(session), **notification)

    notifications = [
        record for record in session.added if isinstance(record, NotificationItem)
    ]
    assert len(notifications) == 1
    assert notifications[0].employee_id == "HR-A"


class _LeaveSecuritySession:
    def __init__(self):
        from types import SimpleNamespace

        self.organizations = {
            "ORG-A": SimpleNamespace(id="ORG-A", tenant_id="TEN-A", status="ACTIVE"),
            "ORG-B": SimpleNamespace(id="ORG-B", tenant_id="TEN-B", status="ACTIVE"),
        }
        self.employees = {
            "A1": SimpleNamespace(
                id="A1",
                name="Employee A1",
                organization_id="ORG-A",
                department="Engineering",
                role="EMPLOYEE",
                is_active=1,
            ),
            "A2": SimpleNamespace(
                id="A2",
                name="Employee A2",
                organization_id="ORG-A",
                department="Engineering",
                role="EMPLOYEE",
                is_active=1,
            ),
            "B1": SimpleNamespace(
                id="B1",
                name="Employee B1",
                organization_id="ORG-B",
                department="Engineering",
                role="EMPLOYEE",
                is_active=1,
            ),
            "MGR-A": SimpleNamespace(
                id="MGR-A",
                name="Manager A",
                organization_id="ORG-A",
                department="Engineering",
                role="MANAGER",
                is_active=1,
            ),
        }
        self.tenants = {
            "TEN-A": SimpleNamespace(id="TEN-A", status="Active"),
            "TEN-B": SimpleNamespace(id="TEN-B", status="Active"),
        }
        self.leaves = {
            "LV-A1": LeaveSecurityLeave("LV-A1", "A1"),
            "LV-A2": LeaveSecurityLeave("LV-A2", "A2"),
            "LV-B1": LeaveSecurityLeave("LV-B1", "B1"),
        }
        self.added = []
        self.commits = 0

    def get(self, model, identity):
        from app.models.core import Employee, Organization, TenantRecord

        if model is Employee:
            return self.employees.get(identity)
        if model is Organization:
            return self.organizations.get(identity)
        if model is TenantRecord:
            return self.tenants.get(identity)
        return None

    def scalars(self, statement):
        from app.models.core import Employee, LeaveRequest

        entity = statement.column_descriptions[0]["entity"]
        params = statement.compile().params
        if entity is Employee:
            tenant_id = next(
                (value for value in params.values() if value in self.tenants),
                None,
            )
            rows = list(self.employees.values())
            if tenant_id:
                rows = [
                    employee
                    for employee in rows
                    if self.organizations[employee.organization_id].tenant_id
                    == tenant_id
                ]
            if "MGR-A" in params.values():
                rows = [employee for employee in rows if employee.id == "A1"]
            return _LeaveNotificationScalars([employee.id for employee in rows])
        if entity is LeaveRequest:
            leave_id = next(
                (value for value in params.values() if str(value).startswith("LV-")),
                None,
            )
            employee_ids = [
                value
                for value in params.values()
                if isinstance(value, (list, tuple))
            ]
            rows = list(self.leaves.values())
            if leave_id:
                rows = [leave for leave in rows if leave.id == leave_id]
            if employee_ids:
                allowed = set(employee_ids[0])
                rows = [leave for leave in rows if leave.employee_id in allowed]
            return _LeaveNotificationScalars(rows)
        return _LeaveNotificationScalars([])

    def execute(self, statement):
        return _LeaveNotificationRows([])

    def add(self, record):
        self.added.append(record)

    def commit(self):
        self.commits += 1


class LeaveSecurityLeave:
    def __init__(self, leave_id, employee_id):
        self.id = leave_id
        self.employee_id = employee_id
        self.leave_type = "Casual"
        self.start_date = "2026-12-10"
        self.end_date = "2026-12-11"
        self.days = 2
        self.reason = "Personal trip"
        self.status = "Pending"
        self.reviewed_by = None
        self.review_comment = None
        self.created_at = "2026-12-01 09:00:00"


def _leave_security_user(role, employee_id, organization_id="ORG-A", tenant_id="TEN-A"):
    return CurrentUser(
        id=f"usr-{employee_id.lower()}",
        employee_id=employee_id,
        email=f"{employee_id.lower()}@example.test",
        role=role,
        account_status="ACTIVE",
        can_login=True,
        can_check_in=True,
        can_check_out=True,
        suspension=None,
        organization_id=organization_id,
        tenant_id=tenant_id,
        organization_status="ACTIVE" if organization_id else None,
        tenant_status="Active" if tenant_id else None,
    )


def test_leave_employee_access_is_restricted_to_own_record():
    from app.core.security import get_leave_accessible_employee_ids

    session = _LeaveSecuritySession()
    employee = _leave_security_user("EMPLOYEE", "A1")

    assert get_leave_accessible_employee_ids(
        cast(Session, session),
        employee,
    ) == ["A1"]


def test_leave_hr_access_is_restricted_to_same_tenant():
    from app.core.security import get_leave_accessible_employee_ids

    session = _LeaveSecuritySession()
    hr = _leave_security_user("HR", "A2")
    accessible = get_leave_accessible_employee_ids(cast(Session, session), hr)

    assert set(accessible) == {"A1", "A2", "MGR-A"}
    assert "B1" not in accessible


def test_leave_manager_access_rejects_unauthorized_employee_and_cross_tenant():
    from app.core.security import get_leave_accessible_employee_ids

    session = _LeaveSecuritySession()
    manager = _leave_security_user("MANAGER", "MGR-A")
    accessible = get_leave_accessible_employee_ids(cast(Session, session), manager)

    assert "B1" not in accessible
    assert "A1" in accessible
    assert "A2" not in accessible


def test_leave_missing_tenant_context_fails_closed():
    from app.core.security import AppError, get_leave_accessible_employee_ids

    session = _LeaveSecuritySession()
    user = _leave_security_user("HR", "A2", organization_id=None, tenant_id=None)

    with pytest.raises(AppError) as error:
        get_leave_accessible_employee_ids(cast(Session, session), user)
    assert error.value.extra["code"] == "TENANT_CONTEXT_REQUIRED"


def test_leave_cross_tenant_review_and_withdrawal_are_not_found():
    from app.core.security import AppError
    from app.routers.v1.leaves import LeaveReviewPayload, review_leave, withdraw_leave

    session = _LeaveSecuritySession()
    hr = _leave_security_user("HR", "A2")
    db = cast(Session, session)

    with pytest.raises(AppError) as review_error:
        review_leave(
            "LV-B1",
            LeaveReviewPayload(status="Approved", comment="Attempt"),
            hr,
            db,
        )
    assert review_error.value.status_code == 404

    with pytest.raises(AppError) as withdraw_error:
        withdraw_leave("LV-B1", hr, db)
    assert withdraw_error.value.status_code == 404


def test_notification_broadcast_visibility_is_tenant_scoped():
    from app.models.core import NotificationItem
    from app.routers.v1.notifications import _notification_is_visible_to_user

    session = _LeaveSecuritySession()
    db = cast(Session, session)
    tenant_a = NotificationItem(
        id="NOTIF-A",
        employee_id="all",
        category="announcement",
        title="Tenant A",
        message="Tenant A",
        meta_json='{"tenantId":"TEN-A"}',
    )
    tenant_b = NotificationItem(
        id="NOTIF-B",
        employee_id="all",
        category="announcement",
        title="Tenant B",
        message="Tenant B",
        meta_json='{"tenantId":"TEN-B"}',
    )
    user = _leave_security_user("EMPLOYEE", "A1")

    assert _notification_is_visible_to_user(db, tenant_a, user) is True
    assert _notification_is_visible_to_user(db, tenant_b, user) is False


def test_notification_recipient_must_belong_to_authenticated_tenant():
    from app.core.security import AppError
    from app.routers.v1.notifications import _require_notification_recipient

    session = _LeaveSecuritySession()
    db = cast(Session, session)
    user = _leave_security_user("HR", "A2")

    with pytest.raises(AppError) as error:
        _require_notification_recipient(db, user, "B1")

    assert error.value.status_code == 403
