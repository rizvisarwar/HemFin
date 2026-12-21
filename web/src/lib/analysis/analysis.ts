/**
 * Pure helpers for the bank file analysis flow (docs/design/minimal-ui.md section 11, HEM-034):
 * the client-side file checks, the mapping of API errors to the spec's copy (11.5), the timed stage
 * lines (11.4), the share and period text (11.6) and the selection that becomes the commit request
 * (11.7 and 11.8).
 *
 * No money arithmetic lives here. Every total, share and count of money comes from the API as a
 * decimal string; the browser only formats it (see `@/lib/format`) and counts rows.
 */
import type { components } from "@hemfin/api-client";

export type AnalysisResult = components["schemas"]["AnalyzeOut"];
export type AnalyzedRow = components["schemas"]["AnalyzedRow"];
export type ReportCategory = components["schemas"]["ReportCategory"];
export type ReportColumn = components["schemas"]["ReportColumn"];
export type ProposedContract = components["schemas"]["ProposedContract"];
export type ProposedIncomeSource = components["schemas"]["ProposedIncomeSource"];
export type SkippedRow = components["schemas"]["SkippedRow"];
export type AnalysisCategory = components["schemas"]["CategoryOut"];
export type CommitRequest = components["schemas"]["CommitIn"];
export type CommitResult = components["schemas"]["CommitOut"];

// ---- Welcome copy (minimal-ui.md 10.1) --------------------------------------------------------

/** One file for now. Do not write "files" or "one or more" here until HEM-040 ships. */
export const WELCOME_TITLE = "Welcome to HemFin";
export const WELCOME_TEXT = "Upload a file with your bank transactions and we will sort them into earnings and spending.";
/** The one line above the figures once the Personal space has data. */
export const MORE_TRANSACTIONS_TEXT = "Add more transactions";

// ---- File checks (client side only; the server checks the content again) ---------------------

/** The API's limit (api/src/hemfin/modules/imports/parsing.py MAX_BYTES). The design spec's "2 MB" is superseded by it. */
export const MAX_FILE_BYTES = 100_000;
export const ACCEPT = ".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const FORMAT_HINT = "CSV or Excel (.xlsx), up to 100 KB";

export type FileCheck = "ok" | "unsupported" | "too_large" | "empty";

/** Extension, then size, then not empty. Nothing is read or sent here. */
export function checkFile(file: { name: string; size: number }): FileCheck {
  const name = file.name.toLowerCase();
  if (!name.endsWith(".csv") && !name.endsWith(".xlsx")) return "unsupported";
  if (file.size === 0) return "empty";
  if (file.size > MAX_FILE_BYTES) return "too_large";
  return "ok";
}

// ---- Errors (11.5) ----------------------------------------------------------------------------

/** What an analyse request came back with, before any wording. `status` 0 means no answer at all. */
export interface AnalyzeFailure {
  status: number;
  code?: string;
  detail?: string;
  /** `Retry-After` in seconds, when the server sent one. */
  retryAfter?: number | null;
  /** The request ran past the client timeout (90 s). */
  timedOut?: boolean;
}

export type ErrorAction = "choose_another" | "try_again" | "sign_in" | "wait";

export interface AnalyzeErrorView {
  /** E1 to E8 in the spec. */
  id: "E1" | "E2" | "E3" | "E4" | "E5" | "E6" | "E7" | "E8" | "consent";
  title: string;
  body: string;
  action: ErrorAction;
  /** True when the chosen file stays chosen (errors about the server, not the file). */
  keepFile: boolean;
  /** E5 only: seconds until Analyse works again, or null when the server did not say. */
  waitSeconds?: number | null;
}

/** Codes that mean "we could not find the transactions in this file" (E1). */
const UNREADABLE_CODES = new Set([
  "unreadable_layout",
  "no_rows",
  "low_parse_rate",
  "bad_encoding",
  "not_csv",
]);

const EXCEL_HINT = "If the file has a password, save a copy without it and try again.";
export const UNSUPPORTED_COPY: AnalyzeErrorView = {
  id: "E2",
  title: "This file type is not supported yet",
  body: "CSV or Excel (.xlsx) is supported for now. Export your transactions as one of these and try again.",
  action: "choose_another",
  keepFile: false,
};
export const TOO_LARGE_COPY: AnalyzeErrorView = {
  id: "E4",
  title: "This file is too large",
  body: "The limit is 100 KB. Export a shorter period, such as 3 months, and try again.",
  action: "choose_another",
  keepFile: false,
};
/** Codes with a message of their own (spec 6.3 for too many rows). One clear message each; the API's sentence is not added. */
const OWN_COPY: Record<string, Omit<AnalyzeErrorView, "action" | "keepFile">> = {
  too_many_rows: {
    id: "E1",
    title: "This file is too long",
    body: "It has more than 5,000 rows. Export a shorter period, such as 6 months, and try again.",
  },
  field_too_long: {
    id: "E1",
    title: "We couldn't read this file",
    body: "A cell in the file holds far too much text. Check that it is the export from your bank and try again.",
  },
  too_complex: {
    id: "E1",
    title: "We couldn't read this file",
    body: "This Excel file is too complex to read. Save the sheet with your transactions as a CSV file and try again.",
  },
};
const UNREADABLE_COPY: AnalyzeErrorView = {
  id: "E1",
  title: "We couldn't read this file",
  body: "We could not find a list of transactions in it. Check that it is the export from your bank, with one row per transaction.",
  action: "choose_another",
  keepFile: false,
};

/** The error panel for a failed client-side file check. */
export function fileCheckError(check: Exclude<FileCheck, "ok">): AnalyzeErrorView {
  if (check === "unsupported") return UNSUPPORTED_COPY;
  if (check === "too_large") return TOO_LARGE_COPY;
  return UNREADABLE_COPY;
}

/** Whole minutes to wait, rounded up and at least one. */
export function retryMinutes(seconds: number): number {
  return Math.max(1, Math.ceil(seconds / 60));
}

/** "Retry-After" as whole seconds, or null when it is missing or not a number (an HTTP date is not used). */
export function parseRetryAfter(value: string | null | undefined): number | null {
  if (value === null || value === undefined || !/^\d+$/.test(value.trim())) return null;
  return Number(value.trim());
}

/**
 * Maps the problem+json `code` (RFC 7807 extension) and the status to the spec's copy. The API's own
 * `detail` is shown only where the spec allows it: the specific Excel message (E3), the limits and
 * cause of a refused file, and the busy notice. It is never shown for `ai_unavailable`, whose detail
 * can name a server setting (11.5: no error copy names a key or a service configuration).
 */
export function describeAnalyzeFailure(f: AnalyzeFailure): AnalyzeErrorView {
  const detail = f.detail?.trim() ? f.detail.trim() : undefined;
  if (f.status === 0 || f.timedOut) {
    return {
      id: "E6",
      title: "We could not reach the server",
      body: "Check your connection and try again. Your file was not saved.",
      action: "try_again",
      keepFile: true,
    };
  }
  if (f.status === 401) {
    return {
      id: "E8",
      title: "Your session has ended",
      body: "Sign in again to continue. Your file was not sent.",
      action: "sign_in",
      keepFile: false,
    };
  }
  if (f.status === 413 || f.code === "file_too_large") return TOO_LARGE_COPY;
  if (f.status === 415 || f.code === "not_supported_format" || f.code === "unsupported_format") return UNSUPPORTED_COPY;
  if (f.code === "unreadable_excel") {
    return {
      id: "E3",
      title: "We couldn't open this Excel file",
      // The API's sentence says what is wrong (a password, tables, links, macros); the spec's hint always follows it.
      body: detail ? `${detail} ${EXCEL_HINT}` : EXCEL_HINT,
      action: "choose_another",
      keepFile: false,
    };
  }
  if (f.status === 429 || f.code === "rate_limited") {
    const wait = f.retryAfter ?? null;
    const when = wait === null ? "Try again later." : `Try again in ${plural(retryMinutes(wait), "minute")}.`;
    return {
      id: "E5",
      title: "Please wait a little",
      body: `You can analyse up to 5 files an hour. ${when} Your file was not sent.`,
      action: "wait",
      keepFile: true,
      waitSeconds: wait,
    };
  }
  if (f.code === "consent_required") {
    return {
      id: "consent",
      title: "We need your agreement first",
      body: "Tick the box to agree that descriptions can be sent to an AI service, then try again.",
      action: "try_again",
      keepFile: true,
    };
  }
  if (f.code === "service_busy") {
    return {
      id: "E7",
      title: "The analysis service is busy",
      body: detail ?? "Your file was not sent. Try again in a few seconds.",
      action: "try_again",
      keepFile: true,
    };
  }
  if (f.status === 503 || f.code === "ai_unavailable") {
    return {
      id: "E7",
      title: "The analysis service is busy",
      body: "Your file was not sent. Try again in a few minutes.",
      action: "try_again",
      keepFile: true,
    };
  }
  if (f.code !== undefined && OWN_COPY[f.code]) return { ...OWN_COPY[f.code], action: "choose_another", keepFile: false };
  if (f.code !== undefined && UNREADABLE_CODES.has(f.code)) return UNREADABLE_COPY;
  if (f.status === 422) return UNREADABLE_COPY;
  // Any other failure (a 5xx, 504 after the server's own limit, an unexpected status): the user can only try again.
  return {
    id: "E6",
    title: "We could not reach the server",
    body: "Check your connection and try again. Your file was not saved.",
    action: "try_again",
    keepFile: true,
  };
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

// ---- Analysing (11.4) -------------------------------------------------------------------------

/**
 * The stage lines are TIMED, not real progress: the API answers once, with no progress events, so
 * the lines only tell the user what kind of work is going on. They never loop back, and the last
 * line stays until the response arrives.
 */
export const STAGES = [
  { at: 0, text: "Reading your file" },
  { at: 4000, text: "Sorting transactions" },
  { at: 8000, text: "Grouping into categories" },
  { at: 12000, text: "Preparing your report" },
] as const;

/** Client timeout: past it, the network error (E6) is shown. */
export const REQUEST_TIMEOUT_MS = 90_000;

export function stageAt(elapsedMs: number): string {
  let line: string = STAGES[0].text;
  for (const s of STAGES) if (elapsedMs >= s.at) line = s.text;
  return line;
}

// ---- Report (11.6) ----------------------------------------------------------------------------

/** Categories shown before "Show all". */
export const CATEGORY_PREVIEW = 6;

/** A share (a fraction such as "0.2200") as whole percent text; "<1 %" under one percent. */
export function formatShare(share: string): string {
  const n = Number(share); // a ratio for display, not money
  if (!Number.isFinite(n)) return share;
  if (n > 0 && n < 0.01) return "<1 %";
  return new Intl.NumberFormat("sv-SE", { style: "percent", maximumFractionDigits: 0 }).format(n);
}

/** "2026-01 to 2026-10 (10 months)": one numeric form, so no language is mixed. Empty when the file had no dates. */
export function periodText(period: { count: number; from?: string | null; to?: string | null }): string {
  if (!period.from || !period.to) return "";
  const range = period.from === period.to ? period.from : `${period.from} to ${period.to}`;
  return `${range} (${plural(period.count, "month")})`;
}

/** The text for the places line under an expanded category: "And 2 more places". */
export function morePlacesText(n: number): string {
  return `And ${n} more ${n === 1 ? "place" : "places"}`;
}

/** "n transactions" with the right plural. */
export function transactionsText(n: number): string {
  return plural(n, "transaction");
}

/** True when the file produced no earnings and no expense rows (the approval step is not offered). */
export function isEmptyReport(r: AnalysisResult): boolean {
  return r.report.counts.transactions === 0 && r.rows.length === 0;
}

const WARNING_TEXT: Record<string, string> = {
  sheet_chosen: "This Excel file has more than one sheet. We read the one that looks like your transactions.",
};
/** One line per warning; an unknown code gets no text (it is never shown raw). */
export function warningLines(r: AnalysisResult): string[] {
  return r.report.warnings.map((w) => WARNING_TEXT[w.code]).filter((t): t is string => Boolean(t));
}

// ---- Skipped rows (11.8) ----------------------------------------------------------------------

const SKIP_TEXT: Record<string, string> = {
  duplicate_existing: "Already in HemFin. A record with the same date, amount and description exists (capital letters and extra spaces are ignored).",
  zero_amount: "The amount is zero.",
  unreadable_row: "This row could not be read. Its date or amount is missing or not valid.",
  other_currency: "This row is not in SEK. Only SEK is supported for now.",
};
export function skipReasonText(code: string): string {
  return SKIP_TEXT[code] ?? "This row was not imported.";
}

/** Reasons with how many rows each, in the order first seen. */
export function skipSummary(skipped: SkippedRow[]): { code: string; count: number }[] {
  const out: { code: string; count: number }[] = [];
  for (const s of skipped) {
    const found = out.find((o) => o.code === s.reason_code);
    if (found) found.count += 1;
    else out.push({ code: s.reason_code, count: 1 });
  }
  return out;
}

// ---- The review (11.7, 11.8) and the commit request -------------------------------------------

/** What the user changed in the review. Everything here is a choice, not a figure. */
export interface Review {
  /** row_id to included. Starts from `included_by_default`. */
  included: Record<string, boolean>;
  /** row_id to a category id, only for rows the user moved. */
  categories: Record<string, string>;
  /** proposal_id to ticked. Every proposal starts ticked. */
  proposals: Record<string, boolean>;
}

export function initialReview(r: AnalysisResult): Review {
  const included: Record<string, boolean> = {};
  for (const row of r.rows) included[row.row_id] = row.included_by_default;
  const proposals: Record<string, boolean> = {};
  for (const p of r.proposed_contracts) proposals[p.proposal_id] = true;
  for (const p of r.proposed_income_sources) proposals[p.proposal_id] = true;
  return { included, categories: {}, proposals };
}

export interface SelectionCounts {
  expenses: number;
  earnings: number;
  contracts: number;
  incomeSources: number;
}

/** Counts of what a save would create (rows and proposals, not money). */
export function selectionCounts(r: AnalysisResult, review: Review): SelectionCounts {
  let expenses = 0;
  let earnings = 0;
  for (const row of r.rows) {
    if (!review.included[row.row_id]) continue;
    if (row.kind === "expense") expenses += 1;
    else earnings += 1;
  }
  return {
    expenses,
    earnings,
    contracts: r.proposed_contracts.filter((p) => review.proposals[p.proposal_id]).length,
    incomeSources: r.proposed_income_sources.filter((p) => review.proposals[p.proposal_id]).length,
  };
}

export function hasSelection(c: SelectionCounts): boolean {
  return c.expenses + c.earnings + c.contracts + c.incomeSources > 0;
}

/** "214 expenses · 12 earnings entries · 3 contracts · 1 income source". Zero counts are left out. */
export function breakdownText(c: SelectionCounts): string {
  const parts: string[] = [];
  if (c.expenses > 0) parts.push(plural(c.expenses, "expense"));
  if (c.earnings > 0) parts.push(c.earnings === 1 ? "1 earnings entry" : `${c.earnings} earnings entries`);
  if (c.contracts > 0) parts.push(plural(c.contracts, "contract"));
  if (c.incomeSources > 0) parts.push(plural(c.incomeSources, "income source"));
  return parts.join(" · ");
}

/** "Added to Personal: 214 transactions, 3 contracts, 1 income source." from the commit's own counts. */
export function addedText(created: CommitResult["created"]): string {
  const parts: string[] = [];
  const transactions = created.expenses + created.income_entries;
  if (transactions > 0) parts.push(plural(transactions, "transaction"));
  if (created.contracts > 0) parts.push(plural(created.contracts, "contract"));
  if (created.income_sources > 0) parts.push(plural(created.income_sources, "income source"));
  return `Added to Personal: ${parts.join(", ") || "nothing new"}.`;
}

/**
 * The commit request (HEM-029, idempotent on `import_id`). The server keeps nothing between analyse
 * and commit, so every analysed row goes back; `row_ids` says which ones to create. Category moves are
 * sent only for rows the user changed.
 */
export function buildCommitRequest(r: AnalysisResult, review: Review): CommitRequest {
  const rowIds = r.rows.filter((row) => review.included[row.row_id]).map((row) => row.row_id);
  const overrides = r.rows
    .filter((row) => review.categories[row.row_id] !== undefined && review.categories[row.row_id] !== row.category_id)
    .map((row) => ({ row_id: row.row_id, category_id: review.categories[row.row_id] }));
  const accepted = [...r.proposed_contracts, ...r.proposed_income_sources]
    .filter((p) => review.proposals[p.proposal_id])
    .map((p) => p.proposal_id);
  return {
    import_id: r.import_id,
    row_ids: rowIds,
    category_overrides: overrides,
    accepted_proposals: accepted,
    rows: r.rows.map((row) => ({
      row_id: row.row_id,
      date: row.date,
      description: row.description,
      original_description: row.original_description,
      fingerprint: row.fingerprint,
      kind: row.kind,
      category_id: row.category_id,
      report_category: row.report_category,
      amount: row.amount,
      currency: row.currency,
      flags: row.flags,
    })),
  };
}

/** How a failed save reads (11.7 failure). */
export interface SaveErrorView {
  kind: "session" | "in_progress" | "failed";
  title: string;
  body: string;
  /** What the panel offers: retry with the same `import_id`, or sign in. */
  action: "retry" | "sign_in";
  actionLabel?: string;
}

export function describeSaveFailure(f: { status: number; code?: string; detail?: string }): SaveErrorView {
  if (f.status === 401) {
    return { kind: "session", title: "Your session has ended", body: "Nothing was added. Sign in again and upload the file to continue.", action: "sign_in" };
  }
  if (f.code === "import_in_progress") {
    // The same import is still being written (a double tap, a slow request). It resolves by itself: retry with the same id.
    return { kind: "in_progress", title: "Still saving", body: "Still saving your transactions. Try again in a moment.", action: "retry", actionLabel: "Retry" };
  }
  return { kind: "failed", title: "We could not save the import", body: "Nothing was added. Try again. Your choices are still here.", action: "retry", actionLabel: "Try again" };
}

// ---- Review rows (11.8) -----------------------------------------------------------------------

export const ROWS_PAGE = 25;

/** The tags a row shows: icon and text, never colour alone. */
export type RowTag = "unknown_category" | "possible_duplicate" | "possible_transfer";
export const TAG_TEXT: Record<RowTag, string> = {
  unknown_category: "Category to check",
  possible_duplicate: "Possible duplicate",
  possible_transfer: "Possible transfer between own accounts",
};
export function rowTags(row: AnalyzedRow): RowTag[] {
  return row.flags.filter((f): f is RowTag => f in TAG_TEXT);
}

/** How many analysed rows are left out by default (a possible transfer between own accounts, for example). */
export function leftOutCount(r: AnalysisResult): number {
  return r.rows.filter((row) => !row.included_by_default).length;
}

/**
 * The report strip's count: "97 of 98 included" when the file had rows that the report leaves out (a possible
 * transfer between own accounts), "97 included" when it has none. `total` is every analysed row.
 */
export function includedText(included: number, total: number): string {
  return included >= total ? `${included} included` : `${included} of ${total} included`;
}

/** "Review transactions (98), 1 left out by default": every analysed row can be reviewed, and the label says so. */
export function reviewLabel(r: AnalysisResult): string {
  const out = leftOutCount(r);
  return `Review transactions (${r.rows.length})${out > 0 ? `, ${out} left out by default` : ""}`;
}

/** The label of the proposals disclosure: it lists income sources too when there are any. */
export function proposalsLabel(contracts: number, sources: number): string {
  if (contracts > 0 && sources > 0) return "Review the recurring payments and income sources";
  return contracts > 0 ? "Review the recurring payments" : "Review the income sources";
}

/**
 * One signal that aborts when any of `signals` does. `AbortSignal.any` needs Safari 17.4, so older
 * iOS gets the same thing built by hand.
 */
export function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === "function") return AbortSignal.any(signals);
  const controller = new AbortController();
  for (const s of signals) {
    if (s.aborted) {
      controller.abort();
      break;
    }
    s.addEventListener("abort", () => controller.abort(), { once: true });
  }
  return controller.signal;
}
