# HEM-034: Web, sign-in landing, upload prompt, report and approval

**Phase:** 5c · **Status:** Todo · **Owner:** Engineer · **Depends on:** HEM-032 (spec, as amended for gated analysis), HEM-033 (API), HEM-035 (tokens and shell), HEM-031 (Google-only sign-in)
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

## Review
