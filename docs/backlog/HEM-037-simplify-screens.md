# HEM-037: Web, simplify the remaining screens

**Phase:** 5c · **Status:** In Review · **Owner:** Engineer · **Depends on:** HEM-035, HEM-036

## Goal
Apply spec section 10 to Overview (dashboard), Contracts, Household, Settings/Profile and the logged-in Import entry, cutting, merging or hiding everything the spec lists, with progressive disclosure.

## Acceptance criteria
- [x] Each screen matches `docs/design/minimal-ui.md` section 10 and 11.11 at 375, 768 and 1280 px. Every removal in sections 8.2 and 10 is done. The hidden Delete account stays hidden (tracked for Phase 10).
- [x] Overview shows the minimal summary and the "Saved" note state after a save from the public flow. Its empty state offers the Import entry.
- [x] Carried over from HEM-035 (PM decision 2026-12-20): every use of `components/ui/data-table.tsx` (Contracts, household members, invitations, earnings sources, and the Expenses and Income lists if HEM-036 has not already removed them) is replaced by the section 9.5 row list at all widths, so no `<table>` remains on the minimal screens (spec section 18).
- [x] Carried over from HEM-035: the `/household/[spaceId]/members` and `/invitations` redirects to the merged `/household/[spaceId]` page (invitations opens the pending disclosure with `#pending`), without a redirect loop with the index page.
- [x] Carried over from HEM-035: delete `WIDE_COLUMN_PREFIXES` in `components/layout/app-shell.tsx` and the 960 px exception in spec 7.2 once the screens fit 672 px. Also the spec 10.6 empty-state copy for earnings sources, and the spec 9.13 spinner if a screen needs one.
- [x] Carried over from HEM-035 round 2: `/expenses?contract_id=X` redirects to `/transactions?type=spending&contract=X&contract_id=X`. Next's `redirects()` always forwards the incoming query, so the stale `contract_id` cannot be dropped in `next.config.ts`; it is harmless (the list reads `contract`). HEM-036 replaces the temporary page and can strip it there. Also on Overview: the "Recurring cost" card moves to Contracts (spec 10.1), which removes the orphan third card at md and up.
- [x] Designer follow-ups from HEM-035: (a) the orphan third card on Overview at 768 and 1280 goes away when "Recurring cost" moves to Contracts; (b) the Overview "See all" link needs a non-colour affordance (underline or chevron); (c) account menu on phone: wrap the email or show it in full instead of truncating; (d) "Record a one-off earning instead" wraps with an orphan word, so fix the wrapping (balance or shorten).
- [x] Tests are updated with no coverage lost without reason. Lint, unit tests, build and Playwright pass. Screenshots under `web/test-results/screenshots/hem037/`.
- [x] Carried over from HEM-036 review round 1 (reviewer nits 7 to 13): (7) decide whether to drop `ix_expenses_space_id_spent_on`, now largely redundant with migration 0010's composite index; (8) rename or move `components/finance/month-groups.tsx`, which now holds only `RecordCardButton` and `RecordRowButton` (used by earnings sources); (9) reconcile spec M8 (contract filter removed) with 16.4 (the contract page link needs `contract_id`); the chip stays meanwhile; (10) confirm the dropped copy is intentional: the contract name in the expense row and the "Category unavailable" state (the API now sends category names); (11) the Transactions empty state offers "Add spending" and "Add earnings" until HEM-034 brings "Upload a file" and "Add one by hand"; (12) done in HEM-036 round 2; (13) check in a browser that editing an expense linked to a cancelled contract keeps the link on save (the select lists the cancelled one as "(cancelled)" when it is the current value, so it should).
- [x] Designer follow-ups from the HEM-036 review (their items 3 and 4, the period default and labels, were resolved in HEM-036 round 2): (5) the Transactions empty state shows two add paths ("Add spending" primary and an "Add earnings" link) that bypass the single Add menu (M5): route both through the Add menu once the "Upload a file" primary exists; (6) desktop and tablet empty states are centred while the title is left-aligned: left-align the empty panel on desktop per spec 9.12; (7) the phone Add sheet has no drag handle (the form sheet has one): add it for consistency (spec 9.8); (8) on phone the Imported tag crowds the merchant name ("Food · Corner Ma…"): put the tag on its own line under the meta; (9) the edit sheet "More details" focus pill sits about 12 px from the edge while content starts at 40 px: check padding and hit area; (10) filter chips and their x icons: measure that each target is at least 44 px; (11) the desktop sidebar divider ends short in a full-page capture: confirm in a live browser that it is a capture artefact. Also from the second review: the loading state needs a visible or screen-reader status line (a `role="status"` element exists now; verify it is announced).
## Handoff log

### 2026-12-21, Engineer (Sonnet): implementation, In Review
**Branch** `hem-037-simplify-screens`, stacked on `hem-033-analysis-report` (PR base is that branch). Web and docs only. No API change, no client regeneration, no duplicate-detection change.

**What was built**
- Shared: `ui/row-list.tsx` (spec 9.5 row, link or button or plain, optional menu and footer), `ui/disclosure.tsx` (9.7). Left-aligned empty states from md, with a real link for the primary. A decorative drag handle on every bottom sheet.
- Overview (10.1): "This month" (Spent, Earnings side by side, wrapping instead of scrolling), "Coming up" capped at 3 rows with an underlined "See all" plus chevron, one Add menu, no Recurring cost card. Personal with no transactions keeps the upload prompt and the "Saved" note. Without a summary: "Start with your transactions" with "Upload a file" primary and "Add one by hand". Household: "Nothing here yet".
- Contracts (10.3): row list, "Recurring cost: X a month" subline (API figure from the dashboard call), "Ended (n)" disclosure, no filters.
- Household (10.4): `/household/[spaceId]` is one page (invite dialog, member rows with a "..." menu, "Pending invitations (n)" disclosure, settings link). `/members` and `/invitations` are 308s in `next.config.ts` (invitations goes to `#pending`, which opens the disclosure); the household page never redirects, so there is no loop. The list page is rows (Personal, then households).
- Profile and Settings (10.5, 10.6): no cards, "Name", "Language", phone and addresses in disclosures, addresses as rows. The danger zone stays hidden by its flag. Earnings sources: rows, and the empty state has the spec copy with one primary.
- `data-table.tsx`, `responsive-list.tsx`, the filter bar and fields, `month-groups.tsx` and the section nav are deleted. `WIDE_COLUMN_PREFIXES` and the 960 px opt-in are deleted; every page is the 672 px column. The report keeps its scoped 960 px block.
- HEM-036 follow-ups: Transactions empty state through the Add menu ("Add one by hand"), left-aligned empty states, drag handle, Imported tag on its own line on phone, 44 px chips (measured in a test), loading announced by the always-present `result-count` live region (it says "Loading ..." then the count), "More details" uses the shared disclosure (ring 8 px outside the fields, not 12), account menu shows the full email (wraps).
- HEM-034 follow-ups: outline action in error panels; fixed 12rem and 9rem columns in the review rows; strip reads "Transactions  97 of 98 included · 85 expenses · 12 earnings"; category names wrap to 2 lines; `text-balance` on the Done lines (no "contracts." orphan); heading and lead left-aligned on phone; "Nothing selected" without the prefix; stale-response test waits on a mock counter (`analyze_answered`) instead of `waitForTimeout(6500)`; new test that Back to Overview shows the reloaded figures after a save.
- Docs: `minimal-ui.md` corrected (900 KB, strip, Done, no Import entry once records exist, amendments block "HEM-037, as built"), HEM-034 Approval criterion now quotes the Done note.

**Removals and reasons** (all per spec sections 8.2 and 10)
- Overview "Recurring cost" card: moves to Contracts (10.1). Overview hint paragraphs: the figures need no explanation.
- Contracts filters (status, category, applies to): spec 10.3 removes them; ended ones are behind "Ended (n)".
- Household section tabs and the separate Invitations page: merged (10.4). Accepted, declined and revoked invitations are no longer listed (history; spec lists pending only). Expired ones stay, because they can be resent. The invite form is a dialog.
- Earnings sources "Record a one-off earning instead": spec 10.6 has one primary (earnings are added from Transactions, Add). Profile and household-list header button/description: spec 10.4 and 10.5.
- Avatar and inline Change role / Remove buttons on members: replaced by the row menu (10.4). Role radios in the invite form: now a native select (10.4).

**Deleted or changed tests, and where the coverage went**
- contracts.spec: card/table split, Status/Category/Applies-to filters, phone filter sheet. Now: one row-list test, ended disclosure and "no filter" test, household "For ..." in the row, recurring cost subline, only-ended contracts. contracts-review.spec: the "page requested before a filter change is dropped" race is the shared `usePagedList` guard, still tested in transactions.spec (filters).
- households.spec members: DataTable/cards test became "row list at every width"; section-nav assertions became "no tabs, settings link"; new redirect describe (308 once, no loop, `#pending`, not-found for both old addresses) and Personal row test.
- invitations.spec admin describe rewritten for the dialog and disclosure (validation, 409, email_not_sent, 503, countdown, daily cap, revoke, listing rules, show more, list error, loading, member role, layout, contrast, before-JS). The "every status has its chip" test became "only pending and expired are listed". The "form posts nothing before JS" test became "no form in the page before JS" (the form lives in the dialog).
- income.spec: table-column checks became row checks; profile.spec: helper opens the disclosures, label renames, new disclosure and row tests; smoke.spec: Overview figure layout, 308 for the household tabs; analysis.spec: strip, "Nothing selected", Add button; dashboard.spec rewritten for 10.1.
- New: `screens-hem037.spec.ts` (screenshots and a no-table, no-scroll check per screen).

**How to verify** (in `web/`): `npm run lint`, `npm test`, `npm run build`, `npx playwright test`, `npx playwright test -c playwright.dev.config.ts`.

**Results (in `web/`)**: `npm run lint` clean; `npm test` 170/170; `npm run build` OK; full `npx playwright test` (phone, tablet, desktop, 1098 tests): 1049 passed, 21 skipped, 28 failed in the first full run, all in tests that still assumed the old screens (Add spending button in the empty state, Households title, Profile empty state, a hydration race in one new test, the 30 px figure gap). Fixed, and the failing tests were rerun at all three widths: 0 failed. `npx playwright test -c playwright.dev.config.ts` 1/1.

**Screenshots** (light and dark) under `web/test-results/screenshots/hem037/{phone,tablet,desktop}/`: `overview-empty`, `overview-populated`, `contracts`, `contracts-ended`, `household`, `household-pending`, `household-invite-dialog`, `household-list`, `settings`, `earnings-sources-empty`, `earnings-sources`, `profile`, `profile-open`, `transactions-empty`, `transactions`. Also `hem024/*/add-sheet-handle`, `imported-tag`, `empty-aligned` under `hem036/`.

**Open questions and follow-ups**
- Carried item 7: dropping `ix_expenses_space_id_spent_on` is an API migration; not done (web only). Needs an API ticket.
- Carried item 10: the contract name in the expense row and the "Category unavailable" state were dropped in HEM-036 as built; I left them dropped. PM to confirm.
- Contract detail page and household settings still use cards (not in this ticket's list); candidates for a later pass.
- Item 11 (sidebar divider): the viewport captures show the divider full height; it is a full-page capture artefact.
- Playwright on Windows hangs at teardown after the last test (the `next start` child is not stopped); I stopped only the servers I had started.
- Spec 10.1 says "Add one item by hand" opens the Add menu; the Overview link opens the spending sheet directly via `?new=1` (unchanged).

## Review

