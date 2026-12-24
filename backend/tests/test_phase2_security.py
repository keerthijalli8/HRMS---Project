"""Phase 2 security tests: JWT type/version checks, sessions, password hashing, CORS, onboarding tokens, and audit log protection."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import os
import secrets
import sys
from pathlib import Path

import jwt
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

from app.core.config import Settings, settings  # noqa: E402
from app.core.database import Base, get_db  # noqa: E402
from app.core.security import (  # noqa: E402
    hash_pbkdf2_password,
    issue_access_token,
    issue_onboarding_token,
    verify_pbkdf2_password,
)
from app.main import create_app  # noqa: E402
from app.models.core import Employee, UserAccount  # noqa: E402


@pytest.fixture()
def sec_client():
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
                Employee(
                    id="EMP-SEC-1",
                    name="Security Employee",
                    work_email="emp.sec@company.in",
                    department="Engineering",
                    designation="Engineer",
                    role="EMPLOYEE",
                    is_active=1,
                    token_version=0,
                ),
                Employee(
                    id="ADM-SEC-1",
                    name="Security Admin",
                    work_email="adm.sec@company.in",
                    department="Administration",
                    designation="Admin",
                    role="ADMIN",
                    is_active=1,
                    token_version=0,
                ),
                UserAccount(
                    id="usr-sec-1",
                    employee_id="EMP-SEC-1",
                    email="emp.sec@company.in",
                    password_hash=hash_pbkdf2_password("Secret@123"),
                    role="EMPLOYEE",
                    is_locked=0,
                ),
                UserAccount(
                    id="usr-sec-2",
                    employee_id="ADM-SEC-1",
                    email="adm.sec@company.in",
                    password_hash=hash_pbkdf2_password("Admin@123"),
                    role="ADMIN",
                    is_locked=0,
                ),
            ]
        )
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
        yield client, TestingSession


def test_jwt_type_and_version_and_expiry_enforcement(sec_client):
    client, _ = sec_client
    login_res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "emp.sec@company.in", "password": "Secret@123"},
    )
    assert login_res.status_code == 200
    body = login_res.json()
    access_token = body["accessToken"]
    refresh_token = body["refreshToken"]

    # 1. Refresh token used as access token -> rejected
    r1 = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {refresh_token}"})
    assert r1.status_code == 401

    # 2. Access token used as refresh token -> rejected
    r2 = client.post("/api/v1/auth/refresh", json={"refreshToken": access_token})
    assert r2.status_code == 401

    # 3. Expired token -> rejected
    expired_token = jwt.encode(
        {
            "userId": "usr-sec-1",
            "employeeId": "EMP-SEC-1",
            "email": "emp.sec@company.in",
            "role": "EMPLOYEE",
            "tv": 0,
            "type": "access",
            "exp": int((datetime.now(timezone.utc) - timedelta(minutes=5)).timestamp()),
        },
        settings.jwt_secret,
        algorithm=settings.jwt_algorithm,
    )
    r3 = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired_token}"})
    assert r3.status_code == 401

    # 4. Token version mismatch -> rejected
    stale_tv_token = issue_access_token("usr-sec-1", "EMP-SEC-1", "emp.sec@company.in", "EMPLOYEE", token_version=99)
    r4 = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {stale_tv_token}"})
    assert r4.status_code == 401


def test_session_listing_logout_and_password_change(sec_client):
    client, _ = sec_client
    login_res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "emp.sec@company.in", "password": "Secret@123"},
    ).json()
    access_token = login_res["accessToken"]
    refresh_token = login_res["refreshToken"]

    # List active sessions
    sess_res = client.get("/api/v1/auth/sessions", headers={"Authorization": f"Bearer {access_token}"})
    assert sess_res.status_code == 200
    assert sess_res.json()["count"] >= 1

    # Logout revokes session and bumps token_version
    out_res = client.post(
        "/api/v1/auth/logout",
        json={"refreshToken": refresh_token},
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert out_res.status_code == 200

    # Revoked access token & refresh token are both rejected
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {access_token}"}).status_code == 401
    assert client.post("/api/v1/auth/refresh", json={"refreshToken": refresh_token}).status_code == 401

    # Re-login and change password
    login2 = client.post(
        "/api/v1/auth/login",
        json={"identifier": "emp.sec@company.in", "password": "Secret@123"},
    ).json()
    cp_res = client.post(
        "/api/v1/auth/change-password",
        json={"currentPassword": "Secret@123", "newPassword": "NewSecret@456"},
        headers={"Authorization": f"Bearer {login2['accessToken']}"},
    )
    assert cp_res.status_code == 200
    # Old access token invalidated after password change
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {login2['accessToken']}"}).status_code == 401
    # New password works
    assert client.post(
        "/api/v1/auth/login",
        json={"identifier": "emp.sec@company.in", "password": "NewSecret@456"},
    ).status_code == 200


def test_password_hashing_supports_legacy_and_upgraded_pbkdf2():
    upgraded = hash_pbkdf2_password("MyPass@2026")
    assert upgraded.startswith("pbkdf2_sha512$210000$")
    assert verify_pbkdf2_password("MyPass@2026", upgraded) is True
    assert verify_pbkdf2_password("Wrong", upgraded) is False

    # Legacy 1000-iteration salt:hex still verifies cleanly
    salt = secrets.token_hex(16)
    legacy_hash = f"{salt}:{hashlib.pbkdf2_hmac('sha512', b'Legacy@123', salt.encode('utf-8'), 1000, dklen=64).hex()}"
    assert verify_pbkdf2_password("Legacy@123", legacy_hash) is True


def test_cors_no_wildcard_with_credentials(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "*")
    monkeypatch.setenv("NODE_ENV", "development")
    cfg = Settings()
    assert "*" not in cfg.cors_origins
    assert "http://localhost:5174" in cfg.cors_origins


def test_public_onboarding_requires_valid_scoped_token(sec_client):
    client, _ = sec_client
    assert client.get("/api/v1/onboarding/public/CAND-1").status_code == 401
    assert client.post(
        "/api/v1/onboarding/public/CAND-1/documents",
        json={
            "name": "Test",
            "email": "cand@example.com",
            "documents": [
                {
                    "key": "govt_id",
                    "fileName": "id.pdf",
                    "mimeType": "application/pdf",
                    "fileDataBase64": "JVBERi0xLjQ=",
                }
            ],
        },
    ).status_code == 401

    # Wrong lookupId token -> 403
    wrong_tok = issue_onboarding_token("OTHER-CAND", "cand@example.com")
    assert client.get(f"/api/v1/onboarding/public/CAND-1?token={wrong_tok}").status_code == 403


def test_audit_log_forgery_blocked_for_employees(sec_client):
    client, _ = sec_client
    emp_token = client.post(
        "/api/v1/auth/login",
        json={"identifier": "emp.sec@company.in", "password": "Secret@123"},
    ).json()["accessToken"]
    adm_token = client.post(
        "/api/v1/auth/login",
        json={"identifier": "adm.sec@company.in", "password": "Admin@123"},
    ).json()["accessToken"]

    payload = {
        "category": "Security",
        "action": "FORGED_EVENT",
        "module": "Auth",
        "summary": "Attempted forgery",
    }
    assert client.post("/api/v1/audit-logs", json=payload, headers={"Authorization": f"Bearer {emp_token}"}).status_code == 403
    adm_res = client.post("/api/v1/audit-logs", json=payload, headers={"Authorization": f"Bearer {adm_token}"})
    assert adm_res.status_code == 201
    assert adm_res.json()["data"]["actorId"] == "ADM-SEC-1"


def test_ensure_tenant_access_license_selection_rules():
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool
    from app.models.core import Base, CompanyLicense, Organization, TenantRecord
    from app.core.security import AppError, ensure_tenant_access

    schema_map = {t.schema: None for t in Base.metadata.tables.values() if t.schema}
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        execution_options={"schema_translate_map": schema_map},
    )
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)

    with Session() as db:
        t1 = TenantRecord(id="TEN-L1", name="Tenant L1", domain="l1.in", status="Active")
        o1 = Organization(id="ORG-L1", tenant_id="TEN-L1", name="Org L1", tagline="Org L1", domain="l1.in", status="ACTIVE")
        o2_other = Organization(id="ORG-OTHER", tenant_id="TEN-L1", name="Org Other", tagline="Other", domain="other.in", status="ACTIVE")
        db.add_all([t1, o1])
        db.commit()

        # 1. Tenant with no license -> allowed (legacy behavior preserved)
        ensure_tenant_access("HR", o1, t1, db=db)

        # 2. Older Revoked (unassigned) + newer Active (org-assigned) -> allowed!
        db.add_all([
            CompanyLicense(id="LIC-OLD-REV", license_key="KEY-TEST-OLD-001", tenant_id="TEN-L1", organization_id=None, status="Revoked", company="L1", plan_name="Enterprise", issued_at="2026-12-01", expires_at="2028-12-31", created_at="2026-12-01 00:00:00"),
            CompanyLicense(id="LIC-NEW-ACT", license_key="KEY-TEST-NEW-002", tenant_id="TEN-L1", organization_id="ORG-L1", status="active", company="L1", plan_name="Enterprise", issued_at="2026-12-15", expires_at="2030-12-31", created_at="2026-12-15 00:00:00"),
        ])
        db.commit()
        ensure_tenant_access("HR", o1, t1, db=db)  # case-insensitive 'active' succeeds

        # 3. Organization-specific selection: ORG-OTHER has no org-assigned license -> falls back to unassigned Revoked -> blocked!
        with pytest.raises(AppError) as exc_o2:
            ensure_tenant_access("HR", o2_other, t1, db=db)
        assert exc_o2.value.status_code == 403
        assert exc_o2.value.extra["code"] == "LICENSE_INACTIVE"

        # 4. SUPER_ADMIN bypass remains unchanged even when license is blocked
        ensure_tenant_access("SUPER_ADMIN", o2_other, t1, db=db)

        # 5. Suspended org license blocks access when no Active license exists for org
        lic = db.get(CompanyLicense, "LIC-NEW-ACT")
        lic.status = "Suspended"
        db.commit()
        with pytest.raises(AppError) as exc_susp:
            ensure_tenant_access("HR", o1, t1, db=db)
        assert exc_susp.value.status_code == 403
        assert exc_susp.value.extra["licenseStatus"] == "Suspended"

        # 6. Expired Active license blocks access with licenseStatus='Expired'
        lic.status = "Active"
        lic.expires_at = "2020-01-01"
        db.commit()
        with pytest.raises(AppError) as exc_exp:
            ensure_tenant_access("HR", o1, t1, db=db)
        assert exc_exp.value.status_code == 403
        assert exc_exp.value.extra["licenseStatus"] == "Expired"
