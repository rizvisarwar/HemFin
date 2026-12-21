"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Mail, MoreHorizontal } from "lucide-react";
import { useFormat } from "@/components/format-provider";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/form-message";
import { Row, RowList } from "@/components/ui/row-list";
import { RoleBadge } from "@/components/ui/status-chip";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import type { MemberResponse, Role } from "@/lib/api";
import { displayName, memberActions, sortMembers } from "@/lib/households/households";
import { ChangeRoleDialog, RemoveMemberDialog, TransferOwnershipDialog } from "./member-dialogs";

type DialogState = { kind: "role" | "remove" | "transfer"; member: MemberResponse; open: boolean; key: number } | null;

/**
 * The members of a household as a row list (minimal-ui.md 10.4): name, the role, and a row menu with
 * "Change role" and "Remove from household". Owners and admins change roles and remove people; only the owner
 * transfers ownership (from the role dialog). The UI hides actions a role cannot use (`memberActions`), and the
 * API stays the authority: a refusal shows its message in the dialog.
 */
export function MembersView({
  spaceId,
  householdName,
  viewerId,
  viewerRole,
  members,
  onInvite,
}: {
  spaceId: string;
  householdName: string;
  viewerId: string;
  viewerRole: Role;
  members: MemberResponse[];
  /** Set when the viewer can invite: the empty state's one primary button opens the invite dialog. */
  onInvite?: () => void;
}) {
  const router = useRouter();
  const hydrated = useHydrated(); // buttons stay disabled until their click handlers exist
  const { date } = useFormat();
  const heading = React.useRef<HTMLHeadingElement>(null);
  const opener = React.useRef<HTMLElement | null>(null);
  // The row menu button that was last pressed: the one that gets focus back when its dialog is cancelled.
  const menuButton = React.useRef<HTMLElement | null>(null);
  const succeeded = React.useRef(false);
  const seq = React.useRef(0);
  const [dialog, setDialog] = React.useState<DialogState>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  const sorted = sortMembers(members);

  function openDialog(kind: "role" | "remove" | "transfer", member: MemberResponse, trigger?: HTMLElement | null) {
    // Remember the row's menu button, so Cancel can return focus to it (the menu item itself is gone by then).
    if (trigger) opener.current = trigger;
    succeeded.current = false;
    setMessage(null);
    setDialog({ kind, member, open: true, key: ++seq.current });
  }

  function closeDialog() {
    setDialog((d) => (d ? { ...d, open: false } : d));
  }

  function done(text: string) {
    succeeded.current = true;
    setMessage(text);
    closeDialog();
    router.refresh(); // re-reads the members, and the shell's spaces (the viewer's own role may have changed)
  }

  // After a success the row (and the button that opened the dialog) may be gone: go to the heading.
  const finalFocus = () => (succeeded.current ? heading.current : opener.current?.isConnected ? opener.current : heading.current);

  function rowMenu(member: MemberResponse) {
    const actions = memberActions(viewerRole, viewerId, member);
    if (!actions.changeRole && !actions.remove) return undefined;
    const name = displayName(member);
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={!hydrated}
              aria-label={`Actions for ${name}`}
              data-testid="member-menu"
              onClick={(e) => (menuButton.current = e.currentTarget)}
            />
          }
        >
          <MoreHorizontal aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {actions.changeRole ? (
            <DropdownMenuItem className="min-h-11 px-3 text-base" onClick={() => openDialog("role", member, menuButton.current)}>
              Change role
            </DropdownMenuItem>
          ) : null}
          {actions.remove ? (
            <DropdownMenuItem className="min-h-11 px-3 text-base text-destructive" onClick={() => openDialog("remove", member, menuButton.current)}>
              Remove from household
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <section aria-labelledby="members-heading" data-testid="members">
      <h2 id="members-heading" ref={heading} tabIndex={-1} className="text-section-title outline-none">
        Members ({members.length})
      </h2>
      {/* households.md 6.3: who manages access, and the privacy note about the email addresses shown in the rows. */}
      <p className="mt-1 text-body text-muted-foreground">Owners and admins manage who has access.</p>
      <p className="mt-1 text-small text-muted-foreground" data-testid="email-note">
        Email addresses are shown to members of this household only.
      </p>

      <div className={message ? "mt-3" : undefined}>
        <FormMessage kind="success" id="members-message">
          {message}
        </FormMessage>
      </div>

      <RowList label="Members" className="mt-2">
        {sorted.map((m) => {
          const name = displayName(m);
          const you = m.user_id === viewerId;
          return (
            <Row
              key={m.user_id}
              testId="member-row"
              title={
                <>
                  <span data-testid="member-name">{name}</span>
                  {you ? <span className="font-normal text-muted-foreground"> (you)</span> : null}
                </>
              }
              meta={[name !== m.email ? m.email : "", `Joined ${date(m.joined_at)}`].filter(Boolean).join(" · ")}
              trailing={<RoleBadge role={m.role} />}
              actions={rowMenu(m)}
            />
          );
        })}
      </RowList>

      {members.length === 1 ? (
        <div className="mt-6" data-testid="only-owner">
          <EmptyState
            variant="inline"
            icon={Mail}
            titleAs="h3"
            title="Only you are here for now"
            description="Invite a partner or family member by email. They see only what you share."
            primaryAction={onInvite ? { label: "Invite someone", onClick: onInvite, disabled: !hydrated } : undefined}
          />
        </div>
      ) : null}

      {dialog?.kind === "role" ? (
        <ChangeRoleDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={(open) => (open ? undefined : closeDialog())}
          spaceId={spaceId}
          householdName={householdName}
          member={dialog.member}
          onDone={done}
          finalFocus={finalFocus}
          onTransfer={() => openDialog("transfer", dialog.member)}
        />
      ) : null}
      {dialog?.kind === "remove" ? (
        <RemoveMemberDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={(open) => (open ? undefined : closeDialog())}
          spaceId={spaceId}
          householdName={householdName}
          member={dialog.member}
          onDone={done}
          finalFocus={finalFocus}
        />
      ) : null}
      {dialog?.kind === "transfer" ? (
        <TransferOwnershipDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={(open) => (open ? undefined : closeDialog())}
          spaceId={spaceId}
          householdName={householdName}
          member={dialog.member}
          onDone={done}
          finalFocus={finalFocus}
        />
      ) : null}
    </section>
  );
}
