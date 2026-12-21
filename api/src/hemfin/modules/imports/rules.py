"""Deterministic import rules (HEM-029). Pure: no database, no network, no AI.

Recurrence detection, own-account transfer hints and the in-file duplicate check live here so
analyse and commit use the same code, and so they are easy to test.
"""

import hashlib
import re
import statistics
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from uuid import UUID

from hemfin.modules.contracts.schedule import add_months

MIN_OCCURRENCES = 3
AMOUNT_TOLERANCE = Decimal("0.15")
MIN_GAP_SHARE = 0.75
# Frequency, (median gap window in days), months per period. Bank dates slip over weekends.
_CADENCES = (
    ("monthly", (25, 37), 1),
    ("quarterly", (80, 100), 3),
    ("annual", (350, 380), 12),
)

_TRANSFER = re.compile(
    r"(?i)\b(egen\s+[oö]verf[oö]ring|[oö]verf[oö]ring\s+(mellan|till)\s+(egna|eget)|"
    r"own\s+account|between\s+(my\s+)?accounts|internal\s+transfer|eget\s+konto|"
    r"transfer\s+to\s+(my\s+)?(savings|checking)|sparkonto)\b"
)
_DIGITS = re.compile(r"\d+")
_SPACES = re.compile(r"\s+")


def normalise(text: str) -> str:
    return _SPACES.sub(" ", text.casefold()).strip()


def merchant_key(name: str) -> str:
    """Grouping key for recurrence: case, spacing and trailing numbers do not matter."""
    return _SPACES.sub(" ", _DIGITS.sub("", name.casefold())).strip(" .-*#")


def looks_like_transfer(description: str) -> bool:
    return _TRANSFER.search(description) is not None


@dataclass(frozen=True)
class RecurrenceItem:
    name: str
    date: date
    amount: Decimal
    category_id: UUID | None


@dataclass(frozen=True)
class Recurrence:
    key: str
    name: str
    frequency: str  # monthly | quarterly | annual
    amount: Decimal
    occurrences: int
    first_date: date
    last_date: date
    next_date: date
    category_id: UUID | None


def proposal_id(prefix: str, key: str, frequency: str) -> str:
    digest = hashlib.sha256(f"{prefix}|{key}|{frequency}".encode()).hexdigest()[:12]
    return f"{prefix}_{digest}"


def _median_amount(amounts: list[Decimal]) -> Decimal:
    ordered = sorted(amounts)
    mid = len(ordered) // 2
    value = ordered[mid] if len(ordered) % 2 else (ordered[mid - 1] + ordered[mid]) / 2
    return value.quantize(Decimal("0.01"))


def detect_recurring(items: list[RecurrenceItem]) -> list[Recurrence]:
    """Same merchant, similar amount (within 15% of the median), a regular monthly, quarterly
    or yearly cadence, at least 3 occurrences."""
    groups: dict[str, list[RecurrenceItem]] = defaultdict(list)
    for it in items:
        key = merchant_key(it.name)
        if key:
            groups[key].append(it)
    found: list[Recurrence] = []
    for key, group in groups.items():
        median = _median_amount([g.amount for g in group])
        similar = [g for g in group if abs(g.amount - median) <= median * AMOUNT_TOLERANCE]
        by_day: dict[date, RecurrenceItem] = {}
        for g in sorted(similar, key=lambda x: x.date):
            by_day.setdefault(g.date, g)
        days = sorted(by_day)
        if len(days) < MIN_OCCURRENCES:
            continue
        gaps = [(b - a).days for a, b in zip(days, days[1:], strict=False)]
        median_gap = statistics.median(gaps)
        for frequency, (lo, hi), months in _CADENCES:
            if not lo <= median_gap <= hi:
                continue
            if sum(1 for g in gaps if lo <= g <= hi) / len(gaps) < MIN_GAP_SHARE:
                break
            members = [by_day[d] for d in days]
            names = Counter(m.name for m in members)
            cats = Counter(m.category_id for m in members if m.category_id is not None)
            found.append(
                Recurrence(
                    key=key,
                    name=names.most_common(1)[0][0],
                    frequency=frequency,
                    amount=_median_amount([m.amount for m in members]),
                    occurrences=len(members),
                    first_date=days[0],
                    last_date=days[-1],
                    next_date=add_months(days[-1], months),
                    category_id=cats.most_common(1)[0][0] if cats else None,
                )
            )
            break
    return sorted(found, key=lambda r: (-r.occurrences, r.key))
