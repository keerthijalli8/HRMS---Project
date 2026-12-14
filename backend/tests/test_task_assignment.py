"""Tests for authenticated, team-scoped sprint task assignment."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import issue_access_token
from app.main import create_app
from app.models.core import (
    Department,
    Employee,
    NotificationItem,
    Organization,
    PerformanceKpi,
    TaskItem,
    TenantRecord,
    UserAccount,
    WorkspaceMeeting,
    WorkspaceProject,
)


@pytest.fixture()
def task_env():
    schema_map = {table.schema: None for table in Base.metadata.tables.values() if table.schema}
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        execution_options={"schema_translate_map": schema_map},
    )
    Base.metadata.create_all(bind=engine)
    testing_session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    with testing_session() as db:
        db.add(
            TenantRecord(
                id="TEN-TASKS",
                name="Task Test Tenant",
                status="Active",
            )
        )
        db.add(
            Organization(
                id="ORG-TASKS",
                name="Task Test Organization",
                tagline="Testing",
                tenant_id="TEN-TASKS",
                status="ACTIVE",
            )
        )
        db.add_all(
            [
                Employee(
                    id="MGR-01",
                    name="Morgan Manager",
                    work_email="manager@tasks.test",
                    department="Engineering",
                    designation="Engineering Manager",
                    role="MANAGER",
                    organization_id="ORG-TASKS",
                    is_active=1,
                    employment_status="ACTIVE",
                ),
                Employee(
                    id="EMP-TEAM-01",
                    name="Taylor Engineer",
                    work_email="taylor@tasks.test",
                    department="Engineering",
                    designation="Software Engineer",
                    role="EMPLOYEE",
                    organization_id="ORG-TASKS",
                    is_active=1,
                    employment_status="ACTIVE",
                ),
                Employee(
                    id="EMP-TEAM-02",
                    name="Jordan Developer",
                    work_email="jordan@tasks.test",
                    department="Engineering",
                    designation="QA Engineer",
                    role="EMPLOYEE",
                    organization_id="ORG-TASKS",
                    is_active=1,
                    employment_status="ACTIVE",
                ),
                Employee(
                    id="EMP-INACTIVE",
                    name="Inactive Engineer",
                    work_email="inactive@tasks.test",
                    department="Engineering",
                    designation="Software Engineer",
                    role="EMPLOYEE",
                    organization_id="ORG-TASKS",
                    is_active=0,
                    employment_status="INACTIVE",
                ),
                Employee(
                    id="EMP-OTHER-TEAM",
                    name="Casey Designer",
                    work_email="casey@tasks.test",
                    department="Design",
                    designation="Product Designer",
                    role="EMPLOYEE",
                    organization_id="ORG-TASKS",
                    is_active=1,
                    employment_status="ACTIVE",
                ),
            ]
        )
        db.add_all(
            [
                UserAccount(
                    id="USR-MGR-01",
                    employee_id="MGR-01",
                    email="manager@tasks.test",
                    password_hash="test-only",
                    role="MANAGER",
                ),
                UserAccount(
                    id="USR-EMP-01",
                    employee_id="EMP-TEAM-01",
                    email="taylor@tasks.test",
                    password_hash="test-only",
                    role="EMPLOYEE",
                ),
                UserAccount(
                    id="USR-EMP-02",
                    employee_id="EMP-TEAM-02",
                    email="jordan@tasks.test",
                    password_hash="test-only",
                    role="EMPLOYEE",
                ),
                UserAccount(
                    id="USR-OUTSIDE",
                    employee_id="EMP-OTHER-TEAM",
                    email="casey@tasks.test",
                    password_hash="test-only",
                    role="EMPLOYEE",
                ),
            ]
        )
        db.add_all(
            [
                Department(
                    id="DEPT-ENG",
                    name="Engineering",
                    code="ENG",
                    status="Active",
                    manager_id="MGR-01",
                ),
                Department(
                    id="DEPT-DESIGN",
                    name="Design",
                    code="DSN",
                    status="Active",
                    manager_id="OTHER-MANAGER",
                ),
            ]
        )
        db.commit()

    app = create_app()

    def override_get_db():
        db = testing_session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    manager_token = issue_access_token(
        "usr-manager", "MGR-01", "manager@tasks.test", "MANAGER"
    )
    employee_token = issue_access_token(
        "usr-employee", "EMP-TEAM-01", "taylor@tasks.test", "EMPLOYEE"
    )
    second_employee_token = issue_access_token(
        "usr-employee-2", "EMP-TEAM-02", "jordan@tasks.test", "EMPLOYEE"
    )
    outside_token = issue_access_token(
        "usr-outside", "EMP-OTHER-TEAM", "casey@tasks.test", "EMPLOYEE"
    )

    with TestClient(app) as client:
        yield {
            "client": client,
            "manager_headers": {"Authorization": f"Bearer {manager_token}"},
            "employee_headers": {"Authorization": f"Bearer {employee_token}"},
            "second_employee_headers": {"Authorization": f"Bearer {second_employee_token}"},
            "outside_headers": {"Authorization": f"Bearer {outside_token}"},
            "session_factory": testing_session,
        }

    app.dependency_overrides.clear()
    engine.dispose()


def test_manager_assignees_are_active_and_team_scoped(task_env):
    response = task_env["client"].get(
        "/api/v1/employees?taskAssignees=true",
        headers=task_env["manager_headers"],
    )

    assert response.status_code == 200, response.text
    assert response.json()["count"] == 2
    employees_by_id = {employee["id"]: employee for employee in response.json()["data"]}
    assert set(employees_by_id) == {"EMP-TEAM-01", "EMP-TEAM-02"}
    assert employees_by_id["EMP-TEAM-01"]["name"] == "Taylor Engineer"
    assert employees_by_id["EMP-TEAM-01"]["department"] == "Engineering"
    assert employees_by_id["EMP-TEAM-01"]["designation"] == "Software Engineer"


def test_assignment_persists_task_and_notification_for_selected_employee(task_env):
    task_a = task_env["client"].post(
        "/api/v1/tasks",
        headers=task_env["manager_headers"],
        json={
            "title": "Task A",
            "description": "First assigned task",
            "assigneeId": "EMP-TEAM-01",
            "priority": "High",
            "dueDate": "2026-12-20",
            "meta": {
                "startDate": "2026-12-14",
                "linkedGoal": "Improve delivery",
            },
        },
    )
    task_b = task_env["client"].post(
        "/api/v1/tasks",
        headers=task_env["manager_headers"],
        json={"title": "Task B", "assigneeId": "EMP-TEAM-02"},
    )

    assert task_a.status_code == task_b.status_code == 201, (task_a.text, task_b.text)
    task_a_id = task_a.json()["data"]["id"]
    task_b_id = task_b.json()["data"]["id"]
    assert task_a.json()["data"]["assigneeId"] == "EMP-TEAM-01"
    assert task_b.json()["data"]["assigneeId"] == "EMP-TEAM-02"

    with task_env["session_factory"]() as db:
        persisted_a = db.get(TaskItem, task_a_id)
        persisted_b = db.get(TaskItem, task_b_id)
        notifications = db.scalars(
            select(NotificationItem).where(
                NotificationItem.category == "task",
            )
        ).all()
        assert persisted_a.assignee_id == "EMP-TEAM-01"
        assert persisted_b.assignee_id == "EMP-TEAM-02"
        assert persisted_a.assigned_by == "MGR-01"
        assert persisted_a.assigned_by_name == "Morgan Manager"
        assert persisted_a.due_date == "2026-12-20"
        assert json.loads(persisted_a.meta_json) == {
            "startDate": "2026-12-14",
            "linkedGoal": "Improve delivery",
        }
        assert {item.employee_id for item in notifications} == {"EMP-TEAM-01", "EMP-TEAM-02"}
        assert {json.loads(item.meta_json)["taskId"] for item in notifications} == {task_a_id, task_b_id}

    employee_a_tasks = task_env["client"].get(
        "/api/v1/tasks",
        headers=task_env["employee_headers"],
    )
    employee_b_tasks = task_env["client"].get(
        "/api/v1/tasks",
        headers=task_env["second_employee_headers"],
    )
    outside_tasks = task_env["client"].get(
        "/api/v1/tasks",
        headers=task_env["outside_headers"],
    )
    assert [task["id"] for task in employee_a_tasks.json()["data"]] == [task_a_id]
    assert [task["id"] for task in employee_b_tasks.json()["data"]] == [task_b_id]
    assert outside_tasks.json()["data"] == []

    assert task_env["client"].patch(
        f"/api/v1/tasks/{task_b_id}",
        headers=task_env["employee_headers"],
        json={"progress": 10},
    ).status_code == 403
    assert task_env["client"].patch(
        f"/api/v1/tasks/{task_a_id}",
        headers=task_env["second_employee_headers"],
        json={"progress": 10},
    ).status_code == 403

    notifications_a = task_env["client"].get(
        "/api/v1/notifications",
        headers=task_env["employee_headers"],
    )
    notifications_b = task_env["client"].get(
        "/api/v1/notifications",
        headers=task_env["second_employee_headers"],
    )
    assert [item["meta"]["taskId"] for item in notifications_a.json()["data"]] == [task_a_id]
    assert [item["meta"]["taskId"] for item in notifications_b.json()["data"]] == [task_b_id]


def test_employee_progress_updates_are_visible_to_manager(task_env):
    created = task_env["client"].post(
        "/api/v1/tasks",
        headers=task_env["manager_headers"],
        json={"title": "Implement task sync", "assigneeId": "EMP-TEAM-01"},
    )
    task_id = created.json()["data"]["id"]

    updated = task_env["client"].patch(
        f"/api/v1/tasks/{task_id}",
        headers=task_env["employee_headers"],
        json={"status": "In progress", "progress": 65},
    )
    assert updated.status_code == 200
    assert updated.json()["data"]["progress"] == 65

    manager_tasks = task_env["client"].get(
        "/api/v1/tasks",
        headers=task_env["manager_headers"],
    )
    manager_task = next(item for item in manager_tasks.json()["data"] if item["id"] == task_id)
    assert manager_task["progress"] == 65

    manager_update = task_env["client"].patch(
        f"/api/v1/tasks/{task_id}",
        headers=task_env["manager_headers"],
        json={"status": "Done"},
    )
    assert manager_update.status_code == 200
    assert manager_update.json()["data"]["status"] == "Done"


def test_manager_cannot_assign_outside_team_or_omit_assignee(task_env):
    outside_team = task_env["client"].post(
        "/api/v1/tasks",
        headers=task_env["manager_headers"],
        json={"title": "Outside task", "assigneeId": "EMP-OTHER-TEAM"},
    )
    missing_assignee = task_env["client"].post(
        "/api/v1/tasks",
        headers=task_env["manager_headers"],
        json={"title": "No assignee"},
    )
    inactive_assignee = task_env["client"].post(
        "/api/v1/tasks",
        headers=task_env["manager_headers"],
        json={"title": "Inactive task", "assigneeId": "EMP-INACTIVE"},
    )

    assert outside_team.status_code == 403
    assert missing_assignee.status_code == 422
    assert inactive_assignee.status_code == 404


def test_project_lead_id_is_team_scoped_and_persisted(task_env):
    created = task_env["client"].post(
        "/api/v1/projects",
        headers=task_env["manager_headers"],
        json={
            "code": "PLAT",
            "name": "Platform initiative",
            "leadId": "EMP-TEAM-02",
            "leadName": "Client supplied name",
            "members": [{"id": "EMP-TEAM-02", "name": "Jordan Developer", "role": "Lead Engineer"}],
        },
    )

    assert created.status_code == 201, created.text
    project_id = created.json()["id"]
    assert created.json()["data"]["leadId"] == "EMP-TEAM-02"
    assert created.json()["data"]["leadName"] == "Jordan Developer"
    with task_env["session_factory"]() as db:
        project = db.get(WorkspaceProject, project_id)
        assert project.lead_id == "EMP-TEAM-02"
        assert project.lead_name == "Jordan Developer"

    outside_team = task_env["client"].post(
        "/api/v1/projects",
        headers=task_env["manager_headers"],
        json={
            "name": "Unauthorized initiative",
            "leadId": "EMP-OTHER-TEAM",
        },
    )
    assert outside_team.status_code == 403


def test_meeting_is_persisted_and_visible_only_to_scoped_employees(task_env):
    meeting_date = (datetime.now(timezone(timedelta(hours=5, minutes=30))).date() + timedelta(days=1)).isoformat()
    created = task_env["client"].post(
        "/api/v1/meetings",
        headers=task_env["manager_headers"],
        json={
            "title": "Engineering planning",
            "type": "Planning",
            "date": meeting_date,
            "startTime": "10:00",
            "endTime": "11:00",
            "location": "Engineering room",
            "agenda": "Review sprint goals",
            "recurrence": "Weekly",
            "meta": {"timeZone": "Asia/Kolkata"},
        },
    )

    assert created.status_code == 201, created.text
    meeting_id = created.json()["id"]
    saved = created.json()["data"]
    assert saved["id"] == meeting_id
    assert saved["organizerId"] == "MGR-01"
    assert saved["recurrence"] == "Weekly"
    attendee_ids = {attendee["id"] for attendee in saved["attendees"]}
    assert attendee_ids == {"EMP-TEAM-01", "EMP-TEAM-02"}

    with task_env["session_factory"]() as db:
        meeting = db.get(WorkspaceMeeting, meeting_id)
        notifications = db.scalars(
            select(NotificationItem).where(NotificationItem.category == "meeting")
        ).all()
        assert meeting.meeting_date == meeting_date
        assert meeting.organizer_id == "MGR-01"
        assert json.loads(meeting.meta_json)["timeZone"] == "Asia/Kolkata"
        assert {notification.employee_id for notification in notifications} == attendee_ids
        assert {json.loads(notification.meta_json)["meetingId"] for notification in notifications} == {meeting_id}

    employee_meetings = task_env["client"].get(
        "/api/v1/meetings",
        headers=task_env["employee_headers"],
    )
    outside_meetings = task_env["client"].get(
        "/api/v1/meetings",
        headers=task_env["outside_headers"],
    )
    assert [meeting["id"] for meeting in employee_meetings.json()["data"]] == [meeting_id]
    assert outside_meetings.json()["data"] == []


def test_meeting_schedule_rejects_past_dates_and_invalid_times(task_env):
    yesterday = (datetime.now(timezone(timedelta(hours=5, minutes=30))).date() - timedelta(days=1)).isoformat()
    valid_date = (datetime.now(timezone(timedelta(hours=5, minutes=30))).date() + timedelta(days=1)).isoformat()
    base_payload = {
        "title": "Engineering planning",
        "type": "Planning",
        "date": valid_date,
        "startTime": "10:00",
        "endTime": "11:00",
        "location": "Engineering room",
    }

    past_date = task_env["client"].post(
        "/api/v1/meetings",
        headers=task_env["manager_headers"],
        json={**base_payload, "date": yesterday},
    )
    invalid_times = task_env["client"].post(
        "/api/v1/meetings",
        headers=task_env["manager_headers"],
        json={**base_payload, "endTime": "10:00"},
    )

    assert past_date.status_code == 422
    assert "past" in past_date.json()["error"].lower()
    assert invalid_times.status_code == 422
    assert "later" in invalid_times.json()["error"].lower()


def test_kpi_records_persist_and_follow_employee_scope(task_env):
    created = task_env["client"].post(
        "/api/v1/performance/kpis",
        headers=task_env["manager_headers"],
        json={
            "employeeId": "EMP-TEAM-01",
            "name": "Sprint delivery",
            "description": "Complete committed work",
            "targetValue": 12,
            "actualValue": 3,
            "unit": "points",
            "evaluationPeriod": "Q4 FY2026",
            "dueDate": "2099-12-31",
        },
    )

    assert created.status_code == 201, created.text
    kpi_id = created.json()["data"]["id"]
    assert created.json()["data"]["progressPercentage"] == 25
    assert created.json()["data"]["status"] == "In Progress"

    with task_env["session_factory"]() as db:
        persisted = db.get(PerformanceKpi, kpi_id)
        assert persisted.employee_id == "EMP-TEAM-01"
        assert persisted.created_by == "MGR-01"
        assert persisted.target_value == 12
        assert persisted.actual_value == 3

    employee_records = task_env["client"].get(
        "/api/v1/performance/kpis",
        headers=task_env["employee_headers"],
    )
    other_employee_records = task_env["client"].get(
        "/api/v1/performance/kpis",
        headers=task_env["second_employee_headers"],
    )
    outside_records = task_env["client"].get(
        "/api/v1/performance/kpis",
        headers=task_env["outside_headers"],
    )
    assert [item["id"] for item in employee_records.json()["data"]] == [kpi_id]
    assert other_employee_records.json()["data"] == []
    assert outside_records.json()["data"] == []

    employee_update = task_env["client"].patch(
        f"/api/v1/performance/kpis/{kpi_id}",
        headers=task_env["employee_headers"],
        json={"actualValue": 12},
    )
    assert employee_update.status_code == 200, employee_update.text
    assert employee_update.json()["data"]["progressPercentage"] == 100
    assert employee_update.json()["data"]["status"] == "Achieved"

    manager_view = task_env["client"].get(
        "/api/v1/performance/kpis?department=Engineering&statusFilter=Achieved&evaluationPeriod=Q4%20FY2026&search=Taylor",
        headers=task_env["manager_headers"],
    )
    assert manager_view.status_code == 200, manager_view.text
    assert [item["id"] for item in manager_view.json()["data"]] == [kpi_id]


def test_kpi_assignment_and_visibility_enforce_manager_and_tenant_scope(task_env):
    outside_team = task_env["client"].post(
        "/api/v1/performance/kpis",
        headers=task_env["manager_headers"],
        json={
            "employeeId": "EMP-OTHER-TEAM",
            "name": "Unauthorized KPI",
            "targetValue": 1,
            "evaluationPeriod": "Q4 FY2026",
            "dueDate": "2099-12-31",
        },
    )
    assert outside_team.status_code == 403

    with task_env["session_factory"]() as db:
        db.add_all(
            [
                TenantRecord(id="TEN-FOREIGN", name="Foreign Tenant", status="Active"),
                Organization(
                    id="ORG-FOREIGN",
                    name="Foreign Organization",
                    tagline="KPI isolation test",
                    tenant_id="TEN-FOREIGN",
                    status="ACTIVE",
                ),
                Employee(
                    id="EMP-FOREIGN",
                    name="Foreign Employee",
                    work_email="foreign@kpi.test",
                    department="Engineering",
                    designation="Engineer",
                    role="EMPLOYEE",
                    organization_id="ORG-FOREIGN",
                    is_active=1,
                    employment_status="ACTIVE",
                ),
            ]
        )
        db.add(
            PerformanceKpi(
                id="KPI-FOREIGN",
                employee_id="EMP-FOREIGN",
                name="Foreign tenant KPI",
                target_value=1,
                actual_value=0,
                unit="",
                evaluation_period="Q4 FY2026",
                due_date="2099-12-31",
                created_by="MGR-01",
            )
        )
        db.commit()

    manager_records = task_env["client"].get(
        "/api/v1/performance/kpis",
        headers=task_env["manager_headers"],
    )
    assert manager_records.status_code == 200, manager_records.text
    assert all(item["employeeId"] != "EMP-FOREIGN" for item in manager_records.json()["data"])
