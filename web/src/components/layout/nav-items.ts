import { ArrowLeftRight, FileText, LayoutDashboard, Users } from "lucide-react";
import type { NavItem } from "./types";

/**
 * The four destinations, in display order (docs/design/minimal-ui.md 8.1). They are the phone bottom
 * bar, the tablet rail and the desktop sidebar. Hidden placeholder routes (notifications, reports,
 * suggestions, assistant) are not here: they have no nav entry while their flag is off, and when they
 * ship they return as Overview cards, not as destinations (M4).
 * Overview lives at /dashboard because "/" is the public landing page.
 */
export const NAV_ITEMS: NavItem[] = [
  { key: "overview", label: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { key: "transactions", label: "Transactions", href: "/transactions", icon: ArrowLeftRight },
  { key: "contracts", label: "Contracts", href: "/contracts", icon: FileText },
  { key: "household", label: "Household", href: "/household", icon: Users },
];

/** Active route rule (app-shell.md 3.5). */
export function isActivePath(currentPath: string, href: string): boolean {
  if (currentPath === href) return true;
  return href !== "/" && currentPath.startsWith(href + "/");
}
