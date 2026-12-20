import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { seedHouseholds, signInAs, USER } from "../tests/support/auth";

// `next dev` reports prerender problems (for example "unstable value Date.now() while prerendering")
// in the server log and in the in-browser error overlay. Neither shows up in `next build` checks
// that only look at the final HTML, so this test loads real pages in dev mode and checks both.
// The session comes from the mock backend (tests/support/mock-backend.mjs), so the signed-in (app)
// routes render the real shell: proxy, /api/v1/me call and the Suspense boundaries.
// /invite is outside the app shell (HEM-016); the fragment is never sent to the server.
// A fragment-only change is not a navigation, so the plain /invite comes after "/".
const FAKE_TOKEN = "t".repeat(43); // token-shaped, made up
const PUBLIC_ROUTES = [`/invite#token=${FAKE_TOKEN}`, "/", "/invite"];
const OUTSIDE_SHELL = (path: string) => path === "/" || path.startsWith("/invite");
const APP_ROUTES = ["/dashboard", "/contracts", "/profile", "/household", "/household/new"];

const SERVER_ERROR = /Error:|unstable value|while prerendering|blocking-prerender|Blocking Route|Uncached data was accessed/i;

test("dev server renders pages without prerender errors or the error overlay", async ({ page, context }) => {
  // Nine routes, each compiled on first request by `next dev`: a cold run needs more than the default 30 s.
  test.setTimeout(180_000);
  await signInAs(context);
  // Households for the signed-in user, so the dynamic /household/[spaceId]/* routes render real data.
  const { ids } = await seedHouseholds(USER, [
    { name: "The Lee family", role: "owner", members: [{ email: "jordan@example.test", display_name: "Jordan Kim", role: "admin" }] },
  ]);
  const household = (section: string) => (section ? `/household/${ids[0]}/${section}` : `/household/${ids[0]}`);
  const ROUTES = [
    ...PUBLIC_ROUTES,
    ...APP_ROUTES,
    household(""),
    household("settings"),
    "/household/00000000-0000-4000-8000-000000000000/settings", // not found
  ];

  for (const path of ROUTES) {
    const response = await page.goto(path);
    expect(response?.status(), `${path} status`).toBe(200);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    if (!OUTSIDE_SHELL(path)) {
      // Signed in: the proxy let us through and the shell shows the user's real personal space.
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.locator("header[data-space]").first()).toHaveAttribute("data-space", "personal");
    }
    // Let streamed (Suspense) content and any dev overlay settle.
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);

    // The Next.js error overlay is rendered into a <nextjs-portal> custom element.
    const overlay = page.locator("nextjs-portal").getByRole("dialog");
    await expect(overlay, `${path} shows the Next.js error overlay`).toHaveCount(0);
  }

  // The household pages are the real ones, not an error state.
  await page.goto(household(""));
  await expect(page.getByRole("heading", { level: 1, name: "The Lee family" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Members (2)" })).toBeVisible();
  await page.goto(household("invitations")); // redirects to the household page with the pending list open
  await expect(page.getByRole("button", { name: /^Pending invitations/ })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("invitations-empty")).toBeVisible();
  // The accept page: a token in the fragment is moved out of the address bar (signed in, unknown token: generic state).
  await page.goto("/");
  await page.goto(`/invite#token=${FAKE_TOKEN}`);
  await expect(page.getByRole("heading", { level: 1, name: "This invitation can't be used" })).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  await page.goto(household("settings"));
  await expect(page.getByRole("heading", { level: 2, name: "Household name" })).toBeVisible();

  // A signed-in visitor to the landing page is sent to Overview.
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();

  const log = readFileSync("test-results/dev-server.log", "utf8");
  const bad = log.split("\n").filter((line) => SERVER_ERROR.test(line));
  expect(bad, `dev server logged errors:\n${log}`).toEqual([]);
});
