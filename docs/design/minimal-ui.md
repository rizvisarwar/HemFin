# Minimal UI and public analysis (HEM-032)

Status: v1 (HEM-032). Owner: Designer. Built by: new web tickets (numbered by the PM) on the API fields in section 16.
Supersedes, once adopted: the visual tokens in `design-system.md` sections 2 to 4, and the navigation in `app-shell.md` sections 2 to 4 and 8. Reuses, with the changes listed in section 11.11: `import.md`.
Related: `finance.md`, `households.md`, `profile.md`, `notifications.md`, `auth-flows.md`.

Example data is fictional. Names, merchants and amounts are invented. The copy marked **DRAFT** needs PM and legal review before real users see it. Copy that promises suggestions (section 11.7) also needs a PM decision (Q2).

### Amendments (PM decisions, 2026-12-20, HEM-035 review round 1)

- **7.2, temporary column exception.** The 672 px main column applies to Overview, Settings and Transactions. Until HEM-037 simplifies them, Contracts, Household (members, invitations, settings), Earnings sources and Profile may use a 960 px column from xl through an explicit opt-in (`WIDE_COLUMN_PREFIXES` in `web/src/components/layout/app-shell.tsx`). The report keeps 960 as specified. HEM-037 removes the exception.
- **9.5, tables.** The row-list rule is adopted, but `components/ui/data-table.tsx` (a `<table>` from md up) is still used by Contracts, Household members, invitations, earnings sources and the Expenses and Income lists. HEM-037 replaces every use with row lists. The acceptance check in section 18 ("no table markup") is met when HEM-037 lands.
- **10.2 and 10.4, redirects.** `/expenses`, `/income` and `/income/sources` redirect now (308). The household tab redirects (`/members`, `/invitations` to `/household/[spaceId]`) move to HEM-037 with the merged household page.
- **3.1 and 11.2, signed-out landing.** Until HEM-034 adds the upload prompt, `/` is the wordmark, one sentence ("See where your money goes.") and one "Continue with Google" button. No hero, feature cards, header links or API status. Signed-in visitors are redirected to Overview.
- **8.6, 10.5 and 10.6, Settings.** Settings has Appearance and Earnings sources. Profile (with addresses) is reached from the account menu, and sign out is in the account menu. This replaces the older HEM-035 ticket wording.

---

## 1. Purpose and scope

The owner's feedback: the product has too many features and should feel minimal, in the spirit of a calm desktop chat app. Part A makes the signed-in product smaller. Part B adds a visitor journey with no login: upload a bank file, get a report, and choose whether to save it.

| Part | What it covers | Sections |
|---|---|---|
| A. Minimal UI | Palette, type, spacing, the four destinations, the account menu, component rules, screen-by-screen cuts | 3 to 10 |
| B. Public analysis | Landing upload at `/`, consent, analysing, errors, the two-column report, the save prompt, the Google redirect, the post-login save | 11 |
| Shared | Logged-in import entry (minimal), states, responsive rules, accessibility, API fields, open questions | 11.11, 12 to 17 |

Out of scope: file types other than CSV and `.xlsx` (PDF, Word, OFX), the assistant, documents, charts on reports, the content of suggestions, and any new notification UI. Dark mode is covered by the same tokens (section 5).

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
| `/` | Marketing hero, three feature cards, API status badge in footer | none (signed-out) | Real (static) | Replaced by the upload surface (section 11.2) |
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
| `/transactions/import` | Does not exist (import.md, reached from Dashboard header and empty states) | none | New | Created (section 11.11) |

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
| M4 | **The notifications bell is removed from the top bar until HEM-027 ships.** When it ships, its unread items appear as a "Needs attention" card on Overview (max 3 rows), not as a bell. | Keeps the top bar to the space switcher and the account button. Changes `notifications.md` section 3 (section 11.11 and section 17, Q9). |
| M5 | **One primary action per screen.** Overview and Transactions show one "Add" button that opens a small menu: Spending, Earnings, Contract. | Today the header, the empty state and the dashboard each offer an add button. |
| M6 | **No tables.** Lists are rows with hairline dividers at every width. The DataTable and ResponsiveList are not used on the minimal screens. | Removes two layouts (table and card list) and keeps one row component. |
| M7 | **Forms show four fields.** The rest sits in "More details". | Most people need four fields. The notice-period and applies-to fields confuse new users. |
| M8 | **Filters: a period select and a Spending, Earnings, All switch are always visible.** Category and "Imported only" sit behind "Filter". The applies-to, contract and source filters are removed from the list. | Five filters on one screen are the main source of clutter. |
| M9 | **No sidebar groups and no desktop top bar.** The sidebar holds the wordmark, the space switcher, the four destinations and the account button. Phones keep a top bar with the wordmark, the switcher and the account button. | One chrome element per breakpoint. The space switcher stays visible. |
| M10 | **Serif for h1 and h2 only.** Sans for h3, body, labels, numbers and buttons. | Calm headings without a second voice in the data. |
| M11 | **Warm-neutral palette with one warm accent.** The space colours (teal for Personal, plum for Household) survive only as the icon colour, a 2 px line and a tint on the space badge. The label always says the space. | The space must be obvious at a glance (`design-system.md` 2.4). A fill of colour is not needed to do that. |
| M12 | **No shadows.** Hairline borders separate things. Dialogs and sheets use a backdrop tint. | Matches the calm direction. Dark mode works without shadow. |
| M13 | **"Income" becomes "Earnings" in UI copy.** The API field stays `income`. | "Earnings" is the owner's word for the report and reads plainer. Q7 asks the PM to confirm. |
| M14 | **Public upload lives at `/`.** A signed-in user who opens `/` is redirected to `/dashboard`. | The owner asked for the upload to be the front door for visitors. |
| M15 | **Tap targets stay at 44 px.** Icon stroke is 1.75 (was 2) for a lighter look. | The stroke change is small and does not affect legibility. |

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

Cards are used only in three places: the prompt box on the public landing, the report columns, and the empty-state panel. Everywhere else content sits on the paper with hairline dividers between rows.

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

**Empty state (no spending, no earnings, no contracts).**

```
 PHONE 375 px
+--------------------------------------------------+
| HemFin                 [Personal v]      ( RS )  |
+==================================================+
|  Overview                                        |
|  [Lock] Personal                                 |
|                                                  |
|  +--------------------------------------------+  |
|  | ( upload icon, 56 px circle )              |  |
|  |                                            |  |
|  | Start with your transactions               |  |  h2 serif
|  | Upload a bank file and we will sort it     |  |
|  | for you, or add one item by hand.          |  |
|  |                                            |  |
|  | [ Upload a file                         ]  |  |  primary, full width
|  |                                            |  |
|  |            Add one by hand                 |  |  text link, 44 px
|  +--------------------------------------------+  |
|                                                  |
+--------------------------------------------------+
| Overview  Transactions  Contracts  Household     |
+--------------------------------------------------+
```

- Primary "Upload a file" goes to `/transactions/import`. "Add one by hand" opens the Add menu on Transactions (the Expense or Earnings sheet).
- Copy: title "Start with your transactions", body "Upload a bank file and we will sort it for you, or add one item by hand."

**Populated (phone 375 px).** See section 8.3. Figures are `text-money-lg`, labels above them in `text-small` muted. The two figures sit side by side on phone because each is short.

**Populated (desktop 1280 px).** Two figures in a row, then "Coming up" as a list. The main column is 672 px wide.

**Coming up (empty).** "Nothing due in the next 30 days." as `text-body` muted, no panel.

**Post-sign-in save state.** Section 11.9 adds a panel above the figures during a save. It is not a separate screen.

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
- Active contracts are shown by default. Ended ones are behind the "Ended (n)" disclosure. There is no status filter.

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

**Removed.** The FilterBar with the applies-to filter and status filter. The "Learn how reminders work" link (its target does not exist). The upcoming events timeline (see above). The recurring-cost stat card on Overview (moved here).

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

## 11. Part B: public analysis, no login

### 11.1 Journey

```
 S0 Landing (/)          S1 File chosen        S2 Consent ticked      S3 Analysing          S4 Report
 upload prompt ------>  name and size  ---->  Analyse enabled  --->  stages, timed  ---->  Earnings | Expenses
                             |                     |                    |                       |
                        E2 type not        E1/E4/E5/E6/E7         E3 errors (below)      S5 Save prompt
                        supported (client)   errors, back to S1/S2                             |
                                                                  Continue with Google          No thanks,
                                                                          |                     start over -> S0
                                                                          v
                                  S6 Google sign-in (same tab, report in sessionStorage)
                                                                          |
                                  S7 /dashboard?saved=1: "Saving your data"
                                                                          |
                                  S8 Saved: Overview with the note "Saved. You can edit or delete these records any time."
```

### 11.2 Landing page (`/`), logged out

**Purpose.** Let a visitor try the product without an account. One action: upload a file.

**Rules**
- No marketing hero, no feature cards, no API status badge. The header has the wordmark and one text link, "Sign in".
- The prompt box is centred horizontally and vertically in the viewport on tablet and desktop, and starts near the top on phone.
- Signed-in users who open `/` are redirected to `/dashboard` (M14).

**Phone (375 px)**

```
+--------------------------------------------------+
| HemFin                                  Sign in  |  header 56 px, link 44 px
+--------------------------------------------------+
|                                                  |
|            See where your money goes.            |  h1 serif, centred
|                                                  |
|     Upload a file of your bank transactions      |  lead, muted, centred
|     and get a simple report of your earnings     |
|     and expenses.                                |
|                                                  |
|  +--------------------------------------------+  |
|  |                                            |  |
|  |          ( upload icon, 24 px )            |  |  prompt box, rounded 20 px
|  |                                            |  |  1 px --border, --card fill
|  |      Drop a file here, or                  |  |
|  |                                            |  |
|  |      [ Choose file                      ]  |  |  secondary, 44 px
|  |                                            |  |
|  |   CSV or Excel (.xlsx), up to 2 MB         |  |  text-small muted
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
+--------------------------------------------------+
```

**Desktop (1280 px)** and **tablet (768 px)**: the same stack, centred in a column 560 px wide, vertically centred in the viewport. The header keeps the wordmark on the left and "Sign in" on the right. Lead text is `text-lead`. No other elements.

**Drag-and-drop state:** the prompt box gets a 2 px `--warm` dashed border and the text "Release to choose this file". The dashed border and the words carry the state, not the colour alone.

**Copy**

| Element | Text |
|---|---|
| Header link | Sign in |
| H1 | See where your money goes. |
| Lead | Upload a file of your bank transactions and get a simple report of your earnings and expenses. |
| Prompt | Drop a file here, or |
| Button | Choose file |
| Format hint | CSV or Excel (.xlsx), up to 2 MB |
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

**Rules**
- The file input is labelled "Choose a CSV or Excel file" and has `accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"`.
- Client checks before any upload: extension `.csv` or `.xlsx`, size 2 MB or less, not empty. Other types show error E2 at once and nothing is sent. The server checks the content again, not only the name.
- **The consent box starts unticked on every visit, every time.** It is never remembered, including after a save. Analyse stays disabled until both the file and the box are ready. The consent flag is sent only with the analyse request (`ai_consent: true`).
- Choosing a second file replaces the first. "Remove" clears it.
- Keyboard: Tab to "Choose file" (Enter opens the picker), Tab to the checkbox (Space ticks), Tab to "Analyse transactions".
- The drop zone itself is not focusable, so it does not trap focus. Dragging is never required.

**States:** empty, file chosen (consent unticked), ready (file and consent), busy (analysing, 11.4), error (11.5), returning with a pending report (11.7 and 11.8).

### 11.3 Consent

Consent is on the landing page, on the same screen as the file. It is not a separate step (import.md 5.2 had one). The rules from import.md I3 still hold: unticked, required, sent only with the request. See section 11.11 for the change.

### 11.4 Analysing

**Purpose.** Show that work is happening and what kind. Say plainly that the steps are timed. Let the user cancel.

**Phone (375 px)**

```
+--------------------------------------------------+
| HemFin                                  Sign in  |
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
```

**Stage lines (timed):**

| Time from start | Line shown |
|---|---|
| 0 s | Reading your file |
| 4 s | Sorting transactions |
| 8 s | Grouping into categories |
| 12 s | Preparing your report |

After 12 s the last line stays on screen until the response comes. The lines never loop back. The "not real progress" note stays visible the whole time.

**Rules**
- The status region announces only when the line changes, not on every tick, and the heading is not repeated.
- Focus moves to the h2 when the state starts.
- Cancel aborts the request and returns to S2 with the file still chosen, so Analyse can be pressed again. Nothing is saved, so no confirmation.
- Client timeout: 90 s. Past that, show E6 (network or timeout).
- Under reduced motion the spinner is a static ring with a half arc and the status line is unchanged.
- The page has no close, back or menu controls while analysing. Cancel is the only exit.

**Copy**

| Element | Text |
|---|---|
| H2 | Analysing your transactions |
| Stage lines | Reading your file / Sorting transactions / Grouping into categories / Preparing your report |
| Timer note | These steps run on a timer. They do not show real progress. |
| Note | Keep this page open. Nothing is saved. |
| Button | Cancel |

### 11.5 Errors

Errors replace the analysing state and return to the landing page with the file still chosen, unless the file itself is the problem. Each error is a blocking panel (9.10) above the consent box, with one action that fixes it.

| # | Trigger | Title | Body | Action | Keeps the file |
|---|---|---|---|---|---|
| E1 | Unreadable file (422, `unreadable_layout`, `no_rows`, `low_parse_rate`, `bad_encoding`) | We couldn't read this file | We could not find a list of transactions in it. Check that it is the export from your bank, with one row per transaction. | Choose another file (primary) | No |
| E2 | Unsupported format (client check, or 415 `not_supported_format`) | This file type is not supported yet | CSV or Excel (.xlsx) is supported for now. Export your transactions as one of these and try again. | Choose another file | No |
| E3 | Excel cannot be opened (422 `unreadable_excel`) | We couldn't open this Excel file | If the file has a password, save a copy without it and try again. | Choose another file | No |
| E4 | Too large (client check, or 413 `file_too_large`) | This file is too large | The limit is 2 MB. Export a shorter period, such as 3 months, and try again. | Choose another file | No |
| E5 | Too many requests (429, `rate_limited`) | Please wait a little | You have made several analyses in a short time. Try again in {n} minutes. Your file was not sent. | "Analyse transactions" is disabled until the time passes, then enabled. The file stays. | Yes |
| E6 | Network error or timeout | We could not reach the server | Check your connection and try again. Your file was not saved. | Try again (keeps the file) | Yes |
| E7 | Service busy (503, `ai_unavailable`) | The analysis service is busy | Your file was not sent. Try again in a few minutes. | Try again (keeps the file) | Yes |

Rules:
- Minutes for E5 are rounded up from `Retry-After`. If the header is missing: "Try again later." and the button stays enabled.
- E2 is never sent to the server. Only the client check and the server's content check produce E2 for a renamed file.
- No error copy names a key, a service configuration or a status code.
- Errors are `role="alert"`. Focus moves to the title.
- "Choose another file" clears the file. "Try again" keeps it.

**No transactions found (a special case of E1):** when the analysis works but the file has no income or expense rows, show the report with both columns empty and the text "We found no transactions in this file." Save is not offered.

### 11.6 Report

**Purpose.** Show, in one screen, where the money came from and where it went. Group by category. Let the user open a category to see the biggest places.

**Phone (375 px), stacked, Earnings first**

```
+--------------------------------------------------+
| HemFin                                  Sign in  |
+--------------------------------------------------+
|  Your report                                     |  h1 serif
|                                                  |
|  Period covered  Jan 2026 to Oct 2026 (10 months)|  header strip: label + value, text-small
|  Transactions    226 · 202 expenses · 24 earnings|
|  Amounts in SEK                                  |
|                                                  |
|  +--------------------------------------------+  |  card 1: Earnings
|  | Earnings                                   |  |  h2 serif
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
|  | Expenses                                   |  |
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
|  +--------------------------------------------+  |  save panel (11.7)
|  | Save this and get suggestions on cost      |  |
|  | savings and earnings.                      |  |
|  | Create an account to keep these records.   |  |
|  | You can edit or delete them any time.      |  |
|  |                                            |  |
|  | [ Continue with Google                  ]  |  |  primary, full width
|  | [ No thanks, start over                 ]  |  |  secondary, full width
|  | Your report stays in your browser until    |  |  text-small muted
|  | you save it or close the tab.              |  |
|  +--------------------------------------------+  |
|                                                  |
+--------------------------------------------------+
```

**Tablet (768 px) and desktop (1280 px)**

```
+------------------------------------------------------------------------------+
| HemFin                                                            Sign in    |
+------------------------------------------------------------------------------+
|  Your report                                                                 |
|  Period covered  Jan 2026 to Oct 2026 (10 months)                            |
|  Transactions    226 · 202 expenses · 24 earnings          Amounts in SEK    |
|                                                                              |
|  +-----------------------------------+  +-----------------------------------+ |
|  | Earnings                          |  | Expenses                          | |
|  | +31 400,00 kr                     |  | 48 210,00 kr                      | |
|  | Total earnings, 24 transactions   |  | Total expenses, 202 transactions  | |
|  |-----------------------------------|  |-----------------------------------| |
|  | > Salary              91 %        |  | > Groceries           22 %        | |
|  |                  28 500,00 kr     |  |                   10 610,00 kr    | |
|  | > Other earnings       9 %        |  | > Housing             27 %        | |
|  |                   2 900,00 kr     |  |                   13 004,00 kr    | |
|  |                                   |  | > Medical              ...        | |
|  | (no more rows)                    |  | [ Show all 9 categories ]         | |
|  +-----------------------------------+  +-----------------------------------+ |
|                                                                              |
|  [ Save panel, 11.7: text left, buttons right at md and up ]                 |
+------------------------------------------------------------------------------+
```

**Column rules**
- Left column is Earnings and right column is Expenses on tablet and desktop. On phone, Earnings is first, stacked above Expenses.
- Each column has its total at the top, as `text-money-lg`, with a caption "Total earnings, n transactions" or "Total expenses, n transactions". Earnings totals show "+" (sign and label, per `design-system.md` 2.5). Expenses totals show no sign.
- Below the total, categories are sorted biggest first (the API sorts; the UI does not re-sort). Show the first six. A ghost button "Show all {n} categories" expands the rest. For fewer than seven, no button.
- Each category is a row button (56 px tall, chevron at the end, `aria-expanded`). The row shows the name (`text-body-strong`), the share as text ("22 %") in `text-small` muted under it, and the amount on the right (`text-money`).
- Expanded: a list of up to ten places (the cleaned merchant name, count and amount), biggest first. If the category has more than ten, a line "And {n} more places" (text, not a button).
- Shares are computed by the API as a share of the column total and shown with `Intl.NumberFormat("sv-SE", { style: "percent", maximumFractionDigits: 0 })`. A share under 1 percent is shown as "<1 %".
- An empty column shows the text "No earnings found in this file." or "No expenses found in this file." inside the column, `text-small` muted, with no button.

**Categories (closed list, Q6)**

| Column | Category id | Display name | Examples |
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

Category names are sentence case. The examples column is for the designer and the engineer, and is not shown to the user.

### 11.7 Save prompt

**Purpose.** Offer to keep the report and say what an account adds, without pressure. The user decides with one tap.

**Copy (exact)**

| Element | Text |
|---|---|
| Heading (h2) | Save this report |
| Lead | Save this and get suggestions on cost savings and earnings. |
| Second line | Create an account to keep these records. You can edit or delete them any time. |
| Primary button | Continue with Google |
| Secondary button | No thanks, start over |
| Under secondary | Nothing is stored if you start over. |
| Persistence note | Your report stays in your browser until you save it or close the tab. |

**Rules**
- The primary button starts Google sign-in (Supabase OAuth, the existing flow in `auth-flows.md`). The button keeps Google's own branding (logo and label).
- "No thanks, start over" clears the stored report (11.8), clears the report from the screen, and returns to S0 with the upload prompt empty. No confirmation dialog: nothing is stored, and the file must be chosen again anyway. Q17 asks the PM to confirm this.
- The save panel is one panel, not a modal, and it is below the report on all widths. It is not repeated at the top.
- Too-large report (over 4 MB as JSON, see 11.8): the Google button is disabled and the lead says "This report is too large to keep through sign-in. Upload a shorter period to save it." The start-over button stays.
- The lead sentence promises suggestions. Q2 asks the PM to confirm that copy, because suggestions depend on Phase 7.

### 11.8 Holding the report across the Google redirect

Sign-in redirects the browser away from HemFin, so the in-memory report would be lost. The report is kept in `sessionStorage` for this purpose only.

| Rule | Detail |
|---|---|
| Key | `hemfin.report.v1` |
| Holds | The report as returned by the analyse call (totals, categories, places and the cleaned rows with categories). **Never the file, never the raw CSV or Excel content, never a token.** |
| Written | When the report is shown (S4). Replaced when a new file is analysed |
| Expiry | 15 minutes after the report was created (`expires_at` stored in the value). Expired values are removed on the next read, silently |
| Cleared | After a successful save. On "No thanks, start over". On expiry. When the user chooses another file. When the tab closes (sessionStorage behaviour) |
| Size limit | If the serialised value is over 4 MB, it is not stored and the save panel shows the too-large message (11.7) |
| Validation | On every read, the value must match schema version 1. Anything else is cleared and the landing page shows as empty |
| Redirect | `signInWithOAuth` with `redirectTo` set to `/auth/callback?next=` followed by the URL-encoded `/dashboard?saved=1`. The same tab returns to HemFin, so sessionStorage is still there |
| Cancelled sign-in | If Google returns an error, the user lands on `/sign-in` with the report still stored. Returning to `/` shows the report again with the save panel and the notice "Sign-in was cancelled. Your report is still here." |
| Reload in the same tab | Within the 15 minutes, `/` shows the report again with the save panel |
| New tab | Nothing. The report is not in the new tab (accepted, Q16) |

The stored value is a JSON object: `{ "v": 1, "analysis_id": "<uuid>", "created_at": "<iso>", "expires_at": "<iso>", "report": { ... } }`. The `analysis_id` is the idempotency key for the save (section 16).

**Copy for the notices**

| Situation | Text |
|---|---|
| Stored and visible | Your report stays in your browser until you save it or close the tab. |
| Cancelled sign-in | Sign-in was cancelled. Your report is still here. |
| Expired on return | Your report has expired and was not saved. Upload the file again to see it. |

### 11.9 After sign-in: "Saving your data" and the Overview

**Route:** `/dashboard?saved=1`. The query has no data in it.

**Steps**
1. The Overview loads for the signed-in user. The personal space is the active space after sign-in (the cookie is set to the personal space if no other space was saved).
2. If `saved=1` and a valid stored report exists, the Overview shows the saving panel at the top, above the figures. The rest of the Overview shows skeletons.
3. The client sends the save request (section 16) with the personal space id from `/me`, the `analysis_id` as the idempotency key, and the report rows.
4. On success: the stored report is cleared, the panel is replaced by the notice below, and the Overview figures reload.

**Saving panel (phone 375 px)**

```
+--------------------------------------------------+
|  +--------------------------------------------+  |
|  | ( spinner 32 px )                          |  |
|  | Saving your data                           |  |  h2 serif
|  | Adding your report to your personal space. |  |  text-body muted
|  | This takes a moment.                       |  |
|  +--------------------------------------------+  |
|                                                  |
|  This month (skeleton)                           |
+--------------------------------------------------+
```

**Success notice (dismissible, `role="status"`)**

```
|  [CircleCheck] Saved. You can edit or delete these records any time.   Dismiss |
```

- Copy: "Saved. You can edit or delete these records any time." The "Dismiss" text button is 44 px.
- The notice stays until dismissed. It is not a toast, because it explains what changed.

**Failure (`role="alert"`)**

- Title: "We could not save your data"
- Body: "Nothing was lost. Your report is still here for 15 minutes."
- Buttons: "Try again" (primary, same idempotency key, so a retry cannot duplicate) and "Start over" (secondary, clears the stored report).

**Expired on return.** The Overview shows an info notice: "Your report has expired and was not saved. Upload the file again to see it." with a text link "Upload a file" to `/transactions/import`.

**Records after save.** Saved transactions carry the Imported tag (section 12). Contracts from recurring payments are not created by the public path (the save prompt does not offer them). The user can add contracts later.

### 11.10 Copy: post-sign-in states

| State | Text |
|---|---|
| Saving title | Saving your data |
| Saving body | Adding your report to your personal space. This takes a moment. |
| Saved notice | Saved. You can edit or delete these records any time. |
| Failure title | We could not save your data |
| Failure body | Nothing was lost. Your report is still here for 15 minutes. |
| Expired | Your report has expired and was not saved. Upload the file again to see it. |

### 11.11 Logged-in import (minimal) and what changes from import.md

Signed-in users keep an import path for later files. It uses the same upload, consent, analysing, errors and report pieces as the public journey, inside the shell.

**Entry points**
- Transactions: "Upload a file" (secondary button), on every width.
- Overview empty state: "Upload a file" (primary).
- Transactions empty state: "Upload a file" (primary).

**Screen: `/transactions/import`**
- H1 "Upload a file". Description (`text-lead` muted): "Add transactions from your bank. We sort them, and you check them before anything is saved."
- The same prompt box, checkbox, button and privacy line as 11.2.
- Analysing and error states: 11.4 and 11.5.
- Report: 11.6, inside the shell (max 960 px, two columns from 768 px).
- Below the report, the save panel for a signed-in user (replaces 11.7):

| Element | Text |
|---|---|
| Heading (h2) | Add to Personal |
| Primary button | Add {n} transactions |
| Recurring checkbox | Also add {n} recurring payments as contracts (ticked by default) |
| Disclosure | Review the recurring payments |
| Disclosure | Review transactions ({n}) |
| Secondary | Cancel |
| Note | You can edit or delete any of these later. Look for the Imported tag. |

- "Review transactions" is a disclosure. It opens the row list with a checkbox per row and a category select per row. Possible duplicates and possible transfers are shown as tags, not in a separate panel. Rows that are not imported are listed with the tag "Not imported". Skipped rows are a disclosure "Skipped rows ({n})" with the reasons from `import.md` 5.4.4.
- "Cancel": opens an alertdialog only if the user changed a row. Title "Discard this file?", body "Nothing has been saved.", confirm "Discard", cancel "Keep reviewing". Without changes it goes straight back to the upload prompt.
- Save failure: a blocking panel above the save panel. Title "We could not save the import", body "Nothing was added. Try again. Your choices are still here." Action "Try again" (same idempotency key).
- Done state: the report is replaced by "Imported" (h2 serif), the line "Added to Personal: {n} transactions, {m} recurring payments." and the note "You can edit or delete any of these later. Look for the Imported tag." Buttons: "Go to Transactions" (primary) and "Back to Overview" (text link).

**What changes from `import.md`**

| import.md | Change in this ticket | Why |
|---|---|---|
| 3.1 Dashboard import card for new users | Replaced by the one empty-state panel on Overview (10.1) | One primary action per screen (M5) |
| 3.2 Header action "Import from CSV" on the dashboard | Removed from Overview. Upload a file is on Transactions | M5, M9 |
| 3.3 Dismissible first-run banner | Removed | Noise on every page |
| 3.4 Links from the expense and income empty states | Replaced by the Transactions empty state (10.2) | Expenses and income are merged (M2) |
| I1 No column mapping | Kept | |
| I2 Nothing saved before approve; the review never in browser storage | **Changed for the public path only.** The report (not the file) is in sessionStorage for the Google redirect, for 15 minutes (11.8). The logged-in path keeps memory only | Needed for the sign-in redirect. Q1 needs PM and privacy sign-off |
| I3 Consent unticked every time, required | Kept. Consent is on the same screen as the file, not a separate step | Fewer screens. The requirement is unchanged |
| I4 File held in memory, never stored, never in a URL | Kept | |
| I5 Imported tag with icon and text | Kept | |
| I6 Overview and done both say records can be edited or deleted later | Kept (11.9 and 11.11) | |
| I7 Import is not a nav item | Kept. Also not in the More sheet, because More is removed | import.md Q4 is answered: not in More, reached from Transactions |
| I8 Recurring payments and income sources ticked by default | Kept as one checkbox "Also add {n} recurring payments as contracts" plus a disclosure. Income sources are not offered from import in this ticket | Progressive disclosure |
| I9 Counts on the button, totals for the whole file | Kept. The button shows the count of transactions | |
| I10 Transfers excluded by default | Kept. Shown as a tag "Possible transfer" inside "Review transactions" | |
| I11 Duplicates of existing records skipped | Kept | |
| I12 422 means choose another file; network means try again | Kept | |
| Stepper (4 steps) | **Removed.** Three visible states on one screen: upload, analysing, report | Stepper is four labels for a three-screen flow |
| Step 2 "Allow AI reading" screen | Merged into the upload screen (11.2) | |
| Step 3 overview with five parts (totals, categories, proposals, attention, sample list) | Reduced to the two-column report, one checkbox for recurring payments, and two disclosures ("Review" and "Skipped rows") | Calm. The detail is still reachable |
| Totals card (Months covered, Expenses, Income) | Replaced by the header strip and column totals (11.6) | One source of totals |
| Tabs "All rows" and "Needs your attention" | Removed. Tags show attention per row | Two tabs was one too many |
| Step 4 done with four links | Replaced by one card and two links (above) | |
| Reject alert "Discard import" | Replaced by "Cancel", with a confirm only if rows changed | |
| Limits: CSV only, 2 MB, 5,000 rows | CSV and `.xlsx`, 2 MB, 5,000 rows | Owner asked for Excel. XLSX was out of scope in import.md section 1 |
| Button "Analyse file" | "Analyse transactions" | Owner's wording |
| Page title "Import from CSV" | "Upload a file" | Plain and format-neutral |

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
| Overview | Skeleton figures and rows | Panel with "Upload a file" (10.1) | Inline alert with "Try again", page stays usable | n/a | Figures and "Coming up" |
| Transactions | Skeleton rows (5) | "No transactions yet" with Upload a file (10.2) | Inline alert with "Try again" above the list | Filtered empty with "Clear filters" | Rows |
| Transaction sheet | Fields disabled, primary shows spinner | n/a | Field errors and a blocking panel for save failures | n/a | Sheet closes, row updates, toast "Transaction saved" |
| Contracts | Skeleton rows | "No contracts yet" with Add a contract | Inline alert | n/a | List |
| Contract detail | Skeleton | "No payments yet" text under Payments | Inline alert | n/a | Detail |
| Household | Skeleton rows | "Share with your family" (list) or "Only you are here for now" (household) | Inline alert | n/a | Members list |
| Profile | Skeleton fields | n/a | Inline alert with "Try again" | n/a | "Profile saved" toast |
| Settings | Skeleton rows | n/a | Inline alert | n/a | Theme switch applies at once |
| Landing (`/`) | n/a (static) | Upload prompt (11.2) | E1 to E7 (11.5) | n/a | Report (11.6) |
| Analysing (11.4) | This screen | n/a | E5 to E7 | n/a | Report |
| Report (11.6) | n/a | Columns with "No earnings found" or "No expenses found" | E1 for an unreadable file | One column empty | Report with save panel |
| Save panel (11.7) | n/a | n/a | Too-large message | n/a | Moves to S6 (Google) |
| Saving (11.9) | Saving panel | n/a | Failure panel with Try again | n/a | Saved notice |
| Import (11.11) | Analysing (11.4) | Upload prompt | E1 to E7 and the save failure | Skipped rows disclosure | Done |

---

## 14. Responsive behaviour

| Screen | 375 px | 768 px | 1280 px |
|---|---|---|---|
| Shell | Top bar 56 px, bottom bar 4 slots | Collapsed rail 64 px, no top bar | Sidebar 240 px expanded, no top bar |
| Overview | One column, two figures side by side, rows full width | Main column 672 px, figures side by side | Main column 672 px beside the sidebar |
| Transactions | One column, "Add" full width, "Upload a file" below it | Header actions on the right of the title | Same as 768 |
| Transaction sheet | Bottom sheet, full width fields | Centred dialog 480 px | Same as 768 |
| Contracts and detail | One column, rows | 672 px column | Same as 768 |
| Household | One column, invite full width | 672 px column | Same as 768 |
| Profile and Settings | One column, Save full width | 672 px column, Save auto width | Same as 768 |
| Landing (`/`) | Prompt at the top, full width with 20 px gutters | Prompt centred, 560 px wide, vertically centred | Same as 768, with the header at 64 px |
| Analysing | Centred column | Centred column | Centred column |
| Report | Earnings then Expenses, stacked, save panel below | Two columns (Earnings left, Expenses right), 960 px max | Same as 768 |
| Saving | Panel above the figures | Same | Same |
| Import review | Stacked report, "Review transactions" below | Two columns for the report, review below | Same |

Rules:
- No horizontal scroll at 375, 768 or 1280 px. Long names truncate with an ellipsis inside `min-w-0`.
- Amounts stay right-aligned and never wrap (`whitespace-nowrap`).
- The bottom bar takes up 64 px plus the safe-area inset. Page bottom padding equals the bar height, so the last row is never hidden.

---

## 15. Accessibility

- **Contrast:** section 5.3. Every text pair above was measured.
- **Tap targets:** 44 × 44 px on every button, link, row, checkbox, segment, disclosure and icon button, including the close button on sheets, the avatar, the collapse control, and "Dismiss".
- **Focus:** 2 px `--ring` outline with a 2 px offset on `:focus-visible`. Focus moves to the h2 when a state starts (analysing, saving, done) and to the h1 after a reset (landing after "start over").
- **Labels:** every input has a visible label above it. The file input is labelled "Choose a CSV or Excel file". Icon-only buttons have an `aria-label`. The row button for a category is named by the category and its amount.
- **Headings:** one h1 per page in serif. Report columns are h2 (Earnings, Expenses). Categories are h3 inside each button's name. Dialog titles are h2.
- **Live regions:** the analysing stage (`role="status"`, polite, changes only on a new line). Saved and dismissed notices (`role="status"`). Errors (`role="alert"`).
- **Semantics:** the segmented switch is a radio group. The category rows are buttons with `aria-expanded`. Lists are `ul` and `li`, not tables.
- **Status by text and icon:** earnings show "+", spending has no sign, and each total has a caption. Warning states show a clock icon and words. The Imported tag has an icon and text.
- **Motion:** spinner is static under reduced motion. Sheets and dialogs fade. No skeleton pulse under reduced motion.
- **Language:** `lang` is set on the page. Numbers, dates and money use `Intl` with the locale (sv-SE by default). The copy is plain English, short sentences.
- **Keyboard path, landing:** Tab to Choose file, Enter opens the picker. Tab to the checkbox, Space ticks. Tab to Analyse. Escape cancels a sheet only.
- **Keyboard path, report:** Tab through the Earnings rows and the Expenses rows in reading order. Enter or Space expands a row. Then the save panel buttons.
- **Sidebar:** the collapse control names its action and sets `aria-expanded`. Collapsed items have tooltips with the full label.

---

## 16. API fields beyond import.md section 11

Section 11 of `import.md` is the baseline (analyse, commit, dashboard, records). This section lists what the minimal UI and the public journey need on top of it. Names follow the API's snake_case convention. Money is `{amount, currency}` with `amount` a decimal string.

### 16.1 Public analyse (new, no auth)

`POST /api/v1/public/analyses` (name for the PM to confirm). No space, no login.

Request: multipart with `file` (CSV or `.xlsx`) and `ai_consent` (boolean, must be `true`).

| Field | Type | UI use | Notes |
|---|---|---|---|
| `analysis_id` | UUID | Idempotency key for the save; the key of the stored report | Generated server-side. Not stored server-side |
| `summary.months_covered` | `{count, from, to}` (`from` and `to` as `YYYY-MM`) | Header strip "Period covered" | Same shape as import.md 11.1, reused |
| `summary.transactions.count` | int | Header strip "226" | New: the total of expense and income rows |
| `summary.expenses` | `{count, total: Money}` | Column caption and total | Same shape as import.md 11.1, reused |
| `summary.income` | `{count, total: Money}` | Column caption and total ("Earnings") | Same shape as import.md 11.1, reused. API name stays `income` (M13) |
| `summary.categories[]` | `{id, name, count, total: Money, share, items[], items_truncated}` for **expenses** | Expenses column rows | Extends import.md 11.1. `share` is a fraction of the expense total as a decimal string, for example `"0.2200"` |
| `summary.income_categories[]` | Same shape, for **earnings** | Earnings column rows | New. The earnings categories (section 11.6) |
| `summary.categories[].items[]` | `{name, count, total: Money}` (cleaned place names), max 10 | Expanded row | New |
| `summary.categories[].items_truncated` | bool | "And {n} more places" line | New. `n` comes from the category's `count` minus the shown items |
| `rows[]` | As import.md 11.1, plus `category_id` from the closed list (11.6) | Held for the save, not displayed | Extends import.md 11.1. `kind` is `expense` or `income` |
| `skipped[]` | `{row_number, reason_code}` | "Skipped rows" disclosure in the logged-in review | Same as import.md 11.1 and Q13 |
| `warnings[]` | `{code}` (for example `sheet_chosen` when an Excel file has several sheets) | Shown as text-small under the header strip, if any | New, optional |

Response headers: `Cache-Control: no-store`. The response is not logged (no file content, no rows, no descriptions in logs).

Error problem codes (RFC 7807 `type` suffixes):

| Code | HTTP | Used for |
|---|---|---|
| `consent_required` | 422 | `ai_consent` not `true` |
| `not_supported_format` | 415 | Anything other than CSV or `.xlsx` (E2) |
| `file_too_large` | 413 | Over 2 MB (E4) |
| `unreadable_excel` | 422 | Corrupt or password-protected `.xlsx` (E3) |
| `unreadable_layout`, `no_rows`, `low_parse_rate`, `bad_encoding`, `too_many_rows` | 422 | As import.md 6.2 and 6.3 (E1) |
| `rate_limited` | 429 | E5. With `Retry-After` in seconds |
| `ai_unavailable` | 503 | E7. With `Retry-After` when known |

Timeouts: the server returns 504 after its own limit (under 90 s), so the client's E6 path is used.

### 16.2 Save (authenticated, existing commit, changed fields)

`POST /api/v1/spaces/{personal_space_id}/imports/commit` (HEM-029). The personal space id comes from `GET /api/v1/me`. Every finance route stays under `/spaces/{space_id}` (CLAUDE.md rule 1).

| Field | Type | Source | Notes |
|---|---|---|---|
| `idempotency_key` | UUID | `analysis_id` from the stored report | **New.** For the public path the server has no `import_id`, so the commit is keyed by the client's analysis id. Retries with the same key do not create duplicates |
| `rows` | array | The stored report's rows | Required when nothing is stored server-side. The server re-validates them (import.md 11.2) |
| `row_ids` | array | All rows, or the rows the user kept ticked (logged-in review) | As import.md 11.2 |
| `category_overrides` | array | Logged-in review only | As import.md 11.2 |
| `accepted_proposals` | array | Logged-in review (the recurring checkbox) | As import.md 11.2 |

**Category mapping (new).** The analysis `category_id` values (11.6) must map to the space's own categories when saving. The API returns the mapping: `GET /api/v1/categories` (already exists, HEM-018) plus a mapping table in the commit service. Q6 decides where the mapping lives.

### 16.3 Commit response and dashboard (reused)

- Commit: `created.expenses`, `created.income_entries`, `created.contracts`, `created.income_sources` (import.md 11.3). Used for "Added to Personal: ...".
- Dashboard: `has_expenses_or_income` (import.md Q5, needed to choose the Overview empty state in 10.1). `this_month` spent and earnings, as HEM-023 already returns.

### 16.4 Records (reused)

- `source` on expenses and income entries (`manual` or `import`), for the Imported tag and the "Imported only" filter (import.md 11.5). Transactions reads both lists through one endpoint or two calls merged in the client. Q8 asks which.
- `contract_id` filter on the expenses list, for "See all" on the contract detail (`/transactions?contract=ID`). Already in HEM-019; no new field.

### 16.5 Summary of API work

| Area | New | Changed | Reused |
|---|---|---|---|
| Public analyse | endpoint, `analysis_id`, earnings categories, items, `warnings`, error codes, `Cache-Control: no-store` | rows carry `category_id` | months, totals, skipped rows |
| Save | `idempotency_key`, rows on commit, category mapping | none | counts, created ids |
| Dashboard | none (uses `has_expenses_or_income`) | none | this month |
| Records | none | none | `source`, `contract_id` filter |

---

## 17. Open questions for the PM

| # | Question | Designer's recommendation |
|---|---|---|
| Q1 | **Privacy of the report in the browser.** The report holds categories, merchant names and amounts, and it sits in `sessionStorage` across the Google redirect for up to 15 minutes. `import.md` I2 says the review is never in browser storage. | Accept it for the public path with PM and privacy sign-off, and document it in the privacy notice. The alternative, a popup sign-in, avoids storage but fails on phones, where popups are blocked. |
| Q2 | **Suggestions promise.** The save copy says "Save this and get suggestions on cost savings and earnings." The Savings Agent is Phase 7 (not started). | Either (a) ship a small rules-based set of suggestions with the save (for example "two subscriptions look the same"), or (b) change the copy to "Save this to keep it. Suggestions come later." Recommend (b) until Phase 7. The copy must not promise what the app does not do. |
| Q3 | **Cost and abuse of an anonymous AI endpoint.** Anyone can send a file to the AI without an account. | Add a bot check (for example Cloudflare Turnstile, free) on the analyse request, a per-IP limit (E5), a global daily budget with a kill switch flag, and a size cap of 2 MB. Needs a PM decision before launch. |
| Q4 | **Consent and privacy notice.** The consent text is DRAFT. The landing page has no privacy notice link, because the footer is omitted. GDPR needs a notice before real users upload. | PM and legal review of 11.2 copy. Add a "Privacy" text link to the footer of `/` once the notice exists. Until then the privacy line is the only notice. |
| Q5 | **Refunds.** A shop refund is a positive amount. Should it count as earnings (as shown here, category "Refunds") or reduce expenses? | Count it as earnings under "Refunds", because it is simpler and keeps both columns true to the file's signs. Revisit if the totals look wrong to testers. |
| Q6 | **Category list and mapping.** The closed list (11.6) is new. Saved records must map to the space's existing categories (finance.md 3.4). | Approve the list. Map each analysis category to the nearest seeded category in the commit service, and keep the analysis name on the record when there is no close match. |
| Q7 | **"Earnings" versus "Income".** The UI uses Earnings everywhere (M13). The API and the database keep `income`. | Approve. A glossary line in the engineering notes is enough. Swedish copy later. |
| Q8 | **Transactions and the two endpoints.** The merged list needs expenses and income together, sorted by date. | Either a new read endpoint `GET /spaces/{id}/transactions` that merges both (recommended), or two calls merged in the client. The merge needs a page size and cursor, so the server option is cleaner. Cursor pagination is required (CLAUDE.md rule 5). |
| Q9 | **Notifications bell removed.** `notifications.md` section 3 puts a bell in the top bar. M4 removes it until HEM-027 ships, then adds an Overview card. | Approve M4. If the PM prefers the bell, show it only when there are unread items, never with a zero count. |
| Q10 | **Merge of Expenses and Income (M2).** It changes HEM-022 screens and their tests. | Approve. Keep the old routes as redirects (10.2). The HEM-022 Playwright tests need new selectors. |
| Q11 | **Import review is reduced.** The sample list, the tabs and the totals card are cut to disclosures (11.11). HEM-030 was specified with them. | Approve. Per-row control stays one tap away under "Review transactions". |
| Q12 | **Default locale for money.** The design uses `sv-SE` by default and the profile locale overrides it. | Approve. The owner's report example uses Swedish formatting. |
| Q13 | **No desktop top bar.** The sidebar carries the space switcher and the account button (M9). | Approve. It keeps one chrome element per breakpoint. |
| Q14 | **Sidebar defaults.** Collapsed at 768 to 1279 px, expanded at 1280 px and up, state in the `hemfin-sidebar` cookie. | Approve. |
| Q15 | **Sign-in page.** Keep the email form on the page, or move it behind "Use email instead"? | Move it behind a disclosure, with Google first. The public save path is Google-only (Q16), so the sign-in page can match it. Decide before the sign-in ticket. |
| Q16 | **Google only for the save, and a new tab loses the report.** Should the save prompt also offer email sign-up? | Google only for now, as the owner asked. The new-tab loss is accepted; the copy says the report stays in the tab. |
| Q17 | **"No thanks, start over" with no confirmation.** Nothing is stored, but a 10-minute analysis is lost. | Approve no confirmation, because nothing is stored and the file is quick to choose again. If the PM wants one, use a plain alertdialog with "Start over" and "Keep report". |
| Q18 | **Delete account hidden.** Profile's disabled "Delete account" is hidden (10.5). GDPR requires a deletion route in Phase 10. | Approve hiding it. Track it in Phase 10 so it is not forgotten. |
| Q19 | **Font licensing and loading.** Source Serif 4 and Inter are both OFL, loaded through `next/font`. | Approve. No extra cost, no third-party script. |
| Q20 | **Icon stroke 1.75 and the new tokens.** The design-system values change. | Approve. `design-system.md` is updated when the web tickets land. |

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
- [ ] The landing page at `/` shows only the upload surface, the consent box and the privacy line. The API status badge is gone.
- [ ] The consent box is unticked on every visit and is sent only with the analyse request.
- [ ] The report has Earnings left and Expenses right at 768 and up, and Earnings first when stacked on phone.
- [ ] Each category row is a button with `aria-expanded`, shows its share and amount, and sorts biggest first.
- [ ] Money uses `Intl.NumberFormat` with `sv-SE` and the SEK currency. Expenses show no sign. Earnings show "+".
- [ ] The save panel copy matches section 11.7, and "No thanks, start over" clears the stored report.
- [ ] The stored report is in `sessionStorage` only, never the file, and it expires after 15 minutes and is cleared after a save or a start over.
- [ ] The post-sign-in state shows "Saving your data", then the Overview with the saved note.
- [ ] Copy matches the tables. DRAFT copy (consent and suggestions promise) is marked for PM and legal review (Q2, Q4).
