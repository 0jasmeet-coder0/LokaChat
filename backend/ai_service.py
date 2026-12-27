"""LokaChat / Aurora AI service (v37): powered by the 8-layer Aurora AI stack (`aurora_ai.py`).

The API key (GEMINI_API_KEY) only ever lives in the backend environment. Chat plaintext sent to
/ai/summarize-chat is forwarded to Gemini and never stored, cached, or logged.
"""
import hashlib
import hmac
import json
import logging
import os
import time
from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from config import settings

from aurora_ai import (
    NO_INFO_REPLY,
    ai_cache,
    build_system_prompt,
    call_gemini_async,
    call_gemini_sync,
    log_ai_telemetry,
    parse_json_reply,
    require_post_access,
    route_model,
    sanitize_output_guardrail,
    sanitize_structured_payload,
    scan_input_guardrail,
    tool_summarize_unread_chat,
    tool_summarize_video,
)

log = logging.getLogger("lokachat.ai")


def _model() -> str:
    return os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"


def gemini(prompt: str, system: str = "", schema: Optional[dict] = None, max_tokens: int = 900,
           parts: Optional[list] = None, temperature: float = 0.6, timeout: int = 60) -> str:
    """Sync Gemini call backed by Layer 1 + Layer 6 output guardrails. Never logs prompt text."""
    text, _ = call_gemini_sync(
        prompt=prompt,
        system=system,
        schema=schema,
        max_tokens=max_tokens,
        parts=parts,
        temperature=temperature,
        timeout=timeout,
    )
    if schema is None:
        text, _ = sanitize_output_guardrail(text)
    return text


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
    conversation_id: Optional[str] = None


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
    async def enhance_upload(body: EnhanceIn, bg: BackgroundTasks, user: dict = me):
        t0 = time.monotonic()
        if (user.get("profile_type") or "private") not in ("creator", "business"):
            raise HTTPException(403, "Switch to a Creator or Business profile to use AI upload tools")
        h.limiter.hit(f"ai-enh:{user['id']}", 20, 3600)
        if not (body.title.strip() or body.caption.strip() or body.context.strip()):
            raise HTTPException(422, "Add a title, description or some context first")
        for fld in (body.title, body.caption, body.context):
            blocked, trig = scan_input_guardrail(fld)
            if blocked:
                bg.add_task(
                    log_ai_telemetry,
                    route="/ai/enhance-upload", tool="enhance_upload",
                    latency_ms=int((time.monotonic() - t0) * 1000), cache_hit=False,
                    model_tier="none", guardrail_triggered=trig, status="blocked",
                )
                raise HTTPException(400, "Input blocked by Aurora AI safety guardrails")
        long = body.duration > 60
        prompt = (
            f"Post type: {body.context or 'video'}\nDuration seconds: {int(body.duration)}\n"
            f"Current title: {body.title}\nCurrent description: {body.caption}\n\n"
            "Return JSON: titles = exactly 3 catchy titles (max 80 chars each); description = an improved description"
            + (" that ends with a short chapter list using timestamps like 0:00 (only if the context supports them; do not invent facts)" if long else "")
            + "; hashtags = 5 to 10 relevant hashtags, each starting with #. Do not invent facts that are not in the input."
        )
        tier, model_id = route_model("enhance_upload", len(prompt))
        try:
            raw, used_model = await call_gemini_async(
                prompt,
                build_system_prompt("You help Aurora creators write titles, descriptions and hashtags."),
                ENHANCE_SCHEMA,
                800,
                temperature=0.4,
                model_id=model_id,
            )
            out = parse_json_reply(raw)
        except HTTPException as exc:
            if exc.status_code == 429:
                raise
            log.exception("enhance_upload AI call failed")
            raise HTTPException(502, "AI upload assistant is temporarily unavailable. Try again.")
        except Exception:
            log.exception("enhance_upload AI parsing/execution failed")
            raise HTTPException(502, "AI upload assistant returned an unexpected response. Try again.")
        if not isinstance(out, dict):
            out = {}
        out, out_trig = sanitize_structured_payload(out)
        titles = [str(t)[:100] for t in (out.get("titles") or [])][:3]
        tags = [("#" + str(t).lstrip("#").replace(" ", ""))[:40] for t in (out.get("hashtags") or [])][:10]
        bg.add_task(
            log_ai_telemetry,
            route="/ai/enhance-upload", tool="enhance_upload",
            latency_ms=int((time.monotonic() - t0) * 1000), cache_hit=False,
            model_tier=tier, model_id=used_model, guardrail_triggered=out_trig, status="ok",
        )
        return {"titles": titles, "description": str(out.get("description") or "")[:1000], "hashtags": tags}

    @r.post("/ai/video-summary")
    async def video_summary(body: SummaryIn, bg: BackgroundTasks, user: dict = me):
        t0 = time.monotonic()
        h.limiter.hit(f"ai-sum:{user['id']}", 30, 3600)
        post = require_post_access(h, body.post_id, user, require_ai_enabled=True)
        if post.get("visibility") != "public" or post.get("type") in ("story", "community"):
            raise HTTPException(403, "AI summaries are only available for public videos")

        # Layer 7: 10-min in-memory TTL cache before DB hit / LLM call
        ck = ai_cache.make_key("video_summary", post["id"])
        mem_hit, mem_val = ai_cache.get(ck)
        if mem_hit and isinstance(mem_val, str):
            log_ai_telemetry(
                route="/ai/video-summary", tool="summarize_video",
                latency_ms=int((time.monotonic() - t0) * 1000), cache_hit=True,
                model_tier="none", status="ok",
            )
            return {"summary": mem_val, "cached": True}

        try:
            hit = h.first(h.table("video_summaries").select("*").eq("post_id", post["id"]))
        except Exception:
            log.exception("video_summaries lookup failed for post %s", post.get("id"))
            hit = None
        if hit and hit.get("summary"):
            cleaned, _ = sanitize_output_guardrail(str(hit.get("summary") or ""))
            if cleaned:
                ai_cache.set(ck, cleaned)
                log_ai_telemetry(
                    route="/ai/video-summary", tool="summarize_video",
                    latency_ms=int((time.monotonic() - t0) * 1000), cache_hit=True,
                    model_tier="none", status="ok",
                )
                return {"summary": cleaned, "cached": True}

        tool_res = tool_summarize_video(h, user, post["id"])
        if not tool_res.get("has_context"):
            raise HTTPException(422, "This video has no title or description to summarize")
        tier, model_id = route_model("video_summary", len(tool_res.get("context") or ""))
        used_model = model_id
        fallback_used = False
        try:
            raw, used_model = await call_gemini_async(
                tool_res["context"] + "\n\nWrite a concise 2-4 sentence summary of what this video covers, using ONLY the grounded details above. "
                f"If the details are missing or insufficient, say \"{NO_INFO_REPLY}\" Plain text.",
                build_system_prompt("You summarize Aurora videos accurately for viewers."),
                None,
                400,
                temperature=0.25,
                model_id=model_id,
            )
        except HTTPException as exc:
            if exc.status_code == 429:
                raise
            log.exception("video_summary AI call failed for post %s", post.get("id"))
            fallback_used = True
            raw = str(tool_res.get("context") or NO_INFO_REPLY)[:450]
        except Exception:
            log.exception("video_summary unexpected error for post %s", post.get("id"))
            fallback_used = True
            raw = str(tool_res.get("context") or NO_INFO_REPLY)[:450]

        summary, out_trig = sanitize_output_guardrail(raw)
        if not summary:
            summary = NO_INFO_REPLY
        if not fallback_used:
            try:
                h.table("video_summaries").upsert({"post_id": post["id"], "summary": summary}, on_conflict="post_id").execute()
            except Exception:
                log.exception("video_summaries cache write failed for post %s", post.get("id"))
            ai_cache.set(ck, summary)
        bg.add_task(
            log_ai_telemetry,
            route="/ai/video-summary", tool="summarize_video",
            latency_ms=int((time.monotonic() - t0) * 1000), cache_hit=False,
            model_tier=tier, model_id=used_model, guardrail_triggered=out_trig,
            status="fallback" if fallback_used else "ok",
        )
        return {"summary": summary, "cached": False}

    @r.post("/ai/summarize-chat")
    async def summarize_chat(body: SummarizeChatIn, bg: BackgroundTasks, user: dict = me):
        # Plaintext arrives over HTTPS from the member's own device. It is forwarded to Gemini and dropped:
        # never stored, never cached, never logged.
        t0 = time.monotonic()
        h.limiter.hit(f"ai-chat:{user['id']}", 10, 3600)
        for m in body.messages:
            blocked, trig = scan_input_guardrail(m.text)
            if blocked:
                log_ai_telemetry(
                    route="/ai/summarize-chat", tool="summarize_unread_chat",
                    latency_ms=int((time.monotonic() - t0) * 1000), cache_hit=False,
                    model_tier="none", guardrail_triggered=trig, status="blocked",
                )
                raise HTTPException(400, "Message content blocked by Aurora AI safety guardrails")

        tool_res = tool_summarize_unread_chat(
            h,
            user,
            conversation_id=body.conversation_id,
            messages=[{"sender": m.sender, "text": m.text} for m in body.messages],
        )
        if not tool_res["has_context"]:
            return {"summary": f"- {NO_INFO_REPLY}"}

        tier, model_id = route_model("summarize_chat", len(tool_res.get("context") or ""))
        used_model = model_id
        fallback_used = False
        try:
            raw, used_model = await call_gemini_async(
                tool_res["context"] + "\n\nSummarize this Aurora group chat catch-up as 3-7 short bullet points starting with '- '. "
                "Mention decisions, questions and who is waiting on whom. Use ONLY the messages above; never invent details.",
                build_system_prompt("You write concise catch-up notes for Aurora group chats."),
                None,
                500,
                temperature=0.25,
                model_id=model_id,
            )
        except HTTPException as exc:
            if exc.status_code == 429:
                raise
            log.exception("summarize_chat AI call failed")
            fallback_used = True
            raw = "\n".join(f"- {ln[:160]}" for ln in str(tool_res.get("context") or "").splitlines()[:5] if ln.strip()) or f"- {NO_INFO_REPLY}"
        except Exception:
            log.exception("summarize_chat unexpected error")
            fallback_used = True
            raw = "\n".join(f"- {ln[:160]}" for ln in str(tool_res.get("context") or "").splitlines()[:5] if ln.strip()) or f"- {NO_INFO_REPLY}"
        summary, out_trig = sanitize_output_guardrail(raw)
        bg.add_task(
            log_ai_telemetry,
            route="/ai/summarize-chat", tool="summarize_unread_chat",
            latency_ms=int((time.monotonic() - t0) * 1000), cache_hit=False,
            model_tier=tier, model_id=used_model, guardrail_triggered=out_trig,
            status="fallback" if fallback_used else "ok",
        )
        return {"summary": summary or f"- {NO_INFO_REPLY}"}

    @r.delete("/ai/summaries")
    def clear_summaries(user: dict = me):
        """Remove the cached AI summaries of the caller's own videos (Settings > Clear AI History)."""
        ids = [p["id"] for p in h.rows(h.table("posts").select("id").eq("author_id", user["id"]))]
        if ids:
            h.table("video_summaries").delete().in_("post_id", ids).execute()
        ai_cache.clear_prefix("video_summary:")
        ai_cache.clear_prefix("ai_on_demand:")
        return {"cleared": len(ids)}

    @r.post("/ai/business-webhook")
    async def business_webhook(body: WebhookIn, request: Request, bg: BackgroundTasks, user: dict = me):
        """Step 4 scaffold (Comment-to-DM / Business Inbox). Only returns a SUGGESTED reply; nothing is sent yet.
        Guards: optional/enforced HMAC-SHA256 signature verification, Business profile + ai_auto_reply on,
        hourly cap, keyword filters and quiet-mode respected."""
        t0 = time.monotonic()
        sig = (
            request.headers.get("x-aurora-signature")
            or request.headers.get("x-webhook-signature")
            or request.headers.get("x-hub-signature-256")
            or ""
        ).strip()
        require_hmac = os.getenv("REQUIRE_WEBHOOK_HMAC", "").strip().lower() in ("1", "true", "yes")
        if sig or require_hmac:
            secret = settings.WEBHOOK_SECRET
            if not secret:
                raise HTTPException(503, "Webhook signing secret is not configured")
            raw_bytes = await request.body()
            expected_hex = hmac.new(secret.encode("utf-8"), raw_bytes, hashlib.sha256).hexdigest()
            provided_hex = sig[7:].strip() if sig.lower().startswith("sha256=") else sig
            if not provided_hex or not hmac.compare_digest(provided_hex.lower(), expected_hex.lower()):
                raise HTTPException(401, "Invalid webhook signature")
        if (user.get("profile_type") or "private") != "business" or not user.get("ai_auto_reply"):
            raise HTTPException(403, "Auto-reply is off for this account")
        h.limiter.hit(f"ai-hook:{user['id']}", 30, 3600)
        blocked_inp, trig = scan_input_guardrail(body.text)
        if blocked_inp:
            bg.add_task(
                log_ai_telemetry,
                route="/ai/business-webhook", tool="business_webhook",
                latency_ms=int((time.monotonic() - t0) * 1000), cache_hit=False,
                model_tier="none", guardrail_triggered=trig, status="blocked",
            )
            return {"reply": None, "skipped": "guardrail"}
        blocked = [k.strip().lower() for k in (user.get("keyword_filters") or "").split(",") if k.strip()]
        if any(k in body.text.lower() for k in blocked):
            return {"reply": None, "skipped": "keyword_filter"}
        rules = (user.get("ai_comment_rules") or "")[:1000]
        kb = (user.get("ai_knowledge_base") or "")[:8000]
        tier, model_id = route_model("business_webhook", len(body.text))
        try:
            raw, used_model = await call_gemini_async(
                f"Business rules:\n{rules}\n\nKnowledge base:\n{kb}\n\nIncoming {body.kind}: {body.text}\n\n"
                "Write a short, polite reply using only the knowledge base. If it does not cover the question, reply exactly: ESCALATE.",
                build_system_prompt("You answer customer messages for a business on Aurora."),
                None,
                300,
                temperature=0.2,
                model_id=model_id,
            )
        except HTTPException as exc:
            if exc.status_code == 429:
                raise
            log.exception("business_webhook AI call failed")
            return {"reply": None, "skipped": "service_unavailable"}
        except Exception:
            log.exception("business_webhook unexpected error")
            return {"reply": None, "skipped": "service_unavailable"}
        reply, out_trig = sanitize_output_guardrail(raw)
        bg.add_task(
            log_ai_telemetry,
            route="/ai/business-webhook", tool="business_webhook",
            latency_ms=int((time.monotonic() - t0) * 1000), cache_hit=False,
            model_tier=tier, model_id=used_model, guardrail_triggered=out_trig, status="ok",
        )
        return {"reply": None if reply.strip().upper().startswith("ESCALATE") else reply, "skipped": "escalate" if reply.strip().upper().startswith("ESCALATE") else None}

    return r
