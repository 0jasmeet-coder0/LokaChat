# LokaChat v12 progress

Note: `backend/migrations/v12.sql` already existed (fast chat-send rules). v12 additions are appended to it.
Frontend work lives in `frontend/v12.js` + `v12.css` (loaded last), hooking the older files.

## Part A (UI / speed / miniplayer)
- [x] Following bell+chevron pill and slide-up Mute/Unfollow sheet (v12.js, v12.css)
- [x] loka_chat_cache_v12 instant list/thread load (v12.js, wraps App.swr; rows stay encrypted)
- [x] single-tap miniplayer (v12.js + watch.js 8px threshold), smooth transforms, bottom-nav tracking (v12.css, v12.js)

## Part B (DB + hybrid profile)
- [x] backend/migrations/v12.sql (appended)
- [x] backend/models.py
- [x] backend/main.py (me_shape, shape_posts, router)
- [x] Settings screen + profile type switcher (v12.js; styles in v12.css)

## Part C (Gemini)
- [x] backend/ai_service.py
- [x] main.py wiring
- [x] Enhance with AI (create studio), AI Summary pill + sheet (watch), Summarize Unread (group chats)
- [x] business-webhook scaffold (no UI yet, by design)

## Finish
- [x] service-worker.js lokachat-v12 (skipWaiting + clients.claim already present)
- [x] node --check on all frontend/*.js, py_compile on ai_service.py (main.py/models.py parse)
- [x] CLAUDE.md
- [ ] Not tested in a browser / live Supabase / live Gemini
