import { expect, test, type BrowserContext, type Locator, type Page, type TestInfo } from "@playwright/test";
import {
  failLists,
  removeFromHousehold,
  seed,
  seedInvitation,
  seedHouseholds,
  signInAs,
  storedSpace,
  uniqueUser,
  type SeedHousehold,
} from "./support/auth";
import { signOut } from "./support/ui";

// HEM-015: households, members, settings and the space switcher, against the mock backend
// (tests/support/mock-backend.mjs). Each test signs in as its own user and seeds its own
// households, so parallel tests never share state.

async function expectNoHorizontalScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

async function expectTapTarget(el: Locator, what: string) {
  const box = await el.boundingBox();
  expect(box, `${what} is visible`).not.toBeNull();
  expect(box!.height, `${what} height`).toBeGreaterThanOrEqual(44);
  expect(box!.width, `${what} width`).toBeGreaterThanOrEqual(44);
}

/** Every visible link, button and form control inside `scope` is at least 44 px tall. */
async function expectAllTapTargets(scope: Locator) {
  const targets = await scope.locator("a[href], button, input:not([type=hidden]), select").all();
  for (const t of targets) {
    if (!(await t.isVisible())) continue;
    const box = await t.boundingBox();
    const label = (await t.innerText().catch(() => "")) || (await t.getAttribute("aria-label")) || "control";
    expect(box!.height, `"${label.slice(0, 40)}" height`).toBeGreaterThanOrEqual(44);
  }
}

/** The per-test cast: the signed-in user plus two other members, with emails no other test uses. */
function cast(info: TestInfo) {
  const me = uniqueUser(info);
  const base = me.email.replace("@example.test", "");
  return {
    me,
    jordan: { email: `jordan.${base}@example.test`, display_name: "Jordan Kim" },
    sam: { email: `sam.${base}@example.test`, display_name: "Sam Lee" },
  };
}

/** Signs in as the test's own user (called Alex Lee) with the given households. */
async function setup(context: BrowserContext, info: TestInfo, households: SeedHousehold[], displayName = "Alex Lee") {
  const { me, jordan, sam } = cast(info);
  await seed(me, { display_name: displayName });
  const seeded = await seedHouseholds(me, households);
  await signInAs(context, me);
  return { me, jordan, sam, ids: seeded.ids, personalId: seeded.personal_id };
}

const LEE = "The Lee family";

test.describe("household list", () => {
  test("a new user sees the empty state, with one way to create a household", async ({ page, context }, info) => {
    await setup(context, info, []);
    await page.goto("/household");
    await expect(page.getByRole("heading", { level: 1, name: "Household" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Share with your family" })).toBeVisible();
    await expect(page.getByRole("main")).toContainText("They see only what you share.");
    // No space is active on this list, so no space badge in the page header.
    await expect(page.locator("[data-slot=page-header] [data-space]")).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    // The empty state's action (a link styled as a button) is the only one: there is no header button.
    await expect(page.getByRole("main").getByRole("link", { name: "Create a household" })).toHaveCount(1);
    await page.getByRole("main").getByRole("link", { name: "Create a household" }).click();
    await expect(page).toHaveURL(/\/household\/new$/);
  });

  test("rows: Personal, then households by name with member count and role; each row is one link", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [
      { name: LEE, role: "owner", members: [jordan_(info), sam_(info)], extra_members: 1 },
      { name: "Lee cousins", role: "member", members: [jordan_(info)] },
    ]);
    await page.goto("/household");
    const list = page.getByTestId("household-list");
    await expect(page.locator("main table")).toHaveCount(0);
    // Personal first: a tap makes it the active space and opens its Overview.
    await expect(list.getByTestId("personal-row")).toContainText("Personal");
    const rows = list.getByTestId("household-row");
    await expect(rows).toHaveCount(2);
    // Sorted by name: "Lee cousins" before "The Lee family".
    await expect(rows.nth(0).getByRole("link")).toHaveAccessibleName("Lee cousins, 2 members, Member");
    await expect(rows.nth(1).getByRole("link")).toHaveAccessibleName(`${LEE}, 4 members, Owner`);
    await expect(rows.nth(0)).toContainText("2 members · Member");
    await expect(rows.nth(1)).toContainText("4 members · Owner");
    // The rows are 56 px tall at least (minimal-ui.md 9.5).
    for (const row of await list.getByRole("listitem").all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    await expectNoHorizontalScroll(page);
    await rows.nth(1).getByRole("link").click();
    // The household page itself, not the old members tab.
    await expect(page).toHaveURL(new RegExp(`/household/${ids[0]}$`));
    await expect(page.getByRole("heading", { level: 1, name: LEE })).toBeVisible();
  });

  test("the Personal row opens the personal Overview and makes Personal the active space", async ({ page, context }, info) => {
    const { ids, personalId } = await setup(context, info, [{ name: LEE, role: "owner" }]);
    await context.addCookies([{ name: "hemfin-space", value: ids[0], url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
    await page.goto("/household");
    await page.getByTestId("personal-row").getByRole("button").click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "hemfin-space")?.value).toBe(personalId);
    await expect(page.locator("header[data-space]").first()).toHaveAttribute("data-space", "personal");
  });

  test("a load error shows a message with Retry, and Retry loads the list", async ({ page, context }, info) => {
    const { me } = await setup(context, info, [{ name: LEE }]);
    await failLists(me, { spaces: true });
    await page.goto("/household");
    const error = page.getByTestId("list-error");
    await expect(error).toContainText("We could not load your households just now.");
    await failLists(me, { spaces: false });
    await error.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByTestId("household-list")).toBeVisible();
    await expect(page.getByTestId("list-error")).toHaveCount(0);
  });
});

test.describe("household redirects", () => {
  test("/members goes to the household page, once, with no loop", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info)] }]);
    const hops: string[] = [];
    page.on("response", (r) => {
      if (r.request().resourceType() === "document" && r.status() >= 300 && r.status() < 400) hops.push(`${r.status()} ${new URL(r.url()).pathname}`);
    });
    await page.goto(`/household/${ids[0]}/members`);
    await expect(page).toHaveURL(new RegExp(`/household/${ids[0]}$`));
    await expect(page.getByRole("heading", { level: 2, name: "Members (2)" })).toBeVisible();
    // One permanent redirect, and the page it lands on does not redirect again.
    expect(hops).toEqual([`308 /household/${ids[0]}/members`]);
    // A reload of the landing page stays on it.
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`/household/${ids[0]}$`));
    await expect(page.getByRole("heading", { level: 2, name: "Members (2)" })).toBeVisible();
  });

  test("/invitations goes to the household page with the pending disclosure open", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info)] }]);
    await seedInvitation({ space_id: ids[0], email: `taylor.${cast(info).me.email}` });
    const hops: string[] = [];
    page.on("response", (r) => {
      if (r.request().resourceType() === "document" && r.status() >= 300 && r.status() < 400) hops.push(`${r.status()} ${new URL(r.url()).pathname}`);
    });
    await page.goto(`/household/${ids[0]}/invitations`);
    await expect(page).toHaveURL(new RegExp(`/household/${ids[0]}#pending$`));
    expect(hops).toEqual([`308 /household/${ids[0]}/invitations`]);
    const pending = page.getByRole("button", { name: /^Pending invitations/ });
    await expect(pending).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("invitation-row")).toHaveCount(1);
    // No tabs are left: the section navigation is gone.
    await expect(page.getByRole("navigation", { name: "Household sections" })).toHaveCount(0);
  });

  test("a household that is not yours is the same not-found screen from either old address", async ({ page, context }, info) => {
    await setup(context, info, []);
    for (const tail of ["members", "invitations"]) {
      await page.goto(`/household/11111111-1111-4111-8111-111111111111/${tail}`);
      await expect(page.getByTestId("household-not-found")).toBeVisible();
    }
  });
});

// Small builders so the seeded cast reads the same in every test.
function jordan_(info: TestInfo): NonNullable<SeedHousehold["members"]>[number] {
  return { ...cast(info).jordan, role: "admin" };
}
function sam_(info: TestInfo): NonNullable<SeedHousehold["members"]>[number] {
  return { ...cast(info).sam, role: "member" };
}

test.describe("create a household", () => {
  test("creates it, makes it the selected space and opens its members", async ({ page, context }, info) => {
    await setup(context, info, []);
    await page.goto("/household/new");
    await expect(page.getByRole("heading", { level: 1, name: "Create a household" })).toBeVisible();
    const submit = page.getByTestId("create-household");
    await expect(submit).toBeEnabled();
    await page.locator("#name").fill(`  ${LEE}  `);
    await submit.click();

    await expect(page).toHaveURL(/\/household\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: LEE })).toBeVisible();
    await expect(page.getByTestId("toast")).toHaveText(/Household created\./);
    // The creator is the owner, alone: the "Invite your family" card shows.
    await expect(page.getByTestId("only-owner")).toContainText("Only you are here for now");
    // D5: the new household is the selected space, in the shell and in the cookie.
    await expect(page.getByRole("button", { name: `Active space: ${LEE}. Switch space.` })).toBeVisible();
    await expect(page.locator("header[data-space]").first()).toHaveAttribute("data-space", "household");
    const id = /household\/([0-9a-f-]{36})(?:\/|$)/.exec(page.url())![1];
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "hemfin-space")?.value).toBe(id);
    await expect.poll(async () => (await storedSpace(id)).name).toBe(LEE);
  });

  test("validates the name on blur and on submit, and counts characters from 60", async ({ page, context }, info) => {
    await setup(context, info, []);
    await page.goto("/household/new");
    const input = page.locator("#name");
    await expect(page.getByTestId("create-household")).toBeEnabled();

    await input.fill("   ");
    await input.blur();
    await expect(page.getByText("Enter a name for the household.")).toBeVisible();
    await expect(input).toHaveAttribute("aria-invalid", "true");

    await input.fill("x".repeat(59));
    await expect(page.getByTestId("name-counter")).toHaveCount(0);
    await input.fill("x".repeat(61));
    await expect(page.getByTestId("name-counter")).toHaveText("61 of 80 used");
    await input.fill("x".repeat(81));
    await input.press("Enter"); // submits from the keyboard, without a blur first
    await expect(page.getByText("Use at most 80 characters.")).toBeVisible();
    await expect(input).toBeFocused(); // focus moves to the invalid field
    await expect(page).toHaveURL(/\/household\/new$/);
  });

  test("one tap on Create: an invalid name shows the error and focuses the field, a valid name submits (Safari blurs on tap)", async ({ page, context }, info) => {
    test.skip(!info.project.use.hasTouch, "taps need a touch project (the phone project runs WebKit)");
    await setup(context, info, []);
    await page.goto("/household/new");
    const submit = page.getByTestId("create-household");
    await expect(submit).toBeEnabled();
    const input = page.locator("#name");

    // Invalid name, field focused (so the tap blurs it): one tap is enough.
    await input.tap();
    await input.fill("x".repeat(81));
    const before = await submit.boundingBox(); // after the character counter has appeared
    await submit.tap();
    await expect(page.getByText("Use at most 80 characters.")).toBeVisible();
    await expect(input).toBeFocused();
    await expect(page).toHaveURL(/\/household\/new$/);
    // The button did not move because a message appeared.
    expect((await submit.boundingBox())!.y).toBe(before!.y);

    // A valid name: the same single tap submits.
    await input.fill(LEE);
    await expect(page.getByText("Use at most 80 characters.")).toBeHidden();
    await input.tap();
    await submit.tap();
    await expect(page).toHaveURL(/\/household\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: LEE })).toBeVisible();
  });

  test("a blur message does not move the Create button", async ({ page, context }, info) => {
    await setup(context, info, []);
    await page.goto("/household/new");
    const submit = page.getByTestId("create-household");
    await expect(submit).toBeEnabled();
    const before = (await submit.boundingBox())!.y;
    const input = page.locator("#name");
    await input.fill("   ");
    await input.blur();
    await expect(page.getByText("Enter a name for the household.")).toBeVisible();
    expect((await submit.boundingBox())!.y).toBe(before);
  });

  test("shows the household limit and keeps what was typed", async ({ page, context }, info) => {
    await setup(
      context,
      info,
      Array.from({ length: 10 }, (_, i) => ({ name: `Owned ${i + 1}`, role: "owner" as const })),
    );
    await page.goto("/household/new");
    await page.locator("#name").fill("One too many");
    await page.getByTestId("create-household").click();
    await expect(page.locator("#create-form-message")).toContainText(
      "You can own up to 10 households. Transfer or delete one to create another.",
    );
    await expect(page.locator("#name")).toHaveValue("One too many");
    await expect(page).toHaveURL(/\/household\/new$/);
  });

  test("fits the viewport and every control is at least 44 px", async ({ page, context }, info) => {
    await setup(context, info, []);
    await page.goto("/household/new");
    await expect(page.getByTestId("create-household")).toBeEnabled();
    await expectNoHorizontalScroll(page);
    await expectAllTapTargets(page.getByRole("main"));
  });
});

/** Opens a member's row menu (the "..." button) and picks an item. */
async function pickMemberAction(page: Page, name: string, item: "Change role" | "Remove from household") {
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

test.describe("members", () => {
  test("an owner sees every member, the roles, and a row menu on admins and members only", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info), sam_(info)] }]);
    await page.goto(`/household/${ids[0]}`);
    await expect(page.getByRole("heading", { level: 1, name: LEE })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Members (3)" })).toBeVisible();
    // The badge says the space, and the privacy line is under the title.
    await expect(page.locator("[data-slot=page-header] [data-space=household]")).toContainText("Household");
    await expect(page.locator("[data-slot=page-header]")).toContainText("Members see only what you share.");
    // One page: no section tabs. Settings is a link at the end.
    await expect(page.getByRole("navigation", { name: "Household sections" })).toHaveCount(0);
    await expect(page.getByTestId("household-settings-link")).toHaveAttribute("href", `/household/${ids[0]}/settings`);
    const rows = page.getByTestId("member-row");
    await expect(rows).toHaveCount(3);
    // The owner's own row has no menu; admins and members have one.
    await expect(page.getByRole("button", { name: "Actions for Alex Lee" })).toHaveCount(0);
    for (const name of ["Jordan Kim", "Sam Lee"]) await expect(page.getByRole("button", { name: `Actions for ${name}` })).toBeVisible();
    // The role is in each row, with its icon and word, and "(you)" marks the viewer's own row.
    await expect(rows.filter({ hasText: "Alex Lee" }).locator("[data-slot=role-badge]")).toHaveAttribute("data-role", "owner");
    await expect(rows.filter({ hasText: "Jordan Kim" }).locator("[data-slot=role-badge]")).toHaveAttribute("data-role", "admin");
    await expect(rows.filter({ hasText: "(you)" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "(you)" })).toContainText("Alex Lee");
    // The menu offers Change role and Remove from household for an admin or a member.
    await page.getByRole("button", { name: "Actions for Sam Lee" }).click();
    await expect(page.getByRole("menuitem")).toHaveText(["Change role", "Remove from household"]);
    await page.keyboard.press("Escape");
    await expectNoHorizontalScroll(page);
    await expectAllTapTargets(page.getByRole("main"));
  });

  test("members are a row list at every width: no table, rows of 56 px, one 672 px column", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info)] }]);
    await page.goto(`/household/${ids[0]}`);
    await expect(page.getByRole("heading", { name: "Members (2)" })).toBeVisible();
    await expect(page.locator("main table")).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Members" })).toBeVisible();
    const rows = page.getByTestId("member-row");
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    await expect(rows.filter({ hasText: "Jordan Kim" })).toContainText(/Joined \d{1,2} \S+ \d{4}/);
    expect((await page.getByTestId("household-page").boundingBox())!.width).toBeLessThanOrEqual(672);
  });

  test("an owner changes a role, sees the message, and the API stored it", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info), sam_(info)] }]);
    await page.goto(`/household/${ids[0]}`);
    await pickMemberAction(page, "Sam Lee", "Change role");
    const dialog = page.getByRole("dialog", { name: "Change role for Sam Lee" });
    await expect(dialog.getByRole("radio", { name: /Member/ })).toBeChecked();
    await expect(dialog.getByRole("radio", { name: /Member/ })).toBeFocused();
    const save = dialog.getByRole("button", { name: "Save role" });
    await expect(save).toBeDisabled(); // nothing changed yet
    await dialog.getByRole("radio", { name: /Admin/ }).check();
    await save.click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("#members-message")).toHaveText("Role updated for Sam Lee.");
    await expect(page.getByRole("heading", { name: "Members (3)" })).toBeFocused(); // focus goes to the section heading
    await expect.poll(async () => (await storedSpace(ids[0])).members.find((m) => m.email.startsWith("sam."))?.role).toBe("admin");
    // The row updates after the refresh (the owner can still manage Sam).
    await expect(page.getByRole("button", { name: "Actions for Sam Lee" })).toBeVisible();
    await expect(page.getByTestId("member-row").filter({ hasText: "Sam Lee" }).locator("[data-slot=role-badge]")).toHaveAttribute("data-role", "admin");
  });

  test("an owner removes a member after a confirmation that starts on Cancel", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info), sam_(info)] }]);
    await page.goto(`/household/${ids[0]}`);
    const trigger = page.getByRole("button", { name: "Actions for Sam Lee" });
    await pickMemberAction(page, "Sam Lee", "Remove from household");
    const dialog = page.getByRole("alertdialog", { name: "Remove Sam Lee?" });
    await expect(dialog).toContainText(`Sam Lee loses access to the shared records of ${LEE}. They keep their personal space.`);
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    // Escape cancels and returns focus to the menu button that opened it.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect((await storedSpace(ids[0])).members).toHaveLength(3);

    await pickMemberAction(page, "Sam Lee", "Remove from household");
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove member" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.locator("#members-message")).toHaveText(`Sam Lee was removed from ${LEE}.`);
    await expect(page.getByRole("heading", { name: "Members (2)" })).toBeFocused();
    await expect(page.getByRole("button", { name: "Actions for Sam Lee" })).toHaveCount(0);
    expect((await storedSpace(ids[0])).members.map((m) => m.email.split(".")[0])).not.toContain("sam");
  });

  test("an owner transfers ownership and becomes an admin", async ({ page, context }, info) => {
    const { ids, me } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info)] }]);
    await page.goto(`/household/${ids[0]}`);
    await pickMemberAction(page, "Jordan Kim", "Change role");
    await page.getByRole("dialog").getByRole("button", { name: "Transfer ownership" }).click();
    const alert = page.getByRole("alertdialog", { name: "Make Jordan Kim the owner?" });
    await expect(alert).toContainText("Jordan Kim becomes the only owner.");
    await expect(alert.getByRole("button", { name: "Cancel" })).toBeFocused();
    await alert.getByRole("button", { name: "Transfer ownership" }).click();
    await expect(page.locator("#members-message")).toHaveText("Jordan Kim is now the owner. You are an admin.");
    const stored = await storedSpace(ids[0]);
    expect(stored.members.find((m) => m.email === me.email)?.role).toBe("admin");
    expect(stored.members.find((m) => m.email.startsWith("jordan."))?.role).toBe("owner");
    // The viewer is an admin now: no menu on Jordan (the owner).
    await expect(page.getByRole("button", { name: "Actions for Jordan Kim" })).toHaveCount(0);
  });

  test("an admin removes members only: no role changes, no menu on the owner or other admins", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [
      { name: LEE, role: "admin", members: [{ email: `owner.${cast(info).me.email}`, display_name: "Casey Owner", role: "owner" }, jordan_(info), sam_(info)] },
    ]);
    await page.goto(`/household/${ids[0]}`);
    await expect(page.getByRole("heading", { name: "Members (4)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Actions for Sam Lee" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Actions for Casey Owner" })).toHaveCount(0); // the owner
    await expect(page.getByRole("button", { name: "Actions for Jordan Kim" })).toHaveCount(0); // another admin
    await expect(page.getByRole("button", { name: "Actions for Alex Lee" })).toHaveCount(0); // themselves
    // An admin can invite, so the invite button and the pending disclosure are there.
    await expect(page.getByRole("button", { name: "Invite someone" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Pending invitations/ })).toBeVisible();
    await page.getByRole("button", { name: "Actions for Sam Lee" }).click();
    await expect(page.getByRole("menuitem")).toHaveText(["Remove from household"]); // no Change role
    await page.getByRole("menuitem", { name: "Remove from household" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove member" }).click();
    await expect(page.locator("#members-message")).toHaveText(`Sam Lee was removed from ${LEE}.`);
  });

  test("a member sees no menus, no invite button and no pending list; /invitations leads to the page", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [
      { name: LEE, role: "member", members: [{ email: `owner.${cast(info).me.email}`, display_name: "Casey Owner", role: "owner" }, jordan_(info)] },
    ]);
    await page.goto(`/household/${ids[0]}`);
    await expect(page.getByRole("heading", { name: "Members (3)" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Actions for/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Invite someone" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Pending invitations/ })).toHaveCount(0);
    await expect(page.getByTestId("household-settings-link")).toBeVisible();
    await page.goto(`/household/${ids[0]}/invitations`);
    await expect(page).toHaveURL(new RegExp(`/household/${ids[0]}(#pending)?$`));
    await expect(page.getByRole("heading", { name: "Members (3)" })).toBeVisible();
  });

  test("alone in a household, the empty state has the one Invite someone button, and it opens the dialog", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner" }]);
    await page.goto(`/household/${ids[0]}`);
    const empty = page.getByTestId("only-owner");
    await expect(empty).toContainText("Only you are here for now");
    await expect(empty).toContainText("Invite a partner or family member by email. They see only what you share.");
    // One primary: the page-level button is not shown while the empty state has it.
    await expect(page.getByRole("button", { name: "Invite someone" })).toHaveCount(1);
    await empty.getByRole("button", { name: "Invite someone" }).click();
    await expect(page.getByRole("dialog", { name: "Invite someone" })).toBeVisible();
    await expect(page.locator("#invite-email")).toBeVisible();
  });

  test("a refusal from the API shows its message in the dialog and keeps it open", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info), sam_(info)] }]);
    await page.goto(`/household/${ids[0]}`);
    await expect(page.getByRole("button", { name: "Actions for Sam Lee" })).toBeEnabled();
    // Sam is removed elsewhere while this page is open.
    await removeFromHousehold(cast(info).sam, ids[0]);
    await pickMemberAction(page, "Sam Lee", "Remove from household");
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove member" }).click();
    await expect(page.getByRole("alertdialog")).toContainText("Member not found.");
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  });

  test("a load error keeps the header and offers Retry", async ({ page, context }, info) => {
    const { ids, me } = await setup(context, info, [{ name: LEE, role: "owner" }]);
    await failLists(me, { members: true });
    await page.goto(`/household/${ids[0]}`);
    await expect(page.getByTestId("members-error")).toContainText("We could not load members just now.");
    await expect(page.getByRole("heading", { level: 1, name: LEE })).toBeVisible();
    await failLists(me, { members: false });
    await page.getByTestId("members-error").getByRole("button", { name: "Retry" }).click();
    await expect(page.getByRole("heading", { name: "Members (1)" })).toBeVisible();
  });

  test("long names and emails wrap without horizontal scroll", async ({ page, context }, info) => {
    const longName = "The extended Lee-Kim-Rodriguez-Papadopoulos family household of Utrecht and surroundings";
    const longEmail = `a.very.long.address.that.keeps.going.${"x".repeat(30)}@subdomain.example.test`;
    const { ids } = await setup(context, info, [
      { name: longName, role: "owner", members: [{ email: longEmail, display_name: "Alexandra Constantina Papadopoulos-Lee", role: "admin" }] },
    ]);
    await page.goto(`/household/${ids[0]}`);
    await expect(page.getByRole("heading", { level: 1, name: longName })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await page.goto("/household");
    await expect(page.getByTestId("household-list").getByRole("link")).toHaveCount(1);
    await expectNoHorizontalScroll(page);
    await page.goto(`/household/${ids[0]}/settings`);
    await expect(page.getByTestId("rename-form")).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test("settings is reached from the link, and its header leads back to the household", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info)] }]);
    await page.goto(`/household/${ids[0]}`);
    await page.getByTestId("household-settings-link").click();
    await expect(page).toHaveURL(new RegExp(`/household/${ids[0]}/settings$`));
    await expect(page.getByRole("heading", { level: 1, name: LEE })).toBeVisible();
    await expect(page.getByTestId("rename-form")).toBeVisible();
    if (info.project.name === "phone") {
      await page.getByRole("link", { name: "Household", exact: true }).first().click();
      await expect(page).toHaveURL(new RegExp(`/household/${ids[0]}$`));
    }
  });
});

test.describe("settings", () => {
  test("an owner renames the household; the name changes everywhere", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info)] }]);
    await page.goto(`/household/${ids[0]}/settings`);
    const save = page.getByTestId("save-name");
    await expect(page.locator("#household-name")).toHaveValue(LEE);
    await expect(save).toBeDisabled(); // nothing changed yet
    await page.locator("#household-name").fill("Lee-Kim household");
    await expect(save).toBeEnabled();
    await save.click();
    await expect(page.locator("#rename-message")).toHaveText("Household name saved.");
    await expect(page.getByRole("heading", { level: 1, name: "Lee-Kim household" })).toBeVisible();
    await expect(save).toBeDisabled();
    expect((await storedSpace(ids[0])).name).toBe("Lee-Kim household");
    // The shell's space list refreshed: the switcher knows the new name.
    await page.getByRole("button", { name: /^Active space/ }).click();
    await expect(page.getByRole("menuitemradio", { name: /Lee-Kim household/ })).toBeVisible();
  });

  test("rename validates the name", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "admin" }]);
    await page.goto(`/household/${ids[0]}/settings`);
    const input = page.locator("#household-name");
    await input.fill("");
    await input.blur();
    await expect(page.getByText("Enter a name for the household.")).toBeVisible();
    await input.fill("x".repeat(81));
    await expect(page.getByTestId("save-name")).toBeEnabled();
    await page.getByTestId("save-name").click();
    await expect(page.getByText("Use at most 80 characters.")).toBeVisible();
    expect((await storedSpace(ids[0])).name).toBe(LEE);
  });

  test("one tap on Save changes: an invalid name shows the error without moving the button, a valid name saves", async ({ page, context }, info) => {
    test.skip(!info.project.use.hasTouch, "taps need a touch project (the phone project runs WebKit)");
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner" }]);
    await page.goto(`/household/${ids[0]}/settings`);
    const input = page.locator("#household-name");
    const save = page.getByTestId("save-name");
    await expect(input).toBeVisible();
    await input.tap();
    await input.fill("x".repeat(81));
    await expect(save).toBeEnabled();
    const before = (await save.boundingBox())!.y;
    await save.tap();
    await expect(page.getByText("Use at most 80 characters.")).toBeVisible();
    await expect(input).toBeFocused();
    expect((await save.boundingBox())!.y).toBe(before);
    await input.fill("Lee-Kim household");
    await input.tap();
    await save.tap();
    await expect(page.locator("#rename-message")).toHaveText("Household name saved.");
  });

  test("an admin can rename and leave, and sees no Delete card", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "admin", members: [{ email: `owner.${cast(info).me.email}`, role: "owner" }] }]);
    await page.goto(`/household/${ids[0]}/settings`);
    await expect(page.getByTestId("rename-form")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Delete household" })).toHaveCount(0);
    await expect(page.getByTestId("leave-household")).toBeEnabled();
  });

  test("a member sees the name read-only with a note, and can leave", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "member", members: [{ email: `owner.${cast(info).me.email}`, role: "owner" }] }]);
    await page.goto(`/household/${ids[0]}/settings`);
    await expect(page.getByTestId("readonly-name")).toHaveText(LEE);
    await expect(page.getByText("Only owners and admins can rename the household.")).toBeVisible();
    await expect(page.getByTestId("rename-form")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Delete household" })).toHaveCount(0);
    await expect(page.getByTestId("leave-household")).toBeEnabled();
  });

  test("an owner cannot leave: the button is disabled, explained, and links to Members", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info)] }]);
    await page.goto(`/household/${ids[0]}/settings`);
    const leave = page.getByTestId("leave-household");
    await expect(leave).toBeDisabled();
    await expect(leave).toHaveAccessibleDescription("You are the owner. Transfer ownership to another member before you leave.");
    await page.getByRole("link", { name: "Go to members to transfer ownership" }).click();
    await expect(page).toHaveURL(new RegExp(`/household/${ids[0]}$`));
  });

  test("leaving: confirm, go to the list with a message, and the personal space is selected again", async ({ page, context }, info) => {
    const { ids, personalId } = await setup(context, info, [
      { name: LEE, role: "member", members: [{ email: `owner.${cast(info).me.email}`, role: "owner" }] },
    ]);
    // Select the household first, so leaving it has to fall back to the personal space.
    await page.goto("/dashboard");
    await page.getByRole("button", { name: /^Active space/ }).click();
    await page.getByRole("menuitemradio", { name: new RegExp(LEE) }).click();
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "hemfin-space")?.value).toBe(ids[0]);
    await expect(page.locator("[data-space-sync]")).toHaveAttribute("data-space-sync", "idle");
    await page.goto(`/household/${ids[0]}/settings`);
    await page.getByTestId("leave-household").click();
    const dialog = page.getByRole("alertdialog", { name: `Leave ${LEE}?` });
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await dialog.getByRole("button", { name: "Leave household" }).click();

    await expect(page).toHaveURL(/\/household$/);
    await expect(page.locator("#flash-message")).toHaveText(`You left ${LEE}.`);
    await expect(page.getByRole("heading", { name: "Share with your family" })).toBeVisible();
    await expect(page.locator("header[data-space]").first()).toHaveAttribute("data-space", "personal");
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "hemfin-space")?.value).toBe(personalId);
    // Leaving on purpose is not "lost access": no toast about it.
    await expect(page.getByTestId("toast")).toHaveCount(0);
    expect((await storedSpace(ids[0])).members.map((m) => m.email)).not.toContain(cast(info).me.email);
  });

  test("deleting asks for the exact name, then removes the household", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info)] }]);
    await page.goto(`/household/${ids[0]}/settings`);
    await page.getByTestId("delete-household").click();
    const dialog = page.getByRole("alertdialog", { name: `Delete ${LEE}?` });
    const input = dialog.getByLabel(`Type ${LEE} to confirm`);
    const confirm = dialog.getByRole("button", { name: "Delete household" });
    await expect(input).toBeFocused();
    await expect(confirm).toBeDisabled();
    await input.fill("the lee family"); // case matters
    await input.blur();
    await expect(dialog.getByText("The name does not match. Type it exactly as shown above.")).toBeVisible();
    await expect(confirm).toBeDisabled();
    await input.fill(`  ${LEE} `); // trimmed
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(page).toHaveURL(/\/household$/);
    await expect(page.locator("#flash-message")).toHaveText(`${LEE} was deleted.`);
    expect(await storedSpace(ids[0]).catch(() => null)).toBeNull();
  });

  test("fits every viewport with 44 px controls", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info)] }]);
    await page.goto(`/household/${ids[0]}/settings`);
    await expect(page.getByTestId("save-name")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectAllTapTargets(page.getByRole("main"));
    await page.getByTestId("delete-household").click();
    await expectAllTapTargets(page.getByRole("alertdialog"));
  });
});

test.describe("household not found", () => {
  test("a missing household, someone else's household and a personal space id show the same screen", async ({ page, context }, info) => {
    const { personalId } = await setup(context, info, [{ name: LEE }]);
    // A household of another user, which this user is not in.
    const other = { email: `other-${uniqueUser(info).email}` };
    const theirs = await seedHouseholds(other, [{ name: "Not yours" }]);
    for (const id of ["00000000-0000-4000-8000-000000000000", theirs.ids[0], personalId, "not-a-uuid"]) {
      for (const section of ["members", "invitations", "settings"]) {
        await page.goto(`/household/${id}/${section}`);
        const nf = page.getByTestId("household-not-found");
        await expect(nf.getByRole("heading", { level: 1, name: "We could not find that household" })).toBeVisible();
        await expect(nf).toContainText("Check the link, or choose a household from your list.");
        await expect(page.locator("main [data-space]")).toHaveCount(0); // no space badge
        // The normal shell is still there.
        await expect(page.getByRole("button", { name: /^Active space/ })).toBeVisible();
      }
    }
    await expectNoHorizontalScroll(page);
    await page.getByRole("main").getByRole("link", { name: "Go to households" }).click();
    await expect(page).toHaveURL(/\/household$/);
  });
});

test.describe("space switcher", () => {
  async function openSwitcher(page: Page) {
    const trigger = page.getByRole("button", { name: /^Active space/ });
    await expect(trigger).toBeEnabled();
    await trigger.click();
    return { trigger, menu: page.getByRole("menu", { name: "Spaces" }) };
  }

  test("lists Personal first, then households by name, with roles, a heading row and two footer links", async ({ page, context }, info) => {
    await setup(context, info, [
      { name: "Zed house", role: "member" },
      { name: LEE, role: "owner" },
      { name: "Lee cousins", role: "admin" },
    ]);
    await page.goto("/dashboard");
    const { menu } = await openSwitcher(page);
    const rows = menu.getByRole("menuitemradio");
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText("Personal");
    await expect(rows.nth(0)).toContainText("Only you");
    await expect(rows.nth(1)).toContainText("Lee cousins");
    await expect(rows.nth(1)).toContainText("Admin");
    await expect(rows.nth(2)).toContainText(LEE);
    await expect(rows.nth(3)).toContainText("Zed house");
    await expect(rows.nth(0)).toHaveAttribute("aria-checked", "true");
    await expect(rows.nth(1)).toHaveAttribute("aria-checked", "false");
    // Heading row: the active space's badge. Two footer links.
    await expect(page.getByTestId("space-switcher-popup").locator("[data-space=personal]")).toContainText("Personal");
    await expect(page.getByRole("menuitem", { name: "Manage households" })).toHaveAttribute("href", "/household");
    await expect(page.getByRole("menuitem", { name: "Create a household" })).toHaveAttribute("href", "/household/new");
    for (const link of await page.getByTestId("space-switcher-popup").getByRole("menuitem").all()) await expectTapTarget(link, "footer link");
    for (const row of await rows.all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expectNoHorizontalScroll(page);
  });

  test("keyboard: focus starts on the active row, arrows wrap, Home and End jump, Enter selects and returns focus", async ({ page, context }, info) => {
    await setup(context, info, [{ name: LEE, role: "owner" }, { name: "Lee cousins", role: "member" }]);
    await page.goto("/dashboard");
    const { trigger, menu } = await openSwitcher(page);
    const rows = menu.getByRole("menuitemradio");
    await expect(rows.nth(0)).toBeFocused(); // Personal is active
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(1)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(2)).toBeFocused();
    const manage = menu.getByRole("menuitem", { name: "Manage households" });
    const create = menu.getByRole("menuitem", { name: "Create a household" });
    await page.keyboard.press("ArrowDown");
    await expect(manage).toBeFocused(); // the footer links follow the rows
    await page.keyboard.press("ArrowDown");
    await expect(create).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(0)).toBeFocused(); // wraps
    await page.keyboard.press("ArrowUp");
    await expect(create).toBeFocused(); // wraps back
    await page.keyboard.press("Home");
    await expect(rows.nth(0)).toBeFocused();
    await page.keyboard.press("End");
    await expect(create).toBeFocused();
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowDown"); // "Lee cousins"
    await page.keyboard.press("Enter");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(page.getByRole("button", { name: "Active space: Lee cousins. Switch space." })).toBeVisible();
    await expect(page.locator("header[data-space]").first()).toHaveAttribute("data-space", "household");
  });

  test("keyboard: Escape closes without changing the space and returns focus to the trigger", async ({ page, context }, info) => {
    await setup(context, info, [{ name: LEE, role: "owner" }]);
    await page.goto("/dashboard");
    const { trigger, menu } = await openSwitcher(page);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(page.getByRole("button", { name: "Active space: Personal. Switch space." })).toBeVisible();
  });

  test("keyboard: Tab closes the menu and moves on; there is no focus trap", async ({ page, context }, info) => {
    await setup(context, info, [{ name: LEE, role: "owner" }]);
    await page.goto("/dashboard");
    const { trigger, menu } = await openSwitcher(page);
    await page.keyboard.press("Tab");
    await expect(menu).toHaveCount(0);
    // Focus went to the next control after the trigger (the account button on phone, the Overview link
    // in the sidebar from md up), not back to the trigger.
    await expect(trigger).not.toBeFocused();
    await expect(
      info.project.name === "phone" ? page.getByRole("button", { name: /^Account menu/ }) : page.getByRole("link", { name: "Overview" }),
    ).toBeFocused();
    // Shift+Tab from an open menu goes to the control before the trigger.
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Shift+Tab");
    await expect(menu).toHaveCount(0);
    await expect(trigger).not.toBeFocused();
    // The menu is not a dialog: nothing is inert, and an outside click closes it.
    await trigger.click();
    await expect(menu).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.mouse.click(5, 300);
    await expect(menu).toHaveCount(0);
  });

  test("keyboard: the footer links are menu items reached with the arrows; Enter follows them; Tab from one closes the menu", async ({ page, context }, info) => {
    await setup(context, info, [{ name: LEE, role: "owner" }]);
    await page.goto("/dashboard");
    const { trigger, menu } = await openSwitcher(page);
    const items = menu.getByRole("menuitem");
    await expect(items).toHaveText(["Manage households", "Create a household"]);
    await expect(menu.getByRole("separator")).toHaveCount(1);
    // End reaches the last link; Enter follows it.
    await page.keyboard.press("End");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/household\/new$/);
    await expect(menu).toHaveCount(0);
    // Tab from a footer link closes the menu and moves on, like from any item.
    await page.goto("/dashboard");
    await expect(trigger).toBeEnabled();
    await trigger.focus();
    await page.keyboard.press("ArrowDown");
    await expect(menu).toBeVisible();
    await page.keyboard.press("ArrowUp"); // wraps to the last link
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(menu).toHaveCount(0);
    await expect(trigger).not.toBeFocused();
    // Manage households, by arrows from the last row.
    await trigger.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowUp");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/household$/);
  });

  test("the arrow key opens the menu from the trigger", async ({ page, context }, info) => {
    await setup(context, info, []);
    await page.goto("/dashboard");
    const trigger = page.getByRole("button", { name: /^Active space/ });
    await expect(trigger).toBeEnabled();
    await trigger.focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menu", { name: "Spaces" })).toBeVisible();
    await expect(page.getByRole("menuitemradio").first()).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
  });

  test("long household names clamp to two lines in the rows and stay readable in the heading row", async ({ page, context }, info) => {
    const longName = "The extended Lee-Kim-Rodriguez-Papadopoulos family household of Utrecht and surroundings north of the river";
    await setup(context, info, [{ name: longName, role: "owner" }]);
    await page.goto("/dashboard");
    const { menu } = await openSwitcher(page);
    const row = menu.getByRole("menuitemradio", { name: new RegExp("extended Lee-Kim") });
    await expect(row).toBeVisible();
    const nameBox = await row.locator(".line-clamp-2").boundingBox();
    expect(nameBox!.height).toBeLessThanOrEqual(2 * 24 + 2); // two lines of the body-strong line height
    await row.click();
    await expect(page.getByRole("button", { name: `Active space: ${longName}. Switch space.` })).toBeVisible();
    await page.getByRole("button", { name: /^Active space/ }).click();
    // Heading row shows the (clamped) name with the full name in its title.
    await expect(page.getByTestId("space-switcher-popup").locator("[data-space=household]")).toHaveAttribute("title", longName);
    await expectNoHorizontalScroll(page);
    await page.keyboard.press("Escape");
    // The trigger never grows past its maximum width.
    const box = await page.getByRole("button", { name: /^Active space/ }).boundingBox();
    expect(box!.width).toBeLessThanOrEqual(info.project.name === "phone" ? 176 : 224);
  });

  test("on a household page, choosing another space opens its dashboard; choosing the same one keeps the page", async ({ page, context }, info) => {
    const { ids, personalId } = await setup(context, info, [{ name: LEE, role: "owner" }, { name: "Lee cousins", role: "member" }]);
    const cookie = async () => (await context.cookies()).find((c) => c.name === "hemfin-space")?.value;
    await page.goto(`/household/${ids[0]}`);
    // The same household as the page: the page stays.
    let { menu } = await openSwitcher(page);
    await menu.getByRole("menuitemradio", { name: new RegExp(LEE) }).click();
    await expect.poll(cookie).toBe(ids[0]);
    await expect(page.locator("[data-space-sync]")).toHaveAttribute("data-space-sync", "idle");
    await expect(page).toHaveURL(new RegExp(`/household/${ids[0]}$`));
    await expect(page.getByRole("heading", { level: 1, name: LEE })).toBeVisible();
    // Another space: the dashboard of that space.
    ({ menu } = await openSwitcher(page));
    await menu.getByRole("menuitemradio", { name: /Lee cousins/ }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("button", { name: "Active space: Lee cousins. Switch space." })).toBeVisible();
    // On other pages (not household pages) the page is kept.
    await page.goto("/contracts");
    ({ menu } = await openSwitcher(page));
    await menu.getByRole("menuitemradio", { name: /Personal/ }).click();
    await expect.poll(cookie).toBe(personalId);
    await expect(page.locator("[data-space-sync]")).toHaveAttribute("data-space-sync", "idle");
    await expect(page).toHaveURL(/\/contracts$/);
  });

  test("a saved space that is not one of the user's falls back to personal and the cookie is repaired", async ({ page, context }, info) => {
    const { personalId } = await setup(context, info, [{ name: LEE }]);
    await context.addCookies([
      { name: "hemfin-space", value: "11111111-1111-4111-8111-111111111111", url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" },
    ]);
    await page.goto("/dashboard");
    await expect(page.locator("header[data-space]").first()).toHaveAttribute("data-space", "personal");
    await expect(page.getByTestId("toast")).toContainText("You no longer have access to that household.");
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "hemfin-space")?.value).toBe(personalId);
  });

  test("losing access to the active household falls back to personal and names the household", async ({ page, context }, info) => {
    const { ids, me } = await setup(context, info, [{ name: LEE, role: "member", members: [{ email: `owner.${cast(info).me.email}`, role: "owner" }] }]);
    await page.goto("/dashboard");
    const { menu } = await openSwitcher(page);
    await menu.getByRole("menuitemradio", { name: new RegExp(LEE) }).click();
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "hemfin-space")?.value).toBe(ids[0]);
    await expect(page.locator("[data-space-sync]")).toHaveAttribute("data-space-sync", "idle");
    await page.waitForLoadState("networkidle");
    // Someone removes the user, then the page is loaded again.
    await removeFromHousehold(me, ids[0]);
    await page.goto("/dashboard");
    await expect(page.locator("header[data-space]").first()).toHaveAttribute("data-space", "personal");
    await expect(page.getByTestId("toast")).toContainText(`You no longer have access to ${LEE}.`);
  });

  test("signing out clears the saved space and this tab's household names; the next account sees nothing of the first", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: "Secret Hideaway", role: "owner" }]);
    const cookie = async () => (await context.cookies()).find((c) => c.name === "hemfin-space")?.value;
    await page.goto("/dashboard");
    const { menu } = await openSwitcher(page);
    await menu.getByRole("menuitemradio", { name: /Secret Hideaway/ }).click();
    await expect.poll(cookie).toBe(ids[0]);
    await expect(page.locator("[data-space-sync]")).toHaveAttribute("data-space-sync", "idle");
    // The tab has remembered the household's name, keyed by user.
    const keys = () => page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("hemfin-")));
    expect((await keys()).length).toBeGreaterThan(0);

    await signOut(page);
    await expect(page).toHaveURL(/\/sign-in/);
    await expect.poll(cookie).toBeUndefined();
    expect(await keys()).toEqual([]);

    // User B signs in in the same browser context and tab.
    const b = { email: `b-${uniqueUser(info).email}` };
    await seed(b, { display_name: "Blake Other" });
    await signInAs(context, b);
    await page.goto("/dashboard");
    await expect(page.locator("header[data-space]").first()).toHaveAttribute("data-space", "personal");
    await expect(page.getByTestId("toast")).toHaveCount(0);
    expect(await page.content()).not.toContain("Secret Hideaway");
    expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage }))).not.toContain("Secret Hideaway");
    expect(await cookie()).toBeUndefined();
  });

  test("the 'could not load your account' screen signs out the same way: storage and cookie cleared", async ({ page, context }, info) => {
    const { me, ids } = await setup(context, info, [{ name: "Secret Hideaway", role: "owner" }]);
    const cookie = async () => (await context.cookies()).find((c) => c.name === "hemfin-space")?.value;
    await page.goto("/dashboard");
    const { menu } = await openSwitcher(page);
    await menu.getByRole("menuitemradio", { name: /Secret Hideaway/ }).click();
    await expect.poll(cookie).toBe(ids[0]);
    await expect(page.locator("[data-space-sync]")).toHaveAttribute("data-space-sync", "idle");
    const keys = () => page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("hemfin-")));
    expect((await keys()).length).toBeGreaterThan(0);

    await failLists(me, { me: true });
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1, name: "We could not load your account" })).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/sign-in/);
    await expect.poll(cookie).toBeUndefined();
    expect(await keys()).toEqual([]);
  });

  test("a store left behind by an abandoned session is never read by another user", async ({ page, context }, info) => {
    await setup(context, info, [{ name: LEE, role: "owner" }]);
    await page.goto("/dashboard");
    // A leftover from some other user's abandoned session, under that user's key.
    await page.evaluate(() => sessionStorage.setItem("hemfin-space-names:someone-else", JSON.stringify({ "22222222-2222-4222-8222-222222222222": "Someone Elses House" })));
    await context.addCookies([{ name: "hemfin-space", value: "22222222-2222-4222-8222-222222222222", url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
    await page.goto("/dashboard");
    await expect(page.getByTestId("toast")).toContainText("You no longer have access to that household.");
    await expect(page.getByTestId("toast")).not.toContainText("Someone Elses");
  });

  test("the cookie keeps the real household id across a reload", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner" }]);
    await page.goto("/dashboard");
    const { menu } = await openSwitcher(page);
    await menu.getByRole("menuitemradio", { name: new RegExp(LEE) }).click();
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "hemfin-space")?.value).toBe(ids[0]);
    await expect(page.locator("[data-space-sync]")).toHaveAttribute("data-space-sync", "idle");
    await page.waitForLoadState("networkidle");
    await page.reload();
    await expect(page.locator("header[data-space]").first()).toHaveAttribute("data-space", "household");
    await expect(page.getByRole("button", { name: `Active space: ${LEE}. Switch space.` })).toBeVisible();
    await expect(page.getByTestId("toast")).toHaveCount(0);
  });
});

test.describe("before JavaScript is ready", () => {
  // Every server-rendered form must be safe to submit without JavaScript: the button is disabled
  // and a forced submit posts to the page, so nothing a user typed ends up in the URL.
  async function forcedSubmit(page: Page, form: Locator) {
    const navigated = page.waitForEvent("framenavigated", (frame) => frame === page.mainFrame());
    await form.evaluate((f) => (f as HTMLFormElement).requestSubmit());
    await navigated;
    await page.waitForLoadState("load");
  }

  test("/household/new: no form value reaches the URL and the button is disabled", async ({ page, context }, info) => {
    await setup(context, info, []);
    await page.route("**/_next/static/**", (route) => route.abort());
    await page.goto("/household/new");
    const form = page.getByTestId("create-household-form");
    await expect(form).toBeVisible();
    await expect(form).toHaveAttribute("method", "post");
    await expect(form.locator('button[type="submit"]')).toBeDisabled();
    await page.locator("#name").fill("leak-check-household");
    await forcedSubmit(page, form);
    expect(new URL(page.url()).search, `ended at ${page.url()}`).toBe("");
    expect(decodeURIComponent(page.url())).not.toContain("leak-check");
  });

  test("settings rename form: no form value reaches the URL and the button is disabled", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner" }]);
    await page.route("**/_next/static/**", (route) => route.abort());
    await page.goto(`/household/${ids[0]}/settings`);
    const form = page.getByTestId("rename-form");
    await expect(form).toBeVisible();
    await expect(form).toHaveAttribute("method", "post");
    await expect(form.locator('button[type="submit"]')).toBeDisabled();
    await page.locator("#household-name").fill("leak-check-rename");
    await forcedSubmit(page, form);
    expect(new URL(page.url()).search, `ended at ${page.url()}`).toBe("");
    expect(decodeURIComponent(page.url())).not.toContain("leak-check");
  });

  test("members and settings actions are disabled and the list has no forms before JavaScript", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info)] }]);
    await page.route("**/_next/static/**", (route) => route.abort());
    await page.goto(`/household/${ids[0]}`);
    await expect(page.getByRole("heading", { name: "Members (2)" })).toBeVisible();
    await expect(page.locator("main form")).toHaveCount(0);
    // The disclosure triggers open and close with no script (they are the page's own toggles); every action is off.
    for (const button of await page.getByRole("main").getByRole("button", { disabled: false }).all()) {
      if (await button.isVisible()) expect(await button.getAttribute("aria-controls")).not.toBeNull();
    }
    await page.goto("/household");
    await expect(page.getByTestId("household-list")).toBeVisible();
    await expect(page.locator("main form")).toHaveCount(0);
  });
});

test.describe("keeps the earlier flows working", () => {
  test("the Household nav item stays active on every household route", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner" }]);
    test.skip(info.project.name === "phone", "the phone has no side nav; Household sits under More");
    for (const path of ["/household", "/household/new", `/household/${ids[0]}`, `/household/${ids[0]}/members`, `/household/${ids[0]}/settings`]) {
      await page.goto(path);
      await expect(page.getByTestId("side-nav").getByRole("link", { name: "Household" })).toHaveAttribute("aria-current", "page");
    }
  });
});

// HEM-037 round 2.
test.describe("household page: review round 1", () => {
  test("the page says who manages access and who sees the email addresses", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner", members: [jordan_(info)] }]);
    await page.goto(`/household/${ids[0]}`);
    await expect(page.getByRole("heading", { level: 2, name: "Members (2)" })).toBeVisible();
    await expect(page.getByText("Owners and admins manage who has access.")).toBeVisible();
    await expect(page.getByTestId("email-note")).toHaveText("Email addresses are shown to members of this household only.");
    await expectNoHorizontalScroll(page);
  });

  test("a failed switch to Personal stays on the list with a message, and does not open the old Overview", async ({ page, context }, info) => {
    const { ids } = await setup(context, info, [{ name: LEE, role: "owner" }]);
    await context.addCookies([{ name: "hemfin-space", value: ids[0], url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
    await page.goto("/household");
    await expect(page.getByTestId("personal-row").getByRole("button")).toBeEnabled();
    // The space switch is a server action: refuse it.
    await page.route("**/household", (route) => (route.request().headers()["next-action"] ? route.abort() : route.continue()));
    await page.getByTestId("personal-row").getByRole("button").click();
    await expect(page.getByTestId("personal-row")).toContainText("We could not switch to Personal just now.");
    await expect(page).toHaveURL(/\/household$/);
    expect((await context.cookies()).find((c) => c.name === "hemfin-space")?.value).toBe(ids[0]);
  });
});
