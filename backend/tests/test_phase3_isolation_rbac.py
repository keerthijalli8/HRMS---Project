"""Phase 3 tests: Multi-tenant isolation across all 13 modules and RBAC integrity."""

from __future__ import annotations

import os
import sys
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

os.environ["DATABASE_URL"] = ""
os.environ["NODE_ENV"] = "test"

from app.core.database import Base, get_db  # noqa: E402
from app.core.security import hash_pbkdf2_password  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.core import (  # noqa: E402
    Department,
    Employee,
    Organization,
    TenantRecord,
    UserAccount,
)


def _login(client: TestClient, identifier: str, password: str = "Pass@123") -> dict[str, str]:
    res = client.post("/api/v1/auth/login", json={"identifier": identifier, "password": password})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['accessToken']}"}


@pytest.fixture()
def iso_env():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        execution_options={
            "schema_translate_map": {
                "core": None,
                "workforce": None,
                "payroll": None,
                "operations": None,
                "talent": None,
                "it_assets": None,
            }
        },
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    db = TestingSession()
    try:
        db.add_all(
            [
                TenantRecord(id="TEN-A", name="Tenant Alpha", domain="alpha.in", status="Active"),
                TenantRecord(id="TEN-B", name="Tenant Beta", domain="beta.in", status="Active"),
                Organization(id="ORG-A", tenant_id="TEN-A", name="Alpha Org", tagline="Alpha", domain="alpha.in", status="ACTIVE"),
                Organization(id="ORG-B", tenant_id="TEN-B", name="Beta Org", tagline="Beta", domain="beta.in", status="ACTIVE"),
                Department(id="DEPT-A-ENG", name="Engineering Alpha", code="AENG", manager_id="MGR-A", tenant_id="TEN-A", status="Active"),
                Department(id="DEPT-A-SAL", name="Sales Alpha", code="ASAL", manager_id="MGR-A2", tenant_id="TEN-A", status="Active"),
                Department(id="DEPT-B-ENG", name="Engineering Beta", code="BENG", manager_id="MGR-B", tenant_id="TEN-B", status="Active"),
                Employee(id="ADM-A", name="Admin A", work_email="adm.a@alpha.in", department="Engineering Alpha", designation="Admin", role="ADMIN", organization_id="ORG-A", is_active=1),
                Employee(id="HR-A", name="HR A", work_email="hr.a@alpha.in", department="Engineering Alpha", designation="HR", role="HR", organization_id="ORG-A", is_active=1),
                Employee(id="MGR-A", name="Mgr A", work_email="mgr.a@alpha.in", department="Engineering Alpha", designation="Manager", role="MANAGER", organization_id="ORG-A", is_active=1),
                Employee(id="MGR-A2", name="Mgr A2", work_email="mgr.a2@alpha.in", department="Sales Alpha", designation="Manager", role="MANAGER", organization_id="ORG-A", is_active=1),
                Employee(id="EMP-A1", name="Emp A1", work_email="emp.a1@alpha.in", department="Engineering Alpha", designation="Dev", role="EMPLOYEE", organization_id="ORG-A", is_active=1),
                Employee(id="EMP-A2", name="Emp A2", work_email="emp.a2@alpha.in", department="Sales Alpha", designation="Rep", role="EMPLOYEE", organization_id="ORG-A", is_active=1),
                Employee(id="ADM-B", name="Admin B", work_email="adm.b@beta.in", department="Engineering Beta", designation="Admin", role="ADMIN", organization_id="ORG-B", is_active=1),
                Employee(id="HR-B", name="HR B", work_email="hr.b@beta.in", department="Engineering Beta", designation="HR", role="HR", organization_id="ORG-B", is_active=1),
                Employee(id="MGR-B", name="Mgr B", work_email="mgr.b@beta.in", department="Engineering Beta", designation="Manager", role="MANAGER", organization_id="ORG-B", is_active=1),
                Employee(id="EMP-B1", name="Emp B1", work_email="emp.b1@beta.in", department="Engineering Beta", designation="Dev", role="EMPLOYEE", organization_id="ORG-B", is_active=1),
                Employee(id="EMP-NO-ORG", name="No Org", work_email="noorg@none.in", department="Engineering", designation="Dev", role="EMPLOYEE", organization_id=None, is_active=1),
            ]
        )
        pwd = hash_pbkdf2_password("Pass@123")
        for idx, (eid, email, role) in enumerate(
            [
                ("ADM-A", "adm.a@alpha.in", "ADMIN"),
                ("HR-A", "hr.a@alpha.in", "HR"),
                ("MGR-A", "mgr.a@alpha.in", "MANAGER"),
                ("MGR-A2", "mgr.a2@alpha.in", "MANAGER"),
                ("EMP-A1", "emp.a1@alpha.in", "EMPLOYEE"),
                ("EMP-A2", "emp.a2@alpha.in", "EMPLOYEE"),
                ("ADM-B", "adm.b@beta.in", "ADMIN"),
                ("HR-B", "hr.b@beta.in", "HR"),
                ("MGR-B", "mgr.b@beta.in", "MANAGER"),
                ("EMP-B1", "emp.b1@beta.in", "EMPLOYEE"),
                ("EMP-NO-ORG", "noorg@none.in", "EMPLOYEE"),
            ],
            start=1,
        ):
            db.add(UserAccount(id=f"usr-{idx}", employee_id=eid, email=email, password_hash=pwd, role=role, is_locked=0))
        db.commit()
    finally:
        db.close()

    app = create_app()

    def override_get_db():
        s = TestingSession()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client


def test_tenant_isolation_across_modules_and_cross_tenant_fks(iso_env: TestClient):
    client = iso_env
    adm_a = _login(client, "adm.a@alpha.in")
    adm_b = _login(client, "adm.b@beta.in")
    hr_a = _login(client, "hr.a@alpha.in")
    hr_b = _login(client, "hr.b@beta.in")
    emp_a1 = _login(client, "emp.a1@alpha.in")
    emp_b1 = _login(client, "emp.b1@beta.in")
    no_org = _login(client, "noorg@none.in")

    # Missing tenant context fails closed
    assert client.get("/api/v1/departments", headers=no_org).status_code == 403
    assert client.get("/api/state", headers=no_org).status_code == 403

    # 1. RolePermission isolation (settings.py)
    assert client.put(
        "/api/v1/permissions",
        headers=adm_a,
        json={"roleKey": "EMPLOYEE", "permissions": {"modules": {"Payroll": False}}},
    ).status_code == 200
    assert "EMPLOYEE" in client.get("/api/v1/permissions", headers=adm_a).json()["data"]
    assert client.get("/api/v1/permissions", headers=adm_b).json()["count"] == 0

    # 2. DashboardState isolation (compat_state.py)
    assert client.put("/api/state/shared_cfg", headers=adm_a, json={"value": "alpha-secret"}).status_code == 200
    assert client.get("/api/state", headers=adm_a).json()["data"]["shared_cfg"] == "alpha-secret"
    assert "shared_cfg" not in client.get("/api/state", headers=adm_b).json()["data"]

    # 3. OrgIntegration isolation (admin_ops.py)
    int_res = client.put("/api/v1/integrations", headers=adm_a, json={"id": "INT-ALPHA", "name": "Slack A"})
    assert int_res.status_code == 200
    assert client.get("/api/v1/integrations", headers=adm_b).json()["count"] == 0
    assert client.put("/api/v1/integrations", headers=adm_b, json={"id": "INT-ALPHA", "name": "Hijack"}).status_code == 403
    assert client.delete("/api/v1/integrations/INT-ALPHA", headers=adm_b).status_code == 404

    # 4. BenefitConfig isolation (payroll.py)
    assert client.put("/api/v1/benefits", headers=adm_a, json={"companyId": "SHARED-CO", "activeKeys": ["pf"]}).status_code == 200
    assert client.get("/api/v1/benefits?companyId=SHARED-CO", headers=adm_a).json()["activeKeys"] == ["pf"]
    assert client.get("/api/v1/benefits?companyId=SHARED-CO", headers=adm_b).json()["activeKeys"] == []

    # 5. Recruitment & Onboarding & Offboarding isolation
    job_a = client.post("/api/v1/recruitment/jobs", headers=hr_a, json={"title": "Alpha Dev", "department": "Engineering"}).json()["id"]
    assert client.get("/api/v1/recruitment/jobs", headers=hr_b).json()["count"] == 0
    assert client.patch(f"/api/v1/recruitment/jobs/{job_a}", headers=hr_b, json={"title": "Hack"}).status_code == 404
    assert client.post("/api/v1/recruitment/applicants", headers=hr_b, json={"jobId": job_a, "fullName": "X", "email": "x@beta.in"}).status_code == 404

    onb_a = client.post("/api/v1/onboarding/candidates", headers=hr_a, json={"name": "Cand A", "email": "cand.a@alpha.in"}).json()["id"]
    assert client.get("/api/v1/onboarding/candidates", headers=hr_b).json()["count"] == 0
    assert client.patch(f"/api/v1/onboarding/candidates/{onb_a}", headers=hr_b, json={"status": "Hacked"}).status_code == 404

    assert client.post("/api/v1/offboarding", headers=hr_a, json={"employeeId": "EMP-B1", "lastWorkingDay": "2026-12-30"}).status_code == 403
    exit_a = client.post("/api/v1/offboarding", headers=hr_a, json={"employeeId": "EMP-A1", "lastWorkingDay": "2026-12-30"}).json()["id"]
    assert client.get("/api/v1/offboarding", headers=hr_b).json()["count"] == 0
    assert client.patch(f"/api/v1/offboarding/{exit_a}", headers=hr_b, json={"clearanceStatus": "Cleared"}).status_code == 404

    # 6. IT Assets & Software isolation + cross-tenant FK
    assert client.post("/api/v1/it/assets", headers=adm_a, json={"assetTag": "A-01", "name": "Mac", "assignedToId": "EMP-B1"}).status_code == 403
    ast_a = client.post("/api/v1/it/assets", headers=adm_a, json={"assetTag": "A-01", "name": "Mac"}).json()["id"]
    assert client.get("/api/v1/it/assets", headers=adm_b).json()["count"] == 0
    assert client.patch(f"/api/v1/it/assets/{ast_a}", headers=adm_b, json={"status": "retired"}).status_code == 404

    # 7. SupportTicket isolation + cross-tenant FK
    assert client.post("/api/v1/support/tickets", headers=emp_a1, json={"subject": "Help", "description": "Desc", "assignedToId": "ADM-B"}).status_code == 403
    tkt_a = client.post("/api/v1/support/tickets", headers=emp_a1, json={"subject": "Help A", "description": "Desc"}).json()["id"]
    assert client.get("/api/v1/support/tickets", headers=adm_b).json()["count"] == 0
    assert client.patch(f"/api/v1/support/tickets/{tkt_a}", headers=adm_b, json={"status": "Closed"}).status_code == 404

    # 8. Department, Holiday, Announcement isolation
    assert client.post("/api/v1/departments", headers=adm_a, json={"name": "Ops", "code": "AOPS", "managerId": "MGR-B"}).status_code == 403
    hol_a = client.post("/api/v1/holidays", headers=hr_a, json={"title": "Alpha Day", "holidayDate": "2026-12-25"}).json()["id"]
    assert client.get("/api/v1/holidays", headers=emp_b1).json()["count"] == 0
    assert client.delete(f"/api/v1/holidays/{hol_a}", headers=hr_b).status_code == 404

    ann_a = client.post("/api/v1/announcements", headers=hr_a, json={"title": "Alpha News", "message": "Hi"}).json()["id"]
    assert client.get("/api/v1/announcements", headers=emp_b1).json()["count"] == 0
    assert client.delete(f"/api/v1/announcements/{ann_a}", headers=hr_b).status_code == 404

    # 9. Restrictions isolation
    today = date.today()
    assert client.post(
        "/api/admin/employees/EMP-B1/suspend",
        headers=adm_a,
        json={
            "start_date": (today + timedelta(days=1)).isoformat(),
            "end_date": (today + timedelta(days=3)).isoformat(),
            "reason": "Cross tenant attempt",
        },
    ).status_code == 404
    assert client.get("/api/admin/employees/EMP-B1/restrictions", headers=adm_a).status_code == 404


def test_rbac_integrity_and_self_approval_and_deactivation(iso_env: TestClient):
    client = iso_env
    adm_a = _login(client, "adm.a@alpha.in")
    mgr_a = _login(client, "mgr.a@alpha.in")
    mgr_a2 = _login(client, "mgr.a2@alpha.in")
    emp_a1 = _login(client, "emp.a1@alpha.in")
    emp_a2 = _login(client, "emp.a2@alpha.in")

    # 1. Employee cannot delete tasks
    tsk = client.post(
        "/api/v1/tasks",
        headers=mgr_a,
        json={"title": "Sprint Task", "assigneeId": "EMP-A1", "dueDate": "2026-12-28"},
    ).json()["id"]
    assert client.delete(f"/api/v1/tasks/{tsk}", headers=emp_a1).status_code == 403
    assert client.delete(f"/api/v1/tasks/{tsk}", headers=mgr_a).status_code == 200

    # 2. Employee cannot edit own performance scores/status or delete own review
    perf_id = client.post(
        "/api/v1/performance",
        headers=mgr_a,
        json={"employeeId": "EMP-A1", "cycle": "Q4-2026", "overallScore": 4.0, "rating": "Exceeds", "status": "Completed"},
    ).json()["id"]
    assert client.patch(
        f"/api/v1/performance/{perf_id}",
        headers=emp_a1,
        json={"overallScore": 5.0, "rating": "Outstanding", "status": "Approved"},
    ).status_code == 403
    assert client.delete(f"/api/v1/performance/{perf_id}", headers=emp_a1).status_code == 403

    # 3. Employee cannot withdraw another employee's leave & Manager cannot approve outside team
    lv_a1 = client.post(
        "/api/v1/leaves",
        headers=emp_a1,
        json={"leaveType": "Casual Leave", "startDate": "2026-12-26", "endDate": "2026-12-26", "reason": "Personal"},
    ).json()["id"]
    assert client.post(f"/api/v1/leaves/{lv_a1}/withdraw", headers=mgr_a).status_code in {403, 404}
    assert client.post(f"/api/v1/leaves/{lv_a1}/approve", headers=mgr_a2, json={"comment": "Wrong mgr"}).status_code == 404

    # 4. Self-approval blocked for Regularizations & Timesheets, and outside-team blocked
    reg_a1 = client.post(
        "/api/v1/attendance/regularizations",
        headers=emp_a1,
        json={"workDate": "2026-12-22", "issueType": "Missed Check-In", "reason": "Forgot"},
    ).json()["id"]
    reg_mgr = client.post(
        "/api/v1/attendance/regularizations",
        headers=mgr_a,
        json={"workDate": "2026-12-22", "issueType": "Missed Check-In", "reason": "Forgot"},
    ).json()["id"]
    assert client.patch(f"/api/v1/attendance/regularizations/{reg_mgr}", headers=mgr_a, json={"status": "Approved"}).status_code == 403
    assert client.patch(f"/api/v1/attendance/regularizations/{reg_a1}", headers=mgr_a2, json={"status": "Approved"}).status_code == 403

    ts_a1 = client.post(
        "/api/v1/timesheets",
        headers=emp_a1,
        json={"weekStart": "2026-12-14", "weekEnd": "2026-12-20", "totalHours": 40, "entries": [], "reason": "Weekly"},
    ).json()["id"]
    ts_mgr = client.post(
        "/api/v1/timesheets",
        headers=mgr_a,
        json={"weekStart": "2026-12-14", "weekEnd": "2026-12-20", "totalHours": 40, "entries": [], "reason": "Weekly"},
    ).json()["id"]
    assert client.patch(f"/api/v1/timesheets/{ts_mgr}/review", headers=mgr_a, json={"status": "Approved"}).status_code == 403
    assert client.patch(f"/api/v1/timesheets/{ts_a1}/review", headers=mgr_a2, json={"status": "Approved"}).status_code == 403

    # 5. Shift swap target must belong to same tenant
    assert client.post(
        "/api/v1/shifts/swaps",
        headers=emp_a1,
        json={"targetDate": "2026-12-28", "requestedShift": "Morning", "swapWithId": "EMP-B1", "reason": "Need morning"},
    ).status_code == 403

    # 6. Deactivated employee sessions are immediately revoked
    assert client.delete("/api/v1/employees/EMP-A2", headers=adm_a).status_code == 200
    assert client.get("/api/v1/auth/me", headers=emp_a2).status_code in {401, 403}
