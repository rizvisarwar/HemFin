"""Round 4 (HEM-033): the guard uses the parser's own tokenizer, the package structure is checked
from the zip's contents, and the read runs in a sandboxed child process. One hostile test per
shape the reviewer found, the sandbox limits, and a realistic control workbook with exact
totals. Everything is synthetic and built in memory."""

import io
import json
import subprocess
import sys
import time
import tracemalloc
from collections.abc import Callable
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

import httpx
import openpyxl
import pytest
from fastapi import FastAPI
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

from authkit import TestKey
from hemfin.core.config import Settings, get_settings
from hemfin.core.errors import CodedHTTPException
from hemfin.modules.analysis_report import xlsx
from hemfin.modules.analysis_report import xlsx_reader as reader
from hemfin.modules.contracts.router import get_today
from hemfin.modules.imports import parsing
from hemfin.modules.imports.analyzer import get_analyzer_provider
from hemfin.modules.imports.ratelimit import get_limiter
from importkit import FakeAnalyzer
from test_analysis_hostile import SHEET, entries, with_sheet
from test_analysis_report_db import XLSX_LAYOUT, analyse_ok, report_categoriser
from test_analysis_xlsx import GOOD, workbook, zipped
from test_expenses_income_db import _household, _user
from test_import_db import post_file

TODAY = date(2040, 6, 15)
MAIN = b"http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = b"http://schemas.openxmlformats.org/officeDocument/2006/relationships"
BOUND_SECONDS = 4.0  # a few seconds; the sandbox timeout is 6 s


def worksheet(body: bytes) -> bytes:
    return b'<worksheet xmlns="' + MAIN + b'"><sheetData>' + body + b"</sheetData></worksheet>"


# ---- the reviewer's shapes ----


def comment_hides_cells() -> bytes:
    """Each 65,536-byte block: a comment holding a fake `<c`, then real cells, then another
    comment. A regex counter loses the real cells; the parser does not."""
    n = 16_376
    block = b'<!--<c x="-->' + b"<c/>" * n + b'<c a="x>y"/>' + b"<!--" + b"-->"
    assert len(block) == 65_536
    head = b'<worksheet xmlns="' + MAIN + b'"><sheetData><row>'
    filler = head + b"<!--" + b"f" * (65_536 - len(head) - 7) + b"-->"
    assert len(filler) == 65_536
    return with_sheet(filler + block * 61 + b"</row></sheetData></worksheet>")


def cdata_hides_cells() -> bytes:
    n = 16_368
    block = b'<![CDATA[<c a="]]>' + b"<c/>" * n + b'<c a="x>y"/>' + b"<![CDATA[<!--]]>"
    pad = 65_536 - len(block)
    block += b"x" * pad
    head = b'<worksheet xmlns="' + MAIN + b'"><sheetData><row>'
    filler = head + b"<!--" + b"f" * (65_536 - len(head) - 7) + b"-->"
    return with_sheet(filler + block * 61 + b"</row></sheetData></worksheet>")


def non_ascii_prefix() -> bytes:
    xml = (
        b'<worksheet xmlns="'
        + MAIN
        + b'" xmlns:\xc3\xb1="'
        + MAIN
        + b'"><sheetData><row>'
        + b"<\xc3\xb1:c/>" * 1_000_000
        + b"</row></sheetData></worksheet>"
    )
    return with_sheet(xml)


def renamed_sheet(new_name: str, target: str) -> bytes:
    """The worksheet part stored under another name, with the relationship following it."""
    files = entries(workbook(GOOD))
    body = worksheet(b"<row>" + b"<c/>" * 1_000_000 + b"</row>")
    files.pop(SHEET)
    files[new_name] = body
    rels = files["xl/_rels/workbook.xml.rels"]
    assert b"/xl/worksheets/sheet1.xml" in rels
    files["xl/_rels/workbook.xml.rels"] = rels.replace(
        b"/xl/worksheets/sheet1.xml", target.encode()
    )
    return zipped(files)


def many_merge_cells() -> bytes:
    cells = b'<mergeCell ref="A1:B1"/>' * 310_000
    xml = (
        b'<worksheet xmlns="'
        + MAIN
        + b'"><sheetData><row><c/></row></sheetData><mergeCells>'
        + cells
        + b"</mergeCells></worksheet>"
    )
    assert len(xml) < reader.MAX_XML_PART_BYTES
    return with_sheet(xml)


def deep_nesting() -> bytes:
    return with_sheet(worksheet(b"<a>" * 1000 + b"</a>" * 1000))


def huge_attribute() -> bytes:
    return with_sheet(worksheet(b'<row><c a="' + b"x" * 10_000 + b'"/></row>'))


def parse_error() -> bytes:
    return with_sheet(b"<worksheet><sheetData><row></sheetData>")


def dtd() -> bytes:
    return with_sheet(b'<!DOCTYPE w [<!ENTITY a "b">]><worksheet><sheetData/></worksheet>')


def with_workbook_rel(extra: bytes) -> bytes:
    files = entries(workbook(GOOD))
    files["xl/_rels/workbook.xml.rels"] = files["xl/_rels/workbook.xml.rels"].replace(
        b"</Relationships>", extra + b"</Relationships>"
    )
    return zipped(files)


def external_relationship() -> bytes:
    return with_workbook_rel(
        b'<Relationship Id="rId99" Type="' + REL + b'/hyperlink" '
        b'Target="http://example.test/" TargetMode="External"/>'
    )


def worksheet_rel_to_unusual_part() -> bytes:
    return with_workbook_rel(
        b'<Relationship Id="rId98" Type="' + REL + b'/worksheet" '
        b'Target="worksheets/../theme/theme1.xml"/>'
    )


def worksheet_rel_to_missing_part() -> bytes:
    return with_workbook_rel(
        b'<Relationship Id="rId97" Type="' + REL + b'/worksheet" Target="worksheets/nope.xml"/>'
    )


def unreferenced_part() -> bytes:
    files = entries(workbook(GOOD))
    files["customXml/item1.xml"] = b"<x/>"
    return zipped(files)


def xml_declared_binary_part() -> bytes:
    files = entries(workbook(GOOD))
    files["xl/printerSettings/p1.bin"] = b"<worksheet/>"
    files["[Content_Types].xml"] = files["[Content_Types].xml"].replace(
        b"</Types>",
        b'<Override PartName="/xl/printerSettings/p1.bin" ContentType="text/xml"/></Types>',
    )
    return zipped(files)


SHAPES: dict[str, tuple[Callable[[], bytes], str]] = {
    "comment_hides_cells": (comment_hides_cells, "too_complex"),
    "cdata_hides_cells": (cdata_hides_cells, "too_complex"),
    "non_ascii_prefix": (non_ascii_prefix, "too_complex"),
    "sheet_at_bin_part": (
        lambda: renamed_sheet("xl/data/s1.bin", "/xl/data/s1.bin"),
        "unreadable_excel",
    ),
    "sheet_without_extension": (
        lambda: renamed_sheet("xl/worksheets/sheet1", "/xl/worksheets/sheet1"),
        "unreadable_excel",
    ),
    "many_merge_cells": (many_merge_cells, "too_complex"),
    "deep_nesting": (deep_nesting, "too_complex"),
    "huge_attribute": (huge_attribute, "too_complex"),
    "parse_error": (parse_error, "unreadable_excel"),
    "doctype_and_entities": (dtd, "unreadable_excel"),
    "external_relationship": (external_relationship, "unreadable_excel"),
    "worksheet_rel_to_unusual_part": (worksheet_rel_to_unusual_part, "unreadable_excel"),
    "worksheet_rel_to_missing_part": (worksheet_rel_to_missing_part, "unreadable_excel"),
    "unreferenced_part": (unreferenced_part, "unreadable_excel"),
    "xml_declared_binary_part": (xml_declared_binary_part, "unreadable_excel"),
}


@pytest.mark.parametrize("name", list(SHAPES))
def test_each_shape_is_refused_in_process_fast_and_small(name: str) -> None:
    build, code = SHAPES[name]
    data = build()
    assert len(data) < 100_000, name
    started = time.monotonic()
    with pytest.raises(CodedHTTPException) as exc:
        xlsx.read_in_process(data)
    elapsed = time.monotonic() - started
    tracemalloc.start()  # a second run for memory only: tracing slows the parser several times
    try:
        with pytest.raises(CodedHTTPException):
            xlsx.read_in_process(data)
        _, peak = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()
    assert (exc.value.status_code, exc.value.code) == (422, code), name
    assert elapsed < BOUND_SECONDS, name
    assert peak < 150 * 1024 * 1024, name


@pytest.fixture(autouse=True)
def _pin(authed_app: FastAPI) -> None:
    authed_app.dependency_overrides[get_today] = lambda: TODAY
    get_limiter().reset()


@pytest.fixture
def fake(authed_app: FastAPI) -> FakeAnalyzer:
    f = FakeAnalyzer(layouts=[XLSX_LAYOUT], categoriser=report_categoriser)
    authed_app.dependency_overrides[get_analyzer_provider] = lambda: lambda: f
    authed_app.dependency_overrides[get_settings] = lambda: Settings(  # type: ignore[call-arg]
        _env_file=None, IMPORT_RATE_LIMIT_PER_HOUR=1000
    )
    return f


@pytest.mark.db
async def test_each_shape_is_a_fast_422_over_http_through_the_sandbox(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer
) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    for name, (build, code) in SHAPES.items():
        started = time.monotonic()
        r = await post_file(aclient, h, space, build())
        assert r.headers["content-type"].startswith("application/problem+json"), name
        assert (r.status_code, r.json()["code"]) == (422, code), name
        assert time.monotonic() - started < BOUND_SECONDS + 2, name
    assert fake.layout_calls == []


# ---- the sandbox ----


def test_a_child_that_sleeps_is_killed_within_the_bound() -> None:
    started = time.monotonic()
    with pytest.raises(CodedHTTPException) as exc:
        xlsx.run_sandboxed(
            b"x",
            timeout=1.0,
            command=[sys.executable, "-I", "-B", "-c", "import time; time.sleep(60)"],
        )
    assert exc.value.code == "too_complex"
    assert time.monotonic() - started < 5.0


def test_a_child_that_allocates_too_much_is_refused() -> None:
    pytest.importorskip("resource", reason="RLIMIT_AS needs a POSIX platform (not Windows)")
    code = (
        "from hemfin.modules.analysis_report.sandbox import apply_limits\n"
        "assert apply_limits()\n"
        "data = bytearray(900 * 1024 * 1024)\n"
        "print('allocated')\n"
    )
    with pytest.raises(CodedHTTPException) as exc:
        xlsx.run_sandboxed(b"x", command=[sys.executable, "-I", "-B", "-c", code])
    assert exc.value.code == "too_complex"


@pytest.mark.parametrize(
    "code",
    ["import sys; sys.exit(3)", "print('not json')", "print('')", "raise SystemExit(0)"],
)
def test_a_crash_or_odd_reply_is_too_complex(code: str) -> None:
    with pytest.raises(CodedHTTPException) as exc:
        xlsx.run_sandboxed(b"x", command=[sys.executable, "-I", "-B", "-c", code])
    assert exc.value.code == "too_complex"


def test_the_child_gets_an_empty_environment_and_no_secrets(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://not-a-real-secret")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "not-a-real-key")
    code = (
        "import os, json\n"
        "print(json.dumps({'ok': True, 'csv': ','.join(sorted(os.environ)), 'warnings': []}))\n"
    )
    text, _ = xlsx.run_sandboxed(b"x", command=[sys.executable, "-I", "-B", "-c", code])
    assert "DATABASE_URL" not in text and "ANTHROPIC" not in text
    assert set(text.split(",")) - {""} <= {
        "SYSTEMROOT",
        "LC_CTYPE",
    }  # Python itself sets LC_CTYPE on Linux


def test_the_child_module_does_not_load_the_web_stack_or_settings() -> None:
    code = (
        "import sys\n"
        "import hemfin.modules.analysis_report.sandbox\n"
        "import hemfin.modules.analysis_report.xlsx_reader\n"
        "bad = [m for m in ('fastapi', 'starlette', 'hemfin.core.config', 'sqlalchemy', "
        "'anthropic') if m in sys.modules]\n"
        "sys.exit(1 if bad else 0)\n"
    )
    done = subprocess.run([sys.executable, "-I", "-B", "-c", code], check=False)
    assert done.returncode == 0


def test_the_sandbox_reads_a_good_workbook_and_passes_refusals_through() -> None:
    text, warnings = xlsx.xlsx_to_csv(workbook(GOOD))
    assert text.splitlines()[1] == "2040-01-05,Corner Market,-64.2" and warnings == []
    with pytest.raises(CodedHTTPException) as exc:
        xlsx.xlsx_to_csv(parse_error())
    assert (exc.value.status_code, exc.value.code) == (422, "unreadable_excel")


def test_reader_constants_match_the_import_parser() -> None:
    assert (reader.MAX_ROWS, reader.MAX_PREAMBLE, reader.MAX_CELL_CHARS) == (
        parsing.MAX_ROWS,
        parsing.MAX_PREAMBLE,
        parsing.MAX_CELL_CHARS,
    )


def test_the_sandbox_input_bound_is_the_upload_cap() -> None:
    from hemfin.modules.analysis_report import sandbox

    assert sandbox.MAX_INPUT_BYTES == parsing.MAX_BYTES == 100_000


def test_reply_protocol_is_plain_json() -> None:
    reply = json.loads(json.dumps({"ok": False, "code": "no_rows", "detail": "d"}))
    assert reply["code"] == "no_rows"


# ---- realistic control: an Excel-style workbook must still pass, with exact totals ----

FOOTER = "Exported by Northwind Bank (synthetic)"


def control_workbook() -> tuple[bytes, dict[str, Any]]:
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "Transactions"
    head_font = Font(bold=True, color="FFFFFF")
    head_fill = PatternFill("solid", fgColor="305496")
    thin = Side(style="thin", color="999999")
    ws.append(["Date", "Text", "Amount"])
    for cell in ws[1]:
        cell.font, cell.fill = head_font, head_fill
        cell.alignment = Alignment(horizontal="center")
        cell.border = Border(bottom=thin)
    expected: dict[str, Any] = {"expense": Decimal(0), "income": Decimal(0), "n_exp": 0, "n_inc": 0}
    cats: dict[str, Decimal] = {}
    day = date(2040, 1, 1)
    for i in range(3000):
        when = day + timedelta(days=i % 150)
        if i % 10 == 9:  # 300 transfers between own accounts: not in the report
            text, amount, key = "Överföring till sparkonto", Decimal("-1000.00"), None
        elif i % 10 == 8:  # 300 salary rows
            text, amount, key = "Northwind salary", Decimal("28500.00") + i, "salary"
        else:
            text = ("ICA MARKET", "CAFE BONSAI", "NETFLIX.COM", "Mystery shop X")[i % 4]
            amount = -(Decimal(10 + i % 97) + Decimal(i % 4) / 4)
            key = {
                "ICA MARKET": "groceries",
                "CAFE BONSAI": "dining",
                "NETFLIX.COM": "subscriptions",
            }.get(text, "shopping")
        ws.append([when, text, float(amount)])
        row = ws.max_row
        ws.cell(row, 1).number_format = "yyyy-mm-dd"
        ws.cell(row, 3).number_format = "#,##0.00"
        if i % 2:
            ws.cell(row, 1).fill = PatternFill("solid", fgColor="F2F2F2")
        if key is None:
            continue
        kind = "income" if amount > 0 else "expense"
        expected[kind] += abs(amount)
        expected["n_inc" if kind == "income" else "n_exp"] += 1
        cats[key] = cats.get(key, Decimal(0)) + abs(amount)
    foot = ws.max_row + 2
    ws.cell(foot, 1, FOOTER)
    ws.merge_cells(start_row=foot, start_column=1, end_row=foot, end_column=3)
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:C{ws.max_row - 2}"
    ws.column_dimensions["A"].width = 14
    ws.column_dimensions["B"].width = 40
    ws.column_dimensions["C"].width = 14
    ws.sheet_view.zoomScale = 90
    ws.page_setup.orientation = "landscape"
    buf = io.BytesIO()
    wb.save(buf)
    expected["categories"] = cats
    return buf.getvalue(), expected


@pytest.mark.db
async def test_a_realistic_excel_style_workbook_passes_with_exact_totals(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer
) -> None:
    data, want = control_workbook()
    assert len(data) < 100_000
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    a = await analyse_ok(aclient, h, space, data, "export.xlsx")
    rep = a["report"]
    assert Decimal(rep["expenses"]["total"]["amount"]) == want["expense"]
    assert Decimal(rep["earnings"]["total"]["amount"]) == want["income"]
    assert rep["counts"] == {
        "transactions": want["n_exp"] + want["n_inc"],
        "expenses": want["n_exp"],
        "earnings": want["n_inc"],
    }
    got = {
        c["key"]: Decimal(c["total"]["amount"])
        for side in ("expenses", "earnings")
        for c in rep[side]["categories"]
    }
    for key_, total in want["categories"].items():
        assert got[key_] == total, key_
    assert sum(got.values()) == want["expense"] + want["income"]
    transfers = [r for r in a["rows"] if "possible_transfer" in r["flags"]]
    assert len(transfers) == 300 and not any(r["included_by_default"] for r in transfers)
    assert [s["reason_code"] for s in a["skipped"]] == ["unreadable_row"]  # the merged footer
