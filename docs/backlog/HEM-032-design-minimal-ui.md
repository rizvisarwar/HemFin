# HEM-032: Design spec, minimal UI and public analysis

**Phase:** 5c (Minimal UI and public analysis) · **Status:** In Review · **Owner:** Designer · **Depends on:** HEM-017 (core finance spec), HEM-025 (notifications spec), HEM-028 (import spec)

## Goal
Make the product feel minimal, in the spirit of a calm desktop chat app, after the owner said it has too many features. Four destinations, no placeholder pages in the shell, one primary action per screen, and a warm-neutral visual system with a serif for headings.

Add a visitor journey with no login: upload a bank file (CSV or `.xlsx`) at `/`, watch a clear analysing state, read a two-column report (Earnings left, Expenses right, grouped by category), and choose whether to save it by signing in with Google. The report survives the sign-in redirect in the browser for up to 15 minutes, and it is saved after sign-in.

## Acceptance criteria
- [ ] `docs/design/minimal-ui.md`, mobile-first (375, 768, 1280), WCAG AA, 44 px tap targets, no horizontal scroll, lists become rows (no tables) on the minimal screens.
- [ ] **Part A, minimal UI**
  - [ ] Inventory of every route and nav item, marked real or placeholder (section 3).
  - [ ] Design tokens for light and dark, with WCAG AA contrast measured for every text pair (section 5).
  - [ ] Typography scale with a serif for h1 and h2 and a sans for UI (section 6). Spacing, layout, radius, no shadows, motion (section 7).
  - [ ] Reduced information architecture: Overview, Transactions, Contracts, Household, plus an account menu (sections 8 and 10.6). Each removal is listed with a reason (section 8.2). Placeholders are hidden (section 3.2).
  - [ ] Component styling rules for buttons, inputs, cards, lists (replacing tables), disclosures, dialogs and sheets (section 9).
  - [ ] Screen-by-screen simplification for Overview, Transactions (merging expenses and income), Contracts, Household, Profile and a new Settings page (section 10).
- [ ] **Part B, public analysis (no login)**
  - [ ] Landing at `/` for logged-out visitors: a centred prompt box with drag and drop plus a file picker, CSV and `.xlsx` accepted, a one-sentence privacy line (section 11.2).
  - [ ] AI consent checkbox: required, unticked on every visit, marked DRAFT (section 11.2).
  - [ ] Analysing state: spinner, timed stage lines, and the note that steps are timed, not real progress (section 11.4).
  - [ ] Error states: unreadable file, unsupported format (PDF and Word named, CSV or Excel supported), too large, too many requests, service busy, network or timeout (section 11.5).
  - [ ] Report: Earnings and Expenses in two columns at 768 px and up, stacked with Earnings first on phone. Totals, category rows that expand, biggest first, with amount and share. Header strip with period and counts. SEK with `sv-SE` formatting (section 11.6).
  - [ ] Save prompt with the copy "Save this and get suggestions on cost savings and earnings.", "Continue with Google" and "No thanks, start over" (section 11.7).
  - [ ] Report held in `sessionStorage` across the Google redirect, with a 15-minute expiry, cleared after a save or a start over, and the copy "Your report stays in your browser until you save it or close the tab." (section 11.8).
  - [ ] Post-login "Saving your data" state, then the Overview with "Saved. You can edit or delete these records any time." (section 11.9).
  - [ ] Logged-in users keep an Import entry in the minimal style, and the changes from `import.md` are listed (section 11.11).
- [ ] Layouts for 375, 768 and 1280 px in every new screen, copy written out, and states for loading, empty, error and success (sections 11 and 13).
- [ ] API fields needed beyond `import.md` section 11 are listed (section 16). Open questions are listed for the PM (section 17).
- [ ] Docs only. No application code changed.

## Dependencies
- **Blocks:** the web implementation tickets for the minimal shell, the Transactions merge and the public journey (to be numbered by the PM). Each needs the tokens and the shell in sections 5 and 8 first.
- **API work, to be ticketed by the PM:**
  - Public analyse endpoint (no auth), with earnings categories, category items and `Cache-Control: no-store` (section 16.1).
  - Commit changes: `idempotency_key`, rows in the commit body, and category mapping (section 16.2).
  - A merged transactions read endpoint with cursor pagination, or a decision to merge in the client (Q8).
- **Changed specs (applied by the web tickets):** `import.md` (section 11.11 lists each change), `app-shell.md` (sections 2 to 4 and 8), `design-system.md` (sections 2 to 4, see `minimal-ui.md` 5.4), `finance.md` (sections 4 to 7), `households.md` (section 6.1 and 6.3, section tabs), `profile.md` (danger zone), `notifications.md` (section 3, bell).
- **Related tickets:** HEM-022 (expenses and income screens, merged by M2), HEM-025 to HEM-027 (notifications, the bell is hidden until HEM-027 ships), HEM-029 and HEM-030 (import API and web, reduced by 11.11).

## Design notes
- The owner's feedback is the brief. The design takes principles only from other products. It uses HemFin's own palette, and no logos or brand assets.
- **Decisions:** M1 to M15 in `minimal-ui.md` section 4. The key ones: four destinations; expenses and income merged into Transactions (the user's word is Earnings); placeholders hidden behind a flag; one primary action per screen; no tables; no shadows.
- **Contrast:** measured for the exact hex values in both themes (section 5.3). All text pairs pass 4.5:1 and all control borders pass 3:1.
- **Privacy change:** `import.md` I2 said the review is never in browser storage. The public journey needs the report (not the file) in `sessionStorage` for the Google redirect, for 15 minutes. This needs PM and privacy sign-off (Q1). The file itself is never stored.
- **Copy that depends on unbuilt features:** the save prompt promises suggestions, but the Savings Agent is Phase 7 (Q2). The consent text is DRAFT (Q4).
- **Cost and abuse:** an anonymous AI endpoint needs a bot check, a per-IP limit and a global daily budget before launch (Q3).

## Handoff log

### 2026-12-20 · Designer (Haiku 5.5)
**Done**
- `docs/design/minimal-ui.md`: the full spec. Inventory of routes and placeholders (3), decisions M1 to M15 (4), tokens light and dark with measured contrast (5), typography and layout (6, 7), shell and navigation with removals and reasons (8), component rules (9), screen-by-screen cuts (10), the public journey (11), states (13), responsive (14), accessibility (15), API fields beyond `import.md` section 11 (16), open questions (17), acceptance check (18).
- Wireframes at 375, 768 and 1280 px for the shell, Overview, Transactions, sheet, Contracts, Household, Profile, Settings, the landing, analysing, the report and the save panel, the saving state and the import review.
- Copy written out for every new state, including the errors, the save prompt, and the post-sign-in notices.
- `import.md` changes listed in 11.11, so HEM-030 can apply them.

**Left**
- Nothing for design on this ticket. The web and API tickets are for the PM to number.
- DRAFT copy (consent, and the suggestions promise) needs PM and legal review (Q2, Q4).
- Privacy of the report in `sessionStorage` needs a PM decision (Q1). Abuse controls for the anonymous endpoint need one before launch (Q3).

**Open questions for the PM** (section 17, Q1 to Q20). The ones that block implementation:
- Q1: report in `sessionStorage` across the Google redirect (changes `import.md` I2).
- Q2: the save copy promises suggestions that are Phase 7.
- Q3: bot check, per-IP limit and daily AI budget on the anonymous endpoint.
- Q6: closed category list and mapping to the space's categories.
- Q8: merged transactions endpoint or client-side merge.
- Q9: hiding the bell until HEM-027.

**How to verify**
- Read `docs/design/minimal-ui.md` section 18 against this ticket's acceptance criteria.
- Re-run the contrast script against section 5.2 values if any token changes.
- Docs only. No code changed, so `npm run lint` and `npm run build` are not affected.

## Review
