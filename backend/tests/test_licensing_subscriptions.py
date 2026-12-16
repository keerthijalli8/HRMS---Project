"""End-to-end tests for Super Admin <-> Admin License Management & Dynamic Subscription System."""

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
from app.models.core import Employee, Organization, TenantRecord, UserAccount  # noqa: E402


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

        sa = Employee(
            id="EMP_SA",
            name="Super Admin",
            work_email="sa@platform.com",
            department="Platform",
            designation="Super Admin",
            role="SUPER_ADMIN",
            is_active=True,
        )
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
        db.add_all([sa, admin_a, admin_b])
        db.add_all([
            UserAccount(
                id="USR_SA",
                employee_id="EMP_SA",
                email="sa@platform.com",
                password_hash=hash_pbkdf2_password("Pass123!"),
                role="SUPER_ADMIN",
            ),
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
    sa_headers = _auth_headers("USR_SA", "EMP_SA", "sa@platform.com", "SUPER_ADMIN")
    adm_a_headers = _auth_headers("USR_ADM_A", "EMP_ADM_A", "admin@alpha.com", "ADMIN")
    adm_b_headers = _auth_headers("USR_ADM_B", "EMP_ADM_B", "admin@beta.com", "ADMIN")

    # 1. Admin A initially has no license
    res_no_lic = client.get("/api/v1/admin/license", headers=adm_a_headers)
    assert res_no_lic.status_code == 200
    assert res_no_lic.json()["assigned"] is False

    # 2. Super Admin creates & assigns a license to Alpha Corp / Admin A
    res_lic = client.post(
        "/api/v1/super-admin/licenses",
        headers=sa_headers,
        json={
            "organizationId": "ORG_A",
            "company": "Alpha Corp",
            "assignedAdminId": "EMP_ADM_A",
            "licenseType": "Enterprise",
            "allowedEmployeeCount": 100,
            "allowedModules": ["Employees", "Payroll", "Attendance"],
            "validityDays": 365,
        },
    )
    assert res_lic.status_code == 201
    lic_data = res_lic.json()["data"]
    lic_id = lic_data["id"]
    lic_key = lic_data["licenseKey"]
    assert lic_key.startswith("TMHR-")

    # 3. Admin A sees the assigned license in Company Information
    res_adm_lic = client.get("/api/v1/admin/license", headers=adm_a_headers)
    assert res_adm_lic.status_code == 200
    assert res_adm_lic.json()["assigned"] is True
    assert res_adm_lic.json()["data"]["id"] == lic_id

    # 4. Super Admin creates a dynamic subscription plan & Admin A sees it
    res_plan = client.post(
        "/api/v1/super-admin/subscription-plans",
        headers=sa_headers,
        json={
            "name": "Growth Pro",
            "description": "Dynamic enterprise plan",
            "price": 1000,
            "annualPrice": 10000,
            "employeeLimit": 100,
            "status": "Active",
            "features": ["Payroll", "Attendance"],
        },
    )
    assert res_plan.status_code == 201
    plan_id = res_plan.json()["data"]["id"]

    # Super Admin updates price -> Admin sees updated price automatically
    res_upd = client.patch(
        f"/api/v1/super-admin/subscription-plans/{plan_id}",
        headers=sa_headers,
        json={"price": 1500},
    )
    assert res_upd.status_code == 200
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
    res_arch = client.post(f"/api/v1/super-admin/subscription-plans/{plan_id}/archive", headers=sa_headers)
    assert res_arch.status_code == 200
    res_adm_plans_after = client.get("/api/v1/admin/subscription-plans", headers=adm_a_headers)
    assert all(p["id"] != plan_id for p in res_adm_plans_after.json()["data"])
