# HEM-030: Web, bank CSV import and dashboard entry points

**Phase:** 5b (Quick start import) · **Status:** Superseded by HEM-034 (2026-12-20) · **Owner:** Engineer · **Depends on:** HEM-028 (spec, merged #43), HEM-029 (API)

## Goal
Users find the import on the dashboard, upload a CSV, review the analysis, and approve or reject it.

## Acceptance criteria
- [ ] Follows `docs/design/import.md` at 375, 768 and 1280 px: no horizontal scroll, 44 px tap targets, WCAG AA, tables become card lists on phones.
- [ ] **Discoverability:** new-user import card at the top of `/dashboard` when the space has no expenses or income; persistent "Import from CSV" action in the header otherwise; links from the `/expenses` and `/income` empty states; dismissible first-run banner.
- [ ] Upload, AI consent checkbox (the Analyse button stays disabled until checked; sends `ai_consent: true`), analysing state, overview, approve and reject, done state, all as specced. **No column mapping UI.** Handle 422 (unreadable file), 503 (AI unavailable) and 429 (rate limit) with clear messages.
- [ ] The overview shows the totals, categories, proposed contracts and income sources, and rows needing attention. The user can exclude rows and change categories before approving. Import button shows the exact numbers.
- [ ] Copy tells the user they can edit or delete imported records later. Reject saves nothing.
- [ ] Error and partial states handled (bad file, too large, no rows, skipped rows with reasons).
- [ ] Playwright specs on phone and desktop with a synthetic CSV fixture; lint and build pass.

## Decisions from the spec review
- HEM-030 builds the six new components listed in `docs/design/import.md` 10.2, and makes the changes to `finance.md` and `app-shell.md` listed in section 14.
- Import gets a row in the More sheet, under Expenses and Income.
- The reading-state status lines are timed, not real progress; say so in a code comment.
- The Import button shows counts only; totals come from the API summary.
- The "Imported" tag shows on expenses, income, contracts and income sources, with a `source=import` filter. The first-run banner dismissal lives in `localStorage` (a convenience, wrapped in try/catch).
- The consent text is DRAFT: use the wording in the spec, and the PM will review it before anyone beyond the POC testers sees it.

## Design notes
- The file goes straight to the analyze endpoint; do not keep it in browser storage.

## Handoff log

## Review
