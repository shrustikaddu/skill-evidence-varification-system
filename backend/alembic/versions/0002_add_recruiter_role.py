"""Add recruiter role and user organization column

Revision ID: 0002_add_recruiter_role
Revises: 0001_initial_schema
Create Date: 2026-12-06 11:25:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_add_recruiter_role"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # ALTER TYPE ADD VALUE cannot execute inside a transaction block in older PostgreSQL versions;
    # autocommit_block handles Neon PostgreSQL cleanly.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE user_role_enum ADD VALUE IF NOT EXISTS 'recruiter'")

    op.add_column("users", sa.Column("organization", sa.String(length=160), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "organization")
