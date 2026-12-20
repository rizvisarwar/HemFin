"""Content sniffing and a hardened `.xlsx` reader for the analysis report (HEM-033).

An `.xlsx` is untrusted input from a signed-in user, so:
- The type is decided from the bytes, never the file name or the declared content type.
- The zip is scanned first with a bounded read of every entry (the sizes in a zip header can
  lie), capping entries, per-entry and total uncompressed bytes. That stops zip bombs.
- Workbooks with macros, external links, data connections or embedded objects are refused.
- Encrypted workbooks (an OLE container, not a zip) and old `.xls` files are refused.
- openpyxl runs read-only with `data_only=True` and `keep_links=False`: nothing is evaluated,
  no link is followed, and `defusedxml` guards the XML.
- One budget covers the WHOLE workbook (sheets probed, rows scanned, cells visited, characters
  read) plus a wall-clock guard, so neither a sparse sheet, a numeric sheet, many empty sheets
  nor a giant shared string can burn CPU or memory. Every cell is cut to the cell limit before
  anything else touches it, and reading stops at the first sheet that has data.
- The sheet is turned into CSV text in memory and goes through the same pipeline as a CSV.
  Nothing is written to disk.
"""

import csv
import io
import re
import time
import zipfile
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

import openpyxl
from openpyxl.worksheet._read_only import ReadOnlyWorksheet

from hemfin.core.errors import CodedHTTPException
from hemfin.modules.imports.layout import MAX_COLUMNS
from hemfin.modules.imports.parsing import MAX_CELL_CHARS, MAX_PREAMBLE, MAX_ROWS, unreadable

UNSUPPORTED_DETAIL = "CSV and Excel files are supported for now."

MAX_ZIP_ENTRIES = 500
MAX_ENTRY_BYTES = 20 * 1024 * 1024
MAX_TOTAL_BYTES = 30 * 1024 * 1024
MAX_SHEET_COLUMNS = 256
MAX_SHARED_STRINGS_BYTES = 8 * 1024 * 1024
# Budget for the whole workbook, not per sheet.
MAX_SCANNED_ROWS = 25_000
MAX_CELLS = 250_000
MAX_CHARS = 900_000
MAX_SHEET_XML_BYTES = 8 * 1024 * 1024
MAX_TAG_BYTES = 4096  # a start tag longer than this is not a real cell or row
MAX_SHEETS_PROBED = 5
MAX_SECONDS = 5.0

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


# A start tag, with quoted attribute values allowed to hold ">" (legal XML).
_ATTRS = rb"""(?:[^<>"']|"[^"]*"|'[^']*')*"""
_START_TAG = re.compile(rb"<(?:[A-Za-z_][\w.\-]*:)?(row|c)(?=[\s/>])" + _ATTRS + rb">")
_ANY_TAG = re.compile(rb"<" + _ATTRS + rb">")
_CELL_REF = re.compile(rb'\br="([A-Za-z]{1,4})\d+"')
_XML_DECL = re.compile(rb'^\s*<\?xml[^>]*?encoding=["\']([^"\']+)["\']')


class _Counts:
    """Rows and cells seen so far in all worksheet parts of the workbook."""

    def __init__(self) -> None:
        self.rows = 0
        self.cells = 0


def _column_number(letters: bytes) -> int:
    n = 0
    for ch in letters.upper():
        n = n * 26 + (ch - 64)
    return n


class _SheetScan:
    """Counts `<row>` and `<c>` start tags in a worksheet part as it streams by, before openpyxl
    builds anything. It refuses a part as soon as a row, or the whole workbook, is over budget,
    or a cell sits beyond the allowed column. Tags are matched with any namespace prefix, and a
    part that is not plain UTF-8 text is refused, so the count cannot be dodged by encoding."""

    def __init__(self, counts: _Counts) -> None:
        self.counts = counts
        self.carry = b""
        self.row_cells = 0
        self.first = True

    def feed(self, chunk: bytes) -> None:
        if self.first:
            self.first = False
            head = chunk[:512]
            if head.startswith((b"\xff\xfe", b"\xfe\xff")) or b"\x00" in head:
                raise _excel_error("The Excel file is not valid.")
            decl = _XML_DECL.match(head)
            if decl and decl.group(1).lower() not in (b"utf-8", b"utf8"):
                raise _excel_error("The Excel file is not valid.")
        buf = self.carry + chunk
        # Keep an unfinished tag (from the last "<") for the next chunk.
        cut = buf.rfind(b"<")
        self.carry = b""
        if cut >= 0 and _ANY_TAG.match(buf, cut) is None:
            buf, self.carry = buf[:cut], buf[cut:]
            if len(self.carry) > MAX_TAG_BYTES:
                raise unreadable("too_complex", "The Excel file is too complex to read.")
        for m in _START_TAG.finditer(buf):
            if m.group(1) == b"row":
                self.counts.rows += 1
                self.row_cells = 0
                if self.counts.rows > MAX_SCANNED_ROWS:
                    raise unreadable("too_many_rows", f"The file has more than {MAX_ROWS:,} rows.")
                continue
            self.row_cells += 1
            self.counts.cells += 1
            ref = _CELL_REF.search(m.group(0))
            too_wide = ref is not None and _column_number(ref.group(1)) > MAX_SHEET_COLUMNS
            if self.row_cells > MAX_SHEET_COLUMNS or too_wide or self.counts.cells > MAX_CELLS:
                raise unreadable("too_complex", "The Excel file is too complex to read.")


def _scan_zip(zf: zipfile.ZipFile) -> None:
    """Refuse hostile structure and bound the real (not declared) uncompressed size."""
    infos = zf.infolist()
    if len(infos) > MAX_ZIP_ENTRIES:
        raise _excel_error("The Excel file is too complex.")
    names = [i.filename for i in infos]
    if len(set(names)) != len(names):
        raise _excel_error("The Excel file is not valid.")  # parsed bytes could differ from scanned
    total = 0
    counts = _Counts()
    for info in infos:
        name = info.filename.lower()
        if name.startswith(("/", "\\")) or ".." in name.split("/"):
            raise _excel_error("The Excel file is not valid.")
        if any(part in name for part in _REFUSED_PARTS):
            raise _excel_error("Excel files with macros or external content are not supported.")
        if info.flag_bits & 0x1:
            raise _excel_error("The Excel file is password protected.")
        # Every XML part is scanned and capped like a worksheet: the workbook's relationships can
        # point a "sheet" at any part name, so the name cannot be trusted.
        is_sheet = name.endswith(".xml")
        if name == "xl/sharedstrings.xml":
            limit = MAX_SHARED_STRINGS_BYTES
        elif is_sheet:
            limit = MAX_SHEET_XML_BYTES
        else:
            limit = MAX_ENTRY_BYTES
        entry = 0
        sheet = _SheetScan(counts) if is_sheet else None
        try:
            with zf.open(info) as fh:
                while chunk := fh.read(65536):
                    entry += len(chunk)
                    total += len(chunk)
                    if entry > limit or total > MAX_TOTAL_BYTES:
                        raise _excel_error("The Excel file is too large when unpacked.")
                    if sheet is not None:
                        sheet.feed(chunk)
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
    # Cut BEFORE normalising: never split or join a full-length string from the file.
    raw = value if isinstance(value, str) else str(value)
    return " ".join(raw[:MAX_CELL_CHARS].split())


class _Budget:
    """One budget for the whole workbook plus a wall-clock guard."""

    def __init__(self) -> None:
        self.deadline = time.monotonic() + MAX_SECONDS
        self.rows = 0
        self.cells = 0
        self.chars = 0

    def row(self, cells: list[str]) -> None:
        self.rows += 1
        self.cells += len(cells)
        self.chars += sum(len(c) for c in cells)
        if self.rows > MAX_SCANNED_ROWS:
            raise unreadable("too_many_rows", f"The file has more than {MAX_ROWS:,} rows.")
        if self.cells > MAX_CELLS or self.chars > MAX_CHARS or time.monotonic() > self.deadline:
            raise unreadable("too_complex", "The Excel file is too complex to read.")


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
    budget = _Budget()
    try:
        visible = [ws for ws in wb.worksheets if ws.sheet_state == "visible"]
        for ws in visible[:MAX_SHEETS_PROBED]:  # stops at the first sheet with data
            text = _sheet_csv(ws, budget)
            if text is not None:
                return text, (["sheet_chosen"] if len(visible) > 1 else [])
    finally:
        wb.close()
    raise unreadable("no_rows", "We found no transaction rows in this file.")


def _sheet_csv(ws: ReadOnlyWorksheet, budget: _Budget) -> str | None:
    columns = ws.max_column
    if isinstance(columns, int) and columns > MAX_SHEET_COLUMNS:
        raise _excel_error("The sheet is too wide.")
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    kept = 0
    try:
        for row in ws.iter_rows(values_only=True, max_col=min(MAX_COLUMNS, columns or MAX_COLUMNS)):
            cells = [_text(v) for v in row]
            while cells and not cells[-1]:
                cells.pop()
            budget.row(cells)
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
