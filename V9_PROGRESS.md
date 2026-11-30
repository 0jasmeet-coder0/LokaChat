# V9 Progress (resume with: "continue from V9_PROGRESS.md")

Approach: v9 code goes in NEW files (`frontend/v9.js`, `frontend/v9.css`) that extend v8; existing files get small edits only.

## Files
- [x] `frontend/v9.css` — dual-color palette, bottom nav, headers, sub-tabs, shared cards, typing bubble
- [x] `frontend/v9.js` — header search, tab underline, typing indicator, edge swipe, note composer
- [x] `frontend/api.js` — Realtime broadcast room
- [x] `frontend/index.html` — 5-tab nav, header buttons, load v9.css / v9.js
- [x] `frontend/app.js` — reels title + hide-on-scroll, rAF throttle, close floating player on logout
- [x] `frontend/views.js` — Home/Follow/Live/More, filter chips removed, docked +
- [x] `frontend/v6.js` — swipe map
- [x] `frontend/watch.js` — swipe down = floating miniplayer + Home
- [x] `frontend/chat.js` — shared cards, Details drawer, mute, nicknames, Dual-Color theme
- [x] `frontend/service-worker.js` — VERSION lokachat-shell-v9
- [x] `CLAUDE.md` — v9 section

## Still open
- [ ] Syntax check: `node --check` on frontend/*.js (no shell was available)
- [ ] Browser test (mobile + desktop), then `npx cap sync android`
- [ ] Disappearing messages (needs backend + migration)
