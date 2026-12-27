"""Phase 4 HR Payroll tests: Salary Structures, Server-Side Calculation, Lifecycle, Bonuses, LOP, Benefits, Reimbursements, Payslip PDF & RBAC."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import hash_pbkdf2_password
from app.main import create_app
from app.models.core import Department, Employee, Organization, TenantRecord, UserAccount


@pytest.fixture()
def payroll_client():
    schema_map = {t.schema: None for t in Base.metadata.tables.values() if t.schema}
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        execution_options={"schema_translate_map": schema_map},
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)

    pw = hash_pbkdf2_password("Pass@123")
    with TestingSession() as s:
        s.add_all(
            [
                TenantRecord(id="TEN-P1", name="Payroll Tenant 1", domain="p1.in", status="Active"),
                TenantRecord(id="TEN-P2", name="Payroll Tenant 2", domain="p2.in", status="Active"),
                Organization(id="ORG-P1", tenant_id="TEN-P1", name="Payroll Org 1", tagline="P1 Tech Pvt Ltd", domain="p1.in", status="ACTIVE"),
                Organization(id="ORG-P2", tenant_id="TEN-P2", name="Payroll Org 2", tagline="P2 Tech Pvt Ltd", domain="p2.in", status="ACTIVE"),
                Department(id="DEPT-P1", tenant_id="TEN-P1", name="Engineering", code="ENG", manager_id="MGR-P1", status="Active"),
            ]
        )
        emps = [
            Employee(id="ADM-P1", name="Admin One", work_email="adm@p1.in", department="Admin", designation="Admin", role="ADMIN", organization_id="ORG-P1", is_active=1),
            Employee(id="HR-P1", name="HR One", work_email="hr@p1.in", department="HR", designation="HR Manager", role="HR", organization_id="ORG-P1", is_active=1),
            Employee(id="IT-P1", name="IT One", work_email="it@p1.in", department="IT", designation="IT Admin", role="IT_ADMIN", organization_id="ORG-P1", is_active=1),
            Employee(id="MGR-P1", name="Mgr One", work_email="mgr@p1.in", department="Engineering", designation="Manager", role="MANAGER", organization_id="ORG-P1", is_active=1),
            Employee(id="EMP-P1", name="Emp One", work_email="emp1@p1.in", department="Engineering", designation="Engineer", role="EMPLOYEE", organization_id="ORG-P1", is_active=1),
            Employee(id="EMP-P2", name="Emp Two", work_email="emp2@p1.in", department="Engineering", designation="Engineer", role="EMPLOYEE", organization_id="ORG-P1", is_active=1),
            Employee(id="HR-B1", name="HR Other", work_email="hr@p2.in", department="HR", designation="HR Manager", role="HR", organization_id="ORG-P2", is_active=1),
        ]
        s.add_all(emps)
        for e in emps:
            s.add(UserAccount(id=f"usr-{e.id}", employee_id=e.id, email=e.work_email, password_hash=pw, role=e.role, is_locked=0))
        s.commit()

    app = create_app()

    def override_get_db():
        with TestingSession() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()


def _login(client: TestClient, email: str) -> dict[str, str]:
    res = client.post("/api/v1/auth/login", json={"identifier": email, "password": "Pass@123"})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['accessToken']}"}


def test_salary_structure_crud_overlap_and_rbac(payroll_client: TestClient):
    c = payroll_client
    hr1 = _login(c, "hr@p1.in")
    hr2 = _login(c, "hr@p2.in")
    it1 = _login(c, "it@p1.in")
    emp1 = _login(c, "emp1@p1.in")
    emp2 = _login(c, "emp2@p1.in")

    # IT Admin denied salary structure access
    assert c.get("/api/v1/payroll/salary-structures", headers=it1).status_code == 403

    # Create active salary structure for EMP-P1
    res = c.post(
        "/api/v1/payroll/salary-structures",
        headers=hr1,
        json={"employeeId": "EMP-P1", "annualCtc": 1200000, "effectiveFrom": "2026-01-01", "grade": "L3"},
    )
    assert res.status_code == 201, res.text
    sid = res.json()["id"]
    data = res.json()["data"]
    assert data["monthlyCtc"] == 100000.0
    assert data["basicSalary"] == 50000.0
    assert data["hra"] == 20000.0

    # Overlapping active structure rejected
    dup = c.post(
        "/api/v1/payroll/salary-structures",
        headers=hr1,
        json={"employeeId": "EMP-P1", "annualCtc": 1400000, "effectiveFrom": "2026-06-01"},
    )
    assert dup.status_code == 409

    # Cross-tenant HR cannot access
    assert c.get(f"/api/v1/payroll/salary-structures/{sid}", headers=hr2).status_code == 404

    # Employee sees only own salary structure
    assert c.get("/api/v1/payroll/employees/EMP-P1/salary-structure", headers=emp1).status_code == 200
    assert c.get("/api/v1/payroll/employees/EMP-P1/salary-structure", headers=emp2).status_code == 403

    # Update salary structure
    upd = c.put(
        f"/api/v1/payroll/salary-structures/{sid}",
        headers=hr1,
        json={"employeeId": "EMP-P1", "annualCtc": 1500000, "effectiveFrom": "2026-01-01", "grade": "L4"},
    )
    assert upd.status_code == 200
    assert upd.json()["data"]["annualCtc"] == 1500000.0


def test_full_payroll_calculation_lifecycle_bonus_lop_benefit_reimb_and_pdf(payroll_client: TestClient):
    c = payroll_client
    adm1 = _login(c, "adm@p1.in")
    hr1 = _login(c, "hr@p1.in")
    mgr1 = _login(c, "mgr@p1.in")
    emp1 = _login(c, "emp1@p1.in")
    emp2 = _login(c, "emp2@p1.in")
    it1 = _login(c, "it@p1.in")

    # 1. Create active salary structure for EMP-P1 (12 LPA = 100,000/month)
    assert c.post(
        "/api/v1/payroll/salary-structures",
        headers=hr1,
        json={"employeeId": "EMP-P1", "annualCtc": 1200000, "effectiveFrom": "2026-01-01"},
    ).status_code == 201

    # 2. Add & approve LOP (2 days) for November 2026
    lop_res = c.post(
        "/api/v1/payroll/lop",
        headers=hr1,
        json={"employeeId": "EMP-P1", "payrollMonth": "November 2026", "fromDate": "2026-11-03", "toDate": "2026-11-04", "days": 2},
    )
    assert lop_res.status_code == 201, lop_res.text
    lop_id = lop_res.json()["id"]
    assert c.patch(f"/api/v1/payroll/lop/{lop_id}", headers=hr1, json={"status": "Approved"}).status_code == 200

    # 3. Create & approve Bonus batch (10,000) for November 2026
    bon_res = c.post(
        "/api/v1/payroll/bonuses",
        headers=hr1,
        json={
            "name": "Q3 Spot Bonus",
            "payCycle": "November 2026",
            "paymentTiming": "payroll",
            "items": [{"employeeId": "EMP-P1", "amount": 10000}],
        },
    )
    assert bon_res.status_code == 201, bon_res.text
    bon_id = bon_res.json()["id"]
    assert c.patch(f"/api/v1/payroll/bonuses/{bon_id}/status", headers=hr1, json={"status": "Approved"}).status_code == 200

    # 4. Assign active Earning benefit (2,000)
    ben_res = c.post(
        "/api/v1/payroll/benefits/assignments",
        headers=hr1,
        json={
            "employeeId": "EMP-P1",
            "benefitKey": "internet_phone",
            "benefitName": "Internet Allowance",
            "category": "Earning",
            "amount": 2000,
            "effectiveFrom": "2026-01-01",
        },
    )
    assert ben_res.status_code == 201, ben_res.text

    # 5. Employee submits reimbursement (1,500); manager forwards, HR approves
    rmb_res = c.post(
        "/api/v1/payroll/reimbursements",
        headers=emp1,
        json={"category": "Travel", "title": "Client Visit Cab", "expenseDate": "2026-11-10", "payPeriod": "November 2026", "amount": 1500, "includeInPayroll": True},
    )
    assert rmb_res.status_code == 201, rmb_res.text
    rmb_id = rmb_res.json()["id"]
    assert c.patch(f"/api/v1/payroll/reimbursements/{rmb_id}/status", headers=emp1, json={"status": "Approved"}).status_code == 403
    assert c.patch(f"/api/v1/payroll/reimbursements/{rmb_id}/status", headers=mgr1, json={"status": "Pending HR"}).status_code == 200
    assert c.patch(f"/api/v1/payroll/reimbursements/{rmb_id}/status", headers=hr1, json={"status": "Approved"}).status_code == 200

    # 6. Server-side payroll calculation (explicitly opt out of attendance gate for non-attendance fixture)
    calc_res = c.post(
        "/api/v1/payroll/runs/calculate",
        headers=hr1,
        json={
            "payPeriod": "November 2026",
            "generatePayslips": True,
            "policyOverrides": {"requireAttendanceForConfirmation": False},
        },
    )
    assert calc_res.status_code == 201, calc_res.text
    run_id = calc_res.json()["id"]
    items = calc_res.json()["data"]["items"]
    assert len(items) == 1
    it = items[0]
    assert it["employeeId"] == "EMP-P1"
    assert it["bonusAmount"] == 10000.0
    assert it["benefitAmount"] == 2000.0
    assert it["reimbursementAmount"] == 1500.0
    assert it["lopDays"] == 2.0
    assert it["lopDeduction"] > 0
    assert it["netSalary"] > 0

    # 7. Payroll lifecycle transitions: Calculated -> Pending Approval -> Approved -> Locked
    assert c.patch(f"/api/v1/payroll/runs/{run_id}/status", headers=hr1, json={"status": "Pending Approval"}).status_code == 200
    assert c.patch(f"/api/v1/payroll/runs/{run_id}/status", headers=hr1, json={"status": "Approved", "comment": "Reviewed"}).status_code == 200
    assert c.patch(f"/api/v1/payroll/runs/{run_id}/status", headers=hr1, json={"status": "Locked"}).status_code == 200

    # Recalculation blocked while Locked
    assert c.post("/api/v1/payroll/runs/calculate", headers=hr1, json={"payPeriod": "November 2026"}).status_code == 409

    # Only Admin/Super Admin can unlock
    assert c.patch(f"/api/v1/payroll/runs/{run_id}/status", headers=hr1, json={"status": "Approved", "comment": "Try unlock"}).status_code == 403
    assert c.patch(f"/api/v1/payroll/runs/{run_id}/status", headers=adm1, json={"status": "Approved", "comment": "Adjustment requested"}).status_code == 200

    # Lock again and mark Paid (terminal)
    assert c.patch(f"/api/v1/payroll/runs/{run_id}/status", headers=hr1, json={"status": "Locked"}).status_code == 200
    assert c.patch(f"/api/v1/payroll/runs/{run_id}/status", headers=hr1, json={"status": "Paid"}).status_code == 200
    assert c.patch(f"/api/v1/payroll/runs/{run_id}/status", headers=adm1, json={"status": "Approved", "comment": "No undo"}).status_code == 409

    # 8. Backend PDF payslip download & RBAC
    slips = c.get("/api/v1/payroll/payslips", headers=emp1).json()["data"]
    assert len(slips) == 1
    slip_id = slips[0]["id"]

    pdf_res = c.get(f"/api/v1/payroll/payslips/{slip_id}/pdf", headers=emp1)
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.content.startswith(b"%PDF-1.4")

    # Another employee and IT Admin cannot download EMP-P1's payslip PDF
    assert c.get(f"/api/v1/payroll/payslips/{slip_id}/pdf", headers=emp2).status_code == 403
    assert c.get(f"/api/v1/payroll/payslips/{slip_id}/pdf", headers=it1).status_code == 403


def test_payroll_calculate_tenant_filtering_and_swagger_placeholder(payroll_client: TestClient):
    c = payroll_client
    hr1 = _login(c, "hr@p1.in")
    hr2 = _login(c, "hr@p2.in")

    assert c.post(
        "/api/v1/payroll/salary-structures",
        headers=hr1,
        json={"employeeId": "EMP-P1", "annualCtc": 1200000, "effectiveFrom": "2026-01-01"},
    ).status_code == 201

    # Swagger default placeholder ["string"] produces clear error (not misleading empty-tenant error)
    swagger_res = c.post(
        "/api/v1/payroll/runs/calculate",
        headers=hr1,
        json={"payPeriod": "December 2026", "employeeIds": ["string"]},
    )
    assert swagger_res.status_code == 400
    assert "employeeIds" in swagger_res.json()["message"]

    # Cross-tenant employeeIds cannot leak employees from TEN-P1 into TEN-P2
    cross_res = c.post(
        "/api/v1/payroll/runs/calculate",
        headers=hr2,
        json={"payPeriod": "December 2026", "employeeIds": ["EMP-P1"]},
    )
    assert cross_res.status_code == 400
    assert "employeeIds" in cross_res.json()["message"]

    # Omitting employeeIds (null) calculates for all active employees in TEN-P1
    ok_res = c.post(
        "/api/v1/payroll/runs/calculate",
        headers=hr1,
        json={"payPeriod": "December 2026", "employeeIds": None, "generatePayslips": False},
    )
    assert ok_res.status_code == 201, ok_res.text
    assert ok_res.json()["data"]["employeeCount"] == 1
    assert ok_res.json()["data"]["items"][0]["employeeId"] == "EMP-P1"
    # Remaining active employees without salary structures are reported as warnings
    assert len(ok_res.json()["warnings"]) >= 1


def test_recurring_monthly_payroll_preserves_prior_months_and_filters(payroll_client: TestClient):
    c = payroll_client
    hr1 = _login(c, "hr@p1.in")
    admin1 = _login(c, "adm@p1.in")

    # Salary structure effective from Nov 2026
    assert c.post(
        "/api/v1/payroll/salary-structures",
        headers=hr1,
        json={"employeeId": "EMP-P1", "annualCtc": 1200000, "effectiveFrom": "2026-11-01"},
    ).status_code == 201

    # 1. Create & finalize November 2026 -> Paid (explicitly opt out of attendance gate for fixture)
    nov = c.post(
        "/api/v1/payroll/runs/calculate",
        headers=hr1,
        json={
            "payPeriod": "November 2026",
            "generatePayslips": True,
            "allowRecalculate": False,
            "policyOverrides": {"requireAttendanceForConfirmation": False},
        },
    )
    assert nov.status_code == 201, nov.text
    nov_id = nov.json()["data"]["id"]
    nov_net = nov.json()["data"]["totalNet"]
    for next_st, hdrs in [
        ("Pending Approval", hr1),
        ("Approved", admin1),
        ("Locked", hr1),
        ("Paid", hr1),
    ]:
        res = c.patch(f"/api/v1/payroll/runs/{nov_id}/status", headers=hdrs, json={"status": next_st})
        assert res.status_code == 200, res.text

    # 2. Create December 2026
    dec = c.post(
        "/api/v1/payroll/runs/calculate",
        headers=hr1,
        json={"payPeriod": "December 2026", "generatePayslips": True, "allowRecalculate": False},
    )
    assert dec.status_code == 201, dec.text
    dec_id = dec.json()["data"]["id"]
    dec_net = dec.json()["data"]["totalNet"]

    # 3. Create January 2027
    jan = c.post(
        "/api/v1/payroll/runs/calculate",
        headers=hr1,
        json={"payPeriod": "January 2027", "generatePayslips": True, "allowRecalculate": False},
    )
    assert jan.status_code == 201, jan.text
    jan_id = jan.json()["data"]["id"]
    assert jan_id not in {nov_id, dec_id}

    # Duplicate January 2027 with allowRecalculate=False is rejected (409)
    dup = c.post(
        "/api/v1/payroll/runs/calculate",
        headers=hr1,
        json={"payPeriod": "January 2027", "generatePayslips": True, "allowRecalculate": False},
    )
    assert dup.status_code == 409

    # Previous months (November 2026 & December 2026) remain completely unchanged
    nov_after = c.get(f"/api/v1/payroll/runs/{nov_id}", headers=hr1).json()["data"]
    assert nov_after["status"] == "Paid"
    assert nov_after["totalNet"] == nov_net
    dec_after = c.get(f"/api/v1/payroll/runs/{dec_id}", headers=hr1).json()["data"]
    assert dec_after["status"] == "Calculated"
    assert dec_after["totalNet"] == dec_net

    # Filter by status and payPeriod via GET /api/v1/payroll/runs
    paid_runs = c.get("/api/v1/payroll/runs?status=Paid", headers=hr1)
    assert paid_runs.status_code == 200
    assert [r["id"] for r in paid_runs.json()["data"]] == [nov_id]

    jan_runs = c.get("/api/v1/payroll/runs?payPeriod=January%202027", headers=hr1)
    assert jan_runs.status_code == 200
    assert [r["id"] for r in jan_runs.json()["data"]] == [jan_id]

    # Payslips exist independently for all 3 months
    slips = c.get("/api/v1/payroll/payslips?employeeId=EMP-P1", headers=hr1).json()["data"]
    periods = {s["payPeriod"] for s in slips}
    assert {"November 2026", "December 2026", "January 2027"}.issubset(periods)


def test_cutoff_attendance_leave_lop_and_proration_calculation():
    from types import SimpleNamespace
    from decimal import Decimal
    from app.services.payroll_service import resolve_payroll_cutoff, compute_attendance_summary

    # Default calendar month cutoff
    c1 = resolve_payroll_cutoff("January 2027")
    assert c1["cutoff_start"] == "2027-01-01"
    assert c1["cutoff_end"] == "2027-01-31"
    assert c1["period_days"] == 31

    # Configurable 26th -> 25th cutoff
    c2 = resolve_payroll_cutoff("January 2027", {"cutoffStartDay": 26})
    assert c2["cutoff_start"] == "2026-12-26"
    assert c2["cutoff_end"] == "2027-01-25"
    assert c2["period_days"] == 31

    # Attendance + paid leave + unpaid leave + half day + holiday + mid-month join + no double LOP
    att = [
        SimpleNamespace(work_date="2027-01-04", status="Present"),    # Mon
        SimpleNamespace(work_date="2027-01-05", status="Absent"),     # Tue -> 1 LOP
        SimpleNamespace(work_date="2027-01-06", status="Half Day"),   # Wed -> 0.5 present, 0.5 LOP
    ]
    leaves = [
        SimpleNamespace(start_date="2027-01-07", end_date="2027-01-07", leave_type="Casual Leave"),  # Thu -> paid
        SimpleNamespace(start_date="2027-01-08", end_date="2027-01-08", leave_type="Unpaid Leave"),  # Fri -> 1 LOP
    ]
    summary = compute_attendance_summary(
        cutoff_start="2027-01-01",
        cutoff_end="2027-01-10",
        attendance_records=att,
        approved_leaves=leaves,
        holiday_dates={"2027-01-01"},  # Fri holiday
        explicit_lop_days=Decimal("1.00"),  # Should NOT double-deduct against derived 2.5 LOP
        joining_date="2027-01-04",  # Jan 1-3 ineligible (3 days)
    )
    assert summary["presentDays"] == 1.5
    assert summary["absentDays"] == 1.0
    assert summary["halfDays"] == 1.0
    assert summary["paidLeaveDays"] == 1.0
    assert summary["unpaidLeaveDays"] == 1.0
    assert summary["lopDaysFromAttendance"] == 2.5
    assert summary["ineligibleDays"] == 3
    assert summary["effectiveLopDays"] == 5.5  # max(1.0, 2.5) + 3 ineligible
    assert summary["warnings"] == []

    # Missing attendance triggers warning
    empty_summary = compute_attendance_summary(
        cutoff_start="2027-01-01",
        cutoff_end="2027-01-31",
        attendance_records=[],
        approved_leaves=[],
        holiday_dates=set(),
    )
    assert "NO_ATTENDANCE_RECORDS" in empty_summary["warnings"]


def test_missing_attendance_blocks_confirmation_until_recorded(payroll_client: TestClient):
    c = payroll_client
    hr1 = _login(c, "hr@p1.in")
    emp1 = _login(c, "emp1@p1.in")

    assert c.post(
        "/api/v1/payroll/salary-structures",
        headers=hr1,
        json={"employeeId": "EMP-P1", "annualCtc": 1200000, "effectiveFrom": "2026-01-01"},
    ).status_code == 201

    # Calculate February 2027 with NO attendance records (default policy requires attendance)
    run_res = c.post(
        "/api/v1/payroll/runs/calculate",
        headers=hr1,
        json={"payPeriod": "February 2027", "generatePayslips": True, "allowRecalculate": True},
    )
    assert run_res.status_code == 201, run_res.text
    run_data = run_res.json()["data"]
    run_id = run_data["id"]
    assert run_data["validationStatus"] == "Attendance Validation Pending"
    assert run_data["missingAttendanceCount"] == 1
    assert run_data["totalsAreProvisional"] is True
    assert run_data["canConfirm"] is False
    assert run_data["validatedGross"] is None
    assert run_data["validatedNet"] is None
    assert run_data["provisionalNet"] == run_data["totalNet"]
    initial_net = run_data["totalNet"]

    # Confirm / Submit for Approval MUST be blocked (HTTP 400) while attendance is missing
    blocked = c.patch(
        f"/api/v1/payroll/runs/{run_id}/status",
        headers=hr1,
        json={"status": "Pending Approval"},
    )
    assert blocked.status_code == 400
    assert "attendance records are missing" in blocked.json()["message"].lower()

    # Check in EMP-P1 via Attendance Desk API inside February 2027 cutoff
    from app.core.database import get_db
    from app.models.core import AttendanceRecord
    override = c.app.dependency_overrides[get_db]
    db_gen = override()
    db = next(db_gen)
    try:
        db.add_all([
            AttendanceRecord(id="ATT-FEB-1", employee_id="EMP-P1", work_date="2027-02-01", status="Present"),
            AttendanceRecord(id="ATT-FEB-2", employee_id="EMP-P1", work_date="2027-02-02", status="Absent"),
        ])
        db.commit()
    finally:
        db_gen.close()

    # Recalculate February 2027 -> now validated with 1 LOP day deducted from net salary
    recalc = c.post(
        "/api/v1/payroll/runs/calculate",
        headers=hr1,
        json={"payPeriod": "February 2027", "generatePayslips": True, "allowRecalculate": True},
    )
    assert recalc.status_code == 201, recalc.text
    rd = recalc.json()["data"]
    assert rd["validationStatus"] == "Validated"
    assert rd["missingAttendanceCount"] == 0
    assert rd["totalsAreProvisional"] is False
    assert rd["canConfirm"] is True
    assert rd["validatedNet"] == rd["totalNet"]
    assert rd["provisionalNet"] is None
    assert rd["totalLopDeduction"] > 0
    assert rd["totalNet"] < initial_net
    assert rd["items"][0]["attendance"]["presentDays"] == 1.0
    assert rd["items"][0]["attendance"]["absentDays"] == 1.0

    # Now Confirm Salary & Submit for Approval succeeds!
    ok_submit = c.patch(
        f"/api/v1/payroll/runs/{run_id}/status",
        headers=hr1,
        json={"status": "Pending Approval"},
    )
    assert ok_submit.status_code == 200, ok_submit.text


def test_super_admin_excluded_from_hr_directory_payroll_and_salary_structures(payroll_client: TestClient):
    c = payroll_client
    hr1 = _login(c, "hr@p1.in")

    # Seed a SUPER_ADMIN record inside ORG-P1 (mirrors real local DB SA-1001)
    from app.core.database import get_db
    from app.models.core import Employee, UserAccount
    override = c.app.dependency_overrides[get_db]
    db_gen = override()
    db = next(db_gen)
    try:
        db.add(Employee(
            id="SA-P1",
            name="Super Admin Platform",
            work_email="sa@p1.in",
            department="Platform",
            designation="Super Admin",
            role="SUPER_ADMIN",
            organization_id="ORG-P1",
            is_active=1,
        ))
        db.add(UserAccount(
            id="usr-SA-P1",
            employee_id="SA-P1",
            email="sa@p1.in",
            password_hash=hash_pbkdf2_password("Pass@123"),
            role="SUPER_ADMIN",
            is_locked=0,
        ))
        db.commit()
    finally:
        db_gen.close()

    # 1. HR Employee Directory excludes SUPER_ADMIN
    emps = c.get("/api/v1/employees", headers=hr1)
    assert emps.status_code == 200
    emp_ids = {e["id"] for e in emps.json()["data"]}
    assert "SA-P1" not in emp_ids
    assert "EMP-P1" in emp_ids

    # 2. Cannot assign a Salary Structure to SUPER_ADMIN
    sa_sal = c.post(
        "/api/v1/payroll/salary-structures",
        headers=hr1,
        json={"employeeId": "SA-P1", "annualCtc": 2400000, "effectiveFrom": "2026-01-01"},
    )
    assert sa_sal.status_code == 400
    assert "super admin" in sa_sal.json()["message"].lower()

    # 3. Valid employee payroll calculation excludes SUPER_ADMIN
    assert c.post(
        "/api/v1/payroll/salary-structures",
        headers=hr1,
        json={"employeeId": "EMP-P1", "annualCtc": 1200000, "effectiveFrom": "2026-01-01"},
    ).status_code == 201
    calc = c.post(
        "/api/v1/payroll/runs/calculate",
        headers=hr1,
        json={"payPeriod": "March 2027", "generatePayslips": False},
    )
    assert calc.status_code == 201, calc.text
    run_emp_ids = {it["employeeId"] for it in calc.json()["data"]["items"]}
    warn_emp_ids = {w["employeeId"] for w in calc.json()["warnings"]}
    assert "SA-P1" not in run_emp_ids
    assert "SA-P1" not in warn_emp_ids

    # 4. HR cannot access Super Admin platform routes
    assert c.get("/api/v1/platform/usage", headers=hr1).status_code == 403
