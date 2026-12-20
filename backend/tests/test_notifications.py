"""Pytest suite for DB-only scoped notifications and per-user read/dismiss state."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import hash_pbkdf2_password, issue_access_token
from app.main import app
from app.models.core import Employee, NotificationItem, UserAccount


@pytest.fixture()
def notif_env():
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
        users = [
            ("ADM-01", "Alice Admin", "admin1@company.in", "ADMIN"),
            ("HR-01", "Hannah HR", "hr1@company.in", "HR"),
            ("EMP-01", "Evan Employee", "emp1@company.in", "EMPLOYEE"),
        ]
        for emp_id, name, email, role in users:
            db.add(
                Employee(
                    id=emp_id,
                    name=name,
                    work_email=email,
                    department="Engineering",
                    designation=role.title(),
                    role=role,
                    is_active=1,
                    employment_status="ACTIVE",
                )
            )
            db.add(
                UserAccount(
                    id=f"usr-{emp_id.lower()}",
                    employee_id=emp_id,
                    email=email,
                    password_hash=pwd_hash,
                    role=role,
                )
            )
        db.add_all(
            [
                NotificationItem(
                    id="N_ALL_1",
                    employee_id="all",
                    category="announcement",
                    title="Company All Hands",
                    message="Friday 4 PM townhall",
                    is_read=0,
                ),
                NotificationItem(
                    id="N_ADM_1",
                    employee_id="ADM-01",
                    category="compliance",
                    title="Admin Alert",
                    message="Audit review scheduled",
                    is_read=0,
                ),
                NotificationItem(
                    id="N_EMP_1",
                    employee_id="EMP-01",
                    category="leave",
                    title="Leave Approved",
                    message="Your leave was approved",
                    is_read=0,
                ),
            ]
        )
        db.commit()
    finally:
        db.close()

    client = TestClient(app)

    def _hdr(emp_id: str, email: str, role: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {issue_access_token(f'usr-{emp_id.lower()}', emp_id, email, role)}"}

    yield client, {
        "ADMIN": _hdr("ADM-01", "admin1@company.in", "ADMIN"),
        "HR": _hdr("HR-01", "hr1@company.in", "HR"),
        "EMP": _hdr("EMP-01", "emp1@company.in", "EMPLOYEE"),
    }
    app.dependency_overrides.clear()
    engine.dispose()


def test_notifications_are_scoped_and_unread_count_isolated_per_user(notif_env):
    client, tokens = notif_env

    # Admin and HR only see their own notifications + "all" (not EMP-01's private notifications)
    adm_res = client.get("/api/v1/notifications", headers=tokens["ADMIN"]).json()
    assert {item["id"] for item in adm_res["data"]} == {"N_ALL_1", "N_ADM_1"}
    assert adm_res["unreadCount"] == 2

    hr_res = client.get("/api/v1/notifications", headers=tokens["HR"]).json()
    assert {item["id"] for item in hr_res["data"]} == {"N_ALL_1"}
    assert hr_res["unreadCount"] == 1

    emp_res = client.get("/api/v1/notifications", headers=tokens["EMP"]).json()
    assert {item["id"] for item in emp_res["data"]} == {"N_ALL_1", "N_EMP_1"}
    assert emp_res["unreadCount"] == 2

    # Admin marks N_ALL_1 read -> Admin unread drops to 1, Employee still has 2 unread
    patch_res = client.patch("/api/v1/notifications/N_ALL_1/read", json={"isRead": True}, headers=tokens["ADMIN"])
    assert patch_res.status_code == 200
    assert patch_res.json()["data"]["isRead"] is True

    adm_after = client.get("/api/v1/notifications", headers=tokens["ADMIN"]).json()
    assert adm_after["unreadCount"] == 1

    emp_still = client.get("/api/v1/notifications", headers=tokens["EMP"]).json()
    assert emp_still["unreadCount"] == 2

    # Admin mark all read drops Admin unread to 0 without affecting Employee
    mark_all = client.post("/api/v1/notifications/read-all", json={}, headers=tokens["ADMIN"])
    assert mark_all.status_code == 200
    assert mark_all.json()["unreadCount"] == 0
    assert client.get("/api/v1/notifications", headers=tokens["ADMIN"]).json()["unreadCount"] == 0
    assert client.get("/api/v1/notifications", headers=tokens["EMP"]).json()["unreadCount"] == 2

    # Employee dismisses N_ALL_1 -> hidden only for Employee
    del_res = client.delete("/api/v1/notifications/N_ALL_1", headers=tokens["EMP"])
    assert del_res.status_code == 200
    emp_final = client.get("/api/v1/notifications", headers=tokens["EMP"]).json()
    assert {item["id"] for item in emp_final["data"]} == {"N_EMP_1"}
    assert emp_final["unreadCount"] == 1
    assert {item["id"] for item in client.get("/api/v1/notifications", headers=tokens["ADMIN"]).json()["data"]} == {"N_ALL_1", "N_ADM_1"}


def test_notifications_deduplicate_repeated_entries(notif_env):
    client, tokens = notif_env

    # Repeated POST with identical content is deduplicated server-side
    first = client.post(
        "/api/v1/notifications",
        headers=tokens["HR"],
        json={
            "employeeId": "HR-01",
            "category": "employee",
            "icon": "users",
            "title": "New employee added",
            "message": "Demo User joined Engineering as Junior Software Developer.",
        },
    )
    assert first.status_code == 201
    notif_id = first.json()["id"]

    # Mark first read, then re-post identical payload -> still deduplicated
    assert (
        client.patch(
            f"/api/v1/notifications/{notif_id}/read",
            headers=tokens["HR"],
            json={"isRead": True},
        ).status_code
        == 200
    )

    dup = client.post(
        "/api/v1/notifications",
        headers=tokens["HR"],
        json={
            "employeeId": "HR-01",
            "category": "Employee",
            "icon": "users",
            "title": "  New employee added ",
            "message": "Demo User joined Engineering as Junior Software Developer.",
        },
    )
    assert dup.status_code == 201
    assert dup.json().get("deduplicated") is True

    # Verify GET returns only unique items
    hr_list = client.get("/api/v1/notifications", headers=tokens["HR"]).json()
    matching = [x for x in hr_list["data"] if x["title"] == "New employee added"]
    assert len(matching) == 1
