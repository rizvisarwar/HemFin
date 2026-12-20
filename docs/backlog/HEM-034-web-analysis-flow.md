# HEM-034: Web, sign-in landing, upload prompt, report and approval

**Phase:** 5c · **Status:** In Review · **Owner:** Engineer · **Depends on:** HEM-032 (spec, as amended for gated analysis), HEM-033 (API), HEM-035 (tokens and shell), HEM-031 (Google-only sign-in)
**Supersedes HEM-030** (the separate import review screens). Reuse any HEM-030 pieces that fit; do not build both.

## Decision history
2026-12-20: the owner first asked for a public, no-login analysis, then changed it: **the analysis is gated by Google sign-in.** So there is no anonymous report, no sessionStorage hand-off across the sign-in redirect and no "save by creating an account" prompt.

## Goal
A visitor sees a minimal page with one "Continue with Google" button. After signing in, the home screen shows a centred upload prompt. The user uploads a CSV or Excel file, sees a clear processing state, gets the two-column report, and approves or discards.

## Acceptance criteria
- [ ] Follow the amended `docs/design/minimal-ui.md` section 11 exactly at 375, 768 and 1280 px (no horizontal scroll, 44 px tap targets, WCAG AA).
- [ ] **Signed-out `/`:** product name, one sentence, a single "Continue with Google" button. Signed-in users go to the home screen (Overview) with the upload prompt shown when there are no transactions, and reachable later through the Import entry.
- [ ] **Upload prompt:** drag and drop plus picker for CSV and .xlsx, the AI consent checkbox (unticked each time; Analyse stays disabled until ticked; copy is DRAFT from the spec), the privacy line.
- [ ] **Processing state:** spinner with the timed stage lines from the spec; a code comment that they are timed, not real progress; `aria-live` polite; Cancel returns to the upload.
- [ ] **Errors:** unreadable file, unsupported format, too large, per-user rate limit (Retry-After), AI unavailable, network failure, each with the spec copy.
- [ ] **Report:** Earnings left, Expenses right from 768 px, stacked Earnings first on phones; totals, category rows (expandable, biggest first, share and amount), period and counts strip; sv-SE SEK formatting; no money maths in the browser beyond display formatting. Proposed recurring contracts and income sources, and the per-row include/exclude and category change, sit under a "Review transactions" disclosure as the spec says.
- [ ] **Approval:** "Save these to your account" (primary) calls the existing commit (idempotent) and lands on Overview with "Saved. You can edit or delete these records any time." "Discard" clears the report with nothing saved. The report lives in memory only on the page, never in browser storage, and the file is never kept.
- [ ] Playwright (mock backend, no real AI or Google) on phone, tablet and desktop: signed-out landing, upload, consent gating, processing, report layout, each error, approve, discard, rate limit. Lint, unit tests and build pass. Screenshots for the designer under `web/test-results/screenshots/hem034/`.

## Handoff log

### 2026-12-20, Engineer (Sonnet): implementation, In Review
**Branch** `hem-034-analysis-flow`, stacked on `hem-033-analysis-report`. PR base is `hem-033-analysis-report`. Web only; no API change and no client regeneration.

**What was built**
- `web/src/lib/analysis/` : pure helpers (`analysis.ts`: file checks, error mapping, stage lines, share and period text, review selection, commit request) with unit tests, and `client.ts` (browser to the analyse and commit routes, multipart, abort, 90 s timeout).
- `web/src/components/analysis/` : `import-flow.tsx` (state in React only), upload prompt, analysing, error panel, report, approval panel, review rows.
- Overview: the prompt replaces the first-run panel in the Personal space when it has no transactions (contracts do not hide it). Header "Upload a file" entry on Overview and Transactions; Transactions empty state primary action is "Upload a file". `/transactions/import` renders the same flow under the h1 "Upload a file". In a household the page explains and offers "Switch to Personal".
- Mock backend: `tests/support/mock-analysis.mjs` (analyse by file name, commit, idempotent), multipart parsing in `mock-backend.mjs`.

**How to verify** (in `web/`): `npm run lint`, `npm test`, `npm run build`, `npx playwright test`, `npx playwright test -c playwright.dev.config.ts`. Mock file names pick the answer: `mock-<code>.csv` (see the top of `mock-analysis.mjs`), `mock-slow.csv`, `mock-hang.csv`, `mock-empty.csv`, `mock-warning.csv`.

**Decisions and deviations**
- Size limit is the API's 900,000 bytes (the spec says 2 MB); copy says "up to 900 KB".
- The API's `detail` is shown for `unreadable_excel`, `service_busy`, `too_many_rows`, `field_too_long`, `too_complex`. Never for `ai_unavailable` (its detail names `ANTHROPIC_API_KEY`; spec 11.5 forbids that). Other 422 codes use the spec copy.
- Report fields follow the generated client (`report.*`, `more_items`), not the older spec names (`places_count`).
- Save 409 `rows_changed` shows the API sentence with no Try again (a retry cannot succeed). Save 401 shows the session panel with the Google button.
- The empty-report case adds a "Choose another file" button (spec gives none; otherwise the user is stuck).
- Consent resets when the file changes, is removed or discarded, and after a successful read; it stays ticked only when the same file is retried after a server-side error.
- Overview header keeps "Add an expense" and "Upload a file" whenever the page is not first run, also while the prompt shows.
- Existing tests updated: dashboard first run (prompt), transactions empty and Add menu (Upload entry), smoke empty states (Overview shows the prompt).

**Limits and follow-ups**
- Category rows' places count text shows `count` per place; "Show all" has no collapse (spec has none).
- Overview h1 sits in the 672 px column while the report breaks out to 960 px from xl (`xl:-mx-36`); the title is not aligned with the report's left edge. Designer may want a decision.
- API detail text for `unreadable_excel` is English only.
- Consent copy is still DRAFT (Q4).

**Test results**: lint clean; `npm test` 167/167; build OK; `npx playwright test` all three projects green (the last full run had 9 failures in three existing specs caused by this change, fixed and rerun: dashboard, smoke, transactions, analysis = 384 passed, 3 skipped); dev config 1/1.

**Screenshots** (light and dark each) under `web/test-results/screenshots/hem034/{phone,tablet,desktop}/`: `landing`, `upload-empty`, `upload-file-chosen`, `upload-consent-ticked`, `upload-drag`, `analysing`, `report`, `report-category-expanded`, `report-empty`, `approval`, `review-open`, `review-rows`, `discard-confirm`, `saved`, `page-upload`, `transactions-empty`, `transactions-entry`, `household-explains`, `error-save`, `error-network`, `error-rate-limited`, `error-session`, `error-client-unsupported`, `error-client-too-large`, and one `error-<code>` each for unreadable_layout, low_parse_rate, bad_encoding, no_rows, too_many_rows, field_too_long, too_complex, unsupported_format, not_supported_format, unreadable_excel, file_too_large, service_busy, ai_unavailable, server_error, gateway_timeout. (Screenshots are gitignored output.)

## Review
