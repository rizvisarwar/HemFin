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
    fingerprint: str = Field(
        description="Opaque hash of the exact file text. Send it back unchanged on commit."
    )
    kind: RowKind
    category_id: UUID
    report_category: str = Field(
        description="Key from the closed report list (design spec 11.6), for example `groceries`."
    )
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


class PlaceTotal(BaseModel):
    name: str = Field(description="Cleaned merchant name.")
    count: int
    total: MoneyBase


class ReportCategory(BaseModel):
    key: str = Field(description="From the closed report list (design spec 11.6).")
    name: str
    count: int
    total: MoneyBase
    share: str = Field(description='Share of the column total as a fraction, e.g. "0.2200".')
    items: list[PlaceTotal] = Field(description="Biggest places first, at most 10.")
    items_truncated: bool
    more_items: int = Field(description="Places not shown in `items`.")


class ReportColumn(BaseModel):
    count: int
    total: MoneyBase
    categories: list[ReportCategory] = Field(description="Biggest first.")


class ReportCounts(BaseModel):
    transactions: int
    expenses: int
    earnings: int


class ReportWarning(BaseModel):
    code: str = Field(description="For example `sheet_chosen`.")


class Report(BaseModel):
    """Earnings and expenses grouped by category, for the report screen. Positive amounts in
    the file are earnings, negative are expenses. Built from the rows that are not already in
    the space. The browser never sums money."""

    period: MonthsCovered
    counts: ReportCounts
    earnings: ReportColumn
    expenses: ReportColumn
    warnings: list[ReportWarning]


class AnalyzeOut(BaseModel):
    import_id: UUID = Field(description="Send this back on commit; commit is idempotent per id.")
    summary: Summary
    categories: list[CategoryOut] = Field(description="The categories rows may be moved to.")
    proposed_contracts: list[ProposedContract]
    proposed_income_sources: list[ProposedIncomeSource]
    rows: list[AnalyzedRow] = Field(description="Newest first.")
    skipped: list[SkippedRow]
    report: Report


# ---- commit ----


class CommitRow(AmountIn):
    """An analysed row as the browser held it. The server re-validates every field."""

    row_id: RowId
    date: CalendarDate
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)]
    original_description: Annotated[str, StringConstraints(max_length=200)]
    # From the analysed row, unchanged. Stored for the duplicate check on a later upload.
    fingerprint: Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")] | None = None
    kind: RowKind
    category_id: UUID
    # The row's report category key. When it has no close seeded category and the row sits in
    # the kind's "Other" (not changed by the user), the record gets a category of that name.
    report_category: str | None = Field(default=None, max_length=40)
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
