"use client";

import * as React from "react";
import { useCooldown } from "@/components/auth/cooldown";
import { Field } from "@/components/ui/field";
import { useFocusFirstInvalid } from "@/components/auth/form-parts";
import { useFormat } from "@/components/format-provider";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { FormMessage } from "@/components/ui/form-message";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Row, RowList } from "@/components/ui/row-list";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { createBrowserApi, type InvitationResponse } from "@/lib/api";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { ROLE_COPY } from "@/components/households/member-dialogs";
import { ROLE_LABEL } from "@/lib/households/households";
import {
  dateLabel,
  displayStatus,
  isActionable,
  mergeInvitations,
  nowMs,
  parseRetryAfter,
  problemCode,
  resendLimit,
  validateInviteEmail,
  waitLabel,
  type ResendLimit,
} from "@/lib/invitations/invitations";
import { NETWORK_MESSAGE, parseProblem } from "@/lib/profile/problem";

const PAGE_SIZE = 20;

const COPY = {
  notSent: "We saved the invitation but couldn't send the email. Try Resend in a moment.",
  unavailable: "Invitations are not available right now. Try again later.",
  forbidden: "You no longer have permission to invite people.",
  alreadyMember: "This person is already a member of the household.",
  alreadyInvited: "There is already a pending invitation for this address. Resend it or revoke it below.",
  gone: "That invitation is no longer pending.",
  listFailed: "We could not load invitations just now.",
  moreFailed: "We could not load more invitations. Try again.",
  actionFailed: "We could not do that. Refresh the page and try again.",
} as const;

type Kind = "success" | "error" | "info";
interface Notice {
  kind: Kind;
  text: string;
}
interface RowState {
  busy?: "resend" | "revoke";
  message?: Notice;
  /** What the row's polite live region says (see `RowLive`). */
  announce?: string;
  /** Set by a 429: when it arrived and what the wait is. */
  limit?: { at: number; limit: ResendLimit };
}

/** The message for a refused invitation call. Never includes anything the user typed beyond what the API echoes. */
function refusal(status: number, error: unknown): Notice {
  const code = problemCode(error);
  if (code === "email_not_sent") return { kind: "info", text: COPY.notSent };
  if (status === 503) return { kind: "error", text: COPY.unavailable };
  if (status === 403) return { kind: "error", text: COPY.forbidden };
  if (status === 409) return { kind: "error", text: COPY.gone };
  if (status === 401) return { kind: "error", text: parseProblem(401, error).form ?? COPY.actionFailed };
  return { kind: "error", text: COPY.actionFailed };
}

export interface InvitationParts {
  /** Opens the invite dialog (for an empty state's own button). */
  openInvite: () => void;
  /** The "Invite someone" button. */
  button: React.ReactNode;
  /** The notice that follows a send (a live region, empty until then). */
  notice: React.ReactNode;
  /** The "Pending invitations (n)" disclosure. */
  pending: React.ReactNode;
}

/**
 * Invitations for one household, merged into the household page (minimal-ui.md 10.4, households.md 6.4 and
 * 6.6). The state lives here: an "Invite someone" button that opens a dialog (email, role, send), and a
 * "Pending invitations (n)" disclosure with Resend and Revoke on each row. Accepted, declined and revoked
 * invitations are history and are not listed. The page decides where each part goes (`children`). Only owners
 * and admins render this (the page checks), and the API stays the authority: a refusal shows its message.
 */
export function InvitationsView({ spaceId, children }: { spaceId: string; children: (parts: InvitationParts) => React.ReactNode }) {
  const hydrated = useHydrated(); // buttons stay disabled until their click handlers exist
  const { date } = useFormat();
  const heading = React.useRef<HTMLButtonElement>(null);
  const alive = React.useRef(true);

  const [items, setItems] = React.useState<InvitationResponse[]>([]);
  const [cursor, setCursor] = React.useState<string | null>(null);
  const [load, setLoad] = React.useState<"loading" | "ready" | "error">("loading");
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [moreError, setMoreError] = React.useState(false);
  // The clock at the last load, so expiry is judged without reading the time while rendering.
  const [loadedAt, setLoadedAt] = React.useState(0);

  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [inviteKey, setInviteKey] = React.useState(0);
  const [pendingOpen, setPendingOpen] = React.useState(false);
  const [notice, setNotice] = React.useState<Notice | null>(null);

  const [rows, setRows] = React.useState<Record<string, RowState>>({});
  const [listNotice, setListNotice] = React.useState<string | null>(null);
  const [revoking, setRevoking] = React.useState<{ inv: InvitationResponse; open: boolean; key: number } | null>(null);
  const revokeOpener = React.useRef<HTMLElement | null>(null);
  const revoked = React.useRef(false);
  const seq = React.useRef(0);

  React.useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // `#pending` (the old /invitations address redirects here) opens the disclosure and scrolls to it.
  React.useEffect(() => {
    function fromHash() {
      if (window.location.hash !== "#pending") return;
      setPendingOpen(true);
      requestAnimationFrame(() => document.getElementById("pending")?.scrollIntoView({ block: "start" }));
    }
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  const setRow = React.useCallback((id: string, patch: RowState | null) => {
    setRows((all) => {
      const next = { ...all };
      if (patch === null) delete next[id];
      else next[id] = patch;
      return next;
    });
  }, []);

  /** Reads the first page (replacing the list). Used on mount, Retry, and after a change the page cannot predict. */
  const reload = React.useCallback(async () => {
    setLoad((s) => (s === "ready" ? s : "loading"));
    try {
      const api = await createBrowserApi();
      const { data, response } = await api.GET("/api/v1/spaces/{space_id}/invitations", {
        params: { path: { space_id: spaceId }, query: { limit: PAGE_SIZE } },
        cache: "no-store",
      });
      if (!alive.current) return;
      if (response.ok && data) {
        setItems(data.items);
        setCursor(data.next_cursor ?? null);
        setMoreError(false);
        setLoadedAt(nowMs());
        setLoad("ready");
      } else setLoad((s) => (s === "ready" ? s : "error"));
    } catch {
      if (alive.current) setLoad((s) => (s === "ready" ? s : "error"));
    }
  }, [spaceId]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first read happens in the browser after the page is on screen
    void reload();
  }, [reload]);

  async function showMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(false);
    try {
      const api = await createBrowserApi();
      const { data, response } = await api.GET("/api/v1/spaces/{space_id}/invitations", {
        params: { path: { space_id: spaceId }, query: { limit: PAGE_SIZE, cursor } },
        cache: "no-store",
      });
      if (response.ok && data) {
        setItems((all) => mergeInvitations(all, data.items));
        setCursor(data.next_cursor ?? null);
        setLoadedAt(nowMs());
      } else setMoreError(true);
    } catch {
      setMoreError(true);
    }
    setLoadingMore(false);
  }

  async function resend(inv: InvitationResponse) {
    if (rows[inv.id]?.busy) return;
    setRow(inv.id, { busy: "resend" });
    try {
      const api = await createBrowserApi();
      const { data, error, response } = await api.POST("/api/v1/spaces/{space_id}/invitations/{invitation_id}/resend", {
        params: { path: { space_id: spaceId, invitation_id: inv.id } },
      });
      if (response.ok && data) {
        setItems((all) => all.map((i) => (i.id === data.id ? data : i)));
        setLoadedAt(nowMs());
        const text = "Invitation resent. The old link no longer works.";
        setRow(inv.id, { message: { kind: "success", text }, announce: text });
      } else if (response.status === 429) {
        const wait = resendLimit(parseRetryAfter(response.headers.get("Retry-After")));
        setRow(inv.id, {
          limit: { at: nowMs(), limit: wait },
          message: wait.kind === "text" ? { kind: "error", text: wait.text } : undefined,
          // Once, when the wait starts; the end is announced by `onLimitEnd`.
          announce: wait.kind === "text" ? wait.text : `You can resend in ${waitLabel(wait.seconds)}.`,
        });
      } else {
        const refused = refusal(response.status, error);
        setRow(inv.id, { message: refused, announce: refused.text });
        // Gone or not found: the list is out of date. email_not_sent: the row's dates changed.
        if (response.status === 409 || response.status === 404 || problemCode(error) === "email_not_sent") void reload();
      }
    } catch {
      setRow(inv.id, { message: { kind: "error", text: NETWORK_MESSAGE }, announce: NETWORK_MESSAGE });
    }
  }

  function openRevoke(inv: InvitationResponse) {
    revokeOpener.current = document.activeElement as HTMLElement | null;
    revoked.current = false;
    setListNotice(null);
    setRevoking({ inv, open: true, key: ++seq.current });
  }
  const closeRevoke = () => setRevoking((r) => (r ? { ...r, open: false } : r));

  function onRevoked(inv: InvitationResponse) {
    revoked.current = true;
    setItems((all) =>
      all.map((i) => (i.id === inv.id ? { ...i, status: "revoked", responded_at: new Date(nowMs()).toISOString() } : i)),
    );
    setLoadedAt(nowMs());
    setRow(inv.id, null);
    setListNotice("Invitation revoked.");
    closeRevoke();
  }

  // Focus: after a revoke the row's buttons are gone, so go to the disclosure's button.
  const revokeFinalFocus = () =>
    revoked.current ? heading.current : revokeOpener.current?.isConnected ? revokeOpener.current : heading.current;

  const statusOf = (inv: InvitationResponse) => displayStatus(inv, loadedAt);
  const pendingItems = items.filter((inv) => isActionable(statusOf(inv)));
  const count = `${pendingItems.length}${cursor ? "+" : ""}`;
  const label = load === "ready" ? `Pending invitations (${count})` : "Pending invitations";

  function openInvite() {
    setNotice(null);
    setInviteKey((n) => n + 1);
    setInviteOpen(true);
  }

  const button = (
    <Button type="button" className="w-full md:w-auto" disabled={!hydrated} onClick={openInvite} data-testid="invite-someone">
      Invite someone
    </Button>
  );
  const sentNotice = (
    <div className={notice ? "mt-3" : undefined}>
      <FormMessage kind={notice?.kind ?? "info"} id="invite-notice">
        {notice?.text}
      </FormMessage>
    </div>
  );

  const pending = (
    <div id="pending" className="scroll-mt-6" data-testid="invitations">
      <Disclosure id="pending-invitations" label={label} open={pendingOpen} onOpenChange={setPendingOpen} testId="pending-disclosure" keepMounted triggerRef={heading}>
        <section aria-label="Pending invitations" aria-busy={load === "loading" || undefined}>
          <div className={listNotice ? "mb-3" : undefined}>
            <FormMessage kind="success" id="invitations-list-notice">
              {listNotice}
            </FormMessage>
          </div>

          {load === "loading" ? (
            <div data-testid="invitations-loading">
              <p className="sr-only" role="status">
                Loading invitations
              </p>
              <div className="space-y-2">
                {[0, 1].map((i) => (
                  <Skeleton key={i} className="h-14 w-full" />
                ))}
              </div>
            </div>
          ) : null}

          {load === "error" ? (
            <div className="space-y-3" data-testid="invitations-error">
              <FormMessage kind="error">{COPY.listFailed}</FormMessage>
              <Button type="button" variant="outline" onClick={() => void reload()} disabled={!hydrated}>
                Retry
              </Button>
            </div>
          ) : null}

          {load === "ready" && pendingItems.length === 0 && !cursor ? (
            <p className="text-body text-muted-foreground" data-testid="invitations-empty">
              No pending invitations.
            </p>
          ) : null}

          {load === "ready" && pendingItems.length > 0 ? (
            <RowList label="Pending invitations">
              {pendingItems.map((inv) => {
                const status = statusOf(inv);
                const state = rows[inv.id];
                return (
                  <Row
                    key={inv.id}
                    testId="invitation-row"
                    wrapTitle
                    title={<span data-testid="invitation-email">{inv.email}</span>}
                    meta={`${ROLE_LABEL[inv.role]} · ${dateLabel(inv, status, date)}`}
                    extra={status === "expired" ? <StatusChip status={status} /> : undefined}
                    footer={
                      <div className="space-y-2">
                        <RowLive text={state?.announce} />
                        {state?.message || state?.limit ? <RowMessage state={state} id={`row-message-${inv.id}`} /> : null}
                        <div className="-ml-3 flex gap-1">
                          <RowActions
                            inv={inv}
                            state={state}
                            enabled={hydrated}
                            messageId={`row-message-${inv.id}`}
                            onResend={() => resend(inv)}
                            onRevoke={() => openRevoke(inv)}
                            onLimitEnd={() => setRow(inv.id, { announce: "You can resend now." })}
                          />
                        </div>
                      </div>
                    }
                  />
                );
              })}
            </RowList>
          ) : null}

          {load === "ready" && cursor ? (
            <div className="mt-3 space-y-3">
              {moreError ? <FormMessage kind="error">{COPY.moreFailed}</FormMessage> : null}
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                onClick={showMore}
                disabled={!hydrated}
                aria-disabled={loadingMore || undefined}
                aria-busy={loadingMore || undefined}
                data-testid="show-more"
              >
                {loadingMore ? "Loading…" : "Show more invitations"}
              </Button>
            </div>
          ) : null}
        </section>
      </Disclosure>
    </div>
  );

  return (
    <>
      {children({ openInvite, button, notice: sentNotice, pending })}

      <InviteDialog
        key={inviteKey}
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        spaceId={spaceId}
        onSent={(created) => {
          setItems((all) => mergeInvitations([created], all));
          setLoadedAt(nowMs());
          setPendingOpen(true);
          setNotice({ kind: "success", text: `Invitation sent to ${created.email}. The link works for 7 days.` });
          setInviteOpen(false);
        }}
        onSavedNotSent={() => {
          // The invitation was saved even though the email was not: show its row, with Resend.
          setPendingOpen(true);
          setNotice({ kind: "info", text: COPY.notSent });
          setInviteOpen(false);
          void reload();
        }}
      />

      {revoking ? (
        <RevokeDialog
          key={revoking.key}
          open={revoking.open}
          onOpenChange={(open) => (open ? undefined : closeRevoke())}
          spaceId={spaceId}
          invitation={revoking.inv}
          onDone={() => onRevoked(revoking.inv)}
          onStale={() => {
            closeRevoke();
            void reload();
          }}
          finalFocus={revokeFinalFocus}
        />
      ) : null}
    </>
  );
}

/** The invite dialog: email, role (a native select, Member by default), and send. The privacy line is in it too. */
function InviteDialog({
  open,
  onOpenChange,
  spaceId,
  onSent,
  onSavedNotSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  spaceId: string;
  onSent: (created: InvitationResponse) => void;
  onSavedNotSent: () => void;
}) {
  const hydrated = useHydrated();
  const form = React.useRef<HTMLFormElement>(null);
  const pressing = React.useRef(false);
  const [emailError, setEmailError] = React.useState<string>();
  const [notice, setNotice] = React.useState<Notice | null>(null);
  const [sending, setSending] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  const [role, setRole] = React.useState<"member" | "admin">("member");
  useFocusFirstInvalid(form, attempt);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    const data = new FormData(e.currentTarget);
    const email = String(data.get("invite-email") ?? "").trim();
    const role = data.get("role") === "admin" ? "admin" : "member";
    const invalid = validateInviteEmail(email);
    setNotice(null);
    if (invalid) {
      setEmailError(invalid);
      setAttempt((n) => n + 1);
      return;
    }
    setEmailError(undefined);
    setSending(true);
    try {
      const api = await createBrowserApi();
      const {
        data: created,
        error,
        response,
      } = await api.POST("/api/v1/spaces/{space_id}/invitations", {
        params: { path: { space_id: spaceId } },
        body: { email, role },
      });
      if (response.ok && created) {
        onSent(created);
        return;
      } else if (response.status === 409 && problemCode(error) === "already_member") {
        setEmailError(COPY.alreadyMember);
        setAttempt((n) => n + 1);
      } else if (response.status === 409 && problemCode(error) === "already_invited") {
        setEmailError(COPY.alreadyInvited);
        setAttempt((n) => n + 1);
      } else if (response.status === 422) {
        setEmailError(validateInviteEmail(email) ?? "Enter an email address like name@example.com.");
        setAttempt((n) => n + 1);
      } else if (problemCode(error) === "email_not_sent") {
        onSavedNotSent();
        return;
      } else {
        setNotice(refusal(response.status, error));
      }
    } catch {
      setNotice({ kind: "error", text: NETWORK_MESSAGE });
    }
    setSending(false);
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      busy={sending}
      title="Invite someone"
      description="They get an email with a link that works for 7 days. They see only what you share."
      footer={
        <Button
          type="submit"
          form="invite-form"
          disabled={!hydrated}
          aria-disabled={sending || undefined}
          aria-busy={sending || undefined}
          onPointerDown={() => (pressing.current = true)}
          onClick={() => (pressing.current = false)}
          data-testid="send-invitation"
        >
          {sending ? "Sending…" : "Send invitation"}
        </Button>
      }
    >
      {/* method="post": if the form is ever submitted without JavaScript, nothing goes into the URL. */}
      <form id="invite-form" ref={form} method="post" noValidate onSubmit={onSubmit} aria-busy={sending || undefined} className="space-y-4" data-testid="invite-form">
        <FormMessage kind={notice?.kind ?? "info"} id="invite-dialog-notice">
          {notice?.text}
        </FormMessage>
        {/* The error line keeps its height whether or not a message shows, so a blur message never moves
            the Send button out from under a tap (Safari blurs on tap). */}
        <div className="[&_#invite-email-error]:min-h-5">
          <Field
            id="invite-email"
            label="Email address"
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="send"
            placeholder="name@example.com"
            hint="They need to use this address to accept."
            error={emailError}
            // A press on Send blurs the field first, and Safari gives no relatedTarget: the press is recorded on pointerdown.
            onFocus={() => (pressing.current = false)}
            onBlur={(e) => {
              if (pressing.current) return;
              setEmailError(validateInviteEmail(e.currentTarget.value) ?? undefined);
            }}
            onInput={(e) => emailError && setEmailError(validateInviteEmail(e.currentTarget.value) ?? undefined)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="invite-role" className="text-body">
            Role
          </Label>
          <NativeSelect id="invite-role" name="role" value={role} onChange={(e) => setRole(e.target.value === "admin" ? "admin" : "member")} aria-describedby="invite-role-help">
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </NativeSelect>
          <p id="invite-role-help" className="text-small text-muted-foreground">
            {ROLE_COPY[role].help}
          </p>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

/** Resend and Revoke for one pending or expired row. Resend stays off while a 429 countdown runs. */
function RowActions({
  inv,
  state,
  enabled,
  messageId,
  onResend,
  onRevoke,
  onLimitEnd,
}: {
  inv: InvitationResponse;
  state?: RowState;
  enabled: boolean;
  /** The id of the row's visible message, which says why Resend is held off. */
  messageId: string;
  onResend: () => void;
  onRevoke: () => void;
  onLimitEnd: () => void;
}) {
  const waiting = useWait(state, onLimitEnd) > 0;
  const busy = state?.busy;
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={!enabled || busy === "revoke"}
        // aria-disabled (not disabled) keeps focus on the button while it is busy or waiting.
        aria-disabled={busy === "resend" || waiting || undefined}
        aria-describedby={waiting || state?.limit ? messageId : undefined}
        aria-busy={busy === "resend" || undefined}
        aria-label={`Resend invitation to ${inv.email}`}
        onClick={() => {
          if (busy || waiting) return;
          onResend();
        }}
        data-testid="resend"
      >
        {busy === "resend" ? "Sending…" : "Resend"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-destructive hover:text-destructive"
        disabled={!enabled || busy === "resend"}
        aria-label={`Revoke invitation to ${inv.email}`}
        onClick={onRevoke}
        data-testid="revoke"
      >
        Revoke
      </Button>
    </>
  );
}

/** Seconds left of a 429 countdown (0 when none or over). `onEnd` runs once when it reaches 0. */
function useWait(state: RowState | undefined, onEnd?: () => void): number {
  const limit = state?.limit;
  const countdown = limit?.limit.kind === "countdown" ? limit : undefined;
  const { remaining } = useCooldown(countdown?.at ?? null, countdown?.limit.kind === "countdown" ? countdown.limit.seconds : 0);
  const ended = React.useRef(false);
  React.useEffect(() => {
    if (!countdown) {
      ended.current = false;
      return;
    }
    // Only the first time the wait is over for this 429; `useCooldown` starts at the full wait.
    if (remaining <= 0 && !ended.current) {
      ended.current = true;
      onEnd?.();
    }
  }, [countdown, remaining, onEnd]);
  return countdown ? remaining : 0;
}

const TONE: Record<Kind, string> = {
  success: "bg-success-subtle text-success",
  error: "bg-destructive-subtle text-destructive",
  info: "bg-accent text-accent-foreground",
};

/**
 * The row's visible message: a success, an error, or the resend countdown. It is not a live region
 * itself (the countdown would be read out every second); `RowLive` announces each outcome once.
 */
function RowMessage({ state, id }: { state: RowState; id: string }) {
  const remaining = useWait(state);
  if (state.limit?.limit.kind === "countdown" && remaining > 0) {
    // A wait is advice, not a failure: warning colours, not error red.
    return (
      <p id={id} className="rounded-md bg-warning-subtle px-3 py-2 text-small text-warning" data-testid="resend-wait">
        You can resend this invitation again in {waitLabel(remaining)}.
      </p>
    );
  }
  if (!state.message) return null;
  const tone = state.limit ? "bg-warning-subtle text-warning" : TONE[state.message.kind];
  return (
    <p id={id} className={`rounded-md px-3 py-2 text-small ${tone}`} data-testid="row-message">
      {state.message.text}
    </p>
  );
}

/**
 * The row's polite live region. It is in the DOM from the first render (a region added together with
 * its text is often not announced) and its text changes once per outcome: a resend result, the start
 * of a wait, and the end of it. Never on every tick of the countdown.
 */
function RowLive({ text }: { text?: string }) {
  return (
    <p className="sr-only" role="status" aria-live="polite" data-testid="row-live">
      {text}
    </p>
  );
}

/** Revoke a pending invitation (alert dialog: focus starts on Cancel). */
function RevokeDialog({
  open,
  onOpenChange,
  spaceId,
  invitation,
  onDone,
  onStale,
  finalFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  spaceId: string;
  invitation: InvitationResponse;
  onDone: () => void;
  /** The invitation is no longer pending (someone else acted): close and reload the list. */
  onStale: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const cancel = React.useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string>();

  async function revoke() {
    setBusy(true);
    setError(undefined);
    try {
      const api = await createBrowserApi();
      const { error: problem, response } = await api.DELETE("/api/v1/spaces/{space_id}/invitations/{invitation_id}", {
        params: { path: { space_id: spaceId, invitation_id: invitation.id } },
      });
      if (response.ok) {
        onDone();
        return;
      }
      if (response.status === 409 || response.status === 404) {
        onStale();
        return;
      }
      setError(refusal(response.status, problem).text);
    } catch {
      setError("We could not revoke that invitation. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <ResponsiveDialog
      alert
      open={open}
      onOpenChange={onOpenChange}
      busy={busy}
      title="Revoke this invitation?"
      description={`${invitation.email} can no longer use the link. You can invite them again later.`}
      initialFocus={cancel}
      finalFocus={finalFocus}
      footer={
        <>
          <Button type="button" variant="destructive" onClick={revoke} disabled={busy} aria-busy={busy || undefined} data-testid="confirm-revoke">
            {busy ? "Revoking…" : "Revoke invitation"}
          </Button>
          <Button ref={cancel} type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
        </>
      }
    >
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </ResponsiveDialog>
  );
}
