/* LokaChat service worker - caches ONLY the same-origin static app shell.
   Never touches: /api calls, Supabase (REST, Storage, Realtime websockets), non-GET requests,
   range/media requests, or any cross-origin URL (CDN, iTunes, images). Bump VERSION to refresh. */
const VERSION = "lokachat-v35-3";
const SHELL = [
  "./", "index.html", "style.css", "v9.css", "v10.css", "v11.css", "page1.css", "v12.css", "v13.css",
  "v17.css", "v17.js", "v18.css", "v18.js", "v19_ai.js", "v20.css", "v20.js", "v21.css", "v21.js",
  "v22.css", "v22.js", "v23.css", "v23.js", "v24.css", "v25.css", "v25.js",
  "v26_live.css", "v26_live.js", "v27_orbs.css", "v27_orbs.js", "v30_camera.css", "v30_camera.js", "v31_uploader.js",
  "v28_clean.css", "v28_core_perf.js", "admin.css", "admin.js", "v32_screens.css", "v32_screens.js", "v34_motion.css", "v34_motion.js",
  "v10.js", "v11.js", "page1.js", "v12.js", "v13.js",
  "config.js", "crypto.js", "api.js", "core.js", "views.js", "watch.js", "chat.js", "you.js", "v6.js", "auth.js", "app.js",
  "manifest.json", "assets/icon-192.png", "assets/icon-512.png", "assets/aurora-wallpaper.jpg"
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

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "#/notifications";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) {
          client.focus();
          if (target && "postMessage" in client) client.postMessage({ type: "loka-notif-open", url: target });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow("./" + (target.startsWith("#") ? target : "#" + target));
      }
    })
  );
});
