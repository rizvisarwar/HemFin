/**
 * Feature flags for screens that are not built yet (docs/design/minimal-ui.md decision M3).
 *
 * A flag is off unless its NEXT_PUBLIC_FEATURE_* variable is exactly "true". While a flag is off the
 * route returns 404 and has no navigation entry. These are public, non-secret switches; they are
 * read at build time, so changing one needs a new build. Each variable is spelled out in full so the
 * bundler can inline it.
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
    notifications: on(env.NEXT_PUBLIC_FEATURE_NOTIFICATIONS),
    reports: on(env.NEXT_PUBLIC_FEATURE_REPORTS),
    suggestions: on(env.NEXT_PUBLIC_FEATURE_SUGGESTIONS),
    assistant: on(env.NEXT_PUBLIC_FEATURE_ASSISTANT),
    accountDeletion: on(env.NEXT_PUBLIC_FEATURE_ACCOUNT_DELETION),
  };
}

export const features: Features = readFeatures({
  NEXT_PUBLIC_FEATURE_NOTIFICATIONS: process.env.NEXT_PUBLIC_FEATURE_NOTIFICATIONS,
  NEXT_PUBLIC_FEATURE_REPORTS: process.env.NEXT_PUBLIC_FEATURE_REPORTS,
  NEXT_PUBLIC_FEATURE_SUGGESTIONS: process.env.NEXT_PUBLIC_FEATURE_SUGGESTIONS,
  NEXT_PUBLIC_FEATURE_ASSISTANT: process.env.NEXT_PUBLIC_FEATURE_ASSISTANT,
  NEXT_PUBLIC_FEATURE_ACCOUNT_DELETION: process.env.NEXT_PUBLIC_FEATURE_ACCOUNT_DELETION,
});
