"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import type { ShellUser } from "@/lib/account";
import type { SidebarPref } from "@/lib/sidebar";
import { BottomNav } from "./bottom-nav";
import { SideNav } from "./side-nav";
import { TopBar } from "./top-bar";
import type { NavItem, SpaceSummary } from "./types";

export interface AppShellProps {
  children: React.ReactNode;
  spaces: SpaceSummary[];
  activeSpaceId: string;
  onSpaceChange: (spaceId: string) => void;
  navItems: NavItem[]; // the four destinations, display order
  currentPath: string; // from usePathname() in the caller
  user: ShellUser;
  sidebarPref: SidebarPref;
  createHouseholdHref?: string; // default "/household/new"
}

/**
 * TEMPORARY EXCEPTION (PM decision 2026-12-20, minimal-ui.md 7.2): these screens are not simplified
 * yet and have two-column layouts that overflow a 672 px column at 1280 px, so they opt in to 960 px
 * from xl. Overview, Settings and Transactions stay at 672 px. HEM-037 simplifies each screen and
 * deletes this list.
 */
export const WIDE_COLUMN_PREFIXES = ["/contracts", "/household", "/profile", "/settings/earnings-sources"];

/**
 * The signed-in shell (docs/design/minimal-ui.md section 8). Phone: top bar and bottom bar. 768 px
 * and up: a sidebar (rail or expanded) and no top bar. One centred main column, 672 px at most.
 */
export function AppShell({
  children,
  spaces,
  activeSpaceId,
  onSpaceChange,
  navItems,
  currentPath,
  user,
  sidebarPref,
  createHouseholdHref = "/household/new",
}: AppShellProps) {
  const active = spaces.find((s) => s.id === activeSpaceId) ?? spaces[0];
  const wide = WIDE_COLUMN_PREFIXES.some((p) => currentPath === p || currentPath.startsWith(`${p}/`));

  return (
    <div className="min-h-dvh md:flex">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <TopBar
        spaces={spaces}
        activeSpaceId={activeSpaceId}
        onSpaceChange={onSpaceChange}
        user={user}
        createHouseholdHref={createHouseholdHref}
      />
      <SideNav
        items={navItems}
        currentPath={currentPath}
        user={user}
        spaces={spaces}
        activeSpaceId={activeSpaceId}
        onSpaceChange={onSpaceChange}
        createHouseholdHref={createHouseholdHref}
        initialPref={sidebarPref}
      />
      <main
        id="main"
        data-space={active.type}
        className="min-w-0 flex-1 px-5 pb-[calc(4rem+env(safe-area-inset-bottom)+2rem)] pt-8 md:px-8 md:pb-12 md:pt-12 xl:px-10"
      >
        <div className={cn("mx-auto w-full max-w-[672px]", wide && "xl:max-w-[960px]")}>{children}</div>
      </main>
      <BottomNav items={navItems} currentPath={currentPath} />
    </div>
  );
}
