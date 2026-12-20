/** The signed-in person as the shell shows them (account button and account menu). */
export interface ShellUser {
  /** Display name, or the part of the email before the "@" when no name is set. */
  name: string;
  email: string;
}

/** The name to show: the display name when there is one, otherwise the email's local part. */
export function userName(displayName: string | null | undefined, email: string): string {
  const name = displayName?.trim();
  if (name) return name;
  return email.split("@")[0]?.trim() || email;
}

/** The first word of a name, for the sidebar account button. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** Up to two capital letters for the avatar: first and last word of the name. */
export function initials(name: string): string {
  const words = Array.from(name.trim().split(/\s+/).filter(Boolean));
  if (words.length === 0) return "?";
  const first = Array.from(words[0])[0] ?? "";
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? "") : "";
  return (first + last).toLocaleUpperCase();
}
