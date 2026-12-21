"""Bank CSV import: recurrence detection, transfer hints, rate limiter. Synthetic data only."""

from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

from hemfin.modules.contracts.schedule import add_months
from hemfin.modules.imports.ratelimit import AnalysisLimiter
from hemfin.modules.imports.rules import (
    RecurrenceItem,
    detect_recurring,
    looks_like_transfer,
    merchant_key,
    proposal_id,
)

CAT = UUID("6f1c2d0e-5a4b-4c8e-9a57-3b1e0f7d2c11")


def item(name: str, day: date, amount: str, cat: UUID | None = CAT) -> RecurrenceItem:
    return RecurrenceItem(name, day, Decimal(amount), cat)


def monthly(name: str, amount: str, start: date, n: int) -> list[RecurrenceItem]:
    return [item(name, add_months(start, i), amount) for i in range(n)]


def test_monthly_payments_are_found() -> None:
    found = detect_recurring(monthly("Netflix", "119.00", date(2040, 1, 5), 6))
    assert len(found) == 1
    r = found[0]
    assert (r.frequency, r.occurrences, r.amount) == ("monthly", 6, Decimal("119.00"))
    assert (r.first_date, r.last_date, r.next_date) == (
        date(2040, 1, 5),
        date(2040, 6, 5),
        date(2040, 7, 5),
    )
    assert r.category_id == CAT


def test_date_drift_and_small_price_changes_are_tolerated() -> None:
    days = [date(2040, 1, 5), date(2040, 2, 7), date(2040, 3, 5), date(2040, 4, 4)]
    amounts = ["119.00", "119.00", "125.00", "125.00"]
    found = detect_recurring([item("Gym", d, a) for d, a in zip(days, amounts, strict=True)])
    assert found and found[0].frequency == "monthly"


def test_fewer_than_three_is_not_recurring() -> None:
    assert detect_recurring(monthly("Netflix", "119.00", date(2040, 1, 5), 2)) == []


def test_different_amounts_are_not_recurring() -> None:
    amounts = ["10.00", "100.00", "400.00", "20.00"]
    items = [item("Shop", date(2040, i + 1, 5), a) for i, a in enumerate(amounts)]
    assert detect_recurring(items) == []


def test_irregular_dates_are_not_recurring() -> None:
    days = [date(2040, 1, 5), date(2040, 1, 9), date(2040, 3, 30), date(2040, 4, 2)]
    assert detect_recurring([item("Cafe", d, "30.00") for d in days]) == []


def test_quarterly_and_annual() -> None:
    q = [item("Insurer", add_months(date(2040, 1, 10), 3 * i), "900.00") for i in range(4)]
    assert detect_recurring(q)[0].frequency == "quarterly"
    a = [item("Club", add_months(date(2036, 3, 1), 12 * i), "500.00") for i in range(3)]
    found = detect_recurring(a)
    assert found[0].frequency == "annual" and found[0].next_date == date(2039, 3, 1)


def test_weekly_is_not_proposed() -> None:
    weekly = [item("Bus", date(2040, 1, 1) + timedelta(days=7 * i), "50.00") for i in range(8)]
    assert detect_recurring(weekly) == []


def test_merchant_matching_ignores_case_spacing_and_trailing_numbers() -> None:
    items = [
        item("NETFLIX 123", date(2040, 1, 5), "119.00"),
        item("Netflix  456", date(2040, 2, 5), "119.00"),
        item("netflix", date(2040, 3, 5), "119.00"),
    ]
    assert len(detect_recurring(items)) == 1
    assert merchant_key("NETFLIX 123") == merchant_key("netflix")


def test_same_day_repeats_count_once() -> None:
    items = monthly("Netflix", "119.00", date(2040, 1, 5), 2)
    items.append(item("Netflix", date(2040, 2, 5), "119.00"))
    assert detect_recurring(items) == []


def test_proposal_ids_are_stable() -> None:
    assert proposal_id("c", "netflix", "monthly") == proposal_id("c", "netflix", "monthly")
    assert proposal_id("c", "netflix", "monthly") != proposal_id("s", "netflix", "monthly")


def test_transfer_hints() -> None:
    assert looks_like_transfer("Överföring till sparkonto")
    assert looks_like_transfer("Egen överföring")
    assert looks_like_transfer("Internal transfer to savings")
    assert not looks_like_transfer("ICA MARKET")


def test_rate_limiter_rolls_over_per_user_and_space() -> None:
    now = [0.0]
    lim = AnalysisLimiter(clock=lambda: now[0])
    u1, u2 = UUID(int=1), UUID(int=2)
    s1, s2 = UUID(int=11), UUID(int=12)
    for _ in range(2):
        assert lim.retry_after(u1, s1, 2) == 0
        lim.record(u1, s1)
    assert lim.retry_after(u1, s1, 2) == 3600
    assert lim.retry_after(u1, s2, 2) == 3600  # per user
    assert lim.retry_after(u2, s1, 2) == 3600  # per space
    assert lim.retry_after(u2, s2, 2) == 0
    now[0] = 1800.0
    assert lim.retry_after(u1, s1, 2) == 1800
    now[0] = 3600.0
    assert lim.retry_after(u1, s1, 2) == 0
