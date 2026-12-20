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

### 2026-12-20, Engineer (Sonnet 5.5): round 2 (review round 1 findings)

- 1 (forged cursor 500): `decode_cursor` converts with `astimezone(UTC)` inside the try, so year 1 and year 9999 with an offset are 422. The core `pagination.decode_cursor` had the same pattern and got the same one-line fix. An empty `cursor=` is now a 422 too (it was treated as no cursor). `test_bad_input_is_422` adds both reviewer cases plus empty, 60,000 characters, wrong types, wrong arity (2 and 4 items), an object, null, a bad date and a bad uuid. Codec reuse (nit 6): kept my own, because the core one is a two-part `(timestamp, id)` key and this list needs three parts (date, created_at, id); bending core to three parts would change every other list's cursor format.
- 2 (period, PM decision): API takes `from` and `to` (inclusive dates; either alone is fine; `from` after `to` is `invalid_dates`; more than 3 years apart is `range_too_long`) next to `month`; `month` with `from` or `to` is `invalid_period`, all 422. UI offers exactly This month (default, also with no `?period=`), Last 3 months (the current month and the two before it), This year, All time, in a native select; the address carries `?period=3months|year|all` (absent for the default), and an unknown value falls back to this month. Tests: inclusive bounds, each bound alone, the 3-year limit, kind and cursor with a range, isolation (another space's rows never appear, a stranger gets 404), the 422 cases; unit tests for `periodQuery` across year ends; a Playwright test for the four options, the address and a shared link.
- 3 (delete copy): both dialogs now read "It is removed from your totals. You cannot undo this." Tests updated.
- 4 (edit keeps links): new test "editing a spending row keeps its contract and its member" asserts the form shows both, the PATCH payload carries `contract_id` and `member_user_id`, the stored record keeps them, and the refetched row still says "For Jordan Kim".
- 5 (designer, 768 px): the type switch now sits on its own row and spans the column at every width, three equal items. Playwright asserts the track spans the column, the three items are within 2 px of one another and no label has scrollWidth above clientWidth (phone, tablet, desktop).
- 6 (designer, error state): spec 9.10 panel with the CircleAlert icon, the title "Transactions did not load", two sentences, Retry, `role="alert"`; the test asserts each.
- Nit 5 (leaky category): the item is clean now. Expenses carry `category {id, name}` and null `income_source`; income carries `income_source {id, name}` (null with no source) and a null `category`. `income_source_id` is gone (it is `income_source.id`). Documented on the schema and the route; client regenerated; web, mock and tests follow.
- Nit 12 (indentation): fixed. Dropped copy (nit 10): the spec's delete sentence is restored (finding 3); the contract name in the expense row and "Category unavailable" are not spec copy and stay out.
- Nits 7 to 11 and 13 are in HEM-037's carry-over list. The designer's follow-ups 3 to 11 were not in the ticket or the PR thread, so I could not copy them: the PM needs to add them to HEM-037 (a placeholder line is there).

**Results**
- `api/`: `alembic upgrade head`, `uv run ruff check .`, `ruff format --check .`, `mypy src` all pass; `pytest` 349 passed. `npm run gen:api` then no drift.
- `web/`: `npm run lint` pass; `npm test` 143 of 143; `npm run build` pass; full `npx playwright test` 820 passed, 17 skipped (project-conditional), 0 failed; dev config 1 passed.
- Screenshots, `web/test-results/screenshots/hem036/{phone,tablet,desktop}/`, each light and dark: `list-populated`, `list-empty` (tablet empty and dark included), `list-loading`, `list-error`, `confirm-delete`, plus the round 1 set (`list-filters-open`, `list-add-menu`, `list-no-match`, forms).
### 2026-12-20, Engineer (Sonnet 5.5): round 3 (designer blocking item and small items)

- Delete confirm scrim: Base UI does not render the backdrop of a nested dialog unless `forceRender` is set, so the confirm opened over a bright form. `ResponsiveDialog` now sets `forceRender` on its backdrop; the form is dimmed behind the confirm (new `phone/confirm-delete-*.png`). Button order, the Keep focus ring and focus management are unchanged. Playwright asserts, on all three projects, that a point inside the form's sheet lands on neither the form nor the sheet, and that two scrims exist. This touches every confirm dialog, so I also ran the contracts, profile and households specs (317 passed).
- Loading: the skeleton already had `role="status"` "Loading transactions"; the test now asserts it.
- Range cap is calendar: `to` may be at most `from` plus 3 calendar years (29 February counts as 28 February). Boundary test: exactly 3 years 200, one day more 422 `range_too_long`, plus the leap-day case.
- Empty `cursor=` is ignored (200) again, as in the rest of the API; the core `decode_cursor` is unchanged on that. The test asserts it.
- Default period: the build defaults to This month; the "All time" capture came from the tests' `allTime()` helper, which selects it on purpose for fixed-date seeds. A new test asserts the default with `/transactions` and `/transactions?type=spending`.
- Error copy uses `text-balance`.
- Results: API ruff, format check, mypy pass, pytest all passed (Postgres 16, `alembic upgrade head`); API unchanged in shape, `gen:api` leaves no diff; `npm run lint`, `npm test` (143), `npm run build` pass; transactions and smoke specs 213 passed on phone, tablet, desktop; dev config 1 passed.
## Review

### 2026-12-20, Reviewer (Haiku 5.5): Round 1

**Verdict: CHANGES_REQUESTED**

Checked: `require_space_member` and 404 for strangers (incl. foreign `contract_id`/`category_id`), merged order and keyset cursor, filters, Decimal output, RFC 7807, migration 0010 (upgrade, downgrade, round trip, default and CHECK), openapi/client drift, removed code, redirects, dialog wording, Playwright coverage.

**Verification run (clone of PR head e1ef9e1, Postgres 16, `alembic upgrade head` first)**
- `uv run ruff check .`: pass. `ruff format --check .`: pass. `mypy src`: pass. `pytest`: 347 passed.
- EXPLAIN ANALYZE on 20,000 expenses and 5,000 income entries: both sides use the new composite indexes with LIMIT, about 0.1 ms, no full sort.
- `npm run check:api-drift`: pass. `npm ci`, `npm run lint`, `npm test` (141 pass), `npm run build`: pass.
- Playwright full suite, all projects: 817 passed, 17 skipped (all skips are project-conditional and pre-existing). Transactions and smoke specs are included in that run.
- `npx playwright test -c playwright.dev.config.ts`: 1 passed.

**Findings**

1. **blocking** `api/src/hemfin/modules/transactions/service.py`, `decode_cursor`: a forged cursor returns 500, not 422. Repro: a cursor of `["0001-01-01", "0001-01-01T00:00:00+01:00", <uuid>]` or `["9999-12-31", "9999-12-31T23:59:59-23:59", <uuid>]` raises OverflowError on the UTC conversion and then asyncpg DataError, giving a 500 problem+json. Fix: call `created_at = created_at.astimezone(UTC)` inside the existing try, so the overflow becomes 422. Add both cases to `test_bad_input_is_422`. Core `pagination.decode_cursor` has the same pattern (not run against the old routes).

2. **blocking** Period select (`web/src/components/transactions/transactions-view.tsx` and `web/src/lib/transactions/transactions.ts`, `periodOptions`): spec 10.2 requires "This month", "Last 3 months", "This year", "All time". The build offers 12 single months plus All time. Needs a PM decision: either add `from`/`to` to the API and offer the spec's options, or amend 10.2. The engineer flagged this too.

3. **blocking** Delete copy (`expense-form-dialog.tsx` and `entry-form-dialog.tsx`, ConfirmDialog description): spec 9.8 and 10.2 say "It is removed from your totals. You cannot undo this." The code says "It cannot be undone." Use the spec sentence, or get a PM decision to keep the amount-and-date line with the spec sentence.

4. **blocking** Test gap: no test edits a contract-linked expense and checks that `contract_id` and `member_user_id` survive the save. The old suite's contract test covered add only. Add an edit case in `web/tests/transactions.spec.ts` under "edit and delete". The code path (`toExpenseDraft` → `initialValues` → `updateExpense`) looks correct on reading.

5. **nit** `api/src/hemfin/modules/transactions/schemas.py`, `TransactionCategory`: for income it carries the income source name as `category.name` with `id: null`. This works but is leaky. Consider a dedicated `income_source: {id, name}` field in a follow-up.

6. **nit** `service.py` re-implements the cursor codec that `core/pagination.py` already has. Reuse or extend the core helper instead.

7. **nit** Migration 0010 leaves `ix_expenses_space_id_spent_on (space_id, spent_on, id)` largely redundant with the new composite index. Decide whether to drop it.

8. **nit** `web/src/components/finance/month-groups.tsx` now holds only `RecordCardButton` and `RecordRowButton`, used by the earnings sources view. Rename or move the file.

9. **nit** Contract filter: spec M8 says the contract filter is removed from the list, but spec 16.4 and the contract page link need `contract_id`. The engineer kept it as a chip. Ask the PM to reconcile M8 with 16.4.

10. **nit** Dropped copy from the old suite: the contract name in the expense row (not in spec 10.2) and the "Category unavailable" state (the API now supplies names). Confirm both are intentional.

11. **nit** Empty state uses "Add spending" and "Add earnings" instead of spec 10.2's "Upload a file" and "Add one by hand". The commented code defers this to HEM-034. Confirm with the PM.

12. **nit** `transactions-view.tsx` lines 301–349: the dialog props are indented two spaces too far. Run the formatter.

13. **nit, unverified** The contract select in the expense form lists active contracts only. Editing an expense linked to a cancelled contract may show "No contract" while the link is kept on save. Check in a browser.

**Migration (HEM-029 reconciliation)**
- 0010 here: `source` Text, server default `manual`, NOT NULL, CHECK `ck_{table}_source` `IN ('manual','import')` on expenses and income_entries, plus the composite indexes. Upgrade, downgrade, and re-upgrade all pass. Existing rows read `manual`. The CHECK rejects `bank`.
- HEM-029's 0010 (`20261209_0010_bank_import.py`) defines `source` identically on the same two tables (same default, NOT NULL, CHECK name and values), so the models are compatible. It also adds `source` to contracts and income_sources and creates `import_batches`.
- Clean reconciliation: renumber HEM-029's migration to 0011 with `down_revision = "0010"`. Drop its expenses and income_entries parts, keep contracts and income_sources, and keep `import_batches`. Its models then match this branch's `source` on those two tables.

### 2026-12-20, Reviewer (Haiku 5.5): Round 2

**Verdict: APPROVED** (no blocking findings; nits below are for the engineer or a follow-up)

Checked on the PR head cf4a5cc with my own reproductions (scratch Postgres 16, `alembic upgrade head` first).

**Round 1 blocking items**
1. Forged cursors: fixed. Against the live API, every forged case returns 422 problem+json, never 500: year 1 and 9999 with a west offset, arity 0, 2 and 4, nulls, bad date, bad uuid, naive timestamp, wrong types, non-base64, non-JSON, non-UTF-8, 5,000 characters, and `cursor=` (empty). Valid edge instants (year 1 UTC, year 9999 east offset) return 200, which is correct.
2. Period: fixed. `from`/`to` are inclusive: Feb 29 to Feb 29 returns the leap day, Feb 1 to Feb 29 returns three rows, `from` alone and `to` alone work. `from` > `to` is 422 `invalid_dates`. `month` with `from` or `to` is 422 `invalid_period`. Span 1,099 days is 422 `range_too_long`, and `from=0001-01-01&to=9999-12-31` is 422. Web: `periodQuery` gives this month as `month`, last 3 months from the first of the month two back (Jan rolls to Nov), this year from Jan 1, all time with no params. `parsePeriod` maps unknown or missing `period` values to `month`; unit tests cover it.
3. Delete copy: fixed in both dialogs, "It is removed from your totals. You cannot undo this." (spec 9.8, 10.2).
4. Contract and member edit: fixed. `editing a spending row keeps its contract and its member` (transactions.spec.ts:784) asserts the PATCH body and the stored row.

**Core `decode_cursor` change (`astimezone(UTC)`) and other list endpoints**
- Callers: contracts, expenses, income (sources and entries), invitations, spaces. Every existing caller wraps the decode in `if cursor:`, so `cursor=` is ignored there. Confirmed: `cursor=` on expenses, income-entries, income-sources and contracts returns 200, as before.
- Forged year 1 and 9999 cursors on those endpoints now return 422, not 500. This is the same code path that produced the 500 on transactions in round 1. I did not re-run the old main build to show the 500 on those endpoints.
- Valid cursors decode to the same instant, so pagination is unchanged. The full API suite (349) passes.

**Gates**
- API: `ruff check` pass, `ruff format --check` pass, `mypy src` pass, `pytest` 349 passed.
- Migration 0010: downgrade to 0009, upgrade head, `alembic check` (no new operations): pass.
- `check:api-drift`: pass (openapi.json regenerated from the app and the client is up to date).
- Web: `npm run lint` pass, `npm test` 143 passed, `npm run build` pass.
- Playwright full suite: first run 819 passed, 1 failed, 17 skipped. The failure was `smoke.spec.ts:347` (phone account menu, 30 s click timeout). It does not touch this PR's files (no app-shell or layout changes in e1ef9e1..cf4a5cc). Re-running that test on phone 4 times: 4 passed. Second full run: 820 passed, 17 skipped. Treat it as a timing flake under load, but record it.
- Dev config `npx playwright test -c playwright.dev.config.ts`: 1 passed.

**Nits (not blocking)**
1. `api/src/hemfin/modules/transactions/service.py`, `MAX_RANGE_DAYS = 3 * 366`: the cap allows 1,098 days, which is 3 years and 2 days (`from=2030-01-01&to=2033-01-03` returns 200; 1,099 days returns 422). The spec says "at most 3 years apart". Use a calendar check (`to <= from` plus 3 years) and add a test at the exact boundary. The existing test only checks 4 years.
2. Empty `cursor=` behaves differently by endpoint. Transactions returns 422; the other list endpoints ignore it and return 200. Transactions is unreleased and the web never sends an empty cursor (it sends `undefined` for the first page), so no current client breaks. Either treat `""` as no cursor here too (matching the rest of the API), or keep 422 and say so in the endpoint description. The PM should pick one; I would match the rest of the API.
3. Cursor codec duplication (round 1 nit 6) is still open. Accepted as is: the three-part codec is kept, and the core change is the one-line fix.

**Other**
- Cleanup: the scratch Postgres container, the temp clone and temp files are removed. The main checkout was not touched.
