/* LokaChat v22 (loaded last): messages header + suggestions, compact notes, note replies, song dock,
   share sheet, chat header, WebRTC calls, options sheet, older-messages loader. */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, icon, avatar, toast, fail, modal } = App;
  const SVG = (d, cls) => `<svg class="${cls || ""}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const EQ = '<span class="eq"><i></i><i></i><i></i></span>';
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full */ } };

  // ============================================================ 1. compose icon + Accounts to follow
  function composeIcon() {
    const b = $('.v17-head [data-action="new-chat"]');
    if (!b || b.dataset.v22) return;
    b.dataset.v22 = b.dataset.v21 = "1";
    b.setAttribute("aria-label", "Compose");
    b.innerHTML = SVG('<path d="M11 4H6a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h11a3 3 0 0 0 3-3v-5"/><path d="M18.4 2.6a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z"/>');
  }

  let sugg = null, suggFor = "", suggBusy = false, suggTried = 0, showAll = false;
  const dismissKey = () => "loka_v17_dismiss:" + S.user.id;
  async function loadSugg() {
    if (suggBusy || !S.user || Date.now() - suggTried < 30000) return;
    suggBusy = true; suggTried = Date.now();
    const who = S.user.id;
    try {
      const followed = new Set(S.following), found = new Map();
      try { (await api.get("/users/following")).users.forEach((u) => followed.add(u.username)); } catch (e) { /* use the local set */ }
      const add = (u) => { if (u && u.username && u.username !== S.user.username && !followed.has(u.username) && !found.has(u.username)) found.set(u.username, u); };
      try { (await api.get("/people/suggested")).users.forEach(add); } catch (e) { /* older backend */ }
      for (const tab of ["explore", "recommended", "clips", "community"]) {
        if (found.size >= 15) break;
        try { (await api.get("/posts/feed?limit=40&tab=" + tab)).posts.forEach((p) => add(p.author)); } catch (e) { /* try the next feed */ }
      }
      if (S.user && S.user.id === who) { sugg = Array.from(found.values()); suggFor = who; if (!sugg.length) sugg = null; scan(); }
    } finally { suggBusy = false; }
  }
  /** v17 repaints #v17-list; swap its suggestion block for this one each time. */
  function suggestions() {
    const list = $("#v17-list");
    if (!list || list.hidden || !S.user || $(".v22-sugg", list)) return;
    if (($("#chat-q") && $("#chat-q").value.trim()) || /Message requests/.test((($(".v17-sec", list) || {}).textContent) || "")) return;
    if (!sugg || suggFor !== S.user.id) { loadSugg(); return; }
    const hidden = read(dismissKey(), []), people = sugg.filter((u) => !hidden.includes(u.username));
    if (!people.length) return;
    $$(".v17-sec", list).filter((s) => /Accounts to follow/.test(s.textContent)).forEach((s) => s.remove());
    $$('[data-action="v17-dismiss"]', list).forEach((b) => b.closest(".v17-row").remove());
    const box = document.createElement("div");
    box.className = "v22-sugg";
    box.innerHTML = `<div class="v17-sec">Accounts to follow<button type="button" data-action="v22-all">${showAll ? "Show less" : "See all"}</button></div>`
      + people.slice(0, showAll ? 30 : 5).map((u) => `<div class="v17-row" data-action="open-profile" data-user="${esc(u.username)}">${avatar(u, "m")}<div class="grow"><b>@${esc(u.username)}</b><span class="sub">${esc(u.display_name || "")}</span></div>
        <span class="v22-fw">${App.followBtn(u)}</span><button type="button" class="v17-x" data-action="v22-dismiss" data-user="${esc(u.username)}" aria-label="Dismiss">${icon("close")}</button></div>`).join("");
    list.appendChild(box);
  }
  const repaintSugg = () => { $$(".v22-sugg").forEach((n) => n.remove()); scan(); };
  App.actions["v22-all"] = () => { showAll = !showAll; repaintSugg(); };
  App.actions["v22-dismiss"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    write(dismissKey(), read(dismissKey(), []).concat(el.dataset.user).slice(-200));
    repaintSugg();
  };

  // ============================================================ 2a. compact note bubbles
  function notes() {
    const all = App.cacheGet("notes") || [];
    $$("#notes-row .nt-item .note-bubble:not(.empty):not([data-v22])").forEach((b) => {
      const n = all.find((x) => x.user.id === b.dataset.id); if (!n) return;
      b.dataset.v22 = "1";
      const t = App.safeTrack(n.track), title = t ? t.title : n.music;
      b.innerHTML = (title ? `<i class="v22-trk">${EQ}<b>${esc(title)}</b></i>` : "")
        + (t && t.artist ? `<span class="v22-art">${esc(t.artist)}</span>` : "")
        + (n.text ? `<span class="v22-t">${esc(n.text)}</span>` : "");
    });
  }

  // ============================================================ 2b. composer layout, reply sheet, reply -> DM
  function composer() {
    const form = $(".modal.note9 form[data-form=note9]");
    if (!form || form.dataset.v22) return;
    const share = $(".n9-share", form), friends = $('[data-action="n9-audience"]', form);
    if (!share || !friends) return;
    form.dataset.v22 = "1";
    const input = $(".n9-bubble", form); if (input) input.placeholder = "Today's hot take...";
    const foot = document.createElement("div");
    foot.className = "v22-nfoot";
    foot.append(friends, share);
    form.appendChild(foot);
  }
  const noteView = App.actions["note-view"];
  App.actions["note-view"] = function (el) {
    const r = noteView.apply(this, arguments);
    const top = App.topModal();
    if (top) $$('.s-reply [data-action="note-emoji"]', top.el).forEach((b, i) => { const e = ["🔥", "😩", "🎧"][i]; if (e) { b.dataset.e = e; b.textContent = e; } });
    return r;
  };
  let replying = false;
  App.forms["note-reply"] = async (form, data) => {
    const username = form.dataset.user, text = (data.text || "").trim();
    if (!text || replying) return;
    const n = (App.cacheGet("notes") || []).find((x) => x.user.username === username);
    const t = n && App.safeTrack(n.track);
    const preview = [n && n.text, t && "♪ " + t.title + (t.artist ? " · " + t.artist : "")].filter(Boolean).join(" — ").slice(0, 80);
    replying = true;
    try {
      const ok = await App.sendToUser(username, { k: "text", t: text, r: { id: "note", n: "@" + username + "'s note", p: preview || "Note" } });
      if (ok) { App.closeAllModals(); App.stopClip(); toast("Reply sent to your chat"); }
    } finally { replying = false; }
  };

  // ============================================================ 2c. song picker dock: pause + scissors
  let lastClip = null;
  const playClip = App.playClip;
  App.playClip = function (o) { lastClip = o; return playClip.apply(this, arguments); };
  const library = App.musicLibrary;
  App.musicLibrary = function (opts) {
    const m = library.apply(this, arguments);
    if (!m || !m.el) return m;
    const q = $(".lib10-q", m.el); if (q) q.placeholder = "Search...";
    const dock = $(".lib10-dock", m.el), wave = $(".lib10-wave", m.el), now = $(".lib10-now", m.el);
    if (!dock || !wave || !now) return m;
    const canClip = !opts || opts.clip !== false;
    let open = false, paused = false;
    const cut = document.createElement("button");
    cut.type = "button"; cut.className = "v22-cut"; cut.textContent = "✂️"; cut.hidden = !canClip;
    cut.setAttribute("aria-label", "Trim to 30 seconds");
    now.insertBefore(cut, $("[data-ok]", now));
    const pauseButton = () => {
      const cv = $(".cv", now);
      let b = $(".v22-pp", cv);
      if (!b) { b = document.createElement("button"); b.type = "button"; b.className = "v22-pp"; cv.appendChild(b); }
      b.textContent = paused ? "▶" : "❚❚";
      b.setAttribute("aria-label", paused ? "Play" : "Pause");
    };
    m.el.addEventListener("click", (e) => {     // runs after v21's own handler
      if (e.target.closest(".v22-cut")) { open = !open; wave.hidden = !open; return; }
      if (e.target.closest(".v22-pp")) {
        paused = !paused;
        if (paused) App.stopClip(); else if (lastClip) App.playClip(lastClip);
        pauseButton(); return;
      }
      if (e.target.closest(".mlib-row") && !e.target.closest("[data-bm]")) { paused = false; wave.hidden = !(open && canClip); pauseButton(); }
    });
    return m;
  };

  // ============================================================ 3. share sheet
  let shareId = "";
  const share = App.actions.share;
  App.actions.share = function (el) { shareId = el.dataset.id; return share.apply(this, arguments); };
  function shareSheet() {
    const box = $(".modal.v21-share:not([data-v22])"); if (!box) return;
    const acts = $(".v21-idle .v21-acts", box); if (!acts) return;
    box.dataset.v22 = "1";
    const id = shareId;
    const copy = $('[data-s="copy"]', acts); if (copy) copy.remove();
    const status = document.createElement("button");
    status.type = "button"; status.innerHTML = "<span>◔</span>WhatsApp Status";
    status.addEventListener("click", () => {
      const p = S.postCache.get(id) || {};
      const url = location.origin + location.pathname + (p.type === "clip" || p.format === "reel" ? "#/reels/" : "#/watch/") + id;
      toast("In WhatsApp, choose My status");
      window.open("https://wa.me/?text=" + encodeURIComponent((p.title || "Watch on LokaChat") + " " + url), "_blank", "noopener,noreferrer");
    });
    acts.insertBefore(status, $('[data-s="more"]', acts));
    // drag the handle down to dismiss
    const grab = document.createElement("div");
    grab.className = "v22-grab"; grab.dataset.noswipe = "";
    box.style.position = "relative"; box.appendChild(grab);
    let y = null;
    grab.addEventListener("pointerdown", (e) => { y = e.clientY; grab.setPointerCapture(e.pointerId); });
    grab.addEventListener("pointermove", (e) => { if (y !== null) box.style.transform = `translateY(${Math.max(0, e.clientY - y)}px)`; });
    const end = (e) => {
      if (y === null) return;
      const far = e.clientY - y > 80; y = null; box.style.transform = "";
      const x = $(":scope > .x", box); if (far && x) x.click();
    };
    grab.addEventListener("pointerup", end);
    grab.addEventListener("pointercancel", end);
  }

  // ============================================================ 4a. header icon group
  function headIcons() {
    const info = $('.conv-head [data-action="chat-info"]');
    if (!info || info.closest(".v22-actions")) return;
    const calls = $$(".conv-head .v21-call");
    if (!calls.length) return;
    const wrap = document.createElement("div");
    wrap.className = "v22-actions";
    info.before(wrap);
    const chat = S.chats.find((c) => c.id === info.dataset.id);
    calls.forEach((b) => { if (chat && chat.type === "direct") wrap.appendChild(b); else b.remove(); });
    wrap.appendChild(info);
  }

  // ============================================================ 4b. WebRTC calls over Supabase Realtime broadcast
  // One channel per direct chat. The conversation id is random and only known to its members.
  const ME_DEV = crypto.randomUUID();
  const rooms = new Map();   // chat id -> { ch, ready }
  let sb = null, sbToken = "", call = null;
  const ended = new Set();   // call ids already finished or declined
  const ice = () => (window.LOKA_CONFIG || {}).ICE_SERVERS || [{ urls: "stun:stun.l.google.com:19302" }];
  function client() {
    const cfg = window.LOKA_CONFIG || {}, token = api.getToken();
    if (!window.supabase || !cfg.SUPABASE_URL || !token) return null;
    if (sb && sbToken === token) return sb;
    if (sb) { try { sb.removeAllChannels(); } catch (e) { /* ignore */ } }
    rooms.clear();
    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "loka-call" } });
    sb.realtime.setAuth(token); sbToken = token;
    return sb;
  }
  function join(chatId) {
    const c = client(); if (!c) return null;
    if (rooms.has(chatId)) return rooms.get(chatId);
    const ch = c.channel("call:" + chatId, { config: { broadcast: { self: false } } });
    ["call:offer", "call:answer", "call:ice", "call:hangup"].forEach((ev) => ch.on("broadcast", { event: ev }, (m) => signal(chatId, ev, m.payload || {})));
    const room = { ch };
    room.ready = new Promise((ok) => ch.subscribe((s) => { if (s === "SUBSCRIBED") ok(); }));
    rooms.set(chatId, room);
    return room;
  }
  function syncRooms() {
    if (!S.user) {
      if (call) finish(false);
      if (sb) { try { sb.removeAllChannels(); } catch (e) { /* ignore */ } sb = null; sbToken = ""; rooms.clear(); }
      return;
    }
    client();
    (S.chats || []).filter((c) => c.type === "direct" && !c.is_request).slice(0, 60).forEach((c) => join(c.id));
  }
  setInterval(syncRooms, 4000);
  const send = (chatId, event, payload) => {
    const room = join(chatId); if (!room) return;
    room.ready.then(() => room.ch.send({ type: "broadcast", event, payload: { ...payload, from: S.user.id, dev: ME_DEV } }));
  };

  function callUi(chat, video) {
    const o = chat.members.find((u) => u.id !== S.user.id) || {};
    const el = document.createElement("div");
    el.className = "v22-call" + (video ? "" : " audio"); el.dataset.noswipe = "";
    const b = (k, ic, label, cls) => `<button type="button" data-c="${k}" class="${cls || ""}"><span>${ic}</span>${label}</button>`;
    el.innerHTML = `<video class="v22-remote" autoplay playsinline></video><video class="v22-local" autoplay playsinline muted></video>
      <div class="v22-who">${avatar(o, "xl")}<b>${esc(o.display_name || o.username || "")}</b><small data-status></small></div>
      <div class="v22-ctl">${b("accept", "📞", "Accept", "yes")}${b("mute", "🎙️", "Mute")}${b("cam", "📹", "Camera")}${b("speaker", "🔊", "Speaker")}${b("end", "✖", "End", "end")}</div>`;
    document.body.appendChild(el);
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const btn = e.target.closest("[data-c]"); if (!btn || !call) return;
      const k = btn.dataset.c;
      if (k === "end") finish(true);
      else if (k === "accept") accept();
      else if (k === "mute" || k === "cam") {
        const tracks = call.stream ? (k === "mute" ? call.stream.getAudioTracks() : call.stream.getVideoTracks()) : [];
        const off = btn.classList.toggle("on");
        tracks.forEach((t) => { t.enabled = !off; });
      } else if (k === "speaker") speaker(btn);
    });
    return el;
  }
  /** Browsers that allow it cycle the audio output; others toggle between loud and quiet. */
  async function speaker(btn) {
    const v = $(".v22-remote", call.el);
    try {
      if (v.setSinkId) {
        const outs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audiooutput");
        if (outs.length > 1) {
          call.sink = ((call.sink || 0) + 1) % outs.length;
          await v.setSinkId(outs[call.sink].deviceId);
          toast(outs[call.sink].label || "Audio output changed"); return;
        }
      }
      v.volume = btn.classList.toggle("on") ? 0.3 : 1;
    } catch (e) { toast("Couldn't change the speaker", "err"); }
  }
  const status = (text) => { if (call) $("[data-status]", call.el).textContent = text; };
  const show = (k, on) => { const b = call && $(`[data-c="${k}"]`, call.el); if (b) b.hidden = !on; };

  async function setup(mine) {
    if (!navigator.mediaDevices || !window.RTCPeerConnection) throw new Error("Calls aren't supported in this browser");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: mine.video ? { facingMode: "user" } : false });
    if (call !== mine) { stream.getTracks().forEach((t) => t.stop()); return null; }   // hung up while waiting for permission
    mine.stream = stream;
    $(".v22-local", mine.el).srcObject = stream;
    const pc = new RTCPeerConnection({ iceServers: ice() });
    mine.pc = pc;
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    pc.ontrack = (e) => { $(".v22-remote", mine.el).srcObject = e.streams[0]; };
    pc.onicecandidate = (e) => { if (e.candidate) send(mine.chatId, "call:ice", { id: mine.id, candidate: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      if (call !== mine) return;
      if (pc.connectionState === "connected") {
        clearTimeout(mine.timeout); mine.el.classList.add("live");
        if (!mine.timer) { const t0 = Date.now(); mine.timer = setInterval(() => status(App.dur((Date.now() - t0) / 1000)), 1000); }
      } else if (pc.connectionState === "failed") { toast("The call couldn't connect on this network", "err"); finish(true); }
    };
    return pc;
  }
  const addIce = (c) => { call.pc.addIceCandidate(c).catch(() => {}); };
  const flush = () => { call.queue.splice(0).forEach((q) => { if (q.dev === call.peerDev) addIce(q.candidate); }); };

  async function start(chat, video) {
    if (call) return;
    if (!join(chat.id)) { toast("Calls need a live connection", "err"); return; }
    const mine = (call = { id: crypto.randomUUID(), chatId: chat.id, video, queue: [], el: callUi(chat, video), out: true });
    show("accept", false); show("cam", video); status("Calling...");
    try {
      const pc = await setup(mine); if (!pc) return;
      await pc.setLocalDescription(await pc.createOffer());
      const ring = () => send(mine.chatId, "call:offer", { id: mine.id, video, sdp: pc.localDescription.sdp });
      ring(); mine.ring = setInterval(ring, 3000);
      mine.timeout = setTimeout(() => { if (call === mine) { toast("No answer"); finish(true); } }, 45000);
    } catch (e) { fail(e, "Couldn't start the call"); finish(true); }
  }
  async function accept() {
    const mine = call; if (!mine || mine.out || mine.accepting) return;
    mine.accepting = true; show("accept", false); show("mute", true); show("speaker", true); show("cam", mine.video);
    mine.el.classList.remove("ringing"); status("Connecting...");
    try {
      const pc = await setup(mine); if (!pc) return;
      await pc.setRemoteDescription({ type: "offer", sdp: mine.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      mine.remoteSet = true; flush();
      send(mine.chatId, "call:answer", { id: mine.id, to: mine.peerDev, sdp: pc.localDescription.sdp });
      clearTimeout(mine.timeout);
      mine.timeout = setTimeout(() => { if (call === mine && !mine.el.classList.contains("live")) { toast("The call couldn't connect", "err"); finish(true); } }, 30000);
    } catch (e) { fail(e, "Couldn't answer the call"); finish(true); }
  }
  function finish(tell) {
    const c = call; if (!c) return;
    call = null; ended.add(c.id);
    clearInterval(c.ring); clearInterval(c.timer); clearTimeout(c.timeout);
    if (tell && S.user) send(c.chatId, "call:hangup", { id: c.id });
    if (c.stream) c.stream.getTracks().forEach((t) => t.stop());
    if (c.pc) c.pc.close();
    c.el.remove();
  }
  async function signal(chatId, ev, p) {
    if (!S.user || p.dev === ME_DEV || !p.id) return;
    const chat = S.chats.find((c) => c.id === chatId);
    if (!chat || !chat.members.some((u) => u.id === p.from)) return;
    const own = p.from === S.user.id, same = call && call.id === p.id;
    if (ev === "call:offer") {
      if (own || same || ended.has(p.id) || typeof p.sdp !== "string") return;
      let muted = false; try { muted = !!localStorage.getItem("loka_mute:" + chatId); } catch (e) { /* ignore */ }
      if (muted || call) return;   // muted / restricted chats and second calls don't ring
      call = { id: p.id, chatId, video: !!p.video, sdp: p.sdp, peerDev: p.dev, queue: [], el: callUi(chat, !!p.video), out: false };
      call.el.classList.add("ringing");
      status(p.video ? "Incoming video call" : "Incoming voice call");
      show("mute", false); show("cam", false); show("speaker", false);
      call.timeout = setTimeout(() => finish(false), 45000);
      try { if (navigator.vibrate) navigator.vibrate([300, 200, 300]); } catch (e) { /* ignore */ }
    } else if (!same) {
      if (ev === "call:hangup") ended.add(p.id);
    } else if (ev === "call:answer") {
      if (own) { if (!call.out && !call.accepting) finish(false); return; }   // answered on my other device
      if (!call.out || call.remoteSet || !call.pc) return;
      call.remoteSet = true; call.peerDev = p.dev;
      clearInterval(call.ring); status("Connecting...");
      try { await call.pc.setRemoteDescription({ type: "answer", sdp: p.sdp }); if (call && call.id === p.id) flush(); }
      catch (e) { fail(e, "Couldn't connect"); finish(true); }
    } else if (ev === "call:ice") {
      if (own) return;
      if (call.remoteSet && p.dev === call.peerDev) addIce(p.candidate); else call.queue.push(p);
    } else if (ev === "call:hangup") {
      if (own) { if (!call.out && !call.accepting) finish(false); return; }
      if (call.peerDev && p.dev !== call.peerDev) return;
      toast("Call ended"); finish(false);
    }
  }
  window.addEventListener("pagehide", () => finish(true));
  App.actions["v21-call"] = (el) => {
    const info = $('.conv-head [data-action="chat-info"]');
    const chat = info && S.chats.find((c) => c.id === info.dataset.id);
    if (chat && chat.type === "direct") start(chat, el.getAttribute("aria-label") === "Video call");
  };

  // ============================================================ 4c. Details drawer -> Options sheet
  const chatInfo = App.actions["chat-info"];
  App.actions["chat-info"] = function (el) {
    const r = chatInfo.apply(this, arguments);
    const drawer = $$(".drawer.info").pop(); if (!drawer) return r;
    const btn = $('[data-action="ci-options"]', drawer);
    if (btn) { btn.dataset.id = el.dataset.id; btn.innerHTML = SVG('<path d="M5 12h.01M12 12h.01M19 12h.01"/>', "v22-dots") + "Options"; }
    const old = $(".opt11", drawer); if (old) old.remove();
    const leave = $("#ci-options", drawer); if (leave) leave.hidden = false;
    return r;
  };
  App.actions["ci-options"] = (el) => {
    const chat = S.chats.find((c) => c.id === el.dataset.id); if (!chat) return;
    const o = chat.type === "direct" && chat.members.find((u) => u.id !== S.user.id);
    if (!o) { toast("Options are for one-to-one chats."); return; }
    const restricted = read("loka_restrict", []).includes(o.username);
    const m = modal(`<h3>Options</h3><div class="v22-opts">
      <button type="button" data-action="restrict" data-user="${esc(o.username)}" data-id="${esc(chat.id)}">${SVG('<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5h.01"/>')}<span>${restricted ? "Unrestrict" : "Restrict"}</span></button>
      <button type="button" data-action="block" data-user="${esc(o.username)}">${SVG('<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>')}<span>Block</span></button>
      <button type="button" data-action="report" data-type="user" data-id="${esc(o.id)}" data-label="@${esc(o.username)}">${SVG('<path d="M5 21V4h12l-2 4 2 4H5"/>')}<span>Report</span></button></div>`, { cls: "sheet11", noFocus: true });
    // close this sheet before block / report open their own dialog
    m.el.addEventListener("click", (e) => { const b = e.target.closest('[data-action="block"], [data-action="report"]'); if (b) m.close(); });
  };

  // ============================================================ 4d. centred loader for older messages
  const RING = '<svg viewBox="0 0 24 24" fill="none" stroke="#8E95A5" stroke-width="2.6" stroke-linecap="round" role="status" aria-label="Loading"><path d="M12 3a9 9 0 1 1-9 9"/></svg>';
  const get = api.get;
  api.get = async function (path) {
    const older = /\/chats\/[^/]+\/messages\?before=/.test(String(path));
    const conv = older && $("#conv"), msgs = conv && $("#msgs", conv);
    let spin = null;
    if (msgs) { spin = document.createElement("div"); spin.className = "v22-older"; spin.style.top = msgs.offsetTop + "px"; spin.innerHTML = RING; conv.appendChild(spin); }
    try { return await get.apply(this, arguments); }
    finally { if (spin) spin.remove(); }
  };

  const reset = App.resetChat;
  App.resetChat = function () { finish(true); sugg = null; suggTried = 0; showAll = false; return reset ? reset.apply(this, arguments) : undefined; };

  // ============================================================ one batched observer
  let queued = false;
  const steps = [composeIcon, suggestions, notes, composer, shareSheet, headIcons];
  const mo = new MutationObserver(() => scan());
  function scan() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      steps.forEach((fn) => { try { fn(); } catch (e) { console.warn("v22 " + fn.name, e); } });
      mo.takeRecords();
    });
  }
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] });
  scan();
})();
