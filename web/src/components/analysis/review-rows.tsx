"use client";

import * as React from "react";
import { ArrowLeftRight, CircleHelp, CircleX, Copy } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useFormat } from "@/components/format-provider";
import { Button } from "@/components/ui/button";
import { CheckboxRow } from "@/components/ui/checkbox-row";
import { NativeSelect } from "@/components/ui/native-select";
import {
  ROWS_PAGE,
  rowTags,
  TAG_TEXT,
  type AnalysisResult,
  type AnalyzedRow,
  type Review,
  type RowTag,
} from "@/lib/analysis/analysis";
import { categoryGroups } from "@/lib/finance/common";

const TAG_ICON: Record<RowTag, LucideIcon> = {
  unknown_category: CircleHelp,
  possible_duplicate: Copy,
  possible_transfer: ArrowLeftRight,
};

function Tag({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-caption text-foreground" data-testid="row-tag">
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
    </span>
  );
}

/**
 * The per-row review (minimal-ui.md 11.8): include or leave out a row and move it to another category. The
 * rows are the ones already in memory, 25 at a time. Rows are cards on a phone and a grid of rows from 768 px;
 * there is no table markup. The first row of the list is the newest (the API orders them).
 */
export function ReviewRows({
  result,
  review,
  onChange,
}: {
  result: AnalysisResult;
  review: Review;
  onChange: (next: Review) => void;
}) {
  const [shown, setShown] = React.useState(ROWS_PAGE);
  const expenseGroups = React.useMemo(() => categoryGroups(result.categories, "id"), [result.categories]);
  const incomeOptions = React.useMemo(() => result.categories.filter((c) => c.kind === "income"), [result.categories]);
  const rows = result.rows.slice(0, shown);
  const left = result.rows.length - rows.length;

  return (
    <div data-testid="review-rows">
      <p className="text-small text-muted-foreground">Totals cover the whole file. Changes here update the counts above.</p>
      <ul className="mt-3 space-y-3">
        {rows.map((row) => (
          <RowItem
            key={row.row_id}
            row={row}
            included={review.included[row.row_id] ?? false}
            category={review.categories[row.row_id] ?? row.category_id}
            expenseGroups={expenseGroups}
            incomeOptions={incomeOptions}
            onInclude={(v) => onChange({ ...review, included: { ...review.included, [row.row_id]: v } })}
            onCategory={(id) => onChange({ ...review, categories: { ...review.categories, [row.row_id]: id } })}
          />
        ))}
      </ul>
      <p className="mt-4 text-small text-muted-foreground" data-testid="rows-shown">
        Showing {rows.length} of {result.rows.length}.
      </p>
      {left > 0 ? (
        <Button type="button" variant="outline" className="mt-2 w-full" onClick={() => setShown((n) => n + ROWS_PAGE)}>
          Show {Math.min(ROWS_PAGE, left)} more rows ({left} left)
        </Button>
      ) : null}
    </div>
  );
}

function RowItem({
  row,
  included,
  category,
  expenseGroups,
  incomeOptions,
  onInclude,
  onCategory,
}: {
  row: AnalyzedRow;
  included: boolean;
  category: string;
  expenseGroups: ReturnType<typeof categoryGroups>;
  incomeOptions: { id: string; name: string }[];
  onInclude: (v: boolean) => void;
  onCategory: (id: string) => void;
}) {
  const { money, calendarDate } = useFormat();
  const id = `row-${row.row_id}`;
  const tags = rowTags(row);
  const date = calendarDate(row.date);
  const earning = row.kind === "income";
  return (
    <li
      data-testid="review-row"
      data-included={included}
      className="min-w-0 rounded-lg border border-border bg-card p-4 md:grid md:grid-cols-[auto_minmax(0,1fr)_12rem_9rem] md:items-center md:gap-x-4"
    >
      <div className="md:hidden">
        <CheckboxRow id={id} name={id} label="Import this transaction" checked={included} onCheckedChange={onInclude} />
      </div>
      <label className="hidden size-11 cursor-pointer items-center justify-center md:flex">
        <input
          type="checkbox"
          checked={included}
          aria-label={`Include ${row.description}, ${date}`}
          onChange={(e) => onInclude(e.target.checked)}
          className="size-5 accent-primary"
        />
      </label>
      <div className="min-w-0">
        <h4 className="line-clamp-2 break-words text-body-strong">{row.description}</h4>
        <p className="truncate text-small text-muted-foreground">In your file: {row.original_description}</p>
        {tags.length > 0 || !included ? (
          <div className="mt-1 flex flex-wrap gap-1">
            {tags.map((t) => (
              <Tag key={t} icon={TAG_ICON[t]}>
                {TAG_TEXT[t]}
              </Tag>
            ))}
            {!included ? <Tag icon={CircleX}>Not imported</Tag> : null}
          </div>
        ) : null}
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-3 md:hidden">
        <span className="min-w-0 text-small text-muted-foreground">
          {date} · {earning ? "Earnings" : "Expense"}
        </span>
        <span className="shrink-0 whitespace-nowrap text-money">{money(row.amount, { currency: row.currency })}</span>
      </div>
      <div className="mt-2 md:mt-0">
        <NativeSelect aria-label={`Category for ${row.description}, ${date}`} value={category} onChange={(e) => onCategory(e.target.value)}>
          {earning
            ? incomeOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))
            : expenseGroups.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              ))}
        </NativeSelect>
      </div>
      <div className="hidden text-right md:block">
        <div className="whitespace-nowrap text-money">{money(row.amount, { currency: row.currency })}</div>
        <div className="text-small text-muted-foreground">
          {date} · {earning ? "Earnings" : "Expense"}
        </div>
      </div>
    </li>
  );
}
