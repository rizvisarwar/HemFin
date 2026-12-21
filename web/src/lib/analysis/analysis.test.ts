import { test } from "node:test";
import assert from "node:assert/strict";
import {
  anySignal,
  addedText,
  breakdownText,
  buildCommitRequest,
  checkFile,
  describeAnalyzeFailure,
  describeSaveFailure,
  fileCheckError,
  formatShare,
  hasSelection,
  initialReview,
  isEmptyReport,
  MAX_FILE_BYTES,
  MORE_TRANSACTIONS_TEXT,
  WELCOME_TEXT,
  WELCOME_TITLE,
  morePlacesText,
  parseRetryAfter,
  proposalsLabel,
  reviewLabel,
  includedText,
  periodText,
  retryMinutes,
  rowTags,
  selectionCounts,
  skipSummary,
  stageAt,
  warningLines,
  type AnalysisResult,
} from "./analysis.ts";

// ---- file checks ----

test("checkFile: extension, then empty, then size (100,000 bytes)", () => {
  assert.equal(checkFile({ name: "bank.csv", size: 1200 }), "ok");
  assert.equal(checkFile({ name: "BANK.XLSX", size: 1200 }), "ok");
  assert.equal(checkFile({ name: "bank.xls", size: 1200 }), "unsupported");
  assert.equal(checkFile({ name: "statement.pdf", size: 1200 }), "unsupported");
  assert.equal(checkFile({ name: "csv", size: 1200 }), "unsupported");
  assert.equal(checkFile({ name: "bank.csv", size: 0 }), "empty");
  assert.equal(checkFile({ name: "bank.csv", size: MAX_FILE_BYTES }), "ok");
  assert.equal(checkFile({ name: "bank.csv", size: MAX_FILE_BYTES + 1 }), "too_large");
  assert.equal(checkFile({ name: "bank.pdf", size: MAX_FILE_BYTES + 1 }), "unsupported"); // the type wins
});

test("fileCheckError uses the spec copy", () => {
  assert.equal(fileCheckError("unsupported").title, "This file type is not supported yet");
  assert.match(fileCheckError("too_large").body, /100 KB/);
  assert.equal(fileCheckError("empty").id, "E1");
});

// ---- error mapping ----

test("unreadable codes map to E1 and keep no file", () => {
  for (const code of ["unreadable_layout", "low_parse_rate", "bad_encoding", "no_rows", "not_csv"]) {
    const v = describeAnalyzeFailure({ status: 422, code, detail: "x" });
    assert.equal(v.id, "E1", code);
    assert.equal(v.title, "We couldn't read this file");
    assert.equal(v.action, "choose_another");
    assert.equal(v.keepFile, false);
  }
});

test("too long, a cell too long and too complex each get one clear message, never the E1 body after the API's sentence", () => {
  const long = describeAnalyzeFailure({ status: 422, code: "too_many_rows", detail: "The file has more than 5,000 rows." });
  assert.equal(long.title, "This file is too long");
  assert.equal(long.body, "It has more than 5,000 rows. Export a shorter period, such as 6 months, and try again.");
  assert.equal(long.action, "choose_another");
  assert.equal(long.keepFile, false);
  const cell = describeAnalyzeFailure({ status: 422, code: "field_too_long", detail: "A cell in the file is too long." });
  assert.match(cell.body, /^A cell in the file holds far too much text\./);
  const complex = describeAnalyzeFailure({ status: 422, code: "too_complex", detail: "The Excel file is too complex to read." });
  assert.match(complex.body, /^This Excel file is too complex to read\. Save the sheet/);
  for (const v of [long, cell, complex]) assert.doesNotMatch(v.body, /could not find a list of transactions/);
  // The generic ones use the spec copy, not the API's wording.
  assert.doesNotMatch(describeAnalyzeFailure({ status: 422, code: "no_rows", detail: "The file is empty." }).body, /empty/);
});

test("unsupported format: 415 and both 422 codes", () => {
  assert.equal(describeAnalyzeFailure({ status: 415 }).id, "E2");
  assert.equal(describeAnalyzeFailure({ status: 422, code: "unsupported_format" }).id, "E2");
  assert.equal(describeAnalyzeFailure({ status: 415, code: "not_supported_format" }).id, "E2");
});

test("unreadable_excel: the API's specific sentence, then the spec's hint, under the spec title", () => {
  const v = describeAnalyzeFailure({ status: 422, code: "unreadable_excel", detail: "The Excel file has tables and macros we cannot read." });
  assert.equal(v.id, "E3");
  assert.equal(v.title, "We couldn't open this Excel file");
  assert.equal(v.body, "The Excel file has tables and macros we cannot read. If the file has a password, save a copy without it and try again.");
  assert.equal(describeAnalyzeFailure({ status: 422, code: "unreadable_excel" }).body, "If the file has a password, save a copy without it and try again.");
});

test("too large: 413 or file_too_large", () => {
  assert.equal(describeAnalyzeFailure({ status: 413 }).id, "E4");
  assert.equal(describeAnalyzeFailure({ status: 422, code: "file_too_large" }).id, "E4");
});

test("rate limit: minutes are rounded up, the file stays, and a missing header says later", () => {
  const v = describeAnalyzeFailure({ status: 429, code: "rate_limited", retryAfter: 1500 });
  assert.equal(v.id, "E5");
  assert.match(v.body, /Try again in 25 minutes\./);
  assert.match(v.body, /Your file was not sent\./);
  assert.equal(v.keepFile, true);
  assert.equal(v.waitSeconds, 1500);
  assert.match(describeAnalyzeFailure({ status: 429, retryAfter: 61 }).body, /in 2 minutes/);
  assert.match(describeAnalyzeFailure({ status: 429, retryAfter: 30 }).body, /in 1 minute\./);
  const later = describeAnalyzeFailure({ status: 429, retryAfter: null });
  assert.match(later.body, /Try again later\./);
  assert.equal(later.waitSeconds, null);
});

test("retry helpers", () => {
  assert.equal(retryMinutes(0), 1);
  assert.equal(retryMinutes(60), 1);
  assert.equal(retryMinutes(61), 2);
  assert.equal(parseRetryAfter("1500"), 1500);
  assert.equal(parseRetryAfter(" 5 "), 5);
  assert.equal(parseRetryAfter("Wed, 21 Oct 2026 07:28:00 GMT"), null);
  assert.equal(parseRetryAfter(null), null);
});

test("503: ai_unavailable never shows the API's detail (it can name a server setting)", () => {
  const v = describeAnalyzeFailure({ status: 503, code: "ai_unavailable", detail: "Import is not available: ANTHROPIC_API_KEY is not configured." });
  assert.equal(v.id, "E7");
  assert.equal(v.title, "The analysis service is busy");
  assert.doesNotMatch(v.body, /ANTHROPIC|configured|key/i);
  assert.equal(v.keepFile, true);
});

test("503 service_busy shows the API's sentence and keeps the file", () => {
  const v = describeAnalyzeFailure({ status: 503, code: "service_busy", detail: "Excel files are being processed right now. Try again in a few seconds." });
  assert.equal(v.id, "E7");
  assert.match(v.body, /Excel files are being processed/);
  assert.equal(v.keepFile, true);
});

test("network failure, timeout and server errors are E6 and keep the file", () => {
  for (const f of [{ status: 0 }, { status: 0, timedOut: true }, { status: 504 }, { status: 500 }, { status: 502 }]) {
    const v = describeAnalyzeFailure(f);
    assert.equal(v.id, "E6");
    assert.equal(v.keepFile, true);
    assert.equal(v.action, "try_again");
  }
});

test("401 is E8 (sign in again); consent_required has its own panel", () => {
  const v = describeAnalyzeFailure({ status: 401 });
  assert.equal(v.id, "E8");
  assert.equal(v.action, "sign_in");
  assert.equal(v.keepFile, false);
  assert.equal(describeAnalyzeFailure({ status: 422, code: "consent_required" }).id, "consent");
});

test("no error copy names a status code, a key or an address", () => {
  const all = [
    describeAnalyzeFailure({ status: 0 }),
    describeAnalyzeFailure({ status: 401 }),
    describeAnalyzeFailure({ status: 413 }),
    describeAnalyzeFailure({ status: 415 }),
    describeAnalyzeFailure({ status: 422, code: "unreadable_layout" }),
    describeAnalyzeFailure({ status: 429, retryAfter: 120 }),
    describeAnalyzeFailure({ status: 503, code: "ai_unavailable" }),
  ];
  for (const v of all) assert.doesNotMatch(`${v.title} ${v.body}`, /\b(40\d|41\d|42\d|50\d)\b|api key|\bip\b|turnstile/i);
});

// ---- stages ----

test("stage lines are timed and never loop back", () => {
  assert.equal(stageAt(0), "Reading your file");
  assert.equal(stageAt(3999), "Reading your file");
  assert.equal(stageAt(4000), "Sorting transactions");
  assert.equal(stageAt(8000), "Grouping into categories");
  assert.equal(stageAt(12000), "Preparing your report");
  assert.equal(stageAt(600_000), "Preparing your report");
});

// ---- report text ----

test("formatShare: whole percent in sv-SE, and <1 % for a small share", () => {
  assert.match(formatShare("0.2200"), /^22\s%$/);
  assert.match(formatShare("0.9100"), /^91\s%$/);
  assert.equal(formatShare("0.0040"), "<1 %");
  assert.match(formatShare("0.0000"), /^0\s%$/);
  assert.match(formatShare("1.0000"), /^100\s%$/);
  assert.equal(formatShare("n/a"), "n/a");
});

test("includedText says how many of the analysed rows are in the report", () => {
  assert.equal(includedText(97, 98), "97 of 98 included");
  assert.equal(includedText(97, 97), "97 included");
  assert.equal(includedText(0, 0), "0 included");
});

test("periodText and morePlacesText", () => {
  assert.equal(periodText({ count: 10, from: "2026-01", to: "2026-10" }), "2026-01 to 2026-10 (10 months)");
  assert.equal(periodText({ count: 1, from: "2026-03", to: "2026-03" }), "2026-03 (1 month)");
  assert.equal(periodText({ count: 0, from: null, to: null }), "");
  assert.equal(morePlacesText(2), "And 2 more places");
  assert.equal(morePlacesText(1), "And 1 more place");
});

// ---- selection and the commit request ----

const money = (amount: string) => ({ amount, currency: "SEK" });
function row(id: number, over: Partial<AnalysisResult["rows"][number]> = {}): AnalysisResult["rows"][number] {
  return {
    row_id: `r${id}`,
    date: "2026-10-01",
    description: `Place ${id}`,
    original_description: `PLACE ${id}`,
    fingerprint: `${id}`.padStart(64, "0"),
    amount: "10.00",
    currency: "SEK",
    kind: "expense",
    category_id: "11111111-1111-4111-8111-111111111111",
    report_category: "groceries",
    flags: [],
    included_by_default: true,
    ...over,
  };
}
const empty = { count: 0, total: money("0.00"), categories: [] };
function result(over: Partial<AnalysisResult> = {}): AnalysisResult {
  return {
    import_id: "22222222-2222-4222-8222-222222222222",
    summary: { months_covered: { count: 1, from: "2026-10", to: "2026-10" }, expenses: { count: 0, total: money("0.00") }, income: { count: 0, total: money("0.00") }, categories: [] },
    categories: [],
    proposed_contracts: [
      { proposal_id: "c_0a1b2c3d4e5f", name: "Rent", amount: money("8500.00"), frequency: "monthly", occurrences: 3, first_date: "2026-08-01", last_date: "2026-10-01", next_date: "2026-11-01", category_id: "11111111-1111-4111-8111-111111111111" },
    ],
    proposed_income_sources: [
      { proposal_id: "s_1b2c3d4e5f6a", name: "Pay", amount: money("28500.00"), frequency: "monthly", type: "salary", occurrences: 3, first_date: "2026-08-25", last_date: "2026-10-25" },
    ],
    rows: [row(1), row(2, { kind: "income" }), row(3, { included_by_default: false, flags: ["possible_transfer"] })],
    skipped: [],
    report: { period: { count: 1, from: "2026-10", to: "2026-10" }, counts: { transactions: 2, expenses: 1, earnings: 1 }, earnings: empty, expenses: empty, warnings: [] },
    ...over,
  };
}

test("initialReview follows included_by_default and ticks every proposal", () => {
  const r = initialReview(result());
  assert.deepEqual(r.included, { r1: true, r2: true, r3: false });
  assert.deepEqual(r.proposals, { c_0a1b2c3d4e5f: true, s_1b2c3d4e5f6a: true });
  assert.deepEqual(r.categories, {});
});

test("selectionCounts counts ticked rows and proposals; the breakdown leaves zero counts out", () => {
  const a = result();
  const review = initialReview(a);
  const counts = selectionCounts(a, review);
  assert.deepEqual(counts, { expenses: 1, earnings: 1, contracts: 1, incomeSources: 1 });
  assert.equal(breakdownText(counts), "1 expense · 1 earnings entry · 1 contract · 1 income source");
  review.included.r3 = true;
  review.included.r2 = false;
  review.proposals["c_0a1b2c3d4e5f"] = false;
  const next = selectionCounts(a, review);
  assert.deepEqual(next, { expenses: 2, earnings: 0, contracts: 0, incomeSources: 1 });
  assert.equal(breakdownText(next), "2 expenses · 1 income source");
  assert.equal(breakdownText({ expenses: 0, earnings: 0, contracts: 0, incomeSources: 0 }), "");
  assert.equal(hasSelection({ expenses: 0, earnings: 0, contracts: 0, incomeSources: 0 }), false);
  assert.equal(hasSelection({ expenses: 0, earnings: 0, contracts: 1, incomeSources: 0 }), true);
});

test("buildCommitRequest: import_id, ticked row ids, only real category moves, ticked proposals, every row", () => {
  const a = result();
  const review = initialReview(a);
  review.included.r1 = false;
  review.included.r3 = true;
  review.categories.r2 = "33333333-3333-4333-8333-333333333333"; // moved
  review.categories.r3 = "11111111-1111-4111-8111-111111111111"; // "moved" back to where it was: not an override
  review.proposals["s_1b2c3d4e5f6a"] = false;
  const req = buildCommitRequest(a, review);
  assert.equal(req.import_id, a.import_id);
  assert.deepEqual(req.row_ids, ["r2", "r3"]);
  assert.deepEqual(req.category_overrides, [{ row_id: "r2", category_id: "33333333-3333-4333-8333-333333333333" }]);
  assert.deepEqual(req.accepted_proposals, ["c_0a1b2c3d4e5f"]);
  assert.equal(req.rows.length, 3); // the server keeps nothing between analyse and commit
  assert.deepEqual(Object.keys(req.rows[0]).sort(), ["amount", "category_id", "currency", "date", "description", "fingerprint", "flags", "kind", "original_description", "report_category", "row_id"]);
  assert.equal(req.rows[0].amount, "10.00"); // the decimal string, untouched
});

test("addedText uses the commit's own counts and leaves zeros out", () => {
  assert.equal(addedText({ expenses: 200, income_entries: 12, contracts: 3, income_sources: 1 }), "Added to Personal: 212 transactions, 3 contracts, 1 income source.");
  assert.equal(addedText({ expenses: 1, income_entries: 0, contracts: 0, income_sources: 0 }), "Added to Personal: 1 transaction.");
});

test("save failures: 401 needs sign-in, import_in_progress retries, others retry", () => {
  assert.equal(describeSaveFailure({ status: 401 }).kind, "session");
  assert.equal(describeSaveFailure({ status: 401 }).action, "sign_in");
  // A transient 409 is not "already saved": it retries, with the same import id.
  const busy = describeSaveFailure({ status: 409, code: "import_in_progress", detail: "This import is in progress." });
  assert.equal(busy.kind, "in_progress");
  assert.equal(busy.action, "retry");
  assert.equal(busy.actionLabel, "Retry");
  assert.equal(busy.body, "Still saving your transactions. Try again in a moment.");
  for (const status of [0, 500, 422]) {
    const v = describeSaveFailure({ status });
    assert.equal(v.title, "We could not save the import");
    assert.equal(v.body, "Nothing was added. Try again. Your choices are still here.");
    assert.equal(v.action, "retry");
  }
});

test("labels say what each number counts", () => {
  const a = result();
  assert.equal(reviewLabel(a), "Review transactions (3), 1 left out by default");
  assert.equal(reviewLabel(result({ rows: [row(1), row(2)] })), "Review transactions (2)");
  assert.equal(proposalsLabel(2, 1), "Review the recurring payments and income sources");
  assert.equal(proposalsLabel(2, 0), "Review the recurring payments");
  assert.equal(proposalsLabel(0, 1), "Review the income sources");
});

test("anySignal aborts when any input does, with or without AbortSignal.any", () => {
  const original = AbortSignal.any;
  try {
    for (const native of [true, false]) {
      if (!native) (AbortSignal as unknown as { any?: unknown }).any = undefined;
      const a = new AbortController();
      const b = new AbortController();
      const joined = anySignal([a.signal, b.signal]);
      assert.equal(joined.aborted, false);
      b.abort();
      assert.equal(joined.aborted, true);
      const done = new AbortController();
      done.abort();
      assert.equal(anySignal([new AbortController().signal, done.signal]).aborted, true);
    }
  } finally {
    AbortSignal.any = original;
  }
});

test("rows: tags come from the flags, warnings and skipped reasons have text", () => {
  assert.deepEqual(rowTags(row(1, { flags: ["possible_duplicate", "unknown_category"] })), ["possible_duplicate", "unknown_category"]);
  assert.deepEqual(rowTags(row(1)), []);
  assert.deepEqual(warningLines(result({ report: { ...result().report, warnings: [{ code: "sheet_chosen" }, { code: "mystery" }] } })).length, 1);
  assert.deepEqual(skipSummary([{ row_number: 4, reason_code: "zero_amount" }, { row_number: 9, reason_code: "duplicate_existing" }, { row_number: 12, reason_code: "zero_amount" }]), [
    { code: "zero_amount", count: 2 },
    { code: "duplicate_existing", count: 1 },
  ]);
});

test("isEmptyReport", () => {
  assert.equal(isEmptyReport(result()), false);
  assert.equal(isEmptyReport(result({ rows: [], report: { ...result().report, counts: { transactions: 0, expenses: 0, earnings: 0 } } })), true);
});

test("welcome copy asks for one file and does not promise several (HEM-040 is not built)", () => {
  assert.equal(WELCOME_TITLE, "Welcome to HemFin");
  assert.match(WELCOME_TEXT, /^Upload a file with your bank transactions/);
  for (const text of [WELCOME_TEXT, MORE_TRANSACTIONS_TEXT]) assert.doesNotMatch(text, /files|one or more|several|multiple/i);
  assert.ok(WELCOME_TEXT.length <= 120);
});
