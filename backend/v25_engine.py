"""v25: channel/group pictures, group stories, persisted group/channel settings, reporting, AI image hook, and Deezer proxy."""
import logging
import os
from datetime import timedelta
from typing import Literal, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from database import public_url
from models import check_uuid
from redis_cache import cache

try:
    from http_pool import CircuitOpenError, safe_sync_request
except ImportError:  # pragma: no cover
    CircuitOpenError = RuntimeError
    safe_sync_request = None

log = logging.getLogger("lokachat")
MANAGERS = ("owner", "admin")

_MEM_CONV_SETTINGS: dict[str, dict] = {}
_MEM_USER_SETTINGS: dict[tuple[str, str], dict] = {}

DEFAULT_CONV_SETTINGS = {
    "public_channel": True,
    "profile_privacy": True,
    "group_reactions": True,
    "disappearing_sec": 0,
    "restricted_chat": False,
    "avatar_decor_id": "",  # the group/channel's own decor, never a member's
    "banner_id": "",        # the group/channel's own nameplate
}

DEFAULT_USER_SETTINGS = {
    "muted": False,
    "media_visibility": "default",
    "chat_lock": False,
    "restricted_local": False,
}


class PictureIn(BaseModel):
    path: str = Field(min_length=3, max_length=300)


class StoryIn(BaseModel):
    path: str = Field(min_length=3, max_length=300)
    mime: str = Field(pattern=r"^(image|video)/[\w.+-]+$", max_length=60)


class ChannelSettingsIn(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=60)
    description: Optional[str] = Field(default=None, max_length=300)
    public_channel: Optional[bool] = None
    profile_privacy: Optional[bool] = None
    group_reactions: Optional[bool] = None
    disappearing_sec: Optional[int] = Field(default=None, ge=0, le=7776000)
    restricted_chat: Optional[bool] = None
    muted: Optional[bool] = None
    media_visibility: Optional[Literal["default", "show", "hide"]] = None
    chat_lock: Optional[bool] = None
    restricted_local: Optional[bool] = None
    avatar_decor_id: Optional[str] = Field(default=None, max_length=80)
    banner_id: Optional[str] = Field(default=None, max_length=80)


class MemberRoleIn(BaseModel):
    role: Literal["admin", "member"]


class ConversationReportIn(BaseModel):
    reason: Literal["spam", "harassment", "hate", "violence", "nudity", "scam", "self_harm", "impersonation", "other"] = "other"
    details: str = Field(default="", max_length=1000)


class AiImageIn(BaseModel):
    prompt: str = Field(min_length=2, max_length=500)
    style: str = Field(default="aurora", max_length=40)


def _dict(val) -> dict:
    return dict(val) if isinstance(val, dict) else {}


def build_router(h):
    r = APIRouter()
    me = Depends(h.current_user)

    def is_manager(conv: dict, role, uid: str) -> bool:
        return (
            str(role or "").strip().lower() in MANAGERS
            or uid in (conv.get("owner_id"), conv.get("created_by"), conv.get("creator_id"))
        )

    def conv_or_404(conversation_id: str) -> dict:
        try:
            cid = check_uuid(conversation_id)
        except ValueError:
            raise HTTPException(404, "Conversation not found")
        conv = h.first(h.table("conversations").select("*").eq("id", cid))
        if not conv or conv["type"] not in ("group", "channel"):
            raise HTTPException(404, "Conversation not found")
        return conv

    def manager(conversation_id: str, user: dict) -> str:
        conv = conv_or_404(conversation_id)
        mem = h.membership(conv["id"], user)
        if not is_manager(conv, mem.get("role"), user["id"]):
            raise HTTPException(403, "Only admins can do that")
        return conv["id"]

    def merged_settings(conv: dict, mem: dict, uid: str) -> dict:
        cid = conv["id"]
        cs = {**DEFAULT_CONV_SETTINGS, **_MEM_CONV_SETTINGS.get(cid, {}), **_dict(conv.get("settings"))}
        for col in ("avatar_decor_id", "banner_id"):
            if conv.get(col) and not cs.get(col):
                cs[col] = conv.get(col) or ""
        us = {**DEFAULT_USER_SETTINGS, **_MEM_USER_SETTINGS.get((cid, uid), {}), **_dict(mem.get("settings"))}
        return {**cs, **us}

    def conv_cos_value(conv: dict, ms: dict, col: str) -> Optional[str]:
        return conv.get(col) or ms.get(col) or None

    @r.get("/v25/channels/meta")
    def meta(user: dict = me):
        """Picture, permission, member count, persisted settings, and live stories for every group/channel."""
        mine = h.rows(h.table("conversation_members").select("*").eq("user_id", user["id"]))
        # this user's "Clear chat" cutoffs, for every conversation including DMs
        cleared = {}
        for m in mine:
            mid = m["conversation_id"]
            at = _dict(m.get("settings")).get("cleared_at") or _MEM_USER_SETTINGS.get((mid, user["id"]), {}).get("cleared_at")
            if at:
                cleared[mid] = at
        if not mine:
            return {"items": [], "cleared": cleared}
        mem_by_cid = {m["conversation_id"]: m for m in mine}
        convs = [c for c in h.rows(h.table("conversations").select("*").in_("id", list(mem_by_cid))) if c["type"] in ("group", "channel")]
        if not convs:
            return {"items": [], "cleared": cleared}
        ids = [c["id"] for c in convs]
        counts: dict[str, int] = {}
        try:
            for row in h.rows(h.table("conversation_members").select("conversation_id").in_("conversation_id", ids)):
                counts[row["conversation_id"]] = counts.get(row["conversation_id"], 0) + 1
        except Exception:
            log.exception("member count lookup failed")
        stories_by_cid: dict[str, list] = {}
        try:
            stories = h.rows(h.table("channel_stories").select("*").in_("conversation_id", ids)
                             .gt("expires_at", h.iso(h.now())).order("created_at").limit(300))
            for s in stories:
                stories_by_cid.setdefault(s["conversation_id"], []).append({
                    "id": s["id"], "url": public_url(s["media_path"]), "mime": s["mime"], "created_at": s["created_at"],
                })
        except Exception:
            log.exception("channel_stories unavailable")
        out_items = []
        for c in convs:
            ms = merged_settings(c, mem_by_cid[c["id"]], user["id"])
            out_items.append({
                "id": c["id"],
                "type": c["type"],
                "title": c.get("title") or "",
                "description": c.get("description") or "",
                "created_at": c.get("created_at"),
                "member_count": counts.get(c["id"], 1),
                "avatar_url": public_url(c.get("avatar_path")),
                "avatar_decor_id": conv_cos_value(c, ms, "avatar_decor_id"),
                "banner_id": conv_cos_value(c, ms, "banner_id"),
                "can_manage": is_manager(c, mem_by_cid[c["id"]].get("role"), user["id"]),
                "settings": ms,
                "stories": stories_by_cid.get(c["id"], []),
            })
        return {"cleared": cleared, "items": out_items}

    def save_settings_impl(conversation_id: str, body: ChannelSettingsIn, user: dict):
        conv = conv_or_404(conversation_id)
        cid = conv["id"]
        mem = h.membership(cid, user)
        can_mgr = is_manager(conv, mem.get("role"), user["id"])

        conv_patch = {}
        if body.title is not None:
            if not can_mgr:
                raise HTTPException(403, "Only admins can edit the name")
            t = body.title.strip()
            if not t:
                raise HTTPException(422, "Name cannot be empty")
            conv_patch["title"] = t
        if body.description is not None:
            if not can_mgr:
                raise HTTPException(403, "Only admins can edit the description")
            conv_patch["description"] = body.description.strip()

        conv_keys = ("public_channel", "profile_privacy", "group_reactions", "disappearing_sec", "restricted_chat", "avatar_decor_id", "banner_id")
        conv_settings_delta = {}
        for k in conv_keys:
            val = getattr(body, k)
            if val is not None:
                if not can_mgr:
                    raise HTTPException(403, "Only admins can change this setting")
                conv_settings_delta[k] = val

        if conv_settings_delta:
            cur_cs = {**DEFAULT_CONV_SETTINGS, **_MEM_CONV_SETTINGS.get(cid, {}), **_dict(conv.get("settings"))}
            cur_cs.update(conv_settings_delta)
            _MEM_CONV_SETTINGS[cid] = cur_cs
            conv_patch["settings"] = cur_cs

        if conv_patch:
            try:
                h.table("conversations").update(conv_patch).eq("id", cid).execute()
            except Exception as exc:
                # If v31 migration hasn't been applied yet, still persist title/description directly.
                if "settings" in conv_patch:
                    fallback_patch = {k: v for k, v in conv_patch.items() if k != "settings"}
                    if fallback_patch:
                        h.table("conversations").update(fallback_patch).eq("id", cid).execute()
                    log.warning("conversations.settings column unavailable (%s); kept in memory", exc)
                else:
                    raise
            for col in ("avatar_decor_id", "banner_id"):
                if col in conv_settings_delta:
                    try:
                        h.table("conversations").update({col: conv_settings_delta[col] or None}).eq("id", cid).execute()
                    except Exception:
                        pass

        user_keys = ("muted", "media_visibility", "chat_lock", "restricted_local")
        user_settings_delta = {k: getattr(body, k) for k in user_keys if getattr(body, k) is not None}
        if user_settings_delta:
            cur_us = {**DEFAULT_USER_SETTINGS, **_MEM_USER_SETTINGS.get((cid, user["id"]), {}), **_dict(mem.get("settings"))}
            cur_us.update(user_settings_delta)
            _MEM_USER_SETTINGS[(cid, user["id"])] = cur_us
            try:
                h.table("conversation_members").update({"settings": cur_us}).eq("conversation_id", cid).eq("user_id", user["id"]).execute()
            except Exception as exc:
                log.warning("conversation_members.settings column unavailable (%s); kept in memory", exc)

        fresh_conv = h.first(h.table("conversations").select("*").eq("id", cid)) or conv
        fresh_mem = h.first(h.table("conversation_members").select("*").eq("conversation_id", cid).eq("user_id", user["id"])) or mem
        ms = merged_settings(fresh_conv, fresh_mem, user["id"])
        return {
            "ok": True,
            "id": cid,
            "title": fresh_conv.get("title") or "",
            "description": fresh_conv.get("description") or "",
            "avatar_decor_id": conv_cos_value(fresh_conv, ms, "avatar_decor_id"),
            "banner_id": conv_cos_value(fresh_conv, ms, "banner_id"),
            "can_manage": can_mgr,
            "settings": ms,
        }

    @r.patch("/v25/channels/{conversation_id}/settings")
    @r.put("/v25/channels/{conversation_id}/settings")
    @r.patch("/chats/{conversation_id}/settings")
    def update_channel_settings(conversation_id: str, body: ChannelSettingsIn, user: dict = me):
        return save_settings_impl(conversation_id, body, user)

    @r.post("/v25/channels/{conversation_id}/members/{target_user_id}/role")
    def set_member_role(conversation_id: str, target_user_id: str, body: MemberRoleIn, user: dict = me):
        cid = manager(conversation_id, user)
        try:
            tid = check_uuid(target_user_id)
        except ValueError:
            raise HTTPException(404, "User not found")
        if tid == user["id"]:
            raise HTTPException(400, "You cannot change your own role here")
        target_mem = h.first(h.table("conversation_members").select("*").eq("conversation_id", cid).eq("user_id", tid))
        if not target_mem:
            raise HTTPException(404, "Member not found")
        if target_mem.get("role") == "owner":
            raise HTTPException(403, "Cannot change the group owner's role")
        h.table("conversation_members").update({"role": body.role}).eq("conversation_id", cid).eq("user_id", tid).execute()
        return {"ok": True, "user_id": tid, "role": body.role}

    @r.post("/v25/channels/{conversation_id}/report")
    def report_conversation(conversation_id: str, body: ConversationReportIn, user: dict = me):
        conv = conv_or_404(conversation_id)
        cid = conv["id"]
        if conv["type"] == "group":
            h.membership(cid, user)
        try:
            already = h.first(h.table("reports").select("*").eq("reporter_id", user["id"])
                              .eq("target_type", "conversation").eq("target_id", cid).eq("status", "open"))
            if not already:
                h.table("reports").insert({
                    "reporter_id": user["id"],
                    "target_type": "conversation",
                    "target_id": cid,
                    "reason": body.reason,
                    "details": body.details,
                }).execute()
        except Exception as exc:
            log.warning("conversation report fallback (%s)", exc)
        return {"reported": True, "id": cid}

    @r.post("/v25/ai/image")
    def generate_ai_image(body: AiImageIn, user: dict = me):
        """Generate an AI image via Gemini image generation if configured on the server."""
        h.limiter.hit(f"ai-img:{user['id']}", 15, 3600)
        key = os.getenv("GEMINI_API_KEY", "").strip()
        if not key:
            raise HTTPException(503, "AI image generation is not configured on the server")
        model = os.getenv("GEMINI_IMAGE_MODEL", "gemini-2.0-flash-preview-image-generation").strip()
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        prompt = f"{body.prompt.strip()} (style: {body.style.strip()}, high craft digital art)"
        payload = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"responseModalities": ["TEXT", "IMAGE"]},
        }
        try:
            if safe_sync_request is not None:
                res = safe_sync_request("gemini_image", "POST", url, json=payload, headers={"x-goog-api-key": key}, timeout=8.0)
            else:
                res = httpx.post(url, json=payload, headers={"x-goog-api-key": key}, timeout=8.0)
        except CircuitOpenError:
            raise HTTPException(503, "AI image service is temporarily busy")
        except httpx.HTTPError:
            raise HTTPException(502, "AI image service unreachable")
        if res.status_code >= 400:
            raise HTTPException(502, f"AI image service unavailable ({res.status_code})")
        try:
            parts = res.json()["candidates"][0]["content"]["parts"]
            for p in parts:
                inline = p.get("inlineData") or p.get("inline_data")
                if inline and inline.get("data"):
                    return {"mime": inline.get("mimeType") or inline.get("mime_type") or "image/png", "data": inline["data"]}
        except (KeyError, IndexError, ValueError, TypeError):
            pass
        raise HTTPException(502, "AI image service returned no image")

    @r.post("/v25/chats/{conversation_id}/clear")
    @r.delete("/chats/{conversation_id}/messages")  # older frontends: now one-sided too
    def clear_chat_messages(conversation_id: str, user: dict = me):
        """One-sided clear: store this member's cutoff. Messages are never deleted."""
        try:
            cid = check_uuid(conversation_id)
        except ValueError:
            raise HTTPException(404, "Conversation not found")
        h.membership(cid, user)
        mem = h.first(h.table("conversation_members").select("*").eq("conversation_id", cid).eq("user_id", user["id"])) or {}
        try:
            last = h.rows(h.table("messages").select("created_at").eq("conversation_id", cid).order("created_at", desc=True).limit(1))
        except Exception:
            log.exception("latest message lookup failed")
            last = []
        cutoff = last[0]["created_at"] if last else h.iso(h.now())
        cur = {**_MEM_USER_SETTINGS.get((cid, user["id"]), {}), **_dict(mem.get("settings")), "cleared_at": cutoff}
        _MEM_USER_SETTINGS[(cid, user["id"])] = cur
        persisted = True
        try:
            h.table("conversation_members").update({"settings": cur}).eq("conversation_id", cid).eq("user_id", user["id"]).execute()
        except Exception as exc:
            persisted = False
            log.warning("conversation_members.settings column unavailable (%s); kept in memory", exc)
        return {"cleared": True, "scope": "me", "cleared_at": cutoff, "persisted": persisted}

    @r.put("/v25/channels/{conversation_id}/avatar")
    def set_picture(conversation_id: str, body: PictureIn, user: dict = me):
        cid = manager(conversation_id, user)
        path = h.valid_path(body.path, user)
        if path and path.lower().endswith(".gif") and not (user.get("is_premium") or user.get("is_platform_premium")):
            raise HTTPException(403, "Animated GIF avatars require Aurora Premium")
        h.table("conversations").update({"avatar_path": path}).eq("id", cid).execute()
        return {"avatar_url": public_url(path)}

    @r.post("/v25/channels/{conversation_id}/stories")
    def add_story(conversation_id: str, body: StoryIn, user: dict = me):
        cid = manager(conversation_id, user)
        h.table("channel_stories").insert({
            "conversation_id": cid, "author_id": user["id"], "media_path": h.valid_path(body.path, user),
            "mime": body.mime, "expires_at": h.iso(h.now() + timedelta(hours=24)),
        }).execute()
        return {"ok": True}

    @r.get("/music/deezer")
    def deezer(mode: str = Query("foryou", pattern="^(foryou|trending)$"), user: dict = me):
        """Server-side proxy (Deezer sends no CORS headers). Preview links expire, so the app only uses these
        results as recommendations and swaps in the matching iTunes preview when a track is chosen."""
        ck = f"music:deezer:{mode}"
        cached = cache.get_json(ck)
        if isinstance(cached, dict) and "tracks" in cached:
            return cached
        url, params = ("https://api.deezer.com/chart/0/tracks", {"limit": 25}) if mode == "trending" \
            else ("https://api.deezer.com/search", {"q": "top hits", "limit": 25})
        try:
            if safe_sync_request is not None:
                res = safe_sync_request("deezer", "GET", url, params=params, timeout=5.5)
            else:
                res = httpx.get(url, params=params, timeout=5.5)
            res.raise_for_status()
            data = res.json().get("data") or []
        except (CircuitOpenError, httpx.HTTPError, ValueError):
            log.exception("deezer unavailable")
            raise HTTPException(502, "Recommendations are unavailable")
        out = {"tracks": [{
            "title": t.get("title") or "", "artist": (t.get("artist") or {}).get("name") or "",
            "cover": (t.get("album") or {}).get("cover_medium") or "", "url": t.get("preview") or "",
            "dur": t.get("duration") or 0,
        } for t in data if t.get("preview") and t.get("title")]}
        cache.set_json(ck, out, ttl=1800)
        return out

    return r
