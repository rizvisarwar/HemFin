"""Content sniffing and the sandboxed `.xlsx` read for the analysis report (HEM-033).

The type is decided from the bytes, never the file name or the declared content type. The
workbook is then read by `xlsx_reader` in a CHILD PROCESS (`sandbox.py`): started per request
with `python -I -B`, an empty environment (no secrets), the workbook on stdin, and a hard
wall-clock timeout after which the child is killed. Whatever the reader does, a crash, a
timeout, a memory error or a reply that is not what we expect is a refusal (422 `too_complex`),
and the parent gets back nothing but size-capped CSV text or an error code.
"""

import asyncio
import contextlib
import io
import json
import os
import signal
import subprocess
import sys
import tempfile
import threading
import zipfile

from hemfin.core.errors import CodedHTTPException
from hemfin.modules.analysis_report import xlsx_reader as reader
from hemfin.modules.imports.parsing import unreadable

UNSUPPORTED_DETAIL = "CSV and Excel files are supported for now."

# Wall-clock budget for one child. The child also stops itself: its reader gives up after 5 s
# and on POSIX RLIMIT_CPU ends it after 8 s of CPU time. CPU time never exceeds wall time, so
# the CPU limit only matters for a child that spins; the 10 s wall timeout is the hard bound on
# everything else (a stuck or slow child, a loaded host) and includes about 0.5 s of start-up.
SANDBOX_TIMEOUT_SECONDS = 10.0
# The reply is JSON of at most MAX_CHARS (900,000) characters, each at most 6 bytes when escaped
# (\uXXXX), plus separators and the envelope. Anything longer is not our child talking.
MAX_REPLY_BYTES = 7 * 1024 * 1024
READ_CHUNK = 64 * 1024
# At most this many children at once; others wait a few seconds, then get 503.
MAX_CHILDREN = 2
QUEUE_WAIT_SECONDS = 3.0
RETRY_AFTER_SECONDS = 5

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

_children = threading.BoundedSemaphore(MAX_CHILDREN)


def _refusal(code: str, detail: str) -> CodedHTTPException:
    return unreadable(code, detail)


def _too_complex() -> CodedHTTPException:
    return _refusal("too_complex", "The Excel file is too complex to read.")


def _busy() -> CodedHTTPException:
    return CodedHTTPException(
        503,
        "service_busy",
        "Excel files are being processed right now. Try again in a few seconds.",
        headers={"Retry-After": str(RETRY_AFTER_SECONDS)},
    )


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


def _kill_tree(proc: subprocess.Popen[bytes]) -> None:
    """Kill the child and everything it started. Safe to call twice."""
    if os.name == "nt":
        subprocess.run(  # best effort; /T walks the child's process tree
            ["taskkill", "/T", "/F", "/PID", str(proc.pid)],
            capture_output=True,
            check=False,
            timeout=5,
        )
    else:
        # The child leads its own session and process group (start_new_session=True).
        with contextlib.suppress(ProcessLookupError, PermissionError):
            os.killpg(proc.pid, signal.SIGKILL)  # type: ignore[attr-defined,unused-ignore]
    with contextlib.suppress(OSError):
        proc.kill()


def _popen(command: list[str]) -> subprocess.Popen[bytes]:
    flags = subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0  # type: ignore[attr-defined,unused-ignore]
    return subprocess.Popen(
        command,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,  # never read, so it can neither grow nor block the child
        env=_child_env(),
        cwd=tempfile.gettempdir(),
        creationflags=flags,
        start_new_session=os.name != "nt",
        close_fds=True,
    )


def run_sandboxed(
    data: bytes,
    *,
    timeout: float | None = None,
    command: list[str] | None = None,
) -> tuple[str, list[str]]:
    """Read `data` in a child process. Blocking: call it with `asyncio.to_thread`.

    The parent never holds more than `MAX_REPLY_BYTES` of the child's output: stdout is read in
    chunks and the whole process tree is killed the moment the cap is passed or the timeout
    ends. The wait never goes through `communicate()`, so a grandchild that keeps a pipe open
    cannot hold this call past the timeout."""
    if not _children.acquire(timeout=QUEUE_WAIT_SECONDS):
        raise _busy()
    try:
        return _run(data, timeout or SANDBOX_TIMEOUT_SECONDS, command or CHILD_COMMAND)
    finally:
        _children.release()


def _run(data: bytes, timeout: float, command: list[str]) -> tuple[str, list[str]]:
    try:
        proc = _popen(command)
    except OSError:
        raise _too_complex() from None
    assert proc.stdin is not None and proc.stdout is not None
    stdin, stdout = proc.stdin, proc.stdout
    out = bytearray()
    flooded = threading.Event()

    def feed() -> None:
        try:
            stdin.write(data)
        except OSError:  # the child exited or was killed before reading everything
            pass
        finally:
            with contextlib.suppress(OSError):
                stdin.close()

    def drain() -> None:
        try:
            while chunk := stdout.read(READ_CHUNK):
                out.extend(chunk)
                if len(out) > MAX_REPLY_BYTES:
                    flooded.set()
                    _kill_tree(proc)
                    return
        except (OSError, ValueError):
            return

    threads = [
        threading.Thread(target=feed, daemon=True),
        threading.Thread(target=drain, daemon=True),
    ]
    for t in threads:
        t.start()
    try:
        proc.wait(timeout=timeout)
        threads[1].join(timeout=2.0)  # the pipe closes when the child (and heirs) are gone
        timed_out = threads[1].is_alive()
    except subprocess.TimeoutExpired:
        timed_out = True
    finally:
        _kill_tree(proc)  # also reaps anything the child left behind
        with contextlib.suppress(subprocess.TimeoutExpired):
            proc.wait(timeout=5)
    for t in threads:
        t.join(timeout=1.0)
    if timed_out or flooded.is_set() or proc.returncode != 0 or not out:
        raise _too_complex()
    return _parse_reply(bytes(out))


def _parse_reply(raw: bytes) -> tuple[str, list[str]]:
    try:
        reply = json.loads(raw)
        if reply.get("ok") is True:
            text, warnings = reply["csv"], reply["warnings"]
            if isinstance(text, str) and isinstance(warnings, list):
                return text, [str(w) for w in warnings]
        elif reply.get("ok") is False:
            code, detail = str(reply["code"]), str(reply["detail"])
            raise _refusal(code, detail)
    except (ValueError, KeyError, AttributeError, TypeError):
        pass
    raise _too_complex()


def xlsx_to_csv(data: bytes) -> tuple[str, list[str]]:
    """The first visible sheet with data as CSV text, plus warning codes (sandboxed)."""
    return run_sandboxed(data)


async def xlsx_to_csv_async(data: bytes) -> tuple[str, list[str]]:
    """Same, without blocking the event loop while the child runs."""
    return await asyncio.to_thread(run_sandboxed, data)
