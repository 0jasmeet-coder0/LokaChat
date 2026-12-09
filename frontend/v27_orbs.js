/* LokaChat v28: Loka Tokens, High-Craft Cosmetics, Shop, Token Shop, Detail Sheets, Quests & You Dock */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  if (!App || !api) return;
  const { $, $$, esc, toast, fail } = App;

  // ============================================================ Vector SVG Icons (24x24 rounded-cap, stroke-width 2.2, zero emojis)
  const svg = (d, w = 24, h = 24, fill = "none", sw = 2.2) =>
    `<svg width="${w}" height="${h}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

  const I = {
    token: (w = 16, sw = 2.2) =>
      `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" fill="currentColor" fill-opacity="0.16"/>
        <path d="M12 6.2L13.7 10.3L17.8 12L13.7 13.7L12 17.8L10.3 13.7L6.2 12L10.3 10.3Z" fill="currentColor" stroke="none"/>
      </svg>`,
    tokenGem: (w = 40) =>
      `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <defs>
          <linearGradient id="v28gem" x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#38BDF8"/><stop offset="50%" stop-color="#818CF8"/><stop offset="100%" stop-color="#EC4899"/>
          </linearGradient>
        </defs>
        <polygon points="12,2 21,7 21,17 12,22 3,17 3,7" fill="url(#v28gem)" stroke="rgba(255,255,255,0.55)" stroke-width="1.6"/>
        <polygon points="12,4.5 18.5,8.2 18.5,15.8 12,19.5 5.5,15.8 5.5,8.2" fill="rgba(11,12,16,0.42)"/>
        <path d="M12 7L13.8 10.6L17.4 12L13.8 13.4L12 17L10.2 13.4L6.6 12L10.2 10.6Z" fill="#FFFFFF"/>
      </svg>`,
    shop: (w = 24, sw = 2.2) => svg('<path d="M4 7l1.5-3.5h13L20 7v2a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0V7z"/><path d="M5 11v9h14v-9"/>', w, w, "none", sw),
    quests: (w = 24, sw = 2.2) => svg('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/>', w, w, "none", sw),
    premium: (w = 24, sw = 2.2) => svg('<path d="M12 3l2.6 5.5 6 .9-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.4 9.4l6-.9z"/>', w, w, "none", sw),
    settings: (w = 20, sw = 2.2) => svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', w, w, "none", sw),
    close: (w = 20, sw = 2.2) => svg('<path d="M18 6L6 18M6 6l12 12"/>', w, w, "none", sw),
    heart: (w = 18, filled = false, sw = 2.2) => svg('<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>', w, w, filled ? "currentColor" : "none", sw),
    menu: (w = 20, sw = 2.2) => svg('<path d="M4 6h16M4 12h16M4 18h16"/>', w, w, "none", sw),
    filter: (w = 18, sw = 2.2) => svg('<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>', w, w, "none", sw),
    chevRight: (w = 18, sw = 2.2) => svg('<path d="M9 6l6 6-6 6"/>', w, w, "none", sw),
    eye: (w = 18, sw = 2.2) => svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', w, w, "none", sw),
    gift: (w = 20, sw = 2.2) => svg('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5A4.8 4.8 0 0 1 12 8a4.8 4.8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>', w, w, "none", sw),
    check: (w = 16, sw = 2.2) => svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', w, w, "none", sw),
    equipped: (w = 14, sw = 2.2) => svg('<path d="M12 3l7 3v5c0 4.6-3 8.4-7 9.9-4-1.5-7-5.3-7-9.9V6l7-3z"/><path d="m9 12 2 2 4-4"/>', w, w, "none", sw),
    verified: (w = 14) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="#22C55E" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m8.5 12.5 2.5 2.5 4.5-5" stroke="#0B0C10" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    more: (w = 18, sw = 2.2) => svg('<circle cx="6" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18" cy="12" r="1.4" fill="currentColor"/>', w, w, "none", sw),
    userGhost: (w = 28) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="currentColor" stroke="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>`,
    spark: (w = 24, sw = 2.2) => svg('<path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/>', w, w, "none", sw),
    neon_heart: (w = 24, sw = 2.2) => svg('<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>', w, w, "currentColor", sw),
    cyber_rocket: (w = 24, sw = 2.2) => svg('<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/>', w, w, "none", sw),
    loka_crown: (w = 24, sw = 2.2) => svg('<path d="M3 18h18l-2-10-4 4-3-6-3 6-4-4-2 10z"/>', w, w, "currentColor", sw),
    crown: (w = 16, sw = 2.2) => svg('<path d="M3 18h18l-2-10-4 4-3-6-3 6-4-4-2 10z"/>', w, w, "none", sw),
    star4: (w = 16, sw = 2.2) => svg('<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>', w, w, "currentColor", sw),
    crystal: (w = 16, sw = 2.2) => svg('<path d="M12 2v20M4.5 7l15 10M19.5 7l-15 10M9 4l3 2 3-2M9 20l3-2 3 2"/>', w, w, "none", sw),
    petal: (w = 16, sw = 2.2) => svg('<path d="M12 3c4.5 3.5 6 8.5 3.5 13.5C13.5 19.5 10.5 19.5 8.5 16.5 6 11.5 7.5 6.5 12 3z"/>', w, w, "currentColor", sw),
    bolt: (w = 16, sw = 2.2) => svg('<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>', w, w, "currentColor", sw),
    noteFx: (w = 16, sw = 2.2) => svg('<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z"/><path d="M12 7.5l1.2 2.8 2.8 1.2-2.8 1.2L12 15.5l-1.2-2.8L8 11.5l2.8-1.2z" fill="currentColor" stroke="none"/>', w, w, "none", sw),
    avatarFrame: (w = 18, sw = 2.2) => svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="10" r="2.6"/><path d="M7.5 17.5a5.5 5.5 0 0 1 9 0"/>', w, w, "none", sw),
    nameplate: (w = 18, sw = 2.2) => svg('<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M7 10h6M7 14h9"/>', w, w, "none", sw),
    search: (w = 16, sw = 2.2) => svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', w, w, "none", sw),
  };

  // ============================================================ Persistent Memory + localStorage Cache (0ms Render)
  const CAT_KEY = "loka_v30_catalog_v3";
  const LEGACY_CAT_KEYS = ["loka_v28_catalog_v1", "loka_v28_catalog_v2", "loka_v30_catalog_v1", "loka_v30_catalog_v2"];
  const EXPECTED_CAT_COUNT = 873;
  const COS_TTL = 45 * 1000;
  const ME_KEY = (uid) => `loka_v28_me_${uid}`;
  const COS_KEY = (uid) => `loka_v28_cos_${uid}`;
  const WISH_KEY = () => `loka_wish_${(S.user && S.user.id) || "anon"}`;
  const loadWish = () => { try { return new Set(JSON.parse(localStorage.getItem(WISH_KEY()) || "[]")); } catch (e) { return new Set(); } };
  const saveWish = (set) => { try { localStorage.setItem(WISH_KEY(), JSON.stringify(Array.from(set))); } catch (e) {} };
  const readJson = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v === null ? d : v; } catch (e) { return d; } };
  const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const normUname = (u) => String(u || "").trim().replace(/^@+/, "").toLowerCase();

  const ST = {
    wallet: null,
    catalog: null,
    catalogBusy: null,
    itemsById: new Map(),
    cosmetics: new Map(),
    uidByName: new Map(),
    pendingUids: new Set(),
    pendingNames: new Set(),
    supporters: new Set(),
    wishlist: loadWish(),
    variantPick: new Map(),
    batchTimer: 0,
    spotlightTimers: new Map(),
    hydratedUid: "",
    chatNp: new Map(), // conversation id -> { id: nameplate item id, at }
    chatNpPending: new Set(),
  };

  function rememberUserIdentity(uid, uname) {
    const cleanId = String(uid || "").trim();
    const rawName = String(uname || "").trim().replace(/^@+/, "");
    const lowName = rawName.toLowerCase();
    if (!cleanId || !lowName) return;
    ST.uidByName.set(rawName, cleanId);
    ST.uidByName.set(lowName, cleanId);
  }

  function lookupUid(uid, uname) {
    const cleanId = String(uid || "").trim();
    if (cleanId) return cleanId;
    const rawName = String(uname || "").trim().replace(/^@+/, "");
    if (!rawName) return "";
    return ST.uidByName.get(rawName) || ST.uidByName.get(rawName.toLowerCase()) || "";
  }

  function lookupCos(uid, uname) {
    const cleanId = String(uid || "").trim();
    if (cleanId && ST.cosmetics.has(cleanId)) return ST.cosmetics.get(cleanId);
    const rawName = String(uname || "").trim().replace(/^@+/, "");
    if (!rawName) return null;
    const low = rawName.toLowerCase();
    const resolvedId = ST.uidByName.get(rawName) || ST.uidByName.get(low);
    if (resolvedId && ST.cosmetics.has(resolvedId)) return ST.cosmetics.get(resolvedId);
    return ST.cosmetics.get(rawName) || ST.cosmetics.get(low) || null;
  }

  const isFreshCos = (c, now = Date.now()) => !!(c && Number.isFinite(c._at) && (now - c._at) < COS_TTL);
  const needsCosFetch = (uid, uname, now = Date.now()) => {
    const c = lookupCos(uid, uname);
    return !isFreshCos(c, now);
  };

  function hydrateCache() {
    LEGACY_CAT_KEYS.forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} });
    if (!ST.itemsById.size) {
      const cat = readJson(CAT_KEY, null);
      if (cat && Array.isArray(cat.items)) {
        if (cat.items.length < EXPECTED_CAT_COUNT || (!cat.count && cat.items.length !== EXPECTED_CAT_COUNT)) {
          try { localStorage.removeItem(CAT_KEY); } catch (e) {}
        } else {
          cat.items.forEach((it) => { if (it && it.id) ST.itemsById.set(it.id, it); });
        }
      }
    }
    const uid = S.user && S.user.id;
    if (!uid || ST.hydratedUid === uid) return;
    ST.hydratedUid = uid;
    ST.wishlist = loadWish();
    rememberUserIdentity(uid, S.user.username);
    const me = readJson(ME_KEY(uid), null);
    if (me && me.equipped) {
      ST.wallet = me.wallet || ST.wallet;
      const myEntry = { ...me.equipped, id: uid, username: S.user.username, premium: !!me.premium, _at: me.at || Date.now() };
      ST.cosmetics.set(uid, myEntry);
      if (S.user.username) {
        ST.cosmetics.set(S.user.username, myEntry);
        ST.cosmetics.set(normUname(S.user.username), myEntry);
      }
    }
    const peers = readJson(COS_KEY(uid), {});
    const now = Date.now();
    Object.entries(peers).forEach(([pid, val]) => {
      if (!pid || !val || typeof val !== "object" || !isFreshCos(val, now)) return;
      const entry = { ...val };
      const canonicalId = entry.id || pid;
      if (!ST.cosmetics.has(canonicalId)) ST.cosmetics.set(canonicalId, entry);
      if (pid !== canonicalId && !ST.cosmetics.has(pid)) ST.cosmetics.set(pid, entry);
      if (entry.username) {
        const low = normUname(entry.username);
        if (!ST.cosmetics.has(entry.username)) ST.cosmetics.set(entry.username, entry);
        if (low && !ST.cosmetics.has(low)) ST.cosmetics.set(low, entry);
        rememberUserIdentity(canonicalId, entry.username);
      }
    });
  }

  function persistCatalog(r) {
    if (!r || !Array.isArray(r.items)) return;
    LEGACY_CAT_KEYS.forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} });
    writeJson(CAT_KEY, { at: Date.now(), count: r.items.length, items: r.items });
  }

  function persistMe() {
    if (!S.user || !ST.wallet) return;
    const eq = ST.wallet.equipped || {};
    const prem = !!(ST.wallet.premium && ST.wallet.premium.active);
    const now = Date.now();
    const myEntry = { ...eq, id: S.user.id, username: S.user.username || "", premium: prem, _at: now };
    rememberUserIdentity(S.user.id, S.user.username);
    ST.cosmetics.set(S.user.id, myEntry);
    if (S.user.username) {
      ST.cosmetics.set(S.user.username, myEntry);
      ST.cosmetics.set(normUname(S.user.username), myEntry);
    }
    writeJson(ME_KEY(S.user.id), { wallet: ST.wallet, equipped: eq, premium: prem, at: now });
  }

  function persistCosmetics() {
    if (!S.user) return;
    const out = {};
    const now = Date.now();
    const ownLow = normUname(S.user.username);
    const seen = new Set();
    let n = 0;
    for (const [k, c] of ST.cosmetics.entries()) {
      if (!c || !isFreshCos(c, now)) continue;
      const storeKey = c.id || k;
      if (!storeKey || storeKey === S.user.id || (ownLow && normUname(storeKey) === ownLow)) continue;
      if (seen.has(storeKey)) continue;
      seen.add(storeKey);
      out[storeKey] = {
        id: c.id || (k === storeKey ? storeKey : ""),
        username: c.username || "",
        avatar_decor_id: c.avatar_decor_id || null,
        note_decor_id: c.note_decor_id || null,
        banner_id: c.banner_id || null,
        premium: !!c.premium,
        updated_at: c.updated_at || null,
        _at: c._at,
      };
      if (++n >= 200) break;
    }
    writeJson(COS_KEY(S.user.id), out);
  }

  function resetState() {
    ST.wallet = null;
    ST.catalog = null;
    ST.catalogBusy = null;
    ST.cosmetics.clear();
    ST.uidByName.clear();
    ST.pendingUids.clear();
    ST.pendingNames.clear();
    ST.chatNp.clear();
    ST.chatNpPending.clear();
    ST.hydratedUid = "";
  }

  // ============================================================ Plain Raw Cosmetic Assets (Static Preview in Grid, Play Only When Opened / Equipped)
  function itemColors(item, variantId) {
    if (item && item.variants && item.variants.length) {
      const v = item.variants.find((x) => x.id === variantId) || item.variants[0];
      if (v && v.colors) return v.colors;
    }
    return (item && item.style && (item.style.ring || item.style.gradient || item.style.bubble)) || ["#38BDF8", "#FF2E93", "#F59E0B"];
  }

  function safeAssetUrl(url) {
    if (!url) return "";
    const s = String(url).trim().replace(/\\/g, "/");
    if (!s || s.includes("..")) return "";
    if (/^https?:\/\//i.test(s)) return s;
    const cfg = window.LOKA_CONFIG || {};
    const apiRoot = ((api && api.apiRoot && api.apiRoot()) || cfg.API_URL || "").replace(/\/+$/, "");
    const sbUrl = (cfg.SUPABASE_URL || "").replace(/\/+$/, "");
    const isLocalHost = /^(localhost|127\.0\.0\.1)$/i.test(location.hostname || "") && !(api && api.isNative && api.isNative());
    const mCos = s.match(/^\/?cosmetics\/(.+)$/i);
    if (mCos) {
      const rel = mCos[1].replace(/^\/+/, "");
      if (sbUrl) return `${sbUrl}/storage/v1/object/public/cosmetics/${rel}`;
      return `${apiRoot || "/api"}/cosmetics_media/${rel}`;
    }
    const mMed = s.match(/^\/?(?:api\/)?cosmetics_media\/(.+)$/i) || s.match(/^\/?((?:avatar_decors|nameplates)\/.+)$/i);
    if (mMed) {
      const rel = mMed[1].replace(/^\/+/, "");
      if (/^https?:\/\//i.test(apiRoot)) return `${apiRoot}/cosmetics_media/${rel}`;
      if (!isLocalHost && sbUrl) return `${sbUrl}/storage/v1/object/public/cosmetics/${rel}`;
      return `${apiRoot || "/api"}/cosmetics_media/${rel}`;
    }
    if (s.startsWith("/")) return s;
    return "";
  }

  // ============================================================ Static Snapshot & Hover-Only Decor Playback
  const staticSnapCache = new Map(); // safeUrl -> dataUrl | false
  const staticSnapPending = new Set();
  const hoveredAvatars = new Set();

  function captureStaticSnap(safeUrl) {
    if (!safeUrl || staticSnapCache.has(safeUrl) || staticSnapPending.has(safeUrl)) return;
    staticSnapPending.add(safeUrl);
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.decoding = "async";
    im.onload = () => {
      staticSnapPending.delete(safeUrl);
      try {
        const nw = im.naturalWidth || 128;
        const nh = im.naturalHeight || 128;
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(nw, nh, 1));
        const w = Math.max(1, Math.round(nw * scale));
        const h = Math.max(1, Math.round(nh * scale));
        const cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        const ctx = cv.getContext("2d");
        if (!ctx) throw new Error("no-ctx");
        ctx.drawImage(im, 0, 0, w, h);
        const dataUrl = cv.toDataURL("image/png");
        staticSnapCache.set(safeUrl, dataUrl);
        $$('img[data-loka-decor="static"]').forEach((node) => {
          if (node.dataset.liveSrc === safeUrl && node.getAttribute("src") !== dataUrl) {
            node.src = dataUrl;
          }
        });
      } catch (e) {
        staticSnapCache.set(safeUrl, false);
      }
    };
    im.onerror = () => {
      staticSnapPending.delete(safeUrl);
      staticSnapCache.set(safeUrl, false);
    };
    im.src = safeUrl;
  }

  let videoObserver = null;
  function freezeStaticVideo(v) {
    if (!v || v.tagName !== "VIDEO") return;
    v.autoplay = false;
    v.loop = false;
    v.muted = true;
    v.playsInline = true;
    try { v.pause(); } catch (e) {}
    if (v.dataset.v27StaticDone) return;
    v.dataset.v27StaticDone = "1";
    const seekStatic = () => {
      if (v.dataset.lokaDecor !== "static") return;
      try {
        const dur = v.duration;
        const target = (dur && isFinite(dur) && dur < 0.1) ? Math.max(0.01, dur * 0.25) : 0.05;
        if (Math.abs((v.currentTime || 0) - target) > 0.01) v.currentTime = target;
        v.pause();
      } catch (e) {}
    };
    v.addEventListener("play", () => { if (v.dataset.lokaDecor === "static") try { v.pause(); } catch (e) {} });
    v.addEventListener("loadeddata", seekStatic);
    v.addEventListener("seeked", () => {
      if (v.dataset.lokaDecor === "static") try { v.pause(); } catch (e) {}
    });
    if (v.readyState >= 1) seekStatic();
    else v.addEventListener("loadedmetadata", seekStatic, { once: true });
  }

  function syncDecorMode(host, animate) {
    if (!host || !host.isConnected) return;
    const wantPlay = !!animate;
    $$(".v27-av-svg, .v27-decor-img", host).forEach((node) => {
      const liveSrc = node.dataset.liveSrc || "";
      if (node.tagName === "VIDEO") {
        const curMode = node.dataset.lokaDecor || "";
        if (wantPlay) {
          if (curMode === "play") return;
          node.dataset.lokaDecor = "play";
          node.classList.remove("v27-decor-still");
          node.classList.add("v27-decor-live");
          node.autoplay = true;
          node.loop = true;
          node.muted = true;
          node.playsInline = true;
          node.preload = "auto";
          if (liveSrc && node.getAttribute("src") !== liveSrc) node.src = liveSrc;
          observeDecorVideos(host);
          node.play().catch(() => {});
        } else {
          if (curMode === "static" && node.paused) return;
          node.dataset.lokaDecor = "static";
          node.classList.remove("v27-decor-live");
          node.classList.add("v27-decor-still");
          freezeStaticVideo(node);
          try {
            node.pause();
            const dur = node.duration;
            const target = (dur && isFinite(dur) && dur < 0.1) ? Math.max(0.01, dur * 0.25) : 0.05;
            if (Math.abs((node.currentTime || 0) - target) > 0.02) node.currentTime = target;
          } catch (e) {}
        }
      } else if (node.tagName === "IMG") {
        const curMode = node.dataset.lokaDecor || "";
        if (wantPlay) {
          if (curMode === "play") return;
          node.dataset.lokaDecor = "play";
          node.classList.remove("v27-decor-still");
          node.classList.add("v27-decor-live");
          if (liveSrc && node.getAttribute("src") !== liveSrc) node.src = liveSrc;
        } else {
          node.dataset.lokaDecor = "static";
          node.classList.remove("v27-decor-live");
          node.classList.add("v27-decor-still");
          if (!liveSrc) return;
          const snap = staticSnapCache.get(liveSrc);
          if (typeof snap === "string" && snap) {
            if (node.getAttribute("src") !== snap) node.src = snap;
          } else if (snap === undefined) {
            captureStaticSnap(liveSrc);
          }
        }
      }
    });
  }

  function shouldAnimateAvatar(el) {
    if (!el || !el.isConnected) return false;
    // 4b. Previewing inside Shop Detail or 2-Bar Locker Sheet
    if (el.closest(".v27-dt-stage, .v27-locker-stage, .v27-np-stage")) return true;
    // 2. Clicking / Tapping someone's PFP inside Large Blurred Circle Preview
    if (el.closest(".v25-pfp, .v21-pfp")) return true;
    // 3. Opening Chat Info / Group Info / User Options drawer
    if (el.closest(".drawer.info, .loka-info-drawer")) return true;
    // 4a. Viewing Full Profile / Channel Page (#/you, #/u/:handle, #v18-user, #v18-channel) when visible
    if (el.closest("#v18-you, #v18-user, #v18-channel, #u-prof, #you-head, .prof-head, .you-head, .v21-full .pic, .v29-pfp") && !el.closest("[hidden]")) {
      return true;
    }
    // 1. Hovering over someone's message bubble or PFP in chat
    return hoveredAvatars.has(el);
  }

  function collectHoverAvatars(target) {
    const out = [];
    if (!target || !target.closest) return out;
    const directAv = target.closest(".avatar.v27-av-host, .v23-ring.v27-av-host");
    if (directAv && directAv.closest("#msgs, .conv-head, #v17-list, #chat-scroll, #v23-tray, #notes-row, .p1-comments, #w-comments, .sugg-row")) {
      out.push(directAv);
    }
    const convProfile = target.closest(".conv-head [data-action='open-profile'], .conv-head .avatar.v27-av-host");
    if (convProfile) {
      const av = convProfile.classList.contains("avatar") ? convProfile : $(".avatar.v27-av-host", convProfile.closest(".conv-head"));
      if (av && !out.includes(av)) out.push(av);
    }
    const mrow = target.closest("#msgs .mrow");
    if (mrow) {
      const insideAvs = $$(".avatar.v27-av-host", mrow);
      if (insideAvs.length) {
        insideAvs.forEach((a) => { if (!out.includes(a)) out.push(a); });
      } else if (!mrow.classList.contains("mine")) {
        const peerAv = $(".conv-head .avatar.v27-av-host");
        if (peerAv && !out.includes(peerAv)) out.push(peerAv);
      }
    }
    return out;
  }

  function setHoveredAvatars(nextList) {
    const next = new Set(nextList || []);
    hoveredAvatars.forEach((av) => {
      if (!next.has(av)) {
        hoveredAvatars.delete(av);
        syncDecorMode(av, shouldAnimateAvatar(av));
      }
    });
    next.forEach((av) => {
      if (!hoveredAvatars.has(av)) {
        hoveredAvatars.add(av);
        syncDecorMode(av, true);
      }
    });
  }

  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    setHoveredAvatars(collectHoverAvatars(e.target));
  }, { passive: true });
  document.addEventListener("pointerout", (e) => {
    if (e.pointerType === "touch") return;
    if (!e.relatedTarget) {
      if (hoveredAvatars.size) setHoveredAvatars([]);
      return;
    }
    setHoveredAvatars(collectHoverAvatars(e.relatedTarget));
  }, { passive: true });
  document.addEventListener("pointercancel", () => { if (hoveredAvatars.size) setHoveredAvatars([]); }, { passive: true });
  window.addEventListener("blur", () => { if (hoveredAvatars.size) setHoveredAvatars([]); });

  function observeDecorVideos(root = document) {
    if (!root) return;
    $$('video[data-loka-decor="static"]', root).forEach(freezeStaticVideo);
    const playVideos = $$('video[data-loka-decor="play"]', root);
    if (!playVideos.length) return;
    if (!window.IntersectionObserver) {
      playVideos.forEach((v) => { v.play().catch(() => {}); });
      return;
    }
    if (!videoObserver) {
      videoObserver = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          const v = en.target;
          if (!v || v.tagName !== "VIDEO" || v.dataset.lokaDecor !== "play") return;
          if (en.isIntersecting) { v.play().catch(() => {}); }
          else { try { v.pause(); } catch (e) {} }
        });
      }, { rootMargin: "120px" });
    }
    playVideos.forEach((v) => {
      if (!v.dataset.v27Obs) { v.dataset.v27Obs = "1"; videoObserver.observe(v); }
      v.play().catch(() => {});
    });
  }

  // v30.3: failed decor/banner asset hides itself cleanly without removing DOM hosts
  window.lokaDecorFail = function (n) {
    try { if (n && n.style) n.style.display = "none"; } catch (e) {}
  };

  function liveItem(id) {
    if (!id) return null;
    const it = ST.itemsById.get(id) || null;
    if (!it) return null;
    if (ST.catalog && Array.isArray(ST.catalog.items)) {
      return ST.itemsById.has(id) ? it : null;
    }
    return it;
  }

  function customAssetLayer(url, cls = "v27-custom-asset", item = null, opts = {}) {
    const safe = safeAssetUrl(url);
    if (!safe) return "";
    const clean = esc(safe);
    const isVideo = /\.(webm|mp4)([?#]|$)/i.test(safe) || (item && item.media_type === "video");
    const animate = opts && opts.animate === true;
    const freezeImg = !!(opts && opts.freezeImg);
    if (isVideo) {
      if (animate) {
        return `<video class="${cls} v27-decor-live" src="${clean}" data-live-src="${clean}" autoplay loop muted playsinline preload="auto" data-loka-decor="play" aria-hidden="true" onerror="this.style.display='none'"></video>`;
      }
      return `<video class="${cls} v27-decor-still" src="${clean}#t=0.05" data-live-src="${clean}" muted playsinline preload="metadata" data-loka-decor="static" aria-hidden="true" onerror="this.style.display='none'"></video>`;
    }
    if (freezeImg && !animate) {
      const snap = staticSnapCache.get(safe);
      if (snap === undefined) captureStaticSnap(safe);
      const srcVal = (typeof snap === "string" && snap) ? snap : clean;
      return `<img class="${cls} v27-decor-still" src="${esc(srcVal)}" data-live-src="${clean}" data-loka-decor="static" alt="" decoding="async" aria-hidden="true" onerror="this.style.display='none'">`;
    }
    // v30.3: visible immediately (no opacity:0 trap); hide only on actual load failure
    return `<img class="${cls} ${animate ? "v27-decor-live" : ""}" src="${clean}" data-live-src="${clean}" ${freezeImg ? 'data-loka-decor="play"' : ""} alt="" decoding="async" aria-hidden="true" onerror="this.style.display='none'">`;
  }

  function avatarDecorSvg(item, variantId, opts = {}) {
    if (!item || !item.asset_url) return "";
    return customAssetLayer(item.asset_url, "v27-av-svg v27-decor-img v27-custom-asset", item, { ...opts, freezeImg: true });
  }

  function noteEffectsHtml(item) {
    if (!item) return "";
    if (item.asset_url) return customAssetLayer(item.asset_url, "v27-note-top v27-custom-asset", item, { animate: true });
    return `<span class="v27-note-halo" aria-hidden="true"></span>`;
  }

  function applyNoteDecor(bub, nt) {
    if (!bub) return;
    const targetId = nt ? nt.id : "";
    const curId = bub.dataset.v27Nt || "";
    const hasFx = !!$(".v27-note-halo, .v27-note-top", bub);
    const noArt = !!targetId && bub.dataset.v27NoArt === targetId;
    if (curId === targetId && (!targetId || hasFx || noArt)) return;
    bub.dataset.v27Nt = targetId;
    bub.dataset.v27NoArt = "";
    $$(".v27-note-halo, .v27-note-top, .v27-note-corner", bub).forEach((x) => x.remove());
    Array.from(bub.classList).forEach((c) => { if (c.startsWith("v27-nt-")) bub.classList.remove(c); });
    if (!nt) {
      bub.classList.remove("v27-note-fx");
      bub.style.removeProperty("--v27-c1");
      bub.style.removeProperty("--v27-c2");
      bub.style.removeProperty("--v27-c3");
      bub.style.removeProperty("--v27-glow");
      bub.style.removeProperty("--v27-glow2");
      return;
    }
    const cols = itemColors(nt);
    const eff = (nt.style && nt.style.effect) || nt.id;
    bub.classList.add("v27-note-fx", `v27-nt-${eff}`);
    bub.style.setProperty("--v27-c1", cols[0] || "#38BDF8");
    bub.style.setProperty("--v27-c2", cols[1] || cols[0] || "#F59E0B");
    bub.style.setProperty("--v27-c3", cols[2] || cols[1] || cols[0] || "#FF2E93");
    bub.style.setProperty("--v27-glow", `${cols[0] || "#38BDF8"}66`);
    bub.style.setProperty("--v27-glow2", `${cols[1] || cols[0] || "#FF2E93"}55`);
    bub.insertAdjacentHTML("beforeend", noteEffectsHtml(nt));
    observeDecorVideos(bub);
  }

  function nameplateArtSvg(item, opts = {}) {
    if (!item || !item.asset_url) return "";
    return customAssetLayer(item.asset_url, "v27-np-art v27-banner-img v27-custom-asset", item, opts);
  }

  function bannerHtml(item, cls = "v27-banner", opts = {}) {
    if (!item || !item.asset_url) return "";
    return `<div class="${cls}" data-v27-bn="${esc(item.id)}" style="background-color:#12141A">${nameplateArtSvg(item, opts)}</div>`;
  }

  // ============================================================ Catalog + Wallet + Cosmetics Sync
  async function ensureCatalog(force = false) {
    hydrateCache();
    if (!force && ST.catalog) return ST.catalog;
    if (ST.catalogBusy) return ST.catalogBusy;
    ST.catalogBusy = (async () => {
      try {
        const r = await api.get("/v27/shop/catalog");
        ST.catalog = r;
        ST.wallet = r.wallet;
        ST.itemsById.clear();
        (r.items || []).forEach((it) => ST.itemsById.set(it.id, it));
        persistCatalog(r);
        persistMe();
        updateBalanceUI();
        applyCosmetics();
      } catch (e) { /* offline or logged out */ }
      finally { ST.catalogBusy = null; }
      return ST.catalog;
    })();
    return ST.catalogBusy;
  }

  async function refreshWallet() {
    hydrateCache();
    try {
      ST.wallet = await api.get("/v27/wallet");
      persistMe();
      updateBalanceUI();
      applyCosmetics();
    } catch (e) { /* ignore */ }
    return ST.wallet;
  }

  function queueCosmetics(uids = [], unames = []) {
    const now = Date.now();
    let added = false;
    (uids || []).forEach((id) => {
      const cleanId = String(id || "").trim();
      if (cleanId && needsCosFetch(cleanId, "", now) && !ST.pendingUids.has(cleanId)) {
        ST.pendingUids.add(cleanId);
        added = true;
      }
    });
    (unames || []).forEach((u) => {
      const low = normUname(u);
      if (!low) return;
      const resolved = lookupUid("", low);
      if (resolved) {
        if (needsCosFetch(resolved, low, now) && !ST.pendingUids.has(resolved)) {
          ST.pendingUids.add(resolved);
          added = true;
        }
        return;
      }
      if (needsCosFetch("", low, now) && !ST.pendingNames.has(low)) {
        ST.pendingNames.add(low);
        added = true;
      }
    });
    if (!added || ST.batchTimer) return;
    ST.batchTimer = setTimeout(async () => {
      ST.batchTimer = 0;
      const idList = Array.from(ST.pendingUids);
      const nameList = Array.from(ST.pendingNames);
      ST.pendingUids.clear();
      ST.pendingNames.clear();
      const fetchedAt = Date.now();
      let updated = false;
      const maxLen = Math.max(idList.length, nameList.length);
      for (let i = 0; i < maxLen; i += 100) {
        const chunkIds = idList.slice(i, i + 100);
        const chunkNames = nameList.slice(i, i + 100);
        if (!chunkIds.length && !chunkNames.length) continue;
        try {
          const r = await api.post("/v27/users/cosmetics-batch", {
            user_ids: chunkIds,
            usernames: chunkNames,
          });
          const seenKeys = new Set();
          Object.entries(r.users || {}).forEach(([k, rawC]) => {
            if (!rawC || typeof rawC !== "object") return;
            const entry = { ...rawC, _at: fetchedAt };
            const isKeyId = /^[0-9a-f-]{32,36}$/i.test(k);
            const canonicalId = entry.id || (isKeyId ? k : "");
            const canonicalName = entry.username || (!isKeyId ? k : "");
            if (canonicalId) entry.id = canonicalId;
            if (canonicalName) entry.username = canonicalName;
            rememberUserIdentity(canonicalId, canonicalName);
            [k, canonicalId, canonicalName, normUname(canonicalName)].filter(Boolean).forEach((alias) => {
              ST.cosmetics.set(alias, entry);
              seenKeys.add(String(alias).toLowerCase());
            });
            updated = true;
          });
          [...chunkIds, ...chunkNames].forEach((reqKey) => {
            const low = String(reqKey || "").toLowerCase();
            if (low && !seenKeys.has(low)) {
              const miss = { avatar_decor_id: null, note_decor_id: null, banner_id: null, premium: false, _at: fetchedAt };
              ST.cosmetics.set(reqKey, miss);
              if (low !== reqKey) ST.cosmetics.set(low, miss);
            }
          });
        } catch (e) { /* ignore */ }
      }
      if (updated) persistCosmetics();
      applyCosmetics();
    }, 45);
  }

  // Group & Channel nameplates: cached per conversation, re-checked after 60s
  let chatNpTimer = 0;
  function queueChatNameplate(id) {
    const hit = ST.chatNp.get(id);
    if (hit && Date.now() - hit.at < 60000) return;
    ST.chatNpPending.add(id);
    if (chatNpTimer) return;
    chatNpTimer = setTimeout(async () => {
      chatNpTimer = 0;
      const ids = Array.from(ST.chatNpPending).slice(0, 100);
      ids.forEach((x) => ST.chatNpPending.delete(x));
      let found = null;
      try { found = (await api.post("/v27/chats/nameplates", { conversation_ids: ids })).chats || {}; }
      catch (e) { /* keep what we had */ }
      ids.forEach((x) => {
        const old = ST.chatNp.get(x);
        ST.chatNp.set(x, { id: found ? found[x] || null : (old && old.id) || null, at: Date.now() });
      });
      applyCosmetics();
    }, 60);
  }

  async function openChatNameplatePicker(item) {
    let chats;
    try { chats = (await api.get("/v27/chats/manageable")).chats || []; }
    catch (err) { fail(err); return; }
    openSheet((body) => {
      const render = () => {
        body.innerHTML = `<div class="v27-topbar"><span class="v27-title">Groups and channels</span></div>`
          + (chats.length
            ? chats.map((c) => `<div class="v27-cta-stack"><b>${esc(c.title || c.type)}</b><button type="button" class="v27-btn-primary" data-chat="${esc(c.id)}">${c.banner_id === item.id ? "Equipped" : "Equip"}</button></div>`).join("")
            : `<p>You don’t manage any groups or channels.</p>`);
      };
      render();
      body.addEventListener("click", async (e) => {
        const btn = e.target.closest("[data-chat]");
        const chat = btn && chats.find((c) => c.id === btn.dataset.chat);
        if (!chat) return;
        btn.disabled = true;
        try {
          const r = await api.post(`/v27/chats/${encodeURIComponent(chat.id)}/nameplate`, { item_id: chat.banner_id === item.id ? null : item.id });
          chat.banner_id = r.banner_id;
          ST.chatNp.set(chat.id, { id: r.banner_id, at: Date.now() });
          render();
          applyCosmetics();
        } catch (err) { fail(err); btn.disabled = false; }
      });
    }, { stack: true });
  }

  function indexKnownUsers() {
    if (S.user && S.user.username) rememberUserIdentity(S.user.id, S.user.username);
    (S.chats || []).forEach((c) => {
      if (c && c.peer) rememberUserIdentity(c.peer.id, c.peer.username);
      (c && c.members || []).forEach((m) => { if (m) rememberUserIdentity(m.id, m.username); });
    });
    const notes = App.cacheGet ? App.cacheGet("notes") : null;
    if (Array.isArray(notes)) {
      notes.forEach((n) => {
        if (!n) return;
        rememberUserIdentity(n.user_id || (n.user && n.user.id), (n.user && n.user.username) || n.username);
      });
    }
    const stories = App.cacheGet ? App.cacheGet("stories") : null;
    if (Array.isArray(stories)) {
      stories.forEach((g) => {
        if (!g) return;
        rememberUserIdentity(g.user_id || (g.author && g.author.id), (g.author && g.author.username) || g.username);
      });
    }
    if (S.postCache) {
      S.postCache.forEach((p) => {
        if (!p) return;
        rememberUserIdentity(p.user_id || (p.author && p.author.id), (p.author && p.author.username) || p.username);
      });
    }
    if (S.cache) {
      Object.entries(S.cache).forEach(([k, entry]) => {
        if (!entry || !entry.data) return;
        if (k.startsWith("comments:") && Array.isArray(entry.data)) {
          entry.data.forEach((cm) => {
            if (!cm) return;
            rememberUserIdentity(cm.user_id || (cm.author && cm.author.id), (cm.author && cm.author.username) || cm.username);
          });
        } else if (k.startsWith("profile:") && entry.data.id && entry.data.username) {
          rememberUserIdentity(entry.data.id, entry.data.username);
        } else if (Array.isArray(entry.data)) {
          entry.data.forEach((item) => {
            if (item && item.author) rememberUserIdentity(item.user_id || item.author.id, item.author.username);
          });
        }
      });
    }
    $$(".v26-msg b[data-uid][data-uname], .v26-av[data-uid][data-user]").forEach((b) => {
      rememberUserIdentity(b.dataset.uid, b.dataset.uname || b.dataset.user);
    });
  }

  function isTinyAvatar(el) {
    if (!el) return true;
    if (el.closest("#bottomnav, .cm-heart, .v254-liker-av")) return true;
    if (el.classList.contains("av-xs") || el.classList.contains("xs")) return true;
    return el.clientWidth > 0 && el.clientWidth < 28;
  }

  function applyDecorToAvatar(el, uid) {
    if (!el || !uid || el.closest("#bottomnav, .cm-heart, .v254-liker-av, .v30-rb-av, .v13-disc, #v30-top-avs")) return;
    if (el.tagName === "IMG" || (el.classList && el.classList.contains("v23-av"))) {
      const ring = el.closest(".v23-ring");
      if (ring) el = ring;
      else if (el.tagName === "IMG") return;
    }
    if (!(el.classList.contains("avatar") || el.classList.contains("v26-av") || el.classList.contains("v23-av") || el.classList.contains("v23-ring") || el.classList.contains("v27-dt-av") || el.classList.contains("v27-mini-av"))) return;
    const altName = el.dataset.user || (el.closest && el.closest("[data-user]") ? el.closest("[data-user]").dataset.user : "") || "";
    const c = lookupCos(uid, altName || uid);
    if (!c) return;
    // an equipped id that is not in the live catalog is ignored (treated as no decor, nothing rendered)
    const item = liveItem(c.avatar_decor_id);
    const targetId = item && item.asset_url ? item.id : "";
    const curId = el.dataset.v27Av || "";
    const hasDecor = !!$(".v27-av-svg, .v27-decor-img", el);
    const noArt = !!targetId && el.dataset.v27NoArt === targetId;   // v28.3: item with no usable art must not rewrite forever
    const animate = shouldAnimateAvatar(el);
    if (curId === targetId && (!targetId || hasDecor || noArt)) {
      if (hasDecor) syncDecorMode(el, animate);
      return;
    }
    el.dataset.v27Av = targetId;
    $$(".v27-av-svg, .v27-decor-img", el).forEach((n) => n.remove());
    if (item && item.asset_url) {
      el.classList.add("v27-av-host");
      el.insertAdjacentHTML("beforeend", avatarDecorSvg(item, ST.variantPick.get(item.id), { animate }));
      el.dataset.v27NoArt = $(".v27-av-svg, .v27-decor-img", el) ? "" : item.id;
      observeDecorVideos(el);
    } else {
      el.classList.remove("v27-av-host");
    }
  }

  function applyRowNameplate(row, bn, bgCls = "v27-np-bg") {
    if (!row) return;
    if (bn && !bn.asset_url) bn = null;
    const targetId = bn ? bn.id : "";
    const existing = row.querySelector(`:scope > .${bgCls}`);
    if (existing && existing.dataset.v27Bn === targetId) return;
    if (existing) existing.remove();
    if (!bn) {
      row.classList.remove("v27-has-np");
      return;
    }
    row.classList.add("v27-has-np");
    const art = nameplateArtSvg(bn, { animate: true });
    row.insertAdjacentHTML("afterbegin",
      `<div class="${bgCls}" data-v27-bn="${esc(bn.id)}" style="background-color:#12141A">${art}</div>`);
    const bgEl = row.querySelector(`:scope > .${bgCls}`);
    if (bgEl) observeDecorVideos(bgEl);
  }

  function applyBannerInto(host, bn, cls = "v27-banner") {
    if (!host) return;
    if (bn && !bn.asset_url) bn = null;
    const targetId = bn ? bn.id : "";
    const existing = host.querySelector(`:scope > .${cls.split(" ")[0]}`);
    if (existing && existing.dataset.v27Bn === targetId) return;
    if (existing) existing.remove();
    if (!bn) return;
    host.insertAdjacentHTML("afterbegin", bannerHtml(bn, cls, { animate: true }));
    observeDecorVideos(host);
  }

  function chatPeer(chat) {
    if (!chat || (chat.type && chat.type !== "direct")) return null;
    if (chat.peer && (chat.peer.id || chat.peer.username)) return chat.peer;
    return (chat.members || []).find((m) => m && (!S.user || m.id !== S.user.id)) || (chat.members || [])[0] || null;
  }

  function applyCosmetics() {
    if (!S.user) return;
    hydrateCache();
    indexKnownUsers();
    const toFetchIds = [];
    const toFetchNames = [];
    const myC = ST.cosmetics.get(S.user.id);
    const myBn = myC && myC.banner_id ? liveItem(myC.banner_id) : null;
    const resolveKey = (uid, uname) => {
      const cleanId = String(uid || "").trim();
      const lowName = normUname(uname);
      const resolvedId = cleanId || lookupUid("", lowName);
      const key = resolvedId || lowName;
      if (!key) return "";
      if (needsCosFetch(resolvedId, lowName)) {
        if (resolvedId) toFetchIds.push(resolvedId);
        else toFetchNames.push(lowName);
      }
      return key;
    };

    // 1. Elements with explicit data-uid or data-user (Comments, Reels, Profiles, Suggestions, Live avatars)
    $$("[data-uid], [data-user]").forEach((el) => {
      const key = resolveKey(el.dataset.uid, el.dataset.user);
      if (!key) return;
      let av = (el.classList.contains("avatar") || el.classList.contains("v26-av") || el.classList.contains("v23-av") || el.classList.contains("v23-ring"))
        ? el
        : $(".v23-ring, .avatar, .v26-av, .v23-av", el);
      if (av && av.closest) {
        const ring = av.closest(".v23-ring");
        if (ring) av = ring;
      }
      if (av) applyDecorToAvatar(av, key);
    });

    // 2. Own avatars (Rail, You page, Channel, Edit profile)
    const railAv = $("#rail-avatar .avatar");
    if (railAv) applyDecorToAvatar(railAv, S.user.id);
    $$(".prof-head .avatar, .you-head .avatar, .p11-av .avatar, #v18-you .v18-me .avatar, #v18-channel .v18-id .avatar, .v21-full .pic .avatar, form[data-form='edit-profile'] .avatar")
      .forEach((av) => applyDecorToAvatar(av, S.user.id));

    // 3. You Page (#v18-you / .prof-head / .you-head / .p11) + View Profile (#v18-channel) + Other Profile (#v18-user / #u-prof)
    const v18You = $("#v18-you");
    if (v18You) {
      let wrap = $(".v27-you-banner-wrap", v18You);
      if (wrap) wrap.remove();
    }
    const profHead = $(".prof-head, .you-head, .p11");
    if (profHead) {
      const uname = ($("[data-user]", profHead)?.dataset.user) || S.user.username;
      const key = resolveKey("", uname) || S.user.id;
      const c = lookupCos(key, uname);
      const ownYou = profHead.matches("#you-head, .you-head") || !!profHead.closest("#v18-you");
      const bn = !ownYou && c && c.banner_id ? liveItem(c.banner_id) : null;
      applyBannerInto(profHead, bn, "v27-banner");
    }
    const uProf = $("#u-prof");
    if (uProf) {
      const hashMatch = (location.hash || "").match(/#\/u\/([^/?#]+)/);
      const hashName = hashMatch ? decodeURIComponent(hashMatch[1]) : "";
      const uname = ($(".v13-prof-id", uProf)?.textContent || "").replace(/^@/, "").trim()
        || ($("[data-user]", uProf)?.dataset.user || "")
        || hashName;
      const rawUid = $("[data-uid]", uProf)?.dataset.uid || "";
      const key = resolveKey(rawUid, uname);
      if (key) {
        const av = $(".v13-prof-av .avatar", uProf);
        if (av) applyDecorToAvatar(av, key);
      }
    }
    [["#v18-channel", S.user.id], ["#v18-user", null]].forEach(([sel, fixedUid]) => {
      const page = $(sel);
      if (!page) return;
      const barTitle = $(".v18-bar b", page)?.textContent || "";
      const hashMatch = !fixedUid ? (location.hash || "").match(/#\/u\/([^/?#]+)/) : null;
      const uname = (barTitle.startsWith("@") ? barTitle.slice(1).trim() : "")
        || ($(".v18-id .muted", page)?.textContent || "").replace(/^@/, "").trim()
        || ($("[data-user]", page)?.dataset.user || "")
        || (hashMatch ? decodeURIComponent(hashMatch[1]) : "");
      const rawUid = fixedUid || ($("[data-uid]", page)?.dataset.uid || "");
      const key = resolveKey(rawUid, uname);
      if (!key) return;
      const c = lookupCos(key, uname);
      const bn = c && c.banner_id ? liveItem(c.banner_id) : null;
      const av = $(".v18-id .avatar", page);
      if (av) applyDecorToAvatar(av, key);
      let v18bn = $(".v18-banner", page);
      if (bn && !v18bn) {
        v18bn = document.createElement("div");
        v18bn.className = "v18-banner";
        v18bn.dataset.v27Inj = "1";
        const bar = $(".v18-bar", page);
        if (bar && bar.parentNode === page) bar.after(v18bn);
        else page.prepend(v18bn);
      } else if (!bn && v18bn && v18bn.dataset.v27Inj) {
        v18bn.remove();
        v18bn = null;
      }
      if (v18bn) {
        page.classList.toggle("v27-has-banner", !!bn);
        applyBannerInto(v18bn, bn, "v27-banner");
      } else {
        page.classList.remove("v27-has-banner");
      }
    });

    // 3b. Edit Profile live preview (.v21-full or modal)
    const editPic = $(".v21-full .pic");
    if (editPic) {
      let pv = $(".v27-edit-banner-pv", editPic);
      if (myBn) {
        if (!pv) {
          pv = document.createElement("div");
          pv.className = "v27-edit-banner-pv";
          editPic.prepend(pv);
        }
        applyBannerInto(pv, myBn, "v27-banner");
      } else if (pv) {
        pv.remove();
      }
      const bBtn = $(".v21-full [data-banner] .muted");
      if (bBtn) bBtn.textContent = myBn ? myBn.name : "Browse Shop";
    }

    // 4. Active Chat header (.conv-head) & Message Bubbles (.mrow / .m-share)
    const convHead = $(".conv-head");
    let activeChat = null;
    let activePeerKey = "";
    if (convHead) {
      const infoBtn = $('[data-action="chat-info"]', convHead);
      const chat = infoBtn && (S.chats || []).find((c) => c.id === infoBtn.dataset.id);
      activeChat = chat || null;
      const peer = chatPeer(chat);
      const headName = $('[data-action="open-profile"][data-user]', convHead)?.dataset.user
        || (peer && peer.username) || "";
      const peerKey = resolveKey(peer && peer.id, headName);
      activePeerKey = peerKey;
      const peerC = peerKey ? lookupCos(peerKey, headName) : null;
      const peerAv = $(".avatar", convHead);
      if (peerAv && peerKey) applyDecorToAvatar(peerAv, peerKey);
      let bn = null;
      if (chat && chat.type && chat.type !== "direct") {
        queueChatNameplate(chat.id);
        const hit = ST.chatNp.get(chat.id);
        if (hit && hit.id) bn = liveItem(hit.id);
      } else {
        const bnId = peerC && peerC.banner_id;
        if (bnId) bn = liveItem(bnId);
      }
      applyBannerInto(convHead, bn, "v27-chat-banner");
    }
    $$("#msgs .mrow").forEach((row) => {
      const avWrap = $(".m-av, [data-uid], [data-user]", row);
      const av = $(".m-av .avatar", row) || $(".m-unit .avatar, .avatar", row);
      if (!av || (av.closest && av.closest(".m-share"))) return;
      const isMine = row.classList.contains("mine");
      let rowUid = row.dataset.uid || row.dataset.senderId || (avWrap && avWrap.dataset.uid) || (isMine ? S.user.id : "") || "";
      const rowUname = row.dataset.user || (avWrap && avWrap.dataset.user) || (isMine ? S.user.username : "") || "";
      if (!rowUid && rowUname && activeChat && activeChat.members) {
        const low = normUname(rowUname);
        const mHit = activeChat.members.find((m) => m && normUname(m.username) === low);
        if (mHit && mHit.id) rowUid = mHit.id;
      }
      let key = resolveKey(rowUid, rowUname);
      if (!key && !isMine && activeChat && activeChat.type === "direct") key = activePeerKey;
      if (key) applyDecorToAvatar(av, key);
    });
    $$("#msgs .m-share .ms-h").forEach((hdr) => {
      const av = $(".avatar", hdr);
      const uname = (hdr.dataset && hdr.dataset.user) || ($("b", hdr)?.textContent || "").replace(/^@/, "").trim();
      if (!av || !uname) return;
      const key = resolveKey("", uname);
      if (key) applyDecorToAvatar(av, key);
    });

    // 4b. Chat Info Drawer (.drawer.info & .drawer.info.loka-info-drawer)
    $$(".drawer.info").forEach((drawer) => {
      const idEl = $("[data-id]", drawer);
      const chatId = drawer.dataset.chatId || (idEl && idEl.dataset.id) || "";
      const chat = chatId && (S.chats || []).find((c) => c.id === chatId);
      const peer = chatPeer(chat);
      const head = $(".info-head", drawer);
      if (head) {
        const peerKey = resolveKey(peer && peer.id, peer && peer.username);
        const peerC = peerKey ? lookupCos(peerKey, peer && peer.username) : null;
        if (peerKey) {
          const av = $(".avatar", head);
          if (av) applyDecorToAvatar(av, peerKey);
        }
        const peerBn = peerC && peerC.banner_id ? liveItem(peerC.banner_id) : null;
        const showNp = peerBn && (peerBn.ui_kind === "nameplate" || peerBn.asset_url);
        applyRowNameplate(head, showNp ? peerBn : null, "v27-np-bg");
      }
      const hero = $(".loka-info-hero", drawer);
      if (hero && chat && chat.type && chat.type !== "direct") {
        queueChatNameplate(chat.id);
        const hit = ST.chatNp.get(chat.id);
        const chatBn = hit && hit.id ? liveItem(hit.id) : null;
        const showHeroNp = chatBn && (chatBn.ui_kind === "nameplate" || chatBn.asset_url);
        applyRowNameplate(hero, showHeroNp ? chatBn : null, "v27-np-bg");
      }
      $$(".loka-mem-row, .user-row", drawer).forEach((urow) => {
        const isSelfRow = !urow.dataset.uid && !urow.dataset.user
          && ($(".loka-mem-top b", urow)?.textContent || "").trim() === "You";
        const uUid = urow.dataset.uid || (isSelfRow ? S.user.id : "");
        const uName = urow.dataset.user || (isSelfRow ? S.user.username : "");
        const mKey = resolveKey(uUid, uName);
        if (!mKey) return;
        const av = $(".avatar", urow);
        if (av) applyDecorToAvatar(av, mKey);
        const mc = lookupCos(mKey, uName);
        const mBn = mc && mc.banner_id ? liveItem(mc.banner_id) : null;
        const showNp = mBn && (mBn.ui_kind === "nameplate" || mBn.asset_url);
        applyRowNameplate(urow, showNp ? mBn : null, "v27-np-bg");
      });
    });

    // 5. Chat List rows (#v17-list .v17-row AND #chat-scroll .chat-item)
    $$("#v17-list .v17-row, #chat-scroll .chat-item").forEach((row) => {
      const conv = row.dataset.id && (S.chats || []).find((c) => c.id === row.dataset.id);
      if (row.dataset.id && conv && conv.type && conv.type !== "direct") {
        queueChatNameplate(row.dataset.id);
        const hit = ST.chatNp.get(row.dataset.id);
        if (hit) applyRowNameplate(row, (hit.id && liveItem(hit.id)) || null, "v27-np-bg");
        return;
      }
      const peer = chatPeer(conv);
      const uid = row.dataset.uid || (peer && peer.id) || "";
      const uname = row.dataset.user || (peer && peer.username) || "";
      if (!uid && !uname && row.dataset.id && !conv) {
        queueChatNameplate(row.dataset.id);
        const hit = ST.chatNp.get(row.dataset.id);
        if (hit) applyRowNameplate(row, (hit.id && liveItem(hit.id)) || null, "v27-np-bg");
        return;
      }
      const key = resolveKey(uid, uname);
      if (!key) return;
      const c = lookupCos(key, uname);
      if (!c) return;
      const av = $(".avatar", row);
      if (av) applyDecorToAvatar(av, key);
      const bn = c.banner_id ? liveItem(c.banner_id) : null;
      const showNp = bn && (bn.ui_kind === "nameplate" || bn.asset_url);
      applyRowNameplate(row, showNp ? bn : null, "v27-np-bg");
    });

    // 6. 24h Notes Tray (#v23-tray .v23-item, #notes-row .nt-item, and Note Viewer modal)
    $$("#v23-tray .v23-item, #v23-tray .v23-tile, #notes-row .nt-item").forEach((tile) => {
      const uname = tile.dataset.user || tile.dataset.u || ($(".nm", tile)?.textContent || "").trim();
      const isOwn = tile.classList.contains("own") || tile.classList.contains("me") || tile.dataset.action === "note-new";
      const rawUid = tile.dataset.uid || tile.dataset.id || (isOwn ? S.user.id : "");
      const key = isOwn ? S.user.id : resolveKey(rawUid, uname);
      if (!key) return;
      const c = lookupCos(key, uname);
      if (!c) return;
      let av = $(".v23-ring, .avatar, .v23-av", tile);
      if (av && av.closest && av.closest(".v23-ring")) av = av.closest(".v23-ring");
      if (av) applyDecorToAvatar(av, key);
      const bub = $(".v23-bub:not(.add), .note-bubble:not(.empty)", tile);
      if (bub) {
        const nt = c.note_decor_id ? liveItem(c.note_decor_id) : null;
        applyNoteDecor(bub, nt);
      }
    });
    $$(".v23-viewer").forEach((viewer) => {
      const headName = ($(".v254-head b", viewer)?.textContent || "").trim();
      const isOwn = !!$(".v254-own", viewer);
      const key = isOwn ? S.user.id : resolveKey("", headName);
      if (key) {
        const av = $(".v23-ring", viewer) || $(".v23-ring .v23-av", viewer);
        if (av) applyDecorToAvatar(av, key);
      }
    });

    // 7. Video Comments (.cm) & Live Comments (.v26-msg)
    $$("#w-comments .cm, .p1-comments .cm").forEach((cm) => {
      const uname = $("[data-user]", cm)?.dataset.user || "";
      const uid = $("[data-uid]", cm)?.dataset.uid || "";
      const key = resolveKey(uid, uname);
      if (!key) return;
      const av = $(".avatar", cm);
      if (av) applyDecorToAvatar(av, key);
      const c = lookupCos(key, uname);
      if (!c) return;
      const bn = null; // comments show clean names
      const hdr = $(".cm-h", cm);
      if (hdr) {
        const oldBadge = $(".v27-cm-np", hdr);
        if (bn && (bn.ui_kind === "nameplate" || bn.asset_url)) {
          const g = (bn.style && bn.style.gradient) || ["#1E293B", "#38BDF8"];
          if (!oldBadge || oldBadge.dataset.v27Np !== bn.id) {
            if (oldBadge) oldBadge.remove();
            hdr.insertAdjacentHTML("beforeend", `<span class="v27-cm-np" data-v27-np="${esc(bn.id)}" style="background-image:linear-gradient(120deg,${g.join(",")})">${esc(bn.name)}</span>`);
          }
        } else if (oldBadge) {
          oldBadge.remove();
        }
      }
    });

    $$(".v26-msg").forEach((msg) => {
      const b = $("b[data-uid], b[data-uname]", msg);
      if (!b) return;
      const key = resolveKey(b.dataset.uid, b.dataset.uname);
      if (!key) return;
      const c = lookupCos(key, b.dataset.uname);
      if (!c) return;
      const bn = null;
      const bg = $(".v27-msg-np-bg", msg);
      if (bn && (bn.ui_kind === "nameplate" || bn.asset_url)) {
        if (!bg || bg.dataset.v27Bn !== bn.id) {
          if (bg) bg.remove();
          msg.classList.add("v27-msg-np");
          const g = (bn.style && bn.style.gradient) || ["#1E293B", "#38BDF8"];
          msg.insertAdjacentHTML("afterbegin", `<div class="v27-msg-np-bg" data-v27-bn="${esc(bn.id)}" style="background-image:linear-gradient(120deg,${g.join(",")})">${nameplateArtSvg(bn, { animate: true })}</div>`);
        }
      } else if (bg) {
        bg.remove();
        msg.classList.remove("v27-msg-np");
      }
      const badge = $(".v27-live-badge", msg);
      if (c.avatar_decor_id && liveItem(c.avatar_decor_id)) {
        if (!badge) b.insertAdjacentHTML("beforebegin", `<span class="v27-live-badge">${I.star4(13)}</span>`);
      } else if (badge) {
        badge.remove();
      }
    });

    if (toFetchIds.length || toFetchNames.length) queueCosmetics(toFetchIds, toFetchNames);
  }

  // ============================================================ Home Top Bar Cleanup + You Page Card & Floating Dock
  function cleanTopbarPill() {
    $$("#topbar .v27-orb-pill").forEach((el) => el.remove());
  }

  // v28.8: the Token card and the dock are singletons, built once and never removed, hidden or
  // re-rendered by this file. Only the number span's textContent changes, and only when the integer differs.
  const BAL_KEY = (uid) => `loka_v28_bal_${uid}`;
  let youCard = null, youCardNum = null, youCardUid = "", youDock = null;

  function cachedBalance() {
    if (ST.wallet && Number.isFinite(Number(ST.wallet.balance))) return Math.trunc(Number(ST.wallet.balance));
    const uid = S.user && S.user.id;
    if (!uid) return 0;
    const b = Number(readJson(BAL_KEY(uid), NaN));
    if (Number.isFinite(b)) return Math.trunc(b);
    const me = readJson(ME_KEY(uid), null);
    const mb = me && me.wallet ? Number(me.wallet.balance) : NaN;
    return Number.isFinite(mb) ? Math.trunc(mb) : 0;
  }

  function setBalText(el, bal) {
    if (!el || el.dataset.bal === String(bal)) return;
    el.dataset.bal = String(bal);
    const txt = String(App.num(bal));
    if (el.textContent !== txt) el.textContent = txt;
  }

  function updateBalanceUI() {
    cleanTopbarPill();
    if (!ST.wallet) return;   // never blank or zero a shown balance before real data arrives
    const bal = Math.trunc(Number(ST.wallet.balance) || 0);
    if (S.user) writeJson(BAL_KEY(S.user.id), bal);
    setBalText(youCardNum, bal);
    $$("[data-v27-bal]").forEach((el) => setBalText(el, bal));
  }

  function getYouCard() {
    if (!youCard) {
      youCard = document.createElement("div");
      youCard.id = "v27-you-tok-card";
      youCard.className = "v27-tok-card";
      youCard.setAttribute("role", "button");
      youCard.setAttribute("tabindex", "0");
      youCard.innerHTML = `<span class="lbl">Token Balance</span><span class="v27-tok-pill">${I.token(16)}<span id="v27-you-bal-num"></span></span>`;
      youCardNum = youCard.querySelector("#v27-you-bal-num");
      youCard.addEventListener("click", () => openShop("token_shop"));
      youCard.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openShop("token_shop"); }
      });
    }
    const uid = (S.user && S.user.id) || "";
    if (youCardUid !== uid) {   // first mount or account switch: cached number at 0ms
      youCardUid = uid;
      youCardNum.dataset.bal = "";
      setBalText(youCardNum, cachedBalance());
    }
    return youCard;
  }

  function getYouDock() {
    if (youDock) return youDock;
    youDock = document.createElement("nav");
    youDock.id = "v27-you-dock";
    youDock.className = "v27-you-dock";
    youDock.setAttribute("aria-label", "Profile quick actions");
    youDock.innerHTML = `
      <button type="button" class="v27-dock-btn" data-dock="quests">${I.quests(22, 2.4)}<span>Quests</span></button>
      <button type="button" class="v27-dock-btn" data-dock="shop">${I.shop(22, 2.4)}<i class="v27-dock-dot"></i><span>Shop</span></button>
      <button type="button" class="v27-dock-btn" data-dock="premium">${I.premium(22, 2.4)}<span>Premium</span></button>`;
    youDock.addEventListener("click", (e) => {
      const b = e.target.closest("[data-dock]");
      if (!b) return;
      const k = b.dataset.dock;
      if (k === "quests") openQuests();
      else if (k === "shop") openShop("main");
      else if (k === "premium") openPremiumQuick();
    });
    return youDock;
  }

  function youAnchor() {
    const v18You = $("#v18-you");
    if (v18You) {
      const a = $(".v18-two", v18You) || $(".v18-me", v18You);
      if (a && a.parentNode) return { after: a };
    }
    const youHead = $("#you-head");
    if (youHead) return { parent: youHead };
    return null;
  }

  // Mounts the same card node; never moves it once it sits inside a You page.
  function mountYouCard() {
    if (!S.user) return false;
    const card = getYouCard();
    if (card.isConnected && card.closest("#v18-you, #you-head")) return true;
    const a = youAnchor();
    if (!a) return false;
    if (a.after) a.after.after(card); else a.parent.appendChild(card);
    return true;
  }

  // If the host page re-renders and drops the card, re-attach the SAME node in the same microtask
  // (before paint), so it never visibly disappears. Scoped to the You pane, not document.body.
  let pinMo = null, pinRoot = null, pinHits = 0, pinWindow = 0;
  function watchYouCard() {
    if (!youCard || !youCard.isConnected || !window.MutationObserver) return;
    let root = youCard.closest("[data-pane]") || (youCard.parentNode && youCard.parentNode.parentNode);
    if (!root || root === document.body || root === document.documentElement || root === pinRoot) return;
    if (pinMo) pinMo.disconnect();
    pinRoot = root;
    pinMo = new MutationObserver(() => {
      if (!youCard || youCard.isConnected) return;
      const now = Date.now();
      if (now - pinWindow > 1000) { pinWindow = now; pinHits = 0; }
      if (++pinHits > 12) { requestAnimationFrame(mountYouCard); return; }   // guard against a re-render loop
      mountYouCard();
    });
    pinMo.observe(root, { childList: true, subtree: true });
  }

  function mountYouDock() {
    const dock = getYouDock();
    if (!dock.isConnected) document.body.appendChild(dock);   // fixed layer; CSS shows it on #/you only
  }

  function injectYouUI() {
    cleanTopbarPill();
    if (!S.user) return;
    $$("#v27-you-tok-card").forEach((n) => n.remove());   // v29.2: no token card on #/you
    $$("#v27-you-dock").forEach((n) => { if (n !== youDock) n.remove(); });
    mountYouDock();
  }

  // Scroll-aware dock: slides away on scroll down, back above #bottomnav on scroll up.
  const dockScroll = new WeakMap();   // scroller -> { last, anchor, dir }
  let dockAway = false;
  function setDockAway(away) {
    if (!youDock || dockAway === away) return;
    dockAway = away;
    youDock.classList.toggle("v27-dock-away", away);
  }
  document.addEventListener("scroll", (e) => {
    if (!youDock || !document.body || document.body.dataset.route !== "you") return;
    const t = e.target;
    const el = (t === document || t === document.documentElement || t === document.body)
      ? (document.scrollingElement || document.documentElement) : t;
    if (!el || el.nodeType !== 1) return;
    if (el.closest("#modal-root, #drawer-root, #v27-you-dock")) return;
    const y = el.scrollTop;
    const st = dockScroll.get(el);
    if (!st) { dockScroll.set(el, { last: y, anchor: y, dir: 0 }); return; }
    const d = y - st.last;
    if (!d) return;   // horizontal scroller
    const dir = d > 0 ? 1 : -1;
    if (dir !== st.dir) { st.dir = dir; st.anchor = st.last; }
    st.last = y;
    if (y < 24) setDockAway(false);
    else if (dir > 0 && y - st.anchor > 10) setDockAway(true);
    else if (dir < 0 && st.anchor - y > 6) setDockAway(false);
  }, { capture: true, passive: true });

  // ============================================================ Sheet Helper
  const sheets = [];
  function openSheet(render, opts = {}) {
    const root = $("#modal-root"); if (!root) return null;
    const scrim = document.createElement("div");
    scrim.className = `v27-scrim${opts.full ? " v27-scrim-full" : ""}${opts.stack ? " stack2" : ""}`;
    const extraCls = opts.cls ? " " + esc(opts.cls) : "";
    const hasGrab = !!(opts.full || opts.swipe);
    scrim.innerHTML = `<div class="modal sheet11 v27-sheet${opts.full ? " v27-sheet-full" : ""}${extraCls}" role="dialog" aria-modal="true">${hasGrab ? `<div class="v27-grab-zone" aria-hidden="true"><i></i></div>` : ""}<div class="v27-sb"></div></div>`;
    const body = $(".v27-sb", scrim);
    const close = () => {
      const i = sheets.indexOf(h); if (i < 0) return;
      $$("video", scrim).forEach((v) => { try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {} });
      sheets.splice(i, 1); scrim.remove(); if (opts.onClose) opts.onClose();
    };
    const h = { scrim, el: scrim.firstElementChild, body, close };
    scrim.addEventListener("mousedown", (e) => { if (e.target === scrim) close(); });
    root.appendChild(scrim);
    sheets.push(h);
    if (hasGrab) wireSwipeDown(h);
    render(body, h);
    return h;
  }

  function syncCatalogEquippedFromWallet(wallet) {
    if (!wallet || !wallet.equipped) return;
    const eq = wallet.equipped;
    const avId = eq.avatar_decor_id || null;
    const ntId = eq.note_decor_id || null;
    const bnId = eq.banner_id || null;
    const mark = (it) => {
      if (!it) return;
      const k = it.kind;
      it.equipped = (k === "avatar_decor" && it.id === avId)
        || (k === "note_decor" && it.id === ntId)
        || (k === "banner" && it.id === bnId);
    };
    ST.itemsById.forEach(mark);
    if (ST.catalog && Array.isArray(ST.catalog.items)) ST.catalog.items.forEach(mark);
  }

  function equippedLabelFor(kind) {
    const eq = (ST.wallet && ST.wallet.equipped) || {};
    const id = kind === "nameplate" ? eq.banner_id : eq.avatar_decor_id;
    const it = id ? liveItem(id) : null;
    return it ? it.name : "None";
  }

  function syncLockerMenuSubtitles() {
    $$('[data-v27-eq-label="avatar_decor"]').forEach((el) => {
      const label = equippedLabelFor("avatar_decor");
      if (el.textContent !== label) el.textContent = label;
    });
    $$('[data-v27-eq-label="nameplate"]').forEach((el) => {
      const label = equippedLabelFor("nameplate");
      if (el.textContent !== label) el.textContent = label;
    });
  }

  function injectMenuCustomizeRows() {
    if (!S.user) return;
    const avLabel = esc(equippedLabelFor("avatar_decor"));
    const npLabel = esc(equippedLabelFor("nameplate"));

    // 1. DM Chat 2-Bars (=) Details Drawer
    $$(".drawer.info:not(.loka-info-drawer)").forEach((drawer) => {
      if ($("[data-v27-locker-row]", drawer)) return;
      const anchor = $('[data-carbox="wall"]', drawer) || $(".theme-grid", drawer) || $(".ci-acts", drawer);
      if (!anchor) return;
      anchor.insertAdjacentHTML("afterend", `
        <button type="button" class="set-row v27-locker-row" data-v27-locker-row="avatar_decor" data-action="v27-locker" data-kind="avatar_decor">
          ${I.avatarFrame(18)}<span class="grow">Avatar Decor</span><small class="muted" data-v27-eq-label="avatar_decor">${avLabel}</small>${I.chevRight(16)}
        </button>
        <button type="button" class="set-row v27-locker-row" data-v27-locker-row="nameplate" data-action="v27-locker" data-kind="nameplate">
          ${I.nameplate(18)}<span class="grow">Nameplate</span><small class="muted" data-v27-eq-label="nameplate">${npLabel}</small>${I.chevRight(16)}
        </button>`);
    });

    // 2. Group Chat 2-Bars (=) Settings Tab
    $$('.drawer.info.loka-info-drawer [data-tab-pane="settings"]').forEach((pane) => {
      if ($("[data-v27-locker-row]", pane)) return;
      const anchor = $('[data-action="grp-customize"]', pane);
      if (!anchor) return;
      anchor.insertAdjacentHTML("afterend", `
        <button type="button" class="loka-set-row v27-locker-row" data-v27-locker-row="avatar_decor" data-action="v27-locker" data-kind="avatar_decor">
          <span class="loka-set-ico">${I.avatarFrame(18)}</span>
          <span class="grow"><b>Avatar Decor</b><small data-v27-eq-label="avatar_decor">${avLabel}</small></span>
          <span class="loka-set-chev">${I.chevRight(16)}</span>
        </button>
        <button type="button" class="loka-set-row v27-locker-row" data-v27-locker-row="nameplate" data-action="v27-locker" data-kind="nameplate">
          <span class="loka-set-ico">${I.nameplate(18)}</span>
          <span class="grow"><b>Nameplate</b><small data-v27-eq-label="nameplate">${npLabel}</small></span>
          <span class="loka-set-chev">${I.chevRight(16)}</span>
        </button>`);
    });

    // 3. #/you Top-Right Settings & Activity Menu (#set-page)
    const setPage = $("#set-page");
    if (setPage && !$("[data-v27-locker-row]", setPage)) {
      const top = $(".s11-top", setPage);
      const secHtml = `
        <div class="s11-sec v27-set-cust">
          <div class="set-sec">Appearance &amp; Cosmetics</div>
          <button type="button" class="set-row v27-locker-row" data-v27-locker-row="avatar_decor" data-action="v27-locker" data-kind="avatar_decor">
            ${I.avatarFrame(18)}<span class="grow">Avatar Decor</span><small class="muted" data-v27-eq-label="avatar_decor">${avLabel}</small>${I.chevRight(16)}
          </button>
          <button type="button" class="set-row v27-locker-row" data-v27-locker-row="nameplate" data-action="v27-locker" data-kind="nameplate">
            ${I.nameplate(18)}<span class="grow">Nameplate</span><small class="muted" data-v27-eq-label="nameplate">${npLabel}</small>${I.chevRight(16)}
          </button>
        </div>`;
      if (top) top.insertAdjacentHTML("afterend", secHtml);
      else setPage.insertAdjacentHTML("afterbegin", secHtml);
    }

    syncLockerMenuSubtitles();
  }

  let lockerOpening = false;
  async function openLockerSheet(kind = "avatar_decor") {
    if (lockerOpening || !S.user) return;
    lockerOpening = true;
    try {
      await ensureCatalog();
      if (!ST.wallet) await refreshWallet();
    } finally { lockerOpening = false; }

    const isNp = kind === "nameplate";
    const slot = isNp ? "banner" : "avatar_decor";
    const eqKey = isNp ? "banner_id" : "avatar_decor_id";
    const title = isNp ? "Nameplates" : "Avatar Decors";
    let busy = false;

    openSheet((body, h) => {
      const render = () => {
        const items = (ST.catalog && ST.catalog.items) || [];
        const owned = items.filter((it) => it && it.owned && (isNp ? (it.ui_kind === "nameplate" || it.kind === "banner") : (it.ui_kind || it.kind) === "avatar_decor"));
        const eq = (ST.wallet && ST.wallet.equipped) || {};
        const curId = eq[eqKey] || "";
        const curItem = curId ? liveItem(curId) : null;
        const u = S.user || {};
        const pfpInner = u.avatar_url
          ? `<img src="${esc(u.avatar_url)}" alt="">`
          : esc((u.display_name || u.username || "U").charAt(0).toUpperCase());

        const previewHtml = isNp
          ? `<div class="v27-np-row" style="width:100%;max-width:300px;background-color:#12141A">
               ${curItem ? nameplateArtSvg(curItem, { animate: true }) : ""}
               <div class="v27-np-member" style="padding:0"><div class="av">${pfpInner}</div><span class="v27-np-name">${esc(u.display_name || u.username || "You")}</span></div>
             </div>`
          : `<div class="v27-dt-av v27-av-host" style="width:88px;height:88px">${pfpInner}${curItem ? avatarDecorSvg(curItem, ST.variantPick.get(curItem.id), { animate: true }) : ""}</div>`;

        body.innerHTML = `
          <div class="v27-lk-head">
            <div class="v27-lk-title">${isNp ? I.nameplate(20) : I.avatarFrame(20)}<b>${esc(title)}</b></div>
            <span class="v27-lk-count">${owned.length} owned</span>
          </div>
          <div class="v27-locker-stage">
            ${previewHtml}
            <div class="v27-lk-active-lbl">${curItem ? `Equipped: <b>${esc(curItem.name)}</b>` : "Currently equipped: <b>None</b>"}</div>
          </div>
          <div class="v27-lk-grid">
            <button type="button" class="v27-lk-card ${!curId ? "on" : ""}" data-lk-pick="__none__">
              <div class="v27-lk-thumb is-none"><span>${I.close(22)}</span></div>
              <b class="v27-lk-name">None (Unequip)</b>
              <span class="v27-lk-tag">${!curId ? "Active" : "Clear"}</span>
            </button>
            ${owned.map((it) => {
              const on = it.id === curId;
              return `<button type="button" class="v27-lk-card ${on ? "on" : ""}" data-lk-pick="${esc(it.id)}">
                <div class="v27-lk-thumb">${cardPreviewHtml(it)}</div>
                <b class="v27-lk-name">${esc(it.name)}</b>
                <span class="v27-lk-tag">${on ? `${I.check(12)} Equipped` : "Tap to equip"}</span>
              </button>`;
            }).join("")}
          </div>
          ${!owned.length ? `<p class="v27-lk-empty">No owned ${isNp ? "nameplates" : "avatar decors"} yet. Visit the Shop to unlock one.</p>` : ""}
          <div class="v27-lk-foot">
            <button type="button" class="v27-lk-shop-pill" data-lk-shop>${I.shop(15)}<span>Browse Shop</span></button>
          </div>`;
        observeDecorVideos(body);
      };
      render();

      body.addEventListener("click", async (e) => {
        if (e.target.closest("[data-lk-shop]")) {
          h.close();
          openShop("main", isNp ? "nameplate" : "avatar_decor");
          return;
        }
        const btn = e.target.closest("[data-lk-pick]");
        if (!btn || busy) return;
        const pick = btn.dataset.lkPick;
        const nextId = pick === "__none__" ? null : pick;
        const prevWallet = ST.wallet ? JSON.parse(JSON.stringify(ST.wallet)) : { balance: 0, equipped: {} };
        const curId = (prevWallet.equipped && prevWallet.equipped[eqKey]) || null;
        if (nextId === curId) return;

        busy = true;
        if (!ST.wallet) ST.wallet = { balance: 0, equipped: {} };
        if (!ST.wallet.equipped) ST.wallet.equipped = {};
        ST.wallet.equipped[eqKey] = nextId;
        syncCatalogEquippedFromWallet(ST.wallet);
        render();

        try {
          const r = await api.post("/v27/shop/equip", nextId ? { item_id: nextId } : { item_id: null, slot });
          if (r && r.wallet) ST.wallet = r.wallet;
          syncCatalogEquippedFromWallet(ST.wallet);
          if (ST.catalog) persistCatalog(ST.catalog);
          persistMe();
          applyCosmetics();
          syncLockerMenuSubtitles();
          render();
          toast(nextId ? "Equipped!" : "Unequipped");
        } catch (err) {
          ST.wallet = prevWallet;
          syncCatalogEquippedFromWallet(ST.wallet);
          render();
          fail(err);
        } finally {
          busy = false;
        }
      });
    }, { stack: true, swipe: true, cls: "v27-locker-sheet" });
  }

  // v28.8: full-height sheets close by dragging the top handle down (no X button).
  // Drag starts only in the top strip of the sheet, so it still works if another file strips the handle node.
  function wireSwipeDown(h) {
    const sheet = h.el;
    let drag = false, pid = null, y0 = 0, dy = 0, t0 = 0;
    const zoneH = () => {
      const pt = parseFloat(getComputedStyle(sheet).paddingTop) || 0;
      return pt + 34;
    };
    sheet.addEventListener("pointerdown", (e) => {
      if (e.button > 0) return;
      const r = sheet.getBoundingClientRect();
      if (e.clientY - r.top > zoneH()) return;
      if (e.target.closest("button, a, input, textarea, select")) return;
      drag = true; pid = e.pointerId; y0 = e.clientY; dy = 0; t0 = performance.now();
      try { sheet.setPointerCapture(pid); } catch (err) { /* ignore */ }
      sheet.style.transition = "none";
    });
    sheet.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== pid) return;
      dy = Math.max(0, e.clientY - y0);
      sheet.style.transform = dy ? `translateY(${dy}px)` : "";
    });
    const end = (e) => {
      if (!drag || (e && e.pointerId !== pid)) return;
      drag = false;
      try { sheet.releasePointerCapture(pid); } catch (err) { /* ignore */ }
      const v = dy / Math.max(1, performance.now() - t0);
      sheet.style.transition = "transform .22s ease";
      if (dy > 110 || (v > 0.6 && dy > 30)) {
        sheet.style.transform = "translateY(100%)";
        setTimeout(h.close, 200);
      } else {
        sheet.style.transform = "";
      }
    };
    sheet.addEventListener("pointerup", end);
    sheet.addEventListener("pointercancel", end);
  }
  const prevClose = App.actions["close-modal"];
  App.actions["close-modal"] = (el) => {
    const sc = el && el.closest && el.closest(".v27-scrim");
    if (sc) { const h = sheets.find((x) => x.scrim === sc); if (h) { h.close(); return; } }
    if (prevClose) prevClose(el);
  };

  // ============================================================ Shop Card Thumbnail Renderer
  function notePreviewCloudHtml(it, label = "24h Note", sub = "Now playing") {
    const cols = itemColors(it);
    const eff = (it.style && it.style.effect) || it.id;
    const style = `style="--v27-c1:${esc(cols[0] || "#38BDF8")};--v27-c2:${esc(cols[1] || cols[0] || "#FF2E93")};--v27-c3:${esc(cols[2] || cols[1] || cols[0] || "#818CF8")};--v27-glow:${esc(cols[0] || "#38BDF8")}66;--v27-glow2:${esc(cols[1] || cols[0] || "#FF2E93")}55"`;
    return `<div class="v27-note-preview v27-nt-${esc(eff)}" ${style}>
      <span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ""}${noteEffectsHtml(it)}
    </div>`;
  }

  function cardPreviewHtml(it) {
    const uk = it.ui_kind || it.kind;
    if (uk === "premium_pass") {
      return `<div style="display:grid;place-items:center;width:100%;height:100%;background:radial-gradient(circle,rgba(120,248,248,.24),transparent 70%)">${I.tokenGem(56)}</div>`;
    }
    if (uk === "nameplate") {
      return `<div class="v27-mini-np">
        <div class="v27-mini-np-ghost"><i></i><b></b></div>
        <div class="v27-np-row" style="background-color:#12141A;padding:6px 8px">
          ${nameplateArtSvg(it, { animate: false })}
          <span style="width:20px;height:20px;border-radius:50%;background:rgba(255,255,255,.25);display:grid;place-items:center;flex:none">${I.userGhost(12)}</span>
          <span style="height:7px;width:44px;border-radius:4px;background:rgba(255,255,255,.85)"></span>
        </div>
        <div class="v27-mini-np-ghost"><i></i><b></b></div>
      </div>`;
    }
    if (uk === "bundle") {
      const firstId = (it.bundle_items && it.bundle_items[0]) || null;
      const firstIt = firstId ? ST.itemsById.get(firstId) : null;
      if (firstIt && (firstIt.ui_kind || firstIt.kind) === "note_decor") {
        return notePreviewCloudHtml(firstIt, it.name, "Bundle");
      }
      return `<div style="display:flex;align-items:center;justify-content:center;gap:6px;width:100%;height:100%">
        <div class="v27-mini-av v27-av-host" style="width:62px;height:62px">${I.userGhost(24)}${firstIt ? avatarDecorSvg(firstIt, null, { animate: false }) : ""}</div>
      </div>`;
    }
    if (uk === "note_decor") {
      return notePreviewCloudHtml(it, "24h Note", "Vibe active");
    }
    // Avatar Effect (static preview in grid)
    return `<div class="v27-mini-av v27-av-host">${I.userGhost(26)}${avatarDecorSvg(it, ST.variantPick.get(it.id), { animate: false })}</div>`;
  }

  function shopCardHtml(it, showTokenTag = false) {
    const wished = ST.wishlist.has(it.id);
    const swatches = (it.variants || []).map((v) => `<i style="background:${esc(v.swatch)}"></i>`).join("");
    const statusHtml = it.equipped
      ? `${I.equipped(13)}<span>Equipped</span>`
      : it.owned
        ? `<span>Equip</span>`
        : `<span>Redeem</span>${I.token(12)}<span>${App.num(it.price)}</span>`;
    const barCls = it.equipped ? "is-eq" : it.owned ? "is-own" : "";
    return `<div class="v27-card ${it.owned ? "owned" : ""}" data-item="${esc(it.id)}">
      <div class="v27-card-top">
        ${showTokenTag || it.token_exclusive ? `<span class="v27-tok-tag">${I.token(15)}</span>` : ""}
        <button type="button" class="v27-wish-btn ${wished ? "on" : ""}" data-wish="${esc(it.id)}" aria-label="Wishlist">${I.heart(15, wished)}</button>
        ${cardPreviewHtml(it)}
      </div>
      <div class="v27-card-title">${esc(it.name)}</div>
      <div class="v27-card-foot">
        <div class="v27-card-bar ${barCls}">${statusHtml}</div>
        ${swatches ? `<div class="v27-swatches">${swatches}</div>` : ""}
      </div>
    </div>`;
  }

  // ============================================================ Item Detail Slide-Down Sheet (Screenshots 2, 4, 6, 9)
  function openItemDetail(itemId, onUpdated) {
    const it = ST.itemsById.get(itemId);
    if (!it) return;
    const uk = it.ui_kind || it.kind;
    let selectedBundleIdx = 0;

    openSheet((body, h) => {
      const render = () => {
        const w = ST.wallet || { balance: 0, equipped: {} };
        const u = S.user || {};
        const wished = ST.wishlist.has(it.id);
        const curVar = ST.variantPick.get(it.id) || (it.variants && it.variants[0] && it.variants[0].id);
        const varObj = it.variants ? (it.variants.find((v) => v.id === curVar) || it.variants[0]) : null;
        const pfpInner = u.avatar_url ? `<img src="${esc(u.avatar_url)}" alt="">` : esc((u.username || "U").charAt(0).toUpperCase());

        let stageHtml = "";
        let extraMeta = "";
        let primaryLabel = "Buy Decoration";

        if (uk === "premium_pass") {
          primaryLabel = "";
          stageHtml = `
            <div class="v27-pass-card">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span class="v27-pass-badge">${I.token(13)} TOKEN EXCLUSIVE</span>
                <button type="button" class="v27-wish-btn ${wished ? "on" : ""}" style="position:static" data-dwish>${I.heart(16, wished)}</button>
              </div>
              <div class="v27-pass-brand">LOKA PREMIUM</div>
              <div class="v27-pass-list">
                <div>${I.check(15)}<span>Custom effects anywhere</span></div>
                <div>${I.check(15)}<span>Custom profiles &amp; banners</span></div>
                <div>${I.check(15)}<span>1GB Uploads</span></div>
                <div>${I.check(15)}<span>HD video streaming</span></div>
                <div>${I.check(15)}<span>1.2x Quest Tokens &amp; app themes!</span></div>
              </div>
            </div>`;
        } else if (uk === "nameplate" || (uk === "banner" && it.asset_url)) {
          primaryLabel = "Buy Nameplate";
          stageHtml = `
            <div class="v27-dt-stage" style="padding:18px 14px">
              <div class="v27-dt-actions-top">
                <button type="button" class="v27-icon-btn" data-dpv aria-label="Preview">${I.eye(18)}</button>
                <button type="button" class="v27-wish-btn ${wished ? "on" : ""}" style="position:static" data-dwish>${I.heart(16, wished)}</button>
              </div>
              <div class="v27-np-preview-box" style="margin-top:24px">
                <div class="v27-np-sec">Admins — 3</div>
                <div class="v27-np-member"><div class="av" style="background:#22C55E;color:#0B0C10">P</div><span>Phibi</span></div>
                <div class="v27-np-row" style="background-color:#12141A">
                  ${nameplateArtSvg(it, { animate: true })}
                  <div class="v27-np-member" style="padding:0"><div class="av">${pfpInner}</div><span class="v27-np-name">${esc(u.display_name || u.username || "You")}</span></div>
                </div>
                <div class="v27-np-member"><div class="av" style="background:#EC4899;color:#fff">L</div><span>Locke</span></div>
                <div class="v27-np-sec">Online — 12</div>
              </div>
            </div>`;
        } else if (uk === "banner") {
          primaryLabel = "Buy Banner";
          stageHtml = `
            <div class="v27-dt-stage" style="padding:24px 14px">
              <div class="v27-dt-actions-top">
                <button type="button" class="v27-icon-btn" data-dpv aria-label="Preview">${I.eye(18)}</button>
                <button type="button" class="v27-wish-btn ${wished ? "on" : ""}" style="position:static" data-dwish>${I.heart(16, wished)}</button>
              </div>
              <div style="width:100%;margin-top:18px">${bannerHtml(it, "v27-banner", { animate: true })}</div>
            </div>`;
        } else if (uk === "bundle") {
          primaryLabel = "Buy Bundle";
          const bItems = (it.bundle_items || []).map((bid) => ST.itemsById.get(bid)).filter(Boolean);
          const activeSub = bItems[selectedBundleIdx] || bItems[0];
          const subPreview = activeSub
            ? (activeSub.ui_kind === "nameplate"
              ? `<div class="v27-np-row" style="width:100%;background-color:#12141A">${nameplateArtSvg(activeSub, { animate: true })}<div class="v27-np-member" style="padding:0"><div class="av">${pfpInner}</div><span class="v27-np-name">${esc(u.display_name || u.username || "You")}</span></div></div>`
              : activeSub.kind === "banner"
                ? bannerHtml(activeSub, "v27-banner", { animate: true })
                : activeSub.kind === "note_decor"
                  ? `<div style="display:flex;flex-direction:column;align-items:center;gap:12px">${notePreviewCloudHtml(activeSub, "Mood: Starlight", "Loka Radio")}<div class="v27-dt-av" style="width:90px;height:90px">${pfpInner}</div></div>`
                  : `<div class="v27-dt-av v27-av-host">${pfpInner}${avatarDecorSvg(activeSub, null, { animate: true })}</div>`)
            : "";
          stageHtml = `
            <div class="v27-dt-stage">
              <div class="v27-dt-actions-top">
                <button type="button" class="v27-icon-btn" data-dpv aria-label="Preview">${I.eye(18)}</button>
                <button type="button" class="v27-wish-btn ${wished ? "on" : ""}" style="position:static" data-dwish>${I.heart(16, wished)}</button>
              </div>
              ${subPreview}
            </div>`;
          extraMeta = `
            <div style="font-size:13px;color:var(--v27-mut);margin-top:4px">Bundle includes ${bItems.length} items</div>
            <div class="v27-bundle-thumbs">
              ${bItems.map((sub, idx) => `<button type="button" class="v27-bthumb ${idx === selectedBundleIdx ? "on" : ""}" data-bidx="${idx}">${cardPreviewHtml(sub)}</button>`).join("")}
            </div>
            ${activeSub ? `<div style="font-size:13px;color:#fff;font-weight:700">${esc(activeSub.name)} <span style="color:var(--v27-mut);font-weight:500">- ${activeSub.ui_kind === "nameplate" ? "Nameplate" : activeSub.kind === "banner" ? "Profile Banner" : activeSub.kind === "note_decor" ? "Note Effect" : "Avatar Effect"}</span></div>` : ""}`;
        } else if (uk === "note_decor") {
          primaryLabel = "Buy Note Effect";
          stageHtml = `
            <div class="v27-dt-stage" style="gap:14px">
              <div class="v27-dt-actions-top">
                <button type="button" class="v27-icon-btn" data-dpv aria-label="Preview">${I.eye(18)}</button>
                <button type="button" class="v27-wish-btn ${wished ? "on" : ""}" style="position:static" data-dwish>${I.heart(16, wished)}</button>
              </div>
              ${notePreviewCloudHtml(it, "Late night vibes", "Midnight City - M83")}
              <div class="v27-dt-av" style="width:94px;height:94px">${pfpInner}</div>
            </div>`;
        } else {
          stageHtml = `
            <div class="v27-dt-stage">
              <div class="v27-dt-actions-top">
                <button type="button" class="v27-icon-btn" data-dpv aria-label="Preview">${I.eye(18)}</button>
                <button type="button" class="v27-wish-btn ${wished ? "on" : ""}" style="position:static" data-dwish>${I.heart(16, wished)}</button>
              </div>
              <div class="v27-dt-av v27-av-host">${pfpInner}${avatarDecorSvg(it, curVar, { animate: true })}</div>
            </div>`;
          if (it.variants && it.variants.length) {
            extraMeta = `
              <div style="font-size:13px;font-weight:700;color:#fff">Option <span style="color:var(--v27-mut);font-weight:500;margin-left:6px">${esc(varObj.label)}</span></div>
              <div class="v27-var-row">
                ${it.variants.map((v) => `<button type="button" class="v27-var-dot ${v.id === curVar ? "on" : ""}" style="background:${esc(v.swatch)}" data-var="${esc(v.id)}" aria-label="${esc(v.label)}"></button>`).join("")}
              </div>`;
          }
        }

        const desc = uk === "premium_pass"
          ? "A taste of the good life! Boosts all quest rewards by 1.2x."
          : uk === "nameplate"
            ? "Make your name stand out across chats, member lists & profiles."
            : uk === "note_decor"
              ? "Add animated aura and sparkling effects to your 24h Notes."
              : uk === "banner"
                ? "Animated banner across your profile and active chat headers."
                : uk === "bundle"
                  ? ""
                  : "Give your avatar an animated cosmetic frame.";

        let ctaHtml = "";
        if (it.equipped) {
          ctaHtml = `<div class="v27-cta-stack"><button type="button" class="v27-btn-primary" data-duneq>${I.equipped(16)}<span>Equipped</span></button></div>`;
        } else if (it.owned && uk !== "premium_pass") {
          ctaHtml = `<div class="v27-cta-stack"><button type="button" class="v27-btn-primary" data-deq>${I.check(16)}<span>Equip</span></button></div>`;
        } else if (uk === "premium_pass") {
          const canAfford = w.balance >= it.price;
          ctaHtml = `<div class="v27-cta-stack"><button type="button" class="v27-btn-redeem" data-dbuy ${canAfford ? "" : "disabled"}>Redeem ${I.token(15)} ${App.num(it.price)}</button></div>`;
        } else {
          const canAfford = w.balance >= it.price;
          ctaHtml = `
            <div class="v27-cta-stack">
              <div class="v27-cta-row">
                <button type="button" class="v27-btn-primary" data-dbuy ${canAfford ? "" : "disabled"}>Buy</button>
                <button type="button" class="v27-btn-gift" data-dgift aria-label="Gift">${I.gift(18)}</button>
              </div>
              <button type="button" class="v27-btn-redeem" data-dbuy ${canAfford ? "" : "disabled"}>Redeem ${I.token(15)} ${App.num(it.price)}</button>
            </div>`;
        }

        body.innerHTML = `
          ${stageHtml}
          <div>
            <h3 style="margin:6px 0 4px;font-size:20px;font-weight:800;color:#fff">${esc(it.name)}${varObj ? ` (${esc(varObj.label)})` : ""}</h3>
            ${desc ? `<p style="margin:0;font-size:13.5px;color:var(--v27-mut)">${esc(desc)}</p>` : ""}
          </div>
          ${extraMeta}
          ${ctaHtml}
          ${it.owned && it.kind === "banner" && (uk === "nameplate" || it.asset_url) ? `<div class="v27-cta-stack"><button type="button" class="v27-btn-redeem" data-dchat>Equip on a group or channel</button></div>` : ""}`;
        observeDecorVideos(body);
      };
      render();

      body.addEventListener("click", async (e) => {
        if (e.target.closest("[data-dwish]")) {
          if (ST.wishlist.has(it.id)) ST.wishlist.delete(it.id); else ST.wishlist.add(it.id);
          saveWish(ST.wishlist);
          render();
          if (onUpdated) onUpdated();
          return;
        }
        if (e.target.closest("[data-dpv]")) {
          const stage = $(".v27-dt-stage", body);
          if (stage) {
            $$('video[data-loka-decor="play"]', stage).forEach((v) => {
              try { v.currentTime = 0; v.play().catch(() => {}); } catch (err) {}
            });
          }
          toast(`Previewing ${it.name}`);
          return;
        }
        if (e.target.closest("[data-dchat]")) { openChatNameplatePicker(it); return; }
        const vb = e.target.closest("[data-var]");
        if (vb) { ST.variantPick.set(it.id, vb.dataset.var); render(); return; }
        const bb = e.target.closest("[data-bidx]");
        if (bb) { selectedBundleIdx = Number(bb.dataset.bidx) || 0; render(); return; }
        if (e.target.closest("[data-dgift]")) { toast("Pick a recipient in chat or on a video to send a gift"); return; }
        const buy = e.target.closest("[data-dbuy]");
        if (buy) {
          buy.disabled = true;
          try {
            await api.post("/v27/shop/buy", { item_id: it.id });
            ST.catalog = null; await ensureCatalog(true);
            toast(uk === "premium_pass" ? "Premium Pass activated!" : "Redeemed!");
            h.close();
            if (onUpdated) onUpdated();
          } catch (err) { fail(err); buy.disabled = false; }
          return;
        }
        const eq = e.target.closest("[data-deq]");
        if (eq) {
          eq.disabled = true;
          try {
            await api.post("/v27/shop/equip", { item_id: it.id });
            ST.catalog = null; await ensureCatalog(true);
            applyCosmetics();
            toast("Equipped!");
            h.close();
            if (onUpdated) onUpdated();
          } catch (err) { fail(err); eq.disabled = false; }
          return;
        }
        const uneq = e.target.closest("[data-duneq]");
        if (uneq) {
          uneq.disabled = true;
          try {
            if (it.kind === "bundle") {
              const slots = Array.from(new Set((it.bundle_items || []).map((bid) => (ST.itemsById.get(bid) || {}).kind).filter(Boolean)));
              if (slots.length) {
                await Promise.all(slots.map((slot) => api.post("/v27/shop/equip", { item_id: null, slot })));
              } else {
                await api.post("/v27/shop/equip", { item_id: null, slot: "bundle" });
              }
            } else {
              await api.post("/v27/shop/equip", { item_id: null, slot: it.kind });
            }
            ST.catalog = null; await ensureCatalog(true);
            applyCosmetics();
            toast("Unequipped");
            h.close();
            if (onUpdated) onUpdated();
          } catch (err) { fail(err); uneq.disabled = false; }
        }
      });
    }, { stack: true });
  }

  async function openPremiumQuick() {
    await ensureCatalog();
    if (ST.itemsById.has("pass_3d")) openItemDetail("pass_3d");
    else openShop("token_shop");
  }

  // ============================================================ Shop Sheet (Dynamic Custom User Cosmetics)
  const DEFAULT_COLLECTIONS = [
    { id: "av_featured", title: "Featured Avatar Frames", sub: "Custom collectible avatar decorations", g: ["#1E1B4B", "#4F46E5", "#38BDF8"] },
    { id: "av_anime", title: "Anime & Characters", sub: "Expressive character rings & effects", g: ["#4C0519", "#BE185D", "#F472B6"] },
    { id: "av_cosmic", title: "Cosmic & Fantasy", sub: "Celestial auras, butterflies & glowing halos", g: ["#3B0764", "#7C3AED", "#EC4899"] },
    { id: "av_cyber", title: "Arcade & Cyber", sub: "Neon frames, tech HUDs & gaming drops", g: ["#0F172A", "#0284C7", "#22D3EE"] },
    { id: "np_animated", title: "Animated Nameplates", sub: "Motion WebM nameplates for chats & profile", g: ["#0C4A6E", "#1D4ED8", "#A855F7"] },
    { id: "np_atmospheric", title: "Scenic & World Plates", sub: "Skies, elements & zodiac motion banners", g: ["#064E3B", "#0F766E", "#38BDF8"] },
  ];

  let sheetOpening = false;   // v28.3: one open per tap while data loads
  async function openShop(initialMode = "main", initialCat = "all") {
    if (sheetOpening) return;
    sheetOpening = true;
    try {
      if (!ST.catalog) await ensureCatalog();
      if (!ST.wallet) await refreshWallet(); else refreshWallet();
    } finally { sheetOpening = false; }
    let mode = initialMode; // "main" | "token_shop"
    let catFilter = initialCat || "all";
    let colFilter = "";
    let searchQ = "";
    let showCats = true;
    let wishlistOnly = false;
    let pageLimit = 36;

    openSheet((body, h) => {
      body.innerHTML = `
        <div class="v27-topbar">
          <div class="v27-tb-l">
            <span class="v27-title">${I.shop(20, 2.2)}<span data-shop-title>Shop</span></span>
          </div>
          <div class="v27-tb-r">
            <button type="button" class="v27-bal-chip" data-toggle-mode title="Token Shop">${I.token(15)}<span data-v27-bal>${App.num((ST.wallet && ST.wallet.balance) || 0)}</span></button>
            <button type="button" class="v27-icon-btn" data-toggle-wish aria-label="Wishlist">${I.heart(18, false)}</button>
            <button type="button" class="v27-icon-btn" data-toggle-cats aria-label="Categories">${I.menu(18)}</button>
          </div>
        </div>
        <div class="v27-shop-search-wrap">
          ${I.search(16)}
          <input type="search" class="v27-shop-search" data-shop-search placeholder="Search avatar effects & nameplates..." autocomplete="off">
        </div>
        <div class="v27-cat-bar" data-shop-cats></div>
        <div data-shop-content></div>`;

      const titleEl = $("[data-shop-title]", body);
      const wishBtn = $("[data-toggle-wish]", body);
      const catsEl = $("[data-shop-cats]", body);
      const listEl = $("[data-shop-content]", body);
      const searchIn = $("[data-shop-search]", body);

      const render = () => {
        const w = ST.wallet || { balance: 0 };
        const items = (ST.catalog && ST.catalog.items) || [];
        const collections = (ST.catalog && ST.catalog.collections && ST.catalog.collections.length) ? ST.catalog.collections : DEFAULT_COLLECTIONS;
        if (titleEl) titleEl.textContent = mode === "token_shop" ? "Tokens" : "Shop";
        $$("[data-v27-bal]", body).forEach((n) => { n.textContent = App.num(w.balance); });
        if (wishBtn) {
          wishBtn.classList.toggle("active", wishlistOnly);
          wishBtn.innerHTML = I.heart(18, wishlistOnly);
        }
        if (catsEl) {
          catsEl.style.display = showCats ? "" : "none";
          if (showCats) {
            catsEl.innerHTML = [["all", "All"], ["avatar_decor", "Avatar Effects"], ["nameplate", "Nameplates"], ["token_shop", "Token Shop"]].map(([k, l]) =>
              `<button type="button" data-cat="${k}" class="${(k === "token_shop" && mode === "token_shop") || (mode === "main" && !colFilter && catFilter === k) ? "on" : ""}">${l}</button>`
            ).join("");
          }
        }

        let list = items;
        if (wishlistOnly) list = list.filter((it) => ST.wishlist.has(it.id));
        const q = searchQ.trim().toLowerCase();
        if (q) list = list.filter((it) => (it.name || "").toLowerCase().includes(q) || (it.collection || "").toLowerCase().includes(q));

        let innerHtml = "";
        if (mode === "token_shop") {
          const tokItems = list.filter((it) => it.token_exclusive || it.ui_kind === "premium_pass");
          const slice = tokItems.slice(0, pageLimit);
          innerHtml = `
            <div class="v27-tok-hero">
              <div style="flex:1;min-width:0">
                <h4>EARN THROUGH QUESTS.<br>SPEND IN THE SHOP.</h4>
                <p>Unlock passes, nameplates &amp; effects with your Tokens.</p>
                <button type="button" class="v27-earn-btn" data-go-quests>Earn Tokens</button>
              </div>
              <div style="flex:none">${I.tokenGem(74)}</div>
            </div>
            <div class="v27-sgrid">${slice.map((it) => shopCardHtml(it, true)).join("")}</div>
            ${tokItems.length > slice.length ? `<button type="button" class="v27-more-btn" data-shop-more>Show more (${tokItems.length - slice.length} left)</button>` : ""}`;
        } else if (colFilter || catFilter !== "all" || wishlistOnly || q) {
          const filtered = list.filter((it) => {
            if (colFilter && it.collection !== colFilter) return false;
            if (catFilter !== "all" && (it.ui_kind || it.kind) !== catFilter) return false;
            return true;
          });
          const colObj = colFilter ? collections.find((c) => c.id === colFilter) : null;
          const backHdr = colObj
            ? `<div class="v27-col-banner" data-clear-col style="background:linear-gradient(125deg,${colObj.g.join(",")})"><div class="v27-col-meta"><b>${esc(colObj.title)}</b><small>${filtered.length} items · Tap to view all collections</small></div><span class="v27-col-arrow">${I.close(16)}</span></div>`
            : "";
          const slice = filtered.slice(0, pageLimit);
          innerHtml = filtered.length
            ? `${backHdr}<div class="v27-sgrid">${slice.map((it) => shopCardHtml(it)).join("")}</div>${filtered.length > slice.length ? `<button type="button" class="v27-more-btn" data-shop-more>Show more (${filtered.length - slice.length} remaining)</button>` : ""}`
            : `${backHdr}<p style="text-align:center;color:var(--v27-mut);padding:28px 0">No cosmetics match this filter.</p>`;
        } else {
          innerHtml = collections.map((col) => {
            const cItems = list.filter((it) => it.collection === col.id);
            if (!cItems.length) return "";
            const preview = cItems.slice(0, 8);
            return `
              <div class="v27-col-banner" data-col="${esc(col.id)}" style="background:linear-gradient(125deg,${col.g.join(",")})">
                <div class="v27-col-meta"><b>${esc(col.title)}</b><small>${esc(col.sub)} (${cItems.length})</small></div>
                <span class="v27-col-arrow">${I.chevRight(18)}</span>
              </div>
              <div class="v27-sgrid">${preview.map((it) => shopCardHtml(it)).join("")}</div>`;
          }).join("");
        }

        if (listEl) listEl.innerHTML = innerHtml;
        observeDecorVideos(listEl || body);
      };
      render();

      if (searchIn) {
        searchIn.addEventListener("input", () => {
          searchQ = searchIn.value || "";
          pageLimit = 36;
          render();
        });
      }

      body.addEventListener("click", (e) => {
        if (e.target.closest("[data-close-s]")) { h.close(); return; }
        if (e.target.closest("[data-toggle-mode]")) { mode = mode === "token_shop" ? "main" : "token_shop"; pageLimit = 36; render(); return; }
        if (e.target.closest("[data-toggle-wish]")) { wishlistOnly = !wishlistOnly; pageLimit = 36; render(); return; }
        if (e.target.closest("[data-toggle-cats]")) { showCats = !showCats; render(); return; }
        if (e.target.closest("[data-go-quests]")) { h.close(); openQuests(); return; }
        if (e.target.closest("[data-shop-more]")) { pageLimit += 40; render(); return; }
        if (e.target.closest("[data-clear-col]")) { colFilter = ""; pageLimit = 36; render(); return; }
        const colEl = e.target.closest("[data-col]");
        if (colEl && !e.target.closest("[data-item]")) {
          colFilter = colEl.dataset.col || "";
          mode = "main";
          catFilter = "all";
          pageLimit = 36;
          render();
          return;
        }
        const cb = e.target.closest("[data-cat]");
        if (cb) {
          const k = cb.dataset.cat;
          colFilter = "";
          pageLimit = 36;
          if (k === "token_shop") { mode = "token_shop"; }
          else { mode = "main"; catFilter = k; }
          render();
          return;
        }
        const wb = e.target.closest("[data-wish]");
        if (wb) {
          e.stopPropagation();
          const id = wb.dataset.wish;
          if (ST.wishlist.has(id)) ST.wishlist.delete(id); else ST.wishlist.add(id);
          saveWish(ST.wishlist);
          render();
          return;
        }
        const card = e.target.closest("[data-item]");
        if (card) { openItemDetail(card.dataset.item, render); }
      });
    }, { full: true });
  }

  // ============================================================ Quests Slide-Down Sheet (Screenshot 1)
  function questCoverArt(q) {
    const cover = q.cover || q.period || "daily";
    const pal = cover === "spotlight_neon"
      ? ["#1E1B4B", "#0F172A", "#22C55E"]
      : cover === "spotlight_arcade"
        ? ["#0C4A6E", "#1E293B", "#38BDF8"]
        : cover === "weekly"
          ? ["#3B0764", "#1E1B4B", "#A855F7"]
          : ["#0F172A", "#1E293B", "#5865F2"];
    return `<svg class="v27-qart" viewBox="0 0 360 202" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="qg_${esc(q.id)}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${pal[0]}"/><stop offset="60%" stop-color="${pal[1]}"/><stop offset="100%" stop-color="${pal[2]}" stop-opacity=".65"/></linearGradient></defs>
      <rect width="360" height="202" fill="url(#qg_${esc(q.id)})"/>
      <circle cx="290" cy="48" r="68" fill="${pal[2]}" opacity=".22"/>
      <circle cx="70" cy="148" r="54" fill="#5865F2" opacity=".18"/>
    </svg>`;
  }

  async function openQuests() {
    if (sheetOpening) return;
    sheetOpening = true;
    try {
      if (!ST.catalog) await ensureCatalog();
      if (!ST.wallet) await refreshWallet(); else refreshWallet();
    } finally { sheetOpening = false; }
    let questsData = ST.questsData || null;
    let periodFilter = "all";

    openSheet((body, h) => {
      const render = () => {
        const w = ST.wallet || { balance: 0 };
        const qs = ((questsData && questsData.quests) || []).filter((q) => periodFilter === "all" || q.period === periodFilter);
        body.innerHTML = `
          <div class="v27-topbar">
            <div class="v27-tb-l">
              <span class="v27-title">${I.quests(20, 2.2)}<span>Quests</span></span>
            </div>
            <div class="v27-tb-r">
              <button type="button" class="v27-bal-chip" data-open-tshop>${I.token(15)}<span data-v27-bal>${App.num(w.balance)}</span></button>
              <button type="button" class="v27-icon-btn blurple" data-qfilter aria-label="Filter quests">${I.filter(18)}</button>
            </div>
          </div>

          <div class="v27-lt-banner">
            <b>Limited-Time Quests</b>
            <span>Quick chances to earn tokens show up here. Check back soon.</span>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between">
            <h3 style="margin:0;font-size:17px;font-weight:800;color:#fff">Quests</h3>
            <span style="font-size:12px;color:var(--v27-mut)">Streak: ${(questsData && questsData.streak && questsData.streak.count) || 0}d</span>
          </div>

          ${qs.map((q) => {
            const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
            const st = ST.spotlightTimers.get(q.id);
            const priText = q.claimed
              ? "Claimed"
              : q.claimable
                ? "Claim"
                : st
                  ? `Watch ${st.sec}s`
                  : q.spotlight
                    ? `Watch ${q.target}s`
                    : `${q.progress}/${q.target}`;
            return `<div class="v27-qcard">
              <div class="v27-qcover">
                ${questCoverArt(q)}
                <div class="v27-qmeta">
                  <span>${esc(q.ends || "")}</span>
                </div>
              </div>
              <div class="v27-qbody">
                <div class="v27-qgem">${I.tokenGem(36)}</div>
                <div class="v27-qinfo">
                  <span class="v27-qtag">${esc(q.tag || q.period)}</span>
                  <div class="v27-qreward">
                    <span>Claim ${I.token(14)} ${App.num(q.reward_with_bonus)}</span>
                    <button type="button" class="v27-unlock-pill" data-unlock-mult>Unlock 1.2x</button>
                  </div>
                  <div class="v27-qdesc">${esc(q.title)}</div>
                  <div class="v27-qprog-bar"><i style="width:${pct}%"></i></div>
                </div>
              </div>
              <div class="v27-qacts">
                <button type="button" class="v27-qbtn-sec" data-qcta="${esc(q.id)}">${esc(q.cta || "Open")}</button>
                <button type="button" class="v27-qbtn-pri" data-qpri="${esc(q.id)}" ${q.claimed || (!q.claimable && !q.spotlight) ? "disabled" : ""}>${q.claimable && !q.claimed ? `Claim ${I.token(14)} ${App.num(q.reward_with_bonus)}` : esc(priText)}</button>
                <button type="button" class="v27-qbtn-more" aria-label="More">${I.more(16)}</button>
              </div>
            </div>`;
          }).join("")}`;
      };
      render();
      api.get("/v27/quests").then((d) => { questsData = ST.questsData = d; if (body.isConnected) render(); }).catch(() => {});

      body.addEventListener("click", async (e) => {
        if (e.target.closest("[data-close-q]")) { h.close(); return; }
        if (e.target.closest("[data-open-tshop]")) { h.close(); openShop("token_shop"); return; }
        if (e.target.closest("[data-unlock-mult]")) { openPremiumQuick(); return; }
        if (e.target.closest("[data-qfilter]")) {
          periodFilter = periodFilter === "all" ? "daily" : periodFilter === "daily" ? "weekly" : "all";
          toast(`Filter: ${periodFilter}`);
          render();
          return;
        }
        const cta = e.target.closest("[data-qcta]");
        if (cta) {
          const q = ((questsData && questsData.quests) || []).find((x) => x.id === cta.dataset.qcta);
          h.close();
          if (q && q.id === "d_scroll_reels") App.go("/reels");
          else if (q && q.id === "d_send_chats") App.go("/messages");
          else App.go("/home");
          return;
        }
        const pri = e.target.closest("[data-qpri]");
        if (pri) {
          const qid = pri.dataset.qpri;
          const q = ((questsData && questsData.quests) || []).find((x) => x.id === qid);
          if (!q || q.claimed) return;
          if (q.claimable) {
            pri.disabled = true;
            try {
              const r = await api.post("/v27/claim", { quest_id: qid });
              toast(`+${r.reward} Tokens claimed!`);
              questsData = await api.get("/v27/quests");
              await refreshWallet();
              render();
            } catch (err) { fail(err); pri.disabled = false; }
            return;
          }
          if (q.spotlight && !ST.spotlightTimers.has(qid)) {
            let sec = q.target || 30;
            const entry = {
              sec,
              timer: setInterval(async () => {
                entry.sec -= 1;
                if (entry.sec <= 0) {
                  clearInterval(entry.timer);
                  ST.spotlightTimers.delete(qid);
                  try {
                    await api.post("/v27/quests/spotlight-complete", { quest_id: qid, watched_seconds: q.target || 30 });
                    questsData = await api.get("/v27/quests");
                    toast("Quest complete! Tap Claim.");
                  } catch (err) { /* ignore */ }
                }
                if (document.body.contains(body)) render();
              }, 1000),
            };
            ST.spotlightTimers.set(qid, entry);
            render();
          }
        }
      });
    }, {
      full: true,
      onClose: () => {
        ST.spotlightTimers.forEach((v) => clearInterval(v.timer));
        ST.spotlightTimers.clear();
      },
    });
  }

  // ============================================================ Anti-AFK 60s Watch Heartbeat & Reel Scroll Tracker
  let lastActivityAt = Date.now(), lastReelId = "", lastReelBeatAt = 0;
  ["pointerdown", "keydown", "scroll", "wheel", "touchstart"].forEach((ev) =>
    window.addEventListener(ev, () => { lastActivityAt = Date.now(); }, { passive: true })
  );

  setInterval(() => {
    if (!S.user || document.visibilityState !== "visible") return;
    const idle_s = Math.floor((Date.now() - lastActivityAt) / 1000);
    if (idle_s > 90) return;

    const liveVid = $(".v26-roomwrap video");
    if (liveVid && !liveVid.paused && !liveVid.ended && liveVid.readyState >= 2) {
      api.post("/v27/heartbeat", { kind: "live", target_id: null, visible: true, idle_s }).catch(() => {});
      return;
    }
    const watchVid = $(".watch video");
    if (watchVid && !watchVid.paused && !watchVid.ended && watchVid.readyState >= 2) {
      const m = location.hash.match(/watch\/([^/?]+)/);
      api.post("/v27/heartbeat", { kind: "video", target_id: m ? m[1] : null, visible: true, idle_s }).catch(() => {});
    }
  }, 60000);

  function trackReelScroll() {
    if (!S.user || document.visibilityState !== "visible") return;
    const reels = $$("#reels .reel");
    for (const r of reels) {
      const rect = r.getBoundingClientRect();
      if (rect.top >= -40 && rect.top < window.innerHeight * 0.5) {
        const id = r.dataset.id;
        if (id && id !== lastReelId && Date.now() - lastReelBeatAt > 1600) {
          lastReelId = id; lastReelBeatAt = Date.now();
          api.post("/v27/heartbeat", { kind: "reel", target_id: id, visible: true, idle_s: 0 }).catch(() => {});
        }
        break;
      }
    }
  }

  // ============================================================ Unified Gifting (Videos, Live)
  function spawnBurst(gift) {
    const el = document.createElement("div");
    el.className = "v27-burst";
    el.style.color = gift.tier >= 4 ? "#F59E0B" : gift.tier >= 3 ? "#38BDF8" : "#FF2E93";
    el.innerHTML = `${(I[gift.id] || I.spark)(72)}<span>${esc(gift.name)} · ${gift.orbs}</span>`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1700);
  }

  async function openGiftSheet(surface, targetId, receiverId) {
    if (surface === "reel") return;
    await ensureCatalog();
    await refreshWallet();
    const gifts = (ST.catalog && ST.catalog.gifts) || [
      { id: "spark", name: "Spark", orbs: 10, tier: 1 },
      { id: "neon_heart", name: "Neon Heart", orbs: 50, tier: 2 },
      { id: "cyber_rocket", name: "Cyber Rocket", orbs: 200, tier: 3 },
      { id: "loka_crown", name: "Loka Crown", orbs: 500, tier: 4 },
    ];
    openSheet((body, h) => {
      body.innerHTML = `
        <div class="v27-topbar">
          <div class="v27-tb-l"><span class="v27-title">${I.gift(18)}<span>Send Gift</span></span></div>
          <div class="v27-tb-r"><span class="v27-bal-chip">${I.token(15)}<span>${App.num((ST.wallet && ST.wallet.balance) || 0)}</span></span></div>
        </div>
        <div class="v27-grid">${gifts.map((g) => `<button type="button" class="v27-item" data-g="${esc(g.id)}">
          <span style="color:${g.tier >= 4 ? "var(--v27-gold)" : g.tier >= 3 ? "var(--v27-sky)" : "var(--v27-coral)"}">${(I[g.id] || I.spark)(28)}</span>
          <b>${esc(g.name)}</b><span class="v27-rar">${I.token(12)} ${g.orbs}</span></button>`).join("")}
        </div>`;
      body.addEventListener("click", async (e) => {
        const gb = e.target.closest("[data-g]"); if (!gb) return;
        gb.disabled = true;
        try {
          const ref = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          const r = await api.post("/v27/gifts/send", { surface, target_id: targetId, gift_id: gb.dataset.g, receiver_id: receiverId || null, client_ref: ref });
          ST.wallet = r.wallet; persistMe(); updateBalanceUI();
          ST.supporters.add(targetId);
          spawnBurst(r.gift);
          injectGiftButtons();
          h.close();
        } catch (err) { fail(err); gb.disabled = false; }
      });
    });
  }

  function injectGiftButtons() {
    // v28.5: on Watch, "Send Gift" lives in the ... sheet (page1.js)
    const wm = $(".w-meta");
    if (wm && !$(".v27-sup-badge", wm)) {
      const m = location.hash.match(/watch\/([^/?]+)/);
      if (m && ST.supporters.has(m[1])) {
        wm.insertAdjacentHTML("beforeend", `<span class="v27-sup-badge">${I.crown(12)} Supporter</span>`);
      }
    }
    $$('#reels .reel .reel-side [data-v27="gift"]').forEach((el) => el.remove());
  }

  // ============================================================ Global Wiring, Route Persistence & Debounced Observers
  App.openOrbsShop = (tab) => openShop(tab === "quests" ? "main" : "main");
  App.openTokensShop = openShop;
  App.openQuests = openQuests;
  App.openOrbsGift = openGiftSheet;
  App.openCosmeticLocker = openLockerSheet;
  App.refreshCosmetics = () => scheduleScan(true);
  App.tokenIcon = I.token;
  App.actions["v27-locker"] = (el) => openLockerSheet((el && el.dataset && el.dataset.kind) || "avatar_decor");

  const prevPaintSettings11 = App.paintSettings11;
  App.paintSettings11 = function () {
    if (prevPaintSettings11) prevPaintSettings11.apply(this, arguments);
    injectMenuCustomizeRows();
  };
  const prevChatInfo = App.actions["chat-info"];
  if (prevChatInfo) {
    App.actions["chat-info"] = function () {
      const r = prevChatInfo.apply(this, arguments);
      injectMenuCustomizeRows();
      scheduleScan(true);
      return r;
    };
  }

  function applyAll() {
    if (!S.user) return;
    hydrateCache();
    cleanTopbarPill();
    injectYouUI();
    injectGiftButtons();
    applyCosmetics();
    injectMenuCustomizeRows();
    trackReelScroll();
  }

  let scanTimer = 0;
  // v28.7: scans outside a LokaBus batch run with the shared observer muted, so our own writes never re-queue a scan
  const Bus = window.LokaBus;
  let fallbackMo = null;
  const runScan = () => {
    if (Bus) { Bus.mute(applyAll); return; }
    if (fallbackMo) fallbackMo.disconnect();
    try { applyAll(); }
    finally { if (fallbackMo) fallbackMo.observe(document.body, { childList: true, subtree: true }); }
  };
  const scheduleScan = (immediate = false) => {
    if (!S.user) return;
    if (immediate) {
      requestAnimationFrame(runScan);
    }
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => {
      scanTimer = 0;
      runScan();
    }, 150);
  };

  // v28.7: no private body observer; the shared LokaBus batch (already 120ms-debounced, observer paused) drives the scan
  const isV27Node = (n) => n && n.nodeType === 1 && /\bv27-/.test((n.getAttribute && n.getAttribute("class")) || "");
  const onBatch = (batch) => {
    if (!S.user) return;
    const relevant = batch.added.some((n) => (n.nodeType === 1 && !isV27Node(n))
        || (n.nodeType === 3 && n.parentNode && n.parentNode.classList && n.parentNode.classList.contains("avatar")))
      || batch.removed.some((r) => isV27Node(r.node) && r.parent && r.parent.isConnected);
    if (!relevant) return;
    clearTimeout(scanTimer); scanTimer = 0;
    applyAll();                       // observer is already paused for the whole batch
  };

  // Preserve & hook App.onRouted so every tab/page/back route applies cosmetics at 0ms
  const prevOnRouted = App.onRouted;
  App.onRouted = function (name) {
    if (prevOnRouted) prevOnRouted.apply(this, arguments);
    if (hoveredAvatars.size) setHoveredAvatars([]);
    if (name === "you") setDockAway(false);
    if (S.user) {
      ensureCatalog();
      scheduleScan(true);
    }
  };

  // Preserve & hook App.session enter/reset for account switches & logout
  if (App.session) {
    const prevEnter = App.session.enter;
    const prevReset = App.session.reset;
    if (prevEnter) {
      App.session.enter = async function () {
        const res = await prevEnter.apply(this, arguments);
        hydrateCache();
        ensureCatalog();
        scheduleScan(true);
        return res;
      };
    }
    if (prevReset) {
      App.session.reset = function () {
        resetState();
        return prevReset.apply(this, arguments);
      };
    }
  }

  // Edit Profile "Banners (New)" row opens Shop Nameplates instead of "Not available yet"
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest(".v21-full [data-banner]");
    if (!b) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    openShop("main", "nameplate");
  }, true);

  if (Bus) {
    Bus.onDomChange(onBatch);
    Bus.onRoute((name) => { if (name === "you") setDockAway(false); scheduleScan(true); });
  } else {
    // fallback only if v28_core_perf.js failed to load
    fallbackMo = new MutationObserver(() => scheduleScan(false));
    fallbackMo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("hashchange", () => scheduleScan(true));
    window.addEventListener("popstate", () => scheduleScan(true));
  }
  // v28.7: reel tracking reads layout, so it runs at most once per frame instead of on every scroll event
  let reelRaf = 0;
  window.addEventListener("scroll", () => {
    if (!reelRaf) reelRaf = requestAnimationFrame(() => { reelRaf = 0; trackReelScroll(); });
  }, { capture: true, passive: true });
  // Refresh expired peer cosmetics (>45s TTL) on tab return or passive idle
  document.addEventListener("visibilitychange", () => { if (!document.hidden && S.user) scheduleScan(false); });
  window.addEventListener("focus", () => { if (S.user) scheduleScan(false); });
  setInterval(() => { if (S.user && !document.hidden) scheduleScan(false); }, COS_TTL);
  if (S.user) {
    hydrateCache();
    ensureCatalog();
    scheduleScan(true);
  }
  setTimeout(() => { if (S.user) { hydrateCache(); ensureCatalog(); scheduleScan(true); } }, 350);
})();
