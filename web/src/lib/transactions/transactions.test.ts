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
  periodOptions,
  periodOptionsFor,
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
  income_source_id: null,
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
  category: { id: null, name: "Northwind" },
  income_source_id: "s1",
};

describe("filters", () => {
  it("start on all types in the current month, with nothing else", () => {
    assert.deepEqual(defaultFilters("2026-11-27"), { type: "all", month: "2026-11", category_id: "", imported: false, contract_id: "" });
    assert.equal(defaultFilters("2026-11-27", "spending", "k1").contract_id, "k1");
  });
  it("send only what is set, with the API's words (spending is `expense`, earnings is `income`)", () => {
    assert.deepEqual(filtersToQuery(defaultFilters("2026-11-27")), {
      kind: undefined,
      month: "2026-11",
      category_id: undefined,
      contract_id: undefined,
      source: undefined,
    });
    const f = { ...defaultFilters("2026-11-27", "earnings"), category_id: "c1", imported: true, contract_id: "k1" };
    assert.deepEqual(filtersToQuery(f), { kind: "income", month: "2026-11", category_id: "c1", contract_id: "k1", source: "import" });
    assert.equal(filtersToQuery({ ...f, type: "spending", month: "" }).kind, "expense");
    assert.equal(filtersToQuery({ ...f, month: "" }).month, undefined);
  });
  it("counts what sits behind the Filter disclosure, not the type or the period", () => {
    const d = defaultFilters("2026-11-27", "spending");
    assert.equal(activeFilterCount(d), 0);
    assert.equal(filterButtonLabel(d), "Filter");
    assert.equal(activeFilterCount({ ...d, category_id: "c1", imported: true }), 2);
    assert.equal(filterButtonLabel({ ...d, imported: true }), "Filter: 1 applied");
  });
  it("tells a narrowed list from the whole one", () => {
    assert.equal(isFiltered(clearedFilters()), false);
    assert.equal(isFiltered(defaultFilters("2026-11-27")), true);
    assert.equal(isFiltered({ ...clearedFilters(), type: "earnings" }), true);
    assert.equal(isFiltered({ ...clearedFilters(), imported: true }), true);
  });
  it("reads the type from the URL, falling back to all", () => {
    assert.deepEqual(["spending", "earnings", "all", "income", "", undefined, null].map(parseType), [
      "spending",
      "earnings",
      "all",
      "all",
      "all",
      "all",
      "all",
    ]);
  });
});

describe("period options", () => {
  it("lists this month, eleven earlier months across a year end, then all time", () => {
    const options = periodOptions("2026-02-10");
    assert.equal(options.length, 13);
    assert.deepEqual(options[0], { value: "2026-02", label: "This month" });
    assert.deepEqual(options[1], { value: "2026-01", label: "January 2026" });
    assert.deepEqual(options[2], { value: "2025-12", label: "December 2025" });
    assert.deepEqual(options[11], { value: "2025-03", label: "March 2025" });
    assert.deepEqual(options[12], { value: "", label: "All time" });
  });
  it("adds a month outside the twelve so the select can show it", () => {
    assert.equal(periodOptionsFor("2026-11-27", "2024-05")[0].value, "2024-05");
    assert.equal(periodOptionsFor("2026-11-27", "2026-10").length, 13);
    assert.equal(periodOptionsFor("2026-11-27", "").length, 13);
  });
});

describe("rows", () => {
  it("titles a row by description, then merchant, then category", () => {
    assert.equal(transactionTitle(base), "Corner Market");
    assert.equal(transactionTitle({ ...base, description: "  Groceries " }), "Groceries");
    assert.equal(transactionTitle({ ...base, merchant: null }), "Food");
    assert.equal(transactionTitle({ ...base, merchant: null, category: null }), "Spending");
    assert.equal(transactionTitle({ ...earning, description: null, category: null }), "Earnings");
  });
  it("puts the category and the merchant in the meta line, without repeating the title", () => {
    assert.equal(transactionMeta(base, transactionTitle(base)), "Food");
    const described = { ...base, description: "Groceries" };
    assert.equal(transactionMeta(described, transactionTitle(described)), "Food · Corner Market");
  });
  it("says Earnings in the meta line, with the source name", () => {
    assert.equal(transactionMeta(earning, transactionTitle(earning)), "Earnings · Northwind");
    const bare = { ...earning, description: null, category: { id: null, name: "Northwind" } };
    assert.equal(transactionMeta(bare, transactionTitle(bare)), "Earnings");
    assert.equal(transactionMeta({ ...earning, category: null }, "x"), "Earnings");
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
