"use client";

import { cn } from "@/lib/utils";
import type { ShellUser } from "@/lib/account";
import { AccountMenu } from "./account-menu";
import { Logo } from "./logo";
import { SpaceSwitcher } from "./space-switcher";
import type { SpaceSummary } from "./types";

export interface TopBarProps {
  spaces: SpaceSummary[];
  activeSpaceId: string;
  onSpaceChange: (spaceId: string) => void;
  user: ShellUser;
  createHouseholdHref?: string;
}

/**
 * The phone top bar, 56 px: wordmark, space switcher and account button, with a 2 px line in the
 * active space's colour under it. From md up it is not shown: the sidebar carries all three
 * (docs/design/minimal-ui.md 8.3 and M9). There is no notifications bell until HEM-027 ships (M4).
 */
export function TopBar({ spaces, activeSpaceId, onSpaceChange, user, createHouseholdHref }: TopBarProps) {
  const active = spaces.find((s) => s.id === activeSpaceId) ?? spaces[0];

  return (
    <header
      data-space={active.type}
      data-viewport-inset="top" // overlays such as the combobox list keep clear of this bar
      className={cn(
        // While the space switcher is open the bar rises above the bottom nav, so the phone sheet covers it.
        "sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b-2 bg-background px-5 has-data-[switcher-open]:z-50 md:hidden",
        active.type === "personal" ? "border-b-personal" : "border-b-household",
      )}
    >
      <Logo href="/dashboard" className="shrink-0" />
      <div className="flex min-w-0 items-center gap-2">
        <SpaceSwitcher
          spaces={spaces}
          activeSpaceId={activeSpaceId}
          onSelect={onSpaceChange}
          createHouseholdHref={createHouseholdHref}
        />
        <AccountMenu user={user} variant="sheet" />
      </div>
    </header>
  );
}
