"""The sandbox runner (HEM-033 round 5): a capped read of the child's output, the whole process
tree killed on timeout or flood, a cap on concurrent children, and 503 when they are busy.
The commands below are fake children (`python -c ...`); no workbook is needed."""

import os
import subprocess
import sys
import threading
import time
import tracemalloc
from datetime import date
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi import FastAPI

from authkit import TestKey
from hemfin.core.config import Settings, get_settings
from hemfin.core.errors import CodedHTTPException
from hemfin.modules.analysis_report import xlsx
from hemfin.modules.contracts.router import get_today
from hemfin.modules.imports.analyzer import get_analyzer_provider
from hemfin.modules.imports.ratelimit import get_limiter
from importkit import FakeAnalyzer
from test_analysis_report_db import XLSX_LAYOUT, report_categoriser
from test_analysis_xlsx import GOOD, workbook
from test_expenses_income_db import _household, _user
from test_import_db import post_file


def child(code: str) -> list[str]:
    return [sys.executable, "-I", "-B", "-c", code]


def run_traced(command: list[str], timeout: float) -> tuple[Any, float, int]:
    """(result or exception, elapsed seconds, peak traced bytes) of one sandboxed run."""
    tracemalloc.start()
    started = time.monotonic()
    try:
        try:
            result: Any = xlsx.run_sandboxed(b"x", timeout=timeout, command=command)
        except CodedHTTPException as exc:
            result = exc
        elapsed = time.monotonic() - started
        _, peak = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()
    return result, elapsed, peak


# ---- the parent never holds more than the cap ----

FLOOD_STDOUT = "import sys\nb=b'x'*(1<<20)\nfor _ in range(300): sys.stdout.buffer.write(b)"
FLOOD_STDERR = (
    "import sys, json\n"
    "b = b'e' * (1 << 20)\n"
    "for _ in range(300): sys.stderr.buffer.write(b)\n"
    "sys.stdout.write(json.dumps({'ok': True, 'csv': 'a,b', 'warnings': []}))\n"
)


FLOOD_STDERR_THEN_EXIT_1 = (
    "import sys\n"
    "b = b'e' * (1 << 20)\n"
    "for _ in range(300): sys.stderr.buffer.write(b)\n"
    "sys.exit(1)\n"
)


def test_a_child_flooding_stdout_is_cut_off_and_the_parent_stays_flat() -> None:
    result, elapsed, peak = run_traced(child(FLOOD_STDOUT), timeout=30)
    assert isinstance(result, CodedHTTPException) and result.code == "too_complex"
    assert elapsed < 5.0
    # The cap is 7 MiB; allow the buffer's growth step and the chunk in flight.
    assert peak < 25 * 1024 * 1024, f"parent traced peak {peak / 1e6:.1f} MB"


def test_a_child_flooding_stderr_cannot_block_or_grow_the_parent() -> None:
    result, elapsed, peak = run_traced(child(FLOOD_STDERR), timeout=30)
    assert result == ("a,b", [])  # stderr is discarded; the reply still arrives
    assert elapsed < 8.0
    assert peak < 5 * 1024 * 1024
    result, elapsed, peak = run_traced(child(FLOOD_STDERR_THEN_EXIT_1), timeout=30)
    assert isinstance(result, CodedHTTPException) and result.code == "too_complex"
    assert peak < 5 * 1024 * 1024


# ---- the whole process tree ----


def pid_alive(pid: int) -> bool:
    if os.name == "nt":
        out = subprocess.run(
            ["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True, check=False
        ).stdout
        return str(pid) in out
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def wait_gone(pid: int, seconds: float = 5.0) -> bool:
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if not pid_alive(pid):
            return True
        time.sleep(0.1)
    return not pid_alive(pid)


def grandchild_code(pidfile: Path, then: str) -> str:
    return (
        "import subprocess, sys, time\n"
        "p = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])\n"
        f"open({str(pidfile)!r}, 'w').write(str(p.pid))\n"
        f"{then}\n"
    )


def read_pid(pidfile: Path) -> int:
    end = time.monotonic() + 3
    while time.monotonic() < end and not (pidfile.exists() and pidfile.read_text()):
        time.sleep(0.05)
    return int(pidfile.read_text())


def test_timeout_kills_the_grandchild_too_and_returns_promptly(tmp_path: Path) -> None:
    pidfile = tmp_path / "pid"
    started = time.monotonic()
    with pytest.raises(CodedHTTPException) as exc:
        xlsx.run_sandboxed(
            b"x", timeout=1.5, command=child(grandchild_code(pidfile, "time.sleep(60)"))
        )
    elapsed = time.monotonic() - started
    assert exc.value.code == "too_complex"
    assert elapsed < 1.5 + 3.0, f"returned after {elapsed:.1f}s"
    assert wait_gone(read_pid(pidfile)), "the grandchild outlived the timeout"


@pytest.mark.skipif(os.name == "nt", reason="orphans are only reachable by process group on POSIX")
def test_a_grandchild_left_behind_by_a_child_that_exits_is_killed(tmp_path: Path) -> None:
    pidfile = tmp_path / "pid"
    reply = "sys.stdout.write('{}'); sys.stdout.flush()"
    with pytest.raises(CodedHTTPException):
        xlsx.run_sandboxed(b"x", timeout=3.0, command=child(grandchild_code(pidfile, reply)))
    assert wait_gone(read_pid(pidfile))


# ---- concurrency cap ----


def test_extra_children_wait_a_moment_then_get_503(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(xlsx, "_children", threading.BoundedSemaphore(1))
    monkeypatch.setattr(xlsx, "QUEUE_WAIT_SECONDS", 0.3)
    holder = threading.Thread(
        target=lambda: pytest.raises(
            CodedHTTPException,
            xlsx.run_sandboxed,
            b"x",
            timeout=2.0,
            command=child("import time; time.sleep(60)"),
        )
    )
    holder.start()
    time.sleep(0.5)  # the first child holds the only slot
    started = time.monotonic()
    with pytest.raises(CodedHTTPException) as exc:
        xlsx.run_sandboxed(b"x")
    assert time.monotonic() - started < 1.5
    assert (exc.value.status_code, exc.value.code) == (503, "service_busy")
    assert exc.value.headers is not None and int(exc.value.headers["Retry-After"]) > 0
    holder.join()
    # The slot is free again afterwards (the semaphore was released).
    text, _ = xlsx.run_sandboxed(b"x", command=child(FLOOD_STDERR))
    assert text == "a,b"


def test_a_failed_start_still_releases_the_slot(monkeypatch: pytest.MonkeyPatch) -> None:
    sem = threading.BoundedSemaphore(1)
    monkeypatch.setattr(xlsx, "_children", sem)
    with pytest.raises(CodedHTTPException):
        xlsx.run_sandboxed(b"x", command=["/definitely/not/a/program"])
    assert sem.acquire(blocking=False)
    sem.release()


@pytest.fixture
def fake(authed_app: FastAPI) -> FakeAnalyzer:
    f = FakeAnalyzer(layouts=[XLSX_LAYOUT], categoriser=report_categoriser)
    authed_app.dependency_overrides[get_analyzer_provider] = lambda: lambda: f
    authed_app.dependency_overrides[get_today] = lambda: date(2040, 6, 15)
    authed_app.dependency_overrides[get_settings] = lambda: Settings(  # type: ignore[call-arg]
        _env_file=None, IMPORT_RATE_LIMIT_PER_HOUR=1000
    )
    get_limiter().reset()
    return f


@pytest.mark.db
async def test_busy_sandbox_is_503_service_busy_with_retry_after_over_http(
    aclient: httpx.AsyncClient, key: TestKey, fake: FakeAnalyzer, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    sem = threading.BoundedSemaphore(1)
    monkeypatch.setattr(xlsx, "_children", sem)
    monkeypatch.setattr(xlsx, "QUEUE_WAIT_SECONDS", 0.2)
    sem.acquire()  # every slot is taken
    started = time.monotonic()
    r = await post_file(aclient, h, space, workbook(GOOD))
    assert time.monotonic() - started < 3.0
    assert r.status_code == 503 and r.json()["code"] == "service_busy"
    assert int(r.headers["retry-after"]) > 0
    assert fake.layout_calls == []
    sem.release()
    assert (await post_file(aclient, h, space, workbook(GOOD))).status_code == 200


@pytest.mark.db
async def test_a_busy_503_does_not_use_up_an_analysis_but_a_parsed_refusal_does(
    aclient: httpx.AsyncClient,
    key: TestKey,
    fake: FakeAnalyzer,
    authed_app: FastAPI,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    authed_app.dependency_overrides[get_settings] = lambda: Settings(  # type: ignore[call-arg]
        _env_file=None, IMPORT_RATE_LIMIT_PER_HOUR=2
    )
    _, h = await _user(aclient, key)
    space = await _household(aclient, h)
    sem = threading.BoundedSemaphore(1)
    monkeypatch.setattr(xlsx, "_children", sem)
    monkeypatch.setattr(xlsx, "QUEUE_WAIT_SECONDS", 0.1)
    sem.acquire()
    for _ in range(4):  # more refusals for capacity than the hourly limit allows
        assert (await post_file(aclient, h, space, workbook(GOOD))).status_code == 503
    sem.release()
    # The two analyses of the hour are still there.
    assert (await post_file(aclient, h, space, workbook(GOOD))).status_code == 200
    assert (await post_file(aclient, h, space, workbook(GOOD))).status_code == 200
    r = await post_file(aclient, h, space, workbook(GOOD))
    assert r.status_code == 429 and r.json()["code"] == "rate_limited"

    # A hostile file that was actually parsed and refused keeps counting.
    get_limiter().reset()
    hostile = b"PK\x03\x04" + b"\x00" * 40
    for _ in range(2):
        assert (await post_file(aclient, h, space, hostile)).status_code == 422
    assert (await post_file(aclient, h, space, workbook(GOOD))).status_code == 429
