# HEM-035: Web, minimal design tokens and app shell

**Phase:** 5c · **Status:** In Review · **Owner:** Engineer · **Depends on:** HEM-032 (spec), HEM-031

## Goal
Apply the minimal, Claude-desktop-inspired look and the reduced navigation from `docs/design/minimal-ui.md` sections 5 to 9, so every later screen inherits it.

## Acceptance criteria
- [ ] New design tokens (light and dark), typography (Source Serif 4 headings and Inter UI via `next/font`, no third-party script), spacing, radius, no shadows on cards, popovers and dialogs, icon stroke 1.75. Update `docs/design/design-system.md` where the spec says so.
- [ ] Shell and navigation per section 8: four destinations (Overview, Transactions, Contracts, Household) plus an account menu; bottom bar on phones, rail at 768 px, sidebar at 1280 px (collapsed or expanded state in the `hemfin-sidebar` cookie), no desktop top bar, space switcher and account button in the sidebar.
- [ ] Feature flags: `/notifications`, `/reports`, `/suggestions` and `/assistant` are hidden from the nav and return 404 while their flag is off. `/documents` and its nav entry are deleted. The notifications bell is removed from the top bar until HEM-027 ships. Redirects as listed in spec 10.2 (`/expenses`, `/income`, `/income/sources` and household tabs point to their new homes; keep the old routes as redirects). A Settings page hosts what the spec moves there (profile, addresses, sign out).
- [ ] Components restyled per section 9 (buttons, inputs, cards, tables to card lists, dialogs, tags). Existing screens keep working with the new tokens; deeper per-screen simplification is HEM-037.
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

## Review
