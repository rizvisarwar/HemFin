"use client";

import * as React from "react";
import Link from "next/link";
import { CircleUser, LogOut, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { accountLabel, initials, type ShellUser } from "@/lib/account";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SignOutForm } from "./sign-out-form";

export interface AccountMenuProps {
  user: ShellUser;
  /**
   * `sheet`: the phone top bar. An avatar button opens a bottom sheet titled "Account".
   * `popover`: the tablet rail and the desktop sidebar. The button opens a menu above it. The
   * first name beside the avatar is shown while the sidebar is expanded (`sb-open:`).
   */
  variant: "sheet" | "popover";
  className?: string;
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-small font-medium text-foreground"
    >
      {initials(name)}
    </span>
  );
}

const rowClass =
  "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-body text-foreground hover:bg-accent focus-visible:bg-accent";

/** Name and email, read only. The email is shown here and nowhere else in the shell (minimal-ui.md 8.6). */
function Identity({ user }: { user: ShellUser }) {
  return (
    <div className="min-w-0 px-3 pb-2 pt-1">
      {user.name ? <p className="truncate text-body-strong">{user.name}</p> : null}
      {/* Wraps, so a long address is shown in full (it is the only place the email appears). */}
      <p className="text-small text-muted-foreground [overflow-wrap:anywhere]">{user.email}</p>
    </div>
  );
}

/**
 * The account menu: Profile, Settings, Sign out (docs/design/minimal-ui.md 8.6). Sign out needs no
 * confirmation: it is reversible and nothing is lost.
 */
export function AccountMenu({ user, variant, className }: AccountMenuProps) {
  const [open, setOpen] = React.useState(false);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const popup = React.useRef<HTMLDivElement>(null);
  const shown = accountLabel(user.name);
  const label = user.name ? `Account menu, ${shown}` : "Account menu";

  React.useEffect(() => {
    // Opening the popover puts focus on its first item.
    if (open && variant === "popover") popup.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open, variant]);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const items = Array.from(popup.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const at = items.findIndex((i) => i === document.activeElement);
    const go = (i: number) => items[(i + items.length) % items.length]?.focus();
    switch (e.key) {
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        close(true);
        break;
      case "ArrowDown":
        e.preventDefault();
        go(at + 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        go(at < 0 ? items.length - 1 : at - 1);
        break;
      case "Home":
        e.preventDefault();
        go(0);
        break;
      case "End":
        e.preventDefault();
        go(items.length - 1);
        break;
      case "Tab":
        setOpen(false); // no focus trap: the menu closes and focus moves on
        break;
    }
  }

  const button = (
    <button
      ref={trigger}
      type="button"
      aria-label={label}
      aria-haspopup={variant === "popover" ? "menu" : "dialog"}
      aria-expanded={open}
      data-testid={variant === "popover" ? "account-button" : "account-button-phone"}
      onClick={() => setOpen((o) => !o)}
      className={cn(
        "inline-flex min-h-11 items-center gap-3 rounded-full text-body transition-colors duration-150 ease-out hover:bg-accent",
        variant === "sheet" ? "size-11 justify-center" : "w-full rounded-lg px-1 sb-closed:size-11 sb-closed:justify-center sb-closed:px-0",
        className,
      )}
    >
      <Avatar name={user.name || user.email} />
      {variant === "popover" ? <span className="min-w-0 flex-1 truncate text-left sb-closed:hidden">{shown}</span> : null}
    </button>
  );

  if (variant === "sheet") {
    return (
      <>
        {button}
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="bottom" className="pb-[env(safe-area-inset-bottom)]" data-testid="account-sheet" finalFocus={trigger}>
            <SheetHeader>
              <SheetTitle>Account</SheetTitle>
            </SheetHeader>
            <nav aria-label="Account" className="px-2 pb-3">
              <Identity user={user} />
              <Link href="/profile" onClick={() => setOpen(false)} className={rowClass}>
                <CircleUser aria-hidden="true" className="size-5" />
                Profile
              </Link>
              <Link href="/settings" onClick={() => setOpen(false)} className={rowClass}>
                <Settings aria-hidden="true" className="size-5" />
                Settings
              </Link>
              <div role="separator" className="mx-1 my-1 border-t border-border" />
              <SignOutForm>
                <button type="submit" className={rowClass}>
                  <LogOut aria-hidden="true" className="size-5" />
                  Sign out
                </button>
              </SignOutForm>
            </nav>
          </SheetContent>
        </Sheet>
      </>
    );
  }

  return (
    <div className="relative">
      {button}
      {open ? (
        <>
          <div aria-hidden="true" className="fixed inset-0 z-40" onClick={() => close(false)} />
          <div
            ref={popup}
            role="menu"
            aria-label="Account"
            onKeyDown={onKeyDown}
            data-testid="account-popup"
            className="absolute bottom-full left-0 z-50 mb-2 w-64 rounded-xl border border-border bg-popover p-2 text-popover-foreground"
          >
            <Identity user={user} />
            <div role="separator" className="mx-1 mb-1 border-t border-border" />
            <Link href="/profile" role="menuitem" tabIndex={-1} onClick={() => setOpen(false)} className={rowClass}>
              <CircleUser aria-hidden="true" className="size-5" />
              Profile
            </Link>
            <Link href="/settings" role="menuitem" tabIndex={-1} onClick={() => setOpen(false)} className={rowClass}>
              <Settings aria-hidden="true" className="size-5" />
              Settings
            </Link>
            <div role="separator" className="mx-1 my-1 border-t border-border" />
            <SignOutForm>
              <button type="submit" role="menuitem" tabIndex={-1} className={rowClass}>
                <LogOut aria-hidden="true" className="size-5" />
                Sign out
              </button>
            </SignOutForm>
          </div>
        </>
      ) : null}
    </div>
  );
}
