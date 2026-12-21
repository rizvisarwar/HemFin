# HEM-041: Lower the upload limit to 100 KB

**Phase:** 5c · **Status:** In Review · **Owner:** Engineer · **Depends on:** #45 (merged)

## Goal
Owner decision 2026-12-21: "maximum file size should be 100KB." Replace the 900 KB (900,000 bytes) per-file limit with **100 KB (100,000 bytes, decimal)** everywhere: API, web, tests, docs, generated client.

## Acceptance criteria
- [ ] `api/src/hemfin/modules/imports/parsing.py` `MAX_BYTES = 100_000`; the router, `UploadSizeLimitMiddleware` (envelope slack must still hold: the whole request stays small and Starlette never spools it to disk), the 413 `file_too_large` messages and the endpoint description say 100 KB. Check every other use of `MAX_BYTES` (for example the cleaning bound in `service.py`) still makes sense.
- [ ] The XLSX path: the 100 KB cap applies to the compressed upload. The zip bomb, decompressed-size, sandbox and guard tests built around the old cap (`test_analysis_*`, `assert len(bomb) < 900_000`) are updated to the new cap with fixtures that still fit under 100,000 bytes and still prove the guards (regenerate fixtures where the old ones no longer fit). Do not weaken any guard or limit other than the file size; the 5,000-row cap, 25k-row XLSX guard and the others stay.
- [ ] Web: `MAX_FILE_BYTES = 100_000`, `FORMAT_HINT` "CSV or Excel (.xlsx), up to 100 KB", E4 copy "The limit is 100 KB. Export a shorter period, such as 3 months, and try again." Rethink that suggestion honestly: at about 100 bytes per line, 100 KB holds roughly 1,000 transactions; keep a suggestion that is true (for example "such as 3 months"). Update unit tests and Playwright specs (including the edge-size test at exactly 100,000 and 100,001 bytes).
- [ ] Docs: `docs/design/minimal-ui.md` (limits note near the top, 11.3, 16.1, E4, API codes table, wireframes) and `docs/design/import.md` (hints, E-copy, box alignment) say 100 KB. `api/openapi.json` and `packages/api-client` regenerated (`npm run gen:api`, `npm run check:api-drift`).
- [ ] Tests: API test for exactly 100,000 bytes accepted and 100,001 rejected with 413 `file_too_large` (CSV and xlsx, and via the middleware for a large multipart body), and the web edge tests. Lint, mypy, pytest (Postgres), web lint, unit tests, build, Playwright analysis spec pass.
- [ ] PM security review (upload path): the change must only tighten.

## Handoff log

### 2026-12-21, Engineer
- Done: upload limit is 100 KB (100,000 bytes) in API, web, tests, design docs and the generated client. PR: https://github.com/rizvisarwar/HemFin/pull/65
- API: `MAX_BYTES = 100_000`; `MAX_REQUEST_BYTES = MAX_BYTES + 10_000` (was 1,000,000); the sandbox stdin bound `MAX_INPUT_BYTES` tightened from 1,000,000 to 100,000 and pinned equal to `MAX_BYTES` by a test; 413 messages and the endpoint description say 100 KB. `clean_text(..., MAX_BYTES)` is only a cleaning bound at or above any cell, left as is.
- Tests: exactly 100,000 accepted and 100,001 refused (413 `file_too_large`) for CSV and xlsx; the request-cap middleware refuses a multipart body one byte over and passes a full 100,000-byte file. Regenerated fixtures: shared-string bomb now 30,000 cells (was 90,000, still refused at the first cell by the char budget); the over-5,000-rows CSV uses short lines (5,100 lines is about 92 KB); the huge-cell CSV cell is 50,000 chars (was 100,000, still over the 1,000-char cell cap). All zip-bomb and shape fixtures assert `len(data) < 100_000`.
- Web: constants, hint, E4 copy, unit tests, Playwright edge test at 100,000 and 100,001. "such as 3 months" kept: 100 KB holds about 1,000 transactions.
- Verify: `cd api && uv run pytest` with DATABASE_URL set; `npm run check:api-drift`; web lint, test, build, `npx playwright test tests/analysis.spec.ts`.
- Known: in Playwright, `Review transactions: include or leave out a row...` (phone/tablet) and one `hostile text` run timed out at 30 s intermittently under load, unrelated to size handling (passes on rerun most times). A `many_merge_cells` shape test once exceeded its time bound while the machine was loaded and passed on rerun. Follow-up: stabilise the "Show N more rows" click.
- Not touched: HEM-039 welcome copy.

## Review
