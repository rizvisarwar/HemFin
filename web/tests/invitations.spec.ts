import { expect, test, type BrowserContext, type Locator, type Page, type Request, type TestInfo } from "@playwright/test";
import {
  completeGoogleSignIn,
  invitationMode,
  failLists,
  stubGoogleRedirect,
  seed,
  seedHouseholds,
  seedInvitation,
  signInAs,
  storedInvitations,
  tokenLeaks,
  uniqueUser,
  type SeedHousehold,
} from "./support/auth";
import { signOut } from "./support/ui";

// HEM-016: invitations (admin side) and the /invite accept page, against the mock backend
// (tests/support/mock-backend.mjs). Each test signs in as its own user and seeds its own household,
// so parallel tests never share state. The token checks assert on the requests the browser really sent.

const LEE = "The Lee family";
const INVITER = "Jordan Kim";
const GENERIC_TITLE = "This invitation can't be used";
const GENERIC_BODY = "This invitation link is no longer valid. Ask the person who invited you to send a new one.";
const GENERIC_PATH = "If you were invited at a different email address, sign out, then sign in with that address.";
const GENERIC_PATH_SIGNED_OUT = "If you were invited at a different email address, sign in with that address.";
const TOKEN_KEY = "hemfin-invite-token";

async function expectNoHorizontalScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

/** Every visible link, button and text field in `scope` is at least 44 px tall, and every radio's label too. */
async function expectAllTapTargets(scope: Locator) {
  const targets = await scope.locator("a[href], button, input:not([type=hidden]):not([type=radio]), label:has(input[type=radio])").all();
  for (const t of targets) {
    if (!(await t.isVisible())) continue;
    const box = await t.boundingBox();
    const label = (await t.innerText().catch(() => "")) || (await t.getAttribute("aria-label")) || "control";
    expect(box!.height, `"${label.slice(0, 40)}" height`).toBeGreaterThanOrEqual(44);
  }
}

/** A token-shaped value (the real ones are 43 URL-safe characters) is made by the mock; tests only pass it around. */
function cast(info: TestInfo) {
  const admin = uniqueUser(info);
  const base = admin.email.replace("@example.test", "");
  return {
    admin,
    invitee: { email: `alex.${base}@example.test` },
    other: { email: `other.${base}@example.test` },
    sam: { email: `sam.${base}@example.test`, display_name: "Sam Lee" },
    taylor: `taylor.${base}@example.test`,
  };
}

/** The test's admin (called Jordan Kim) owns one household. Returns its id. */
async function setupAdmin(context: BrowserContext, info: TestInfo, household: Partial<SeedHousehold> = {}) {
  const { admin } = cast(info);
  await seed(admin, { display_name: INVITER });
  const { ids } = await seedHouseholds(admin, [{ name: LEE, role: "owner", ...household }]);
  await signInAs(context, admin);
  return { admin, spaceId: ids[0] };
}

// The household page: members, an "Invite someone" dialog and the "Pending invitations (n)" disclosure on one page
// (HEM-037, minimal-ui.md 10.4). `#pending` opens the disclosure.
const householdUrl = (spaceId: string) => `/household/${spaceId}`;
const pendingUrl = (spaceId: string) => `/household/${spaceId}#pending`;

/** The row of a pending invitation (the disclosure keeps its rows in the page, hidden until it is open). */
const rowFor = (page: Page, email: string) => page.getByTestId("invitation-row").filter({ hasText: email });

/** The disclosure's trigger, with its count. */
const pendingButton = (page: Page) => page.getByRole("button", { name: /^Pending invitations/ });

const inviteDialog = (page: Page) => page.getByRole("dialog", { name: "Invite someone" });

/** Opens the invite dialog from whichever "Invite someone" button the page shows (the owner alone gets the empty state's). */
async function openInvite(page: Page) {
  await page.getByRole("button", { name: "Invite someone" }).click();
  await expect(inviteDialog(page)).toBeVisible();
}

async function sendInvite(page: Page, email: string) {
  await inviteDialog(page).locator("#invite-email").fill(email);
  await page.getByTestId("send-invitation").click();
}

// ------------------------------------------------------------------------------------------------
// Admin side
// ------------------------------------------------------------------------------------------------

test.describe("invitations: admin", () => {
  test("invite from the dialog: validation, then a pending row", async ({ page, context }, info) => {
    const { spaceId } = await setupAdmin(context, info);
    const { sam } = cast(info);
    await page.goto(householdUrl(spaceId));
    // Alone in the household: the empty state carries the one primary, and the disclosure says nothing is pending.
    await expect(page.getByTestId("only-owner")).toContainText("Only you are here for now");
    await expect(pendingButton(page)).toHaveText(/Pending invitations \(0\)/);
    await openInvite(page);

    const dialog = inviteDialog(page);
    await page.getByTestId("send-invitation").click();
    await expect(dialog.getByText("Enter the email address to invite.")).toBeVisible();
    await expect(dialog.locator("#invite-email")).toBeFocused();
    await dialog.locator("#invite-email").fill("nope");
    await dialog.locator("#invite-email").blur();
    await expect(dialog.getByText("Enter an email address like name@example.com.")).toBeVisible();
    await expect(dialog).toContainText("They see only what you share.");

    // Member is the default role; choose Admin.
    await expect(dialog.getByLabel("Role")).toHaveValue("member");
    await dialog.getByLabel("Role").selectOption("admin");
    await sendInvite(page, `  ${sam.email.toUpperCase()}  `);

    await expect(dialog).toHaveCount(0);
    await expect(page.locator("#invite-notice")).toContainText(`Invitation sent to ${sam.email}. The link works for 7 days.`);
    // The disclosure opens on its own to show the new row.
    await expect(pendingButton(page)).toHaveAttribute("aria-expanded", "true");
    await expect(pendingButton(page)).toHaveText(/Pending invitations \(1\)/);
    const row = rowFor(page, sam.email);
    await expect(row).toBeVisible();
    await expect(row).toContainText("Admin");
    await expect(row).toContainText(/Expires \d{1,2} \S+ \d{4}/);
    expect((await storedInvitations(spaceId)).map((i) => [i.email, i.role, i.status])).toEqual([[sam.email, "admin", "pending"]]);
    await expectNoHorizontalScroll(page);
  });

  test("the pending disclosure opens and closes, and #pending opens it", async ({ page, context }, info) => {
    const { invitee } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await seedInvitation({ space_id: spaceId, email: invitee.email });
    await page.goto(householdUrl(spaceId));
    const button = pendingButton(page);
    await expect(button).toHaveText(/Pending invitations \(1\)/);
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(rowFor(page, invitee.email)).toBeHidden();
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(rowFor(page, invitee.email)).toBeVisible();
    await button.click();
    await expect(rowFor(page, invitee.email)).toBeHidden();

    await page.goto(pendingUrl(spaceId));
    await expect(pendingButton(page)).toHaveAttribute("aria-expanded", "true");
    await expect(rowFor(page, invitee.email)).toBeVisible();
  });

  test("409: already a member and already invited show a field error in the dialog", async ({ page, context }, info) => {
    const { sam, taylor } = cast(info);
    const { spaceId } = await setupAdmin(context, info, { members: [{ ...sam, role: "member" }] });
    await seedInvitation({ space_id: spaceId, email: taylor });
    await page.goto(pendingUrl(spaceId));
    await expect(rowFor(page, taylor)).toBeVisible();

    await openInvite(page);
    await sendInvite(page, sam.email);
    await expect(page.locator("#invite-email-error")).toContainText("This person is already a member of the household.");
    await expect(page.locator("#invite-email")).toHaveAttribute("aria-invalid", "true");

    await sendInvite(page, taylor);
    await expect(page.locator("#invite-email-error")).toContainText(
      "There is already a pending invitation for this address. Resend it or revoke it below.",
    );
  });

  test("503 email_not_sent: the row appears with Resend, and Resend then works", async ({ page, context }, info) => {
    const { admin, sam } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await invitationMode(admin, { email_mode: "not_sent" });
    await page.goto(householdUrl(spaceId));
    await openInvite(page);
    await sendInvite(page, sam.email);

    // The invitation was saved: the dialog closes, the page says what happened, and the row has Resend.
    await expect(inviteDialog(page)).toHaveCount(0);
    await expect(page.locator("#invite-notice")).toContainText("We saved the invitation but couldn't send the email. Try Resend in a moment.");
    const row = rowFor(page, sam.email);
    await expect(row).toBeVisible();
    const resend = row.getByRole("button", { name: /^Resend/ });
    await expect(resend).toBeEnabled();

    // The same copy for a failed resend, then a good one.
    await resend.click();
    await expect(row).toContainText("We saved the invitation but couldn't send the email. Try Resend in a moment.");
    await invitationMode(admin, { email_mode: "ok" });
    await resend.click();
    await expect(row).toContainText("Invitation resent. The old link no longer works.");
  });

  test("503 when email is not configured: the dialog says so and nothing is saved", async ({ page, context }, info) => {
    const { admin, sam } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await invitationMode(admin, { email_mode: "unconfigured" });
    await page.goto(householdUrl(spaceId));
    await openInvite(page);
    await sendInvite(page, sam.email);
    await expect(page.locator("#invite-dialog-notice")).toContainText("Invitations are not available right now. Try again later.");
    await expect(inviteDialog(page)).toBeVisible();
    expect(await storedInvitations(spaceId)).toEqual([]);
  });

  test("resend right after sending is rate limited with a live countdown, then works", async ({ page, context }, info) => {
    test.setTimeout(60_000); // waits out a real 15 second cooldown
    const { invitee } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    // The last email went out 45 seconds ago, so the 60 second cooldown has about 15 seconds left.
    await seedInvitation({ space_id: spaceId, email: invitee.email, last_sent_seconds_ago: 45 });
    await page.goto(pendingUrl(spaceId));
    const row = rowFor(page, invitee.email);
    const resend = row.getByRole("button", { name: /^Resend/ });
    // The row's polite live region is in the DOM, empty, before anything happens.
    const live = row.getByTestId("row-live");
    await expect(live).toHaveAttribute("aria-live", "polite");
    await expect(live).toHaveText("");
    await resend.click();
    const wait = row.getByTestId("resend-wait");
    await expect(wait).toContainText(/You can resend this invitation again in \d+ seconds?\./);
    await expect(resend).toHaveAttribute("aria-disabled", "true");
    // The held-off button points at the visible reason.
    const reasonId = await resend.getAttribute("aria-describedby");
    expect(reasonId).toBeTruthy();
    await expect(wait).toHaveAttribute("id", reasonId!);
    // Announced once, when the wait starts, and not again on each tick.
    await expect(live).toHaveText(/^You can resend in \d+ seconds?\.$/);
    const announced = await live.innerText();
    await resend.dispatchEvent("click"); // does nothing while the countdown runs
    await expect(wait).toBeVisible();
    await page.waitForTimeout(2200);
    expect(await live.innerText()).toBe(announced);
    // The countdown ends by itself, is announced once, and Resend works again.
    await expect(wait).toHaveCount(0, { timeout: 25_000 });
    await expect(live).toHaveText("You can resend now.");
    await expect(resend).not.toHaveAttribute("aria-disabled", "true");
    await expect(resend).not.toHaveAttribute("aria-describedby", /.+/);
    await resend.click();
    await expect(row).toContainText("Invitation resent. The old link no longer works.");
    await expect(live).toHaveText("Invitation resent. The old link no longer works.");
  });

  test("resend at the daily cap says so in words", async ({ page, context }, info) => {
    const { invitee } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await seedInvitation({ space_id: spaceId, email: invitee.email, resend_count: 3 });
    await page.goto(pendingUrl(spaceId));
    const row = rowFor(page, invitee.email);
    await row.getByRole("button", { name: /^Resend/ }).click();
    await expect(row).toContainText(/You can resend this invitation up to 3 times a day\. Try again in about \d+ hours?\./);
    await expect(row.getByTestId("resend-wait")).toHaveCount(0);
    // The daily-cap text is announced in the row's live region, and the held-off Resend points at it.
    await expect(row.getByTestId("row-live")).toHaveText(/up to 3 times a day/);
    const id = await row.getByRole("button", { name: /^Resend/ }).getAttribute("aria-describedby");
    await expect(row.getByTestId("row-message")).toHaveAttribute("id", id!);
  });

  test("revoke asks first, focuses Cancel, then the row is gone", async ({ page, context }, info) => {
    const { invitee } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await seedInvitation({ space_id: spaceId, email: invitee.email });
    await page.goto(pendingUrl(spaceId));
    const row = rowFor(page, invitee.email);
    const revoke = row.getByRole("button", { name: /^Revoke/ });
    await revoke.click();
    const dialog = page.getByRole("alertdialog", { name: "Revoke this invitation?" });
    await expect(dialog).toContainText(`${invitee.email} can no longer use the link. You can invite them again later.`);
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();

    // Cancel changes nothing and returns focus to the button.
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(revoke).toBeFocused();
    expect((await storedInvitations(spaceId))[0].status).toBe("pending");

    await revoke.click();
    await page.getByTestId("confirm-revoke").click();
    await expect(page.locator("#invitations-list-notice")).toContainText("Invitation revoked.");
    // A revoked invitation is history: it leaves the list, and the count follows.
    await expect(row).toHaveCount(0);
    await expect(pendingButton(page)).toHaveText(/Pending invitations \(0\)/);
    await expect(pendingButton(page)).toBeFocused();
    expect((await storedInvitations(spaceId))[0].status).toBe("revoked");
  });

  test("only pending and expired invitations are listed, and each has Resend and Revoke", async ({ page, context }, info) => {
    const { spaceId } = await setupAdmin(context, info);
    const statuses = ["pending", "expired", "accepted", "declined", "revoked"] as const;
    const emails = statuses.map((s) => `${s}.${cast(info).admin.email}`);
    for (const [i, status] of statuses.entries()) await seedInvitation({ space_id: spaceId, email: emails[i], status });
    await page.goto(pendingUrl(spaceId));
    await expect(pendingButton(page)).toHaveText(/Pending invitations \(2\)/);
    for (const [i, status] of statuses.entries()) {
      const row = rowFor(page, emails[i]);
      if (status === "accepted" || status === "declined" || status === "revoked") {
        await expect(row).toHaveCount(0); // history, not listed
        continue;
      }
      await expect(row.getByRole("button")).toHaveCount(2);
      // Expired says so in a chip (an icon and the word); a pending row needs none, the section says Pending.
      await expect(row.locator("[data-slot=status-chip]")).toHaveCount(status === "expired" ? 1 : 0);
    }
    await expect(rowFor(page, emails[1])).toContainText("Expired");
    // Newest first: the expired one was seeded after the pending one.
    await expect(page.getByTestId("invitation-email").first()).toHaveText(emails[1]);
    await expectNoHorizontalScroll(page);
    await expectAllTapTargets(page.getByRole("main"));
  });

  test("Show more loads the next page", async ({ page, context }, info) => {
    const { spaceId } = await setupAdmin(context, info);
    for (let i = 0; i < 23; i++) await seedInvitation({ space_id: spaceId, email: `p${String(i).padStart(2, "0")}.${cast(info).admin.email}` });
    await page.goto(pendingUrl(spaceId));
    const emails = page.getByTestId("invitation-email");
    await expect(emails).toHaveCount(20);
    // More are waiting, so the count says so.
    await expect(pendingButton(page)).toHaveText(/Pending invitations \(20\+\)/);
    const more = page.getByTestId("show-more");
    await more.click();
    await expect(emails).toHaveCount(23);
    await expect(more).toHaveCount(0);
    await expect(pendingButton(page)).toHaveText(/Pending invitations \(23\)/);
  });

  test("a list error shows Retry, and the dialog still works", async ({ page, context }, info) => {
    const { admin, sam } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await invitationMode(admin, { fail_invitations_list: true });
    await page.goto(pendingUrl(spaceId));
    await expect(page.getByTestId("invitations-error")).toContainText("We could not load invitations just now.");
    await invitationMode(admin, { fail_invitations_list: false });
    await page.getByTestId("invitations-error").getByRole("button", { name: "Retry" }).click();
    await expect(page.getByTestId("invitations-empty")).toContainText("No pending invitations.");
    await openInvite(page);
    await sendInvite(page, sam.email);
    await expect(rowFor(page, sam.email)).toBeVisible();
  });

  test("the loading state shows skeletons while the page is already usable", async ({ page, context }, info) => {
    test.skip(info.project.name === "phone", "WebKit hides streamed fallbacks until the stream ends");
    const { admin } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await failLists(admin, { delay_ms: 3000 });
    await page.goto(pendingUrl(spaceId), { waitUntil: "commit" });
    await expect(page.getByTestId("members-loading")).toBeVisible();
    await expect(page.getByTestId("invitations-loading")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Invite someone" })).toBeVisible();
  });

  test("a member sees no invite button and no pending list; /invitations leads to the page", async ({ page, context }, info) => {
    const { spaceId } = await setupAdmin(context, info, { role: "member", members: [{ email: cast(info).sam.email, role: "owner" }] });
    await page.goto(`/household/${spaceId}/invitations`);
    await expect(page).toHaveURL(new RegExp(`/household/${spaceId}(#pending)?$`));
    await expect(page.getByRole("heading", { name: /^Members \(/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Invite someone" })).toHaveCount(0);
    await expect(pendingButton(page)).toHaveCount(0);
  });

  test("layout: one 672 px column, no table, long addresses wrap, tap targets", async ({ page, context }, info) => {
    const { spaceId } = await setupAdmin(context, info);
    const long = `a-very-long-address-that-must-wrap-onto-more-than-one-line.${"x".repeat(30)}@example.test`;
    await seedInvitation({ space_id: spaceId, email: long, role: "admin" });
    await seedInvitation({ space_id: spaceId, email: cast(info).sam.email, status: "expired" });
    await page.goto(pendingUrl(spaceId));
    await expect(rowFor(page, long)).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectAllTapTargets(page.getByRole("main"));
    await expect(page.locator("main table")).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Pending invitations" })).toBeVisible();
    expect((await page.getByTestId("household-page").boundingBox())!.width).toBeLessThanOrEqual(672);
    // The dialog fits too, and its controls are 44 px.
    await openInvite(page);
    await expectNoHorizontalScroll(page);
    await expectAllTapTargets(inviteDialog(page));
  });

  test("members are rows with a menu; Resend is readable once the page is ready", async ({ page, context }, info) => {
    const { spaceId } = await setupAdmin(context, info, { members: [{ ...cast(info).sam, role: "member" }] });
    await seedInvitation({ space_id: spaceId, email: cast(info).invitee.email });
    await page.goto(pendingUrl(spaceId));
    // Once hydrated, the row actions are enabled (they are only dimmed before that) and their text is readable.
    const resend = rowFor(page, cast(info).invitee.email).getByRole("button", { name: /^Resend/ });
    await expect(resend).toBeEnabled();
    const ratio = await resend.evaluate((el) => {
      // A canvas turns any CSS colour (including oklch) into sRGB pixels.
      const lum = (css: string) => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const page = getComputedStyle(document.body).backgroundColor;
      const s = getComputedStyle(el);
      const [a, b] = [lum(s.color), lum(page)].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    });
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    await expect(page.locator("main table")).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Members" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test("before JavaScript: Invite someone is disabled and the page has no form", async ({ page, context }, info) => {
    const { spaceId } = await setupAdmin(context, info, { members: [{ ...cast(info).sam, role: "member" }] });
    // Scripts never load, so the page stays as the server sent it.
    await page.route("**/_next/static/**", (route) => route.abort());
    await page.goto(householdUrl(spaceId));
    await expect(page.getByTestId("invite-someone")).toBeDisabled();
    // The invite form lives in the dialog, which only exists once the script has run: nothing can post.
    await expect(page.locator("main form")).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
    expect(await storedInvitations(spaceId)).toEqual([]);
  });
});

// ------------------------------------------------------------------------------------------------
// The accept page
// ------------------------------------------------------------------------------------------------

/** Records every request the page makes, with its headers and body, for the token checks. */
function recordRequests(page: Page) {
  interface Seen {
    url: string;
    method: string;
    referer: string | undefined;
    body: string | null;
    /** True when the page the request came from was /invite (a navigation request counts as coming from the page it leaves). */
    fromInvite: boolean;
    failed: boolean;
  }
  const seen: Seen[] = [];
  const pending: Promise<void>[] = [];
  let open = true;
  // Every request is recorded: with its full headers (including Referer) once it has a response, or as
  // failed when it never gets one (an aborted call must not hide a Referer).
  page.on("request", (r: Request) => {
    if (!open) return;
    const fromInvite = new URL(page.url()).pathname === "/invite";
    const entry = (h: Record<string, string>, failed: boolean): Seen => ({
      url: r.url().split("#")[0],
      method: r.method(),
      referer: h["referer"],
      body: r.postData(),
      fromInvite,
      failed,
    });
    pending.push(
      new Promise<void>((resolve) => {
        let settled = false;
        const settle = (e: Seen) => {
          if (settled) return;
          settled = true;
          seen.push(e);
          resolve();
        };
        r.allHeaders().then((h) => settle(entry(h, false))).catch(() => settle(entry(r.headers(), true)));
        page.on("requestfailed", (f) => {
          if (f === r) settle(entry(r.headers(), true));
        });
        setTimeout(() => settle(entry(r.headers(), true)), 4000); // never hangs the test
      }),
    );
  });
  return {
    async done() {
      await Promise.all(pending);
      open = false;
      return seen;
    },
  };
}

const storage = (page: Page) => page.evaluate(() => Object.fromEntries(Object.entries(window.sessionStorage)));

/**
 * On /sign-in: Continue with Google, then Google's answer for `email` (stubbed, no real account), then
 * the page the callback sends the browser to. Returns the authorize URL the app built.
 */
async function signInWithGoogle(page: Page, email: string): Promise<URL> {
  const { authorize } = await stubGoogleRedirect(page);
  await page.getByTestId("google-button").click();
  const url = await authorize;
  const next = new URL(url.searchParams.get("redirect_to")!).searchParams.get("next")!;
  const back = await completeGoogleSignIn(page, { email }, next);
  await page.goto(back.pathname);
  return url;
}

test.describe("accept page", () => {
  test("signed in: preview, accept, the household is selected, and the token is never exposed", async ({ page, context }, info) => {
    const { invitee } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await seed(invitee, { display_name: "Alex Lee" });
    const { token } = await seedInvitation({ space_id: spaceId, email: invitee.email });
    // The invitee, not the admin, is signed in on this page.
    await context.clearCookies();
    await signInAs(context, invitee);
    const requests = recordRequests(page);

    const response = await page.goto(`/invite#token=${token}`);
    // Referrer-Policy: no-referrer and Cache-Control: no-store on the page itself (this runs against `next start`,
    // the production build, where /invite is prerendered).
    expect(response!.headers()["referrer-policy"]).toBe("no-referrer");
    expect(response!.headers()["cache-control"]).toBe("no-store");
    await expect(page.getByRole("heading", { level: 1, name: `Join ${LEE}` })).toBeVisible();
    await expect(page.getByRole("main")).toContainText(`${INVITER} invited you. Once you join, you see what the household shares. Your personal records stay private.`);
    await expect(page.getByTestId("invite-signed-in-as")).toHaveText(`Signed in as ${invitee.email}.`);

    // The fragment is gone from the address bar and the token sits in this tab's sessionStorage only.
    expect(page.url()).not.toContain(token);
    expect(new URL(page.url()).hash).toBe("");
    expect(new URL(page.url()).search).toBe("");
    expect((await storage(page))[TOKEN_KEY]).toBe(token);
    // And nowhere in the page.
    expect(await page.content()).not.toContain(token);
    expect(await page.evaluate(() => document.cookie)).not.toContain(token);

    await page.getByTestId("invite-accept").click();
    await expect(page).toHaveURL(new RegExp(`/household/${spaceId}$`));
    await expect(page.getByRole("heading", { level: 1, name: LEE })).toBeVisible();
    await expect(page.getByTestId("toast")).toContainText(`You joined ${LEE}.`);
    // The joined household is the selected space (shell and cookie).
    await expect(page.getByRole("button", { name: `Active space: ${LEE}. Switch space.` })).toBeVisible();
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "hemfin-space")?.value).toBe(spaceId);

    // The token is cleared; the marker holds the household and no token.
    const after = await storage(page);
    expect(after[TOKEN_KEY]).toBeUndefined();
    const markerKey = Object.keys(after).find((k) => k.startsWith("hemfin-joined:"));
    expect(markerKey).toBeDefined();
    expect(JSON.parse(after[markerKey!])).toEqual({ spaceId, name: LEE });
    expect(JSON.stringify(after)).not.toContain(token);

    // What the browser sent: the token only in the body of preview and accept, never in a URL or a Referer.
    const seen = await requests.done();
    for (const r of seen) {
      expect(r.url, `${r.method} ${r.url}`).not.toContain(token);
      if (r.body?.includes(token)) expect(r.url).toMatch(/\/api\/v1\/invitations\/(preview|accept)$/);
    }
    const carrying = seen.filter((r) => r.body?.includes(token)).map((r) => new URL(r.url).pathname);
    expect(carrying).toEqual(["/api/v1/invitations/preview", "/api/v1/invitations/accept"]);
    // Requests made from /invite itself carry no Referer at all.
    const fromInvite = seen.filter((s) => s.fromInvite);
    expect(fromInvite.length).toBeGreaterThan(3);
    for (const r of fromInvite) expect(r.referer || undefined, `${r.method} ${r.url} sent a Referer`).toBeUndefined();
    // And the mock never saw it in a URL or a header.
    expect(await tokenLeaks(token)).toEqual([]);

    // Reopening /invite in this tab shows the joined state from the marker, never the generic message (6.8 K).
    await page.goto("/invite");
    await expect(page.getByRole("heading", { level: 1, name: `You joined ${LEE}` })).toBeVisible();
    await expect(page.getByTestId("invite-joined")).toBeVisible();
    await expect(page.getByText(GENERIC_TITLE)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: `You joined ${LEE}` })).toBeVisible();
    // "View members" leaves the flow and removes the marker; a later visit is the generic state.
    await page.getByRole("link", { name: "View members" }).click();
    await expect(page).toHaveURL(new RegExp(`/household/${spaceId}$`));
    expect(Object.keys(await storage(page)).filter((k) => k.startsWith("hemfin-joined:"))).toEqual([]);
    await page.goto("/invite");
    await expect(page.getByRole("heading", { level: 1, name: GENERIC_TITLE })).toBeVisible();
  });

  test("signed out: sign in carries the token through, and the URL never has it", async ({ page, context }, info) => {
    const { invitee } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await seed(invitee, { display_name: "Alex Lee" });
    const { token } = await seedInvitation({ space_id: spaceId, email: invitee.email });
    await context.clearCookies(); // nobody is signed in
    const requests = recordRequests(page);

    await page.goto(`/invite#token=${token}`);
    await expect(page.getByRole("heading", { level: 1, name: "Join a household" })).toBeVisible();
    await expect(page.getByTestId("invite-signed-out")).toContainText("Only you can see personal records. Household members see only what the household shares.");
    expect(new URL(page.url()).hash).toBe("");
    // The preview is not called until sign-in.
    expect((await requests.done()).filter((r) => r.url.includes("/api/v1/invitations/"))).toEqual([]);

    await page.getByRole("link", { name: "Sign in with Google", exact: true }).click();
    await expect(page).toHaveURL(/\/sign-in\?next=%2Finvite$/);
    expect(page.url()).not.toContain(token);
    expect((await storage(page))[TOKEN_KEY]).toBe(token);
    await signInWithGoogle(page, invitee.email);

    await expect(page).toHaveURL(/\/invite$/);
    await expect(page.getByRole("heading", { level: 1, name: `Join ${LEE}` })).toBeVisible();
    await page.getByTestId("invite-accept").click();
    await expect(page).toHaveURL(new RegExp(`/household/${spaceId}$`));
    await expect(page.getByTestId("toast")).toContainText(`You joined ${LEE}.`);

    for (const r of await requests.done()) {
      expect(r.url).not.toContain(token);
      expect(decodeURIComponent(r.url)).not.toContain(token);
    }
    expect(await tokenLeaks(token)).toEqual([]);
  });

  test("new user end to end: Continue with Google, the token survives the round trip, accept, joined", async ({ page, context }, info) => {
    const { invitee } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    const { token } = await seedInvitation({ space_id: spaceId, email: invitee.email });
    await context.clearCookies();
    const requests = recordRequests(page);

    await page.goto(`/invite#token=${token}`);
    await page.getByRole("link", { name: "Sign in with Google", exact: true }).click();
    await expect(page).toHaveURL(/\/sign-in\?next=%2Finvite$/);
    expect((await storage(page))[TOKEN_KEY]).toBe(token);

    // The Google redirect is told to come back through /auth/callback with next=/invite (no token in it).
    const authorize = await signInWithGoogle(page, invitee.email);
    const redirect = authorize.searchParams.get("redirect_to")!;
    expect(new URL(redirect).pathname).toBe("/auth/callback");
    expect(new URL(redirect).searchParams.get("next")).toBe("/invite");
    expect(authorize.toString()).not.toContain(token);

    // Back on /invite after the callback, the invitation resumes from sessionStorage.
    await expect(page.getByRole("heading", { level: 1, name: `Join ${LEE}` })).toBeVisible();
    await page.getByTestId("invite-accept").click();
    await expect(page).toHaveURL(new RegExp(`/household/${spaceId}$`));
    await expect(page.getByTestId("toast")).toContainText(`You joined ${LEE}.`);
    expect((await storage(page))[TOKEN_KEY]).toBeUndefined();
    await page.goto("/invite");
    await expect(page.getByRole("heading", { level: 1, name: `You joined ${LEE}` })).toBeVisible();

    for (const r of await requests.done()) {
      expect(decodeURIComponent(r.url)).not.toContain(token);
      if (r.fromInvite) expect(r.referer || undefined, `${r.method} ${r.url}`).toBeUndefined();
    }
    expect(await tokenLeaks(token)).toEqual([]);
  });

  test("if selecting the household fails after accept, the join still shows and the toast says what to do", async ({ page, context }, info) => {
    const { invitee } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await seed(invitee, { display_name: "Alex Lee" });
    const { token } = await seedInvitation({ space_id: spaceId, email: invitee.email });
    await context.clearCookies();
    await signInAs(context, invitee);
    await page.goto(`/invite#token=${token}`);
    await expect(page.getByRole("heading", { level: 1, name: `Join ${LEE}` })).toBeVisible();
    // The server action that selects the space is a POST to the page itself: make it fail.
    await page.route("**/invite", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
    await page.getByTestId("invite-accept").click();
    await expect(page).toHaveURL(new RegExp(`/household/${spaceId}$`));
    await expect(page.getByTestId("toast")).toContainText(`You joined ${LEE}. Choose it in the space switcher to make it your selected space.`);
    expect((await context.cookies()).find((c) => c.name === "hemfin-space")?.value).not.toBe(spaceId);
    expect((await storedInvitations(spaceId))[0].status).toBe("accepted");
    // The marker is stored, so a reload of /invite still shows the joined state.
    await page.unroute("**/invite");
    await page.goto("/invite");
    await expect(page.getByRole("heading", { level: 1, name: `You joined ${LEE}` })).toBeVisible();
  });

  test("signed out: the sign-in page keeps the token, shows none, and an old /sign-up link lands there", async ({ page, context }, info) => {
    const { invitee } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    const { token } = await seedInvitation({ space_id: spaceId, email: invitee.email });
    await context.clearCookies();
    await page.goto(`/invite#token=${token}`);
    await expect(page.getByTestId("invite-signed-out")).toBeVisible(); // the token is stored by now
    await expect(page.getByRole("link", { name: "Create an account" })).toHaveCount(0);
    await page.goto("/sign-up?next=%2Finvite");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Finvite$/);
    await expect(page.getByTestId("google-button")).toBeVisible();
    expect(await page.content()).not.toContain(token);
    expect((await storage(page))[TOKEN_KEY]).toBe(token);
  });

  test("wrong account: the same generic state as every other failure, and a way forward", async ({ page, context }, info) => {
    const { invitee, other } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await seed(other, { display_name: "Someone Else" });
    const wrong = await seedInvitation({ space_id: spaceId, email: invitee.email });
    const expired = await seedInvitation({ space_id: spaceId, email: other.email, status: "expired" });
    const revoked = await seedInvitation({ space_id: spaceId, email: `r.${other.email}`, status: "revoked" });
    const declined = await seedInvitation({ space_id: spaceId, email: `d.${other.email}`, status: "declined" });
    await context.clearCookies();
    await signInAs(context, other);

    const snapshots: string[] = [];
    const cases = [wrong.token, expired.token, revoked.token, declined.token, "A".repeat(43) /* unknown */];
    for (const token of cases) {
      await page.goto(`/invite#token=${token}`);
      const generic = page.getByTestId("invite-generic");
      await expect(page.getByRole("heading", { level: 1, name: GENERIC_TITLE })).toBeVisible();
      await expect(page.getByRole("main")).toContainText(GENERIC_BODY);
      await expect(generic).toContainText(GENERIC_PATH);
      snapshots.push(await page.getByRole("main").innerText());
    }
    // Word for word the same text, whatever the reason.
    expect(new Set(snapshots).size).toBe(1);
    // A missing token is the same state.
    await page.goto("/invite");
    await expect(page.getByRole("heading", { level: 1, name: GENERIC_TITLE })).toBeVisible();
    expect(await page.getByRole("main").innerText()).toBe(snapshots[0]);
    // A token in the query string is not a token: same state, and the query string is removed.
    await page.goto(`/invite?token=${wrong.token}`);
    await expect(page.getByRole("heading", { level: 1, name: GENERIC_TITLE })).toBeVisible();
    expect(new URL(page.url()).search).toBe("");

    // Way forward: sign out here, stay on the page, sign in with the invited address, accept.
    await page.goto(`/invite#token=${wrong.token}`);
    await expect(page.getByRole("heading", { level: 1, name: GENERIC_TITLE })).toBeVisible();
    await page.getByTestId("invite-sign-out").click();
    await expect(page.getByRole("heading", { level: 1, name: "Join a household" })).toBeVisible();
    await expect(page).toHaveURL(/\/invite$/);
    expect(Object.keys(await storage(page)).filter((k) => k.startsWith("hemfin-") && k !== TOKEN_KEY)).toEqual([]);
    await page.getByRole("link", { name: "Sign in with Google", exact: true }).click();
    await signInWithGoogle(page, invitee.email);
    await expect(page.getByRole("heading", { level: 1, name: `Join ${LEE}` })).toBeVisible();
  });

  test("signed out with no token: the conditional sentence matches the only action, Sign in", async ({ page, context }) => {
    await context.clearCookies();
    await page.goto("/invite");
    await expect(page.getByRole("heading", { level: 1, name: GENERIC_TITLE })).toBeVisible();
    await expect(page.getByTestId("invite-generic")).toContainText(GENERIC_PATH_SIGNED_OUT);
    await expect(page.getByRole("main")).not.toContainText("sign out");
    await expect(page.getByTestId("invite-sign-out")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  });

  test("opening another invitation link in the same tab takes the new token", async ({ page, context }, info) => {
    const { invitee } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await seed(invitee, { display_name: "Alex Lee" });
    const { token } = await seedInvitation({ space_id: spaceId, email: invitee.email });
    await context.clearCookies();
    await signInAs(context, invitee);
    await page.goto(`/invite#token=${"B".repeat(43)}`);
    await expect(page.getByRole("heading", { level: 1, name: GENERIC_TITLE })).toBeVisible();
    // Only the fragment changes, so the page is not reloaded.
    await page.goto(`/invite#token=${token}`);
    await expect(page.getByRole("heading", { level: 1, name: `Join ${LEE}` })).toBeVisible();
    expect(new URL(page.url()).hash).toBe("");
  });

  test("decline: confirm dialog focuses Cancel, then the declined state and the admin sees Declined", async ({ page, context }, info) => {
    const { invitee } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await seed(invitee, { display_name: "Alex Lee" });
    const { token } = await seedInvitation({ space_id: spaceId, email: invitee.email });
    await context.clearCookies();
    await signInAs(context, invitee);
    await page.goto(`/invite#token=${token}`);
    await page.getByTestId("invite-decline").click();
    const dialog = page.getByRole("alertdialog", { name: "Decline this invitation?" });
    await expect(dialog).toContainText(`${LEE} will not be joined. ${INVITER} can send another invitation.`);
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("heading", { level: 1, name: `Join ${LEE}` })).toBeVisible();

    await page.getByTestId("invite-decline").click();
    await page.getByTestId("invite-confirm-decline").click();
    const declined = page.getByRole("heading", { level: 1, name: "Invitation declined" });
    await expect(declined).toBeFocused();
    // The focused heading shows the focus ring (it is not outline: none).
    expect(await declined.evaluate((h) => getComputedStyle(h).outlineStyle)).not.toBe("none");
    expect(await declined.evaluate((h) => parseFloat(getComputedStyle(h).outlineWidth))).toBeGreaterThan(0);
    await expect(page.getByRole("main")).toContainText(`You did not join ${LEE}.`);
    expect((await storage(page))[TOKEN_KEY]).toBeUndefined();
    expect((await storedInvitations(spaceId))[0].status).toBe("declined");
    await page.getByRole("link", { name: "Go to dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("a server error is its own state with Try again, and a 401 returns to sign-in keeping the token", async ({ page, context }, info) => {
    const { invitee } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await seed(invitee, { display_name: "Alex Lee" });
    const { token } = await seedInvitation({ space_id: spaceId, email: invitee.email });
    await context.clearCookies();
    await signInAs(context, invitee);

    await invitationMode(invitee, { fail_invitee: 500 });
    await page.goto(`/invite#token=${token}`);
    await expect(page.getByRole("heading", { level: 1, name: "We could not check your invitation" })).toBeVisible();
    await expect(page.getByRole("main")).toContainText("HemFin is having trouble right now. Try again in a few minutes.");
    await invitationMode(invitee, { fail_invitee: null });
    await page.getByTestId("invite-retry").click();
    await expect(page.getByRole("heading", { level: 1, name: `Join ${LEE}` })).toBeVisible();

    // The network drops: the reason is given, it is not the generic state.
    await page.route("**/api/v1/invitations/accept", (route) => route.abort());
    await page.getByTestId("invite-accept").click();
    await expect(page.getByRole("main")).toContainText("We could not reach HemFin. Check your connection and try again.");
    await page.unroute("**/api/v1/invitations/accept");

    // The API rejects the session: back to sign-in with the banner, token still held, next without a token.
    await invitationMode(invitee, { fail_invitee: 401 });
    await page.getByTestId("invite-retry").click();
    await expect(page).toHaveURL(/\/sign-in\?next=%2Finvite&reason=session$/);
    await expect(page.getByText("Sign in again to continue.")).toBeVisible();
    expect((await storage(page))[TOKEN_KEY]).toBe(token);
    expect(page.url()).not.toContain(token);
  });

  test("sign-out clears the joined marker and the token, so the next user sees neither", async ({ page, context }, info) => {
    const { invitee } = cast(info);
    const { spaceId } = await setupAdmin(context, info);
    await seed(invitee, { display_name: "Alex Lee" });
    const { token } = await seedInvitation({ space_id: spaceId, email: invitee.email });
    await context.clearCookies();
    await signInAs(context, invitee);
    await page.goto(`/invite#token=${token}`);
    await page.getByTestId("invite-accept").click();
    await expect(page).toHaveURL(new RegExp(`/household/${spaceId}$`));
    expect(Object.keys(await storage(page)).some((k) => k.startsWith("hemfin-joined:"))).toBe(true);
    // A stray token as well (a second, unused invitation opened in this tab).
    await page.evaluate((t) => sessionStorage.setItem("hemfin-invite-token", t), token);

    await signOut(page);
    await expect(page).toHaveURL(/\/sign-in/);
    expect(Object.keys(await storage(page)).filter((k) => k.startsWith("hemfin-"))).toEqual([]);
  });

  test("before JavaScript: the server HTML is the checking state, with no token and no API call", async ({ page }) => {
    const token = "T".repeat(43);
    const urls: string[] = [];
    page.on("request", (r) => urls.push(r.url()));
    // Scripts never load, so the page stays as the server sent it.
    await page.route("**/_next/static/**", (route) => route.abort());
    const response = await page.goto(`/invite#token=${token}`);
    expect(response!.headers()["referrer-policy"]).toBe("no-referrer");
    expect(response!.headers()["cache-control"]).toBe("no-store");
    await expect(page.getByTestId("invite-checking")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Checking your invitation" })).toBeVisible();
    expect(urls.filter((u) => u.includes("/api/"))).toEqual([]);
    expect(urls.filter((u) => u.split("#")[0].includes(token))).toEqual([]);
    // The HTML the server sent has no token (the fragment never reaches it).
    expect((await response!.text()).includes(token)).toBe(false);
    // With scripts switched off entirely the page says what it needs.
    expect(await response!.text()).toContain("HemFin needs JavaScript on to open this invitation.");
  });

  for (const state of ["signed-out", "ready", "generic"] as const) {
    test(`layout: ${state} state has no horizontal scroll and 44 px targets`, async ({ page, context }, info) => {
      const { invitee } = cast(info);
      const { spaceId } = await setupAdmin(context, info);
      await seed(invitee, { display_name: "Alex Lee" });
      const { token } = await seedInvitation({ space_id: spaceId, email: invitee.email });
      await context.clearCookies();
      if (state !== "signed-out") await signInAs(context, invitee);
      await page.goto(state === "generic" ? "/invite" : `/invite#token=${token}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        state === "signed-out" ? "Join a household" : state === "ready" ? `Join ${LEE}` : GENERIC_TITLE,
      );
      await expectNoHorizontalScroll(page);
      await expectAllTapTargets(page.getByRole("main"));
    });
  }
});

// HEM-037 round 2.
test.describe("invitations: review round 1", () => {
  test("while more invitations are waiting, the list never says there are none pending", async ({ page, context }, info) => {
    const { spaceId } = await setupAdmin(context, info);
    const { admin } = cast(info);
    // The oldest is pending; the 21 newest are history, so the first page of 20 holds no pending invitation.
    await seedInvitation({ space_id: spaceId, email: `old.${admin.email}` });
    for (let i = 0; i < 21; i++) await seedInvitation({ space_id: spaceId, email: `r${String(i).padStart(2, "0")}.${admin.email}`, status: "revoked" });
    await page.goto(pendingUrl(spaceId));
    await expect(page.getByTestId("show-more")).toBeVisible();
    await expect(page.getByTestId("invitations-empty")).toHaveCount(0);
    await page.getByTestId("show-more").click();
    await expect(rowFor(page, `old.${admin.email}`)).toBeVisible();
    await expect(page.getByTestId("invitations-empty")).toHaveCount(0);
  });

  test("a long address wraps in full, and Resend and Revoke are 44 px and line up with the row text", async ({ page, context }, info) => {
    const { spaceId } = await setupAdmin(context, info);
    const long = `a-very-long-address-that-must-wrap-onto-more-than-one-line.${"x".repeat(30)}@example.test`;
    await seedInvitation({ space_id: spaceId, email: long });
    await page.goto(pendingUrl(spaceId));
    const row = rowFor(page, long);
    const email = row.getByTestId("invitation-email");
    await expect(email).toHaveText(long); // all of it is in the page, not cut with an ellipsis
    const e = (await email.boundingBox())!;
    const r = (await row.boundingBox())!;
    expect(e.x + e.width).toBeLessThanOrEqual(r.x + r.width + 1);
    for (const name of [/^Resend/, /^Revoke/]) {
      const b = (await row.getByRole("button", { name }).boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.width).toBeGreaterThanOrEqual(44);
    }
    // The first button's text starts where the email starts (its 12 px padding is pulled back).
    const first = (await row.getByRole("button", { name: /^Resend/ }).boundingBox())!;
    expect(Math.abs(first.x + 12 - e.x)).toBeLessThanOrEqual(2);
    await expectNoHorizontalScroll(page);
  });

  test("the role help follows the choice and names the rename right of an admin", async ({ page, context }, info) => {
    const { spaceId } = await setupAdmin(context, info);
    await page.goto(householdUrl(spaceId));
    await openInvite(page);
    const help = inviteDialog(page).locator("#invite-role-help");
    await expect(help).toHaveText("Reads and writes shared records.");
    await inviteDialog(page).getByLabel("Role").selectOption("admin");
    await expect(help).toContainText("rename the household");
    await expect(help).toContainText("invite people");
  });
});
