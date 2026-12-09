# HEM-024: SEK only, remove multi-currency (API and web)

**Phase:** 3 (follow-up) · **Status:** In Review · **Owner:** Engineer · **Depends on:** HEM-018 to HEM-023

## Goal
The user decided on 2026-11-27 that the POC is for Sweden only and uses SEK. Remove multi-currency support and keep the code simple. Records keep a `currency` column and responses keep `currency: "SEK"`, so CLAUDE.md rule 3 still holds and multi-currency can return later without a data migration.

## Decisions (from the user, final)
1. **Data model.** Keep a `currency` column on contracts, expenses, income sources and income entries. The server always sets it to "SEK"; it is no longer an input.
2. **Format.** UI text stays English. Numbers and dates use Swedish conventions (sv-SE): amounts like "1 234,50 kr", dates like "1 jan. 2027". Amount fields accept a decimal comma ("12,50") and also a dot ("12.50").

## Acceptance criteria
**API**
- [ ] Remove the FX feature completely: `modules/fx`, `GET /api/v1/fx/rates`, `POST /internal/jobs/fx`, the `FX_*` settings and their `.env.example` entries, the `defusedxml` and `types-defusedxml` dependencies, and the FX tests and fixtures. Keep the `.gitleaksignore` entries.
- [ ] Alembic migration `0009` (down_revision "0008") drops `app.fx_rates`; its downgrade recreates the table as in 0007. Old migrations are untouched.
- [ ] Contracts, expenses, income sources and entries: create and patch no longer take `currency` (extra fields are ignored); the server writes "SEK"; the column gets `server_default 'SEK'`; no CHECK constraint (older rows may hold other codes and display their own). Amount validation: > 0, at most 2 decimals, strict string input.
- [ ] Simplify `core/money.py` (no minor-units table, no `Currency` type). Keep the Money/MoneyBase output shape `{amount, currency}`.
- [ ] Remove `base_amount` from expense and income-entry responses.
- [ ] Dashboard: remove `base_currency` and `unconverted_count`. Totals are plain Decimal sums in SEK, still Money-shaped. Keep `has_records`, upcoming and the recurring normalisation. Records whose stored currency is not SEK are excluded from totals (noted in a code comment; no UI).
- [ ] Profile: `base_currency` is no longer editable (removed from the PATCH schema), still readable; its server default becomes "SEK" (via the migration). The column stays.
- [ ] `jobs-cron.yml`: remove the `fx` schedule, option and case entries; keep `daily` and `weekly`.
- [ ] Update the tests. Regenerate the client with `npm run gen:api`.

**Web**
- [ ] `AmountInput` has no currency select; it shows a "kr" suffix. `currencyError` and its plumbing are removed. `ConvertedAmount` and every `base_amount` use are removed. The dashboard unconverted hint and its tests are removed.
- [ ] The currency field is removed from the contract, expense and income forms and their problem mapping. The base-currency field is removed from the profile page.
- [ ] Formatting through `FormatProvider` and the format lib: always sv-SE for money and calendar dates, tabular numbers, no float parsing, `whitespace-nowrap` on amounts.
- [ ] Amount parsing accepts "12,50", "12.50", "12" and "1 234,50" (regular or non-breaking spaces between digit groups). It rejects more than one decimal mark, more than 2 decimals, letters and signs. Hint: "Use a comma before the öre, like 12,50." The value sent to the API is always a dot-decimal string. Unit-tested.
- [ ] Playwright tests and the mock backend are updated; screenshots for the touched screens are regenerated under `web/test-results/screenshots/hem024/`.

**Docs**
- [ ] `docs/PROJECT_PLAN.md`: Market decision is "Sweden only, SEK (POC, user decision 2026-11-27). Multi-currency later."; "Multi-currency with an FX cron job" is removed from Phase 3; FX and `FxRate` are removed from the architecture and data model with a one-line "deferred" note.
- [ ] `docs/design/finance.md`: shared blocks and fields marked "Removed (SEK only, HEM-024)".
- [ ] `docs/backlog/board.md`: HEM-024 row added under Phase 3; the FX follow-up line removed.
- [ ] `docs/deploy.md`: FX settings mentions removed (none were present).

## Handoff log

### 2026-11-27 Engineer
Removed multi-currency. PR: https://github.com/rizvisarwar/HemFin/pull/34

**What changed**
- API: FX module, routes, settings, `defusedxml` and tests removed. Migration 0009 drops `app.fx_rates` (downgrade recreates it as in 0007) and sets `server_default 'SEK'` on the four `currency` columns and on `profiles.base_currency`. `core/money.py` is now `Amount`, `validate_amount`, `AmountIn` (input) and `MoneyBase` (output). Create and patch ignore a client-sent `currency` (default pydantic behaviour; the profile PATCH keeps `extra=forbid`, so `base_currency` there is a 422). Dashboard sums only rows stored as SEK.
- Web: sv-SE `format.ts`, `FormatProvider` without props (the layout no longer fetches the profile), `parseAmount(raw)`, `AmountInput` with "kr". A row stored in another currency shows its own ISO code. Month headings stay English ("November 2026").
- The profile Locale field stays (it still seeds the phone country); its hint now says numbers and dates use the Swedish format for now.

**How to verify**
- API: ruff, mypy, pytest (334 passed) against Postgres 16, `alembic upgrade head` and the roundtrip test.
- Web: lint, `npm --prefix web test` (unit), build, full Playwright. Screenshots: `web/test-results/screenshots/hem024/`.

**Known limitations and follow-ups**
- Existing profiles keep their stored `base_currency` (not rewritten); it is unused.
- `docs/design/app-shell.md`, `design-system.md` and `profile.md` still mention currency; only `finance.md` was updated, as asked.
- Service functions still take an unused `user_id` argument in expenses and income (kept to avoid router churn).

## Review

### Round 1 (2026-12-09)
Reviewer: APPROVED. No blocking findings. Findings 1 to 9 are nits; they can be fixed in this PR or as a follow-up.

**Checked (pass):** every API and web acceptance item is met and has a test; money is `Decimal` throughout, and the parser never converts to a number (`web/src/lib/finance/amount.ts`, NBSP and narrow NBSP tested); space scoping and `require_space_member` are unchanged on all finance routes; migration 0009 drops only `app.fx_rates`, its downgrade recreates it as in 0007, and the roundtrip test passes against Postgres 16; no `fx`, `base_amount`, `unconverted_count`, `currencyError`, `ConvertedAmount` or `defusedxml` left in `api/src`, `web/src`, `packages` or the openapi file (the only `base_currency` left is the read-only profile field, and the only `currency` left is the output field); `api/openapi.json` and `packages/api-client/src/schema.d.ts` match the API; no `FX_*` settings or secrets in config or `.env.example`; the cron workflow keeps `daily` and `weekly`.

**Findings**
1. **nit** `web/src/components/layout/auth-layout.tsx:16`: "Expenses and income, any currency" is no longer true. Fix: "Expenses and income in SEK" (or drop the clause).
2. **nit** `web/src/app/(app)/profile/page.tsx:52`: the description "Your details, currency and addresses." names a field that is gone. Fix: "Your details and addresses."
3. **nit** `web/src/components/income/sources-view.tsx:55`: `const phrase = ...` lost its indentation when the function body was reduced. Fix: restore the two-space indent.
4. **nit** `web/src/lib/finance/problem.ts:14` (`invalid_amount: "amount"`) and the test at `web/src/lib/finance/common.test.ts:132`: the API no longer emits `invalid_amount` (no match in `api/src`), so this mapping is dead. Fix: remove the mapping and its test. See also finding 7.
5. **nit** `api/src/hemfin/modules/dashboard/service.py:58` and `api/src/hemfin/modules/dashboard/router.py:48`: `user_id` is now unused in `dashboard()`. Drop it from both. The same applies to the expense and income service functions, which the handoff already lists as a follow-up. Deferring that part is fine.
6. **nit** `api/src/hemfin/modules/profile/schemas.py:89`: `for name in ("locale",):` is a one-item loop. Fix: `if "locale" in self.model_fields_set and self.locale is None: raise ValueError("locale cannot be null.")`.
7. **nit** Amount errors now lose their field. `api/src/hemfin/core/money.py:92` (`AmountIn._check_amount`), and the `_checks` validators in `api/src/hemfin/modules/{expenses,income,contracts}/schemas.py`, raise at model level. I checked this with pydantic: a bad amount gives `errors[].loc == []`, so the API reports `["body"]`, not `["body","amount"]`. Before this PR, a PATCH that sent only `amount` raised `invalid_amount` from the service, and the web mapped that inline to the amount field. That inline mapping is now lost for that path. The web validates first, so users rarely reach it. Fix: move the check into `@field_validator("amount")` on the create and patch schemas, so the loc is `["body","amount"]`. Then the mapping in finding 4 can go too.
8. **nit** `web/src/components/ui/amount-input.tsx:81`: the "kr" suffix is `aria-hidden`, so a screen reader never announces the unit. Fix: give the label a visible or screen-reader "(kr)", for example "Amount (kr)". Low severity.
9. **nit** `docs/backlog/board.md:65`: the HEM-024 row has no PR number (should be #34). Line 11 still says "HEM-024 (SEK only) follows".
10. **nit** Stale design docs outside the ticket's list: `docs/design/design-system.md:398` (multi-currency lists), and `docs/design/app-shell.md` and `docs/design/profile.md` still describe currency. The handoff already notes these. Fix: a follow-up ticket, or fix them here.

**Commands run** (worktree of `origin/hem-024-sek-only`, local Postgres 16 started from the `pgserver` package, not in the repo)
- `uv sync`: pass
- `uv run ruff check .`: pass ("All checks passed!")
- `uv run ruff format --check .`: pass (86 files already formatted)
- `uv run mypy src`: pass (62 source files, no issues)
- `uv run pytest` without `DATABASE_URL`: 197 passed, 137 skipped
- `uv run alembic upgrade head` with `DATABASE_URL`: pass
- `uv run pytest -v` with `DATABASE_URL`: 334 passed (includes `test_migration_roundtrip`)
- `npm ci` (root): pass
- `npm run check:api-drift`: pass ("API client is up to date.")
- `npm run lint` (web): pass
- `npm test` (web unit, `node --test`): pass
- `npm run build` (web): pass
- `npx playwright test`: not run locally. The CI `web` job is green on the PR. The screenshots are gitignored and were not checked.
