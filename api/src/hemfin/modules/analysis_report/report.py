"""The category report (earnings and expenses grouped by category) and the save-time naming of
categories that have no close seeded match (HEM-033).

Pure grouping: it takes simple items and returns the `Report` response model. Money is `Decimal`
and shares are computed here, so the browser never sums anything.
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from hemfin.core.money import CURRENCY, MINOR_UNITS, MoneyBase
from hemfin.modules.analysis_report import categories as report_categories
from hemfin.modules.categories.models import Category
from hemfin.modules.categories.service import MAX_CUSTOM_CATEGORIES, list_categories
from hemfin.modules.imports.schemas import (
    CommitIn,
    CommitRow,
    MonthsCovered,
    PlaceTotal,
    Report,
    ReportCategory,
    ReportColumn,
    ReportCounts,
    ReportWarning,
    RowKind,
)

MAX_ITEMS = 10
_CENT = Decimal(1).scaleb(-MINOR_UNITS)


def _money(amount: Decimal) -> MoneyBase:
    return MoneyBase(amount=amount.quantize(_CENT), currency=CURRENCY)


@dataclass(frozen=True)
class ReportItem:
    kind: str  # expense | income
    day: date
    merchant: str
    amount: Decimal  # positive
    key: str  # report category key


def _period(items: list[ReportItem]) -> MonthsCovered:
    if not items:
        return MonthsCovered.model_validate({"count": 0, "from": None, "to": None})
    lo, hi = min(i.day for i in items), max(i.day for i in items)
    count = (hi.year - lo.year) * 12 + hi.month - lo.month + 1
    return MonthsCovered.model_validate(
        {"count": count, "from": f"{lo:%Y-%m}", "to": f"{hi:%Y-%m}"}
    )


def _column(items: list[ReportItem]) -> ReportColumn:
    total = sum((i.amount for i in items), Decimal(0))
    per_cat: dict[str, list[ReportItem]] = defaultdict(list)
    for i in items:
        per_cat[i.key].append(i)
    groups: list[ReportCategory] = []
    for key, members in per_cat.items():
        cat_total = sum((i.amount for i in members), Decimal(0))
        share = (cat_total / total) if total else Decimal(0)
        places: dict[str, tuple[str, int, Decimal]] = {}
        for i in members:
            pkey = i.merchant.casefold()
            name, count, amount = places.get(pkey, (i.merchant, 0, Decimal(0)))
            places[pkey] = (name, count + 1, amount + i.amount)
        ranked = sorted(places.values(), key=lambda p: (-p[2], p[0]))
        groups.append(
            ReportCategory(
                key=key,
                name=report_categories.BY_KEY[key].name,
                count=len(members),
                total=_money(cat_total),
                share=format(share.quantize(Decimal("0.0001")), "f"),
                items=[
                    PlaceTotal(name=n, count=c, total=_money(a)) for n, c, a in ranked[:MAX_ITEMS]
                ],
                items_truncated=len(ranked) > MAX_ITEMS,
                more_items=max(0, len(ranked) - MAX_ITEMS),
            )
        )
    groups.sort(key=lambda g: (-g.total.amount, g.name))
    return ReportColumn(count=len(items), total=_money(total), categories=groups)


def build_report(items: list[ReportItem], warnings: list[str]) -> Report:
    expenses = [i for i in items if i.kind == RowKind.expense.value]
    earnings = [i for i in items if i.kind == RowKind.income.value]
    return Report(
        period=_period(items),
        counts=ReportCounts(
            transactions=len(items), expenses=len(expenses), earnings=len(earnings)
        ),
        earnings=_column(earnings),
        expenses=_column(expenses),
        warnings=[ReportWarning(code=c) for c in warnings],
    )


# ---- save: keep the analysis name when there is no close seeded category ----


async def name_unmatched_categories(
    session: AsyncSession, space_id: UUID, body: CommitIn
) -> CommitIn:
    """Rows whose report category has no close seeded match (shopping, leisure, benefits,
    refunds) and that sit in the kind's "Other" without a user override are moved to a category
    of the report's name in the space, created on first use. Nothing else changes, and the
    server decides: the client only names the report category, which must be in the closed list.
    If the space is at its custom-category limit the row stays in "Other".
    """
    overridden = {o.row_id for o in body.category_overrides}
    included = set(body.row_ids)
    wanted = {
        r.report_category
        for r in body.rows
        if r.row_id in included
        and r.row_id not in overridden
        and r.report_category in report_categories.BY_KEY
        and report_categories.BY_KEY[r.report_category].seeded_key is None
        and report_categories.BY_KEY[r.report_category].kind == r.kind.value
    }
    if not wanted:
        return body
    cats = await list_categories(session, space_id)
    by_key = {c.key: c for c in cats}
    others = {by_key[k].id for k in ("other", "income.other") if k in by_key}
    custom = sum(1 for c in cats if not c.system)
    resolved: dict[str, UUID] = {}
    for key in sorted(wanted):
        pc = report_categories.BY_KEY[key]
        existing = by_key.get(pc.key)
        if existing is not None:
            if existing.kind.value == pc.kind:
                resolved[key] = existing.id
            continue
        if custom >= MAX_CUSTOM_CATEGORIES:
            continue
        created = Category(space_id=space_id, key=pc.key, name=pc.name, kind=pc.kind)
        try:
            async with session.begin_nested():
                session.add(created)
                await session.flush()
        except IntegrityError:
            found = await session.scalar(
                select(Category).where(Category.space_id == space_id, Category.key == pc.key)
            )
            if found is not None and found.kind == pc.kind:
                resolved[key] = found.id
        else:
            custom += 1
            resolved[key] = created.id
    if not resolved:
        return body
    rows: list[CommitRow] = []
    for r in body.rows:
        target = resolved.get(r.report_category or "")
        if (
            target is not None
            and r.row_id not in overridden
            and r.category_id in others
            and report_categories.BY_KEY[r.report_category or ""].kind == r.kind.value
        ):
            r = r.model_copy(update={"category_id": target})
        rows.append(r)
    return body.model_copy(update={"rows": rows})
