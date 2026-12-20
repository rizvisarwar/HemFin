import type { LucideIcon } from "lucide-react";

export type SpaceType = "personal" | "household";

export interface SpaceSummary {
  id: string; // UUID from the API
  name: string; // "Personal", or the household name
  type: SpaceType;
  role?: "owner" | "admin" | "member"; // shown as meta text in the switcher
}

/** The four destinations (docs/design/minimal-ui.md 8.1). */
export type NavKey = "overview" | "transactions" | "contracts" | "household";

export interface NavItem {
  key: NavKey;
  label: string; // for example "Overview"
  href: string; // route, for example "/contracts"
  icon: LucideIcon;
}
