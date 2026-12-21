import type { BrowserContext, Page } from "@playwright/test";

export const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? 3199}`;
export const APP = "http://127.0.0.1:3100";
/** Supabase JS names the cookie after the first label of the project host: 127.0.0.1 gives "127". */
const COOKIE = "sb-127-auth-token";

export const USER = { email: "user@example.test" };
export const HOUSEHOLD_USER = { email: "household@example.test" };

/**
 * An email no other test uses, so tests that change the profile or addresses never share state
 * with another project or test running in parallel (the mock keeps state per user).
 */
export function uniqueUser(info: { project: { name: string }; titlePath: string[]; workerIndex: number }): { email: string } {
  const slug = info.titlePath.join("-").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60);
  return { email: `${info.project.name}-${slug}-${info.workerIndex}@example.test` };
}

/** Seeds the mock API's profile and addresses for a user (before they load a page). */
export async function seed(
  who: { email: string },
  data: {
    display_name?: string | null;
    profile?: Record<string, string | null>;
    addresses?: number | Record<string, string>[];
    /** Make GET /me/profile fail with a 500, to see the page's load-error state. */
    fail_profile?: boolean;
  },
) {
  const res = await fetch(`${MOCK}/__test/seed`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: who.email, ...data }),
  });
  if (!res.ok) throw new Error(`seed failed: ${res.status}`);
}

export interface SeedHousehold {
  name: string;
  /** The seeded user's own role in it (default owner). */
  role?: "owner" | "admin" | "member";
  members?: { email: string; display_name?: string; role?: "owner" | "admin" | "member" }[];
  /** Extra plain members ("Member 1", "Member 2", ...). */
  extra_members?: number;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${MOCK}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok && res.status !== 204) throw new Error(`${path} failed: ${res.status}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Creates households for a user in the mock API. Returns their ids (in order) and the personal space id. */
export function seedHouseholds(who: { email: string }, households: SeedHousehold[]) {
  return post<{ ids: string[]; personal_id: string }>("/__test/households", { email: who.email, households });
}

export interface SeedDashboard {
  month: string;
  spent_this_month: { amount: string; currency: string };
  recurring_monthly: { amount: string; currency: string };
  income_this_month: { amount: string; currency: string };
  upcoming: {
    type: "payment" | "renewal" | "notice_deadline";
    date: string;
    contract_id: string;
    contract_name: string;
    amount: { amount: string; currency: string } | null;
  }[];
  has_records: boolean;
}

/** Seeds the dashboard summary the mock API returns for a user, or makes it fail with a 500. */
export function seedDashboard(who: { email: string }, opts: { dashboard?: SeedDashboard; fail?: boolean }) {
  return post<void>("/__test/dashboard", { email: who.email, ...opts });
}

/** Makes the user's spaces and/or members list calls fail with a 500, to see the error states. */
export function failLists(who: { email: string }, flags: { spaces?: boolean; members?: boolean; me?: boolean; delay_ms?: number }) {
  return post<void>("/__test/fail", { email: who.email, ...flags });
}

/** Removes a user from a household behind the app's back, as if another member had removed them. */
export function removeFromHousehold(who: { email: string }, spaceId: string) {
  return post<void>("/__test/leave", { email: who.email, space_id: spaceId });
}

export interface StoredSpace {
  id: string;
  name: string;
  members: { user_id: string; email: string; role: string }[];
}

/** A household as the mock API stores it, to check what the app really saved. */
export function storedSpace(spaceId: string) {
  return post<StoredSpace>("/__test/space", { space_id: spaceId });
}

/** The `code` Google's redirect carries for this email, as the mock's PKCE exchange understands it. */
export function mockAuthCode(who: { email: string }): string {
  return `mock-code-${Buffer.from(who.email).toString("base64url")}`;
}

/**
 * Stands in for Supabase's /auth/v1/authorize and Google's consent screen (no real Google account is
 * ever needed). When the app sends the browser there, the request is captured and answered with a
 * blank page. `authorize` resolves with the authorize URL, so a test can check provider, redirect_to and PKCE.
 */
export async function stubGoogleRedirect(page: Page): Promise<{ authorize: Promise<URL> }> {
  let seen!: (url: URL) => void;
  const authorize = new Promise<URL>((resolve) => (seen = resolve));
  await page.route("**/auth/v1/authorize**", (route) => {
    seen(new URL(route.request().url()));
    return route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Google</title><p>Google</p>" });
  });
  return { authorize };
}

/**
 * Plays Google's answer: the browser comes back to /auth/callback with a one-time code for `who`.
 * The redirect is read, not followed: `next start -H 127.0.0.1` builds its Location with the host name
 * "localhost", which would be another origin (and another cookie jar) here. In production the Location
 * is the site itself. Returns the Location, then the test opens that path.
 */
export async function completeGoogleSignIn(page: Page, who: { email: string }, next: string): Promise<URL> {
  const res = await page.request.get(`/auth/callback?code=${mockAuthCode(who)}&next=${encodeURIComponent(next)}`, { maxRedirects: 0 });
  if (res.status() !== 307) throw new Error(`callback answered ${res.status()}`);
  return new URL(res.headers()["location"]);
}

export interface SeedInvitation {
  space_id: string;
  email: string;
  role?: "admin" | "member";
  status?: "pending" | "expired" | "accepted" | "declined" | "revoked";
  /** The household member who sent it (default: the owner). */
  inviter_email?: string;
  /** Resends already used in the last 24 hours (3 means the daily cap is reached). */
  resend_count?: number;
  /** How long ago the last email went out (default an hour, so Resend works at once). */
  last_sent_seconds_ago?: number;
}

/** Creates an invitation in the mock API. Returns its id and the raw token the email link carries. */
export function seedInvitation(data: SeedInvitation) {
  return post<{ id: string; token: string }>("/__test/invitation", data);
}

export interface StoredInvitation {
  id: string;
  email: string;
  role: string;
  status: string;
}

/** A household's invitations as the mock API stores them (no tokens), newest first. */
export function storedInvitations(spaceId: string) {
  return post<StoredInvitation[]>("/__test/invitations", { space_id: spaceId });
}

/** How the next invitation calls behave for a user (see the mock's /__test/invitation-mode). */
export function invitationMode(
  who: { email: string },
  mode: { email_mode?: "ok" | "not_sent" | "unconfigured"; fail_invitee?: 401 | 500 | null; fail_invitations_list?: boolean },
) {
  return post<void>("/__test/invitation-mode", { email: who.email, ...mode });
}

/** Requests the mock saw with this token in the URL or a header (it must be none: the body only). */
export function tokenLeaks(token: string) {
  return post<{ method: string; path: string }[]>("/__test/leaks", { token });
}

/** The mock's user id for an email (the same id the token and the members list use). */
export async function userIdFor(who: { email: string }): Promise<string> {
  const res = await post<{ sub: string }>("/__test/token", { email: who.email });
  return res.sub;
}

/** How many times this user called each API path so far, for example {"GET /api/v1/me": 1}. */
export async function apiHits(who: { email: string }): Promise<Record<string, number>> {
  const res = await fetch(`${MOCK}/__test/hits`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: who.email }),
  });
  return (await res.json()) as Record<string, number>;
}

/** Signs in without the UI: mints a token from the mock and stores it in the session cookie. */
export async function signInAs(context: BrowserContext, who: { email: string } = USER) {
  const res = await fetch(`${MOCK}/__test/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: who.email }),
  });
  const { access_token, sub } = (await res.json()) as { access_token: string; sub: string };
  const now = Math.floor(Date.now() / 1000);
  const session = {
    access_token,
    refresh_token: "mock-refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    user: { id: sub, aud: "authenticated", role: "authenticated", email: who.email, app_metadata: {}, user_metadata: {} },
  };
  await context.addCookies([
    {
      name: COOKIE,
      value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`,
      url: APP,
    },
  ]);
}

export interface SeedContract {
  name: string;
  /** Category key, for example "insurance.car". */
  category?: string;
  provider?: string | null;
  amount?: string;
  currency?: string;
  frequency?: "weekly" | "monthly" | "quarterly" | "semiannual" | "annual";
  start_date?: string;
  end_date?: string | null;
  auto_renew?: boolean;
  renewal_term_months?: number | null;
  notice_period_days?: number | null;
  /** A member's user id, or null for the whole household. */
  member_user_id?: string | null;
  status?: "active" | "cancelled";
  notes?: string | null;
  /** The schedule the real API would compute, set by the test (the mock does not compute it). */
  schedule?: { next_payment_date: string | null; renewal_date: string | null; notice_deadline: string | null };
}

/** Creates contracts in a space of the mock API. Returns their ids, in order. */
export function seedContracts(spaceId: string, contracts: SeedContract[]) {
  return post<{ ids: string[] }>("/__test/contracts", { space_id: spaceId, contracts });
}

export interface StoredContract {
  id: string;
  name: string;
  category: string;
  provider: string | null;
  amount: string;
  currency: string;
  frequency: string;
  start_date: string;
  end_date: string | null;
  auto_renew: boolean;
  renewal_term_months: number | null;
  notice_period_days: number | null;
  member_user_id: string | null;
  status: string;
  notes: string | null;
}

/** A space's contracts as the mock API stores them, to check what the app really saved. */
export function storedContracts(spaceId: string) {
  return post<StoredContract[]>("/__test/stored-contracts", { space_id: spaceId });
}

/** Makes the contract list and get calls (`list`) and/or the create, update and delete calls (`save`) fail with a 500. */
export function failContracts(who: { email: string }, flags: { list?: boolean; save?: boolean }) {
  return post<void>("/__test/contracts-fail", { email: who.email, ...flags });
}

/**
 * Makes the browser's POSTs to an API path answer 422 on one field, like the API's validation error,
 * until `unroute` is called. The forms post from the browser, so `page.route` can intercept them.
 * Used to check how a server error on `amount` lands under the field (the mock accepts what the form allows).
 */
export async function refuseSaves(page: Page, pathGlob: string, field: string, message: string) {
  const handler = (route: import("@playwright/test").Route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 422,
          contentType: "application/problem+json",
          body: JSON.stringify({
            type: "about:blank",
            title: "Validation Error",
            status: 422,
            detail: "Request validation failed.",
            errors: [{ loc: ["body", field], msg: `Value error, ${message}`, type: "value_error" }],
          }),
        })
      : route.fallback();
  await page.route(pathGlob, handler);
  return () => page.unroute(pathGlob, handler);
}

/** Selects a space the way the switcher does: by writing the cookie the server reads. */
export async function selectSpace(context: BrowserContext, spaceId: string) {
  await context.addCookies([{ name: "hemfin-space", value: spaceId, url: APP, httpOnly: true, sameSite: "Lax" }]);
}

// ---- Expenses and income (HEM-022) -------------------------------------------------------------

export interface SeedExpense {
  /** Category key, for example "food.groceries". */
  category?: string;
  amount?: string;
  currency?: string;
  spent_on?: string;
  description?: string | null;
  merchant?: string | null;
  contract_id?: string | null;
  member_user_id?: string | null;
  /** import for a record created from a bank file (default manual). */
  source?: "manual" | "import";
}

export interface SeedSource {
  name: string;
  type?: "salary" | "business" | "other";
  amount?: string;
  currency?: string;
  frequency?: "weekly" | "monthly" | "quarterly" | "semiannual" | "annual" | "irregular";
  member_user_id?: string | null;
  active?: boolean;
}

export interface SeedEntry {
  amount?: string;
  currency?: string;
  received_on?: string;
  source_id?: string | null;
  description?: string | null;
  member_user_id?: string | null;
  source?: "manual" | "import";
}

type FinanceKind = "expenses" | "sources" | "entries";

function seedFinance(spaceId: string, kind: FinanceKind, records: object[]) {
  return post<{ ids: string[] }>("/__test/finance", { space_id: spaceId, kind, records });
}
export const seedExpenses = (spaceId: string, records: SeedExpense[]) => seedFinance(spaceId, "expenses", records);
export const seedSources = (spaceId: string, records: SeedSource[]) => seedFinance(spaceId, "sources", records);
export const seedEntries = (spaceId: string, records: SeedEntry[]) => seedFinance(spaceId, "entries", records);

/** A space's records as the mock API stores them, to check what the app really saved. */
export function storedFinance<T = Record<string, unknown>>(spaceId: string, kind: FinanceKind) {
  return post<T[]>("/__test/stored-finance", { space_id: spaceId, kind });
}

/** Makes the expense and income list calls (`list`) and/or the save and delete calls (`save`) fail with a 500. */
export function failFinance(who: { email: string }, flags: { list?: boolean; save?: boolean }) {
  return post<void>("/__test/finance-fail", { email: who.email, ...flags });
}

// ---- Bank file analysis (HEM-034) ----------------------------------------------------------------

/** Makes the next `times` commit calls fail (500, 401 or 409), or `null` to stop failing. */
export function failCommit(who: { email: string }, commit: { status: 500 | 401 | 409; code?: "rows_changed" | "import_in_progress"; times: number } | null) {
  return post<void>("/__test/import-mode", { email: who.email, commit_fail: commit });
}

/** Makes every commit take this long to answer (a slow save, to double-click Save). */
export function slowCommit(who: { email: string }, ms: number) {
  return post<void>("/__test/import-mode", { email: who.email, commit_delay_ms: ms });
}

export interface ImportCalls {
  /** What the last analyse request carried: the file's name and size, and the `ai_consent` field. */
  analyze: { space_id: string; filename: string | null; size: number; ai_consent: string | null; parts: string[] } | null;
  analyze_count: number;
  /** Analyses whose answer is ready (the slow ones count only after their delay). */
  analyze_answered: number;
  /** How many commit requests reached the API (a failed or repeated one counts). */
  commit_count: number;
  /** The last commit request body. */
  commit: {
    import_id: string;
    row_ids: string[];
    category_overrides: { row_id: string; category_id: string }[];
    accepted_proposals: string[];
    rows: { row_id: string; amount: string; kind: string }[];
  } | null;
}

/** What the mock API last received on the analyse and commit routes. */
export function importCalls(who: { email: string }) {
  return post<ImportCalls>("/__test/import-last", { email: who.email });
}

/** A calendar date `days` from today in the test runner's time zone, "YYYY-MM-DD". */
export function isoIn(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
