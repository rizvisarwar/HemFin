"""Child-process entry point for reading an `.xlsx` (HEM-033).

Run as `python -I -B -m hemfin.modules.analysis_report.sandbox`. The parent writes the workbook
bytes to stdin and reads one JSON line from stdout. This module imports only the standard
library and `xlsx_reader` (openpyxl): not the web framework, not the app settings, so the child
never loads a secret. The parent also starts it with an empty environment.

Where the OS supports it (Linux, macOS) the child limits itself before it reads anything:
address space, CPU time, file size (it cannot write files), open files and core dumps. On
Windows `resource` does not exist; there the parent's wall-clock timeout and kill are the
only hard limits.
"""

import json
import sys

MAX_INPUT_BYTES = (
    100_000  # the upload cap (imports.parsing.MAX_BYTES); this module stays stdlib-only
)
MEMORY_LIMIT_BYTES = 400 * 1024 * 1024
CPU_LIMIT_SECONDS = 8
OPEN_FILES_LIMIT = 64
EXIT_REFUSED = 0
EXIT_CRASH = 3


def apply_limits() -> bool:
    """Set the resource limits. Returns False where the platform has none."""
    try:
        import resource
    except ImportError:  # Windows
        return False
    limits = {
        "RLIMIT_AS": MEMORY_LIMIT_BYTES,
        "RLIMIT_CPU": CPU_LIMIT_SECONDS,
        "RLIMIT_FSIZE": 0,
        "RLIMIT_CORE": 0,
        "RLIMIT_NOFILE": OPEN_FILES_LIMIT,
    }
    for name, value in limits.items():
        which = getattr(resource, name, None)
        if which is not None:
            resource.setrlimit(which, (value, value))  # type: ignore[attr-defined,unused-ignore]
    return True


def main() -> int:
    apply_limits()
    from hemfin.modules.analysis_report import xlsx_reader

    data = sys.stdin.buffer.read(MAX_INPUT_BYTES + 1)
    if len(data) > MAX_INPUT_BYTES:
        return EXIT_CRASH
    try:
        text, warnings = xlsx_reader.read(data)
        reply: dict[str, object] = {"ok": True, "csv": text, "warnings": warnings}
    except xlsx_reader.Refused as exc:
        reply = {"ok": False, "code": exc.code, "detail": exc.detail}
    except BaseException:  # MemoryError and anything unexpected: the parent says "too complex"
        return EXIT_CRASH
    sys.stdout.buffer.write(json.dumps(reply, ensure_ascii=True).encode("ascii"))
    sys.stdout.buffer.flush()
    return EXIT_REFUSED


if __name__ == "__main__":
    sys.exit(main())
