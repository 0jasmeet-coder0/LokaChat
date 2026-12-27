"""v23: 24-hour ephemeral Notes (one active note per user).

Postgres (public.ephemeral_notes) is the source of truth; Redis (SETEX note:user:<id> 86400) is a read cache used when
REDIS_URL is set. Every read applies the audience rules on the server. Built by main.py via build_router(helpers).
"""
import json
import logging
import os
import re
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from typing import List, Literal, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from redis_cache import cache as _redis_cache

try:
    from http_pool import CircuitOpenError, safe_sync_request
except ImportError:  # pragma: no cover
    CircuitOpenError = RuntimeError
    safe_sync_request = None

log = logging.getLogger("lokachat")
TTL = 86400
CLIP_MS = 30000
Theme = Literal["default", "gold", "sunset", "midnight", "neon", "pastel", "dual_brand"]
VIBES = ("classic", "heart", "disco", "chill", "fire", "energy", "star")   # known note vibes; anything else falls back to "classic" (never a 422)
Audience = Literal["mutual_followers", "close_friends", "custom_list"]
PROMPTS = {
    "song_of_day": "What's your song of the day?",
    "weekend": "Weekend plans?",
    "hot_take": "Hot take of the day",
    "watching": "Currently watching...",
    "mood_emoji": "Mood in one emoji",
}
# (mood, words/emojis that select it, iTunes search term)
MOODS = [
    ("study", r"study|studying|coding|code|exam|focus|late night|work|💻|📚", "lofi study beats"),
    ("gym", r"gym|workout|lift|run|running|grind|💪|🏋", "workout motivation"),
    ("missing", r"miss|missing|sad|lonely|alone|heartbreak|cry|💔|😢|😭|🥺", "missing you"),
    ("rain", r"rain|rainy|monsoon|drive|driving|road|🌧|☔|🚗", "rainy night drive"),
    ("birthday", r"birthday|hbd|congrats|win|party|celebrate|🎉|🎂|🏆|🥳", "celebration party hits"),
    ("love", r"love|crush|date|❤|😍|🥰", "romantic love songs"),
    ("sleep", r"sleep|tired|night|dream|😴|🌙", "calm sleep acoustic"),
    ("happy", r"happy|good day|vibe|chill|sun|😊|😎|☀", "feel good hits"),
]
DEFAULT_MOOD = ("default", "", "trending hits")


class NoteBody(BaseModel):
    text: str = Field(default="", max_length=60)
    music_track: Optional[dict] = None
    track: Optional[dict] = None                      # older clients: {title, artist, url, cover, start}
    theme_color: Theme = "default"
    vibe: Optional[str] = "classic"                   # tolerant: older/odd clients may send null, "" or an unknown value
    prompt_id: str = Field(default="", max_length=40)
    prompt_question: str = Field(default="", max_length=60)
    audience_type: Audience = "mutual_followers"
    audience_usernames: List[str] = Field(default_factory=list, max_length=100)
    location_tag: str = Field(default="", max_length=40)
    glow: bool = False
    lyric_offset_sec: Optional[float] = Field(default=None, ge=-300, le=3600)
    lyrics: Optional[str] = Field(default=None, max_length=20000)
    synced_lyrics: Optional[str] = Field(default=None, max_length=30000)
    song_title: Optional[str] = Field(default=None, max_length=120)
    song_artist: Optional[str] = Field(default=None, max_length=120)


class LikeBody(BaseModel):
    username: str = Field(min_length=1, max_length=40)
    like: bool = True


class FriendBody(BaseModel):
    username: str = Field(min_length=1, max_length=40)
    add: bool = True


class SettingsBody(BaseModel):
    note_mentions: Literal["everyone", "following", "nobody"]


class SongsBody(BaseModel):
    text: str = Field(default="", max_length=60)


# ------------------------------------------------------------------ pure helpers
def music_url(value) -> str:
    """https preview/artwork hosts only (same list as models._safe_media_url)."""
    s = str(value or "")
    u = urlparse(s)
    host = (u.hostname or "").lower()
    ok = u.scheme == "https" and (host in ("api.audius.co", "apple.com") or host.endswith(".apple.com") or host.endswith(".mzstatic.com"))
    return s if ok and len(s) <= 400 else ""


def clean_track(t: Optional[dict]) -> Optional[dict]:
    if not t:
        return None
    title = str(t.get("title") or "").strip()[:80]
    preview = music_url(t.get("preview_url") or t.get("url"))
    if not title or not preview:
        raise HTTPException(422, "Unsupported music track")
    try:
        start = float(t["start_ms"]) if t.get("start_ms") is not None else float(t.get("start") or 0) * 1000
        start = int(min(max(start, 0), 3_600_000))
    except (TypeError, ValueError, OverflowError):
        start = 0
    out = {"track_id": str(t.get("track_id") or "")[:60], "title": title, "artist": str(t.get("artist") or "").strip()[:80],
            "cover_url": music_url(t.get("cover_url") or t.get("cover")), "preview_url": preview,
            "start_ms": start, "end_ms": start + CLIP_MS}
    try:
        dur = float(t.get("dur") or 0)
        if 0 < dur <= 3600:
            out["dur"] = round(dur, 1)
    except (TypeError, ValueError):
        pass
    try:
        off = t.get("lyric_offset_sec")
        if off is None and t.get("lyric_offset_ms") is not None:
            off = float(t.get("lyric_offset_ms")) / 1000.0
        if off is not None:
            off_val = float(off)
            if -300 <= off_val <= 3600:
                out["lyric_offset_sec"] = round(off_val, 2)
    except (TypeError, ValueError):
        pass
    for lkey, cap in (("lyrics", 20000), ("synced_lyrics", 30000)):
        raw_l = t.get(lkey)
        if isinstance(raw_l, str) and raw_l.strip():
            out[lkey] = raw_l.strip()[:cap]
    return out


def legacy_track(t: Optional[dict]) -> Optional[dict]:
    """The {title, artist, url, cover, start, len} shape the existing players read."""
    if not t:
        return None
    return {"title": t["title"], "artist": t["artist"], "url": t["preview_url"], "cover": t["cover_url"],
            "start": t["start_ms"] / 1000, "len": CLIP_MS / 1000}


def mood_of(text: str):
    low = (text or "").lower()
    for mood in MOODS:
        # words must start at a word boundary ("win" must not match "rewind"); emojis match anywhere
        for k in mood[1].split("|"):
            if re.search((r"\b" if k[0].isascii() else "") + k + (r"\b" if k == "win" else ""), low):
                return mood
    return DEFAULT_MOOD


def tray_score(dm: float, close: bool, age_s: float, music_or_unseen: bool) -> float:
    recency = max(0.0, 1.0 - max(0.0, age_s) / TTL)
    return round(0.35 * dm + 0.30 * close + 0.20 * recency + 0.15 * music_or_unseen, 4)


def can_see(viewer: str, rec: dict, mutual: bool, private: bool, close_set: set) -> bool:
    if rec["user_id"] == viewer:
        return True
    if private and not mutual:
        return False
    aud = rec.get("audience_type") or "mutual_followers"
    if aud == "close_friends":
        return viewer in close_set
    if aud == "custom_list":
        return viewer in (rec["payload"].get("audience_ids") or [])
    return mutual


# ------------------------------------------------------------------ Redis (dual-engine: Upstash / Redis / RAM fallback)
def cache_get(key: str):
    return _redis_cache.get_json(key)


def cache_set(key: str, value, ttl: int) -> None:
    _redis_cache.set_json(key, value, ttl=ttl)


def cache_drop(key: str) -> None:
    """Invalidation must succeed, otherwise a deleted / re-restricted note could still be served from the cache."""
    _redis_cache.delete(key)


def itunes(term: str) -> list:
    ck = "songs:" + term
    cached = cache_get(ck)
    if cached:
        return cached
    out = []
    try:
        params = {"media": "music", "entity": "song", "limit": 6, "term": term}
        if safe_sync_request is not None:
            res = safe_sync_request("itunes", "GET", "https://itunes.apple.com/search", timeout=5.0, params=params)
        else:
            import httpx
            res = httpx.get("https://itunes.apple.com/search", timeout=5.0, params=params)
        for x in res.json().get("results", []):
            if x.get("previewUrl") and x.get("trackName"):
                try:
                    out.append(clean_track({"track_id": x.get("trackId"), "title": x["trackName"], "artist": x.get("artistName"),
                                            "preview_url": x["previewUrl"],
                                            "cover_url": (x.get("artworkUrl100") or "").replace("100x100", "200x200")}))
                except HTTPException:
                    pass
    except Exception:
        log.warning("song search failed")
    if out:
        cache_set(ck, out, 3600)
    return out


def fetch_lrclib(title: str, artist: str = "") -> Optional[dict]:
    """Cached proxy for lrclib.net synced/plain lyrics with 5s timeout + circuit breaker."""
    t = (title or "").strip()[:120]
    a = (artist or "").strip()[:120]
    if not t:
        return None
    ck = f"lrclib:{t.lower()}:{a.lower()}"
    cached = cache_get(ck)
    if cached is not None:
        return cached
    try:
        url = "https://lrclib.net/api/get" if a else "https://lrclib.net/api/search"
        params = {"track_name": t, "artist_name": a} if a else {"q": t}
        if safe_sync_request is not None:
            res = safe_sync_request("lrclib", "GET", url, timeout=5.0, params=params)
        else:
            import httpx
            res = httpx.get(url, timeout=5.0, params=params)
        if res.status_code != 200:
            return None
        data = res.json()
        item = data[0] if isinstance(data, list) and data else (data if isinstance(data, dict) else None)
        if not item:
            return None
        out = {
            "trackName": item.get("trackName") or t,
            "artistName": item.get("artistName") or a,
            "plainLyrics": item.get("plainLyrics") or "",
            "syncedLyrics": item.get("syncedLyrics") or "",
        }
        cache_set(ck, out, 3600)
        return out
    except Exception:
        log.warning("lrclib lookup failed")
        return None


# ------------------------------------------------------------------ router
def build_router(h):
    r = APIRouter()
    me = Depends(h.current_user)

    def live(rec) -> bool:
        return bool(rec) and h.parse_ts(rec["expires_at"]) > h.now()

    def read_notes(ids: list) -> dict:
        ids = list(dict.fromkeys(ids))
        if not ids:
            return {}
        out = {}
        try:
            cached_rows = _redis_cache.mget_json(["note:user:" + i for i in ids])
            for uid, row in zip(ids, cached_rows):
                if isinstance(row, dict):
                    out[uid] = row
        except Exception:
            out = {}
        missing = [i for i in ids if i not in out]
        if missing:
            for row in h.rows(h.table("ephemeral_notes").select("*").in_("user_id", missing).gt("expires_at", h.iso(h.now()))):
                out[row["user_id"]] = row
                cache_set("note:user:" + row["user_id"], row, TTL)
        return {k: v for k, v in out.items() if live(v)}

    def close_set(uid: str) -> set:
        key = "close_friends:" + uid
        hit = cache_get(key)
        if hit is None:
            hit = [x["friend_id"] for x in h.rows(h.table("close_friends").select("friend_id").eq("user_id", uid))]
            cache_set(key, hit, 3600)
        return set(hit)

    def close_sets_batch(uids: list[str]) -> dict[str, set]:
        """Batched close_friends lookup for multiple authors (eliminates N+1 in visible)."""
        unique = list(dict.fromkeys(u for u in uids if u))
        if not unique:
            return {}
        out: dict[str, set] = {}
        cached = _redis_cache.mget_json(["close_friends:" + u for u in unique])
        missing: list[str] = []
        for u, val in zip(unique, cached):
            if isinstance(val, list):
                out[u] = set(val)
            else:
                missing.append(u)
        if missing:
            grouped: dict[str, list[str]] = {u: [] for u in missing}
            for row in h.rows(h.table("close_friends").select("user_id,friend_id").in_("user_id", missing)):
                grouped.setdefault(row["user_id"], []).append(row["friend_id"])
            for u, friends in grouped.items():
                out[u] = set(friends)
                cache_set("close_friends:" + u, friends, 3600)
        return out

    def follower_ids(uid: str) -> set:
        return {x["follower_id"] for x in h.rows(h.table("follows").select("follower_id").eq("following_id", uid))}

    def users_by_id(ids) -> dict:
        ids = list(ids)
        return {u["id"]: u for u in h.rows(h.table("users").select("*").in_("id", ids))} if ids else {}

    def visible(user: dict):
        """Every note this user may see: (records, authors, my follow set)."""
        uid = user["id"]
        following = set(h.following_ids(uid)) - h.blocked_pairs(uid)
        recs = read_notes([uid] + list(following))
        authors = users_by_id(recs)
        back = follower_ids(uid)
        cf_needed = [aid for aid, rec in recs.items() if rec.get("audience_type") == "close_friends" and aid != uid]
        cf_map = close_sets_batch(cf_needed)
        out = []
        for aid, rec in recs.items():
            a = authors.get(aid)
            if not a:
                continue
            cs = cf_map.get(aid, set()) if rec.get("audience_type") == "close_friends" and aid != uid else set()
            if can_see(uid, rec, aid in following and aid in back, a.get("account_privacy") == "private", cs):
                out.append(rec)
        return out, authors, following

    def shape(rec: dict, author: dict, viewer: str) -> dict:
        p = rec["payload"]
        aud = rec.get("audience_type") or "mutual_followers"
        item = {
            "user": h.pub(author), "text": p.get("text") or "", "music": "", "color": "",
            "music_track": p.get("music_track"), "track": legacy_track(p.get("music_track")),
            "theme_color": p.get("theme_color") or "default", "vibe": p.get("vibe") or "classic", "glow": bool(p.get("glow")),
            "prompt_id": p.get("prompt_id") or "", "prompt_question": p.get("prompt_question") or "",
            "mentions": p.get("mentions") or [], "location_tag": p.get("location_tag") or "",
            "audience_type": aud, "close_friend": aud == "close_friends",
            "created_at": rec["created_at"], "expires_at": rec["expires_at"],
        }
        if p.get("lyric_offset_sec") is not None:
            item["lyric_offset_sec"] = p.get("lyric_offset_sec")
        if p.get("lyrics"):
            item["lyrics"] = p.get("lyrics")
        if p.get("synced_lyrics"):
            item["synced_lyrics"] = p.get("synced_lyrics")
        if p.get("song_title"):
            item["song_title"] = p.get("song_title")
        if p.get("song_artist"):
            item["song_artist"] = p.get("song_artist")
        if rec["user_id"] == viewer:                   # the audience list is only ever returned to its author
            item["audience_usernames"] = p.get("audience_usernames") or []
        return item

    def dm_counts(uid: str) -> dict:
        """Messages in each of my 1-on-1 chats over 30 days, keyed by the other person."""
        mine = [m["conversation_id"] for m in h.rows(h.table("conversation_members").select("conversation_id").eq("user_id", uid))]
        if not mine:
            return {}
        direct = [c["id"] for c in h.rows(h.table("conversations").select("id").in_("id", mine).eq("type", "direct"))]
        if not direct:
            return {}
        peers = {m["conversation_id"]: m["user_id"] for m in
                 h.rows(h.table("conversation_members").select("conversation_id,user_id").in_("conversation_id", direct).neq("user_id", uid))}
        since = h.iso(h.now() - timedelta(days=30))
        counts: dict = {}
        for m in h.rows(h.table("messages").select("conversation_id").in_("conversation_id", direct).gt("created_at", since)
                        .order("created_at", desc=True).limit(1000)):
            peer = peers.get(m["conversation_id"])
            if peer:
                counts[peer] = counts.get(peer, 0) + 1
        return counts

    def listing(user: dict, seen: set, ranked: bool) -> dict:
        uid = user["id"]
        recs, authors, _ = visible(user)
        counts = dm_counts(uid) if ranked else {}
        top = max(counts.values(), default=0)
        mine_close = close_set(uid)
        try:
            likes = h.rows(h.table("note_likes").select("*").in_("note_user_id", [x["user_id"] for x in recs])) if recs else []
        except Exception:
            likes = []
        fans = users_by_id([x["user_id"] for x in likes if x["note_user_id"] == uid])
        my_liked_owners = {x["note_user_id"] for x in likes if x.get("user_id") == uid}
        out = []
        for rec in recs:
            aid = rec["user_id"]
            item = shape(rec, authors[aid], uid)
            item["liked"] = aid in my_liked_owners
            if aid == uid:
                item["likers"] = [h.pub(u) for u in fans.values()]
            dm = counts.get(aid, 0) / top if top else 0.0
            close = aid in mine_close or item["close_friend"]
            unseen = f"{aid}:{rec['created_at']}" not in seen
            item["top_friend"], item["close_boost"] = dm >= 0.5, close
            item["score"] = tray_score(dm, close, (h.now() - h.parse_ts(rec["created_at"])).total_seconds(),
                                       bool(item["track"]) or unseen)
            out.append(item)
        out.sort(key=lambda i: (i["user"]["id"] != uid, -i["score"]))
        return {"notes": out}

    @r.get("/notes/tray")
    def tray(seen: str = Query("", max_length=6000), user: dict = me):
        return listing(user, set(seen.split(",")), True)

    @r.get("/notes")
    def list_notes(user: dict = me):
        return listing(user, set(), False)

    @r.get("/notes/prompts")
    def prompts(user: dict = me):
        return {"prompts": [{"id": k, "question": v} for k, v in PROMPTS.items()]}

    def mentions_in(text: str, author: dict) -> list:
        names = list(dict.fromkeys(
            n.rstrip(".") for n in re.findall(r"(?<![\w.])@([a-z0-9_.]{3,30})", unicodedata.normalize("NFKC", text).lower())
        ))
        if not names:
            return []
        blocked = h.blocked_pairs(author["id"])
        mentioned_users = h.rows(h.table("users").select("*").in_("username", names))
        need_follow_check = [
            u["id"] for u in mentioned_users
            if u["id"] not in blocked and (u.get("note_mentions") or "everyone") == "following"
        ]
        # Single batched lookup: who among mentioned users actually follows `author`?
        followed_author: set[str] = set()
        if need_follow_check:
            followed_author = {
                row["follower_id"]
                for row in h.rows(
                    h.table("follows").select("follower_id")
                    .eq("following_id", author["id"])
                    .in_("follower_id", need_follow_check)
                )
            }
        out = []
        for u in mentioned_users:
            policy = u.get("note_mentions") or "everyone"
            if u["id"] in blocked or policy == "nobody":
                continue
            if policy == "following" and u["id"] not in followed_author:
                continue
            out.append(u["username"])
        return out

    def _cleanup_expired_notes(uid: str, now_iso: str) -> None:
        try:
            h.table("note_likes").delete().eq("note_user_id", uid).execute()
            h.table("ephemeral_notes").delete().lt("expires_at", now_iso).execute()
        except Exception:
            log.warning("note cleanup failed")

    @r.put("/users/me/note")
    def set_note(body: NoteBody, bg: BackgroundTasks, user: dict = me):
        h.limiter.hit(f"note:{user['id']}", 20, 60)
        text = body.text.strip()
        track = clean_track(body.music_track or body.track)
        if not text and not track:
            raise HTTPException(422, "Note can't be empty")
        pid = body.prompt_id if body.prompt_id in PROMPTS or re.fullmatch(r"custom_[a-z0-9]{4,24}", body.prompt_id) else ""
        question = PROMPTS.get(pid) or (body.prompt_question.strip() if pid else "")
        names, ids = [], []
        if body.audience_type == "custom_list":
            wanted = [unicodedata.normalize("NFKC", n).strip().lower().lstrip("@") for n in body.audience_usernames]
            followers = follower_ids(user["id"])
            for u in (h.rows(h.table("users").select("*").in_("username", wanted)) if wanted else []):
                if u["id"] in followers:
                    names.append(u["username"])
                    ids.append(u["id"])
            if not ids:
                raise HTTPException(422, "Pick at least one follower for your custom list")
        vibe = body.vibe if body.vibe in VIBES else "classic"
        payload = {
            "text": text, "music_track": track, "theme_color": body.theme_color, "vibe": vibe,
            "prompt_id": pid if question else "", "prompt_question": question,
            "mentions": mentions_in(text, user), "location_tag": body.location_tag.strip(),
            "glow": body.glow and user.get("profile_type") in ("creator", "business"),
            "audience_ids": ids, "audience_usernames": names,
        }
        if body.lyric_offset_sec is not None:
            payload["lyric_offset_sec"] = round(float(body.lyric_offset_sec), 2)
        elif track and track.get("lyric_offset_sec") is not None:
            payload["lyric_offset_sec"] = track.get("lyric_offset_sec")
        synced_lrc = (body.synced_lyrics or (track and track.get("synced_lyrics")) or "").strip()[:30000]
        plain_lrc = (body.lyrics or (track and track.get("lyrics")) or "").strip()[:20000]
        if synced_lrc:
            payload["synced_lyrics"] = synced_lrc
        if plain_lrc:
            payload["lyrics"] = plain_lrc
        if body.song_title and body.song_title.strip():
            payload["song_title"] = body.song_title.strip()[:120]
        elif track and track.get("title"):
            payload["song_title"] = track["title"]
        if body.song_artist and body.song_artist.strip():
            payload["song_artist"] = body.song_artist.strip()[:120]
        elif track and track.get("artist"):
            payload["song_artist"] = track["artist"]
        start = h.now()
        row = {"user_id": user["id"], "payload": payload, "audience_type": body.audience_type,
               "created_at": h.iso(start), "expires_at": h.iso(start + timedelta(seconds=TTL))}
        key = "note:user:" + user["id"]
        cache_drop(key)
        h.table("ephemeral_notes").upsert(row, on_conflict="user_id").execute()
        cache_set(key, row, TTL)
        bg.add_task(_cleanup_expired_notes, user["id"], h.iso(h.now()))
        return shape(row, user, user["id"])

    @r.delete("/users/me/note")
    def clear_note(user: dict = me):
        h.table("ephemeral_notes").delete().eq("user_id", user["id"]).execute()
        cache_drop("note:user:" + user["id"])
        return {"deleted": True}

    @r.post("/notes/like")
    def like_note(body: LikeBody, user: dict = me):
        owner = h.get_user_by_name(body.username)
        recs, _, _ = visible(user)
        if not owner or not any(x["user_id"] == owner["id"] for x in recs):
            raise HTTPException(404, "Note not found")
        if body.like:
            h.table("note_likes").upsert({"note_user_id": owner["id"], "user_id": user["id"]}, on_conflict="note_user_id,user_id").execute()
        else:
            h.table("note_likes").delete().eq("note_user_id", owner["id"]).eq("user_id", user["id"]).execute()
        return {"liked": body.like}

    @r.get("/notes/close-friends")
    def friends(user: dict = me):
        followers = follower_ids(user["id"]) - h.blocked_pairs(user["id"])
        chosen = close_set(user["id"])
        people = users_by_id(followers | chosen)
        return {"people": [{**h.pub(u), "close": i in chosen} for i, u in people.items()],
                "note_mentions": user.get("note_mentions") or "everyone"}

    @r.post("/notes/close-friends")
    def set_friend(body: FriendBody, user: dict = me):
        h.limiter.hit(f"close:{user['id']}", 120, 60)
        target = h.get_user_by_name(body.username)
        if not target or target["id"] == user["id"]:
            raise HTTPException(404, "User not found")
        if body.add and target["id"] not in follower_ids(user["id"]):
            raise HTTPException(400, "Close Friends must follow you")
        key = "close_friends:" + user["id"]
        cache_drop(key)
        if body.add:
            h.table("close_friends").upsert({"user_id": user["id"], "friend_id": target["id"]}, on_conflict="user_id,friend_id").execute()
        else:
            h.table("close_friends").delete().eq("user_id", user["id"]).eq("friend_id", target["id"]).execute()
        cache_drop(key)
        return {"close": body.add}

    @r.patch("/notes/settings")
    def settings_(body: SettingsBody, user: dict = me):
        h.table("users").update({"note_mentions": body.note_mentions}).eq("id", user["id"]).execute()
        h.invalidate_user_cache(uid=user["id"], username=user.get("username"))
        return {"note_mentions": body.note_mentions}

    def promoted(user: dict, text: str) -> Optional[dict]:
        """Newest song on a sponsored Creator / Business post whose title shares a word with the note."""
        words = {w for w in re.findall(r"\w{3,}", text.lower())}
        if not words:
            return None
        posts = h.rows(h.table("posts").select("*").eq("is_sponsored", True).eq("visibility", "public")
                       .order("created_at", desc=True).limit(30))
        authors = users_by_id({p["author_id"] for p in posts})
        blocked = h.blocked_pairs(user["id"])
        for p in posts:
            a = authors.get(p["author_id"]) or {}
            if a.get("profile_type") not in ("creator", "business") or a.get("id") in blocked or p.get("moderation_status") == "rejected":
                continue
            try:
                t = clean_track(json.loads(p.get("music") or "null"))
            except (ValueError, AttributeError, HTTPException):
                continue
            if t and words & set(re.findall(r"\w{3,}", (t["title"] + " " + (p.get("title") or "")).lower())):
                return {**t, "promoted": True}
        return None

    @r.get("/notes/lyrics")
    def note_lyrics(title: str = Query(..., min_length=1, max_length=120), artist: str = Query("", max_length=120), user: dict = me):
        h.limiter.hit(f"lyrics:{user['id']}", 90, 60)
        res = fetch_lrclib(title, artist)
        return {"lyrics": res or {}}

    @r.post("/notes/recommend-songs")
    def recommend(body: SongsBody, user: dict = me):
        h.limiter.hit(f"songs:{user['id']}", 90, 60)
        mood = mood_of(body.text)
        tracks = itunes(mood[2])[:5]
        try:
            ad = promoted(user, body.text)
        except Exception:
            ad = None
        if ad:
            tracks = [ad] + [t for t in tracks if t["preview_url"] != ad["preview_url"]][:4]
        return {"mood": mood[0], "tracks": tracks}

    return r
