"use client";

import * as React from "react";
import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ShellUser } from "@/lib/account";
import { sidebarCookie, type SidebarPref } from "@/lib/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AccountMenu } from "./account-menu";
import { Logo } from "./logo";
import { isActivePath } from "./nav-items";
import { SpaceSwitcher } from "./space-switcher";
import type { NavItem, SpaceSummary } from "./types";

export interface SideNavProps {
  items: NavItem[];
  currentPath: string;
  user: ShellUser;
  spaces: SpaceSummary[];
  activeSpaceId: string;
  onSpaceChange: (spaceId: string) => void;
  createHouseholdHref?: string;
  /** The saved choice from the `hemfin-sidebar` cookie, read on the server. `auto` when there is none. */
  initialPref: SidebarPref;
}

const XL = "(min-width: 80rem)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(XL);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True from 1280 px. False on the server, where the CSS (not this value) draws the right width. */
function useIsXl(): boolean {
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(XL).matches,
    () => false,
  );
}

/**
 * The sidebar from md up (docs/design/minimal-ui.md 8.4 and 8.5): the wordmark and collapse button,
 * the space switcher, the four destinations, and the account button at the bottom. A 64 px rail
 * below 1280 px, 240 px from it; the user's choice is kept in the `hemfin-sidebar` cookie and wins
 * at every width. Width and labels follow `data-sidebar` through CSS (`sb-open:` and `sb-closed:`),
 * so the server-rendered page has the right layout before any script runs.
 */
export function SideNav({
  items,
  currentPath,
  user,
  spaces,
  activeSpaceId,
  onSpaceChange,
  createHouseholdHref,
  initialPref,
}: SideNavProps) {
  const [pref, setPref] = React.useState<SidebarPref>(initialPref);
  const isXl = useIsXl();
  const expanded = pref === "auto" ? isXl : pref === "open";

  function toggle() {
    const next = expanded ? "closed" : "open";
    setPref(next);
    // The server reads this on the next request. A plain cookie: it holds a layout choice only.
    document.cookie = sidebarCookie(next);
  }

  return (
    <aside
      data-testid="side-nav"
      data-sidebar={pref}
      data-expanded={expanded}
      // z-20: the space and account menus open from here over the page, so the page's own positioned controls
      // (the period select, the filters) must not paint on top of them on the 64 px rail.
      className="sticky top-0 z-20 hidden h-dvh shrink-0 md:block"
    >
      {/* The width lives on the inner column, so it can follow data-sidebar. */}
      <div className="flex h-full w-16 flex-col gap-3 border-r border-border bg-background px-2 py-3 sb-open:w-60">
        <div className="flex items-center justify-between gap-1 sb-closed:flex-col sb-closed:justify-start">
          <Logo href="/dashboard" showWordmark={false} className="px-1 sb-open:hidden" />
          <Logo href="/dashboard" className="px-1 sb-closed:hidden" />
          <button
            type="button"
            onClick={toggle}
            aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
            aria-expanded={expanded}
            data-testid="sidebar-toggle"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 ease-out hover:bg-accent hover:text-foreground"
          >
            {expanded ? <PanelLeftClose aria-hidden="true" className="size-5" /> : <PanelLeftOpen aria-hidden="true" className="size-5" />}
          </button>
        </div>

        <SpaceSwitcher
          variant="sidebar"
          spaces={spaces}
          activeSpaceId={activeSpaceId}
          onSelect={onSpaceChange}
          createHouseholdHref={createHouseholdHref}
        />

        <nav aria-label="Main" data-testid="side-nav-links" className="flex-1">
          <ul className="flex flex-col gap-1">
            {items.map((item) => {
              const active = isActivePath(currentPath, item.href);
              const Icon = item.icon;
              const link = (
                <Link
                  href={item.href}
                  aria-label={item.label}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-11 w-full items-center gap-3 rounded-lg px-3 text-body text-foreground transition-colors duration-150 ease-out hover:bg-accent sb-closed:size-11 sb-closed:justify-center sb-closed:px-0",
                    active && "bg-accent",
                  )}
                >
                  <Icon aria-hidden="true" className="size-5 shrink-0" />
                  <span className="truncate sb-closed:hidden">{item.label}</span>
                </Link>
              );
              return (
                <li key={item.key}>
                  {expanded ? (
                    link
                  ) : (
                    <Tooltip>
                      <TooltipTrigger render={link} />
                      <TooltipContent side="right">{item.label}</TooltipContent>
                    </Tooltip>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        <AccountMenu user={user} variant="popover" />
      </div>
    </aside>
  );
}
