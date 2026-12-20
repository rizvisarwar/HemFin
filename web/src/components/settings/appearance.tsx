"use client";

import { useTheme } from "next-themes";
import { Segmented } from "@/components/ui/segmented";
import { useHydrated } from "@/lib/hooks/use-hydrated";

const OPTIONS = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

type Theme = (typeof OPTIONS)[number]["value"];

/**
 * The theme choice (docs/design/minimal-ui.md 10.6). It applies at once and is stored by next-themes
 * in the browser, so there is no save button. Until the page has hydrated the stored value is not
 * known, so the control shows the default (System) rather than a guess.
 */
export function Appearance() {
  const { theme, setTheme } = useTheme();
  const hydrated = useHydrated();
  const value: Theme = hydrated && (theme === "light" || theme === "dark") ? theme : "system";
  return (
    <Segmented
      label="Theme"
      options={[...OPTIONS]}
      value={value}
      onValueChange={(next) => setTheme(next)}
      className="max-w-sm"
    />
  );
}
