/**
 * Display rules for the merged Transactions list (docs/design/minimal-ui.md 9.5, 10.2 and 12). Pure
 * functions, no browser APIs. Amounts stay strings; the browser never adds money up.
 */
import type { ExpenseDraft } from "../expenses/expenses.ts";
import type { EntryDraft } from "../income/income.ts";
import type { components } from "@hemfin/api-client";

export type TransactionResponse = components["schemas"]["TransactionOut"];

/** The segmented control: everything, money out (`expense` in the API) or money in (`income`). */
export type TypeFilter = "all" | "spending" | "earnings";

export const TYPE_OPTIONS: { value: TypeFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "spending", label: "Spending" },
  { value: "earnings", label: "Earnings" },
];

/** Rows per page, and the number on the "Show 25 more" button. */
export const PAGE_SIZE = 25;

/** The period select (minimal-ui.md 10.2). `month` is the current calendar month. */
export type Period = "month" | "3months" | "year" | "all";

export const PERIOD_OPTIONS: { value: Period; label: string }[] = [
  { value: "month", label: "This month" },
  { value: "3months", label: "Last 3 months" },
  { value: "year", label: "This year" },
  { value: "all", label: "All time" },
];

export interface TransactionFilters {
  type: TypeFilter;
  period: Period;
  /** A category id, or "". Matches spending only. */
  category_id: string;
  /** Only rows created from a bank file. */
  imported: boolean;
  /** Set by the contract page's link; "" for none. Matches spending only. */
  contract_id: string;
}

/** The type switch from a URL value: anything but `spending` and `earnings` is `all`. */
export function parseType(value: string | undefined | null): TypeFilter {
  return value === "spending" || value === "earnings" ? value : "all";
}

/** The period from a URL value (`?period=`): anything unknown is this month, the default. */
export function parsePeriod(value: string | undefined | null): Period {
  return value === "3months" || value === "year" || value === "all" ? value : "month";
}

/** The start: all types, this month, nothing else. */
export function defaultFilters(type: TypeFilter = "all", contractId = "", period: Period = "month"): TransactionFilters {
  return { type, period, category_id: "", imported: false, contract_id: contractId };
}

/** "Clear filters": every restriction off, including the period. */
export function clearedFilters(type: TypeFilter = "all"): TransactionFilters {
  return { type, period: "all", category_id: "", imported: false, contract_id: "" };
}

/** What sits behind the Filter disclosure (and shows as a chip when set). */
export function activeFilterCount(f: TransactionFilters): number {
  return [f.category_id !== "", f.imported, f.contract_id !== ""].filter(Boolean).length;
}

export function filterButtonLabel(f: TransactionFilters): string {
  const n = activeFilterCount(f);
  return n === 0 ? "Filter" : `Filter: ${n} applied`;
}

/** Anything narrower than "everything, any time" (the empty state then says "nothing matches"). */
export const isFiltered = (f: TransactionFilters) => f.period !== "all" || activeFilterCount(f) > 0 || f.type !== "all";

/**
 * The API's period for a choice, read against `today` ("YYYY-MM-DD"): this month is `month=YYYY-MM`;
 * the last 3 months run from the first day of the month two months back (this month and the two
 * before it); this year from 1 January. None of them has an end: nothing is newer than tomorrow.
 */
export function periodQuery(period: Period, today: string): { month?: string; from?: string } {
  const [year, month] = today.split("-").map(Number);
  const p = (n: number) => String(n).padStart(2, "0");
  if (period === "month") return { month: `${year}-${p(month)}` };
  if (period === "year") return { from: `${year}-01-01` };
  if (period === "3months") {
    const d = new Date(Date.UTC(year, month - 3, 1));
    return { from: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-01` };
  }
  return {};
}

/** The API query for a filter set. */
export function filtersToQuery(f: TransactionFilters, today: string) {
  return {
    kind: f.type === "spending" ? ("expense" as const) : f.type === "earnings" ? ("income" as const) : undefined,
    ...periodQuery(f.period, today),
    category_id: f.category_id || undefined,
    contract_id: f.contract_id || undefined,
    source: f.imported ? ("import" as const) : undefined,
  };
}
// ---- Rows --------------------------------------------------------------------------------------

export const isEarning = (t: TransactionResponse) => t.kind === "income";
export const isImported = (t: TransactionResponse) => t.source === "import";

/** The row title (spec 9.5): what it was for, else the merchant, else the category (or "Earnings"). */
export function transactionTitle(t: TransactionResponse): string {
  return t.description?.trim() || t.merchant?.trim() || (isEarning(t) ? t.income_source?.name : t.category?.name) || (isEarning(t) ? "Earnings" : "Spending");
}

/** The meta words before the Imported tag: the category, or "Earnings" and the source. */
export function transactionMeta(t: TransactionResponse, title: string): string {
  if (isEarning(t)) {
    const source = t.income_source?.name;
    return ["Earnings", source && source !== title ? source : ""].filter(Boolean).join(" · ");
  }
  const category = t.category?.name ?? "";
  const merchant = t.merchant?.trim() ?? "";
  return [category, merchant && merchant !== title ? merchant : ""].filter(Boolean).join(" · ");
}

// ---- Groups ------------------------------------------------------------------------------------

export interface DateGroup<T> {
  /** "2026-11-12". */
  key: string;
  items: T[];
}

/** Groups a newest-first list by calendar date. A day that continues on a later page stays one group. */
export function groupByDate<T>(items: T[], dateOf: (item: T) => string): DateGroup<T>[] {
  const groups: DateGroup<T>[] = [];
  for (const item of items) {
    const key = dateOf(item);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, items: [item] });
  }
  return groups;
}

// ---- Opening the existing dialogs --------------------------------------------------------------

export function toExpenseDraft(t: TransactionResponse): ExpenseDraft {
  return {
    id: t.id,
    amount: t.amount,
    currency: t.currency,
    category_id: t.category?.id ?? "",
    spent_on: t.date,
    description: t.description,
    merchant: t.merchant,
    contract_id: t.contract_id,
    member_user_id: t.member_user_id,
  };
}

export function toEntryDraft(t: TransactionResponse): EntryDraft {
  return {
    id: t.id,
    amount: t.amount,
    currency: t.currency,
    received_on: t.date,
    source_id: t.income_source?.id ?? null,
    description: t.description,
    member_user_id: t.member_user_id,
  };
}
