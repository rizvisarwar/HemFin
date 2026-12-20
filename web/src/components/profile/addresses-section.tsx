"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { createBrowserApi, type AddressResponse } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { Row, RowList } from "@/components/ui/row-list";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { FormMessage } from "@/components/ui/form-message";
import { addressLines, MAX_ADDRESSES } from "@/lib/profile/address";
import { ADDRESS_LIMIT_MESSAGE, NETWORK_MESSAGE, parseProblem } from "@/lib/profile/problem";
import { AddressFormDialog } from "./address-form-dialog";

type Editing = { address: AddressResponse | null } | null;

/**
 * The user's addresses: cards on phone, a two-column grid from md up. Add and edit use a dialog
 * (a bottom sheet on phone), delete asks first. After each change the list is read again from the
 * API, so the auto-default rules stay the API's business. Addresses are never logged.
 */
export function AddressesSection({ initial }: { initial: AddressResponse[] }) {
  const router = useRouter();
  const heading = React.useRef<HTMLButtonElement>(null);
  const [list, setList] = React.useState(initial);
  const [editing, setEditing] = React.useState<Editing>(null);
  const [deleting, setDeleting] = React.useState<AddressResponse | null>(null);
  const [deleteBusy, setDeleteBusy] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string>();
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<{ kind: "error" | "success"; text: string } | null>(null);
  const cancelRef = React.useRef<HTMLButtonElement>(null);

  const full = list.length >= MAX_ADDRESSES;

  async function reload(): Promise<void> {
    try {
      const api = await createBrowserApi();
      const { data, response } = await api.GET("/api/v1/me/addresses");
      if (response.ok && data) {
        setList(data);
        return;
      }
    } catch {
      // fall through to a server refresh
    }
    router.refresh();
  }

  async function makeDefault(a: AddressResponse) {
    setMessage(null);
    setBusyId(a.id);
    try {
      const api = await createBrowserApi();
      const { response, error } = await api.POST("/api/v1/me/addresses/{address_id}/default", {
        params: { path: { address_id: a.id } },
      });
      if (response.ok) {
        await reload();
        setMessage({ kind: "success", text: `${a.label} is now your default address.` });
      } else {
        setMessage({ kind: "error", text: parseProblem(response.status, error).form ?? NETWORK_MESSAGE });
      }
    } catch {
      setMessage({ kind: "error", text: NETWORK_MESSAGE });
    }
    setBusyId(null);
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteError(undefined);
    setDeleteBusy(true);
    try {
      const api = await createBrowserApi();
      const { response, error } = await api.DELETE("/api/v1/me/addresses/{address_id}", {
        params: { path: { address_id: deleting.id } },
      });
      // 404 means it is already gone, which is what the user wanted.
      if (response.ok || response.status === 404) {
        const label = deleting.label;
        setDeleting(null);
        await reload();
        setMessage({ kind: "success", text: `${label} was deleted.` });
        heading.current?.focus(); // the deleted card (and the button that opened the dialog) is gone
      } else {
        setDeleteError(parseProblem(response.status, error).form ?? NETWORK_MESSAGE);
      }
    } catch {
      setDeleteError(NETWORK_MESSAGE);
    }
    setDeleteBusy(false);
  }

  return (
    <section aria-label="Addresses" className="mt-6" data-testid="addresses">
      <Disclosure id="addresses-list" label={`Addresses (${list.length})`} triggerRef={heading} keepMounted>
        <p className="text-small text-muted-foreground">Places you use for home, work or billing. One of them is your default.</p>

        <FormMessage kind={message?.kind ?? "info"} id="addresses-message">
          {message?.text}
        </FormMessage>
        {full ? (
          <p className="rounded-md bg-warning-subtle px-3 py-2 text-small text-warning" data-testid="address-limit">
            {ADDRESS_LIMIT_MESSAGE}
          </p>
        ) : null}

        {list.length === 0 ? (
          <div className="mt-3" data-testid="addresses-empty">
            <p className="text-body font-medium">No addresses yet</p>
            <p className="mt-1 text-body text-muted-foreground">Add your home address and any others you use. Your first one becomes the default.</p>
          </div>
        ) : (
          <RowList label="Your addresses" className="mt-2">
            {list.map((a) => {
              const lines = addressLines(a);
              return (
                <Row
                  key={a.id}
                  testId="address-card"
                  title={a.label}
                  trailing={
                    a.is_default ? (
                      <Badge variant="secondary">
                        <Star aria-hidden="true" data-icon="inline-start" />
                        Default
                      </Badge>
                    ) : undefined
                  }
                  // The street and city on one line, and the country always on the next (it is the last line and stays visible).
                  meta={
                    <>
                      <span className="block truncate">{lines.slice(0, -1).join(", ")}</span>
                      <span className="block truncate" data-testid="address-country">
                        {lines.at(-1)}
                      </span>
                    </>
                  }
                  footer={
                    <div className="-ml-4 flex flex-wrap gap-1">
                      {!a.is_default ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busyId !== null}
                          onClick={() => makeDefault(a)}
                          // The accessible name starts with the visible text (WCAG 2.5.3, Label in Name).
                          aria-label={busyId === a.id ? undefined : `Set as default: ${a.label}`}
                          aria-busy={busyId === a.id || undefined}
                        >
                          {busyId === a.id ? "Saving…" : "Set as default"}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setMessage(null);
                          setEditing({ address: a });
                        }}
                        aria-label={`Edit ${a.label}`}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => {
                          setMessage(null);
                          setDeleteError(undefined);
                          setDeleting(a);
                        }}
                        aria-label={`Delete ${a.label}`}
                      >
                        Delete
                      </Button>
                    </div>
                  }
                />
              );
            })}
          </RowList>
        )}

        <Button
          type="button"
          variant="secondary"
          className="mt-4 w-full sm:w-auto"
          disabled={full}
          onClick={() => {
            setMessage(null);
            setEditing({ address: null });
          }}
        >
          Add address
        </Button>
      </Disclosure>

      <AddressFormDialog
        key={editing?.address?.id ?? "new"}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        address={editing?.address ?? null}
        isFirst={list.length === 0}
        onSaved={async (kind) => {
          setEditing(null);
          await reload();
          setMessage({ kind: "success", text: kind === "added" ? "Address added." : "Address saved." });
        }}
      />

      <ResponsiveDialog
        alert
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        busy={deleteBusy}
        initialFocus={cancelRef}
        title="Delete this address?"
        description={
          deleting
            ? deleting.is_default
              ? `${deleting.label} is your default address. After deleting it you will have no default until you choose another. This cannot be undone.`
              : `${deleting.label} will be removed. This cannot be undone.`
            : undefined
        }
        footer={
          <>
            <Button type="button" variant="destructive" onClick={confirmDelete} disabled={deleteBusy} aria-busy={deleteBusy || undefined} data-testid="confirm-delete">
              {deleteBusy ? "Deleting…" : "Delete address"}
            </Button>
            <Button ref={cancelRef} type="button" variant="outline" onClick={() => setDeleting(null)} disabled={deleteBusy}>
              Cancel
            </Button>
          </>
        }
      >
        <FormMessage kind="error">{deleteError}</FormMessage>
      </ResponsiveDialog>
    </section>
  );
}
