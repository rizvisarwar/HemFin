# HEM-033: API, analysis report grouped by category, XLSX support

**Phase:** 5c · **Status:** In Review · **Owner:** Engineer · **Depends on:** HEM-029 (PR #45, branch `hem-029-import-api`; stacked PR until #45 merges), HEM-032 (spec: `docs/design/minimal-ui.md` sections 11 and 16, ignoring everything about being anonymous)
**PM security review required** (file upload and AI input).

## Scope change
The owner decided the analysis is **not public**: it is gated by Google sign-in. There is no unauthenticated endpoint, no per-IP limiter, no global cap, no kill switch and no Turnstile. Everything goes through the existing authenticated, space-scoped HEM-029 routes (`require_space_member`, per-user rate limit, consent).

## Goal
`POST /api/v1/spaces/{space_id}/imports/analyze` accepts CSV and `.xlsx`, and its response also carries a report: earnings and expenses grouped by category, for the report screen.

## Acceptance criteria
- [x] **XLSX** on the existing analyse route, read with openpyxl in read-only, `data_only` mode: first visible sheet with data, no macros, no external links, no formulas evaluated. Encrypted files and `.xls` are rejected; zip bombs (real decompressed size, entry count) and huge sheets (width, scanned rows) are rejected; content is sniffed, not the extension. PDF, Word and images return 422 `unsupported_format` ("CSV and Excel files are supported for now."). 900,000-byte cap, 5,000 rows, in memory only, no content logged.
- [x] **Report** in the analyse response (`report`): `period`, `counts`, `earnings` and `expenses` each with a total (Money) and `categories[]` (`key`, `name`, `count`, `total`, `share`, `items[]` capped at 10, `items_truncated`, `more_items`), and `warnings[]` (`sheet_chosen`). After applying the layout's sign convention (HEM-029; some banks export expenses as positive), negative amounts are expenses and positive are earnings. Only rows saved by default are counted: possible transfers are left out. Categories come from the closed list in spec 11.6. Rows carry `report_category`. All existing HEM-029 fields are unchanged.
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
- A zip entry's declared size can lie, so the scan decompresses each entry in bounded chunks (cap 20 MB per entry, 30 MB total). (Round 1 claimed the per-user rate limit covered the cost of refused files; that was wrong, fixed in round 2.)
- `report` is built from rows that survived the HEM-029 duplicate-against-existing skip, so its totals match the review list.
- Possible transfers are included in the report totals, as in the HEM-029 summary (open question for the PM: exclude them from report totals?).
- Recurring proposals are unchanged (HEM-029). Error codes follow this ticket (`unsupported_format`, 422), not the spec's `not_supported_format` (415); HEM-034/030 should map the ticket's code.
- `share` is a fraction of the column total as a decimal string; the UI formats it.

### 2026-12-20, Engineer (Sonnet), round 2 (review findings)
1. Transfers in the report: fixed. The report is built only from rows without `possible_transfer` (the rows saved by default). `summary` is the unchanged HEM-029 whole-file summary and still includes them; `report` is the default-saved view. Tests with a transfer row for CSV and xlsx (100.00 and 1 transaction).
2. Workbook cost: fixed in `xlsx.py`. Cells are cut to the cell limit before any normalising; one `_Budget` covers the whole workbook (rows 25,000, cells 250,000, characters 6,000,000, 5 s wall clock, `422 too_complex`); at most 5 sheets are probed and reading stops at the first sheet with data; `xl/sharedStrings.xml` is capped at 8 MB; `iter_rows` no longer pads to 64 columns. Tests (`test_analysis_hostile.py`): huge shared string (time and `tracemalloc` peak bound), large numeric sheet, many empty sheets, probe cap, cut-before-normalise, shared-strings cap, each asserting a 422 within 15 s.
3. Rate limit: moved. In `imports/router.py` the per-user limit now runs right after consent and the AI-configured check, before the file is read, sniffed or parsed, and records every request that gets that far. Test: three hostile uploads, then the fourth gets 429 and neither `sniff` nor the reader is called. The HEM-029 rate-limit test and `test_hostile_files` were adjusted (a refused file now uses one of the allowed analyses; the hostile test raises the limit). The earlier claim that refused files were covered by the limit was wrong and is corrected above.
6. Renamed `PublicCategory` to `ReportCategoryDef` and `PUBLIC_CATEGORIES` to `REPORT_CATEGORIES`; docstrings now say "signed-in user".
7. Zip files with duplicate entry names are refused (`unreadable_excel`).
9. One parametrised HTTP test covers zip bomb (total and single entry), external link, xlsm with `vbaProject.bin`, encrypted, `.xls`, dimension lie, sparse row, billion laughs, path traversal, truncated and duplicate entry names, each a fast 4xx problem+json that never reaches the AI.
4. Sign convention: kept (layout's `sign_convention`, as HEM-029); the ticket wording is updated.
5. Share rounding: left as is (4 dp; a column's shares can sum to 0.9999).
8. Follow-up: formula text is passed through as text. Any future export of descriptions to CSV or XLSX must neutralise a leading `=`, `+`, `-` or `@`.
10. `unsupported_format` (422) stands per this ticket. Spec 16.1 says `not_supported_format` (415); HEM-034 maps the ticket's codes.
11 and 12: left as decided (typing; stacked-base diff until #45 merges). Note: I did type the worksheet parameter with openpyxl's `ReadOnlyWorksheet` while rewriting the reader.

## Review

### 2026-12-20, Round 1 (Reviewer, Haiku 5.5): CHANGES_REQUESTED

Three blocking findings. The privacy, authorisation, sign-in gating and save-naming checks pass.

**Tests run** (api/, Postgres 16 with `alembic upgrade head`, as CI does):
- `uv lock --check`: pass.
- `ruff check .`: pass. `ruff format --check .`: pass (110 files). `mypy src`: pass (78 files).
- `pytest`: 477 passed, which confirms the ticket claim. Without the migration step, 13 db tests fail with `relation "app.users" does not exist`. That is an environment issue, not a code issue.
- `npm run check:api-drift`: pass.
- Web lint and build not run: the HEM-033 commits (21f5280, 4869209) touch no web file. Playwright not run: no UI in this ticket.
- Hostile-file harness over HTTP and direct reader timing: see below.

**Blocking**

1. `api/src/hemfin/modules/imports/service.py:384-396`: the report is built from every row in `work`, including rows the response marks `included_by_default: false` (possible transfers). Reproduced: a CSV with "Transfer to own account" at -5000,00 and "ICA MARKET" at -100,00 gives `expenses.total` 5100.00 and `counts.transactions` 2. Expected 100.00 and 1. Fix: build the report only from rows with `RowFlag.possible_transfer not in w.flags`, the same rule as `included_by_default`. Add a test with a transfer row that asserts totals, counts, period and categories exclude it. The existing report tests have no transfer row, which is why this passed.

2. `api/src/hemfin/modules/analysis_report/xlsx.py:129` (`_text`) and `:160-186` (`_sheet_csv`): the cost of parsing a workbook is unbounded. Measured with the reader in a fresh process:
   - A 75 KB .xlsx whose sheet references a 1,000,000-character shared string from 22,000 rows of 36 cells: 338 s CPU and 175 MB peak Python memory, then 422 `too_many_rows`. Cause: each cell is normalised in full (`split` and `join`) before the `[:MAX_CELL_CHARS]` truncation.
   - A 67 KB sheet of 27,000 rows of 32 numeric cells: 28 s.
   - Ten sheets of 15,000 blank rows in a 5 KB file: 12.7 s. The 25,000-row budget is applied per sheet, so it multiplies with the sheet count.
   Fix: truncate before normalising, for example `str(value)[:MAX_CELL_CHARS * 4]` before `split`. Add one budget for the whole workbook (total cells and total characters), not per sheet, and a cap on total scanned rows across all sheets. Add a test that a shared-string bomb returns 422 quickly.

3. `api/src/hemfin/modules/imports/service.py:268` runs `xlsx.xlsx_to_csv` before `_detect_and_parse` (line 277). The rate-limit `gate()` runs only at line 110, after parsing, so a refused file never reaches it. In the HTTP harness, 30 repeated uploads of a sparse-row file all returned 422 and none returned 429. The handoff says this cost is "covered by the per-user rate limit", which is not true. Fix: check and record the rate limit before the workbook read, or count failed reads as well. Add a test that repeated hostile uploads reach 429.

**Non-blocking**

4. Sign convention. The `report.py` docstring and the ticket say "positive amounts are earnings, negative are expenses". The code uses the detected layout's `sign_convention` (`parsing.py` `_amounts`). That matches HEM-029, but it differs for banks that export expenses as positive. The PM should confirm: keep the layout rule and update the wording, or follow the literal wording.

5. `report.py:83`: shares are rounded to 4 dp, so a column's shares may not sum to exactly 1 (three equal categories give 0.9999). The ticket says "summing exactly". Totals do sum exactly. Document the rounding, or allocate the remainder so the shares sum to 1.0000. The test uses `approx`.

6. Stale "public" wording after the scope change: `analysis_report/categories.py:12,21` (`PublicCategory`, `PUBLIC_CATEGORIES`), `xlsx.py:1-3` ("public analysis", "anonymous visitor"), and the test name at `test_analysis_xlsx.py:231`. Rename, for example to `REPORT_CATEGORIES`. Avoid `ReportCategory`, which is already a schema class.

7. Duplicate zip entry names are not refused. Sample: two `xl/worksheets/sheet1.xml` entries. The scan checks both, but openpyxl reads the last one, so the scanned bytes and the parsed bytes can differ. Fix: refuse `len(set(names)) != len(names)` with `unreadable_excel`.
8. Formula text is passed through as text. A cached value that starts with an equals sign reaches the CSV text and then the description. Nothing exports today, so this is not exploitable now. If descriptions are ever exported to CSV or XLSX it becomes formula injection. Either neutralise a leading equals, plus, minus or at sign on export, or record it as a known follow-up.

9. Test gaps. No test has a possible-transfer row in the report (finding 1). Only some hostile cases reach the HTTP route. Add the dimension lie, duplicate entries, entity expansion, the shared-string cap and the rate-limit case over HTTP. `test_formulas_are_never_evaluated` (`test_analysis_xlsx.py:140-151`) asserts almost nothing.

10. Spec deviation for PM sign-off, not a code defect: spec 16.1 says `not_supported_format` with 415, and the ticket and code use 422 `unsupported_format`. The ticket records the change. Confirm it, and update the spec or the HEM-034 mapping.

11. Typing, `xlsx.py:160,168`: `ws: object` with a `type: ignore` comment. Use the openpyxl read-only worksheet type instead.

12. Process: the PR diff against the stacked base is inflated. `hem-029-import-api` is PR #45, open at `a177af6` ("review round 3, changes requested"). This branch does not contain `main` commits #55 or #56, so `gh pr diff 57` includes about 70 auth and web files that are not HEM-033. Before merge: get #45 approved and merge `origin/main` into this branch. Do not force-push.

**Checked and OK**
- No unauthenticated route: no `/public` path in `openapi.json`, and no public router in `main.py` or the routers. Analyse and commit depend on `require_space_member()`. A stranger gets 404 for a valid workbook and for a PDF, over HTTP. Missing consent gives 422 `consent_required`.
- XLSX over HTTP, all 4xx problem+json, no 500 and no hang:
  - 32 MB total decompressed (zip bomb): 422 `unreadable_excel`.
  - 21 MB single entry: 422 `unreadable_excel`.
  - External link part, xlsm with `vbaProject.bin` and macro content type, encrypted OLE, traversal names (both slash forms), 520 entries, truncated file: 422 `unreadable_excel`.
  - Legacy `.xls` and a plain zip: 422 `unsupported_format`. A PDF or PNG with an `.xlsx` name: 422 `unsupported_format`.
  - Dimension `A1:XFD1048576` with two cells: 422 `unreadable_excel`. Sparse row 1048576: 422 `too_many_rows`. 30,000 empty rows: 422 `too_many_rows`.
  - Billion-laughs sheet: 422 `unreadable_excel`. openpyxl uses defusedxml when it is installed, and that is pinned.
  - A 1 MB single cell is truncated to 1,000 characters. A 16,384-cell row with no dimension gives `no_rows`.
- Formulas (DDE and HYPERLINK) produce text only (see finding 8).
- Report grouping: sign by kind, Decimal totals, categories from the closed list (`report.py` uses `BY_KEY`), items capped at 10 with `items_truncated` and `more_items` (test present). Totals exclude nothing yet (finding 1).
- Save naming: `name_unmatched_categories` accepts only closed-list keys, only when there is no seeded match, and only when the kind matches (`report.py:128-131`). The space comes from the route, and targets are this space's categories. Idempotent retries are tested (`test_analysis_report_db.py:313-334`).
- Masking and logging: no content in logs in the new code. The analyser logs step, latency and token counts only. AI verdicts are validated: `report_category` against the closed list, `category_id` against the space's ids, flags against the allowed set.
- HEM-029 duplicate detection (`_is_existing`, `_existing_keys`, `_dup_key`, `rules.py`) is untouched. The service diff only adds report and category lines.
- Dependencies: `openpyxl==3.1.5` and `defusedxml==0.7.1` are pinned in `pyproject.toml` and `uv.lock`. `types-openpyxl` is a dev dependency. No new env vars, no secrets, `.env.example` unchanged, and no model change, so no migration is needed.
- Client regenerated: `check:api-drift` passes.
