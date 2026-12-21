import { expect, test } from "@playwright/test";
import { isoIn, seedContracts, seedDashboard, seedEntries, seedExpenses, seedInvitation, seedSources, seedHouseholds, selectSpace, signInAs, seed, uniqueUser } from "./support/auth";
import { expectNoHorizontalScroll, setup, snap, LEE } from "./support/ui";

// HEM-037 screenshots for the designer: the simplified screens in light and dark at 375, 768 and 1280 px, under
// test-results/screenshots/hem037/<phone|tablet|desktop>/<state>-<light|dark>.png. Each one also checks that the page
// fits (no horizontal scroll) and has no table.

test.describe.configure({ timeout: 120_000 });

const sek = (amount: string) => ({ amount, currency: "SEK" });
const shot = (page: Parameters<typeof snap>[0], info: Parameters<typeof snap>[1], name: string, opts: { view?: boolean } = {}) => snap(page, info, "hem037", name, opts);

async function fits(page: Parameters<typeof snap>[0]) {
  await expectNoHorizontalScroll(page);
  await expect(page.locator("main table")).toHaveCount(0);
}

test.describe("hem037 screens", () => {
  test("overview: empty (the upload prompt) and populated", async ({ page, context }, info) => {
    const { me, spaceId } = await setup(context, info);
    await page.goto("/dashboard");
    await expect(page.getByTestId("dashboard-import")).toBeVisible();
    await fits(page);
    await shot(page, info, "overview-empty");

    await seedExpenses(spaceId, [{ category: "food", description: "Lunch", amount: "64.20", spent_on: isoIn(0) }]);
    await seedDashboard(me, {
      dashboard: {
        month: new Date().toISOString().slice(0, 7),
        spent_this_month: sek("812.40"),
        recurring_monthly: sek("1043.00"),
        income_this_month: sek("28500.00"),
        upcoming: [
          { type: "payment", date: isoIn(6), contract_id: "11111111-1111-4111-8111-111111111111", contract_name: "Car insurance", amount: sek("362.50") },
          { type: "renewal", date: isoIn(12), contract_id: "22222222-2222-4222-8222-222222222222", contract_name: "Music streaming", amount: sek("119.00") },
          { type: "notice_deadline", date: isoIn(20), contract_id: "33333333-3333-4333-8333-333333333333", contract_name: "Gym", amount: null },
          { type: "payment", date: isoIn(25), contract_id: "44444444-4444-4444-8444-444444444444", contract_name: "Broadband", amount: sek("299.00") },
        ],
        has_records: true,
      },
    });
    await page.goto("/dashboard");
    await expect(page.getByTestId("dashboard")).toBeVisible();
    await fits(page);
    await shot(page, info, "overview-populated");
  });

  test("contracts: the row list and the Ended disclosure", async ({ page, context }, info) => {
    const { me, spaceId } = await setup(context, info);
    await seedContracts(spaceId, [
      { name: "Car insurance", category: "insurance.car", amount: "1240.00", frequency: "annual", schedule: { next_payment_date: isoIn(6), renewal_date: isoIn(35), notice_deadline: isoIn(5) } },
      { name: "Music streaming", category: "subscription.streaming", amount: "119.00", frequency: "monthly", schedule: { next_payment_date: isoIn(20), renewal_date: isoIn(6), notice_deadline: null } },
      { name: "Old phone plan", category: "utility.internet", status: "cancelled", amount: "20.00", schedule: { next_payment_date: null, renewal_date: null, notice_deadline: null } },
    ]);
    await seedDashboard(me, {
      dashboard: { month: "2026-11", spent_this_month: sek("0.00"), recurring_monthly: sek("1359.00"), income_this_month: sek("0.00"), upcoming: [], has_records: true },
    });
    await page.goto("/contracts");
    await expect(page.getByTestId("contract-row")).toHaveCount(2);
    await expect(page.locator("[data-slot=page-header]")).toContainText("Recurring cost");
    await fits(page);
    await shot(page, info, "contracts");
    await page.getByRole("button", { name: "Ended (1)" }).click();
    await shot(page, info, "contracts-ended");
  });

  test("household: members and pending invitations", async ({ page, context }, info) => {
    const me = uniqueUser(info);
    const base = me.email.replace("@example.test", "");
    await seed(me, { display_name: "Alex Lee" });
    const { ids } = await seedHouseholds(me, [
      {
        name: LEE,
        role: "owner",
        members: [
          { email: `jordan.${base}@example.test`, display_name: "Jordan Kim", role: "admin" },
          { email: `sam.${base}@example.test`, display_name: "Sam Lee", role: "member" },
        ],
      },
    ]);
    await signInAs(context, me);
    await selectSpace(context, ids[0]);
    await seedInvitation({ space_id: ids[0], email: `taylor.${base}@example.test` });
    await seedInvitation({ space_id: ids[0], email: `riley.${base}@example.test`, status: "expired", role: "admin" });
    await page.goto(`/household/${ids[0]}`);
    await expect(page.getByTestId("member-row")).toHaveCount(3);
    await fits(page);
    await shot(page, info, "household");
    await page.goto(`/household/${ids[0]}#pending`);
    await expect(page.getByTestId("invitation-row")).toHaveCount(2);
    await shot(page, info, "household-pending");
    await page.getByRole("button", { name: "Invite someone" }).click();
    await expect(page.getByRole("dialog", { name: "Invite someone" })).toBeVisible();
    await shot(page, info, "household-invite-dialog", { view: true });
    await page.keyboard.press("Escape");
    await page.goto("/household");
    await expect(page.getByTestId("household-list")).toBeVisible();
    await fits(page);
    await shot(page, info, "household-list");
  });

  test("settings and earnings sources", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await page.goto("/settings");
    await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    await fits(page);
    await shot(page, info, "settings");
    await page.goto("/settings/earnings-sources");
    await expect(page.getByRole("heading", { name: "No earnings sources yet" })).toBeVisible();
    await fits(page);
    await shot(page, info, "earnings-sources-empty");
    await seedSources(spaceId, [
      { name: "Northwind Ltd", type: "salary", amount: "28500.00", frequency: "monthly" },
      { name: "Freelance design", type: "business", amount: "600.00", frequency: "irregular", active: false },
    ]);
    await page.goto("/settings/earnings-sources");
    await expect(page.getByTestId("source-row")).toHaveCount(2);
    await fits(page);
    await shot(page, info, "earnings-sources");
  });

  test("profile", async ({ page, context }, info) => {
    await setup(context, info);
    await page.goto("/profile");
    await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save changes" })).toBeEnabled();
    await fits(page);
    await shot(page, info, "profile");
    await page.getByRole("button", { name: "Phone number" }).click();
    await page.getByRole("button", { name: /^Addresses/ }).click();
    await shot(page, info, "profile-open");
  });

  test("transactions: list and empty", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await page.goto("/transactions");
    await expect(page.getByTestId("transactions-empty")).toBeVisible();
    await fits(page);
    await shot(page, info, "transactions-empty");
    await seedExpenses(spaceId, [
      { category: "food", description: "Groceries", merchant: "Corner Market", amount: "64.20", spent_on: isoIn(0), source: "import" },
      { category: "transport", description: "Train tickets", amount: "540.00", spent_on: isoIn(0) },
    ]);
    await seedEntries(spaceId, [{ description: "Salary", amount: "28500.00", received_on: isoIn(0) }]);
    await page.goto("/transactions");
    await expect(page.getByTestId("transaction-row")).toHaveCount(3);
    await fits(page);
    await shot(page, info, "transactions");
  });
});
