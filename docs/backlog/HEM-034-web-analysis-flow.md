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
- [ ] **Approval:** "Save these to your account" (primary) calls the existing commit (idempotent) and shows the Done state: "Imported", the line "Added to Personal: ...", and the note "You can edit or delete any of these later. Look for the Imported tag.", with "Go to Transactions" (primary) and "Back to Overview" (the Overview figures reload). "Discard" clears the report with nothing saved. The report lives in memory only on the page, never in browser storage, and the file is never kept.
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

### 2026-12-20, Engineer (Sonnet): round 1 fixes, still In Review
Reviewer findings (R) and designer findings (D, numbered as the PM sent them). Money, API and client untouched.
- R1 E3: body is now the API sentence followed by the spec hint ("If the file has a password, save a copy without it and try again."), spec title kept. Test and unit test updated.
- R2 save 409: `rows_changed` shows the spec 6.7 copy, no retry, button "Choose another file" (back to an empty prompt, nothing saved). `import_in_progress` shows "Still saving your transactions. Try again in a moment." with Retry reusing the same `import_id` (tested: same id on both requests). Old enshrining test replaced, two new tests.
- R3 too_many_rows: title "This file is too long" with spec 6.3 body; field_too_long and too_complex each one clear message; the API sentence is no longer prefixed to the E1 body.
- R5 and R13: consent copy unchanged (unreachable from the UI, DRAFT stays). Tests updated with R1/R2.
- R6 and D6: "Upload a file" removed from the Overview header. Overview has one Add button only; during a report or the saved note the header has no action. The Import entry is on Transactions (header and empty state) and the Overview empty-state prompt. I did not add a text link: the prompt is the empty-state entry. Say if you want a quiet link on Overview with records.
- R7: Done wording is spec 11.7: "You can edit or delete any of these later. Look for the Imported tag." (the ticket's "Saved. ..." sentence is gone).
- R8: disclosure label is "Review the recurring payments and income sources" when both exist.
- R9: Upload links on Transactions (header and empty state) are real links (`buttonVariants` on `Link`), no role=button; tests use the link role. Left unchanged: the existing "Add an expense" and EmptyState-based buttons (shared pattern, other tickets).
- R10: `anySignal` (in `analysis.ts`) uses `AbortSignal.any` when it exists and combines the signals by hand otherwise; unit tested both ways.
- R11: new tests for hostile strings (markup, a 140-character unbroken word, Hebrew and Arabic text; no img, no dialog, no overflow), double click on Save (one request, counted by the mock), and a stale response after Cancel plus a second upload.
- R12: place keys are `index-name`.
- D3 bottom bar: Analyse, Save and Discard have `scroll-mb-28`, the prompt and approval stacks have bottom padding. Phone test focuses each and asserts its bottom edge is above the bar's top. Viewport screenshots `upload-focus-analyse`, `approval-focus-discard`.
- D4: the page title and the report share one 960 px block from xl while the report shows (Overview and `/transactions/import`); test asserts h1 left edge equals the report's at 1280 and the width stays above 900.
- D5 counts: mock was consistent by design (98 rows analysed, 1 transfer left out by default), but unlabelled. Labels now say what they count: strip "In this report 97 · 85 expenses · 12 earnings"; disclosure "Review transactions (98), 1 left out by default"; breakdown "To save: 85 expenses · 12 earnings entries · ...". New fixture `mock-plain.csv` (no row left out) and a test that all three agree for both fixtures.
- D nits: upload block and Done block left-aligned with the title from md; period shows "2026-01 to 2026-10 (10 months)"; empty report shows one message and no "+" on zero; discard confirmation has a 44 px close control at the top right (new `showClose` on `ConfirmDialog` and `ResponsiveDialog`, used by Discard only); Done has a paragraph gap between the added line and the note; the added line already lists income sources when created.
- Not changed, as instructed: 900 KB limit, DRAFT consent copy.

**Results (in `web/`)**: `npm run lint` clean; `npm test` 169/169; `npm run build` OK; full `npx playwright test` (phone, tablet, desktop) 1003 passed, 23 skipped (project-conditional), 0 failed; `npx playwright test -c playwright.dev.config.ts` 1/1.

**New screenshots** (light and dark; under `web/test-results/screenshots/hem034/<phone|tablet|desktop>/`): `report-category-expanded-viewport`, `review-open-viewport`, `approval-viewport`, `upload-consent-ticked-viewport` (all three viewports); `discard-confirm` (all three); `error-session`, `error-client-unsupported`, `error-client-too-large`, `error-ai_unavailable`, `error-gateway_timeout` (all three); `error-save-rows-changed`, `error-save-in-progress`, `hostile-text`, `saved-aligned` (all three); `upload-aligned` (tablet, desktop); `report-aligned` (desktop); `focus-ring-analyse` (tablet, desktop); `upload-focus-analyse`, `approval-focus-discard` (phone). Reduced motion: the Playwright config runs every project with `reducedMotion: "reduce"`, so all screenshots show the static spinner and no transitions.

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

### 2026-12-20, Reviewer (Haiku): Round 2, APPROVED (head 042f26e)

Verdict: **APPROVED**. No blocking findings. The round 1 blocking items are fixed and verified in code and tests. Round 1 nits were addressed except as noted below.

**Round 1 claims verified**
1. E3 (`analysis.ts`, `describeAnalyzeFailure`): the API sentence, then the spec's password hint. Verified.
2. Save 409 `rows_changed`: spec 6.7 copy, "Choose another file" only, no retry. `import_in_progress`: separate "Still saving" state, Retry with the same `import_id`. Verified in `analysis.ts` (`describeSaveFailure`) and `analysis.spec.ts` (rows_changed and import_in_progress tests).
3. Too many rows, field too long and too complex each have their own copy (`OWN_COPY`). Verified.
4. Upload links are real links (`Link` with `buttonVariants`) on Transactions and in the empty state. Verified.
5. `anySignal` fallback when `AbortSignal.any` is missing, with a unit test. Verified.
6. Keys: report places use index plus name. Verified.
7. Proposals label names income sources when both exist (`proposalsLabel`). Verified.
8. Done wording is spec 11.7. Verified.
9. New tests for hostile strings, double-click Save, a stale response after Cancel plus a second upload. Verified; each is in `analysis.spec.ts` and passes.

**Designer fixes verified**
- Phone clearance: `scroll-mb-28` on Analyse, Save and Discard, and `pb-24` on the prompt and approval panel. Asserted by "phone: Analyse and the approval buttons clear the bottom bar when focused".
- 960 px block shared by header and report at xl (`xl:-mx-36` on one block). Asserted at 1280.
- Count labels: "In this report" in the strip, "Review transactions (n), k left out by default", and "To save:" in the breakdown, all from the same counts. Asserted.
- Overview header has one Add button and no Upload link. Verified in `dashboard-view.tsx`.
- Discard dialog has a 44 px close control at the top right. Asserted.

**Regression checks**
- Shared dialog `showClose`: `ResponsiveDialog` defaults `showClose` to `!alert`, which reproduces the old behaviour. Only `ConfirmDialog` in the approval panel passes `showClose`. The other 17 dialog consumers are unchanged.
- Overview: the prompt still shows on an empty Personal space (`dashboard.spec.ts` first run, unchanged). The household case still shows its own empty state and the Personal-only explanation (`analysis.spec.ts` household test, unchanged).
- Coverage: compared test titles against round 1. Only two were removed, both on purpose: "Overview with records has the Import entry" became "one Add button, no prompt, no Upload button; the entry is on Transactions", and "a save that finds rows already there offers no retry" became the rows_changed test, which asserts more. Every other title remains.

**Nits (non-blocking)**
1. `approval-panel.tsx` (breakdown): "To save: " is prefixed, so an empty selection reads "To save: Nothing selected". Drop the prefix in that case.
2. The ticket's Approval acceptance criterion still quotes "Saved. You can edit or delete these records any time." The Done note now follows spec 11.7. The PM should update the criterion text.
3. The period strip shows "2026-01 to 2026-10 (10 months)", not the spec 11.6 example "Jan 2026 to Oct 2026". This was PM-directed; the spec example should be updated to match.
4. The Overview no longer has an Import entry once records exist. Spec 11.9 is consistent with this. The PM should confirm, since the round 1 checklist mentioned an Overview entry.
5. `analysis.spec.ts` stale-response test uses `waitForTimeout(6500)`. It is timing-based and may flake on a slow runner. An explicit wait for the first request to settle would be sturdier.
6. The "Add an expense" link keeps the existing `Button render={<Link>}` pattern, so it carries the button role. This matches other pages.

**Test commands (clean clone at 042f26e, `web/`)**
- `npm ci`: exit 0.
- `npm run lint`: exit 0.
- `npm test`: 169 pass, 0 fail.
- `npm run build`: exit 0.
- `npx playwright test` (all three projects): 1003 passed, 23 skipped, 0 failed, exit 0. The new skips are project-conditional (phone-only, or tablet and desktop only).
- `npx playwright test -c playwright.dev.config.ts`: 1 passed.

Reviewer: Claude Haiku 5.5.
