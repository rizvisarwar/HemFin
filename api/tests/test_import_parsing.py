"""Bank CSV import: masking, decoding and deterministic parsing. Synthetic data only."""

from datetime import date
from decimal import Decimal
from typing import Any

import pytest

from hemfin.core.errors import CodedHTTPException
from hemfin.modules.imports import parsing
from hemfin.modules.imports.layout import Layout
from hemfin.modules.imports.masking import (
    clean_text,
    mask_layout_line,
    mask_text,
    safe_description,
)

TODAY = date(2040, 6, 15)


def layout(**kw: Any) -> Layout:
    base: dict[str, Any] = {
        "delimiter": ";",
        "header_row": 0,
        "date_format": "%Y-%m-%d",
        "decimal_separator": ",",
        "thousands_separator": " ",
        "date_column": 0,
        "description_column": 1,
        "amount_column": 2,
        "sign_convention": "negative_is_expense",
        "confidence": 0.9,
    }
    return Layout.model_validate({**base, **kw})


def parse(text: str, lay: Layout) -> parsing.ParseResult:
    return parsing.parse_records(parsing.read_records(text, lay.delimiter), lay, TODAY)


# ---- masking ----


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("KORT 1234567 BUTIK", "KORT [number] BUTIK"),
        ("ref 12345 ok", "ref 12345 ok"),  # five digits stay
        ("Swish 46701234567", "Swish [number]"),
        ("Pay anna.svensson@example.test now", "Pay [email] now"),
        ("To SE45 5000 0000 0583 9825 7466 rent", "To [iban] rent"),
        ("To GB82WEST12345698765432 rent", "To [iban] rent"),
        ("Card 4111 1111 1111 1111", "Card [number]"),
        ("Person 900101-1234", "Person [number]-1234"),
    ],
)
def test_mask_text(raw: str, expected: str) -> None:
    assert mask_text(raw) == expected


def test_space_separated_digit_groups_are_masked_when_long() -> None:
    assert mask_text("Swish 070 123 45 67") == "Swish [number]"
    assert mask_text("Ref 123 456 789") == "Ref [number]"
    assert mask_text("Order 12 34 56") == "Order 12 34 56"  # only 6 digits
    assert mask_text("Paid 1 234,50") == "Paid 1 234,50"  # an amount


def test_dash_separated_dates_are_not_masked() -> None:
    line = "2026-01-15;Shop 2026-01-16;-5,00"
    assert mask_text(line) == line
    assert mask_layout_line(line) == line


def test_a_csv_starting_with_mz_is_not_binary() -> None:
    text = "MZ;Text" + chr(10) + "1;a" + chr(10)
    assert parsing.decode_upload(text.encode()) == text


def test_layout_line_keeps_compact_dates_but_masks_the_rest() -> None:
    line = "20260115;ACCT 123456789;-5,00"
    assert mask_layout_line(line) == "20260115;ACCT [number];-5,00"


def test_clean_text_drops_leading_formula_characters() -> None:
    assert clean_text('=HYPERLINK("http://x.test")', 120).startswith("HYPERLINK")
    assert clean_text("+cmd|' /C calc'!A0", 120).startswith("cmd")
    assert clean_text("@SUM(1+1)", 120) == "SUM(1+1)"
    assert clean_text("  -  tab\there\x07bell ", 120) == "tab here bell"


def test_safe_description_masks_then_truncates() -> None:
    out = safe_description("x" * 100 + " 1234567890", 110)
    assert "1234567" not in out and len(out) <= 110


# ---- decoding and file checks ----


def test_utf8_bom_and_windows_1252_are_decoded() -> None:
    assert parsing.decode_upload("﻿Datum;Café\n".encode()) == "Datum;Café\n"
    assert parsing.decode_upload("Datum;Café Åre\n".encode("cp1252")) == "Datum;Café Åre\n"


def test_utf16_with_bom_is_decoded() -> None:
    assert parsing.decode_upload("Datum;Text\n".encode("utf-16")).startswith("Datum")


@pytest.mark.parametrize(
    "data",
    [
        b"PK\x03\x04" + b"\x00" * 50,
        b"%PDF-1.7\n" + b"a;b\n" * 10,
        b"a;b\x00c\n" * 10,
        bytes(range(0, 32)) * 20,
    ],
)
def test_binary_content_is_not_csv(data: bytes) -> None:
    with pytest.raises(CodedHTTPException) as e:
        parsing.decode_upload(data)
    assert e.value.status_code == 422 and e.value.code == "not_csv"
    assert e.value.title == "We couldn't read this file"


def test_empty_and_undecodable() -> None:
    with pytest.raises(CodedHTTPException) as e:
        parsing.decode_upload(b"  \n ")
    assert e.value.code == "no_rows"
    with pytest.raises(CodedHTTPException) as e2:
        parsing.decode_upload(b"a;b\n\x81\x8d\x90;1\n")  # not UTF-8, undefined in cp1252
    assert e2.value.code == "bad_encoding"


def test_too_many_rows_stops_early() -> None:
    text = "d;t;a\n" + "2040-01-01;x;-1,00\n" * (parsing.MAX_ROWS + 100)
    with pytest.raises(CodedHTTPException) as e:
        parsing.read_records(text, ";")
    assert e.value.code == "too_many_rows"


# ---- layouts ----


def test_swedish_semicolon_comma_decimals_space_thousands() -> None:
    text = (
        "Bokföringsdatum;Text;Belopp;Saldo\n"
        "2040-01-15;ICA MARKET;-1 234,50;9 000,00\n"
        "2040-01-25;Lön;28 500,00;37 500,00\n"
    )
    res = parse(text, layout(balance_column=3))
    assert [(r.kind, r.amount, r.date) for r in res.rows] == [
        ("expense", Decimal("1234.50"), date(2040, 1, 15)),
        ("income", Decimal("28500.00"), date(2040, 1, 25)),
    ]
    assert res.rate == 1.0
    assert [r.row_number for r in res.rows] == [2, 3]


def test_comma_delimiter_dot_decimals_and_dd_mm_yyyy_dates() -> None:
    text = (
        'Date,Description,Amount\n15/01/2040,"Shop, Main St","-1,234.50"\n02/02/2040,Refund,10.5\n'
    )
    res = parse(
        text,
        layout(
            delimiter=",",
            date_format="%d/%m/%Y",
            decimal_separator=".",
            thousands_separator=",",
        ),
    )
    assert [(r.kind, r.amount, r.date) for r in res.rows] == [
        ("expense", Decimal("1234.50"), date(2040, 1, 15)),
        ("income", Decimal("10.5"), date(2040, 2, 2)),
    ]
    assert res.rows[0].original_description == "Shop, Main St"


def test_mm_dd_yyyy_and_positive_is_expense() -> None:
    text = "d;t;a\n01/31/2040;Card purchase;25,00\n"
    res = parse(text, layout(date_format="%m/%d/%Y", sign_convention="positive_is_expense"))
    assert res.rows[0].date == date(2040, 1, 31) and res.rows[0].kind == "expense"


def test_debit_credit_columns() -> None:
    text = "Datum;Text;Debet;Kredit\n2040-03-01;Rent;8 000,00;\n2040-03-02;Pay;;30 000,00\n"
    res = parse(text, layout(amount_column=None, debit_column=2, credit_column=3))
    assert [(r.kind, r.amount) for r in res.rows] == [
        ("expense", Decimal("8000.00")),
        ("income", Decimal("30000.00")),
    ]


def test_sign_variants_parentheses_trailing_minus_unicode_minus() -> None:
    cells = {"(10,00)": "expense", "10,00-": "expense", "−10,00": "expense", "+10,00": "income"}
    for cell, kind in cells.items():
        res = parse(f"d;t;a\n2040-01-01;x;{cell}\n", layout())
        assert res.rows[0].kind == kind and res.rows[0].amount == Decimal("10.00")


def test_currency_words_are_ignored_and_other_currency_is_skipped() -> None:
    text = "d;t;a;c\n2040-01-01;a;-5,00 kr;SEK\n2040-01-02;b;-5,00;EUR\n2040-01-03;c;-5,00;\n"
    res = parse(text, layout(currency_column=3))
    assert len(res.rows) == 2
    assert [(s.row_number, s.reason_code) for s in res.skipped] == [(3, "other_currency")]


def test_zero_unreadable_future_and_formula_amounts() -> None:
    text = (
        "d;t;a\n"
        "2040-01-01;zero;0,00\n"
        "not a date;x;-5,00\n"
        "2040-01-03;formula;=1+1\n"
        "2040-01-04;letters;12abc\n"
        "2041-01-05;future;-5,00\n"
        "2040-01-06;ok;-5,00\n"
    )
    res = parse(text, layout())
    reasons = {s.row_number: s.reason_code for s in res.skipped}
    assert reasons == {
        2: "zero_amount",
        3: "unreadable_row",
        4: "unreadable_row",
        5: "unreadable_row",
        6: "unreadable_row",
    }
    assert len(res.rows) == 1 and res.unreadable == 4 and res.data_rows == 6
    assert "date" in res.failures and "amount" in res.failures


def test_too_many_decimals_and_huge_numbers_are_unreadable() -> None:
    text = "d;t;a\n2040-01-01;x;-1,005\n2040-01-02;y;-999999999999999999,00\n"
    res = parse(text, layout())
    assert res.rows == [] and res.unreadable == 2


def test_hostile_rows_are_skipped_not_fatal() -> None:
    wide = ";".join(["x"] * 100)
    huge = "2040-01-01;" + "y" * 5000 + ";-5,00"
    text = f"d;t;a\n{wide}\n{huge}\n2040-01-02;ok;-5,00\n"
    res = parse(text, layout())
    assert len(res.rows) == 1 and res.unreadable == 2


def test_formula_description_is_neutralised_and_masked() -> None:
    text = "d;t;a\n2040-01-01;=cmd|calc 12345678 a@b.test;-5,00\n"
    res = parse(text, layout())
    assert res.rows[0].original_description == "cmd|calc [number] [email]"


def test_layout_schema_is_strict() -> None:
    good: dict[str, Any] = layout().model_dump()
    for bad in (
        {**good, "delimiter": "x"},
        {**good, "date_format": "%Q"},
        {**good, "date_column": "0"},
        {**good, "date_column": -1},
        {**good, "amount_column": None},  # neither single nor split
        {**good, "debit_column": 3, "credit_column": 4},  # both single and split
        {**good, "description_column": 0},  # same column twice
        {**good, "decimal_separator": ",", "thousands_separator": ","},
        {**good, "extra": 1},
        {**good, "confidence": 2},
    ):
        with pytest.raises(ValueError):
            Layout.model_validate(bad)
    Layout.model_validate({**good, "confidence": 1})  # an int is fine in JSON


# ---- heuristics ----


def test_heuristics_swedish_file() -> None:
    text = (
        "Bokföringsdatum;Text;Belopp;Saldo\n"
        "2040-01-15;ICA MARKET;-1 234,50;9 000,00\n"
        "2040-01-16;Netflix;-119,00;8 881,00\n"
        "2040-01-25;Lön;28 500,00;37 381,00\n"
    )
    lay = parsing.heuristic_layout(text)
    assert lay is not None
    assert (lay.delimiter, lay.decimal_separator, lay.thousands_separator) == (";", ",", " ")
    assert (lay.date_column, lay.description_column, lay.amount_column) == (0, 1, 2)
    assert lay.balance_column == 3 and lay.header_row == 0
    assert parse(text, lay).rate == 1.0


def test_heuristics_debit_credit_and_dd_mm() -> None:
    text = (
        "Date,Description,Debit,Credit\n"
        "15/01/2040,Rent,800.00,\n"
        "20/01/2040,Salary,,3000.00\n"
        "25/01/2040,Shop,12.50,\n"
    )
    lay = parsing.heuristic_layout(text)
    assert lay is not None and lay.date_format == "%d/%m/%Y"
    assert (lay.debit_column, lay.credit_column) == (2, 3)
    res = parse(text, lay)
    assert [r.kind for r in res.rows] == ["expense", "income", "expense"]


def test_heuristics_no_header_and_preamble() -> None:
    text = "2040-01-15;Shop;-5,00\n2040-01-16;Cafe;-3,50\n"
    lay = parsing.heuristic_layout(text)
    assert lay is not None and lay.header_row is None
    assert len(parse(text, lay).rows) == 2


def test_heuristics_give_up_on_prose() -> None:
    assert parsing.heuristic_layout("hello world\nthis is not a table\nat all\n") is None
