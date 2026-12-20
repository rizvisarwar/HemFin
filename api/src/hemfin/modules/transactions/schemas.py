import enum
from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel

from hemfin.core.money import MoneyBase


class TransactionKind(enum.StrEnum):
    expense = "expense"
    income = "income"


class TransactionSource(enum.StrEnum):
    manual = "manual"
    import_ = "import"


class TransactionCategory(BaseModel):
    """An expense's category. An income entry has none: `id` is null and `name` is its source."""

    id: UUID | None
    name: str


class TransactionOut(MoneyBase):
    """One expense or income entry. `amount` and `currency` come from `MoneyBase`.

    Carries every field the edit dialogs need, so the UI opens them without another request.
    `merchant` and `contract_id` are expense only; `income_source_id` is income only.
    """

    id: UUID
    kind: TransactionKind
    date: date  # spent_on for an expense, received_on for income
    description: str | None
    merchant: str | None
    category: TransactionCategory | None
    source: TransactionSource
    contract_id: UUID | None
    income_source_id: UUID | None
    member_user_id: UUID | None
    created_at: datetime
