# HEM-029: API, bank CSV import (analyse and commit)

**Phase:** 5b (Quick start import) · **Status:** Todo · **Owner:** Engineer · **Depends on:** HEM-019 (expenses and income), HEM-024 (SEK only)
**PM security review required** (file upload, Spaces).

## Goal
A member uploads a bank CSV, gets back an analysis to review, then approves it and the records are created. The file is never stored.

## Acceptance criteria
- [ ] **`POST /api/v1/spaces/{space_id}/imports/analyze`** (`require_space_member()`, multipart CSV). Returns a preview, **writes nothing**. The file is processed in memory and discarded.
  - Limits: CSV only (content check, not just extension), at most 2 MB and 5,000 rows, UTF-8 and Windows-1252 decoding, no formulas or macros evaluated, CSV-injection-safe values.
  - **No manual column mapping anywhere.** The AI works out the file layout.
  - **Step 1, layout detection (Haiku, structured output):** the model gets the header row plus at most 15 sample rows and returns a layout: delimiter, header row, date format, decimal and thousands separators, column roles (date, description/merchant, amount, or debit/credit, optional currency and balance), sign convention, and a confidence. The server validates the layout against a strict schema, then parses **every row deterministically** with it. The LLM never sees the full file and never does arithmetic.
  - If the layout fails validation, or the parse success rate on the full file is below 95%, retry once with the parse errors as feedback. If it still fails, fall back to the deterministic heuristics (delimiter, date and number sniffing). If that also fails, return a 422 problem+json: "We couldn't read this file" with the reason. No mapping screen.
  - **Step 2, categorisation and merchant clean-up (Haiku):** send only the **unique** cleaned descriptions (deduplicated, capped at 500), not the whole file, with no amounts and no dates. The model returns, per description: a normalised merchant name, one of the space's category ids (or "Other"), and a flag for "looks like a transfer between own accounts" or "income". Results are validated against the allowed category ids.
  - **Data minimisation before any LLM call:** mask digit runs of 6 or more (account, card and personal numbers), IBAN-like and email-like strings. Never send names from the profile or space.
  - Money is `Decimal`, never float. Dates become `date`. Currency defaults to SEK.
  - Classifies each row: negative amount = expense, positive = income. Skips and reports: zero amounts, unparseable rows, likely transfers between own accounts, and rows that duplicate existing records (same date, amount and description in the space).
  - Detects recurring payments with a **deterministic** rule (same normalised merchant, similar amount, regular monthly/quarterly/yearly cadence, at least 3 occurrences) and proposes them as contracts. Detects recurring income and proposes income sources.
  - **Consent:** the request must carry `ai_consent: true`, otherwise 422. Without consent nothing is sent to the LLM.
  - **Config and secrets:** `ANTHROPIC_API_KEY` is a `SecretStr` in `Settings`, read from env or secret files, never hardcoded, in `.env.example` with a placeholder and `render.yaml` as `sync: false`. A missing key must not stop the whole app: import returns 503 with a clear message and the key name. Per-request timeout, and a per-user and per-space rate limit (for example 5 analyses per hour). Log only counts, latency and token usage, never file content.
  - Response: `{summary, categories, proposed_contracts, proposed_income_sources, rows, skipped}` with a stable `row_id` per row. Cursor pagination is not needed (capped at 5,000 rows).
- [ ] **`POST /api/v1/spaces/{space_id}/imports/commit`** takes the user's approved selection (row ids to include, category overrides, accepted contract and income-source proposals) plus the analysed rows. The server **re-validates every row** (never trusts client totals) and creates expenses, income entries, contracts and income sources in one transaction, tagged `source = "import"`. Returns counts and created ids. Idempotent per `import_id` (a retry does not duplicate).
  - Alembic migration (schema `app`) for the `source` column on expenses and income entries, and the idempotency key.
- [ ] A non-member gets 404. Another space's data is never read or written.
- [ ] **Tests:** the Anthropic client is behind an interface and **mocked in tests** (no network, no key). Cover: several layouts (Swedish `;` and `,` decimals, debit/credit columns, ISO and dd/mm/yyyy dates), a bad LLM layout (wrong column, invalid JSON, hallucinated category id) triggering retry then fallback then 422, prompt-injection text inside a description (it must not change the layout or categories outside the allowed set), masking of digit runs and emails before the call, missing consent, missing key (503), rate limit, malformed and hostile files (oversized, binary, formula cells, huge rows), duplicates, transfers, recurring detection, commit idempotency, rollback on failure, isolation (stranger 404). Fixtures use synthetic data only, never real bank data.
- [ ] **Decisions from the HEM-028 spec review (`docs/design/import.md` section 11 and 15):**
  - The analyse response includes `import_id` (commit is idempotent per `import_id`) and `skipped[]` items of `{row_number, reason_code}` with codes `duplicate_existing`, `zero_amount`, `unreadable_row`, `other_currency`.
  - Rows in a currency other than SEK are skipped with `other_currency`. SEK only.
  - `rows[]` carry `kind`, `flags[]` (`unknown_category`, `possible_duplicate`, `possible_transfer`) and `included_by_default`. Possible transfers are **not** skipped: they are flagged and excluded by default. Duplicates of existing records are skipped; duplicates inside the file are flagged and included by default.
  - `summary` has `months_covered`, expense and income `{count, total}`, and `categories[]` with totals and share. Totals cover the whole file; the browser never sums money.
  - **Mask `original_description` in the response** with the same rule as the AI call (digit runs of 6 or more, IBAN-like, email-like), so the API never returns more than the AI was allowed to see.
  - `source` (`manual` | `import`) on expenses, income entries, **contracts and income sources**, with a `source` filter on the list routes. Migration covers all four tables.
  - Dashboard response adds `has_expenses_or_income` (the existing `has_records` also counts contracts).
- [ ] Regenerate the TS client.

## Design notes
- Module `modules/imports/` (router, schemas, service, parsing, rules). Pure functions for parsing, classification and recurrence detection so they are easy to test.
- Do not log file contents, descriptions or amounts.
- Later formats (OFX, XLSX, bank-specific) plug in behind a parser interface. Not now.
- The LLM calls live behind a small `ImportAnalyzer` interface with a Haiku implementation, so the Phase 7 agent platform can take it over later. Use model id `claude-haiku-5-5` from config, not hardcoded in logic.
- GDPR: bank descriptions can reveal health, religion and similar. Consent text and the Anthropic DPA / privacy notice wording are a PM follow-up before this goes to real users beyond the POC (same item as Phase 8). Do not enable the feature in prod until the user confirms.

## Handoff log

## Review
