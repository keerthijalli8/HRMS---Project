"""Pytest suite for Admin-configured Role & User Permissions enforcement."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import hash_pbkdf2_password, issue_access_token
from app.main import app
from app.models.core import Employee, LeaveRequest, Organization, TenantRecord, UserAccount
from app.services.permissions_service import make_default_permissions


@pytest.fixture()
def perm_env():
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
    try:
        pwd_hash = hash_pbkdf2_password("Secret@123")
        db.add(TenantRecord(id="TEN-TEST", name="Test Tenant", plan_name="Enterprise", status="Active"))
        db.flush()
        db.add(Organization(id="ORG-TEST", tenant_id="TEN-TEST", name="Test Org", tagline="Test Tagline", status="ACTIVE"))
        db.flush()
        users = [
            ("ADM-01", "Alice Admin", "admin1@company.in", "ADMIN", "Organization Admin"),
            ("HR-01", "Hannah HR", "hr@company.in", "HR", "HR Manager"),
            ("MGR-01", "Mark Manager", "manager@company.in", "MANAGER", "Department Manager"),
            ("TL-01", "Terry Lead", "tl@company.in", "TEAM_LEAD", "Team Leader"),
            ("EMP-01", "Evan Employee", "emp1@company.in", "EMPLOYEE", "Software Engineer"),
            ("EMP-02", "Eva Employee", "emp2@company.in", "EMPLOYEE", "QA Engineer"),
        ]
        for emp_id, name, email, role, designation in users:
            db.add(
                Employee(
                    id=emp_id,
                    name=name,
                    work_email=email,
                    department="Engineering",
                    designation=designation,
                    role=role,
                    organization_id="ORG-TEST",
                    is_active=1,
                    employment_status="ACTIVE",
                )
            )
        db.flush()
        for emp_id, name, email, role, designation in users:
            db.add(
                UserAccount(
                    id=f"usr-{emp_id.lower()}",
                    employee_id=emp_id,
                    email=email,
                    password_hash=pwd_hash,
                    role=role,
                    is_locked=0,
                )
            )
        db.add(
            LeaveRequest(
                id="LV-TEST-1",
                employee_id="EMP-01",
                leave_type="Casual Leave",
                start_date="2026-12-20",
                end_date="2026-12-21",
                days=2.0,
                reason="Family event",
                status="Pending",
            )
        )
        db.commit()
    finally:
        db.close()

    client = TestClient(app)

    def _headers(emp_id: str, email: str, role: str) -> dict[str, str]:
        token = issue_access_token(f"usr-{emp_id.lower()}", emp_id, email, role, token_version=0)
        return {"Authorization": f"Bearer {token}"}

    tokens = {
        "ADMIN": _headers("ADM-01", "admin1@company.in", "ADMIN"),
        "HR": _headers("HR-01", "hr@company.in", "HR"),
        "MANAGER": _headers("MGR-01", "manager@company.in", "MANAGER"),
        "TEAM_LEAD": _headers("TL-01", "tl@company.in", "TEAM_LEAD"),
        "EMP1": _headers("EMP-01", "emp1@company.in", "EMPLOYEE"),
        "EMP2": _headers("EMP-02", "emp2@company.in", "EMPLOYEE"),
    }

    try:
        yield client, tokens
    finally:
        app.dependency_overrides.clear()


def test_permissions_me_returns_role_defaults(perm_env):
    client, tokens = perm_env
    res_hr = client.get("/api/v1/permissions/me", headers=tokens["HR"])
    assert res_hr.status_code == 200
    data_hr = res_hr.json()["data"]
    assert data_hr["modules"]["Employees"] is True
    assert data_hr["actions"]["Employees"]["Add Employee"] is True

    res_emp = client.get("/api/v1/permissions/me", headers=tokens["EMP1"])
    assert res_emp.status_code == 200
    data_emp = res_emp.json()["data"]
    assert data_emp["modules"]["Employees"] is False
    assert data_emp["modules"]["Leaves"] is True
    assert data_emp["actions"]["Leaves"]["Apply for Leave"] is True


def test_only_admin_can_update_permissions(perm_env):
    client, tokens = perm_env
    payload = {"roleKey": "EMPLOYEE", "permissions": make_default_permissions("Employee")}
    res = client.put("/api/v1/permissions", json=payload, headers=tokens["HR"])
    assert res.status_code == 403


def test_admin_can_grant_manager_employee_creation_access(perm_env):
    client, tokens = perm_env
    new_emp_payload = {
        "id": "EMP-900",
        "name": "New Recruit",
        "workEmail": "recruit900@company.in",
        "department": "Engineering",
        "designation": "Software Engineer",
        "role": "EMPLOYEE",
    }

    # By default, Manager does NOT have Add Employee permission -> blocked 403
    blocked = client.post("/api/v1/employees", json=new_emp_payload, headers=tokens["MANAGER"])
    assert blocked.status_code == 403
    assert blocked.json()["code"] == "PERMISSION_DENIED"

    # Admin grants Department Manager -> Employees -> Add Employee
    mgr_perms = make_default_permissions("Department Manager")
    mgr_perms["modules"]["Employees"] = True
    mgr_perms["actions"]["Employees"]["Add Employee"] = True
    save_res = client.put(
        "/api/v1/permissions",
        json={"roleKey": "DEPARTMENT MANAGER", "permissions": mgr_perms},
        headers=tokens["ADMIN"],
    )
    assert save_res.status_code == 200

    # Now Manager has access and succeeds -> 201 Created
    allowed = client.post("/api/v1/employees", json=new_emp_payload, headers=tokens["MANAGER"])
    assert allowed.status_code == 201
    assert allowed.json()["id"] == "EMP-900"


def test_admin_revoking_hr_permission_blocks_endpoint(perm_env):
    client, tokens = perm_env
    hr_perms = make_default_permissions("HR Manager")
    hr_perms["actions"]["Employees"]["Delete Employee"] = False
    save_res = client.put(
        "/api/v1/permissions",
        json={"roleKey": "HR MANAGER", "permissions": hr_perms},
        headers=tokens["ADMIN"],
    )
    assert save_res.status_code == 200

    res = client.delete("/api/v1/employees/EMP-02", headers=tokens["HR"])
    assert res.status_code == 403
    assert res.json()["code"] == "PERMISSION_DENIED"


def test_individual_user_override_takes_precedence_over_role(perm_env):
    client, tokens = perm_env

    # Revoke Apply for Leave specifically for EMP-01 only
    emp1_perms = make_default_permissions("Employee")
    emp1_perms["actions"]["Leaves"]["Apply for Leave"] = False
    save_res = client.put(
        "/api/v1/permissions",
        json={"roleKey": "USER:EMP-01", "permissions": emp1_perms},
        headers=tokens["ADMIN"],
    )
    assert save_res.status_code == 200

    leave_payload = {
        "leaveType": "Sick Leave",
        "startDate": "2026-12-26",
        "endDate": "2026-12-27",
        "reason": "Doctor appointment",
    }

    res_emp1 = client.post("/api/v1/leaves", json=leave_payload, headers=tokens["EMP1"])
    assert res_emp1.status_code == 403
    assert res_emp1.json()["code"] == "PERMISSION_DENIED"

    # EMP-02 inherits the Employee role default and succeeds -> 201 Created
    res_emp2 = client.post("/api/v1/leaves", json=leave_payload, headers=tokens["EMP2"])
    assert res_emp2.status_code == 201


def test_team_lead_leave_approval_respects_admin_revocation(perm_env):
    client, tokens = perm_env
    tl_perms = make_default_permissions("Team Leader")
    tl_perms["actions"]["Leaves"]["Approve Leave"] = False
    client.put(
        "/api/v1/permissions",
        json={"roleKey": "TEAM LEADER", "permissions": tl_perms},
        headers=tokens["ADMIN"],
    )

    res = client.patch(
        "/api/v1/leaves/LV-TEST-1/review",
        json={"status": "Approved", "comment": "Approved by TL"},
        headers=tokens["TEAM_LEAD"],
    )
    assert res.status_code == 403
    assert res.json()["code"] == "PERMISSION_DENIED"
