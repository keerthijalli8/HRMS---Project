"""Add license management, dynamic subscription plans, and payment verification tables.

Revision ID: 20261215_01
Revises: 20261211_02
Create Date: 2026-12-15
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "20261215_01"
down_revision = "20261211_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Extend subscription_plans
    with op.batch_alter_table("subscription_plans") as batch_op:
        batch_op.add_column(sa.Column("employee_limit", sa.Integer(), nullable=False, server_default="50"))
        batch_op.add_column(sa.Column("trial_days", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("display_order", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.add_column(sa.Column("archived_at", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("updated_at", sa.Text(), nullable=False, server_default=""))

    # Extend company_licenses
    with op.batch_alter_table("company_licenses") as batch_op:
        batch_op.add_column(sa.Column("assigned_admin_id", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("assigned_admin_email", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("assigned_admin_name", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("license_type", sa.Text(), nullable=False, server_default="Standard"))
        batch_op.add_column(sa.Column("allowed_employee_count", sa.Integer(), nullable=False, server_default="50"))
        batch_op.add_column(sa.Column("allowed_modules_json", sa.Text(), nullable=False, server_default="[]"))
        batch_op.add_column(sa.Column("validity_days", sa.Integer(), nullable=False, server_default="365"))
        batch_op.add_column(sa.Column("assignment_status", sa.Text(), nullable=False, server_default="Unassigned"))
        batch_op.add_column(sa.Column("subscription_status", sa.Text(), nullable=False, server_default="Pending"))
        batch_op.add_column(sa.Column("consumed_by_subscription_id", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("consumed_at", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("revoked_at", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("revoked_reason", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("created_by", sa.Text(), nullable=False, server_default="Super Admin"))
        batch_op.add_column(sa.Column("updated_at", sa.Text(), nullable=False, server_default=""))

    # Extend sa_invoices
    with op.batch_alter_table("sa_invoices") as batch_op:
        batch_op.add_column(sa.Column("subscription_id", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("license_id", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("organization_id", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("billing_cycle", sa.Text(), nullable=False, server_default="Monthly"))

    # Create organization_subscriptions
    op.create_table(
        "organization_subscriptions",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("organization_id", sa.Text(), nullable=True),
        sa.Column("tenant_id", sa.Text(), nullable=True),
        sa.Column("company", sa.Text(), nullable=False),
        sa.Column("admin_user_id", sa.Text(), nullable=False),
        sa.Column("admin_email", sa.Text(), nullable=False, server_default=""),
        sa.Column("plan_id", sa.Text(), sa.ForeignKey("subscription_plans.id"), nullable=False),
        sa.Column("plan_name", sa.Text(), nullable=False),
        sa.Column("billing_cycle", sa.Text(), nullable=False, server_default="Monthly"),
        sa.Column("unit_price", sa.Float(), nullable=False, server_default="0"),
        sa.Column("tax_amount", sa.Float(), nullable=False, server_default="0"),
        sa.Column("total_amount", sa.Float(), nullable=False, server_default="0"),
        sa.Column("currency", sa.Text(), nullable=False, server_default="INR"),
        sa.Column("employee_limit", sa.Integer(), nullable=False, server_default="50"),
        sa.Column("modules_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("features_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("license_id", sa.Text(), sa.ForeignKey("company_licenses.id"), nullable=False),
        sa.Column("license_key_masked", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False, server_default="Pending"),
        sa.Column("payment_status", sa.Text(), nullable=False, server_default="Pending"),
        sa.Column("start_date", sa.Text(), nullable=True),
        sa.Column("expiry_date", sa.Text(), nullable=True),
        sa.Column("next_renewal_date", sa.Text(), nullable=True),
        sa.Column("invoice_id", sa.Text(), nullable=True),
        sa.Column("updated_at", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.Text(), nullable=False, server_default=""),
    )
    op.create_index("idx_org_subs_org_status", "organization_subscriptions", ["organization_id", "status"])
    op.create_index("idx_org_subs_admin_status", "organization_subscriptions", ["admin_user_id", "status"])

    # Create subscription_payments
    op.create_table(
        "subscription_payments",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column(
            "subscription_id",
            sa.Text(),
            sa.ForeignKey("organization_subscriptions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("organization_id", sa.Text(), nullable=True),
        sa.Column("company", sa.Text(), nullable=False),
        sa.Column("license_id", sa.Text(), nullable=False),
        sa.Column("plan_id", sa.Text(), nullable=False),
        sa.Column("plan_name", sa.Text(), nullable=False),
        sa.Column("billing_cycle", sa.Text(), nullable=False, server_default="Monthly"),
        sa.Column("subtotal_amount", sa.Float(), nullable=False, server_default="0"),
        sa.Column("tax_amount", sa.Float(), nullable=False, server_default="0"),
        sa.Column("amount", sa.Float(), nullable=False, server_default="0"),
        sa.Column("currency", sa.Text(), nullable=False, server_default="INR"),
        sa.Column("gateway", sa.Text(), nullable=False, server_default="unconfigured"),
        sa.Column("gateway_order_id", sa.Text(), unique=True, nullable=True),
        sa.Column("gateway_payment_id", sa.Text(), unique=True, nullable=True),
        sa.Column("status", sa.Text(), nullable=False, server_default="Pending"),
        sa.Column("failure_reason", sa.Text(), nullable=True),
        sa.Column("invoice_id", sa.Text(), nullable=True),
        sa.Column("verified_at", sa.Text(), nullable=True),
        sa.Column("created_by", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.Text(), nullable=False, server_default=""),
    )
    op.create_index("idx_sub_payments_sub_id", "subscription_payments", ["subscription_id"])


def downgrade() -> None:
    op.drop_index("idx_sub_payments_sub_id", table_name="subscription_payments")
    op.drop_table("subscription_payments")
    op.drop_index("idx_org_subs_admin_status", table_name="organization_subscriptions")
    op.drop_index("idx_org_subs_org_status", table_name="organization_subscriptions")
    op.drop_table("organization_subscriptions")

    with op.batch_alter_table("sa_invoices") as batch_op:
        batch_op.drop_column("billing_cycle")
        batch_op.drop_column("organization_id")
        batch_op.drop_column("license_id")
        batch_op.drop_column("subscription_id")

    with op.batch_alter_table("company_licenses") as batch_op:
        for col in [
            "updated_at",
            "created_by",
            "revoked_reason",
            "revoked_at",
            "consumed_at",
            "consumed_by_subscription_id",
            "subscription_status",
            "assignment_status",
            "validity_days",
            "allowed_modules_json",
            "allowed_employee_count",
            "license_type",
            "assigned_admin_name",
            "assigned_admin_email",
            "assigned_admin_id",
        ]:
            batch_op.drop_column(col)

    with op.batch_alter_table("subscription_plans") as batch_op:
        for col in ["updated_at", "archived_at", "is_archived", "display_order", "trial_days", "employee_limit"]:
            batch_op.drop_column(col)
