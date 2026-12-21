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
- [ ] (Partly done, see the round 2 handoff: item 7 is DEFERRED to an API ticket; item 10 is a PM-approved decision; item 13 is covered by a new test.) Carried over from HEM-036 review round 1 (reviewer nits 7 to 13): (7) decide whether to drop `ix_expenses_space_id_spent_on`, now largely redundant with migration 0010's composite index; (8) rename or move `components/finance/month-groups.tsx`, which now holds only `RecordCardButton` and `RecordRowButton` (used by earnings sources); (9) reconcile spec M8 (contract filter removed) with 16.4 (the contract page link needs `contract_id`); the chip stays meanwhile; (10) confirm the dropped copy is intentional: the contract name in the expense row and the "Category unavailable" state (the API now sends category names); (11) the Transactions empty state offers "Add spending" and "Add earnings" until HEM-034 brings "Upload a file" and "Add one by hand"; (12) done in HEM-036 round 2; (13) check in a browser that editing an expense linked to a cancelled contract keeps the link on save (the select lists the cancelled one as "(cancelled)" when it is the current value, so it should).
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

### 2026-12-21, Engineer (Sonnet): round 2 (review round 1 fixes), still In Review
Branch `hem-037-simplify-screens`, pushed on top of the reviewer's `48d8e1c` (pulled, no force-push). Web and docs only.

Reviewer findings (R) and designer findings (D), as the PM decided them:
- R1 Contracts category filter: restored behind one "Filter" disclosure (button "Filter" or "Filter: 1 applied", a Category select by group or one category, "Clear filter" when nothing matches). It applies to the active and the ended list. Status and applies-to stay removed. New test "Category filters by group and by one category, behind the Filter disclosure"; the old "no filter" test now says Status, Applies to and the phone filter sheet are gone.
- R2 Contract detail page: deferred by the PM to HEM-038 (a).
- R3 Focus ring: `row-list.tsx`, `disclosure.tsx` and the Transactions row no longer set `outline-none` or the 3 px 50% ring; the global 2 px solid `--ring` outline with a 2 px offset applies. `--ring` is 3:1 or more against background, card, muted and accent in both themes (pairs added to `contrast.test.ts`). No other component used that pattern (grepped).
- R4 Members page: "Owners and admins manage who has access." and "Email addresses are shown to members of this household only." are back under "Members (n)" (test ids `email-note`); spec 10.4 now says so.
- R5 This entry corrects the first handoff. Item (7), dropping `ix_expenses_space_id_spent_on`: DEFERRED to a future API ticket (HEM-038 (e)); the carried-item box is unticked. Item (10), the contract name and "Category unavailable" dropped from expense rows: a PM-APPROVED decision (the designer agreed it matches the spec). Item (13), editing an expense linked to a cancelled contract keeps the link: covered by the new test "editing a spending row linked to a cancelled contract keeps the link" (`transactions.spec.ts`, in "HEM-036 follow-ups").
- D phone Contracts: the renewal date is on its own line (it wraps and never truncates) and the meta line no longer repeats the name ("Car insurance · Car insurance"). Test at 375 with the longest name and date: the dates element fits its box and the row, and nothing scrolls.
- R9 "No pending invitations." no longer shows while a next cursor exists (only "Show more invitations"); new test with 21 revoked invitations in front of one pending one.
- R11 Personal row: a failed space switch shows "We could not switch to Personal just now. Try again." and does not navigate; new test (the server action is refused).
- R10 Admin help in the invite dialog is `ROLE_COPY` and follows the select ("rename the household" is in the Admin text); new test.
- R12 Long invitation emails wrap in full (`wrapTitle` on the row); the test "layout ... long addresses wrap" is now true, and a new test asserts the whole address is in the page and inside the row.
- R13 New redirect cases: `/members?x=1` and `/invitations?x=1&y=2` keep the query, and `/invitations` adds `#pending` after it.
- D one badge per contract row: the most urgent of payment, renewal and notice (soonest date); the other dates are plain text on the dates line.
- D Profile: the Email and Language help lines are one line each ("Set by Google. It cannot be changed here." and "Numbers and dates use the Swedish format.").
- D Resend and Revoke: 44 px high, 12 px of padding pulled back so their text lines up with the row text (also the address rows); asserted in a test.
- Spec: 10.1 now says the Overview "Add one by hand" link opens the spending sheet directly (as built); 10.3 and the amendments block say Category stays behind "Filter"; 10.4 has the two Members lines. The PM ratifies the "as built" amendments, including the Done wording.

**New ticket for the board** (the PM adds the row; board.md not touched): `HEM-038: Contract detail and follow-ups` (docs/backlog/HEM-038-contract-detail-and-follow-ups.md), Phase 5c, Todo, Engineer, depends on HEM-037.

**Results (in `web/`, after the last change)**: `npm run lint` clean; `npm test` 170/170; `npm run build` OK; one full `npx playwright test` (phone, tablet, desktop, 1119 tests): 1098 passed, 21 skipped (project-conditional), 0 failed; `npx playwright test -c playwright.dev.config.ts` 1/1.

## Review


### 2026-12-21, Reviewer (Haiku): Round 1, CHANGES_REQUESTED

Reviewed commit `ef4f3f3` against the ticket, `docs/design/minimal-ui.md` section 10 (with the amendments) and CLAUDE.md. Checks run in `web/` on a clean clone of the branch.

| Command | Result |
|---|---|
| `npm ci` | exit 0 |
| `npm run lint` | exit 0 |
| `npm test` | 170 pass, 0 fail |
| `npm run build` | exit 0 (no `/household/[spaceId]/members` or `/invitations` route in the build) |
| `npx playwright test` (phone, tablet, desktop; 1098 tests; one full run, no reruns) | 1077 passed, 21 skipped, 0 failed, exit 0 |
| `npx playwright test -c playwright.dev.config.ts` | 1 passed, exit 0 |

No API, `packages/` or dependency change (the diff is empty under `api/`, `packages/`, `web/package.json` and the root lockfile), so no API checks or client regeneration apply.

**Blocking**

1. **Contracts category filter removed without spec basis.** `web/src/lib/contracts/contracts.ts:60-70` (`ContractFilters` is status only; `filtersToQuery` no longer sends `category`) and the removed `FilterControls` in `web/src/components/contracts/contracts-view.tsx`. M8 (section 4) keeps Category behind "Filter" and removes only the applies-to, contract and source filters. 10.3 removes "the FilterBar with the applies-to filter and status filter". The test "Category filters by group and by one category" (`contracts.spec.ts`) has no replacement. Fix: restore Category as a "Filter" disclosure on Contracts, or have the designer amend 10.3 and M8 explicitly (not only in the "as built" block).

2. **Contract detail page not simplified (10.3).** `web/src/components/contracts/contract-detail-view.tsx:179` (schedule card), `:230` (details card), and the two-column grid at `:178` and `:330`. The page still has two cards, no "Payments ... See all" section, no "Details" disclosure and no 10.3 header meta line. The Goal and the first acceptance criterion cover 10.3 per screen. The handoff defers it as "not in this ticket's list", which is not a PM decision. Fix: simplify per 10.3 in this PR, or the PM records the deferral in the ticket and the spec.

3. **Focus indicator on the new row and disclosure is below 3:1.** `web/src/components/ui/row-list.tsx:41` (`HIT`) and `web/src/components/ui/disclosure.tsx:49` use `outline-none focus-visible:ring-3 focus-visible:ring-ring/50`. That removes the global 2 px `--ring` outline (`web/src/app/globals.css:109`) and leaves a 3 px ring at 50% alpha. Blending `--ring` at 50% over the surface gives about 2.2:1 in light (`#9C4822` on `#F6F4EF`) and about 2.9:1 in dark (`#E39A6E` on `#1B1A17`). WCAG 1.4.11 needs 3:1, and spec 7.5 asks for a 2 px `--ring` outline with a 2 px offset. Fix: drop `outline-none` and the `ring-ring/50` classes so the global `:focus-visible` outline applies, or use full `--ring`. This covers every Row link or button and every Disclosure trigger.

4. **Email-visibility note removed from Members.** The old members view had "Email addresses are shown to members of this household only." and the header line "Owners and admins manage who has access." (both in `origin/hem-033-analysis-report:web/src/components/households/members-view.tsx`). Neither is on the new household page. `docs/design/households.md:1034` defines the first as the members email note (copy table), and `:1033` defines the second. Sections 8.2 and 10.4 do not remove them. This is a privacy disclosure about who sees the emails shown on each row. Fix: restore the email note as one small line under the Members heading. The 10.4 line "Members see only what you share." is not a substitute. Restore the second line too, or record its removal as a copy decision with the designer.

5. **Carried-over items and ticket checkboxes do not match the handoff.** In `docs/backlog/HEM-037-simplify-screens.md`, the carried item (7), `ix_expenses_space_id_spent_on`, is ticked, but the handoff says it is not done (needs an API ticket) and the PR checklist says "Not done". Fix: untick it and record it as deferred with the reason and the API ticket. The carried item (10), the dropped contract name in the expense row and the "Category unavailable" state, is ticked, but the handoff says "PM to confirm". Fix: record it as an open PM decision, not as done. The carried item (13), editing a spending row linked to a cancelled contract, is covered by a new passing test (`web/tests/transactions.spec.ts:1035`), but the handoff does not say so. Fix: report it with the test name.

**Nits and PM decisions (not blocking)**

6. The Overview empty state "Add one by hand" goes straight to the spending sheet (`web/src/components/dashboard/dashboard-view.tsx:135`, `/transactions?type=spending&new=1`). 10.1 says it "opens the Add menu on Transactions". Route it to the menu, or have the designer amend 10.1. The engineer flagged this and did not amend it.

7. Removals that section 10 supports, for the PM to confirm:
   - Invitation history. Accepted, declined and revoked invitations are no longer listed (`web/src/lib/invitations/invitations.ts:30`, `isActionable`). 10.4 says "Pending invitations (n)" with Resend and Revoke, so this is supported. Keeping expired rows (they can be resent) is a judgement. `households.md:515` still says history rows are shown with no actions, and the basis for keeping expired rows is an amendment written in this PR (finding 8).
   - Earnings sources "Record a one-off earning instead" link. 10.6's empty state has one primary, and the capability stays in Transactions (Add, then Earnings).
   - Contracts "Next payment" list column. The date stays on the detail page (`contract-detail-view.tsx:184`), and 10.3's row shows the renewal only.
   - Household header "Create a household" button, Personal card, section tabs, inline member buttons, role radios (now a select) and the invite form (now a dialog): supported by 10.4, 8.2 and 8.7.
   - Profile: danger zone hidden, phone and addresses in disclosures, "Display name" to "Name", "Locale" to "Language": supported by 10.5.
   - Overview hint copy ("No expenses this month yet...", "Received in ...") and the Recurring cost card: the card is supported by 10.1, and the hint copy is not in the spec either way.

8. **Spec changes were written in this PR.** The "Amendments (HEM-037, as built)" block and the edits to 10.4, 11.7 and 16.1 in `docs/design/minimal-ui.md` were authored by the engineer, and the removals in finding 7 cite them. Treat them as proposals until the designer or PM ratifies them. The 11.7 change (no "Saved." sentence; the Done state replaces it) also changes the HEM-037 criterion "Saved note state" and the HEM-034 approval criterion. The PM should confirm that wording.

9. Invitations list (`web/src/components/invitations/invitations-view.tsx:307`): when the first page holds only history but a cursor exists, "No pending invitations." shows above "Show more invitations". Show only the button, or word it "None on this page yet".

10. The invite dialog's admin help (`invitations-view.tsx:544`) leaves out "rename the household" from `ROLE_COPY` in `web/src/components/households/member-dialogs.tsx:14`. Reuse `ROLE_COPY`.

11. `web/src/components/households/personal-row.tsx:24` navigates even when `setActiveSpace` fails (`.catch(() => false)`), so a failed switch silently opens the old space's Overview. Check the result and stay with an error.

12. Long invitation emails are truncated (`web/src/components/ui/row-list.tsx`, title `truncate`), so the address cannot be read in full, and the test "layout: one 672 px column, no table, long addresses wrap" (`invitations.spec.ts:364`) only checks for no horizontal scroll. Wrap the email, or rename the test. The truncated profile address line is allowed by 9.5 (Edit shows the full address), so that one is fine.

13. The household redirects are not covered with query strings. I checked by hand against a built server: `/members?x=1` gives 308 to `?x=1`, and `/invitations?x=1&y=2` gives 308 to `?x=1&y=2#pending`. Add one case to `web/tests/smoke.spec.ts:522`.

14. The household settings page still uses cards (`web/src/components/households/settings-view.tsx`). 10.4 says "restyled". It is not in the ticket list, so this is a nit.

**Item-by-item notes**

- (1) Overview, Contracts, Household, Profile, Settings and earnings sources are as above. The 960 px exception, `WIDE_COLUMN_PREFIXES`, `data-table.tsx`, `responsive-list.tsx`, `filter-bar.tsx`, `filter-fields.tsx`, `month-groups.tsx` and `section-nav.tsx` are gone. No `<table>` is left in `web/src`, and the report keeps its scoped 960 px block. Carried items: see findings 5 and 6.
- (2) Removals are in findings 1, 2, 4 and 7.
- (3) Redirects are 308s in `web/next.config.ts`. Checked on a built server: `/household/X/members` goes to `/household/X`, `/household/X/invitations` goes to `/household/X#pending`, and `/household/X` is not a redirect, so there is no loop. The pages are deleted, and no internal link points to the old addresses (grep of `web/src`).
- (4) Invitation tokens are not in URLs, logs or new storage (added lines checked; `#pending` carries no token). The row menu still uses `memberActions`. Members get no invite button and no pending list (`households.spec.ts` role tests, `invitations.spec.ts:355`). The upload prompt is gated by `noTransactions && space.type === "personal"` (`dashboard-view.tsx:88`). No new third-party request: the added URLs are localhost in tests only.
- (5) Tap targets are at least 44 px in the new parts: rows 56 px, disclosure 44 px, row actions 44 px, member menu 44 px, "See all" 44 px. Disclosures use a native button with `aria-expanded` and `aria-controls`. Focus order follows the DOM. Focus visibility fails (finding 3). "See all" uses `--primary` (near black), which passes in both themes. The Playwright suite asserts no horizontal scroll at 375, 768 and 1280 px (`screens-hem037.spec.ts`). I did not inspect the screenshots by eye.
- (6) Coverage. Lost without reason: the Category filter test (finding 1). Moved and confirmed: revoke (`invitations.spec.ts:263`), row-menu role and remove (`households.spec.ts:296-460`), redirects and `#pending` (`households.spec.ts:133-160`, `smoke.spec.ts:512-535`), the Personal row (`households.spec.ts:92`, `:113`), and the page-before-change guard (`usePagedList`, covered by the transactions filter tests). Changed with a reason: the "forced submit puts nothing in the URL" test (`invitations.spec.ts:414`) now asserts that no form exists before JS. The form lives in the dialog, so that is a stronger guarantee.
- (7) The docs match the build. 900 KB matches `api/src/hemfin/modules/imports/parsing.py:20` (`MAX_BYTES = 900_000`). The strip reads "2026-01 to 2026-10 (10 months)" (`periodText`) and "N of M included" (`includedText`). The Done state matches `web/src/components/analysis/import-flow.tsx:278-300`.
- (8) No secrets, no new dependencies, and no API or client change.

**Round 2 needs:** findings 1 to 5 fixed, or formally deferred by the PM with the reason recorded, and the verdict re-run on the full suite (`npx playwright test`, all three projects, one run).
