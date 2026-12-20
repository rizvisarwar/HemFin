"use client";

import * as React from "react";
import { ChevronRight, FileInput } from "lucide-react";
import { useFormat } from "@/components/format-provider";
import { forMemberText, RecordAmount, type ReferenceData } from "@/components/finance/finance-parts";
import { Badge } from "@/components/ui/badge";
import {
  groupByDate,
  isEarning,
  isImported,
  transactionMeta,
  transactionTitle,
  type TransactionResponse,
} from "@/lib/transactions/transactions";

export interface TransactionListProps {
  items: TransactionResponse[];
  /** Today ("2026-11-27"): its group is labelled "Today". */
  today: string;
  household: boolean;
  /** Only the household members are read, for the "For Jordan Kim" part of the meta line. */
  reference: Pick<ReferenceData, "status" | "members">;
  onOpen: (item: TransactionResponse) => void;
}

/**
 * The merged list (minimal-ui.md 9.5): date groups, then rows with hairline dividers, at every width.
 * A `ul` of buttons, no table. A row opens the edit sheet. Presentational: the screen owns the data.
 */
export function TransactionList({ items, today, household, reference, onOpen }: TransactionListProps) {
  const { calendarDate, money } = useFormat();
  const groups = groupByDate(items, (t) => t.date);

  return (
    <div data-testid="transactions-list">
      {groups.map((g, i) => {
        const label = g.key === today ? "Today" : calendarDate(g.key);
        const headingId = `day-${g.key}`;
        return (
          <section key={g.key} aria-labelledby={headingId} className={i === 0 ? undefined : "mt-6"}>
            <h2 id={headingId} className="text-small text-muted-foreground">
              {label}
            </h2>
            <ul className="mt-1">
              {g.items.map((t) => {
                const earning = isEarning(t);
                const title = transactionTitle(t);
                const meta = [transactionMeta(t, title), forMemberText(reference, household, t.member_user_id) ?? ""].filter(Boolean).join(" · ");
                const spoken = `${title}, ${earning ? "earnings, " : ""}${money(t.amount, { currency: t.currency, signDisplay: earning ? "always" : "auto" })}, ${calendarDate(t.date)}${isImported(t) ? ", imported" : ""}`;
                return (
                  <li key={t.id} className="border-b border-border last:border-b-0" data-testid="transaction-row" data-kind={t.kind}>
                    <button
                      type="button"
                      aria-label={spoken}
                      onClick={() => onOpen(t)}
                      className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-4 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body-strong">{title}</span>
                        {/* The Imported tag sits on its own line on a phone, so it does not crowd the merchant and category. */}
                        <span className="mt-0.5 flex min-w-0 flex-col items-start gap-1 text-small text-muted-foreground md:flex-row md:items-center md:gap-2">
                          {meta ? <span className="min-w-0 max-w-full truncate" data-testid="transaction-meta">{meta}</span> : null}
                          {isImported(t) ? (
                            <Badge variant="outline" className="shrink-0">
                              <FileInput aria-hidden="true" />
                              Imported
                            </Badge>
                          ) : null}
                        </span>
                      </span>
                      <RecordAmount amount={t.amount} currency={t.currency} signDisplay={earning ? "always" : undefined} />
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
