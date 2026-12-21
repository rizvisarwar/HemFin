# Bank CSV import and dashboard entry points (HEM-028)

Status: v1 (HEM-028). Owner: Designer. Built by: HEM-030 (web), on the API from HEM-029.
Related: `finance.md` (money, forms, empty states, dashboard), `app-shell.md` (shell, page header, empty-state pattern), `design-system.md` (tokens, Badge, Alert, dialogs, progress).
API source: HEM-029 (analyse and commit). Field names are in section 11.

Example data in this spec is fictional. Bank descriptions, merchants, names and amounts are invented. The copy marked **DRAFT** (the consent text) needs PM and legal review before real users see it (HEM-029, GDPR note).

---

## 1. Purpose and scope

A new user has 10 to 12 months of bank transactions. Typing them in is slow, so most people stop. The import lets them upload a bank's CSV export, have AI read the layout and sort the rows, check the result, and only then save it.

| Part | What it covers | Section |
|---|---|---|
| Entry points | New-user card on the dashboard, header action for spaces with data, first-run banner, links from the empty states of `/expenses` and `/income` | 3 |
| Flow | Choose file, allow AI reading, reading, review, approve or reject, done | 4 to 5 |
| Errors and partial results | Unreadable file, wrong format, too large, no rows, AI unavailable, rate limit, skipped rows | 6 |
| Imported records | The "Imported" tag, edit and delete hints, a filter | 8 |

Out of scope for this phase: other file formats (OFX, XLSX, PDF), any manual column mapping (never), bank-specific connectors, an "undo this import" action (see open question Q7), and currencies other than SEK (Q6).

---

## 2. Decisions in this spec

| # | Decision | Why |
|---|---|---|
| I1 | **No column mapping, anywhere.** The AI works out the layout. If it cannot, the user sees "We couldn't read this file", the reason, and a way to choose another file. | Users are not finance or spreadsheet experts. Ticket HEM-028 and HEM-029. |
| I2 | **Nothing is saved before Approve.** Reject, a closed tab and a page reload all discard the review. The review is held in memory only, never in browser storage or in the URL (HEM-030). | Trust. The user can always back out for free. |
| I3 | **Consent is asked for every import.** The box starts unticked and is not remembered. Analyse stays disabled until it is ticked. | Sending bank descriptions to an AI service needs a clear, current yes each time. |
| I4 | **The file is held in memory from step 1 until the analysis returns.** It is never written to storage, and it never appears in a URL. | HEM-029 and HEM-030: the file is processed in memory and discarded. |
| I5 | **Every imported record carries an "Imported" tag** wherever it appears. The tag is icon plus text, so it does not rely on colour. | The ticket asks for it, and users need to find and review what came from the bank. |
| I6 | **The overview and the done state both say that imported records can be edited or deleted later.** | The ticket's acceptance criterion. It lowers the fear of committing. |
| I7 | **Import is reached from the dashboard, the banner and the empty states.** It is not a bottom-nav item. | The nav has five slots at 375 px (`app-shell.md` 3.1). Open question Q4 asks whether to add it to More. |
| I8 | **Recurring payments and income sources are proposals.** They are ticked by default and can be unticked before approval. Accepted proposals are created in the same approval. | The user sees them before anything is saved, and they are the main reason the import is useful. |
| I9 | **The browser does not add up money.** The Import button shows exact counts of the records it will create. Totals come from the API summary for the whole file (finance F10). | Summing money in the browser is business logic (finance F10). Open question Q2. |
| I10 | **Transfers between own accounts are excluded by default** and listed under "Needs your attention", where the user can include them. | The ticket lists transfers as both "skipped" and "needs attention". This spec uses attention, so the user can decide. Open question Q3. |
| I11 | **Rows that already exist in HemFin are skipped** and cannot be included. A row already exists when a record has the same date, the same amount and exactly the same description (case and spacing ignored; a different reference number is a different payment). Duplicates are checked when the file is analysed. Saving does not check again, so there is no guarantee at save time (two analyses of the same file that are both saved create the rows twice; imported records are tagged and can be deleted). **Duplicates inside the same file** are listed under attention and included by default. | A duplicate of an existing record would double the money. The user can still decide about a repeat inside the file. |
| I12 | **A 422 "retry" means "choose another file".** The same file fails again, so the primary action changes the file. A network error or a timeout gets a plain "Try again" that keeps the file. | Avoids a retry button that cannot work. |

---

## 3. Entry points

### 3.1 Dashboard, no expenses and no income (new-user card)

The ticket's rule: a space with **no expenses and no income** shows the card. The card is the first thing on the page, above the summary. It is the one primary action on the page.

```
 PHONE 375 px
+--------------------------------------------------+
| [H]        [Lock Personal v]              (bell)  |
+==================================================+
| Dashboard                                        |  h1, no header action (F17)
| [Lock Personal]                                  |
|                                                  |
| +----------------------------------------------+ |
| | [FileInput] Import your bank transactions    | |  import card, h2, HemCard
| |                                              | |
| | Upload a CSV file from your bank. We set up  | |
| | up to 12 months of expenses and income, and  | |
| | suggest recurring bills. You check           | |
| | everything before anything is saved.         | |
| |                                              | |
| | [ Import from CSV                        ]   | |  primary, full width, 44 px
| |                                              | |
| | Your file is not stored.                     | |  text-small
| +----------------------------------------------+ |
|                                                  |
| Start with your bills                            |  7.2 body, h3, no button
| Totals and upcoming payments appear here once    |
| you have a few records.                          |
| Add a contract  or  Record an expense instead    |  text links, 44 px
+--------------------------------------------------+
| Dashboard  Contracts  Reports  Alerts      More  |
+--------------------------------------------------+
```

```
 DESKTOP 1280 px
+----------------------------------------------------------------------------------------+
| Dashboard  [Lock Personal]                                                             |
|                                                                                        |
| +----------------------------------------------------------------------------------+   |
| | [FileInput]  Import your bank transactions                 [ Import from CSV ]  |   |
| | Upload a CSV file from your bank. We set up up to 12 months of expenses and      |   |
| | income, and suggest recurring bills. You check everything before anything is     |   |
| | saved. Your file is not stored. Learn more >                                     |   |
| +----------------------------------------------------------------------------------+   |
|                                                                                        |
|                         Start with your bills                                          |
|            Totals and upcoming payments appear here once you have a few records.       |
|                    Add a contract   or   Record an expense instead                     |
+----------------------------------------------------------------------------------------+
```

**Rules**
- The card uses `HemCard` with the space accent (`--personal` or `--household`) on the icon circle. It has an `h2`.
- The header has no action in this state (finance F17). The card holds the one primary action.
- The 7.2 empty state under the card keeps its body and turns its primary button into a text link. Two primary buttons on one page would compete.
- In a **contracts-only** space the card still shows, because the rule is about expenses and income. The 7.2 empty state is shown only when the space has no contracts either (Q5 asks for the API flag).
- **Household space:** under the card's body, add "Imported records go to this household. Its members can see them." (`app-shell.md` 6 privacy rule).
- The card has no "Learn more" link. The how-to-export help and the privacy note are on the import page itself (5.1), and the consent text is on step 2 (5.2).
- The card is hidden as soon as the space has an expense or income entry. The header action in 3.2 replaces it.

### 3.2 Dashboard, space with expenses or income (header action)

The ticket: a smaller, persistent "Import from CSV" action in the dashboard header. It never disappears, so it is visible at every width and it is not hidden in the "..." menu.

```
 PHONE 375 px
+--------------------------------------------------+
| Dashboard                                        |  h1
| [Lock Personal]                                  |
|                                                  |
| [ + Add an expense                           ]   |  primary, full width (F17)
| [ Import from CSV                            ]   |  outline, full width, 44 px
|                                                  |
| +----------------------------------------------+ |
| | Spent this month                             | |  StatCard (finance 7.1)
| ...                                              |
```

```
 TABLET 768 px and DESKTOP 1280 px
+----------------------------------------------------------------------------------+
| Dashboard [Lock Personal]               [ Import from CSV ]  [ + Add an expense ] |
+----------------------------------------------------------------------------------+
```

**Rules**
- "Import from CSV" is an `outline` button with the `FileInput` icon. It sits to the left of the primary "Add an expense" from `md` up, and below it on phone.
- It is shown whenever the space has an expense or an income entry. It is a visible button in the header, not in the "..." menu, and no loading, error or empty state removes it.
- It goes to `/import`.

### 3.3 First-run banner (dismissible)

> Superseded by HEM-031 (2026-12-20): sign-in is Google only, so "after sign-up" now means after the first Google sign-in.

The ticket: an optional first-run banner after sign-up, dismissible, and the dismissal is remembered.

```
 PHONE 375 px
+--------------------------------------------------+
| Contracts                                        |  page header of another page
| ...                                              |
|                                                  |
| +----------------------------------------------+ |
| | [FileInput] Import your bank transactions    | |  banner, section, info tone
| | Load up to 12 months of expenses and income  | |
| | from a CSV file. You check everything first. | |
| | [ Import from CSV                        ]   | |  outline, 44 px
| | [ Dismiss ]                                  | |  ghost, 44 px, text "Dismiss"
| +----------------------------------------------+ |
```

```
 DESKTOP 1280 px
+----------------------------------------------------------------------------------------+
| Contracts [Lock Personal]                                    [ + Add a contract ]      |
| +------------------------------------------------------------------------------------+ |
| | [FileInput] Import your bank transactions. Load up to 12 months of expenses and    | |
| | income from a CSV file. You check everything first.  [ Import from CSV ] [Dismiss] | |
| +------------------------------------------------------------------------------------+ |
```

**Rules**
- **Where it shows:** on every signed-in page except `/dashboard` (the card in 3.1 does that job) and the empty states of `/expenses` and `/income` (3.4 does that job). One import action per screen.
- **When it shows:** while the active space has no expenses and no income, and the user has not dismissed it. The banner ends on its own as soon as the space has data.
- **Markup:** a `<section aria-labelledby>` with a heading "Import your bank transactions". It is not `role="alert"`, because it is not an error.
- **Dismiss:** a 44 px ghost button labelled "Dismiss". It hides the banner at once, with no dialog. Nothing is changed in the data.
- **Remembered:** the dismissal is stored in `localStorage` under the key `hemfin.importBanner.dismissed` with the value `"1"`. It is a per-browser convenience, which is allowed under the rules for browser storage. Every read and write is in try/catch. If storage is blocked, the banner returns on the next visit, and the page still works. (Open question Q8 asks whether to store it on the profile instead.)
- **Desktop:** the banner's text is on one line where it fits, and the two actions sit to the right of it. The text wraps before the actions do.

### 3.4 Empty states on `/expenses` and `/income`

The existing empty states (`finance.md` 5.1 and 6.1) keep their primary action. A text link is added under the primary button, so the import is one tap away from the place the user is most likely to be when they want to add data.

```
 PHONE 375 px, /expenses with no expenses
+--------------------------------------------------+
|                     ( Receipt icon )             |  56 px circle, space tint
|                                                  |
|                  No expenses this month          |  h3 (existing copy, finance 5.1)
|    Record one-off payments to see where the      |
|    money goes.                                   |
|                                                  |
|  [ Add an expense                            ]   |  primary, full width
|                                                  |
|        Import from a bank CSV instead           |  text link, underlined, 44 px
+--------------------------------------------------+
```

- `/income` is the same with the Banknote icon, the primary "Add income" and the same link text.
- The link goes to `/import`. The EmptyState secondary link is underlined and 44 px tall (HEM-023 review fix).
- The link is a real link (`<a>`), not a `role="button"` (see the open item in `households.md` and HEM-015).

---

## 4. Flow overview

`/import` is one route. The step is held in React state, so the URL stays `/import` and it cannot show a half-finished review after a reload. A reload returns to step 1 with nothing saved.

| Step | Name (in the stepper) | Screen | Section |
|---|---|---|---|
| 1 | Choose file | Upload, with help and the privacy note | 5.1 |
| 2 | Allow AI reading | Consent, required checkbox, the Analyse button | 5.2 |
| 2 | Reading your file | Analysing state (same step as 2) | 5.3 |
| 3 | Review | Overview, rows, proposals, Approve or Reject | 5.4 and 5.5 |
| 4 | Done | Done state with links to the new records | 5.6 |

**Stepper.** Text first, so it works without colour or icons. Phone shows "Step 2 of 4: Allow AI reading" with a 4-segment bar under it. Desktop shows the four names in a row, the current one bold with `aria-current="step"`.

```
 PHONE 375 px
  Step 2 of 4: Allow AI reading
  [####][####][----][----]                  <- 4 segments, 8 px tall, decorative
  (sr) "Step 2 of 4, Allow AI reading"

 DESKTOP 1280 px
  1 Choose file  >  2 Allow AI reading  >  3 Review  >  4 Done
                    ^ bold, aria-current="step"
```

**Page header (all steps).** `PageHeader` with the title "Import from CSV" (`h1`), `SpaceBadge md` (the import goes into the active space), and the description "Bring in your bank transactions as a CSV file." On phone the back link is "< Dashboard". On desktop it is a breadcrumb "Dashboard / Import from CSV". On steps 2 and 3 the "Back" button (44 px, text) goes to the previous step. Going "Back" never clears the file.

**Focus on a step change.** Focus moves to the step's `h2` (`tabIndex={-1}`), and the stepper is announced by the polite live region. This keeps the screen reader in the right place.

---

## 5. Screens

### 5.1 Choose file (step 1)

**Purpose.** Pick a file, understand what will happen to it, and move on.

```
 PHONE 375 px
+--------------------------------------------------+
| < Dashboard                                      |
| Import from CSV                                  |  h1
| [Lock Personal]                                  |
| Bring in your bank transactions as a CSV file.   |
|                                                  |
| Step 1 of 4: Choose your file                    |  h2, stepper text
| [####][----][----][----]                          |
|                                                  |
| +----------------------------------------------+ |
| |                 ( Upload icon )              | |  drop zone, dashed --border
| |          Drop your CSV file here             | |
| |                     or                       | |
| |          [ Choose file                   ]   | |  outline, 44 px
| |  CSV files only, up to 900 KB and 5,000 rows.| |  text-small
| +----------------------------------------------+ |
|                                                  |
| > How to export from your bank                   |  disclosure, 44 px
|                                                  |
| [Lock] Your file is processed in memory and      |  privacy note, text-small, icon
|        never stored. It is deleted when the      |
|        analysis finishes.                        |
|                                                  |
| [ Continue                                   ]   |  primary, full width, disabled until a file
+--------------------------------------------------+
```

```
 DESKTOP 1280 px (content max 672 px, centred in the content area)
+--------------------------------------------------------------------+
| Dashboard / Import from CSV                                        |
| Import from CSV [Lock Personal]                                    |
|                                                                    |
| 1 Choose file  >  2 Allow AI reading  >  3 Review  >  4 Done       |
|                                                                    |
| Step 1 of 4: Choose your file                                      |
| +----------------------------------------------------------------+ |
| | ( Upload icon )  Drop your CSV file here, or [ Choose file ]   | |
| | CSV files only, up to 900 KB and 5,000 rows.                   | |
| +----------------------------------------------------------------+ |
| > How to export from your bank                                     |
| [Lock] Your file is processed in memory and never stored.          |
|                                                    [ Continue ]    |
+--------------------------------------------------------------------+
```

**After a file is chosen** the drop zone is replaced by a file row (still inside the same box):

```
| +----------------------------------------------+ |
| | [FileText] bank-export-2026.csv              | |  file name, truncated with ellipsis
| | 84 KB                    [ Remove file ]     | |  ghost, 44 px, aria-label "Remove bank-export-2026.csv"
| +----------------------------------------------+ |
```

**Copy**

| Element | Text |
|---|---|
| Title | Import from CSV |
| Description | Bring in your bank transactions as a CSV file. |
| Step | Step 1 of 4: Choose your file |
| Drop zone | Drop your CSV file here |
| Or | or |
| Button | Choose file |
| Limit hint | CSV files only, up to 900 KB and 5,000 rows. |
| Help disclosure | How to export from your bank |
| Help text (inside the disclosure) | Most banks let you download transactions from your account page, often under Export, Download or Statements. Choose CSV as the format and pick the period you want, up to 12 months. Your bank may use different wording. If it asks for a format, choose CSV. |
| Privacy note | Your file is processed in memory and never stored. It is deleted when the analysis finishes. |
| Primary button | Continue |
| Remove | Remove file |
| Info (after a valid file) | Next, you will decide whether HemFin can send the transaction descriptions to an AI service to read the file. |

**Behaviour**
- The drop zone accepts a drag and drop, and the "Choose file" button opens the file picker. Keyboard users use the button. The drop zone itself is not focusable, so it does not trap focus.
- The file input is labelled "Choose a CSV file" and has `accept=".csv,text/csv"`.
- The drop zone highlights with a 2 px `--ring` outline and a `--accent` background while a file is dragged over it. It also shows the words "Release to choose this file", so the state is not shown by colour alone.
- A file is checked on the client before it is kept: the extension must be `.csv`, the size must be 900 KB or less, and it must not be empty. Anything else shows an inline error under the drop zone (see 6.1). The server checks the content again (CSV only, not just the extension).
- "Continue" is disabled until a valid file is chosen. Its `aria-describedby` points at the hint "Choose a CSV file to continue."
- Choosing a second file replaces the first. "Remove file" clears it and returns to the drop zone.

**States:** empty (drop zone), file chosen (file row), invalid file (inline error, no file kept), too large (inline error), empty file (inline error).

### 5.2 Allow AI reading (step 2, consent)

**Purpose.** Ask clearly, before anything is sent, whether the file's descriptions may go to an AI service. The ticket requires a required checkbox and plain language.

```
 PHONE 375 px
+--------------------------------------------------+
| < Back                                           |  44 px text button, goes to step 1
| Import from CSV                                  |  h1
| [Lock Personal]                                  |
|                                                  |
| Step 2 of 4: Allow AI reading                    |  h2
| [########][----][----]                           |
|                                                  |
| [Sparkles] Allow AI to read your file            |  h3, icon
|                                                  |
| We use an AI service, Anthropic, to read the     |
| layout of your file and sort the transactions.   |
| Before anything is sent:                         |
|  - Long number sequences are hidden, such as     |
|    account and card numbers.                     |
|  - Email addresses and IBAN-style account        |
|    numbers are hidden.                           |
|  - Your name and your household's name are not   |
|    sent.                                         |
|                                                  |
| The AI reads the column headings and up to 15    |
| example rows to work out the layout. Then it     |
| receives each unique transaction description     |
| without amounts or dates, so it can sort them.   |
|                                                  |
| Your file is not stored. It is deleted when      |
| the analysis finishes.                           |
|                                                  |
| +----------------------------------------------+ |
| | [ ] I agree that transaction descriptions    | |  CheckboxRow, required, 44 px label row
| |     from my file can be sent to Anthropic    | |
| |     to be read and sorted.                   | |
| +----------------------------------------------+ |
|                                                  |
| Tick the box to turn on Analyse file.            |  hint, text-small, linked to the button
| [ Analyse file                               ]   |  primary, full width, disabled until ticked
+--------------------------------------------------+
```

```
 DESKTOP 1280 px (content max 672 px)
+--------------------------------------------------------------------+
| < Back                                                              |
| Step 2 of 4: Allow AI reading                                       |
| [Sparkles] Allow AI to read your file                               |
| ...same text as phone, one column...                                |
| +----------------------------------------------------------------+ |
| | [ ] I agree that transaction descriptions from my file can be   | |
| |     sent to Anthropic to be read and sorted.                    | |
| +----------------------------------------------------------------+ |
| Tick the box to turn on Analyse file.                 [ Analyse file ] |
+--------------------------------------------------------------------+
```

**Copy (DRAFT, needs PM and legal review)**

| Element | Text |
|---|---|
| Title | Allow AI to read your file |
| Intro | We use an AI service, Anthropic, to read the layout of your file and sort the transactions. Before anything is sent: |
| Bullet 1 | Long number sequences are hidden, such as account and card numbers. |
| Bullet 2 | Email addresses and IBAN-style account numbers are hidden. |
| Bullet 3 | Your name and your household's name are not sent. |
| Detail | The AI reads the column headings and up to 15 example rows to work out the layout. Then it receives each unique transaction description without amounts or dates, so it can sort them. |
| Storage | Your file is not stored. It is deleted when the analysis finishes. |
| Checkbox | I agree that transaction descriptions from my file can be sent to Anthropic to be read and sorted. |
| Hint (box not ticked) | Tick the box to turn on Analyse file. |
| Primary button | Analyse file |
| Back | Back |

**Rules**
- The checkbox is a native checkbox in a `CheckboxRow` with the whole row as its label (44 px tall). It is not ticked by default (I3). Nothing is remembered between imports.
- "Analyse file" is disabled until the box is ticked. Its `aria-describedby` points at the hint, which says what to do. The hint is always visible, so a disabled button is never a mystery.
- The text is written in plain words and short sentences. It does not use "data processing", "model" or "tokens".
- The checkbox is required in the form too. On submit with an unticked box (only possible if the button is not disabled, which it is), the same hint appears in `--destructive` with an icon, and the checkbox gets `aria-invalid`.
- The file is sent only when "Analyse file" is pressed, and the consent flag goes with that request (`ai_consent: true`). Nothing is sent when the user moves between steps.
- Keyboard: Tab goes to the checkbox row, then to Analyse. Space ticks the box.

**States:** unticked (disabled button), ticked (enabled), busy (see 5.3), error (see 6), rate limit (6.4), AI unavailable (6.5).

### 5.3 Reading your file (analysing)

**Purpose.** Show that work is happening, say what it does, and let the user stop it safely. Nothing is saved yet, so stopping is safe.

```
 PHONE 375 px
+--------------------------------------------------+
| Import from CSV                                  |
| [Lock Personal]                                  |
|                                                  |
| Step 2 of 4: Reading your file                   |  h2, tabIndex -1
| [########][----][----]                           |
|                                                  |
| +----------------------------------------------+ |
| | Reading your file                            | |  h3 in a HemCard
| |                                              | |
| | [=========       ]                           | |  indeterminate bar, labelled below
| | Sorting transactions. This can take up to    | |  live status line (polite)
| | a minute.                                    | |
| |                                              | |
| | What happens here:                           | |
| |  - Reading the file                          | |  static list, not timed ticks
| |  - Working out the layout                    | |
| |  - Sorting transactions into categories      | |
| |  - Looking for recurring payments            | |
| +----------------------------------------------+ |
|                                                  |
| Keep this page open. Nothing is saved yet.       |
| [ Cancel analysis                            ]   |  outline, 44 px
+--------------------------------------------------+
```

**Copy**

| Element | Text |
|---|---|
| Heading | Reading your file |
| Status (rotates, see rules) | Reading your file. This can take up to a minute. / Working out the layout. / Sorting transactions. / Looking for recurring payments. |
| List heading | What happens here |
| List items | Reading the file. / Working out the layout. / Sorting transactions into categories. / Looking for recurring payments. |
| Note | Keep this page open. Nothing is saved yet. |
| Button | Cancel analysis |
| After cancel (back on 5.2) | Analysis cancelled. Nothing was saved. (info note above the checkbox) |

**Rules**
- The progress bar is indeterminate. The status lines change about every 8 seconds, so the user can tell it has not frozen. **The status lines are not tied to real progress.** The API returns one response, so the UI cannot know which step is running (open question Q1). The list is static for the same reason, and no item is ever ticked off.
- The status line is `role="status"` and `aria-live="polite"`. It announces only when the text changes, not on every tick. The heading is not repeated.
- The bar uses `motion-safe:animate-pulse` or a sliding highlight only with `motion-safe`. With reduced motion it is a static, half-filled bar with the status text.
- The "Cancel analysis" button aborts the request and returns to step 2 with the file still held (so the user can press Analyse again). Nothing is saved, so no confirmation is needed. This is not a destructive action.
- If the request runs past the server's timeout, the state changes to the timeout error (6.6).
- The page does not show a close or back button while analysing. The step is a single request, so the only way out is Cancel analysis.
- Focus is on the h2 when the state starts.

**States:** busy (this screen), cancelled (back to 5.2), timeout (6.6), AI unavailable (6.5), unreadable (6.2 to 6.3), rate limited (6.4), success (5.4).

### 5.4 Overview for approval (step 3)

**Purpose.** Let the user see what the file contains, check the rows that need a decision, and approve or reject the whole import. The ticket asks for: totals, spending by category, recurring payments as contracts, income sources, rows needing attention, a sample list with include and category change, and Approve and Reject with exact numbers.

The page has five parts, in this order: totals, categories, proposals (contracts and income sources), needs attention and skipped rows, and the transaction list. The approve bar is pinned at the bottom.

```
 PHONE 375 px
+--------------------------------------------------+
| < Back                                           |
| Import from CSV                                  |  h1
| [Lock Personal]                                  |
|                                                  |
| Step 3 of 4: Review                              |  h2
| [########][########][--------][--------]         |
|                                                  |
| Review before importing                          |  h2
| Nothing is saved yet. You can edit or delete     |
| any imported record later.                       |
|                                                  |
| +----------------------------------------------+ |
| | Months covered                               | |  stat stack, 1 column on phone
| | 10 months, Jan 2026 to Oct 2026              | |
| +----------------------------------------------+ |
| +----------------------------------------------+ |
| | Expenses                                     | |
| | 214 expenses                                 | |
| | SEK 48,210.00                                | |  MoneyText md
| +----------------------------------------------+ |
| +----------------------------------------------+ |
| | Income                                       | |
| | 12 income entries                            | |
| | SEK 31,400.00                                | |
| +----------------------------------------------+ |
|                                                  |
| Spending by category                             |  h2
| +----------------------------------------------+ |
| | Food                         42 · 19 %       | |  card row
| | SEK 9,120.00                                 | |
| +----------------------------------------------+ |
| | Housing                      12 · 27 %       | |
| | SEK 13,004.00                                | |
| +----------------------------------------------+ |
| [ Show all 9 categories                      ]   |  outline, 44 px
|                                                  |
| Recurring payments we found                      |  h2
| Tick the ones to track as contracts. You can     |
| change them later on the Contracts page.         |
| +----------------------------------------------+ |
| | [x] Add as contract                          | |  CheckboxRow, ticked by default
| | Music streaming                              | |  h3
| | SEK 119.00 a month                           | |
| | Found in 6 payments. Last on 2 Dec 2026.     | |
| | Next expected about 2 Jan 2027.              | |
| +----------------------------------------------+ |
|                                                  |
| Income sources we found                          |  h2
| +----------------------------------------------+ |
| | [x] Add as income source                     | |
| | Salary, Northwind Ltd                        | |
| | SEK 28,500.00 a month                        | |
| +----------------------------------------------+ |
|                                                  |
| Needs your attention (9)                         |  h2, count in text
| > Skipped rows (14)                              |  disclosure, 44 px
|                                                  |
| [ All rows (214) ] [ Needs attention (9) ]       |  segmented tabs, 44 px
| +----------------------------------------------+ |
| | [x] Import this transaction                  | |  CheckboxRow
| | Corner Market                                | |  h3, clamped, cleaned name
| | In your file: CORNER MKT 2231                | |  text-small, muted
| | [Possible duplicate]                         | |  Badge with icon, attention tag
| | Food  v                                      | |  CategorySelect, full width, 44 px
| | 12 Nov 2026                  SEK 64.20       | |  MoneyText, right
| +----------------------------------------------+ |
| +----------------------------------------------+ |
| | [ ] Import this transaction   Not imported   | |  excluded tag
| | Train tickets                                | |
| | ...                                          | |
| +----------------------------------------------+ |
| [ Show 25 more rows (184 left)               ]   |  outline, 44 px
|                                                  |
+--------------------------------------------------+
| 9 rows will not be imported.                     |  approve bar, pinned above the bottom nav
| 214 expenses · 12 income · 3 contracts · 1 source|
| [ Import 226 records                         ]   |  primary, full width
| [ Reject import                              ]   |  destructive text, 44 px
+--------------------------------------------------+
| Dashboard  Contracts  Reports  Alerts      More  |
+--------------------------------------------------+
```

```
 TABLET 768 px (content max 672 px, totals in a row)
+----------------------------------------------------------------------------+
| Review before importing                                                    |
| +------------------------+  +------------------------+  +----------------+ |
| | Months covered         |  | Expenses               |  | Income         | |
| | 10 months              |  | 214 expenses           |  | 12 entries     | |
| | Jan 2026 to Oct 2026   |  | SEK 48,210.00          |  | SEK 31,400.00  | |
| +------------------------+  +------------------------+  +----------------+ |
| Transactions                                                               |
| +-----+------------+----------------------+--------------+----------------+ |
| | [x] | Date       | Description          | Category     |         Amount | |
| | [x] | 12 Nov     | Corner Market        | Food  v      |      SEK 64.20 | |
| |     |            | Possible duplicate   |              |                | |
| | [ ] | 9 Nov      | Train tickets        | Transport v  |     SEK 540.00 | |
| |     |            | Not imported         |              |                | |
| +-----+------------+----------------------+--------------+----------------+ |
| [ Show 25 more rows ]                                                      |
+----------------------------------------------------------------------------+
| 9 rows will not be imported   [ Reject import ]   [ Import 226 records ]    |
+----------------------------------------------------------------------------+
```

```
 DESKTOP 1280 px (two columns; the approve panel is the right column)
+----------------------------------------------------------------------------------------------+
| Review before importing                                                                      |
| Nothing is saved yet. You can edit or delete any imported record later.                      |
|                                                                 +-------------------------+ |
| +----------------+ +----------------+ +----------------+        | Ready to import          | |
| | Months covered | | Expenses       | | Income         |        | 214 expenses             | |
| | 10 months      | | 214 expenses   | | 12 entries     |        | 12 income entries        | |
| | Jan to Oct 2026| | SEK 48,210.00  | | SEK 31,400.00  |        | 3 contracts              | |
| +----------------+ +----------------+ +----------------+        | 1 income source          | |
|                                                                 | 9 rows will not be       | |
| Needs your attention (9)     [ All rows (214) ] [ Needs (9) ]   | imported.                | |
| +-------+-----------+--------------------+---------+-----------+ |                         | |
| | Incl. | Date      | Description        | Category| Amount    | | [ Import 226 records ]  | |
| ...                                                             | [ Reject import ]       | |
|                                                                 +-------------------------+ |
+----------------------------------------------------------------------------------------------+
```

#### 5.4.1 Totals

- Three cards, as `StatCard`s: "Months covered", "Expenses", "Income". One column on phone, three across from `md`.
- "Months covered" shows the count and the first and last month, for example "10 months" and "Jan 2026 to Oct 2026". The month range comes from the first and last dates in the file.
- "Expenses" shows the count in words and the total as `MoneyText size="md"` in the base currency. "Income" is the same with "entries".
- The totals are the API summary for the whole file. They do **not** change when rows are excluded (I9). The copy below the totals says so: "Totals cover the whole file." This avoids a second money calculation in the browser.
- Counts use `Intl.PluralRules`: "1 expense", "214 expenses", "1 income entry", "12 income entries".

#### 5.4.2 Spending by category

- A list of up to 6 categories, sorted by total, largest first. Each row shows the category name, the count and share ("42 · 19 %"), and the total as `MoneyText size="md"` on the second line. The total is right-aligned on desktop.
- Shares are shown as text. Any bar is decorative (`aria-hidden`) and never the only signal.
- "Show all {n} categories" (44 px, outline) expands the list in place.
- Empty: a category list is never empty here. If the file has income only, this card is replaced by "No expenses in this file." (inline, `text-small`).

#### 5.4.3 Recurring payments and income sources (proposals)

- Each proposal is a `HemCard` with a `CheckboxRow` at the top. The label is "Add as contract" for recurring payments and "Add as income source" for income. The checkbox is **ticked by default** (I8).
- Under the checkbox: the name (the cleaned merchant name, `h3`), the amount with frequency in words ("SEK 119.00 a month", "SEK 28,500.00 a month", "a year", "every 3 months"), and a detail line: "Found in 6 payments. Last on 2 Dec 2026." and, for contracts, "Next expected about 2 Jan 2027."
- The rule that finds them is deterministic (HEM-029), so the detail line can state the facts it is based on.
- Intro copy for contracts: "Tick the ones to track as contracts. You can change them later on the Contracts page." For income: "Tick the ones to track as income sources. You can change them later on the Income page."
- If nothing is found, the card is replaced by "No recurring payments found in this file." or "No income sources found in this file." (inline, `text-small`). No empty card.
- Contract and source names are not editable in this phase (Q9).

#### 5.4.4 Needs your attention, and skipped rows

- **Needs your attention (n)** is a count of rows with at least one flag. The rows themselves are in the transaction list, under the "Needs your attention" tab, which is selected by default when `n > 0`.
- The three flags are shown as `Badge`s with an icon and text (never colour alone):

| Flag | Badge text | Icon | Default | What the user does |
|---|---|---|---|---|
| Unknown category | Category to check | `CircleHelp` | Included, category "Other" | Chooses a category |
| Possible duplicate (inside the file) | Possible duplicate | `Copy` | Included | Keeps it, or unticks it |
| Possible transfer between own accounts | Possible transfer | `ArrowLeftRight` | **Not included** | Ticks it to include it |

- **Skipped rows (n)** is a disclosure, collapsed by default, 44 px tall. Expanded, it lists the reasons with a count each, then up to 20 rows with their row number and the reason. Reasons (exact copy):

| Reason code | Copy |
|---|---|
| `duplicate_existing` | Already in HemFin. A record with the same date, amount and description exists (capital letters and extra spaces are ignored). |
| `zero_amount` | The amount is zero. |
| `unreadable_row` | This row could not be read. Its date or amount is missing or not valid. |

- Skipped rows are never imported and cannot be ticked (I11). The note under the list says: "Skipped rows are not imported."
- The disclosure's header shows the total only: "Skipped rows (14)".

#### 5.4.5 Transactions (sample list)

- A list of the rows, with two tabs: "All rows (214)" and "Needs your attention (9)". The tabs are a segmented control (`design-system.md` 7, Tabs `segmented`), 44 px tall, and the selected tab has `aria-selected`.
- The list shows the first 25 rows of the active tab, then "Show 25 more rows (184 left)" (44 px, outline). The count of the rest is always shown. The full file is in memory, so "more" needs no API call.
- Rows are in date order, newest first (finance F23). They are not sortable in this phase.

**Row (phone: card; `md` and up: `DataTable` row)**

| Part | Content | Notes |
|---|---|---|
| Include | `CheckboxRow`: "Import this transaction" (phone), or a checkbox labelled "Include {description}, {date}" (table, the label is visually hidden) | Ticked by default, except the excluded rows (transfers and rows the user has unticked). 44 px. |
| Title | The cleaned merchant name (`h3` on phone) | Clamped to two lines. |
| Original | "In your file: {original description}" | `text-small`, muted. Helps the user trust the clean name. Shown as the API returns `original_description`. Whether that field is masked is open question Q16. |
| Flags | Attention `Badge`s (table above) | One line, wraps only if needed. |
| Status | "Not imported" `Badge` (outline) when excluded | Text plus icon `CircleX`. Excluded rows keep their text, they are not greyed out to illegibility (contrast AA). |
| Category | `CategorySelect` with label "Category for {description}" | Full width on phone. Its options are the space's categories (`finance.md` 3.4). |
| Date | "12 Nov 2026" | `text-small` on phone, its own column on desktop. |
| Amount | `MoneyText md`, right-aligned, `whitespace-nowrap`. Expenses show no sign. Income shows "+" and the meta word "Income" (finance F13). | The UI shows the absolute value. The file's minus sign becomes the expense or income meta word, so no amount is shown as negative. |

- The whole card is not a link, so there is no edit dialog here. Changing the category is done in place.
- Table at 768 and up: columns Include, Date, Description (with the flags under it), Category, Amount. Phone uses cards from the same rows (`ResponsiveList` below `md`, `DataTable` from `md`).
- Excluding a row or changing its category updates the Import button's counts at once (5.4.6).

#### 5.4.6 Approve bar (sticky)

- Pinned to the bottom of the viewport. On phone it sits 16 px above the bottom nav (`bottom: calc(64px + env(safe-area-inset-bottom) + 16px)`). From `md` it sits at `bottom: 0` of the content area. The page adds bottom padding equal to the bar's height, so the last row is never hidden.
- Contents, top to bottom:
  1. Summary line: "9 rows will not be imported." (omitted when no row is excluded). `text-small`, `aria-live="polite"`, so the count is read once after a change, not on every tap.
  2. Breakdown line: "214 expenses · 12 income entries · 3 contracts · 1 income source". Zero counts are left out. The separator is " · ".
  3. Primary button: **"Import {n} records"** with `n` the sum of the four counts. It is the exact number of records the commit will create. Full width on phone. On desktop it sits right-aligned in the approve panel.
  4. Secondary: "Reject import" (`destructive` text button, 44 px). It opens the reject alert (5.5). It is not a primary button, so it does not look like the way forward.
- If `n` is 0, the button is disabled and the summary says: "Nothing is selected. Tick at least one row or proposal to import." The button's `aria-describedby` points at that line.
- Busy (after press): the button reads "Importing…" at the same width, sets `aria-busy`, and ignores a second press. The Reject button is disabled while busy.
- The count in the button does not include skipped rows, because they are never imported.

**Rules for the overview**
- No column mapping and no field to set the layout. The overview is read-only apart from the choices listed (rows, categories, proposals).
- Changing a category sets a per-row override, and the server gets that override on commit (HEM-029). Nothing is saved before the Import button.
- Exclude is per row. There is no "exclude all" button in this phase, to keep the screen calm. Users can untick rows one at a time or use the "Needs your attention" tab.
- Focus order: the totals are read-only (not focusable), then the category "Show all", the proposal checkboxes, the attention and skipped disclosure, the tabs, each row's checkbox and category select, "Show 25 more rows", then the approve bar (summary is not focusable, then Import, then Reject).

**States:** loading is not on this screen (the request ends at 5.3). Empty file with rows all skipped: see 7. Partial (some rows skipped): the skipped disclosure shows the count, and the approve bar counts only what is included. Success: this is the screen. Error on commit: see 6.7.

### 5.5 Reject (alert)

**Purpose.** Reject throws away the review. Nothing has been saved, so the copy says so. A confirmation is still required, because the user may have spent a long time ticking and changing rows (`design-system.md` 7.1; `finance.md` 3.11).

```
 PHONE 375 px, alert sheet
+--------------------------------------------------+
|                    ____                          |  drag handle (decorative)
| Discard this import?                             |  h2 of alert
|                                                  |
| Nothing has been saved. The file and your review |
| are removed from this screen. You will need to   |
| choose the file again to start over.             |
|                                                  |
| [ Discard import                             ]   |  destructive, full width
| [ Keep reviewing                             ]   |  focused first, outline, full width
+--------------------------------------------------+
```

- Alert dialog (`role="alertdialog"`). Title "Discard this import?". Body: "Nothing has been saved. The file and your review are removed from this screen. You will need to choose the file again to start over."
- Confirm: "Discard import" (`destructive`). Dismiss: "Keep reviewing" (focused first, `DISMISS_FOCUS_CLASS` as in `finance.md` 9).
- Escape and "Keep reviewing" close it with no change.
- On confirm: the review is cleared from memory and the page goes to step 1 with a note above the drop zone: "Import discarded. Nothing was saved." (info `FormMessage`, `role="status"`).
- Focus goes to the h1 "Import from CSV" after the reset, so the screen reader hears the new state.

**Reject is always available** on step 3 (the overview), and on the consent step it is not needed, because nothing has been analysed. "Back" is the way out there.

### 5.6 Done (step 4)

**Purpose.** Confirm what was added, link to it, and say what the user can do next.

```
 PHONE 375 px
+--------------------------------------------------+
| Import from CSV                                  |  h1
| [Lock Personal]                                  |
|                                                  |
| Step 4 of 4: Done                                |  h2 with stepper text
| [########][########][########][########]         |
|                                                  |
| [CircleCheck] Import complete                    |  h2 success, icon + text
|                                                  |
| Added to Personal:                               |
|  214 expenses                                    |
|  12 income entries                               |
|  3 contracts                                     |
|  1 income source                                 |
|                                                  |
| 14 skipped rows and 9 rows you left out were     |  text-small
| not imported.                                    |
|                                                  |
| You can edit or delete any of these records      |  copy required by the ticket
| later. Look for the Imported tag to find them.   |
|                                                  |
| [ View imported expenses                     ]   |  outline, 44 px
| [ View imported income                       ]   |  outline, 44 px
| [ View new contracts                         ]   |  outline, 44 px, shown only if created
| [ Back to dashboard                          ]   |  primary, full width
+--------------------------------------------------+
```

```
 DESKTOP 1280 px (content max 672 px)
+--------------------------------------------------------------------+
| Step 4 of 4: Done                                                  |
| [CircleCheck] Import complete                                      |
| Added to Personal: 214 expenses, 12 income entries, 3 contracts,   |
| and 1 income source.                                               |
| 14 skipped rows and 9 rows you left out were not imported.         |
| You can edit or delete any of these records later. Look for the    |
| Imported tag to find them.                                         |
| [ View imported expenses ] [ View imported income ] [ New contracts ] |
| [ Back to dashboard ]                                              |
+--------------------------------------------------------------------+
```

**Copy**

| Element | Text |
|---|---|
| Heading | Import complete |
| Summary (sentence) | Added to {space name}: {list}. The list is built with `Intl.ListFormat` and each count with `Intl.PluralRules`. A zero count is left out. For a personal space, {space name} is "Personal". |
| Not imported | {n} skipped rows and {m} rows you left out were not imported. (Each part is left out when it is zero.) |
| Edit note | You can edit or delete any of these records later. Look for the Imported tag to find them. |
| Links | View imported expenses · View imported income · View new contracts · View new income sources |
| Primary button | Back to dashboard |

**Rules**
- The links go to `/expenses?source=import` and `/income?source=import` (the filter in 8.2). "View new contracts" goes to `/contracts`, and "View new income sources" goes to `/income/sources`. These are shown only when the commit created at least one record of that kind.
- Focus goes to the h2 "Import complete" when the screen appears.
- The done state is shown after the commit succeeds. It is not a toast.
- There is no undo in this phase (Q7). The edit note makes the user aware they can remove records one at a time, and the copy does not promise a bulk undo.
- Returning to the dashboard after an import shows the summary with the new totals, and the header action from 3.2.

---

## 6. Errors and partial results

### 6.1 File checks on the client (before any request)

Shown inline under the drop zone, `role="alert"`, with an icon. The file is not kept.

| Check | Message |
|---|---|
| Not a `.csv` name | Choose a file that ends in .csv. |
| Larger than 900 KB | This file is larger than 900 KB. Export a shorter period, such as 3 months, and try again. |
| Empty (0 bytes) | This file is empty. Export it again from your bank. |

### 6.2 Server: unreadable file (422)

The ticket's error state: "We couldn't read this file", with the reason and a retry, and no manual mapping. This replaces the reading state and the consent step is shown again with the error above it.

```
 PHONE 375 px
+--------------------------------------------------+
| Step 2 of 4: Allow AI reading                    |
|                                                  |
| +----------------------------------------------+ |
| | [TriangleAlert] We couldn't read this file   | |  alert, destructive tone, role="alert"
| | The file has no transaction rows we could    | |  reason (from the API)
| | recognise.                                   | |
| | Check that it is the account export from     | |  guidance, text-small
| | your bank, with one row per transaction.     | |
| | [ Choose another file                    ]   | |  primary, full width, back to step 1
| | How to export from your bank                 | |  text link, 44 px
| +----------------------------------------------+ |
+--------------------------------------------------+
```

- Primary: "Choose another file" (returns to 5.1, file cleared). Secondary: "How to export from your bank" (opens the same help text as 5.1).
- There is no "Try again" for this error, because the same file fails again (I12).
- The server sends a reason code in the problem response, and the UI shows the sentence for that code. The codes and sentences are below.

| Reason code | Sentence shown after "We couldn't read this file." |
|---|---|
| `not_csv` | The content is not a CSV file. |
| `no_rows` | We found no transaction rows in this file. |
| `unreadable_layout` | We could not work out which column holds the dates and amounts. |
| `low_parse_rate` | Too many rows in this file could not be read. |
| `bad_encoding` | The text could not be read. Export the file again as CSV. |

### 6.3 Server: too many rows (422)

Same layout as 6.2, with the title "This file is too long" and the sentence "It has more than 5,000 rows. Export a shorter period, such as 6 months, and try again." Button "Choose another file".

### 6.4 Rate limit (429)

Shown on step 2, above the checkbox, as an alert with `role="alert"` (the file was not analysed).

- Title: "You have reached the import limit"
- Body: "You can analyse up to 5 files an hour in this space. Try again in {minutes} minutes. Your file was not sent." Minutes are rounded up. From the `Retry-After` header.
- "Analyse file" is disabled until the time has passed. The file stays in memory, so the user does not have to choose it again. Once the time has passed, the button is enabled again and the alert is removed.
- If the header is missing, the body reads "Try again later." and the button stays enabled.

### 6.5 AI service unavailable (503)

Shown on step 2 as an alert, `role="alert"`. The file was not sent to the AI, so nothing left the app.

- Title: "Import is not available right now"
- Body: "The AI reader is not available. Your file was not sent. Try again later, or add records by hand."
- Buttons: "Try again" (outline, keeps the file, re-sends the same file on press) and "Add an expense" (text link, 44 px, to the quick add dialog).
- The copy does not name the key or the service configuration. Operators see that in logs, not users.

### 6.6 Network error or timeout

Shown on step 2 as an alert, `role="alert"`.

- Title: "We could not reach the server"
- Body: "Check your connection and try again. Your file was not saved."
- Button: "Try again" (keeps the file). For a timeout the same copy is used, so the user needs no explanation of timeouts.

### 6.7 Commit failed (save error)

Shown on step 3, in an alert above the approve bar. The review stays on screen, so nothing needs to be re-ticked.

- Title: "We could not save the import"
- Body: "Nothing was added. Try again. Your choices are still here."
- Button: "Try again" (sends the same `import_id`, so a retry cannot create duplicates; HEM-029 idempotency). The Import button shows its busy label while the retry runs.
- The server does not re-check duplicates on save, so there is no "rows changed" failure. (A 409 `import_in_progress` is the only conflict: it shows "Still saving" and retries with the same `import_id`.)

### 6.8 Partial results (some rows skipped)

Not an error. The overview shows it with the skipped disclosure (5.4.4) and the done state repeats the count (5.6). The ticket's "partial" state is this.

- The skipped count is in the disclosure header, not in an alert, so a normal file does not look like a failure.
- If **every** row is skipped (no rows left to import), the overview shows an info alert: "Nothing in this file can be imported. Every row was skipped or left out." The Import button is disabled, and "Choose another file" is offered.

### 6.9 Summary of states across the flow

| Situation | Where | Primary action | Keeps the file |
|---|---|---|---|
| Not a CSV, too large, empty | 5.1 inline | Choose another file | No |
| Unreadable (422 layout) | 5.2 alert | Choose another file | No |
| Too many rows (422) | 5.2 alert | Choose another file | No |
| No rows (422) | 5.2 alert | Choose another file | No |
| Rate limit (429) | 5.2 alert | Button enabled after the wait | Yes |
| AI unavailable (503) | 5.2 alert | Try again | Yes |
| Network or timeout | 5.2 alert | Try again | Yes |
| Commit failed | 5.4 alert | Try again (same import id) | Yes (in memory) |
| Rows changed on commit | 5.4 alert | Choose another file | No |
| Reject | 5.5 alert | Discard import | No |

---

## 7. States per screen

| Screen | Loading | Empty | Error | Partial | Success |
|---|---|---|---|---|---|
| Dashboard card (3.1) | Dashboard skeleton (finance 7.1) | The card is itself the empty-state action | Dashboard error (finance 7.1) | Contracts only: card still shows | Card hides once the space has an expense or income |
| Header action (3.2) | Shown from the dashboard response | Not shown | Dashboard error | Not shown | Always shown when data exists |
| Banner (3.3) | Not shown until the space is known | Shown | Not shown (no request) | Not shown | Dismissed: stays hidden |
| Empty-state link (3.4) | Page skeleton | Shown | Page error | Not shown | Hidden when data exists |
| Choose file (5.1) | Not needed | Drop zone | Inline file check (6.1) | n/a | File chosen |
| Allow AI reading (5.2) | n/a | Unticked, disabled button | 6.2 to 6.6 | n/a | Ticked, enabled |
| Reading (5.3) | This screen | n/a | Cancel (back to 5.2) and 6.2 to 6.6 | n/a | Overview |
| Overview (5.4) | n/a (no request) | All rows skipped (6.8), Import disabled | Commit failed (6.7) | Skipped rows disclosure | Done |
| Reject (5.5) | n/a | Back to step 1 with the notice | n/a | n/a | Discarded |
| Done (5.6) | n/a | n/a | n/a | Count of skipped rows | This screen |

---

## 8. Imported records and the tag

### 8.1 The "Imported" tag

- **Component:** `ImportedBadge`, a `Badge variant="outline"` with the `FileInput` icon (12 px) and the text "Imported". Text is `text-caption`. It is never coloured, so it does not look like an error or a warning.
- **Where it shows:**
  - Expense rows (list, card and table): in the meta line, as the first item. Example: "[Imported] Food · Corner Market".
  - Income entry rows: the same, first in the meta line after "Income".
  - Contract rows and income source rows: the same, if the API marks them (Q10).
  - The detail and edit dialogs of an imported record: under the title, next to the space badge. Example: `[Lock Personal] [Imported]`.
- **Edit dialog hint (imported records only):** under the title, in an info note: "Imported from a bank file. You can change or delete it." The note is `FormMessage kind="info"`, with a `FileInput` icon.
- **Accessible name:** the row's name includes the tag, so it is read once: "Groceries, Imported, EUR 64.20, 12 Nov 2026". (The table column header is not repeated.)
- The tag is shown only on records the API marks as imported. It is never shown on manual records.

### 8.2 Filter: imported only

- A new filter on `/expenses` and `/income`, in the filter sheet (phone) or the filter row (`md` and up), named "Source".
- Options: "All records" (default) and "Imported only". The control is a native select on phone and desktop. It is set by the done state links (`?source=import`).
- The API query is `source=import` (HEM-029 adds `source` to expenses and income entries). The filter is a removable chip "Imported only ×" (44 px), in the same place as the linked-contract chip (`finance.md` 5.1).
- Empty state for the filter: "No imported records" with the body "Records you import from a bank file show here. Import from CSV" (link), and the link "Clear filter".

### 8.3 Changes to what the user sees on an edited record

- Editing an imported record changes nothing about the tag. The record stays imported. The tag tells the user where it came from, not whether it was changed.
- Deleting an imported expense or income entry follows `finance.md` 3.11 exactly. The copy does not mention the import.

---

## 9. Button and action labels

| Action | Label | Variant | Where |
|---|---|---|---|
| Start the import | Import from CSV | Primary on the card, outline in the header and banner | 3.1, 3.2, 3.3 |
| Pick a file | Choose file | Outline | 5.1 |
| Remove a file | Remove file | Ghost | 5.1 |
| Move to consent | Continue | Primary | 5.1 |
| Go back | Back | Ghost | 5.2 onward |
| Start analysis | Analyse file | Primary | 5.2 |
| Stop analysis | Cancel analysis | Outline | 5.3 |
| Choose another file | Choose another file | Primary (in an error) | 6.2, 6.3 |
| Retry (non-file error) | Try again | Outline (keeps the file) | 6.5, 6.6, 6.7 |
| Approve | Import {n} records | Primary | 5.4.6 |
| Reject | Reject import | Destructive text | 5.4.6 |
| Confirm reject | Discard import | Destructive | 5.5 |
| Keep reviewing | Keep reviewing | Outline, focused first | 5.5 |
| Done, back | Back to dashboard | Primary | 5.6 |
| Show more rows | Show 25 more rows ({n} left) | Outline | 5.4.5 |
| Show all categories | Show all {n} categories | Outline | 5.4.2 |
| Banner dismiss | Dismiss | Ghost | 3.3 |

Rules (from `finance.md` 8): sentence case, no exclamation marks, no "OK", no "Invalid input", and "Cancel" is used only for a plain dialog (not here).

---

## 10. Components

### 10.1 Existing components used

| Component | Where | Notes |
|---|---|---|
| `PageHeader` | every step | back link on phone, breadcrumb on desktop, `SpaceBadge md` |
| `SpaceBadge` (`md`, `sm`) | page header, the card, the banner | |
| `HemCard` | cards, proposals, overview cards | |
| `StatCard` | totals (5.4.1) and the dashboard card | |
| `MoneyText` | all amounts | `size` as in `finance.md` 3.2. Totals are `md`, the card amount is `lg` where it leads. |
| `DataTable`, `ResponsiveList` | transaction list | table from `md`, cards below |
| `CategorySelect` | per-row category | `finance.md` 3.4 |
| `CheckboxRow` | consent, proposals, row include | `finance.md` 12.2. The label is the full 44 px row. |
| `ResponsiveDialog` (`alert`) | reject confirmation, and the How it works sheet | |
| `FormMessage` | info notes, errors, rate limit | `role="alert"` for errors, `role="status"` for notices |
| `Badge` | Imported, flags, Not imported | `outline`, and the attention variants |
| `Button`, `Input`, `Label` | controls | 44 px |
| `EmptyState` | `/expenses` and `/income` empty states (3.4) and the filter empty state | `page` for the empty states, `inline` for the filter |
| `Skeleton` | loading | same dimensions as the content |
| `PageHeader` action slot | the dashboard header (3.2) | |

### 10.2 New presentational components (`web/src/components/ui/`)

These are presentational, with props only. They are built in HEM-030 unless the PM asks for them in this ticket (Q11). Nothing here fetches data or does business logic.

| File | Component | Purpose | Key props |
|---|---|---|---|
| `import-stepper.tsx` | `ImportStepper` | Four steps, text first, phone bar and desktop row (4) | `steps` (label list), `current` (index), `totalLabel` |
| `file-drop-zone.tsx` | `FileDropZone` | Drop area, "Choose file" button, file row, errors (5.1) | `accept`, `file` (name and size or null), `error`, `onFileChosen`, `onRemove`, `hint`, `inputId` |
| `imported-badge.tsx` | `ImportedBadge` | The "Imported" tag (8.1) | none (fixed copy) |
| `import-banner.tsx` | `ImportBanner` | The dismissible banner (3.3) | `title`, `body`, `actionHref`, `actionLabel`, `onDismiss`, `dismissLabel` |
| `approve-bar.tsx` | `ApproveBar` | Sticky summary, primary and reject buttons (5.4.6) | `summary`, `breakdown`, `primaryLabel`, `primaryDisabled`, `busy`, `onApprove`, `onReject`, `rejectLabel` |
| `reading-status.tsx` | `ReadingStatus` | Indeterminate bar, status line, static list, cancel (5.3) | `status`, `items`, `onCancel`, `reducedMotion` (optional) |

Notes:
- Nothing new is needed for the flow's alerts, the drop zone's hidden file input, or the tabs. The tabs use the existing segmented `Tabs`, and the alerts use `ResponsiveDialog`.
- `ImportBanner` and `ApproveBar` take plain strings from the caller, so they can be tested without the API.

---

## 11. API fields the UI uses

The UI reads these fields from HEM-029 (analyse and commit) and HEM-023 (dashboard). Names are the API's. Money is `{amount, currency}` with `amount` as a decimal string (finance Q2). Records keep flat `amount` and `currency` (finance N13).

### 11.1 Analyse response (HEM-029)

| Field | Type | UI use |
|---|---|---|
| `import_id` | string | Sent back on commit. Required, and not yet in the ticket's response list (Q12). |
| `summary.months_covered` | `{count, from, to}` (`from`/`to` as `YYYY-MM`) | Months covered card |
| `summary.expenses` | `{count, total: Money}` | Expenses card |
| `summary.income` | `{count, total: Money}` | Income card |
| `summary.categories[]` | `{id, name, count, total: Money, share}` (`share` as a decimal string) | Spending by category, sorted by the API |
| `proposed_contracts[]` | `{proposal_id, name, amount: Money, frequency, occurrences, last_date, next_date}` | Recurring payments card |
| `proposed_income_sources[]` | `{proposal_id, name, amount: Money, frequency, occurrences, last_date}` | Income sources card |
| `rows[]` | `{row_id, date, description, original_description, amount, currency, kind, category_id, flags[], included_by_default}` | Transaction list |
| `rows[].kind` | `expense` or `income` | Amount sign and meta word |
| `rows[].flags[]` | `unknown_category`, `possible_duplicate`, `possible_transfer` | Attention badges and the attention tab |
| `skipped[]` | `{row_number, reason_code}` (`duplicate_existing`, `zero_amount`, `unreadable_row`) | Skipped disclosure (5.4.4). `row_number` is needed for the list (Q13). |

### 11.2 Commit request (HEM-029)

| Field | UI source |
|---|---|
| `import_id` | from the analyse response |
| `row_ids` (included) | the rows the user left ticked |
| `category_overrides` | `{row_id, category_id}` for each changed row |
| `accepted_proposals` | `proposal_id`s the user kept ticked |
| `rows` | the analysed rows, as held in memory (HEM-029 says the server re-validates them) |

### 11.3 Commit response (HEM-029)

| Field | UI use |
|---|---|
| `created.expenses`, `created.income_entries`, `created.contracts`, `created.income_sources` | Counts in the done state (5.6) |
| `created_ids` | Not used by the UI in this phase. Available for the links. |

### 11.4 Dashboard (HEM-023)

| Field | UI use |
|---|---|
| `has_records` | Existing. Not enough for 3.1 (it includes contracts). |
| `has_expenses_or_income` | **Needed** (Q5). Drives the card (3.1) and the header action (3.2). |

### 11.5 Records (HEM-029 and HEM-030)

| Field | Type | UI use |
|---|---|---|
| `source` | `manual` or `import` on expenses and income entries | Imported tag, `source=import` filter |
| `source` on contracts and income sources | Not yet (Q10) | Imported tag on those rows, only if added |

---

## 12. Accessibility

- **Contrast.** Text uses `--foreground` or `--muted-foreground` on `--card` or `--background` (`design-system.md` 2.3, both pass 4.5:1). Flags and the "Not imported" tag use outline or muted tokens with text and an icon. Error text uses `--destructive` on `--background`. The drop zone border uses `--input` (3.7:1, `finance.md` 9).
- **Tap targets.** Every button, link, checkbox row, select, tab and disclosure is at least 44 × 44 px, including the drop zone's "Choose file" button, the "Remove file" button, the segmented tabs, and the list's "Show more" button.
- **Focus.** The global 2 px `--ring` outline with a 2 px offset, on `:focus-visible` (`design-system.md` 4.5). Focus moves to the h2 on each step change (4), and to the h2 "Import complete" on done. The reject alert focuses "Keep reviewing" first.
- **Keyboard path (step 1 to done).** Tab to "Choose file" and press Enter, or Tab to the "Continue" button. On step 2, Tab to the checkbox row, press Space, then Tab to "Analyse file". On step 3, the order in 5.4 applies. Escape closes the reject alert and returns focus to "Reject import".
- **Drag and drop.** Dragging is never required. The "Choose file" button does the same job from the keyboard and the screen reader.
- **Labels.** The file input has the label "Choose a CSV file". Each row's category select is "Category for {description}". Each row's checkbox is "Include {description}, {date}" in the table, and "Import this transaction" on the card, where the card's title is read next.
- **Errors.** Inline file errors use `role="alert"`. The consent hint is linked to the disabled button with `aria-describedby`. Server errors use `FormMessage` (`role="alert"`). Field errors on rows are polite.
- **Live regions.** The stepper is announced on change (polite). The reading status line is polite and changes only when the text changes. The approve bar's summary is polite and is read once after a change. Notices (for example "Import discarded") are `role="status"`.
- **Status by text and icon.** Every flag, the "Not imported" tag, the Imported tag and every alert carry an icon and text. Amounts are never coloured for good or bad (`finance.md` 3.2).
- **Money.** A screen reader hears the amount with its currency (code or symbol). Income rows say "Income" in their meta text, so the direction is not read from the "+" alone.
- **Headings.** One `h1` per page ("Import from CSV"). Each step's title is an `h2`. Cards and proposals are `h3`.
- **Motion.** The indeterminate bar and the drop-zone highlight are static under `prefers-reduced-motion`. Dialogs and sheets fade only (`finance.md` 9).
- **Language.** Dates and numbers use the user's locale through `Intl`. Copy is in plain English with short sentences.

---

## 13. Responsive behaviour

| Screen | 375 px | 768 px | 1280 px |
|---|---|---|---|
| Shell | Bottom nav, 16 px gutter | Icon rail (72 px), 24 px gutter | Sidebar (256 px), 32 px gutter |
| Dashboard card (3.1) | Full width, primary button full width | Full width, the button on the right | Full width, the button on the right |
| Dashboard header action (3.2) | Two full-width buttons stacked | Two buttons on the right, the primary last | Two buttons on the right, the primary last |
| Banner (3.3) | Stacked, two full-width buttons | One row: text and two buttons on the right | One row, as 768 |
| Empty-state link (3.4) | Under the primary, full width link row | Same | Same |
| Import steps (5.1, 5.2, 5.3) | Single column, full width | Single column, max 672 px centred | Single column, max 672 px centred |
| Overview totals (5.4.1) | One column of three cards | Three across | Three across, in the left column |
| Overview categories and proposals | Cards, full width | Two columns | Two columns in the left column |
| Transaction list (5.4.5) | Cards | `DataTable`: Include, Date, Description, Category, Amount | Same table with more room |
| Approve bar (5.4.6) | Sticky above the bottom nav, full-width buttons | Sticky at the bottom, buttons on the right | Right-hand panel, sticky, buttons full width |
| Done (5.6) | One column, buttons full width | One column, buttons auto width | Same as 768 |

**Rules**
- No horizontal scroll at 375, 768 or 1280 px. The table is inside the content area and does not widen the page. Long descriptions clamp to two lines. Long file names clamp in the file row.
- The amounts stay right-aligned and `whitespace-nowrap`. Titles are `min-w-0 flex-1`, so the amount never pushes the row wider than the screen (`finance.md` 3.2).
- The approve bar at 375 is above the bottom nav with 16 px spacing, and the list's last row is never hidden behind it (bottom padding on the page equals the bar height).
- The 1280 layout uses a two-column grid only on the overview (5.4). The other steps stay one column, so the text measure stays readable.

---

## 14. Changes to other specs

These are the changes this spec makes. HEM-030 applies them to the screens. They are listed here so the reviewer can check the other specs were not left behind.

| Spec | Section | Change |
|---|---|---|
| `finance.md` | 5.1 (expense list) | Add the "Import from a bank CSV instead" link to the empty state. Add the "Source" filter (8.2), the Imported tag (8.1) and its place in the meta line. |
| `finance.md` | 6.1 (income entries) | The same changes as 5.1, with the Banknote empty state. |
| `finance.md` | 7.2 (first run) | When the import card shows (3.1), the primary button becomes a text link. The card holds the primary action. |
| `finance.md` | 7.1 (dashboard) | The header has "Import from CSV" (3.2) next to "Add an expense" when the space has data. |
| `app-shell.md` | 6 (empty-state examples) | The Expenses and Income rows gain the secondary link text. Import is not added to the nav (I7). |
| `design-system.md` | 7 (components) | No new variants. `ImportedBadge` uses the existing `outline` Badge. |

---

## 15. Open questions for the PM

| # | Question | Designer's recommendation |
|---|---|---|
| Q1 | **Real progress.** The analyse call returns once, so the UI cannot show which step is running. The status lines in 5.3 are timed, not real. | Accept timed lines for this phase and label them as not real in the code comment. If the PM wants real steps, the API needs streaming (SSE) or a polling job, which is a larger ticket. |
| Q2 | **Totals after exclusions.** The Import button shows counts, and the totals are for the whole file (I9). A user may expect the total of what they will import. | Show counts only (as specified). If the PM wants the selected total, add a `preview` endpoint, or let the browser sum decimal strings with integer minor units. The second option conflicts with finance F10, so it needs a decision. |
| Q3 | **Transfers.** The ticket lists them as "skipped" and "needs attention". This spec puts them under attention and excludes them by default (I10). | Keep as specified. Transfers are not rejected automatically, because the rule can be wrong. |
| Q4 | **Navigation.** Should Import be in the More sheet, so it is never more than two taps away? | Yes, in More, under Expenses and Income. It is one row and costs nothing on the bottom nav. |
| Q5 | **Dashboard flag.** The card rule is "no expenses and no income". The API's `has_records` also counts contracts, so it cannot drive the card. | Add `has_expenses_or_income` to the dashboard response (HEM-023 follow-up). |
| Q6 | **Currency.** HEM-029 defaults to SEK. What happens to a file with a currency column, or a foreign-currency account? | This phase: SEK only. Rows in another currency are skipped with reason "other_currency", shown as "This row is in another currency. Only SEK is supported for now." (copy to add). |
| Q7 | **Undo.** There is no bulk undo. A user who imports the wrong file must delete records one at a time. | Add "Undo this import" later, using `import_id` to delete its records, with a confirmation. Not in this phase. |
| Q8 | **Banner memory.** The banner dismissal is in `localStorage`. It is per browser, so a new device shows it again. | Acceptable for a convenience. If the PM wants it on every device, store `import_banner_dismissed_at` on the profile (HEM-009). |
| Q9 | **Names in proposals.** The contract and income source names come from the cleaned merchant name. The user cannot rename them in the review. | Acceptable for the POC. A rename field is a follow-up. |
| Q10 | **Imported tag on contracts and income sources.** HEM-029 adds `source` only to expenses and income entries. | Add `source` to contracts and income sources too, so the tag appears everywhere. If not, the tag shows on records only and the copy in 5.6 says "records" (it does). |
| Q11 | **Who builds the new components?** Section 10.2 lists six. The ticket asks for the spec only. | Build them in HEM-030, with the Playwright work. The designer can build them in a separate ticket if the PM wants the components reviewed first. |
| Q12 | **`import_id` in the analyse response.** The commit is idempotent per `import_id`, and the ticket does not list it in the response. | Add it. Without it the retry in 6.7 cannot be safe. |
| Q13 | **`row_number` on skipped rows.** The skipped list needs the file's row number to be useful to a user. | Add it to `skipped[]`. |
| Q14 | **Consent wording.** Section 5.2 is marked DRAFT. | PM and legal review before any user other than the POC testers sees it (HEM-029 GDPR note). |
| Q15 | **Reason copy.** Section 6.2 needs the reason codes from the API. | HEM-029 returns the codes in section 6.2. HEM-030 maps them to copy. |
| Q16 | **Privacy of shown descriptions.** HEM-029 masks digit runs before the AI call. It does not say whether `original_description` in the response is masked. The overview shows it (5.4.5). | Mask digit runs of 6 or more, IBAN-like and email-like strings in `original_description` too, so the response never returns more than the AI was allowed to see. This is the same masking rule, applied to what the UI shows. |

---

## 16. Acceptance check (for the reviewer)

- [ ] Each screen (dashboard card, header action, banner, the two empty states, choose file, consent, reading, overview, reject, done) is checked at 375, 768 and 1280 px. No horizontal scroll (`document.documentElement.scrollWidth <= clientWidth`).
- [ ] Tap targets are at least 44 × 44 px on every control in the wireframes.
- [ ] The bottom nav is shown at 375 only. The icon rail is shown from 768. The sidebar is shown at 1280. The approve bar sits above the bottom nav on phone.
- [ ] Tables become card lists on phone, with the amount on the right in both.
- [ ] Analyse is disabled until the consent checkbox is ticked. The consent is sent only with the analyse request.
- [ ] There is no column-mapping screen or control anywhere in the flow.
- [ ] The overview and the done state both say records can be edited or deleted later.
- [ ] The Imported tag appears on imported records, with an icon and text.
- [ ] Reject shows the confirmation (5.5), and states that nothing was saved.
- [ ] Every state in section 7 is covered by a Playwright check in HEM-030 (phone and desktop).
- [ ] Copy matches the tables. The DRAFT consent text is marked for review (Q14).
