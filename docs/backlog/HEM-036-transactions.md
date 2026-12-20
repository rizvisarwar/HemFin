# HEM-036: Transactions, one merged list (API and web)

**Phase:** 5c · **Status:** Todo · **Owner:** Engineer · **Depends on:** HEM-035

## Goal
Expenses and income appear in one "Transactions" list (spec section 10.2, Q8, Q10), with the existing add, edit and delete flows kept.

## Acceptance criteria
- [ ] `GET /api/v1/spaces/{space_id}/transactions` (`require_space_member()`, 404 for non-members): expenses and income entries merged, newest first, cursor pagination, filters for month, kind (`expense` | `income`), category and `source`. Money output as elsewhere; each item says its kind and carries the fields the UI needs to open the existing edit dialogs. Tests including isolation and cursor stability. Regenerate the client.
- [ ] Web `/transactions` per spec 10.2 with the Imported tag and the `source=import` filter. Add and edit open the existing expense and income dialogs ("Earnings" wording in the UI, `income` in the API). The old `/expenses` and `/income` routes redirect. Recurring income sources move to the place the spec names.
- [ ] Update the HEM-022 Playwright specs and the mock backend. Phone, tablet and desktop pass; lint and build pass.

## Handoff log

## Review
