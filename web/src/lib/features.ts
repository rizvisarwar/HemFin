/**
 * Feature flags for screens that are not built yet (docs/design/minimal-ui.md decision M3).
 *
 * A flag is off unless its FEATURE_* variable is exactly "true". While a flag is off the
 * route returns 404 and has no navigation entry. They are non-secret switches read by server code
 * only (the proxy and server pages), so they have no NEXT_PUBLIC_ prefix and never reach the browser.
 * Set them in the same environment for the build and for the running server: pages that are
 * prerendered at build time bake in the value they saw then.
 */
export interface Features {
  /** `/notifications`. Switch on when HEM-027 ships. */
  notifications: boolean;
  /** `/reports`. Phase 6. */
  reports: boolean;
  /** `/suggestions`. Phase 7. */
  suggestions: boolean;
  /** `/assistant`. Phase 9. */
  assistant: boolean;
  /** The profile "Delete account" section. Phase 10 (GDPR deletion). */
  accountDeletion: boolean;
}

/** Reads the flags from a set of variables. Anything but the exact string "true" is off. */
export function readFeatures(env: Record<string, string | undefined>): Features {
  const on = (value: string | undefined) => value === "true";
  return {
    notifications: on(env.FEATURE_NOTIFICATIONS),
    reports: on(env.FEATURE_REPORTS),
    suggestions: on(env.FEATURE_SUGGESTIONS),
    assistant: on(env.FEATURE_ASSISTANT),
    accountDeletion: on(env.FEATURE_ACCOUNT_DELETION),
  };
}

export const features: Features = readFeatures({
  FEATURE_NOTIFICATIONS: process.env.FEATURE_NOTIFICATIONS,
  FEATURE_REPORTS: process.env.FEATURE_REPORTS,
  FEATURE_SUGGESTIONS: process.env.FEATURE_SUGGESTIONS,
  FEATURE_ASSISTANT: process.env.FEATURE_ASSISTANT,
  FEATURE_ACCOUNT_DELETION: process.env.FEATURE_ACCOUNT_DELETION,
});
