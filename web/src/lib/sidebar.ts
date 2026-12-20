/**
 * The sidebar's collapsed or expanded choice (minimal-ui.md 8.5). It is kept in a cookie so the
 * server renders the same state first time, like the `hemfin-space` cookie. The value holds no
 * identity and no secret.
 */
export const SIDEBAR_COOKIE = "hemfin-sidebar";

/** `open` or `closed` when the user chose, `auto` when they did not (rail below 1280 px, expanded from it). */
export type SidebarPref = "open" | "closed" | "auto";

export function parseSidebarPref(value: string | undefined): SidebarPref {
  return value === "open" || value === "closed" ? value : "auto";
}

/** The `Set-Cookie`-style string the browser stores: a year, whole site, Lax. */
export function sidebarCookie(pref: "open" | "closed"): string {
  return `${SIDEBAR_COOKIE}=${pref}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}
