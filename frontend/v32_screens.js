/* =====================================================================
   LokaChat - v32_screens.js (loaded last)
   1. Instant navigation: pointerdown routing, idle data prefetch, localStorage SWR
   2. Settings and activity hub + Saved, Archive, Activity, Notifications, Time management, privacy pages
   3. Get Loka Premium page (#/premium)
   4. Playlist and Downloads pages (#/lib/...)
   Brand: LokaChat, parent mark Morvex.
   ===================================================================== */
(function () {
  "use strict";
  const App = window.App, api = window.LokaApi || (App && App.api);
  if (!App || !api || !App.routes) return;
  const S = App.S || App.state || (App.S = {});
  const $ = App.$ || ((s, r) => (r || document).querySelector(s));
  const $$ = App.$$ || ((s, r) => Array.from((r || document).querySelectorAll(s)));
  const esc = App.esc || ((s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const avatar = App.avatar || (() => "");
  const toast = App.toast || (() => {});
  const fail = App.fail || (() => {});
  const modal = App.modal;
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full */ } };
  const uid = () => (S.user && S.user.id) || "anon";
  const route = () => document.body.dataset.route || "";
  const go = (p) => App.go(p);
  const ric = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 2500 }) : (f) => setTimeout(f, 300);
  const isReel = (p) => p.type === "clip" || p.format === "reel";
  const titleOf = (p) => p.title || p.caption || "Post";
  const creatorOf = (p) => (p.author && (p.author.display_name || p.author.username)) || "";
  const pcache = () => S.postCache || { get() {}, has() { return false; } };

  // ============================================================ icons (22px outline)
  const P = {
    back: '<path d="M15 5l-7 7 7 7"/>', chev: '<path d="m9 5 7 7-7 7"/>', down: '<path d="m6 9 6 6 6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>',
    accounts: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><circle cx="12" cy="10" r="2.2"/><path d="M8 16a4 4 0 0 1 8 0"/>',
    bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>', archive: '<path d="M3 4h18v4H3z"/><path d="M5 8v12h14V8M10 12h4"/>',
    activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>', bell: '<path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', crown: '<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    friends: '<circle cx="12" cy="12" r="9"/><path d="m12 7.5 1.4 3 3.2.4-2.4 2.2.7 3.2-2.9-1.7-2.9 1.7.7-3.2-2.4-2.2 3.2-.4z"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>', pin: '<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    msg: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z"/>', at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
    comment: '<path d="M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z"/>', share: '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>',
    eyeoff: '<path d="M3 3l18 18M10.6 6.2A9.8 9.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.8M6.3 7.7A16.5 16.5 0 0 0 2 12s3.5 6 10 6a9.8 9.8 0 0 0 3.9-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9 5 6M22 9l-5 6"/>',
    sliders: '<path d="M4 6h8M18 6h2M4 12h2M10 12h10M4 18h12"/><circle cx="15" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    heart: '<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>', download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
    access: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="8" r="1.2"/><path d="M7.5 10.5h9M12 10.5V16M9.5 20l2.5-4 2.5 4"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    data: '<path d="M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0"/><circle cx="12" cy="19.5" r=".8"/>',
    userplus: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>', logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', hl: '<circle cx="12" cy="12" r="9"/><path d="M12 16s-4-2.4-4-5a2.2 2.2 0 0 1 4-1.2A2.2 2.2 0 0 1 16 11c0 2.6-4 5-4 5z"/>',
    play: '<path d="M8 5l11 7-11 7z"/>', dots: '<circle cx="12" cy="5" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="19" r="1.6" fill="currentColor"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    ad: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m8 16 2.5-6 2.5 6M8.8 14h3.4M16 10v6"/>', bg: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    hd: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 9v6M13 9v6M8 12h5M16 9v6h1.5a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2z"/>', sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
    avatar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="2.6"/><path d="M7.5 17.5a5.5 5.5 0 0 1 9 0"/>', trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  };
  const ic = (n, s) => `<svg class="v32-i" viewBox="0 0 24 24" width="${s || 22}" height="${s || 22}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ""}</svg>`;
  const MORVEX = '<span class="v32-mx"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 20 8v8l-8 5-8-5V8z"/></svg>Morvex</span>';

  // ============================================================ prefs (device) + server fields
  const pk = () => "loka_v32_prefs:" + uid();
  const getP = (k, d) => { const p = read(pk(), {}); return k in p ? p[k] : d; };
  const setP = (k, v) => { const p = read(pk(), {}); p[k] = v; write(pk(), p); };
  function applyA11y() {
    document.body.classList.toggle("v32-reduce", !!getP("a_motion", false));
    document.body.classList.toggle("v32-large", !!getP("a_large", false));
    document.body.classList.toggle("v32-contrast", !!getP("a_contrast", false));
  }
  async function patchUser(field, value) {
    const prev = S.user[field];
    S.user[field] = value;
    if (field === "presence_mode") S.user.presence_status = value;
    paintNow();
    try { S.user = { ...S.user, ...(await api.patch("/users/me", { [field]: value })) }; }
    catch (e) { S.user[field] = prev; if (field === "presence_mode") S.user.presence_status = prev; fail(e, "Couldn't save"); }
    if (field === "presence_mode" && App.refreshChatPresence) App.refreshChatPresence();
    paintNow();
  }

  // ============================================================ data (SWR, memory + localStorage)
  const feed = (tab) => api.get(`/posts/feed?tab=${tab}&limit=60`).then((r) => App.remember(r.posts));
  const CK = () => "loka_v32_cache:" + uid();
  const SLOTS = [["mine:all", "mine"], ["feed:saved", "saved"], ["feed:liked", "liked"], ["feed:liked_reels", "liked_reels"]];
  let hydrated = "";
  function hydrate() {
    if (!S.user || hydrated === uid()) return;
    hydrated = uid();
    const own = read(CK(), {}), v18 = read("loka_v18_you:" + uid(), {});
    const v18At = Number((v18 && (v18.fetchedAt || v18.at)) || 0);
    const ownAt = Number((own && (own.fetchedAt || own.at)) || 0);
    SLOTS.forEach(([ck, prop]) => {
      const fromOwn = Array.isArray(own[prop]) && own[prop].length;
      const src = fromOwn ? own[prop] : v18[prop];
      const ts = fromOwn ? ownAt : v18At;
      if (!App.cacheGet(ck) && Array.isArray(src)) {
        App.remember(src);
        if (App.pageCache && App.pageCache.set) App.pageCache.set(ck, src, ts);
        else App.cacheSet(ck, src);
      }
    });
  }
  function persist() {
    const o = { at: Date.now(), fetchedAt: Date.now() };
    SLOTS.forEach(([ck, prop]) => { const d = App.cacheGet(ck); if (Array.isArray(d)) o[prop] = d.slice(0, 40); });
    write(CK(), o);
  }
  /** Paint cached data at once; refresh only when expired (>= 15m) or forced. */
  function load(ck, tab, cb, force) {
    hydrate();
    try {
      const r = App.swr(ck, () => feed(tab), (d, fromCache) => { if (!fromCache) { persist(); cb(); } }, { force: !!force, fresh: App.TTL_15M || Infinity, skipFreshRender: true, skipRender: true });
      if (r && r.catch) r.catch(() => {});
    } catch (e) { /* ignore */ }
  }
  const cached = (ck) => { const d = App.cacheGet(ck); return Array.isArray(d) ? d : (d && d.data) || []; };
  const playlists = () => read("loka_collections:" + uid(), []);
  const defMeta = () => read("loka_save_defaults:" + uid(), { laterAdd: [], laterHide: [], reelsAdd: [], reelsHide: [] });
  const inLater = (p, dm) => (dm.laterAdd || []).includes(p.id) || (!isReel(p) && !(dm.laterHide || []).includes(p.id));
  const inReels = (p, dm) => (dm.reelsAdd || []).includes(p.id) || (isReel(p) && !(dm.reelsHide || []).includes(p.id));
  const downloads = () => read("loka_downloads:" + uid(), []);
  const thumb = (p) => {
    const raw = App.postThumb ? App.postThumb(p) : "";
    const t = raw && App.cdnUrl ? App.cdnUrl(raw) : raw;
    if (t) return `<img src="${esc(t)}" alt="" loading="lazy" decoding="async">`;
    if (p && p.media_url && (p.type === "video" || isReel(p))) return `<video src="${esc(p.media_url)}#t=0.1" muted preload="metadata" playsinline></video>`;
    return "";
  };

  // ============================================================ shared page chrome
  const head = (title, right) => `<header class="v32-head"><button type="button" class="v32-hb" data-action="v32-back" aria-label="Back">${ic("back", 24)}</button><h1>${esc(title)}</h1>${right || ""}</header>`;
  App.actions["v32-back"] = () => { if (history.length > 1) history.back(); else go("/you"); };
  App.actions["v32-go"] = (el) => go(el.dataset.to);
  const sec = (title, rows, cls) => `<section class="v32-sec ${cls || ""}">${title ? `<h2>${esc(title)}</h2>` : ""}<div class="v32-list">${rows}</div></section>`;
  const note = (t) => `<p class="v32-note">${esc(t)}</p>`;
  const empty = (icn, title, text) => `<div class="v32-empty">${ic(icn, 34)}<b>${esc(title)}</b><p>${esc(text)}</p></div>`;
  const chipRow = (act, items, on) => `<div class="v32-chips hscroll" data-noswipe>${items.map(([k, l]) => `<button type="button" data-nolock data-action="${act}" data-k="${k}" class="${k === on ? "on" : ""}" aria-selected="${k === on ? "true" : "false"}">${l}</button>`).join("")}</div>`;

  const PICKS = {};
  const nav = (r) => `<button type="button" class="v32-row" data-action="v32-go" data-to="${esc(r.to)}">${r.ic ? `<span class="v32-ri">${ic(r.ic)}</span>` : ""}<span class="v32-rl"><b>${esc(r.label)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</span>${r.mark || ""}${r.val ? `<em>${esc(r.val)}</em>` : ""}<span class="v32-ch">${ic("chev", 16)}</span></button>`;
  function rowHtml(r) {
    if (r.t === "n") return nav(r);
    if (r.t === "a") return `<button type="button" class="v32-row ${r.cls || ""}" data-action="${r.act}" ${r.data || ""}>${r.ic ? `<span class="v32-ri">${ic(r.ic)}</span>` : ""}<span class="v32-rl"><b>${esc(r.label)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</span>${r.cls ? "" : `<span class="v32-ch">${ic("chev", 16)}</span>`}</button>`;
    if (r.t === "t") {
      const on = r.srv ? !!r.checked : !!getP(r.k, r.def);
      return `<button type="button" class="v32-row" role="switch" aria-checked="${on}" data-action="v32-tog" data-k="${esc(r.k || "")}" ${r.srv ? `data-srv="${r.srv}" data-on="${r.on}" data-off="${r.off}"` : ""}><span class="v32-rl"><b>${esc(r.label)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</span><span class="v32-sw"></span></button>`;
    }
    const key = r.t === "cs" ? "srv:" + r.f : r.k;
    const cur = r.t === "cs" ? (S.user[r.f] || r.opts[0][0]) : getP(r.k, r.def !== undefined ? r.def : r.opts[0][0]);
    PICKS[key] = r;
    const lab = (r.opts.find((o) => String(o[0]) === String(cur)) || r.opts[0])[1];
    return `<button type="button" class="v32-row" data-action="v32-pick" data-key="${esc(key)}"><span class="v32-rl"><b>${esc(r.label)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</span><em>${esc(lab)}</em><span class="v32-ch">${ic("chev", 16)}</span></button>`;
  }
  const T = (k, label, sub, def) => ({ t: "t", k, label, sub, def: !!def });
  const C = (k, label, opts, def, sub) => ({ t: "c", k, label, opts, def, sub });
  const CS = (f, label, opts, sub) => ({ t: "cs", f, label, opts, sub });
  const N = (label, to, sub, icn, val) => ({ t: "n", label, to, sub, ic: icn, val });
  const A = (label, act, sub, data, icn, cls) => ({ t: "a", label, act, sub, data, ic: icn, cls });
  const WHO = [["everyone", "Everyone"], ["followers", "Followers"], ["nobody", "No one"]];
  const FOLLOW = [["everyone", "Everyone"], ["following", "People you follow"], ["none", "No one"]];

  App.actions["v32-tog"] = (el) => {
    const on = el.getAttribute("aria-checked") === "true";
    if (el.dataset.srv) { patchUser(el.dataset.srv, on ? el.dataset.off : el.dataset.on); return; }
    setP(el.dataset.k, !on); applyA11y(); paintNow();
  };
  App.actions["v32-pick"] = (el) => {
    const r = PICKS[el.dataset.key]; if (!r) return;
    const cur = r.t === "cs" ? (S.user[r.f] || r.opts[0][0]) : getP(r.k, r.def !== undefined ? r.def : r.opts[0][0]);
    const m = modal(`<h3>${esc(r.label)}</h3><div class="v32-opts">${r.opts.map(([v, l]) => `<button type="button" class="v32-opt ${String(v) === String(cur) ? "on" : ""}" data-v="${esc(v)}"><span>${esc(l)}</span><i></i></button>`).join("")}</div>`, { cls: "sheet11 v32-sheet", noFocus: true });
    const box = (m && m.el) || document;
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-v]"); if (!b) return;
      if (m && m.close) m.close();
      if (r.t === "cs") patchUser(r.f, b.dataset.v); else { setP(r.k, b.dataset.v); paintNow(); }
    });
  };

  // ============================================================ time tracking (device only)
  const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const fmtDur = (sec) => { sec = Math.round(sec || 0); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60); return h ? `${h}h ${m}m` : `${m}m`; };
  const TK = () => "loka_v32_time:" + uid();
  let tickAt = Date.now(), limitShown = "", sleepShown = "";
  function track() {
    const now = Date.now();
    if (!S.user || document.hidden) { tickAt = now; return; }
    const d = Math.min(30, (now - tickAt) / 1000); tickAt = now;
    const t = read(TK(), {}), k = dayKey(now);
    t[k] = (t[k] || 0) + d;
    Object.keys(t).sort().slice(0, -35).forEach((x) => delete t[x]);
    write(TK(), t);
    const lim = +getP("t_limit", 0);
    if (lim && t[k] >= lim * 60 && limitShown !== k) { limitShown = k; toast("You've reached your daily limit of " + fmtDur(lim * 60)); }
    if (getP("t_sleep", false) && sleepShown !== k) {
      const h = new Date(now), cur = h.getHours() * 60 + h.getMinutes();
      const toMin = (s) => { const [a, b] = String(s).split(":"); return (+a || 0) * 60 + (+b || 0); };
      const from = toMin(getP("t_from", "23:00")), to = toMin(getP("t_to", "07:00"));
      if (from > to ? (cur >= from || cur < to) : (cur >= from && cur < to)) { sleepShown = k; toast("Sleep mode is on. Time to rest."); }
    }
  }
  setInterval(track, 10000);
  document.addEventListener("visibilitychange", () => { tickAt = Date.now(); });

  // ============================================================ settings: pages
  const SPLASH_ANIM_KEY = "aurora_splash_anim";
  const isSplashAnimOn = () => {
    if (App.splashAnim && typeof App.splashAnim.isEnabled === "function") return App.splashAnim.isEnabled();
    try { return localStorage.getItem(SPLASH_ANIM_KEY) !== "0"; } catch (e) { return true; }
  };
  const setSplashAnimOn = (on) => {
    if (App.splashAnim && typeof App.splashAnim.setEnabled === "function") return App.splashAnim.setEnabled(on);
    try { localStorage.setItem(SPLASH_ANIM_KEY, on ? "1" : "0"); } catch (e) {}
    return isSplashAnimOn();
  };
  const splashAnimRow = () => {
    const on = isSplashAnimOn();
    return `<button type="button" class="v32-row" role="switch" aria-checked="${on}" data-action="v32-splash-tog">`
      + `<span class="v32-ri">${ic("sparkle")}</span>`
      + `<span class="v32-rl"><b>Animated launch screen</b><small>${on ? "Aurora northern lights video reveal at launch" : "Minimal static black Aurora launch screen"}</small></span>`
      + `<span class="v32-sw"></span>`
      + `</button>`;
  };
  App.actions["v32-splash-tog"] = (el) => {
    const next = el.getAttribute("aria-checked") !== "true";
    setSplashAnimOn(next);
    paintNow();
    toast(next ? "Animated launch screen enabled" : "Minimal static launch screen enabled");
  };

  const appearanceHtml = () => (window.LokaMotion && window.LokaMotion.dayDialHtml)
    ? window.LokaMotion.dayDialHtml(false)
    : '<div class="v34-dial-slot" data-v34-dial-slot="card"></div>';
  const PAGES = {
    accounts: () => ({ title: "Accounts Center", body:
      `<div class="v32-acc">${MORVEX}<p>Manage your connected experiences and account settings across Morvex apps.</p></div>`
      + sec("Account settings", [A("Password and security", "open-security", "Two-factor, authenticator vault", "", "key"), A("Personal details", "edit-profile", "Name, bio and photo", "", "user"),
        A("Avatar decor", "v27-locker", "Equip a frame for your photo", 'data-kind="avatar_decor"', "avatar"), A("Nameplate", "v27-locker", "Equip a banner for your chats", 'data-kind="nameplate"', "friends"),
        N("Connected experiences", "/settings/connected", "Accounts on this device", "accounts")].map(rowHtml).join("")) }),
    connected: () => { const accts = read("loka_accounts_v1", []); return { title: "Connected experiences", body:
      `<div class="v32-acc">${MORVEX}<p>Accounts you've signed in to on this device.</p></div>`
      + sec("Aurora accounts", (accts.length ? accts : [S.user]).map((a) => `<div class="v32-row static"><span class="v32-ri">${avatar(a, "s")}</span><span class="v32-rl"><b>${esc(a.display_name || a.username)}</b><small>@${esc(a.username)}${a.id === S.user.id ? " · Active" : ""}</small></span></div>`).join(""))
      + sec("", rowHtml(A("Add account", "open-switcher", "", "", "userplus"))) }; },
    privacy: () => ({ title: "Account privacy", body:
      sec("", rowHtml({ t: "t", srv: "account_privacy", on: "private", off: "public", label: "Private account", sub: S.user.account_privacy === "private" ? "Only people you approve can see your posts, Reels and stories." : "Anyone can see your posts, Reels and stories.", checked: S.user.account_privacy === "private" }))
      + note("When your account is public, anyone can see your posts and follow you. When it's private, new followers need your approval first.")
      + sec("Interactions", rowHtml(CS("who_can_message", "Who can message you", WHO)) + rowHtml(CS("who_can_comment", "Who can comment", WHO))) }),
    storylive: () => ({ title: "Story, live and location", body:
      sec("Story", [N("Hide story and live from", "/settings/hidestory", "People who won't see your stories", "eyeoff", String(people("hidestory").length || "")), C("story_who", "Who can see your story", [["followers", "Followers"], ["close", "Close friends"], ["everyone", "Everyone"]], "followers")].map(rowHtml).join(""))
      + sec("Location", [T("loc_share", "Location sharing", "Allow adding a location to your stories", false)].map(rowHtml).join(""))
      + note("These choices are saved on this device.") }),
    messages: () => ({ title: "Messages and story replies", body:
      sec("", [N("Message requests", "/messages", "Chats from people you don't follow", "msg"), CS("who_can_message", "Who can message you", WHO), C("story_replies", "Story replies", [["everyone", "Everyone"], ["following", "People you follow"], ["off", "Off"]], "everyone")].map(rowHtml).join(""))
      + sec("Focus", rowHtml({ t: "t", srv: "presence_mode", on: "dnd", off: "online", label: "Do Not Disturb", sub: "Silence message, call and Reel alerts and hide online status", checked: S.user.presence_mode === "dnd" })) }),
    tags: () => ({ title: "Tags and mentions", body: sec("", [C("tags_from", "Allow tags from", FOLLOW, "everyone"), C("mentions_from", "Allow @mentions from", FOLLOW, "everyone"), T("tags_approve", "Approve tags manually", "Review tags before they show on your profile", false)].map(rowHtml).join("")) + note("Saved on this device.") }),
    comments: () => ({ title: "Comments", body: sec("", [CS("who_can_comment", "Allow comments from", WHO), T("cm_filter", "Hide offensive comments", "Filter comments that are likely abusive", true), T("cm_pin", "Show pinned comments first", "", true)].map(rowHtml).join("")) }),
    sharing: () => ({ title: "Sharing", body: sec("", [T("sh_story", "Allow sharing to stories", "", true), T("sh_msg", "Allow sharing in messages", "", true), T("sh_link", "Allow sharing as links", "Let people copy a link to your posts", true)].map(rowHtml).join("")) + note("Saved on this device.") }),
    content: () => ({ title: "Content preferences", body: sec("", [C("sensitive", "Sensitive content", [["less", "Less"], ["standard", "Standard"], ["more", "More"]], "standard"), T("suggest", "Suggested posts", "Show posts from accounts you don't follow", true), T("autoplay", "Autoplay on Home", "Play videos in your feed", true)].map(rowHtml).join("")) + note("Saved on this device.") }),
    counts: () => ({ title: "Like and share counts", body: sec("", [T("hide_counts", "Hide like and share counts", "Only you will see the totals on your posts", false), T("hide_counts_others", "Hide counts on other posts", "", false)].map(rowHtml).join("")) + note("Saved on this device.") }),
    downloading: () => ({ title: "Archiving and downloading", body: sec("", [T("dl_wifi", "Download over Wi-Fi only", "", false), C("dl_quality", "Download quality", [["auto", "Auto"], ["720", "720p"], ["480", "480p"]], "auto"), T("save_orig", "Keep a copy of stories in your archive", "", true)].map(rowHtml).join("")) + sec("", rowHtml(N("Downloads", "/lib/downloads", "Videos saved on this device", "download"))) }),
    access: () => ({ title: "Accessibility", body: sec("Appearance", appearanceHtml() + splashAnimRow(), "v34-appearance-sec") + sec("", [T("a_motion", "Reduce motion", "Turn off most animations", false), T("a_large", "Larger text", "Increase text size across the app", false), T("a_contrast", "Higher contrast", "Make secondary text easier to read", false), T("a_captions", "Show captions by default", "", false)].map(rowHtml).join("")) }),
    language: () => ({ title: "Language and translations", body: sec("", [C("lang", "App language", [["en", "English"], ["hi", "Hindi"], ["es", "Spanish"], ["fr", "French"]], "en"), T("auto_translate", "Translate comments", "Show a translate option on comments", true)].map(rowHtml).join("")) + note("The app is shown in English for now. Your choice is saved on this device.") }),
    data: () => ({ title: "Data usage and media quality", body: sec("", [C("media_q", "Media quality", [["auto", "Auto"], ["high", "High"], ["saver", "Data saver"]], "auto"), T("upload_hq", "Upload at the highest quality", "", true), T("data_calls", "Use less data for calls", "", false)].map(rowHtml).join("")) + sec("Storage", rowHtml(A("Clear cached data", "v32-clear", "Frees up space. You stay signed in.", "", "trash"))) }),
    notifications: () => ({ title: "Notifications", body:
      sec("Pause", [T("n_sleep", "Sleep mode", "Mute alerts between your sleep hours", false), T("n_pause", "Pause push notifications", "Stop all alerts on this device", false)].map(rowHtml).join(""))
      + sec("Notify me about", [T("n_msg", "Messages", "", true), T("n_calls", "Calls", "", true), T("n_reels", "Reels", "", true), T("n_channels", "Channels", "", true)].map(rowHtml).join("")) + note("Saved on this device.") }),
  };
  const PPL = { closefriends: ["Close friends", "Only people on this list see stories you share with close friends."], favorites: ["Favorites", "Posts from favorites show higher in your feed."], muted: ["Muted accounts", "You won't see posts or stories from muted accounts. They aren't told."], hidestory: ["Hide story and live from", "These people won't see your stories or live videos."] };
  const people = (key) => getP("ppl_" + key, []);
  let LASTRES = {};
  function pplPage(key) {
    const [title, text] = PPL[key], list = people(key);
    return { title, body: `<div class="v32-search">${ic("search", 18)}<input type="search" placeholder="Search people to add" data-v32-ps="${key}" autocomplete="off"></div><div data-v32-res></div>${note(text + " Saved on this device.")}`
      + sec(list.length + (list.length === 1 ? " person" : " people"), list.length ? list.map((u) => `<div class="v32-row static"><span class="v32-ri">${avatar(u, "s")}</span><span class="v32-rl"><b>${esc(u.display_name || u.username)}</b><small>@${esc(u.username)}</small></span><button type="button" class="v32-mini" data-action="v32-ppl-rm" data-key="${key}" data-u="${esc(u.username)}">Remove</button></div>`).join("") : empty("friends", "No one yet", "Search above to add people.")) };
  }
  App.actions["v32-ppl-add"] = (el) => { const u = LASTRES[el.dataset.u]; if (!u) return; const key = el.dataset.key, l = people(key).filter((x) => x.username !== u.username); l.push({ username: u.username, display_name: u.display_name, avatar_url: u.avatar_url || "" }); setP("ppl_" + key, l); paintNow(); };
  App.actions["v32-ppl-rm"] = (el) => { setP("ppl_" + el.dataset.key, people(el.dataset.key).filter((x) => x.username !== el.dataset.u)); paintNow(); };
  const deb = App.debounce || ((f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; });
  let psearchAc = null;
  const psearch = deb(async (inp) => {
    const key = inp.dataset.v32Ps, rawQ = inp.value, q = (App.normQuery ? App.normQuery(rawQ) : rawQ.trim()), box = $("[data-v32-res]", $("#v32-set"));
    if (!box) return;
    if (psearchAc) { try { psearchAc.abort(); } catch (_) {} }
    if (q.length < 2) { box.innerHTML = ""; return; }
    psearchAc = new AbortController();
    const sig = psearchAc.signal;
    try {
      const r = await api.get("/users/search?q=" + encodeURIComponent(q), { signal: sig }), have = new Set(people(key).map((u) => u.username));
      if (sig.aborted) return;
      LASTRES = {}; (r.users || []).filter((u) => !u.is_me).forEach((u) => { LASTRES[u.username] = u; });
      const hits = Object.values(LASTRES);
      box.innerHTML = hits.length
        ? sec("Results", hits.map((u) => `<div class="v32-row static"><span class="v32-ri">${avatar(u, "s")}</span><span class="v32-rl"><b>${esc(u.display_name || u.username)}</b><small>@${esc(u.username)}</small></span>${have.has(u.username) ? '<small class="v32-done">Added</small>' : `<button type="button" class="v32-mini on" data-action="v32-ppl-add" data-key="${key}" data-u="${esc(u.username)}">Add</button>`}</div>`).join(""))
        : (App.emptyTeach ? App.emptyTeach({ icon: "users", title: `No one matched "${rawQ.trim()}"`, text: "Check spelling or try searching by first name or @handle.", target: `[data-v32-ps="${key}"]` }) : empty("search", "No results", "Try a different name."));
    } catch (e) { if (!e || e.name !== "AbortError") box.innerHTML = ""; }
  }, 300);

  // ---- blocked
  let BLK = null, blkFetched = false;
  function blockedPage() {
    if (BLK === null) {
      const c = App.cacheGet("blocks");
      if (Array.isArray(c)) BLK = c;
    }
    if (!blkFetched) {
      blkFetched = true;
      App.swr("blocks", () => api.get("/blocks").then((r) => r.users || []), (users, fromCache) => {
        BLK = Array.isArray(users) ? users : [];
        if (!fromCache) paintNow();
      }, { fresh: App.TTL_15M || Infinity, skipFreshRender: true, skipRender: BLK !== null }).catch(() => { if (BLK === null) { BLK = []; paintNow(); } });
    }
    if (BLK === null) return { title: "Blocked", body: '<div class="v32-load"></div>' };
    return { title: "Blocked", body: sec(BLK.length + " blocked", BLK.length ? BLK.map((u) => `<div class="v32-row static"><span class="v32-ri">${avatar(u, "s")}</span><span class="v32-rl"><b>${esc(u.display_name)}</b><small>@${esc(u.username)}</small></span><button type="button" class="v32-mini" data-action="v32-unblock" data-u="${esc(u.username)}">Unblock</button></div>`).join("") : empty("ban", "No blocked accounts", "People you block can't find your profile or message you.")) };
  }
  App.actions["v32-unblock"] = async (el) => {
    try { await api.post("/users/block", { username: el.dataset.u, block: false }); BLK = (BLK || []).filter((u) => u.username !== el.dataset.u); App.cacheSet("blocks", BLK); toast("Unblocked @" + el.dataset.u); paintNow(); }
    catch (e) { fail(e, "Couldn't unblock"); }
  };

  // ---- hidden words
  function wordsPage() {
    const ws = getP("words", []);
    return { title: "Hidden Words", body: sec("", [T("hw_on", "Hide comments with these words", "", true), T("hw_dm", "Filter message requests", "", false)].map(rowHtml).join(""))
      + `<form class="v32-add" data-v32-wordform><input name="w" maxlength="30" placeholder="Add a word or phrase" autocomplete="off"><button type="submit" class="v32-mini on">Add</button></form>`
      + sec(ws.length + (ws.length === 1 ? " word" : " words"), ws.length ? `<div class="v32-tags">${ws.map((w) => `<button type="button" data-action="v32-word-rm" data-w="${esc(w)}">${esc(w)}${ic("close", 14)}</button>`).join("")}</div>` : empty("eyeoff", "No hidden words", "Add words you don't want to see in comments.")) + note("Saved on this device.") };
  }
  document.addEventListener("submit", (e) => { const f = e.target.closest && e.target.closest("[data-v32-wordform]"); if (!f) return; e.preventDefault(); const w = f.elements.w.value.trim().toLowerCase(); if (!w) return; const ws = getP("words", []); if (!ws.includes(w)) setP("words", ws.concat(w)); paintNow(); });
  App.actions["v32-word-rm"] = (el) => { setP("words", getP("words", []).filter((w) => w !== el.dataset.w)); paintNow(); };
  App.actions["v32-clear"] = () => { try { if (window.caches) caches.keys().then((ks) => ks.forEach((k) => caches.delete(k))); localStorage.removeItem(CK()); } catch (e) { /* ignore */ } toast("Cached data cleared"); };

  // ---- request verification (blue tick)
  const V_CATS = ["Creator", "Artist", "Music", "Gaming", "Brand", "Public Figure"];
  let VRF = null, vrfFetched = false, VCAT = "Creator";
  const vSeal = (cls) => `<span class="v35-seal${cls ? " " + cls : ""}">${App.verifiedBadge({ is_official: true })}</span>`;
  const vStatic = (label, value) => value ? `<div class="v32-row static"><span class="v32-rl"><b>${esc(label)}</b><small>${esc(value)}</small></span></div>` : "";
  function verifyPage() {
    if (!vrfFetched) {
      vrfFetched = true;
      App.swr("verif:me", () => api.get("/verification/my-status"), (d, fromCache) => {
        VRF = d || { is_official: false, is_verified: false, request: null };
        if (!fromCache) paintNow();
      }, { fresh: App.TTL_15M || Infinity, skipFreshRender: true, skipRender: VRF !== null }).catch(() => { if (VRF === null) { VRF = { is_official: false, is_verified: false, request: null }; paintNow(); } });
    }
    if (VRF === null) return { title: "Request verification", body: '<div class="v32-load"></div>' };
    const req = VRF.request || null, on = !!(VRF.is_official === true || App.verifiedBadge(S.user));
    if (on) return { title: "Request verification", body:
      `<section class="v32-hero v35-vhero">${vSeal("glow")}<h2>Your account is verified</h2><p>Your profile shows the official blue tick so people know this is the real you.</p></section>`
      + note("Your blue tick stays with your account if you change your display name or photo.") };
    if (req && req.status === "pending") return { title: "Request verification", body:
      `<section class="v32-hero v35-vhero">${vSeal()}<h2>Application under review</h2><p>We've received your application${req.category ? " for " + esc(req.category) : ""}. We'll add the blue tick to your profile once it's approved.</p></section>`
      + sec("Your application", vStatic("Known as", req.full_name) + vStatic("Category", req.category) + vStatic("Why you", req.reason) + vStatic("Link", req.proof_link)) };
    const form = `<form class="v35-form" data-form="vrf-apply">
      <div class="field"><label for="v35-name">Full name / Known as</label><input id="v35-name" name="full_name" maxlength="80" value="${esc(S.user.display_name || "")}" placeholder="Your full name or the name you're known by" autocomplete="name"></div>
      <div class="field"><label>Category</label><div class="v32-chips hscroll" data-noswipe>${V_CATS.map((c) => `<button type="button" data-nolock data-action="vrf-cat" data-k="${c}" class="${c === VCAT ? "on" : ""}" aria-selected="${c === VCAT}">${c}</button>`).join("")}</div></div>
      <div class="field"><label for="v35-reason">Why should you be verified?</label><textarea id="v35-reason" name="reason" maxlength="1000" required placeholder="Tell us about yourself and what makes your account noteworthy"></textarea></div>
      <div class="field"><label for="v35-link">Social / Portfolio link (optional)</label><input id="v35-link" name="proof_link" maxlength="300" inputmode="url" placeholder="https://" autocomplete="url"></div>
      <button type="submit" class="v32-cta">Submit application</button>
    </form>`;
    return { title: "Request verification", body:
      `<section class="v32-hero v35-vhero">${vSeal()}<h2>Get verified</h2><p>Request the official blue tick so people know your account is authentic. We review every application by hand.</p></section>`
      + (req && req.status === "rejected" ? note("Your last application wasn't approved. You can apply again with more detail.") : "")
      + form };
  }
  App.actions["vrf-cat"] = (el) => { VCAT = el.dataset.k; paintNow(); };
  App.forms["vrf-apply"] = async (_form, data) => {
    const reason = String(data.reason || "").trim();
    if (!reason) { toast("Tell us why you should be verified"); return; }
    try {
      const payload = { full_name: String(data.full_name || "").trim(), category: VCAT, reason, proof_link: String(data.proof_link || "").trim() };
      const r = await api.post("/verification/apply", payload);
      VRF = { is_official: false, is_verified: false, request: r.request || { status: "pending", ...payload } };
      toast("Application submitted");
      paintNow();
    } catch (e) { fail(e, "Couldn't submit your application"); }
  };

  const sfxState = () => (App.seasonalFx ? App.seasonalFx.resolved() : { enabled: true, mode: "auto", season: "none", meta: null, auto: { season: "none", meta: null, tz: "", hemisphere: "" } });
  const seasonSubLabel = () => {
    const st = sfxState();
    if (!st.enabled) return "Off";
    const sName = (st.meta && st.meta.label) || "Active";
    return st.mode === "auto" ? `Auto · ${sName}` : sName;
  };
  function seasonPage() {
    const st = sfxState(), auto = st.auto || {};
    const modes = [
      ["auto", "Auto (Location & Date)", `Detected: ${(auto.meta && auto.meta.label) || "Seasonal"} · ${auto.tz || "Local"} (${auto.hemisphere || "Auto"})`],
      ["winter", "Winter — Snowfall", "Crisp rotating 6-point snowflake crystals"],
      ["spring", "Spring — Soft Wind", "Delicate blossom petals & curved spring leaves"],
      ["monsoon", "Monsoon — Rain", "Sleek tapered diagonal raindrops"],
      ["autumn", "Autumn — Falling Leaves", "Warm amber & crimson tumbling maple leaves"],
    ];
    return {
      title: "Seasonal Chat Effects",
      body: sec("", `<button type="button" class="v32-row" role="switch" aria-checked="${st.enabled}" data-action="v32-sfx-tog">
          <span class="v32-ri">${ic("sparkle")}</span>
          <span class="v32-rl"><b>Seasonal Chat Effects</b><small>${st.enabled ? "Playing behind chat bubbles above your wallpaper" : "Turned off across all chats"}</small></span>
          <span class="v32-sw"></span>
        </button>`)
        + sec("Season selection", modes.map(([val, label, sub]) => `<button type="button" class="v32-opt ${st.mode === val ? "on" : ""}" data-action="v32-sfx-mode" data-mode="${val}">
          <span class="v32-rl"><b>${esc(label)}</b><small>${esc(sub)}</small></span><i></i>
        </button>`).join(""))
        + note("Applies globally across 1-on-1, Group, and Channel chats behind message bubbles.")
    };
  }
  App.actions["v32-sfx-tog"] = (el) => {
    const next = el.getAttribute("aria-checked") !== "true";
    if (App.seasonalFx) App.seasonalFx.setEnabled(next);
    paintNow();
    toast(next ? `Seasonal Chat Effects: ${(sfxState().meta && sfxState().meta.label) || "On"}` : "Seasonal Chat Effects turned off");
  };
  App.actions["v32-sfx-mode"] = (el) => {
    const mode = el.dataset.mode || "auto";
    if (App.seasonalFx) App.seasonalFx.setMode(mode);
    paintNow();
    const st = sfxState();
    toast(mode === "auto" ? `Auto season: ${(st.meta && st.meta.label) || "Updated"}` : `Season set to ${(st.meta && st.meta.label) || mode}`);
  };
  function timePage() {
    const t = read(TK(), {}), now = Date.now(), days = [];
    for (let i = 6; i >= 0; i--) { const d = new Date(now - i * 86400000); days.push({ k: dayKey(d), l: d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 3), s: t[dayKey(d)] || 0 }); }
    const avg = days.reduce((a, d) => a + d.s, 0) / 7, max = Math.max(60, ...days.map((d) => d.s)), lim = String(getP("t_limit", "0"));
    const bars = days.map((d, i) => `<div class="v32-bar ${i === 6 ? "today" : ""}"><span style="height:${Math.max(3, (d.s / max) * 100)}%" title="${fmtDur(d.s)}"></span><small>${d.l}</small></div>`).join("");
    const limRow = C("t_limit", "Daily limit", [["0", "Off"], ["15", "15 minutes"], ["30", "30 minutes"], ["60", "1 hour"], ["120", "2 hours"], ["180", "3 hours"]], lim, "Get a reminder when you reach it");
    return { title: "Time management", body: `<div class="v32-chart"><b>${fmtDur(avg)}</b><small>Daily average this week</small><div class="v32-bars" role="img" aria-label="Time spent per day">${bars}</div></div>`
      + sec("", rowHtml(limRow))
      + sec("Sleep mode", rowHtml(T("t_sleep", "Sleep mode", "Remind me to rest during these hours", false))
        + `<label class="v32-row"><span class="v32-rl"><b>From</b></span><input type="time" data-v32-time="t_from" value="${esc(getP("t_from", "23:00"))}"></label><label class="v32-row"><span class="v32-rl"><b>Until</b></span><input type="time" data-v32-time="t_to" value="${esc(getP("t_to", "07:00"))}"></label>`)
      + note("Usage is measured on this device only.") };
  }
  document.addEventListener("change", (e) => { const i = e.target.closest && e.target.closest("[data-v32-time]"); if (i) setP(i.dataset.v32Time, i.value); });

  // ---- saved
  const SV = { tab: "all" };
  function savedPage() {
    const saved = cached("feed:saved"), cols = playlists();
    const byId = new Map(saved.map((p) => [p.id, p]));
    const list = SV.tab === "reels" ? saved.filter((p) => isReel(p)) : SV.tab === "posts" ? saved.filter((p) => !isReel(p)) : saved;
    const colTile = (c) => { const ps = c.ids.map((id) => byId.get(id) || pcache().get(id)).filter(Boolean).slice(0, 4); return `<button type="button" class="v32-col" data-action="v32-go" data-to="/lib/pl/${esc(c.id)}"><span class="v32-mos">${ps.map((p) => `<i>${thumb(p)}</i>`).join("")}</span><b>${esc(c.name)}</b><small>${c.ids.length} saved</small></button>`; };
    const all = `<button type="button" class="v32-col" data-action="v32-sv-tab" data-k="all"><span class="v32-mos">${saved.slice(0, 4).map((p) => `<i>${thumb(p)}</i>`).join("")}</span><b>All saved</b><small>${saved.length} items</small></button>`;
    const add = `<button type="button" class="v32-col new" data-action="v32-newcol"><span class="v32-mos">${ic("plus", 28)}</span><b>New collection</b><small>&nbsp;</small></button>`;
    const grid = (ps) => ps.length ? `<div class="v32-g3">${ps.map((p) => `<button type="button" class="v32-gi" data-action="open-post" data-id="${esc(p.id)}">${thumb(p)}${isReel(p) ? `<em>${ic("play", 14)}</em>` : ""}</button>`).join("")}</div>` : empty("bookmark", "Nothing saved yet", "Tap the bookmark on any video, Reel or post to keep it here.");
    return { title: "Saved", body: `<div class="v32-sh"><h2>Collections</h2></div><div class="v32-colrows hscroll" data-noswipe>${all}${cols.map(colTile).join("")}${add}</div>`
      + chipRow("v32-sv-tab", [["all", "All"], ["collections", "Collections"], ["reels", "Reels"], ["posts", "Posts"]], SV.tab)
      + (SV.tab === "collections" ? (cols.length ? `<div class="v32-colgrid">${cols.map(colTile).join("")}</div>` : empty("bookmark", "No collections", "Group what you save into collections.")) : grid(list)) };
  }
  App.actions["v32-sv-tab"] = (el) => { SV.tab = el.dataset.k; paintNow(); };
  App.actions["v32-newcol"] = () => {
    const m = modal(`<h3>New collection</h3><form data-v32-colform><div class="field"><input name="n" maxlength="60" placeholder="Collection name" autocomplete="off" required></div><div class="modal-actions"><button class="btn primary" type="submit">Create</button></div></form>`, { cls: "sheet11 v32-sheet" });
    m.el.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); const n = e.target.elements.n.value.trim(); if (!n) return; write("loka_collections:" + uid(), playlists().concat({ id: "c" + Date.now().toString(36), name: n, ids: [] })); m.close(); paintNow(); toast("Collection created"); });
  };

  // ---- archive
  const AR = { tab: "grid", month: new Date(new Date().getFullYear(), new Date().getMonth(), 1) };
  const stories = () => cached("mine:all").filter((p) => p.type === "story").sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  function archivePage() {
    const st = stories();
    let body;
    if (AR.tab === "grid") body = st.length ? `<div class="v32-g3 tall">${st.map((p) => `<button type="button" class="v32-gi" data-action="v32-story" data-id="${esc(p.id)}">${thumb(p)}<em class="d">${p.created_at ? new Date(p.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : ""}</em></button>`).join("")}</div>` : empty("archive", "No stories yet", "Stories you share are kept here, only visible to you.");
    else if (AR.tab === "highlights") {
      const hl = getP("highlights", []);
      body = `<div class="v32-hls">${hl.map((h) => { const c = h.ids.map((id) => pcache().get(id)).filter(Boolean)[0]; return `<button type="button" class="v32-hl" data-action="v32-story" data-id="${esc(h.ids[0] || "")}"><span>${c ? thumb(c) : ic("hl", 26)}</span><b>${esc(h.name)}</b></button>`; }).join("")}<button type="button" class="v32-hl new" data-action="v32-hl-new"><span>${ic("plus", 26)}</span><b>New</b></button></div>` + (hl.length ? "" : note("Highlights keep your favorite stories on your profile."));
    } else if (AR.tab === "calendar") {
      const y = AR.month.getFullYear(), mo = AR.month.getMonth(), first = new Date(y, mo, 1).getDay(), n = new Date(y, mo + 1, 0).getDate(), byDay = {};
      st.forEach((p) => { const d = new Date(p.created_at); if (d.getFullYear() === y && d.getMonth() === mo) (byDay[d.getDate()] = byDay[d.getDate()] || []).push(p); });
      let cells = ""; for (let i = 0; i < first; i++) cells += "<span></span>";
      for (let d = 1; d <= n; d++) { const ps = byDay[d]; cells += ps ? `<button type="button" class="v32-day has" data-action="v32-story" data-id="${esc(ps[0].id)}"><i>${thumb(ps[0])}</i><b>${d}</b></button>` : `<span class="v32-day"><b>${d}</b></span>`; }
      body = `<div class="v32-calh"><button type="button" data-action="v32-cal" data-d="-1" aria-label="Previous month">${ic("back", 20)}</button><b>${AR.month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</b><button type="button" data-action="v32-cal" data-d="1" aria-label="Next month">${ic("chev", 20)}</button></div><div class="v32-dow">${["S", "M", "T", "W", "T", "F", "S"].map((x) => `<span>${x}</span>`).join("")}</div><div class="v32-cal">${cells}</div>`;
    } else body = `<div class="v32-map">${ic("pin", 40)}<b>No locations yet</b><p>Stories you tag with a place will show on this map.</p></div>`;
    return { title: "Stories archive", body: chipRow("v32-arc", [["grid", ic("grid", 18) + "<span>Grid</span>"], ["highlights", ic("hl", 18) + "<span>Highlights</span>"], ["calendar", ic("cal", 18) + "<span>Calendar</span>"], ["map", ic("pin", 18) + "<span>Map</span>"]], AR.tab).replace("v32-chips", "v32-chips icons") + body };
  }
  App.actions["v32-arc"] = (el) => { AR.tab = el.dataset.k; paintNow(); };
  App.actions["v32-cal"] = (el) => { AR.month = new Date(AR.month.getFullYear(), AR.month.getMonth() + (+el.dataset.d), 1); paintNow(); };
  App.actions["v32-story"] = (el) => { if (!el.dataset.id) return; const a = App.actions["open-story"]; if (a) a({ dataset: { id: S.user.id, user: S.user.id } }); else toast("Open your profile to view stories"); };
  App.actions["v32-hl-new"] = () => {
    const st = stories(); if (!st.length) { toast("Share a story first"); return; }
    const m = modal(`<h3>New highlight</h3><form data-v32-hlform><div class="field"><input name="n" maxlength="30" placeholder="Highlight name" required autocomplete="off"></div><div class="v32-pick">${st.map((p) => `<label class="v32-pk"><input type="checkbox" value="${esc(p.id)}">${thumb(p)}<i></i></label>`).join("")}</div><div class="modal-actions"><button class="btn primary" type="submit">Create</button></div></form>`, { cls: "sheet11 v32-sheet", noFocus: true });
    m.el.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); const ids = $$("input:checked", m.el).map((i) => i.value), n = e.target.elements.n.value.trim(); if (!ids.length || !n) { toast("Name it and pick a story"); return; } setP("highlights", getP("highlights", []).concat({ id: "h" + Date.now().toString(36), name: n, ids })); m.close(); paintNow(); });
  };

  // ---- activity
  const ACT = [["likes", "heart", "Likes"], ["comments", "comment", "Comments"], ["reposts", "share", "Reposts"], ["tags", "at", "Tags"], ["deleted", "trash", "Recently deleted"], ["archived", "archive", "Archived"], ["posts", "grid", "Posts"], ["reels", "play", "Reels"], ["watch", "clock", "Watch history"], ["account", "user", "Account history"], ["searches", "search", "Recent searches"]];
  const vrow = (p, extra, lead) => `<div class="v32-vr" data-action="open-post" data-id="${esc(p.id)}">${lead || ""}<div class="v32-th">${thumb(p)}${p.duration && App.dur ? `<span class="v32-dur">${App.dur(p.duration)}</span>` : ""}</div><div class="v32-vm"><b>${esc(titleOf(p))}</b><small>${esc(creatorOf(p))}</small><small>${App.num ? App.num(p.views || 0) : p.views || 0} views${p.created_at && App.timeAgo ? " · " + App.timeAgo(p.created_at) : ""}</small></div>${extra !== undefined ? extra : `<button type="button" class="v32-dots" data-action="v30-more" data-id="${esc(p.id)}" aria-label="More options">${ic("dots", 22)}</button>`}</div>`;
  const postRows = (ps, none) => ps.length ? `<div class="v32-vrs">${ps.map((p) => vrow(p)).join("")}</div>` : none;
  function activityPage(k) {
    if (!k) return { title: "Your activity", body: sec("", ACT.map(([id, i, l]) => rowHtml(N(l, id === "watch" ? "/history" : id === "archived" ? "/settings/archive" : "/settings/activity/" + id, "", i))).join("")) };
    const title = (ACT.find((a) => a[0] === k) || [0, 0, "Activity"])[2];
    const mine = cached("mine:all");
    if (k === "likes") return { title, body: postRows(cached("feed:liked").concat(cached("feed:liked_reels")), empty("heart", "No likes yet", "Posts you like show up here.")) };
    if (k === "posts") return { title, body: postRows(mine.filter((p) => p.type !== "story" && !isReel(p)), empty("grid", "No posts yet", "Videos and photos you share show up here.")) };
    if (k === "reels") return { title, body: postRows(mine.filter(isReel), empty("play", "No Reels yet", "Reels you share show up here.")) };
    if (k === "searches") { const s = getP("searches", []); return { title, body: s.length ? sec("", s.map((q) => `<div class="v32-row static"><span class="v32-ri">${ic("search")}</span><span class="v32-rl"><b>${esc(q)}</b></span></div>`).join("")) + `<button type="button" class="v32-link" data-action="v32-clr-s">Clear all</button>` : empty("search", "No recent searches", "Things you search for show up here.") }; }
    const none = { comments: ["comment", "No comments yet", "Comments you write will be listed here."], reposts: ["share", "No reposts yet", "Reels you repost will be listed here."], tags: ["at", "No tags yet", "Posts you're tagged in will be listed here."], deleted: ["trash", "Nothing recently deleted", "Deleted posts and stories appear here."], account: ["user", "No account changes", "Changes to your name, photo and bio will be listed here."] }[k] || ["activity", "Nothing here yet", ""];
    return { title, body: empty(none[0], none[1], none[2]) };
  }
  App.actions["v32-clr-s"] = () => { setP("searches", []); paintNow(); };
  document.addEventListener("keydown", (e) => { if (e.key !== "Enter") return; const i = e.target; if (!i || !i.matches || !i.matches("#view input[type=search]") || i.closest("#v32-set")) return; const q = i.value.trim(); if (q.length < 2) return; setP("searches", [q].concat(getP("searches", []).filter((x) => x !== q)).slice(0, 20)); });

  // ---- hub
  let hubQ = "";
  function hubBody() {
    const u = S.user, prem = !!(u.is_platform_premium || u.is_premium || u.is_admin || (App.isPremium && App.isPremium(u)));
    const R = (label, to, icn, val, sub) => rowHtml(N(label, to, sub, icn, val));
    const vrfSub = App.verifiedBadge(u) ? "Your account is verified" : "Apply for the official blue tick";
    const vrfBadge = App.verifiedBadge({ is_official: true });
    return `<div class="v32-search">${ic("search", 18)}<input type="search" placeholder="Search" data-v32-q value="${esc(hubQ)}" autocomplete="off"></div>`
      + sec("Your account", rowHtml({ t: "n", label: "Accounts Center", to: "/settings/accounts", ic: "accounts", sub: "Password, security, personal details, connected experiences", mark: MORVEX })
        + `<button type="button" class="v32-row" data-action="v32-go" data-to="/settings/verify"><span class="v32-ri">${vrfBadge}</span><span class="v32-rl"><b>Request verification</b><small>${esc(vrfSub)}</small></span><span class="v32-ch">${ic("chev", 16)}</span></button>`)
      + sec("How you use Aurora", [R("Saved", "/settings/saved", "bookmark"), R("Archive", "/settings/archive", "archive"), R("Your activity", "/settings/activity", "activity"), R("Notifications", "/settings/notifications", "bell"), R("Time management", "/settings/time", "clock")].join(""))
      + sec("Subscriptions", R("Aurora Premium", "/premium", "crown", prem ? "Subscribed" : "Not subscribed"))
      + sec("Who can see your content", [R("Account privacy", "/settings/privacy", "lock", u.account_privacy === "private" ? "Private" : "Public"), R("Close friends", "/settings/closefriends", "friends", String(people("closefriends").length || "")), R("Blocked", "/settings/blocked", "ban"), R("Story, live and location", "/settings/storylive", "pin")].join(""))
      + sec("How others can interact with you", [R("Messages and story replies", "/settings/messages", "msg"), R("Tags and mentions", "/settings/tags", "at"), R("Comments", "/settings/comments", "comment"), R("Sharing", "/settings/sharing", "share"), R("Hidden Words", "/settings/words", "eyeoff")].join(""))
      + sec("What you see", [R("Favorites", "/settings/favorites", "star"), R("Muted accounts", "/settings/muted", "mute"), R("Content preferences", "/settings/content", "sliders"), R("Like and share counts", "/settings/counts", "heart", getP("hide_counts", false) ? "Hidden" : "")].join(""))
      + sec("Appearance", appearanceHtml() + splashAnimRow(), "v34-appearance-sec")
      + sec("Your app and media", [R("Seasonal Chat Effects", "/settings/season", "sparkle", seasonSubLabel()), R("Archiving and downloading", "/settings/downloading", "download"), R("Accessibility", "/settings/access", "access"), R("Language and translations", "/settings/language", "globe"), R("Data usage and media quality", "/settings/data", "data")].join(""))
      + sec("More", rowHtml(N("Advanced settings", "/settings-classic", "Encryption keys, AI tools & restricted accounts", "shield")))
      + sec("Login", rowHtml(A("Add account", "open-switcher", "", "", "userplus")) + rowHtml(A("Log out", "logout", "", "", "logout", "danger")));
  }
  function filterHub(q) {
    hubQ = q;
    const norm = App.normQuery ? App.normQuery(q) : q.trim().toLowerCase();
    const box = $("#v32-set"); if (!box) return;
    let totalHits = 0;
    $$(".v32-sec", box).forEach((s) => {
      let any = false;
      const secHeading = s.querySelector(":scope > h2");
      const secTitle = secHeading ? secHeading.textContent : "";
      $$(".v32-row, .v34-dial-card, .v34-dial-slot", s).forEach((r) => {
        const isDial = r.classList.contains("v34-dial-card") || r.classList.contains("v34-dial-slot");
        const hay = isDial ? `${secTitle} ${r.textContent} Day Dial Auto System Default Dark Light Theme Appearance` : r.textContent;
        const hit = !norm || (App.fuzzyMatch ? App.fuzzyMatch(hay, q) : hay.toLowerCase().includes(norm));
        r.hidden = !hit;
        if (hit) { any = true; totalHits++; }
      });
      s.hidden = !any;
    });
    const body = $(".v32-body", box);
    if (!body) return;
    const oldEmpty = $(".v34-hub-empty", body);
    if (norm && totalHits === 0) {
      const html = `<div class="v34-hub-empty">${App.emptyTeach
        ? App.emptyTeach({ icon: "search", title: `No settings matched "${q.trim()}"`, text: "Try searching by feature or pick one of these common topics:", chips: ["Privacy", "Saved", "Notifications", "Day Dial"], target: "[data-v32-q]" })
        : empty("search", "No matching settings", "Try another keyword.")}</div>`;
      if (oldEmpty) oldEmpty.outerHTML = html;
      else body.insertAdjacentHTML("beforeend", html);
    } else if (oldEmpty) {
      oldEmpty.remove();
    }
  }
  const hubSearchDeb = deb((v) => filterHub(v), 300);
  document.addEventListener("input", (e) => {
    const t = e.target; if (!t || !t.matches) return;
    if (t.matches("[data-v32-q]")) hubSearchDeb(t.value);
    else if (t.matches("[data-v32-ps]")) psearch(t);
  });

  // ---- settings route
  let key = "", lastHtml = "", cur = { args: [] };
  function screen(args) {
    const [a, b] = args;
    if (!a) return { title: "Settings and activity", body: hubBody(), hub: true };
    if (a === "saved") return savedPage();
    if (a === "archive") return archivePage();
    if (a === "activity") return activityPage(b);
    if (a === "time") return timePage();
    if (a === "season") return seasonPage();
    if (a === "blocked") return blockedPage();
    if (a === "words") return wordsPage();
    if (a === "verify") return verifyPage();
    if (PPL[a]) return pplPage(a);
    if (PAGES[a]) return PAGES[a]();
    return { title: "Settings and activity", body: hubBody(), hub: true };
  }
  function paintSettings() {
    const box = $("#v32-set"); if (!box || !S.user) return;
    const k = cur.args.join("/");
    const sc = screen(cur.args), html = head(sc.title) + `<div class="v32-body">${sc.body}</div>`;
    const routeChanged = k !== key;
    if (routeChanged) { key = k; lastHtml = ""; window.scrollTo(0, 0); }
    let changed = false;
    if (html !== lastHtml) {
      const ae = document.activeElement, keep = ae && ae.matches && ae.matches("input[data-v32-ps]") ? ae : null;
      const winY = window.scrollY || 0;
      box.innerHTML = html;
      lastHtml = html;
      changed = true;
      if (!routeChanged && winY > 0) window.scrollTo(0, winY);
      if (keep) { const n = $(`[data-v32-ps="${keep.dataset.v32Ps}"]`, box); if (n) { n.value = keep.value; n.focus(); } }
    }
    if (sc.hub && hubQ) filterHub(hubQ);
    if (changed) wireSavedSwipe(box);
  }
  const pendingUnsave = new Map();
  function wireSavedSwipe(box) {
    if (!box || cur.args[0] !== "saved" || !window.LokaMotion || !window.LokaMotion.wireSwipeHost) return;
    $$(".v32-gi[data-id]", box).forEach((tile) => {
      window.LokaMotion.wireSwipeHost(tile, {
        label: "Remove",
        onDelete: (host) => {
          const pid = host.dataset.id;
          const saved = cached("feed:saved").slice();
          const idx = saved.findIndex((p) => p && p.id === pid);
          if (idx < 0) return;
          const removed = saved[idx];
          const next = saved.filter((p) => p && p.id !== pid);
          App.cacheSet("feed:saved", next);
          persist();
          if (removed) removed.saved = false;
          if (pendingUnsave.has(pid)) clearTimeout(pendingUnsave.get(pid));
          const commitTimer = setTimeout(() => {
            pendingUnsave.delete(pid);
            api.post("/posts/save", { post_id: pid }).catch(() => {});
          }, 5000);
          pendingUnsave.set(pid, commitTimer);
          const finish = () => { lastHtml = ""; paintSettings(); };
          if (App.collapseAndRemove) App.collapseAndRemove(host, finish);
          else finish();
          if (App.toastUndo) {
            App.toastUndo("Removed from Saved", () => {
              if (pendingUnsave.has(pid)) { clearTimeout(pendingUnsave.get(pid)); pendingUnsave.delete(pid); }
              const curList = cached("feed:saved").slice();
              if (!curList.some((p) => p && p.id === pid)) {
                curList.splice(Math.min(idx, curList.length), 0, removed);
                if (removed) removed.saved = true;
                App.cacheSet("feed:saved", curList);
                persist();
              }
              lastHtml = "";
              paintSettings();
            });
          }
        },
      });
    });
  }
  const clearScrollLocks = () => {
    const modalOpen = !!document.querySelector(".modal-back:not(.v34-closing), .drawer-back:not(.v34-closing), #loka-cam, .story-view");
    document.documentElement.classList.remove("v34-subpage-lock");
    document.body.classList.remove("v34-subpage-lock", "v31-fs-open");
    const els = [
      ...(modalOpen ? [] : [document.documentElement, document.body]),
      $("#app"), $("#main"), $("#view"),
      $("#v32-set"), $("#v32-lib"), $("#v32-prem"),
      ...$$(".v32-page"),
    ];
    els.forEach((el) => {
      if (!el || !el.style) return;
      if (el.style.overflow === "hidden") el.style.overflow = "";
      if (el.style.overflowY === "hidden") el.style.overflowY = "";
      if (el.style.height === "100%" || el.style.height === "100dvh") el.style.height = "";
    });
  };
  const paintNow = () => { const r = route(); if (r === "settings") paintSettings(); else if (r === "lib") paintLib(); else if (r === "premium") paintPremium(); };
  const legacy = App.routes.settings;
  if (legacy && !App.routes["settings-classic"]) App.routes["settings-classic"] = legacy;
  App.routes.settings = {
    mount(p) { p.innerHTML = '<div class="v32-page" id="v32-set"></div>'; },
    show(ctx) {
      clearScrollLocks();
      cur = { args: (ctx.args || []).slice() };
      hydrate(); applyA11y(); paintSettings();
      const a = cur.args[0], b = cur.args[1];
      if (a === "saved") load("feed:saved", "saved", paintNow);
      if (a === "archive") load("mine:all", "mine", paintNow);
      if (a === "activity") { if (b === "likes") { load("feed:liked", "liked", paintNow); load("feed:liked_reels", "liked_reels", paintNow); } else if (b === "posts" || b === "reels") load("mine:all", "mine", paintNow); }
      if (a === "blocked") blkFetched = false;
      if (a === "verify") vrfFetched = false;
    },
  };

  // ============================================================ Premium
  const PLANS = [["individual", "Individual", "₹149", "1 account, all Premium features"], ["family", "Family", "₹299", "Up to 5 members in one household"], ["two", "Two-person", "₹199", "Share Premium with one other person"], ["lite", "Premium Lite", "₹89", "Ad-free videos, without the extras"]];
  const FEATS = [["ad", "Stream without ads or interruptions", "Watch videos and Reels with no ad breaks."], ["bg", "Background play", "Keep audio playing when you leave the app or lock your screen."], ["hd", "1GB uploads and HD quality", "Upload bigger files and watch in the highest quality."], ["avatar", "Exclusive Avatar Decors and Nameplates", "Unlock premium frames and banners for your profile and chats."], ["sparkle", "On-demand AI summaries", "Ask for a summary of any video in one tap."]];
  const CMP = [["Ad-free videos and Reels", 0, 1, 1], ["Background play", 0, 0, 1], ["1GB uploads and HD quality", 0, 0, 1], ["Premium Avatar Decors and Nameplates", 0, 0, 1], ["On-demand AI summaries", 0, 1, 1], ["Downloads", 1, 1, 1]];
  const FAQ = [["What's included in Aurora Premium?", "Ad-free viewing, background play, 1GB uploads in HD, exclusive Avatar Decors and Nameplates, and on-demand AI summaries. Premium Lite covers ad-free viewing and AI summaries."], ["How do the shared plans work?", "Family covers up to 5 people in one household. Two-person covers you and one other person. Each member keeps their own account and library."], ["Can I switch or cancel?", "You can change plans or cancel from this page at any time once checkout is live. Your Premium features stay active until the end of the billing period."], ["Is checkout available yet?", "Not yet. Choosing a plan is a preview for now, and no payment is taken."]];
  const PR = { plan: "individual" };
  function premiumBody() {
    const prem = !!(S.user && (S.user.is_platform_premium || S.user.is_premium || S.user.is_admin || (App.isPremium && App.isPremium()))), plan = PLANS.find((p) => p[0] === PR.plan);
    const activeCol = PR.plan === "lite" ? 2 : 3;
    const cell = (v, colIdx) => v
      ? `<td class="y${colIdx === activeCol ? " v34-col-on" : ""}" aria-label="Included">${ic("check", 18)}</td>`
      : `<td class="n${colIdx === activeCol ? " v34-col-on" : ""}" aria-label="Not included">&ndash;</td>`;
    return head("Get Aurora Premium") + `<div class="v32-body v32-prem">
      <section class="v32-hero"><h2>Watch, create and chat without limits.</h2><p>Aurora Premium removes ads, plays in the background and unlocks the full creator toolkit.</p>
        <button type="button" class="v32-cta" data-action="v32-getprem">${prem ? "You're subscribed" : "Get Aurora Premium"}</button><small>${esc(plan[1])} plan from ${esc(plan[2])} a month</small></section>
      <div class="v32-plans" role="radiogroup" aria-label="Choose a plan">${PLANS.map(([id, n, price, d]) => `<button type="button" class="v32-plan ${id === PR.plan ? "on" : ""}${id === "individual" ? " popular" : ""}" role="radio" aria-checked="${id === PR.plan}" data-action="v32-plan" data-k="${id}">${id === "individual" ? '<span class="v32-pop-badge">Most Popular</span>' : ""}<span class="v32-rd"></span><span class="v32-rl"><b>${esc(n)}</b><small>${esc(d)}</small></span><em>${esc(price)}<small>/month</small></em></button>`).join("")}</div>
      <div class="v32-sh"><h2>Everything you get</h2></div>
      <div class="v32-feats hscroll" data-noswipe>${FEATS.map(([i, t, d], n) => `<article class="v32-feat f${n}"><span>${ic(i, 26)}</span><b>${esc(t)}</b><p>${esc(d)}</p></article>`).join("")}</div>
      <div class="v32-sh"><h2>Compare memberships</h2></div>
      <div class="v32-tblw" role="region" aria-label="Membership comparison table"><table class="v32-tbl"><thead><tr><th scope="col">Feature</th><th scope="col">Free</th><th scope="col" class="${activeCol === 2 ? "v34-col-on" : ""}">Lite</th><th scope="col" class="${activeCol === 3 ? "v34-col-on" : ""}">Premium</th></tr></thead><tbody>${CMP.map(([l, a, b, c]) => `<tr><th scope="row">${esc(l)}</th>${cell(a, 1)}${cell(b, 2)}${cell(c, 3)}</tr>`).join("")}</tbody></table></div>
      <div class="v32-sh"><h2>Your questions, answered</h2></div>
      <div class="v32-faqs">${FAQ.map(([q, a]) => `<details class="v32-faq"><summary>${esc(q)}${ic("down", 20)}</summary><p>${esc(a)}</p></details>`).join("")}</div>
      <p class="v32-note">Aurora is part of ${MORVEX}.</p></div>`;
  }
  let premHtml = "";
  function paintPremium() {
    const box = $("#v32-prem"); if (!box || !S.user) return;
    const open = $$("details[open]", box).map((d) => d.querySelector("summary").textContent);
    const html = premiumBody(), winY = window.scrollY || 0;
    if (html !== premHtml) {
      box.innerHTML = html; premHtml = html;
      if (winY > 0) window.scrollTo(0, winY);
      $$("details", box).forEach((d) => { if (open.includes(d.querySelector("summary").textContent)) d.open = true; });
    }
  }
  App.routes.premium = {
    mount(p) { p.innerHTML = '<div class="v32-page" id="v32-prem"></div>'; },
    show() { clearScrollLocks(); window.scrollTo(0, 0); paintPremium(); },
  };
  App.actions["v32-plan"] = (el) => { PR.plan = el.dataset.k; paintPremium(); };
  App.actions["v32-getprem"] = () => { if (S.user && (S.user.is_platform_premium || S.user.is_premium || S.user.is_admin || (App.isPremium && App.isPremium()))) toast("You're already subscribed"); else toast("Checkout isn't available yet. No payment was taken."); };
  App.openPremium = () => go("/premium");
  App.actions["v18-premium"] = () => go("/premium");

  // ============================================================ Playlist and Downloads
  const PL = { sort: "manual", filter: "all" };
  const plOrderKey = () => "loka_pl_order:" + uid();
  const readPlOrders = () => read(plOrderKey(), {});
  const writePlOrder = (kind, ids) => {
    const map = readPlOrders();
    map[kind] = ids;
    write(plOrderKey(), map);
  };
  const applyOrder = (list, orderIds) => {
    if (!Array.isArray(orderIds) || !orderIds.length) return list;
    const rank = new Map(orderIds.map((id, idx) => [id, idx]));
    return list.slice().sort((a, b) => {
      const ra = rank.has(a.id) ? rank.get(a.id) : 1e9;
      const rb = rank.has(b.id) ? rank.get(b.id) : 1e9;
      return ra - rb;
    });
  };
  const DRAG_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 9h14M5 15h14"/></svg>';
  const dragHandleBtn = () => `<button type="button" class="v34-drag-handle v34-drag-front" data-drag-handle data-nolock aria-label="Drag to reorder">${DRAG_SVG}</button>`;

  function plData(kind, id) {
    const saved = cached("feed:saved"), dm = defMeta(), pl = kind === "pl" ? playlists().find((c) => c.id === id) : null;
    const orders = readPlOrders();
    if (kind === "liked") return { title: "Liked videos", list: applyOrder(cached("feed:liked").concat(cached("feed:liked_reels")), orders.liked) };
    if (kind === "later") return { title: "Watch later", list: applyOrder(saved.filter((p) => inLater(p, dm)), orders.later) };
    if (kind === "reels") return { title: "Saved Reels", list: applyOrder(saved.filter((p) => inReels(p, dm)), orders.reels) };
    if (pl) { const by = new Map(saved.map((p) => [p.id, p])); return { title: pl.name, list: pl.ids.map((i) => by.get(i) || pcache().get(i)).filter(Boolean), pl }; }
    return { title: "Library", list: [] };
  }
  function playlistBody(kind, id) {
    const d = plData(kind, id);
    let list = d.list.slice();
    if (PL.filter === "videos") list = list.filter((p) => !isReel(p)); else if (PL.filter === "reels") list = list.filter(isReel);
    if (PL.sort === "newest") list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))); else if (PL.sort === "views") list.sort((a, b) => (b.views || 0) - (a.views || 0));
    const views = d.list.reduce((a, p) => a + (p.views || 0), 0), cover = d.list.map((p) => (App.postThumb ? App.postThumb(p) : "")).find(Boolean) || "";
    const sortLab = { manual: "Manual", newest: "Newest", views: "Most viewed" }[PL.sort];
    const reorderable = kind === "later" || kind === "pl" || kind === "reels" || kind === "liked";
    return `<div class="v32-plbg" style="${cover ? `background-image:url('${esc(cover)}')` : ""}"></div>
      <header class="v32-head clear"><button type="button" class="v32-hb" data-action="v32-back" aria-label="Back">${ic("back", 24)}</button><span class="grow"></span><button type="button" class="v32-hb" data-action="v32-go" data-to="/search" aria-label="Search">${ic("search", 22)}</button></header>
      <div class="v32-body v32-plbody"><div class="v32-cover">${cover ? `<img src="${esc(cover)}" alt="">` : ic("play", 40)}</div>
      <h1 class="v32-pltitle">${esc(d.title)}</h1><div class="v32-plh">@${esc(S.user.username)}</div>
      <div class="v32-plmeta">Playlist · Private · ${d.list.length} ${d.list.length === 1 ? "video" : "videos"} · ${App.num ? App.num(views) : views} views</div>
      <div class="v32-pla"><button type="button" class="v32-playall" data-action="v32-pl-play">${ic("play", 20)}Play all</button>
        <button type="button" class="v32-circ" data-action="v32-pl-add" aria-label="Add videos">${ic("plus", 22)}</button><button type="button" class="v32-circ" data-action="v32-pl-dl" aria-label="Download all">${ic("download", 22)}</button></div>
      <div class="v32-plbar"><button type="button" class="v32-sort" data-action="v32-pl-sort">${sortLab}${ic("down", 16)}</button></div>
      ${chipRow("v32-pl-filter", [["all", "All"], ["videos", "Videos"], ["reels", "Reels"]], PL.filter)}
      ${list.length ? `<div class="v32-vrs"${reorderable ? ' data-drag-list="1"' : ""} data-v34-pl-list="${esc(kind)}" data-v34-pl-id="${esc(id || "")}">${list.map((p) => vrow(p, undefined, reorderable ? dragHandleBtn() : "")).join("")}</div>` : (App.emptyTeach ? App.emptyTeach({ icon: "play", title: d.list.length ? "No matches for this filter" : `${d.title} is empty`, text: d.list.length ? "Try switching back to All to see every saved video." : "Save videos from your feed or tap + above to add them here.", ctaLabel: d.list.length ? "Show all" : "Explore videos", ctaAction: d.list.length ? "v32-pl-resetf" : "v32-go", ctaTo: d.list.length ? "" : "/home" }) : empty("play", d.list.length ? "No matches" : "This playlist is empty", d.list.length ? "Try a different filter." : "Save videos to see them here."))}</div>`;
  }
  App.actions["v32-pl-resetf"] = () => { PL.filter = "all"; paintLib(); };
  const dlBtn = (p, done) => `<button type="button" class="v32-dlb ${done ? "done" : ""}" ${done ? `data-action="v32-dl-rm" data-id="${esc(p.id)}" aria-label="Remove download"` : `data-action="download-post" data-id="${esc(p.id)}" aria-label="Download"`}>${ic(done ? "check" : "download", 20)}</button>`;
  function recommended() { const r = App.cacheGet("feed:recommended"); return Array.isArray(r) ? r : (r && (r.posts || r.data)) || []; }
  function downloadsBody() {
    const ids = downloads(), mine = ids.map((i) => pcache().get(i)).filter(Boolean), have = new Set(ids);
    const rec = recommended().filter((p) => !isReel(p) && p.allow_download !== false && !have.has(p.id) && p.media_url).slice(0, 12);
    return head("Downloads") + `<div class="v32-body"><div class="v32-sh"><h2>Your downloads</h2></div>
      ${mine.length ? `<div class="v32-vrs" data-drag-list="1" data-v34-pl-list="downloads">${mine.map((p) => vrow(p, dlBtn(p, true), dragHandleBtn())).join("")}</div>` : (App.emptyTeach ? App.emptyTeach({ icon: "play", title: "No downloads yet", text: "Videos you download stay available here on this device.", ctaLabel: "Browse Home", ctaAction: "v32-go", ctaTo: "/home" }) : empty("download", "No downloads yet", "Videos you download are saved on this device."))}
      <div class="v32-sh"><h2>Recommended downloads</h2></div>
      ${rec.length ? `<div class="v32-vrs">${rec.map((p) => vrow(p, dlBtn(p, false))).join("")}</div>` : empty("sparkle", "Nothing to suggest yet", "Watch a few videos and picks show up here.")}</div>`;
  }
  function persistPlaylistOrder(kind, plId, visibleIds) {
    PL.sort = "manual";
    let fullOrder = visibleIds;
    if (kind === "downloads") {
      const fullIds = downloads();
      const visSet = new Set(visibleIds);
      const hiddenTail = fullIds.filter((id) => !visSet.has(id));
      fullOrder = visibleIds.concat(hiddenTail);
      write("loka_downloads:" + uid(), fullOrder);
    } else if (kind === "pl" && plId) {
      const cols = playlists();
      const target = cols.find((c) => c.id === plId);
      if (!target) return;
      const visSet = new Set(visibleIds);
      const hiddenTail = target.ids.filter((id) => !visSet.has(id));
      fullOrder = visibleIds.concat(hiddenTail);
      write("loka_collections:" + uid(), cols.map((c) => (c.id === plId ? { ...c, ids: fullOrder } : c)));
    } else {
      const fullIds = plData(kind, plId).list.map((p) => p.id);
      const visSet = new Set(visibleIds);
      const hiddenTail = fullIds.filter((id) => !visSet.has(id));
      fullOrder = visibleIds.concat(hiddenTail);
      writePlOrder(kind, fullOrder);
    }
    libHtml = "";
    const sortBtn = $('[data-action="v32-pl-sort"]');
    if (sortBtn) sortBtn.innerHTML = `Manual${ic("down", 16)}`;
    if (fullOrder.length && App.postThumb) {
      const firstPost = pcache().get(fullOrder[0]);
      const firstThumb = firstPost ? App.postThumb(firstPost) : "";
      const coverImg = $(".v32-cover img");
      if (coverImg && firstThumb) coverImg.src = firstThumb;
      const bgEl = $(".v32-plbg");
      if (bgEl && firstThumb) bgEl.style.backgroundImage = `url('${firstThumb.replace(/'/g, "\\'")}')`;
    }
    if (App.refreshYou) App.refreshYou();
  }
  function removeLibRowWithUndo(kind, plId, postId, rowEl) {
    if (kind === "downloads") {
      const prevDls = downloads();
      write("loka_downloads:" + uid(), prevDls.filter((x) => x !== postId));
      const finish = () => { libHtml = ""; paintLib(); };
      if (App.collapseAndRemove && rowEl) App.collapseAndRemove(rowEl, finish); else finish();
      if (App.toastUndo) {
        App.toastUndo("Removed from Downloads", () => { write("loka_downloads:" + uid(), prevDls); libHtml = ""; paintLib(); });
      }
      return;
    }
    if (kind === "downloads") {
      const fullIds = downloads();
      const visSet = new Set(visibleIds);
      const hiddenTail = fullIds.filter((id) => !visSet.has(id));
      fullOrder = visibleIds.concat(hiddenTail);
      write("loka_downloads:" + uid(), fullOrder);
    } else if (kind === "pl" && plId) {
      const prevCols = playlists();
      write("loka_collections:" + uid(), prevCols.map((c) => (c.id === plId ? { ...c, ids: c.ids.filter((x) => x !== postId) } : c)));
      const finish = () => { libHtml = ""; paintLib(); if (App.refreshYou) App.refreshYou(); };
      if (App.collapseAndRemove && rowEl) App.collapseAndRemove(rowEl, finish); else finish();
      if (App.toastUndo) {
        App.toastUndo("Removed from playlist", () => { write("loka_collections:" + uid(), prevCols); libHtml = ""; paintLib(); if (App.refreshYou) App.refreshYou(); });
      }
      return;
    }
    if (kind === "later" || kind === "reels") {
      const prevDm = defMeta();
      const nextDm = {
        laterAdd: (prevDm.laterAdd || []).slice(),
        laterHide: (prevDm.laterHide || []).slice(),
        reelsAdd: (prevDm.reelsAdd || []).slice(),
        reelsHide: (prevDm.reelsHide || []).slice(),
      };
      if (kind === "later") {
        nextDm.laterAdd = nextDm.laterAdd.filter((x) => x !== postId);
        if (!nextDm.laterHide.includes(postId)) nextDm.laterHide.push(postId);
      } else {
        nextDm.reelsAdd = nextDm.reelsAdd.filter((x) => x !== postId);
        if (!nextDm.reelsHide.includes(postId)) nextDm.reelsHide.push(postId);
      }
      write("loka_save_defaults:" + uid(), nextDm);
      const finish = () => { libHtml = ""; paintLib(); if (App.refreshYou) App.refreshYou(); };
      if (App.collapseAndRemove && rowEl) App.collapseAndRemove(rowEl, finish); else finish();
      if (App.toastUndo) {
        App.toastUndo(`Removed from ${kind === "later" ? "Watch later" : "Saved Reels"}`, () => {
          write("loka_save_defaults:" + uid(), prevDm);
          libHtml = ""; paintLib();
          if (App.refreshYou) App.refreshYou();
        });
      }
      return;
    }
    if (kind === "liked") {
      const prevLiked = cached("feed:liked").slice(), prevReels = cached("feed:liked_reels").slice();
      App.cacheSet("feed:liked", prevLiked.filter((p) => p.id !== postId));
      App.cacheSet("feed:liked_reels", prevReels.filter((p) => p.id !== postId));
      persist();
      let undone = false;
      const t = setTimeout(() => { if (!undone && App.toggleLike) App.toggleLike(postId); }, 5000);
      const finish = () => { libHtml = ""; paintLib(); };
      if (App.collapseAndRemove && rowEl) App.collapseAndRemove(rowEl, finish); else finish();
      if (App.toastUndo) {
        App.toastUndo("Removed from Liked videos", () => {
          undone = true; clearTimeout(t);
          App.cacheSet("feed:liked", prevLiked);
          App.cacheSet("feed:liked_reels", prevReels);
          persist(); libHtml = ""; paintLib();
        });
      }
    }
  }
  let libKey = "", libHtml = "", libArgs = [];
  function paintLib() {
    const box = $("#v32-lib"); if (!box || !S.user) return;
    const [kind, id] = libArgs, k = libArgs.join("/");
    const routeChanged = k !== libKey;
    if (routeChanged) { libKey = k; PL.sort = "manual"; PL.filter = "all"; libHtml = ""; window.scrollTo(0, 0); }
    const html = kind === "downloads" ? downloadsBody() : playlistBody(kind, id);
    let changed = false;
    if (html !== libHtml) {
      const winY = window.scrollY || 0;
      box.innerHTML = html;
      libHtml = html;
      changed = true;
      if (!routeChanged && winY > 0) window.scrollTo(0, winY);
    }
    if (!changed) return;
    const listWrap = $("[data-v34-pl-list]", box);
    if (listWrap && window.LokaMotion) {
      if ((kind === "later" || kind === "pl" || kind === "reels" || kind === "liked" || kind === "downloads") && window.LokaMotion.wireDragList) {
        window.LokaMotion.wireDragList(listWrap, (orderedIds) => persistPlaylistOrder(kind, id, orderedIds));
      }
      if (window.LokaMotion.wireSwipeHost) {
        $$(".v32-vr[data-id]", listWrap).forEach((row) => {
          window.LokaMotion.wireSwipeHost(row, {
            label: "Remove",
            onDelete: (host) => removeLibRowWithUndo(kind, id, host.dataset.id, host),
          });
        });
      }
    }
  }
  App.routes.lib = {
    mount(p) { p.innerHTML = '<div class="v32-page" id="v32-lib"></div>'; },
    show(ctx) {
      clearScrollLocks();
      libArgs = (ctx.args || []).slice(); hydrate(); paintLib();
      const kind = libArgs[0];
      if (kind === "liked") { load("feed:liked", "liked", paintNow); load("feed:liked_reels", "liked_reels", paintNow); }
      else if (kind === "downloads") {
        const missing = downloads().filter((i) => !pcache().has(i));
        if (missing.length) {
          Promise.allSettled(missing.map((i) => api.get("/posts/" + encodeURIComponent(i)).then((r) => { App.remember([r.post || r]); return true; }))).then((res) => {
            if (res.some((x) => x.status === "fulfilled" && x.value)) paintNow();
          });
        }
        if (!recommended().length) App.swr("feed:recommended", () => api.get("/posts/feed?tab=recommended&limit=20").then((r) => App.remember(r.posts)), (d, fromCache) => { if (!fromCache) paintNow(); }, { fresh: App.TTL_15M || Infinity, skipFreshRender: true, skipRender: true }).catch(() => {});
      } else load("feed:saved", "saved", paintNow);
    },
  };
  const curList = () => plData(libArgs[0], libArgs[1]);
  App.actions["v32-pl-filter"] = (el) => { PL.filter = el.dataset.k; paintLib(); };
  App.actions["v32-pl-sort"] = () => {
    const m = modal(`<h3>Sort by</h3><div class="v32-opts">${[["manual", "Manual"], ["newest", "Newest"], ["views", "Most viewed"]].map(([v, l]) => `<button type="button" class="v32-opt ${v === PL.sort ? "on" : ""}" data-v="${v}"><span>${l}</span><i></i></button>`).join("")}</div>`, { cls: "sheet11 v32-sheet", noFocus: true });
    m.el.addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (!b) return; PL.sort = b.dataset.v; m.close(); paintLib(); });
  };
  App.actions["v32-pl-play"] = () => { const l = curList().list; if (!l.length) { toast("Nothing to play yet"); return; } App.openPost(l[0].id); };
  App.actions["v32-pl-add"] = () => {
    const d = curList(); if (!d.pl) { toast("Save videos from their page to add them here"); return; }
    const saved = cached("feed:saved");
    if (!saved.length) { toast("Save a video first"); return; }
    const m = modal(`<h3>Add videos</h3><form><div class="v32-vrs">${saved.map((p) => `<label class="v32-vr pick"><input type="checkbox" value="${esc(p.id)}" ${d.pl.ids.includes(p.id) ? "checked" : ""}><div class="v32-th">${thumb(p)}</div><div class="v32-vm"><b>${esc(titleOf(p))}</b><small>${esc(creatorOf(p))}</small></div><i class="v32-ck"></i></label>`).join("")}</div><div class="modal-actions"><button class="btn primary" type="submit">Done</button></div></form>`, { cls: "sheet11 v32-sheet", noFocus: true });
    m.el.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); const ids = $$("input:checked", m.el).map((i) => i.value); write("loka_collections:" + uid(), playlists().map((c) => (c.id === d.pl.id ? { ...c, ids } : c))); m.close(); paintLib(); });
  };
  App.actions["v32-pl-dl"] = async () => {
    const l = curList().list.filter((p) => p.allow_download !== false && p.media_url);
    if (!l.length) { toast("Nothing here can be downloaded"); return; }
    for (let i = 0; i < l.length; i++) {
      const b = document.createElement("button"); b.hidden = true; b.dataset.action = "download-post"; b.dataset.id = l[i].id; document.body.appendChild(b); b.click(); b.remove();
      toast("Downloading " + (i + 1) + " of " + l.length);
      await new Promise((r) => setTimeout(r, 900));
    }
    paintNow();
  };
  App.actions["v32-dl-rm"] = (el) => {
    const row = el && el.closest ? el.closest(".v32-vr") : null;
    removeLibRowWithUndo("downloads", "", el.dataset.id, row);
  };
  document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest('[data-action="download-post"]'); if (b && route() === "lib") { setTimeout(paintNow, 450); setTimeout(paintNow, 2500); } });

  // ============================================================ instant navigation
  // route on pointerdown (about 100ms before click) for the bottom bar and rail
  document.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    const a = e.target.closest && e.target.closest('#bottomnav a[href^="#/"], #rail a[href^="#/"]');
    if (a && location.hash !== a.getAttribute("href")) location.hash = a.getAttribute("href");
  }, { passive: true });
  // warm the data behind Settings, Saved, Archive and the playlists once the app is idle
  let warmed = "";
  function warm() {
    if (!S.user || warmed === uid()) return;
    warmed = uid(); hydrate(); applyA11y();
    ric(() => { try { screen([]); premiumBody(); } catch (e) { /* ignore */ } });
    ric(() => load("feed:saved", "saved", () => {}));
    ric(() => load("mine:all", "mine", () => {}));
    ric(() => load("feed:liked", "liked", () => {}));
  }
  // Hook Saved clicks (More menu, Search bookmark, /saved route) into v32 Saved screen
  App.actions["more-saved"] = () => { if (App.closeMenus) App.closeMenus(); go("/settings/saved"); };
  App.actions["v17-saved"] = () => go("/settings/saved");
  App.routes.saved = { show() { location.replace("#/settings/saved"); } };

  window.addEventListener("hashchange", () => setTimeout(warm, 1800));
  ric(warm);
})();
