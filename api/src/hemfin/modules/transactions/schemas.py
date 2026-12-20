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
    id: UUID
    name: str


class TransactionIncomeSource(BaseModel):
    id: UUID
    name: str


class TransactionOut(MoneyBase):
    """One expense or income entry. `amount` and `currency` come from `MoneyBase`.

    Carries every field the edit dialogs need, so the UI opens them without another request.
    Expense only: `category` (always set), `merchant`, `contract_id`. Income only:
    `income_source` (null for an entry with no source). The fields of the other kind are null.
    """

    id: UUID
    kind: TransactionKind
    date: date  # spent_on for an expense, received_on for income
    description: str | None
    merchant: str | None
    category: TransactionCategory | None
    source: TransactionSource
    contract_id: UUID | None
    income_source: TransactionIncomeSource | None
    member_user_id: UUID | None
    created_at: datetime
