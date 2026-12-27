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

  // ---------- crisp rounded vector SVG icons (zero emojis in UI controls) ----------
  const mkSvg = (d, opts) => {
    const o = opts || {};
    return `<svg class="ic ${o.cls || ""}" viewBox="0 0 24 24" width="${o.w || 24}" height="${o.w || 24}" fill="${o.fill || "none"}" stroke="currentColor" stroke-width="${o.sw || 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  };
  const SVGI = {
    paperclip: mkSvg('<path d="M21.44 11.05l-8.49 8.49a5.5 5.5 0 0 1-7.78-7.78l8.49-8.49a3.5 3.5 0 0 1 4.95 4.95l-8.49 8.49a1.5 1.5 0 0 1-2.12-2.12l7.78-7.78"/>'),
    camera: mkSvg('<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>'),
    mic: mkSvg('<rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5 10.5a7 7 0 0 0 14 0M12 17.5v3.5M9 21h6"/>'),
    smile: mkSvg('<circle cx="12" cy="12" r="9.5"/><path d="M8.5 14.2a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>'),
    send: mkSvg('<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>'),
    bell: mkSvg('<path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 5.5 2.5 7 2.5 7H4s2.5-1.5 2.5-7z"/><path d="M10.2 20a2 2 0 0 0 3.6 0"/>'),
    bellOff: mkSvg('<path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><path d="m2 2 20 20"/>'),
    moreV: mkSvg('<circle cx="12" cy="5.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="18.5" r="1.4" fill="currentColor" stroke="none"/>'),
    forwardDbl: mkSvg('<path d="m13 7 5 5-5 5M6 7l5 5-5 5"/>', { w: 16 }),
    gallery: mkSvg('<rect x="3" y="4" width="18" height="16" rx="4"/><circle cx="9" cy="10" r="1.7"/><path d="m21 16-5-5-8 8"/>'),
    location: mkSvg('<path d="M12 21s7-6.2 7-11.2a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.5"/>'),
    contact: mkSvg('<rect x="4" y="3" width="16" height="18" rx="3.5"/><circle cx="12" cy="9.5" r="2.6"/><path d="M8 17c.8-2 2.3-3 4-3s3.2 1 4 3"/>'),
    document: mkSvg('<path d="M14 2H7a3 3 0 0 0-3 3v14a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V8z"/><path d="M14 2v6h6M9 13h6M9 17h4"/>'),
    poll: mkSvg('<rect x="4" y="12" width="3.5" height="8" rx="1.5"/><rect x="10.25" y="4" width="3.5" height="16" rx="1.5"/><rect x="16.5" y="8.5" width="3.5" height="11.5" rx="1.5"/>'),
    payment: mkSvg('<path d="M7 5h10M7 9.5h10M12.5 5a4.2 4.2 0 0 1 0 8.5H8l6.5 6.5"/>'),
    event: mkSvg('<rect x="3" y="4.5" width="18" height="16.5" rx="3.5"/><path d="M8 2.5v4M16 2.5v4M3 9.5h18M9 14h2.5v2.5H9z"/>'),
    aiImage: mkSvg('<rect x="3" y="4" width="18" height="16" rx="4"/><path d="M12 7.5l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9z"/><path d="M17 15.5l.5 1.2 1.2.5-1.2.5-.5 1.2-.5-1.2-1.2-.5 1.2-.5z"/>'),
    voice: mkSvg('<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>'),
    video: mkSvg('<rect x="2.5" y="6" width="14" height="12" rx="3"/><path d="m16.5 10 5-2.8v9.6l-5-2.8"/>'),
    search: mkSvg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    share: mkSvg('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>'),
    check: mkSvg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
    pencil: mkSvg('<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>', { w: 18 }),
    userPlus: mkSvg('<circle cx="9.5" cy="8" r="3.5"/><path d="M3 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6"/>'),
    globe: mkSvg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18"/>'),
    eye: mkSvg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    ban: mkSvg('<circle cx="12" cy="12" r="9"/><path d="m6.5 6.5 11 11"/>'),
    chevR: mkSvg('<path d="m9 6 6 6-6 6"/>', { w: 18 }),
    download: mkSvg('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>'),
    palette: mkSvg('<path d="M12 3a9 9 0 1 0 0 18c2.6 0 1.4-3.4 3.4-4.6 1.6-1 5.6.4 5.6-4.4a9 9 0 0 0-9-9z"/><circle cx="8.5" cy="10.5" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="10.5" r="1" fill="currentColor" stroke="none"/>'),
    spark: mkSvg('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>'),
    token: mkSvg('<path d="M12 2 20 8.5 12 22 4 8.5z"/><path d="M4 8.5h16M12 2v20"/>'),
    sliders: mkSvg('<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>'),
    waForward: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 7 5 5-5 5"/><path d="m10 7 5 5-5 5"/><path d="M15 12H9a5 5 0 0 0-5 5v1"/></svg>',
    waPlay: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
    waChecks: '<svg class="wa-checks" viewBox="0 0 18 12" width="15" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.2 6.5 4.5 9.8 11.2 2.2"/><path d="M6.2 6.5 9.5 9.8 16.2 2.2"/></svg>',
    waCheckSingle: '<svg class="wa-check-1" viewBox="0 0 14 12" width="12" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 6.5 4.8 9.8 11.5 2.2"/></svg>',
    waCallOut: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/><path d="M15 9l5-5m0 0h-4m4 0v4"/></svg>',
    waCallMissed: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 16.5c5.2-4 12.8-4 18 0l-1.8 2.4c-.4.5-1.1.6-1.6.2-1.6-1-3.4-1.6-5.6-1.6s-4 .6-5.6 1.6c-.5.4-1.2.3-1.6-.2z" fill="currentColor" stroke="none"/><path d="M16 5l-4 4-3.5-3.5M12 9V4"/></svg>',
    waStickerTab: '<svg class="ic loka-stk-ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3H7a4 4 0 0 0-4 4v10a4 4 0 0 0 4 4h7l7-7V7a4 4 0 0 0-4-4z"/><path d="M14 21v-5a2 2 0 0 1 2-2h5"/><circle cx="9.25" cy="9.75" r="0.75" fill="currentColor" stroke="none"/><circle cx="14.75" cy="9.75" r="0.75" fill="currentColor" stroke="none"/><path d="M8.8 13.4a3.6 3.6 0 0 0 5.4.6"/></svg>',
    waPlus: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    trash: mkSvg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
    pause: mkSvg('<path d="M8 5v14M16 5v14"/>', { w: 18 }),
    play: mkSvg('<path d="m8 5 11 7-11 7z"/>', { w: 18, fill: 'currentColor', stroke: 'none' }),
    chevDown: mkSvg('<path d="m6 9 6 6 6-6"/>', { w: 18 }),
    multiSelect: mkSvg('<rect x="7" y="7" width="13" height="13" rx="2.5"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/>', { w: 22 }),
    waCam: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><rect x="2" y="6" width="13" height="12" rx="2.5"/><path d="m16 10 6-3v10l-6-3z"/></svg>',
    volOff: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="m22 9-6 6M16 9l6 6"/></svg>',
    volOn: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    close: mkSvg('<path d="M5 5l14 14M19 5 5 19"/>', { w: 22 }),
    arrowLeft: mkSvg('<path d="M20 12H5M11 6l-6 6 6 6"/>', { w: 22 }),
    moodHi: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#FBBF24" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 11V6a2 2 0 0 0-4 0v4M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8a6 6 0 0 0 12 0v-3a2 2 0 0 0-2-2z"/></svg>',
    moodHaha: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#FBBF24" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 3 4 3 4-3 4-3H8z"/><path d="M8.5 9.5l1.5 1-1.5 1M15.5 9.5l-1.5 1 1.5 1"/></svg>',
    moodLove: '<svg viewBox="0 0 24 24" width="15" height="15" fill="#F84878" stroke="#F84878" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>',
    moodSad: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#38BDF8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01M8.5 16a4 4 0 0 1 7 0"/></svg>',
    moodWow: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#F59E0B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9 9.5h.01M15 9.5h.01"/><circle cx="12" cy="15.2" r="1.8"/></svg>',
  };

  // ---------- helpers ----------
  const other = (chat) => chat.members.find((m) => m.id !== S.user.id) || chat.members[0] || {};
  // v9: per-device chat preferences (nickname, mute) kept in localStorage
  const pref = (key, id) => { try { return localStorage.getItem("loka_" + key + ":" + id) || ""; } catch (e) { return ""; } };
  const setPref = (key, id, val) => { try { val ? localStorage.setItem("loka_" + key + ":" + id, val) : localStorage.removeItem("loka_" + key + ":" + id); } catch (e) { /* ignore */ } };
  const getChMeta = (id) => (App.channelMeta ? App.channelMeta.get(id) : null);
  const getChSettings = (id) => (App.channelMeta ? App.channelMeta.getSettings(id) : { muted: !!pref("mute", id), public_channel: true, profile_privacy: true, group_reactions: true, disappearing_sec: 0, restricted_chat: false, media_visibility: "default", chat_lock: false, restricted_local: false });
  const isManager = (chat) => {
    if (!chat || chat.type === "direct") return false;
    const role = String(chat.my_role || "").trim().toLowerCase();
    if (role === "owner" || role === "admin") return true;
    const uidMe = S.user && S.user.id;
    if (uidMe && (chat.creator_id === uidMe || chat.owner_id === uidMe || chat.created_by === uidMe)) return true;
    const meMem = uidMe && Array.isArray(chat.members) && chat.members.find((m) => m && m.id === uidMe);
    if (meMem && ["owner", "admin"].includes(String(meMem.role || "").toLowerCase())) return true;
    return !!(getChMeta(chat.id) || {}).can_manage;
  };
  const memberCountOf = (chat) => (getChMeta(chat.id) && getChMeta(chat.id).member_count) || chat.member_count || (chat.members && chat.members.length) || 1;
  const compactCount = (n) => {
    n = Number(n || 0);
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
    return String(n);
  };
  const followerLabel = (n) => `${compactCount(n)} ${Number(n) === 1 ? "follower" : "followers"}`;
  const formatBytes = (b) => {
    b = Number(b || 0);
    if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(1).replace(/\.0$/, "") + " MB";
    if (b >= 1024) return Math.round(b / 1024) + " KB";
    return b + " B";
  };
  const formatDDMMYYYY = (iso) => {
    const d = iso ? new Date(iso) : new Date();
    if (Number.isNaN(d.getTime())) return "—";
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  };
  const titleOf = (chat) => pref("nick", chat.id) || (chat.type === "direct" ? other(chat).display_name || "Chat" : chat.title || "Untitled");
  const presenceLabels = { online: "Online", dnd: "Do Not Disturb", offline: "Appears offline" };
  const presenceSvgs = {
    online: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="#23A55A"/></svg>',
    dnd: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="#F23F43"/><rect x="3.2" y="6.6" width="9.6" height="2.8" rx="1.4" fill="#000000"/></svg>',
    offline: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="#000000"/><circle cx="8" cy="8" r="6.5" fill="#787C85"/><circle cx="10.6" cy="5.4" r="5.4" fill="#000000"/></svg>',
  };
  App.presenceSvg = (status) => presenceSvgs[status] || presenceSvgs.offline;
  function presenceText(user) {
    if (user.presence_status === "online") return "Active now";
    if (user.presence_status === "dnd") return "Do Not Disturb";
    return user.presence_last_seen ? `Last seen ${App.timeAgo(user.presence_last_seen)}` : "Offline";
  }
  const directSubText = (user) => (user && user.username ? "@" + user.username : "");
  function presenceAvatar(user, size) {
    const status = ["online", "dnd", "offline"].includes(user.presence_status) ? user.presence_status : "offline";
    const label = presenceLabels[status];
    return `<span class="presence-avatar" data-presence-user="${esc(user.id || "")}">${avatar(user, size || "m")}<span class="presence-dot ${status}" data-status="${status}" role="img" aria-label="${label}" title="${label}">${App.presenceSvg(status)}</span></span>`;
  }
  function paintPresenceBadges() {
    $$(".presence-avatar[data-presence-user]").forEach((host) => {
      const member = S.chats.flatMap((chat) => chat.members || []).find((item) => item.id === host.dataset.presenceUser);
      if (!member) return;
      const status = ["online", "dnd", "offline"].includes(member.presence_status) ? member.presence_status : "offline";
      const dot = host.querySelector(".presence-dot"); if (!dot) return;
      if (dot.dataset.status !== status || !dot.firstElementChild) {
        dot.className = `presence-dot ${status}`; dot.dataset.status = status;
        dot.innerHTML = App.presenceSvg(status);
      }
      dot.setAttribute("aria-label", presenceLabels[status]); dot.title = presenceLabels[status];
    });
    const open = find(openId);
    if (open && open.type === "direct") {
      const sub = $(".conv-head .loka-ch-sub"), member = other(open);
      if (sub) { sub.textContent = directSubText(member); sub.dataset.presenceStatus = member.presence_status || "offline"; }
    }
  }
  let chatPresenceTimer = null;
  async function refreshChatPresence() {
    const ids = [...new Set(S.chats.flatMap((chat) => (chat.members || []).map((member) => member.id).filter((id) => id && id !== S.user.id)))].slice(0, 100);
    if (!ids.length) return;
    try {
      const result = await api.get("/users/presence?user_ids=" + encodeURIComponent(ids.join(",")));
      for (const chat of S.chats) for (const member of chat.members || []) {
        const value = result.presence && result.presence[member.id];
        if (value) Object.assign(member, value);
      }
      paintPresenceBadges();
    } catch (e) { /* Presence is supplementary; keep the last known state. */ }
  }
  App.refreshChatPresence = refreshChatPresence;
  function startChatPresence() {
    if (chatPresenceTimer) clearInterval(chatPresenceTimer);
    refreshChatPresence();
    chatPresenceTimer = setInterval(() => { if (document.visibilityState === "visible" && S.route === "messages") refreshChatPresence(); }, 45000);
  }
  function stopChatPresence() { if (chatPresenceTimer) clearInterval(chatPresenceTimer); chatPresenceTimer = null; }
  App.presenceAvatar = presenceAvatar;
  const avatarOf = (chat, size) => {
    if (chat.type === "direct") return presenceAvatar(other(chat), size || "m");
    const url = (getChMeta(chat.id) && getChMeta(chat.id).avatar_url) || chat.avatar_url;
    return `<span class="avatar av-${size || "m"}">${url ? `<img class="v25-pic" src="${esc(url)}" alt="">` : icon(chat.type === "channel" ? "hash" : "users")}</span>`;
  };
  const find = (id) => S.chats.find((c) => c.id === id);
  const canPost = (chat) => chat.type !== "channel" || isManager(chat);
  const safeJson = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
  const uid = () => crypto.randomUUID();

  // ---------- payloads ----------
  const parsePayload = (text) => {
    if (typeof text === "string" && text.charAt(0) === "{") { const o = safeJson(text); if (o && o.v === 1 && o.k) return o; }
    return { k: "text", t: text };
  };
  const previewOf = (pl) => ({
    share: pl.fmt === "reel" || pl.ty === "clip" ? "Sent a reel" : pl.fmt === "video" ? "Sent a video" : "Sent a post",
    text: pl.t, music: pl.t || "Music", gif: "GIF", sticker: "Sticker", svg_sticker: "Sticker",
    image: "Photo", video: "Video", audio: "Music clip", voice: "Voice message",
    album: pl.items ? `${pl.items.length} media items` : "Album",
    doc: "Document" + (pl.n ? ": " + pl.n : ""), location: "Location" + (pl.label ? ": " + pl.label : ""),
    contact: "Contact" + (pl.dn || pl.u ? ": " + (pl.dn || "@" + pl.u) : ""),
    poll: "Poll" + (pl.q ? ": " + pl.q : ""), pay: "Sent " + (pl.amt || 0) + " Tokens",
    event: "Event" + (pl.t ? ": " + pl.t : ""),
  }[pl.k] || pl.t || "");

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
      : "Messages in this chat are end-to-end encrypted. No one outside of this chat, not even Aurora, can read, listen to, or share them.";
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
    if (Array.isArray(p.items)) p.items = p.items.map(({ _file: _f, _localUrl: _lu, ...it }) => it);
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
    if (!m.encrypted) return { ...base, payload: parsePayload(m.ciphertext) };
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
  const previewMsg = (chat, m) => {
    if (m.failed) return "Encrypted message";
    const pl = m.payload || {};
    const labels = { image: "Sent a photo", video: "Sent a video", gif: "Sent a GIF",
      sticker: "Sent a sticker", svg_sticker: "Sent a sticker", voice: "Voice message",
      audio: "Voice message", music: "Sent an attachment", doc: "Sent an attachment",
      location: "Sent an attachment", contact: "Sent an attachment", album: "Sent an attachment" };
    if (pl.k === "share") return pl.fmt === "reel" || pl.ty === "clip" ? "Sent a reel" : pl.fmt === "video" ? "Sent a video" : "Sent an attachment";
    if (labels[pl.k]) return labels[pl.k];
    const text = String(pl.t || "").trim().replace(/https?:\/\/\S+/gi, "Link");
    return text || (pl.k === "text" ? "Message" : "Sent an attachment");
  };
  App.chatPreview = id => {
    const raw = String(previews.get(id) || "Message").replace(/^You: /, "").trim();
    const labels = { Photo: "Sent a photo", Video: "Sent a video", GIF: "Sent a GIF",
      Sticker: "Sent a sticker", "Voice message": "Voice message", "Music clip": "Voice message" };
    if (labels[raw]) return labels[raw];
    if (/^(Document|Location|Contact)(:|$)/.test(raw)) return "Sent an attachment";
    return raw.replace(/https?:\/\/\S+/gi, "Link") || "Message";
  };

  // ---------- data (stale-while-revalidate) ----------
  // "Clear chat" cutoff: only messages newer than cleared_at exist for this user (unsent ones are always kept)
  const mineOnly = (cid, list) => {
    const cut = (App.clearedAt && Date.parse(App.clearedAt(cid))) || 0;
    return cut ? (list || []).filter((m) => m.pending || m.failedSend || Date.parse(m.created_at) > cut) : list || [];
  };
  // innerHTML only when the markup really changed, so repeat paints don't flash
  const setHtml = (box, html) => {
    if (box._html === html && box._first && box._first === box.firstElementChild) return false;
    // v32: parse off-DOM, then swap in ONE DocumentFragment (a single reflow, no half-built list)
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    box.replaceChildren(tpl.content);
    box._html = html; box._first = box.firstElementChild;
    return true;
  };
  App.applyCutoff = (cid) => {
    const l = msgStore.get(cid); if (l) msgStore.set(cid, mineOnly(cid, l));
    historyState.delete(cid);
    shown.delete(cid);
    dropMsgCache(cid);
    const c = find(cid); if (!c) return;
    if (c.last_message && !mineOnly(cid, [c.last_message]).length) { c.last_message = null; previews.set(cid, "No messages yet"); }
    paintList(); if (openId === cid && $("#msgs")) paintMessages(c, msgStore.get(cid) || []);
  };
  async function computePreviews(chats) {
    await Promise.all(chats.map(async (c) => { if (c.last_message && mineOnly(c.id, [c.last_message]).length) previews.set(c.id, previewMsg(c, await decode(c, c.last_message))); else previews.set(c.id, "No messages yet"); }));
  }
  // v32: last decoded previews are kept per account so the list can paint at 0ms, before any decrypting
  const prevKey = () => "loka_chat_prev:" + (S.user ? S.user.id : "");
  function seedPreviews() {
    try {
      const saved = JSON.parse(localStorage.getItem(prevKey()) || "{}");
      for (const id in saved) if (!previews.has(id)) previews.set(id, saved[id]);
    } catch (e) { /* ignore */ }
  }
  function savePreviews(chats) {
    try {
      const out = {};
      chats.slice(0, 60).forEach((c) => { if (previews.has(c.id)) out[c.id] = previews.get(c.id); });
      localStorage.setItem(prevKey(), JSON.stringify(out));
    } catch (e) { /* storage full: skip */ }
  }
  async function loadChats(force) {
    const cached = App.cacheGet("chats");
    if (!S.chats.length && Array.isArray(cached)) {
      S.chats = cached;
      seedPreviews();
      paintList(); App.updateBadge();
    }
    if (!force && S.chats.length && App.swrIsFresh && App.swrIsFresh("chats", App.TTL_15M) && S.chats.every((c) => previews.has(c.id))) {
      return S.chats;
    }
    const chats = await App.swr("chats", async () => (await api.get("/chats")).chats, () => {}, { force, fresh: App.TTL_15M || Infinity, skipFreshRender: true });
    S.chats = chats;
    seedPreviews();
    paintList(); App.updateBadge();          // instant: cached list + last known previews
    const uid = S.user && S.user.id;
    computePreviews(chats).then(() => {
      if (!S.user || S.user.id !== uid) return;
      savePreviews(S.chats);
      paintList(); App.updateBadge();
    }).catch(() => {});
    return chats;
  }
  App.loadChats = loadChats;
  const archiveKey = () => "loka_chat_archive:" + (S.user && S.user.id || "");
  const archivedIds = () => {
    try { return new Set(JSON.parse(localStorage.getItem(archiveKey()) || "[]")); }
    catch (e) { return new Set(); }
  };
  const pendingChatDeletes = new Set();
  App.isChatArchived = id => archivedIds().has(id);
  App.isChatPendingDelete = id => pendingChatDeletes.has(id);
  App.chatListAction = (id, op, row) => {
    const uid = S.user && S.user.id, chat = find(id);
    if (!uid || !chat) return;
    const repaint = () => { paintList(); if (App.syncChatList) App.syncChatList(); };
    const store = ids => { try { localStorage.setItem("loka_chat_archive:" + uid, JSON.stringify([...ids])); } catch (e) {} };
    if (op === "archive") {
      const ids = archivedIds(), was = ids.has(id);
      if (was) ids.delete(id); else ids.add(id);
      store(ids);
      const done = () => { if (S.user && S.user.id === uid) repaint(); };
      if (row && App.collapseAndRemove) App.collapseAndRemove(row, done); else done();
      if (App.toastUndo) App.toastUndo(was ? "Chat unarchived" : "Chat archived", () => {
        const current = archivedIds();
        if (was) current.add(id); else current.delete(id);
        store(current); if (S.user && S.user.id === uid) repaint();
      });
      return;
    }
    if (op !== "delete" || pendingChatDeletes.has(id)) return;
    pendingChatDeletes.add(id);
    const done = () => { if (S.user && S.user.id === uid) repaint(); };
    if (row && App.collapseAndRemove) App.collapseAndRemove(row, done); else done();
    const undo = App.toastUndo && App.toastUndo("Chat deleted", () => { pendingChatDeletes.delete(id); done(); });
    setTimeout(async () => {
      if (undo && undo.isUndone()) return;
      if (!S.user || S.user.id !== uid) { pendingChatDeletes.delete(id); return; }
      try {
        await api.del("/chats/" + encodeURIComponent(id));
        S.chats = S.chats.filter(c => c.id !== id);
        App.cacheSet("chats", S.chats);
        delete S.unread[id]; App.updateBadge();
        msgStore.delete(id); dropMsgCache(id); previews.delete(id); savePreviews(S.chats);
      } catch (e) { fail(e, "Could not delete chat"); }
      finally { pendingChatDeletes.delete(id); done(); }
    }, undo ? 5200 : 0);
  };
  App.pullRefreshChats = async () => {
    await Promise.allSettled([
      loadChats(true),
      loadDiscover(true),
      App.loadNotes ? App.loadNotes(true) : Promise.resolve(),
      App.loadStories ? App.loadStories(true) : Promise.resolve(),
      App.loadFollowRequests ? App.loadFollowRequests(true) : Promise.resolve(),
      App.loadMessagesSugg ? App.loadMessagesSugg(true) : Promise.resolve(),
    ]);
  };

  // v13: windowed chat - newest PAGE messages on open, older pages on demand
  const PAGE = 25;
  const shown = new Map();        // conversation id -> messages currently rendered
  const historyState = new Map(); // conversation id -> { hasMoreHistory, isLoadingOlder }
  const getHistoryState = (cid) => {
    let st = historyState.get(cid);
    if (!st) {
      st = { hasMoreHistory: true, isLoadingOlder: false };
      historyState.set(cid, st);
    }
    return st;
  };
  const clearTopSpinner = (box) => {
    const root = box || $("#msgs");
    if (root) $$(".loka-older-row", root).forEach((n) => n.remove());
  };

  // v32: per-chat decoded message cache in localStorage for instant 0ms open
  const msgCacheKey = (cid) => "loka_msgs_cache:" + ((S.user && S.user.id) || "") + ":" + cid;
  function readMsgCache(cid) {
    if (!S.user || !cid) return null;
    try {
      const entry = App.pageCache.get("timeline:" + cid);
      if (entry && Array.isArray(entry.data)) return mineOnly(cid, entry.data).filter(m => m && m.id && !isMsgExpired(m));
      const raw = localStorage.getItem(msgCacheKey(cid));
      if (!raw) return null;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return null;
      return mineOnly(cid, arr).filter((m) => m && m.id && !isMsgExpired(m));
    } catch (e) { return null; }
  }
  function writeMsgCache(cid, list) {
    if (!S.user || !cid || !Array.isArray(list)) return;
    try {
      const clean = mineOnly(cid, list)
        .filter((m) => m && m.id && !m.pending && !m.failedSend && !isMsgExpired(m))
        .map((m) => {
          const pl = m.payload ? { ...m.payload } : { k: "text", t: "" };
          delete pl._file;
          if (Array.isArray(pl.items)) pl.items = pl.items.map(({ _file, _localUrl, ...it }) => it);
          return {
            id: m.id,
            conversation_id: m.conversation_id || cid,
            sender_id: m.sender_id,
            created_at: m.created_at,
            edited_at: m.edited_at || null,
            encrypted: !!m.encrypted,
            key_epoch: m.key_epoch || 0,
            payload: pl,
            reactions: Array.isArray(m.reactions) ? m.reactions : [],
            failed: !!m.failed,
            locked: !!m.locked,
          };
        });
      App.pageCache.set("timeline:" + cid, clean);
      localStorage.setItem(msgCacheKey(cid), JSON.stringify(clean));
    } catch (e) { /* storage full: ignore */ }
  }
  function dropMsgCache(cid) {
    if (!S.user) return;
    try {
      if (cid) { localStorage.removeItem(msgCacheKey(cid)); App.pageCache.drop("timeline:" + cid); return; }
      const prefix = "loka_msgs_cache:" + S.user.id + ":";
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) localStorage.removeItem(k);
      }
    } catch (e) { /* ignore */ }
  }

  async function mergeDeltaMessages(chat, messages) {
    const prev = mineOnly(chat.id, msgStore.get(chat.id) || readMsgCache(chat.id) || []);
    const prevById = new Map(prev.map((x) => [x.id, x]));
    const list = await Promise.all(mineOnly(chat.id, messages).map((m) => {
      const hit = prevById.get(m.id);
      if (hit && !hit.failed && !hit.locked && hit.payload && (hit.edited_at || null) === (m.edited_at || null)) {
        return { ...hit, reactions: m.reactions || [], key_epoch: m.key_epoch || hit.key_epoch || 0 };
      }
      return decode(chat, m);
    }));
    const ids = new Set(list.map((x) => x.id));
    // Retain loaded history when refreshing the newest page.
    const firstTime = list.length ? Date.parse(list[0].created_at) : Infinity;
    const older = prev.filter(x => !x.pending && !x.failedSend && !ids.has(x.id) && Date.parse(x.created_at) < firstTime);
    // keep optimistic messages that aren't confirmed yet
    const pending = prev.filter((m) => (m.pending || m.failedSend) && !ids.has(m.id));
    const merged = older.concat(list, pending).sort((a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0));
    msgStore.set(chat.id, merged);
    writeMsgCache(chat.id, merged);
    return merged;
  }

  async function loadMessages(chat, force) {
    const key = "msgs:" + chat.id;
    const messages = await App.swr(
      key,
      async () => (await api.get(`/chats/${chat.id}/messages?limit=${PAGE}`)).messages,
      async (fresh) => {
        if (!Array.isArray(fresh)) return;
        if (fresh.length < PAGE) {
          getHistoryState(chat.id).hasMoreHistory = false;
          if (openId === chat.id) clearTopSpinner();
        }
        const merged = await mergeDeltaMessages(chat, fresh);
        if (openId === chat.id) paintMessages(chat, merged);
      },
      { force, fresh: App.TTL_15M || Infinity, skipFreshRender: true }
    );
    if (Array.isArray(messages) && messages.length < PAGE) {
      getHistoryState(chat.id).hasMoreHistory = false;
      if (openId === chat.id) clearTopSpinner();
    }
    return mergeDeltaMessages(chat, messages);
  }
  async function mergeOlder(chat, raw) {
    const decoded = await Promise.all(mineOnly(chat.id, raw).map((m) => decode(chat, m)));
    const cur = msgStore.get(chat.id) || [], have = new Set(cur.map((x) => x.id));
    const added = decoded.filter((x) => !have.has(x.id));
    if (added.length) {
      const merged = added.concat(cur).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
      msgStore.set(chat.id, merged);
      writeMsgCache(chat.id, merged);
    }
    return added.length;
  }
  async function loadOlder(chat) {
    const st = getHistoryState(chat.id);
    if (st.isLoadingOlder || !st.hasMoreHistory || openId !== chat.id) return;
    const box = $("#msgs");
    if (!box) return;
    const list = msgStore.get(chat.id) || [], n = shown.get(chat.id) || PAGE;
    st.isLoadingOlder = true;
    try {
      if (n >= list.length) {
        const first = list.find((x) => x && x.id && !x.id.startsWith("tmp-"));
        if (!first || list.length < PAGE) {
          st.hasMoreHistory = false;
          clearTopSpinner(box);
          return;
        }
        if (openId === chat.id && !$(".loka-older-row", box)) {
          const topSpin = document.createElement("div");
          topSpin.className = "loka-older-row";
          topSpin.innerHTML = '<div class="loka-ptr-spin" aria-label="Loading older messages"></div>';
          box.prepend(topSpin);
        }
        const res = await api.get(`/chats/${chat.id}/messages?before=${encodeURIComponent(first.created_at)}&limit=${PAGE}`);
        const messages = Array.isArray(res && res.messages) ? res.messages : [];
        if (messages.length < PAGE || messages.length === 0) {
          st.hasMoreHistory = false;
        }
        const addedCount = await mergeOlder(chat, messages);
        if (addedCount === 0) {
          st.hasMoreHistory = false;
        }
      }
      clearTopSpinner(box);
      const all = msgStore.get(chat.id) || [], next = Math.min(n + PAGE, all.length);
      if (next > n && openId === chat.id) {
        const anchorPrev = { scrollHeight: box.scrollHeight, scrollTop: box.scrollTop };
        shown.set(chat.id, next);
        paintMessages(chat, all, { anchorPrev });
      }
    } catch (e) {
      fail(e, "Couldn't load older messages");
    } finally {
      clearTopSpinner(box);
      st.isLoadingOlder = false;
    }
  }
  function wireWindow(chat) {
    const box = $("#msgs");
    if (!box) return;
    let scrollTimer = 0;
    box.addEventListener("scroll", () => {
      if (openId !== chat.id || !box.querySelector(".mrow")) return;
      const st = getHistoryState(chat.id);
      if (!st.hasMoreHistory || st.isLoadingOlder) return;
      const gap = box.scrollHeight - box.scrollTop - box.clientHeight;
      if (box.scrollTop < 140 && gap > 4) {
        if (scrollTimer) clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
          scrollTimer = 0;
          if (openId !== chat.id) return;
          const curGap = box.scrollHeight - box.scrollTop - box.clientHeight;
          if (box.scrollTop < 140 && curGap > 4 && st.hasMoreHistory && !st.isLoadingOlder) {
            loadOlder(chat);
          }
        }, 120);
      } else if (scrollTimer) {
        clearTimeout(scrollTimer);
        scrollTimer = 0;
      }
    }, { passive: true });
  }
  App.prefetchMessages = (n) => Promise.allSettled((S.chats || []).slice(0, n).map((c) => loadMessages(c)));
  App.loadNotes = (force) => App.swr("notes", async () => (await api.get("/notes")).notes, () => {}, { force, fresh: App.TTL_15M || Infinity, skipFreshRender: true });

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
      $("#chat-q", pane).addEventListener("input", App.debounce((e) => { chatQuery = e.target.value.trim(); paintList(); }, 300));
    },
    async show(ctx) {
      const id = ctx.query.get("chat") || ctx.args[0] || null;
      $("#chat-wrap").classList.toggle("has-conv", !!id);
      setInChat(!!id);
      if (S.chats.length || App.cacheGet("chats")) {
        S.chats = App.cacheGet("chats") || S.chats;
        seedPreviews();
        paintList();
        if (S.chats.some((c) => !previews.has(c.id))) {
          computePreviews(S.chats).then(() => { if (!ctx.stale()) { savePreviews(S.chats); paintList(); } }).catch(() => {});
        }
      }
      if (!App.swrIsFresh || !App.swrIsFresh("notes", App.TTL_15M) || !$("#notes-row .nt-item")) paintNotes();
      if (!App.swrIsFresh || !App.swrIsFresh("notes", App.TTL_15M)) {
        App.loadNotes().then(() => { if (!ctx.stale()) paintNotes(); }).catch(() => {});
      }
      if (!App.swrIsFresh || !App.swrIsFresh("stories", App.TTL_15M)) {
        App.loadStories().then(() => { if (!ctx.stale()) paintNotes(); }).catch(() => {});
      }
      if (id) {
        const c = find(id);
        if (!c) $("#conv").innerHTML = '<div class="spinner"></div>';
        else if (openId !== id || !$("#msgs")) openConv(c, ctx);   // already open: don't rebuild it
        else if (!App.swrIsFresh || !App.swrIsFresh("msgs:" + c.id, App.TTL_15M)) {
          loadMessages(c).then((list) => { if (openId === c.id) paintMessages(c, list); }).catch(() => {});
        }
      } else { openId = null; paintEmptyConv(); }
      if (!S.chats.length || !App.swrIsFresh || !App.swrIsFresh("chats", App.TTL_15M)) {
        await loadChats();
        if (ctx.stale()) return;
      }
      startChatPresence();
      if (id) { const c = find(id); if (!c) { App.go("/messages"); return; } if (openId !== id || !$("#msgs")) openConv(c, ctx); }
    },
    hide() { stopChatPresence(); setInChat(false); },   // v7: leaving Messages restores the bottom nav + top bar
  };
  function paintEmptyConv() {
    const c = $("#conv"); if (!c) return;
    c.innerHTML = `<div class="conv-empty"><div>${icon("lock")}<h3>Your messages</h3><p>Chats are end-to-end encrypted.<br>Pick a conversation or send a new message.</p><button class="btn primary" data-action="new-chat">Send message</button></div></div>`;
    if (App.syncSeasonFx) App.syncSeasonFx("", c);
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
    setHtml(row, item(S.user, true) + sorted.map((u) => item(u, false)).join(""));
  }
  // ---------- music (iTunes Search API: free, no key, 30 s .m4a previews) ----------
  const okHost = (u) => { try { const x = new URL(u); const h = x.hostname.toLowerCase(); return x.protocol === "https:" && (h === "api.audius.co" || h === "apple.com" || h.endsWith(".apple.com") || h.endsWith(".mzstatic.com")); } catch (e) { return false; } };
  /** Validates a track coming from the network (notes, messages): only https Apple preview/artwork hosts are playable. */
  const safeTrack = (t) => (t && t.title && okHost(t.url) ? { title: String(t.title).slice(0, 80), artist: String(t.artist || "").slice(0, 80), url: t.url, cover: t.cover && okHost(t.cover) ? t.cover : "", ...(Number(t.len) > 0 ? { start: Math.max(0, Math.min(3600, Number(t.start) || 0)), len: Math.max(3, Math.min(600, Number(t.len))) } : {}) } : null);
  App.safeTrack = safeTrack;
  async function itunesSearch(q, opts) {
    const o = opts || {};
    const res = await fetch("https://itunes.apple.com/search?media=music&entity=song&limit=12&term=" + encodeURIComponent(q), o.signal ? { signal: o.signal } : undefined);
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
    let results = [], seq = 0, trkAc = null;
    const paint = () => {
      list.innerHTML = results.length ? results.map((t, i) => `<div class="trk-row" data-i="${i}">${coverHtml(t)}<div class="grow"><b class="ellipsis" style="display:block">${esc(t.title)}</b><div class="muted small ellipsis">${esc(t.artist)}</div></div>
        <button type="button" class="btn sm" data-trk="play" aria-label="Preview">${icon("play")}</button><button type="button" class="btn sm primary" data-trk="pick">${esc(actionLabel)}</button></div>`).join("") : '<p class="muted small center" style="padding:14px 0">No songs found.</p>';
    };
    input.addEventListener("input", App.debounce(async () => {
      const q = input.value.trim(), my = ++seq;
      if (trkAc) { try { trkAc.abort(); } catch (_) {} trkAc = null; }
      if (q.length < 2) { list.innerHTML = '<p class="muted small">Search for a song to add a 30-second preview.</p>'; return; }
      trkAc = new AbortController();
      const sig = trkAc.signal;
      list.innerHTML = '<div class="spinner"></div>';
      try { const r = await itunesSearch(q, { signal: sig }); if (my !== seq || sig.aborted) return; results = r; paint(); }
      catch (e) { if (my === seq && (!e || e.name !== "AbortError")) list.innerHTML = `<p class="muted small center" style="padding:14px 0">${esc(App.errText(e))}</p>`; }
    }, 300));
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

  // Notes UI actions (note-menu, note-new, note-view, note-del) are owned singly by v23.js.

  // ---------- chat theme + details panel (Direct, Channel Info, Group Info) ----------
  const THEMES = [["aurora", "Digital Aurora", "linear-gradient(135deg,#00F0FF 0%,#2E6BFF 50%,#A833FF 100%)"], ["sky", "Classic Sky", "#38BDF8"], ["mono", "Monochrome", "#FFFFFF"], ["indigo", "Midnight Indigo", "linear-gradient(135deg,#6366F1,#4338CA)"], ["rose", "Crimson Rose", "#F43F5E"], ["mint", "Emerald Mint", "#10B981"], ["violet", "Royal Violet", "#A855F7"], ["amber", "Amber Sunset", "linear-gradient(135deg,#F59E0B,#EF4444)"], ["forest", "Forest Green", "linear-gradient(135deg,#047857,#10B981)"], ["teal", "Ocean Teal", "linear-gradient(135deg,#0F766E,#0EA5E9)"], ["neon", "Neon Punch", "linear-gradient(135deg,#22D3EE,#E879F9)"], ["dual", "Dual-Color", "linear-gradient(135deg,#38BDF8,#FF3B6B)"]];
  const themeKey = (id) => "loka_chat_theme:" + id;
  function getTheme(id) { try { const t = localStorage.getItem(themeKey(id)); return THEMES.some((x) => x[0] === t) ? t : "aurora"; } catch (e) { return "aurora"; } }

  const DISAPPEAR_OPTS = [[0, "Off"], [86400, "24 hours"], [604800, "7 days"], [7776000, "90 days"]];
  const disappearLabel = (sec) => (DISAPPEAR_OPTS.find(([s]) => s === Number(sec || 0)) || [0, "Off"])[1];
  const MEDIA_VIS_OPTS = [["default", "Default (Yes)"], ["show", "Show in gallery"], ["hide", "Hide from gallery"]];
  const mediaVisLabel = (v) => (MEDIA_VIS_OPTS.find(([k]) => k === (v || "default")) || MEDIA_VIS_OPTS[0])[1];

  function collectMediaLinksDocs(chat) {
    const list = msgStore.get(chat.id) || [];
    const media = [], links = [], docs = [];
    let totalBytes = 0;
    list.forEach((m) => {
      const pl = m.payload || {}, url = m.localUrl || attCache.get(pl.p) || (/^https:\/\//.test(pl.u || "") ? pl.u : "");
      if (pl.s) totalBytes += Number(pl.s) || 0;
      if (pl.k === "image" && url) media.push({ k: "image", url, mid: m.id, s: pl.s || 0 });
      else if (pl.k === "video" && url) media.push({ k: "video", url, mid: m.id, s: pl.s || 0 });
      else if (pl.k === "album" && Array.isArray(pl.items)) {
        pl.items.forEach((it) => {
          const iu = it._localUrl || attCache.get(it.p) || (/^https:\/\//.test(it.u || "") ? it.u : "");
          if (it.s) totalBytes += Number(it.s) || 0;
          if (iu) media.push({ k: it.k === "video" ? "video" : "image", url: iu, mid: m.id, s: it.s || 0 });
        });
      }
      else if (pl.k === "share" && /^https:\/\//.test(pl.th || "")) media.push({ k: "share", url: pl.th, pid: pl.pid || "", fmt: pl.fmt || "", ty: pl.ty || "" });
      else if (pl.k === "doc") docs.push({ mid: m.id, name: pl.n || "Document", size: pl.s || 0, url, path: pl.p || "" });
      if (pl.k === "text" && pl.t) {
        (pl.t.match(/https?:\/\/[^\s<>"']+/g) || []).forEach((u) => links.push({ url: u, at: m.created_at }));
      }
    });
    return {
      media: media.reverse(),
      links: links.reverse(),
      docs: docs.reverse(),
      totalBytes,
      fileCount: media.length + docs.length,
    };
  }

  function wireStickyInfoHead(drawer) {
    const scroller = $(".loka-info-scroll", drawer);
    const sticky = $(".loka-info-sticky-head", drawer);
    if (!scroller || !sticky) return;
    const onScroll = () => sticky.classList.toggle("stuck", scroller.scrollTop > 118);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  function openEditChatMetaModal(chat, onSaved) {
    const isCh = chat.type === "channel";
    const m = modal(`<h3>${isCh ? "Edit channel" : "Edit group"}</h3>
      <form data-form="loka-edit-chat" data-id="${esc(chat.id)}">
        <div class="field"><label>${isCh ? "Channel name" : "Group name"}</label><input name="title" maxlength="60" value="${esc(chat.title || "")}" required></div>
        <div class="field"><label>${isCh ? "Channel bio / description" : "Group description"}</label><textarea name="description" maxlength="300" rows="3" placeholder="${isCh ? "What is this channel about?" : "Add group description..."}">${esc(chat.description || "")}</textarea></div>
        <div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn primary">Save</button></div>
      </form>`);
    m._onSaved = onSaved;
  }

  App.forms["loka-edit-chat"] = async (form, data) => {
    const id = form.dataset.id, chat = find(id);
    if (!chat) return;
    const title = (data.title || "").trim();
    const description = (data.description || "").trim();
    if (!title) throw new Error("Name cannot be empty");
    if (App.channelMeta) await App.channelMeta.updateSettings(id, { title, description });
    chat.title = title;
    chat.description = description;
    const top = App.topModal();
    const cb = top && top._onSaved;
    App.closeAllModals();
    paintList();
    if (openId === id) {
      const hTitle = $(".conv-head .loka-head-meta b, .conv-head .grow b");
      if (hTitle) hTitle.textContent = titleOf(chat);
    }
    if (cb) cb();
    toast(chat.type === "channel" ? "Channel updated" : "Group updated");
  };

  function openReportChatModal(chat) {
    const label = chat.type === "channel" ? "Report channel" : "Report group";
    const reasons = [["spam", "Spam or misleading"], ["harassment", "Harassment or abuse"], ["hate", "Hate speech"], ["violence", "Violence or threats"], ["nudity", "Nudity or sexual content"], ["scam", "Scam or fraud"], ["impersonation", "Impersonation"], ["other", "Other"]];
    modal(`<h3>${label}</h3>
      <p class="muted small">Tell us why you are reporting <b>${esc(chat.title || "this chat")}</b>.</p>
      <form data-form="loka-report-chat" data-id="${esc(chat.id)}">
        <div class="field"><label>Reason</label><select name="reason">${reasons.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></div>
        <div class="field"><label>Details (optional)</label><textarea name="details" maxlength="500" rows="3" placeholder="Additional context..."></textarea></div>
        <div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn danger">Submit report</button></div>
      </form>`);
  }

  App.forms["loka-report-chat"] = async (form, data) => {
    const id = form.dataset.id;
    await api.post(`/v25/channels/${encodeURIComponent(id)}/report`, { reason: data.reason || "other", details: (data.details || "").trim() });
    App.closeAllModals();
    toast("Report submitted. Thank you for keeping Aurora safe.");
  };

  // ---------- Channel Info Page (Screenshot 2) ----------
  function openChannelInfo(chat) {
    App.closeDrawers();
    const render = (drawer) => {
      if (!drawer || !drawer.isConnected) return;
      const st = getChSettings(chat.id);
      const canManage = isManager(chat);
      const cnt = memberCountOf(chat);
      const id = esc(chat.id);
      const created = formatDDMMYYYY(chat.created_at || (getChMeta(chat.id) && getChMeta(chat.id).created_at));
      const bio = (chat.description || "").trim();
      const body = $(".loka-info-scroll", drawer);
      const keepTop = body ? body.scrollTop : 0;

      drawer.innerHTML = `<div class="loka-info-scroll">
        <div class="loka-info-sticky-head">
          <button type="button" class="icon-btn" data-action="close-drawer" aria-label="Back">${icon("back")}</button>
          <div class="loka-sticky-ident">${avatarOf(chat, "s")}<b class="ellipsis">${esc(titleOf(chat))}</b></div>
          <button type="button" class="icon-btn" data-action="ch-info-menu" data-id="${id}" aria-label="Channel options">${SVGI.moreV}</button>
        </div>

        <div class="loka-info-hero">
          <div class="loka-info-av-wrap">
            ${avatarOf(chat, "xl")}
            ${canManage ? `<button type="button" class="loka-pfp-edit-btn" data-action="ch-edit-pic" data-id="${id}" aria-label="Change channel picture">${SVGI.pencil}</button>` : ""}
          </div>
          <h2 class="loka-info-name">${esc(titleOf(chat))}</h2>
          <div class="loka-info-sub">Channel · ${esc(followerLabel(cnt))}</div>

          <div class="loka-info-acts acts-4">
            <button type="button" class="loka-act-pill on" data-action="ch-follow-toggle" data-id="${id}">
              <span>${SVGI.check}</span><b>Following</b>
            </button>
            <button type="button" class="loka-act-pill" data-action="ch-forward-info" data-id="${id}">
              <span>${SVGI.forwardDbl}</span><b>Forward</b>
            </button>
            <button type="button" class="loka-act-pill" data-action="ch-share-link" data-id="${id}">
              <span>${SVGI.share}</span><b>Share</b>
            </button>
            <button type="button" class="loka-act-pill" data-action="ci-search" data-id="${id}">
              <span>${SVGI.search}</span><b>Search</b>
            </button>
          </div>
        </div>

        <div class="loka-info-card">
          ${bio ? `<p class="loka-info-bio">${esc(bio)}</p>` : canManage ? `<button type="button" class="loka-cyan-link" data-action="ch-edit-meta" data-id="${id}">Add channel description</button>` : `<p class="loka-info-bio muted">Public broadcast channel</p>`}
          <div class="loka-info-created muted small">Created on ${esc(created)}</div>
        </div>

        <div class="loka-info-card">
          <button type="button" class="loka-set-row" role="switch" aria-checked="${!!st.muted}" data-action="ch-mute-toggle" data-id="${id}">
            <span class="loka-set-ico">${st.muted ? SVGI.bellOff : SVGI.bell}</span>
            <span class="grow"><b>Mute notifications</b><small>${st.muted ? "Muted across your devices" : "Receiving channel updates"}</small></span>
            <span class="v25-sw"></span>
          </button>
          <button type="button" class="loka-set-row" data-action="ch-public-toggle" data-id="${id}">
            <span class="loka-set-ico">${SVGI.globe}</span>
            <span class="grow"><b>${st.public_channel !== false ? "Public channel" : "Private channel"}</b><small>${st.public_channel !== false ? "Anyone can find this channel and see what has been shared." : "Only invited followers can view this channel."}</small></span>
            <span class="loka-set-chev">${SVGI.chevR}</span>
          </button>
          <button type="button" class="loka-set-row" data-action="ch-privacy-sheet" data-id="${id}">
            <span class="loka-set-ico">${icon("shield")}</span>
            <span class="grow"><b>Profile privacy</b><small>${st.profile_privacy !== false ? "Your profile details and number are hidden from other followers." : "Standard profile visibility."}</small></span>
            <span class="loka-set-chev">${SVGI.chevR}</span>
          </button>
        </div>

        <div class="loka-info-card">
          <button type="button" class="loka-set-row" data-action="ch-clear-media" data-id="${id}">
            <span class="loka-set-ico">${icon("image")}</span>
            <span class="grow"><b>Clear media files</b><small>Free up cached media from this device</small></span>
          </button>
        </div>

        <div class="loka-info-card danger-card">
          <button type="button" class="loka-set-row danger-t" data-action="leave-chat" data-id="${id}">
            <span class="loka-set-ico">${icon("logout")}</span>
            <span class="grow"><b>Unfollow channel</b></span>
          </button>
          <button type="button" class="loka-set-row danger-t" data-action="ch-report" data-id="${id}">
            <span class="loka-set-ico">${icon("flag")}</span>
            <span class="grow"><b>Report channel</b></span>
          </button>
        </div>
      </div>`;

      const nextBody = $(".loka-info-scroll", drawer);
      if (nextBody && keepTop) nextBody.scrollTop = keepTop;
      wireStickyInfoHead(drawer);
    };

    const dr = App.drawer("", { cls: "info loka-info-drawer" });
    dr.el.dataset.kind = "channel";
    dr.el.dataset.chatId = chat.id;
    dr.el._rerender = () => render(dr.el);
    render(dr.el);
    if (App.channelMeta) App.channelMeta.refresh().then(() => { if (dr.el.isConnected) render(dr.el); }).catch(() => {});
  }

  // ---------- Group Info Page With Strict Tab Separation (Screenshots 4, 5, 6) ----------
  function openGroupInfo(chat, initialTab) {
    App.closeDrawers();
    let activeTab = ["members", "media", "settings"].includes(initialTab) ? initialTab : "members";
    let memQuery = "";
    let showAllMembers = false;
    let showMemSearch = false;
    let mediaFilter = "all";

    const renderTabBody = (drawer) => {
      const body = $("#loka-grp-tabbody", drawer);
      if (!body) return;
      const st = getChSettings(chat.id);
      const canManage = isManager(chat);
      const id = esc(chat.id);

      // STRICT TAB SEPARATION: ONLY the selected tab renders inside #loka-grp-tabbody
      if (activeTab === "members") {
        const rawMembers = (chat.members || []).slice();
        const isSelf = (u) => u && S.user && u.id === S.user.id;
        const isAdm = (u) => u && (["owner", "admin"].includes(String(u.role || "").toLowerCase()) || chat.creator_id === u.id);
        rawMembers.sort((a, b) => (isSelf(b) ? 1 : 0) - (isSelf(a) ? 1 : 0) || (isAdm(b) ? 1 : 0) - (isAdm(a) ? 1 : 0));

        const q = memQuery.trim().toLowerCase();
        const filtered = q
          ? rawMembers.filter((u) => ((u.display_name || "") + " " + (u.username || "") + " " + (u.bio || "")).toLowerCase().includes(q))
          : rawMembers;
        const limit = q || showAllMembers ? filtered.length : 8;
        const shownList = filtered.slice(0, limit);

        body.innerHTML = `<div class="loka-grp-tabpane" data-tab-pane="members">
          <div class="loka-mem-head">
            <span>${rawMembers.length} ${rawMembers.length === 1 ? "member" : "members"}</span>
            <button type="button" class="icon-btn sm" data-grp-act="toggle-search" aria-label="Search members">${SVGI.search}</button>
          </div>
          ${showMemSearch ? `<div class="loka-mem-search"><input type="search" id="loka-mem-q" value="${esc(memQuery)}" placeholder="Search members..." autocomplete="off"></div>` : ""}
          <div class="loka-info-card">
            ${canManage ? `<button type="button" class="loka-mem-add" data-grp-act="add-members">
              <span class="loka-add-ic">${SVGI.userPlus}</span><span class="grow"><b>Add members</b><small>Invite people to this encrypted group</small></span>
            </button>` : ""}
            ${shownList.map((u) => {
              const self = isSelf(u);
              const adm = isAdm(u);
              const sub = (u.bio || "").trim() || ("@" + (u.username || "member"));
              return `<div class="loka-mem-row" ${self ? "" : `data-grp-act="member-tap" data-uid="${esc(u.id)}" data-user="${esc(u.username || "")}" data-role="${esc(u.role || "member")}"`}>
                ${avatar(u, "m")}
                <div class="grow">
                  <div class="loka-mem-top"><b>${self ? "You" : esc(u.display_name || u.username || "Member")}</b>${adm ? `<span class="loka-admin-badge">Group Admin</span>` : ""}</div>
                  <div class="loka-mem-sub ellipsis">${esc(sub)}</div>
                </div>
              </div>`;
            }).join("") || '<p class="muted small center" style="padding:18px">No matching members.</p>'}
            ${!q && filtered.length > 8 && !showAllMembers ? `<button type="button" class="loka-see-all" data-grp-act="see-all">See all (${filtered.length})</button>` : ""}
          </div>
        </div>`;

        const qInp = $("#loka-mem-q", body);
        if (qInp) {
          qInp.focus();
          qInp.setSelectionRange(qInp.value.length, qInp.value.length);
          qInp.addEventListener("input", App.debounce((e) => { memQuery = e.target.value; renderTabBody(drawer); }, 300));
        }
        return;
      }

      if (activeTab === "media") {
        const data = collectMediaLinksDocs(chat);
        const showM = mediaFilter === "all" || mediaFilter === "media";
        const showL = mediaFilter === "all" || mediaFilter === "links";
        const showD = mediaFilter === "all" || mediaFilter === "docs";
        body.innerHTML = `<div class="loka-grp-tabpane" data-tab-pane="media">
          <div class="loka-mem-head">
            <span>Media, links and docs</span>
            <span class="muted small">${data.fileCount + data.links.length} items</span>
          </div>
          <div class="loka-media-chips">
            ${[["all", "All"], ["media", `Media (${data.media.length})`], ["links", `Links (${data.links.length})`], ["docs", `Docs (${data.docs.length})`]].map(([k, lbl]) =>
              `<button type="button" class="${mediaFilter === k ? "on" : ""}" data-grp-act="mfilter" data-mf="${k}">${lbl}</button>`
            ).join("")}
          </div>
          ${showM && data.media.length ? `<div class="loka-media-grid">${data.media.slice(0, 36).map((item) =>
            item.k === "video"
              ? `<button type="button" class="loka-media-tile" data-action="m-jump" data-mid="${esc(item.mid)}"><video src="${esc(item.url)}" muted preload="metadata"></video><span class="loka-tile-tag">${icon("play")}</span></button>`
              : item.k === "share"
                ? `<button type="button" class="loka-media-tile" data-action="open-shared" data-pid="${esc(item.pid)}" data-fmt="${esc(item.fmt)}" data-ty="${esc(item.ty)}"><img src="${esc(item.url)}" alt="" loading="lazy"></button>`
                : `<button type="button" class="loka-media-tile" data-action="m-jump" data-mid="${esc(item.mid)}"><img src="${esc(item.url)}" alt="" loading="lazy"></button>`
          ).join("")}</div>` : ""}
          ${showD && data.docs.length ? `<div class="loka-info-card">${data.docs.map((d) => `<button type="button" class="loka-set-row" data-action="att-doc-dl" data-mid="${esc(d.mid)}">
            <span class="loka-set-ico">${SVGI.document}</span>
            <span class="grow"><b class="ellipsis">${esc(d.name)}</b><small>${esc(formatBytes(d.size))}</small></span>
            <span class="loka-set-chev">${SVGI.download}</span>
          </button>`).join("")}</div>` : ""}
          ${showL && data.links.length ? `<div class="loka-info-card">${data.links.map((l) => `<a class="loka-set-row" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">
            <span class="loka-set-ico">${SVGI.globe}</span>
            <span class="grow"><b class="ellipsis">${esc(l.url)}</b><small>${App.timeAgo(l.at)}</small></span>
            <span class="loka-set-chev">${SVGI.chevR}</span>
          </a>`).join("")}</div>` : ""}
          ${(!showM || !data.media.length) && (!showD || !data.docs.length) && (!showL || !data.links.length) ? `<div class="loka-info-card"><p class="muted small center" style="padding:20px 12px">No media, links, or docs shared yet.</p></div>` : ""}
        </div>`;
        return;
      }

      // activeTab === "settings" — ALL Group Settings live STRICTLY inside this tab
      const epoch = currentEpoch(chat) || chat.key_epoch || 1;
      body.innerHTML = `<div class="loka-grp-tabpane" data-tab-pane="settings">
        <div class="loka-info-card">
          <button type="button" class="loka-set-row" role="switch" aria-checked="${!st.muted}" data-action="ch-mute-toggle" data-mute-mode="on" data-id="${id}">
            <span class="loka-set-ico">${st.muted ? SVGI.bellOff : SVGI.bell}</span>
            <span class="grow"><b>Notifications</b><small>${st.muted ? "Muted on your account" : "All messages"}</small></span>
            <span class="v25-sw"></span>
          </button>
          <button type="button" class="loka-set-row" role="switch" aria-checked="${st.group_reactions !== false}" data-action="grp-reactions-toggle" data-id="${id}">
            <span class="loka-set-ico">${SVGI.smile}</span>
            <span class="grow"><b>Group reactions</b><small>${st.group_reactions !== false ? "Members can react to messages" : "Reactions turned off"}</small></span>
            <span class="v25-sw"></span>
          </button>
          <button type="button" class="loka-set-row" data-action="grp-media-vis" data-id="${id}">
            <span class="loka-set-ico">${SVGI.gallery}</span>
            <span class="grow"><b>Media visibility</b><small>${esc(mediaVisLabel(st.media_visibility))}</small></span>
            <span class="loka-set-chev">${SVGI.chevR}</span>
          </button>
          <button type="button" class="loka-set-row" data-action="grp-customize" data-id="${id}">
            <span class="loka-set-ico">${SVGI.palette}</span>
            <span class="grow"><b>Theme &amp; wallpaper</b><small>Customize bubble colors &amp; backdrop</small></span>
            <span class="loka-set-chev">${SVGI.chevR}</span>
          </button>
        </div>

        <div class="loka-info-card">
          <button type="button" class="loka-set-row" data-action="grp-encryption" data-id="${id}">
            <span class="loka-set-ico">${icon("lock")}</span>
            <span class="grow"><b>Encryption</b><small>Messages and calls are end-to-end encrypted (Epoch ${epoch})</small></span>
            <span class="loka-set-chev">${SVGI.chevR}</span>
          </button>
          <button type="button" class="loka-set-row" data-action="grp-disappear" data-id="${id}">
            <span class="loka-set-ico">${icon("clock")}</span>
            <span class="grow"><b>Disappearing messages</b><small>${esc(disappearLabel(st.disappearing_sec))}</small></span>
            <span class="loka-set-chev">${SVGI.chevR}</span>
          </button>
          <button type="button" class="loka-set-row" role="switch" aria-checked="${!!st.chat_lock}" data-action="grp-lock-toggle" data-id="${id}">
            <span class="loka-set-ico">${icon("shield")}</span>
            <span class="grow"><b>Chat lock</b><small>${st.chat_lock ? "Locked when opening this chat" : "Lock and protect this chat"}</small></span>
            <span class="v25-sw"></span>
          </button>
          <button type="button" class="loka-set-row" role="switch" aria-checked="${!!st.restricted_chat}" data-action="grp-restrict-toggle" data-id="${id}">
            <span class="loka-set-ico">${SVGI.ban}</span>
            <span class="grow"><b>Restricted chat</b><small>${st.restricted_chat ? "Forwarding &amp; alerts restricted" : "Standard group permissions"}</small></span>
            <span class="v25-sw"></span>
          </button>
        </div>

        <div class="loka-info-card danger-card">
          <button type="button" class="loka-set-row" data-action="v25-clear-chat" data-id="${id}">
            <span class="loka-set-ico">${icon("trash")}</span>
            <span class="grow"><b>Clear chat</b><small>Remove messages from this conversation</small></span>
          </button>
          <button type="button" class="loka-set-row danger-t" data-action="leave-chat" data-id="${id}">
            <span class="loka-set-ico">${icon("logout")}</span>
            <span class="grow"><b>Exit group</b></span>
          </button>
          <button type="button" class="loka-set-row danger-t" data-action="ch-report" data-id="${id}">
            <span class="loka-set-ico">${icon("flag")}</span>
            <span class="grow"><b>Report group</b></span>
          </button>
        </div>
      </div>`;
    };

    const renderShell = (drawer) => {
      if (!drawer || !drawer.isConnected) return;
      const canManage = isManager(chat);
      const cnt = memberCountOf(chat);
      const id = esc(chat.id);
      const desc = (chat.description || "").trim();
      const scroller = $(".loka-info-scroll", drawer);
      const keepTop = scroller ? scroller.scrollTop : 0;

      drawer.innerHTML = `<div class="loka-info-scroll">
        <div class="loka-info-sticky-head">
          <button type="button" class="icon-btn" data-action="close-drawer" aria-label="Back">${icon("back")}</button>
          <div class="loka-sticky-ident">${avatarOf(chat, "s")}<b class="ellipsis">${esc(titleOf(chat))}</b></div>
          <button type="button" class="icon-btn" data-action="grp-head-menu" data-id="${id}" aria-label="Group options">${SVGI.moreV}</button>
        </div>

        <div class="loka-info-hero">
          <div class="loka-info-av-wrap">
            ${avatarOf(chat, "xl")}
            ${canManage ? `<button type="button" class="loka-pfp-edit-btn" data-action="ch-edit-pic" data-id="${id}" aria-label="Change group picture">${SVGI.pencil}</button>` : ""}
          </div>
          <h2 class="loka-info-name">${esc(titleOf(chat))}</h2>
          <div class="loka-info-sub">Group · ${cnt} ${cnt === 1 ? "member" : "members"}</div>
          ${desc
            ? `<button type="button" class="loka-info-bio-btn" ${canManage ? `data-action="ch-edit-meta" data-id="${id}"` : ""}>${esc(desc)}</button>`
            : `<button type="button" class="loka-cyan-link" data-action="ch-edit-meta" data-id="${id}">Add group description</button>`}

          <div class="loka-info-acts acts-3">
            <button type="button" class="loka-act-pill" data-action="v26-gcall" data-id="${id}">
              <span>${SVGI.voice}</span><b>Voice</b>
            </button>
            <button type="button" class="loka-act-pill" data-action="v26-gvcall" data-id="${id}">
              <span>${SVGI.video}</span><b>Video</b>
            </button>
            <button type="button" class="loka-act-pill" data-action="ci-search" data-id="${id}">
              <span>${SVGI.search}</span><b>Search</b>
            </button>
          </div>
        </div>

        <div class="loka-info-tabs" role="tablist">
          ${[["members", "Members"], ["media", "Media"], ["settings", "Settings"]].map(([t, label]) =>
            `<button type="button" role="tab" aria-selected="${activeTab === t}" class="${activeTab === t ? "on" : ""}" data-grp-tab="${t}">${label}</button>`
          ).join("")}
        </div>

        <div id="loka-grp-tabbody"></div>
      </div>`;

      renderTabBody(drawer);
      const nextScroller = $(".loka-info-scroll", drawer);
      if (nextScroller && keepTop) nextScroller.scrollTop = keepTop;
      wireStickyInfoHead(drawer);
    };

    const dr = App.drawer("", { cls: "info loka-info-drawer" });
    dr.el.dataset.kind = "group";
    dr.el.dataset.chatId = chat.id;
    dr.el._rerender = () => renderShell(dr.el);
    dr.el._rerenderTab = () => renderTabBody(dr.el);

    dr.el.addEventListener("click", (e) => {
      const tb = e.target.closest("[data-grp-tab]");
      if (tb) {
        activeTab = tb.dataset.grpTab;
        $$("[data-grp-tab]", dr.el).forEach((b) => {
          const on = b === tb;
          b.classList.toggle("on", on);
          b.setAttribute("aria-selected", String(on));
        });
        renderTabBody(dr.el);
        return;
      }
      const act = e.target.closest("[data-grp-act]");
      if (!act) return;
      const k = act.dataset.grpAct;
      if (k === "toggle-search") { showMemSearch = !showMemSearch; if (!showMemSearch) memQuery = ""; renderTabBody(dr.el); }
      else if (k === "see-all") { showAllMembers = true; renderTabBody(dr.el); }
      else if (k === "mfilter") { mediaFilter = act.dataset.mf || "all"; renderTabBody(dr.el); }
      else if (k === "add-members") openAddMembersSheet(chat, () => renderShell(dr.el));
      else if (k === "member-tap") openMemberActionSheet(chat, act.dataset, () => renderShell(dr.el));
    });

    renderShell(dr.el);
    if (App.channelMeta) App.channelMeta.refresh().then(() => { if (dr.el.isConnected) renderShell(dr.el); }).catch(() => {});
  }

  function openAddMembersSheet(chat, onAdded) {
    const existing = new Set((chat.members || []).map((m) => m.username));
    const picked = new Set();
    let results = [];
    const m = modal(`<h3>Add members</h3>
      <input type="search" id="loka-add-q" placeholder="Search @username or name..." autocomplete="off">
      <div class="loka-add-list"></div>
      <div class="modal-actions"><button type="button" class="btn primary block" id="loka-add-go" disabled>Add to group</button></div>`, { cls: "sheet11", noFocus: true });
    const listBox = $(".loka-add-list", m.el), btn = $("#loka-add-go", m.el), qInp = $("#loka-add-q", m.el);
    const paint = () => {
      listBox.innerHTML = results.map((u) => {
        const on = picked.has(u.username);
        return `<button type="button" class="user-row loka-pick-row ${on ? "on" : ""}" data-u="${esc(u.username)}">
          ${avatar(u, "s")}<div class="grow"><b>${esc(u.display_name || u.username)}</b><div class="muted small">@${esc(u.username)}</div></div>
          <span class="v17-check ${on ? "on" : ""}">${on ? SVGI.check : ""}</span>
        </button>`;
      }).join("") || '<p class="muted small center" style="padding:18px">Search people to add to this group.</p>';
      btn.disabled = !picked.size;
      btn.textContent = picked.size ? `Add (${picked.size}) to group` : "Add to group";
    };
    api.get("/users/following").then((r) => {
      results = (r.users || []).filter((u) => !existing.has(u.username) && u.username !== S.user.username);
      paint();
    }).catch(() => paint());
    let addAc = null;
    qInp.addEventListener("input", App.debounce(async () => {
      const q = qInp.value.trim();
      if (addAc) { try { addAc.abort(); } catch (_) {} addAc = null; }
      if (q.length < 2) return;
      addAc = new AbortController();
      const sig = addAc.signal;
      try {
        const r = await api.get("/users/search?q=" + encodeURIComponent(q), { signal: sig });
        if (sig.aborted) return;
        results = (r.users || []).filter((u) => !u.is_me && !existing.has(u.username));
        paint();
      } catch (e) { /* ignore */ }
    }, 300));
    listBox.addEventListener("click", (e) => {
      const row = e.target.closest("[data-u]"); if (!row) return;
      const u = row.dataset.u;
      picked.has(u) ? picked.delete(u) : picked.add(u);
      paint();
    });
    btn.addEventListener("click", () => App.busy(btn, async () => {
      const res = await api.post(`/e2ee/chats/${encodeURIComponent(chat.id)}/members`, { usernames: Array.from(picked) });
      await loadChats(true);
      if (App.channelMeta) await App.channelMeta.refresh();
      const updated = find(chat.id);
      if (updated) Object.assign(chat, updated);
      m.close();
      toast(res.added && res.added.length ? `Added ${res.added.length} member${res.added.length === 1 ? "" : "s"}` : "No new members added");
      if (onAdded) onAdded();
    }));
  }

  function openMemberActionSheet(chat, ds, onChanged) {
    const targetId = ds.uid, uname = ds.user, curRole = String(ds.role || "member").toLowerCase();
    const mgr = isManager(chat), isTargetAdmin = curRole === "admin" || curRole === "owner";
    const m = modal(`<h3>@${esc(uname || "member")}</h3><div class="v22-opts">
      <button type="button" data-ma="profile">${icon("user")}<span>View profile</span></button>
      <button type="button" data-ma="dm">${SVGI.send}<span>Message @${esc(uname)}</span></button>
      ${mgr && curRole !== "owner" ? `<button type="button" data-ma="role">${icon("shield")}<span>${isTargetAdmin ? "Dismiss as admin" : "Make group admin"}</span></button>
      <button type="button" class="danger-t" data-ma="remove">${icon("trash")}<span>Remove from group</span></button>` : ""}
    </div>`, { cls: "sheet11", noFocus: true });
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-ma]"); if (!b) return;
      const a = b.dataset.ma;
      if (a === "profile") { m.close(); App.closeDrawers(); App.openProfile(uname); }
      else if (a === "dm") { m.close(); App.closeDrawers(); App.actions.dm({ dataset: { user: uname } }); }
      else if (a === "role") {
        const nextRole = isTargetAdmin ? "member" : "admin";
        await App.busy(b, async () => {
          await api.post(`/v25/channels/${encodeURIComponent(chat.id)}/members/${encodeURIComponent(targetId)}/role`, { role: nextRole });
          const mem = (chat.members || []).find((x) => x.id === targetId);
          if (mem) mem.role = nextRole;
          m.close();
          toast(nextRole === "admin" ? `@${uname} is now a Group Admin` : `@${uname} is no longer an admin`);
          if (onChanged) onChanged();
        });
      } else if (a === "remove") {
        if (!(await App.confirm(`Remove @${uname}?`, "They will be removed from this group and stop receiving new messages.", "Remove", true))) return;
        await App.busy(b, async () => {
          await api.del(`/e2ee/chats/${encodeURIComponent(chat.id)}/members/${encodeURIComponent(targetId)}`);
          chat.members = (chat.members || []).filter((x) => x.id !== targetId);
          chat.member_count = Math.max(1, (chat.member_count || chat.members.length + 1) - 1);
          m.close();
          toast(`Removed @${uname}`);
          if (onChanged) onChanged();
        });
      }
    });
  }

  App.actions["open-chat-info"] = (el) => App.actions["chat-info"](el);
  App.actions["chat-info"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    if (chat.type === "channel") { openChannelInfo(chat); return; }
    if (chat.type === "group") { openGroupInfo(chat, el.dataset.tab); return; }

    // 1:1 Direct chat details drawer (clean Media-only body + top Options action)
    const o = other(chat);
    const id = esc(chat.id);
    const { media } = collectMediaLinksDocs(chat);
    App.drawer(`<h3 class="d-title">Details</h3><div class="d-body">
      <div class="info-head">${avatarOf(chat, "xl")}<b>${esc(titleOf(chat))}</b><span class="muted small">@${esc(o.username || "")}</span></div>
      <div class="ci-acts">
        <button type="button" data-action="open-profile" data-user="${esc(o.username || "")}">${icon("user")}Profile</button>
        <button type="button" data-action="v21-call" data-id="${id}">${SVGI.voice}Audio</button>
        <button type="button" data-action="ci-search" data-id="${id}">${icon("search")}Search</button>
        <button type="button" data-action="ci-options" data-id="${id}">${SVGI.sliders}Options</button></div>
      <div class="sec-title"><h3>Media</h3></div>
      ${media.length ? `<div class="ci-media">${media.slice(0, 30).map((it) => it.k === "video" ? `<video src="${esc(it.url)}" muted preload="metadata"></video>` : `<img src="${esc(it.url)}" alt="">`).join("")}</div>` : '<p class="muted small">No media shared yet.</p>'}
      </div>`, { cls: "info" });
  };

  // Channel & Group Info / Header Actions
  function refreshOpenDrawer(chatId, tabOnly) {
    const dr = $$(".drawer.info.loka-info-drawer").find((d) => d.dataset.chatId === chatId);
    if (!dr) return;
    if (tabOnly && dr._rerenderTab) dr._rerenderTab();
    else if (dr._rerender) dr._rerender();
  }
  function syncMuteUi(chatId, muted) {
    const idSel = CSS.escape(chatId);
    const apply = () => {
      updateHeaderMuteUi(chatId, muted);
      $$(`.drawer.info [data-action="ch-mute-toggle"][data-id="${idSel}"]`).forEach((sw) => {
        const isOnMode = sw.dataset.muteMode === "on";
        sw.setAttribute("aria-checked", String(isOnMode ? !muted : !!muted));
        const ico = $(".loka-set-ico", sw);
        if (ico) ico.innerHTML = muted ? SVGI.bellOff : SVGI.bell;
        const sm = $("small", sw);
        if (sm) sm.textContent = isOnMode
          ? (muted ? "Muted on your account" : "All messages")
          : (muted ? "Muted across your devices" : "Receiving channel updates");
      });
      $$(`[data-opt-mute="${idSel}"]`).forEach((optSw) => {
        optSw.setAttribute("aria-checked", String(!!muted));
        const sm = $("small", optSw);
        if (sm) sm.textContent = muted ? "Muted" : "On";
      });
    };
    if (window.LokaBus && typeof window.LokaBus.mute === "function") window.LokaBus.mute(apply);
    else apply();
  }
  App.syncMuteUi = syncMuteUi;

  function updateHeaderMuteUi(chatId, muted) {
    const btn = $(`.conv-head .loka-ch-bell[data-id="${CSS.escape(chatId)}"]`);
    if (btn) {
      btn.innerHTML = muted ? SVGI.bellOff : SVGI.bell;
      btn.setAttribute("aria-label", muted ? "Unmute notifications" : "Mute notifications");
      btn.classList.toggle("muted-on", !!muted);
    }
    const roBtn = $(`.loka-ch-readonly [data-action="ch-mute-toggle"][data-id="${CSS.escape(chatId)}"]`);
    if (roBtn) {
      roBtn.innerHTML = `${muted ? SVGI.bellOff : SVGI.bell}<span>${muted ? "Unmute" : "Mute"}</span>`;
    }
  }
  App.actions["ch-mute-toggle"] = (el) => {
    const id = el && el.dataset && el.dataset.id; if (!id) return;
    const prev = !!getChSettings(id).muted;
    const next = !prev;
    setPref("mute", id, next ? "1" : "");
    syncMuteUi(id, next);
    toast(next ? "Notifications muted" : "Notifications unmuted");
    if (App.channelMeta) {
      App.channelMeta.updateSettings(id, { muted: next }).catch((e) => {
        if (e && (e.status === 403 || e.status === 422)) {
          setPref("mute", id, prev ? "1" : "");
          syncMuteUi(id, prev);
          fail(e, "Couldn't update notifications");
        }
      });
    }
  };
  App.actions["ch-edit-pic"] = (el) => {
    const id = el && el.dataset && el.dataset.id; if (!id || !App.channelMeta) return;
    App.channelMeta.pickAvatar(id, () => {
      refreshOpenDrawer(id, false);
      const chat = find(id);
      if (openId === id && chat) {
        const av = $(".conv-head .avatar");
        if (av) av.outerHTML = avatarOf(chat);
      }
      paintList();
    });
  };
  App.actions["ch-edit-meta"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    if (!isManager(chat)) { toast("Only admins can edit the description"); return; }
    openEditChatMetaModal(chat, () => refreshOpenDrawer(chat.id, false));
  };
  App.actions["ch-follow-toggle"] = async (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    if (isManager(chat)) { toast("You manage this channel"); return; }
    App.actions["leave-chat"](el);
  };
  App.actions["ch-forward-info"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    const url = location.origin + location.pathname + "#/messages/" + chat.id;
    forwardPicker({ id: "ch-" + chat.id, payload: { k: "text", t: `${chat.title || "Channel"}\n${url}` } });
  };
  App.actions["ch-share-link"] = async (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    const url = location.origin + location.pathname + "#/messages/" + chat.id;
    try {
      if (navigator.share && !App.isDesktop()) await navigator.share({ title: chat.title || "Aurora Channel", url });
      else { await navigator.clipboard.writeText(url); toast("Channel link copied"); }
    } catch (e) {
      if (e && e.name !== "AbortError") toast("Couldn't share link", "err");
    }
  };
  App.actions["ch-public-toggle"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    const st = getChSettings(chat.id), mgr = isManager(chat);
    const m = modal(`<h3>Channel visibility</h3>
      <p class="muted small">${st.public_channel !== false ? "Public channels can be discovered by anyone in Channels search and joined with one tap." : "Private channels are hidden from discovery and require an invite link."}</p>
      ${mgr ? `<div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Close</button><button type="button" class="btn primary" data-toggle-pub>${st.public_channel !== false ? "Switch to Private" : "Switch to Public"}</button></div>` : `<div class="modal-actions"><button type="button" class="btn primary" data-action="close-modal">Got it</button></div>`}`, { cls: "sheet11", noFocus: true });
    const btn = $("[data-toggle-pub]", m.el);
    if (btn) btn.addEventListener("click", () => App.busy(btn, async () => {
      await App.channelMeta.updateSettings(chat.id, { public_channel: !(st.public_channel !== false) });
      m.close();
      refreshOpenDrawer(chat.id, false);
      toast("Channel visibility updated");
    }));
  };
  App.actions["ch-privacy-sheet"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    const st = getChSettings(chat.id), mgr = isManager(chat);
    const m = modal(`<h3>Profile privacy</h3>
      <p class="muted small">When enabled, followers cannot see each other's profiles, phone numbers, or follower list. Only channel admins appear on the channel.</p>
      ${mgr ? `<div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Close</button><button type="button" class="btn primary" data-toggle-priv>${st.profile_privacy !== false ? "Disable enhanced privacy" : "Enable enhanced privacy"}</button></div>` : `<div class="modal-actions"><button type="button" class="btn primary" data-action="close-modal">Got it</button></div>`}`, { cls: "sheet11", noFocus: true });
    const btn = $("[data-toggle-priv]", m.el);
    if (btn) btn.addEventListener("click", () => App.busy(btn, async () => {
      await App.channelMeta.updateSettings(chat.id, { profile_privacy: !(st.profile_privacy !== false) });
      m.close();
      refreshOpenDrawer(chat.id, false);
      toast("Profile privacy updated");
    }));
  };
  App.actions["ch-clear-media"] = async (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    if (!(await App.confirm("Clear media files?", "Cached photos, videos, and documents for this chat will be removed from this device.", "Clear media"))) return;
    const list = msgStore.get(chat.id) || [];
    list.forEach((m) => {
      const p = m.payload && m.payload.p;
      if (p && attCache.has(p)) {
        try { URL.revokeObjectURL(attCache.get(p)); } catch (e) { /* ignore */ }
        attCache.delete(p);
      }
      if (m.localUrl) { try { URL.revokeObjectURL(m.localUrl); } catch (e) { /* ignore */ } delete m.localUrl; }
    });
    toast("Media files cleared");
    refreshOpenDrawer(chat.id, chat.type === "group");
  };
  App.actions["ch-report"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (chat) openReportChatModal(chat);
  };
  App.actions["ch-head-menu"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    const st = getChSettings(chat.id), mgr = isManager(chat), id = esc(chat.id);
    const m = modal(`<h3>${esc(titleOf(chat))}</h3><div class="v22-opts">
      <button type="button" data-cm="info">${icon("info")}<span>Channel info</span></button>
      <button type="button" data-cm="search">${SVGI.search}<span>Search messages</span></button>
      <button type="button" data-cm="mute">${st.muted ? SVGI.bell : SVGI.bellOff}<span>${st.muted ? "Unmute notifications" : "Mute notifications"}</span></button>
      <button type="button" data-cm="share">${SVGI.share}<span>Share channel</span></button>
      ${mgr ? `<button type="button" data-cm="edit">${SVGI.pencil}<span>Edit channel</span></button><button type="button" data-cm="story">${SVGI.spark}<span>Add channel story</span></button>` : ""}
      <button type="button" class="danger-t" data-cm="report">${icon("flag")}<span>Report channel</span></button>
      <button type="button" class="danger-t" data-cm="leave">${icon("logout")}<span>Unfollow channel</span></button>
    </div>`, { cls: "sheet11", noFocus: true });
    m.el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-cm]"); if (!b) return;
      const k = b.dataset.cm; m.close();
      if (k === "info") openChannelInfo(chat);
      else if (k === "search") App.actions["ci-search"]({ dataset: { id: chat.id } });
      else if (k === "mute") App.actions["ch-mute-toggle"]({ dataset: { id: chat.id } });
      else if (k === "share") App.actions["ch-share-link"]({ dataset: { id: chat.id } });
      else if (k === "edit") openEditChatMetaModal(chat, () => {});
      else if (k === "story" && App.channelMeta) App.channelMeta.addStory(chat.id);
      else if (k === "report") openReportChatModal(chat);
      else if (k === "leave") App.actions["leave-chat"]({ dataset: { id: chat.id } });
    });
  };
  App.actions["ch-info-menu"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    const mgr = isManager(chat);
    const m = modal(`<h3>Channel options</h3><div class="v22-opts">
      ${mgr ? `<button type="button" data-cim="edit">${SVGI.pencil}<span>Edit channel name &amp; bio</span></button>
      <button type="button" data-cim="pic">${SVGI.gallery}<span>Change channel picture</span></button>
      <button type="button" data-cim="story">${SVGI.spark}<span>Add channel story</span></button>` : ""}
      <button type="button" data-cim="share">${SVGI.share}<span>Share channel link</span></button>
      <button type="button" data-cim="search">${SVGI.search}<span>Search messages</span></button>
    </div>`, { cls: "sheet11", noFocus: true });
    m.el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-cim]"); if (!b) return;
      const k = b.dataset.cim; m.close();
      if (k === "edit") openEditChatMetaModal(chat, () => refreshOpenDrawer(chat.id, false));
      else if (k === "pic") App.actions["ch-edit-pic"]({ dataset: { id: chat.id } });
      else if (k === "story" && App.channelMeta) App.channelMeta.addStory(chat.id);
      else if (k === "share") App.actions["ch-share-link"]({ dataset: { id: chat.id } });
      else if (k === "search") App.actions["ci-search"]({ dataset: { id: chat.id } });
    });
  };
  App.actions["grp-head-menu"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    const mgr = isManager(chat);
    const m = modal(`<h3>Group options</h3><div class="v22-opts">
      ${mgr ? `<button type="button" data-gm="edit">${SVGI.pencil}<span>Edit group name &amp; description</span></button>
      <button type="button" data-gm="pic">${SVGI.gallery}<span>Change group picture</span></button>
      <button type="button" data-gm="story">${SVGI.spark}<span>Add group story</span></button>
      <button type="button" data-gm="add">${SVGI.userPlus}<span>Add members</span></button>` : ""}
      <button type="button" data-gm="settings">${icon("gear")}<span>Group settings</span></button>
      <button type="button" class="danger-t" data-gm="leave">${icon("logout")}<span>Exit group</span></button>
    </div>`, { cls: "sheet11", noFocus: true });
    m.el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-gm]"); if (!b) return;
      const k = b.dataset.gm; m.close();
      if (k === "edit") openEditChatMetaModal(chat, () => refreshOpenDrawer(chat.id, false));
      else if (k === "pic") App.actions["ch-edit-pic"]({ dataset: { id: chat.id } });
      else if (k === "story" && App.channelMeta) App.channelMeta.addStory(chat.id);
      else if (k === "add") openAddMembersSheet(chat, () => refreshOpenDrawer(chat.id, false));
      else if (k === "settings") {
        const dr = $$(".drawer.info.loka-info-drawer").find((d) => d.dataset.chatId === chat.id);
        const tabBtn = dr && $('[data-grp-tab="settings"]', dr);
        if (tabBtn) tabBtn.click();
      } else if (k === "leave") App.actions["leave-chat"]({ dataset: { id: chat.id } });
    });
  };

  function toggleSwitchRowInPlace(el, checked, subtitle) {
    const apply = () => {
      if (!el || !el.isConnected) return;
      el.setAttribute("aria-checked", String(!!checked));
      const sm = $("small", el);
      if (sm && typeof subtitle === "string") sm.textContent = subtitle;
    };
    if (window.LokaBus && typeof window.LokaBus.mute === "function") window.LokaBus.mute(apply);
    else apply();
  }

  App.actions["grp-reactions-toggle"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    const prev = getChSettings(chat.id).group_reactions !== false;
    const next = !prev;
    toggleSwitchRowInPlace(el, next, next ? "Members can react to messages" : "Reactions turned off");
    toast(next ? "Group reactions enabled" : "Group reactions disabled");
    App.channelMeta.updateSettings(chat.id, { group_reactions: next }).catch((e) => {
      toggleSwitchRowInPlace(el, prev, prev ? "Members can react to messages" : "Reactions turned off");
      fail(e, "Couldn't update reactions");
    });
  };
  App.actions["grp-media-vis"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    const cur = getChSettings(chat.id).media_visibility || "default";
    const m = modal(`<h3>Media visibility</h3><p class="muted small">Show newly downloaded media from this group in your device gallery?</p>
      <div class="v22-opts">${MEDIA_VIS_OPTS.map(([k, lbl]) => `<button type="button" data-mv="${k}"><span>${lbl}</span><span class="grow"></span>${k === cur ? SVGI.check : ""}</button>`).join("")}</div>`, { cls: "sheet11", noFocus: true });
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-mv]"); if (!b) return;
      await App.busy(b, async () => {
        await App.channelMeta.updateSettings(chat.id, { media_visibility: b.dataset.mv });
        m.close();
        refreshOpenDrawer(chat.id, true);
        toast("Media visibility saved");
      });
    });
  };
  App.actions["grp-encryption"] = async (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    let st = null;
    try { st = await keyState(chat); } catch (e) { /* use cached */ }
    const devCount = st ? st.members.reduce((n, u) => n + ((u.devices || []).length), 0) : (chat.members || []).length;
    modal(`<h3>Encryption</h3>
      <div class="loka-e2ee-card">${icon("lock")}<div><b>End-to-end encrypted</b><p class="muted small">Messages and calls in this group use per-device ECDH P-256 + AES-256-GCM key epochs (Epoch ${currentEpoch(chat) || chat.key_epoch || 1}). ${devCount} active member devices verified.</p></div></div>
      <div class="modal-actions"><button type="button" class="btn primary" data-action="close-modal">Done</button></div>`, { cls: "sheet11", noFocus: true });
  };
  App.actions["grp-disappear"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    const cur = Number(getChSettings(chat.id).disappearing_sec || 0);
    const m = modal(`<h3>Disappearing messages</h3><p class="muted small">New messages sent in this group will expire after the selected timer.</p>
      <div class="v22-opts">${DISAPPEAR_OPTS.map(([sec, lbl]) => `<button type="button" data-ds="${sec}"><span>${lbl}</span><span class="grow"></span>${sec === cur ? SVGI.check : ""}</button>`).join("")}</div>`, { cls: "sheet11", noFocus: true });
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-ds]"); if (!b) return;
      const sec = Number(b.dataset.ds);
      await App.busy(b, async () => {
        await App.channelMeta.updateSettings(chat.id, { disappearing_sec: sec });
        m.close();
        refreshOpenDrawer(chat.id, true);
        toast(sec ? `Disappearing messages set to ${disappearLabel(sec)}` : "Disappearing messages turned off");
      });
    });
  };
  App.actions["grp-lock-toggle"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    const prev = !!getChSettings(chat.id).chat_lock;
    const next = !prev;
    toggleSwitchRowInPlace(el, next, next ? "Locked when opening this chat" : "Lock and protect this chat");
    if (next) try { sessionStorage.setItem("loka_unlocked:" + chat.id, "1"); } catch (e) { /* ignore */ }
    toast(next ? "Chat lock enabled" : "Chat lock turned off");
    App.channelMeta.updateSettings(chat.id, { chat_lock: next }).catch((e) => {
      toggleSwitchRowInPlace(el, prev, prev ? "Locked when opening this chat" : "Lock and protect this chat");
      fail(e, "Couldn't update chat lock");
    });
  };
  App.actions["grp-restrict-toggle"] = (el) => {
    const chat = find(el && el.dataset && el.dataset.id); if (!chat) return;
    const prev = !!getChSettings(chat.id).restricted_chat;
    const next = !prev;
    const payload = isManager(chat) ? { restricted_chat: next, restricted_local: next } : { restricted_local: next };
    toggleSwitchRowInPlace(el, next, next ? "Forwarding & alerts restricted" : "Standard group permissions");
    toast(next ? "Chat restricted" : "Restriction removed");
    App.channelMeta.updateSettings(chat.id, payload).catch((e) => {
      toggleSwitchRowInPlace(el, prev, prev ? "Forwarding & alerts restricted" : "Standard group permissions");
      fail(e, "Couldn't update restriction");
    });
  };
  App.actions["grp-customize"] = (el) => {
    const id = el && el.dataset && el.dataset.id;
    if (id && App.openChatCustomize) App.openChatCustomize(id);
  };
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
    }, 300));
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
    const qRaw = chatQuery;
    const q = App.normQuery ? App.normQuery(qRaw) : qRaw.toLowerCase();
    if (S.msgTab === "chats") {
      const chats = S.chats.filter((c) => c.type !== "channel" && (!q || (App.fuzzyMatch ? App.fuzzyMatch(`${titleOf(c)} ${other(c).username || ""}`, qRaw) : (titleOf(c).toLowerCase().includes(q) || (other(c).username || "").includes(q)))));
      const emptyChats = q
        ? (App.emptyTeach ? App.emptyTeach({ icon: "chat", title: `No chats matched "${qRaw.trim()}"`, text: "Search ignores punctuation and small typos.", ctaLabel: "Clear search", ctaAction: "v34-chat-clr", target: "#chat-q" }) : "")
        : (App.emptyTeach ? App.emptyTeach({ icon: "chat", title: "No messages yet", text: "Send a private encrypted message to someone you know.", ctaLabel: "Send message", ctaAction: "new-chat" }) : App.emptyBox("chat", "No messages yet", "Send a private message to someone you know.", `<button class="btn primary" data-action="new-chat">Send message</button>`));
      const changed = setHtml(box, (chats.length ? chats.map(row).join("") : emptyChats)
        + (q.length >= 2 ? '<div id="chat-people"></div>' : '<div id="chat-suggest"></div>'));
      if (q.length >= 2) searchPeople(q); else if (changed) loadSuggested();
    } else if (S.msgTab === "channels") {
      const mine = S.chats.filter((c) => c.type === "channel");
      const cachedDisc = App.cacheGet("channels:discover");
      setHtml(box, (mine.length ? mine.map(row).join("") : "") + `<div class="muted small" style="padding:14px 10px 6px">Discover channels</div><div id="discover">${channelsDiscoverHtml(cachedDisc)}</div>`);
      if (!App.swrIsFresh || !App.swrIsFresh("channels:discover", App.TTL_15M)) loadDiscover();
    } else {
      const groups = App.cacheGet("stories");
      setHtml(box, groups && groups.length ? `<div class="story-grid" style="padding:10px">${App.storyItemsHtml(groups, true)}</div>`
        : App.emptyBox("clips", "No stories right now", "Stories from people you follow appear here for 24 hours.", `<button class="btn primary" data-action="add-story">Add yours</button>`));
    }
  }
  let peopleSeq = 0, peopleAc = null;
  async function searchPeople(q) {
    const my = ++peopleSeq;
    if (peopleAc) { try { peopleAc.abort(); } catch (_) {} peopleAc = null; }
    peopleAc = new AbortController();
    const sig = peopleAc.signal;
    try {
      const { users } = await api.get("/users/search?q=" + encodeURIComponent(q), { signal: sig });
      const box = $("#chat-people"); if (!box || my !== peopleSeq || sig.aborted) return;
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
  function channelsDiscoverHtml(channels) {
    if (!Array.isArray(channels)) return '<div class="spinner"></div>';
    return channels.length ? channels.map((c) => `<div class="chat-item"><span class="avatar av-m">${icon("hash")}</span>
      <div class="grow"><b class="ellipsis" style="display:block">${esc(c.title)}</b><div class="muted small ellipsis">${esc(c.description || (c.owner ? "by " + c.owner.display_name : ""))}</div></div>
      ${c.joined ? `<button class="btn sm" data-action="open-chat" data-id="${esc(c.id)}">Open</button>` : `<button class="btn sm primary" data-action="join-channel" data-id="${esc(c.id)}">Join</button>`}</div>`).join("")
      : '<div class="muted small" style="padding:6px 10px">No channels yet - create the first with the new-message button.</div>';
  }
  function loadDiscover(force) {
    return App.swr("channels:discover", async () => (await api.get("/channels/discover")).channels || [], (channels, fromCache) => {
      const box = $("#discover");
      if (box && (!fromCache || !box.querySelector(".chat-item"))) setHtml(box, channelsDiscoverHtml(channels));
    }, { force, fresh: App.TTL_15M || Infinity, skipFreshRender: true }).catch((e) => { if (force) fail(e); });
  }

  // ---------- conversation ----------
  const unlockedChats = new Set();

  /** v34.7: blurred crossfade for the composer Mic <-> Send swap. */
  function pulseMicSendSwap(form) {
    if (!form) return;
    [form.querySelector(".wa-mic-btn"), form.querySelector(".wa-act-btn.send")].forEach((b) => {
      if (!b) return;
      b.classList.remove("v34-mic-send-swap");
      void b.offsetWidth;
      b.classList.add("v34-mic-send-swap");
      clearTimeout(b._v34Swap);
      b._v34Swap = setTimeout(() => b.classList.remove("v34-mic-send-swap"), 200);
    });
  }
  /** v34.7: tactile pulse on the Send button when a message is dispatched. */
  function pulseSendBtn(form) {
    const b = form && form.querySelector(".wa-act-btn.send");
    if (!b) return;
    b.classList.remove("v34-send-pulse");
    void b.offsetWidth;
    b.classList.add("v34-send-pulse");
    clearTimeout(b._v34Pulse);
    b._v34Pulse = setTimeout(() => b.classList.remove("v34-send-pulse"), 260);
  }

  /** Restore composer back to its default idle state showing Emoji/GIF/Sticker, Attach, Camera, and Mic. */
  function resetComposer(formEl) {
    const form = formEl || $("#composer");
    if (!form) return;
    const input = form.querySelector("textarea[name=text], input[name=text]");
    if (input) {
      input.value = "";
      input.style.height = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (form.classList.contains("has-text")) pulseMicSendSwap(form);
    form.classList.remove("has-text", "typing");
  }
  App.resetComposer = resetComposer;

  function openConv(chat, ctx) {
    if (typeof rec !== "undefined" && rec) rec.cancel();
    openId = chat.id; replyTo = null; editing = null; closeCtx();
    if (!shown.has(chat.id)) shown.set(chat.id, PAGE);
    S.unread[chat.id] = 0; App.updateBadge();
    const conv = $("#conv");
    conv.dataset.theme = getTheme(chat.id);
    if (App.applyWallpaper) App.applyWallpaper(chat.id, conv);
    if (App.syncSeasonFx) App.syncSeasonFx(chat.id, conv);

    const isCh = chat.type === "channel";
    const isGrp = chat.type === "group";
    const o = chat.type === "direct" ? other(chat) : {};
    const st = getChSettings(chat.id);
    if ((isCh || isGrp) && App.channelMeta) {
      App.channelMeta.get(chat.id) || App.channelMeta.refresh().then(() => {
        if (openId !== chat.id) return;
        const subEl = $(".conv-head .loka-ch-sub");
        if (subEl) subEl.textContent = isCh ? followerLabel(memberCountOf(chat)) : `${memberCountOf(chat)} members`;
        updateHeaderMuteUi(chat.id, getChSettings(chat.id).muted);
      }).catch(() => {});
    }

    const headAvatar = chat.type === "direct"
      ? `<span data-action="open-profile" data-user="${esc(o.username || "")}">${avatarOf(chat)}</span>`
      : `<span class="loka-head-pfp" data-action="chat-info-tap" data-id="${esc(chat.id)}">${avatarOf(chat, "m")}</span>`;

    const headSub = chat.type === "direct"
      ? esc(directSubText(o))
      : isGrp
        ? esc(memberCountOf(chat) + " members")
        : esc(followerLabel(memberCountOf(chat)));

    const headRight = isCh
      ? `<button type="button" class="icon-btn loka-ch-bell ${st.muted ? "muted-on" : ""}" data-action="ch-mute-toggle" data-id="${esc(chat.id)}" aria-label="${st.muted ? "Unmute notifications" : "Mute notifications"}" title="${st.muted ? "Unmute" : "Mute"}">${st.muted ? SVGI.bellOff : SVGI.bell}</button>
         <button type="button" class="icon-btn loka-ch-more" data-action="ch-head-menu" data-id="${esc(chat.id)}" aria-label="Channel options" title="Options">${SVGI.moreV}</button>
         <span data-action="chat-info" data-id="${esc(chat.id)}" data-v21="1" hidden></span>`
      : `${chat.type === "direct" ? `<button type="button" class="icon-btn loka-dm-call" data-action="v21-call" data-id="${esc(chat.id)}" aria-label="Audio call" title="Audio call">${SVGI.voice}</button>` : ""}<button type="button" class="icon-btn" data-action="chat-info" data-id="${esc(chat.id)}" data-v21="1" aria-label="Chat details" title="Details">${isGrp ? SVGI.moreV : icon("info")}</button>`;

    const bottomBar = canPost(chat)
      ? composerHtml(chat)
      : `<div class="composer loka-ch-readonly">
          <button type="button" class="loka-ro-bell" data-action="ch-mute-toggle" data-id="${esc(chat.id)}">${st.muted ? SVGI.bellOff : SVGI.bell}<span>${st.muted ? "Unmute" : "Mute"}</span></button>
          <span class="loka-ro-msg">Only admins can send messages</span>
          <button type="button" class="icon-btn loka-ro-info" data-action="chat-info-tap" data-id="${esc(chat.id)}" aria-label="Channel info">${icon("info")}</button>
        </div>`;

    conv.innerHTML = `<div class="conv-head ${isCh ? "loka-ch-head" : isGrp ? "loka-grp-head" : ""}">
        <button class="icon-btn back" data-action="conv-back" aria-label="Back">${icon("back")}</button>
        ${headAvatar}
        <div class="grow ${chat.type === "direct" ? "" : "loka-head-meta"}" ${chat.type === "direct" ? `data-action="open-profile" data-user="${esc(o.username || "")}"` : `data-action="chat-info-tap" data-id="${esc(chat.id)}"`}>
          <b class="ellipsis" style="display:block">${esc(titleOf(chat))}${chat.type === "direct" ? App.verifiedBadge(o) : ""}</b>
          <span class="muted small loka-ch-sub" ${chat.type === "direct" ? `data-presence-status="${esc(o.presence_status || "offline")}"` : ""}>${headSub}</span>
        </div>
        ${headRight}
      </div>
      <div class="msgs loka-msgs-canvas" id="msgs"></div>
      <div id="reply-bar" hidden></div>
      <div id="picker" hidden></div>
      ${bottomBar}`;

    if (App.syncSeasonFx) App.syncSeasonFx(chat.id, conv);
    paintList();
    if ((isCh || isGrp) && st.chat_lock && !unlockedChats.has(chat.id)) {
      $("#msgs").innerHTML = `<div class="loka-lock-gate">
        <div class="loka-lock-card">${icon("lock")}<h3>Chat locked</h3><p class="muted small">Confirm to view messages in ${esc(titleOf(chat))}.</p>
        <button type="button" class="btn primary" data-action="loka-unlock-chat" data-id="${esc(chat.id)}">Unlock chat</button></div></div>`;
      return;
    }

    let cached = msgStore.get(chat.id);
    if (!cached) {
      const lsCached = readMsgCache(chat.id);
      if (lsCached) { cached = lsCached; msgStore.set(chat.id, cached); }
    }
    if (cached) paintMessages(chat, cached); else $("#msgs").innerHTML = '<div class="spinner"></div>';
    wireSwipe(chat); wireCtx(chat); wireWindow(chat);
    if (!isCh && canPost(chat)) sessionKey(chat).catch(() => {});   // warm the key before the first send
    loadMessages(chat).then((list) => { if (openId === chat.id) paintMessages(chat, list); })
      .catch((e) => { if (openId === chat.id && !cached) $("#msgs").innerHTML = `<div class="conv-empty"><div>${esc(App.errText(e))}<br><button class="btn" data-action="reload-view">Try again</button></div></div>`; });
    if (App.isDesktop()) { const inp = $(".composer textarea[name=text], .composer input[name=text]"); if (inp) inp.focus(); }
  }
  const composerHtml = (chat) => {
    const isCh = chat.type === "channel";
    return `<form class="composer ig wa-comp" data-form="send" data-id="${esc(chat.id)}" id="composer">
      <div class="pill-input">
        <button type="button" class="ci" data-action="pick-toggle" aria-label="Emoji, GIFs and Stickers">${SVGI.waStickerTab}</button>
        <textarea name="text" rows="1" placeholder="${isCh ? "Post update to channel..." : "Message"}" autocomplete="off" maxlength="4000"></textarea>
        <span class="c-tools att-wrap">
          <button type="button" class="ci" data-action="att-sheet" aria-label="Attach">${SVGI.paperclip}</button>
          <button type="button" class="ci wa-cam-btn" data-action="chat-camera" aria-label="Camera">${SVGI.camera}</button>
        </span>
      </div>
      <button type="button" class="ci wa-act-btn wa-mic-btn" data-action="rec-toggle" aria-label="Voice message">${SVGI.mic}</button>
      <button class="ci wa-act-btn send" type="submit" aria-label="Send">${SVGI.send}</button>
      <input type="file" id="att-file" accept="image/*,video/*" multiple hidden>
      <input type="file" id="att-doc-file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,application/*,text/*" hidden>
      <input type="file" id="att-cam-file" accept="image/*" capture="environment" hidden>
    </form>`;
  };
  App.actions["conv-back"] = () => App.go("/messages");
  App.actions["chat-info-tap"] = (el) => { if (App.actions["chat-info"]) App.actions["chat-info"](el); };
  App.actions["loka-unlock-chat"] = (el) => {
    const id = el && el.dataset && el.dataset.id; if (!id) return;
    unlockedChats.add(id);
    const chat = find(id);
    if (chat) openConv(chat);
  };

  // ---------- message rendering ----------
  const RECENT_MEDIA_KEY = () => "loka_recent_media:" + (S.user && S.user.id || "anon");
  const sessionRecentMedia = [];
  function getRecentMedia() {
    try { const arr = JSON.parse(localStorage.getItem(RECENT_MEDIA_KEY()) || "[]"); return Array.isArray(arr) ? arr : []; }
    catch (e) { return []; }
  }
  function rememberRecentMedia(url, kind, name, opts) {
    if (!url || kind === "doc" || kind === "audio" || kind === "voice") return;
    const o = opts || {};
    const k = kind === "video" ? "video" : (kind === "gif" || /\.gif(\?|$)/i.test(url)) ? "gif" : "image";
    const entry = {
      url,
      kind: k,
      name: name || (k === "video" ? "Video" : k === "gif" ? "GIF" : "Photo"),
      d: Number(o.d || 0),
      folder: o.folder || (k === "video" ? "Videos" : "Recents"),
      file: o.file || null,
    };
    const idx = sessionRecentMedia.findIndex((x) => x.url === url);
    if (idx >= 0) sessionRecentMedia.splice(idx, 1);
    sessionRecentMedia.unshift(entry);
    if (sessionRecentMedia.length > 48) sessionRecentMedia.length = 48;
    if (String(url).startsWith("blob:")) return; // blob URLs don't survive reload; runtime attCache covers active session
    try {
      const list = getRecentMedia().filter((x) => x && x.url !== url);
      list.unshift({ url, kind: k, name: entry.name, d: entry.d, folder: entry.folder, at: Date.now() });
      localStorage.setItem(RECENT_MEDIA_KEY(), JSON.stringify(list.slice(0, 24)));
    } catch (e) { /* ignore */ }
  }

  function renderSvgSticker(pl) {
    return `<div class="loka-stk-bubble" title="${esc((pl && pl.t) || "Sticker")}">
      <span>${esc((pl && pl.t) || "Sticker")}</span>
    </div>`;
  }

  function renderDocCard(m) {
    const pl = m.payload || {};
    return `<div class="loka-rich-card loka-doc-card">
      <span class="loka-rc-ic" style="--rc-col:#A833FF">${SVGI.document}</span>
      <div class="grow"><b class="ellipsis" style="display:block">${esc(pl.n || "Document")}</b><span class="muted small">${esc(formatBytes(pl.s || 0))}${pl.ext ? " · " + esc(String(pl.ext).toUpperCase()) : ""}</span></div>
      ${pl.p || m.localUrl ? `<button type="button" class="icon-btn loka-doc-dl" data-action="att-doc-dl" data-mid="${esc(m.id)}" aria-label="Download">${SVGI.download}</button>` : ""}
    </div>`;
  }

  function renderLocationCard(pl) {
    const lat = Number(pl.lat || 0), lng = Number(pl.lng || 0);
    const coords = Number.isFinite(lat) && Number.isFinite(lng) ? `${lat.toFixed(4)}, ${lng.toFixed(4)}` : "";
    const href = `https://www.google.com/maps?q=${encodeURIComponent(lat + "," + lng)}`;
    return `<div class="loka-rich-card loka-loc-card">
      <span class="loka-rc-ic" style="--rc-col:#14B8A6">${SVGI.location}</span>
      <div class="grow"><b class="ellipsis" style="display:block">${esc(pl.label || "Shared location")}</b><span class="muted small">${esc(coords || "Pin")}</span></div>
      <a class="btn sm" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Map</a>
    </div>`;
  }

  function renderContactCard(pl) {
    const u = String(pl.u || "").replace(/^@/, "");
    return `<div class="loka-rich-card loka-cnt-card">
      <span class="loka-rc-ic" style="--rc-col:#00F0FF">${SVGI.contact}</span>
      <div class="grow"><b class="ellipsis" style="display:block">${esc(pl.dn || (u ? "@" + u : "Contact"))}</b><span class="muted small">${u ? "@" + esc(u) : "Profile"}</span></div>
      ${u ? `<button type="button" class="btn sm primary" data-action="dm" data-user="${esc(u)}">Message</button>` : ""}
    </div>`;
  }

  function renderPollCard(m) {
    const pl = m.payload || {}, opts = Array.isArray(pl.opts) ? pl.opts : [];
    const votes = (m.reactions || []).filter((r) => String(r.emoji || "").startsWith("poll:"));
    const total = votes.length;
    const myVote = (votes.find((r) => r.user_id === S.user.id) || {}).emoji || "";
    return `<div class="loka-poll-card">
      <div class="loka-poll-head">${SVGI.poll}<b>${esc(pl.q || "Poll")}</b></div>
      <div class="loka-poll-opts">${opts.map((opt, idx) => {
        const key = "poll:" + idx;
        const cnt = votes.filter((r) => r.emoji === key).length;
        const pct = total ? Math.round((cnt * 100) / total) : 0;
        const picked = myVote === key;
        return `<button type="button" class="loka-poll-opt ${picked ? "picked" : ""}" data-action="poll-vote" data-mid="${esc(m.id)}" data-idx="${idx}" ${m.id.startsWith("tmp-") ? "disabled" : ""}>
          <span class="loka-poll-fill" style="width:${pct}%"></span>
          <span class="loka-poll-row"><span class="loka-poll-radio">${picked ? SVGI.check : ""}</span><span class="grow">${esc(opt)}</span><b>${cnt}</b></span>
        </button>`;
      }).join("")}</div>
      <div class="muted small loka-poll-foot">${total} ${total === 1 ? "vote" : "votes"}</div>
    </div>`;
  }

  function renderPayCard(pl) {
    return `<div class="loka-rich-card loka-pay-card">
      <span class="loka-rc-ic" style="--rc-col:#00E5D4">${SVGI.token}</span>
      <div class="grow"><b>${esc(String(pl.amt || 0))} Loka Tokens</b>
      <span class="muted small" style="display:block">${pl.to ? "To @" + esc(pl.to) : "Transfer"}${pl.note ? " · " + esc(pl.note) : ""}</span></div>
      <span class="loka-pay-ok">${SVGI.check}</span>
    </div>`;
  }

  function renderEventCard(m) {
    const pl = m.payload || {};
    const rsvps = (m.reactions || []).filter((r) => String(r.emoji || "").startsWith("ev:"));
    const going = rsvps.filter((r) => r.emoji === "ev:yes").length;
    const maybe = rsvps.filter((r) => r.emoji === "ev:maybe").length;
    const mine = (rsvps.find((r) => r.user_id === S.user.id) || {}).emoji || "";
    return `<div class="loka-event-card">
      <div class="loka-ev-head"><span class="loka-rc-ic" style="--rc-col:#F84878">${SVGI.event}</span>
        <div class="grow"><b>${esc(pl.t || "Event")}</b><span class="muted small" style="display:block">${esc(pl.when || "Upcoming")}${pl.where ? " · " + esc(pl.where) : ""}</span></div></div>
      <div class="loka-ev-acts">
        <button type="button" class="btn sm ${mine === "ev:yes" ? "primary" : ""}" data-action="event-rsvp" data-mid="${esc(m.id)}" data-val="ev:yes" ${m.id.startsWith("tmp-") ? "disabled" : ""}>Going (${going})</button>
        <button type="button" class="btn sm ${mine === "ev:maybe" ? "primary" : ""}" data-action="event-rsvp" data-mid="${esc(m.id)}" data-val="ev:maybe" ${m.id.startsWith("tmp-") ? "disabled" : ""}>Maybe (${maybe})</button>
      </div>
    </div>`;
  }

  const isStickerPayload = (pl) => !!(pl && (pl.k === "svg_sticker" || pl.k === "sticker" || (pl.k === "gif" && (pl.stk || /\/stickers\/|stipop|klipy.*sticker/i.test(pl.u || "")))));
  const resolveItemUrl = (item, m) => (item && (item._localUrl || (item.p ? (attCache.get(item.p) || (!m.encrypted ? api.publicUrl(item.p) : "")) : (item.u || "")))) || "";
  const mediaTag = (k, url, pl, opts) => {
    const o = opts || {};
    const src = url && App.cdnUrl ? App.cdnUrl(url) : url;
    if (k === "image") return `<img class="att-img" src="${esc(src)}" alt="${esc((pl && pl.n) || "Photo")}" loading="lazy" decoding="async">`;
    if (k === "video") {
      if (o.inFrame) return `<video class="att-vid" src="${esc(src)}#t=0.1" playsinline preload="metadata" muted></video>`;
      return `<video class="att-vid" src="${esc(src)}" controls playsinline preload="metadata"></video>`;
    }
    return `<div class="att-aud">${k === "voice" ? icon("mic") + " Voice message" : icon("music") + " " + esc((pl && pl.n) || "Music clip")}${App.audioChip(src, { label: pl && pl.d ? App.dur(pl.d) : "" })}</div>`;
  };
  const attHtml = (m) => {
    const pl = m.payload;
    const url = m.localUrl || attCache.get(pl.p) || (!m.encrypted && pl.p ? api.publicUrl(pl.p) : "");
    if (url) return mediaTag(pl.k, url, pl);
    return `<div class="att" data-path="${esc(pl.p)}" data-kind="${esc(pl.k)}"><span class="att-load">${icon(pl.k === "image" ? "image" : pl.k === "video" ? "play" : "mic")} Loading...</span></div>`;
  };
  const mediaFrameHtml = (item, m, opts) => {
    const o = opts || {};
    const kind = item.k === "video" ? "video" : item.k === "gif" ? "gif" : "image";
    const rawUrl = resolveItemUrl(item, m);
    const url = rawUrl && App.cdnUrl ? App.cdnUrl(rawUrl) : rawUrl;
    const hasAudio = kind === "gif" && !!(item.has_audio && item.mp4_url);
    const inner = url
      ? (kind === "gif"
        ? (hasAudio
          ? `<video class="att-img gif wa-gif-vid" src="${esc(item.mp4_url)}" autoplay loop muted playsinline preload="metadata"></video>`
          : `<img class="att-img gif" src="${esc(url)}" alt="${esc(item.t || "GIF")}" loading="lazy" decoding="async">`)
        : mediaTag(kind, url, item, { inFrame: true }))
      : `<div class="att wa-att-box" data-path="${esc(item.p || "")}" data-kind="${esc(kind)}" data-frame="1"><span class="att-load">${icon(kind === "video" ? "play" : "image")}</span></div>`;
    const isHdMedia = kind === "video" || !!(item.hd || item.quality === "hd");
    const hdFoot = isHdMedia
      ? `<div class="wa-media-bl"><span class="wa-hd-pill">HD</span>${kind === "video" && item.d ? `<span class="wa-dur-pill">${esc(App.dur(item.d))}</span>` : ""}</div>`
      : "";
    const badge = kind === "video"
      ? `<span class="wa-play-circle" aria-hidden="true">${SVGI.waPlay}</span>${hdFoot}`
      : kind === "gif"
        ? `<div class="wa-gif-tr">${hasAudio ? `<button type="button" class="wa-gif-audio" data-action="wa-gif-audio" aria-label="Toggle sound">${SVGI.volOff}</button>` : ""}<span class="wa-gif-tag">GIF</span></div>`
        : hdFoot;
    return `<div class="wa-media-frame wa-${kind}-frame" data-action="wa-media-open" data-mid="${esc(m.id)}" data-idx="${o.idx || 0}">
      ${inner}${badge}
      ${o.moreCount ? `<span class="wa-alb-more">+ ${o.moreCount}</span>` : ""}
      ${o.overlayStamp ? `<span class="t wa-media-t">${o.overlayStamp}</span>` : ""}
    </div>`;
  };
  const buildCallBubbleHtml = ({ mine, isVid, isMiss, durText, stampHtmlStr }) => {
    const ic = mine ? (isVid ? SVGI.video : SVGI.waCallOut) : (isMiss ? SVGI.waCallMissed : (isVid ? SVGI.video : SVGI.voice));
    const title = !mine && isMiss
      ? (isVid ? "Missed video call" : "Missed voice call")
      : (isVid ? "Video call" : "Voice call");
    const sub = mine
      ? (durText || "No answer")
      : (isMiss ? "Tap to call back" : (durText || "Tap to call back"));
    return `<div class="wa-call-row">
      <span class="wa-call-ic ${!mine && isMiss ? "miss" : "out"}">${ic}</span>
      <div class="wa-call-meta"><b>${esc(title)}</b><small>${esc(sub)}</small></div>
      ${stampHtmlStr ? `<span class="t wa-call-t">${stampHtmlStr}</span>` : ""}
    </div>`;
  };
  const reactHtml = (m, chat) => {
    if (chat && chat.type === "group" && getChSettings(chat.id).group_reactions === false) return "";
    const vis = (m.reactions || []).filter((r) => {
      const em = String(r.emoji || "");
      return !em.startsWith("poll:") && !em.startsWith("ev:");
    });
    if (!vis.length) return "";
    const g = {};
    vis.forEach((r) => { (g[r.emoji] = g[r.emoji] || []).push(r.user_id); });
    return `<span class="reacts">${Object.entries(g).map(([e, us]) => `<button class="rx ${us.includes(S.user.id) ? "mine" : ""}" data-action="m-react" data-mid="${esc(m.id)}" data-emoji="${esc(e)}">${esc(e)}${us.length > 1 ? `<i>${us.length}</i>` : ""}</button>`).join("")}</span>`;
  };
  // v9: compact shared cards - reels 9:16, videos 16:9, with the creator header when known
  function shareCard(pl) {
    const reel = pl.fmt === "reel" || pl.ty === "clip", post = S.postCache.get(pl.pid), a = (post && post.author) || {};
    const https = (u) => (/^https:\/\//.test(u || "") ? (App.cdnUrl ? App.cdnUrl(u) : u) : "");
    const au = pl.au || a.username, av = https(pl.av || a.avatar_url), th = https(pl.th);
    return `<div class="m-share ${reel ? "m-reel" : "m-video"}" data-action="open-shared" data-pid="${esc(pl.pid || "")}" data-fmt="${esc(pl.fmt || "")}" data-ty="${esc(pl.ty || "")}">
      ${au ? `<span class="ms-h">${avatar({ username: au, avatar_url: av }, "xs")}<b>@${esc(au)}</b></span>` : ""}
      <span class="ms-media">${th ? `<img src="${esc(th)}" alt="" loading="lazy" decoding="async">` : ""}<i class="ms-play">${icon("play")}</i></span>
      <b class="ms-t">${esc(pl.t || "Shared post")}</b><span class="muted small">Open in ${reel ? "Reels" : "Theater"} player</span></div>`;
  }

  const isMsgExpired = (m) => {
    const ex = m && m.payload && Number(m.payload.exp || 0);
    return ex > 0 && Date.now() > ex;
  };
  function formatDatePill(iso) {
    const d = iso ? new Date(iso) : new Date();
    if (Number.isNaN(d.getTime())) return "";
    const midnight = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
    const ago = Math.round((midnight(new Date()) - midnight(d)) / 864e5);
    if (ago === 0) return "Today";
    if (ago === 1) return "Yesterday";
    if (ago > 1 && ago <= 6) return d.toLocaleDateString("en-GB", { weekday: "long" });
    return `${d.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]} ${d.getFullYear()}`;
  }
  const dayKeyOf = (iso) => {
    const d = iso ? new Date(iso) : new Date();
    return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  };

  function msgHtml(chat, m, opts) {
    const mine = m.sender_id === S.user.id, pl = m.payload || {};
    const isCh = chat.type === "channel";
    const isFirst = !!(opts && opts.isFirst);
    const who = !mine && chat.type === "group" ? chat.members.find((x) => x.id === m.sender_id) : null;
    const stampBody = m.failedSend ? `Not sent · <button class="link-btn small" data-action="m-retry" data-mid="${esc(m.id)}">Retry</button>`
      : `<span class="wa-ts">${esc(App.clock(m.created_at))}</span>`;
    const stampFull = `${m.edited_at ? "edited · " : ""}${stampBody}`;

    const isStk = !m.locked && !m.failed && isStickerPayload(pl);
    const isSingleMedia = !m.locked && !m.failed && !isStk && (pl.k === "image" || pl.k === "video" || pl.k === "gif");
    const isAlbum = !m.locked && !m.failed && pl.k === "album" && Array.isArray(pl.items) && pl.items.length > 0;
    const isCall = !m.locked && !m.failed && pl.k === "call";

    let body = "";
    let customStamp = false;
    let showFwd = false;
    let bubbleExtraCls = "";

    if (m.locked || m.failed) body = `<span class="undec">${icon("lock")} Encrypted · couldn't unlock on this device</span>`;
    else if (isStk) {
      customStamp = true;
      showFwd = !m.id.startsWith("tmp-");
      bubbleExtraCls = "media loka-stk-frameless";
      const stkInner = pl.k === "svg_sticker"
        ? renderSvgSticker(pl)
        : pl.u
          ? `<img class="wa-stk-img" src="${esc(pl.u)}" alt="${esc(pl.t || "Sticker")}" loading="lazy">`
          : `<span class="sticker">${esc(pl.t || "")}</span>`;
      body = `<div class="wa-stk-box">${stkInner}</div><div class="wa-stk-pill">${stampFull}</div>`;
    } else if (isAlbum) {
      customStamp = true;
      showFwd = !m.id.startsWith("tmp-");
      bubbleExtraCls = "media wa-media-bub wa-album-bub";
      const items = pl.items;
      const gridCls = items.length === 2 ? "wa-alb-2" : items.length === 3 ? "wa-alb-3" : "wa-alb-4";
      const extra = items.length > 4 ? items.length - 4 : 0;
      const cap = (pl.t || "").trim();
      body = `<div class="wa-album-grid ${gridCls}">${items.slice(0, 4).map((it, idx) => mediaFrameHtml(it, m, { idx, moreCount: idx === 3 && extra > 0 ? extra : 0 })).join("")}</div>`
        + (cap ? `<div class="wa-media-cap"><span class="txt">${esc(cap)}</span><span class="t">${stampFull}</span></div>`
          : `<div class="wa-alb-foot"><span class="t">${stampFull}</span></div>`);
    } else if (isSingleMedia) {
      customStamp = true;
      showFwd = !m.id.startsWith("tmp-");
      bubbleExtraCls = "media wa-media-bub";
      const cap = (pl.cap || (pl.k !== "gif" ? (pl.t || "") : "")).trim();
      const item = { ...pl, _localUrl: m.localUrl || "" };
      body = mediaFrameHtml(item, m, { idx: 0, overlayStamp: cap ? "" : stampFull })
        + (cap ? `<div class="wa-media-cap"><span class="txt">${esc(cap)}</span><span class="t">${stampFull}</span></div>` : "");
    } else if (isCall) {
      customStamp = true;
      bubbleExtraCls = "loka-call-bub wa-call";
      const isVid = !!pl.video || /video/i.test(pl.t || "");
      const isMiss = !!pl.missed || /miss|no answer|unanswered|declined/i.test(pl.t || "");
      const durText = !isMiss && pl.d ? App.dur(pl.d) : (pl.durText || "");
      if (isMiss && !mine) bubbleExtraCls += " missed";
      const callTime = `<span class="wa-ts">${esc(App.clock(m.created_at))}</span>`;
      body = buildCallBubbleHtml({ mine, isVid, isMiss, durText, stampHtmlStr: callTime });
    }
    else if (pl.k === "music") body = musicCard(pl);
    else if (pl.k === "share") body = shareCard(pl);
    else if (pl.k === "doc") body = renderDocCard(m);
    else if (pl.k === "location") body = renderLocationCard(pl);
    else if (pl.k === "contact") body = renderContactCard(pl);
    else if (pl.k === "poll") body = renderPollCard(m);
    else if (pl.k === "pay") body = renderPayCard(pl);
    else if (pl.k === "event") body = renderEventCard(m);
    else if (pl.k === "audio" || pl.k === "voice") body = attHtml(m);
    else body = `<span class="txt">${esc(pl.t || "")}</span>`;

    const rq = pl.r, rname = rq ? (rq.u ? "@" + rq.u : rq.n || "someone") : "";
    const reply = rq ? `<div class="m-rep" data-action="m-jump" data-mid="${esc(rq.id)}"><span class="m-rep-l">Replied to ${esc(rname)}</span><span class="m-rep-q"><i class="m-rep-bar"></i>${/^https:\/\//i.test(rq.th || "") ? `<img src="${esc(rq.th)}" alt="" loading="lazy">` : ""}<span class="m-rep-t">${esc(rq.p || "")}</span></span></div>` : "";
    const snap = pl.ns && App.noteSnapshot ? App.noteSnapshot(pl.ns) : "";
    const isMediaBub = isStk || isAlbum || isSingleMedia || pl.k === "share";

    const tsMs = Date.parse(m.created_at) || 0;
    const ccAttr = m._callcardId ? `data-callcard="${esc(m._callcardId)}"` : "";
    // Screenshot 3: Channel broadcast card with clean dark surface + quick Forward pill underneath
    if (isCh) {
      return `<div class="mrow loka-ch-row ${m.pending ? "pending" : ""} ${opts && opts.enter ? "v34-msg-enter" : ""}" data-mid="${esc(m.id)}" data-ts="${esc(String(tsMs))}" ${ccAttr}>
        <div class="m-unit loka-ch-unit">${reply}
          <div class="bubble loka-ch-card ${isMediaBub ? "media" : ""} ${bubbleExtraCls} ${m.failed ? "fail" : ""}" ${m.id.startsWith("tmp-") ? "" : `data-dbl="react-heart" data-mid="${esc(m.id)}"`}>
            ${pl.fw ? `<span class="muted small loka-fw-tag">${SVGI.forwardDbl}Forwarded</span>` : ""}${snap}${body}
            ${customStamp ? "" : `<div class="loka-ch-meta">${stampFull}</div>`}
          </div>
          <div class="loka-ch-foot">
            ${reactHtml(m, chat)}
            ${!m.id.startsWith("tmp-") ? `<button type="button" class="loka-ch-fwd-pill" data-action="ch-forward" data-mid="${esc(m.id)}" aria-label="Forward broadcast">${SVGI.forwardDbl}</button>` : ""}
          </div>
        </div>
      </div>`;
    }

    const callAttr = isCall ? `role="button" tabindex="0" data-v31-callback="${(!!pl.video || /video/i.test(pl.t || "")) ? "video" : "voice"}"` : "";
    const bubbleHtml = `<div class="bubble ${isMediaBub ? "media" : ""} ${bubbleExtraCls} ${m.failed ? "fail" : ""}" ${callAttr} ${m.id.startsWith("tmp-") || isCall ? "" : `data-dbl="react-heart" data-mid="${esc(m.id)}"`}>
      ${who ? `<span class="who">${esc(who.display_name)}</span>` : ""}${pl.fw ? `<span class="muted small loka-fw-tag">${SVGI.forwardDbl}Forwarded</span>` : ""}${snap}${body}${customStamp ? "" : `<span class="t">${stampFull}</span>`}${reactHtml(m, chat)}</div>`;
    const fwdBtn = showFwd ? `<button type="button" class="wa-fwd-fab" data-action="m-forward" data-mid="${esc(m.id)}" aria-label="Forward">${SVGI.waForward}</button>` : "";
    const bubBlock = showFwd
      ? `<div class="wa-media-row ${mine ? "mine" : ""}">${mine ? fwdBtn + bubbleHtml : bubbleHtml + fwdBtn}</div>`
      : bubbleHtml;

    return `<div class="mrow ${mine ? "mine" : ""} ${isFirst ? "grp-first" : ""} ${isStk ? "is-stk" : ""} ${m.pending ? "pending" : ""} ${opts && opts.enter ? "v34-msg-enter" : ""}" data-mid="${esc(m.id)}" data-ts="${esc(String(tsMs))}" ${ccAttr}>
      ${!mine && chat.type === "group" ? `<span class="m-av" data-action="open-profile" data-user="${esc((who && who.username) || "")}">${avatar(who, "xs")}</span>` : ""}
      <div class="m-unit">${reply}${bubBlock}</div>
      ${m.id.startsWith("tmp-") || m._callcardId ? "" : `<button class="m-reply" data-action="m-reply" data-mid="${esc(m.id)}" aria-label="Reply">${icon("reply")}</button>`}</div>`;
  }
  function findItemByPath(chat, path) {
    const list = msgStore.get(chat.id) || [];
    for (const m of list) {
      const pl = m && m.payload;
      if (!pl) continue;
      if (pl.p === path) return { m, item: pl };
      if (pl.k === "album" && Array.isArray(pl.items)) {
        const it = pl.items.find((x) => x && x.p === path);
        if (it) return { m, item: it };
      }
    }
    return { m: null, item: null };
  }
  function hydrate(chat, scope) {
    $$(".att[data-path]", scope || $("#msgs")).forEach(async (el) => {
      const path = el.dataset.path, kind = el.dataset.kind, inFrame = el.dataset.frame === "1";
      if (el.dataset.busy) return; el.dataset.busy = "1";
      try {
        let url = attCache.get(path);
        const { m, item } = findItemByPath(chat, path);
        if (!url) {
          if (m && !m.encrypted) {
            url = api.publicUrl(path);
          } else {
            const res = await fetch(api.publicUrl(path));
            if (!res.ok) throw new Error("Attachment unavailable (" + res.status + ")");
            const plain = await C.decryptBytes(await keyForEpoch(chat, m && m.key_epoch), await res.arrayBuffer());
            url = URL.createObjectURL(new Blob([plain], { type: (item && item.m) || (m && m.payload.m) || "application/octet-stream" }));
          }
          attCache.set(path, url);
        }
        if (el.isConnected) { el.outerHTML = mediaTag(kind, url, item || (m && m.payload) || {}, { inFrame }); }
      } catch (e) { if (el.isConnected) el.innerHTML = `<span class="muted small">Couldn't load</span>`; }
    });
  }
  const hiddenMsgKey = () => "loka_hidden_msgs:" + (S.user ? S.user.id : "");
  const getHiddenMsgs = () => { try { const a = JSON.parse(localStorage.getItem(hiddenMsgKey()) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const setHiddenMsgs = (a) => { try { localStorage.setItem(hiddenMsgKey(), JSON.stringify(a.slice(-400))); } catch (e) { /* ignore */ } };
  const pendingMsgDeletes = new Map();
  function readCallCardMsgs(cid) {
    try {
      const raw = JSON.parse(localStorage.getItem("loka_callcards:" + cid) || "[]");
      if (!Array.isArray(raw)) return [];
      return raw.filter((c) => c && c.id).map((c) => {
        const mine = c.sender_id && S.user ? c.sender_id === S.user.id : !!c.mine;
        const iso = c.created_at || c.ts || new Date(0).toISOString();
        return {
          id: "cc-" + c.id,
          _callcardId: c.id,
          conversation_id: cid,
          sender_id: mine ? (S.user && S.user.id) : "__peer__",
          created_at: iso,
          encrypted: false,
          reactions: [],
          payload: { k: "call", video: !!c.video, missed: !!c.missed, d: c.dur || 0, t: c.video ? "Video call" : "Voice call" },
        };
      });
    } catch (e) { return []; }
  }
  function paintMessages(chat, list, opts) {
    const box = $("#msgs"); if (!box || openId !== chat.id) return;
    const isCh = chat.type === "channel";
    const st = getChSettings(chat.id);
    const hiddenSet = new Set(getHiddenMsgs());
    const callMsgs = readCallCardMsgs(chat.id);
    const combined = (list || []).concat(callMsgs).filter((m) => m && !hiddenSet.has(m.id));
    const visible = mineOnly(chat.id, combined)
      .filter((m) => !isMsgExpired(m))
      .sort((a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0));
    const slice = visible.slice(-(shown.get(chat.id) || PAGE));
    const banner = isCh
      ? (st.profile_privacy !== false ? `<div class="loka-ch-privacy">${icon("shield")}<span>This channel has added privacy for your profile and phone number. Your details are only visible to you.</span></div>` : "")
      : `<div class="e2e-banner">${icon("lock")}<span>${bannerText(visible)}</span></div>`;
    const anchorPrev = opts && opts.anchorPrev;
    const atBottom = !anchorPrev && (!box.querySelector(".mrow") || box.scrollHeight - box.scrollTop - box.clientHeight < 80);
    const fromBottom = box.scrollHeight - box.scrollTop;
    let lastDay = "", lastSender = null, prevStk = false, timeline = "";
    slice.forEach((m) => {
      const dk = dayKeyOf(m.created_at);
      const dayChanged = !!(dk && dk !== lastDay);
      if (dayChanged) {
        lastDay = dk;
        timeline += `<div class="loka-date-pill" data-lk-day><span>${esc(formatDatePill(m.created_at))}</span></div>`;
      }
      const isStk = isStickerPayload(m.payload);
      const isFirst = dayChanged || prevStk || isStk || m.sender_id !== lastSender;
      lastSender = m.sender_id;
      prevStk = isStk;
      timeline += msgHtml(chat, m, { isFirst });
    });
    if (setHtml(box, pinBarHtml(chat, visible) + banner + (slice.length ? timeline
      : `<div class="conv-empty"><div><p>${isCh ? "No broadcasts yet." : "No messages yet. Say hello!"}</p></div></div>`))) {
      if (anchorPrev) {
        box.scrollTop = Math.max(0, anchorPrev.scrollTop + (box.scrollHeight - anchorPrev.scrollHeight));
      } else {
        box.scrollTop = atBottom ? box.scrollHeight : Math.max(0, box.scrollHeight - fromBottom);
      }
    }
    if (atBottom && !anchorPrev) {
      box.scrollTop = box.scrollHeight;
      if (!box._bottomPin) {
        box._bottomPin = true;
        const stop = () => { box._bottomPin = false; };
        ["touchstart", "wheel", "pointerdown", "keydown"].forEach(type => box.addEventListener(type, stop, { once: true, passive: true }));
        box.addEventListener("load", () => { if (box._bottomPin) box.scrollTop = box.scrollHeight; }, true);
        requestAnimationFrame(() => { if (box.isConnected && box._bottomPin) box.scrollTop = box.scrollHeight; });
      }
    }
    hydrate(chat);
  }
  function repaintMsg(chat, m) {
    const row = $(`.mrow[data-mid="${m.__oldId || m.id}"]`); if (!row) return;
    row.outerHTML = msgHtml(chat, m, { isFirst: row.classList.contains("grp-first") });
    $("#msgs")._html = null;
    hydrate(chat, $("#msgs"));
  }
  function appendMessage(chat, m) {
    if (isMsgExpired(m) || !mineOnly(chat.id, [m]).length) return false;
    const list = msgStore.get(chat.id) || [];
    if (list.some((x) => x.id === m.id)) return false;
    const prevLast = list.length ? list[list.length - 1] : null;
    const newTs = Date.parse(m.created_at) || 0;
    const outOfOrder = !!(prevLast && (Date.parse(prevLast.created_at) || 0) > newTs);
    list.push(m);
    if (outOfOrder) list.sort((a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0));
    msgStore.set(chat.id, list);
    if (openId !== chat.id) return true;
    if ((shown.get(chat.id) || PAGE) > PAGE) shown.set(chat.id, shown.get(chat.id) + 1);
    if (outOfOrder) { paintMessages(chat, list); return true; }
    const box = $("#msgs"); if (!box) return true;
    box._html = null;
    const empty = box.querySelector(".conv-empty"); if (empty) empty.remove();
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 160 || m.sender_id === S.user.id;
    const dk = dayKeyOf(m.created_at);
    const prev = list.length > 1 ? list[list.length - 2] : null;
    const dayChanged = !!(dk && (!prev || dayKeyOf(prev.created_at) !== dk));
    if (dayChanged) {
      box.insertAdjacentHTML("beforeend", `<div class="loka-date-pill" data-lk-day><span>${esc(formatDatePill(m.created_at))}</span></div>`);
    }
    const isStk = isStickerPayload(m.payload);
    const isFirst = dayChanged || !prev || prev.sender_id !== m.sender_id || isStickerPayload(prev.payload) || isStk;
    box.insertAdjacentHTML("beforeend", msgHtml(chat, m, { isFirst, enter: m.sender_id !== S.user.id || !m.pending }));
    // v34.7: outgoing bubble motion — text pops from the bottom-right, GIF/sticker pops in mid-air
    if (m.sender_id === S.user.id) {
      const row = box.lastElementChild;
      if (row && row.classList.contains("mrow")) {
        const cls = (isStk || (m.payload && m.payload.k === "gif")) ? "v34-out-pop" : "v34-out-text";
        row.classList.add(cls);
        setTimeout(() => row.classList.remove(cls), 260);
      }
    }
    hydrate(chat, box);
    if (near) box.scrollTop = box.scrollHeight;
    return true;
  }

  // ---------- sending (optimistic) ----------
  async function sendPayload(chat, payload, extra) {
    const disSec = (chat.type === "group" || chat.type === "channel") ? Number(getChSettings(chat.id).disappearing_sec || 0) : 0;
    const enriched = disSec > 0 && !payload.exp ? { ...payload, exp: Date.now() + disSec * 1000 } : payload;
    const tmp = { id: "tmp-" + uid(), conversation_id: chat.id, sender_id: S.user.id, created_at: new Date().toISOString(), encrypted: chat.type !== "channel", payload: enriched, pending: true, failed: false, reactions: [], ...extra };
    appendMessage(chat, tmp);
    // v35.1: soft send confirmation the instant the message is optimistically placed (mute-gated)
    if (App.playSendSound) App.playSendSound();
    previews.set(chat.id, previewMsg(chat, { payload: enriched })); savePreviews(S.chats); paintList();
    await transmit(chat, tmp);
    return tmp;
  }
  async function transmit(chat, tmp, attempt) {
    tmp.pending = true; tmp.failedSend = false; repaintMsg(chat, tmp);
    try {
      let body;
      if (chat.type === "channel") {
        const payload = { ...tmp.payload };
        if (payload._file) {
          const cleanName = String(payload.n || "file").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 48);
          const path = `${S.user.id}/ch/${uid()}_${cleanName}`;
          await api.upload(path, payload._file, payload.m || "application/octet-stream");
          payload.p = path; delete payload._file;
          const pubUrl = api.publicUrl(path);
          attCache.set(path, tmp.localUrl || pubUrl);
          rememberRecentMedia(pubUrl, payload.k, payload.n);
        } else if (payload.k === "album" && Array.isArray(payload.items)) {
          payload.items = await Promise.all(payload.items.map(async (it) => {
            if (!it._file) return it;
            const cleanName = String(it.n || "file").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 48);
            const path = `${S.user.id}/ch/${uid()}_${cleanName}`;
            await api.upload(path, it._file, it.m || "application/octet-stream");
            const pubUrl = api.publicUrl(path);
            attCache.set(path, it._localUrl || pubUrl);
            rememberRecentMedia(pubUrl, it.k, it.n);
            const { _file, _localUrl, ...rest } = it;
            return { ...rest, p: path };
          }));
        }
        const isPlainText = payload.k === "text" && !payload.r && !payload.fw && !payload.exp;
        body = { conversation_id: chat.id, ciphertext: isPlainText ? (payload.t || "") : JSON.stringify({ v: 1, ...payload }), iv: "" };
        tmp.__payload = payload;
      } else {
        const { key, epoch } = await sessionKey(chat, attempt > 0);
        const payload = { ...tmp.payload };                     // keep tmp.payload pristine until the send succeeds
        if (payload._file) {                                    // attachment: encrypt + upload first
          const bytes = await C.encryptBytes(key, await payload._file.arrayBuffer());
          const path = `${S.user.id}/chat/${uid()}.bin`;
          await api.upload(path, new Blob([bytes], { type: "application/octet-stream" }), "application/octet-stream");
          payload.p = path; delete payload._file;
          if (tmp.localUrl) attCache.set(path, tmp.localUrl);
        } else if (payload.k === "album" && Array.isArray(payload.items)) {
          payload.items = await Promise.all(payload.items.map(async (it) => {
            if (!it._file) return it;
            const bytes = await C.encryptBytes(key, await it._file.arrayBuffer());
            const path = `${S.user.id}/chat/${uid()}.bin`;
            await api.upload(path, new Blob([bytes], { type: "application/octet-stream" }), "application/octet-stream");
            if (it._localUrl) attCache.set(path, it._localUrl);
            const { _file, _localUrl, ...rest } = it;
            return { ...rest, p: path };
          }));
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
      writeMsgCache(chat.id, msgStore.get(chat.id) || []);
      const note = openId === chat.id && $("#msgs .e2e-banner span"); if (note) note.textContent = bannerText(msgStore.get(chat.id) || []);
      chat.last_message = sent; chat.last_message_at = sent.created_at;
    } catch (e) {
      if (e && e.status === 409 && !attempt) { App.e2ee.reset(); return transmit(chat, tmp, 1); }   // key rotated elsewhere -> refresh + retry once
      tmp.pending = false; tmp.failedSend = true; repaintMsg(chat, tmp);
      fail(e, "Couldn't send");
    }
  }
  App.actions["m-retry"] = (el) => { const chat = find(openId), m = (msgStore.get(openId) || []).find((x) => x.id === el.dataset.mid); if (chat && m) transmit(chat, m); };

  App.actions["att-doc-dl"] = async (el) => {
    const chat = find(openId), m = (msgStore.get(openId) || []).find((x) => x.id === (el && el.dataset && el.dataset.mid));
    if (!chat || !m || !m.payload) return;
    await App.busy(el, async () => {
      const pl = m.payload;
      let url = m.localUrl || attCache.get(pl.p);
      if (!url && pl.p) {
        if (!m.encrypted) {
          url = api.publicUrl(pl.p);
        } else {
          const res = await fetch(api.publicUrl(pl.p));
          if (!res.ok) throw new Error("Document unavailable (" + res.status + ")");
          const plain = await C.decryptBytes(await keyForEpoch(chat, m.key_epoch), await res.arrayBuffer());
          url = URL.createObjectURL(new Blob([plain], { type: pl.m || "application/octet-stream" }));
        }
        attCache.set(pl.p, url);
      }
      if (!url) throw new Error("Document still uploading");
      const a = document.createElement("a");
      a.href = url; a.download = pl.n || "document"; a.target = "_blank"; a.rel = "noopener noreferrer";
      document.body.appendChild(a); a.click(); a.remove();
    });
  };

  App.actions["poll-vote"] = async (el) => {
    const chat = find(openId), m = (msgStore.get(openId) || []).find((x) => x.id === (el && el.dataset && el.dataset.mid));
    if (!chat || !m || m.id.startsWith("tmp-")) return;
    const key = "poll:" + el.dataset.idx;
    const mine = (m.reactions || []).some((r) => r.user_id === S.user.id && r.emoji === key);
    await react(m.id, mine ? "" : key);
  };

  App.actions["event-rsvp"] = async (el) => {
    const chat = find(openId), m = (msgStore.get(openId) || []).find((x) => x.id === (el && el.dataset && el.dataset.mid));
    if (!chat || !m || m.id.startsWith("tmp-")) return;
    const key = el.dataset.val === "ev:maybe" ? "ev:maybe" : "ev:yes";
    const mine = (m.reactions || []).some((r) => r.user_id === S.user.id && r.emoji === key);
    await react(m.id, mine ? "" : key);
  };

  App.actions["ch-forward"] = (el) => {
    const chat = find(openId), m = (msgStore.get(openId) || []).find((x) => x.id === (el && el.dataset && el.dataset.mid));
    if (chat && m && !m.id.startsWith("tmp-")) forwardPicker(m);
  };

  App.forms.send = async (form, data) => {
    const chat = find(form.dataset.id), text = (data.text || "").trim();
    if (!chat || !text) return;
    const input = form.querySelector("textarea[name=text], input[name=text]");
    pulseSendBtn(form);
    // Immediately snap composer back to idle bar showing Emoji/GIF/Sticker, Attach, Camera, and Mic
    resetComposer(form);
    if (editing) { const mid = editing; editing = null; clearReply(); await doEdit(chat, mid, text); return; }
    const payload = chat.type === "channel" ? { k: "text", t: text } : { k: "text", t: text, ...(replyTo ? { r: replyTo } : {}) };
    clearReply();
    sendPayload(chat, payload);
    if (input && App.isDesktop()) input.focus();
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
    const inp = $(".composer textarea[name=text], .composer input[name=text]"); if (inp) inp.focus();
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
    let sx = 0, sy = 0, locked = 0, pull = 0, row = null, unit = null, rep = null;
    const cleanup = (trigger) => {
      if (!row) return;
      const r = row, u = unit, ind = rep, p = pull, did = locked === 1;
      row = unit = rep = null; locked = 0; pull = 0;
      r.classList.remove("v35-swiping", "v35-swipe-ready");
      if (u) u.style.transform = "";
      if (ind) {
        ind.style.opacity = "0";
        setTimeout(() => { if (ind.parentNode) ind.remove(); }, 200);
      }
      if (did && trigger && p >= 42) {
        const m = (msgStore.get(chat.id) || []).find((x) => x.id === r.dataset.mid);
        if (m && !m.failed && !m.id.startsWith("tmp-")) setReply(m, chat);
      }
    };
    box.addEventListener("touchstart", (e) => {
      const t = e.touches[0];
      if (!t || t.clientX < 24) { row = null; return; }
      const r = e.target.closest(".mrow");
      if (!r || !r.dataset.mid || r.dataset.mid.startsWith("tmp-") || r.dataset.mid.startsWith("cc-")) { row = null; return; }
      sx = t.clientX; sy = t.clientY; locked = 0; pull = 0; row = r; unit = $(".m-unit", r); rep = null;
    }, { passive: true });
    box.addEventListener("touchmove", (e) => {
      if (!row || !unit) return;
      const t = e.touches[0]; if (!t) return;
      const dx = t.clientX - sx, dy = t.clientY - sy;
      if (!locked) {
        if (Math.abs(dx) < 9 && Math.abs(dy) < 9) return;
        if (dx <= 0 || Math.abs(dy) > Math.abs(dx) * 0.85) { row = null; return; }
        locked = 1;
        row.classList.add("v35-swiping");
        rep = document.createElement("span");
        rep.className = "v35-swipe-rep";
        rep.setAttribute("aria-hidden", "true");
        rep.innerHTML = icon("reply");
        row.insertBefore(rep, row.firstChild);
      }
      pull = Math.max(0, Math.min(68, dx * 0.62));
      unit.style.transform = `translate3d(${pull.toFixed(1)}px, 0, 0)`;
      row.classList.toggle("v35-swipe-ready", pull >= 42);
      if (rep) {
        const k = Math.min(1, pull / 42);
        rep.style.opacity = String(k);
        rep.style.transform = `translate3d(${Math.min(14, (pull - 12) * 0.35).toFixed(1)}px, -50%, 0) scale(${(0.72 + 0.38 * k).toFixed(3)})`;
      }
    }, { passive: true });
    box.addEventListener("touchend", () => cleanup(true), { passive: true });
    box.addEventListener("touchcancel", () => cleanup(false), { passive: true });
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
    const chat = find(openId);
    if (chat && chat.type === "group" && getChSettings(chat.id).group_reactions === false) return;
    const mid = el.dataset.mid;
    const m = (msgStore.get(openId) || []).find((x) => x.id === mid);
    App.burst(el, pt);
    if (m && !m.reactions.some((r) => r.user_id === S.user.id && r.emoji === "❤️")) react(mid, "❤️");
    const rowNow = $(`.mrow[data-mid="${mid}"]`);
    if (rowNow) {
      $$(".rx", rowNow).forEach((rx) => {
        if ((rx.textContent || "").includes("❤")) {
          rx.classList.remove("v35-rx-pop");
          void rx.offsetWidth;
          rx.classList.add("v35-rx-pop");
          setTimeout(() => rx.classList.remove("v35-rx-pop"), 320);
        }
      });
    }
  };
  App.actions["m-react"] = (el) => {
    const chat = find(openId);
    if (chat && chat.type === "group" && getChSettings(chat.id).group_reactions === false) { toast("Group reactions are disabled by admins"); return; }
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
    const st = getChSettings(chat.id), allowRx = !(chat.type === "group" && st.group_reactions === false), restricted = !!(chat.type === "group" && st.restricted_chat && !isManager(chat));
    const pl = m.payload, mine = m.sender_id === S.user.id, text = pl.k === "text" ? pl.t || "" : "", pinned = chat.pinned_message_id === m.id;
    const myRx = (m.reactions.find((r) => r.user_id === S.user.id) || {}).emoji;
    const items = canPost(chat) ? [["reply", "reply", "Reply"]] : [];
    if (!restricted) items.push(["forward", "forward", "Forward"]);
    if (mine && pl.k === "text" && canPost(chat)) items.push(["edit", "edit", "Edit"]);
    if (text && !restricted) items.push(["copy", "copy", "Copy"], ["translate", "translate", "Translate"]);
    if (canPost(chat)) items.push(["pin", "pin", pinned ? "Unpin" : "Pin"]);
    if (mine) items.push(["unsend", "trash", "Unsend"]);
    const mk = (tag, cls, html) => { const n = document.createElement(tag); n.className = cls; if (html) n.innerHTML = html; return n; };
    const back = mk("div", "mctx-back");
    const pill = allowRx ? mk("div", "mctx-pill", REACT_SET.map((e) => `<button type="button" data-e="${e}" class="${e === myRx ? "mine" : ""}">${e}</button>`).join("") + '<button type="button" class="more" data-more="1" aria-label="More reactions">+</button>') : null;
    const menu = mk("div", "mctx-menu", items.map(([k, ic, label]) => `<button type="button" data-a="${k}" class="${k === "unsend" ? "danger-t" : ""}">${icon(ic)}${label}</button>`).join(""));
    const clone = mk("div", `mrow ${mine ? "mine" : ""} mctx-clone`);
    const cb = bub.cloneNode(true); cb.removeAttribute("data-dbl"); clone.appendChild(cb);
    const r = bub.getBoundingClientRect();
    document.body.append(back, ...(pill ? [pill] : []), clone, menu);
    const vw = innerWidth, vh = innerHeight, pad = 8, ph = pill ? (pill.offsetHeight || 52) : 0, pw = pill ? pill.offsetWidth : 0, mw = menu.offsetWidth, mh = menu.offsetHeight;
    const avail = vh - pad * 2 - ph - mh - 16, ch = Math.min(r.height, Math.max(60, avail));
    let top = Math.max(r.top, ph + pad + 8);
    if (top + ch + 8 + mh > vh - pad) top = Math.max(ph + pad + 8, vh - pad - mh - 8 - ch);
    Object.assign(clone.style, { left: r.left + "px", top: top + "px", width: r.width + "px", maxHeight: ch + "px", overflow: "hidden" });
    if (pill) { pill.style.top = top - ph - 8 + "px"; pill.style.left = clamp(mine ? r.right - pw : r.left, pad, vw - pw - pad) + "px"; }
    menu.style.top = top + ch + 8 + "px"; menu.style.left = clamp(mine ? r.right - mw : r.left, pad, vw - mw - pad) + "px";
    mctx = pill ? [back, pill, clone, menu] : [back, clone, menu]; mctxAt = Date.now();
    back.addEventListener("click", () => { if (Date.now() - mctxAt > 450) closeCtx(); });
    back.addEventListener("contextmenu", (e) => { e.preventDefault(); if (Date.now() - mctxAt > 450) closeCtx(); });
    if (pill) pill.addEventListener("click", (e) => {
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
    const bar = $("#reply-bar"), inp = $(".composer textarea[name=text], .composer input[name=text]"); if (!bar || !inp) return;
    bar.hidden = false;
    bar.innerHTML = `<div class="reply-bar"><div class="grow"><b>Editing message</b><div class="muted small ellipsis">${esc((m.payload.t || "").slice(0, 80))}</div></div><button class="icon-btn" data-action="edit-cancel" aria-label="Cancel edit">${icon("close")}</button></div>`;
    inp.value = m.payload.t || "";
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    inp.focus();
  }
  App.actions["edit-cancel"] = () => { editing = null; clearReply(); resetComposer(); };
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

  // ---- unsend (removes it for everyone with 220ms collapse + 5s Undo)
  function flushPendingDeletes() {
    pendingMsgDeletes.forEach((entry, mid) => {
      clearTimeout(entry.timer);
      pendingMsgDeletes.delete(mid);
      api.del("/chats/messages/" + mid).catch(() => {});
    });
  }
  window.addEventListener("pagehide", flushPendingDeletes);
  async function unsendMsg(chat, m, rowOverride) {
    const list = msgStore.get(chat.id) || [], i = list.indexOf(m); if (i < 0) return;
    const row = rowOverride || $(`.mrow[data-mid="${m.id}"]`);
    list.splice(i, 1);
    writeMsgCache(chat.id, list);
    const prevPinned = chat.pinned_message_id;
    if (prevPinned === m.id) { chat.pinned_message_id = null; updatePinBar(chat); }
    const finishCollapse = () => { const b = $("#msgs"); if (b) b._html = null; };
    if (App.collapseAndRemove && row) App.collapseAndRemove(row, finishCollapse);
    else if (row) { row.remove(); finishCollapse(); }

    const commit = async () => {
      pendingMsgDeletes.delete(m.id);
      try {
        await api.del("/chats/messages/" + m.id);
        App.cacheDrop("msgs:" + chat.id);
      } catch (e) {
        const curList = msgStore.get(chat.id) || [];
        if (!curList.some((x) => x.id === m.id)) {
          curList.push(m);
          curList.sort((a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0));
          msgStore.set(chat.id, curList);
          writeMsgCache(chat.id, curList);
        }
        if (prevPinned === m.id) { chat.pinned_message_id = prevPinned; updatePinBar(chat); }
        if (openId === chat.id) paintMessages(chat, curList);
        fail(e, "Couldn't unsend");
      }
    };
    const timer = setTimeout(commit, 5000);
    pendingMsgDeletes.set(m.id, { timer });
    if (App.toastUndo) {
      App.toastUndo("Message deleted", () => {
        const entry = pendingMsgDeletes.get(m.id);
        if (entry) { clearTimeout(entry.timer); pendingMsgDeletes.delete(m.id); }
        const curList = msgStore.get(chat.id) || [];
        if (!curList.some((x) => x.id === m.id)) {
          curList.push(m);
          curList.sort((a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0));
          msgStore.set(chat.id, curList);
          writeMsgCache(chat.id, curList);
        }
        if (prevPinned === m.id) { chat.pinned_message_id = prevPinned; updatePinBar(chat); }
        if (openId === chat.id) paintMessages(chat, curList);
      });
    } else {
      clearTimeout(timer);
      commit();
    }
  }

  // ---- translate (chats are E2EE, so the text goes to a third-party API only after the user confirms)
  async function translateMsg(text) {
    if (!(await App.confirm("Translate this message?", "The text is sent to MyMemory, a third-party translation service, because Aurora can't read encrypted messages itself.", "Translate"))) return;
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
    const src = find(openId);
    if (src && src.type === "group" && getChSettings(src.id).restricted_chat && !isManager(src)) {
      toast("Forwarding is restricted in this group");
      return;
    }
    const pl = m.payload, targets = S.chats.filter((c) => c.type !== "channel" || pl.k === "text").filter(canPost);
    const md = modal(`<h3>Forward to...</h3><div class="list-card card">${targets.map((c) => `<div class="user-row" data-fw="${esc(c.id)}">${avatarOf(c)}<div class="grow"><b class="ellipsis" style="display:block">${esc(titleOf(c))}</b></div><button type="button" class="btn sm">Send</button></div>`).join("") || '<p class="muted small" style="padding:14px">No chats yet.</p>'}</div>`, { noFocus: true });
    md.el.addEventListener("click", async (e) => {
      const row = e.target.closest("[data-fw]"); if (!row || row.dataset.done) return;
      row.dataset.done = "1"; const btn = $("button", row); btn.textContent = "Sending...";
      try { await forwardTo(find(row.dataset.fw), m); btn.textContent = "Sent"; }
      catch (er) { delete row.dataset.done; btn.textContent = "Send"; fail(er, "Couldn't forward"); }
    });
  }
  async function resolveAttachmentBlob(srcChat, m, item) {
    const p = item.p;
    let url = item._localUrl || m.localUrl || attCache.get(p) || (!m.encrypted && p ? api.publicUrl(p) : "");
    if (!url && p && m.encrypted) {
      const res = await fetch(api.publicUrl(p));
      if (res.ok) {
        const plain = await C.decryptBytes(await keyForEpoch(srcChat, m.key_epoch), await res.arrayBuffer());
        url = URL.createObjectURL(new Blob([plain], { type: item.m || "application/octet-stream" }));
        attCache.set(p, url);
      }
    }
    if (!url) throw new Error("Let the attachment finish loading first");
    const blob = await (await fetch(url)).blob();
    return new File([blob], item.n || "file", { type: item.m || blob.type });
  }
  async function forwardTo(dst, m) {
    if (!dst) throw new Error("Chat not found");
    const pl = m.payload, keep = replyTo; replyTo = null;
    try {
      const src = find(openId);
      if (["image", "video", "audio", "voice", "doc"].includes(pl.k)) {
        const file = await resolveAttachmentBlob(src, m, pl);
        sendFile(dst, file, pl.k, pl.d, pl.t);
      } else if (pl.k === "album" && Array.isArray(pl.items) && pl.items.length) {
        const files = await Promise.all(pl.items.map((it) => resolveAttachmentBlob(src, m, it)));
        sendAlbum(dst, files, pl.t);
      } else {
        const { r, _file, p, ...rest } = pl;
        sendPayload(dst, dst.type === "channel" ? { k: "text", t: rest.t || "" } : { ...rest, fw: 1 });
      }
    } finally { replyTo = keep; }
  }
  App.actions["m-forward"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const chat = find(openId), m = (msgStore.get(openId) || []).find((x) => x.id === (el && el.dataset && el.dataset.mid));
    if (chat && m && !m.id.startsWith("tmp-")) forwardPicker(m);
  };
  App.actions["wa-gif-audio"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const frame = el.closest(".wa-media-frame");
    const vid = frame && $("video", frame);
    if (!vid) return;
    vid.muted = !vid.muted;
    if (!vid.muted) vid.play().catch(() => {});
    el.classList.toggle("on", !vid.muted);
    el.innerHTML = vid.muted ? SVGI.volOff : SVGI.volOn;
  };
  App.actions["wa-media-open"] = async (el, ev) => {
    if (ev && ev.target && ev.target.closest("[data-action='wa-gif-audio']")) return;
    if (ev) ev.stopPropagation();
    const chat = find(openId), m = (msgStore.get(openId) || []).find((x) => x.id === (el && el.dataset && el.dataset.mid));
    if (!chat || !m || !m.payload) return;
    const pl = m.payload;
    const rawItems = pl.k === "album" && Array.isArray(pl.items) ? pl.items : [{ ...pl, _localUrl: m.localUrl || "" }];
    let idx = Math.max(0, Math.min(rawItems.length - 1, Number(el.dataset.idx || 0)));
    const resolveUrl = async (it) => {
      let url = resolveItemUrl(it, m);
      if (!url && it.p && m.encrypted) {
        const res = await fetch(api.publicUrl(it.p));
        if (res.ok) {
          const plain = await C.decryptBytes(await keyForEpoch(chat, m.key_epoch), await res.arrayBuffer());
          url = URL.createObjectURL(new Blob([plain], { type: it.m || "application/octet-stream" }));
          attCache.set(it.p, url);
        }
      }
      return url;
    };
    const box = document.createElement("div");
    box.className = "v25-full wa-lightbox";
    box.innerHTML = `<button type="button" class="v25-round v25-x" data-lb-close aria-label="Close">${icon("close")}</button>
      <div class="wa-lb-stage"></div>
      ${rawItems.length > 1 ? `<div class="wa-lb-nav"><button type="button" class="v25-round" data-lb-prev aria-label="Previous">${icon("back")}</button><span class="wa-lb-cnt"></span><button type="button" class="v25-round" data-lb-next aria-label="Next">${SVGI.chevR}</button></div>` : ""}
      ${pl.t && pl.k !== "gif" ? `<div class="wa-lb-cap">${esc(pl.t)}</div>` : ""}`;
    document.body.appendChild(box);
    const stage = $(".wa-lb-stage", box), cntEl = $(".wa-lb-cnt", box);
    const showAt = async (i) => {
      idx = (i + rawItems.length) % rawItems.length;
      if (cntEl) cntEl.textContent = `${idx + 1} / ${rawItems.length}`;
      stage.innerHTML = '<div class="spinner"></div>';
      const it = rawItems[idx];
      try {
        const url = await resolveUrl(it);
        if (!box.isConnected) return;
        stage.innerHTML = it.k === "video"
          ? `<video src="${esc(url)}" controls autoplay playsinline></video>`
          : `<img src="${esc(url)}" alt="${esc(it.n || "Media")}">`;
      } catch (e) {
        if (box.isConnected) stage.innerHTML = `<p class="muted">Couldn't load media</p>`;
      }
    };
    box.addEventListener("click", (e) => {
      if (e.target === box || e.target.closest("[data-lb-close]")) { box.remove(); return; }
      if (e.target.closest("[data-lb-prev]")) { showAt(idx - 1); return; }
      if (e.target.closest("[data-lb-next]")) { showAt(idx + 1); return; }
    });
    showAt(idx);
  };

  /** Send a payload (e.g. a shared post) into the E2EE direct chat with @username; opens the chat first if needed. */
  App.sendToUser = async (username, payload) => {
    try {
      const p = payload && payload.k === "share" && S.postCache.get(payload.pid);
      const rich = p && p.author ? { ...payload, au: p.author.username, av: p.author.avatar_url || "" } : payload;
      let chat = S.chats.find((c) => c.type === "direct" && c.members.some((u) => u.username === username));
      if (!chat) { const res = await createChat("direct", "", "", [username]); await loadChats(true); chat = find(res.id); }
      if (!chat) throw new Error("Couldn't open that chat");
      const tmp = await sendPayload(chat, rich);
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

  // ---------- emoji + stickers + GIF picker ----------
  const EMOJI = ("😀 grin|😂 laugh lol|🤣 rofl|😊 smile|😍 love eyes|🥰 adore|😘 kiss|😎 cool|🤔 think|😢 cry sad|😭 sob|😡 angry|😴 sleep|🤯 mind blown|🥳 party|😇 angel|😉 wink|🙃 upside|😅 sweat|🤗 hug|😬 grimace|🙄 eyeroll|😮 wow|😱 scream|🤩 star struck|😜 silly|🥺 pleading|😏 smirk|😋 yum|🤤 drool|🤒 sick|🤕 hurt|" +
    "👍 thumbs up yes|👎 thumbs down no|👏 clap|🙌 raise hands|🙏 pray thanks please|💪 strong muscle|🤝 deal handshake|✌️ peace|🤞 luck fingers|👌 ok|👋 wave hi|🤙 call me|🫶 heart hands|✊ fist|☝️ point up|👀 eyes look|🧠 brain|" +
    "❤️ heart love|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🖤 black heart|🤍 white heart|💔 broken heart|💕 hearts|💖 sparkle heart|💯 hundred|🔥 fire hot|✨ sparkles|⭐ star|🌟 glow|💥 boom|🎉 party popper|🎊 confetti|🎁 gift|🏆 trophy win|🥇 gold medal|" +
    "🐶 dog|🐱 cat|🦊 fox|🐼 panda|🦁 lion|🐸 frog|🦄 unicorn|🐢 turtle|🌹 rose|🌸 blossom|🌈 rainbow|☀️ sun|🌙 moon|⚡ lightning|❄️ snow|🌊 wave|🍕 pizza|🍔 burger|🍟 fries|🍩 donut|🍦 ice cream|☕ coffee|🍺 beer|🍷 wine|🎂 cake|" +
    "⚽ football soccer|🏀 basketball|🏏 cricket|🎮 gaming|🎵 music note|🎧 headphones|🎤 mic sing|📸 camera|🚀 rocket|✈️ plane|🚗 car|🏠 home|💡 idea|📚 books|💻 laptop|📱 phone|⏰ clock time|✅ check done|❌ cross|⚠️ warning|🔒 lock|🎯 target|💸 money fly|🤑 money face").split("|").map((s) => { const i = s.indexOf(" "); return [s.slice(0, i), s.slice(i + 1)]; });
  const STICKERS = [];
  App.STICKERS = STICKERS;

  function closePicker(immediate) {
    const p = $("#picker"); if (!p || p.hidden) return;
    if (immediate) { p.hidden = true; p.classList.remove("v35-picker-closing"); p.style.transform = ""; p.style.transition = ""; return; }
    p.classList.add("v35-picker-closing");
    p.style.transition = "transform 180ms cubic-bezier(0.32, 0, 0.67, 0)";
    p.style.transform = "translate3d(0, 100%, 0)";
    setTimeout(() => {
      if (p.classList.contains("v35-picker-closing")) {
        p.hidden = true;
        p.classList.remove("v35-picker-closing");
        p.style.transition = "";
        p.style.transform = "";
      }
    }, 185);
  }
  App.actions["pick-toggle"] = () => {
    const p = $("#picker"); if (!p) return;
    if (!p.hidden) { closePicker(); return; }
    p.classList.remove("v35-picker-closing");
    p.hidden = false;
    if (!p.dataset.tab || p.dataset.tab === "klipy-stk") p.dataset.tab = "sticker";
    paintPicker();
  };
  const PICKER_MOODS = [
    ["hi", "Hi", "👋"],
    ["haha", "Haha", "😂"],
    ["love", "Love", "❤️"],
    ["sad", "Sad", "😢"],
    ["wow", "Wow", "😮"],
    ["fire", "Fire", "🔥"],
  ];
  const pkState = { page: 1, hasNext: false, loading: false, seq: 0, cat: "", mood: "" };

  function wirePickerSwipe(p) {
    if (!p || p.dataset.pkSwipe) return;
    p.dataset.pkSwipe = "1";
    let y0 = null, x0 = 0, t0 = 0, dy = 0, dragging = false;
    p.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      if (e.target.closest(".hscroll, input, textarea")) return;
      const grid = $("#pk-grid", p);
      if (grid && grid.contains(e.target) && grid.scrollTop > 2) return;
      x0 = t.clientX; y0 = t.clientY; t0 = performance.now(); dy = 0; dragging = false;
    }, { passive: true });
    p.addEventListener("touchmove", (e) => {
      if (y0 === null) return;
      const t = e.touches[0], d = t.clientY - y0;
      if (!dragging) {
        if (Math.abs(t.clientX - x0) > Math.abs(d) + 8 || d < -6) { y0 = null; return; }
        if (d < 8) return;
        dragging = true;
        p.style.transition = "none";
      }
      if (e.cancelable) e.preventDefault();
      dy = Math.max(0, d);
      p.style.transform = `translate3d(0,${dy}px,0)`;
    }, { passive: false });
    const end = () => {
      if (y0 === null) return;
      y0 = null;
      if (!dragging) return;
      dragging = false;
      const fast = dy > 24 && dy / Math.max(1, performance.now() - t0) > 0.45;
      p.style.transition = "transform 260ms cubic-bezier(0.32, 0.72, 0, 1)";
      if (dy > 85 || fast) {
        p.style.transform = "translate3d(0,100%,0)";
        setTimeout(() => { p.hidden = true; p.style.transition = ""; p.style.transform = ""; }, 260);
      } else {
        p.style.transform = "translate3d(0,0,0)";
        setTimeout(() => { if (!p.hidden) { p.style.transition = ""; p.style.transform = ""; } }, 270);
      }
    };
    p.addEventListener("touchend", end, { passive: true });
    p.addEventListener("touchcancel", end, { passive: true });
  }

  function paintPicker(query) {
    const p = $("#picker"); if (!p) return;
    wirePickerSwipe(p);
    p.style.transform = "";
    p.style.transition = "";
    let tab = p.dataset.tab || "sticker";
    if (tab === "klipy-stk") { tab = "sticker"; p.dataset.tab = "sticker"; }
    const q = (query || "").toLowerCase();
    const isGifTab = tab === "gif";
    const stkApi = window.LokaUploader && window.LokaUploader.stickers;
    const curMood = (stkApi && typeof stkApi.getMood === "function" && stkApi.getMood()) || "";
    if (!query) pkState.cat = "";
    p.classList.toggle("pk-searching", !!(query || isGifTab));
    p.classList.remove("is-editing");
    p.innerHTML = `<div class="pk-grab" aria-hidden="true"></div>
      <div class="pk-tabs">
        <button type="button" class="pk-search-btn" data-action="pk-search-toggle" aria-label="Search">${SVGI.search}</button>
        <div class="pk-seg" role="tablist">
          <button type="button" data-action="pk-tab" data-tab="emoji" class="${tab === "emoji" ? "on" : ""}" aria-label="Emoji" title="Emoji">${SVGI.smile}</button>
          <button type="button" data-action="pk-tab" data-tab="gif" class="${tab === "gif" ? "on" : ""}" aria-label="GIF" title="GIF">GIF</button>
          <button type="button" data-action="pk-tab" data-tab="sticker" class="${tab === "sticker" ? "on" : ""}" aria-label="Sticker" title="Sticker">${SVGI.waStickerTab}</button>
        </div>
        <button type="button" class="pk-manage-btn" data-action="pk-manage" ${tab === "sticker" ? "" : "style=\"visibility:hidden\""}>Manage</button>
      </div>
      ${tab === "sticker" ? `<div class="pk-moods hscroll" role="group" aria-label="Mood filters">${PICKER_MOODS.map(([id, lbl, ic]) =>
        `<button type="button" class="pk-mood-chip ${curMood === id ? "on" : ""}" data-action="pk-mood" data-mood="${id}"><span class="pk-mood-emo" aria-hidden="true">${ic}</span><span>${lbl}</span></button>`
      ).join("")}</div>` : ""}
      ${isGifTab ? `<div class="pk-cats hscroll" id="pk-cats" hidden role="group" aria-label="Categories"></div>` : ""}
      <div class="pk-q-bar" ${(query || isGifTab) ? "" : "hidden"}>
        ${SVGI.search}
        <input id="pk-q" type="search" placeholder="Search ${tab === "gif" ? "GIFs" : tab === "emoji" ? "emoji" : "stickers"}" value="${esc(query || "")}" autocomplete="off">
        <button type="button" class="icon-btn sm" data-action="pk-search-close" aria-label="Close search">${icon("close")}</button>
      </div>
      <div class="pk-grid" id="pk-grid"></div>
      ${(isGifTab || tab === "sticker") ? `<div class="klipy-attr">Powered by KLIPY</div>` : ""}`;
    const input = $("#pk-q", p);
    if (input) input.addEventListener("input", App.debounce(() => {
      pkState.cat = "";
      $$("#pk-cats .pk-cat-pill, #picker .pk-mood-chip", p).forEach((b) => b.classList.remove("on"));
      paintPickerGrid(input.value);
    }, 300));
    const gridEl = $("#pk-grid", p);
    if (gridEl && isGifTab) {
      gridEl.addEventListener("scroll", () => {
        if (!pkState.loading && pkState.hasNext && gridEl.scrollTop + gridEl.clientHeight >= gridEl.scrollHeight - 160) {
          paintPickerGrid(input ? input.value : "", { append: true });
        }
      }, { passive: true });
    }
    paintPickerGrid(query || "");
    if (App.isDesktop() && q && input) input.focus();
  }
  async function loadPickerCats(kind, p, grid) {
    const catsEl = $("#pk-cats", p);
    const klipy = window.LokaUploader && window.LokaUploader.klipy;
    if (!catsEl || !klipy || catsEl.dataset.loaded === kind) return;
    const cats = kind === "stickers" ? await klipy.stickersCategories() : await klipy.gifsCategories();
    if (!catsEl.isConnected || !grid.isConnected) return;
    catsEl.dataset.loaded = kind;
    if (!cats || !cats.length) { catsEl.hidden = true; return; }
    catsEl.hidden = false;
    catsEl.innerHTML = cats.slice(0, 14).map((c) => {
      const name = c.name || c.query || "";
      const qVal = c.query || name;
      return `<button type="button" class="pk-cat-pill${pkState.cat === qVal ? " on" : ""}" data-action="pk-cat" data-cat="${esc(qVal)}">${esc(name)}</button>`;
    }).join("");
  }
  function klipyGifBtnHtml(g, term) {
    const thumb = g.preview_url || g.sm_url || g.xs_url || g.url || "";
    const send = g.url || g.md_url || g.hd_url || thumb;
    return `<button type="button" class="gifc" data-action="pk-gif" data-u="${esc(send)}" data-t="${esc(g.title || "GIF")}" data-slug="${esc(g.slug || "")}" data-mp4="${esc(g.mp4_url || "")}" data-has-audio="${g.has_audio ? "1" : ""}" data-q="${esc(term || "")}"><img src="${esc(thumb)}" alt="${esc(g.title || "GIF")}" loading="lazy" decoding="async"></button>`;
  }
  function klipyStkBtnHtml(s, term) {
    const thumb = s.preview_url || s.sm_url || s.xs_url || s.url || "";
    const send = s.url || s.md_url || s.hd_url || thumb;
    return `<button type="button" class="v31-stk-cell klipy-stk-cutout" data-action="pk-gif" data-stk="1" data-u="${esc(send)}" data-t="${esc(s.title || "Sticker")}" data-slug="${esc(s.slug || "")}" data-q="${esc(term || "")}"><img src="${esc(thumb)}" alt="${esc(s.title || "Sticker")}" loading="lazy" decoding="async"></button>`;
  }
  async function paintPickerGrid(q, opts) {
    const p = $("#picker"), grid = $("#pk-grid"); if (!p || !grid) return;
    const tab = p.dataset.tab || "sticker";
    const append = !!(opts && opts.append);
    q = App.normQuery ? App.normQuery(q || "") : (q || "").trim();
    if (tab === "emoji") {
      const ql = q.toLowerCase();
      grid.className = "pk-grid emo";
      grid.innerHTML = EMOJI.filter(([, k]) => !ql || (App.fuzzyMatch ? App.fuzzyMatch(k, q) : k.includes(ql))).map(([e]) => `<button type="button" data-action="pk-emoji" data-e="${e}">${e}</button>`).join("")
        || (App.emptyTeach ? `<div style="grid-column:1/-1">${App.emptyTeach({ icon: "sticker", title: `No emoji matched "${q}"`, text: "Try another emotion or object:", chips: ["smile", "heart", "fire", "star"], target: "#pk-q" })}</div>` : '<p class="muted small">No emoji found</p>');
      return;
    }
    if (tab === "sticker") {
      grid.className = "pk-grid v31-stk-grid";
      if (window.LokaUploader && typeof window.LokaUploader.renderStickerGrid === "function") {
        await window.LokaUploader.renderStickerGrid(q);
      } else {
        grid.innerHTML = '<p class="muted small" style="grid-column:1/-1;padding:12px">Loading stickers...</p>';
      }
      return;
    }
    const klipy = window.LokaUploader && window.LokaUploader.klipy;
    const isKlipyStk = tab === "klipy-stk";
    const kind = isKlipyStk ? "stickers" : "gifs";
    const term = q || pkState.cat || (isKlipyStk && pkState.mood ? (PICKER_MOODS.find((x) => x[0] === pkState.mood)?.[1] || pkState.mood) : "");
    if (!append) {
      if (pkState.ac) { try { pkState.ac.abort(); } catch (_) {} pkState.ac = null; }
      pkState.seq += 1;
      pkState.page = 1;
      pkState.hasNext = false;
      grid.className = isKlipyStk ? "pk-grid v31-stk-grid klipy-stk-grid" : "pk-grid gifgrid";
      grid.innerHTML = '<div class="spinner" style="grid-column:1/-1"></div>';
      loadPickerCats(kind, p, grid);
    } else if (pkState.loading || !pkState.hasNext) {
      return;
    }
    const mySeq = pkState.seq;
    const reqPage = append ? pkState.page + 1 : 1;
    pkState.ac = new AbortController();
    const pkSig = pkState.ac.signal;
    pkState.loading = true;
    try {
      if (klipy) {
        const res = isKlipyStk
          ? await klipy.stickersSearch(term, reqPage, 24, { signal: pkSig })
          : await klipy.gifsSearch(term, reqPage, 24, { signal: pkSig });
        if ($("#pk-grid") !== grid || mySeq !== pkState.seq || (p.dataset.tab || "") !== tab || pkSig.aborted) return;
        const items = (res && res.items) || [];
        pkState.page = reqPage;
        pkState.hasNext = !!(res && res.has_next);
        const html = items.map((it) => isKlipyStk ? klipyStkBtnHtml(it, term) : klipyGifBtnHtml(it, term)).join("");
        // GIFs flow into a 3-lane masonry that preserves each clip's natural aspect ratio
        const wrapMasonry = !isKlipyStk;
        if (append) {
          if (html) {
            const mason = wrapMasonry ? $(".klipy-masonry", grid) : null;
            if (mason) mason.insertAdjacentHTML("beforeend", html);
            else grid.insertAdjacentHTML("beforeend", html);
          }
        } else if (html) {
          grid.innerHTML = wrapMasonry ? `<div class="klipy-masonry">${html}</div>` : html;
        } else {
          const notCfg = res && res.configured === false;
          grid.className = "pk-grid v31-stk-grid";
          grid.innerHTML = notCfg
            ? `<p class="muted small" style="grid-column:1/-1;padding:14px;text-align:center">Add KLIPY_API_KEY in backend/.env to enable KLIPY search.</p>`
            : (App.emptyTeach ? `<div style="grid-column:1/-1">${App.emptyTeach({ icon: isKlipyStk ? "sticker" : "gif", title: `No ${isKlipyStk ? "stickers" : "GIFs"} matched "${term || ""}"`, text: "Search ignores punctuation and typos. Try:", chips: ["Happy", "Love", "Haha", "Wow"], target: "#pk-q" })}</div>` : `<p class="muted small" style="grid-column:1/-1;padding:14px;text-align:center">No ${isKlipyStk ? "stickers" : "GIFs"} found.</p>`);
        }
        return;
      }
    } catch (e) {
      if (e && e.name === "AbortError") return;
      if (!append && $("#pk-grid") === grid) {
        grid.className = "pk-grid v31-stk-grid";
        grid.innerHTML = `<p class="muted small" style="grid-column:1/-1">${esc(App.errText(e))}</p>`;
      }
    } finally {
      pkState.loading = false;
    }
  }
  App.actions["pk-tab"] = (el) => {
    const p = $("#picker");
    if (p) {
      p.dataset.tab = el.dataset.tab === "klipy-stk" ? "sticker" : el.dataset.tab;
      pkState.cat = "";
      pkState.mood = "";
      paintPicker();
    }
  };
  App.actions["pk-mood"] = (el) => {
    const mood = el && el.dataset && el.dataset.mood;
    const stkApi = window.LokaUploader && window.LokaUploader.stickers;
    if (stkApi && typeof stkApi.setMood === "function") {
      const next = stkApi.setMood(mood);
      $$("#picker .pk-mood-chip").forEach((b) => b.classList.toggle("on", b.dataset.mood === next));
      return;
    }
    paintPickerGrid(mood || "");
  };
  App.actions["pk-cat"] = (el) => {
    const p = $("#picker");
    const cat = (el && el.dataset && el.dataset.cat) || "";
    pkState.cat = pkState.cat === cat ? "" : cat;
    pkState.mood = "";
    $$("#pk-cats .pk-cat-pill").forEach((b) => b.classList.toggle("on", b.dataset.cat === pkState.cat));
    $$("#picker .pk-mood-chip").forEach((b) => b.classList.remove("on"));
    const inp = $("#pk-q", p);
    if (inp) inp.value = "";
    paintPickerGrid("");
  };
  App.actions["pk-search-toggle"] = () => {
    const p = $("#picker"); if (!p) return;
    const bar = $(".pk-q-bar", p), inp = $("#pk-q", p);
    if (bar && !bar.hidden && inp && !inp.value && p.dataset.tab !== "gif") {
      p.classList.remove("pk-searching");
      bar.hidden = true;
      return;
    }
    if (bar) bar.hidden = false;
    p.classList.add("pk-searching");
    if (inp) inp.focus();
  };
  App.actions["pk-search-close"] = () => {
    const p = $("#picker"); if (!p) return;
    const tab = p.dataset.tab || "sticker";
    const isGifTab = tab === "gif";
    const bar = $(".pk-q-bar", p), inp = $("#pk-q", p);
    pkState.cat = "";
    pkState.mood = "";
    $$("#pk-cats .pk-cat-pill, #picker .pk-mood-chip", p).forEach((b) => b.classList.remove("on"));
    if (!isGifTab) {
      p.classList.remove("pk-searching");
      if (bar) bar.hidden = true;
    }
    if (inp && inp.value) { inp.value = ""; paintPickerGrid(""); }
    else if (isGifTab) paintPickerGrid("");
  };
  App.actions["pk-manage"] = () => {
    const stkApi = window.LokaUploader && window.LokaUploader.stickers;
    if (stkApi && typeof stkApi.toggleManage === "function") {
      const p = $("#picker");
      if (p && p.dataset.tab !== "sticker") { p.dataset.tab = "sticker"; paintPicker(); }
      stkApi.toggleManage();
      return;
    }
    if (stkApi && typeof stkApi.openExplorer === "function") {
      stkApi.openExplorer(() => {
        if (window.LokaUploader.renderStickerGrid) window.LokaUploader.renderStickerGrid("");
      });
    } else {
      toast("Sticker packs manager unavailable");
    }
  };
  App.actions["pk-emoji"] = (el) => {
    const inp = $(".composer textarea[name=text], .composer input[name=text]");
    if (inp) {
      inp.value += el.dataset.e;
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      inp.focus();
    }
  };
  App.actions["pk-gif"] = (el) => {
    const chat = find(openId);
    if (!chat) return;
    const ds = el.dataset || {};
    const isStk = !!ds.stk;
    const slug = ds.slug || "";
    const klipy = window.LokaUploader && window.LokaUploader.klipy;
    if (slug && klipy) {
      if (isStk) klipy.stickersShare(slug, ds.q || "");
      else klipy.gifsShare(slug, ds.q || "");
    }
    closePicker(true);
    sendPayload(chat, {
      k: "gif",
      u: ds.u,
      t: ds.t,
      ...(isStk ? { stk: 1 } : {}),
      ...(slug ? { slug, src: "klipy" } : {}),
      ...(ds.mp4 ? { mp4_url: ds.mp4 } : {}),
      ...(ds.hasAudio === "1" ? { has_audio: 1 } : {}),
    });
  };

  // ---------- expandable attachment bottom sheet -> Recents v full-screen gallery picker ----------
  const ATT_GRID_ITEMS = [
    ["gallery", "Gallery", "#38BDF8", SVGI.gallery],
    ["camera", "Camera", "#F84878", SVGI.camera],
    ["location", "Location", "#22C55E", SVGI.location],
    ["contact", "Contact", "#0EA5E9", SVGI.contact],
    ["doc", "Document", "#A855F7", SVGI.document],
    ["poll", "Poll", "#F59E0B", SVGI.poll],
    ["event", "Event", "#EC4899", SVGI.event],
    ["ai", "AI Images", "#38BDF8", SVGI.aiImage],
  ];

  let pendingGalOpts = null;

  function gatherRecentMedia(chat) {
    const out = [], seen = new Set();
    const push = (item) => {
      if (!item || !item.url || seen.has(item.url)) return;
      seen.add(item.url);
      const k = item.kind === "video" ? "video" : item.kind === "gif" ? "gif" : "image";
      out.push({
        url: item.url,
        kind: k,
        name: item.name || (k === "video" ? "Video" : k === "gif" ? "GIF" : "Photo"),
        d: Number(item.d || 0),
        folder: item.folder || (k === "video" ? "Videos" : "Recents"),
        file: item.file || null,
      });
    };
    const pushMsgItem = (pl, m) => {
      if (!pl) return;
      if (pl.k === "album" && Array.isArray(pl.items)) {
        pl.items.forEach((it) => pushMsgItem(it, m));
        return;
      }
      if (pl.k === "image" || pl.k === "video" || pl.k === "gif") {
        const u = pl._localUrl || (pl.p ? (attCache.get(pl.p) || (!m.encrypted ? api.publicUrl(pl.p) : "")) : (pl.u || ""));
        if (u) push({ url: u, kind: pl.k, name: pl.n || pl.t, d: pl.d || 0, folder: pl.k === "video" ? "Videos" : "Recents" });
      }
    };
    sessionRecentMedia.forEach((x) => push(x));
    (msgStore.get(chat.id) || []).slice().reverse().forEach((m) => pushMsgItem(m.payload, m));
    msgStore.forEach((list, cid) => {
      if (cid === chat.id) return;
      (list || []).slice().reverse().forEach((m) => pushMsgItem(m.payload, m));
    });
    getRecentMedia().forEach((x) => push(x));
    const feed = (App.cacheGet("explore") || []).concat(Array.from(S.postCache.values()));
    feed.forEach((p) => {
      if (!p) return;
      const u = p.media_url || p.thumb_url;
      if (!u || !/^https:\/\//i.test(u)) return;
      const isVid = p.media_type === "video" || p.type === "video" || p.type === "clip" || p.format === "reel";
      const isGif = /\.gif(\?|$)/i.test(u);
      const isImg = p.media_type === "image" || /\.(png|jpe?g|webp)/i.test(u);
      if (isVid || isGif || isImg) {
        push({
          url: u,
          kind: isVid ? "video" : isGif ? "gif" : "image",
          name: p.caption || p.title || "Media",
          d: Number(p.duration_sec || p.duration || 0),
          folder: isVid ? "Videos" : "Recents",
        });
      }
    });
    return out.slice(0, 60);
  }

  async function resolveGalleryFile(item) {
    if (item.file instanceof File) return item.file;
    const res = await fetch(item.url);
    if (!res.ok) throw new Error("Couldn't read selected media");
    const blob = await res.blob();
    const ext = item.kind === "video" ? "mp4" : item.kind === "gif" ? "gif" : "jpg";
    const name = /\.[a-z0-9]{2,5}$/i.test(item.name || "") ? item.name : `media.${ext}`;
    return new File([blob], name, { type: blob.type || (item.kind === "video" ? "video/mp4" : item.kind === "gif" ? "image/gif" : "image/jpeg") });
  }

  function openAttachmentSheet(chat) {
    const allMedia = gatherRecentMedia(chat);
    let folder = "Recents";
    let isHd = false;
    let multiMode = false;
    const selected = []; // array of item indices in allMedia

    const getFiltered = () => {
      if (folder === "Camera") return allMedia.filter((x) => x.folder === "Camera");
      if (folder === "Videos") return allMedia.filter((x) => x.kind === "video");
      return allMedia;
    };

    const m = modal(`<div class="loka-att-sheet">
      <div class="wa-gal-head">
        <button type="button" class="wa-gal-x" data-gal-close aria-label="Close">${SVGI.close}</button>
        <div class="wa-gal-folder-wrap">
          <button type="button" class="wa-gal-folder-btn" data-gal-folder-btn aria-haspopup="listbox" aria-expanded="false">
            <span data-gal-folder-lbl>Recents</span>${SVGI.chevDown}
          </button>
          <div class="wa-gal-drop" data-gal-drop hidden>
            <button type="button" data-gal-folder="Recents" class="on"><span class="wa-gal-dthumb">${allMedia[0] ? (allMedia[0].kind === "video" ? `<video src="${esc(allMedia[0].url)}#t=0.1" muted playsinline preload="metadata"></video>` : `<img src="${esc(allMedia[0].url)}" alt="">`) : SVGI.gallery}</span><span class="grow"><b>Recents</b><small>${allMedia.length} items</small></span><span class="wa-gal-dck">${SVGI.check}</span></button>
            <button type="button" data-gal-folder="Camera"><span class="wa-gal-dthumb">${SVGI.camera}</span><span class="grow"><b>Camera</b><small>${allMedia.filter((x) => x.folder === "Camera").length} items</small></span><span class="wa-gal-dck">${SVGI.check}</span></button>
            <button type="button" data-gal-folder="Videos"><span class="wa-gal-dthumb">${SVGI.video}</span><span class="grow"><b>Videos</b><small>${allMedia.filter((x) => x.kind === "video").length} items</small></span><span class="wa-gal-dck">${SVGI.check}</span></button>
            <button type="button" data-gal-folder="__more__"><span class="wa-gal-dthumb">${SVGI.gallery}</span><span class="grow"><b>See more</b><small>Browse device files</small></span></button>
          </div>
        </div>
        <button type="button" class="wa-gal-hd-btn" data-gal-hd aria-pressed="false" aria-label="Toggle HD quality">
          <span>HD</span><i class="wa-gal-hd-ck">${SVGI.check}</i>
        </button>
      </div>
      <div class="loka-att-grid">${ATT_GRID_ITEMS.map(([k, lbl, col, ic]) =>
        `<button type="button" class="loka-att-item" data-att="${k}">
          <span class="loka-att-orb" style="--att-col:${col}">${ic}</span>
          <span>${lbl}</span>
        </button>`).join("")}</div>
      <div class="wa-gal-peek-bar">
        <span>Recents</span>
        <button type="button" class="wa-gal-peek-all" data-gal-expand>See all</button>
      </div>
      <div class="wa-gal-grid" id="wa-gal-grid"></div>
      <button type="button" class="wa-gal-multi-fab" data-gal-multi aria-pressed="false" aria-label="Select multiple">${SVGI.multiSelect}</button>
      <div class="wa-gal-sendbar" data-gal-sendbar hidden data-nosheet>
        <div class="wa-gal-prev" id="wa-gal-prev"></div>
        <input type="text" class="wa-gal-cap" id="wa-gal-cap" placeholder="Add a caption..." maxlength="1000" autocomplete="off">
        <button type="button" class="wa-gal-send" data-gal-send aria-label="Send selected">
          ${SVGI.send}<b class="wa-gal-cnt" id="wa-gal-cnt">1</b>
        </button>
      </div>
    </div>`, { cls: "sheet11 loka-att-modal", noFocus: true });

    const gridEl = $("#wa-gal-grid", m.el);
    const dropEl = $("[data-gal-drop]", m.el);
    const folderBtn = $("[data-gal-folder-btn]", m.el);
    const folderLbl = $("[data-gal-folder-lbl]", m.el);
    const hdBtn = $("[data-gal-hd]", m.el);
    const multiBtn = $("[data-gal-multi]", m.el);
    const sendBar = $("[data-gal-sendbar]", m.el);
    const prevEl = $("#wa-gal-prev", m.el);
    const cntEl = $("#wa-gal-cnt", m.el);
    const capEl = $("#wa-gal-cap", m.el);

    const paintGrid = () => {
      const list = getFiltered();
      if (!list.length) {
        gridEl.innerHTML = `<div class="wa-gal-empty">
          <p class="muted small">No media in ${esc(folder)} yet.</p>
          <button type="button" class="btn sm primary" data-gal-browse>Browse device photos &amp; videos</button>
        </div>`;
        return;
      }
      gridEl.innerHTML = list.map((item) => {
        const idx = allMedia.indexOf(item);
        const selPos = selected.indexOf(idx);
        const isSel = selPos >= 0;
        const thumb = item.kind === "video"
          ? `<video src="${esc(item.url)}#t=0.1" muted playsinline preload="metadata"></video>`
          : `<img src="${esc(item.url)}" alt="${esc(item.name)}" loading="lazy">`;
        const badge = item.kind === "video"
          ? `<span class="wa-gal-badge">${SVGI.waCam}<span>${esc(item.d ? App.dur(item.d) : "0:00")}</span></span>`
          : item.kind === "gif"
            ? `<span class="wa-gal-badge wa-gal-gif">GIF</span>`
            : "";
        const selRing = (multiMode || selected.length)
          ? `<span class="wa-gal-sel ${isSel ? "on" : ""}">${isSel ? (selPos + 1) : ""}</span>`
          : "";
        return `<button type="button" class="wa-gal-tile ${isSel ? "sel" : ""}" data-gal-idx="${idx}">
          ${thumb}${badge}${selRing}
        </button>`;
      }).join("");
    };

    const syncSendBar = () => {
      const expanded = m.el.classList.contains("is-expanded");
      multiBtn.classList.toggle("on", multiMode);
      multiBtn.setAttribute("aria-pressed", multiMode ? "true" : "false");
      const showBar = expanded && selected.length > 0;
      sendBar.hidden = !showBar;
      m.el.classList.toggle("has-sel", showBar);
      if (showBar) {
        const first = allMedia[selected[0]];
        prevEl.innerHTML = first
          ? (first.kind === "video" ? `<video src="${esc(first.url)}#t=0.1" muted playsinline preload="metadata"></video>` : `<img src="${esc(first.url)}" alt="">`)
          : "";
        cntEl.textContent = String(selected.length);
      }
    };

    const sendSelection = async (indices, caption) => {
      if (!indices.length) return;
      m.close();
      try {
        const files = await Promise.all(indices.map((i) => resolveGalleryFile(allMedia[i])));
        if (files.length === 1) {
          const item = allMedia[indices[0]];
          sendFile(chat, files[0], item.kind, item.d || 0, caption, { hd: isHd });
        } else {
          sendAlbum(chat, files, caption, { hd: isHd });
        }
      } catch (err) {
        toast("Couldn't attach selected media", "err");
      }
    };

    const expandToFull = () => {
      if (typeof m.el._setExpanded === "function") m.el._setExpanded(true);
      else m.el.classList.add("is-expanded");
    };

    m.el.addEventListener("loka-sheet-expand", (ev) => {
      if (!ev.detail || !ev.detail.expanded) {
        dropEl.hidden = true;
        folderBtn.setAttribute("aria-expanded", "false");
      }
      syncSendBar();
    });

    // Swipe up directly on the peeking grid in half-sheet state also expands smoothly
    let gTouchY = null;
    gridEl.addEventListener("touchstart", (e) => {
      if (!m.el.classList.contains("is-expanded") && e.touches[0]) gTouchY = e.touches[0].clientY;
    }, { passive: true });
    gridEl.addEventListener("touchmove", (e) => {
      if (gTouchY !== null && e.touches[0] && gTouchY - e.touches[0].clientY > 28) {
        gTouchY = null;
        expandToFull();
      }
    }, { passive: true });

    let lpTimer = 0, lpFired = false;
    gridEl.addEventListener("touchstart", (e) => {
      const tile = e.target.closest("[data-gal-idx]");
      if (!tile) return;
      lpFired = false;
      clearTimeout(lpTimer);
      lpTimer = setTimeout(() => {
        lpFired = true;
        multiMode = true;
        if (!m.el.classList.contains("is-expanded")) expandToFull();
        const idx = Number(tile.dataset.galIdx);
        if (!selected.includes(idx)) selected.push(idx);
        paintGrid();
        syncSendBar();
      }, 380);
    }, { passive: true });
    ["touchend", "touchcancel", "touchmove"].forEach((ev) => gridEl.addEventListener(ev, () => clearTimeout(lpTimer), { passive: true }));

    m.el.addEventListener("click", (e) => {
      if (lpFired) { lpFired = false; return; }
      if (!e.target.closest(".wa-gal-folder-wrap") && !dropEl.hidden) {
        dropEl.hidden = true;
        folderBtn.setAttribute("aria-expanded", "false");
      }
      if (e.target.closest("[data-gal-close]")) { m.close(); return; }
      if (e.target.closest("[data-gal-expand]")) { expandToFull(); return; }
      if (e.target.closest("[data-gal-folder-btn]")) {
        const next = dropEl.hidden;
        dropEl.hidden = !next;
        folderBtn.setAttribute("aria-expanded", next ? "true" : "false");
        return;
      }
      const fOpt = e.target.closest("[data-gal-folder]");
      if (fOpt) {
        const nextF = fOpt.dataset.galFolder;
        dropEl.hidden = true;
        folderBtn.setAttribute("aria-expanded", "false");
        if (nextF === "__more__") {
          pendingGalOpts = { hd: isHd, caption: (capEl && capEl.value || "").trim() };
          m.close();
          const f = $("#att-file");
          if (f) f.click();
          return;
        }
        folder = nextF;
        folderLbl.textContent = folder;
        $$("[data-gal-folder]", dropEl).forEach((b) => b.classList.toggle("on", b.dataset.galFolder === folder));
        paintGrid();
        return;
      }
      if (e.target.closest("[data-gal-hd]")) {
        isHd = !isHd;
        hdBtn.classList.toggle("on", isHd);
        hdBtn.setAttribute("aria-pressed", isHd ? "true" : "false");
        toast(isHd ? "HD quality enabled" : "Standard quality");
        return;
      }
      if (e.target.closest("[data-gal-multi]")) {
        multiMode = !multiMode;
        if (!multiMode) selected.length = 0;
        if (multiMode && !m.el.classList.contains("is-expanded")) expandToFull();
        paintGrid();
        syncSendBar();
        return;
      }
      if (e.target.closest("[data-gal-send]")) {
        sendSelection(selected.slice(), (capEl && capEl.value || "").trim());
        return;
      }
      if (e.target.closest("[data-gal-browse]")) {
        pendingGalOpts = { hd: isHd, caption: (capEl && capEl.value || "").trim() };
        m.close();
        const f = $("#att-file");
        if (f) f.click();
        return;
      }
      const tile = e.target.closest("[data-gal-idx]");
      if (tile) {
        const idx = Number(tile.dataset.galIdx);
        if (multiMode) {
          const pos = selected.indexOf(idx);
          if (pos >= 0) selected.splice(pos, 1);
          else selected.push(idx);
          paintGrid();
          syncSendBar();
        } else {
          sendSelection([idx], "");
        }
        return;
      }
      const item = e.target.closest("[data-att]");
      if (!item) return;
      const k = item.dataset.att;
      if (k === "gallery") {
        if (allMedia.length) {
          expandToFull();
        } else {
          pendingGalOpts = { hd: isHd, caption: "" };
          m.close();
          const f = $("#att-file"); if (f) f.click();
        }
        return;
      }
      m.close();
      if (k === "camera") openCameraCapture(chat);
      else if (k === "doc") { const f = $("#att-doc-file"); if (f) f.click(); }
      else if (k === "location") openLocationComposer(chat);
      else if (k === "contact") openContactPicker(chat);
      else if (k === "poll") openPollComposer(chat);
      else if (k === "pay") openPayComposer(chat);
      else if (k === "event") openEventComposer(chat);
      else if (k === "ai") openAiImageComposer(chat);
    });

    paintGrid();
    syncSendBar();
  }

  function openCameraCapture(chat) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const f = $("#att-cam-file"); if (f) f.click();
      return;
    }
    const m = modal(`<h3>Camera</h3>
      <div class="loka-cam-stage"><video class="loka-cam-preview" autoplay muted playsinline></video><div class="loka-cam-fallback muted small" hidden>Starting camera...</div></div>
      <div class="modal-actions">
        <button type="button" class="btn" data-cam-file>Upload photo</button>
        <button type="button" class="btn primary" data-cam-snap>${SVGI.camera}<span>Capture &amp; send</span></button>
      </div>`, { cls: "sheet11", noFocus: true });
    let stream = null;
    const stop = () => { if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } };
    const origClose = m.close.bind(m);
    m.close = () => { stop(); origClose(); };
    const vid = $(".loka-cam-preview", m.el), fb = $(".loka-cam-fallback", m.el);
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }).then((s) => {
      if (!m.el.isConnected) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s; vid.srcObject = s;
    }).catch(() => {
      vid.hidden = true; fb.hidden = false; fb.textContent = "Camera preview unavailable — tap Upload photo below.";
    });
    $("[data-cam-file]", m.el).addEventListener("click", () => { m.close(); const f = $("#att-cam-file"); if (f) f.click(); });
    $("[data-cam-snap]", m.el).addEventListener("click", () => {
      if (!stream || !vid.videoWidth) { m.close(); const f = $("#att-cam-file"); if (f) f.click(); return; }
      const canvas = document.createElement("canvas");
      canvas.width = vid.videoWidth; canvas.height = vid.videoHeight;
      canvas.getContext("2d").drawImage(vid, 0, 0);
      canvas.toBlob((blob) => {
        m.close();
        if (!blob) return;
        sendFile(chat, new File([blob], "camera_" + Date.now() + ".webp", { type: "image/webp" }), "image");
      }, "image/webp", 0.84);
    });
  }

  function openLocationComposer(chat) {
    const m = modal(`<h3>Share location</h3>
      <form data-loka-loc>
        <div class="field"><label>Place label</label><input name="label" placeholder="e.g. Central Station, Mumbai" required autofocus></div>
        <div class="field"><label>Coordinates (lat, lng)</label><input name="coords" placeholder="19.0760, 72.8777"></div>
        <div class="modal-actions">
          <button type="button" class="btn" data-geo>Use current GPS</button>
          <button type="submit" class="btn primary">Send location</button>
        </div>
      </form>`, { cls: "sheet11" });
    const form = $("[data-loka-loc]", m.el);
    $("[data-geo]", m.el).addEventListener("click", () => {
      if (!navigator.geolocation) { toast("Geolocation not supported", "err"); return; }
      navigator.geolocation.getCurrentPosition((pos) => {
        form.coords.value = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;
        if (!form.label.value.trim()) form.label.value = "Current location";
        toast("Coordinates updated");
      }, () => toast("Couldn't read GPS — enter coordinates manually", "err"), { timeout: 6000 });
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const label = (form.label.value || "").trim(); if (!label) return;
      const parts = String(form.coords.value || "").split(",").map((s) => parseFloat(s.trim()));
      const lat = Number.isFinite(parts[0]) ? parts[0] : 0;
      const lng = Number.isFinite(parts[1]) ? parts[1] : 0;
      m.close();
      sendPayload(chat, { k: "location", label, lat, lng, ...(replyTo ? { r: replyTo } : {}) });
      clearReply();
    });
  }

  function openContactPicker(chat) {
    const candidates = [], seen = new Set([S.user.id]);
    const push = (u) => { if (u && u.username && !seen.has(u.id || u.username)) { seen.add(u.id || u.username); candidates.push(u); } };
    (chat.members || []).forEach(push);
    S.chats.forEach((c) => (c.members || []).forEach(push));
    (App.cacheGet("explore") || []).forEach((p) => push(p.author));
    const m = modal(`<h3>Share contact</h3>
      <div class="field"><input type="search" id="loka-cnt-q" placeholder="Filter by name or @username" autocomplete="off"></div>
      <div class="loka-member-list" id="loka-cnt-list">${candidates.slice(0, 30).map((u) => `
        <button type="button" class="loka-member-row" data-pick-cnt="${esc(u.username)}" data-pick-dn="${esc(u.display_name || u.username)}">
          ${avatar(u, "m")}
          <div class="grow"><b class="ellipsis">${esc(u.display_name || u.username)}</b><span class="muted small">@${esc(u.username)}</span></div>
          <span class="btn sm primary">Send</span>
        </button>`).join("") || '<p class="muted small" style="padding:12px">No contacts found.</p>'}</div>`, { cls: "sheet11", noFocus: true });
    $("#loka-cnt-q", m.el).addEventListener("input", App.debounce((e) => {
      const q = e.target.value.toLowerCase();
      $$("[data-pick-cnt]", m.el).forEach((row) => {
        const ok = !q || row.dataset.pickCnt.toLowerCase().includes(q) || row.dataset.pickDn.toLowerCase().includes(q);
        row.hidden = !ok;
      });
    }, 300));
    m.el.addEventListener("click", (e) => {
      const row = e.target.closest("[data-pick-cnt]"); if (!row) return;
      const u = row.dataset.pickCnt, dn = row.dataset.pickDn;
      m.close();
      sendPayload(chat, { k: "contact", u, dn, ...(replyTo ? { r: replyTo } : {}) });
      clearReply();
    });
  }

  function openPollComposer(chat) {
    const m = modal(`<h3>Create poll</h3>
      <form data-loka-poll>
        <div class="field"><label>Question</label><input name="q" maxlength="160" placeholder="Ask a question..." required autofocus></div>
        <div class="field"><label>Option 1</label><input name="o1" maxlength="80" placeholder="Option 1" required></div>
        <div class="field"><label>Option 2</label><input name="o2" maxlength="80" placeholder="Option 2" required></div>
        <div class="field"><label>Option 3 (optional)</label><input name="o3" maxlength="80" placeholder="Option 3"></div>
        <div class="field"><label>Option 4 (optional)</label><input name="o4" maxlength="80" placeholder="Option 4"></div>
        <div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn primary">Send poll</button></div>
      </form>`, { cls: "sheet11" });
    $("[data-loka-poll]", m.el).addEventListener("submit", (e) => {
      e.preventDefault();
      const f = e.target, q = f.q.value.trim();
      const opts = [f.o1.value, f.o2.value, f.o3.value, f.o4.value].map((s) => s.trim()).filter(Boolean);
      if (!q || opts.length < 2) { toast("Enter a question and at least 2 options", "err"); return; }
      m.close();
      sendPayload(chat, { k: "poll", q, opts, ...(replyTo ? { r: replyTo } : {}) });
      clearReply();
    });
  }

  function openPayComposer(chat) {
    if (chat.type === "channel") { toast("Token transfers are available in Direct and Group chats"); return; }
    const recipients = (chat.members || []).filter((u) => u && u.id !== S.user.id);
    if (!recipients.length) { toast("No recipient in this chat", "err"); return; }
    const m = modal(`<h3>Send Loka Tokens</h3>
      <form data-loka-pay>
        <div class="field"><label>Recipient</label>${recipients.length === 1
          ? `<input type="hidden" name="uid" value="${esc(recipients[0].id)}"><div class="loka-pay-to">${avatar(recipients[0], "s")}<b>${esc(recipients[0].display_name || recipients[0].username)}</b><span class="muted small">@${esc(recipients[0].username)}</span></div>`
          : `<select name="uid">${recipients.map((u) => `<option value="${esc(u.id)}">${esc(u.display_name || u.username)} (@${esc(u.username)})</option>`).join("")}</select>`}</div>
        <div class="field"><label>Amount (Tokens)</label><input type="number" name="amt" min="1" max="50000" value="50" required></div>
        <div class="field"><label>Note (optional)</label><input name="note" maxlength="100" placeholder="e.g. Thanks for dinner"></div>
        <div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn primary">Send Tokens</button></div>
      </form>`, { cls: "sheet11" });
    $("[data-loka-pay]", m.el).addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target, btn = $('[type="submit"]', f);
      const recipientId = f.uid.value, amt = parseInt(f.amt.value, 10) || 0, note = (f.note.value || "").trim();
      const recUser = recipients.find((u) => u.id === recipientId) || recipients[0];
      await App.busy(btn, async () => {
        await api.post("/v27/wallet/transfer", { conversation_id: chat.id, recipient_id: recipientId, amount: amt, note });
        m.close();
        sendPayload(chat, { k: "pay", amt, to: recUser.username || "", note, ...(replyTo ? { r: replyTo } : {}) });
        clearReply();
        toast(`Sent ${amt} Loka Tokens`);
      });
    });
  }

  function openEventComposer(chat) {
    const m = modal(`<h3>Create event</h3>
      <form data-loka-ev>
        <div class="field"><label>Event title</label><input name="title" maxlength="120" placeholder="e.g. Friday design sync" required autofocus></div>
        <div class="field"><label>Date &amp; time</label><input name="when" maxlength="80" placeholder="e.g. Sat 7:30 PM" required></div>
        <div class="field"><label>Location or link (optional)</label><input name="where" maxlength="120" placeholder="e.g. Studio Room B"></div>
        <div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn primary">Create event</button></div>
      </form>`, { cls: "sheet11" });
    $("[data-loka-ev]", m.el).addEventListener("submit", (e) => {
      e.preventDefault();
      const f = e.target, t = f.title.value.trim(), when = f.when.value.trim(), where = f.where.value.trim();
      if (!t || !when) return;
      m.close();
      sendPayload(chat, { k: "event", t, when, where, ...(replyTo ? { r: replyTo } : {}) });
      clearReply();
    });
  }

  function makeAuroraProceduralFile(promptText) {
    return new Promise((resolve) => {
      const c = document.createElement("canvas");
      c.width = 768; c.height = 768;
      const g = c.getContext("2d");
      const bg = g.createLinearGradient(0, 0, 768, 768);
      bg.addColorStop(0, "#0B0E17"); bg.addColorStop(0.5, "#151D3B"); bg.addColorStop(1, "#2A124C");
      g.fillStyle = bg; g.fillRect(0, 0, 768, 768);
      [[180, 220, 290, "rgba(0,240,255,0.28)"], [580, 180, 260, "rgba(168,51,255,0.28)"], [420, 560, 310, "rgba(46,107,255,0.25)"]].forEach(([x, y, r, col]) => {
        const rg = g.createRadialGradient(x, y, 10, x, y, r);
        rg.addColorStop(0, col); rg.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      });
      g.fillStyle = "rgba(255,255,255,0.9)";
      g.font = "600 28px system-ui, sans-serif";
      g.textAlign = "center";
      g.fillText((promptText || "Digital Aurora").slice(0, 36), 384, 700);
      c.toBlob((blob) => resolve(new File([blob], "aurora_art.png", { type: "image/png" })), "image/png");
    });
  }

  function openAiImageComposer(chat) {
    const m = modal(`<h3>AI Images</h3>
      <form data-loka-ai>
        <div class="field"><label>Describe your image</label><textarea name="prompt" rows="3" maxlength="300" placeholder="e.g. Futuristic neon skyline reflecting over dark water..." required autofocus></textarea></div>
        <div class="field"><label>Style</label><select name="style"><option value="aurora neon">Digital Aurora Neon</option><option value="cinematic photography">Cinematic</option><option value="clean minimal vector">Minimal Vector</option><option value="cyberpunk dark">Dark Cyberpunk</option></select></div>
        <div id="loka-ai-out" class="loka-ai-out" hidden></div>
        <div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn primary">Generate</button></div>
      </form>`, { cls: "sheet11" });
    $("[data-loka-ai]", m.el).addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target, btn = $('[type="submit"]', f), out = $("#loka-ai-out", f);
      const prompt = f.prompt.value.trim(), style = f.style.value;
      if (!prompt) return;
      await App.busy(btn, async () => {
        try {
          const res = await api.post("/v25/ai/image", { prompt, style });
          if (!res || !res.data) throw new Error("No image returned");
          const bin = atob(res.data), arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          const mime = res.mime || "image/png";
          const file = new File([arr], "ai_" + Date.now() + ".png", { type: mime });
          m.close();
          sendFile(chat, file, "image");
        } catch (err) {
          out.hidden = false;
          out.innerHTML = `<p class="muted small">AI image service isn't available (${esc(App.errText(err))}). Generate a local Digital Aurora graphic instead?</p>
            <button type="button" class="btn sm primary" data-send-proc>Send Digital Aurora Graphic</button>`;
          $("[data-send-proc]", out).addEventListener("click", async () => {
            const file = await makeAuroraProceduralFile(prompt);
            m.close();
            sendFile(chat, file, "image");
          });
        }
      });
    });
  }

  App.actions["att-sheet"] = () => {
    const chat = find(openId);
    if (chat) openAttachmentSheet(chat);
  };
  App.actions["chat-camera"] = () => {
    const chat = find(openId);
    if (chat) openCameraCapture(chat);
  };
  App.actions.attach = () => { const f = $("#att-file"); if (f) f.click(); };
  App.actions["pick-gif"] = () => { const p = $("#picker"); if (!p) return; p.hidden = false; p.dataset.tab = "gif"; paintPicker(); };
  function probeVideoDur(file) {
    return new Promise((resolve) => {
      if (!file || !file.type || !file.type.startsWith("video/")) return resolve(0);
      const url = URL.createObjectURL(file), v = document.createElement("video");
      let doneFlag = false;
      const done = (d) => { if (doneFlag) return; doneFlag = true; URL.revokeObjectURL(url); resolve(d || 0); };
      v.muted = true; v.playsInline = true; v.preload = "metadata"; v.src = url;
      v.onloadedmetadata = () => done(Math.round(v.duration || 0));
      v.onerror = () => done(0);
      setTimeout(() => done(0), 2000);
    });
  }
  function composerCaptionAndReset() {
    const form = $("#composer"), inp = form && form.querySelector("textarea[name=text], input[name=text]");
    const cap = inp ? inp.value.trim() : "";
    if (cap && form) resetComposer(form);
    return cap;
  }
  document.addEventListener("change", (e) => {
    if (!e.target) return;
    if (e.target.id === "att-file" || e.target.id === "att-cam-file") {
      const files = Array.from(e.target.files || []);
      const isCam = e.target.id === "att-cam-file";
      const opts = pendingGalOpts || {};
      pendingGalOpts = null;
      e.target.value = "";
      const chat = find(openId);
      if (!chat || !files.length) return;
      const cap = opts.caption || composerCaptionAndReset();
      const sendOpts = { hd: !!opts.hd, folder: isCam ? "Camera" : "Recents" };
      if (!isCam && files.length > 1) {
        const mediaFiles = files.filter((f) => f.type.startsWith("image/") || f.type.startsWith("video/"));
        const otherFiles = files.filter((f) => !f.type.startsWith("image/") && !f.type.startsWith("video/"));
        if (mediaFiles.length > 1) sendAlbum(chat, mediaFiles, cap, sendOpts);
        else if (mediaFiles.length === 1) sendFile(chat, mediaFiles[0], null, 0, cap, sendOpts);
        otherFiles.forEach((f) => sendFile(chat, f));
      } else {
        sendFile(chat, files[0], isCam ? "image" : null, 0, cap, sendOpts);
      }
    } else if (e.target.id === "att-doc-file") {
      const f = e.target.files[0]; e.target.value = "";
      const chat = find(openId); if (f && chat) sendDocFile(chat, f);
    }
  });
  function sendDocFile(chat, file) {
    if (file.size > MAX_ATT) { toast("Documents can be up to 25 MB", "err"); return; }
    const ext = (file.name && file.name.includes(".")) ? file.name.split(".").pop().slice(0, 8) : "file";
    const localUrl = URL.createObjectURL(file);
    const payload = { k: "doc", m: file.type || "application/octet-stream", n: (file.name || "Document").slice(0, 80), s: file.size, ext, _file: file, ...(replyTo ? { r: replyTo } : {}) };
    clearReply();
    sendPayload(chat, payload, { localUrl });
  }
  async function sendAlbum(chat, files, caption, opts) {
    const o = opts || {};
    const valid = files.filter((f) => {
      if (f.size > MAX_ATT) { toast(`${f.name || "File"} exceeds 25 MB`, "err"); return false; }
      return true;
    });
    if (!valid.length) return;
    if (valid.length === 1) { sendFile(chat, valid[0], null, 0, caption, o); return; }
    const items = await Promise.all(valid.map(async (rawFile) => {
      const isGif = App.isGifFile ? App.isGifFile(rawFile) : rawFile.type === "image/gif";
      const file = (!isGif && rawFile.type.startsWith("image/") && App.toWebp)
        ? await App.toWebp(rawFile, { maxEdge: 1600, quality: 0.84 })
        : rawFile;
      const k = file.type.startsWith("video/") ? "video" : isGif ? "gif" : "image";
      const d = k === "video" ? await probeVideoDur(file) : 0;
      const _localUrl = URL.createObjectURL(file);
      rememberRecentMedia(_localUrl, k, file.name || (k === "video" ? "Video" : "Photo"), { d, folder: o.folder || (k === "video" ? "Videos" : "Recents"), file });
      return { k, m: file.type || "application/octet-stream", n: (file.name || "").slice(0, 80), s: file.size, d, ...(o.hd ? { hd: 1 } : {}), _file: file, _localUrl };
    }));
    const payload = { k: "album", items, ...(caption ? { t: caption } : {}), ...(o.hd ? { hd: 1 } : {}), ...(replyTo ? { r: replyTo } : {}) };
    clearReply();
    sendPayload(chat, payload);
  }
  async function sendFile(chat, rawFile, forceKind, dur, caption, opts) {
    const o = opts || {};
    if (rawFile.size > MAX_ATT) { toast("Attachments can be up to 25 MB", "err"); return; }
    const isGif = App.isGifFile ? App.isGifFile(rawFile) : rawFile.type === "image/gif";
    const kind = forceKind || (isGif ? "gif" : rawFile.type.startsWith("image/") ? "image" : rawFile.type.startsWith("video/") ? "video" : rawFile.type.startsWith("audio/") ? "audio" : "doc");
    if (kind === "doc") { sendDocFile(chat, rawFile); return; }
    const file = (kind === "image" && !isGif && App.toWebp)
      ? await App.toWebp(rawFile, { maxEdge: 1600, quality: 0.84 })
      : rawFile;
    const resolvedDur = dur || (kind === "video" ? await probeVideoDur(file) : 0);
    const localUrl = URL.createObjectURL(file);
    if (kind === "image" || kind === "video" || kind === "gif") {
      rememberRecentMedia(localUrl, kind, file.name || "Media", { d: resolvedDur, folder: o.folder || (kind === "video" ? "Videos" : "Recents"), file });
    }
    const payload = { k: kind, m: file.type || "application/octet-stream", n: (file.name || "").slice(0, 80), s: file.size, d: resolvedDur, ...(o.hd ? { hd: 1 } : {}), _file: file, ...(caption ? { t: caption } : {}), ...(replyTo ? { r: replyTo } : {}) };
    clearReply();
    sendPayload(chat, payload, { localUrl });
  }
  if (window.LokaBus && typeof window.LokaBus.onDomChange === "function") {
    window.LokaBus.onDomChange(() => {
      $$("#msgs .mrow[data-callcard] .bubble.loka-call-bub:not(.wa-call)").forEach((bub) => {
        const row = bub.closest(".mrow");
        const mine = !!(row && row.classList.contains("mine"));
        const txt = (bub.textContent || "").trim();
        const isVid = /video/i.test(txt) || bub.dataset.v31Callback === "video";
        const isMiss = /miss/i.test(txt);
        const tsEl = $(".t", bub);
        const stampHtmlStr = tsEl ? `<span class="wa-ts">${esc(tsEl.textContent.trim())}</span>` : "";
        bub.classList.add("wa-call");
        if (isMiss && !mine) bub.classList.add("missed");
        bub.innerHTML = buildCallBubbleHtml({ mine, isVid, isMiss, durText: "", stampHtmlStr });
      });
    });
  }
  let rec = null;
  App.actions["rec-toggle"] = async () => {
    const chat = find(openId); if (!chat) return;
    if (rec) { rec.stop(); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast("Voice recording isn't supported in this browser. Use the attach button to share an audio file.", "err"); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream), chunks = [];
      const comp = $("#composer"), picker = $("#picker");
      if (picker) picker.hidden = true;
      if (comp) comp.hidden = true;
      const oldBar = $("#wa-rec-bar");
      if (oldBar) oldBar.remove();
      const bar = document.createElement("div");
      bar.id = "wa-rec-bar";
      bar.className = "wa-rec-bar";
      bar.innerHTML = `<div class="wa-rec-top">
          <span class="wa-rec-dot" aria-hidden="true"></span>
          <span class="wa-rec-time" id="wa-rec-time">0:00</span>
          <div class="wa-rec-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
        </div>
        <div class="wa-rec-ctrls">
          <button type="button" class="wa-rec-trash" data-action="rec-cancel" aria-label="Delete voice recording">${SVGI.trash}</button>
          <button type="button" class="wa-rec-pause" data-action="rec-pause" aria-label="Pause recording">${SVGI.pause}<span>Pause</span></button>
          <button type="button" class="wa-rec-send" data-action="rec-toggle" aria-label="Send voice message">${SVGI.send}</button>
        </div>`;
      if (comp && comp.parentNode) comp.after(bar);
      else $("#conv").appendChild(bar);

      const timeEl = $("#wa-rec-time", bar);
      const pauseBtn = $(".wa-rec-pause", bar);
      let paused = false, accMs = 0, segStart = Date.now(), cancelled = false;
      const getElapsedMs = () => accMs + (paused ? 0 : (Date.now() - segStart));
      const updateTimer = () => { if (timeEl) timeEl.textContent = App.dur(Math.floor(getElapsedMs() / 1000)); };
      const tick = setInterval(updateTimer, 200);

      mr.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      mr.onstop = () => {
        clearInterval(tick);
        stream.getTracks().forEach((t) => t.stop());
        const totalSec = Math.max(1, Math.round(getElapsedMs() / 1000));
        rec = null;
        if (bar.isConnected) bar.remove();
        if (comp && comp.isConnected) comp.hidden = false;
        if (cancelled || !chunks.length) return;
        const type = mr.mimeType || "audio/webm";
        const file = new File([new Blob(chunks, { type })], "voice." + (type.includes("mp4") ? "m4a" : "webm"), { type });
        sendFile(chat, file, "voice", totalSec);
      };
      rec = {
        stop: () => { if (mr.state !== "inactive") mr.stop(); },
        cancel: () => {
          cancelled = true;
          if (mr.state !== "inactive") mr.stop();
          else {
            clearInterval(tick);
            stream.getTracks().forEach((t) => t.stop());
            rec = null;
            if (bar.isConnected) bar.remove();
            if (comp && comp.isConnected) comp.hidden = false;
          }
        },
        togglePause: () => {
          if (mr.state === "recording" && typeof mr.pause === "function") {
            accMs += Date.now() - segStart;
            paused = true;
            mr.pause();
          } else if (mr.state === "paused" && typeof mr.resume === "function") {
            segStart = Date.now();
            paused = false;
            mr.resume();
          } else {
            return;
          }
          bar.classList.toggle("is-paused", paused);
          if (pauseBtn) {
            pauseBtn.innerHTML = paused ? `${SVGI.play}<span>Resume</span>` : `${SVGI.pause}<span>Pause</span>`;
            pauseBtn.setAttribute("aria-label", paused ? "Resume recording" : "Pause recording");
          }
          updateTimer();
        },
      };
      mr.start();
    } catch (e) { toast("Microphone unavailable: " + App.errText(e), "err"); }
  };
  App.actions["rec-pause"] = () => { if (rec && typeof rec.togglePause === "function") rec.togglePause(); };
  App.actions["rec-cancel"] = () => { if (rec) rec.cancel(); };

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (!t || t.name !== "text") return;
    const form = t.closest("#composer");
    if (!form) return;
    const has = !!t.value.trim();
    if (form.classList.contains("has-text") !== has) pulseMicSendSwap(form);
    form.classList.toggle("has-text", has);
    if (t.tagName === "TEXTAREA") {
      t.style.height = "";
      if (t.value) {
        t.style.height = "auto";
        t.style.height = Math.min(120, Math.max(34, t.scrollHeight)) + "px";
      }
    }
  });
  document.addEventListener("keydown", (e) => {
    const t = e.target;
    if (!t || t.tagName !== "TEXTAREA" || t.name !== "text") return;
    const form = t.closest("#composer");
    if (!form) return;
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && App.isDesktop()) {
      e.preventDefault();
      if (form.requestSubmit) form.requestSubmit();
      else form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    }
  });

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
      savePreviews(S.chats);
      S.chats.sort((a, b) => new Date(b.last_message_at) - new Date(a.last_message_at));
      App.pageCache.set("chats", S.chats, App.cacheFetchedAt("chats"));
      const viewing = S.route === "messages" && openId === chat.id && !document.hidden;
      if (msgStore.has(chat.id) || viewing) { appendMessage(chat, m); writeMsgCache(chat.id, msgStore.get(chat.id) || []); }
      App.cacheDrop("msgs:" + chat.id);
      if (!mine && !viewing) { S.unread[chat.id] = (S.unread[chat.id] || 0) + 1; App.updateBadge(); }
      if (!mine && !getChSettings(chat.id).muted && !pref("mute", chat.id)) {
        const sender = (Array.isArray(chat.members) && chat.members.find((u) => u.id === raw.sender_id)) || chat.peer || null;
        const senderTitle = (sender && (sender.display_name || sender.username)) || chat.title || "New message";
        const senderPfp = sender && App.avatarUrl ? App.avatarUrl(sender) : "";
        if (!viewing || document.hidden) {
          if (App.notifyPush) {
            App.notifyPush({
              title: senderTitle,
              body: previewMsg(chat, m) || "New message",
              pfpUrl: senderPfp,
              tag: "chat-" + chat.id,
              chatId: chat.id,
              url: "/#/messages?chat=" + encodeURIComponent(chat.id),
              kind: "msg",
              onTap: () => { if (App.openChat) App.openChat(chat.id); else App.go("/messages/" + encodeURIComponent(chat.id)); },
            });
          }
        } else if (App.playDropletSound) {
          App.playDropletSound();
        }
      }
      paintList();
    },
    /** Realtime UPDATE: a message was edited by its sender. */
    async onEdit(raw) {
      const chat = find(raw.conversation_id), list = chat && msgStore.get(chat.id), m = list && list.find((x) => x.id === raw.id);
      if (!m || m.pending) return;
      const d = await decode(chat, { id: raw.id, key_epoch: raw.key_epoch || 0, conversation_id: raw.conversation_id, sender_id: raw.sender_id, ciphertext: raw.ciphertext, iv: raw.iv || "", encrypted: raw.encrypted !== false, created_at: raw.created_at });
      m.payload = d.payload; m.failed = d.failed; m.edited_at = raw.edited_at || new Date().toISOString();
      writeMsgCache(chat.id, list);
      App.cacheDrop("msgs:" + chat.id);
      if (openId === chat.id) repaintMsg(chat, m);
      if (list[list.length - 1] === m) { previews.set(chat.id, previewMsg(chat, m)); paintList(); }
    },
    /** Realtime DELETE: the sender unsent a message (removed for everyone). */
    onDelete(old) {
      if (!old || !old.id) return;
      const cid = old.conversation_id || Array.from(msgStore.keys()).find((k) => (msgStore.get(k) || []).some((x) => x.id === old.id)); if (!cid) return;
      const list = msgStore.get(cid), i = list ? list.findIndex((x) => x.id === old.id) : -1; if (i < 0) return;
      list.splice(i, 1); writeMsgCache(cid, list); App.cacheDrop("msgs:" + cid, "chats");
      const row = $(`.mrow[data-mid="${old.id}"]`); if (row && openId === cid) row.remove();
      const chat = find(cid); if (chat) { if (chat.pinned_message_id === old.id) { chat.pinned_message_id = null; updatePinBar(chat); } if (list.length) previews.set(cid, previewMsg(chat, list[list.length - 1])); paintList(); }
    },
    async onMembership() { try { await loadChats(true); if (App.channelMeta) await App.channelMeta.refresh(); } catch (e) { /* ignore */ } },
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
    App.cacheDrop("channels:discover");
    await Promise.all([loadChats(true), loadDiscover(true)]);
    if (App.channelMeta) await App.channelMeta.refresh().catch(() => {});
    toast("Followed channel"); App.go("/messages/" + el.dataset.id);
  });
  App.actions["leave-chat"] = async (el) => {
    const chat = find(el.dataset.id);
    if (!chat || !(await App.confirm(chat.type === "channel" ? "Unfollow channel?" : chat.type === "group" ? "Exit group?" : "Leave this conversation?", chat.type === "channel" ? "You will stop receiving broadcasts." : "You will lose access to its messages.", chat.type === "channel" ? "Unfollow" : "Exit", true))) return;
    await App.busy(el, async () => {
      await api.del("/chats/" + chat.id);
      S.chats = S.chats.filter((c) => c.id !== chat.id); App.cacheDrop("chats"); msgStore.delete(chat.id); dropMsgCache(chat.id); App.e2ee.dropChat(chat.id);
      if (App.channelMeta) await App.channelMeta.refresh().catch(() => {});
      App.closeDrawers(); toast(chat.type === "channel" ? "Unfollowed channel" : "Left conversation"); App.go("/messages");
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

  App.actions["v34-chat-clr"] = () => { chatQuery = ""; const inp = $("#chat-q"); if (inp) inp.value = ""; paintList(); };
  /** Called on logout: forget keys and cached plaintext. */
  App.resetChat = () => { flushPendingDeletes(); if (rec) rec.cancel(); setInChat(false); suggLoaded = false; App.e2ee.reset(); msgStore.clear(); dropMsgCache(); historyState.clear(); shown.clear(); previews.clear(); attCache.forEach((u) => URL.revokeObjectURL(u)); attCache.clear(); openId = null; replyTo = null; chatQuery = ""; const p = $("#view [data-pane=messages]"); if (p) p.remove(); };
  /** After restoring keys, forget undecryptable results and re-render. */
  App.refreshChats = async () => {
    await loadChats(true);
    const c = find(openId);
    if (c && S.route === "messages") paintMessages(c, await loadMessages(c, true));
  };
  /** v11: after a realtime reconnect, catch up on anything missed (without dropping cached keys). */
  App.realtimeResync = async () => {
    try { await loadChats(true); } catch (e) { /* ignore */ }
    const c = find(openId);
    if (!c || S.route !== "messages") return;
    try { paintMessages(c, await loadMessages(c, true)); } catch (e) { /* ignore */ }
  };

  // ---------- live typing indicator + edge-swipe back in chat (folded from v9.js) ----------
  let tRoom = null, tRoomId = null, tHide = 0, tLastSent = 0;
  const setTypingBubble = (on) => {
    const old = $("#conv .typing");
    if (!on) { if (old) old.remove(); return; }
    const before = $("#reply-bar"); if (old || !before) return;
    const msgs = $("#msgs"), near = msgs && msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80;
    before.insertAdjacentHTML("beforebegin", '<div class="typing" role="status" aria-label="Typing"><i></i><i></i><i></i></div>');
    if (near) msgs.scrollTop = msgs.scrollHeight;
  };
  const leaveTyping = () => { clearTimeout(tHide); setTypingBubble(false); if (tRoom) tRoom.close(); tRoom = null; tRoomId = null; };
  const syncTypingRoom = () => {
    const h = App.parseHash(), id = S.user && h.name === "messages" ? h.args[0] || null : null;
    if (id === tRoomId) return;
    leaveTyping();
    const chat = id && S.chats.find((c) => c.id === id);
    if (!chat || chat.type === "channel") return;
    tRoomId = id;
    tRoom = api.room("typing:" + id, (d) => {
      if (tRoomId !== id || d.u === S.user.id || !chat.members.some((m) => m.id === d.u)) return;
      clearTimeout(tHide);
      setTypingBubble(!!d.on);
      if (d.on) tHide = setTimeout(() => setTypingBubble(false), 3500);
    });
  };
  const sendTyping = (on) => { if (tRoom && S.user) tRoom.send({ u: S.user.id, on }); };
  document.addEventListener("input", (e) => {
    if (e.target.name !== "text" || !e.target.closest("#composer")) return;
    syncTypingRoom();
    const on = !!e.target.value.trim();
    if (!on) { tLastSent = 0; sendTyping(false); }
    else if (Date.now() - tLastSent > 2000) { tLastSent = Date.now(); sendTyping(true); }
  });
  document.addEventListener("submit", (e) => { if (e.target.id === "composer") { tLastSent = 0; sendTyping(false); } }, true);
  const origRtMsg = App.chatRealtime.onMessage;
  App.chatRealtime.onMessage = (raw) => { if (raw.conversation_id === tRoomId && S.user && raw.sender_id !== S.user.id) setTypingBubble(false); return origRtMsg.call(App.chatRealtime, raw); };
  if (window.LokaBus && typeof window.LokaBus.onRoute === "function") window.LokaBus.onRoute(syncTypingRoom);
  else window.addEventListener("hashchange", syncTypingRoom);

  let chatEdge = null;
  document.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    chatEdge = e.touches.length === 1 && t.clientX <= 32 && document.body.classList.contains("in-chat") && !e.target.closest(".modal-back,.drawer-back,.mctx-back") ? { x: t.clientX, y: t.clientY } : null;
  }, { passive: true, capture: true });
  document.addEventListener("touchend", (e) => {
    if (!chatEdge) return;
    const t = e.changedTouches[0], dx = t.clientX - chatEdge.x, dy = Math.abs(t.clientY - chatEdge.y);
    chatEdge = null;
    if (dx > 70 && dx > dy * 1.8) { e.stopPropagation(); if (App.closeCtx) App.closeCtx(); App.go("/messages"); }
  }, { passive: true, capture: true });
})();
