# HEM-038: Contract detail and follow-ups from HEM-037

**Phase:** 5c · **Status:** Todo · **Owner:** Engineer · **Depends on:** HEM-037

## Goal
Finish what HEM-037 review round 1 deferred: the contract detail page per `docs/design/minimal-ui.md` 10.3, the household settings page, and the smaller design follow-ups.

## Acceptance criteria
- [ ] (a) `/contracts/[id]` per spec 10.3: header with name, space badge, amount and next renewal on one meta line and the notice date on its own line; "Edit" (secondary); "Payments" with the last five rows and a "See all" link to `/transactions?contract=ID`; a "Details" disclosure; the "..." menu with "Mark as cancelled" or "Make active again" and "Delete contract". The two cards (`schedule-card`, `details-card`) and the two-column grid are replaced. Tests updated.
- [ ] (b) `/household/[spaceId]/settings` restyled without cards (rename, leave, delete as in `households.md` 6.7).
- [ ] (c) Overview figures: amend spec 8.3 and 10.1 to the built behaviour (Spent and Earnings sit side by side while they fit and wrap below when an amount is long; the designer saw them stacked on a phone). Decide one rule for empty states on phone (centred per 9.12, or left-aligned) and apply it to every empty state, including the Overview prompt heading.
- [ ] (d) Transactions on a phone has five controls above the first row (Add, Upload a file, type switch, period, Filter): consider collapsing.
- [ ] (e) API ticket: drop `ix_expenses_space_id_spent_on`, largely redundant with migration 0010's composite index (needs an Alembic migration).
- [ ] (f) Live-viewport check (not a full-page capture) of the phone top bar and bottom bar, and of the desktop sidebar divider.
- [ ] (g) Screenshots the designer could not see: the report, approval and Done states, the error panels, the Add sheet drag handle, the 44 px chip measurement, the account-menu email wrap and the contract detail page.

## Handoff log

## Review
