# HemFin Board

## Phases
Full scope of each phase: `docs/PROJECT_PLAN.md`, section 4.

| # | Phase | Status |
|---|---|---|
| 0 | Foundations & team setup | **Done** (HEM-001 to HEM-007). The first real deploy is waiting for the user's Supabase, Render and Vercel accounts (`docs/deploy.md`). |
| 1 | Auth & Profile | **Done** (HEM-008 to HEM-011; PRs #15, #17, #18, #19). |
| 2 | Households & Invitations | **Built** (HEM-012 to HEM-016; PRs #20 to #24). **Done.** The live invitation demo passed on 2026-11-27. |
| 3 | Core Finance | **Built** (HEM-017 to HEM-023; PRs #25 to #28 and #30 to #32). Waiting for the live demo. The scheduled jobs need `JOB_SECRET` (Render and Actions) and the `API_BASE_URL` Actions variable before they can run. HEM-024 (SEK only) is merged (#34). |
| 4 | Documents | **Dropped for the POC** (user, 2026-11-27): no document storage; manual entry instead. |
| 5 | Notifications | **In progress** (HEM-025 to HEM-027). In-app only: no email or digest (user, 2026-11-27). The user approved the start on 2026-11-27. |
| 5b | Quick start import | **Merged** (#45, 2026-12-21). HEM-028 spec #43; HEM-029 API in #45 together with HEM-033, HEM-034 and HEM-037. Bank file import, read and categorised by AI (Haiku) with an approve/reject step. Needs `ANTHROPIC_API_KEY` and `IMPORT_FINGERPRINT_KEY` on Render (both set). HEM-030 is superseded by HEM-034. |
| 5c | Minimal UI and gated analysis | **Built and merged, waiting for the owner's test.** Owner decisions 2026-12-20: Google-only sign-in (#52), minimal Claude-desktop-style UI (spec #53 and #56, shell #58, Transactions #59), and the document analysis is **gated by Google sign-in** (not public). The analysis API, web flow and screen simplification arrived with #45. Follow-ups are in HEM-038. Owner still has to do the Supabase and Google setup (`docs/deploy.md` section 2). |
| 6 | Reports & Forecast | Not started |
| 7 | Agent platform + Savings Agent | Not started |
| 8 | Contract Analysis Agent | Later. The file is processed in memory and never stored; only approved fields are saved. |
| 9 | Finance Assistant chat | Not started |
| 10 | Hardening & later items | Not started |

Deferred (not planned yet): native mobile app, WhatsApp notifications, push notifications.

## Phase 0 tickets
| Ticket | Title | Owner | Status | PR |
|---|---|---|---|---|
| HEM-001 | FastAPI API skeleton | Engineer | Done | #1 |
| HEM-002 | Design system and responsive app shell | Designer | Done | #2 |
| HEM-003 | Next.js web shell | Engineer | Done | #3 |
| HEM-004 | Generated TypeScript API client | Engineer | Done | #5 |
| HEM-005 | Local dev orchestration | Engineer | Done | #4 |
| HEM-006 | CI, scheduled jobs workflow and deployment config | Engineer | Done | #6 |
| HEM-007 | Fix the dev-mode prerender error on the landing page | Engineer | Done | #12 |

## Phase 1 tickets

| Ticket | Title | Owner | Status | PR |
|---|---|---|---|---|
| HEM-008 | API: Supabase JWT auth, users and personal space | Engineer | Done | #15 |
| HEM-009 | API: profile and addresses | Engineer | Done | #17 (replaces #16) |
| HEM-010 | Web: auth flows | Engineer | Done | #18 |
| HEM-011 | Web: profile page | Engineer | Done | #19 |
| HEM-031 | Google-only sign-in (PM security review) | Engineer | Done (live checks and Supabase and Google setup still to do, see `docs/deploy.md` section 2) | #52 |

## Phase 2 tickets

| Ticket | Title | Owner | Status | PR |
|---|---|---|---|---|
| HEM-012 | API: households and members | Engineer | Done | #20 |
| HEM-013 | API: invitations (PM security review) | Engineer | Done | #22 |
| HEM-014 | Design spec: households, invitations, switcher | Designer | Done | #21 |
| HEM-015 | Web: households, members, switcher | Engineer | Done | #23 |
| HEM-016 | Web: invitations and accept page (PM security review) | Engineer | Done | #24 |

## Phase 3 tickets

Order: HEM-017, HEM-018 and HEM-020 run in parallel. HEM-019 follows HEM-018. The web tickets follow the spec and their APIs. HEM-023 comes last.

| Ticket | Title | Owner | Status | PR |
|---|---|---|---|---|
| HEM-017 | Design spec: core finance | Designer | Done | #26 |
| HEM-018 | API: categories, contracts, schedule service | Engineer | Done | #27 |
| HEM-019 | API: expenses and income | Engineer | Done | #28 |
| HEM-020 | API: exchange rates and FX job | Engineer | Done | #25 |
| HEM-021 | Web: contracts | Engineer | Done | #30 |
| HEM-022 | Web: expenses and income | Engineer | Done | #32 |
| HEM-023 | Dashboard summary (API and web) | Engineer | Done | #31 |
| HEM-024 | SEK only, remove multi-currency | Engineer | Done | #34 |

## Follow-ups (not yet ticketed)
- Custom categories UI: creating and deleting a space's own categories. The API exists from HEM-018; there is no screen in Phase 3 (HEM-017 Q4).
- Phase 5 follow-ups (from HEM-018): add an "ends" event for contracts with an end_date and no auto-renew; use user-local day boundaries instead of the UTC `get_today`; clear `contracts.member_user_id` (and on expenses and income) when a member leaves a space.
- Small cleanups (from HEM-019): move `get_today` from `contracts.router` to `core/`.
- Web finance follow-ups (from the HEM-021 to HEM-023 reviews): the "Applies to" filter on /income (needs a `member_user_id` filter on the income-entries API); the notice-period label wraps awkwardly on the desktop contract form; `?contract_id=` on /expenses is read only at mount; the "No expenses this month" empty title also shows when there are no expenses at all; the contracts specs could share `tests/support/ui.ts`; month tables size their columns independently.
- Test infra: Playwright and several specs hard-code port 3100, which breaks parallel local runs; make the port configurable.
- Phase 2 (space switcher with real households): the phone switcher sheet gets the SpaceBadge heading row from spec 4.2, and long household names stay readable (from the HEM-003 design review).
- Test hardening: assert the `hemfin-space` cookie attributes (httpOnly, sameSite, path) in the smoke tests (from the HEM-003 code review).
- Manual verification with Docker (from HEM-005): `supabase start`, `aspire run` (check that API traces reach the dashboard and which OTLP protocol Aspire injects), and `docker compose up --build`.
- Invitations ticket (Phase 2): keep invitation tokens out of URLs, or strip query strings from spans (from the HEM-005 review).
- CI hardening (from the HEM-006 Round 2 review): in `jobs-cron.yml`, retry only curl errors that happen before the request is sent (6, 7, 35), not 28, 52 or 56; give the `pg_isready` wait loops in `ci.yml` a limit of about 30 tries and print `docker logs pg` on failure; pass the CI Postgres password through an env file under `$RUNNER_TEMP` instead of `-e`; pin Docker images to digests.
- Faster web CI: drop the standalone web build step, because Playwright's webServer already builds the app.
- Dependency majors on hold: TypeScript 7.0 (Dependabot #8) needs its own ticket plus confirmation that Next.js 16 supports it. ESLint 10 (#11) waits for official `eslint-config-next` support. `@types/node` is held at the Node 22 runtime; bump it by hand with `.nvmrc`.
- API docs: the OpenAPI spec documents 422 responses as FastAPI's `HTTPValidationError`, but the API returns RFC 7807 problem+json. Document a shared problem schema for 4xx and 5xx responses app-wide (from the HEM-009 review).
- Test gap (from the HEM-009 review): `_is_default_conflict` in the profile service has no test for the path where a different IntegrityError is re-raised, and its string fallback could be stricter.
- Auth polish (from the HEM-010 design and code reviews): the cooldown label on the aria-disabled button is shown at 60% opacity (low contrast); the recovery email repeats "you can ignore this email"; `email_change` template exists with no email-change flow yet; the phone wrong-credentials banner sits far above the Sign in button; add `/sign-up` to the type-before-hydration test; consider `data-testid` instead of `data-space-sync`.
- Not yet verified for real (needs Docker or vendor accounts): email delivery and links, PKCE across browsers, Google sign-in, how the emails render in real mail clients, the Supabase dashboard steps.
- Flaky local Playwright run (HEM-011): once, 150 tests failed with `TypeError: fetch failed` to the mock backend, then passed on rerun. Cause not found; watch for it in CI.
- Profile follow-ups (HEM-011): email-change flow; short curated locale list; on-screen keyboard behaviour of the combobox (visual viewport) not tested on a real device.
- Dependencies: #14 (react and react-dom 19.3.1) and #13 (openapi-fetch 0.17) merged with user approval. #8 (TypeScript 7) and #11 (ESLint 10) still on hold.
- Invitations follow-ups (from HEM-013): no DB-backed test yet for a stale failed resend not clobbering a newer resend (the guard is only checked in compiled SQL); add `/internal/jobs/weekly` when a ticket needs it. Live check still needed: accept works with a real Supabase token (email confirmation now relies on the REQUIRED Supabase settings).
- EmptyState renders link actions with role="button" (`web/src/components/ui/empty-state.tsx`); make them real links (from the HEM-015 reviews).
- Invitations follow-ups (from the HEM-016 reviews): assert the link-button font size on accept state H; add the setActiveSpace-failure toast copy to `households.md` 6.8 K; register the `requestfailed` listener once in `recordRequests`; confirming email in another tab loses the invitation token (known limitation; the user clicks the email link again); a flaky "household list: empty" tablet test seen once in CI.

## Phase 5b tickets

| Ticket | Title | Owner | Status | PR |
|---|---|---|---|---|
| HEM-028 | Design spec: bank CSV import | Designer | Done | #43 |
| HEM-029 | API: bank CSV import, AI analyse and commit (PM security review) | Engineer | Done after 6 review rounds. Duplicates are checked at analyse time by an exact HMAC fingerprint (`IMPORT_FINGERPRINT_KEY`); the commit-time re-check was dropped by owner decision (accepted trade-off). Migrations 0011 and 0012. | #45 |
| HEM-030 | Web: import flow and dashboard entry points | Engineer | Superseded by HEM-034 | |

## Phase 5c tickets

Minimal UI and the analysis journey, gated by Google sign-in (owner decision 2026-12-20; the first plan was public and no-login).

| Ticket | Title | Owner | Status | PR |
|---|---|---|---|---|
| HEM-032 | Design spec: minimal UI and gated analysis | Designer | Done | #53, amended #56 |
| HEM-033 | API: analysis report grouped by category, XLSX support (PM security review) | Engineer | Done (sandboxed Excel reader; folded into #45) | #45 (was #57) |
| HEM-034 | Web: sign-in landing, upload prompt, report and approval | Engineer | Done (folded into #45) | #45 (was #61) |
| HEM-035 | Web: minimal tokens and app shell | Engineer | Done | #58 |
| HEM-036 | Transactions: one merged list (API and web) | Engineer | Done | #59 |
| HEM-037 | Web: simplify the remaining screens, remove the 960 px column exception | Engineer | Done (folded into #45) | #45 (was #62) |
| HEM-038 | Contract detail page and follow-ups from HEM-037 | Engineer | Todo | |
| HEM-039 | Web: welcome landing that says where to start ("Upload a file" first, "Add by hand" secondary) | Engineer | Done. Follow-ups: keep "not stored" in the privacy line, spec 11.3 wording for `/transactions/import`, empty-state copy vs welcome copy, exact dialog name in `transactions.spec.ts`, per-worktree Playwright ports, designer nits 4, 5, 6, 8, 9, 12 | #66 |
| HEM-040 | Analyse several files in one go (API and web) | Designer, Engineer | Parked (owner 2026-12-21: single file first). Spec PR #64 open, not merged | #64 |
| HEM-041 | Upload limit lowered to 100 KB (PM security review) | Engineer | Done. Follow-up: stabilise the "Show N more rows" Playwright click | #65 |

## Phase 5 tickets

In-app notifications only. HEM-025 (spec) and HEM-026 (API) run in parallel; HEM-027 (web) follows both.

| Ticket | Title | Owner | Status | PR |
|---|---|---|---|---|
| HEM-025 | Design spec: in-app notifications | Designer | Design | |
| HEM-026 | API: notifications and daily generator | Engineer | In Progress | |
| HEM-027 | Web: notification bell and centre | Engineer | Todo | |
