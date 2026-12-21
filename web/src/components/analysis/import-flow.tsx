"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { setActiveSpace } from "@/app/actions";
import { useActiveSpace, useSpaces } from "@/components/layout/app-shell-client";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  addedText,
  buildCommitRequest,
  checkFile,
  describeAnalyzeFailure,
  describeSaveFailure,
  fileCheckError,
  initialReview,
  isEmptyReport,
  type AnalysisResult,
  type AnalyzeErrorView,
  type CommitResult,
  WELCOME_TEXT,
  WELCOME_TITLE,
  type Review,
  type SaveErrorView,
} from "@/lib/analysis/analysis";
import { analyzeFile, commitImport } from "@/lib/analysis/client";
import { ApprovalPanel } from "./approval-panel";
import { Analysing } from "./analysing";
import { ProblemPanel } from "./problem-panel";
import { ReportView } from "./report-view";
import { UploadPrompt } from "./upload-prompt";

export type FlowPhase = "upload" | "analysing" | "report" | "done";

export interface ImportFlowProps {
  /** `overview`: the centred prompt with its own h2. `page`: under the "Upload a file" h1. */
  variant: "overview" | "page";
  /** Overview only: the quiet "Add by hand" control shown under the prompt. */
  manualAdd?: React.ReactNode;
  /** Lets the Overview hide its figures while a report or the saved note is on screen. */
  onPhaseChange?: (phase: FlowPhase) => void;
  /** "Back to Overview" on the Overview itself: closes the flow. */
  onFinished?: () => void;
}

/**
 * One flow, three visible states on one page (minimal-ui.md 11.1): the upload prompt, analysing, and the
 * report with its approval step, then Done. Everything lives in React state. The report, the rows and the
 * chosen file are never written to browser storage or a URL, and the file is only ever sent to the analyse
 * route. A reload drops them (as designed).
 */
export function ImportFlow(props: ImportFlowProps) {
  const space = useActiveSpace();
  // The flow saves to the Personal space only (Q21).
  if (space.type !== "personal") return <PersonalOnly />;
  return <PersonalFlow {...props} spaceId={space.id} />;
}

function PersonalOnly() {
  const router = useRouter();
  const spaces = useSpaces();
  const personal = spaces.find((s) => s.type === "personal");
  const [busy, setBusy] = React.useState(false);
  return (
    <div className="mx-auto max-w-[560px] rounded-[20px] border border-border bg-card p-5 text-center md:p-6" data-testid="personal-only">
      <h2 className="text-h2">Upload to your Personal space</h2>
      <p className="mt-2 text-body text-muted-foreground">
        A bank file is saved to your Personal space, so only you see it. Switch to Personal to upload a file.
      </p>
      {personal ? (
        <Button
          type="button"
          className="mt-4"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await setActiveSpace(personal.id).catch(() => false);
            router.refresh();
            setBusy(false);
          }}
        >
          Switch to Personal
        </Button>
      ) : null}
    </div>
  );
}

function focusPageHeading() {
  const h1 = document.querySelector<HTMLElement>("main h1");
  if (!h1) return;
  h1.setAttribute("tabindex", "-1");
  h1.focus();
}

function PersonalFlow({ spaceId, variant, manualAdd, onPhaseChange, onFinished }: ImportFlowProps & { spaceId: string }) {
  const router = useRouter();
  const [phase, setPhase] = React.useState<FlowPhase>("upload");
  const [file, setFile] = React.useState<File | null>(null);
  // Unticked on every visit and never stored (11.3). Kept only while the same file is retried after a server error.
  const [consent, setConsent] = React.useState(false);
  const [error, setError] = React.useState<AnalyzeErrorView | null>(null);
  const [blockedUntil, setBlockedUntil] = React.useState<number | null>(null);
  const [result, setResult] = React.useState<AnalysisResult | null>(null);
  const [review, setReview] = React.useState<Review | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<SaveErrorView | null>(null);
  const [created, setCreated] = React.useState<CommitResult["created"] | null>(null);
  const abort = React.useRef<AbortController | null>(null);
  // Set at once, before the next render, so a double tap on Save can only ever send one request.
  const savingNow = React.useRef(false);
  const reportHeading = React.useRef<HTMLHeadingElement>(null);
  const doneHeading = React.useRef<HTMLHeadingElement>(null);

  React.useEffect(() => {
    onPhaseChange?.(phase);
  }, [phase, onPhaseChange]);
  // Leaving the page drops the request and the file, with no warning: nothing was saved (11.4).
  React.useEffect(
    () => () => {
      abort.current?.abort();
      abort.current = null;
    },
    [],
  );
  React.useEffect(() => {
    if (phase === "report") reportHeading.current?.focus();
    if (phase === "done") doneHeading.current?.focus();
  }, [phase]);

  // Rate limit: Analyse stays off until the time passes, then it works again and the notice goes.
  React.useEffect(() => {
    if (blockedUntil === null) return;
    const left = blockedUntil - Date.now();
    const clear = () => {
      setBlockedUntil(null);
      setError((e) => (e?.id === "E5" ? null : e));
    };
    if (left <= 0) {
      clear();
      return;
    }
    const end = setTimeout(clear, left);
    // The minutes in the message count down.
    const tick = setInterval(
      () => setError((e) => (e?.id === "E5" ? describeAnalyzeFailure({ status: 429, retryAfter: Math.max(1, Math.ceil((blockedUntil - Date.now()) / 1000)) }) : e)),
      15_000,
    );
    return () => {
      clearTimeout(end);
      clearInterval(tick);
    };
  }, [blockedUntil]);

  function chooseFile(next: File) {
    const check = checkFile(next);
    if (check !== "ok") {
      setFile(null);
      setConsent(false);
      setError(fileCheckError(check)); // nothing is sent
      return;
    }
    if (file && file !== next) setConsent(false); // the agreement was for the other file
    setFile(next);
    setError((e) => (e?.id === "E5" ? e : null));
  }

  function removeFile() {
    setFile(null);
    setConsent(false);
    setError((e) => (e?.id === "E5" ? e : null));
  }

  async function analyse() {
    if (!file || !consent || blockedUntil !== null) return;
    const controller = new AbortController();
    abort.current = controller;
    setError(null);
    setPhase("analysing");
    const outcome = await analyzeFile(spaceId, file, controller.signal);
    if (abort.current !== controller) return; // cancelled, or the page was left
    abort.current = null;
    if (outcome.ok) {
      setResult(outcome.data);
      setReview(initialReview(outcome.data));
      setFile(null); // the file is not kept once it has been read
      setConsent(false);
      setSaveError(null);
      setPhase("report");
      return;
    }
    if ("cancelled" in outcome) {
      setPhase("upload");
      return;
    }
    const view = describeAnalyzeFailure(outcome.failure);
    if (!view.keepFile) {
      setFile(null);
      setConsent(false);
    }
    if (view.id === "E5" && view.waitSeconds != null) setBlockedUntil(Date.now() + view.waitSeconds * 1000);
    setError(view);
    setPhase("upload");
  }

  function cancel() {
    abort.current?.abort();
    abort.current = null;
    setPhase("upload"); // the file stays chosen, nothing was saved
  }

  async function save() {
    if (!result || !review || savingNow.current) return;
    savingNow.current = true;
    setSaving(true);
    setSaveError(null);
    const outcome = await commitImport(spaceId, buildCommitRequest(result, review));
    savingNow.current = false;
    setSaving(false);
    if (outcome.ok) {
      setCreated(outcome.data.created);
      setResult(null);
      setReview(null);
      setPhase("done");
      router.refresh(); // the Overview figures reload
      return;
    }
    setSaveError(describeSaveFailure(outcome.failure));
  }

  function discard() {
    setResult(null);
    setReview(null);
    setSaveError(null);
    setFile(null);
    setConsent(false);
    setError(null);
    setPhase("upload");
    // The prompt is back, empty: focus goes to the page's h1 (11.7).
    requestAnimationFrame(focusPageHeading);
  }

  function reset() {
    setResult(null);
    setReview(null);
    setPhase("upload");
  }

  if (phase === "analysing") return <Analysing onCancel={cancel} />;

  if (phase === "report" && result && review) {
    return (
      // The page wraps the header and this in one 960 px block from xl (see ReportWidth), so both share a left edge.
      <div className="space-y-6">
        <ReportView result={result} headingRef={reportHeading} />
        {isEmptyReport(result) ? (
          <div className="space-y-3" data-testid="report-empty">
            <p className="text-body">We found no transactions in this file.</p>
            <Button type="button" variant="secondary" onClick={reset}>
              Choose another file
            </Button>
          </div>
        ) : (
          <ApprovalPanel
            result={result}
            review={review}
            onReview={setReview}
            saving={saving}
            saveError={saveError}
            onSave={save}
            onDiscard={discard}
          />
        )}
      </div>
    );
  }

  if (phase === "done" && created) {
    // One primary at a time: Go to Transactions. Back to Overview is a quiet link. Left-aligned under the page title.
    return (
      <section aria-labelledby="done-title" className="max-w-[560px]" data-testid="import-done">
        <h2 id="done-title" ref={doneHeading} tabIndex={-1} className="text-h2 outline-none">
          Imported
        </h2>
        <div role="status" className="mt-3 space-y-3">
          {/* text-balance keeps a single word such as "contracts." from sitting alone on the last line. */}
          <p className="text-body text-balance">{addedText(created)}</p>
          <p className="text-body text-balance" data-testid="saved-note">
            You can edit or delete any of these later. Look for the Imported tag.
          </p>
        </div>
        <div className="mt-6 flex flex-col items-start gap-2">
          <Link href="/transactions" className={buttonVariants({ className: "w-full sm:w-auto" })}>
            Go to Transactions
          </Link>
          {onFinished ? (
            <Button type="button" variant="ghost" className="-ml-4" onClick={onFinished}>
              Back to Overview
            </Button>
          ) : (
            <Link href="/dashboard" className={buttonVariants({ variant: "ghost", className: "-ml-4" })}>
              Back to Overview
            </Link>
          )}
        </div>
      </section>
    );
  }

  const blocked = blockedUntil !== null;
  return (
    // Centred on a phone, left-aligned to the page title from md (the title and the block share one edge).
    <div className="mx-auto w-full max-w-[560px] pb-24 md:mx-0 md:pb-0" data-testid="import-prompt">
      {variant === "overview" ? (
        <div className="mb-6">
          <h2 className="text-h2">{WELCOME_TITLE}</h2>
          <p className="mt-2 text-lead text-muted-foreground">{WELCOME_TEXT}</p>
        </div>
      ) : null}
      <UploadPrompt
        file={file}
        consent={consent}
        blocked={blocked}
        welcome={variant === "overview"}
        manualAdd={variant === "overview" ? manualAdd : undefined}
        errorPanel={
          error ? (
            <ProblemPanel
              title={error.title}
              body={error.body}
              errorId={error.id}
              signIn={error.action === "sign_in"}
              actionLabel={error.action === "choose_another" ? "Choose another file" : error.action === "try_again" ? "Try again" : undefined}
              onAction={
                error.action === "choose_another"
                  ? () => {
                      setError(null);
                      setFile(null);
                      setConsent(false);
                      requestAnimationFrame(() => document.getElementById("choose-file")?.focus());
                    }
                  : error.action === "try_again"
                    ? () => {
                        setError(null);
                        void analyse();
                      }
                    : undefined
              }
              actionDisabled={error.action === "try_again" && !(file && consent)}
            />
          ) : null
        }
        onFile={chooseFile}
        onRemove={removeFile}
        onConsent={setConsent}
        onAnalyse={analyse}
      />
    </div>
  );
}
