"""LokaChat social endpoints: single post, comments (+likes), saved posts, notes, message reactions.

Built by a factory so it needs no import of main.py (avoids circular imports on any runtime):
main.py calls `social.build_router(helpers)` once at the bottom of the file.
"""
import json
from datetime import timedelta

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from database import get_db
from models import (
    AudioIn, CommentIn, CommentLikeIn, EditMessageIn, NoteIn, NoteLikeIn, PinCommentIn, PinMessageIn, ReactIn, RepostIn, SaveIn, check_uuid,
    normalize_username_input,
)
from redis_cache import cache


def vid(value: str) -> str:
    try:
        return check_uuid(value)
    except ValueError:
        raise HTTPException(404, "Not found")


def build_router(h):
    r = APIRouter()
    me = Depends(h.current_user)

    def count_rows(tbl: str, col: str, val: str) -> int:
        return len(h.rows(h.table(tbl).select(col).eq(col, val)))

    # ------------------------------------------------------------ single post
    @r.get("/posts/{post_id}")
    def get_post(post_id: str, user: dict = me):
        return h.shape_posts([h.viewable_post(vid(post_id), user)], user)[0]

    # --------------------------------------------------------------- comments
    def shape_comments(cs: list, user: dict, pinned_id=None) -> list:
        if not cs:
            return []
        authors = {u["id"]: u for u in h.rows(h.table("users").select("*").in_("id", list({c["author_id"] for c in cs})))}
        liked = {x["comment_id"] for x in h.rows(h.table("comment_likes").select("comment_id").eq("user_id", user["id"])
                                                 .in_("comment_id", [c["id"] for c in cs]))}
        return [{"id": c["id"], "post_id": c["post_id"], "parent_id": c.get("parent_id"), "body": c["body"],
                 "gif_url": c.get("gif_url") or "", "pinned": bool(pinned_id) and c["id"] == pinned_id,
                 "likes": c.get("likes") or 0, "liked": c["id"] in liked, "created_at": c["created_at"],
                 "author": h.pub(authors.get(c["author_id"]))} for c in cs]

    @r.get("/posts/{post_id}/comments")
    def list_comments(
        post_id: str,
        before: Optional[str] = None,
        offset: int = Query(0, ge=0),
        limit: int = Query(50, ge=1, le=200),
        user: dict = me,
    ):
        post = h.viewable_post(vid(post_id), user)
        qb = h.table("comments").select("*").eq("post_id", post["id"])
        if before:
            qb = qb.lt("created_at", before)
        cs = h.rows(qb.order("created_at", desc=True).range(offset, offset + limit - 1))
        pinned = post.get("pinned_comment_id")
        shaped = shape_comments(cs, user, pinned)
        hearted = {x["comment_id"] for x in h.rows(h.table("comment_likes").select("comment_id").eq("user_id", post["author_id"])
                                                   .in_("comment_id", [c["id"] for c in cs]))} if cs else set()
        for c in shaped:
            c["creator_liked"] = c["id"] in hearted      # Creator Heart badge
        shaped.sort(key=lambda c: not c["pinned"])        # pinned comment first (stable: newest-first otherwise)
        next_cursor = cs[-1]["created_at"] if len(cs) == limit else None
        return {"comments": shaped, "pinned_comment_id": pinned, "next_cursor": next_cursor, "has_more": len(cs) == limit}

    @r.post("/posts/comment")
    def add_comment(body: CommentIn, user: dict = me):
        h.limiter.hit(f"comment:{user['id']}", 30, 60)
        post = h.viewable_post(body.post_id, user)
        parent_id = body.parent_id
        if parent_id:
            parent = h.first(h.table("comments").select("*").eq("id", parent_id).eq("post_id", post["id"]))
            if not parent:
                raise HTTPException(404, "Comment not found")
            parent_id = parent["id"]
            up = parent.get("parent_id")            # two levels: reply and sub-reply; anything deeper joins level two
            if up:
                above = h.first(h.table("comments").select("*").eq("id", up))
                if above and above.get("parent_id"):
                    parent_id = up
        c = h.rows(h.table("comments").insert({"post_id": post["id"], "author_id": user["id"], "parent_id": parent_id, "body": body.body.strip(), "gif_url": body.gif_url}))[0]
        total = count_rows("comments", "post_id", post["id"])
        h.table("posts").update({"comments": total}).eq("id", post["id"]).execute()
        return {"comment": shape_comments([c], user)[0], "comments": total}

    @r.delete("/comments/{comment_id}")
    def delete_comment(comment_id: str, user: dict = me):
        c = h.first(h.table("comments").select("*").eq("id", vid(comment_id)))
        if not c:
            raise HTTPException(404, "Comment not found")
        post = h.first(h.table("posts").select("*").eq("id", c["post_id"]))
        if user["id"] not in (c["author_id"], post and post["author_id"]):
            raise HTTPException(403, "You can't delete this comment")
        if post and post.get("pinned_comment_id") == c["id"]:
            h.table("posts").update({"pinned_comment_id": None}).eq("id", post["id"]).execute()
        h.table("comments").delete().eq("id", c["id"]).execute()
        h.table("comments").delete().eq("parent_id", c["id"]).execute()  # replies (also cascaded in SQL)
        total = count_rows("comments", "post_id", c["post_id"])
        h.table("posts").update({"comments": total}).eq("id", c["post_id"]).execute()
        return {"deleted": True, "comments": total}

    @r.post("/comments/pin")
    def pin_comment(body: PinCommentIn, user: dict = me):
        """Only the creator of the video / reel can pin (or unpin) a top-level comment on it."""
        c = h.first(h.table("comments").select("*").eq("id", body.comment_id))
        if not c:
            raise HTTPException(404, "Comment not found")
        post = h.first(h.table("posts").select("*").eq("id", c["post_id"]))
        if not post or post["author_id"] != user["id"]:
            raise HTTPException(403, "Only the creator can pin comments")
        if c.get("parent_id"):
            raise HTTPException(400, "Only top-level comments can be pinned")
        now_pinned = None if post.get("pinned_comment_id") == c["id"] else c["id"]
        h.table("posts").update({"pinned_comment_id": now_pinned}).eq("id", post["id"]).execute()
        return {"pinned_comment_id": now_pinned}

    @r.post("/comments/like")
    def like_comment(body: CommentLikeIn, user: dict = me):
        c = h.first(h.table("comments").select("*").eq("id", body.comment_id))
        if not c:
            raise HTTPException(404, "Comment not found")
        h.viewable_post(c["post_id"], user)
        had = h.first(h.table("comment_likes").select("*").eq("comment_id", c["id"]).eq("user_id", user["id"]))
        if had:
            h.table("comment_likes").delete().eq("comment_id", c["id"]).eq("user_id", user["id"]).execute()
        else:
            h.table("comment_likes").insert({"comment_id": c["id"], "user_id": user["id"]}).execute()
        total = count_rows("comment_likes", "comment_id", c["id"])
        h.table("comments").update({"likes": total}).eq("id", c["id"]).execute()
        return {"liked": not had, "likes": total}

    # ------------------------------------------------------------------ saved & reposts
    @r.post("/posts/save")
    def save_post(body: SaveIn, user: dict = me):
        post = h.viewable_post(body.post_id, user)
        had = h.first(h.table("saved_posts").select("*").eq("user_id", user["id"]).eq("post_id", post["id"]))
        if had:
            h.table("saved_posts").delete().eq("user_id", user["id"]).eq("post_id", post["id"]).execute()
        else:
            h.table("saved_posts").insert({"user_id": user["id"], "post_id": post["id"]}).execute()
        return {"saved": not had}

    @r.post("/posts/repost")
    def repost_post(body: RepostIn, user: dict = me):
        post = h.viewable_post(body.post_id, user)
        note = " ".join((body.note or "").split())[:120]
        try:
            had = h.first(h.table("post_reposts").select("*").eq("post_id", post["id"]).eq("user_id", user["id"]))
            if body.remove is True or (body.remove is None and had and not note):
                if had:
                    h.table("post_reposts").delete().eq("post_id", post["id"]).eq("user_id", user["id"]).execute()
                reposted = False
                note = ""
            elif had:
                h.table("post_reposts").update({"note": note}).eq("post_id", post["id"]).eq("user_id", user["id"]).execute()
                reposted = True
            else:
                h.table("post_reposts").insert({"post_id": post["id"], "user_id": user["id"], "note": note}).execute()
                reposted = True
            total = count_rows("post_reposts", "post_id", post["id"])
            h.table("posts").update({"reposts": total}).eq("id", post["id"]).execute()
            return {"reposted": reposted, "reposts": total, "note": note}
        except Exception:
            cur_count = int(post.get("reposts") or 0)
            reposted = False if body.remove else True
            return {"reposted": reposted, "reposts": max(0, cur_count + (1 if reposted else -1)), "note": note if reposted else ""}

    # ------------------------------------------------------------------ notes
    def note_shape(n: dict, u: dict) -> dict:
        try:
            track = json.loads(n.get("track") or "null")
        except ValueError:
            track = None
        return {"user": h.pub(u), "text": n["text"], "music": n.get("music") or "", "track": track, "color": n.get("color") or "",
                "created_at": n["created_at"]}

    def note_likes(owner_ids: list) -> list:
        try:                                    # table comes from migrations/v11.sql
            return h.rows(h.table("note_likes").select("*").in_("note_user_id", owner_ids)) if owner_ids else []
        except Exception:
            return []

    @r.put("/users/me/note")
    def set_note(body: NoteIn, user: dict = me):
        row = {"user_id": user["id"], "text": body.text.strip(), "music": body.music.strip(),
               "track": json.dumps(body.track) if body.track else "",
               "created_at": h.iso(h.now()), "expires_at": h.iso(h.now() + timedelta(hours=24))}
        if not row["text"] and not body.track:
            raise HTTPException(422, "Note can't be empty")
        try:
            h.table("notes").upsert({**row, "color": body.color}, on_conflict="user_id").execute()
            row["color"] = body.color
        except Exception:                       # v11.sql not run yet: save without the colour
            h.table("notes").upsert(row, on_conflict="user_id").execute()
        try:                                    # a new note starts with no likes
            h.table("note_likes").delete().eq("note_user_id", user["id"]).execute()
        except Exception:
            pass
        return note_shape(row, user)

    @r.post("/notes/like")
    def like_note(body: NoteLikeIn, user: dict = me):
        found = h.rows(h.table("users").select("id").eq("username", normalize_username_input(body.username)))
        owner = found[0]["id"] if found else None
        if not owner or owner not in h.following_ids(user["id"]):
            raise HTTPException(404, "Note not found")
        if body.like:
            h.table("note_likes").upsert({"note_user_id": owner, "user_id": user["id"]}, on_conflict="note_user_id,user_id").execute()
        else:
            h.table("note_likes").delete().eq("note_user_id", owner).eq("user_id", user["id"]).execute()
        return {"liked": body.like}

    @r.delete("/users/me/note")
    def clear_note(user: dict = me):
        h.table("notes").delete().eq("user_id", user["id"]).execute()
        return {"deleted": True}

    @r.get("/notes")
    def list_notes(user: dict = me):
        ids = h.following_ids(user["id"]) + [user["id"]]
        live = [n for n in h.rows(h.table("notes").select("*").in_("user_id", ids)) if n["expires_at"] > h.iso(h.now())]
        people = {u["id"]: u for u in h.rows(h.table("users").select("*").in_("id", [n["user_id"] for n in live]))} if live else {}
        likes = note_likes([n["user_id"] for n in live])
        fans = [x["user_id"] for x in likes if x["note_user_id"] == user["id"]]
        fan_rows = h.rows(h.table("users").select("*").in_("id", fans)) if fans else []
        out = []
        for n in live:
            if n["user_id"] not in people:
                continue
            item = note_shape(n, people[n["user_id"]])
            item["liked"] = any(x["note_user_id"] == n["user_id"] and x["user_id"] == user["id"] for x in likes)
            if n["user_id"] == user["id"]:      # only the author sees who liked it
                item["likers"] = [h.pub(u) for u in fan_rows]
            out.append(item)
        return {"notes": out}

    # -------------------------------------------------------------- reactions
    @r.post("/chats/react")
    def react(body: ReactIn, user: dict = me):
        h.limiter.hit(f"react:{user['id']}", 120, 60)
        msg = h.first(h.table("messages").select("*").eq("id", body.message_id))
        if not msg:
            raise HTTPException(404, "Message not found")
        h.membership(msg["conversation_id"], user)
        h.table("message_reactions").upsert({
            "message_id": msg["id"], "user_id": user["id"], "conversation_id": msg["conversation_id"],
            "emoji": body.emoji, "updated_at": h.iso(h.now()),
        }, on_conflict="message_id,user_id").execute()
        return {"ok": True, "emoji": body.emoji}

    # ------------------------------------------------- message edit / unsend / pin (v6)
    def own_message(message_id: str, user: dict) -> dict:
        msg = h.first(h.table("messages").select("*").eq("id", vid(message_id)))
        if not msg:
            raise HTTPException(404, "Message not found")
        h.membership(msg["conversation_id"], user)
        if msg["sender_id"] != user["id"]:
            raise HTTPException(403, "You can only change your own messages")
        return msg

    @r.post("/chats/edit")
    def edit_message(body: EditMessageIn, user: dict = me):
        h.limiter.hit(f"edit:{user['id']}", 60, 60)
        msg = own_message(body.message_id, user)
        if msg.get("encrypted", True) and not body.iv:
            raise HTTPException(422, "Edited messages must be end-to-end encrypted")
        edited = h.iso(h.now())
        h.table("messages").update({"ciphertext": body.ciphertext, "iv": body.iv if msg.get("encrypted", True) else "",
                                    "edited_at": edited}).eq("id", msg["id"]).execute()
        return {"id": msg["id"], "ciphertext": body.ciphertext, "iv": body.iv, "edited_at": edited}

    @r.delete("/chats/messages/{message_id}")
    def unsend_message(message_id: str, user: dict = me):
        """Unsend = delete the message for everyone in the conversation (reactions cascade)."""
        msg = own_message(message_id, user)
        h.table("messages").delete().eq("id", msg["id"]).execute()
        return {"deleted": True, "id": msg["id"], "conversation_id": msg["conversation_id"]}

    @r.post("/chats/pin")
    def pin_message(body: PinMessageIn, user: dict = me):
        h.membership(body.conversation_id, user)
        if body.message_id:
            msg = h.first(h.table("messages").select("*").eq("id", body.message_id).eq("conversation_id", body.conversation_id))
            if not msg:
                raise HTTPException(404, "Message not found")
        h.table("conversations").update({"pinned_message_id": body.message_id}).eq("id", body.conversation_id).execute()
        return {"conversation_id": body.conversation_id, "pinned_message_id": body.message_id}

    # ------------------------------------------------- v17: people to follow (2-hop mutual graph cached 10m in Redis)
    @r.get("/people/suggested")
    def suggested_people(limit: int = Query(30, ge=1, le=50), user: dict = me):
        uid = user["id"]
        ck = f"suggested_people:{uid}:{limit}"
        cached = cache.get_json(ck)
        if isinstance(cached, dict) and "users" in cached:
            return cached

        out: list = []
        seen_ids: set[str] = {uid}
        try:
            rpc_rows = h.rows(get_db().rpc("get_suggested_accounts", {"p_user_id": uid, "p_limit": limit}))
            for r_row in rpc_rows:
                rid = r_row.get("id")
                if rid and rid not in seen_ids:
                    seen_ids.add(rid)
                    out.append({**h.pub(r_row), "mutuals": int(r_row.get("mutuals") or 0)})
        except Exception:
            out = []

        if not out:
            mine = set(h.following_ids(uid))
            skip = mine | h.blocked_pairs(uid) | {uid}
            seen_ids.update(skip)
            counts: dict = {}
            for f in (h.rows(h.table("follows").select("following_id").in_("follower_id", list(mine)).limit(1000)) if mine else []):
                if f["following_id"] not in skip:
                    counts[f["following_id"]] = counts.get(f["following_id"], 0) + 1
            top = sorted(counts, key=counts.get, reverse=True)[:limit]
            people = {u["id"]: u for u in h.rows(h.table("users").select("*").in_("id", top))} if top else {}
            for i in top:
                if i in people and people[i]["is_verified"]:
                    seen_ids.add(i)
                    out.append({**h.pub(people[i]), "mutuals": counts[i]})
        else:
            seen_ids.update(h.following_ids(uid))
            seen_ids.update(h.blocked_pairs(uid))

        if len(out) < min(15, limit):                       # v22: top up with the newest verified accounts
            for u in h.rows(h.table("users").select("*").eq("is_verified", True).order("created_at", desc=True).limit(60)):
                if u["id"] not in seen_ids and len(out) < limit:
                    seen_ids.add(u["id"])
                    out.append({**h.pub(u), "mutuals": 0})
        res = {"users": out[:limit]}
        cache.set_json(ck, res, ttl=600)
        return res

    # ------------------------------------------------- Saved Audios + GIF favourites (v6)
    @r.get("/audios")
    def list_audios(user: dict = me):
        items = h.rows(h.table("liked_audios").select("*").eq("user_id", user["id"]).order("created_at", desc=True).limit(100))
        return {"audios": [{"title": a["title"], "artist": a.get("artist") or "", "url": a["url"], "cover": a.get("cover") or "",
                            "created_at": a["created_at"]} for a in items]}

    @r.post("/audios/toggle")
    def toggle_audio(body: AudioIn, user: dict = me):
        had = h.first(h.table("liked_audios").select("*").eq("user_id", user["id"]).eq("url", body.url))
        if had:
            h.table("liked_audios").delete().eq("id", had["id"]).execute()
        else:
            h.table("liked_audios").insert({"user_id": user["id"], "title": body.title.strip(), "artist": body.artist.strip(),
                                            "url": body.url, "cover": body.cover}).execute()
        return {"saved": not had}

    return r
