# HEM-033: API, public (no-login) transaction analysis

**Phase:** 5c · **Status:** Todo · **Owner:** Engineer · **Depends on:** HEM-029 (PR #45, branch `hem-029-import-api`; branch from it as a stacked PR until #45 merges), HEM-032 (spec: `docs/design/minimal-ui.md` sections 11 and 16)
**PM security review required** (unauthenticated upload, AI cost, abuse).

## Goal
A visitor with no account uploads a CSV or Excel file and gets a report (earnings left, expenses right, grouped in categories). Nothing is stored. The same analysis can then be saved after Google sign-in through a commit route.

## Acceptance criteria
- [ ] **`POST /api/v1/public/analyze`**, no auth, multipart `file` + `ai_consent=true`. Stateless: it reads and writes no stored finance data and no database rows. This is the one documented exception to CLAUDE.md rule 1 (Spaces): add a note to `docs/PROJECT_PLAN.md`; the PM updates CLAUDE.md.
- [ ] Reuses the HEM-029 pipeline (AI layout detection from header plus at most 15 masked sample lines, deterministic parsing with `Decimal`, masking, AI categorisation of unique cleaned descriptions, SEK only) through the `ImportAnalyzer` interface. Prompts frame the model as a personal-finance expert; all outputs are validated against allowed values; prompt-injection safe.
- [ ] **Formats:** CSV and `.xlsx`. `.xlsx` is read with openpyxl in read-only, `data_only` mode: first sheet with data, no macros, no external links, no formulas evaluated. Reject encrypted files, `.xls`, and zip bombs (cap total uncompressed size and sheet dimensions). Unsupported types (PDF, Word, images) return 422 `unsupported_format` with "CSV and Excel files are supported for now." Content is checked, not just the extension. Keep the 900,000-byte request cap, 5,000 rows, in-memory only, and no logging of content, descriptions or amounts.
- [ ] **Response** (see `minimal-ui.md` section 16): `analysis_id`, period covered, counts, `earnings` and `expenses` each with a total (Money) and `categories[]` (`key`, `name`, `count`, `total`, `share`, `items[]` capped at 10 with `items_truncated`), `warnings[]`, and the rows needed to save later (masked descriptions, row ids, kind, amount, date, category key). `Cache-Control: no-store`. Positive amounts are earnings, negative are expenses. Categories come from the closed list in spec 11.6.
- [ ] **Abuse and cost controls** (all in `Settings`, conservative defaults):
  - Per-client-IP limit (default 3 analyses per hour, 10 per day). Read the client IP only through a trusted-proxy check set up for Render, never from a spoofable header.
  - A global daily cap on analyses (default 100), returning 503 `service_busy`.
  - A kill switch `PUBLIC_ANALYZE_ENABLED` (default true), returning 503 when false.
  - Consent required (422), and the HEM-029 AI timeout.
  - Optional Cloudflare Turnstile: if `TURNSTILE_SECRET_KEY` (SecretStr, no default) is set, a valid `turnstile_token` form field is required and verified server-side; if unset, the check is skipped.
  - All new variables go in `api/.env.example` with placeholders and comments, and in `render.yaml` as `sync: false` for secrets.
- [ ] **Save after sign-in:** a route under `/api/v1/spaces/{space_id}/imports/commit-analysis` with `require_space_member()` (or an extension of the HEM-029 commit) that commits the rows of a public analysis into the caller's personal space:
  - Re-validated server-side like any commit.
  - Idempotent per `analysis_id`.
  - Category keys mapped to the nearest seeded category of the space, keeping the analysis name on the record when there is no close match.
  - Recurring proposals recomputed server-side, and records tagged `source=import`.
- [ ] **Tests** (Anthropic mocked, synthetic data only): CSV and xlsx happy paths, sign convention, grouping and shares, unsupported format, hostile xlsx (zip bomb, external links, formulas, encrypted, huge sheet), oversized file, consent, kill switch, per-IP and global limits, Turnstile on and off, no DB writes during analyse, the `no-store` header, commit mapping and idempotency, isolation (a stranger gets 404 on the save route), and no PII in logs. Regenerate the client and pass `npm run check:api-drift`.

## Design notes
- Module `modules/public_analysis/` (router, schemas, service, limits, xlsx reader). Reuse the `modules/imports` pure functions rather than copying them.
- The per-IP and global counters are in memory (single Render instance). Note the limitation in the handoff.
- Add `openpyxl` with `uv` and pin it.

## Handoff log

## Review
