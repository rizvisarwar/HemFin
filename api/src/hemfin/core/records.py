"""Where a finance record came from. Shared by expenses, income, contracts and income sources."""

import enum


class RecordSource(enum.StrEnum):
    manual = "manual"
    imported = "import"
