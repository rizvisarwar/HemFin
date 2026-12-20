"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DisclosureProps {
  /** Id of the content region (`aria-controls`). */
  id: string;
  /** What is behind it, for example "Ended (2)". */
  label: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  /** Controlled use: the parent decides (for example to open it from `#pending`). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  testId?: string;
  className?: string;
  /** Keep the content in the page while closed (it is only hidden), so a form inside keeps what was typed. Default: mounted only while open. */
  keepMounted?: boolean;
  /** The trigger button, for a screen that returns focus to it. */
  triggerRef?: React.Ref<HTMLButtonElement>;
  /** `data-testid` of the trigger button. */
  triggerTestId?: string;
}

/**
 * A disclosure (minimal-ui.md 9.7): a 44 px row button with the label and a chevron that turns 180 degrees
 * when open, `aria-expanded` and `aria-controls`. The content is indented 16 px, 8 px under the trigger.
 * Disclosures do not nest.
 */
export function Disclosure({ id, label, children, defaultOpen = false, open: controlled, onOpenChange, testId, className, keepMounted, triggerRef, triggerTestId }: DisclosureProps) {
  const [inner, setInner] = React.useState(defaultOpen);
  const open = controlled ?? inner;
  function toggle() {
    const next = !open;
    if (controlled === undefined) setInner(next);
    onOpenChange?.(next);
  }
  return (
    <div className={className} data-testid={testId}>
      <button
        ref={triggerRef}
        type="button"
        data-testid={triggerTestId}
        aria-expanded={open}
        aria-controls={id}
        onClick={toggle}
        className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-lg px-2 text-left text-body-strong outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="min-w-0">{label}</span>
        <ChevronDown aria-hidden="true" className={cn("size-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      <div id={id} hidden={!open} className="mt-2 pl-4">
        {open || keepMounted ? children : null}
      </div>
    </div>
  );
}
