"""import_fingerprint on expenses and income_entries (exact duplicate check, HEM-029)

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-21

The duplicate check compares the exact text of a bank line. Stored descriptions are masked, so
an import also keeps a salted hash of the exact (unmasked) text. Null for manual records, which
are compared by their stored description. No new index: the (space_id, date) indexes from 0010
bound the lookup.
"""

import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None

S = "app"
_TABLES = ("expenses", "income_entries")


def upgrade() -> None:
    for table in _TABLES:
        op.add_column(table, sa.Column("import_fingerprint", sa.Text(), nullable=True), schema=S)


def downgrade() -> None:
    for table in _TABLES:
        op.drop_column(table, "import_fingerprint", schema=S)
