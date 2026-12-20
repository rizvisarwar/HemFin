# HEM-037: Web, simplify the remaining screens

**Phase:** 5c · **Status:** Todo · **Owner:** Engineer · **Depends on:** HEM-035, HEM-036

## Goal
Apply spec section 10 to Overview (dashboard), Contracts, Household, Settings/Profile and the logged-in Import entry, cutting, merging or hiding everything the spec lists, with progressive disclosure.

## Acceptance criteria
- [ ] Each screen matches `docs/design/minimal-ui.md` section 10 and 11.11 at 375, 768 and 1280 px. Every removal in sections 8.2 and 10 is done. The hidden Delete account stays hidden (tracked for Phase 10).
- [ ] Overview shows the minimal summary and the "Saved" note state after a save from the public flow. Its empty state offers the Import entry.
- [ ] Carried over from HEM-035 (PM decision 2026-12-20): every use of `components/ui/data-table.tsx` (Contracts, household members, invitations, earnings sources, and the Expenses and Income lists if HEM-036 has not already removed them) is replaced by the section 9.5 row list at all widths, so no `<table>` remains on the minimal screens (spec section 18).
- [ ] Carried over from HEM-035: the `/household/[spaceId]/members` and `/invitations` redirects to the merged `/household/[spaceId]` page (invitations opens the pending disclosure with `#pending`), without a redirect loop with the index page.
- [ ] Carried over from HEM-035: delete `WIDE_COLUMN_PREFIXES` in `components/layout/app-shell.tsx` and the 960 px exception in spec 7.2 once the screens fit 672 px. Also the spec 10.6 empty-state copy for earnings sources, and the spec 9.13 spinner if a screen needs one.
- [ ] Carried over from HEM-035 round 2: `/expenses?contract_id=X` redirects to `/transactions?type=spending&contract=X&contract_id=X`. Next's `redirects()` always forwards the incoming query, so the stale `contract_id` cannot be dropped in `next.config.ts`; it is harmless (the list reads `contract`). HEM-036 replaces the temporary page and can strip it there. Also on Overview: the "Recurring cost" card moves to Contracts (spec 10.1), which removes the orphan third card at md and up.
- [ ] Designer follow-ups from HEM-035: (a) the orphan third card on Overview at 768 and 1280 goes away when "Recurring cost" moves to Contracts; (b) the Overview "See all" link needs a non-colour affordance (underline or chevron); (c) account menu on phone: wrap the email or show it in full instead of truncating; (d) "Record a one-off earning instead" wraps with an orphan word, so fix the wrapping (balance or shorten).
- [ ] Tests are updated with no coverage lost without reason. Lint, unit tests, build and Playwright pass. Screenshots under `web/test-results/screenshots/hem037/`.
- [ ] Carried over from HEM-036 review round 1 (reviewer nits 7 to 13): (7) decide whether to drop `ix_expenses_space_id_spent_on`, now largely redundant with migration 0010's composite index; (8) rename or move `components/finance/month-groups.tsx`, which now holds only `RecordCardButton` and `RecordRowButton` (used by earnings sources); (9) reconcile spec M8 (contract filter removed) with 16.4 (the contract page link needs `contract_id`); the chip stays meanwhile; (10) confirm the dropped copy is intentional: the contract name in the expense row and the "Category unavailable" state (the API now sends category names); (11) the Transactions empty state offers "Add spending" and "Add earnings" until HEM-034 brings "Upload a file" and "Add one by hand"; (12) done in HEM-036 round 2; (13) check in a browser that editing an expense linked to a cancelled contract keeps the link on save (the select lists the cancelled one as "(cancelled)" when it is the current value, so it should).
- [ ] Designer follow-ups 3 to 11 from the HEM-036 review: not present in the ticket or the PR thread when the engineer worked on round 2. The PM adds them here.
## Handoff log

## Review

