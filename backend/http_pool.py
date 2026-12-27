"""Shared HTTP connection pooling and Circuit Breaker for external APIs.

Prevents any slow or down third-party upstream (KLIPY, Stipop, Tenor, iTunes,
lrclib, Deezer, Gemini, Cloudinary, Supabase Auth) from hanging Aurora workers.
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Any, Optional

import httpx

log = logging.getLogger("lokachat.http_pool")

DEFAULT_TIMEOUT = httpx.Timeout(6.5, connect=4.0, read=6.5, write=6.5)
DEFAULT_LIMITS = httpx.Limits(max_keepalive_connections=40, max_connections=120, keepalive_expiry=30.0)

_CLIENT_LOCK = threading.Lock()
_SYNC_CLIENT: Optional[httpx.Client] = None
_ASYNC_CLIENT: Optional[httpx.AsyncClient] = None


def get_sync_client() -> httpx.Client:
    global _SYNC_CLIENT
    if _SYNC_CLIENT is None or _SYNC_CLIENT.is_closed:
        with _CLIENT_LOCK:
            if _SYNC_CLIENT is None or _SYNC_CLIENT.is_closed:
                _SYNC_CLIENT = httpx.Client(timeout=DEFAULT_TIMEOUT, limits=DEFAULT_LIMITS, follow_redirects=False)
    return _SYNC_CLIENT


def get_async_client() -> httpx.AsyncClient:
    global _ASYNC_CLIENT
    if _ASYNC_CLIENT is None or _ASYNC_CLIENT.is_closed:
        with _CLIENT_LOCK:
            if _ASYNC_CLIENT is None or _ASYNC_CLIENT.is_closed:
                _ASYNC_CLIENT = httpx.AsyncClient(timeout=DEFAULT_TIMEOUT, limits=DEFAULT_LIMITS, follow_redirects=False)
    return _ASYNC_CLIENT


async def close_clients() -> None:
    global _SYNC_CLIENT, _ASYNC_CLIENT
    if _ASYNC_CLIENT is not None and not _ASYNC_CLIENT.is_closed:
        try:
            await _ASYNC_CLIENT.aclose()
        except Exception:
            pass
        _ASYNC_CLIENT = None
    if _SYNC_CLIENT is not None and not _SYNC_CLIENT.is_closed:
        try:
            _SYNC_CLIENT.close()
        except Exception:
            pass
        _SYNC_CLIENT = None


class CircuitOpenError(RuntimeError):
    """Raised when an upstream's circuit breaker is open."""


class CircuitBreaker:
    """Thread-safe 3-state circuit breaker (closed -> open -> half-open)."""

    def __init__(self, name: str, failure_threshold: int = 5, recovery_timeout: float = 30.0) -> None:
        self.name = name
        self.failure_threshold = max(2, int(failure_threshold))
        self.recovery_timeout = max(5.0, float(recovery_timeout))
        self._failures = 0
        self._opened_at: Optional[float] = None
        self._half_open_in_flight = False
        self._lock = threading.Lock()

    def allow(self) -> bool:
        now = time.monotonic()
        with self._lock:
            if self._opened_at is None:
                return True
            if (now - self._opened_at) >= self.recovery_timeout:
                if not self._half_open_in_flight:
                    self._half_open_in_flight = True
                    return True
                return False
            return False

    def record_success(self) -> None:
        with self._lock:
            self._failures = 0
            self._opened_at = None
            self._half_open_in_flight = False

    def record_failure(self) -> None:
        with self._lock:
            self._half_open_in_flight = False
            self._failures += 1
            if self._failures >= self.failure_threshold:
                if self._opened_at is None:
                    log.warning("Circuit breaker OPENED for %s after %d failures", self.name, self._failures)
                self._opened_at = time.monotonic()

    def state(self) -> dict[str, Any]:
        now = time.monotonic()
        with self._lock:
            if self._opened_at is None:
                return {"state": "closed", "failures": self._failures}
            elapsed = now - self._opened_at
            if elapsed >= self.recovery_timeout:
                return {"state": "half_open", "failures": self._failures}
            return {
                "state": "open",
                "failures": self._failures,
                "retry_in_sec": round(self.recovery_timeout - elapsed, 1),
            }


_BREAKERS: dict[str, CircuitBreaker] = {}
_BREAKERS_LOCK = threading.Lock()


def breaker(name: str, failure_threshold: int = 5, recovery_timeout: float = 30.0) -> CircuitBreaker:
    with _BREAKERS_LOCK:
        cb = _BREAKERS.get(name)
        if cb is None:
            cb = CircuitBreaker(name, failure_threshold=failure_threshold, recovery_timeout=recovery_timeout)
            _BREAKERS[name] = cb
        return cb


def all_breaker_states() -> dict[str, dict[str, Any]]:
    with _BREAKERS_LOCK:
        return {name: cb.state() for name, cb in _BREAKERS.items()}


def safe_sync_request(
    service: str,
    method: str,
    url: str,
    *,
    timeout: float = 6.0,
    **kwargs: Any,
) -> httpx.Response:
    """Pooled sync HTTP call guarded by CircuitBreaker and strict timeout (5-8s)."""
    cb = breaker(service)
    if not cb.allow():
        raise CircuitOpenError(f"{service} circuit is open")
    clamped = min(max(float(timeout), 1.0), 8.0) if timeout <= 8.0 else float(timeout)
    try:
        res = get_sync_client().request(method, url, timeout=clamped, **kwargs)
        if res.status_code >= 500:
            cb.record_failure()
        else:
            cb.record_success()
        return res
    except httpx.HTTPError:
        cb.record_failure()
        raise


async def safe_async_request(
    service: str,
    method: str,
    url: str,
    *,
    timeout: float = 6.5,
    **kwargs: Any,
) -> httpx.Response:
    """Pooled async HTTP call guarded by CircuitBreaker and strict timeout."""
    cb = breaker(service)
    if not cb.allow():
        raise CircuitOpenError(f"{service} circuit is open")
    try:
        res = await get_async_client().request(method, url, timeout=timeout, **kwargs)
        if res.status_code >= 500:
            cb.record_failure()
        else:
            cb.record_success()
        return res
    except httpx.HTTPError:
        cb.record_failure()
        raise
