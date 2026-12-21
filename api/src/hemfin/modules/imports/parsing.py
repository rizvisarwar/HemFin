"""Deterministic CSV reading for the bank import (HEM-029). Pure: no database, no network.

Nothing here evaluates a cell. Values are text until they pass a strict date or decimal parse,
and descriptions are cleaned and masked (`masking.py`) before they leave this module.
"""

import csv
import io
import re
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation

from hemfin.core.dates import MAX_DAYS_AHEAD
from hemfin.core.errors import CodedHTTPException
from hemfin.core.money import CURRENCY, validate_amount
from hemfin.modules.imports.layout import DATE_FORMATS, MAX_COLUMNS, Layout
from hemfin.modules.imports.masking import clean_text, safe_description

# 100 KB (decimal). The whole request stays near 100 KB, far under 1 MiB, so Starlette never
# spools it to disk.
MAX_BYTES = 100_000
MAX_ROWS = 5000
MAX_CELL_CHARS = 1000
MAX_PREAMBLE = 25
SAMPLE_LINES = 16
MIN_PARSE_RATE = 0.95

TITLE = "We couldn't read this file"
_MIN_DATE = date(1990, 1, 1)

_BINARY_MAGIC = (b"PK\x03\x04", b"%PDF", b"\x89PNG", b"GIF8", b"\xff\xd8\xff", b"\x1f\x8b")
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")


def unreadable(code: str, detail: str, status: int = 422) -> CodedHTTPException:
    return CodedHTTPException(status, code, detail, title=TITLE)


# ---- decoding ----


def decode_upload(data: bytes) -> str:
    """Bytes to text. UTF-8 (with or without BOM), UTF-16 with BOM, else Windows-1252.

    Binary content (known magic numbers, NUL bytes, many control characters) is `not_csv`.
    """
    if not data.strip():
        raise unreadable("no_rows", "The file is empty.")
    if data.startswith(_BINARY_MAGIC):
        raise unreadable("not_csv", "The content is not a CSV file.")
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        try:
            text = data.decode("utf-16")
        except UnicodeDecodeError:
            raise unreadable("bad_encoding", "The text could not be read.") from None
    else:
        if b"\x00" in data:
            raise unreadable("not_csv", "The content is not a CSV file.")
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            try:
                text = data.decode("cp1252")
            except UnicodeDecodeError:
                raise unreadable("bad_encoding", "The text could not be read.") from None
    if len(_CONTROL.findall(text[:20000])) > 0.02 * max(1, len(text[:20000])):
        raise unreadable("not_csv", "The content is not a CSV file.")
    return text


def non_blank_lines(text: str) -> list[str]:
    return [ln for ln in text.splitlines() if ln.strip()]


def sample_lines(text: str) -> list[str]:
    """The first lines of the file, trimmed, for the layout call (masked by the caller)."""
    return [ln[:400] for ln in non_blank_lines(text)[:SAMPLE_LINES]]


def read_records(text: str, delimiter: str) -> list[tuple[int, list[str]]]:
    """Non-empty records as (line number, cells). Line numbers match a spreadsheet's rows."""
    out: list[tuple[int, list[str]]] = []
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    try:
        for cells in reader:
            if not any(c.strip() for c in cells):
                continue
            out.append((reader.line_num, cells))
            if len(out) > MAX_ROWS + MAX_PREAMBLE + 1:
                raise unreadable(
                    "too_many_rows", f"The file has more than {MAX_ROWS:,} rows.", status=422
                )
    except csv.Error:
        raise unreadable("field_too_long", "A cell in the file is too long.") from None
    return out


# ---- cell parsing ----

_AMOUNT_CHARS = re.compile(r"[0-9 .,'  +\-−()]*")
_CURRENCY_WORDS = re.compile(r"(?i)(?<![a-z])(sek|kr)(?![a-z])\.?|:-")


def parse_date(cell: str, fmt: str) -> date | None:
    cell = cell.strip()
    if not cell:
        return None
    if " " in cell and " " not in fmt:
        cell = cell.split(" ", 1)[0]
    if "T" in cell and "T" not in fmt:
        cell = cell.split("T", 1)[0]
    try:
        d = datetime.strptime(cell, fmt).date()
    except ValueError:
        return None
    return d if _MIN_DATE <= d <= date(2200, 12, 31) else None


def parse_decimal(cell: str, decimal_sep: str, thousands_sep: str) -> Decimal | None:
    """A signed decimal, or None. Never evaluates anything: a cell with a letter, `=` or any
    other stray character is not a number."""
    text = _CURRENCY_WORDS.sub("", cell).strip()
    if not text or _AMOUNT_CHARS.fullmatch(text) is None:
        return None
    negative = False
    if text.startswith("(") and text.endswith(")"):
        negative, text = True, text[1:-1]
    text = text.replace("−", "-")
    if text.endswith("-"):
        negative, text = True, text[:-1]
    text = text.strip()
    if text.startswith("-"):
        negative, text = not negative, text[1:]
    elif text.startswith("+"):
        text = text[1:]
    text = text.replace(" ", " ").replace(" ", " ").strip()
    if thousands_sep == " ":
        text = text.replace(" ", "")
    elif thousands_sep:
        text = text.replace(thousands_sep, "")
    if " " in text or "(" in text or ")" in text or "+" in text or "-" in text:
        return None
    if decimal_sep != ".":
        if "." in text:
            return None
        text = text.replace(decimal_sep, ".")
    if re.fullmatch(r"\d+(\.\d+)?", text) is None or len(text) > 40:
        return None
    try:
        value = Decimal(text)
    except InvalidOperation:
        return None
    return -value if negative else value


# ---- rows ----


@dataclass(frozen=True)
class ParsedRow:
    row_number: int
    date: date
    amount: Decimal  # positive, 2 decimals at most
    kind: str  # "expense" or "income"
    original_description: str  # cleaned and masked
    # Cleaned, NOT masked: only ever hashed, never stored, returned or printed (repr=False).
    exact_text: str = field(default="", repr=False)


@dataclass(frozen=True)
class SkippedRow:
    row_number: int
    reason_code: str  # zero_amount | unreadable_row | other_currency


@dataclass
class ParseResult:
    rows: list[ParsedRow] = field(default_factory=list)
    skipped: list[SkippedRow] = field(default_factory=list)
    data_rows: int = 0
    unreadable: int = 0
    # For the retry feedback: which part of a row failed, with counts only.
    failures: dict[str, int] = field(default_factory=dict)

    @property
    def rate(self) -> float:
        return 1.0 if self.data_rows == 0 else (self.data_rows - self.unreadable) / self.data_rows

    def feedback(self) -> str:
        parts = [
            f"{n} of {self.data_rows} rows failed on {what}" for what, n in self.failures.items()
        ]
        return "; ".join(parts) or "too few rows could be read"


def _cell(cells: list[str], index: int | None) -> str | None:
    if index is None or index >= len(cells):
        return None
    return cells[index]


def _fail(result: ParseResult, row_number: int, why: str) -> None:
    result.unreadable += 1
    result.skipped.append(SkippedRow(row_number, "unreadable_row"))
    result.failures[why] = result.failures.get(why, 0) + 1


def _amounts(layout: Layout, cells: list[str]) -> tuple[Decimal, str] | str:
    """(positive amount, kind), or a failure label. Zero gives the label `zero`."""
    dec, th = layout.decimal_separator, layout.thousands_separator
    if layout.amount_column is not None:
        cell = _cell(cells, layout.amount_column)
        value = None if cell is None else parse_decimal(cell, dec, th)
        if value is None:
            return "amount"
        if value == 0:
            return "zero"
        negative = value < 0
        expense = negative if layout.sign_convention == "negative_is_expense" else not negative
        return abs(value), "expense" if expense else "income"
    debit_cell = _cell(cells, layout.debit_column)
    credit_cell = _cell(cells, layout.credit_column)
    debit = parse_decimal(debit_cell, dec, th) if debit_cell and debit_cell.strip() else None
    credit = parse_decimal(credit_cell, dec, th) if credit_cell and credit_cell.strip() else None
    for raw, parsed in ((debit_cell, debit), (credit_cell, credit)):
        if raw and raw.strip() and parsed is None:
            return "amount"
    debit = abs(debit) if debit is not None else None
    credit = abs(credit) if credit is not None else None
    if debit and credit:
        return "amount"
    if debit:
        return debit, "expense"
    if credit:
        return credit, "income"
    return "zero" if (debit == 0 or credit == 0) else "amount"


def parse_records(records: list[tuple[int, list[str]]], layout: Layout, today: date) -> ParseResult:
    result = ParseResult()
    start = 0 if layout.header_row is None else layout.header_row + 1
    for row_number, cells in records[start:]:
        result.data_rows += 1
        if len(cells) > MAX_COLUMNS or any(len(c) > MAX_CELL_CHARS for c in cells):
            _fail(result, row_number, "row size")
            continue
        day = parse_date(_cell(cells, layout.date_column) or "", layout.date_format)
        if day is None or day > today + timedelta(days=MAX_DAYS_AHEAD):
            _fail(result, row_number, "date")
            continue
        parsed = _amounts(layout, cells)
        if isinstance(parsed, str):
            if parsed == "zero":
                result.skipped.append(SkippedRow(row_number, "zero_amount"))
            else:
                _fail(result, row_number, "amount")
            continue
        amount, kind = parsed
        currency = (_cell(cells, layout.currency_column) or "").strip().upper().rstrip(".")
        if currency not in ("", CURRENCY, "KR"):
            result.skipped.append(SkippedRow(row_number, "other_currency"))
            continue
        try:
            validate_amount(amount)
        except ValueError:
            _fail(result, row_number, "amount")
            continue
        raw_description = _cell(cells, layout.description_column) or ""
        description = safe_description(raw_description)
        result.rows.append(
            ParsedRow(
                row_number, day, amount, kind, description, clean_text(raw_description, MAX_BYTES)
            )
        )
    return result


# ---- heuristics (the fallback when the AI layout fails) ----

_DELIMITERS = (",", ";", "\t", "|")
_HINT_DESC = (
    "text",
    "beskrivning",
    "description",
    "mottagare",
    "merchant",
    "referens",
    "details",
) + ("memo", "payee", "narrative", "transaktion", "namn")
_HINT_AMOUNT = ("belopp", "amount", "summa", "sum", "value", "transaction amount")
_HINT_BALANCE = ("saldo", "balance", "disponibelt")
_HINT_DEBIT = ("debet", "debit", "uttag", "withdrawal", "paid out", "money out")
_HINT_CREDIT = ("kredit", "credit", "insättning", "deposit", "paid in", "money in")
_HINT_CURRENCY = ("valuta", "currency")


def _hits(header: str, hints: tuple[str, ...]) -> bool:
    h = header.strip().lower()
    return any(k in h for k in hints)


def _looks_numeric(cell: str) -> bool:
    c = cell.strip()
    return bool(c) and any(ch.isdigit() for ch in c) and _AMOUNT_CHARS.fullmatch(c) is not None


def heuristic_layout(text: str) -> Layout | None:
    """Sniff delimiter, header, date format, number format and columns. None if unsure."""
    lines = non_blank_lines(text)[:40]
    best: tuple[int, str, list[list[str]]] | None = None
    for d in _DELIMITERS:
        try:
            rows = list(csv.reader(lines, delimiter=d))
        except csv.Error:  # a field over the csv size limit
            return None
        counts = [len(r) for r in rows]
        if not counts:
            continue
        mode = max(set(counts), key=counts.count)
        if mode < 2 or counts.count(mode) < 0.8 * len(counts):
            continue
        if best is None or mode > best[0]:
            best = (mode, d, rows)
    if best is None:
        return None
    width, delim, rows = best
    rows = [r for r in rows if len(r) == width]

    def has_date(row: list[str]) -> bool:
        return any(parse_date(c, f) for c in row for f in DATE_FORMATS)

    header_row: int | None = None
    for i in range(min(len(rows) - 1, 20)):
        if not has_date(rows[i]) and has_date(rows[i + 1]):
            header_row = i
            break
        if has_date(rows[i]):
            break
    start = 0 if header_row is None else header_row + 1
    data = rows[start : start + 30]
    if not data:
        return None
    headers = rows[header_row] if header_row is not None else [""] * width

    best_date: tuple[float, int, str] | None = None
    for col in range(width):
        for fmt in DATE_FORMATS:
            ok = sum(1 for r in data if parse_date(r[col], fmt)) / len(data)
            if ok >= 0.8 and (best_date is None or ok > best_date[0]):
                best_date = (ok, col, fmt)
    if best_date is None:
        return None
    _, date_col, fmt = best_date

    def date_like(col: int) -> bool:
        return any(
            sum(1 for r in data if parse_date(r[col], f)) >= 0.8 * len(data) for f in DATE_FORMATS
        )

    numeric = [
        c
        for c in range(width)
        if not date_like(c) and sum(1 for r in data if _looks_numeric(r[c])) >= 0.8 * len(data)
    ]
    numeric_cells = [r[c] for r in data for c in numeric]
    comma_dec = sum(1 for v in numeric_cells if re.search(r",\d{1,2}\s*$", v.strip()))
    dot_dec = sum(1 for v in numeric_cells if re.search(r"\.\d{1,2}\s*$", v.strip()))
    decimal_sep = "," if comma_dec > dot_dec else "."
    thousands = ""
    if any(re.search(r"\d[  ]\d{3}\b", v) for v in numeric_cells):
        thousands = " "
    elif decimal_sep == "," and any(re.search(r"\d\.\d{3}\b", v) for v in numeric_cells):
        thousands = "."
    elif decimal_sep == "." and any(re.search(r"\d,\d{3}\b", v) for v in numeric_cells):
        thousands = ","

    debit = next((c for c in range(width) if _hits(headers[c], _HINT_DEBIT)), None)
    credit = next((c for c in range(width) if _hits(headers[c], _HINT_CREDIT)), None)
    balance = next((c for c in range(width) if _hits(headers[c], _HINT_BALANCE)), None)
    amount: int | None = None
    if debit is None or credit is None or debit == credit:
        debit = credit = None
        candidates = [c for c in numeric if c != balance and not _hits(headers[c], _HINT_BALANCE)]
        hinted = [c for c in candidates if _hits(headers[c], _HINT_AMOUNT)]
        pick = hinted or candidates
        if not pick:
            return None
        amount = pick[0]
    if amount is None and (debit is None or credit is None):
        return None

    taken = {date_col, amount, debit, credit, balance}
    text_cols = [
        c for c in range(width) if c not in taken and c not in numeric and not date_like(c)
    ]
    if not text_cols:
        return None
    desc = next((c for c in text_cols if _hits(headers[c], _HINT_DESC)), None)
    if desc is None:
        desc = max(text_cols, key=lambda c: sum(len(r[c]) for r in data))
    currency = next((c for c in text_cols if c != desc and _hits(headers[c], _HINT_CURRENCY)), None)

    negatives = amount is not None and any(
        (parse_decimal(r[amount], decimal_sep, thousands) or Decimal(0)) < 0 for r in data
    )
    try:
        return Layout(
            delimiter=delim,  # type: ignore[arg-type]
            header_row=header_row,
            date_format=fmt,  # type: ignore[arg-type]
            decimal_separator=decimal_sep,  # type: ignore[arg-type]
            thousands_separator=thousands,  # type: ignore[arg-type]
            date_column=date_col,
            description_column=desc,
            amount_column=amount,
            debit_column=debit,
            credit_column=credit,
            currency_column=currency,
            balance_column=balance,
            sign_convention="negative_is_expense"
            if (negatives or amount is None)
            else "positive_is_expense",
            confidence=0.3,
        )
    except ValueError:
        return None
