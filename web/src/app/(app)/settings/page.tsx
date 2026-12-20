import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Appearance } from "@/components/settings/appearance";

export const metadata: Metadata = { title: "Settings" };

/**
 * Account-wide preferences that are not daily tasks (docs/design/minimal-ui.md 10.6): the theme and a
 * link to the earnings sources. Sign out is in the account menu, not here.
 */
export default function SettingsPage() {
  return (
    <>
      {/* Account-level page: no space badge. */}
      <PageHeader title="Settings" />
      <div className="space-y-10">
        <section aria-labelledby="appearance-heading">
          <h2 id="appearance-heading" className="mb-4 text-section-title">
            Appearance
          </h2>
          <Appearance />
        </section>
        <section aria-label="Tracking">
          <Link
            href="/settings/earnings-sources"
            data-testid="earnings-sources-link"
            className="flex min-h-14 items-center gap-3 border-y border-border py-3 hover:bg-accent"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-body-strong">Earnings sources</span>
              <span className="block text-small text-muted-foreground">Recurring pay you track, such as a salary</span>
            </span>
            <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
          </Link>
        </section>
      </div>
    </>
  );
}
