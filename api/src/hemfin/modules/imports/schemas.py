import enum
from datetime import date
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from hemfin.core.money import CURRENCY, AmountIn, MoneyBase
from hemfin.modules.categories.schemas import CategoryOut
from hemfin.modules.contracts.schedule import Frequency
from hemfin.modules.contracts.schemas import CalendarDate, Day
from hemfin.modules.income.models import IncomeFrequency, IncomeType

MAX_ROWS = 5000
ROW_ID_PATTERN = r"^r\d{1,7}$"
RowId = Annotated[str, StringConstraints(pattern=ROW_ID_PATTERN)]
ProposalId = Annotated[str, StringConstraints(pattern=r"^[cs]_[0-9a-f]{12}$")]


class RowKind(enum.StrEnum):
    expense = "expense"
    income = "income"


class RowFlag(enum.StrEnum):
    unknown_category = "unknown_category"
    possible_duplicate = "possible_duplicate"
    possible_transfer = "possible_transfer"


class SkipReason(enum.StrEnum):
    duplicate_existing = "duplicate_existing"
    zero_amount = "zero_amount"
    unreadable_row = "unreadable_row"
    other_currency = "other_currency"


# ---- analyse response ----


class AnalyzedRow(MoneyBase):
    row_id: str
    date: Day
    description: str  # the cleaned merchant name
    original_description: str  # masked like the AI input: digit runs, IBANs, emails
    kind: RowKind
    category_id: UUID
    flags: list[RowFlag]
    included_by_default: bool


class SkippedRow(BaseModel):
    row_number: int  # the file's line number, as a spreadsheet counts rows
    reason_code: SkipReason


class MonthsCovered(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    count: int
    from_: str | None = Field(alias="from", description="YYYY-MM")
    to: str | None = Field(description="YYYY-MM")


class KindTotal(BaseModel):
    count: int
    total: MoneyBase


class CategoryTotal(BaseModel):
    id: UUID
    name: str
    count: int
    total: MoneyBase
    share: str = Field(description='Share of all expenses as a fraction, for example "0.1912".')


class Summary(BaseModel):
    """Totals for the whole file (skipped rows excluded). The browser never sums money."""

    months_covered: MonthsCovered
    expenses: KindTotal
    income: KindTotal
    categories: list[CategoryTotal]


class ProposedContract(BaseModel):
    proposal_id: str
    name: str
    amount: MoneyBase
    frequency: Frequency
    occurrences: int
    first_date: date
    last_date: date
    next_date: date
    category_id: UUID


class ProposedIncomeSource(BaseModel):
    proposal_id: str
    name: str
    amount: MoneyBase
    frequency: IncomeFrequency
    type: IncomeType
    occurrences: int
    first_date: date
    last_date: date


class AnalyzeOut(BaseModel):
    import_id: UUID = Field(description="Send this back on commit; commit is idempotent per id.")
    summary: Summary
    categories: list[CategoryOut] = Field(description="The categories rows may be moved to.")
    proposed_contracts: list[ProposedContract]
    proposed_income_sources: list[ProposedIncomeSource]
    rows: list[AnalyzedRow] = Field(description="Newest first.")
    skipped: list[SkippedRow]


# ---- commit ----


class CommitRow(AmountIn):
    """An analysed row as the browser held it. The server re-validates every field."""

    row_id: RowId
    date: CalendarDate
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)]
    original_description: Annotated[str, StringConstraints(max_length=200)]
    kind: RowKind
    category_id: UUID
    currency: str = CURRENCY
    flags: list[RowFlag] = []

    @field_validator("currency")
    @classmethod
    def _sek_only(cls, v: str) -> str:
        if v != CURRENCY:
            raise ValueError("Only SEK is supported.")
        return v


class CategoryOverride(BaseModel):
    row_id: RowId
    category_id: UUID


class CommitIn(BaseModel):
    import_id: UUID
    row_ids: list[RowId] = Field(max_length=MAX_ROWS, description="Rows to import.")
    category_overrides: list[CategoryOverride] = Field(default=[], max_length=MAX_ROWS)
    accepted_proposals: list[ProposalId] = Field(default=[], max_length=500)
    rows: list[CommitRow] = Field(max_length=MAX_ROWS, description="The analysed rows.")


class CreatedCounts(BaseModel):
    expenses: int
    income_entries: int
    contracts: int
    income_sources: int


class CreatedIds(BaseModel):
    expenses: list[UUID]
    income_entries: list[UUID]
    contracts: list[UUID]
    income_sources: list[UUID]


class CommitOut(BaseModel):
    import_id: UUID
    created: CreatedCounts
    created_ids: CreatedIds
