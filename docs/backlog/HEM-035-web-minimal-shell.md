# HEM-035: Web, minimal design tokens and app shell

**Phase:** 5c · **Status:** Todo · **Owner:** Engineer · **Depends on:** HEM-032 (spec), HEM-031

## Goal
Apply the minimal, Claude-desktop-inspired look and the reduced navigation from `docs/design/minimal-ui.md` sections 5 to 9, so every later screen inherits it.

## Acceptance criteria
- [ ] New design tokens (light and dark), typography (Source Serif 4 headings and Inter UI via `next/font`, no third-party script), spacing, radius, no shadows on cards, popovers and dialogs, icon stroke 1.75. Update `docs/design/design-system.md` where the spec says so.
- [ ] Shell and navigation per section 8: four destinations (Overview, Transactions, Contracts, Household) plus an account menu; bottom bar on phones, rail at 768 px, sidebar at 1280 px (collapsed or expanded state in the `hemfin-sidebar` cookie), no desktop top bar, space switcher and account button in the sidebar.
- [ ] Feature flags: `/notifications`, `/reports`, `/suggestions` and `/assistant` are hidden from the nav and return 404 while their flag is off. `/documents` and its nav entry are deleted. The notifications bell is removed from the top bar until HEM-027 ships. Redirects as listed in spec 10.2 (`/expenses`, `/income`, `/income/sources` and household tabs point to their new homes; keep the old routes as redirects). A Settings page hosts what the spec moves there (profile, addresses, sign out).
- [ ] Components restyled per section 9 (buttons, inputs, cards, tables to card lists, dialogs, tags). Existing screens keep working with the new tokens; deeper per-screen simplification is HEM-037.
- [ ] No horizontal scroll at 375, 768 and 1280 px, 44 px targets, AA contrast in both themes. Playwright specs updated for the new shell and routes; lint, unit tests and build pass. Screenshots under `web/test-results/screenshots/hem035/`.

## Handoff log

## Review
