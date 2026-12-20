"use client";

import * as React from "react";

/** Moves focus to the first invalid field after a failed submit. Bump `attempt` on each submit. */
export function useFocusFirstInvalid(form: React.RefObject<HTMLFormElement | null>, attempt: number) {
  React.useEffect(() => {
    if (attempt === 0) return;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [form, attempt]);
}
