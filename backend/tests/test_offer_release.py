"""Tests for offer letter release, employee info sync, DB delivery, and email."""

from __future__ import annotations

import base64
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.database import Base, get_db
from app.core.security import hash_pbkdf2_password, issue_access_token
from app.main import create_app
from app.models.core import (
    Employee,
    EmployeeDocument,
    NotificationItem,
    OnboardingCandidate,
    Organization,
    TenantRecord,
    UserAccount,
)


@pytest.fixture()
def offer_client():
    schema_map = {table.schema: None for table in Base.metadata.tables.values() if table.schema}
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        execution_options={"schema_translate_map": schema_map},
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)

    with TestingSession() as s:
        s.add(TenantRecord(id="TEN-OFFER", name="Offer Tenant", status="Active"))
        s.add(Organization(id="ORG-OFFER", name="TechnoMold", tagline="Test", tenant_id="TEN-OFFER", status="ACTIVE"))
        s.add_all(
            [
                Employee(
                    id="HR-901",
                    name="Pooja HR",
                    work_email="pooja.hr@test.local",
                    department="Human Resources",
                    designation="HR Manager",
                    role="HR",
                    organization_id="ORG-OFFER",
                    is_active=1,
                ),
                UserAccount(
                    id="usr-hr-901",
                    employee_id="HR-901",
                    email="pooja.hr@test.local",
                    password_hash=hash_pbkdf2_password("HrPass@123"),
                    role="HR",
                    is_locked=0,
                ),
                Employee(
                    id="EMP-902",
                    name="Lokesh Old Name",
                    work_email="lokesh.dev@test.local",
                    department="Support",
                    designation="Junior Engineer",
                    role="EMPLOYEE",
                    organization_id="ORG-OFFER",
                    joining_date="2026-01-01",
                    profile_json='{"band": "Band 3"}',
                    is_active=1,
                ),
                UserAccount(
                    id="usr-emp-902",
                    employee_id="EMP-902",
                    email="lokesh.dev@test.local",
                    password_hash=hash_pbkdf2_password("EmpPass@123"),
                    role="EMPLOYEE",
                    is_locked=0,
                ),
            ]
        )
        s.commit()

    app = create_app()

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client, TestingSession
    engine.dispose()


def _headers(emp_id: str, email: str, role: str) -> dict[str, str]:
    tok = issue_access_token(
        user_id=f"usr-{emp_id.lower()}",
        employee_id=emp_id,
        email=email,
        role=role,
    )
    return {"Authorization": f"Bearer {tok}"}


def test_release_offer_syncs_employee_stores_doc_and_sends_smtp_mail(
    offer_client, monkeypatch
):
    client, TestingSession = offer_client
    fake_pdf = b"%PDF-1.4\n%Mock Offer Letter\n%%EOF"
    fake_pdf_b64 = base64.b64encode(fake_pdf).decode("ascii")

    mock_smtp_instance = MagicMock()
    mock_smtp_cls = MagicMock()
    mock_smtp_cls.return_value.__enter__.return_value = mock_smtp_instance

    monkeypatch.setattr(settings, "smtp_host", "smtp.test.local")
    monkeypatch.setattr(settings, "smtp_port", 587)
    monkeypatch.setattr(settings, "smtp_user", "hr@technomold-careers.com")
    monkeypatch.setattr(settings, "smtp_password", "app-secret")
    monkeypatch.setattr(settings, "smtp_from", "hr@technomold-careers.com")
    monkeypatch.setattr(settings, "smtp_use_tls", True)
    monkeypatch.setattr("app.services.email_delivery.smtplib.SMTP", mock_smtp_cls)

    res = client.post(
        "/api/v1/recruitment/offers/release",
        headers=_headers("HR-901", "pooja.hr@test.local", "HR"),
        json={
            "id": "OFF-2026-009",
            "employeeId": "EMP-902",
            "candidateName": "Lokesh Kumar Duba",
            "email": "lokesh.dev@test.local",
            "position": "Full Stack Software Engineer",
            "department": "Engineering",
            "band": "Band 5",
            "level": "Level 5",
            "salary": "6.5 LPA",
            "joiningDate": "2026-12-20",
            "acceptBy": "2026-12-19",
            "workLocation": "Hyderabad",
            "reportingManager": "Kiran Rao",
            "signatoryName": "Sairaj sir",
            "signatoryTitle": "HR Manager",
            "syncEmployeeInfo": True,
            "sendEmail": True,
            "pdfBase64": fake_pdf_b64,
            "pdfFileName": "Offer_Letter_Lokesh_Kumar_Duba.pdf",
        },
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["success"] is True
    assert body["employeeId"] == "EMP-902"
    assert body["employeeUpdated"] is True
    assert body["emailStatus"] == "sent"
    assert body["emailSent"] is True
    assert body["documentId"].startswith("DOC_")
    assert body["notificationId"].startswith("notif_")

    assert mock_smtp_instance.login.called
    assert mock_smtp_instance.send_message.called
    sent_msg = mock_smtp_instance.send_message.call_args.args[0]
    assert sent_msg["To"] == "lokesh.dev@test.local"
    assert "Full Stack Software Engineer" in sent_msg["Subject"]
    attachments = list(sent_msg.iter_attachments())
    assert len(attachments) == 1
    assert attachments[0].get_filename() == "Offer_Letter_Lokesh_Kumar_Duba.pdf"
    assert attachments[0].get_payload(decode=True) == fake_pdf

    with TestingSession() as s:
        emp = s.get(Employee, "EMP-902")
        assert emp.name == "Lokesh Kumar Duba"
        assert emp.department == "Engineering"
        assert emp.designation == "Full Stack Software Engineer"
        assert emp.joining_date == "2026-12-20"
        assert "OFF-2026-009" in emp.profile_json

        doc = s.get(EmployeeDocument, body["documentId"])
        assert doc is not None
        assert doc.employee_id == "EMP-902"
        assert doc.category == "Employment"
        assert doc.uploaded_by == "HR"
        assert f"base64,{fake_pdf_b64}" in doc.meta_json

        notif = s.get(NotificationItem, body["notificationId"])
        assert notif is not None
        assert notif.employee_id == "EMP-902"
        assert "OFF-2026-009" in notif.title

        onb = s.scalars(
            select(OnboardingCandidate).where(OnboardingCandidate.email == "lokesh.dev@test.local")
        ).first()
        assert onb is not None
        assert onb.role_title == "Full Stack Software Engineer"


def test_release_offer_without_smtp_returns_mailto_and_blocks_non_hr(offer_client, monkeypatch):
    client, _TestingSession = offer_client
    monkeypatch.setattr(settings, "smtp_host", "")
    monkeypatch.setattr(settings, "smtp_user", "")
    monkeypatch.setattr(settings, "smtp_password", "")

    emp_res = client.post(
        "/api/v1/recruitment/offers/release",
        headers=_headers("EMP-902", "lokesh.dev@test.local", "EMPLOYEE"),
        json={
            "candidateName": "Lokesh",
            "email": "lokesh.dev@test.local",
            "position": "Engineer",
            "department": "Engineering",
        },
    )
    assert emp_res.status_code == 403

    hr_res = client.post(
        "/api/v1/recruitment/offers/release",
        headers=_headers("HR-901", "pooja.hr@test.local", "HR"),
        json={
            "id": "OFF-2026-010",
            "candidateName": "External Candidate",
            "email": "candidate@example.com",
            "position": "Backend Developer",
            "department": "Engineering",
            "salary": "8 LPA",
            "syncEmployeeInfo": True,
            "sendEmail": True,
        },
    )
    assert hr_res.status_code == 200, hr_res.text
    data = hr_res.json()
    assert data["emailStatus"] == "smtp_not_configured"
    assert data["emailSent"] is False
    assert data["mailtoUrl"].startswith("mailto:candidate%40example.com")
    assert data["employeeId"] is None


def test_hr_create_employee_emails_login_credentials_and_creates_notification(
    offer_client, monkeypatch
):
    client, TestingSession = offer_client

    mock_smtp_instance = MagicMock()
    mock_smtp_cls = MagicMock()
    mock_smtp_cls.return_value.__enter__.return_value = mock_smtp_instance

    monkeypatch.setattr(settings, "smtp_host", "smtp.test.local")
    monkeypatch.setattr(settings, "smtp_port", 587)
    monkeypatch.setattr(settings, "smtp_user", "hr@technomold-careers.com")
    monkeypatch.setattr(settings, "smtp_password", "app-secret")
    monkeypatch.setattr(settings, "smtp_from", "hr@technomold-careers.com")
    monkeypatch.setattr(settings, "smtp_use_tls", True)
    monkeypatch.setattr("app.services.email_delivery.smtplib.SMTP", mock_smtp_cls)

    res = client.post(
        "/api/v1/employees",
        headers=_headers("HR-901", "pooja.hr@test.local", "HR"),
        json={
            "id": "EMP-1190",
            "name": "Ravi Teja",
            "workEmail": "ravi.teja@test.local",
            "department": "Engineering",
            "designation": "Full Stack Software Engineer",
            "role": "EMPLOYEE",
            "joiningDate": "2026-12-15",
            "password": "Employee@2026",
            "sendCredentialsEmail": True,
            "loginUrl": "http://localhost:5174/login",
        },
    )
    assert res.status_code == 201, res.text
    payload = res.json()
    assert payload["success"] is True
    assert payload["id"] == "EMP-1190"
    assert payload["emailStatus"] == "sent"
    assert payload["emailSent"] is True

    assert mock_smtp_instance.login.called
    assert mock_smtp_instance.send_message.called
    sent_msg = mock_smtp_instance.send_message.call_args.args[0]
    assert sent_msg["To"] == "ravi.teja@test.local"
    assert "EMP-1190" in sent_msg["Subject"]
    body_text = sent_msg.get_body(preferencelist=("plain",)).get_content()
    assert "ravi.teja@test.local" in body_text
    assert "Employee@2026" in body_text
    assert "http://localhost:5174/login" in body_text

    with TestingSession() as s:
        notif = s.scalars(
            select(NotificationItem).where(NotificationItem.employee_id == "EMP-1190")
        ).first()
        assert notif is not None
        assert "EMP-1190" in notif.title

    resend_res = client.post(
        "/api/v1/employees/EMP-1190/send-credentials",
        headers=_headers("HR-901", "pooja.hr@test.local", "HR"),
        json={
            "password": "Employee@2003",
            "loginUrl": "http://localhost:5174/login",
        },
    )
    assert resend_res.status_code == 200, resend_res.text
    resend_body = resend_res.json()
    assert resend_body["emailSent"] is True
    last_msg = mock_smtp_instance.send_message.call_args.args[0]
    assert "Employee@2003" in last_msg.get_body(preferencelist=("plain",)).get_content()


def test_release_uploaded_custom_offer_docx_fallback(offer_client, monkeypatch):
    client, TestingSession = offer_client

    mock_smtp_instance = MagicMock()
    mock_smtp_cls = MagicMock()
    mock_smtp_cls.return_value.__enter__.return_value = mock_smtp_instance

    monkeypatch.setattr(settings, "smtp_host", "smtp.test.local")
    monkeypatch.setattr(settings, "smtp_port", 587)
    monkeypatch.setattr(settings, "smtp_user", "hr@technomold-careers.com")
    monkeypatch.setattr(settings, "smtp_password", "app-secret")
    monkeypatch.setattr(settings, "smtp_from", "hr@technomold-careers.com")
    monkeypatch.setattr(settings, "smtp_use_tls", True)
    monkeypatch.setattr("app.services.email_delivery.smtplib.SMTP", mock_smtp_cls)

    custom_docx = b"PK\x03\x04custom-offer-letter-docx-content"
    custom_b64 = base64.b64encode(custom_docx).decode("ascii")
    docx_mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

    res = client.post(
        "/api/v1/recruitment/offers/release",
        headers=_headers("HR-901", "pooja.hr@test.local", "HR"),
        json={
            "id": "OFF-2026-011",
            "employeeId": "EMP-902",
            "candidateName": "Lokesh Kumar Duba",
            "email": "lokesh.dev@test.local",
            "position": "Senior Engineer",
            "department": "Engineering",
            "syncEmployeeInfo": False,
            "sendEmail": True,
            "pdfBase64": custom_b64,
            "pdfFileName": "Custom_Offer_Lokesh.docx",
            "pdfMimeType": docx_mime,
        },
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["emailSent"] is True

    sent_msg = mock_smtp_instance.send_message.call_args.args[0]
    attachments = list(sent_msg.iter_attachments())
    assert len(attachments) == 1
    assert attachments[0].get_filename() == "Custom_Offer_Lokesh.docx"
    assert attachments[0].get_content_type() == docx_mime
    assert attachments[0].get_payload(decode=True) == custom_docx

    with TestingSession() as s:
        doc = s.get(EmployeeDocument, body["documentId"])
        assert doc is not None
        assert doc.name == "Custom_Offer_Lokesh.docx"
        assert f"data:{docx_mime};base64,{custom_b64}" in doc.meta_json
