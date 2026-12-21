import { expect, test, type Page } from "@playwright/test";
import {
  failFinance,
  failLists,
  isoIn,
  seedContracts,
  seedEntries,
  seedExpenses,
  seedSources,
  storedFinance,
  type SeedEntry,
  type SeedExpense,
} from "./support/auth";
import {
  addTransaction,
  dialogOf,
  expectAllTapTargets,
  expectNoHorizontalScroll,
  heading1,
  isPhone,
  setup,
  snap as snapTo,
  toastText,
} from "./support/ui";

// HEM-036: the merged Transactions list (docs/design/minimal-ui.md 10.2), against the mock backend
// (tests/support/mock-backend.mjs). Replaces the HEM-022 expenses and income specs: add, edit, delete,
// filters and pagination are all covered here, on the one screen. Each test signs in as its own user
// and seeds its own spaces and records, so parallel tests never share state. Screenshots of every
// state land in test-results/screenshots/hem036/<phone|tablet|desktop>/<state>-<light|dark>.png.

const snap = (page: Page, info: Parameters<typeof snapTo>[1], name: string, opts: { view?: boolean } = {}) => snapTo(page, info, "hem036", name, opts);
const rows = (page: Page) => page.getByTestId("transaction-row");
/** Reads every month. Waits for hydration first (the Add button is disabled until then): a select changed before it is reset. */
async function allTime(page: Page) {
  await expect(page.getByRole("button", { name: "Add by hand", exact: true })).toBeEnabled();
  await page.getByTestId("period").selectOption("all");
}
/** The empty state's "Add one by hand": the same Add menu as the header's (a sheet on a phone, a menu from md). */
async function addByHand(page: Page, choice: "Spending" | "Earnings") {
  await page.getByTestId("transactions-empty").getByRole("button", { name: "Add by hand" }).click();
  if (isPhone(page)) await page.getByRole("dialog", { name: "Add by hand", exact: true }).getByRole("button", { name: choice }).click();
  else await page.getByRole("menuitem", { name: choice }).click();
}
const filtersToggle = (page: Page) => page.getByTestId("filter-toggle");

// Seeds with fixed dates are read with "All time" (the default period is this month, whenever the suite runs).
const GROCERIES: SeedExpense = { category: "food", description: "Groceries", merchant: "Corner Market", amount: "64.20", spent_on: "2026-11-12" };
const TRAIN: SeedExpense = { category: "transport", description: "Train tickets", amount: "540.00", spent_on: "2026-11-09" };
const COFFEE: SeedExpense = { category: "subscription.streaming", description: "Coffee subscription", amount: "9.00", currency: "USD", spent_on: "2026-10-30" };
const PAY: SeedEntry = { description: "November pay", amount: "2850.00", received_on: "2026-11-28" };
const INVOICE: SeedEntry = { description: "Invoice 14", amount: "600.00", currency: "USD", received_on: "2026-11-16" };

/** The first day of the month `back` months ago, "YYYY-MM-DD", and its "YYYY-MM". */
function monthsAgo(back: number) {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - back);
  const p = (n: number) => String(n).padStart(2, "0");
  const month = `${d.getFullYear()}-${p(d.getMonth() + 1)}`;
  return { month, first: `${month}-01`, title: new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(d) };
}

test.describe.configure({ timeout: 120_000 });

test.describe("transactions list", () => {
  test("one list, newest first: spending without a sign, earnings with a plus, no table, no overflow", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [GROCERIES, TRAIN, COFFEE, { ...GROCERIES, description: "Imported lunch", merchant: null, amount: "98.00", spent_on: "2026-11-20", source: "import" }]);
    const { ids } = await seedSources(spaceId, [{ name: "Northwind Ltd" }]);
    await seedEntries(spaceId, [{ ...PAY, source_id: ids[0] }, INVOICE]);
    await page.goto("/transactions");
    await expect(heading1(page, "Transactions")).toBeVisible();
    await allTime(page);
    await expect(rows(page)).toHaveCount(6);

    // Newest first, across both kinds.
    const order = await rows(page).locator("button").evaluateAll((els) => els.map((el) => (el.getAttribute("aria-label") ?? "").split(",")[0]));
    expect(order).toEqual(["November pay", "Imported lunch", "Invoice 14", "Groceries", "Train tickets", "Coffee subscription"]);
    // Date groups are h2s; rows are buttons in a list, never table cells.
    await expect(page.getByRole("heading", { level: 2, name: "28 nov. 2026" })).toBeVisible();
    await expect(page.locator("table")).toHaveCount(0);
    await expect(page.locator("main ul > li")).not.toHaveCount(0);

    const groceries = rows(page).filter({ hasText: "Groceries" });
    await expect(groceries).toContainText("64,20 kr");
    await expect(groceries).not.toContainText("+");
    await expect(groceries).toContainText("Food");
    const pay = rows(page).filter({ hasText: "November pay" });
    await expect(pay).toContainText("+2 850,00 kr");
    await expect(pay).toContainText("Earnings");
    await expect(pay).toContainText("Northwind Ltd");
    // A record stored in another currency shows its own code, with no conversion.
    await expect(rows(page).filter({ hasText: "Invoice 14" })).toContainText("+600,00 USD");
    // The Imported tag is words plus an icon, in the meta line; manual rows have none.
    await expect(rows(page).filter({ hasText: "Imported lunch" })).toContainText("Imported");
    await expect(groceries).not.toContainText("Imported");

    // The whole row is one button with the title, direction, amount and date as its name.
    await expect(page.getByRole("button", { name: "Groceries, 64,20 kr, 12 nov. 2026" })).toBeVisible();
    await expect(page.getByRole("button", { name: "November pay, earnings, +2 850,00 kr, 28 nov. 2026" })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectAllTapTargets(page.locator("main"));
    await snap(page, info, "list-populated");
  });

  test("the period: This month by default, then Last 3 months, This year and All time, in the address too", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [
      { ...GROCERIES, description: "Today lunch", spent_on: isoIn(0) },
      { ...GROCERIES, description: "Two months ago", spent_on: monthsAgo(2).first },
      { ...GROCERIES, description: "Three months ago", spent_on: monthsAgo(3).first },
      { ...GROCERIES, description: "Long ago", spent_on: "2000-01-01" },
    ]);
    await seedEntries(spaceId, [{ ...PAY, description: "Pay today", received_on: isoIn(0) }]);
    await page.goto("/transactions");
    const period = page.getByTestId("period");
    await expect(period.locator("option")).toHaveText(["This month", "Last 3 months", "This year", "All time"]);
    await expect(period.locator("option:checked")).toHaveText("This month");
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).first().locator("xpath=ancestor::section//h2")).toHaveText("Today");
    await expect(page).toHaveURL(/\/transactions$/); // the default is not in the address

    await period.selectOption("3months");
    await expect(rows(page)).toHaveCount(3);
    await expect(page.getByText("Two months ago")).toBeVisible();
    await expect(page.getByText("Three months ago")).toHaveCount(0);
    await expect(page).toHaveURL(/period=3months/);
    await period.selectOption("year");
    await expect(page.getByText("Today lunch")).toBeVisible();
    await expect(page.getByText("Long ago")).toHaveCount(0);
    await expect(page).toHaveURL(/period=year/);
    await period.selectOption("all");
    await expect(rows(page)).toHaveCount(5);
    await expect(page).toHaveURL(/period=all/);
    await period.selectOption("month");
    await expect(rows(page)).toHaveCount(2);
    await expect(page).toHaveURL(/\/transactions$/);

    // A shared link opens on its period; an unknown one falls back to this month.
    await page.goto("/transactions?period=all");
    await expect(period.locator("option:checked")).toHaveText("All time");
    await expect(rows(page)).toHaveCount(5);
    await page.goto("/transactions?period=week");
    await expect(period.locator("option:checked")).toHaveText("This month");
  });
  test("with no ?period= the period is This month, and the type from the address leaves it alone", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ ...GROCERIES, spent_on: isoIn(0) }, { ...TRAIN, spent_on: "2000-01-01" }]);
    for (const path of ["/transactions", "/transactions?type=spending"]) {
      await page.goto(path);
      await expect(page.getByTestId("period")).toHaveValue("month");
      await expect(page.getByTestId("period").locator("option:checked")).toHaveText("This month");
      await expect(rows(page)).toHaveCount(1);
    }
  });

  test("a household list says who a transaction is for, never an email", async ({ page, context }, info) => {
    const { spaceId, jordanId } = await setup(context, info, { household: true });
    await seedExpenses(spaceId, [{ ...TRAIN, member_user_id: jordanId }, GROCERIES]);
    await seedEntries(spaceId, [{ ...PAY, member_user_id: jordanId }]);
    await page.goto("/transactions");
    await allTime(page);
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).filter({ hasText: "Train tickets" })).toContainText("For Jordan Kim");
    await expect(rows(page).filter({ hasText: "November pay" })).toContainText("For Jordan Kim");
    await expect(rows(page).filter({ hasText: "Groceries" })).not.toContainText("For ");
    await expect(page.locator("main")).not.toContainText("@");
    await expectNoHorizontalScroll(page);
    await snap(page, info, "list-household");
  });

  test("Show 25 more loads the next page and the day stays one group", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, Array.from({ length: 14 }, (_, i) => ({ category: "food", description: `Expense ${String(i + 1).padStart(2, "0")}`, spent_on: isoIn(0) })));
    await seedEntries(spaceId, Array.from({ length: 13 }, (_, i) => ({ description: `Payment ${String(i + 1).padStart(2, "0")}`, received_on: isoIn(0) })));
    await page.goto("/transactions");
    await expect(rows(page)).toHaveCount(25);
    await snap(page, info, "list-more");
    const more = page.getByRole("button", { name: "Show 25 more" });
    await expect(more).toBeVisible();
    expect((await more.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await more.click();
    await expect(rows(page)).toHaveCount(27);
    await expect(page.getByRole("heading", { level: 2, name: "Today" })).toHaveCount(1);
    await expect(more).toHaveCount(0);
    // Every row once: the cursor neither skipped nor repeated one.
    const names = await rows(page).locator("button").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
    expect(new Set(names).size).toBe(27);
  });

  test("a page requested before a filter change is dropped, not appended to the new list", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [
      ...Array.from({ length: 27 }, (_, i) => ({ category: "food", description: `Food ${String(i + 1).padStart(2, "0")}`, spent_on: isoIn(0) })),
      { category: "transport", description: "Only transport", spent_on: isoIn(0) },
    ]);
    await page.goto("/transactions");
    await expect(rows(page)).toHaveCount(25);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      (url) => url.pathname.endsWith("/transactions") && url.searchParams.has("cursor"),
      async (route) => {
        await gate;
        await route.continue();
      },
    );
    const held = page.waitForResponse((r) => r.url().includes("cursor="));
    await page.getByRole("button", { name: "Show 25 more" }).click();
    await filtersToggle(page).click();
    await page.getByLabel("Category", { exact: true }).selectOption({ label: "Transport" });
    await expect(rows(page)).toHaveCount(1);
    release();
    await held;
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText("Only transport");
    await expect(page.getByRole("button", { name: /Show 25 more|Loading/ })).toHaveCount(0);
  });

  test("a long title and a long merchant stay on one line: no horizontal scroll at any width", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    const long = "A very long description with Supercalifragilisticexpialidocious_and_more_without_any_break_points";
    await seedExpenses(spaceId, [{ ...GROCERIES, description: long, merchant: long, amount: "99999999999999.00", spent_on: isoIn(0) }]);
    await seedEntries(spaceId, [{ ...PAY, description: long, amount: "99999999999999.00", received_on: isoIn(0) }]);
    await page.goto("/transactions");
    await expect(rows(page)).toHaveCount(2);
    await expectNoHorizontalScroll(page);
    for (const row of await rows(page).all()) expect((await row.boundingBox())!.height).toBeLessThan(90); // one title line, one meta line
    await expectAllTapTargets(page.locator("main"));
  });

  test("empty: no transactions yet, one way to add, nothing to filter", async ({ page, context }, info) => {
    await setup(context, info);
    await page.goto("/transactions");
    await expect(page.getByRole("heading", { level: 2, name: "No transactions yet" })).toBeVisible();
    await expect(page.getByTestId("filter-toggle")).toHaveCount(0);
    await expect(page.getByRole("radiogroup", { name: "Transaction type" })).toHaveCount(0);
    // The header's Add is hidden: the empty state is the one place to add.
    await expect(page.locator("[data-slot=page-header]").getByRole("button", { name: "Add by hand" })).toHaveCount(0);
    // The empty state's one primary is the upload (a real link). "Add one by hand" is the same Add menu as the header's (M5).
    await expect(page.getByRole("link", { name: "Upload a file" })).toHaveAttribute("href", "/transactions/import");
    await expect(page.getByRole("button", { name: "Add spending" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add earnings" })).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await expectAllTapTargets(page.locator("main"));
    await snap(page, info, "list-empty");
    await page.getByTestId("transactions-empty").getByRole("button", { name: "Add by hand" }).click();
    if (isPhone(page)) {
      const sheet = page.getByRole("dialog", { name: "Add by hand", exact: true });
      await expect(sheet.getByRole("button")).toContainText(["Spending", "Earnings", "Contract"]);
      await sheet.getByRole("button", { name: "Spending" }).click();
    } else {
      await expect(page.getByRole("menuitem")).toHaveText(["Spending", "Earnings", "Contract"]);
      await page.getByRole("menuitem", { name: "Spending" }).click();
    }
    await expect(dialogOf(page, "Add spending")).toBeVisible();
  });

  test("focus goes to the list heading after the first add from the empty state", async ({ page, context }, info) => {
    await setup(context, info);
    await page.goto("/transactions");
    await page.getByTestId("transactions-empty").getByRole("button", { name: "Add by hand" }).click(); // the empty state's control: it unmounts after the save
    if (isPhone(page)) await page.getByRole("dialog", { name: "Add by hand", exact: true }).getByRole("button", { name: "Earnings" }).click();
    else await page.getByRole("menuitem", { name: "Earnings" }).click();
    const dlg = dialogOf(page, "Add earnings");
    await dlg.getByLabel("Amount", { exact: true }).fill("40");
    await dlg.getByRole("button", { name: "Save earnings" }).click();
    await expect(dlg).toHaveCount(0);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "Your transactions" })).toBeFocused();
  });

  test("loading skeleton, then an error with Retry", async ({ page, context }, info) => {
    const { me, spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ ...GROCERIES, spent_on: isoIn(0) }]);
    await failLists(me, { delay_ms: 4000 });
    await page.goto("/transactions");
    await expect(page.getByTestId("transactions-loading")).toBeVisible();
    await expect(page.getByTestId("transactions-loading")).toHaveAttribute("aria-busy", "true");
    await expect(page.getByRole("status").filter({ hasText: "Loading transactions" })).toHaveCount(1);
    await snap(page, info, "list-loading", { view: true });
    await failLists(me, { delay_ms: 0 });
    await expect(page.getByTestId("transactions-list")).toBeVisible({ timeout: 15_000 });

    await failFinance(me, { list: true });
    await page.reload();
    const error = page.getByRole("alert").filter({ has: page.getByTestId("transactions-error") }).or(page.getByTestId("transactions-error"));
    await expect(error.first()).toHaveAttribute("role", "alert");
    await expect(page.getByTestId("transactions-error").getByRole("heading", { name: "Transactions did not load" })).toBeVisible();
    await expect(page.getByTestId("transactions-error")).toContainText("We could not load your transactions just now.");
    await expect(page.getByTestId("transactions-error").locator("svg")).toBeVisible(); // the alert icon
    await snap(page, info, "list-error");
    await failFinance(me, { list: false });
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByTestId("transactions-list")).toBeVisible();
  });

  test("switching space shows the skeleton, then only the new space's transactions", async ({ page, context }, info) => {
    const { me, spaceId, personalId } = await setup(context, info, { household: true });
    await seedExpenses(personalId, [{ ...GROCERIES, description: "Personal lunch", spent_on: isoIn(0) }]);
    await seedEntries(spaceId, [{ ...PAY, description: "Household pay", received_on: isoIn(0) }]);
    await page.goto("/transactions");
    await expect(rows(page)).toContainText("Household pay");
    await failLists(me, { delay_ms: 2500 });
    await page.getByRole("button", { name: /^Active space/ }).click();
    await page.getByRole("menuitemradio", { name: /Personal/ }).click();
    await expect(page.getByTestId("transactions-loading")).toBeVisible();
    await expect(page.getByText("Household pay")).toHaveCount(0);
    await expect(rows(page)).toContainText("Personal lunch", { timeout: 15_000 });
    await expect(rows(page)).toHaveCount(1);
  });
});

test.describe("filters", () => {
  test("the type switch is a radio group under the title; Spending and Earnings narrow the list and the address", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [GROCERIES, TRAIN]);
    await seedEntries(spaceId, [PAY]);
    await page.goto("/transactions");
    await allTime(page);
    const group = page.getByRole("radiogroup", { name: "Transaction type" });
    await expect(group.getByRole("radio")).toHaveText(["All", "Spending", "Earnings"]);
    await expect(group.getByRole("radio", { name: "All" })).toBeChecked();
    // Under the title, above the list.
    const title = (await heading1(page, "Transactions").boundingBox())!;
    const box = (await group.boundingBox())!;
    expect(box.y).toBeGreaterThan(title.y + title.height - 1);
    expect(box.height).toBeGreaterThanOrEqual(44);
    // The track spans the column and its three items are equal, with their full labels (no ellipsis).
    const column = (await page.locator("main > div").first().boundingBox())!;
    expect(box.width).toBeGreaterThan(column.width - 2);
    const items = await group.getByRole("radio").evaluateAll((els) =>
      els.map((el) => {
        const label = el.querySelector("span")!;
        return { width: el.getBoundingClientRect().width, scrollWidth: label.scrollWidth, clientWidth: label.clientWidth };
      }),
    );
    for (const i of items) expect(i.scrollWidth, "label truncated").toBeLessThanOrEqual(i.clientWidth);
    expect(Math.max(...items.map((i) => i.width)) - Math.min(...items.map((i) => i.width))).toBeLessThan(2);
    await expect(rows(page)).toHaveCount(3);

    await group.getByRole("radio", { name: "Spending" }).click();
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).filter({ hasText: "November pay" })).toHaveCount(0);
    await expect(page).toHaveURL(/\/transactions\?type=spending&period=all$/);
    await group.getByRole("radio", { name: "Earnings" }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText("November pay");
    await expect(page).toHaveURL(/\/transactions\?type=earnings&period=all$/);
    await group.getByRole("radio", { name: "Earnings" }).press("ArrowLeft");
    await expect(group.getByRole("radio", { name: "Spending" })).toBeChecked();
    await group.getByRole("radio", { name: "All" }).click();
    await expect(rows(page)).toHaveCount(3);
    await expect(page).toHaveURL(/\/transactions\?period=all$/);
  });

  test("Filter opens a disclosure with Category and Imported only; chips show what is on and remove it", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [
      GROCERIES,
      TRAIN,
      { ...COFFEE, category: "subscription.software", description: "Editor", currency: "SEK" },
      { ...GROCERIES, description: "Imported lunch", spent_on: "2026-11-20", source: "import" },
    ]);
    await seedEntries(spaceId, [PAY, { ...INVOICE, source: "import" }]);
    await page.goto("/transactions");
    await allTime(page);
    await expect(rows(page)).toHaveCount(6);

    const toggle = filtersToggle(page);
    await expect(toggle).toHaveText("Filter");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("filters")).toBeHidden();
    expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await snap(page, info, "list-filters-open");
    await expectAllTapTargets(page.getByTestId("filters"));

    // Imported only: the source=import filter, both kinds.
    await page.getByLabel("Imported only").check();
    await expect(rows(page)).toHaveCount(2);
    await expect(toggle).toHaveText("Filter: 1 applied");
    await expect(page.getByTestId("chips")).toContainText("Imported only");
    await page.getByRole("button", { name: "Remove filter: Imported only" }).click();
    await expect(rows(page)).toHaveCount(6);
    await expect(page.getByTestId("chips")).toHaveCount(0);

    // A category matches spending only; earnings have no category.
    await page.getByLabel("Category", { exact: true }).selectOption({ label: "Food" });
    await expect(rows(page)).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Remove filter: Food" })).toBeVisible();
    await page.getByLabel("Imported only").check();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText("Imported lunch");
    await snap(page, info, "list-filtered");
    await page.getByRole("button", { name: "Remove filter: Food" }).click();
    await expect(rows(page)).toHaveCount(2);
  });

  test("no match: an inline message with Clear filters, which also clears the period and the type", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [GROCERIES]);
    await page.goto("/transactions");
    await expect(page.getByTestId("no-match")).toContainText("Nothing matches these filters.");
    await snap(page, info, "list-no-match");
    // Not the empty state: the filters stay, and so does the header's Add.
    await expect(page.getByRole("heading", { name: "No transactions yet" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add by hand", exact: true })).toBeVisible();
    const clear = page.getByTestId("no-match").getByRole("button", { name: "Clear filters" });
    expect((await clear.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await clear.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)"); // a ghost button
    await clear.click();
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByTestId("period").locator("option:checked")).toHaveText("All time");
  });

  test("the contract page links here with a removable chip", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    const { ids } = await seedContracts(spaceId, [{ name: "Car insurance", category: "insurance.car" }, { name: "Gym", category: "membership.gym" }]);
    await seedExpenses(spaceId, [
      { ...GROCERIES, description: "Premium", contract_id: ids[0] },
      { ...TRAIN, description: "Gym fee", contract_id: ids[1] },
      COFFEE,
    ]);
    await seedEntries(spaceId, [PAY]);
    await page.goto(`/contracts/${ids[0]}`);
    await page.getByRole("link", { name: "Expenses for this contract" }).click();
    await expect(page).toHaveURL(new RegExp(`/transactions\\?type=spending&contract=${ids[0]}`));
    await allTime(page);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText("Premium");
    const chip = page.getByTestId("contract-chip");
    await expect(chip).toContainText("Car insurance");
    const remove = page.getByRole("button", { name: "Remove filter: Car insurance" });
    expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const removeBox = (await remove.boundingBox())!;
    expect(removeBox.height).toBeGreaterThanOrEqual(44);
    expect(removeBox.width).toBeGreaterThanOrEqual(44);
    await snap(page, info, "list-contract-chip");
    await remove.click();
    await expect(rows(page)).toHaveCount(3); // still Spending
    await expect(chip).toHaveCount(0);
    await expect(page).toHaveURL(/\/transactions\?type=spending&period=all$/);
  });
});

test.describe("the Add menu", () => {
  test("one Add button opens Spending, Earnings and Contract; each goes where it says", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ ...GROCERIES, spent_on: isoIn(0) }]);
    await page.goto("/transactions");
    await expect(rows(page)).toHaveCount(1);
    // One visible Add at every width, in the page header, with the Import entry beside or under it (HEM-034).
    await expect(page.getByRole("button", { name: "Add by hand", exact: true })).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Upload a file" })).toHaveCount(1);
    const add = page.getByRole("button", { name: "Add by hand", exact: true });
    const box = (await add.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    if (isPhone(page)) expect(box.width).toBeGreaterThan(300); // full width on a phone
    await addTransaction(page, "Spending");
    await expect(dialogOf(page, "Add spending")).toBeVisible();
    await dialogOf(page, "Add spending").getByRole("button", { name: "Cancel" }).click();
    await expect(dialogOf(page, "Add spending")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Your transactions" })).toBeFocused(); // the menu item is gone

    await addTransaction(page, "Earnings");
    await expect(dialogOf(page, "Add earnings")).toBeVisible();
    await dialogOf(page, "Add earnings").getByRole("button", { name: "Cancel" }).click();

    await addTransaction(page, "Contract");
    await expect(page).toHaveURL(/\/contracts\?new=1$/);
    await expect(dialogOf(page, "Add a contract")).toBeVisible();
  });

  test("the menu looks right: a bottom sheet on a phone, a small menu from md", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ ...GROCERIES, spent_on: isoIn(0) }]);
    await page.goto("/transactions");
    await page.getByRole("button", { name: "Add by hand", exact: true }).click();
    if (isPhone(page)) {
      const sheet = page.getByRole("dialog", { name: "Add" });
      await expect(sheet.getByRole("button")).toContainText(["Spending", "Earnings", "Contract"]);
      await expectAllTapTargets(sheet);
      const b = (await sheet.boundingBox())!;
      expect(b.y + b.height).toBeGreaterThan(page.viewportSize()!.height - 2);
    } else {
      const menu = page.getByRole("menu");
      await expect(menu.getByRole("menuitem")).toHaveText(["Spending", "Earnings", "Contract"]);
      for (const item of await menu.getByRole("menuitem").all()) expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await snap(page, info, "list-add-menu", { view: true });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("/expenses?new=1 and /income?new=1 open the right dialog", async ({ page, context }, info) => {
    await setup(context, info);
    await page.goto("/expenses?new=1");
    await expect(page).toHaveURL(/\/transactions\?(?=.*type=spending)(?=.*new=1)/);
    await expect(dialogOf(page, "Add spending")).toBeVisible();
    await dialogOf(page, "Add spending").getByRole("button", { name: "Cancel" }).click();
    await expect(page).toHaveURL(/\/transactions\?type=spending$/); // `new` is taken off, so a reload does not reopen it
    await page.goto("/income?new=1");
    await expect(dialogOf(page, "Add earnings")).toBeVisible();
  });

  test("an old link with a stale contract_id lands on a clean address", async ({ page, context }, info) => {
    await setup(context, info);
    const id = "0b9a2a3e-52c0-4b3f-8d7c-8f1f4d6f0a11";
    await page.goto(`/expenses?contract_id=${id}`);
    await expect(page).toHaveURL(new RegExp(`/transactions\\?type=spending&contract=${id}$`));
    await expect(page.getByTestId("contract-chip")).toBeVisible();
  });
});

test.describe("add spending", () => {
  test("quick add: four fields, a string amount, a toast, and the category is remembered", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ ...GROCERIES, spent_on: isoIn(0) }]);
    await page.goto("/transactions");
    await addTransaction(page, "Spending");
    const dlg = dialogOf(page, "Add spending");
    await expect(dlg).toBeVisible();
    await expect(dlg.getByLabel("Amount", { exact: true })).toBeFocused();
    await expect(dlg.getByLabel("Currency")).toHaveCount(0); // SEK only
    await expect(dlg.getByLabel("Date", { exact: true })).toHaveValue(isoIn(0));
    await expect(dlg.getByLabel("Category", { exact: true })).toHaveValue("");
    await expect(dlg.getByLabel("Applies to (optional)")).toHaveCount(0); // personal space
    await expect(dlg.getByRole("button", { name: "More details" })).toHaveAttribute("aria-expanded", "false");
    await expect(dlg.getByLabel("Description (optional)")).toBeHidden();
    await snap(page, info, "form-spending-empty", { view: true });

    await dlg.getByLabel("Amount", { exact: true }).fill("12,50");
    await dlg.getByLabel("Category", { exact: true }).selectOption({ label: "Food" });
    await dlg.getByRole("button", { name: "More details" }).click();
    await dlg.getByLabel("Description (optional)").fill("Lunch");
    await dlg.getByLabel("Merchant (optional)").fill("Corner Cafe");
    await snap(page, info, "form-spending-filled", { view: true });
    await dlg.getByRole("button", { name: "Save spending" }).click();
    await expect(dlg).toHaveCount(0);
    await expect(toastText(page)).toContainText("Spending added.");
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).filter({ hasText: "Lunch" })).toContainText("12,50 kr");
    const saved = (await storedFinance<Record<string, unknown>>(spaceId, "expenses")).find((e) => e.description === "Lunch");
    expect(saved).toMatchObject({ amount: "12.50", currency: "SEK", category: "food", merchant: "Corner Cafe", contract_id: null, member_user_id: null, spent_on: isoIn(0) });

    await addTransaction(page, "Spending");
    await expect(dialogOf(page, "Add spending").getByLabel("Category", { exact: true }).locator("option:checked")).toHaveText("Food");
  });

  test("Save and add another keeps the dialog, the category and the date, and focuses the amount", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ ...GROCERIES, spent_on: isoIn(0) }]);
    await page.goto("/transactions");
    await addTransaction(page, "Spending");
    const dlg = dialogOf(page, "Add spending");
    await dlg.getByLabel("Amount", { exact: true }).fill("3.40");
    await dlg.getByLabel("Category", { exact: true }).selectOption({ label: "Transport" });
    await dlg.getByLabel("Date", { exact: true }).fill(isoIn(0));
    await dlg.getByRole("button", { name: "Save and add another" }).click();
    await expect(toastText(page)).toContainText("Spending added. Add another.");
    await expect(dlg).toBeVisible();
    await expect(dlg.getByLabel("Amount", { exact: true })).toHaveValue("");
    await expect(dlg.getByLabel("Amount", { exact: true })).toBeFocused();
    await expect(dlg.getByLabel("Category", { exact: true })).toHaveText(/Transport/);
    await dlg.getByLabel("Amount", { exact: true }).fill("4");
    await dlg.getByRole("button", { name: "Save spending" }).click();
    await expect(dlg).toHaveCount(0);
    await expect(rows(page)).toHaveCount(3);
    expect((await storedFinance<{ amount: string }>(spaceId, "expenses")).map((e) => e.amount).sort()).toEqual(["3.40", "4", "64.20"]);
  });

  test("a household form offers Applies to with names and a contract link; both are saved", async ({ page, context }, info) => {
    const { spaceId, jordanId } = await setup(context, info, { household: true });
    const { ids } = await seedContracts(spaceId, [{ name: "Electricity", category: "utility.electricity" }, { name: "Old plan", category: "utility.internet", status: "cancelled" }]);
    await seedExpenses(spaceId, [{ ...GROCERIES, spent_on: isoIn(0) }]);
    await page.goto("/transactions");
    await addTransaction(page, "Spending");
    const dlg = dialogOf(page, "Add spending");
    await dlg.getByRole("button", { name: "More details" }).click();
    const applies = dlg.getByLabel("Applies to (optional)");
    await expect(applies.locator("option")).toHaveText(["Whole household", "Alex Lee", "Jordan Kim"]);
    await expect(dlg).not.toContainText("@");
    await expect(dlg).toContainText("If the contract is deleted, this spending stays and loses the link.");
    await expect(dlg.getByLabel("Linked contract (optional)").locator("option")).toHaveText(["No contract", "Electricity"]); // active ones only
    await dlg.getByLabel("Amount", { exact: true }).fill("75");
    await dlg.getByLabel("Category", { exact: true }).selectOption({ label: "Electricity" });
    await dlg.getByLabel("Linked contract (optional)").selectOption(ids[0]);
    await applies.selectOption(jordanId);
    await dlg.getByRole("button", { name: "Save spending" }).click();
    await expect(dlg).toHaveCount(0);
    await expect(rows(page).first()).toContainText("For Jordan Kim");
    const saved = (await storedFinance<{ amount: string; contract_id: string; member_user_id: string }>(spaceId, "expenses")).find((e) => e.amount === "75")!;
    expect([saved.contract_id, saved.member_user_id]).toEqual([ids[0], jordanId]);
  });

  test("client validation: messages under the fields, focus on the first, no request sent", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await page.goto("/transactions");
    await addByHand(page, "Spending");
    const dlg = dialogOf(page, "Add spending");
    await expect(dlg.locator("#amount-hint")).toHaveText("Use a comma before the öre, like 12,50.");
    await dlg.getByLabel("Date", { exact: true }).fill("");
    await dlg.getByRole("button", { name: "Save spending" }).click();
    await expect(dlg.getByText("Enter the amount.")).toBeVisible();
    await expect(dlg.getByText("Choose a category.")).toBeVisible();
    await expect(dlg.getByText("Enter the date you paid.")).toBeVisible();
    await expect(dlg.getByLabel("Amount", { exact: true })).toBeFocused();
    await expect(dlg.getByLabel("Amount", { exact: true })).toHaveAttribute("aria-invalid", "true");
    await snap(page, info, "form-spending-errors", { view: true });

    await dlg.getByLabel("Amount", { exact: true }).fill("12,5,0");
    await dlg.getByLabel("Category", { exact: true }).selectOption({ label: "Food" });
    await dlg.getByLabel("Date", { exact: true }).fill(isoIn(3));
    await dlg.getByRole("button", { name: "Save spending" }).click();
    await expect(dlg.getByText("Use a comma before the öre, like 12,50.")).toBeVisible();
    await expect(dlg.getByText("The date cannot be more than a day in the future.")).toBeVisible();
    expect(await storedFinance(spaceId, "expenses")).toHaveLength(0);
    await dlg.getByLabel("Amount", { exact: true }).fill("12.50"); // a dot works too
    await dlg.getByLabel("Date", { exact: true }).fill(isoIn(1)); // tomorrow is fine
    await dlg.getByRole("button", { name: "Save spending" }).click();
    await expect(dlg).toHaveCount(0);
    expect(await storedFinance(spaceId, "expenses")).toHaveLength(1);
  });

  test("a server refusal and a lost connection show a message at the top; the values stay", async ({ page, context }, info) => {
    const { me, spaceId } = await setup(context, info);
    await page.goto("/transactions");
    await addByHand(page, "Spending");
    const dlg = dialogOf(page, "Add spending");
    await dlg.getByLabel("Amount", { exact: true }).fill("12,50");
    await dlg.getByLabel("Category", { exact: true }).selectOption({ label: "Food" });
    await failFinance(me, { save: true });
    await dlg.getByRole("button", { name: "Save spending" }).click();
    await expect(dlg.getByTestId("form-message").first()).toContainText("Something went wrong. Try again in a moment.");
    await expect(dlg.getByLabel("Amount", { exact: true })).toHaveValue("12,50");
    await failFinance(me, { save: false });
    await page.route("**/api/v1/spaces/*/expenses", (route) => route.abort());
    await dlg.getByRole("button", { name: "Save spending" }).click();
    await expect(dlg.getByTestId("form-message").first()).toContainText("We could not reach the server. Check your connection and try again.");
    await page.unroute("**/api/v1/spaces/*/expenses");
    await dlg.getByRole("button", { name: "Save spending" }).click();
    await expect(dlg).toHaveCount(0);
    expect(await storedFinance(spaceId, "expenses")).toHaveLength(1);
  });

  test("categories that cannot load: the form says so with Retry", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ ...GROCERIES, spent_on: isoIn(0) }]);
    await page.route("**/api/v1/spaces/*/categories*", (route) =>
      route.fulfill({ status: 500, contentType: "application/problem+json", body: JSON.stringify({ title: "Internal Server Error", status: 500 }) }),
    );
    await page.goto("/transactions");
    await expect(rows(page)).toContainText("Food"); // the row carries its own category name
    await addTransaction(page, "Spending");
    const dlg = dialogOf(page, "Add spending");
    await expect(dlg).toContainText("We could not load the lists for this form just now.");
    await page.unroute("**/api/v1/spaces/*/categories*");
    await dlg.getByRole("button", { name: "Retry" }).click();
    await expect(dlg.getByLabel("Category", { exact: true })).toBeVisible();
  });

  test("unsaved changes ask before closing; a clean form closes at once", async ({ page, context }, info) => {
    await setup(context, info);
    await page.goto("/transactions");
    await addByHand(page, "Spending");
    const dlg = dialogOf(page, "Add spending");
    await dlg.getByRole("button", { name: "Cancel" }).click();
    await expect(dlg).toHaveCount(0);
    await addByHand(page, "Spending");
    await dlg.getByLabel("Amount", { exact: true }).fill("5");
    await dlg.getByRole("button", { name: "Cancel" }).click();
    const alert = page.getByRole("alertdialog", { name: "Discard changes?" });
    await expect(alert).toContainText("Your changes to this transaction are not saved.");
    await expect(alert.getByRole("button", { name: "Keep editing" })).toBeFocused();
    await alert.getByRole("button", { name: "Keep editing" }).click();
    await expect(dlg.getByLabel("Amount", { exact: true })).toHaveValue("5");
    await page.keyboard.press("Escape");
    await alert.getByRole("button", { name: "Discard changes" }).click();
    await expect(dlg).toHaveCount(0);
  });

  test("the form fits the screen: no horizontal scroll, 44 px controls, centred dialog from md", async ({ page, context }, info) => {
    await setup(context, info, { household: true });
    await page.goto("/transactions");
    await addByHand(page, "Spending");
    const dlg = dialogOf(page, "Add spending");
    await dlg.getByRole("button", { name: "More details" }).click();
    await expectNoHorizontalScroll(page);
    await expectAllTapTargets(dlg);
    const box = (await dlg.boundingBox())!;
    const width = page.viewportSize()!.width;
    if (isPhone(page)) {
      expect(box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeGreaterThan(page.viewportSize()!.height - 2); // a bottom sheet
    } else {
      expect(box.width).toBeLessThanOrEqual(480 + 1);
      expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(2);
    }
    await snap(page, info, "form-spending-household", { view: true });
  });
});

test.describe("add earnings", () => {
  test("add earnings linked to a source: the plus sign and the word Earnings show the direction", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    const { ids } = await seedSources(spaceId, [
      { name: "Northwind Ltd", type: "salary", amount: "2850.00", frequency: "monthly" },
      { name: "Freelance design", type: "business", amount: "600.00", frequency: "irregular", active: false },
    ]);
    await seedExpenses(spaceId, [{ ...GROCERIES, spent_on: isoIn(0) }]);
    await page.goto("/transactions");
    await addTransaction(page, "Earnings");
    const dlg = dialogOf(page, "Add earnings");
    await expect(dlg.getByLabel("Amount", { exact: true })).toBeFocused();
    await expect(dlg.getByLabel("Received on")).toHaveValue(isoIn(0));
    await expect(dlg.getByLabel("From source (optional)").locator("option")).toHaveText(["No source", "Northwind Ltd", "Freelance design (paused)"]);
    await snap(page, info, "form-earnings-empty", { view: true });
    await dlg.getByLabel("Amount", { exact: true }).fill("2850,00");
    await dlg.getByLabel("From source (optional)").selectOption(ids[0]);
    await dlg.getByLabel("Description (optional)").fill("November pay");
    await dlg.getByRole("button", { name: "Save earnings" }).click();
    await expect(dlg).toHaveCount(0);
    await expect(toastText(page)).toContainText("Earnings added.");
    const row = rows(page).filter({ hasText: "November pay" });
    await expect(row).toContainText("+2 850,00 kr");
    await expect(row).toContainText("Earnings");
    expect((await storedFinance(spaceId, "entries"))[0]).toMatchObject({ amount: "2850.00", currency: "SEK", source_id: ids[0], description: "November pay", received_on: isoIn(0) });
  });

  test("an earning without a description is titled by its source", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    const { ids } = await seedSources(spaceId, [{ name: "Northwind Ltd" }]);
    await seedEntries(spaceId, [{ amount: "100.00", source_id: ids[0], received_on: isoIn(0) }, { amount: "5.00", received_on: isoIn(0) }]);
    await page.goto("/transactions");
    await expect(rows(page).filter({ hasText: "Northwind Ltd" })).toContainText("+100,00 kr");
    await expect(rows(page).filter({ hasText: "+5,00 kr" })).toContainText("Earnings"); // no source, no description
  });

  test("validation, a failed save and a household member", async ({ page, context }, info) => {
    const { me, spaceId, jordanId } = await setup(context, info, { household: true });
    await page.goto("/transactions");
    await addByHand(page, "Earnings");
    const dlg = dialogOf(page, "Add earnings");
    await dlg.getByLabel("Received on").fill("");
    await dlg.getByRole("button", { name: "Save earnings" }).click();
    await expect(dlg.getByText("Enter the amount.")).toBeVisible();
    await expect(dlg.getByText("Enter the date you received it.")).toBeVisible();
    await expect(dlg.getByLabel("Amount", { exact: true })).toBeFocused();
    await dlg.getByLabel("Amount", { exact: true }).fill("10");
    await dlg.getByLabel("Received on").fill(isoIn(2));
    await dlg.getByRole("button", { name: "Save earnings" }).click();
    await expect(dlg.getByText("The date cannot be more than a day in the future.")).toBeVisible();
    expect(await storedFinance(spaceId, "entries")).toHaveLength(0);

    await dlg.getByLabel("Received on").fill(isoIn(0));
    await expect(dlg.getByLabel("Applies to (optional)").locator("option")).toHaveText(["Whole household", "Alex Lee", "Jordan Kim"]);
    await dlg.getByLabel("Applies to (optional)").selectOption(jordanId);
    await failFinance(me, { save: true });
    await dlg.getByRole("button", { name: "Save earnings" }).click();
    await expect(dlg.getByTestId("form-message").first()).toContainText("Something went wrong. Try again in a moment.");
    await expect(dlg.getByLabel("Amount", { exact: true })).toHaveValue("10");
    await failFinance(me, { save: false });
    await dlg.getByRole("button", { name: "Save earnings" }).click();
    await expect(dlg).toHaveCount(0);
    expect((await storedFinance<{ member_user_id: string }>(spaceId, "entries"))[0].member_user_id).toBe(jordanId);
    await expect(rows(page)).toContainText("For Jordan Kim");
  });

  test("the form fits the screen: no horizontal scroll and 44 px controls", async ({ page, context }, info) => {
    await setup(context, info, { household: true });
    await page.goto("/transactions");
    await addByHand(page, "Earnings");
    const dlg = dialogOf(page, "Add earnings");
    await expect(dlg.getByLabel("Amount", { exact: true })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectAllTapTargets(dlg);
    await snap(page, info, "form-earnings-household", { view: true });
  });
});

test.describe("edit and delete", () => {
  test("tapping a spending row opens its form; saving updates the row and moves focus to the heading", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [GROCERIES, TRAIN]);
    await page.goto("/transactions");
    await allTime(page);
    await page.getByRole("button", { name: "Groceries, 64,20 kr, 12 nov. 2026" }).click();
    const dlg = dialogOf(page, "Edit spending");
    await expect(dlg).toBeVisible();
    await expect(dlg.getByLabel("Amount", { exact: true })).toHaveValue("64,20");
    await expect(dlg.getByLabel("Date", { exact: true })).toHaveValue("2026-11-12");
    await expect(dlg.getByRole("button", { name: "More details" })).toHaveAttribute("aria-expanded", "true");
    await expect(dlg.getByLabel("Description (optional)")).toHaveValue("Groceries");
    await expect(dlg.getByLabel("Merchant (optional)")).toHaveValue("Corner Market");
    await expect(dlg.getByRole("button", { name: "Save and add another" })).toHaveCount(0);
    await expect(dlg.getByTestId("imported-note")).toHaveCount(0);
    await snap(page, info, "form-spending-edit", { view: true });
    await dlg.getByLabel("Amount", { exact: true }).fill("70.05");
    await dlg.getByLabel("Description (optional)").fill("Weekly groceries");
    await dlg.getByRole("button", { name: "Save changes" }).click();
    await expect(dlg).toHaveCount(0);
    await expect(toastText(page)).toContainText("Spending saved.");
    await expect(rows(page).filter({ hasText: "Weekly groceries" })).toContainText("70,05 kr");
    await expect(rows(page)).toHaveCount(2);
    await expect(page.getByRole("heading", { name: "Your transactions" })).toBeFocused();
    expect((await storedFinance<Record<string, unknown>>(spaceId, "expenses")).find((e) => e.description === "Weekly groceries")).toMatchObject({ amount: "70.05", currency: "SEK", merchant: "Corner Market", spent_on: "2026-11-12" });
  });

  test("editing a spending row keeps its contract and its member", async ({ page, context }, info) => {
    const { spaceId, jordanId } = await setup(context, info, { household: true });
    const { ids } = await seedContracts(spaceId, [{ name: "Electricity", category: "utility.electricity" }]);
    await seedExpenses(spaceId, [{ ...GROCERIES, contract_id: ids[0], member_user_id: jordanId }]);
    await page.goto("/transactions");
    await allTime(page);
    await page.getByRole("button", { name: "Groceries, 64,20 kr, 12 nov. 2026" }).click();
    const dlg = dialogOf(page, "Edit spending");
    await expect(dlg.getByLabel("Linked contract (optional)")).toHaveValue(ids[0]);
    await expect(dlg.getByLabel("Applies to (optional)")).toHaveValue(jordanId);
    const patch = page.waitForRequest((r) => r.method() === "PATCH" && r.url().includes("/expenses/"));
    await dlg.getByLabel("Merchant (optional)").fill("Corner Shop");
    await dlg.getByRole("button", { name: "Save changes" }).click();
    expect((await patch).postDataJSON()).toMatchObject({ contract_id: ids[0], member_user_id: jordanId, merchant: "Corner Shop" });
    await expect(dlg).toHaveCount(0);
    const saved = (await storedFinance<Record<string, unknown>>(spaceId, "expenses"))[0];
    expect(saved).toMatchObject({ contract_id: ids[0], member_user_id: jordanId, merchant: "Corner Shop", description: "Groceries" });
    // The refetched row still says who it is for.
    await expect(rows(page).first()).toContainText("For Jordan Kim");
  });

  test("an earnings row opens the earnings form; a record in another currency keeps its currency", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    const { ids } = await seedSources(spaceId, [{ name: "Northwind Ltd" }]);
    await seedEntries(spaceId, [{ ...PAY, source_id: ids[0] }, INVOICE]);
    await page.goto("/transactions");
    await allTime(page);
    await page.getByRole("button", { name: "November pay, earnings, +2 850,00 kr, 28 nov. 2026" }).click();
    const dlg = dialogOf(page, "Edit earnings");
    await expect(dlg.getByLabel("Amount", { exact: true })).toHaveValue("2850,00");
    await expect(dlg.getByLabel("Received on")).toHaveValue("2026-11-28");
    await expect(dlg.getByLabel("From source (optional)")).toHaveValue(ids[0]);
    await snap(page, info, "form-earnings-edit", { view: true });
    await dlg.getByLabel("Amount", { exact: true }).fill("2900.50");
    await dlg.getByRole("button", { name: "Save earnings" }).click();
    await expect(dlg).toHaveCount(0);
    await expect(toastText(page)).toContainText("Earnings saved.");
    await expect(rows(page).filter({ hasText: "November pay" })).toContainText("+2 900,50 kr");
    await expect(page.getByRole("heading", { name: "Your transactions" })).toBeFocused();

    await page.getByRole("button", { name: "Invoice 14, earnings, +600,00 USD, 16 nov. 2026" }).click();
    const usd = dialogOf(page, "Edit earnings");
    await usd.getByLabel("Description (optional)").fill("Invoice 14 (paid)");
    await usd.getByRole("button", { name: "Save earnings" }).click();
    await expect(usd).toHaveCount(0);
    expect((await storedFinance<Record<string, unknown>>(spaceId, "entries")).find((e) => e.description === "Invoice 14 (paid)")).toMatchObject({ amount: "600.00", currency: "USD" });
  });

  test("an imported row says so in its form", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ ...GROCERIES, source: "import" }]);
    await seedEntries(spaceId, [{ ...PAY, source: "import" }]);
    await page.goto("/transactions");
    await allTime(page);
    await page.getByRole("button", { name: /^Groceries, .*imported$/ }).click();
    const dlg = dialogOf(page, "Edit spending");
    await expect(dlg.getByTestId("imported-note")).toHaveText("Imported from a bank file. You can change or delete it.");
    await snap(page, info, "form-edit-imported", { view: true });
    await dlg.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: /^November pay, .*imported$/ }).click();
    await expect(dialogOf(page, "Edit earnings").getByTestId("imported-note")).toBeVisible();
  });

  test("delete asks first and names the transaction; confirming removes it and focuses the list heading", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [GROCERIES, TRAIN]);
    await seedEntries(spaceId, [PAY]);
    await page.goto("/transactions");
    await allTime(page);
    await page.getByRole("button", { name: "Groceries, 64,20 kr, 12 nov. 2026" }).click();
    const dlg = dialogOf(page, "Edit spending");
    await dlg.getByRole("button", { name: "Delete transaction" }).click();
    const alert = page.getByRole("alertdialog", { name: "Delete this transaction?" });
    await expect(alert).toContainText("It is removed from your totals. You cannot undo this.");
    await expect(alert.getByRole("button", { name: "Keep transaction" })).toBeFocused();
    // A scrim covers the form behind: a point inside the form's sheet lands on the scrim or the alert, never on the form.
    const sheet = (await dlg.boundingBox())!;
    const behind = await page.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return { inForm: el?.closest('[data-testid="expense-form"]') !== null, inEdit: el?.closest('[role="dialog"]') !== null };
    }, [sheet.x + 24, sheet.y + 24]);
    expect(behind.inForm).toBe(false);
    expect(behind.inEdit).toBe(false);
    const scrim = await page.evaluate(() => {
      const backdrops = [...document.querySelectorAll('[class*="bg-foreground/20"]')];
      return backdrops.filter((b) => getComputedStyle(b).display !== "none").length;
    });
    expect(scrim).toBeGreaterThanOrEqual(2); // the form's and the alert's own
    await snap(page, info, "confirm-delete", { view: true });
    await alert.getByRole("button", { name: "Delete transaction" }).click();
    await expect(alert).toHaveCount(0);
    await expect(toastText(page)).toContainText("Transaction deleted.");
    await expect(rows(page)).toHaveCount(2);
    await expect(page.getByRole("heading", { name: "Your transactions" })).toBeFocused();
    expect((await storedFinance<{ description: string }>(spaceId, "expenses")).map((e) => e.description)).toEqual(["Train tickets"]);

    // An earnings row is deleted the same way.
    await page.getByRole("button", { name: "November pay, earnings, +2 850,00 kr, 28 nov. 2026" }).click();
    await dialogOf(page, "Edit earnings").getByRole("button", { name: "Delete transaction" }).click();
    const again = page.getByRole("alertdialog", { name: "Delete this transaction?" });
    await expect(again).toContainText("It is removed from your totals. You cannot undo this.");
    await again.getByRole("button", { name: "Delete transaction" }).click();
    await expect(rows(page)).toHaveCount(1);
    expect(await storedFinance(spaceId, "entries")).toHaveLength(0);
  });

  test("a failed delete keeps the alert open with the error; Keep transaction leaves everything alone", async ({ page, context }, info) => {
    const { me, spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [GROCERIES]);
    await page.goto("/transactions");
    await allTime(page);
    await page.getByRole("button", { name: "Groceries, 64,20 kr, 12 nov. 2026" }).click();
    await dialogOf(page, "Edit spending").getByRole("button", { name: "Delete transaction" }).click();
    const alert = page.getByRole("alertdialog", { name: "Delete this transaction?" });
    await failFinance(me, { save: true });
    await alert.getByRole("button", { name: "Delete transaction" }).click();
    await expect(alert.getByTestId("form-message").first()).toContainText("Something went wrong. Try again in a moment.");
    await expect(alert).toBeVisible();
    await failFinance(me, { save: false });
    await alert.getByRole("button", { name: "Keep transaction" }).click();
    await expect(alert).toHaveCount(0);
    await expect(dialogOf(page, "Edit spending")).toBeVisible();
    expect(await storedFinance(spaceId, "expenses")).toHaveLength(1);
  });

  test("a toast never covers an open confirmation", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [GROCERIES, TRAIN]);
    await page.goto("/transactions");
    await allTime(page);
    await page.getByRole("button", { name: "Groceries, 64,20 kr, 12 nov. 2026" }).click();
    const dlg = dialogOf(page, "Edit spending");
    await dlg.getByLabel("Merchant (optional)").fill("Corner Shop");
    await dlg.getByRole("button", { name: "Save changes" }).click();
    await expect(toastText(page)).toContainText("Spending saved.");
    await page.getByRole("button", { name: "Train tickets, 540,00 kr, 9 nov. 2026" }).click();
    await dialogOf(page, "Edit spending").getByRole("button", { name: "Delete transaction" }).click();
    const alert = page.getByRole("alertdialog", { name: "Delete this transaction?" });
    await expect(toastText(page)).toBeVisible(); // still on screen, behind the dialog
    const box = (await alert.getByRole("button", { name: "Delete transaction" }).boundingBox())!;
    const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role="alertdialog"]') !== null, [box.x + box.width / 2, box.y + box.height / 2]);
    expect(top).toBe(true);
  });
});

// HEM-037: the HEM-036 designer follow-ups.
test.describe("HEM-036 follow-ups", () => {
  test("the empty state is centred on a phone and left-aligned with the title from md", async ({ page, context }, info) => {
    await setup(context, info);
    await page.goto("/transactions");
    const panel = page.getByTestId("transactions-empty");
    const title = panel.getByRole("heading", { name: "No transactions yet" });
    await expect(title).toBeVisible();
    const align = await title.evaluate((el) => getComputedStyle(el).textAlign);
    if (isPhone(page)) {
      expect(align).toBe("center");
    } else {
      expect(align === "left" || align === "start").toBe(true);
      const h1 = (await heading1(page, "Transactions").boundingBox())!;
      const t = (await title.boundingBox())!;
      expect(Math.abs(t.x - h1.x)).toBeLessThanOrEqual(2); // one left edge with the page title
    }
    await snap(page, info, "empty-aligned");
  });

  test("the phone Add sheet has a decorative drag handle", async ({ page, context }, info) => {
    test.skip(!isPhone(page), "The sheet is the phone layout");
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ ...GROCERIES, spent_on: isoIn(0) }]);
    await page.goto("/transactions");
    await page.getByRole("button", { name: "Add by hand", exact: true }).click();
    const handle = page.locator("[data-slot=sheet-handle]");
    await expect(handle).toBeVisible();
    await expect(handle).toHaveAttribute("aria-hidden", "true");
    expect((await handle.boundingBox())!.width).toBeGreaterThanOrEqual(40);
    await snap(page, info, "add-sheet-handle", { view: true });
  });

  test("the Imported tag is on its own line under the meta on a phone, beside it from md", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ ...GROCERIES, source: "import", spent_on: isoIn(0) }]);
    await page.goto("/transactions");
    const row = rows(page).first();
    const meta = (await row.getByTestId("transaction-meta").boundingBox())!;
    const tag = (await row.getByText("Imported", { exact: true }).boundingBox())!;
    if (isPhone(page)) expect(tag.y).toBeGreaterThanOrEqual(meta.y + meta.height - 1);
    else expect(Math.abs(tag.y + tag.height / 2 - (meta.y + meta.height / 2))).toBeLessThanOrEqual(8);
    await expectNoHorizontalScroll(page);
    await snap(page, info, "imported-tag");
  });

  test("every filter chip and its remove button is at least 44 px", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [GROCERIES, { ...GROCERIES, description: "Imported lunch", spent_on: "2026-11-20", source: "import" }]);
    await page.goto("/transactions");
    await allTime(page);
    await filtersToggle(page).click();
    await page.getByLabel("Imported only").check();
    await page.getByLabel("Category", { exact: true }).selectOption({ label: "Food" });
    const chips = page.getByTestId("chips").getByRole("listitem");
    await expect(chips).toHaveCount(2);
    for (const chip of await chips.all()) {
      expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const x = (await chip.getByRole("button").boundingBox())!;
      expect(x.width).toBeGreaterThanOrEqual(44);
      expect(x.height).toBeGreaterThanOrEqual(44);
    }
  });

  test("loading is announced by a live region that is in the page before the list reads", async ({ page, context }, info) => {
    const { me, spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ ...GROCERIES, spent_on: isoIn(0) }]);
    await failLists(me, { delay_ms: 3000 });
    await page.goto("/transactions");
    const live = page.getByTestId("result-count");
    await expect(live).toHaveAttribute("role", "status");
    await expect(live).toHaveAttribute("aria-live", "polite");
    await expect(live).toHaveText("Loading transactions");
    await failLists(me, { delay_ms: 0 });
    await expect(live).toHaveText("1 transaction shown", { timeout: 15_000 });
  });

  test("editing a spending row linked to a cancelled contract keeps the link", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    const { ids } = await seedContracts(spaceId, [{ name: "Old gym", category: "membership.gym", status: "cancelled" }]);
    await seedExpenses(spaceId, [{ ...GROCERIES, description: "Gym fee", contract_id: ids[0] }]);
    await page.goto("/transactions");
    await allTime(page);
    await rows(page).first().click();
    const dlg = dialogOf(page, "Edit spending");
    // A record with a contract opens with More details already open.
    const more = dlg.getByTestId("more-details");
    if ((await more.getAttribute("aria-expanded")) === "false") await more.click();
    await expect(dlg.getByLabel("Linked contract (optional)")).toHaveValue(ids[0]);
    await expect(dlg.getByLabel("Linked contract (optional)").locator("option:checked")).toHaveText("Old gym (cancelled)");
    const patch = page.waitForRequest((r) => r.method() === "PATCH" && r.url().includes("/expenses/"));
    await dlg.getByLabel("Merchant (optional)").fill("Gym desk");
    await dlg.getByRole("button", { name: "Save changes" }).click();
    expect((await patch).postDataJSON()).toMatchObject({ contract_id: ids[0] });
    expect((await storedFinance<Record<string, unknown>>(spaceId, "expenses"))[0]).toMatchObject({ contract_id: ids[0] });
  });

  test("the More details row is 44 px and sits at most 8 px outside the fields", async ({ page, context }, info) => {
    await setup(context, info);
    await page.goto("/transactions?type=spending&new=1");
    const dlg = dialogOf(page, "Add spending");
    const trigger = dlg.getByTestId("more-details");
    await expect(trigger).toBeVisible();
    const field = (await dlg.getByLabel("Date").first().boundingBox())!;
    const t = (await trigger.boundingBox())!;
    expect(field.x - t.x).toBeLessThanOrEqual(8);
    expect(t.height).toBeGreaterThanOrEqual(44);
  });
});
