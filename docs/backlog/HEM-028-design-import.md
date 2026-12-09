# HEM-028: Design spec, bank CSV import

**Phase:** 5b (Quick start import) · **Status:** Todo · **Owner:** Designer · **Depends on:** HEM-017 (core finance spec)

## Goal
Spec the flow that lets a user import 10 to 12 months of bank transactions from a CSV instead of typing them in, and the dashboard entry points that make new users notice it.

## Acceptance criteria
- [ ] `docs/design/import.md`, mobile-first (375, 768, 1280), WCAG AA, 44 px tap targets, tables become card lists on phones.
- [ ] **Dashboard entry points:**
  - A prominent "Import your bank transactions" card on `/dashboard` for a space with no expenses and no income (new-user state). It is the first thing on the page, above the summary.
  - For a space that already has data: a smaller, persistent "Import from CSV" action in the dashboard header. It never disappears.
  - Links from the empty states of `/expenses` and `/income`.
  - Optional first-run banner after sign-up. Dismissible; the dismissal is remembered.
- [ ] **Flow screens:** 1) Upload (drag and drop plus file picker, "how to export from your bank" help, CSV only for now, privacy note: the file is processed in memory and never stored). 2) **AI consent step** (before the upload is sent): plain-language text that descriptions from the file are sent to an AI service (Anthropic) to read the layout and categorise, that account-like numbers are masked, that the file is not stored, and a required checkbox. **No column-mapping screen**: the AI reads the layout. 3) Analysing state with progress copy (reading the file, categorising, finding recurring payments). A "we couldn't read this file" error state with the reason and a retry, no manual mapping. 4) **Overview for approval:** totals (months covered, count and sum of expenses, count and sum of income), spending by category, detected recurring payments (proposed as contracts), detected income sources, rows needing attention (unknown category, possible duplicates, possible transfers between own accounts), a sample list with per-row include/exclude and category change. 5) Approve / Reject, with an Import button showing the exact numbers. 6) Done state with links to the new records.
- [ ] Copy that tells the user, on the overview and on the done state, that everything imported can be edited or deleted later.
- [ ] States: empty, error (unreadable file, wrong format, too large, no rows), partial (some rows skipped, with reasons), reject.

## Design notes
- Reject discards everything: nothing was saved before approval.
- Imported records are marked with a small "Imported" tag so users can find and review them.

## Handoff log

## Review
