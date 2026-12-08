/* LokaChat service worker - caches ONLY the same-origin static app shell.
   Never touches: /api calls, Supabase (REST, Storage, Realtime websockets), non-GET requests,
   range/media requests, or any cross-origin URL (CDN, iTunes, images). Bump VERSION to refresh. */
const VERSION = "lokachat-v29-4";
const SHELL = [
  "./", "index.html", "style.css", "v9.css", "v10.css", "v11.css", "page1.css", "v12.css", "v13.css",
  "v17.css", "v17.js", "v18.css", "v18.js", "v19_ai.js", "v20.css", "v20.js", "v21.css", "v21.js",
  "v22.css", "v22.js", "v23.css", "v23.js", "v24.css", "v24.js", "v25.css", "v25.js",
  "v26_live.css", "v26_live.js", "v27_orbs.css", "v27_orbs.js", "v28_clean.css", "v28_core_perf.js",
  "v9.js", "v10.js", "v11.js", "page1.js", "v12.js", "v13.js",
  "config.js", "crypto.js", "api.js", "core.js", "views.js", "watch.js", "chat.js", "you.js", "v6.js", "auth.js", "app.js",
  "manifest.json", "assets/logo-mark.png", "assets/icon-192.png", "assets/icon-512.png",
  "assets/cosmetics/3d-stylized-game-ui-avatar-frame-decoration--compl (1).png",
  "assets/cosmetics/3d-stylized-game-ui-avatar-frame-decoration--compl.png",
  "assets/cosmetics/high-detail-2d-3d-hybrid-game-cosmetic-avatar-bord (1).png",
  "assets/cosmetics/high-detail-2d-3d-hybrid-game-cosmetic-avatar-bord.png",
  "assets/cosmetics/wide-horizontal-chat-nameplate-ui-banner--clean-de (1).png",
  "assets/cosmetics/wide-horizontal-chat-nameplate-ui-banner--clean-de.png",
  "assets/cosmetics/wide-horizontal-chat-nameplate-ui-banner--smooth-d (1).png",
  "assets/cosmetics/wide-horizontal-chat-nameplate-ui-banner--smooth-d.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;           // CDN, Supabase, iTunes...
  if (url.pathname.startsWith("/api")) return;                // backend
  if (req.mode === "navigate") {                              // network first, offline fallback
    e.respondWith(fetch(req).then((r) => { const cp = r.clone(); caches.open(VERSION).then((c) => c.put("index.html", cp)); return r; }).catch(() => caches.match("index.html")));
    return;
  }
  // static files: network first (so a reload always gets the newest JS/CSS), cached copy only when offline
  e.respondWith(fetch(req).then((r) => { if (r && r.ok && r.type === "basic") { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(req, cp)); } return r; }).catch(() => caches.match(req)));
});
