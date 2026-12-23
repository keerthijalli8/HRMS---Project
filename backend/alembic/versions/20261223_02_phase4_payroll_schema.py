"""Phase 4: Complete HR Payroll schema (salary structures, payroll items, lifecycle, bonuses, benefits, reimbursements).

Revision ID: 20261223_02
Revises: 20261223_01
Create Date: 2026-12-23
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "20261223_02"
down_revision = "20261223_01"
branch_labels = None
depends_on = None

SCHEMA = "payroll"


def upgrade() -> None:
    # 1. Extend payroll.payroll_runs with tenant & lifecycle columns
    run_cols = [
        ("tenant_id", sa.Text(), True, None),
        ("organization_id", sa.Text(), True, None),
        ("total_employer_contributions", sa.Numeric(14, 2), False, "0"),
        ("policy_json", sa.Text(), False, "'{}'"),
        ("created_by", sa.Text(), True, None),
        ("updated_by", sa.Text(), True, None),
        ("submitted_by", sa.Text(), True, None),
        ("submitted_at", sa.Text(), True, None),
        ("approved_by", sa.Text(), True, None),
        ("approved_at", sa.Text(), True, None),
        ("approval_comment", sa.Text(), True, None),
        ("rejected_by", sa.Text(), True, None),
        ("rejected_at", sa.Text(), True, None),
        ("rejection_reason", sa.Text(), True, None),
        ("locked_by", sa.Text(), True, None),
        ("locked_at", sa.Text(), True, None),
        ("unlocked_by", sa.Text(), True, None),
        ("unlocked_at", sa.Text(), True, None),
        ("unlock_reason", sa.Text(), True, None),
        ("paid_by", sa.Text(), True, None),
        ("paid_at", sa.Text(), True, None),
        ("updated_at", sa.Text(), True, None),
    ]
    for name, typ, nullable, default in run_cols:
        kwargs = {"nullable": nullable}
        if default is not None:
            kwargs["server_default"] = sa.text(default)
        op.add_column("payroll_runs", sa.Column(name, typ, **kwargs), schema=SCHEMA)
    op.create_index("idx_payroll_runs_tenant_period", "payroll_runs", ["tenant_id", "pay_period"], schema=SCHEMA)

    # 2. Extend payroll.payslips
    op.add_column("payslips", sa.Column("tenant_id", sa.Text(), nullable=True), schema=SCHEMA)
    op.add_column("payslips", sa.Column("salary_structure_id", sa.Text(), nullable=True), schema=SCHEMA)
    op.create_index("idx_payslips_tenant_id", "payslips", ["tenant_id"], schema=SCHEMA)

    # 3. Extend payroll.lop_records
    op.add_column("lop_records", sa.Column("daily_rate", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")), schema=SCHEMA)
    op.add_column("lop_records", sa.Column("reviewed_comment", sa.Text(), nullable=True), schema=SCHEMA)
    op.add_column("lop_records", sa.Column("approved_at", sa.Text(), nullable=True), schema=SCHEMA)
    op.add_column("lop_records", sa.Column("updated_at", sa.Text(), nullable=True), schema=SCHEMA)

    # 4. payroll.salary_structures
    op.create_table(
        "salary_structures",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("tenant_id", sa.Text(), nullable=False),
        sa.Column("organization_id", sa.Text(), nullable=True),
        sa.Column("employee_id", sa.Text(), nullable=False),
        sa.Column("department", sa.Text(), nullable=True),
        sa.Column("location", sa.Text(), nullable=True),
        sa.Column("grade", sa.Text(), nullable=True),
        sa.Column("effective_from", sa.Text(), nullable=False),
        sa.Column("effective_to", sa.Text(), nullable=True),
        sa.Column("annual_ctc", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("monthly_ctc", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("basic_salary", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("hra", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("da", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("special_allowance", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("conveyance_allowance", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("medical_allowance", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("other_allowances", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("gross_salary", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("employee_pf", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("employer_pf", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("gratuity", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("insurance", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("professional_tax", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("tds", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("other_deductions", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("net_salary", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("pf_applicable", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("pt_applicable", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("pf_on_actual", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("status", sa.Text(), nullable=False, server_default=sa.text("'Active'")),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_by", sa.Text(), nullable=True),
        sa.Column("updated_by", sa.Text(), nullable=True),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.Text(), nullable=False),
        schema=SCHEMA,
    )
    op.create_index("idx_salary_struct_tenant_emp", "salary_structures", ["tenant_id", "employee_id"], schema=SCHEMA)
    op.create_index("idx_salary_struct_emp_status", "salary_structures", ["employee_id", "status"], schema=SCHEMA)

    # 5. payroll.payroll_run_items
    op.create_table(
        "payroll_run_items",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column(
            "payroll_run_id",
            sa.Text(),
            sa.ForeignKey(f"{SCHEMA}.payroll_runs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("tenant_id", sa.Text(), nullable=False),
        sa.Column("employee_id", sa.Text(), nullable=False),
        sa.Column("employee_name", sa.Text(), nullable=True),
        sa.Column("department", sa.Text(), nullable=True),
        sa.Column("salary_structure_id", sa.Text(), nullable=True),
        sa.Column("basic_salary", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("hra", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("da", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("special_allowance", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("conveyance_allowance", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("medical_allowance", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("other_allowances", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("gross_salary", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("lop_days", sa.Numeric(8, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("lop_deduction", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("bonus_amount", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("benefit_amount", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("reimbursement_amount", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("employee_pf", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("employer_pf", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("gratuity", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("insurance", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("professional_tax", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("tds", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("other_deductions", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("total_deductions", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("employer_contributions", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("net_salary", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("breakdown_json", sa.Text(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column("warnings_json", sa.Text(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("status", sa.Text(), nullable=False, server_default=sa.text("'Calculated'")),
        sa.Column("created_at", sa.Text(), nullable=False),
        schema=SCHEMA,
    )
    op.create_index("idx_payroll_run_items_run_emp", "payroll_run_items", ["payroll_run_id", "employee_id"], schema=SCHEMA)

    # 6. payroll.employee_benefit_assignments
    op.create_table(
        "employee_benefit_assignments",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("tenant_id", sa.Text(), nullable=False),
        sa.Column("employee_id", sa.Text(), nullable=False),
        sa.Column("benefit_key", sa.Text(), nullable=False),
        sa.Column("benefit_name", sa.Text(), nullable=False),
        sa.Column("category", sa.Text(), nullable=False, server_default=sa.text("'Benefit'")),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("is_taxable", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("effective_from", sa.Text(), nullable=False),
        sa.Column("effective_to", sa.Text(), nullable=True),
        sa.Column("status", sa.Text(), nullable=False, server_default=sa.text("'Active'")),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("assigned_by", sa.Text(), nullable=True),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.Text(), nullable=False),
        schema=SCHEMA,
    )
    op.create_index("idx_emp_benefit_tenant_emp", "employee_benefit_assignments", ["tenant_id", "employee_id"], schema=SCHEMA)

    # 7. payroll.bonus_batches & payroll.bonus_items
    op.create_table(
        "bonus_batches",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("tenant_id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("bonus_type", sa.Text(), nullable=False, server_default=sa.text("'Performance'")),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("pay_cycle", sa.Text(), nullable=False),
        sa.Column("amount_mode", sa.Text(), nullable=False, server_default=sa.text("'fixed'")),
        sa.Column("fixed_amount", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("payment_timing", sa.Text(), nullable=False, server_default=sa.text("'payroll'")),
        sa.Column("payment_date", sa.Text(), nullable=True),
        sa.Column("total_amount", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("total_tds", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("total_net", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("status", sa.Text(), nullable=False, server_default=sa.text("'Draft'")),
        sa.Column("payroll_run_id", sa.Text(), nullable=True),
        sa.Column("created_by", sa.Text(), nullable=True),
        sa.Column("reviewed_by", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.Text(), nullable=True),
        sa.Column("review_comment", sa.Text(), nullable=True),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.Text(), nullable=False),
        schema=SCHEMA,
    )
    op.create_index("idx_bonus_batches_tenant_cycle", "bonus_batches", ["tenant_id", "pay_cycle"], schema=SCHEMA)

    op.create_table(
        "bonus_items",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column(
            "batch_id",
            sa.Text(),
            sa.ForeignKey(f"{SCHEMA}.bonus_batches.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("tenant_id", sa.Text(), nullable=False),
        sa.Column("employee_id", sa.Text(), nullable=False),
        sa.Column("employee_name", sa.Text(), nullable=True),
        sa.Column("department", sa.Text(), nullable=True),
        sa.Column("basic_amount", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("tds_amount", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("net_amount", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("created_at", sa.Text(), nullable=False),
        schema=SCHEMA,
    )
    op.create_index("idx_bonus_items_batch_emp", "bonus_items", ["batch_id", "employee_id"], schema=SCHEMA)

    # 8. payroll.reimbursements & payroll.reimbursement_attachments
    op.create_table(
        "reimbursements",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("tenant_id", sa.Text(), nullable=False),
        sa.Column("employee_id", sa.Text(), nullable=False),
        sa.Column("employee_name", sa.Text(), nullable=True),
        sa.Column("department", sa.Text(), nullable=True),
        sa.Column("category", sa.Text(), nullable=False, server_default=sa.text("'General'")),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("expense_date", sa.Text(), nullable=False),
        sa.Column("pay_period", sa.Text(), nullable=True),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("currency", sa.Text(), nullable=False, server_default=sa.text("'INR'")),
        sa.Column("status", sa.Text(), nullable=False, server_default=sa.text("'Pending HR'")),
        sa.Column("include_in_payroll", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("payroll_run_id", sa.Text(), nullable=True),
        sa.Column("manager_reviewed_by", sa.Text(), nullable=True),
        sa.Column("manager_reviewed_at", sa.Text(), nullable=True),
        sa.Column("hr_reviewed_by", sa.Text(), nullable=True),
        sa.Column("hr_reviewed_at", sa.Text(), nullable=True),
        sa.Column("rejection_reason", sa.Text(), nullable=True),
        sa.Column("paid_at", sa.Text(), nullable=True),
        sa.Column("payment_reference", sa.Text(), nullable=True),
        sa.Column("created_by", sa.Text(), nullable=True),
        sa.Column("updated_by", sa.Text(), nullable=True),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.Text(), nullable=False),
        schema=SCHEMA,
    )
    op.create_index("idx_reimb_tenant_emp", "reimbursements", ["tenant_id", "employee_id"], schema=SCHEMA)

    op.create_table(
        "reimbursement_attachments",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column(
            "reimbursement_id",
            sa.Text(),
            sa.ForeignKey(f"{SCHEMA}.reimbursements.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("tenant_id", sa.Text(), nullable=False),
        sa.Column("file_name", sa.Text(), nullable=False),
        sa.Column("mime_type", sa.Text(), nullable=True),
        sa.Column("file_size", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("data_base64", sa.Text(), nullable=True),
        sa.Column("uploaded_by", sa.Text(), nullable=True),
        sa.Column("created_at", sa.Text(), nullable=False),
        schema=SCHEMA,
    )
    op.create_index("idx_reimb_att_reimb_id", "reimbursement_attachments", ["reimbursement_id"], schema=SCHEMA)


def downgrade() -> None:
    op.drop_index("idx_reimb_att_reimb_id", table_name="reimbursement_attachments", schema=SCHEMA)
    op.drop_table("reimbursement_attachments", schema=SCHEMA)
    op.drop_index("idx_reimb_tenant_emp", table_name="reimbursements", schema=SCHEMA)
    op.drop_table("reimbursements", schema=SCHEMA)
    op.drop_index("idx_bonus_items_batch_emp", table_name="bonus_items", schema=SCHEMA)
    op.drop_table("bonus_items", schema=SCHEMA)
    op.drop_index("idx_bonus_batches_tenant_cycle", table_name="bonus_batches", schema=SCHEMA)
    op.drop_table("bonus_batches", schema=SCHEMA)
    op.drop_index("idx_emp_benefit_tenant_emp", table_name="employee_benefit_assignments", schema=SCHEMA)
    op.drop_table("employee_benefit_assignments", schema=SCHEMA)
    op.drop_index("idx_payroll_run_items_run_emp", table_name="payroll_run_items", schema=SCHEMA)
    op.drop_table("payroll_run_items", schema=SCHEMA)
    op.drop_index("idx_salary_struct_emp_status", table_name="salary_structures", schema=SCHEMA)
    op.drop_index("idx_salary_struct_tenant_emp", table_name="salary_structures", schema=SCHEMA)
    op.drop_table("salary_structures", schema=SCHEMA)

    for col in ("updated_at", "approved_at", "reviewed_comment", "daily_rate"):
        op.drop_column("lop_records", col, schema=SCHEMA)

    op.drop_index("idx_payslips_tenant_id", table_name="payslips", schema=SCHEMA)
    op.drop_column("payslips", "salary_structure_id", schema=SCHEMA)
    op.drop_column("payslips", "tenant_id", schema=SCHEMA)

    op.drop_index("idx_payroll_runs_tenant_period", table_name="payroll_runs", schema=SCHEMA)
    for col in (
        "updated_at", "paid_at", "paid_by", "unlock_reason", "unlocked_at", "unlocked_by",
        "locked_at", "locked_by", "rejection_reason", "rejected_at", "rejected_by",
        "approval_comment", "approved_at", "approved_by", "submitted_at", "submitted_by",
        "updated_by", "created_by", "policy_json", "total_employer_contributions",
        "organization_id", "tenant_id",
    ):
        op.drop_column("payroll_runs", col, schema=SCHEMA)
