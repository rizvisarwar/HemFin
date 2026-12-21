"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { useFormat } from "@/components/format-provider";
import { Button } from "@/components/ui/button";
import { MoneyText } from "@/components/ui/money-text";
import {
  CATEGORY_PREVIEW,
  formatShare,
  includedText,
  isEmptyReport,
  morePlacesText,
  periodText,
  transactionsText,
  warningLines,
  type AnalysisResult,
  type ReportCategory,
  type ReportColumn,
} from "@/lib/analysis/analysis";
import { cn } from "@/lib/utils";

/**
 * The report (minimal-ui.md 11.6): Earnings on the left and Expenses on the right from 768 px, stacked
 * with Earnings first on a phone. Every figure is the API's; this only formats and lays them out. The
 * parts that arrive in the API's order (biggest first) are not sorted again.
 */
export function ReportView({ result, headingRef }: { result: AnalysisResult; headingRef: React.Ref<HTMLHeadingElement> }) {
  const { report } = result;
  const period = periodText(report.period);
  const warnings = warningLines(result);
  // A file with nothing in it says so once, below; the columns stay, quietly, with no figures to explain.
  const empty = isEmptyReport(result);
  return (
    <section aria-labelledby="report-title" data-testid="report">
      <h2 id="report-title" ref={headingRef} tabIndex={-1} className="text-h2 outline-none">
        Your report
      </h2>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-small" data-testid="report-strip">
        {period ? (
          <>
            <dt className="text-muted-foreground">Period covered</dt>
            <dd>{period}</dd>
          </>
        ) : null}
        <dt className="text-muted-foreground">Transactions</dt>
        <dd>
          {includedText(report.counts.transactions, result.rows.length)} · {report.counts.expenses} expenses · {report.counts.earnings} earnings
        </dd>
        <dt className="text-muted-foreground">Currency</dt>
        <dd>Amounts in SEK</dd>
      </dl>
      {warnings.length > 0 ? (
        <ul className="mt-3 space-y-1 text-small text-muted-foreground" data-testid="report-warnings">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}
      {/* Earnings first in the document, so it is first when stacked and on the left from md. */}
      <div className="mt-5 grid gap-4 md:grid-cols-2 md:items-start md:gap-6">
        <Column kind="earnings" column={report.earnings} empty={empty} />
        <Column kind="expenses" column={report.expenses} empty={empty} />
      </div>
    </section>
  );
}

function Column({ kind, column, empty }: { kind: "earnings" | "expenses"; column: ReportColumn; empty: boolean }) {
  const [showAll, setShowAll] = React.useState(false);
  const earnings = kind === "earnings";
  const title = earnings ? "Earnings" : "Expenses";
  const shown = showAll ? column.categories : column.categories.slice(0, CATEGORY_PREVIEW);
  const hidden = column.categories.length - CATEGORY_PREVIEW;
  const headingId = `${kind}-title`;
  return (
    <section aria-labelledby={headingId} className="min-w-0 rounded-xl border border-border bg-card p-5 md:p-6" data-testid={`column-${kind}`}>
      <h3 id={headingId} className="text-h3">
        {title}
      </h3>
      <div className="mt-2" data-testid={`total-${kind}`}>
        <MoneyText amount={column.total.amount} currency={column.total.currency} size="lg" signDisplay={earnings && !empty ? "always" : "auto"} />
      </div>
      <p className="text-small text-muted-foreground">
        Total {kind}, {transactionsText(column.count)}
      </p>
      {column.categories.length === 0 ? (
        empty ? null : <p className="mt-4 text-small text-muted-foreground">No {kind} found in this file.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border border-t border-border">
          {shown.map((c) => (
            <CategoryRow key={c.key} kind={kind} category={c} />
          ))}
        </ul>
      )}
      {hidden > 0 && !showAll ? (
        <Button type="button" variant="ghost" className="mt-2 w-full" onClick={() => setShowAll(true)}>
          Show all {column.categories.length} categories
        </Button>
      ) : null}
    </section>
  );
}

function CategoryRow({ kind, category }: { kind: string; category: ReportCategory }) {
  const { money } = useFormat();
  const [open, setOpen] = React.useState(false);
  const panel = `${kind}-${category.key}-places`;
  const amount = money(category.total.amount, { currency: category.total.currency });
  return (
    <li data-testid="category-row">
      <h4>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
          onClick={() => setOpen((o) => !o)}
        >
          <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")} />
          <span className="min-w-0 flex-1">
            {/* A long name wraps to two lines before it is cut, so two long names stay apart at 768 px. */}
            <span className="line-clamp-2 block break-words text-body-strong">{category.name}</span>
            <span className="block text-small text-muted-foreground">{formatShare(category.share)}</span>
          </span>
          <span className="shrink-0 whitespace-nowrap text-money">{amount}</span>
        </button>
      </h4>
      <div id={panel} hidden={!open} className="pb-3 pl-7">
        <ul className="space-y-1">
          {category.items.map((p, i) => (
            <li key={`${i}-${p.name}`} className="flex items-baseline justify-between gap-3 text-small">
              <span className="min-w-0 truncate">
                {p.name}
                <span className="text-muted-foreground"> · {p.count}</span>
              </span>
              <span className="shrink-0 whitespace-nowrap tabular-nums">{money(p.total.amount, { currency: p.total.currency })}</span>
            </li>
          ))}
        </ul>
        {category.items_truncated && category.more_items > 0 ? (
          <p className="mt-2 text-small text-muted-foreground">{morePlacesText(category.more_items)}</p>
        ) : null}
      </div>
    </li>
  );
}
