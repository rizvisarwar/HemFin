"use client";

import * as React from "react";
import { ChevronDown, Lock } from "lucide-react";
import { useFormat } from "@/components/format-provider";
import { Button } from "@/components/ui/button";
import { CheckboxRow } from "@/components/ui/checkbox-row";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  breakdownText,
  hasSelection,
  proposalsLabel,
  reviewLabel,
  selectionCounts,
  skipReasonText,
  skipSummary,
  type AnalysisResult,
  type ProposedContract,
  type ProposedIncomeSource,
  type Review,
  type SaveErrorView,
} from "@/lib/analysis/analysis";
import { cn } from "@/lib/utils";
import { ProblemPanel } from "./problem-panel";
import { ReviewRows } from "./review-rows";

const FREQUENCY_TEXT: Record<string, string> = {
  weekly: "every week",
  monthly: "every month",
  quarterly: "every quarter",
  semiannual: "twice a year",
  annual: "every year",
  irregular: "irregular",
};

function Disclosure({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div>
      <Button
        type="button"
        variant="ghost"
        className="-ml-4 h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        <ChevronDown aria-hidden="true" className={cn("transition-transform", !open && "-rotate-90")} />
        {label}
      </Button>
      <div id={id} hidden={!open} className="pb-2 pt-1">
        {open ? children : null}
      </div>
    </div>
  );
}

/**
 * The approval step (minimal-ui.md 11.7): nothing is saved until "Save these to your account". It shows the
 * exact counts that would be created (rows and proposals, never money), the recurring payments and income
 * sources ticked by default, and the two disclosures. "Discard" always asks first.
 */
export function ApprovalPanel({
  result,
  review,
  onReview,
  saving,
  saveError,
  onSave,
  onDiscard,
  onRestart,
  headingId = "approval-title",
}: {
  result: AnalysisResult;
  review: Review;
  onReview: (next: Review) => void;
  saving: boolean;
  saveError: SaveErrorView | null;
  onSave: () => void;
  onDiscard: () => void;
  /** After "rows changed": back to an empty upload prompt, without asking (nothing was saved). */
  onRestart: () => void;
  headingId?: string;
}) {
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);
  const counts = selectionCounts(result, review);
  const ready = hasSelection(counts);
  const contracts = result.proposed_contracts;
  const sources = result.proposed_income_sources;
  const ticked = (ps: { proposal_id: string }[]) => ps.filter((p) => review.proposals[p.proposal_id]).length;
  const setAll = (ps: { proposal_id: string }[], on: boolean) => {
    const proposals = { ...review.proposals };
    for (const p of ps) proposals[p.proposal_id] = on;
    onReview({ ...review, proposals });
  };
  const skipped = result.skipped;

  return (
    <section aria-labelledby={headingId} className="rounded-[20px] border border-border bg-card p-5 pb-24 md:p-6" data-testid="approval">
      {saveError ? (
        <div className="mb-5">
          <ProblemPanel
            testId="save-error"
            title={saveError.title}
            body={saveError.body}
            errorId={saveError.kind}
            signIn={saveError.action === "sign_in"}
            actionLabel={saveError.action === "sign_in" ? undefined : saveError.actionLabel}
            onAction={saveError.action === "retry" ? onSave : saveError.action === "restart" ? onRestart : undefined}
          />
        </div>
      ) : null}
      <h2 id={headingId} className="text-h2">
        Check before you save
      </h2>
      <p className="mt-1 text-body text-muted-foreground">Nothing is saved until you press the button below.</p>

      <p className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-caption">
        <Lock aria-hidden="true" className="size-3.5" />
        Saves to Personal
      </p>
      <p className="mt-2 text-small" aria-live="polite" data-testid="breakdown">
        {ready ? (
          <>
            <span className="text-muted-foreground">To save: </span>
            {breakdownText(counts)}
          </>
        ) : (
          "Nothing selected"
        )}
      </p>

      {contracts.length > 0 || sources.length > 0 ? (
        <div className="mt-3">
          {contracts.length > 0 ? (
            <CheckboxRow
              id="accept-contracts"
              name="accept_contracts"
              label={`Also add ${contracts.length} recurring ${contracts.length === 1 ? "payment" : "payments"} as ${contracts.length === 1 ? "a contract" : "contracts"}`}
              description={ticked(contracts) > 0 && ticked(contracts) < contracts.length ? `${ticked(contracts)} of ${contracts.length} selected` : undefined}
              checked={ticked(contracts) === contracts.length}
              onCheckedChange={(on) => setAll(contracts, on)}
            />
          ) : null}
          {sources.length > 0 ? (
            <CheckboxRow
              id="accept-sources"
              name="accept_sources"
              label={`Also add ${sources.length} income ${sources.length === 1 ? "source" : "sources"}`}
              description={ticked(sources) > 0 && ticked(sources) < sources.length ? `${ticked(sources)} of ${sources.length} selected` : undefined}
              checked={ticked(sources) === sources.length}
              onCheckedChange={(on) => setAll(sources, on)}
            />
          ) : null}
          <p className="text-small text-muted-foreground">Ticked means we track them. You can change them later on Contracts or in Settings.</p>
        </div>
      ) : null}

      <div className="mt-3">
        {contracts.length > 0 || sources.length > 0 ? (
          <Disclosure id="proposals" label={proposalsLabel(contracts.length, sources.length)}>
            <Proposals contracts={contracts} sources={sources} review={review} onReview={onReview} />
          </Disclosure>
        ) : null}
        <Disclosure id="review-transactions" label={reviewLabel(result)}>
          <ReviewRows result={result} review={review} onChange={onReview} />
        </Disclosure>
        {skipped.length > 0 ? (
          <Disclosure id="skipped-rows" label={`Skipped rows (${skipped.length})`}>
            <SkippedRows skipped={skipped} />
          </Disclosure>
        ) : null}
      </div>

      {!ready ? (
        <p id="nothing-selected" className="mt-3 text-small text-muted-foreground">
          Nothing is selected. Tick at least one transaction or recurring payment to save.
        </p>
      ) : null}
      <div className="mt-4 flex flex-col gap-3 md:flex-row-reverse md:justify-start">
        <Button
          type="button"
          className="w-full scroll-mb-28 md:w-auto"
          disabled={!ready || saving}
          aria-busy={saving || undefined}
          aria-describedby={!ready ? "nothing-selected" : undefined}
          onClick={() => {
            if (!saving) onSave();
          }}
          data-testid="save"
        >
          {saving ? "Saving…" : "Save these to your account"}
        </Button>
        <Button type="button" variant="secondary" className="w-full scroll-mb-28 md:w-auto" disabled={saving} onClick={() => setConfirmDiscard(true)} data-testid="discard">
          Discard
        </Button>
      </div>
      <p className="mt-3 text-small text-muted-foreground">You can edit or delete any of these later.</p>

      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="Discard this file?"
        description="Nothing has been saved. The file and your review are removed from this screen."
        confirmLabel="Discard"
        busyLabel="Discarding"
        dismissLabel="Keep reviewing"
        destructive
        showClose
        onConfirm={async () => {
          setConfirmDiscard(false);
          onDiscard();
          return undefined;
        }}
      />
    </section>
  );
}

function Proposals({
  contracts,
  sources,
  review,
  onReview,
}: {
  contracts: ProposedContract[];
  sources: ProposedIncomeSource[];
  review: Review;
  onReview: (next: Review) => void;
}) {
  const { money, calendarDate } = useFormat();
  const toggle = (id: string, on: boolean) => onReview({ ...review, proposals: { ...review.proposals, [id]: on } });
  return (
    <div className="space-y-4">
      {contracts.length > 0 ? (
        <div>
          <h3 className="text-body-strong">Recurring payments</h3>
          <ul>
            {contracts.map((p) => (
              <li key={p.proposal_id}>
                <CheckboxRow
                  id={`p-${p.proposal_id}`}
                  name={p.proposal_id}
                  label={p.name}
                  description={`${money(p.amount.amount, { currency: p.amount.currency })} ${FREQUENCY_TEXT[p.frequency] ?? p.frequency}. Next payment ${calendarDate(p.next_date)}.`}
                  checked={review.proposals[p.proposal_id] ?? false}
                  onCheckedChange={(on) => toggle(p.proposal_id, on)}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {sources.length > 0 ? (
        <div>
          <h3 className="text-body-strong">Income sources</h3>
          <ul>
            {sources.map((p) => (
              <li key={p.proposal_id}>
                <CheckboxRow
                  id={`p-${p.proposal_id}`}
                  name={p.proposal_id}
                  label={p.name}
                  description={`${money(p.amount.amount, { currency: p.amount.currency })} ${FREQUENCY_TEXT[p.frequency] ?? p.frequency}. Last received ${calendarDate(p.last_date)}.`}
                  checked={review.proposals[p.proposal_id] ?? false}
                  onCheckedChange={(on) => toggle(p.proposal_id, on)}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function SkippedRows({ skipped }: { skipped: AnalysisResult["skipped"] }) {
  const summary = skipSummary(skipped);
  return (
    <div data-testid="skipped-rows">
      <ul className="space-y-1 text-small">
        {summary.map((s) => (
          <li key={s.code}>
            {s.count} × {skipReasonText(s.code)}
          </li>
        ))}
      </ul>
      <ul className="mt-3 space-y-1 text-small text-muted-foreground">
        {skipped.slice(0, 20).map((s) => (
          <li key={s.row_number}>
            Row {s.row_number}: {skipReasonText(s.reason_code)}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-small text-muted-foreground">Skipped rows are not imported.</p>
    </div>
  );
}
