"use client";

import { ImportFlow } from "@/components/analysis/import-flow";
import { AppPageHeader } from "@/components/layout/app-page-header";

/**
 * `/transactions/import` (minimal-ui.md 11.9): the same flow as the Overview prompt, under the h1
 * "Upload a file". The flow is for the Personal space only; in a household it explains and offers the switch.
 */
export function ImportPage() {
  return (
    <>
      <AppPageHeader
        title="Upload a file"
        description="Add transactions from your bank. We sort them, and you check them before anything is saved."
      />
      <ImportFlow variant="page" />
    </>
  );
}
