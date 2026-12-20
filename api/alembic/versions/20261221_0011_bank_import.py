"""bank CSV import: source on contracts and income_sources, import_batches (idempotency)

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-21

`source` on expenses and income_entries (and the Transactions indexes) came with revision 0010
(HEM-036). This revision is additive on top of it: the same column definition and
`ck_<table>_source` constraint name, for the two tables that 0010 does not cover.
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

S = "app"
_TABLES = ("contracts", "income_sources")


def upgrade() -> None:
    for table in _TABLES:
        op.add_column(
            table,
            sa.Column("source", sa.Text(), server_default="manual", nullable=False),
            schema=S,
        )
        op.create_check_constraint(
            f"ck_{table}_source", table, "source IN ('manual', 'import')", schema=S
        )

    op.create_table(
        "import_batches",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("space_id", sa.Uuid(), sa.ForeignKey(f"{S}.spaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("import_id", sa.Uuid(), nullable=False),
        sa.Column("created_by", sa.Uuid(), sa.ForeignKey(f"{S}.users.id"), nullable=False),
        # Counts and created ids only. Never file content, descriptions or amounts.
        sa.Column("result", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("space_id", "import_id", name="uq_import_batches_space_id_import_id"),
        schema=S,
    )


def downgrade() -> None:
    op.drop_table("import_batches", schema=S)
    for table in reversed(_TABLES):
        op.drop_constraint(f"ck_{table}_source", table, schema=S, type_="check")
        op.drop_column(table, "source", schema=S)
