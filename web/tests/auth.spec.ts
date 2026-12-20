import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { completeGoogleSignIn, signInAs, stubGoogleRedirect } from "./support/auth";
import { signOut } from "./support/ui";

// HEM-031: Google is the only way in. No test here needs a real Google account: the redirect to
// Supabase/Google is stubbed (stubGoogleRedirect) and Google's answer is played with a mock code.

async function expectNoHorizontalScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

async function shot(page: Page, info: TestInfo, name: string) {
  // Move the pointer off the page first, so no button is captured in its hover (dimmed) state.
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: `test-results/screenshots/${info.project.name}-auth-${name}.png`,
    fullPage: true,
    animations: "disabled",
  });
}

test.describe("route protection", () => {
  test("signed-out visit to an (app) route redirects to sign-in with next", async ({ page }) => {
    await page.goto("/contracts?tab=active");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fcontracts%3Ftab%3Dactive$/);
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  test("every (app) route is protected", async ({ page }) => {
    for (const path of ["/dashboard", "/profile", "/household", "/transactions", "/settings", "/notifications"]) {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`/sign-in\\?next=${encodeURIComponent(path).replace(/%/g, "%")}`));
    }
  });

  test("a malicious next value is never carried through Google", async ({ page }) => {
    const { authorize } = await stubGoogleRedirect(page);
    await page.goto("/sign-in?next=https://evil.example/steal");
    await page.getByTestId("google-button").click();
    const redirect = new URL((await authorize).searchParams.get("redirect_to")!);
    expect(redirect.pathname).toBe("/auth/callback");
    expect(redirect.searchParams.get("next")).toBe("/dashboard");
    expect(redirect.toString()).not.toContain("evil");
  });

  test("signed-in users are sent away from the auth pages", async ({ page, context }) => {
    await signInAs(context);
    for (const path of ["/sign-in", "/sign-up"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/dashboard$/);
    }
  });

  test("a forged session cookie does not count as signed in", async ({ page, context }) => {
    const fake = { access_token: "a.b.c", refresh_token: "x", token_type: "bearer", expires_in: 3600, expires_at: 9999999999, user: { id: "x" } };
    await context.addCookies([
      { name: "sb-127-auth-token", value: `base64-${Buffer.from(JSON.stringify(fake)).toString("base64url")}`, url: "http://127.0.0.1:3100" },
    ]);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fdashboard$/);
  });
});

test.describe("sign in", () => {
  test("is one Continue with Google button: no email, password, sign-up or recovery", async ({ page }, info) => {
    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await expect(page.getByTestId("google-button")).toBeVisible();
    await expect(page.locator("main input")).toHaveCount(0);
    await expect(page.locator("main form")).toHaveCount(0);
    await expect(page.getByText(/password/i)).toHaveCount(0);
    await expect(page.getByRole("link", { name: /create an account|forgot/i })).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await shot(page, info, "sign-in");
  });

  test("the button is at least 44 px tall and fills the card's content width", async ({ page }) => {
    await page.goto("/sign-in");
    const button = page.getByTestId("google-button");
    const box = await button.boundingBox();
    // The button's parent is the panel inside the card, so its width is the card's content width.
    const content = await button.locator("xpath=..").boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box && content && Math.abs(box.width - content.width)).toBeLessThanOrEqual(1);
  });

  test("Continue with Google starts a PKCE sign-in that returns to /auth/callback with next", async ({ page }) => {
    const { authorize } = await stubGoogleRedirect(page);
    await page.goto("/sign-in?next=%2Fcontracts");
    await page.getByTestId("google-button").click();
    const url = await authorize;
    expect(url.searchParams.get("provider")).toBe("google");
    expect(url.searchParams.get("code_challenge")).toBeTruthy();
    expect(url.searchParams.get("code_challenge_method")).toBe("s256");
    const redirect = new URL(url.searchParams.get("redirect_to")!);
    expect(redirect.pathname).toBe("/auth/callback");
    expect(redirect.searchParams.get("next")).toBe("/contracts");
  });

  test("signing in with Google lands where the user was going, and sign out works", async ({ page }, info) => {
    const { authorize } = await stubGoogleRedirect(page);
    await page.goto("/contracts");
    await expect(page).toHaveURL(/next=%2Fcontracts/);
    await page.getByTestId("google-button").click();
    const next = new URL((await authorize).searchParams.get("redirect_to")!).searchParams.get("next")!;
    expect(next).toBe("/contracts");

    const back = await completeGoogleSignIn(page, { email: "user@example.test" }, next);
    expect(back.pathname).toBe("/contracts");
    await page.goto(back.pathname);
    await expect(page).toHaveURL(/\/contracts$/);
    await expect(page.getByRole("button", { name: /Active space: Personal/ })).toBeVisible();
    await shot(page, info, "signed-in");

    await signOut(page);
    await expect(page).toHaveURL(/\/sign-in$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/sign-in\?next=/);
  });

  test("/sign-up is gone: it leads to sign-in and keeps a safe next", async ({ page }) => {
    await page.goto("/sign-up?next=%2Finvite");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Finvite$/);
    // An unsafe next is passed on as is, and never followed: the sign-in page sanitises it (see above).
    await page.goto("/sign-up?next=https://evil.example");
    await expect(page).toHaveURL(/\/sign-in\?next=/);
    await expect(page.getByTestId("google-button")).toBeVisible();
    await page.goto("/sign-up");
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("the email and password pages are removed", async ({ page }) => {
    for (const path of ["/forgot-password", "/reset-password", "/check-email"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
    }
  });

  test("Google button follows the branding (label, mark, light surface, Roboto Medium)", async ({ page }) => {
    await page.goto("/sign-in");
    const btn = page.getByTestId("google-button");
    await expect(btn).toHaveText("Continue with Google");
    await expect(btn.locator("svg path")).toHaveCount(4);
    await expect(btn).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(btn).toHaveCSS("font-family", /Roboto/);
    await expect(btn).toHaveCSS("font-weight", "500");
    await expect(btn).toHaveCSS("font-size", "14px");
    // Scoped to the button: the rest of the page stays on the app font.
    await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-family", /^"Source Serif 4"/);
  });

  test("focus ring follows the design system: 2 px outline, 2 px offset", async ({ page }) => {
    await page.goto("/sign-in");
    const el = page.getByTestId("google-button");
    await page.keyboard.press("Tab");
    await el.focus();
    const ring = await el.evaluate((node) => {
      const cs = getComputedStyle(node);
      return { width: cs.outlineWidth, style: cs.outlineStyle, offset: cs.outlineOffset };
    });
    expect(ring.style).toBe("solid");
    expect(ring.width).toBe("2px");
    expect(ring.offset).toBe("2px");
  });
});

test.describe("callback", () => {
  test("a missing code returns to sign-in with a clear message", async ({ page }, info) => {
    await page.goto("/auth/callback?next=https://evil.example");
    await expect(page).toHaveURL(/\/sign-in\?error=failed$/);
    const msg = page.getByTestId("form-message").filter({ hasText: "We could not sign you in with Google. Try again." });
    await expect(msg).toBeVisible();
    await expect(page.getByTestId("form-message")).toHaveAttribute("role", "alert");
    await expectNoHorizontalScroll(page);
    await shot(page, info, "sign-in-failed");
  });

  test("a bad code gives the same message and never follows next off-site", async ({ page }) => {
    await page.goto("/auth/callback?code=bad&next=https://evil.example");
    await expect(page).toHaveURL(/\/sign-in\?error=failed$/);
    await expect(page.getByTestId("form-message")).toContainText("We could not sign you in with Google.");
  });

  test("cancelling at Google (access_denied) says so, and the button works again", async ({ page }, info) => {
    await page.goto("/auth/callback?error=access_denied&error_description=The+user+denied&next=%2Fcontracts");
    await expect(page).toHaveURL(/\/sign-in\?error=cancelled$/);
    const alert = page.getByTestId("form-message");
    await expect(alert).toContainText("Sign-in with Google was cancelled.");
    // The provider's description is never shown.
    await expect(page.locator("body")).not.toContainText("The user denied");
    await expect(page.getByTestId("google-button")).toBeEnabled();
    await expectNoHorizontalScroll(page);
    await shot(page, info, "sign-in-cancelled");
  });

  test("an unknown error flag shows no message", async ({ page }) => {
    await page.goto("/sign-in?error=%3Cscript%3E");
    await expect(page.getByTestId("form-message").filter({ hasText: /./ })).toHaveCount(0);
  });

  test("a valid code signs in and goes to the sanitised next", async ({ page }) => {
    await page.goto("/sign-in"); // sets nothing, but opens the origin
    const { authorize } = await stubGoogleRedirect(page);
    await page.getByTestId("google-button").click(); // creates the PKCE verifier cookie
    await authorize;
    const back = await completeGoogleSignIn(page, { email: "user@example.test" }, "https://evil.example");
    expect(back.pathname).toBe("/dashboard");
  });
});

test.describe("themes and motion", () => {
  test("dark theme", async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/sign-in");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await shot(page, info, "sign-in-dark");
    // The Google button keeps its dark variant.
    await expect(page.getByTestId("google-button")).toHaveCSS("background-color", "rgb(19, 19, 20)");
  });

  test("reduced motion", async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/sign-in");
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
    await shot(page, info, "sign-in-reduced-motion");
  });
});
