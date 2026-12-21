# HEM-029: API, bank CSV import (analyse and commit)

**Phase:** 5b (Quick start import) · **Status:** In Review · **Owner:** Engineer · **Depends on:** HEM-019 (expenses and income), HEM-024 (SEK only)
**PM security review required** (file upload, Spaces).

## Goal
A member uploads a bank CSV, gets back an analysis to review, then approves it and the records are created. The file is never stored.

## Acceptance criteria
- [x] **`POST /api/v1/spaces/{space_id}/imports/analyze`** (`require_space_member()`, multipart CSV). Returns a preview, **writes nothing**. The file is processed in memory and discarded.
  - Limits: CSV only (content check, not just extension), at most 900 KB and 5,000 rows, UTF-8 and Windows-1252 decoding, no formulas or macros evaluated, CSV-injection-safe values.
  - **No manual column mapping anywhere.** The AI works out the file layout.
  - **Step 1, layout detection (Haiku, structured output):** the model gets the header row plus at most 15 sample rows and returns a layout: delimiter, header row, date format, decimal and thousands separators, column roles (date, description/merchant, amount, or debit/credit, optional currency and balance), sign convention, and a confidence. The server validates the layout against a strict schema, then parses **every row deterministically** with it. The LLM never sees the full file and never does arithmetic.
  - If the layout fails validation, or the parse success rate on the full file is below 95%, retry once with the parse errors as feedback. If it still fails, fall back to the deterministic heuristics (delimiter, date and number sniffing). If that also fails, return a 422 problem+json: "We couldn't read this file" with the reason. No mapping screen.
  - **Step 2, categorisation and merchant clean-up (Haiku):** send only the **unique** cleaned descriptions (deduplicated, capped at 500), not the whole file, with no amounts and no dates. The model returns, per description: a normalised merchant name, one of the space's category ids (or "Other"), and a flag for "looks like a transfer between own accounts" or "income". Results are validated against the allowed category ids.
  - **Data minimisation before any LLM call:** mask digit runs of 6 or more (account, card and personal numbers), IBAN-like and email-like strings. Never send names from the profile, the space or its members (category names are needed for categorisation and are sent). Masking covers digit runs, IBANs and emails only; amounts or dates typed inside a description are only partly masked.
  - Money is `Decimal`, never float. Dates become `date`. Currency defaults to SEK.
  - Classifies each row: negative amount = expense, positive = income. Skips and reports: zero amounts, unparseable rows, likely transfers between own accounts, and rows that duplicate existing records (same date, amount and description in the space).
  - Detects recurring payments with a **deterministic** rule (same normalised merchant, similar amount, regular monthly/quarterly/yearly cadence, at least 3 occurrences) and proposes them as contracts. Detects recurring income and proposes income sources.
  - **Consent:** the request must carry `ai_consent: true`, otherwise 422. Without consent nothing is sent to the LLM.
  - **Config and secrets:** `ANTHROPIC_API_KEY` is a `SecretStr` in `Settings`, read from env or secret files, never hardcoded, in `.env.example` with a placeholder and `render.yaml` as `sync: false`. A missing key must not stop the whole app: import returns 503 with a clear message and the key name. Per-request timeout, and a per-user and per-space rate limit (for example 5 analyses per hour). Log only counts, latency and token usage, never file content.
  - Response: `{summary, categories, proposed_contracts, proposed_income_sources, rows, skipped}` with a stable `row_id` per row. Cursor pagination is not needed (capped at 5,000 rows).
- [x] **`POST /api/v1/spaces/{space_id}/imports/commit`** takes the user's approved selection (row ids to include, category overrides, accepted contract and income-source proposals) plus the analysed rows. The server **re-validates every row** (never trusts client totals) and creates expenses, income entries, contracts and income sources in one transaction, tagged `source = "import"`. Returns counts and created ids. Idempotent per `import_id` (a retry does not duplicate).
  - Alembic migration (schema `app`) for the `source` column on expenses and income entries, and the idempotency key.
- [x] A non-member gets 404. Another space's data is never read or written.
- [x] **Tests:** the Anthropic client is behind an interface and **mocked in tests** (no network, no key). Cover: several layouts (Swedish `;` and `,` decimals, debit/credit columns, ISO and dd/mm/yyyy dates), a bad LLM layout (wrong column, invalid JSON, hallucinated category id) triggering retry then fallback then 422, prompt-injection text inside a description (it must not change the layout or categories outside the allowed set), masking of digit runs and emails before the call, missing consent, missing key (503), rate limit, malformed and hostile files (oversized, binary, formula cells, huge rows), duplicates, transfers, recurring detection, commit idempotency, rollback on failure, isolation (stranger 404). Fixtures use synthetic data only, never real bank data.
- [x] **Decisions from the HEM-028 spec review (`docs/design/import.md` section 11 and 15):**
  - The analyse response includes `import_id` (commit is idempotent per `import_id`) and `skipped[]` items of `{row_number, reason_code}` with codes `duplicate_existing`, `zero_amount`, `unreadable_row`, `other_currency`.
  - Rows in a currency other than SEK are skipped with `other_currency`. SEK only.
  - `rows[]` carry `kind`, `flags[]` (`unknown_category`, `possible_duplicate`, `possible_transfer`) and `included_by_default`. Possible transfers are **not** skipped: they are flagged and excluded by default. Duplicates of existing records are skipped; duplicates inside the file are flagged and included by default.
  - `summary` has `months_covered`, expense and income `{count, total}`, and `categories[]` with totals and share. Totals cover the whole file; the browser never sums money.
  - **Mask `original_description` in the response** with the same rule as the AI call (digit runs of 6 or more, IBAN-like, email-like), so the API never returns more than the AI was allowed to see.
  - `source` (`manual` | `import`) on expenses, income entries, **contracts and income sources**, with a `source` filter on the list routes. Migration covers all four tables.
  - Dashboard response adds `has_expenses_or_income` (the existing `has_records` also counts contracts).
- [x] Regenerate the TS client.

## Design notes
- Module `modules/imports/` (router, schemas, service, parsing, rules). Pure functions for parsing, classification and recurrence detection so they are easy to test.
- Do not log file contents, descriptions or amounts.
- Later formats (OFX, XLSX, bank-specific) plug in behind a parser interface. Not now.
- The LLM calls live behind a small `ImportAnalyzer` interface with a Haiku implementation, so the Phase 7 agent platform can take it over later. Use model id `claude-haiku-5-5` from config, not hardcoded in logic.
- GDPR: bank descriptions can reveal health, religion and similar. Consent text and the Anthropic DPA / privacy notice wording are a PM follow-up before this goes to real users beyond the POC (same item as Phase 8). Do not enable the feature in prod until the user confirms.

## Handoff log

### 2026-12-09, Engineer (Sonnet): implementation, PR https://github.com/rizvisarwar/HemFin/pull/45
**Done** (branch `hem-029-import-api`, module `api/src/hemfin/modules/imports/`):
- `POST /api/v1/spaces/{id}/imports/analyze` (multipart `file` + `ai_consent`) and `POST .../imports/commit`, both under `require_space_member()` (non-member 404). Analyse writes nothing and keeps the bytes in memory only. Order of checks: member (404), consent (422 `consent_required`), key (503 `ai_unavailable`, detail names `ANTHROPIC_API_KEY`), file checks (413/422), rate-limit gate, AI.
- Layering: `layout.py` (strict `Layout` schema), `parsing.py` (decode UTF-8/UTF-16 BOM/Windows-1252, content checks, deterministic parse with `Decimal`, heuristic layout fallback), `masking.py` (the single masking rule, also applied to `original_description`), `rules.py` (recurrence, transfer hint, proposal ids), `analyzer.py` (`ImportAnalyzer` protocol, `HaikuImportAnalyzer` on the official `anthropic` SDK, forced tool call with a JSON schema), `service.py`, `router.py`, `ratelimit.py`, `models.py`.
- Step 1 layout: model sees at most 16 masked raw lines; output validated against `Layout`; whole file parsed deterministically; below 95% parse rate or invalid layout gives one retry with parse-error counts as feedback, then heuristics, then 422 problem+json titled "We couldn't read this file" with `code` in `not_csv | no_rows | unreadable_layout | low_parse_rate | bad_encoding | too_many_rows`. Step 2: unique masked descriptions only (cap 500, chunks of 100), no amounts or dates; every answer validated (category id must be in the space's visible categories and match the row kind, else "Other" plus `unknown_category`; merchant cleaned and masked).
- Response: `import_id`, `summary` (`months_covered`, `expenses`, `income`, `categories[]` with `share` as a fraction string such as "0.1912"), top-level `categories` (the space's categories, for the per-row select), `proposed_contracts`, `proposed_income_sources`, `rows[]` (flat `amount`/`currency`, `kind`, `flags`, `included_by_default`, newest first), `skipped[]` (`row_number` = file line, codes `duplicate_existing`, `zero_amount`, `unreadable_row`, `other_currency`). Possible transfers are flagged and excluded by default; repeats inside the file are flagged `possible_duplicate` and included; duplicates of existing records (same date, amount and description or merchant) are skipped.
- Commit: re-validates every row (amount via `validate_amount`, date not in the future, category visible to the space and of the row's kind, text re-cleaned and re-masked, SEK only), recomputes the proposals itself from the posted rows (a posted proposal id that does not match is a 422), no duplicate re-check (see Round 5, accepted trade-off). One transaction; idempotent per `(space_id, import_id)` through `app.import_batches` (unique constraint plus `ON CONFLICT DO NOTHING`, so concurrent retries are safe). First commit returns 201, a replay returns 200 with the stored result.
- Migration `0010` (schema `app`): `source` (`manual` | `import`, CHECK) on expenses, income entries, contracts, income sources; `import_batches`. `source` is in all four Out schemas and a `source` query filter is on the four list routes. Dashboard adds `has_expenses_or_income`.
- Config: `ANTHROPIC_API_KEY` (`SecretStr`, optional, blank = unset, no default) in `Settings`, `api/.env.example` (commented placeholder), `render.yaml` (`sync: false`), `docs/deploy.md`. Plus `ANTHROPIC_MODEL` (default `claude-haiku-5-5`), `IMPORT_AI_TIMEOUT_SECONDS`, `IMPORT_RATE_LIMIT_PER_HOUR` (default 5, per user and per space). Missing key does not stop startup.
- HEM-024 review nit: `AmountIn` now uses a `field_validator`, so `errors[].loc` is `["body","amount"]` again (tests added).
- Client regenerated (`npm run gen:api`, drift check clean). One web test fixture gained the new required `has_expenses_or_income` field; no UI change.

**Tests** (all synthetic, Anthropic client mocked, no network or key): masking, parsing and layouts (Swedish `;` with decimal comma and space thousands, `,` with dot decimals, debit/credit, ISO, dd/mm/yyyy and mm/dd/yyyy dates, Windows-1252, UTF-16), hostile files (binary, NUL, oversized, 5,100 rows, huge cells, formula cells, 100 kB cell), layout retry/heuristic/422 paths (invalid JSON, wrong column, out-of-range column), Haiku analyzer with a mocked SDK client (forced tool call, no text in the system prompt, chunking, SDK errors, logs hold no content), prompt-injection (hallucinated or foreign category id, formula merchant, bogus flag, evil layout), missing consent, missing key 503, AI outage 503, rate limit with `Retry-After`, upload size gate (413/411), duplicates, transfers, recurrence, commit idempotency, rollback on a DB failure, tamper cases, stranger 404, cross-space isolation, source filters, dashboard flag, and the migration round trip.

**How to verify**
- `cd api && uv run ruff check . && uv run ruff format --check . && uv run mypy src && uv run pytest` (DB tests need `DATABASE_URL` after `uv run alembic upgrade head`). Result here: 425 passed with a local Postgres 16, 268 passed and 157 skipped without one.
- `npm run check:api-drift` at the repo root; `cd web && npm run lint && npm run build && npm test`.

**Known limitations and follow-ups**
- Rate limit is in memory, per API instance (fine for the single free Render instance; move to the DB or a cache if the API scales out).
- Starlette spools a multipart upload over 1 MB to a temp file for the length of the request (deleted when the request ends). The upload is capped by a Content-Length check before the body is read (413, or 411 when the length is missing), and the in-memory processing never writes the content anywhere else. A strictly memory-only receiver would need a custom body parser.
- Commit trusts that posted rows came from an analysis only in the sense that each field is re-validated; the file is not stored, so it cannot be compared with the original. A member could post made-up rows, which they could also create by hand through the normal routes, so this adds no new privilege.
- Contracts created from proposals are not linked to the imported expenses (`contract_id` stays empty), and the dashboard "recurring" and "spent" figures can count the same payments twice. Follow-up for the PM to decide.
- Weekly cadence is not proposed (ticket lists monthly, quarterly, yearly). Foreign-currency rows are skipped (`other_currency`).
- GDPR: the feature must stay off in production (no `ANTHROPIC_API_KEY` on Render) until the PM confirms the consent text and the Anthropic DPA wording.
- I could not call the real Anthropic API (no key, by design). The `anthropic` SDK call shape and the strict layout tool schema are verified against a mock and against the SDK's type stubs only; the first run with a real key should be watched for schema rejections (for example how the model handles `null` for optional columns).

### 2026-12-09, Engineer (Sonnet): review round 3 fixes (round 2 findings)
1. Fixed: the duplicate check compared raw stored text with masked file text. Both sides now go through one `_key()` (clean, mask, normalise) on analyse and on the commit re-check, for expenses (description and merchant) and income entries. Tests: manual records with a spaced digit group, a digit run and an e-mail (expenses) and a digit run plus e-mail (income) give `duplicate_existing` on analyse, and a commit after the records appear gives 409 `rows_changed` with nothing created.
2. Fixed: both wireframe borders in `docs/design/import.md` realigned.
3. Fixed: the `assert` is gone; each contract proposal is stored with its non-Optional category, so there is nothing left to narrow.
4. Fixed: a cell over the csv field limit now gives 422 code `field_too_long` ("A cell in the file is too long."), documented in the router's 422 description. OpenAPI and client regenerated. Test added.
Checks: ruff, ruff format --check, mypy clean; pytest with Postgres 433 passed; `npm run check:api-drift` clean.

### 2026-12-09, Engineer (Sonnet): review round 1 fixes
1. Fixed: `heuristic_layout` catches `csv.Error` and returns None, so an oversized field gives 422 instead of 500. Test: a 200 kB field with two invalid AI layouts, and with a valid one, gives 422 "We couldn't read this file".
2. Fixed: `MAX_BYTES` is 900,000 and `UploadSizeLimitMiddleware` rejects Content-Length above 1,000,000 (413), so the request stays under 1 MiB and Starlette never spools it to disk. Copy updated to 900 KB (error messages, router description, this ticket, `docs/design/import.md`; HEM-030 has no size copy). OpenAPI and client regenerated. Tests: a file of `MAX_BYTES - 1` bytes is accepted, `MAX_BYTES + 1` gets 413, and a declared length of 1,000,001 gets 413 before auth. The earlier "spooling" limitation no longer applies.
3. Fixed: dropped the `MZ` magic check (NUL and other binary checks stay). Test: a CSV starting with "MZ" decodes.
4. Fixed: removed the unreachable branch; `contract_by_id` only holds categorised proposals.
5. Declined by the PM: 413/411 are the same for everyone, so nothing leaks. PR notes reworded.
6. Fixed: space-separated digit groups with 9 or more digits are masked ("070 123 45 67", "123 456 789"); dash-separated dates and amounts like "1 234,50" are untouched; compact-date protection kept. Tests for each.
7. Declined by the PM: category names are sent on purpose. Ticket wording clarified (above).
8. Declined by the PM.
9. Fixed: test that the per-call timeout and `max_retries=1` reach `anthropic.AsyncAnthropic`.
Checks: ruff, ruff format --check, mypy clean; pytest with Postgres 431 passed; `npm run check:api-drift` clean.

### 2026-12-21, Engineer (Sonnet): merged `origin/main` (HEM-035, HEM-036) into this branch
- Both this branch and HEM-036 had an Alembic revision `0010`. HEM-036's (`20261220_0010_transactions_source_indexes.py`, already on `main`) keeps `0010` and adds `source` to `expenses` and `income_entries` plus the Transactions indexes. This branch's migration is renumbered to `0011` (`20261221_0011_bank_import.py`, `down_revision = "0010"`) and made additive: `source` (same type, default `manual`, NOT NULL, `ck_<table>_source` CHECK) on `contracts` and `income_sources` only, and the `import_batches` table. No HEM-029 behaviour or duplicate-detection logic changed.
- `alembic/env.py` now imports `hemfin.modules.imports.models`, so `import_batches` is in the metadata and `alembic check` reports no drift (it listed the table as removed before).
- Checked on Postgres 16: one head (`0011`); `upgrade head`, `downgrade -1`, `upgrade head`, and a full `downgrade 0009` then `upgrade head` all work; `alembic check`: "No new upgrade operations detected."; full API suite, web unit tests, and `check:api-drift` pass. Chain: `0006 -> 0008 -> 0009 -> 0010 -> 0011`.

### 2026-12-21 - Engineer (Sonnet): exact duplicate check (owner decision, option A)

**Problem.** The duplicate-against-existing check compared masked text, so two payments to one shop that differ only by a long reference number (masked to `[number]`) could match and be skipped as `duplicate_existing`.

**What changed**
- A row is `duplicate_existing` only when an existing expense or income entry in the space has the same date, the same amount and the exact same description (trimmed, case-folded, whitespace-collapsed; NOT masked, NOT AI-cleaned). The merchant is no longer part of the key.
- The stored description is masked, so exact text cannot be compared from it. Instead the parser keeps the cleaned, unmasked text in memory (`ParsedRow.exact_text`, never stored or returned) and the service hashes it, salted with the space id (`sha256(space_id|normalised text)`). The hash goes out as `fingerprint` on each analysed row, the browser echoes it back on commit, and commit stores it in the new `import_fingerprint` column on `expenses` and `income_entries` (migration 0012, nullable, no new index). Manual records have no fingerprint, so they are hashed from their stored description when compared.
- One query per table, bounded to the file's date range, using the `(space_id, date ...)` indexes from 0010. No text or description is logged.
- Commit no longer re-checks duplicates (the 409 `rows_changed` path is gone from the API). It stays idempotent per `import_id`. The in-file `possible_duplicate` flag is unchanged.
- Client regenerated (`fingerprint` on `AnalyzedRow`, optional on `CommitRow`). Web `buildCommitRequest` passes it through. `docs/design/import.md` (I11 and the `duplicate_existing` row) and the copy in `web/src/lib/analysis/analysis.ts` now say same date, amount and exact description.

**Tests** (`api/tests/test_import_db.py`): exact match skipped (incl. case and spacing); same shop, date and amount with a different reference NOT skipped, and other date or amount are not skipped either; commit no longer re-checks and replay still returns the stored result; re-uploading the same file after commit skips every row. The old "recheck at commit" test and the 409 step in the invalid-commit test were removed.

**How to verify.** Upload a CSV with two lines `SHOP A REF 1111111111` and `SHOP A REF 2222222222` (same day and amount), commit, upload it again: both rows are in `skipped` as `duplicate_existing`. Add a third line with another reference: it is analysed as a new row.

**Known limitations and follow-ups**
- The hash is salted only by space id. A low-entropy value in a description (a phone number) could be brute-forced from the hash by someone with database access. If that matters, switch to an HMAC with a server secret (needs a new secret setting).
- Records imported before this change have no fingerprint, so they are compared by their stored (masked) description and only match lines with no masked part.
- Editing an imported record's description later does not change its fingerprint.
- The web still has a `rows_changed` handler in `describeSaveFailure` that the API no longer returns. It is harmless; remove it in a later web ticket.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### 2026-12-21, Engineer (Sonnet): Round 5 fixes (Round 4 review of 2b9e735)

Owner decisions applied as given. One line per finding:

1. Fixed. The fingerprint is now HMAC-SHA256(key, `space_id|normalised text`), hex, with a new required secret `IMPORT_FINGERPRINT_KEY` (`Settings`, `SecretStr`, read with `.get_secret_value()` only in `require_import_fingerprint_key()`, a blank value counts as unset). A missing key stops startup with `MissingSecretError` naming the variable (checked in the lifespan, before the DB check). Added to `api/.env.example`, root `.env.example` and `docker-compose.yml` (compose), `render.yaml` (`sync: false`), `docs/deploy.md` (generate with `openssl rand -hex 32`, set-once, rotating makes older fingerprints stop matching, rotation section 3b), and CI (the Docker smoke run gets a per-run random key, masked). Tests use an obviously fake literal set in `tests/conftest.py`, not a default in `Settings`. Format validation on the commit schema is unchanged (64 lowercase hex, which an HMAC-SHA256 hex digest still is). Migration 0012 is unchanged: the column is still nullable text; the stored value now means HMAC, and nothing is in production.
2. Accepted trade-off, by the owner. The commit-time duplicate re-check stays removed. Two saved analyses of the same file, or a re-upload between analyse and commit, create the rows twice. The user can delete imported records, and the Imported tag and the source filter make them easy to find. `docs/design/import.md` I11 now says duplicates are checked when the file is analysed and that saving gives no guarantee. The "rows changed" failure copy was also removed from the spec (6.7 / 11.7).
3. Fixed. The exact text is no longer cut at 400 characters before hashing. It is cleaned and normalised in full (bounded by the 900 KB file cap and the cell-length limit). Test: two lines that differ only after character 400 do not match.
4. Fixed. `ParsedRow.exact_text` is `field(repr=False)`. `_Row` holds only the parsed row (its repr uses that) and the HMAC value. Test on the repr.
5. Accepted, no code change. Matching is set based: one stored record skips every identical same-day line in a file (two "Espresso House" -45,00 lines both skip). One-to-one matching is a possible follow-up.
6. Fixed. `CommitRow.fingerprint` is required. The web client already sends it from the analysed row, so nothing else changed. Tests: a missing and a malformed value are both 422.
7. Fixed. The OpenAPI 409 on commit now documents `import_in_progress`, the only 409 left. Removed the `rows_changed` branch and its `changed` kind from `describeSaveFailure`, its unit assertions, the Playwright test for it, and the mock's `rows_changed` answer. Client regenerated (`npm run gen:api`).
8. Fixed. Added tests: malformed or missing fingerprint at commit is 422; an expense and an income entry with the same text do not match each other; a blank description does not match a manual record without a description; the stored `import_fingerprint` equals the analysed one (and is keyed: it differs under another key and from a plain sha256); the fingerprint is not in the expenses or income-entries list responses. Also startup without the key fails naming it, and the key is masked in `repr`.
9. Fixed. The copy in `analysis.ts` and the spec now says: same date, amount and description (capital letters and extra spaces are ignored).
10. Fixed. The 2026-12-21 exact-duplicate entry is moved from Review to this Handoff log (unchanged apart from position). Its "option A" and sha256 wording is superseded by finding 1 above.

**Checks.** `api`: `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy src`, `uv run pytest` (592 passed, 3 skipped Windows-only guards, on a throwaway Postgres migrated to head). `web`: `npm run lint`, `npm test` (170 pass), `npm run build`. Root: `npm run check:api-drift`. Playwright not run here (one test removed, mock simplified).

**Operator note.** `IMPORT_FINGERPRINT_KEY` must be set in Render (and in `api/.env` locally) before this deploys; the API will not start without it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### 2026-12-21, Engineer (Sonnet): Round 6 fixes (Round 5 review of 84ffe58)

One line per finding:

1. Fixed. The docker job's "Validate docker-compose.yml" step now sets a per-run `IMPORT_FINGERPRINT_KEY="$(openssl rand -hex 32)"` next to `POSTGRES_PASSWORD`, never echoed. The smoke-run step already sets its own key; no other workflow step starts the API or compose.
2. Fixed. `api/tests/conftest.py` sets the key from `secrets.token_hex(32)` (per run; still `setdefault`, so a developer's own env wins), and the wrong-key case in `test_import_db.py` uses `secrets.token_bytes(32)`. No secret literal is left in tests. `docs/deploy.md` ("tests and the CI smoke run use a per-run random value") is now accurate, no change needed.
3. Fixed. Removed the `"restart"` action from `SaveErrorView`, and the `onRestart` prop from `ApprovalPanel` and its use in `import-flow.tsx`. No test referenced it. No behaviour change.
4. Fixed. The Round 4 review text (from `edef42c`) and the Round 5 verdict are in the Review section below.

**Known limitations.** None new. Follow-up carried over: one-to-one matching of same-day identical lines (Round 4, finding 5).

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

## Review

### 2026-12-09, Reviewer (Haiku): Round 1, PR #45 at a53c959

**CHANGES_REQUESTED.** 2 blocking, 7 nit. The core design holds: space scoping, consent order, SecretStr config, masking before the AI call, validated outputs, idempotent single-transaction commit. Blocking items 1 and 2 must be fixed or decided first.

**Tests run** (PR head a53c959, Windows, Python 3.11, uv; Postgres 16.2 started locally for the DB run, stopped afterwards)
- `uv run ruff check .`: pass
- `uv run ruff format --check .`: pass
- `uv run mypy src`: pass (74 files)
- `uv run pytest` without DATABASE_URL: 268 passed, 157 skipped
- `uv run alembic upgrade head` then `uv run pytest` with DATABASE_URL on Postgres 16.2: 425 passed, 0 skipped
- `npm run check:api-drift` (repo root): pass
- `npm ci`, `npm run lint`, `npm test`, `npm run build` (web): all pass (133 unit tests)
- Playwright: not run, the ticket has no UI.

**Blocking**

1. `api/src/hemfin/modules/imports/parsing.py:304`: `heuristic_layout` calls `csv.reader` without catching `csv.Error`. A field over 131,072 characters raises `_csv.Error`, and the route returns 500 where the spec requires a 422 once the heuristics fail. Reproduced over HTTP with a synthetic 200 kB field and two invalid AI layouts (temporary probe, not committed). Fix: catch `csv.Error` inside `heuristic_layout` and return None. Add a test in `tests/test_import_db.py` for that case, expecting 422.

2. `api/src/hemfin/modules/imports/router.py:83`: the upload is not held only in memory. Starlette spools any multipart body over 1 MB to a `SpooledTemporaryFile` on disk for the request (`starlette/formparsers.py:135,218`, `spool_max_size = 1 MB`). The ticket's acceptance item "file in memory" and design I4 "never written to storage" are therefore not met for files between 1 and 2 MB. The PR notes disclose this, but the box is checked. Expected: either read the body into memory under the 2 MB cap and parse the `file` part from memory, or the PM explicitly accepts temp-file spooling and amends the ticket and `docs/design/import.md` I4. PM decision needed; not approved as is.

**Nit**

3. `api/src/hemfin/modules/imports/parsing.py:30`: the `b"MZ"` magic rejects any CSV that starts with "MZ" (checked: `MZ-Bank export` gives `not_csv`). Use the full DOS stub or drop the entry.

4. `api/src/hemfin/modules/imports/service.py:611-613`: the "accepted proposal has no category" branch cannot run, because `items` always carry a category. It also raises after the `import_batches` insert (lines 555-566). It rolls back today only because `get_session` closes without committing. Remove the branch, or validate before the insert.

5. `api/src/hemfin/main.py:64` and `imports/router.py:141-175`: the size middleware runs before auth and membership. A non-member who sends an oversized body gets 413, not 404. Membership is not revealed, but the PR notes say "member (404) first". Align the notes, or move the check after the member dependency.

6. `api/src/hemfin/modules/imports/masking.py:16,34`: only contiguous runs of 6+ digits are masked. Spaced or dashed numbers pass through: `123 456 789`, `12-345-678`, `070 123 45 67` (checked). This matches the literal rule in the ticket. PM to decide whether to also mask digit groups that total 6+ digits inside one token, since phone and account numbers are often written that way. If extended, add tests for descriptions and for the layout sample.

7. `api/src/hemfin/modules/imports/analyzer.py:184`: the categorise call sends each space category's `name`, which is user-entered text. The ticket says "never send names from the profile or space". Sending ids and system keys only would remove that question. Also, bank descriptions can contain amounts or dates (for example "Swish 250,00"), which masking does not remove. PM to confirm that masking is the intended scope.

8. `api/src/hemfin/modules/imports/analyzer.py:220`: `HaikuImportAnalyzer` and its SDK client are built on every analyse request. Build the client once in the provider.

9. Timeout: `analyzer.py:132` passes the timeout to the SDK, but no test checks it, and the ticket lists a per-request timeout. Add a test that the client is built with `IMPORT_AI_TIMEOUT_SECONDS`.

**Checklist** (pass unless noted above)
- Spaces: both routes use `require_space_member`; non-member 404 test present. Commit reads only this space's categories, existing rows and batch (`service.py:259,512,472-478,529`). `import_batches` is unique per (space_id, import_id).
- Money: Decimal throughout. `validate_amount` runs on parse and in `AmountIn`. The model output has no amounts, only the sign convention. The parser is deterministic.
- Consent: checked before the provider and the AI call (422). The 503 detail names `ANTHROPIC_API_KEY`. The app starts without the key (tested). The key is a SecretStr, blank counts as unset, and it is never logged. No key literal in the diff. `.env.example` has a commented placeholder, `render.yaml` has `sync: false`, and `docs/deploy.md` is updated.
- Masking: applied to layout lines, to the categorise input (`parsing.py:265`), to the merchant and to `original_description`. Categorise gets unique descriptions only, capped at 500.
- Output validation: strict `Layout` (extra forbidden, StrictInt, column bounds). Category ids must belong to the space and match the row kind. Flags are an enum. Indexes are range-checked.
- File limits: 2 MB read cap, 5,000 rows, binary/NUL/control-character checks, UTF-8/BOM, UTF-16 and cp1252, and leading formula characters stripped from text. Subject to items 1 and 3.
- Commit: every row, category, date and amount is re-validated. Idempotent per import_id. One transaction, with a rollback test. 409 when a row now duplicates an existing one.
- Logging: counts, latency, status and token usage only. Checked in `service.py`, `analyzer.py` and `parsing.py`.
- Migration 0010: schema `app`, `source` on the four tables with a CHECK, `import_batches`, round trip passes.
- OpenAPI and TS client: drift check clean.
- AmountIn `loc`: unit tests in `test_money.py` and `test_import_db.py` cover it.
- Not verified: the real Anthropic API (no key, by design). The first run with a key should be watched for schema rejections.

### 2026-12-09, Reviewer (Haiku): Round 2, PR #45 at 3c87188

**CHANGES_REQUESTED.** 1 blocking, 3 nit. The round 1 blocking items are fixed and were verified over HTTP on a real socket. One new blocking finding: duplicate detection misses manually entered records whose description holds a long digit run.

**Round 1 status:** 1 fixed (422 over HTTP; the round 1 head gives 500). 2 fixed (a 900 KB file and a 1.5 MB request show zero temp-file rollovers; the round 1 head rolled over for 1.5 MB). 3 fixed. 4 fixed. 6 fixed for spaced digit groups (the round 1 head leaked two). 9 fixed (test present and passing). 5, 7 and 8 declined by the PM, no action.

**Blocking**

1. `api/src/hemfin/modules/imports/service.py:206-208` (and `:216-218` for income): existing records are compared on their raw description and merchant, but the file side is masked (`service.py:523-524`). A manual expense whose description holds a long digit run never matches its bank line. Reproduced over HTTP: a manual expense "Swish 070 123 45 67 Anna", 50.00 on 2026-03-02. Analysing the same bank line gives `skipped: []` (expected `duplicate_existing` at row 2), and commit returns 201 and creates a second expense (the manual one plus a `[number]` import). Control: a plain-text manual record is matched, so the rule works for text without digits. The gap existed in round 1 for runs of 6 or more digits, and the spaced rule widens it. Expected fix: apply the same masking to the stored texts before comparing (for example `rules.normalise(safe_description(text, 400))` for expense description and merchant in `_existing_keys`, and for income descriptions). Add tests: analyse reports `duplicate_existing`, and commit returns 409 `rows_changed`, for a manual record that contains digits. Confidence: high.

**Nit**

2. `docs/design/import.md:253` and `:277`: the wireframe borders are now two characters out of line after "2 MB" became "900 KB" (line 253 is 66 characters against a 68-character box, line 277 is 72 against 70). Pad the copy to the box width.
3. `api/src/hemfin/modules/imports/service.py:614`: `assert c.category_id is not None` in production code. The branch is unreachable (every commit item carries a category), and asserts are stripped under `python -O`. Keep the type narrowing without the assert, or drop the Optional from the commit path.
4. `api/src/hemfin/modules/imports/parsing.py:92-93` (`read_records`): a valid layout with a cell over 131,072 characters returns 422 `not_csv` with "The content is not a CSV file." The status is right, but the reason is misleading for a valid CSV. Suggest a specific reason, such as `unreadable_row` with "A cell in this file is too long."

**Checks** (real uvicorn socket, same app code, scratch database)

- Upload limits: a file of 900,000 bytes is accepted (total body 900,221, status 200, zero temp-file rollovers). A file of 900,001 bytes gets 413 `file_too_large` from the handler. A total body of 999,999 or 1,000,000 bytes gets 413 `file_too_large` (file 999,778 bytes, rejected by the 900 KB file check, not by the 1,000,000 middleware). A total body of 1,000,001 gets 413 from the middleware before auth. Chunked with no Content-Length gets 411. So a total body just under 1,000,000 bytes is not accepted: the effective ceiling is the 900 KB file, which matches "at most 900 KB". The 1,000,000 middleware bound is a memory guard, not the file limit.
- Finding 1: a 200 KB field with two invalid AI layouts gives 422 `unreadable_layout` on this head (500 on the round 1 head). With a valid layout it gives 422 `not_csv` (see nit 4).
- Consent: missing or `false` gives 422 `consent_required` with zero AI calls. Missing consent with no key gives 422, so consent is checked first.
- Missing key: consent with no key gives 503 `ai_unavailable`. The detail names `ANTHROPIC_API_KEY` and holds no key value. A non-member with no key gets 404, so membership is checked first.
- Masking before the AI: no digit run of 6 or more, no space group of 9 or more digits, no e-mail and no IBAN reached the layout or categorise calls. `original_description` in the response is masked. Dash dates are left alone. Amounts and dates typed inside a description are only partly masked, as the ticket says (not a finding).
- Isolation: a stranger gets 404 on analyse, commit and list for another space. A record in another space does not cause a duplicate skip.
- Idempotent commit: the first commit gives 201, the replay 200 with the same created ids, and row counts are unchanged (11 expenses, 6 income entries, 1 contract). The same rows with a new import_id give 409 `rows_changed`.
- Rate limit: five analyses give 200, the sixth gives 429 with `Retry-After: 3600`.
- Migration 0010: `alembic downgrade -1` then `alembic upgrade head` both pass, and `current` is 0010 (head). The migration targets schema `app`, the `source` CHECK is on the four tables, and `import_batches` is unique on (space_id, import_id). The downgrade reverses each step.

**Tests run** (head 3c87188, Windows, uv 0.13.13, Python 3.11, Postgres 16.4 on localhost:55432 in a scratch database, removed afterwards). The venv was synced with `uv sync`, and the locked tools were run from it directly, not through `uv run`.

- `ruff check .` (api/): pass, "All checks passed!"
- `ruff format --check .` (api/): pass, 104 files formatted
- `mypy src` (api/): pass, 74 source files
- `alembic upgrade head`, then `pytest` with DATABASE_URL on Postgres 16.4: 431 passed, 0 skipped
- `alembic downgrade -1`, then `alembic upgrade head`: pass
- `npm ci`, then `npm run check:api-drift` (repo root): pass, "API client is up to date."
- Web lint, build and test: not run (no web code changed in round 2). Playwright: not run (no UI).

### 2026-12-09, Reviewer (Haiku): Round 3 (final), PR #45 at cf9c338

**CHANGES_REQUESTED.** 1 blocking, 2 nit. All four round 2 items are fixed and were verified over real HTTP. The new duplicate check removes the false negatives, but it creates a false positive: distinct references that mask to the same text are skipped as duplicates and cannot be imported through the flow. This needs a PM decision (finding 1). Round 3 without approval means escalation under the team process.

**Round 2 status**
1. Fixed. Stored text is masked too. Over HTTP, after the manual record is added, the spaced Swish line, a digit run, an e-mail, an income digit run and an income e-mail each come back `duplicate_existing`. Committing such a row gives 409 `rows_changed` with nothing created. A plain-text duplicate is still skipped, and unrelated rows are still included.
2. Fixed. The wireframe borders in `docs/design/import.md` line up (right borders at columns 52 and 70).
3. Fixed. No `assert` remains in `api/src/hemfin/modules/imports/`.
4. Fixed. A 140,000-character cell and a 200 kB cell both return 422 `field_too_long` over HTTP. The router documents it, and `api/tests/test_import_analyzer.py:295` covers it.

**Findings**

1. **Blocking.** `api/src/hemfin/modules/imports/service.py:193-197` (`_key`) and `:228-237` (`_is_existing`), used on analyse (`:307`) and on the commit re-check (`:538-544`). Masking both sides makes distinct references collapse into one key. Reproduced over HTTP: a manual expense "Klarna 123456789", 120.00 on 2026-03-08, makes the bank line "Klarna 987654321", -120,00 on the same day come back as `skipped: duplicate_existing`. Committing that row gives 409 `rows_changed`, so the real transaction cannot be imported through the flow. Two different in-file lines "Parkering 1234567" and "Parkering 7654321" are both flagged `possible_duplicate` and included. That one is a flag only.
   The cause is design: the commit only receives masked text (the file is not stored), so the masked comparison is forced. The false positive is the trade-off that the round 2 suggested fix creates. I should have raised it then.
   Expected, PM decision, one of:
   (a) Accept the trade-off. Write it into the ticket and `docs/design/import.md`: a duplicate is the same date, amount and masked text, so distinct references can collide. Make the skipped reason say it is a possible match. With that recorded, this finding is closed.
   (b) Exact matching. Analyse returns an opaque per-row fingerprint: an HMAC of the normalised raw description, keyed by a new server secret. The secret goes in `Settings` (SecretStr), `api/.env.example` and `render.yaml` as `sync: false`. Commit computes the same HMAC from the stored raw text. A plain hash is not enough, because short descriptions can be guessed.
   Confirm the fix with the Klarna case: the row must be in `rows[]` on analyse, and the commit must be 201.

2. **Nit (pre-existing, can be a follow-up).** `service.py:212-214` and `:307-312`, `:538-544`. The duplicate check is set-based and does not count occurrences. One stored record skips every identical bank line on that day. Reproduced: two "Espresso House" -45,00 lines on 2026-03-12 with one manual record are both skipped. Expected: one-to-one matching, so at most as many file rows are skipped as stored records with that key. The set-based check dates from round 1 (commit 261643f), so this is not a round 3 regression.

3. **Nit.** `service.py:212` (`_existing_keys`): the merchant is part of the key, as well as the description. A manual expense with description "Kaffe" and merchant "Espresso House" makes the bank line "Espresso House" -30,00 on the same day `duplicate_existing`. This matches the round 2 design, but the ticket says "same description". PM to confirm that merchant counts.

**Checks**
- Spaces: a stranger gets 404 on analyse, commit, and list expenses and income. On the keyless instance the stranger also gets 404, so membership is checked before the key. No AI call happens for a stranger.
- Consent: missing or `false` gives 422 `consent_required` with zero AI calls. Missing consent with no key gives 422, so consent is checked first.
- Missing key: 503 `ai_unavailable`, the detail names `ANTHROPIC_API_KEY` and holds no value.
- Masking before the AI call: 24 recorded requests (layout and categorise) were checked. No description, merchant or layout line contains a digit run of 6 or more, a spaced group of 9 or more digits, or an e-mail. Categorise payloads carry no amounts. The only digits left are category ids (UUIDs), which the ticket requires. `original_description` in responses is masked (for example "Swish [number] Anna").
- Idempotent commit: a replay returns 200 with the same created ids, and the counts do not change.
- Unrelated rows: not skipped. Two same-day lines with the same amount but different text are both included.
- Rate limit: five analyses return 200, the sixth returns 429 with `Retry-After: 3600`. The per-user limit also applies in another space.
- Migration 0010: `downgrade -1` (to 0009) and `upgrade head` both pass, and `current` is 0010 (head).

**Tests run** (head cf9c338, Windows, Python 3.11, uv 0.13.13, Postgres 16.4 in a scratch cluster on localhost:55433, removed afterwards)
- `uv run ruff check .` (api/): pass, "All checks passed!"
- `uv run ruff format --check .` (api/): pass, 104 files already formatted
- `uv run mypy src` (api/): pass, 74 source files
- `uv run alembic upgrade head`, then `uv run pytest` with DATABASE_URL on Postgres 16.4: 433 passed, 0 skipped (3 alembic deprecation warnings)
- `uv run alembic downgrade -1`, then `uv run alembic upgrade head`: pass
- `npm ci` (repo root), then `npm run check:api-drift`: pass, "API client is up to date."
- HTTP verification: uvicorn on 127.0.0.1, with the real `anthropic` SDK pointed at a local fake Messages endpoint through `ANTHROPIC_BASE_URL`. No real Anthropic call was made. The harness ran 50 checks. Three failed: the Klarna probe (finding 1), a wrong expected count in my script (6 is correct, 4 manual plus 2 imported), and a regex that matched UUID category ids (rerun on the text fields: 0 matches). An extra run covered findings 2 and 3.
- Web lint, build, test and Playwright: not run. No web code changed in round 3 and the ticket has no UI.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>


### 2026-12-21, Reviewer (Haiku): Round 4, PR #45 at 2b9e735 (scoped to 0882b15..2b9e735)

**CHANGES_REQUESTED.** 2 blocking, 8 nit. The exact-match rule is right: same date, same amount (Decimal, cents, same kind) and the same exact text. A different reference no longer collides, and an exact re-upload of a committed file matches. The migration, logging, error bodies and space isolation pass. The two blocking items are: (1) the fingerprint is a plain salted hash whose salt sits in the same row, so the masked digit runs can be recovered from the database, which is the trade-off round 3 rejected; (2) the commit-time duplicate check was removed with no decision recorded. This is round 4 without approval, so the PM escalates under the team process.

**Findings**

1. **Blocking. The fingerprint is brute-forceable from the database.** api/src/hemfin/modules/imports/service.py:207-212 (fingerprint), stored at :632 and :647. The hash is sha256(space_id|normalised text), and space_id is in the same row, so the salt is not secret. The stored description already shows the template with each digit run replaced by [number], so the digit run is the only unknown. A 10-digit run is 10^10 candidates, which commodity GPU hardware checks in seconds to minutes (order-of-magnitude estimate, not measured). That recovers account, card or personal numbers that the masking exists to keep out of storage. Round 3 finding 1(b) said: "A plain hash is not enough, because short descriptions can be guessed."
   Expected fix: HMAC-SHA256 keyed by a new server secret, IMPORT_FINGERPRINT_KEY as SecretStr or None in Settings, read with get_secret_value() only inside fingerprint. Add it to api/.env.example with a placeholder and to render.yaml as sync: false. When it is missing, return 503 naming the variable, as the AI key does, and never log it. No production data exists yet, so switching before the first real import avoids a migration. Add a test that the same text under a different key gives a different fingerprint.
   Also: the header of the 2026-12-21 entry says "owner decision, option A". Round 3 offered (a) accept the trade-off and (b) exact matching with an HMAC keyed by a server secret. The implementation is neither. The PM should confirm with the owner which option was chosen. If the owner accepts the plain hash, record it in the ticket and in docs/design/import.md as an accepted risk, naming the database-read threat.

2. **Blocking. The commit-time duplicate check was removed with no decision recorded.** service.py:575 (comment "No duplicate check here") and api/tests/test_import_db.py:570-586 (test_commit_does_not_recheck_duplicates, which now locks the gap in). Two analyses of the same file that are both saved (two tabs, or a re-upload before saving), or a second member importing between analyse and commit, both create every line. The 409 rows_changed was the only protection. docs/design/import.md I11 now says "saving does not check again", while the reason given in I11 is "a duplicate of an existing record would double the money". The ticket AC says commit "re-validates every row".
   Expected: either restore a commit-time check against the stored fingerprints (the same _existing_keys pool, with a 409 rows_changed or a reported skip), or the owner records in the ticket that the removal is accepted, with the double-save case named. Update the test to match the chosen behaviour.

3. **Nit.** parsing.py:269 (clean_text(raw_description, 400)). The exact text is cut at 400 characters before hashing, so two lines that differ only after character 400 match. Expected: hash the full cleaned cell, or skip the duplicate check for a row whose text was truncated. Add a test with two long lines that differ at the end.

4. **Nit.** parsing.py:165 (ParsedRow.exact_text) and service.py:191 (_Row, which holds the ParsedRow). The default dataclass repr prints exact_text, so an exception dump or debug log could leak unmasked text. Nothing logs it today (checked). Expected: field(default="", repr=False).

5. **Nit (carried from round 3 finding 2).** service.py (_existing_keys and the in-pool check) is set-based. One stored record skips every identical line on that day. Expected: count occurrences, so at most as many lines are skipped as stored records with that key.

6. **Nit.** api/src/hemfin/modules/imports/schemas.py:183 makes CommitRow.fingerprint optional. A row without it stores import_fingerprint as NULL, which later falls back to the masked text and so can never match exactly. The web always sends it. Expected: make it required (the 64-hex pattern still applies), or document the fallback.

7. **Nit.** Stale API contract and dead web branch. api/src/hemfin/modules/imports/router.py:54 still documents 409 rows_changed for commit, and the regenerated api/openapi.json carries it. web/src/lib/analysis/analysis.ts:436 and analysis.test.ts:289-298 still handle rows_changed. Expected: remove the router entry, regenerate with npm run gen:api, and remove the web branch and its test. The handoff defers this, but no-dead-code applies to this PR.

8. **Nit (test gaps).** api/tests/test_import_db.py does not cover: (a) a malformed fingerprint at commit (uppercase, 63 characters, trailing newline) returns 422; the pattern was checked directly and rejects all three; (b) an expense and an income with the same date, amount and text do not match each other (the kind pool); (c) a blank file description does not match a manual record with an empty description; (d) the stored import_fingerprint equals the analysed value, checked in the DB and not only through the re-upload result; (e) import_fingerprint is absent from every list response.

9. **Nit.** web/src/lib/analysis/analysis.ts:299 says "the description must match exactly". The rule ignores case and spacing, as docs/design/import.md says. Expected: "must match exactly, apart from case and spaces", the same wording as the doc.

10. **Nit.** The Engineer 2026-12-21 entry sits under "## Review", not "## Handoff log" (line 44). Move it.

**Checks**
- Matching rule: the file amount is quantized to cents on both sides, so 10.0 and 10.00 compare equal. The pool is chosen by kind, so the sign and kind are respected. Dates are date values with no timezone. Empty text never matches (the exact_text guard). A different reference does not match, and a re-upload of a committed file matches (test_uploading_the_same_file_twice_skips_every_row_the_second_time). Pass, subject to findings 3 and 5.
- Forged fingerprint: CommitRow.fingerprint is validated as ^[0-9a-f]{64}$. Lookups filter by space_id, and the salt includes space_id, so there is no cross-space read or write. The only residual is that a member can store a fingerprint that does not match its row, which affects only the own space of that member. No SQL is built from strings (ORM only). Pass, subject to findings 1 and 6.
- Logs and errors: logs carry counts and latency only (the analyse and commit log lines in service.py). Validation errors return loc, msg and type, never input, so a bad fingerprint is not echoed. import_fingerprint is not in ExpenseOut or the income output. Pass.
- Migration 0012: alembic heads shows one head, 0012. The chain is 0009 to 0010 to 0011 to 0012. The change is additive (nullable Text), in schema app, and the downgrade drops both columns. downgrade -1 then upgrade head passes. Pass.
- Query: two queries per analyse, one per table, filtered by space_id and the date range of the file, using the ix indexes on space_id and day from 0010. No per-row query. Manual records are hashed in Python, which is linear in the records in range and acceptable for the POC. Pass.
- Space isolation: the stranger 404 test (test_non_member_gets_404_everywhere_and_nothing_runs) and the cross-space test pass. Pass.
- Docs and client: docs/design/import.md I11 and the reason-code table are updated (see finding 2 for the I11 wording). Client regeneration: node scripts/gen-api.mjs --check passes. Copy: finding 9.
- Secrets: none added in this range. Finding 1 adds one.

**Tests run** (worktree at 2b9e735; Windows 11; uv 0.14.0; Node 24.19.0; throwaway PostgreSQL on 127.0.0.1:54329, database hemfin_rev45_pr45_review, stopped afterwards)
- uv run ruff check . (api/): pass
- uv run ruff format --check . (api/): pass
- uv run mypy src (api/): pass
- uv run alembic upgrade head: pass. alembic heads: 0012 (single head).
- uv run pytest with DATABASE_URL set: 584 passed, 3 skipped. The skips are the Windows-only guards at api/tests/test_analysis_allowed.py:363 and api/tests/test_analysis_sandbox.py:146; CI on Linux runs them.
- First pytest run before alembic upgrade head: 21 failed, all for the missing app schema. A setup error, not a code failure. Rerun after the migration, as CI does: pass.
- uv run alembic downgrade -1 then uv run alembic upgrade head: pass.
- npm ci (root), then node scripts/gen-api.mjs --check: pass, API client is up to date.
- npm run lint (web/): pass
- npm test (web/): 170 passed, 0 failed
- npm run build (web/): pass
- npx playwright test: not run. The ticket has no UI.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

### 2026-12-21, Reviewer (Haiku): Round 5, PR #45 at 84ffe58 (scoped to 2b9e735..84ffe58)

**CHANGES_REQUESTED.** 2 blocking, 2 nit. All ten Round 4 findings are fixed or handled as the owner decided.

**Blocking**

1. `.github/workflows/ci.yml:66`: the docker job's "Validate docker-compose.yml" step sets only `POSTGRES_PASSWORD`, but `docker-compose.yml:39` now requires `IMPORT_FINGERPRINT_KEY`. With the key unset, `docker compose config -q` exits 1, so PR CI would fail. Fix: also set a per-run random `IMPORT_FINGERPRINT_KEY` there.
2. `api/tests/conftest.py:12` and `api/tests/test_import_db.py:661`: CLAUDE.md rule 7 says secrets are never written in tests, not even for dev. The conftest set a fixed literal as the default key. Low risk (gitleaks does not flag it), but generate it per run with `secrets.token_hex(32)` (and `secrets.token_bytes(32)` for the wrong-key case). `docs/deploy.md:199` then becomes accurate.

**Nit**

3. `approval-panel.tsx`, `import-flow.tsx`, `analysis.ts`: the `"restart"` action and `onRestart` prop are unreachable since the `rows_changed` branch was removed. Remove them; no behaviour change.
4. The Round 4 review text was not on the PR branch (commit `edef42c`). Carry it into this section.

**Checks that passed:** HMAC properties (stable per space and text, differs by key and space, not plain SHA-256); real uvicorn startup (no key: exit 3 naming `IMPORT_FINGERPRINT_KEY`, no value; with key: ready, key not in output); no text or fingerprint in logs or error bodies; `gitleaks git` over full history exit 0; `alembic heads` is 0012 only and `alembic check` is clean; `npm run check:api-drift` clean. api ruff check, ruff format --check, mypy pass; pytest 592 passed, 3 skipped (Windows-only guards), 0 failed. Web lint pass, `npm test` 170 passed, build pass. `npx playwright test tests/analysis.spec.ts`: 186 passed, 6 skipped (the spec's own project skips), 0 failed.
