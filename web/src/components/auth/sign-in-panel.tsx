"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { FormMessage } from "@/components/ui/form-message";
import { signInErrorMessage } from "@/lib/auth/errors";
import { GoogleButton } from "./google-button";

/**
 * The whole sign-in screen body: one "Continue with Google" button (HEM-031). It also shows why the
 * user is here (a failed or cancelled Google sign-in, or a session the API rejected mid-flow) and
 * carries `next` through the Google round trip. The invitation token is not in `next`; it waits in
 * sessionStorage (lib/invitations/token.ts) until the user is back on /invite.
 */
export function SignInPanel() {
  const params = useSearchParams();
  const next = params.get("next");
  const [startError, setStartError] = React.useState("");
  const message = startError || signInErrorMessage(params.get("error"));

  return (
    <div className="space-y-4">
      {/* Sent here when the API rejected the session in the middle of a flow (for example /invite). */}
      {params.get("reason") === "session" ? (
        <FormMessage kind="info" id="signin-session-notice">
          Sign in again to continue.
        </FormMessage>
      ) : null}
      <FormMessage kind="error" id="signin-form-error">
        {message}
      </FormMessage>
      <GoogleButton next={next} onError={setStartError} />
      <p className="text-center text-small text-muted-foreground">
        New here? Continue with Google and your HemFin account is created for you.
      </p>
    </div>
  );
}
