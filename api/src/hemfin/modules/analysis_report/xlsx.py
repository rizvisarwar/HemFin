"""Content sniffing and the sandboxed `.xlsx` read for the analysis report (HEM-033).

The type is decided from the bytes, never the file name or the declared content type. The
workbook is then read by `xlsx_reader` in a CHILD PROCESS (`sandbox.py`): started per request
with `python -I -B`, an empty environment (no secrets), the workbook on stdin, and a hard
wall-clock timeout after which the child is killed. Whatever the reader does, a crash, a
timeout, a memory error or a reply that is not what we expect is a refusal (422 `too_complex`),
and the parent gets back nothing but size-capped CSV text or an error code.
"""

import asyncio
import io
import json
import os
import subprocess
import sys
import tempfile
import zipfile

from hemfin.core.errors import CodedHTTPException
from hemfin.modules.analysis_report import xlsx_reader as reader
from hemfin.modules.imports.parsing import unreadable

UNSUPPORTED_DETAIL = "CSV and Excel files are supported for now."

SANDBOX_TIMEOUT_SECONDS = 6.0
MAX_REPLY_BYTES = 8 * 1024 * 1024

_OLE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
_ZIP = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")
_OTHER_BINARY = (b"%PDF", b"\x89PNG", b"GIF8", b"\xff\xd8\xff", b"\x1f\x8b", b"Rar!", b"7z\xbc\xaf")

CHILD_COMMAND = [
    sys.executable,
    "-I",
    "-B",
    "-m",
    "hemfin.modules.analysis_report.sandbox",
]


def unsupported_format() -> CodedHTTPException:
    return CodedHTTPException(
        422, "unsupported_format", UNSUPPORTED_DETAIL, title="This file type is not supported"
    )


def _excel_error(detail: str) -> CodedHTTPException:
    return unreadable("unreadable_excel", detail)


def sniff(data: bytes) -> str:
    """ "xlsx" or "csv" from the content. Raises 422 for anything that is neither."""
    head = data[:16]
    if head.startswith(_OTHER_BINARY):
        raise unsupported_format()
    if head.startswith(_OLE):
        # An encrypted .xlsx is an OLE container holding an "EncryptedPackage" stream.
        if "EncryptedPackage".encode("utf-16-le") in data:
            raise _excel_error("The Excel file is password protected.")
        raise unsupported_format()  # .xls, .doc and similar
    if head.startswith(_ZIP):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                names = set(zf.namelist())
        except (zipfile.BadZipFile, ValueError, NotImplementedError):
            raise _excel_error("The Excel file could not be opened.") from None
        if "[Content_Types].xml" in names and "xl/workbook.xml" in names:
            return "xlsx"
        raise unsupported_format()  # .docx, .pptx, .zip, ...
    return "csv"


# ---- reading ----


def _refusal(code: str, detail: str) -> CodedHTTPException:
    return unreadable(code, detail)


def _too_complex() -> CodedHTTPException:
    return _refusal("too_complex", "The Excel file is too complex to read.")


def read_in_process(data: bytes) -> tuple[str, list[str]]:
    """The reader without the sandbox (unit tests and measurements only)."""
    try:
        return reader.read(data)
    except reader.Refused as exc:
        raise _refusal(exc.code, exc.detail) from None


def _child_env() -> dict[str, str]:
    """An empty environment. Windows needs SYSTEMROOT for Python to start."""
    env: dict[str, str] = {}
    if os.name == "nt" and "SYSTEMROOT" in os.environ:
        env["SYSTEMROOT"] = os.environ["SYSTEMROOT"]
    return env


def run_sandboxed(
    data: bytes,
    *,
    timeout: float | None = None,
    command: list[str] | None = None,
) -> tuple[str, list[str]]:
    """Read `data` in a child process. Blocking: call it with `asyncio.to_thread`."""
    try:
        proc = subprocess.run(  # fixed argv, no shell, bytes on stdin only
            command or CHILD_COMMAND,
            input=data,
            capture_output=True,
            timeout=timeout or SANDBOX_TIMEOUT_SECONDS,
            env=_child_env(),
            cwd=tempfile.gettempdir(),
            check=False,
        )
    except subprocess.TimeoutExpired:  # run() has already killed the child
        raise _too_complex() from None
    except OSError:
        raise _too_complex() from None
    if proc.returncode != 0 or not proc.stdout or len(proc.stdout) > MAX_REPLY_BYTES:
        raise _too_complex()
    try:
        reply = json.loads(proc.stdout)
        if reply.get("ok") is True:
            text, warnings = reply["csv"], reply["warnings"]
            if isinstance(text, str) and isinstance(warnings, list):
                return text, [str(w) for w in warnings]
        elif reply.get("ok") is False:
            return_code, detail = str(reply["code"]), str(reply["detail"])
            raise _refusal(return_code, detail)
    except (ValueError, KeyError, AttributeError, TypeError):
        pass
    raise _too_complex()


def xlsx_to_csv(data: bytes) -> tuple[str, list[str]]:
    """The first visible sheet with data as CSV text, plus warning codes (sandboxed)."""
    return run_sandboxed(data)


async def xlsx_to_csv_async(data: bytes) -> tuple[str, list[str]]:
    """Same, without blocking the event loop while the child runs."""
    return await asyncio.to_thread(run_sandboxed, data)
