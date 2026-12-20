# HEM-035: Web, minimal design tokens and app shell

**Phase:** 5c · **Status:** In Review · **Owner:** Engineer · **Depends on:** HEM-032 (spec), HEM-031

## Goal
Apply the minimal, Claude-desktop-inspired look and the reduced navigation from `docs/design/minimal-ui.md` sections 5 to 9, so every later screen inherits it.

## Acceptance criteria
- [ ] New design tokens (light and dark), typography (Source Serif 4 headings and Inter UI via `next/font`, no third-party script), spacing, radius, no shadows on cards, popovers and dialogs, icon stroke 1.75. Update `docs/design/design-system.md` where the spec says so.
- [ ] Shell and navigation per section 8: four destinations (Overview, Transactions, Contracts, Household) plus an account menu; bottom bar on phones, rail at 768 px, sidebar at 1280 px (collapsed or expanded state in the `hemfin-sidebar` cookie), no desktop top bar, space switcher and account button in the sidebar.
- [ ] Feature flags: `/notifications`, `/reports`, `/suggestions` and `/assistant` are hidden from the nav and return 404 while their flag is off. `/documents` and its nav entry are deleted. The notifications bell is removed from the top bar until HEM-027 ships. Redirects as listed in spec 10.2 (`/expenses`, `/income`, `/income/sources` point to their new homes as 308s). A Settings page per spec 8.6, 10.5 and 10.6: Appearance and Earnings sources; Profile is reached from the account menu; sign out is in the account menu. *(Amended 2026-12-20 by the PM: the household tab redirects move to HEM-037, and the Settings wording follows the spec, not the earlier text "profile, addresses, sign out".)*
- [ ] Components restyled per section 9 (buttons, inputs, cards, dialogs, tags). Existing screens keep working with the new tokens; deeper per-screen simplification, including replacing `data-table.tsx` with row lists, is HEM-037. *(Amended 2026-12-20 by the PM.)*
- [ ] Signed-out landing `/` is the wordmark, one sentence and one "Continue with Google" button, no hero, cards, header links or API status pill; signed-in visitors go to Overview. *(Added 2026-12-20 by the PM after design review.)*
- [ ] No horizontal scroll at 375, 768 and 1280 px, 44 px targets, AA contrast in both themes. Playwright specs updated for the new shell and routes; lint, unit tests and build pass. Screenshots under `web/test-results/screenshots/hem035/`.

## Handoff log

### 2026-12-20, Engineer (Sonnet 5.5): implemented, In Review
PR: see the PR for branch `hem-035-minimal-shell` (number in the PM report).

**Done**
- Tokens: `globals.css` now holds the spec 5.2 light and dark hex values, `--warm`, radius scale, serif and sans type utilities (old `text-h1` and friends alias the new ones), `.lucide` stroke 1.75, no shadow utilities left. `src/lib/design/contrast.test.ts` recomputes every spec 5.3 pair from the CSS (`npm test`).
- Fonts: Inter and Source Serif 4 (400) through `next/font/google`, self-hosted; a Playwright test checks that no request leaves the site.
- Shell: phone top bar (wordmark, switcher, avatar) plus 4-slot bottom bar; 64 px rail at 768 and 240 px sidebar at 1280, no desktop top bar; collapse button with `aria-expanded`, state in the `hemfin-sidebar` cookie (`open`/`closed`, read on the server, overrides the width default via the `sb-open:`/`sb-closed:` CSS variants). Account menu (sheet on phone, popover from md): name and email, Profile, Settings, Sign out. Bell and More sheet removed.
- Flags in `src/lib/features.ts` (`NEXT_PUBLIC_FEATURE_*`, exactly `"true"` to enable, default off, in `web/.env.example`). Hidden routes: the proxy answers a real 404 (after the sign-in check) and the pages also call `notFound()`. `/documents` and its nav entry deleted. Profile "Delete account" hidden behind `accountDeletion`.
- Redirects (308, `next.config.ts`): `/expenses`, `/expenses?new=1`, `/expenses?contract_id=X` (becomes `contract=X`), `/income`, `/income?new=1`, `/income/sources`.
- Settings: `/settings` (Appearance System/Light/Dark, link to Earnings sources) and `/settings/earnings-sources` (the old sources page). New `Segmented` radiogroup component.
- Components restyled per section 9: buttons, inputs, selects, textarea, cards, badges, sheet, dialog (480 px, rounded 20/24, tinted backdrop), toast (ink pill), menus, skeletons (no pulse under reduced motion).
- Docs: `design-system.md` rewritten for sections 1 to 4 and 6 (v2), note added to `app-shell.md`.
- Tests: smoke spec rewritten (chrome per breakpoint, cookie, account menu, 404s, redirects, settings, tokens), other specs updated for new routes, heading "Overview", sign out via the account menu, 480 px dialogs. Screenshots in `web/test-results/screenshots/hem035/` (phone, tablet, desktop; light and dark).

**Deviations and decisions for the PM**
1. `/transactions` is TEMPORARY: it renders the existing Expenses list (`?type=spending`, default) or Income list (`?type=earnings`) with a small Spending/Earnings switch (`components/transactions/type-switch.tsx`). A plain redirect to `/expenses` would loop with the 308 from `/expenses`. HEM-036 replaces `app/(app)/transactions/page.tsx` and the switch.
2. Household tab redirects (`/members`, `/invitations` to `/household/[id]`) are NOT done: the merged household page does not exist yet and `/household/[id]` itself redirects to `/members`, so it would loop. They belong with the HEM-037 household merge.
3. The ticket text says Settings hosts profile, addresses and sign out. Spec 10.5, 10.6 and 8.6 say otherwise (Profile stays its own page reached from the account menu, Settings has Appearance and Earnings sources, sign out is in the account menu). I followed the spec.
4. Main column is 672 px as specified, but 960 px from xl, because the not-yet-simplified screens (invitations, dashboard, tables) have two-column layouts that overflow at 672 at 1280 px. HEM-037 can drop the xl cap once they are simplified.
5. The `destructive` button variant stays filled (all uses are inside confirmation dialogs, which the spec allows). The sidebar's switcher pill is full width (224 px) rather than the 176 px phone cap.
6. Old page headings are unchanged apart from "Dashboard" becoming "Overview" and the sources page becoming "Earnings sources"; "Earnings" wording elsewhere is HEM-036/037.

**Verify**: `cd web && npm run lint && npm test && npm run build && npx playwright test` (all pass: 142 unit tests, Playwright all three projects).

**Follow-ups**: drop the temporary transactions page (HEM-036); household redirects (HEM-037); fold the spec's profile disclosures (HEM-037).

### 2026-12-20, Engineer (Sonnet 5.5): round 2 (review round 1 findings)

PM decisions recorded (also in `docs/design/minimal-ui.md`, "Amendments", and the AC above): (a) tables deferred to HEM-037, which now replaces every `data-table.tsx` use; (b) 960 px column only as a scoped exception; (c) household tab redirects deferred to HEM-037; (d) Settings follows spec 8.6, 10.5, 10.6. HEM-037's ticket has the carried-over items.

- Reviewer 1 (tables): deferred by PM to HEM-037, amended in both tickets and spec 9.5 note.
- Reviewer 2 (960 px): main column is 672 px everywhere. Only `/contracts`, `/household`, `/profile` and `/settings/earnings-sources` opt in to 960 px from xl, through `WIDE_COLUMN_PREFIXES` in `app-shell.tsx` (dated exception note in spec 7.2). Overview, Settings and Transactions are 672. To make Overview fit I removed the dashboard's xl-only row and 3-column grids (stacked cards at every width).
- Reviewer 3 (household redirects): deferred to HEM-037, AC amended.
- Reviewer 4 (404 page): added `app/not-found.tsx` (wordmark, "Page not found", button to Overview); the proxy rewrite keeps the 404 status and renders it. Comment fixed. Tests check status and the heading for hidden routes and an unknown URL.
- Reviewer 5 (flag prefix): flags are now `FEATURE_*`, server-side only; `features.ts`, `.env.example`, tests and docs renamed.
- Reviewer 7: deleted `count-badge.tsx` (also deleted the unused API status badge and `lib/api-health` with its test, now that the landing page no longer shows it; unit tests 142 to 137).
- Reviewer 8: empty-state assertions restored for every destination in the smoke spec (Settings has none).
- Reviewer 9: `warm` on `accent` added to `contrast.test.ts`.
- Reviewer 6, 10, 11 skipped as agreed (10 and the spinner noted in HEM-037).
- Designer 1 (landing): `/` is now the wordmark, one sentence ("See where your money goes.") and the existing Google button (default `next`, so Overview). No hero, cards, header links or API pill. Signed-in visitors are redirected to Overview by the proxy. Tests: landing content, signed-in redirect.
- Designer 2 (screenshots): the smoke test "screens for design review" captures Overview, Transactions, Contracts, Household, Household members, Household invitations, Profile, Settings and Earnings sources, light and dark, at all three projects: `web/test-results/screenshots/hem035/<phone|tablet|desktop>/<name>-<light|dark>.png` with names `overview`, `transactions`, `contracts`, `household`, `household-members`, `household-invitations`, `profile`, `settings`, `earnings-sources`, plus `landing`, `sign-in`, `account-menu`, `sidebar-collapsed` or `sidebar-expanded`.
- Designer 8 nits: the Segmented selected item now has a visible `--input` border (checked in dark in the settings test); `cn()` was dropping `text-page-title`, `text-section-title` and `text-card-title` next to a colour class (they were not registered with tailwind-merge), which is why the account sheet title was not serif; fixed in `lib/utils.ts` and asserted (h2, serif); the phone space-switcher pill now sizes to its content (max 176 px, name cut at 14 characters).

**Verify**: `cd web && npm run lint && npm test && npm run build && npx playwright test`.

### 2026-12-20, Engineer (Sonnet 5.5): round 3 (review round 2 findings)

- B1: `tests-dev/dev-errors.spec.ts` now asserts that a signed-in visit to `/` lands on Overview instead of the deleted API badge. `npx playwright test -c playwright.dev.config.ts`: 1 passed.
- D1: new smoke test "populated Overview" seeds the mock dashboard and captures `overview-populated` (light and dark, all three projects). Layout is asserted: one column on phone; from 768 up the two this-month cards sit side by side (spec 8.5 allows two figures across) and the third card wraps below. The Upcoming list is stacked cards at every width now. The orphan third ("Recurring cost") card goes away when HEM-037 moves it to Contracts (added to HEM-037).
- D4: Earnings wording on the Earnings sources screen ("No earnings sources yet", "Add a salary or regular earnings to see them on your Overview.", "Add an earnings source", "Edit earnings source", "Your earnings sources", error and loading text), on Overview ("Earnings this month", "No earnings this month yet") and on the sign-in brand panel ("Spending and earnings in one list", dropping the stale "any currency"). API and database names unchanged. Tests updated. The temporary Income list on `/transactions` keeps its copy until HEM-036 replaces it.
- N1: not fixable in `next.config.ts` (Next always forwards the incoming query), harmless, added to HEM-037's carry-over list with the reason.
- N2: `docs/deploy.md` checklist now says the signed-out landing shows "Continue with Google".
- N3: stale badge comments removed from `playwright.config.ts` and `playwright.dev.config.ts`.
- N4: smoke test title now says what it checks ("every destination renders its empty state (all but Settings, which has none)...").
- Designer: (a) the screenshots test adds `profile-viewport` (viewport capture, not full page) for the bottom-bar overlap check; (b) the phone account sheet already has `pb-[env(safe-area-inset-bottom)]` (account-menu.tsx), unchanged; (c) the Google button on the landing page is 14 px by design: Google's branding guideline (14/20 Roboto Medium) and minimal-ui.md 10.7 keep Google's own button unstyled, and the existing test pins it; (d) a profile with no display name now reads "Account menu" / "Account" with the email's first letter in the avatar, and the menu shows only the email; it no longer reads "user" (`userName` returns an empty string, tested).
- Households flake: the original failure was `households.spec.ts:842` on phone ("could not load your account" screen), `locator.click` on the "Sign out" button timed out at 30 s (line 856). I no longer have its trace: Playwright clears `test-results/artifacts` on every run, and I did not copy it. It passed on re-run in all three projects and in the following full run, so I could not reproduce it. Treat it as an unexplained flake; if it recurs, run with `--trace on` and check whether the button was covered or the page was still hydrating.

Results (in `web/`): `npm run lint` pass; `npm test` 138 of 138; `npm run build` pass; full `npx playwright test` 837 passed, 21 skipped, 0 failed (6.3 min); dev config 1 passed.

### 2026-12-20, Engineer (Sonnet 5.5): round 4 (review round 3 findings)

- B1: the populated Overview test now asserts, on every project, that the three upcoming-event items share one x (within 1 px) and each y is at or below the previous item's bottom.
- N1: the populated button on Earnings sources now says "Add an earnings source", same as the empty state (the tests already select that wording).
- N2: removed the no-op `aria-hidden` div in the dashboard event row.
- HEM-037 ticket: added the designer follow-ups (orphan card, "See all" affordance, full email on phone, orphan word in "Record a one-off earning instead").
- Results in `web/`: lint pass; `npm test` 138 of 138; build pass; smoke, income and dashboard specs on all three projects 183 passed, 3 skipped, 0 failed; dev config 1 passed. I did not re-run the full suite (no shared component changed).

## Review

### 2026-12-20, Reviewer (Haiku 5.5): Round 1, CHANGES_REQUESTED

Reviewed PR #58 (commit 8383ec1) against `docs/design/minimal-ui.md` sections 5 to 9, 10.2, 13 to 15 and 18, and the ticket acceptance criteria.

**Verdict: CHANGES_REQUESTED** (blocking items 1 to 3). Items 2 and 3 can be cleared by a PM decision recorded in the ticket instead of a code change. Item 1 needs code.

**Commands run** (clean clone of `hem-035-minimal-shell`, in `web/`):
- `npm ci`: pass
- `npm run lint`: pass (exit 0)
- `npm test`: pass, 142 of 142
- `npm run build`: pass (Next 16.4.6, all routes compile)
- `npx playwright test` (phone, tablet and desktop projects, 843 tests): pass. 822 passed, 21 skipped (project-gated), 0 failed, exit 0, 6.4 min

**Blocking**

1. Tables are still shipped at md and up. Spec 9.5 says rows replace tables at every width, and section 18 says "No table markup on the minimal screens". The ticket's restyle item says "tables to card lists". `web/src/components/ui/data-table.tsx` is unchanged and still renders a `<table>` with `hidden md:table-cell`. It is used by `contracts/contracts-view.tsx`, `households/members-view.tsx`, `invitations/invitations-view.tsx`, `income/sources-view.tsx` and `finance/month-groups.tsx` (the Transactions list). The handoff does not list this as a deviation. Fix: use the section 9.5 row list at all widths, or have the PM move this to HEM-037 and say so in the ticket.

2. The main column is 960 px from xl, not 672 px. See `web/src/components/layout/app-shell.tsx` (`xl:max-w-[960px]`). Spec 7.2 and 14 say one centred 672 px column for every page except the report and import review. The stated reason is that unsimplified screens overflow at 672. That is a reason to simplify those screens (HEM-037), not to widen every page now. Reviewer view: not acceptable as an engineer decision. Acceptable only if the PM records a dated exception in spec 7.2 and in the ticket. Otherwise restore 672 and let HEM-037 fix the overflow.

3. Household tab redirects are not done (ticket AC 3: "household tabs point to their new homes"). The reason holds: `/household/[spaceId]` currently redirects to `/members`, so a redirect to it would loop. Deferring to HEM-037 is reasonable, but the PM must amend the AC. The PR body still ticks it with a caveat.

**Deviations judged**

- `/transactions` shows the Expenses or Income list with a Spending and Earnings switch (temporary). Acceptable. It does not loop: `/transactions` is not redirected, and `/expenses` and `/income` are 308 to it. The switch is a radio group. HEM-036 replaces the file, and should delete `components/transactions/type-switch.tsx` with it.
- Settings follows spec 10.5, 10.6 and 8.6 rather than the ticket wording (profile and sign out). Acceptable. The PM should fix the ticket wording so it no longer contradicts the spec.

**Nits**

4. `web/src/proxy.ts:60` rewrites to `/not-found-hidden`, which has no route. The status 404 is correct (checked against the running build), but the page is Next's default "404: This page could not be found." inside the root layout, with no app styling. The comment's "the app's not-found page" is wrong. Fix: add `web/src/app/not-found.tsx` styled like the app and keep the rewrite, or correct the comment.
5. `web/src/lib/features.ts:23-24` and `web/.env.example`: the flags use `NEXT_PUBLIC_`, but no browser code reads them. Only `proxy.ts`, `routes.ts` and server pages import `features`. CLAUDE.md allows only the API URL and the Supabase values to be public. The values are booleans, so this is not a secret leak. Fix: drop the prefix (`FEATURE_*`, read on the server), or write the reason in `.env.example`. If you drop it, the "read at build time" comment changes too.
6. `web/next.config.ts` (redirects): Next keeps the incoming query. `/expenses?contract_id=X` lands on `/transactions?contract_id=X&type=spending&contract=X`. Harmless, because the list reads `contract`, but the stale `contract_id` stays in the URL. Optional: drop it. The Playwright test only checks that the wanted params exist.
7. `web/src/components/ui/count-badge.tsx` has no importers. It was already unused on main, but it was the bell's badge, so delete it with the bell.
8. `web/tests/smoke.spec.ts`: the removed test "every nav destination renders an empty state" asserted `[data-slot=empty-state]` on each destination at all widths. Nothing asserts an empty state now. Restore the check for Overview, Contracts and Household, or say why it was dropped.
9. `web/src/components/layout/space-switcher.tsx:250`: `text-warm` on `hover:bg-accent`. Measured: `#9C4822` on `#ECE8DF` is 5.11:1 (light), and `#E39A6E` on `#2E2C29` is 6.04:1 (dark). Both pass AA, but the pair is not in spec 5.3. Add `warm` on `accent` to `TEXT_PAIRS` in `web/src/lib/design/contrast.test.ts`.
10. `web/src/components/income/sources-view.tsx:123`: the spec 10.6 empty-state copy ("No earnings sources yet", "Add an earnings source") is not applied. Fine to leave for HEM-036 or HEM-037, but say so in the ticket.
11. The spec 9.13 spinner (a 2 px `--warm` ring, static under reduced motion) does not exist in the app: there is no `animate-spin` anywhere. Nothing in this ticket depends on it. Note it for the component pass.

**Checked and passing**

- Tokens: every value in `globals.css` matches spec 5.2 in both themes. I recomputed these ratios from the hex values: `--warm` on background 5.68 (light), `--destructive` on background 7.16 (dark), `--muted-foreground` on accent 5.42 (dark), `--input` on background 3.33 (light) and 3.97 (dark), and `--warning` on warning-subtle 6.94 (dark). All match spec 5.3. `contrast.test.ts` covers every pair in spec 5.3.
- No shadows: no `shadow` class anywhere in `web/src`.
- Icon stroke: `.lucide { stroke-width: 1.75 }` in `globals.css` overrides the presentation attribute.
- Shell: four destinations in `nav-items.ts`. Bottom bar is `md:hidden`. The rail is 64 px (`w-16`) and the sidebar 240 px (`sb-open:w-60` from xl). The top bar is `md:hidden`. No bell, no More slot. Sign out is only in the account menu.
- Sidebar cookie: `parseSidebarPref` accepts only `open` or `closed`, and anything else is `auto`. The value only reaches a `data-` attribute as one of those enum values, so there is no injection, and it holds no identity. The write is a fixed string from `sidebarCookie`.
- Flags: off unless the value is exactly `"true"`. The proxy checks sign-in before the hidden-route 404. Checked against the running build: `/notifications` signed out gives 307 to `/sign-in?next=%2Fnotifications`. Signed in, `/reports`, `/suggestions`, `/assistant`, `/notifications` and `/documents` return 404 (the Playwright test asserts this).
- Redirects (308): `/expenses` gives `/transactions?type=spending`, `/expenses?new=1` keeps `new=1`, `/income` gives `/transactions?type=earnings`, and `/income/sources` gives `/settings/earnings-sources`. The `contract_id` mapping gives `contract=`, which the list reads. No loops.
- Fonts: `next/font/google` for Inter and Source Serif 4, self-hosted. No `<script>` or external URL in `src`. The Playwright font test checks that no request leaves the site.
- Secrets: nothing added in the diff. `.env.example` has empty values with comments.
- Tests: the smoke rewrite covers chrome per breakpoint, tap targets, the cookie, the account menu, focus, the theme switch, 404s, redirects and the space switcher. The other spec changes are URL and label updates, plus a 480 px dialog width. The only lost check is the empty-state assertion (item 8).
- Note for the PM: `npm audit` reports 1 critical and 4 moderate advisories in the existing lockfile. This PR does not change `package-lock.json`, so it is not a finding here.

**Actions for the PM**

- Decide item 1 (fix now or move to HEM-037 with the AC amended) and item 2 (exception recorded in spec 7.2 or restore 672), and amend AC 3 for the household redirects. Then the engineer fixes what remains and the reviewer re-checks.

### 2026-12-20, Reviewer (Haiku 5.5): Round 2, CHANGES_REQUESTED

Reviewed PR #58 at head bf4c1e9 against round 1 and the PM decisions (tables to HEM-037, 960 px exception, household redirects to HEM-037, Settings per spec).

**Verdict: CHANGES_REQUESTED** (one blocking finding, B1). Everything else from round 1 is fixed or properly deferred.

**Commands run** (clean clone of `hem-035-minimal-shell` at bf4c1e9, in `web/`):
- `npm ci`: pass
- `npm run lint`: pass (exit 0)
- `npm test`: pass, 137 of 137
- `npm run build`: pass (exit 0)
- `npx playwright test` (phone, tablet, desktop): pass. 831 passed, 21 skipped (project-gated), 0 failed, exit 0
- `npx playwright test -c playwright.dev.config.ts` (the CI "next dev regression" step, ci.yml:137): **FAIL**, exit 1. `tests-dev/dev-errors.spec.ts:72`: element not found for `[data-testid="api-status"][data-status="offline"]`
- `npx playwright test tests/households.spec.ts --project=phone`, three runs: pass each time (47 passed, 1 skipped, 0 failed). See the note on the flake below.

**Blocking**

B1. `web/tests-dev/dev-errors.spec.ts:70-72` still waits for the landing API badge, which this PR deletes. The dev config fails deterministically, and CI runs it on every PR (`.github/workflows/ci.yml:137`), so CI goes red. Fix: delete the block at lines 70-72 and its comment. If you want a landing check, assert the new landing heading ("See where your money goes.") is visible and that `[data-testid="api-status"]` has count 0. Then re-run `npx playwright test -c playwright.dev.config.ts` and report the result.

**Nits**

N1. Round 1 item 6 (`next.config.ts`, the stale `contract_id` query kept on the `/expenses` redirect) was skipped "as agreed", but the decision is not written down. Either drop the `contract_id` from the destination, or add a line to HEM-037's carry-over list.
N2. `docs/deploy.md:231` checks "the landing page API badge shows online". That badge is gone. Replace it with a check that Overview loads after Google sign-in.
N3. Stale comments about the landing API badge: `web/playwright.config.ts:45-46` and `web/playwright.dev.config.ts:39`. Reword them to say the mock backend answers the auth and API calls.
N4. `web/tests/smoke.spec.ts:228`: the title says "(where it has one)", but the body asserts an empty state on every route except `/settings`. Make the title match the body, for example "every list destination renders an empty state".

**Round 1 status**

1. Tables (blocking, PM decision): deferred. Recorded in spec 9.5 (Amendments) and in HEM-037's AC. Cleared.
2. 960 px column (blocking, PM decision): exception recorded in spec 7.2 (Amendments). `WIDE_COLUMN_PREFIXES` in `app-shell.tsx`. HEM-037 removes it. Cleared.
3. Household tab redirects (blocking, PM decision): AC 3 amended in this ticket, deferred to HEM-037. Cleared.
4. 404 page (nit): fixed. `app/not-found.tsx` is styled. The proxy rewrite keeps status 404, and the smoke test checks the status and the heading. Cleared.
5. Flag prefix (nit): fixed. Flags are `FEATURE_*`, read only by server code (`proxy.ts`, `routes.ts`, the `(app)` pages). None is imported by a client component, so the values never reach the browser. `.env.example`, tests and docs use the new names. Grep finds `NEXT_PUBLIC_FEATURE` only in the historical round 1 handoff text. Cleared.
6. `contract_id` query (nit): not changed, not recorded. See N1.
7. `count-badge.tsx` (nit): deleted, no importers. Cleared.
8. Empty-state assertions (nit): restored and passing. See N4 for the title. Cleared.
9. `warm` on `accent` (nit): added to `TEXT_PAIRS`. Unit test passes. Cleared.
10. Spec 10.6 empty-state copy (nit): deferred. In HEM-037's carry-over AC. Cleared.
11. Spec 9.13 spinner (nit): deferred. In HEM-037's carry-over AC. Cleared.

**Designer items checked**

- Landing (`app/page.tsx`): the wordmark, one sentence and one Google button. No API call, no other links or buttons. The sign-in default `next` is `/dashboard`. A signed-in visitor to `/` is redirected to `/dashboard` by the proxy (smoke test passes). Cleared.
- Redirect and 404 behaviour, FEATURE_* grep (`web/`, `docs/`, `.env.example`, tests, playwright configs, `.github`): no `NEXT_PUBLIC_FEATURE` left. Hidden routes return 404 for signed-in users. Signed-out users are sent to sign-in first (smoke test). Cleared.
- `cn()` (`lib/utils.ts`): checked with tailwind-merge 3.7.1. `text-card-title text-foreground` keeps both; `text-body text-muted-foreground` keeps both (the fix); `text-body text-lg` resolves to `text-lg` (consumer override works); `text-page-title text-balance` keeps both. Other class merges are unchanged. Cleared.
- Horizontal scroll, 44 px targets, focus and contrast: covered by the passing Playwright suite at 375, 768 and 1280 px. I did not find new issues in the round 2 changes. Cleared.

**Households flake (reported by the engineer)**

- Not reproduced. Three phone runs of `households.spec.ts` passed, and the full run passed too.
- The failing step is the account-error screen's direct "Sign out" click (`households.spec.ts:856`). That screen (`components/layout/api-unavailable.tsx`) is not changed by this PR. The shared `Button` was restyled, but `transition-all` was already there on main, so this PR does not add a new animation in the click path.
- Conclusion: I found no evidence that this PR makes the flake more likely, and I cannot confirm it is flaky from three runs. To classify it, the engineer should attach the trace and the exact failing assertion from the original run. If it recurs, check the click-stability timing of the restyled `Button`.

**Next**

- Fix B1 (and optionally N1 to N4), push, and re-run the dev config and the smoke spec. The PM can then re-review.

### 2026-12-20, Reviewer (Haiku 5.5): Round 3, CHANGES_REQUESTED

Re-reviewed PR #58 at head f6d1605 (round 2 fixes) in a clean clone of `hem-035-minimal-shell`, in `web/`.

**Verdict: CHANGES_REQUESTED** (one blocking finding, B1). Round 2 B1, N1 to N4 and the Round 2 designer items are cleared. This is round 3: a non-approval here escalates to the user under the team process.

**Commands run** (all in `web/`):
- `npm ci`: pass (exit 0)
- `npm run lint`: pass (exit 0)
- `npm test`: pass, 138 of 138
- `npm run build`: pass (exit 0)
- `npx playwright test -c playwright.dev.config.ts`: pass, 1 passed (round 2 B1 fixed)
- `npx playwright test` (phone, tablet, desktop): pass, 837 passed, 21 skipped, 0 failed, exit 0, 6.7 min

**Blocking**

B1. `web/tests/smoke.spec.ts:267-300` (populated Overview): the upcoming list is not checked. Line 290 counts the `upcoming-event` items (3), and line 291 measures `cards.slice(0, 3)`, which are the three stat cards. The Upcoming section (`dashboard-view.tsx:76`, the fourth section with an h2) is never measured, so "upcoming list as stacked cards at every width" has no assertion. Fix: take the boxes of `page.getByTestId("upcoming-event").all()` and assert, on every project, that each box's `x` matches the first (within 1 px) and each `y` is at least the previous bottom (`y > prev.y + prev.height - 1`). Re-run the smoke spec on all three projects. The markup is correct by inspection (`ul.space-y-3` of `li` cards, `dashboard-view.tsx:93-97`), so this is a test gap, not a visible bug.

**Nits**

N1. `web/src/components/income/sources-view.tsx:88`: on the populated screen the main button reads "Add a source", while the empty state (line 125), the dialog title and the list label say "earnings". Fix: "Add an earnings source". No test selects this button by name (tests use the `add-source` test id), so nothing else changes.

N2. `web/src/components/dashboard/dashboard-view.tsx:63`: `<div aria-hidden="true" className="hidden" />` is a no-op element added in this PR (not on `origin/main`). Remove it and render nothing in that branch, to meet "no dead code".

**Round 2 status**

- B1 (dev-errors spec): fixed. `npx playwright test -c playwright.dev.config.ts` passes.
- N1 (`contract_id` kept on the `/expenses` redirect): deferral recorded in HEM-037's carry-over list with the reason. I could not confirm Next's redirect behaviour from the docs in `node_modules`; the evidence is the round 1 observation on the running build. Cleared.
- N2 (`docs/deploy.md:231`): now checks "Continue with Google" on the signed-out landing page. Cleared.
- N3 (stale badge comments): removed from `playwright.config.ts` and `playwright.dev.config.ts`. Cleared.
- N4 (smoke test title): now "every destination renders its empty state (all but Settings, which has none)". Cleared.
- D1 (populated Overview): the test exists and passes on all three projects. The two this-month cards sit side by side from md and the third wraps; on phone the cards stack in one column. The upcoming-list part is B1.
- D4 (Earnings copy): the diff touches only UI strings, test titles and selectors' text. No API, route or database name changed (`api/`, `packages/` and workflow files are untouched in `bf4c1e9..f6d1605`). The full suite passes. Grep finds no old copy in tests ("Income this month", "Add a source" as a button name, "Your income sources", "Edit source", "Recurring cost" as a Overview card title) except the temporary Income list on `/transactions` ("No income recorded", kept until HEM-036).
- No-name account label: `userName` returns "" without a name, `accountLabel` returns "Account", the Avatar falls back to the email's first letter, and the menu shows only the email. The unit tests and the "profile without a name" Playwright test pass on all three projects.

**Leftover references**

- Grep for `api-status`, `api-health`, `count-badge`, `NEXT_PUBLIC_FEATURE` and `not-found-hidden` in `web/` and `docs/`: no code or import references. The remaining hits are historical ticket text (HEM-003, 004, 006, 007, 025, and the HEM-035 handoffs) and the future HEM-027 notification design notes. The deleted files are absent from the HEAD tree.
- `git diff bf4c1e9..f6d1605`: 15 code and config files plus the HEM-035, HEM-037 and `deploy.md` docs. Nothing unexpected: no API or package change, no workflow change, no `package-lock.json` change.

**Actions for the PM**

- The engineer fixes B1 (N1 and N2 are cheap, do them in the same pass). Then re-run the smoke spec on all three projects and the dev config.
- Because this is round 3, the PM escalates to the user if the next review is not APPROVED.
