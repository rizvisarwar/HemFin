"""Analysis report and xlsx upload on the authenticated analyse route (HEM-033). DB-backed; the
AI is a fake: no network, no key. Every file and name below is synthetic."""

import hashlib
import io
import logging
from collections.abc import Iterator
from datetime import date
from typing import Any

import httpx
import openpyxl
import pytest
from fastapi import FastAPI

from authkit import TestKey
from hemfin.core.config import Settings, get_settings
from hemfin.modules.contracts.router import get_today
from hemfin.modules.imports.analyzer import get_analyzer_provider
from hemfin.modules.imports.ratelimit import get_limiter
from importkit import GOOD_LAYOUT, FakeAnalyzer, keyword_categoriser
from test_analysis_xlsx import GOOD, workbook, zipped
from test_expenses_income_db import API, _household, _user
from test_import_db import commit, commit_body, csv_text, listing, post_file

TODAY = date(2040, 6, 15)
XLSX_LAYOUT = {
    **GOOD_LAYOUT,
    "delimiter": ",",
    "decimal_separator": ".",
    "thousands_separator": "",
    "balance_column": None,
}


def report_categoriser(descs: list[str], cats: Any) -> list[dict[str, Any]]:
    """The keyword fake plus the model's `report_category` answer."""
    out = keyword_categoriser(descs, cats)
    for item, text in zip(out, descs, strict=True):
        low = text.lower()
        if "netflix" in low:
            key = "subscriptions"
        elif "market" in low:
            key = "groceries"
        elif "cafe" in low:
            key = "dining"
        elif "refund" in low:
            key = "refunds"
        elif "h&m" in low or "shop" in low:
            key = "shopping"
        elif "lön" in low or "salary" in low:
            key = "salary"
        else:
            continue  # no answer: the server falls back from the space category
        item["report_category"] = key
    return out


@pytest.fixture(autouse=True)
def _pin(authed_app: FastAPI) -> Iterator[None]:
    authed_app.dependency_overrides[get_today] = lambda: TODAY
    get_limiter().reset()
    yield
    get_limiter().reset()


def use(app: FastAPI, analyzer: FakeAnalyzer) -> FakeAnalyzer:
    app.dependency_overrides[get_analyzer_provider] = lambda: lambda: analyzer
    return analyzer


@pytest.fixture
def fake(authed_app: FastAPI) -> FakeAnalyzer:
    return use(authed_app, FakeAnalyzer(categoriser=report_categoriser))


def money(v: Any) -> str:
    return str(v["amount"])


def column(report: dict[str, Any], side: str) -> dict[str, dict[str, Any]]:
    return {c["key"]: c for c in report[side]["categories"]}


def csv_file() -> str:
    rows = [f"2040-{m:02d}-05;NETFLIX.COM;-119,00;1,00" for m in (1, 2)]
    rows += [
        "2040-01-14;Lön Northwind;28 500,00;1,00",
        "2040-02-02;ICA MARKET;-100,00;1,00",
        "2040-03-03;CORNER MARKET;-60,00;1,00",
        "2040-03-04;CAFE BONSAI;-42,00;1,00",
        "2040-03-09;H&M ONLINE;-300,00;1,00",
        "2040-03-10;REFUND H&M;150,00;1,00",
    ]
    return csv_text(*rows)


async def analyse_ok(
    c: httpx.AsyncClient, h: dict[str, str], space: str, content: str | bytes, name: str = "b.csv"
) -> dict[str, Any]:
    data = content if isinstance(content, bytes) else content.encode()
    r = await c.post(
        f"{API}/{space}/imports/analyze",
        headers=h,
        files={"file": (name, data, "application/octet-stream")},
        data={"ai_consent": "true"},
    )
    assert r.status_code == 200, r.text
    return r.json()  # type: ignore[no-any-return]


pytestmark = pytest.mark.db


async def test_csv_report_sign_convention_grouping_and_shares(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer
) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    a = await analyse_ok(aclient, h, space, csv_file())
    rep = a["report"]

    assert rep["period"] == {"count": 3, "from": "2040-01", "to": "2040-03"}
    assert rep["counts"] == {"transactions": 8, "expenses": 6, "earnings": 2}
    # Positive amounts are earnings, negative are expenses.
    assert money(rep["earnings"]["total"]) == "28650.00"
    assert money(rep["expenses"]["total"]) == "740.00"
    assert rep["expenses"]["total"]["currency"] == "SEK"

    earn = column(rep, "earnings")
    assert set(earn) == {"salary", "refunds"}
    assert earn["salary"]["name"] == "Salary" and money(earn["salary"]["total"]) == "28500.00"
    assert earn["salary"]["share"] == "0.9948"
    assert earn["refunds"]["share"] == "0.0052"

    exp = column(rep, "expenses")
    assert money(exp["subscriptions"]["total"]) == "238.00"
    assert money(exp["groceries"]["total"]) == "160.00"
    assert money(exp["shopping"]["total"]) == "300.00"
    assert exp["groceries"]["name"] == "Grocery shopping"
    assert exp["dining"]["share"] == "0.0568"
    # Biggest first, and the shares of a column add up to one.
    totals = [float(c["total"]["amount"]) for c in rep["expenses"]["categories"]]
    assert totals == sorted(totals, reverse=True)
    assert sum(float(c["share"]) for c in rep["expenses"]["categories"]) == pytest.approx(
        1.0, abs=0.001
    )
    # Places inside a category are cleaned names with counts.
    assert exp["subscriptions"]["items"] == [
        {"name": "Netflix.Com", "count": 2, "total": {"amount": "238.00", "currency": "SEK"}}
    ]
    assert exp["subscriptions"]["items_truncated"] is False

    # Existing HEM-029 fields are intact, and rows carry the report category.
    assert {"import_id", "summary", "categories", "rows", "skipped"} <= set(a)
    by_desc = {r["description"]: r for r in a["rows"]}
    assert by_desc["Netflix.Com"]["report_category"] == "subscriptions"
    assert by_desc["Lön Northwind"]["report_category"] == "salary"
    assert rep["warnings"] == []


async def test_items_are_capped_at_ten_with_a_truncation_flag(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer
) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    rows = [f"2040-02-{d:02d};SHOP {chr(64 + d)};-{d}0,00;1,00" for d in range(1, 13)]
    a = await analyse_ok(aclient, h, space, csv_text(*rows))
    shopping = column(a["report"], "expenses")["shopping"]
    assert shopping["count"] == 12
    assert len(shopping["items"]) == 10
    assert shopping["items_truncated"] is True and shopping["more_items"] == 2
    amounts = [float(i["total"]["amount"]) for i in shopping["items"]]
    assert amounts == sorted(amounts, reverse=True)


async def test_missing_or_invalid_report_category_falls_back_deterministically(
    aclient: httpx.AsyncClient, key: TestKey, authed_app: FastAPI
) -> None:
    def lying(descs: list[str], cats: Any) -> list[dict[str, Any]]:
        out = keyword_categoriser(descs, cats)
        for item in out:
            item["report_category"] = "salary" if "netflix" in descs[item["index"]].lower() else "x"
        return out

    use(authed_app, FakeAnalyzer(categoriser=lying))
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    a = await analyse_ok(aclient, h, space, csv_file())
    exp = column(a["report"], "expenses")
    # Netflix: "salary" is an earnings key, so it is refused; the space category "Streaming"
    # (subscription.streaming) gives `subscriptions`. ICA is "Food", so `groceries`.
    assert "subscriptions" in exp and "groceries" in exp
    assert set(column(a["report"], "earnings")) == {"salary", "other_income"}  # unknown -> other


async def test_xlsx_report_matches_csv(
    aclient: httpx.AsyncClient, key: TestKey, authed_app: FastAPI
) -> None:
    fake = use(authed_app, FakeAnalyzer(layouts=[XLSX_LAYOUT], categoriser=report_categoriser))
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    rows: list[list[object]] = [["Date", "Text", "Amount"]]
    rows += [[date(2040, 1, 5), "NETFLIX.COM", -119.0], [date(2040, 1, 14), "Lön Northwind", 28500]]
    rows += [[date(2040, 2, 2), "ICA MARKET", -100.5]]
    a = await analyse_ok(aclient, h, space, workbook(rows), "export.xlsx")
    rep = a["report"]
    assert money(rep["earnings"]["total"]) == "28500.00"
    assert money(rep["expenses"]["total"]) == "219.50"
    assert rep["warnings"] == []
    # The AI saw only masked text lines made from the sheet, at most 16 of them.
    assert len(fake.layout_calls[0][0]) <= 16


async def test_xlsx_with_several_sheets_warns(
    aclient: httpx.AsyncClient, key: TestKey, authed_app: FastAPI
) -> None:
    use(authed_app, FakeAnalyzer(layouts=[XLSX_LAYOUT], categoriser=report_categoriser))
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    a = await analyse_ok(aclient, h, space, workbook(GOOD, GOOD), "two.xlsx")
    assert a["report"]["warnings"] == [{"code": "sheet_chosen"}]


async def test_type_is_decided_from_content_not_name(
    aclient: httpx.AsyncClient, key: TestKey, authed_app: FastAPI
) -> None:
    use(authed_app, FakeAnalyzer(layouts=[XLSX_LAYOUT], categoriser=report_categoriser))
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    await analyse_ok(aclient, h, space, workbook(GOOD), "looks-like.csv")  # xlsx named .csv
    use(authed_app, FakeAnalyzer(categoriser=report_categoriser))
    await analyse_ok(aclient, h, space, csv_file(), "looks-like.xlsx")  # csv named .xlsx


def padded_workbook(total: int) -> bytes:
    """A valid workbook of real rows (well under the 5,000-row cap), grown to exactly `total`
    bytes through the zip file comment."""
    rows: list[list[object]] = [GOOD[0]]
    data = workbook(rows)
    while len(data) < total - 60_000:  # distinct, hard-to-compress rows until the base is big
        n = len(rows)
        tag = hashlib.sha256(str(n).encode()).hexdigest()[:20]
        rows.extend(
            [date(2040, 1, 1 + (n + i) % 28), f"Shop {tag}{i}", -(i % 90 + 1)] for i in range(50)
        )
        data = workbook(rows)
    assert len(rows) < 4000
    assert data[-22:-18] == b"PK\x05\x06" and data[-2:] == b"\x00\x00"  # no comment yet
    extra = total - len(data)
    assert 0 < extra < 65_536
    return data[:-2] + extra.to_bytes(2, "little") + b"\x00" * extra


async def test_xlsx_at_exactly_100_000_bytes_is_read_and_one_more_is_413(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer
) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    exact = padded_workbook(100_000)
    assert len(exact) == 100_000
    assert (await post_file(aclient, h, space, exact)).status_code == 200
    over = padded_workbook(100_001)
    r = await post_file(aclient, h, space, over)
    assert (r.status_code, r.json()["code"]) == (413, "file_too_large")
    assert r.json()["detail"] == "The file is larger than 100 KB."


async def test_unsupported_and_hostile_uploads_never_reach_the_ai(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer, authed_app: FastAPI
) -> None:
    authed_app.dependency_overrides[get_settings] = lambda: Settings(  # type: ignore[call-arg]
        _env_file=None, IMPORT_RATE_LIMIT_PER_HOUR=100
    )
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    bomb = zipped(
        {
            "[Content_Types].xml": b"<Types/>",
            "xl/workbook.xml": b"<workbook/>",
            "xl/worksheets/sheet1.xml": b"0" * (35 * 1024 * 1024),
        }
    )
    assert len(bomb) < 100_000
    cases: list[tuple[bytes, int, str]] = [
        (b"%PDF-1.7\n" + b"x" * 80, 422, "unsupported_format"),
        (
            zipped({"word/document.xml": b"<w/>", "[Content_Types].xml": b"<T/>"}),
            422,
            "unsupported_format",
        ),
        (b"\x89PNG\r\n\x1a\n" + b"x" * 80, 422, "unsupported_format"),
        (
            b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + "EncryptedPackage".encode("utf-16-le"),
            422,
            "unreadable_excel",
        ),
        (bomb, 422, "unreadable_excel"),
        (b"a" * 100_001, 413, "file_too_large"),
    ]
    for data, status, code in cases:
        r = await post_file(aclient, h, space, data)
        assert r.headers["content-type"].startswith("application/problem+json")
        assert (r.status_code, r.json()["code"]) == (status, code)
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.append(["Date", "Text", "Amount"])
    ws.append([date(2040, 1, 1), "x", -1])
    ws.cell(row=2, column=400, value="wide")
    buf = io.BytesIO()
    wb.save(buf)
    r = await post_file(aclient, h, space, buf.getvalue())
    assert (r.status_code, r.json()["code"]) == (422, "too_complex")
    assert fake.layout_calls == []
    assert (await post_file(aclient, h, space, workbook(GOOD), consent=None)).status_code == 422


async def test_xlsx_consent_is_required_and_a_stranger_gets_404(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer
) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    r = await post_file(aclient, h, space, workbook(GOOD), consent=None)
    assert (r.status_code, r.json()["code"]) == (422, "consent_required")
    _, stranger = await _user(aclient, key)
    assert (await post_file(aclient, stranger, space, workbook(GOOD))).status_code == 404
    assert fake.layout_calls == []


async def test_analysis_logs_no_content(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer, caplog: pytest.LogCaptureFixture
) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    caplog.set_level(logging.DEBUG)
    await analyse_ok(aclient, h, space, csv_file())
    logged = caplog.text.lower()
    for secret in ("netflix", "northwind", "corner market", "28500", "119,00"):
        assert secret not in logged


# ---- save: category naming ----


async def categories(c: httpx.AsyncClient, h: dict[str, str], space: str) -> dict[str, str]:
    r = await c.get(f"{API}/{space}/categories", headers=h)
    return {i["id"]: i["name"] for i in r.json()["items"]}


async def test_save_keeps_the_report_name_when_no_close_seeded_category(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer
) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    a = await analyse_ok(aclient, h, space, csv_file())
    body = commit_body(a, row_ids=[r["row_id"] for r in a["rows"]])
    first = await commit(aclient, h, space, body)
    assert first.status_code == 201, first.text
    names = await categories(aclient, h, space)
    expenses = {
        e["merchant"]: names[e["category_id"]] for e in await listing(aclient, h, space, "expenses")
    }
    assert expenses["H&M Online"] == "Shopping"  # no seeded match: the report name is kept
    assert expenses["Netflix.Com"] == "Streaming"  # a real space category is untouched
    assert all(e["source"] == "import" for e in await listing(aclient, h, space, "expenses"))

    # Idempotent: a retry returns 200 and creates nothing, not even a second category.
    again = await commit(aclient, h, space, body)
    assert again.status_code == 200 and again.json() == first.json()
    assert list((await categories(aclient, h, space)).values()).count("Shopping") == 1
    assert len(await listing(aclient, h, space, "expenses")) == first.json()["created"]["expenses"]


async def test_a_users_override_wins_over_the_report_name(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer
) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    a = await analyse_ok(aclient, h, space, csv_file())
    food = next(c["id"] for c in a["categories"] if c["key"] == "food")
    hm = next(r for r in a["rows"] if r["description"] == "H&M Online")
    body = commit_body(
        a,
        row_ids=[hm["row_id"]],
        overrides=[{"row_id": hm["row_id"], "category_id": food}],
    )
    assert (await commit(aclient, h, space, body)).status_code == 201
    assert "Shopping" not in (await categories(aclient, h, space)).values()


async def test_a_forged_report_category_cannot_name_a_category_or_cross_kinds(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer
) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    a = await analyse_ok(aclient, h, space, csv_file())
    for row in a["rows"]:
        row["report_category"] = "no-such-key" if row["kind"] == "expense" else "shopping"
    body = commit_body(a, row_ids=[r["row_id"] for r in a["rows"]])
    assert (await commit(aclient, h, space, body)).status_code == 201
    assert "Shopping" not in (await categories(aclient, h, space)).values()
    assert "no-such-key" not in (await categories(aclient, h, space)).values()
