"""Per-IP and per-session rate limiting backed by Valkey (with in-memory test fallback)."""

from __future__ import annotations

import threading
import time

import redis
from fastapi import Request, status

from app.core.config import Settings
from app.core.errors import AppError

_MEMORY_BUCKETS: dict[str, tuple[int, float]] = {}
_MEMORY_LOCK = threading.Lock()


def client_ip_from_request(request: Request) -> str:
    """Extract client IP safely (uses direct socket host by default)."""
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def enforce_rate_limit(
    *,
    scope: str,
    identifier: str,
    limit: int,
    window_seconds: int,
    settings: Settings,
) -> None:
    """Enforce a fixed-window rate limit in Valkey (or in-memory during unit tests)."""
    key = f"ff:rl:{scope}:{identifier}"
    if settings.app_env == "test":
        now = time.monotonic()
        with _MEMORY_LOCK:
            count, reset_at = _MEMORY_BUCKETS.get(key, (0, now + window_seconds))
            if now >= reset_at:
                count = 0
                reset_at = now + window_seconds
            count += 1
            _MEMORY_BUCKETS[key] = (count, reset_at)
            if count > limit:
                raise AppError(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    error_code="RATE_LIMIT_EXCEEDED",
                    message="Too many requests. Please wait a moment and try again.",
                )
        return

    client = redis.Redis.from_url(settings.redis_url, socket_connect_timeout=2, socket_timeout=2)
    try:
        pipe = client.pipeline()
        pipe.incr(key, 1)
        pipe.ttl(key)
        count_raw, ttl_raw = pipe.execute()
        count_val = int(count_raw)
        if int(ttl_raw) < 0:
            client.expire(key, window_seconds)
        if count_val > limit:
            raise AppError(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                error_code="RATE_LIMIT_EXCEEDED",
                message="Too many requests. Please wait a moment and try again.",
            )
    finally:
        client.close()


def clear_test_rate_limits() -> None:
    """Reset in-memory test rate-limit buckets between unit tests."""
    with _MEMORY_LOCK:
        _MEMORY_BUCKETS.clear()
