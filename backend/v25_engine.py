"""v25: channel/group pictures, group stories, and the Deezer proxy for recommended tracks."""
import logging
from datetime import timedelta

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from database import public_url
from models import check_uuid

log = logging.getLogger("lokachat")
MANAGERS = ("owner", "admin")


class PictureIn(BaseModel):
    path: str = Field(min_length=3, max_length=300)


class StoryIn(BaseModel):
    path: str = Field(min_length=3, max_length=300)
    mime: str = Field(pattern=r"^(image|video)/[\w.+-]+$", max_length=60)


def build_router(h):
    r = APIRouter()
    me = Depends(h.current_user)

    def is_manager(conv: dict, role, uid: str) -> bool:
        return (
            str(role or "").strip().lower() in MANAGERS
            or uid in (conv.get("owner_id"), conv.get("created_by"), conv.get("creator_id"))
        )

    def manager(conversation_id: str, user: dict) -> str:
        try:
            cid = check_uuid(conversation_id)
        except ValueError:
            raise HTTPException(404, "Conversation not found")
        mem = h.membership(cid, user)
        conv = h.first(h.table("conversations").select("*").eq("id", cid))
        if not conv or conv["type"] not in ("group", "channel"):
            raise HTTPException(404, "Conversation not found")
        if not is_manager(conv, mem.get("role"), user["id"]):
            raise HTTPException(403, "Only admins can do that")
        return cid

    @r.get("/v25/channels/meta")
    def meta(user: dict = me):
        """Picture, permission and live stories for every group/channel the caller belongs to."""
        mine = h.rows(h.table("conversation_members").select("*").eq("user_id", user["id"]))
        if not mine:
            return {"items": []}
        roles = {m["conversation_id"]: m.get("role") for m in mine}
        convs = [c for c in h.rows(h.table("conversations").select("*").in_("id", list(roles))) if c["type"] in ("group", "channel")]
        if not convs:
            return {"items": []}
        ids = [c["id"] for c in convs]
        stories = h.rows(h.table("channel_stories").select("*").in_("conversation_id", ids)
                         .gt("expires_at", h.iso(h.now())).order("created_at").limit(300))
        return {"items": [{
            "id": c["id"], "type": c["type"], "title": c.get("title") or "",
            "avatar_url": public_url(c.get("avatar_path")),
            "can_manage": is_manager(c, roles.get(c["id"]), user["id"]),
            "stories": [{"id": s["id"], "url": public_url(s["media_path"]), "mime": s["mime"], "created_at": s["created_at"]}
                        for s in stories if s["conversation_id"] == c["id"]],
        } for c in convs]}

    @r.delete("/chats/{conversation_id}/messages")
    def clear_chat_messages(conversation_id: str, user: dict = me):
        """Clear chat history for a conversation (server-side for direct chats or group/channel admins)."""
        try:
            cid = check_uuid(conversation_id)
        except ValueError:
            raise HTTPException(404, "Conversation not found")
        mem = h.membership(cid, user)
        conv = h.first(h.table("conversations").select("*").eq("id", cid))
        if not conv:
            raise HTTPException(404, "Conversation not found")
        if conv["type"] == "direct" or is_manager(conv, mem.get("role"), user["id"]):
            h.table("conversations").update({"pinned_message_id": None}).eq("id", cid).execute()
            h.table("messages").delete().eq("conversation_id", cid).execute()
            return {"cleared": True, "scope": "conversation"}
        return {"cleared": True, "scope": "local"}

    @r.put("/v25/channels/{conversation_id}/avatar")
    def set_picture(conversation_id: str, body: PictureIn, user: dict = me):
        cid = manager(conversation_id, user)
        path = h.valid_path(body.path, user)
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
        url, params = ("https://api.deezer.com/chart/0/tracks", {"limit": 25}) if mode == "trending" \
            else ("https://api.deezer.com/search", {"q": "top hits", "limit": 25})
        try:
            res = httpx.get(url, params=params, timeout=6)
            res.raise_for_status()
            data = res.json().get("data") or []
        except (httpx.HTTPError, ValueError):
            log.exception("deezer unavailable")
            raise HTTPException(502, "Recommendations are unavailable")
        return {"tracks": [{
            "title": t.get("title") or "", "artist": (t.get("artist") or {}).get("name") or "",
            "cover": (t.get("album") or {}).get("cover_medium") or "", "url": t.get("preview") or "",
            "dur": t.get("duration") or 0,
        } for t in data if t.get("preview") and t.get("title")]}

    return r
