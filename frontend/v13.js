/* =====================================================================
   LokaChat v13 (loaded last)
   1. Reels: Lens pill, spinning disc + two-line menu button, creator +/check
      badge, 2x hold + lock speed pill, dark monochrome settings sheet,
      clear screen.
   2. Watch: sparkle button next to •••, the grey Comments preview card flips
      to Ask, and the "Ask about this video" sheet.
   3. Full Profile page for other users (never a mini/slide popup).
   ===================================================================== */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, icon, avatar, toast, fail, modal } = App;

  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full */ } };
  const postOf = (id) => S.postCache.get(id);
  const commit = (id, name) => { write(id, Array.from(name)); };

  /** Bold white outline icon (stroke = currentColor, no emoji). */
  const VI = (d) => `<svg class="ic v13-ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const I = {
    desc: VI('<path d="M4 5h16v11H9l-4 4z"/>'),
    cast: VI('<rect x="2.5" y="4.5" width="12" height="9" rx="2"/><rect x="16" y="9" width="5.5" height="10.5" rx="2"/>'),
    clear: VI('<rect x="3" y="4" width="18" height="14" rx="2.5"/><path d="M8 21h8"/>'),
    cc: VI('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10.5 10a3 3 0 1 0 0 4.5M17 10a3 3 0 1 0 0 4.5"/>'),
    quality: VI('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M8 15v-6l3 4 3-4v6M17 9v6"/>'),
    notInter: VI('<circle cx="12" cy="12" r="9"/><path d="m6.5 6.5 11 11"/>'),
    noChannel: VI('<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>'),
    report: VI('<path d="M5 21V4h12l-2 4 2 4H5"/>'),
    feedback: VI('<path d="M21 12a8 8 0 0 1-11.6 7.1L3.5 21l1.6-4.7A8 8 0 1 1 21 12z"/>'),
    bell: VI('<path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
    bellOff: VI('<path d="M8.5 4.6A6 6 0 0 1 18 9c0 3 .7 4.8 1.5 6M6 9c0 6-2.5 7.5-2.5 7.5H15"/><path d="M10 20a2 2 0 0 0 4 0M3 3l18 18"/>'),
  };
  const SPARK = `<svg class="ic v13-spark-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.4c.7 4.2 2.4 5.9 6.6 6.6-4.2.7-5.9 2.4-6.6 6.6-.7-4.2-2.4-5.9-6.6-6.6 4.2-.7 5.9-2.4 6.6-6.6z"/><path d="M19.1 14.6c.34 2 1.2 2.86 3.2 3.2-2 .34-2.86 1.2-3.2 3.2-.34-2-1.2-2.86-3.2-3.2 2-.34 2.86-1.2 3.2-3.2z"/></svg>`;

  // ============================================================ A. Reels (Feature 1)
  const MUTE_KEY = "loka_notif_mute";
  const mutedSet = () => new Set(read(MUTE_KEY, []));

  /** Repaint every creator badge (and profile badge) for a username after a follow change. */
  function paintBadges(name, on) {
    $$(`[data-action="v13-follow"][data-user="${CSS.escape(name)}"]`).forEach((b) => {
      b.classList.toggle("on", on);
      b.innerHTML = on ? icon("check") : "+";
      b.setAttribute("aria-label", on ? "Following" : "Follow");
    });
  }

  /** Mute / Unfollow sheet (shared by the reel badge and the profile notify pill). */
  function followOptionsSheet(name) {
    const isMuted = mutedSet().has(name);
    const m = modal(`<div class="v13-sheet">
      <button type="button" class="v13-srow" data-v="mute">${isMuted ? I.bell : I.bellOff}<span class="grow">${isMuted ? "Turn on notifications" : "Mute"}</span></button>
      <button type="button" class="v13-srow danger" data-v="unfollow">${I.notInter}<span class="grow">Unfollow</span></button>
    </div>`, { cls: "sheet11", noFocus: true });
    m.el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-v]"); if (!b) return;
      e.stopPropagation(); m.close();
      if (b.dataset.v === "mute") {
        const set = mutedSet(); isMuted ? set.delete(name) : set.add(name); commit(MUTE_KEY, set);
        toast(isMuted ? "Notifications on for @" + name : "Muted @" + name);
      } else {
        S.following.delete(name); paintBadges(name, false);
        api.post("/users/follow", { username: name, follow: false })
          .then(() => { App.cacheDrop("profile:", "feed:following", "stories", "notes"); toast("Unfollowed @" + name); })
          .catch((e) => { S.following.add(name); paintBadges(name, true); fail(e, "Couldn't unfollow"); });
      }
    });
  }

  App.actions["v13-follow"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const name = el.dataset.user;
    if (el.classList.contains("on")) { followOptionsSheet(name); return; }
    S.following.add(name); paintBadges(name, true);
    api.post("/users/follow", { username: name, follow: true })
      .then(() => { App.cacheDrop("profile:", "feed:following", "stories", "notes"); toast("Following @" + name); })
      .catch((e) => { S.following.delete(name); paintBadges(name, false); fail(e, "Couldn't follow"); });
  };
  App.actions["v13-notify"] = (el, ev) => { if (ev) ev.stopPropagation(); followOptionsSheet(el.dataset.user); };

  // ---------- Lens: capture the frame, visual search + frame analysis ----------
  function grabFrame(v) {
    try {
      const w = v.videoWidth, h = v.videoHeight;
      if (!w || !h) return null;
      const scale = Math.min(1, 720 / Math.max(w, h));
      const c = document.createElement("canvas");
      c.width = Math.round(w * scale); c.height = Math.round(h * scale);
      c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.72);
    } catch (e) { return null; }   // cross-origin tainted canvas - fall back cleanly
  }

  /** v14: playback video has no CORS mode (its canvas is tainted), so read the paused frame from a second CORS copy. */
  function corsFrame(v) {
    const src = v.currentSrc || v.src, at = v.currentTime || 0.01;
    if (!src) return Promise.resolve(null);
    return new Promise((resolve) => {
      const x = document.createElement("video");
      let done = false;
      const finish = (out) => {
        if (done) return;
        done = true; clearTimeout(timer); x.removeAttribute("src"); x.load(); resolve(out);
      };
      const timer = setTimeout(() => finish(null), 8000);
      x.crossOrigin = "anonymous"; x.muted = true; x.playsInline = true; x.preload = "auto";
      x.addEventListener("loadedmetadata", () => { x.currentTime = at; });
      x.addEventListener("seeked", () => finish(grabFrame(x)));
      x.addEventListener("error", () => finish(null));
      x.src = src.startsWith("blob:") ? src : src + (src.includes("?") ? "&" : "?") + "lens=1";   // skip the cached non-CORS copy
    });
  }

  /** data: URL -> File (synchronous, so the tap still counts as a user gesture for sharing). */
  function frameFile(dataUrl) {
    const bin = atob(dataUrl.split(",")[1]), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], "lokachat-frame.jpg", { type: "image/jpeg" });
  }

  /** v16: one tap goes straight to Google Lens. Lens needs a URL, so the frame is uploaded briefly to the viewer's own folder. */
  let lensBusy = false;
  App.actions["v13-lens"] = async (el, ev) => {
    if (ev) ev.stopPropagation();
    if (lensBusy) return;
    lensBusy = true;
    const p = postOf(el.dataset.id) || {};
    const sec = el.closest ? el.closest(".reel") : null;
    const v = sec ? $("video", sec) : null;
    const direct = v ? grabFrame(v) : null;
    const capture = direct ? Promise.resolve(direct) : v ? corsFrame(v) : Promise.resolve(null);   // starts while the page is visible
    const tab = window.open("", "_blank");                    // opened inside the tap so it isn't popup-blocked
    if (tab) { try { tab.opener = null; tab.document.write('<title>Lens</title><body style="background:#000;color:#fff;font-family:sans-serif">Opening Google Lens...'); } catch (e) { /* ignore */ } }
    try {
      const frame = await capture;
      let url = "";
      if (frame) {
        const path = `${S.user.id}/lens-${crypto.randomUUID()}/frame.jpg`;
        try {
          await api.upload(path, frameFile(frame));
          url = api.publicUrl(path);
          setTimeout(() => api.removeFiles([path]), 120000);
        } catch (e) { url = ""; }
      }
      if (!url) {
        url = p.poster_url || p.thumb_url || "";
        if (url) toast("Couldn't read the frame, searching the cover image");
      }
      if (!url) { if (tab) tab.close(); toast("No image is available to search", "err"); return; }
      const target = "https://lens.google.com/uploadbyurl?url=" + encodeURIComponent(url);
      if (tab) tab.location.replace(target); else window.location.assign(target);
    } finally { lensBusy = false; }
  };

  // ---------- v16: double-tap on a reel -> like + dual-colour heart at the tap point ----------
  let heartSeq = 0;
  const likeDbl0 = App.dbl["like-post"];
  App.dbl["like-post"] = (el, pt) => {
    if (!el.classList.contains("reel-stage")) return likeDbl0(el, pt);
    if (App.cancelReelTap) App.cancelReelTap(el);
    const r = el.getBoundingClientRect(), gid = "v16hg" + ++heartSeq;
    const h = document.createElement("div");
    h.className = "v16-heart";
    h.style.left = (pt ? pt.x - r.left : r.width / 2) + "px";
    h.style.top = (pt ? pt.y - r.top : r.height / 2) + "px";
    h.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#38BDF8"/><stop offset="1" stop-color="#FF3B6B"/></linearGradient></defs><path fill="url(#${gid})" d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>`;
    el.appendChild(h);
    setTimeout(() => h.remove(), 950);
    App.toggleLike(el.dataset.id, "on");
  };

  // v14: Lens shows only while paused, and the right stack stays clear of the bottom nav
  function fitReels() {
    const w = $("#reels"), n = $("#bottomnav"); if (!w) return;
    const r = w.getBoundingClientRect(), nr = n && n.getBoundingClientRect();
    const over = nr && nr.height ? Math.max(0, Math.min(r.bottom, window.innerHeight) - nr.top) : 0;
    w.style.setProperty("--v14-nav", Math.round(over) + "px");
  }
  document.addEventListener("play", (e) => {
    const st = e.target.closest && e.target.closest(".reel-stage");
    if (st) { st.classList.remove("paused"); fitReels(); }
  }, true);
  document.addEventListener("pause", (e) => {
    const st = e.target.closest && e.target.closest(".reel-stage");
    if (st) st.classList.add("paused");
  }, true);
  window.addEventListener("resize", fitReels);

  // ---------- Reel settings sheet (dark monochrome, bold outline icons) ----------
  function reelCC(id) {
    const sec = $(`.reel[data-id="${CSS.escape(id)}"]`); const v = sec && $("video", sec);
    if (!v) return;
    const tracks = Array.from(v.textTracks || []);
    if (!tracks.length) { toast("Captions not available for this reel"); return; }
    const on = tracks.some((t) => t.mode === "showing");
    tracks.forEach((t) => { t.mode = on ? "hidden" : "showing"; });
    toast(on ? "Captions off" : "Captions on");
  }
  function hideReel(id) { const sec = $(`.reel[data-id="${CSS.escape(id)}"]`); if (sec) sec.remove(); }

  function openReelSheet(id) {
    const p = postOf(id) || {};
    const author = (p.author && p.author.username) || "";
    const q = read("loka_reel_quality", "Auto");
    const rows = [
      ["desc", "Description", () => App.actions["p1-desc"]({ dataset: { id } })],
      ["cast", "Play on different device", () => toast("No other devices are available to play on")],
      ["clear", "Clear screen", () => { document.body.classList.toggle("v13-clear"); }],
      ["cc", "Captions", () => reelCC(id)],
      ["quality", "Quality", () => App.p1Menu([["Auto", "Auto", null], ["1080p", "1080p", null], ["720p", "720p", null], ["480p", "480p", null]].map(([label, val]) => [val === q ? icon("check") : "", label, () => { write("loka_reel_quality", val); toast("Quality: " + val); }])), q],
      ["notInter", "Not interested", () => { commit("loka_hidden_posts", new Set(read("loka_hidden_posts", []).concat(id))); hideReel(id); toast("You'll see fewer reels like this"); }],
      ["noChannel", author ? "Don't recommend this channel" : "Don't recommend this channel", () => { commit("loka_not_rec", new Set(read("loka_not_rec", []).concat(author))); $$(`.reel`).forEach((s) => { const rp = postOf(s.dataset.id); if (rp && rp.author && rp.author.username === author) s.remove(); }); toast("You'll see fewer reels from @" + author); }],
      ["report", "Report", () => App.actions.report({ dataset: { type: "post", id, label: p.title || "this reel" } })],
      ["feedback", "Send feedback", async () => {
        const text = (window.prompt("Your feedback about this reel (sent to moderators)") || "").trim(); if (!text) return;
        try { await api.post("/users/report", { target_type: "post", target_id: id, reason: "other", details: "[Feedback] " + text.slice(0, 900) }); toast("Feedback sent"); }
        catch (e) { fail(e, "Couldn't send feedback"); }
      }],
    ];
    const m = modal(`<div class="v13-sheet">${rows.map((r, i) => `<button type="button" class="v13-srow" data-i="${i}">${I[r[0]]}<span class="grow">${esc(r[1])}</span><small class="muted">${esc(r[3] || "")}</small></button>`).join("")}</div>`, { cls: "sheet11", noFocus: true });
    m.el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-i]"); if (!b) return;
      e.stopPropagation(); m.close(); rows[Number(b.dataset.i)][2]();
    });
  }
  App.actions["v13-reel-menu"] = (el, ev) => { if (ev) ev.stopPropagation(); openReelSheet(el.dataset.id); };

  // ---------- Reel gestures (v16): top 35% hold = 2x + slide-down lock; lower 65% or paused hold = settings ----------
  let lockV = null, hold = null;

  const resetRate = (v) => {
    try { v.playbackRate = 1; } catch (e) { /* ignore */ }
    const sec = v.closest(".reel");
    const pill = sec && $(".v13-speed", sec);
    if (pill) pill.remove();
  };
  function clearLock() {
    const v = lockV; lockV = null;
    if (v) resetRate(v);
  }
  function showSpeed(st, locked) {
    let pill = $(".v13-speed", st);
    if (!pill) { pill = document.createElement("span"); pill.className = "v13-speed"; st.appendChild(pill); }
    pill.textContent = "2x Speed >>";
    pill.classList.toggle("locked", !!locked);
  }

  let swallowUntil = 0;      // only the click that ends a hold (or releases a lock) is dropped
  function endHold() {
    const h = hold; hold = null;
    if (!h) return;
    clearTimeout(h.timer);
    if (h.fired) swallowUntil = Date.now() + 400;
    if (h.on && !h.locked) resetRate(h.v);
  }

  document.addEventListener("pointerdown", (e) => {
    swallowUntil = 0;                                // a new press is never blocked by an old hold
    if (e.target.closest && e.target.closest("button, a, input, textarea, [data-action], [data-nodbl], .reel-side, .reel-bubble, .v30-rbub-item, .v21-scrub, .v13-av")) return;
    const reel = e.target.closest && e.target.closest(".reel");
    const st = (e.target.closest && e.target.closest(".reel-stage")) || (reel && $(".reel-stage", reel));
    if (!st || (e.button && e.button !== 0)) return;
    endHold();
    const sec = st.closest(".reel"), id = sec && sec.dataset.id;
    const v = $("video", st); if (!v) return;
    if (lockV) {                                     // a tap releases locked 2x
      const same = lockV === v;
      clearLock();
      if (same) { swallowUntil = Date.now() + 600; return; }
    }
    const h = (hold = { st, v, x0: e.clientX, y0: e.clientY, on: false, locked: false, fired: false });
    h.timer = setTimeout(() => {
      if (hold !== h) return;
      h.fired = true;
      if (!v.paused && h.y0 < window.innerHeight * 0.35) { h.on = true; v.playbackRate = 2.0; showSpeed(st, false); }
      else if (id) openReelSheet(id);
    }, 350);
  }, true);

  document.addEventListener("pointermove", (e) => {
    if (!hold) return;
    if (!hold.fired) {                               // moved before the hold fired: it's a scroll or swipe
      if (Math.hypot(e.clientX - hold.x0, e.clientY - hold.y0) > 10) endHold();
      return;
    }
    if (hold.on && !hold.locked && e.clientY - hold.y0 > 45) {   // slide down while holding -> lock 2x
      hold.locked = true;
      lockV = hold.v;
      showSpeed(hold.st, true);
    }
  }, true);

  document.addEventListener("pointerup", endHold, true);
  document.addEventListener("pointercancel", endHold, true);
  // once a hold has fired the feed must not scroll, otherwise the browser cancels the pointer
  document.addEventListener("touchmove", (e) => { if (hold && hold.fired && e.cancelable) e.preventDefault(); }, { capture: true, passive: false });
  document.addEventListener("touchend", (e) => {
    if (Date.now() < swallowUntil && e.target.closest && (e.target.closest(".reel-stage") || e.target.closest(".reel"))) { e.preventDefault(); e.stopPropagation(); }
  }, { capture: true, passive: false });
  document.addEventListener("contextmenu", (e) => { if (e.target.closest && (e.target.closest(".reel-stage") || e.target.closest(".reel"))) e.preventDefault(); }, true);
  document.addEventListener("click", (e) => {
    if (Date.now() < swallowUntil) { swallowUntil = 0; e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  // release the lock when the reels feed scrolls to the next clip
  document.addEventListener("scroll", (e) => { if (lockV && e.target && e.target.id === "reels") clearLock(); }, true);

  // leaving Reels / Reels re-render resets the lock and clear-screen
  const onRouted0 = App.onRouted;
  App.onRouted = (name) => {
    if (typeof onRouted0 === "function") onRouted0(name);
    if (name !== "reels") { clearLock(); document.body.classList.remove("v13-clear"); }
    else requestAnimationFrame(fitReels);
  };

  // ============================================================ B. Watch (Feature 2)
  const layout0 = App.layoutWatch1;
  App.layoutWatch1 = function (pane, p) {
    if (layout0) layout0.apply(this, arguments);
    try {
      setupFlip(pane, p);
    } catch (e) { /* optional */ }
  };

  /** Wrap the grey Comments preview card so it can flip to the "Ask" face. */
  function setupFlip(pane, p) {
    const card = $("#w-comments", pane);
    if (!card || card.dataset.v13 || !p || !p.id) return;
    const front = $(".p1-card0", card);
    if (!front) return;
    card.dataset.v13 = "1";
    card.classList.add("v13-card");
    const flip = document.createElement("div"); flip.className = "v13-flip";
    const f = document.createElement("div"); f.className = "v13-face v13-front";
    card.insertBefore(flip, front);          // v14: insert first - `front` must still be a child of the card here
    flip.appendChild(f); f.appendChild(front);
    card.setAttribute("data-noswipe", "");
    const back = document.createElement("div"); back.className = "v13-face v13-back";
    back.innerHTML = `<div class="v13-ask-h"><span>Ask</span></div>
      <button type="button" class="v13-sum" data-action="v13-ask" data-id="${esc(p.id)}">${SPARK}<span>Summarize the video</span></button>`;
    flip.appendChild(back);
    card.insertAdjacentHTML("afterbegin", `<button type="button" class="v13-dots" aria-label="Flip card"><i class="on"></i><i></i></button>`);

    const dots = $$(".v13-dots i", card);
    const setFlipped = (on) => {
      card.classList.toggle("v13-flipped", on);
      if (dots[0]) dots[0].classList.toggle("on", !on);
      if (dots[1]) dots[1].classList.toggle("on", on);
    };
    // v15: a swipe up or down (or a tap on the dots) flips between Comments <-> Ask
    const toggleCard = () => setFlipped(!card.classList.contains("v13-flipped"));
    $(".v13-dots", card).addEventListener("click", (e) => { e.stopPropagation(); toggleCard(); });
    let x0 = null, y0 = null;
    card.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; });
    card.addEventListener("pointerup", (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
      if (Math.abs(dy) > 24 && Math.abs(dy) > Math.abs(dx)) {
        toggleCard();
        card.dataset.v13swipe = "1";
        setTimeout(() => delete card.dataset.v13swipe, 380);
      }
    });
    card.addEventListener("click", (e) => { if (card.dataset.v13swipe === "1") { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  }

  /** "Ask about this video" bottom sheet: title/description summary + a question bar. */
  App.actions["v13-ask"] = (el) => {
    const id = el.dataset.id;
    const m = App.p1Sheet({
      title: "Ask about this video",
      cls: "v13-ask-sheet",
      info: "Answers are written by Google Gemini from the video's title and description. They can be wrong.",
      html: `<div class="v13-ask-wrap"><div class="v13-ask-body"></div>
        <form class="v13-askbar" data-v13-ask>
          <input class="v13-ask-inp" name="q" placeholder="Ask a question..." autocomplete="off">
          <button type="button" class="v13-mic" data-v13-mic aria-label="Speak">${icon("mic")}</button>
          <button type="submit" class="v13-send" aria-label="Send">${icon("send")}</button>
        </form></div>`,
    });
    const body = $(".v13-ask-body", m.el);
    const load = async (q) => {
      if (q) body.insertAdjacentHTML("beforeend", `<div class="v13-q-msg">${esc(q)}</div>`);
      const out = document.createElement("div"); out.className = "v13-ai-msg"; out.textContent = "Thinking…";
      body.appendChild(out); body.scrollTop = body.scrollHeight;
      try { const r = await api.post("/ai/video-summary", { post_id: id }); out.textContent = r.summary || ""; }
      catch (e) { out.textContent = App.errText(e); }
      body.scrollTop = body.scrollHeight;
    };
    load("");
    const form = $("[data-v13-ask]", m.el);
    if (form) form.addEventListener("submit", (e) => {
      e.preventDefault();
      const q = (form.elements.q.value || "").trim(); if (!q) return;
      form.elements.q.value = ""; load(q);
    });
    const mic = $("[data-v13-mic]", m.el);
    if (mic) mic.addEventListener("click", () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { toast("Voice input isn't supported on this device"); return; }
      const rec = new SR(); rec.lang = navigator.language || "en-US"; rec.interimResults = false;
      rec.onresult = (ev) => { if (form) form.elements.q.value = ev.results[0][0].transcript; };
      rec.onerror = () => toast("Couldn't hear that", "err");
      try { rec.start(); } catch (e) { toast("Voice input isn't available", "err"); }
    });
  };

  // ============================================================ C. Full Profile page (Feature 3)
  let pState = { username: "", u: null, tab: "grid" };

  const pTile = (p) => p.type === "community"
    ? `<div class="gtile" data-action="open-post" data-id="${esc(p.id)}"><span class="c-ph">${esc((p.caption || p.title || "").slice(0, 90))}</span></div>`
    : `<div class="gtile" data-action="open-post" data-id="${esc(p.id)}">${App.postThumb(p) ? `<img src="${esc(App.postThumb(p))}" alt="" loading="lazy">` : `<span class="c-ph">${esc((p.title || p.caption || "").slice(0, 60))}</span>`}
        <span class="gk">${icon(p.type === "clip" ? "clips" : p.type === "photo" ? "image" : "play")}</span><span class="gv">${icon("eye")}${App.num(p.views)}</span></div>`;

  async function loadPGrid(box) {
    const g = $("#u-grid", box); if (!g) return;
    const tab = pState.tab, uname = pState.username;
    g.innerHTML = '<div class="spinner"></div>';
    if (tab === "saved" && !(pState.u && pState.u.is_me)) {
      g.innerHTML = `<div class="v13-psaved-empty"><p class="muted">Only @${esc(uname)} can see their saved posts.</p></div>`;
      return;
    }
    try {
      const path = tab === "saved"
        ? "/posts/feed?tab=saved&limit=40"
        : "/posts/feed?tab=user&username=" + encodeURIComponent(uname) + "&limit=40";
      const { posts } = await api.get(path);
      App.remember(posts);
      let list = posts;
      if (tab === "reels") list = posts.filter((p) => p.type === "clip" || p.format === "reel");
      else if (tab === "grid") list = posts.filter((p) => !(p.type === "clip" || p.format === "reel"));
      g.innerHTML = list.length ? `<div class="gridp">${list.map(pTile).join("")}</div>`
        : App.emptyBox(tab === "reels" ? "clips" : tab === "saved" ? "bookmark" : "image", "Nothing here yet", tab === "reels" ? "Reels show up here." : tab === "saved" ? "Saved posts show up here." : "Posts show up here.");
      const cnt = $("[data-v13-posts]", box); if (cnt) cnt.textContent = App.num(posts.length);
    } catch (e) {
      g.innerHTML = `<div class="empty"><p>${esc(App.errText(e))}</p></div>`;
    }
  }

  function renderProfile(box, u) {
    pState.u = u;
    const note = (App.cacheGet("notes") || []).find((n) => n.user && n.user.id === u.id);
    const tabs = [["grid", "Posts Grid", "image"], ["reels", "Reels", "clips"], ["saved", "Saved", "bookmark"]];
    box.innerHTML = `<div class="v13-prof-top">
        <button type="button" class="icon-btn" data-action="v13-prof-back" aria-label="Back">${icon("back")}</button>
        <div class="v13-prof-id">${u.is_private ? icon("lock", "v13-lock") : ""}<span class="ellipsis">@${esc(u.username)}</span>${icon("chevron-down")}</div>
        <button type="button" class="icon-btn" data-action="open-settings" aria-label="Options">${icon("menu")}</button>
      </div>
      <div class="v13-prof-grid">
        <div class="v13-prof-av">
          ${note ? `<span class="v13-note">${esc(note.text || (note.track && note.track.title) || "♪")}</span>` : ""}
          ${avatar(u, "xl", "new")}
          ${u.is_me ? "" : `<button type="button" class="v13-pbadge ${App.isFollowing(u) ? "on" : ""}" data-action="v13-follow" data-user="${esc(u.username)}" aria-label="${App.isFollowing(u) ? "Following" : "Follow"}">${App.isFollowing(u) ? "✓" : "+"}</button>`}
        </div>
        <div class="v13-prof-info">
          <span class="v13-prof-name">${esc(u.display_name || u.username)}</span>
          <div class="v13-prof-stats">
            <div><b data-v13-posts>0</b><span>posts</span></div>
            <div><b>${App.num(u.followers || 0)}</b><span>followers</span></div>
            <div><b>${App.num(u.following || 0)}</b><span>following</span></div>
          </div>
        </div>
      </div>
      <div class="v13-prof-bio">${u.bio ? esc(u.bio) : ""}</div>
      <div class="v13-prof-pills"><span>@${esc(u.username)}</span></div>
      <div class="v13-prof-pacts">
        ${App.followBtn(u, "btn primary")}
        ${u.can_message ? `<button type="button" class="btn" data-action="dm" data-user="${esc(u.username)}">Message</button>` : ""}
        ${App.isFollowing(u) ? `<button type="button" class="btn icon" data-action="v13-notify" data-user="${esc(u.username)}" aria-label="Notification options">${icon("bell")}${icon("chevron-down")}</button>` : ""}
        <button type="button" class="btn icon" data-action="add-contact" aria-label="Add contact">${icon("add")}</button>
      </div>
      <div class="v13-ptabs">${tabs.map(([k, l, ic]) => `<button type="button" data-tab="${k}" class="${k === pState.tab ? "on" : ""}">${icon(ic)}${l}</button>`).join("")}</div>
      <div id="u-grid"></div>`;
    $$(".v13-ptabs button", box).forEach((b) => b.addEventListener("click", () => {
      pState.tab = b.dataset.tab;
      $$(".v13-ptabs button", box).forEach((x) => x.classList.toggle("on", x === b));
      loadPGrid(box);
    }));
    if (u.locked) { $("#u-grid", box).innerHTML = `<div class="v13-psaved-empty">${icon("lock")}<p class="muted">This account is private. Follow to see their posts.</p></div>`; return; }
    loadPGrid(box);
    if (!App.cacheGet("notes")) App.loadNotes().then(() => { if (pState.u === u && box.isConnected) renderProfile(box, u); }).catch(() => {});
  }

  App.actions["v13-prof-back"] = () => { if (history.length > 1) history.back(); else App.go("/home"); };

  App.routes.u = {
    fresh: true,
    mount(pane) { pane.innerHTML = `<div class="page v13-prof-page"><div id="u-prof"><div class="spinner"></div></div></div>`; },
    async show(ctx) {
      const username = ctx.args[0];
      if (!username) { App.go("/home"); return; }
      if (username === S.user.username) { App.go("/you"); return; }
      if (pState.username !== username) pState = { username, u: null, tab: "grid" };
      const box = $("#u-prof", ctx.pane);
      await App.swr("profile:" + username,
        async () => (await api.get("/users/" + encodeURIComponent(username))),
        (u) => { if (!ctx.stale() && box) renderProfile(box, u); },
        { fresh: 20000 });
    },
    hide() {},
  };
})();
