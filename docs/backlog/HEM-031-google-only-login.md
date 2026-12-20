# HEM-031: Google-only sign-in (web, Supabase config, docs)

**Phase:** 1 (follow-up) · **Status:** In Review · **Owner:** Engineer · **Depends on:** HEM-010, HEM-016 · **PM security review:** yes (auth)

## Goal
User decision 2026-12-20: keep login simple. The only way to sign in or sign up is "Continue with Google" (Supabase OAuth, PKCE, as already built in `web/src/components/auth/google-button.tsx` and `/auth/callback`). No email and password, no confirmation, recovery or email-change emails, no OTP.

## Acceptance criteria
- [ ] **Web.** `/sign-in` is a single page with a Continue with Google button. The invitation token handling and redirect-after-login behaviour from HEM-010 and HEM-016 are kept: an invitee who signs in with Google lands on the accept flow and the token survives the round trip. `/sign-up` redirects to `/sign-in`. The forgot-password, reset-password and check-email pages, and the cooldown (only if unused), sign-in-form, sign-up-form, forgot-password-form and reset-password-form components, their tests and server actions are removed when nothing else uses them. A failed or cancelled Google sign-in shows an error state with clear copy. Responsive at 375, 768 and 1280 px, 44 px tap targets, WCAG AA, matching the design system. `docs/design/auth-flows.md` is updated, with removed flows marked (date and reason).
- [ ] **Tests.** Playwright and unit tests cover: the sign-in page, the Google button redirect, callback error handling, the invitation token round trip, sign-out and the protected-route redirect. Tests for deleted flows are removed. The mock backend and tests need no real Google account.
- [ ] **API unchanged.** `_email_is_verified` in `api/src/hemfin/core/security.py` still behaves correctly for Google tokens (email present, not anonymous); a test with a Google-style claims set exists.
- [ ] **supabase/.** The confirmation, recovery and email_change templates (html and txt) and their `config.jsonc` entries are deleted. `invite.*` is kept only if a future ticket references it. In local config `google.enabled` stays documented; no secret is committed.
- [ ] **Docs.** `docs/deploy.md` section 2 and the secrets table: Email provider OFF, Google provider ON, anonymous sign-ins OFF; the Confirm-email, Secure-email-change and email-template steps are removed; the reasoning for invitation safety is accurate. The Google Cloud console steps stay (consent screen In production, scopes `openid email profile`, redirect URI). README and `docs/PROJECT_PLAN.md` (Phase 1: Supabase Auth, Google only) are updated. `CLAUDE.md` is not edited.
- [ ] **Profile.** No password or email-change text remains in the UI.

## Dependencies
HEM-010 (auth flows), HEM-016 (invitation accept page), HEM-008 (JWT verification and `_email_is_verified`).

## Design notes
- No new design spec: this removes UI. The spec is `docs/design/auth-flows.md`, rewritten in this ticket.
- Invitation safety rests on Supabase settings, not on code: Email provider OFF (no unconfirmed-email sessions, the user cannot change `email`), Google the only provider (it returns only verified addresses), anonymous sign-ins OFF. These are manual dashboard steps (`docs/deploy.md` section 2) and the API cannot check them.

## Handoff log
### 2026-12-20 Engineer: implemented, In Review
**PR:** https://github.com/rizvisarwar/HemFin/pull/52

**What changed**
- `/sign-in` is one Continue with Google button (`components/auth/sign-in-panel.tsx`), with the "Sign in again to continue." notice and the error states. `?next=` goes through Google as `redirectTo=/auth/callback?next=...`; the invitation token stays in sessionStorage and never in a URL.
- `/auth/callback`: `error=access_denied` without a code goes to `/sign-in?error=cancelled`; any other failure goes to `/sign-in?error=failed` (was `error=link`). Copy lives in `lib/auth/errors.ts` (trimmed to Google messages; no provider text is shown).
- `/sign-up` is a `next.config.ts` redirect to `/sign-in` (the query string is passed on; `sanitizeNext` runs on the sign-in side, so an off-site `next` is never followed). A page-level redirect failed the `cacheComponents` build.
- Removed: check-email, forgot-password, reset-password, sign-up pages; sign-in, sign-up, forgot, reset, check-email components; `lib/auth/password.ts` and its test; `PasswordRules` and `OrDivider`; the pending-email helpers; the mock's signup, recover and resend routes. Kept: `cooldown.tsx` and `cooldownRemaining` (invitation resend), `useFocusFirstInvalid` (household and invitation forms).
- `/invite` signed-out state now has one link, "Sign in with Google", and no "Create an account".
- Profile email hint: "This is the email of the Google account you sign in with. It cannot be changed here." No password or email-change section existed.
- API: `_email_is_verified` unchanged in behaviour; docstring updated for the new settings; tests added with Google-style claims (provider google, `user_metadata.email_verified` true, no top-level claim, plus the anonymous case).
- supabase: all four template pairs deleted (including `invite.*`, which nothing references; Resend sends invitations from the API) and the `template`, password and email-confirmation config removed. `auth.email.enabled` is `false` locally. `google.enabled` stays `false` with a comment on enabling it.
- Docs: `deploy.md` section 2 steps 5 to 7 rewritten (Email provider OFF, Google ON, anonymous OFF; SMTP step removed), README, PROJECT_PLAN, `design/auth-flows.md` (removed flows listed with date and reason), `design/profile.md`, board (HEM-024 Done #34, this row added).

**What the user must do (manual, before or at deploy)**
1. Supabase dashboard > Authentication > Sign In / Providers: turn the **Email** provider OFF, **Google** ON (paste the Google client ID and secret), **Anonymous sign-ins** OFF, and make sure no other provider is on.
2. Google Cloud console: OAuth consent screen publishing status **In production** (not Testing), scopes `openid email profile`, authorised redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`.
3. Supabase URL Configuration: Site URL and the `/auth/callback` redirect URLs stay as they are.
4. Existing email and password accounts (for example the ones from the 2026-11-26 and 2026-11-27 demos): sign in once with Google using the same address and check it links to the same user (same `sub`, same personal space). UNVERIFIED. Do this before turning the Email provider off, so you can roll back.
5. Optional: delete the Supabase custom SMTP settings (Resend) now that Supabase sends no mail. The API's Resend key stays.

**How to verify**
- `web/`: `npm run lint`, `npm test`, `npm run build`, `npx playwright test`. `api/`: ruff, ruff format, mypy, pytest.
- Live: `/sign-in` shows one button; cancel at Google, which returns to `/sign-in?error=cancelled` with the cancelled message; sign in, which lands on the dashboard; sign out; open an invitation link signed out, sign in with the invited Google address and accept.

**Test results (this worktree)**
- `npm run lint`: pass. `npm test`: 125 pass, 0 fail. `npm run build`: pass. `npx playwright test` (phone, tablet, desktop): 763 passed, 20 skipped, 0 failed (one earlier run had a flaky expense-filter test, `expenses.spec.ts:231`, on tablet and desktop under load; it passed on re-run and the code is unrelated).
- `ruff check`, `ruff format --check`, `mypy src`: pass. `pytest`: 200 passed, 137 skipped (the skips need `DATABASE_URL`; no database was available here).
- uv was not installed in this environment; I installed it with `python -m pip install --user uv` and ran `python -m uv ...`.

**Known limits and follow-ups**
- The success path of the Google round trip is tested up to the callback (PKCE verifier cookie, code exchange, redirect target), with the Supabase/Google hop stubbed. A real Google sign-in is only checkable live.
- Landing page (`web/src/app/page.tsx`) still shows "Create account" and "Create a free account" buttons that link to `/sign-in`. Out of scope; suggest a copy follow-up ("Continue with Google").
- `AuthLayout` brand points still say "Expenses and income, any currency" (a HEM-024 review nit, not touched here).
- The mock token endpoint still accepts email and password for its internal code exchange. It is test-only and not reachable from the app.
- `docs/design/app-shell.md` and `households.md` still show "Create an account" in wireframes (historic specs); not rewritten.
- Wrong-Google-account case on `/invite` relies on the existing generic state (HEM-016); no new copy.

### 2026-12-20 Engineer: round 2 (fixes for review round 1)
1. **Blocking, fixed.** `docs/deploy.md` section 2 step 5 and the `_email_is_verified` docstring now state both claims as assumptions marked UNVERIFIED: (a) with the Email provider off a user cannot change the `email` claim; (b) a Google sign-in only yields a session for a Google-verified address (the API ignores `user_metadata.email_verified` by design, so absent counts as verified). Added a "Live checks before relying on this" list to deploy.md, repeated here because it is not done yet:
   - **Check 1:** with the Email provider off, on a test account try `supabase.auth.updateUser({ email })`. It must be rejected, or the access token `email` claim must not change before confirmation.
   - **Check 2:** sign in with a Google account whose address is not a Gmail or Workspace one and decode the access token (`email`, `app_metadata.provider`, `user_metadata.email_verified`).
   - **Check 3:** confirm Authentication > Sign In / Providers: Email off, Google on, Anonymous off, no other provider.
   - **If check 1 or 2 fails**, invitation acceptance needs an API change before real invitations are sent: accept only when `app_metadata.provider` is `google` and the Google identity's `email_verified` is true, read from `GET /auth/v1/user` (`identities[].identity_data`) with the user's own access token. That needs no `service_role` key; reading other users' identities would, and we deliberately hold none. No new secrets were added.
2. **Nit 2, fixed.** deploy.md step 5 now says to check Authentication > Users for rows with no `email_confirmed_at` before turning Email off, since a Google sign-in may link to them.
3. **Nit 3, fixed.** One-line "Superseded by HEM-031 (2026-12-20)" notes added to `app-shell.md` section 7, `households.md` (invitation sign-in bullets) and `import.md` section 3.3.
4. **Nit 4, fixed.** `supabase/config.jsonc`: reworded the `email_sent` and `token_verifications` comments, removed the disabled SMS and MFA-phone OTP templates. All those providers stay `enabled: false`; no behaviour change.
5. **Nit 5, fixed.** `auth.spec.ts`: the test now compares the button width with its parent panel (the card's content width) within 1 px.
6. Kept as is (reviewer agreed). 7. Skipped per PM (HEM-034 replaces the landing page).

Results: see the PR comment and the report to the PM for the commands run.

## Review
### 2026-12-20 Reviewer: Round 1, CHANGES_REQUESTED

Checked: acceptance items, grep for removed flows, invitation round trip, callback and `next` handling, error states, secrets, API tests, deploy.md, responsive screenshots at 375/768/1280.

Commands (clone of `hem-031-google-only-login` at 4602739):
- `api`: `ruff check .` pass; `ruff format --check .` pass (86 files); `mypy src` pass (62 files); `pytest` 200 passed, 137 skipped (need `DATABASE_URL`).
- `web`: `npm ci` pass; `npm run lint` pass; `npm test` 125 pass, 0 fail; `npm run build` pass.
- `web`: `npx playwright test tests/auth.spec.ts tests/invitations.spec.ts tests/smoke.spec.ts tests/profile.spec.ts` (phone, tablet, desktop): 267 passed, 6 skipped, 0 failed.

Findings

1. **blocking** `docs/deploy.md:57-62` and `api/src/hemfin/core/security.py:35-41` (docstring): the invitation-safety reasoning is stated as fact but is not verified. Two claims need either a source or an UNVERIFIED label plus a live check:
   - "With the Email provider off ... the user cannot change `email`." Confirm on a live project that `updateUser({ email })` is refused (or does not change the access token's `email` claim) with the Email provider off and Secure email change setting gone.
   - "Google returns only addresses it has verified." Google's `email_verified` can be false for some accounts. Confirm whether Supabase issues a session in that case. If it does, the API's "absent means verified" rule is not safe and this must become a finding for the API, not just a docs change.
   Expected fix: mark both claims UNVERIFIED in deploy.md and the docstring, and add a checklist step for the live test (change email on a test Google account; try a Google account with an unverified address if one is available). Do not claim "sound" until that is done.

2. nit `docs/deploy.md` section 2, step 4 (earlier accounts): add a check before turning Email off. Look in Supabase Auth Users for rows with no `email_confirmed_at` at the target address. A Google sign-in with that address may link to such a row, so decide what to do with it first.

3. nit `docs/design/app-shell.md:351-443`, `docs/design/households.md:792-793`, `docs/design/import.md:140`: still describe an email and password sign-in form, "Create an account", and "after sign-up". Add a one-line "Superseded by HEM-031 (2026-12-20): Google only" note at each place rather than rewriting. The ticket's Docs item covers auth-flows.md, which is correct.

4. nit `supabase/config.jsonc:231`, `:238`, `:267-268`, `:325`: comments and stock OTP templates for SMS and MFA phone remain. They are disabled, so harmless. Trim the email-related comments (`email_sent` rate limit, `token_verifications` OTP wording) when next touched.

5. nit `web/tests/auth.spec.ts` "the button is at least 44 px tall and as wide as the card": the assertion is width >= 200, not card width. Rename the test or assert the card width.

6. nit `api/tests/test_email_verified.py` `test_google_sign_in_token_is_verified`: mostly duplicates the table row `email_verified None, is_anonymous False -> True`. It is still a valid "Google-style claims" test, as the ticket asks. Keep it.

7. nit `web/src/app/page.tsx:49`: "Create account" still links to /sign-in. The handoff already lists this as a follow-up. Fine to leave for a copy ticket.

What passes
- AC: `/sign-in` is one Continue with Google button (no inputs, no form); `/sign-up` redirects via next.config.ts with the query kept; the forgot, reset and check-email pages return 404; their components, password.ts and tests are removed. `cooldown.tsx` and `useFocusFirstInvalid` are kept and still imported (invitation resend, household, profile forms). `pending.test.ts` keeps the cooldown test.
- `next`: `sanitizeNext` rejects `//`, backslash, control characters and anything that does not start with `/`, then checks the origin and blocked prefixes. It runs in GoogleButton and again in the callback, and the tests cover `https://evil.example` and the `/sign-up` case. No open redirect found.
- Callback: `access_denied` without a code goes to `error=cancelled`; every other failure goes to `error=failed`. Provider detail is never shown (tested). Unknown flags show nothing (tested).
- Invitation round trip: the token stays in sessionStorage and is never in `next` or the Google redirect (tested: `authorize.toString()` does not contain the token). The `/invite` signed-out link goes to `/sign-in?next=/invite`. The callback returns to `/invite`, which reads sessionStorage.
- Secrets: no Google secret, Supabase key or token in the diff. `google.enabled` stays false. Env values are `env(...)` references.
- Tests for `_email_is_verified`: the table covers user_metadata being ignored and fail-closed values, and the Google-claims tests cover the anonymous case. They are meaningful.
- Responsive: screenshots at 375, 768 and 1280 show the single-column and split layouts with no overflow. The button is 44 px or taller (tested). The focus ring test passes.
- Playwright was run locally for the auth, invitation, smoke and profile specs on all three projects. Other specs were not run; CI covers them.

Verdict: CHANGES_REQUESTED, because of finding 1 only. The code is ready once the deploy and docstring claims are labelled and the live check is written down.

