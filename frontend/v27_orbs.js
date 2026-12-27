/* LokaChat v31: High-Craft Cosmetics Locker (Free + Loka Premium) & Live Canvas Renderers */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  if (!App || !api) return;
  const { $, $$, esc, toast, fail } = App;

  // ============================================================ Vector SVG Icons (24x24 rounded-cap, stroke-width 2.2, zero emojis)
  const svg = (d, w = 24, h = 24, fill = "none", sw = 2.2) =>
    `<svg width="${w}" height="${h}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

  const I = {
    premium: (w = 24, sw = 2.2) => svg('<path d="M12 3l2.6 5.5 6 .9-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.4 9.4l6-.9z"/>', w, w, "none", sw),
    lock: (w = 14, sw = 2.2) => svg('<rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', w, w, "none", sw),
    close: (w = 20, sw = 2.2) => svg('<path d="M18 6L6 18M6 6l12 12"/>', w, w, "none", sw),
    heart: (w = 18, filled = false, sw = 2.2) => svg('<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>', w, w, filled ? "currentColor" : "none", sw),
    menu: (w = 20, sw = 2.2) => svg('<path d="M4 6h16M4 12h16M4 18h16"/>', w, w, "none", sw),
    chevRight: (w = 18, sw = 2.2) => svg('<path d="M9 6l6 6-6 6"/>', w, w, "none", sw),
    eye: (w = 18, sw = 2.2) => svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', w, w, "none", sw),
    check: (w = 16, sw = 2.2) => svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', w, w, "none", sw),
    equipped: (w = 14, sw = 2.2) => svg('<path d="M12 3l7 3v5c0 4.6-3 8.4-7 9.9-4-1.5-7-5.3-7-9.9V6l7-3z"/><path d="m9 12 2 2 4-4"/>', w, w, "none", sw),
    more: (w = 18, sw = 2.2) => svg('<circle cx="6" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18" cy="12" r="1.4" fill="currentColor"/>', w, w, "none", sw),
    userGhost: (w = 28) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="currentColor" stroke="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>`,
    spark: (w = 24, sw = 2.2) => svg('<path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/>', w, w, "none", sw),
    crown: (w = 16, sw = 2.2) => svg('<path d="M3 18h18l-2-10-4 4-3-6-3 6-4-4-2 10z"/>', w, w, "none", sw),
    star4: (w = 16, sw = 2.2) => svg('<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>', w, w, "currentColor", sw),
    avatarFrame: (w = 18, sw = 2.2) => svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="10" r="2.6"/><path d="M7.5 17.5a5.5 5.5 0 0 1 9 0"/>', w, w, "none", sw),
    nameplate: (w = 18, sw = 2.2) => svg('<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M7 10h6M7 14h9"/>', w, w, "none", sw),
    search: (w = 16, sw = 2.2) => svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', w, w, "none", sw),
  };

  // ============================================================ Persistent Memory + localStorage Cache (0ms Render)
  const CAT_KEY = "loka_v31_catalog_v1";
  const LEGACY_CAT_KEYS = ["loka_v28_catalog_v1", "loka_v28_catalog_v2", "loka_v30_catalog_v1", "loka_v30_catalog_v2", "loka_v30_catalog_v3"];
  const EXPECTED_CAT_COUNT = 873;
  const STARTER_FREE_IDS = new Set([
    "av_aurora", "av_angel", "av_arcane_sigil", "av_sakura",
    "np_japan", "np_south_korea", "np_brazil", "np_canada",
  ]);
  const isAdminUser = (u = S && S.user) => !!(u && (u.is_admin || /^(admin|owner)$/i.test(String(u.role || "").trim())));
  const isPremiumActive = () => !!(
    isAdminUser()
    || (S && S.user && (S.user.is_premium || S.user.is_platform_premium))
    || (App.isPremium && App.isPremium())
    || (ST && ST.wallet && ST.wallet.premium && ST.wallet.premium.active)
  );
  const isItemFree = (it) => !!(it && (typeof it.free === "boolean" ? it.free : STARTER_FREE_IDS.has(it.id)));
  const isItemUnlocked = (it) => isItemFree(it) || isPremiumActive();
  function tagCatalogFreeFlags(items) {
    const prem = isPremiumActive();
    (items || []).forEach((it) => {
      if (!it || !it.id) return;
      const free = isItemFree(it);
      it.free = free;
      it.premium_only = !free;
      it.unlocked = free || prem;
      it.owned = it.unlocked;
    });
  }
  const COS_TTL = 15 * 60 * 1000;
  const ME_KEY = (uid) => `loka_v28_me_${uid}`;
  const COS_KEY = (uid) => `loka_v28_cos_${uid}`;
  const CHAT_COS_KEY = (cid) => `loka_v28_chat_cos_${cid}`;
  const WISH_KEY = () => `loka_wish_${(S.user && S.user.id) || "anon"}`;
  const loadWish = () => { try { return new Set(JSON.parse(localStorage.getItem(WISH_KEY()) || "[]")); } catch (e) { return new Set(); } };
  const saveWish = (set) => { try { localStorage.setItem(WISH_KEY(), JSON.stringify(Array.from(set))); } catch (e) {} };
  const readJson = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v === null ? d : v; } catch (e) { return d; } };
  const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const normUname = (u) => String(u || "").trim().replace(/^@+/, "").toLowerCase();
  const readChatCos = (cid) => {
    if (!cid) return {};
    if (App.channelMeta && App.channelMeta.getCosmetics) {
      const c = App.channelMeta.getCosmetics(cid);
      if (c && typeof c === "object") return c;
    }
    return readJson(CHAT_COS_KEY(cid), {}) || {};
  };
  const writeChatCos = (cid, patch) => {
    if (!cid || !patch || typeof patch !== "object") return {};
    if (App.channelMeta && App.channelMeta.setCosmetics) return App.channelMeta.setCosmetics(cid, patch);
    const cur = readChatCos(cid);
    const next = { ...cur, _at: Date.now() };
    if (patch.avatar_decor_id !== undefined) next.avatar_decor_id = patch.avatar_decor_id || null;
    if (patch.banner_id !== undefined) next.banner_id = patch.banner_id || null;
    writeJson(CHAT_COS_KEY(cid), next);
    return next;
  };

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
          tagCatalogFreeFlags(cat.items);
          if (!ST.catalog) ST.catalog = { items: cat.items, _cached: true };
        }
      }
    }
    const uid = S.user && S.user.id;
    if (!uid || ST.hydratedUid === uid) return;
    const cachedCatalog = App.cacheGet("cosmetics:catalog");
    if (!ST.catalog && cachedCatalog && Array.isArray(cachedCatalog.items)) {
      ST.catalog = { ...cachedCatalog, _cached: true };
      ST.catalog.items.forEach(it => { if (it && it.id) ST.itemsById.set(it.id, it); });
    }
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
    const peers = readJson(COS_KEY(uid), null) || App.cacheGet("cosmetics:users") || {};
    const now = Date.now();
    Object.entries(peers).forEach(([pid, val]) => {
      if (!pid || !val || typeof val !== "object") return;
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
    const prem = isPremiumActive();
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
      if (!c) continue;
      if (String(k).startsWith("chat:") || (c.id && String(c.id).startsWith("chat:"))) continue;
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
    App.pageCache.set("cosmetics:users", out);
  }

  const warmedAssets = new Set();
  function warmMediaUrl(url) {
    const clean = safeAssetUrl(url) || (typeof url === "string" && /^https?:\/\//i.test(url) ? url : "");
    if (!clean || warmedAssets.has(clean) || /\.(webm|mp4)([?#]|$)/i.test(clean)) return;
    warmedAssets.add(clean);
    if (warmedAssets.size > 120) return;
    try { const im = new Image(); im.decoding = "async"; im.src = clean; } catch (e) {}
  }

  function applyCachedCosmeticsSync(root = document) {
    if (!S.user) return;
    const run = () => {
      hydrateCache();
      indexKnownUsers();
      applyCosmetics(root);
      applyGifPfpFreeze(root);
    };
    const bus = window.LokaBus;
    if (bus && bus.mute) bus.mute(run);
    else run();
  }
  App.applyCachedCosmetics = applyCachedCosmeticsSync;

  async function flushCosmeticsNow() {
    clearTimeout(ST.batchTimer);
    ST.batchTimer = 0;
    const idList = Array.from(ST.pendingUids);
    const nameList = Array.from(ST.pendingNames);
    ST.pendingUids.clear();
    ST.pendingNames.clear();
    if (!idList.length && !nameList.length) return;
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
  }

  async function flushChatNameplatesNow() {
    clearTimeout(chatNpTimer);
    chatNpTimer = 0;
    const allIds = Array.from(ST.chatNpPending);
    ST.chatNpPending.clear();
    for (let i = 0; i < allIds.length; i += 100) {
      const ids = allIds.slice(i, i + 100);
      if (!ids.length) continue;
      let found = null;
      try { found = (await api.post("/v27/chats/nameplates", { conversation_ids: ids })).chats || {}; }
      catch (e) { /* keep cached */ }
      ids.forEach((x) => {
        const old = ST.chatNp.get(x);
        const val = found ? (found[x] || null) : ((old && old.id) || readChatCos(x).banner_id || null);
        ST.chatNp.set(x, { id: val, at: Date.now() });
        if (found) writeChatCos(x, { banner_id: val });
      });
    }
  }

  App.preloadCosmetics = async (force = false) => {
    if (!S.user) return;
    hydrateCache();
    const catalogP = ensureCatalog(false);
    const ids = [], names = [], chatIds = [];
    const pushUser = (u) => {
      if (!u) return;
      if (u.id) ids.push(u.id);
      if (u.username) names.push(u.username);
      if (u.avatar_url) warmMediaUrl(u.avatar_url);
      if (u.id && u.username) rememberUserIdentity(u.id, u.username);
    };
    pushUser(S.user);
    for (const chat of S.chats || []) {
      if (!chat) continue;
      if (chat.type === "direct") {
        const peer = (chat.members || []).find((u) => u && u.id !== S.user.id);
        pushUser(peer);
      } else if (chat.id) {
        if (chat.avatar_url) warmMediaUrl(chat.avatar_url);
        chatIds.push(chat.id);
      }
    }
    const discover = App.cacheGet ? (App.cacheGet("channels:discover") || []) : [];
    for (const ch of Array.isArray(discover) ? discover : []) {
      if (!ch || !ch.id) continue;
      if (ch.avatar_url) warmMediaUrl(ch.avatar_url);
      if (ch.avatar_decor_id !== undefined || ch.banner_id !== undefined) {
        writeChatCos(ch.id, {
          ...(ch.avatar_decor_id !== undefined ? { avatar_decor_id: ch.avatar_decor_id || null } : {}),
          ...(ch.banner_id !== undefined ? { banner_id: ch.banner_id || null } : {}),
        });
      }
      chatIds.push(ch.id);
      if (ch.owner) pushUser(ch.owner);
    }
    const suggUsers = App.cacheGet ? (App.cacheGet("people:suggested") || []) : [];
    (Array.isArray(suggUsers) ? suggUsers : []).forEach(pushUser);
    const notes = App.cacheGet ? (App.cacheGet("notes") || []) : [];
    (Array.isArray(notes) ? notes : []).forEach((n) => n && pushUser(n.user));
    const stories = App.cacheGet ? (App.cacheGet("stories") || []) : [];
    (Array.isArray(stories) ? stories : []).forEach((g) => g && pushUser(g.author));

    if (force) {
      ids.forEach((id) => ST.pendingUids.add(id));
      names.forEach((n) => { const low = normUname(n); if (low && !lookupUid("", low)) ST.pendingNames.add(low); });
      chatIds.forEach((cid) => ST.chatNpPending.add(cid));
    } else {
      queueCosmetics(ids, names);
      chatIds.forEach((cid) => queueChatNameplate(cid));
    }

    await Promise.allSettled([catalogP, flushCosmeticsNow(), flushChatNameplatesNow()]);

    // Warm active cosmetic images so switching tabs paints at 0ms
    ST.cosmetics.forEach((c) => {
      if (!c) return;
      if (c.avatar_decor_id) { const it = liveItem(c.avatar_decor_id); if (it && it.asset_url) warmMediaUrl(it.asset_url); }
      if (c.banner_id) { const it = liveItem(c.banner_id); if (it && it.asset_url) warmMediaUrl(it.asset_url); }
    });
    ST.chatNp.forEach((v) => {
      if (v && v.id) { const it = liveItem(v.id); if (it && it.asset_url) warmMediaUrl(it.asset_url); }
    });
    applyCachedCosmeticsSync();
  };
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
  const TRANSPARENT_PX = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  const staticSnapCache = new Map(); // safeUrl -> dataUrl | false
  const staticSnapPending = new Set();
  const videoSnapQueue = [];
  let videoSnapBusy = false;
  const hoveredAvatars = new Set();

  const hoveredGifImgs = new Set();

  function applyStaticSnapToDom(safeUrl, dataUrl) {
    if (typeof dataUrl === "string" && dataUrl) {
      $$('img[data-loka-decor="static"], img[data-loka-snap], img[data-loka-vsnap], img.v27-gif-pfp[data-loka-gif-mode="static"]').forEach((node) => {
        const key = node.dataset.liveGifSrc || node.dataset.liveSrc || node.dataset.lokaSnap || node.dataset.lokaVsnap || "";
        if (key === safeUrl && node.getAttribute("src") !== dataUrl) {
          node.src = dataUrl;
        }
      });
    } else if (dataUrl === false) {
      $$('img[data-loka-snap]').forEach((node) => {
        if (node.dataset.lokaSnap === safeUrl && node.getAttribute("src") === TRANSPARENT_PX) {
          node.src = safeUrl;
        }
      });
    }
  }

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
        applyStaticSnapToDom(safeUrl, dataUrl);
      } catch (e) {
        staticSnapCache.set(safeUrl, false);
        applyStaticSnapToDom(safeUrl, false);
      }
    };
    im.onerror = () => {
      staticSnapPending.delete(safeUrl);
      staticSnapCache.set(safeUrl, false);
      applyStaticSnapToDom(safeUrl, false);
    };
    im.src = safeUrl;
  }

  function pumpVideoSnapQueue() {
    if (videoSnapBusy || !videoSnapQueue.length) return;
    const safeUrl = videoSnapQueue.shift();
    if (!safeUrl || staticSnapCache.has(safeUrl)) { pumpVideoSnapQueue(); return; }
    videoSnapBusy = true;
    const v = document.createElement("video");
    v.crossOrigin = "anonymous";
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      staticSnapPending.delete(safeUrl);
      staticSnapCache.set(safeUrl, val);
      applyStaticSnapToDom(safeUrl, val);
      try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {}
      videoSnapBusy = false;
      pumpVideoSnapQueue();
    };
    const timer = setTimeout(() => finish(false), 4500);
    const grab = () => {
      try {
        const vw = v.videoWidth || 160;
        const vh = v.videoHeight || 160;
        const scale = Math.min(1, 256 / Math.max(vw, vh, 1));
        const cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.round(vw * scale));
        cv.height = Math.max(1, Math.round(vh * scale));
        const ctx = cv.getContext("2d");
        if (!ctx) throw new Error("no-ctx");
        ctx.drawImage(v, 0, 0, cv.width, cv.height);
        finish(cv.toDataURL("image/png"));
      } catch (e) { finish(false); }
    };
    v.addEventListener("seeked", grab, { once: true });
    v.addEventListener("loadeddata", () => {
      try {
        const dur = v.duration;
        const target = (dur && isFinite(dur) && dur < 0.1) ? Math.max(0.01, dur * 0.25) : 0.05;
        if (Math.abs((v.currentTime || 0) - target) > 0.01) v.currentTime = target;
        else grab();
      } catch (e) { grab(); }
    }, { once: true });
    v.addEventListener("error", () => finish(false), { once: true });
    v.src = safeUrl;
    try { v.load(); } catch (e) { finish(false); }
  }

  function captureVideoSnap(safeUrl) {
    if (!safeUrl || staticSnapCache.has(safeUrl) || staticSnapPending.has(safeUrl)) return;
    staticSnapPending.add(safeUrl);
    videoSnapQueue.push(safeUrl);
    pumpVideoSnapQueue();
  }

  let videoObserver = null;
  function freezeStaticVideo(v) {
    if (!v || v.tagName !== "VIDEO") return;
    v.autoplay = false;
    v.loop = false;
    v.removeAttribute("autoplay");
    v.removeAttribute("loop");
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
          if (curMode === "static" && node.paused && !node.hasAttribute("autoplay")) return;
          node.dataset.lokaDecor = "static";
          node.classList.remove("v27-decor-live");
          node.classList.add("v27-decor-still");
          node.removeAttribute("autoplay");
          node.removeAttribute("loop");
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
    // Strictly freeze member rows inside Group Options / Group Info (.drawer.info)
    if (el.closest(".drawer.info, .loka-info-drawer, .loka-member-list")) return false;
    // 4b. Previewing inside Shop Detail or 2-Bar Locker Sheet
    if (el.closest(".v27-dt-stage, .v27-locker-stage, .v27-np-stage, .v31-lk-stage")) return true;
    // 2. Clicking / Tapping someone's PFP inside Large Blurred Circle Preview
    if (el.closest(".v25-pfp, .v21-pfp")) return true;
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

  const isGifUrl = (u) => !!u && u !== TRANSPARENT_PX && (/\.gif(?:$|[?#])/i.test(u) || /^data:image\/gif/i.test(u));

  function shouldAnimateGifPfp(img) {
    if (!img || !img.isConnected) return false;
    if (hoveredGifImgs.has(img)) return true;
    // Play live animated GIF ONLY on Profile pages, PFP tap preview, Chat Info, or hover
    if (img.closest(".v25-pfp, .v21-pfp, .v25-full")) return true;
    if (img.closest(".drawer.info, .loka-info-drawer")) return true;
    if (img.closest("#v18-you, #v18-user, #v18-channel, #u-prof, #you-head, .prof-head, .you-head, .v21-full .pic, .v29-pfp, .v18-pfp-sheet") && !img.closest("[hidden]")) {
      return true;
    }
    return false;
  }

  function syncGifPfpImg(img) {
    if (!img || img.classList.contains("v27-decor-img") || img.classList.contains("v27-av-svg") || img.dataset.lokaDecor) return;
    const rawAttr = img.getAttribute("src") || "";
    const resolved = img.currentSrc || img.src || rawAttr;
    if (rawAttr && !rawAttr.startsWith("data:image/png") && rawAttr !== TRANSPARENT_PX && isGifUrl(rawAttr) && img.dataset.liveGifSrc !== rawAttr) {
      img.dataset.liveGifSrc = rawAttr;
    } else if (!img.dataset.liveGifSrc && isGifUrl(resolved)) {
      img.dataset.liveGifSrc = resolved;
    }
    const liveUrl = img.dataset.liveGifSrc || "";
    if (!liveUrl || !isGifUrl(liveUrl)) {
      if (img.classList.contains("v27-gif-pfp")) {
        img.classList.remove("v27-gif-pfp");
        delete img.dataset.lokaGifMode;
      }
      return;
    }
    img.classList.add("v27-gif-pfp");
    const wantLive = shouldAnimateGifPfp(img);
    if (wantLive) {
      img.dataset.lokaGifMode = "live";
      if (img.getAttribute("src") !== liveUrl) img.src = liveUrl;
      return;
    }
    img.dataset.lokaGifMode = "static";
    const snap = staticSnapCache.get(liveUrl);
    if (typeof snap === "string" && snap) {
      if (img.getAttribute("src") !== snap) img.src = snap;
    } else if (snap === undefined) {
      captureStaticSnap(liveUrl);
    }
  }

  function applyGifPfpFreeze(root = document) {
    if (!root) return;
    const imgs = $$(".avatar img, .v23-av img, .v23-me img, .v18-pfp img, .v25-pfp img, .v29-pfp img, .nt-item .av img, .v17-me img", root);
    for (let i = 0; i < imgs.length; i++) syncGifPfpImg(imgs[i]);
  }

  function collectHoverGifImgs(target) {
    const out = [];
    if (!target || !target.closest) return out;
    const host = target.closest(".avatar, .v23-ring, .v23-av, .story-item, .v23-item, .nt-item, #bottomnav a, #rail a, .p1-meta, .p1-foot, .reel, .v17-row, .chat-item, .conv-head, .mrow");
    if (!host) return out;
    const imgs = $$("img.v27-gif-pfp, img[data-live-gif-src]", host);
    imgs.forEach((im) => { if (!out.includes(im)) out.push(im); });
    return out;
  }

  function setHoveredGifImgs(nextList) {
    const next = new Set(nextList || []);
    hoveredGifImgs.forEach((im) => {
      if (!next.has(im)) { hoveredGifImgs.delete(im); syncGifPfpImg(im); }
    });
    next.forEach((im) => {
      if (!hoveredGifImgs.has(im)) { hoveredGifImgs.add(im); syncGifPfpImg(im); }
    });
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
    setHoveredGifImgs(collectHoverGifImgs(e.target));
  }, { passive: true });
  document.addEventListener("pointerout", (e) => {
    if (e.pointerType === "touch") return;
    if (!e.relatedTarget) {
      if (hoveredAvatars.size) setHoveredAvatars([]);
      if (hoveredGifImgs.size) setHoveredGifImgs([]);
      return;
    }
    setHoveredAvatars(collectHoverAvatars(e.relatedTarget));
    setHoveredGifImgs(collectHoverGifImgs(e.relatedTarget));
  }, { passive: true });
  document.addEventListener("pointercancel", () => {
    if (hoveredAvatars.size) setHoveredAvatars([]);
    if (hoveredGifImgs.size) setHoveredGifImgs([]);
  }, { passive: true });
  window.addEventListener("blur", () => {
    if (hoveredAvatars.size) setHoveredAvatars([]);
    if (hoveredGifImgs.size) setHoveredGifImgs([]);
  });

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
    const staticTile = !!(opts && opts.staticTile);
    if (staticTile && !animate) {
      const explicitStillRaw = item && (item.static_url || item.still_url || item.thumb_url || item.thumbnail_url || item.poster_url || item.preview_image_url);
      const explicitStill = explicitStillRaw ? safeAssetUrl(explicitStillRaw) : "";
      if (explicitStill && !/\.(webm|mp4)([?#]|$)/i.test(explicitStill)) {
        return `<img class="${cls} v27-decor-still" src="${esc(explicitStill)}" loading="lazy" decoding="async" alt="" aria-hidden="true" onerror="this.style.display='none'">`;
      }
      if (isVideo) {
        const snap = staticSnapCache.get(safe);
        if (typeof snap === "string" && snap) {
          return `<img class="${cls} v27-decor-still" src="${esc(snap)}" data-live-src="${clean}" data-loka-vsnap="${clean}" decoding="async" alt="" aria-hidden="true" onerror="this.style.display='none'">`;
        }
        if (snap === undefined) captureVideoSnap(safe);
        return `<img class="${cls} v27-decor-still" src="${TRANSPARENT_PX}" data-live-src="${clean}" data-loka-vsnap="${clean}" decoding="async" alt="" aria-hidden="true" onerror="this.style.display='none'">`;
      }
      if (/\.(png|jpe?g)([?#]|$)/i.test(safe)) {
        return `<img class="${cls} v27-decor-still" src="${clean}" loading="lazy" decoding="async" alt="" aria-hidden="true" onerror="this.style.display='none'">`;
      }
      const snap = staticSnapCache.get(safe);
      if (typeof snap === "string" && snap) {
        return `<img class="${cls} v27-decor-still" src="${esc(snap)}" data-live-src="${clean}" data-loka-snap="${clean}" decoding="async" alt="" aria-hidden="true" onerror="this.style.display='none'">`;
      }
      if (snap === false) {
        return `<img class="${cls} v27-decor-still" src="${clean}" data-live-src="${clean}" loading="lazy" decoding="async" alt="" aria-hidden="true" onerror="this.style.display='none'">`;
      }
      captureStaticSnap(safe);
      return `<img class="${cls} v27-decor-still" src="${TRANSPARENT_PX}" data-live-src="${clean}" data-loka-snap="${clean}" decoding="async" alt="" aria-hidden="true" onerror="this.style.display='none'">`;
    }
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
    const animate = opts && opts.animate === true;
    return customAssetLayer(item.asset_url, "v27-np-art v27-banner-img v27-custom-asset", item, { freezeImg: !animate, ...opts });
  }

  function bannerHtml(item, cls = "v27-banner", opts = {}) {
    if (!item || !item.asset_url) return "";
    return `<div class="${cls}" data-v27-bn="${esc(item.id)}" style="background-color:#12141A">${nameplateArtSvg(item, opts)}</div>`;
  }

  // ============================================================ Catalog + Wallet + Cosmetics Sync
  async function ensureCatalog(force = false) {
    hydrateCache();
    if (!force && ST.catalog && !ST.catalog._cached) return ST.catalog;
    if (ST.catalogBusy) return ST.catalogBusy;
    ST.catalogBusy = (async () => {
      try {
        const r = await api.get("/v27/shop/catalog");
        ST.catalog = r;
        ST.wallet = r.wallet;
        tagCatalogFreeFlags(r.items);
        ST.itemsById.clear();
        (r.items || []).forEach((it) => ST.itemsById.set(it.id, it));
        persistCatalog(r);
        App.pageCache.set("cosmetics:catalog", r);
        persistMe();
        syncLockerMenuSubtitles();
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
      if (ST.catalog && ST.catalog.items) tagCatalogFreeFlags(ST.catalog.items);
      ST.itemsById.forEach((it) => { it.unlocked = isItemUnlocked(it); it.owned = it.unlocked; });
      persistMe();
      syncLockerMenuSubtitles();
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
      await flushCosmeticsNow();
      applyCosmetics();
    }, 45);
  }

  // Group & Channel nameplates: cached per conversation + localStorage, refreshed on pull-to-refresh or TTL
  let chatNpTimer = 0;
  function queueChatNameplate(id) {
    if (!id) return;
    if (!ST.chatNp.has(id)) {
      const cached = readChatCos(id);
      const chatObj = (S.chats || []).find((c) => c.id === id);
      const metaObj = App.channelMeta && App.channelMeta.get ? App.channelMeta.get(id) : null;
      const discObj = (App.cacheGet && App.cacheGet("channels:discover") || []).find((c) => c && c.id === id);
      const seed = (metaObj && metaObj.banner_id) || (chatObj && chatObj.banner_id) || (discObj && discObj.banner_id) || cached.banner_id || null;
      if (seed || cached._at) ST.chatNp.set(id, { id: seed, at: cached._at || 0 });
    }
    const hit = ST.chatNp.get(id);
    if (hit && hit.at && Date.now() - hit.at < COS_TTL) return;
    ST.chatNpPending.add(id);
    if (chatNpTimer) return;
    chatNpTimer = setTimeout(async () => {
      await flushChatNameplatesNow();
      applyCosmetics();
      syncLockerMenuSubtitles();
    }, 60);
  }

  // a group/channel's own equipped ids (never mine)
  function chatCosId(chatId, isNp) {
    if (!chatId) return "";
    const cached = readChatCos(chatId);
    const chatObj = (S.chats || []).find((c) => c.id === chatId);
    const metaObj = App.channelMeta && App.channelMeta.get ? App.channelMeta.get(chatId) : null;
    const discObj = (App.cacheGet && App.cacheGet("channels:discover") || []).find((c) => c && c.id === chatId);
    if (isNp) {
      const hit = ST.chatNp.get(chatId);
      if (hit && hit.id !== undefined) return hit.id || "";
      return (metaObj && metaObj.banner_id)
        || (chatObj && chatObj.banner_id)
        || (discObj && discObj.banner_id)
        || (App.channelMeta && App.channelMeta.getSettings(chatId).banner_id)
        || cached.banner_id
        || "";
    }
    return (App.channelMeta && App.channelMeta.getSettings(chatId).avatar_decor_id)
      || (metaObj && metaObj.avatar_decor_id)
      || (chatObj && chatObj.avatar_decor_id)
      || (discObj && discObj.avatar_decor_id)
      || cached.avatar_decor_id
      || "";
  }

  function ensureChatCosEntry(chatId) {
    const key = "chat:" + chatId;
    const decor = chatCosId(chatId, false);
    const banner = chatCosId(chatId, true);
    ST.cosmetics.set(key, { avatar_decor_id: decor || null, banner_id: banner || null, _at: Date.now() });
    return key;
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
          writeChatCos(chat.id, { banner_id: r.banner_id || null });
          ensureChatCosEntry(chat.id);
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
    const isChatKey = String(uid).startsWith("chat:");
    if (isChatKey) {
      el.dataset.v27ChatId = String(uid).slice(5);
    } else {
      if (el.dataset.v27ChatId) return;
      if (el.closest && el.closest(".v25-pfp[data-chat-id], .loka-info-hero")) return;
      const chatRow = el.closest && el.closest(".v17-row[data-id], .chat-item[data-id]");
      if (chatRow && chatRow.dataset.id) {
        const chatObj = (S.chats || []).find((c) => c.id === chatRow.dataset.id) || (App.channelMeta && App.channelMeta.get && App.channelMeta.get(chatRow.dataset.id));
        if (chatObj && chatObj.type && chatObj.type !== "direct") return;
      }
    }
    const altName = isChatKey ? "" : (el.dataset.user || (el.closest && el.closest("[data-user]") ? el.closest("[data-user]").dataset.user : "") || "");
    const c = isChatKey ? ST.cosmetics.get(uid) : lookupCos(uid, altName || uid);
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

  function applyRowNameplate(row, bn, bgCls = "v27-np-bg", opts = {}) {
    if (!row) return;
    if (bn && !bn.asset_url) bn = null;
    const inInfoDrawer = !!(row.closest && row.closest(".drawer.info, .loka-info-drawer, .loka-member-list"));
    const animate = typeof opts.animate === "boolean" ? opts.animate : !inInfoDrawer;
    const targetId = bn ? bn.id : "";
    const existing = row.querySelector(`:scope > .${bgCls}`);
    if (existing && existing.dataset.v27Bn === targetId && existing.dataset.v27Anim === String(animate)) return;
    if (existing) existing.remove();
    if (!bn) {
      row.classList.remove("v27-has-np");
      return;
    }
    row.classList.add("v27-has-np");
    const art = nameplateArtSvg(bn, { animate, freezeImg: !animate });
    row.insertAdjacentHTML("afterbegin",
      `<div class="${bgCls}" data-v27-bn="${esc(bn.id)}" data-v27-anim="${animate}" style="background-color:#12141A">${art}</div>`);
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
      if (el.closest && el.closest(".v25-opt-sheet, .v25-opts-sheet, .v25-pfp[data-chat-id], .loka-info-hero, .story-bar")) return;
      const chatRow = el.closest && el.closest(".v17-row[data-id], .chat-item[data-id]");
      if (chatRow && chatRow.dataset.id) {
        const chatObj = (S.chats || []).find((c) => c.id === chatRow.dataset.id) || (App.channelMeta && App.channelMeta.get && App.channelMeta.get(chatRow.dataset.id));
        if (chatObj && chatObj.type && chatObj.type !== "direct") return;
      }
      const inConvHead = el.closest && el.closest(".conv-head");
      if (inConvHead && !el.closest("#msgs")) {
        const infoBtn = $('[data-action="chat-info"]', inConvHead);
        const chatObj = infoBtn && ((S.chats || []).find((c) => c.id === infoBtn.dataset.id) || (App.channelMeta && App.channelMeta.get && App.channelMeta.get(infoBtn.dataset.id)));
        if (chatObj && chatObj.type && chatObj.type !== "direct") return;
      }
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
      const convId = (infoBtn && infoBtn.dataset.id) || "";
      const chat = convId && ((S.chats || []).find((c) => c.id === convId) || (App.channelMeta && App.channelMeta.get && App.channelMeta.get(convId)));
      activeChat = chat || null;
      const peerAv = $(".avatar", convHead);
      let bn = null;
      if (chat && chat.type && chat.type !== "direct") {
        const cKey = ensureChatCosEntry(chat.id);
        if (peerAv) applyDecorToAvatar(peerAv, cKey);
        queueChatNameplate(chat.id);
        const bnId = chatCosId(chat.id, true);
        if (bnId) bn = liveItem(bnId);
      } else {
        const peer = chatPeer(chat);
        const headName = $('[data-action="open-profile"][data-user]', convHead)?.dataset.user
          || (peer && peer.username) || "";
        const peerKey = resolveKey(peer && peer.id, headName);
        activePeerKey = peerKey;
        const peerC = peerKey ? lookupCos(peerKey, headName) : null;
        if (peerAv && peerKey) applyDecorToAvatar(peerAv, peerKey);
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
      const chat = chatId && ((S.chats || []).find((c) => c.id === chatId) || (App.channelMeta && App.channelMeta.get && App.channelMeta.get(chatId)));
      const isNonDirect = !!(chat && chat.type && chat.type !== "direct");
      const peer = chatPeer(chat);
      const head = $(".info-head", drawer);
      const hero = $(".loka-info-hero", drawer);
      if (isNonDirect) {
        const cKey = ensureChatCosEntry(chat.id);
        const heroAv = hero && $(".avatar", hero);
        const headAv = head && $(".avatar", head);
        if (heroAv) applyDecorToAvatar(heroAv, cKey);
        if (headAv) applyDecorToAvatar(headAv, cKey);
        queueChatNameplate(chat.id);
        const bnId = chatCosId(chat.id, true);
        const chatBn = bnId ? liveItem(bnId) : null;
        const showHeroNp = chatBn && (chatBn.ui_kind === "nameplate" || chatBn.asset_url);
        if (hero) applyRowNameplate(hero, showHeroNp ? chatBn : null, "v27-np-bg");
        else if (head) applyRowNameplate(head, showHeroNp ? chatBn : null, "v27-np-bg");
      } else if (head) {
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

    // 4c. Group/channel avatar decor & PFP circle overlay: always keyed "chat:<id>"
    $$(".v25-pfp[data-chat-id]").forEach((pfp) => {
      const cid = pfp.dataset.chatId;
      if (!cid) return;
      const cKey = ensureChatCosEntry(cid);
      const av = $(".v25-pfp-circle > .avatar", pfp);
      if (av) applyDecorToAvatar(av, cKey);
    });
    const chatMap = new Map();
    (S.chats || []).forEach((c) => { if (c && c.id && c.type && c.type !== "direct") chatMap.set(c.id, c); });
    chatMap.forEach((chat) => {
      const key = ensureChatCosEntry(chat.id);
      const decor = (ST.cosmetics.get(key) || {}).avatar_decor_id;
      if (!decor && !ST.cosmetics.has(key)) return;
      const id = CSS.escape(chat.id);
      $$(`.chat-item[data-id="${id}"] .avatar, .v17-row[data-id="${id}"] .avatar, .drawer.info[data-chat-id="${id}"] .loka-info-hero .avatar, .drawer.info[data-chat-id="${id}"] .info-head .avatar`)
        .forEach((av) => applyDecorToAvatar(av, key));
      if (convHead) {
        const infoBtn = $('[data-action="chat-info"]', convHead);
        if (infoBtn && infoBtn.dataset.id === chat.id) {
          const av = $(".avatar", convHead);
          if (av) applyDecorToAvatar(av, key);
        }
      }
    });

    // 5. Chat List rows (#v17-list .v17-row, #v17-channels .v17-row/.chat-item AND #chat-scroll .chat-item)
    $$("#v17-list .v17-row, #v17-channels .v17-row, #v17-channels .chat-item, #chat-scroll .chat-item").forEach((row) => {
      const rid = row.dataset.id;
      const conv = rid && ((S.chats || []).find((c) => c.id === rid) || (App.channelMeta && App.channelMeta.get && App.channelMeta.get(rid)));
      if (rid && conv && conv.type && conv.type !== "direct") {
        const cKey = ensureChatCosEntry(rid);
        const av = $(".avatar", row);
        if (av) applyDecorToAvatar(av, cKey);
        queueChatNameplate(rid);
        const bnId = chatCosId(rid, true);
        applyRowNameplate(row, (bnId && liveItem(bnId)) || null, "v27-np-bg");
        return;
      }
      const peer = chatPeer(conv);
      const uid = row.dataset.uid || (peer && peer.id) || "";
      const uname = row.dataset.user || (peer && peer.username) || "";
      if (!uid && !uname && rid && !conv) {
        const cKey = ensureChatCosEntry(rid);
        const av = $(".avatar", row);
        if (av) applyDecorToAvatar(av, cKey);
        queueChatNameplate(rid);
        const bnId = chatCosId(rid, true);
        applyRowNameplate(row, (bnId && liveItem(bnId)) || null, "v27-np-bg");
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

  // ============================================================ Legacy Orbs/Tokens/Dock DOM Cleanup
  function cleanYouCosmeticChrome() {
    $$("#topbar .v27-orb-pill, #v27-you-tok-card, #v27-you-dock, .v27-bal-chip").forEach((el) => el.remove());
  }

  function injectYouUI() {
    cleanYouCosmeticChrome();
  }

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
    $$("[data-v27-chat-label]").forEach((el) => {
      const id = el.dataset.chatId, isNp = el.dataset.v27ChatLabel === "nameplate";
      if (isNp) queueChatNameplate(id);
      const it = liveItem(chatCosId(id, isNp)), label = it ? it.name : "None";
      if (el.textContent !== label) el.textContent = label;
    });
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

    // Group Chat 2-Bars (=) Settings Tab (DM drawer keeps Media clean; DM pickers live in Options slide)
    $$('.drawer.info.loka-info-drawer [data-tab-pane="settings"]').forEach((pane) => {
      if ($("[data-v27-locker-row]", pane)) return;
      const anchor = $('[data-action="grp-customize"]', pane);
      if (!anchor) return;
      const drawer = pane.closest(".drawer.info");
      const cid = (drawer && drawer.dataset && drawer.dataset.chatId) || (S.activeChat && S.activeChat.id) || "";
      const cAvIt = cid ? liveItem(chatCosId(cid, false)) : null;
      const cNpIt = cid ? liveItem(chatCosId(cid, true)) : null;
      const cAvLbl = esc(cid ? (cAvIt ? cAvIt.name : "None") : equippedLabelFor("avatar_decor"));
      const cNpLbl = esc(cid ? (cNpIt ? cNpIt.name : "None") : equippedLabelFor("nameplate"));
      const cidAttr = cid ? ` data-chat-id="${esc(cid)}"` : "";
      const lblAvAttr = cid ? ` data-v27-chat-label="avatar_decor" data-chat-id="${esc(cid)}"` : ' data-v27-eq-label="avatar_decor"';
      const lblNpAttr = cid ? ` data-v27-chat-label="nameplate" data-chat-id="${esc(cid)}"` : ' data-v27-eq-label="nameplate"';
      anchor.insertAdjacentHTML("afterend", `
        <button type="button" class="loka-set-row v27-locker-row" data-v27-locker-row="avatar_decor" data-action="v27-locker" data-kind="avatar_decor"${cidAttr}>
          <span class="loka-set-ico">${I.avatarFrame(18)}</span>
          <span class="grow"><b>Avatar Decor</b><small${lblAvAttr}>${cAvLbl}</small></span>
          <span class="loka-set-chev">${I.chevRight(16)}</span>
        </button>
        <button type="button" class="loka-set-row v27-locker-row" data-v27-locker-row="nameplate" data-action="v27-locker" data-kind="nameplate"${cidAttr}>
          <span class="loka-set-ico">${I.nameplate(18)}</span>
          <span class="grow"><b>Nameplate</b><small${lblNpAttr}>${cNpLbl}</small></span>
          <span class="loka-set-chev">${I.chevRight(16)}</span>
        </button>`);
    });

    // #/you Top-Right Settings & Activity Menu (#set-page)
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

  // ============================================================ v31.4: flagship customization sheet (#0F0F0F, no X)
  // Sticky live preview on top, Avatar Decors | Nameplates segment, All / Free / Premium chips,
  // 3-col decor tiles or 1-col nameplate banners, sticky Equip / Equipped / Unlock with Premium pill.
  // Tapping a tile only previews; the bottom pill commits.
  async function openLockerSheet(kind = "avatar_decor", chatId = "") {
    if (lockerOpening || !S.user) return;
    const target = chatId
      ? ((S.chats || []).find((c) => c.id === chatId)
        || (S.activeChat && S.activeChat.id === chatId ? S.activeChat : null)
        || (App.channelMeta && App.channelMeta.get ? App.channelMeta.get(chatId) : null))
      : null;
    if (chatId && !target) return;
    hydrateCache();
    const hasLocalCatalog = !!(ST.catalog && Array.isArray(ST.catalog.items) && ST.catalog.items.length);
    if (!hasLocalCatalog) {
      lockerOpening = true;
      try {
        await ensureCatalog();
        if (!ST.wallet) await refreshWallet();
      } finally { lockerOpening = false; }
    }

    let curKind = kind === "nameplate" ? "nameplate" : "avatar_decor";
    const isNp = () => curKind === "nameplate";
    const eqKeyOf = () => (isNp() ? "banner_id" : "avatar_decor_id");
    const slotOf = () => (isNp() ? "banner" : "avatar_decor");
    const equippedId = () => (target ? chatCosId(target.id, isNp()) : (ST.wallet && ST.wallet.equipped && ST.wallet.equipped[eqKeyOf()])) || "";
    const CHUNK = 24;
    let tierFilter = "all", busy = false, sel = equippedId();
    let activeList = [], renderedCount = 0, gridObs = null;
    const crown = `<span class="v31-lk-crown" aria-hidden="true">${I.crown(11, 2.4)}</span>`;
    const slash = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/></svg>';

    const disconnectObs = () => { if (gridObs) { gridObs.disconnect(); gridObs = null; } };

    openSheet((body) => {
      body.innerHTML = `
        <div class="v31-lk-top">
          <div class="v31-lk-stage" data-lk-stage></div>
          <div class="v31-lk-seg" role="tablist">
            <button type="button" role="tab" data-lk-kind="avatar_decor">Avatar Decors</button>
            <button type="button" role="tab" data-lk-kind="nameplate">Nameplates</button>
          </div>
          <div class="v31-lk-chips">
            <button type="button" data-lk-tab="all">All</button>
            <button type="button" data-lk-tab="free">Free</button>
            <button type="button" data-lk-tab="premium">Premium</button>
          </div>
        </div>
        <div class="v31-lk-grid" data-lk-grid></div>
        <div class="v31-lk-sentinel" data-lk-sentinel aria-hidden="true"></div>
        <div class="v31-lk-foot" data-lk-foot></div>
        <div class="v31-lk-cta" data-lk-cta-bar></div>`;
      const stageEl = $("[data-lk-stage]", body), gridEl = $("[data-lk-grid]", body), sentinelEl = $("[data-lk-sentinel]", body), footEl = $("[data-lk-foot]", body), ctaEl = $("[data-lk-cta-bar]", body);

      const who = () => {
        const u = target ? { display_name: target.title, avatar_url: ((App.channelMeta && App.channelMeta.get(target.id)) || target).avatar_url } : (S.user || {});
        const name = u.display_name || u.username || "You";
        const pfp = u.avatar_url ? `<img src="${esc(u.avatar_url)}" alt="">` : esc(name.charAt(0).toUpperCase());
        const n = target ? ((target.members || []).length || target.member_count || 1) : 0;
        const status = target ? (target.type === "channel" ? "Channel" : `${n} ${n === 1 ? "member" : "members"}`) : "Active now";
        return { name, pfp, status };
      };
      const filtered = () => {
        const list = ((ST.catalog && ST.catalog.items) || []).filter((it) => {
          if (!it || !(isNp() ? (it.ui_kind === "nameplate" || it.kind === "banner") : (it.ui_kind || it.kind) === "avatar_decor")) return false;
          const free = isItemFree(it);
          return tierFilter === "free" ? free : tierFilter === "premium" ? !free : true;
        });
        if (tierFilter === "all") list.sort((a, b) => Number(isItemFree(b)) - Number(isItemFree(a)));
        return list;
      };

      const renderStage = () => {
        const w = who(), it = sel ? liveItem(sel) : null, cap = `<div class="v31-lk-cap">${it ? esc(it.name) : "None"}</div>`;
        stageEl.innerHTML = isNp()
          ? `<div class="v27-np-row v31-lk-nprow">${it ? nameplateArtSvg(it, { animate: true }) : ""}<div class="v31-lk-np-av">${w.pfp}</div><div class="v31-lk-np-txt"><b>${esc(w.name)}</b><small>${esc(w.status)}</small></div></div>${cap}`
          : `<div class="v27-dt-av v27-av-host v31-lk-pfp">${w.pfp}${it ? avatarDecorSvg(it, ST.variantPick.get(it.id), { animate: true }) : ""}</div>${cap}`;
        observeDecorVideos(stageEl);
      };
      const renderCta = () => {
        const it = sel ? liveItem(sel) : null;
        if (sel === equippedId()) ctaEl.innerHTML = `<button type="button" class="v31-lk-btn muted" disabled>${sel ? "Equipped" : "Nothing equipped"}</button>`;
        else if (it && !isItemUnlocked(it)) ctaEl.innerHTML = `<button type="button" class="v31-lk-btn" data-lk-act="unlock">${I.crown(16)}<span>Unlock with Premium</span></button>`;
        else ctaEl.innerHTML = `<button type="button" class="v31-lk-btn" data-lk-act="equip"${busy ? " disabled" : ""}>${sel ? "Equip" : "Remove"}</button>`;
      };
      const renderFoot = () => {
        const np = isNp(), eqIt = liveItem(equippedId());
        footEl.innerHTML = (!target && np && eqIt && isItemUnlocked(eqIt))
          ? `<button type="button" class="v31-lk-link" data-lk-chatnp>Use on a group or channel</button>`
          : "";
        footEl.hidden = !footEl.innerHTML;
      };
      const tileHtml = (it, np) => {
        const prem = !isItemFree(it);
        const inner = np
          ? `${nameplateArtSvg(it, { animate: false, staticTile: true })}<span class="v31-lk-band-name">${esc(it.name)}</span>`
          : `<div class="v27-mini-av v27-av-host">${I.userGhost(22)}${avatarDecorSvg(it, ST.variantPick.get(it.id), { animate: false, staticTile: true })}</div>`;
        return `<button type="button" class="v31-lk-tile ${it.id === sel ? "on" : ""}" data-lk-pick="${esc(it.id)}" aria-label="${esc(it.name)}${prem ? ", Premium" : ""}">${inner}${prem ? crown : ""}</button>`;
      };
      const appendChunk = () => {
        if (renderedCount >= activeList.length) {
          sentinelEl.hidden = true;
          disconnectObs();
          return;
        }
        const np = isNp();
        const slice = activeList.slice(renderedCount, renderedCount + CHUNK);
        renderedCount += slice.length;
        if (slice.length) gridEl.insertAdjacentHTML("beforeend", slice.map((it) => tileHtml(it, np)).join(""));
        if (renderedCount >= activeList.length) {
          sentinelEl.hidden = true;
          disconnectObs();
        }
      };
      const renderGrid = () => {
        disconnectObs();
        const np = isNp();
        activeList = filtered();
        renderedCount = 0;
        gridEl.className = "v31-lk-grid " + (np ? "is-np" : "is-av");
        const none = tierFilter !== "premium" ? `<button type="button" class="v31-lk-tile none ${!sel ? "on" : ""}" data-lk-pick="" aria-label="None">${slash}${np ? "<span>None</span>" : ""}</button>` : "";
        const firstSlice = activeList.slice(0, CHUNK);
        renderedCount = firstSlice.length;
        gridEl.innerHTML = none + firstSlice.map((it) => tileHtml(it, np)).join("") + (!activeList.length ? `<p class="v31-lk-empty">No ${np ? "nameplates" : "avatar decors"} here.</p>` : "");
        const hasMore = renderedCount < activeList.length;
        sentinelEl.hidden = !hasMore;
        renderFoot();
        if (hasMore && window.IntersectionObserver) {
          gridObs = new IntersectionObserver((entries) => {
            if (entries.some((en) => en.isIntersecting)) appendChunk();
          }, { root: body, rootMargin: "240px" });
          gridObs.observe(sentinelEl);
        } else if (hasMore) {
          while (renderedCount < activeList.length) appendChunk();
        }
      };
      const paintChrome = () => {
        $$("[data-lk-kind]", body).forEach((b) => { const on = b.dataset.lkKind === curKind; b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on)); });
        $$("[data-lk-tab]", body).forEach((b) => b.classList.toggle("on", b.dataset.lkTab === tierFilter));
      };
      const render = () => { paintChrome(); renderStage(); renderGrid(); renderCta(); };
      const select = (id) => {
        sel = id || "";
        $$("[data-lk-pick]", gridEl).forEach((b) => b.classList.toggle("on", (b.dataset.lkPick || "") === sel));
        renderStage(); renderCta();
      };
      const after = () => { applyCosmetics(); syncLockerMenuSubtitles(); };

      const equip = async () => {
        const nextId = sel || null, picked = nextId ? liveItem(nextId) : null;
        if ((nextId || "") === equippedId()) return;
        if (picked && !isItemUnlocked(picked)) { openPremiumSheet(() => { if (body.isConnected) render(); }); return; }
        busy = true; renderCta();
        if (target) {
          const slot = slotOf();
          try {
            const r = await api.post("/v27/shop/equip", { item_id: nextId, slot, chat_id: target.id });
            const patch = isNp()
              ? { banner_id: (r && "banner_id" in r ? r.banner_id : nextId) || null }
              : { avatar_decor_id: (r && "avatar_decor_id" in r ? r.avatar_decor_id : nextId) || null };
            const chatInList = (S.chats || []).find((c) => c.id === target.id);
            [target, chatInList, S.activeChat && S.activeChat.id === target.id ? S.activeChat : null].forEach((obj) => {
              if (!obj) return;
              if (patch.banner_id !== undefined) obj.banner_id = patch.banner_id;
              if (patch.avatar_decor_id !== undefined) obj.avatar_decor_id = patch.avatar_decor_id;
            });
            if (isNp()) ST.chatNp.set(target.id, { id: patch.banner_id, at: Date.now() });
            writeChatCos(target.id, patch);
            if (App.channelMeta && App.channelMeta.setCosmetics) App.channelMeta.setCosmetics(target.id, patch);
            ensureChatCosEntry(target.id);
            after();
            toast(nextId ? "Equipped" : "Removed");
          } catch (err) {
            if (err && err.status === 403 && picked) openLockedPreview(picked, () => { if (body.isConnected) render(); });
            else fail(err);
          } finally { busy = false; if (body.isConnected) { renderFoot(); renderCta(); } }
          return;
        }
        const eqKey = eqKeyOf(), slot = slotOf();
        const prevWallet = ST.wallet ? JSON.parse(JSON.stringify(ST.wallet)) : { balance: 0, equipped: {} };
        if (!ST.wallet) ST.wallet = { balance: 0, equipped: {} };
        if (!ST.wallet.equipped) ST.wallet.equipped = {};
        ST.wallet.equipped[eqKey] = nextId;                    // optimistic
        syncCatalogEquippedFromWallet(ST.wallet);
        try {
          const r = await api.post("/v27/shop/equip", nextId ? { item_id: nextId } : { item_id: null, slot });
          if (r && r.wallet) ST.wallet = r.wallet;
          syncCatalogEquippedFromWallet(ST.wallet);
          if (ST.catalog) persistCatalog(ST.catalog);
          persistMe(); after();
          toast(nextId ? "Equipped" : "Removed");
        } catch (err) {
          ST.wallet = prevWallet;
          syncCatalogEquippedFromWallet(ST.wallet);
          if (err && err.status === 403 && picked) openLockedPreview(picked, () => { if (body.isConnected) render(); });
          else fail(err);
        } finally {
          busy = false;
          if (body.isConnected) { renderFoot(); renderCta(); }
        }
      };

      body.addEventListener("click", (e) => {
        const kb = e.target.closest("[data-lk-kind]");
        if (kb) { if (kb.dataset.lkKind !== curKind) { curKind = kb.dataset.lkKind; sel = equippedId(); render(); } return; }
        const tab = e.target.closest("[data-lk-tab]");
        if (tab) { tierFilter = tab.dataset.lkTab || "all"; paintChrome(); renderGrid(); return; }
        if (e.target.closest("[data-lk-chatnp]")) { const it = liveItem(equippedId()); if (it) openChatNameplatePicker(it); return; }
        const pick = e.target.closest("[data-lk-pick]");
        if (pick) { select(pick.dataset.lkPick || ""); return; }
        const act = e.target.closest("[data-lk-act]");
        if (!act || busy) return;
        if (act.dataset.lkAct === "unlock") { openPremiumSheet(() => { if (body.isConnected) render(); }); return; }
        equip();
      });
      render();

      if (hasLocalCatalog && ST.catalog && ST.catalog._cached) {
        ensureCatalog().then(() => { if (body.isConnected) { renderStage(); renderCta(); } });
      } else if (!ST.wallet) {
        refreshWallet().then(() => { if (body.isConnected) { renderStage(); renderCta(); } });
      }
      if (target) {
        api.post("/v27/chats/nameplates", { conversation_ids: [target.id] }).then((r) => {
          const val = (r.chats || {})[target.id] || null;
          ST.chatNp.set(target.id, { id: val, at: Date.now() });
          writeChatCos(target.id, { banner_id: val });
          ensureChatCosEntry(target.id);
          if (body.isConnected) {
            if (isNp() && !sel) { sel = equippedId(); renderStage(); }
            renderFoot(); renderCta();
          }
        }).catch(() => {});
      }
    }, { stack: true, swipe: true, cls: "v27-locker-sheet v31-locker", onClose: disconnectObs });
  }

  /** Pre-v31.4 locker sheet, kept only as a reference; nothing calls it. */
  async function openLockerSheetLegacy(kind = "avatar_decor", chatId = "") {
    if (lockerOpening || !S.user) return;
    const target = chatId ? (S.chats || []).find((c) => c.id === chatId) : null;
    if (chatId && !target) return;
    lockerOpening = true;
    try {
      await ensureCatalog();
      if (!ST.wallet) await refreshWallet();
    } finally { lockerOpening = false; }

    const isNp = kind === "nameplate";
    const slot = isNp ? "banner" : "avatar_decor";
    const eqKey = isNp ? "banner_id" : "avatar_decor_id";
    const title = (target ? (target.type === "channel" ? "Channel " : "Group ") : "") + (isNp ? "Nameplates" : "Avatar Decors");
    const equippedId = () => (target ? chatCosId(target.id, isNp) : (ST.wallet && ST.wallet.equipped && ST.wallet.equipped[eqKey]) || "");
    if (target && isNp) {
      try {
        const r = await api.post("/v27/chats/nameplates", { conversation_ids: [target.id] });
        ST.chatNp.set(target.id, { id: (r.chats || {})[target.id] || null, at: Date.now() });
      } catch (e) { /* keep what we had */ }
    }
    let tierFilter = "all";
    let searchQ = "";
    let pageLimit = 48;
    let busy = false;

    openSheet((body, h) => {
      body.innerHTML = `
        <div class="v27-lk-head">
          <div class="v27-lk-title">${isNp ? I.nameplate(20) : I.avatarFrame(20)}<b>${esc(title)}</b></div>
          <button type="button" class="v27-lk-tier-pill" data-lk-prem>${I.premium(13)}<span data-lk-prem-lbl>${isPremiumActive() ? "Loka Premium" : "Free Plan"}</span></button>
        </div>
        <div class="v27-locker-stage" data-lk-stage></div>
        <div class="v27-lk-tabs" data-lk-tabs>
          <button type="button" data-lk-tab="all" class="on">All</button>
          <button type="button" data-lk-tab="free">Free</button>
          <button type="button" data-lk-tab="premium">Premium</button>
        </div>
        <div class="v27-shop-search-wrap" style="margin:0">
          ${I.search(16)}
          <input type="search" class="v27-shop-search" data-lk-search placeholder="Search ${isNp ? "236 nameplates" : "637 avatar decors"}..." autocomplete="off">
        </div>
        <div class="v27-lk-grid" data-lk-grid></div>
        <div class="v27-lk-foot" data-lk-foot></div>`;

      const stageEl = $("[data-lk-stage]", body);
      const gridEl = $("[data-lk-grid]", body);
      const footEl = $("[data-lk-foot]", body);
      const premBtn = $("[data-lk-prem]", body);
      const premLbl = $("[data-lk-prem-lbl]", body);
      const searchIn = $("[data-lk-search]", body);

      const render = () => {
        const prem = isPremiumActive();
        if (premLbl) premLbl.textContent = prem ? "Loka Premium" : "Free Tier";
        if (premBtn) premBtn.classList.toggle("on", prem);
        $$("[data-lk-tab]", body).forEach((b) => b.classList.toggle("on", b.dataset.lkTab === tierFilter));

        const items = (ST.catalog && ST.catalog.items) || [];
        const ofKind = items.filter((it) => it && (isNp ? (it.ui_kind === "nameplate" || it.kind === "banner") : (it.ui_kind || it.kind) === "avatar_decor"));
        const q = searchQ.trim().toLowerCase();
        const filtered = ofKind.filter((it) => {
          const free = isItemFree(it);
          if (tierFilter === "free" && !free) return false;
          if (tierFilter === "premium" && free) return false;
          if (q && !(it.name || "").toLowerCase().includes(q) && !(it.collection || "").toLowerCase().includes(q)) return false;
          return true;
        });
        // Put Free starter items first in "all" view so users discover their 4 starter items right away
        if (tierFilter === "all" && !q) {
          filtered.sort((a, b) => Number(isItemFree(b)) - Number(isItemFree(a)));
        }

        const curId = equippedId();
        const curItem = curId ? liveItem(curId) : null;
        const u = target ? { display_name: target.title, avatar_url: ((App.channelMeta && App.channelMeta.get(target.id)) || target).avatar_url } : S.user || {};
        const pfpInner = u.avatar_url
          ? `<img src="${esc(u.avatar_url)}" alt="">`
          : esc((u.display_name || u.username || "U").charAt(0).toUpperCase());

        if (stageEl) {
          const previewHtml = isNp
            ? `<div class="v27-np-row" style="width:100%;max-width:300px;background-color:#12141A">
                 ${curItem ? nameplateArtSvg(curItem, { animate: true }) : ""}
                 <div class="v27-np-member" style="padding:0"><div class="av">${pfpInner}</div><span class="v27-np-name">${esc(u.display_name || u.username || "You")}</span></div>
               </div>`
            : `<div class="v27-dt-av v27-av-host" style="width:88px;height:88px">${pfpInner}${curItem ? avatarDecorSvg(curItem, ST.variantPick.get(curItem.id), { animate: true }) : ""}</div>`;
          stageEl.innerHTML = `${previewHtml}<div class="v27-lk-active-lbl">${curItem ? `Equipped: <b>${esc(curItem.name)}</b>` : "Currently equipped: <b>None</b>"}</div>`;
        }

        const slice = filtered.slice(0, pageLimit);
        const noneCard = tierFilter !== "premium" && !q
          ? `<button type="button" class="v27-lk-card ${!curId ? "on" : ""}" data-lk-pick="__none__">
              <div class="v27-lk-thumb is-none"><span>${I.close(22)}</span></div>
              <b class="v27-lk-name">None (Unequip)</b>
              <span class="v27-lk-tag">${!curId ? "Active" : "Clear"}</span>
            </button>`
          : "";

        if (gridEl) {
          gridEl.innerHTML = noneCard + slice.map((it) => {
            const on = it.id === curId;
            const free = isItemFree(it);
            const unlocked = free || prem;
            const badgeHtml = !unlocked
              ? `<span class="v27-lk-lock" aria-label="Premium locked">${I.lock(12)}<span>Premium</span></span>`
              : free
                ? `<span class="v27-lk-free-tag">Free</span>`
                : "";
            const subHtml = on
              ? `${I.check(12)} Equipped`
              : unlocked
                ? "Tap to equip"
                : `${I.lock(11)} Loka Premium`;
            return `<button type="button" class="v27-lk-card ${on ? "on" : ""} ${unlocked ? "" : "locked"}" data-lk-pick="${esc(it.id)}">
              <div class="v27-lk-thumb">${badgeHtml}${cardPreviewHtml(it)}</div>
              <b class="v27-lk-name">${esc(it.name)}</b>
              <span class="v27-lk-tag">${subHtml}</span>
            </button>`;
          }).join("") + (!slice.length ? `<p class="v27-lk-empty" style="grid-column:1/-1">No ${isNp ? "nameplates" : "avatar decors"} match.</p>` : "");
        }

        if (footEl) {
          const left = filtered.length - slice.length;
          footEl.innerHTML = `
            ${left > 0 ? `<button type="button" class="v27-more-btn" data-lk-more style="margin:0">Show more (${left} left)</button>` : ""}
            ${!prem ? `<button type="button" class="v27-lk-shop-pill" data-lk-prem>${I.premium(15)}<span>Unlock All with Loka Premium</span></button>` : ""}
            ${!target && isNp && curItem && (isItemFree(curItem) || prem) ? `<button type="button" class="v27-lk-shop-pill" data-lk-chatnp><span>Use on Group / Channel</span></button>` : ""}`;
        }
        observeDecorVideos(body);
      };
      render();

      if (searchIn) {
        const debLk = App.debounce ? App.debounce((val) => {
          searchQ = val || "";
          pageLimit = 48;
          render();
        }, 300) : (val) => { searchQ = val || ""; pageLimit = 48; render(); };
        searchIn.addEventListener("input", () => debLk(searchIn.value));
      }

      body.addEventListener("click", async (e) => {
        const tab = e.target.closest("[data-lk-tab]");
        if (tab) { tierFilter = tab.dataset.lkTab || "all"; pageLimit = 48; render(); return; }
        if (e.target.closest("[data-lk-more]")) { pageLimit += 48; render(); return; }
        if (e.target.closest("[data-lk-prem]")) { openPremiumSheet(() => { if (body.isConnected) render(); }); return; }
        if (e.target.closest("[data-lk-chatnp]")) {
          const curId = (ST.wallet && ST.wallet.equipped && ST.wallet.equipped[eqKey]) || "";
          const curItem = curId ? liveItem(curId) : null;
          if (curItem) openChatNameplatePicker(curItem);
          return;
        }
        const btn = e.target.closest("[data-lk-pick]");
        if (!btn || busy) return;
        const pick = btn.dataset.lkPick;
        const nextId = pick === "__none__" ? null : pick;
        const pickedItem = nextId ? liveItem(nextId) : null;
        if (pickedItem && !isItemUnlocked(pickedItem)) {
          openLockedPreview(pickedItem, () => { if (body.isConnected) render(); });
          return;
        }
        if (target) {
          if ((nextId || "") === equippedId()) return;
          busy = true;
          try {
            const r = await api.post("/v27/shop/equip", { item_id: nextId, slot, chat_id: target.id });
            const patch = isNp
              ? { banner_id: (r && "banner_id" in r ? r.banner_id : nextId) || null }
              : { avatar_decor_id: (r && "avatar_decor_id" in r ? r.avatar_decor_id : nextId) || null };
            const chatInList = (S.chats || []).find((c) => c.id === target.id);
            [target, chatInList, S.activeChat && S.activeChat.id === target.id ? S.activeChat : null].forEach((obj) => {
              if (!obj) return;
              if (patch.banner_id !== undefined) obj.banner_id = patch.banner_id;
              if (patch.avatar_decor_id !== undefined) obj.avatar_decor_id = patch.avatar_decor_id;
            });
            if (isNp) ST.chatNp.set(target.id, { id: patch.banner_id, at: Date.now() });
            writeChatCos(target.id, patch);
            if (App.channelMeta && App.channelMeta.setCosmetics) App.channelMeta.setCosmetics(target.id, patch);
            ensureChatCosEntry(target.id);
            applyCosmetics();
            syncLockerMenuSubtitles();
            render();
            toast(nextId ? "Equipped!" : "Unequipped");
          } catch (err) { fail(err); }
          finally { busy = false; }
          return;
        }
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
          if (err && err.status === 403 && pickedItem) {
            openLockedPreview(pickedItem, () => { if (body.isConnected) render(); });
          } else {
            fail(err);
          }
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
      sheet.style.transition = "transform 320ms cubic-bezier(0.32,0.72,0,1)";
      if (dy > 110 || (v > 0.6 && dy > 30)) {
        sheet.style.transform = "translateY(100%)";
        setTimeout(h.close, 290);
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

  // ============================================================ Locked Preview + Loka Premium Sheet
  function openLockedPreview(it, onChanged) {
    if (!it) return;
    const uk = it.ui_kind || it.kind;
    openSheet((body, h) => {
      const u = S.user || {};
      const pfpInner = u.avatar_url ? `<img src="${esc(u.avatar_url)}" alt="">` : esc((u.display_name || u.username || "U").charAt(0).toUpperCase());
      const isNp = uk === "nameplate" || (uk === "banner" && it.asset_url);
      const stageHtml = isNp
        ? `<div class="v27-dt-stage" style="padding:18px 14px">
             <div class="v27-dt-actions-top">
               <button type="button" class="v27-icon-btn" data-dpv aria-label="Replay preview">${I.eye(18)}</button>
             </div>
             <div class="v27-np-preview-box" style="margin-top:20px">
               <div class="v27-np-row" style="background-color:#12141A">
                 ${nameplateArtSvg(it, { animate: true })}
                 <div class="v27-np-member" style="padding:0"><div class="av">${pfpInner}</div><span class="v27-np-name">${esc(u.display_name || u.username || "You")}</span></div>
               </div>
             </div>
           </div>`
        : `<div class="v27-dt-stage">
             <div class="v27-dt-actions-top">
               <button type="button" class="v27-icon-btn" data-dpv aria-label="Replay preview">${I.eye(18)}</button>
             </div>
             <div class="v27-dt-av v27-av-host">${pfpInner}${avatarDecorSvg(it, ST.variantPick.get(it.id), { animate: true })}</div>
           </div>`;

      body.innerHTML = `
        ${stageHtml}
        <div>
          <div class="v27-prem-pill-inline">${I.lock(12)}<span>Loka Premium</span></div>
          <h3 style="margin:6px 0 4px;font-size:20px;font-weight:800;color:#fff">${esc(it.name)}</h3>
          <p style="margin:0;font-size:13.5px;color:var(--v27-mut)">Unlock with Loka Premium to equip this ${isNp ? "Nameplate" : "Avatar Decor"} plus all 873 cosmetics.</p>
        </div>
        <div class="v27-cta-stack">
          <button type="button" class="v27-btn-primary" data-unlock-prem>${I.premium(16)}<span>Unlock with Loka Premium</span></button>
        </div>`;
      observeDecorVideos(body);

      body.addEventListener("click", (e) => {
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
        if (e.target.closest("[data-unlock-prem]")) {
          h.close();
          openPremiumSheet(onChanged);
        }
      });
    }, { stack: true, swipe: true });
  }

  let premOpening = false;
  async function openPremiumSheet(onChanged) {
    if (premOpening || !S.user) return;
    premOpening = true;
    try {
      if (!ST.catalog) await ensureCatalog();
      if (!ST.wallet) await refreshWallet();
    } finally { premOpening = false; }

    let busy = false;
    openSheet((body, h) => {
      const render = () => {
        const active = isPremiumActive();
        const untilRaw = ST.wallet && ST.wallet.premium && ST.wallet.premium.until;
        const untilTxt = active && untilRaw ? `Active until ${new Date(untilRaw).toLocaleDateString()}` : "";
        body.innerHTML = `
          <div class="v27-topbar">
            <div class="v27-tb-l"><span class="v27-title">${I.premium(20, 2.2)}<span>Loka Premium</span></span></div>
            <div class="v27-tb-r">
              <span class="v27-lk-tier-pill ${active ? "on" : ""}">${active ? "Active" : "Free"}</span>
            </div>
          </div>
          <div class="v27-pass-card">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="v27-pass-badge">${I.star4(13)} ${active ? "MEMBERSHIP ACTIVE" : "COSMETICS & PROFILE"}</span>
              ${untilTxt ? `<span style="font-size:11.5px;color:#A5B4FC;font-weight:700">${esc(untilTxt)}</span>` : ""}
            </div>
            <div class="v27-pass-brand">LOKA PREMIUM</div>
            <div class="v27-pass-list">
              <div>${I.check(15)}<span>All 637 animated Avatar Decors</span></div>
              <div>${I.check(15)}<span>All 236 country &amp; scenic Nameplates</span></div>
              <div>${I.check(15)}<span>Group &amp; Channel Nameplate customization</span></div>
              <div>${I.check(15)}<span>Ad-free HD video &amp; exclusive effects</span></div>
            </div>
          </div>
          <div class="v27-cta-stack">
            ${active
              ? `<button type="button" class="v27-btn-primary is-active-prem" disabled>${I.check(16)}<span>Loka Premium Active — All 873 Cosmetics Unlocked</span></button>`
              : `<button type="button" class="v27-btn-primary" data-prem-upgrade>${I.premium(16)}<span>Upgrade to Loka Premium</span></button>`}
            <button type="button" class="v27-dev-btn" data-prem-toggle ${busy ? "disabled" : ""}>
              ${active ? "Test / Dev: Switch to Free State" : "Test / Dev: Activate Loka Premium (1-Tap)"}
            </button>
          </div>
          <p class="v27-dev-note">Free accounts include 4 starter Avatar Decors and 4 starter Nameplates. Use the 1-tap test toggle above to preview both Free and Premium states.</p>`;
      };
      render();
      refreshWallet().then(() => { if (body.isConnected) render(); }).catch(() => {});

      const togglePremium = async (targetState) => {
        if (busy) return;
        busy = true;
        render();
        try {
          const r = await api.post("/v27/premium/toggle", typeof targetState === "boolean" ? { active: targetState } : {});
          if (r && r.wallet) ST.wallet = r.wallet;
          if (ST.catalog && ST.catalog.items) tagCatalogFreeFlags(ST.catalog.items);
          ST.itemsById.forEach((it) => { it.unlocked = isItemUnlocked(it); it.owned = it.unlocked; });
          syncCatalogEquippedFromWallet(ST.wallet);
          if (ST.catalog) persistCatalog(ST.catalog);
          persistMe();
          applyCosmetics();
          syncLockerMenuSubtitles();
          render();
          if (onChanged) onChanged();
          toast(isPremiumActive() ? "Loka Premium activated!" : "Switched to Free state");
        } catch (err) {
          fail(err);
        } finally {
          busy = false;
          if (body.isConnected) render();
        }
      };

      body.addEventListener("click", (e) => {
        if (e.target.closest("[data-prem-upgrade]")) { togglePremium(true); return; }
        if (e.target.closest("[data-prem-toggle]")) { togglePremium(); return; }
      });
    }, { stack: true, swipe: true, cls: "v27-premium-sheet" });
  }

  // ============================================================ Global Wiring, Route Persistence & Debounced Observers
  App.openPremium = openPremiumSheet;
  App.openCosmeticLocker = openLockerSheet;
  App.refreshCosmetics = () => scheduleScan(true);
  App.syncCosmeticLabels = syncLockerMenuSubtitles;
  App.actions["v27-locker"] = (el) => openLockerSheet((el && el.dataset && el.dataset.kind) || "avatar_decor", (el && el.dataset && el.dataset.chatId) || "");
  App.actions["v27-premium"] = () => openPremiumSheet();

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
    cleanYouCosmeticChrome();
    applyCosmetics();
    applyGifPfpFreeze();
    injectMenuCustomizeRows();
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
  const isOptNode = (n) => {
    const el = n && n.nodeType === 3 ? n.parentNode : n;
    return !!(el && el.closest && el.closest(".v25-opt-sheet, .v25-opts-sheet"));
  };
  const onBatch = (batch) => {
    if (!S.user) return;
    const r = (Bus && Bus.route && Bus.route().name) || S.route || document.body.dataset.route;
    if (r === "settings" || r === "premium" || r === "lib") return;
    const hasRelevantAdd = batch.added.some((n) => !isOptNode(n) && ((n.nodeType === 1 && !isV27Node(n))
        || (n.nodeType === 3 && n.parentNode && n.parentNode.classList && n.parentNode.classList.contains("avatar"))));
    const hasRelevantRem = batch.removed.some((rm) => !isOptNode(rm.parent) && isV27Node(rm.node) && rm.parent && rm.parent.isConnected);
    if (!hasRelevantAdd && !hasRelevantRem) return;
    // When an options sheet is open and only the options modal was added/updated, sync its labels without rescanning the DOM
    const optSheetOpen = !!$(".v25-opt-sheet, .v25-opts-sheet");
    if (optSheetOpen && !batch.added.some((n) => !isOptNode(n) && n.nodeType === 1 && n.querySelector && n.querySelector(".avatar, .v26-av, .v23-ring, [data-uid], [data-user], .loka-mem-row"))) {
      return;
    }
    clearTimeout(scanTimer); scanTimer = 0;
    applyAll();                       // observer is already paused for the whole batch
  };

  // Preserve & hook App.onRouted so every tab/page/back route applies cosmetics at 0ms
  const prevOnRouted = App.onRouted;
  App.onRouted = function (name) {
    if (prevOnRouted) prevOnRouted.apply(this, arguments);
    if (hoveredAvatars.size) setHoveredAvatars([]);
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

  // Edit Profile "Banners (New)" row opens Locker Nameplates
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest(".v21-full [data-banner]");
    if (!b) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    openLockerSheet("nameplate");
  }, true);

  if (Bus) {
    Bus.onDomChange(onBatch, { pauseOnBusy: true });
    Bus.onRoute(() => scheduleScan(true));
  } else {
    // fallback only if v28_core_perf.js failed to load
    fallbackMo = new MutationObserver(() => scheduleScan(false));
    fallbackMo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("hashchange", () => scheduleScan(true));
    window.addEventListener("popstate", () => scheduleScan(true));
  }
  // Refresh expired peer cosmetics (>45s TTL) on tab return or passive idle
  document.addEventListener("visibilitychange", () => { if (!document.hidden && S.user) scheduleScan(false); });
  window.addEventListener("focus", () => { if (S.user) scheduleScan(false); });
  setInterval(() => { if (S.user && document.visibilityState === "visible" && (S.route === "messages" || S.route === "you" || S.route === "u")) scheduleScan(false); }, COS_TTL);
  if (S.user) {
    hydrateCache();
    ensureCatalog();
    scheduleScan(true);
  }
  setTimeout(() => { if (S.user) { hydrateCache(); ensureCatalog(); scheduleScan(true); } }, 350);
})();
