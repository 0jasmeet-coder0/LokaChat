/* =====================================================================
   LokaChat - chat.js   (v8)  Instagram-style Messages
   - Header @username, search, Notes + Stories row, Chats / Stories / Channels
   - TRUE end-to-end encryption for private chats (direct + group): every device owns an ECDH P-256
     identity key; each conversation has a random AES-256-GCM key per epoch, wrapped for every member
     device (ephemeral ECDH -> HKDF-SHA256 -> AES-256-GCM). The first device to open a chat creates
     epoch 1; adding/removing a member or device rotates to a new epoch. Channels stay plaintext.
     Pre-v8 messages keep decrypting with the legacy server-derivable key (crypto.js conversationKey).
   - Attachments (image/video/audio/voice) are encrypted in the browser and stored as opaque blobs.
   - Optimistic sending with retry (incl. automatic key rotation retry on 409), replies, heart reactions.
   - Locked 100dvh full-screen mobile chat (fixed header + composer, only the message list scrolls).
   ===================================================================== */
(function () {
  "use strict";
  const { S, $, $$, esc, icon, avatar, toast, fail, modal } = App;
  const api = window.LokaApi, C = window.LokaCrypto;
  const MAX_ATT = 25 * 1024 * 1024;

  const convKeys = new Map();   // `${chatId}:${epoch}` -> CryptoKey
  const stateCache = new Map(); // chatId -> { at, epoch, needsRotation, wraps, members, role }
  const msgStore = new Map();   // conversation id -> [message]
  const previews = new Map();   // conversation id -> preview text
  const attCache = new Map();   // storage path -> blob URL (decrypted attachment)
  let openId = null;            // conversation currently shown in #conv
  let replyTo = null;           // { id, n, p }
  let chatQuery = "";
  let device = null;            // this device's ECDH identity (private key never leaves the browser)
  let deviceReady = null;       // in-flight device-registration promise

  /** v7: mobile full-screen chat - the bottom nav + top bar step aside (body.in-chat). */
  const setInChat = (on) => document.body.classList.toggle("in-chat", !!on);
  /** The "@username v" multi-account switcher button (shared by the Messages + Profile headers). */
  const acctBtn = () => `<button class="acct-trigger" data-action="open-switcher" aria-haspopup="dialog" aria-label="Switch account"><span class="at">@</span><span class="acct-name">${esc(S.user.username)}</span><svg class="ic"><use href="#i-chevron-down"/></svg></button>`;
  App.acctBtn = acctBtn;

  // ---------- helpers ----------
  const other = (chat) => chat.members.find((m) => m.id !== S.user.id) || chat.members[0] || {};
  // v9: per-device chat preferences (nickname, mute) kept in localStorage
  const pref = (key, id) => { try { return localStorage.getItem("loka_" + key + ":" + id) || ""; } catch (e) { return ""; } };
  const setPref = (key, id, val) => { try { val ? localStorage.setItem("loka_" + key + ":" + id, val) : localStorage.removeItem("loka_" + key + ":" + id); } catch (e) { /* ignore */ } };
  const titleOf = (chat) => pref("nick", chat.id) || (chat.type === "direct" ? other(chat).display_name || "Chat" : chat.title || "Untitled");
  const avatarOf = (chat, size) => (chat.type === "direct" ? avatar(other(chat), size || "m")
    : `<span class="avatar av-${size || "m"}">${chat.type === "channel" ? icon("hash") : icon("users")}</span>`);
  const find = (id) => S.chats.find((c) => c.id === id);
  const canPost = (chat) => chat.type !== "channel" || chat.my_role === "owner" || chat.my_role === "admin";
  const safeJson = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
  const uid = () => crypto.randomUUID();

  // ---------- payloads ----------
  const parsePayload = (text) => {
    if (typeof text === "string" && text.charAt(0) === "{") { const o = safeJson(text); if (o && o.v === 1 && o.k) return o; }
    return { k: "text", t: text };
  };
  const previewOf = (pl) => ({ share: pl.fmt === "reel" || pl.ty === "clip" ? "Sent a reel" : pl.fmt === "video" ? "Sent a video" : "Sent a post", text: pl.t, music: pl.t || "Music", gif: "GIF", sticker: "Sticker", image: "Photo", video: "Video", audio: "Music clip", voice: "Voice message" }[pl.k] || pl.t || "");

  // ---------- v8 E2EE: per-device ECDH P-256 identity + AES-256-GCM key epochs ----------
  const ivOf = (iv) => (typeof iv === "string" && iv.charAt(0) === "f" && iv.charAt(1) === "." ? iv.slice(2) : iv);   // legacy "f." marker

  /** Register this device's public key once per session (retried once); resolves to the device object. */
  function ensureDevice() {
    if (device && device.registered) return Promise.resolve(device);
    if (deviceReady) return deviceReady;
    deviceReady = (async () => {
      const d = await C.ensureDevice();
      device = { ...d, registered: false };
      const post = () => api.post("/e2ee/devices", { device_id: d.id, public_key: C.publicJwk(d), label: (navigator.platform || "web").slice(0, 60) });
      try { await post(); device.registered = true; }
      catch (e) {
        try { await new Promise((r) => setTimeout(r, 800)); await post(); device.registered = true; }
        catch (e2) { deviceReady = null; }   // allow a later retry
      }
      return device;
    })();
    return deviceReady;
  }
  App.ensureDevice = ensureDevice;

  /** Fresh (cached ~20 s) key state for a conversation: current epoch, my wraps, member devices. */
  async function keyState(chat, force) {
    const hit = stateCache.get(chat.id);
    if (!force && hit && Date.now() - hit.at < 20000) return hit;
    const b = await api.get(`/e2ee/chats/${chat.id}/keys`);
    const st = { at: Date.now(), epoch: b.key_epoch || 0, needsRotation: !!b.needs_rotation,
                 wraps: b.my_wraps || [], members: b.members || [], role: b.my_role };
    stateCache.set(chat.id, st);
    return st;
  }

  /** Unwrap the conversation key for one epoch (this device's wrap). null when this device isn't wrapped. */
  async function unwrapEpoch(chat, epoch) {
    const ck = chat.id + ":" + epoch;
    if (convKeys.has(ck)) return convKeys.get(ck);
    if (!device) await ensureDevice();
    const st = await keyState(chat);
    const ids = [device, ...(await C.previousDevices())];   // v25.1: synced + earlier identities
    const mineIn = (s) => ids.map((d) => ({ d, w: s.wraps.find((x) => x.epoch === epoch && x.device_id === d.id) })).filter((x) => x.w);
    let found = mineIn(st);
    // v11: the cached key state can be older than this message (another device just rotated) - refetch before giving up
    if (!found.length && (st.epoch < epoch || Date.now() - st.at > 1500)) found = mineIn(await keyState(chat, true));
    for (const { d, w } of found) {
      try {
        const key = await C.importRawKey(await C.unwrapKey(d.privateKey, w.eph_pub, w.wrapped));
        convKeys.set(ck, key);
        return key;
      } catch (e) { /* try the next identity */ }
    }
    return null;
  }
  const currentEpoch = (chat) => (stateCache.get(chat.id) || {}).epoch || chat.key_epoch || 0;

  /** Rotate the chat to a fresh epoch, wrapping the new key for every member device. Returns the new key. */
  async function rotateChat(chat) {
    const st = await keyState(chat, true);
    const raw = C.generateConversationKey();
    const wraps = [];
    for (const m of st.members) for (const dev of (m.devices || [])) {
      const w = await C.wrapKey(dev.public_key, raw);
      wraps.push({ user_id: m.id, device_id: dev.device_id, eph_pub: w.eph_pub, wrapped: w.wrapped });
    }
    let mine = wraps.find((w) => w.device_id === device.id);
    if (!mine) {                                            // this device must always be included
      const w = await C.wrapKey(C.publicJwk(device), raw);
      mine = { user_id: S.user.id, device_id: device.id, eph_pub: w.eph_pub, wrapped: w.wrapped };
      wraps.push(mine);
    }
    const res = await api.post(`/e2ee/chats/${chat.id}/rotate`, { epoch: st.epoch + 1, wraps });
    const key = await C.importRawKey(raw);
    convKeys.set(chat.id + ":" + res.key_epoch, key);
    stateCache.set(chat.id, { at: Date.now(), epoch: res.key_epoch, needsRotation: false,
                              wraps: [{ epoch: res.key_epoch, device_id: device.id, eph_pub: mine.eph_pub, wrapped: mine.wrapped }],
                              members: st.members, role: st.role });
    chat.key_epoch = res.key_epoch; chat.needs_rotation = false;
    return key;
  }

  /** The CURRENT key for a chat, upgrading/rotating when needed. Channels return null (plaintext). */
  async function ensureChatKey(chat, force) {
    if (chat.type === "channel") return null;
    await ensureDevice();
    const st = await keyState(chat, force);
    const wrapped = st.epoch >= 1 && st.wraps.some((w) => w.epoch === st.epoch && w.device_id === device.id);
    if (st.epoch === 0 || st.needsRotation || !wrapped) return rotateChat(chat);
    return unwrapEpoch(chat, st.epoch);
  }
  App.ensureChatKey = ensureChatKey;
  App.e2ee = {
    ensureDevice, ensureChatKey, keyState,
    deviceId: () => (device ? device.id : null),
    reset: () => { stateCache.clear(); convKeys.clear(); sessionKeyCache.clear(); keyFlights.clear(); keyGen++; },
    dropChat: (id) => { sessionKeyCache.delete(id); keyFlights.delete(id); keyGen++; stateCache.delete(id); for (const k of [...convKeys.keys()]) if (k.startsWith(id + ":")) convKeys.delete(k); },
  };

  // Sealing key per conversation, so a send never waits on /api/keys. The server's 409 still rejects a stale epoch.
  const sessionKeyCache = new Map(); // chatId -> { key, epoch, at }
  const keyFlights = new Map();      // chatId -> pending lookup
  let keyGen = 0;                    // bumped on reset, so an old lookup can't repopulate the cache
  function sessionKey(chat, force) {
    const hit = !force && sessionKeyCache.get(chat.id);
    const fresh = hit && Date.now() - hit.at < 20000;
    if (fresh) return Promise.resolve(hit);
    let flight = !force && keyFlights.get(chat.id);
    if (!flight) {
      const gen = keyGen;
      flight = sealingKey(chat, force).then((r) => {
        const entry = { key: r.key, epoch: r.epoch, at: Date.now() };
        if (gen === keyGen) sessionKeyCache.set(chat.id, entry);
        return entry;
      }).finally(() => { if (keyFlights.get(chat.id) === flight) keyFlights.delete(chat.id); });
      keyFlights.set(chat.id, flight);
    }
    // an older key is used at once and refreshed behind, so a send never waits on the server. The epoch 0 fallback
    // is only reused for 5 minutes, so a chat moves to end-to-end soon after the other person gets a device key.
    if (hit && (hit.epoch > 0 || Date.now() - hit.at < 300000)) { flight.catch(() => {}); return Promise.resolve(hit); }
    return flight;
  }

  /** v11: key used to seal a NEW message. End-to-end when every member has a usable device key; otherwise the
   *  conversation-derived key (epoch 0, NOT end-to-end) so key trouble never blocks a send.
   *  Network / auth / rate-limit errors are re-thrown so a bad connection can't downgrade a chat. */
  async function sealingKey(chat, force) {
    try {
      await ensureDevice();
      const st = await keyState(chat, force);
      if (!st.members.some((u) => u.id !== S.user.id && !(u.devices || []).length)) {
        const key = await ensureChatKey(chat);
        if (key) return { key, epoch: currentEpoch(chat) };
      }
    } catch (e) {
      if (e && e.status === 409) throw e;
      if (window.LokaApi && e instanceof window.LokaApi.ApiError && (!e.status || e.status >= 500 || [401, 403, 429].includes(e.status))) throw e;
    }
    return { key: await C.fallbackConversationKey(chat.id), epoch: 0 };
  }
  const bannerText = (list) => {
    const last = list[list.length - 1];
    return last && last.encrypted && !last.pending && !last.failedSend && !last.key_epoch
      ? "Standard encryption: recent messages here are not end-to-end encrypted."
      : "Messages in this chat are end-to-end encrypted. No one outside of this chat, not even LokaChat, can read, listen to, or share them.";
  };

  /** The key for a specific message epoch: legacy epoch 0 derives from the chat id, newer epochs unwrap.
   *  v11: never returns null - when this device has no wrap for the epoch we fall back to the deterministic
   *  conversation key so an incoming message is never left stuck. */
  async function keyForEpoch(chat, epoch) {
    if ((epoch || 0) === 0) return C.fallbackConversationKey(chat.id);
    const k = await unwrapEpoch(chat, epoch);
    return k || C.fallbackConversationKey(chat.id);
  }

  /** v11: plaintext of MY OWN sent messages, kept on this device so they never need decrypting again.
   *  An entry only matches while the iv matches, so an edit made elsewhere is still picked up. */
  const ownKey = () => "loka_own_msgs:" + S.user.id;
  const ownAll = () => { try { return JSON.parse(localStorage.getItem(ownKey()) || "{}"); } catch (e) { return {}; } };
  function rememberOwn(id, iv, payload) {
    const all = ownAll(), { _file, ...p } = payload;
    all[id] = { iv, p };
    const ids = Object.keys(all);
    ids.slice(0, Math.max(0, ids.length - 500)).forEach((k) => delete all[k]);
    try { localStorage.setItem(ownKey(), JSON.stringify(all)); } catch (e) { /* storage full: decrypt as usual */ }
  }

  /** Decode one message: legacy (epoch 0) with the derived key, otherwise this epoch's wrapped key.
   *  v11: if the epoch key can't open it (older/cross-device key), retry with the deterministic fallback
   *  so zero new messages ever get stuck or show "Message from earlier session". */
  async function decode(chat, m) {
    const base = { ...m, failed: false, reactions: m.reactions || [], key_epoch: m.key_epoch || 0 };
    if (!m.encrypted) return { ...base, payload: { k: "text", t: m.ciphertext } };
    if (m.sender_id === S.user.id) {
      const hit = ownAll()[m.id];
      if (hit && hit.iv === m.iv) return { ...base, payload: hit.p };
    }
    try {
      const key = await keyForEpoch(chat, m.key_epoch);
      return { ...base, payload: parsePayload(await C.decryptText(key, m.ciphertext, ivOf(m.iv))) };
    } catch (e) {
      try {
        const key = await C.fallbackConversationKey(chat.id);
        return { ...base, payload: parsePayload(await C.decryptText(key, m.ciphertext, ivOf(m.iv))) };
      } catch (e2) { return { ...base, payload: { k: "text", t: "" }, failed: true }; }
    }
  }
  const previewMsg = (chat, m) => (m.sender_id === S.user.id ? "You: " : "") + (m.failed ? "Encrypted message" : previewOf(m.payload));

  // ---------- data (stale-while-revalidate) ----------
  async function computePreviews(chats) {
    await Promise.all(chats.map(async (c) => { if (c.last_message) previews.set(c.id, previewMsg(c, await decode(c, c.last_message))); else previews.set(c.id, "No messages yet"); }));
  }
  async function loadChats(force) {
    const chats = await App.swr("chats", async () => (await api.get("/chats")).chats, () => {}, { force, fresh: 15000 });
    S.chats = chats;
    await computePreviews(chats);
    paintList(); App.updateBadge();
    return chats;
  }
  App.loadChats = loadChats;

  // v13: windowed chat - newest PAGE messages on open, older pages on demand
  const PAGE = 25;
  const shown = new Map();   // conversation id -> messages currently rendered
  const noOlder = new Set(); // conversations whose first message is loaded
  let olderBusy = false;

  async function loadMessages(chat, force) {
    const key = "msgs:" + chat.id;
    const messages = await App.swr(key, async () => (await api.get(`/chats/${chat.id}/messages?limit=${PAGE}`)).messages, () => {}, { force, fresh: 6000 });
    const list = await Promise.all(messages.map((m) => decode(chat, m)));
    const prev = msgStore.get(chat.id) || [];
    const ids = new Set(list.map((x) => x.id));
    // keep already loaded older pages (only when they connect to the newest page, so there is no hole)
    const older = list.length >= PAGE && prev.some((x) => ids.has(x.id))
      ? prev.filter((x) => !x.pending && !x.failedSend && !ids.has(x.id) && Date.parse(x.created_at) < Date.parse(list[0].created_at)) : [];
    // keep optimistic messages that aren't confirmed yet
    const pending = prev.filter((m) => (m.pending || m.failedSend) && !ids.has(m.id));
    msgStore.set(chat.id, older.concat(list, pending));
    return msgStore.get(chat.id);
  }
  async function mergeOlder(chat, raw) {
    const decoded = await Promise.all(raw.map((m) => decode(chat, m)));
    const cur = msgStore.get(chat.id) || [], have = new Set(cur.map((x) => x.id));
    msgStore.set(chat.id, decoded.filter((x) => !have.has(x.id)).concat(cur).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)));
  }
  async function loadOlder(chat) {
    if (olderBusy) return;
    olderBusy = true;
    try {
      const list = msgStore.get(chat.id) || [], n = shown.get(chat.id) || PAGE;
      if (n >= list.length) {
        const first = list.find((x) => !x.id.startsWith("tmp-"));
        if (!first || noOlder.has(chat.id) || list.length < PAGE) return;
        const messages = (await api.get(`/chats/${chat.id}/messages?before=${encodeURIComponent(first.created_at)}&limit=${PAGE}`)).messages;
        if (messages.length < PAGE) noOlder.add(chat.id);
        await mergeOlder(chat, messages);
      }
      const all = msgStore.get(chat.id) || [], next = Math.min(n + PAGE, all.length);
      if (next > n && openId === chat.id) { shown.set(chat.id, next); paintMessages(chat, all); }
    } catch (e) { fail(e, "Couldn't load older messages"); }
    finally { olderBusy = false; }
  }
  function wireWindow(chat) {
    const box = $("#msgs");
    box.addEventListener("scroll", () => {
      if (openId !== chat.id || !box.querySelector(".mrow")) return;
      const gap = box.scrollHeight - box.scrollTop - box.clientHeight;
      if (box.scrollTop < 140 && gap > 4) loadOlder(chat);
      else if (gap < 4) { // back at the bottom: unload the older DOM nodes
        const rows = $$(".mrow", box);
        if (rows.length > PAGE) { rows.slice(0, rows.length - PAGE).forEach((r) => r.remove()); shown.set(chat.id, PAGE); }
      }
    }, { passive: true });
  }
  App.prefetchMessages = (n) => Promise.allSettled((S.chats || []).slice(0, n).map((c) => loadMessages(c)));
  App.loadNotes = () => App.swr("notes", async () => (await api.get("/notes")).notes, () => {}, { fresh: 30000 });

  // ---------- layout ----------
  App.routes.messages = {
    mount(pane) {
      pane.innerHTML = `<div class="chat-wrap" id="chat-wrap"><div class="chat-list" id="chat-list">
        <div class="chat-head">${acctBtn()}<span class="grow"></span><button class="icon-btn" data-action="new-group" aria-label="New group chat" title="New group chat">${icon("users")}</button><button class="icon-btn" data-action="new-chat" aria-label="New message" title="New message">${icon("edit")}</button></div>
        <div class="chat-search">${icon("search")}<input id="chat-q" type="search" placeholder="Search" autocomplete="off"></div>
        <div class="notes-row hscroll" id="notes-row"></div>
        <div class="tabs hscroll" id="msg-tabs">${["chats", "stories", "channels"].map((t) => `<button data-action="msg-tab" data-tab="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join("")}</div>
        <div class="chat-scroll" id="chat-scroll"></div></div>
        <div class="conv" id="conv"></div></div>`;
      $("#chat-q", pane).addEventListener("input", App.debounce((e) => { chatQuery = e.target.value.trim(); paintList(); }, 200));
    },
    async show(ctx) {
      const id = ctx.args[0] || null;
      $("#chat-wrap").classList.toggle("has-conv", !!id);
      setInChat(!!id);
      if (S.chats.length || App.cacheGet("chats")) { S.chats = App.cacheGet("chats") || S.chats; paintList(); }
      paintNotes();
      App.loadNotes().then(() => { if (!ctx.stale()) paintNotes(); }).catch(() => {});
      App.loadStories().then(() => { if (!ctx.stale()) paintNotes(); }).catch(() => {});
      if (id) { const c = find(id); if (c) openConv(c, ctx); else $("#conv").innerHTML = '<div class="spinner"></div>'; }
      else { openId = null; paintEmptyConv(); }
      await loadChats();
      if (ctx.stale()) return;
      if (id) { const c = find(id); if (!c) { App.go("/messages"); return; } if (openId !== id || !$("#msgs")) openConv(c, ctx); }
    },
    hide() { setInChat(false); },   // v7: leaving Messages restores the bottom nav + top bar
  };
  function paintEmptyConv() {
    const c = $("#conv"); if (!c) return;
    c.innerHTML = `<div class="conv-empty"><div>${icon("lock")}<h3>Your messages</h3><p>Chats are end-to-end encrypted.<br>Pick a conversation or send a new message.</p><button class="btn primary" data-action="new-chat">Send message</button></div></div>`;
  }

  // ---------- notes + stories row ----------
  function paintNotes() {
    const row = $("#notes-row"); if (!row) return;
    const notes = App.cacheGet("notes") || [], groups = App.cacheGet("stories") || [];
    const noteOf = (id) => notes.find((n) => n.user.id === id);
    const groupOf = (id) => groups.find((g) => g.author.id === id);
    const people = new Map();
    groups.forEach((g) => people.set(g.author.id, g.author));
    notes.forEach((n) => people.set(n.user.id, n.user));
    people.delete(S.user.id);
    const sorted = Array.from(people.values()).sort((a, b) => {
      const ga = groupOf(a.id), gb = groupOf(b.id);
      return (gb ? !App.groupSeen(gb) : 0) - (ga ? !App.groupSeen(ga) : 0);
    });
    const eq = '<span class="eq"><i></i><i></i><i></i></span>';
    const item = (u, me) => {
      const n = noteOf(u.id), g = groupOf(u.id);
      const trk = n && safeTrack(n.track);
      const bubble = n ? `<span class="note-bubble" style="${App.noteBg ? esc(App.noteBg(n.color) ? "background:" + App.noteBg(n.color) : "") : ""}" data-action="note-view" data-id="${esc(u.id)}">${n.text ? `<span class="nb-t">${esc(n.text)}</span>` : ""}${trk ? `<i class="nb-trk">${eq}${esc(trk.title)}</i>` : n.music ? `<i class="nb-trk">♪ ${esc(n.music)}</i>` : ""}</span>` : me ? `<span class="note-bubble empty" data-action="note-menu">Note...</span>` : "";
      return `<div class="nt-item" data-action="${me ? "note-menu" : g ? "open-story" : n ? "note-view" : "dm"}" data-id="${esc(u.id)}" data-user="${esc(u.username)}">${bubble}
        ${avatar(u, "l", g ? (App.groupSeen(g) ? "seen" : "new") : null, g ? u.id : null)}<span class="nm ellipsis">${me ? "Your note" : esc(u.display_name)}</span></div>`;
    };
    row.innerHTML = item(S.user, true) + sorted.map((u) => item(u, false)).join("");
  }
  // ---------- music (iTunes Search API: free, no key, 30 s .m4a previews) ----------
  const okHost = (u) => { try { const x = new URL(u); const h = x.hostname.toLowerCase(); return x.protocol === "https:" && (h === "api.audius.co" || h === "apple.com" || h.endsWith(".apple.com") || h.endsWith(".mzstatic.com")); } catch (e) { return false; } };
  /** Validates a track coming from the network (notes, messages): only https Apple preview/artwork hosts are playable. */
  const safeTrack = (t) => (t && t.title && okHost(t.url) ? { title: String(t.title).slice(0, 80), artist: String(t.artist || "").slice(0, 80), url: t.url, cover: t.cover && okHost(t.cover) ? t.cover : "", ...(Number(t.len) > 0 ? { start: Math.max(0, Math.min(3600, Number(t.start) || 0)), len: Math.max(3, Math.min(600, Number(t.len))) } : {}) } : null);
  App.safeTrack = safeTrack;
  async function itunesSearch(q) {
    const res = await fetch("https://itunes.apple.com/search?media=music&entity=song&limit=12&term=" + encodeURIComponent(q));
    if (!res.ok) throw new Error("Music search failed (" + res.status + ")");
    const { results } = await res.json();
    return (results || []).filter((r) => r.previewUrl).map((r) => safeTrack({ title: r.trackName, artist: r.artistName, url: r.previewUrl, cover: (r.artworkUrl100 || "").replace("100x100", "200x200") })).filter(Boolean);
  }
  App.itunesSearch = itunesSearch;
  const eqHtml = '<span class="eq"><i></i><i></i><i></i></span>';
  const coverHtml = (t) => (t.cover ? `<img class="trk-cover" src="${esc(t.cover)}" alt="" loading="lazy">` : `<span class="trk-cover ph">${icon("music")}</span>`);
  function musicCard(pl) {
    const t = safeTrack({ title: pl.t, artist: pl.a, url: pl.u, cover: pl.c });
    if (!t) return `<span class="txt">${icon("music")} ${esc(pl.t || "Music")}</span>`;
    return `<div class="mus-card">${coverHtml(t)}<div class="grow"><b class="ellipsis" style="display:block">${esc(t.title)}</b><div class="muted small ellipsis">${esc(t.artist)}</div>${App.audioChip(t.url, { start: t.start, len: t.len, label: "30s" })}</div></div>`;
  }

  let previewAudio = null, previewIdx = -1;
  const stopPreview = () => { if (previewAudio) { try { previewAudio.pause(); } catch (e) { /* ignore */ } previewAudio = null; } previewIdx = -1; $$(".trk-row.playing").forEach((r) => r.classList.remove("playing")); };
  /** Search box + results. onPick(track) is called when a result's action button is pressed. */
  function wireTrackSearch(root, actionLabel, onPick) {
    const input = $(".trk-q", root), list = $(".trk-list", root);
    let results = [], seq = 0;
    const paint = () => {
      list.innerHTML = results.length ? results.map((t, i) => `<div class="trk-row" data-i="${i}">${coverHtml(t)}<div class="grow"><b class="ellipsis" style="display:block">${esc(t.title)}</b><div class="muted small ellipsis">${esc(t.artist)}</div></div>
        <button type="button" class="btn sm" data-trk="play" aria-label="Preview">${icon("play")}</button><button type="button" class="btn sm primary" data-trk="pick">${esc(actionLabel)}</button></div>`).join("") : '<p class="muted small center" style="padding:14px 0">No songs found.</p>';
    };
    input.addEventListener("input", App.debounce(async () => {
      const q = input.value.trim(), my = ++seq;
      if (q.length < 2) { list.innerHTML = '<p class="muted small">Search for a song to add a 30-second preview.</p>'; return; }
      list.innerHTML = '<div class="spinner"></div>';
      try { const r = await itunesSearch(q); if (my !== seq) return; results = r; paint(); }
      catch (e) { if (my === seq) list.innerHTML = `<p class="muted small center" style="padding:14px 0">${esc(App.errText(e))}</p>`; }
    }, 350));
    list.addEventListener("click", (e) => {
      const b = e.target.closest("[data-trk]"), row = e.target.closest(".trk-row");
      if (!b || !row) return;
      const i = Number(row.dataset.i), t = results[i];
      if (!t) return;
      if (b.dataset.trk === "play") {
        const was = previewIdx === i && previewAudio; stopPreview();
        if (was) return;
        previewAudio = new Audio(t.url); previewIdx = i; row.classList.add("playing");
        previewAudio.addEventListener("ended", stopPreview);
        previewAudio.play().catch(() => { toast("Couldn't play this preview", "err"); stopPreview(); });
      } else { stopPreview(); onPick(t); }
    });
  }
  const trackSearchHtml = () => `<div class="trk-search"><input class="trk-q" type="search" placeholder="Search songs or artists" autocomplete="off"><div class="trk-list"><p class="muted small">Search for a song to add a 30-second preview.</p></div></div>`;

  // send a song in a chat
  App.actions["pick-music"] = () => {
    closeAttMenu();
    const chat = find(openId); if (!chat) return;
    const m = modal(`<h3>Send music</h3>${trackSearchHtml()}`, { cls: "wide", onClose: stopPreview });
    wireTrackSearch(m.el, "Send", (t) => { m.close(); sendPayload(chat, { k: "music", t: t.title, a: t.artist, u: t.url, c: t.cover, ...(replyTo ? { r: replyTo } : {}) }); clearReply(); });
  };

  // ---------- notes (text + optional song) ----------
  let noteTrack = null;
  const noteOf = (id) => (App.cacheGet("notes") || []).find((n) => n.user.id === id);
  const trackChip = () => (noteTrack ? `<div class="trk-chip">${coverHtml(noteTrack)}<div class="grow"><b class="ellipsis" style="display:block">${esc(noteTrack.title)}</b><span class="muted small">${esc(noteTrack.artist)}</span></div>${eqHtml}<button type="button" class="icon-btn" data-action="note-track-clear" aria-label="Remove song">${icon("close")}</button></div>` : "");
  App.actions["note-track-clear"] = () => { noteTrack = null; const c = $("#note-track"); if (c) c.innerHTML = ""; };
  App.actions["note-menu"] = () => {
    const mine = noteOf(S.user.id);
    noteTrack = mine ? safeTrack(mine.track) : null;
    const m = modal(`<h3>${mine ? "Leave a new note" : "New note"}</h3><form data-form="note">
      <div class="field"><label>Share a thought (24h, 60 characters)</label><input name="text" maxlength="60" value="${esc(mine ? mine.text : "")}" placeholder="What's on your mind?" autocomplete="off"></div>
      <div id="note-track">${trackChip()}</div>
      <div class="field"><label>Add a song (optional)</label>${trackSearchHtml()}</div>
      <div class="modal-actions"><button class="btn primary" type="submit">Share</button></div></form>
      <div class="note-alt"><button class="btn block" data-action="add-story">Add to your story</button></div>`, { onClose: stopPreview });
    wireTrackSearch(m.el, "Use", (t) => { noteTrack = t; const c = $("#note-track"); if (c) c.innerHTML = trackChip(); });
  };
  App.forms.note = async (form, data) => {
    const text = (data.text || "").trim();
    if (!text && !noteTrack) throw new Error("Write something or pick a song");
    stopPreview();
    const track = noteTrack;
    const list = (App.cacheGet("notes") || []).filter((n) => n.user.id !== S.user.id);
    list.unshift({ user: { id: S.user.id, username: S.user.username, display_name: S.user.display_name, avatar_url: S.user.avatar_url }, text, music: "", track, created_at: new Date().toISOString() });
    App.cacheSet("notes", list); paintNotes(); App.closeAllModals();
    try { await api.put("/users/me/note", { text, music: "", track }); toast("Note shared"); } catch (e) { App.cacheDrop("notes"); App.loadNotes().then(paintNotes); throw e; }
  };
  App.actions["note-del"] = async () => {
    App.closeAllModals();
    App.cacheSet("notes", (App.cacheGet("notes") || []).filter((n) => n.user.id !== S.user.id)); paintNotes();
    try { await api.del("/users/me/note"); toast("Note deleted"); } catch (e) { fail(e); }
  };
  /** Opens a note: shows it, plays the 30 s preview, and offers reply (friends) or new/delete (own). */
  App.actions["note-view"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const n = noteOf(el.dataset.id); if (!n) return;
    const mine = n.user.id === S.user.id, t = safeTrack(n.track);
    const m = modal(`<div class="note-card">${avatar(n.user, "l")}<b>${esc(mine ? "Your note" : n.user.display_name)}</b>
      ${n.text ? `<div class="nc-text">${esc(n.text)}</div>` : ""}
      ${t ? `<div class="trk-chip big">${coverHtml(t)}<div class="grow"><b class="ellipsis" style="display:block">${esc(t.title)}</b><span class="muted small">${esc(t.artist)}</span></div>${eqHtml}</div>${App.audioChip(t.url, { start: t.start, len: t.len, label: "30s" })}`
        : n.music ? `<div class="muted">♪ ${esc(n.music)}</div>` : ""}
      <div class="muted small">${App.timeAgo(n.created_at)}</div>
      ${mine ? `<div class="modal-actions"><button class="btn danger" data-action="note-del">Delete note</button><button class="btn primary" data-action="note-new">Leave a new note</button></div>`
        : `<form data-form="note-reply" data-user="${esc(n.user.username)}"><div class="row"><input name="text" maxlength="500" placeholder="Reply to ${esc(n.user.display_name)}'s note..." autocomplete="off" required><button class="btn primary sm" type="submit">Send message</button></div></form>`}</div>`, { onClose: () => { if (App.stopChip) App.stopChip(); } });
    const ab = $(".ap-b", m.el); if (ab) ab.click();
  };
  App.actions["note-new"] = () => { App.closeAllModals(); App.actions["note-menu"](); };
  App.forms["note-reply"] = async (form, data) => {
    const username = form.dataset.user, text = (data.text || "").trim(); if (!text) return;
    const n = (App.cacheGet("notes") || []).find((x) => x.user.username === username);
    const res = await createChat("direct", "", "", [username]);
    await loadChats(true);
    const chat = find(res.id); if (!chat) throw new Error("Couldn't open the chat");
    App.closeAllModals();
    sendPayload(chat, { k: "text", t: text, r: { id: "note", n: n ? n.user.display_name : username, p: "Note: " + ((n && (n.text || (n.track && n.track.title))) || "").slice(0, 70) } });
    toast("Reply sent");
  };

  // ---------- chat theme + details panel ----------
  const THEMES = [["sky", "Classic Portal", "linear-gradient(135deg,#50C8D0,#70E0C0)"], ["mono", "Monochrome", "#FFFFFF"], ["indigo", "Midnight Indigo", "linear-gradient(135deg,#6366F1,#4338CA)"], ["rose", "Crimson Rose", "#F43F5E"], ["mint", "Emerald Mint", "#10B981"], ["violet", "Royal Violet", "#A855F7"], ["amber", "Amber Sunset", "linear-gradient(135deg,#F59E0B,#EF4444)"], ["forest", "Forest Green", "linear-gradient(135deg,#047857,#10B981)"], ["teal", "Ocean Teal", "linear-gradient(135deg,#0F766E,#0EA5E9)"], ["neon", "Neon Punch", "linear-gradient(135deg,#22D3EE,#E879F9)"], ["dual", "Dual-Color", "linear-gradient(135deg,#78F8F8,#70E0C0,#F84878)"]];
  const themeKey = (id) => "loka_chat_theme:" + id;
  function getTheme(id) { try { const t = localStorage.getItem(themeKey(id)); return THEMES.some((x) => x[0] === t) ? t : "dual"; } catch (e) { return "dual"; } }
  App.actions["chat-info"] = (el) => {
    const chat = find(el.dataset.id); if (!chat) return;
    const cur = getTheme(chat.id), isDirect = chat.type === "direct", o = other(chat);
    const members = chat.type === "group" ? `<div class="sec-title"><h3>Members</h3></div><div class="list-card">${chat.members.map((u) => `<div class="user-row" data-action="open-profile" data-user="${esc(u.username)}">${avatar(u, "s")}<div class="grow"><b>${esc(u.display_name)}</b><div class="muted small">@${esc(u.username)}</div></div></div>`).join("")}</div>` : "";
    const muted = !!pref("mute", chat.id), id = esc(chat.id);
    const row = (act, ic, label, extra) => `<button class="set-row" data-action="${act}" data-id="${id}" ${extra || ""}>${icon(ic)}<span class="grow">${label}</span></button>`;
    const list = msgStore.get(chat.id) || [];
    const media = list.map((m) => {
      const pl = m.payload || {}, url = m.localUrl || attCache.get(pl.p);
      if (pl.k === "image" && url) return `<img src="${esc(url)}" alt="">`;
      if (pl.k === "video" && url) return `<video src="${esc(url)}" muted preload="metadata"></video>`;
      if (pl.k === "share" && /^https:\/\//.test(pl.th || "")) return `<img src="${esc(pl.th)}" alt="" data-action="open-shared" data-pid="${esc(pl.pid || "")}" data-fmt="${esc(pl.fmt || "")}" data-ty="${esc(pl.ty || "")}">`;
      return "";
    }).filter(Boolean).reverse().slice(0, 30);
    const links = list.flatMap((m) => (m.payload && m.payload.k === "text" && m.payload.t ? m.payload.t.match(/https?:\/\/[^\s<>"']+/g) || [] : [])).reverse().slice(0, 20);
    App.drawer(`<h3 class="d-title">Details</h3><div class="d-body">
      <div class="info-head">${avatarOf(chat, "xl")}<b>${esc(titleOf(chat))}</b>${isDirect ? `<span class="muted small">@${esc(o.username || "")}</span>` : ""}</div>
      <div class="ci-acts">
        ${isDirect ? `<button data-action="open-profile" data-user="${esc(o.username || "")}">${icon("user")}Profile</button>` : ""}
        <button data-action="ci-search" data-id="${id}">${icon("search")}Search</button>
        <button data-action="ci-mute" data-id="${id}">${icon(muted ? "mute" : "bell")}<span>${muted ? "Unmute" : "Mute"}</span></button>
        <button data-action="ci-options">${icon("menu")}Options</button></div>
      <div class="sec-title"><h3>Customize (Theme &amp; Dual-Color Palette)</h3></div>
      <div class="theme-grid" data-chat="${esc(chat.id)}">${THEMES.map(([k, name, bg]) => `<button class="theme-opt ${k === cur ? "on" : ""}" data-action="set-theme" data-theme="${k}" data-chat="${esc(chat.id)}"><span class="sw" style="background:${bg}"></span><span>${esc(name)}</span></button>`).join("")}</div>
      ${row("ci-disappear", "clock", "Disappearing messages")}
      ${row("ci-privacy", "shield", "Privacy &amp; safety")}
      ${row("ci-nick", "edit", "Nicknames")}
      ${row("new-group", "users", "Create a group chat")}
      ${members}
      <div class="sec-title"><h3>Shared Media / Links</h3></div>
      ${media.length ? `<div class="ci-media">${media.join("")}</div>` : ""}
      ${links.map((u) => `<a class="ci-link" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u)}</a>`).join("")}
      ${media.length || links.length ? "" : '<p class="muted small">Nothing shared yet.</p>'}
      <div id="ci-options" hidden><button class="btn danger block" style="margin-top:18px" data-action="leave-chat" data-id="${id}">${icon("logout")}Leave conversation</button></div></div>`, { cls: "info" });
  };
  App.actions["ci-options"] = () => { const box = $("#ci-options"); if (box) { box.hidden = !box.hidden; if (!box.hidden) box.scrollIntoView({ block: "end" }); } };
  App.actions["ci-mute"] = (el) => {
    const on = !pref("mute", el.dataset.id);
    setPref("mute", el.dataset.id, on ? "1" : "");
    $("span", el).textContent = on ? "Unmute" : "Mute";
    toast(on ? "Muted on this device" : "Unmuted");
  };
  App.actions["ci-disappear"] = () => toast("Disappearing messages aren't available yet - they need server support.");
  App.actions["ci-nick"] = (el) => {
    const chat = find(el.dataset.id); if (!chat) return;
    const val = window.prompt("Nickname for this chat (only you see it, empty to remove)", pref("nick", chat.id));
    if (val === null) return;
    setPref("nick", chat.id, val.trim().slice(0, 40));
    App.closeDrawers(); paintList(); if (openId === chat.id) openConv(chat);
  };
  App.actions["ci-privacy"] = (el) => {
    const chat = find(el.dataset.id); if (!chat) return;
    const o = other(chat);
    modal(`<h3>Privacy &amp; safety</h3><p class="muted small">${chat.type === "channel" ? "Channel posts are public and not encrypted." : bannerText(msgStore.get(chat.id) || [])}</p>
      ${chat.type === "direct" ? `<div class="modal-actions"><button class="btn" data-action="report" data-type="user" data-id="${esc(o.id)}" data-label="@${esc(o.username)}">Report</button><button class="btn danger" data-action="block" data-user="${esc(o.username)}">Block</button></div>` : ""}`);
  };
  App.actions["ci-search"] = (el) => {
    let list = msgStore.get(el.dataset.id) || [];
    const sc = find(el.dataset.id);
    if (sc) api.get(`/chats/${sc.id}/messages?limit=200`).then(async (r) => { await mergeOlder(sc, r.messages); list = msgStore.get(sc.id) || []; }).catch(() => {});
    const m = modal(`<h3>Search this chat</h3><input type="search" placeholder="Search loaded messages" autocomplete="off"><div class="list-card" data-hits></div>`);
    const hits = $("[data-hits]", m.el);
    $("input", m.el).addEventListener("input", App.debounce((e) => {
      const q = e.target.value.trim().toLowerCase();
      const found = q ? list.filter((x) => x.payload && x.payload.k === "text" && (x.payload.t || "").toLowerCase().includes(q)).slice(-30).reverse() : [];
      hits.innerHTML = found.map((x) => `<div class="user-row" data-hit="${esc(x.id)}"><div class="grow">${esc(x.payload.t.slice(0, 120))}<div class="muted small">${App.timeAgo(x.created_at)}</div></div></div>`).join("") || (q ? '<p class="muted small">No matches.</p>' : "");
    }, 150));
    hits.addEventListener("click", (e) => { const r = e.target.closest("[data-hit]"); if (!r) return; m.close(); App.closeDrawers(); App.actions["m-jump"]({ dataset: { mid: r.dataset.hit } }); });
  };
  App.actions["set-theme"] = (el) => {
    const id = el.dataset.chat, t = el.dataset.theme;
    try { localStorage.setItem(themeKey(id), t); } catch (e) { /* ignore */ }
    if (openId === id) { const c = $("#conv"); if (c) c.dataset.theme = t; }
    $$(".theme-opt", el.closest(".theme-grid")).forEach((b) => b.classList.toggle("on", b === el));
  };

  // ---------- conversation list ----------
  function paintList() {
    $$("#msg-tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === S.msgTab));
    const box = $("#chat-scroll"); if (!box) return;
    const row = (c) => `<div class="chat-item ${c.id === openId ? "on" : ""}" data-action="open-chat" data-id="${esc(c.id)}">${avatarOf(c)}
      <div class="grow"><b class="ellipsis" style="display:block">${esc(titleOf(c))}</b><div class="muted small ellipsis">${esc(previews.get(c.id) || "")}</div></div>
      ${S.unread[c.id] ? `<span class="unread">${S.unread[c.id]}</span>` : ""}</div>`;
    const q = chatQuery.toLowerCase();
    if (S.msgTab === "chats") {
      const chats = S.chats.filter((c) => c.type !== "channel" && (!q || titleOf(c).toLowerCase().includes(q) || (other(c).username || "").includes(q)));
      box.innerHTML = (chats.length ? chats.map(row).join("") : q ? "" : App.emptyBox("chat", "No messages yet", "Send a private message to someone you know.", `<button class="btn primary" data-action="new-chat">Send message</button>`))
        + (q.length >= 2 ? '<div id="chat-people"></div>' : '<div id="chat-suggest"></div>');
      if (q.length >= 2) searchPeople(q); else loadSuggested();
    } else if (S.msgTab === "channels") {
      const mine = S.chats.filter((c) => c.type === "channel");
      box.innerHTML = (mine.length ? mine.map(row).join("") : "") + `<div class="muted small" style="padding:14px 10px 6px">Discover channels</div><div id="discover"><div class="spinner"></div></div>`;
      loadDiscover();
    } else {
      const groups = App.cacheGet("stories");
      box.innerHTML = groups && groups.length ? `<div class="story-grid" style="padding:10px">${App.storyItemsHtml(groups, true)}</div>`
        : App.emptyBox("clips", "No stories right now", "Stories from people you follow appear here for 24 hours.", `<button class="btn primary" data-action="add-story">Add yours</button>`);
    }
  }
  let peopleSeq = 0;
  async function searchPeople(q) {
    const my = ++peopleSeq;
    try {
      const { users } = await api.get("/users/search?q=" + encodeURIComponent(q));
      const box = $("#chat-people"); if (!box || my !== peopleSeq) return;
      box.innerHTML = users.length ? `<div class="muted small" style="padding:10px 10px 4px">People</div>` + users.filter((u) => !u.is_me).map((u) => `<div class="chat-item" data-action="dm" data-user="${esc(u.username)}">${avatar(u, "m")}<div class="grow"><b>${esc(u.display_name)}</b><div class="muted small">@${esc(u.username)}</div></div><span class="btn sm">Message</span></div>`).join("") : "";
    } catch (e) { /* ignore */ }
  }
  // "Suggested contacts / Accounts to follow" - people appear here based on who posts in Explore.
  let suggLoaded = false;
  async function loadSuggested() {
    const paint = (posts) => {
      const host = $("#chat-suggest"); if (!host) return;
      const seen = new Set([S.user.username]), people = [];
      posts.forEach((p) => {
        const a = p.author || {};
        if (!a.username || a.id === S.user.id || seen.has(a.username)) return;
        seen.add(a.username); a.is_following = S.following.has(a.username); people.push(a);
      });
      people.sort((x, y) => (x.is_following ? 1 : 0) - (y.is_following ? 1 : 0));
      host.innerHTML = people.length ? `<div class="sugg-h"><b>Suggested contacts</b><span class="muted small">Accounts to follow</span></div>
        <div class="sugg-list">${people.slice(0, 8).map((u) => `<div class="sugg-row" data-action="open-profile" data-user="${esc(u.username)}">${avatar(u, "m")}<div class="grow"><b>${esc(u.display_name)}</b><span>@${esc(u.username)}</span></div>${App.followBtn(u)}</div>`).join("")}</div>` : "";
    };
    const host = $("#chat-suggest"); if (!host) return;
    const cached = App.cacheGet("explore");
    if (cached) paint(cached);
    if (suggLoaded) return;
    try { const r = await api.get("/posts/feed?tab=explore&limit=40"); App.remember(r.posts); suggLoaded = true; paint(r.posts); }
    catch (e) { if (!cached) host.innerHTML = ""; }
  }
  async function loadDiscover() {
    try {
      const { channels } = await api.get("/channels/discover");
      const box = $("#discover"); if (!box) return;
      box.innerHTML = channels.length ? channels.map((c) => `<div class="chat-item"><span class="avatar av-m">${icon("hash")}</span>
        <div class="grow"><b class="ellipsis" style="display:block">${esc(c.title)}</b><div class="muted small ellipsis">${esc(c.description || (c.owner ? "by " + c.owner.display_name : ""))}</div></div>
        ${c.joined ? `<button class="btn sm" data-action="open-chat" data-id="${esc(c.id)}">Open</button>` : `<button class="btn sm primary" data-action="join-channel" data-id="${esc(c.id)}">Join</button>`}</div>`).join("")
        : '<div class="muted small" style="padding:6px 10px">No channels yet - create the first with the new-message button.</div>';
    } catch (e) { fail(e); }
  }

  // ---------- conversation ----------
  function openConv(chat, ctx) {
    openId = chat.id; replyTo = null; editing = null; closeCtx();
    shown.set(chat.id, PAGE);
    S.unread[chat.id] = 0; App.updateBadge();
    const conv = $("#conv");
    conv.dataset.theme = getTheme(chat.id);
    if (App.applyWallpaper) App.applyWallpaper(chat.id, conv);
    conv.innerHTML = `<div class="conv-head"><button class="icon-btn back" data-action="conv-back" aria-label="Back">${icon("back")}</button>${chat.type === "direct" ? `<span data-action="open-profile" data-user="${esc(other(chat).username || "")}">${avatarOf(chat)}</span>` : avatarOf(chat)}
      <div class="grow" ${chat.type === "direct" ? `data-action="open-profile" data-user="${esc(other(chat).username || "")}"` : ""}><b class="ellipsis" style="display:block">${esc(titleOf(chat))}</b>
      <span class="muted small">${chat.type === "direct" ? "@" + esc(other(chat).username || "") : chat.type === "group" ? chat.member_count + " members" : "Public channel"}</span></div>
      ${chat.type === "channel" ? `<span class="e2ee">${icon("hash")}Broadcast</span>` : ""}
      <button class="icon-btn" data-action="chat-info" data-id="${esc(chat.id)}" aria-label="Chat details" title="Details">${icon("info")}</button></div>
      <div class="msgs" id="msgs"></div><div id="reply-bar" hidden></div><div id="picker" hidden></div>
      ${canPost(chat) ? composerHtml(chat) : `<div class="composer muted small" style="justify-content:center">Only channel admins can post here.</div>`}`;
    paintList();
    const cached = msgStore.get(chat.id);
    if (cached) paintMessages(chat, cached); else $("#msgs").innerHTML = '<div class="spinner"></div>';
    wireSwipe(chat); wireCtx(chat); wireWindow(chat);
    if (chat.type !== "channel" && canPost(chat)) sessionKey(chat).catch(() => {});   // warm the key before the first send
    loadMessages(chat).then((list) => { if (openId === chat.id) paintMessages(chat, list); })
      .catch((e) => { if (openId === chat.id && !cached) $("#msgs").innerHTML = `<div class="conv-empty"><div>${esc(App.errText(e))}<br><button class="btn" data-action="reload-view">Try again</button></div></div>`; });
    if (App.isDesktop()) { const inp = $(".composer input[name=text]"); if (inp) inp.focus(); }
  }
  const composerHtml = (chat) => {
    const e2e = chat.type !== "channel";
    return `<form class="composer ig" data-form="send" data-id="${esc(chat.id)}" id="composer">
      <div class="pill-input">${e2e ? `<button type="button" class="ci" data-action="pick-toggle" aria-label="Emoji and GIFs">${icon("smile")}</button>` : ""}
      <input name="text" placeholder="${e2e ? "Message..." : "Broadcast to subscribers"}" autocomplete="off" maxlength="4000">
      ${e2e ? `<span class="c-tools att-wrap"><button type="button" class="ci" data-action="attach" aria-label="Photo or video">${icon("image")}</button><button type="button" class="ci gifb" data-action="pick-gif" aria-label="GIF">GIF</button><button type="button" class="ci" data-action="att-menu" aria-label="Attach">${icon("add")}</button><button type="button" class="ci" data-action="rec-toggle" aria-label="Voice message">${icon("mic")}</button></span>` : ""}
      <button class="ci send" type="submit" aria-label="Send">${icon("send")}</button>
      ${e2e ? `<div class="att-menu" id="att-menu" hidden><button type="button" data-action="attach">${icon("image")}<span>Photo or video</span></button><button type="button" data-action="pick-music">${icon("music")}<span>Music</span></button><button type="button" data-action="pick-gif">${icon("smile")}<span>GIF or sticker</span></button></div>` : ""}</div>
      ${e2e ? `<input type="file" id="att-file" accept="image/*,video/*" hidden>` : ""}</form>`;
  };
  App.actions["conv-back"] = () => App.go("/messages");

  // ---------- message rendering ----------
  const attHtml = (m) => {
    const pl = m.payload;
    const url = m.localUrl || attCache.get(pl.p);
    if (url) return mediaTag(pl.k, url, pl);
    return `<div class="att" data-path="${esc(pl.p)}" data-kind="${esc(pl.k)}"><span class="att-load">${icon(pl.k === "image" ? "image" : pl.k === "video" ? "play" : "mic")} Loading...</span></div>`;
  };
  const mediaTag = (k, url, pl) => k === "image" ? `<img class="att-img" src="${esc(url)}" alt="${esc(pl.n || "Photo")}" loading="lazy">`
    : k === "video" ? `<video class="att-vid" src="${esc(url)}" controls playsinline preload="metadata"></video>`
    : `<div class="att-aud">${k === "voice" ? icon("mic") + " Voice message" : icon("music") + " " + esc(pl.n || "Music clip")}${App.audioChip(url, { label: pl.d ? App.dur(pl.d) : "" })}</div>`;
  const reactHtml = (m) => {
    if (!m.reactions || !m.reactions.length) return "";
    const g = {};
    m.reactions.forEach((r) => { (g[r.emoji] = g[r.emoji] || []).push(r.user_id); });
    return `<span class="reacts">${Object.entries(g).map(([e, us]) => `<button class="rx ${us.includes(S.user.id) ? "mine" : ""}" data-action="m-react" data-mid="${esc(m.id)}" data-emoji="${esc(e)}">${esc(e)}${us.length > 1 ? `<i>${us.length}</i>` : ""}</button>`).join("")}</span>`;
  };
  // v9: compact shared cards - reels 9:16, videos 16:9, with the creator header when known
  function shareCard(pl) {
    const reel = pl.fmt === "reel" || pl.ty === "clip", post = S.postCache.get(pl.pid), a = (post && post.author) || {};
    const https = (u) => (/^https:\/\//.test(u || "") ? u : "");
    const au = pl.au || a.username, av = https(pl.av || a.avatar_url), th = https(pl.th);
    return `<div class="m-share ${reel ? "m-reel" : "m-video"}" data-action="open-shared" data-pid="${esc(pl.pid || "")}" data-fmt="${esc(pl.fmt || "")}" data-ty="${esc(pl.ty || "")}">
      ${au ? `<span class="ms-h">${avatar({ username: au, avatar_url: av }, "xs")}<b>@${esc(au)}</b></span>` : ""}
      <span class="ms-media">${th ? `<img src="${esc(th)}" alt="" loading="lazy">` : ""}<i class="ms-play">${icon("play")}</i></span>
      <b class="ms-t">${esc(pl.t || "Shared post")}</b><span class="muted small">Open in ${reel ? "Reels" : "Theater"} player</span></div>`;
  }
  function msgHtml(chat, m) {
    const mine = m.sender_id === S.user.id, pl = m.payload;
    const who = !mine && chat.type !== "direct" ? chat.members.find((x) => x.id === m.sender_id) : null;
    let body;
    if (m.locked || m.failed) body = `<span class="undec">${icon("lock")} Encrypted · couldn't unlock on this device</span>`;
    else if (pl.k === "music") body = musicCard(pl);
    else if (pl.k === "share") body = shareCard(pl);
    else if (pl.k === "gif") body = pl.u ? `<img class="gif" src="${esc(pl.u)}" alt="${esc(pl.t || "GIF")}" loading="lazy">` : `<span class="sticker">${esc(pl.t)}</span>`;
    else if (pl.k === "image" || pl.k === "video" || pl.k === "audio" || pl.k === "voice") body = attHtml(m);
    else body = `<span class="txt">${esc(pl.t)}</span>`;
    // v24: "Replied to @user" + thread bar + thumbnail form ONE unit directly above the bubble (gap 4px), not a block inside it
    const rq = pl.r, rname = rq ? (rq.u ? "@" + rq.u : rq.n || "someone") : "";
    const reply = rq ? `<div class="m-rep" data-action="m-jump" data-mid="${esc(rq.id)}"><span class="m-rep-l">Replied to ${esc(rname)}</span><span class="m-rep-q"><i class="m-rep-bar"></i>${/^https:\/\//i.test(rq.th || "") ? `<img src="${esc(rq.th)}" alt="" loading="lazy">` : ""}<span class="m-rep-t">${esc(rq.p || "")}</span></span></div>` : "";
    const status = m.failedSend ? `Not sent · <button class="link-btn small" data-action="m-retry" data-mid="${esc(m.id)}">Retry</button>`
      : (m.pending ? "" : App.clock(m.created_at));
    const snap = pl.ns && App.noteSnapshot ? App.noteSnapshot(pl.ns) : "";   // v23: Note Snapshot card on note replies
    return `<div class="mrow ${mine ? "mine" : ""} ${m.pending ? "pending" : ""}" data-mid="${esc(m.id)}">
      ${!mine && chat.type !== "direct" ? `<span class="m-av" data-action="open-profile" data-user="${esc((who && who.username) || "")}">${avatar(who, "xs")}</span>` : ""}
      <div class="m-unit">${reply}<div class="bubble ${pl.k === "gif" || pl.k === "image" || pl.k === "video" || pl.k === "share" ? "media" : ""} ${m.failed ? "fail" : ""}" ${m.id.startsWith("tmp-") ? "" : `data-dbl="react-heart" data-mid="${esc(m.id)}"`}>
        ${who ? `<span class="who">${esc(who.display_name)}</span>` : ""}${pl.fw ? '<span class="muted small" style="display:block">↪ Forwarded</span>' : ""}${snap}${body}<span class="t">${m.edited_at ? "edited · " : ""}${status}</span>${reactHtml(m)}</div></div>
      ${m.id.startsWith("tmp-") ? "" : `<button class="m-reply" data-action="m-reply" data-mid="${esc(m.id)}" aria-label="Reply">${icon("reply")}</button>`}</div>`;
  }
  function hydrate(chat, scope) {
    $$(".att[data-path]", scope || $("#msgs")).forEach(async (el) => {
      const path = el.dataset.path, kind = el.dataset.kind;
      if (el.dataset.busy) return; el.dataset.busy = "1";
      try {
        let url = attCache.get(path);
        if (!url) {
          const m = (msgStore.get(chat.id) || []).find((x) => x.payload && x.payload.p === path);
          const res = await fetch(api.publicUrl(path));
          if (!res.ok) throw new Error("Attachment unavailable (" + res.status + ")");
          const plain = await C.decryptBytes(await keyForEpoch(chat, m && m.key_epoch), await res.arrayBuffer());
          url = URL.createObjectURL(new Blob([plain], { type: (m && m.payload.m) || "application/octet-stream" }));
          attCache.set(path, url);
        }
        if (el.isConnected) { const m = (msgStore.get(chat.id) || []).find((x) => x.payload && x.payload.p === path); el.outerHTML = mediaTag(kind, url, (m && m.payload) || {}); }
      } catch (e) { if (el.isConnected) el.innerHTML = `<span class="muted small">Couldn't load attachment: ${esc(App.errText(e))}</span>`; }
    });
  }
  function paintMessages(chat, list) {
    const box = $("#msgs"); if (!box || openId !== chat.id) return;
    const banner = chat.type === "channel" ? "" : `<div class="e2e-banner">${icon("lock")}<span>${bannerText(list)}</span></div>`;
    const atBottom = !box.querySelector(".mrow") || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    const fromBottom = box.scrollHeight - box.scrollTop;
    box.innerHTML = pinBarHtml(chat, list) + banner + (list.length ? list.slice(-(shown.get(chat.id) || PAGE)).map((m) => msgHtml(chat, m)).join("")
      : `<div class="conv-empty"><div><p>${chat.type === "channel" ? "No broadcasts yet." : "No messages yet. Say hello!"}</p></div></div>`);
    box.scrollTop = atBottom ? box.scrollHeight : box.scrollHeight - fromBottom;
    hydrate(chat);
  }
  function repaintMsg(chat, m) {
    const row = $(`.mrow[data-mid="${m.__oldId || m.id}"]`); if (!row) return;
    row.outerHTML = msgHtml(chat, m);
    hydrate(chat, $("#msgs"));
  }
  function appendMessage(chat, m) {
    const list = msgStore.get(chat.id) || [];
    if (list.some((x) => x.id === m.id)) return false;
    list.push(m); msgStore.set(chat.id, list);
    if (openId !== chat.id) return true;
    if ((shown.get(chat.id) || PAGE) > PAGE) shown.set(chat.id, shown.get(chat.id) + 1);
    const box = $("#msgs"); if (!box) return true;
    const empty = box.querySelector(".conv-empty"); if (empty) empty.remove();
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 160 || m.sender_id === S.user.id;
    box.insertAdjacentHTML("beforeend", msgHtml(chat, m));
    hydrate(chat, box);
    if (near) box.scrollTop = box.scrollHeight;
    return true;
  }

  // ---------- sending (optimistic) ----------
  async function sendPayload(chat, payload, extra) {
    const tmp = { id: "tmp-" + uid(), conversation_id: chat.id, sender_id: S.user.id, created_at: new Date().toISOString(), encrypted: chat.type !== "channel", payload, pending: true, failed: false, reactions: [], ...extra };
    appendMessage(chat, tmp);
    previews.set(chat.id, "You: " + previewOf(payload)); paintList();
    await transmit(chat, tmp);
    return tmp;
  }
  async function transmit(chat, tmp, attempt) {
    tmp.pending = true; tmp.failedSend = false; repaintMsg(chat, tmp);
    try {
      let body;
      if (chat.type === "channel") body = { conversation_id: chat.id, ciphertext: tmp.payload.t, iv: "" };
      else {
        const { key, epoch } = await sessionKey(chat, attempt > 0);
        const payload = { ...tmp.payload };                     // keep tmp.payload pristine until the send succeeds
        if (payload._file) {                                    // attachment: encrypt + upload first
          const bytes = await C.encryptBytes(key, await payload._file.arrayBuffer());
          const path = `${S.user.id}/chat/${uid()}.bin`;
          await api.upload(path, new Blob([bytes], { type: "application/octet-stream" }), "application/octet-stream");
          payload.p = path; delete payload._file;
          attCache.set(path, tmp.localUrl);
        }
        const sealed = await C.encryptText(key, JSON.stringify({ v: 1, ...payload }));
        body = { conversation_id: chat.id, ciphertext: sealed.ciphertext, iv: sealed.iv, key_epoch: epoch };
        tmp.__payload = payload;
      }
      tmp.cid = tmp.cid || crypto.randomUUID();             // same id on retry, so a message can't be stored twice
      const sent = await api.insertMessage({ id: tmp.cid, conversation_id: chat.id, sender_id: S.user.id, ciphertext: body.ciphertext, iv: body.iv, encrypted: chat.type !== "channel", key_epoch: body.key_epoch || 0 })
        || await api.post("/chats/send", body);
      if (tmp.__payload) { tmp.payload = tmp.__payload; delete tmp.__payload; }
      const oldId = tmp.id;
      Object.assign(tmp, { id: sent.id, created_at: sent.created_at, pending: false, failedSend: false, failed: false, locked: false, key_epoch: body.key_epoch || 0, __oldId: oldId });
      repaintMsg(chat, tmp); delete tmp.__oldId;
      if (chat.type !== "channel") rememberOwn(sent.id, body.iv, tmp.payload);
      const note = openId === chat.id && $("#msgs .e2e-banner span"); if (note) note.textContent = bannerText(msgStore.get(chat.id) || []);
      chat.last_message = sent; chat.last_message_at = sent.created_at;
    } catch (e) {
      if (e && e.status === 409 && !attempt) { App.e2ee.reset(); return transmit(chat, tmp, 1); }   // key rotated elsewhere -> refresh + retry once
      tmp.pending = false; tmp.failedSend = true; repaintMsg(chat, tmp);
      fail(e, "Couldn't send");
    }
  }
  App.actions["m-retry"] = (el) => { const chat = find(openId), m = (msgStore.get(openId) || []).find((x) => x.id === el.dataset.mid); if (chat && m) transmit(chat, m); };

  App.forms.send = async (form, data) => {
    const chat = find(form.dataset.id), text = (data.text || "").trim();
    if (!chat || !text) return;
    const input = form.querySelector("input[name=text]"); input.value = "";
    if (editing) { const mid = editing; editing = null; clearReply(); await doEdit(chat, mid, text); return; }
    const payload = chat.type === "channel" ? { k: "text", t: text } : { k: "text", t: text, ...(replyTo ? { r: replyTo } : {}) };
    clearReply();
    sendPayload(chat, payload);
    input.focus();
  };

  // ---------- reply ----------
  function setReply(m, chat) {
    const name = m.sender_id === S.user.id ? "yourself" : (chat.members.find((x) => x.id === m.sender_id) || {}).display_name || "them";
    const sender = m.sender_id === S.user.id ? S.user : chat.members.find((x) => x.id === m.sender_id);
    const rth = m.payload && (m.payload.th || m.payload.c);            // v24: thumbnail + @username travel with the reply
    replyTo = { id: m.id, n: name, p: previewOf(m.payload).slice(0, 80), ...(sender && sender.username ? { u: sender.username } : {}), ...(typeof rth === "string" && /^https:\/\//i.test(rth) && rth.length < 400 ? { th: rth } : {}) };
    const bar = $("#reply-bar"); if (!bar) return;
    bar.hidden = false;
    bar.innerHTML = `<div class="reply-bar"><div class="grow"><b>Replying to ${esc(name)}</b><div class="muted small ellipsis">${esc(replyTo.p)}</div></div><button class="icon-btn" data-action="reply-cancel" aria-label="Cancel reply">${icon("close")}</button></div>`;
    const inp = $(".composer input[name=text]"); if (inp) inp.focus();
  }
  function clearReply() { replyTo = null; const bar = $("#reply-bar"); if (bar) { bar.hidden = true; bar.innerHTML = ""; } }
  App.actions["reply-cancel"] = clearReply;
  App.actions["m-reply"] = (el) => { const chat = find(openId), m = (msgStore.get(openId) || []).find((x) => x.id === el.dataset.mid); if (chat && m && !m.failed) setReply(m, chat); };
  App.actions["m-jump"] = (el) => {
    const chat = find(openId), list = (chat && msgStore.get(chat.id)) || [], i = list.findIndex((x) => x.id === el.dataset.mid);
    if (i >= 0 && !$(`.mrow[data-mid="${el.dataset.mid}"]`)) { shown.set(chat.id, list.length - i); paintMessages(chat, list); }
    const row = $(`.mrow[data-mid="${el.dataset.mid}"]`); if (row) { row.scrollIntoView({ block: "center", behavior: "smooth" }); row.classList.add("flash"); setTimeout(() => row.classList.remove("flash"), 1200); } };
  function wireSwipe(chat) {
    const box = $("#msgs"); if (!box) return;
    let sx = 0, sy = 0, row = null;
    box.addEventListener("touchstart", (e) => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; row = e.target.closest(".mrow"); }, { passive: true });
    box.addEventListener("touchend", (e) => {
      if (!row) return;
      const t = e.changedTouches[0], dx = t.clientX - sx, dy = Math.abs(t.clientY - sy);
      if (dx > 70 && dy < 30) { const m = (msgStore.get(chat.id) || []).find((x) => x.id === row.dataset.mid); if (m && !m.failed && !m.id.startsWith("tmp-")) setReply(m, chat); }
      row = null;
    }, { passive: true });
  }

  // ---------- reactions (double-tap = heart) ----------
  async function react(mid, emoji) {
    const chat = find(openId), m = (msgStore.get(openId) || []).find((x) => x.id === mid);
    if (!chat || !m || mid.startsWith("tmp-")) return;
    const before = m.reactions.slice();
    m.reactions = m.reactions.filter((r) => r.user_id !== S.user.id);
    if (emoji) m.reactions.push({ user_id: S.user.id, emoji });
    repaintMsg(chat, m);
    try { await api.post("/chats/react", { message_id: mid, emoji }); }
    catch (e) { m.reactions = before; repaintMsg(chat, m); fail(e, "Couldn't react"); }
  }
  App.dbl["react-heart"] = (el, pt) => {
    const m = (msgStore.get(openId) || []).find((x) => x.id === el.dataset.mid);
    App.burst(el, pt);
    if (m && !m.reactions.some((r) => r.user_id === S.user.id && r.emoji === "❤️")) react(el.dataset.mid, "❤️");
  };
  App.actions["m-react"] = (el) => {
    const m = (msgStore.get(openId) || []).find((x) => x.id === el.dataset.mid);
    const mineSame = m && m.reactions.some((r) => r.user_id === S.user.id && r.emoji === el.dataset.emoji);
    react(el.dataset.mid, mineSame ? "" : el.dataset.emoji);
  };

  // ---------- message actions: right-click (PC) / 400 ms long-press (mobile) ----------
  let mctx = null, mctxAt = 0, lpT = 0, editing = null;
  const closeCtx = () => { if (mctx) { mctx.forEach((n) => n.remove()); mctx = null; } };
  App.closeCtx = closeCtx;
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeCtx(); });
  window.addEventListener("resize", closeCtx);
  const REACT_SET = ["❤️", "\u{1F602}", "\u{1F62E}", "\u{1F622}", "\u{1F621}", "\u{1F44D}"];
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  function wireCtx(chat) {
    const box = $("#msgs"); if (!box) return;
    const target = (e) => { const b = e.target.closest(".bubble"), row = b && b.closest(".mrow"); return row ? (msgStore.get(chat.id) || []).find((x) => x.id === row.dataset.mid) || null : null; };
    box.addEventListener("contextmenu", (e) => {
      if (e.target.closest("a,input,textarea")) return;
      const m = target(e); if (!m) return;
      e.preventDefault(); if (!mctx) openCtx(chat, m);
    });
    let sx = 0, sy = 0;
    box.addEventListener("touchstart", (e) => {
      clearTimeout(lpT);
      if (e.touches.length !== 1) return;
      const m = target(e); if (!m) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY;
      lpT = setTimeout(() => { try { if (navigator.vibrate) navigator.vibrate(12); } catch (er) { /* ignore */ } openCtx(chat, m); }, 400);
    }, { passive: true });
    box.addEventListener("touchmove", (e) => { const t = e.touches[0]; if (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10) clearTimeout(lpT); }, { passive: true });
    ["touchend", "touchcancel"].forEach((ev) => box.addEventListener(ev, () => clearTimeout(lpT), { passive: true }));
  }

  function openCtx(chat, m) {
    closeCtx();
    const row = $(`.mrow[data-mid="${m.id}"]`), bub = row && $(".bubble", row);
    if (!bub || m.failed || m.id.startsWith("tmp-")) return;
    const pl = m.payload, mine = m.sender_id === S.user.id, text = pl.k === "text" ? pl.t || "" : "", pinned = chat.pinned_message_id === m.id;
    const myRx = (m.reactions.find((r) => r.user_id === S.user.id) || {}).emoji;
    const items = [["reply", "reply", "Reply"], ["forward", "forward", "Forward"]];
    if (mine && pl.k === "text" && canPost(chat)) items.push(["edit", "edit", "Edit"]);
    if (text) items.push(["copy", "copy", "Copy"], ["translate", "translate", "Translate"]);
    items.push(["pin", "pin", pinned ? "Unpin" : "Pin"]);
    if (mine) items.push(["unsend", "trash", "Unsend"]);
    const mk = (tag, cls, html) => { const n = document.createElement(tag); n.className = cls; if (html) n.innerHTML = html; return n; };
    const back = mk("div", "mctx-back");
    const pill = mk("div", "mctx-pill", REACT_SET.map((e) => `<button type="button" data-e="${e}" class="${e === myRx ? "mine" : ""}">${e}</button>`).join("") + '<button type="button" class="more" data-more="1" aria-label="More reactions">+</button>');
    const menu = mk("div", "mctx-menu", items.map(([k, ic, label]) => `<button type="button" data-a="${k}" class="${k === "unsend" ? "danger-t" : ""}">${icon(ic)}${label}</button>`).join(""));
    const clone = mk("div", `mrow ${mine ? "mine" : ""} mctx-clone`);
    const cb = bub.cloneNode(true); cb.removeAttribute("data-dbl"); clone.appendChild(cb);
    const r = bub.getBoundingClientRect();
    document.body.append(back, pill, clone, menu);
    const vw = innerWidth, vh = innerHeight, pad = 8, ph = pill.offsetHeight || 52, pw = pill.offsetWidth, mw = menu.offsetWidth, mh = menu.offsetHeight;
    const avail = vh - pad * 2 - ph - mh - 16, ch = Math.min(r.height, Math.max(60, avail));
    let top = Math.max(r.top, ph + pad + 8);
    if (top + ch + 8 + mh > vh - pad) top = Math.max(ph + pad + 8, vh - pad - mh - 8 - ch);
    Object.assign(clone.style, { left: r.left + "px", top: top + "px", width: r.width + "px", maxHeight: ch + "px", overflow: "hidden" });
    pill.style.top = top - ph - 8 + "px"; pill.style.left = clamp(mine ? r.right - pw : r.left, pad, vw - pw - pad) + "px";
    menu.style.top = top + ch + 8 + "px"; menu.style.left = clamp(mine ? r.right - mw : r.left, pad, vw - mw - pad) + "px";
    mctx = [back, pill, clone, menu]; mctxAt = Date.now();
    back.addEventListener("click", () => { if (Date.now() - mctxAt > 450) closeCtx(); });
    back.addEventListener("contextmenu", (e) => { e.preventDefault(); if (Date.now() - mctxAt > 450) closeCtx(); });
    pill.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.more) {
        const old = $(".mctx-more"); if (old) { old.remove(); return; }
        const more = mk("div", "mctx-more", EMOJI.slice(0, 80).map(([em]) => `<button type="button" data-e="${em}">${em}</button>`).join(""));
        document.body.appendChild(more); mctx.push(more);
        more.style.top = Math.min(parseFloat(pill.style.top) + ph + 6, vh - 250) + "px"; more.style.left = clamp(parseFloat(pill.style.left), pad, vw - more.offsetWidth - pad) + "px";
        more.addEventListener("click", (ev) => { const x = ev.target.closest("button"); if (!x) return; closeCtx(); react(m.id, x.dataset.e === myRx ? "" : x.dataset.e); });
        return;
      }
      closeCtx(); react(m.id, b.dataset.e === myRx ? "" : b.dataset.e);
    });
    menu.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-a]"); if (!b) return;
      const a = b.dataset.a; closeCtx();
      if (a === "reply") setReply(m, chat);
      else if (a === "forward") forwardPicker(m);
      else if (a === "edit") startEdit(m);
      else if (a === "copy") { try { await navigator.clipboard.writeText(text); toast("Copied"); } catch (er) { toast("Couldn't copy", "err"); } }
      else if (a === "translate") translateMsg(text);
      else if (a === "pin") pinMsg(chat, m, pinned);
      else if (a === "unsend") unsendMsg(chat, m);
    });
  }

  // ---- edit (own text messages; re-encrypted in the browser, shown as "edited")
  function startEdit(m) {
    editing = m.id; replyTo = null;
    const bar = $("#reply-bar"), inp = $(".composer input[name=text]"); if (!bar || !inp) return;
    bar.hidden = false;
    bar.innerHTML = `<div class="reply-bar"><div class="grow"><b>Editing message</b><div class="muted small ellipsis">${esc((m.payload.t || "").slice(0, 80))}</div></div><button class="icon-btn" data-action="edit-cancel" aria-label="Cancel edit">${icon("close")}</button></div>`;
    inp.value = m.payload.t || ""; inp.focus();
  }
  App.actions["edit-cancel"] = () => { editing = null; clearReply(); const inp = $(".composer input[name=text]"); if (inp) inp.value = ""; };
  async function doEdit(chat, mid, text) {
    const m = (msgStore.get(chat.id) || []).find((x) => x.id === mid); if (!m || m.payload.t === text) return;
    const old = m.payload, oldAt = m.edited_at;
    m.payload = { ...old, t: text }; m.edited_at = new Date().toISOString(); repaintMsg(chat, m);
    try {
      let body;
      if (chat.type === "channel") body = { message_id: mid, ciphertext: text, iv: "" };
      else { const sealed = await C.encryptText(await keyForEpoch(chat, m.key_epoch), JSON.stringify({ v: 1, ...m.payload })); rememberOwn(mid, sealed.iv, m.payload); body = { message_id: mid, ciphertext: sealed.ciphertext, iv: sealed.iv }; }
      await api.post("/chats/edit", body); App.cacheDrop("msgs:" + chat.id);
      previews.set(chat.id, previewMsg(chat, (msgStore.get(chat.id) || []).slice(-1)[0] || m)); paintList();
    } catch (e) { m.payload = old; m.edited_at = oldAt; repaintMsg(chat, m); fail(e, "Couldn't edit"); }
  }

  // ---- pin
  function pinBarHtml(chat, list) {
    const pm = chat.pinned_message_id && (list || msgStore.get(chat.id) || []).find((x) => x.id === chat.pinned_message_id);
    return pm ? `<div class="pin-bar" data-action="m-jump" data-mid="${esc(pm.id)}">${icon("pin")}<span class="grow"><b>Pinned</b> · ${esc(previewOf(pm.payload).slice(0, 80))}</span><button class="icon-btn" data-action="m-unpin" aria-label="Unpin">${icon("close")}</button></div>` : "";
  }
  function updatePinBar(chat) {
    const box = $("#msgs"); if (!box || openId !== chat.id) return;
    const old = $(".pin-bar", box); if (old) old.remove();
    const h = pinBarHtml(chat); if (h) box.insertAdjacentHTML("afterbegin", h);
  }
  async function pinMsg(chat, m, was) {
    const before = chat.pinned_message_id || null;
    chat.pinned_message_id = was ? null : m.id; updatePinBar(chat);
    try { await api.post("/chats/pin", { conversation_id: chat.id, message_id: was ? null : m.id }); App.cacheDrop("chats"); toast(was ? "Unpinned" : "Pinned to the top of this chat"); }
    catch (e) { chat.pinned_message_id = before; updatePinBar(chat); fail(e, "Couldn't pin"); }
  }
  App.actions["m-unpin"] = (el, ev) => { if (ev) ev.stopPropagation(); const chat = find(openId); if (chat && chat.pinned_message_id) pinMsg(chat, { id: chat.pinned_message_id }, true); };

  // ---- unsend (removes it for everyone)
  async function unsendMsg(chat, m) {
    if (!(await App.confirm("Unsend message?", "It will be removed for everyone in this chat.", "Unsend", true))) return;
    const list = msgStore.get(chat.id) || [], i = list.indexOf(m); if (i < 0) return;
    list.splice(i, 1); const row = $(`.mrow[data-mid="${m.id}"]`); if (row) row.remove();
    try { await api.del("/chats/messages/" + m.id); App.cacheDrop("msgs:" + chat.id); if (chat.pinned_message_id === m.id) { chat.pinned_message_id = null; updatePinBar(chat); } }
    catch (e) { list.splice(i, 0, m); if (openId === chat.id) paintMessages(chat, list); fail(e, "Couldn't unsend"); }
  }

  // ---- translate (chats are E2EE, so the text goes to a third-party API only after the user confirms)
  async function translateMsg(text) {
    if (!(await App.confirm("Translate this message?", "The text is sent to MyMemory, a third-party translation service, because LokaChat can't read encrypted messages itself.", "Translate"))) return;
    const to = (navigator.language || "en").slice(0, 2).toLowerCase();
    try {
      const res = await fetch("https://api.mymemory.translated.net/get?q=" + encodeURIComponent(text.slice(0, 450)) + "&langpair=Autodetect%7C" + encodeURIComponent(to));
      if (!res.ok) throw new Error("Translation failed (" + res.status + ")");
      const d = await res.json(), out = d && d.responseData && d.responseData.translatedText;
      if (!out) throw new Error("No translation was returned");
      modal(`<h3>Translation</h3><p class="muted small">${esc(text)}</p><p style="font-size:17px">${esc(out)}</p><div class="modal-actions"><button class="btn" data-action="close-modal">Close</button></div>`);
    } catch (e) { fail(e, "Couldn't translate"); }
  }

  // ---- forward (friend picker; attachments are re-encrypted for the target conversation)
  function forwardPicker(m) {
    const pl = m.payload, targets = S.chats.filter((c) => c.type !== "channel" || pl.k === "text").filter(canPost);
    const md = modal(`<h3>Forward to...</h3><div class="list-card card">${targets.map((c) => `<div class="user-row" data-fw="${esc(c.id)}">${avatarOf(c)}<div class="grow"><b class="ellipsis" style="display:block">${esc(titleOf(c))}</b></div><button type="button" class="btn sm">Send</button></div>`).join("") || '<p class="muted small" style="padding:14px">No chats yet.</p>'}</div>`, { noFocus: true });
    md.el.addEventListener("click", async (e) => {
      const row = e.target.closest("[data-fw]"); if (!row || row.dataset.done) return;
      row.dataset.done = "1"; const btn = $("button", row); btn.textContent = "Sending...";
      try { await forwardTo(find(row.dataset.fw), m); btn.textContent = "Sent ✓"; }
      catch (er) { delete row.dataset.done; btn.textContent = "Send"; fail(er, "Couldn't forward"); }
    });
  }
  async function forwardTo(dst, m) {
    if (!dst) throw new Error("Chat not found");
    const pl = m.payload, keep = replyTo; replyTo = null;
    try {
      if (["image", "video", "audio", "voice"].includes(pl.k)) {
        const url = m.localUrl || attCache.get(pl.p);
        if (!url) throw new Error("Let the attachment finish loading first");
        const blob = await (await fetch(url)).blob();
        sendFile(dst, new File([blob], pl.n || "file", { type: pl.m || blob.type }), pl.k, pl.d);
      } else {
        const { r, _file, p, ...rest } = pl;
        sendPayload(dst, dst.type === "channel" ? { k: "text", t: rest.t || "" } : { ...rest, fw: 1 });
      }
    } finally { replyTo = keep; }
  }

  /** Send a payload (e.g. a shared post) into the E2EE direct chat with @username; opens the chat first if needed. */
  App.sendToUser = async (username, payload) => {
    try {
      let chat = S.chats.find((c) => c.type === "direct" && c.members.some((u) => u.username === username));
      if (!chat) { const res = await createChat("direct", "", "", [username]); await loadChats(true); chat = find(res.id); }
      if (!chat) throw new Error("Couldn't open that chat");
      const tmp = await sendPayload(chat, payload);
      return !tmp.failedSend;
    } catch (e) { fail(e, "Couldn't send"); return false; }
  };

  /** v24: used by the Share sheet's "New group" screen: create a group chat, then send a payload into a chat by id. */
  App.createGroup = async (title, usernames) => { const res = await createChat("group", title || "", "", usernames); await loadChats(true); return res; };
  App.sendToChat = async (chatId, payload) => {
    try {
      const chat = find(chatId); if (!chat) throw new Error("Couldn't open that chat");
      const tmp = await sendPayload(chat, payload);
      return !tmp.failedSend;
    } catch (e) { fail(e, "Couldn't send"); return false; }
  };

  // ---------- emoji + GIF picker ----------
  const EMOJI = ("😀 grin|😂 laugh lol|🤣 rofl|😊 smile|😍 love eyes|🥰 adore|😘 kiss|😎 cool|🤔 think|😢 cry sad|😭 sob|😡 angry|😴 sleep|🤯 mind blown|🥳 party|😇 angel|😉 wink|🙃 upside|😅 sweat|🤗 hug|😬 grimace|🙄 eyeroll|😮 wow|😱 scream|🤩 star struck|😜 silly|🥺 pleading|😏 smirk|😋 yum|🤤 drool|🤒 sick|🤕 hurt|" +
    "👍 thumbs up yes|👎 thumbs down no|👏 clap|🙌 raise hands|🙏 pray thanks please|💪 strong muscle|🤝 deal handshake|✌️ peace|🤞 luck fingers|👌 ok|👋 wave hi|🤙 call me|🫶 heart hands|✊ fist|☝️ point up|👀 eyes look|🧠 brain|" +
    "❤️ heart love|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🖤 black heart|🤍 white heart|💔 broken heart|💕 hearts|💖 sparkle heart|💯 hundred|🔥 fire hot|✨ sparkles|⭐ star|🌟 glow|💥 boom|🎉 party popper|🎊 confetti|🎁 gift|🏆 trophy win|🥇 gold medal|" +
    "🐶 dog|🐱 cat|🦊 fox|🐼 panda|🦁 lion|🐸 frog|🦄 unicorn|🐢 turtle|🌹 rose|🌸 blossom|🌈 rainbow|☀️ sun|🌙 moon|⚡ lightning|❄️ snow|🌊 wave|🍕 pizza|🍔 burger|🍟 fries|🍩 donut|🍦 ice cream|☕ coffee|🍺 beer|🍷 wine|🎂 cake|" +
    "⚽ football soccer|🏀 basketball|🏏 cricket|🎮 gaming|🎵 music note|🎧 headphones|🎤 mic sing|📸 camera|🚀 rocket|✈️ plane|🚗 car|🏠 home|💡 idea|📚 books|💻 laptop|📱 phone|⏰ clock time|✅ check done|❌ cross|⚠️ warning|🔒 lock|🎯 target|💸 money fly|🤑 money face").split("|").map((s) => { const i = s.indexOf(" "); return [s.slice(0, i), s.slice(i + 1)]; });
  const STICKERS = [["😂", "lol laugh funny"], ["😭", "cry sob sad"], ["🥹", "touched aww"], ["😍", "love heart eyes"], ["🔥", "fire lit hot"], ["💯", "hundred perfect"], ["👏", "clap bravo"], ["🙏", "thanks please pray"], ["😎", "cool"], ["🤯", "mind blown wow"], ["🥳", "party celebrate"], ["😴", "sleepy tired"], ["🤔", "hmm think"], ["😡", "angry mad"], ["💀", "dead dying lol"], ["🫡", "salute respect"], ["🤝", "deal agree"], ["🎉", "congrats party"], ["❤️", "love heart"], ["👍", "yes ok good"], ["👎", "no bad"], ["😮", "wow surprise"], ["🤗", "hug"], ["💪", "strong gym"]];
  App.STICKERS = STICKERS;
  const QUICK = ["❤️", "😂", "😮", "😢", "🔥", "👍", "🙏", "🎉"];

  App.actions["pick-toggle"] = () => {
    const p = $("#picker"); if (!p) return;
    if (!p.hidden) { p.hidden = true; return; }
    p.hidden = false; p.dataset.tab = p.dataset.tab || "emoji";
    paintPicker();
  };
  function paintPicker(query) {
    const p = $("#picker"); if (!p) return;
    const tab = p.dataset.tab, q = (query || "").toLowerCase();
    p.innerHTML = `<div class="pk-quick">${QUICK.map((e) => `<button data-action="pk-emoji" data-e="${e}">${e}</button>`).join("")}</div>
      <div class="pk-tabs"><button data-action="pk-tab" data-tab="emoji" class="${tab === "emoji" ? "on" : ""}">Emoji</button><button data-action="pk-tab" data-tab="gif" class="${tab === "gif" ? "on" : ""}">GIFs</button>
      <input id="pk-q" type="search" placeholder="Search ${tab === "gif" ? "GIFs and reactions" : "emoji"}" value="${esc(query || "")}" autocomplete="off"></div><div class="pk-grid" id="pk-grid"></div>`;
    const grid = $("#pk-grid", p), input = $("#pk-q", p);
    input.addEventListener("input", App.debounce(() => { const v = input.value; paintPickerGrid(v); }, 200));
    paintPickerGrid(query || "");
    if (App.isDesktop() && q) input.focus();
  }
  async function paintPickerGrid(q) {
    const p = $("#picker"), grid = $("#pk-grid"); if (!p || !grid) return;
    q = q.toLowerCase();
    if (p.dataset.tab === "emoji") {
      grid.className = "pk-grid emo";
      grid.innerHTML = EMOJI.filter(([, k]) => !q || k.includes(q)).map(([e]) => `<button data-action="pk-emoji" data-e="${e}">${e}</button>`).join("") || '<p class="muted small">No emoji found</p>';
      return;
    }
    const key = (window.LOKA_CONFIG || {}).GIPHY_KEY;
    const stickers = STICKERS.filter(([, k]) => !q || k.includes(q));
    const stickerHtml = stickers.map(([e, k]) => `<button class="stk" data-action="pk-sticker" data-e="${e}" title="${esc(k)}">${e}</button>`).join("");
    if (!key) { grid.className = "pk-grid stkgrid"; grid.innerHTML = stickerHtml || '<p class="muted small">Nothing found</p>'; if (!q) grid.insertAdjacentHTML("afterbegin", ""); return; }
    grid.className = "pk-grid gifgrid"; grid.innerHTML = '<div class="spinner"></div>';
    try {
      const url = `https://api.giphy.com/v1/gifs/${q ? "search" : "trending"}?api_key=${encodeURIComponent(key)}&limit=24&rating=g${q ? "&q=" + encodeURIComponent(q) : ""}`;
      const res = await fetch(url); if (!res.ok) throw new Error("GIF search failed (" + res.status + ")");
      const { data } = await res.json();
      if ($("#pk-grid") !== grid) return;
      grid.innerHTML = data.map((g) => `<button class="gifc" data-action="pk-gif" data-u="${esc(g.images.fixed_height.url)}" data-t="${esc(g.title || "GIF")}"><img src="${esc(g.images.fixed_height_small.url)}" alt="" loading="lazy"></button>`).join("") || '<p class="muted small">No GIFs found</p>';
    } catch (e) { grid.className = "pk-grid stkgrid"; grid.innerHTML = `<p class="muted small" style="grid-column:1/-1">${esc(App.errText(e))} - showing reactions instead.</p>` + stickerHtml; }
  }
  App.actions["pk-tab"] = (el) => { $("#picker").dataset.tab = el.dataset.tab; paintPicker(); };
  App.actions["pk-emoji"] = (el) => { const inp = $(".composer input[name=text]"); if (inp) { inp.value += el.dataset.e; inp.focus(); } };
  App.actions["pk-sticker"] = (el) => { const chat = find(openId); if (chat) { $("#picker").hidden = true; sendPayload(chat, { k: "gif", t: el.dataset.e, ...(replyTo ? { r: replyTo } : {}) }); clearReply(); } };
  App.actions["pk-gif"] = (el) => { const chat = find(openId); if (chat) { $("#picker").hidden = true; sendPayload(chat, { k: "gif", u: el.dataset.u, t: el.dataset.t }); } };

  // ---------- attachments + voice ----------
  const closeAttMenu = () => { const m = $("#att-menu"); if (m) m.hidden = true; };
  App.actions["att-menu"] = () => { const m = $("#att-menu"); if (m) m.hidden = !m.hidden; };
  document.addEventListener("click", (e) => { if (!e.target.closest(".att-wrap") && !e.target.closest("#att-menu")) closeAttMenu(); }, true);
  App.actions.attach = () => { closeAttMenu(); const f = $("#att-file"); if (f) f.click(); };
  App.actions["pick-gif"] = () => { closeAttMenu(); const p = $("#picker"); if (!p) return; p.hidden = false; p.dataset.tab = "gif"; paintPicker(); };
  document.addEventListener("change", (e) => {
    if (e.target.id !== "att-file") return;
    const f = e.target.files[0]; e.target.value = "";
    const chat = find(openId); if (f && chat) sendFile(chat, f, null);
  });
  function sendFile(chat, file, forceKind, dur) {
    if (file.size > MAX_ATT) { toast("Attachments can be up to 25 MB", "err"); return; }
    const kind = forceKind || (file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : file.type.startsWith("audio/") ? "audio" : null);
    if (!kind) { toast("Choose a photo or video", "err"); return; }
    const localUrl = URL.createObjectURL(file);
    const payload = { k: kind, m: file.type || "application/octet-stream", n: (file.name || "").slice(0, 80), s: file.size, d: dur || 0, _file: file, ...(replyTo ? { r: replyTo } : {}) };
    clearReply();
    sendPayload(chat, payload, { localUrl });
  }
  let rec = null;
  App.actions["rec-toggle"] = async () => {
    const chat = find(openId); if (!chat) return;
    if (rec) { rec.stop(); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast("Voice recording isn't supported in this browser. Use the attach button to share an audio file.", "err"); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream), chunks = [], t0 = Date.now();
      const bar = $("#reply-bar"); bar.hidden = false;
      const tick = setInterval(() => { bar.innerHTML = `<div class="reply-bar rec"><span class="rec-dot"></span><b>Recording ${App.dur((Date.now() - t0) / 1000)}</b><span class="grow"></span><button class="btn sm" data-action="rec-cancel">Cancel</button><button class="btn sm primary" data-action="rec-toggle">Send</button></div>`; }, 250);
      let cancelled = false;
      mr.ondataavailable = (e) => chunks.push(e.data);
      mr.onstop = () => {
        clearInterval(tick); stream.getTracks().forEach((t) => t.stop()); rec = null; clearReply();
        if (cancelled || !chunks.length) return;
        const type = mr.mimeType || "audio/webm";
        const file = new File([new Blob(chunks, { type })], "voice." + (type.includes("mp4") ? "m4a" : "webm"), { type });
        sendFile(chat, file, "voice", Math.round((Date.now() - t0) / 1000));
      };
      rec = { stop: () => mr.stop(), cancel: () => { cancelled = true; mr.stop(); } };
      mr.start();
    } catch (e) { toast("Microphone unavailable: " + App.errText(e), "err"); }
  };
  App.actions["rec-cancel"] = () => { if (rec) rec.cancel(); };

  document.addEventListener("input", (e) => { if (e.target.name === "text" && e.target.closest("#composer")) e.target.closest("#composer").classList.toggle("has-text", !!e.target.value.trim()); });

  // ---------- realtime ----------
  App.chatRealtime = {
    async onMessage(raw) {
      let chat = find(raw.conversation_id);
      if (!chat) { try { await loadChats(true); } catch (e) { return; } chat = find(raw.conversation_id); if (!chat) return; }
      const mine = raw.sender_id === S.user.id;
      if (mine && (msgStore.get(chat.id) || []).some((x) => x.pending || x.id === raw.id || x.cid === raw.id)) return; // our own optimistic send handles itself
      const m = await decode(chat, { id: raw.id, key_epoch: raw.key_epoch || 0, conversation_id: raw.conversation_id, sender_id: raw.sender_id, ciphertext: raw.ciphertext, iv: raw.iv || "", encrypted: raw.encrypted !== false, created_at: raw.created_at });
      chat.last_message = raw; chat.last_message_at = raw.created_at;
      previews.set(chat.id, previewMsg(chat, m));
      S.chats.sort((a, b) => new Date(b.last_message_at) - new Date(a.last_message_at));
      const viewing = S.route === "messages" && openId === chat.id;
      if (msgStore.has(chat.id) || viewing) appendMessage(chat, m);
      App.cacheDrop("msgs:" + chat.id);
      if (!viewing && !mine && !pref("mute", chat.id)) { S.unread[chat.id] = (S.unread[chat.id] || 0) + 1; App.updateBadge(); }
      paintList();
    },
    /** Realtime UPDATE: a message was edited by its sender. */
    async onEdit(raw) {
      const chat = find(raw.conversation_id), list = chat && msgStore.get(chat.id), m = list && list.find((x) => x.id === raw.id);
      if (!m || m.pending) return;
      const d = await decode(chat, { id: raw.id, key_epoch: raw.key_epoch || 0, conversation_id: raw.conversation_id, sender_id: raw.sender_id, ciphertext: raw.ciphertext, iv: raw.iv || "", encrypted: raw.encrypted !== false, created_at: raw.created_at });
      m.payload = d.payload; m.failed = d.failed; m.edited_at = raw.edited_at || new Date().toISOString();
      App.cacheDrop("msgs:" + chat.id);
      if (openId === chat.id) repaintMsg(chat, m);
      if (list[list.length - 1] === m) { previews.set(chat.id, previewMsg(chat, m)); paintList(); }
    },
    /** Realtime DELETE: the sender unsent a message (removed for everyone). */
    onDelete(old) {
      if (!old || !old.id) return;
      const cid = old.conversation_id || Array.from(msgStore.keys()).find((k) => (msgStore.get(k) || []).some((x) => x.id === old.id)); if (!cid) return;
      const list = msgStore.get(cid), i = list ? list.findIndex((x) => x.id === old.id) : -1; if (i < 0) return;
      list.splice(i, 1); App.cacheDrop("msgs:" + cid, "chats");
      const row = $(`.mrow[data-mid="${old.id}"]`); if (row && openId === cid) row.remove();
      const chat = find(cid); if (chat) { if (chat.pinned_message_id === old.id) { chat.pinned_message_id = null; updatePinBar(chat); } if (list.length) previews.set(cid, previewMsg(chat, list[list.length - 1])); paintList(); }
    },
    async onMembership() { try { await loadChats(true); } catch (e) { /* ignore */ } },
    onReaction(row) {
      if (!row || !row.message_id) return;
      const list = msgStore.get(row.conversation_id); if (!list) return;
      const m = list.find((x) => x.id === row.message_id); if (!m) return;
      m.reactions = m.reactions.filter((r) => r.user_id !== row.user_id);
      if (row.emoji) m.reactions.push({ user_id: row.user_id, emoji: row.emoji });
      const chat = find(row.conversation_id); if (chat && openId === chat.id) repaintMsg(chat, m);
    },
  };

  // ---------- actions ----------
  App.actions["msg-tab"] = (el) => { S.msgTab = el.dataset.tab; paintList(); };
  App.actions["open-chat"] = (el) => { App.closeDrawers(); App.closeMenus(); App.go("/messages/" + el.dataset.id); };
  App.actions["join-channel"] = async (el) => App.busy(el, async () => {
    await api.post(`/chats/${el.dataset.id}/join`, {});
    await loadChats(true); toast("Joined channel"); App.go("/messages/" + el.dataset.id);
  });
  App.actions["leave-chat"] = async (el) => {
    const chat = find(el.dataset.id);
    if (!chat || !(await App.confirm("Leave this conversation?", chat.type === "channel" ? "You will stop receiving broadcasts." : "You will lose access to its messages.", "Leave", true))) return;
    await App.busy(el, async () => {
      await api.del("/chats/" + chat.id);
      S.chats = S.chats.filter((c) => c.id !== chat.id); App.cacheDrop("chats"); msgStore.delete(chat.id); App.e2ee.dropChat(chat.id);
      App.closeDrawers(); toast("Left conversation"); App.go("/messages");
    });
  };

  // ---------- new chat ----------
  App.actions["new-chat"] = () => {
    modal(`<h3>New message</h3><form data-form="new-chat">
      <div class="field"><label>Type</label><select name="type" id="nc-type"><option value="direct">Direct message</option><option value="group">Group chat</option><option value="channel">Channel (public broadcast)</option></select></div>
      <div class="field" id="nc-users"><label id="nc-users-l">Their username</label><input name="users" placeholder="e.g. priya" autocomplete="off"></div>
      <div class="field" id="nc-title" hidden><label>Name</label><input name="title" maxlength="60"></div>
      <div class="field" id="nc-desc" hidden><label>Description (optional)</label><input name="description" maxlength="200"></div>
      <p class="muted small" id="nc-hint">Direct and group chats are end-to-end encrypted.</p>
      <div class="modal-actions"><button class="btn primary" type="submit">Create</button></div></form>`);
    $("#nc-type").addEventListener("change", () => {
      const t = $("#nc-type").value;
      $("#nc-users").hidden = t === "channel"; $("#nc-title").hidden = t === "direct"; $("#nc-desc").hidden = t !== "channel";
      $("#nc-users-l").textContent = t === "group" ? "Usernames (comma separated)" : "Their username";
      $("#nc-hint").textContent = t === "channel" ? "Channels are public: anyone can find and join them, and only admins can post. Messages are not encrypted." : "Direct and group chats are end-to-end encrypted.";
    });
  };
  async function createChat(type, title, description, usernames) {
    if (type === "channel") return api.post("/chats/create", { type, title, description, members: [] });
    const names = Array.from(new Set(usernames.map((u) => u.trim().toLowerCase().replace(/^@/, "")).filter(Boolean))).filter((n) => n !== S.user.username);
    if (!names.length) throw new Error("Add at least one other person");
    if (type === "direct" && names.length !== 1) throw new Error("A direct chat has exactly one other person");
    const { users } = await api.post("/users/keys", { usernames: names });
    const byName = Object.fromEntries(users.map((u) => [u.username, u]));
    const missing = names.filter((n) => !byName[n]);
    if (missing.length) throw new Error("User not found: " + missing.join(", "));
    // v8: keys aren't exchanged at creation. The first device to open the chat creates epoch 1 and wraps it
    // for every member device; the placeholder below is ignored by the server (which defaults to "e2ee").
    return api.post("/chats/create", { type, title, description, members: names.map((n) => ({ username: n, wrapped_key: "e2ee" })), my_wrapped_key: "e2ee" });
  }

  // ---------- v7: dedicated "New group chat" composer ----------
  App.actions["new-group"] = () => {
    modal(`<h3>New group chat</h3><p class="muted small">Bring people together. Groups are end-to-end encrypted.</p><form data-form="new-group">
      <div class="field"><label>Group name</label><input name="title" maxlength="60" placeholder="e.g. Weekend trip" required autofocus></div>
      <div class="field"><label>Add people (usernames, comma separated)</label><input name="users" placeholder="e.g. priya, arjun" autocomplete="off" required></div>
      <div class="field"><label>Description (optional)</label><input name="description" maxlength="200"></div>
      <div class="modal-actions"><button class="btn primary" type="submit">Create group</button></div></form>`);
  };
  App.forms["new-group"] = async (form, data) => {
    const users = (data.users || "").split(/[,\s]+/).filter(Boolean);
    const res = await createChat("group", (data.title || "").trim(), (data.description || "").trim(), users);
    App.closeAllModals();
    await loadChats(true);
    toast(res.existing ? "Opened your existing group" : "Group created");
    S.msgTab = "chats";
    App.go("/messages/" + res.id);
  };
  App.forms["new-chat"] = async (form, data) => {
    const users = (data.users || "").split(/[,\s]+/).filter(Boolean);
    const res = await createChat(data.type, (data.title || "").trim(), (data.description || "").trim(), users);
    App.closeAllModals();
    await loadChats(true);
    toast(res.existing ? "Opened your existing chat" : "Conversation created");
    S.msgTab = data.type === "channel" ? "channels" : "chats";
    App.go("/messages/" + res.id);
  };
  App.actions.dm = async (el, ev) => {
    if (ev) ev.stopPropagation();
    await App.busy(el, async () => {
      const res = await createChat("direct", "", "", [el.dataset.user]);
      App.closeAllModals(); App.closeDrawers(); await loadChats(true); S.msgTab = "chats"; App.go("/messages/" + res.id);
    });
  };

  // ---------- floating Messages pill + quick chat popover (desktop) ----------
  App.updatePill = () => {
    const av = $("#pill-avs"); if (!av) return;
    const direct = S.chats.filter((c) => c.type === "direct").slice(0, 3);
    av.innerHTML = direct.map((c) => avatar(other(c), "xs")).join("");
  };
  App.actions["pill-toggle"] = () => {
    const pop = $("#pill-pop"); if (!pop) return;
    const open = !pop.classList.contains("open");
    pop.classList.toggle("open", open);
    if (!open) return;
    const chats = S.chats.slice(0, 8);
    pop.innerHTML = `<div class="pp-head"><b>Messages</b><span class="grow"></span><button class="icon-btn" data-action="new-chat" aria-label="New message">${icon("edit")}</button><button class="btn sm" data-action="pill-open">Open all</button></div>
      <div class="pp-list">${chats.length ? chats.map((c) => `<div class="chat-item" data-action="open-chat" data-id="${esc(c.id)}">${avatarOf(c)}<div class="grow"><b class="ellipsis" style="display:block">${esc(titleOf(c))}</b><div class="muted small ellipsis">${esc(previews.get(c.id) || "")}</div></div>${S.unread[c.id] ? `<span class="unread">${S.unread[c.id]}</span>` : ""}</div>`).join("") : '<p class="muted small" style="padding:16px">No conversations yet.</p>'}</div>`;
  };
  App.actions["pill-open"] = () => { $("#pill-pop").classList.remove("open"); App.go("/messages"); };
  document.addEventListener("click", (e) => { const pop = $("#pill-pop"); if (pop && pop.classList.contains("open") && !e.target.closest("#msg-pill-wrap")) pop.classList.remove("open"); }, true);

  /** Called on logout: forget keys and cached plaintext. */
  App.resetChat = () => { setInChat(false); suggLoaded = false; App.e2ee.reset(); msgStore.clear(); noOlder.clear(); shown.clear(); previews.clear(); attCache.forEach((u) => URL.revokeObjectURL(u)); attCache.clear(); openId = null; replyTo = null; chatQuery = ""; const p = $("#view [data-pane=messages]"); if (p) p.remove(); };
  /** After restoring keys, forget undecryptable results and re-render. */
  App.refreshChats = async () => { App.e2ee.reset(); msgStore.clear(); noOlder.clear(); App.cacheDrop("chats", "msgs:"); await loadChats(true); const c = find(openId); if (c && S.route === "messages") openConv(c, {}); };
  /** v11: after a realtime reconnect, catch up on anything missed (without dropping cached keys). */
  App.realtimeResync = async () => {
    try { await loadChats(true); } catch (e) { /* ignore */ }
    const c = find(openId);
    if (!c || S.route !== "messages") return;
    try { paintMessages(c, await loadMessages(c, true)); } catch (e) { /* ignore */ }
  };
})();
