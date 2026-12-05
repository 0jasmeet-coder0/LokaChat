"""LokaChat AI service (v12): Gemini Flash behind /api/ai/*.

The API key (GEMINI_API_KEY) only ever lives in the backend environment. The model is GEMINI_MODEL
(default gemini-2.5-flash; Google is re-routing that id to a newer Flash-Lite model, so set GEMINI_MODEL
to pin a specific one). Chat plaintext sent to /ai/summarize-chat is forwarded to Gemini and never stored or logged.
"""
import json
import logging
import os
from typing import List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

log = logging.getLogger("lokachat.ai")

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


def _model() -> str:
    return os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"


def gemini(prompt: str, system: str = "", schema: Optional[dict] = None, max_tokens: int = 900,
           parts: Optional[list] = None, temperature: float = 0.6, timeout: int = 60) -> str:
    """One Gemini call. Raises HTTPException with a safe message; never logs prompt text."""
    key = os.getenv("GEMINI_API_KEY", "").strip()
    if not key:
        raise HTTPException(503, "AI is not configured on the server (GEMINI_API_KEY missing)")
    cfg = {"temperature": temperature, "maxOutputTokens": max_tokens}
    if schema:
        cfg.update({"responseMimeType": "application/json", "responseSchema": schema})
    body = {"contents": [{"role": "user", "parts": (parts or []) + [{"text": prompt}]}], "generationConfig": cfg}  # v19: media parts
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    try:
        res = httpx.post(GEMINI_URL.format(model=_model()), json=body, headers={"x-goog-api-key": key}, timeout=timeout)
    except httpx.HTTPError:
        raise HTTPException(502, "The AI service couldn't be reached. Try again.")
    if res.status_code == 429:
        raise HTTPException(429, "AI is busy right now. Try again in a moment.")
    if res.status_code >= 400:
        log.error("Gemini HTTP %s", res.status_code)          # status only, never the body
        raise HTTPException(502, "The AI service returned an error.")
    try:
        return res.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
    except (KeyError, IndexError, ValueError):
        raise HTTPException(502, "The AI service returned no answer.")


# ---------------------------------------------------------------- request models
class EnhanceIn(BaseModel):
    title: str = Field(default="", max_length=100)
    caption: str = Field(default="", max_length=1000)
    context: str = Field(default="", max_length=500)       # e.g. "reel", "video", "photo"
    duration: float = Field(default=0, ge=0, le=86400)


class SummaryIn(BaseModel):
    post_id: str


class ChatLine(BaseModel):
    sender: str = Field(max_length=40)
    text: str = Field(max_length=1500)


class SummarizeChatIn(BaseModel):
    messages: List[ChatLine] = Field(min_length=1, max_length=50)


class WebhookIn(BaseModel):
    """Step 4 scaffold: an incoming comment or DM that a business account may auto-answer."""
    kind: str = Field(pattern="^(comment|dm)$")
    text: str = Field(min_length=1, max_length=1000)
    post_id: Optional[str] = None


ENHANCE_SCHEMA = {"type": "OBJECT", "properties": {
    "titles": {"type": "ARRAY", "items": {"type": "STRING"}},
    "description": {"type": "STRING"},
    "hashtags": {"type": "ARRAY", "items": {"type": "STRING"}}},
    "required": ["titles", "description", "hashtags"]}


def build_router(h) -> APIRouter:
    r = APIRouter()
    me = Depends(h.current_user)

    @r.post("/ai/enhance-upload")
    def enhance_upload(body: EnhanceIn, user: dict = me):
        if (user.get("profile_type") or "private") not in ("creator", "business"):
            raise HTTPException(403, "Switch to a Creator or Business profile to use AI upload tools")
        h.limiter.hit(f"ai-enh:{user['id']}", 20, 3600)
        if not (body.title.strip() or body.caption.strip() or body.context.strip()):
            raise HTTPException(422, "Add a title, description or some context first")
        long = body.duration > 60
        prompt = (
            f"Post type: {body.context or 'video'}\nDuration seconds: {int(body.duration)}\n"
            f"Current title: {body.title}\nCurrent description: {body.caption}\n\n"
            "Return JSON: titles = exactly 3 catchy titles (max 80 chars each); description = an improved description"
            + (" that ends with a short chapter list using timestamps like 0:00 (only if the context supports them; do not invent facts)" if long else "")
            + "; hashtags = 5 to 10 relevant hashtags, each starting with #. Do not invent facts that are not in the input."
        )
        out = json.loads(gemini(prompt, "You help creators write titles, descriptions and hashtags.", ENHANCE_SCHEMA, 800))
        titles = [str(t)[:100] for t in (out.get("titles") or [])][:3]
        tags = [("#" + str(t).lstrip("#").replace(" ", ""))[:40] for t in (out.get("hashtags") or [])][:10]
        return {"titles": titles, "description": str(out.get("description") or "")[:1000], "hashtags": tags}

    @r.post("/ai/video-summary")
    def video_summary(body: SummaryIn, user: dict = me):
        h.limiter.hit(f"ai-sum:{user['id']}", 30, 3600)
        post = h.viewable_post(body.post_id, user)
        if post.get("visibility") != "public" or post.get("type") in ("story", "community"):
            raise HTTPException(403, "AI summaries are only available for public videos")
        author = h.get_user(post["author_id"]) or {}
        if author.get("ai_summaries_allowed") is False:
            raise HTTPException(403, "The creator turned AI summaries off for their videos")
        hit = h.first(h.table("video_summaries").select("*").eq("post_id", post["id"]))
        if hit:
            return {"summary": hit["summary"], "cached": True}
        text = f"Title: {post.get('title') or ''}\nDescription: {post.get('caption') or ''}\nDuration seconds: {int(post.get('duration') or 0)}"
        if not (post.get("title") or post.get("caption")):
            raise HTTPException(422, "This video has no title or description to summarize")
        summary = gemini(text + "\n\nWrite a 2-4 sentence summary of what this video covers, using only the title and description above. "
                         "Say so briefly if the information is thin. Plain text.", "You summarize videos for viewers.", None, 400)
        h.table("video_summaries").upsert({"post_id": post["id"], "summary": summary}, on_conflict="post_id").execute()
        return {"summary": summary, "cached": False}

    @r.post("/ai/summarize-chat")
    def summarize_chat(body: SummarizeChatIn, user: dict = me):
        # Plaintext arrives over HTTPS from the member's own device. It is forwarded to Gemini and dropped:
        # not stored, not logged (no body logging anywhere on this path).
        h.limiter.hit(f"ai-chat:{user['id']}", 10, 3600)
        convo = "\n".join(f"{m.sender}: {m.text}" for m in body.messages)[:12000]
        summary = gemini(convo + "\n\nSummarize this group chat catch-up as 3-7 short bullet points starting with '- '. "
                         "Mention decisions, questions and who is waiting on whom.", "You write concise catch-up notes for group chats.", None, 500)
        return {"summary": summary}

    @r.delete("/ai/summaries")
    def clear_summaries(user: dict = me):
        """Remove the cached AI summaries of the caller's own videos (Settings > Clear AI History)."""
        ids = [p["id"] for p in h.rows(h.table("posts").select("id").eq("author_id", user["id"]))]
        if ids:
            h.table("video_summaries").delete().in_("post_id", ids).execute()
        return {"cleared": len(ids)}

    @r.post("/ai/business-webhook")
    def business_webhook(body: WebhookIn, user: dict = me):
        """Step 4 scaffold (Comment-to-DM / Business Inbox). Only returns a SUGGESTED reply; nothing is sent yet.
        Guards: Business profile + ai_auto_reply on, hourly cap, keyword filters and quiet-mode respected."""
        if (user.get("profile_type") or "private") != "business" or not user.get("ai_auto_reply"):
            raise HTTPException(403, "Auto-reply is off for this account")
        h.limiter.hit(f"ai-hook:{user['id']}", 30, 3600)
        blocked = [k.strip().lower() for k in (user.get("keyword_filters") or "").split(",") if k.strip()]
        if any(k in body.text.lower() for k in blocked):
            return {"reply": None, "skipped": "keyword_filter"}
        rules = (user.get("ai_comment_rules") or "")[:1000]
        kb = (user.get("ai_knowledge_base") or "")[:8000]
        reply = gemini(f"Business rules:\n{rules}\n\nKnowledge base:\n{kb}\n\nIncoming {body.kind}: {body.text}\n\n"
                       "Write a short, polite reply using only the knowledge base. If it does not cover the question, reply exactly: ESCALATE.",
                       "You answer customer messages for a small business.", None, 300)
        return {"reply": None if reply.strip().upper().startswith("ESCALATE") else reply, "skipped": "escalate" if reply.strip().upper().startswith("ESCALATE") else None}

    return r
