"""The merged Transactions list: expenses and income entries, newest first.

Order is (date, created_at, id), all descending, which is a total order across both tables
because ids are UUIDs. Each table is read with the same keyset condition and the same limit
(`limit + 1` rows, on a matching index), then the two short lists are merged in memory. A page
therefore costs two index scans of at most `limit + 1` rows each, never a full sort, and the
category and income source names come from joins, so there is no N+1.
"""

import base64
import heapq
import json
from datetime import UTC, date, datetime
from itertools import islice
from typing import Any
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import Select, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from hemfin.core.dates import check_range
from hemfin.core.errors import CodedHTTPException
from hemfin.modules.categories.models import Category
from hemfin.modules.dashboard.service import month_bounds
from hemfin.modules.expenses.models import Expense
from hemfin.modules.income.models import IncomeEntry, IncomeSource
from hemfin.modules.transactions.schemas import (
    TransactionCategory,
    TransactionIncomeSource,
    TransactionKind,
    TransactionOut,
    TransactionSource,
)

Key = tuple[date, datetime, UUID]


def encode_cursor(key: Key) -> str:
    day, created_at, row_id = key
    raw = json.dumps([day.isoformat(), created_at.isoformat(), str(row_id)]).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str) -> Key:
    try:
        padded = cursor + "=" * (-len(cursor) % 4)
        day, created, rid = json.loads(base64.urlsafe_b64decode(padded.encode()))
        created_at = datetime.fromisoformat(created)
        if created_at.tzinfo is None:
            raise ValueError("naive")
        # Convert here: a forged year 1 or 9999 with an offset overflows, and that must be a 422.
        return date.fromisoformat(day), created_at.astimezone(UTC), UUID(rid)
    except Exception:
        raise HTTPException(422, detail="Invalid cursor.") from None


def _expense_query(space_id: UUID) -> Select[*tuple[Any, ...]]:
    return (
        select(
            Expense.id,
            Expense.spent_on.label("day"),
            Expense.created_at,
            Expense.amount,
            Expense.currency,
            Expense.description,
            Expense.merchant,
            Expense.source,
            Expense.contract_id,
            Expense.member_user_id,
            Category.id.label("category_id"),
            Category.name.label("category_name"),
        )
        .join(Category, Category.id == Expense.category_id)
        .where(Expense.space_id == space_id)
    )


def _income_query(space_id: UUID) -> Select[*tuple[Any, ...]]:
    return (
        select(
            IncomeEntry.id,
            IncomeEntry.received_on.label("day"),
            IncomeEntry.created_at,
            IncomeEntry.amount,
            IncomeEntry.currency,
            IncomeEntry.description,
            IncomeEntry.source,
            IncomeEntry.source_id,
            IncomeEntry.member_user_id,
            IncomeSource.name.label("source_name"),
        )
        .outerjoin(
            IncomeSource,
            (IncomeSource.id == IncomeEntry.source_id) & (IncomeSource.space_id == space_id),
        )
        .where(IncomeEntry.space_id == space_id)
    )


def _expense_out(r: Any) -> TransactionOut:
    return TransactionOut(
        id=r.id,
        kind=TransactionKind.expense,
        date=r.day,
        amount=r.amount,
        currency=r.currency,
        description=r.description,
        merchant=r.merchant,
        category=TransactionCategory(id=r.category_id, name=r.category_name),
        source=TransactionSource(r.source),
        contract_id=r.contract_id,
        income_source=None,
        member_user_id=r.member_user_id,
        created_at=r.created_at,
    )


def _income_out(r: Any) -> TransactionOut:
    return TransactionOut(
        id=r.id,
        kind=TransactionKind.income,
        date=r.day,
        amount=r.amount,
        currency=r.currency,
        description=r.description,
        merchant=None,
        category=None,
        source=TransactionSource(r.source),
        contract_id=None,
        income_source=(
            TransactionIncomeSource(id=r.source_id, name=r.source_name)
            if r.source_name is not None
            else None
        ),
        member_user_id=r.member_user_id,
        created_at=r.created_at,
    )


MAX_RANGE_YEARS = 3


def _add_years(day: date, years: int) -> date:
    """The same calendar day `years` later (29 February becomes 28 February)."""
    try:
        return day.replace(year=day.year + years)
    except ValueError:
        return day.replace(year=day.year + years, day=28)


def _period(
    month: str | None, from_: date | None, to: date | None
) -> tuple[date | None, date | None]:
    """The inclusive date bounds: one month, or from and/or to. Both ways at once is a 422."""
    if month is not None:
        if from_ is not None or to is not None:
            raise CodedHTTPException(422, "invalid_period", "Use month, or from and to, not both.")
        return month_bounds(month)
    check_range(from_, to)
    if from_ is not None and to is not None and to > _add_years(from_, MAX_RANGE_YEARS):
        raise CodedHTTPException(422, "range_too_long", "The range can span at most 3 years.")
    return from_, to


def _key(t: TransactionOut) -> Key:
    return t.date, t.created_at, t.id


async def list_transactions_page(
    session: AsyncSession,
    *,
    space_id: UUID,
    limit: int,
    cursor: str | None,
    month: str | None = None,
    from_: date | None = None,
    to: date | None = None,
    kind: TransactionKind | None = None,
    category_id: UUID | None = None,
    contract_id: UUID | None = None,
    source: TransactionSource | None = None,
) -> tuple[list[TransactionOut], str | None]:
    after = decode_cursor(cursor) if cursor else None
    lo, hi = _period(month, from_, to)

    # Income entries have no category and no contract, so those filters leave only expenses.
    want_expenses = kind in (None, TransactionKind.expense)
    want_income = (
        kind in (None, TransactionKind.income) and category_id is None and (contract_id is None)
    )

    async def fetch(
        stmt: Select[*tuple[Any, ...]], day: Any, created_at: Any, row_id: Any, src: Any
    ) -> list[Any]:
        if lo is not None:
            stmt = stmt.where(day >= lo)
        if hi is not None:
            stmt = stmt.where(day <= hi)
        if source is not None:
            stmt = stmt.where(src == source.value)
        if after is not None:
            stmt = stmt.where(tuple_(day, created_at, row_id) < tuple_(*after))
        stmt = stmt.order_by(day.desc(), created_at.desc(), row_id.desc()).limit(limit + 1)
        return list((await session.execute(stmt)).all())

    expenses: list[TransactionOut] = []
    income: list[TransactionOut] = []
    if want_expenses:
        stmt = _expense_query(space_id)
        if category_id is not None:
            stmt = stmt.where(Expense.category_id == category_id)
        if contract_id is not None:
            stmt = stmt.where(Expense.contract_id == contract_id)
        rows = await fetch(stmt, Expense.spent_on, Expense.created_at, Expense.id, Expense.source)
        expenses = [_expense_out(r) for r in rows]
    if want_income:
        rows = await fetch(
            _income_query(space_id),
            IncomeEntry.received_on,
            IncomeEntry.created_at,
            IncomeEntry.id,
            IncomeEntry.source,
        )
        income = [_income_out(r) for r in rows]

    merged = list(heapq.merge(expenses, income, key=_key, reverse=True))
    page = list(islice(merged, limit))
    nxt = encode_cursor(_key(page[-1])) if len(merged) > limit else None
    return page, nxt
