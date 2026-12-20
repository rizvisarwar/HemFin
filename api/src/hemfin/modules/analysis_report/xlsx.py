"""Content sniffing and a hardened `.xlsx` reader for the public analysis (HEM-033).

An `.xlsx` is untrusted input from an anonymous visitor, so:
- The type is decided from the bytes, never the file name or the declared content type.
- The zip is scanned first with a bounded read of every entry (the sizes in a zip header can
  lie), capping entries, per-entry and total uncompressed bytes. That stops zip bombs.
- Workbooks with macros, external links, data connections or embedded objects are refused.
- Encrypted workbooks (an OLE container, not a zip) and old `.xls` files are refused.
- openpyxl runs read-only with `data_only=True` and `keep_links=False`: nothing is evaluated,
  no link is followed, and `defusedxml` guards the XML. Sheet size and the number of scanned
  rows are capped, so a sparse sheet that claims a million rows cannot burn CPU.
- The sheet is turned into CSV text in memory and goes through the same pipeline as a CSV.
  Nothing is written to disk.
"""

import csv
import io
import zipfile
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

import openpyxl

from hemfin.core.errors import CodedHTTPException
from hemfin.modules.imports.layout import MAX_COLUMNS
from hemfin.modules.imports.parsing import MAX_CELL_CHARS, MAX_PREAMBLE, MAX_ROWS, unreadable

UNSUPPORTED_DETAIL = "CSV and Excel files are supported for now."

MAX_ZIP_ENTRIES = 500
MAX_ENTRY_BYTES = 20 * 1024 * 1024
MAX_TOTAL_BYTES = 30 * 1024 * 1024
MAX_SHEET_COLUMNS = 256
MAX_SCANNED_ROWS = 25_000
MAX_SHEETS = 50

_OLE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
_ZIP = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")
_OTHER_BINARY = (b"%PDF", b"\x89PNG", b"GIF8", b"\xff\xd8\xff", b"\x1f\x8b", b"Rar!", b"7z\xbc\xaf")
_REFUSED_PARTS = (
    "xl/externallinks/",
    "xl/embeddings/",
    "xl/activex/",
    "xl/connections.xml",
    "vbaproject.bin",
)


def unsupported_format() -> CodedHTTPException:
    return CodedHTTPException(
        422, "unsupported_format", UNSUPPORTED_DETAIL, title="This file type is not supported"
    )


def _excel_error(detail: str) -> CodedHTTPException:
    return unreadable("unreadable_excel", detail)


def sniff(data: bytes) -> str:
    """ "xlsx" or "csv" from the content. Raises 422 for anything that is neither."""
    head = data[:16]
    if head.startswith(_OTHER_BINARY):
        raise unsupported_format()
    if head.startswith(_OLE):
        # An encrypted .xlsx is an OLE container holding an "EncryptedPackage" stream.
        if "EncryptedPackage".encode("utf-16-le") in data:
            raise _excel_error("The Excel file is password protected.")
        raise unsupported_format()  # .xls, .doc and similar
    if head.startswith(_ZIP):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                names = set(zf.namelist())
        except (zipfile.BadZipFile, ValueError, NotImplementedError):
            raise _excel_error("The Excel file could not be opened.") from None
        if "[Content_Types].xml" in names and "xl/workbook.xml" in names:
            return "xlsx"
        raise unsupported_format()  # .docx, .pptx, .zip, ...
    return "csv"


def _scan_zip(zf: zipfile.ZipFile) -> None:
    """Refuse hostile structure and bound the real (not declared) uncompressed size."""
    infos = zf.infolist()
    if len(infos) > MAX_ZIP_ENTRIES:
        raise _excel_error("The Excel file is too complex.")
    total = 0
    for info in infos:
        name = info.filename.lower()
        if name.startswith(("/", "\\")) or ".." in name.split("/"):
            raise _excel_error("The Excel file is not valid.")
        if any(part in name for part in _REFUSED_PARTS):
            raise _excel_error("Excel files with macros or external content are not supported.")
        if info.flag_bits & 0x1:
            raise _excel_error("The Excel file is password protected.")
        entry = 0
        try:
            with zf.open(info) as fh:
                while chunk := fh.read(65536):
                    entry += len(chunk)
                    total += len(chunk)
                    if entry > MAX_ENTRY_BYTES or total > MAX_TOTAL_BYTES:
                        raise _excel_error("The Excel file is too large when unpacked.")
        except (zipfile.BadZipFile, ValueError, NotImplementedError, RuntimeError, EOFError):
            raise _excel_error("The Excel file could not be opened.") from None
    types = zf.read("[Content_Types].xml").lower()
    if b"macroenabled" in types or b"vbaproject" in types:
        raise _excel_error("Excel files with macros are not supported.")


def _text(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        try:
            number = Decimal(repr(value))
        except InvalidOperation:
            return ""
        return format(number, "f") if number.is_finite() else ""
    if isinstance(value, Decimal):
        return format(value, "f") if value.is_finite() else ""
    return " ".join(str(value).split())[:MAX_CELL_CHARS]


def xlsx_to_csv(data: bytes) -> tuple[str, list[str]]:
    """The first visible sheet with data as CSV text, plus warning codes."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            _scan_zip(zf)
    except zipfile.BadZipFile:
        raise _excel_error("The Excel file could not be opened.") from None

    try:
        wb = openpyxl.load_workbook(
            io.BytesIO(data), read_only=True, data_only=True, keep_links=False
        )
    except CodedHTTPException:
        raise
    except Exception:  # openpyxl raises many types for malformed input; no detail is exposed
        raise _excel_error("The Excel file could not be opened.") from None
    try:
        visible = [ws for ws in wb.worksheets if ws.sheet_state == "visible"][:MAX_SHEETS]
        for ws in visible:
            text = _sheet_csv(ws)
            if text is not None:
                warnings = ["sheet_chosen"] if len(visible) > 1 else []
                return text, warnings
    finally:
        wb.close()
    raise unreadable("no_rows", "We found no transaction rows in this file.")


def _sheet_csv(ws: object) -> str | None:
    columns = getattr(ws, "max_column", None)
    if isinstance(columns, int) and columns > MAX_SHEET_COLUMNS:
        raise _excel_error("The sheet is too wide.")
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    kept = scanned = 0
    try:
        for row in ws.iter_rows(values_only=True, max_col=MAX_COLUMNS):  # type: ignore[attr-defined]
            scanned += 1
            if scanned > MAX_SCANNED_ROWS:
                raise unreadable("too_many_rows", f"The file has more than {MAX_ROWS:,} rows.")
            cells = [_text(v) for v in row]
            while cells and not cells[-1]:
                cells.pop()
            if not cells:
                out.write("\n")  # keeps line numbers equal to sheet row numbers
                continue
            kept += 1
            if kept > MAX_ROWS + MAX_PREAMBLE + 1:
                raise unreadable("too_many_rows", f"The file has more than {MAX_ROWS:,} rows.")
            writer.writerow(cells)
    except CodedHTTPException:
        raise
    except Exception:
        raise _excel_error("The Excel file could not be read.") from None
    return out.getvalue() if kept >= 2 else None
