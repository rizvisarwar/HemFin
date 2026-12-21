// Mock of the bank file analysis routes (HEM-029 analyse and commit, HEM-033 report), for the HEM-034
// Playwright tests. It mirrors the response shapes of api/src/hemfin/modules/imports/schemas.py closely
// enough for the UI. No AI and no parsing: what the file is called decides what comes back.
//
//   mock-<code>.csv|xlsx  answers with that error (see ERRORS below)
//   mock-slow.csv         succeeds after 6 s (to watch the stage lines)
//   mock-hang.csv         does not answer for 25 s (to press Cancel)
//   mock-empty.csv        succeeds with no transactions at all
//   mock-warning.csv      succeeds, with the `sheet_chosen` warning
//   mock-plain.csv        succeeds with no row left out (no transfer row): all counts are equal
//   mock-hostile.csv      succeeds with hostile place names (markup, a very long unbroken word, right-to-left text)
//   anything else         succeeds with the realistic report below
//
// The report's totals are computed here, in integer cents, from the same rows the response carries, so
// the numbers on screen always add up. (The browser under test does no money maths.)

const SEK = "SEK";

const ERRORS = {
  unreadable_layout: [422, "The columns of the file could not be identified."],
  low_parse_rate: [422, "Too many rows could not be read."],
  bad_encoding: [422, "The text could not be read."],
  no_rows: [422, "The file is empty."],
  too_many_rows: [422, "The file has more than 5,000 rows."],
  field_too_long: [422, "A cell in the file is too long."],
  too_complex: [422, "The Excel file is too complex to read."],
  unsupported_format: [422, "CSV and Excel files are supported for now."],
  not_supported_format: [415, "Only CSV and Excel files are supported."],
  unreadable_excel: [422, "The Excel file is password protected."],
  file_too_large: [413, "The file is larger than 900 KB."],
  rate_limited: [429, "Too many analyses. Try again later."],
  service_busy: [503, "Excel files are being processed right now. Try again in a few seconds."],
  ai_unavailable: [503, "Import is not available: ANTHROPIC_API_KEY is not configured."],
  consent_required: [422, "ai_consent must be true to analyse a file."],
  session_ended: [401, "Not authenticated."],
  server_error: [500, undefined],
  gateway_timeout: [504, undefined],
};
const RETRY_AFTER = { rate_limited: "1500", service_busy: "5" };

// Report categories: key, display name, the mock's own category key, and the places (merchant, original text, cents).
const place = (name, cents, count = 1) => ({ name, cents, count });
const EXPENSES = [
  {
    key: "groceries",
    name: "Grocery shopping",
    cat: "food",
    // Twelve places, so the expanded row shows ten and "And 2 more places".
    places: ["ICA Maxi", "Coop Konsum", "Willys", "Hemköp", "City Gross", "Lidl", "Mathem", "Matöppet", "ICA Nära", "Coop Extra", "Willys Hemma", "Tempo"].map((n, i) =>
      place(n, 61250 - i * 3750, 1 + (i % 3)),
    ),
  },
  { key: "housing", name: "Housing", cat: "housing.rent", places: [place("Brf Solsidan, hyra", 850000, 10)] },
  { key: "utilities", name: "Utilities", cat: "utility.electricity", places: [place("Vattenfall", 74000, 4), place("Telia", 59900, 4)] },
  { key: "dining", name: "Dining out", cat: "food", places: [place("Max Hamburgerrestauranger", 15900, 3), place("Espresso House", 8900, 5), place("Pizzeria Napoli", 32000, 2)] },
  { key: "transport", name: "Public transport", cat: "transport", places: [place("SL Access", 86000, 5)] },
  { key: "subscriptions", name: "Subscriptions", cat: "subscription.streaming", places: [place("Netflix", 10900, 10), place("Spotify", 11900, 10)] },
  { key: "shopping", name: "Shopping", cat: "other", places: [place("H&M", 79900, 2), place("Elgiganten", 249900, 1)] },
  { key: "medical", name: "Medical", cat: "health", places: [place("Apotek Hjärtat", 31900, 3)] },
  { key: "other", name: "Other", cat: "other", places: [place("Okänd betalning", 12500, 2)] },
];
const EARNINGS = [
  { key: "salary", name: "Salary", cat: "income.salary", places: [place("Acme AB, lön", 2850000, 10)] },
  { key: "other_income", name: "Other earnings", cat: "income.other", places: [place("Swish från Sam", 290000, 2)] },
];

const HOSTILE = ["<img src=x onerror=alert(1)>", "A".repeat(140), "\u05e9\u05dc\u05d5\u05dd \u05e2\u05d5\u05dc\u05dd \u0645\u0631\u062d\u0628\u0627"];
/** The expense groups of a variant. "hostile" renames the first three places of the first group. */
function expenseGroups(variant) {
  if (variant !== "hostile") return EXPENSES;
  return EXPENSES.map((g, gi) => (gi === 0 ? { ...g, places: g.places.map((p, i) => (i < 3 ? { ...p, name: HOSTILE[i] } : p)) } : g));
}

const sumCents = (places) => places.reduce((n, p) => n + p.cents * p.count, 0);
const money = (cents) => ({ amount: (cents / 100).toFixed(2), currency: SEK });
const shareOf = (part, whole) => (whole === 0 ? "0.0000" : (part / whole).toFixed(4));

function column(groups) {
  const total = groups.reduce((n, g) => n + sumCents(g.places), 0);
  const categories = groups
    .map((g) => {
      const cents = sumCents(g.places);
      const items = [...g.places].sort((a, b) => b.cents * b.count - a.cents * a.count);
      return {
        key: g.key,
        name: g.name,
        count: g.places.reduce((n, p) => n + p.count, 0),
        total: money(cents),
        share: shareOf(cents, total),
        items: items.slice(0, 10).map((p) => ({ name: p.name, count: p.count, total: money(p.cents * p.count) })),
        items_truncated: items.length > 10,
        more_items: Math.max(0, items.length - 10),
      };
    })
    .sort((a, b) => Number(b.total.amount) - Number(a.total.amount));
  return { count: categories.reduce((n, c) => n + c.count, 0), total: money(total), categories };
}

/** One analysed row per transaction (a place can repeat), newest first. */
function buildRows(uuidFor, categoryId, expenseList, withTransfer) {
  const rows = [];
  let n = 0;
  const groups = [...expenseList.map((g) => ({ ...g, kind: "expense" })), ...EARNINGS.map((g) => ({ ...g, kind: "income" }))];
  for (const g of groups) {
    for (const p of g.places) {
      for (let i = 0; i < p.count; i++) {
        n += 1;
        const month = 1 + ((n * 7) % 10);
        const day = 1 + ((n * 11) % 27);
        rows.push({
          row_id: `r${n}`,
          date: `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
          description: p.name,
          original_description: `${p.name.toUpperCase()} ${1000 + n}`.replace(/\d{4}$/, "****"),
          amount: (p.cents / 100).toFixed(2),
          currency: SEK,
          kind: g.kind,
          category_id: categoryId(g.cat),
          report_category: g.key,
          flags: g.key === "other" ? ["unknown_category"] : [],
          included_by_default: true,
        });
      }
    }
  }
  // Two rows the user should look at: a possible duplicate, and a transfer that is left out by default.
  rows[0].flags = ["possible_duplicate"];
  if (withTransfer) rows.push({
    row_id: `r${n + 1}`,
    date: "2026-10-02",
    description: "Överföring till sparkonto",
    original_description: "ÖVERFÖRING 123456****",
    amount: "5000.00",
    currency: SEK,
    kind: "expense",
    category_id: categoryId("other"),
    report_category: "other",
    flags: ["possible_transfer"],
    included_by_default: false,
  });
  return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.row_id < b.row_id ? -1 : 1));
}

/** The response of a successful analysis. `variant` is "empty" or "warning" for those special files. */
export function buildAnalysis({ uuidFor, importId, categories, categoryId, variant }) {
  if (variant === "empty") {
    return {
      import_id: importId,
      summary: { months_covered: { count: 0, from: null, to: null }, expenses: { count: 0, total: money(0) }, income: { count: 0, total: money(0) }, categories: [] },
      categories,
      proposed_contracts: [],
      proposed_income_sources: [],
      rows: [],
      skipped: [],
      report: {
        period: { count: 0, from: null, to: null },
        counts: { transactions: 0, expenses: 0, earnings: 0 },
        earnings: column([]),
        expenses: column([]),
        warnings: [],
      },
    };
  }
  const expenseList = expenseGroups(variant);
  const rows = buildRows(uuidFor, categoryId, expenseList, variant !== "plain");
  const included = rows.filter((r) => r.included_by_default);
  const expenses = column(expenseList);
  const earnings = column(EARNINGS);
  return {
    import_id: importId,
    summary: {
      months_covered: { count: 10, from: "2026-01", to: "2026-10" },
      expenses: { count: expenses.count, total: expenses.total },
      income: { count: earnings.count, total: earnings.total },
      categories: [],
    },
    categories,
    proposed_contracts: [
      { proposal_id: "c_0a1b2c3d4e5f", name: "Brf Solsidan, hyra", amount: money(850000), frequency: "monthly", occurrences: 10, first_date: "2026-01-27", last_date: "2026-10-27", next_date: "2026-11-27", category_id: categoryId("housing.rent") },
      { proposal_id: "c_1b2c3d4e5f6a", name: "Netflix", amount: money(10900), frequency: "monthly", occurrences: 10, first_date: "2026-01-15", last_date: "2026-10-15", next_date: "2026-11-15", category_id: categoryId("subscription.streaming") },
    ],
    proposed_income_sources: [
      { proposal_id: "s_2c3d4e5f6a7b", name: "Acme AB, lön", amount: money(2850000), frequency: "monthly", type: "salary", occurrences: 10, first_date: "2026-01-25", last_date: "2026-10-25" },
    ],
    rows,
    skipped: [
      { row_number: 14, reason_code: "duplicate_existing" },
      { row_number: 31, reason_code: "duplicate_existing" },
      { row_number: 58, reason_code: "zero_amount" },
    ],
    report: {
      period: { count: 10, from: "2026-01", to: "2026-10" },
      counts: { transactions: included.length, expenses: included.filter((r) => r.kind === "expense").length, earnings: included.filter((r) => r.kind === "income").length },
      earnings,
      expenses,
      warnings: variant === "warning" ? [{ code: "sheet_chosen" }] : [],
    },
  };
}

/**
 * Registers the routes. `h` carries the helpers of mock-backend.mjs (they are not exported there).
 * Test controls: POST /__test/import-mode {email, commit_fail?: {status, times}}, POST /__test/import-last {email}.
 */
export function registerAnalysisRoutes(h) {
  const { addRoute, inSpace, userState, userIdOf, uuidFor, financeOf, contractsOf, newContract, stampFor, categoriesOf, problem } = h;
  const committed = new Map(); // `${spaceId}:${importId}` -> CommitOut
  let seq = 0;

  const coded = (status, code, detail, headers) => [
    status,
    { type: `urn:hemfin:problem:${code}`, title: "Problem", status, code, ...(detail ? { detail } : {}) },
    "application/problem+json",
    headers,
  ];

  const categoryId = (key) => (key === "income.other" ? uuidFor("category:income.other") : (categoriesOf().find((c) => c.key === key) ?? categoriesOf().find((c) => c.key === "other")).id);
  const analysisCategories = () => [
    ...categoriesOf(),
    { id: uuidFor("category:income.other"), key: "income.other", name: "Other earnings", parent_key: "income", kind: "income", system: true },
  ];

  addRoute(
    "POST",
    /^\/api\/v1\/spaces\/([^/]+)\/imports\/analyze$/,
    inSpace("member", async ({ body, me, space }) => {
      const part = body.__multipart;
      const file = part?.file;
      me.last_analyze = { space_id: space.id, filename: file?.filename ?? null, size: file?.size ?? 0, ai_consent: part?.fields?.ai_consent ?? null, parts: part?.names ?? [] };
      me.analyze_count = (me.analyze_count ?? 0) + 1;
      if (part?.fields?.ai_consent !== "true") return coded(422, "consent_required", ERRORS.consent_required[1]);
      const name = file?.filename ?? "";
      const code = /^mock-([a-z_]+)\./.exec(name)?.[1];
      if (code && ERRORS[code]) {
        const [status, detail] = ERRORS[code];
        if (status === 401) return problem(401, detail);
        if (status === 500 || status === 504) return [status, { type: "about:blank", title: "Error", status }, "application/problem+json"];
        return coded(status, code, detail, RETRY_AFTER[code] ? { "retry-after": RETRY_AFTER[code] } : undefined);
      }
      if (code === "slow") await new Promise((r) => setTimeout(r, 6000));
      if (code === "hang") await new Promise((r) => setTimeout(r, 25000));
      // Counted when the answer is ready, so a test can wait for a slow one to be over instead of sleeping.
      me.analyze_answered = (me.analyze_answered ?? 0) + 1;
      seq += 1;
      const importId = uuidFor(`import:${space.id}:${seq}:${Math.random()}`);
      return [200, buildAnalysis({ uuidFor, importId, categories: analysisCategories(), categoryId, variant: ["empty", "warning", "plain", "hostile"].includes(code) ? code : "report" })];
    }),
  );

  addRoute(
    "POST",
    /^\/api\/v1\/spaces\/([^/]+)\/imports\/commit$/,
    inSpace("member", async ({ body, me, space, claims }) => {
      me.last_commit = body;
      const failing = me.commit_fail;
      if (failing && failing.times > 0) {
        failing.times -= 1;
        if (failing.status === 401) return problem(401, "Not authenticated.");
        if (failing.status === 409 && failing.code === "import_in_progress") return coded(409, "import_in_progress", "This import is in progress.");
        if (failing.status === 409) return coded(409, "rows_changed", "Some rows already exist in this space. Nothing was added.");
        return [500, { type: "about:blank", title: "Internal Server Error", status: 500 }, "application/problem+json"];
      }
      me.commit_count = (me.commit_count ?? 0) + 1;
      if (me.commit_delay_ms) await new Promise((r) => setTimeout(r, me.commit_delay_ms));
      const key = `${space.id}:${body.import_id}`;
      if (committed.has(key)) return [200, committed.get(key)];
      const wanted = new Set(body.row_ids ?? []);
      const moved = new Map((body.category_overrides ?? []).map((o) => [o.row_id, o.category_id]));
      const ids = { expenses: [], income_entries: [], contracts: [], income_sources: [] };
      for (const row of body.rows ?? []) {
        if (!wanted.has(row.row_id)) continue;
        const now = stampFor();
        const base = { id: uuidFor(`imported:${space.id}:${row.row_id}:${body.import_id}`), space_id: space.id, member_user_id: null, description: row.description, amount: row.amount, currency: SEK, source: "import", created_by: claims.sub, created_at: now, updated_at: now };
        if (row.kind === "expense") {
          financeOf(space.id, "expenses").push({ ...base, merchant: null, contract_id: null, spent_on: row.date, category_id: moved.get(row.row_id) ?? row.category_id });
          ids.expenses.push(base.id);
        } else {
          financeOf(space.id, "entries").push({ ...base, source_id: null, received_on: row.date });
          ids.income_entries.push(base.id);
        }
      }
      const accepted = new Set(body.accepted_proposals ?? []);
      const proposals = buildAnalysis({ uuidFor, importId: body.import_id, categories: [], categoryId, variant: "report" });
      for (const p of proposals.proposed_contracts) {
        if (!accepted.has(p.proposal_id)) continue;
        const c = newContract(space, claims.sub, { name: p.name, category_id: p.category_id, amount: p.amount.amount, currency: SEK, frequency: p.frequency, start_date: p.first_date, source: "import" });
        contractsOf(space.id).push(c);
        ids.contracts.push(c.id);
      }
      for (const p of proposals.proposed_income_sources) {
        if (!accepted.has(p.proposal_id)) continue;
        const now = stampFor();
        const s = { id: uuidFor(`source:${space.id}:${p.proposal_id}`), space_id: space.id, member_user_id: null, active: true, name: p.name, type: p.type, amount: p.amount.amount, currency: SEK, frequency: p.frequency, created_by: claims.sub, created_at: now, updated_at: now };
        financeOf(space.id, "sources").push(s);
        ids.income_sources.push(s.id);
      }
      const out = {
        import_id: body.import_id,
        created: { expenses: ids.expenses.length, income_entries: ids.income_entries.length, contracts: ids.contracts.length, income_sources: ids.income_sources.length },
        created_ids: ids,
      };
      committed.set(key, out);
      return [201, out];
    }),
  );

  // Test helpers.
  addRoute("POST", /^\/__test\/import-mode$/, async ({ body }) => {
    const me = userState({ sub: userIdOf(body.email), email: body.email });
    if ("commit_fail" in body) me.commit_fail = body.commit_fail;
    if ("commit_delay_ms" in body) me.commit_delay_ms = body.commit_delay_ms;
    return [204, null];
  });
  addRoute("POST", /^\/__test\/import-last$/, async ({ body }) => {
    const me = userState({ sub: userIdOf(body.email), email: body.email });
    return [200, { analyze: me.last_analyze ?? null, analyze_count: me.analyze_count ?? 0, analyze_answered: me.analyze_answered ?? 0, commit_count: me.commit_count ?? 0, commit: me.last_commit ?? null }];
  });
}
