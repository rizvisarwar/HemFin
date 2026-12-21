# HEM-040: Analyse more than one file in one go

**Phase:** 5c · **Status:** Todo · **Owner:** Engineer (API), Designer (spec), then Engineer (web) · **Depends on:** HEM-039 for the web part (same components)

## Goal
Owner request 2026-12-21: the user uploads "one or more transaction documents" and gets one analysis. Today the API analyses one file per request. Owner approved building it on 2026-12-21.

## Decisions (PM, from the recommendations; owner said "build it")
- **One combined report** for all files in the request (a user with a current account and a card account wants one overview).
- **Merging happens in the API**: one request carries several files, one rate-limit unit, one `import_id`, one report, one review list, one commit. The file name of each row's source is not needed; the review list shows rows as today.
- **Limits:** at most **5 files** per request; **900,000 bytes per file** (unchanged) and **2,500,000 bytes in total**; **5,000 rows in total** (unchanged cap, now across all files); the rate limit stays **5 requests per hour per user** (a request with several files counts once). Mixed CSV and `.xlsx` allowed. Each `.xlsx` still runs in its own sandboxed child process; the XLSX concurrency cap (2) counts files, not requests.
- **Duplicates across files:** the in-file `possible_duplicate` flag works across the combined row set. Overlapping statements (the same transaction in two files) are flagged as possible duplicates, included by default as today. The duplicate-against-existing check (HMAC fingerprint) is unchanged and runs on the combined set.
- **Failure handling:** all or nothing. If any file is unreadable, too large, or unsupported, the request fails with a problem naming which file index failed and why (no file contents, no file names in logs). The user fixes it and retries.
- **Layout detection:** per file (files may come from different banks). Each CSV gets its own AI layout call; the categorisation call runs once over the unique cleaned descriptions of all files (no amounts or dates, as today). Keep the AI-call count bounded: files <= 5, so at most 5 layout calls and 1 categorisation call.
- **Privacy rules unchanged:** in memory only, masked samples, no content logging, consent required (`ai_consent`).
- **Period strip** shows the combined range.

## Acceptance criteria (API)
- [ ] `POST .../imports/analyze` accepts 1 to 5 files (`multipart`, repeated `file` field; one file keeps working exactly as before, so the client stays compatible). Per-file and total caps enforced while streaming (the `UploadSizeLimitMiddleware` must cap the whole body), 413/422 problems with `file_index` where relevant.
- [ ] Combined `rows`, `report` (earnings and expenses category groups), `summary` and `period` across files; skipped rows keep a row number that identifies the file (add `file_index`).
- [ ] The analysis is held until commit exactly as today, commit unchanged in shape.
- [ ] Hostile inputs per file keep failing safely (reuse the HEM-033 hostile and sandbox tests, add multi-file cases: one bad file among good ones, zip bomb in file 3, total size over cap, six files, empty list).
- [ ] Rate-limit and 503 `service_busy` behaviour defined and tested; quota refund on failure as today.
- [ ] OpenAPI and `packages/api-client` regenerated (`npm run gen:api`, `npm run check:api-drift`); docs `docs/design/import.md` and `docs/design/minimal-ui.md` updated for limits and failure rules.
- [ ] PM security review (upload path).

## Acceptance criteria (web, after HEM-039 merges)
- [ ] The file picker and drop zone accept several files (`multiple`), show the chosen files as a removable list with a total, enforce the limits client-side with clear messages, and send them in one request.
- [ ] Copy says "one or more files"; analysing state, report, review and approval work as today on the combined result; errors name which file failed (by its position or name as shown in the list, never logged).
- [ ] Designer spec first (section added to `docs/design/minimal-ui.md`), screenshots at 375, 768 and 1280 px.

## Handoff log

### 2026-12-21, Designer (Claude Haiku 5.5), web spec
- **Done.** Section 19 "Several files in one analysis (HEM-040, web)" added to `docs/design/minimal-ui.md`. Other sections are not rewritten. It covers the picker and drop zone, the chosen-files list with its limits and total, client limit messages (C1 to C6), adding files, the analysing state, a failed file (`File {n} could not be read`, remove and retry), the combined report header, review and skipped rows with `file_index`, Discard and Done, accessibility, responsive rules, states, the exact copy table, and acceptance notes. Decisions F1 to F12; open questions Q-A to Q-M.
- **Key decisions for the PM.** Consent stays ticked while files change and clears only when the list is empty (Q-A). "Upload a file" stays the entry label (Q-B). A pick over the limit adds what fits and names the rest (Q-C). The E5 copy says "5 analyses an hour" (F10). The Overview and Transactions copy switches to "one or more" only when this ticket merges (19.14).
- **Left for the Engineer (web, after HEM-039 and the API).** Build with existing components: `UploadPrompt`, `RowList` (`wrapTitle`, `actions`), `FormMessage`, `ProblemPanel` (add a detail line), `ReportView`, `ReviewRows`, `Analysing`, `ApprovalPanel`. The only new helper is the decimal file-size formatter (F11).
- **Needs the API owner first.** `file_index` is 1-based in list order (Q-F). The server reports only the first unreadable file (Q-H). A worst-case time for five files is needed (Q-G). The code for "too many files" is to be confirmed.
- **To verify.** Check against 19.16 once built, with screenshots at 375, 768 and 1280 px.
- **Not changed.** No code, no `board.md`, no other sections of `minimal-ui.md`.

## Review
