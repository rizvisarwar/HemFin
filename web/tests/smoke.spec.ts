import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { HOUSEHOLD_USER, seedDashboard, signInAs } from "./support/auth";
import { expectAllTapTargets, setup, snap } from "./support/ui";

// The four destinations (docs/design/minimal-ui.md 8.1).
const APP_ROUTES = [
  { path: "/dashboard", h1: "Overview" },
  { path: "/transactions", h1: "Transactions" },
  { path: "/transactions?type=earnings", h1: "Transactions" },
  { path: "/contracts", h1: "Contracts" },
  { path: "/household", h1: "Household" },
  { path: "/profile", h1: "Profile" },
  { path: "/settings", h1: "Settings" },
  { path: "/settings/earnings-sources", h1: "Earnings sources" },
];

const NAV_LABELS = ["Overview", "Transactions", "Contracts", "Household"];

async function expectNoHorizontalScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

async function shot(page: Page, info: TestInfo, name: string) {
  await page.screenshot({
    path: `test-results/screenshots/${info.project.name}-${name}.png`,
    fullPage: true,
    animations: "disabled",
  });
}

const width = async (locator: ReturnType<Page["locator"]>) => Math.round((await locator.boundingBox())!.width);

test.describe("public pages", () => {
  test("landing page is the wordmark, one sentence and one Continue with Google button", async ({ page }, info) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("See where your money goes.");
    await expect(page.getByRole("link", { name: "HemFin home" })).toBeVisible();
    const google = page.getByTestId("google-button");
    await expect(google).toHaveText("Continue with Google");
    expect((await google.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // Nothing else: no hero copy, feature cards, other buttons or links, API status pill.
    await expect(page.getByRole("main")).toHaveText("See where your money goes.Continue with Google");
    await expect(page.getByRole("button")).toHaveCount(1);
    await expect(page.locator("a:not([href^='#'])")).toHaveCount(1); // the wordmark (the skip link is the other anchor)
    await expect(page.getByTestId("api-status")).toHaveCount(0);
    await expect(page.getByText(/Create a free account|API status/)).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await shot(page, info, "landing");
    await snap(page, info, "hem035", "landing");
  });

  test("a signed-in visitor to / is sent to Overview", async ({ page, context }) => {
    await signInAs(context);
    await page.goto("/");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  });

  test("the 404 page is the styled app page and keeps the status", async ({ page }) => {
    const response = await page.goto("/no-such-page");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to Overview" })).toBeVisible();
  });

  test("sign-in page renders", async ({ page }, info) => {
    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await expect(page.getByTestId("google-button")).toHaveText("Continue with Google");
    await expectNoHorizontalScroll(page);
    await shot(page, info, "sign-in");
    await snap(page, info, "hem035", "sign-in");
  });

  test("fonts are self-hosted: no request leaves the site and headings are serif", async ({ page }) => {
    const origins = new Set<string>();
    page.on("request", (r) => origins.add(new URL(r.url()).origin));
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    expect([...origins].filter((o) => o !== "http://127.0.0.1:3100")).toEqual([]);
    const families = await page.evaluate(() => ({
      h1: getComputedStyle(document.querySelector("h1")!).fontFamily,
      body: getComputedStyle(document.body).fontFamily,
    }));
    expect(families.h1).toMatch(/Source[ _]Serif/i);
    expect(families.body).toMatch(/Inter/i);
  });
});

test.describe("app shell", () => {
  // The (app) routes need a session. The mock backend (tests/support) signs the test token.
  test.beforeEach(async ({ context }) => {
    await signInAs(context);
  });

  test("navigation chrome matches the breakpoint", async ({ page }, info) => {
    await page.goto("/dashboard");
    const bottomNav = page.getByTestId("bottom-nav");
    const sideNav = page.getByTestId("side-nav");
    const topBar = page.locator("header[data-space]");

    if (info.project.name === "phone") {
      await expect(bottomNav).toBeVisible();
      await expect(sideNav).toBeHidden();
      await expect(topBar).toBeVisible();
      // Four equal slots, in order, 64 px tall, each at least 44 x 44.
      const links = bottomNav.getByRole("link");
      await expect(links).toHaveText(NAV_LABELS);
      expect(Math.round((await bottomNav.boundingBox())!.height)).toBe(65); // 64 px and its 1 px top hairline
      expect(Math.round((await topBar.boundingBox())!.height)).toBe(56); // including its 2 px space line
      const targets = [...(await links.all()), page.getByRole("button", { name: /Active space/ }), page.getByRole("button", { name: /^Account menu/ })];
      // Type scale survives cn(): caption labels are 12 px, not the 16 px body size.
      await expect(bottomNav.getByText("Contracts", { exact: true })).toHaveCSS("font-size", "12px");
      for (const link of targets) {
        const box = await link.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
      await expect(bottomNav.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
      // No More slot, no bell, no sign-out icon in the bar.
      await expect(page.getByRole("button", { name: "More" })).toHaveCount(0);
    } else {
      await expect(bottomNav).toBeHidden();
      await expect(sideNav).toBeVisible();
      await expect(topBar).toBeHidden(); // no top bar from md up
      const links = sideNav.getByTestId("side-nav-links").getByRole("link");
      await expect(links).toHaveCount(4);
      if (info.project.name === "tablet") {
        expect(await width(sideNav)).toBe(64); // icon rail
        await expect(sideNav.getByText("Overview")).toBeHidden();
        await expect(sideNav.getByTestId("sidebar-toggle")).toHaveAttribute("aria-label", "Expand sidebar");
        await expect(sideNav.getByTestId("sidebar-toggle")).toHaveAttribute("aria-expanded", "false");
      } else {
        expect(await width(sideNav)).toBe(240); // expanded sidebar
        await expect(links).toHaveText(NAV_LABELS);
        await expect(sideNav.getByText("Overview")).toHaveCSS("font-size", "16px");
        await expect(sideNav.getByTestId("sidebar-toggle")).toHaveAttribute("aria-label", "Collapse sidebar");
        await expect(sideNav.getByTestId("sidebar-toggle")).toHaveAttribute("aria-expanded", "true");
        // Space switcher and account button are in the sidebar.
        await expect(sideNav.getByRole("button", { name: /Active space/ })).toBeVisible();
        await expect(sideNav.getByRole("button", { name: /^Account menu/ })).toBeVisible();
      }
      await expect(links.first()).toHaveAttribute("aria-current", "page");
      for (const control of [...(await links.all()), sideNav.getByTestId("sidebar-toggle"), sideNav.getByRole("button", { name: /Active space/ }), sideNav.getByRole("button", { name: /^Account menu/ })]) {
        const box = await control.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
    }
    await expectNoHorizontalScroll(page);
    await shot(page, info, "dashboard");
    await snap(page, info, "hem035", "overview");
  });

  test("the sidebar choice is kept in the hemfin-sidebar cookie and read on the server", async ({ page, context }, info) => {
    test.skip(info.project.name === "phone", "the sidebar is md and up");
    await page.goto("/dashboard");
    await page.waitForLoadState("networkidle"); // the toggle handler exists once hydrated
    const sideNav = page.getByTestId("side-nav");
    const toggle = sideNav.getByTestId("sidebar-toggle");
    const cookie = async () => (await context.cookies()).find((c) => c.name === "hemfin-sidebar")?.value;
    const desktop = info.project.name === "desktop";
    expect(await cookie()).toBeUndefined();
    await expect(sideNav).toHaveAttribute("data-sidebar", "auto");

    // Flip it: the other width, the cookie, and aria-expanded all follow.
    await toggle.click();
    await expect.poll(cookie).toBe(desktop ? "closed" : "open");
    expect(await width(sideNav)).toBe(desktop ? 64 : 240);
    await expect(toggle).toHaveAttribute("aria-expanded", desktop ? "false" : "true");
    if (desktop) await expect(sideNav.getByText("Overview")).toBeHidden();
    else await expect(sideNav.getByText("Overview")).toBeVisible();
    await snap(page, info, "hem035", desktop ? "sidebar-collapsed" : "sidebar-expanded", { view: true });

    // The server renders the saved state first time, so a reload has the same width and no flash.
    await page.reload();
    await expect(sideNav).toBeVisible(); // streamed in with the shell
    await expect(sideNav).toHaveAttribute("data-sidebar", desktop ? "closed" : "open");
    expect(await width(sideNav)).toBe(desktop ? 64 : 240);
    await expectNoHorizontalScroll(page);

    // And back.
    await toggle.click();
    await expect.poll(cookie).toBe(desktop ? "open" : "closed");
    expect(await width(sideNav)).toBe(desktop ? 240 : 64);
  });

  test("keyboard focus is visible on navigation controls", async ({ page }, info) => {
    await page.goto("/dashboard");
    // WebKit (the phone project) does not Tab to plain links, so there we check the space switcher button.
    const link =
      info.project.name === "phone"
        ? page.getByRole("button", { name: /Active space/ })
        : page.getByTestId("side-nav-links").getByRole("link").first();
    // Tab from the top of the page until the target has focus, as a keyboard user would.
    for (let i = 0; i < 30 && !(await link.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    await expect(link).toBeFocused();
    const style = await link.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { width: parseFloat(cs.outlineWidth), style: cs.outlineStyle, color: cs.outlineColor };
    });
    expect(style.style).not.toBe("none");
    expect(style.width).toBe(2); // the 2 px ring (minimal-ui.md 7.5)
  });

  test("bottom-nav links show a focus outline when focused programmatically (phone)", async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "bottom nav is phone-only");
    await page.goto("/dashboard");
    await page.keyboard.press("Tab"); // put the page in keyboard-modality so :focus-visible applies
    const link = page.getByTestId("bottom-nav").getByRole("link").first();
    await link.focus();
    await expect(link).toBeFocused();
    const style = await link.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { width: parseFloat(cs.outlineWidth), style: cs.outlineStyle };
    });
    expect(style.style).not.toBe("none");
    expect(style.width).toBeGreaterThan(0);
  });

  test("every destination renders its empty state (all but Settings, which has none) without horizontal scroll", async ({ page }) => {
    for (const route of APP_ROUTES) {
      await page.goto(route.path);
      await expect(page.getByRole("heading", { level: 1, name: route.h1 })).toBeVisible();
      // A fresh user has no data, so every list screen shows its empty state. Settings and Profile have none (the addresses are a disclosure, minimal-ui.md 10.5).
      // Overview of an empty Personal space shows the upload prompt instead (HEM-034).
      if (route.path === "/dashboard") await expect(page.getByTestId("upload-prompt")).toBeVisible();
      else if (route.path !== "/settings" && route.path !== "/profile") await expect(page.locator("[data-slot=empty-state]").first()).toBeVisible();
      await expectNoHorizontalScroll(page);
    }
  });

  // Screenshots for design review (HEM-035): light and dark at 375, 768 and 1280 px, under
  // test-results/screenshots/hem035/<project>/.
  test("screens for design review", async ({ page, context }, info) => {
    test.setTimeout(180_000);
    await context.clearCookies();
    const { spaceId } = await setup(context, info, { household: true });
    const screens: [string, string][] = [
      ["/dashboard", "overview"],
      ["/transactions", "transactions"],
      ["/contracts", "contracts"],
      ["/household", "household"],
      [`/household/${spaceId}/members`, "household-members"],
      [`/household/${spaceId}/invitations`, "household-invitations"],
      ["/profile", "profile"],
      ["/settings", "settings"],
      ["/settings/earnings-sources", "earnings-sources"],
    ];
    for (const [path, name] of screens) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expectNoHorizontalScroll(page);
      await snap(page, info, "hem035", name);
    }
    // Profile again as a viewport capture (not full page), to see the bottom bar over the content.
    await page.goto("/profile");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await snap(page, info, "hem035", "profile-viewport", { view: true });
  });

  test("populated Overview: the two figures sit side by side and the rows stack, at every width", async ({ page, context }, info) => {
    await context.clearCookies();
    const { me } = await setup(context, info);
    const now = new Date();
    const day = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    const sek = (amount: string) => ({ amount, currency: "SEK" });
    await seedDashboard(me, {
      dashboard: {
        month: now.toISOString().slice(0, 7),
        spent_this_month: sek("812.40"),
        recurring_monthly: sek("1043.00"),
        income_this_month: sek("2850.00"),
        upcoming: [
          { type: "payment", date: day(6), contract_id: "11111111-1111-4111-8111-111111111111", contract_name: "Car insurance", amount: sek("362.50") },
          { type: "renewal", date: day(9), contract_id: "22222222-2222-4222-8222-222222222222", contract_name: "Music streaming with a rather long contract name that must be cut", amount: sek("119.00") },
          { type: "payment", date: day(20), contract_id: "33333333-3333-4333-8333-333333333333", contract_name: "Gym", amount: sek("29.00") },
        ],
        has_records: true,
      },
    });
    await page.goto("/dashboard");
    await expect(page.getByTestId("figure-earnings")).toBeVisible();
    const events = page.getByTestId("upcoming-event");
    await expect(events).toHaveCount(3);
    // The rows stack at every width: one shared left edge, each item below the last.
    const rows = (await Promise.all((await events.all()).map((e) => e.boundingBox()))) as NonNullable<Awaited<ReturnType<ReturnType<Page["locator"]>["boundingBox"]>>>[];
    for (const [i, row] of rows.entries()) {
      expect(Math.abs(row.x - rows[0].x), `event ${i} x`).toBeLessThanOrEqual(1);
      if (i > 0) expect(row.y, `event ${i} y`).toBeGreaterThanOrEqual(rows[i - 1].y + rows[i - 1].height - 1);
    }
    // Spec 10.1: the two this-month figures are side by side at every width, and there is no orphan third card.
    const a = (await page.getByTestId("figure-spent").boundingBox())!;
    const b = (await page.getByTestId("figure-earnings").boundingBox())!;
    expect(Math.abs(a.y - b.y)).toBeLessThan(1);
    expect(b.x).toBeGreaterThan(a.x + a.width - 1);
    for (const box of [a, b]) expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await expect(page.getByTestId("dashboard").locator("[data-slot=hem-card]")).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await snap(page, info, "hem035", "overview-populated");
  });

  test("a profile without a name reads Account, not a guess from the email", async ({ page }) => {
    await page.goto("/dashboard"); // the default test user has no display name
    await expect(page.getByRole("button", { name: "Account menu", exact: true })).toBeVisible();
    if (page.viewportSize()!.width >= 1280) await expect(page.getByTestId("account-button")).toContainText("Account");
    await expect(page.getByTestId("account-button").or(page.getByTestId("account-button-phone")).first()).not.toContainText("user");
  });

  test("can navigate with the visible navigation", async ({ page }, info) => {
    await page.goto("/dashboard");
    const nav = info.project.name === "phone" ? page.getByTestId("bottom-nav") : page.getByTestId("side-nav");
    await nav.getByRole("link", { name: "Contracts" }).click();
    await expect(page).toHaveURL(/\/contracts$/);
    await expect(nav.getByRole("link", { name: "Contracts" })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Transactions" }).click();
    await expect(page).toHaveURL(/\/transactions$/);
    await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Transactions" })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Household" }).click();
    await expect(page).toHaveURL(/\/household$/);
    await nav.getByRole("link", { name: "Overview" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("nothing from the removed navigation is reachable: no bell, no Documents, no placeholders", async ({ page }) => {
    await page.goto("/dashboard");
    for (const name of ["Notifications", "Alerts", "Reports", "Suggestions", "Assistant", "Documents", "Expenses", "Income", "Profile"]) {
      await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
    }
    await expect(page.getByRole("button", { name: "More" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0); // it lives in the account menu
  });

  test("account menu: name and email, Profile, Settings and Sign out, with Escape returning focus", async ({ page, context }, info) => {
    await context.clearCookies();
    const { me } = await setup(context, info);
    await page.goto("/dashboard");
    const button = page.getByRole("button", { name: /^Account menu, Alex$/ });
    await expect(button).toBeEnabled();
    await button.click();
    const phone = info.project.name === "phone";
    const menu = phone ? page.getByRole("dialog", { name: "Account" }) : page.getByRole("menu", { name: "Account" });
    await expect(menu).toBeVisible();
    await expect(menu).toContainText("Alex Lee");
    if (phone) {
      // The sheet title is an h2 in the serif section-title style (minimal-ui.md 9.8).
      const title = menu.getByRole("heading", { level: 2, name: "Account" });
      await expect(title).toBeVisible();
      await expect(title).toHaveCSS("font-family", /Source Serif/);
    }
    await expect(menu).toContainText(me.email);
    await expect(menu.getByRole(phone ? "link" : "menuitem", { name: "Profile" })).toHaveAttribute("href", "/profile");
    await expect(menu.getByRole(phone ? "link" : "menuitem", { name: "Settings" })).toHaveAttribute("href", "/settings");
    await expect(menu.getByRole(phone ? "button" : "menuitem", { name: "Sign out" })).toBeVisible();
    await expectAllTapTargets(menu);
    // No shadow on the popover or the sheet (minimal-ui.md 7.4).
    await expect(menu).toHaveCSS("box-shadow", "none");
    await expectNoHorizontalScroll(page);
    await snap(page, info, "hem035", "account-menu", { view: true });
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(button).toBeFocused();

    await button.click();
    await menu.getByRole(phone ? "link" : "menuitem", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  });

  test("space switcher menu has no shadow", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: /Active space/ }).click();
    await expect(page.getByTestId("space-switcher-popup")).toHaveCSS("box-shadow", "none");
  });

  test("settings: theme switch applies at once, and links to the earnings sources", async ({ page }) => {
    await page.goto("/settings");
    const group = page.getByRole("radiogroup", { name: "Theme" });
    await expect(group.getByRole("radio", { name: "System" })).toHaveAttribute("aria-checked", "true");
    await group.getByRole("radio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(group.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
    // The selected item is marked by a visible border as well as its fill, also in dark.
    const border = await group.getByRole("radio", { name: "Dark" }).evaluate((el) => getComputedStyle(el).borderTopColor);
    const unselected = await group.getByRole("radio", { name: "Light" }).evaluate((el) => getComputedStyle(el).borderTopColor);
    expect(border).not.toBe(unselected);
    expect(border).toBe("rgb(126, 120, 108)"); // --input in dark, 3:1 against the paper
    // Dark paper and ink from the tokens (#1B1A17 on #EDEAE3).
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(27, 26, 23)");
    await expect(page.locator("body")).toHaveCSS("color", "rgb(237, 234, 227)");
    await group.getByRole("radio", { name: "Light" }).focus();
    await page.keyboard.press("ArrowLeft"); // Light, then System by arrow keys
    await expect(group.getByRole("radio", { name: "System" })).toBeFocused();
    await group.getByRole("radio", { name: "Light" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(246, 244, 239)"); // #F6F4EF
    for (const radio of await group.getByRole("radio").all()) expect((await radio.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await page.getByTestId("earnings-sources-link").click();
    await expect(page).toHaveURL(/\/settings\/earnings-sources$/);
  });

  test("tokens: icons use a 1.75 stroke and cards have no shadow", async ({ page }) => {
    await page.goto("/dashboard");
    const nav = page.getByTestId(page.viewportSize()!.width < 768 ? "bottom-nav" : "side-nav");
    await expect(nav.locator("svg").first()).toHaveCSS("stroke-width", "1.75px");
    const shadows = await page.evaluate(() =>
      [...document.querySelectorAll("[data-slot=hem-card], [data-slot=empty-state]")].map((el) => getComputedStyle(el).boxShadow),
    );
    for (const s of shadows) expect(s).toBe("none");
  });

  test("space switcher shows the real personal space; no placeholder household", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.locator("header[data-space]").first()).toHaveAttribute("data-space", "personal");
    await page.getByRole("button", { name: /Active space: Personal/ }).click();
    // A menu on every viewport (a bottom sheet on phone, a dropdown from md up), never a dialog.
    await expect(page.getByRole("menu", { name: "Spaces" })).toBeVisible();
    await expect(page.getByText("Sample household")).toHaveCount(0);
    await expect(page.getByRole("menuitem", { name: "Create a household" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Manage households" })).toBeVisible();
  });

  test("space switcher changes the active space and stores it in the cookie", async ({ page, context }, info) => {
    await context.clearCookies();
    await signInAs(context, HOUSEHOLD_USER);
    await page.goto("/dashboard");
    const topBar = page.locator("header[data-space]").first();
    await expect(topBar).toHaveAttribute("data-space", "personal");

    await page.getByRole("button", { name: /Active space: Personal/ }).click();
    await expect(page.getByRole("menu", { name: "Spaces" })).toBeVisible();
    await shot(page, info, "space-switcher-open");
    // The server action answers with the Set-Cookie header. It is read raw because WebKit reports a
    // Lax cookie as sameSite "None" through the cookie API.
    const setCookie = page.waitForResponse(async (r) => r.request().method() === "POST" && ((await r.allHeaders())["set-cookie"] ?? "").includes("hemfin-space="));
    await page.getByRole("menuitemradio", { name: /Smith family/ }).click();
    const header = (await (await setCookie).allHeaders())["set-cookie"];
    expect(header, "HttpOnly").toMatch(/;\s*HttpOnly/i);
    expect(header, "SameSite").toMatch(/;\s*SameSite=lax/i);
    expect(header, "Path").toMatch(/;\s*Path=\//i);

    await expect(topBar).toHaveAttribute("data-space", "household");
    await expect(page.getByRole("button", { name: /Active space: Smith family/ })).toBeVisible();
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "hemfin-space")?.value).toMatch(
      /^[0-9a-f-]{36}$/,
    );
    // The cookie holds a space id, never client-readable: httpOnly, lax, whole site (follow-up from HEM-003).
    const cookie = (await context.cookies()).find((c) => c.name === "hemfin-space");
    expect(cookie?.httpOnly, "httpOnly").toBe(true);
    expect(["Lax", "None"], "WebKit reports Lax as None").toContain(cookie?.sameSite); // exact value checked on the header above
    expect(cookie?.path, "path").toBe("/");
    expect(cookie?.expires, "persistent").toBeGreaterThan(Date.now() / 1000);

    // The switch ends with router.refresh() (an RSC fetch). Wait for the shell to report it is done
    // (cookie written and refresh finished), otherwise the reload interrupts it ("Frame load
    // interrupted" in WebKit).
    await expect(page.locator("[data-space-sync]")).toHaveAttribute("data-space-sync", "idle");
    await page.waitForLoadState("networkidle");
    // The server renders the stored space first time.
    await page.reload();
    await expect(page.locator("header[data-space]").first()).toHaveAttribute("data-space", "household");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await shot(page, info, "household-space");
  });
});

test.describe("hidden and removed routes", () => {
  test.beforeEach(async ({ context }) => {
    await signInAs(context);
  });

  // The flags are off in the test build (docs/design/minimal-ui.md M3, acceptance check section 18).
  for (const path of ["/notifications", "/reports", "/suggestions", "/assistant", "/documents"]) {
    test(`${path} returns 404`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible(); // the styled app page
    });
  }

  test("a signed-out visitor is sent to sign in first, not shown a 404", async ({ browser }) => {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100" });
    const page = await context.newPage();
    await page.goto("/reports");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Freports/);
    await context.close();
  });
});

test.describe("redirects (minimal-ui.md 10.2)", () => {
  test.beforeEach(async ({ context }) => {
    await signInAs(context);
  });

  const cases: [string, string][] = [
    ["/expenses", "/transactions?type=spending"],
    ["/expenses?new=1", "/transactions?type=spending&new=1"],
    ["/income", "/transactions?type=earnings"],
    ["/income?new=1", "/transactions?type=earnings&new=1"],
    ["/income/sources", "/settings/earnings-sources"],
    ["/expenses?contract_id=0b9a2a3e-52c0-4b3f-8d7c-8f1f4d6f0a11", "/transactions?type=spending&contract=0b9a2a3e-52c0-4b3f-8d7c-8f1f4d6f0a11"],
  ];
  for (const [from, to] of cases) {
    test(`${from} is a 308 to ${to}`, async ({ page }) => {
      const res = await page.request.get(from, { maxRedirects: 0 });
      expect(res.status()).toBe(308);
      const location = new URL(res.headers()["location"], "http://127.0.0.1:3100");
      const want = new URL(to, "http://127.0.0.1:3100");
      expect(location.pathname).toBe(want.pathname);
      for (const [k, v] of want.searchParams) expect(location.searchParams.get(k), k).toBe(v);
    });
  }

  test("the household tabs are a 308 to the household page, and /invitations keeps #pending", async ({ page }) => {
    const id = "11111111-1111-4111-8111-111111111111";
    for (const [tail, hash] of [["members", ""], ["invitations", "#pending"]] as const) {
      const res = await page.request.get(`/household/${id}/${tail}`, { maxRedirects: 0 });
      expect(res.status()).toBe(308);
      const location = new URL(res.headers()["location"], "http://127.0.0.1:3100");
      expect(location.pathname).toBe(`/household/${id}`);
      expect(location.hash).toBe(hash);
    }
    // A query string is kept, and the anchor is added after it.
    const withQuery = await page.request.get(`/household/${id}/invitations?x=1&y=2`, { maxRedirects: 0 });
    expect(withQuery.status()).toBe(308);
    const where = new URL(withQuery.headers()["location"], "http://127.0.0.1:3100");
    expect(where.pathname).toBe(`/household/${id}`);
    expect(where.searchParams.get("x")).toBe("1");
    expect(where.searchParams.get("y")).toBe("2");
    expect(where.hash).toBe("#pending");
    const members = await page.request.get(`/household/${id}/members?x=1`, { maxRedirects: 0 });
    expect(new URL(members.headers()["location"], "http://127.0.0.1:3100").searchParams.get("x")).toBe("1");
    // The target is not a redirect itself, so there is no loop.
    const target = await page.request.get(`/household/${id}`, { maxRedirects: 0 });
    expect(target.status()).not.toBe(308);
    expect(target.status()).not.toBe(307);
  });

  test("an old expenses or income link lands on the merged list, on the right type", async ({ page }) => {
    await page.goto("/expenses");
    await expect(page).toHaveURL(/\/transactions\?type=spending$/);
    await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeVisible();
    await page.goto("/income");
    await expect(page).toHaveURL(/\/transactions\?type=earnings$/);
    await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeVisible();
  });
});
