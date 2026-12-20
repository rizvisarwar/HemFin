import * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The list (minimal-ui.md 9.5). Rows replace tables at every width, so there is one row component for
 * phone, tablet and desktop. A `ul` with `li` rows: no table semantics. Presentational only.
 */
export function RowList({ label, children, className, testId }: { label: string; children: React.ReactNode; className?: string; testId?: string }) {
  return (
    <ul aria-label={label} className={className} data-testid={testId}>
      {children}
    </ul>
  );
}

export interface RowProps {
  /** `text-body-strong`, one line, truncated. */
  title: React.ReactNode;
  /** `text-small`, muted, one line, truncated. */
  meta?: React.ReactNode;
  /** Under the meta: tags and chips (Imported, "Renews in 7 days"). Wraps. */
  extra?: React.ReactNode;
  /** Right side: the amount (`text-money`, no wrap) or a role. */
  trailing?: React.ReactNode;
  /** Makes the whole row a link with a chevron. */
  href?: string;
  /** Makes the whole row a button with a chevron (opens a sheet). */
  onClick?: () => void;
  /** The accessible name of a tappable row (title, amount, date). */
  label?: string;
  /** A control beside the row that is not part of its hit area (the row menu). */
  actions?: React.ReactNode;
  /** Full-width content under the row: a message about this row. */
  footer?: React.ReactNode;
  testId?: string;
  className?: string;
  /** Let a long title wrap instead of cutting it (an email address that must be read in full). */
  wrapTitle?: boolean;
}

const HIT = "-mx-2 flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-4 text-left";

/**
 * One row: title and meta on the left (`min-w-0 flex-1`), the amount on the right, a hairline divider
 * under it and no box. A tappable row is a link or a button with the whole row as its hit area and a
 * chevron at the end; a plain row is text.
 */
export function Row({ title, meta, extra, trailing, href, onClick, label, actions, footer, testId, className, wrapTitle }: RowProps) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-body-strong", wrapTitle ? "[overflow-wrap:anywhere]" : "truncate")}>{title}</span>
        {meta ? <span className="mt-0.5 block truncate text-small text-muted-foreground">{meta}</span> : null}
        {extra ? <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">{extra}</span> : null}
      </span>
      {trailing ? <span className="shrink-0 whitespace-nowrap text-right text-money">{trailing}</span> : null}
    </>
  );
  const chevron = <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />;
  return (
    <li className={cn("border-b border-border last:border-b-0", className)} data-testid={testId}>
      <div className="flex items-center gap-2">
        {href ? (
          <Link href={href} aria-label={label} className={cn(HIT, "hover:bg-muted/50")}>
            {body}
            {chevron}
          </Link>
        ) : onClick ? (
          <button type="button" aria-label={label} onClick={onClick} className={cn(HIT, "hover:bg-muted/50")}>
            {body}
            {chevron}
          </button>
        ) : (
          <div className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-4">{body}</div>
        )}
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </div>
      {footer ? <div className="pb-4">{footer}</div> : null}
    </li>
  );
}
