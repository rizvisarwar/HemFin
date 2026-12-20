import { expect, test, type Page } from "@playwright/test";
import {
  failFinance,
  failLists,
  seedEntries,
  seedSources,
  storedFinance,
  type SeedEntry,
  type SeedSource,
} from "./support/auth";
import {
  dialogOf,
  expectAllTapTargets,
  expectNoHorizontalScroll,
  heading1,
  isPhone,
  setup,
  snap as snapTo,
  toastText,
} from "./support/ui";

// HEM-022: earnings sources (docs/design/finance.md section 6), against the mock backend. The entries moved to the merged Transactions list (HEM-036, transactions.spec.ts).
// Screenshots land in test-results/screenshots/hem024/<phone|tablet|desktop>/<state>-<light|dark>.png.

const snap = (page: Page, info: Parameters<typeof snapTo>[1], name: string, opts: { view?: boolean } = {}) => snapTo(page, info, "hem024", name, opts);
const sourcesOf = (page: Page) => page.getByTestId(isPhone(page) ? "source-card" : "source-row");

const SALARY: SeedSource = { name: "Northwind Ltd", type: "salary", amount: "2850.00", frequency: "monthly" };
const DESIGN: SeedSource = { name: "Freelance design", type: "business", amount: "600.00", frequency: "irregular", active: false };
const PAY: SeedEntry = { description: "November pay", amount: "2850.00", received_on: "2026-11-28" };

test.describe.configure({ timeout: 120_000 });

test.describe("income sources", () => {
  test("empty: one add button; add a source, with Active checked, and see it listed", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await page.goto("/settings/earnings-sources");
    await expect(heading1(page, "Earnings sources")).toBeVisible();
    await expect(page.getByRole("heading", { name: "No earnings sources yet" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add an earnings source" })).toHaveCount(1);
    await expect(page.getByTestId("add-source")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Record a one-off earning instead" })).toHaveAttribute("href", "/transactions?type=earnings&new=1");
    await expectNoHorizontalScroll(page);
    await snap(page, info, "sources-empty");

    await page.getByRole("button", { name: "Add an earnings source" }).click();
    const dlg = dialogOf(page, "Add an earnings source");
    await expect(dlg.getByLabel("Name", { exact: true })).toBeFocused();
    await expect(dlg.getByLabel("Type")).toHaveValue("salary");
    await expect(dlg.getByLabel("How often")).toHaveValue("monthly");
    await expect(dlg.getByLabel("Active")).toBeChecked();
    await expect(dlg.getByText("Turn off to pause this source. Its payments stay in your list.")).toBeVisible();
    await expect(dlg.getByLabel("Amount", { exact: true })).toBeVisible();
    await snap(page, info, "source-form-empty", { view: true });

    await dlg.getByLabel("Name", { exact: true }).fill("Northwind Ltd");
    await dlg.getByLabel("Amount", { exact: true }).fill("2850,00");
    await snap(page, info, "source-form-filled", { view: true });
    await dlg.getByRole("button", { name: "Save source" }).click();
    await expect(dlg).toHaveCount(0);
    await expect(toastText(page)).toContainText("Source saved.");
    await expect(sourcesOf(page)).toHaveCount(1);
    await expect(sourcesOf(page)).toContainText("Northwind Ltd");
    await expect(sourcesOf(page)).toContainText("2 850,00 kr");
    await expect(sourcesOf(page)).toContainText("a month");
    await expect(sourcesOf(page)).toContainText("Active");
    expect((await storedFinance(spaceId, "sources"))[0]).toMatchObject({ name: "Northwind Ltd", type: "salary", amount: "2850.00", currency: "SEK", frequency: "monthly", active: true, member_user_id: null });
    await expectNoHorizontalScroll(page);
  });

  test("focus goes to the list heading after the first add from an empty list", async ({ page, context }, info) => {
    await setup(context, info);
    await page.goto("/settings/earnings-sources");
    await page.getByRole("button", { name: "Add an earnings source" }).click();
    const dlg = dialogOf(page, "Add an earnings source");
    await dlg.getByLabel("Name", { exact: true }).fill("Side job");
    await dlg.getByLabel("Amount", { exact: true }).fill("300");
    await dlg.getByRole("button", { name: "Save source" }).click();
    await expect(dlg).toHaveCount(0);
    await expect(sourcesOf(page)).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "Your earnings sources" })).toBeFocused();
  });

  test("switching space shows the skeleton, then only the new space's sources", async ({ page, context }, info) => {
    const { me, spaceId, personalId } = await setup(context, info, { household: true });
    await seedSources(personalId, [{ ...SALARY, name: "Personal job" }]);
    await seedSources(spaceId, [{ ...SALARY, name: "Household job" }]);
    await page.goto("/settings/earnings-sources");
    await expect(sourcesOf(page)).toContainText("Household job");
    await failLists(me, { delay_ms: 2500 });
    await page.getByRole("button", { name: /^Active space/ }).click();
    await page.getByRole("menuitemradio", { name: /Personal/ }).click();
    await expect(page.getByTestId("sources-loading")).toBeVisible();
    await expect(page.getByText("Household job")).toHaveCount(0);
    await expect(sourcesOf(page)).toContainText("Personal job", { timeout: 15_000 });
    await expect(sourcesOf(page)).toHaveCount(1);
  });

  test("the list: type and frequency, an irregular source says 'typical amount', a paused one says Paused", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedSources(spaceId, [SALARY, DESIGN]);
    await page.goto("/settings/earnings-sources");
    await expect(sourcesOf(page)).toHaveCount(2);
    const salary = sourcesOf(page).filter({ hasText: "Northwind Ltd" });
    const design = sourcesOf(page).filter({ hasText: "Freelance design" });
    await expect(salary).toContainText("Salary");
    await expect(salary).toContainText("Active");
    await expect(design).toContainText("Business");
    await expect(design).toContainText("typical amount");
    await expect(design).toContainText("600,00 kr");
    await expect(design).toContainText("Paused");
    await expectNoHorizontalScroll(page);
    await expectAllTapTargets(page.locator("main"));

    const width = page.viewportSize()!.width;
    if (width === 768) {
      // Five columns do not fit 648 px: Type and How often move into the Name cell (nothing is lost).
      await expect(page.getByRole("columnheader")).toHaveText(["Name", "Amount", "Status"]);
      await expect(salary).toContainText("Salary · Monthly");
    } else if (width >= 1280) {
      await expect(page.getByRole("columnheader")).toHaveText(["Name", "Type", "How often", "Amount", "Status"]);
      await expect(salary.getByText("Salary · Monthly")).toBeHidden();
    }
    await snap(page, info, "sources-list");
  });

  test("edit: Active off pauses the source; the typical amount label follows 'Irregular'; amounts keep their digits", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedSources(spaceId, [SALARY]);
    await page.goto("/settings/earnings-sources");
    await page.getByRole("button", { name: "Northwind Ltd, 2 850,00 kr, active" }).click();
    const dlg = dialogOf(page, "Edit earnings source");
    await expect(dlg.getByLabel("Name", { exact: true })).toHaveValue("Northwind Ltd");
    await expect(dlg.getByLabel("Amount", { exact: true })).toHaveValue("2850,00");
    await expect(dlg.getByLabel("Active")).toBeChecked();
    await dlg.getByLabel("How often").selectOption("irregular");
    await expect(dlg.getByLabel("Typical amount")).toBeVisible();
    await dlg.getByLabel("Active").uncheck();
    await snap(page, info, "source-form-edit", { view: true });
    await dlg.getByRole("button", { name: "Save source" }).click();
    await expect(dlg).toHaveCount(0);
    await expect(toastText(page)).toContainText("Source saved.");
    await expect(sourcesOf(page)).toContainText("Paused");
    await expect(sourcesOf(page)).toContainText("typical amount");
    expect((await storedFinance(spaceId, "sources"))[0]).toMatchObject({ amount: "2850.00", frequency: "irregular", active: false });
    await expect(page.getByRole("heading", { name: "Your earnings sources" })).toBeFocused();
  });

  test("validation: a name and an amount are required, with the spec's messages", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await seedSources(spaceId, [SALARY]);
    await page.goto("/settings/earnings-sources");
    await page.getByTestId("add-source").click();
    const dlg = dialogOf(page, "Add an earnings source");
    await dlg.getByRole("button", { name: "Save source" }).click();
    await expect(dlg.getByText("Enter a name for the source.")).toBeVisible();
    await expect(dlg.getByText("Enter the amount.")).toBeVisible();
    await expect(dlg.getByLabel("Name", { exact: true })).toBeFocused();
    await snap(page, info, "source-form-errors", { view: true });
    expect(await storedFinance(spaceId, "sources")).toHaveLength(1);
  });

  test("delete asks first; the received payments stay, without the link", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    const { ids } = await seedSources(spaceId, [SALARY, DESIGN]);
    await seedEntries(spaceId, [{ ...PAY, source_id: ids[0] }]);
    await page.goto("/settings/earnings-sources");
    await page.getByRole("button", { name: "Northwind Ltd, 2 850,00 kr, active" }).click();
    await dialogOf(page, "Edit earnings source").getByRole("button", { name: "Delete source" }).click();
    const alert = page.getByRole("alertdialog", { name: "Delete Northwind Ltd?" });
    await expect(alert).toContainText("Its received payments stay in your list, but they are no longer linked to this source.");
    await expect(alert.getByRole("button", { name: "Keep source" })).toBeFocused();
    await snap(page, info, "source-confirm-delete", { view: true });
    await alert.getByRole("button", { name: "Delete source" }).click();
    await expect(toastText(page)).toContainText("Source deleted.");
    await expect(sourcesOf(page)).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "Your earnings sources" })).toBeFocused();
    expect((await storedFinance<{ source_id: string | null }>(spaceId, "entries"))[0].source_id).toBeNull();
  });

  test("loading, error with Retry, and a household source says who it is for", async ({ page, context }, info) => {
    const { me, spaceId, jordanId } = await setup(context, info, { household: true });
    await seedSources(spaceId, [{ ...SALARY, member_user_id: jordanId }]);
    await failLists(me, { delay_ms: 4000 });
    await page.goto("/settings/earnings-sources");
    await expect(page.getByTestId("sources-loading")).toBeVisible();
    await snap(page, info, "sources-loading", { view: true });
    await failLists(me, { delay_ms: 0 });
    await expect(page.getByTestId("sources-list")).toBeVisible({ timeout: 15_000 });
    await expect(sourcesOf(page)).toContainText("For Jordan Kim");

    await failFinance(me, { list: true });
    await page.reload();
    await expect(page.getByTestId("sources-error")).toContainText("We could not load your earnings sources just now.");
    await snap(page, info, "sources-error");
    await failFinance(me, { list: false });
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByTestId("sources-list")).toBeVisible();
  });
});
