import re
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import Request
from starlette.types import ASGIApp, Receive, Scope, Send

from hemfin.core.config import Settings, get_settings
from hemfin.core.db import get_session
from hemfin.core.deps import SpaceAccess, require_space_member
from hemfin.core.errors import PROBLEM_JSON, CodedHTTPException, problem_response
from hemfin.modules.analysis_report import report as report_builder
from hemfin.modules.analysis_report import xlsx
from hemfin.modules.contracts.router import get_today
from hemfin.modules.imports import service
from hemfin.modules.imports.analyzer import (
    AnalyzerProvider,
    AnalyzerUnavailable,
    get_analyzer_provider,
)
from hemfin.modules.imports.parsing import MAX_BYTES
from hemfin.modules.imports.ratelimit import AnalysisLimiter, get_limiter
from hemfin.modules.imports.schemas import AnalyzeOut, CommitIn, CommitOut

router = APIRouter(prefix="/spaces/{space_id}/imports", tags=["imports"])

Session = Annotated[AsyncSession, Depends(get_session)]
Member = Annotated[SpaceAccess, Depends(require_space_member())]
Today = Annotated[date, Depends(get_today)]
Provider = Annotated[AnalyzerProvider, Depends(get_analyzer_provider)]
Limiter = Annotated[AnalysisLimiter, Depends(get_limiter)]
SettingsDep = Annotated[Settings, Depends(get_settings)]

_P: dict[str, Any] = {"content": {PROBLEM_JSON: {}}}
_ANALYZE_ERRORS: dict[int | str, dict[str, Any]] = {
    404: {"description": "Not a member", **_P},
    413: {"description": "File too large (`file_too_large`)", **_P},
    422: {
        "description": (
            "Consent missing (`consent_required`), or the file could not be read. The `code` is "
            "`not_csv`, `unsupported_format`, `unreadable_excel`, `no_rows`, `unreadable_layout`, "
            "`low_parse_rate`, `bad_encoding`, "
            "`too_many_rows` or `field_too_long`."
        ),
        **_P,
    },
    429: {"description": "Rate limit (`rate_limited`); see `Retry-After`", **_P},
    503: {"description": "The AI service is not configured or failed (`ai_unavailable`)", **_P},
}
_COMMIT_ERRORS: dict[int | str, dict[str, Any]] = {
    404: {"description": "Not a member", **_P},
    409: {"description": "The same import is still being saved (`import_in_progress`)", **_P},
    422: {"description": "Validation error, or an invalid selection", **_P},
}


@router.post(
    "/analyze",
    summary="Analyse a bank CSV (writes nothing)",
    description=(
        "Multipart upload: `file` (CSV or `.xlsx`, at most 100 KB and 5,000 rows) and "
        "`ai_consent=true`. The "
        "file is processed in memory and never stored. Returns a preview to review, then send "
        "the approved selection to `commit`."
    ),
    responses=_ANALYZE_ERRORS,
)
async def analyze_import(
    access: Member,
    session: Session,
    today: Today,
    provider: Provider,
    limiter: Limiter,
    settings: SettingsDep,
    file: Annotated[UploadFile, File(description="The bank's CSV export.")],
    ai_consent: Annotated[
        bool, Form(description="Must be true: descriptions are sent to an AI service.")
    ] = False,
) -> AnalyzeOut:
    if not ai_consent:
        raise CodedHTTPException(
            422, "consent_required", "ai_consent must be true to analyse a file."
        )

    def gate() -> float:
        wait = limiter.retry_after(
            access.user_id, access.space_id, settings.IMPORT_RATE_LIMIT_PER_HOUR
        )
        if wait > 0:
            raise CodedHTTPException(
                429,
                "rate_limited",
                "Too many analyses. Try again later.",
                headers={"Retry-After": str(wait)},
            )
        return limiter.record(access.user_id, access.space_id)

    analyzer = provider()  # 503 when the AI is not configured
    # Count every analyse request that got this far, before any file content is read or parsed,
    # so refused and unreadable files are limited too.
    stamp = gate()
    data = await file.read(MAX_BYTES + 1)
    await file.close()
    if len(data) > MAX_BYTES:
        raise CodedHTTPException(413, "file_too_large", "The file is larger than 100 KB.")
    file_kind = xlsx.sniff(data)  # decided from the content, never the name or declared type

    try:
        return await service.analyze(
            session,
            space_id=access.space_id,
            data=data,
            analyzer=analyzer,
            today=today,
            gate=lambda: None,  # the limit was applied above, before the file was read
            fingerprint_key=settings.require_import_fingerprint_key(),
            file_kind=file_kind,
        )
    except AnalyzerUnavailable:
        raise CodedHTTPException(
            503, "ai_unavailable", "The AI service is not available right now."
        ) from None
    except CodedHTTPException as exc:
        if exc.code == "service_busy":
            # Refused for capacity before any parsing: it did not use up an analysis. Files that
            # were parsed and refused (hostile or unreadable) keep counting.
            limiter.refund(access.user_id, access.space_id, stamp)
        raise


@router.post(
    "/commit",
    status_code=201,
    summary="Create the approved records (idempotent per import_id)",
    description=(
        "Re-validates every row and creates expenses, income entries, contracts and income "
        "sources in one transaction, tagged `source=import`. A retry with the same `import_id` "
        "returns the first result with status 200 and creates nothing."
    ),
    responses={
        200: {"description": "Replay of an earlier commit", "model": CommitOut},
        **_COMMIT_ERRORS,
    },
)
async def commit_import(
    body: CommitIn, access: Member, session: Session, today: Today, response: Response
) -> CommitOut:
    if not await service.already_committed(session, access.space_id, body.import_id):
        body = await report_builder.name_unmatched_categories(session, access.space_id, body)
    out, replayed = await service.commit(
        session, space_id=access.space_id, actor=access.user_id, body=body, today=today
    )
    if replayed:
        response.status_code = 200
    return out


# Declared size cap for the whole request (file plus multipart envelope), checked before the
# body is read; uvicorn never delivers more bytes than Content-Length declares. Staying under
# 1 MiB means Starlette never spools the body to a temp file, so the CSV stays in memory only.
# The cap is the file limit plus 10 KB of multipart envelope (boundaries, headers, the consent
# field), so the whole request stays near 100 KB.
MAX_REQUEST_BYTES = MAX_BYTES + 10_000
_ANALYZE_PATH = re.compile(r"^/api/v1/spaces/[^/]+/imports/analyze$")


class UploadSizeLimitMiddleware:
    """Rejects an oversized or length-less analyse upload before Starlette spools it."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] == "http"
            and scope["method"] == "POST"
            and _ANALYZE_PATH.match(scope["path"])
        ):
            raw = dict(scope["headers"]).get(b"content-length")
            problem: tuple[int, str, str] | None = None
            if raw is None or not raw.isdigit():
                problem = (411, "length_required", "Content-Length is required.")
            elif int(raw) > MAX_REQUEST_BYTES:
                problem = (413, "file_too_large", "The file is larger than 100 KB.")
            if problem is not None:
                status, code, detail = problem
                response = problem_response(
                    status,
                    detail=detail,
                    request=Request(scope),
                    type=f"urn:hemfin:problem:{code}",
                    code=code,
                )
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)
