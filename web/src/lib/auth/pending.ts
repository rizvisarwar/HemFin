/** Seconds between two sends of the same email (used by the invitation resend button, HEM-016). */
export const RESEND_COOLDOWN_SECONDS = 60;

/** Seconds left of the cooldown (0 when a resend is allowed). Pure: easy to test. */
export function cooldownRemaining(lastSentAt: number | null, now: number, cooldown = RESEND_COOLDOWN_SECONDS): number {
  if (lastSentAt === null || Number.isNaN(lastSentAt)) return 0;
  return Math.max(0, Math.ceil(cooldown - (now - lastSentAt) / 1000));
}
