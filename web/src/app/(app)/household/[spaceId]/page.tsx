import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { FlashToast } from "@/components/households/flash-toast";
import { HouseholdView } from "@/components/households/household-view";
import { RetryButton } from "@/components/profile/retry-button";
import { FormMessage } from "@/components/ui/form-message";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchMe, fetchMembers, fetchSpace } from "@/lib/api-server";

export const metadata: Metadata = { title: "Household" };

/**
 * /household/[spaceId]: members and pending invitations on one page (docs/design/minimal-ui.md 10.4).
 * `/members` and `/invitations` redirect here (next.config.ts), so this page must never redirect back to them.
 */
async function HouseholdContent({ params }: { params: Promise<{ spaceId: string }> }) {
  await connection();
  const { spaceId } = await params;
  // The layout already looked the space up (cached per request), so this adds no request.
  const [lookup, members, me] = await Promise.all([fetchSpace(spaceId), fetchMembers(spaceId), fetchMe()]);
  if (lookup.status !== "ok" || lookup.space.type !== "household") return null; // the layout shows the not-found or error state
  if (!members || !me) {
    return (
      <div data-testid="members-error">
        <FormMessage kind="error">We could not load members just now.</FormMessage>
        <RetryButton />
      </div>
    );
  }
  return (
    <>
      <FlashToast />
      <HouseholdView spaceId={spaceId} householdName={lookup.space.name} viewerId={me.id} viewerRole={lookup.space.role} members={members} />
    </>
  );
}

function HouseholdFallback() {
  return (
    <div aria-busy="true" data-testid="members-loading">
      <p className="sr-only" role="status">
        Loading members
      </p>
      <Skeleton className="mb-3 h-7 w-32" />
      <div className="space-y-2">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    </div>
  );
}

export default function HouseholdPage({ params }: { params: Promise<{ spaceId: string }> }) {
  return (
    <Suspense fallback={<HouseholdFallback />}>
      <HouseholdContent params={params} />
    </Suspense>
  );
}
