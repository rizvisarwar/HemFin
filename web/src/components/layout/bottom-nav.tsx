"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { isActivePath } from "./nav-items";
import type { NavItem } from "./types";

export interface BottomNavProps {
  items: NavItem[]; // the four destinations
  currentPath: string;
}

/**
 * The phone bottom bar: four equal slots, 64 px plus the safe-area inset (minimal-ui.md 8.3). The
 * active slot shows its icon on an accent pill and a bold label. There is no "More": four
 * destinations need no overflow, and account actions live in the account menu.
 */
export function BottomNav({ items, currentPath }: BottomNavProps) {
  return (
    <nav
      aria-label="Main"
      data-testid="bottom-nav"
      data-viewport-inset="bottom" // overlays such as the combobox list keep clear of this bar
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="flex">
        {items.map((item) => {
          const active = isActivePath(currentPath, item.href);
          const Icon = item.icon;
          return (
            <li key={item.key} className="flex min-w-0 flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-caption",
                  active ? "font-bold text-foreground" : "text-muted-foreground",
                )}
              >
                <span className={cn("flex h-7 w-12 items-center justify-center rounded-full", active && "bg-accent")}>
                  <Icon aria-hidden="true" className="size-6" />
                </span>
                <span className="max-w-full truncate px-1">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
