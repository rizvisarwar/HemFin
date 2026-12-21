"""Parts the reader now ALLOWS (tables, drawings with images, external hyperlinks on sheets) and
the actionable messages for what it still refuses (HEM-033 round 5).

Why these are safe to allow, shown by the tests below:
- for consistent packages (inconsistent ones are refused, see the content-type cases below),
  openpyxl in read-only mode never opens `xl/media`, `xl/drawings` or `xl/tables`
  (`test_openpyxl_never_opens_media_drawings_or_tables`), so images cost only their size cap;
- tables and drawings are XML and go through the same expat guard as a worksheet;
- an external hyperlink is a string in a relationship that nothing follows or stores, and only
  hyperlinks on a worksheet may be external.
Each newly allowed part type has hostile cases next to the good one."""

import io
import os
import time
import zipfile
from collections.abc import Callable
from typing import Any

import openpyxl
import pytest

from hemfin.core.errors import CodedHTTPException
from hemfin.modules.analysis_report import xlsx
from hemfin.modules.analysis_report import xlsx_reader as reader
from test_analysis_hostile import entries
from test_analysis_xlsx import GOOD, with_extra, workbook, zipped

REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"'
MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
PNG = b"\x89PNG\r\n\x1a\n" + b"not really an image" * 20
TABLE = (
    f'<table xmlns="{MAIN}" id="1" name="T1" displayName="T1" ref="A1:C3">'
    '<tableColumns count="3"><tableColumn id="1" name="Date"/>'
    '<tableColumn id="2" name="Text"/><tableColumn id="3" name="Amount"/></tableColumns>'
    "</table>"
).encode()
DRAWING = (
    '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" '
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
    "<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:row>0</xdr:row></xdr:from>"
    '<xdr:pic><xdr:blipFill><a:blip xmlns:r="' + REL + '" r:embed="rId1"/></xdr:blipFill></xdr:pic>'
    "</xdr:oneCellAnchor></xdr:wsDr>"
).encode()


def rel(rid: str, kind: str, target: str, external: bool = False) -> str:
    mode = ' TargetMode="External"' if external else ""
    return f'<Relationship Id="{rid}" Type="{REL}/{kind}" Target="{target}"{mode}/>'


def rels_xml(*items: str) -> bytes:
    return f"<Relationships {PKG}>{''.join(items)}</Relationships>".encode()


def package(
    sheet_rels: list[str] | None = None,
    parts: dict[str, bytes] | None = None,
    overrides: dict[str, str] | None = None,
    defaults: dict[str, str] | None = None,
) -> bytes:
    """A good workbook plus extra parts, sheet relationships and content types."""
    files = entries(workbook(GOOD))
    if sheet_rels is not None:
        files["xl/worksheets/_rels/sheet1.xml.rels"] = rels_xml(*sheet_rels)
    files.update(parts or {})
    add = "".join(
        f'<Default Extension="{e}" ContentType="{t}"/>' for e, t in (defaults or {}).items()
    )
    add += "".join(
        f'<Override PartName="/{p}" ContentType="{t}"/>' for p, t in (overrides or {}).items()
    )
    files["[Content_Types].xml"] = files["[Content_Types].xml"].replace(
        b"</Types>", add.encode() + b"</Types>"
    )
    return zipped(files)


DRAWING_CT = "application/vnd.openxmlformats-officedocument.drawing+xml"
TABLE_CT = "application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"
GOOD_PARTS = {
    "xl/drawings/drawing1.xml": DRAWING,
    "xl/drawings/_rels/drawing1.xml.rels": rels_xml(rel("rId1", "image", "../media/image1.png")),
    "xl/media/image1.png": PNG,
    "xl/tables/table1.xml": TABLE,
}
GOOD_OVERRIDES = {"xl/drawings/drawing1.xml": DRAWING_CT, "xl/tables/table1.xml": TABLE_CT}
GOOD_RELS = [
    rel("rId1", "drawing", "../drawings/drawing1.xml"),
    rel("rId2", "table", "../tables/table1.xml"),
    rel("rId3", "hyperlink", "https://example.test/statement", external=True),
]


def good_package(**changes: Any) -> bytes:
    args: dict[str, Any] = {
        "sheet_rels": GOOD_RELS,
        "parts": dict(GOOD_PARTS),
        "overrides": dict(GOOD_OVERRIDES),
        "defaults": {"png": "image/png"},
    }
    args.update(changes)
    return package(**args)


def refused(data: bytes) -> CodedHTTPException:
    started = time.monotonic()
    with pytest.raises(CodedHTTPException) as exc:
        xlsx.read_in_process(data)
    assert time.monotonic() - started < 5.0
    assert exc.value.status_code == 422
    return exc.value


# ---- the good case, and why it is safe ----


def test_a_workbook_with_a_table_a_logo_and_a_link_is_read() -> None:
    text, _ = xlsx.read_in_process(good_package())
    assert "Corner Market" in text
    text, _ = xlsx.xlsx_to_csv(good_package())  # and through the sandbox
    assert "Corner Market" in text


def test_openpyxl_never_opens_media_drawings_or_tables(monkeypatch: pytest.MonkeyPatch) -> None:
    data = good_package()  # built before the spy is installed
    opened: list[str] = []
    real_open, real_read = zipfile.ZipFile.open, zipfile.ZipFile.read

    def rec(name: Any) -> None:
        opened.append(name if isinstance(name, str) else name.filename)

    def spy_open(self: zipfile.ZipFile, name: Any, *a: Any, **k: Any) -> Any:
        rec(name)
        return real_open(self, name, *a, **k)

    def spy_read(self: zipfile.ZipFile, name: Any, *a: Any, **k: Any) -> bytes:
        rec(name)
        return real_read(self, name, *a, **k)

    monkeypatch.setattr(zipfile.ZipFile, "open", spy_open)
    monkeypatch.setattr(zipfile.ZipFile, "read", spy_read)
    wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True, keep_links=False)
    rows = list(wb.worksheets[0].iter_rows(values_only=True))
    wb.close()
    assert len(rows) == 3
    assert any(n.endswith("worksheets/sheet1.xml") for n in opened)
    assert not [n for n in opened if n.startswith(("xl/media", "xl/drawings", "xl/tables"))]


# ---- the content types openpyxl finds parts by must agree with the relationships ----

SST_CT = "application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"
WORKBOOK_CT = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"
SHEET_CT = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"
STYLES_CT = "application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"
THEME_CT = "application/vnd.openxmlformats-officedocument.theme+xml"


@pytest.mark.parametrize(
    ("part", "ctype"),
    [
        ("xl/tables/table1.xml", SST_CT),  # the reviewer's A12c: shared strings read from a table
        ("xl/tables/table1.xml", WORKBOOK_CT),
        ("xl/tables/table1.xml", SHEET_CT),
        ("xl/drawings/drawing1.xml", STYLES_CT),
        ("xl/drawings/drawing1.xml", THEME_CT),
        ("xl/worksheets/sheet1.xml", SST_CT),  # an allowed part, but not the shared strings
        ("xl/sharedStrings.xml", WORKBOOK_CT),
        ("xl/styles.xml", SHEET_CT),
    ],
)
def test_a_content_type_that_names_another_part_than_the_relationships_is_refused(
    part: str, ctype: str
) -> None:
    data = good_package(overrides={**GOOD_OVERRIDES, part: ctype})
    assert refused(data).code == "unreadable_excel"


def test_the_content_type_check_also_covers_a_default_and_the_template_type() -> None:
    assert refused(good_package(defaults={"png": "image/png", "xml": SST_CT})).code == (
        "unreadable_excel"
    )
    template = "application/vnd.openxmlformats-officedocument.spreadsheetml.template.main+xml"
    data = good_package(overrides={**GOOD_OVERRIDES, "xl/tables/table1.xml": template})
    assert refused(data).code == "unreadable_excel"


def test_the_canonical_content_types_still_pass() -> None:
    data = good_package(
        overrides={
            **GOOD_OVERRIDES,
            "xl/sharedStrings.xml": SST_CT,
            "xl/worksheets/sheet1.xml": SHEET_CT,
            "xl/workbook.xml": WORKBOOK_CT,
        },
        parts={**GOOD_PARTS, "xl/sharedStrings.xml": f'<sst xmlns="{MAIN}"/>'.encode()},
    )
    text, _ = xlsx.read_in_process(data)
    assert "Corner Market" in text


# ---- images ----


def test_an_image_over_its_size_cap_is_refused() -> None:
    parts = dict(GOOD_PARTS)
    parts["xl/media/image1.png"] = b"0" * (reader.MAX_BINARY_PART_BYTES + 1)
    assert refused(good_package(parts=parts)).code == "unreadable_excel"


def test_an_image_declared_as_xml_is_refused() -> None:
    data = good_package(overrides={**GOOD_OVERRIDES, "xl/media/image1.png": "application/xml"})
    assert refused(data).code == "unreadable_excel"


def test_xml_bytes_hiding_in_an_image_part_are_never_parsed_so_they_cost_nothing() -> None:
    parts = dict(GOOD_PARTS)
    parts["xl/media/image1.png"] = b"<c/>" * 1_000_000  # 4 MB: under the cap, never opened
    started = time.monotonic()
    text, _ = xlsx.read_in_process(good_package(parts=parts))
    assert "Corner Market" in text and time.monotonic() - started < 2.0


def test_an_image_with_another_extension_is_refused() -> None:
    parts = {k: v for k, v in GOOD_PARTS.items() if k != "xl/media/image1.png"}
    parts["xl/media/image1.svg"] = b"<svg/>"
    assert refused(good_package(parts=parts)).code == "unreadable_excel"


# ---- drawings ----


def test_a_drawing_with_too_many_elements_is_refused() -> None:
    bomb = b'<xdr:wsDr xmlns:xdr="x">' + b"<xdr:pic/>" * 400_000 + b"</xdr:wsDr>"
    parts = {**GOOD_PARTS, "xl/drawings/drawing1.xml": bomb}
    assert refused(good_package(parts=parts)).code == "too_complex"


def test_a_drawing_nested_too_deep_is_refused() -> None:
    bomb = b"<a>" * 500 + b"</a>" * 500
    parts = {**GOOD_PARTS, "xl/drawings/drawing1.xml": bomb}
    assert refused(good_package(parts=parts)).code == "too_complex"


@pytest.mark.parametrize(
    "drawing_rels",
    [
        rel("rId1", "image", "http://example.test/logo.png", external=True),
        rel("rId1", "image", "../theme/theme1.xml"),
        rel("rId1", "image", "../media/missing.png"),
        rel("rId1", "oleObject", "../media/image1.png"),
        rel("rId1", "hyperlink", "http://example.test/", external=True),
    ],
    ids=["external_image", "not_media", "missing_media", "unknown_type", "external_hyperlink"],
)
def test_drawing_relationships_may_only_point_at_media(drawing_rels: str) -> None:
    parts = {**GOOD_PARTS, "xl/drawings/_rels/drawing1.xml.rels": rels_xml(drawing_rels)}
    assert refused(good_package(parts=parts)).code == "unreadable_excel"


# ---- tables ----


def test_a_table_with_too_many_elements_is_refused() -> None:
    bomb = f'<table xmlns="{MAIN}">'.encode() + b"<tableColumn/>" * 400_000 + b"</table>"
    parts = {**GOOD_PARTS, "xl/tables/table1.xml": bomb}
    assert refused(good_package(parts=parts)).code == "too_complex"


def test_a_table_that_does_not_parse_is_refused() -> None:
    parts = {**GOOD_PARTS, "xl/tables/table1.xml": b"<table><tableColumns></table>"}
    assert refused(good_package(parts=parts)).code == "unreadable_excel"


def test_a_table_relationship_must_point_at_a_table_part() -> None:
    bad = [rel("rId2", "table", "../drawings/drawing1.xml")]
    assert refused(good_package(sheet_rels=bad)).code == "unreadable_excel"


# ---- hyperlinks ----


def test_an_enormous_hyperlink_target_is_refused() -> None:
    long = "https://example.test/" + "a" * 5000
    data = good_package(sheet_rels=[rel("rId3", "hyperlink", long, external=True)])
    assert refused(data).code == "too_complex"


@pytest.mark.parametrize(
    "item",
    [
        rel("rId3", "oleObject", "file:///etc/passwd", external=True),
        rel("rId3", "externalLink", "http://example.test/x.xlsx", external=True),
        rel("rId3", "image", "http://example.test/x.png", external=True),
        rel("rId3", "hyperlink", "../tables/table1.xml"),  # an internal hyperlink relationship
    ],
    ids=["ole_object", "external_link", "external_image", "internal_hyperlink"],
)
def test_only_external_hyperlinks_may_leave_the_package(item: str) -> None:
    assert refused(good_package(sheet_rels=[item])).code == "unreadable_excel"


def test_a_hyperlink_is_not_allowed_outside_a_worksheet() -> None:
    data = with_extra(workbook(GOOD), "xl/_rels/workbook.xml.rels")  # duplicate name: refused
    assert refused(data).code == "unreadable_excel"
    files = entries(workbook(GOOD))
    files["xl/_rels/workbook.xml.rels"] = files["xl/_rels/workbook.xml.rels"].replace(
        b"</Relationships>",
        rel("rId9", "hyperlink", "http://example.test/", True).encode() + b"</Relationships>",
    )
    assert refused(zipped(files)).code == "unreadable_excel"


# ---- messages for what is still refused ----

ACTION = "Remove them, or export the transactions as CSV and upload that."


@pytest.mark.parametrize(
    ("build", "what"),
    [
        (lambda: with_extra(workbook(GOOD), "xl/comments1.xml", b"<c/>"), "comments"),
        (lambda: with_extra(workbook(GOOD), "xl/charts/chart1.xml", b"<c/>"), "charts"),
        (
            lambda: with_extra(workbook(GOOD), "xl/pivotTables/pivotTable1.xml", b"<p/>"),
            "pivot tables",
        ),
        (lambda: with_extra(workbook(GOOD), "customXml/item1.xml", b"<i/>"), "custom data"),
        (
            lambda: with_extra(workbook(GOOD), "xl/externalLinks/externalLink1.xml"),
            "links to other files",
        ),
        (lambda: with_extra(workbook(GOOD), "xl/vbaProject.bin"), "macros"),
        (lambda: with_extra(workbook(GOOD), "xl/embeddings/o.bin"), "embedded objects"),
        (lambda: with_extra(workbook(GOOD), "docProps/thumbnail.jpeg"), "a preview image"),
        (lambda: with_extra(workbook(GOOD), "xl/something/else.xml", b"<s/>"), "content"),
        (
            lambda: good_package(sheet_rels=[rel("rId3", "comments", "../comments1.xml")]),
            "comments",
        ),
        (
            lambda: good_package(
                sheet_rels=[rel("rId3", "externalLink", "http://example.test/x", external=True)]
            ),
            "links to other files",
        ),
    ],
)
def test_refusals_name_the_feature_and_say_what_to_do(
    build: Callable[[], bytes], what: str
) -> None:
    err = refused(build())
    assert err.code == "unreadable_excel"
    assert f"contains {what} that we cannot read" in str(err.detail)
    assert ACTION in str(err.detail)


# ---- Linux only: a raw backslash in a zip entry name ----


@pytest.mark.skipif(os.sep == "\\", reason="zipfile rewrites backslashes to slashes on Windows")
def test_a_raw_backslash_zip_entry_name_is_refused() -> None:
    data = with_extra(workbook(GOOD), "xl\\worksheets\\sheet2.xml", b"<worksheet/>")
    assert refused(data).code == "unreadable_excel"
