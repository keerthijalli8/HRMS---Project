"""Pytest suite for HRMS FastAPI backend (/api/v1/*, /api/hrms/*, and /api/state/*)."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

# Force isolated SQLite database for automated test runs before importing app modules
TEST_DB_PATH = BACKEND_ROOT / "data" / "pytest_hrms.sqlite"
os.environ["DATABASE_URL"] = ""
os.environ["SQLITE_FALLBACK_PATH"] = "./data/pytest_hrms.sqlite"
os.environ["NODE_ENV"] = "test"

from app.core.config import normalize_database_url, settings  # noqa: E402
from app.core.database import Base, engine as default_engine, get_db, init_db  # noqa: E402
from app.db.seed import seed_database  # noqa: E402
from app.main import create_app  # noqa: E402


def _make_token(employee_id: str, email: str, role: str, user_id: str = "usr-test") -> str:
    return jwt.encode(
        {
            "userId": user_id,
            "employeeId": employee_id,
            "email": email,
            "role": role,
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

    # Bootstrap employees in DB via SQLAlchemy/init session -> first create via compat or direct:
    # Seed SUPER_ADMIN & HR directly first or test via unauthenticated? No, HR needs to exist in employees table.
    # Insert initial SA and HR employees directly via override DB for realistic RBAC validation.
    from app.models.core import Employee, UserAccount
    import hashlib

    salt = "testsalt123"
    pwd_hash = hashlib.pbkdf2_hmac("sha512", b"Super@123", salt.encode("utf-8"), 1000, dklen=64).hex()

    override_fn = client.app.dependency_overrides[get_db]
    db_gen = override_fn()
    db = next(db_gen)
    db.add_all(
        [
            Employee(
                id="SA-1001",
                name="Super Admin",
                work_email="sa@technomold.in",
                department="Executive",
                designation="Super Admin",
                role="SUPER_ADMIN",
                is_active=1,
            ),
            Employee(
                id="HR-1002",
                name="Pooja Patel",
                work_email="hr@technomold.in",
                department="Human Resources",
                designation="HR Lead",
                role="HR",
                is_active=1,
            ),
            UserAccount(
                id="usr-sa",
                employee_id="SA-1001",
                email="sa@technomold.in",
                password_hash=f"{salt}:{pwd_hash}",
                role="SUPER_ADMIN",
            ),
        ]
    )
    db.commit()
    try:
        next(db_gen)
    except StopIteration:
        pass

    login_res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "sa@technomold.in", "password": "Super@123"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["accessToken"]
    sa_token = login_res.json()["accessToken"]

    # Verify /api/v1/auth/me and /api/v1/organization seeded row
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {hr_token}"})
    assert me.status_code == 200
    assert me.json()["user"]["employeeId"] == "HR-1002"

    org = client.get("/api/v1/organization", headers={"Authorization": f"Bearer {sa_token}"})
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
    assert emp.status_code == 201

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
        headers={"Authorization": f"Bearer {sa_token}"},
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
        headers={"Authorization": f"Bearer {sa_token}"},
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
        if not db.query(Employee).filter(Employee.id == "EMP-1187").first():
            db.add(
                Employee(
                    id="EMP-1187",
                    name="Lokesh Kumar",
                    work_email="lokesh@company.in",
                    department="Engineering",
                    designation="Software Engineer",
                    role="EMPLOYEE",
                    is_active=1,
                )
            )
        if not db.query(UserAccount).filter(UserAccount.employee_id == "EMP-1187").first():
            db.add(
                UserAccount(
                    id=f"usr-emp{suffix}",
                    employee_id="EMP-1187",
                    email="lokesh@company.in",
                    password_hash=f"{salt}:{emp_hash}",
                    role="EMPLOYEE",
                    is_locked=0,
                )
            )
        db.commit()
    finally:
        db_gen.close()


def test_step1_extended_and_step2_v1_endpoints(client: TestClient):
    _seed_test_employee(client, "2")

    sa_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "sa@company.in", "password": "Super@123"},
    )
    assert sa_login.status_code == 200
    sa_headers = {"Authorization": f"Bearer {sa_login.json()['accessToken']}"}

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
        headers=sa_headers,
        json={"roleKey": "HR MANAGER", "permissions": {"modules": {"Leaves": True}}},
    )
    assert perm_put.status_code == 200
    assert "HR MANAGER" in client.get("/api/v1/permissions", headers=sa_headers).json()["data"]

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
        headers=sa_headers,
        json={"name": "Platform QA", "code": "PQA", "description": "Quality Engineering"},
    )
    assert dept_post.status_code == 201
    dept_id = dept_post.json()["id"]
    assert client.patch(
        f"/api/v1/departments/{dept_id}",
        headers=sa_headers,
        json={"status": "Active", "headName": "Priya Nair"},
    ).status_code == 200
    assert client.delete(f"/api/v1/departments/{dept_id}", headers=sa_headers).status_code == 200

    job_res = client.post(
        "/api/v1/recruitment/jobs",
        headers=sa_headers,
        json={"title": "FastAPI Engineer", "department": "Engineering"},
    )
    assert job_res.status_code == 201
    job_id = job_res.json()["id"]

    app_res = client.post(
        "/api/v1/recruitment/applicants",
        headers=sa_headers,
        json={"jobId": job_id, "fullName": "Kiran Rao", "email": "kiran@example.com"},
    )
    assert app_res.status_code == 201
    app_id = app_res.json()["id"]
    assert client.patch(
        f"/api/v1/recruitment/applicants/{app_id}",
        headers=sa_headers,
        json={"stage": "Interview"},
    ).status_code == 200
    assert client.get("/api/v1/recruitment/applicants", headers=sa_headers).json()["count"] >= 1

    off_res = client.post(
        "/api/v1/offboarding",
        headers=sa_headers,
        json={"employeeId": "EMP-9999", "employeeName": "Test Exit", "lastWorkingDay": "2026-12-31"},
    )
    assert off_res.status_code == 201
    off_id = off_res.json()["id"]
    assert client.patch(
        f"/api/v1/offboarding/{off_id}",
        headers=sa_headers,
        json={"clearanceStatus": "Clearance Pending", "checklist": {"itAssets": True}},
    ).status_code == 200

    # Step 2: Shifts + Assignments, Attendance Punch + Regularizations, Leaves, Holidays
    shift_res = client.post(
        "/api/v1/shifts",
        headers=sa_headers,
        json={"name": "Night", "code": "NGT", "startTime": "22:00", "endTime": "07:00"},
    )
    assert shift_res.status_code == 201
    shift_id = shift_res.json()["id"]

    assign_res = client.post(
        "/api/v1/shifts/assignments",
        headers=sa_headers,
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
        headers=sa_headers,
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
        headers=sa_headers,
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
        headers=sa_headers,
        json={"title": "Year End Eve", "holidayDate": "2026-12-31", "category": "Company"},
    )
    assert hol_res.status_code == 201
    hol_id = hol_res.json()["id"]
    assert any(h["id"] == hol_id for h in client.get("/api/v1/holidays", headers=emp_headers).json()["data"])
    assert client.delete(f"/api/v1/holidays/{hol_id}", headers=sa_headers).status_code == 200


def test_step3_v1_endpoints(client: TestClient):
    _seed_test_employee(client, "3")

    sa_headers = {
        "Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'identifier': 'sa@company.in', 'password': 'Super@123'}).json()['accessToken']}"
    }
    emp_headers = {
        "Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'identifier': 'EMP-1187', 'password': 'Employee@123'}).json()['accessToken']}"
    }

    # Tasks CRUD
    tsk_res = client.post(
        "/api/v1/tasks",
        headers=sa_headers,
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
    assert client.delete(f"/api/v1/tasks/{tsk_id}", headers=sa_headers).status_code == 200

    # Announcements CRUD
    ann_res = client.post(
        "/api/v1/announcements",
        headers=sa_headers,
        json={"title": "Year End Town Hall", "message": "Join us on Friday", "priority": "Important"},
    )
    assert ann_res.status_code == 201
    ann_id = ann_res.json()["id"]
    assert client.get("/api/v1/announcements", headers=emp_headers).json()["count"] >= 1
    assert client.patch(
        f"/api/v1/announcements/{ann_id}",
        headers=sa_headers,
        json={"priority": "Urgent"},
    ).status_code == 200
    assert client.delete(f"/api/v1/announcements/{ann_id}", headers=sa_headers).status_code == 200

    # Notifications + read state
    notif_res = client.post(
        "/api/v1/notifications",
        headers=sa_headers,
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
        "Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'identifier': 'sa@company.in', 'password': 'Super@123'}).json()['accessToken']}"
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
    assert client.get("/api/v1/payroll/runs", headers=sa_headers).json()["count"] >= 1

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
        json={"identifier": "sa@company.in", "password": "Super@123"},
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
    from app.models.core import Employee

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

    # Test 3: Leave Workflow (Employee A applies -> Team Lead sees & approves -> Employee A balance updated)
    bal_before = client.get("/api/v1/leaves/balances", headers=empa_h).json()["data"]["casual"]["available"]
    lv = client.post("/api/v1/leaves", headers=empa_h, json={"leaveType": "Casual", "startDate": "2026-12-10", "endDate": "2026-12-11", "days": 2, "reason": "Personal trip"})
    assert lv.status_code == 201
    lv_id = lv.json()["id"]

    tl_leaves = client.get("/api/v1/leaves?employeeId=EMP-A", headers=tl_h)
    assert tl_leaves.status_code == 200
    assert any(item["id"] == lv_id for item in tl_leaves.json()["data"])

    tl_rev = client.patch(f"/api/v1/leaves/{lv_id}/review", headers=tl_h, json={"status": "Approved", "comment": "Approved by TL"})
    assert tl_rev.status_code == 200
    assert tl_rev.json()["data"]["status"] == "Approved"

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
    assert client.get("/api/v1/audit-logs", headers=it_h).status_code == 200

    # Super Admin Organization update & HR Payroll run/payslip persistence
    assert client.put("/api/v1/organization", headers=sa_h, json={"name": "Technomold Corp", "tagline": "Updated Tagline"}).status_code == 200
    run_res = client.post("/api/v1/payroll/runs", headers=hr_h, json={"payPeriod": "December 2026", "status": "Disbursed", "employeeCount": 1, "totalGross": 80000, "totalDeductions": 5000, "totalNet": 75000})
    assert run_res.status_code == 201
    assert client.post("/api/v1/payroll/payslips", headers=hr_h, json={"payrollRunId": run_res.json()["id"], "employeeId": "EMP-A", "employeeName": "Employee A", "payPeriod": "December 2026", "grossSalary": 80000, "totalDeductions": 5000, "netSalary": 75000, "status": "Paid"}).status_code == 201


def test_pending_superadmin_admin_workspace_modules(client: TestClient):
    """Verify Super Admin billing/plans/licenses/modules, Admin integrations/workflows/subs, and Manager/TL projects/meetings/timesheets."""
    from app.models.core import Employee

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
    assert client.patch(f"/api/v1/billing/invoices/{inv['id']}", headers=sa_h, json={"status": "Paid"}).json()["data"]["status"] == "Paid"
    assert client.post("/api/v1/billing/credits", headers=sa_h, json={"company": "Technomold", "type": "Add", "amount": 1000, "reason": "Promo credit"}).status_code == 201
    assert client.get("/api/v1/billing/credits", headers=sa_h).json()["count"] == 1
    assert client.delete(f"/api/v1/billing/invoices/{inv['id']}", headers=sa_h).status_code == 200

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

    mtg = client.post("/api/v1/meetings", headers=mgr_h, json={"title": "Sprint Review", "type": "Team sync", "date": "2026-12-05", "startTime": "10:00 AM", "endTime": "11:00 AM"}).json()
    assert client.patch(f"/api/v1/meetings/{mtg['id']}", headers=mgr_h, json={"title": "Sprint Review Updated", "type": "Team sync", "date": "2026-12-06", "startTime": "11:00 AM", "endTime": "12:00 PM", "status": "Upcoming"}).json()["data"]["date"] == "2026-12-06"

    ts = client.post("/api/v1/timesheets", headers=emp20_h, json={"weekStart": "2026-11-23", "weekEnd": "2026-11-29", "totalHours": 40, "entries": [{"hours": 8}], "reason": "Sprint dev work"}).json()
    assert len(client.get("/api/v1/timesheets", headers=emp21_h).json()["data"]) == 0
    assert any(t["id"] == ts["id"] for t in client.get("/api/v1/timesheets", headers=tl_h).json()["data"])
    assert client.patch(f"/api/v1/timesheets/{ts['id']}/review", headers=tl_h, json={"status": "Approved", "comment": "Good work"}).json()["data"]["status"] == "Approved"


def test_employee_role_validation_and_user_sync(client: TestClient):
    hr_h = {"Authorization": f"Bearer {_make_token('HR-1002', 'hr@company.in', 'HR', 'usr-hr-2')}"}
    sa_h = {"Authorization": f"Bearer {_make_token('SA-9001', 'sa@company.in', 'SUPER_ADMIN', 'usr-sa-1')}"}

    # HR profile endpoint works cleanly
    me = client.get("/api/v1/auth/me", headers=hr_h)
    assert me.status_code == 200
    assert me.json()["user"]["employeeId"] == "HR-1002"
    assert me.json()["user"]["role"] == "HR"

    # Reject placeholder / invalid role values (e.g. Swagger default "string")
    bad_patch = client.patch(
        "/api/v1/employees/HR-1002",
        headers=sa_h,
        json={"role": "string"},
    )
    assert bad_patch.status_code == 400

    # Valid role update keeps employee and user roles synchronized
    ok_patch = client.patch(
        "/api/v1/employees/HR-1002",
        headers=sa_h,
        json={"role": "hr_admin"},
    )
    assert ok_patch.status_code == 200
    assert ok_patch.json()["data"]["role"] == "HR_ADMIN"

    # New token with synced HR_ADMIN role authenticates cleanly
    hr_admin_h = {"Authorization": f"Bearer {_make_token('HR-1002', 'hr@company.in', 'HR_ADMIN', 'usr-hr-2')}"}
    assert client.get("/api/v1/employees", headers=hr_admin_h).status_code == 200
    assert client.get("/api/v1/announcements", headers=hr_admin_h).status_code == 200
