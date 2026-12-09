# HEM-028: Design spec, bank CSV import

**Phase:** 5b (Quick start import) · **Status:** In Review · **Owner:** Designer · **Depends on:** HEM-017 (core finance spec)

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

### 2026-12-09 · Designer (Haiku 5.5)
**Done**
- `docs/design/import.md`: the full spec. Entry points (3.1 new-user card, 3.2 header action, 3.3 dismissible banner, 3.4 empty-state links). Flow screens: choose file (5.1), AI consent with the required checkbox (5.2), reading state (5.3), overview for approval with totals, categories, proposals, attention, skipped rows, sample list and approve bar (5.4), reject (5.5), done (5.6). Every state in section 7 and the error copy in section 6.
- No column-mapping screen anywhere. Each screen has wireframes at 375 and 1280 px, plus 768 for the overview. Tap targets 44 px. WCAG AA, focus, live regions and reduced motion in section 12.
- The "Imported" tag (`ImportedBadge`, outline Badge with icon) is specified for expense and income rows, the edit dialog, and an imported-only filter (8.1, 8.2).
- The overview and the done state say records can be edited or deleted later.
- Section 14 lists the small changes to `finance.md` (5.1, 6.1, 7.1, 7.2) and `app-shell.md` (6) that HEM-030 must apply.

**Left**
- Nothing for design on this ticket. Components in section 10.2 are not built here (Q11).
- The consent text (5.2) is marked DRAFT and needs PM and legal review (Q14).

**Open questions for the PM** (section 15, Q1 to Q16). The ones that block HEM-029 or HEM-030:
- Q1: the reading status lines are timed, not real progress, because the analyse call returns once.
- Q2: the Import button shows counts, and totals cover the whole file. A selected-rows total needs an API preview or a conflict with finance F10.
- Q5 and Q12: the API needs `has_expenses_or_income` on the dashboard and `import_id` in the analyse response.
- Q13 and Q16: `row_number` on skipped rows, and masking of `original_description` in the response.
- Q4: should Import sit in the More sheet?

**How to verify**
- Read `docs/design/import.md` section 16 (acceptance check) against the ticket's acceptance criteria.
- Docs only. No code changed, so `npm run lint` and `npm run build` are not affected.

## Review
