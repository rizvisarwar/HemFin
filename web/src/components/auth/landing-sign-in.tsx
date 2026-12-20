"use client";

import * as React from "react";
import { FormMessage } from "@/components/ui/form-message";
import { GoogleButton } from "./google-button";

/** The landing page's one action. After Google the user lands on Overview (the default `next`). */
export function LandingSignIn() {
  const [error, setError] = React.useState("");
  return (
    <div className="space-y-4 text-left">
      <FormMessage kind="error" id="landing-error">
        {error}
      </FormMessage>
      <GoogleButton onError={setError} />
    </div>
  );
}
