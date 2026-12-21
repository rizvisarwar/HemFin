# HEM-040: Analyse more than one file in one go

**Phase:** 5c · **Status:** Parked (owner, 2026-12-21: "start with a single file analysis first"; API work stopped before anything was pushed; spec PR #64 left open, not merged) · **Owner:** Designer, then Engineer · **Depends on:** HEM-039

## Goal
Owner request 2026-12-21: the user uploads "one or more transaction documents" and gets one analysis. Today the API analyses one file per request.

## Open questions for the Designer and PM
- One combined report, or one report per file? Recommendation: one combined report (a user with a current account and a card account wants one overview).
- Where to merge: the API accepting several files in one request (one rate-limit unit, one `import_id`, one report, duplicate check across files) is cleaner than merging in the browser. It touches the hardened upload path (size cap per file and in total, XLSX sandbox per file, concurrency cap), so it needs the PM security review.
- Limits: files per request (suggest 5), total bytes, total rows (5,000 stays), and what the rate limit (5 per hour) counts.
- Same transactions in two files (overlapping statements): the in-file duplicate flag must work across files.

## Acceptance criteria
To be written after the decision above.

## Handoff log

## Review
