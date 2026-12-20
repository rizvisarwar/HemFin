"""source on expenses and income entries, indexes for the merged Transactions list

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-20

`source` is `manual` (typed in) or `import` (created from a bank file, HEM-029). Existing rows are
manual. The two composite indexes match the Transactions order (date, created_at, id, all
descending) so each side of the merge is an index scan that stops at the page size.
"""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

S = "app"

# (table, date column)
_TABLES = (("expenses", "spent_on"), ("income_entries", "received_on"))


def upgrade() -> None:
    for table, day in _TABLES:
        op.add_column(
            table,
            sa.Column("source", sa.Text(), server_default="manual", nullable=False),
            schema=S,
        )
        op.create_check_constraint(
            f"ck_{table}_source", table, "source IN ('manual', 'import')", schema=S
        )
        op.create_index(
            f"ix_{table}_space_id_{day}_created_at",
            table,
            [
                "space_id",
                sa.text(f"{day} DESC"),
                sa.text("created_at DESC"),
                sa.text("id DESC"),
            ],
            schema=S,
        )


def downgrade() -> None:
    for table, day in _TABLES:
        op.drop_index(f"ix_{table}_space_id_{day}_created_at", table_name=table, schema=S)
        op.drop_constraint(f"ck_{table}_source", table, schema=S, type_="check")
        op.drop_column(table, "source", schema=S)
