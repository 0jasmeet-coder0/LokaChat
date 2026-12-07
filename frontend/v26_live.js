/* LokaChat v26: Dual-mode Live (Video Live 16:9 + Reels Live 9:16), WebRTC + HLS, Bits, Subs, Channel Points, Polls/Predictions, Mod Manager. */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  if (!App || !api) return;
  const { $, $$, esc, toast, fail } = App;

  // ============================================================ SVG Icons (explicit width/height, zero emojis)
  const ic = (d, w = 20, h = 20, fill = "none") =>
    `<svg width="${w}" height="${h}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    back: () => ic('<path d="M15 5l-7 7 7 7"/>'),
    eye: () => ic('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', 14, 14),
    bits: (w = 18) => ic('<polygon points="12 2 20 9 12 22 4 9"/>', w, w),
    live: () => ic('<circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M7.5 16.5a6.5 6.5 0 0 1 0-9M16.5 7.5a6.5 6.5 0 0 1 0 9M4.5 19.5a11 11 0 0 1 0-15M19.5 4.5a11 11 0 0 1 0 15"/>', 18, 18),
    cam: () => ic('<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m16 10 6-3v10l-6-3z"/>'),
    screen: () => ic('<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>'),
    obs: () => ic('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v3M21 12h-3M12 21v-3M3 12h3"/>'),
    clip: () => ic('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12"/>', 18, 18),
    mute: () => ic('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9 5 6M22 9l-5 6"/>', 18, 18),
    vol: () => ic('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/>', 18, 18),
    full: () => ic('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', 18, 18),
    shield: () => ic('<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>', 18, 18),
    pin: () => ic('<path d="m15 3 6 6-3 1-3.5 3.5.5 4-1.5 1.5-4-4-5 5"/>', 18, 18),
    hype: () => ic('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>', 18, 18),
    crown: (w = 16) => ic('<path d="M3 18h18l-2-10-4 4-3-6-3 6-4-4-2 10z"/>', w, w),
    gift: (w = 20) => ic('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5A4.8 4.8 0 0 1 12 8a4.8 4.8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>', w, w),
    send: () => ic('<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>', 18, 18),
    heart: (fill = "none") => ic('<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>', 22, 22, fill),
    star: (w = 18) => ic('<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>', w, w),
    chest: () => ic('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M3 12h18M10 12v3h4v-3"/>', 18, 18),
    users: () => ic('<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a7 7 0 0 1 4 5.5"/>', 18, 18),
    flip: () => ic('<path d="M21 7v6h-6M3 17v-6h6"/><path d="M3 11a9 9 0 0 1 14.8-6.4L21 7M21 13a9 9 0 0 1-14.8 6.4L3 17"/>', 18, 18),
    spark: () => ic('<path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/>', 24, 24),
    rose: () => ic('<path d="M12 14v8M9 18h6M12 3a4 4 0 0 0-4 4c0 3 4 5 4 5s4-2 4-5a4 4 0 0 0-4-4z"/>', 24, 24),
    rocket: () => ic('<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/>', 24, 24),
    galaxy: () => ic('<circle cx="12" cy="12" r="3"/><path d="M12 2a10 10 0 0 0-6.88 17.23M12 22a10 10 0 0 0 6.88-17.23"/>', 24, 24),
    diamond: () => ic('<polygon points="6 3 18 3 22 9 12 21 2 9"/>', 24, 24),
    poll: () => ic('<path d="M4 20h16M7 16v-5M12 16V7M17 16v-8"/>', 18, 18),
  };

  const GIFT_ICONS = { spark: I.spark, rose: I.rose, crown: () => I.crown(24), rocket: I.rocket, galaxy: I.galaxy, diamond: I.diamond };
  const BADGE_MAP = {
    host: { c: "#FF2D55", i: () => I.live(), l: "Host" },
    mod: { c: "#22C55E", i: () => I.shield(), l: "Mod" },
    sub1: { c: "#38BDF8", i: () => I.star(14), l: "Tier 1" },
    sub2: { c: "#818CF8", i: () => I.star(14), l: "Tier 2" },
    sub3: { c: "#F59E0B", i: () => I.crown(14), l: "Tier 3" },
    c1: { c: "#8E95A5", i: () => I.bits(14), l: "Cheer" },
    c100: { c: "#38BDF8", i: () => I.bits(14), l: "100+ Bits" },
    c1k: { c: "#22C55E", i: () => I.bits(14), l: "1K+ Bits" },
    c5k: { c: "#A855F7", i: () => I.bits(14), l: "5K+ Bits" },
    c10k: { c: "#F59E0B", i: () => I.bits(14), l: "10K+ Bits" },
  };
  const badgeHtml = (list) => (list || []).map((k) => {
    const b = BADGE_MAP[k]; if (!b) return "";
    return `<span class="v26-bd" style="color:${b.c}" title="${esc(b.l)}">${b.i()}</span>`;
  }).join("");

  const avHtml = (u, cls = "") => {
    const src = u && (u.avatar || u.avatar_url);
    const ch = esc(((u && (u.name || u.display_name || u.username)) || "?").trim().charAt(0).toUpperCase());
    return `<span class="v26-av ${cls}">${src ? `<img src="${esc(src)}" alt="" style="width:100%;height:100%;object-fit:cover">` : ch}</span>`;
  };

  // ============================================================ State + Catalog
  const ST = {
    hubOpen: false, mode: "video", cat: "All", streams: [], wallet: null, catalog: null,
    room: null, // active room controller
  };
  const ICE_CFG = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }] };

  async function loadCatalog() {
    if (ST.catalog) return ST.catalog;
    ST.catalog = await api.get("/v26/live/catalog").catch(() => ({
      gifts: [
        { key: "spark", name: "Spark", bits: 10 }, { key: "rose", name: "Rose", bits: 50 },
        { key: "crown", name: "Crown", bits: 200 }, { key: "rocket", name: "Rocket", bits: 500 },
        { key: "galaxy", name: "Galaxy", bits: 1000 }, { key: "diamond", name: "Diamond", bits: 2500 },
      ],
      tiers: [{ tier: 1, bits: 500 }, { tier: 2, bits: 1000 }, { tier: 3, bits: 2500 }],
      categories: ["Just Chatting", "Gaming", "Coding", "Music", "IRL", "Creative", "Talk Show", "Sports"],
      sub_days: 30, unit_bits: 100,
    }));
    return ST.catalog;
  }

  async function refreshWallet() {
    try { ST.wallet = await api.get("/v26/live/wallet/me"); } catch (e) { /* ignore */ }
    const b = $("#v26-hub .v26-pill.bits span");
    if (b && ST.wallet) b.textContent = App.num(ST.wallet.bits);
    return ST.wallet;
  }

  // ============================================================ Sheets in #modal-root (.modal.sheet11.v26-sheet, NO X button)
  const sheets = [];
  function openSheet(render, onClose) {
    const root = $("#modal-root"); if (!root) return null;
    const scrim = document.createElement("div");
    scrim.className = "v26-scrim";
    scrim.innerHTML = `<div class="modal sheet11 v26-sheet" role="dialog" aria-modal="true"><div class="v26-sb"></div></div>`;
    const body = $(".v26-sb", scrim);
    const close = () => {
      const i = sheets.indexOf(h); if (i < 0) return;
      sheets.splice(i, 1);
      scrim.remove();
      if (onClose) onClose();
    };
    const h = { scrim, el: scrim.firstElementChild, body, close };
    scrim.addEventListener("mousedown", (e) => { if (e.target === scrim) close(); });
    root.appendChild(scrim);
    sheets.push(h);
    render(body, h);
    return h;
  }
  const prevCloseModal = App.actions["close-modal"];
  App.actions["close-modal"] = (el) => {
    const sc = el && el.closest && el.closest(".v26-scrim");
    if (sc) { const h = sheets.find((x) => x.scrim === sc); if (h) { h.close(); return; } }
    if (prevCloseModal) prevCloseModal(el);
  };

  // ============================================================ HLS.js loader
  let hlsLoading = null;
  function ensureHls() {
    if (window.Hls) return Promise.resolve(window.Hls);
    if (hlsLoading) return hlsLoading;
    hlsLoading = new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js";
      s.onload = () => resolve(window.Hls || null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
    return hlsLoading;
  }
  async function attachHls(video, url) {
    if (!video || !url) return null;
    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = url; video.play().catch(() => {}); return null;
    }
    const Hls = await ensureHls();
    if (Hls && Hls.isSupported()) {
      const hls = new Hls({ lowLatencyMode: true });
      hls.loadSource(url); hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
      return hls;
    }
    video.src = url; video.play().catch(() => {});
    return null;
  }

  // ============================================================ Live Hub
  function ensureHub() {
    let hub = $("#v26-hub");
    if (hub) return hub;
    hub = document.createElement("section");
    hub.id = "v26-hub"; hub.className = "v26"; hub.hidden = true;
    hub.innerHTML = `
      <div class="v26-head">
        <button type="button" class="v26-ib" data-v26="hub-close" aria-label="Back">${I.back()}</button>
        <div class="v26-seg">
          <button type="button" data-v26="mode" data-m="video" class="on">Video Live</button>
          <button type="button" data-v26="mode" data-m="reel">Reels Live</button>
        </div>
        <button type="button" class="v26-pill bits" data-v26="wallet">${I.bits(16)}<span>0</span></button>
        <button type="button" class="v26-pill go" data-v26="go-live">${I.live()}<span>Go Live</span></button>
      </div>
      <div class="v26-cats"></div>
      <div class="v26-feed"></div>`;
    document.body.appendChild(hub);
    hub.addEventListener("click", (e) => {
      const b = e.target.closest("[data-v26]"); if (!b) return;
      const act = b.dataset.v26;
      if (act === "hub-close") closeHub(true);
      else if (act === "mode") { ST.mode = b.dataset.m; paintHub(); loadHubFeed(); }
      else if (act === "cat") { ST.cat = b.dataset.c; paintHub(); }
      else if (act === "wallet") openWalletSheet();
      else if (act === "go-live") openGoLiveSheet();
      else if (act === "open-stream") openStreamById(b.dataset.sid);
    });
    return hub;
  }

  async function loadHubFeed() {
    try {
      const r = await api.get(`/v26/live/feed?mode=${encodeURIComponent(ST.mode)}`);
      ST.streams = r.streams || [];
      paintHub();
    } catch (e) { /* keep current */ }
  }

  function paintHub() {
    const hub = ensureHub();
    $$(".v26-seg button", hub).forEach((b) => b.classList.toggle("on", b.dataset.m === ST.mode));
    const cats = ["All", ...((ST.catalog && ST.catalog.categories) || ["Just Chatting", "Gaming", "Coding", "Music", "IRL", "Creative"])];
    $(".v26-cats", hub).innerHTML = cats.map((c) => `<button type="button" data-v26="cat" data-c="${esc(c)}" class="${ST.cat === c ? "on" : ""}">${esc(c)}</button>`).join("");
    const feed = $(".v26-feed", hub);
    feed.classList.toggle("reel", ST.mode === "reel");
    const list = ST.streams.filter((s) => ST.cat === "All" || s.category === ST.cat);
    if (!list.length) {
      feed.innerHTML = `<div class="v26-empty">No ${ST.mode === "reel" ? "Reels Live" : "Video Live"} streams right now. Tap Go Live to start one.</div>`;
      return;
    }
    feed.innerHTML = list.map((s) => `
      <button type="button" class="v26-card" data-v26="open-stream" data-sid="${esc(s.id)}">
        <div class="v26-thumb">
          ${s.host && s.host.avatar ? `<img class="big" src="${esc(s.host.avatar)}" alt="">` : avHtml(s.host, "big")}
          <div class="tl"><span class="v26-live">LIVE</span>${s.category ? `<span class="v26-chip">${esc(s.category)}</span>` : ""}</div>
          <div class="br"><span class="v26-chip">${I.eye()} ${App.num(s.viewer_count)}</span></div>
        </div>
        <div class="v26-meta">
          ${avHtml(s.host)}
          <div><div class="t">${esc(s.title || (s.host && (s.host.name || s.host.username)) + " is live")}</div>
          <div class="s">@${esc((s.host && s.host.username) || "host")}</div></div>
        </div>
      </button>`).join("");
  }

  async function openHub(mode) {
    if (mode) ST.mode = mode;
    ST.hubOpen = true;
    const hub = ensureHub();
    hub.hidden = false;
    await loadCatalog();
    paintHub();
    refreshWallet();
    loadHubFeed();
  }

  function closeHub(leaveLiveTab) {
    ST.hubOpen = false;
    const hub = $("#v26-hub");
    if (hub) hub.hidden = true;
    if (leaveLiveTab && S.homeTab === "live") {
      S.homeTab = "recommended";
      if (App.paintFeed) App.paintFeed();
    }
  }

  // ============================================================ Wallet & Bits Sheet
  async function openWalletSheet() {
    await refreshWallet();
    openSheet((body, h) => {
      const render = () => {
        const w = ST.wallet || { bits: 0, earned_bits: 0, starter_claimed: false, topup_enabled: true };
        body.innerHTML = `
          <h3>Loka Bits Wallet</h3>
          <div class="v26-tier"><span style="color:var(--v26-hype)">${I.bits(24)}</span>
            <div class="i"><b>${App.num(w.bits)} Bits</b><span>Earned: ${App.num(w.earned_bits)} Bits</span></div>
          </div>
          ${!w.starter_claimed ? `<button type="button" class="v26-btn" data-act="claim">Claim 1,000 Free Starter Bits</button>` : ""}
          ${w.topup_enabled ? `<div><h4>Test Top-Up</h4><div class="v26-chips">
            ${[100, 500, 1000, 5000].map((a) => `<button type="button" data-top="${a}">+${a} Bits</button>`).join("")}
          </div></div>` : ""}
          <p class="v26-note">Loka Bits are used for gifts, cheers, and channel subscriptions inside live streams.</p>`;
      };
      render();
      body.addEventListener("click", async (e) => {
        const cl = e.target.closest("[data-act=claim]");
        if (cl) {
          cl.disabled = true;
          try { await api.post("/v26/live/wallet/claim-starter"); toast("Claimed 1,000 starter Bits!"); await refreshWallet(); render(); }
          catch (err) { fail(err); cl.disabled = false; }
          return;
        }
        const tp = e.target.closest("[data-top]");
        if (tp) {
          tp.disabled = true;
          try { await api.post("/v26/live/wallet/topup", { amount: Number(tp.dataset.top) }); toast(`Added ${tp.dataset.top} Bits`); await refreshWallet(); render(); }
          catch (err) { fail(err); tp.disabled = false; }
        }
      });
    });
  }

  // ============================================================ Go Live Sheet
  async function openGoLiveSheet() {
    const catData = await loadCatalog();
    let mode = ST.mode, source = "camera", facing = "user", previewStream = null;
    const stopPreview = () => { if (previewStream) { previewStream.getTracks().forEach((t) => t.stop()); previewStream = null; } };

    openSheet((body, h) => {
      body.innerHTML = `
        <h3>Go Live</h3>
        <div class="v26-tg" data-g="mode">
          <button type="button" data-v="video" class="${mode === "video" ? "on" : ""}">Video Live 16:9</button>
          <button type="button" data-v="reel" class="${mode === "reel" ? "on" : ""}">Reels Live 9:16</button>
        </div>
        <div class="v26-tg" data-g="src">
          <button type="button" data-v="camera" class="on">${I.cam()} Camera</button>
          <button type="button" data-v="screen">${I.screen()} Screen</button>
          <button type="button" data-v="hls">${I.obs()} OBS HLS</button>
        </div>
        <div class="v26-pv ${mode === "reel" ? "r" : "v"}" id="v26-gopv">
          <video muted autoplay playsinline></video>
          <div class="c"><button type="button" class="v26-gb" data-act="flip" aria-label="Flip camera">${I.flip()}</button></div>
        </div>
        <label class="v26-lbl" id="v26-hlswrap" hidden>OBS / HLS Stream URL (.m3u8)
          <input type="url" id="v26-hls" placeholder="https://example.com/live/stream.m3u8">
        </label>
        <label class="v26-lbl">Stream Title
          <input type="text" id="v26-title" maxlength="80" placeholder="What are you streaming today?">
        </label>
        <label class="v26-lbl">Category
          <select id="v26-cat">${(catData.categories || []).map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}</select>
        </label>
        <div class="v26-row">
          <label class="v26-lbl grow">Stream Goal (optional)<input type="text" id="v26-gtitle" maxlength="40" placeholder="e.g. New mic goal"></label>
          <label class="v26-lbl" style="width:110px">Target<input type="number" id="v26-gtarget" min="0" placeholder="1000"></label>
        </div>
        <button type="button" class="v26-btn" id="v26-startbtn">Start Live Stream</button>`;

      const pvBox = $("#v26-gopv", body), pvVid = $("video", pvBox), hlsWrap = $("#v26-hlswrap", body);
      async function startPreview() {
        stopPreview();
        if (source === "hls") { pvBox.hidden = true; hlsWrap.hidden = false; return; }
        pvBox.hidden = false; hlsWrap.hidden = true;
        try {
          if (source === "screen") previewStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
          else previewStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: true });
          pvVid.srcObject = previewStream;
        } catch (e) { toast("Camera/Screen permission denied", "err"); }
      }
      startPreview();

      body.addEventListener("click", async (e) => {
        const mb = e.target.closest('[data-g="mode"] button');
        if (mb) {
          mode = mb.dataset.v;
          $$('[data-g="mode"] button', body).forEach((x) => x.classList.toggle("on", x === mb));
          pvBox.className = "v26-pv " + (mode === "reel" ? "r" : "v");
          return;
        }
        const sb = e.target.closest('[data-g="src"] button');
        if (sb) {
          source = sb.dataset.v;
          $$('[data-g="src"] button', body).forEach((x) => x.classList.toggle("on", x === sb));
          startPreview();
          return;
        }
        if (e.target.closest('[data-act="flip"]')) {
          facing = facing === "user" ? "environment" : "user";
          if (source === "camera") startPreview();
          return;
        }
        if (e.target.closest("#v26-startbtn")) {
          const btn = $("#v26-startbtn", body);
          btn.disabled = true;
          try {
            const payload = {
              mode, source,
              title: ($("#v26-title", body).value || "").trim(),
              category: $("#v26-cat", body).value,
              hls_url: source === "hls" ? ($("#v26-hls", body).value || "").trim() : "",
              goal_title: ($("#v26-gtitle", body).value || "").trim(),
              goal_kind: "bits",
              goal_target: Math.max(0, parseInt($("#v26-gtarget", body).value || "0", 10) || 0),
            };
            const res = await api.post("/v26/live/start", payload);
            const handoff = previewStream; previewStream = null;
            h.close();
            openRoom(res.stream, handoff);
          } catch (err) { fail(err); btn.disabled = false; }
        }
      });
    }, stopPreview);
  }

  // ============================================================ Room Controller (Video Live + Reels Live)
  async function openStreamById(sid) {
    try {
      const r = await api.get(`/v26/live/${encodeURIComponent(sid)}`);
      openRoom(r.stream, null);
    } catch (e) { fail(e); }
  }

  function closeActiveRoom() {
    if (!ST.room) return;
    ST.room.destroy();
    ST.room = null;
  }

  function openRoom(stream, localMedia) {
    closeActiveRoom();
    loadCatalog();
    if (stream.mode === "reel") openReelsRoom(stream, localMedia);
    else openVideoRoom(stream, localMedia);
  }

  // -------------------- Shared WebRTC + Event Bus Helper --------------------
  function createRoomSession(stream, opts) {
    let cur = stream, lastId = 0, me = { bits: 0, points: 0, streak: 0, chest_ready: false, chest_in: 600, is_host: S.user && S.user.id === stream.host.id, is_mod: S.user && S.user.id === stream.host.id, sub: null, banned: null, my_vote: null, followed: false };
    let timer = 0, beatAt = 0, meAt = 0, destroyed = false;
    const pcs = new Map(); // peerId -> RTCPeerConnection
    let localStream = opts.localStream || null, hlsInst = null;

    const sendSig = (to, type, data) => api.post(`/v26/live/${cur.id}/signal`, { to, type, data: data || "" }).catch(() => {});

    async function handleRtc(ev) {
      const p = ev.payload || {}, from = p.from;
      if (!from || (S.user && from === S.user.id)) return;
      if (p.type === "full") { toast("Stream WebRTC capacity reached", "err"); return; }
      if (p.type === "bye") { const pc = pcs.get(from); if (pc) { pc.close(); pcs.delete(from); } return; }
      let pc = pcs.get(from);
      if (p.type === "offer" || p.type === "guest-offer") {
        if (me.is_host && pcs.size >= 8) { sendSig(from, "full", ""); return; }
        if (pc) pc.close();
        pc = new RTCPeerConnection(ICE_CFG);
        pcs.set(from, pc);
        if (localStream) localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
        pc.onicecandidate = (e) => { if (e.candidate) sendSig(from, p.type === "offer" ? "ice" : "guest-ice", JSON.stringify(e.candidate)); };
        pc.ontrack = (e) => opts.onRemoteTrack && opts.onRemoteTrack(e.streams[0], from, p.type === "guest-offer");
        await pc.setRemoteDescription(JSON.parse(p.data));
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        sendSig(from, p.type === "offer" ? "answer" : "guest-answer", JSON.stringify(ans));
      } else if ((p.type === "answer" || p.type === "guest-answer") && pc) {
        await pc.setRemoteDescription(JSON.parse(p.data));
      } else if ((p.type === "ice" || p.type === "guest-ice") && pc) {
        try { await pc.addIceCandidate(JSON.parse(p.data)); } catch (e) { /* ignore */ }
      }
    }

    async function connectViewerRtc() {
      if (me.is_host || cur.stream_type !== "webrtc" || cur.status !== "live") return;
      const hostId = cur.host && cur.host.id; if (!hostId) return;
      const pc = new RTCPeerConnection(ICE_CFG);
      pcs.set(hostId, pc);
      pc.addTransceiver("video", { direction: "recvonly" });
      pc.addTransceiver("audio", { direction: "recvonly" });
      pc.onicecandidate = (e) => { if (e.candidate) sendSig(hostId, "ice", JSON.stringify(e.candidate)); };
      pc.ontrack = (e) => opts.onRemoteTrack && opts.onRemoteTrack(e.streams[0], hostId, false);
      const off = await pc.createOffer();
      await pc.setLocalDescription(off);
      sendSig(hostId, "offer", JSON.stringify(off));
    }

    async function tick(forceMe) {
      if (destroyed) return;
      const now = Date.now(), b = (now - beatAt > 14000 || lastId === 0) ? 1 : 0, m = (forceMe || now - meAt > 25000 || lastId === 0) ? 1 : 0;
      if (b) beatAt = now; if (m) meAt = now;
      try {
        const res = await api.get(`/v26/live/${cur.id}/poll?since=${lastId}&b=${b}&m=${m}`);
        if (destroyed) return;
        cur = res.state;
        lastId = res.last_id;
        if (res.me) me = res.me;
        (res.events || []).forEach((ev) => {
          if (ev.kind === "rtc") handleRtc(ev);
          else opts.onEvent && opts.onEvent(ev);
        });
        opts.onState && opts.onState(cur, me);
      } catch (e) { /* retry next tick */ }
      if (!destroyed) timer = setTimeout(() => tick(false), 2000);
    }

    return {
      get stream() { return cur; },
      get me() { return me; },
      set localStream(s) { localStream = s; },
      get localStream() { return localStream; },
      set hls(h) { hlsInst = h; },
      start() { tick(true); connectViewerRtc(); },
      refreshMe() { tick(true); },
      connectCohost(targetId, streamObj) {
        const pc = new RTCPeerConnection(ICE_CFG);
        pcs.set(targetId, pc);
        if (streamObj) streamObj.getTracks().forEach((t) => pc.addTrack(t, streamObj));
        pc.onicecandidate = (e) => { if (e.candidate) sendSig(targetId, "guest-ice", JSON.stringify(e.candidate)); };
        pc.ontrack = (e) => opts.onRemoteTrack && opts.onRemoteTrack(e.streams[0], targetId, true);
        pc.createOffer().then((o) => pc.setLocalDescription(o).then(() => sendSig(targetId, "guest-offer", JSON.stringify(o))));
      },
      destroy() {
        destroyed = true;
        clearTimeout(timer);
        pcs.forEach((pc, pid) => { try { sendSig(pid, "bye", ""); pc.close(); } catch (e) {} });
        pcs.clear();
        if (localStream) { localStream.getTracks().forEach((t) => t.stop()); localStream = null; }
        if (hlsInst) { try { hlsInst.destroy(); } catch (e) {} hlsInst = null; }
      },
    };
  }

  // -------------------- Last-30s MediaRecorder Clip Buffer --------------------
  function createClipper(videoEl, getLocalStream) {
    let rec = null, initChunk = null, chunks = [], mime = "";
    const start = () => {
      if (rec || !window.MediaRecorder) return;
      try {
        const stream = getLocalStream() || (videoEl.captureStream ? videoEl.captureStream() : videoEl.mozCaptureStream ? videoEl.mozCaptureStream() : null);
        if (!stream || !stream.getTracks().length) return;
        mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus") ? "video/webm;codecs=vp8,opus" : (MediaRecorder.isTypeSupported("video/webm") ? "video/webm" : "");
        rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        rec.ondataavailable = (e) => {
          if (!e.data || !e.data.size) return;
          if (!initChunk) { initChunk = e.data; return; }
          chunks.push(e.data);
          if (chunks.length > 15) chunks.shift();
        };
        rec.start(2000);
      } catch (e) { rec = null; }
    };
    const save = () => {
      if (!initChunk && !chunks.length) { toast("Clip buffer not ready yet (or blocked by stream CORS)", "err"); return; }
      const blob = new Blob([initChunk, ...chunks].filter(Boolean), { type: mime || "video/webm" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `lokachat-clip-${Date.now()}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      toast("Saved last 30s clip!");
    };
    const stop = () => { if (rec && rec.state !== "inactive") { try { rec.stop(); } catch (e) {} } rec = null; };
    return { start, save, stop };
  }

  // ============================================================ Video Live Room (16:9)
  function openVideoRoom(stream, localMedia) {
    const wrap = document.createElement("div");
    wrap.className = "v26-roomwrap v26";
    wrap.innerHTML = `
      <div class="v26-room">
        <div class="v26-player">
          <video playsinline autoplay ${localMedia ? "muted" : ""}></video>
          <div class="pip"><video playsinline autoplay muted></video></div>
          <div class="v26-ov top">
            <button type="button" class="v26-gb" data-r="close" aria-label="Back">${I.back()}</button>
            <span class="v26-live">LIVE</span>
            <span class="v26-chip" data-f="vc">${I.eye()} 0</span>
            <span class="sp"></span>
            <button type="button" class="v26-gb" data-r="mod" hidden aria-label="Stream Manager">${I.shield()}</button>
            <button type="button" class="v26-gb" data-r="mute" aria-label="Mute">${localMedia ? I.mute() : I.vol()}</button>
          </div>
          <div class="v26-ov bot">
            <button type="button" class="v26-chip" data-r="clip">${I.clip()} Clip 30s</button>
            <button type="button" class="v26-gb" data-r="full" aria-label="Fullscreen">${I.full()}</button>
          </div>
          <div class="v26-alert"></div>
          <div class="v26-ended" hidden></div>
        </div>
        <div class="v26-below">
          <div class="v26-hostrow">
            ${avHtml(stream.host)}
            <div class="n"><b>${esc(stream.title || (stream.host && stream.host.name) || "Live Stream")}</b>
              <span>@${esc((stream.host && stream.host.username) || "")} · ${esc(stream.category || "")}</span></div>
            <button type="button" class="v26-btn sm" data-r="follow">Follow</button>
            <button type="button" class="v26-btn sm ghost" data-r="sub">${I.star(14)} Sub</button>
          </div>
          <div class="v26-bar-box" data-f="goal" hidden></div>
          <div class="v26-bar-box v26-hype" data-f="hype" hidden></div>
          <div class="v26-top3" data-f="top3" hidden></div>
          <div class="v26-chatcol">
            <div class="v26-pinned" data-f="pin" hidden></div>
            <div class="v26-poll" data-f="poll" hidden></div>
            <div class="v26-chat" data-f="chat"></div>
            <form class="v26-inbar" data-r="chatform">
              <button type="button" class="v26-pts" data-r="pts">${I.chest()}<span>0</span><span class="bonus">${I.gift(12)} +50</span></button>
              <input type="text" placeholder="Say something..." maxlength="200">
              <button type="button" class="v26-ibt" data-r="gifts" aria-label="Send Gift or Cheer">${I.gift(18)}</button>
              <button type="submit" class="v26-ibt p" aria-label="Send">${I.send()}</button>
            </form>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap);

    const vid = $(".v26-player > video", wrap), chatBox = $('[data-f="chat"]', wrap);
    const clipper = createClipper(vid, () => sess.localStream);
    if (localMedia) { vid.srcObject = localMedia; vid.play().catch(() => {}); clipper.start(); }

    let alertTimer = 0, wagerAmt = 50, hypeCol = false;
    const showAlert = (txt) => {
      const box = $(".v26-alert", wrap);
      box.innerHTML = `<div class="a">${I.hype()}<span>${esc(txt)}</span></div>`;
      clearTimeout(alertTimer);
      alertTimer = setTimeout(() => { box.innerHTML = ""; }, 4000);
    };

    const appendMsg = (html, cls = "") => {
      const d = document.createElement("div");
      d.className = "v26-msg " + cls;
      d.innerHTML = html;
      chatBox.appendChild(d);
      while (chatBox.children.length > 150) chatBox.firstElementChild.remove();
      chatBox.scrollTop = chatBox.scrollHeight;
    };

    const sess = createRoomSession(stream, {
      localStream: localMedia,
      onRemoteTrack(ms, _from, isGuest) {
        if (isGuest) { const p = $(".pip", wrap), pv = $("video", p); p.classList.add("on"); pv.srcObject = ms; pv.play().catch(() => {}); }
        else { vid.srcObject = ms; vid.play().catch(() => {}); clipper.start(); }
      },
      onEvent(ev) {
        const p = ev.payload || {}, u = p.u || {};
        if (ev.kind === "chat") {
          appendMsg(`${badgeHtml(p.badges)}<b data-uid="${esc(u.id || "")}" data-uname="${esc(u.username || "")}">${esc(u.name || u.username || "User")}</b>${esc(p.text)}`);
        } else if (ev.kind === "gift") {
          const g = (ST.catalog && ST.catalog.gifts || []).find((x) => x.key === p.gift);
          const txt = `${u.name || u.username} sent ${p.count}x ${(g && g.name) || p.gift} (${p.bits} Bits)${p.combo > 1 ? ` x${p.combo}` : ""}`;
          appendMsg(`${I.gift(16)}<span>${esc(txt)}</span>`, "sys");
          showAlert(txt);
        } else if (ev.kind === "cheer") {
          const txt = `${u.name || u.username} cheered ${p.bits} Bits${p.text ? ": " + p.text : ""}`;
          appendMsg(`${I.bits(16)}<span>${esc(txt)}</span>`, "sys");
          showAlert(txt);
        } else if (["sub", "gift_sub", "hype", "goal", "redeem", "settings", "pin", "mod", "poll", "poll_end", "raid_in"].includes(ev.kind)) {
          appendMsg(`${I.star(16)}<span>${esc(p.text || "")}</span>`, "sys");
          if (["sub", "gift_sub", "hype", "goal", "raid_in"].includes(ev.kind)) showAlert(p.text);
        } else if (ev.kind === "raid") {
          showAlert(p.text);
          if (!sess.me.is_host && p.to) setTimeout(() => { closeActiveRoom(); openStreamById(p.to); }, 1800);
        } else if (ev.kind === "ended") {
          paintEnded(sess.stream);
        }
      },
      onState(s, me) { paintState(s, me); },
    });

    if (!localMedia && stream.stream_type === "hls" && stream.hls_url) {
      attachHls(vid, stream.hls_url).then((h) => { sess.hls = h; clipper.start(); });
    }

    function paintEnded(s) {
      const box = $(".v26-ended", wrap);
      box.hidden = false;
      box.innerHTML = `<div>${s.raid_to ? `Stream ended · Raided with ${s.raid_viewers} viewers` : "This live stream has ended"}</div>
        <div class="v26-row">${s.raid_to ? `<button type="button" class="v26-btn" data-r="join-raid" data-to="${esc(s.raid_to)}">Join Raid</button>` : ""}
        <button type="button" class="v26-btn ghost" data-r="close">Back to Live Hub</button></div>`;
    }

    function paintState(s, me) {
      $('[data-f="vc"]', wrap).innerHTML = `${I.eye()} ${App.num(s.viewer_count)}`;
      $('[data-r="mod"]', wrap).hidden = !(me.is_host || me.is_mod);
      const fb = $('[data-r="follow"]', wrap);
      fb.hidden = me.is_host;
      fb.textContent = me.followed ? "Following" : "Follow";
      fb.classList.toggle("ghost", !!me.followed);
      const sb = $('[data-r="sub"]', wrap);
      sb.hidden = me.is_host;
      sb.innerHTML = `${I.star(14)} ${me.sub ? `Tier ${me.sub.tier}` : "Sub"}`;

      // Goal bar
      const gb = $('[data-f="goal"]', wrap);
      if (s.goal_target > 0) {
        gb.hidden = false;
        const pct = Math.min(100, Math.round((s.goal_current / s.goal_target) * 100));
        gb.innerHTML = `<div class="r"><span>${esc(s.goal_title || "Stream Goal")}</span><span>${App.num(s.goal_current)} / ${App.num(s.goal_target)}</span></div><div class="v26-prog"><i style="width:${pct}%"></i></div>`;
      } else gb.hidden = true;

      // Hype Train
      const hb = $('[data-f="hype"]', wrap);
      if (s.hype) {
        hb.hidden = false; hb.classList.toggle("col", hypeCol);
        const pct = Math.min(100, Math.round((s.hype.progress / Math.max(1, s.hype.target)) * 100));
        hb.innerHTML = `<div class="r" data-r="hype-tog"><div>${I.hype()}<span>Hype Train Lv.${s.hype.level}</span></div><span>${pct}%</span></div><div class="v26-prog"><i style="width:${pct}%"></i></div>`;
      } else hb.hidden = true;

      // Pinned message
      const pb = $('[data-f="pin"]', wrap);
      if (s.pinned_msg && s.pinned_msg.text) {
        pb.hidden = false;
        pb.innerHTML = `${I.pin()}<div><b>${esc(s.pinned_msg.author || "Pinned")}</b> ${esc(s.pinned_msg.text)}</div>`;
      } else pb.hidden = true;

      // Poll / Prediction
      const pl = $('[data-f="poll"]', wrap), ap = s.active_poll;
      if (ap) {
        pl.hidden = false;
        const tot = ap.kind === "prediction" ? ap.pots.reduce((a, b) => a + b, 0) : ap.counts.reduce((a, b) => a + b, 0);
        const canVote = ap.status === "open" && !me.is_host && !me.my_vote;
        pl.innerHTML = `
          <div class="q"><span>${ap.kind === "prediction" ? "Prediction: " : "Poll: "}${esc(ap.question)}</span><span>${esc(ap.status)}</span></div>
          ${ap.options.map((o, idx) => {
            const val = ap.kind === "prediction" ? ap.pots[idx] : ap.counts[idx];
            const pct = tot ? Math.round((val / tot) * 100) : 0;
            const cls = (me.my_vote && me.my_vote.option === idx ? "mine " : "") + (ap.winner === idx ? "win" : "");
            return `<button type="button" class="v26-opt ${cls}" data-vote="${idx}" ${canVote ? "" : "disabled"}><i style="width:${pct}%"></i><span>${esc(o)}</span><span>${pct}%</span></button>`;
          }).join("")}
          ${ap.kind === "prediction" && canVote ? `<div class="v26-wager"><span>Wager:</span>${[10, 50, 100, 500].map((w) => `<button type="button" data-wag="${w}" class="${wagerAmt === w ? "on" : ""}">${w}</button>`).join("")}</div>` : ""}`;
      } else pl.hidden = true;

      // Points & chest
      const ptsBtn = $('[data-r="pts"]', wrap);
      ptsBtn.classList.toggle("ready", !!me.chest_ready);
      $("span", ptsBtn).textContent = App.num(me.points);

      if (s.status !== "live") paintEnded(s);
    }

    // Load Top 3 Gifters periodically
    const loadTop3 = () => api.get(`/v26/live/${stream.id}/leaderboard?scope=stream`).then((r) => {
      const box = $('[data-f="top3"]', wrap); if (!box) return;
      const g = r.gifters || [];
      if (!g.length) { box.hidden = true; return; }
      box.hidden = false;
      box.innerHTML = g.map((x, idx) => `<div class="g r${idx + 1}">${I.crown()}${avHtml(x.user)}<span>${esc((x.user && (x.user.name || x.user.username)) || "")}</span><span>${App.num(x.bits)}</span></div>`).join("");
    }).catch(() => {});
    loadTop3();
    const top3Timer = setInterval(loadTop3, 15000);

    wrap.addEventListener("click", async (e) => {
      const rBtn = e.target.closest("[data-r]");
      if (rBtn) {
        const act = rBtn.dataset.r;
        if (act === "close") closeActiveRoom();
        else if (act === "join-raid") { const to = rBtn.dataset.to; closeActiveRoom(); openStreamById(to); }
        else if (act === "mute") { vid.muted = !vid.muted; rBtn.innerHTML = vid.muted ? I.mute() : I.vol(); }
        else if (act === "clip") clipper.save();
        else if (act === "full") { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else $(".v26-player", wrap).requestFullscreen?.().catch(() => {}); }
        else if (act === "hype-tog") { hypeCol = !hypeCol; $('[data-f="hype"]', wrap).classList.toggle("col", hypeCol); }
        else if (act === "follow") {
          try { const res = await api.post(`/v26/live/${stream.id}/follow`, { follow: !sess.me.followed }); sess.me.followed = res.followed; paintState(sess.stream, sess.me); }
          catch (err) { fail(err); }
        }
        else if (act === "sub") openSubSheet(sess);
        else if (act === "gifts") openGiftSheet(sess);
        else if (act === "mod") openModSheet(sess);
        else if (act === "pts") {
          if (sess.me.chest_ready) {
            try { const r = await api.post(`/v26/live/${stream.id}/chest`); toast(`+${r.gained} Channel Points!`); sess.refreshMe(); }
            catch (err) { fail(err); }
          } else openPointsSheet(sess);
        }
        return;
      }
      const wb = e.target.closest("[data-wag]");
      if (wb) { wagerAmt = Number(wb.dataset.wag); paintState(sess.stream, sess.me); return; }
      const vb = e.target.closest("[data-vote]");
      if (vb && sess.stream.active_poll) {
        try {
          await api.post(`/v26/live/${stream.id}/poll/${sess.stream.active_poll.id}/vote`, { option: Number(vb.dataset.vote), wager: sess.stream.active_poll.kind === "prediction" ? wagerAmt : 0 });
          toast("Vote recorded"); sess.refreshMe();
        } catch (err) { fail(err); }
        return;
      }
      // Tap a username in chat for mod actions
      const un = e.target.closest(".v26-msg b[data-uid]");
      if (un && (sess.me.is_host || sess.me.is_mod) && un.dataset.uid && un.dataset.uid !== S.user.id) {
        const msgText = un.parentElement.textContent.slice(un.textContent.length).trim();
        openUserModSheet(sess, { id: un.dataset.uid, username: un.dataset.uname, name: un.textContent }, msgText);
      }
    });

    $('[data-r="chatform"]', wrap).addEventListener("submit", async (e) => {
      e.preventDefault();
      const inp = $("input", e.target), text = inp.value.trim();
      if (!text) return;
      inp.value = "";
      try { await api.post(`/v26/live/${stream.id}/chat`, { text }); }
      catch (err) { fail(err); inp.value = text; }
    });

    sess.start();
    ST.room = {
      destroy() { clearInterval(top3Timer); clearTimeout(alertTimer); clipper.stop(); sess.destroy(); wrap.remove(); },
    };
  }

  // ============================================================ Reels Live Room (9:16, strictly above --v25-nav-h)
  function openReelsRoom(firstStream, localMedia) {
    const list = [firstStream, ...ST.streams.filter((s) => s.mode === "reel" && s.id !== firstStream.id)];
    const wrap = document.createElement("div");
    wrap.className = "v26-roomwrap reel v26";
    const scroller = document.createElement("div");
    scroller.className = "v26-reels";
    wrap.appendChild(scroller);
    document.body.appendChild(wrap);

    let activeSlide = null, activeSess = null;

    function mountSlide(slide, s, lm) {
      if (activeSess) { activeSess.destroy(); activeSess = null; }
      slide.innerHTML = `
        <div class="v26-room">
          <div class="v26-stage ${s.cohost ? "two" : ""}">
            <div class="cell"><video class="hostv" playsinline autoplay ${lm ? "muted" : ""}></video></div>
            ${s.cohost ? `<div class="cell"><video class="guestv" playsinline autoplay></video></div>` : ""}
          </div>
          <div class="v26-rtop">
            <button type="button" class="v26-gb" data-r="close" aria-label="Back">${I.back()}</button>
            <div class="v26-hostpill">
              ${avHtml(s.host)}<span>${esc((s.host && (s.host.name || s.host.username)) || "")}</span>
              <button type="button" data-r="follow">Follow</button>
            </div>
            <span class="sp"></span>
            <span class="v26-live">LIVE</span>
            <span class="v26-chip" data-f="vc">${I.eye()} ${App.num(s.viewer_count)}</span>
          </div>
          <div class="v26-rgoal" data-f="goal" hidden></div>
          <div class="v26-combo" data-f="combo"></div>
          <div class="v26-hearts" data-f="hearts"></div>
          <div class="v26-rpoll" data-f="poll" hidden></div>
          <div class="v26-rbot">
            <div class="v26-fade" data-f="chat"></div>
            <form class="v26-inbar" data-r="chatform">
              <input type="text" placeholder="Say something..." maxlength="200">
              <button type="submit" class="v26-ibt p" aria-label="Send">${I.send()}</button>
            </form>
          </div>
          <div class="v26-stack">
            <button type="button" data-r="react" aria-label="Like">${I.heart()}</button>
            <button type="button" data-r="gifts" aria-label="Gift or Cheer">${I.gift(20)}</button>
            <button type="button" data-r="cohost" aria-label="Co-Host">${I.users()}</button>
            <button type="button" data-r="pts" aria-label="Channel Points">${I.chest()}</button>
            <button type="button" data-r="mute" aria-label="Mute">${lm ? I.mute() : I.vol()}</button>
            <button type="button" data-r="mod" hidden aria-label="Manager">${I.shield()}</button>
          </div>
          <div class="v26-alert"></div>
          <div class="v26-ended" hidden></div>
        </div>`;

      const hostVid = $(".hostv", slide), chatBox = $('[data-f="chat"]', slide);
      let comboTimer = 0, alertTimer = 0;
      if (lm) { hostVid.srcObject = lm; hostVid.play().catch(() => {}); }

      const spawnHearts = (n = 1) => {
        const box = $('[data-f="hearts"]', slide); if (!box) return;
        for (let i = 0; i < Math.min(5, n); i++) {
          const el = document.createElement("div");
          el.innerHTML = I.heart("currentColor");
          const svg = el.firstElementChild;
          svg.style.setProperty("--dx", `${Math.round((Math.random() - 0.5) * 90)}px`);
          box.appendChild(svg);
          setTimeout(() => svg.remove(), 1800);
        }
      };

      const showCombo = (n) => {
        const c = $('[data-f="combo"]', slide); if (!c || n < 2) return;
        c.innerHTML = `${I.gift(26)}<span>x${n}</span>`;
        c.classList.add("on"); c.classList.toggle("big", n >= 5);
        clearTimeout(comboTimer);
        comboTimer = setTimeout(() => c.classList.remove("on", "big"), 2800);
      };

      const addMsg = (html, cls = "") => {
        const d = document.createElement("div"); d.className = "v26-msg " + cls; d.innerHTML = html;
        chatBox.appendChild(d);
        while (chatBox.children.length > 25) chatBox.firstElementChild.remove();
      };

      const sess = createRoomSession(s, {
        localStream: lm,
        onRemoteTrack(ms, _from, isGuest) {
          if (isGuest) {
            const st = $(".v26-stage", slide);
            if (!st.classList.contains("two")) {
              st.classList.add("two");
              st.insertAdjacentHTML("beforeend", '<div class="cell"><video class="guestv" playsinline autoplay></video></div>');
            }
            const gv = $(".guestv", slide); if (gv) { gv.srcObject = ms; gv.play().catch(() => {}); }
          } else { hostVid.srcObject = ms; hostVid.play().catch(() => {}); }
        },
        onEvent(ev) {
          const p = ev.payload || {}, u = p.u || {};
          if (ev.kind === "chat") addMsg(`${badgeHtml(p.badges)}<b>${esc(u.name || u.username || "User")}</b>${esc(p.text)}`);
          else if (ev.kind === "react") spawnHearts(p.n || 1);
          else if (ev.kind === "gift") {
            const g = (ST.catalog && ST.catalog.gifts || []).find((x) => x.key === p.gift);
            addMsg(`${I.gift(14)}<span>${esc(`${u.name || u.username} sent ${p.count}x ${(g && g.name) || p.gift}`)}</span>`, "sys");
            showCombo(p.combo || 1);
          } else if (ev.kind === "cohost_invite") {
            toast("You were invited to Co-Host! Tap the Co-Host button to join.");
          } else if (ev.kind === "cohost" || ev.kind === "cohost_end") {
            addMsg(`${I.users()}<span>${esc(p.text || "")}</span>`, "sys");
          } else if (["cheer", "sub", "gift_sub", "hype", "goal", "redeem", "raid_in"].includes(ev.kind)) {
            addMsg(`${I.star(14)}<span>${esc(p.text || "")}</span>`, "sys");
          } else if (ev.kind === "ended") {
            const eb = $(".v26-ended", slide); eb.hidden = false;
            eb.innerHTML = `<div>Live stream ended</div><button type="button" class="v26-btn ghost" data-r="close">Back to Live Hub</button>`;
          }
        },
        onState(st, me) {
          $('[data-f="vc"]', slide).innerHTML = `${I.eye()} ${App.num(st.viewer_count)}`;
          $('[data-r="mod"]', slide).hidden = !(me.is_host || me.is_mod);
          const fb = $('[data-r="follow"]', slide);
          fb.hidden = me.is_host; fb.textContent = me.followed ? "Following" : "Follow";
          $('[data-r="pts"]', slide).classList.toggle("ready", !!me.chest_ready);
          const stg = $(".v26-stage", slide);
          stg.classList.toggle("two", !!st.cohost);
          const gb = $('[data-f="goal"]', slide);
          if (st.goal_target > 0) {
            gb.hidden = false;
            const pct = Math.min(100, Math.round((st.goal_current / st.goal_target) * 100));
            gb.innerHTML = `<div class="v26-bar-box"><div class="r"><span>${esc(st.goal_title || "Goal")}</span><span>${App.num(st.goal_current)} / ${App.num(st.goal_target)}</span></div><div class="v26-prog"><i style="width:${pct}%"></i></div></div>`;
          } else gb.hidden = true;
        },
      });
      if (!lm && s.stream_type === "hls" && s.hls_url) attachHls(hostVid, s.hls_url).then((h) => { sess.hls = h; });
      sess.start();
      activeSess = sess;

      slide.onclick = async (e) => {
        const rb = e.target.closest("[data-r]"); if (!rb) return;
        const act = rb.dataset.r;
        if (act === "close") closeActiveRoom();
        else if (act === "mute") { hostVid.muted = !hostVid.muted; rb.innerHTML = hostVid.muted ? I.mute() : I.vol(); }
        else if (act === "react") { spawnHearts(2); api.post(`/v26/live/${s.id}/react`, { n: 2 }).catch(() => {}); }
        else if (act === "follow") {
          try { const r = await api.post(`/v26/live/${s.id}/follow`, { follow: !sess.me.followed }); sess.me.followed = r.followed; rb.textContent = r.followed ? "Following" : "Follow"; }
          catch (err) { fail(err); }
        }
        else if (act === "gifts") openGiftSheet(sess);
        else if (act === "mod") openModSheet(sess);
        else if (act === "cohost") openCohostSheet(sess);
        else if (act === "pts") {
          if (sess.me.chest_ready) api.post(`/v26/live/${s.id}/chest`).then((r) => { toast(`+${r.gained} Channel Points!`); sess.refreshMe(); }).catch(fail);
          else openPointsSheet(sess);
        }
      };
      $('[data-r="chatform"]', slide).onsubmit = async (e) => {
        e.preventDefault();
        const inp = $("input", e.target), text = inp.value.trim(); if (!text) return;
        inp.value = "";
        try { await api.post(`/v26/live/${s.id}/chat`, { text }); } catch (err) { fail(err); inp.value = text; }
      };
    }

    list.forEach((s, i) => {
      const sl = document.createElement("div"); sl.className = "v26-slide"; sl.dataset.sid = s.id;
      scroller.appendChild(sl);
      if (i === 0) { activeSlide = sl; mountSlide(sl, s, localMedia); }
    });

    const obs = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting && en.intersectionRatio >= 0.7 && en.target !== activeSlide) {
          activeSlide = en.target;
          const st = list.find((x) => x.id === activeSlide.dataset.sid);
          if (st) mountSlide(activeSlide, st, null);
        }
      });
    }, { root: scroller, threshold: 0.7 });
    $$(".v26-slide", scroller).forEach((sl) => obs.observe(sl));

    ST.room = {
      destroy() { obs.disconnect(); if (activeSess) activeSess.destroy(); wrap.remove(); },
    };
  }

  // ============================================================ Monetisation & Community Sheets
  async function openGiftSheet(sess) {
    const cat = await loadCatalog();
    await refreshWallet();
    let selGift = (cat.gifts[0] && cat.gifts[0].key) || "spark", count = 1;
    openSheet((body, h) => {
      const render = () => {
        const w = ST.wallet || { bits: 0 };
        body.innerHTML = `
          <div class="v26-row"><h3 class="grow">Send Gift or Cheer</h3><span class="v26-pill bits">${I.bits(16)} ${App.num(w.bits)}</span></div>
          <div class="v26-gifts">${cat.gifts.map((g) => `<button type="button" class="v26-gift ${selGift === g.key ? "on" : ""}" data-g="${esc(g.key)}">${(GIFT_ICONS[g.key] || I.gift)()}<span>${esc(g.name)}</span><small>${I.bits(12)} ${g.bits}</small></button>`).join("")}</div>
          <div class="v26-row">
            <div class="v26-chips">${[1, 5, 10].map((c) => `<button type="button" data-cnt="${c}" class="${count === c ? "on" : ""}">x${c}</button>`).join("")}</div>
            <button type="button" class="v26-btn grow" data-act="send-gift">Send Gift</button>
          </div>
          <div><h4>Or Cheer with Bits</h4>
          <div class="v26-row"><input type="number" id="v26-cbits" value="100" min="1" max="10000" style="width:92px"><input type="text" id="v26-cmsg" class="grow" placeholder="Cheer message..." maxlength="120"><button type="button" class="v26-btn sm" data-act="cheer">Cheer</button></div></div>`;
      };
      render();
      body.addEventListener("click", async (e) => {
        const gb = e.target.closest("[data-g]"); if (gb) { selGift = gb.dataset.g; render(); return; }
        const cb = e.target.closest("[data-cnt]"); if (cb) { count = Number(cb.dataset.cnt); render(); return; }
        if (e.target.closest('[data-act="send-gift"]')) {
          try { await api.post(`/v26/live/${sess.stream.id}/gift`, { gift: selGift, count }); refreshWallet(); sess.refreshMe(); h.close(); }
          catch (err) { fail(err); }
        } else if (e.target.closest('[data-act="cheer"]')) {
          try {
            const bits = Math.max(1, parseInt($("#v26-cbits", body).value || "100", 10) || 100);
            const text = ($("#v26-cmsg", body).value || "").trim();
            await api.post(`/v26/live/${sess.stream.id}/cheer`, { bits, text });
            refreshWallet(); sess.refreshMe(); h.close();
          } catch (err) { fail(err); }
        }
      });
    });
  }

  async function openSubSheet(sess) {
    const cat = await loadCatalog();
    await refreshWallet();
    openSheet((body, h) => {
      body.innerHTML = `
        <div class="v26-row"><h3 class="grow">Channel Subscription</h3><span class="v26-pill bits">${I.bits(16)} ${App.num((ST.wallet && ST.wallet.bits) || 0)}</span></div>
        ${cat.tiers.map((t) => `<div class="v26-tier"><span style="color:var(--v26-a)">${I.star(24)}</span><div class="i"><b>Tier ${t.tier} · ${cat.sub_days} days</b><span>${t.bits} Bits</span></div><button type="button" class="v26-btn sm" data-sub="${t.tier}">Subscribe</button></div>`).join("")}
        <div><h4>Gift Subs to Viewers</h4>
        <div class="v26-row"><input type="text" id="v26-gsub-u" class="grow" placeholder="@username (blank = random drop)"><button type="button" class="v26-btn sm ghost" data-gsub="1">Gift 1</button><button type="button" class="v26-btn sm ghost" data-gsub="5">Drop 5</button></div></div>`;
      body.addEventListener("click", async (e) => {
        const sb = e.target.closest("[data-sub]");
        if (sb) {
          try { await api.post(`/v26/live/${sess.stream.id}/sub`, { tier: Number(sb.dataset.sub) }); toast("Subscribed!"); refreshWallet(); sess.refreshMe(); h.close(); }
          catch (err) { fail(err); }
          return;
        }
        const gb = e.target.closest("[data-gsub]");
        if (gb) {
          try {
            const username = ($("#v26-gsub-u", body).value || "").trim().replace(/^@/, "");
            const r = await api.post(`/v26/live/${sess.stream.id}/gift-sub`, { tier: 1, count: Number(gb.dataset.gsub), username });
            toast(`Gifted ${r.delivered} sub(s)!`); refreshWallet(); sess.refreshMe(); h.close();
          } catch (err) { fail(err); }
        }
      });
    });
  }

  async function openPointsSheet(sess) {
    const hid = sess.stream.host && sess.stream.host.id;
    let rewards = [];
    try { rewards = (await api.get(`/v26/live/rewards/${encodeURIComponent(hid)}`)).rewards || []; } catch (e) {}
    openSheet((body, h) => {
      body.innerHTML = `
        <div class="v26-row"><h3 class="grow">Channel Points</h3><span class="v26-pill bits">${I.chest()} ${App.num(sess.me.points)}</span></div>
        <p class="v26-note">Earn +10 points every 5m watched, plus a +50 bonus chest every 10m. Current watch streak: ${sess.me.streak || 0}.</p>
        ${rewards.length ? rewards.map((rw) => `<div class="v26-tier"><div class="i"><b>${esc(rw.title)}</b><span>${App.num(rw.cost)} pts</span></div><button type="button" class="v26-btn sm" data-red="${esc(rw.id)}" ${sess.me.is_host ? "disabled" : ""}>Redeem</button></div>`).join("")
          : `<p class="v26-note">No custom rewards configured by this creator yet.</p>`}
        ${sess.me.is_host ? `<div><h4>Add Creator Reward</h4><div class="v26-row"><input type="text" id="v26-rwt" class="grow" placeholder="Reward title" maxlength="40"><input type="number" id="v26-rwc" value="200" min="1" style="width:90px"><button type="button" class="v26-btn sm" data-act="addrw">Add</button></div></div>` : ""}`;
      body.addEventListener("click", async (e) => {
        const rb = e.target.closest("[data-red]");
        if (rb) {
          try { await api.post(`/v26/live/${sess.stream.id}/redeem`, { reward_id: rb.dataset.red }); toast("Reward redeemed!"); sess.refreshMe(); h.close(); }
          catch (err) { fail(err); }
        } else if (e.target.closest('[data-act="addrw"]')) {
          try {
            await api.post("/v26/live/rewards", { title: $("#v26-rwt", body).value.trim(), cost: parseInt($("#v26-rwc", body).value || "200", 10) });
            toast("Reward added"); h.close(); openPointsSheet(sess);
          } catch (err) { fail(err); }
        }
      });
    });
  }

  function openCohostSheet(sess) {
    openSheet((body, h) => {
      body.innerHTML = `
        <h3>Co-Host Split Screen</h3>
        <p class="v26-note">${sess.stream.cohost ? `Active co-host: ${esc(sess.stream.cohost.name || sess.stream.cohost.username)}` : "Go split-screen 2-up WebRTC with a guest."}</p>
        ${!sess.me.is_host ? `
          <button type="button" class="v26-btn" data-act="req">Request to Join as Co-Host</button>
          <button type="button" class="v26-btn ghost" data-act="acc">Accept Co-Host Invite</button>
        ` : `
          <div class="v26-row"><input type="text" id="v26-coh-id" class="grow" placeholder="Viewer User ID to invite"><button type="button" class="v26-btn sm" data-act="inv">Invite</button></div>
        `}
        ${sess.stream.cohost ? `<button type="button" class="v26-btn red" data-act="endco">End Co-Host</button>` : ""}`;
      body.addEventListener("click", async (e) => {
        const b = e.target.closest("[data-act]"); if (!b) return;
        const a = b.dataset.act;
        try {
          if (a === "req") { await api.post(`/v26/live/${sess.stream.id}/cohost/request`); toast("Co-host request sent"); h.close(); }
          else if (a === "inv") { await api.post(`/v26/live/${sess.stream.id}/cohost/invite`, { user_id: $("#v26-coh-id", body).value.trim() }); toast("Invite sent"); h.close(); }
          else if (a === "acc") {
            await api.post(`/v26/live/${sess.stream.id}/cohost/accept`);
            const cam = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
            sess.connectCohost(sess.stream.host.id, cam);
            toast("Joined as Co-Host!"); h.close();
          } else if (a === "endco") { await api.post(`/v26/live/${sess.stream.id}/cohost/end`); h.close(); }
        } catch (err) { fail(err); }
      });
    });
  }

  // ============================================================ Host / Mod Stream Manager Sheet
  function openModSheet(sess) {
    const s = sess.stream;
    openSheet((body, h) => {
      body.innerHTML = `
        <h3>Stream Manager</h3>
        <div><h4>Chat Mode</h4><div class="v26-chips">
          ${[["all", "Everyone"], ["followers", "Followers Only"], ["subs", "Subs Only"]].map(([k, l]) => `<button type="button" data-cm="${k}" class="${s.chat_mode === k ? "on" : ""}">${l}</button>`).join("")}
        </div></div>
        <div><h4>Slow Mode</h4><div class="v26-chips">
          ${[0, 3, 5, 10, 30, 60].map((v) => `<button type="button" data-sm="${v}" class="${s.slow_mode_sec === v ? "on" : ""}">${v ? v + "s" : "Off"}</button>`).join("")}
        </div></div>
        <button type="button" class="v26-btn ${s.shield_mode ? "red" : "ghost"}" data-act="shield">${I.shield()} ${s.shield_mode ? "Disable Shield Mode" : "1-Tap Shield Mode"}</button>
        <div><h4>Poll / Prediction</h4>
          ${s.active_poll ? `<div class="v26-row"><button type="button" class="v26-btn sm grow" data-res="0">Pick Opt 1</button><button type="button" class="v26-btn sm grow" data-res="1">Pick Opt 2</button><button type="button" class="v26-btn sm red" data-res="cancel">Cancel</button></div>`
          : `<div class="v26-row"><input type="text" id="v26-pq" class="grow" placeholder="Question..."><button type="button" class="v26-btn sm" data-pnew="poll">Poll</button><button type="button" class="v26-btn sm ghost" data-pnew="prediction">Yes/No Pred</button></div>`}
        </div>
        ${sess.me.is_host ? `<div><h4>End Stream / Raid</h4>
          <div class="v26-row"><input type="text" id="v26-raid-id" class="grow" placeholder="Raid stream ID (optional)"><button type="button" class="v26-btn red" data-act="end">End Stream</button></div></div>` : ""}`;

      body.addEventListener("click", async (e) => {
        try {
          const cm = e.target.closest("[data-cm]");
          if (cm) { await api.post(`/v26/live/${s.id}/mod/settings`, { chat_mode: cm.dataset.cm }); toast("Chat mode updated"); h.close(); return; }
          const sm = e.target.closest("[data-sm]");
          if (sm) { await api.post(`/v26/live/${s.id}/mod/settings`, { slow_mode_sec: Number(sm.dataset.sm) }); toast("Slow mode updated"); h.close(); return; }
          const act = e.target.closest("[data-act]");
          if (act && act.dataset.act === "shield") { await api.post(`/v26/live/${s.id}/mod/settings`, { shield_mode: !s.shield_mode }); toast("Shield Mode toggled"); h.close(); return; }
          if (act && act.dataset.act === "end") {
            const raid_to = ($("#v26-raid-id", body).value || "").trim() || null;
            await api.post(`/v26/live/${s.id}/end`, { raid_to });
            h.close(); closeActiveRoom(); loadHubFeed(); return;
          }
          const pn = e.target.closest("[data-pnew]");
          if (pn) {
            const q = ($("#v26-pq", body).value || "").trim(); if (q.length < 3) { toast("Enter a question", "err"); return; }
            await api.post(`/v26/live/${s.id}/poll/create`, { kind: pn.dataset.pnew, question: q, options: ["Yes", "No"], duration_sec: 120 });
            toast("Started!"); h.close(); return;
          }
          const rs = e.target.closest("[data-res]");
          if (rs && s.active_poll) {
            const c = rs.dataset.res === "cancel";
            await api.post(`/v26/live/${s.id}/poll/${s.active_poll.id}/resolve`, { winner: c ? null : Number(rs.dataset.res), cancel: c });
            toast("Resolved"); h.close();
          }
        } catch (err) { fail(err); }
      });
    });
  }

  function openUserModSheet(sess, target, msgText) {
    openSheet((body, h) => {
      body.innerHTML = `
        <div class="v26-user">${avHtml(target)}<div class="i">${esc(target.name || target.username)}</div></div>
        <div class="v26-wrap">
          <button type="button" class="v26-btn sm ghost" data-um="pin">${I.pin()} Pin Message</button>
          <button type="button" class="v26-btn sm ghost" data-um="timeout">Timeout 60s</button>
          <button type="button" class="v26-btn sm red" data-um="ban">Ban</button>
          ${sess.me.is_host ? `<button type="button" class="v26-btn sm" data-um="mod">Make Mod</button>` : ""}
        </div>`;
      body.addEventListener("click", async (e) => {
        const b = e.target.closest("[data-um]"); if (!b) return;
        try {
          if (b.dataset.um === "pin") await api.post(`/v26/live/${sess.stream.id}/mod/pin`, { text: msgText, author: target.name || target.username });
          else await api.post(`/v26/live/${sess.stream.id}/mod/action`, { user_id: target.id, action: b.dataset.um, seconds: 60 });
          toast("Action applied"); h.close();
        } catch (err) { fail(err); }
      });
    });
  }

  // ============================================================ Integration with Home Live Tab & + Create Menu
  const prevHomeTab = App.actions["home-tab"];
  App.actions["home-tab"] = (el) => {
    if (prevHomeTab) prevHomeTab(el);
    if (el && el.dataset && el.dataset.tab === "live") openHub();
    else closeHub(false);
  };
  const prevPaintFeed = App.paintFeed;
  App.paintFeed = function () {
    if (prevPaintFeed) prevPaintFeed.apply(this, arguments);
    if (S.route === "home" && S.homeTab === "live") openHub();
    else if (ST.hubOpen) closeHub(false);
  };
  App.openLiveHub = openHub;
  App.openLiveStream = openStreamById;

  // Add "Go Live" to + Create menu if present
  const cm = $("#create-menu");
  if (cm && !cm.querySelector('[data-action="v26-go-live"]')) {
    const btn = document.createElement("button");
    btn.dataset.action = "v26-go-live";
    btn.innerHTML = `${I.live()}Go Live`;
    cm.appendChild(btn);
  }
  App.actions["v26-go-live"] = () => { App.closeMenus && App.closeMenus(); openHub().then(() => openGoLiveSheet()); };
})();
