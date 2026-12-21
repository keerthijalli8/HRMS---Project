"""Pytest suite for Manager Leave Approval workflow endpoints and RBAC."""

from __future__ import annotations

import json
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import hash_pbkdf2_password, issue_access_token
from app.main import app
from app.models.core import Department, Employee, LeaveRequest, Organization, TenantRecord, UserAccount


@pytest.fixture()
def mgr_leave_env():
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

    db = TestingSession()
    db.add(TenantRecord(id="TEN-1", name="Test Tenant", status="Active"))
    db.add(Organization(id="ORG-1", tenant_id="TEN-1", name="Test Org", tagline="Enterprise HRMS", status="Active"))
    db.add(Department(id="DEPT-ENG", name="Engineering", code="ENG", manager_id="MGR-1", status="Active"))
    db.flush()
    db.add_all(
        [
            Employee(
                id="MGR-1",
                organization_id="ORG-1",
                name="Manager One",
                work_email="mgr@test.in",
                department="Engineering",
                designation="Engineering Manager",
                role="MANAGER",
                is_active=1,
                profile_json=json.dumps({}),
            ),
            Employee(
                id="EMP-1",
                organization_id="ORG-1",
                name="Dev One",
                work_email="emp1@test.in",
                department="Engineering",
                designation="Software Engineer",
                role="EMPLOYEE",
                is_active=1,
                profile_json=json.dumps({}),
            ),
            Employee(
                id="EMP-2",
                organization_id="ORG-1",
                name="Dev Two",
                work_email="emp2@test.in",
                department="Engineering",
                designation="QA Engineer",
                role="EMPLOYEE",
                is_active=1,
                profile_json=json.dumps({}),
            ),
        ]
    )
    db.flush()
    db.add_all(
        [
            UserAccount(
                id="usr-mgr-1",
                employee_id="MGR-1",
                email="mgr@test.in",
                password_hash=hash_pbkdf2_password("Secret123!"),
                role="MANAGER",
            ),
            UserAccount(
                id="usr-emp-1",
                employee_id="EMP-1",
                email="emp1@test.in",
                password_hash=hash_pbkdf2_password("Secret123!"),
                role="EMPLOYEE",
            ),
            UserAccount(
                id="usr-emp-2",
                employee_id="EMP-2",
                email="emp2@test.in",
                password_hash=hash_pbkdf2_password("Secret123!"),
                role="EMPLOYEE",
            ),
            LeaveRequest(
                id="LV_EMP1",
                employee_id="EMP-1",
                leave_type="Casual Leave",
                start_date="2026-12-22",
                end_date="2026-12-23",
                days=2.0,
                reason="Family function",
                status="Pending",
            ),
            LeaveRequest(
                id="LV_EMP2",
                employee_id="EMP-2",
                leave_type="Sick Leave",
                start_date="2026-12-24",
                end_date="2026-12-24",
                days=1.0,
                reason="Doctor visit",
                status="Pending",
            ),
            LeaveRequest(
                id="LV_MGR1",
                employee_id="MGR-1",
                leave_type="Earned Leave",
                start_date="2026-12-28",
                end_date="2026-12-29",
                days=2.0,
                reason="Year end break",
                status="Pending",
            ),
        ]
    )
    db.commit()
    db.close()

    mgr_token = issue_access_token("usr-mgr-1", "MGR-1", "mgr@test.in", "MANAGER")
    emp_token = issue_access_token("usr-emp-1", "EMP-1", "emp1@test.in", "EMPLOYEE")

    with TestClient(app) as client:
        yield {
            "client": client,
            "mgr_headers": {"Authorization": f"Bearer {mgr_token}"},
            "emp_headers": {"Authorization": f"Bearer {emp_token}"},
        }

    app.dependency_overrides.clear()


def test_manager_leave_approval_and_rejection_workflow(mgr_leave_env):
    client = mgr_leave_env["client"]
    mgr_headers = mgr_leave_env["mgr_headers"]
    emp_headers = mgr_leave_env["emp_headers"]

    # 1. Employee cannot access Manager approval APIs
    assert client.get("/api/v1/leaves/manager/pending", headers=emp_headers).status_code == 403
    assert client.get("/api/v1/leaves/manager/history", headers=emp_headers).status_code == 403
    assert client.post("/api/v1/leaves/LV_EMP1/approve", json={}, headers=emp_headers).status_code == 403
    assert client.post("/api/v1/leaves/LV_EMP1/reject", json={"reason": "No"}, headers=emp_headers).status_code == 403

    # 2. Manager views pending leave requests (excludes Manager's own LV_MGR1)
    pending_res = client.get("/api/v1/leaves/manager/pending", headers=mgr_headers)
    assert pending_res.status_code == 200
    pending_body = pending_res.json()
    assert pending_body["counts"] == {"pending": 2, "approved": 0, "rejected": 0}
    assert {item["id"] for item in pending_body["data"]} == {"LV_EMP1", "LV_EMP2"}

    # 3. Manager cannot approve or reject their own leave
    self_approve = client.post("/api/v1/leaves/LV_MGR1/approve", json={}, headers=mgr_headers)
    assert self_approve.status_code == 403

    # 4. Manager approves LV_EMP1
    approve_res = client.post(
        "/api/v1/leaves/LV_EMP1/approve",
        json={"comment": "Coverage confirmed"},
        headers=mgr_headers,
    )
    assert approve_res.status_code == 200
    approve_data = approve_res.json()
    assert approve_data["data"]["status"] == "Approved"
    assert approve_data["data"]["reviewedBy"] == "MGR-1"
    assert approve_data["data"]["reviewedAt"]
    assert approve_data["balances"]["casual"]["used"] == 2.0
    assert approve_data["balances"]["casual"]["available"] == 10.0

    # 5. Duplicate approval is prevented
    dup_approve = client.post("/api/v1/leaves/LV_EMP1/approve", json={}, headers=mgr_headers)
    assert dup_approve.status_code == 409

    # 6. Manager rejects LV_EMP2
    reject_res = client.post(
        "/api/v1/leaves/LV_EMP2/reject",
        json={"reason": "Release freeze window"},
        headers=mgr_headers,
    )
    assert reject_res.status_code == 200
    reject_data = reject_res.json()
    assert reject_data["data"]["status"] == "Rejected"
    assert reject_data["data"]["rejectionReason"] == "Release freeze window"

    # 7. Duplicate rejection is prevented
    dup_reject = client.post("/api/v1/leaves/LV_EMP2/reject", json={"reason": "Again"}, headers=mgr_headers)
    assert dup_reject.status_code == 409

    # 8. Pending queue is now empty and counters reflect 0 pending, 1 approved, 1 rejected
    pending_after = client.get("/api/v1/leaves/manager/pending", headers=mgr_headers)
    assert pending_after.status_code == 200
    assert pending_after.json()["counts"] == {"pending": 0, "approved": 1, "rejected": 1}
    assert pending_after.json()["data"] == []

    # 9. History contains both approved and rejected requests
    history_res = client.get("/api/v1/leaves/manager/history", headers=mgr_headers)
    assert history_res.status_code == 200
    history_ids = {item["id"]: item["status"] for item in history_res.json()["data"]}
    assert history_ids == {"LV_EMP1": "Approved", "LV_EMP2": "Rejected"}
