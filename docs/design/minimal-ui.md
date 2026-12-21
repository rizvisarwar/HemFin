# Minimal UI and bank file analysis (HEM-032)

Status: v1 (HEM-032), amended 2026-12-20. Owner: Designer. Built by: new web tickets (numbered by the PM) on the API fields in section 16.
Supersedes, once adopted: the visual tokens in `design-system.md` sections 2 to 4, and the navigation in `app-shell.md` sections 2 to 4 and 8. Reuses, with the changes listed in section 11.9: `import.md`.
Related: `finance.md`, `households.md`, `profile.md`, `notifications.md`, `auth-flows.md`.

Example data is fictional. Names, merchants and amounts are invented. The copy marked **DRAFT** needs PM and legal review before real users see it.

> **Amended 2026-12-20: analysis gated by Google sign-in (supersedes the public journey).** The owner decided that the bank file analysis is no longer public. A visitor who is not signed in sees a calm landing at `/` with the product name, one sentence and "Continue with Google". After sign-in, the upload prompt is on the Personal Overview when the space has no transactions yet, and on Transactions "Upload a file". The report is shown in memory, and nothing is saved until the user approves it ("Save these to your account"). Removed with the public journey: the anonymous analyse route, the sessionStorage hand-off and its 15-minute expiry, the anonymous save panel and its suggestions copy, the "Saving your data" state after the Google redirect, and the anonymous abuse controls (per-IP limit, Turnstile, global daily cap, kill switch). The HEM-030 review screens are one flow with the report (11.9). Changed sections: 1, 3.1, 4 (M4, M14, M16, M17), 5.x (card rule), 10.1, 11, 13 to 18. Withdrawn questions are listed in section 17.
>
> **Note for the PM: what this removes from the HEM-034 web scope.**
> 1. The anonymous upload on `/` and its "Sign in" header link. `/` becomes the name, the sentence and the Google button. The upload prompt moves to the signed-in Overview and `/transactions/import`.
> 2. The sessionStorage store (`hemfin.report.v1`), its schema check, its 4 MB limit, the 15-minute expiry, the cancelled-sign-in and reload notices, and the storage try/catch rules.
> 3. The anonymous save panel, its "Continue with Google" and "No thanks, start over" buttons, and the suggestions line ("Suggestions are coming soon" included).
> 4. The Google redirect to `/dashboard?saved=1`, the "Saving your data" state, and the expired-on-return notice.
> 5. Any call to the anonymous analyse route. The web calls the authenticated HEM-029 analyse and commit routes.
> 6. The Cloudflare Turnstile widget and the per-IP rate-limit copy. The limit message (E5) is per account.
>
> Added to the HEM-034 scope: the approval step with "Save these to your account" and "Discard" (confirm first), the "Review transactions" disclosure, the Overview empty-state prompt and the Transactions entry, the income-source checkbox, and Playwright tests for the signed-in flow (auth stubbed, no Google hop). HEM-033 is affected too: the public route, per-IP limit, Turnstile, global cap and `commit-analysis` route are not needed. The existing HEM-029 routes are reused. The PM updates both tickets. The board is not changed by this spec.

### Amendments (PM decisions, 2026-12-20, HEM-035 review round 1)

- **7.2, temporary column exception.** The 672 px main column applies to Overview, Settings and Transactions. Until HEM-037 simplifies them, Contracts, Household (members, invitations, settings), Earnings sources and Profile may use a 960 px column from xl through an explicit opt-in (`WIDE_COLUMN_PREFIXES` in `web/src/components/layout/app-shell.tsx`). The report keeps 960 as specified. HEM-037 removes the exception.
- **9.5, tables.** The row-list rule is adopted, but `components/ui/data-table.tsx` (a `<table>` from md up) is still used by Contracts, Household members, invitations, earnings sources and the Expenses and Income lists. HEM-037 replaces every use with row lists. The acceptance check in section 18 ("no table markup") is met when HEM-037 lands.
- **10.2 and 10.4, redirects.** `/expenses`, `/income` and `/income/sources` redirect now (308). The household tab redirects (`/members`, `/invitations` to `/household/[spaceId]`) move to HEM-037 with the merged household page.
- **3.1 and 11.2, signed-out landing.** Until HEM-034 adds the upload prompt, `/` is the wordmark, one sentence ("See where your money goes.") and one "Continue with Google" button. No hero, feature cards, header links or API status. Signed-in visitors are redirected to Overview.
- **8.6, 10.5 and 10.6, Settings.** Settings has Appearance and Earnings sources. Profile (with addresses) is reached from the account menu, and sign out is in the account menu. This replaces the older HEM-035 ticket wording.

### Amendments (HEM-037, as built, 2026-12-20)

- **7.2 and 9.5, the exception and the tables are gone.** `WIDE_COLUMN_PREFIXES` and the 960 px opt-in are deleted. Every page fits the 672 px column. Only the report and the import review keep 960 px (a scoped block from xl while the report shows). `data-table.tsx`, `responsive-list.tsx` and the filter bar are deleted. No `<table>` is left on the minimal screens.
- **11.3, 16.1, file size.** The limit is **900 KB** (900,000 bytes, the API's `MAX_BYTES`), not 2 MB. The format hint reads "CSV or Excel (.xlsx), up to 900 KB" and E4 says "The limit is 900 KB."
- **11.6, the strip.** The period reads "2026-01 to 2026-10 (10 months)". The count line is "Transactions  N of M included" (N is the report's count, M every analysed row; "N included" when nothing is left out), followed by the expense and earnings counts.
- **11.7, Done.** The Done state is: h2 "Imported", the line "Added to Personal: ...", the note "You can edit or delete any of these later. Look for the Imported tag.", then "Go to Transactions" (primary) and "Back to Overview" (text link). There is no separate "Saved." sentence. An error panel's action is an outline (secondary) button, because the Analyse or Save button is on screen too, so only one primary shows. An empty selection reads "Nothing selected" (no "To save:" prefix).
- **10.1, Overview.** With records, Overview has one Add button (Spending, Earnings, Contract) and no Import entry: "Upload a file" is on Transactions (header and empty state) and, while there are no transactions, in the Personal Overview's upload prompt. "Coming up" shows three rows at most, with "See all" (underlined, with a chevron) to Contracts. "Recurring cost" is the subline on Contracts. A household space with no records shows a plain empty panel and the Add button; the Personal space with no transactions shows the prompt.
- **10.3, Contracts.** Two lists: active contracts, and ended ones behind "Ended (n)" ("Ended (25+)" when more are waiting). The status and applies-to filters are removed. Category stays (M8) behind one "Filter" disclosure and applies to both lists. A row shows the name, a meta line (the kind of contract unless it repeats the name, who it is for, the provider), a line with the renewal and notice dates that wraps and never truncates, and one badge (the most urgent date). The recurring cost is the subline.
- **10.4, Household.** `/household/[spaceId]` is the one page. `/members` and `/invitations` redirect to it (308), and `/invitations` goes to `#pending`, which opens the disclosure. "Pending invitations (n)" lists pending and expired invitations (both can be resent or revoked); accepted, declined and revoked ones are history and are not listed. The invite form is a dialog (email, role select).
- **10.5 and 10.6.** The Profile phone number is in a disclosure (open when a number is saved) and the addresses are a disclosure "Addresses (n)", with rows instead of cards. Earnings sources has one primary in its empty state ("Add an earnings source"); the "Record a one-off earning instead" link is removed (earnings are added from Transactions).
- **M8 and 16.4, the contract filter.** The contract filter is not a control, but the Transactions list still reads `?contract=ID` from the contract page's "Expenses for this contract" link (the detail page keeps that link until it is simplified) and shows it as a removable chip. The chip stays because the link needs it.

---

## 1. Purpose and scope

The owner's feedback: the product has too many features and should feel minimal, in the spirit of a calm desktop chat app. Part A makes the signed-in product smaller. Part B adds the bank file flow for signed-in users: upload a file, see a report of earnings and expenses, and approve it before anything is saved.

| Part | What it covers | Sections |
|---|---|---|
| A. Minimal UI | Palette, type, spacing, the four destinations, the account menu, component rules, screen-by-screen cuts | 3 to 10 |
| B. Bank file analysis (after sign-in) | Signed-out landing at `/`, the upload prompt and consent, analysing, errors, the two-column report, the approval step, the review disclosure, entry points | 11 |
| Shared | States, responsive rules, accessibility, API fields, open questions, acceptance check | 12 to 18 |

Out of scope: file types other than CSV and `.xlsx` (PDF, Word, OFX), anonymous use of the analysis, the assistant, documents, charts on reports, the content of suggestions, and any new notification UI. Dark mode is covered by the same tokens (section 5).

---

## 2. Design direction

These are the principles we take from the brief. We do not copy any other product's logo, brand assets or exact colours. The palette below is HemFin's own.

1. **One thing per screen.** Each screen has one primary action. Secondary actions are text or outline buttons. Destructive actions live behind a second step.
2. **Paper, not panels.** A warm off-white background, near-black text, hairline borders, and no shadows. Surfaces are rounded but few.
3. **Serif for titles, sans for everything else.** Serif is used for page titles and section headings. All numbers, labels and body text are sans.
4. **Progressive disclosure.** Forms show four fields. Lists show the first few rows. Details sit behind a click labelled with what is behind it.
5. **Quiet navigation.** Four destinations. Icons plus labels. No group headings, no badges that are not earned.
6. **Plain words.** "Earnings" and "Spending" for money in and out, "Upload a file", "Add". Sentence case everywhere.
7. **Calm numbers.** Money is neutral text. Direction is shown with a sign and a label, never colour alone. Red is only for errors and destructive actions.

---

## 3. Inventory: what exists today

Checked against the web app in `web/src/app`, `web/src/components/layout/nav-items.ts` and the design docs. "Real" means it reads and writes live data through the API. "Placeholder" means it shows `PlaceholderPage` with no data.

### 3.1 Routes

| Route | What it shows today | Nav today | Status | Decision |
|---|---|---|---|---|
| `/` | Marketing hero, three feature cards, API status badge in footer | none (signed-out) | Real (static) | Replaced by the signed-out landing: name, one sentence, Continue with Google (section 11.2). Signed-in users go to `/dashboard` |
| `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`, `/check-email` | Auth forms | none | Real | Kept. Restyled only (section 10.8) |
| `/invite` | Accept an invitation | none | Real | Kept. Restyled |
| `/dashboard` | Import card (new users), three stat cards, upcoming list, empty states | Dashboard (bottom bar, sidebar) | Real | Simplified and renamed **Overview** (section 10.1) |
| `/contracts` | List, FilterBar (status, applies-to), add and edit dialog | Contracts (bottom bar, sidebar) | Real | Simplified (section 10.3) |
| `/contracts/[id]` | Detail, upcoming timeline, actions | via list | Real | Simplified (section 10.3) |
| `/expenses` | List, five filters, month tables, quick-add dialog | More | Real | Merged into `/transactions` (section 10.2) |
| `/income` | List, filters, month tables, add dialog | More | Real | Merged into `/transactions` (section 10.2) |
| `/income/sources` | Recurring earnings sources | link under Income | Real | Moved to Settings, `/settings/earnings-sources` (section 10.6) |
| `/household` | Households list and personal card | More | Real | Simplified (section 10.4) |
| `/household/new` | Create a household | switcher footer | Real | Kept |
| `/household/[spaceId]` | Section page with a three-tab section nav | section nav | Real | Members and invitations merged into one page (section 10.4) |
| `/household/[spaceId]/members` | Member list and dialogs | section nav | Real | Redirects to `/household/[spaceId]` |
| `/household/[spaceId]/invitations` | Pending invitations | section nav | Real | Redirects to `/household/[spaceId]` (disclosure "Pending invitations") |
| `/household/[spaceId]/settings` | Rename, leave, delete | section nav | Real | Kept, reached by a text link |
| `/profile` | Name, phone, locale, addresses, danger zone | More | Real, with a disabled placeholder | Simplified. Danger zone hidden (section 10.5) |
| `/notifications` | Empty placeholder "You are all caught up" with no data | bottom bar ("Alerts") and bell | **Placeholder** (HEM-025 to HEM-027 not shipped) | Hidden. Bell removed (section 4, M4) |
| `/reports` | Empty placeholder | bottom bar | **Placeholder** (Phase 6) | Hidden |
| `/suggestions` | Empty placeholder | More | **Placeholder** (Phase 7) | Hidden |
| `/assistant` | Empty placeholder | More | **Placeholder** (Phase 9) | Hidden |
| `/documents` | Empty placeholder | More | **Placeholder**, dropped for the POC (2026-11-27) | Removed |
| `/settings` | Does not exist | none | New | Created (section 10.6) |
| `/transactions` | Does not exist (merges `/expenses` and `/income`) | none | New | Created (section 10.2) |
| `/transactions/import` | Does not exist (import.md, reached from Dashboard header and empty states) | none | New | Created: the same signed-in upload flow, in the shell (section 11.9) |

### 3.2 Placeholders to hide, in one list

1. `/notifications`: placeholder page, and the bell in the top bar with a count that is not yet real.
2. `/reports`: placeholder page, and its bottom-bar slot.
3. `/suggestions`: placeholder page.
4. `/assistant`: placeholder page.
5. `/documents`: placeholder page for a feature dropped for the POC. Removed, not hidden.
6. Profile "Delete account (coming soon)": a disabled button. Hidden until Phase 10.

### 3.3 Today's navigation load

- Phone: five bottom slots (Dashboard, Contracts, Reports, Alerts, More), and a More sheet with seven rows, plus a sign-out row.
- Tablet: an icon rail with eleven icons.
- Desktop: a 256 px sidebar with four group headings and eleven items, plus a top bar with the switcher and the bell.

After this ticket: four destinations everywhere, and an account menu.

---

## 4. Decisions

| # | Decision | Why |
|---|---|---|
| M1 | **Four destinations:** Overview, Transactions, Contracts, Household. They are the phone bottom bar and the desktop sidebar. | The core jobs: see what is coming, see money in and out, keep bills, share with family. |
| M2 | **Expenses and income merge into Transactions**, with a Spending and Earnings switch. | One list, one place to look, one way to add. The user does not think of them as two features. |
| M3 | **Placeholders are hidden, not labelled "coming soon".** Each hidden route is listed in `web/src/lib/features.ts` (a constant, not a secret), so HEM-027 and later phases can switch it on. | A promise with no product behind it costs trust. The flag keeps the work reversible. |
| M4 | **The notifications bell is removed from the top bar until HEM-027 ships.** When it ships, its unread items appear as a "Needs attention" card on Overview (max 3 rows), not as a bell. | Keeps the top bar to the space switcher and the account button. Changes `notifications.md` section 3 (section 17, Q9). |
| M5 | **One primary action per screen.** Overview and Transactions show one "Add" button that opens a small menu: Spending, Earnings, Contract. | Today the header, the empty state and the dashboard each offer an add button. |
| M6 | **No tables.** Lists are rows with hairline dividers at every width. The DataTable and ResponsiveList are not used on the minimal screens. | Removes two layouts (table and card list) and keeps one row component. |
| M7 | **Forms show four fields.** The rest sits in "More details". | Most people need four fields. The notice-period and applies-to fields confuse new users. |
| M8 | **Filters: a period select and a Spending, Earnings, All switch are always visible.** Category and "Imported only" sit behind "Filter". The applies-to, contract and source filters are removed from the list. | Five filters on one screen are the main source of clutter. |
| M9 | **No sidebar groups and no desktop top bar.** The sidebar holds the wordmark, the space switcher, the four destinations and the account button. Phones keep a top bar with the wordmark, the switcher and the account button. | One chrome element per breakpoint. The space switcher stays visible. |
| M10 | **Serif for h1 and h2 only.** Sans for h3, body, labels, numbers and buttons. | Calm headings without a second voice in the data. |
| M11 | **Warm-neutral palette with one warm accent.** The space colours (teal for Personal, plum for Household) survive only as the icon colour, a 2 px line and a tint on the space badge. The label always says the space. | The space must be obvious at a glance (`design-system.md` 2.4). A fill of colour is not needed to do that. |
| M12 | **No shadows.** Hairline borders separate things. Dialogs and sheets use a backdrop tint. | Matches the calm direction. Dark mode works without shadow. |
| M13 | **"Income" becomes "Earnings" in UI copy.** The API field stays `income`. | "Earnings" is the owner's word for the report and reads plainer. Q7 asks the PM to confirm. |
| M14 | **Signed-out visitors see the landing at `/`. A signed-in user who opens `/` is redirected to `/dashboard`.** | Google sign-in is the front door. The first screen after sign-in is the Overview. |
| M15 | **Tap targets stay at 44 px.** Icon stroke is 1.75 (was 2) for a lighter look. | The stroke change is small and does not affect legibility. |
| M16 | **Bank file analysis is for signed-in users only.** It runs on the authenticated HEM-029 routes in the Personal space. There is no anonymous route and no browser storage for the report. | Owner's decision, 2026-12-20. One consent path, one set of checks, one cost path. |
| M17 | **Nothing is saved until "Save these to your account".** "Discard" always asks first. | Trust (import.md I2), and the destructive-action rule. |

---

## 5. Design tokens

### 5.1 Principles

- The background is warm paper. Text is warm near-black. Surfaces are a shade lighter than the paper, with a hairline border.
- `--primary` is the ink colour: primary buttons are near-black with paper-coloured text. It is not a blue.
- `--warm` is the single accent. It is used for focus rings, links, the spinner, and the selected marker in a list. It is never a button fill.
- `--accent` keeps its shadcn meaning (a neutral hover background). The warm accent is named `--warm` so existing `bg-accent` hover styles do not change meaning.
- Destructive, success and warning colours are used only for meaning, always with an icon and text.

### 5.2 Light and dark values

Every pair below was computed from the hex values with the WCAG 2.x relative luminance formula. Section 5.3 lists the results.

| Token | Light (hex) | Dark (hex) | Used for |
|---|---|---|---|
| `--background` | `#F6F4EF` | `#1B1A17` | Page background (paper) |
| `--foreground` | `#201E1A` | `#EDEAE3` | Body text, headings |
| `--card` | `#FFFDF9` | `#232220` | Prompt box, report columns, sheets, dialogs, inputs |
| `--card-foreground` | `#201E1A` | `#EDEAE3` | Text on cards |
| `--popover` | `#FFFDF9` | `#232220` | Account menu, space switcher menu |
| `--popover-foreground` | `#201E1A` | `#EDEAE3` | |
| `--muted` | `#EDE9E1` | `#2A2825` | Segmented track, skeletons, icon circles |
| `--muted-foreground` | `#5E5950` | `#A7A196` | Meta text, helper text, placeholders |
| `--accent` | `#ECE8DF` | `#2E2C29` | Hover background for rows and ghost buttons |
| `--accent-foreground` | `#201E1A` | `#EDEAE3` | Text on hover |
| `--primary` | `#201E1A` | `#EDEAE3` | Primary button fill, selected segment, toast |
| `--primary-foreground` | `#FBFAF7` | `#1B1A17` | Text on primary |
| `--secondary` | `#ECE8DF` | `#2A2825` | Secondary (outline) button hover |
| `--secondary-foreground` | `#201E1A` | `#EDEAE3` | |
| `--warm` | `#9C4822` | `#E39A6E` | Links, focus ring, spinner, selected marker |
| `--warm-subtle` | `#F3E4DA` | `#3A2A20` | Highlight fill, for example a newly saved row. Text on it is `--foreground` or `--warm` only (both measured) |
| `--border` | `#E4DFD5` | `#3A3833` | Hairline dividers and card edges (decorative) |
| `--input` | `#8C8578` | `#7E786C` | Input and outline-button borders (needs 3:1) |
| `--ring` | `#9C4822` | `#E39A6E` | Focus ring (same as `--warm`) |
| `--destructive` | `#A83A2F` | `#F08A7E` | Delete buttons, error text and icons |
| `--destructive-foreground` | `#FFFFFF` | `#1B1A17` | Text on a destructive fill |
| `--destructive-subtle` | `#F8E7E4` | `#3A2320` | Blocking error panel background |
| `--success` | `#2E6B45` | `#7FCB99` | Saved notices, success text and icons |
| `--success-subtle` | `#E4F1E8` | `#1F3327` | Saved notice background |
| `--warning` | `#7D5210` | `#E8B45A` | "Renews in 7 days", needs a look |
| `--warning-subtle` | `#F7EDD8` | `#3A2F1A` | Warning badge background |
| `--personal` | `#2D6A63` | `#7ED0C6` | Personal icon and 2 px line |
| `--personal-subtle` | `#E3EFEC` | `#1B3634` | Personal badge background |
| `--household` | `#6B4A9A` | `#C4A8F0` | Household icon and 2 px line |
| `--household-subtle` | `#EFE9F6` | `#2C2238` | Household badge background |
| `--chart-1` ... `--chart-4` | `#2D6A63`, `#6B4A9A`, `#9C4822`, `#7D5210` | `#7ED0C6`, `#C4A8F0`, `#E39A6E`, `#E8B45A` | Charts (Phase 6, not used in this ticket) |
| `--radius` | `0.75rem` (12 px) | same | Base radius |

### 5.3 Contrast (WCAG 2.2 AA), measured

Text needs 4.5:1. Non-text UI (focus ring, input borders) needs 3:1. Results below were computed for these exact hex values.

**Light**

| Text | On | Ratio | Needs | Result |
|---|---|---|---|---|
| `--foreground` `#201E1A` | `--background` `#F6F4EF` | 15.14 | 4.5 | Pass |
| `--foreground` | `--card` `#FFFDF9` | 16.38 | 4.5 | Pass |
| `--muted-foreground` `#5E5950` | `--background` | 6.32 | 4.5 | Pass |
| `--muted-foreground` | `--card` | 6.84 | 4.5 | Pass |
| `--muted-foreground` | `--muted` `#EDE9E1` | 5.74 | 4.5 | Pass |
| `--muted-foreground` | `--accent` `#ECE8DF` | 5.69 | 4.5 | Pass |
| `--primary-foreground` `#FBFAF7` | `--primary` | 15.94 | 4.5 | Pass |
| `--warm` `#9C4822` | `--background` | 5.68 | 4.5 | Pass |
| `--warm` | `--card` | 6.15 | 4.5 | Pass |
| `--warm` | `--warm-subtle` `#F3E4DA` | 5.03 | 4.5 | Pass |
| `--destructive` `#A83A2F` | `--background` | 5.77 | 4.5 | Pass |
| `--destructive` | `--destructive-subtle` | 5.30 | 4.5 | Pass |
| `--destructive-foreground` `#FFFFFF` | `--destructive` | 6.34 | 4.5 | Pass |
| `--success` `#2E6B45` | `--background` | 5.78 | 4.5 | Pass |
| `--success` | `--success-subtle` | 5.46 | 4.5 | Pass |
| `--warning` `#7D5210` | `--background` | 6.19 | 4.5 | Pass |
| `--warning` | `--card` | 6.70 | 4.5 | Pass |
| `--warning` | `--warning-subtle` `#F7EDD8` | 5.85 | 4.5 | Pass |
| `--personal` `#2D6A63` | `--personal-subtle` | 5.32 | 4.5 | Pass |
| `--household` `#6B4A9A` | `--household-subtle` | 5.75 | 4.5 | Pass |
| `--input` `#8C8578` | `--card` | 3.60 | 3.0 | Pass |
| `--input` | `--background` | 3.33 | 3.0 | Pass |
| `--border` `#E4DFD5` | `--background` | 1.21 | none (decorative) | Not a boundary on its own. Inputs and buttons use `--input` |

**Dark**

| Text | On | Ratio | Needs | Result |
|---|---|---|---|---|
| `--foreground` `#EDEAE3` | `--background` `#1B1A17` | 14.48 | 4.5 | Pass |
| `--foreground` | `--card` `#232220` | 13.23 | 4.5 | Pass |
| `--muted-foreground` `#A7A196` | `--background` | 6.78 | 4.5 | Pass |
| `--muted-foreground` | `--card` | 6.19 | 4.5 | Pass |
| `--muted-foreground` | `--muted` `#2A2825` | 5.73 | 4.5 | Pass |
| `--muted-foreground` | `--accent` `#2E2C29` | 5.42 | 4.5 | Pass |
| `--primary-foreground` `#1B1A17` | `--primary` `#EDEAE3` | 14.48 | 4.5 | Pass |
| `--warm` `#E39A6E` | `--background` | 7.55 | 4.5 | Pass |
| `--warm` | `--card` | 6.90 | 4.5 | Pass |
| `--warm` | `--warm-subtle` `#3A2A20` | 5.95 | 4.5 | Pass |
| `--destructive` `#F08A7E` | `--background` | 7.16 | 4.5 | Pass |
| `--destructive` | `--destructive-subtle` `#3A2320` | 6.00 | 4.5 | Pass |
| `--destructive-foreground` `#1B1A17` | `--destructive` | 7.16 | 4.5 | Pass |
| `--success` `#7FCB99` | `--background` | 9.04 | 4.5 | Pass |
| `--success` | `--success-subtle` `#1F3327` | 6.99 | 4.5 | Pass |
| `--warning` `#E8B45A` | `--background` | 9.20 | 4.5 | Pass |
| `--warning` | `--warning-subtle` `#3A2F1A` | 6.94 | 4.5 | Pass |
| `--personal` `#7ED0C6` | `--personal-subtle` `#1B3634` | 7.22 | 4.5 | Pass |
| `--household` `#C4A8F0` | `--household-subtle` `#2C2238` | 7.33 | 4.5 | Pass |
| `--input` `#7E786C` | `--card` | 3.63 | 3.0 | Pass |
| `--input` | `--background` | 3.97 | 3.0 | Pass |

Rules that go with these numbers:
- `--muted-foreground` is for meta text and helper text. Body copy is `--foreground`.
- `--warm` text is approved on `--background`, `--card` and `--warm-subtle` only. Those are the pairs measured above. Do not put it on other fills without measuring first.
- A status colour is only ever placed on its own `-subtle` token or on the background.

### 5.4 CSS (replaces `design-system.md` 2.2 for new code)

```css
/* web/src/app/globals.css. Tailwind CSS v4, shadcn/ui names kept. */
@import "tailwindcss";
@custom-variant dark (&:is(.dark *));

@layer base {
  :root {
    --background: #F6F4EF;
    --foreground: #201E1A;
    --card: #FFFDF9;
    --card-foreground: #201E1A;
    --popover: #FFFDF9;
    --popover-foreground: #201E1A;
    --muted: #EDE9E1;
    --muted-foreground: #5E5950;
    --accent: #ECE8DF;
    --accent-foreground: #201E1A;
    --primary: #201E1A;
    --primary-foreground: #FBFAF7;
    --secondary: #ECE8DF;
    --secondary-foreground: #201E1A;
    --warm: #9C4822;
    --warm-subtle: #F3E4DA;
    --border: #E4DFD5;
    --input: #8C8578;
    --ring: #9C4822;
    --destructive: #A83A2F;
    --destructive-foreground: #FFFFFF;
    --destructive-subtle: #F8E7E4;
    --success: #2E6B45;
    --success-subtle: #E4F1E8;
    --warning: #7D5210;
    --warning-subtle: #F7EDD8;
    --personal: #2D6A63;
    --personal-subtle: #E3EFEC;
    --household: #6B4A9A;
    --household-subtle: #EFE9F6;
    --chart-1: #2D6A63;
    --chart-2: #6B4A9A;
    --chart-3: #9C4822;
    --chart-4: #7D5210;
    --radius: 0.75rem;
    --radius-card: 1rem;
    --radius-surface: 1.25rem;
    --radius-sheet: 1.5rem;
  }

  .dark {
    --background: #1B1A17;
    --foreground: #EDEAE3;
    --card: #232220;
    --card-foreground: #EDEAE3;
    --popover: #232220;
    --popover-foreground: #EDEAE3;
    --muted: #2A2825;
    --muted-foreground: #A7A196;
    --accent: #2E2C29;
    --accent-foreground: #EDEAE3;
    --primary: #EDEAE3;
    --primary-foreground: #1B1A17;
    --secondary: #2A2825;
    --secondary-foreground: #EDEAE3;
    --warm: #E39A6E;
    --warm-subtle: #3A2A20;
    --border: #3A3833;
    --input: #7E786C;
    --ring: #E39A6E;
    --destructive: #F08A7E;
    --destructive-foreground: #1B1A17;
    --destructive-subtle: #3A2320;
    --success: #7FCB99;
    --success-subtle: #1F3327;
    --warning: #E8B45A;
    --warning-subtle: #3A2F1A;
    --personal: #7ED0C6;
    --personal-subtle: #1B3634;
    --household: #C4A8F0;
    --household-subtle: #2C2238;
    --chart-1: #7ED0C6;
    --chart-2: #C4A8F0;
    --chart-3: #E39A6E;
    --chart-4: #E8B45A;
  }

  body {
    @apply bg-background text-foreground antialiased;
    font-feature-settings: "cv11", "ss01";
  }

  :focus-visible {
    outline: 2px solid var(--ring);
    outline-offset: 2px;
  }
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-warm: var(--warm);
  --color-warm-subtle: var(--warm-subtle);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);
  --color-destructive-subtle: var(--destructive-subtle);
  --color-success: var(--success);
  --color-success-subtle: var(--success-subtle);
  --color-warning: var(--warning);
  --color-warning-subtle: var(--warning-subtle);
  --color-personal: var(--personal);
  --color-personal-subtle: var(--personal-subtle);
  --color-household: var(--household);
  --color-household-subtle: var(--household-subtle);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --radius-xl: var(--radius-card);
  --radius-2xl: var(--radius-surface);
  --radius-3xl: var(--radius-sheet);
  --font-sans: var(--font-inter), ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-serif: var(--font-source-serif), ui-serif, Georgia, Cambria, serif;
}

/* Reduced motion: no slides, no spinning. Colour changes stay. */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
}
```

The `--radius-card` and `--radius-surface` names replace the earlier `rounded-xl` and `rounded-2xl` usage (see section 7.3).

---

## 6. Typography

**Fonts.** Two free fonts, both under the SIL Open Font License, loaded with `next/font/google` (`subsets: ["latin"]`, `display: "swap"`):
- **Inter** for the UI, as today.
- **Source Serif 4** for page titles (h1) and section headings (h2). Weight 400 only. Fallback `ui-serif, Georgia, Cambria, serif`.

**Figures.** Every amount, date and count uses `tabular-nums`.

**Locale.** Money and dates default to `sv-SE`, because the market is Sweden and the owner's example uses that format. A signed-in user's profile locale still applies (section 10.5). Q12 asks the PM to confirm.

| Token | Phone (375) size / line | md and up size / line | Weight | Font | Use |
|---|---|---|---|---|---|
| `text-page-title` | 30 / 38 | 36 / 44 | 400 | serif | h1: page titles, Overview, Transactions, the report title |
| `text-section-title` | 22 / 30 | 24 / 32 | 400 | serif | h2: section and column titles (Earnings, Expenses, Coming up) |
| `text-card-title` | 16 / 24 | 16 / 24 | 600 | sans | h3: row titles in dialogs, empty-state titles inside a panel |
| `text-lead` | 18 / 28 | 18 / 28 | 400 | sans | Intro under a title. Muted. Max two lines |
| `text-body` | 16 / 24 | 16 / 24 | 400 | sans | Running text, input text (never below 16 px) |
| `text-body-strong` | 16 / 24 | 16 / 24 | 500 | sans | Row names, button labels |
| `text-small` | 14 / 20 | 14 / 20 | 400 / 500 | sans | Meta lines, labels, hints, errors |
| `text-caption` | 12 / 16 | 12 / 16 | 500 | sans | Bottom-bar labels and the Imported tag only |
| `text-money` | 16 / 24 | 16 / 24 | 500 | sans | Amounts in rows |
| `text-money-lg` | 28 / 36 | 32 / 40 | 500 | sans | Overview figures and the report totals |

Rules:
- No bold serif. Serif titles use `letter-spacing: -0.01em`.
- Sentence case for every heading ("Coming up", not "Coming Up").
- Body is never below 16 px. Meta can be 14 px. Captions (12 px) are for nav labels and tags.
- Running text stays under about 70 characters per line (`max-w-prose`).

---

## 7. Spacing, layout, radius, elevation, motion

### 7.1 Spacing

The 4 px scale is unchanged. Values used for layout: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.

| Use | Phone | md | xl |
|---|---|---|---|
| Side gutter | 20 px | 32 px | 40 px |
| Top padding of a page | 32 px | 48 px | 48 px |
| Title to content | 24 px | 32 px | 32 px |
| Between sections | 40 px | 48 px | 48 px |
| Row vertical padding | 16 px | 16 px | 16 px |
| Card or panel padding | 20 px | 24 px | 28 px |

### 7.2 Layout

| Constant | Phone (375) | Tablet (768) | Desktop (1280) |
|---|---|---|---|
| Top bar | 56 px, sticky | none | none |
| Bottom bar | 64 px + safe-area inset, fixed | none | none |
| Sidebar | none | 64 px rail, collapsed by default | 240 px, expanded by default |
| Main column | 100%, gutter 20 px | max 672 px, centred in the space beside the rail | max 672 px, centred in the space beside the sidebar |
| Report and import review | 100% | max 960 px, two columns from 768 | max 960 px, two columns |

**One centred main column** is the default for every page. The report and the import review are the only exceptions, because two columns are the point of the report. The report is still centred.

### 7.3 Radius

| Token | Value | Use |
|---|---|---|
| `rounded-md` (`--radius-md`) | 10 px | Checkboxes |
| `rounded-lg` (`--radius`) | 12 px | Buttons, inputs, selects, the segmented track |
| `rounded-xl` (`--radius-card`) | 16 px | Report columns, empty-state panels, the upload panel on phone |
| `rounded-2xl` (`--radius-surface`) | 20 px | Dialogs (md and up), the prompt box |
| `rounded-3xl` (`--radius-sheet`) | 24 px | Bottom sheets (top corners only) |
| `rounded-full` | pill | Space switcher, badges, the Imported tag, the segmented items |

### 7.4 Elevation

**No shadows.** Separation comes from the hairline `--border`, the paper and card contrast, and a backdrop tint behind sheets and dialogs (`bg-foreground/20` in light, `bg-black/60` in dark). Remove every `shadow-level-*` class in the web app.

### 7.5 Focus

- Every focusable element shows a 2 px `--ring` outline with a 2 px offset, on `:focus-visible` only.
- The outline is never removed without a replacement.
- On a warm-subtle or card background the ring is still `--warm`, which is above 3:1 on every surface.

### 7.6 Motion

- Colour and background changes: 150 ms, `ease-out`.
- Bottom sheets slide up 200 ms. Dialogs fade and scale 200 ms.
- Spinner: a 1 s rotation. The spinner is a meaningful signal, so it keeps moving.
- Under `prefers-reduced-motion: reduce`: sheets and dialogs fade only, transitions drop to 0.01 ms, and the spinner is replaced by a static ring with a half arc in `--warm` and the status text beside it. No pulsing skeletons.

---

## 8. Shell and navigation (Part A)

### 8.1 Information architecture

| Destination | Route | Phone bottom bar | Tablet rail | Desktop sidebar | Contains |
|---|---|---|---|---|---|
| Overview | `/dashboard` | yes | yes | yes | This month, coming up, the empty state |
| Transactions | `/transactions` | yes | yes | yes | Spending and Earnings list, Upload a file, Add |
| Contracts | `/contracts` | yes | yes | yes | Bills and subscriptions, detail pages |
| Household | `/household` | yes | yes | yes | Households, members, invitations, household settings |
| Account menu | (sheet or popover, not a route) | no (avatar in top bar on phone) | avatar at the bottom of the rail | avatar row at the bottom of the sidebar | Profile, Settings, Sign out |

Routes that are not in the shell:

| Route | Shown as | Reached from |
|---|---|---|
| `/profile` | Page with the shell | Account menu |
| `/settings` | Page with the shell | Account menu |
| `/settings/earnings-sources` | Page with the shell | Settings |
| `/transactions/import` | Page with the shell | Transactions "Upload a file", Overview empty state |
| `/household/new` | Page with the shell | Space switcher footer, Household |
| `/household/[spaceId]/settings` | Page with the shell | Text link on the household page |

### 8.2 Removed from navigation, with reasons

| Item | Where it was | What happens | Reason |
|---|---|---|---|
| Notifications (bell) | Top bar, all widths | Removed until HEM-027 ships | Placeholder. M4 |
| Notifications ("Alerts") | Bottom bar | Removed. Route hidden | Placeholder. Returns as an Overview card (M4) |
| Reports | Bottom bar, sidebar | Removed. Route hidden | Placeholder. Charts arrive in Phase 6, on Overview or in a later Reports screen, not as a fifth destination |
| Suggestions | More sheet, sidebar | Removed. Route hidden | Placeholder. Returns as an Overview card in Phase 7 |
| Assistant | More sheet, sidebar | Removed. Route hidden | Placeholder. Phase 9 |
| Documents | More sheet, sidebar | Removed. Route deleted | Dropped for the POC (2026-11-27) |
| Expenses | More sheet, sidebar | Merged into Transactions. `/expenses` redirects | M2 |
| Income | More sheet, sidebar | Merged into Transactions. `/income` redirects | M2. Renamed Earnings (M13) |
| Income sources | Link under Income | Moved to Settings. `/income/sources` redirects | Setup task, not daily use |
| Sidebar group headings (Overview, Money, Insights, Account) | Sidebar | Removed | Four items need no groups (M9) |
| Desktop top bar | Top bar at 768 and 1280 | Removed. Switcher and account button move to the sidebar | One chrome element per breakpoint (M9) |
| Tablet icon rail with eleven icons | 768 to 1279 | Replaced by the four-icon rail | M1 |
| "More" bottom-bar slot and sheet | Phone | Removed. The sheet is replaced by the account menu | Four destinations need no overflow |
| Sign-out row in the More sheet | Phone | Moved into the account menu | One place for account actions |

### 8.3 Phone (375 px): top bar and bottom bar

```
 PHONE 375 px, Overview
+--------------------------------------------------+
| HemFin                 [Personal v]      ( RS )  |  top bar 56 px. ( RS ) = account avatar button 44 px
+==================================================+  2 px line in the space colour
|                                                  |
|  Overview                                        |  h1 serif
|  [Lock] Personal                                 |  space badge, sm
|                                                  |
|  This month                                      |  h2
|  Spent              Earnings                     |  two figures side by side
|  4 120,00 kr        28 500,00 kr                 |  text-money-lg
|                                                  |
|  Coming up                              See all  |  h2 + text link, 44 px
|  Car insurance      3 Dec      1 240,00 kr       |  row
|  Music streaming    2 Jan        119,00 kr       |  row
|                                                  |
+--------------------------------------------------+
|  [home]      [list]      [doc]       [house]     |  bottom bar 64 px + safe area
|  Overview  Transactions Contracts  Household    |  labels 12 px
+--------------------------------------------------+
```

- The top bar holds the wordmark on the left, the space switcher in the middle-right (compact, name truncated at 14 characters), and the account avatar on the far right. No bell.
- The 2 px line under the top bar uses the active space's colour.
- The bottom bar has four equal slots, each at least 44 × 44 px. The active slot shows the icon on a `--accent` pill and a bold label, with `aria-current="page"`. Inactive items use `--muted-foreground`.

### 8.4 Tablet (768 px): collapsed rail

```
 TABLET 768 px, Transactions
+--------+-----------------------------------------------+
| [=]    | Transactions                  [Upload a file]  |  [=] = expand sidebar, 44 px
| [SW]   | [Lock] Personal                       [ Add ]  |  [SW] = space icon button, 44 px
|--------|                                               |
| [home] |  [ All | Spending | Earnings ]                |  segmented, full width of column
| [list] |  Period: This month  v        Filter          |
| [doc]  |                                               |
| [house]|  Today                                        |
|        |  Corner Market          Food         64,20 kr |
|        |  ...                                           |
| [RS]   |                                               |
+--------+-----------------------------------------------+
 rail 64 px. Icons with tooltips and aria-labels. Avatar [RS] at the bottom.
```

### 8.5 Desktop (1280 px): expanded sidebar

```
 DESKTOP 1280 px, Overview
+------------------+------------------------------------------------------------+
| HemFin       [<] |                                                            |
|                  |  Overview                                                  |
| [Lock] Personal v|  [Lock] Personal                                           |
|                  |                                                            |
|  Overview        |  This month                                                |
|  Transactions    |  Spent                    Earnings                         |
|  Contracts       |  4 120,00 kr              28 500,00 kr                     |
|  Household       |                                                            |
|                  |  Coming up                                       See all   |
|                  |  Car insurance     3 Dec 2026                 1 240,00 kr  |
|                  |  Music streaming   2 Jan 2027                   119,00 kr   |
|                  |                                                            |
| ( RS ) Rizvi     |                                                            |
+------------------+------------------------------------------------------------+
 sidebar 240 px, expanded by default at 1280. [<] collapses to the rail (64 px).
 The main column is centred in the space beside the sidebar, max 672 px.
```

**Sidebar rules**
- Top: the wordmark, then the space switcher (full pill, 44 px). Then the four destinations, each 44 px tall with a 20 px icon and a `text-body` label. The active item has `--accent` background, `--foreground` text, and `aria-current="page"`. No left bar.
- Bottom: the account button (avatar with initials, the user's first name, 44 px). It opens the account popover.
- Collapse button: 44 × 44 px, labelled "Collapse sidebar" or "Expand sidebar", with `aria-expanded`. Collapsed, the wordmark becomes the logo mark only, the switcher becomes the space icon only (its accessible name still says "Active space: Personal. Switch space."), and labels become tooltips.
- The collapsed state is kept in a cookie named `hemfin-sidebar` (`open` or `closed`), read on the server like `hemfin-space`. Defaults: rail at 768 to 1279, expanded at 1280 and up. The cookie overrides the default at each width.
- The sidebar does not scroll. Four items always fit.

### 8.6 Account menu

- **Phone:** the avatar button in the top bar opens a bottom sheet titled "Account".
- **Tablet and desktop:** the account button opens a popover (`role="menu"`) above it.

Contents, in this order:
1. Name and email, read-only, `text-small` muted (the email is shown here only, never in a URL).
2. "Profile" (`/profile`), 44 px row, with the `CircleUser` icon.
3. "Settings" (`/settings`), 44 px row, with the `Settings` icon.
4. A hairline divider.
5. "Sign out", 44 px row, in `--foreground`. No confirmation, because signing out is reversible and nothing is lost.

### 8.7 Space switcher (restyled)

- Trigger: a pill, 44 px tall, `rounded-full`, 1 px `--border`, fill `--personal-subtle` or `--household-subtle`. Content: the space icon (16 px, in the space colour), the name, a chevron. Accessible name: "Active space: Personal. Switch space." (as `app-shell.md` 4.2).
- Menu: a popover on tablet and desktop (anchored to the trigger, 280 px). A bottom sheet on phone titled "Switch space".
- Rows: one per space, 44 px tall, space icon, name, role in meta text, a check on the active space. `role="menuitemradio"`, `aria-checked`.
- Footer: "Manage households" (`/household`) and "Create a household" (`/household/new`), each 44 px.
- Behaviour is unchanged from `app-shell.md` 4.2 and `households.md` D21 (a household page opens that household's Overview when the user switches space).

---

## 9. Component styling rules

The rules below apply to every component. Components are presentational. They take props and do no data fetching. Where a component already exists in `web/src/components/ui/`, the rule changes its styling only.

### 9.1 Buttons

| Variant | Look | Use |
|---|---|---|
| `primary` | `--primary` fill, `--primary-foreground` text, radius 12 px, 44 px tall, 16 px text weight 500 | The one main action on a screen |
| `secondary` | `--card` fill, 1 px `--input` border, `--foreground` text | Second action next to a primary (Upload a file, Choose file, Cancel) |
| `ghost` | No fill, `--foreground` text, `--accent` on hover | Tertiary actions, "Show more", "Clear filters" |
| `link` | `--warm` text, underline on hover and focus | Inline text links (Sign in, See all, How to export) |
| `destructive` | `--destructive` text, no fill (in menus and rows). Filled `--destructive` with `--destructive-foreground` only inside a confirmation | "Delete", "Discard" |

Rules:
- Height 44 px on every size. Padding 16 px horizontal. No uppercase text.
- One `primary` per screen. Exception: a dialog may have one `primary` and one `secondary`.
- Phone: the main action of a screen or dialog is full width. Tablet and desktop: auto width, at the end of the form or in the header, right-aligned.
- Loading: the label stays, a 16 px spinner appears before it, the width does not change, and `aria-busy="true"`.
- Disabled: `--muted` fill with `--muted-foreground` text. The hint that explains the disabled state is always visible and linked with `aria-describedby`.

### 9.2 Inputs and labels

- The label is always above the field, `text-small` weight 500, `--foreground`. Placeholders are examples only (for example "0,00"), never the label.
- Field height 44 px, text 16 px, radius 12 px, 1 px `--input` border, `--card` background.
- Hover: border `--foreground` at 60%. Focus: the 2 px `--ring` outline.
- Help text: `text-small`, `--muted-foreground`, below the field.
- Error: `--destructive` text with a `CircleAlert` icon, below the field, specific ("Enter an amount greater than 0"). The field gets `aria-invalid`.
- Money input: `inputmode="decimal"`, the currency "kr" shown at the end of the field as text (not a symbol-only control). Decimal separator follows the locale.
- Native selects on every width (the platform picker is the calm choice on phones). The category picker is a native select, not a combobox, in the minimal UI.

### 9.3 Checkbox rows

- The whole row is the label and the hit area, 44 px tall minimum.
- The checkbox is 20 px, radius 6 px, 1 px `--input` border, `--primary` fill when checked, with a check icon (so colour is not the only signal).
- The label is one sentence. The helper line (if any) is `text-small` muted below it.

### 9.4 Cards

Cards are used only in three places: the upload prompt box (11.3), the report columns (11.6) and the approval panel (11.7). Everywhere else content sits on the paper with hairline dividers between rows.

- Card: `--card` fill, 1 px `--border`, radius 16 px, no shadow, padding 20 px (phone) and 24 px (md and up).
- A card never contains another card.

### 9.5 Lists (replaces tables)

Rows replace tables at every width. The same row component is used on phone and desktop.

- Row: minimum 56 px tall, 16 px vertical padding, a 1 px `--border` divider between rows, and no box.
- Layout: title and meta on the left (`min-w-0 flex-1`), amount on the right (`text-money`, `whitespace-nowrap`, right-aligned, `tabular-nums`).
- Title: `text-body-strong`, one line, truncated with an ellipsis. Meta: `text-small`, `--muted-foreground`, one line.
- A tappable row (opens a sheet) is a `button` with the full row as its hit area and a chevron at the end. A non-tappable row is plain text.
- Date groups: a `text-small` label in `--muted-foreground` with a 24 px gap above (for example "Today", "12 Nov 2026").
- The list is a `ul` with `li` rows. It has no table semantics.
- Amounts: spending shows no sign. Earnings show "+" and the meta word "Earnings" (`design-system.md` 2.5 rule 6). Imported rows show the Imported tag in the meta line.

### 9.6 Segmented control

- Track: `--muted` fill, radius 12 px, padding 4 px. Items 44 px tall, equal width.
- Selected item: `--card` fill, 1 px `--border`, `--foreground` text, weight 500. The selected item is also marked by its border, not only its fill.
- Unselected: `--muted-foreground` text.
- Semantics: `role="radiogroup"` with `role="radio"` items and `aria-checked`, because the control changes a list rather than switching a tab panel. Arrow keys move the selection.

### 9.7 Disclosure

- The trigger is a 44 px row button with the label (for example "More details", "Ended (2)") and a chevron that rotates 180 degrees when open. `aria-expanded` and `aria-controls` are set.
- Content is indented 16 px and separated from the trigger by 8 px.
- Disclosures do not nest. A disclosure that holds another disclosure is a sign the content needs a page.

### 9.8 Dialogs and bottom sheets

| Width | Container | Notes |
|---|---|---|
| 375 px | Bottom sheet, `rounded-3xl` top corners, max height 90 dvh, backdrop `bg-foreground/20` | Drag handle is decorative (not a control). Close button 44 px at the top right |
| 768 px and up | Centred dialog, max width 480 px, `rounded-2xl`, 1 px border | Close button 44 px at the top right |

Rules:
- Title is `h2` in serif `text-section-title`. The action buttons sit at the bottom: primary first (full width on phone), then the secondary.
- Focus is trapped and returned to the trigger. Escape closes.
- Destructive confirmations use `role="alertdialog"`. The title names the item ("Delete this transaction?"). The confirm button names the action ("Delete transaction"), and the cancel button says what happens to the item ("Keep transaction"). Never "OK".
- A destructive action in a form is a text button at the bottom, separated by a divider. It never sits next to the primary.

### 9.9 Badges and tags

- `text-caption`, `rounded-full`, 24 px tall, 12 px icon before the text.
- Neutral (Imported, status): 1 px `--border` outline, `--foreground` text. Icon `FileInput` for Imported.
- Space badge (`sm` and `md`): icon (`Lock` or `Users`) plus label, the space's `-subtle` fill, the space colour for the icon and text. The label is always shown.
- Status with a warning: `--warning` text with a `Clock` icon and the words ("renews in 7 days").
- Overdue: `--destructive` text with a `CircleAlert` icon and the word "overdue".

### 9.10 Inline alerts and notices

- Info and success notices: no coloured box. An icon, a sentence in `--foreground`, and a dismiss text button if it can be dismissed. Success uses `--success` on the icon and title.
- Blocking errors (an upload that failed, a save that failed): a panel with `--destructive-subtle` fill, 1 px `--destructive` border, radius 16 px, icon, a title in `--destructive` text, one or two sentences, and the one action that fixes it.
- `role="alert"` for errors. `role="status"` for notices that change, such as "Saved".

### 9.11 Toasts

- Used only for quick confirmations ("Contract saved"). Not for errors, which stay inline.
- Ink pill: `--primary` fill, `--primary-foreground` text, radius 12 px.
- Phone: 16 px above the bottom bar. Tablet and desktop: bottom right.
- Auto-dismiss after 5 s. Has a dismiss button (44 px) and `role="status"`.

### 9.12 Empty states

- Layout: centred on phone, left-aligned inside a panel on desktop. Icon 24 px in a 56 px `--muted` circle.
- Title: `text-section-title` (serif) on a page-level empty state. `text-card-title` for an inline one.
- Body: one or two sentences, `--muted-foreground`, at most 36 characters per line on phone.
- One primary button. An optional text link under it (44 px).
- Copy invites. It does not apologise. No exclamation marks.

### 9.13 Skeletons and spinners

- Skeleton: `--muted` bars with the same height and width as the final content. Pulse only without reduced motion.
- Spinner: 20 px inline (beside a button label) or 32 px on a page. A 2 px ring with a 90 degree arc in `--warm`. Always paired with visible text that says what is happening. The text is in a `role="status"` element.

### 9.14 Icons

- Set: `lucide-react` only. Stroke 1.75.
- Sizes: 16 px in tags and meta, 20 px in buttons, inputs and rows, 24 px in the bottom bar and empty states.
- Icons with a meaning have a visible text label or an `aria-label`. Decorative icons are `aria-hidden="true"`.
- Icons used: `LayoutDashboard` (Overview), `ArrowLeftRight` (Transactions), `FileText` (Contracts), `Users` (Household), `Lock` (Personal), `CircleUser` (account), `Settings` (Settings), `Upload` (file upload), `FileInput` (Imported), `Plus` (Add), `ChevronDown` (disclosure), `CircleAlert` (error), `CircleCheck` (success), `Clock` (due soon).

---

## 10. Screens: simplification (Part A)

Every screen below states what stays, what is cut or merged, and why. Wireframes show phone and desktop where the layout changes.

### 10.1 Overview (`/dashboard`)

**Purpose.** Answer two questions at a glance: how is this month going, and what is coming up.

**Keeps:** H1 "Overview", the space badge, "This month" (spent and earnings), "Coming up" (up to three rows), the single "Add" button.

**Cut or changed:**

| Item | Action | Reason |
|---|---|---|
| Import card for new users (import.md 3.1) | Replaced by one empty-state panel with one primary button | Two import calls to action on one screen compete |
| Import header action (import.md 3.2) | Removed from Overview. Upload a file lives on Transactions | One place for import, and the header stays quiet |
| First-run banner (import.md 3.3) | Removed | The panel on Overview covers the new user. A banner on every page is noise |
| "Recurring cost" stat card | Moved to the Contracts page subline | It is a contract fact, not a this-month fact |
| "Start with your bills" empty state with two links | Replaced by the single empty panel | One primary action, no repeated links |
| "Add a contract" duplicated in the header and cards | Removed. The one "Add" menu covers it | M5 |
| Upcoming list longer than three rows | Capped at three, "See all" to Contracts | Progressive disclosure |

**Empty state (Personal space, no expenses and no earnings yet).** The upload prompt (11.3) fills the main area, centred. It has the title "Start with your transactions" and the text "Upload a bank file and we will sort it for you, or add one item by hand." The wireframe is in 11.3.

- The prompt's analyse flow is the one in 11.3 and 11.9. Its "Add one by hand" link opens the spending sheet on Transactions (`/transactions?type=spending&new=1`); the Add menu there offers Earnings and Contract.
- Contracts do not hide the prompt. A household space shows its own empty state from 10.4, without the prompt (Q21).
- Once records exist, the prompt is gone from Overview. Uploads continue from Transactions "Upload a file".

**Populated (phone 375 px).** See section 8.3. Figures are `text-money-lg`, labels above them in `text-small` muted. The two figures sit side by side on phone because each is short.

**Populated (desktop 1280 px).** Two figures in a row, then "Coming up" as a list. The main column is 672 px wide.

**Coming up (empty).** "Nothing due in the next 30 days." as `text-body` muted, no panel.

**Approved save.** When the user approves an analysis (11.7), the Overview figures reload, and the Done state in 11.7 leads back to them. Overview is not a separate state.

### 10.2 Transactions (`/transactions`), merges Expenses and Income

**Purpose.** Every money-in and money-out record in one list. Find one, add one, see where it came from.

**Layout (phone, 375 px):**

```
+--------------------------------------------------+
| HemFin                 [Personal v]      ( RS )  |
+==================================================+
|  Transactions                                    |  h1 serif
|  [Lock] Personal                                 |
|                                                  |
|  [ Add                                       ]   |  primary, full width
|  Upload a file                                   |  secondary, 44 px
|                                                  |
|  [ All | Spending | Earnings ]                   |  segmented, 44 px
|  This month  v                         Filter >  |  native select + disclosure, 44 px
|                                                  |
|  12 Nov 2026                                     |  date group label
|  Corner Market                        64,20 kr   |  row, spending: no sign
|  Food  [Imported]                                |  meta line
|  ------------------------------------------------  |
|  Salary, Northwind Ltd             +28 500,00 kr  |  earnings: "+" sign
|  Earnings                                        |
|  ------------------------------------------------  |
|                                                  |
|  [ Show 25 more                              ]   |  ghost, 44 px
+--------------------------------------------------+
| Overview  Transactions  Contracts  Household     |
+--------------------------------------------------+
```

**Desktop (1280 px):**

```
+------------------+------------------------------------------------------------+
| (sidebar)        |  Transactions            [ Upload a file ]  [ Add ] |
|                  |  [Lock] Personal                                           |
|                  |  [ All | Spending | Earnings ]    This month v   Filter >  |
|                  |                                                            |
|                  |  12 Nov 2026                                               |
|                  |  Corner Market      Food  [Imported]          64,20 kr     |
|                  |  ------------------------------------------------------    |
|                  |  Salary, Northwind  Earnings                 +28 500,00 kr  |
|                  |  ------------------------------------------------------    |
|                  |                                 [ Show 25 more ]           |
+------------------+------------------------------------------------------------+
```

**Header actions.** On phone, "Add" is full width and "Upload a file" is a text-style secondary below it. On tablet and desktop, "Upload a file" (secondary) and "Add" (primary) sit on the right of the title row.

**The Add menu.** "Add" opens a sheet (phone) or a small menu (desktop) with three rows: "Spending" (quick add dialog), "Earnings" (add dialog), "Contract" (goes to `/contracts?new=1`). It is the one add control on the screen.

**Filters.**
- Always visible: the type switch (All, Spending, Earnings) and the period select ("This month" default, "Last 3 months", "This year", "All time").
- Behind "Filter" (disclosure): category (native select) and "Imported only" (checkbox). A chip shows an active filter ("Food ×") at 44 px.
- Removed from the screen: the applies-to filter, the contract filter (the contract detail page offers its own payments view), and the source select (replaced by the checkbox).

**Rows.** Section 9.5. Tapping a row opens the edit sheet.

**Edit and add sheet (phone) / dialog (desktop).**

```
+--------------------------------------------------+
|                   ____                           |  drag handle, decorative
| Add spending                              (X)    |  h2 serif, close 44 px
|                                                  |
| Amount                                           |
| [ 0,00                                    kr ]   |  input, 44 px, inputmode decimal
|                                                  |
| What for                                         |
| [ Corner Market                            ]     |
|                                                  |
| Category                                         |
| [ Food                                  v  ]     |  native select
|                                                  |
| Date                                             |
| [ 12 Nov 2026                           ]        |  native date input
|                                                  |
| > More details                                   |  disclosure, 44 px
|                                                  |
| [ Save                                        ]  |  primary, full width
| [ Cancel                                      ]  |  secondary, full width
|                                                  |
| Delete transaction                               |  destructive text, only when editing
+--------------------------------------------------+
```

- The four visible fields are Amount, What for, Category and Date. Category defaults to "Other". Date defaults to today.
- "More details" holds: for spending, the linked contract and the household member it applies to; for earnings, the earnings type (Salary, Benefits, Business, Other) and the member. Both are optional.
- Earnings add dialog: the same four fields with the label "Earnings" and the default category "Salary".
- Delete: a destructive text button at the bottom of the edit sheet (only when editing). It opens an alertdialog: title "Delete this transaction?", body "It is removed from your totals. You cannot undo this.", confirm "Delete transaction", cancel "Keep transaction".

**Empty state (no transactions in the space).**

- Title "No transactions yet". Body "Upload a bank file and we will sort the rows for you, or add one by hand."
- Primary "Upload a file" (goes to `/transactions/import`). Text link "Add one by hand" (opens the Add sheet).

**Filtered empty.** "Nothing matches these filters." with a ghost "Clear filters" button. Not a full empty state.

**Removed on merge.** `/expenses` and `/income` as pages. The month-grouped tables (`MonthGroups`) are replaced by date groups in a list. The separate quick-add and income dialogs are replaced by one sheet with a type field. The five-filter bar is replaced by the switch, the period and the disclosure.

**Redirects.** `/expenses` → `/transactions?type=spending`. `/expenses?new=1` → `/transactions?type=spending&new=1`. `/income` → `/transactions?type=earnings`. `/income?new=1` → `/transactions?type=earnings&new=1`. `/expenses?contract_id=X` → `/transactions?type=spending&contract=X`. Redirects are 308.

### 10.3 Contracts (`/contracts`, `/contracts/[id]`)

**Purpose.** Keep a list of the bills and subscriptions, see the next renewal, and know what is due soon.

**Page (phone, 375 px):**

```
+--------------------------------------------------+
| HemFin                 [Personal v]      ( RS )  |
+==================================================+
|  Contracts                                       |  h1 serif
|  [Lock] Personal                                 |
|  Recurring cost: 1 240,00 kr a month             |  text-small muted, one line
|                                                  |
|  [ Add a contract                           ]    |  primary, full width
|                                                  |
|  Car insurance                    1 240,00 kr    |  row
|  Insurance · renews 3 Dec 2026                   |  meta; due soon: [clock] renews in 7 days
|  ------------------------------------------------  |
|  Music streaming                    119,00 kr    |
|  Subscription · renews 2 Jan 2027                |
|  ------------------------------------------------  |
|  > Ended (2)                                     |  disclosure, collapsed
+--------------------------------------------------+
```

- The amount column shows the amount with "a month" or "a year" in the meta line, not a separate column.
- Active contracts are shown by default. Ended ones are behind the "Ended (n)" disclosure. There is no status filter. Category is the one filter, behind a "Filter" disclosure (M8).

**Desktop.** The same list, in a column 672 px wide.

**Add or edit dialog (four fields visible):**
- Name (for example "Car insurance").
- Amount, in kr, and how often (native select: each month, each year, every 3 months).
- Next renewal date.
- Notice period: moved into "More details" (the desktop label wrapping issue is gone).
- "More details": category, applies to, start date, end date, auto-renew (checkbox), notice period in days, with help text "We remind you this many days before the end date".

**Detail page (`/contracts/[id]`):**

```
+--------------------------------------------------+
| < Contracts                                       |  back link, phone
| Car insurance                                     |  h1 serif
| [Lock] Personal                                   |
| 1 240,00 kr a year · renews 3 Dec 2026            |  meta
| Notice by 3 Nov 2026                               |  one line, text-small
|                                                  |
| [ Edit                                       ]   |  secondary, full width
|                                                  |
| Payments                             See all     |  h2 + link to /transactions?contract=ID
| Insurance payment        Oct 2026     1 240,00 kr|  last five rows
|                                                  |
| > Details                                        |  disclosure
|                                                  |
| ( ... ) menu: Mark as cancelled, Delete          |  44 px menu button, top right on desktop
+--------------------------------------------------+
```

- The header holds the name, the space badge, the amount and the next renewal in one meta line, and the notice date on its own line.
- "Upcoming events" timeline: removed. Its single useful fact (next renewal and notice date) is in the header.
- "Details" (disclosure) shows the full read-only fields. "Edit" opens the same dialog as the list.
- The "..." menu holds "Mark as cancelled" or "Make active again" and "Delete contract". Delete opens an alertdialog: title "Delete {contract name}?", body "Its payments stay in your transactions, but the contract and its renewal reminders are removed.", confirm "Delete contract", cancel "Keep contract".

**Empty state.** Title "No contracts yet". Body "Add insurance, subscriptions and bills in one place. We will remind you before each one renews." Primary "Add a contract". No secondary link.

**Removed.** The FilterBar with the applies-to filter and the status filter (Category stays behind "Filter"). The "Learn how reminders work" link (its target does not exist), the upcoming events timeline, and the recurring-cost stat card on Overview (moved here).

### 10.4 Household (`/household`, `/household/new`, `/household/[spaceId]`, settings)

**Purpose.** See who is in the household and what they can see. Invite someone. Nothing else.

**`/household` (list):**

- H1 "Household". Rows: "Personal" (tap goes to the personal Overview) and each household (name, member count and the user's role as meta text).
- Empty (no household): panel. Title "Share with your family". Body "Invite a partner or family member by email. They see only what you share." Primary "Create a household".
- Footer text link: none. The switcher footer already offers "Create a household".

**`/household/[spaceId]` (one page):**

```
+--------------------------------------------------+
| < Household                                       |
| The Rizvi family                                 |  h1 serif
| [Users] Household                                |  space badge
| Members see only what you share.                 |  text-small muted, privacy line
|                                                  |
| [ Invite someone                             ]   |  primary, full width
|                                                  |
| Members                                          |  h2
| Sam (you)                             Owner      |  row, meta = role
| Priya                                 Member  (...) |  (...) = row menu, 44 px
|                                                  |
| > Pending invitations (2)                        |  disclosure
|                                                  |
| Household settings                               |  link, 44 px
+--------------------------------------------------+
```

- "Invite someone" opens the invite dialog: email, role (Member or Admin, native select, default Member), and a primary "Send invitation". The privacy line is in the dialog too: "They see only what you share."
- Row menu (44 px): "Change role", "Remove from household". Remove opens an alertdialog: title "Remove {name}?", body "They lose access to this household's records. Their own records stay with them.", confirm "Remove member", cancel "Keep member". (Wording from `households.md` 6.5, shortened.)
- "Pending invitations (n)" disclosure: each row shows the email, "Expires {date}", and two text buttons, "Resend" and "Revoke". Revoke opens the existing alertdialog from `households.md` 6.6.
- The section nav with three tabs (Members, Invitations, Settings) is removed. `/members` redirects to `/household/[spaceId]`. `/invitations` redirects to `/household/[spaceId]` and opens the pending disclosure with a `#pending` anchor.
- Under "Members (n)" two lines stay from `households.md` 6.3: "Owners and admins manage who has access." and, as a privacy disclosure for the emails shown in the rows, "Email addresses are shown to members of this household only."
- Household settings (`/household/[spaceId]/settings`) keeps rename, leave and delete as they are in `households.md` 6.7, restyled. It is reached from the link, not from a tab.

**Empty state inside a household.** Title "Only you are here for now". Body "Invite a partner or family member by email. They see only what you share." Primary "Invite someone". This keeps the copy from `households.md` 6.3, shortened.

### 10.5 Profile (`/profile`)

**Purpose.** Keep the user's name, language and phone. Manage addresses only when needed.

```
+--------------------------------------------------+
| Profile                                          |  h1 serif
|                                                  |
| Name                                             |
| [ Sam Rizvi                                ]     |
|                                                  |
| Email                                            |
| sam@example.com                  (read-only)     |  text, muted meta
|                                                  |
| Language                                         |
| [ Svenska (sv-SE)                       v ]      |  native select, 44 px
|                                                  |
| > Phone number                                   |  disclosure, collapsed when empty
|                                                  |
| > Addresses (0)                                  |  disclosure
|                                                  |
| [ Save changes                              ]    |  primary, full width on phone, auto on desktop
+--------------------------------------------------+
```

**Keeps:** name, email (read-only), language, phone (E.164 validation as today), addresses (in a disclosure).

**Cut or changed:**

| Item | Action | Reason |
|---|---|---|
| "Delete account (coming soon)" danger zone | Hidden (`features.accountDeletion = false`) | A disabled placeholder. GDPR deletion comes in Phase 10 |
| Separate section cards for profile, addresses and danger zone | One page, plain headings, disclosures | Fewer boxes |
| Phone number always visible | Shown inside a disclosure when empty, open when set | Most users do not need it on first visit |
| Addresses always visible | Disclosure "Addresses (n)" | Progressive disclosure |
| Long helper copy under each field | One line of help per field at most | Calm |

### 10.6 Settings (`/settings`, new)

**Purpose.** The few account-wide preferences that are not daily tasks.

```
+--------------------------------------------------+
| Settings                                         |  h1 serif
|                                                  |
| Appearance                                       |  h2 (section title)
| [ System | Light | Dark ]                        |  segmented, 44 px
|                                                  |
| Earnings sources                              >  |  row link, 56 px
| Recurring pay you track, such as a salary        |  meta
|                                                  |
+--------------------------------------------------+
```

- "Appearance": a segmented control. Options "System" (default), "Light", "Dark". Stored by `next-themes`. Changing it does not need a save button.
- "Earnings sources" (`/settings/earnings-sources`): the list from `/income/sources`, the add and edit dialogs unchanged in fields (name, amount, how often, start date). Shown with the shell. Empty: "No earnings sources yet", body "Add a salary or regular earnings to see them on your Overview.", primary "Add an earnings source".
- Sign out is not on this page (it lives in the account menu).

### 10.7 Sign-in and auth pages

No structural change in this ticket. They keep the layout in `app-shell.md` 7 and `auth-flows.md`, restyled with the new tokens:
- The page has no sidebar, no bottom bar and no top bar except the wordmark.
- The Google button stays the first action (Google's own button styling, not restyled as a HemFin button).
- The email form stays on the page (Q15 asks whether it should move behind a disclosure).

### 10.8 Summary: what the user sees, before and after

| Before | After |
|---|---|
| 11 navigation items, 4 groups, bell | 4 destinations, account menu |
| Expenses and income in two places | Transactions, one list |
| 5 placeholder or dead-end pages | 0 placeholders in the shell |
| 3 dashboard calls to action | 1 per screen |
| Tables on desktop, card lists on phone | Rows everywhere |
| Shadows on cards and dialogs | Hairlines only |

---

## 11. Part B: bank file analysis, after Google sign-in

Part B is the upload, analysis, report and approval flow. It needs a signed-in user. There is no anonymous path. A visitor who is not signed in sees only the landing page (11.2).

### 11.1 Journey

```
 Signed out                  Signed in (Overview with no transactions, or Transactions > Upload a file)
 S0 Landing (/)              S1 Upload prompt, empty (11.3)
 name, sentence,                  |  file chosen, consent ticked, Analyse
 Continue with Google             v
      |                      S2 Analysing (11.4) ---- E1 to E8 (11.5) back to S1 or S2
      v                           |
 Google sign-in                   v
 (auth-flows.md)            S3 Report, in memory only (11.6)
      |                           |
      +--> lands on /dashboard    +-- Review transactions (11.8, a disclosure)
                                  |
                                  +-- Save these to your account (11.7)
                                  |        |
                                  |   S4 Saving, then Done: "Imported",
                                  |      the added line and the note, then Go to Transactions or Back to Overview (figures reload)
                                  |
                                  +-- Discard, after a confirm (11.7) --> S1, empty
```

**Rules**
- The report is held in memory on the page only (import.md I2). It is never in the URL, in browser storage or on the server. A reload, a closed tab or leaving the page drops the report and the file. Nothing was saved, so nothing is lost that was not in the file.
- Nothing is saved until the user presses "Save these to your account" (11.7).
- Signed-in users who open `/` go to `/dashboard` (M14).

### 11.2 Landing page (`/`), signed out

**Purpose.** A calm first screen for a visitor. One action: continue with Google.

**Rules**
- The page shows the product name, one sentence and one button. No upload, no feature cards, no API status badge, no header link. The button is the only action (principle 1 in section 2).
- The content is centred in a column 420 px wide, in the middle of the viewport at every width. On phone it is full width with 20 px gutters.
- The button starts Google sign-in (Supabase OAuth, `auth-flows.md`) and returns the user to `/dashboard`. The button keeps Google's own branding (logo and label). Email sign-in is not offered here (HEM-031).
- While the redirect starts, the button shows "Opening Google" with `aria-busy`, and a second press is ignored.
- If Google returns an error, the user lands on `/sign-in` with the message from `auth-flows.md`.

**Phone (375 px)**

```
+--------------------------------------------------+
|                                                  |
|                                                  |
|                    HemFin                        |  h1 serif, centred
|                                                  |
|     Upload your bank transactions and get a      |  lead, text-lead, muted, centred
|     clear report of your earnings and expenses.  |
|                                                  |
|  +--------------------------------------------+  |
|  |  [G]  Continue with Google                 |  |  Google button, full width, 44 px or taller
|  +--------------------------------------------+  |
|                                                  |
|                                                  |
+--------------------------------------------------+
```

**Desktop (1280 px)** and **tablet (768 px)**: the same stack in a 420 px column, centred in the viewport.

**Copy**

| Element | Text |
|---|---|
| H1 | HemFin |
| Lead | Upload your bank transactions and get a clear report of your earnings and expenses. |
| Button | Continue with Google |
| Busy | Opening Google |

### 11.3 Upload prompt and consent

**Purpose.** One centred action on the home screen: choose a file, tick the consent, analyse.

**Where it appears**
- Overview (`/dashboard`) in the Personal space, when the space has no expenses and no earnings yet. It replaces the empty-state panel of 10.1. Contracts do not hide it.
- Transactions, "Upload a file" (`/transactions/import`). The same component, with the page title "Upload a file" (11.9).
- Not in a household space. See Q21.

**Phone (375 px), on Overview**

```
+--------------------------------------------------+
| HemFin                 [Personal v]      ( RS )  |  top bar 56 px
+--------------------------------------------------+
|  Overview                                        |  h1 serif
|  [Lock] Personal                                 |
|                                                  |
|          Start with your transactions            |  h2 serif, centred
|     Upload a bank file and we will sort it for   |  lead, centred
|     you, or add one item by hand.                |
|                                                  |
|  +--------------------------------------------+  |  prompt box, rounded 20 px
|  |                                            |  |  1 px --border, --card fill
|  |          ( upload icon, 24 px )            |  |
|  |      Drop a file here, or                  |  |
|  |                                            |  |
|  |      [ Choose file                      ]  |  |  secondary, 44 px
|  |                                            |  |
|  |   CSV or Excel (.xlsx), up to 900 KB       |  |  text-small muted
|  |                                            |  |
|  |   [file row when a file is chosen:]        |  |
|  |   [doc] bank-export-2026.csv    [Remove]   |  |  Remove is a 44 px ghost button
|  +--------------------------------------------+  |
|                                                  |
|  [ ] I agree that transaction descriptions from  |  checkbox row, 44 px
|      this file can be sent to an AI service      |
|      (Anthropic) to be read and sorted.         |
|      Only descriptions are sent, without         |  helper, text-small muted
|      amounts or dates. Long number sequences     |
|      are hidden.                                 |
|                                                  |
|  [ Analyse transactions                     ]    |  primary, full width, disabled until ready
|  Choose a file and tick the box to continue.     |  hint, text-small, linked to the button
|                                                  |
|  [lock] Processed in memory and not stored.      |  privacy line, text-small
|         It is saved only if you choose to.       |
|                                                  |
|  > How to export from your bank                  |  disclosure, 44 px
|                                                  |
|  Add one item by hand                            |  text link, 44 px
+--------------------------------------------------+
| Overview  Transactions  Contracts  Household     |  bottom bar, 4 items
+--------------------------------------------------+
```

**Desktop (1280 px)** and **tablet (768 px)**: the same block, in a column 560 px wide, centred horizontally and vertically in the main content area. The sidebar (1280 px) or rail (768 px) stays visible. On `/transactions/import` the block sits under the h1 "Upload a file" and the lead, and it is not vertically centred.

**Drag-and-drop state:** the prompt box gets a 2 px `--warm` dashed border and the text "Release to choose this file". The dashed border and the words carry the state, not the colour alone.

**Copy**

| Element | Text |
|---|---|
| H2 on Overview | Start with your transactions |
| Lead on Overview | Upload a bank file and we will sort it for you, or add one item by hand. |
| H1 on `/transactions/import` | Upload a file |
| Lead on `/transactions/import` | Add transactions from your bank. We sort them, and you check them before anything is saved. |
| Prompt | Drop a file here, or |
| Button | Choose file |
| Format hint | CSV or Excel (.xlsx), up to 900 KB |
| Drag state | Release to choose this file |
| File row remove | Remove |
| Consent label (DRAFT) | I agree that transaction descriptions from this file can be sent to an AI service (Anthropic) to be read and sorted. |
| Consent help (DRAFT) | Only descriptions are sent, without amounts or dates. Long number sequences are hidden. |
| Hint (not ready) | Choose a file and tick the box to continue. |
| Hint (box not ticked) | Tick the box to continue. |
| Hint (no file) | Choose a file to continue. |
| Primary button | Analyse transactions |
| Privacy line | Processed in memory and not stored. It is saved only if you choose to. |
| Help disclosure | How to export from your bank |
| Help text | Most banks let you download transactions from your account page, often under Export, Download or Statements. Choose CSV or Excel as the format, and pick the period you want, up to 12 months. Your bank may use different wording. |
| Text link (Overview only) | Add one item by hand |

**Rules**
- The file input is labelled "Choose a CSV or Excel file" and has `accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"`.
- Client checks before any upload: extension `.csv` or `.xlsx`, size 900 KB or less (the API limit is 900,000 bytes), not empty. Other types show E2 at once and nothing is sent. The server checks the content again, not only the name.
- **The consent box starts unticked on every visit, every time.** It is never remembered, including after a save. Analyse stays disabled until both the file and the box are ready. The consent flag is sent only with the analyse request (`ai_consent: true`).
- The analyse request goes to the signed-in route for the Personal space (16.1). The Personal space id comes from `GET /api/v1/me`.
- Choosing a second file replaces the first. "Remove" clears it.
- Keyboard: Tab to "Choose file" (Enter opens the picker), Tab to the checkbox (Space ticks), Tab to "Analyse transactions".
- The drop zone itself is not focusable, so it does not trap focus. Dragging is never required.
- Once the analysis succeeds, the report (11.6) replaces the prompt on the same page.

**States:** empty, file chosen (consent unticked), ready (file and consent), busy (11.4), error (11.5), report (11.6, replaces the prompt).

### 11.4 Analysing

**Purpose.** Show that work is happening and what kind. Say plainly that the steps are timed. Let the user cancel.

**Phone (375 px)**

```
+--------------------------------------------------+
| HemFin                 [Personal v]      ( RS )  |  shell, as on every page
+--------------------------------------------------+
|                                                  |
|                    ( spinner 32 px )             |  ring with a warm arc
|                                                  |
|           Analysing your transactions            |  h2 serif, focused on start
|                                                  |
|                 Sorting transactions             |  role="status", aria-live polite
|                                                  |
|     These steps run on a timer. They do not      |  text-small muted
|     show real progress.                          |
|                                                  |
|     Keep this page open. Nothing is saved.       |  text-small muted
|                                                  |
|                  [ Cancel ]                      |  secondary, 44 px
|                                                  |
+--------------------------------------------------+
| Overview  Transactions  Contracts  Household     |
+--------------------------------------------------+
```

**Stage lines (timed, not real progress):**

| Time from start | Line shown |
|---|---|
| 0 s | Reading your file |
| 4 s | Sorting transactions |
| 8 s | Grouping into categories |
| 12 s | Preparing your report |

After 12 s the last line stays on screen until the response comes. The lines never loop back. The timer note stays visible the whole time. The code must carry a comment that the lines are timed and are not progress.

**Rules**
- The status region announces only when the line changes, not on every tick, and the heading is not repeated.
- Focus moves to the h2 when the state starts.
- Cancel aborts the request and returns to 11.3 with the file still chosen, so Analyse can be pressed again. Nothing is saved, so no confirmation.
- The shell stays visible, so the user can leave the page. Leaving aborts the request and drops the file, with no warning, because nothing is saved. Q24 asks whether that is right.
- Client timeout: 90 s. Past that, show E6 (network or timeout).
- Under reduced motion the spinner is a static ring with a half arc and the status line is unchanged.

**Copy**

| Element | Text |
|---|---|
| H2 | Analysing your transactions |
| Stage lines | Reading your file / Sorting transactions / Grouping into categories / Preparing your report |
| Timer note | These steps run on a timer. They do not show real progress. |
| Note | Keep this page open. Nothing is saved. |
| Button | Cancel |

### 11.5 Errors

Errors replace the analysing state and return to the upload prompt, with the file still chosen unless the file itself is the problem. Each error is a blocking panel (9.10) above the consent box, with one action that fixes it.

| # | Trigger | Title | Body | Action | Keeps the file |
|---|---|---|---|---|---|
| E1 | Unreadable file (422, `unreadable_layout`, `no_rows`, `low_parse_rate`, `bad_encoding`, `too_many_rows`) | We couldn't read this file | We could not find a list of transactions in it. Check that it is the export from your bank, with one row per transaction. | Choose another file (primary) | No |
| E2 | Unsupported format (client check, or 415 `not_supported_format`) | This file type is not supported yet | CSV or Excel (.xlsx) is supported for now. Export your transactions as one of these and try again. | Choose another file | No |
| E3 | Excel cannot be opened (422 `unreadable_excel`) | We couldn't open this Excel file | If the file has a password, save a copy without it and try again. | Choose another file | No |
| E4 | Too large (client check, or 413 `file_too_large`) | This file is too large | The limit is 900 KB. Export a shorter period, such as 3 months, and try again. | Choose another file | No |
| E5 | Too many requests for this account (429, `rate_limited`) | Please wait a little | You can analyse up to 5 files an hour. Try again in {n} minutes. Your file was not sent. | "Analyse transactions" is disabled until the time passes, then enabled. The file stays. | Yes |
| E6 | Network error or timeout | We could not reach the server | Check your connection and try again. Your file was not saved. | Try again (keeps the file) | Yes |
| E7 | Service busy (503, `ai_unavailable`) | The analysis service is busy | Your file was not sent. Try again in a few minutes. | Try again (keeps the file) | Yes |
| E8 | Session ended (401) | Your session has ended | Sign in again to continue. Your file was not sent. | Continue with Google (primary) | No |

Rules:
- Minutes for E5 are rounded up from `Retry-After`. If the header is missing: "Try again later." and the button stays enabled.
- E2 is never sent to the server. Only the client check and the server's content check produce E2 for a renamed file.
- No error copy names a key, a service configuration, an IP address or a status code.
- Errors are `role="alert"`. Focus moves to the title.
- "Choose another file" clears the file. "Try again" keeps it.
- E8 ends the session. The report is in memory only, so it cannot be kept through sign-in. The user uploads the file again after signing in.

**No transactions found (a special case of E1):** when the analysis works but the file has no earnings or expense rows, show the report with both columns empty and the text "We found no transactions in this file." The approval step is not offered.

### 11.6 Report

**Purpose.** Show, in one screen, where the money came from and where it went. Group by category. Let the user open a category to see the biggest places. The approval step (11.7) sits below it.

**Phone (375 px), stacked, Earnings first**

```
+--------------------------------------------------+
| HemFin                 [Personal v]      ( RS )  |
+--------------------------------------------------+
|  Overview                                        |  h1 (on /transactions/import: "Upload a file")
|  Your report                                     |  h2 serif
|                                                  |
|  Period covered  2026-01 to 2026-10 (10 months)  |  header strip: label + value, text-small
|  Transactions    226 of 228 included              |
|                  202 expenses · 24 earnings      |
|  Amounts in SEK                                  |
|                                                  |
|  +--------------------------------------------+  |  card 1: Earnings
|  | Earnings                                   |  |  h3
|  | +31 400,00 kr                              |  |  total, text-money-lg
|  | Total earnings, 24 transactions            |  |  text-small muted
|  |--------------------------------------------|  |
|  | > Salary                                   |  |  row button, 56 px
|  |   91 %                  28 500,00 kr       |  |  share text, amount
|  | > Other earnings                           |  |
|  |   9 %                    2 900,00 kr       |  |
|  +--------------------------------------------+  |
|                                                  |
|  +--------------------------------------------+  |  card 2: Expenses
|  | Expenses                                   |  |  h3
|  | 48 210,00 kr                               |  |
|  | Total expenses, 202 transactions           |  |
|  |--------------------------------------------|  |
|  | > Groceries                                |  |
|  |   22 %                  10 610,00 kr       |  |
|  | > Housing                                  |  |
|  |   27 %                  13 004,00 kr       |  |
|  | > Medical                                  |  |
|  |   ...                                      |  |
|  | [ Show all 9 categories                 ]  |  |  ghost, 44 px
|  +--------------------------------------------+  |
|                                                  |
|  [ Approval step, 11.7, below the report ]       |
+--------------------------------------------------+
```

**Tablet (768 px) and desktop (1280 px)**

```
+------------------------------------------------------------------------------+
| Sidebar or rail          |  Overview                                         |
|                          |  Your report                                      |
|                          |  Period covered  2026-01 to 2026-10 (10 months)   |
|                          |  Transactions    226 of 228 included · 202 expenses · 24 earnings |
|                          |  Amounts in SEK                                   |
|                          |                                                   |
|                          |  +-----------------------+ +-------------------+  |
|                          |  | Earnings              | | Expenses          |  |
|                          |  | +31 400,00 kr         | | 48 210,00 kr      |  |
|                          |  | Total earnings, 24    | | Total expenses,   |  |
|                          |  |   transactions        | |   202 transactions|  |
|                          |  |-----------------------| |-------------------|  |
|                          |  | > Salary       91 %   | | > Groceries  22 % |  |
|                          |  |        28 500,00 kr   | |      10 610,00 kr |  |
|                          |  | > Other earnings 9 % | | > Housing    27 %  |  |
|                          |  |        2 900,00 kr    | |      13 004,00 kr |  |
|                          |  | (no more rows)        | | [ Show all 9 ]    |  |
|                          |  +-----------------------+ +-------------------+  |
|                          |                                                   |
|                          |  [ Approval step, 11.7: full width, below ]       |
+------------------------------------------------------------------------------+
```

**Column rules**
- Left column is Earnings and right column is Expenses from 768 px up. On phone, Earnings is first, stacked above Expenses.
- The report title is h2 "Your report". Each column is h3 ("Earnings", "Expenses"). Each category name is inside its row button, as h4.
- Each column has its total at the top, as `text-money-lg`, with a caption "Total earnings, n transactions" or "Total expenses, n transactions". Earnings totals show "+" (sign and label, per `design-system.md` 2.5). Expenses totals show no sign.
- Below the total, categories are sorted biggest first (the API sorts; the UI does not re-sort). Show the first six. A ghost button "Show all {n} categories" expands the rest. For fewer than seven, no button.
- Each category is a row button (56 px tall, chevron at the end, `aria-expanded`). The row shows the name (`text-body-strong`), the share as text ("22 %") in `text-small` muted under it, and the amount on the right (`text-money`).
- Expanded: a list of up to ten places (the cleaned merchant name, count and amount), biggest first. If the category has more places than are shown, a line "And {n} more places" (text, not a button).
- Shares are computed by the API as a share of the column total and shown with `Intl.NumberFormat("sv-SE", { style: "percent", maximumFractionDigits: 0 })`. A share under 1 percent is shown as "<1 %".
- An empty column shows the text "No earnings found in this file." or "No expenses found in this file." inside the column, `text-small` muted, with no button.
- The report is in memory only. It is not in the URL or in browser storage.

**Categories (closed list, Q6)**

| Column | Category key | Display name | Examples |
|---|---|---|---|
| Expenses | `groceries` | Grocery shopping | Supermarkets, grocers |
| Expenses | `medical` | Medical | Pharmacy, clinic, dentist |
| Expenses | `transport` | Public transport | Train, bus, tram, metro |
| Expenses | `fuel` | Gas and petrol | Petrol stations, charging |
| Expenses | `housing` | Housing | Rent, mortgage, home loan |
| Expenses | `utilities` | Utilities | Electricity, water, internet, phone |
| Expenses | `insurance` | Insurance | Home, car, health |
| Expenses | `subscriptions` | Subscriptions | Streaming, apps, memberships |
| Expenses | `dining` | Dining out | Restaurants, cafes, takeaway |
| Expenses | `shopping` | Shopping | Clothes, household goods, electronics |
| Expenses | `leisure` | Leisure | Sport, culture, travel |
| Expenses | `other` | Other | Anything the AI cannot place |
| Earnings | `salary` | Salary | Regular pay from an employer |
| Earnings | `benefits` | Benefits | Child benefit, pensions, allowances |
| Earnings | `business` | Business income | Invoices, sales from own business |
| Earnings | `refunds` | Refunds | Money returned by a shop or a bank (Q5) |
| Earnings | `other_income` | Other earnings | Anything the AI cannot place |

Category names are sentence case. The examples column is for the designer and the engineer, and is not shown to the user. The key is the API's name for the group (16.1).

### 11.7 Approval step: "Save these to your account"

**Purpose.** Let the user check the report and approve it. Nothing is saved until they press the primary button. Approval creates the records in the Personal space, with the recurring payments and income sources that were found, ticked by default.

**Phone (375 px), below the report**

```
+--------------------------------------------------+
|  +--------------------------------------------+  |  panel, 1 px --border, rounded 20 px
|  | Check before you save                      |  |  h2 serif
|  | Nothing is saved until you press the       |  |  text-body muted
|  | button below.                              |  |
|  |                                            |  |
|  | [Lock] Saves to Personal                   |  |  badge, icon and text
|  | 214 expenses · 12 earnings entries ·       |  |  breakdown, text-small
|  | 3 contracts · 1 income source              |  |
|  |                                            |  |
|  | [x] Also add 3 recurring payments as       |  |  checkbox row, ticked, 44 px
|  |     contracts                              |  |
|  | [x] Also add 1 income source               |  |  checkbox row, only when the count is over 0
|  |                                            |  |
|  | > Review the recurring payments            |  |  disclosure, 44 px
|  | > Review transactions (226)                |  |  disclosure, 11.8
|  | > Skipped rows (14)                        |  |  disclosure, only if over 0
|  |                                            |  |
|  | [ Save these to your account            ]  |  |  primary, full width
|  | [ Discard                               ]  |  |  secondary, full width
|  | You can edit or delete any of these later. |  |  text-small muted
|  +--------------------------------------------+  |
+--------------------------------------------------+
```

**Tablet (768 px) and desktop (1280 px):** the panel is full width of the report (max 960 px), below the two columns. Text on the left, "Discard" and the primary button on the right.

**Copy**

| Element | Text |
|---|---|
| Heading (h2) | Check before you save |
| Lead | Nothing is saved until you press the button below. |
| Destination badge | Saves to Personal |
| Breakdown | {n} expenses · {m} earnings entries · {k} contracts · {j} income sources. Zero counts are left out. |
| Checkbox (contracts) | Also add {n} recurring payments as contracts |
| Checkbox (income sources) | Also add {n} income sources |
| Checkbox help | Ticked means we track them. You can change them later on Contracts or in Settings. |
| Disclosure | Review the recurring payments (11.8) |
| Disclosure | Review transactions ({n}) (11.8) |
| Disclosure | Skipped rows ({n}) (11.8) |
| Primary button | Save these to your account |
| Secondary button | Discard |
| Note | You can edit or delete any of these later. Look for the Imported tag. |
| Nothing selected | Nothing is selected. Tick at least one transaction or recurring payment to save. |

**Rules**
- The primary button sends the save (16.2). It is disabled when nothing is selected, and the "Nothing is selected" line is linked to it with `aria-describedby`.
- The counts in the breakdown are the exact numbers that will be created. The browser does not add up money (import.md I9).
- **Busy.** The button reads "Saving…" at the same width, sets `aria-busy` and ignores a second press. "Discard" is disabled while saving. The spinner is static under reduced motion.
- **Done.** The report is replaced by the Done state: h2 serif "Imported", the line "Added to Personal: {n} transactions, {m} contracts, {k} income sources." (zero counts left out), and the note "You can edit or delete any of these later. Look for the Imported tag." Buttons: "Go to Transactions" (primary) and "Back to Overview" (text link, 44 px). The Overview figures reload.
- **Failure.** A blocking panel above the approval panel (`role="alert"`). Title "We could not save the import". Body "Nothing was added. Try again. Your choices are still here." Action "Try again", with the same `import_id`, so a retry cannot duplicate.
- **Session ended on save (401).** Title "Your session has ended", body "Nothing was added. Sign in again and upload the file to continue." Action "Continue with Google". The report is lost, as in E8.
- **Discard always asks first.** It opens an alertdialog, even when nothing was changed. Title "Discard this file?", body "Nothing has been saved. The file and your review are removed from this screen.", confirm "Discard" (destructive style), cancel "Keep reviewing". Confirming returns to the upload prompt, empty, and moves focus to its h1. This follows `import.md` 5.5 and the destructive-action rule.
- No other save or discard paths exist. The report has no "Start over" button outside this panel.

### 11.8 Review transactions (disclosure in the approval step)

**Purpose.** Let the user change the rows before they save: include or leave out a row, and change its category. This is the per-row review from `import.md` 5.4.4 and 5.4.5, kept as one disclosure under the approval step.

**Phone (375 px), disclosure open**

```
|  v Review transactions (226)                     |  disclosure, 44 px, aria-expanded
|  Totals cover the whole file. Changes here       |  text-small muted
|  update the counts above.                        |
|                                                  |
|  +--------------------------------------------+  |  row card (phone)
|  | [x] Import this transaction                |  |  CheckboxRow, 44 px
|  | Grocery store, Kungsholmen                 |  |  cleaned name, h4, clamped to 2 lines
|  | In your file: ICA MAXI 4431 STHLM          |  |  text-small muted
|  | [Icon] Possible duplicate                  |  |  attention tag, icon and text
|  | 12 Nov 2026 · Expense           654,00 kr  |  |  amount right, nowrap
|  | [ Grocery shopping               v ]       |  |  CategorySelect, full width, 44 px
|  +--------------------------------------------+  |
|                                                  |
|  Showing 25 of 226.                              |
|  [ Show 25 more rows (201 left)            ]     |  outline, 44 px
+--------------------------------------------------+
```

**Rules**
- Rows are the same at every width (M6): cards on phone, a simple grid of rows (date, description with tags, category, amount) from 768 px up. No table markup.
- The first 25 rows are shown, newest first. "Show 25 more rows" uses the rows already in memory, so it needs no request.
- Each row has a "Import this transaction" checkbox (phone) or a checkbox labelled "Include {description}, {date}" (wider screens, label visually hidden). It is ticked by default, except the rows below.
- **Tags** are icon plus text. They are never colour alone.

| Tag | Icon | Default | What the user does |
|---|---|---|---|
| Category to check | `CircleHelp` | Included, category "Other" | Chooses a category |
| Possible duplicate (inside the file) | `Copy` | Included | Keeps it, or unticks it |
| Possible transfer between own accounts | `ArrowLeftRight` | Not included | Ticks it to include it |
| Not imported | `CircleX` | Shown when excluded | Ticks it to include it |

- Possible duplicates and possible transfers are tags on the row. There is no separate "Needs your attention" tab (import.md 5.4.5 tabs are removed).
- **Skipped rows** (a disclosure, collapsed by default, 44 px) list the reasons with a count each, then up to 20 rows with their row number and the reason. Skipped rows are never saved and cannot be ticked (import.md I11). The note under the list says "Skipped rows are not imported."

| Reason code | Copy |
|---|---|
| `duplicate_existing` | Already in HemFin. A record with the same date, amount and description exists. |
| `zero_amount` | The amount is zero. |
| `unreadable_row` | This row could not be read. Its date or amount is missing or not valid. |

- Changing a category or unticking a row updates the breakdown and the counts in 11.7 at once. The breakdown line is `aria-live="polite"`, so it is read once after a change.
- The amount is shown as an absolute value. The file's sign becomes the word "Expense" or "Earnings" in the meta line (import.md 5.4.5).
- Focus order: the disclosure, the row checkboxes and category selects in reading order, "Show 25 more rows", then the approval buttons.

### 11.9 Entry points and the signed-in flow

**What collapses.** HEM-030 had separate import screens: a choose-file screen, an allow-AI screen, a four-step stepper, an overview for approval, a reject alert and a done step, each on its own route. This spec makes them one flow with three visible states on one page: upload prompt, analysing, report with the approval step. The mapping is:

| import.md screen | Now |
|---|---|
| 5.1 Choose file, 5.2 Allow AI reading | The upload prompt with its consent (11.3) |
| 5.3 Reading your file | The analysing state (11.4) |
| 5.4 Overview for approval | The report (11.6) and the approval step (11.7). The per-row review is the disclosure "Review transactions" (11.8) |
| 5.5 Reject alert | "Discard" with its confirm (11.7) |
| 5.6 Done | The Done state in the approval step (11.7) |

**Entry points**
- Overview, when the Personal space has no expenses and no earnings: the upload prompt (11.3), primary.
- Transactions: "Upload a file" (secondary button, every width).
- Transactions empty state: "Upload a file" (primary).
- `/transactions/import` renders the same flow inside the shell, with the h1 "Upload a file". Signed-out visitors who open it go to sign-in first.
- Not a bottom-bar or sidebar item (import.md I7). Not in the account menu.

**Rules**
- One flow, one set of components. Both routes render the same component with the same states.
- The flow is for the Personal space only (Q21).
- After Done, "Go to Transactions" and "Back to Overview" are the next steps. The Overview empty state is replaced by the figures.

**What changes from `import.md`**

| import.md | Change in this ticket | Why |
|---|---|---|
| 3.1 Dashboard import card for new users | Replaced by the upload prompt on Overview (11.3) | One primary action per screen (M5) |
| 3.2 Header action "Import from CSV" on the dashboard | Removed from Overview. Upload a file is on Transactions | M5, M9 |
| 3.3 Dismissible first-run banner | Removed | Noise on every page |
| 3.4 Links from the expense and income empty states | Replaced by the Transactions empty state (10.2) | Expenses and income are merged (M2) |
| I1 No column mapping | Kept | |
| I2 Nothing saved before approve; the review never in browser storage | Kept for every path. Nothing is saved until "Save these to your account". The report is in memory only, and a reload drops it | Owner's decision: analysis is signed-in only, so no browser storage is needed |
| I3 Consent unticked every time, required | Kept. Consent sits on the upload prompt, on the same screen as the file | Fewer screens. The requirement is unchanged |
| I4 File held in memory, never stored, never in a URL | Kept | |
| I5 Imported tag with icon and text | Kept | |
| I6 Overview and done both say records can be edited or deleted later | Kept (11.7) | |
| I7 Import is not a nav item | Kept. Reached from Overview and Transactions | |
| I8 Recurring payments and income sources ticked by default | **Changed.** Both are offered as ticked checkboxes in the approval step (11.7). Earlier the income sources were left out of this flow | Owner's decision, as in import.md. Q23 |
| I9 Counts on the button, totals for the whole file | Kept. The save button's breakdown shows the exact counts | |
| I10 Transfers excluded by default | Kept. Shown as a tag "Possible transfer" inside "Review transactions" | |
| I11 Duplicates of existing records skipped | Kept | |
| I12 422 means choose another file; network means try again | Kept | |
| Stepper (4 steps) | Removed. Three visible states on one page | Stepper is four labels for a three-state flow |
| Step 3 overview with five parts | Reduced to the two-column report, the approval step, and two disclosures ("Review transactions" and "Skipped rows") | Calm. The detail is still reachable |
| Tabs "All rows" and "Needs your attention" | Removed. Tags show attention per row | Two tabs was one too many |
| Totals card (Months covered, Expenses, Income) | Replaced by the header strip and column totals (11.6) | One source of totals |
| Reject alert "Discard import" | Replaced by "Discard", always with a confirm (11.7) | Destructive action rule; import.md 5.5 |
| Step 4 done with four links | Replaced by one panel and two links (11.7) | |
| Button "Analyse file" | "Analyse transactions" | Owner's wording |
| Page title "Import from CSV" | "Upload a file" | Plain and format-neutral |
| Limits: CSV only, 2 MB, 5,000 rows | CSV and `.xlsx`, 900 KB, 5,000 rows | Owner asked for Excel. XLSX was out of scope in import.md section 1 |

---

## 12. Imported records

- The Imported tag is `FileInput` (16 px) plus the word "Imported", in a neutral outline pill (9.9). It is never coloured.
- It shows on transactions whose source is `import`, in the meta line, first after the category. Example: "Food  [Imported]".
- The edit sheet for an imported record shows a note under the title: "Imported from a bank file. You can change or delete it." (`text-small`, with the `FileInput` icon).
- The "Imported only" checkbox is in the Filter disclosure (10.2). It replaces the source select.

---

## 13. States per screen

| Screen | Loading | Empty | Error | Partial | Success |
|---|---|---|---|---|---|
| Overview | Skeleton figures and rows | Upload prompt (11.3) in the Personal space. Household: the household empty state (10.4) | Inline alert with "Try again", page stays usable | n/a | Figures and "Coming up" |
| Transactions | Skeleton rows (5) | "No transactions yet" with Upload a file (10.2) | Inline alert with "Try again" above the list | Filtered empty with "Clear filters" | Rows |
| Transaction sheet | Fields disabled, primary shows spinner | n/a | Field errors and a blocking panel for save failures | n/a | Sheet closes, row updates, toast "Transaction saved" |
| Contracts | Skeleton rows | "No contracts yet" with Add a contract | Inline alert | n/a | List |
| Contract detail | Skeleton | "No payments yet" text under Payments | Inline alert | n/a | Detail |
| Household | Skeleton rows | "Share with your family" (list) or "Only you are here for now" (household) | Inline alert | n/a | Members list |
| Profile | Skeleton fields | n/a | Inline alert with "Try again" | n/a | "Profile saved" toast |
| Settings | Skeleton rows | n/a | Inline alert | n/a | Theme switch applies at once |
| Signed-out landing (`/`) | n/a (static) | n/a | Google error, shown on `/sign-in` (auth-flows.md) | n/a | Overview (after Google) |
| Upload prompt (11.3) | n/a | Empty prompt, consent unticked | E2 and E4 at the client; E1, E5 to E8 from the server (11.5) | n/a | Report replaces the prompt (11.6) |
| Analysing (11.4) | Timed stage lines | n/a | E1, E5 to E8 | n/a | Report |
| Report (11.6) | n/a | "No earnings found in this file." or "No expenses found in this file." in a column. Whole file empty: "We found no transactions in this file." | n/a | One column empty | Approval step visible |
| Approval step (11.7) | Saving: button "Saving…", aria-busy | Nothing selected: save disabled | Save failure panel with Try again; 401 panel | n/a | Done: "Imported" |
| Review transactions (11.8) | n/a | n/a | n/a | Skipped rows disclosure | n/a |
| Discard confirm (11.7) | n/a | n/a | n/a | n/a | Upload prompt, empty |

---

## 14. Responsive behaviour

| Screen | 375 px | 768 px | 1280 px |
|---|---|---|---|
| Shell | Top bar 56 px, bottom bar 4 slots | Collapsed rail 64 px, no top bar | Sidebar 240 px expanded, no top bar |
| Overview | One column, two figures side by side, rows full width | Main column 672 px, figures side by side | Main column 672 px beside the sidebar |
| Upload prompt (11.3) | Full width with 20 px gutters, title above | 560 px column, centred in the main area | Same as 768 |
| Transactions | One column, "Add" full width, "Upload a file" below it | Header actions on the right of the title | Same as 768 |
| Transaction sheet | Bottom sheet, full width fields | Centred dialog 480 px | Same as 768 |
| Contracts and detail | One column, rows | 672 px column | Same as 768 |
| Household | One column, invite full width | 672 px column | Same as 768 |
| Profile and Settings | One column, Save full width | 672 px column, Save auto width | Same as 768 |
| Signed-out landing (`/`) | Name, sentence and button in a column, full width with 20 px gutters, centred vertically | 420 px column, centred in the viewport | Same as 768, with the header at 64 px if one is shown |
| Analysing | Centred column | Centred column | Centred column |
| Report and approval step | Earnings then Expenses, stacked, approval panel below | Two columns (Earnings left, Expenses right), 960 px max, approval panel full width below | Same as 768 |
| Review transactions (11.8) | Cards, one column | Rows, in the 672 px column | Same as 768 |
| Done | One column | One column | One column |

Rules:
- No horizontal scroll at 375, 768 or 1280 px. Long names truncate with an ellipsis inside `min-w-0`.
- Amounts stay right-aligned and never wrap (`whitespace-nowrap`).
- The bottom bar takes up 64 px plus the safe-area inset. Page bottom padding equals the bar height, so the last row is never hidden.

---

## 15. Accessibility

- **Contrast:** section 5.3. Every text pair above was measured.
- **Tap targets:** 44 × 44 px on every button, link, row, checkbox, segment, disclosure and icon button, including the close button on sheets, the avatar, the collapse control, and "Dismiss".
- **Focus:** 2 px `--ring` outline with a 2 px offset on `:focus-visible`. Focus moves to the h2 when a state starts (analysing, saving, done) and to the h1 after Discard (the upload prompt, empty).
- **Labels:** every input has a visible label above it. The file input is labelled "Choose a CSV or Excel file". Icon-only buttons have an `aria-label`. The row button for a category is named by the category and its amount.
- **Headings:** one h1 per page in serif (Overview, Transactions, "Upload a file"). The report title is h2 "Your report". Columns are h3 ("Earnings", "Expenses"). Category names are h4 inside each row button. The approval heading is h2. Dialog titles are h2.
- **Live regions:** the analysing stage (`role="status"`, polite, changes only on a new line). The approval breakdown (`aria-live="polite"`, read once after a change). Saved notices (`role="status"`). Errors (`role="alert"`).
- **Semantics:** the segmented switch on Transactions is a radio group. The category rows are buttons with `aria-expanded`. Lists are `ul` and `li`, not tables. Tags are text with an icon.
- **Status by text and icon:** earnings show "+", spending has no sign, and each total has a caption. Warning states show a clock icon and words. The Imported tag has an icon and text.
- **Motion:** spinner is static under reduced motion. Sheets and dialogs fade. No skeleton pulse under reduced motion.
- **Language:** `lang` is set on the page. Numbers, dates and money use `Intl` with the locale (sv-SE by default). The copy is plain English, short sentences.
- **Keyboard path, landing:** Tab to "Continue with Google" and Enter starts sign-in.
- **Keyboard path, upload prompt:** Tab to Choose file, Enter opens the picker. Tab to the checkbox, Space ticks. Tab to Analyse. Escape cancels a sheet only.
- **Keyboard path, report and approval:** Tab through the Earnings rows and the Expenses rows in reading order. Enter or Space expands a row. Then the approval checkboxes, the disclosures, and the approval buttons (Save these to your account, then Discard).
- **Sidebar:** the collapse control names its action and sets `aria-expanded`. Collapsed items have tooltips with the full label.

---

## 16. API fields for the signed-in flow

Section 11 of `import.md` is the baseline (analyse, commit, dashboard, records). This section lists what the signed-in flow needs on top of it. Names follow the API's snake_case convention. Money is `{amount, currency}` with `amount` a decimal string.

The public analyse route in the earlier draft of this section is withdrawn (2026-12-20). There is no public route, no `analysis_id`, no per-IP limit, no Turnstile token, no global daily cap and no `commit-analysis` route. The flow uses the existing HEM-029 routes, which carry the same checks as every other finance route.

### 16.1 Analyse (authenticated, HEM-029 route, extended)

`POST /api/v1/spaces/{space_id}/imports/analyze` (HEM-029, `require_space_member()`). The web sends the Personal space id from `GET /api/v1/me`. A non-member gets 404 (CLAUDE.md rule 1).

Request: multipart with `file` (CSV or `.xlsx`) and `ai_consent` (boolean, must be `true`).

The response has the `import.md` 11.1 fields, plus the additions below. Where a name differs from the earlier draft, the table says so.

| Field | Type | UI use | Status |
|---|---|---|---|
| `import_id` | string (UUID) | Sent back on save. It is the idempotency key | import.md 11.1 (Q12 asks that it is in the response; it is) |
| `summary.months_covered` | `{count, from, to}` (`from` and `to` as `YYYY-MM`) | Header strip "Period covered" | Reused, import.md 11.1 |
| `summary.transactions.count` | int | Header strip "226 of 228 included" (N of M: the report count, and every analysed row) | New: the total of expense and earnings rows |
| `summary.expenses` | `{count, total: Money}` | Expenses column caption and total | Reused, import.md 11.1. Counts come from `count` |
| `summary.income` | `{count, total: Money}` | Earnings column caption and total | Reused, import.md 11.1. API name stays `income` (M13) |
| `summary.categories[]` | Expense groups: `{key, name, count, total: Money, share, items[], items_truncated, places_count}` | Expenses column rows | Extends import.md 11.1 `summary.categories[]`. `id` is now `key`, as HEM-033 names it |
| `summary.income_categories[]` | Earnings groups, same shape | Earnings column rows | New. The earnings groups of 11.6 |
| `summary.categories[].items[]` and `summary.income_categories[].items[]` | `{name, count, total: Money}`: cleaned place names, biggest first, at most 10 | Expanded row | New |
| `items_truncated` | bool | "And {n} more places" line | New. True when the group has more places than `items[]` shows |
| `places_count` | int | `n` in "And {n} more places" = `places_count` minus the items shown | New. Needed because `count` counts transactions, not places |
| `share` | decimal string, a fraction of the column total | Shown as a whole percent, "<1 %" under 1 percent | Reused, import.md 11.1. For example `"0.2200"` |
| `proposed_contracts[]` | `{proposal_id, name, amount: Money, frequency, occurrences, last_date, next_date}` | Approval step checkbox and disclosure | Reused, import.md 11.1 |
| `proposed_income_sources[]` | `{proposal_id, name, amount: Money, frequency, occurrences, last_date}` | Approval step checkbox and disclosure | Reused, import.md 11.1 |
| `rows[]` | `{row_id, date, description, original_description, amount, currency, kind, category_id, flags[], included_by_default}`. `category_id` is a group key | Held in memory for the save. Shown in "Review transactions" | Reused, import.md 11.1. Carries the group key |
| `rows[].kind` | `expense` or `income` | Amount meta word | Reused |
| `skipped[]` | `{row_number, reason_code}` | "Skipped rows" disclosure (11.8) | Reused, import.md 11.1 |
| `warnings[]` | `{code}`, for example `sheet_chosen` when an Excel file has several sheets | Text-small under the header strip, if any | New, optional |

Response headers: `Cache-Control: no-store`. The response is not logged (no file content, no rows, no descriptions in logs).

Error problem codes (RFC 7807 `type` suffixes):

| Code | HTTP | Used for |
|---|---|---|
| `consent_required` | 422 | `ai_consent` not `true` |
| `not_supported_format` | 415 | Anything other than CSV or `.xlsx` (E2) |
| `file_too_large` | 413 | Over 900 KB (E4) |
| `unreadable_excel` | 422 | Corrupt or password-protected `.xlsx` (E3) |
| `unreadable_layout`, `no_rows`, `low_parse_rate`, `bad_encoding`, `too_many_rows` | 422 | As import.md 6.2 and 6.3 (E1) |
| `rate_limited` | 429 | E5, per account. With `Retry-After` in seconds |
| `ai_unavailable` | 503 | E7. With `Retry-After` when known |
| (authentication) | 401 | E8. The session ended. Produced by the existing auth dependency |

Timeouts: the server returns 504 after its own limit (under 90 s), so the client's E6 path is used.

### 16.2 Save (authenticated, existing HEM-029 commit, unchanged)

`POST /api/v1/spaces/{personal_space_id}/imports/commit` (HEM-029). The route, the request and the response are the ones in import.md 11.2 and 11.3. Nothing is added for this flow.

| Field | Type | Source | Notes |
|---|---|---|---|
| `import_id` | string | From the analyse response | Idempotency key. A retry with the same `import_id` does not create duplicates (HEM-029) |
| `rows` | array | The report's rows, held in memory | Required, because the server keeps nothing between analyse and commit. The server re-validates every row (HEM-029) |
| `row_ids` | array | The rows the user left ticked (11.8) | As import.md 11.2 |
| `category_overrides` | array | `{row_id, category_id}` for each changed row (11.8) | As import.md 11.2 |
| `accepted_proposals` | array | `proposal_id`s the user kept ticked (11.7) | As import.md 11.2. Covers contracts and income sources |

**Category mapping.** The group keys (11.6) must map to the space's own categories when saving. Q6 decides where the mapping lives. The commit service keeps the analysis name on the record when there is no close match.

### 16.3 Commit response and dashboard (reused)

- Commit: `created.expenses`, `created.income_entries`, `created.contracts`, `created.income_sources` (import.md 11.3). Used for the Done line "Added to Personal: ...".
- Dashboard: `has_expenses_or_income` (import.md Q5, needed to choose the Overview empty state in 10.1). `this_month` spent and earnings, as HEM-023 already returns.

### 16.4 Records (reused)

- `source` on expenses and income entries (`manual` or `import`), for the Imported tag and the "Imported only" filter (import.md 11.5). Transactions reads both lists through one endpoint or two calls merged in the client. Q8 asks which.
- `contract_id` filter on the expenses list, for "See all" on the contract detail (`/transactions?contract=ID`). Already in HEM-019; no new field.

### 16.5 Summary of API work

| Area | New | Changed | Reused |
|---|---|---|---|
| Analyse (HEM-029 route) | `summary.transactions.count`, `summary.income_categories[]`, `items[]`, `items_truncated`, `places_count`, `warnings[]` | Group `id` becomes `key`. Rows carry the group key | `import_id`, months, totals, counts, shares, proposals, rows, skipped rows, 422, 413, 415, 429, 503 |
| Save (HEM-029 commit) | none | none | Route, request and response (import.md 11.2 and 11.3). Category mapping (Q6) |
| Dashboard | none (uses `has_expenses_or_income`) | none | This month |
| Records | none | none | `source`, `contract_id` filter |
| Withdrawn with the public route | Public analyse route, `analysis_id`, per-IP limit, Turnstile, global daily cap, kill switch, `commit-analysis` route | n/a | n/a |

---

## 17. Open questions for the PM

Withdrawn on 2026-12-20 with the public journey: **Q1** (report in sessionStorage), **Q2** (suggestions promise), **Q3** (anonymous abuse and cost), **Q16** (save with email, new-tab loss) and **Q17** (start over without confirmation). They are removed from the table. Their numbers are not reused, so older references stay easy to follow.

| # | Question | Designer's recommendation |
|---|---|---|
| Q4 | **Consent and privacy notice.** The consent text is DRAFT. The landing page at `/` has no privacy link. GDPR needs a notice before real users upload. | PM and legal review of 11.3 copy. Add a "Privacy" text link to the footer of `/` once the notice exists. Until then the privacy line on the upload prompt is the only notice. |
| Q5 | **Refunds.** A shop refund is a positive amount. Should it count as earnings (as shown here, category "Refunds") or reduce expenses? | Count it as earnings under "Refunds", because it is simpler and keeps both columns true to the file's signs. Revisit if the totals look wrong to testers. |
| Q6 | **Category list and mapping.** The closed list (11.6) is new. Saved records must map to the space's existing categories (finance.md 3.4). | Approve the list. Map each analysis category to the nearest seeded category in the commit service, and keep the analysis name on the record when there is no close match. |
| Q7 | **"Earnings" versus "Income".** The UI uses Earnings everywhere (M13). The API and the database keep `income`. | Approve. A glossary line in the engineering notes is enough. Swedish copy later. |
| Q8 | **Transactions and the two endpoints.** The merged list needs expenses and income together, sorted by date. | Either a new read endpoint `GET /spaces/{id}/transactions` that merges both (recommended), or two calls merged in the client. The merge needs a page size and cursor, so the server option is cleaner. Cursor pagination is required (CLAUDE.md rule 5). |
| Q9 | **Notifications bell removed.** `notifications.md` section 3 puts a bell in the top bar. M4 removes it until HEM-027 ships, then adds an Overview card. | Approve M4. If the PM prefers the bell, show it only when there are unread items, never with a zero count. |
| Q10 | **Merge of Expenses and Income (M2).** It changes HEM-022 screens and their tests. | Approve. Keep the old routes as redirects (10.2). The HEM-022 Playwright tests need new selectors. |
| Q11 | **Import review is collapsed.** HEM-030's separate review screens (import.md 5.4 to 5.6) become one flow: the report with the approval step (11.6 and 11.7). The sample list, tabs and totals card are cut to the "Review transactions" disclosure (11.8). | Approve. Per-row control stays one tap away under "Review transactions". |
| Q12 | **Default locale for money.** The design uses `sv-SE` by default and the profile locale overrides it. | Approve. The owner's report example uses Swedish formatting. |
| Q13 | **No desktop top bar.** The sidebar carries the space switcher and the account button (M9). | Approve. It keeps one chrome element per breakpoint. |
| Q14 | **Sidebar defaults.** Collapsed at 768 to 1279 px, expanded at 1280 px and up, state in the `hemfin-sidebar` cookie. | Approve. |
| Q15 | **Sign-in page.** Keep the email form on the page, or move it behind "Use email instead"? | Move it behind a disclosure, with Google first. Sign-in is Google-only (HEM-031), so the sign-in page can match the landing page. Decide before the sign-in ticket. |
| Q18 | **Delete account hidden.** Profile's disabled "Delete account" is hidden (10.5). GDPR requires a deletion route in Phase 10. | Approve hiding it. Track it in Phase 10 so it is not forgotten. |
| Q19 | **Font licensing and loading.** Source Serif 4 and Inter are both OFL, loaded through `next/font`. | Approve. No extra cost, no third-party script. |
| Q20 | **Icon stroke 1.75 and the new tokens.** The design-system values change. | Approve. `design-system.md` is updated when the web tickets land. |
| Q21 | **Household space and the save target.** The owner asked for approval to save into the Personal space. Should the upload prompt appear in a household Overview? | Show the prompt on the Personal Overview and on Transactions in Personal only. A household shows its normal empty state (10.4). Add upload to households later as a separate decision, with a space choice in the approval step. |
| Q22 | **Limits for signed-in analysis.** The per-account limit (5 files an hour, import.md 6.4) and AI cost now sit behind sign-in. The anonymous controls are withdrawn. | Keep the HEM-029 limit (5 an hour) and add no daily cap for the POC. The PM confirms the numbers before launch. |
| Q23 | **Income sources in the approval step.** The owner asked for proposed income sources. Earlier drafts left them out of this flow. | Offer them as a ticked checkbox, as in 11.7. If the PM prefers, drop the checkbox and add income sources in Settings only. |
| Q24 | **Leaving during analysis.** Leaving the page during analysing drops the file and the request, with no warning. | No warning. Nothing is saved and the file is quick to choose again. Revisit if testers lose work. |

---

## 18. Acceptance check (for the reviewer)

- [ ] Each screen in sections 8 to 11 is checked at 375, 768 and 1280 px. No horizontal scroll (`document.documentElement.scrollWidth <= clientWidth`).
- [ ] Tap targets are at least 44 × 44 px on every control in the wireframes.
- [ ] The bottom bar shows four items at 375 px only. The rail shows at 768 px. The sidebar shows at 1280 px. No top bar at 768 px and up.
- [ ] No placeholder page or label is reachable from the shell. `/notifications`, `/reports`, `/suggestions` and `/assistant` return 404 while their flags are off. `/documents` is deleted.
- [ ] The notifications bell is not in the top bar.
- [ ] `/expenses`, `/income`, `/income/sources` and the household section tabs redirect as listed.
- [ ] Every text pair in section 5.3 is at least its listed ratio in both themes.
- [ ] Shadows are removed from cards, popovers and dialogs.
- [ ] Every list is a row list. No table markup on the minimal screens.
- [ ] Signed out, `/` shows only the name, the one sentence and the "Continue with Google" button. No upload, no API status badge, no sign-in link.
- [ ] Signed in, `/` redirects to `/dashboard`.
- [ ] The upload prompt shows on the Personal Overview when there are no expenses and no earnings, and on Transactions "Upload a file". It does not show in a household space (Q21).
- [ ] The consent box is unticked on every visit and is sent only with the analyse request (`ai_consent: true`).
- [ ] The analyse and save calls use the HEM-029 routes. No request is made to a public or unauthenticated analysis route.
- [ ] The analysing stage lines are timed, and the code comment says they are not real progress.
- [ ] The report has Earnings left and Expenses right at 768 and up, and Earnings first when stacked on phone.
- [ ] Each category row is a button with `aria-expanded`, shows its share and amount, sorts biggest first, and shows at most 10 places with "And {n} more places" when there are more.
- [ ] Money uses `Intl.NumberFormat` with `sv-SE` and the SEK currency. Expenses show no sign. Earnings show "+".
- [ ] Nothing is saved before "Save these to your account". Discard asks for confirmation and saves nothing.
- [ ] Save sends the HEM-029 commit with `import_id`. A retry with the same `import_id` does not duplicate.
- [ ] No `sessionStorage`, `localStorage`, cookie or URL holds the file or the report. A reload drops the report (Playwright checks this).
- [ ] The shipped app has no `saved=1` query, no "Saving your data" route, no `hemfin.report.v1` key and no suggestions copy.
- [ ] Created records carry the Imported tag, and edit and delete work on them.
- [ ] Errors E1 to E8 match the copy in 11.5. No error copy mentions an IP address, a limit per address or Turnstile.
- [ ] DRAFT copy (the consent text) is marked for PM and legal review (Q4).

---

## 19. Several files in one analysis (HEM-040, web)

Status: Designer spec, 2026-12-21. Built after the API part of HEM-040 (`file_index`, the combined report) and after HEM-039 (the Overview welcome). Until HEM-040 ships, sections 11.3 to 11.9 describe the app. When it ships, this section replaces the rules in 19.1 and the copy switches in 19.14. Sections 1 to 18 are not rewritten.

The user chooses one or more bank files (CSV or `.xlsx`) and gets one analysis: one report, one review list, one save. One file works as before, with singular copy.

### 19.1 Decisions and what they supersede

| # | Decision | Why |
|---|---|---|
| F1 | One request carries 1 to 5 files. The web sends one `multipart` request, with the `file` field repeated once per file, in list order, and `ai_consent: true`. | HEM-040 decision: one request, one report, one save. |
| F2 | Limits: 5 files, 900 KB (900,000 bytes) per file, 2.5 MB (2,500,000 bytes) in total. The browser checks them before anything is sent. The server checks them again. | The same numbers as the API. |
| F3 | A pick adds the files that pass its checks, in the order they were picked. A file that breaks a rule is not added and is named in one notice. The rest of the list is untouched. | One bad file never costs the user the files already chosen. |
| F4 | The server is all or nothing. If one file fails on the server, the whole request fails and the failed file is named. The other files stay in the list. The user removes the failed file and analyses again. | HEM-040 decision. The list is still on screen, so nothing has to be chosen again. |
| F5 | Adding files is allowed at any time, up to the limits. The picker and drop zone stay on screen after the first file. | Users often add a second account after the first. |
| F6 | Consent stays ticked while the list has files. It is unticked when the list becomes empty, on Discard, after a save, and on every new visit. | Removing a file or getting a server error should not make the user agree again. The copy says "the files above", so the agreement follows the list on screen. See Q-A. |
| F7 | The report has one combined header and one review list. Review rows do not show their file name. Skipped rows do, because row numbers start again in each file. | HEM-040: the file name of each row's source is not needed. |
| F8 | The file names are held in memory with the report, like the file itself, so that skipped rows can name their file. Names are never in a URL, in storage or in logs. | The report stays in memory only (11.1). |
| F9 | Copy says "files" for two or more and "file" for one. | Plain words, sentence case. |
| F10 | The rate limit is 5 analyses an hour per account. A request with several files counts once. The copy says "analyses", not "files". | HEM-040 keeps the limit at 5 requests an hour. The current E5 copy ("5 files an hour") is wrong for both one file and several. |
| F11 | File sizes use one helper with decimal units (1 KB = 1,000 bytes, 1 MB = 1,000,000 bytes), a point as the decimal mark, and one decimal place for MB. Money keeps `sv-SE` (11.6). | The sizes match the byte limits, and the fixed copy "2.5 MB" reads the same everywhere. See Q-I. |
| F12 | "Upload a file" stays as the entry label (the Transactions button, the empty state and the page h1). Only the words inside the prompt say "files". | HEM-039 uses "Upload a file" as the primary label on Overview. See Q-B. |

**Superseded when HEM-040 ships:**
- 11.3: "Choosing a second file replaces the first" (now: adds, F3 and F5). The single file row (now: the chosen-files list, 19.3). The "Choose file" button (now: "Choose files", then "Add more files"). The consent reset on a new file (now F6).
- 11.5: E4 as a single-file message (now the client notice C3 and the file-scoped message in 19.7). E5 wording (F10). The "this file" wording in E6 to E8 (now "your files").
- 11.6 and 11.8: "this file" wording in the report and review (19.8, 19.9).
- 11.7: "Discard this file?" (now plural when there are several, 19.10).

### 19.2 Picker and drop zone

The block is the one in 11.3. Changes:

- The file input has `multiple`. Its label is "Choose one or more CSV or Excel files". `accept` does not change.
- The button reads "Choose files" while the list is empty and "Add more files" once it has a file. It is secondary, 44 px, full width on a phone.
- The prompt reads "Drop one or more files here, or" while the list is empty and "Drop more files here, or" once it has a file.
- Dragging over the box: the 2 px dashed `--warm` border and "Release to add these files" (the dashed border and the words carry the state, not colour alone).
- The format hint reads "CSV or Excel (.xlsx). Up to 5 files, 2.5 MB in total, 900 KB each."
- The drop zone is not focusable, so it still does not trap focus.

**Phone (375 px), empty**

```
+--------------------------------------------------+
|  +--------------------------------------------+  |  box: 1 px --border, --card, radius 20 px
|  |                                            |  |
|  |          ( upload icon, 24 px )            |  |
|  |     Drop one or more files here, or        |  |
|  |                                            |  |
|  |  [ Choose files                         ]  |  |  secondary, 44 px, full width
|  |                                            |  |
|  |  CSV or Excel (.xlsx). Up to 5 files,      |  |  text-small muted, wraps
|  |  2.5 MB in total, 900 KB each.             |  |
|  +--------------------------------------------+  |
+--------------------------------------------------+
```

**Tablet (768 px) and desktop (1280 px)**: the same box, 560 px wide. On Overview it is centred in the main area. On `/transactions/import` it sits under the h1 "Upload a file", left-aligned. The sidebar or rail stays visible.

**Keyboard:** Tab to "Choose files" (Enter opens the picker). After the picker closes, focus stays on that button.

### 19.3 The chosen-files list

The list sits inside the box, under the format hint, after a hairline. It appears only when at least one file is chosen.

- Label above the list: "Chosen files" (the 9.2 label style, `text-small`, weight 500). The list is a `ul` with `aria-labelledby` pointing at the label.
- Each row is a row from the list pattern (9.5) with `wrapTitle`, so the full name shows:
  - Title: the file name, `text-body-strong`, up to two lines. Long names without spaces break anywhere (`overflow-wrap: anywhere`). A name is never cut off silently.
  - Meta: the size, `text-small`, muted ("412 KB").
  - Trailing: a "Remove" ghost button, 44 px tall, with a visually hidden suffix so the accessible name is "Remove bank-export-2026.csv".
  - A failed file also shows the tag "Could not be read" (19.7).
- Under the list, a total line in `text-small` muted: "2 files · 1.5 MB of 2.5 MB". With one file: "1 file · 412 KB of 2.5 MB". The total line is plain text. Announcements are handled in 19.11.
- Rows are the same at every width. The list never scrolls inside the box, so five files make a longer page, not a scroll region.

**Phone (375 px), two files chosen**

```
|  +--------------------------------------------+  |
|  |  Chosen files                              |  |  label, text-small 500
|  |  ------------------------------------------ |  |
|  |  bank-export-2026-current-account.csv      |  |  name, up to 2 lines
|  |  412 KB                        [ Remove ]  |  |  44 px button
|  |  ------------------------------------------ |  |
|  |  card-statement-2026-10.xlsx               |  |
|  |  1.1 MB                        [ Remove ]  |  |
|  |  ------------------------------------------ |  |
|  |  2 files · 1.5 MB of 2.5 MB                |  |  total, text-small muted
|  +--------------------------------------------+  |
```

**Tablet and desktop:** the same rows inside the 560 px box. The row does not change with the width.

### 19.4 Limits and client messages

Checks run when a file is picked or dropped, one file at a time, in the order picked. The check reads only the name and the size. Nothing is read or sent.

| Code | When | Message | Effect |
|---|---|---|---|
| C1 | The name does not end in `.csv` or `.xlsx` | "{name} is not a CSV or Excel (.xlsx) file. It was not added." | Not added |
| C2 | The file is empty (0 bytes) | "{name} is empty. It was not added." | Not added |
| C3 | Over 900,000 bytes | "{name} is larger than 900 KB. It was not added. Export a shorter period, such as 3 months." | Not added |
| C4 | Adding it would make six or more files | "You can add up to 5 files. Not added: {names}." | Not added |
| C5 | Adding it would take the total over 2.5 MB | "Together the files would be larger than 2.5 MB. Not added: {names}." | Not added |
| C6 | Same name and size as a file already in the list | "{name} is already in the list. It was not added." | Not added |

Rules:
- Problems from one pick appear as one notice, with one line per problem. Names are joined with ", ".
- The notice is `FormMessage kind="error"` (`role="alert"`, destructive text, CircleAlert icon, 9.10). It sits under the box and above the consent box, with a "Dismiss" text button (44 px). It goes at the next pick or removal.
- A notice never clears the list, and it never uses the blocking panel with "Choose another file". That panel is for server errors only.
- Boundaries, for the tests: 900,000 bytes is accepted and 900,001 is refused (C3). A total of 2,500,000 bytes is accepted and 2,500,001 is refused (C5). Five files are accepted and the sixth is refused (C4).

**Phone (375 px), after picking a file that would take the total over the limit**

```
|  +--------------------------------------------+  |
|  | (!) Together the files would be larger     |  |  FormMessage error, role=alert
|  |     than 2.5 MB. Not added:                |  |
|  |     card-statement-2026-10.xlsx.           |  |
|  |     [ Dismiss ]                            |  |  text button, 44 px
|  +--------------------------------------------+  |
```

### 19.5 Adding more files

- After the first file, the button reads "Add more files" and the prompt reads "Drop more files here, or". The pick works as in 19.4, against the list as it is at that moment.
- Removing one file never clears the others.
- Consent (F6): the box keeps its state when files are added or removed. It becomes unticked when the list becomes empty. The hint then reads "Choose one or more files and tick the box to continue."
- Analyse is enabled when there is at least one file, the box is ticked, and no rate limit is in force. Otherwise it is disabled, with the hint in 19.14.
- Five files is not a dead end. The picker stays enabled. Trying a sixth file gives C4.

### 19.6 Analysing with several files

The screen is 11.4. Only the first stage line changes, to name the count:

| Time from start | 1 file | 2 or more files |
|---|---|---|
| 0 s | Reading your file | Reading {n} files |
| 4 s | Sorting transactions | Sorting transactions |
| 8 s | Grouping into categories | Grouping into categories |
| 12 s | Preparing your report | Preparing your report |

- The lines are timed, not real progress (11.4 and the code comment). No line says "file 2 of 3", a count of files read, or a percentage. The server answers once, so the design must not suggest otherwise.
- The timer note stays: "These steps run on a timer. They do not show real progress."
- Cancel returns to the prompt with the list and the box as they were (11.4). Nothing is saved.
- The 90 s client timeout is unchanged (E6). The worst-case time for five files is Q-G.
- Reduced motion: unchanged (a static ring, the same line).

**Phone (375 px), three files**

```
|                    ( spinner 32 px )             |
|           Analysing your transactions            |  h2, focused on start
|                  Reading 3 files                 |  role=status, changes only on a new line
|     These steps run on a timer. They do not      |
|     show real progress.                          |
|     Keep this page open. Nothing is saved.       |
|                  [ Cancel ]                      |
```

### 19.7 A file that could not be read

The server names the file that failed by its position in the request (`file_index`, 1-based, in list order, Q-F). The browser keeps the names of the files it sent, so the panel can name the file by position and by name, as the list showed it when it was sent.

**The file panel** is `ProblemPanel` (9.10, blocking, above the box), with one addition: a detail line for the file name.
- Title, h2, focus moves here: "File {n} could not be read".
- Detail line, `text-small`: the file name as it was in the list when the request was sent. This copy is kept even after removals, so the panel never names the wrong file.
- Body: the reason (the table below), then "Remove this file, then analyse again. Your other files are still here."
- Action, outline button, 44 px: "Remove this file".

**Phone (375 px)**

```
+--------------------------------------------------+
|  +--------------------------------------------+  |
|  | (!) File 2 could not be read               |  |  h2, destructive text, focus here
|  |     card-statement-2026-10.xlsx            |  |  detail line, text-small
|  |     This Excel file cannot be opened. If   |  |
|  |     the file has a password, save a copy   |  |
|  |     without it and try again.              |  |
|  |     Remove this file, then analyse again.  |  |
|  |     Your other files are still here.       |  |
|  |  [ Remove this file                     ]  |  |  outline, 44 px, full width
|  +--------------------------------------------+  |
|                                                  |
|  Chosen files                                    |
|  ------------------------------------------------ |
|  bank-export-2026-current-account.csv            |
|  412 KB                 (!) Could not be read    |  tag, icon and words, destructive text
|  ------------------------------------------------ |
|  card-statement-2026-10.xlsx                     |
|  1.1 MB                              [ Remove ]  |
+--------------------------------------------------+
```

Reasons, by server code (file-scoped, with `file_index`):

| Server reason | Title | Reason sentence |
|---|---|---|
| 422 `unreadable_layout`, `no_rows`, `low_parse_rate`, `bad_encoding`, `not_csv` (also an empty file) | File {n} could not be read | We could not find a list of transactions in it. Check that it is the export from your bank, with one row per transaction. |
| 415 `not_supported_format` | File {n} could not be read | This file type is not supported. CSV or Excel (.xlsx) is supported for now. |
| 422 `unreadable_excel` | File {n} could not be read | The API's sentence about the file, if it sends one, then: If the file has a password, save a copy without it and try again. |
| 413 `file_too_large` with `file_index` | File {n} could not be read | This file is larger than 900 KB. The limit is 900 KB for each file. |

Rules:
- The tag "Could not be read" stays on the row until the panel goes. The icon and the words carry the state, not the colour.
- The server stops at the first unreadable file, so the panel names one file. Other bad files show up on the next try (Q-H).
- "Remove this file" removes that file from the list. It clears the panel and the tag, and it moves focus to "Analyse transactions" (enabled, because the box is still ticked, F6). If that was the only file, focus goes to "Choose files" instead, since Analyse is then disabled.
- Announcement after "Remove this file": "{name} removed. {count} chosen, {size} of 2.5 MB. Analyse transactions to try again." (19.11).
- Retrying without removing the file is not offered. The same file fails the same way.

**Unindexed failures** (the server cannot name one file: the total is over 2.5 MB, the rows are over 5,000 together, or the count is over 5). The panel has no detail line and the action is "Remove a file".

| Server reason | Title | Body |
|---|---|---|
| 413, total over 2.5 MB | These files are too large together | Together they are larger than 2.5 MB. Remove a file and try again. |
| 422 `too_many_rows` | These files are too long together | Together they have more than 5,000 rows. Remove a file and try again. |
| Too many files (422 or 400, code to confirm) | You can add up to 5 files | Remove a file and try again. |

"Remove a file" clears the panel and moves focus to the Remove button of the last file. It removes nothing itself, so the user chooses which file goes.

**The other errors** keep their behaviour from 11.5, with the plural copy:

| # | Title (unchanged) | Body | Action | Keeps the list |
|---|---|---|---|---|
| E5 | Please wait a little | You can run up to 5 analyses an hour. Several files in one analysis count as one. Try again in {n} minutes. Your files were not sent. | Disabled until the time passes | Yes |
| E6 | We could not reach the server | Check your connection and try again. Your files were not saved. | Try again | Yes |
| E7 | The analysis service is busy | Your files were not sent. Try again in a few minutes. | Try again | Yes |
| E8 | Your session has ended | Sign in again to continue. Your files were not sent. | Continue with Google | No (as before) |

### 19.8 The report header for several files

The report is 11.6. The strip gets one extra row, first, when two or more files were analysed. The rest of the header and both columns are unchanged.

| Label | Value | Notes |
|---|---|---|
| Files | "3 files, one report" | Only when there are two or more files |
| Period covered | "2026-01 to 2026-11 (11 months)" | The API's combined range, from the earliest month to the latest. The browser does not compute it |
| Transactions | "226 of 228 included · 202 expenses · 24 earnings" | Combined counts |
| Currency | "Amounts in SEK" | Unchanged |

- With one file, there is no Files row and the copy is as in 11.6.
- The Earnings and Expenses columns and their categories are the combined rows, in the API's order (biggest first), as in 11.6.
- An empty column reads "No earnings found in these files." or "No expenses found in these files." (two or more files). If the whole report is empty: "We found no transactions in these files.", with "Choose other files" (secondary).
- Warnings show once each, even if several files raise the same one. Warnings do not name a file in this version (Q-L).

**Phone (375 px)**

```
|  Your report                                     |  h2
|                                                  |
|  Files           3 files, one report             |  dl, text-small, label column auto
|  Period covered  2026-01 to 2026-11 (11 months)  |
|  Transactions    226 of 228 included             |
|                  202 expenses · 24 earnings      |
|  Currency        Amounts in SEK                  |
```

### 19.9 Review rows and skipped rows

**Review rows (11.8).**
- The row list is unchanged. Rows do not show their file name (F7, Q-E).
- The line above the list reads "Totals cover all the files. Changes here update the counts above." (single file: "Totals cover the whole file. Changes here update the counts above.").
- With two or more files, one more line sits under it: "Some rows may appear in more than one file. They are marked Possible duplicate and are included by default."
- The tags are unchanged. "Possible duplicate" also covers a statement that overlaps another file.
- "Show 25 more rows" pages through the combined rows, newest first.

**Skipped rows (11.8 disclosure).**
- The summary by reason is unchanged.
- A single file keeps "Row {n}: {reason}".
- Two or more files: "{name}, row {n}: {reason}", with the name taken from the browser's list of sent names (F8). If a name is missing, which should not happen, use "File {k}, row {n}: {reason}".
- Up to 20 rows are listed across all files, in the order the server sends them (file, then row).
- The note "Skipped rows are not imported." is unchanged.

**Phone (375 px), two files, disclosure open**

```
|  v Skipped rows (3)                              |  disclosure, 44 px, aria-expanded
|    2 × The amount is zero.                       |
|    1 × This row could not be read. Its date or   |
|        amount is missing or not valid.           |
|    bank-export-2026.csv, row 14: The amount      |
|        is zero.                                  |
|    card-statement-2026-10.xlsx, row 3: This row  |
|        could not be read.                        |
|    Skipped rows are not imported.                |
```

### 19.10 Approval, Discard and Done

- The approval panel (11.7) is unchanged. Its breakdown and checkboxes use the combined counts.
- Discard: the title is "Discard these files?" with two or more files, and "Discard this file?" with one. The body is "Nothing has been saved. The files and your review are removed from this screen." (one file: "The file and your review are removed from this screen."). Confirm "Discard" and cancel "Keep reviewing" are unchanged. Discard always asks first (11.7).
- After Discard, the empty prompt is back and focus goes to the page h1 (11.7). The consent box is unticked (F6).
- Done is unchanged: "Imported", "Added to Personal: {n} transactions, {m} contracts, {k} income sources.", the note, and "Go to Transactions" and "Back to Overview". Done does not list the files.
- Save failure: unchanged ("We could not save the import", "Nothing was added. Try again. Your choices are still here.").

### 19.11 Accessibility

**Announcements.** The prompt has one visually hidden `role="status"` region (polite). Errors and notices use `role="alert"` (9.10). Sizes and counts follow the formats in 19.3 and F11.

| Event | Announced | Focus afterwards |
|---|---|---|
| Files added | "2 files added. 4 files chosen, 2.1 MB of 2.5 MB." (one file: "1 file added. 1 file chosen, 412 KB of 2.5 MB.") | Stays on the picker button |
| A pick refused (C1 to C6) | The notice text (`role="alert"`) | Stays on the picker button |
| One file removed from its row | "{name} removed. {count} chosen, {size} of 2.5 MB." | The Remove button now in the same position. If it was the last row, the new last Remove button. If no rows remain, the picker button |
| Last file removed | "{name} removed. No files chosen." | The picker button |
| "Remove this file" in the failure panel | "{name} removed. {count} chosen, {size} of 2.5 MB. Analyse transactions to try again." | "Analyse transactions", or the picker button if no files remain |
| Server failure | The panel title (`role="alert"`) | The panel title (h2), as in 9.10 |
| Analysing | The stage line, only when it changes (11.4) | The h2 "Analysing your transactions" |
| Report | None | The h2 "Your report" (11.6) |

**Keyboard.**
- Tab order: the picker button, then each file's Remove button from top to bottom, then the notice's Dismiss (if shown), then the failure panel's action (if shown), then the consent checkbox, then "Analyse transactions", then "How to export from your bank", then "Add one item by hand" (Overview only).
- Enter or Space on Remove removes that file at once. There is no confirmation. Nothing is saved, and the file can be chosen again in one pick. Q-D asks whether the PM wants a confirmation anyway.
- Every Remove button's accessible name includes the file name (19.3).
- The list is a `ul` with a label, and each file is an `li`.

**Other rules.**
- Focus ring: 2 px `--ring` with a 2 px offset (7.5).
- Tap targets, all at least 44 × 44 px: the picker button, each Remove, Dismiss, the failure action, the consent row, Analyse and the help disclosure.
- No state is shown by colour alone. The failed-file tag has an icon and words. The drag state has a dashed border and words. Notices have an icon and words.
- Reduced motion: the list changes without animation.

### 19.12 Responsive behaviour

| Element | 375 px | 768 px | 1280 px |
|---|---|---|---|
| Box (picker and drop zone) | Full width, 20 px gutters, centred text | 560 px column, centred (Overview) or left-aligned under the h1 (`/transactions/import`) | Same as 768 |
| Choose files / Add more files | Full width, 44 px | Auto width, 44 px | Same as 768 |
| Chosen-files list | Rows full width. Names wrap to two lines. Remove at the right, 44 px | Same, inside the 560 px box | Same as 768 |
| Total line | Under the list, one line or two | Same | Same |
| Notices (C1 to C6) and the failure panel | Full width under the box, action full width | 560 px, action auto width | Same as 768 |
| Report strip | Label column, value wraps | Same, within the 960 px report | Same as 768 |
| Two columns (Earnings and Expenses) | Stacked, Earnings first | Two columns, 960 px max | Same as 768 |
| Skipped rows | Wrap | Wrap | Wrap |

Rules:
- No horizontal scroll at 375, 768 or 1280 px, with five files and names of up to 120 characters.
- Names wrap inside `min-w-0`. Sizes and totals never wrap in the middle of a number (`whitespace-nowrap`).

### 19.13 States

| State | Trigger | What the user sees |
|---|---|---|
| Empty | No files | Box with "Choose files"; no list; Analyse disabled with "Choose one or more files and tick the box to continue." |
| Chosen, box unticked | One or more files, no tick | List and total; Analyse disabled with "Tick the box to continue." |
| Ready | Files and tick | Analyse enabled, no hint |
| Notice | C1 to C6 | Notice under the box; list unchanged |
| File failed | Server 422, 415, 413 with `file_index` | Failure panel with the file's name; tag on the row; "Remove this file" |
| Failed, not one file | Server 413 total, `too_many_rows`, too many files | Failure panel without a name; "Remove a file" |
| Rate limited | Server 429 | E5 panel; Analyse disabled until the time has passed; files kept |
| No reply or timeout | E6 | Panel; "Try again" keeps the files |
| Busy | E7 | Panel; "Try again" keeps the files |
| Session ended | E8 | Sign-in panel; list cleared (as before) |
| Analysing | Request sent | Timed lines (19.6); Cancel returns to the prompt with the list kept |
| Report | Success | Combined report with the Files row (two or more files) and the approval step |
| Report, empty | No rows in any file | "We found no transactions in these files." and "Choose other files" |
| Saving, Done, Discard | As 11.7 | As 11.7 with the plural copy in 19.10 |

### 19.14 Copy

The copy switch has two parts. Strings that belong to this ticket ship with HEM-040. Overview copy that HEM-039 has already written switches only when HEM-040 merges, so HEM-039's text ships unchanged until then.

| Where | Now (11.x) | With several files | Ships with |
|---|---|---|---|
| Overview lead (11.3) | Upload a bank file and we will sort it for you, or add one item by hand. | Upload one or more bank files and we will sort them for you, or add one item by hand. | HEM-040 switch, on top of HEM-039's welcome |
| Transactions empty state body (10.2) | Upload a bank file and we will sort the rows for you, or add one by hand. | Upload one or more bank files and we will sort the rows for you, or add one by hand. | HEM-040 switch |
| Input label (11.3) | Choose a CSV or Excel file | Choose one or more CSV or Excel files | HEM-040 |
| Prompt (11.3) | Drop a file here, or | Drop one or more files here, or (empty) / Drop more files here, or (with files) | HEM-040 |
| Button (11.3) | Choose file | Choose files (empty) / Add more files (with files) | HEM-040 |
| Drag state (11.3) | Release to choose this file | Release to add these files | HEM-040 |
| Format hint (11.3) | CSV or Excel (.xlsx), up to 900 KB | CSV or Excel (.xlsx). Up to 5 files, 2.5 MB in total, 900 KB each. | HEM-040 |
| List label | (none) | Chosen files | HEM-040 |
| Total line | (none) | 1 file · 412 KB of 2.5 MB / 2 files · 1.5 MB of 2.5 MB | HEM-040 |
| Remove (row) | Remove | Remove (accessible name: Remove {name}) | HEM-040 |
| Consent label (DRAFT, Q4) | I agree that transaction descriptions from this file can be sent to an AI service (Anthropic) to be read and sorted. | I agree that transaction descriptions from the files above can be sent to an AI service (Anthropic) to be read and sorted. | HEM-040 |
| Hint, no file (11.3) | Choose a file to continue. | Choose one or more files to continue. | HEM-040 |
| Hint, no file and no tick (11.3) | Choose a file and tick the box to continue. | Choose one or more files and tick the box to continue. | HEM-040 |
| Hint, no tick (11.3) | Tick the box to continue. | Tick the box to continue. (unchanged) | n/a |
| Page h1 and entry buttons (11.3, 11.9, 10.2) | Upload a file | Upload a file (unchanged, F12) | n/a |
| Page lead (11.3) | Add transactions from your bank. We sort them, and you check them before anything is saved. | Unchanged | n/a |
| Stage line 0 s (11.4) | Reading your file | Reading {n} files (one file: Reading your file) | HEM-040 |
| Notices C1 to C6 (19.4) | (none) | As 19.4 | HEM-040 |
| File failure title (11.5) | We couldn't read this file | File {n} could not be read (19.7) | HEM-040 |
| Unindexed failure titles (19.7) | (none) | These files are too large together / These files are too long together / You can add up to 5 files | HEM-040 |
| E4 body (11.5) | The limit is 900 KB. Export a shorter period, such as 3 months, and try again. | The limit is 900 KB for each file (file-scoped, 19.7). The client notice is C3 | HEM-040 |
| E5 body (11.5) | You can analyse up to 5 files an hour. Try again in {n} minutes. Your file was not sent. | You can run up to 5 analyses an hour. Several files in one analysis count as one. Try again in {n} minutes. Your files were not sent. | HEM-040 (F10) |
| E6 body (11.5) | Check your connection and try again. Your file was not saved. | Check your connection and try again. Your files were not saved. | HEM-040 |
| E7 body (11.5) | Your file was not sent. Try again in a few minutes. | Your files were not sent. Try again in a few minutes. | HEM-040 |
| E8 body (11.5) | Sign in again to continue. Your file was not sent. | Sign in again to continue. Your files were not sent. | HEM-040 |
| Too many rows, E1 title and body (code) | This file is too long / It has more than 5,000 rows. | Single: unchanged. Several (unindexed): These files are too long together / Together they have more than 5,000 rows. Remove a file and try again. | HEM-040 |
| Report strip, Files row (11.6) | (none) | Files: 3 files, one report | HEM-040 |
| Column empty (11.6) | No earnings found in this file. | No earnings found in these files. | HEM-040 |
| Whole report empty (11.6) | We found no transactions in this file. | We found no transactions in these files. | HEM-040 |
| Empty report button (11.6) | Choose another file | Choose other files | HEM-040 |
| Review line (11.8) | Totals cover the whole file. Changes here update the counts above. | Totals cover all the files. Changes here update the counts above. | HEM-040 |
| Review note (11.8, new) | (none) | Some rows may appear in more than one file. They are marked Possible duplicate and are included by default. | HEM-040 |
| Skipped row (11.8) | Row {n}: {reason} | {name}, row {n}: {reason} (fallback: File {k}, row {n}: {reason}) | HEM-040 |
| Discard title (11.7) | Discard this file? | Discard these files? (one file: unchanged) | HEM-040 |
| Discard body (11.7) | Nothing has been saved. The file and your review are removed from this screen. | Nothing has been saved. The files and your review are removed from this screen. | HEM-040 |

### 19.15 Open questions for the PM

| # | Question | Designer's recommendation |
|---|---|---|
| Q-A | **Consent across list changes (F6).** Keep the tick while files are added or removed, and clear it only when the list is empty? | Keep it. The copy says "the files above", the user sees the list, and a removal or a server error should not need a second tick. A stricter option (clear on every change) adds a tick after each change. |
| Q-B | **"Upload a file" as the entry label and page h1 (F12).** Keep it, or change to "Upload files"? | Keep it. HEM-039 uses it on Overview, and it reads right for one or many. |
| Q-C | **A pick over the limit (F3).** Add the files that fit and name the rest, or add nothing from that pick? | Add the files that fit, in order, and name the rest in the notice. It is the most useful result and the list stays predictable. |
| Q-D | **No confirmation to remove a chosen file.** Nothing is saved and one pick adds it back. The global rule asks for confirmation on destructive actions. | No confirmation. It is not a data change. If testers lose work, add a confirm to the failure panel only. |
| Q-E | **Show the file name on each review row.** Useful when two accounts are reviewed together. | Not in this ticket. It needs the file name on every row from the API. Revisit after testers use the combined review. |
| Q-F | **`file_index` is 1-based and in list order** (the position in the request). | Yes, 1-based. "File 2" is what the user sees. The API owner confirms it before the web work starts. |
| Q-G | **Time budget for five files (2.5 MB).** The timed lines stop at 12 s and the client gives up at 90 s (E6). | The API owner gives a worst-case time for five 900 KB files. If it is over about 60 s, the timer copy and the 90 s limit need a review. |
| Q-H | **The server names only the first unreadable file.** | Yes. The user fixes one file and tries again. Reporting all bad files costs more server work and more copy. |
| Q-I | **Decimal units for sizes (F11).** 1 KB = 1,000 bytes. | Yes, it matches the byte limits. A binary unit (KiB) would show 900 KB as 879 KB and confuse the copy. |
| Q-J | **E5 copy (F10).** "5 analyses an hour" replaces "5 files an hour". | Approve. The limit rule is in HEM-040 and the copy should say what is counted. Also check Q22 in 17. |
| Q-K | **A per-file summary in the report** (rows and totals for each file). | Not in this ticket. It needs API fields per file. Revisit if testers ask "which account was that". |
| Q-L | **Warnings name the file.** For example, "the second file has several sheets". | Not in this version. Warnings show once each, without a name. |
| Q-M | **An empty file (0 rows) is treated as unreadable** and fails the whole request (E1 with `file_index`). | Yes, this matches the all-or-nothing rule. An empty file is a broken export. |

### 19.16 Acceptance notes (for the reviewer and the Playwright tests)

- [ ] At 375, 768 and 1280 px, with five files and one name of 120 characters: `document.documentElement.scrollWidth <= clientWidth`. The name wraps, the size does not, and each Remove is at least 44 × 44 px.
- [ ] The file input has `multiple` and the label "Choose one or more CSV or Excel files". The button reads "Choose files" with no file and "Add more files" with one or more.
- [ ] Picking six files into an empty list adds the first five in pick order and gives C4 with the sixth's name. The sixth is not in the list.
- [ ] A file of 900,000 bytes is accepted and one of 900,001 bytes is refused with C3. A total of 2,500,000 bytes is accepted, and 2,500,001 is refused with C5 and the list is unchanged.
- [ ] A `.pdf` or `.txt` file is refused with C1 and no request is sent (checked in the network log). `.CSV` in upper case is accepted.
- [ ] A zero-byte file is refused with C2. A file with the same name and size as one in the list is refused with C6.
- [ ] Removing a middle row moves focus to the Remove button of the file that took its place. Removing the last row moves focus to the new last Remove button. Removing the only file moves focus to "Choose files".
- [ ] Adding files announces "{n} files added. ..." and removing announces "{name} removed. ..." in one `role="status"` region. Each message is announced once.
- [ ] Ticking the box and then adding a file keeps the tick. Removing every file unticks it. Analyse is disabled with no files, and enabled with files and the tick.
- [ ] Analyse sends one `multipart` request with one `file` part per file, in list order, and `ai_consent` set to `true`. Any number of files makes one request.
- [ ] Analysing shows "Reading 3 files" for three files and "Reading your file" for one. No stage line mentions a count of files read or a percentage.
- [ ] A failure with `file_index` 2 shows the title "File 2 could not be read", the name of the second file as it was when sent (also after a removal above it), and the tag "Could not be read" on that row. "Remove this file" removes that file, clears the panel and the tag, and focuses "Analyse transactions".
- [ ] A 413 with no `file_index` shows "These files are too large together". "Remove a file" focuses the last file's Remove button and removes nothing.
- [ ] The E5 copy reads "You can run up to 5 analyses an hour" and never "5 files an hour".
- [ ] A report from two files has "Files: 3 files, one report" as its first row. A report from one file has no Files row, and its copy matches 11.6.
- [ ] Skipped rows read "{name}, row {n}: {reason}" for several files and "Row {n}: {reason}" for one.
- [ ] No file name, row or report is in the URL, `localStorage`, `sessionStorage` or a cookie (the 18 check, for several files).
- [ ] The Discard title is "Discard these files?" for two or more files and "Discard this file?" for one.
- [ ] The Overview lead and the Transactions empty-state body switch to "one or more" only in the build where HEM-040 has merged. Tests use the shipped copy.
- [ ] Destructive-text contrast in the tag and notices meets 5.3 in both themes. Every state has words or an icon as well as colour.
- [ ] With reduced motion on, the list changes without animation.
