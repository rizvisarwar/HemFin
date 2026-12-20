/**
 * Copy for a failed or cancelled Google sign-in. HemFin signs in with Google only (HEM-031), so there
 * is no per-account wording to protect: every message is about the Google round trip, never about an
 * account. No detail from the provider is shown.
 */
export const NETWORK_ERROR = "We could not reach the server. Check your connection and try again.";
export const RATE_LIMIT_ERROR = "Too many attempts. Wait a minute and try again.";
export const OAUTH_START_ERROR = "We could not start sign-in with Google. Try again in a moment.";
export const OAUTH_FAILED_ERROR = "We could not sign you in with Google. Try again.";
export const OAUTH_CANCELLED_ERROR = "Sign-in with Google was cancelled. Choose Continue with Google to try again.";

/** Message for the `error` flag the callback puts on /sign-in. Anything else (or nothing) shows no message. */
export function signInErrorMessage(flag: string | null | undefined): string {
  if (flag === "cancelled") return OAUTH_CANCELLED_ERROR;
  if (flag === "failed") return OAUTH_FAILED_ERROR;
  return "";
}

export interface AuthErrorLike {
  code?: string | null;
  status?: number | null;
  message?: string | null;
  name?: string | null;
}

function isNetwork(e: AuthErrorLike): boolean {
  const m = `${e.name ?? ""} ${e.message ?? ""}`.toLowerCase();
  return e.status === 0 || m.includes("failed to fetch") || m.includes("network") || m.includes("fetch failed");
}

/** Message for an error from starting the Google sign-in (the browser has not left the page yet). */
export function oauthStartMessage(error: AuthErrorLike): string {
  const code = (error.code ?? "").toLowerCase();
  if (code === "over_request_rate_limit" || error.status === 429) return RATE_LIMIT_ERROR;
  if (isNetwork(error)) return NETWORK_ERROR;
  return OAUTH_START_ERROR;
}
