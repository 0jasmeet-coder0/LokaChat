"""v26: Dual-mode (Video Live + Reels Live) Twitch-style live ecosystem.

Channel-level monetisation only: Loka Bits (gifts, cheers), channel subs / gift subs, Channel Points, polls and predictions.
There is no app-wide premium or ad logic here. Every browser call goes through this API; the room's event bus is the
`live_events` table, which clients poll (GET /v26/live/{id}/poll). WebRTC signaling rides the same bus (to_user set).
"""
import logging
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import List, Literal, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from models import check_uuid

log = logging.getLogger("lokachat")

GIFTS = {
    "spark": {"name": "Spark", "bits": 10}, "rose": {"name": "Rose", "bits": 50}, "crown": {"name": "Crown", "bits": 200},
    "rocket": {"name": "Rocket", "bits": 500}, "galaxy": {"name": "Galaxy", "bits": 1000}, "diamond": {"name": "Diamond", "bits": 2500},
}
TIERS = {1: 500, 2: 1000, 3: 2500}           # Bits per 30 days
SUB_DAYS = 30
STARTER_BITS = 1000
TOPUP_MAX = 10000
UNIT_BITS = 100                              # 100 Bits = 1 creator earnings unit
WATCH_POINTS, WATCH_EVERY = 10, 300          # +10 Channel Points every 5 minutes watched
CHEST_POINTS, CHEST_EVERY = 50, 600          # bonus chest every 10 minutes
HYPE_KINDS = ("gift", "cheer", "sub", "gift_sub")
HYPE_MAX_LEVEL = 5
CATEGORIES = ["Just Chatting", "Gaming", "Coding", "Music", "IRL", "Creative", "Talk Show", "Sports"]
STALE_SECONDS = 90                           # a host that stops polling for this long is ended automatically
PRESENT_SECONDS = 30


def dt(v) -> Optional[datetime]:
    if not v:
        return None
    if isinstance(v, datetime):
        return v if v.tzinfo else v.replace(tzinfo=timezone.utc)
    d = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def cheer_tier(bits: int) -> str:
    return "c10k" if bits >= 10000 else "c5k" if bits >= 5000 else "c1k" if bits >= 1000 else "c100" if bits >= 100 else "c1"


class StartIn(BaseModel):
    mode: Literal["video", "reel"] = "video"
    title: str = Field(default="", max_length=80)
    category: str = Field(default="Just Chatting", max_length=24)
    source: Literal["camera", "screen", "hls"] = "camera"
    hls_url: str = Field(default="", max_length=400)
    goal_title: str = Field(default="", max_length=40)
    goal_kind: Literal["bits", "followers"] = "bits"
    goal_target: int = Field(default=0, ge=0, le=10_000_000)


class ChatIn(BaseModel):
    text: str = Field(min_length=1, max_length=200)


class SettingsIn(BaseModel):
    chat_mode: Optional[Literal["all", "followers", "subs"]] = None
    slow_mode_sec: Optional[Literal[0, 3, 5, 10, 30, 60]] = None
    shield_mode: Optional[bool] = None


class PinIn(BaseModel):
    text: str = Field(default="", max_length=200)
    author: str = Field(default="", max_length=40)


class ModActionIn(BaseModel):
    user_id: str
    action: Literal["timeout", "ban", "unban", "mod", "unmod"]
    seconds: int = Field(default=60, ge=10, le=86400)


class PollIn(BaseModel):
    kind: Literal["poll", "prediction"] = "poll"
    question: str = Field(min_length=3, max_length=100)
    options: List[str] = Field(min_length=2, max_length=5)
    duration_sec: int = Field(default=120, ge=30, le=900)


class VoteIn(BaseModel):
    option: int = Field(ge=0, le=4)
    wager: int = Field(default=0, ge=0, le=1_000_000)


class ResolveIn(BaseModel):
    winner: Optional[int] = Field(default=None, ge=0, le=4)
    cancel: bool = False


class GiftIn(BaseModel):
    gift: str = Field(max_length=20)
    count: int = Field(default=1, ge=1, le=99)


class CheerIn(BaseModel):
    bits: int = Field(ge=1, le=10000)
    text: str = Field(default="", max_length=120)


class SubIn(BaseModel):
    tier: int = Field(ge=1, le=3)


class GiftSubIn(BaseModel):
    tier: int = Field(ge=1, le=3)
    count: int = Field(default=1, ge=1, le=20)
    username: str = Field(default="", max_length=40)   # empty = Community Gift Sub drop to active viewers


class RedeemIn(BaseModel):
    reward_id: str


class RewardIn(BaseModel):
    title: str = Field(min_length=1, max_length=40)
    cost: int = Field(ge=1, le=1_000_000)


class SignalIn(BaseModel):
    to: str
    type: str = Field(pattern=r"^(offer|answer|ice|full|guest-offer|guest-answer|guest-ice|bye)$")
    data: str = Field(default="", max_length=16000)


class CohostIn(BaseModel):
    user_id: str


class EndIn(BaseModel):
    raid_to: Optional[str] = None


class ReactIn(BaseModel):
    n: int = Field(default=1, ge=1, le=5)


class TopupIn(BaseModel):
    amount: int = Field(ge=1, le=TOPUP_MAX)


class FollowStateIn(BaseModel):
    follow: bool = True


def build_router(h):
    r = APIRouter()
    me = Depends(h.current_user)
    T, R, F = h.table, h.rows, h.first

    def ts(d: Optional[datetime] = None) -> str:
        return h.iso(d or h.now())

    def uid_of(v: str, what: str = "Stream") -> str:
        try:
            return check_uuid(v)
        except ValueError:
            raise HTTPException(404, f"{what} not found")

    def mini(u: Optional[dict]) -> dict:
        p = h.pub(u) or {}
        return {"id": p.get("id"), "username": p.get("username"), "name": p.get("display_name"), "avatar": p.get("avatar_url")}

    def user_by_id(uid: str) -> Optional[dict]:
        return h.get_user(uid)

    # ------------------------------------------------------------------ streams
    def get_stream(sid: str) -> dict:
        s = F(T("live_streams").select("*").eq("id", uid_of(sid)))
        if not s:
            raise HTTPException(404, "Stream not found")
        return s

    def live_stream(sid: str) -> dict:
        s = get_stream(sid)
        if s["status"] != "live":
            raise HTTPException(409, "This stream has ended")
        return s

    def present(sid: str) -> List[str]:
        cut = ts(h.now() - timedelta(seconds=PRESENT_SECONDS))
        return [v["user_id"] for v in R(T("live_viewers").select("user_id").eq("stream_id", sid).gt("last_seen", cut))]

    def reap():
        """Streams whose host stopped polling are ended (a closed tab never calls /end)."""
        try:
            R(T("live_streams").update({"status": "ended", "ended_at": ts()}).eq("status", "live")
              .lt("last_beat", ts(h.now() - timedelta(seconds=STALE_SECONDS))))
        except Exception:
            log.exception("v26 reap failed")

    def hype_of(s: dict) -> Optional[dict]:
        lvl, exp = s.get("hype_level") or 0, dt(s.get("hype_expires_at"))
        if lvl <= 0 or not exp or exp <= h.now():
            return None
        return {"level": lvl, "progress": s.get("hype_progress") or 0, "target": 100 * lvl, "expires_at": s["hype_expires_at"]}

    def poll_of(s: dict) -> Optional[dict]:
        p = s.get("active_poll")
        if not p:
            return None
        if p.get("status") in ("resolved", "cancelled"):
            done = dt(p.get("done_at"))
            if not done or done + timedelta(seconds=45) < h.now():
                return None
        elif p.get("status") == "open" and dt(p.get("ends_at")) and dt(p["ends_at"]) < h.now():
            return {**p, "status": "locked"}
        return p

    def shape(s: dict, host: Optional[dict] = None) -> dict:
        host = host or user_by_id(s["host_id"])
        return {
            "id": s["id"], "mode": s["mode"], "title": s.get("title") or "", "category": s.get("category") or "", "status": s["status"],
            "stream_type": s["stream_type"], "source": s.get("source") or "camera", "hls_url": s.get("hls_url") or "",
            "viewer_count": s.get("viewer_count") or 0, "peak_viewers": s.get("peak_viewers") or 0, "host": mini(host),
            "hype": hype_of(s), "goal_title": s.get("goal_title") or "", "goal_kind": s.get("goal_kind") or "bits",
            "goal_target": s.get("goal_target") or 0, "goal_current": s.get("goal_current") or 0,
            "chat_mode": s.get("chat_mode") or "all", "slow_mode_sec": s.get("slow_mode_sec") or 0, "shield_mode": bool(s.get("shield_mode")),
            "pinned_msg": s.get("pinned_msg"), "active_poll": poll_of(s), "cohost": s.get("cohost"), "vod_url": s.get("vod_url") or "",
            "raid_to": s.get("raid_to"), "raid_viewers": s.get("raid_viewers") or 0, "started_at": s["started_at"],
        }

    def emit(sid: str, kind: str, payload: dict, actor: Optional[dict] = None, to_user: Optional[str] = None) -> dict:
        body = dict(payload)
        if actor:
            body["u"] = mini(actor)
        row = R(T("live_events").insert({"stream_id": sid, "kind": kind, "user_id": actor["id"] if actor else None,
                                         "to_user": to_user, "payload": body}))[0]
        return {"id": row["id"], "kind": kind, "payload": body, "ts": row["created_at"]}

    def finish(s: dict, raid: Optional[dict] = None, viewers: int = 0):
        R(T("live_streams").update({"status": "ended", "ended_at": ts(), "raid_to": raid["id"] if raid else None,
                                    "raid_viewers": viewers}).eq("id", s["id"]))
        emit(s["id"], "ended", {"text": "The stream has ended"})

    # ------------------------------------------------------------------ roles + bans
    def is_mod(host_id: str, uid: str) -> bool:
        return uid == host_id or bool(F(T("live_roles").select("user_id").eq("creator_id", host_id).eq("user_id", uid)))

    def need_mod(s: dict, user: dict):
        if not is_mod(s["host_id"], user["id"]):
            raise HTTPException(403, "Only the host or a moderator can do that")

    def need_host(s: dict, user: dict):
        if s["host_id"] != user["id"]:
            raise HTTPException(403, "Only the host can do that")

    def ban_of(host_id: str, uid: str) -> Optional[dict]:
        b = F(T("live_bans").select("*").eq("creator_id", host_id).eq("user_id", uid))
        if not b:
            return None
        if b["kind"] == "ban":
            return b
        until = dt(b.get("until"))
        return b if until and until > h.now() else None

    def sub_of(viewer: str, creator: str) -> Optional[dict]:
        s = F(T("channel_subs").select("*").eq("viewer_id", viewer).eq("creator_id", creator))
        exp = dt(s["expires_at"]) if s else None
        return s if exp and exp > h.now() else None

    # ------------------------------------------------------------------ money (compare-and-swap, no lost updates)
    def cas_add(tbl: str, keys: dict, field: str, delta: int, getter, extra: Optional[dict] = None):
        """Add `delta` to a numeric column. Returns the new value, or None when it would go below zero."""
        for _ in range(8):
            row = getter()
            cur = int(row.get(field) or 0)
            new = cur + delta
            if new < 0:
                return None
            q = T(tbl).update({field: new, **(extra or {})})
            for k, v in keys.items():
                q = q.eq(k, v)
            if R(q.eq(field, cur)):
                return new
        raise HTTPException(409, "That is busy right now, try again")

    def wallet(uid: str) -> dict:
        w = F(T("live_wallets").select("*").eq("user_id", uid))
        if w:
            return w
        try:
            R(T("live_wallets").insert({"user_id": uid}))
        except Exception:
            pass
        return F(T("live_wallets").select("*").eq("user_id", uid)) or {"user_id": uid, "bits": 0, "earned_bits": 0, "starter_claimed": False}

    def spend_bits(uid: str, n: int) -> int:
        new = cas_add("live_wallets", {"user_id": uid}, "bits", -n, lambda: wallet(uid), {"updated_at": ts()})
        if new is None:
            raise HTTPException(402, "Not enough Bits")
        return new

    def earn(host_id: str, n: int, sid: str, source: str):
        cas_add("live_wallets", {"user_id": host_id}, "earned_bits", n, lambda: wallet(host_id), {"updated_at": ts()})
        ledger(host_id, "earning", n, host_id, sid, {"source": source})

    def ledger(uid: str, kind: str, bits: int, creator: Optional[str] = None, sid: Optional[str] = None, meta: Optional[dict] = None):
        try:
            R(T("live_transactions").insert({"user_id": uid, "creator_id": creator, "stream_id": sid, "kind": kind, "bits": bits, "meta": meta or {}}))
        except Exception:
            log.exception("v26 ledger write failed")

    def cp(viewer: str, creator: str) -> dict:
        row = F(T("channel_points").select("*").eq("viewer_id", viewer).eq("creator_id", creator))
        if row:
            return row
        try:
            R(T("channel_points").insert({"viewer_id": viewer, "creator_id": creator}))
        except Exception:
            pass
        return F(T("channel_points").select("*").eq("viewer_id", viewer).eq("creator_id", creator)) or {"points": 0, "bits_given": 0}

    def add_points(viewer: str, creator: str, delta: int, extra: Optional[dict] = None):
        return cas_add("channel_points", {"viewer_id": viewer, "creator_id": creator}, "points", delta, lambda: cp(viewer, creator), extra)

    def note_given(viewer: str, creator: str, bits: int):
        try:
            cas_add("channel_points", {"viewer_id": viewer, "creator_id": creator}, "bits_given", bits, lambda: cp(viewer, creator))
        except HTTPException:
            pass

    def badges(host_id: str, uid: str) -> List[str]:
        out = []
        if uid == host_id:
            return ["host"]
        if F(T("live_roles").select("user_id").eq("creator_id", host_id).eq("user_id", uid)):
            out.append("mod")
        sub = sub_of(uid, host_id)
        if sub:
            out.append(f"sub{sub['tier']}")
        given = int((cp(uid, host_id) or {}).get("bits_given") or 0)
        if given > 0:
            out.append(cheer_tier(given))
        return out

    # ------------------------------------------------------------------ hype train + goal
    def hype_add(s: dict, bits: int):
        """3+ gifts/cheers/subs within 5 minutes start a Hype Train (Lv.1 -> Lv.5, 5 minute timer)."""
        now = h.now()
        lvl, prog = s.get("hype_level") or 0, s.get("hype_progress") or 0
        exp = dt(s.get("hype_expires_at"))
        active = lvl > 0 and exp and exp > now
        started = False
        if not active:
            recent = R(T("live_events").select("payload").eq("stream_id", s["id"]).in_("kind", list(HYPE_KINDS))
                       .gt("created_at", ts(now - timedelta(minutes=5))).limit(100))
            if len(recent) < 3:
                return
            lvl, prog, started = 1, sum(int((x.get("payload") or {}).get("pts") or 10) for x in recent), True
        else:
            prog += max(10, bits // 10)
        up = False
        while prog >= 100 * lvl and lvl < HYPE_MAX_LEVEL:
            prog -= 100 * lvl
            lvl += 1
            up = True
        prog = min(prog, 100 * lvl)
        R(T("live_streams").update({"hype_level": lvl, "hype_progress": prog, "hype_expires_at": ts(now + timedelta(minutes=5))}).eq("id", s["id"]))
        if started or up:
            emit(s["id"], "hype", {"level": lvl, "text": "Hype Train started" if started else f"Hype Train reached level {lvl}"})

    def goal_add(s: dict, n: int, kind: str):
        if (s.get("goal_target") or 0) <= 0 or s.get("goal_kind") != kind:
            return
        before = int(s.get("goal_current") or 0)
        after = cas_add("live_streams", {"id": s["id"]}, "goal_current", n, lambda: get_stream(s["id"]))
        if after is not None and before < s["goal_target"] <= after:
            emit(s["id"], "goal", {"text": f"Goal reached: {s.get('goal_title') or 'Stream goal'}"})

    def contribute(s: dict, kind: str, bits: int, payload: dict, actor: dict) -> dict:
        ev = emit(s["id"], kind, {**payload, "bits": bits, "pts": max(10, bits // 10), "badges": badges(s["host_id"], actor["id"])}, actor)
        try:
            hype_add(s, bits)
            goal_add(s, bits, "bits")
        except HTTPException:
            raise
        except Exception:
            log.exception("v26 hype/goal update failed")
        return ev

    # ================================================================== hub + lifecycle
    @r.get("/v26/live/catalog")
    def catalog(user: dict = me):
        return {"gifts": [{"key": k, **v} for k, v in GIFTS.items()], "tiers": [{"tier": t, "bits": b} for t, b in TIERS.items()],
                "categories": CATEGORIES, "sub_days": SUB_DAYS, "unit_bits": UNIT_BITS}

    @r.get("/v26/live/feed")
    def feed(mode: str = Query("all", pattern="^(all|video|reel)$"), user: dict = me):
        reap()
        qb = T("live_streams").select("*").eq("status", "live")
        if mode != "all":
            qb = qb.eq("mode", mode)
        items = R(qb.order("viewer_count", desc=True).limit(40))
        blocked = h.blocked_pairs(user["id"])
        items = [s for s in items if s["host_id"] not in blocked]
        hosts = {u["id"]: u for u in R(T("users").select("*").in_("id", list({s["host_id"] for s in items})))} if items else {}
        return {"streams": [shape(s, hosts.get(s["host_id"])) for s in items]}

    @r.post("/v26/live/start")
    def start(body: StartIn, user: dict = me):
        h.limiter.hit(f"lstart:{user['id']}", 8, 600)
        hls = body.hls_url.strip()
        if body.source == "hls":
            u = urlparse(hls)
            if u.scheme != "https" or not u.hostname or ".m3u8" not in u.path.lower():
                raise HTTPException(422, "The OBS / HLS link must be an https URL ending in .m3u8")
        else:
            hls = ""
        for old in R(T("live_streams").select("*").eq("host_id", user["id"]).eq("status", "live")):
            finish(old)
        cat = (body.category or "Just Chatting").strip()[:24] or "Just Chatting"
        row = R(T("live_streams").insert({
            "host_id": user["id"], "mode": body.mode, "title": body.title.strip()[:80], "category": cat,
            "stream_type": "hls" if body.source == "hls" else "webrtc", "source": body.source, "hls_url": hls,
            "goal_title": body.goal_title.strip()[:40] if body.goal_target else "", "goal_kind": body.goal_kind,
            "goal_target": body.goal_target,
        }))[0]
        wallet(user["id"])
        return {"stream": shape(row, user)}

    @r.get("/v26/live/{sid}")
    def detail(sid: str, user: dict = me):
        return {"stream": shape(get_stream(sid))}

    @r.post("/v26/live/{sid}/end")
    def end(sid: str, body: EndIn, user: dict = me):
        s = get_stream(sid)
        need_host(s, user)
        if s["status"] != "live":
            return {"ended": True}
        n = len(present(sid))
        target = None
        if body.raid_to:
            t = get_stream(body.raid_to)
            if t["status"] != "live" or t["id"] == s["id"] or t["host_id"] == user["id"]:
                raise HTTPException(409, "That stream can't be raided")
            target = t
        if target:
            emit(sid, "raid", {"to": target["id"], "mode": target["mode"], "host": mini(user_by_id(target["host_id"])), "viewers": n,
                               "text": f"Raiding with {n} viewers!"}, user)
            emit(target["id"], "raid_in", {"viewers": n, "text": f"{user.get('display_name') or user['username']} raided with {n} viewers"}, user)
        finish(s, target, n)
        return {"ended": True, "raided": bool(target), "viewers": n}

    @r.post("/v26/live/{sid}/follow")
    def follow(sid: str, body: FollowStateIn, user: dict = me):
        s = live_stream(sid)
        host = user_by_id(s["host_id"])
        if not host or host["id"] == user["id"]:
            raise HTTPException(400, "You can't follow yourself")
        have = F(T("follows").select("follower_id").eq("follower_id", user["id"]).eq("following_id", host["id"]))
        if body.follow and not have:
            if (host.get("account_privacy") or "public") == "private":
                raise HTTPException(403, "This account is private. Open their profile to send a follow request.")
            R(T("follows").insert({"follower_id": user["id"], "following_id": host["id"]}))
            goal_add(s, 1, "followers")
        elif not body.follow and have:
            T("follows").delete().eq("follower_id", user["id"]).eq("following_id", host["id"]).execute()
        return {"followed": body.follow}

    # ================================================================== room tick (poll)
    def me_state(s: dict, user: dict) -> dict:
        uid, hid, now = user["id"], s["host_id"], h.now()
        row = cp(uid, hid)
        if uid != hid and s["status"] == "live":
            last = dt(row.get("last_credit_at"))
            if row.get("last_stream_id") != s["id"] or not last:
                R(T("channel_points").update({"last_stream_id": s["id"], "last_credit_at": ts(now), "last_chest_at": ts(now),
                                              "streak_counted": False}).eq("viewer_id", uid).eq("creator_id", hid))
                row = {**row, "last_stream_id": s["id"], "last_credit_at": ts(now), "last_chest_at": ts(now), "streak_counted": False}
            elif last + timedelta(seconds=WATCH_EVERY) <= now:
                pts, extra = WATCH_POINTS, {"last_credit_at": ts(now)}
                if not row.get("streak_counted"):
                    prev = dt(row.get("last_streak_at"))
                    streak = (row.get("watch_streak") or 0) + 1 if prev and now - prev <= timedelta(days=7) else 1
                    pts += 20 * min(streak, 5)
                    extra.update({"watch_streak": streak, "last_streak_at": ts(now), "streak_counted": True})
                new = add_points(uid, hid, pts, extra)
                row = {**row, **extra, "points": new if new is not None else row.get("points", 0)}
        chest_at = dt(row.get("last_chest_at"))
        wait = max(0, int((chest_at + timedelta(seconds=CHEST_EVERY) - now).total_seconds())) if chest_at else CHEST_EVERY
        sub = sub_of(uid, hid)
        ban = ban_of(hid, uid)
        poll = poll_of(s)
        vote = None
        if poll:
            v = F(T("live_poll_votes").select("option_index,wager").eq("poll_id", poll["id"]).eq("user_id", uid))
            vote = {"option": v["option_index"], "wager": v["wager"]} if v else None
        return {
            "bits": wallet(uid)["bits"], "points": int(row.get("points") or 0), "streak": int(row.get("watch_streak") or 0),
            "chest_ready": uid != hid and wait == 0, "chest_in": wait, "is_host": uid == hid, "is_mod": is_mod(hid, uid),
            "sub": {"tier": sub["tier"], "expires_at": sub["expires_at"]} if sub else None,
            "banned": {"kind": ban["kind"], "until": ban.get("until")} if ban else None, "my_vote": vote,
            "followed": uid != hid and bool(F(T("follows").select("follower_id").eq("follower_id", uid).eq("following_id", hid))),
        }

    @r.get("/v26/live/{sid}/poll")
    def poll(sid: str, since: int = Query(0, ge=0), b: int = Query(0), m: int = Query(0), user: dict = me):
        s = get_stream(sid)
        uid, now = user["id"], h.now()
        if s["status"] == "live":
            upd = {}
            if uid == s["host_id"]:
                upd["last_beat"] = ts(now)
            else:
                if b or since == 0:
                    try:
                        T("live_viewers").upsert({"stream_id": sid, "user_id": uid, "last_seen": ts(now)}, on_conflict="stream_id,user_id").execute()
                    except Exception:
                        log.exception("v26 presence write failed")
            if (dt(s.get("count_at")) or now) + timedelta(seconds=8) <= now:
                n = len(present(sid))
                upd.update({"viewer_count": n, "peak_viewers": max(n, s.get("peak_viewers") or 0), "count_at": ts(now)})
            if upd:
                R(T("live_streams").update(upd).eq("id", sid))
                s = {**s, **upd}
            elif (dt(s.get("last_beat")) or now) + timedelta(seconds=STALE_SECONDS) <= now:
                reap()
                s = get_stream(sid)
        mine = f"to_user.is.null,to_user.eq.{uid}"
        if since == 0:
            evs = list(reversed(R(T("live_events").select("*").eq("stream_id", sid).or_(mine).order("id", desc=True).limit(60))))
        else:
            evs = R(T("live_events").select("*").eq("stream_id", sid).gt("id", since).or_(mine).order("id").limit(100))
        last = since
        if evs:
            last = max(last, max(e["id"] for e in evs))
        elif since == 0:
            top = R(T("live_events").select("id").eq("stream_id", sid).order("id", desc=True).limit(1))
            last = top[0]["id"] if top else 0
        out = {"state": shape(s), "last_id": last, "now": ts(now),
               "events": [{"id": e["id"], "kind": e["kind"], "payload": e["payload"], "ts": e["created_at"]} for e in evs]}
        if m or since == 0:
            out["me"] = me_state(s, user)
        return out

    # ================================================================== chat + moderation
    URL_RE = re.compile(r"(https?://|www\.)", re.I)

    @r.post("/v26/live/{sid}/chat")
    def chat(sid: str, body: ChatIn, user: dict = me):
        h.limiter.hit(f"lchat:{user['id']}", 25, 30)
        s = live_stream(sid)
        uid, hid = user["id"], s["host_id"]
        text = re.sub(r"\s+", " ", body.text).strip()
        if not text:
            raise HTTPException(422, "Write a message")
        mod = is_mod(hid, uid)
        ban = ban_of(hid, uid)
        if ban:
            raise HTTPException(403, "You are banned from this chat" if ban["kind"] == "ban" else "You are timed out for a moment")
        if not mod:
            mode = s.get("chat_mode") or "all"
            shield = bool(s.get("shield_mode"))
            slow = max(int(s.get("slow_mode_sec") or 0), 5 if shield else 0)
            follower = bool(F(T("follows").select("follower_id").eq("follower_id", uid).eq("following_id", hid)))
            subbed = bool(sub_of(uid, hid))
            if mode == "subs" and not subbed:
                raise HTTPException(403, "Sub-only chat is on")
            if (mode == "followers" or shield) and not (follower or subbed):
                raise HTTPException(403, "Follower-only chat is on. Follow the host to chat.")
            if shield and URL_RE.search(text):
                raise HTTPException(403, "Links are blocked while Shield Mode is on")
            if slow:
                lastmsg = R(T("live_events").select("created_at").eq("stream_id", sid).eq("user_id", uid).eq("kind", "chat").order("id", desc=True).limit(1))
                if lastmsg and dt(lastmsg[0]["created_at"]) + timedelta(seconds=slow) > h.now():
                    raise HTTPException(429, f"Slow mode: wait {slow} seconds between messages")
        return {"event": emit(sid, "chat", {"text": text, "badges": badges(hid, uid)}, user)}

    @r.post("/v26/live/{sid}/mod/settings")
    def mod_settings(sid: str, body: SettingsIn, user: dict = me):
        s = live_stream(sid)
        need_mod(s, user)
        upd = {k: v for k, v in body.model_dump().items() if v is not None}
        if not upd:
            return {"ok": True}
        R(T("live_streams").update(upd).eq("id", sid))
        bits = []
        if "chat_mode" in upd:
            bits.append({"all": "Everyone can chat", "followers": "Follower-only chat is on", "subs": "Sub-only chat is on"}[upd["chat_mode"]])
        if "slow_mode_sec" in upd:
            bits.append("Slow mode is off" if not upd["slow_mode_sec"] else f"Slow mode: {upd['slow_mode_sec']}s")
        if "shield_mode" in upd:
            bits.append("Shield Mode is on" if upd["shield_mode"] else "Shield Mode is off")
        emit(sid, "settings", {"text": ". ".join(bits)}, user)
        return {"ok": True}

    @r.post("/v26/live/{sid}/mod/pin")
    def mod_pin(sid: str, body: PinIn, user: dict = me):
        s = live_stream(sid)
        need_mod(s, user)
        text = body.text.strip()
        pinned = {"text": text, "author": body.author.strip()[:40] or None, "by": user["username"]} if text else None
        R(T("live_streams").update({"pinned_msg": pinned}).eq("id", sid))
        emit(sid, "pin", {"text": "A message was pinned" if text else "Pinned message removed"}, user)
        return {"ok": True}

    @r.post("/v26/live/{sid}/mod/action")
    def mod_action(sid: str, body: ModActionIn, user: dict = me):
        s = live_stream(sid)
        need_mod(s, user)
        hid, target = s["host_id"], uid_of(body.user_id, "User")
        if target == hid or target == user["id"]:
            raise HTTPException(400, "You can't do that to this account")
        who = user_by_id(target)
        if not who:
            raise HTTPException(404, "User not found")
        name = who.get("display_name") or who["username"]
        if body.action in ("mod", "unmod"):
            need_host(s, user)
            if body.action == "mod":
                T("live_roles").upsert({"creator_id": hid, "user_id": target, "role": "mod"}, on_conflict="creator_id,user_id").execute()
            else:
                T("live_roles").delete().eq("creator_id", hid).eq("user_id", target).execute()
            text = f"{name} is now a moderator" if body.action == "mod" else f"{name} is no longer a moderator"
        else:
            if is_mod(hid, target):
                raise HTTPException(403, "Moderators can't be timed out or banned")
            if body.action == "unban":
                T("live_bans").delete().eq("creator_id", hid).eq("user_id", target).execute()
                text = f"{name} was unbanned"
            else:
                until = ts(h.now() + timedelta(seconds=body.seconds)) if body.action == "timeout" else None
                T("live_bans").upsert({"creator_id": hid, "user_id": target, "kind": body.action, "until": until}, on_conflict="creator_id,user_id").execute()
                text = f"{name} was timed out for {body.seconds}s" if body.action == "timeout" else f"{name} was banned"
        emit(sid, "mod", {"text": text, "target": target}, user)
        return {"ok": True}

    @r.post("/v26/live/{sid}/react")
    def react(sid: str, body: ReactIn, user: dict = me):
        h.limiter.hit(f"lreact:{user['id']}", 40, 60)
        live_stream(sid)
        emit(sid, "react", {"n": body.n})
        return {"ok": True}

    # ================================================================== polls + predictions
    def snapshot(p: dict, status: Optional[str] = None) -> dict:
        votes = R(T("live_poll_votes").select("option_index,wager").eq("poll_id", p["id"]))
        n = len(p["options"])
        counts, pots = [0] * n, [0] * n
        for v in votes:
            i = v["option_index"]
            if 0 <= i < n:
                counts[i] += 1
                pots[i] += int(v.get("wager") or 0)
        snap = {"id": p["id"], "kind": p["kind"], "question": p["question"], "options": p["options"], "counts": counts, "pots": pots,
                "status": status or p["status"], "ends_at": p["ends_at"], "winner": p.get("winning_index")}
        if snap["status"] in ("resolved", "cancelled"):
            snap["done_at"] = ts()
        return snap

    def get_poll(s: dict, pid: str) -> dict:
        p = F(T("live_polls_predictions").select("*").eq("id", uid_of(pid, "Poll")).eq("stream_id", s["id"]))
        if not p:
            raise HTTPException(404, "Poll not found")
        return p

    @r.post("/v26/live/{sid}/poll/create")
    def poll_create(sid: str, body: PollIn, user: dict = me):
        s = live_stream(sid)
        need_mod(s, user)
        opts = [o.strip()[:40] for o in body.options if o.strip()]
        if len(opts) < 2:
            raise HTTPException(422, "Add at least two options")
        cur = s.get("active_poll")
        if cur and cur.get("status") in ("open", "locked") and dt(cur.get("ends_at")) and dt(cur["ends_at"]) > h.now():
            raise HTTPException(409, "Finish the current poll first")
        row = R(T("live_polls_predictions").insert({
            "stream_id": sid, "creator_id": s["host_id"], "kind": body.kind, "question": body.question.strip(), "options": opts,
            "ends_at": ts(h.now() + timedelta(seconds=body.duration_sec)),
        }))[0]
        snap = snapshot(row)
        R(T("live_streams").update({"active_poll": snap}).eq("id", sid))
        emit(sid, "poll", {"text": ("Prediction: " if body.kind == "prediction" else "Poll: ") + row["question"]}, user)
        return {"poll": snap}

    @r.post("/v26/live/{sid}/poll/{pid}/vote")
    def poll_vote(sid: str, pid: str, body: VoteIn, user: dict = me):
        h.limiter.hit(f"lvote:{user['id']}", 30, 60)
        s = live_stream(sid)
        p = get_poll(s, pid)
        if p["status"] != "open" or dt(p["ends_at"]) <= h.now():
            raise HTTPException(409, "Voting has closed")
        if not 0 <= body.option < len(p["options"]):
            raise HTTPException(422, "Pick one of the options")
        if user["id"] == s["host_id"]:
            raise HTTPException(403, "The host can't vote")
        if F(T("live_poll_votes").select("user_id").eq("poll_id", p["id"]).eq("user_id", user["id"])):
            raise HTTPException(409, "You already voted")
        wager = 0
        if p["kind"] == "prediction":
            wager = body.wager
            if wager < 10:
                raise HTTPException(422, "Wager at least 10 Channel Points")
            if add_points(user["id"], s["host_id"], -wager) is None:
                raise HTTPException(402, "Not enough Channel Points")
        R(T("live_poll_votes").insert({"poll_id": p["id"], "user_id": user["id"], "option_index": body.option, "wager": wager}))
        snap = snapshot(p)
        R(T("live_streams").update({"active_poll": snap}).eq("id", sid))
        return {"poll": snap, "points": int(cp(user["id"], s["host_id"]).get("points") or 0)}

    @r.post("/v26/live/{sid}/poll/{pid}/resolve")
    def poll_resolve(sid: str, pid: str, body: ResolveIn, user: dict = me):
        s = get_stream(sid)
        need_mod(s, user)
        p = get_poll(s, pid)
        if p["status"] in ("resolved", "cancelled"):
            return {"poll": poll_of(s)}
        votes = R(T("live_poll_votes").select("*").eq("poll_id", p["id"]))
        hid, text = s["host_id"], ""
        if p["kind"] == "prediction":
            total = sum(int(v.get("wager") or 0) for v in votes)
            winners = [v for v in votes if body.winner is not None and v["option_index"] == body.winner]
            wpot = sum(int(v.get("wager") or 0) for v in winners)
            if body.cancel or body.winner is None or wpot == 0:      # nobody picked the winner -> everyone is refunded
                for v in votes:
                    add_points(v["user_id"], hid, int(v.get("wager") or 0))
                    T("live_poll_votes").update({"payout": int(v.get("wager") or 0)}).eq("poll_id", p["id"]).eq("user_id", v["user_id"]).execute()
                status, win = "cancelled", None
                text = "Prediction cancelled: Channel Points were refunded"
            else:
                for v in winners:
                    pay = (int(v["wager"]) * total) // wpot
                    add_points(v["user_id"], hid, pay)
                    T("live_poll_votes").update({"payout": pay}).eq("poll_id", p["id"]).eq("user_id", v["user_id"]).execute()
                status, win = "resolved", body.winner
                text = f"Prediction result: {p['options'][win]} won. {total} Channel Points paid out"
        else:
            counts = [0] * len(p["options"])
            for v in votes:
                counts[v["option_index"]] += 1
            win = body.winner if body.winner is not None else (counts.index(max(counts)) if any(counts) else None)
            status = "cancelled" if body.cancel or win is None else "resolved"
            text = "Poll closed" if status == "cancelled" else f"Poll result: {p['options'][win]}"
        R(T("live_polls_predictions").update({"status": status, "winning_index": win}).eq("id", p["id"]))
        snap = snapshot({**p, "status": status, "winning_index": win})
        R(T("live_streams").update({"active_poll": snap}).eq("id", sid))
        emit(sid, "poll_end", {"text": text}, user)
        return {"poll": snap}

    # ================================================================== Loka Bits wallet
    @r.get("/v26/live/wallet/me")
    def wallet_me(user: dict = me):
        w = wallet(user["id"])
        return {"bits": w["bits"], "earned_bits": w["earned_bits"], "earned_units": round(w["earned_bits"] / UNIT_BITS, 2),
                "starter_claimed": bool(w.get("starter_claimed")), "topup_enabled": os.environ.get("LIVE_TOPUP_DEV", "1") != "0"}

    @r.post("/v26/live/wallet/claim-starter")
    def claim_starter(user: dict = me):
        w = wallet(user["id"])
        if w.get("starter_claimed"):
            raise HTTPException(409, "You already claimed your starter Bits")
        if not R(T("live_wallets").update({"starter_claimed": True}).eq("user_id", user["id"]).eq("starter_claimed", False)):
            raise HTTPException(409, "You already claimed your starter Bits")
        new = cas_add("live_wallets", {"user_id": user["id"]}, "bits", STARTER_BITS, lambda: wallet(user["id"]))
        ledger(user["id"], "starter", STARTER_BITS)
        return {"bits": new}

    @r.post("/v26/live/wallet/topup")
    def topup(body: TopupIn, user: dict = me):
        """TEST top-up: there is no payment provider. Disabled by setting LIVE_TOPUP_DEV=0."""
        if os.environ.get("LIVE_TOPUP_DEV", "1") == "0":
            raise HTTPException(403, "Top-ups are not available")
        h.limiter.hit(f"ltopup:{user['id']}", 20, 3600)
        new = cas_add("live_wallets", {"user_id": user["id"]}, "bits", body.amount, lambda: wallet(user["id"]), {"updated_at": ts()})
        ledger(user["id"], "topup", body.amount, meta={"test": True})
        return {"bits": new}

    @r.get("/v26/live/wallet/ledger")
    def wallet_ledger(limit: int = Query(40, ge=1, le=100), user: dict = me):
        items = R(T("live_transactions").select("*").eq("user_id", user["id"]).order("id", desc=True).limit(limit))
        return {"items": [{"id": i["id"], "kind": i["kind"], "bits": i["bits"], "stream_id": i.get("stream_id"), "meta": i.get("meta") or {}, "created_at": i["created_at"]} for i in items]}

    # ================================================================== gifts, cheers, subs
    @r.post("/v26/live/{sid}/gift")
    def gift(sid: str, body: GiftIn, user: dict = me):
        h.limiter.hit(f"lgift:{user['id']}", 80, 60)
        s = live_stream(sid)
        uid, hid = user["id"], s["host_id"]
        if uid == hid:
            raise HTTPException(400, "You can't gift your own stream")
        g = GIFTS.get(body.gift)
        if not g:
            raise HTTPException(404, "Unknown gift")
        total = g["bits"] * body.count
        bal = spend_bits(uid, total)
        ledger(uid, "gift", -total, hid, sid, {"gift": body.gift, "count": body.count})
        earn(hid, total, sid, "gift")
        note_given(uid, hid, total)
        last = R(T("live_events").select("payload,created_at").eq("stream_id", sid).eq("user_id", uid).eq("kind", "gift").order("id", desc=True).limit(1))
        combo = body.count
        if last:
            lp = last[0]["payload"] or {}
            if lp.get("gift") == body.gift and dt(last[0]["created_at"]) + timedelta(seconds=10) > h.now():
                combo = int(lp.get("combo") or 1) + body.count
        ev = contribute(s, "gift", total, {"gift": body.gift, "count": body.count, "combo": combo}, user)
        return {"bits": bal, "combo": combo, "event": ev}

    @r.post("/v26/live/{sid}/cheer")
    def cheer(sid: str, body: CheerIn, user: dict = me):
        h.limiter.hit(f"lcheer:{user['id']}", 40, 60)
        s = live_stream(sid)
        uid, hid = user["id"], s["host_id"]
        if uid == hid:
            raise HTTPException(400, "You can't cheer your own stream")
        bal = spend_bits(uid, body.bits)
        ledger(uid, "cheer", -body.bits, hid, sid, {})
        earn(hid, body.bits, sid, "cheer")
        note_given(uid, hid, body.bits)
        ev = contribute(s, "cheer", body.bits, {"text": body.text.strip(), "tier": cheer_tier(body.bits)}, user)
        return {"bits": bal, "event": ev}

    def grant_sub(viewer: str, creator: str, tier: int, gifted_by: Optional[str]):
        now = h.now()
        cur = F(T("channel_subs").select("*").eq("viewer_id", viewer).eq("creator_id", creator))
        base = max(now, dt(cur["expires_at"])) if cur else now
        row = {"viewer_id": viewer, "creator_id": creator, "tier": max(tier, int(cur["tier"]) if cur and sub_of(viewer, creator) else 1),
               "gifted_by": gifted_by, "expires_at": ts(base + timedelta(days=SUB_DAYS))}
        if not cur:
            row["started_at"] = ts(now)
        T("channel_subs").upsert(row, on_conflict="viewer_id,creator_id").execute()

    @r.post("/v26/live/{sid}/sub")
    def subscribe(sid: str, body: SubIn, user: dict = me):
        s = live_stream(sid)
        uid, hid = user["id"], s["host_id"]
        if uid == hid:
            raise HTTPException(400, "You can't subscribe to yourself")
        price = TIERS[body.tier]
        bal = spend_bits(uid, price)
        ledger(uid, "sub", -price, hid, sid, {"tier": body.tier})
        earn(hid, price, sid, "sub")
        grant_sub(uid, hid, body.tier, None)
        ev = contribute(s, "sub", price, {"tier": body.tier, "text": f"{user.get('display_name') or user['username']} subscribed at Tier {body.tier}"}, user)
        return {"bits": bal, "event": ev, "sub": {"tier": body.tier}}

    @r.post("/v26/live/{sid}/gift-sub")
    def gift_sub(sid: str, body: GiftSubIn, user: dict = me):
        h.limiter.hit(f"lgsub:{user['id']}", 20, 60)
        s = live_stream(sid)
        uid, hid = user["id"], s["host_id"]
        if uid == hid:
            raise HTTPException(400, "You can't gift subs on your own stream")
        price = TIERS[body.tier]
        if body.username.strip():
            who = h.get_user_by_name(body.username)
            if not who or who["id"] in (uid, hid):
                raise HTTPException(404, "That viewer was not found")
            targets = [who["id"]]
        else:
            pool = [v for v in present(sid) if v not in (uid, hid)]
            if pool:
                now_ts = h.now()
                subs_by_v = {
                    row["viewer_id"]: row
                    for row in R(T("channel_subs").select("viewer_id,tier,expires_at").eq("creator_id", hid).in_("viewer_id", pool))
                }
                eligible = []
                for v in pool:
                    sub = subs_by_v.get(v)
                    exp = dt(sub.get("expires_at")) if sub else None
                    active_sub = bool(sub and exp and exp > now_ts)
                    if not (active_sub and int(sub.get("tier") or 0) >= body.tier):
                        eligible.append(v)
                pool = eligible
            for i in range(len(pool) - 1, 0, -1):
                j = secrets.randbelow(i + 1)
                pool[i], pool[j] = pool[j], pool[i]
            targets = pool[:body.count]
            if not targets:
                raise HTTPException(409, "There are no viewers to gift right now")
        cost = price * len(targets)
        bal = spend_bits(uid, cost)
        ledger(uid, "gift_sub", -cost, hid, sid, {"tier": body.tier, "count": len(targets)})
        earn(hid, cost, sid, "gift_sub")
        for t in targets:
            grant_sub(t, hid, body.tier, uid)
        target_users = {u["id"]: u for u in R(T("users").select("*").in_("id", targets[:5]))} if targets[:5] else {}
        names = [mini(target_users.get(t)) for t in targets[:5]]
        who_name = user.get("display_name") or user["username"]
        ev = contribute(s, "gift_sub", cost, {"tier": body.tier, "count": len(targets), "to": names,
                                              "text": f"{who_name} gifted {len(targets)} Tier {body.tier} sub{'s' if len(targets) != 1 else ''}"}, user)
        return {"bits": bal, "event": ev, "delivered": len(targets)}

    @r.get("/v26/live/{sid}/leaderboard")
    def leaderboard(sid: str, scope: str = Query("stream", pattern="^(stream|channel)$"), user: dict = me):
        s = get_stream(sid)
        qb = T("live_transactions").select("user_id,kind,bits").lt("bits", 0).in_("kind", ["gift", "cheer", "gift_sub", "sub"])
        qb = qb.eq("stream_id", sid) if scope == "stream" else qb.eq("creator_id", s["host_id"])
        txs = R(qb.limit(3000))
        tot_all, tot_cheer, tot_sub = {}, {}, {}
        for t in txs:
            v = -int(t["bits"])
            if t["kind"] in ("gift", "cheer"):
                tot_all[t["user_id"]] = tot_all.get(t["user_id"], 0) + v
            if t["kind"] == "cheer":
                tot_cheer[t["user_id"]] = tot_cheer.get(t["user_id"], 0) + v
            if t["kind"] == "gift_sub":
                tot_sub[t["user_id"]] = tot_sub.get(t["user_id"], 0) + v
        ids = list({*tot_all, *tot_cheer, *tot_sub})
        people = {u["id"]: mini(u) for u in R(T("users").select("*").in_("id", ids))} if ids else {}

        def top(d):
            return [{"user": people.get(k), "bits": v} for k, v in sorted(d.items(), key=lambda x: -x[1])[:10] if people.get(k)]
        return {"gifters": top(tot_all)[:3], "cheers": top(tot_cheer), "sub_gifters": top(tot_sub), "scope": scope}

    # ================================================================== Channel Points
    @r.post("/v26/live/{sid}/chest")
    def claim_chest(sid: str, user: dict = me):
        s = live_stream(sid)
        uid, hid = user["id"], s["host_id"]
        if uid == hid:
            raise HTTPException(400, "Hosts don't earn Channel Points")
        row = cp(uid, hid)
        at = dt(row.get("last_chest_at"))
        if not at or at + timedelta(seconds=CHEST_EVERY) > h.now():
            raise HTTPException(409, "The chest is not ready yet")
        ready = ts(h.now() - timedelta(seconds=CHEST_EVERY))      # atomic: only one concurrent claim can match this filter
        if not R(T("channel_points").update({"last_chest_at": ts()}).eq("viewer_id", uid).eq("creator_id", hid).lte("last_chest_at", ready)):
            raise HTTPException(409, "The chest is not ready yet")
        new = add_points(uid, hid, CHEST_POINTS)
        return {"points": new, "gained": CHEST_POINTS}

    @r.get("/v26/live/rewards/{creator_id}")
    def rewards(creator_id: str, user: dict = me):
        cid = uid_of(creator_id, "Creator")
        items = R(T("channel_rewards").select("*").eq("creator_id", cid).eq("enabled", True).order("cost").limit(30))
        return {"rewards": [{"id": i["id"], "title": i["title"], "cost": i["cost"]} for i in items]}

    @r.post("/v26/live/rewards")
    def reward_create(body: RewardIn, user: dict = me):
        if len(R(T("channel_rewards").select("id").eq("creator_id", user["id"]).eq("enabled", True))) >= 12:
            raise HTTPException(409, "You can have up to 12 rewards")
        row = R(T("channel_rewards").insert({"creator_id": user["id"], "title": body.title.strip(), "cost": body.cost}))[0]
        return {"reward": {"id": row["id"], "title": row["title"], "cost": row["cost"]}}

    @r.delete("/v26/live/rewards/{reward_id}")
    def reward_delete(reward_id: str, user: dict = me):
        T("channel_rewards").update({"enabled": False}).eq("id", uid_of(reward_id, "Reward")).eq("creator_id", user["id"]).execute()
        return {"ok": True}

    @r.post("/v26/live/{sid}/redeem")
    def redeem(sid: str, body: RedeemIn, user: dict = me):
        h.limiter.hit(f"lredeem:{user['id']}", 20, 60)
        s = live_stream(sid)
        rw = F(T("channel_rewards").select("*").eq("id", uid_of(body.reward_id, "Reward")).eq("creator_id", s["host_id"]).eq("enabled", True))
        if not rw:
            raise HTTPException(404, "Reward not found")
        if user["id"] == s["host_id"]:
            raise HTTPException(400, "Hosts can't redeem their own rewards")
        new = add_points(user["id"], s["host_id"], -int(rw["cost"]))
        if new is None:
            raise HTTPException(402, "Not enough Channel Points")
        R(T("channel_redemptions").insert({"reward_id": rw["id"], "reward_title": rw["title"], "viewer_id": user["id"], "creator_id": s["host_id"],
                                           "stream_id": sid, "cost": rw["cost"]}))
        who = user.get("display_name") or user["username"]
        ev = emit(sid, "redeem", {"text": f"{who} redeemed {rw['title']}"}, user)
        return {"points": new, "event": ev}

    # ================================================================== WebRTC signaling + co-host
    @r.post("/v26/live/{sid}/signal")
    def signal(sid: str, body: SignalIn, user: dict = me):
        h.limiter.hit(f"lsig:{user['id']}", 400, 60)
        s = live_stream(sid)
        to, uid = uid_of(body.to, "User"), user["id"]
        peers = {s["host_id"], s.get("cohost_id")}
        if uid not in peers and to not in peers:
            raise HTTPException(403, "Signaling is only allowed with the host or co-host")
        emit(sid, "rtc", {"type": body.type, "data": body.data, "from": uid}, None, to)
        return {"ok": True}

    @r.post("/v26/live/{sid}/cohost/request")
    def cohost_request(sid: str, user: dict = me):
        h.limiter.hit(f"lcoreq:{user['id']}", 6, 120)
        s = live_stream(sid)
        if user["id"] == s["host_id"]:
            raise HTTPException(400, "You are the host")
        if ban_of(s["host_id"], user["id"]):
            raise HTTPException(403, "You can't join right now")
        emit(sid, "cohost_req", {"text": f"{user.get('display_name') or user['username']} wants to join"}, user)
        return {"ok": True}

    @r.post("/v26/live/{sid}/cohost/invite")
    def cohost_invite(sid: str, body: CohostIn, user: dict = me):
        s = live_stream(sid)
        need_host(s, user)
        who = uid_of(body.user_id, "User")
        if who == user["id"]:
            raise HTTPException(400, "You are the host")
        emit(sid, "cohost_invite", {"text": "You were invited to join as co-host"}, user, who)
        return {"ok": True}

    @r.post("/v26/live/{sid}/cohost/accept")
    def cohost_accept(sid: str, user: dict = me):
        s = live_stream(sid)
        inv = R(T("live_events").select("id").eq("stream_id", sid).eq("kind", "cohost_invite").eq("to_user", user["id"])
                .gt("created_at", ts(h.now() - timedelta(minutes=3))).limit(1))
        if not inv:
            raise HTTPException(403, "You have no invitation")
        if s.get("cohost_id") and s["cohost_id"] != user["id"]:
            raise HTTPException(409, "There is already a co-host")
        R(T("live_streams").update({"cohost_id": user["id"], "cohost": mini(user)}).eq("id", sid))
        emit(sid, "cohost", {"text": f"{user.get('display_name') or user['username']} joined as co-host"}, user)
        return {"ok": True}

    @r.post("/v26/live/{sid}/cohost/end")
    def cohost_end(sid: str, user: dict = me):
        s = get_stream(sid)
        if user["id"] not in (s["host_id"], s.get("cohost_id")):
            raise HTTPException(403, "Only the host or the co-host can end this")
        if s.get("cohost_id"):
            R(T("live_streams").update({"cohost_id": None, "cohost": None}).eq("id", sid))
            emit(sid, "cohost_end", {"text": "Co-host left the stream"})
        return {"ok": True}

    return r
