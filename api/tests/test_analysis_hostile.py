"""Hostile workbooks: bounded cost (unit) and refusal over HTTP, the per-user limit that runs
before any file content is read, and transfers staying out of the report (HEM-033 round 2).
Everything is built in memory from synthetic values."""

import codecs
import io
import re
import time
import tracemalloc
import warnings
import zipfile
from collections.abc import Callable
from datetime import date
from typing import Any

import httpx
import openpyxl
import pytest
from fastapi import FastAPI

from authkit import TestKey
from hemfin.core.config import Settings, get_settings
from hemfin.core.errors import CodedHTTPException
from hemfin.modules.analysis_report import xlsx
from hemfin.modules.contracts.router import get_today
from hemfin.modules.imports.analyzer import get_analyzer_provider
from hemfin.modules.imports.ratelimit import get_limiter
from importkit import FakeAnalyzer
from test_analysis_report_db import XLSX_LAYOUT, analyse_ok, report_categoriser
from test_analysis_xlsx import GOOD, with_extra, workbook, zipped
from test_expenses_income_db import _household, _user
from test_import_db import csv_text, post_file

TODAY = date(2040, 6, 15)
SHEET = "xl/worksheets/sheet1.xml"
MAX_SECONDS = 15.0  # generous: the reader's own guard is 5 s


def entries(data: bytes) -> dict[str, bytes]:
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        return {n: zf.read(n) for n in zf.namelist()}


def replaced(data: bytes, name: str, content: bytes) -> bytes:
    files = entries(data)
    files[name] = content
    return zipped(files)


def refused_fast(data: bytes) -> CodedHTTPException:
    started = time.monotonic()
    with pytest.raises(CodedHTTPException) as exc:
        xlsx.xlsx_to_csv(data)
    assert time.monotonic() - started < MAX_SECONDS
    assert exc.value.status_code == 422
    return exc.value


# ---- bounded cost ----


def shared_string_bomb() -> bytes:
    """One 1,000,000-character shared string referenced by 90,000 cells (a hand-built sheet)."""
    sst = (
        b'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="1" '
        b'uniqueCount="1"><si><t>' + b"x" * 1_000_000 + b"</t></si></sst>"
    )
    cols = [openpyxl.utils.get_column_letter(c + 1) for c in range(30)]
    rows = b"".join(
        f'<row r="{r}">'.encode()
        + b"".join(f'<c r="{c}{r}" t="s"><v>0</v></c>'.encode() for c in cols)
        + b"</row>"
        for r in range(1, 3001)
    )
    sheet = (
        b'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        b"<sheetData>" + rows + b"</sheetData></worksheet>"
    )
    files = entries(workbook(GOOD))
    files["xl/sharedStrings.xml"] = sst
    files["xl/_rels/workbook.xml.rels"] = files["xl/_rels/workbook.xml.rels"].replace(
        b"</Relationships>",
        b'<Relationship Id="rIdSS" Target="sharedStrings.xml" Type="http://schemas.openxmlformats'
        b'.org/officeDocument/2006/relationships/sharedStrings"/></Relationships>',
    )
    files["[Content_Types].xml"] = files["[Content_Types].xml"].replace(
        b"</Types>",
        b'<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats'
        b'-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
    )
    files[SHEET] = sheet
    return zipped(files)


def test_huge_shared_string_is_cheap_and_bounded_in_memory() -> None:
    data = shared_string_bomb()
    assert len(data) < 900_000
    tracemalloc.start()
    try:
        err = refused_fast(data)
        _, peak = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()
    assert err.code in ("too_complex", "too_many_rows")
    assert peak < 120 * 1024 * 1024


def test_large_numeric_sheet_hits_the_budget(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(xlsx, "MAX_CELLS", 20_000)  # a small file stands in for a big one
    wb = openpyxl.Workbook(write_only=True)
    ws = wb.create_sheet()
    for r in range(400):  # 400 x 64 = 25,600 cells, over the lowered budget
        ws.append([r * 1.5 + c for c in range(64)])
    buf = io.BytesIO()
    wb.save(buf)
    assert refused_fast(buf.getvalue()).code == "too_complex"


def test_many_empty_sheets_share_one_budget() -> None:
    wb = openpyxl.Workbook()
    wb.remove(wb.active)  # type: ignore[arg-type]
    for i in range(10):
        ws = wb.create_sheet(f"S{i}")
        ws.cell(row=15_000, column=1, value=None)
        ws.cell(row=14_999, column=1, value="x")
    buf = io.BytesIO()
    wb.save(buf)
    assert refused_fast(buf.getvalue()).code in ("too_many_rows", "no_rows")


def test_only_a_few_sheets_are_probed_and_reading_stops_at_data() -> None:
    sheets: list[list[list[object]]] = [[["blank"]] for _ in range(xlsx.MAX_SHEETS_PROBED)]
    sheets.append(GOOD)  # the 6th sheet is never read
    assert refused_fast(workbook(*sheets)).code == "no_rows"
    text, _ = xlsx.xlsx_to_csv(workbook([["blank"]], GOOD, [["Date", "Text", "Amount"], [1, 2, 3]]))
    assert "Corner Market" in text and "1,2,3" not in text


def test_cells_are_cut_before_normalising() -> None:
    assert len(xlsx._text("a b " * 500_000)) <= xlsx.MAX_CELL_CHARS


def test_shared_strings_part_is_capped() -> None:
    base = workbook(GOOD)
    big = with_replaced_shared_strings(base, xlsx.MAX_SHARED_STRINGS_BYTES + 10)
    assert refused_fast(big).code == "unreadable_excel"


def with_replaced_shared_strings(data: bytes, size: int) -> bytes:
    return replaced(data, "xl/sharedStrings.xml", b"0" * size)


def test_duplicate_entry_names_are_refused() -> None:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        data = with_extra(workbook(GOOD), "xl/worksheets/sheet1.xml", b"<worksheet/>")
    assert refused_fast(data).code == "unreadable_excel"


# ---- over HTTP ----

BILLION_LAUGHS = (
    b'<?xml version="1.0"?><!DOCTYPE lolz ['
    b'<!ENTITY lol "lol"><!ENTITY lol1 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">'
    b'<!ENTITY lol2 "&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;">'
    b'<!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">]>'
    b'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    b'<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&lol3;</t></is></c></row>'
    b"</sheetData></worksheet>"
)


def _dimension_lie() -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.cell(row=1, column=1, value="Date")
    ws.cell(row=2, column=1, value="x")
    buf = io.BytesIO()
    wb.save(buf)
    files = entries(buf.getvalue())
    sheet = re.sub(rb'<dimension ref="[^"]*"', b'<dimension ref="A1:XFD1048576"', files[SHEET])
    assert b"XFD1048576" in sheet
    files[SHEET] = sheet
    return zipped(files)


def _sparse_row() -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.cell(row=1, column=1, value="Date")
    ws.cell(row=2, column=1, value="x")
    ws.cell(row=1_048_576, column=1, value="far")
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _duplicate_names() -> bytes:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return with_extra(workbook(GOOD), "xl/worksheets/sheet1.xml", b"<worksheet/>")


def _vba() -> bytes:
    files = entries(workbook(GOOD))
    files["xl/vbaProject.bin"] = b"x"
    files["[Content_Types].xml"] += b"macroEnabled"
    return zipped(files)


NS = b'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'


def sheet_xml(rows: bytes, prefix: bytes = b"") -> bytes:
    return b"<worksheet " + NS + b"><sheetData>" + rows + b"</sheetData></worksheet>"


def with_sheet(xml: bytes) -> bytes:
    return replaced(workbook(GOOD), SHEET, xml)


def one_row_of(n: int) -> bytes:
    return with_sheet(sheet_xml(b'<row r="1">' + b"<c/>" * n + b"</row>"))


def cell_at_xfd() -> bytes:
    return with_sheet(sheet_xml(b'<row r="1"><c r="XFD1"><v>1</v></c></row>'))


def many_wide_rows() -> bytes:
    return with_sheet(sheet_xml(b"".join(b"<row>" + b"<c/>" * 300 + b"</row>" for _ in range(200))))


def prefixed_tags() -> bytes:
    xml = (
        b'<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        b"<x:sheetData><x:row>" + b"<x:c/>" * 100_000 + b"</x:row></x:sheetData></x:worksheet>"
    )
    return with_sheet(xml)


def gt_in_attribute() -> bytes:
    return with_sheet(sheet_xml(b"<row>" + b'<c t=">"/>' * 100_000 + b"</row>"))


def utf16_sheet() -> bytes:
    xml = sheet_xml(b"<row>" + b"<c/>" * 1000 + b"</row>").decode()
    return with_sheet(codecs.BOM_UTF16_LE + xml.encode("utf-16-le"))


def declared_other_encoding() -> bytes:
    xml = b'<?xml version="1.0" encoding="UTF-16"?>' + sheet_xml(b"<row><c/></row>")
    return with_sheet(xml)


HOSTILE: dict[str, tuple[Callable[[], bytes], int, str]] = {
    "zip_bomb_total": (
        lambda: with_extra(workbook(GOOD), "xl/worksheets/sheet9.xml", b"0" * (35 << 20)),
        422,
        "unreadable_excel",
    ),
    "zip_bomb_single_entry": (
        lambda: with_extra(workbook(GOOD), "xl/media/big.bin", b"0" * (21 << 20)),
        422,
        "unreadable_excel",
    ),
    "external_link": (
        lambda: with_extra(workbook(GOOD), "xl/externalLinks/externalLink1.xml"),
        422,
        "unreadable_excel",
    ),
    "xlsm_vba": (_vba, 422, "unreadable_excel"),
    "encrypted": (
        lambda: b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + "EncryptedPackage".encode("utf-16-le"),
        422,
        "unreadable_excel",
    ),
    "legacy_xls": (
        lambda: b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"Workbook" * 20,
        422,
        "unsupported_format",
    ),
    "huge_dimension": (_dimension_lie, 422, "unreadable_excel"),
    "sparse_row": (_sparse_row, 422, "too_many_rows"),
    "billion_laughs": (
        lambda: replaced(workbook(GOOD), "xl/worksheets/sheet1.xml", BILLION_LAUGHS),
        422,
        "unreadable_excel",
    ),
    "path_traversal": (
        lambda: with_extra(workbook(GOOD), "../evil.xml"),
        422,
        "unreadable_excel",
    ),
    "truncated": (lambda: workbook(GOOD)[:200], 422, "unreadable_excel"),
    # Cell bombs: refused from the zip stream, before openpyxl builds a single row.
    "one_row_3m_empty_cells": (lambda: one_row_of(3_000_000), 422, "too_complex"),
    "one_row_1m_empty_cells": (lambda: one_row_of(1_000_000), 422, "too_complex"),
    "cell_declared_at_xfd": (cell_at_xfd, 422, "too_complex"),
    "many_rows_of_300_empty_cells": (many_wide_rows, 422, "too_complex"),
    "namespace_prefixed_tags": (prefixed_tags, 422, "too_complex"),
    "gt_inside_attribute_value": (gt_in_attribute, 422, "too_complex"),
    "utf16_sheet": (utf16_sheet, 422, "unreadable_excel"),
    "declared_utf16": (declared_other_encoding, 422, "unreadable_excel"),
    "duplicate_entry_names": (_duplicate_names, 422, "unreadable_excel"),
}


@pytest.fixture(autouse=True)
def _pin(authed_app: FastAPI) -> None:
    authed_app.dependency_overrides[get_today] = lambda: TODAY
    get_limiter().reset()


@pytest.fixture
def fake(authed_app: FastAPI) -> FakeAnalyzer:
    f = FakeAnalyzer(layouts=[XLSX_LAYOUT], categoriser=report_categoriser)
    authed_app.dependency_overrides[get_analyzer_provider] = lambda: lambda: f
    return f


def limit(app: FastAPI, per_hour: int) -> None:
    app.dependency_overrides[get_settings] = lambda: Settings(  # type: ignore[call-arg]
        _env_file=None, IMPORT_RATE_LIMIT_PER_HOUR=per_hour
    )


@pytest.mark.db
async def test_every_hostile_workbook_is_a_fast_4xx_problem_over_http(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer, authed_app: FastAPI
) -> None:
    limit(authed_app, 100)
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    for name, (build, status, code) in HOSTILE.items():
        started = time.monotonic()
        r = await post_file(aclient, h, space, build())
        assert r.headers["content-type"].startswith("application/problem+json"), name
        assert (r.status_code, r.json()["code"]) == (status, code), name
        assert time.monotonic() - started < MAX_SECONDS, name
    assert fake.layout_calls == []  # none reached the AI


@pytest.mark.db
async def test_repeated_hostile_uploads_reach_429_before_any_parsing(
    aclient: httpx.AsyncClient,
    key: TestKey,
    fake: FakeAnalyzer,
    authed_app: FastAPI,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    limit(authed_app, 3)
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    bad = _sparse_row()
    for _ in range(3):
        assert (await post_file(aclient, h, space, bad)).status_code == 422

    def boom(*_: Any) -> None:
        raise AssertionError("the file must not be read once the limit is reached")

    monkeypatch.setattr(xlsx, "xlsx_to_csv", boom)
    monkeypatch.setattr(xlsx, "sniff", boom)
    r = await post_file(aclient, h, space, bad)
    assert r.status_code == 429 and r.json()["code"] == "rate_limited"
    assert int(r.headers["retry-after"]) > 0


# ---- transfers stay out of the report ----


def _xlsx_rows() -> list[list[object]]:
    return [
        ["Date", "Text", "Amount"],
        [date(2040, 1, 5), "ICA MARKET", -100],
        [date(2040, 1, 6), "Överföring till sparkonto", -5000],
    ]


@pytest.mark.db
async def test_possible_transfers_are_excluded_from_the_report_csv(
    aclient: httpx.AsyncClient, key: TestKey, authed_app: FastAPI
) -> None:
    f = FakeAnalyzer(categoriser=report_categoriser)
    authed_app.dependency_overrides[get_analyzer_provider] = lambda: lambda: f
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    text = csv_text(
        "2040-01-05;ICA MARKET;-100,00;1,00", "2040-01-06;Överföring till sparkonto;-5 000,00;1,00"
    )
    a = await analyse_ok(aclient, h, space, text)
    rep = a["report"]
    assert rep["expenses"]["total"]["amount"] == "100.00"
    assert rep["counts"] == {"transactions": 1, "expenses": 1, "earnings": 0}
    assert [c["key"] for c in rep["expenses"]["categories"]] == ["groceries"]
    assert rep["period"]["count"] == 1
    # The rows list still shows the transfer, off by default, as before.
    flagged = [r for r in a["rows"] if "possible_transfer" in r["flags"]]
    assert len(flagged) == 1 and flagged[0]["included_by_default"] is False


@pytest.mark.db
async def test_possible_transfers_are_excluded_from_the_report_xlsx(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer
) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    a = await analyse_ok(aclient, h, space, workbook(_xlsx_rows()), "b.xlsx")
    rep = a["report"]
    assert rep["expenses"]["total"]["amount"] == "100.00"
    assert rep["counts"]["transactions"] == 1


# ---- cell bombs: time and memory ----


@pytest.mark.parametrize("cells", [3_000_000, 1_000_000])
def test_single_row_cell_bomb_is_cheap(cells: int) -> None:
    data = one_row_of(cells)
    assert len(data) < 100_000
    started = time.monotonic()
    tracemalloc.start()
    try:
        err = refused_fast(data)
        _, peak = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()
    assert err.code in ("too_complex", "unreadable_excel")
    assert time.monotonic() - started < 3.0
    assert peak < 150 * 1024 * 1024


def test_scan_counts_the_same_however_the_stream_is_chunked() -> None:
    xml = sheet_xml(b'<row r="1">' + b'<c r="A1" t=">"/>' * 40 + b"</row>")
    whole = xlsx._Counts()
    xlsx._SheetScan(whole).feed(xml)
    split = xlsx._Counts()
    scan = xlsx._SheetScan(split)
    for i in range(0, len(xml), 7):
        scan.feed(xml[i : i + 7])
    assert (whole.rows, whole.cells) == (split.rows, split.cells) == (1, 40)


def test_an_oversized_start_tag_is_refused() -> None:
    xml = b"<worksheet><row><c " + b'a="' + b"x" * 10_000
    with pytest.raises(CodedHTTPException) as exc:
        scan = xlsx._SheetScan(xlsx._Counts())
        for i in range(0, len(xml), 4096):
            scan.feed(xml[i : i + 4096])
    assert exc.value.code == "too_complex"


def test_a_normal_workbook_still_reads_after_the_scan() -> None:
    text, _ = xlsx.xlsx_to_csv(workbook(GOOD))
    assert "Corner Market" in text
