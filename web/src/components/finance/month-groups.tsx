"use client";

import * as React from "react";

/** A whole card as one button that opens the editor (finance.md 5.1). The label is the accessible name: title, amount, date. */
export function RecordCardButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="-m-4 block w-[calc(100%+2rem)] rounded-lg p-4 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {children}
    </button>
  );
}

/** The title of a table row as a button that opens the editor (at least 44 px tall). */
export function RecordRowButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="inline-flex min-h-11 max-w-full items-center break-words rounded-md text-left text-body-strong underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="line-clamp-2 [overflow-wrap:anywhere]">{children}</span>
    </button>
  );
}
