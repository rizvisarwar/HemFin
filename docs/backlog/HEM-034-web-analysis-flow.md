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

### 2026-12-20, Reviewer (Haiku): Round 1, CHANGES_REQUESTED

Verdict: **CHANGES_REQUESTED**. Two blocking findings (error copy that does not match spec 11.5 and 11.7). Everything else runs and renders correctly.

**Findings**

1. **blocking.** `web/src/lib/analysis/analysis.ts:150-157` (E3, `unreadable_excel`). The API's `detail` replaces the spec body, so the user never gets "If the file has a password, save a copy without it and try again." The test `web/tests/analysis.spec.ts:580` asserts the API text. Fix: use the spec body; show the API detail only as an extra sentence, if at all.
2. **blocking.** `web/src/lib/analysis/analysis.ts:423-436` (save 409). Title "Some of these are already saved" and the body are not spec 6.7/11.7 copy ("Some rows changed since you reviewed them. Nothing was added. Choose the file again to review it." with "Choose another file"). The same branch also catches `import_in_progress` (API `imports/service.py:621`), which is a transient conflict that a retry resolves. It must not show the "already saved" text and must not block retry. Fix: map `rows_changed` to spec copy with a "Choose another file" action, and map `import_in_progress` to the retryable failed view. Update `analysis.spec.ts:514-522`.
3. nit. `analysis.ts:198-200`. For `too_many_rows`, `field_too_long` and `too_complex` the API sentence is prepended to the E1 body, giving "The file has more than 5,000 rows. We could not find a list of transactions in it." That is contradictory. Spec 6.3 has its own title and body for too many rows.
4. nit (PM decision). `analysis.ts:28,92` shows "900 KB" where spec says "2 MB". The API limit is 900,000 bytes, so the deviation is correct, but the PM should confirm the copy change in the spec.
5. nit. `consent_required` copy (`analysis.ts:171-179`) is not in the spec. It is unreachable from the UI, since Analyse is gated on consent.
6. nit. `dashboard-view.tsx` `OverviewHeader` shows "Upload a file" on Overview. Spec 3.2 says the Overview header action is removed. The ticket asks for an Overview entry, so the PM should reconcile the two.
7. nit. `import-flow.tsx:277-281` Done copy "Saved. You can edit or delete these records any time." is the ticket's wording; spec 11.7 says "You can edit or delete any of these later." Pick one.
8. nit. `approval-panel.tsx:149` the disclosure is labelled "Review the recurring payments" but also lists income sources when both exist.
9. nit. Links styled as buttons (`Button render={<Link/>}`, `dashboard-view.tsx` OverviewHeader, `transactions-view.tsx`) render `role="button"` on an anchor. The existing "Add an expense" link does the same, so this is pattern-consistent, but a link should keep the link role.
10. nit. `client.ts:46` uses `AbortSignal.any`, which needs Safari 17.4 or later. Consider a fallback for older iOS.
11. nit. No tests for hostile strings, double-click on Save, or a stale response after Cancel. I confirmed each by hand (see below), but a regression test would keep them.
12. nit. `report-view.tsx` uses `key={p.name}` for places, so two places with the same cleaned name would give a React key warning.
13. nit. `analysis.spec.ts:520` and `:580` enshrine the non-spec copies in findings 1 and 2. Update them with the fixes.

**Checked and passing**
- Flow end to end, on the mock and on the real API (below): prompt on an empty Personal Overview; Import entry on Overview and Transactions; `/transactions/import`; household explains and offers Personal.
- Privacy: no `localStorage`, `sessionStorage`, IndexedDB, cookies or URL for the file or report (only the app's own `hemfin-space-names`). Consent resets per visit. Analyse is disabled until ticked. `ai_consent` is sent only with the analyse request. No console errors. Only the dev server and API hosts were contacted.
- Upload: CSV/XLSX type check and 900,000-byte limit are client-side and send nothing. Cancel aborts the fetch. Double-click on Save produced exactly one commit request (real API). The stale-response guard (`import-flow.tsx:175`) ignores responses after Cancel or a new upload. Analyse is disabled while analysing.
- XSS: no `dangerouslySetInnerHTML`. Real API returned `<img src=x onerror=...>`, a 120-character unbroken string and RTL text. They render as text and truncate.
- Money: only `Intl` formatting of API decimal strings. The only numeric operations are the share display and retry minutes.
- Commit body: `import_id`, `row_ids`, `category_overrides`, `accepted_proposals`, `rows` with decimal-string amounts. Same `import_id` on retry gives the same created ids on the real API. Records appear on Transactions tagged Imported. Discard asks first and clears.
- Layout: report side by side from 768 px with Earnings left, stacked Earnings first on phone (screenshots from the suite and the real run).
- Existing specs: the assertion changes in `dashboard.spec.ts`, `smoke.spec.ts` and `transactions.spec.ts` replace old "no upload" and first-run checks with positive checks for the new entries. Coverage is not weakened.
- No secrets. No `ANTHROPIC_API_KEY` or env names in UI text (checked in the error tests and in the real flow). No API, generated client or dependency changes in the PR.

**Test commands (in `web/`, on `f1cda9b`)**
- `npm ci`: exit 0. The workspace installs at the repo root; no `package.json` changes in the PR.
- `npm run lint`: exit 0.
- `npm test`: 167 pass, 0 fail.
- `npm run build`: exit 0.
- `npx playwright test`: 973 passed, 17 skipped, 0 failed, exit 0. Skips are pre-existing and project-conditional, none in `analysis.spec.ts`.
- `npx playwright test -c playwright.dev.config.ts`: 1 passed.
- Real-API run (Postgres 16 container, `alembic upgrade head` OK, API from the PR branch with the API's own `FakeAnalyzer` swapped in, mock JWKS, Next dev server): 6 tests. 5 passed on the first run. The phone CSV flow failed once with "navigation interrupted" on the `/transactions` goto and passed on rerun, so it is treated as a dev-server flake, not reproduced.

**Not verified:** colour contrast in light and dark, keyboard-only walk-through, and reduced motion were not re-measured beyond the existing suite. The 960 px breakout on xl was judged from the suite's desktop screenshot, not measured.

Reviewer: Claude Haiku 5.5.
