"use client";

import * as React from "react";
import { ImportFlow, type FlowPhase } from "@/components/analysis/import-flow";
import { AppPageHeader } from "@/components/layout/app-page-header";

/**
 * `/transactions/import` (minimal-ui.md 11.9): the same flow as the Overview prompt, under the h1
 * "Upload a file". The flow is for the Personal space only; in a household it explains and offers the switch.
 * While the report is up the title and the report share one 960 px block from xl, so they have one left edge.
 */
export function ImportPage() {
  const [phase, setPhase] = React.useState<FlowPhase>("upload");
  return (
    <div className={phase === "report" ? "xl:-mx-36" : undefined} data-testid="import-block">
      <AppPageHeader
        title="Upload a file"
        description="Add transactions from your bank. We sort them, and you check them before anything is saved."
      />
      <ImportFlow variant="page" onPhaseChange={setPhase} />
    </div>
  );
}
