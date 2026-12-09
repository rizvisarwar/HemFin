"""The file layout the AI (or the heuristics) works out, validated against a strict schema.

The model only ever proposes a `Layout`. The server validates it here and then parses every row
deterministically with it, so the model never sees the full file and never does arithmetic.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator

DateFormat = Literal[
    "%Y-%m-%d",
    "%d/%m/%Y",
    "%m/%d/%Y",
    "%d.%m.%Y",
    "%d-%m-%Y",
    "%Y/%m/%d",
    "%Y%m%d",
    "%d/%m/%y",
    "%d.%m.%y",
    "%y-%m-%d",
]
DATE_FORMATS: tuple[str, ...] = DateFormat.__args__  # type: ignore[attr-defined]

MAX_COLUMNS = 64
MAX_HEADER_ROW = 20

ColIdx = Annotated[StrictInt, Field(ge=0, lt=MAX_COLUMNS)]


class Layout(BaseModel):
    """Column indexes are 0-based, counted in the cells of one row split by `delimiter`.
    `header_row` is the 0-based index among the non-empty lines (null: the file has no header)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    delimiter: Literal[",", ";", "\t", "|"]
    header_row: Annotated[StrictInt, Field(ge=0, le=MAX_HEADER_ROW)] | None
    date_format: DateFormat
    decimal_separator: Literal[".", ","]
    thousands_separator: Literal["", " ", ".", ",", "'"]
    date_column: ColIdx
    description_column: ColIdx
    # Either one signed amount column, or a debit and a credit column.
    amount_column: ColIdx | None = None
    debit_column: ColIdx | None = None
    credit_column: ColIdx | None = None
    currency_column: ColIdx | None = None
    balance_column: ColIdx | None = None
    sign_convention: Literal["negative_is_expense", "positive_is_expense"]
    confidence: Annotated[float, Field(ge=0, le=1)]

    @model_validator(mode="after")
    def _consistent(self) -> "Layout":
        single = self.amount_column is not None
        split = self.debit_column is not None or self.credit_column is not None
        if single == split:
            raise ValueError("Give either amount_column, or debit_column and credit_column.")
        if split and (self.debit_column is None or self.credit_column is None):
            raise ValueError("debit_column and credit_column must both be set.")
        if self.decimal_separator == self.thousands_separator:
            raise ValueError("decimal_separator and thousands_separator must differ.")
        used = [
            c
            for c in (
                self.date_column,
                self.description_column,
                self.amount_column,
                self.debit_column,
                self.credit_column,
                self.currency_column,
                self.balance_column,
            )
            if c is not None
        ]
        if len(used) != len(set(used)):
            raise ValueError("Each column role needs its own column.")
        return self

    def max_column(self) -> int:
        cols = [
            c
            for c in (
                self.date_column,
                self.description_column,
                self.amount_column,
                self.debit_column,
                self.credit_column,
                self.currency_column,
            )
            if c is not None
        ]
        return max(cols)
