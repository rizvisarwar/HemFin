"""Bank CSV import: analyse (writes nothing) and commit (one transaction, idempotent).

Privacy and safety rules kept here:
- The uploaded bytes live in memory for the length of one request and are never stored.
- Text is masked (`masking.mask_text`) before any AI call and before it is returned.
- Every AI output is validated against allowed values; the AI never sees amounts or dates in
  the categorise step, and never sees the full file.
- Commit trusts nothing from the browser: it re-validates each row, each category and each
  accepted proposal, and recomputes the proposals itself.
- Logs carry counts and latency only. Never file content, descriptions or amounts.
"""

import hashlib
import hmac
import logging
import time
from collections import Counter, defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from pydantic import ValidationError
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from hemfin.core.dates import check_not_future
from hemfin.core.errors import CodedHTTPException
from hemfin.core.money import CURRENCY, MINOR_UNITS, MoneyBase, validate_amount
from hemfin.core.records import RecordSource
from hemfin.modules.analysis_report import categories as report_categories
from hemfin.modules.analysis_report import report as report_builder
from hemfin.modules.analysis_report import xlsx
from hemfin.modules.categories.schemas import CategoryOut
from hemfin.modules.categories.service import list_categories
from hemfin.modules.contracts.models import Contract, ContractStatus
from hemfin.modules.contracts.schedule import Frequency
from hemfin.modules.expenses.models import Expense
from hemfin.modules.imports import parsing, rules
from hemfin.modules.imports.analyzer import CategoryOption, ImportAnalyzer
from hemfin.modules.imports.layout import Layout
from hemfin.modules.imports.masking import clean_text, mask_layout_line, safe_description
from hemfin.modules.imports.models import ImportBatch
from hemfin.modules.imports.parsing import MAX_PREAMBLE, MAX_ROWS, ParsedRow, unreadable
from hemfin.modules.imports.schemas import (
    AnalyzedRow,
    AnalyzeOut,
    CategoryTotal,
    CommitIn,
    CommitOut,
    CommitRow,
    CreatedCounts,
    CreatedIds,
    KindTotal,
    MonthsCovered,
    ProposedContract,
    ProposedIncomeSource,
    RowFlag,
    RowKind,
    SkippedRow,
    SkipReason,
    Summary,
)
from hemfin.modules.income.models import IncomeEntry, IncomeFrequency, IncomeSource, IncomeType

log = logging.getLogger("hemfin.imports")

MAX_UNIQUE_DESCRIPTIONS = 500
_CENT = Decimal(1).scaleb(-MINOR_UNITS)
_FLAGS = {"none", "transfer", "income"}
_REASON = {
    "unreadable_layout": "We could not work out which column holds the dates and amounts.",
    "low_parse_rate": "Too many rows in this file could not be read.",
    "no_rows": "We found no transaction rows in this file.",
}


# ---- step 1: layout ----


def _parse_with(text: str, layout: Layout, today: date) -> parsing.ParseResult | None:
    """Parse the whole file with `layout`; None when the layout does not fit the file."""
    records = parsing.read_records(text, layout.delimiter)
    start = 0 if layout.header_row is None else layout.header_row + 1
    if layout.header_row is not None and layout.header_row >= len(records):
        return None
    width = max((len(c) for _, c in records[:30]), default=0)
    if layout.max_column() >= width:
        return None
    if len(records) - start > MAX_ROWS:
        raise unreadable("too_many_rows", f"The file has more than {MAX_ROWS:,} rows.")
    return parsing.parse_records(records, layout, today)


def _layout_problem(err: ValidationError) -> str:
    fields = sorted({".".join(str(p) for p in e["loc"]) or "layout" for e in err.errors()})
    return "the layout was not valid: problems with " + ", ".join(fields[:8])


async def _detect_and_parse(
    analyzer: ImportAnalyzer, text: str, today: date, gate: Callable[[], None]
) -> tuple[Layout, parsing.ParseResult]:
    """AI layout with one retry (given the parse errors), then the heuristics, then a 422."""
    sample = [mask_layout_line(line) for line in parsing.sample_lines(text)]
    feedback: str | None = None
    failure = "unreadable_layout"
    saw_rows = False
    gate()
    for _ in range(2):
        raw = await analyzer.detect_layout(sample, feedback)
        try:
            layout = Layout.model_validate(raw)
        except ValidationError as err:
            feedback = _layout_problem(err)
            continue
        result = _parse_with(text, layout, today)
        if result is None:
            feedback = "the layout did not match the lines (a column or the header row is wrong)"
            continue
        saw_rows = saw_rows or result.data_rows > 0
        if result.data_rows and result.rate >= parsing.MIN_PARSE_RATE:
            return layout, result
        feedback = result.feedback()
        failure = "low_parse_rate"
    fallback = parsing.heuristic_layout(text)
    if fallback is not None:
        result = _parse_with(text, fallback, today)
        if result is not None:
            saw_rows = saw_rows or result.data_rows > 0
            if result.data_rows and result.rate >= parsing.MIN_PARSE_RATE:
                log.info("import layout from heuristics")
                return fallback, result
            failure = "low_parse_rate"
    if not saw_rows and failure != "low_parse_rate":
        failure = "unreadable_layout"
    raise unreadable(failure, _REASON[failure])


# ---- step 2: categories ----


@dataclass(frozen=True)
class _Verdict:
    merchant: str
    category_id: str | None
    flag: str
    report_category: str | None = None


def _validate_verdicts(
    raw: list[dict[str, Any]], count: int, allowed: set[str]
) -> dict[int, _Verdict]:
    """Keep only well-formed items. A category id outside `allowed` is dropped, not trusted."""
    out: dict[int, _Verdict] = {}
    for item in raw:
        index = item.get("index")
        if not isinstance(index, int) or isinstance(index, bool) or not 0 <= index < count:
            continue
        if index in out:
            continue
        merchant = item.get("merchant")
        cat = item.get("category_id")
        flag = item.get("flag")
        rep = item.get("report_category")
        out[index] = _Verdict(
            merchant=safe_description(merchant, 80) if isinstance(merchant, str) else "",
            category_id=cat if isinstance(cat, str) and cat in allowed else None,
            flag=flag if isinstance(flag, str) and flag in _FLAGS else "none",
            report_category=rep
            if isinstance(rep, str) and rep in report_categories.BY_KEY
            else None,
        )
    return out


def _default_category(cats: list[CategoryOut], kind: RowKind) -> CategoryOut:
    """The system "Other" of the kind (`other` for expenses, `income.other` for income)."""
    key = "other" if kind is RowKind.expense else "income.other"
    for c in cats:
        if c.key == key:
            return c
    return next(c for c in cats if c.kind.value == kind.value)


# ---- analyse ----


@dataclass
class _Row:
    parsed: ParsedRow
    merchant: str
    category: CategoryOut
    flags: list[RowFlag]
    report_category: str
    fingerprint: str


def _money(amount: Decimal) -> MoneyBase:
    return MoneyBase(amount=amount.quantize(_CENT), currency=CURRENCY)


_Existing = set[tuple[date, Decimal, str]]


def fingerprint(key: bytes, space_id: UUID, text: str) -> str:
    """Keyed hash (HMAC-SHA256, hex) of the space and the exact text of a bank line: cleaned like
    a file cell, then trimmed, case-folded and whitespace-collapsed, never cut. Not masked, so two
    lines that differ only in a reference number get different hashes. The key is a server
    secret, so the digit runs the stored description masks cannot be recovered from the
    database. The text itself is never stored, logged or returned."""
    normal = rules.normalise(clean_text(text, parsing.MAX_BYTES))
    return hmac.new(key, f"{space_id}|{normal}".encode(), hashlib.sha256).hexdigest()


async def _existing_keys(
    session: AsyncSession, key: bytes, space_id: UUID, lo: date, hi: date
) -> tuple[_Existing, _Existing]:
    """(date, amount, fingerprint) of existing expenses and income entries in the date range,
    one query per table. Imported records carry their fingerprint; manual ones are hashed from
    their stored description."""
    exp: _Existing = set()
    inc: _Existing = set()
    rows = await session.execute(
        select(
            Expense.spent_on, Expense.amount, Expense.description, Expense.import_fingerprint
        ).where(Expense.space_id == space_id, Expense.spent_on >= lo, Expense.spent_on <= hi)
    )
    for day, amount, description, stored in rows:
        fp = stored or (fingerprint(key, space_id, description) if description else None)
        if fp:
            exp.add((day, amount.quantize(_CENT), fp))
    entries = await session.execute(
        select(
            IncomeEntry.received_on,
            IncomeEntry.amount,
            IncomeEntry.description,
            IncomeEntry.import_fingerprint,
        ).where(
            IncomeEntry.space_id == space_id,
            IncomeEntry.received_on >= lo,
            IncomeEntry.received_on <= hi,
        )
    )
    for day, amount, description, stored in entries:
        fp = stored or (fingerprint(key, space_id, description) if description else None)
        if fp:
            inc.add((day, amount.quantize(_CENT), fp))
    return exp, inc


async def analyze(
    session: AsyncSession,
    *,
    space_id: UUID,
    data: bytes,
    analyzer: ImportAnalyzer,
    today: date,
    gate: Callable[[], None],
    fingerprint_key: bytes,
    file_kind: str = "csv",
) -> AnalyzeOut:
    """Read, classify and summarise a bank CSV or xlsx. Reads the database, writes nothing.

    `gate` runs once, just before the first AI call. The HTTP route passes a no-op because it
    applies the rate limit earlier, before any file content is read (HEM-033).
    """
    started = time.monotonic()
    sheet_warnings: list[str] = []
    if file_kind == "xlsx":
        text, sheet_warnings = await xlsx.xlsx_to_csv_async(data)
    else:
        text = parsing.decode_upload(data)
    lines = parsing.non_blank_lines(text)
    if len(lines) < 2:
        raise unreadable("no_rows", _REASON["no_rows"])
    if len(lines) > MAX_ROWS + MAX_PREAMBLE + 1:
        raise unreadable("too_many_rows", f"The file has more than {MAX_ROWS:,} rows.")

    layout, parsed = await _detect_and_parse(analyzer, text, today, gate)
    del layout  # only needed for parsing

    cats = await list_categories(session, space_id)
    by_id = {str(c.id): c for c in cats}
    options = [CategoryOption(str(c.id), c.name, c.kind.value) for c in cats]

    # Unique descriptions, most frequent first, capped. Masked already; no amounts, no dates.
    display: dict[str, str] = {}
    freq: Counter[str] = Counter()
    for r in parsed.rows:
        norm = rules.normalise(r.original_description)
        if norm:
            display.setdefault(norm, r.original_description)
            freq[norm] += 1
    ordered = [n for n, _ in freq.most_common(MAX_UNIQUE_DESCRIPTIONS)]
    index_of = {n: i for i, n in enumerate(ordered)}
    texts = [display[n] for n in ordered]
    verdicts: dict[int, _Verdict] = {}
    if texts:
        for _ in range(2):
            verdicts = _validate_verdicts(
                await analyzer.categorise(texts, options), len(texts), set(by_id)
            )
            if verdicts:
                break

    skipped = [
        SkippedRow(row_number=s.row_number, reason_code=SkipReason(s.reason_code))
        for s in parsed.skipped
    ]

    if parsed.rows:
        lo = min(r.date for r in parsed.rows)
        hi = max(r.date for r in parsed.rows)
        exp_keys, inc_keys = await _existing_keys(session, fingerprint_key, space_id, lo, hi)
    else:
        exp_keys, inc_keys = set(), set()

    work: list[_Row] = []
    for r in parsed.rows:
        verdict = verdicts.get(index_of.get(rules.normalise(r.original_description), -1))
        merchant = (verdict.merchant if verdict else "") or r.original_description or "Unknown"
        merchant = merchant[:80]
        kind = RowKind(r.kind)
        row_fp = fingerprint(fingerprint_key, space_id, r.exact_text)
        pool = exp_keys if r.kind == RowKind.expense.value else inc_keys
        if r.exact_text and (r.date, r.amount.quantize(_CENT), row_fp) in pool:
            skipped.append(
                SkippedRow(row_number=r.row_number, reason_code=SkipReason.duplicate_existing)
            )
            continue
        chosen = by_id.get(verdict.category_id) if verdict and verdict.category_id else None
        flags: list[RowFlag] = []
        default = _default_category(cats, kind)
        seeded_key = chosen.key if chosen is not None and chosen.kind.value == kind.value else None
        if chosen is None or chosen.kind.value != kind.value or chosen.id == default.id:
            chosen = default
            seeded_key = None
            flags.append(RowFlag.unknown_category)
        report_key = verdict.report_category if verdict else None
        if report_key is None or report_categories.BY_KEY[report_key].kind != kind.value:
            report_key = report_categories.fallback_key(kind.value, seeded_key)
        if (verdict and verdict.flag == "transfer") or rules.looks_like_transfer(
            r.original_description
        ):
            flags.append(RowFlag.possible_transfer)
        work.append(_Row(r, merchant, chosen, flags, report_key, row_fp))

    # Repeats inside the file are flagged and still included.
    seen: Counter[tuple[str, date, Decimal, str]] = Counter()
    for w in work:
        seen[_dup_key(w.parsed)] += 1
    for w in work:
        if seen[_dup_key(w.parsed)] > 1:
            w.flags.append(RowFlag.possible_duplicate)

    rows_out = [
        AnalyzedRow(
            row_id=f"r{w.parsed.row_number}",
            date=w.parsed.date,
            description=w.merchant,
            original_description=w.parsed.original_description,
            fingerprint=w.fingerprint,
            amount=w.parsed.amount,
            currency=CURRENCY,
            kind=RowKind(w.parsed.kind),
            category_id=w.category.id,
            report_category=w.report_category,
            flags=w.flags,
            included_by_default=RowFlag.possible_transfer not in w.flags,
        )
        for w in sorted(work, key=lambda x: (-x.parsed.date.toordinal(), x.parsed.row_number))
    ]
    contracts, sources = _proposals(
        [
            (w.merchant, w.parsed.date, w.parsed.amount, w.parsed.kind, w.category.id, w.flags)
            for w in work
        ]
    )
    out = AnalyzeOut(
        import_id=uuid4(),
        summary=_summary(work),
        categories=cats,
        proposed_contracts=contracts,
        proposed_income_sources=sources,
        rows=rows_out,
        skipped=sorted(skipped, key=lambda s: s.row_number),
        report=report_builder.build_report(
            [  # only rows that would be saved by default: possible transfers are left out
                report_builder.ReportItem(
                    w.parsed.kind,
                    w.parsed.date,
                    w.merchant,
                    w.parsed.amount,
                    w.report_category,
                )
                for w in work
                if RowFlag.possible_transfer not in w.flags
            ],
            sheet_warnings,
        ),
    )
    log.info(
        "import analysed: rows=%d skipped=%d unique_descriptions=%d latency_ms=%d",
        len(rows_out),
        len(skipped),
        len(texts),
        int((time.monotonic() - started) * 1000),
    )
    return out


def _dup_key(p: ParsedRow) -> tuple[str, date, Decimal, str]:
    return (p.kind, p.date, p.amount.quantize(_CENT), rules.normalise(p.original_description))


def _summary(work: list[_Row]) -> Summary:
    dates = [w.parsed.date for w in work]
    if dates:
        lo, hi = min(dates), max(dates)
        count = (hi.year - lo.year) * 12 + hi.month - lo.month + 1
        months = MonthsCovered.model_validate(
            {"count": count, "from": f"{lo:%Y-%m}", "to": f"{hi:%Y-%m}"}
        )
    else:
        months = MonthsCovered.model_validate({"count": 0, "from": None, "to": None})
    expense = [w for w in work if w.parsed.kind == RowKind.expense.value]
    income = [w for w in work if w.parsed.kind == RowKind.income.value]
    expense_total = sum((w.parsed.amount for w in expense), Decimal(0))
    per_cat: dict[UUID, list[_Row]] = defaultdict(list)
    for w in expense:
        per_cat[w.category.id].append(w)
    cat_totals = []
    for items in per_cat.values():
        total = sum((w.parsed.amount for w in items), Decimal(0))
        share = (total / expense_total) if expense_total else Decimal(0)
        cat_totals.append(
            CategoryTotal(
                id=items[0].category.id,
                name=items[0].category.name,
                count=len(items),
                total=_money(total),
                share=format(share.quantize(Decimal("0.0001")), "f"),
            )
        )
    cat_totals.sort(key=lambda c: (-c.total.amount, c.name))
    return Summary(
        months_covered=months,
        expenses=KindTotal(count=len(expense), total=_money(expense_total)),
        income=KindTotal(
            count=len(income),
            total=_money(sum((w.parsed.amount for w in income), Decimal(0))),
        ),
        categories=cat_totals,
    )


def _recurrences(
    items: list[tuple[str, date, Decimal, str, UUID, list[RowFlag]]],
) -> tuple[list[rules.Recurrence], list[rules.Recurrence]]:
    """Recurring expenses and recurring income. Possible transfers are left out."""

    def pick(kind: RowKind) -> list[rules.RecurrenceItem]:
        return [
            rules.RecurrenceItem(name, day, amount, cat)
            for name, day, amount, k, cat, flags in items
            if k == kind.value and RowFlag.possible_transfer not in flags
        ]

    return rules.detect_recurring(pick(RowKind.expense)), rules.detect_recurring(
        pick(RowKind.income)
    )


def _proposals(
    items: list[tuple[str, date, Decimal, str, UUID, list[RowFlag]]],
) -> tuple[list[ProposedContract], list[ProposedIncomeSource]]:
    expenses, income = _recurrences(items)
    contracts = [
        ProposedContract(
            proposal_id=rules.proposal_id("c", r.key, r.frequency),
            name=r.name,
            amount=_money(r.amount),
            frequency=Frequency(r.frequency),
            occurrences=r.occurrences,
            first_date=r.first_date,
            last_date=r.last_date,
            next_date=r.next_date,
            category_id=r.category_id,
        )
        for r in expenses
        if r.category_id is not None
    ]
    sources = [
        ProposedIncomeSource(
            proposal_id=rules.proposal_id("s", r.key, r.frequency),
            name=r.name,
            amount=_money(r.amount),
            frequency=IncomeFrequency(r.frequency),
            type=IncomeType.salary if r.frequency == "monthly" else IncomeType.other,
            occurrences=r.occurrences,
            first_date=r.first_date,
            last_date=r.last_date,
        )
        for r in income
    ]
    return contracts, sources


# ---- commit ----


def _invalid(detail: str, code: str = "invalid_selection") -> CodedHTTPException:
    return CodedHTTPException(422, code, detail)


async def _stored(session: AsyncSession, space_id: UUID, import_id: UUID) -> CommitOut | None:
    result = await session.scalar(
        select(ImportBatch.result).where(
            ImportBatch.space_id == space_id, ImportBatch.import_id == import_id
        )
    )
    return None if result is None else CommitOut.model_validate(result)


async def already_committed(session: AsyncSession, space_id: UUID, import_id: UUID) -> bool:
    return await _stored(session, space_id, import_id) is not None


def _counts(ids: CreatedIds) -> CreatedCounts:
    return CreatedCounts(
        expenses=len(ids.expenses),
        income_entries=len(ids.income_entries),
        contracts=len(ids.contracts),
        income_sources=len(ids.income_sources),
    )


async def commit(
    session: AsyncSession, *, space_id: UUID, actor: UUID, body: CommitIn, today: date
) -> tuple[CommitOut, bool]:
    """Create the approved records in one transaction. Returns (result, replayed).

    A retry with the same `import_id` returns the stored result and creates nothing.
    """
    prior = await _stored(session, space_id, body.import_id)
    if prior is not None:
        return prior, True

    rows: dict[str, CommitRow] = {}
    for r in body.rows:
        if r.row_id in rows:
            raise _invalid("Duplicate row ids.")
        rows[r.row_id] = r
    if len(set(body.row_ids)) != len(body.row_ids) or not set(body.row_ids) <= set(rows):
        raise _invalid("row_ids must be unique and come from rows.")
    overrides = {o.row_id: o.category_id for o in body.category_overrides}
    if len(overrides) != len(body.category_overrides) or not set(overrides) <= set(rows):
        raise _invalid("category_overrides must be unique and come from rows.")

    cats = {c.id: c for c in await list_categories(session, space_id)}
    clean: dict[str, tuple[CommitRow, str, str, UUID]] = {}  # id -> row, merchant, text, category
    for rid, r in rows.items():
        try:
            check_not_future(r.date, today, "date")
        except CodedHTTPException:
            raise _invalid(f"Row {rid} has a date in the future.", "invalid_row") from None
        validate_amount(r.amount)
        cat = cats.get(overrides.get(rid, r.category_id))
        if cat is None or cat.kind.value != r.kind.value:
            raise _invalid("Unknown category.", "invalid_category")
        original = safe_description(r.original_description, 120)
        merchant = safe_description(r.description, 80) or original[:80] or "Unknown"
        clean[rid] = (r, merchant, original, cat.id)

    # No duplicate check here: that is decided at analyse time. Commit is idempotent per import_id.
    included = [clean[rid] for rid in body.row_ids]

    items = [
        (merchant, r.date, r.amount, r.kind.value, cat, list(r.flags))
        for r, merchant, _, cat in clean.values()
    ]
    exp_rec, inc_rec = _recurrences(items)
    # Each contract proposal is paired with its category, so no Optional is left to narrow later.
    contract_by_id = {
        rules.proposal_id("c", r.key, r.frequency): (r, r.category_id)
        for r in exp_rec
        if r.category_id is not None
    }
    source_by_id = {rules.proposal_id("s", r.key, r.frequency): r for r in inc_rec}
    accepted = list(dict.fromkeys(body.accepted_proposals))
    unknown = [p for p in accepted if p not in contract_by_id and p not in source_by_id]
    if unknown:
        raise _invalid("An accepted proposal does not match the rows.")

    batch_id = uuid4()
    inserted = await session.scalar(
        pg_insert(ImportBatch)
        .values(
            id=batch_id,
            space_id=space_id,
            import_id=body.import_id,
            created_by=actor,
            result={},
        )
        .on_conflict_do_nothing(index_elements=["space_id", "import_id"])
        .returning(ImportBatch.id)
    )
    if inserted is None:
        # A concurrent commit with the same import_id won; return what it stored.
        await session.rollback()
        raced = await _stored(session, space_id, body.import_id)
        if raced is None:
            raise CodedHTTPException(409, "import_in_progress", "This import is in progress.")
        return raced, True

    ids = CreatedIds(expenses=[], income_entries=[], contracts=[], income_sources=[])
    for r, merchant, original, category_id in included:
        new_id = uuid4()
        if r.kind is RowKind.expense:
            session.add(
                Expense(
                    id=new_id,
                    space_id=space_id,
                    created_by=actor,
                    category_id=category_id,
                    amount=r.amount,
                    currency=CURRENCY,
                    spent_on=r.date,
                    description=original or None,
                    merchant=merchant,
                    source=RecordSource.imported.value,
                    import_fingerprint=r.fingerprint,
                )
            )
            ids.expenses.append(new_id)
        else:
            session.add(
                IncomeEntry(
                    id=new_id,
                    space_id=space_id,
                    created_by=actor,
                    amount=r.amount,
                    currency=CURRENCY,
                    received_on=r.date,
                    description=(original or merchant)[:120],
                    source=RecordSource.imported.value,
                    import_fingerprint=r.fingerprint,
                )
            )
            ids.income_entries.append(new_id)
    for pid in accepted:
        new_id = uuid4()
        if pid in contract_by_id:
            c, contract_category = contract_by_id[pid]
            session.add(
                Contract(
                    id=new_id,
                    space_id=space_id,
                    created_by=actor,
                    category_id=contract_category,
                    name=c.name[:120],
                    amount=c.amount,
                    currency=CURRENCY,
                    frequency=Frequency(c.frequency).value,
                    start_date=c.first_date,
                    status=ContractStatus.active.value,
                    source=RecordSource.imported.value,
                )
            )
            ids.contracts.append(new_id)
        else:
            s = source_by_id[pid]
            session.add(
                IncomeSource(
                    id=new_id,
                    space_id=space_id,
                    created_by=actor,
                    name=s.name[:120],
                    type=IncomeType.salary.value
                    if s.frequency == "monthly"
                    else IncomeType.other.value,
                    amount=s.amount,
                    currency=CURRENCY,
                    frequency=IncomeFrequency(s.frequency).value,
                    source=RecordSource.imported.value,
                )
            )
            ids.income_sources.append(new_id)

    out = CommitOut(import_id=body.import_id, created=_counts(ids), created_ids=ids)
    try:
        await session.flush()
        await session.execute(
            update(ImportBatch)
            .where(ImportBatch.id == batch_id)
            .values(result=out.model_dump(mode="json"))
        )
        await session.commit()
    except Exception:
        await session.rollback()
        raise
    log.info(
        "import committed: expenses=%d income=%d contracts=%d sources=%d",
        out.created.expenses,
        out.created.income_entries,
        out.created.contracts,
        out.created.income_sources,
    )
    return out, False
