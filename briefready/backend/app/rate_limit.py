from collections import deque
from threading import Lock
from time import monotonic

from backend.app.errors import APIError


class RateLimiter:
    """Thread-safe sliding-window rate limiter."""

    def __init__(
        self,
        max_requests: int,
        window_seconds: int,
    ):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.requests: dict[str, deque[float]] = {}
        self.lock = Lock()

    def check(self, key: str) -> None:
        now = monotonic()

        with self.lock:
            cutoff = now - self.window_seconds

            # Remove expired requests and inactive keys.
            for existing_key, timestamps in list(
                self.requests.items()
            ):
                while timestamps and timestamps[0] <= cutoff:
                    timestamps.popleft()

                if not timestamps:
                    del self.requests[existing_key]

            timestamps = self.requests.setdefault(
                key, deque()
            )

            if len(timestamps) >= self.max_requests:
                raise APIError(
                    status_code=429,
                    code="RATE_LIMITED",
                    message=(
                        "Too many analysis requests. "
                        "Please try again shortly."
                    ),
                )

            timestamps.append(now)


analysis_rate_limiter = RateLimiter(
    max_requests=5,
    window_seconds=60,
)