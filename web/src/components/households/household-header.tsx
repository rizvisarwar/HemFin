"use client";

import { usePathname } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";

/**
 * The header of a household page (minimal-ui.md 10.4): the name as the h1, the Household space badge, the back
 * link, and on the main page the privacy line. The settings page keeps the name and says what it is.
 */
export function HouseholdHeader({ spaceId, name }: { spaceId: string; name: string }) {
  const pathname = usePathname();
  const settings = pathname === `/household/${spaceId}/settings`;
  return (
    <PageHeader
      title={name}
      space="household"
      stackBadge
      backLink={settings ? { label: "Household", href: `/household/${spaceId}` } : { label: "Household", href: "/household" }}
      description={settings ? "Household settings" : "Members see only what you share."}
    />
  );
}
