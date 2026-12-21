"use client";

import * as React from "react";
import { CircleAlert } from "lucide-react";
import { GoogleButton } from "@/components/auth/google-button";
import { Button } from "@/components/ui/button";

/**
 * A blocking error panel (minimal-ui.md 9.10 and 11.5): `role="alert"`, focus moves to the title, one
 * action that fixes it. Used for analyse errors and for a failed or refused save.
 */
export function ProblemPanel({
  title,
  body,
  actionLabel,
  onAction,
  signIn,
  actionDisabled,
  testId = "analysis-error",
  errorId,
}: {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Shows the "Continue with Google" button instead of a plain action (E8). */
  signIn?: boolean;
  actionDisabled?: boolean;
  testId?: string;
  /** The error's id in the spec (E1 to E8), for tests. */
  errorId?: string;
}) {
  const heading = React.useRef<HTMLHeadingElement>(null);
  const [signInError, setSignInError] = React.useState("");
  React.useEffect(() => {
    heading.current?.focus();
  }, [title, body]);
  return (
    <div role="alert" className="rounded-2xl border border-destructive bg-destructive-subtle p-5 text-left md:p-6" data-testid={testId} data-error={errorId}>
      <div className="flex items-start gap-3">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-destructive" />
        <div className="min-w-0">
          <h2 ref={heading} tabIndex={-1} className="text-body-strong text-destructive outline-none">
            {title}
          </h2>
          <p className="mt-1 text-body">{body}</p>
          {signIn ? (
            <div className="mt-4 max-w-sm">
              <GoogleButton next="/dashboard" onError={setSignInError} />
              {signInError ? <p className="mt-2 text-small text-destructive">{signInError}</p> : null}
            </div>
          ) : actionLabel ? (
            // Outline, not the primary: the Analyse or Save button is on screen too, so only one primary shows.
            <Button type="button" variant="outline" className="mt-4" disabled={actionDisabled} onClick={onAction}>
              {actionLabel}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
