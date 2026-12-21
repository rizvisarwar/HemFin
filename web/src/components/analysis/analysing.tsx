"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { stageAt } from "@/lib/analysis/analysis";

/**
 * The analysing state (minimal-ui.md 11.4). The stage lines are TIMED, not real progress: the API answers
 * once, with no progress events, so the lines only say what kind of work is going on. They advance on a
 * clock, never loop back, and the note says so. The status region announces only when the line changes.
 */
export function Analysing({ onCancel }: { onCancel: () => void }) {
  const heading = React.useRef<HTMLHeadingElement>(null);
  const [line, setLine] = React.useState(() => stageAt(0));

  React.useEffect(() => {
    heading.current?.focus(); // focus moves to the h2 when the state starts
    const started = Date.now();
    // setState with the same string is a no-op, so the region re-renders (and announces) only on a new line.
    const timer = setInterval(() => setLine(stageAt(Date.now() - started)), 500);
    return () => clearInterval(timer);
  }, []);

  return (
    <section aria-labelledby="analysing-title" className="mx-auto flex max-w-[420px] flex-col items-center py-8 text-center" data-testid="analysing">
      {/* A ring with a warm arc. Under reduced motion it stays still as a half arc (globals.css kills the animation). */}
      <div
        aria-hidden="true"
        className="size-8 animate-spin rounded-full border-[3px] border-border border-t-warm border-r-warm motion-reduce:animate-none"
      />
      <h2 id="analysing-title" ref={heading} tabIndex={-1} className="mt-5 text-h2 outline-none">
        Analysing your transactions
      </h2>
      <p role="status" aria-live="polite" className="mt-3 text-body" data-testid="stage-line">
        {line}
      </p>
      <p className="mt-3 text-small text-muted-foreground">These steps run on a timer. They do not show real progress.</p>
      <p className="mt-1 text-small text-muted-foreground">Keep this page open. Nothing is saved.</p>
      <Button type="button" variant="secondary" className="mt-6" onClick={onCancel}>
        Cancel
      </Button>
    </section>
  );
}
