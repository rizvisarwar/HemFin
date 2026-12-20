# Auth flows: layout, copy and interaction rules

Applies to `/sign-in` and `/auth/callback` (HEM-010, simplified by HEM-031 on 2026-12-20). Tokens and focus rules come from `design-system.md`.

## Decision: Google only (HEM-031, 2026-12-20)

The only way to sign in or sign up is **Continue with Google** (Supabase OAuth, PKCE). The user chose to keep login simple: no email and password, no confirmation, recovery or email-change emails, no OTP. A first Google sign-in creates the account; there is no separate sign-up.

## Removed flows

| Flow | Was | Status |
|---|---|---|
| Email and password sign-in form | `/sign-in` | **Removed 2026-12-20.** One sign-in method. |
| Sign-up form with password rules | `/sign-up` | **Removed 2026-12-20.** Google creates the account. `/sign-up` redirects to `/sign-in` (query string kept, `next` is sanitised there) so old links still work. |
| Check your email, resend and cooldown | `/check-email` | **Removed 2026-12-20.** No confirmation email exists. The send cooldown helper (`components/auth/cooldown.tsx`) stays: the invitation resend button uses it. |
| Forgot password | `/forgot-password` | **Removed 2026-12-20.** No password to forget. |
| Reset password | `/reset-password` | **Removed 2026-12-20.** Same reason. |
| Confirmation, recovery and email-change emails | `supabase/templates/` | **Removed 2026-12-20.** The Email provider is off in Supabase. |

## Layout

- `/sign-in` uses the split layout with the brand panel (left half, logo and value points) from 1280 px (`xl`) up. Below that it is a single column with the logo above the card.
- Form column: max 440 px on phone and tablet (card from `md`), 400 px with no card on the desktop split layout. No horizontal scroll at 375, 768 and 1280.

## The sign-in screen

```
Sign in
Your personal finances stay private. Household finances are shared only with the
family members you invite.

[ (info)  Sign in again to continue.              ]   only with ?reason=session
[ (error) message                                 ]   only after a failure, see Copy

[ G  Continue with Google ]                           44 px high, full width

New here? Continue with Google and your HemFin account is created for you.
```

- One button. There are no inputs, so no form, no validation and no hydration gate: the button works as soon as the page is interactive.
- `?next=` is carried through Google: the button passes it (sanitised, same-origin paths only) as `redirectTo=/auth/callback?next=...`. The callback sanitises it again.
- **Invitations.** `/invite` keeps the token in `sessionStorage`, never in `next` or any URL. Its "Sign in with Google" link goes to `/sign-in?next=/invite`. After Google, the callback returns to `/invite`, which reads the token from `sessionStorage` and shows the accept screen. Only the Google account whose address matches the invitation can accept; any other account gets the same generic state as every other failure (`households.md` 6.8).
- The form-level message is a live region (`role="alert"`) that exists from first render so a change is announced. After a failed return the page shows it at the top of the card; focus stays on the page start.

## Copy

| Where | Text |
|---|---|
| Google sign-in failed (bad or missing code, exchange error), `?error=failed` | "We could not sign you in with Google. Try again." |
| Google sign-in cancelled by the user (`error=access_denied` from Google), `?error=cancelled` | "Sign-in with Google was cancelled. Choose Continue with Google to try again." |
| Could not start the redirect (rare) | "We could not start sign-in with Google. Try again in a moment." |
| Network failure or rate limit while starting | "We could not reach the server. Check your connection and try again." / "Too many attempts. Wait a minute and try again." |
| Session rejected by the API mid-flow | "Sign in again to continue." (info) |
| Below the button | "New here? Continue with Google and your HemFin account is created for you." |
| Invitation page, signed out | "You have a household invitation. Sign in with Google to see it. Only the Google account with the address it was sent to can accept it." The button reads "Sign in with Google". |

No message names the provider's own error text and none says whether an account exists. Unknown `error` values show nothing.

## Callback (`/auth/callback`)

- `code` present: exchange it for a session, then redirect to the sanitised `next` (default `/dashboard`).
- `error=access_denied` and no code: redirect to `/sign-in?error=cancelled`.
- Anything else (no code, bad code, exchange failure): redirect to `/sign-in?error=failed`.

## Google button

"Continue with Google". Roboto Medium 500, 14/20, scoped to the button; 10 px between the G and the label (current Google web guidance; an earlier version said 12 px); unmodified four-colour G; pill, 44 px high; light `#FFFFFF`/`#747775`/`#1F1F1F`, dark `#131314`/`#8E918F`/`#E3E3E3`. Google's current table names Google Sans Medium; it is not licensed for general use, so Roboto Medium is the stand-in. Recheck the guideline text before release.

## Focus ring

Follows `design-system.md` section 4.5 everywhere: the global 2 px `--ring` outline with a 2 px offset on `:focus-visible`.

## Profile

The profile email field is read-only: "This is the email of the Google account you sign in with. It cannot be changed here." There is no password or email-change section.
