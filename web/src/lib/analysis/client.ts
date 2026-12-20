import { createBrowserApi } from "@/lib/api";
import {
  anySignal,
  parseRetryAfter,
  REQUEST_TIMEOUT_MS,
  type AnalysisResult,
  type AnalyzeFailure,
  type CommitRequest,
  type CommitResult,
} from "./analysis";

export type AnalyzeOutcome =
  | { ok: true; data: AnalysisResult }
  | { ok: false; failure: AnalyzeFailure }
  /** The user pressed Cancel. Not an error: the flow just goes back to the upload prompt. */
  | { ok: false; cancelled: true };

function fieldsOf(body: unknown): { code?: string; detail?: string } {
  const b = (typeof body === "object" && body !== null ? body : {}) as { code?: unknown; detail?: unknown };
  return {
    code: typeof b.code === "string" ? b.code : undefined,
    detail: typeof b.detail === "string" ? b.detail : undefined,
  };
}

/**
 * Sends the chosen file straight from the browser to the analyse route of the space, with the bearer
 * token (the same way every other screen calls the API). The file goes in the multipart body and is
 * never written anywhere: not to storage, not to a server of ours. `signal` is Cancel. After 90 s the
 * request is aborted and reported as a network failure (11.4).
 */
export async function analyzeFile(spaceId: string, file: File, signal: AbortSignal): Promise<AnalyzeOutcome> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS);
  try {
    const api = await createBrowserApi();
    const { data, error, response } = await api.POST("/api/v1/spaces/{space_id}/imports/analyze", {
      params: { path: { space_id: spaceId } },
      // The generated type calls the file a string; the real body is built as FormData here.
      body: { file: file as unknown as string, ai_consent: true },
      bodySerializer: (body) => {
        const form = new FormData();
        form.append("ai_consent", String(body?.ai_consent === true));
        form.append("file", file, file.name);
        return form;
      },
      signal: anySignal([signal, timeout.signal]),
      cache: "no-store",
    });
    if (response.ok && data) return { ok: true, data };
    return {
      ok: false,
      failure: { status: response.status, ...fieldsOf(error), retryAfter: parseRetryAfter(response.headers.get("Retry-After")) },
    };
  } catch {
    if (signal.aborted) return { ok: false, cancelled: true };
    return { ok: false, failure: { status: 0, timedOut: timeout.signal.aborted } };
  } finally {
    clearTimeout(timer);
  }
}

export type CommitOutcome =
  | { ok: true; data: CommitResult }
  | { ok: false; failure: { status: number; code?: string; detail?: string } };

/** Saves the approved selection. Idempotent on `import_id`, so a retry after a failure cannot duplicate. */
export async function commitImport(spaceId: string, request: CommitRequest): Promise<CommitOutcome> {
  try {
    const api = await createBrowserApi();
    const { data, error, response } = await api.POST("/api/v1/spaces/{space_id}/imports/commit", {
      params: { path: { space_id: spaceId } },
      body: request,
      cache: "no-store",
    });
    if (response.ok && data) return { ok: true, data };
    return { ok: false, failure: { status: response.status, ...fieldsOf(error) } };
  } catch {
    return { ok: false, failure: { status: 0 } };
  }
}
