# HEM-033: API, analysis report grouped by category, XLSX support

**Phase:** 5c · **Status:** In Review · **Owner:** Engineer · **Depends on:** HEM-029 (PR #45, branch `hem-029-import-api`; stacked PR until #45 merges), HEM-032 (spec: `docs/design/minimal-ui.md` sections 11 and 16, ignoring everything about being anonymous)
**PM security review required** (file upload and AI input).

## Scope change
The owner decided the analysis is **not public**: it is gated by Google sign-in. There is no unauthenticated endpoint, no per-IP limiter, no global cap, no kill switch and no Turnstile. Everything goes through the existing authenticated, space-scoped HEM-029 routes (`require_space_member`, per-user rate limit, consent).

## Goal
`POST /api/v1/spaces/{space_id}/imports/analyze` accepts CSV and `.xlsx`, and its response also carries a report: earnings and expenses grouped by category, for the report screen.

## Acceptance criteria
- [x] **XLSX** on the existing analyse route, read with openpyxl in read-only, `data_only` mode: first visible sheet with data, no macros, no external links, no formulas evaluated. Encrypted files and `.xls` are rejected; zip bombs (real decompressed size, entry count) and huge sheets (width, scanned rows) are rejected; content is sniffed, not the extension. PDF, Word and images return 422 `unsupported_format` ("CSV and Excel files are supported for now."). 900,000-byte cap, 5,000 rows, in memory only, no content logged.
- [x] **Report** in the analyse response (`report`): `period`, `counts`, `earnings` and `expenses` each with a total (Money) and `categories[]` (`key`, `name`, `count`, `total`, `share`, `items[]` capped at 10, `items_truncated`, `more_items`), and `warnings[]` (`sheet_chosen`). Positive amounts are earnings, negative are expenses. Categories come from the closed list in spec 11.6. Rows carry `report_category`. All existing HEM-029 fields are unchanged.
- [x] **Save:** the commit contract is unchanged. A row may carry an optional `report_category`; when it has no close seeded category (shopping, leisure, benefits, refunds) and the row sits in "Other" without a user override, the record gets a category of that name in the space.
- [x] **Prompts** frame the model as a personal-finance expert; every output (including `report_category`) is validated against allowed values.
- [x] **Tests** (Anthropic mocked, synthetic data): CSV and xlsx happy paths, sign convention, grouping and shares, items cap, fallbacks, unsupported formats, hostile xlsx, oversized file, consent, stranger 404, no content in logs, category naming and idempotency, and that no unauthenticated or public route exists. Client regenerated, `check:api-drift` passes.

## Handoff log

### 2026-12-20, Engineer (Sonnet)
**What:** Scope changed mid-ticket to "not public"; everything public was discarded before any commit. Built on `hem-029-import-api` (merged with `origin/main`).
- `api/src/hemfin/modules/analysis_report/`: `xlsx.py` (sniffing and the hardened reader), `categories.py` (closed list, seeded-category relation, deterministic fallback), `report.py` (grouping, shares, save-time naming).
- `imports/service.py`, `router.py`, `schemas.py`, `analyzer.py`: sniff then CSV or xlsx; `report` and `report_category` added; the categorise tool also returns an optional `report_category` (enum of the closed list) in the same AI call. HEM-029 duplicate-detection logic untouched.
- The sheet is turned into CSV text in memory (blank rows kept so line numbers equal sheet rows) and then goes through the unchanged HEM-029 pipeline.
- `openpyxl==3.1.5` and `defusedxml==0.7.1` added and pinned with uv (`types-openpyxl` as a dev dependency for mypy).
- Existing tests updated: the analyzer payload now includes `report_categories`; a PDF upload is now `unsupported_format` instead of `not_csv`.

**New env vars:** none. No new secrets.

**PR:** https://github.com/rizvisarwar/HemFin/pull/57 (base `hem-029-import-api`)

**How to verify:** in `api/`: `uv run ruff check . && uv run ruff format --check . && uv run mypy src && uv run pytest` (needs a Postgres 16 and `DATABASE_URL` for the db tests; run locally against `postgres:16`: 477 passed). At the repo root: `npm run check:api-drift`. By hand: upload an `.xlsx` to the analyse route and read `report`.

**Limitations and follow-ups:**
- A zip entry's declared size can lie, so the scan decompresses each entry in bounded chunks (cap 20 MB per entry, 30 MB total); a hostile file can still cost up to that much CPU before it is refused. Covered by the per-user rate limit.
- `report` is built from rows that survived the HEM-029 duplicate-against-existing skip, so its totals match the review list.
- Possible transfers are included in the report totals, as in the HEM-029 summary (open question for the PM: exclude them from report totals?).
- Recurring proposals are unchanged (HEM-029). Error codes follow this ticket (`unsupported_format`, 422), not the spec's `not_supported_format` (415); HEM-034/030 should map the ticket's code.
- `share` is a fraction of the column total as a decimal string; the UI formats it.

## Review
