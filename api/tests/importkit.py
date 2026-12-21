"""Test helpers for the bank import: a fake analyzer and synthetic CSV text. No network, no key.

Every merchant, amount and name below is invented. Never put real bank data in a fixture.
"""

from collections.abc import Callable
from typing import Any

from hemfin.modules.imports.analyzer import AnalyzerUnavailable, CategoryOption

GOOD_LAYOUT: dict[str, Any] = {
    "delimiter": ";",
    "header_row": 0,
    "date_format": "%Y-%m-%d",
    "decimal_separator": ",",
    "thousands_separator": " ",
    "date_column": 0,
    "description_column": 1,
    "amount_column": 2,
    "debit_column": None,
    "credit_column": None,
    "currency_column": None,
    "balance_column": 3,
    "sign_convention": "negative_is_expense",
    "confidence": 0.95,
}

HEADER = "Bokföringsdatum;Text;Belopp;Saldo\n"


def _id(cats: list[CategoryOption], name: str) -> str:
    return next(c.id for c in cats if c.name == name)


def keyword_categoriser(
    descriptions: list[str], cats: list[CategoryOption]
) -> list[dict[str, Any]]:
    """A deterministic stand-in for the model: keywords to categories and flags."""
    out = []
    for i, text in enumerate(descriptions):
        low = text.lower()
        category, flag = _id(cats, "Other"), "none"
        if "netflix" in low:
            category = _id(cats, "Streaming")
        elif "market" in low or "ica" in low:
            category = _id(cats, "Food")
        elif "lön" in low or "salary" in low:
            category, flag = _id(cats, "Salary"), "income"
        elif "sparkonto" in low:
            flag = "transfer"
        out.append(
            {"index": i, "merchant": text.title()[:40], "category_id": category, "flag": flag}
        )
    return out


class FakeAnalyzer:
    """Scripted analyzer. `layouts` is consumed one per detect_layout call (the last repeats);
    an item that is an Exception is raised."""

    def __init__(
        self,
        layouts: list[Any] | None = None,
        categoriser: Callable[[list[str], list[CategoryOption]], list[dict[str, Any]]]
        | Exception
        | None = keyword_categoriser,
    ) -> None:
        self.layouts: list[Any] = layouts if layouts is not None else [GOOD_LAYOUT]
        self.categoriser = categoriser
        self.layout_calls: list[tuple[list[str], str | None]] = []
        self.categorise_calls: list[tuple[list[str], list[CategoryOption]]] = []

    async def detect_layout(self, lines: list[str], feedback: str | None) -> dict[str, Any]:
        self.layout_calls.append((list(lines), feedback))
        n = min(len(self.layout_calls), len(self.layouts)) - 1
        item = self.layouts[n]
        if isinstance(item, Exception):
            raise item
        return item  # type: ignore[no-any-return]

    async def categorise(
        self, descriptions: list[str], categories: list[CategoryOption]
    ) -> list[dict[str, Any]]:
        self.categorise_calls.append((list(descriptions), categories))
        if isinstance(self.categoriser, Exception):
            raise self.categoriser
        assert self.categoriser is not None
        return self.categoriser(descriptions, categories)


def down() -> FakeAnalyzer:
    """An analyzer whose service is unreachable."""
    return FakeAnalyzer(layouts=[AnalyzerUnavailable()])
