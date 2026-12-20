import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  activeFilterCount,
  clearedFilters,
  defaultFilters,
  filterButtonLabel,
  filtersToQuery,
  groupByDate,
  isFiltered,
  parseType,
  parsePeriod,
  PERIOD_OPTIONS,
  periodQuery,
  toEntryDraft,
  toExpenseDraft,
  transactionMeta,
  transactionTitle,
  type TransactionResponse,
} from "./transactions.ts";

const base: TransactionResponse = {
  id: "t1",
  kind: "expense",
  date: "2026-11-12",
  amount: "64.20",
  currency: "SEK",
  description: null,
  merchant: "Corner Market",
  category: { id: "c-food", name: "Food" },
  source: "manual",
  contract_id: null,
  income_source: null,
  member_user_id: null,
  created_at: "2026-11-12T10:00:00Z",
};
const earning: TransactionResponse = {
  ...base,
  id: "t2",
  kind: "income",
  amount: "28500.00",
  merchant: null,
  description: "Salary, Northwind Ltd",
  category: null,
  income_source: { id: "s1", name: "Northwind" },
};

describe("filters", () => {
  const today = "2026-11-27";
  it("start on all types in this month, with nothing else", () => {
    assert.deepEqual(defaultFilters(), { type: "all", period: "month", category_id: "", imported: false, contract_id: "" });
    assert.equal(defaultFilters("spending", "k1").contract_id, "k1");
    assert.equal(defaultFilters("all", "", "year").period, "year");
  });
  it("send only what is set, with the API's words (spending is `expense`, earnings is `income`)", () => {
    assert.deepEqual(filtersToQuery(defaultFilters(), today), {
      kind: undefined,
      month: "2026-11",
      category_id: undefined,
      contract_id: undefined,
      source: undefined,
    });
    const f = { ...defaultFilters("earnings"), category_id: "c1", imported: true, contract_id: "k1" };
    assert.deepEqual(filtersToQuery(f, today), { kind: "income", month: "2026-11", category_id: "c1", contract_id: "k1", source: "import" });
    assert.equal(filtersToQuery({ ...f, type: "spending", period: "all" }, today).kind, "expense");
    assert.deepEqual(filtersToQuery({ ...f, period: "all" }, today).month, undefined);
  });
  it("counts what sits behind the Filter disclosure, not the type or the period", () => {
    const d = defaultFilters("spending");
    assert.equal(activeFilterCount(d), 0);
    assert.equal(filterButtonLabel(d), "Filter");
    assert.equal(activeFilterCount({ ...d, category_id: "c1", imported: true }), 2);
    assert.equal(filterButtonLabel({ ...d, imported: true }), "Filter: 1 applied");
  });
  it("tells a narrowed list from the whole one", () => {
    assert.equal(isFiltered(clearedFilters()), false);
    assert.equal(isFiltered(defaultFilters()), true);
    assert.equal(isFiltered({ ...clearedFilters(), type: "earnings" }), true);
    assert.equal(isFiltered({ ...clearedFilters(), imported: true }), true);
  });
  it("reads the type and the period from the URL, falling back to all and this month", () => {
    assert.deepEqual(["spending", "earnings", "all", "income", "", undefined, null].map(parseType), ["spending", "earnings", "all", "all", "all", "all", "all"]);
    assert.deepEqual(["3months", "year", "all", "month", "week", "", undefined, null].map(parsePeriod), ["3months", "year", "all", "month", "month", "month", "month", "month"]);
  });
});

describe("period", () => {
  it("this month is one month; all time sends nothing", () => {
    assert.deepEqual(periodQuery("month", "2026-02-10"), { month: "2026-02" });
    assert.deepEqual(periodQuery("all", "2026-02-10"), {});
  });
  it("this year starts on 1 January", () => {
    assert.deepEqual(periodQuery("year", "2026-12-31"), { from: "2026-01-01" });
  });
  it("the last 3 months start two months back, across a year end", () => {
    assert.deepEqual(periodQuery("3months", "2026-11-27"), { from: "2026-09-01" });
    assert.deepEqual(periodQuery("3months", "2026-02-10"), { from: "2025-12-01" });
    assert.deepEqual(periodQuery("3months", "2026-01-31"), { from: "2025-11-01" });
  });
  it("offers exactly the four spec options, this month first", () => {
    assert.deepEqual(PERIOD_OPTIONS.map((o) => o.label), ["This month", "Last 3 months", "This year", "All time"]);
  });
});
describe("rows", () => {
  it("titles a row by description, then merchant, then category", () => {
    assert.equal(transactionTitle(base), "Corner Market");
    assert.equal(transactionTitle({ ...base, description: "  Groceries " }), "Groceries");
    assert.equal(transactionTitle({ ...base, merchant: null }), "Food");
    assert.equal(transactionTitle({ ...base, merchant: null, category: null }), "Spending");
    assert.equal(transactionTitle({ ...earning, description: null, income_source: null }), "Earnings");
  });
  it("puts the category and the merchant in the meta line, without repeating the title", () => {
    assert.equal(transactionMeta(base, transactionTitle(base)), "Food");
    const described = { ...base, description: "Groceries" };
    assert.equal(transactionMeta(described, transactionTitle(described)), "Food · Corner Market");
  });
  it("says Earnings in the meta line, with the source name", () => {
    assert.equal(transactionMeta(earning, transactionTitle(earning)), "Earnings · Northwind");
    const bare = { ...earning, description: null };
    assert.equal(transactionMeta(bare, transactionTitle(bare)), "Earnings");
    assert.equal(transactionMeta({ ...earning, income_source: null }, "x"), "Earnings");
  });
  it("groups a newest-first list by calendar date, keeping a day that continues in one group", () => {
    const groups = groupByDate(["2026-11-12", "2026-11-12", "2026-11-09", "2026-10-30"], (d) => d);
    assert.deepEqual(
      groups.map((g) => [g.key, g.items.length]),
      [
        ["2026-11-12", 2],
        ["2026-11-09", 1],
        ["2026-10-30", 1],
      ],
    );
    assert.deepEqual(groupByDate([], (d: string) => d), []);
  });
});

describe("opening the existing dialogs", () => {
  it("maps a spending row to the expense form's record", () => {
    const row = { ...base, description: "Groceries", contract_id: "k1", member_user_id: "u1" };
    assert.deepEqual(toExpenseDraft(row), {
      id: "t1",
      amount: "64.20",
      currency: "SEK",
      category_id: "c-food",
      spent_on: "2026-11-12",
      description: "Groceries",
      merchant: "Corner Market",
      contract_id: "k1",
      member_user_id: "u1",
    });
  });
  it("maps an earnings row to the earnings form's record", () => {
    assert.deepEqual(toEntryDraft(earning), {
      id: "t2",
      amount: "28500.00",
      currency: "SEK",
      received_on: "2026-11-12",
      source_id: "s1",
      description: "Salary, Northwind Ltd",
      member_user_id: null,
    });
  });
});
