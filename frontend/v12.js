/* =====================================================================
   LokaChat v12 (loaded last)
   A. following bell pill + sheet, instant cached chats, single-tap miniplayer + bottom-bar tracking
   B. profile type switcher + categorized settings
   C. Gemini features: Enhance with AI (create studio), AI Summary (watch), Summarize Unread (group chat)
   ===================================================================== */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, icon, toast, fail, modal } = App;
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full */ } };

  // bold monochrome icons (stroke = currentColor, no emoji)
  const SVG = (d) => `<svg class="v12-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    bell: SVG('<path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
    bellOff: SVG('<path d="M8.5 4.6A6 6 0 0 1 18 9c0 3 .7 4.8 1.5 6M6 9c0 6-2.5 7.5-2.5 7.5H15"/><path d="M10 20a2 2 0 0 0 4 0M3 3l18 18"/>'),
    chev: SVG('<path d="m6 9 6 6 6-6"/>'),
    userX: SVG('<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M17 8l5 5M22 8l-5 5"/>'),
    spark: SVG('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>'),
  };

  // ============================================================ A1: following pill + sheet
  const MUTE_KEY = "loka_notif_mute";
  const muted = () => new Set(read(MUTE_KEY, []));
  const pillHtml = (name) => (muted().has(name) ? I.bellOff : I.bell) + I.chev;
  function paintPill(b) {
    const on = b.dataset.following === "1";
    if (on) {
      const m = String(muted().has(b.dataset.user));
      if (b.dataset.v12 !== "1" || b.dataset.v12m !== m || !b.querySelector(".v12-ic")) {
        b.dataset.v12 = "1"; b.dataset.v12m = m; b.classList.add("v12-pill"); b.classList.remove("primary");
        b.setAttribute("aria-label", "Following options"); b.innerHTML = pillHtml(b.dataset.user);
      }
    } else if (b.dataset.v12 === "1") {
      delete b.dataset.v12; delete b.dataset.v12m; b.classList.remove("v12-pill"); b.removeAttribute("aria-label");
    }
  }
  const origFollow = App.actions.follow;
  App.actions.follow = (el, ev) => {
    if (el.dataset.following === "1") { if (ev) ev.stopPropagation(); followSheet(el); return undefined; }
    return origFollow(el, ev);
  };
  function followSheet(el) {
    const name = el.dataset.user, isMuted = muted().has(name);
    const m = modal(`<div class="p1-sheet v12-sheet"><h3>@${esc(name)}</h3>
      <button type="button" class="p1-row" data-v="mute"><span class="p1-ic">${isMuted ? I.bell : I.bellOff}</span><span class="grow">${isMuted ? "Turn on notifications" : "Mute notifications"}</span></button>
      <button type="button" class="p1-row" data-v="unfollow"><span class="p1-ic">${I.userX}</span><span class="grow">Unfollow</span></button></div>`, { cls: "sheet11", noFocus: true });
    m.el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-v]"); if (!b) return;
      e.stopPropagation(); m.close();
      if (b.dataset.v === "mute") {
        const set = muted(); isMuted ? set.delete(name) : set.add(name);
        write(MUTE_KEY, Array.from(set)); scan();
        toast(isMuted ? "Notifications on for @" + name : "Muted @" + name);
      } else origFollow(el, { stopPropagation() { /* none */ } });   // unfollows at once; the button reverts to Follow
    });
  }

  // ============================================================ A2: instant chats (0 ms from localStorage)
  const CK = "loka_chat_cache_v12";
  const seeded = new Set();
  let saveT = 0;
  const stored = () => { const c = read(CK, null); return c && S.user && c.uid === S.user.id ? c : null; };
  /* Cached rows stay as the server sent them (still end-to-end encrypted); decoding them on screen is local and instant. */
  function persist() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      if (!S.user) return;
      const old = stored(), out = { uid: S.user.id, chats: S.cache.chats ? S.cache.chats.data : (old && old.chats) || null, msgs: { ...((old && old.msgs) || {}) } };
      Object.keys(S.cache).filter((k) => k.startsWith("msgs:")).forEach((k) => { delete out.msgs[k.slice(5)]; out.msgs[k.slice(5)] = (S.cache[k].data || []).slice(-50); });
      Object.keys(out.msgs).slice(0, Math.max(0, Object.keys(out.msgs).length - 20)).forEach((k) => delete out.msgs[k]);
      write(CK, out);
    }, 500);
  }
  window.addEventListener("pagehide", persist);
  const swr0 = App.swr;
  App.swr = async (key, fetcher, render, opts) => {
    if (!(key === "chats" || key.startsWith("msgs:"))) return swr0(key, fetcher, render, opts);
    if (S.user && !S.cache[key] && !seeded.has(key)) {
      seeded.add(key);
      const c = stored(), data = c && (key === "chats" ? c.chats : c.msgs && c.msgs[key.slice(5)]);
      if (data) {
        S.cache[key] = { data, at: Date.now() };                     // counts as fresh, so the caller gets it immediately
        swr0(key, fetcher, () => {}, { force: true }).then((fresh) => {   // silent sync behind the scenes
          if (JSON.stringify(fresh) === JSON.stringify(data)) return;
          persist();
          if (key === "chats") { if (App.loadChats) App.loadChats().catch(() => {}); } else if (App.realtimeResync) App.realtimeResync();
        }).catch(() => {});
        return data;
      }
    }
    const r = await swr0(key, fetcher, render, opts);
    persist();
    return r;
  };
  const resetChat0 = App.resetChat;
  App.resetChat = function () { seeded.clear(); try { localStorage.removeItem(CK); } catch (e) { /* ignore */ } return resetChat0 ? resetChat0.apply(this, arguments) : undefined; };

  // ============================================================ A3: miniplayer - single tap, smooth gestures, bottom bar tracking
  const active = new Set();
  let tap = null, synth = false, tapAt = 0;
  document.addEventListener("pointerdown", (e) => {
    active.add(e.pointerId);
    const root = e.target.closest && e.target.closest(".vplayer");
    if (root && !root.classList.contains("mini") && e.pointerType !== "mouse") root.classList.add("v12-follow");   // finger-tracking without easing
    if (active.size > 1) { tap = null; return; }                            // pinch: never a tap
    if (!root || !root.classList.contains("mini") || e.target.closest("button") || root.matches(".p1-tuck-l, .p1-tuck-r") || (e.button && e.button !== 0)) { tap = null; return; }
    tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, root };
  }, true);
  const endPtr = (e) => {
    active.delete(e.pointerId);
    $$(".vplayer.v12-follow").forEach((r) => requestAnimationFrame(() => r.classList.remove("v12-follow")));
    if (e.type !== "pointerup" || !tap || e.pointerId !== tap.id) { if (e.type === "pointercancel") tap = null; return; }
    const t = tap; tap = null;
    if (Math.hypot(e.clientX - t.x, e.clientY - t.y) >= 8 || e.timeStamp - t.t > 600) { setTimeout(settleMini, 40); return; }   // >= 8px is a drag
    if (!t.root.classList.contains("mini") || t.root.classList.contains("dragging")) return;
    const ctl = $(".mini-ctl", t.root); if (!ctl) return;
    tapAt = Date.now(); synth = true;
    try { ctl.click(); } finally { synth = false; }                          // 1 tap opens the full watch screen
  };
  document.addEventListener("pointerup", endPtr, true);
  document.addEventListener("pointercancel", endPtr, true);
  document.addEventListener("click", (e) => {                               // drop the browser's own click after our tap
    if (synth || Date.now() - tapAt > 500) return;
    if (e.target.closest && e.target.closest(".vplayer")) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  const isMobile = () => window.matchMedia("(max-width: 767px)").matches;
  function navGap() {
    const nav = document.getElementById("bottomnav");
    const shown = nav && getComputedStyle(nav).display !== "none" && !document.body.classList.contains("chrome-hidden");
    return shown ? 72 : 14;
  }
  /** A miniplayer parked at a bottom corner follows the bottom nav: 72px above it, 14px when the nav slides away. */
  function settleMini() {
    if (!isMobile()) return;
    $$(".vplayer.mini").forEach((r) => {
      if (r.style.bottom !== "auto" || !r.style.top || r.classList.contains("dragging") || r.matches(".p1-tuck-l, .p1-tuck-r")) return;
      const rect = r.getBoundingClientRect();
      if (rect.top + rect.height / 2 < window.innerHeight / 2) return;       // parked at the top corner
      r.style.top = Math.round(window.innerHeight - rect.height - navGap()) + "px";
    });
  }
  new MutationObserver(settleMini).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("resize", settleMini);

  // ============================================================ C: Gemini helpers
  const quiet = () => read("loka_quiet", false) === true;
  const aiOn = () => !quiet();
  const assistOn = () => aiOn() && read("loka_ai_assist", true) !== false;
  const isPro = () => !!S.user && ["creator", "business"].includes(S.user.profile_type);
  const isBiz = () => !!S.user && S.user.profile_type === "business";

  // ---- Enhance with AI (create studio)
  const openCreate0 = App.openCreate;
  App.openCreate = function () {
    const r = openCreate0.apply(this, arguments);
    try { injectEnhance(App.topModal()); } catch (e) { /* the studio still works without it */ }
    return r;
  };
  function injectEnhance(m) {
    if (!m || !isPro() || !assistOn()) return;
    const cap = $("#f-cap", m.el); if (!cap) return;
    cap.insertAdjacentHTML("afterend", `<div class="v12-enh"><button type="button" class="btn v12-enh-btn" data-v12="enhance">Enhance with AI ✨</button><div class="v12-enh-out" hidden></div></div>`);
    const form = $("form", m.el), out = $(".v12-enh-out", m.el);
    let res = null;
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-v12]"); if (!b) return;
      const k = b.dataset.v12;
      if (k === "enhance") {
        const st = form._st || {}, title = form.elements.title ? form.elements.title.value.trim() : "", caption = form.elements.caption ? form.elements.caption.value.trim() : "";
        if (!title && !caption) { toast("Add a title or description first so AI has something to work with", "err"); return; }
        await App.busy(b, async () => {
          res = await api.post("/ai/enhance-upload", { title, caption, context: st.kind || st.tab || "video", duration: (st.info && st.info.duration) || 0 });
          out.hidden = false;
          out.innerHTML = `<div class="muted small">Tap a title to use it</div>${res.titles.map((t, i) => `<button type="button" class="v12-chip" data-v12="title" data-i="${i}">${esc(t)}</button>`).join("")}
            <div class="muted small">Description</div><div class="v12-desc">${esc(res.description)}</div><button type="button" class="btn sm" data-v12="desc">Use description</button>
            <div class="muted small">Hashtags</div><div>${res.hashtags.map((t) => `<span class="v12-tag">${esc(t)}</span>`).join("")}</div><button type="button" class="btn sm" data-v12="tags">Add hashtags</button>`;
        }).catch((er) => fail(er, "AI couldn't help"));
      } else if (res && k === "title") { if (form.elements.title) form.elements.title.value = res.titles[Number(b.dataset.i)]; toast("Title applied"); }
      else if (res && k === "desc") { form.elements.caption.value = res.description; toast("Description applied"); }
      else if (res && k === "tags") { const c = form.elements.caption; const add = res.hashtags.filter((t) => !c.value.includes(t)).join(" "); if (add) c.value = (c.value.trim() + "\n\n" + add).trim(); toast("Hashtags added"); }
    });
  }

  // ---- AI Summary (watch page)
  const layout0 = App.layoutWatch1;
  App.layoutWatch1 = function (pane, p) {
    if (layout0) layout0.apply(this, arguments);
    try {
      if (!aiOn() || p.visibility !== "public" || !["video", "clip"].includes(p.type) || p.ai_summaries_allowed === false) return;
      const c = $("#w-comments", pane);
      if (c) c.insertAdjacentHTML("beforebegin", `<div class="v12-ai-row"><button type="button" class="v12-ai-pill" data-action="v12-ai-summary" data-id="${esc(p.id)}">${I.spark}<span>AI Summary</span></button></div>`);
    } catch (e) { /* optional */ }
  };
  App.actions["v12-ai-summary"] = (el) => {
    const id = el.dataset.id, cache = read("loka_ai_summ", {});
    const m = App.p1Sheet({ title: "AI Summary", html: '<div class="spinner"></div>', info: "Written by Google Gemini from the video's title and description. It can be wrong." });
    const body = $(".p1-bs-b", m.el);
    const show = (s) => { body.innerHTML = `<p class="v12-sum">${esc(s)}</p><p class="muted small">AI-generated from the title and description. May contain mistakes.</p>`; };
    if (cache[id]) { show(cache[id]); return; }
    api.post("/ai/video-summary", { post_id: id }).then((r) => {
      const c = read("loka_ai_summ", {}); c[id] = r.summary; Object.keys(c).slice(0, Math.max(0, Object.keys(c).length - 30)).forEach((k) => delete c[k]); write("loka_ai_summ", c);
      show(r.summary);
    }).catch((e) => { body.innerHTML = `<p class="muted">${esc(App.errText(e))}</p>`; });
  };

  // ---- Summarize Unread (private group chats)
  const snap = {};
  const msgs = App.routes.messages;
  if (msgs && msgs.show) {
    const show0 = msgs.show;
    msgs.show = function (ctx) {
      const id = ctx && ctx.args && ctx.args[0];
      if (id) { const n = S.unread[id] || 0; if (n > 0 || !(id in snap)) snap[id] = n; }   // chat.js zeroes the counter on open
      return show0.apply(this, arguments);
    };
  }
  function injectSum() {
    const head = $(".conv-head");
    if (!head || !aiOn() || head.nextElementSibling && head.nextElementSibling.classList.contains("v12-sum-bar")) return;
    const info = $('[data-action="chat-info"]', head); if (!info) return;
    const chat = S.chats.find((c) => c.id === info.dataset.id);
    if (!chat || chat.type !== "group") return;
    const n = snap[chat.id] || 0;
    head.insertAdjacentHTML("afterend", `<div class="v12-sum-bar"><button type="button" class="v12-ai-pill" data-action="v12-sum-chat" data-id="${esc(chat.id)}">${I.spark}<span>Summarize Unread${n ? " (" + Math.min(n, 50) + ")" : ""}</span></button></div>`);
  }
  App.actions["v12-sum-chat"] = async (el) => {
    const n = Math.min(50, snap[el.dataset.id] || 0);
    if (!n) { toast("You're all caught up. No unread messages."); return; }
    const rows = $$("#msgs .mrow:not(.mine)").slice(-n);
    const lines = rows.map((r) => ({ sender: (($(".who", r) || {}).textContent || "Member").trim().slice(0, 40), text: (($(".txt", r) || {}).textContent || "").trim().slice(0, 1500) })).filter((l) => l.text);
    if (!lines.length) { toast("The unread messages are only media, so there is nothing to summarize."); return; }
    if (!(await App.confirm("Summarize with AI?", `The ${lines.length} unread text message${lines.length > 1 ? "s" : ""} will be read on this device and sent to LokaChat's server and Google Gemini to write the summary. LokaChat does not store or log them, but they leave end-to-end encryption while the summary is made.`, "Summarize"))) return;
    const m = App.p1Sheet({ title: "Catch-up", html: '<div class="spinner"></div>', info: "Written by Google Gemini from your unread messages. Nothing is saved." });
    const body = $(".p1-bs-b", m.el);
    api.post("/ai/summarize-chat", { messages: lines }).then((r) => {
      body.innerHTML = `<ul class="v12-bullets">${String(r.summary).split("\n").map((l) => l.replace(/^\s*[-*•]\s*/, "").trim()).filter(Boolean).map((l) => `<li>${esc(l)}</li>`).join("")}</ul><p class="muted small">AI-generated. May contain mistakes.</p>`;
    }).catch((e) => { body.innerHTML = `<p class="muted">${esc(App.errText(e))}</p>`; });
  };
  /** Step 4 scaffold: not called from any screen yet. Returns a suggested reply only; nothing is sent. */
  App.ai = { businessWebhook: (kind, text, postId) => api.post("/ai/business-webhook", { kind, text, post_id: postId || null }) };

  // ============================================================ B: profile type + categorized settings
  const TYPE_LABEL = { private: "Private", creator: "Creator", business: "Business" };
  const TYPE_INFO = {
    private: "Personal use. Your posts follow your privacy setting. AI upload and business tools are off.",
    creator: "Public videos and reels, Enhance with AI at upload, AI Summaries on your videos, and analytics.",
    business: "Everything in Creator, plus Comment-to-DM rules, an AI Knowledge Base and auto-reply drafts.",
  };
  const switchText = (to) => to === "private"
    ? "Chats stay end-to-end encrypted. AI upload tools, analytics and business tools turn off. Posts you already published stay as they are."
    : "Chats stay end-to-end encrypted. Your posts are meant to be discovered and are served from the public CDN, and AI tools may process your public titles and descriptions with Google Gemini. AI never reads a chat unless a member chooses Summarize Unread.";
  const patchMe = async (changes) => { const u = await api.patch("/users/me", changes); S.user = { ...S.user, ...u }; return u; };
  const repaint = () => { const box = $("#set-page"); if (box && App.paintSettings11) App.paintSettings11(box); };
  const onOff = (v) => (v ? "On" : "Off");

  const paint0 = App.paintSettings11;
  App.paintSettings11 = function (box) {
    if (paint0) paint0.apply(this, arguments);
    const u = S.user, row = (act, ic, label, value) => `<button class="set-row" data-action="${act}">${icon(ic)}<span class="grow">${label}</span><small class="muted">${value || ""}</small>${icon("arrow-right", "chev")}</button>`;
    const sec = (t, rows) => `<div class="s11-sec v12-sec"><div class="set-sec">${t}</div>${rows}</div>`;
    const html = sec("Account Type", row("v12-ptype", "user", "Switch Profile Type (Private ↔ Creator ↔ Business)", TYPE_LABEL[u.profile_type || "private"]) + row("v12-verify", "check", "Verification / Badge Request"))
      + sec("Privacy &amp; Encryption", row("open-privacy", "lock", "Account Privacy (Lock profile / Approve followers)", u.account_privacy === "private" ? "Private" : "Public") + row("v12-keys", "key", "Encryption Keys (View security code / Backup keys)") + row("open-privacy", "share", "Story &amp; Video Sharing permissions"))
      + sec("AI Controls &amp; Data", row("v12-ai-assist", "edit", "AI Content Assistant (Auto-titles/captions on upload)", onOff(read("loka_ai_assist", true) !== false)) + row("v12-ai-sum", "eye", "Allow AI Summaries on My Videos", onOff(u.ai_summaries_allowed !== false)) + row("v12-ai-clear", "trash", "Clear AI History"))
      + sec("Creator &amp; Business Tools", row("v12-rules", "comment", "Comment-to-DM Rules") + row("v12-kb", "info", "AI Knowledge Base") + row("v12-analytics", "clock", "Analytics Dashboard"))
      + sec("Notifications &amp; Safety", row("v12-keywords", "shield", "Keyword Filters") + row("v12-quiet", "mute", "Quiet Mode / Pause AI", onOff(quiet())));
    const top = $(".s11-top", box); if (top) top.insertAdjacentHTML("afterend", html); else box.insertAdjacentHTML("afterbegin", html);
  };

  App.actions["v12-ptype"] = () => {
    const cur = S.user.profile_type || "private";
    const m = modal(`<h3>Switch profile type</h3><div class="v12-types">${Object.keys(TYPE_LABEL).map((t) => `<button type="button" class="v12-type ${t === cur ? "on" : ""}" data-t="${t}"><b>${TYPE_LABEL[t]}${t === cur ? " (current)" : ""}</b><small>${esc(TYPE_INFO[t])}</small></button>`).join("")}</div>`, { cls: "wide", noFocus: true });
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-t]"); if (!b || b.dataset.t === cur) return;
      const to = b.dataset.t; m.close();
      if (!(await App.confirm(`Switch to ${TYPE_LABEL[to]}?`, switchText(to), "Switch"))) return;
      try { await patchMe({ profile_type: to }); toast("You're now a " + TYPE_LABEL[to] + " profile"); repaint(); } catch (er) { fail(er, "Couldn't switch"); }
    });
  };
  App.actions["v12-verify"] = () => toast("Verification requests aren't open yet.");

  async function securityCode() {
    const k = read("loka_device_keys_v8", null), pk = k && k.publicKey; if (!pk) return "";
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify({ crv: pk.crv, kty: pk.kty, x: pk.x, y: pk.y }))));
    return Array.from({ length: 12 }, (_, i) => String(((bytes[i * 2] << 8) | bytes[i * 2 + 1]) % 100000).padStart(5, "0")).join(" ");
  }
  App.actions["v12-keys"] = async () => {
    let code = ""; try { code = await securityCode(); } catch (e) { /* ignore */ }
    const m = modal(`<h3>Encryption keys</h3><p class="muted small">This code identifies this device's key. Compare it with a contact in person to confirm it matches.</p>
      <div class="v12-code">${esc(code || "No device key yet. Open a chat first.")}</div>
      <p class="muted small">A key backup file lets you read your chats on a new browser. Anyone who has the file can read your chats, so keep it private.</p>
      <div class="modal-actions"><button class="btn" data-v="restore">Restore from file</button><button class="btn primary" data-v="backup">Back up keys</button></div><input type="file" accept="application/json" hidden data-v="file">`, { cls: "wide", noFocus: true });
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("button[data-v]"); if (!b) return;
      if (b.dataset.v === "backup") {
        const k = read("loka_device_keys_v8", null); if (!k) { toast("No device key to back up yet", "err"); return; }
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify({ kind: "lokachat-device-keys", v: 1, keys: k })], { type: "application/json" }));
        a.download = "lokachat-keys-backup.json"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      } else if (b.dataset.v === "restore") $("input[data-v=file]", m.el).click();
    });
    $("input[data-v=file]", m.el).addEventListener("change", async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (d.kind !== "lokachat-device-keys" || !d.keys || !d.keys.privateKey || !d.keys.publicKey) throw new Error("That isn't a LokaChat key backup");
        if (!(await App.confirm("Restore keys?", "This replaces this device's chat key and reloads the app.", "Restore", true))) return;
        localStorage.setItem("loka_device_keys_v8", JSON.stringify(d.keys)); location.reload();
      } catch (er) { fail(er, "Couldn't restore"); }
    });
  };

  App.actions["v12-ai-assist"] = () => { const on = read("loka_ai_assist", true) === false; write("loka_ai_assist", on); toast("AI Content Assistant " + onOff(on).toLowerCase()); repaint(); };
  App.actions["v12-ai-sum"] = async () => {
    const on = S.user.ai_summaries_allowed === false;
    try { await patchMe({ ai_summaries_allowed: on }); toast("AI Summaries " + onOff(on).toLowerCase() + " for your videos"); repaint(); } catch (e) { fail(e, "Couldn't save"); }
  };
  App.actions["v12-ai-clear"] = async () => {
    if (!(await App.confirm("Clear AI history?", "Removes AI summaries saved on this device and the summaries stored for your own videos. They are made again when someone asks.", "Clear", true))) return;
    try { localStorage.removeItem("loka_ai_summ"); await api.del("/ai/summaries"); toast("AI history cleared"); } catch (e) { fail(e, "Couldn't clear"); }
  };
  const needPro = (biz) => { if (biz ? isBiz() : isPro()) return false; toast(biz ? "Switch to a Business profile to use this." : "Switch to a Creator or Business profile to use this."); return true; };
  const textModal = (title, help, field, max, note) => {
    const m = modal(`<h3>${title}</h3><p class="muted small">${help}</p><textarea class="v12-ta" maxlength="${max}" rows="6">${esc(S.user[field] || "")}</textarea>${note || ""}<div class="modal-actions"><button class="btn" data-action="close-modal">Cancel</button><button class="btn primary" data-v="save">Save</button></div>`, { cls: "wide", noFocus: true });
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-v=save]"); if (!b) return;
      await App.busy(b, async () => { await patchMe({ [field]: $(".v12-ta", m.el).value.trim() }); toast("Saved"); m.close(); }).catch((er) => fail(er, "Couldn't save"));
    });
    return m;
  };
  App.actions["v12-rules"] = () => {
    if (needPro(true)) return;
    const m = textModal("Comment-to-DM rules", "Tell AI how to answer comments and messages (tone, what to offer, what to skip).", "ai_comment_rules", 1000,
      `<div class="sw-row"><div><b>Auto-reply drafts</b><small>Lets AI draft replies. Nothing is sent automatically in this version.</small></div><label class="switch"><input type="checkbox" data-v="auto" ${S.user.ai_auto_reply ? "checked" : ""}><i></i></label></div>`);
    $("[data-v=auto]", m.el).addEventListener("change", (e) => { patchMe({ ai_auto_reply: e.target.checked }).catch((er) => { e.target.checked = !e.target.checked; fail(er, "Couldn't save"); }); });
  };
  App.actions["v12-kb"] = () => { if (!needPro(true)) textModal("AI Knowledge Base", "Facts AI may use to answer customers: prices, hours, policies, links. It will not invent anything outside this text.", "ai_knowledge_base", 8000); };
  App.actions["v12-keywords"] = () => textModal("Keyword filters", "Comma-separated words. AI auto-replies skip any message that contains one. (Hiding matching comments isn't built yet.)", "keyword_filters", 1000);
  App.actions["v12-quiet"] = async () => {
    const on = !quiet(); write("loka_quiet", on);
    if (on && S.user.ai_auto_reply) { try { await patchMe({ ai_auto_reply: false }); } catch (e) { /* the device switch still applies */ } }
    toast(on ? "AI paused on this device" : "AI is back on"); repaint();
  };
  App.actions["v12-analytics"] = async () => {
    if (needPro(false)) return;
    const m = modal('<h3>Analytics</h3><div class="v12-an"><div class="spinner"></div></div>', { cls: "wide", noFocus: true });
    try {
      const [{ posts }, me] = await Promise.all([api.get("/posts/feed?tab=mine&limit=60"), api.get("/auth/me")]);
      const mine = posts.filter((p) => p.type !== "story"), views = mine.reduce((a, p) => a + (p.views || 0), 0), likes = mine.reduce((a, p) => a + (p.likes || 0), 0);
      const secs = mine.reduce((a, p) => a + (p.views || 0) * (p.duration || 0), 0);
      const hist = read("loka_followers_hist", {}), today = new Date().toISOString().slice(0, 10); hist[today] = me.followers; write("loka_followers_hist", hist);
      const first = Object.keys(hist).sort()[0], delta = me.followers - hist[first];
      const box = (v, l) => `<div class="v12-an-b"><b>${esc(String(v))}</b><span class="muted small">${l}</span></div>`;
      $(".v12-an", m.el).innerHTML = `<div class="v12-an-g">${box(App.num(views), "Views")}${box(App.num(likes), "Likes")}${box(Math.round(secs / 3600) + " h", "Est. watch time")}${box(App.num(me.followers), "Followers")}</div>
        <p class="muted small">Based on your latest ${mine.length} posts. Watch time is an estimate (views × video length), not measured playback.</p>
        <p class="muted small">Follower growth: ${first === today ? "tracking starts today on this device" : (delta >= 0 ? "+" : "") + delta + " since " + first + " (measured on this device)"}.</p>`;
    } catch (e) { $(".v12-an", m.el).innerHTML = `<p class="muted">${esc(App.errText(e))}</p>`; }
  };

  // ============================================================ shared observer (pills + summarize bar)
  let raf = 0;
  function scan() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { $$('[data-action="follow"]').forEach(paintPill); try { injectSum(); } catch (e) { /* ignore */ } });
  }
  new MutationObserver(scan).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-following"] });
  scan();
})();
