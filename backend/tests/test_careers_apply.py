"""Tests for public Careers resume/cover-letter upload, HR document download, and acknowledgement emails."""

from __future__ import annotations

import base64
import smtplib

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.database import Base, get_db
from app.core.security import hash_pbkdf2_password, issue_access_token
from app.main import create_app
from app.models.core import Employee, JobPosting, Organization, TenantRecord, UserAccount


@pytest.fixture()
def careers_client():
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
        s.add(TenantRecord(id="TEN-CAREER", name="Career Tenant", status="Active"))
        s.add(Organization(id="ORG-CAREER", name="TechnoMold", tagline="Test", tenant_id="TEN-CAREER", status="ACTIVE"))
        s.add_all(
            [
                Employee(
                    id="HR-701",
                    name="Pooja HR",
                    work_email="pooja.hr@test.local",
                    department="Human Resources",
                    designation="HR Manager",
                    role="HR",
                    organization_id="ORG-CAREER",
                    is_active=1,
                ),
                Employee(
                    id="EMP-702",
                    name="Regular Employee",
                    work_email="emp@test.local",
                    department="Engineering",
                    designation="Developer",
                    role="EMPLOYEE",
                    organization_id="ORG-CAREER",
                    is_active=1,
                ),
            ]
        )
        s.add_all(
            [
                UserAccount(
                    id="USR-HR-701",
                    employee_id="HR-701",
                    email="pooja.hr@test.local",
                    password_hash=hash_pbkdf2_password("HrPass@123"),
                    role="HR",
                    is_locked=0,
                ),
                UserAccount(
                    id="USR-EMP-702",
                    employee_id="EMP-702",
                    email="emp@test.local",
                    password_hash=hash_pbkdf2_password("EmpPass@123"),
                    role="EMPLOYEE",
                    is_locked=0,
                ),
            ]
        )
        s.add(
            JobPosting(
                id="JOB_CAR001",
                title="Full Stack Software Engineer",
                department="Engineering",
                location="Hyderabad",
                employment_type="Full-Time",
                openings=2,
                experience="1-3 Years",
                work_mode="On-site",
                description="Build React + FastAPI HRMS modules.",
                requirements="React, Python, FastAPI, PostgreSQL",
                status="OPEN",
                created_by="HR-701",
            )
        )
        s.commit()

    app = create_app()

    def override_get_db():
        with TestingSession() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db

    hr_token = issue_access_token(
        user_id="USR-HR-701",
        employee_id="HR-701",
        email="pooja.hr@test.local",
        role="HR",
    )
    emp_token = issue_access_token(
        user_id="USR-EMP-702",
        employee_id="EMP-702",
        email="emp@test.local",
        role="EMPLOYEE",
    )

    with TestClient(app) as client:
        yield client, {"hr_token": hr_token, "emp_token": emp_token}


def test_public_apply_with_resume_cover_letter_sends_acknowledgement_and_allows_hr_download(
    careers_client, monkeypatch
):
    client, ctx = careers_client

    monkeypatch.setattr(settings, "smtp_host", "smtp.gmail.com")
    monkeypatch.setattr(settings, "smtp_port", 587)
    monkeypatch.setattr(settings, "smtp_user", "hr-bot@gmail.com")
    monkeypatch.setattr(settings, "smtp_password", "abcdefghijklmnop")
    monkeypatch.setattr(settings, "smtp_from", "hr-bot@gmail.com")
    monkeypatch.setattr(settings, "smtp_use_tls", True)

    sent_messages = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=15):
            self.esmtp_features = {"auth": "PLAIN LOGIN"}
            self.user = None
            self.password = None

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def ehlo(self):
            return (250, b"ok")

        def starttls(self, context=None):
            return (220, b"ready")

        def auth_plain(self):
            return ""

        def auth(self, mechanism, authobject, initial_response_ok=True):
            return (235, b"ok")

        def send_message(self, msg):
            sent_messages.append(msg)

    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)

    resume_raw = b"%PDF-1.4\n1 0 obj\n<< /Title (Candidate Resume) >>\nendobj\n%%EOF"
    cover_raw = b"Dear HR Team, I am excited to apply for the Full Stack Software Engineer role."

    res = client.post(
        "/api/v1/public/careers/apply",
        json={
            "jobId": "JOB_CAR001",
            "fullName": "Lokesh Kumar",
            "email": "lokesh.candidate@example.com",
            "phone": "+91 9876543210",
            "experience": "2.5 Years",
            "expectedCtc": "8 LPA",
            "address": "Hitech City, Hyderabad, Telangana 500081",
            "references": "Kiran Kumar (EMP-1002, Tech Lead)",
            "resumeFileName": "Lokesh_Resume.pdf",
            "resumeMimeType": "application/pdf",
            "resumeBase64": base64.b64encode(resume_raw).decode("ascii"),
            "coverLetterFileName": "Lokesh_Cover_Letter.docx",
            "coverLetterMimeType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "coverLetterBase64": base64.b64encode(cover_raw).decode("ascii"),
            "coverLetterText": "3 years of React and Python FastAPI experience.",
            "notes": "Immediate joiner.",
        },
    )
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["success"] is True
    assert body["hasResume"] is True
    assert body["resumeFileName"] == "Lokesh_Resume.pdf"
    assert body["hasCoverLetter"] is True
    assert body["coverLetterFileName"] == "Lokesh_Cover_Letter.docx"
    assert body["emailSent"] is True
    assert body["emailStatus"] == "sent"

    # Verify acknowledgement email was dispatched to candidate
    assert len(sent_messages) == 1
    mail = sent_messages[0]
    assert mail["To"] == "lokesh.candidate@example.com"
    assert "Full Stack Software Engineer" in mail["Subject"]
    assert body["id"] in mail["Subject"]
    assert "Lokesh_Resume.pdf" in mail.get_body(preferencelist=("plain",)).get_content()

    # HR sees metadata in applicant listing and can download both files
    hr_headers = {"Authorization": f"Bearer {ctx['hr_token']}"}
    list_res = client.get("/api/v1/recruitment/applicants", headers=hr_headers)
    assert list_res.status_code == 200
    applicants = list_res.json()["data"]
    assert len(applicants) == 1
    assert applicants[0]["resumeFileName"] == "Lokesh_Resume.pdf"
    assert applicants[0]["coverLetterFileName"] == "Lokesh_Cover_Letter.docx"
    assert applicants[0]["experience"] == "2.5 Years"
    assert applicants[0]["address"] == "Hitech City, Hyderabad, Telangana 500081"
    assert applicants[0]["references"] == "Kiran Kumar (EMP-1002, Tech Lead)"
    assert applicants[0]["hasResume"] is True
    assert applicants[0]["hasCoverLetter"] is True

    dl_resume = client.get(
        f"/api/v1/recruitment/applicants/{body['id']}/document/resume",
        headers=hr_headers,
    )
    assert dl_resume.status_code == 200
    assert dl_resume.content == resume_raw
    assert "Lokesh_Resume.pdf" in dl_resume.headers["content-disposition"]

    dl_cover = client.get(
        f"/api/v1/recruitment/applicants/{body['id']}/document/cover_letter",
        headers=hr_headers,
    )
    assert dl_cover.status_code == 200
    assert dl_cover.content == cover_raw
    assert "Lokesh_Cover_Letter.docx" in dl_cover.headers["content-disposition"]

    # Non-HR employee cannot download candidate documents
    emp_headers = {"Authorization": f"Bearer {ctx['emp_token']}"}
    forbidden_res = client.get(
        f"/api/v1/recruitment/applicants/{body['id']}/document/resume",
        headers=emp_headers,
    )
    assert forbidden_res.status_code == 403

    # HR can fix applicant email and resend acknowledgement mail
    resend_res = client.post(
        f"/api/v1/recruitment/applicants/{body['id']}/resend-acknowledgement",
        headers=hr_headers,
        json={"email": "lokesh.fixed@example.com"},
    )
    assert resend_res.status_code == 200
    resend_body = resend_res.json()
    assert resend_body["emailSent"] is True
    assert resend_body["email"] == "lokesh.fixed@example.com"
    assert sent_messages[-1]["To"] == "lokesh.fixed@example.com"


def test_public_apply_rejects_disallowed_file_extension(careers_client):
    client, _ = careers_client
    res = client.post(
        "/api/v1/public/careers/apply",
        json={
            "jobId": "JOB_CAR001",
            "fullName": "Test Applicant",
            "email": "badfile@example.com",
            "resumeFileName": "payload.exe",
            "resumeMimeType": "application/octet-stream",
            "resumeBase64": base64.b64encode(b"MZ").decode("ascii"),
        },
    )
    assert res.status_code == 400
    assert "PDF, DOC, DOCX" in res.json()["message"]


def test_public_apply_rejects_typo_email_domain(careers_client):
    client, _ = careers_client
    res = client.post(
        "/api/v1/public/careers/apply",
        json={
            "jobId": "JOB_CAR001",
            "fullName": "Akhil L",
            "email": "akhil2002@gmaill.com",
            "resumeUrl": "https://example.com/resume.pdf",
        },
    )
    assert res.status_code == 400
    assert "gmail.com" in res.json()["message"]


def test_hr_reject_in_screening_and_interview_sends_rejection_email(careers_client, monkeypatch):
    client, ctx = careers_client

    monkeypatch.setattr(settings, "smtp_host", "smtp.gmail.com")
    monkeypatch.setattr(settings, "smtp_port", 587)
    monkeypatch.setattr(settings, "smtp_user", "hr-bot@gmail.com")
    monkeypatch.setattr(settings, "smtp_password", "abcdefghijklmnop")
    monkeypatch.setattr(settings, "smtp_from", "hr-bot@gmail.com")
    monkeypatch.setattr(settings, "smtp_use_tls", True)

    sent_messages = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=15):
            self.esmtp_features = {"auth": "PLAIN LOGIN"}
            self.user = None
            self.password = None

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def ehlo(self):
            return (250, b"ok")

        def starttls(self, context=None):
            return (220, b"ready")

        def auth_plain(self):
            return ""

        def auth(self, mechanism, authobject, initial_response_ok=True):
            return (235, b"ok")

        def send_message(self, msg):
            sent_messages.append(msg)

    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)

    hr_headers = {"Authorization": f"Bearer {ctx['hr_token']}"}
    c1 = client.post(
        "/api/v1/public/careers/apply",
        json={
            "jobId": "JOB_CAR001",
            "fullName": "Screening Candidate",
            "email": "screen.cand@example.com",
            "resumeUrl": "https://example.com/r1.pdf",
        },
    ).json()
    c2 = client.post(
        "/api/v1/public/careers/apply",
        json={
            "jobId": "JOB_CAR001",
            "fullName": "Interview Candidate",
            "email": "interview.cand@example.com",
            "resumeUrl": "https://example.com/r2.pdf",
        },
    ).json()

    # Move c1 -> Screening -> Rejected
    assert client.patch(
        f"/api/v1/recruitment/applicants/{c1['id']}",
        headers=hr_headers,
        json={"stage": "Screening"},
    ).status_code == 200
    before_count = len(sent_messages)

    rej1 = client.patch(
        f"/api/v1/recruitment/applicants/{c1['id']}",
        headers=hr_headers,
        json={"stage": "Rejected", "rejectionReason": "Insufficient backend experience."},
    )
    assert rej1.status_code == 200
    assert rej1.json()["stage"] == "Rejected"
    assert rej1.json()["emailSent"] is True
    assert len(sent_messages) == before_count + 1
    body1 = sent_messages[-1].get_body(preferencelist=("plain",)).get_content()
    assert sent_messages[-1]["To"] == "screen.cand@example.com"
    assert "Screening" in body1
    assert "not been selected" in body1
    assert "Insufficient backend experience." in body1

    # Updating rating/notes on an already-Rejected candidate must not resend duplicate rejection mail
    client.patch(
        f"/api/v1/recruitment/applicants/{c1['id']}",
        headers=hr_headers,
        json={"stage": "Rejected", "notes": "Internal note"},
    )
    assert len(sent_messages) == before_count + 1

    # Move c2 -> Interview -> Rejected
    assert client.patch(
        f"/api/v1/recruitment/applicants/{c2['id']}",
        headers=hr_headers,
        json={"stage": "Interview"},
    ).status_code == 200
    rej2 = client.patch(
        f"/api/v1/recruitment/applicants/{c2['id']}",
        headers=hr_headers,
        json={"stage": "Rejected"},
    )
    assert rej2.status_code == 200
    assert rej2.json()["emailSent"] is True
    body2 = sent_messages[-1].get_body(preferencelist=("plain",)).get_content()
    assert sent_messages[-1]["To"] == "interview.cand@example.com"
    assert "Interview" in body2
    assert "not been selected" in body2


def test_hr_shortlist_interview_and_technical_assessment_invite_email(careers_client, monkeypatch):
    client, ctx = careers_client

    monkeypatch.setattr(settings, "smtp_host", "smtp.gmail.com")
    monkeypatch.setattr(settings, "smtp_port", 587)
    monkeypatch.setattr(settings, "smtp_user", "hr-bot@gmail.com")
    monkeypatch.setattr(settings, "smtp_password", "abcdefghijklmnop")
    monkeypatch.setattr(settings, "smtp_from", "hr-bot@gmail.com")
    monkeypatch.setattr(settings, "smtp_use_tls", True)

    sent_messages = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=15):
            self.esmtp_features = {"auth": "PLAIN LOGIN"}
            self.user = None
            self.password = None

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def ehlo(self):
            return (250, b"ok")

        def starttls(self, context=None):
            return (220, b"ready")

        def auth_plain(self):
            return ""

        def auth(self, mechanism, authobject, initial_response_ok=True):
            return (235, b"ok")

        def send_message(self, msg):
            sent_messages.append(msg)

    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)

    hr_headers = {"Authorization": f"Bearer {ctx['hr_token']}"}
    cand = client.post(
        "/api/v1/public/careers/apply",
        json={
            "jobId": "JOB_CAR001",
            "fullName": "Shortlisted Dev",
            "email": "shortlisted.dev@example.com",
            "resumeUrl": "https://example.com/dev.pdf",
        },
    ).json()

    invite_res = client.post(
        f"/api/v1/recruitment/applicants/{cand['id']}/send-interview-invite",
        headers=hr_headers,
        json={
            "inviteType": "TECHNICAL_ASSESSMENT",
            "roundName": "Round 1 — Technical Assessment",
            "scheduledDate": "2026-12-20",
            "scheduledTime": "11:00 AM IST",
            "mode": "Online Coding / Technical Test",
            "meetingLink": "https://assess.technomold.in/test/abc",
            "interviewer": "Engineering Panel",
            "instructions": "60-minute Python + React coding test.",
            "moveToInterview": True,
        },
    )
    assert invite_res.status_code == 200, invite_res.text
    body = invite_res.json()
    assert body["stage"] == "Interview"
    assert body["emailSent"] is True
    assert "Round 1 — Technical Assessment" in body["data"]["notes"]

    mail = sent_messages[-1]
    assert mail["To"] == "shortlisted.dev@example.com"
    assert "Technical Assessment" in mail["Subject"]
    plain = mail.get_body(preferencelist=("plain",)).get_content()
    assert "https://assess.technomold.in/test/abc" in plain
    assert "2026-12-20" in plain
    assert "11:00 AM IST" in plain

    # Even direct send_smtp_email blocks known typo domains like @gmaill.com
    from app.services.email_delivery import send_smtp_email

    blocked = send_smtp_email(
        to_email="old.typo@gmaill.com",
        subject="Test",
        plain_body="Hi",
        html_body="<p>Hi</p>",
    )
    assert blocked["emailSent"] is False
    assert "gmail.com" in blocked["emailError"]


def test_hr_10_step_shortlist_feedback_and_selection_flow(careers_client, monkeypatch):
    client, ctx = careers_client

    monkeypatch.setattr(settings, "smtp_host", "smtp.gmail.com")
    monkeypatch.setattr(settings, "smtp_port", 587)
    monkeypatch.setattr(settings, "smtp_user", "hr-bot@gmail.com")
    monkeypatch.setattr(settings, "smtp_password", "abcdefghijklmnop")
    monkeypatch.setattr(settings, "smtp_from", "hr-bot@gmail.com")
    monkeypatch.setattr(settings, "smtp_use_tls", True)

    sent_messages = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=15):
            self.esmtp_features = {"auth": "PLAIN LOGIN"}

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def ehlo(self):
            return (250, b"ok")

        def starttls(self, context=None):
            return (220, b"ready")

        def auth_plain(self):
            return ""

        def login(self, user, password):
            return (235, b"ok")

        def auth(self, mechanism, authobject, initial_response_ok=True):
            return (235, b"ok")

        def send_message(self, msg):
            sent_messages.append(msg)

    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)

    hr_headers = {"Authorization": f"Bearer {ctx['hr_token']}"}
    cand = client.post(
        "/api/v1/public/careers/apply",
        json={
            "jobId": "JOB_CAR001",
            "fullName": "Pipeline Star",
            "email": "pipeline.star@example.com",
            "resumeUrl": "https://example.com/star.pdf",
        },
    ).json()

    # Step 3 & 4: Screening -> Shortlisted
    assert client.patch(
        f"/api/v1/recruitment/applicants/{cand['id']}",
        headers=hr_headers,
        json={"stage": "Screening"},
    ).status_code == 200
    shortlist_res = client.patch(
        f"/api/v1/recruitment/applicants/{cand['id']}",
        headers=hr_headers,
        json={"stage": "Shortlisted"},
    )
    assert shortlist_res.status_code == 200
    assert shortlist_res.json()["stage"] == "Shortlisted"

    # Step 5 & 6: Schedule interview round & verify structured persistence
    invite_res = client.post(
        f"/api/v1/recruitment/applicants/{cand['id']}/send-interview-invite",
        headers=hr_headers,
        json={
            "inviteType": "INTERVIEW",
            "roundName": "Technical Round 1",
            "scheduledDate": "2026-12-22",
            "scheduledTime": "03:00 PM IST",
            "mode": "Online / Video Call",
            "interviewer": "Lead Architect",
            "moveToInterview": True,
        },
    )
    assert invite_res.status_code == 200
    assert len(invite_res.json()["data"]["interviews"]) == 1
    assert invite_res.json()["data"]["interviews"][0]["status"] == "Scheduled"

    # Step 7 & 8: Submit feedback and select candidate
    fb_res = client.post(
        f"/api/v1/recruitment/applicants/{cand['id']}/feedback",
        headers=hr_headers,
        json={
            "roundName": "Technical Round 1",
            "interviewer": "Lead Architect",
            "score": 5,
            "recommendation": "Strong Hire",
            "comments": "Excellent architecture and Python skills.",
            "nextStage": "Selected",
        },
    )
    assert fb_res.status_code == 200, fb_res.text
    fb_body = fb_res.json()
    assert fb_body["stage"] == "Selected"
    assert fb_body["rating"] == "5.0/5"
    assert fb_body["data"]["interviews"][0]["status"] == "Completed"
    assert len(fb_body["data"]["feedbacks"]) == 1
    assert fb_body["data"]["feedbacks"][0]["recommendation"] == "Strong Hire"

    # Rejecting via feedback sends rejection email cleanly
    cand2 = client.post(
        "/api/v1/public/careers/apply",
        json={
            "jobId": "JOB_CAR001",
            "fullName": "Second Applicant",
            "email": "second.applicant@example.com",
        },
    ).json()
    before_rej = len(sent_messages)
    fb_rej = client.post(
        f"/api/v1/recruitment/applicants/{cand2['id']}/feedback",
        headers=hr_headers,
        json={
            "roundName": "HR Round",
            "score": 2,
            "recommendation": "Reject",
            "comments": "Role expectations did not align.",
            "nextStage": "Rejected",
        },
    )
    assert fb_rej.status_code == 200
    assert fb_rej.json()["stage"] == "Rejected"
    assert fb_rej.json()["emailSent"] is True
    assert len(sent_messages) == before_rej + 1


def test_hr_post_and_edit_job_with_eligibility_criteria_visible_on_careers(careers_client):
    client, ctx = careers_client
    hr_headers = {"Authorization": f"Bearer {ctx['hr_token']}"}

    create_res = client.post(
        "/api/v1/recruitment/jobs",
        headers=hr_headers,
        json={
            "title": "Backend FastAPI Engineer",
            "department": "Engineering",
            "location": "Hyderabad",
            "employmentType": "Full-Time",
            "openings": 3,
            "experience": "2-4 Years",
            "workMode": "Hybrid",
            "salaryRange": "10-14 LPA",
            "description": "Design REST APIs and PostgreSQL schemas for enterprise HRMS.",
            "eligibilityCriteria": "B.Tech / B.E / MCA in CS or IT; minimum 2 years Python experience.",
            "requirements": "Python, FastAPI, PostgreSQL, SQLAlchemy",
            "applicationDeadline": "2026-12-31",
        },
    )
    assert create_res.status_code == 201, create_res.text
    job_id = create_res.json()["id"]
    assert (
        create_res.json()["data"]["eligibilityCriteria"]
        == "B.Tech / B.E / MCA in CS or IT; minimum 2 years Python experience."
    )

    patch_res = client.patch(
        f"/api/v1/recruitment/jobs/{job_id}",
        headers=hr_headers,
        json={
            "eligibilityCriteria": "B.Tech / MCA (65%+); 2-4 years production Python & FastAPI experience.",
            "openings": 4,
        },
    )
    assert patch_res.status_code == 200, patch_res.text
    assert patch_res.json()["data"]["openings"] == 4
    assert "65%+" in patch_res.json()["data"]["eligibilityCriteria"]

    public_res = client.get("/api/v1/public/careers/jobs")
    assert public_res.status_code == 200
    matching = [j for j in public_res.json()["data"] if j["id"] == job_id]
    assert len(matching) == 1
    assert matching[0]["description"] == "Design REST APIs and PostgreSQL schemas for enterprise HRMS."
    assert matching[0]["eligibilityCriteria"] == "B.Tech / MCA (65%+); 2-4 years production Python & FastAPI experience."
    assert matching[0]["requirements"] == "Python, FastAPI, PostgreSQL, SQLAlchemy"
