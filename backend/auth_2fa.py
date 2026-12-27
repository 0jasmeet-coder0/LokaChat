"""Authentication building blocks: password hashing, JWTs (compatible with
Supabase RLS), email/SMS OTP codes, RFC 6238 TOTP, delivery and rate limiting."""
import base64
import hashlib
import hmac
import logging
import secrets
import smtplib
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Optional

import pyotp
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from jose import JWTError, jwt
from passlib.context import CryptContext

from config import settings
from database import first, table
from models import contact_kind
from redis_cache import cache

try:
    from http_pool import safe_sync_request
except ImportError:  # pragma: no cover
    safe_sync_request = None

log = logging.getLogger("lokachat.auth")

try:
    import argon2  # noqa: F401
    _HAS_ARGON2 = True
except ImportError:
    _HAS_ARGON2 = False

_PWD_SCHEMES = ["argon2", "bcrypt"] if _HAS_ARGON2 else ["bcrypt"]
_pwd = CryptContext(schemes=_PWD_SCHEMES, deprecated="auto")
_DUMMY_HASH = _pwd.hash("lokachat-dummy-password")  # equalises timing for unknown users
OTP_CACHE_TTL_SECONDS = 300


# ---------------------------------------------------------------- passwords
def hash_password(password: str) -> str:
    raw = str(password or "")
    if len(raw.encode("utf-8")) > 72:
        raise HTTPException(422, "Password is too long (max 72 bytes)")
    return _pwd.hash(raw)


def verify_and_upgrade_password(password: str, hashed: Optional[str]) -> tuple[bool, Optional[str]]:
    """Verify password and return (ok, upgraded_hash_if_deprecated_scheme)."""
    raw = str(password or "")
    if not hashed:
        _pwd.verify("lokachat-invalid-length", _DUMMY_HASH)
        return False, None
    is_bcrypt = str(hashed).startswith(("$2a$", "$2b$", "$2y$"))
    if is_bcrypt and len(raw.encode("utf-8")) > 72:
        _pwd.verify("lokachat-invalid-length", _DUMMY_HASH)
        return False, None
    try:
        ok, new_hash = _pwd.verify_and_update(raw, hashed)
        return bool(ok), (new_hash if ok and new_hash else None)
    except Exception:
        log.warning("Password verification failed due to malformed hash")
        _pwd.verify("lokachat-invalid-length", _DUMMY_HASH)
        return False, None


def verify_password(password: str, hashed: Optional[str]) -> bool:
    ok, _ = verify_and_upgrade_password(password, hashed)
    return ok


# --------------------------------------------------------------------- JWTs
def _now() -> datetime:
    return datetime.now(timezone.utc)


def create_token(user: dict, scope: str, ttl_seconds: int, extra: Optional[dict] = None) -> str:
    """HS256 token signed with the Supabase JWT secret.

    Session tokens carry role=authenticated + sub=<user id>, so Supabase Realtime,
    Storage and PostgREST accept them and evaluate RLS with auth.uid().
    Short-lived "mfa" tokens use role=anon so they never grant data access.
    """
    now = int(time.time())
    claims = {
        "sub": user["id"], "aud": "authenticated",
        "role": "authenticated" if scope == "session" else "anon",
        "iat": now, "exp": now + ttl_seconds, "scope": scope, "username": user["username"],
        "jti": secrets.token_urlsafe(16),
    }
    claims.update(extra or {})
    return jwt.encode(claims, settings.SUPABASE_JWT_SECRET, algorithm="HS256")


def create_session_token(user: dict) -> str:
    return create_token(user, "session", settings.SESSION_TTL_HOURS * 3600)


def create_mfa_token(user: dict, kind: str) -> str:
    return create_token(user, "mfa", 300, {"kind": kind})


def decode_token(token: str, scope: str) -> dict:
    if not token or token.count(".") != 2 or not settings.SUPABASE_JWT_SECRET:
        raise HTTPException(401, "Invalid or expired token")
    try:
        header = jwt.get_unverified_header(token)
        if header.get("alg") != "HS256":
            raise HTTPException(401, "Invalid or expired token")
        claims = jwt.decode(token, settings.SUPABASE_JWT_SECRET, algorithms=["HS256"], audience="authenticated")
    except JWTError:
        raise HTTPException(401, "Invalid or expired token")
    if claims.get("scope") != scope:
        raise HTTPException(401, "Invalid token")
    return claims


# ---------------------------------------------------------------- email OTP + replay protection
_SEC_LOCK = threading.Lock()
_CONSUMED_OTP_IDS: dict[str, float] = {}
_OTP_LOCKOUTS: dict[tuple[str, str], float] = {}
_USED_MFA_JTIS: dict[str, float] = {}
_OTP_LOCKOUT_SECONDS = 900


def _prune_exp_map(m: dict, now_m: float, cap: int = 4096) -> None:
    if len(m) > cap:
        for k in [k for k, exp in m.items() if exp <= now_m]:
            del m[k]
        if len(m) > cap:
            for k in list(m)[: len(m) - cap]:
                del m[k]


def is_mfa_used(claims: dict) -> bool:
    jti = str((claims or {}).get("jti") or "")
    if not jti:
        return False
    if cache.is_mfa_jti_used(jti):
        return True
    now_m = time.monotonic()
    with _SEC_LOCK:
        exp = _USED_MFA_JTIS.get(jti)
        return bool(exp and exp > now_m)


def mark_mfa_used(claims: dict) -> None:
    jti = str((claims or {}).get("jti") or "")
    if not jti:
        return
    cache.mark_mfa_jti_used(jti, ttl=600)
    now_m = time.monotonic()
    with _SEC_LOCK:
        _prune_exp_map(_USED_MFA_JTIS, now_m)
        _USED_MFA_JTIS[jti] = now_m + 600


def _otp_hash(user_id: str, purpose: str, code: str) -> str:
    return hmac.new(settings.SUPABASE_JWT_SECRET.encode(), f"{user_id}:{purpose}:{code}".encode(), hashlib.sha256).hexdigest()


def issue_otp(user_id: str, purpose: str) -> str:
    """Create a fresh 6-digit code (TTL = 300s in Redis/RAM); only a keyed hash is stored."""
    if cache.is_otp_locked(user_id, purpose):
        raise HTTPException(429, "Too many failed verification attempts. Please wait 15 minutes and try again.")
    now_m = time.monotonic()
    with _SEC_LOCK:
        until = _OTP_LOCKOUTS.get((user_id, purpose), 0.0)
        if until > now_m:
            raise HTTPException(429, "Too many failed verification attempts. Please wait 15 minutes and try again.")
    code = f"{secrets.randbelow(10 ** 6):06d}"
    code_hash = _otp_hash(user_id, purpose, code)
    cache.store_otp(user_id, purpose, code_hash, ttl=OTP_CACHE_TTL_SECONDS)
    try:
        table("otp_codes").delete().eq("user_id", user_id).eq("purpose", purpose).execute()
        table("otp_codes").insert({
            "user_id": user_id, "purpose": purpose, "code_hash": code_hash,
            "expires_at": (_now() + timedelta(seconds=OTP_CACHE_TTL_SECONDS)).isoformat(), "attempts": 0,
        }).execute()
    except Exception:
        log.warning("otp_codes DB sync skipped for %s/%s; Redis/RAM OTP active", user_id, purpose)
    return code


def check_otp(user_id: str, purpose: str, code: str) -> bool:
    if cache.is_otp_locked(user_id, purpose):
        raise HTTPException(429, "Too many failed verification attempts. Please wait 15 minutes and try again.")
    now_m = time.monotonic()
    with _SEC_LOCK:
        if _OTP_LOCKOUTS.get((user_id, purpose), 0.0) > now_m:
            raise HTTPException(429, "Too many failed verification attempts. Please wait 15 minutes and try again.")
    expected_hash = _otp_hash(user_id, purpose, str(code))
    had_cached_entry = cache.get(f"otp:{purpose}:{user_id}") is not None
    matched, locked = cache.verify_and_consume_otp(
        user_id, purpose, expected_hash, max_attempts=settings.OTP_MAX_ATTEMPTS, ttl=OTP_CACHE_TTL_SECONDS
    )
    if locked:
        with _SEC_LOCK:
            _prune_exp_map(_OTP_LOCKOUTS, now_m)
            _OTP_LOCKOUTS[(user_id, purpose)] = now_m + _OTP_LOCKOUT_SECONDS
        raise HTTPException(429, "Too many failed verification attempts. Please wait 15 minutes and try again.")
    if matched:
        with _SEC_LOCK:
            _OTP_LOCKOUTS.pop((user_id, purpose), None)
        try:
            table("otp_codes").delete().eq("user_id", user_id).eq("purpose", purpose).execute()
        except Exception:
            pass
        return True
    if had_cached_entry:
        return False

    # DB fallback only when cache had no entry (e.g. cold RAM restart)
    row = first(table("otp_codes").select("*").eq("user_id", user_id).eq("purpose", purpose).order("created_at", desc=True))
    if not row:
        return False
    rid = str(row.get("id") or "")
    expired = datetime.fromisoformat(row["expires_at"].replace("Z", "+00:00")) < _now()
    if expired or int(row.get("attempts") or 0) >= settings.OTP_MAX_ATTEMPTS:
        table("otp_codes").delete().eq("user_id", user_id).eq("purpose", purpose).execute()
        if int(row.get("attempts") or 0) >= settings.OTP_MAX_ATTEMPTS:
            cache.set(f"otp:lock:{purpose}:{user_id}", "1", ttl=_OTP_LOCKOUT_SECONDS)
            with _SEC_LOCK:
                _prune_exp_map(_OTP_LOCKOUTS, now_m)
                _OTP_LOCKOUTS[(user_id, purpose)] = now_m + _OTP_LOCKOUT_SECONDS
        return False
    if hmac.compare_digest(str(row["code_hash"]), expected_hash):
        with _SEC_LOCK:
            if rid and _CONSUMED_OTP_IDS.get(rid, 0.0) > now_m:
                return False
            if rid:
                _prune_exp_map(_CONSUMED_OTP_IDS, now_m)
                _CONSUMED_OTP_IDS[rid] = now_m + 900
            _OTP_LOCKOUTS.pop((user_id, purpose), None)
        table("otp_codes").delete().eq("id", row["id"]).execute()  # single use
        table("otp_codes").delete().eq("user_id", user_id).eq("purpose", purpose).execute()
        return True
    next_attempts = int(row.get("attempts") or 0) + 1
    if next_attempts >= settings.OTP_MAX_ATTEMPTS:
        table("otp_codes").delete().eq("user_id", user_id).eq("purpose", purpose).execute()
        cache.set(f"otp:lock:{purpose}:{user_id}", "1", ttl=_OTP_LOCKOUT_SECONDS)
        with _SEC_LOCK:
            _prune_exp_map(_OTP_LOCKOUTS, now_m)
            _OTP_LOCKOUTS[(user_id, purpose)] = now_m + _OTP_LOCKOUT_SECONDS
    else:
        table("otp_codes").update({"attempts": next_attempts}).eq("id", row["id"]).execute()
    return False


def mask_contact(contact: str) -> str:
    if "@" in contact:
        name, domain = contact.split("@", 1)
        return f"{name[:1]}{'*' * max(len(name) - 1, 2)}@{domain}"
    return f"{'*' * max(len(contact) - 3, 3)}{contact[-3:]}"


def delivery_channel(contact: str) -> str:
    if contact_kind(contact) == "email" and settings.smtp_ready:
        return "email"
    if contact_kind(contact) == "phone" and settings.twilio_ready:
        return "sms"
    return "dev"


class OtpDeliveryError(RuntimeError):
    """The code could not be delivered (bad SMTP credentials, no provider configured, network...).
    Carries a safe, human-readable reason so the API can surface it instead of the generic 500."""


def deliver_otp(contact: str, code: str, purpose: str) -> None:
    """Send the code. Blocking - run it via BackgroundTasks. Raises OtpDeliveryError on a real failure."""
    text = f"Your LokaChat verification code is {code}. It expires in {settings.OTP_TTL_MINUTES} minutes. Never share it."
    channel = delivery_channel(contact)
    try:
        if channel == "email":
            msg = EmailMessage()
            msg["Subject"], msg["From"], msg["To"] = f"LokaChat code: {code}", settings.SMTP_FROM, contact
            msg.set_content(text)
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as s:
                s.starttls()
                s.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
                s.send_message(msg)
        elif channel == "sms":
            sms_url = f"https://api.twilio.com/2010-04-01/Accounts/{settings.TWILIO_SID}/Messages.json"
            sms_kw = {"auth": (settings.TWILIO_SID, settings.TWILIO_TOKEN),
                      "data": {"To": contact, "From": settings.TWILIO_FROM, "Body": text}}
            if safe_sync_request is not None:
                safe_sync_request("twilio", "POST", sms_url, timeout=8.0, **sms_kw).raise_for_status()
            else:
                import httpx
                httpx.post(sms_url, timeout=8, **sms_kw).raise_for_status()
        elif settings.OTP_DEV_MODE:
            log.warning("[DEV] %s OTP for %s: %s", purpose, contact, code)
        else:
            raise OtpDeliveryError("No email/SMS provider is configured on the server, so the code could not be sent.")
    except OtpDeliveryError:
        raise
    except Exception as e:  # v8: surface the real problem instead of silently claiming the code was sent
        log.exception("OTP delivery failed")
        wake = "email" if channel == "email" else "SMS"
        raise OtpDeliveryError(f"Couldn't send the {wake} code right now. Please try again in a moment.") from e


# --------------------------------------------------------------------- TOTP
def _fernet() -> Fernet:
    if settings.TOTP_ENC_KEY:
        return Fernet(settings.TOTP_ENC_KEY.encode())
    key = hashlib.sha256(("lokachat-totp|" + settings.SUPABASE_JWT_SECRET).encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt_secret(secret: str) -> str:
    return _fernet().encrypt(secret.encode()).decode()


def decrypt_secret(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken:
        raise HTTPException(500, "Stored 2FA secret cannot be decrypted (key changed?)")


def new_totp_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii")


def totp_uri(secret: str, username: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=username, issuer_name="LokaChat")


def verify_totp(secret: str, code: str, last_step: int = 0) -> Optional[int]:
    """RFC 6238 (SHA-1, 30 s, 6 digits) with +/-1 step drift. Returns the matched
    time-step, or None. Steps <= last_step are rejected to stop code replay."""
    totp, now = pyotp.TOTP(secret), time.time()
    base = int(now // 30)
    for offset in (-1, 0, 1):
        step = base + offset
        if step > (last_step or 0) and hmac.compare_digest(totp.at(now, offset), code):
            return step
    return None


# ------------------------------------------------------------- rate limiting
class RateLimiter:
    """Sliding-window rate limiter backed by DualRedisCache (Upstash / Redis / RAM fallback)."""

    def __init__(self) -> None:
        self._hits = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, limit: int, window: int) -> tuple[bool, int, int]:
        return cache.sliding_window_hit(key, limit, window)

    def hit(self, key: str, limit: int, window: int) -> None:
        allowed, _remaining, retry_after = cache.sliding_window_hit(key, limit, window)
        if not allowed:
            raise HTTPException(
                429,
                "Too many attempts. Please wait a few minutes and try again.",
                headers={"Retry-After": str(retry_after)},
            )

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()
        cache.delete_prefix("rl:")


limiter = RateLimiter()
