# HEM-036: Transactions, one merged list (API and web)

**Phase:** 5c · **Status:** In Review · **Owner:** Engineer · **Depends on:** HEM-035

## Goal
Expenses and income appear in one "Transactions" list (spec section 10.2, Q8, Q10), with the existing add, edit and delete flows kept.

## Acceptance criteria
- [ ] `GET /api/v1/spaces/{space_id}/transactions` (`require_space_member()`, 404 for non-members): expenses and income entries merged, newest first, cursor pagination, filters for month, kind (`expense` | `income`), category and `source`. Money output as elsewhere; each item says its kind and carries the fields the UI needs to open the existing edit dialogs. Tests including isolation and cursor stability. Regenerate the client.
- [ ] Web `/transactions` per spec 10.2 with the Imported tag and the `source=import` filter. Add and edit open the existing expense and income dialogs ("Earnings" wording in the UI, `income` in the API). The old `/expenses` and `/income` routes redirect. Recurring income sources move to the place the spec names.
- [ ] Update the HEM-022 Playwright specs and the mock backend. Phone, tablet and desktop pass; lint and build pass.

## Handoff log

### 2026-12-20, Engineer (Sonnet 5.5): implementation

**What I did**
- API: `GET /api/v1/spaces/{space_id}/transactions` (`api/src/hemfin/modules/transactions/`). Two index-backed queries (expenses with the category join, income entries with an outer join to the source), each `LIMIT page+1` under the same keyset condition, merged in memory. No N+1. Order is date, created_at, id (all descending), a total order because ids are UUIDs. Opaque cursor `[date, created_at, id]`, 422 on a bad cursor. Filters: `month` (YYYY-MM), `kind`, `category_id`, `contract_id`, `source`. Default page 25, max 100. Each item: id, kind, date, amount and currency, description, merchant, category `{id, name}` (income without a category: `id` null and `name` is its source, or the whole object is null with no source), source, contract_id, income_source_id, member_user_id, created_at.
- Migration 0010: `source` (`manual` or `import`, CHECK, default manual) on `expenses` and `income_entries`, and composite indexes (space_id, date DESC, created_at DESC, id DESC). HEM-029 must reuse this column instead of adding its own.
- Client regenerated.
- Web: `/transactions` per spec 10.2 (components in `web/src/components/transactions/`, logic in `web/src/lib/transactions/`). Segmented All / Spending / Earnings, native period select, Filter disclosure (Category, Imported only) with chips, row lists with date groups, the Imported tag and "+" on earnings, one Add control (bottom sheet on phone, menu from md) with Spending, Earnings, Contract, "Show 25 more", empty and filtered-empty states. The existing expense and earnings dialogs open from rows and the Add menu. They now take a narrow draft type, say "spending" and "earnings", use "Delete this transaction?", and show the "Imported from a bank file" note.
- Removed: `ExpensesView`, `IncomeView`, `TypeSwitch`, `MonthGroups`, `MonthHeader`, `DateRangeFields`, the old list filters and list calls, `rangeError`, `groupByMonth`, and their tests. `/expenses` and `/income` redirects are unchanged; the stale `contract_id` query that Next forwards is now dropped by the page.
- Tests: `api/tests/test_transactions_db.py` (ordering with created_at and id ties, cursor walks at many page sizes, stability under inserts, filters, isolation, 404 for strangers, Decimal strings, edge cases), `web/src/lib/transactions/transactions.test.ts`, `web/tests/transactions.spec.ts` (replaces `expenses.spec.ts` and the entries half of `income.spec.ts`; 36 tests on phone, tablet and desktop), mock backend route.

**Verify**
- API (Postgres 16, `alembic upgrade head` first): `uv run ruff check . && uv run ruff format --check . && uv run mypy src && uv run pytest` gives 347 passed. `npm run check:api-drift` at the root.
- Web: `npm run lint`, `npm test` (141), `npm run build`, `npx playwright test` (full), `npx playwright test -c playwright.dev.config.ts`.
- Screenshots (light and dark each): `web/test-results/screenshots/hem036/{phone,tablet,desktop}/` with `list-populated`, `list-empty`, `list-household`, `list-more`, `list-loading`, `list-error`, `list-no-match`, `list-filters-open`, `list-filtered`, `list-add-menu`, `list-contract-chip`, `form-spending-*`, `form-earnings-*`, `form-edit-imported`, `confirm-delete`.

**Known limitations and follow-ups**
- The period select offers this month, the eleven before it, and All time. The API takes one month, so the spec's "Last 3 months" and "This year" are not offered. Needs a PM decision (a `from`/`to` pair on the API would allow them).
- No "Upload a file" link or import-flavoured empty state yet: commented spots in `transactions-view.tsx` for HEM-034. The empty state offers "Add spending" and "Add earnings" for now.
- I added a `contract_id` filter (expenses only) to the API and kept the contract chip, because the contract page links to `/transactions?contract=ID` (spec 16.4).
- `category_id` and `contract_id` leave out earnings (they have neither).
- The family of "Delete this transaction?" copy uses the existing "It cannot be undone." body, not the spec's "removed from your totals" sentence.
- The Contracts view still uses `DataTable` (HEM-037).

## Review
