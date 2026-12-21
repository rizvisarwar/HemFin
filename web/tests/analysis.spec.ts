import { expect, test, type Page } from "@playwright/test";
import { failCommit, importCalls, isoIn, seedDashboard, seedExpenses, seedHouseholds, selectSpace, slowCommit, storedFinance } from "./support/auth";
import { expectNoHorizontalScroll, heading1, isPhone, setup, snap as snapTo } from "./support/ui";

// HEM-034: the signed-in bank file flow (docs/design/minimal-ui.md 11): the upload prompt, the analysing
// state, the two-column report, the approval step and each error, against the mock backend
// (tests/support/mock-backend.mjs and mock-analysis.mjs; no real AI and no Google). What the mock answers
// depends on the file's name (see the top of mock-analysis.mjs). Screenshots go to
// test-results/screenshots/hem034/<phone|tablet|desktop>/<state>-<light|dark>.png.

const snap = (page: Page, info: Parameters<typeof snapTo>[1], name: string, opts: { view?: boolean } = {}) => snapTo(page, info, "hem034", name, opts);

const csv = (name = "bank-export.csv") => ({ name, mimeType: "text/csv", buffer: Buffer.from("Datum;Text;Belopp\n2026-10-01;ICA MAXI;-100,00\n") });
const consent = (page: Page) => page.getByRole("checkbox", { name: /I agree that transaction descriptions/ });
const analyse = (page: Page) => page.getByRole("button", { name: "Analyse transactions" });
const fileInput = (page: Page) => page.getByTestId("file-input");
const nbsp = (s: string) => s.replace(/\s/g, " ");

/** Opens the Overview of a fresh personal space, where the upload prompt is. */
async function openPrompt(page: Page, context: Parameters<typeof setup>[0], info: Parameters<typeof setup>[1]) {
  const s = await setup(context, info);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 2, name: "Start with your transactions" })).toBeVisible();
  return s;
}

/** Chooses a file, agrees and presses Analyse. */
async function upload(page: Page, name?: string) {
  await fileInput(page).setInputFiles(csv(name));
  await consent(page).check();
  await analyse(page).click();
}

/** The report is on screen. */
async function analyseToReport(page: Page, name?: string) {
  await upload(page, name);
  await expect(page.getByRole("heading", { level: 2, name: "Your report" })).toBeVisible();
}

/** Every key and value in localStorage and sessionStorage, as one string. */
const browserStorage = (page: Page) =>
  page.evaluate(() => [localStorage, sessionStorage].flatMap((s) => Object.keys(s).map((k) => `${k}=${s.getItem(k)}`)).join("\n"));

async function expectTapTargets(page: Page) {
  // One round trip: the review list can hold a hundred controls.
  const small = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("main a[href], main button, main select")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.height < 43.5) out.push(`${(el.textContent || el.getAttribute("aria-label") || "control").trim().slice(0, 40)}: ${Math.round(r.height)} px`);
    }
    return out;
  });
  expect(small).toEqual([]);
}

async function showAllRows(page: Page) {
  const more = page.getByRole("button", { name: /^Show \d+ more rows/ });
  while (await more.isVisible()) await more.click();
}

test.describe("signed out", () => {
  test("landing: the name, one sentence and one Google button, nothing to upload", async ({ page }, info) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "See where your money goes." })).toBeVisible();
    await expect(page.getByTestId("google-button")).toBeVisible();
    await expect(page.getByTestId("google-button")).toHaveText("Continue with Google");
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Analyse transactions" })).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await snap(page, info, "landing", { view: true });
  });

  test("the import page sends a signed-out visitor to sign in first", async ({ page }) => {
    await page.goto("/transactions/import");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Ftransactions%2Fimport/);
  });
});

test.describe("upload prompt", () => {
  test("shows on the empty Personal Overview, gated by the file and the consent box", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await expect(page.getByTestId("dashboard-first-run")).toHaveCount(0); // the prompt replaces the first-run panel
    await expect(page.getByText("Drop a file here, or")).toBeVisible();
    await expect(page.getByText("CSV or Excel (.xlsx), up to 900 KB")).toBeVisible();
    await expect(page.getByText("Processed in memory and not stored. It is saved only if you choose to.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Add one item by hand" })).toBeVisible();
    await expect(page.getByRole("button", { name: "How to export from your bank" })).toHaveAttribute("aria-expanded", "false");
    await expect(fileInput(page)).toHaveAttribute("accept", ".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    await expect(fileInput(page)).toHaveAccessibleName("Choose a CSV or Excel file");

    // Nothing chosen, nothing ticked: Analyse is off and the hint says why.
    await expect(analyse(page)).toBeDisabled();
    await expect(page.getByText("Choose a file and tick the box to continue.")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectTapTargets(page);
    await snap(page, info, "upload-empty");

    // Only the box: still off.
    await consent(page).check();
    await expect(analyse(page)).toBeDisabled();
    await expect(page.getByText("Choose a file to continue.")).toBeVisible();
    await consent(page).uncheck();

    // Only the file: still off.
    await fileInput(page).setInputFiles(csv());
    await expect(page.getByTestId("file-name")).toHaveText("bank-export.csv");
    await expect(analyse(page)).toBeDisabled();
    await expect(page.getByText("Tick the box to continue.")).toBeVisible();
    await snap(page, info, "upload-file-chosen");

    // Both: on.
    await consent(page).check();
    await expect(analyse(page)).toBeEnabled();
    await expect(analyse(page)).not.toHaveAttribute("aria-describedby", /./);
    await snap(page, info, "upload-consent-ticked");
    await snap(page, info, "upload-consent-ticked-viewport", { view: true });

    // Remove clears the file and turns Analyse off again.
    await page.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByTestId("file-row")).toHaveCount(0);
    await expect(analyse(page)).toBeDisabled();
  });

  test("the consent box is unticked on every visit and is sent only with the analyse request", async ({ page, context }, info) => {
    const { me } = await openPrompt(page, context, info);
    await consent(page).check();
    await page.reload();
    await expect(consent(page)).not.toBeChecked(); // never remembered
    expect(await browserStorage(page)).not.toMatch(/consent/i); // not in browser storage either
    await upload(page);
    await expect(page.getByRole("heading", { level: 2, name: "Your report" })).toBeVisible();
    const calls = await importCalls(me);
    expect(calls.analyze).toMatchObject({ filename: "bank-export.csv", ai_consent: "true" });
    expect(calls.analyze!.parts.sort()).toEqual(["ai_consent", "file"]);
  });

  test("drag and drop chooses a file and shows the drop state", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    const zone = page.getByTestId("drop-zone");
    await expect(page.getByRole("button", { name: "Choose file" })).toBeEnabled(); // hydrated: the drag handlers are attached
    await zone.dispatchEvent("dragover", { dataTransfer: await page.evaluateHandle(() => new DataTransfer()) });
    await expect(zone).toHaveAttribute("data-dragging", "true");
    await expect(page.getByText("Release to choose this file")).toBeVisible();
    await snap(page, info, "upload-drag", { view: true });
    const dataTransfer = await page.evaluateHandle(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(["Datum;Text;Belopp\n"], "dropped.xlsx", { type: "application/octet-stream" }));
      return dt;
    });
    await zone.dispatchEvent("drop", { dataTransfer });
    await expect(page.getByTestId("file-name")).toHaveText("dropped.xlsx");
    await expect(zone).not.toHaveAttribute("data-dragging", "true");
  });

  test("the Choose file button opens the picker", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Choose file" }).click();
    await (await chooser).setFiles(csv("from-picker.csv"));
    await expect(page.getByTestId("file-name")).toHaveText("from-picker.csv");
  });

  test("a second file replaces the first and asks for the agreement again", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await fileInput(page).setInputFiles(csv("one.csv"));
    await consent(page).check();
    await fileInput(page).setInputFiles(csv("two.csv"));
    await expect(page.getByTestId("file-name")).toHaveText("two.csv");
    await expect(consent(page)).not.toBeChecked();
  });

  test("export help opens", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await page.getByRole("button", { name: "How to export from your bank" }).click();
    await expect(page.getByText(/Most banks let you download transactions/)).toBeVisible();
  });
});

test.describe("analysing", () => {
  test("timed stage lines, a polite status region, and the timer note", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await upload(page, "mock-slow.csv");
    const heading = page.getByRole("heading", { level: 2, name: "Analysing your transactions" });
    await expect(heading).toBeFocused();
    const status = page.getByTestId("stage-line");
    await expect(status).toHaveAttribute("role", "status");
    await expect(status).toHaveAttribute("aria-live", "polite");
    await expect(status).toHaveText("Reading your file");
    await expect(page.getByText("These steps run on a timer. They do not show real progress.")).toBeVisible();
    await expect(page.getByText("Keep this page open. Nothing is saved.")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await snap(page, info, "analysing", { view: true });
    await expect(status).toHaveText("Sorting transactions", { timeout: 5500 }); // 4 s in
    await expect(page.getByRole("heading", { level: 2, name: "Your report" })).toBeVisible({ timeout: 8000 }); // the answer comes at 6 s
  });

  test("Cancel aborts the request and returns to the prompt with the file still chosen", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await upload(page, "mock-hang.csv");
    await expect(page.getByTestId("analysing")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByTestId("upload-prompt")).toBeVisible();
    await expect(page.getByTestId("file-name")).toHaveText("mock-hang.csv");
    await expect(page.getByTestId("analysis-error")).toHaveCount(0);
    await expect(analyse(page)).toBeEnabled(); // can be pressed again
  });
});

test.describe("report", () => {
  test("Earnings on the left and Expenses on the right from 768 px, stacked Earnings first on a phone", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await analyseToReport(page);
    const earnings = page.getByTestId("column-earnings");
    const expenses = page.getByTestId("column-expenses");
    const e = (await earnings.boundingBox())!;
    const x = (await expenses.boundingBox())!;
    if (isPhone(page)) {
      expect(x.y).toBeGreaterThan(e.y + e.height - 1); // below it
      expect(Math.abs(x.x - e.x)).toBeLessThan(2);
    } else {
      expect(x.x).toBeGreaterThan(e.x + e.width - 1); // beside it, on the right
      expect(Math.abs(x.y - e.y)).toBeLessThan(2);
    }
    if ((page.viewportSize()?.width ?? 0) >= 1280) expect(e.width + x.width).toBeGreaterThan(900); // 960 px from xl
    await expect(page.getByRole("heading", { level: 3, name: "Earnings" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: "Expenses" })).toBeVisible();

    // Period and counts strip, the API's figures only.
    const strip = page.getByTestId("report-strip");
    await expect(strip).toContainText("Period covered");
    await expect(strip).toContainText("10 months");
    await expect(strip).toContainText("97 of 98 included · 85 expenses · 12 earnings");
    await expect(strip).toContainText("Amounts in SEK");

    // Totals: sv-SE SEK, "+" and a caption for earnings, no sign for expenses.
    await expect(page.getByTestId("total-earnings")).toHaveText(/^\+290\s800,00\skr$/);
    await expect(page.getByTestId("total-expenses")).toHaveText(/^[^+-]*\skr$/);
    await expect(earnings).toContainText("Total earnings, 12 transactions");
    await expect(expenses).toContainText("Total expenses, 85 transactions");

    // Categories biggest first, with share and amount.
    const earn = earnings.getByTestId("category-row");
    await expect(earn).toHaveCount(2);
    await expect(earn.nth(0)).toContainText("Salary");
    await expect(earn.nth(0)).toContainText(/98\s%/);
    expect(nbsp(await earn.nth(0).innerText())).toContain("285 000,00 kr");
    await expect(earn.nth(1)).toContainText("Other earnings");
    const spend = expenses.getByTestId("category-row");
    await expect(spend).toHaveCount(6); // six first
    await expect(spend.nth(0)).toContainText("Housing");
    expect(nbsp(await spend.nth(0).innerText())).toContain("85 000,00 kr");

    await expectNoHorizontalScroll(page);
    await expectTapTargets(page);
    await snap(page, info, "report");
  });

  test("a category expands to its places, with 'And n more places'; 'Show all' reveals the rest", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await analyseToReport(page);
    const expenses = page.getByTestId("column-expenses");
    await expect(expenses.getByRole("button", { name: "Show all 9 categories" })).toBeVisible();
    await expect(page.getByTestId("column-earnings").getByRole("button", { name: /Show all/ })).toHaveCount(0); // two categories

    const groceries = expenses.getByRole("button", { name: /^Grocery shopping/ });
    await expect(groceries).toHaveAttribute("aria-expanded", "false");
    await groceries.click();
    await expect(groceries).toHaveAttribute("aria-expanded", "true");
    const places = expenses.getByTestId("category-row").filter({ hasText: "Grocery shopping" }).locator("ul li");
    await expect(places).toHaveCount(10);
    await expect(expenses.getByText("And 2 more places")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await snap(page, info, "report-category-expanded");
    await snap(page, info, "report-category-expanded-viewport", { view: true });
    await groceries.click();
    await expect(groceries).toHaveAttribute("aria-expanded", "false");

    await expenses.getByRole("button", { name: "Show all 9 categories" }).click();
    await expect(expenses.getByTestId("category-row")).toHaveCount(9);
    await expect(expenses.getByRole("button", { name: /Show all/ })).toHaveCount(0);
    await expect(expenses.getByTestId("category-row").last()).toContainText("Other");
  });

  test("a warning from the API shows under the strip", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await analyseToReport(page, "mock-warning.csv");
    await expect(page.getByTestId("report-warnings")).toContainText("more than one sheet");
  });

  test("a file with no transactions shows the empty report and no approval step", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await analyseToReport(page, "mock-empty.csv");
    await expect(page.getByText("We found no transactions in this file.")).toBeVisible();
    await expect(page.getByText("We found no transactions in this file.")).toHaveCount(1); // one message only
    await expect(page.getByText(/No (earnings|expenses) found in this file\./)).toHaveCount(0);
    await expect(page.getByTestId("total-earnings")).not.toContainText("+"); // no "+" on zero
    await expect(page.getByTestId("approval")).toHaveCount(0);
    await snap(page, info, "report-empty");
    await page.getByRole("button", { name: "Choose another file" }).click();
    await expect(page.getByTestId("upload-prompt")).toBeVisible();
  });

  test("the report lives in memory only: nothing in storage, and a reload drops it", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await analyseToReport(page);
    // The app keeps one unrelated entry (the names of your spaces). The report, the file name and the rows are nowhere.
    const stored = await browserStorage(page);
    expect(stored).not.toMatch(/report|import|analys|bank-export|ICA|Netflix|Brf Solsidan|Acme/i);
    expect(page.url()).not.toMatch(/\?|#/);
    const cookies = await context.cookies();
    expect(cookies.every((c) => !/report|import|analysis/i.test(c.name + c.value))).toBe(true);
    await page.reload();
    await expect(page.getByRole("heading", { level: 2, name: "Your report" })).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 2, name: "Start with your transactions" })).toBeVisible();
    await expect(page.getByTestId("file-row")).toHaveCount(0);
  });
});

test.describe("approval", () => {
  test("shows the exact counts, ticked proposals and the disclosures", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await analyseToReport(page);
    const approval = page.getByTestId("approval");
    await expect(approval.getByRole("heading", { level: 2, name: "Check before you save" })).toBeVisible();
    await expect(approval).toContainText("Nothing is saved until you press the button below.");
    await expect(approval).toContainText("Saves to Personal");
    const breakdown = page.getByTestId("breakdown");
    await expect(breakdown).toHaveAttribute("aria-live", "polite");
    await expect(breakdown).toHaveText("To save: 85 expenses · 12 earnings entries · 2 contracts · 1 income source");
    await expect(page.getByRole("checkbox", { name: "Also add 2 recurring payments as contracts" })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "Also add 1 income source" })).toBeChecked();
    await expect(approval).toContainText("You can edit or delete any of these later.");
    await expect(page.getByRole("button", { name: "Skipped rows (3)" })).toBeVisible();

    // Untick the contracts: the count follows.
    await page.getByRole("checkbox", { name: "Also add 2 recurring payments as contracts" }).uncheck();
    await expect(breakdown).toHaveText("To save: 85 expenses · 12 earnings entries · 1 income source");
    await page.getByRole("checkbox", { name: "Also add 2 recurring payments as contracts" }).check();

    await page.getByRole("button", { name: "Review the recurring payments" }).click();
    await expect(page.getByRole("checkbox", { name: /Netflix/ })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: /Acme AB, lön/ })).toBeChecked();
    // One proposal off: the group box is off and says how many are still selected.
    await page.getByRole("checkbox", { name: /Netflix/ }).uncheck();
    await expect(page.getByRole("checkbox", { name: "Also add 2 recurring payments as contracts" })).not.toBeChecked();
    await expect(approval).toContainText("1 of 2 selected");
    await expect(breakdown).toContainText("1 contract");
    await page.getByRole("checkbox", { name: /Netflix/ }).check();

    await page.getByRole("button", { name: "Skipped rows (3)" }).click();
    await expect(page.getByTestId("skipped-rows")).toContainText("2 × Already in HemFin");
    await expect(page.getByTestId("skipped-rows")).toContainText("1 × The amount is zero.");
    await expect(page.getByTestId("skipped-rows")).toContainText("Skipped rows are not imported.");
    await expectNoHorizontalScroll(page);
    await expectTapTargets(page);
    await snap(page, info, "approval");
    await snap(page, info, "approval-viewport", { view: true });
  });

  test("Review transactions: include or leave out a row, change a category, tags, and 25 more rows", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await analyseToReport(page);
    const toggle = page.getByRole("button", { name: /^Review transactions \(\d+\)/ });
    await expect(toggle).toHaveText("Review transactions (98), 1 left out by default");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const rows = page.getByTestId("review-row");
    await expect(rows).toHaveCount(25);
    await expect(page.getByTestId("rows-shown")).toHaveText("Showing 25 of 98.");
    await expect(page.getByText("Totals cover the whole file. Changes here update the counts above.")).toBeVisible();
    await snap(page, info, "review-open");
    await snap(page, info, "review-open-viewport", { view: true });
    await page.getByRole("button", { name: "Show 25 more rows (73 left)" }).click();
    await expect(rows).toHaveCount(50);
    await showAllRows(page);
    await expect(rows).toHaveCount(98);
    await expect(page.getByRole("button", { name: /more rows/ })).toHaveCount(0);

    const breakdown = page.getByTestId("breakdown");
    // Tags are text with an icon, and the defaults follow the API.
    const transfer = rows.filter({ hasText: "Överföring till sparkonto" });
    await expect(transfer.getByTestId("row-tag").filter({ hasText: "Possible transfer between own accounts" })).toBeVisible();
    await expect(transfer.getByTestId("row-tag").filter({ hasText: "Not imported" })).toBeVisible();
    const ica = rows.filter({ hasText: "ICA Maxi" });
    await expect(ica.getByTestId("row-tag").filter({ hasText: "Possible duplicate" })).toBeVisible();
    await expect(rows.filter({ hasText: "Okänd betalning" }).first().getByTestId("row-tag").filter({ hasText: "Category to check" })).toBeVisible();

    // Leave one out: the count drops by one. Include the transfer: it goes up by one.
    const includeOf = (row: ReturnType<typeof rows.filter>) => (isPhone(page) ? row.getByRole("checkbox", { name: "Import this transaction" }) : row.getByRole("checkbox", { name: /^Include / }));
    await expect(includeOf(ica)).toBeChecked();
    await includeOf(ica).uncheck();
    await expect(breakdown).toHaveText("To save: 84 expenses · 12 earnings entries · 2 contracts · 1 income source");
    await expect(ica.getByTestId("row-tag").filter({ hasText: "Not imported" })).toBeVisible();
    await expect(includeOf(transfer)).not.toBeChecked();
    await includeOf(transfer).check();
    await expect(breakdown).toHaveText("To save: 85 expenses · 12 earnings entries · 2 contracts · 1 income source");
    await expect(transfer.getByTestId("row-tag").filter({ hasText: "Not imported" })).toHaveCount(0);

    // Change a category.
    const netflix = rows.filter({ hasText: "Netflix" }).first();
    const select = netflix.getByRole("combobox");
    await select.selectOption({ label: "Streaming" });
    await expect(select.locator("option:checked")).toHaveText("Streaming");
    await select.selectOption({ label: "Gym" });
    await expect(select.locator("option:checked")).toHaveText("Gym");
    await expectNoHorizontalScroll(page);
    await expectTapTargets(page);
  });

  test("Review rows are a grid from 768 px and cards on a phone, with no table markup", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await analyseToReport(page);
    await page.getByRole("button", { name: /^Review transactions/ }).click();
    await expect(page.getByTestId("review-rows").locator("table")).toHaveCount(0);
    const row = page.getByTestId("review-row").first();
    const box = (await row.boundingBox())!;
    if (isPhone(page)) expect(box.height).toBeGreaterThan(150); // stacked card
    else expect(box.height).toBeLessThan(130); // one grid row
    await expectNoHorizontalScroll(page);
    await snap(page, info, "review-rows");
  });

  test("Save sends the commit (idempotent import_id), then Done with the saved note, and the records show on Transactions", async ({ page, context }, info) => {
    const { me, personalId } = await openPrompt(page, context, info);
    await analyseToReport(page);
    await page.getByRole("button", { name: /^Review transactions/ }).click();
    await showAllRows(page);
    const rows = page.getByTestId("review-row");
    const includeOf = (row: ReturnType<typeof rows.filter>) => (isPhone(page) ? row.getByRole("checkbox", { name: "Import this transaction" }) : row.getByRole("checkbox", { name: /^Include / }));
    await includeOf(rows.filter({ hasText: "ICA Maxi" })).uncheck();
    await rows.filter({ hasText: "Netflix" }).first().getByRole("combobox").selectOption({ label: "Gym" });
    await page.getByRole("checkbox", { name: /Also add 1 income source/ }).uncheck();

    const commits: string[] = [];
    page.on("request", (r) => r.url().endsWith("/imports/commit") && commits.push(r.postData() ?? ""));
    await page.getByTestId("save").click();
    const done = page.getByTestId("import-done");
    await expect(done).toBeVisible();
    await expect(done.getByRole("heading", { level: 2, name: "Imported" })).toBeFocused();
    await expect(done).toContainText("Added to Personal: 96 transactions, 2 contracts.");
    await expect(page.getByTestId("saved-note")).toHaveText("You can edit or delete any of these later. Look for the Imported tag.");
    await expect(page.getByTestId("report")).toHaveCount(0);
    await snap(page, info, "saved");

    // What was sent: the analysed import id, the ticked rows, the one move, the ticked proposals, every row.
    const calls = await importCalls(me);
    const sent = calls.commit!;
    expect(commits).toHaveLength(1);
    expect(sent.import_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent.row_ids).toHaveLength(96); // 97 ticked by default, minus ICA Maxi (the transfer stays out)
    expect(sent.row_ids).not.toContain("r1"); // ICA Maxi
    expect(sent.category_overrides).toHaveLength(1);
    expect(sent.accepted_proposals.sort()).toEqual(["c_0a1b2c3d4e5f", "c_1b2c3d4e5f6a"]);
    expect(sent.rows).toHaveLength(98);
    expect(sent.rows.every((r) => /^\d+\.\d{2}$/.test(r.amount))).toBe(true); // decimal strings, as the API sent them

    // The records exist in the Personal space, tagged as imported.
    const expenses = await storedFinance<{ source: string }>(personalId, "expenses");
    expect(expenses).toHaveLength(84);
    expect(expenses.every((e) => e.source === "import")).toBe(true);
    expect(await storedFinance(personalId, "entries")).toHaveLength(12);

    await page.getByRole("link", { name: "Go to Transactions" }).click();
    await expect(heading1(page, "Transactions")).toBeVisible();
    await page.goto("/transactions?period=all");
    await expect(page.getByTestId("transaction-row").first()).toBeVisible();
    await expect(page.getByTestId("transaction-row").first()).toContainText("Imported");
  });

  test("Back to Overview closes the flow and the Overview shows its usual figures", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await analyseToReport(page);
    await page.getByTestId("save").click();
    await expect(page.getByTestId("import-done")).toBeVisible();
    await page.getByRole("button", { name: "Back to Overview" }).click();
    await expect(page.getByTestId("dashboard")).toBeVisible();
    await expect(page.getByTestId("dashboard-import")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Upload a file" })).toHaveCount(0); // one Add button only (spec 10.1)
  });

  test("a failed save keeps the choices and retries with the same import_id", async ({ page, context }, info) => {
    const { me, personalId } = await openPrompt(page, context, info);
    await analyseToReport(page);
    await failCommit(me, { status: 500, times: 1 });
    const ids: string[] = [];
    page.on("request", (r) => {
      if (r.url().endsWith("/imports/commit")) ids.push(JSON.parse(r.postData() ?? "{}").import_id);
    });
    await page.getByRole("checkbox", { name: "Also add 1 income source" }).uncheck();
    await page.getByTestId("save").click();
    const panel = page.getByTestId("save-error");
    await expect(panel).toContainText("We could not save the import");
    await expect(panel).toContainText("Nothing was added. Try again. Your choices are still here.");
    await expect(page.getByRole("checkbox", { name: "Also add 1 income source" })).not.toBeChecked();
    expect(await storedFinance(personalId, "expenses")).toHaveLength(0);
    await snap(page, info, "error-save");
    await panel.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("import-done")).toBeVisible();
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    expect(await storedFinance(personalId, "expenses")).toHaveLength(85);
  });

  test("a save that finds the session ended says so, with Continue with Google", async ({ page, context }, info) => {
    const { me } = await openPrompt(page, context, info);
    await analyseToReport(page);
    await failCommit(me, { status: 401, times: 1 });
    await page.getByTestId("save").click();
    const panel = page.getByTestId("save-error");
    await expect(panel).toContainText("Your session has ended");
    await expect(panel).toContainText("Nothing was added. Sign in again and upload the file to continue.");
    await expect(panel.getByTestId("google-button")).toBeVisible();
  });

  test("rows_changed: the spec copy, no retry, and Choose another file starts over", async ({ page, context }, info) => {
    const { me, personalId } = await openPrompt(page, context, info);
    await analyseToReport(page);
    await failCommit(me, { status: 409, code: "rows_changed", times: 1 });
    await page.getByTestId("save").click();
    const panel = page.getByTestId("save-error");
    await expect(panel).toContainText("Some rows changed since you reviewed them. Nothing was added. Choose the file again to review it.");
    await expect(panel.getByRole("button", { name: "Try again" })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Retry" })).toHaveCount(0);
    await snap(page, info, "error-save-rows-changed");
    await panel.getByRole("button", { name: "Choose another file" }).click();
    await expect(page.getByTestId("upload-prompt")).toBeVisible();
    await expect(page.getByTestId("file-row")).toHaveCount(0);
    expect(await storedFinance(personalId, "expenses")).toHaveLength(0);
  });

  test("import_in_progress is transient: 'Still saving', Retry reuses the same import_id and succeeds", async ({ page, context }, info) => {
    const { me } = await openPrompt(page, context, info);
    await analyseToReport(page);
    await failCommit(me, { status: 409, code: "import_in_progress", times: 1 });
    const ids: string[] = [];
    page.on("request", (r) => {
      if (r.url().endsWith("/imports/commit")) ids.push(JSON.parse(r.postData() ?? "{}").import_id);
    });
    await page.getByTestId("save").click();
    const panel = page.getByTestId("save-error");
    await expect(panel).toContainText("Still saving your transactions. Try again in a moment.");
    await expect(panel).not.toContainText("already");
    await snap(page, info, "error-save-in-progress");
    await panel.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByTestId("import-done")).toBeVisible();
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  test("a double click on Save sends one request", async ({ page, context }, info) => {
    const { me } = await openPrompt(page, context, info);
    await analyseToReport(page);
    await slowCommit(me, 1500);
    await page.getByTestId("save").dblclick();
    await expect(page.getByTestId("import-done")).toBeVisible();
    expect((await importCalls(me)).commit_count).toBe(1);
  });

  test("Save is off when nothing is selected, and the line says why", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await analyseToReport(page);
    await page.getByRole("checkbox", { name: /Also add 2 recurring payments/ }).uncheck();
    await page.getByRole("checkbox", { name: /Also add 1 income source/ }).uncheck();
    await page.getByRole("button", { name: /^Review transactions/ }).click();
    await showAllRows(page);
    // Untick all 97 ticked rows in one go (the visible checkbox of each row; its twin for the other width is hidden).
    await page.evaluate(() => {
      for (const box of document.querySelectorAll<HTMLInputElement>('[data-testid="review-row"] input[type="checkbox"]')) {
        if (box.checked && box.getClientRects().length > 0) box.click();
      }
    });
    await expect(page.getByTestId("breakdown")).toHaveText("Nothing selected"); // no "To save:" prefix when there is nothing
    await expect(page.getByTestId("save")).toBeDisabled();
    await expect(page.getByTestId("save")).toHaveAttribute("aria-describedby", "nothing-selected");
    await expect(page.getByText("Nothing is selected. Tick at least one transaction or recurring payment to save.")).toBeVisible();
  });

  test("Discard asks first, keeps everything on 'Keep reviewing', and clears it all when confirmed", async ({ page, context }, info) => {
    const { personalId } = await openPrompt(page, context, info);
    await analyseToReport(page);
    await page.getByTestId("discard").click();
    const dialog = page.getByRole("alertdialog", { name: "Discard this file?" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Nothing has been saved. The file and your review are removed from this screen.");
    await snap(page, info, "discard-confirm", { view: true });
    await dialog.getByRole("button", { name: "Keep reviewing" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("report")).toBeVisible();

    await page.getByTestId("discard").click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
    await expect(page.getByTestId("report")).toHaveCount(0);
    await expect(page.getByTestId("upload-prompt")).toBeVisible();
    await expect(page.getByTestId("file-row")).toHaveCount(0);
    await expect(consent(page)).not.toBeChecked();
    await expect(heading1(page, "Overview")).toBeFocused();
    expect(await storedFinance(personalId, "expenses")).toHaveLength(0);
    expect(await storedFinance(personalId, "entries")).toHaveLength(0);
  });
});

test.describe("errors", () => {
  // The mock answers by file name: mock-<code>.csv. Each row: the code, the title, a sentence of the body, the action,
  // and whether the file stays chosen.
  const cases: { code: string; title: string; body: RegExp; action: string | null; keeps: boolean; file?: string }[] = [
    { code: "unreadable_layout", title: "We couldn't read this file", body: /We could not find a list of transactions in it\. Check that it is the export from your bank, with one row per transaction\./, action: "Choose another file", keeps: false },
    { code: "low_parse_rate", title: "We couldn't read this file", body: /one row per transaction/, action: "Choose another file", keeps: false },
    { code: "bad_encoding", title: "We couldn't read this file", body: /one row per transaction/, action: "Choose another file", keeps: false },
    { code: "no_rows", title: "We couldn't read this file", body: /one row per transaction/, action: "Choose another file", keeps: false },
    { code: "too_many_rows", title: "This file is too long", body: /^(?=[\s\S]*It has more than 5,000 rows\. Export a shorter period, such as 6 months, and try again\.)(?![\s\S]*could not find a list)/, action: "Choose another file", keeps: false },
    { code: "field_too_long", title: "We couldn't read this file", body: /A cell in the file holds far too much text\./, action: "Choose another file", keeps: false },
    { code: "too_complex", title: "We couldn't read this file", body: /This Excel file is too complex to read\. Save the sheet with your transactions as a CSV file/, action: "Choose another file", keeps: false, file: "mock-too_complex.xlsx" },
    { code: "unsupported_format", title: "This file type is not supported yet", body: /CSV or Excel \(\.xlsx\) is supported for now\./, action: "Choose another file", keeps: false },
    { code: "not_supported_format", title: "This file type is not supported yet", body: /Export your transactions as one of these and try again\./, action: "Choose another file", keeps: false },
    { code: "unreadable_excel", title: "We couldn't open this Excel file", body: /The Excel file is password protected\. If the file has a password, save a copy without it and try again\./, action: "Choose another file", keeps: false, file: "mock-unreadable_excel.xlsx" },
    { code: "file_too_large", title: "This file is too large", body: /The limit is 900 KB\. Export a shorter period, such as 3 months, and try again\./, action: "Choose another file", keeps: false },
    { code: "service_busy", title: "The analysis service is busy", body: /Excel files are being processed right now\. Try again in a few seconds\./, action: "Try again", keeps: true },
    { code: "ai_unavailable", title: "The analysis service is busy", body: /Your file was not sent\. Try again in a few minutes\./, action: "Try again", keeps: true },
    { code: "server_error", title: "We could not reach the server", body: /Check your connection and try again\. Your file was not saved\./, action: "Try again", keeps: true },
    { code: "gateway_timeout", title: "We could not reach the server", body: /Your file was not saved\./, action: "Try again", keeps: true },
  ];
  for (const c of cases) {
    test(`${c.code}: ${c.title}`, async ({ page, context }, info) => {
      await openPrompt(page, context, info);
      const name = c.file ?? `mock-${c.code}.csv`;
      await upload(page, name);
      const panel = page.getByTestId("analysis-error");
      await expect(panel).toBeVisible();
      await expect(panel).toHaveAttribute("role", "alert");
      await expect(panel.getByRole("heading", { name: c.title })).toBeFocused();
      await expect(panel).toContainText(c.body);
      expect(nbsp(await panel.innerText())).not.toMatch(/ANTHROPIC|api key|\b(?:413|415|422|429|500|503|504)\b|turnstile|\bIP\b/i);
      await expect(panel.getByRole("button", { name: c.action! })).toBeVisible();
      if (c.keeps) {
        await expect(page.getByTestId("file-name")).toHaveText(name);
        await expect(analyse(page)).toBeEnabled();
      } else {
        await expect(page.getByTestId("file-row")).toHaveCount(0);
      }
      await expectNoHorizontalScroll(page);
      await expectTapTargets(page);
      await snap(page, info, `error-${c.code}`);
    });
  }

  test("'Choose another file' clears the file; 'Try again' keeps it and runs the analysis again", async ({ page, context }, info) => {
    const { me } = await openPrompt(page, context, info);
    await upload(page, "mock-unreadable_layout.csv");
    await page.getByRole("button", { name: "Choose another file" }).click();
    await expect(page.getByTestId("analysis-error")).toHaveCount(0);
    await expect(page.getByTestId("file-row")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Choose file" })).toBeFocused();

    await upload(page, "mock-service_busy.csv");
    await expect((await importCalls(me)).analyze_count).toBe(2);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("analysis-error")).toBeVisible();
    await expect.poll(async () => (await importCalls(me)).analyze_count).toBe(3);
  });

  test("E2 at the client: a PDF is refused at once and nothing is sent", async ({ page, context }, info) => {
    const { me } = await openPrompt(page, context, info);
    await fileInput(page).setInputFiles({ name: "statement.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
    const panel = page.getByTestId("analysis-error");
    await expect(panel).toContainText("This file type is not supported yet");
    await expect(page.getByTestId("file-row")).toHaveCount(0);
    await expect(analyse(page)).toBeDisabled();
    expect((await importCalls(me)).analyze_count).toBe(0);
    await snap(page, info, "error-client-unsupported");
  });

  test("E4 at the client: over 900,000 bytes is refused at once and nothing is sent", async ({ page, context }, info) => {
    const { me } = await openPrompt(page, context, info);
    await fileInput(page).setInputFiles({ name: "big.csv", mimeType: "text/csv", buffer: Buffer.alloc(900_001, "a") });
    await expect(page.getByTestId("analysis-error")).toContainText("This file is too large");
    await expect(page.getByTestId("analysis-error")).toContainText("The limit is 900 KB.");
    expect((await importCalls(me)).analyze_count).toBe(0);
    // Exactly at the limit is fine.
    await fileInput(page).setInputFiles({ name: "edge.csv", mimeType: "text/csv", buffer: Buffer.alloc(900_000, "a") });
    await expect(page.getByTestId("analysis-error")).toHaveCount(0);
    await expect(page.getByTestId("file-name")).toHaveText("edge.csv");
    await snap(page, info, "error-client-too-large");
  });

  test("E5: a rate limit says how long, keeps the file and holds Analyse off", async ({ page, context }, info) => {
    const { me } = await openPrompt(page, context, info);
    await upload(page, "mock-rate_limited.csv");
    const panel = page.getByTestId("analysis-error");
    await expect(panel).toContainText("Please wait a little");
    await expect(panel).toContainText("You can analyse up to 5 files an hour. Try again in 25 minutes. Your file was not sent.");
    await expect(page.getByTestId("file-name")).toHaveText("mock-rate_limited.csv");
    await expect(analyse(page)).toBeDisabled();
    await expect(panel.getByRole("button")).toHaveCount(0);
    expect((await importCalls(me)).analyze_count).toBe(1);
    await expectNoHorizontalScroll(page);
    await snap(page, info, "error-rate-limited");
  });

  test("E6: a network failure keeps the file, and Try again goes through", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    let fail = true;
    await page.route("**/imports/analyze", (route) => (fail ? route.abort("failed") : route.fallback()));
    await upload(page);
    const panel = page.getByTestId("analysis-error");
    await expect(panel).toContainText("We could not reach the server");
    await expect(panel).toContainText("Check your connection and try again. Your file was not saved.");
    await expect(page.getByTestId("file-name")).toHaveText("bank-export.csv");
    await snap(page, info, "error-network");
    fail = false;
    await panel.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Your report" })).toBeVisible();
  });

  test("E8: an ended session says so, drops the file and offers Continue with Google", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await upload(page, "mock-session_ended.csv");
    const panel = page.getByTestId("analysis-error");
    await expect(panel).toContainText("Your session has ended");
    await expect(panel).toContainText("Sign in again to continue. Your file was not sent.");
    await expect(panel.getByTestId("google-button")).toBeVisible();
    await expect(page.getByTestId("file-row")).toHaveCount(0);
    await snap(page, info, "error-session");
  });
});

test.describe("entry points", () => {
  test("/transactions/import is the same flow under the h1 'Upload a file'", async ({ page, context }, info) => {
    await setup(context, info);
    await page.goto("/transactions/import");
    await expect(heading1(page, "Upload a file")).toBeVisible();
    await expect(page.getByText("Add transactions from your bank. We sort them, and you check them before anything is saved.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Start with your transactions" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Add one item by hand" })).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await snap(page, info, "page-upload");
    await analyseToReport(page);
    await expect(heading1(page, "Upload a file")).toBeVisible();
    await page.getByTestId("save").click();
    await expect(page.getByTestId("import-done")).toBeVisible();
    await page.getByRole("link", { name: "Back to Overview" }).click();
    await expect(heading1(page, "Overview")).toBeVisible();
    await expect(page.getByTestId("dashboard")).toBeVisible(); // not first run any more
  });

  test("Transactions: the empty state and the header both lead to the upload", async ({ page, context }, info) => {
    const { spaceId } = await setup(context, info);
    await page.goto("/transactions");
    await expect(page.getByTestId("transactions-empty")).toBeVisible();
    await expect(page.getByRole("link", { name: "Upload a file" })).toHaveAttribute("href", "/transactions/import");
    await expect(page.getByText("Upload a bank file and we will sort the rows for you, or add one by hand.")).toBeVisible();
    await snap(page, info, "transactions-empty");
    await seedExpenses(spaceId, [{ spent_on: isoIn(0) }]);
    await page.goto("/transactions");
    const upload = page.getByRole("link", { name: "Upload a file" });
    await expect(upload).toHaveAttribute("href", "/transactions/import");
    expect((await upload.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expectNoHorizontalScroll(page);
    await snap(page, info, "transactions-entry");
    await upload.click();
    await expect(heading1(page, "Upload a file")).toBeVisible();
  });

  test("Overview with records has one Add button, no prompt and no Upload button; the entry is on Transactions", async ({ page, context }, info) => {
    const { me, spaceId } = await setup(context, info);
    await seedExpenses(spaceId, [{ spent_on: isoIn(0) }]);
    const sek = (amount: string) => ({ amount, currency: "SEK" });
    await seedDashboard(me, { dashboard: { month: "2026-12", spent_this_month: sek("10.00"), recurring_monthly: sek("0.00"), income_this_month: sek("0.00"), upcoming: [], has_records: true } });
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 2, name: "Start with your transactions" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add", exact: true })).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Upload a file" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Upload a file" })).toHaveCount(0);
  });

  test("in a household the prompt is not shown, and the import page explains and offers Personal", async ({ page, context }, info) => {
    const me = await setup(context, info);
    const { ids } = await seedHouseholds(me.me, [{ name: "The Lee family", role: "owner" }]);
    await selectSpace(context, ids[0]);
    await page.goto("/dashboard");
    await expect(page.getByTestId("dashboard-first-run")).toBeVisible(); // the household's own empty state
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await page.goto("/transactions/import");
    await expect(page.getByTestId("personal-only")).toContainText("Switch to Personal to upload a file.");
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await snap(page, info, "household-explains");
    await page.getByRole("button", { name: "Switch to Personal" }).click();
    await expect(page.getByTestId("upload-prompt")).toBeVisible();
  });
});

test.describe("round 2", () => {
  test("the three counts agree: strip, disclosure and breakdown, with and without rows left out", async ({ page, context, }, info) => {
    await openPrompt(page, context, info);
    // Default fixture: 98 rows analysed, 1 transfer left out. The report holds the other 97.
    await analyseToReport(page);
    await expect(page.getByTestId("report-strip")).toContainText("97 of 98 included · 85 expenses · 12 earnings");
    await expect(page.getByRole("button", { name: /^Review transactions/ })).toHaveText("Review transactions (98), 1 left out by default");
    await expect(page.getByTestId("breakdown")).toContainText("85 expenses · 12 earnings entries"); // 97 ticked
    await page.getByTestId("discard").click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
    // No row left out: all three say the same 97.
    await upload(page, "mock-plain.csv");
    await expect(page.getByRole("heading", { level: 2, name: "Your report" })).toBeVisible();
    await expect(page.getByTestId("report-strip")).toContainText("97 included · 85 expenses · 12 earnings");
    await expect(page.getByRole("button", { name: /^Review transactions/ })).toHaveText("Review transactions (97)");
    await expect(page.getByTestId("breakdown")).toContainText("85 expenses · 12 earnings entries");
  });

  test("the proposals disclosure names income sources when it lists them", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await analyseToReport(page);
    await expect(page.getByRole("button", { name: "Review the recurring payments and income sources" })).toBeVisible();
  });

  test("hostile text from the file is shown as text, truncated, never run", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    const dialogs: string[] = [];
    page.on("dialog", (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await analyseToReport(page, "mock-hostile.csv");
    await page.getByTestId("column-expenses").getByRole("button", { name: /^Grocery shopping/ }).click();
    await page.getByRole("button", { name: /^Review transactions/ }).click();
    await showAllRows(page);
    await expect(page.getByText("<img src=x onerror=alert(1)>").first()).toBeVisible(); // as text
    await expect(page.locator("main img")).toHaveCount(0);
    await expect(page.getByText("שלום עולם").first()).toBeVisible();
    expect(dialogs).toEqual([]);
    await expectNoHorizontalScroll(page);
    await expectTapTargets(page);
    await snap(page, info, "hostile-text", { view: true });
  });

  test("a response that arrives after Cancel and a second upload is ignored", async ({ page, context }, info) => {
    const { me } = await openPrompt(page, context, info);
    await upload(page, "mock-slow.csv"); // answers after 6 s
    await expect(page.getByTestId("analysing")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByTestId("upload-prompt")).toBeVisible();
    await page.getByRole("button", { name: "Remove" }).click();
    await upload(page, "mock-warning.csv"); // answers at once
    await expect(page.getByTestId("report-warnings")).toBeVisible();
    // Wait until the mock has answered the first (slow) request too, instead of sleeping: its answer is then
    // ready, and it must not replace the second file's report.
    await expect.poll(async () => (await importCalls(me)).analyze_answered, { timeout: 15_000 }).toBe(2);
    await expect(page.getByTestId("report-warnings")).toBeVisible(); // still the second file's report
    await expect(page.getByTestId("analysing")).toHaveCount(0);
    expect((await importCalls(me)).analyze_count).toBe(2);
  });

  test("the discard confirmation has a 44 px close control at the top right", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await analyseToReport(page);
    await page.getByTestId("discard").click();
    const dialog = page.getByRole("alertdialog", { name: "Discard this file?" });
    const close = dialog.getByRole("button", { name: "Close" });
    const box = (await close.boundingBox())!;
    const d = (await dialog.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeGreaterThan(d.x + d.width - 40); // at the right edge
    expect(box.y).toBeLessThan(d.y + 90); // at the top
    await close.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("report")).toBeVisible(); // closing keeps everything
  });

  test("phone: Analyse and the approval buttons clear the bottom bar when focused", async ({ page, context }, info) => {
    test.skip(!isPhone(page), "the bottom bar is a phone control");
    await openPrompt(page, context, info);
    await page.getByRole("button", { name: "How to export from your bank" }).click(); // makes the page taller
    await fileInput(page).setInputFiles(csv());
    await consent(page).check();
    await analyse(page).focus();
    const bar = (await page.getByRole("navigation", { name: "Main" }).boundingBox())!;
    const clear = async (target: ReturnType<typeof page.locator>) => {
      const b = (await target.boundingBox())!;
      expect(b.y + b.height, "bottom of the control").toBeLessThanOrEqual(bar.y);
    };
    await clear(analyse(page));
    await snap(page, info, "upload-focus-analyse", { view: true });
    await analyse(page).click();
    await expect(page.getByRole("heading", { level: 2, name: "Your report" })).toBeVisible();
    await page.getByTestId("save").focus();
    await clear(page.getByTestId("save"));
    await page.getByTestId("discard").focus();
    await clear(page.getByTestId("discard"));
    await snap(page, info, "approval-focus-discard", { view: true });
  });

  test("desktop: the title and the report share one left edge at 1280 px", async ({ page, context }, info) => {
    test.skip((page.viewportSize()?.width ?? 0) < 1280, "the 960 px block starts at xl");
    await openPrompt(page, context, info);
    await analyseToReport(page);
    const h1 = (await heading1(page, "Overview").boundingBox())!;
    const report = (await page.getByTestId("report").boundingBox())!;
    expect(Math.abs(h1.x - report.x)).toBeLessThan(1.5);
    expect(report.width).toBeGreaterThan(900); // still 960, not pulled back to 672
    await snap(page, info, "report-aligned", { view: true });
  });

  test("tablet and desktop: the upload block is left-aligned with the title", async ({ page, context }, info) => {
    test.skip(isPhone(page), "centred on a phone");
    await openPrompt(page, context, info);
    const h1 = (await heading1(page, "Overview").boundingBox())!;
    const prompt = (await page.getByTestId("upload-prompt").boundingBox())!;
    expect(Math.abs(h1.x - prompt.x)).toBeLessThan(1.5);
    await snap(page, info, "upload-aligned", { view: true });
  });

  test("after a save there is one primary: Go to Transactions, left-aligned, with a gap before the note", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await analyseToReport(page);
    await page.getByTestId("save").click();
    const done = page.getByTestId("import-done");
    await expect(done).toBeVisible();
    await expect(page.getByRole("button", { name: "Add an expense" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Upload a file" })).toHaveCount(0);
    await expect(done.getByRole("link", { name: "Go to Transactions" })).toBeVisible();
    const h1 = (await heading1(page, "Overview").boundingBox())!;
    const block = (await done.boundingBox())!;
    expect(Math.abs(h1.x - block.x)).toBeLessThan(1.5);
    const lines = done.locator('[role="status"] p');
    const first = (await lines.nth(0).boundingBox())!;
    const second = (await lines.nth(1).boundingBox())!;
    expect(second.y - (first.y + first.height)).toBeGreaterThanOrEqual(8);
    await snap(page, info, "saved-aligned", { view: true });
  });

  test("a keyboard focus ring shows on the primary controls", async ({ page, context }, info) => {
    test.skip(isPhone(page), "keyboard focus ring: tablet and desktop");
    await openPrompt(page, context, info);
    await fileInput(page).setInputFiles(csv());
    await consent(page).check();
    await page.keyboard.press("Tab"); // from the checkbox to Analyse
    await expect(analyse(page)).toBeFocused();
    await snap(page, info, "focus-ring-analyse", { view: true });
  });
});

// HEM-037: the HEM-034 designer follow-ups.
test.describe("HEM-034 follow-ups", () => {
  test("after a save, Back to Overview shows the reloaded figures, not the prompt", async ({ page, context }, info) => {
    const { me } = await openPrompt(page, context, info);
    // The mock's summary says "no records" until something is imported, then "records"; the figures are the seeded ones.
    await seedDashboard(me, {
      dashboard: {
        month: new Date().toISOString().slice(0, 7),
        spent_this_month: { amount: "345.67", currency: "SEK" },
        recurring_monthly: { amount: "0.00", currency: "SEK" },
        income_this_month: { amount: "0.00", currency: "SEK" },
        upcoming: [],
        has_records: false,
      },
    });
    await page.reload();
    await expect(page.getByRole("button", { name: "Choose file" })).toBeEnabled(); // hydrated: a file chosen before that is lost
    await analyseToReport(page);
    await page.getByTestId("save").click();
    await expect(page.getByTestId("import-done")).toBeVisible();
    await expect(page.getByTestId("saved-note")).toContainText("You can edit or delete any of these later. Look for the Imported tag.");
    await page.getByRole("button", { name: "Back to Overview" }).click();
    await expect(page.getByTestId("dashboard")).toBeVisible();
    await expect(page.getByTestId("figure-spent")).toContainText("345,67 kr");
    await expect(page.getByTestId("dashboard-import")).toHaveCount(0);
  });

  test("the error panel's action is an outline button, so only one primary shows", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    await upload(page, "mock-server_error.csv");
    const panel = page.getByTestId("analysis-error");
    await expect(panel).toBeVisible();
    const action = panel.getByRole("button", { name: "Try again" });
    await expect(action).toBeVisible();
    expect(await action.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
      await page.getByTestId("analyse").evaluate((el) => getComputedStyle(el).backgroundColor),
    );
    await expect(action).toHaveClass(/border-input/);
  });

  test("on a phone the heading and lead above the prompt are left-aligned with the page title", async ({ page, context }, info) => {
    await openPrompt(page, context, info);
    const h1 = (await page.getByRole("heading", { level: 1, name: "Overview" }).boundingBox())!;
    const h2 = page.getByRole("heading", { level: 2, name: "Start with your transactions" });
    expect(Math.abs((await h2.boundingBox())!.x - h1.x)).toBeLessThanOrEqual(2);
    expect(await h2.evaluate((el) => getComputedStyle(el).textAlign)).toMatch(/^(left|start)$/);
  });
});
