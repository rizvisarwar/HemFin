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
- [ ] Tests are updated with no coverage lost without reason. Lint, unit tests, build and Playwright pass. Screenshots under `web/test-results/screenshots/hem037/`.

## Handoff log

## Review
