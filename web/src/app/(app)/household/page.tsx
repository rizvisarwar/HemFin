import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Users } from "lucide-react";
import { FlashMessage } from "@/components/households/flash-message";
import { PersonalRow } from "@/components/households/personal-row";
import { PageHeader } from "@/components/layout/page-header";
import { RetryButton } from "@/components/profile/retry-button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/form-message";
import { Row, RowList } from "@/components/ui/row-list";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchSpaces } from "@/lib/api-server";
import { compareNames, memberCountLabel, ROLE_LABEL } from "@/lib/households/households";

export const metadata: Metadata = { title: "Household" };

/**
 * The list (docs/design/minimal-ui.md 10.4): "Personal" (a tap opens the personal Overview) and each household
 * with its member count and your role as meta text. Creating a household is in the space switcher's footer, and
 * the empty state below, so the list has no button of its own.
 */
async function HouseholdList() {
  // Request-time work (session, API call) must come after a dynamic API (see HEM-007).
  await connection();
  const spaces = await fetchSpaces();
  if (!spaces) {
    return (
      <div data-testid="list-error">
        <FormMessage kind="error">We could not load your households just now.</FormMessage>
        <RetryButton />
      </div>
    );
  }
  const households = spaces.filter((s) => s.type === "household").sort((a, b) => compareNames(a.name, b.name));
  const personal = spaces.find((s) => s.type === "personal");
  if (households.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="Share with your family"
        description="Invite a partner or family member by email. They see only what you share."
        primaryAction={{ label: "Create a household", href: "/household/new" }}
      />
    );
  }
  return (
    <section aria-labelledby="households-heading">
      <h2 id="households-heading" className="sr-only">
        Your spaces
      </h2>
      <RowList label="Households" testId="household-list">
        {personal ? <PersonalRow personalId={personal.id} /> : null}
        {households.map((h) => (
          <Row
            key={h.id}
            testId="household-row"
            href={`/household/${h.id}`}
            title={h.name}
            meta={`${memberCountLabel(h.member_count)} · ${ROLE_LABEL[h.role]}`}
            label={`${h.name}, ${memberCountLabel(h.member_count)}, ${ROLE_LABEL[h.role]}`}
          />
        ))}
      </RowList>
    </section>
  );
}

function ListFallback() {
  return (
    <div aria-busy="true" data-testid="list-loading">
      <p className="sr-only" role="status">
        Loading your households
      </p>
      <div className="space-y-2">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    </div>
  );
}

export default function HouseholdsPage() {
  return (
    <>
      {/* The list spans spaces, so it has no space badge (docs/design/households.md D15). */}
      <PageHeader title="Household" />
      <FlashMessage />
      <Suspense fallback={<ListFallback />}>
        <HouseholdList />
      </Suspense>
    </>
  );
}
