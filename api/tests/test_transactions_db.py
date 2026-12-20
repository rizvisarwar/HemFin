"""The merged Transactions list (DB-backed; runs in CI against Postgres)."""

import base64
import json
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest

from authkit import TestKey
from hemfin.core import db
from hemfin.modules.expenses.models import Expense
from hemfin.modules.income.models import IncomeEntry
from test_expenses_income_db import (  # noqa: F401  (the autouse fixture pins today)
    API,
    _cat,
    _entry,
    _household,
    _mk_expense,
    _pin_today,
    _source,
    _user,
)

pytestmark = pytest.mark.db

T0 = datetime(2040, 6, 1, 12, 0, tzinfo=UTC)


async def _insert(rows: list[Expense | IncomeEntry]) -> None:
    async with db.get_session_ctx() as s:
        s.add_all(rows)
        await s.commit()


def _expense(
    space: str,
    user: UUID,
    cat: str,
    day: date,
    created_at: datetime = T0,
    amount: str = "10.00",
    **kw: Any,
) -> Expense:
    return Expense(
        id=kw.pop("id", uuid4()),
        space_id=UUID(space),
        created_by=user,
        category_id=UUID(cat),
        amount=Decimal(amount),
        spent_on=day,
        created_at=created_at,
        **kw,
    )


def _income(
    space: str,
    user: UUID,
    day: date,
    created_at: datetime = T0,
    amount: str = "100.00",
    **kw: Any,
) -> IncomeEntry:
    return IncomeEntry(
        id=kw.pop("id", uuid4()),
        space_id=UUID(space),
        created_by=user,
        amount=Decimal(amount),
        received_on=day,
        created_at=created_at,
        **kw,
    )


async def _get(c: httpx.AsyncClient, h: dict[str, str], space: str, **params: Any) -> dict:
    r = await c.get(f"{API}/{space}/transactions", params=params, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


async def _walk(
    c: httpx.AsyncClient, h: dict[str, str], space: str, limit: int, **params: Any
) -> list[dict]:
    items: list[dict] = []
    cursor: str | None = None
    for _ in range(100):
        body = await _get(
            c, h, space, limit=limit, **({"cursor": cursor} if cursor else {}), **params
        )
        items += body["items"]
        cursor = body["next_cursor"]
        if cursor is None:
            return items
    raise AssertionError("cursor never ended")


async def test_merged_newest_first_with_created_at_and_id_tie_breaks(
    aclient: httpx.AsyncClient, key: TestKey
) -> None:
    sub, h = await _user(aclient, key)
    space = await _household(aclient, h)
    cat = await _cat(aclient, h, space, "food")
    day = date(2040, 6, 10)
    # same date: created_at decides; a full tie falls back to the id, descending
    low, high = sorted([uuid4(), uuid4()])
    rows: list[Expense | IncomeEntry] = [
        _expense(space, sub, cat, date(2040, 6, 9), T0 + timedelta(hours=9)),
        _expense(space, sub, cat, day, T0 + timedelta(minutes=1)),
        _income(space, sub, day, T0 + timedelta(minutes=2)),
        _expense(space, sub, cat, day, T0 + timedelta(minutes=3), id=low),
        _income(space, sub, day, T0 + timedelta(minutes=3), id=high),
        _income(space, sub, date(2040, 6, 11), T0),
    ]
    await _insert(rows)
    items = (await _get(aclient, h, space))["items"]
    got = [(i["date"], i["kind"]) for i in items]
    assert got == [
        ("2040-06-11", "income"),
        ("2040-06-10", "income"),  # the higher id, ties with the expense below on created_at
        ("2040-06-10", "expense"),  # the lower id
        ("2040-06-10", "income"),
        ("2040-06-10", "expense"),
        ("2040-06-09", "expense"),
    ]
    assert [i["id"] for i in items[1:3]] == [str(high), str(low)]


async def test_item_shape_and_decimal_exactness(aclient: httpx.AsyncClient, key: TestKey) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    cat = await _cat(aclient, h, space, "food")
    a = await _mk_expense(aclient, h, space, cat, amount="0.1", merchant="Shop", description="x")
    b = await _mk_expense(aclient, h, space, cat, amount="0.2", spent_on="2040-06-09")
    big = await _mk_expense(aclient, h, space, cat, amount="99999999999999", spent_on="2040-06-08")
    src = (
        await aclient.post(f"{API}/{space}/income-sources", json=_source(name="Acme"), headers=h)
    ).json()
    inc = (
        await aclient.post(
            f"{API}/{space}/income-entries",
            json=_entry(source_id=src["id"], amount="1234.56", received_on="2040-06-12"),
            headers=h,
        )
    ).json()
    bare = (
        await aclient.post(
            f"{API}/{space}/income-entries",
            json=_entry(received_on="2040-06-11", description="Gift"),
            headers=h,
        )
    ).json()
    items = {i["id"]: i for i in (await _get(aclient, h, space))["items"]}
    assert len(items) == 5
    assert [items[x["id"]]["amount"] for x in (a, b, big, inc)] == [
        "0.10",
        "0.20",
        "99999999999999.00",
        "1234.56",
    ]
    assert Decimal(items[a["id"]]["amount"]) + Decimal(items[b["id"]]["amount"]) == Decimal("0.30")
    ex = items[a["id"]]
    assert ex["kind"] == "expense" and ex["currency"] == "SEK" and ex["source"] == "manual"
    assert ex["merchant"] == "Shop" and ex["description"] == "x" and ex["date"] == "2040-06-10"
    assert ex["category"] == {"id": cat, "name": ex["category"]["name"]}
    assert ex["income_source"] is None and ex["contract_id"] is None
    i1 = items[inc["id"]]
    assert i1["kind"] == "income" and i1["date"] == "2040-06-12"
    assert i1["category"] is None and i1["income_source"] == {"id": src["id"], "name": "Acme"}
    assert i1["merchant"] is None and i1["contract_id"] is None
    # no source: nothing in either field
    bare_item = items[bare["id"]]
    assert bare_item["category"] is None and bare_item["income_source"] is None
    assert bare_item["description"] == "Gift"


async def test_cursor_walks_equal_dates_without_gaps_or_repeats(
    aclient: httpx.AsyncClient, key: TestKey
) -> None:
    sub, h = await _user(aclient, key)
    space = await _household(aclient, h)
    cat = await _cat(aclient, h, space, "food")
    day = date(2040, 6, 10)
    # 12 rows on one date, many with an identical created_at, across both tables
    rows: list[Expense | IncomeEntry] = []
    for n in range(12):
        at = T0 + timedelta(minutes=n // 4)
        rows.append(_expense(space, sub, cat, day, at) if n % 2 else _income(space, sub, day, at))
    await _insert(rows)
    full = [i["id"] for i in (await _get(aclient, h, space, limit=100))["items"]]
    assert len(full) == 12 and len(set(full)) == 12
    for size in (1, 2, 3, 5, 11, 12, 13):
        walked = [i["id"] for i in await _walk(aclient, h, space, size)]
        assert walked == full, size


async def test_cursor_is_stable_under_inserts(aclient: httpx.AsyncClient, key: TestKey) -> None:
    sub, h = await _user(aclient, key)
    space = await _household(aclient, h)
    cat = await _cat(aclient, h, space, "food")
    day = date(2040, 6, 10)
    await _insert(
        [_expense(space, sub, cat, day, T0 + timedelta(minutes=n)) for n in range(6)]
        + [_income(space, sub, day, T0 + timedelta(minutes=n, seconds=30)) for n in range(6)]
    )
    first = await _get(aclient, h, space, limit=5)
    seen = [i["id"] for i in first["items"]]
    full_before = [i["id"] for i in (await _get(aclient, h, space, limit=100))["items"]]
    # newer rows land while the user reads: they must not shift or repeat the next page
    newest = await _mk_expense(aclient, h, space, cat, spent_on="2040-06-14")
    await _insert([_income(space, sub, date(2040, 6, 13), T0)])
    # and an older one lands inside the unread part: it shows up exactly once
    older = _income(space, sub, day, T0 + timedelta(minutes=-5))
    await _insert([older])
    rest = await _walk_from(aclient, h, space, first["next_cursor"], 5)
    assert not set(seen) & {i["id"] for i in rest}
    assert newest["id"] not in {i["id"] for i in rest}
    assert [i["id"] for i in rest] == full_before[5:] + [str(older.id)]


async def _walk_from(
    c: httpx.AsyncClient, h: dict[str, str], space: str, cursor: str | None, limit: int
) -> list[dict]:
    items: list[dict] = []
    while cursor:
        body = await _get(c, h, space, limit=limit, cursor=cursor)
        items += body["items"]
        cursor = body["next_cursor"]
    return items


async def test_filters(aclient: httpx.AsyncClient, key: TestKey) -> None:
    sub, h = await _user(aclient, key)
    space = await _household(aclient, h)
    food = await _cat(aclient, h, space, "food")
    other = await _cat(aclient, h, space, "other")
    e_june_food = _expense(space, sub, food, date(2040, 6, 30))
    e_may_food = _expense(space, sub, food, date(2040, 5, 31), source="import")
    e_june_other = _expense(space, sub, other, date(2040, 6, 1), source="import")
    i_june = _income(space, sub, date(2040, 6, 15))
    i_may_import = _income(space, sub, date(2040, 5, 1), source="import")
    i_jan = _income(space, sub, date(2039, 12, 31))
    await _insert([e_june_food, e_may_food, e_june_other, i_june, i_may_import, i_jan])

    async def ids(**p: Any) -> set[str]:
        return {i["id"] for i in (await _get(aclient, h, space, limit=100, **p))["items"]}

    def s(*rows: Expense | IncomeEntry) -> set[str]:
        return {str(r.id) for r in rows}

    assert await ids(month="2040-06") == s(e_june_food, e_june_other, i_june)  # both ends in
    assert await ids(month="2040-05") == s(e_may_food, i_may_import)
    assert await ids(month="2039-12") == s(i_jan)
    assert await ids(month="2041-01") == set()
    assert await ids(kind="expense") == s(e_june_food, e_may_food, e_june_other)
    assert await ids(kind="income") == s(i_june, i_may_import, i_jan)
    assert await ids(source="import") == s(e_may_food, e_june_other, i_may_import)
    assert await ids(source="manual") == s(e_june_food, i_june, i_jan)
    assert await ids(category_id=food) == s(e_june_food, e_may_food)  # income has no category
    assert await ids(category_id=food, kind="income") == set()
    assert await ids(category_id=other, month="2040-06", source="import") == s(e_june_other)
    assert await ids(month="2040-05", kind="income", source="import") == s(i_may_import)
    assert await ids(category_id=str(uuid4())) == set()


async def test_contract_filter_matches_its_expenses_only(
    aclient: httpx.AsyncClient, key: TestKey
) -> None:
    sub, h = await _user(aclient, key)
    space = await _household(aclient, h)
    cat = await _cat(aclient, h, space, "insurance")
    made = await aclient.post(
        f"{API}/{space}/contracts",
        json={
            "category_id": cat,
            "name": "Car insurance",
            "amount": "10.00",
            "frequency": "monthly",
            "start_date": "2040-01-01",
        },
        headers=h,
    )
    assert made.status_code == 201, made.text
    contract = made.json()["id"]
    linked = _expense(space, sub, cat, date(2040, 6, 2), contract_id=UUID(contract))
    await _insert(
        [linked, _expense(space, sub, cat, date(2040, 6, 3)), _income(space, sub, T0.date())]
    )
    got = await _get(aclient, h, space, contract_id=contract)
    assert [i["id"] for i in got["items"]] == [str(linked.id)]
    assert got["items"][0]["contract_id"] == contract
    assert (await _get(aclient, h, space, contract_id=str(uuid4())))["items"] == []


async def test_pagination_edges(aclient: httpx.AsyncClient, key: TestKey) -> None:
    sub, h = await _user(aclient, key)
    space = await _household(aclient, h)
    cat = await _cat(aclient, h, space, "food")
    empty = await _get(aclient, h, space)
    assert empty == {"items": [], "next_cursor": None}
    await _insert(
        [_expense(space, sub, cat, date(2040, 6, 1), T0 + timedelta(seconds=n)) for n in range(26)]
    )
    page = await _get(aclient, h, space)  # the default size is 25
    assert len(page["items"]) == 25 and page["next_cursor"]
    last = await _get(aclient, h, space, cursor=page["next_cursor"])
    assert len(last["items"]) == 1 and last["next_cursor"] is None
    # exactly one full page has no cursor, and a page of one still works
    exact = await _get(aclient, h, space, limit=26)
    assert len(exact["items"]) == 26 and exact["next_cursor"] is None
    one = await _get(aclient, h, space, limit=1)
    assert len(one["items"]) == 1 and one["next_cursor"]
    # a cursor past the end gives an empty page
    past = await _get(aclient, h, space, limit=100, cursor=_cursor(date(2000, 1, 1)))
    assert past == {"items": [], "next_cursor": None}


def _cursor(day: date, created: str = "2000-01-01T00:00:00+00:00", rid: str | None = None) -> str:
    raw = json.dumps([day.isoformat(), created, rid or str(uuid4())]).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


async def test_bad_input_is_422(aclient: httpx.AsyncClient, key: TestKey) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    url = f"{API}/{space}/transactions"
    naive = _cursor(date(2040, 1, 1), created="2040-01-01T00:00:00")
    uid = str(uuid4())

    def raw(value: object) -> str:
        return base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip("=")

    for params in (
        {"cursor": "not-a-cursor"},
        {"cursor": naive},
        # a forged year 1 or 9999 with an offset overflows the UTC conversion
        {"cursor": raw(["0001-01-01", "0001-01-01T00:00:00+01:00", uid])},
        {"cursor": raw(["9999-12-31", "9999-12-31T23:59:59-23:59", uid])},
        {"cursor": "A" * 60_000},
        {"cursor": raw([1, 2, 3])},
        {"cursor": raw(["2040-01-01", "2040-01-01T00:00:00+00:00"])},
        {"cursor": raw(["2040-01-01", "2040-01-01T00:00:00+00:00", uid, "x"])},
        {"cursor": raw({"a": 1})},
        {"cursor": raw(None)},
        {"cursor": raw(["2040-13-01", "2040-01-01T00:00:00+00:00", uid])},
        {"cursor": raw(["2040-01-01", "2040-01-01T00:00:00+00:00", "not-a-uuid"])},
        # the period: month with from or to, a reversed range, a range over three years, bad dates
        {"month": "2040-06", "from": "2040-06-01"},
        {"month": "2040-06", "to": "2040-06-30"},
        {"from": "2040-06-02", "to": "2040-06-01"},
        {"from": "2036-01-01", "to": "2040-01-02"},
        {"from": "June"},
        {"to": "2040-02-30"},
        {"limit": 0},
        {"limit": 101},
        {"month": "2040-13"},
        {"month": "June"},
        {"kind": "transfer"},
        {"source": "bank"},
        {"category_id": "nope"},
    ):
        r = await aclient.get(url, params=params, headers=h)
        assert r.status_code == 422, params
        assert r.headers["content-type"].startswith("application/problem+json"), params


async def test_from_and_to_bounds_are_inclusive_and_each_works_alone(
    aclient: httpx.AsyncClient, key: TestKey
) -> None:
    sub, h = await _user(aclient, key)
    space = await _household(aclient, h)
    cat = await _cat(aclient, h, space, "food")
    rows = {
        d: _expense(space, sub, cat, date.fromisoformat(d))
        for d in ("2040-05-31", "2040-06-01", "2040-06-15", "2040-06-30", "2040-07-01")
    }
    inc = _income(space, sub, date(2040, 6, 30))
    await _insert([*rows.values(), inc])

    async def days(**p: Any) -> set[str]:
        got = (await _get(aclient, h, space, limit=100, **p))["items"]
        return {i["date"] for i in got}

    assert await days(**{"from": "2040-06-01", "to": "2040-06-30"}) == {
        "2040-06-01",
        "2040-06-15",
        "2040-06-30",
    }
    assert await days(**{"from": "2040-06-30", "to": "2040-06-30"}) == {"2040-06-30"}
    assert await days(**{"from": "2040-06-30"}) == {"2040-06-30", "2040-07-01"}
    assert await days(to="2040-06-01") == {"2040-05-31", "2040-06-01"}
    # the widest range is allowed, kind and source still combine, and the cursor walks it
    assert len(await days(**{"from": "2037-06-30", "to": "2040-06-30"})) == 4
    only = await _get(
        aclient, h, space, kind="income", **{"from": "2040-06-01", "to": "2040-06-30"}
    )
    assert [i["id"] for i in only["items"]] == [str(inc.id)]
    walked = await _walk(aclient, h, space, 2, **{"from": "2040-06-01", "to": "2040-06-30"})
    assert len(walked) == 4 and len({i["id"] for i in walked}) == 4


async def test_range_cap_is_three_calendar_years_and_empty_cursor_is_ignored(
    aclient: httpx.AsyncClient, key: TestKey
) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    url = f"{API}/{space}/transactions"
    for start, end, ok in (
        ("2037-06-30", "2040-06-30", True),  # exactly three years
        ("2037-06-30", "2040-07-01", False),  # one day more
        ("2036-02-29", "2039-02-28", True),  # a leap day: three years is 28 February
        ("2036-02-29", "2039-03-01", False),
        ("2036-01-01", "2038-12-31", True),
        ("2020-01-01", "2024-01-01", False),
    ):
        r = await aclient.get(url, params={"from": start, "to": end}, headers=h)
        assert r.status_code == (200 if ok else 422), (start, end)
        if not ok:
            assert r.json()["code"] == "range_too_long"
    # an empty cursor is ignored, like everywhere else in the API
    r = await aclient.get(url, params={"cursor": ""}, headers=h)
    assert r.status_code == 200 and r.json() == {"items": [], "next_cursor": None}


async def test_from_and_to_never_reach_another_space(
    aclient: httpx.AsyncClient, key: TestKey
) -> None:
    sub_a, ha = await _user(aclient, key)
    sub_b, hb = await _user(aclient, key)
    space_a = await _household(aclient, ha)
    space_b = await _household(aclient, hb)
    cat = await _cat(aclient, ha, space_a, "food")
    mine = _expense(space_a, sub_a, cat, date(2040, 6, 10))
    await _insert([mine, _expense(space_b, sub_b, cat, date(2040, 6, 10))])
    period = {"from": "2040-06-01", "to": "2040-06-30"}
    got = await _get(aclient, ha, space_a, **period)
    assert [i["id"] for i in got["items"]] == [str(mine.id)]
    r = await aclient.get(f"{API}/{space_a}/transactions", params=period, headers=hb)
    assert r.status_code == 404


async def test_isolation(aclient: httpx.AsyncClient, key: TestKey) -> None:
    sub_a, ha = await _user(aclient, key)
    sub_b, hb = await _user(aclient, key)
    space_a = await _household(aclient, ha)
    space_b = await _household(aclient, hb)
    cat_a = await _cat(aclient, ha, space_a, "food")
    # system categories are shared; a custom one belongs to one space only
    made = await aclient.post(
        f"{API}/{space_b}/categories", json={"name": "Boats", "kind": "expense"}, headers=hb
    )
    assert made.status_code == 201, made.text
    cat_b = made.json()["id"]
    mine = _expense(space_a, sub_a, cat_a, date(2040, 6, 1))
    theirs = _expense(space_b, sub_b, cat_b, date(2040, 6, 2))
    their_income = _income(space_b, sub_b, date(2040, 6, 3))
    await _insert([mine, theirs, their_income])

    a = await _get(aclient, ha, space_a)
    assert [i["id"] for i in a["items"]] == [str(mine.id)]
    # the other space's custom category id matches nothing here
    assert (await _get(aclient, ha, space_a, category_id=cat_b))["items"] == []
    b = await _get(aclient, hb, space_b)
    assert {i["id"] for i in b["items"]} == {str(theirs.id), str(their_income.id)}

    # a non-member gets 404, with or without a valid cursor, and not 403
    for params in ({}, {"cursor": _cursor(date(2041, 1, 1))}, {"kind": "income"}):
        r = await aclient.get(f"{API}/{space_a}/transactions", params=params, headers=hb)
        assert r.status_code == 404, params
        assert r.headers["content-type"].startswith("application/problem+json")
    # an unknown space looks the same as someone else's
    r = await aclient.get(f"{API}/{uuid4()}/transactions", headers=ha)
    assert r.status_code == 404
    # and no token at all is 401
    assert (await aclient.get(f"{API}/{space_a}/transactions")).status_code == 401


async def test_a_cursor_from_another_space_cannot_leak_rows(
    aclient: httpx.AsyncClient, key: TestKey
) -> None:
    sub_a, ha = await _user(aclient, key)
    sub_b, hb = await _user(aclient, key)
    space_a = await _household(aclient, ha)
    space_b = await _household(aclient, hb)
    cat_a = await _cat(aclient, ha, space_a, "food")
    await _insert(
        [_expense(space_a, sub_a, cat_a, date(2040, 6, n)) for n in range(1, 6)]
        + [_expense(space_b, sub_b, cat_a, date(2040, 6, n)) for n in range(1, 6)]
    )
    page = await _get(aclient, hb, space_b, limit=2)
    ids_b = {i["id"] for i in await _walk(aclient, hb, space_b, 100)}
    other = await _walk_from(aclient, ha, space_a, page["next_cursor"], 100)
    assert other and not {i["id"] for i in other} & ids_b
