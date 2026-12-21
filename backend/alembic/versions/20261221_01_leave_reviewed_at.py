"""Add reviewed_at timestamp column to workforce.leave_requests.

Revision ID: 20261221_01_leave_reviewed_at
Revises: 20261218_01_remove_super_admin_role
Create Date: 2026-12-21
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "20261221_01_leave_reviewed_at"
down_revision = "20261218_01_remove_super_admin_role"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "leave_requests",
        sa.Column("reviewed_at", sa.Text(), nullable=True),
        schema="workforce",
    )


def downgrade() -> None:
    op.drop_column("leave_requests", "reviewed_at", schema="workforce")
