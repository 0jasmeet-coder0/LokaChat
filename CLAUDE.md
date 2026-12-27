# LokaChat — Project Spec (v8)

Mobile-first, desktop-responsive social app: YouTube-style video hub, Instagram-style follows, stories, reels and notes,
WhatsApp/Instagram-style end-to-end encrypted chat, authenticator (TOTP) vault.

## Architecture
| Layer | Tech | Hosted on |
|---|---|---|
| Frontend `frontend/` | Vanilla HTML/CSS/JS, **no build step**, Supabase JS via CDN | Vercel (same project) |
| API `backend/` | Python 3.12, FastAPI, supabase-py (service_role), passlib/bcrypt, python-jose, pyotp | Vercel Python runtime at `/api/*` |
| Data | PostgreSQL + RLS, Realtime, public Storage bucket `media` | Supabase |

One Vercel project: `vercel.json` routes `/api/(.*)` → `backend/main.py` and `/(.*)` → `frontend/$1`. `config.js` has `API_URL:"/api"`
(same origin, no CORS). A middleware strips the `/api` prefix so the backend also works without it. Root `requirements.txt` is used by Vercel.
On Vercel (`VERCEL` env) OTP email/SMS is sent synchronously. Turn `OTP_DEV_MODE` off in production.

Flow: browser → FastAPI (auth, OTP, 2FA, follows, posts, comments, chats). FastAPI mints a **Supabase-compatible JWT**
(`role=authenticated`, `sub=users.id`). The browser uses it with the anon key for **Storage uploads** (own `<user_id>/` folder only) and
**Realtime** (RLS-filtered). Browser DB access is read-only; all writes go through the API. `users`, `otp_codes`, `comments`, `saved_posts`,
`notes` are never readable from the browser. The service_role key and JWT secret never go in the frontend.

## Palette (monochrome + sky blue — superseded by v29.5 Luminous Portal below) — `style.css :root`
`--bg-base #000` · `--bg-sidebar #050505` · `--bg-card #0F1115` · `--bg-elevated #181B22` · `--border-subtle #222630` ·
`--text-main #FFF` · `--text-muted #8E95A5` · `--accent-blue #38BDF8`.
Wordmark everywhere: **Loka** white + **Chat** `#38BDF8`. It **never** collapses to "LC".
Story rings: unseen `linear-gradient(45deg,#38BDF8,#FFF,#0284C7)` with a 2px `#000` gap; seen `#2A2F3A`.
Scrollbars: vertical 3px, thumb `#222630`, transparent track; horizontal scrollbars are hidden everywhere (v6).

## v4 specification

### 1. Zero-lag performance
- Never reload or re-fetch on tab switch. Each route is a persistent DOM pane toggled with `hidden`; switching Home / Reels / Messages / You is instant (<16ms).
- `App.S.cache` (state.cache) holds feeds, profiles, chats, comments, notes. Stale-while-revalidate: render the cached copy immediately, refresh in the background, re-render only if data changed. Prefetch after login.
- Optimistic UI for send message, like, comment, follow, save, react; roll back and toast on failure.

### 2. Shell
- Fixed top header: hamburger/arrow toggle button (`☰` / `→`) next to the **Loka**Chat wordmark. Sidebar rail: 76px icons → 240px on hover or when pinned. No "LC".
- Top-right cluster: notifications heart `♡` (unread dot; slide-over drawer with follows, likes, comments; `POST /users/notifications/seen` clears it) and a `+ Create` menu.
- Desktop ≥768px: floating bottom-right **Messages pill** (`position:fixed; bottom:20px; right:24px`): paper-plane, "Messages", unread badge, mini friend avatars; opens a quick-chat popover; jumps to Messages.
- Mobile <768px: sleek bottom nav (Home, Reels, Post, Chats, You), zero horizontal overflow, ≥44px tap targets.

### 3. Video hub (Home)
- Sticky horizontally slideable sub-tabs: **Recommended**, **Following**, **Community Posts** (text + optional image posts) plus category pills.
- Hover-to-preview: muted live preview inside the thumbnail on mouse enter, pause + reset on leave.
- Theater watch page: player, title, follow, like/dislike, share, save, full comments (replies one level, comment likes, delete) on the left; Up Next on the right.
- Custom controls: play/pause, scrubber, volume, quality (Auto/1080p/720p/480p), speed 0.5×–2×, CC, PiP, fullscreen; `<video preload="metadata">`.
- Double-click/tap on a video or post → sky-blue/white heart burst + like.

### 4. Reels
- Vertical 9:16 feed, `scroll-snap-type: y mandatory`, auto-play the visible reel, sound toggle.
- Double-tap heart; right action stack (like + count, comment drawer, share, mute); bottom overlay with avatar, `@username`, Follow pill, caption, scrolling music ticker.

### 5. Messages (Instagram-style, E2EE)
- Header `@username`, rounded search bar, horizontal Notes & Stories row (blue/white gradient rings; floating Note bubbles above avatars).
- Sub-tabs Chats / Stories / Channels. Pill input bar, emoji + GIF drawer (searchable; optional `GIPHY_KEY`, else built-in reaction grid), image/video/voice attachments.
- Double-tap a bubble → ❤️ reaction; reply-to-message.
- Encryption is symmetric only (see "Invisible E2EE" below): no per-device key pairs, so every device reads every message. Error toasts show name + message.
- Message plaintext is JSON: text `{v:1,k:"text",t,r}`, gif `{k:"gif",u,t}`, attachments `{k:"image|video|audio|voice",p,m,i,n,d,s}`. Attachments are encrypted client-side with the conversation key and uploaded as opaque `.bin` blobs. Reactions are plaintext metadata.

### 6. Profile (You)
- **No email or phone is shown anywhere.** Avatar, display name, `@username`, bio, Posts / Followers / Following, Edit Profile.
- Horizontal Watch History carousel; grid tabs Posts / Reels / Saved. The 2FA authenticator vault lives in a **Security & 2FA** modal.

## v5 specification

### Invisible E2EE (WhatsApp style)
- No lock pills, no "Set up encryption" modals, no "Restore my keys" links. Each open chat starts with a centered `.e2e-banner` (max-width 420px, `#161920`): "Messages in this chat are end-to-end encrypted. No one outside of this chat, not even LokaChat, can read, listen to, or share them."
- **v8 supersedes this section.** Chats now use true ECDH P-256 + AES-256-GCM key epochs (see the v8 specification). `crypto.js` `conversationKey(conversation_id)` (PBKDF2-SHA256, 100k iterations, salt `lokachat-fallback-conversation-key-v1`, lowercased conversation id) is retained **only** to read legacy epoch-0 history; new messages are sealed with per-device wrapped conversation keys. New chats store the placeholder `wrapped_key = "e2ee"`; the server derives nothing. Legacy messages with an `"f."` iv prefix decrypt (prefix stripped).
- Undecryptable old messages render as a subtle pill "Message from earlier session" (`.undec`), no restore link.
- Backend `/users/me/key`, `users.key_backup` and `users.public_key` still exist but are unused by the frontend.

### Music notes + chat media
- Notes: text and/or a song picked via the iTunes Search API (`https://itunes.apple.com/search?media=music&entity=song`, no key, 30 s `.m4a` previews). Stored in `notes.track` (JSON `{title,artist,url,cover}`); hosts are validated (https, `apple.com`/`*.apple.com`/`*.mzstatic.com`) in `models.clean_track` and `chat.js safeTrack`. Bubble shows title + animated `.eq` bars; clicking a note opens `note-view` (plays preview; own note: Leave a new note / Delete note; friends: quick reply -> DM).
- Chat `+` menu: Photo or video (encrypted upload to the `media` bucket), Music (iTunes search, inline `<audio>` card, payload `{k:"music",t,a,u,c}`), GIF or sticker.

### Chat themes
- Details panel (ⓘ in chat header) has 6 presets: Classic Sky `#38BDF8`, Monochrome, Midnight Indigo, Crimson Rose, Emerald Mint, Royal Violet. `.conv[data-theme]` sets `--c-bubble/--c-bubble-fg/--c-accent`; saved per conversation in `localStorage` key `loka_chat_theme:<id>`.

### Sidebar + favicon
- Rail order: Home, Reels, Messages, Search, Notifications, Create, Profile; Settings (gear) and More (☰: Saved, Watch history, Security & 2FA vault, Log out) pinned at the bottom (`.rail-bottom{margin-top:auto}`). Pin/collapse arrow (←/→) sits next to the wordmark. Inline SVG favicon in `index.html` (no `/favicon.ico` request).

### PWA
- `frontend/manifest.json` (standalone, `#000000`, 192/512 icons), `frontend/service-worker.js` (caches only the same-origin static shell; bypasses `/api`, Supabase, cross-origin, non-GET and range requests; network-first for static files; bump `VERSION` on deploys, currently `lokachat-shell-v8`), registered in `app.js` (skipped inside Capacitor; the page reloads once when a new worker takes control). `viewport-fit=cover`, Apple touch icon and meta tags in `index.html`.
- Icons: run `node tools/make-icons.js` from the project root to generate `frontend/assets/icon-192.png` and `icon-512.png` (dependency-free). `frontend/assets/icon.svg` is the vector source.

### Capacitor (Android/iOS)
- `capacitor.config.json` (`appId com.lokachat.app`, `webDir frontend`) and a root `package.json`. Inside the native shell the page origin is `https://localhost`, so `api.js` uses `config.js` `MOBILE_API_URL` (full `https://<your-app>.vercel.app/api`) whenever `API_URL` is relative. The boot setup screen flags a missing `MOBILE_API_URL`. Backend CORS must allow the app origin (`ALLOWED_ORIGINS` defaults to `*`).
- Commands: `npm install`, `npx cap add android`, `npx cap sync android`, `npx cap open android`.

## v6 specification

### Shell + scrolling
- Horizontal scrollbars hidden everywhere (content still scrolls/swipes). Desktop rail: collapsed 72px shows only the arrow/menu toggle (no "LC"); expanded/pinned 240px shows **Loka**(white)**Chat**(#38BDF8) + ← arrow.
- Mobile <768px: horizontal swipe (`v6.js`) moves Recommended → Following → Community, Chats → Stories → Channels, profile sub-tabs, then across Home → Reels → Messages → You. Swipes starting in `.hscroll`, inputs, the player, modals, stories or an open chat are ignored. You page header has a ⚙️ Settings button (`.set-mobile`: Edit profile, Privacy, Security & 2FA, 2FA Vault).
- Mobile overhaul: safe-area padding, 44px targets, edge-to-edge cards, full-screen Reels (topbar hidden), bottom tab bar.

### + Create studio (`v6.js`)
- Menu: Upload video / Create post / Create story → modal studio (`App.openCreate`). Drag-and-drop; auto-detects 16:9 video, 9:16 reel, image post, community post; live preview, Fit/Fill, photo crop (Original/1:1/4:5/16:9, baked client-side), cover-thumbnail picker (6 frames) for videos, upload progress.
- Toggles: **Share as 24h Story** (second `story` post from the same file) and **Promote as Sponsored Ad** (CTA Watch / Visit site / Learn more + https URL).
- No native `<audio controls>` anywhere: `App.audioChip(url,{start,len})` is a custom play/pause pill with progress + animated equalizer (`.ap`).
- **Music Library** (`App.musicLibrary`): iTunes Search + curated trending chips (Trending/Hindi/Pop/Hip-Hop/Chill) + ♥ Saved; album art, animated `.eq` bars; waveform clip selector (draggable 5/10/15/30 s window over the 30 s preview; real waveform when the audio can be decoded, else a seeded synthetic one). Used for Reels and Stories; picked tracks are stored in `posts.music` as JSON `{title,artist,url,cover,start,len}` and played with `App.playClip` (loops only that window). Saved audios: `liked_audios`.
- Profile tabs: Posts · Reels · Saved · Liked Videos · Liked Reels · Saved Audios (+ Watch History carousel).

### Watch page / player
- Floating bottom-right **miniplayer** (play/pause, ✕, click to maximize) when the stage scrolls out of view after playback started (PC + mobile; sits above the bottom nav on mobile).
- **Auto-CC**: reads the video's own `<track kind=captions|subtitles>` cues into the `.vp-cc` overlay; if the video has no caption track it toasts "Captions not available for this video". No microphone / Web Speech API.
- **Adaptive resolution**: Auto / 1080p / 720p / 480p / 360p Data Saver drawn through a canvas (`App.attachScaler`) from the one stored file; Auto follows Network Information / player size. Speed 0.5×–2×.
- Comments: `gap:14px` between Reply and Delete; GIF / sticker comments (`comments.gif_url`; GIPHY if `GIPHY_KEY` else built-in stickers); creator can 📌 Pin one top-level comment (`posts.pinned_comment_id`, shown first with a "Pinned by creator" tag) and delete any comment on their own post.

### Ranking + Sponsored ads
- Recommended/Reels/Explore: `score = (views*1 + likes*4 + comments*6 + watch_completion*5) × age decay`; Following stays chronological (`main.py rank_posts`).
- Sponsored posts (`posts.is_sponsored, cta_label, cta_url`) are excluded from organic ranking and injected as ads: Home grid every 6th card, Reels every 5th reel, each with a **Sponsored** badge and CTA button.

### Search, share, DM
- Search tab: Instagram-style masonry grid of trending Reels & Videos before typing; instant filters All / Users / Reels / Videos / Audios.
- Share sheet (✈): row of friends (one tap sends a `{k:"share"}` message into their E2EE chat), Copy link, WhatsApp, X, More (Web Share).
- DM message actions (right-click on PC, 400 ms long-press on mobile): floating emoji pill (❤️ 😂 😮 😢 😡 👍 +) above the message, menu below: Reply, Forward (re-encrypts attachments for the target chat), Edit (own text; `edited_at`, "edited" label), Copy, Translate (MyMemory, only after a confirm), Pin (`conversations.pinned_message_id`, pin bar), Unsend (deletes for everyone; realtime UPDATE/DELETE). Composer has Emoji, GIF, Photo/Video, Mic.

## API additions (v6)
`POST /comments/pin` · `POST /chats/edit` · `DELETE /chats/messages/{id}` · `POST /chats/pin` · `GET /audios` · `POST /audios/toggle` · feed tabs `explore`, `liked`, `liked_reels` · `POST /posts/create` accepts `is_sponsored`, `cta_label`, `cta_url` and a JSON `music` track · `POST /posts/comment` accepts `gif_url` (body optional). Database: run `backend/migrations/v6.sql` after `v5.sql` (adds `messages` to the realtime publication and `replica identity full`).

## API additions (v5)
`PUT /users/me/note` accepts `track` (iTunes track object) and allows song-only notes; `GET /notes` returns `track`. Database: run `backend/migrations/v5.sql` after `v4.sql`.

## API additions (v4)
`GET /posts/{id}` · `GET /posts/{id}/comments` · `POST /posts/comment` · `DELETE /comments/{id}` · `POST /comments/like` · `POST /posts/save` ·
`PUT|DELETE /users/me/note` · `GET /notes` · `POST /chats/react` · `POST /users/notifications/seen` ·
feed tabs `community` and `saved` · `POST /posts/create` accepts type `community` (text, optional image) and `music`.
`GET /users/notifications` → `{items, unread}`. `PUT /users/me/key` accepts `key_backup`.
Database: run `backend/schema.sql`, then `backend/migrations/v4.sql`.

## Honest limitations
- Resolution options are simulated on-device with a canvas from the single stored file: they change sharpness/CPU, **not** bandwidth.
- Photo crop is baked into the upload; video is never cropped (preview Fit/Fill only). Waveform falls back to a synthetic one if the audio host blocks decoding.
- Translate sends the message text to the third-party MyMemory API (after confirmation). Pinned DM messages only update for others on their next chat-list refresh.
- GIF search needs `GIPHY_KEY` in `config.js`; without it only built-in stickers are offered. Sponsored ads are creator-labelled (no payments/targeting).
- Dislike is local only. Message reactions are not encrypted. Channels are plaintext.
- In-memory rate limiter is per serverless instance.

## Frontend files (load order)
`config.js` → `crypto.js` → `api.js` → `core.js` → `views.js` → `watch.js` → `chat.js` → `you.js` → `v6.js` → `app.js`. `v6.js` overrides `App.routes.post/search`, `App.actions.share/create-type/add-story`; keep it after `you.js`.

## Conventions
Modular, commented, no build step. Escape all interpolated text with `App.esc`. Use `data-action` / `data-form` delegation, not inline handlers.

## Status
- v3–v6 implemented (v6 = this session). v6 files were only syntax-checked (`node --check`, `py_compile`); no browser or live run yet.
- v3, v4 and v5 complete. Backend tested with pytest (fake Supabase); frontend exercised in a jsdom end-to-end run (35 checks).
- **Not yet verified against live Supabase/Vercel, live iTunes/CORS, a real Android build, or in real browsers.**


## v7 specification (Part 1)

### Database - run `backend/migrations/v7.sql` after `v6.sql`
- `posts.format` (`video|reel|post`, derived from `type`: video→video, clip→reel, photo/community/story→post; a trigger fills it on insert), `allow_download` (default true), `ad_placement` (`none|feed|preroll|midroll`), `ad_budget` (numeric, default 0, creator-declared, no payments). v6 sponsored posts are back-filled to `ad_placement='feed'`.
- `users`: `google_sub` (unique), `oauth_avatar_url`, `auth_provider` (`password|google`); `password_hash` is now nullable (Google-only accounts), guarded by `users_credential_required`.
- API: `POST /posts/create` accepts `format` (must match the type), `allow_download`, `ad_placement`, `ad_budget`. Any non-`none` placement makes the post sponsored; `preroll`/`midroll` are videos only. Feed ad injection only uses `ad_placement='feed'`; **pre-roll / mid-roll serving in the player is not built yet (Part 2)**. `ad_budget` is only returned to the post's author. `allow_download=false` only hides the Download button - the `media` bucket is public.

### Google sign-in (Supabase OAuth, PKCE)
- Supabase Dashboard → Authentication → Providers → Google (client id/secret from Google Cloud) and Authentication → URL Configuration (Site URL + Redirect URLs: the Vercel URL and `http://localhost:PORT`).
- Browser (`auth.js`): `signInWithOAuth` on a dedicated PKCE client (`storageKey loka-oauth`, `prompt=select_account`) → back on `/?code=` → `exchangeCodeForSession` → `POST /auth/google {access_token}`. The API verifies the token with Supabase (`GET /auth/v1/user`), requires a Google identity with a verified email, then: known `google_sub` or verified email → session (email match links the Google id); `totp_enabled` still returns `{step:"totp"}`; brand-new → `{step:"setup", setup_token, suggested_username}`.
- Onboarding: `POST /auth/google/complete {setup_token, username, display_name}` creates the verified user (no password). `GET /auth/username-available?username=` powers the live check. Google picture is shown until the user uploads an avatar (`pub()` falls back to `oauth_avatar_url`, https `*.googleusercontent.com` only).
- Hidden inside the Capacitor app (needs a deep-link redirect - not built).

### Multi-account switcher (`auth.js`)
- `localStorage loka_accounts_v1` = up to 5 `{id, username, display_name, avatar_url, token}`; kept in sync by `enterApp` → `App.accounts.sync`. Trigger `@username ⌄` in the top bar (`#acct-trigger`) and "Switch account" in the More menu → modal (switch, remove, Add account). Switch verifies the saved token with `GET /auth/me` first (401 → account dropped), then `App.session.reset()` + `enter()`. Logging out (or a 401) forgets that account's token; the sign-in screen lists the other saved accounts.
- `app.js` hooks: `App.authDecorate`, `App.authStages`, `App.authResume`, `App.oauthPending/oauthComplete`, `App.auth`, `App.session` (`resetSession` = logout without touching saved accounts). `frontend` load order now `... v6.js → auth.js → app.js`; service worker `VERSION` is `lokachat-shell-v7`.
- Limitation: saved tokens sit in localStorage like the existing `loka_token` (an XSS would expose all of them).
- Not verified yet: live Supabase Google provider, a real browser, `npx cap sync` for the Android copy of `frontend`.

## v7 specification (Part 2 & 3)

### Mobile fit + smart scroll (`style.css`, `app.js`)
- Strict mobile fit (`@media (max-width:767px)`): `html,body{max-width:100%;overflow-x:hidden}`, `#app{min-height:100dvh;overflow-x:clip}`, media capped at `100%`, single-column grids - **zero horizontal overflow down to 360px**.
- YouTube/Instagram hide-on-scroll: `body.chrome-hidden` slides `#topbar` up and `#bottomnav` down (CSS transform). `app.js` (`initHideOnScroll`) tracks a capture-phase `scroll` listener on the internal scrollers for the Home/Messages routes only, with an 18px/14px threshold; near the top (`y<48`) and on `orientationchange`/route change the chrome is always shown. `prefers-reduced-motion` disables the transition.

### Watch page / player (`watch.js`, `v6.js`)
- **Draggable miniplayer**: while docked (`.vplayer.mini`), `pointerdown`/`pointermove`/`pointerup` (with `setPointerCapture`, `touch-action:none`) let the user drag it anywhere; `clampXY` keeps it on-screen; a light tap (<6px move) maximizes back to the theater view, and a drag >6px suppresses the click so it doesn't maximize by accident. `dock()` resets the inline drag position on every state change.
- **Auto-CC** (see v6 line above) - no microphone anywhere; captions come from the video's own text tracks or a toast.
- **Download**: the Theater action row shows a Download chip only when `allow_download !== false`; `App.actions["download-post"]` fetches the media to a blob and saves it (falls back to opening the URL when the cross-origin bucket blocks `fetch`).
- **Create studio** (bottom `POST | STORY | REEL` tabs, `.cr-tabs`): `setFile()` auto-detects the format (image → post, 9:16/vertical video → reel, landscape video → video) and highlights the tab; an **Allow downloads** switch (`allow_download`) and a **Feed / Pre-Roll / Mid-Roll Ad** segment (`.cr-seg`, with `ad_budget`) map to the v7 `posts` columns. Pre-roll/mid-roll are only offered for videos (matches the backend's HTTP 422 guard).
- **Sponsored ad playback** (`runAd`): a black `.ad-layer` overlays the stage for **5** seconds with a "Skip in N" button that unlocks at 0. `ad_placement='preroll'` runs before the first play (the play button starts the ad first); `midroll` runs once at ~50% (`timeupdate`). Both are gated on `is_sponsored`; `none`/`feed` never block playback. `destroy()` clears the interval and removes the layer.

### Full-screen mobile chat, contacts, switcher (`chat.js`, `you.js`, `views.js`)
- **Full-screen chat** (`<768px`): opening a conversation sets `body.in-chat` (`setInChat`), which hides `#bottomnav` + `#topbar` and expands `.chat-wrap.has-conv` to `100dvh`. `App.routes.messages.hide()` and `App.resetChat()` clear it, so the nav returns when leaving Messages / logging out.
- **Suggested contacts**: `paintList()` appends a `#chat-suggest` host rendered by `loadSuggested()` ("Suggested contacts / Accounts to follow") from `/posts/feed?tab=explore&limit=40`, with an instant `explore` cache; already-followed accounts sort last.
- **New Group Chat**: a `data-action="new-group"` header button opens a dedicated composer (`data-form="new-group"`) that calls the existing `createChat("group", ...)` path.
- **Shared Reels/Videos in DMs** render a rich preview card (`msgHtml`, `.m-share`) carrying `data-pid`/`data-fmt`/`data-ty`; `App.actions["open-shared"]` opens the **Reels Player** when `format==='reel'` (or `type==='clip'`) and the **Theater Player** otherwise. `watch.js focusReel(id)` scrolls the Reels feed to the shared clip.
- **Account switcher**: `App.acctBtn()` renders the `@username ⌄` trigger - used in the Messages header (`chat.js`) and the Profile header (`you.js` `.ph-tools`), alongside the mobile-only `⚙️` gear.
- **Settings & Activity**: the gear opens a full `App.routes.settings` route (`you.js`) - hero (avatar/name/handle), Posts/Followers/Following stats, and Account / Activity / Security / App sections built from `.set-hero`/`.set-stat`/`.set-sec`/`.set-list`/`.set-row`; the desktop rail Settings item routes to the same page.
- **Strict format routing**: `App.postFormat(p)` (`views.js`) = `p.format || (clip→reel, video→video, else post)`; `App.openPost` sends reels to `/reels/:id` and videos/photos to `/watch/:id`.
- `frontend/service-worker.js` `VERSION` bumped to `lokachat-shell-v7-final`.
- Limitation: the `media` bucket stays public - `allow_download=false` only hides the button. Not verified yet in a live browser.

## v8 specification

### Database - run `backend/migrations/v8.sql` after `v7.sql`
- New tables: `device_keys` (per-device ECDH P-256 public key), `key_wraps` (one row per conversation × epoch × user × device), `blocks`, `reports`; new columns on `conversations` (`key_epoch`, `needs_rotation`), `users` (`account_private`, `who_can_message`, `who_can_comment`). RLS mirrors the v7 policies.

### True E2EE (`crypto.js`, `chat.js`, `backend/main.py`, `backend/e2ee_safety.py`)
- **ECDH P-256 per-device identity keys.** `crypto.js ensureDevice()` generates an ECDH P-256 key pair, persists it as JWK in `localStorage` key `loka_device_keys_v8`, and `chat.js ensureDevice()` registers the public JWK via `POST /e2ee/devices`. The private key never leaves the device.
- **Key epochs.** `conversations.key_epoch` = 0 means legacy server-derivable history (read via `conversationKey`); ≥ 1 means true E2EE. Each epoch's AES-256-GCM conversation key is generated client-side (`generateConversationKey`) and wrapped for **every member device** with an ephemeral ECDH key + HKDF-SHA256 (`wrapKey`/`unwrapKey`); only the ciphertext rows land in `key_wraps`.
- **Rotation.** `ensureChatKey(chat)` unwraps this device's current key; when `key_epoch` is 0, `needs_rotation` is set, or this device has no wrap, `rotateChat()` mints epoch+1 and `POST /e2ee/chats/{id}/rotate` stores the wraps. Opening a chat is what triggers the first rotation to epoch 1 (and group key rotation on membership change).
- **Server epoch guards** (`main.py send_message`): epoch 0 → 409 `upgrade_required`; `needs_rotation` → 409 `rotation_required`; stale epoch → 409 `stale_epoch`. `chat.js transmit` catches the 409, calls `App.e2ee.reset()` and retries once against the fresh epoch.
- **Text and private media are encrypted at rest.** Attachment bytes upload AES-256-GCM sealed (`encryptBytes`, `chat.js` `keyForEpoch`); global feeds, profiles, channels and public `media` stay plaintext.
- **Boundaries (honest):** E2EE covers 1:1 and group **private** chats only - channels, notes, comments, posts and stories are plaintext. The device key is non-extractable in the browser tab but recovery is per-device: clearing site data loses old history (undecryptable rows show the `.undec` pill). No cross-device key backup yet.

### Google sign-in callback fix (`auth.js`)
- The OAuth redirect is handled for both the PKCE `?code=` exchange and the implicit `#access_token=` flow: on load `auth.js` parses the URL hash **and** query, exchanges the code (or adopts the token) exactly once, then scrubs the parameters with `history.replaceState`. This removes the spurious **"Google sign-in expired"** toast that appeared when the second callback shape arrived.

### Auth hardening (`backend/auth_2fa.py`, `main.py`)
- `auth_2fa.deliver_otp` raises `OtpDeliveryError` with a safe, human message when SMTP/SMS delivery fails or no provider is configured; `POST /api/auth/signup` (`send_otp_to`) catches it and returns HTTP 502 instead of the generic 500.

### Mobile chrome: bottom nav, top bars, scroll (`index.html`, `style.css`, `app.js`)
- Bottom nav is `Home | Search | Chats | You` (`#bottomnav`). It follows **hide-on-scroll** (`body.chrome-hidden` slides `#topbar` up and `#bottomnav` down; `app.js initHideOnScroll` tracks Home/Search/Chats/You with an 18px/14px threshold, always shown near the top).
- On Reels and inside a conversation the chrome is hidden entirely: `body[data-route="reels"]` hides `#topbar` + `#bottomnav`; `body.in-chat` does the same and expands the chat to `100dvh`.
- **Per-page top bar:** the wordmark is replaced on mobile by `#tb-page` (`.tb-page`), whose title `app.js App.onRouted` sets per route (Home / Search / Chats / You).
- **Locked 100dvh chat** (`<768px`): `.conv` is a flex column - `.conv-head` (user/info) and `.composer` are `flex:none`, only `.chat-scroll` scrolls; `body.in-chat .chat-wrap.has-conv { height:100dvh }` plus safe-area padding.

### Screens
- **Music Note window** (`v6.js` `App.musicLibrary`): auto-fit modal (`.note-win` flex column), auto-plays the first track, keeps the 5/10/15/30 s trimmer (`clipSelector`), and uses **vertical text actions** per row (`.mlib-acts`: blue Preview / Select / Save, red Remove).
- **Me page** (`you.js`): horizontal action row `.ph-actions` = **Edit profile · Share profile · `+` add contact**; Log out lives only inside Settings. Privacy, blocked accounts and report controls are rendered from `.seg`/`.seg-b` and `.blk-row` (`views.js` profile modal).
- **Player** (`watch.js`): top-right `⚙️` gear opens the `.vp-sheet` (quality / speed / captions); **swipe up = fullscreen, swipe down = miniplayer**; grey Description + Comments cards (`.w-card`); comment composer sends with the `➤` arrow (`.cm-send`); Auto-CC reads the video's own `<track>`.
- **Reels** (`watch.js`, `v6.js`): full-height `100dvh` snap feed; **swipe left → Home, swipe right → Search** (v6.js `swipe()` special-cases `reels`).
- **Search** (`v6.js`): the trending grid is a **Reels-only 9:16 rectangular grid** (`.explore` grid + `.ex-tile { aspect-ratio: 9/16 }`).
- `frontend/service-worker.js` `VERSION` bumped to `lokachat-shell-v8`.
- Status: frontend passes `node --check`; **Python is not installed in this environment**, so `backend/` is reviewed by reading, not compiled.

## v9 specification (frontend only)
- New files `frontend/v9.css` (after `style.css`) and `frontend/v9.js` (after `app.js`, loaded last). `--brand-gradient` #38BDF8 -> #FF3B6B.
- Bottom nav: Home | Reels | Search | Chat | You (also on Reels; `display:none` in a chat). Mobile top bar is re-ordered per route in `v9.css`.
- Home tabs: Home | Follow | Live | More (keys `recommended|following|live|community`). Filter pills removed. Live is an empty state (no streaming backend).
- DM: typing indicator over Realtime broadcast `typing:<conversation_id>` (`LokaApi.room`, public channel, carries only user id + on/off); 9:16 / 16:9 share cards; new Details drawer. Mute + nicknames are `localStorage` only. Disappearing messages is NOT built.
- Video swipe down: `player.float()` moves the player to `body`, keeps playing over other routes; `App.closeFloat()` ends it.
- Service worker `lokachat-shell-v9`. v9 is not yet syntax-checked or tested in a browser/Android.

## v10 specification (frontend only)
- New files `frontend/v10.css` (after `v9.css`) and `frontend/v10.js` (after `v9.js`, loaded last). `index.html` loads them plus the **lottie-web** CDN and points the favicon / PWA icons at `assets/icon-192.png` + `assets/icon-512.png`. Service worker `VERSION` is `lokachat-shell-v10` and caches both new files.
- **Mixed Home feed** (`v10.js`): the Recommended tab is rebuilt from the cached recommended + clips + community feeds as a mixed stream - a sponsored ad card first, a Reels shelf (`.x-reels`, 9:16), a Communities carousel, then 3-up video grids interleaved with more Reels/ad cards. Ad videos auto-play/pause via `IntersectionObserver` with CC / mute buttons; falls back to the original paint when nothing is cached.
- **Music Library** (`App.musicLibrary`): iTunes search (keeps the real track duration) + For you / Trending / Saved / Original audio tabs, a docked trimmer (`data-cut`) with a draggable 5/10/15/30 s window, and a save (`data-bm`) row. Picking a track calls `opts.onPick({title,artist,url,cover,start,len})`.
- **Note composer**: `note-menu` gains a **GIF** button that inserts the built-in `App.STICKERS` as text (notes only store text + one track).
- **Keyboard-safe full-screen chat**: `v10.css` locks `body.in-chat .chat-wrap.has-conv` to `position:fixed` with `top:var(--vvt)` / `height:var(--vvh)`; only `#msgs` scrolls (`flex:1; overflow-y:auto`), `.conv-head` + `#composer` stay fixed. `v10.js` keeps `--vvh`/`--vvt` in sync from `window.visualViewport` (resize + scroll) and re-pins `#msgs` to the bottom so the `Message...` composer rides above the on-screen keyboard.
- **Chat themes** (`chat.js`): the Details drawer → `Customize` theme grid (`.theme-grid`) is expanded to **11** presets - the v6 six plus the v10 gradients **Amber Sunset**, **Forest Green**, **Ocean Teal**, **Neon Punch** (`.conv[data-theme=amber|forest|teal|neon]` in `v10.css`) and Dual-Color.
- **History page** (`App.routes.history`, `v10.js`): `GET /history?limit=200` grouped by day ("Today" / "Yesterday" / date); consecutive reels (no video between, ≤3 min gap) collapse into one stacked "swipe session" card, videos render as rows with a progress bar. `you.js` links here via **History / View all**.
- **Mobile chrome**: `body[data-route=search|watch|history]` and `body.in-chat` hide `#topbar`; the Search route drops its `.page-head` (input + underlined `All|Users|Reels|Video|Audio` tabs + 9:16 Reels grid only); the You route hides the notification heart `♡` so its top bar shows only `+` (left), `@username ⌄` (center) and `⚙️` (right).
- **Splash** (`v10.js`): fetches `assets/LokaChat · Mobile|Desktop splash.json`, validates it as a Lottie export and plays it (`#splash.has-lottie`) over the CSS splash; any failure (offline, blocked CDN, non-Lottie json, reduced motion) leaves the CSS animation.
- Status: all `frontend/*.js` pass `node --check`. `v10.css` / `v10.js` / `you.js` / `backend/main.py` were authored by the prior session; this session only hooked v10 into `index.html` + `service-worker.js` and expanded the chat theme grid. Not yet tested in a real browser / Android build.

## v11 specification
- Deploy order: run `backend/migrations/v11.sql` (`notes.color`, `note_likes`), then deploy backend + frontend. `POST /notes/like`; `PUT /users/me/note` accepts `color`.
- New `frontend/v11.js` + `v11.css`, loaded last. Service worker `lokachat-shell-v11-final`.
- **Encryption (supersedes v8 guards):** if a member has no usable device key or WebCrypto fails, new messages use the conversation-id-derived key at `key_epoch=0`. This is NOT end-to-end; the chat banner says so. The server accepts epoch 0.
- Own sent plaintext is cached in `localStorage loka_own_msgs:<user>` (500 max, cleared on Log out). Realtime rows must pass `key_epoch` to `decode`.
- Device-only: wallpapers (`loka_chat_wall:<id>`), Restrict (mutes alerts), profile highlights. Settings rows marked "Soon" are placeholders.
- Music: Audius (full songs) with iTunes 30 s fallback; clip up to 600 s. JioSaavn is not used.
- Splash waits for the Lottie `complete` event (min 2.8 s, 8 s safety cap). Live tab has no streaming; it shows the boxed feed with a notice.

## Page 1 (Home + Watch + Miniplayer) - page-by-page polish
- `frontend/page1.js` + `page1.css`, loaded last. Hooks: `App.paintPage1` (v10 paintMixed), `App.enhancePlayer` / `App.layoutWatch1` / `App.paintCommentPreview` (watch.js). Service worker `lokachat-page1-home`.
- Reel shelves are always 2 or 4. Inline autoplay: IntersectionObserver 0.65, one muted video.
- Device-only: `loka_fewer_reels`, `loka_hidden_posts`, `loka_autoplay`. Reel feedback is sent through `/users/report` (reason other, `[Feedback]` prefix).
- Audio Track shows "Original" only; Transcript needs caption cues in the video.
- v3 (`lokachat-page1-v3`): run `backend/migrations/v12.sql`. Exception to "browser DB access is read-only": `messages` are inserted directly (RLS + `guard_browser_message` trigger; keep its checks in step with `send_message`). `api.js insertMessage` falls back to `POST /chats/send` if the rule is missing.
- Comments nest two levels (reply, sub-reply). The Creator Heart is the creator's comment like.



## v12 specification
- Deploy: run `backend/migrations/v12.sql` (now also adds `users.profile_type`, `ai_summaries_allowed`, `ai_auto_reply`, `ai_comment_rules`, `ai_knowledge_base`, `keyword_filters` and table `video_summaries`), set `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`, default `gemini-2.5-flash`; Google is re-routing that id to a newer Flash-Lite model) in the Vercel environment, then deploy. Service worker `lokachat-v12`.
- New `frontend/v12.js` + `v12.css`, loaded last. They wrap existing hooks (`App.followBtn` actions, `App.swr`, `App.resetChat`, `App.openCreate`, `App.layoutWatch1`, `App.paintSettings11`, `App.routes.messages.show`); the only edit inside an older file is the miniplayer drag threshold in `watch.js` (8px).
- **Following pill**: a followed creator shows a dark-grey bell + chevron pill; it opens a bottom sheet with Mute / Turn on notifications and Unfollow. Mute is stored per creator in `localStorage loka_notif_mute` on this device only; nothing reads it yet.
- **Instant chats**: `localStorage loka_chat_cache_v12` holds the chat list and the latest 50 messages of up to 20 chats **as the server sent them (still encrypted)**; they are decoded on screen, then a silent forced refresh runs. Cleared by `App.resetChat` (logout / account switch).
- **Miniplayer**: a tap (< 8px, < 600ms) on `.vplayer.mini` triggers the maximize at once; a drag is >= 8px. On mobile the resting `bottom` is 72px above `#bottomnav` and 14px when `body.chrome-hidden`; a player parked at a bottom corner by dragging is re-positioned when the nav slides.
- **Profile type**: `users.profile_type` (`private|creator|business`) is set with `PATCH /users/me` after a confirmation dialog. Settings and activity gains Account Type, Privacy & Encryption (security code from the device public key + key backup/restore file), AI Controls & Data, Creator & Business Tools (Comment-to-DM rules, AI Knowledge Base, Analytics) and Notifications & Safety (Keyword Filters, Quiet Mode).
- **AI (`backend/ai_service.py`, Gemini over HTTPS from the server only)**: `POST /ai/enhance-upload` (Creator/Business), `POST /ai/video-summary` (public videos, cached in `video_summaries`, honours `ai_summaries_allowed`), `POST /ai/summarize-chat` (up to 50 messages sent by the member's device after a confirm; never stored or logged), `DELETE /ai/summaries`, `POST /ai/business-webhook` (scaffold: returns a suggested reply only, Business + `ai_auto_reply` required, 30/hour). Per-user rate limits use the in-memory limiter (per serverless instance).
- Limitations: video summaries use the title and description only (Gemini does not see the video). Summarize Unread leaves end-to-end encryption for that request (the user is told). Watch time in Analytics is an estimate (views x length); follower growth is measured on this device from the first time Analytics is opened. Keyword Filters only affect AI auto-replies. Verification / Badge Request is a placeholder. Quiet Mode is device-only (it also switches `ai_auto_reply` off). Not run in a browser or against live Supabase/Gemini; `node --check` and `py_compile` only.

## v13 specification
- New `frontend/v13.js` + `v13.css`, loaded last (after `v12.js`/`v12.css`). No older file is edited except `index.html` (adds the v13 `<link>`/`<script>`) and `service-worker.js`. Service worker `lokachat-v13-final` (`skipWaiting()` + `clients.claim()`, adds `v13.css`/`v13.js` to the shell cache).
- **Feature 1 - Reels (Page 2).** `#bottomnav` stays visible on `/reels`; the top bar reads `Reels`. Touch-hold on a reel: while **playing**, `pointerdown` > 350 ms sets `playbackRate = 2` and shows the top `2x Speed` pill; sliding the finger **down** (`deltaY > 45 px`) while holding **locks** 2x hands-free (sky-blue pill) until a tap or scrolling to the next reel, otherwise it resets to 1x on `pointerup`. While **paused**, a hold > 400 ms opens the reel settings bottom sheet. The overlay also gains a `[Lens]` pill (captures the current frame via an offscreen canvas `toDataURL` and opens a visual-search / frame-analysis drawer, with a clean fallback when a cross-origin video taints the canvas), a spinning audio disc with a two-line `═` menu button below it (dark monochrome sheet: Description, Play on different device, Clear screen, Captions, Quality, Not interested, Don't recommend this channel, Report, Send feedback), and a creator avatar with a `+`/`✓` follow badge (the `✓` opens a Mute / Unfollow sheet).
- Device-only: `loka_hidden_posts`, `loka_not_rec`, `loka_reel_quality`.
- **Feature 2 - Watch.** A bold 4-point sparkle button sits right before `•••` in the creator action row; the grey Comments preview card gains two pagination dots and flips (`|deltaX| > 45 px` swipe) to an `Ask` face (`Get answers, explore topics, and more` + `Summarize the video`). Both the sparkle and `Summarize the video` open an `Ask about this video` sheet that calls `POST /ai/video-summary` and offers a bottom `Ask a question...` + mic + coral send bar. The summary endpoint accepts only `{post_id}`, so each question reuses it and answers are labelled Gemini-from-title/description (kept honest).
- **Feature 3 - Full profile everywhere.** Any avatar or `@username` link/badge (Home, Reels, Comments, Search, Chat) navigates to the full Profile page (`/u/:username`, `App.routes.u` defined in `v13.js`; `/profile/:id` in the brief maps to this). `openProfile` never opens a mini/slide popup. The header renders top bar (`+` / `🔒 @username ⌄` / `☰`), avatar with Note bubble + `+` badge, display name + `posts | followers | following`, bio + `@handle`, button row (`Edit profile | Share | +` for self, or notify pill / Follow | Message | `+` for others), and `Posts Grid | Reels | Saved` tabs. `App.paintProfileHead` (v11) is self-only, so other users are rendered by `renderProfile` from `GET /users/{username}`.
- Limitations: "Play on different device" and Captions show a toast when unavailable; Not interested / Don't recommend remove the reel locally and record device-only preferences. Not run in a browser / Android build; `node --check` on all `frontend/*.js` only.

## v14 specification (fixes, frontend only)
- Edited in place: `watch.js` (`reelHtml`), `v13.js`, `v13.css`, `page1.js`, `service-worker.js` (`VERSION` `lokachat-v14`).
- Reels: right stack is Like, Comment, Save, Share, disc; mute and the settings button moved to the top-right (`.v14-top`). Lens (`.v14-lens`) shows only on a paused reel. Playback video has no CORS mode, so Lens reads the frame from a second `crossorigin` copy. Follow is a `+`/`✓` pill beside the avatar.
- Google Lens takes no data: URL: the frame is shared as a file (Web Share), else the cover image URL is searched.
- Watch: fixed the `setupFlip` insert order that removed the Comments preview card. `•••` opens a sheet: Download, Save, Thanks (placeholder, no payments), Report, plus Delete for the owner.
- v14 was NOT syntax-checked or run in a browser.

## v15 specification (supersedes the v13/v14 layout where they differ)
- `VERSION` `lokachat-v15`.
- Watch: no sparkle in the action row. Viewer row: Like, Dislike, Share, `•••`; owner row: Like, Share, Promote, `•••`. Save is in the `•••` sheet. The 80px Comments/Ask card flips vertically (swipe up/down or tap the dots). The v12 `AI Summary` pill above the card is unchanged.
- Reels: pinned top bar (`.v15-top`: back, mute, search, more) and chips (Subscriptions = followed authors, Trends = by views, filtered on device; Live = toast). Right stack: Like, Comment, Save, Share, Remix, settings, music disc. Own reels (`.v15-mine`) get Promote, Analytics (views/likes/comments), visibility line and Share button.
- Placeholders (no backend): Remix, Promote, Thanks.
- v15 was NOT syntax-checked or run in a browser.

## v16 specification (supersedes v13-v15 where they differ)
- `VERSION` `lokachat-v16`. Edited: `v12.js`, `watch.js`, `v13.js`, `v13.css`, `service-worker.js`.
- Watch: the v12 `AI Summary` pill is removed; summaries are only on the Comments/Ask flip card.
- Reels top bar: back, title, then mute + search (14px gap); no `...`. Chips are `Follow` (followed authors) and `Live` (toast), visible only while the reel is paused; `Trends` removed.
- Reel info: 16px left padding; avatar + `+`/check in one grey pill. Own reels: Promote above the author row, Analytics beside the username, views line and Share button underneath.
- Lens opens Google Lens directly: the frame is uploaded to `media/<user_id>/lens-<uuid>/frame.jpg` (public) and removed after 2 minutes if the page is still open; falls back to the cover image. No drawer (Analyze frame / in-app search removed).
- Opening a reel by id repaints before any await, with the target first (`paintReels` skips an identical list).
- Gestures: 350ms hold in the top 35% while playing = 2x (slide down >45px locks until tap/scroll); lower 65% or paused = settings sheet. Double-tap = like + `.v16-heart`; single-tap delay is 330ms.
- v16 was NOT syntax-checked (`node --check` could not be run from the editing session) or run in a browser.

## v18 specification (frontend only; supersedes earlier You / profile / share / Ask behaviour)
- New `frontend/v18.js` + `v18.css`, loaded last. Service worker `lokachat-v18`. Login fix is in `auth.js` / `app.js`.
- Ask / Summarize: no backend AI call. Chrome `LanguageModel` if already available, else an on-device summary; "Continue in Gemini" copies the prompt and opens gemini.google.com/app. The creator's `ai_summaries_allowed` opt-out is NOT enforced by this flow.
- Multi-select share sheet. Follow requests are hidden (CSS) for public accounts; no backend change.
- Routes: `you` (hub), `channel` (View profile), `u` (other user), `history`, `lib/{later,liked,downloads,reels,pl/:id}`.
- Library: Watch later = saved non-reels; playlists = v17 collections; Downloads = ids recorded on this device from v18 on.
- Placeholders: Get Premium, banner (gradient only).
- v18 was NOT syntax-checked or run in a browser.

## v20 specification (tiers, memberships, ranked feed, sponsor skip, ledger)
- Deploy: run `backend/migrations/v20_unified_platform.sql` after v19, then deploy. Service worker `lokachat-v20`.
- `backend/platform_engine.py`: `/account/switch-tier`, `/channel/{username}/tiers|tiers|join|membership`, `/feed/ranked`, `/playback/{id}` (+ `/impression`, `/watch`), member gating (inside `main.filter_visible`), ingest analysis, daily AI credits (20/100/500, video chat only).
- `profile_type` is `personal|creator|business`; changed only via switch-tier. Creator/Business are always public. Privacy column is `account_privacy` (there is no `is_private`). Post vectors stay in `post_embeddings`.
- Frontend: `v20.js` + `v20.css` (loaded last).
- Env: `BILLING_DEV_MODE` (testing only: activates Business and paid memberships without payment), `AD_IMPRESSION_CENTS` (default 20).
- No payment provider: `is_platform_premium` is set by hand in the database; ledger amounts are estimates. The `media` bucket is public, so member-only files are reachable by anyone who has the URL.
- Videos indexed before v20 have no brand-safety / sponsor analysis. No UI to pick a specific tier per post.
- NOT syntax-checked, tested or run (no shell on the project machine from this session).

## v19 specification (AI subsystems)
- Deploy: run `backend/migrations/v19_ai_vector.sql` after v12, set `GEMINI_API_KEY` (optional `GEMINI_EMBED_MODEL`, default `gemini-embedding-2` at 768 dims; `REDIS_URL`; `CLUSTER_THRESHOLD`), deploy. `text-embedding-004` is shut down. Service worker `lokachat-v19`.
- `backend/ai_pipeline.py`: `/ai/ingest/{id}` (author; synchronous on Vercel), `/ai/video-index/{id}`, `/feed/recommended`, `/ai/video-chat`, `/ai/cluster-comments/{id}`, `/ai/comment-clusters/{id}`, `/ai/dub/{id}`, `/ai/tracks/{id}`.
- `frontend/v19_ai.js` (loaded last). Ask falls back to the v18 on-device flow when a video is not indexed. Indexed videos send the question to Gemini.
- Limitations: ingest is client-triggered after upload (a modified client can skip it); only videos are safety-checked; the media bucket stays public even for rejected posts; no perceptual hashing; no TTS (`synthesize_audio` hook); search history is not part of the interest vector; sessions are per serverless instance without Redis.
- Verified: `node --check` on all frontend JS, backend endpoints against fakes, SQL on a scratch Postgres 16 + pgvector. NOT run against live Supabase/Gemini or in a browser.

## v22 specification (supersedes earlier Messages / note / share / call behaviour)
- New `frontend/v22.js` + `v22.css`, loaded last. Service worker `lokachat-v22`.
- Messages header keeps `@username` + square-pencil compose. `Accounts to follow` is painted by v22 into `#v17-list`; `GET /people/suggested` (`social.py`) now tops up with the newest verified accounts.
- Compact 78px note items; note replies go through `App.sendToUser` with a quoted note; song dock has pause (restarts the clip window) and scissors.
- Share sheet: grab handle, no close button, idle row swaps with message box + Send.
- Calls: 1-on-1 WebRTC, Realtime broadcast on `call:<conversation_id>` (`call:offer|answer|ice|hangup`). STUN only by default (`LOKA_CONFIG.ICE_SERVERS` to add TURN). Rings only while the app is open. Signaling is on a public channel protected only by the unguessable conversation id. Muted / restricted chats don't ring.
- Details drawer `Options` opens a bottom sheet (Restrict, Block, Report); Leave conversation stays in the drawer.
- NOT syntax-checked or run (no shell on the project machine from this session).

## v24 specification (supersedes v21-v23 composer / share / splash / reply / You behaviour where they differ)
- New `frontend/v24.js` + `v24.css`, loaded last (after v23). Service worker `lokachat-v24` (`skipWaiting()` + `clients.claim()`, v24 files in the shell cache). Edited in place: `v10.js` (splash), `v23.js` (composer, tray, share), `chat.js` (reply unit, `App.createGroup`, `App.sendToChat`), `index.html`.
- **Splash:** only the Figma Lottie plays (`assets/LokaChat · Mobile|Desktop splash.json`). The CSS droplet/ripples were removed from `index.html` and are `display:none !important` in `v24.css`. `v10.js` reuses the lottie-web that `index.html` already loads, creates the animation with `autoplay:false` and calls `goToAndPlay(0,true)` once on `DOMLoaded` (no double start). If the JSON can't play, `#splash.sp-fallback` shows the static wordmark. `app.js` still waits for `window.LokaSplash`, then fades.
- **Draggable sheets (`v24.js wireSheet`):** every `.modal.sheet11` (composer, viewer, share, New group) and the music picker get a `.v24-grab` pill (36x4). Drag up >36px adds `.v24-full` (full height); drag down >110px (or a fast flick) closes; from full it first drops back to half. The modal's own top-right `.x` is hidden on these sheets (it was the duplicate close over `Share`).
- **Note composer (`v23.js openComposer`):** one close icon top-left, bubble centred over the PFP, palette badge (`.v24-pal`) on the PFP's bottom-right, `0/60`, a row of SVG buttons (Music, Prompt, Location, audience pill `Mutual followers`), then the `Share` pill BELOW the row. The note-settings gear is top-right of the header. Music opens `App.musicLibrary` (v21/v22 picker re-skinned by `v24.js` + `v24.css`: pill tabs, bookmark rows, docked bar with scissors SVG + check); the picked clip start is saved as `start_ms` (server still plays a 30 s window).
- **Tray:** `.t-default` note bubbles are `#1C202B`, radius 16px; `Your note` has a blue `+` badge (`.v24-plus`) on the PFP.
- **Share sheet:** search bar + top-right Add Group button (`data-s=group`) which opens the `New group` screen (Name group optional, Search, Suggested, `Send to group`: `App.createGroup` then `App.sendToChat`). Bottom circles are Add to story / Copy link / Share only (Ask AI and WhatsApp were removed; WhatsApp stays reachable through Share). Picked contacts show the blue ring + check and the wide `Send` button slides up.
- **Reply unit (`chat.js msgHtml`):** `Replied to @user` + vertical thread bar + optional thumbnail (`.m-rep`) is rendered in `.m-unit` directly above the bubble (gap 4px). `replyTo` now also carries `u` (username) and `th` (https thumbnail of a shared post / music cover); older replies fall back to the display name.
- **You page (`v24.js youHub`):** header and profile row untouched. The row is `History` + bold SVG chevron (v21 had stripped the chevron); the strip shows one card per watched Reel/video, and each `open-post` opens that exact Reel. History page tab is now `Reels` (was `Shorts/Reels`). Library is unchanged (v18).
- **Reels grids:** `.gridp.v24-reels` (set by `v24.js reelGrids` for the Reels tab on yours and others' profiles) and `.v18-grid` are 3 columns, 2px gap, `aspect-ratio 9/16`.
- NOT run in a browser. `node --check` on all `frontend/*.js` only.

## v25 specification (supersedes earlier call / music / sheet / note-view / channel behaviour)
- Deploy: run `backend/migrations/v25.sql`, then deploy. Service worker `lokachat-v25`. New `frontend/v25.js` + `v25.css` (loaded last), `backend/v25_engine.py`; edited `v21.js`, `v22.js`, `v23.js`.
- Rule: zero emojis in the UI. `v25.js` swaps glyphs for SVG at runtime (older source strings remain); emoji pickers and sticker grids are hidden; the GIF button is hidden without `GIPHY_KEY`.
- Sheets never move above their open height; swipe down from anywhere when scrolled to top.
- Calls: audio only to start; video via in-call toggle (`call:cam`). Speaker routing: Capacitor `AudioRoute` plugin (not written yet), else `setSinkId`, else Android labelled microphones.
- Music: iTunes search; Deezer (`/music/deezer`) for For you / Trending, swapped to the iTunes preview on tap. Audius removed from the library.
- Channels/groups: owner/admin set a cropped picture and post 24h stories (`channel_stories`).
- NOT run in a browser or against live services; syntax checks only.

## v25.1
- Do not change the note creation screen when working on note viewing.
- Note viewer has separate own / other layouts (`v23.js openViewer`); the green dot is decorative (no presence data).
- E2EE sync toggle in Settings > Privacy (`v25.js`, `users.key_backup`, `DELETE /e2ee/backup`), off by default, passphrase-sealed; replaces the v21 backup rows. Earlier identities are kept in `loka_device_prev_v8`.
- No migration. Service worker `lokachat-v25-1`. Not run in a browser.

## v25.3 (SVG-only UI; five fixes)
- Strict rule restated: clean vector SVG icons only across the whole UI — no emoji in buttons, menus or controls.
- #1 Chat top bars (`v25.css`): `.v17-head` (chats list) and `.conv-head` (active chat) now use the standard tab-bar size `height: calc(56px + env(safe-area-inset-top, 0px))`, `padding-top: env(safe-area-inset-top, 0px)`, `padding-bottom: 0`, and the list header loses its old `margin-bottom`. The previous `+12px`/`+24px` "breathing room" is gone. `--top-h` is `0px` on the `messages` route and `body.in-chat` (`v23.css`/`v10.css`), so the 56px bar is spelled out rather than using `var(--top-h)`.
- #2 Bottom sheets (`v25.js wire()` + `v25.css`): every sheet's `X` is removed in JS (`:scope > .x`) and hidden defensively in CSS (`#modal-root .modal.sheet11 > .x`, `.v25-sheet > .x`); the video sheet's header close (`.p1-bs-h [data-bs="close"]`) is hidden too. Sheets close by swipe-down or backdrop tap only.
- #3 Chat PFP preview + cropper (`v25.js` §6): a capture-phase click listener on `.conv-head .avatar`, `.chat-item .avatar`, `.sugg-row .avatar` opens `.v25-pfp` — blurred backdrop, large circular PFP, name, and 4 SVG actions (`Profile` / `Message` / `Share` / `Copy link`). `subjectFor()` resolves the chat (via `S.chats`) or person; groups/channels where the caller is owner/admin (`can_manage` / `my_role`) get the circular pencil badge → pick + `App.cropImage` → upload → `PUT /v25/channels/{id}/avatar`. Backdrop tap closes.
- #4 Home feed inline autoplay (`v25.js` §7, `dressVideo`): `.p1-pills` become top-right circular mute/CC SVG buttons; a bottom-right `.p1-dur` pill shows remaining `-MM:SS`; a full-width `3px` `#ff0033` `.v25-vprog` bar with a draggable scrubber dot rides the bottom of `.p1-media`. Wired on the `home` route via `App.onRouted` and the app MutationObserver.
- #5 Reels bottom fit (`v25.js` §8, `fitReelBox`): `#reels` gets `--v25-navh = App.navClear()` and `v25.css` sets `height: calc(100dvh - var(--v25-navh, 0px))` (mobile), so the bottom nav never covers the reel and `.v21-scrub` sits fully visible above it. Recomputed on route, mutation and resize.
- Service worker `lokachat-v25-3`. `node --check` on `frontend/*.js`; not run in a browser.

## v25.4 (six UI fixes; SVG-only chrome)
- Strict rule: vector SVG icons only in UI controls; user-typed note captions keep their text.
- #1 Chat header-search gap + bigger notes tray PFPs (`v25.css`): `.chat-search` gets `margin-top: 14px` so the Search pill sits 14px below the `@username` top bar. `#v23-tray` avatars are now 74×74 with `gap: 18px`, `padding-top: 46px`, item `min/max-width: 92px`, bubble `bottom: calc(100% - 78px)`, and tray bubbles use the standard dark slate `#262B36`.
- #2 Channel FAB leak (`v25.css` + `v25.js paint()`): CSS hard-hides the FAB anywhere except the Messages list via `body:not([data-route="messages"]) .v25-fab, body.in-chat .v25-fab { display: none !important; }`. JS `paint()` now verifies `[data-pane="messages"]` is actually visible (`offsetParent !== null`) AND the active sub-tab is Channels (`S.msgTab === "channels"` / `[data-v17tab="channels"].on` / `#msg-tabs button.active[data-tab="channels"]`). `paint()` runs on `hashchange`, every MutationObserver tick, and on clicks on `#bottomnav`/tabs.
- #3 Someone else's note viewer (`v23.js openViewer` `theirHtml` + `v25.css .v254-their`): rewritten to exact layout — centered grab handle, centered `@username · 1h` header with 8px `#22C55E` dot, horizontal PFP+song pill row (56px avatar + `#262930` rounded pill with an explicitly-sized `20×20` play-disc SVG via `width="20" height="20"` AND `.v254-song svg { width:20px !important; height:20px !important; flex:none; }` so no SVG can blow up), left-aligned 16px bold caption, and a single horizontal reply row (pill input + 24×24 heart SVG inline on the right, filled `#FF3040` when liked).
- #4 My own note viewer (`v23.js openViewer `mineHtml` + `v25.css .v254-own/.v254-likers`): replaced the old "1 liked" circle with per-liker rows (44px PFP + 16px `#FF2D55` heart badge, bold username, 22×22 paper-plane DM button) right above the `Leave a new note` button. DM button calls `App.actions.dm({ dataset: { user } })`. Tray hearted notes get a 14px red heart badge in `#v23-tray`.
- #5 Reels frame-1 fit (`v25.css` + `v25.js fitReelBox`): `:root { --v25-nav-h: 58px; }` in static CSS; `#reels` and `.reel` are `height/max-height: calc(100dvh - var(--v25-nav-h) - env(safe-area-inset-bottom, 0px)) !important; overflow: hidden` from first paint so a reel opened from Home never starts behind the bottom nav. `fitReelBox()` measures `#bottomnav` and overrides `--v25-nav-h` for pixel-perfect fit; runs on reels route, mutation, resize.
- #6 Version bump: `service-worker.js VERSION = "lokachat-v25-4"`.
- `node --check` passed on `frontend/*.js`; not run in a browser.

## v25.5
- One sheet handle (`.v25-grab`); `v25.js wire()` removes the others, including the old `.v254-grab`.
- Tray cloud floats above the avatar in its palette color; viewer stays dark; `+` only on own item.
- Other-user viewer: reply pill with quick emojis (`.v25-nreply` is exempt from the emoji scrub) and heart; lyric line from `note.lyrics` or lrclib.net. Lyric timing against previews is approximate.
- Service worker `lokachat-v25-5`. Not run in a browser.

## v25.6
- Tray clouds are in-flow (`margin-bottom: -14px`), tray bottom-aligned.
- Key sync is automatic (replaces the v25.1 toggle/passphrase): `/auth/me` returns `e2ee_wrap_secret` (HMAC of user id with `SUPABASE_JWT_SECRET`, not stored, no migration). The server can open backups, so chats are NOT end-to-end protected from the server; do not claim E2EE in the UI.
- Channel/group pictures: `creator_id` also counts as manager; PFP preview waits for meta.
- Group/channel calls: mesh in `v22.js` 4b-2 (`gcall:<chatId>`, max 8, only reaches open apps).
- Google: first sign-in auto-creates the account; lands on `#/messages`.
- Service worker `lokachat-v25-6`. Not run in a browser.

## v25.7 + v26 + v27
- **v25.7 (`v23.css`, `v23.js`, `v25.css`, `v25.js`, `v22.js`, `backend/v25_engine.py`)**:
  - Notes: `#v23-tray` horizontal gap tightened to `11px`, Gold palette / seen alignment fixed (no horizontal shift), and Note/Music picker `Audio` playback deduplicated so selecting a song plays strictly once.
  - Channels/Groups: `56px` `.conv-head` with `40px` PFP, bold title + member/subscriber count, Audio Call + Info buttons; `v25_engine.py` checks `owner`/`admin` case-insensitively for both `group` and `channel`. Tap-vs-Hold (`420ms`) on Channel/Group PFPs: active story -> tap opens Story Viewer, hold opens Blurred Circle PFP Preview (with Owner/Admin Edit Pencil + `App.cropImage` 1:1 Cropper); no story -> tap opens Circle PFP Preview directly.
  - Calls (`v22.js`, `v25.css`): synthesized WebAudio `440Hz+480Hz` ringing tone, inline `.v257-callcard` for Missed Audio/Video Calls & Call Duration, sticky green Ongoing Call (`Join`) banner (`.v26-pill`), Google Meet-style `18px` rounded-square multi-person call grid, and bottom dock with Audio/Video Settings sheet (`.modal.sheet11`, no `X` button).
- **v26 (`frontend/v26_live.css`, `frontend/v26_live.js`, `backend/v26_live_engine.py`)**: Dual-mode Live Hub (`Video Live` 16:9 + `Reels Live` 9:16), Bits wallet + starter claim, Go Live (Camera/Screen/OBS `.m3u8` HLS), WebRTC + `hls.js`, Last-30s `MediaRecorder` Clip, Polls/Predictions, Channel Points `+50` chest, Hype Train, Co-Host split-screen, and Host/Mod Stream Manager.
- **v27 (`frontend/v27_orbs.css`, `frontend/v27_orbs.js`, `backend/v27_orbs_engine.py`)**: `320x320` animated SVG avatar decors (`125%` scale), `@property` conic-gradient Note clouds, `16:5` Profile/Chat banners, `/v27/users/cosmetics-batch`, Dual-Entry Loka Shop (Decors & Banners, stackable Premium Passes with `1.2x` boost, Quests & Razorpay/UPI + test top-up), 60s Anti-AFK Watch Heartbeat + Reel scroll tracker, and Unified Gifting (*Spark*, *Neon Heart*, *Cyber Rocket*, *Loka Crown*).
- **v28 (Tokens Rebrand, Shop, Quests & You Dock — `frontend/v27_orbs.css`, `frontend/v27_orbs.js`, `backend/v27_orbs_engine.py`)**:
  - **Tokens Rebrand & Top Bar Cleanup**: Removed `.v27-orb-pill` from `#topbar`; all balances display crisp diamond-sparkle Token vector SVG icon + number only (no "Orbs"/"Tokens" word next to numbers), preserving dual-bucket `earned_orbs` / `paid_orbs` backend columns.
  - **You Page**: Added `Token Balance` card (`#v27-you-tok-card`) inside `#you-head` and in-flow scrolling 3-item action pill dock (`#v27-you-dock`: `Quests`, `Shop`, `Premium`, bold `stroke-width="2.4"` SVGs) inside `.profile-page` while `#bottomnav` stays permanently fixed on `#/you`.
  - **Shop & Token Shop**: Full-height (`96dvh`, `z-index: 9995`, swipe-down to close, no `X` button) Main Shop + Token Shop with generous `16px` horizontal / `14px`–`18px` vertical spacing, `140px` card preview stage, unclipped `16:5` Featured Collection banners, wishlist hearts, color swatches, stacked Item Detail sheets, and `asset_url` support for `.png`/`.webp`/`.webm`/`.gif` custom decor layers.
  - **Quests Sheet**: Full-height (`96dvh`, `z-index: 9995`, swipe-down to close) with un-squished Quest cards (`flex-shrink: 0`, `150px` `16:9` cover art banner, verified promoter row, `52px` Token gem, `Claim [icon] 200` + `Unlock 1.2x` pill, full-width `Open` + `#5865F2` `Watch 30s` live countdown timer).
  - **v28.1 Performance & Media Fixes (`v25.js`, `v25.css`, `v26_live.js`, `v23.js`, `v6.js`, `v21.js`, `watch.js`)**: `220ms` capture-phase `data-v28-lock` tap lock + `touch-action: manipulation`; throttled `MutationObserver`s (`scrubMo` 100ms, `v25` paint 120ms, `v27` `scanMo` 240ms); single-instance `playOnlyReel` on `#/reels`; singleton `Audio` controllers (`clipAudio` + `v23` `player`) with `src + startTime` guard and cleared `<img>` `src` on music search; `requestAnimationFrame` Note lyrics bound to the active `<audio>` element with auto-aligned offset for 30s iTunes previews whose `.lrc` starts after 30s; and Chat message PFP tap (`.mrow .m-av`, `.ms-h .avatar`, etc.) opening `openPfpCircle`.
  - **v28.2 Custom PNG Cosmetics, 60fps Canvas FX & Persistent Rendering (`backend/v27_orbs_engine.py`, `v27_orbs.css`, `v27_orbs.js`, `v26_live.js`, `service-worker.js`)**:
    - Registered all 8 transparent/wide PNG assets from `frontend/assets/cosmetics/` in `SHOP_CATALOG` (4 `avatar_decor` frames: *Obsidian Kintsugi Horns*, *Molten Obsidian Halo*, *Cyber Kitsune Blades*, *Crimson Mecha Scythe*; 4 `nameplate` banners: *Azure Koi Ripples*, *Sakura Koi Trio*, *Crimson Moon Raven*, *Eclipse Ember Crow*) alongside 4 animated `note_decor` presets (*Celestial Frost Aura*, *Coral Neon Pulse*, *Golden Starlight Drift*, *Cyber Glitch Frame*) with `token_redeemable: True` and Shop/Detail previews.
    - GPU-accelerated animations (`will-change: transform, filter`) for `.v27-decor-img` and `.v27-banner-img` (levitation, rim-glow pulse, shimmer light-sweep) plus a shared-RAF `pointer-events: none` `<canvas>` particle layer (`.v27-fx-canvas`: embers, sakura petals, stardust) and `@property --v27-ang` conic-gradient Note clouds with pulsing halo & corner SVGs in `#v23-tray`.
    - `localStorage` + in-memory cache (`loka_v28_catalog_v1`, `loka_v28_me_<uid>`, `loka_v28_cos_<uid>`) for `0ms` zero-flicker cosmetics, re-applied across `App.onRouted`, `hashchange`, `popstate`, and debounced `MutationObserver` on `#v17-list` rows, `.conv-head`, `.drawer.info`, `#v18-you` / `#you-head` / `#v18-channel` / `#v18-user`, Edit Profile previews (`.v21-full .pic` + Shop Nameplates launcher), `#v23-tray`, Video comments (`.cm`), and Live comments (`.v26-msg`).
    - Strictly zero-emoji `24x24` rounded-cap vector SVGs (`stroke-width="2.2"`), all 8 `assets/cosmetics/*.png` files pre-cached in `service-worker.js` `SHELL`.
- **v28.3 Stabilization**: `v25`/`v27` observers disconnect while mutating (>=120ms debounce; `v26_live.js` has none); `v27` particle rAF runs only while a canvas is on screen; sheet drag no longer eats the next tap; Shop/Quests open from cache with an in-flight guard; `v21` reel rewind only on leaving; `watch.js` skips SWR repaint during playback; `v6` + `v23` share `window.__LokaAudio` (check ownership, `clipSrc`/`playing`, before stopping it); `.v17-row` avatars open the PFP circle; 30s preview lyrics align to the first `.lrc` line (approximate).
- Service worker `lokachat-v28-3`.

## v28.7 Core performance layer (`frontend/v28_core_perf.js`, `frontend/v28_clean.css`)
- `v28_core_perf.js` loads FIRST (before the Supabase CDN script); `v28_clean.css` is the LAST stylesheet. Both are in the SW `SHELL`; `VERSION = "lokachat-v28-7"`.
- **`window.LokaBus`**: the ONLY `document.body` MutationObserver (childList + characterData + `class|hidden|data-route` attributes), debounced 120ms. It is disconnected while callbacks run, so callbacks never re-trigger it. API: `onDomChange(fn(batch))` (`batch = {added, text, removed:[{node,parent}], attrs}`), `onRoute(fn(name,{name,hash}))` (hashchange/popstate/`body[data-route]`, deduped, one tick after the app routes), `mute(fn)` (run sync DOM writes unobserved), `flush()`, `stats`.
- v25 (emoji scrub + FAB/paint/dressVideo/fitReelBox), v27 (cosmetics `applyAll`) now register on `LokaBus` instead of their own body observers; v26 never had one, only its route-cleanup moved to `onRoute`. Each file keeps a small fallback observer used only if `LokaBus` is missing. v25's `#modal-root` sheet-wiring observer is unchanged (not on body). v27 reel scroll tracking is rAF-throttled.
- **`window.LokaMedia`**: patches `HTMLMediaElement.prototype.play` + a capture `play` listener (for `autoplay`). An audible element starting pauses every other audible `<video>/<audio>` (incl. detached `new Audio()`). Exempt: muted / volume 0, `srcObject` (WebRTC calls, live rooms), `.v27-custom-asset/.v27-decor-img/.v27-banner-img`, Go Live preview, `[data-loka-decor]`, `[data-loka-media=free]`, `LokaMedia.free(el)`. Anti-stutter: an element evicted <450ms ago can't take audio back without a user gesture (its `play()` rejects with `AbortError`). Unmuting a playing preview claims audio. `LokaMedia.pauseAll(keep)`, `.owner`, `.enabled`.
- **z-index tiers** (`v28_clean.css`, `!important`): `--z-base 1`, `--z-header 20` (#topbar), `--z-nav 40` (#rail, #bottomnav), `--z-dock 45` (#msg-pill-wrap, .v25-fab, .vplayer.mini/.v9-float), `--z-takeover 90` (#v26-golive, live room), `--z-sheet 100` (#drawer-root and #modal-root become `position:relative` stacking contexts, so sheets inside keep their own relative order), `--z-overlay 200` (.v25-pfp, .v25-full cropper/stories, .v27-burst), `--z-toast 300`. `#more-menu` 95. Console: `LokaLayers.audit()` lists body-level fixed layers outside the tiers.
- `contain: layout style` on `#feed > *`, `.p1-media`, `.v26-card`, `.v27-card`, `.ex-tile`, `.chat-item`, `.v17-row`, `.mrow`, `#w-comments .cm`, `.modal`, `.drawer` (no paint containment, so decors may overflow).
- `index.html`: no duplicate tags existed; indentation normalised and the two v28 files added.
- Verified: `node --check` on `v28_core_perf.js` and on the edited regions of v25/v26/v27 (read back from disk); a Node fake-DOM test of the media lock + bus. NOT run in a browser. Risk to check: v9-v24 layers this session did not read (e.g. call screen) that use a z-index above 100 now sit above sheets; run `LokaLayers.audit()`.

## v29.2 (partial UI pass)
- The live `#/you`, history and profile pages are in `v18.js` (not `you.js`). `paintYou` only writes when its HTML changes; static SVG chevrons; `v25.js` scrub skips `#v18-you`.
- Highlights and the You token card are removed; stats row, history preview, history search, library chips, dock and button-outline CSS added (end of `v28_clean.css`). Profile banner box removed; Edit Profile banner row hidden (it was also a Shop Nameplates entry).
- Pending: note placeholder and viewer (`v23.js`), profile tabs/buttons, playlist `...` menu.
- Service worker `lokachat-v29-2`. NOT syntax-checked or run in a browser.

## v29.3
- `v23.js`: no `+` on own note; rotating placeholder cloud; other-user viewer shows song or note text in a thought cloud (note text stays below when there is a song).
- `v18.js`: profile tabs Home / Videos / Reels / Live (empty state) / Playlists; new Edit channel sheet replaces `edit-profile` after window load; playlist `...` sheet.
- Limits: channel privacy switches are device-only and not enforced; handle is read-only; no Join button added; Follow is relabelled Subscribe on first paint only; Play all opens the first item; Share sends up to 20 video links.
- Service worker `lokachat-v29-3`. NOT syntax-checked or run in a browser.

## v29.4
- Brand logo wiring (`index.html`, `style.css`, `v9.css`): replaced text-only wordmarks in `#topbar`, `#splash`, `#setup`, and `#auth` with `<img src="assets/logo-mark.png" alt="LokaChat" class="brand-mark">` (`26px` in `#topbar`, `56px` in `#splash`/`#auth`/`#setup`) paired with the `.wordmark` (`font-weight: 800; letter-spacing: -0.02em`). `auth.js` renders into `#auth-body` below the `#auth .auth-card` wordmark.
- Rasterized the updated SVG brand assets in `frontend/assets/logo-mark.png` (`472x432`), `frontend/assets/icon-192.png` (`192x192`), and `frontend/assets/icon-512.png` (`512x512`) into genuine PNG binaries so browsers and PWA installers decode them cleanly.
- Favicon & PWA (`index.html`, `manifest.json`): `<link rel="icon">` points to `assets/logo-mark.png`, `<link rel="apple-touch-icon">` points to `assets/icon-192.png`; `manifest.json` sets `"theme_color": "#0F1115"`, `"background_color": "#2C1E4A"`, and `assets/icon-192.png` + `assets/icon-512.png` with `"purpose": "any maskable"`.
- Service worker (`service-worker.js`): `SHELL` includes `"assets/logo-mark.png"`, `"assets/icon-192.png"`, and `"assets/icon-512.png"`; `VERSION` bumped to `"lokachat-v29-4"`.

## v29.5
- Luminous Portal Brand Palette (`style.css :root` + override block at the bottom of `v28_clean.css`, propagated across `v9.css`–`v27_orbs.css` and UI SVG/theme constants in `core.js`, `v10.js`, `v11.js`, `v13.js`, `v21.js`, `v22.js`, `v26_live.js`, `v27_orbs.js`, `chat.js`):
  - `--loka-cyan: #78F8F8` (Electric Cyan), `--loka-turq: #50C8D0` (Vibrant Turquoise), `--loka-mint: #70E0C0` (Neon Mint), `--loka-pink: #F84878` (Hot Coral Pink), `--loka-cosmic: #403060` (Deep Cosmic Purple), `--loka-lavender: #C8B8D0` (Smoky Lavender + `rgba(200, 184, 208, 0.14)` subtle glass borders) over `#0B0D11` / `#0F1115` dark OLED canvas.
  - `--loka-grad-primary`: `linear-gradient(135deg, #78F8F8 0%, #50C8D0 52%, #70E0C0 100%)` with `#090C10` bold text (`font-weight: 700`) and `0 0 18px rgba(120, 248, 248, 0.28)` outer luminescence.
  - `--loka-grad-portal`: `conic-gradient(from 210deg, #78F8F8, #70E0C0, #50C8D0, #F84878, #78F8F8)` / `linear-gradient(90deg, #78F8F8 0%, #70E0C0 42%, #50C8D0 68%, #F84878 100%)` on story/channel rings (`.ring`, `.v25-ring`), live stream rings, Token Shop hero accents, Hype Train/Goal progress bars, and video/reel scrubbers.
  - Cosmic atmospheric depth (`linear-gradient(180deg, rgba(64, 48, 96, 0.34) 0%, rgba(15, 17, 21, 0.94) 100%)` + `1px solid rgba(120, 248, 248, 0.14)` / `rgba(200, 184, 208, 0.12)`) on elevated cards, active chat rows, Shop banners, and `#v27-you-dock`.
- Two-tone wordmark & `#topbar` rule (`index.html`, `style.css`, `v9.css`, `v28_clean.css`): `Loka` `#FFFFFF` + `Chat` gradient `#78F8F8 -> #70E0C0 -> #50C8D0` with `0 0 10px rgba(120, 248, 248, 0.25)` drop-shadow, zero gap, `font-weight: 800; letter-spacing: -0.025em`. Removed `logo-mark.png` from `#topbar` (and hid `.brand-mark` inside `#topbar` in CSS); kept `assets/logo-mark.png` on `#splash`, Sign-In/Sign-Up (`#auth`), `#setup`, and favicon.
- Manifest & meta (`manifest.json`, `index.html`): `"theme_color": "#0F1115"`, `"background_color": "#403060"`, `<meta name="theme-color" content="#0F1115">`.
- Service worker (`service-worker.js`): `VERSION` bumped to `"lokachat-v29-5"`. Syntax-checked edited JS files (`auth.js`, `service-worker.js`, `core.js`, `chat.js`, `v10.js`, `v11.js`, `v13.js`, `v21.js`, `v22.js`, `v26_live.js`, `v27_orbs.js`) via `node --check`.

## v29.6
- Color balance & strict 6-color enforcement across `style.css`, `v25.css`, `v26_live.css`, `v27_orbs.css`, `v28_clean.css`, and sibling CSS fallbacks (`page1.css`, `v9.css`–`v24.css`), with zero layout, spacing, or JS logic changes:
  - Banished all rogue greens/limes (`#16A34A` on `.v26-pill`, `#22C55E` on `.v22-ctl .yes span`, `#10B981`/`#047857`/`#34D399`/`#065F46`/`#14B8A6`) and generic blues (`#0EA5E9`, `#22D3EE`, `#6366F1`, `#4338CA`, `#818CF8`, `#0F766E`, `#10202C`) as well as `#FF6A94` on `.v26-gl-start`.
  - Restricted `--loka-mint` (`#70E0C0`) strictly to a `10%–15%` transitional stop inside portal gradients (`46%`, `44%`, `175deg–205deg`, `150deg–175deg`); removed `#70E0C0` from `.wordmark .w2` (`#78F8F8 -> #50C8D0`), solid buttons (`--loka-grad-primary: linear-gradient(135deg, #78F8F8 0%, #50C8D0 100%)`), `.v25-dot`, `.lib10 .mlib-row.playing .eq i`, `.v27-card-bar.is-own`, `.v26-opt.win`, `.sp-dots`, `.gs-hint.ok`, and default `.conv` chat bubbles. Still no logo icon in front of `LokaChat` on mobile `#topbar`.
  - Elevated Hot Coral Pink (`#F84878`) to high-impact `35%–45%` visibility across `--loka-grad-portal` (`conic-gradient(from 200deg, #78F8F8 0deg 115deg, #50C8D0 115deg 175deg, #70E0C0 175deg 205deg, #F84878 205deg 315deg, #78F8F8 315deg 360deg)`), `--loka-grad-portal-linear` (`linear-gradient(125deg, #78F8F8 0%, #50C8D0 34%, #70E0C0 46%, #F84878 68%, #403060 100%)`), `--loka-grad-portal-bar` (`linear-gradient(90deg, #78F8F8 0%, #50C8D0 32%, #70E0C0 44%, #F84878 62%, #F84878 100%)`), `.v25-dot`, `.v26-pill b`, `.v27-btn-gift`, `.v26-gl-start`, `.v27-unlock-pill`, and Shop/Quest hero radials.
  - Deep Cosmic Purple (`#403060`) surface depth (`linear-gradient(165deg, #403060 0%, #171324 58%, #0F1115 100%)`) with `#C8B8D0` secondary text/icons and `rgba(200, 184, 208, 0.22)` borders across elevated cards, Shop headers (`.v27-tok-hero`, `.v27-pass-card`, `.v27-col-banner`, `.v27-topbar`), `#v27-you-dock`, active chat pills (`.chat-item.on`, `.v17-row.on`, `.v26-pill`, `.msg-pill`), modals/sheets, and drawer headers.
- Service worker (`service-worker.js`): bumped `VERSION` to `"lokachat-v29-6"`. Verified via PowerShell CSS token scan and `node --check`.


## v29.7 (You / History / Library fix)
- `#/you` header (`v18.js` `paintYou`, `v28_clean.css`): the duplicate stats row under `View channel` is deleted. `Posts / Followers / Following` now sit beside the PFP under the name and handle (`.v29-stats`, numbers `20px` / `800` white, labels `13px`). The two pills below are `View channel` and `Edit profile` (`v29-edit`); Switch account, Google Account and Get Premium moved to a small `.v30-mini` row beneath them.
- `History >` preview on `#/you`: static SVG chevron (animation / transform on `.v24-chev` forced off). `160x90` / `12px` cards. Card 1 is a 3-column collage of the latest watched Reels (`.v30-col`) with a stacked top lip, a Reels badge bottom-right, a `...` button, the title `Reels` and `"X watched"`. Cards 2+ are watched videos with `...`, a bold 2-line title and the creator.
- Full `#/history`: top bar (back, search, `⋮`), bold `History` heading, full-width dark search pill, chips `All / Videos / Reels / Music` (active chip is a white pill). `Today` etc. hold a row of `118x206` Reels cards (bottom scrim, 2-line title and views inside, top-right `...`), then a vertical list of `146x82` video rows (duration pill, red progress bar, title / creator / views, vertical `⋮`). The top-bar search icon focuses the search input; the top-bar `⋮` only shows a "not available yet" toast. Card / row `...` opens a small Open / Share sheet (`v30-more`).
- Library (`paintYou`): chips `Recents v / Downloaded / Playlists / Music` (the old `Reels` chip is gone). Rows are `144x80` stacked-folder thumbnails in this order: Watch later (clock pill), Your videos (centered play badge, no `...`), Liked videos (thumbs-up pill), Downloads (centered download arrow, no `...`), Saved Reels (2-split collage, Reels badge), then user playlists (playlist badge, `Private · Playlist`). `...` on Watch later, Liked, Saved Reels and playlists opens the existing playlist sheet; `v29-pl` now also handles `/lib/liked`.
- Service worker `VERSION` is `"lokachat-v29-7"` (it was already that value when this pass started, so it was not changed). NOT syntax-checked or run in a browser; the layout was written from the screenshots and the files above only.

## v30
- **Custom User Cosmetics Pipeline (Purged AI & SVG Presets)**:
  - Removed all built-in AI PNGs from `frontend/assets/cosmetics/` and purged all SVG/cute preset avatar decors, banners, and bundles from `backend/v27_orbs_engine.py` (`SHOP_CATALOG`, `SHOP_BUNDLES`) and `frontend/v27_orbs.js` (`avatarDecorSvg`, `nameplateArtSvg`, `bannerHtml`, `COLLECTIONS`, `loka_v30_catalog_v1`).
  - Added `backend/upload_cosmetics.mjs` (Node 24): scans `raw_cosmetics/avatar_decors/` and `raw_cosmetics/nameplates/` (`png`, `webp`, `gif`, `webm`, `mp4`), uploads to Supabase Storage public bucket `cosmetics` when `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` are set (or uses `/cosmetics_media/` local mount URLs with `--local` / offline), and generates `backend/custom_catalog.json` (873 items: 637 avatar decors + 236 nameplates) loaded dynamically by `backend/v27_orbs_engine.py`.
  - `backend/main.py` mounts `/cosmetics_media` via `StaticFiles` when `raw_cosmetics/` exists locally (compatible with `StripApiPrefix` `/api/cosmetics_media/...`). `v27_orbs.js` + `v27_orbs.css` render `.webm`/`.mp4` and black-BG assets via `<video autoplay loop muted playsinline preload="metadata" data-loka-decor="1">` with `.v27-screen-blend` (`mix-blend-mode: screen`) over a `#12141A` dark row base, `loading="lazy"` on cosmetic images, viewport `IntersectionObserver` pausing off-screen nameplate videos, and Search + pagination (`Show more`) in Shop. Removed `assets/cosmetics/*.png` from `service-worker.js` `SHELL`.
- **Full-Screen Camera + `POST | STORY | INSTANTS` + `Restyle` Effects (`frontend/v30_camera.js`, `frontend/v30_camera.css`, `v6.js`, `index.html`)**:
  - Triggered by swiping left-to-right from Home (`v6.js` + `v30_camera.js` edge swipe) or tapping `+ -> Story` / `+ -> Post` (`add-story`, `create-type`).
  - Full-screen `#loka-cam` (`background: #000`): top Close `X` (toggles to `⇆` when left tool rail expanded), Flash toggle (`applyConstraints` torch + white burst fallback), Settings gear (`Gridlines`, `Mirror Front`, `Hands-free Timer`), expandable vertical left rail (`Create` `Aa` gradient backdrop + text canvas, `Boomerang` frame-burst ping-pong loop recorder, `Effects` magic wand opening `Restyle`, `Layout` 2x2 grid collage, `Hands-free` auto-record, `v`/`^ Close` chevron), Gallery picker thumbnail, double-ring Shutter (tap photo / hold-to-record `MediaRecorder` from canvas stream), quick recent filter circles, `POST | STORY | INSTANTS` switcher, and Front/Back Flip camera.
  - `Restyle` dark slide-up sheet: `Search effects`, category pills (`For You`, `Spotlight`, `Personalized`, `Film Effects`, `Lighting`), 3-column live/preview shader tiles (`Original`, `Dusk`, `Blurry blues`, `Rim light`, `Dramatic`, `Warm light`, `Super HD`, `Scribble`, `B-W rim light`, `Lofi dusk`, `Halation 35mm`, `Cyber cyan`) powered by a WebGL fragment LUT/Sobel-edge shader pipeline (with 2D canvas filter fallback) baked directly into captured photos & videos.
- **Reels Repost & Friend/Self Activity Bubbles (`backend/migrations/v30_reposts.sql`, `backend/models.py`, `backend/social.py`, `backend/main.py`, `frontend/core.js`, `frontend/watch.js`, `frontend/v13.css`)**:
  - Replaced Remix in `.reel-side` (positioned between Comment and Share) with crisp vector Repost (`⇄`) SVG + live `reposts` count (`POST /posts/repost` + client `localStorage` fallback if migration pending).
  - Rendered overlapping `36px` circular PFP bubbles (`.v30-rbubs`) right above `@username` for followed users & self who reposted (purple/indigo `⇄` badge + clickable `"Tag a friend..."` / custom note pill above own repost bubble) or liked (coral `♥` badge), updating live at `0ms` via `App.onLikePainted` & `App.actions["reel-repost"]`. Added `"Reply to [Name]'s repost..."` pill + 3 quick-reaction vector SVG buttons at bottom (or `"Add comment..."` when no friend repost is shown) and `Friends` filter tab with mini PFP stack in `.v15-bar`.
- Service worker `VERSION` bumped to `"lokachat-v30-0"`. Verified JS syntax via `node --check` on edited/created JS & MJS files (`backend/upload_cosmetics.mjs` generated `backend/custom_catalog.json` cleanly); NOT executed in a live browser or Python runtime (`python.exe` unavailable in workspace shell).

## v30.1 (Feed 500/503 Hardening, Plain Raw Cosmetics + Static Grid Previews, Library Spacing)
- **Feed & Ranking Stability (`backend/main.py`, `backend/platform_engine.py`, `backend/database.py`, `backend/v27_orbs_engine.py`)**:
  - Fixed `TypeError` (`list | set`) in `shape_posts` (`social_ids = list(set(following_ids(user["id"])) | {user["id"]})`) and wrapped optional queries (`post_reposts`, `post_likes`, `saved_posts`, `extra_uids`, `watch_history`, `sponsored_pool`, `blocked_pairs`, `private_ids`, `member_gate`, `owned_ids`, `cosmetics_batch`) in defensive `try...except` fallbacks.
  - Hardened `/feed/ranked` (`platform_engine.py`) and `/posts/feed` (`main.py`) with safe fallbacks so missing Supabase tables/columns, unavailable `match_recommended_posts` RPC, or empty results always return `200 OK` instead of `500` or `503`.
  - Configured Supabase client PostgREST/Storage timeouts (`SUPABASE_TIMEOUT`, default `8s` / `15s`) in `database.py`, and guarded `v27_orbs_engine.py` `_load_custom_catalog()` with `_CATALOG_CACHE` so `custom_catalog.json` is read once at startup only.
- **Plain Raw Cosmetics, URL Resolution & Static Grid Previews (`frontend/v27_orbs.js`, `frontend/v27_orbs.css`, `backend/v27_orbs_engine.py`, `backend/main.py`)**:
  - Removed all added cosmetic CSS animations/filters/glows (`v27DecorFloat`, `v27DecorPulse`, `v27BannerBreath`, `v27ShimmerSweep`, `.v27-shimmer`, `.v27-np-scrim`, `.v27-screen-blend`, drop-shadows, saturation/scale transforms) and removed the `<canvas class="v27-fx-canvas">` particle system so uploaded PNG avatar decors and alpha-WebM nameplates render 100% plain and untouched.
  - Fixed avatar decor clipping (`border-radius: 0 !important` on `.v27-decor-img` vs circular PFP `<img>`) and URL resolution: `v27_orbs_engine.py` resolves local `/cosmetics_media/...` to Supabase Storage public URLs when `raw_cosmetics/` is absent (Vercel) or `/api/cosmetics_media/...` when present locally (plus a `/cosmetics_media/{file_path:path}` redirect fallback in `main.py`), and `v27_orbs.js` `safeAssetUrl` normalizes `/api/cosmetics_media/` and `/cosmetics_media/` without double-prefixing; bumped `CAT_KEY` to `loka_v30_catalog_v2`.
  - Shop & Token Shop 2-column grids now render paused static previews (`<video preload="metadata" muted playsinline>` paused at `currentTime = 0.05` and `<img loading="lazy" decoding="async">`), playing/looping animations only in the Item Detail sheet and on active equipped cosmetics.
- **Library Spacing & Cache (`frontend/v18.js`, `frontend/v28_clean.css`, `frontend/service-worker.js`)**:
  - Added `v30-lib-chips` class and `margin-bottom: 16px !important` on the `#/you` Library filter chips strip with `padding: 6px 12px 0 !important` + `gap: 14px !important` on `#v18-you .v18-folders`.
  - Bumped `service-worker.js` `VERSION` to `"lokachat-v30-1"`. Verified edited frontend JS files with `node --check`.

## v30.3 (Cosmetics Visibility & URL Resolution, Lower-50% Reel Tap-to-Pause, Organic 2D Bubble Drift)
- **Avatar Decors & Nameplates Visibility + URL Resolution (`frontend/v27_orbs.js`, `frontend/v27_orbs.css`, `backend/v27_orbs_engine.py`)**:
  - Removed the `opacity: 0` / `.is-loaded` trap in `v27_orbs.css` and `v27_orbs.js` (`opacity: 1 !important` by default on `.v27-av-svg, .v27-decor-img, .v27-custom-asset`) and switched `customAssetLayer()` to inline `onerror="this.style.display='none'"` without deleting DOM hosts or triggering `syncLoadedAssets` removals (also kept `window.lokaDecorFail` non-destructive).
  - Updated `_resolve_cdn_base()` & `_rewrite_asset_url()` in `backend/v27_orbs_engine.py` (checking `VERCEL` or non-empty local `raw_cosmetics/`, handling `/api/cosmetics_media/`, `/cosmetics_media/`, `cosmetics/`, `avatar_decors/`, `nameplates/`) and `safeAssetUrl()` in `v27_orbs.js` (resolving relative paths against full backend `LOKA_CONFIG.API_URL` or Supabase Storage `https://<project>.supabase.co/storage/v1/object/public/cosmetics/...` on Vercel/non-localhost), bumping `CAT_KEY` to `loka_v30_catalog_v3`.
  - Ensured `.avatar.v27-av-host`, `.v27-av-host`, `.v25-pfp-circle > .avatar.v27-av-host`, `.v27-mini-av`, `.v27-dt-av` stay `overflow: visible !important` while clipping only inner PFP images to `border-radius: 50% !important` (plus fitting `.v27-bthumb .v27-mini-av` at `48px` inside `64px` bundle thumbnails).
- **Reels Lower-50% Tap-to-Pause/Play (`frontend/v28_clean.css`, `frontend/watch.js`, `frontend/v13.js`)**:
  - Forced `pointer-events: none !important` on all full-width Reel overlay wrappers, bottom gradient scrims (`.reel-stage::after`), `.v15-top` wrappers, `.reel .reel-info` & its non-interactive child rows (`.v30-rbubs`, `.v16-author`, `.v15-own`, `.ticker`, `.v16-ownfoot`), and `.reel .reel-side` container, restoring `pointer-events: auto !important` strictly on actual interactive controls (`button`, `a`, `[data-action]`, `.v13-av`, `.v16-author > b`, `.reel-cap` with `width: fit-content`, `.v30-rb-btn`, `.v30-tag-pill`, `.reel-bubble`, `.v14-lens`, `.v21-scrub`; disabled under `body.v13-clear`).
  - Updated click and long-press/pointerdown delegation in `watch.js` and `v13.js` to resolve `.reel-stage` across the entire `.reel` whenever `e.target` is outside `button, a, input, textarea, [data-action], [data-nodbl], .reel-side, .reel-bubble, .v30-rbub-item, .v21-scrub, .v13-av`.
- **Organic 2D Reel Bubble Drift (`frontend/v28_clean.css`, `frontend/watch.js`)**:
  - Replaced vertical-only `v30BubbleDrift` with dual 5-waypoint `translate3d` + `±1.5deg` rotation keyframes (`v30BubbleDrift` and `v30BubbleDriftAlt`) over `7.5s–9.5s ease-in-out infinite`, seeded per-bubble (`--v30-dur` and negative `--v30-delay`) in `watch.js` `activityBubblesHtml()` with CSS `:nth-child` fallbacks so bubbles drift independently.
- **Cache & Verification**:
  - Bumped `frontend/service-worker.js` `VERSION` to `"lokachat-v30-3"` and verified edited JS files with `node --check`.

## v30.4 (Cross-Account Cosmetics Visibility & 45s TTL Sync)
- **Batch Endpoint ID + Username Support (`backend/v27_orbs_engine.py`)**:
  - Updated `CosmeticsBatchBody` (`user_ids` + `usernames`, both optional lists up to 100) and `cosmetics_batch_impl` in `v27_orbs_engine.py` (`/v27/users/cosmetics-batch` & `/v27/shop/cosmetics-batch`) with case-insensitive username matching (`.or_(username.ilike.<name>)` with `.in_` fallback and exact lowercase verification), optional `users.updated_at` selection fallback + `_cosmetics_updated_at` timestamp tracking on `/shop/equip`, and responses keyed by BOTH `id` and `username` (including `id`, `username`, `avatar_decor_id`, `note_decor_id`, `banner_id`, `premium`, `updated_at`).
- **Universal Peer Resolution & 45s TTL Cache (`frontend/v27_orbs.js`)**:
  - Refactored `queueCosmetics(uids, unames)` and added `resolveKey(uid, uname)` / `lookupUid` / `lookupCos` across `applyCosmetics()` so 1-on-1 DM rows (`#v17-list` / `#chat-scroll`, supporting `conv.peer` and `conv.members`), active chat headers (`.conv-head`), incoming message bubbles (`.mrow` + `.m-share`), external profiles (`#v18-user`, `#v18-channel`, `#u-prof`, `#/u/:handle`), 24h notes tray (`#v23-tray` & `.v23-viewer`), Reels/Video creators, comments (`.cm`), and live chat (`.v26-msg`) resolve and queue peers whether only `user_id` or only `username` is known.
  - Added a `45s` (`COS_TTL`) expiry to `loka_v28_cos_<uid>` entries with background refresh on route/DOM scan, `visibilitychange`, `focus`, and 45s active-tab polling, and busted `loka_v28_catalog_v1` + incomplete cached catalogs (`< 873` items).
- **Cache Bump & Verification**:
  - Bumped `frontend/service-worker.js` `VERSION` to `"lokachat-v30-4"` and verified `frontend/v27_orbs.js` and `frontend/service-worker.js` with `node --check`.

## v30.5 (Hover/Engagement-Only Avatar Decors, 2-Bar Locker Sheet, Native High-Res Camera & Note Lyric Sync)
- **Freeze Avatar Decors by Default & Play Only on Engagement (`frontend/v27_orbs.js`, `frontend/v27_orbs.css`, `frontend/v25.js`, `frontend/v25.css`)**:
  - Added offscreen `<canvas>.toDataURL("image/png")` first-frame snapshot caching (`captureStaticSnap` / `staticSnapCache`) for APNG/WebP/GIF `<img>` decors and removed `autoplay`/`loop` from static `<video>` decors (`preload="metadata"` paused at `0.05s`).
  - Added `shouldAnimateAvatar()` + `syncDecorMode()` + delegated non-touch `pointerover`/`pointerout` hover tracking (`hoveredAvatars`) so Avatar Decors animate **only** on bubble/PFP hover in chat (reverting immediately on unhover), inside `openPfpCircle` (`.v25-pfp-circle > .avatar` with `data-uid`/`data-user`), inside Chat/Group Info drawers (`.drawer.info`, `.loka-info-drawer` with `.loka-mem-row` + `.loka-info-hero` nameplates), visible full Profile/Channel pages (`#v18-you`, `#v18-user`, `#v18-channel`, `#u-prof`, Edit Profile), and Shop/Locker preview stages.
  - Unblocked peer nameplates/banners in `applyBannerInto()` across `.conv-head`, `#v18-user`, and `#v18-channel` (injecting `.v18-banner` when needed) while keeping `45s` `COS_TTL` resolution for `user_id` and `username`.
- **Quick-Equip Locker Sheet From `2-Bars` (`=`) & Settings (`frontend/v27_orbs.js`, `frontend/v27_orbs.css`)**:
  - Added `Avatar Decor` and `Nameplate` quick-customize rows to DM `.drawer.info`, Group `.drawer.info.loka-info-drawer` Settings tab, and `#set-page` (`Settings and activity`), opening a no-`X` `.modal.sheet11` **Owned Locker Sheet** (`openLockerSheet`) with a live animated top preview stage, `None (Unequip)` (`slot: "avatar_decor" | "banner"`), 1-tap instant equip, and a `"Browse Shop"` pill.
- **High-Res Native Mobile Camera & 60fps Restyle (`frontend/v30_camera.js`, `frontend/v30_camera.css`)**:
  - Replaced detached WebGL viewfinder with an on-DOM `<video class="cam-video" playsinline webkit-playsinline muted autoplay>` (`object-fit: cover`, front-only `.mirror` when `facingMode === "user"`), requesting `{ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }, audio: isVideo }` with graceful fallback, hardware rear Torch `applyConstraints({ advanced: [{ torch }] })`, and 1-tap `Native Camera` (`capture="environment"`) fallback button.
  - Upgraded `Restyle` filters (`Original`, `Dusk`, `Warm light`, `Rim light`, `Dramatic`, `B&W`, `Lofi`, etc.) to 60fps GPU CSS filters + overlays synced identically into high-res canvas capture and `MediaRecorder` video output.
- **Note Song Lyric Alignment & Empty-Gap Collapse (`frontend/v23.js`, `frontend/v23.css`, `frontend/v25.css`, `backend/notes_engine.py`, `backend/models.py`)**:
  - Added repeated-refrain chorus block auto-detection (`detectChorusStartSec` / `~45s` chorus anchor + duration mismatch check) for 30s iTunes previews, `-5s/-1s/+1s/+5s/Auto` lyric-start nudge controls in `openComposer`, and JSONB-backed `note.lyric_offset_sec` & `dur` support without DB migration.
  - Collapsed empty `.v23-lyrics:empty`, `.v23-lyrics[hidden]`, `.v26a-lyr:empty`, `.v26a-lyr[hidden]`, and empty `.v254-cap` boxes (`display: none !important; min-height: 0; margin: 0; padding: 0`) so text-only and lyric-less notes sit flush above `"Reply to [username]"`.
- **Cache Bump & Verification**:
  - Set `frontend/service-worker.js` `VERSION` to `"lokachat-v30-5"` and ran `node --check` on all edited JS files.


## v31.4 (2026-12-10): single-line lyrics, new cosmetics sheet, sided call bubbles, AMOLED polish
Files touched: `frontend/v23.js`, `frontend/v25.js`, `frontend/v27_orbs.js`, `frontend/v27_orbs.css`, `frontend/v28_clean.css`.

1. **Note lyrics are single-line only** (`v23.js` `followLyrics`, `.v313-*` in `v28_clean.css`). There is a 38px grid stage, and only one `.v313-l` is in the DOM, apart from the outgoing line while it fades. On a line change the old line gets `.is-out` (fades, drifts up 10px, scales to 0.97 and blurs 2px over 300ms) and is removed. The new line gets `.is-in` and then `.is-active`, gliding up over 320ms. The `--lyric-pct` karaoke fill stays on the active line. `.is-prev` and `.is-next` are `display:none`.
   - lrclib matching is now strict on title, artist and duration within ±3s. The lyric cache key was bumped to `loka_v314_lrc`.
   - `detectChorusStartSec` looks for the first repeated refrain block between 28s and 75s (`CHORUS_LO`/`CHORUS_HI`). That becomes the default preview offset, because iTunes 30s previews start mid-song.
   - The composer's lyric sync row is now a small `-1s / +1s` pill (`.v31-lsync` / `.v31-nudge`) that replaces the -5/-0.5/+0.5/+5/Auto buttons.
2. **Avatar Decor / Nameplate sheet redesigned** (`v27_orbs.js` `openLockerSheet`, `.v31-lk-*` in `v27_orbs.css`). The sheet is `.modal.sheet11.v31-locker` on a #0F0F0F background with no X. It has:
   - a sticky #18181B preview card: a 76px PFP with the live animated decor, or a chat-row nameplate preview showing PFP, name and status
   - an `Avatar Decors | Nameplates` segmented control and All / Free / Premium chips
   - a 3-column grid of 1:1 decor tiles (#1A1A1E, 16px radius) or a 1-column list of 64px nameplate banners, with a crown on premium items and a "None" slash tile first
   - a sticky bottom pill that reads Equip, Equipped (muted) or Unlock with Premium

   Tapping a tile now only previews it; the bottom pill commits the choice. The old sheet is kept as the unused `openLockerSheetLegacy`.
3. **Call events are normal sided chat bubbles** (`v25.js` `dressCalls`, called from `tidyChat`; `.v31-call*` in `v28_clean.css`). Call-log rows in `#msgs` are detected by markup (a class containing "call", `data-call`, or `data-kind="call"`) plus text. The original row is hidden (`data-v31-call="src"`) and a `.mrow.v31-call-row` bubble is inserted after it. That bubble sits on the right (`.mine`) if I placed the call and on the left if they called me. It has a #1A1C22 background, a neutral 1px border, a 36px icon circle (coral #F87171 for missed), a title of "Missed voice call" or "Voice call", a subtitle of "Tap to call back" or the call duration, and a timestamp. Tapping it clicks the header call button.
   - Direction is inferred from `.mine`, `data-dir`/`data-direction`, `data-uid`, `data-from` or `data-caller`, or the row text. If the original renderer adds a clear `data-dir="out|in"` attribute, detection becomes exact.
4. **AMOLED polish and spring motion** (end of `v28_clean.css`). The app, feed, sheets, drawers, header and composer use #0F0F0F, and the video and reel stages use #000. Pills and cards are borderless #1A1A1A / #272727, and active chips are white with #0F0F0F text. `--v31-spring: cubic-bezier(0.32,0.72,0,1)` is used for sheet entry (the `translate` property), drawer/sheet/tab transitions and the inline swipe-close curves in v23, v25 and v27. Button presses use `scale: 0.97` (the independent property, so existing transforms are not overwritten).

## v31.7 (True Edge-to-Edge Watch Stage, Flush Bottom Scrubber, Unified Miniplayer & Channel/Group Cosmetics Persistence)
- **Full-Screen Edge-to-Edge Watch Stage & Flush Red Scrubber (`frontend/index.html`, `frontend/v28_clean.css`)**:
  - Updated `frontend/index.html` viewport meta to `width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover`.
  - Removed mobile `#main` / `#view` / `.w-stage` side gaps on `#/watch` and hid `#bottomnav` on `#/watch` so `.w-stage` and `.vplayer` span `100%` edge-to-edge (`left: 0; right: 0; width: 100%; margin: 0; border-radius: 0;`) while `#bottomnav` reappears on Home when minimized.
  - Ordered inline `.vp-row` (`vp-time` pill + fullscreen circle) above `.vp-seek` and anchored `.vp-seek` (`#FF0033`) and `.p1-bar0 b` (`#FF0033`) flush at `bottom: 0`.
- **YouTube Watch Action Row & Single Flat Comments Card (`frontend/page1.js`, `frontend/watch.js`, `frontend/page1.css`, `frontend/v25.css`, `frontend/v28_clean.css`)**:
  - Creator row displays circular `36px` PFP + solid white `#FFFFFF` `"Subscribe"` pill (`#272727` `"Subscribed"` pill when subscribed) on the left and 5 bare borderless vector SVG icons (`Like`, `Dislike`, `Share`, `AI Sparkle`, `...` More) on the right (`margin-left: auto`, zero pill backgrounds/labels; `Download`, `Save`, `Promote`, `Report`, `Delete` inside `...`).
  - Removed `.p1-cprev::before` / `::after` stacked lips and `.w-card` outer wrapper on `#w-comments`, rendering a single flat `#212121` rounded rectangle (`border-radius: 12px; border: 0;`), and restored the Comments sheet `[data-bs="close"]` `X` button.
- **Unified 60fps Miniplayer & Lockstep `#bottomnav` Sync (`frontend/watch.js`, `frontend/page1.js`, `frontend/v12.js`, `frontend/v21.js`, `frontend/page1.css`, `frontend/v28_clean.css`)**:
  - Marked player root with `data-v31-mini="1"` and unified all positioning via `translate3d(x, y, 0)` in `watch.js`, removing duplicate/conflicting `left`/`top` & tuck listeners in `page1.js`, `v12.js`, `v21.js`, and `page1.css`.
  - Floating miniplayer rests in the bottom-right corner above `#bottomnav`, tucks ONLY when intentionally dragged past left/right edges at the dragged `Y` coordinate, untucks cleanly on tap at that `Y`, and glides in lockstep (`240ms cubic-bezier(0.32, 0.72, 0, 1)`) with `#bottomnav` via `MutationObserver` on `document.body`.
- **Channel & Group Avatar Decor / Nameplate Equipping End-to-End (`backend/v27_orbs_engine.py`, `backend/v25_engine.py`, `backend/main.py`, `backend/migrations/v32_chat_cosmetics.sql`, `frontend/v27_orbs.js`)**:
  - Added optional `chat_id` support + admin/owner authorization to `POST /v27/shop/equip` in `v27_orbs_engine.py`, persisting `avatar_decor_id` and `banner_id` safely to both `conversations.settings` JSONB and direct columns (`v32_chat_cosmetics.sql`) without failing if direct columns are absent.
  - Returned `avatar_decor_id` and `banner_id` across `GET /chats` (`main.py`), `GET /v25/channels/meta`, and `PATCH/PUT /v25/channels/{id}/settings` (`v25_engine.py`).
  - Fixed `injectMenuCustomizeRows()` in `v27_orbs.js` to attach `data-chat-id` and `data-v27-chat-label` on Group Settings rows, routed Group/Channel equip in `openLockerSheet()` through `POST /v27/shop/equip` with `{ chat_id: target.id }`, and immediately synced `loka_v28_chat_cos_<chatId>`, `App.channelMeta`, `ST.chatNp`, `applyCosmetics()`, and chat row/hero rendering.

## v32.0 (Dark-OLED Settings Hub, Saved, Archive, Activity, Get Loka Premium, Playlist/Downloads & Camera Polish)
- **v32 Screens & Instant Navigation (`frontend/v32_screens.js`, `frontend/v32_screens.css`)**:
  - Loaded last in `frontend/index.html` (`v32_screens.css` after `admin.css`, `v32_screens.js` after `admin.js`), styling `#000000`/`#0F0F0F` dark-OLED views with hidden scrollbars, rounded vector SVG sizing, and zero horizontal overflow.
  - **Settings & Activity hub (`App.routes.settings`, `#v32-set`)**: Search pill live filter, Morvex `Accounts Center` (`/settings/accounts` + `/settings/connected`), `Saved` (`/settings/saved`: collections mosaic + `New collection` sheet + `All`/`Collections`/`Reels`/`Posts` 3-col grid), `Archive` (`/settings/archive`: `Grid`/`Highlights`/`Calendar`/`Map` + highlight creator), `Your activity` (`/settings/activity/...`: likes, posts, reels, recent searches), `Notifications`, `Time management` (7-day device usage bar chart, daily limit, sleep mode), privacy/interaction/app/media subpages, `Blocked` (`/blocks`), `Hidden Words`, and `Advanced settings` preserving legacy `App.routes["settings-classic"]`. Hooked `more-saved`, `v17-saved`, and `/saved` to route to `/settings/saved`.
  - **Get Loka Premium (`App.routes.premium`, `#v32-prem`)**: Hero CTA, plan radio cards (`Individual` ₹149, `Family` ₹299, `Two-person` ₹199, `Premium Lite` ₹89 — preview only, no payment taken), horizontal feature cards, Free/Lite/Premium comparison table, and FAQ accordion; wired `App.openPremium` and `App.actions["v18-premium"]` to `/premium`.
  - **Playlist & Downloads (`App.routes.lib`, `#v32-lib`)**: Blurred backdrop header, cover art, `Play all` / add videos / download-all actions, sort sheet (`Manual`/`Newest`/`Most viewed`), `All`/`Videos`/`Reels` filter chips, and `Downloads` (`/lib/downloads`) with device download removal and recommended picks.
  - **Instant Nav & SWR**: `pointerdown` hash routing on `#bottomnav` / `#rail`, `localStorage` SWR (`loka_v32_cache:<uid>`), and idle prefetch (`requestIdleCallback`).
- **Camera Capture Modes & Tools (`frontend/v30_camera.js`)**:
  - Expanded capture modes to `POST | STORY | INSTANTS | REEL | LIVE`, added Create mode font switcher (`Modern`, `Serif`, `Mono`, `Script`, `Round`), draggable Create text box with bin removal, Reel-only tools (`Music`, `Green Screen`, `15s/30s/60s/90s` length, scrolling `Teleprompter`), and `alwaysFront` / `toolsSide` / `lastFacing` settings.
- **Smooth Nav & View Transitions + Service Worker (`frontend/v28_clean.css`, `frontend/index.html`, `frontend/service-worker.js`)**:
  - Added `220ms cubic-bezier(0.32, 0.72, 0, 1)` pane entry and `#rail` / `#bottomnav` transitions in `v28_clean.css` (disabled under `prefers-reduced-motion` and `body.v32-reduce`).
  - Added `"v32_screens.css"` and `"v32_screens.js"` to `SHELL` in `frontend/service-worker.js` and bumped `VERSION` to `"lokachat-v32-0"`. Verified `v30_camera.js`, `v32_screens.js`, and `service-worker.js` with `node --check`.

## v32.1 (2026-12-16): Aurora rebrand + Cosmic Aurora palette
- User-facing name is **Aurora** (`Aurora Premium`, `Aurora AI`). Internal names stay: `LokaApi`/`LokaBus`/`LokaMedia`, `loka_*` keys, routes/tables, SW prefix `lokachat-`, splash JSON filenames.
- Wordmark is `<span class="w-au">Aurora</span>` (`index.html`); no icon in `#topbar`.
- Palette (supersedes all earlier palettes), 61.8/23.6/9.0/5.6: canvas `#0D0C18`/`#151326`; cards `#1B1930`, slate `#285A72`; turquoise `#19B9A8`/`#49D9C5` (CTAs, toggles, active tabs); violet `#7965E8`/`#C17BEA` (badges, LIVE, rings). Tokens in `style.css :root`; override block at the end of `v28_clean.css`. Scrubbers stay `#FF0033`.
- Default chat wallpaper: `Aurora Light` (`v25.css`, `v28_clean.css`; picker label in `v11.js`).
- The Lottie splash has "LokaChat" drawn as shapes, so CSS hides it and shows the static wordmark. Delete the `.sp-lottie` overrides once new Lottie files are exported.
- SW `VERSION` = `lokachat-v32-1`.

## v32.2 (2026-12-16): True Blue Aurora palette + Aurora Sky default wallpaper + wordmark polish
- Palette (supersedes v32.1 Cosmic Aurora, zero green/mint), strict Golden Ratio 61.8% / 23.6% / 9.0% / 5.6% in `style.css :root`, override block at the bottom of `v28_clean.css`, plus `v25.css`, `v27_orbs.css`, and `v32_screens.css`:
  - 61.8% Canvas: `--bg-oled: #090C14`, `--bg-cosmic: #0E1422` (headers, bottom nav, main containers).
  - 23.6% Structure: `--surface-card: #151E30`, `--surface-slate: #1E2D45`, `--text-primary: #F8FAFC`, `--text-muted: #94A3B8`, `--border-hairline: rgba(148, 163, 184, 0.12)`.
  - 9.0% Primary Brand Accent: `--brand-blue: #0EA5E9`, `--brand-ice: #38BDF8` — strictly on primary CTAs (`linear-gradient(135deg, #38BDF8 0%, #0284C7 100%)`), active toggles, and active nav/tab indicators.
  - 5.6% Focal Spark Accent: `--accent-violet: #7C5CFF`, `--accent-starlight: #60A5FA` — strictly on unread/notification badges, `LIVE` pills, and active story/channel rings (`linear-gradient(135deg, #38BDF8 0%, #0EA5E9 55%, #7C5CFF 100%)`).
  - Utility/settings/chat icons stay crisp `#FFFFFF` or `#94A3B8`; chat bubbles stay flat (`box-shadow: none !important`, sent default `#1E2D45`, received `#151E30`); video progress bars stay classic red (`#FF0033`).
- Default chat wallpaper (`v25.css`, `v28_clean.css`, `v11.js`): `.wall-aurora` / default `.conv` renders `assets/aurora-wallpaper.jpg` (`cover`, `center`) with a dark readability scrim (`rgba(9, 12, 20, 0.56)` -> `0.72`) over `#090C14`, while custom user photo wallpapers remain untouched. Picker label in `v11.js` is `Aurora Sky (Default)`.
- Wordmark (`v28_clean.css`): `'Plus Jakarta Sans', 'Inter', -apple-system, sans-serif`, `700`, `-0.02em`, `21px` in `#topbar` (`34px` on `#splash`/`#auth`/`#setup`), icy-white sheen (`#FFFFFF 38%` -> `#BAE6FD 100%`) + `drop-shadow(0 0 12px rgba(56, 189, 248, 0.22))`; no extra logo icon on mobile Home `#topbar`.
- PWA & SW: `manifest.json` (`"theme_color": "#0E1422"`, `"background_color": "#090C14"`), `index.html` `<meta name="theme-color" content="#0E1422">`, `service-worker.js` caches `"assets/aurora-wallpaper.jpg"` with `VERSION = "lokachat-v32-2"`.

## v32.3 (2026-12-16): Aurora Gradient Polish, Chat/Camera Swipe Lock, Discord Presence, Option Dedup, Normal Call Bubbles, Miniplayer Offset & Premium GIF PFPs
- **Aurora Gradient Palette (`frontend/style.css`, `frontend/v28_clean.css`, `frontend/v32_screens.css`)**: Added `--aurora-grad: linear-gradient(125deg, #2EE6A6 0%, #14C8D8 16%, #0EA5E9 45%, #2563EB 82%, #6D28D9 100%);` (12%–15% aurora-green tip melting into electric/arctic blue and violet) and aliased `--loka-grad-aurora`, `--brand-gradient`, and `--aurora-ring` to it. Applied `var(--aurora-grad)` with crisp `#FFFFFF` ink on primary CTAs and `.subtabs .ind`, refined `.wordmark .w-au` with a leading aurora-green shimmer into ice-blue/white, while keeping the `#090C14`/`#0E1422` dark canvas, white utility icons, and `assets/aurora-wallpaper.jpg` wallpaper untouched.
- **Chat Height, Vertical Scroll & Strict Swipes + Camera Lock (`frontend/v28_clean.css`, `frontend/v6.js`, `frontend/v30_camera.js`)**:
  - Set `body[data-route="messages"]:not(.in-chat)` `#view` and `.chat-wrap` on mobile to stretch full height down to `#bottomnav` (`calc(100dvh - var(--nav-h) - env(safe-area-inset-bottom, 0px))`) and `#v17-list, #chat-scroll` to scroll smoothly with `overflow-y: auto; -webkit-overflow-scrolling: touch; touch-action: pan-y`.
  - Removed `"stories"` from `SUBS.messages` and Home right-swipe `openCamera` from `v6.js`; wired `#/messages` swipes strictly between Messages and Channels (`dx > 0` / right swipe on Messages -> Channels; `dx < 0` / left swipe on Channels -> Messages).
  - Locked `v30_camera.js` swipe-to-camera behind `canSwipeCamera()` so it is blocked during any video/Reel playback, active miniplayer (`.vplayer.mini`, `.vplayer.v9-float`), `#/messages`, Channels, Watch, Reels, or any open modal/drawer/sheet, triggering strictly on idle `#/home` with a deliberate left-edge swipe (`clientX < 28`, `dx > 75`, `Math.abs(dy) < 30`).
- **Discord-Style Presence Badges (`frontend/chat.js`, `frontend/v25.js`, `frontend/v25.css`, `frontend/v28_clean.css`)**: Replaced legacy status dots and CSS masks with `13px x 13px` bottom-right inline SVGs framed by a `2.5px` `#090C14` cutout ring (`#23A55A` online circle, `#F23F43` DND circle with dark horizontal minus bar, `#80848E` crescent moon offline SVG), with `:empty::after` fallback for static badges.
- **Deduplicated Drawer, Options & Settings Rows (`frontend/chat.js`, `frontend/v25.js`, `frontend/v22.js`, `frontend/v11.js`, `frontend/v12.js`, `frontend/admin.js`, `frontend/v32_screens.js`)**: Removed the redundant `Options` pill in Group and Channel `.loka-info-drawer` drawers and redirected any non-DM `ci-options` call to `.loka-info-drawer` so `.v25-opt-sheet` never duplicates group/channel settings; removed legacy `v22.js` `ci-options`/`.opt11` and `chat.js` dead stubs; deduplicated overlapping Privacy, Do Not Disturb, and Encryption rows between `v11.js`, `v12.js`, `v25.js`, `admin.js`, and `v32_screens.js` (wiring `v32_screens.js` Messages Focus Do Not Disturb toggle to `/users/me` `presence_mode`).
- **Standard Chat Bubbles for Call Logs (`frontend/v22.js`, `frontend/chat.js`, `frontend/v25.js`, `frontend/v28_clean.css`)**: Updated `paintCallCards()`, `chat.js` `msgHtml` (`k === "call"`), and `dressCalls()` to render call logs with normal `.mrow [mine] > .m-unit > .bubble` markup and timestamp (`Audio call`/`Video call` on outgoing right side, `Missed audio call`/`Missed video call` or `Audio call`/`Video call` with small phone/missed SVG on incoming left side), eliminating `.v31-callb` dark card overrides and fixing `v25.js` orphan cleanup so it never strips `v22.js` `[data-callcard]` bubbles.
- **Miniplayer Dynamic Bottom Offset (`frontend/watch.js`, `frontend/v28_clean.css`)**: Added `navLayout()` observing `#bottomnav` visibility, `chrome-hidden`, `in-chat`, `v32-mini-home`, bounding rect, and CSS transitions so `.vplayer.mini` rests `10px` above a visible `#bottomnav` and glides to `12px` from the bottom edge when `#bottomnav` is hidden.
- **Animated GIF Avatars for Aurora Premium (`frontend/core.js`, `frontend/v18.js`, `frontend/v25.js`, `frontend/you.js`, `frontend/v28_clean.css`, `backend/main.py`, `backend/v25_engine.py`)**: Added `App.isPremium()`, `App.isGifFile()`, `App.promptPremiumGif()` (`"Animated GIF avatars require Aurora Premium"` toast with 1-tap `Get Premium` action), and `App.prepareAvatarUpload()` bypassing static `<canvas>` JPEG cropping for `.gif` files when premium (`image/gif` upload preserved). Returned `is_premium` in `me_shape` and enforced `.gif` premium checks on `PATCH /users/me` and `PUT /v25/channels/{cid}/avatar`.
- **Service Worker**: Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v32-3"`.

## v32.4 (2026-12-16): Chat Open Fix, Natural Swipes, Pure Black Bars, GIF/Photo PFP Picker, 10px Presence & Home Topbar Scroll Lock
- **Mobile Chat Conversation Open Fix (`frontend/v28_clean.css`)**: Fixed `[data-pane="messages"] .chat-list` overriding `.chat-wrap.has-conv .chat-list { display: none; }` with `display: flex !important;`, ensuring `.chat-list` hides and `.conv` expands cleanly to full-screen on mobile for DMs, Groups, and Channels while preserving the desktop two-column grid.
- **Natural Chat Swipes & Home Camera Swipe Over Previews (`frontend/v6.js`, `frontend/v25.js`, `frontend/v30_camera.js`)**:
  - Corrected `#/messages` swipe directions in `v6.js` so **swipe left** (`dir > 0`) on Messages switches to Channels and **swipe right** (`dir < 0`) on Channels switches back to Messages (with zero Story-opening swipes inside Chats, and `v25.js` FAB sync on programmatic `msg-tab`).
  - Updated `v30_camera.js` `canSwipeCamera()` and `touchstart`/`touchend` (`startX < 36`, `dx > 70`) so left-edge right-swiping on `#/home` opens the Camera even over muted auto-playing/hover-playing Home feed previews, while still blocking inside `#/messages`, Channels, `#/watch`, `#/reels`, active miniplayer/scrubber drags, or open modals/sheets.
- **Pure Black Top/Bottom Bars & Aurora Wordmark (`frontend/style.css`, `frontend/v28_clean.css`)**: Set `#topbar`, `#bottomnav`, `.sticky-tabs`, and base app canvas to pure solid `#000000 !important` (zero navy/grey tint) and styled `.wordmark .w-au` with the Aurora brand gradient (`linear-gradient(125deg, #2EE6A6 0%, #14C8D8 16%, #0EA5E9 45%, #2563EB 82%, #6D28D9 100%)`, no extra icon in front of `Aurora` on `#topbar`).
- **2-Tab Profile & Channel Picture Picker (`frontend/v18.js`, `frontend/v25.js`, `frontend/v28_clean.css`)**: Added `App.openAvatarPicker()` (`.modal.sheet11.v18-pfp-sheet`, no `X` button) with **GIFs** (live Giphy search/trending grid using `LOKA_CONFIG.GIPHY_KEY`; Aurora Premium users upload animated GIF avatars directly, non-Premium users get `"Animated GIF avatars require Aurora Premium"` + 1-tap `Get Premium` button) and **Photos** (`"Browse from photos"` + `"Take a photo"` opening `App.cropImage` 1:1 cropper).
- **10px Presence Badges & Dull Cool Grey Offline Moon (`frontend/chat.js`, `frontend/v25.js`, `frontend/v25.css`, `frontend/v28_clean.css`, `frontend/admin.css`)**: Shrunk `.presence-dot` to `10px x 10px` with a `1.8px` `#000000` cutout ring and updated the offline crescent moon across inline SVGs and `:empty::after` fallbacks (removing `admin.css`'s `#ffc247` override) to `#787C85`.
- **Home Topbar Scroll Lock & Bigger Story Rings (`frontend/views.js`, `frontend/v25.js`, `frontend/v25.css`, `frontend/v28_clean.css`)**: Switched `#app/#main/#view` horizontal overflow to `clip` so `.sticky-tabs` (`Home | Follow | Live | More`) stays pinned cleanly at `top: 0`, and added `body.home-topbar-hidden` (`syncHomeChrome`) to hide `#topbar` on downward scroll and keep it hidden on upward mid-feed scroll until `scrollTop <= 10`. Enlarged Home `#story-bar` rings (`74px` avatar + `3px` solid `#000000` gap + `3px` Aurora gradient ring).
- **Service Worker**: Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v32-4"`.

## v32.5 (2026-12-16): Syne Wordmark, Admin Auto-Premium, GIF Pagination, Home Stories Tray & Camera Swipe Fix
- **Custom-Typography `Aurora` Wordmark (`frontend/index.html`, `frontend/style.css`, `frontend/v28_clean.css`)**: Loaded Google Font `'Syne'` (`700;800`) and styled `#topbar .wordmark` / `.w-au` at `font-size: 27px; font-weight: 800; letter-spacing: -0.03em; line-height: 1;` in pure crisp `#FFFFFF` without changing its `#topbar` position or adding a mobile front icon.
- **Automatic Admin `Aurora Premium` Access (`backend/main.py`, `backend/v27_orbs_engine.py`, `backend/v31_media_engine.py`, `frontend/core.js`, `frontend/v27_orbs.js`, `frontend/v32_screens.js`, `frontend/watch.js`)**: Treated `is_admin == True`, `role in ("admin", "owner")`, and `ADMIN_USER_IDS` accounts as `is_premium = True` / `is_platform_premium = True` automatically across backend auth/cosmetics/AI/media checks and frontend `App.isAdmin` / `App.isPremium` / `v27_orbs.js` (`isPremiumActive`) so admins unlock all 873 Avatar Decors & Nameplates, animated GIF PFPs, ad-free viewing, and Premium AI features with zero paywall blocks.
- **GIF `"Show more"` Pagination (`frontend/v18.js`, `frontend/v28_clean.css`)**: Tracked Giphy `offset` / `total_count` pagination in `App.openAvatarPicker` and rendered a full-width `Show more` pill button (`background: #22252E; color: #FFFFFF; border-radius: 12px;`) at the bottom of `.v18-pfp-grid` to append subsequent GIF batches seamlessly.
- **Home Stories Tray Upgrade (`frontend/views.js`, `frontend/v28_clean.css`, `frontend/v27_orbs.js`)**: Enlarged Home `#story-bar` PFPs to `76px x 76px` inside `84px x 84px` outer rings (`3px` `#000000` gap for active Aurora rings, `1.5px solid #3A3A3E` border + softened brightness for watched stories, truncated `@username` labels) and enforced strict 3-part ordering: (1) Your Story + Unwatched Stories, (2) Suggested Accounts from `/people/suggested` with a bottom-center `+👤` follow badge (`story-follow`) that follows immediately, and (3) Already Watched Stories sorted to the far right end.
- **Home Swipe-Right-to-Camera Fix (`frontend/v30_camera.js`)**: Ignored muted/inline feed preview `<video>` elements and idle docked miniplayers on `#/home`, allowing left-to-right swipe (`dx > 65px`, `Math.abs(dx) > Math.abs(dy) * 1.4`) anywhere on `#/home` (excluding horizontal scroll strips like Stories/Reels shelf, active miniplayer drags, inputs, and open modals/sheets) while keeping camera swipe disabled on `#/messages`, `#/watch`, and `#/reels`.
- **Service Worker**: Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v32-5"`.

## v32.6 (2026-12-16): Google Auth 500 Fix, Asset Icon Cleanup, Pure White Wordmark & Instagram-Style OLED Auth Screen
- **Google OAuth `500` Fix (`backend/main.py`)**: Imported missing `Any` in `typing` (`_parse_dt_utc(val: Any)` caused module-level `NameError` in `v32.5`) and hardened `is_admin_user`, `is_premium_user`, `pub`, `me_shape`, `google_login`, `google_create`, and `@app.post("/auth/google")` with `isinstance` / safe `.get()` lookups, `try / except` guards around optional DB columns, and `log.exception(...)` logging.
- **Broken Logo Asset Replacement (`frontend/index.html`, `frontend/auth.js`, `frontend/service-worker.js`)**: Replaced `assets/logo-mark.png` (an SVG XML file misnamed `.png`) across favicon, `#splash`, `#setup`, `#auth`, and `SHELL` with verified `assets/icon-192.png`, adding `onerror="this.style.display='none'"` on brand `<img>` elements.
- **Pure Crisp White `#FFFFFF` `Aurora` Wordmark (`frontend/v28_clean.css`)**: Updated `.wordmark` and `.wordmark .w-au` to pure `#FFFFFF` across `#topbar`, `#splash`, `#setup`, and `#auth` while retaining the `Syne` display typography (`27px` on `#topbar` with no front icon; `clamp(34px, 8.5vw, 42px)` on hero/splash screens).
- **Instagram-Style Pure `#000000` Auth Screen (`frontend/auth.js`, `frontend/index.html`, `frontend/v28_clean.css`)**: Replaced the `#151E30` boxed `.auth-card` with a full-screen `#000000` layout featuring a centered `64px x 64px` rounded `assets/icon-192.png` stacked above the white `Aurora` wordmark, `#121418` rounded (`12px`) `48px`-tall inputs (`"Username, email or mobile"` / `"Password"`), `48px` pill **Log in** / **Create account** primary CTA, `OR` divider + **Continue with Google** pill, compact borderless saved-account quick-continue pill, and bottom-anchored `"Don't have an account? Sign up"` / `"Already have an account? Log in"` switcher above `"from MORVEX"`.
- **Service Worker**: Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v32-6"`.

## v32.7 (2026-12-16): Session-Stable Feeds/Chats, Instagram Pull-to-Refresh, GIF PFP Cropper & Static Freeze, UI Polish
- **Session-Stable Feeds & Chats (`frontend/core.js`, `frontend/app.js`, `frontend/views.js`, `frontend/v10.js`, `frontend/watch.js`, `frontend/chat.js`, `frontend/v12.js`, `frontend/v23.js`)**:
  - Updated `App.swr` (`sessionFetched` tracker + `App.resetSessionCaches`) so Home (`#/home`), Clips/Reels, Stories, Suggested accounts, Chats (`#/messages`), and Notes (`#v23-tray`) load **once** per session (cache + initial fetch) and remain stable across tab switches and navigation without background polling (`v23.js` 60s notes `setInterval` removed, `app.js` `onPost` no longer drops `feed:recommended` / `feed:clips`, `views.js` skips redundant DOM wipes when `#feed` already holds rendered tab state).
  - Exposed explicit `App.pullRefreshHome()`, `App.pullRefreshChats()`, and `App.pullRefreshReels()` handlers so only pull-to-refresh (or explicit user actions) refreshes those views.
- **Smooth Instagram Pull-to-Refresh & In-Flow Chat Older-Messages Spinner (`frontend/v25.js`, `frontend/chat.js`, `frontend/v21.js`, `frontend/v28_clean.css`)**:
  - Added rubber-band touch pull-to-refresh in `v25.js` with `280ms cubic-bezier(0.32, 0.72, 0, 1)` spring-back and a white circular `.loka-ptr-spin` indicator with zero overlap: `#/home` translates `#feed` down below `.sticky-tabs`; `#/messages` shifts `#v23-tray` + tabs/chat list down below `.chat-search`; `#/reels` lowers `#reels` below `.v15-top .v15-bar` revealing `.loka-ptr-pill`.
  - Removed `v21.js`'s floating `.v21-older` spinner and rendered `.loka-older-row` (`padding: 12px 0; display: flex; justify-content: center;`) inside `#msgs` above the oldest message in `chat.js` `loadOlder`.
- **Smooth Fade-In Media Transitions (`frontend/v25.js`, `frontend/v28_clean.css`)**: Added `180ms ease-out` opacity fade-in (`lokaFadeIn` keyframes + `armMediaFade`) for newly rendered feed cards, thumbnails, and posterless feed/reel videos.
- **GIF PFP 1:1 Circular Cropper, Perfect Circles & Static Freeze (`frontend/core.js`, `frontend/v25.js`, `frontend/v27_orbs.js`, `frontend/v28_clean.css`)**:
  - Added `openCircleCropper` + `App.cropGif(file)` in `v25.js` (using `ImageDecoder` when available with a pure-JS GIF89a binary parser fallback plus adaptive 255-color median-cut & LZW animated GIF89a encoder) wired into `App.prepareAvatarUpload` (`core.js`) and `setChatPicture` (`v25.js`) so selecting a `.gif` opens a 1:1 pan/zoom circular preview before upload.
  - Enforced `aspect-ratio: 1 / 1 !important; border-radius: 50% !important; object-fit: cover !important; flex-shrink: 0 !important;` on circular `.avatar` and PFP `<img>` elements app-wide (excluding `.v27-decor-img` / `.v27-av-svg`).
  - Added `applyGifPfpFreeze` + `shouldAnimateGifPfp` in `v27_orbs.js` to render `.gif` PFPs as frozen first-frame PNG canvases on `#bottomnav`, `#v23-tray`, `#story-bar`, `#feed`, `#reels`, and lists, while playing live animated GIFs only on Profile pages (`#v18-you`, `#v18-user`, `#v18-channel`), PFP tap previews (`.v25-pfp`), Chat Info (`.drawer.info`), or hover.
- **Header, Stories, Home Ad Slot, Chat Header, Search & `#/you` Chips (`frontend/v28_clean.css`, `frontend/v32_screens.css`, `frontend/v18.js`, `frontend/page1.js`, `frontend/chat.js`)**:
  - Scaled `#topbar` white `Aurora` wordmark to `font-size: 22px`, tightened `#story-bar` gap to `10px`, ensured `#v28-ad-slot` / `.v28-ad-slot` and Home `.p1-ad` / `.x-ad` cards render visibly when populated, and stripped `"Active now"` / `"Offline"` / `"Last seen ..."` status text from `.conv-head` in `chat.js` while keeping PFP presence badges.
  - Neutralized Search inputs across Chats, Settings, and History (`#1C1E24`, `1px solid rgba(255,255,255,0.07)`, no shadow), styled `#/you` Library chips neutral `#22242A` unselected / `#FFFFFF` + `#000000` active & pressed (with `aria-selected`), and aligned the `Recents` chevron vertically (`inline-flex`, centered SVG).
- **Service Worker & Verification**: Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v32-7"`.

## v33.0 (2026-12-17): Expandable Gallery Picker, Full WhatsApp Sticker/GIF Drawer & Voice Note Recording Bar
- **Expandable Attachment Sheet -> Full-Screen `Recents v` Gallery Picker (`frontend/v25.js`, `frontend/chat.js`, `frontend/v28_clean.css`)**:
  - Updated `v25.js` `wire()` to support upward swipe expansion (`is-expanded`, `loka-sheet-expand` event, `_setExpanded`) and downward collapse back to half-sheet on `.loka-att-modal`.
  - Half-sheet renders the 4x2 rounded icon grid (`Gallery`, `Camera`, `Location`, `Contact` / `Document`, `Poll`, `Event`, `AI Images`) with the 4-column `Recents` media grid peeking underneath; dragging up (or tapping `Gallery`/`See all`) expands to full screen with `X`, **`Recents v`** folder filter dropdown (`Recents`, `Camera`, `Videos`, `See more`), **`HD`** quality toggle, 4-column grid with video duration & `GIF` badges, floating multi-select FAB, and bottom caption/send bar.
- **Full WhatsApp Sticker & GIF Drawer (`frontend/v31_uploader.js`, `frontend/chat.js`, `frontend/v28_clean.css`)** — **100% free, zero Premium paywall**:
  - Top bar: Search icon (`🔍`) on left, `[ Emoji | GIF | Sticker ]` segmented pill in center, **`Manage`** on right; mood filter chips (`Hi`, `Haha`, `Love`, `Sad`, `Wow`) directly under the top bar.
  - 5-column grid starts with **`+ Create sticker`**, followed by Recent stickers and labeled pack sections (`Loka Stickers`, installed packs), paired with the bottom horizontal pack bar (`Recent` clock, `Starred` star, installed pack icons, and `+` browse button). Long-press stars/unstars stickers.
  - **`+` Sticker Browser (`All` | `Your stickers`)**: Full-screen `Stickers` page (`All` with pack title + 5 preview thumbnails + circular `+` install button; `Your stickers` with trash delete icon + `=` drag-to-reorder handle persisted in `localStorage`).
  - **`Manage` Edit Mode**: Switches the grid to `Edit` mode (`X Edit`, circular checkboxes on every sticker, `+` *Add to sticker pack* sheet with `+ New`, and trash delete).
  - **Full-Screen Search (`🔍`)**: Full-screen `<- Find new stickers` / `<- Search GIFs` view with `[ GIF | Sticker ]` switcher, mood chips, `My stickers`, `Recent`, and `Trending` grids.
- **Clean Voice Note Recording Bar (`frontend/chat.js`, `frontend/v25.css`)**:
  - Replaces `#composer` while recording with `#wa-rec-bar`: live `0:00` timer on left, **Delete** trash icon, centered **`Pause` / `Resume`** pill button (`MediaRecorder.pause/resume`), and circular **Send** button on right.
- **Service Worker & Verification**: Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v33-0"` and verified edited JS files with `node --check`.

## v33.1 (2026-12-17): KLIPY API Proxy, Clean WhatsApp Bubbles (Zero Ticks), 2x2 Home Reels, Note Lyrics Fix & Persistent Tab Cache
- **KLIPY API Proxy & Environment Setup (`backend/v31_media_engine.py`, `backend/.env.example`, `backend/.env`)**:
  - Added `KLIPY_API_KEY=` placeholder to `backend/.env.example` (and `backend/.env`) while keeping existing Stipop + `Loka Stickers` pack endpoints intact.
  - Added KLIPY proxy routes under `https://api.klipy.com/api/v1/{KLIPY_API_KEY}` passing `customer_id`, `page`, `per_page=24`, and `content_filter=medium` for both GIFs (`/klipy/gifs/{trending,search,categories,recent,share/{slug}}`) and Stickers (`/klipy/stickers/{trending,search,categories,recent,share/{slug}}`), returning fast `sm`/`xs` preview URLs alongside full-quality `md`/`hd` send URLs and `has_audio`/`mp4_url`.
- **Upgraded Sticker & GIF Picker + Smooth Gestures (`frontend/v31_uploader.js`, `frontend/chat.js`, `frontend/v25.js`, `frontend/v28_clean.css`)**:
  - Kept **Stickers (Packs)** (Stipop + `Loka Stickers`) intact alongside KLIPY **Stickers** (transparent cutouts, no boxes) and KLIPY **GIFs** (`350ms` debounced search, category pills, infinite scroll `page`, lazy `sm`/`xs` previews, `md`/`hd` sends + `/share/{slug}` tracking, subtle `"Powered by KLIPY"` attribution).
  - Fixed the giant sticker SVG icon inside `.wa-srch-seg` / `#picker .pk-seg` (`20px x 20px`) and switched mood filter chips to clean emojis (`👋 Hi`, `😂 Haha`, `❤️ Love`, `😢 Sad`, `😮 Wow`), excluding `.pk-mood-chip`/`.pk-mood-emo` from `v25.js` emoji scrubbing.
  - Added GPU `translate3d` swipe-down-to-close on `#picker` (`260ms cubic-bezier(0.32, 0.72, 0, 1)`) and smoothed `.loka-att-modal` expand/collapse/close transitions in `v25.js`.
- **WhatsApp Chat Bubbles, Media Badges & Subtle Seasonal Particles (`frontend/chat.js`, `frontend/v25.js`, `frontend/v28_clean.css`)**:
  - Removed all single/double ticks and blue checkmarks from chat messages (clean timestamps only); styled rounded `16px` bubbles (`14.5px` normal text, `6px` same-sender / `12px` different-sender gap, zero neon glow), frameless `150px` stickers, rounded autoplaying GIFs with top-right `GIF` + audio toggle (when `has_audio`) and no center play circle, and bottom-left white `HD` square pills (`#FFFFFF` / `#000000`, `4px` radius, `10px` bold) on HD videos/photos.
  - Scaled down snow, rain, autumn leaves, and spring breeze particles in `v25.js` (`seedSeasonParticles` / `stepSeasonFx`) for subtle motion behind chat bubbles.
- **Exact 2x2 Home Reels Grid (`frontend/page1.js`, `frontend/page1.css`, `frontend/v28_clean.css`)**:
  - Removed `.p1-shelf` outer grey card background and rendered a flush 4-card `2x2` grid (`repeat(2, 1fr)`, `gap: 4px`) on `#000000` with `aspect-ratio: 9 / 13.5`, `border-radius: 10px 10px 0 0`, 2-line bottom-left title, and top-right `⋮` button.
- **Note Lyrics & Edge-Only Camera Swipe (`frontend/v23.js`, `frontend/v28_clean.css`, `frontend/v30_camera.js`)**:
  - Hardened `v23.js` lyric resolution/display (`submit()` awaits in-flight lyric lookup up to 500ms, `savedNoteLyrics()` inspects nested `music_track`/`track` fields, `[data-lyr]` explicitly un-hides and starts karaoke fill at `100%` before playback, synchronous click-gesture `preview()` call avoids `NotAllowedError`), and restricted `v30_camera.js` swipe-to-camera to `S.homeTab === "recommended"` with `startX < 24`.
- **Persistent Session & `localStorage` Page Cache (`frontend/core.js`, `frontend/views.js`, `frontend/chat.js`, `frontend/v18.js`, `frontend/v25.js`)**:
  - Added `window.__LokaPageCache` (backed by in-memory map + per-user `localStorage`) integrated with `App.swr`, `App.cacheGet/Set/Drop`, Home Feed, Stories/Suggested Accounts, Chats/Notes, and `You` profile/history (`App.pullRefreshYou` wired into pull-to-refresh) for 0ms tab switches without spinners.
- **Service Worker & Verification**: Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v33-1"` and verified all edited JS files with `node --check`.

## v34.0 (2026-12-18): Motion Polish, Drag-Lift Playlists, Swipe-Left Undo, Forgiving Search, Smart Auth/Address Forms, Chronological Call Logs & Locked Seasonal Canvas
- **Playlists & Lists (`frontend/v18.js`, `frontend/v32_screens.js`, `frontend/v17.js`, `frontend/views.js`, `frontend/chat.js`, `frontend/v34_motion.js`, `frontend/v34_motion.css`)**:
  - Added press-and-drag `=` handle reordering (`LokaMotion.wireDragList`, `.v34-drag-lift` `scale(1.02)` + elevated shadow) inside opened playlists (`Watch later`, custom playlists, `Saved Reels`), persisting manual order in `localStorage` (`loka_collections:<uid>` and `loka_pl_order:<uid>`).
  - Added swipe-left quick actions (`Remove` / `Delete` / `Hide` via `LokaMotion.wireSwipeHost`) on playlist items, saved items, notifications, and chat messages with smooth `220ms` **Delete Collapse** (`App.collapseAndRemove`: `height -> 0; opacity -> 0; margin -> 0`) and a 5-second top toast **`Undo`** (`App.toastUndo`), replacing confirm popups on playlist/collection/message/saved-account removal.
- **Forgiving Search, Empty States That Teach & Smart Auth/Profile Forms (`frontend/auth.js`, `frontend/app.js`, `frontend/v18.js`, `frontend/v32_screens.js`, `frontend/v6.js`, `frontend/views.js`, `frontend/v31_uploader.js`, `frontend/chat.js`)**:
  - Added normalized, punctuation-insensitive, typo-tolerant fuzzy search (`App.normQuery`, `App.fuzzyMatch`, `App.fuzzyScore`) across Chats, Stickers, GIFs, History, Settings, and Users, plus **Empty States That Teach** (`App.emptyTeach`) with crisp vector icons, explanations, and 1-tap example query chips or CTAs.
  - Upgraded Sign-Up & onboarding (`auth.js`, `app.js`) to a 3-step flow (`Step 1 of 3` Account -> `Step 2 of 3` Profile -> `Step 3 of 3` Verify OTP, plus `Step 2 of 2` for Google onboarding), upfront format hints, live **Password Rules** checklist (`8+ chars`, `1 number`, `1 symbol`), non-blocking inline validation with actionable error messages (`App.humanAuthError`), `(Optional)` field labels, auto-detected timezone & country dial code smart defaults, live location autocomplete (`App.wireLocationInput`) on Sign-Up and `Edit channel` (`v18.js`), clickable **Terms & Conditions** & **Privacy Policy** modals, and a sticky-column mobile comparison table on `Get Aurora Premium`.
- **Call Message Chronological Order & Incoming Anticipation (`frontend/chat.js`, `frontend/v22.js`, `frontend/v25.js`, `frontend/v34_motion.css`)**:
  - Stored `created_at` on local call cards (`v22.js`), merged & sorted call log bubbles strictly by `created_at` timestamp alongside regular messages inside `chat.js` `paintMessages`, inserted live call cards chronologically by `data-ts` in `v22.js` `paintCallCards()`, preserved `data-ts` in `v25.js` `dressCalls()`, and added `180ms` strong ease-out entry anticipation (`.v34-msg-enter`: `translateY(8px) -> 0`) for incoming messages.
- **Locked Seasonal Chat Canvas Size (`frontend/v25.js`, `frontend/v25.css`)**:
  - Locked `.conv > .v25-season-fx` to `width: 100%; height: 100%; max-width: 100%; max-height: 100%`, reset `seasonFxState.w/h` on `removeSeasonCanvas()`, synced `canvas.width/height` against `Math.round(rect.width * Math.min(window.devicePixelRatio || 1, 2))` on resize & render frames, and clamped particle sizes (`snow: 1.5–3.2px`, `rain: 1px x 10–16px`, `autumn/spring leaves: 5–9px`).
- **Service Worker & Verification**:
  - Ensured `v34_motion.css` and `v34_motion.js` are in `SHELL` in `frontend/service-worker.js`, set `VERSION` to `"lokachat-v34-0"`, and verified all modified JS files with `node --check`.

## v34.2 (2026-12-18): Emergency Scroll/Spinner/Swipe Unblock, Strict Session Cache, Double-Tap Arc & 17 Design Polish Rules
- **Emergency Unblock — Vertical Scroll, Camera Edge-Swipe, Playlist Drag & Spinners (`frontend/v34_motion.js`, `frontend/v34_motion.css`, `frontend/v28_clean.css`, `frontend/v25.js`, `frontend/v30_camera.js`)**:
  - Fixed frozen loading spinners by removing the `transform: scale(1)` override inside `@keyframes v34SpinReveal`, fixing `#msgs > .spinner:only-child` in `v28_clean.css`, and applying `@keyframes lokaSpin` (`0.75s linear infinite`) across `.spinner`, `.v32-load`, and `.loka-ptr-spin`.
  - Restored effortless vertical scrolling across `#main`, `#view`, `.drawer`, `.modal`, `.v32-page`, `#v17-list`, `#msgs`, `#chat-scroll`, and `.d-body` (`overflow-y: auto; -webkit-overflow-scrolling: touch; touch-action: pan-y;`), updated `v25.js` PTR `hasScrolledAncestor` / `getHomeScrollY` checks so scrolled containers never get blocked by `touchmove` `preventDefault()`, and locked `v34_motion.js` `wireSwipeHost` out once vertical panning begins.
  - Restored left-edge Camera swipe on `#/home` (`v30_camera.js` `<= 36px` matching `v6.js`, bypassing PTR & row-swipe interception) and scoped `touch-action: none !important;` strictly to `[data-drag-handle], .v34-drag-handle` while keeping playlist rows `.v32-vr` / `.v18-row` at `touch-action: pan-y` with edge auto-scroll during drag-lift reordering.
- **Strict Session Cache & Zero Flicker (`frontend/core.js`, `frontend/v17.js`, `frontend/v18.js`, `frontend/chat.js`, `frontend/v32_screens.js`, `frontend/watch.js`, `frontend/v34_motion.js`)**:
  - Persisted and enforced `{ fresh: Infinity }` session caching in `window.__LokaPageCache` / `App.swr` across `Messages`, `Channels` (`channels:discover`), `Follow Requests` (`follow-requests`), `People Suggested`, `Home Videos`, `Reels`, `Library`/`Playlists`, and `Profiles` (`profile:`, `user_posts:`), re-fetching only on explicit pull-to-refresh or mutations.
  - Fixed `#/you` chip flicker by toggling `.on.active` and `aria-selected` in place inside `[data-you-chips]` without rebuilding DOM nodes, and removed the bottom underline beneath `Messages` and `Channels` tab labels (`.v17-mh`).
- **Double-Tap Liquid Heart & Opaque Top Toast Stack (`frontend/v34_motion.js`, `frontend/v34_motion.css`)**:
  - Restricted the Liquid Heart anticipation squash (`scale(0.85) -> 1.15`), fill, and quadratic Bézier arc strictly to double-tap (`App.dbl["like-post"]` on Reels, Videos, Posts), targeting the visible Like heart icon first and keeping single-tap Like snappy and lightweight.
  - Anchored top notification toasts to emerge from `#topbar .notif-btn` (`--v34-from-x` / `--v34-from-y`), stacked older cards at `scale(0.94)` / `translateY(6px)` behind newer cards, and enforced 100% opaque `#161922` (`.err` `#2A1219` with warning SVG icon) with zero text bleed-through.
- **All 17 Design Polish Rules (`frontend/index.html`, `frontend/style.css`, `frontend/v28_clean.css`, `frontend/v34_motion.css`)**:
  - Added complete Open Graph & Twitter card meta tags (`assets/icon-512.png`) in `index.html`, harmonized neutral grays to cool arctic-slate, enforced single-line pills/buttons, multi-stop eased scrims, slashed zeros on OTPs/codes/timers, `isolation: isolate` on stacked avatars, negative-margin nav/menu highlights, `:focus-visible` focus rings, `overflow-wrap: anywhere`, >=400 small text weight, error icons/wording, `100svh` full screens with `100dvh` fallback, hue-tinted shadows, and `hanging-punctuation: first allow-end`.
- **Service Worker & Verification**:
  - Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v34-2"` and verified all modified JS files with `node --check`.

## v34.3 (2026-12-19): Single-Owner Routes/Actions, LokaBus Observer Collapse, Touch/GPU Motion Polish, 15m TTL Cache & Auto Seasonal Effects
- **Single-Owner Routes & Actions + Retired Dead Stubs (`frontend/index.html`, `frontend/service-worker.js`, `frontend/views.js`, `frontend/you.js`, `frontend/v6.js`, `frontend/v10.js`, `frontend/v11.js`, `frontend/v13.js`, `frontend/v17.js`, `frontend/v18.js`, `frontend/v19_ai.js`, `frontend/v21.js`, `frontend/v22.js`, `frontend/v23.js`, `frontend/v25.js`, `frontend/v27_orbs.js`, `frontend/v30_camera.js`, `frontend/v32_screens.js`, `frontend/watch.js`, `frontend/chat.js`, `frontend/admin.js`)**:
  - Eliminated superseded legacy route/action wrappers (`you.js` fallback kept only as `settings-classic`; `v6.js` owns `post`/`search`; `v18.js` owns `you`/`history`/`u`/`edit-profile`; `v23.js` owns `note-view`/`note-new`/`note-del`/`note-menu`; `v30_camera.js` owns `add-story`/`create-type`; `v31_uploader.js` owns `v13-ask`; `v25.js`+`v27_orbs.js` own `chat-info`/`msg-tab`; `v32_screens.js` owns `settings`/`lib`/`saved`/`premium`/`v18-premium`/`v17-saved`/`more-saved`).
  - Folded any still-used helpers/styles (`v9-search`, `sendToUser` presence/edge-swipe, `v24-music` card class, `v32-mini-home` miniplayer sync & transitions) into active owners and unlinked completely dead stubs (`v9.js`, `v24.js`, `v32.js`, `v32.css`) from `index.html` and `service-worker.js`.
  - Fixed single-tap opening/closing on `toggle-menu`, `closeCtx`, and `v25.js` fast toggles (`close-modal`, `like`, `play`/`mute`) without double-tap lag.
- **LokaBus Observer/Timer Collapse (`frontend/v28_core_perf.js`, `frontend/v34_motion.js`, `frontend/app.js`, `frontend/auth.js`, `frontend/v12.js`, `frontend/v20.js`, `frontend/watch.js`, `frontend/v26_live.js`, `frontend/v32_screens.js`)**:
  - Extended `LokaBus` with passive scroll/typing activity state (`isScrolling()`, `isTyping()`, `isBusy()`), `pauseOnBusy` deferral, and route-filtered `onDomChange` handlers.
  - Removed all `MutationObserver` and `setInterval` loops from `v34_motion.js` (using `App.modal` + `onDomBatch`, `App.onToast`, `App.onUploadProgress`, `rAF`-coalesced progress trickle, exact Day Dial boundary `setTimeout`, and `rAF`-coalesced `scheduleDomBatch`), removed MOs in `auth.js`, `page1.js`, `v12.js`, `v17.js`, `v20.js`, `v21.js`, `v22.js`, `v23.js`, `v25.js`, `chat.js`, and `watch.js`, and route-gated chat/list intervals & DOM scrubbers so idle chat work skips `#/home`, `#/reels`, `#/watch`, and `#/you`.
- **Touch Hover Guards & Crisp GPU Motion (`frontend/v34_motion.css`, `frontend/v34_motion.js`, `frontend/style.css`, `frontend/v9.css`, `frontend/v25.css`, `frontend/v27_orbs.css`, `frontend/v28_clean.css`, `frontend/v32_screens.css`)**:
  - Wrapped every `:hover` rule across active stylesheets inside `@media (hover: hover) and (pointer: fine)` so touch devices never stall tap #1 in hover state.
  - Added `44x44px` hit areas on compact icon buttons (`close`, `back`, `more`, `heart`, `chevron`), zero-animation rules during typing/search/list updates, `<240ms` enter / `160ms` ease-out exit timings, `filter: blur(2px)` crossfade icon swaps (Play/Pause, Mute, Copy, Send/Mic), damped horizontal invalid-submit error shake, search clear `X` dissolve, `25ms` attachment icon stagger, and scattered radial particles on double-tap Like.
- **15-Minute Smart TTL Cache (`frontend/core.js`, `frontend/views.js`, `frontend/page1.js`, `frontend/v6.js`, `frontend/v10.js`, `frontend/v12.js`, `frontend/v17.js`, `frontend/v18.js`, `frontend/chat.js`, `frontend/v32_screens.js`, `frontend/watch.js`)**:
  - Added `App.TTL_15M` (`900000ms`), `fetchedAt` tracking, and `skipFreshRender`/DOM-signature checks across Home, Reels, Messages, Channels, Recommended, and You screens so `<15m` tab switches render from cache with zero refetch and zero repaint unless explicitly pulled to refresh.
- **Slimmer Pure White `Aurora` Wordmark & Auto Location+Date Seasonal Chat Effects (`frontend/index.html`, `frontend/style.css`, `frontend/v28_clean.css`, `frontend/v25.js`, `frontend/v32_screens.js`, `frontend/chat.js`)**:
  - Switched `#topbar` wordmark to `'Outfit', 'Plus Jakarta Sans', -apple-system, sans-serif` (`600` weight, `21px`, `-0.02em`, pure `#FFFFFF`, no mobile icon).
  - Removed `Chat Season` from 1-on-1/Group/Channel options menus, added timezone/hemisphere + month auto season detection (`Dec–Feb` Winter Snowfall, `Mar–May` Spring Soft Wind, `Jun–Sep` Monsoon Rain, `Oct–Nov` Autumn Leaves; inverted Southern Hemisphere), and moved **Seasonal Chat Effects** (`ON/OFF` default `ON` + `Auto (Location & Date)` / manual mode picker) into main **`Settings and activity`**.
- **Service Worker & Verification**:
  - Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v34-3"` and verified modified JS files with `node --check`.

## v34.6 (Polish, Zero-Flicker & Visibly Alive Motion)
- **Default Dark Theme (`frontend/v34_motion.js`, `frontend/index.html`)**:
  - Switched fresh/unset `loka_theme_mode` default from `"auto"` (Day Dial) to `"dark"`, keeping `Day Dial`, `System Default`, and `Light` selectable inside Settings -> Appearance with button-origin Ink Wipe intact.
- **Toast Stack Order & Visible Text (`frontend/v34_motion.js`, `frontend/v34_motion.css`, `frontend/v28_clean.css`)**:
  - Prepends new notifications into `.v34-toast-stack` inside `#toast-root` so `:nth-child(1)` is always the latest toast (`scale(1)`, `z-index: 40`), older toasts stack behind (`z-index: 39` `scale(0.93)`, `z-index: 38` `scale(0.86)`, `:nth-child(n+4)` fade out), excluded `.v34-toast-item` from `#toast-root > *` z-index override, and forced crisp `#FFFFFF` (dark) / `#0F172A` (light) text with icon/PFP + title + body + `"now"`.
- **Single-Paint SWR & Universal Directional Follow-Through (`frontend/core.js`, `frontend/v18.js`, `frontend/v32_screens.js`, `frontend/v34_motion.js`, `frontend/v28_clean.css`, `frontend/v32_screens.css`)**:
  - Snapshots `hit.data` in `App.swr` before `fetcher()` and skips redundant DOM re-renders when identical (`skipRender: true`), coalesced `#/you` and `#/u/...` renders, cached `/settings/blocked`, removed competing pane fade keyframes, and applied single-pass `210ms` directional Follow-Through (`24px -> 0` forward, `-20px -> 0` back) across all full pages (`reels`, `you`, `u`, `channel`, `history`, `lib`, `premium`, `settings`).
- **Home Tab Underline & Clean Document Scroll (`frontend/views.js`, `frontend/v18.js`, `frontend/v28_clean.css`, `frontend/v32_screens.css`, `frontend/v34_motion.css`, `frontend/v34_motion.js`)**:
  - Restored sliding `2px` underline under `#home-tabs` (`Home | Follow | Live | More`) while keeping `Messages | Channels` (`.v17-mh`) underline-free; removed `v34-subpage-lock` / fixed `.v32-page` height locks and scoped drag `touchmove` `preventDefault()` strictly to `[data-drag-handle]`.
- **High-Craft Motion Details (`frontend/v34_motion.js`, `frontend/v34_motion.css`)**:
  - Implemented `isActionMorphBtn`, `180ms` blurred icon/text state swaps, `200ms` `blur(4px) -> 0` skeleton-to-content reveal, odometer digit rolls on Like/Repost/Comment/Follower counts, checkmark stroke draw + micro-confetti on Publish/Post/Equip/Playlist Created, input clear dissolve & error shake, and `<200ms` scale `0.95 -> 1` menu popovers with `22ms` item stagger.
- **Service Worker & Verification**:
  - Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v34-6"` and verified all modified JS files with `node --check`.

## v34.7 (2026-12-19): Everyday Action Micro-Motions, Instagram-Style Note Vibe Themes & Crisp Icon Weight
- **Everyday Action Micro-Motions (`frontend/v34_motion.js`, `frontend/v34_motion.css`, `frontend/chat.js`)** — all `<240ms`, GPU-compositor only (`transform`/`opacity`/`filter`, `will-change: transform`):
  - **Single-Tap Like (Video, Reel, Post, Comment & Note Heart)**: elastic heart pop `1 -> 0.82 -> 1.22 -> 1` (`@keyframes v34LikeIconPop`) with a blurred icon fill crossfade, radial micro-particles spawned at the heart centre (`.v34-like-micro` + `spawnLikeMicroParticles`), and the existing §7 odometer count roll.
  - **Repost (`⇄`)**: `180deg` rotational snap + aurora tint swap (`v34RepostSnap` / `v34RepostTint`) on `[data-action="reel-repost"], [data-repost], .v30-rep-btn`, with the odometer rolling the repost count.
  - **Save / Bookmark**: downward ribbon snap-in + blurred outline-to-filled morph (`v34SaveRibbon`) on `[data-action="save-post"], [data-save]`.
  - **Video / Reel Card Tap**: tactile press `scale(0.975)` on pointerdown (`.v34-press`) then a smooth `180ms` expand/crossfade into the player (`.v34-card-expand` / `v34CardExpand`) on `[data-action="open-post"], .v32-gi, .next-item, .ex-tile`.
  - **Send Chat Text / GIF / Sticker (`frontend/chat.js`)**: Send button pulse (`v34SendPulse`) + blurred Mic<->Send swap (`v34MicSendSwap`) via `pulseSendBtn()` / `pulseMicSendSwap()`; outgoing text bubble pops from the bottom-right (`scale(0.95) -> 1`, `.v34-out-text`); outgoing GIF/sticker does a crisp mid-air pop-in (`scale(0.88) -> 1.04 -> 1`, `.v34-out-pop`).
- **Instagram-Style Note Vibe Themes + Top-Left Special Badge (`frontend/v23.js`, `frontend/v23.css`, `backend/notes_engine.py`)**:
  - Added a separate persisted `vibe` field (`Vibe = Literal["classic","heart","disco","chill","fire"]` on `NoteBody`, returned by `shape()`, stored in the note `payload` JSONB) so it coexists with `theme_color`.
  - Selectable **Note Vibe Modes** in `Add a note` (`.v23-vchip` picker): `Classic`, `Heart / Love` (rose-coral glow + floating micro-hearts + top-left Heart SVG badge), `Disco / Party` (iridescent aurora-violet shimmer + top-left Starburst SVG badge), `Chill / Night` (starry indigo + top-left Moon-Star SVG badge), `Fire / Hype` (warm coral-amber + top-left Flame SVG badge).
  - Rendered on `#v23-tray` clouds, the note composer bubble, DM note snapshots (`App.noteSnapshot`) and the Note Viewer via `vb-{vibe}` classes, with the top-left special badge (`vibeBadge()`, `.v23-vb`) only for the four themed vibes.
- **Crisp Icon Weight (`frontend/style.css`, `frontend/chat.js`, `frontend/watch.js`, `frontend/v34_motion.js`)**:
  - Thickened overly thin/spindly outline `<svg>` icons from `stroke-width` `1`–`1.5` to a crisp `1.9px–2.1px` (`stroke-linecap: round; stroke-linejoin: round;`): global `.ic` `1.8 -> 2`, Chat read-receipts (`waChecks`/`waCheckSingle` `1.85 -> 2`) and `moodLove` `1.8 -> 2`, Watch v31.5 fullscreen HUD icons `1.8 -> 2`, and the `v34_motion.js` liquid-heart burst `1.4 -> 2` / Day Dial sun rays `1.3 -> 1.9`.
- **Service Worker & Verification**:
  - Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v34-7"` and verified all modified JS files with `node --check`.

## v34.8 (2026-12-19): Normal vs. Emotional Vibe Notes & the Airy Borderless Chat Inbox
- **Strict split - Normal Note vs. Emotional Full-Screen Vibe Note (`frontend/v23.js`, `frontend/v23.css`)**:
  - **Normal Note (`vibe === "classic"`) stays 100% calm**: classic dark thought-cloud on `#v23-tray` (no top-left badge, no stage overlay) and a standard clean single-line lyric stage inside the bottom Note sheet whenever a song is attached.
  - **Emotional Vibe Note (`disco`, `heart`, `chill`, `fire`)** is an expressive world-sharing moment: on `#v23-tray` a soft borderless atmospheric cloud tint + custom top-left Vibe SVG badge + a smooth marquee song title (`.v23-bub .m b.mq > i`, `v23-marquee`) so friends feel the mood before tapping.
  - **When opened (`openViewer`, self or others)**: a soft upper-screen atmospheric scrim (`linear-gradient(180deg, rgba(6,8,16,0.82) 0%, rgba(6,8,16,0.58) 55%, transparent 100%)`, `pointer-events: none`) turns the upper half into an intimate cinema stage; the live single-line dim-to-white karaoke lyrics float large in the upper-middle open screen (`top: 26%`, `24px` bold editorial type, soft ambient `text-shadow`, `340ms` upward fade/blur transition per line) inside a `.v313-lyr.v23-cinema-lyr` stage; a living `pointer-events: none` vibe backdrop (`.v23-fx.vb-*`) renders behind them - **Disco** (faceted aurora disco ball lowering `0 -> 28px`, sweeping cyan/magenta/violet rays, drifting sparkles), **Heart** (rose-coral spotlight + glowing hearts & stardust rising), **Chill** (aurora borealis ribbon + starfield + shooting star) and **Fire** (amber-crimson dusk glow + rising golden embers).
  - **Clean bottom Note Sheet**: for an emotional vibe the duplicate inline lyric row is suppressed (`${emo ? "" : lyricBoxHtml(n, t)}`), leaving `PFP + Note Thought Text + Vibe-tinted [ ▶ Song · Artist ] pill + Reply bar`; the whole upper stage overlay is created on `document.body` and torn down immediately with a `180ms` fade (`.v23-stage.is-out`) the instant the Note sheet closes.
- **Spacious, Airy, Borderless Chat Inbox & Notes Tray (`frontend/v28_clean.css`, `frontend/v17.js`, `frontend/v23.css`, `frontend/v25.css`)**:
  - Stripped heavy borders, divider lines and boxed clutter on `#/messages` on pure `#000000`: the Search pill is a single clean capsule (`height: 42px; border-radius: 999px; background: #1A1C22; border: 0 !important; margin: 6px 16px 14px;`), the Notes tray breathes (`padding: 14px 16px 18px; gap: 18px;`, `72px` circular PFPs, borderless soft clouds), chat rows are roomy and borderless (`padding: 10px 16px; gap: 14px;`, `54px` PFPs, zero divider lines) and the Note sheet gets `padding: 24px 20px`.
- **Plain Usernames Without `@` (`frontend/v22.js`, `frontend/v17.js`)**:
  - In **Accounts to follow** (live `.v22-sugg` renderer), suggested rows and the New message picker, the top bold line is the plain `username` (never `@username`) with the display name below and a clean rounded `Follow` button on the right; `frontend/views.js` `handleOf()` already strips `@`.
- **Service Worker & Verification**:
  - Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v34-8"` and verified `v23.js`, `v17.js`, `v25.js`, `views.js` and `service-worker.js` with `node --check`.

## v34.9 (2026-12-19): Official Verified Blue Tick, Creator Applications & 1-Tap Owner Approval / Manual Grant
- **Database & Backend (`backend/migrations/v35_verified.sql`, `backend/main.py`)**:
  - **Naming decision (kept safe):** `public.users.is_verified` already exists and means the account confirmed its email/OTP (it is the sign-in gate). To avoid handing every email-verified user a free Blue Tick, the Blue Tick lives in a **dedicated `is_official` column**, while the API still **exposes** the tick to the frontend under the JSON field name `is_verified`.
  - `v35_verified.sql` (idempotent): `add column if not exists is_official boolean not null default false`, auto-grant to `lower(username) = 'jxss_oni'`, a partial index, and the `verification_requests` table (`id uuid`, `user_id`, `username`, `full_name`, `category`, `reason`, `proof_link`, `status text default 'pending' check(...)`, `reviewed_by`, `created_at`, `updated_at`) with status/user indexes.
  - `blue_tick(u)` (defensive `try/except`) returns true for `is_official`, `is_admin`, `role` in `admin|owner`, or `username == 'jxss_oni'`; `pub()` writes `d["is_verified"] = blue_tick(u)` so **every** serialized user (feed, chats, comments, notes, search, stories, suggestions) carries the tick from one place. All new reads use `.get()` / `try-except` / `error_tag` so a missing column never 500s before the SQL runs.
  - New endpoints: `GET /verification/my-status`, `POST /verification/apply` (upserts one pending request, no spam), admin-only `GET /admin/verifications?status=`, `POST /admin/verifications/{id}/decide` (`approve` grants the tick), and `POST /admin/users/{id}/verify` for 1-tap manual grant/revoke on any user. `admin/users` now returns both `is_official` (Blue Tick) and `is_verified` (email gate).
- **Crisp Vector Verified Blue Tick everywhere (`frontend/core.js`, `frontend/v28_clean.css`)**:
  - `App.verifiedBadge(u)` renders a `15px x 15px` scalloped Instagram/X-style seal (Electric Aurora Blue `#1D9BF0`, crisp white check, `stroke-width="2.3"`, `vertical-align: -2px; margin-left: 4px; flex-shrink: 0`) and returns it whenever `u.is_verified || u.is_official || u.is_admin || role in admin|owner || handle == jxss_oni`. Rendered (deduped on re-render) on My Profile / public profile / channel, Home video cards, Watch creator row, Reels creator header, comments & pinned comments, chat list, open-chat header, Accounts-to-follow, stories and the Notes viewer.
- **Creator "Request verification" screen (`frontend/v32_screens.js`)**:
  - New row **Request verification** (with the blue seal icon) inside **Settings and activity -> Your account**; the screen shows **"Your account is verified"** (glowing seal) when verified, **"Application under review"** + the submitted details when `pending`, else a clean dark form (Full name / Known as, six Category pills `Creator|Artist|Music|Gaming|Brand|Public Figure`, reason textarea, optional Social/Portfolio link, full-width **Submit application**).
- **Owner Admin Panel: approve & 1-tap grant/revoke (`frontend/admin.js`, `frontend/admin.css`, `frontend/v18.js`)**:
  - Admin dashboard gains a **Blue Tick Requests** tab (pending-count badge, status sub-tabs pending/approved/rejected/all) with **1-tap `Approve ✓` / `Reject`**, plus **Give tick / Remove tick** buttons on every user row (`POST /admin/users/{id}/verify`). `#/admin` quick link lives inside classic Settings for admins, and the owner gets a **Give / Remove Blue Tick** row inside the profile `...` menu when viewing anyone.
- **Service Worker & Verification**:
  - Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v34-9"` and verified `core.js`, `admin.js`, `v32_screens.js`, `v18.js`, `v23.js`, `v25.js`, `views.js`, `watch.js`, `chat.js` and `service-worker.js` with `node --check`.

## v35.0 (2026-12-19): Home Viewport Lock, Miniplayer Right-Snap Fix, Playlist Drag Handles, 3-Tab Unified Picker, Chat Header Auto-Hide & Pure #000000 Push Notifications
- **Home Both-Sides Viewport Fit (`frontend/style.css`, `frontend/v10.css`, `frontend/page1.css`, `frontend/v28_clean.css`, `frontend/v34_motion.css`)**:
  - Stripped negative horizontal margins and `calc(100% + ...)` / `100vw` bleed rules across `.sticky-tabs`, `.vcard .thumb`, `.menu button`, `.set-row`, `.sw-row`, `#rail .rail-item`, and `#view > .pane[data-pane="home"]` cards so the Home feed stays strictly inside `0 .. document.documentElement.clientWidth`.
- **Miniplayer Right-Edge Snap Fix (`frontend/watch.js`, `frontend/page1.js`)**:
  - Separated left-edge-only tucking (`x < -28` or leftward flick `x < 24 && vx < -0.45`) from right-edge snapping (`tuck()` only accepts `"l"`, `rest()` clears `.p1-tuck-r` and clamps to `maxX`), and removed the fallback `tuck("r")` branch in `page1.js`.
- **Front `=` Reorder Handle in Every Playlist (`frontend/v32_screens.js`, `frontend/v18.js`)**:
  - Enabled front `=` 2-bar drag handles (`dragHandleBtn`, `LokaMotion.wireDragList`) and persisted per-playlist ordering across `Watch later`, `Liked videos`, `Saved Reels`, `Downloads` (`loka_downloads:<uid>`), and all custom playlists.
- **Unified 3-Tab Picker & `20px` Sticker Icon (`frontend/chat.js`, `frontend/v31_uploader.js`, `frontend/v28_clean.css`)**:
  - Consolidated `#picker` to strictly 3 tabs (`Emoji | GIF | Sticker`), removed `"Packs"` and `.v31-stk-bar`, unified `Recent`, `Loka Stickers`, installed packs, and `KLIPY` cutout stickers under the single mood chip row + search filter, and replaced the sticker icon in `#picker` and the composer bar with a crisp `20px x 20px` peeling-corner smiley SVG (`loka-stk-ic`).
- **Scroll-Hiding Chat Inbox Header & Interactive Messaging Feel (`frontend/v17.js`, `frontend/chat.js`, `frontend/v28_clean.css`, `frontend/v34_motion.css`)**:
  - Auto-hides `.chat-head` + `.chat-search` on Messages/Channels scroll down (`translate3d(0, -100%, 0)`, `220ms cubic-bezier(0.32, 0.72, 0, 1)`) and reveals cleanly on scroll up; added subtle composer focus feedback, `0ms` outgoing bubble spring-lift (`160ms`), live rightward pull-to-reply indicator on `.mrow`, and `.v35-rx-pop` heart reaction pop on double-tap.
- **Pure `#000000` `#/notifications` Page + Water Droplet Sound + Native Push (`frontend/views.js`, `frontend/v34_motion.js`, `frontend/chat.js`, `frontend/v28_clean.css`, `frontend/service-worker.js`)**:
  - Added `#/notifications` route (`Today`, `This week`, `Earlier` groups, `48px` PFPs with corner action badges, `44x44px` thumbs or `Follow` buttons, swipe-left remove) on `#000000` OLED black; synthesized a `580Hz -> 1180Hz` (`85ms`) Web Audio water droplet chime (`App.playDropletSound`), and wired `App.requestNotifPermission` + `App.notifyPush` (top slide-down in-app card + `registration.showNotification` + `notificationclick` navigation).
- **Subtle Bottom Sheet & Slide Motion (`frontend/v34_motion.css`, `frontend/v34_motion.js`, `frontend/v28_clean.css`)**:
  - Standardized `.modal`, `.sheet11`, `.drawer`, `.p1-bs`, `#picker`, and Options slides to `240ms cubic-bezier(0.32, 0.72, 0, 1)` open / `180ms cubic-bezier(0.32, 0, 0.67, 0)` close with soft `rgba(0, 0, 0, 0.58)` scrim.
- **Service Worker & Verification**:
  - Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v35-0"` and verified every modified JS file with `node --check`.

## v35.1 (2026-12-20): Clean Sticker Dock, Notes-Only Scroll Tuck, Interactive Chat Polish, Camera/Miniplayer/Note/Scroll Fixes
- **Default Sticker Pack Removal & Clean Bottom Dock (`backend/v31_media_engine.py`, `frontend/v31_uploader.js`, `frontend/v28_clean.css`)**:
  - Retired `_ensure_default_loka_stickers()` and added `_is_legacy_default_pack` / `isLegacyDefaultPack` to permanently exclude legacy `"Loka Stickers"` / `"Outline"` default packs from `/stickers/mine` and the picker; removed hardcoded `"Loka Stickers"` priority sorting.
  - Added the `#v31-stk-dock` bottom dock (`Recent | Fav | user packs | +`) inside `#picker` when on the Sticker tab so users switch views or tap `+` (`openCreator`) directly.
- **Notes-Only Scroll Tuck (`frontend/v17.js`, `frontend/v28_clean.css`)**:
  - Replaced `v35-head-hidden` with `v35-notes-hidden` on `#chat-list` so scrolling down Messages/Channels tucks only the Notes row (`#v23-tray` / `#notes-row`) while keeping the header bar, search bar, and `Messages | Channels | Requests` tabs visible.
- **Interactive Chatting: Soft Send Sound & 3-Dot Wave Typing Bubble (`frontend/v34_motion.js`, `frontend/v34_motion.css`, `frontend/chat.js`)**:
  - Added `App.playSendSound` (`760Hz -> 520Hz`, `90ms` Web Audio tick gated by `isNotifMuted()`) in `v34_motion.js`, called from `chat.js` `sendPayload` on optimistic placement for text messages, GIFs, and stickers (`App.forms.send`, `App.actions["pk-gif"]`, `v31_uploader.js` `sendGifUrl` / `sendPackSticker`).
  - Added staggered 3-dot vertical wave-bounce keyframes (`@keyframes v35TypingWave`, `0ms` / `140ms` / `280ms` delays) for `#conv .typing` / `.typing` in `v34_motion.css` with `prefers-reduced-motion` support.
- **Miniplayer, Home Camera Swipe, Notes Sheets & Subpage Scroll Fixes (`frontend/watch.js`, `frontend/v30_camera.js`, `frontend/v23.js`, `frontend/v23.css`, `frontend/v18.js`, `frontend/v32_screens.js`, `frontend/v34_motion.js`, `frontend/v28_core_perf.js`, `frontend/views.js`)**:
  - Miniplayer (`watch.js`): dragging or flicking past the right screen edge now glides across and tucks cleanly onto the left tab (`tuck("l", box2.top)`).
  - Home camera swipe (`v30_camera.js`): removed the blocking `#loka-cam-edge` overlay and bound `touchstart` / `touchmove` / `touchend` on `#main` for left-half (`<= 48vw`) swipes on `#/home`.
  - Notes (`v23.js`, `v23.css`): stripped `X` close buttons across Note composer, viewer, settings, and music sheets (`stripNoteClose`), guarded SVG pointer events on Note controls, and pre-seeded `Trending Now` & `For You / Recommended` tracks (hydrated by live Apple charts) immediately when Note Music opens.
  - Subpage scrolling (`v28_core_perf.js`, `v34_motion.js`, `v18.js`, `v32_screens.js`): skipped class-churn DOM batches during scroll and on mounted pages, gated `restoreScroll` against user scroll (`userScrollSeq`), and cleared scroll locks across subpage containers (`View Channel`, `History`, `Playlists`, `Settings`).
- **Service Worker & Verification**:
  - Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v35-1"` and verified all modified JS files with `node --check`.

## v35.4 (2026-12-20) Home and Notes motion

- Home now animates the content offset with the fixed header and keeps feed tabs sticky across tab changes. Scroll direction thresholds and a 300ms lock reduce layout-driven flicker.
- The Reels shelf uses the combined reel pool and displays up to four cards. A dedicated Notes wrapper animates the inbox tuck while preserving badge space at rest.
- Notes use distinct vibe colors. Heart and Disco use code-driven particles and lighting, Chill retains its aurora and comets, and Fire blends the softened video with rising embers behind the sheet.
- Updated the app shell version to `lokachat-v35-4`.

## v35.5 (2026-12-20) Note clouds, disco sphere and scroll behavior

- Kept Note sheets neutral and enlarged the floating thought clouds. Replaced the vibe badges and selector icons with detailed SVG artwork.
- Separated Fire video from foreground particles and raised the video above the sheet edge. Disco now uses a canvas-projected rotating sphere with a bouncing cord.
- Routed inbox scroll handling through capture on the active list and Home handling through its vertical scroller. Updated the header and Notes transitions.
- Updated the app shell version to `lokachat-v35-5`.

## v35.6 (2026-12-20) Thought cloud colors and gesture-locked scrolling

- Forced the vibe gradients and matching tails onto thought clouds while keeping Note sheets neutral. The cloud overlaps the avatar rim in the tray and composer.
- Shared passive touch and wheel gesture handling between Home and Messages. Layout-driven scroll changes no longer release the tuck.
- Updated the app shell version to `lokachat-v35-6`.

## v35.7 (2026-12-20) Compact Notes and Home stories tuck

- Feathered the Fire video stage, removed the viewer badge and decorative cloud dots, and rendered active lyrics in solid white.
- Restored the original music library entry from Git history with inline preview and direct song selection for Notes.
- Reduced thought-cloud and viewer dimensions. Home now tucks Stories with the header using the existing gesture lock.
- Updated the app shell version to `lokachat-v35-7`.

## v37.0 (2026-12-24): Pen-Test Security Hardening & 8-Layer Aurora AI Architecture
- **Pen-Test Security Hardening (`backend/main.py`, `backend/auth_2fa.py`, `backend/models.py`, `backend/config.py`, `backend/v26_live_engine.py`, `backend/v27_orbs_engine.py`, `backend/e2ee_safety.py`, `backend/notes_engine.py`, `backend/social.py`, `backend/migrations/v37_security_rls.sql`)**:
  - **Strict JWT Algorithm Pinning**: Enforces `alg == "HS256"` header + `algorithms=["HS256"]` in `auth_2fa.decode_token` and rejects `alg: "none"` and mismatched JWK algorithms (`RS256->HS256` key confusion) in `_verify_supabase_jwt`.
  - **Constant-Time Secret & Token Comparison**: Uses `hmac.compare_digest` across OTP hashes, TOTP codes, admin user ID allowlists (`is_admin_user`), and shared secret verification (`verify_shared_secret`).
  - **Cryptographically Secure Randomness**: Replaced `random.*` calls across `main.py`, `v26_live_engine.py`, `v27_orbs_engine.py`, and `auth_2fa.new_totp_secret()` with `secrets` (`secrets.randbelow`, `secrets.token_urlsafe`, `secrets.token_bytes`).
  - **Username Normalization & Bcrypt Guard**: Normalizes usernames with `unicodedata.normalize("NFKC", ...)` + strict ASCII `[a-z0-9_.]{3,30}` allowlist (blocking Unicode homoglyph cloning) and enforces `<= 72` UTF-8 bytes on all password schemas and `auth_2fa` password checks.
  - **2FA / OTP Replay Protection & Lockout**: Immediately deletes OTP rows on first successful check with in-memory consumed-ID and single-use MFA `jti` tracking, plus per-user + per-IP rate limiting and 15-minute OTP lockout after `OTP_MAX_ATTEMPTS`.
  - **ReDoS-Safe Regex & Trusted Proxy Rate Limiting**: Replaced potentially backtracking `EMAIL_RE` with a bounded non-overlapping pattern and updated `client_ip()` to trust only the rightmost proxy-appended `X-Forwarded-For` IP(s) (`TRUSTED_PROXY_HOPS`).
  - **WebSocket Origin Validation & Security/Cache Headers**: Added `WebSocketOriginMiddleware` (blocks cross-site WebSocket upgrades not originating from allowed `https://*.vercel.app` / `localhost` / `ALLOWED_ORIGINS`) and `SecurityHeadersMiddleware` (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Cache-Control: no-store` on `/auth/*`, `/messages/*`, `/chats/*`, `/e2ee/*`, and authenticated requests).
  - **Supabase RLS View Audit (`backend/migrations/v37_security_rls.sql`)**: Idempotent SQL migration setting `WITH (security_invoker = true)` on all custom Postgres views in `public`, enforcing RLS on `verification_requests`, and aligning the `users` username check constraint.
- **8-Layer Production AI Architecture (`backend/aurora_ai.py`, `backend/ai_service.py`, `backend/ai_pipeline.py`, `backend/v31_media_engine.py`, `backend/main.py`, `frontend/v19_ai.js`)**:
  - **Layer 1**: Clean async LLM client (`call_gemini_async`) with timeout + graceful fallback.
  - **Layer 2**: Strict **Aurora AI** (by Morvex) system persona forbidding rival recommendations or hallucinated policies.
  - **Layer 3**: Real RAG grounding using `video_chunks`, post metadata/comments, authorized chat context, and Aurora Help KB (`_AURORA_HELP_CHUNKS`) ranked by relevance (`rank_chunks`), answering `"I don't have that info."` when ungrounded.
  - **Layer 4 & 5**: Read-only tools (`summarize_video`, `summarize_unread_chat`, `search_aurora_help`) strictly gated by `current_user["id"]` (`viewable_post`, `membership`, `ai_summaries_allowed`).
  - **Layer 6**: Input prompt-injection/jailbreak scanner (`scan_input_guardrail`) + output secret/key/trace redaction (`sanitize_output_guardrail`).
  - **Layer 7**: 10-minute bounded in-memory TTL response cache (`ai_cache`) + Smart Model Router (`fast` vs `strong`).
  - **Layer 8**: Structured JSON telemetry (`lokachat.ai.telemetry`) logging `latency_ms`, `cache_hit`, `model_tier`, `guardrail_triggered`, and `status`.
  - **Frontend & Service Worker**: Upgraded `frontend/v19_ai.js` with `App.auroraAi`, `App.askAurora`, and `#chat-q` integration; `frontend/service-worker.js` `VERSION` set to `"lokachat-v37-0"`.

## v37.1 (2026-12-24): 16:9 Aurora Video-Inside-Text Launch Screen, Vector Seasonal Effects & Wallpaper Picker
- **Fast Single-File `16:9` Aurora Video-Inside-Text Launch Screen (`frontend/index.html`, `frontend/app.js`, `frontend/auth.js`, `frontend/v28_clean.css`, `frontend/v32_screens.js`)**:
  - Replaced the legacy splash with a single `assets/splash-aurora-16x9.mp4` (`autoplay muted loop playsinline`, `object-fit: cover; object-position: center`) for both mobile and desktop, fading in over `180ms` with a dark radial vignette (`transparent 40%, rgba(0,0,0,0.88) 85%, #000000 100%`) followed by a `220ms`-delayed `380ms cubic-bezier(0.22, 1, 0.36, 1)` `#000000` `mix-blend-mode: multiply` + solid `#FFFFFF` `Aurora` wordmark mask reveal and animated `...` dots underneath.
  - Always runs `#splash` first on boot before `#auth` or `#app`, preloading/hydrating cached Chats, Stories, People/Contacts, Cosmetics, and initial Home Videos via `Promise.allSettled` with a snappy timeout cap, then fading `#splash` out over `240ms` and releasing the `<video>` element.
  - Added `Animated launch screen` (`ON` by default, `localStorage` `aurora_splash_anim`) in Settings (`v32_screens.js` + `App.splashAnim` in `app.js`) to toggle between the video reveal and a minimal static `#000000` `Aurora ...` screen.
- **Crisp Vector Shapes for Seasonal Chat Effects (`frontend/v25.js`)**:
  - Upgraded `<canvas class="v25-season-fx">` behind chat bubbles from plain dots/ellipses to rotating 6-point vector snowflake crystals (Winter), sleek tapered diagonal raindrop streaks (Monsoon), sculpted amber/crimson vector maple leaves with center veins (Autumn), and delicate sakura blossom petals & curved spring leaves on a diagonal breeze (Spring).
- **Default Aurora Still Frame Wallpaper & Seasonal/Grid Picker (`frontend/v25.js`, `frontend/v25.css`, `frontend/v28_clean.css`)**:
  - Captures a `t = 1.8s` still frame from `assets/splash-aurora-16x9.mp4` once into `localStorage` (`loka_aurora_still_v1`) and an in-memory `blob:` URL (`--aurora-wall-img`, with `assets/aurora-wallpaper.jpg` as `0ms` fallback) for the default `Aurora Sky (Default)` chat wallpaper with a dark readability scrim.
  - Added 8 selectable presets in `Wallpaper & Chat Theme`: `Aurora Sky (Default)`, `Winter Frost`, `Monsoon Night`, `Autumn Dusk`, `Spring Dawn`, `Minimal Grid`, `Pure OLED Black`, and `Custom Photo`.
- **Service Worker & Verification**:
  - Kept `splash-aurora-16x9.mp4` out of `SHELL` pre-cache (streamed lazily), bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v37-1"`, and syntax-checked `app.js`, `auth.js`, `v25.js`, `v32_screens.js`, and `service-worker.js` with `node --check`.

## v37.2 (2026-12-24): Floating Grey Vex AI Button & Aurora AI Service Error Hardening
- **Floating Grey `Vex` AI Chatbot Button (`frontend/v19_ai.js`, `frontend/v17.js`, `frontend/v28_clean.css`, `frontend/v34_motion.css`)**:
  - Added `#v19-vex-fab` (`52px x 52px`, `border-radius: 50%`, `background: #23262F`, `1px solid rgba(255,255,255,0.10)`, layered shadow, geometric twin-blade `V` + Aurora cyan/white spark dot SVG) at `z-index: var(--z-dock)`.
  - Positioned cleanly at `right: 16px` (`14px` above `#bottomnav`) on `#/messages` list, smoothly gliding upward (`transform: translate3d(0, var(--v19-vex-lift, -64px), 0)`, `240ms cubic-bezier(0.32, 0.72, 0, 1)`) above `.v25-fab` on Channels sub-tab and above `.composer` / `.loka-ch-readonly` inside open Channels, while hiding inside 1-on-1 DM / group chats, keyboards, and modals/sheets.
  - Added `active: scale(0.95)` press feedback, `scale(0.95) -> 1` (`190ms ease-out`) entrance, and origin-aware `Vex · Aurora AI` chat sheet (`v19-vex-sheet`, multi-turn conversation + starter prompt chips).
- **Aurora AI / Vex Service Resilience (`backend/aurora_ai.py`, `backend/ai_service.py`, `backend/ai_pipeline.py`, `backend/v31_media_engine.py`, `frontend/v19_ai.js`)**:
  - Expanded `_candidate_models` (`gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.0-flash`) and `_candidate_keys` (`GEMINI_API_KEY`, `GEMINI_API_KEY_FALLBACK`, `GEMINI_SECONDARY_KEY`, `GOOGLE_API_KEY`) so 404/429/5xx provider errors fall back smoothly across models/keys instead of aborting early.
  - Fixed `_extract_gemini_text` for multi-part/thinking Gemini 2.5 responses, added `parse_json_reply` markdown-fence stripping across `ai_service.py` / `ai_pipeline.py` / `v31_media_engine.py`, guarded `None` `combined_text` and missing `author_id` / `start_sec` in RAG helpers, wrapped telemetry/cache/tool/LLM paths in defensive `try/except` with `log.exception(...)`, and added client-side `/ai/chat` + `/ai/aurora/help` + grounded local fallback in `v19_ai.js`.
- **Service Worker & Verification**:
  - Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v37-2"` and verified `v19_ai.js`, `v17.js`, and `service-worker.js` with `node --check`.

## v38.0 (2026-12-27): Deferred Code Splitting, WebP Photo Optimization, 300ms Debounce + 8s Timeouts & CLS=0
- **Deferred Code Splitting (`frontend/index.html`, `frontend/core.js`, `frontend/app.js`, `frontend/admin.js`, `frontend/v26_live.js`, `frontend/v30_camera.js`, `frontend/v32_screens.js`)**:
  - Removed blocking boot `<script>` tags for `v26_live.js`, `v30_camera.js`, `admin.js`, and `v32_screens.js` from `index.html`.
  - Added `App.loadModule` / `App.scheduleDeferredModules` in `core.js` to load secondary modules sequentially on `requestIdleCallback` after first paint (`app.js`), AND auto-await on demand inside `App.route()` and `[data-action]` delegation for direct `#/admin`, `#/settings`, `#/premium`, `#/lib/...`, `#/saved`, Live tab/Go Live, or Camera entry with skeleton fallbacks and zero `ReferenceError`.
- **Automatic Client-Side JPG/PNG → WebP + Cloudinary Delivery (`frontend/core.js`, `frontend/v31_uploader.js`, `frontend/v6.js`, `frontend/v25.js`, `frontend/v30_camera.js`, `frontend/chat.js`)**:
  - Added `App.toWebp(file, { maxEdge: 1600, quality: 0.84 })` in `core.js` and applied it across `v31_uploader.js`, Create Studio (`v6.js` `bakeImage` + uncropped images), avatars (`core.js` `prepareAvatarUpload` + `v25.js` `cropImage` + channel publish), Camera captures (`v30_camera.js` `reviewSend`), and chat photos/albums (`chat.js` `sendFile`/`sendAlbum`/`openCameraCapture`), while keeping animated `.gif` uploads untouched.
  - Added `App.cdnUrl` (`f_auto,q_auto` injection on Cloudinary delivery URLs) across image renderers and enforced `loading="eager" decoding="async"` for above-the-fold hero/initial cards & first story avatars vs `loading="lazy" decoding="async"` below the fold (`views.js`, `page1.js`, `watch.js`, `v6.js`, `v32_screens.js`, `chat.js`).
- **Universal 300ms Debounce + 8s/25s API Timeouts & Client Error Buffer (`frontend/api.js` + all search inputs)**:
  - Enforced `AbortController` request timeouts in `api.js` (`8000ms` default, `25000ms` uploads + Supabase storage `upload` + XHR timeouts in `v31_uploader.js`), forwarding external `AbortSignal` cleanly and providing `App.toastRetry` for retryable timeout states.
  - Added ring-buffered `window.onerror` + `unhandledrejection` capture (`MAX_ERROR_BUF = 20`) flushed via `navigator.sendBeacon` to `/api/client-errors` on batch timer/`pagehide`.
  - Audited and normalized every search input (`v6.js` `#q`/`.lib-q`/`.gp-q`, `chat.js` `#chat-q`/`.trk-q`/`#loka-mem-q`/`#loka-add-q`/`#ci-search`/`searchPeople`/`#pk-q`/`#loka-cnt-q`, `v17.js` `[data-to]`, `v18.js` `.v29-hq`/`[data-pfp-q]`, `v10.js`/`v21.js` `.lib10-q`, `v23.js` share search, `v27_orbs.js` `[data-lk-search]`, `v30_camera.js` `[data-ef-search]`, `v31_uploader.js` `#wa-srch-q`, `v32_screens.js` `[data-v32-ps]`/`[data-v32-q]`, `admin.js` `admin-search`, `v34_motion.js` location autocomplete) to `300ms` debounce with `AbortController` cancellation on network searches.
- **CLS=0, Shimmer Skeletons & 0ms Optimistic UI (`frontend/v28_clean.css`, `frontend/views.js`, `frontend/page1.js`, `frontend/watch.js`)**:
  - Reserved explicit `aspect-ratio` / `min-height` on story rings, feed thumbnails (`.vcard .thumb`, `.p1-media`, `.p1-reel`, `.ex-tile`, `.ccard .c-img`), ad slots, up-next/library rows, and chat media frames, plus `.loka-skel*` shimmer skeletons.
  - Upgraded `save-post`/`syncServerSave` and `delete-post` in `views.js` to 0ms optimistic state/DOM/cache updates (with 5s `App.toastUndo` and clean rollback on failure), verifying Like, Save, Follow, Repost, Note Like, Chat Send, and Archive/Delete with Undo.
- **Service Worker & Verification**:
  - Bumped `VERSION` in `frontend/service-worker.js` to `"lokachat-v38-0"` and ran `node --check` on every modified JS file.
