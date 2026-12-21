"use client";

import * as React from "react";
import { ChevronDown, FileSpreadsheet, Lock, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CheckboxRow } from "@/components/ui/checkbox-row";
import { ACCEPT, FORMAT_HINT } from "@/lib/analysis/analysis";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { cn } from "@/lib/utils";

export interface UploadPromptProps {
  file: File | null;
  consent: boolean;
  /** Analyse is held back (a rate limit was hit) until this moment. */
  blocked: boolean;
  /** The blocking error panel, shown above the consent box. */
  errorPanel?: React.ReactNode;
  onFile: (file: File) => void;
  onRemove: () => void;
  onConsent: (consent: boolean) => void;
  onAnalyse: () => void;
  /** Overview only: the quiet "Add by hand" control under the prompt. */
  manualAdd?: React.ReactNode;
  /** Overview welcome: the file button reads "Upload a file" while no file is chosen. */
  welcome?: boolean;
}

/** The one hint under the button, by what is still missing (11.3). */
export function analyseHint(file: File | null, consent: boolean): string {
  if (!file && !consent) return "Choose a file and tick the box to continue.";
  if (!file) return "Choose a file to continue.";
  if (!consent) return "Tick the box to continue.";
  return "";
}

const HELP =
  "Most banks let you download transactions from your account page, often under Export, Download or Statements. Choose CSV or Excel as the format, and pick the period you want, up to 12 months. Your bank may use different wording.";

/**
 * The upload prompt (minimal-ui.md 11.3): choose a file (drag and drop or the picker), tick the AI
 * consent, press Analyse. The consent box is controlled by the flow and starts unticked every time; it is
 * never stored.
 */
export function UploadPrompt({
  file,
  consent,
  blocked,
  errorPanel,
  onFile,
  onRemove,
  onConsent,
  onAnalyse,
  manualAdd,
  welcome,
}: UploadPromptProps) {
  const hydrated = useHydrated();
  const input = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const [help, setHelp] = React.useState(false);
  const ready = file !== null && consent && !blocked;
  const hint = analyseHint(file, consent);

  function pick(files: FileList | null) {
    const first = files?.[0];
    if (first) onFile(first);
  }

  return (
    <div className="space-y-5" data-testid="upload-prompt">
      <div
        data-testid="drop-zone"
        data-dragging={dragging || undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          pick(e.dataTransfer.files);
        }}
        className={cn(
          "rounded-[20px] border bg-card p-5 text-center md:p-6",
          dragging ? "border-2 border-dashed border-warm" : "border-border",
        )}
      >
        <Upload aria-hidden="true" className="mx-auto size-6 text-muted-foreground" />
        <p className="mt-3 text-body">{dragging ? "Release to choose this file" : "Drop a file here, or"}</p>
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          aria-label="Choose a CSV or Excel file"
          tabIndex={-1}
          className="sr-only"
          data-testid="file-input"
          onChange={(e) => {
            pick(e.target.files);
            e.target.value = ""; // so choosing the same file again still fires
          }}
        />
        {/* With no file yet this is the one filled button; once a file is chosen, Analyse takes over. */}
        <Button
          id="choose-file"
          type="button"
          variant={file ? "secondary" : "default"}
          className="mt-3 w-full sm:w-auto"
          disabled={!hydrated}
          onClick={() => input.current?.click()}
        >
          {welcome && !file ? "Upload a file" : "Choose file"}
        </Button>
        <p className="mt-3 text-small text-muted-foreground">{FORMAT_HINT}</p>
        {file ? (
          <div className="mt-4 flex min-w-0 items-center gap-3 border-t border-border pt-4 text-left" data-testid="file-row">
            <FileSpreadsheet aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-body" data-testid="file-name">
              {file.name}
            </span>
            <Button type="button" variant="ghost" onClick={onRemove}>
              Remove
            </Button>
          </div>
        ) : null}
      </div>

      {errorPanel}

      <CheckboxRow
        id="ai-consent"
        name="ai_consent"
        // DRAFT copy (minimal-ui.md 11.3, Q4): needs PM and legal review before real users upload.
        label="I agree that transaction descriptions from this file can be sent to an AI service (Anthropic) to be read and sorted."
        description="Only descriptions are sent, without amounts or dates. Long number sequences are hidden."
        checked={consent}
        disabled={!hydrated}
        onCheckedChange={onConsent}
      />

      <div>
        <Button
          type="button"
          // scroll-mb: when focus scrolls the button into view it clears the phone's bottom bar (WCAG 2.4.11).
          variant={file ? "default" : "secondary"}
          className="w-full scroll-mb-28"
          disabled={!ready || !hydrated}
          aria-describedby={hint ? "analyse-hint" : undefined}
          onClick={onAnalyse}
          data-testid="analyse"
        >
          Analyse transactions
        </Button>
        {hint ? (
          <p id="analyse-hint" className="mt-2 text-small text-muted-foreground">
            {hint}
          </p>
        ) : null}
      </div>

      <p className="flex items-start gap-2 text-small text-muted-foreground">
        <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>Nothing is saved until you approve it. You can edit any record later.</span>
      </p>

      <div>
        <Button
          type="button"
          variant="ghost"
          className="-ml-4"
          aria-expanded={help}
          aria-controls="export-help"
          onClick={() => setHelp((o) => !o)}
        >
          <ChevronDown aria-hidden="true" className={cn("transition-transform", help && "rotate-180")} />
          How to export from your bank
        </Button>
        <p id="export-help" hidden={!help} className="mt-1 text-small text-muted-foreground">
          {HELP}
        </p>
      </div>

      {manualAdd ?? null}
    </div>
  );
}
