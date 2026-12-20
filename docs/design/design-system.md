# HemFin Design System

Status: v2 (HEM-035, adopts `minimal-ui.md` sections 5 to 9). v1 was HEM-002. Owner: Designer. Used by: HEM-003 (web shell) and every later screen.

> **What changed in v2.** The visual tokens (sections 2 to 4) and the icon stroke (section 6) follow `minimal-ui.md`: a warm paper palette with an ink primary and one warm accent, a serif for page and section titles, hairline borders instead of shadows, 1.75 icon strokes. The shell and navigation are in `minimal-ui.md` section 8, which replaces `app-shell.md` sections 2 to 4 and 8. Component rules in `minimal-ui.md` section 9 apply to the components in `web/src/components/ui/`. Sections 5, 7 and 8 below are unchanged.

HemFin is a household finance app. Most users are not finance experts, and they are managing money that matters to their family. The interface should feel **calm, plain-spoken and trustworthy**: quiet surfaces, generous spacing, numbers that are easy to read, and no alarm colours unless something really needs attention.

---

## 1. Brand feel

| Quality | What it means in the UI |
|---|---|
| Calm | Warm off-white paper, hairline borders, no shadows, no gradients on working screens, no decorative animation. |
| Trustworthy | Near-black ink as the primary colour, one warm accent, consistent layout, every number traceable to a record. |
| Clear about privacy | Personal and household data always carry a label, an icon and an accent colour. |
| Plain-spoken | Short sentences, no jargon ("renews on 3 Dec", not "next billing cycle anchor"). Sentence case everywhere. |
| Not alarming | Money is shown in neutral text colour. Red is only for errors and destructive actions. Amber is only for things that need attention soon. |

**Do not** use emoji in product UI. **Do not** use money colour to signal good or bad (earnings are not "green" and spending is not "red"). Direction is shown with a sign and a text label.

---

## 2. Colour tokens

Each colour is a CSS variable that holds a **hex value** (for example `#F6F4EF`), set on `:root` (light) and `.dark` (dark). Tailwind CSS v4 maps them to utilities in `@theme inline`. The names follow shadcn/ui so its components work unchanged. HemFin adds `--warm`, `--warm-subtle`, the status tokens (`--success`, `--warning`, `--destructive` and their `-subtle` fills) and the space accents (`--personal`, `--household` and their `-subtle` fills). The theme class is applied by `next-themes` with `attribute="class"`, and it follows the OS setting by default. Settings has a System, Light, Dark switch.

### 2.1 Values

The single source of truth is **`web/src/app/globals.css`**. The table in `minimal-ui.md` section 5.2 lists every token with its light and dark hex, and section 5.4 is the CSS. Do not copy values into other files. Summary of the roles:

| Token | Role |
|---|---|
| `--background`, `--foreground` | Paper and ink: page background and body text |
| `--card`, `--popover` | A shade lighter than the paper: prompt box, report columns, sheets, dialogs, inputs, menus |
| `--muted`, `--muted-foreground` | Track, skeletons and icon circles. Meta text, helper text, placeholders |
| `--accent` | Neutral hover background for rows and ghost buttons (shadcn meaning) |
| `--primary` | The ink: primary button fill, selected segment, toast. Not a blue |
| `--secondary` | Hover fill for outline buttons |
| `--warm`, `--warm-subtle` | The one accent: links, focus ring, spinner, selected marker. Never a button fill |
| `--border` | Hairline dividers and card edges (decorative, 1.2:1) |
| `--input` | Input and outline-button borders (at least 3:1) |
| `--ring` | Focus ring, same as `--warm` |
| `--destructive`, `--success`, `--warning` (+ `-subtle`) | Meaning only, always with an icon and text |
| `--personal`, `--household` (+ `-subtle`) | Space icon colour, 2 px line and badge tint |
| `--chart-1` to `--chart-4` | Charts (Phase 6) |

### 2.2 Using the tokens

- Tailwind utilities: `bg-background`, `bg-card`, `text-muted-foreground`, `text-warm`, `bg-warm-subtle`, `border-input`, `bg-personal-subtle` and so on.
- Radius variables `--radius` (12 px), `--radius-card` (16), `--radius-surface` (20) and `--radius-sheet` (24) feed `rounded-lg`, `rounded-xl`, `rounded-2xl` and `rounded-3xl` (section 4.3).

### 2.3 Contrast (WCAG 2.2 AA)

`minimal-ui.md` section 5.3 lists every measured pair for both themes. `web/src/lib/design/contrast.test.ts` recomputes those pairs from `globals.css` (`npm test`), so a colour change that drops a pair below 4.5:1 (text) or 3:1 (input borders, focus ring) fails the build.

Rules:
- `--muted-foreground` is for meta text and helper text. Body copy is `--foreground`.
- `--warm` text is approved on `--background`, `--card` and `--warm-subtle` only.
- A status colour is only ever placed on its own `-subtle` token or on the background.
- `--border` is not a boundary on its own. Inputs and outline buttons use `--input`.

### 2.4 Space accents (personal vs. household)

The space is the most important context in the app, so it keeps a fixed visual signature. Colour is only a hint: the label always says the space.

| Space | Icon (lucide) | Accent token | Label | Badge |
|---|---|---|---|---|
| Personal | `Lock` | `--personal` | "Personal" | Icon + label + `--personal-subtle` fill |
| Household | `Users` | `--household` | Household name (e.g. "The Rizvi family") | Icon + label + `--household-subtle` fill |

Rules:
- Every page that shows finance data shows a **SpaceBadge** next to its title.
- The phone top bar's bottom border is 2 px in the active space's accent colour. From md up there is no top bar; the space switcher pill in the sidebar is tinted with the space's `-subtle` fill.
- Charts never mix personal and household series in the same chart without a legend.
- Creating a record defaults to the active space. The form shows the space badge in its header, so the user always knows where the record goes.

### 2.5 Money text colours

| Use | Colour |
|---|---|
| Amounts in lists and totals | `--foreground` |
| Secondary amounts (for example, "per month" equivalent) | `--muted-foreground` |
| Upcoming, due soon | `--warning` text plus a clock icon and the words "due in 7 days" |
| Failed or overdue | `--destructive` text plus an alert icon and the word "overdue" |

---

## 3. Typography

**Fonts**, both open source (SIL OFL) and self-hosted by `next/font/google` at build time, so the browser makes no request to a third party and no script is added (`subsets: ["latin"]`, `display: "swap"`):
- **Inter** for the UI (`--font-inter`), fallback `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.
- **Source Serif 4**, weight 400 only, for page titles (h1) and section headings (h2) (`--font-source-serif`), fallback `ui-serif, Georgia, Cambria, serif`.

**Figures:** every amount, date and count uses `tabular-nums` so columns line up.

| Token (Tailwind) | Phone (375) size / line | md and up size / line | Weight | Font | Use |
|---|---|---|---|---|---|
| `text-page-title` | 30 / 38 | 36 / 44 | 400 | serif | h1: page titles |
| `text-section-title` | 22 / 30 | 24 / 32 | 400 | serif | h2: section and dialog titles |
| `text-card-title` | 16 / 24 | 16 / 24 | 600 | sans | h3: row titles in dialogs, empty-state titles inside a panel |
| `text-lead` | 18 / 28 | 18 / 28 | 400 | sans | Intro paragraph under a title. Muted, two lines at most |
| `text-body` | 16 / 24 | 16 / 24 | 400 | sans | Running text, form input text |
| `text-body-strong` | 16 / 24 | 16 / 24 | 500 | sans | Row names, button labels |
| `text-small` | 14 / 20 | 14 / 20 | 400 / 500 | sans | Meta, labels, hints, errors |
| `text-caption` | 12 / 16 | 12 / 16 | 500 | sans | Bottom-nav labels and tags only |
| `text-money-lg` | 28 / 36 | 32 / 40 | 500 | sans | Overview figures and report totals |
| `text-money` | 16 / 24 | 16 / 24 | 500 | sans | Amounts in rows |

The earlier names `text-display`, `text-h1`, `text-h2` and `text-h3` still exist so existing screens inherit the new look: display and h1 are the page title, h2 is the section title and h3 is the card title. New code uses the names in the table.

Rules:
- **Body text is never below 16 px.** Helper text (14 px) is for metadata only, never for paragraphs.
- Nothing is below 12 px. Captions are for nav labels and tags only.
- No bold serif. Serif titles use `letter-spacing: -0.01em`.
- Line length for running text stays under about 70 characters (`max-w-prose`).
- Headings use sentence case ("Your renewals this month"), not Title Case.

---

## 4. Spacing, layout and radius

### 4.1 Spacing scale
We use the Tailwind default 4 px scale. Values used for layout: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.

| Use | Phone | md | xl |
|---|---|---|---|
| Side gutter | 20 px | 32 px | 40 px |
| Top padding of a page | 32 px | 48 px | 48 px |
| Title to content | 24 px | 32 px | 32 px |
| Between sections | 40 px | 48 px | 48 px |
| Row vertical padding | 16 px | 16 px | 16 px |
| Card or panel padding | 20 px | 24 px | 28 px |

### 4.2 Layout constants

| Constant | Phone (375) | Tablet (768) | Desktop (1280) |
|---|---|---|---|
| Top bar | 56 px, sticky, wordmark, space switcher, account avatar | none | none |
| Bottom bar | 64 px + safe-area inset, four destinations | none | none |
| Sidebar | none | 64 px rail (collapsed by default) | 240 px (expanded by default) |
| Main column | 100%, gutter 20 px | max 672 px, centred beside the rail | max 672 px, centred beside the sidebar |
| Min tap target | 44 × 44 px | 44 × 44 px | 44 × 44 px |

The sidebar's collapsed or expanded state is stored in the `hemfin-sidebar` cookie (`open` or `closed`), read on the server, and wins over the width default at every width. The CSS follows `data-sidebar` through the `sb-open:` and `sb-closed:` variants in `globals.css`.

### 4.3 Radius

| Token | Value | Use |
|---|---|---|
| `rounded-md` | 10 px | Checkboxes |
| `rounded-lg` | 12 px | Buttons, inputs, selects, the segmented track, menus |
| `rounded-xl` | 16 px | Cards, report columns, empty-state panels, popovers |
| `rounded-2xl` | 20 px | Dialogs (md and up), the prompt box |
| `rounded-3xl` | 24 px | Bottom sheets (top corners only) |
| `rounded-full` | pill | Space switcher, badges, tags, avatars |

### 4.4 Elevation

**No shadows.** Separation comes from the hairline `--border`, the contrast between paper and card, and a backdrop tint behind sheets and dialogs (`bg-foreground/20` in light, `bg-black/60` in dark). There are no `shadow-*` utilities in the app.

### 4.5 Focus
- Every focusable element shows a **2 px `--ring` outline with a 2 px offset** on `:focus-visible` only. `--ring` is the warm accent.
- Never remove the outline without replacing it.

### 4.6 Motion
- Hover and colour changes: 150 ms, `ease-out`.
- Sheet and dialog enter and exit: 200 ms, `ease-out`, with a slide for the bottom sheet and a fade-and-scale for the dialog.
- Under `prefers-reduced-motion: reduce`, sheets and dialogs fade only, transitions drop to 0 ms, and skeletons do not pulse.

---

## 5. Money and number formatting

Money is the most important content in the app, so the rules are strict.

1. **The API sends amounts as decimal strings** (for example `"1240.50"`) with an ISO-4217 `currency` code. Never convert them to JavaScript `number` for storage or arithmetic. For display, pass the string straight to `Intl.NumberFormat.format`, which keeps the precision in modern engines (ECMA-402 v3).
2. **Format with `Intl.NumberFormat`** using the user's `locale` from their profile (fallback: `en`). Never hand-build currency strings.
3. **Right-align** amounts in tables and lists. Use `tabular-nums`.
4. **Show the currency** in one of these ways:
   - In the **hero total** and single-currency lists: the symbol (`€1,240.00`).
   - In **multi-currency lists** and any row whose currency differs from the space's base currency: the code (`EUR 1,240.00`), using `currencyDisplay: "code"`.
5. **Never round** on the client. Rounding to the currency's minor units is the API's job. Display uses the currency's default fraction digits (2 for EUR, 0 for JPY).
6. **Direction** is shown with a sign and a label, not colour:
   - Expense: no sign, `Expense` in meta text.
   - Income: `+` sign and `Income` in meta text.
   - Negative balances: `-` (the Intl minus sign) and a text label.
7. **Compact notation** (`1.2K`) is only for chart axes. Everywhere else, show the full amount.
8. **Dates** use `Intl.DateTimeFormat` with `{ day: "numeric", month: "short", year: "numeric" }` (for example "3 Dec 2026"). Times are stored in UTC and shown in the user's time zone. Use relative text ("in 3 days") only in notifications and reminders, and always show the absolute date alongside it.

Reference helper (lives in `web/src/lib/format.ts`, built by HEM-003):

```ts
export function formatMoney(
  amount: string,            // decimal string from the API, e.g. "1240.50"
  currency: string,          // ISO-4217, e.g. "EUR"
  locale = "en",
  opts: { code?: boolean; signDisplay?: "auto" | "always" | "exceptZero" } = {},
): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    currencyDisplay: opts.code ? "code" : "symbol",
    signDisplay: opts.signDisplay ?? "auto",
  }).format(amount); // NumberFormat v3 accepts decimal strings without float loss
}
```

---

## 6. Icons

**Set:** `lucide-react`, the only icon library. Stroke width 1.75 (set once for every `.lucide` icon in `globals.css`). Never mix icon sets.

| Size | Use |
|---|---|
| 16 px | Inline with `text-small` (badges, meta rows) |
| 20 px | Buttons, inputs, nav items in the sidebar and top bar |
| 24 px | Bottom-nav icons, card headers |
| 32 px | Empty-state icon (inside a 56 px `--muted` circle) |

Rules:
- Icons with a meaning always have a visible text label or an `aria-label`. Decorative icons get `aria-hidden="true"`.
- Bottom-nav items always show a label.

Navigation and space icons:

| Item | Icon | Item | Icon |
|---|---|---|---|
| Overview | `LayoutDashboard` | Account (menu) | `CircleUser` |
| Transactions | `ArrowLeftRight` | Settings | `Settings` |
| Contracts | `FileText` | Sign out | `LogOut` |
| Household | `Users` | Collapse and expand sidebar | `PanelLeftClose`, `PanelLeftOpen` |
| Personal space | `Lock` | Household space | `Users` |

The notifications, reports, suggestions, assistant and documents icons are gone with their navigation entries (`minimal-ui.md` 8.2). A feature that returns as an Overview card brings its own icon then.

---

## 7. Component inventory and states

Built on shadcn/ui primitives in `web/src/components/ui/`, styled with the tokens above. "Touch target" means the hit area is at least 44 px on phones.

| Component | Variants | States it must show | Notes |
|---|---|---|---|
| **Button** | `default` (primary), `secondary`, `outline`, `ghost`, `destructive`, `link` | default, hover, focus-visible, active, disabled, loading (spinner + same width, `aria-busy`) | Height 44 px on all sizes. Full width on phone for a page's main action. |
| **Input / Textarea** | default | default, hover, focus, filled, invalid (`--destructive` border + message below with an icon), disabled, read-only | Label is always visible above the field. Placeholder is never the label. Min height 44 px. Font 16 px so iOS does not zoom. |
| **Select / Combobox** | single, multi | closed, open, focused option, disabled, empty results | Opens as a bottom sheet on phone. |
| **Checkbox / Switch / RadioGroup** | | unchecked, checked, indeterminate, focus, disabled, invalid | Label is clickable. Hit area 44 px including the label. |
| **Badge** | `neutral`, `personal`, `household`, `success`, `warning`, `destructive`, `outline` | default | Always text plus, where it helps, an icon. Space badges always show the label "Personal" or the household name. |
| **Card** (`HemCard`) | `default`, `interactive` (link-like, hover shows `--accent` border), `muted` | default, hover (interactive only), focus-visible | `rounded-lg`, `--card`, 1 px `--border`. Padding 16 px on phone, 20 px from md. |
| **Dialog / Sheet** | `dialog` (md and up), `sheet` (bottom on phone) | open, closing, loading content, error content | Focus is trapped and returned to the trigger. Escape or the close button dismisses it. Destructive confirmations always need a second button with the action's name. |
| **Dropdown menu / Popover** | | closed, open, focused item, disabled item | Items are at least 44 px tall. |
| **Tooltip** | | hidden, visible on hover or focus | Used for icon-only controls such as the icon rail. Never the only label. |
| **Tabs** | `line`, `segmented` | default, selected, focus, disabled | Scrolls horizontally inside its own container if needed. The page itself never scrolls sideways. |
| **Table** (`DataTable`) | | loading (skeleton rows), empty (EmptyState), error (Alert with retry), sorted | Phone: converts to a card list (`ResponsiveList`), one card per row, with the amount on the right. Money column is right-aligned. |
| **Alert** | `info`, `success`, `warning`, `destructive` | default | Icon + title + one sentence. Uses the `-subtle` token for its background. |
| **Toast** | `success`, `error`, `info` | entering, visible, leaving | Bottom on phone, above the bottom nav with 16 px spacing. Auto-dismisses after 5 s, except errors, which stay until dismissed. |
| **Skeleton** | | pulsing (disabled under reduced motion) | Same dimensions as the final content. Used for every list and card while loading. |
| **EmptyState** | `page`, `inline` | default | See `app-shell.md`, section 6. Always has one primary next action, except where the viewer's role cannot take the action. Exception recorded in `households.md` 6.3: a member's only-owner card has no action, because a member cannot invite. |
| **Avatar / Initials** | | default | Initials on `--muted`. Not used as a space indicator. |
| **Progress** | | determinate, indeterminate | Used for document upload and analysis. Always has a text label with the percentage. |
| **SpaceBadge** | `personal`, `household` | default | See `app-shell.md`. |
| **MoneyText** | `neutral`, `muted`, `warning`, `destructive`; sizes `sm`, `md`, `lg` | default, negative, zero, loading | Uses `formatMoney`. `tabular-nums`. |

### 7.1 Interaction rules
- Forms validate on blur and on submit. Errors appear under the field in `--destructive` with an icon and specific text ("Enter an amount greater than 0"), never "Invalid input".
- Destructive actions (delete contract, remove member, revoke invitation) open a confirmation dialog or sheet that names the item and the consequence. The confirm button uses the `destructive` variant and the action's name ("Delete contract"), never "OK".
- Saving is optimistic only where the API has already confirmed the write. Otherwise the button shows its loading state.
- Errors from the API (RFC 7807) show the `title` and `detail` in an Alert inside the affected section. The page itself stays usable.

---

## 8. Copy and tone

- Use "you" for the signed-in user and the household name for shared data ("The Rizvi family has 4 contracts").
- Say what something does, not what it is called in the code. "Add a contract", not "Create Contract entity".
- Reassure about privacy at moments where it matters: sign-in, household invitations and the first personal record. Example: "Only you can see personal records. Household members see only what the household shares."
- Empty states invite the next step, they do not apologise.
- No exclamation marks in errors. Keep success messages short ("Contract saved").
