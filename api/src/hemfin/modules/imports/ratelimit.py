"""A small in-memory rolling-window limiter for analyses (per user and per space).

State lives in this process only. That is enough for the single free-tier Render instance; with
several instances the limit would be per instance, so move it to the database or a cache then.
"""

import contextlib
import math
import time
from collections import defaultdict, deque
from collections.abc import Callable
from uuid import UUID

WINDOW_SECONDS = 3600.0


class AnalysisLimiter:
    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._hits: dict[tuple[str, UUID], deque[float]] = defaultdict(deque)

    def _prune(self, key: tuple[str, UUID], now: float) -> deque[float]:
        q = self._hits[key]
        while q and now - q[0] >= WINDOW_SECONDS:
            q.popleft()
        return q

    def retry_after(self, user_id: UUID, space_id: UUID, limit: int) -> int:
        """Seconds until an analysis is allowed again; 0 if one is allowed now."""
        now = self._clock()
        wait = 0.0
        for key in (("user", user_id), ("space", space_id)):
            q = self._prune(key, now)
            if len(q) >= limit:
                wait = max(wait, WINDOW_SECONDS - (now - q[-limit]))
        return math.ceil(wait)

    def record(self, user_id: UUID, space_id: UUID) -> float:
        """Count one analysis. Returns its timestamp, so `refund` can take back exactly it."""
        now = self._clock()
        for key in (("user", user_id), ("space", space_id)):
            self._prune(key, now).append(now)
        return now

    def refund(self, user_id: UUID, space_id: UUID, stamp: float) -> None:
        """Take back one recorded analysis (the request was refused before doing any work)."""
        for key in (("user", user_id), ("space", space_id)):
            with contextlib.suppress(ValueError):
                self._hits[key].remove(stamp)

    def reset(self) -> None:
        self._hits.clear()


_limiter = AnalysisLimiter()


def get_limiter() -> AnalysisLimiter:
    return _limiter
