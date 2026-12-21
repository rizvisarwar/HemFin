import { expect, test } from "@playwright/test";
import { seedDashboard, seedExpenses } from "./support/auth";
import { expectAllTapTargets, expectNoHorizontalScroll, setup, snap } from "./support/ui";

// HEM-039 (docs/design/minimal-ui.md 10.1, 11.3): the welcome on the Overview says where to start.
// Screenshots: test-results/screenshots/hem039/<phone|tablet|desktop>/<state>-<light|dark>.png.

test.describe.configure({ timeout: 120_000 });

const sek = (amount: string) => ({ amount, currency: "SEK" });
const month = new Date().toISOString().slice(0, 7);
const today = () => new Date().toISOString().slice(0, 10);

test.describe("welcome landing", () => {
  test("a new user sees the welcome and Upload a file, with Add by hand as a quiet second option", async ({ page, context }, info) => {
    await setup(context, info);
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 2, name: "Welcome to HemFin" })).toBeVisible();
    await expect(page.getByText("Upload a file with your bank transactions and we will sort them into earnings and spending.")).toBeVisible();
    const upload = page.getByRole("button", { name: "Upload a file" });
    await expect(upload).toBeEnabled();
    // Accepted files, AI reading and "nothing saved until you approve" are all on the first screen.
    await expect(page.getByText("CSV or Excel (.xlsx), up to 900 KB")).toBeVisible();
    await expect(page.getByText(/sent to an AI service/)).toBeVisible();
    await expect(page.getByText("Nothing is saved until you approve it. You can edit any record later.")).toBeVisible();
    // One file for now: no promise of several (HEM-040).
    await expect(page.locator("main").getByText(/one or more|several|multiple|files\b/i)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add", exact: true })).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    // Visible buttons and links are 44 px (the file input is visually hidden, behind "Upload a file").
    const small = await page.evaluate(() =>
      [...document.querySelectorAll("main a, main button")].filter((el) => el.getBoundingClientRect().height > 0 && el.getBoundingClientRect().height < 43.5).map((el) => el.textContent?.trim()),
    );
    expect(small).toEqual([]);
    await snap(page, info, "hem039", "new-user");
  });

  test("a user with data keeps a compact Add more transactions line above the figures", async ({ page, context }, info) => {
    const { me, spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ spent_on: today() }]);
    await seedDashboard(me, {
      dashboard: { month, spent_this_month: sek("812.40"), recurring_monthly: sek("0.00"), income_this_month: sek("2850.00"), upcoming: [], has_records: true },
    });
    await page.goto("/dashboard");
    const more = page.getByTestId("more-transactions");
    await expect(more).toContainText("Add more transactions");
    await expect(more.getByRole("link", { name: "Upload a file" })).toHaveAttribute("href", "/transactions/import");
    await expect(more.getByRole("button", { name: "Add by hand" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Welcome to HemFin" })).toHaveCount(0);
    await expect(page.getByTestId("dashboard")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectAllTapTargets(page.locator("main"));
    await snap(page, info, "hem039", "with-data");
  });

  test("a household space has no upload: its empty state names Add by hand", async ({ page, context }, info) => {
    await setup(context, info, { household: true });
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Nothing here yet" })).toBeVisible();
    await expect(page.getByText("Add spending, earnings or a contract with Add by hand.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add by hand", exact: true })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Add", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Upload a file" })).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await expectAllTapTargets(page.locator("main"));
    await snap(page, info, "hem039", "household");
  });

  test("Transactions: Upload a file is the primary and comes before Add by hand", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ spent_on: today() }]);
    await page.goto("/transactions");
    const upload = page.getByRole("link", { name: "Upload a file" });
    const manual = page.getByRole("button", { name: "Add by hand", exact: true });
    await expect(manual).toBeEnabled();
    const fill = (el: typeof upload) => el.evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(await fill(upload)).not.toBe(await fill(manual));
    expect(await upload.evaluate((a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING), await manual.elementHandle())).toBe(true);
    await expectNoHorizontalScroll(page);
    await snap(page, info, "hem039", "transactions-header", { view: true });
  });
});
