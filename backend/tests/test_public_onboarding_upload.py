"""Tests for public candidate onboarding document upload portal & offer link generation."""

from __future__ import annotations

import base64
import json

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import get_db
from app.models.core import DashboardState, JobApplicant, JobPosting, OnboardingCandidate
from app.routers.v1.documents_onboarding import router as docs_onboarding_router
from app.services.offer_delivery import build_offer_email_content


def test_build_offer_email_uses_portal_base_url_for_onboarding_upload():
    subject, plain_body, html_body = build_offer_email_content(
        {
            "id": "OFF-2026-010",
            "candidateId": "APP_9911",
            "candidateName": "Vinay Rayapudi",
            "position": "Software Engineer",
            "department": "Engineering",
            "portalBaseUrl": "http://localhost:5174",
        }
    )
    assert "OFF-2026-010" in subject
    assert "http://localhost:5174/onboarding/upload?id=APP_9911" in plain_body
    assert "http://localhost:5174/onboarding/upload?id=APP_9911" in html_body


def test_public_onboarding_lookup_and_document_upload(tmp_path):
    from sqlalchemy import create_engine as sa_create_engine
    from sqlalchemy.orm import Session, sessionmaker

    db_file = tmp_path / "onb_test.sqlite"
    eng = sa_create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        execution_options={"schema_translate_map": {"talent": None, "operations": None, "core": None}},
    )
    tables = [
        DashboardState.__table__,
        JobPosting.__table__,
        JobApplicant.__table__,
        OnboardingCandidate.__table__,
    ]
    with eng.begin() as conn:
        DashboardState.__table__.metadata.create_all(bind=conn, tables=tables)
    TestingSession = sessionmaker(bind=eng, autoflush=False, autocommit=False)

    seed_db: Session = TestingSession()
    try:
        seed_db.add(
            JobPosting(
                id="JOB_1",
                title="Associate Software Engineer",
                department="Engineering",
            )
        )
        seed_db.add(
            JobApplicant(
                id="APP_VINAY1",
                job_id="JOB_1",
                full_name="Vinay Rayapudi",
                email="rayapudivinay78@gmail.com",
                phone="+91 9876543210",
                role_title="Associate Software Engineer",
                stage="Offer Sent",
            )
        )
        seed_db.add(
            OnboardingCandidate(
                id="ONB_VINAY1",
                name="Vinay Rayapudi",
                email="rayapudivinay78@gmail.com",
                role_title="Associate Software Engineer",
                department="Engineering",
                status="Offer Released",
                joining_date="2026-12-24",
                documents_json=json.dumps({}),
                offer_json=json.dumps({"id": "OFF-2026-009", "candidateId": "APP_VINAY1", "salary": "6,00,000"}),
            )
        )
        seed_db.add(
            DashboardState(
                store_key="nexora_offer_letters",
                value_text=json.dumps([{"id": "OFF-2026-009", "candidateId": "APP_VINAY1", "email": "rayapudivinay78@gmail.com", "status": "Sent"}]),
                dashboard="hr",
            )
        )
        seed_db.commit()
    finally:
        seed_db.close()

    from fastapi.responses import JSONResponse
    from app.core.security import AppError

    app = FastAPI()

    @app.exception_handler(AppError)
    async def _handle_app_error(_request, exc: AppError):
        return JSONResponse(status_code=exc.status_code, content={"message": exc.message, "code": exc.code})

    app.include_router(docs_onboarding_router, prefix="/api/v1")

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)

    # 1. Public lookup without token is rejected; with valid token works for APP_VINAY1
    unauth_res = client.get("/api/v1/onboarding/public/APP_VINAY1")
    assert unauth_res.status_code == 401

    from app.core.security import issue_onboarding_token
    onb_token = issue_onboarding_token("APP_VINAY1", "rayapudivinay78@gmail.com")
    get_res = client.get(f"/api/v1/onboarding/public/APP_VINAY1?token={onb_token}")
    assert get_res.status_code == 200
    profile = get_res.json()["data"]
    assert profile["name"] == "Vinay Rayapudi"
    assert profile["email"] == "rayapudivinay78@gmail.com"

    # 2. Invalid file extension rejected
    bad_res = client.post(
        f"/api/v1/onboarding/public/APP_VINAY1/documents?token={onb_token}",
        json={
            "name": "Vinay Rayapudi",
            "email": "rayapudivinay78@gmail.com",
            "acceptOffer": True,
            "documents": [
                {
                    "key": "govt_id",
                    "fileName": "malware.exe",
                    "mimeType": "application/octet-stream",
                    "fileDataBase64": base64.b64encode(b"MZ").decode("ascii"),
                }
            ],
        },
    )
    assert bad_res.status_code == 400

    # 3. Valid PDF + PNG upload persists to OnboardingCandidate, JobApplicant & DashboardState
    sample_pdf_b64 = base64.b64encode(b"%PDF-1.4 sample aadhaar").decode("ascii")
    sample_pan_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\nsample pan").decode("ascii")
    post_res = client.post(
        f"/api/v1/onboarding/public/APP_VINAY1/documents?token={onb_token}",
        json={
            "name": "Vinay Rayapudi",
            "email": "rayapudivinay78@gmail.com",
            "acceptOffer": True,
            "documents": [
                {
                    "key": "govt_id",
                    "label": "Aadhaar / Government ID",
                    "fileName": "vinay_aadhaar.pdf",
                    "mimeType": "application/pdf",
                    "fileDataBase64": sample_pdf_b64,
                },
                {
                    "key": "pan_card",
                    "label": "PAN Card",
                    "fileName": "vinay_pan.png",
                    "mimeType": "image/png",
                    "fileDataBase64": sample_pan_b64,
                },
            ],
        },
    )
    assert post_res.status_code == 200
    body = post_res.json()
    assert body["success"] is True
    assert body["isOfferAccepted"] is True
    assert body["uploadedCount"] == 2

    check_db: Session = TestingSession()
    try:
        onb = check_db.get(OnboardingCandidate, "ONB_VINAY1")
        assert onb.status == "offer_accepted"
        docs_json = json.loads(onb.documents_json)
        assert docs_json["govt_id"]["fileName"] == "vinay_aadhaar.pdf"
        assert docs_json["govt_id"]["fileDataBase64"] == sample_pdf_b64
        assert docs_json["pan_card"]["isRealUpload"] is True

        app_row = check_db.get(JobApplicant, "APP_VINAY1")
        assert app_row.stage == "Offer Accepted"

        reg_state = check_db.get(DashboardState, "hrms_registered_users")
        reg_list = json.loads(reg_state.value_text)
        assert len(reg_list) == 1
        assert reg_list[0]["isOfferAccepted"] is True
        assert reg_list[0]["documents"][0]["fileName"] == "vinay_aadhaar.pdf"
    finally:
        check_db.close()


def test_employee_document_binary_upload_and_file_stream(tmp_path):
    from sqlalchemy import create_engine as sa_create_engine
    from sqlalchemy.orm import Session, sessionmaker
    from app.core.security import CurrentUser, authenticate
    from app.models.core import Employee, EmployeeDocument, Organization, TenantRecord

    db_file = tmp_path / "emp_docs_test.sqlite"
    eng = sa_create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        execution_options={"schema_translate_map": {"operations": None, "core": None}},
    )
    tables = [TenantRecord.__table__, Organization.__table__, Employee.__table__, EmployeeDocument.__table__]
    with eng.begin() as conn:
        Employee.__table__.metadata.create_all(bind=conn, tables=tables)
    TestingSession = sessionmaker(bind=eng, autoflush=False, autocommit=False)

    seed: Session = TestingSession()
    try:
        seed.add(TenantRecord(id="TEN-1", name="Test Tenant", status="Active"))
        seed.add(Organization(id="ORG-1", name="Test Organization", tagline="Test", tenant_id="TEN-1", status="Active"))
        seed.add(
            Employee(
                id="EMP-1189",
                name="Vinay Rayapudi",
                work_email="vinay@technomold.in",
                department="Engineering",
                designation="Software Engineer",
                role="EMPLOYEE",
                organization_id="ORG-1",
            )
        )
        seed.commit()
    finally:
        seed.close()

    app = FastAPI()
    app.include_router(docs_onboarding_router, prefix="/api/v1")

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[authenticate] = lambda: CurrentUser(
        id="USR-1189",
        employee_id="EMP-1189",
        email="vinay@technomold.in",
        role="EMPLOYEE",
        account_status="ACTIVE",
        can_login=True,
        can_check_in=True,
        can_check_out=True,
        suspension=None,
        organization_id="ORG-1",
        tenant_id="TEN-1",
    )
    client = TestClient(app)

    jpg_bytes = b"\xff\xd8\xff\xe0TEST_JPEG_DATA"
    jpg_data_url = f"data:image/jpeg;base64,{base64.b64encode(jpg_bytes).decode('ascii')}"
    create_res = client.post(
        "/api/v1/documents",
        json={
            "name": "ADHAAR.jpg",
            "category": "Identity",
            "fileSize": "0.1 MB",
            "meta": {
                "originalFileName": "ADHAAR.jpg",
                "mimeType": "image/jpeg",
                "fileDataUrl": jpg_data_url,
            },
        },
    )
    assert create_res.status_code == 201
    doc_payload = create_res.json()["data"]
    assert doc_payload["fileType"] == "JPG"
    assert doc_payload["hasFileContent"] is True

    file_res = client.get(f"/api/v1/documents/{doc_payload['id']}/file")
    assert file_res.status_code == 200
    assert file_res.headers["content-type"] == "image/jpeg"
    assert file_res.content == jpg_bytes


def test_public_onboarding_single_upload_drops_stale_placeholders(tmp_path):
    """Uploading only Aadhaar should return/save only 1 doc, not 4 fake placeholders."""
    from sqlalchemy import create_engine as sa_create_engine
    from sqlalchemy.orm import Session, sessionmaker

    db_file = tmp_path / "single_doc_onb.sqlite"
    eng = sa_create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        execution_options={"schema_translate_map": {"talent": None, "operations": None, "core": None}},
    )
    tables = [
        DashboardState.__table__,
        JobPosting.__table__,
        JobApplicant.__table__,
        OnboardingCandidate.__table__,
    ]
    with eng.begin() as conn:
        DashboardState.__table__.metadata.create_all(bind=conn, tables=tables)
    TestingSession = sessionmaker(bind=eng, autoflush=False, autocommit=False)

    seed_db: Session = TestingSession()
    try:
        seed_db.add(
            DashboardState(
                store_key="hrms_registered_users",
                value_text=json.dumps(
                    [
                        {
                            "id": "APP_SINGLE1",
                            "name": "Vinay Rayapudi",
                            "email": "vinay.single@example.com",
                            "documents": [
                                {"key": "govt_id", "label": "Aadhaar / Government ID", "fileName": "aadhaar_proof.pdf", "isRealUpload": False},
                                {"key": "pan_card", "label": "PAN Card", "fileName": "pan_card.pdf", "isRealUpload": False},
                                {"key": "education", "label": "Educational Certificates", "fileName": "degree_certificate.pdf", "isRealUpload": False},
                                {"key": "bank_proof", "label": "Bank Account & Cancelled Cheque", "fileName": "bank_details.pdf", "isRealUpload": False},
                            ],
                        }
                    ]
                ),
                dashboard="hr",
            )
        )
        seed_db.commit()
    finally:
        seed_db.close()

    app = FastAPI()
    app.include_router(docs_onboarding_router, prefix="/api/v1")

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)

    from app.core.security import issue_onboarding_token
    onb_token = issue_onboarding_token("APP_SINGLE1", "vinay.single@example.com")

    # Public lookup ignores unuploaded placeholders
    get_res = client.get(f"/api/v1/onboarding/public/APP_SINGLE1?token={onb_token}")
    assert get_res.status_code == 200
    assert get_res.json()["data"]["documents"] == []

    # Candidate uploads ONLY Aadhaar
    sample_jpg_b64 = base64.b64encode(b"\xff\xd8\xff\xe0AADHAAR").decode("ascii")
    post_res = client.post(
        f"/api/v1/onboarding/public/APP_SINGLE1/documents?token={onb_token}",
        json={
            "name": "Vinay Rayapudi",
            "email": "vinay.single@example.com",
            "acceptOffer": True,
            "documents": [
                {
                    "key": "govt_id",
                    "label": "Aadhaar / Government ID",
                    "fileName": "ADHAAR.jpg",
                    "mimeType": "image/jpeg",
                    "fileDataBase64": sample_jpg_b64,
                }
            ],
        },
    )
    assert post_res.status_code == 200
    assert post_res.json()["uploadedCount"] == 1

    check_db: Session = TestingSession()
    try:
        reg_state = check_db.get(DashboardState, "hrms_registered_users")
        reg_list = json.loads(reg_state.value_text)
        assert len(reg_list) == 1
        assert len(reg_list[0]["documents"]) == 1
        assert reg_list[0]["documents"][0]["fileName"] == "ADHAAR.jpg"
        assert reg_list[0]["documents"][0]["isRealUpload"] is True
    finally:
        check_db.close()

    # Verify candidate doc view, download, and reupload endpoints with HR auth
    from app.core.security import CurrentUser, require_hr

    app.dependency_overrides[require_hr] = lambda: CurrentUser(
        id="usr-hr-1",
        employee_id="HR-1002",
        email="hr@company.in",
        role="HR",
        account_status="ACTIVE",
        can_login=True,
        can_check_in=True,
        can_check_out=True,
        suspension=None,
    )
    view_res = client.get("/api/v1/onboarding/candidates/APP_SINGLE1/documents/govt_id/view")
    assert view_res.status_code == 200
    assert view_res.content == b"\xff\xd8\xff\xe0AADHAAR"
    dl_res = client.get("/api/v1/onboarding/candidates/APP_SINGLE1/documents/govt_id/download")
    assert dl_res.status_code == 200
    assert "attachment;" in dl_res.headers["content-disposition"]

    onb_id = post_res.json()["onboardingId"]
    reup_res = client.post(
        f"/api/v1/onboarding/candidates/{onb_id}/documents/govt_id/reupload",
        json={"fileName": "Vinay_Aadhaar_v2.jpg"},
    )
    assert reup_res.status_code == 200
    assert reup_res.json()["candidate"]["id"] == onb_id
