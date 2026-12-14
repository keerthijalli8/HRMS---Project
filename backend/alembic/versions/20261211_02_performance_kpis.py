"""Create persistent, employee-scoped performance KPI records.

Revision ID: 20261211_02
Revises: 20261211_01
Create Date: 2026-12-11
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "20261211_02"
down_revision = "20261211_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "performance_kpis",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column(
            "employee_id",
            sa.Text(),
            sa.ForeignKey("core.employees.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("target_value", sa.Float(), nullable=False),
        sa.Column("actual_value", sa.Float(), nullable=False, server_default="0"),
        sa.Column("unit", sa.Text(), nullable=False, server_default=""),
        sa.Column("evaluation_period", sa.Text(), nullable=False),
        sa.Column("due_date", sa.Text(), nullable=False),
        sa.Column(
            "created_by",
            sa.Text(),
            sa.ForeignKey("core.employees.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.Text(), nullable=False),
        sa.CheckConstraint("target_value > 0", name="ck_performance_kpis_target_positive"),
        sa.CheckConstraint("actual_value >= 0", name="ck_performance_kpis_actual_nonnegative"),
        schema="talent",
    )
    op.create_index(
        "idx_performance_kpis_employee_period",
        "performance_kpis",
        ["employee_id", "evaluation_period"],
        schema="talent",
    )


def downgrade() -> None:
    op.drop_index(
        "idx_performance_kpis_employee_period",
        table_name="performance_kpis",
        schema="talent",
    )
    op.drop_table("performance_kpis", schema="talent")
