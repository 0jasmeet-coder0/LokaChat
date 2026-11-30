# LokaChat v11 Progress

## "Complete Polish" spec (current; supersedes the unticked items further down)
- [x] `frontend/chat.js` — send fallback, own-message plaintext cache, realtime `key_epoch` fix, honest banner
- [x] `frontend/v11.js` + `v11.css` — carousels, Options menu, note sheets, profile, settings, top bars, boxed cards
- [x] `frontend/v10.js` — free-length trimmer, boxed Home/Follow/Live, splash signal
- [x] `frontend/v9.js`, `v6.js`, `you.js`, `app.js` — note colour, search tabs, hooks, splash wait
- [x] `frontend/index.html`, `service-worker.js` — load v11, `lokachat-shell-v11-final`
- [x] `backend/main.py`, `models.py`, `social.py`, `migrations/v11.sql` (SQL still to be run in Supabase)
- [x] `CLAUDE.md`
- [ ] Manual check on real phones against live Supabase

The sections below are from an earlier pass and are superseded.

Tracking each file/changes for the v11 specification.

## Fix 1 — Instant Real-Time Chat Delivery & Session Lockouts
- [x] `frontend/api.js` — realtime auto-reconnect + `onStatus` support
- [x] `frontend/app.js` — pass `onStatus` handler to `subscribe`
- [x] `frontend/chat.js` — clean deterministic fallback key (no "Message from earlier session")
- [x] `frontend/crypto.js` — deterministic fallback key helper
- [x] `frontend/auth.js` — token/session refresh, no random lockouts (via `api.verifySession` probe wired in `api.js`/`app.js`; the account switcher re-validates tokens)

## Fix 2 — Full-Song Music Selector + Note Color Palette
- [ ] `frontend/v10.js` — full-song duration in trimmer (`peaks`), note color palette
- [ ] `frontend/v6.js` — full-length music search
- [ ] `frontend/style.css` — note color badge/swatch styles
- [ ] `backend/models.py` — allow full-length tracks + note color field
- [ ] `backend/social.py` — persist note color

## Fix 3 — Top Bar Fixes (Settings, Reels, Search)
- [ ] `frontend/you.js` — Settings top bar (back + title only)
- [ ] `frontend/v9.css` / `frontend/v10.css` — Reels pinned top bar
- [ ] `frontend/v6.js` — Search remove `Video` tab
- [ ] `frontend/style.css` — top bar styles

## Fix 4 — Full Splash Animation Once
- [ ] `frontend/app.js` — wait for Lottie/animation completion
- [ ] `frontend/v10.js` — expose splash completion signal
- [ ] `frontend/index.html` — splash markup

## Fix 5 — YouTube-Style Card Layouts (Home, Follow, Live)
- [ ] `frontend/views.js` — mixed feed structure for Home/Follow/Live
- [ ] `frontend/v10.js` — mixed feed cards (Reels shelf, sponsored, videos)
- [ ] `frontend/v10.css` — card styling

## Final
- [ ] `frontend/service-worker.js` — bump `VERSION` to `lokachat-shell-v11`
- [ ] `CLAUDE.md` — document v11 spec
