"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { InvitationsView } from "@/components/invitations/invitations-view";
import type { MemberResponse, Role } from "@/lib/api";
import { canInvite } from "@/lib/households/households";
import { MembersView } from "./members-view";

/**
 * One page for a household (minimal-ui.md 10.4): the invite button, the members, the pending invitations
 * behind a disclosure, and a link to the household settings. Members and invitations were two tabs before.
 * Members (the role) cannot invite, so they see the list and the settings link only.
 */
export function HouseholdView({
  spaceId,
  householdName,
  viewerId,
  viewerRole,
  members,
}: {
  spaceId: string;
  householdName: string;
  viewerId: string;
  viewerRole: Role;
  members: MemberResponse[];
}) {
  const settings = (
    <Link
      href={`/household/${spaceId}/settings`}
      data-testid="household-settings-link"
      className="flex min-h-14 items-center gap-3 border-y border-border py-3 hover:bg-muted/50"
    >
      <span className="min-w-0 flex-1 text-body-strong">Household settings</span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
  const list = (onInvite?: () => void) => (
    <MembersView spaceId={spaceId} householdName={householdName} viewerId={viewerId} viewerRole={viewerRole} members={members} onInvite={onInvite} />
  );

  if (!canInvite(viewerRole)) {
    return (
      <div className="space-y-10" data-testid="household-page">
        {list()}
        {settings}
      </div>
    );
  }

  return (
    <InvitationsView spaceId={spaceId}>
      {({ openInvite, button, notice, pending }) => (
        <div className="space-y-10" data-testid="household-page">
          <div>
            {/* With only the owner in the household the empty state under Members has the one primary "Invite someone". */}
            {members.length > 1 ? button : null}
            {notice}
          </div>
          {list(openInvite)}
          {pending}
          {settings}
        </div>
      )}
    </InvitationsView>
  );
}
