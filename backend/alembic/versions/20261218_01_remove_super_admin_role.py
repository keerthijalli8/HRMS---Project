"""Remove SUPER_ADMIN role by non-destructively migrating legacy rows to ADMIN.

Revision ID: 20261218_01
Revises: 20261215_01
Create Date: 2026-12-18
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "20261218_01"
down_revision = "20261215_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    bind.execute(
        sa.text(
            "UPDATE employees SET role = 'ADMIN' WHERE UPPER(TRIM(role)) IN ('SUPER_ADMIN', 'SUPER ADMIN', 'SUPERADMIN')"
        )
    )
    bind.execute(
        sa.text(
            "UPDATE user_accounts SET role = 'ADMIN' WHERE UPPER(TRIM(role)) IN ('SUPER_ADMIN', 'SUPER ADMIN', 'SUPERADMIN')"
        )
    )


def downgrade() -> None:
    # Non-destructive migration: company data and ADMIN roles are preserved.
    pass
