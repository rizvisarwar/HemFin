"""Content sniffing and the hardened xlsx reader (HEM-033). Pure unit tests: no database, no
network. Every value is synthetic. Hostile files are built in memory."""

import io
import zipfile
from datetime import date

import httpx
import openpyxl
import pytest

from hemfin.core.errors import CodedHTTPException
from hemfin.modules.analysis_report import xlsx
from hemfin.modules.analysis_report import xlsx_reader as reader


def workbook(*sheets: list[list[object]], hidden: tuple[int, ...] = ()) -> bytes:
    wb = openpyxl.Workbook()
    wb.remove(wb.active)  # type: ignore[arg-type]
    for i, rows in enumerate(sheets):
        ws = wb.create_sheet(f"S{i + 1}")
        for row in rows:
            ws.append(row)
        if i in hidden:
            ws.sheet_state = "hidden"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def zipped(files: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, content in files.items():
            zf.writestr(name, content)
    return buf.getvalue()


def with_extra(data: bytes, name: str, content: bytes = b"x") -> bytes:
    """A real workbook plus one more zip entry."""
    out = io.BytesIO()
    with (
        zipfile.ZipFile(io.BytesIO(data)) as src,
        zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as dst,
    ):
        for info in src.infolist():
            dst.writestr(info, src.read(info))
        dst.writestr(name, content)
    return out.getvalue()


def refused(data: bytes, code: str, status: int = 422) -> None:
    with pytest.raises(CodedHTTPException) as exc:
        xlsx.read_in_process(data)
    assert (exc.value.status_code, exc.value.code) == (status, code)


GOOD = [
    ["Date", "Text", "Amount"],
    [date(2040, 1, 5), "Corner Market", -64.2],
    [date(2040, 1, 6), "Northwind salary", 28500],
]


# ---- sniffing ----


def test_sniff_by_content_not_name() -> None:
    assert xlsx.sniff(workbook(GOOD)) == "xlsx"
    assert xlsx.sniff(b"Datum;Text;Belopp\n2040-01-01;x;-1,00\n") == "csv"


@pytest.mark.parametrize(
    "data",
    [
        b"%PDF-1.7\n" + b"x" * 50,
        b"\x89PNG\r\n\x1a\n" + b"x" * 50,
        b"\xff\xd8\xff\xe0" + b"x" * 50,
        b"GIF89a" + b"x" * 50,
        b"\x1f\x8b\x08" + b"x" * 50,
        b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"legacy xls or doc" * 5,
        zipped({"word/document.xml": b"<w/>", "[Content_Types].xml": b"<Types/>"}),
        zipped({"a.txt": b"hello"}),
    ],
    ids=["pdf", "png", "jpeg", "gif", "gzip", "xls_or_doc", "docx", "plain_zip"],
)
def test_unsupported_formats_are_422_unsupported_format(data: bytes) -> None:
    with pytest.raises(CodedHTTPException) as exc:
        xlsx.sniff(data)
    assert exc.value.status_code == 422
    assert exc.value.code == "unsupported_format"
    assert exc.value.detail == "CSV and Excel files are supported for now."


def test_encrypted_workbook_is_unreadable_excel() -> None:
    ole = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + "EncryptedPackage".encode("utf-16-le") + b"\0" * 64
    with pytest.raises(CodedHTTPException) as exc:
        xlsx.sniff(ole)
    assert exc.value.code == "unreadable_excel"


def test_truncated_zip_is_unreadable_excel() -> None:
    with pytest.raises(CodedHTTPException) as exc:
        xlsx.sniff(workbook(GOOD)[:60])
    assert exc.value.code == "unreadable_excel"


# ---- reading ----


def test_reads_dates_numbers_and_text_as_csv() -> None:
    text, warnings = xlsx.read_in_process(workbook(GOOD))
    assert warnings == []
    assert text.splitlines() == [
        "Date,Text,Amount",
        "2040-01-05,Corner Market,-64.2",
        "2040-01-06,Northwind salary,28500",
    ]


def test_first_visible_sheet_with_data_and_a_warning_for_several() -> None:
    data = workbook([["only one row"]], GOOD, GOOD)
    text, warnings = xlsx.read_in_process(data)
    assert text.startswith("Date,Text,Amount")
    assert warnings == ["sheet_chosen"]


def test_hidden_sheets_are_skipped() -> None:
    other = [["Date", "Text", "Amount"], [date(2041, 1, 1), "Hidden Shop", -1]]
    text, warnings = xlsx.read_in_process(workbook(other, GOOD, hidden=(0,)))
    assert "Hidden Shop" not in text
    assert warnings == []


def test_blank_rows_keep_sheet_row_numbers() -> None:
    data = workbook([["Date", "Text", "Amount"], [], [date(2040, 1, 5), "Shop", -5]])
    text, _ = xlsx.read_in_process(data)
    assert text.splitlines()[2].startswith("2040-01-05")  # line 3 = sheet row 3


def test_formulas_are_never_evaluated() -> None:
    data = workbook(
        [
            ["Date", "Text", "Amount"],
            [date(2040, 1, 5), "Shop", "=1+1"],
            [date(2040, 1, 6), "Shop", '=HYPERLINK("http://example.test","x")'],
        ]
    )
    text, _ = xlsx.read_in_process(data)
    # With data_only and no cached value a formula cell is empty. Nothing is computed.
    assert "2" not in text.splitlines()[1].split(",")[2:]
    assert "HYPERLINK" not in text


def test_no_rows_is_422() -> None:
    refused(workbook([["just a title"]]), "no_rows")


# ---- hostile files ----


def test_zip_bomb_is_refused_by_real_decompressed_size() -> None:
    base = workbook(GOOD)
    bomb = with_extra(base, "xl/worksheets/sheet9.xml", b"0" * (35 * 1024 * 1024))
    assert len(bomb) < 100_000  # it fits the upload cap, that is the point
    refused(bomb, "unreadable_excel")


def test_too_many_zip_entries() -> None:
    files = {f"xl/x{i}.xml": b"x" for i in range(reader.MAX_ZIP_ENTRIES + 5)}
    files["[Content_Types].xml"] = b"<Types/>"
    files["xl/workbook.xml"] = b"<workbook/>"
    refused(zipped(files), "too_complex")


@pytest.mark.parametrize(
    "name",
    [
        "xl/externalLinks/externalLink1.xml",
        "xl/vbaProject.bin",
        "xl/embeddings/oleObject1.bin",
        "xl/connections.xml",
    ],
)
def test_external_links_macros_and_embedded_objects_are_refused(name: str) -> None:
    refused(with_extra(workbook(GOOD), name), "unreadable_excel")


def test_macro_enabled_content_type_is_refused() -> None:
    with zipfile.ZipFile(io.BytesIO(workbook(GOOD))) as zf:
        files = {n: zf.read(n) for n in zf.namelist()}
    files["[Content_Types].xml"] = files["[Content_Types].xml"].replace(
        b"</Types>",
        b'<Override PartName="/xl/workbook.xml" '
        b'ContentType="application/vnd.ms-excel.sheet.macroEnabled.main+xml"/></Types>',
    )
    refused(zipped(files), "unreadable_excel")


def test_path_traversal_entry_name_is_refused() -> None:
    refused(with_extra(workbook(GOOD), "../evil.xml"), "unreadable_excel")


def test_huge_sheet_width_is_refused() -> None:
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.cell(row=1, column=1, value="Date")
    ws.cell(row=2, column=reader.MAX_SHEET_COLUMNS + 20, value="far away")
    buf = io.BytesIO()
    wb.save(buf)
    refused(buf.getvalue(), "too_complex")


def test_sparse_sheet_claiming_many_rows_is_refused() -> None:
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.cell(row=1, column=1, value="Date")
    ws.cell(row=2, column=1, value="x")
    ws.cell(row=reader.MAX_SCANNED_ROWS + 500, column=1, value="far down")
    buf = io.BytesIO()
    wb.save(buf)
    refused(buf.getvalue(), "too_many_rows")


def test_too_many_data_rows() -> None:
    rows: list[list[object]] = [["Date", "Text", "Amount"]]
    rows += [[date(2040, 1, 1), "Shop", -1]] * 5100
    refused(workbook(rows), "too_many_rows")


# ---- no public route ----


async def test_analyze_needs_a_token_and_no_public_route_exists(
    aclient: httpx.AsyncClient,
) -> None:
    url = "/api/v1/spaces/00000000-0000-4000-8000-000000000001/imports/analyze"
    files = {"file": ("b.csv", b"Date;Text;Amount", "text/csv")}
    r = await aclient.post(url, files=files, data={"ai_consent": "true"})
    assert r.status_code in (401, 403)
    for path in ("/api/v1/public/analyze", "/api/v1/public/analyses"):
        assert (await aclient.post(path, files=files)).status_code == 404
    paths = (await aclient.get("/openapi.json")).json()["paths"]
    assert not [p for p in paths if "/public" in p or "commit-analysis" in p]
