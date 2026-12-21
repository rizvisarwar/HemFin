# HEM-039: Web, welcome landing that says where to start

**Phase:** 5c · **Status:** In Review · **Owner:** Engineer (Designer reviews screenshots) · **Depends on:** HEM-034, HEM-037 (merged in #45)

## Goal
Owner feedback after testing the live site (2026-12-21): "on the landing page I want you to welcome the user and ask them to upload one or more transaction documents for analysis. Now there is an Add button. It's not clear what it is for. Users don't know where to start."

A signed-in user who opens the app must see, at once, a welcome and one obvious first step: upload a file with their transactions so it can be analysed. Manual entry is a quiet second option, with a label that says what it does.

## Acceptance criteria
- [ ] The Overview (landing after sign-in) opens with a welcome heading, for example "Welcome to HemFin" (use the first name from the profile only if it is already loaded without a new request; otherwise no name), and one sentence: upload a file with your bank transactions and we will sort them into earnings and spending. The primary action "Upload a file" is the only filled button in the first screen. Final copy follows `docs/design/minimal-ui.md` tone (short, plain, no jargon); the Designer may refine it.
- [ ] This welcome block shows for every user in the Personal space, not only when the space is empty: for users with data it stays at the top as a compact one-line prompt ("Add more transactions: Upload a file") above the figures; for new users it is the full welcome. Household spaces keep their current empty state wording but without the unlabelled Add.
- [ ] The unlabelled "Add" button in the Overview header is removed or relabelled so its purpose is clear: "Add by hand" (secondary style, opens the same menu of spending, earnings, contract). Where there is a primary Upload, Add by hand is never styled as a competing primary. Same check for the Transactions header and the empty states ("Add spending", "Add earnings") so the wording matches.
- [ ] The upload prompt itself says which files are accepted (CSV or Excel), that the file is read by AI and nothing is saved until the user approves (existing consent wording stays as is, DRAFT), and that records can be edited later.
- [ ] "One or more files": the copy must NOT promise multiple files until HEM-040 ships. Use "Upload a file" / "a file with your transactions" for now.
- [ ] Layout and a11y: 375, 768 and 1280 px, no horizontal scroll, 44 px targets, WCAG AA, focus order puts Upload first. Screenshots under `web/test-results/screenshots/hem039/`.
- [ ] Tests updated (unit and Playwright specs for dashboard, transactions, analysis); lint, unit tests, build and Playwright pass. Spec `docs/design/minimal-ui.md` section 10.1 and 11.3 amended to match.

## Out of scope
- Multiple files in one analysis (HEM-040, needs a design decision on report and rate limit).
- Any API change.

## Handoff log

### 2026-12-21, Engineer (Sonnet): In Review
PR: https://github.com/rizvisarwar/HemFin/pull/66 (branch `hem-039-welcome-landing`). Web only, no API or client change.

Done: welcome "Welcome to HemFin" + "Upload a file with your bank transactions and we will sort them into earnings and spending." with the prompt (file button "Upload a file" is the one filled button until a file is chosen); compact "Add more transactions" card for Personal users with data; "Add" renamed "Add by hand" (secondary, or a text link) everywhere; Transactions header is Upload first, then Add by hand; household keeps its empty state (wording points at "Add by hand"). Privacy line now "Nothing is saved until you approve it. You can edit any record later." Copy says "a file" only (unit test guards it). `docs/design/minimal-ui.md` 10.1, 10.2, 11.3 amended. Specs updated plus `tests/welcome-hem039.spec.ts`.

Verify: `cd web && npm run lint && npm test && npm run build && npx playwright test`. Screenshots in `web/test-results/screenshots/hem039/{phone,tablet,desktop}/` (new-user, with-data, household, transactions-header; light and dark; gitignored, regenerate by running `tests/welcome-hem039.spec.ts`).

Local results: lint clean, unit 171/171, build ok. Playwright full run 1087 passed, 20 failed (stale spec expectations, since fixed), 21 skipped; dashboard, welcome and transactions specs after the fix 168 passed, 1 tablet flake that passes on re-run. Later full runs were invalid because another agent's server held ports 3100 and 3199. Clean full run left to CI.

Known limits and follow-ups: no first name in the welcome (not loaded on this page, no new request). Designer to review the screenshots. While the Transactions list is loading in a space with no data, the header "Add by hand" shows briefly and disappears (existing behaviour; tests now target the empty state's control). HEM-040 (several files) not built.

### 2026-12-21, Engineer (Sonnet): fix round 1 (CI, designer blockers and nits)
- Merge: merged origin/main (#65, 100 KB limit), kept both sides in `minimal-ui.md` and `analysis.spec.ts`.
- A, CI `transactions.spec.ts:300` (tablet): my change caused it. In a household the longer title row wrapped the badge, which moved the "This month" select under the space menu that opens from the 64 px rail. The sidebar `aside` is sticky with no z-index, so the page select painted over the menu item "Personal" and Playwright could never click it. Fix: `z-20` on the side-nav `aside` (real stacking bug, not a timeout). `households-screens.spec.ts:89` "household list: empty" passed on retry in CI and I did not change that page; it did not reproduce locally (3 runs on 3 projects), so I treat it as a cold-start flake and have not changed it. Both specs: 3 runs on phone, tablet, desktop, all pass.
- B1: viewport captures at 375x667 and 375x812 (top, file chosen, scrolled to end), light and dark: `web/test-results/screenshots/hem039/phone/phone-375x{667,812}-{top,file-chosen,bottom}-{light,dark}.png`. The bottom bar covers nothing; a spec asserts Analyse, the privacy line and "Add by hand" end above the bar. No padding change needed.
- B2: `transactions-empty` captures at 375, 768, 1280 (light, dark) under `hem039/{phone,tablet,desktop}/`.
- C3: `text-pretty` on the empty-state body, consent text and help, privacy line and page lead (no orphans such as "sorted.", "hidden.", "shares.").
- C7: one label per action: "Upload a file" on the Overview and on `/transactions/import`; once a file is chosen the same button reads "Change file" (it replaces the file; "Choose another file" is taken by the error panel). Spec 11.3 updated.
- C10: focus-ring captures `focus-upload-*` and `focus-add-by-hand-*` (keyboard Tab, 2 px ring asserted for Upload).
- C11: "Add by hand" outline is `--input` on card: 3.60:1 light, 3.63:1 dark (3.33:1 on the page background). Above 3:1, no change.
- Results: lint clean, unit 171/171, build ok, full Playwright 1113 passed, 1 failed, 23 skipped; the one failure (`analysis.spec.ts:786` phone, "three counts agree") passed 9 of 9 on re-run, a load flake in code I did not touch.

Follow-ups (designer nits 4, 5, 6, 8, 9, 12, not required this round): left for a later pass.
- Ports 3100 and 3199 are shared with other agents; concurrent Playwright runs reuse each other's servers. Worth a per-worktree port in `playwright.config.ts`.

## Review
