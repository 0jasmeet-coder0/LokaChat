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
    cut.type = "button"; cut.className = "v22-cut"; cut.innerHTML = SVG('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>'); cut.hidden = !canClip;
    cut.setAttribute("aria-label", "Trim to 30 seconds");
    now.insertBefore(cut, $("[data-ok]", now));
    const pauseButton = () => {
      const cv = $(".cv", now);
      let b = $(".v22-pp", cv);
      if (!b) { b = document.createElement("button"); b.type = "button"; b.className = "v22-pp"; cv.appendChild(b); }
      b.innerHTML = SVG(paused ? '<path d="m8 5 11 7-11 7z"/>' : '<path d="M9 5v14M15 5v14"/>');
      b.setAttribute("aria-label", paused ? "Play" : "Pause");
    };
    m.el.addEventListener("click", (e) => {     // runs after v21's own handler
      if (e.target.closest(".v22-cut")) { open = !open; wave.hidden = !open; return; }
      if (e.target.closest(".v22-pp")) {
        paused = !paused;
        if (paused) App.stopClip(); else if (App.lastClip || lastClip) App.playClip(App.lastClip || lastClip);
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
    status.type = "button"; status.innerHTML = "<span>" + SVG('<circle cx="12" cy="12" r="9"/>') + "</span>WhatsApp Status";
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
    if (!info) return;
    const open = S.chats.find((c) => c.id === info.dataset.id);
    if (open && open.type === "channel") {
      const head = info.closest(".conv-head");
      $$(".v21-call, .v26-gcall", head).forEach((b) => b.remove());
      return;
    }
    if (open && open.type === "group") {   // v25.6: groups get the audio call button; channels do not
      const head = info.closest(".conv-head");
      $$(".v21-call:not(.v26-gcall)", head).forEach((b) => b.remove());
      if (!$(".v26-gcall", head)) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "icon-btn v21-call v26-gcall"; b.dataset.action = "v26-gcall"; b.setAttribute("aria-label", "Audio call");
        b.innerHTML = SVG(PHONE);
        info.before(b);
      }
      return;
    }
    if (info.closest(".v22-actions")) return;
    const calls = $$(".conv-head .v21-call");
    if (!calls.length) return;
    const wrap = document.createElement("div");
    wrap.className = "v22-actions";
    info.before(wrap);
    const chat = S.chats.find((c) => c.id === info.dataset.id);
    calls.forEach((b) => { if (chat && chat.type === "direct" && b.getAttribute("aria-label") !== "Video call") wrap.appendChild(b); else b.remove(); });   // v25: audio call only
    wrap.appendChild(info);
  }

  // ============================================================ 4b. WebRTC calls over Supabase Realtime broadcast
  // One channel per direct chat. The conversation id is random and only known to its members.
  const ME_DEV = crypto.randomUUID();
  const rooms = new Map();   // chat id -> { ch, ready }
  let sb = null, sbToken = "", call = null;
  const ended = new Set();   // call ids already finished or declined
  const PHONE = '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>';
  const MIC = '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>';
  const LOUD = '<path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>';
  const CAM = '<rect x="3" y="6" width="12" height="12" rx="3"/><path d="m15 10 6-3v10l-6-3"/>';
  const PERSON = '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>';
  const groups = new Map(), live = new Map();   // v25.6: group call rooms, and chats with a call in progress
  let gcall = null;
  const GEAR = '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>';

  // v25.7: synthesized WebAudio 440Hz+480Hz ringing tone
  let ringCtx = null, ringTick = 0;
  function stopRingtone() {
    clearInterval(ringTick); ringTick = 0;
    if (ringCtx) { try { ringCtx.close(); } catch (e) {} ringCtx = null; }
  }
  function startRingtone() {
    stopRingtone();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ringCtx = new AC();
      const burst = () => {
        if (!ringCtx || ringCtx.state === "closed") return;
        const now = ringCtx.currentTime;
        const g = ringCtx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.exponentialRampToValueAtTime(0.08, now + 0.04);
        g.gain.setValueAtTime(0.08, now + 1.1);
        g.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
        g.connect(ringCtx.destination);
        [440, 480].forEach((f) => {
          const o = ringCtx.createOscillator();
          o.type = "sine"; o.frequency.value = f; o.connect(g);
          o.start(now); o.stop(now + 1.28);
        });
      };
      burst();
      ringTick = setInterval(burst, 2800);
    } catch (e) { stopRingtone(); }
  }

  // v25.7: inline chat cards for Missed Audio/Video Calls & Call Duration
  function logCallCard(chatId, video, durSec, missed, mine) {
    if (!chatId) return;
    const key = "loka_callcards:" + chatId;
    const list = read(key, []);
    list.push({ id: crypto.randomUUID(), video: !!video, dur: durSec || 0, missed: !!missed, mine: !!mine, ts: new Date().toISOString() });
    write(key, list.slice(-20));
    paintCallCards();
  }
  function paintCallCards() {
    const info = $('.conv-head [data-action="chat-info"]'), msgs = $("#msgs");
    if (!info || !msgs) return;
    const cid = info.dataset.id, list = read("loka_callcards:" + cid, []);
    list.forEach((c) => {
      if ($(`[data-callcard="${c.id}"]`, msgs)) return;
      // v32: a normal chat bubble on the caller's side (right) or the receiver's side (left)
      const d = document.createElement("div");
      d.className = "mrow v31-call-row" + (c.mine ? " mine" : "");
      d.dataset.callcard = c.id; d.dataset.v31Call = "row";
      const noun = c.video ? "Video call" : "Audio call";
      const title = c.mine ? noun : c.missed ? (c.video ? "Missed video call" : "Missed call") : noun;
      const sub = c.mine ? (c.missed ? "No answer" : (c.dur ? App.dur(c.dur) : "Tap to call back")) : "Tap to call back";
      let when = ""; try { when = new Date(c.ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); } catch (e) { /* no time */ }
      d.innerHTML = `<button type="button" class="v31-callb${c.missed && !c.mine ? " missed" : ""}" data-v31-callback="${c.video ? "video" : "voice"}" aria-label="${esc(title)}. Call back">`
        + `<span class="v31-call-ic">${SVG(c.video ? CAM : PHONE)}</span><span class="v31-call-tx"><b>${esc(title)}</b><small>${esc(sub)}</small></span>`
        + `${when ? `<time class="v31-call-ts">${esc(when)}</time>` : ""}</button>`;
      msgs.appendChild(d);
    });
  }

  // v25.7: audio/video settings sheet (.modal.sheet11, no X button)
  async function openCallSettings(active) {
    let devs = [];
    try { devs = await navigator.mediaDevices.enumerateDevices(); } catch (e) {}
    const mics = devs.filter((d) => d.kind === "audioinput");
    const spks = devs.filter((d) => d.kind === "audiooutput");
    const cams = devs.filter((d) => d.kind === "videoinput");
    const opts = (arr, def) => arr.length ? arr.map((d, i) => `<option value="${esc(d.deviceId)}">${esc(d.label || `${def} ${i + 1}`)}</option>`).join("") : `<option value="">Default ${def}</option>`;
    const m = modal(`<div class="v257-set-list"><h3>Call Settings</h3>
      <label>Microphone<select data-dev="mic">${opts(mics, "Microphone")}</select></label>
      <label>Speaker<select data-dev="spk">${opts(spks, "Speaker")}</select></label>
      <label>Camera<select data-dev="cam">${opts(cams, "Camera")}</select></label>
    </div>`, { cls: "sheet11", noFocus: true });
    m.el.addEventListener("change", async (e) => {
      const sel = e.target.closest("select"); if (!sel || !active) return;
      if (sel.dataset.dev === "spk" && sel.value) {
        active.sink = sel.value;
        $$("audio", active.el).forEach((a) => { if (a.setSinkId) a.setSinkId(sel.value).catch(() => {}); });
      }
    });
  }
  const ice = () => (window.LOKA_CONFIG || {}).ICE_SERVERS || [{ urls: "stun:stun.l.google.com:19302" }];
  function client() {
    const cfg = window.LOKA_CONFIG || {}, token = api.getToken();
    if (!window.supabase || !cfg.SUPABASE_URL || !token) return null;
    if (sb && sbToken === token) return sb;
    if (sb) { try { sb.removeAllChannels(); } catch (e) { /* ignore */ } }
    rooms.clear(); groups.clear();
    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "loka-call" } });
    sb.realtime.setAuth(token); sbToken = token;
    return sb;
  }
  function join(chatId) {
    const c = client(); if (!c) return null;
    if (rooms.has(chatId)) return rooms.get(chatId);
    const ch = c.channel("call:" + chatId, { config: { broadcast: { self: false } } });
    ["call:offer", "call:answer", "call:ice", "call:hangup", "call:cam"].forEach((ev) => ch.on("broadcast", { event: ev }, (m) => signal(chatId, ev, m.payload || {})));
    const room = { ch };
    room.ready = new Promise((ok) => ch.subscribe((s) => { if (s === "SUBSCRIBED") ok(); }));
    rooms.set(chatId, room);
    return room;
  }
  function syncRooms() {
    if (!S.user) {
      if (call) finish(false);
      if (gcall) leaveGroup();
      live.clear();
      if (sb) { try { sb.removeAllChannels(); } catch (e) { /* ignore */ } sb = null; sbToken = ""; rooms.clear(); groups.clear(); }
      return;
    }
    client();
    (S.chats || []).filter((c) => c.type === "direct" && !c.is_request).slice(0, 60).forEach((c) => join(c.id));
    (S.chats || []).filter((c) => c.type !== "direct" && !c.is_request).slice(0, 30).forEach((c) => gjoin(c.id));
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
    const b = (k, d, label, cls) => `<button type="button" data-c="${k}" class="${cls || ""}" aria-label="${label}"><span>${SVG(d)}</span></button>`;
    const PHONE = '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>';
    el.innerHTML = `<video class="v22-remote" autoplay playsinline muted></video><audio class="v25-aud" autoplay></audio><video class="v22-local" autoplay playsinline muted></video>
      <div class="v22-who">${avatar(o, "xl")}<b>${esc(o.display_name || o.username || "")}</b><small data-status></small></div>
      <div class="v22-ctl">${b("accept", PHONE, "Accept", "yes")}${b("mute", '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', "Mute")}${b("speaker", '<path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>', "Speaker")}${b("cam", '<rect x="3" y="6" width="12" height="12" rx="3"/><path d="m15 10 6-3v10l-6-3"/>', "Switch to video call")}${b("end", '<path d="M6 6l12 12M18 6 6 18"/>', "End call", "end")}</div>`;
    document.body.appendChild(el);
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const btn = e.target.closest("[data-c]"); if (!btn || !call) return;
      const k = btn.dataset.c;
      if (k === "end") finish(true);
      else if (k === "accept") accept();
      else if (k === "mute") {
        const off = btn.classList.toggle("on");
        if (call.stream) call.stream.getAudioTracks().forEach((t) => { t.enabled = !off; });
      } else if (k === "cam") camera(btn);
      else if (k === "speaker") speaker(btn);
    });
    return el;
  }
  /** v25: really switch earpiece <-> loudspeaker. Returns false when the platform gives no way to do it.
   *  Order: native plugin (if the app ships one), setSinkId outputs, then Android Chrome's labelled microphones
   *  (choosing the "earpiece" or "speakerphone" input moves the output with it). */
  async function route(mine, loud) {
    const native = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AudioRoute;
    if (native) { await native.setSpeakerphone({ on: loud }); return true; }
    const devices = await navigator.mediaDevices.enumerateDevices();
    const want = loud ? /speaker/i : /earpiece|receiver|handset/i;
    const find = (kind) => devices.find((d) => d.kind === kind && want.test(d.label));
    const el = $(".v25-aud", mine.el), out = find("audiooutput");
    if (el.setSinkId && out) { await el.setSinkId(out.deviceId); return true; }
    const mic = find("audioinput"), sender = mine.pc && mine.pc.getSenders().find((s) => s.track && s.track.kind === "audio");
    if (!mic || !sender) return false;
    const fresh = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: mic.deviceId } }, video: false });
    if (call !== mine) { fresh.getTracks().forEach((t) => t.stop()); return false; }
    const next = fresh.getAudioTracks()[0], old = mine.stream.getAudioTracks()[0];
    next.enabled = old.enabled;
    await sender.replaceTrack(next);
    mine.stream.removeTrack(old); old.stop(); mine.stream.addTrack(next);
    return true;
  }
  async function speaker(btn) {
    const mine = call, loud = !btn.classList.contains("on");
    try {
      if (await route(mine, loud)) btn.classList.toggle("on", loud);
      else toast("This browser can't switch the speaker. Use your phone's audio controls.", "err");
    } catch (e) { toast("Couldn't change the speaker", "err"); }
  }
  const videoUi = () => { if (call) call.el.classList.toggle("audio", !call.camTrack && !call.peerCam); };
  async function camera(btn) {
    const mine = call; if (!mine.pc || mine.camBusy) return;
    const tx = mine.pc.getTransceivers().find((t) => t.receiver.track.kind === "video");
    if (!tx) { toast("The other side needs to update the app for video", "err"); return; }
    mine.camBusy = true;
    try {
      if (mine.camTrack) { await tx.sender.replaceTrack(null); mine.camTrack.stop(); mine.camTrack = null; }
      else {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
        if (call !== mine) { s.getTracks().forEach((t) => t.stop()); return; }
        mine.camTrack = s.getVideoTracks()[0];
        await tx.sender.replaceTrack(mine.camTrack);
        $(".v22-local", mine.el).srcObject = s;
      }
      btn.classList.toggle("on", !!mine.camTrack);
      send(mine.chatId, "call:cam", { id: mine.id, on: !!mine.camTrack });
      videoUi();
    } catch (e) { fail(e, "Couldn't use the camera"); } finally { mine.camBusy = false; }
  }
  const status = (text) => { if (call) $("[data-status]", call.el).textContent = text; };
  const show = (k, on) => { const b = call && $(`[data-c="${k}"]`, call.el); if (b) b.hidden = !on; };

  async function setup(mine) {
    if (!navigator.mediaDevices || !window.RTCPeerConnection) throw new Error("Calls aren't supported in this browser");
    try { if (navigator.audioSession) navigator.audioSession.type = "play-and-record"; } catch (e) { /* Safari only */ }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    if (call !== mine) { stream.getTracks().forEach((t) => t.stop()); return null; }   // hung up while waiting for permission
    mine.stream = stream;
    const pc = new RTCPeerConnection({ iceServers: ice() });
    mine.pc = pc;
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    pc.ontrack = (e) => { $(e.track.kind === "video" ? ".v22-remote" : ".v25-aud", mine.el).srcObject = new MediaStream([e.track]); };
    pc.onicecandidate = (e) => { if (e.candidate) send(mine.chatId, "call:ice", { id: mine.id, candidate: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      if (call !== mine) return;
      if (pc.connectionState === "connected") {
        stopRingtone();
        clearTimeout(mine.timeout); mine.el.classList.add("live");
        if (!mine.connectedAt) mine.connectedAt = Date.now();
        if (!mine.routed) { mine.routed = true; route(mine, false).catch(() => {}); }   // start on the earpiece
        if (!mine.timer) { const t0 = Date.now(); mine.timer = setInterval(() => status(App.dur((Date.now() - t0) / 1000)), 1000); }
      } else if (pc.connectionState === "failed") { toast("The call couldn't connect on this network", "err"); finish(true); }
    };
    return pc;
  }
  const addIce = (c) => { call.pc.addIceCandidate(c).catch(() => {}); };
  const flush = () => { call.queue.splice(0).forEach((q) => { if (q.dev === call.peerDev) addIce(q.candidate); }); };

  async function start(chat, video) {
    if (call || gcall) return;
    if (!join(chat.id)) { toast("Calls need a live connection", "err"); return; }
    const mine = (call = { id: crypto.randomUUID(), chatId: chat.id, video, queue: [], el: callUi(chat, video), out: true });
    show("accept", false); status("Calling..."); startRingtone();
    try {
      const pc = await setup(mine); if (!pc) return;
      pc.addTransceiver("video", { direction: "sendrecv" });   // reserved so video can start without renegotiating
      await pc.setLocalDescription(await pc.createOffer());
      const ring = () => send(mine.chatId, "call:offer", { id: mine.id, video, sdp: pc.localDescription.sdp });
      ring(); mine.ring = setInterval(ring, 3000);
      mine.timeout = setTimeout(() => { if (call === mine) { toast("No answer"); finish(true); } }, 45000);
    } catch (e) { fail(e, "Couldn't start the call"); finish(true); }
  }
  async function accept() {
    const mine = call; if (!mine || mine.out || mine.accepting) return;
    mine.accepting = true; stopRingtone(); show("accept", false); show("mute", true); show("speaker", true); show("cam", true);
    mine.el.classList.remove("ringing"); status("Connecting...");
    try {
      const pc = await setup(mine); if (!pc) return;
      await pc.setRemoteDescription({ type: "offer", sdp: mine.sdp });
      pc.getTransceivers().forEach((t) => { if (t.receiver.track.kind === "video") t.direction = "sendrecv"; });
      await pc.setLocalDescription(await pc.createAnswer());
      mine.remoteSet = true; flush();
      send(mine.chatId, "call:answer", { id: mine.id, to: mine.peerDev, sdp: pc.localDescription.sdp });
      clearTimeout(mine.timeout);
      mine.timeout = setTimeout(() => { if (call === mine && !mine.el.classList.contains("live")) { toast("The call couldn't connect", "err"); finish(true); } }, 30000);
    } catch (e) { fail(e, "Couldn't answer the call"); finish(true); }
  }
  function finish(tell) {
    const c = call; if (!c) return;
    call = null; ended.add(c.id); stopRingtone();
    clearInterval(c.ring); clearInterval(c.timer); clearTimeout(c.timeout);
    if (c.connectedAt) logCallCard(c.chatId, !!(c.video || c.camTrack || c.peerCam), Math.round((Date.now() - c.connectedAt) / 1000), false, !!c.out);
    else logCallCard(c.chatId, !!c.video, 0, true, !!c.out);
    if (tell && S.user) send(c.chatId, "call:hangup", { id: c.id });
    if (c.stream) c.stream.getTracks().forEach((t) => t.stop());
    if (c.camTrack) c.camTrack.stop();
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
      if (muted || call || gcall) return;   // muted / restricted chats and second calls don't ring
      call = { id: p.id, chatId, video: !!p.video, sdp: p.sdp, peerDev: p.dev, queue: [], el: callUi(chat, !!p.video), out: false };
      call.el.classList.add("ringing");
      status(p.video ? "Incoming video call" : "Incoming voice call");
      startRingtone();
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
    } else if (ev === "call:cam") {
      if (!own) { call.peerCam = !!p.on; videoUi(); }
    } else if (ev === "call:ice") {
      if (own) return;
      if (call.remoteSet && p.dev === call.peerDev) addIce(p.candidate); else call.queue.push(p);
    } else if (ev === "call:hangup") {
      if (own) { if (!call.out && !call.accepting) finish(false); return; }
      if (call.peerDev && p.dev !== call.peerDev) return;
      toast("Call ended"); finish(false);
    }
  }
  window.addEventListener("pagehide", () => { finish(true); leaveGroup(); });

  // ============================================================ 4b-2. group + channel calls (v25.6)
  // A small mesh: one peer connection per participant, signalled on "gcall:<chat id>". Participants announce themselves
  // every 3 s; of any two, the lower device id sends the offer, so both sides never offer at once.
  const MAX_PEERS = 7;
  const mutedChat = (id) => { try { return !!localStorage.getItem("loka_mute:" + id); } catch (e) { return false; } };
  function gjoin(chatId) {
    const c = client(); if (!c) return null;
    if (groups.has(chatId)) return groups.get(chatId);
    const ch = c.channel("gcall:" + chatId, { config: { broadcast: { self: false } } });
    ["here", "offer", "answer", "ice", "bye", "cam"].forEach((ev) => ch.on("broadcast", { event: ev }, (m) => gsignal(chatId, ev, m.payload || {}).catch((e) => console.warn("group call", e))));
    const room = { ch };
    room.ready = new Promise((ok) => ch.subscribe((s) => { if (s === "SUBSCRIBED") ok(); }));
    groups.set(chatId, room);
    return room;
  }
  function gsend(chatId, event, payload) {
    const room = S.user && gjoin(chatId); if (!room) return;
    const body = { ...payload, from: S.user.id, dev: ME_DEV, name: S.user.username };
    room.ready.then(() => room.ch.send({ type: "broadcast", event, payload: body }));
  }
  const gcount = (mine) => { $("[data-status]", mine.el).textContent = mine.peers.size ? (mine.peers.size + 1) + " in call" : "Waiting for others to join..."; };
  function drop(mine, dev) {
    const peer = mine.peers.get(dev); if (!peer) return;
    mine.peers.delete(dev); peer.pc.close(); peer.tile.remove(); gcount(mine);
  }
  const tileFor = (name) => {
    const t = document.createElement("div");
    t.className = "v26-tile";
    t.innerHTML = `<span>${SVG(PERSON)}</span><video autoplay playsinline muted></video><audio autoplay></audio><b>${esc(name)}</b>`;
    return t;
  };
  function makePeer(mine, p) {
    const pc = new RTCPeerConnection({ iceServers: ice() }), tile = tileFor(String(p.name || "Member").slice(0, 30));
    const peer = { pc, tile, queue: mine.early.get(p.dev) || [], seen: Date.now() };
    mine.early.delete(p.dev); mine.peers.set(p.dev, peer);
    $(".v26-grid", mine.el).appendChild(tile);
    if (mine.sink) { const a = $("audio", tile); if (a.setSinkId) a.setSinkId(mine.sink).catch(() => {}); }
    mine.stream.getTracks().forEach((t) => pc.addTrack(t, mine.stream));
    pc.ontrack = (e) => { $(e.track.kind, tile).srcObject = new MediaStream([e.track]); };
    pc.onicecandidate = (e) => { if (e.candidate) gsend(mine.chatId, "ice", { to: p.dev, candidate: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      if (gcall !== mine || mine.peers.get(p.dev) !== peer) return;
      if (pc.connectionState === "failed") drop(mine, p.dev);
      else if (pc.connectionState === "connected" && mine.camTrack) gsend(mine.chatId, "cam", { to: p.dev, on: true });
    };
    gcount(mine);
    return peer;
  }
  const videoSender = (pc) => { const tx = pc.getTransceivers().find((t) => t.receiver.track.kind === "video"); return tx && tx.sender; };
  const gflush = (peer) => { peer.queue.splice(0).forEach((c) => peer.pc.addIceCandidate(c).catch(() => {})); };
  async function gsignal(chatId, ev, p) {
    if (!S.user || !p.dev || p.dev === ME_DEV) return;
    const chat = S.chats.find((c) => c.id === chatId);
    // channel member lists only name the owner, so the sender check applies to groups
    if (!chat || (chat.type === "group" && !chat.members.some((u) => u.id === p.from))) return;
    const mine = gcall;
    if (!mine || mine.chatId !== chatId) { if (ev === "here") { live.set(chatId, Date.now() + 9000); pill(); } return; }
    if (!mine.stream || (p.to && p.to !== ME_DEV)) return;
    let peer = mine.peers.get(p.dev);
    if (ev === "here") {
      if (peer) { peer.seen = Date.now(); return; }
      if (ME_DEV > p.dev || mine.peers.size >= MAX_PEERS) return;
      peer = makePeer(mine, p);
      peer.pc.addTransceiver("video", { direction: "sendrecv" });
      if (mine.camTrack) await videoSender(peer.pc).replaceTrack(mine.camTrack);
      await peer.pc.setLocalDescription(await peer.pc.createOffer());
      gsend(chatId, "offer", { to: p.dev, sdp: peer.pc.localDescription.sdp });
    } else if (ev === "offer") {
      drop(mine, p.dev);
      if (mine.peers.size >= MAX_PEERS) return;
      peer = makePeer(mine, p);
      await peer.pc.setRemoteDescription({ type: "offer", sdp: p.sdp });
      peer.pc.getTransceivers().forEach((t) => { if (t.receiver.track.kind === "video") t.direction = "sendrecv"; });
      if (mine.camTrack && videoSender(peer.pc)) await videoSender(peer.pc).replaceTrack(mine.camTrack);
      await peer.pc.setLocalDescription(await peer.pc.createAnswer());
      gflush(peer);
      gsend(chatId, "answer", { to: p.dev, sdp: peer.pc.localDescription.sdp });
    } else if (ev === "answer") {
      if (peer && !peer.pc.remoteDescription) { await peer.pc.setRemoteDescription({ type: "answer", sdp: p.sdp }); gflush(peer); }
    } else if (ev === "ice") {
      if (peer && peer.pc.remoteDescription) peer.pc.addIceCandidate(p.candidate).catch(() => {});
      else if (peer) peer.queue.push(p.candidate);
      else mine.early.set(p.dev, (mine.early.get(p.dev) || []).concat(p.candidate));
    } else if (ev === "bye") drop(mine, p.dev);
    else if (ev === "cam" && peer) peer.tile.classList.toggle("cam", !!p.on);
  }
  async function gcamera(mine, btn) {
    if (!mine.stream || mine.camBusy) return;
    mine.camBusy = true;
    try {
      if (mine.camTrack) { mine.camTrack.stop(); mine.camTrack = null; }
      else {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
        if (gcall !== mine) { s.getTracks().forEach((t) => t.stop()); return; }
        mine.camTrack = s.getVideoTracks()[0];
        $(".me video", mine.el).srcObject = s;
      }
      await Promise.all(Array.from(mine.peers.values()).map((x) => { const s = videoSender(x.pc); return s && s.replaceTrack(mine.camTrack); }));
      btn.classList.toggle("on", !!mine.camTrack);
      $(".me", mine.el).classList.toggle("cam", !!mine.camTrack);
      gsend(mine.chatId, "cam", { on: !!mine.camTrack });
    } catch (e) { fail(e, "Couldn't use the camera"); } finally { mine.camBusy = false; }
  }
  async function gspeaker(mine, btn) {
    const loud = !btn.classList.contains("on");
    try {
      const native = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AudioRoute;
      if (native) await native.setSpeakerphone({ on: loud });
      else {
        const want = loud ? /speaker/i : /earpiece|receiver|handset/i;
        const out = (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === "audiooutput" && want.test(d.label));
        const audios = $$("audio", mine.el);
        if (!out || !HTMLMediaElement.prototype.setSinkId) { toast("This browser can't switch the speaker. Use your phone's audio controls.", "err"); return; }
        mine.sink = out.deviceId;
        await Promise.all(audios.map((a) => a.setSinkId(out.deviceId)));
      }
      btn.classList.toggle("on", loud);
    } catch (e) { toast("Couldn't change the speaker", "err"); }
  }
  function leaveGroup() {
    const c = gcall; if (!c) return;
    gcall = null; clearInterval(c.beat);
    gsend(c.chatId, "bye", {});
    if (c.stream) c.stream.getTracks().forEach((t) => t.stop());
    if (c.camTrack) c.camTrack.stop();
    c.peers.forEach((x) => x.pc.close());
    c.el.remove();
  }
  async function groupCall(chat, startVideo) {
    if (!chat || call || gcall) return;
    if (!navigator.mediaDevices || !window.RTCPeerConnection) { toast("Calls aren't supported in this browser", "err"); return; }
    if (!gjoin(chat.id)) { toast("Calls need a live connection", "err"); return; }
    const el = document.createElement("div");
    el.className = "v22-call v26-call"; el.dataset.noswipe = "";
    const b = (k, d, label, cls) => `<button type="button" data-c="${k}" class="${cls || ""}" aria-label="${label}"><span>${SVG(d)}</span></button>`;
    el.innerHTML = `<div class="v26-top"><b>${esc(chat.title || "Call")}</b><small data-status>Connecting...</small></div><div class="v26-grid"></div>
      <div class="v22-ctl">${b("mute", MIC, "Mute")}${b("speaker", LOUD, "Speaker")}${b("cam", CAM, "Switch to video call")}${b("settings", GEAR, "Call settings")}${b("end", '<path d="M6 6l12 12M18 6 6 18"/>', "Leave call", "end")}</div>`;
    const me = tileFor("You"); me.classList.add("me"); $("audio", me).remove(); $(".v26-grid", el).appendChild(me);
    document.body.appendChild(el);
    const mine = (gcall = { chatId: chat.id, el, peers: new Map(), early: new Map() });
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const btn = e.target.closest("[data-c]"); if (!btn || gcall !== mine) return;
      const k = btn.dataset.c;
      if (k === "end") leaveGroup();
      else if (k === "mute") { const off = btn.classList.toggle("on"); if (mine.stream) mine.stream.getAudioTracks().forEach((t) => { t.enabled = !off; }); }
      else if (k === "cam") gcamera(mine, btn);
      else if (k === "speaker") gspeaker(mine, btn);
      else if (k === "settings") openCallSettings(mine);
    });
    pill();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (gcall !== mine) { stream.getTracks().forEach((t) => t.stop()); return; }
      mine.stream = stream;
      const beat = () => {
        gsend(mine.chatId, "here", {});
        mine.peers.forEach((x, dev) => { if (Date.now() - x.seen > 15000) drop(mine, dev); });
      };
      beat(); mine.beat = setInterval(beat, 3000); gcount(mine);
      if (startVideo) {
        const camBtn = $('[data-c="cam"]', el);
        if (camBtn) gcamera(mine, camBtn);
      }
    } catch (e) { fail(e, "Couldn't start the call"); leaveGroup(); }
  }
  // members who are not in the call see a Join button while someone else is
  function pill() {
    let id = null;
    live.forEach((until, key) => { if (until < Date.now()) live.delete(key); else if (!mutedChat(key)) id = key; });
    let el = $(".v26-pill");
    const chat = id && S.user && S.chats.find((c) => c.id === id);
    if (!chat || call || gcall) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement("button");
      el.type = "button"; el.className = "v26-pill";
      el.addEventListener("click", () => groupCall(S.chats.find((c) => c.id === el.dataset.id)));
      document.body.appendChild(el);
    }
    if (el.dataset.id !== id) { el.dataset.id = id; el.innerHTML = `${SVG(PHONE)}<span>${esc(chat.title || "Ongoing call")}</span><b>Join</b>`; }
  }
  setInterval(pill, 3000);
  App.actions["v26-gcall"] = (el) => {
    const info = $('.conv-head [data-action="chat-info"]');
    const cid = (el && el.dataset && el.dataset.id) || (info && info.dataset.id);
    groupCall(cid && S.chats.find((c) => c.id === cid), false);
  };
  App.actions["v26-gvcall"] = (el) => {
    const info = $('.conv-head [data-action="chat-info"]');
    const cid = (el && el.dataset && el.dataset.id) || (info && info.dataset.id);
    groupCall(cid && S.chats.find((c) => c.id === cid), true);
  };
  App.actions["v21-call"] = (el) => {
    const info = $('.conv-head [data-action="chat-info"]');
    const cid = (el && el.dataset && el.dataset.id) || (info && info.dataset.id);
    const chat = cid && S.chats.find((c) => c.id === cid);
    if (chat && chat.type === "direct") {
      if (App.closeDrawers) App.closeDrawers();
      start(chat, false);
    }
  };

  // ============================================================ 4c. Details drawer -> Options sheet
  const chatInfo = App.actions["chat-info"];
  App.actions["chat-info"] = function (el) {
    const r = chatInfo.apply(this, arguments);
    const drawer = $$(".drawer.info").pop();
    if (!drawer || drawer.classList.contains("loka-info-drawer")) return r;
    const btn = $('[data-action="ci-options"]', drawer);
    if (btn && el && el.dataset && el.dataset.id) btn.dataset.id = el.dataset.id;
    const old = $(".opt11", drawer); if (old) old.remove();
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
  const steps = [composeIcon, suggestions, notes, composer, shareSheet, headIcons, paintCallCards];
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
