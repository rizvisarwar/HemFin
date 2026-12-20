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
<!-- Append dated entries below. -->

## Review
<!-- The reviewer writes APPROVED or CHANGES_REQUESTED with numbered findings here. -->
