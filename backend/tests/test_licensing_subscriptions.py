"""End-to-end tests for Organization Admin License Management & Dynamic Subscription System."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import sys
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

TEST_DB_PATH = BACKEND_ROOT / "data" / "test_licensing.sqlite"
os.environ["JWT_SECRET"] = "test-jwt-secret-for-licensing-suite"
os.environ["DATABASE_URL"] = ""
os.environ["SQLITE_FALLBACK_PATH"] = "./data/test_licensing.sqlite"
os.environ["NODE_ENV"] = "test"

from app.core.config import settings  # noqa: E402
from app.core.database import Base, get_db, init_db  # noqa: E402
from app.core.security import hash_pbkdf2_password, issue_access_token  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.core import CompanyLicense, Employee, Organization, SubscriptionPlan, TenantRecord, UserAccount  # noqa: E402


test_engine = create_engine(
    f"sqlite:///{TEST_DB_PATH.as_posix()}",
    connect_args={"check_same_thread": False},
    execution_options={
        "schema_translate_map": {
            "core": None,
            "workforce": None,
            "talent": None,
            "payroll": None,
            "operations": None,
            "it_assets": None,
        }
    },
    future=True,
)
TestingSession = sessionmaker(bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False)
test_app = create_app()


def _override_get_db():
    db = TestingSession()
    try:
        yield db
    finally:
        db.close()


test_app.dependency_overrides[get_db] = _override_get_db
client = TestClient(test_app)


@pytest.fixture(scope="module", autouse=True)
def setup_test_db():
    TEST_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()
    Base.metadata.drop_all(bind=test_engine)
    init_db(test_engine)

    with TestingSession() as db:
        t1 = TenantRecord(id="TEN_A", name="Alpha Corp", domain="alpha.com", status="Active")
        t2 = TenantRecord(id="TEN_B", name="Beta Corp", domain="beta.com", status="Active")
        o1 = Organization(id="ORG_A", name="Alpha Corp", tagline="Alpha", tenant_id="TEN_A", domain="alpha.com")
        o2 = Organization(id="ORG_B", name="Beta Corp", tagline="Beta", tenant_id="TEN_B", domain="beta.com")
        db.add_all([t1, t2, o1, o2])

        admin_a = Employee(
            id="EMP_ADM_A",
            name="Admin Alpha",
            work_email="admin@alpha.com",
            department="Management",
            designation="Admin",
            role="ADMIN",
            organization_id="ORG_A",
            is_active=True,
        )
        admin_b = Employee(
            id="EMP_ADM_B",
            name="Admin Beta",
            work_email="admin@beta.com",
            department="Management",
            designation="Admin",
            role="ADMIN",
            organization_id="ORG_B",
            is_active=True,
        )
        db.add_all([admin_a, admin_b])
        db.add_all([
            UserAccount(
                id="USR_ADM_A",
                employee_id="EMP_ADM_A",
                email="admin@alpha.com",
                password_hash=hash_pbkdf2_password("Pass123!"),
                role="ADMIN",
            ),
            UserAccount(
                id="USR_ADM_B",
                employee_id="EMP_ADM_B",
                email="admin@beta.com",
                password_hash=hash_pbkdf2_password("Pass123!"),
                role="ADMIN",
            ),
        ])
        db.commit()

    yield

    test_engine.dispose()
    if TEST_DB_PATH.exists():
        try:
            TEST_DB_PATH.unlink()
        except PermissionError:
            pass


def _auth_headers(user_id: str, employee_id: str, email: str, role: str) -> dict[str, str]:
    token = issue_access_token(user_id=user_id, employee_id=employee_id, email=email, role=role)
    return {"Authorization": f"Bearer {token}"}


def test_full_license_plan_checkout_and_payment_workflow():
    adm_a_headers = _auth_headers("USR_ADM_A", "EMP_ADM_A", "admin@alpha.com", "ADMIN")
    adm_b_headers = _auth_headers("USR_ADM_B", "EMP_ADM_B", "admin@beta.com", "ADMIN")

    # 1. Admin A initially has no license
    res_no_lic = client.get("/api/v1/admin/license", headers=adm_a_headers)
    assert res_no_lic.status_code == 200
    assert res_no_lic.json()["assigned"] is False

    # Super Admin endpoints are completely removed
    res_removed = client.get("/api/v1/super-admin/licenses", headers=adm_a_headers)
    assert res_removed.status_code == 404

    # 2. Seed an assigned license for Alpha Corp / Admin A and an active subscription plan
    lic_id = "LIC_ALPHA_01"
    lic_key = "TMHR-ALPH-0001-0001"
    plan_id = "PLN_GROWTH_PRO"
    with TestingSession() as db:
        db.add(
            CompanyLicense(
                id=lic_id,
                license_key=lic_key,
                tenant_id="TEN_A",
                organization_id="ORG_A",
                company="Alpha Corp",
                plan_name="Enterprise",
                license_type="Enterprise",
                assigned_admin_id="EMP_ADM_A",
                assigned_admin_email="admin@alpha.com",
                assignment_status="Assigned",
                allowed_employee_count=100,
                allowed_modules_json=json.dumps(["Employees", "Payroll", "Attendance"]),
                status="Active",
                issued_at="2026-12-01",
                expires_at="2027-12-01",
            )
        )
        db.add(
            SubscriptionPlan(
                id=plan_id,
                name="Growth Pro",
                tier="Growth Pro",
                description="Dynamic enterprise plan",
                price=1500.0,
                annual_price=10000.0,
                employee_limit=100,
                status="Active",
                features_json=json.dumps(["Payroll", "Attendance"]),
            )
        )
        db.commit()

    # 3. Admin A sees the assigned license in Company Information
    res_adm_lic = client.get("/api/v1/admin/license", headers=adm_a_headers)
    assert res_adm_lic.status_code == 200
    assert res_adm_lic.json()["assigned"] is True
    assert res_adm_lic.json()["data"]["id"] == lic_id

    # 4. Admin A sees active subscription plans
    res_adm_plans = client.get("/api/v1/admin/subscription-plans", headers=adm_a_headers)
    assert res_adm_plans.status_code == 200
    growth = [p for p in res_adm_plans.json()["data"] if p["id"] == plan_id][0]
    assert growth["price"] == 1500

    # 5. Wrong org Admin B cannot verify Alpha Corp's license
    res_wrong_org = client.post(
        "/api/v1/admin/license/verify",
        headers=adm_b_headers,
        json={"licenseKey": lic_key, "planId": plan_id},
    )
    assert res_wrong_org.status_code == 403

    # 6. Admin A verifies license successfully
    res_verify = client.post(
        "/api/v1/admin/license/verify",
        headers=adm_a_headers,
        json={"licenseKey": lic_key, "planId": plan_id},
    )
    assert res_verify.status_code == 200
    assert res_verify.json()["valid"] is True

    # 7. Without payment gateway configured, checkout creates Pending order & does NOT fake activation
    res_unconf = client.post(
        "/api/v1/admin/subscriptions/checkout",
        headers=adm_a_headers,
        json={"planId": plan_id, "billingCycle": "Monthly", "licenseKey": lic_key},
    )
    assert res_unconf.status_code == 200
    assert res_unconf.json()["activated"] is False
    assert res_unconf.json()["requiresGatewayConfig"] is True

    # 8. With Razorpay configured + server-side HMAC verification, checkout & verify activate subscription
    with (
        patch.object(settings, "razorpay_key_id", "rzp_test_key"),
        patch.object(settings, "razorpay_key_secret", "rzp_test_secret"),
        patch(
            "app.routers.v1.licensing._create_razorpay_order",
            return_value={"id": "order_RZP123", "amount": 177000},
        ),
    ):
        res_co = client.post(
            "/api/v1/admin/subscriptions/checkout",
            headers=adm_a_headers,
            json={"planId": plan_id, "billingCycle": "Monthly", "licenseKey": lic_key},
        )
        assert res_co.status_code == 200
        co_data = res_co.json()
        assert co_data["gateway"] == "razorpay"
        sub_id = co_data["subscription"]["id"]
        pay_id = co_data["payment"]["id"]

        sig = hmac.new(b"rzp_test_secret", b"order_RZP123|pay_RZP999", hashlib.sha256).hexdigest()
        res_pv = client.post(
            "/api/v1/admin/payments/verify",
            headers=adm_a_headers,
            json={
                "subscriptionId": sub_id,
                "paymentId": pay_id,
                "gatewayOrderId": "order_RZP123",
                "gatewayPaymentId": "pay_RZP999",
                "gatewaySignature": sig,
            },
        )
        assert res_pv.status_code == 200
        assert res_pv.json()["verified"] is True
        assert res_pv.json()["subscription"]["status"] == "Active"

        # Duplicate payment callback is handled idempotently
        res_dup = client.post(
            "/api/v1/admin/payments/verify",
            headers=adm_a_headers,
            json={
                "subscriptionId": sub_id,
                "paymentId": pay_id,
                "gatewayOrderId": "order_RZP123",
                "gatewayPaymentId": "pay_RZP999",
                "gatewaySignature": sig,
            },
        )
        assert res_dup.status_code == 200
        assert res_dup.json()["duplicate"] is True

    # 9. Consumed license cannot be reused
    res_reused = client.post(
        "/api/v1/admin/license/verify",
        headers=adm_a_headers,
        json={"licenseKey": lic_key, "planId": plan_id},
    )
    assert res_reused.status_code == 409

    # 10. Current subscription & payment history reflect live state
    res_cur = client.get("/api/v1/admin/subscriptions/current", headers=adm_a_headers)
    assert res_cur.status_code == 200
    assert res_cur.json()["hasActiveSubscription"] is True
    assert res_cur.json()["data"]["planName"] == "Growth Pro"

    # 11. Archived plan disappears from Admin plans list
    with TestingSession() as db:
        archived_plan = db.get(SubscriptionPlan, plan_id)
        archived_plan.is_archived = True
        db.commit()
    res_adm_plans_after = client.get("/api/v1/admin/subscription-plans", headers=adm_a_headers)
    assert all(p["id"] != plan_id for p in res_adm_plans_after.json()["data"])


def test_admin_license_company_fallback_and_tenant_isolation():
    from app.models.core import Employee, Organization, TenantRecord, UserAccount

    with TestingSession() as db:
        db.add(TenantRecord(id="TEN_C", name="Gamma Corp", plan_name="Enterprise", status="Active"))
        db.add(Organization(id="ORG_C", name="Gamma Corp", tagline="", tenant_id="TEN_C", status="ACTIVE"))
        db.add(
            Employee(
                id="EMP_ADM_C",
                name="Admin C",
                work_email="admin@gamma.com",
                department="Admin",
                designation="Organization Admin",
                role="ADMIN",
                organization_id="ORG_C",
                is_active=True,
            )
        )
        db.add(
            UserAccount(
                id="USR_ADM_C",
                employee_id="EMP_ADM_C",
                email="admin@gamma.com",
                password_hash="x:y",
                role="ADMIN",
            )
        )
        db.add(
            SubscriptionPlan(
                id="PLN-ENT-TEST",
                name="Enterprise",
                tier="Enterprise",
                description="Enterprise plan",
                price=349.0,
                annual_price=3499.0,
                employee_limit=50,
                status="Active",
                features_json=json.dumps(["All Modules"]),
            )
        )
        db.add(
            CompanyLicense(
                id="LIC-TECH-001",
                license_key="TMHR-TECH-2026-IND1-0001",
                tenant_id="TEN-TECH-001",
                organization_id=None,
                company="Gamma Corp",
                plan_name="Enterprise",
                license_type="Enterprise",
                allowed_employee_count=50,
                status="Active",
                issued_at="2026-01-01",
                expires_at="2028-12-31",
            )
        )
        db.commit()

    adm_c_headers = _auth_headers("USR_ADM_C", "EMP_ADM_C", "admin@gamma.com", "ADMIN")
    adm_b_headers = _auth_headers("USR_ADM_B", "EMP_ADM_B", "admin@beta.com", "ADMIN")

    res_c = client.get("/api/v1/admin/license", headers=adm_c_headers)
    assert res_c.status_code == 200
    body_c = res_c.json()
    assert body_c["assigned"] is True
    assert body_c["data"]["id"] == "LIC-TECH-001"
    assert body_c["data"]["startDate"] == "2026-01-01"
    assert body_c["data"]["expiryDate"] == "2028-12-31"
    assert body_c["data"]["planName"] == "Enterprise"
    assert body_c["data"]["licenseFee"] == 349.0
    assert body_c["data"]["billingCycle"] == "Monthly"

    res_b = client.get("/api/v1/admin/license", headers=adm_b_headers)
    assert res_b.status_code == 200
    assert res_b.json()["assigned"] is False
    assert res_b.json()["data"] is None
