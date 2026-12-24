"""LokaChat API (FastAPI) - deployed on Vercel together with the frontend (see ../vercel.json).
Vercel's Python runtime serves the module-level ASGI object `app`. Requests arrive as /api/...;
the StripApiPrefix middleware below removes the /api prefix, so every route also still works
without it (local `uvicorn main:app`, tests, Docker).

Auth, OTP/2FA, follows, posts, chats. Media upload and realtime delivery go
straight from the browser to Supabase Storage / Realtime using the session JWT
issued here (it is signed with the Supabase JWT secret so RLS applies).
Run locally:  uvicorn main:app --reload
"""
import hmac
import ipaddress
import logging
import os
import re
import secrets
import sys
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Literal, Optional
from urllib.parse import urlparse

from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwk, jwt
from pydantic import BaseModel

# Make sibling modules (config, database, models, auth_2fa) importable however the runtime sets cwd.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import auth_2fa as auth  # noqa: E402
import platform_engine  # noqa: E402  (v20)
from config import settings
from database import first, public_url, remove_files, rows, table
from models import (
    FORMAT_BY_TYPE, ChatCreate, FollowIn, GoogleIn, GoogleSetupIn, KeyIn, KeysIn, LikeIn, LoginIn, PostCreate, ProfileUpdate,
    ResendIn, SendIn, SignupIn, TwoFADisableIn, TwoFAVerifyIn, VerifyOtpIn, ViewIn, check_uuid, clean_username, contact_kind,
    normalize_username_input,
)

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("lokachat")

app = FastAPI(title="LokaChat API", version="3.0.0")
if hasattr(app, "_native_telemetry"):  # guard against the telemetry get_logger() TypeError seen on Vercel
    app._native_telemetry = None


class StripApiPrefix:
    """ASGI middleware: /api/auth/login -> /auth/login (Vercel routes /api/* to this app)."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        if scope["type"] in ("http", "websocket"):
            path = scope.get("path", "")
            if path == "/api" or path.startswith("/api/"):
                scope = dict(scope)
                scope["path"] = path[4:] or "/"
                raw = scope.get("raw_path")
                if raw and raw.startswith(b"/api"):
                    scope["raw_path"] = raw[4:] or b"/"
        await self.inner(scope, receive, send)


def _is_allowed_ws_origin(origin: str) -> bool:
    """Validate WebSocket Origin against allowed Vercel/localhost/configured origins (anti-CSWSH)."""
    if not origin:
        return False
    cleaned = origin.strip().rstrip("/")
    parsed = urlparse(cleaned)
    scheme = (parsed.scheme or "").lower()
    host = (parsed.hostname or "").lower()
    if not host or scheme not in ("http", "https", "capacitor", "ionic"):
        return False
    for allowed in settings.ALLOWED_ORIGINS:
        a = allowed.strip().rstrip("/")
        if a and a != "*" and hmac.compare_digest(cleaned.lower(), a.lower()):
            return True
    if host in ("localhost", "127.0.0.1"):
        return True
    if scheme == "https" and (host == "vercel.app" or host.endswith(".vercel.app")):
        return True
    return False


class WebSocketOriginMiddleware:
    """Reject cross-site WebSocket upgrades with missing or untrusted Origin headers."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        if scope.get("type") == "websocket":
            origin = ""
            for k, v in scope.get("headers") or ():
                if k.lower() == b"origin":
                    origin = v.decode("latin-1").strip()
                    break
            if not _is_allowed_ws_origin(origin):
                log.warning("Blocked WebSocket upgrade from disallowed origin")
                await send({"type": "websocket.close", "code": 1008})
                return
        await self.inner(scope, receive, send)


class SecurityHeadersMiddleware:
    """Inject defensive security headers and strict no-store cache control on auth/messages responses."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http":
            await self.inner(scope, receive, send)
            return
        path = str(scope.get("path") or "")
        has_auth = any(k.lower() == b"authorization" for k, _ in (scope.get("headers") or ()))
        no_store = (
            path.startswith(("/auth/", "/api/auth/", "/messages/", "/api/messages/", "/chats/", "/api/chats/", "/e2ee/", "/api/e2ee/"))
            or path in ("/auth", "/api/auth", "/messages", "/api/messages", "/chats", "/api/chats")
            or has_auth
        )

        async def send_wrapped(message):
            if message.get("type") == "http.response.start":
                headers = list(message.get("headers") or ())
                existing = {k.lower() for k, _ in headers}
                defaults = [
                    (b"x-content-type-options", b"nosniff"),
                    (b"x-frame-options", b"DENY"),
                    (b"referrer-policy", b"strict-origin-when-cross-origin"),
                ]
                if no_store:
                    headers = [(k, v) for k, v in headers if k.lower() not in (b"cache-control", b"pragma")]
                    headers.append((b"cache-control", b"no-store"))
                    headers.append((b"pragma", b"no-cache"))
                for hk, hv in defaults:
                    if hk not in existing:
                        headers.append((hk, hv))
                message = {**message, "headers": headers}
            await send(message)

        await self.inner(scope, receive, send_wrapped)


app.add_middleware(StripApiPrefix)
app.add_middleware(
    CORSMiddleware, allow_origins=settings.ALLOWED_ORIGINS, allow_credentials=False,
    allow_methods=["*"], allow_headers=["*"],
)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(WebSocketOriginMiddleware)
bearer = HTTPBearer(auto_error=False)
limiter = auth.limiter


def error_tag(exc: Exception) -> str:
    """Exception class + database error code only. Never the message, which can contain user data or secrets."""
    code = getattr(exc, "code", None)
    return f"{type(exc).__name__} {code}" if code else type(exc).__name__


@app.exception_handler(Exception)
async def unhandled_error(request: Request, exc: Exception):
    log.error("Unhandled error on %s %s", request.method, request.url.path, exc_info=exc)
    return JSONResponse({"detail": f"Server error ({error_tag(exc)})"}, status_code=500)


# ================================================================= helpers
def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat()


def _parse_ip(candidate: str) -> Optional[str]:
    try:
        return str(ipaddress.ip_address(candidate.strip()))
    except ValueError:
        return None


def client_ip(request: Request) -> str:
    """Resolve client IP safely by trusting only the rightmost proxy-appended X-Forwarded-For hop(s)."""
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        ips = [ip for ip in (_parse_ip(part) for part in fwd.split(",")) if ip]
        if ips:
            hops = max(1, int(getattr(settings, "TRUSTED_PROXY_HOPS", 1) or 1))
            idx = max(0, len(ips) - hops)
            return ips[idx]
    real_ip = request.headers.get("x-real-ip")
    if real_ip:
        parsed = _parse_ip(real_ip)
        if parsed:
            return parsed
    return request.client.host if request.client else "unknown"


def blue_tick(u: Optional[dict]) -> bool:
    """v35: Official Verified Blue Tick flag.

    Strictly True ONLY for the owner (`jxss_oni`) or explicitly approved
    famous creators/artists (`users.is_official == True`). Never granted
    for account email/OTP `is_verified` or generic `is_admin`.
    """
    if not isinstance(u, dict):
        return False
    try:
        if u.get("is_official") is True:
            return True
        return str(u.get("username") or "").strip().lower() == "jxss_oni"
    except Exception:
        log.exception("blue_tick check failed")
        return False


def pub(u: Optional[dict], key: bool = False) -> Optional[dict]:
    """Whitelisted public profile - never leaks hashes, secrets or contact info."""
    if not isinstance(u, dict):
        return None
    d = {"id": u.get("id"), "username": u.get("username") or "", "display_name": u.get("display_name") or u.get("username") or "",
         "bio": u.get("bio") or "",
         # own upload wins; Google users fall back to their Google picture until they upload one
         "avatar_url": public_url(u.get("avatar_path")) or u.get("oauth_avatar_url") or None}
    if u.get("creator_milestone_badge"):
        d["creator_badge"] = True
    if u.get("verified_business_badge"):
        d["business_badge"] = True
    d["is_official"] = blue_tick(u)
    if key:
        d["public_key"] = u.get("public_key")
    return d


def count(query_rows: list) -> int:
    return len(query_rows)


def safe_count(tbl: str, col: str, uid: str) -> int:
    """A profile counter must never break sign-in: log the problem and show 0."""
    try:
        return count(rows(table(tbl).select(col).eq(col, uid)))
    except Exception:
        log.exception("count failed for %s.%s", tbl, col)
        return 0


def verify_shared_secret(provided: str, expected: str) -> bool:
    """Constant-time shared secret comparison."""
    if not provided or not expected:
        return False
    return hmac.compare_digest(provided.encode("utf-8"), expected.encode("utf-8"))


def is_admin_user(u: Optional[dict]) -> bool:
    if not isinstance(u, dict):
        return False
    try:
        uid = str(u.get("id") or "").strip().lower()
        role = str(u.get("role") or "").strip().lower()
        admin_ids = getattr(settings, "ADMIN_USER_IDS", ()) or ()
        in_allowlist = bool(uid and any(hmac.compare_digest(uid, aid) for aid in admin_ids))
        return bool(u.get("is_admin") is True or role in ("admin", "owner") or in_allowlist)
    except Exception:
        log.exception("is_admin_user check failed")
        return False


def _parse_dt_utc(val: Any) -> Optional[datetime]:
    if not val:
        return None
    if isinstance(val, datetime):
        return val if val.tzinfo else val.replace(tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(str(val).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


def is_premium_user(u: Optional[dict]) -> bool:
    if not isinstance(u, dict):
        return False
    try:
        if is_admin_user(u) or u.get("is_premium") is True or u.get("is_platform_premium") is True:
            return True
        pu = _parse_dt_utc(u.get("premium_until"))
        return bool(pu and pu > now())
    except Exception:
        log.exception("is_premium_user check failed")
        return False


def me_shape(u: dict) -> dict:
    if not isinstance(u, dict):
        return {}
    uid = u.get("id")
    is_adm = is_admin_user(u)
    is_prem = is_adm or is_premium_user(u)
    sub_status = u.get("subscription_status") or "free"
    if is_prem and sub_status == "free":
        sub_status = "premium"
    d = pub(u, key=True) or {"id": uid}
    try:
        presence_mode = u.get("presence_mode") or "online"
    except Exception:
        presence_mode = "online"
    d.update({
        "key_backup": u.get("key_backup"),  # password-encrypted E2EE key (opaque to the server)
        "totp_enabled": bool(u.get("totp_enabled")),
        "auth_provider": u.get("auth_provider") or "password",
        # v8: privacy / safety controls
        "account_privacy": u.get("account_privacy") or "public",
        "who_can_message": u.get("who_can_message") or "everyone",
        "who_can_comment": u.get("who_can_comment") or "everyone",
        # v12: hybrid profile + AI controls
        "profile_type": u.get("profile_type") or "personal",
        "is_premium": is_prem,
        "is_platform_premium": is_prem,
        "subscription_status": sub_status,
        "ai_summaries_allowed": u.get("ai_summaries_allowed") is not False,
        "ai_auto_reply": bool(u.get("ai_auto_reply")),
        "ai_comment_rules": u.get("ai_comment_rules") or "",
        "ai_knowledge_base": u.get("ai_knowledge_base") or "",
        "keyword_filters": u.get("keyword_filters") or "",
        "followers": safe_count("follows", "following_id", uid) if uid else 0,
        "following": safe_count("follows", "follower_id", uid) if uid else 0,
        "posts": safe_count("posts", "author_id", uid) if uid else 0,
        "created_at": u.get("created_at"),
        "presence_mode": presence_mode,
        "presence_status": "dnd" if presence_mode == "dnd" else ("offline" if presence_mode == "offline" else "online"),
        "is_admin": is_adm,
    })
    return d


def find_user(identifier: str) -> Optional[dict]:
    ident = normalize_username_input(identifier)
    for col in ("username", "email"):
        u = first(table("users").select("*").eq(col, ident))
        if u:
            return u
    phone = re.sub(r"[\s\-()]", "", str(identifier or "").strip())
    return first(table("users").select("*").eq("phone", phone)) if phone else None


def get_user(user_id: str) -> Optional[dict]:
    return first(table("users").select("*").eq("id", user_id))


def get_user_by_name(username: str) -> Optional[dict]:
    return first(table("users").select("*").eq("username", normalize_username_input(username)))


def current_user(creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer)) -> dict:
    if not creds:
        raise HTTPException(401, "Not authenticated")
    claims = auth.decode_token(creds.credentials, "session")
    user = get_user(claims["sub"])
    if not user or not user.get("is_verified"):
        raise HTTPException(401, "Account not found")
    is_adm = is_admin_user(user)
    is_prem = is_adm or is_premium_user(user)
    if is_adm or is_prem:
        user = {**user, **({"is_admin": True} if is_adm else {}), "is_premium": True, "is_platform_premium": True}
    return user


def admin_user(user: dict = Depends(current_user)) -> dict:
    if not is_admin_user(user):
        raise HTTPException(403, "Admin access required")
    return user


def presence_view(target: dict, viewer: dict) -> dict:
    """Apply the target's sharing mode; admins can see real online/offline activity."""
    stamp = target.get("last_seen_at")
    online = False
    if stamp:
        try:
            seen = datetime.fromisoformat(str(stamp).replace("Z", "+00:00"))
            if seen.tzinfo is None:
                seen = seen.replace(tzinfo=timezone.utc)
            online = (now() - seen).total_seconds() <= 120
        except (TypeError, ValueError):
            pass
    mode = target.get("presence_mode") or "online"
    if mode == "dnd":
        return {"presence_status": "dnd", "presence_last_seen": None}
    if is_admin_user(viewer):
        return {"presence_status": "online" if online else "offline", "presence_last_seen": stamp}
    if mode == "offline":
        return {"presence_status": "offline", "presence_last_seen": None}
    return {"presence_status": "online" if online else "offline", "presence_last_seen": stamp}


def session_for(user: dict) -> dict:
    return {"token": auth.create_session_token(user), "expires_in": settings.SESSION_TTL_HOURS * 3600, "user": me_shape(user)}


def send_otp_to(user: dict, purpose: str, bg: BackgroundTasks) -> dict:
    code = auth.issue_otp(user["id"], purpose)
    contact = user.get("email") or user.get("phone")
    if not settings.OTP_DEV_MODE:
        # v8: production - deliver synchronously and surface the real SMTP/SMS problem instead of silently
        # telling the user a code was sent (OtpDeliveryError carries a safe, human-readable reason).
        try:
            auth.deliver_otp(contact, code, purpose)
        except auth.OtpDeliveryError as e:
            log.error("OTP delivery failed for %s: %s", auth.mask_contact(contact), e)
            raise HTTPException(502, str(e))
    elif os.environ.get("VERCEL"):
        # Serverless: work after the response may be frozen, so deliver before responding.
        try:
            auth.deliver_otp(contact, code, purpose)
        except Exception:  # dev mode: the code is also returned as dev_otp, so a mail hiccup never blocks sign-in
            log.exception("OTP delivery failed")
    else:
        bg.add_task(auth.deliver_otp, contact, code, purpose)
    out = {"destination": auth.mask_contact(contact), "channel": auth.delivery_channel(contact),
           "expires_in": settings.OTP_TTL_MINUTES * 60}
    if settings.OTP_DEV_MODE:
        out["dev_otp"] = code  # DEV ONLY - disable OTP_DEV_MODE in production
    return out


def following_ids(uid: str) -> list:
    try:
        return [r["following_id"] for r in rows(table("follows").select("following_id").eq("follower_id", uid))]
    except Exception:
        log.exception("following_ids failed for %s", uid)
        return []


# ---------------------------------------------------------------- v8: blocks, private accounts, message policy
def blocked_pairs(uid: str) -> set:
    """Ids of users the caller blocked + users who blocked the caller (a block hides both sides from each other)."""
    out: set = set()
    try:
        mine = rows(table("blocks").select("blocked_id").eq("blocker_id", uid))
        theirs = rows(table("blocks").select("blocker_id").eq("blocked_id", uid))
        out = {r["blocked_id"] for r in mine} | {r["blocker_id"] for r in theirs}
    except Exception:
        log.exception("blocked_pairs failed for %s", uid)
    return out


def private_ids(author_ids) -> set:
    ids = list({i for i in author_ids if i})
    if not ids:
        return set()
    try:
        return {u["id"] for u in rows(table("users").select("id").in_("id", ids).eq("account_privacy", "private"))}
    except Exception:
        log.exception("private_ids failed")
        return set()


def filter_visible(posts: list, user: dict, followed=None) -> list:
    """Server-side privacy gate: drops posts by blocked users and by PRIVATE accounts the viewer doesn't follow."""
    uid = user["id"]
    others = [p for p in posts if p.get("author_id") != uid]
    if not others:
        return list(posts)
    fset = set(following_ids(uid) if followed is None else followed)
    blocked = blocked_pairs(uid)
    priv = private_ids([p["author_id"] for p in others if p.get("author_id")])
    seen = [p for p in posts if p.get("author_id") == uid
            or (p.get("moderation_status") != "rejected"        # v19: safety-rejected posts are creator-only
                and p.get("author_id") not in blocked and (p.get("author_id") not in priv or p.get("author_id") in fset))]
    try:
        return platform_engine.member_gate(_helpers, seen, uid, fset)   # v20: followers_only / member_only
    except Exception:
        log.exception("member_gate failed; returning public/follow-visible posts")
        return seen


def dm_denied(sender: dict, target: dict) -> Optional[str]:
    """Why `sender` may not START a chat with `target` (their 'who can message me' setting), or None."""
    policy = target.get("who_can_message") or "everyone"
    if policy == "nobody":
        return f"@{target['username']} isn't accepting new messages"
    if policy == "followers" and not first(table("follows").select("follower_id").eq("follower_id", sender["id"]).eq("following_id", target["id"])):
        return f"Only followers of @{target['username']} can message them. Follow them first."
    return None


def valid_path(path: Optional[str], user: dict) -> Optional[str]:
    """Storage paths must live inside the caller's own folder: <user_id>/..., or an allowed R2/B2 public URL."""
    if path is None:
        return None
    if path.startswith(("https://", "http://")):
        if ".." in path:
            raise HTTPException(400, "Invalid media path")
        for env_key in ("R2_PUBLIC_URL", "B2_PUBLIC_URL"):
            base_url = os.getenv(env_key, "").strip().rstrip("/")
            if base_url and path.startswith(base_url + "/") and f"/{user['id']}/" in path:
                return path
        raise HTTPException(400, "Invalid media path")
    if not path.startswith(f"{user['id']}/") or ".." in path or "//" in path or path.endswith("/"):
        raise HTTPException(400, "Invalid media path")
    return path


# ================================================================== health
@app.get("/")
@app.get("/health")
def health():
    return {"status": "ok", "service": "lokachat-api", "version": app.version}


@app.get("/health/db")
def health_db(request: Request):
    """Diagnostics: which settings exist (never their values) and whether the columns sign-in needs can be read."""
    limiter.hit(f"health-db:{client_ip(request)}", 20, 600)
    out = {"env": {k: bool(getattr(settings, k)) for k in ("SUPABASE_URL", "SUPABASE_SERVICE_KEY", "SUPABASE_JWT_SECRET")}}
    checks = {"users": "id,username,display_name,email,is_verified,google_sub,oauth_avatar_url,avatar_path,auth_provider,totp_enabled",
              "follows": "follower_id,following_id", "posts": "id,author_id"}
    for name, cols in checks.items():
        try:
            rows(table(name).select(cols).limit(1))
            out[name] = "ok"
        except Exception as e:
            log.exception("health check failed for %s", name)
            out[name] = error_tag(e)
    return out


# ============================================================== auth: sign up
@app.post("/auth/signup")
def signup(body: SignupIn, request: Request, bg: BackgroundTasks):
    limiter.hit(f"signup:{client_ip(request)}", 10, 3600)
    kind = contact_kind(body.contact)
    col = "email" if kind == "email" else "phone"
    by_name = first(table("users").select("*").eq("username", body.username))
    by_contact = first(table("users").select("*").eq(col, body.contact))
    if by_name and by_name["is_verified"]:
        raise HTTPException(409, "That username is taken")
    if by_contact and by_contact["is_verified"]:
        raise HTTPException(409, f"That {kind} is already registered")

    fields = {"username": body.username, "display_name": body.display_name, "email": None, "phone": None,
              "password_hash": auth.hash_password(body.password), "is_verified": False}
    fields[col] = body.contact
    stale = by_name or by_contact  # an unverified earlier attempt may be re-used
    if by_name and by_contact and by_name["id"] != by_contact["id"]:
        table("users").delete().eq("id", by_contact["id"]).execute()
    if stale:
        table("users").update(fields).eq("id", stale["id"]).execute()
        user = {**stale, **fields}
    else:
        user = rows(table("users").insert(fields))[0]
    return {"user_id": user["id"], "username": user["username"], **send_otp_to(user, "signup", bg)}


@app.post("/auth/resend-otp")
def resend_otp(body: ResendIn, request: Request, bg: BackgroundTasks):
    limiter.hit(f"resend:{client_ip(request)}", 10, 600)
    if body.mfa_token:
        claims = auth.decode_token(body.mfa_token, "mfa")
        user, purpose = get_user(claims["sub"]), "login"
        if claims.get("kind") != "otp":
            raise HTTPException(400, "This sign-in uses an authenticator app")
    elif body.identifier:
        user, purpose = find_user(body.identifier), "signup"
        if user and user["is_verified"]:
            user = None
    else:
        raise HTTPException(422, "identifier or mfa_token is required")
    if user:  # identical response either way, so accounts cannot be enumerated
        limiter.hit(f"resend-user:{user['id']}", 5, 600)
        return send_otp_to(user, purpose, bg)
    return {"destination": "", "channel": "dev", "expires_in": settings.OTP_TTL_MINUTES * 60}


@app.post("/auth/verify-otp")
def verify_otp(body: VerifyOtpIn, request: Request):
    limiter.hit(f"otp:{client_ip(request)}", 30, 600)
    claims = None
    if body.mfa_token:                                   # sign-in step 2 (email/SMS OTP)
        claims = auth.decode_token(body.mfa_token, "mfa")
        if claims.get("kind") != "otp":
            raise HTTPException(400, "This sign-in needs your authenticator code")
        if auth.is_mfa_used(claims):
            raise HTTPException(401, "Invalid or expired token")
        user, purpose = get_user(claims["sub"]), "login"
    elif body.identifier:                                # sign-up verification
        user, purpose = find_user(body.identifier), "signup"
        if user and user["is_verified"]:
            user = None
    else:
        raise HTTPException(422, "identifier or mfa_token is required")
    if user:
        limiter.hit(f"otp-user:{user['id']}", 10, 600)
    if not user or not auth.check_otp(user["id"], purpose, body.code):
        raise HTTPException(400, "Invalid or expired code")
    if claims:
        auth.mark_mfa_used(claims)
    if purpose == "signup":
        table("users").update({"is_verified": True}).eq("id", user["id"]).execute()
        user["is_verified"] = True
    return session_for(user)


# ================================================================ auth: login
@app.post("/auth/login")
def login(body: LoginIn, request: Request, bg: BackgroundTasks):
    limiter.hit(f"login:{client_ip(request)}", 30, 600)
    limiter.hit(f"login-id:{normalize_username_input(body.identifier)}", 8, 600)
    user = find_user(body.identifier)
    ok = auth.verify_password(body.password, user["password_hash"] if user else None)
    if not user or not ok:
        raise HTTPException(401, "Incorrect username or password")
    if not user["is_verified"]:
        return {"step": "verify_signup", "identifier": user["username"], **send_otp_to(user, "signup", bg)}
    if user.get("totp_enabled"):
        return {"step": "totp", "mfa_token": auth.create_mfa_token(user, "totp")}
    return {"step": "otp", "mfa_token": auth.create_mfa_token(user, "otp"), **send_otp_to(user, "login", bg)}


def e2ee_wrap_secret(user_id: str) -> str:
    """v25.6: per-account secret for automatic key sync, derived (not stored). The server can therefore open the backup.
    Changing SUPABASE_JWT_SECRET changes it; devices that still hold their keys then upload a fresh backup."""
    import hashlib
    import hmac
    return hmac.new(settings.SUPABASE_JWT_SECRET.encode(), f"e2ee-wrap-v1:{user_id}".encode(), hashlib.sha256).hexdigest()


@app.get("/auth/me")
def me(user: dict = Depends(current_user)):
    return {**me_shape(user), "e2ee_wrap_secret": e2ee_wrap_secret(user["id"])}


class PresenceModeIn(BaseModel):
    presence_mode: Optional[Literal["online", "dnd", "offline"]] = None


@app.post("/users/presence")
def update_presence(body: Optional[PresenceModeIn] = None, user: dict = Depends(current_user)):
    """Record a visible-session heartbeat, or update presence_mode when provided."""
    if body is not None and body.presence_mode is not None:
        table("users").update({"presence_mode": body.presence_mode}).eq("id", user["id"]).execute()
        return {
            "ok": True,
            "presence_mode": body.presence_mode,
            "presence_status": "dnd" if body.presence_mode == "dnd" else ("offline" if body.presence_mode == "offline" else "online"),
        }
    previous = user.get("last_seen_at")
    if previous:
        try:
            seen = datetime.fromisoformat(str(previous).replace("Z", "+00:00"))
            if seen.tzinfo is None:
                seen = seen.replace(tzinfo=timezone.utc)
            if (now() - seen).total_seconds() < 45:
                return {"ok": True, "last_seen_at": previous}
        except (TypeError, ValueError):
            pass
    stamp = iso(now())
    table("users").update({"last_seen_at": stamp}).eq("id", user["id"]).execute()
    return {"ok": True, "last_seen_at": stamp}


@app.patch("/users/presence")
@app.put("/users/presence")
def set_presence_mode(body: PresenceModeIn, user: dict = Depends(current_user)):
    """Set the caller's presence mode ('online', 'dnd', or 'offline')."""
    if body.presence_mode is None:
        raise HTTPException(422, "presence_mode is required")
    table("users").update({"presence_mode": body.presence_mode}).eq("id", user["id"]).execute()
    return {
        "ok": True,
        "presence_mode": body.presence_mode,
        "presence_status": "dnd" if body.presence_mode == "dnd" else ("offline" if body.presence_mode == "offline" else "online"),
    }


@app.get("/users/presence")
def chat_presence(user_ids: str = Query("", max_length=5000), user: dict = Depends(current_user)):
    """Only users sharing a conversation with the caller can be looked up."""
    try:
        requested = list(dict.fromkeys(check_uuid(value.strip()) for value in user_ids.split(",") if value.strip()))
    except ValueError:
        raise HTTPException(422, "Invalid user ID")
    if len(requested) > 100:
        raise HTTPException(422, "At most 100 user IDs may be requested")
    if not requested:
        return {"presence": {}}
    mine = rows(table("conversation_members").select("conversation_id").eq("user_id", user["id"]))
    conversation_ids = [row["conversation_id"] for row in mine]
    if not conversation_ids:
        return {"presence": {}}
    eligible = {row["user_id"] for row in rows(table("conversation_members").select("user_id").in_("conversation_id", conversation_ids))}
    allowed = [uid for uid in requested if uid in eligible and uid != user["id"]]
    if not allowed:
        return {"presence": {}}
    people = rows(table("users").select("id,presence_mode,last_seen_at").in_("id", allowed))
    return {"presence": {person["id"]: presence_view(person, user) for person in people}}


@app.get("/admin/users")
def admin_users(
    q: str = Query("", max_length=40),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    _admin: dict = Depends(admin_user),
):
    """Admin-only account listing; private contact and credential fields are omitted."""
    cutoff = iso(now() - timedelta(minutes=2))
    total_query = table("users").select("id", count="exact", head=True).execute()
    verified_query = table("users").select("id", count="exact", head=True).eq("is_verified", True).execute()
    online_query = table("users").select("id", count="exact", head=True).gte("last_seen_at", cutoff).execute()
    query = table("users").select("*", count="exact")
    cleaned = re.sub(r"[%_,]", "", q.strip())
    if cleaned:
        query = query.ilike("username", f"%{cleaned}%")
    result = query.order("created_at", desc=True).range(offset, offset + limit - 1).execute()
    users = []
    for row in result.data or []:
        stamp, online = row.get("last_seen_at"), False
        if stamp:
            try:
                seen = datetime.fromisoformat(str(stamp).replace("Z", "+00:00"))
                if seen.tzinfo is None:
                    seen = seen.replace(tzinfo=timezone.utc)
                online = (now() - seen).total_seconds() <= 120
            except (TypeError, ValueError):
                pass
        users.append({"id": row.get("id"), "username": row.get("username") or "",
                      "display_name": row.get("display_name") or row.get("username") or "",
                      "is_verified": bool(row.get("is_verified")),  # account email/OTP gate
                      "is_official": blue_tick(row),  # v35 Blue Tick
                      "created_at": row.get("created_at"),
                      "last_seen_at": stamp, "is_online": online})
    return {"summary": {"registered": total_query.count or 0, "verified": verified_query.count or 0,
                         "online": online_query.count or 0},
            "users": users, "total": result.count or 0, "offset": offset, "limit": limit}


# ====================================================== v35: Official Verified Blue Tick
VERIFY_CATEGORIES = ("Creator", "Artist", "Music", "Gaming", "Brand", "Public Figure")


class VerificationApplyIn(BaseModel):
    full_name: str = ""
    category: str = ""
    reason: str = ""
    proof_link: str = ""


class VerificationDecideIn(BaseModel):
    action: Literal["approve", "reject"]


class VerifyToggleIn(BaseModel):
    is_verified: bool


@app.get("/verification/my-status")
def verification_my_status(user: dict = Depends(current_user)):
    """Latest Blue Tick application for the caller (null when they never applied)."""
    request = None
    try:
        request = first(table("verification_requests").select("*").eq("user_id", user["id"]).order("created_at", desc=True))
    except Exception:
        log.exception("verification status lookup failed")
    return {"is_official": blue_tick(user), "is_verified": blue_tick(user), "request": request}


@app.post("/verification/apply")
def verification_apply(body: VerificationApplyIn, user: dict = Depends(current_user)):
    """Create or refresh the caller's 'pending' Blue Tick application (no duplicate spam)."""
    if blue_tick(user):
        raise HTTPException(400, "You are already verified")
    reason = (body.reason or "").strip()[:1000]
    if not reason:
        raise HTTPException(400, "Please tell us why you should be verified")
    category = (body.category or "").strip()
    if category and category not in VERIFY_CATEGORIES:
        category = category[:40]
    payload = {
        "user_id": user["id"], "username": user.get("username") or "",
        "full_name": (body.full_name or "").strip()[:80], "category": category[:40],
        "reason": reason, "proof_link": (body.proof_link or "").strip()[:300],
        "status": "pending", "updated_at": iso(now()),
    }
    try:
        existing = first(table("verification_requests").select("*").eq("user_id", user["id"]).eq("status", "pending").order("created_at", desc=True))
    except Exception:
        existing = None
    if existing:
        table("verification_requests").update(payload).eq("id", existing["id"]).execute()
        return {"ok": True, "request": {**existing, **payload}}
    payload["created_at"] = iso(now())
    try:
        result = table("verification_requests").insert(payload).execute()
        saved = (result.data or [payload])[0]
    except Exception as exc:
        raise HTTPException(400, f"Verification requests are not available yet ({error_tag(exc)})")
    return {"ok": True, "request": saved}


@app.get("/admin/verifications")
def admin_verifications(status: str = Query("pending", max_length=20), _admin: dict = Depends(admin_user)):
    """Admin-only listing of Blue Tick applications with applicant profile + follower count."""
    query = table("verification_requests").select("*")
    wanted = (status or "").strip().lower()
    if wanted and wanted != "all":
        query = query.eq("status", wanted)
    try:
        reqs = rows(query.order("created_at", desc=True).limit(100))
    except Exception as exc:
        raise HTTPException(400, f"Verification requests are not available yet ({error_tag(exc)})")
    uids = list({r["user_id"] for r in reqs if r.get("user_id")})
    people = {u["id"]: u for u in rows(table("users").select("*").in_("id", uids))} if uids else {}
    out = []
    for r in reqs:
        u = people.get(r.get("user_id")) or {}
        out.append({
            "id": r.get("id"), "user_id": r.get("user_id"),
            "username": r.get("username") or u.get("username") or "",
            "full_name": r.get("full_name") or "", "category": r.get("category") or "",
            "reason": r.get("reason") or "", "proof_link": r.get("proof_link") or "",
            "status": r.get("status") or "pending", "created_at": r.get("created_at"),
            "user": pub(u) if u else None,
            "followers": safe_count("follows", "following_id", r.get("user_id")) if r.get("user_id") else 0,
        })
    return {"requests": out}


@app.post("/admin/verifications/{req_id}/decide")
def admin_decide_verification(req_id: str, body: VerificationDecideIn, admin: dict = Depends(admin_user)):
    """Approve (grants the Blue Tick) or reject a Blue Tick application."""
    rid = check_uuid(req_id)
    req = first(table("verification_requests").select("*").eq("id", rid))
    if not req:
        raise HTTPException(404, "Request not found")
    reviewer = admin.get("username") or admin.get("id") or ""
    if body.action == "approve":
        try:
            table("users").update({"is_official": True}).eq("id", req["user_id"]).execute()
        except Exception as exc:
            raise HTTPException(400, f"Users table is not ready for the Blue Tick ({error_tag(exc)})")
    table("verification_requests").update({"status": "approved" if body.action == "approve" else "rejected",
                                           "reviewed_by": reviewer, "updated_at": iso(now())}).eq("id", rid).execute()
    return {"ok": True, "action": body.action, "user_id": req["user_id"]}


@app.post("/admin/users/{target_user_id}/verify")
def admin_verify_user(target_user_id: str, body: VerifyToggleIn, _admin: dict = Depends(admin_user)):
    """Owner/admin 1-tap manual grant or revoke of the Blue Tick on ANY user."""
    uid = check_uuid(target_user_id)
    if not get_user(uid):
        raise HTTPException(404, "User not found")
    try:
        table("users").update({"is_official": bool(body.is_verified)}).eq("id", uid).execute()
    except Exception as exc:
        raise HTTPException(400, f"Users table is not ready for the Blue Tick ({error_tag(exc)})")
    return {"ok": True, "is_official": bool(body.is_verified), "is_verified": bool(body.is_verified)}


class SyncIn(BaseModel):
    enabled: bool


@app.post("/e2ee/sync")
def e2ee_sync(body: SyncIn, user: dict = Depends(current_user)):
    """v29: account-wide cross-device key sync switch. 'off' in key_backup stops every device from re-uploading."""
    current = user.get("key_backup")
    value = (None if current == "off" else current) if body.enabled else "off"
    if value != current:
        table("users").update({"key_backup": value}).eq("id", user["id"]).execute()
    return {"key_backup": value}


# ====================================================== auth: Google (Supabase OAuth)
def safe_google_avatar(url) -> Optional[str]:
    """Only https googleusercontent.com pictures are stored/shown (the value ends up in <img src>)."""
    from urllib.parse import urlparse
    u = urlparse(str(url or ""))
    host = (u.hostname or "").lower()
    ok = u.scheme == "https" and (host == "googleusercontent.com" or host.endswith(".googleusercontent.com"))
    return str(url) if ok and len(str(url)) <= 400 else None


_JWKS_CACHE = {"url": "", "keys": [], "at": 0.0}
_ASYMMETRIC_ALGS = ("ES256", "ES384", "ES512", "RS256", "RS384", "RS512")


def _supabase_url() -> str:
    return (settings.SUPABASE_URL or os.getenv("NEXT_PUBLIC_SUPABASE_URL") or "").strip().rstrip("/")


def _supabase_service_key() -> str:
    return (
        settings.SUPABASE_SERVICE_KEY
        or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        or os.getenv("SUPABASE_SERVICE_KEY")
        or ""
    ).strip()


def _supabase_anon_key() -> str:
    return (os.getenv("SUPABASE_ANON_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY") or "").strip()


def _supabase_jwt_secret() -> str:
    return (settings.SUPABASE_JWT_SECRET or os.getenv("SUPABASE_JWT_SECRET") or "").strip()


def _get_jwks(supabase_url: str, force: bool = False) -> list:
    import httpx
    now_ts = time.time()
    if (
        not force
        and _JWKS_CACHE["url"] == supabase_url
        and _JWKS_CACHE["keys"]
        and now_ts - _JWKS_CACHE["at"] < 600
    ):
        return _JWKS_CACHE["keys"]
    try:
        r = httpx.get(f"{supabase_url}/auth/v1/.well-known/jwks.json", timeout=6)
        if r.status_code == 200:
            keys = r.json().get("keys") or []
            if isinstance(keys, list) and keys:
                _JWKS_CACHE["url"] = supabase_url
                _JWKS_CACHE["keys"] = keys
                _JWKS_CACHE["at"] = now_ts
                return keys
    except (httpx.HTTPError, ValueError):
        log.warning("Couldn't fetch Supabase JWKS")
    return _JWKS_CACHE["keys"] if _JWKS_CACHE["url"] == supabase_url else []


def _decode_with_jwk(token: str, key_data: dict, alg: str) -> dict:
    key_obj = jwk.construct(key_data, algorithm=alg)
    return jwt.decode(
        token,
        key_obj,
        algorithms=[alg],
        audience="authenticated",
        options={"leeway": 60},
    )


def _verify_supabase_jwt(token: str, supabase_url: str, jwt_secret: str) -> tuple[Optional[dict], Optional[str]]:
    """Cryptographically verify a Supabase user JWT (HS256 via secret, or ES256/RS256 via JWKS) with 60s leeway."""
    if token.count(".") != 2:
        return None, "malformed"
    try:
        header = jwt.get_unverified_header(token)
    except JWTError:
        return None, "bad_header"
    alg = str(header.get("alg") or "").strip()
    if not alg or alg.lower() == "none":
        return None, "unsupported_alg:none"
    kid = header.get("kid")
    claims = None

    try:
        if alg == "HS256":
            if not jwt_secret:
                return None, "no_secret"
            claims = jwt.decode(
                token,
                jwt_secret,
                algorithms=["HS256"],
                audience="authenticated",
                options={"leeway": 60},
            )
        elif alg in _ASYMMETRIC_ALGS:
            if not supabase_url:
                return None, "no_url"
            keys = _get_jwks(supabase_url)
            if kid and not any(k.get("kid") == kid for k in keys):
                keys = _get_jwks(supabase_url, force=True)
            want_kty = "EC" if alg.startswith("ES") else "RSA"
            candidates = [
                k for k in keys
                if (not kid or k.get("kid") == kid)
                and k.get("kty") == want_kty
                and (not k.get("alg") or k.get("alg") == alg)
            ]
            if not candidates and kid:
                candidates = [k for k in keys if k.get("kty") == want_kty and (not k.get("alg") or k.get("alg") == alg)]
            if not candidates:
                return None, "no_jwks_key"
            last_err = None
            for k in candidates:
                try:
                    claims = _decode_with_jwk(token, k, alg)
                    break
                except jwt.ExpiredSignatureError:
                    raise
                except JWTError as e:
                    last_err = e
            if claims is None:
                return None, f"jwks_verify:{type(last_err).__name__ if last_err else 'none'}"
        else:
            return None, f"unsupported_alg:{alg}"
    except jwt.ExpiredSignatureError:
        return None, "expired"
    except JWTError as e:
        return None, f"jwt_error:{type(e).__name__}"

    sub = str(claims.get("sub") or "").strip()
    if not sub:
        return None, "missing_sub"
    iss = str(claims.get("iss") or "").strip().rstrip("/")
    if iss and supabase_url and iss != f"{supabase_url}/auth/v1":
        return None, "issuer_mismatch"
    if claims.get("role") and claims.get("role") != "authenticated":
        return None, "invalid_role"
    return claims, None


def _fetch_supabase_user(token: str, supabase_url: str, service_key: str, anon_key: str) -> tuple[Optional[dict], Optional[int], bool]:
    """Query Supabase /auth/v1/user trying service_role and anon apikeys."""
    import httpx
    if not supabase_url:
        return None, None, False
    apikeys = [k for k in dict.fromkeys([service_key, anon_key]) if k]
    if not apikeys:
        apikeys = [""]
    last_status = None
    had_net_err = False
    for key in apikeys:
        headers = {"Authorization": f"Bearer {token}"}
        if key:
            headers["apikey"] = key
        try:
            r = httpx.get(f"{supabase_url}/auth/v1/user", timeout=10, headers=headers)
        except httpx.HTTPError:
            had_net_err = True
            continue
        if r.status_code == 200:
            try:
                return r.json(), 200, False
            except ValueError:
                last_status = 502
                continue
        last_status = r.status_code
        log.warning("Supabase /auth/v1/user returned HTTP %s", r.status_code)   # status only, never the token
        if r.status_code not in (401, 403):
            break
    return None, last_status, had_net_err


def _fetch_admin_user(uid: str, supabase_url: str, service_key: str) -> tuple[Optional[dict], Optional[int]]:
    """Fetch full Supabase user record (including identities) via the service_role admin endpoint."""
    import httpx
    if not (supabase_url and service_key and uid):
        return None, None
    try:
        r = httpx.get(
            f"{supabase_url}/auth/v1/admin/users/{uid}",
            timeout=8,
            headers={"apikey": service_key, "Authorization": f"Bearer {service_key}"},
        )
    except httpx.HTTPError:
        return None, None
    if r.status_code == 200:
        try:
            return r.json(), 200
        except ValueError:
            return None, 502
    return None, r.status_code


def _extract_google_user_obj(u: dict) -> dict:
    ident = next((i for i in u.get("identities") or [] if i.get("provider") == "google"), None)
    if not ident:
        raise HTTPException(400, "That sign-in is not a Google account")
    d, meta = ident.get("identity_data") or {}, u.get("user_metadata") or {}
    email = str(d.get("email") or u.get("email") or meta.get("email") or "").strip().lower()
    sub = str(d.get("sub") or ident.get("provider_id") or meta.get("sub") or meta.get("provider_id") or "")
    if not email or not sub:
        raise HTTPException(400, "Google did not share an email address")
    if not (d.get("email_verified") or u.get("email_confirmed_at") or meta.get("email_verified")):
        raise HTTPException(403, "Your Google email address is not verified")
    name = str(d.get("full_name") or d.get("name") or meta.get("full_name") or meta.get("name") or "").strip()[:40]
    pic = safe_google_avatar(d.get("avatar_url") or d.get("picture") or meta.get("avatar_url") or meta.get("picture"))
    return {"sub": sub, "email": email, "name": name, "picture": pic}


def _extract_google_claims(claims: dict) -> dict:
    app_meta = claims.get("app_metadata") or {}
    meta = claims.get("user_metadata") or {}
    providers = [str(p).lower() for p in (app_meta.get("providers") or [])]
    is_google = (
        str(app_meta.get("provider") or "").lower() == "google"
        or "google" in providers
        or "accounts.google.com" in str(meta.get("iss") or "").lower()
    )
    if not is_google:
        raise HTTPException(400, "That sign-in is not a Google account")
    email = str(meta.get("email") or claims.get("email") or "").strip().lower()
    sub = str(meta.get("sub") or meta.get("provider_id") or claims.get("sub") or "").strip()
    if not email or not sub:
        raise HTTPException(400, "Google did not share an email address")
    if not (meta.get("email_verified") or claims.get("email_verified") or claims.get("email_confirmed_at")):
        raise HTTPException(403, "Your Google email address is not verified")
    name = str(meta.get("full_name") or meta.get("name") or "").strip()[:40]
    pic = safe_google_avatar(meta.get("avatar_url") or meta.get("picture"))
    return {"sub": sub, "email": email, "name": name, "picture": pic}


def google_identity(access_token: str) -> dict:
    """Validate a Supabase Google OAuth access token via local JWT verification (HS256 or JWKS ES256/RS256
    with 60s clock-skew leeway) and Supabase admin/user endpoints. Only verified Google identities are accepted."""
    token = (access_token or "").strip()
    if token.lower().startswith("bearer "):
        token = token[7:].strip()

    supabase_url = _supabase_url()
    service_key = _supabase_service_key()
    anon_key = _supabase_anon_key()
    jwt_secret = _supabase_jwt_secret()

    claims, jwt_err = _verify_supabase_jwt(token, supabase_url, jwt_secret)
    if claims:
        admin_user, admin_status = _fetch_admin_user(str(claims["sub"]), supabase_url, service_key)
        if admin_user:
            return _extract_google_user_obj(admin_user)
        if admin_status == 404:
            raise HTTPException(401, "Google sign-in expired. Please try again.")
        meta = claims.get("user_metadata") or {}
        if meta.get("email_verified") is False or claims.get("email_verified") is False:
            raise HTTPException(403, "Your Google email address is not verified")
        if not (meta.get("email_verified") or claims.get("email_verified") or claims.get("email_confirmed_at")):
            user_obj, _, _ = _fetch_supabase_user(token, supabase_url, service_key, anon_key)
            if user_obj:
                return _extract_google_user_obj(user_obj)
        return _extract_google_claims(claims)

    if jwt_err == "expired":
        raise HTTPException(401, "Google sign-in expired. Please try again.")

    user_obj, user_status, had_net_err = _fetch_supabase_user(token, supabase_url, service_key, anon_key)
    if user_obj:
        return _extract_google_user_obj(user_obj)
    if had_net_err and user_status is None:
        raise HTTPException(502, "Couldn't reach Google sign-in. Please try again.")
    log.warning("Google token verification failed (jwt=%s, user_http=%s)", jwt_err, user_status)
    raise HTTPException(401, "Google sign-in expired. Please try again.")


def suggest_username(seed: str) -> str:
    base = re.sub(r"[^a-z0-9_.]+", "_", normalize_username_input(seed)).strip("_.")[:16]
    if len(base) < 3:
        base = (base + "user")[:16]
    for i in range(6):
        cand = base if i == 0 else f"{base}{10 + secrets.randbelow(9990)}"
        taken = first(table("users").select("id,is_verified").eq("username", cand))
        if not taken or not taken["is_verified"]:
            return cand
    return f"user{100000 + secrets.randbelow(900000)}"


def google_login(g: dict) -> Optional[dict]:
    """Sign in an existing user: matched by Google id, else by verified email (which links the Google id to that account).
    Returns None for a brand-new person (they still have to pick a @username). 2FA stays enforced."""
    sub = g.get("sub")
    email = g.get("email")
    user = first(table("users").select("*").eq("google_sub", sub)) if sub else None
    if not user and email:
        user = first(table("users").select("*").eq("email", email))
        if user and not user.get("is_verified"):
            table("users").delete().eq("id", user.get("id")).execute()   # abandoned sign-up; Google now proves the address
            user = None
        if user and sub:
            link = {"google_sub": sub}
            if g.get("picture") and not user.get("oauth_avatar_url"):
                link["oauth_avatar_url"] = g.get("picture")
            try:
                table("users").update(link).eq("id", user.get("id")).execute()
                user = {**user, **link}
            except Exception:
                log.exception("Failed to link Google account for user %s", user.get("id"))
                table("users").update({"google_sub": sub}).eq("id", user.get("id")).execute()
                user = {**user, "google_sub": sub}
    if not user:
        return None
    if user.get("totp_enabled"):
        return {"step": "totp", "mfa_token": auth.create_mfa_token(user, "totp")}
    return session_for(user)


def google_create(g: dict) -> dict:
    """v25.6: first Google sign-in creates the account straight away with a generated @username."""
    email = g.get("email") or ""
    seed = email.split("@")[0] or g.get("name") or "user"
    for attempt in range(3):
        name = suggest_username(seed) if attempt < 2 else f"user{100000 + secrets.randbelow(900000)}"
        stale = first(table("users").select("id,is_verified").eq("username", name))
        if stale and not stale.get("is_verified"):
            table("users").delete().eq("id", stale.get("id")).execute()
        fields = {"username": name, "display_name": g.get("name") or name, "email": email, "phone": None,
                  "password_hash": None, "is_verified": True, "auth_provider": "google", "google_sub": g.get("sub"),
                  "oauth_avatar_url": g.get("picture")}
        try:
            created = rows(table("users").insert(fields))
            if not created:
                raise RuntimeError("User insert returned no rows")
            return session_for(created[0])
        except Exception as exc:
            log.exception("google_create attempt %s failed for %s: %s", attempt + 1, email, exc)
            res = google_login(g)              # a parallel request may have created it
            if res:
                return res
            if attempt == 2:
                raise


@app.post("/auth/google")
def google_auth(body: GoogleIn, request: Request):
    """Returns a session ({token, user}) or {step:'totp', mfa_token}."""
    try:
        limiter.hit(f"google:{client_ip(request)}", 30, 600)
        g = google_identity(body.access_token)
        res = google_login(g)
        return res or google_create(g)
    except HTTPException:
        raise
    except Exception as exc:
        log.exception("POST /auth/google failed: %s", exc)
        raise HTTPException(500, f"Google sign-in failed ({error_tag(exc)})")


@app.post("/auth/google/complete")
def google_complete(body: GoogleSetupIn, request: Request):
    """Finish Google onboarding: create the account with the chosen @username + display name."""
    limiter.hit(f"google-setup:{client_ip(request)}", 20, 600)
    c = auth.decode_token(body.setup_token, "gsetup")
    g = {"sub": str(c["sub"]), "email": str(c["email"]), "name": c.get("name") or "", "picture": safe_google_avatar(c.get("picture"))}
    res = google_login(g)                      # already onboarded (double submit / retry) -> just sign in
    if res:
        return res
    taken = first(table("users").select("*").eq("username", body.username))
    if taken and taken["is_verified"]:
        raise HTTPException(409, "That username is taken")
    if taken:
        table("users").delete().eq("id", taken["id"]).execute()
    fields = {"username": body.username, "display_name": body.display_name, "email": g["email"], "phone": None,
              "password_hash": None, "is_verified": True, "auth_provider": "google", "google_sub": g["sub"],
              "oauth_avatar_url": g["picture"]}
    try:
        user = rows(table("users").insert(fields))[0]
    except Exception:
        if first(table("users").select("id").eq("username", body.username)):      # lost a race for the username
            raise HTTPException(409, "That username is taken")
        raise
    return session_for(user)


@app.get("/auth/username-available")
def username_available(request: Request, username: str = Query("", max_length=40)):
    limiter.hit(f"uname:{client_ip(request)}", 60, 600)
    try:
        name = clean_username(username)
    except ValueError as e:
        return {"available": False, "username": username, "reason": str(e)}
    taken = first(table("users").select("id,is_verified").eq("username", name))
    busy = bool(taken and taken["is_verified"])
    return {"available": not busy, "username": name, "reason": "That username is taken" if busy else ""}


# ================================================================ auth: 2FA
@app.post("/auth/2fa/setup")
def twofa_setup(user: dict = Depends(current_user)):
    if user.get("totp_enabled"):
        raise HTTPException(409, "2FA is already enabled")
    secret = auth.new_totp_secret()
    table("users").update({"totp_pending_secret": auth.encrypt_secret(secret)}).eq("id", user["id"]).execute()
    return {"secret": secret, "otpauth_uri": auth.totp_uri(secret, user["username"])}


@app.post("/auth/2fa/verify")
def twofa_verify(body: TwoFAVerifyIn, request: Request, creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    """With mfa_token: finish sign-in. With a session token: confirm and enable 2FA."""
    limiter.hit(f"2fa:{client_ip(request)}", 30, 600)
    if body.mfa_token:
        claims = auth.decode_token(body.mfa_token, "mfa")
        if claims.get("kind") != "totp":
            raise HTTPException(400, "This sign-in uses an email/SMS code")
        if auth.is_mfa_used(claims):
            raise HTTPException(401, "Invalid or expired token")
        user = get_user(claims["sub"])
        if not user or not user.get("totp_enabled") or not user.get("totp_secret"):
            raise HTTPException(400, "2FA is not enabled")
        limiter.hit(f"2fa-user:{user['id']}", 10, 600)
        step = auth.verify_totp(auth.decrypt_secret(user["totp_secret"]), body.code, user.get("totp_last_step") or 0)
        if step is None:
            raise HTTPException(400, "Invalid or expired code")
        auth.mark_mfa_used(claims)
        table("users").update({"totp_last_step": step}).eq("id", user["id"]).execute()
        return session_for(user)
    user = current_user(creds)
    if not user.get("totp_pending_secret"):
        raise HTTPException(400, "Start 2FA setup first")
    limiter.hit(f"2fa-user:{user['id']}", 10, 600)
    secret = auth.decrypt_secret(user["totp_pending_secret"])
    step = auth.verify_totp(secret, body.code)
    if step is None:
        raise HTTPException(400, "Invalid code - check your authenticator app and try again")
    table("users").update({"totp_secret": user["totp_pending_secret"], "totp_pending_secret": None,
                           "totp_enabled": True, "totp_last_step": step}).eq("id", user["id"]).execute()
    return {"enabled": True}


@app.post("/auth/2fa/disable")
def twofa_disable(body: TwoFADisableIn, user: dict = Depends(current_user)):
    if not user.get("totp_enabled"):
        raise HTTPException(400, "2FA is not enabled")
    limiter.hit(f"2fa-user:{user['id']}", 10, 600)
    if user.get("password_hash") and not auth.verify_password(body.password, user["password_hash"]):   # Google-only accounts have no password
        raise HTTPException(401, "Incorrect password")
    if auth.verify_totp(auth.decrypt_secret(user["totp_secret"]), body.code, user.get("totp_last_step") or 0) is None:
        raise HTTPException(400, "Invalid or expired code")
    table("users").update({"totp_enabled": False, "totp_secret": None, "totp_pending_secret": None}).eq("id", user["id"]).execute()
    return {"enabled": False}


# ================================================================== users
@app.patch("/users/me")
def update_me(body: ProfileUpdate, user: dict = Depends(current_user)):
    changes = body.model_dump(exclude_none=True)
    if changes.get("account_privacy") == "private" and user.get("profile_type") in ("creator", "business"):
        raise HTTPException(400, "Creator and Business accounts are public. Switch to Personal to go private.")
    if "avatar_path" in changes:
        changes["avatar_path"] = valid_path(changes["avatar_path"], user)
        if (
            changes["avatar_path"]
            and changes["avatar_path"].lower().endswith(".gif")
            and not (user.get("is_premium") or user.get("is_platform_premium"))
        ):
            raise HTTPException(403, "Animated GIF avatars require Aurora Premium")
    if changes:
        table("users").update(changes).eq("id", user["id"]).execute()
        if changes.get("account_privacy") == "public" and user.get("account_privacy") == "private":
            # going public approves everyone who was waiting for a follow-request answer
            for req in rows(table("follow_requests").select("*").eq("target_id", user["id"])):
                table("follows").upsert({"follower_id": req["requester_id"], "following_id": user["id"]}, on_conflict="follower_id,following_id").execute()
            table("follow_requests").delete().eq("target_id", user["id"]).execute()
        user = {**user, **changes}
    return me_shape(user)


@app.put("/users/me/key")
def set_public_key(body: KeyIn, user: dict = Depends(current_user)):
    """Store the user's ECDH public key (JWK) used by other members to wrap chat keys."""
    changes = {"public_key": body.public_key}
    if body.key_backup:
        changes["key_backup"] = body.key_backup
    table("users").update(changes).eq("id", user["id"]).execute()
    return {"ok": True}


@app.post("/users/keys")
def user_keys(body: KeysIn, user: dict = Depends(current_user)):
    names = list({normalize_username_input(n) for n in body.usernames if normalize_username_input(n)})
    found = rows(table("users").select("*").in_("username", names))
    return {"users": [pub(u, key=True) for u in found if u["is_verified"]]}


@app.get("/users/search")
def search_users(q: str = Query("", max_length=40), user: dict = Depends(current_user)):
    q = re.sub(r"[%,]", "", q.strip())
    if len(q) < 2:
        return {"users": []}
    found = {}
    for col in ("username", "display_name"):
        for u in rows(table("users").select("*").ilike(col, f"%{q}%").limit(15)):
            if u["is_verified"]:
                found[u["id"]] = u
    followed = set(following_ids(user["id"]))
    hidden = blocked_pairs(user["id"])     # v8: blocked users never show up in search
    return {"users": [{**pub(u), "is_following": u["id"] in followed, "is_me": u["id"] == user["id"], "is_private": u.get("account_privacy") == "private"}
                      for u in found.values() if u["id"] not in hidden][:15]}


@app.get("/users/following")
def list_following(user: dict = Depends(current_user)):
    ids = following_ids(user["id"])
    return {"users": [pub(u) for u in rows(table("users").select("*").in_("id", ids))] if ids else []}


@app.get("/users/notifications")
def notifications(user: dict = Depends(current_user)):
    """Follows + likes + comments on my posts, with an unread count since notifs_seen_at."""
    uid = user["id"]
    fol = rows(table("follows").select("*").eq("following_id", uid).order("created_at", desc=True).limit(30))
    mine = rows(table("posts").select("*").eq("author_id", uid).neq("type", "story").order("created_at", desc=True).limit(100))
    pmap = {p["id"]: p for p in mine}
    likes = rows(table("post_likes").select("*").in_("post_id", list(pmap)).neq("user_id", uid).order("created_at", desc=True).limit(40)) if pmap else []
    coms = rows(table("comments").select("*").in_("post_id", list(pmap)).neq("author_id", uid).order("created_at", desc=True).limit(40)) if pmap else []
    ids = list({f["follower_id"] for f in fol} | {x["user_id"] for x in likes} | {c["author_id"] for c in coms})
    people = {u["id"]: u for u in rows(table("users").select("*").in_("id", ids))} if ids else {}

    def brief(p: dict) -> dict:
        thumb = p.get("poster_path") or (p.get("media_path") if p["type"] == "photo" else None)
        return {"id": p["id"], "type": p["type"], "title": p.get("title") or (p.get("caption") or "")[:60], "poster_url": public_url(thumb)}

    items = [{"type": "follow", "user": pub(people[f["follower_id"]]), "at": f["created_at"]} for f in fol if f["follower_id"] in people]
    items += [{"type": "like", "user": pub(people[x["user_id"]]), "post": brief(pmap[x["post_id"]]), "at": x["created_at"]}
              for x in likes if x["user_id"] in people]
    items += [{"type": "comment", "user": pub(people[c["author_id"]]), "post": brief(pmap[c["post_id"]]), "text": c["body"][:120], "at": c["created_at"]}
              for c in coms if c["author_id"] in people]
    items.sort(key=lambda i: i["at"], reverse=True)
    items = items[:40]
    seen = user.get("notifs_seen_at") or user.get("created_at")
    unread = sum(1 for i in items if seen and parse_ts(i["at"]) > parse_ts(seen))
    return {"items": items, "unread": unread}


@app.post("/users/notifications/seen")
def notifications_seen(user: dict = Depends(current_user)):
    table("users").update({"notifs_seen_at": iso(now())}).eq("id", user["id"]).execute()
    return {"ok": True}


@app.get("/users/{username}")
def user_profile(username: str, user: dict = Depends(current_user)):
    target = get_user_by_name(username)
    if not target or not target["is_verified"]:
        raise HTTPException(404, "User not found")
    tid, uid = target["id"], user["id"]
    i_blocked = tid != uid and first(table("blocks").select("*").eq("blocker_id", uid).eq("blocked_id", tid)) is not None
    if tid != uid and not i_blocked and tid in blocked_pairs(uid):
        raise HTTPException(404, "User not found")         # they blocked me: the profile does not exist for me
    is_following = first(table("follows").select("*").eq("follower_id", uid).eq("following_id", tid)) is not None
    private = target.get("account_privacy") == "private"
    locked = tid != uid and (i_blocked or (private and not is_following))
    requested = bool(locked and not i_blocked and first(table("follow_requests").select("*").eq("requester_id", uid).eq("target_id", tid)))
    return {**pub(target), **presence_view(target, user),
            "followers": count(rows(table("follows").select("follower_id").eq("following_id", tid))),
            "following": count(rows(table("follows").select("following_id").eq("follower_id", tid))),
            "is_following": is_following, "is_me": tid == uid,
            "is_private": private, "locked": bool(locked), "follow_requested": requested, "is_blocked": bool(i_blocked),
            "can_message": tid != uid and not i_blocked and dm_denied(user, target) is None}


@app.post("/users/follow")
def follow(body: FollowIn, user: dict = Depends(current_user)):
    target = get_user_by_name(body.username)
    if not target or not target["is_verified"]:
        raise HTTPException(404, "User not found")
    if target["id"] == user["id"]:
        raise HTTPException(400, "You cannot follow yourself")
    if target["id"] in blocked_pairs(user["id"]):
        raise HTTPException(403, "You can't follow this account")
    requested = False
    if body.follow:
        already = first(table("follows").select("*").eq("follower_id", user["id"]).eq("following_id", target["id"]))
        if target.get("account_privacy") == "private" and not already:
            # private account: send a follow request instead; the owner approves it (POST /users/follow-requests/respond)
            table("follow_requests").upsert({"requester_id": user["id"], "target_id": target["id"]}, on_conflict="requester_id,target_id").execute()
            requested = True
        else:
            table("follows").upsert({"follower_id": user["id"], "following_id": target["id"]}, on_conflict="follower_id,following_id").execute()
    else:
        table("follows").delete().eq("follower_id", user["id"]).eq("following_id", target["id"]).execute()
        table("follow_requests").delete().eq("requester_id", user["id"]).eq("target_id", target["id"]).execute()
    return {"following": body.follow and not requested, "requested": requested,
            "followers": count(rows(table("follows").select("follower_id").eq("following_id", target["id"])))}


# ================================================================== posts
def parse_ts(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def is_live(post: dict) -> bool:
    return not post.get("expires_at") or parse_ts(post["expires_at"]) > now()


def basic_view(post: dict, user: dict, followed: set) -> bool:
    """Visibility rules that need no extra queries (own post, live, public/followers). Lists then pass through filter_visible."""
    if post["author_id"] == user["id"]:
        return True
    if not is_live(post):
        return False
    return post["visibility"] == "public" or post["author_id"] in followed


def can_view(post: dict, user: dict, followed: set) -> bool:
    """Single-post check: basic rules + v8 block / private-account gate."""
    return basic_view(post, user, followed) and bool(filter_visible([post], user, followed))


def shape_posts(posts: list, user: dict) -> list:
    if not posts:
        return []
    post_ids = [p["id"] for p in posts if p.get("id")]
    author_ids = list({p["author_id"] for p in posts if p.get("author_id")})
    try:
        authors = {u["id"]: u for u in rows(table("users").select("*").in_("id", author_ids))} if author_ids else {}
    except Exception:
        log.exception("shape_posts authors lookup failed")
        authors = {}
    try:
        liked = {r["post_id"] for r in rows(table("post_likes").select("post_id").eq("user_id", user["id"]).in_("post_id", post_ids))} if post_ids else set()
    except Exception:
        log.exception("shape_posts post_likes lookup failed")
        liked = set()
    try:
        saved = {r["post_id"] for r in rows(table("saved_posts").select("post_id").eq("user_id", user["id"]).in_("post_id", post_ids))} if post_ids else set()
    except Exception:
        log.exception("shape_posts saved_posts lookup failed")
        saved = set()

    try:
        social_ids = list(set(following_ids(user["id"])) | {user["id"]})
    except Exception:
        social_ids = [user["id"]]
    try:
        reposts_rows = rows(table("post_reposts").select("post_id,user_id,note,created_at").in_("post_id", post_ids).in_("user_id", social_ids)) if (post_ids and social_ids) else []
    except Exception:
        reposts_rows = []
    try:
        friend_likes = rows(table("post_likes").select("post_id,user_id").in_("post_id", post_ids).in_("user_id", social_ids)) if (post_ids and social_ids) else []
    except Exception:
        friend_likes = []

    extra_uids = list(({r["user_id"] for r in reposts_rows if r.get("user_id")} | {r["user_id"] for r in friend_likes if r.get("user_id")}) - set(authors))
    if extra_uids:
        try:
            for u in rows(table("users").select("*").in_("id", extra_uids)):
                authors[u["id"]] = u
        except Exception:
            log.exception("shape_posts extra_uids lookup failed")

    reposts_by_post: dict[str, list] = {}
    my_reposts: dict[str, dict] = {}
    for r in reposts_rows:
        pid = r.get("post_id")
        if not pid:
            continue
        reposts_by_post.setdefault(pid, []).append(r)
        if r.get("user_id") == user["id"]:
            my_reposts[pid] = r

    likes_by_post: dict[str, list] = {}
    for r in friend_likes:
        pid, fuid = r.get("post_id"), r.get("user_id")
        if pid and fuid:
            likes_by_post.setdefault(pid, []).append(fuid)

    def build_bubbles(pid: str) -> list:
        out = []
        seen_u = set()
        # Friends first or self — reposts prioritized over likes
        for r in sorted(reposts_by_post.get(pid, []), key=lambda x: (1 if x.get("user_id") == user["id"] else 0)):
            uid = r.get("user_id")
            if not uid or uid in seen_u or uid not in authors:
                continue
            seen_u.add(uid)
            out.append({"kind": "repost", "note": r.get("note") or "", "is_me": uid == user["id"], "user": pub(authors[uid])})
        for uid in sorted(likes_by_post.get(pid, []), key=lambda x: (1 if x == user["id"] else 0)):
            if uid in seen_u or uid not in authors:
                continue
            seen_u.add(uid)
            out.append({"kind": "like", "note": "", "is_me": uid == user["id"], "user": pub(authors[uid])})
        return out[:8]

    return [{
        "id": p["id"], "type": p.get("type") or "video", "title": p.get("title") or "", "caption": p.get("caption") or "",
        "visibility": p.get("visibility") or "public", "mime": p.get("mime") or "", "duration": p.get("duration") or 0,
        "comments": p.get("comments") or 0, "music": p.get("music") or "", "saved": p["id"] in saved,
        "media_url": public_url(p.get("media_path")), "poster_url": public_url(p.get("poster_path")),
        "views": p.get("views") or 0, "likes": p.get("likes") or 0, "liked": p["id"] in liked,
        "reposts": max(int(p.get("reposts") or 0), len(reposts_by_post.get(p["id"], []))),
        "reposted": p["id"] in my_reposts,
        "repost_note": (my_reposts.get(p["id"]) or {}).get("note") or "",
        "activity_bubbles": build_bubbles(p["id"]),
        "is_sponsored": bool(p.get("is_sponsored")), "cta_label": p.get("cta_label") or "", "cta_url": p.get("cta_url") or "",
        "format": p.get("format") or FORMAT_BY_TYPE.get(p.get("type") or "video", "post"), "allow_download": p.get("allow_download") is not False,
        "ad_placement": p.get("ad_placement") or "none",
        **({"ad_budget": float(p.get("ad_budget") or 0)} if p.get("author_id") == user["id"] else {}),   # budget is private to the creator
        "pinned_comment_id": p.get("pinned_comment_id"),
        "is_ai_generated": bool(p.get("is_ai_generated")), "access_level": p.get("access_level") or "public",
        "ai_summaries_allowed": (authors.get(p.get("author_id")) or {}).get("ai_summaries_allowed") is not False,
        "created_at": p.get("created_at"), "expires_at": p.get("expires_at"), "author": pub(authors.get(p.get("author_id"))),
    } for p in posts]


@app.post("/posts/create")
def create_post(body: PostCreate, user: dict = Depends(current_user)):
    media = valid_path(body.media_path, user)
    poster = valid_path(body.poster_path, user)
    mime = body.mime or ""
    video, image = mime.startswith("video/"), mime.startswith("image/")
    if body.type == "community":                       # text post, optionally with one image
        if not (body.title.strip() or body.caption.strip()):
            raise HTTPException(422, "Write something to share")
        if media and not image:
            raise HTTPException(400, "Community posts can include an image")
    else:
        if not media:
            raise HTTPException(422, "A media file is required")
        if body.type in ("video", "clip") and not video:
            raise HTTPException(400, "A video file is required")
        if body.type == "photo" and not image:
            raise HTTPException(400, "An image file is required")
        if body.type == "story" and not (video or image):
            raise HTTPException(400, "Stories must be a photo or video")
        if body.type != "story" and not body.title.strip():
            raise HTTPException(422, "A title is required")
    fmt = FORMAT_BY_TYPE[body.type]                    # v7: format follows the upload type
    if body.format and body.format != fmt:
        raise HTTPException(422, f"A '{body.type}' upload uses the '{fmt}' format")
    placement = body.ad_placement
    sponsored = bool((body.is_sponsored or placement != "none") and body.type in ("video", "clip", "photo"))   # stories / community posts can't be ads
    if sponsored and placement in ("preroll", "midroll") and body.type != "video":
        raise HTTPException(422, "Pre-roll and mid-roll ads are only for videos")
    placement = (placement if placement != "none" else "feed") if sponsored else "none"
    if sponsored and body.cta_label == "Visit site" and not body.cta_url:
        raise HTTPException(422, "Add the link your 'Visit site' button should open")
    row = {
        "format": fmt, "allow_download": body.allow_download, "ad_placement": placement, "ad_budget": body.ad_budget if sponsored else 0,
        "is_sponsored": sponsored, "cta_label": (body.cta_label or "Watch") if sponsored else "", "cta_url": body.cta_url if sponsored else "",
        "author_id": user["id"], "type": body.type, "title": body.title.strip(), "caption": body.caption.strip(),
        "visibility": "followers" if body.type == "story" else "public" if body.type == "clip" else body.visibility,
        "media_path": media, "poster_path": poster, "mime": mime or None, "duration": body.duration, "size": body.size,
        "music": body.music.strip(),
        "expires_at": iso(now() + timedelta(hours=24)) if body.type == "story" else None,
    }
    if body.is_ai_generated:                           # v20 columns are sent only when used
        row["is_ai_generated"] = True
    if body.access_level != "public":
        if body.access_level == "member_only" and user.get("profile_type") not in ("creator", "business"):
            raise HTTPException(403, "Only Creator and Business accounts can post for members")
        row["access_level"] = body.access_level
    created = rows(table("posts").insert(row))[0]
    return shape_posts([created], user)[0]


def engagement_scores(posts: list) -> dict:
    """YouTube-style ranking: (views*1 + likes*4 + comments*6 + watch_completion*5), decayed by age.
    watch_completion = sum over viewers of the fraction of the video they watched (from watch_history)."""
    ids = [p["id"] for p in posts if p.get("id")]
    done: dict = {}
    if ids:
        try:
            for w in rows(table("watch_history").select("post_id,position,duration").in_("post_id", ids)):
                d = w.get("duration") or 0
                if d > 0:
                    done[w["post_id"]] = done.get(w["post_id"], 0.0) + min(1.0, (w.get("position") or 0) / d)
        except Exception:
            log.exception("watch_history lookup failed in engagement_scores")
    t, out = now(), {}
    for p in posts:
        try:
            hours = max(0.0, (t - parse_ts(p["created_at"])).total_seconds() / 3600)
        except Exception:
            hours = 0.0
        raw = (p.get("views") or 0) * 1 + (p.get("likes") or 0) * 4 + (p.get("comments") or 0) * 6 + done.get(p["id"], 0.0) * 5
        out[p["id"]] = (raw + 1) / ((hours + 2) ** 1.2)      # +1: brand-new posts with no engagement still order by freshness
    return out


def rank_posts(posts: list) -> list:
    if not posts:
        return []
    try:
        scores = engagement_scores(posts)
        return sorted(posts, key=lambda p: scores.get(p["id"], 0.0), reverse=True)
    except Exception:
        log.exception("rank_posts failed; returning unranked posts")
        return list(posts)


def inject_ads(items: list, ads: list, every: int) -> list:
    """Insert a Sponsored post after every `every` organic posts (cycling through the ads). With a short feed, one ad still
    appears at the end so advertisers always get seen."""
    if not ads or not items:
        return items
    out, since, ai = [], 0, 0
    for p in items:
        out.append(p)
        since += 1
        if since >= every:
            out.append(ads[ai % len(ads)]); ai += 1; since = 0
    if ai == 0:
        out.append(ads[0])
    return out


def _secure_shuffle(items: list) -> None:
    for i in range(len(items) - 1, 0, -1):
        j = secrets.randbelow(i + 1)
        items[i], items[j] = items[j], items[i]


def sponsored_pool(types: list, exclude_ids: set, n: int = 8) -> list:
    try:
        ads = rows(table("posts").select("*").eq("is_sponsored", True).eq("ad_placement", "feed").eq("visibility", "public").in_("type", types).order("created_at", desc=True).limit(40))
    except Exception:
        log.exception("sponsored_pool failed")
        return []
    ads = [a for a in ads if a.get("id") not in exclude_ids]
    _secure_shuffle(ads)
    return ads[:n]


@app.get("/posts/feed")
def feed(tab: Literal["recommended", "following", "clips", "stories", "mine", "user", "community", "saved", "explore", "liked", "liked_reels"] = "recommended",
         q: str = Query("", max_length=60), username: str = Query("", max_length=40),
         before: Optional[str] = None, limit: int = Query(30, ge=1, le=60), user: dict = Depends(current_user)):
    uid, followed = user["id"], following_ids(user["id"])

    def base():
        qb = table("posts").select("*")
        if before:
            qb = qb.lt("created_at", before)
        if q.strip():
            qb = qb.ilike("title", f"%{re.sub('[%,]', '', q.strip())}%")
        return qb

    found: list = []
    if tab in ("recommended", "clips", "explore"):
        # v6: engagement-ranked. Pull a recent window of organic posts, rank it, keep the best `limit`,
        # then weave Sponsored posts in (Home grid: every 6 posts, Reels: every 5 reels).
        kinds = {"recommended": ["video", "photo"], "clips": ["clip"], "explore": ["video", "clip", "photo"]}[tab]
        try:
            window = rows(base().eq("visibility", "public").eq("is_sponsored", False).in_("type", kinds).order("created_at", desc=True).limit(max(limit * 3, 90)))
        except Exception:
            log.exception("feed primary window failed for tab=%s; trying without is_sponsored filter", tab)
            try:
                window = rows(base().eq("visibility", "public").in_("type", kinds).order("created_at", desc=True).limit(max(limit * 3, 90)))
            except Exception:
                log.exception("feed fallback window failed for tab=%s", tab)
                window = []
        organic = rank_posts(filter_visible(window, user, set(followed)))[:limit]
        if tab == "explore":
            return {"posts": shape_posts(organic, user)}
        ads = filter_visible(sponsored_pool(["video", "photo", "clip"] if tab == "recommended" else ["clip"], {p["id"] for p in organic}), user, set(followed))
        if q.strip() or user.get("is_platform_premium"):
            ads = []                                   # searches show only real matches
        return {"posts": shape_posts(inject_ads(organic, ads, 6 if tab == "recommended" else 5), user)}
    elif tab in ("liked", "liked_reels"):
        try:
            lids = [r["post_id"] for r in rows(table("post_likes").select("post_id").eq("user_id", uid).order("created_at", desc=True).limit(150))]
            kinds = ["clip"] if tab == "liked_reels" else ["video", "photo"]
            found = filter_visible([p for p in rows(table("posts").select("*").in_("id", lids).in_("type", kinds)) if basic_view(p, user, set(followed))], user, set(followed)) if lids else []
            order = {pid: i for i, pid in enumerate(lids)}
            found.sort(key=lambda p: order.get(p["id"], 1e9))      # most recently liked first
        except Exception:
            log.exception("feed tab=%s failed", tab)
            found = []
        return {"posts": shape_posts(found[:limit], user)}
    elif tab == "following":
        try:
            if followed:
                found += rows(base().in_("author_id", followed).in_("type", ["video", "photo", "clip", "community"]).order("created_at", desc=True).limit(limit))
            found += rows(base().eq("author_id", uid).eq("visibility", "followers").in_("type", ["video", "photo", "clip", "community"]).order("created_at", desc=True).limit(limit))
        except Exception:
            log.exception("feed tab=following failed")
            found = []
    elif tab == "community":
        try:
            found = rows(base().eq("type", "community").eq("visibility", "public").order("created_at", desc=True).limit(limit))
            found += rows(base().eq("type", "community").eq("visibility", "followers").in_("author_id", followed + [uid]).order("created_at", desc=True).limit(limit))
        except Exception:
            log.exception("feed tab=community failed")
            found = []
    elif tab == "saved":
        try:
            sids = [r["post_id"] for r in rows(table("saved_posts").select("post_id").eq("user_id", uid).order("created_at", desc=True).limit(100))]
            found = [p for p in rows(base().in_("id", sids)) if basic_view(p, user, set(followed))] if sids else []
        except Exception:
            log.exception("feed tab=saved failed")
            found = []
    elif tab == "stories":
        try:
            found = rows(base().in_("author_id", followed + [uid]).eq("type", "story").gt("expires_at", iso(now())).order("created_at", desc=True).limit(100))
        except Exception:
            log.exception("feed tab=stories failed")
            found = []
    elif tab == "mine":
        try:
            found = [p for p in rows(base().eq("author_id", uid).order("created_at", desc=True).limit(limit)) if is_live(p)]
        except Exception:
            log.exception("feed tab=mine failed")
            found = []
    elif tab == "user":
        target = get_user_by_name(username)
        if not target or (target["id"] != uid and target["id"] in blocked_pairs(uid)):
            raise HTTPException(404, "User not found")
        try:
            found = [p for p in rows(base().eq("author_id", target["id"]).neq("type", "story").order("created_at", desc=True).limit(limit))
                     if basic_view(p, user, set(followed))]
        except Exception:
            log.exception("feed tab=user failed")
            found = []
    found = filter_visible(found, user, set(followed))      # v8: blocks + private accounts, enforced on the server
    found.sort(key=lambda p: p.get("created_at") or "", reverse=True)
    return {"posts": shape_posts(found[:limit], user)}


def viewable_post(post_id: str, user: dict) -> dict:
    post = first(table("posts").select("*").eq("id", post_id))
    if not post or not can_view(post, user, set(following_ids(user["id"]))):
        raise HTTPException(404, "Post not found")
    return post


@app.post("/posts/like")
def like(body: LikeIn, user: dict = Depends(current_user)):
    post = viewable_post(body.post_id, user)
    existing = first(table("post_likes").select("*").eq("post_id", post["id"]).eq("user_id", user["id"]))
    if existing:
        table("post_likes").delete().eq("post_id", post["id"]).eq("user_id", user["id"]).execute()
    else:
        table("post_likes").insert({"post_id": post["id"], "user_id": user["id"]}).execute()
    total = max(0, (post.get("likes") or 0) + (-1 if existing else 1))
    table("posts").update({"likes": total}).eq("id", post["id"]).execute()
    return {"liked": not existing, "likes": total}


@app.post("/posts/view")
def view(body: ViewIn, user: dict = Depends(current_user)):
    """Log a watch (and resume position) into watch_history; optionally count a view."""
    post = viewable_post(body.post_id, user)
    table("watch_history").upsert({
        "user_id": user["id"], "post_id": post["id"], "watched_at": iso(now()),
        "position": body.position, "duration": body.duration or post.get("duration") or 0,
    }, on_conflict="user_id,post_id").execute()
    views = post.get("views") or 0
    if body.count:
        views += 1
        table("posts").update({"views": views}).eq("id", post["id"]).execute()
    return {"views": views}


@app.get("/history")
def history(limit: int = Query(60, ge=1, le=200), user: dict = Depends(current_user)):
    h = rows(table("watch_history").select("*").eq("user_id", user["id"]).order("watched_at", desc=True).limit(limit))
    if not h:
        return {"items": []}
    followed = set(following_ids(user["id"]))
    posts = {p["id"]: p for p in rows(table("posts").select("*").in_("id", [x["post_id"] for x in h]))}
    visible = filter_visible([posts[x["post_id"]] for x in h if x["post_id"] in posts and basic_view(posts[x["post_id"]], user, followed)], user, followed)
    shaped = {p["id"]: p for p in shape_posts(visible, user)}
    return {"items": [{"post": shaped[x["post_id"]], "position": x["position"], "duration": x["duration"], "watched_at": x["watched_at"]}
                      for x in h if x["post_id"] in shaped]}


@app.delete("/posts/{post_id}")
def delete_post(post_id: str, user: dict = Depends(current_user)):
    post = first(table("posts").select("*").eq("id", check_uuid(post_id)))
    if not post or post["author_id"] != user["id"]:
        raise HTTPException(404, "Post not found")
    table("posts").delete().eq("id", post["id"]).execute()
    remove_files([post.get("media_path"), post.get("poster_path")])
    return {"deleted": True}


# ================================================================== chats
def shape_message(m: dict) -> dict:
    return {"id": m["id"], "conversation_id": m["conversation_id"], "sender_id": m["sender_id"],
            "ciphertext": m["ciphertext"], "iv": m.get("iv") or "", "encrypted": bool(m.get("encrypted", True)),
            "created_at": m["created_at"], "edited_at": m.get("edited_at"), "key_epoch": m.get("key_epoch") or 0}


def membership(conv_id: str, user: dict) -> dict:
    mem = first(table("conversation_members").select("*").eq("conversation_id", conv_id).eq("user_id", user["id"]))
    if not mem:
        raise HTTPException(403, "You are not a member of this conversation")
    return mem


@app.get("/chats")
def list_chats(user: dict = Depends(current_user)):
    mine = rows(table("conversation_members").select("*").eq("user_id", user["id"]))
    if not mine:
        return {"chats": []}
    ids = [m["conversation_id"] for m in mine]
    convs = {c["id"]: c for c in rows(table("conversations").select("*").in_("id", ids))}
    members = rows(table("conversation_members").select("*").in_("conversation_id", ids))
    uids = list({m["user_id"] for m in members} | {m["wrapped_by"] for m in mine if m.get("wrapped_by")})
    people = {u["id"]: u for u in rows(table("users").select("*").in_("id", uids))}
    followed = set(following_ids(user["id"]))
    last_rx: dict = {}  # v17: newest reaction by someone else to one of MY messages, per chat
    try:
        rxs = [x for x in rows(table("message_reactions").select("*").in_("conversation_id", ids).neq("user_id", user["id"])
                               .order("updated_at", desc=True).limit(100)) if x.get("emoji")]
        if rxs:
            my_msgs = {r["id"] for r in rows(table("messages").select("id").in_("id", [x["message_id"] for x in rxs]).eq("sender_id", user["id"]))}
            for x in rxs:
                if x["message_id"] in my_msgs:
                    last_rx.setdefault(x["conversation_id"], {"emoji": x["emoji"], "at": x["updated_at"]})
    except Exception:
        log.exception("latest reactions unavailable")
    out = []
    for m in mine:
        c = convs.get(m["conversation_id"])
        if not c:
            continue
        cm = [x for x in members if x["conversation_id"] == c["id"]]
        shown = [x for x in cm if c["type"] != "channel" or x["role"] == "owner"]
        last = first(table("messages").select("*").eq("conversation_id", c["id"]).order("created_at", desc=True))
        # v17: message request = a direct chat someone I don't follow started, which I haven't answered
        is_request = bool(c["type"] == "direct" and last and c.get("creator_id") != user["id"]
                          and not any(x["user_id"] in followed for x in cm)
                          and not first(table("messages").select("id").eq("conversation_id", c["id"]).eq("sender_id", user["id"])))
        c_set = c.get("settings") if isinstance(c.get("settings"), dict) else {}
        out.append({
            "is_request": is_request, "last_reaction": last_rx.get(c["id"]),
            "id": c["id"], "type": c["type"], "title": c.get("title") or "", "description": c.get("description") or "",
            "creator_id": c.get("creator_id"),
            "avatar_decor_id": c.get("avatar_decor_id") or c_set.get("avatar_decor_id") or None,
            "banner_id": c.get("banner_id") or c_set.get("banner_id") or None,
            "created_at": c["created_at"], "last_message_at": c.get("last_message_at") or c["created_at"],
            "pinned_message_id": c.get("pinned_message_id"), "key_epoch": c.get("key_epoch") or 0,
            "needs_rotation": bool(c.get("needs_rotation")), "my_role": m["role"], "wrapped_key": m.get("wrapped_key"),
            "wrapped_by": pub(people.get(m.get("wrapped_by")), key=True), "member_count": len(cm),
            "members": [{**pub(people[x["user_id"]], key=True), **presence_view(people[x["user_id"]], user), "role": x["role"]} for x in shown if x["user_id"] in people],
            "last_message": shape_message(last) if last else None,
        })
    out.sort(key=lambda c: c["last_message_at"], reverse=True)
    return {"chats": out}


@app.post("/chats/create")
def create_chat(body: ChatCreate, user: dict = Depends(current_user)):
    me_id, names = user["id"], []
    for m in body.members:
        n = normalize_username_input(m.username)
        if n and n != user["username"] and n not in names:
            names.append(n)
    if body.type == "channel":
        if not body.title.strip():
            raise HTTPException(422, "A channel name is required")
        names = []
    elif not names:
        raise HTTPException(422, "Add at least one other member")
    if body.type == "direct" and len(names) != 1:
        raise HTTPException(422, "A direct chat has exactly one other person")
    if body.type == "group" and not body.title.strip():
        raise HTTPException(422, "A group name is required")

    people = {u["username"]: u for u in rows(table("users").select("*").in_("username", names))} if names else {}
    missing = [n for n in names if n not in people or not people[n]["is_verified"]]
    if missing:
        raise HTTPException(404, "User not found: " + ", ".join(missing))

    blocked = blocked_pairs(me_id)
    for n in names:                                    # v8: a block in either direction prevents any new chat
        if people[n]["id"] in blocked:
            raise HTTPException(403, f"You can't message @{n}")

    direct_key = None
    if body.type == "direct":
        direct_key = "|".join(sorted([me_id, people[names[0]]["id"]]))
        existing = first(table("conversations").select("*").eq("direct_key", direct_key))
        if existing:
            return {"id": existing["id"], "existing": True}

    for n in names:                                    # v8: honour each person's 'who can message me' setting
        deny = dm_denied(user, people[n])
        if deny:
            raise HTTPException(403, deny)
    # v8: chat keys are no longer supplied at creation. The first device that opens the chat generates the epoch-1 key and
    # wraps it for every member device (POST /e2ee/chats/{id}/rotate); the placeholder below is unused.
    keys = {normalize_username_input(m.username): m.wrapped_key for m in body.members}
    conv = rows(table("conversations").insert({
        "type": body.type, "title": body.title.strip(), "description": body.description.strip(),
        "creator_id": me_id, "direct_key": direct_key,
    }))[0]
    base = {"conversation_id": conv["id"], "wrapped_by": me_id}
    table("conversation_members").insert({**base, "user_id": me_id, "role": "owner", "wrapped_key": body.my_wrapped_key or "e2ee"}).execute()
    for n in names:
        table("conversation_members").insert({**base, "user_id": people[n]["id"], "role": "member", "wrapped_key": keys.get(n) or "e2ee"}).execute()
    return {"id": conv["id"], "existing": False}


@app.get("/chats/{conversation_id}/messages")
def chat_messages(conversation_id: str, before: Optional[str] = None, limit: int = Query(100, ge=1, le=200), user: dict = Depends(current_user)):
    cid = check_uuid(conversation_id)
    membership(cid, user)
    qb = table("messages").select("*").eq("conversation_id", cid)
    if before:
        qb = qb.lt("created_at", before)
    msgs = rows(qb.order("created_at", desc=True).limit(limit))
    reacts: dict = {}
    if msgs:
        for rx in rows(table("message_reactions").select("*").in_("message_id", [m["id"] for m in msgs])):
            if rx.get("emoji"):
                reacts.setdefault(rx["message_id"], []).append({"user_id": rx["user_id"], "emoji": rx["emoji"]})
    return {"messages": [{**shape_message(m), "reactions": reacts.get(m["id"], [])} for m in reversed(msgs)]}


@app.post("/chats/send")
def send_message(body: SendIn, request: Request, user: dict = Depends(current_user)):
    limiter.hit(f"send:{user['id']}", 60, 60)
    mem = membership(body.conversation_id, user)
    conv = first(table("conversations").select("*").eq("id", body.conversation_id))
    if not conv:
        raise HTTPException(404, "Conversation not found")
    if conv["type"] == "channel":
        if mem["role"] not in ("owner", "admin"):
            raise HTTPException(403, "Only channel admins can post")
        encrypted, iv = False, ""  # channels are public broadcasts (plaintext)
    else:
        if not body.iv:
            raise HTTPException(422, "Messages in chats must be end-to-end encrypted")
        encrypted, iv = True, body.iv
        if conv["type"] == "direct":                    # v8: blocked pairs cannot exchange messages in an existing chat either
            peer = first(table("conversation_members").select("user_id").eq("conversation_id", conv["id"]).neq("user_id", user["id"]))
            if peer and peer["user_id"] in blocked_pairs(user["id"]):
                raise HTTPException(403, "You can't message this account")
        cur = conv.get("key_epoch") or 0
        # v11: epoch 0 = conversation-derived fallback key (NOT end-to-end), used when a member has no usable device key
        if body.key_epoch != 0:
            if conv.get("needs_rotation"):
                raise HTTPException(409, "rotation_required: the chat key must be rotated first")
            if body.key_epoch != cur:
                raise HTTPException(409, "stale_epoch: the chat key changed, refresh and try again")
    msg = rows(table("messages").insert({
        "conversation_id": conv["id"], "sender_id": user["id"], "ciphertext": body.ciphertext, "iv": iv, "encrypted": encrypted,
        "key_epoch": 0 if conv["type"] == "channel" else body.key_epoch,
    }))[0]
    table("conversations").update({"last_message_at": msg["created_at"]}).eq("id", conv["id"]).execute()
    return shape_message(msg)


@app.post("/chats/{conversation_id}/join")
def join_channel(conversation_id: str, user: dict = Depends(current_user)):
    cid = check_uuid(conversation_id)
    conv = first(table("conversations").select("*").eq("id", cid))
    if not conv or conv["type"] != "channel":
        raise HTTPException(404, "Channel not found")
    table("conversation_members").upsert({"conversation_id": cid, "user_id": user["id"], "role": "subscriber"},
                                         on_conflict="conversation_id,user_id").execute()
    return {"joined": True}


@app.delete("/chats/{conversation_id}")
def leave_chat(conversation_id: str, user: dict = Depends(current_user)):
    """Leave a conversation. When the last member leaves, it is deleted with its messages."""
    cid = check_uuid(conversation_id)
    membership(cid, user)
    table("conversation_members").delete().eq("conversation_id", cid).eq("user_id", user["id"]).execute()
    table("key_wraps").delete().eq("conversation_id", cid).eq("user_id", user["id"]).execute()
    if not rows(table("conversation_members").select("user_id").eq("conversation_id", cid).limit(1)):
        table("conversations").delete().eq("id", cid).execute()
    else:
        # v8: membership changed -> the next member to open the chat rotates the key so the leaver can't read new messages
        table("conversations").update({"needs_rotation": True}).eq("id", cid).neq("type", "channel").execute()
    return {"left": True}


@app.get("/channels/discover")
def discover_channels(q: str = Query("", max_length=40), user: dict = Depends(current_user)):
    qb = table("conversations").select("*").eq("type", "channel")
    q = re.sub(r"[%,]", "", q.strip())
    if q:
        qb = qb.ilike("title", f"%{q}%")
    found = rows(qb.order("created_at", desc=True).limit(30))
    mine = {m["conversation_id"] for m in rows(table("conversation_members").select("*").eq("user_id", user["id"]))}
    owners = {u["id"]: u for u in rows(table("users").select("*").in_("id", list({c["creator_id"] for c in found if c.get("creator_id")})))} if found else {}
    return {"channels": [{"id": c["id"], "title": c["title"], "description": c.get("description") or "",
                          "owner": pub(owners.get(c["creator_id"])), "joined": c["id"] in mine} for c in found]}


# ====================================================== social (comments, saves, notes, reactions)
from types import SimpleNamespace  # noqa: E402

import social  # noqa: E402

_helpers = SimpleNamespace(
    current_user=current_user, pub=pub, rows=rows, first=first, table=table, now=now, iso=iso, limiter=limiter,
    following_ids=following_ids, viewable_post=viewable_post, shape_posts=shape_posts, membership=membership, valid_path=valid_path,
    blocked_pairs=blocked_pairs, get_user=get_user, get_user_by_name=get_user_by_name, dm_denied=dm_denied,
    parse_ts=parse_ts, filter_visible=filter_visible, private_ids=private_ids, me_shape=me_shape,
    is_admin=is_admin_user, is_premium=is_premium_user,
    sponsored_pool=sponsored_pool, inject_ads=inject_ads, rank_posts=rank_posts, refresh_interest=lambda uid: None,
)
import notes_engine  # v23: 24h ephemeral notes; registered BEFORE social so these routes win over the legacy notes block there
app.include_router(notes_engine.build_router(_helpers))
app.include_router(social.build_router(_helpers))

import e2ee_safety  # noqa: E402  (v8: E2EE key management, blocks, reports, follow requests, group members)

app.include_router(e2ee_safety.build_router(_helpers))

import v25_engine  # noqa: E402  (v25: channel pictures, group stories, Deezer proxy)

app.include_router(v25_engine.build_router(_helpers))

try:  # v37: 8-layer Aurora AI orchestrator (/ai/aurora/chat, /ai/chat, /ai/aurora/help)
    import aurora_ai  # noqa: E402

    app.include_router(aurora_ai.build_router(_helpers))
except Exception:
    log.exception("v37 Aurora AI endpoints disabled")

try:  # v12: Gemini-backed /ai/* endpoints. Optional: a failure here must never take sign-in down.
    import ai_service  # noqa: E402

    app.include_router(ai_service.build_router(_helpers))
except Exception:
    log.exception("AI endpoints disabled")

try:  # v19: ingestion, recommendations, video chat, comment topics, dubbing hooks
    import ai_pipeline  # noqa: E402

    app.include_router(ai_pipeline.build_router(_helpers))
except Exception:
    log.exception("v19 AI endpoints disabled")

app.include_router(platform_engine.build_router(_helpers))   # v20

try:  # v26: Video Live + Reels Live (Twitch-style). Optional: a failure here must never take the rest of the API down.
    import v26_live_engine  # noqa: E402

    app.include_router(v26_live_engine.build_router(_helpers))
except Exception:
    log.exception("v26 live endpoints disabled")


try:  # v27: Loka Orbs wallet, shop + cosmetics, gifts, quests, Razorpay top-ups. Optional: must never take the rest of the API down.
    import v27_orbs_engine  # noqa: E402

    app.include_router(v27_orbs_engine.build_router(_helpers))
except Exception:
    log.exception("v27 orbs endpoints disabled")

try:  # v31: Hybrid R2/B2 presigned upload, on-demand AI cache guardrails, shared sticker packs.
    import v31_media_engine  # noqa: E402

    app.include_router(v31_media_engine.build_router(_helpers))
except Exception:
    log.exception("v31 media/ai/sticker endpoints disabled")


_raw_cosmetics_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "raw_cosmetics")
if os.path.isdir(_raw_cosmetics_dir):
    from fastapi.staticfiles import StaticFiles  # noqa: E402
    app.mount("/cosmetics_media", StaticFiles(directory=_raw_cosmetics_dir), name="cosmetics_media")
else:
    import urllib.parse  # noqa: E402
    from fastapi.responses import RedirectResponse  # noqa: E402

    @app.get("/cosmetics_media/{file_path:path}")
    def cosmetics_media_redirect(file_path: str):
        cdn_base = (os.getenv("COSMETICS_CDN_URL") or "").strip().rstrip("/")
        if not cdn_base:
            sb_url = _supabase_url()
            if sb_url:
                bucket = (os.getenv("COSMETICS_BUCKET") or "cosmetics").strip() or "cosmetics"
                cdn_base = f"{sb_url}/storage/v1/object/public/{urllib.parse.quote(bucket, safe='')}"
        if not cdn_base or ".." in file_path:
            raise HTTPException(404, "Cosmetic asset not found")
        safe_rel = "/".join(urllib.parse.quote(part, safe="") for part in file_path.strip("/").split("/") if part)
        if not safe_rel:
            raise HTTPException(404, "Cosmetic asset not found")
        return RedirectResponse(f"{cdn_base}/{safe_rel}", status_code=307)
