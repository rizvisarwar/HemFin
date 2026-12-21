# Deploying HemFin (free tiers)

Hosting: Supabase (Postgres, Auth) + Render (API, Docker) + Vercel (web) + Resend (email) + UptimeRobot (keep-alive) + GitHub Actions (CI and scheduled jobs). Nothing here needs a paid plan.

**Verification status.** The CI workflows were run on GitHub. Nothing in the account-setup steps (Supabase, Render, Vercel, Resend, UptimeRobot) could be exercised by the author because it needs your accounts. Those steps are written from the vendors' documented behaviour and are marked **UNVERIFIED** where it matters. Treat the first deploy as the verification.

Contents: [1. Overview](#1-overview-and-order) | [2. Supabase](#2-supabase) | [3. Render](#3-render-api) | [4. Vercel](#4-vercel-web) | [5. Resend](#5-resend) | [6. UptimeRobot](#6-uptimerobot) | [7. GitHub](#7-github-actions) | [8. Secrets](#8-secrets) | [9. Optional: Doppler / Infisical](#9-optional-central-secrets-manager) | [10. Checklist](#10-first-deploy-checklist)

## 1. Overview and order

| Piece | Host | Config file |
|---|---|---|
| Web (Next.js, `web/`) | Vercel | none needed (see section 4) |
| API (FastAPI, `api/`) | Render, Docker, free plan | `render.yaml` |
| Database, Auth | Supabase | `api/alembic` migrations, run by the API container on start |
| CI | GitHub Actions | `.github/workflows/ci.yml` |
| Scheduled jobs | GitHub Actions | `.github/workflows/jobs-cron.yml` |

Do the steps in this order, because later ones need values from earlier ones: Supabase, Render, Vercel, back to Render (set `CORS_ORIGINS` to the Vercel URL), GitHub, Resend, UptimeRobot.

Environment variable names used across the system:

| Variable | Where it is set | Secret? | Meaning |
|---|---|---|---|
| `DATABASE_URL` | Render | **yes** | Supabase pooler connection string. `postgresql://` is rewritten to `postgresql+asyncpg://` by the API. |
| `JOB_SECRET` | Render **and** GitHub Actions secret | **yes** | Shared token for `/internal/jobs/*`. Same value in both places. |
| `IMPORT_FINGERPRINT_KEY` | Render | **yes** | HMAC key for the bank import duplicate check. **Required**: the API will not start without it. Set once, never rotate casually. |
| `APP_ENV` | Render (`render.yaml`) | no | `production` in deployments. |
| `LOG_LEVEL` | Render (`render.yaml`) | no | Default `INFO`. |
| `SUPABASE_URL` | Render | no | `https://<project-ref>.supabase.co`. |
| `SUPABASE_JWT_AUDIENCE` | Render (optional) | no | Defaults to `authenticated`. |
| `CORS_ORIGINS` | Render | no | Comma-separated browser origins, e.g. your Vercel URL. |
| `SECRETS_DIR` | Render (optional) | no | Defaults to `/etc/secrets` (where Render mounts Secret Files). |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Render (optional) | no | Leave unset to keep telemetry off. |
| `NEXT_PUBLIC_API_URL` | Vercel | no | Public API base URL, no trailing slash. Visible in the browser. |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel | no | Supabase project URL. Visible in the browser; same value as the API's `SUPABASE_URL`. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel | no | Supabase anon (publishable) key. Public by design; never the `service_role` key. |
| `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` / `_SECRET` | local `supabase/.env` only (hosted: Supabase dashboard) | **secret** is yes | Google OAuth client for the local CLI stack. |
| `API_BASE_URL` | GitHub Actions **variable** | no | Same API URL, used by the cron workflow. |
| `HEMFIN_TEST_MODE` | tests only | no | **Never set this in a deployment.** It skips the startup database check, and the API refuses to start unless `APP_ENV` is `local` or `test`. |

Later tickets (email, jobs) add more variables (Resend key, SMTP settings). When they land, add them to this table and to the Secrets section. Anything with a secret value follows section 8.

## 2. Supabase

1. Create an account at supabase.com and a **New project** (free plan). Choose a region near your users and remember it, because Render's region should be close to it. Set a strong **database password** in the form and save it in a password manager. It is shown only at creation.
2. **Connection string.** Open the project, click **Connect**, choose **Connection pooling / Session pooler** (UNVERIFIED label: Supabase renames these tabs from time to time) and copy the URI. It looks like `postgresql://postgres.<project-ref>:<password>@<pooler-host>:5432/postgres`. Substitute your password; URL-encode special characters in it.
   - **Verified 2026-11-26:** the username must be `postgres.<project-ref>`, not plain `postgres`. Plain `postgres`, or the direct-connection string, fails with `password authentication failed for user "postgres"`. The pooler host can be `aws-0-<region>…` or `aws-1-<region>…` (a project created in 2026 got `aws-1-eu-west-1.pooler.supabase.com`), so copy it from the dashboard. A letters-and-digits password avoids URL-encoding mistakes.
   - **Verified 2026-11-26:** under Project Settings > JWT Keys, the current key must be **ECC (P-256)** or RSA. The API accepts only ES256/RS256 tokens from the project's JWKS. A project still on the legacy HS256 secret must rotate to an asymmetric key, or every login gets a 401.
   - Use the **session pooler** (port 5432) rather than the transaction pooler (port 6543): the API uses SQLAlchemy with asyncpg and Alembic, and transaction-mode pooling needs prepared-statement workarounds that are not configured here. UNVERIFIED against the real pooler; if you see "prepared statement" errors, tell the team.
   - The direct connection host is IPv6-only on the free plan and Render's free network may not reach it, which is why the pooler is recommended. UNVERIFIED.
3. This string is `DATABASE_URL`. It is a secret: it goes into Render only (section 3). Do not paste it into chat, issues, `render.yaml` or the repo.
4. **Auth URL configuration** (Authentication > URL Configuration; UNVERIFIED label and layout, Supabase moves these pages):
   - **Site URL**: your Vercel production URL, e.g. `https://<your-app>.vercel.app` (or your custom domain). Supabase uses it as the fallback redirect after sign-in.
   - **Redirect URLs** (an allow-list; the web app's callback is `/auth/callback`, and the sign-in flows pass it as `redirectTo`): `https://<your-app>.vercel.app/auth/callback`, and for local work `http://localhost:3000/auth/callback` and `http://127.0.0.1:3000/auth/callback`. Preview deployments need their own entry, for example `https://*-<team>.vercel.app/auth/callback` (wildcard syntax UNVERIFIED). Prefer exact callback URLs over `/**`.
   - If a redirect is not on the list, Supabase falls back to the Site URL, and the PKCE code exchange then lands on the wrong page. That is the first thing to check when Google sign-in ends on the home page instead of the dashboard.
5. **Auth settings** (Authentication > Sign In / Providers; mirror `supabase/config.jsonc`, which only configures the local stack). HemFin signs in with Google only (HEM-031, decision 2026-12-20):
   - **Email** provider **OFF**. **REQUIRED.** There is then no password, no OTP or magic link, and no confirmation, recovery or email-change email from Supabase. The "Confirm email" and "Secure email change" switches and the email templates no longer matter, so there is nothing to set or paste there.
   - **Google** provider **ON** (step 6). **REQUIRED.** It must be the only enabled provider: do not turn on Phone, Apple, GitHub or any other provider without a ticket that reviews the invitation check below.
   - **Anonymous sign-ins** **OFF**. **REQUIRED.**
   - Why this is believed safe for invitations (**UNVERIFIED, see the live checks below**): the API accepts an invitation only for a verified email, and it decides "verified" from the access token alone (`_email_is_verified` in `api/src/hemfin/core/security.py`): a non-empty `email` claim, not `is_anonymous`, and no top-level `email_verified: false`. It does not read `user_metadata` (users can write it) and the API holds no `service_role` key. That relies on the three settings above plus two **assumptions that nobody has verified yet**: (a) with the Email provider off, a user cannot change the `email` claim of their own token (UNVERIFIED); (b) a Google sign-in only produces a session for an address Google has verified (UNVERIFIED). Supabase puts `email_verified` in `user_metadata`, not at the top level of the access token, and the API ignores `user_metadata` by design, so an absent claim counts as verified. With anonymous sign-ins off, there is no session without an email. If any provider that lets a user assert an unverified email is turned on, invitation acceptance is not safe.
   - **Live checks before relying on this** (do them once on the real project, with test accounts; record the date and result in the HEM-031 handoff):
     1. With the Email provider off, on a test account call `supabase.auth.updateUser({ email: "<another address>" })` and confirm it is rejected, or that the access token's `email` claim does not change before the new address is confirmed.
     2. Sign in with a Google account whose address is not a Gmail or Workspace one (for example a Google account created on a custom address) and decode the access token: check `email`, `app_metadata.provider` and `user_metadata.email_verified`.
     3. Check Authentication > Sign In / Providers: Email off, Google on, Anonymous off, and no other provider (Phone, Apple, GitHub and so on) on.
   - **If check 1 or 2 fails, invitation acceptance needs an API change before real invitations are sent.** The likely change: accept an invitation only when `app_metadata.provider` is `google` and the Google identity's `email_verified` is true, read from the Supabase user endpoint (`GET /auth/v1/user`, which returns `identities[].identity_data`). That call is made with the user's own access token, so it needs no `service_role` key; reading other users' identities would, and the API deliberately holds no such key. Do not add one without a decision.
   - **Before turning the Email provider off**, open Authentication > Users and look for rows at your target addresses with no `email_confirmed_at` (unconfirmed email sign-ups). A Google sign-in with the same address may link to such a row, so decide what to do with it first (delete it, or confirm it). Then, for accounts made earlier with an email and password: after the Email provider is turned off they cannot sign in with a password. Signing in with Google using the same address should link to the same Supabase user (automatic linking by verified email). UNVERIFIED, check once with a test account before turning the Email provider off.
   - Nothing sends mail from Supabase any more, so no custom SMTP is needed for sign-in (invitation emails are sent by the API through Resend, section 5).
6. **Google sign-in** (needs a Google Cloud project; UNVERIFIED, Google renames console pages):
   1. Google Cloud console > APIs & Services > OAuth consent screen (Google Auth Platform > Branding): app name HemFin, support email, authorised domain = your Supabase project domain (`<project-ref>.supabase.co`) and your own domain. Scopes: `openid`, `email`, `profile` (non-sensitive, so no verification review). Set the publishing status to **In production**: while it is in **Testing**, only listed test users can sign in, and everyone else gets a Google error page.
   2. Credentials > Create credentials > **OAuth client ID** > Application type **Web application**.
      - **Authorised JavaScript origins**: your web origin, `https://<your-app>.vercel.app` (and `http://localhost:3000` for a dev client). The browser never talks to Google directly with this client, since Supabase runs the flow, but Google's form asks for it.
      - **Authorised redirect URI**: `https://<project-ref>.supabase.co/auth/v1/callback` (the Supabase Auth callback shown on the provider page, not the web app's `/auth/callback`). For the local CLI stack it is `http://127.0.0.1:54321/auth/v1/callback`.
   3. Copy the client ID and client secret. The **secret is a secret**: paste it only into the Supabase dashboard (Authentication > Sign In / Providers > Google) and, locally, `supabase/.env` (gitignored). Never into the repo or `NEXT_PUBLIC_` variables.
   4. Enable the Google provider in Supabase (Authentication > Sign In / Providers > Google > on, paste the client ID and secret). Locally set `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` in `supabase/.env` and flip `auth.external.google.enabled` to `true` in `config.jsonc` (it is `false` by default because the CLI cannot make `enabled` env-driven).
7. Project settings > API shows the project URL (`SUPABASE_URL`) and the `anon` key (public) and `service_role` key (**secret, never in the browser or in a `NEXT_PUBLIC_` variable**). The web app needs only the URL and anon key.
8. The `app` schema is created by Alembic on the first API start. You do not create tables by hand.

## 3. Render (API)

Render reads `render.yaml` from the repo root: web service `hemfin-api`, Docker runtime, free plan, region `frankfurt`, health check path `/health`, `APP_ENV=production`. Secret and per-environment variables are listed by **key only** with `sync: false`, so Render prompts for them and nothing sensitive is in the repo.

1. Sign in at render.com with GitHub and grant access to the repo.
2. **New > Blueprint**, pick this repo and branch `main`. Render shows the `hemfin-api` service and prompts for every `sync: false` key:
   - `DATABASE_URL`: the Supabase pooler string from section 2.
   - `SUPABASE_URL`: `https://<project-ref>.supabase.co`.
   - `CORS_ORIGINS`: your Vercel URL, e.g. `https://<your-app>.vercel.app`. You may enter a placeholder now and fix it in step 6.
   - `JOB_SECRET`: generate a long random value, for example `openssl rand -hex 32` (or `python -c "import secrets; print(secrets.token_urlsafe(32))"`). Keep a copy for GitHub (section 7).
   - `IMPORT_FINGERPRINT_KEY`: generate a 32-byte random value, for example `openssl rand -hex 32`. Required, the API will not start without it. Set it once and keep a safe copy: it keys the duplicate check of the bank import, and changing it later makes the fingerprints of records that are already imported stop matching, so a re-uploaded file would no longer be recognised as already imported.
3. Apply. Render builds `api/Dockerfile` and starts the container. The entrypoint runs `alembic upgrade head` and then `uvicorn` on `$PORT` (Render sets it). The first build takes a few minutes.
4. Verify: open `https://<service>.onrender.com/health` (expect `{"status":"ok"}`) and `/health/ready` (expect `{"status":"ready"}`, which proves the database connection).
5. **Region.** `frankfurt` is a default of this repo, not a requirement. To change it, edit `region:` in `render.yaml` (options include `oregon`, `ohio`, `virginia`, `frankfurt`, `singapore`). A service's region cannot be changed after creation; recreate it. Pick the one nearest the Supabase region.
6. After Vercel gives you the web URL (section 4), set `CORS_ORIGINS` to it in the service's Environment tab and let it redeploy.
7. Free-plan behaviour (UNVERIFIED, check Render's current limits): the service sleeps after about 15 minutes idle and takes up to about a minute to wake. Section 6 mitigates this.
8. If you prefer, put the same keys in a Render **Environment Group** and link it to the service, or provide a **Secret File** named `DATABASE_URL` (mounted at `/etc/secrets/DATABASE_URL`). The API reads env vars first, then secret files in `SECRETS_DIR`. See section 8.

**Verified 2026-11-26:** the Blueprint applied cleanly from `render.yaml`. The container ran the migrations and served `/health` and `/health/ready` against Supabase over the session pooler, and CORS allowed only the Vercel origin. Render has no Ireland region; `frankfurt` is the closest to Supabase `eu-west-1`.

## 4. Vercel (web)

The web app is `web/`, an npm workspace of the root `package.json` (workspaces `web` and `packages/*`; one lockfile at the root). The web app imports `@hemfin/api-client` from `packages/api-client`, so Vercel has to install from the repo root.

1. Sign in at vercel.com with GitHub, **Add New > Project**, import this repo.
2. **Root Directory: `web`.** Framework preset: Next.js (auto-detected).
3. **Include source files outside of the Root Directory in the Build Step**: leave it **enabled** (the default). Vercel then checks out the whole repo, which the workspace needs.
4. **Install command.** Leave the default first. Vercel detects the lockfile above the Root Directory and installs from the repo root. If the build fails with `Cannot find module '@hemfin/api-client'` or similar, set **Install Command** to `cd .. && npm ci` in Project Settings > Build and Deployment.
5. Build and output settings: defaults (`next build`, output managed by Next.js). No `vercel.json` is needed; none is committed. Add one only if a feature requires it (for example rewrites or headers).
6. **Node version:** Project Settings > General > Node.js Version should be 22.x or newer (the repo needs `>=22.18`, see `package.json` `engines` and `.nvmrc`). Vercel also reads `engines`.
7. **Environment variables** (Project Settings > Environment Variables, Production and Preview):
   - `NEXT_PUBLIC_API_URL` = the Render URL, e.g. `https://<your-service>.onrender.com`, no trailing slash.
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://<project-ref>.supabase.co`, the same value as the API's `SUPABASE_URL` (the token issuer is checked against it).
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = the project's anon (publishable) key from Supabase > Project settings > API. Public by design. Never use the `service_role` key here, and never create a `NEXT_PUBLIC_` variable for a secret.
   - Without the two Supabase variables the web app cannot sign anyone in (it throws "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set"). Set them for both Production and Preview.
   - `NEXT_PUBLIC_*` values are inlined at build time: change one, then redeploy.
8. Deploy. Copy the production URL into Render's `CORS_ORIGINS` (section 3, step 6). Preview deployments use different origins; add them to `CORS_ORIGINS` only if you test the API from previews.

**Verified 2026-11-26:** with Root Directory `web` and the **default** install command, the production build worked. No `cd .. && npm ci` override was needed. Also verified end to end in production (before HEM-031, with email sign-up): sign-up, the confirmation email (Supabase built-in mailer, to a team address), the `/auth/callback` code exchange, the dashboard, and provisioning of the personal space through the API.

## 5. Resend

### Test mode without a domain (verified 2026-11-27)

You can test invitations before buying a domain:

1. Sign up at resend.com **with the email address you want to invite** (the test invitee). In test mode Resend only delivers to the account owner's address.
2. Create an API key (**Sending access**). It is a secret: paste it only into Render as `RESEND_API_KEY`.
3. In Render set `EMAIL_FROM` = `HemFin <onboarding@resend.dev>` and `WEB_BASE_URL` = your Vercel URL, then redeploy.
4. The invitee signs in with **Google** using that same address (it must be a Google account, for example a Gmail address). There is no account to create beforehand.

Limits: only that one address receives invitations (others get the 503 `email_not_sent` message); mail comes from `onboarding@resend.dev` and may land in spam. Verified end to end on 2026-11-27: invite, email, accept and household access all worked on the live site.

### With your own domain

1. Create an account at resend.com. Free tier at the time of writing: 3,000 emails per month, 100 per day (UNVERIFIED, check Resend's current limits).
2. **Domains > Add Domain.** Use a sending subdomain such as `mail.<your-domain>` so mail reputation stays separate from your main domain. Resend then lists DNS records to add at your DNS host:
   - **SPF**: a `TXT` record (on a `send` subdomain of the sending domain) with `v=spf1 include:amazonses.com ~all`, plus an `MX` record for bounce handling. Use exactly the values Resend shows.
   - **DKIM**: a `TXT` record at `resend._domainkey.<sending-domain>` holding the public key Resend shows.
   - Optional **DMARC**: a `TXT` record at `_dmarc.<your-domain>`, for example `v=DMARC1; p=none; rua=mailto:<your-address>` to start, tightening later.
   - Click **Verify** and wait for the records to propagate (minutes to hours). Without a verified domain Resend only lets you send test emails to your own address.
   - The record names and values above are the usual ones, but Resend generates them per domain: copy from its page, not from here. UNVERIFIED (no Resend account access).
3. **API Keys > Create API Key** with "Sending access", restricted to that domain. Copy it once. This is a secret: it is the API's `RESEND_API_KEY` (set in Render only). Store it per section 8; never put it in the repo, `supabase/config.jsonc` or a `NEXT_PUBLIC_` variable.

## 6. UptimeRobot

Keeps the free Render service from sleeping and alerts you when it is down.

1. Create an account at uptimerobot.com. Free plan with a 5-minute minimum interval at the time of writing (UNVERIFIED, check UptimeRobot's current limits).
2. **Add New Monitor**: type **HTTP(s)**, URL `https://<service>.onrender.com/health`, interval 5 minutes.
3. Optionally add an alert contact (email). Use `/health` (liveness, does not touch the database), not `/health/ready`, to avoid pointless database traffic.

Render's free tier has a monthly instance-hour allowance (750 hours at the time of writing; UNVERIFIED, check Render's pricing page). One always-awake service fits.

## 7. GitHub Actions

### CI (`ci.yml`)
Runs on every pull request and on pushes to `main`. Jobs:

| Job | What it does |
|---|---|
| `api` | Starts a throwaway `postgres:16` container, runs `alembic upgrade head`, `ruff check`, `ruff format --check`, `mypy src`, `pytest` (including the db-marked tests and `test_migration_roundtrip`). |
| `docker` | Validates `docker-compose.yml` (`docker compose config -q`), builds `api/Dockerfile` and runs the image against a throwaway Postgres container, then waits for `/health/ready` to return 200. |
| `web` | Root `npm ci`, `npm test --workspaces --if-present`, `npm run check:api-drift`, web lint and build, Playwright (chromium + webkit, all three viewports). Uploads the Playwright report as an artifact if the job fails. |
| `gitleaks` | Scans the full git history with `.gitleaks.toml`. Any finding fails the build. |

Notes:
- Node comes from `.nvmrc` (`22.18.0`), and `package.json` `engines` requires `>=22.18` (the unit tests use Node's built-in TypeScript type stripping).
- **No credentials are stored in the workflow.** Each job that needs Postgres starts a throwaway container with a random per-run password (`openssl rand -hex 24`), masks it with `::add-mask::` and passes `DATABASE_URL` on through `$GITHUB_ENV`. Nothing is allowlisted for it in `.gitleaks.toml`.
- Third-party actions are pinned to full commit SHAs (the trailing comment names the release). `.github/dependabot.yml` updates them weekly, along with npm (root) and uv (`api/`). Docker images (`postgres:16`, `python:3.11-slim`, `node:22-bookworm-slim`) are pinned by tag only; digest pinning is a follow-up.
- Superseded pull request runs are cancelled (`concurrency`). Workflow permissions default to `contents: read`.
- **gitleaks licence:** the job runs the MIT-licensed gitleaks binary (version and SHA-256 pinned in `ci.yml`) rather than `gitleaks/gitleaks-action`. As far as the author could determine, the action needs a paid `GITLEAKS_LICENSE` key for repositories owned by an organization and is free for personal accounts. UNVERIFIED against the current licence text; the binary has no such requirement, so it works the same for a personal repo or an organization.
- Optional local hook: `.pre-commit-config.yaml` runs gitleaks before each commit (`pip install pre-commit && pre-commit install`).
- Make the checks required: Settings > Branches (or Rules) > protect `main`, require the status checks named `api`, `docker`, `web` and `gitleaks` (the job names, as shown by `gh pr checks`). Confirm in the branch-protection picker after the first run.

### Repository secrets and variables (for the scheduled jobs)
Settings > Secrets and variables > Actions:
- **Variables** tab > New repository variable: `API_BASE_URL` = `https://<service>.onrender.com` (not secret).
- **Secrets** tab > New repository secret: `JOB_SECRET` = the same value you gave Render.

### Scheduled jobs (`jobs-cron.yml`)
- Schedules: daily at 05:15 UTC (`/internal/jobs/daily`) and Mondays 06:30 UTC (`/internal/jobs/weekly`). Run one manually from Actions > Scheduled jobs > Run workflow.
- It calls `POST $API_BASE_URL/internal/jobs/<name>` with the header `X-Job-Secret: $JOB_SECRET`.
- If `API_BASE_URL` or `JOB_SECRET` is unset, the run **succeeds with a notice** and does nothing (so forks and fresh clones stay green).
- `POST /internal/jobs/daily` exists (HEM-013: expires overdue invitations; checks `X-Job-Secret` against `JOB_SECRET` with a constant-time comparison; 503 if `JOB_SECRET` is unset on the API, 401 on a wrong secret). `/internal/jobs/weekly` does not exist yet and returns 404.
- Invitation emails need `RESEND_API_KEY` (secret), `EMAIL_FROM` and `WEB_BASE_URL` in the Render environment; without the key, invitations return 503.
- The bank CSV import needs `ANTHROPIC_API_KEY` (secret; Render Secret File or Environment Group). Without it the app starts and the import returns 503 naming the variable. Optional: `ANTHROPIC_MODEL` (default `claude-haiku-5-5`), `IMPORT_AI_TIMEOUT_SECONDS`, `IMPORT_RATE_LIMIT_PER_HOUR`. The rate limit is in memory per instance. Do not set the key in production until the PM confirms the consent text (HEM-029, GDPR note).
- GitHub may disable scheduled workflows after 60 days without repository activity in public repos, and scheduled runs can start several minutes late. UNVERIFIED current policy; re-enable from the Actions tab if needed.
- The first call after a sleep wakes Render. The workflow retries only connection-level failures and HTTP 502/503/504 (up to 4 attempts, 20 s apart, 120 s each). Any other status, including 404 and 500, fails immediately so a half-run job is never repeated. Make the endpoints idempotent when they land.

## 8. Secrets

Rule: **no secret is ever committed**, in code, tests, fixtures, Dockerfiles, `render.yaml`, workflow files or docs. No defaults for secrets, not even for development. gitleaks in CI enforces this.

### Where each secret lives

| Secret | Local development | Render (API) | Vercel (web) | GitHub Actions |
|---|---|---|---|---|
| `DATABASE_URL` | `api/.env` (gitignored) or the Aspire user-secret | Environment Group variable, **or** Secret File `DATABASE_URL` | not used | not used (CI uses a throwaway container) |
| `JOB_SECRET` | not needed | Environment Group variable or Secret File | not used | repository **secret** `JOB_SECRET` |
| `IMPORT_FINGERPRINT_KEY` | `api/.env` | Environment Group variable or Secret File | not used | not used (tests and the CI smoke run use a per-run random value) |
| Resend API key | `api/.env` | Environment Group variable or Secret File | not used unless the web sends mail (then a non-`NEXT_PUBLIC_` Vercel variable) | not used |
| Supabase `service_role` key (later tickets) | `api/.env` | Environment Group variable or Secret File | **never** | not used |
| Public values (`NEXT_PUBLIC_API_URL`, Supabase URL and anon key) | `web/.env.local` | n/a | Project Environment Variables | `API_BASE_URL` as a repository **variable** |

- **Render:** an **Environment Group** (Dashboard > Env Groups) can be shared by several services; **Secret Files** (service > Environment > Secret Files) are mounted at `/etc/secrets/<filename>`. The API's `Settings` reads environment variables first, then files in `SECRETS_DIR` (default `/etc/secrets`), then a local `.env`. A file named `DATABASE_URL` in `/etc/secrets` is read as `DATABASE_URL`.
- **`render.yaml`** contains keys only. Secret keys use `sync: false`, so values are entered in the dashboard and never stored in git.
- **Vercel:** Project Settings > Environment Variables. `NEXT_PUBLIC_` variables are shipped to the browser, so they must be public values only.
- **GitHub Actions:** repository secrets for anything sensitive, repository variables for non-sensitive config. Secrets are masked in logs; never `echo` them.
- **Local:** `.env` files are gitignored; each has a committed `.example` with empty or placeholder values.
- Every new variable must be added to the matching `.env.example` and to the tables in this document.

### Rotation procedure
Rotate on a schedule (for example yearly) and **immediately** if a value may have been exposed (committed, pasted, logged, a person with access leaves).

1. **If a secret was committed:** treat it as compromised. Rotate it first, at the source, using the steps below. Deleting the commit or rewriting history is not enough, because forks, clones and caches may hold it. Then remove it from the repo.
2. **`DATABASE_URL` (Supabase password):** Supabase > Project settings > Database > Reset database password. Build the new pooler string. Update `DATABASE_URL` in Render (variable or Secret File). Render restarts the service when an environment variable changes; with a Secret File, trigger **Manual Deploy > Restart** (UNVERIFIED whether a file change restarts automatically). Check `/health/ready`. The old password stops working the moment you reset it, so do the Render update straight after.
3. **`JOB_SECRET`:** generate a new value (`openssl rand -hex 32`). Update the Render value and the GitHub Actions secret together; between the two updates scheduled calls fail with 401/403, which is harmless (the next run succeeds). Re-run the workflow manually to confirm.
3b. **`IMPORT_FINGERPRINT_KEY`:** treat as set-once. Rotating it changes every new fingerprint, so older imported records stop matching and a re-uploaded file imports again as duplicates. Rotate only if the key may have been exposed (the stored fingerprints reveal nothing without it), and accept that loss. Update the Render value only.
4. **Resend API key:** Resend > API Keys > create a new key, update `RESEND_API_KEY` in Render, then delete the old key.
5. **Supabase API keys / JWT secret:** rotate in Project settings > API (UNVERIFIED exact flow), then update Render and Vercel and redeploy both.
6. After any rotation: confirm the app works, then record the date (not the value) in your own notes.

## 9. Optional: central secrets manager

Not required. Useful when the same secret lives in Render, Vercel and GitHub and you want one place to change it. Both options have a free tier whose limits change; check current pricing first. UNVERIFIED: the author did not set up either service.

- **Doppler** (doppler.com): create a project `hemfin` with configs `dev` and `prd`, enter the secrets there, then add **Integrations** for Render (env group or service), Vercel (project) and GitHub (repository secrets). Doppler pushes changes to each target and you redeploy where needed. Locally, `doppler run -- uv run uvicorn hemfin.main:app` injects them without a `.env` file.
- **Infisical** (infisical.com): create a project with environments, add secrets, then use **Integrations** for Render, Vercel and GitHub (Secret Syncs), or the CLI `infisical run -- ...` locally.

Rules that still apply: values stay in the manager, `render.yaml` stays keys-only, and rotation is done in the manager so every target updates. The manager's own access token is a secret too, so store it only in the target platform's secret store (for example a GitHub Actions secret), never in the repo.

## 10. First-deploy checklist

- [ ] Supabase project created, pooler `DATABASE_URL` copied (not committed).
- [ ] Render Blueprint applied; `/health` and `/health/ready` return 200.
- [ ] Vercel project imported with Root Directory `web`; install variant that worked recorded in section 4.
- [ ] `NEXT_PUBLIC_API_URL` set in Vercel; `CORS_ORIGINS` set in Render to the Vercel URL; the signed-out landing page shows "Continue with Google".
- [ ] GitHub variable `API_BASE_URL` and secret `JOB_SECRET` set (after the job endpoints exist).
- [ ] Branch protection on `main` requires `api`, `docker`, `web`, `gitleaks`.
- [ ] UptimeRobot monitor on `/health`.
- [ ] Resend domain verified (SPF, DKIM); a test invitation is delivered.
- [ ] Supabase Auth: Site URL and redirect URLs (including `/auth/callback`) set; Email provider OFF, Google provider ON, anonymous sign-ins OFF.
- [ ] Google OAuth client created (origin, Supabase callback URI), enabled in Supabase; "Continue with Google" completes on the deployed site.
- [ ] `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` set in Vercel; API `SUPABASE_URL` is the same host.
