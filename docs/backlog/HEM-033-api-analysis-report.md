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

### 2026-12-20, Engineer (Sonnet), round 3 (review round 2)
1. Single-row cell bomb: fixed by bounding the work before openpyxl builds anything. `_scan_zip` now streams every XML part of the zip through `_SheetScan`, which counts `<row>` and `<c>` start tags and refuses (422 `too_complex`) as soon as one row has more than 256 cells, a cell sits beyond column 256 (for example `r="XFD1"`), or the workbook passes 250,000 cells or 25,000 rows. Details: tags match with any namespace prefix; quoted attribute values may hold `>`; a start tag split across 64 KB chunks is carried over (and refused over 4 KB); parts that are UTF-16 or declare a non-UTF-8 encoding are refused so the count cannot be dodged by encoding; every `.xml` part (not only `xl/worksheets/`, because the workbook rels can point a sheet at any name) is scanned and capped at 8 MB, other parts keep the 20 MB cap. `iter_rows` still gets `max_col` (at most 64) and the declared width is checked, so rows are never padded beyond it.
2. `MAX_CHARS` lowered to 900,000.
7. `test_large_numeric_sheet_hits_the_budget` lowers the cell budget with `monkeypatch` and builds a 400-row file (0.3 s instead of 16.8 s).
9. The parametrised HTTP hostile test now also has: one row of 3,000,000 and of 1,000,000 empty cells, a cell at XFD1, 200 rows of 300 empty cells, namespace-prefixed tags, `>` inside an attribute value, a UTF-16 sheet and a declared non-UTF-8 sheet, all 422 (`too_complex`, or `unreadable_excel` for the encodings). Unit tests: time under 3 s and `tracemalloc` peak under 150 MB for both single-row bombs, chunk-boundary independence, and the oversized-tag refusal. Two older tests now expect `too_complex` for a cell far to the right (it is caught by the scan).
Measured here (reader called directly, under `tracemalloc`, so times include its overhead):
- 1 row, 3,000,000 empty cells (15 KB file): 422 `too_complex`, 0.02 s wall, peak 0.2 MB (was 14.8 s and 530 MB).
- 1 row, 1,000,000 empty cells (8 KB file): 422 `too_complex`, under 0.01 s, peak 0.2 MB (was 6.3 s and 461 MB).
- 1 row, 1,000,000 cells with `r`/`s` attributes (44 KB): 422, 0.02 s, 0.3 MB. Cell at XFD1: 422, instantly.
- 5,000 rows x 1,000-character text (109 KB): 422 `too_complex` after about 900 rows, 2.2 s CPU, 1.4 MB peak.
- All 20 hostile files over HTTP in the one parametrised test: 1.8 s in total.
Accepted as is: 3, 5, 4. Item 6: a flaky test unrelated to this ticket was seen by the reviewer; all 493 tests passed in my runs (Postgres 16, `alembic upgrade head` first).

### 2026-12-20, Engineer (Sonnet), round 4 (review round 3): design change
Patching regex shapes did not converge, so the reader was redesigned in three layers (all in `api/src/hemfin/modules/analysis_report/`):
- **A. Same tokenizer as the consumer** (`xlsx_reader.py`, class `Guard`): every XML part is streamed through `xml.parsers.expat` in 64 KB chunks before openpyxl sees it. DTDs, entity declarations and external entities are refused; a part that does not parse is refused. The `StartElementHandler` counts ALL element start tags (budget 300,000 for the workbook), plus rows (25,000), cells (250,000), cells per row (256), the column index from `r` (max 256), nesting depth (32), attributes per element (64) and attribute value length (4,096). Comments, CDATA, namespace prefixes (including non-ASCII ones) and encodings are handled by the parser, so they cannot hide anything. The old regex counter is gone, and so is the "4 KB tag" claim (non-blocking finding 5).
- **B. Structure from the zip's contents** (`_scan_package`): an explicit allow-list of parts (`[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`, `xl/sharedStrings.xml`, `xl/styles.xml`, `xl/calcChain.xml`, `xl/theme/themeN.xml`, `xl/worksheets/<name>.xml` and its `_rels`, `xl/printerSettings/<name>.bin`, `docProps/core|app|custom.xml`); anything else is refused, referenced or not. `[Content_Types].xml` and every `.rels` are parsed with the guard: external targets, relationship types we do not read, a worksheet relationship that is not exactly `xl/worksheets/<name>.xml` (and present), macro content types, and a `.bin` part declared as XML all refuse the workbook. Every XML part, whatever it is named, is scanned and capped at 8 MB. `printerSettings/*.bin` are the only non-XML parts allowed; openpyxl's read-only reader only follows workbook relationships (sheets, styles, shared strings, theme) so it never opens them, and they are still size-capped.
- **C. Sandboxed child process** (`sandbox.py`, `xlsx.py`): the whole read runs in `python -I -B -m hemfin.modules.analysis_report.sandbox`, started per request through `subprocess.run` (in `asyncio.to_thread`, so the event loop stays free) with an EMPTY environment (no secrets; only `SYSTEMROOT` on Windows), the workbook on stdin, a 6 s wall-clock timeout (then the child is killed) and a size-capped JSON reply. A crash, timeout, memory error or odd reply is 422 `too_complex`. The child imports only the standard library, pydantic's layout constants and openpyxl (a test asserts that fastapi, starlette, sqlalchemy, anthropic and `hemfin.core.config` are never loaded). On POSIX it sets RLIMIT_AS 400 MB, RLIMIT_CPU 8 s, RLIMIT_FSIZE 0 (cannot write files), RLIMIT_NOFILE 64 and RLIMIT_CORE 0. **On Windows there is no `resource` module, so only the timeout and kill apply there** (production is Linux on Render). I used `subprocess` instead of `multiprocessing` spawn because it gives full control of the environment.
- Tests: `test_analysis_shapes.py` has one case per shape (comment and CDATA undercount in 64 KB-aligned blocks, non-ASCII prefix, worksheet at `xl/data/s1.bin` and at an extension-less name, 310,000 `mergeCell` elements, depth 1000, 10,000-character attribute, parse error, DTD, external relationship, worksheet relationship to an unusual part and to a missing part, unreferenced part, `.bin` declared as XML), each run in process (422, under 4 s, under 150 MB by `tracemalloc`) and over HTTP through the sandbox; sandbox tests (sleeper killed in 1 s, crash and odd replies, empty environment with `DATABASE_URL` and `ANTHROPIC_API_KEY` set in the parent, no web stack loaded, memory allocation refused where `resource` exists); the realistic control (3,000 rows with header styling, number formats, banding, a merged footer, freeze panes, auto filter; 300 transfers and 300 salary rows) over HTTP with exact `Decimal` totals per category; the earlier cases, the transfer exclusion and the rate-limit-before-parsing test are kept. The allocation test is skipped on Windows (no `resource`); I ran it, and the CPU-loop, write-attempt and good-workbook cases, in a `python:3.11-slim` container with the app installed: good workbook read fine under the limits, memory bomb, CPU loop and file write each 422 `too_complex`.
- Reviewer's four reproductions, rebuilt from the ticket's description, run here (Windows for in-process, `tracemalloc` for memory; the same files in the Linux container for the sandbox, which reports the child's peak RSS):

| Shape | File | Result | In-process time | Peak (traced) | Sandbox wall | Child peak RSS (Linux) |
|---|---|---|---|---|---|---|
| comment hides 1M cells (finding 1) | 9.6 KB | 422 `too_complex` | 0.00 s | 0.4 MB | 0.52 s (Linux 0.16 s) | 49 MB |
| CDATA hides cells (finding 1) | 10.2 KB | 422 `too_complex` | 0.02 s | 0.4 MB | 0.48 s | 48 MB |
| non-ASCII prefix, 1M cells (finding 2) | 14.5 KB | 422 `too_complex` | 0.00 s | 0.3 MB | 0.58 s | 49 MB |
| sheet at `xl/data/s1.bin` (finding 3) | 8.3 KB | 422 `unreadable_excel` | 0.00 s | 0.0 MB | 0.55 s | 49 MB |
| sheet at `xl/worksheets/sheet1` (finding 3) | 8.3 KB | 422 `unreadable_excel` | 0.00 s | 0.0 MB | 0.53 s | 49 MB |
| 310,000 `mergeCell` (finding 4) | 22.2 KB | 422 `too_complex` | 2.6 s (Linux 4.8 s under tracing) | 0.4 MB | 0.92 s (Linux 1.17 s) | 49 MB |
(Before: 6.7 to 11 s CPU and 353 to 526 MB. The merge-cell case still has to tokenise 7.4 MB of XML up to the 300,000-element budget; the time is expat's, the memory is flat.)
Known limits: the allow-list refuses real workbooks that carry tables, drawings, comments, hyperlinks, custom XML or thumbnails (bank exports rarely do; the user gets `unreadable_excel`, "not supported"); each xlsx upload costs one child start (about 0.4 s); the per-user rate limit still applies before any of this.
Checks: `ruff check`, `ruff format --check`, `mypy src`, `pytest` (519 passed, 1 skipped) with Postgres 16 after `alembic upgrade head`, and `npm run check:api-drift` all pass.

### 2026-12-20, Engineer (Sonnet), round 5 (review round 4)
1. **Blocking, capped read of the child's output** (`xlsx.py`, `run_sandboxed`): `subprocess.run(capture_output=True)` is gone. The child is started with `Popen`; stdout is drained by a reader thread in 64 KB chunks into a buffer that is never allowed past `MAX_REPLY_BYTES` (7 MiB: 900,000 characters at up to 6 escaped bytes each, plus the envelope). The moment the cap is passed the whole process tree is killed and the call is 422 `too_complex`. stderr goes to `DEVNULL`, so it can neither grow nor block the child. stdin is written by its own thread (a child that never reads cannot block us). The wait is `proc.wait(timeout)`, never `communicate()`. Measured (300 MB of output): stdout flood returns 422 in 0.03 s on Linux (0.34 s Windows) with a traced parent peak of 8.0 MB and Linux max RSS 143 to 152 MB (the idle interpreter was 143 MB); stderr flood followed by a valid reply returns the reply in 0.03 s (0.23 s Windows) with a 0.1 MB peak. Before: 47 to 649 MB on Linux.
2. **Process tree**: on POSIX the child starts in its own session (`start_new_session=True`) and `os.killpg` kills the group on timeout, flood, and also after a normal exit (an orphaned grandchild dies with it); on Windows it starts with `CREATE_NEW_PROCESS_GROUP` and `taskkill /T /F` ends the tree. The reader threads are daemons and are joined with short timeouts, so a pipe held by a grandchild cannot hold the call. Measured: child plus grandchild sleeping, timeout 3.0: returns 422 after 3.01 s (Linux) and 3.17 s (Windows, was 45.6 s), and the grandchild is gone in both. A tiny PID-reuse window exists on POSIX between reaping the child and `killpg`; it needs a PID wrap in microseconds and is accepted.
4. **Timeout**: wall timeout is now 10 s. Relation of the limits: the reader's own wall guard is 5 s; on POSIX `RLIMIT_CPU` ends a spinning child after 8 s of CPU time. CPU time cannot exceed wall time, so the CPU limit only matters for a child that spins, and the 10 s wall timeout (which includes about 0.5 s of start-up) is the hard bound for everything else, including a loaded host. The load-sensitive test no longer depends on wall time being tight.
5. **Actionable messages and wider allow-list.** Refusals now read "This Excel file contains <comments | charts | pivot tables | custom data | links to other files | macros | embedded objects | a preview image | content> that we cannot read. Remove them, or export the transactions as CSV and upload that." (codes unchanged). Decision on allowing: **allowed** `xl/tables/*.xml`, `xl/drawings/*.xml` with `xl/drawings/_rels/*.rels` (image relationships to `xl/media/*.png|jpg|jpeg|gif` only), the images themselves, and external hyperlink relationships on a worksheet (type `hyperlink` only). Justification, each shown by a test (`test_analysis_allowed.py`): a spy on `ZipFile.open/read` proves openpyxl read-only never opens `xl/media`, `xl/drawings` or `xl/tables` (it only reads sheet XML, styles, shared strings, theme and the sheet's own rels); tables and drawings are XML that go through the same expat guard as a sheet; images are never parsed (a 4 MB XML-looking `.png` costs nothing) and are capped at 5 MB each and 30 MB in total; an external hyperlink is a string in a relationship that nothing follows or stores. Hostile test per newly allowed type: image over its cap, image declared as XML, wrong extension; drawing with 400,000 elements, nested too deep, relationships to external images, to a non-media part, to a missing part, of an unknown type; table with 400,000 elements, a table that does not parse, a table relationship to a non-table; a 5,000-character hyperlink target, external `oleObject`/`externalLink`/`image` relationships, an internal hyperlink relationship, an external hyperlink in the workbook rels. Still refused (with the specific message): comments, charts, pivot tables, custom XML, external links, macros, embedded objects, thumbnails, anything else not on the allow-list.
6. **Concurrency cap**: at most 2 children at a time (`threading.BoundedSemaphore`, so it works from the worker threads and across event loops); an extra request waits up to 3 s and then gets 503 `service_busy` with `Retry-After: 5`. Tests: in process (the slot is released after success, timeout and a failed start) and over HTTP (503 with the header, the analyser never called, then 200 once the slot is free).
7. Notes: there is **no memory limit on Windows** (no `resource` module; only the timeout, the kill and the guard apply; production is Linux). **lxml must stay out of the child**: openpyxl switches to lxml when it is installed, which changes the parser the guard is matched to; it is not a dependency and a test of the guard against the expat tokenizer would need to be redone if it ever were. The raw-backslash zip entry name case is in the Linux-only tests (`zipfile` rewrites backslashes on Windows) and passes in `python:3.11-slim`. Read confinement (item 3) is skipped: the child can read any file its user can read, so production must run the API as a non-root user. `api/Dockerfile` already does (`useradd --system --uid 10001 hemfin`, `USER hemfin`, `/app` chowned), so no Dockerfile change was needed. What I verified: the Dockerfile; that the settings read `/etc/secrets` as that same user already (the HEM-001 design, unchanged here). What I could not verify: the file mode Render gives Secret Files; if they are root-only the existing secret-file feature would already fail for any user, so check this at the first deploy.
Checks: `ruff check`, `ruff format --check`, `mypy src`, `pytest` with Postgres 16 after `alembic upgrade head` (558 passed, 3 skipped), `npm run check:api-drift`, and all non-DB analysis tests in a `python:3.11-slim` container with the app installed (106 passed, 7 skipped for DATABASE_URL), including the Linux-only memory limit, orphan grandchild and backslash cases. Tests that changed: the empty-environment test allows `LC_CTYPE` (Python sets it itself on Linux).

### 2026-12-21, Engineer (Sonnet), round 6 (approval follow-ups and integration)
1. **Reviewer finding 1** (`xlsx_reader.py`, `_check_content_types`): openpyxl finds the workbook, shared strings, styles and theme by the `[Content_Types].xml` Override, not by the relationship the guard checks. Now an Override whose content type is the workbook (also the template type), worksheet, shared-strings, styles or theme type must name exactly that part (`xl/workbook.xml`, `xl/worksheets/<name>.xml`, `xl/sharedStrings.xml`, `xl/styles.xml`, `xl/theme/themeN.xml`); a `Default` carrying one of those types is refused; anything else is 422 `unreadable_excel`. Tests in `test_analysis_allowed.py`: the reviewer's A12c (shared-strings Override naming `xl/tables/table1.xml`) plus workbook, worksheet, styles and theme types on a table or drawing, an allowed part under the wrong type, a Default, and the template type; the canonical Overrides still pass. The spy-test claim is now qualified in the test docstring: openpyxl never opens media, drawings or tables **for consistent packages; inconsistent ones are refused**.
2. **Reviewer finding 2** (`ratelimit.py`, `router.py`): a 503 `service_busy` (no sandbox slot) refunds the analysis it counted (`record()` returns its timestamp, `refund()` removes exactly that one). Files that were actually parsed and refused (hostile or unreadable), and 413 and sniff refusals, keep counting. Test: with a limit of 2 and the slot held, four 503s, then two 200s and a 429; and two parsed refusals then a 429.
3. **Integration with `main`** (HEM-035 and HEM-036 are in). (a) On `hem-029-import-api`, in a separate short-path worktree (`C:\t\h29`): merged `origin/main`; conflict only in `docs/backlog/board.md` (took main's); `api/openapi.json` and the generated client regenerated with `npm run gen:api`. HEM-036's migration keeps revision `0010` (`source` on `expenses` and `income_entries` plus the Transactions indexes); HEM-029's migration is renamed `20261221_0011_bank_import.py`, `revision = "0011"`, `down_revision = "0010"`, additive: `source` (same type, default `manual`, NOT NULL, `ck_<table>_source` CHECK) only on `contracts` and `income_sources`, plus `import_batches`. `alembic/env.py` now imports `hemfin.modules.imports.models` (without it `alembic check` listed `import_batches` as removed). HEM-029 behaviour and its duplicate detection are untouched. Pushed as a normal push (`a177af6..a4413a9`), with a note in HEM-029's handoff log. (b) Merged `origin/hem-029-import-api` into this branch (no rebase, no force); conflicts only in `api/openapi.json`, the generated client (both regenerated) and this ticket file (kept this branch's).
   **Final Alembic chain: `0006 -> 0008 -> 0009 -> 0010 (HEM-036, transactions source and indexes) -> 0011 (HEM-029, bank import)`; exactly one head (`0011`).** HEM-033 adds no migration.
   Verified on Postgres 16, on both branches: `alembic heads` (one), `upgrade head`, `downgrade -1`, `upgrade head`, a full `downgrade 0009` then `upgrade head`, and `alembic check` ("No new upgrade operations detected.").
4. Tests on the final merged branch: `ruff check`, `ruff format --check`, `mypy src` pass; API suite 582 passed, 3 skipped (Postgres 16 after `alembic upgrade head`; HEM-029 branch alone: 449 passed); `npm run check:api-drift` up to date; web `npm run lint` clean, `npm test` 143 passed, `npm run build` ok; Playwright `transactions.spec.ts` and `smoke.spec.ts` on phone, tablet and desktop: 213 passed, 3 skipped, 0 failed.
PR #45 is still CHANGES_REQUESTED for the dedup logic (not touched); PR #57 stays stacked on `hem-029-import-api`.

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

### 2026-12-20, Round 2 (Reviewer, Haiku 5.5): CHANGES_REQUESTED

One blocking finding: a worksheet row with millions of empty cells still bypasses the cost bound. Round 1 items 1 (transfers) and 3 (limit before parsing) are fixed and verified. Item 2 is fixed for the shared-string and numeric cases, but not for this case.

**Measured over HTTP** (real app under uvicorn, test JWKS, fake analyzer; hostile files built from raw OOXML parts by the reviewer; each server in a Job Object with a 512 MB process memory limit; CPU and peak working set measured on the server process only; a fresh server per case). Idle server working set is about 128 MB.

| Case (file size) | HTTP result | Server CPU | Peak working set |
|---|---|---|---|
| 01 shared string 1,000,000 chars, 22,000x36 cells (62 KB) | 422 too_complex, 5.3 s | 5.5 s | 162 MB |
| 02 numeric 27,000x32 (185 KB) | 422 too_many_rows, 5.2 s | 5.1 s | 156 MB |
| 03 ten sheets of 15,000 blank rows (6 KB) | 422 too_many_rows, 1.1 s | 1.1 s | 161 MB |
| 04 zip bomb, 120 MB padding part (125 KB) | 422 unreadable_excel, 0.3 s | 0.3 s | 153 MB |
| 05 shared string referenced by 50,000x12 cells (61 KB) | 422 too_complex, 4.0 s | 4.0 s | 165 MB |
| 06 CSV with one 850,000-char cell (850 KB) | 422 field_too_long, 0.3 s | 0.2 s | 159 MB |
| 07 sparse row 1,048,576 (2 KB) | 422 too_many_rows, 0.4 s | 0.4 s | 153 MB |
| 08 25,000 rows, empty cell at XFD (120 KB) | 422 no_rows, 0.9 s | 0.9 s | 158 MB |
| 11 25,000 rows, value plus empty XFD cell (275 KB) | 422 too_many_rows, 0.8 s | 0.7 s | 157 MB |
| 12 5,000 rows of 1,000-char descriptions (33 KB) | 200 (passes budget), 5.6 s | 5.4 s | 190 MB |
| **13 one row of 3,000,000 empty cells (14 KB), 512 MB cap** | 422 unreadable_excel, 14.8 s | **14.8 s** | **530 MB (cap reached)** |
| 13 same file, 4 GB cap | 422 too_complex, 17.9 s | 17.7 s | **1,075 MB** |
| **14 one row of 1,000,000 empty cells (6 KB), 512 MB cap** | 422 no_rows, 6.4 s | **6.3 s** | **461 MB** |
| 30 uploads of 01, same user and space | 5 x 422 (4.7 to 5.0 s each), then 25 x 429 rate_limited (0.19 s each, Retry-After 3572 to 3576) | 23.9 s total | 164 MB |

Sub-100 KB files 13 and 14 exceed the owner's thresholds (about 10 s CPU or 200 MB) by 1.5x to 5x. Case 13 hit the 512 MB cap, so the parser raised a MemoryError that the generic `except Exception` turned into a 422 `unreadable_excel`. On a real 512 MB instance the outcome could be an out-of-memory kill rather than a 422. The reason is in the next finding. (The MemoryError explanation is inferred from the 422 code and the cap; the peaks are measured.)

**Blocking**

1. `api/src/hemfin/modules/analysis_report/xlsx.py` `_sheet_csv` (the `ws.iter_rows` loop, about line 203) and `_Budget.row` (about line 157). The budget is checked only after openpyxl has built a whole row. A row with 1,000,000 empty cells is built before the first `yield`: traced in-process (tracemalloc slows the run), the first row arrives after about 20 s of CPU and 305 MB of traced allocations; the untraced server run of the whole file took 6.3 s (case 14). The 5 s guard, the cell budget and the row budget therefore never run before the cost is paid. Expected fix: bound the cell count before openpyxl materialises a row. For example, in `_scan_zip` (or a bounded streaming pre-pass over each `xl/worksheets/*.xml` entry) count cell start tags, and refuse with `too_complex` when a row has more than `MAX_COLUMNS` cells or the workbook has more than `MAX_CELLS`. Add a test with a one-row sheet of 1,000,000 empty cells. It should assert a fast 422 and a `tracemalloc` peak bound, as the existing shared-string test does. The round 2 tests do not cover this shape, which is why it passed.

**Non-blocking**

2. `xlsx.py` `MAX_CHARS = 6_000_000`. Case 12 is a 33 KB workbook with 5 M characters of text. It passes and returns 200 after 5.4 s and 190 MB. A CSV can never carry that much text (900 KB cap), so the xlsx path is more permissive than the CSV path. Suggest setting `MAX_CHARS` near the CSV cap (about 900,000), and rerunning case 12. Under the thresholds but close on memory.
3. Event loop: the parse runs in `asyncio.to_thread` (`service.py:268`), so the loop is not blocked. During a 5 s parse, a cheap `/health/ready` probe had a median of 551 ms and a maximum of 611 ms, against about 190 ms idle. That is CPU and GIL contention, not a stall. No change needed. Worth knowing for a single-CPU instance.
4. Still open from round 1 (item 12): the PR diff is 78 files (`gh pr diff 57 --name-only`) because the stacked base lacks `main` commits #55 and #56. Merge `origin/main` (or land #45 first) before merge. Do not force-push.
5. Owner decision to confirm: the per-user limit (5 per hour, also per space) is the only cap on parse CPU, and there is no global cap. One account costs about 25 s of server CPU per hour (case 01). Several accounts multiply that. Confirm the risk is accepted.
6. Flake (nit): one of two full runs gave 488 passed and 1 error at teardown of `tests/test_api.py::test_ready_ok_with_db` ("attached to a different loop"). The final run was clean, and the file passes alone (26 passed). The file is unchanged this round, so this is not from this ticket's code as far as I can tell. Watch for it in CI.

7. Nit: `tests/test_analysis_hostile.py::test_large_numeric_sheet_hits_the_budget` takes 16.8 s in the suite, most of it building the workbook in the test. The reader itself is capped at 5 s. Build a smaller fixture, or document why it is that size.

**Checked and OK**
- **Transfers excluded from `report`:** CSV control and xlsx control both give `counts` 2 transactions, 1 expense, 1 earning; expenses 100.50, earnings 28500.00. The possible-transfer row (5000.00, `included_by_default: false`) appears only in `summary` (expenses 5100.50), as the PM accepted. Category totals equal section totals exactly (Decimal, 2 dp).
- **Rate limit before read:** 429 on request 6 with `Retry-After`, about 0.19 s each, no parsing (see the table).
- **Access:** stranger gets 404; no token gets 401; missing consent gets 422 `consent_required`. The OpenAPI inventory has 32 paths: none outside `/api/v1` (except health), none named public or anonymous. The only import routes are `analyze` and `commit`, both under `/spaces/{space_id}`.
- **HEM-029 duplicate logic:** `api/src/hemfin/modules/imports/rules.py` has no diff against `hem-029-import-api`. The `service.py` hunks touch only the xlsx branch, the report and the category plumbing. `_is_existing`, `_existing_keys` and `_dup_key` are unchanged.
- **Secrets and config:** no secret-like strings in the added lines (keys, private keys, JWTs, DB URLs with passwords). No new env vars, so `.env.example` is unchanged. `openpyxl==3.1.5` and `defusedxml==0.7.1` are pinned in `pyproject.toml` and `uv.lock`.
- **API drift:** `npm run check:api-drift` passes, and the tree is clean after regeneration.

**Tests run (round 2)** in a throwaway clone at `C:\t\r2`, Postgres 16 in a scratch container (trust auth, no password), `alembic upgrade head` before pytest:
- `alembic upgrade head`: pass.
- `uv run ruff check .`: pass.
- `uv run ruff format --check .`: pass (111 files).
- `uv run mypy src`: pass (78 source files).
- `uv run pytest` (full, first run): 488 passed, 1 error (item 6).
- `uv run pytest tests/test_api.py`: 26 passed.
- `uv run pytest` (full, final run): 488 passed, 0 errors, 3 warnings (564 s).
- `npm ci --ignore-scripts`, then `npm run check:api-drift` with `uv` on PATH: pass ("API client is up to date.").
- Playwright: not run (no UI in this ticket).

### 2026-12-20, Round 3 (Reviewer, Haiku 5.5): CHANGES_REQUESTED

The plain single-row bombs are fixed. The counter still does not measure what openpyxl does. Four bypass shapes reach 6.7 to 11 s CPU and 460 to 530 MB peak from files under 22 KB. The round 1 and round 2 fixes that this round does not touch still hold (see the checked list).

**Measured over HTTP** (real app under uvicorn, test JWKS, fake analyzer; each case a fresh server in a Job Object with a 512 MB process memory limit; CPU and peak working set on the server process only; idle server about 128 MB).

| Case | File | HTTP result | Server CPU | Peak working set |
|---|---|---|---|---|
| 13: one row, 3,000,000 empty `<c/>` | 13.9 KB | 422 too_complex, 0.24 s | 0.41 s | 156 MB |
| 14: one row, 1,000,000 empty `<c/>` | 6.1 KB | 422 too_complex, 0.24 s | 0.50 s | 157 MB |
| B1: comment hides cells, 1M cells (finding 1) | 7.5 KB | 422 no_rows | 6.9 s | 466 MB |
| B1d: comment hides cells, 1.9M cells (finding 1) | 11.9 KB | 422 unreadable_excel (512 MB cap hit) | 11.0 s | 526 MB |
| B1b: comment, 3M cells | 17 KB | 422 unreadable_excel, 0.36 s (refused by the 8 MB part cap) | 0.61 s | 166 MB |
| B1c: CDATA hides cells, 1M cells (finding 1) | 7.9 KB | 422 no_rows | 7.9 s | 466 MB |
| B2: unicode prefix, 1M cells (finding 2) | 12.5 KB | 422 no_rows | 6.8 s | 462 MB |
| B3: worksheet at `xl/data/s1.bin`, 1M cells (finding 3) | 6.1 KB | 422 no_rows | 6.7 s | 461 MB |
| B4: worksheet at `xl/worksheets/sheet1` (no extension), 1M cells (finding 3) | 6.1 KB | 422 no_rows | 7.8 s | 461 MB |
| M1: 330,000 `<mergeCell>` in an 8 MB sheet (finding 4) | 21.5 KB | 422 unreadable_layout | 7.2 s | 353 MB |
| 30 uploads of B1, one user and space | 7.5 KB | 5 x 422 (5.4 to 6.8 s each), then 25 x 429 (0.19 to 0.23 s each) | 29.1 s total | 467 MB |

Realistic control, passes. An Excel-style workbook: header on row 1, styles, `dimension`, `cols`, `sheetViews`, a merged footer, 3,000 rows including 300 transfer rows. Over HTTP the report is expenses 107949.00 over 2,400 transactions and earnings 8662875.00 over 300. `counts.transactions` is 2700, so transfers are excluded, and the category sums equal the section totals exactly. The expected figures were computed independently in Python.

**Blocking**

1. `api/src/hemfin/modules/analysis_report/xlsx.py`, `_START_TAG` and `_SheetScan.feed` (the counter). The counter is a regex. A `<c` or `<row` start tag inside a comment or CDATA section opens a quoted span that can run over real cells, and the first `>` outside quotes ends the match. Every real cell inside that span is never counted. openpyxl's parser (expat) skips comments and CDATA, so it still builds all the cells.
   - Reproduce: make a sheet where each 65,536-byte block (the read size of `_scan_zip`) is `<!--<c x="-->` + 16,376 x `<c/>` + `<c a="x>y"/>` + `<!--` padding `-->`. The first 65,536 bytes hold the worksheet header and a filler comment. Blocks must be exactly 65,536 bytes so no cell straddles a read: a split cell is counted and trips the 256 limit, which is why a naive version is refused. Put the sheet at `xl/worksheets/sheet1.xml` in a minimal xlsx. `_scan_zip` returns with no error, and `xlsx_to_csv` costs the numbers in the table (B1, B1d). The same with `<![CDATA[<c a="]]>` costs the B1c numbers. Minimal undercount found by fuzzing the counter: `<!--<c x="--><c/><c a="x>y"/>` gives the counter 1 cell and expat 2.
   - Fix: count with a real tokenizer over the same bytes, for example `xml.parsers.expat` fed chunk by chunk, with a start-element handler that counts local names `c` and `row` in any namespace. Comments and CDATA are then handled by the parser and cannot hide tags. Keep the limits and the early refusal. Add a test for each shape above asserting a fast 422.

2. `xlsx.py`, the `_ANY_TAG` / `_START_TAG` prefix pattern `[A-Za-z_][\w.\-]*:`. A non-ASCII prefix bound to the main namespace is counted by openpyxl and not by the counter.
   - Reproduce: `<worksheet xmlns="MAIN" xmlns:ñ="MAIN"><sheetData><row>` + `<ñ:c/>` x 1,000,000 + `</row></sheetData></worksheet>` in an xlsx (file B2). The counter sees 0 cells. Reader: 6.8 s CPU, 462 MB.
   - Fix: the tokenizer in finding 1 removes this. If a regex is kept, accept any name prefix (`[^\s/<>:]+`) and add a test.

3. `xlsx.py`, `_scan_zip`: `is_sheet = name.endswith(".xml")`. Only names ending in `.xml` are counted, but openpyxl reads whatever part the workbook relationship names. Round 3 says "every .xml part", which is accurate for the code and not sufficient for the threat.
   - Reproduce: workbook relationship targets `data/s1.bin` (file B3) or `worksheets/sheet1` (file B4), each holding the one-row 1,000,000-cell sheet. Both pass the counter. Reader: 6.7 s and 7.8 s CPU, 461 MB peak.
   - Fix: run the counter on every part, whatever its name, and apply the 8 MB per-part cap to every part. Add tests for B3 and B4.

4. Work openpyxl does that the counter does not measure: `<mergeCell>` elements, and any other child of `<worksheet>` that openpyxl parses, are not counted.
   - Reproduce: an 8 MB worksheet whose `<mergeCells>` holds 330,000 `<mergeCell ref="A1:B1"/>` elements (file M1, a 21.5 KB xlsx). Reader: 7.2 s CPU, 353 MB peak, refused only at the end as `unreadable_layout`.
   - Fix: count every element start tag in each worksheet part against a workbook-wide budget (for example 500,000), using the tokenizer from finding 1, not only `c` and `row`. Add a test with a long `mergeCells` list.

**Non-blocking**

5. `xlsx.py`, `_SheetScan`: the claim "a single tag over 4 KB is refused" is only enforced for a tag that spans a read boundary. A complete tag over 4 KB inside one 64 KB read is accepted, so the claim does not match the code. Cost is bounded by the 8 MB part cap and I measured no problem. Either enforce it on complete tags or correct the claim.

6. Tests: `api/tests/test_analysis_hostile.py` has no case for a comment or CDATA hiding cells, a non-ASCII prefix, a worksheet outside `*.xml`, or a long `mergeCells` list. Add one hostile test per shape in findings 1 to 4, each asserting a 422 within the existing bound. Add a realistic control with exact totals (the Excel-style layout above, with its expected totals in the test).

7. PR diff (round 1 item 12, still open): `gh pr diff 57 --name-only` lists 78 files because the stacked base lacks `main` commits #55 and #56. Merge `origin/main` (or land #45 first) before merge. Do not force-push.

**Checked and OK (round 3)**
- No counter bypass found for: self-closing and open/close `<c>`; tags split by whitespace or newline across reads; `<x:c>` with an ASCII prefix; zip64 entries; bzip2 entries (both refused fast, since the counter sees decompressed bytes); UTF-16 and a BOM with a Latin-1 declaration (refused); 25,000 sparse `<row r="..."/>` with no cells (`too_many_rows`, 0.5 s); a 7.9 MB inline string (0.09 s); an 8 MB shared-string part of 1,000,000-character strings (0.08 s); 400 tiny sheets (0.09 s); entity-encoded tag text (no cells, cheap); `r = "XFD1"` with spaces (refused, cells still counted per row).
- Earlier fixes hold. Transfers are excluded from `report` in both the xlsx and CSV controls (T1: counts 2/1/1, expenses 100.50, earnings 28500.00; the transfer row is `included_by_default: false`; `summary` still 5100.50). The rate limit runs before parsing (repeat test above: 5 parses, then 429 in about 0.2 s).
- Access: stranger 404, no token 401, missing consent 422 `consent_required`. OpenAPI inventory: 32 paths, none outside `/api/v1` or `/health`, none named public or anonymous. Import routes are `analyze` and `commit` under `/spaces/{space_id}`.
- HEM-029 dedupe untouched: `api/src/hemfin/modules/imports/rules.py` has no diff against `hem-029-import-api`, and `_is_existing`, `_existing_keys` and `_dup_key` have no changed lines.
- No secrets in the round 3 diff (same pattern scan as round 2). No env var changes.

**Tests run (round 3)**, in throwaway clone `C:\t\r3` at `23ba110`, Postgres 16 in a scratch container, `alembic upgrade head` run first:
- `alembic upgrade head`: pass.
- `uv run ruff check .`: pass.
- `uv run ruff format --check .`: pass (111 files).
- `uv run mypy src`: pass (78 files).
- `uv run pytest` (full): 493 passed, 0 errors, 3 warnings, 557 s.
- `npm ci --ignore-scripts`, then `npm run check:api-drift` with `uv` on PATH: pass ("API client is up to date.").
- Playwright: not run (no UI in this ticket).

### 2026-12-20, Round 4 (Reviewer, Haiku 5.5): CHANGES_REQUESTED

The guard is now a real tokenizer. The four round 3 bypasses are closed: each is refused in under 1 s, inside the child, with no growth in the parent. I found no parser disagreement between the expat guard and openpyxl. One blocking defect remains, and it is in the sandbox itself: the parent does not cap what the child writes. A child that floods stdout grows the parent by about 600 MB per 300 MB of output on Linux, before the reply check runs.

**Measured over HTTP** (real app under uvicorn, test JWKS, fake analyzer; server in a 512 MB Job Object on Windows). "Tree peak" is the working set of the server plus its children, sampled every 40 ms. The child's own CPU cannot be separated on Windows, so client seconds are shown. Idle server is about 128 MB.

| Case | File | HTTP result | Client s | Server CPU | Tree peak |
|---|---|---|---|---|---|
| Round 3 B1: comment-aligned blocks, 1,000,000 cells | 7.5 KB | 422 too_complex | 0.99 | 0.38 s | 184 MB |
| Round 3 B1b: same, 1,900,000 cells | 11.9 KB | 422 too_complex | 0.96 | 0.45 s | 186 MB |
| Round 3 B1c: CDATA-aligned, 1,000,000 cells | 7.9 KB | 422 too_complex | 0.94 | 0.42 s | 188 MB |
| Round 3 B2: unicode prefix, 1,000,000 cells | 12.5 KB | 422 too_complex | 0.93 | 0.47 s | 181 MB |
| Round 3 B3: worksheet at `xl/data/s1.bin` | 6.1 KB | 422 unreadable_excel | 0.99 | 0.48 s | 187 MB |
| Round 3 B4: worksheet with no extension | 6.1 KB | 422 unreadable_excel | 0.95 | 0.36 s | 188 MB |
| Round 3 M1: 330,000 `<mergeCell>` in an 8 MB sheet | 21.5 KB | 422 too_complex | 1.32 | 0.53 s | 191 MB |
| Single row, 3,000,000 empty `<c/>` | 13.9 KB | 422 too_complex | 0.92 | 0.45 s | 184 MB |
| Single row, 1,000,000 empty `<c/>` | 6.1 KB | 422 too_complex | 0.94 | 0.52 s | 189 MB |
| 250,000-cell theme part (H08) | 4.7 KB | 422 no_rows | 1.17 | 0.42 s | 191 MB |
| 470 theme parts, depth 30 (H09) | 679 KB | 422 too_complex | 1.20 | 0.39 s | 194 MB |
| 7.9 MB inline string (H11) | 10 KB | 422 no_rows | 1.06 | 0.45 s | 190 MB |
| 20 MB printerSettings part (H12) | 23 KB | 422 no_rows | 0.95 | 0.45 s | 191 MB |
| 450 theme parts, 600 elements and 50 KB text each (H19) | 110 KB | 422 no_rows | 1.25 | 0.45 s | 196 MB |
| Five concurrent uploads of B1, five users | 7.5 KB | all 422 in 1.3 s; `/health/ready` 200 afterwards | 2.07 wall | 0.66 s | 314 MB |
| 30 uploads of B2, one user and space | 12.5 KB | 5 x 422, then 25 x 429 (about 0.2 s each) | 19.2 wall | 0.88 s | 188 MB |
| Realistic control C1 (styles, freeze pane, auto filter, merged footer, 3,000 rows) | 52 KB | 200, totals below | 5.2 | 1.3 s | 193 MB |

Linux container (`python:3.11-slim`, real package installed, child measured with `getrusage`): the worst workbook the guard accepts (5,000 rows of 25 valued numeric cells, 412 KB) completes in 1.3 s with a child peak RSS of 48 MB. The one-million-cell bombs are refused in 0.15 s with a child peak of 47 MB. Five concurrent children on the accepted workbook peak at 186 MB combined, and all are reaped. A 600 MB allocation under `apply_limits()` raises `MemoryError`, so the 400 MB address-space limit is in force.

Realistic control, accepted over HTTP: expenses 107949.00 over 2,400 transactions, earnings 8662875.00 over 300, `counts.transactions` 2700 (the 300 transfer rows excluded), and category sums equal the section totals exactly. The expected figures were computed independently in Python.

**Blocking**

1. `api/src/hemfin/modules/analysis_report/sandbox.py`, `run_sandboxed`: `subprocess.run(..., capture_output=True)`. The child's stdout is buffered in full in the parent before the size check (`len(proc.stdout) > MAX_REPLY_BYTES`) runs. Nothing caps the read.
   - Reproduce on Linux: `xlsx.run_sandboxed(b"x", command=[sys.executable, "-c", "import sys\nb=b'x'*(1<<20)\nfor _ in range(300): sys.stdout.buffer.write(b)"], timeout=30)`. The parent's peak RSS goes from 47 MB to 649 MB, and the call returns `too_complex` after 0.7 s. On Windows the same call holds 309 MB (traced with tracemalloc).
   - Why it matters: the sandbox is the security boundary, and its stated guarantee is that the parent is protected from whatever the child does. A hostile file cannot trigger this with the current reader, whose reply is at most about 6 MB (the 900,000-character budget, JSON-escaped), under the 8 MB cap. It is reachable only if the child is compromised. A flood at this rate would then OOM the 512 MB Render instance within seconds.
   - Fix: use `Popen`, read stdout and stderr in chunks with a running cap of `MAX_REPLY_BYTES + 1` (and a small cap on stderr), kill the child when the cap is passed, and parse only after a clean end.
   - Add a test that a child writing 50 MB is refused while the parent holds no more than about the cap.

**Non-blocking**

2. The child's process tree is not contained: the timeout path kills only the direct child (`run_sandboxed`).
   - Linux (container): a child that starts a grandchild and sleeps. `run_sandboxed(..., timeout=3)` returns after 3.0 s, and the grandchild is still alive afterwards, until its own 40 s sleep ends. The direct child is reaped, and no zombies remain.
   - Windows: the same case returns after 45.6 s, not 3 s. `communicate()` waits for the grandchild, which holds the stdout pipe. A compromised child can therefore pin a worker thread for as long as its grandchild lives, and the default executor is small.
   - Fix: start the child in its own session or process group (`start_new_session=True` on POSIX, a new process group on Windows), kill the whole group on timeout, and do not call `communicate()` after the kill. Finding 1's bounded read removes the Windows pipe wait.

3. The child is not confined for reads (`sandbox.py`, `apply_limits`). The limits are address space, CPU, file size, open files and core size. Reads are not restricted. Demonstrated in the container with `apply_limits()` applied: the child read a stand-in file outside its stdin, and `/etc/shadow` is readable as root there. The child can also create empty files. Its environment holds only `LC_CTYPE`, and it inherits no file descriptors beyond 0 to 3. FSIZE 0 works: a 5,000-byte write fails with `EFBIG` and leaves 0 bytes on disk. A compromised reader could read any secret file the app user can read (for example Render secret files under `/etc/secrets`) and emit it in the CSV reply, which the uploader sees in the preview.
   - Fix, in order of cost: run the child as an unprivileged user with no access to secret files; or add Landlock or seccomp; at minimum, document that the child is not confined for reads, and keep secrets out of files the app user can read.

4. The 6 s wall timeout is too tight for the load it runs under (`SANDBOX_TIMEOUT_SECONDS = 6.0`). Child start costs about 0.5 s here. The full suite gave a 422 `too_complex` for a two-sheet workbook that passes alone in 2.2 s: `tests/test_analysis_report_db.py::test_xlsx_with_several_sheets_warns`. A real user on a busy instance could be refused the same way.
   - Fix: raise the wall timeout (about 12 s), keep the CPU limit below it, and state the budget in the docstring. The test should not depend on wall time under load.

5. The allow-list is stricter than typical bank exports, so it refuses ordinary Excel features. Measured over HTTP:
   - A sheet with an Excel table (`xl/tables/table1.xml`, "Format as Table"): 422 `unreadable_excel`, shown as "We couldn't read this file" with the detail "This Excel file has content that is not supported."
   - A sheet with an external hyperlink: 422 `unreadable_excel`, detail "Excel files with external links are not supported."
   - A sheet with a logo image (drawing and image parts): 422 `unreadable_excel`, detail "This Excel file has content that is not supported."
   - So yes: a logo or a table is enough to fail, and the user is not told what to remove. Tables are plain XML that the same guard can read. Internal hyperlinks need no relationship at all. Drawings could be dropped from the read rather than refused. I did not test LibreOffice exports or Excel 365 dynamic-array metadata (`xl/metadata.xml`); both would be refused by the same rule.
   - The detail should name the feature, for example "This workbook has a table, image or link, which is not supported yet. Remove it and upload again."

6. No concurrency cap on children (`service.py` calls `xlsx_to_csv_async` with no semaphore). Five concurrent children on the accepted workbook peak at 186 MB combined on Linux (about 37 MB each), which is fine. A compromised child can reach its 400 MB address-space limit, though, so five of them could exceed Render's 512 MB. Fix: an `asyncio.Semaphore(2)` around `xlsx_to_csv_async`.

7. Notes.
   - The Windows dev path has no memory limit (no `resource`). Only the Linux container run confirms the 400 MB address-space limit. Production is Linux, so this matters for local runs only.
   - `lxml` is not in the child's import chain (checked: `openpyxl.xml.LXML` is false). If lxml is ever added, openpyxl switches to libxml2, and the guard would no longer match the consumer's parser. Add a test asserting that the child does not load lxml.
   - zipfile normalises backslashes to `/` when reading on Windows, so a raw backslash name is accepted on the Windows dev host and refused on Linux. The guard and openpyxl both use zipfile, so they agree. Add the raw-backslash case to the Linux CI.

**Checked and OK (round 4)**
- Parser-level shapes, no disagreement found: DOCTYPE with internal entities refused; UTF-16 with BOM, Latin-1 declared, and UTF-8 BOM with UTF-16 declared all refused (by the element budget or a parse error); cells in another namespace are counted; `xml:space` with a 7.9 MB text node is cheap; 400,000 tiny `<si>` refused; a 120,000-entry `cellXfs` refused; 20,000 full-width `cols` ranges, 2,000 full-sheet merges, 2,000 full-sheet conditional formats and 2,000 full-sheet data validations are accepted and cheap (openpyxl read-only does not expand them); a 200,000-cell shared formula is refused.
- Package and zip shapes: case variant `XL/Worksheets/...` refused; absolute name refused; duplicate names refused; `./xl/workbook.xml` refused; trailing space refused; a directory entry with data is skipped harmlessly; NUL in a name is truncated the same way for the guard and openpyxl; stored (uncompressed) method accepted; a worksheet relationship to the theme part refused; a printer-settings relationship to the theme part refused; an external theme relationship refused; a binary part declared as XML refused; a sheet mapped to the theme part refused; a duplicate worksheet relationship with a foreign type but the same allowed target is accepted and harmless.
- Budgets: 470 theme parts at depth 30 refused by the element budget; 450 parts with 270,000 elements and 23.6 MB uncompressed accepted and cheap (1.25 s); the sum across docProps and a sheet is refused.
- Child (Linux, verified): RLIMIT AS 400 MB, CPU 8 s, FSIZE 0, NOFILE 64, CORE 0. The child imports only `hemfin.modules.analysis_report`, openpyxl and defusedxml (no FastAPI, SQLAlchemy, anthropic or settings). Its environment is empty but for `LC_CTYPE`. No zombies after timeout or concurrency.
- Earlier fixes hold. Transfers are excluded from `report` (T1 control: counts 2/1/1, expenses 100.50, earnings 28500.00; `summary` still 5100.50). The rate limit runs before parsing (5 parses, then 429). A stranger gets 404, no token 401, no consent 422. OpenAPI: 32 routes, none outside `/api/v1` or `/health`, none public or anonymous.
- HEM-029 dedupe untouched: `rules.py` has no diff against `hem-029-import-api`. The `service.py` change is one line (`xlsx.xlsx_to_csv` becomes `xlsx.xlsx_to_csv_async`) plus removing the unused `asyncio` import. No secret-like strings in the diff. No env var changes.
- API drift: `npm run check:api-drift` passes, and the tree is clean after regeneration.

**Tests run (round 4)**, in throwaway clone `C:\t\r4` at `32b2821`, Postgres 16 in a scratch container, `alembic upgrade head` run first on both the test and harness databases:
- `alembic upgrade head`: pass.
- `uv run ruff check .`: pass.
- `uv run ruff format --check .`: pass (114 files).
- `uv run mypy src`: pass (80 files).
- `uv run pytest` (full, final run): 519 passed, 1 skipped (`RLIMIT_AS` test, POSIX only), 0 failed, 609 s. The first full run had one failure, `test_xlsx_with_several_sheets_warns` (finding 4). It passed alone in 2.2 s and in the final run.
- `uv run pytest tests/test_analysis_shapes.py tests/test_analysis_hostile.py`: 42 passed, 1 skipped (POSIX).
- `npm ci --ignore-scripts`, then `npm run check:api-drift` with `uv` on PATH: pass ("API client is up to date.").
- Linux container (`python:3.11-slim`, the real package): the sandbox limit checks listed above. The repo's own `RLIMIT_AS` pytest case was not run in the container; I ran an equivalent check with `apply_limits()`.
- Playwright: not run (no UI in this ticket).

### 2026-12-20, Round 5 (Reviewer, Haiku 5.5): APPROVED

The round 4 blocking finding (uncapped stdout) is fixed and I could not break the new runner. Floods, grandchildren and timeouts are contained on Linux and Windows. The widened allow-list does not let openpyxl do unmeasured work in the cases I built. One claim in the widening is literally false (finding 1), but it does not affect cost or safety. Concurrency and 503 behaviour work as described. Nothing below is blocking; findings 1 to 4 should be fixed or recorded before merge.

**Process containment (measured)**

| Probe | Windows host | Linux container (`python:3.11-slim`, real package) |
|---|---|---|
| 300 MB stdout flood from child | 422 too_complex in 0.36 s; parent traced peak 7.7 MB (cap at 7 MiB) | 422 in 0.03 s; parent RSS 48 to 55 MB |
| 300 MB stderr flood from child | 422 in 0.20 s; parent peak 0.1 MB (stderr to DEVNULL) | 422 in 0.02 s; parent RSS flat at 48 MB |
| Grandchild holds the pipe, timeout 3 s | 422 at 3.22 s; grandchild killed with the tree (not running after return) | 422 at 3.00 s; grandchild not alive after return |
| 20 sequential timeouts (1.5 s each) | all 422 in 34.6 s total; python processes 2 before, 2 after; no 503, so the semaphore was released each time | all 422, max 1.51 s; 0 children left, 0 zombies system-wide |

Round 4 reproduction (for the record): the same 300 MB flood now stops at about 7 MiB, and the parent does not grow past it.

**Abuse of the widened allow-list (every case run through the real sandboxed reader; the spy is openpyxl's `ZipFile.open/read/getinfo` on the read-only path)**

| Case | Result | Note |
|---|---|---|
| Realistic bank export: table, logo image, footer hyperlink, freeze pane, 3,000 rows (`B1`) | accepted, totals exact (see below) | spy on A0 (same layout, 3 rows): no hits on media, drawings or tables |
| Table over a full sheet range `A1:XFD1048576` with 16,384 columns (`A1`) | accepted in 0.69 s | openpyxl never expands the table ref |
| Table with billion-laughs DOCTYPE (`A2`), table nested 40 deep (`A3`) | refused: unreadable_excel, too_complex | guard |
| Drawing with billion-laughs (`A4`), drawing nested 40 deep (`A5`) | refused | guard |
| Image that is XML, 4 MB of `<c/>`, declared png (`A6`) | accepted in 0.63 s | never parsed (spy) |
| 60 MB zip bomb inside a png (`A7`) | accepted in 0.61 s | never decompressed |
| Image over the 5 MB cap (`A8`) | refused, "too large when unpacked" | size cap |
| Drawing rel external (`A9a`), drawing rel to another drawing (`A9b`), drawing rel traversal `../../xl/workbook.xml` (`A9c`) | refused | rule |
| Hyperlink: lowercase `external` (`A10a`), odd `Foo` mode (`A10b`), 3,900-char target (`A10c`), UNC `file:////` target (`A10d`) | accepted, never followed (spy: no network, no part opened) | allowed by design |
| Hyperlink: internal path with `Internal` mode (`A10e`), empty target (`A10f`), hyperlink on drawing rels (`A11a`) | refused | rule |
| Table rel to media (`A11b`) | refused | rule |
| 239 drawings plus 239 images near the 500-entry cap (`A13`) | accepted in 0.70 s | cheap |
| Shared-strings override names a png (`A12a`) | refused: "not valid" | binary declared as XML |
| Shared-strings override names the table part, rel names sst (`A12b`) | refused | rule on rel |
| **Shared-strings override names `xl/tables/table1.xml`, rel names the real sst (`A12c`)** | **accepted; openpyxl reads the table part as the shared strings** | see finding 1 |

Reproduction for finding 1: take `B1_bank_export_table_logo_link_3000.xlsx` and change `[Content_Types].xml` so the shared-strings Override `PartName` is `/xl/tables/table1.xml`. Leave `xl/_rels/workbook.xml.rels` pointing at `xl/sharedStrings.xml`. The spy then shows `xl/tables/table1.xml` opened.

Assessment: a table part is guard-scanned XML, so reading it as strings is counted work and cannot hide cost. The content-type check keeps images and printer parts from being read as XML. I could not construct a case where openpyxl opens an unscanned part. So the widening is safe, but the literal claim "openpyxl read-only never opens xl/media, xl/drawings or xl/tables" is provable only for relationship-consistent packages.

**Concurrency, cap and quota (measured over HTTP; server in a 512 MB Job Object on Windows; host has 16 logical processors)**
- 5 concurrent uploads from 5 users: all 200, max 3.6 s, `/health/ready` 200 throughout and after, at most 2 sandbox children at a time (4 python processes including the venv shims), tree peak 244 MB.
- 30 concurrent uploads from 30 users: 16 x 200 and 14 x 503 `service_busy` with `Retry-After: 5`; max 8.7 s; `/health/ready` 200 throughout; at most 2 children; tree peak 247 MB; `/health/ready` 200 after.
- Client disconnect: 5 requests abandoned at 0.05 s, then 3 fresh users were served normally (422 in about 0.85 s each), so no slot was left held.
- Semaphore release: released on every path tested (20 timeouts, 5 disconnects, 30 concurrent refusals and 503s, a child crash on refused files). No path leaked a slot.
- Quota, reproduction for finding 2: user Q sent five concurrent uploads while 25 other users were also uploading. Q got 503, 503, 200, 200, 200. Q's next upload got 429 `rate_limited`. The two 503 responses used up Q's slots, although no analysis ran for them.

**Controls and regressions**
- Bank export `B1` (table, logo, external hyperlink, freeze pane, auto filter, merged footer, 3,000 rows): accepted over HTTP with expenses 107949.00 over 2,400 transactions, earnings 8662875.00 over 300, `counts.transactions` 2700 (300 transfer rows excluded), category sums equal the section totals. The expected figures were computed independently in Python. Category labels come from the test fake, which is why the income category reads "Other earnings".
- Transfer control `T1`: counts 2/1/1, expenses 100.50, earnings 28500.00; `summary` still 5100.50.
- Rate limit before parsing and still counted for hostile uploads: 8 uploads of a refused table bomb (`A2`) gave 5 x 422 and then 429 `rate_limited` (Retry-After about 3594 s).
- Stranger 404, no token 401, no consent 422 `consent_required`. OpenAPI: 32 routes, none outside `/api/v1` or `/health`, none named public or anonymous; import routes are `analyze` and `commit` under `/spaces/{space_id}`.
- HEM-029 dedupe untouched: `rules.py` has no diff against `hem-029-import-api`; `service.py` has no dedupe-function lines in its diff. No secret-like strings in the round 5 diff; `.env.example` unchanged. The Dockerfile runs as `USER hemfin`.
- Specific refusal messages are shown to the user (examples: "This Excel file contains links to other files that we cannot read. Remove them, or export the transactions as CSV and upload that.").

**Numbered findings (none blocking)**

1. Spy claim is incomplete (`api/src/hemfin/modules/analysis_report/xlsx.py` and the reader's content-type checks; `api/tests/test_analysis_allowed.py::test_openpyxl_never_opens_media_drawings_or_tables`). openpyxl takes the shared-strings and workbook part names from the `[Content_Types].xml` Override, not from the relationship the guard checks. The test covers only the good package, so it does not catch `A12c`. Reproduction: see the table above. Impact: none on cost or safety that I could construct, because the table is guard-scanned XML and the binary-as-XML rule blocks images. Fix before merge: reject a workbook or shared-strings Override whose PartName differs from the relationship target, and add `A12c` to the spy test. I do not recommend reverting the widening.

2. A busy 503 uses up a user's hourly analysis slot (`router.py`, the `gate()` call runs before `service.analyze` raises `service_busy`). Measured: user Q got two 503 and then 429. Fix: take the sandbox slot before recording the hit, or refund the hit on 503.

3. Queueing outside the 3 s bound (`xlsx.py`, `xlsx_to_csv_async` calls `asyncio.to_thread`). The default executor has min(32, cpus + 4) workers: 20 here, but only 5 on a 1-vCPU instance. With 30 concurrent uploads on such a host, requests wait in the executor queue before `QUEUE_WAIT_SECONDS` starts, so the 3 s bound does not hold. Fix: admit requests with an async semaphore and `asyncio.wait_for(..., 3)` before `to_thread`, and return 503 from there.

4. PID reuse on kill after a normal exit (`xlsx.py`, `_run`, the `finally: _kill_tree(proc)` runs after `proc.wait()` has already reaped the child). On Windows `taskkill /T /F /PID` and on POSIX `killpg(pid)` then act on a PID that may have been reused. The window is small. Fix: kill the group only while the child is still unreaped, or record the process-group ID before waiting.

5. Notes. The Windows development path has no memory cap (no `resource`); only the Linux run confirms the 400 MB address-space limit. The spy test is proven for openpyxl 3.1.5 only; re-prove it on any upgrade. The POSIX `RLIMIT_AS` test and the sandbox orphan test pass in the container.

**Tests run (round 5)**, in throwaway clone `C:\t5k3m9\r5clone` at `0dae960`, Postgres 16 (named container, see below), `alembic upgrade head` run first on the test database and the harness database:
- `alembic upgrade head`: pass.
- `uv run ruff check .`: pass.
- `uv run ruff format --check .`: pass (116 files).
- `uv run mypy src`: pass (80 files).
- `uv run pytest -rs` (full, Windows, Postgres 16): 558 passed, 3 skipped (POSIX-only), 0 failed, 618 s.
- Linux container (`python:3.11-slim`, real package, tests copied in): `tests/test_analysis_sandbox.py`, `tests/test_analysis_shapes.py`, `tests/test_analysis_allowed.py`, `tests/test_analysis_hostile.py`: 77 passed, 7 skipped (those need `DATABASE_URL`, not set in the container). The POSIX-only tests passed: `RLIMIT_AS` and the sandbox orphan test. The container reports `openpyxl.xml.LXML` as False.
- `npm ci --ignore-scripts`, then `npm run check:api-drift` with `uv` on PATH: pass ("API client is up to date.").
- Playwright: not run (no UI in this ticket).
