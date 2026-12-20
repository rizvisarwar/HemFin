# HEM-033: API, analysis report grouped by category, XLSX support

**Phase:** 5c · **Status:** Todo · **Owner:** Engineer · **Depends on:** HEM-029 (PR #45; this is a stacked PR on branch `hem-029-import-api` until #45 merges), HEM-032 (spec: `docs/design/minimal-ui.md`, as amended for gated analysis)
**PM security review required** (file upload, AI input, Spaces).

## Decision history
2026-12-20: the owner first asked for a public, no-login analysis, then changed it: **the analysis is gated by Google sign-in.** There is no unauthenticated endpoint. Everything uses the authenticated, space-scoped HEM-029 routes, which already have consent, a per-user rate limit and the file caps.

## Goal
The signed-in user uploads a CSV or Excel file and gets a report with earnings and expenses grouped by category. Nothing is saved until they approve (the existing commit).

## Acceptance criteria
- [ ] **XLSX support** in `POST /api/v1/spaces/{space_id}/imports/analyze`: read with openpyxl in read-only, `data_only` mode (first sheet with data, no macros, no external links, no formulas evaluated). Reject encrypted files, `.xls`, and zip bombs (cap total uncompressed size and sheet dimensions). Content is sniffed, not just the extension. Unsupported types (PDF, Word, images) return 422 `unsupported_format` with "CSV and Excel files are supported for now." Keep the 900,000-byte cap, 5,000 rows, in-memory only, and no logging of content, descriptions or amounts.
- [ ] **Report grouping** in the analyse response (field shapes in `minimal-ui.md` section 16, as amended): `earnings` and `expenses`, each with a total (Money) and `categories[]` (`key`, `name`, `count`, `total`, `share`, `items[]` capped at 10 with `items_truncated`), plus period covered, counts and `warnings[]`. Positive amounts are earnings, negative are expenses. Categories come from the closed list in spec 11.6 and are mapped to the space's seeded categories at commit time (keep the analysis name on the record when there is no close match). Keep every existing HEM-029 field so the commit contract does not break.
- [ ] The AI prompts frame the model as a personal-finance expert. Outputs stay strictly validated against allowed values.
- [ ] **No unauthenticated route.** A test proves an unauthenticated POST to analyze is rejected (401 or 403, as the app does elsewhere), and a stranger gets 404.
- [ ] Do not touch the HEM-029 duplicate-against-existing logic (the PM deferred that decision).
- [ ] **Tests** (Anthropic mocked, synthetic data only): CSV and xlsx happy paths, sign convention, grouping and shares, items cap, unsupported format, hostile xlsx (zip bomb, external links, formulas, encrypted, huge sheet), oversized file, consent, isolation. Regenerate the client and pass `npm run check:api-drift`, ruff, format, mypy and pytest.
- [ ] Add `openpyxl` with `uv`, pinned.

## Handoff log

## Review
