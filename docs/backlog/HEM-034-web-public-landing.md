# HEM-034: Web, public landing, analysis report and save after sign-in

**Phase:** 5c · **Status:** Todo · **Owner:** Engineer · **Depends on:** HEM-032 (spec), HEM-033 (API), HEM-035 (tokens and shell), HEM-031 (Google-only sign-in)

## Goal
The logged-out home page is a minimal upload prompt. A visitor uploads a CSV or Excel file, sees a clear processing state, gets the two-column report, and is invited to save it by continuing with Google.

## Acceptance criteria
- [ ] Follow `docs/design/minimal-ui.md` section 11 exactly at 375, 768 and 1280 px (no horizontal scroll, 44 px tap targets, WCAG AA): centred upload surface (drag and drop plus picker, CSV and .xlsx), the AI consent checkbox (unticked each visit; Analyse stays disabled until ticked; copy is DRAFT from the spec), and the privacy line.
- [ ] **Processing state:** spinner with the timed stage lines from the spec; a code comment that they are timed, not real progress; `aria-live` polite; Cancel returns to the upload.
- [ ] **Errors:** unreadable file, unsupported format, too large, too many requests (Retry-After), service busy, network failure, each with the spec copy.
- [ ] **Report:** Earnings left, Expenses right from 768 px, stacked Earnings first on phones; totals, category rows (expandable, biggest first, share and amount), period and counts strip; sv-SE SEK formatting; no money maths in the browser beyond display formatting.
- [ ] **Save panel** (copy from the spec, with the PM's wording for the suggestions line: "Create an account to keep this report and get suggestions on cost savings and earnings. Suggestions are coming soon."): primary "Continue with Google", secondary "No thanks, start over". The report is held in `sessionStorage` only (never the file), expires after 15 minutes, is cleared after saving or starting over, and the copy says so. All storage access in try/catch.
- [ ] After Google sign-in the app resumes at the "Saving your data" state, commits through the HEM-033 route into the personal space, clears the stored report, and lands on Overview with "Saved. You can edit or delete these records any time." Handle failures (expired report, 409, network) with a clear retry or discard.
- [ ] Logged-in users visiting `/` go to Overview. They keep an Import entry (the HEM-030 flow, restyled by HEM-035) for later files.
- [ ] Playwright (mock backend, no real AI or Google) on phone, tablet and desktop: upload, consent gating, processing, report layout, each error, save round trip with the Google hop stubbed, start over, expiry. Lint, unit tests and build pass. Screenshots for the designer under `web/test-results/screenshots/hem034/`.

## Handoff log

## Review
