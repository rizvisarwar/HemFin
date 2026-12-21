import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { seed, seedDashboard, seedExpenses, seedHouseholds, signInAs, uniqueUser, type SeedDashboard } from "./support/auth";

// HEM-023, then HEM-037 (docs/design/minimal-ui.md 10.1): the Overview at 375, 768 and 1280 px (the three projects).
// Screenshots land in test-results/screenshots/hem024/<project>/<state>-<light|dark>.png.

test.describe.configure({ timeout: 120_000 });

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function iso(daysFromToday: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

function thisMonth() {
  const now = new Date();
  return { key: now.toISOString().slice(0, 7), label: `${MONTHS[now.getUTCMonth()]} ${now.getUTCFullYear()}` };
}

const sek = (amount: string) => ({ amount, currency: "SEK" });

function populated(overrides: Partial<SeedDashboard> = {}): SeedDashboard {
  return {
    month: thisMonth().key,
    spent_this_month: sek("812.40"),
    recurring_monthly: sek("1043.00"),
    income_this_month: sek("2850.00"),
    upcoming: [
      { type: "notice_deadline", date: iso(5), contract_id: "11111111-1111-4111-8111-111111111111", contract_name: "Car insurance", amount: null },
      { type: "payment", date: iso(6), contract_id: "11111111-1111-4111-8111-111111111111", contract_name: "Car insurance", amount: sek("362.50") },
      { type: "renewal", date: iso(6), contract_id: "22222222-2222-4222-8222-222222222222", contract_name: "Music streaming with a rather long contract name that must be cut to one line", amount: { amount: "11.99", currency: "USD" } },
      { type: "payment", date: iso(20), contract_id: "33333333-3333-4333-8333-333333333333", contract_name: "Gym", amount: sek("29.00") },
    ],
    has_records: true,
    ...overrides,
  };
}

async function snap(page: Page, info: TestInfo, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.mouse.move(0, 0);
    await page.screenshot({
      path: `test-results/screenshots/hem024/${info.project.name}/${name}-${scheme}.png`,
      fullPage: true,
      animations: "disabled",
    });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/** No horizontal scroll, and every link and button in the page content is at least 44 px tall. */
async function checkLayout(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const small = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll("main a, main button")) {
      const r = (el as HTMLElement).getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.height < 43.5) out.push(`${el.textContent?.trim()} ${Math.round(r.height)}`);
    }
    return out;
  });
  expect(small).toEqual([]);
}

async function open(page: Page, context: Parameters<typeof signInAs>[0], info: TestInfo) {
  const me = uniqueUser(info);
  await seed(me, { display_name: "Alex Lee" });
  await signInAs(context, me);
  return me;
}

test.describe("overview", () => {
  test("populated: this month, three rows of Coming up, See all, Upload a file and Add by hand, no Recurring cost", async ({ page, context }, info) => {
    const me = await open(page, context, info);
    await seedDashboard(me, { dashboard: populated() });
    // A space with a transaction: the compact line, not the full welcome.
    const personal = await seedHouseholds(me, []);
    await seedExpenses(personal.personal_id, [{ category: "food", description: "Lunch", amount: "10.00", spent_on: iso(0) }]);
    await page.goto("/dashboard");
    await expect(page.getByTestId("dashboard")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
    // With records: a compact "Add more transactions" line above the figures. "Upload a file" is its one filled
    // control and comes first in focus order; "Add by hand" is secondary. No unlabelled "Add".
    const more = page.getByTestId("more-transactions");
    await expect(more).toContainText("Add more transactions");
    const upload = more.getByRole("link", { name: "Upload a file" });
    await expect(upload).toHaveAttribute("href", "/transactions/import");
    const manual = page.getByRole("button", { name: "Add by hand", exact: true });
    await expect(manual).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Add", exact: true })).toHaveCount(0);
    const fill = (el: import("@playwright/test").Locator) => el.evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(await fill(upload)).not.toBe(await fill(manual));
    await upload.focus();
    await page.keyboard.press("Tab");
    await expect(manual).toBeFocused();
    const uploadBox = (await upload.boundingBox())!;
    expect(uploadBox.y).toBeLessThan((await page.getByTestId("dashboard").boundingBox())!.y); // above the figures
    // This month: spent and earnings side by side. The recurring cost moved to Contracts.
    await expect(page.getByRole("heading", { level: 2, name: "This month" })).toBeVisible();
    await expect(page.getByText(thisMonth().label, { exact: true })).toBeVisible();
    await expect(page.getByTestId("figure-spent")).toContainText("812,40 kr");
    await expect(page.getByTestId("figure-earnings")).toContainText("+2 850,00 kr");
    await expect(page.getByText("Recurring cost")).toHaveCount(0);
    await expect(page.getByText("1 043,00 kr")).toHaveCount(0);
    const spent = (await page.getByTestId("figure-spent").boundingBox())!;
    const earned = (await page.getByTestId("figure-earnings").boundingBox())!;
    expect(Math.abs(spent.y - earned.y)).toBeLessThanOrEqual(2); // side by side at every width
    // Coming up: at most three rows, each one link to its contract.
    const events = page.getByTestId("upcoming-event");
    await expect(events).toHaveCount(3);
    await expect(events.nth(0)).toContainText("Car insurance");
    await expect(events.nth(0)).toContainText("Notice deadline");
    await expect(events.nth(0)).toContainText("Notice deadline soon, in 5 days");
    await expect(events.nth(0)).not.toContainText("kr");
    await expect(events.nth(1)).toContainText("Due in 6 days");
    await expect(events.nth(1)).toContainText("362,50 kr");
    await expect(events.nth(2)).toContainText("Renews in 6 days");
    await expect(events.nth(2)).toContainText("11,99 USD"); // a row stored in another currency shows its own code
    await expect(page.getByText("Gym")).toHaveCount(0); // the fourth row is on Contracts
    await expect(events.nth(1).getByRole("link")).toHaveAttribute("href", "/contracts/11111111-1111-4111-8111-111111111111");
    for (const row of await events.all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    await expect(page.locator("main table")).toHaveCount(0);
    expect((await page.getByTestId("dashboard").boundingBox())!.width).toBeLessThanOrEqual(672);
    // See all: a link to Contracts that is underlined and has an icon (not only a colour), 44 px tall.
    const seeAll = page.getByTestId("see-all");
    await expect(seeAll).toHaveAttribute("href", "/contracts");
    await expect(seeAll).toHaveAccessibleName("See all contracts");
    expect(await seeAll.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain("underline");
    await expect(seeAll.locator("svg")).toBeVisible();
    await checkLayout(page);
    await snap(page, info, "populated");
  });

  test("the Add button opens Spending, Earnings and Contract", async ({ page, context }, info) => {
    const me = await open(page, context, info);
    await seedDashboard(me, { dashboard: populated() });
    await page.goto("/dashboard");
    const add = page.getByRole("button", { name: "Add by hand", exact: true });
    await expect(add).toBeEnabled();
    const pick = async (choice: string) => {
      await add.click();
      if (info.project.name === "phone") await page.getByRole("dialog", { name: "Add by hand", exact: true }).getByRole("button", { name: choice }).click();
      else await page.getByRole("menuitem", { name: choice }).click();
    };
    await pick("Spending");
    await expect(page).toHaveURL(/\/transactions\?type=spending&new=1/);
    await expect(page.getByRole("dialog", { name: "Add spending" })).toBeVisible();
    await page.goto("/dashboard");
    await expect(add).toBeEnabled();
    await pick("Earnings");
    await expect(page.getByRole("dialog", { name: "Add earnings" })).toBeVisible();
    await page.goto("/dashboard");
    await expect(add).toBeEnabled();
    await pick("Contract");
    await expect(page).toHaveURL(/\/contracts\?new=1$/);
    await expect(page.getByRole("dialog", { name: "Add a contract" })).toBeVisible();
  });

  test("first run in the Personal space shows the upload prompt, not the empty panel", async ({ page, context }, info) => {
    await open(page, context, info);
    await page.goto("/dashboard");
    await expect(page.getByTestId("dashboard-import")).toBeVisible();
    await expect(page.getByTestId("dashboard-first-run")).toHaveCount(0);
    await expect(page.getByTestId("first-run-privacy")).toHaveCount(0); // personal space
    await expect(page.getByRole("heading", { name: "Welcome to HemFin" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Welcome to HemFin" })).toBeVisible();
    await expect(page.getByText("Upload a file with your bank transactions and we will sort them into earnings and spending.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add", exact: true })).toHaveCount(0); // no unlabelled Add
    await expect(page.getByRole("button", { name: "Upload a file" })).toBeVisible(); // the one filled button
    await expect(page.locator("[data-slot=page-header]").getByRole("button")).toHaveCount(0); // no header action: the prompt is the one primary
    await expect(page.getByRole("button", { name: "Add by hand", exact: true })).toHaveCount(1); // a quiet text link under the prompt
    await expect(page.locator("main").getByText(/one or more|files\b/i)).toHaveCount(0); // one file for now (HEM-040)
    await expect(page.locator("#choose-file")).toBeEnabled(); // hydrated
    // Upload comes first in focus order: it precedes "Add by hand" in the DOM and nothing focusable sits before it in main.
    const firstInMain = await page.evaluate(() => document.querySelector("main button:not([disabled]):not([tabindex='-1']), main a[href]")?.id);
    expect(firstInMain).toBe("choose-file");
    await expect(page.getByText("0,00 kr")).toHaveCount(0); // no zero totals
    await checkLayout(page);
    await snap(page, info, "first-run");
  });

  test("the empty panel for a space with transactions but no summary: Upload a file primary, Add by hand", async ({ page, context }, info) => {
    const me = await open(page, context, info);
    await seedDashboard(me, { dashboard: populated({ has_records: false, upcoming: [] }) });
    // One expense exists, so the prompt is not shown (it is for a space with no transactions), and the summary says "no records".
    const personal = await seedHouseholds(me, []);
    await seedExpenses(personal.personal_id, [{ category: "food", description: "Lunch", amount: "10.00", spent_on: iso(0) }]);
    await page.goto("/dashboard");
    const panel = page.getByTestId("dashboard-first-run");
    await expect(panel.getByRole("heading", { name: "Welcome to HemFin" })).toBeVisible();
    await expect(panel).toContainText("Upload a file with your bank transactions and we will sort them into earnings and spending.");
    await expect(panel.getByRole("link", { name: "Upload a file" })).toHaveAttribute("href", "/transactions/import");
    await expect(panel.getByRole("button", { name: "Add by hand" })).toBeVisible(); // the same menu as everywhere
    const title = panel.getByRole("heading", { name: "Welcome to HemFin" });
    const align = await title.evaluate((el) => getComputedStyle(el).textAlign);
    if (info.project.name === "phone") expect(align).toBe("center");
    else {
      expect(align === "left" || align === "start").toBe(true);
      const h1 = (await page.getByRole("heading", { level: 1, name: "Overview" }).boundingBox())!;
      expect(Math.abs((await title.boundingBox())!.x - h1.x)).toBeLessThanOrEqual(2);
    }
    await checkLayout(page);
    await snap(page, info, "first-run-panel");
  });

  test("records only in another month is not a first run", async ({ page, context }, info) => {
    const me = await open(page, context, info);
    await seedDashboard(me, {
      dashboard: populated({ spent_this_month: sek("0.00"), recurring_monthly: sek("0.00"), income_this_month: sek("0.00"), upcoming: [], has_records: true }),
    });
    await page.goto("/dashboard");
    await expect(page.getByTestId("dashboard")).toBeVisible();
    await expect(page.getByTestId("dashboard-first-run")).toHaveCount(0);
    await expect(page.getByTestId("figure-spent")).toContainText("0,00 kr");
    await expect(page.getByText("Nothing due in the next 30 days.")).toBeVisible();
    // No "Contracts" shortcut cards, no hint paragraphs: the empty list is one quiet line, and See all is still there.
    await expect(page.getByTestId("see-all")).toBeVisible();
    await checkLayout(page);
    await snap(page, info, "partial");
  });

  test("first run in a household: its own empty panel, the privacy line and the Add button, no upload", async ({ page, context }, info) => {
    const me = await open(page, context, info);
    const { ids } = await seedHouseholds(me, [{ name: "The Lee family", role: "owner" }]);
    await context.addCookies([{ name: "hemfin-space", value: ids[0], url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
    await page.goto("/dashboard");
    await expect(page.getByTestId("dashboard-first-run")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Nothing here yet" })).toBeVisible();
    await expect(page.getByText("Household members see only what the household shares.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add by hand", exact: true })).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Upload a file" })).toHaveCount(0);
    await expect(page.getByTestId("dashboard-import")).toHaveCount(0);
    await checkLayout(page);
    await snap(page, info, "first-run-household");
  });

  test("a long contract name stays on one line; the empty Coming up is one quiet line", async ({ page, context }, info) => {
    const me = await open(page, context, info);
    const long = "Comprehensive household contents and liability insurance with a very long contract name that goes on and on and on and on and on and on and on";
    await seedDashboard(me, {
      dashboard: populated({
        upcoming: [{ type: "payment", date: iso(3), contract_id: "44444444-4444-4444-8444-444444444444", contract_name: long, amount: sek("9.00") }],
      }),
    });
    await page.goto("/dashboard");
    const title = page.getByTestId("upcoming-event").locator("span.truncate").first();
    await expect(title).toBeVisible();
    const { h, lh } = await title.evaluate((el) => ({ h: el.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(el).lineHeight) }));
    expect(h).toBeLessThanOrEqual(lh + 1);
    await checkLayout(page);
    await snap(page, info, "long-name");
  });

  test("error with retry", async ({ page, context }, info) => {
    const me = await open(page, context, info);
    await seedDashboard(me, { dashboard: populated(), fail: true });
    await page.goto("/dashboard");
    await expect(page.getByTestId("dashboard-error")).toContainText("We could not load your summary just now.");
    await expect(page.getByText("812,40 kr")).toHaveCount(0); // the totals are replaced by the error
    await checkLayout(page);
    await snap(page, info, "error");

    await seedDashboard(me, { fail: false });
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByTestId("dashboard")).toBeVisible();
    await expect(page.getByText("812,40 kr")).toBeVisible();
  });
});
