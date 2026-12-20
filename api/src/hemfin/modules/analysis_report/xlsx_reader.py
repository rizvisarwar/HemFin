"""The `.xlsx` reader proper (HEM-033). It runs inside a sandboxed child process (`sandbox.py`),
so it imports nothing from the web framework or the app settings, and it reports problems with
the plain `Refused` exception.

An `.xlsx` is untrusted input from a signed-in user. Defence in layers:

1. **Package structure from the zip's own contents, not from names.** Only an explicit
   allow-list of parts is accepted. `[Content_Types].xml` and every `.rels` part are parsed;
   a relationship that is external, or that points a worksheet anywhere but
   `xl/worksheets/<name>.xml`, or that is of a type we do not read, refuses the workbook. A
   part that is not on the allow-list is refused whether or not anything references it.
2. **One tokenizer for the guard and the consumer.** Every XML part is streamed through
   `xml.parsers.expat` (the parser openpyxl uses) before openpyxl sees it. DTDs and entities
   are refused. The guard counts EVERY element start tag, tracks cells per row and the column
   index, nesting depth and attribute sizes, and stops at the first violation. Comments, CDATA,
   namespace prefixes and encodings are handled by the parser, so they cannot hide anything.
   A part that does not parse is refused.
3. **Bounded bytes.** Entry count, per-entry and total decompressed size (read in chunks, the
   sizes in a zip header can lie), duplicate names, traversal names, encrypted entries.
4. **openpyxl** read-only with `data_only=True` and `keep_links=False`: nothing is evaluated and
   no link is followed. One budget covers the whole workbook (rows, cells, characters, 5 s) and
   reading stops at the first sheet that has data.
5. The caller runs all of this in a child process with a wall-clock timeout and, where the OS
   supports it, memory and CPU limits.
"""

import csv
import io
import posixpath
import re
import time
import zipfile
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from xml.parsers import expat

import openpyxl
from openpyxl.worksheet._read_only import ReadOnlyWorksheet

from hemfin.modules.imports.layout import MAX_COLUMNS

# Same values as hemfin.modules.imports.parsing (a test keeps them equal). They are repeated
# here so the child process does not import the web stack.
MAX_ROWS = 5000
MAX_PREAMBLE = 25
MAX_CELL_CHARS = 1000

MAX_ZIP_ENTRIES = 500
MAX_ENTRY_BYTES = 20 * 1024 * 1024
MAX_TOTAL_BYTES = 30 * 1024 * 1024
MAX_XML_PART_BYTES = 8 * 1024 * 1024  # every XML part, whatever its name
MAX_BINARY_PART_BYTES = 5 * 1024 * 1024  # images and printer settings: never opened, only read once
MAX_SHEET_COLUMNS = 256
# Budget for the whole workbook, not per sheet or per part.
MAX_ELEMENTS = 300_000
MAX_CELLS = 250_000
MAX_SCANNED_ROWS = 25_000
MAX_DEPTH = 32
MAX_ATTRS = 64
MAX_ATTR_CHARS = 4096
MAX_CHARS = 900_000
MAX_SHEETS_PROBED = 5
MAX_SECONDS = 5.0
CHUNK = 64 * 1024


class Refused(Exception):
    """The workbook is refused. `code` is the problem code; `detail` is safe to show."""

    def __init__(self, code: str, detail: str) -> None:
        super().__init__(detail)
        self.code = code
        self.detail = detail


def _bad(detail: str = "The Excel file is not valid.") -> Refused:
    return Refused("unreadable_excel", detail)


def _complex() -> Refused:
    return Refused("too_complex", "The Excel file is too complex to read.")


# ---- the expat guard ----


class Counts:
    """Totals across every XML part of the workbook."""

    def __init__(self) -> None:
        self.elements = 0
        self.rows = 0
        self.cells = 0


_CELL_REF = re.compile(r"([A-Za-z]{1,4})[0-9]+")


def _column_number(letters: str) -> int:
    n = 0
    for ch in letters.upper():
        n = n * 26 + (ord(ch) - 64)
    return n


class Guard:
    """Streams one XML part through expat and enforces the budget. `collect`, when given,
    receives `(local_name, attributes)` for every element (used for the small package parts)."""

    def __init__(self, counts: Counts, collect: list[tuple[str, dict[str, str]]] | None = None):
        self.counts = counts
        self.collect = collect
        self.depth = 0
        self.row_cells = 0
        parser = expat.ParserCreate()
        parser.ordered_attributes = True
        parser.StartElementHandler = self._start
        parser.EndElementHandler = self._end
        parser.StartDoctypeDeclHandler = self._refuse_dtd
        parser.EntityDeclHandler = self._refuse_dtd
        parser.ExternalEntityRefHandler = self._refuse_entity
        parser.SetParamEntityParsing(expat.XML_PARAM_ENTITY_PARSING_NEVER)
        self.parser = parser

    @staticmethod
    def _refuse_dtd(*_: object) -> None:
        raise _bad()

    @staticmethod
    def _refuse_entity(*_: object) -> int:
        raise _bad()

    def _end(self, _name: str) -> None:
        self.depth -= 1

    def _start(self, name: str, attrs: list[str]) -> None:
        counts = self.counts
        counts.elements += 1
        self.depth += 1
        if counts.elements > MAX_ELEMENTS or self.depth > MAX_DEPTH:
            raise _complex()
        values = attrs[1::2]
        if len(values) > MAX_ATTRS or any(len(v) > MAX_ATTR_CHARS for v in values):
            raise _complex()
        local = name.rsplit(":", 1)[-1]
        if local == "row":
            counts.rows += 1
            self.row_cells = 0
            if counts.rows > MAX_SCANNED_ROWS:
                raise Refused("too_many_rows", f"The file has more than {MAX_ROWS:,} rows.")
        elif local == "c":
            counts.cells += 1
            self.row_cells += 1
            if counts.cells > MAX_CELLS or self.row_cells > MAX_SHEET_COLUMNS:
                raise _complex()
            for key, value in zip(attrs[0::2], values, strict=True):
                if key == "r":
                    ref = _CELL_REF.fullmatch(value)
                    if ref and _column_number(ref.group(1)) > MAX_SHEET_COLUMNS:
                        raise _complex()
        if self.collect is not None:
            self.collect.append((local, dict(zip(attrs[0::2], values, strict=True))))

    def feed(self, chunk: bytes, final: bool = False) -> None:
        try:
            self.parser.Parse(chunk, final)
        except expat.ExpatError:
            raise _bad("The Excel file could not be read.") from None


# ---- package structure ----

_FIXED_PARTS = frozenset(
    {
        "[Content_Types].xml",
        "_rels/.rels",
        "xl/workbook.xml",
        "xl/_rels/workbook.xml.rels",
        "xl/sharedStrings.xml",
        "xl/styles.xml",
        "xl/calcChain.xml",
        "docProps/core.xml",
        "docProps/app.xml",
        "docProps/custom.xml",
    }
)
_NAME = r"[A-Za-z0-9_\-]{1,64}"
_PART_PATTERNS = (
    re.compile(r"xl/theme/theme\d{1,3}\.xml"),
    re.compile(rf"xl/worksheets/{_NAME}\.xml"),
    re.compile(rf"xl/worksheets/_rels/{_NAME}\.xml\.rels"),
    re.compile(rf"xl/printerSettings/{_NAME}\.bin"),
    re.compile(rf"xl/drawings/{_NAME}\.xml"),
    re.compile(rf"xl/drawings/_rels/{_NAME}\.xml\.rels"),
    re.compile(rf"xl/tables/{_NAME}\.xml"),
    re.compile(rf"xl/media/{_NAME}\.(?:png|jpe?g|gif)"),
)
_SHEET_PART = re.compile(rf"xl/worksheets/{_NAME}\.xml")
_THEME_PART = re.compile(r"xl/theme/theme\d{1,3}\.xml")
_PRINTER_PART = re.compile(rf"xl/printerSettings/{_NAME}\.bin")
_DRAWING_PART = re.compile(rf"xl/drawings/{_NAME}\.xml")
_TABLE_PART = re.compile(rf"xl/tables/{_NAME}\.xml")
_MEDIA_PART = re.compile(rf"xl/media/{_NAME}\.(?:png|jpe?g|gif)")
_REFUSED_FRAGMENTS = ("externallink", "vbaproject", "embeddings", "activex", "connections")

# What a refused part or relationship is called in the message the user sees.
_WHAT_BY_NAME = (
    ("xl/comments", "comments"),
    ("xl/threadedcomments", "comments"),
    ("xl/persons", "comments"),
    ("xl/drawings/vmldrawing", "comments"),
    ("xl/charts", "charts"),
    ("xl/chartsheets", "charts"),
    ("xl/pivot", "pivot tables"),
    ("xl/slicer", "slicers"),
    ("xl/diagrams", "diagrams"),
    ("xl/ctrlprops", "form controls"),
    ("xl/metadata", "dynamic-array data"),
    ("customxml", "custom data"),
    ("xl/embeddings", "embedded objects"),
    ("xl/activex", "embedded objects"),
    ("xl/externallinks", "links to other files"),
    ("xl/vbaproject", "macros"),
    ("xl/connections", "data connections"),
    ("docprops/thumbnail", "a preview image"),
)
_WHAT_BY_TYPE = {
    "comments": "comments",
    "vmlDrawing": "comments",
    "threadedComment": "comments",
    "chart": "charts",
    "chartsheet": "charts",
    "pivotTable": "pivot tables",
    "externalLink": "links to other files",
    "oleObject": "embedded objects",
    "customXml": "custom data",
    "vbaProject": "macros",
    "connections": "data connections",
    "sheetMetadata": "dynamic-array data",
    "hyperlink": "links",
}


def _unsupported(what: str = "content") -> Refused:
    return _bad(
        f"This Excel file contains {what} that we cannot read. Remove them, or export the "
        "transactions as CSV and upload that."
    )


def _what_for_name(name: str) -> str:
    low = name.lower()
    for prefix, what in _WHAT_BY_NAME:
        if low.startswith(prefix):
            return what
    return "content"


def _allowed(name: str) -> bool:
    return name in _FIXED_PARTS or any(p.fullmatch(name) for p in _PART_PATTERNS)


def _is_xml(name: str) -> bool:
    return name.endswith((".xml", ".rels"))


def _resolve(base_dir: str, target: str) -> str:
    """The part name a relationship target points at (absolute or relative to `base_dir`)."""
    joined = target[1:] if target.startswith("/") else posixpath.join(base_dir, target)
    resolved = posixpath.normpath(joined)
    if resolved.startswith(("..", "/")) or "\\" in resolved:
        raise _bad()
    return resolved


def _check_rels(
    items: list[tuple[str, dict[str, str]]],
    base_dir: str,
    names: set[str],
    allowed_types: dict[str, re.Pattern[str] | str],
    external_ok: frozenset[str] = frozenset(),
) -> None:
    """`external_ok` lists the relationship types that may point outside the package (only a
    worksheet's hyperlinks). Such a target is a string we store nowhere and never open."""
    for local, attrs in items:
        if local == "Relationships":
            continue
        if local != "Relationship":
            raise _bad()
        kind = attrs.get("Type", "").rsplit("/", 1)[-1]
        if attrs.get("TargetMode", "Internal").lower() != "internal":
            if kind in external_ok and attrs.get("Target"):
                continue
            raise _unsupported(_WHAT_BY_TYPE.get(kind, "links to other files"))
        rule = allowed_types.get(kind)
        if rule is None:
            raise _unsupported(_WHAT_BY_TYPE.get(kind, "content"))
        target = _resolve(base_dir, attrs.get("Target", ""))
        ok = rule.fullmatch(target) if isinstance(rule, re.Pattern) else target == rule
        if not ok or target not in names:
            raise _unsupported(_WHAT_BY_TYPE.get(kind, "content"))


# The content types openpyxl uses to FIND a part (it looks the workbook, shared strings, styles
# and theme up by content type, not by the relationships the guard checks). Each may only name
# its one canonical part, so the two views of the package cannot disagree.
_FINDS_BY_TYPE: tuple[tuple[str, re.Pattern[str] | str], ...] = (
    ("spreadsheetml.sheet.main+xml", "xl/workbook.xml"),
    ("spreadsheetml.template.main+xml", "xl/workbook.xml"),
    ("spreadsheetml.worksheet+xml", _SHEET_PART),
    ("spreadsheetml.sharedstrings+xml", "xl/sharedStrings.xml"),
    ("spreadsheetml.styles+xml", "xl/styles.xml"),
    ("theme+xml", _THEME_PART),
)


def _check_found_by_type(ctype: str, part: str | None) -> None:
    """`part` is the Override's part name (no leading slash), or None for a Default."""
    for marker, expected in _FINDS_BY_TYPE:
        if marker not in ctype:
            continue
        if part is None:  # a Default would apply the type to every part with that extension
            raise _bad()
        ok = expected.fullmatch(part) if isinstance(expected, re.Pattern) else part == expected
        if not ok:
            raise _bad()


def _check_content_types(items: list[tuple[str, dict[str, str]]], names: set[str]) -> None:
    defaults: dict[str, str] = {}
    overrides: dict[str, str] = {}
    for local, attrs in items:
        ctype = attrs.get("ContentType", "").lower()
        if "macroenabled" in ctype or "vbaproject" in ctype:
            raise _bad("Excel files with macros are not supported.")
        if local == "Default":
            defaults[attrs.get("Extension", "").lower()] = ctype
            _check_found_by_type(ctype, None)
        elif local == "Override":
            part = attrs.get("PartName", "")
            overrides[part] = ctype
            _check_found_by_type(ctype, part.lstrip("/"))
    for name in names:
        if _is_xml(name) or name.endswith("/"):
            continue
        ctype = overrides.get("/" + name) or defaults.get(name.rsplit(".", 1)[-1].lower(), "")
        if "xml" in ctype:  # a "binary" part that is declared as XML would be read as XML
            raise _bad()


def _scan_package(zf: zipfile.ZipFile) -> None:
    """Allow-list, bounded bytes, relationship rules, and the expat guard on every XML part."""
    infos = zf.infolist()
    if len(infos) > MAX_ZIP_ENTRIES:
        raise _complex()
    names_list = [i.filename for i in infos]
    names = set(names_list)
    if len(names) != len(names_list):
        raise _bad()  # parsed bytes could differ from scanned bytes
    for info in infos:
        name = info.filename
        low = name.lower()
        if name.startswith(("/", "\\")) or "\\" in name or ".." in name.split("/"):
            raise _bad()
        if any(f in low for f in _REFUSED_FRAGMENTS):
            raise _unsupported(_what_for_name(name))
        if info.flag_bits & 0x1:
            raise _bad("The Excel file is password protected.")
        if name.endswith("/"):
            continue
        if not _allowed(name):
            raise _unsupported(_what_for_name(name))
    for required in ("[Content_Types].xml", "_rels/.rels", "xl/workbook.xml"):
        if required not in names:
            raise _bad()

    counts = Counts()
    total = 0
    collected: dict[str, list[tuple[str, dict[str, str]]]] = {}
    for info in infos:
        name = info.filename
        if name.endswith("/"):
            continue
        is_xml = _is_xml(name)
        limit = MAX_XML_PART_BYTES if is_xml else MAX_BINARY_PART_BYTES
        guard = None
        if is_xml:
            items: list[tuple[str, dict[str, str]]] | None = None
            if name == "[Content_Types].xml" or name.endswith(".rels"):
                items = collected.setdefault(name, [])
            guard = Guard(counts, items)
        entry = 0
        try:
            with zf.open(info) as fh:
                while chunk := fh.read(CHUNK):
                    entry += len(chunk)
                    total += len(chunk)
                    if entry > limit or total > MAX_TOTAL_BYTES:
                        raise _bad("The Excel file is too large when unpacked.")
                    if guard is not None:
                        guard.feed(chunk)
        except (zipfile.BadZipFile, ValueError, NotImplementedError, RuntimeError, EOFError):
            raise _bad("The Excel file could not be opened.") from None
        if guard is not None:
            guard.feed(b"", final=True)

    _check_content_types(collected["[Content_Types].xml"], names)
    _check_rels(
        collected["_rels/.rels"],
        "",
        names,
        {
            "officeDocument": "xl/workbook.xml",
            "core-properties": "docProps/core.xml",
            "extended-properties": "docProps/app.xml",
            "custom-properties": "docProps/custom.xml",
        },
    )
    if "xl/_rels/workbook.xml.rels" not in names:
        raise _bad()
    _check_rels(
        collected["xl/_rels/workbook.xml.rels"],
        "xl",
        names,
        {
            "worksheet": _SHEET_PART,
            "styles": "xl/styles.xml",
            "sharedStrings": "xl/sharedStrings.xml",
            "theme": _THEME_PART,
            "calcChain": "xl/calcChain.xml",
        },
    )
    for name, items in collected.items():
        if name.startswith("xl/worksheets/_rels/"):
            _check_rels(
                items,
                "xl/worksheets",
                names,
                {
                    "printerSettings": _PRINTER_PART,
                    "drawing": _DRAWING_PART,
                    "table": _TABLE_PART,
                },
                external_ok=frozenset({"hyperlink"}),
            )
        elif name.startswith("xl/drawings/_rels/"):
            _check_rels(items, "xl/drawings", names, {"image": _MEDIA_PART})


# ---- reading ----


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
    """One budget for the whole workbook plus a wall-clock guard (defence behind the guard)."""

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
            raise Refused("too_many_rows", f"The file has more than {MAX_ROWS:,} rows.")
        if self.cells > MAX_CELLS or self.chars > MAX_CHARS or time.monotonic() > self.deadline:
            raise _complex()


def read(data: bytes) -> tuple[str, list[str]]:
    """The first visible sheet with data as CSV text, plus warning codes. Raises `Refused`."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            _scan_package(zf)
    except zipfile.BadZipFile:
        raise _bad("The Excel file could not be opened.") from None

    try:
        wb = openpyxl.load_workbook(
            io.BytesIO(data), read_only=True, data_only=True, keep_links=False
        )
    except Refused:
        raise
    except Exception:  # openpyxl raises many types for malformed input; no detail is exposed
        raise _bad("The Excel file could not be opened.") from None
    budget = _Budget()
    try:
        visible = [ws for ws in wb.worksheets if ws.sheet_state == "visible"]
        for ws in visible[:MAX_SHEETS_PROBED]:  # stops at the first sheet with data
            text = _sheet_csv(ws, budget)
            if text is not None:
                return text, (["sheet_chosen"] if len(visible) > 1 else [])
    finally:
        wb.close()
    raise Refused("no_rows", "We found no transaction rows in this file.")


def _sheet_csv(ws: ReadOnlyWorksheet, budget: _Budget) -> str | None:
    columns = ws.max_column
    if isinstance(columns, int) and columns > MAX_SHEET_COLUMNS:
        raise _bad("The sheet is too wide.")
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
                raise Refused("too_many_rows", f"The file has more than {MAX_ROWS:,} rows.")
            writer.writerow(cells)
    except Refused:
        raise
    except Exception:
        raise _bad("The Excel file could not be read.") from None
    return out.getvalue() if kept >= 2 else None
