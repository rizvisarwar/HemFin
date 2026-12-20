# HEM-037: Web, simplify the remaining screens

**Phase:** 5c · **Status:** Todo · **Owner:** Engineer · **Depends on:** HEM-035, HEM-036

## Goal
Apply spec section 10 to Overview (dashboard), Contracts, Household, Settings/Profile and the logged-in Import entry, cutting, merging or hiding everything the spec lists, with progressive disclosure.

## Acceptance criteria
- [ ] Each screen matches `docs/design/minimal-ui.md` section 10 and 11.11 at 375, 768 and 1280 px. Every removal in sections 8.2 and 10 is done. The hidden Delete account stays hidden (tracked for Phase 10).
- [ ] Overview shows the minimal summary and the "Saved" note state after a save from the public flow. Its empty state offers the Import entry.
- [ ] Tests are updated with no coverage lost without reason. Lint, unit tests, build and Playwright pass. Screenshots under `web/test-results/screenshots/hem037/`.

## Handoff log

## Review
