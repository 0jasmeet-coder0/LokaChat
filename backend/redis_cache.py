"""Dual-Engine Redis & In-Memory Cache Layer for Aurora / LokaChat.

Supports three backends automatically, selected in order:
1. Upstash Redis REST API (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`)
2. Standard Redis TCP (`REDIS_URL`)
3. Zero-config thread-safe in-memory TTL + LRU fallback (when env vars are unset or unreachable)

Provides:
- JSON/string get, set, setnx, mget, delete, delete_prefix
- Atomic INCR / DECR counters + presence heartbeats
- Distributed sliding-window rate limiting (ZSET on Redis, deque on RAM)
- Single-use OTP storage (TTL = 300s, atomic delete on first use) & 2FA replay locks
- Idempotency-Key response caching (TTL = 600s)
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import threading
import time
from collections import OrderedDict, deque
from typing import Any, Optional

log = logging.getLogger("lokachat.redis")

try:
    import httpx
except ImportError:  # pragma: no cover
    httpx = None

try:
    import redis as redis_lib
except ImportError:  # pragma: no cover
    redis_lib = None


# ---------------------------------------------------------------------------
# Thread-safe In-Memory TTL + LRU Fallback Engine
# ---------------------------------------------------------------------------
class _MemoryStore:
    """Bounded thread-safe LRU + TTL store with atomic setnx, incr, zset-like sliding window."""

    def __init__(self, max_entries: int = 16384) -> None:
        self._max = max(256, int(max_entries))
        self._kv: OrderedDict[str, tuple[Optional[float], str]] = OrderedDict()
        self._windows: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def _now(self) -> float:
        return time.time()

    def _evict_expired_locked(self, now_ts: float) -> None:
        expired = [k for k, (exp, _) in self._kv.items() if exp is not None and exp <= now_ts]
        for k in expired:
            self._kv.pop(k, None)
        while len(self._kv) > self._max:
            self._kv.popitem(last=False)

    def get(self, key: str) -> Optional[str]:
        now_ts = self._now()
        with self._lock:
            item = self._kv.get(key)
            if item is None:
                return None
            exp, val = item
            if exp is not None and exp <= now_ts:
                self._kv.pop(key, None)
                return None
            self._kv.move_to_end(key)
            return val

    def mget(self, keys: list[str]) -> list[Optional[str]]:
        if not keys:
            return []
        now_ts = self._now()
        out: list[Optional[str]] = []
        with self._lock:
            for k in keys:
                item = self._kv.get(k)
                if item is None:
                    out.append(None)
                    continue
                exp, val = item
                if exp is not None and exp <= now_ts:
                    self._kv.pop(k, None)
                    out.append(None)
                    continue
                self._kv.move_to_end(k)
                out.append(val)
        return out

    def set(self, key: str, value: str, ttl: Optional[int] = None) -> bool:
        now_ts = self._now()
        exp = (now_ts + ttl) if (ttl is not None and ttl > 0) else None
        with self._lock:
            self._kv[key] = (exp, str(value))
            self._kv.move_to_end(key)
            if len(self._kv) > self._max:
                self._evict_expired_locked(now_ts)
        return True

    def setnx(self, key: str, value: str, ttl: Optional[int] = None) -> bool:
        now_ts = self._now()
        exp = (now_ts + ttl) if (ttl is not None and ttl > 0) else None
        with self._lock:
            item = self._kv.get(key)
            if item is not None:
                cur_exp, _ = item
                if cur_exp is None or cur_exp > now_ts:
                    return False
                self._kv.pop(key, None)
            self._kv[key] = (exp, str(value))
            self._kv.move_to_end(key)
            if len(self._kv) > self._max:
                self._evict_expired_locked(now_ts)
        return True

    def getdel(self, key: str) -> Optional[str]:
        now_ts = self._now()
        with self._lock:
            item = self._kv.pop(key, None)
            if item is None:
                return None
            exp, val = item
            if exp is not None and exp <= now_ts:
                return None
            return val

    def delete(self, *keys: str) -> int:
        removed = 0
        with self._lock:
            for k in keys:
                if self._kv.pop(k, None) is not None:
                    removed += 1
        return removed

    def delete_prefix(self, prefix: str) -> int:
        with self._lock:
            victims = [k for k in self._kv if k.startswith(prefix)]
            for k in victims:
                self._kv.pop(k, None)
            return len(victims)

    def incr(self, key: str, amount: int = 1, ttl: Optional[int] = None) -> int:
        now_ts = self._now()
        with self._lock:
            item = self._kv.get(key)
            cur = 0
            exp: Optional[float] = (now_ts + ttl) if (ttl is not None and ttl > 0) else None
            if item is not None:
                old_exp, old_val = item
                if old_exp is None or old_exp > now_ts:
                    try:
                        cur = int(old_val)
                    except (TypeError, ValueError):
                        cur = 0
                    exp = old_exp if old_exp is not None else exp
            nxt = cur + int(amount)
            self._kv[key] = (exp, str(nxt))
            self._kv.move_to_end(key)
            if len(self._kv) > self._max:
                self._evict_expired_locked(now_ts)
            return nxt

    def sliding_window_hit(self, key: str, limit: int, window_sec: int) -> tuple[bool, int, int]:
        now_m = time.monotonic()
        with self._lock:
            if len(self._windows) > 8192:
                stale = [k for k, dq in self._windows.items() if not dq or (now_m - dq[-1]) > 3600]
                for k in stale:
                    self._windows.pop(k, None)
            dq = self._windows.get(key)
            if dq is None:
                dq = deque()
                self._windows[key] = dq
            cutoff = now_m - window_sec
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= limit:
                retry_after = max(1, int(window_sec - (now_m - dq[0])) + 1)
                return False, 0, retry_after
            dq.append(now_m)
            return True, max(0, limit - len(dq)), 0

    def clear(self) -> None:
        with self._lock:
            self._kv.clear()
            self._windows.clear()


# ---------------------------------------------------------------------------
# Upstash REST Client (pooled httpx.Client + pipeline support)
# ---------------------------------------------------------------------------
class _UpstashRest:
    def __init__(self, url: str, token: str) -> None:
        self.url = url.rstrip("/")
        self.token = token.strip()
        self._client = (
            httpx.Client(
                timeout=httpx.Timeout(2.5, connect=1.5),
                limits=httpx.Limits(max_keepalive_connections=20, max_connections=50),
                headers={"Authorization": f"Bearer {self.token}"},
            )
            if httpx is not None
            else None
        )

    def cmd(self, *parts: Any) -> Any:
        if self._client is None:
            raise RuntimeError("httpx unavailable for Upstash REST")
        res = self._client.post(self.url, json=[str(p) for p in parts])
        res.raise_for_status()
        data = res.json()
        if isinstance(data, dict) and data.get("error"):
            raise RuntimeError(f"Upstash error: {data['error']}")
        return data.get("result") if isinstance(data, dict) else data

    def pipeline(self, commands: list[list[Any]]) -> list[Any]:
        if self._client is None:
            raise RuntimeError("httpx unavailable for Upstash REST")
        payload = [[str(p) for p in c] for c in commands]
        res = self._client.post(f"{self.url}/pipeline", json=payload)
        res.raise_for_status()
        rows = res.json()
        if not isinstance(rows, list):
            raise RuntimeError("Unexpected Upstash pipeline response")
        out: list[Any] = []
        for item in rows:
            if isinstance(item, dict) and item.get("error"):
                raise RuntimeError(f"Upstash pipeline error: {item['error']}")
            out.append(item.get("result") if isinstance(item, dict) else item)
        return out


# ---------------------------------------------------------------------------
# Unified Dual-Engine Cache Facade
# ---------------------------------------------------------------------------
class DualRedisCache:
    """Upstash REST / TCP Redis with automatic thread-safe RAM TTL+LRU fallback."""

    def __init__(self) -> None:
        self._mem = _MemoryStore()
        self._upstash: Optional[_UpstashRest] = None
        self._redis: Any = None
        self._init_lock = threading.Lock()
        self._initialized = False
        self._mode = "memory"

    def _ensure_backend(self) -> None:
        if self._initialized:
            return
        with self._init_lock:
            if self._initialized:
                return
            up_url = os.getenv("UPSTASH_REDIS_REST_URL", "").strip()
            up_tok = os.getenv("UPSTASH_REDIS_REST_TOKEN", "").strip()
            redis_url = os.getenv("REDIS_URL", "").strip()
            if up_url and up_tok and httpx is not None:
                try:
                    self._upstash = _UpstashRest(up_url, up_tok)
                    self._mode = "upstash"
                except Exception:
                    log.warning("Upstash Redis init failed; falling back to RAM cache", exc_info=True)
                    self._upstash = None
                    self._mode = "memory"
            elif redis_url and redis_lib is not None:
                try:
                    self._redis = redis_lib.Redis.from_url(
                        redis_url,
                        decode_responses=True,
                        socket_timeout=1.5,
                        socket_connect_timeout=1.5,
                    )
                    self._mode = "redis"
                except Exception:
                    log.warning("Redis URL init failed; falling back to RAM cache", exc_info=True)
                    self._redis = None
                    self._mode = "memory"
            self._initialized = True

    def reset_backend(self) -> None:
        """Re-read env vars (useful in tests) and clear local memory store."""
        with self._init_lock:
            self._upstash = None
            self._redis = None
            self._mode = "memory"
            self._initialized = False
        self._mem.clear()

    def backend_mode(self) -> str:
        self._ensure_backend()
        return self._mode

    def ping(self) -> dict[str, Any]:
        self._ensure_backend()
        if self._upstash is not None:
            try:
                pong = self._upstash.cmd("PING")
                return {"ok": str(pong).upper() == "PONG", "mode": "upstash"}
            except Exception as exc:
                return {"ok": False, "mode": "upstash", "detail": type(exc).__name__}
        if self._redis is not None:
            try:
                return {"ok": bool(self._redis.ping()), "mode": "redis"}
            except Exception as exc:
                return {"ok": False, "mode": "redis", "detail": type(exc).__name__}
        return {"ok": True, "mode": "memory"}

    # -------------------------------------------------------------- basic ops
    def get(self, key: str) -> Optional[str]:
        self._ensure_backend()
        if self._upstash is not None:
            try:
                val = self._upstash.cmd("GET", key)
                return str(val) if val is not None else None
            except Exception:
                log.warning("Upstash GET failed for %s; using RAM fallback", key)
        elif self._redis is not None:
            try:
                val = self._redis.get(key)
                return str(val) if val is not None else None
            except Exception:
                log.warning("Redis GET failed for %s; using RAM fallback", key)
        return self._mem.get(key)

    def mget(self, keys: list[str]) -> list[Optional[str]]:
        if not keys:
            return []
        self._ensure_backend()
        if self._upstash is not None:
            try:
                res = self._upstash.cmd("MGET", *keys)
                if isinstance(res, list):
                    return [str(v) if v is not None else None for v in res]
            except Exception:
                log.warning("Upstash MGET failed; using RAM fallback")
        elif self._redis is not None:
            try:
                res = self._redis.mget(keys)
                return [str(v) if v is not None else None for v in res]
            except Exception:
                log.warning("Redis MGET failed; using RAM fallback")
        return self._mem.mget(keys)

    def set(self, key: str, value: str, ttl: Optional[int] = None) -> bool:
        self._ensure_backend()
        sval = str(value)
        if self._upstash is not None:
            try:
                if ttl and ttl > 0:
                    self._upstash.cmd("SET", key, sval, "EX", int(ttl))
                else:
                    self._upstash.cmd("SET", key, sval)
                self._mem.set(key, sval, ttl=ttl)
                return True
            except Exception:
                log.warning("Upstash SET failed for %s; using RAM fallback", key)
        elif self._redis is not None:
            try:
                if ttl and ttl > 0:
                    self._redis.setex(key, int(ttl), sval)
                else:
                    self._redis.set(key, sval)
                self._mem.set(key, sval, ttl=ttl)
                return True
            except Exception:
                log.warning("Redis SET failed for %s; using RAM fallback", key)
        return self._mem.set(key, sval, ttl=ttl)

    def setnx(self, key: str, value: str, ttl: Optional[int] = None) -> bool:
        self._ensure_backend()
        sval = str(value)
        if self._upstash is not None:
            try:
                if ttl and ttl > 0:
                    res = self._upstash.cmd("SET", key, sval, "EX", int(ttl), "NX")
                else:
                    res = self._upstash.cmd("SET", key, sval, "NX")
                return res in ("OK", True, 1)
            except Exception:
                log.warning("Upstash SETNX failed for %s; using RAM fallback", key)
        elif self._redis is not None:
            try:
                if ttl and ttl > 0:
                    return bool(self._redis.set(key, sval, ex=int(ttl), nx=True))
                return bool(self._redis.set(key, sval, nx=True))
            except Exception:
                log.warning("Redis SETNX failed for %s; using RAM fallback", key)
        return self._mem.setnx(key, sval, ttl=ttl)

    def getdel(self, key: str) -> Optional[str]:
        self._ensure_backend()
        if self._upstash is not None:
            try:
                # Upstash supports GETDEL; pipeline GET + DEL as fallback if older Redis
                res = self._upstash.pipeline([["GET", key], ["DEL", key]])
                self._mem.delete(key)
                return str(res[0]) if res and res[0] is not None else None
            except Exception:
                log.warning("Upstash GETDEL failed for %s; using RAM fallback", key)
        elif self._redis is not None:
            try:
                pipe = self._redis.pipeline()
                pipe.get(key)
                pipe.delete(key)
                res = pipe.execute()
                self._mem.delete(key)
                return str(res[0]) if res and res[0] is not None else None
            except Exception:
                log.warning("Redis GETDEL failed for %s; using RAM fallback", key)
        return self._mem.getdel(key)

    def delete(self, *keys: str) -> int:
        clean = [k for k in keys if k]
        if not clean:
            return 0
        self._ensure_backend()
        self._mem.delete(*clean)
        if self._upstash is not None:
            try:
                return int(self._upstash.cmd("DEL", *clean) or 0)
            except Exception:
                log.warning("Upstash DEL failed")
        elif self._redis is not None:
            try:
                return int(self._redis.delete(*clean) or 0)
            except Exception:
                log.warning("Redis DEL failed")
        return len(clean)

    def delete_prefix(self, prefix: str) -> int:
        self._ensure_backend()
        removed = self._mem.delete_prefix(prefix)
        if self._upstash is not None:
            try:
                cursor = "0"
                for _ in range(25):
                    scan_res = self._upstash.cmd("SCAN", cursor, "MATCH", f"{prefix}*", "COUNT", 200)
                    if not isinstance(scan_res, list) or len(scan_res) < 2:
                        break
                    cursor = str(scan_res[0])
                    keys = scan_res[1] or []
                    if keys:
                        self._upstash.cmd("DEL", *keys)
                        removed += len(keys)
                    if cursor == "0":
                        break
            except Exception:
                log.warning("Upstash delete_prefix failed for %s", prefix)
        elif self._redis is not None:
            try:
                batch: list[str] = []
                for k in self._redis.scan_iter(match=f"{prefix}*", count=200):
                    batch.append(k)
                    if len(batch) >= 200:
                        self._redis.delete(*batch)
                        removed += len(batch)
                        batch.clear()
                if batch:
                    self._redis.delete(*batch)
                    removed += len(batch)
            except Exception:
                log.warning("Redis delete_prefix failed for %s", prefix)
        return removed

    # -------------------------------------------------------------- JSON helpers
    def get_json(self, key: str, default: Any = None) -> Any:
        raw = self.get(key)
        if raw is None:
            return default
        try:
            return json.loads(raw)
        except (TypeError, ValueError):
            return default

    def set_json(self, key: str, value: Any, ttl: Optional[int] = None) -> bool:
        try:
            raw = json.dumps(value, separators=(",", ":"), default=str)
        except (TypeError, ValueError):
            return False
        return self.set(key, raw, ttl=ttl)

    def mget_json(self, keys: list[str]) -> list[Any]:
        raw_list = self.mget(keys)
        out: list[Any] = []
        for raw in raw_list:
            if raw is None:
                out.append(None)
                continue
            try:
                out.append(json.loads(raw))
            except (TypeError, ValueError):
                out.append(None)
        return out

    # -------------------------------------------------------------- Atomic Counters & Presence
    def incr(self, key: str, amount: int = 1, ttl: Optional[int] = None) -> int:
        self._ensure_backend()
        amt = int(amount)
        if self._upstash is not None:
            try:
                if amt == 1:
                    val = int(self._upstash.cmd("INCR", key))
                elif amt == -1:
                    val = int(self._upstash.cmd("DECR", key))
                else:
                    val = int(self._upstash.cmd("INCRBY", key, amt))
                if ttl and ttl > 0 and val == amt:
                    self._upstash.cmd("EXPIRE", key, int(ttl))
                return val
            except Exception:
                log.warning("Upstash INCR failed for %s; using RAM fallback", key)
        elif self._redis is not None:
            try:
                val = int(self._redis.incrby(key, amt))
                if ttl and ttl > 0 and val == amt:
                    self._redis.expire(key, int(ttl))
                return val
            except Exception:
                log.warning("Redis INCR failed for %s; using RAM fallback", key)
        return self._mem.incr(key, amount=amt, ttl=ttl)

    def decr(self, key: str, amount: int = 1, ttl: Optional[int] = None) -> int:
        return self.incr(key, amount=-int(amount), ttl=ttl)

    def set_presence(self, user_id: str, ttl: int = 120, last_seen_iso: Optional[str] = None) -> None:
        self.set_json(
            f"presence:user:{user_id}",
            {"online": True, "last_seen_at": last_seen_iso or ""},
            ttl=ttl,
        )

    def get_presence_batch(self, user_ids: list[str]) -> dict[str, dict[str, Any]]:
        if not user_ids:
            return {}
        keys = [f"presence:user:{uid}" for uid in user_ids]
        vals = self.mget_json(keys)
        return {uid: v for uid, v in zip(user_ids, vals) if isinstance(v, dict)}

    # -------------------------------------------------------------- Sliding-Window Rate Limiter
    def sliding_window_hit(self, key: str, limit: int, window_sec: int) -> tuple[bool, int, int]:
        """Distributed sliding-window counter. Returns (allowed, remaining, retry_after_sec)."""
        self._ensure_backend()
        rkey = f"rl:{key}"
        now_ms = int(time.time() * 1000)
        win_ms = max(1, int(window_sec)) * 1000
        cutoff_ms = now_ms - win_ms
        member = f"{now_ms}:{os.getpid()}:{hashlib.blake2b(f'{time.perf_counter_ns()}'.encode(), digest_size=4).hexdigest()}"

        if self._upstash is not None:
            try:
                res = self._upstash.pipeline([
                    ["ZREMRANGEBYSCORE", rkey, 0, cutoff_ms],
                    ["ZCARD", rkey],
                    ["ZADD", rkey, now_ms, member],
                    ["EXPIRE", rkey, max(1, int(window_sec) + 2)],
                ])
                current_count = int(res[1] or 0)
                if current_count >= limit:
                    # Remove speculative entry so rejected hits don't starve future legitimate traffic
                    self._upstash.cmd("ZREM", rkey, member)
                    return False, 0, max(1, int(window_sec))
                return True, max(0, limit - current_count - 1), 0
            except Exception:
                log.warning("Upstash sliding window failed for %s; using RAM fallback", key)
        elif self._redis is not None:
            try:
                pipe = self._redis.pipeline()
                pipe.zremrangebyscore(rkey, 0, cutoff_ms)
                pipe.zcard(rkey)
                pipe.zadd(rkey, {member: now_ms})
                pipe.expire(rkey, max(1, int(window_sec) + 2))
                res = pipe.execute()
                current_count = int(res[1] or 0)
                if current_count >= limit:
                    self._redis.zrem(rkey, member)
                    return False, 0, max(1, int(window_sec))
                return True, max(0, limit - current_count - 1), 0
            except Exception:
                log.warning("Redis sliding window failed for %s; using RAM fallback", key)

        return self._mem.sliding_window_hit(rkey, limit, window_sec)

    # -------------------------------------------------------------- OTPs & 2FA Replay Locks
    def store_otp(self, user_id: str, purpose: str, code_hash: str, ttl: int = 300) -> None:
        key = f"otp:{purpose}:{user_id}"
        self.set_json(key, {"code_hash": code_hash, "attempts": 0}, ttl=ttl)

    def verify_and_consume_otp(
        self,
        user_id: str,
        purpose: str,
        expected_hash: str,
        max_attempts: int = 5,
        ttl: int = 300,
    ) -> tuple[bool, bool]:
        """Verify OTP from cache; atomically delete on first valid match.

        Returns (matched, locked_out_or_exhausted).
        """
        lock_key = f"otp:lock:{purpose}:{user_id}"
        if self.get(lock_key):
            return False, True

        key = f"otp:{purpose}:{user_id}"
        data = self.get_json(key)
        if not isinstance(data, dict):
            return False, False

        stored_hash = str(data.get("code_hash") or "")
        if stored_hash and hmac.compare_digest(stored_hash, expected_hash):
            # Atomic delete on first use (second concurrent check sees None)
            consumed = self.getdel(key)
            if not consumed:
                return False, False
            return True, False

        attempts = int(data.get("attempts") or 0) + 1
        if attempts >= max_attempts:
            self.delete(key)
            self.set(lock_key, "1", ttl=900)
            return False, True

        self.set_json(key, {"code_hash": stored_hash, "attempts": attempts}, ttl=ttl)
        return False, False

    def is_otp_locked(self, user_id: str, purpose: str) -> bool:
        return bool(self.get(f"otp:lock:{purpose}:{user_id}"))

    def clear_otp_lock(self, user_id: str, purpose: str) -> None:
        self.delete(f"otp:lock:{purpose}:{user_id}")

    def mark_mfa_jti_used(self, jti: str, ttl: int = 600) -> bool:
        """Atomic 2FA/MFA token replay lock. Returns True if newly marked, False if already used."""
        if not jti:
            return False
        return self.setnx(f"mfa:used:{jti}", "1", ttl=ttl)

    def is_mfa_jti_used(self, jti: str) -> bool:
        if not jti:
            return False
        return bool(self.get(f"mfa:used:{jti}"))


cache = DualRedisCache()
