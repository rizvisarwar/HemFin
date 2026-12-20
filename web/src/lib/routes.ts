import { features, type Features } from "./features.ts";

/**
 * Route groups used by the proxy. Keep in sync with the (app) route group. `/expenses`, `/income`
 * and `/documents` are not here: the first two are redirects in next.config.ts and /documents no
 * longer exists. The hidden ones (notifications, reports, suggestions, assistant) stay, so a
 * signed-out visitor is sent to sign-in before the 404 for a signed-in one.
 */
export const APP_PATH_PREFIXES = [
  "/dashboard",
  "/transactions",
  "/notifications",
  "/contracts",
  "/reports",
  "/suggestions",
  "/assistant",
  "/household",
  "/profile",
  "/settings",
] as const;

/** The route behind each feature flag (see features.ts). */
const FLAGGED_ROUTES: [keyof Features, string][] = [
  ["notifications", "/notifications"],
  ["reports", "/reports"],
  ["suggestions", "/suggestions"],
  ["assistant", "/assistant"],
];

/**
 * True when `pathname` is a screen whose flag is off. The proxy answers these with a real 404 status
 * (the page also calls notFound(), but a page inside the streamed shell would answer 200).
 */
export function isHiddenPath(pathname: string, enabled: Features = features): boolean {
  return FLAGGED_ROUTES.some(([flag, base]) => !enabled[flag] && matches(pathname, base));
}

/** Pages for signed-out users only: a signed-in visitor is sent to the dashboard. */
export const AUTH_PAGES = ["/sign-in"] as const;

function matches(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function isAppPath(pathname: string): boolean {
  return APP_PATH_PREFIXES.some((p) => matches(pathname, p));
}

export function isAuthPage(pathname: string): boolean {
  return AUTH_PAGES.some((p) => matches(pathname, p));
}
