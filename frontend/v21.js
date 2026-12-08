/* LokaChat v21 (loaded last): watch/reels polish, share sheet, story editor, chat UX, notes, You/profile pages. */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, icon, avatar, toast, fail, modal } = App;
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full */ } };
  const raw = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const setRaw = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* ignore */ } };
  const isReel = (p) => !!p && (p.type === "clip" || p.format === "reel");
  const uid = () => (S.user ? S.user.id : "");
  const SVG = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c.9 5.6 4.4 9.1 10 10-5.6.9-9.1 4.4-10 10-.9-5.6-4.4-9.1-10-10 5.6-.9 9.1-4.4 10-10z"/></svg>';
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); toast("Link copied"); } catch (e) { toast("Couldn't copy the link", "err"); } };
  const nativeShare = async (title, url) => { try { if (navigator.share) await navigator.share({ title, url }); else await copy(url); } catch (e) { if (e && e.name !== "AbortError") toast("Sharing isn't available here", "err"); } };
  const profileUrl = () => location.origin + location.pathname + "#/u/" + S.user.username;

  /** Full-screen page layered above the app (below modals, so confirms still show). */
  function full(title, html, saveLabel) {
    $$(".v21-full").forEach((e) => e.remove());
    const el = document.createElement("div"); el.className = "v21-full"; el.dataset.noswipe = "";
    el.innerHTML = `<div class="v21-bar"><button type="button" data-back aria-label="Back">${icon("back")}</button><h3>${title}</h3>${saveLabel ? `<button type="button" class="save">${saveLabel}</button>` : ""}</div><div class="v21-body">${html}</div>`;
    document.body.appendChild(el);
    $("[data-back]", el).addEventListener("click", () => el.remove());
    return el;
  }
  window.addEventListener("hashchange", () => $$(".v21-full, .v21-pfp, .v21-story").forEach((e) => e.remove()));

  // ============================================================ 1. watch: sparkle, side-swipe card, 1-tap miniplayer
  function addSpark() {
    $$(".p1-actrow").forEach((row) => {
      if ($(".v13-spark, .v21-spark", row)) return;
      const card = $("[data-cprev]"), more = $('[aria-label="More"]', row);
      const id = (card && card.dataset.cprev) || (more && more.dataset.id); if (!id) return;
      const b = document.createElement("button");
      b.type = "button"; b.className = "chip-btn v21-spark"; b.dataset.action = "v13-ask"; b.dataset.id = id;
      b.setAttribute("aria-label", "Ask Gemini"); b.innerHTML = SPARK;
      row.insertBefore(b, more || null);
    });
  }
  /** Clone the card to drop v13's vertical-swipe listeners (its buttons use delegation, so they keep working). */
  function sideFlip() {
    $$(".v13-card:not([data-v21])").forEach((old) => {
      const card = old.cloneNode(true); card.dataset.v21 = "1"; old.replaceWith(card);
      let from = null, swiped = 0;
      const set = (on) => {
        card.classList.toggle("v13-flipped", on);
        $$(".v13-dots i", card).forEach((d, i) => d.classList.toggle("on", i === (on ? 1 : 0)));
      };
      card.addEventListener("pointerdown", (e) => { from = { x: e.clientX, y: e.clientY }; });
      card.addEventListener("pointerup", (e) => {
        if (!from) return;
        const dx = e.clientX - from.x, dy = e.clientY - from.y; from = null;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) { swiped = Date.now(); set(dx < 0); }
      });
      card.addEventListener("click", (e) => {
        if (Date.now() - swiped < 400) { e.stopPropagation(); e.preventDefault(); return; }
        if (e.target.closest(".v13-dots")) { e.stopPropagation(); set(!card.classList.contains("v13-flipped")); }
      }, true);
    });
  }
  let tuck = null, eatUntil = 0, synthetic = false;
  const tucked = (t) => t.closest && t.closest(".vplayer.mini.p1-tuck-l, .vplayer.mini.p1-tuck-r");
  window.addEventListener("pointerdown", (e) => {
    const root = tucked(e.target);
    tuck = root && !e.target.closest(".mini-x") ? { root, x: e.clientX, y: e.clientY } : null;
  }, true);
  window.addEventListener("pointerup", (e) => {
    if (!tuck) return;
    const t = tuck; tuck = null;
    if (Math.hypot(e.clientX - t.x, e.clientY - t.y) > 14) return;
    synthetic = true;
    try { t.root.click(); } finally { synthetic = false; }          // page1's own handler un-tucks on click
    if (!t.root.matches(".p1-tuck-l, .p1-tuck-r")) eatUntil = Date.now() + 450;
  }, true);
  window.addEventListener("click", (e) => {                          // drop the browser's follow-up click
    if (!synthetic && Date.now() < eatUntil && e.target.closest && e.target.closest(".vplayer")) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  // ============================================================ 2. reels
  const rewind = (reel) => { const v = $("video", reel); if (v) { try { v.currentTime = 0; } catch (e) { /* not loaded yet */ } } };
  const seen = new WeakMap();
  const reelIO = window.IntersectionObserver ? new IntersectionObserver((list) => list.forEach((en) => {
    const on = en.isIntersecting && en.intersectionRatio >= 0.6;
    const was = seen.get(en.target); seen.set(en.target, on);
    if (was && !on) rewind(en.target);   // v28.3: rewind on leaving only; the first callback used to restart a playing reel
  }), { threshold: [0, 0.6] }) : null;
  function wireReels() {
    $$("#reels .reel:not([data-v21])").forEach((reel) => {
      reel.dataset.v21 = "1";
      if (reelIO) reelIO.observe(reel);
      const bar = document.createElement("div");
      bar.className = "v21-scrub"; bar.dataset.noswipe = ""; bar.dataset.nodbl = ""; bar.innerHTML = "<i><b></b></i>";
      reel.appendChild(bar);
      const seek = (e) => {
        const v = $("video", reel); if (!v || !v.duration) return;
        const r = bar.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        v.currentTime = f * v.duration; $("b", bar).style.width = f * 100 + "%";
      };
      const end = (e) => { e.stopPropagation(); bar.classList.remove("drag"); };
      bar.addEventListener("pointerdown", (e) => { e.stopPropagation(); bar.classList.add("drag"); try { bar.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } seek(e); });
      bar.addEventListener("pointermove", (e) => { if (bar.classList.contains("drag")) seek(e); });
      bar.addEventListener("pointerup", end);
      bar.addEventListener("pointercancel", end);
      ["touchstart", "touchend", "click"].forEach((n) => bar.addEventListener(n, (e) => e.stopPropagation(), { passive: true }));
    });
  }
  document.addEventListener("timeupdate", (e) => {
    const v = e.target, reel = v.closest && v.closest("#reels .reel");
    const b = reel && $(".v21-scrub:not(.drag) b", reel);
    if (b && v.duration) b.style.width = (v.currentTime / v.duration) * 100 + "%";
  }, true);

  const CLAP = '<svg class="v21-clap" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M3 8.5h18M8.5 3.4l3 5M14.5 3.4l3 5"/><path d="m10 12 5 3-5 3z" fill="currentColor"/></svg>';
  const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  function badgeReels() {
    $$(".explore .ex-tile.t-clip, .v18-card.reel, .gtile[data-id], .v17-tile[data-id]").forEach((t) => {
      if (t.closest('[data-pane="home"]') || $(".v21-clap", t)) return;
      const p = S.postCache.get(t.dataset.id);
      if (!isReel(p) && !t.matches(".ex-tile.t-clip, .v18-card.reel")) return;
      const box = $(".th", t) || t;
      t.classList.add("v21-reeltile");
      if (getComputedStyle(box).position === "static") box.style.position = "relative";
      box.insertAdjacentHTML("beforeend", CLAP + (p ? `<span class="v21-eye">${EYE}${App.num(p.views || 0)}</span>` : ""));
    });
  }

  // ============================================================ 3a. share sheet
  App.actions.share = async (el, ev) => {
    if (ev) ev.stopPropagation();
    const id = el.dataset.id;
    let p = S.postCache.get(id);
    if (!p) { try { [p] = App.remember([await api.get("/posts/" + encodeURIComponent(id))]); } catch (e) { fail(e); return; } }
    const reel = isReel(p), url = location.origin + location.pathname + (reel ? "#/reels/" : "#/watch/") + id;
    const people = new Map(), picked = new Set();
    let found = null;
    const add = (u) => { if (u && u.username && u.username !== S.user.username && !people.has(u.username)) people.set(u.username, u); };
    S.chats.filter((c) => c.type === "direct").forEach((c) => add(c.members.find((u) => u.id !== S.user.id)));
    const act = (k, ic, label) => `<button type="button" data-s="${k}"><span>${ic}</span>${label}</button>`;
    const quick = (k, ic, label, end) => `<button type="button" data-s="${k}"><span>${ic}</span><span class="grow">${label}</span>${end || ""}</button>`;
    const m = modal(`<div class="v21-top"><input type="search" placeholder="Search" autocomplete="off"><button type="button" data-s="group" aria-label="New group">👥+</button></div>
      <div class="v21-grid"></div>
      <div class="v21-sendbox" hidden><input class="v21-msg" maxlength="500" placeholder="Write a message..."><button type="button" class="v21-send" data-s="send">Send</button></div>
      <div class="v21-idle"><div class="v21-acts">${act("story", "➕", "Add to story")}${act("ai", "✦", "Ask AI")}${act("wa", "WA", "WhatsApp")}${act("copy", icon("copy"), "Copy link")}${act("more", icon("share"), "Share")}</div>
      <div class="v21-quick">${quick("yours", "◎", "Your story", '<i class="v21-radio"></i>')}${quick("close", "★", "Close Friends")}${quick("message", "✉", "Message")}${quick("lists", "☰", "Custom list / Highlights")}</div></div>`, { cls: "v21-share sheet11", noFocus: true });
    const grid = $(".v21-grid", m.el), q = $(".v21-top input", m.el);
    const paint = () => {
      const list = found || Array.from(people.values());
      grid.innerHTML = list.length ? list.slice(0, 60).map((u) => `<button type="button" class="v21-p ${picked.has(u.username) ? "on" : ""}" data-u="${esc(u.username)}" aria-pressed="${picked.has(u.username)}"><span class="v21-pa">${avatar(u, "l")}</span><span class="ellipsis">${esc(u.display_name || u.username)}</span></button>`).join("") : '<p class="muted small" style="grid-column:1/-1;text-align:center">No people found.</p>';
      $(".v21-sendbox", m.el).hidden = !picked.size;
      $(".v21-idle", m.el).hidden = !!picked.size;
    };
    paint();
    api.get("/users/following").then((r) => { r.users.forEach(add); paint(); }).catch(() => {});
    q.addEventListener("input", App.debounce(async () => {
      const text = q.value.trim().toLowerCase();
      if (!text) { found = null; paint(); return; }
      const local = Array.from(people.values()).filter((u) => (u.username + " " + (u.display_name || "")).toLowerCase().includes(text));
      try { const r = await api.get("/users/search?q=" + encodeURIComponent(text)); r.users.filter((u) => !u.is_me).forEach((u) => { if (!local.some((x) => x.username === u.username)) local.push(u); }); } catch (e) { /* local matches only */ }
      if (q.value.trim().toLowerCase() === text) { found = local; paint(); }
    }, 300));
    m.el.addEventListener("click", async (e) => {
      const person = e.target.closest(".v21-p");
      if (person) {
        const name = person.dataset.u, u = (found || []).find((x) => x.username === name); add(u);
        picked.has(name) ? picked.delete(name) : picked.add(name); paint(); return;
      }
      const b = e.target.closest("[data-s]"); if (!b) return;
      const k = b.dataset.s;
      if (k === "send") {
        const note = $(".v21-msg", m.el).value.trim(); b.disabled = true;
        let sent = 0;
        for (const name of Array.from(picked)) {
          const ok = await App.sendToUser(name, { k: "share", t: (p.title || p.caption || "Post").slice(0, 90), pid: p.id, ty: p.type, fmt: p.format || (p.type === "clip" ? "reel" : "video"), th: App.postThumb(p) || "" });
          if (ok) { sent++; if (note) await App.sendToUser(name, { k: "text", t: note }); }
        }
        if (sent) { m.close(); toast("Sent to " + sent); } else b.disabled = false;
      } else if (k === "story" || k === "yours") {
        if (k === "yours") b.classList.add("on");
        m.close(); App.storyEditor({ post: p });
      } else if (k === "ai") { m.close(); if (App.actions["v13-ask"]) App.actions["v13-ask"]({ dataset: { id } }); }
      else if (k === "wa") window.open("https://wa.me/?text=" + encodeURIComponent((p.title || "Watch on LokaChat") + " " + url), "_blank", "noopener,noreferrer");
      else if (k === "copy") copy(url);
      else if (k === "more") nativeShare(p.title || "LokaChat", url);
      else if (k === "group") { m.close(); if (App.actions["new-group"]) App.actions["new-group"](b); }
      else if (k === "message") q.focus();
      else if (k === "close") toast("Close Friends isn't available yet.");
      else toast("Custom lists aren't available yet.");
    });
  };

  // ============================================================ 3b. story editor
  const BGS = [["#0B0D11", "#0B0D11"], ["#403060", "#F84878"], ["#403060", "#50C8D0"], ["#065F46", "#78F8F8"]];
  App.storyEditor = (opts) => {
    opts = opts || {};
    $$(".v21-story").forEach((x) => x.remove());
    const el = document.createElement("div"); el.className = "v21-story"; el.dataset.noswipe = "";
    const tool = (k, label) => `<button type="button" data-t="${k}">${label}</button>`;
    el.innerHTML = `<div class="v21-stage"><div class="v21-canvas"><canvas width="1080" height="1920"></canvas><div class="v21-pick"><button type="button" class="btn primary" data-t="pick">Choose photo or video</button></div></div>
      <button type="button" class="v21-x" data-t="x">✕</button>
      <div class="v21-tools">${tool("text", "Text Aa")}${tool("stk", "Stickers")}${tool("music", "Music")}${tool("mention", "Mention @")}${tool("ai", "Label AI")}${tool("bg", "Background")}${tool("mute", "Mute volume")}${tool("draw", "Draw")}${tool("save", "Save")}${tool("more", "More")}</div>
      <div class="v21-stickers" hidden>${["😀", "😍", "😂", "🔥", "🎉", "❤️", "👍", "✨", "🌙", "☀️", "🎵", "📍"].map((s) => `<button type="button" data-stk="${s}">${s}</button>`).join("")}</div></div>
      <div class="v21-sbar"><button type="button" data-t="send">Your story</button><button type="button" data-t="close">★ Close Friends</button><span class="grow"></span><button type="button" class="go" data-t="send" aria-label="Share">&gt;</button></div>
      <input type="file" accept="image/*,video/*" hidden>`;
    document.body.appendChild(el);
    const box = $(".v21-canvas", el), draw = $("canvas", el), pen = draw.getContext("2d"), input = $("input[type=file]", el);
    let file = null, media = null, video = false, bg = 0, music = null, ai = false, busy = false, stroke = false;
    const close = () => { App.stopClip(); el.remove(); };
    const setMedia = (node) => { if (media) media.remove(); media = node; box.insertBefore(node, draw); $(".v21-pick", el).hidden = true; };
    const layer = (text, cls) => {
      const n = document.createElement("div"); n.className = "v21-layer " + (cls || ""); n.textContent = text;
      n.style.left = "50%"; n.style.top = 30 + ($$(".v21-layer", box).length % 6) * 8 + "%";
      let on = false;
      n.addEventListener("pointerdown", (e) => { on = true; n.setPointerCapture(e.pointerId); e.stopPropagation(); });
      n.addEventListener("pointermove", (e) => { if (!on) return; const r = box.getBoundingClientRect(); n.style.left = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)) + "%"; n.style.top = Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100)) + "%"; });
      n.addEventListener("pointerup", () => { on = false; });
      box.appendChild(n);
    };
    const point = (e) => { const r = draw.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 1080, ((e.clientY - r.top) / r.height) * 1920]; };
    draw.addEventListener("pointerdown", (e) => { stroke = true; draw.setPointerCapture(e.pointerId); pen.strokeStyle = "#fff"; pen.lineWidth = 12; pen.lineCap = pen.lineJoin = "round"; pen.beginPath(); pen.moveTo(...point(e)); });
    draw.addEventListener("pointermove", (e) => { if (stroke) { pen.lineTo(...point(e)); pen.stroke(); } });
    draw.addEventListener("pointerup", () => { stroke = false; });
    input.addEventListener("change", () => {
      const f = input.files[0]; if (!f) return;
      if (f.size > 50 * 1024 * 1024) { toast("Files can be up to 50 MB", "err"); return; }
      file = f; video = f.type.startsWith("video/");
      const node = document.createElement(video ? "video" : "img"); node.src = URL.createObjectURL(f);
      if (video) { node.autoplay = node.loop = node.playsInline = true; node.muted = true; $$(".v21-layer", box).forEach((n) => n.remove()); pen.clearRect(0, 0, 1080, 1920); box.classList.remove("draw"); }
      setMedia(node);
    });
    if (opts.post) {
      const p = opts.post, th = App.postThumb(p);
      $(".v21-pick", el).hidden = true;
      layer("@" + ((p.author && p.author.username) || "") + " · " + (p.title || p.caption || "Post").slice(0, 28));
      if (th) { const img = new Image(); img.crossOrigin = "anonymous"; img.onload = () => setMedia(img); img.src = th; }
    }
    /** Flatten background, photo, drawing and text into one 1080x1920 JPEG. */
    const compose = () => new Promise((ok, no) => {
      const c = document.createElement("canvas"); c.width = 1080; c.height = 1920;
      const g = c.getContext("2d"), grad = g.createLinearGradient(0, 0, 1080, 1920);
      grad.addColorStop(0, BGS[bg][0]); grad.addColorStop(1, BGS[bg][1]); g.fillStyle = grad; g.fillRect(0, 0, 1080, 1920);
      if (media && media.naturalWidth) { const k = Math.min(1080 / media.naturalWidth, 1920 / media.naturalHeight), w = media.naturalWidth * k, h = media.naturalHeight * k; g.drawImage(media, (1080 - w) / 2, (1920 - h) / 2, w, h); }
      g.drawImage(draw, 0, 0);
      const scale = 1080 / box.clientWidth;
      g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff"; g.shadowColor = "#000"; g.shadowBlur = 14;
      $$(".v21-layer", box).forEach((n) => { g.font = `800 ${(n.classList.contains("stk") ? 52 : 24) * scale}px system-ui, sans-serif`; g.fillText(n.textContent, parseFloat(n.style.left) * 10.8, parseFloat(n.style.top) * 19.2); });
      c.toBlob((b) => (b ? ok(b) : no(new Error("Couldn't build the image"))), "image/jpeg", 0.9);
    });
    const hasContent = () => !!(file || media || $(".v21-layer", box));
    const send = async () => {
      if (busy) return;
      if (!hasContent()) { toast("Add a photo, video or some text first", "err"); return; }
      busy = true; toast("Sharing your story...");
      try {
        const blob = video ? file : await compose(), mime = video ? file.type : "image/jpeg";
        const ext = video ? (file.name.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) : "jpg";
        const path = `${S.user.id}/${crypto.randomUUID()}/media.${ext}`;
        await api.upload(path, blob, mime);
        const body = { type: "story", title: "", caption: "", visibility: "followers", media_path: path, mime, music: music ? JSON.stringify(music) : "", duration: video ? Math.round((media.duration || 0) * 10) / 10 : 0, size: blob.size || 0 };
        if (ai) body.is_ai_generated = true;
        await api.post("/posts/create", body);
        App.cacheDrop("stories", "mine:", "profile:");
        close(); toast("Added to your story"); App.route();
      } catch (e) { busy = false; fail(e, "Couldn't share the story"); }
    };
    el.addEventListener("click", async (e) => {
      const stk = e.target.closest("[data-stk]");
      if (stk) { layer(stk.dataset.stk, "stk"); $(".v21-stickers", el).hidden = true; return; }
      const b = e.target.closest("[data-t]"); if (!b) return;
      e.preventDefault(); e.stopPropagation();
      const k = b.dataset.t;
      if (video && ["text", "stk", "mention", "bg", "draw"].includes(k)) { toast("Text, stickers and drawing work on photo stories only."); return; }
      if (k === "x") close();
      else if (k === "pick") input.click();
      else if (k === "text") { const t = (window.prompt("Your text") || "").trim(); if (t) layer(t.slice(0, 40)); }
      else if (k === "mention") { const t = (window.prompt("Mention which @username? (shown as text)") || "").trim().replace(/^@/, ""); if (t) layer("@" + t.slice(0, 20)); }
      else if (k === "stk") $(".v21-stickers", el).hidden = !$(".v21-stickers", el).hidden;
      else if (k === "music") App.musicLibrary({ title: "Add music to your story", onPick: (t) => { music = t; b.classList.add("on"); toast("Music: " + t.title); } });
      else if (k === "ai") { ai = !ai; b.classList.toggle("on", ai); toast(ai ? "Labelled as AI-generated" : "AI label removed"); }
      else if (k === "bg") { bg = (bg + 1) % BGS.length; box.style.background = `linear-gradient(135deg,${BGS[bg][0]},${BGS[bg][1]})`; }
      else if (k === "mute") { if (video) { media.muted = !media.muted; b.classList.toggle("on", media.muted); toast("This changes the preview only."); } else toast("There's no video sound to mute."); }
      else if (k === "draw") { b.classList.toggle("on", box.classList.toggle("draw")); }
      else if (k === "save") {
        if (!hasContent()) return;
        const blob = video ? file : await compose().catch(() => null); if (!blob) return;
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = video ? file.name : "lokachat-story.jpg";
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      } else if (k === "more") { $$(".v21-layer", box).forEach((n) => n.remove()); pen.clearRect(0, 0, 1080, 1920); toast("Cleared text and drawing"); }
      else if (k === "close") toast("Close Friends isn't available yet. Nothing was shared.");
      else if (k === "send") send();
    });
    if (!opts.post) input.click();
  };
  App.actions["add-story"] = (el, ev) => { if (ev) ev.stopPropagation(); App.closeMenus(); App.closeAllModals(); App.storyEditor(); };
  const createType = App.actions["create-type"];
  App.actions["create-type"] = function (el) {
    if (el.dataset.type === "story") { App.closeMenus(); App.closeAllModals(); App.storyEditor(); return undefined; }
    return createType.apply(this, arguments);
  };

  // ============================================================ 4a. message requests screen
  App.actions["v17-requests"] = () => {
    const list = S.chats.filter((c) => c.is_request);
    const el = full("Message requests", `<button type="button" class="v21-line" data-spam><span class="grow">Spam</span><span class="muted">0</span></button>
      ${list.length ? list.map((c) => { const o = c.members.find((u) => u.id !== uid()) || {}; return `<button type="button" class="v21-line" data-action="open-chat" data-id="${esc(c.id)}">${avatar(o, "m")}<span class="grow">${esc(c.type === "direct" ? o.display_name || o.username : c.title || "Chat")}</span></button>`; }).join("") : '<p class="muted small center" style="padding:40px 0">No message requests.</p>'}`);
    $("[data-spam]", el).addEventListener("click", () => toast("No spam messages."));
  };

  // ============================================================ 4b. nicknames, date pills, header, scrolling
  const nickKey = (id) => "loka_v21_nick:" + uid() + ":" + id, sysKey = (id) => "loka_v21_sys:" + uid() + ":" + id;
  /** chat.js reads loka_nick:<chat>; keep it in step with the signed-in account's own nickname. */
  function syncNicks() {
    (S.chats || []).forEach((c) => {
      const mine = raw(nickKey(c.id)), owner = raw("loka_nick_owner:" + c.id);
      if (mine !== null) { setRaw("loka_nick:" + c.id, mine || null); setRaw("loka_nick_owner:" + c.id, uid()); }
      else if (owner && owner !== uid()) { setRaw("loka_nick:" + c.id, null); setRaw("loka_nick_owner:" + c.id, null); }
    });
  }
  const loadChats = App.loadChats;
  if (loadChats) App.loadChats = function () { syncNicks(); return loadChats.apply(this, arguments); };
  App.actions["ci-nick"] = (el) => {
    const chat = S.chats.find((c) => c.id === el.dataset.id); if (!chat) return;
    const other = chat.members.find((u) => u.id !== uid()) || {};
    const who = chat.type === "direct" ? "@" + other.username : "this chat";
    const m = modal(`<h3>Nickname for ${esc(who)}</h3><p class="muted small">Only you see it. Leave empty to remove.</p><input class="v18-sq" maxlength="40" value="${esc(raw("loka_nick:" + chat.id) || "")}"><div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="button" class="btn primary" data-ok>Save</button></div>`);
    $("[data-ok]", m.el).addEventListener("click", async () => {
      const v = $("input", m.el).value.trim().slice(0, 40);
      setRaw(nickKey(chat.id), v); syncNicks();
      const log = read(sysKey(chat.id), []);
      const target = chat.type === "direct" ? who + "'s nickname" : "the chat nickname";
      log.push({ at: new Date().toISOString(), t: v ? `You set ${target} to ${v}` : `You removed ${target}` });
      write(sysKey(chat.id), log.slice(-20));
      m.close(); App.closeDrawers();
      try { await App.refreshChats(); } catch (e) { fail(e); }
    });
  };

  const times = new Map();
  const harvest = (rows) => (rows || []).forEach((r) => { if (r && r.id && r.created_at) times.set(r.id, r.created_at); });
  const apiGet = api.get;
  api.get = async function (path) {
    const isMsgs = /\/chats\/[^/]+\/messages/.test(String(path)), older = isMsgs && String(path).includes("before=");
    let spin = null;
    if (older && $("#conv")) { spin = document.createElement("div"); spin.className = "spinner v21-older"; $("#conv").appendChild(spin); }
    try {
      const r = await apiGet.apply(this, arguments);
      if (isMsgs && r) harvest(r.messages);
      return r;
    } finally { if (spin) spin.remove(); }
  };
  const insertMessage = api.insertMessage;
  if (insertMessage) api.insertMessage = async function () { const r = await insertMessage.apply(this, arguments); harvest([(r && r.message) || r]); return r; };
  if (App.chatRealtime && App.chatRealtime.onMessage) {
    const onMsg = App.chatRealtime.onMessage;
    App.chatRealtime.onMessage = function (m) { harvest([m]); return onMsg.apply(this, arguments); };
  }
  function dayLabel(d) {
    const mid = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((mid(new Date()) - mid(d)) / 86400000);
    if (diff <= 0) return "Today";
    if (diff === 1) return "Yesterday";
    return diff < 7 ? d.toLocaleDateString("en-GB", { weekday: "long" }) : d.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  }
  const currentChat = () => { const b = $('.conv-head [data-action="chat-info"]'); return b ? b.dataset.id : ""; };
  function decorateMessages() {
    const box = $("#msgs"), id = currentChat(); if (!box || !id) return;
    harvest(App.cacheGet("msgs:" + id));
    const rows = $$(".mrow[data-mid]", box), log = read(sysKey(id), []);
    if (!rows.length) return;
    const when = (r) => times.get(r.dataset.mid) || (r.dataset.mid.startsWith("tmp-") ? new Date().toISOString() : "");
    const sig = id + rows.map((r) => r.dataset.mid + (when(r) ? 1 : 0)).join() + log.length + new Date().toDateString();
    if (box._v21 === sig && $(".v21-date", box)) return;
    box._v21 = sig;
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    $$(".v21-date, .v21-sys", box).forEach((n) => n.remove());
    const note = (cls, text) => { const n = document.createElement("div"); n.className = cls; n.textContent = text; return n; };
    let day = "", next = 0;
    // banners older than the first loaded message stay hidden until that part of the history is shown
    while (next < log.length && when(rows[0]) && new Date(log[next].at) < new Date(when(rows[0]))) next++;
    rows.forEach((r) => {
      const at = when(r); if (!at) return;
      while (next < log.length && new Date(log[next].at) <= new Date(at)) r.before(note("v21-sys", log[next++].t));
      const label = dayLabel(new Date(at));
      if (label !== day) { day = label; r.before(note("v21-date", label)); }
    });
    while (next < log.length) rows[rows.length - 1].parentNode.appendChild(note("v21-sys", log[next++].t));
    if (atBottom) box.scrollTop = box.scrollHeight;
  }
  function decorateHead() {
    const info = $('.conv-head [data-action="chat-info"]'); if (!info || info.dataset.v21) return;
    info.dataset.v21 = "1";
    info.innerHTML = SVG('<path d="M4 9h16M4 15h16"/>'); info.classList.add("v21-two");
    const chat = S.chats.find((c) => c.id === info.dataset.id);
    if (chat && chat.type === "channel") return;
    info.insertAdjacentHTML("beforebegin", `<button type="button" class="icon-btn v21-call" data-action="v21-call" aria-label="Voice call">${SVG('<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>')}</button><button type="button" class="icon-btn v21-call" data-action="v21-call" aria-label="Video call">${SVG('<rect x="2" y="6" width="14" height="12" rx="3"/><path d="m16 10 6-3v10l-6-3z"/>')}</button>`);
  }
  App.actions["v21-call"] = () => toast("Calls aren't available yet. They need a calling server.");
  function scrollButton() {
    const conv = $("#conv"); if (!conv || !$("#msgs", conv) || $(".v21-down", conv)) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "v21-down"; b.hidden = true; b.textContent = "⌄"; b.setAttribute("aria-label", "Scroll to latest");
    b.addEventListener("click", () => { const box = $("#msgs"); if (box) box.scrollTo({ top: box.scrollHeight, behavior: "smooth" }); });
    conv.appendChild(b);
  }
  document.addEventListener("scroll", (e) => {
    const t = e.target; if (!t || t.id !== "msgs") return;
    const b = $(".v21-down"); if (b) b.hidden = t.scrollHeight - t.scrollTop - t.clientHeight < 300;
  }, true);
  function composeIcon() {
    const b = $('.v17-head [data-action="new-chat"]');
    if (b && !b.dataset.v21) { b.dataset.v21 = "1"; b.innerHTML = icon("edit"); b.setAttribute("aria-label", "Compose"); }
  }

  // v25.1: chat key backup moved to v25.js ("Sync encrypted messages across devices"). The old code below is disabled.
  /*
  const KEYS = "loka_device_keys_v8", DEV = "loka_device_id_v8", LOCKED = "off";
  const mark = (v) => (v === undefined ? raw("loka_bk:" + uid()) : setRaw("loka_bk:" + uid(), v));
  const C = () => window.LokaCrypto;
  async function putBackup(me, blob) {
    const dev = await C().ensureDevice();
    await api.put("/users/me/key", { public_key: me.public_key || dev.publicKey, key_backup: blob });
  }
  function askPassword(title, help, ok, confirmField) {
    return new Promise((done) => {
      let value = null;
      const m = modal(`<h3>${title}</h3><p class="muted small">${help}</p><input class="v18-sq" type="password" data-a placeholder="Chat backup password" autocomplete="off">${confirmField ? '<input class="v18-sq" style="margin-top:8px" type="password" data-b placeholder="Repeat password" autocomplete="off">' : ""}<div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Not now</button><button type="button" class="btn primary" data-ok>${ok}</button></div>`, { onClose: () => done(value) });
      $("[data-ok]", m.el).addEventListener("click", () => {
        const a = $("[data-a]", m.el).value;
        if (confirmField && a.length < 8) { toast("Use at least 8 characters", "err"); return; }
        if (confirmField && a !== $("[data-b]", m.el).value) { toast("Passwords don't match", "err"); return; }
        if (a) { value = a; m.close(); }
      });
    });
  }
  async function createBackup() {
    const me = await api.get("/auth/me");
    await C().ensureDevice();
    const pass = await askPassword("Back up your chats", "Choose a password to open your chats on another phone or PC. LokaChat never receives it and can't reset it.", "Back up", true);
    if (!pass) { mark("skip"); return; }
    await putBackup(me, await C().backupSeal(pass, { keys: read(KEYS, null), deviceId: raw(DEV) }));
    mark("have"); toast("Chat backup saved");
  }
  async function restoreBackup(blob) {
    const pass = await askPassword("Unlock your chats", "Enter your chat backup password to read older chats here. This replaces this browser's chat key, including for other accounts saved on it.", "Unlock", false);
    if (!pass) { mark("skip"); return; }
    let data;
    try { data = await C().backupOpen(pass, blob); } catch (e) { toast("Wrong password", "err"); return; }
    if (!data || !data.keys || !data.deviceId) { toast("That backup is damaged", "err"); return; }
    write(KEYS, data.keys); setRaw(DEV, data.deviceId); mark("have"); location.reload();
  }
  const asked = new Set();
  async function backupCheck() {
    if (!S.user || asked.has(uid()) || mark()) return;
    asked.add(uid());
    try {
      const me = await api.get("/auth/me");
      if (me.key_backup === LOCKED) return;
      if (me.key_backup) await restoreBackup(me.key_backup); else await createBackup();
    } catch (e) { asked.delete(uid()); }
  }
  App.actions["v21-bkpw"] = async () => {
    try {
      const me = await api.get("/auth/me");
      if (me.key_backup === LOCKED) { toast("Turn off the history lock first."); return; }
      if (me.key_backup && mark() !== "have") await restoreBackup(me.key_backup); else await createBackup();
    } catch (e) { fail(e, "Couldn't update the backup"); }
  };
  App.actions["v21-lock"] = async () => {
    try {
      const me = await api.get("/auth/me");
      if (me.key_backup === LOCKED) { mark(null); await createBackup(); }
      else {
        if (!(await App.confirm("Lock old chat history?", "The chat backup is deleted, so new logins can't unlock earlier encrypted messages. Devices already signed in keep access. Messages that were never end-to-end encrypted aren't covered.", "Lock"))) return;
        await putBackup(me, LOCKED); mark("have"); toast("Old history is locked for new devices");
      }
      const box = $("#set-page"); if (box) App.paintSettings11(box);
    } catch (e) { fail(e, "Couldn't save"); }
  };
  const paintSettings = App.paintSettings11;
  App.paintSettings11 = function (box) {
    if (paintSettings) paintSettings.apply(this, arguments);
    const sec = $$(".s11-sec", box).find((s) => /Privacy/.test(($(".set-sec", s) || {}).textContent || ""));
    if (!sec) return;
    const row = (a, label) => `<button class="set-row" data-action="${a}">${icon("lock")}<span class="grow">${label}</span><small class="muted" data-v21-s="${a}"></small></button>`;
    sec.insertAdjacentHTML("beforeend", row("v21-bkpw", "Chat backup password") + row("v21-lock", "Lock old chat history on new devices"));
    api.get("/auth/me").then((me) => {
      const set = (a, t) => { const n = $(`[data-v21-s="${a}"]`, box); if (n) n.textContent = t; };
      set("v21-lock", me.key_backup === LOCKED ? "On" : "Off");
      set("v21-bkpw", me.key_backup && me.key_backup !== LOCKED ? "Set" : "Not set");
    }).catch(() => {});
  };
  const onRouted = App.onRouted;
  App.onRouted = function (name) { if (onRouted) onRouted.apply(this, arguments); if (name === "messages") setTimeout(() => { if (!App.topModal()) backupCheck(); }, 1200); };
  */

  // ============================================================ 5a. note bubbles: readable text colour
  function paintNotes() {
    $$("#notes-row .note-bubble").forEach((b) => {
      if (b.dataset.v21) return;
      b.dataset.v21 = "1";
      const cs = getComputedStyle(b);
      const found = (cs.backgroundImage !== "none" ? cs.backgroundImage : cs.backgroundColor).match(/rgba?\([^)]+\)/g) || [];
      if (!found.length) return;
      const rgb = found.map((c) => c.match(/[\d.]+/g).slice(0, 3).map(Number));
      const avg = [0, 1, 2].map((i) => rgb.reduce((a, c) => a + c[i], 0) / rgb.length);
      const lum = (0.2126 * avg[0] + 0.7152 * avg[1] + 0.0722 * avg[2]) / 255;
      b.style.setProperty("color", lum > 0.55 ? "#000000" : "#FFFFFF", "important");
      b.style.setProperty("--v21-nb", found[0]);
    });
  }

  // ============================================================ 5b. music library with a fixed 30 s window
  const CLIP = 30, TABS = [["foryou", "For you"], ["trending", "Trending"], ["saved", "Saved"], ["original", "Original audio"]];
  const TERMS = { foryou: ["Arijit Singh", "Billie Eilish", "lofi chill beats"], trending: ["The Weeknd", "Taylor Swift", "Diljit Dosanjh"] };
  const DUOS = [["#F97316", "#F84878"], ["#78F8F8", "#403060"], ["#70E0C0", "#50C8D0"], ["#403060", "#F84878"], ["#EAB308", "#F84878"], ["#50C8D0", "#70E0C0"]];
  const art = (t) => {
    let h = 0; for (const c of String(t.title)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const d = DUOS[h % DUOS.length], bg = `background:linear-gradient(135deg,${d[0]},${d[1]})`;
    return t.cover ? `<img src="${esc(t.cover)}" alt="" loading="lazy" style="${bg}">` : `<span class="v21-art" style="${bg}">${esc(String(t.title).charAt(0).toUpperCase())}</span>`;
  };
  const cache = new Map();
  async function search(q) {
    if (cache.has(q)) return cache.get(q);
    const make = (t, dur) => { const s = App.safeTrack(t); return s && Object.assign(s, { dur }); };
    // v25: iTunes Search API, 300x300 artwork, 30 s .m4a previews
    const r = await fetch("https://itunes.apple.com/search?media=music&entity=song&limit=25&term=" + encodeURIComponent(q));
    if (!r.ok) throw new Error("Song search failed");
    const out = ((await r.json()).results || []).filter((x) => x.previewUrl).map((x) => make({ title: x.trackName, artist: x.artistName, url: x.previewUrl, cover: String(x.artworkUrl100 || "").replace("100x100", "300x300") }, (x.trackTimeMillis || 0) / 1000)).filter(Boolean);
    if (out.length) cache.set(q, out);
    return out;
  }
  async function tracksFor(tab) {
    if (tab === "saved") return ((await App.loadAudios()) || []).map((a) => App.safeTrack(a)).filter(Boolean);
    if (tab === "original") {
      const used = new Set();
      return (await api.get("/posts/feed?limit=40&tab=clips")).posts.map((p) => App.parseMusic(p.music)).filter((t) => t && t.url && !used.has(t.url) && used.add(t.url));
    }
    try {   // v25: Deezer recommendations through our API; iTunes terms are the fallback
      const d = (await api.get("/music/deezer?mode=" + tab)).tracks;
      if (d.length) return d.map((t) => ({ ...t, dz: true }));
    } catch (e) { /* fall back */ }
    const lists = await Promise.all(TERMS[tab].map((q) => search(q).catch(() => []))), out = [], used = new Set();
    for (let i = 0; i < 12; i++) lists.forEach((l) => { const t = l[i]; if (t && !used.has(t.url)) { used.add(t.url); out.push(t); } });
    return out;
  }
  async function peaks(url, n) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext, ctx = new AC();
      const buf = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
      if (ctx.close) ctx.close();
      const d = buf.getChannelData(0), step = Math.floor(d.length / n), out = [];
      for (let i = 0; i < n; i++) { let m = 0; for (let j = 0; j < step; j += 200) m = Math.max(m, Math.abs(d[i * step + j] || 0)); out.push(m); }
      const mx = Math.max(...out) || 1;
      return { bars: out.map((x) => Math.max(0.12, x / mx)), dur: buf.duration };
    } catch (e) { return { bars: Array.from({ length: n }, (_, i) => 0.25 + 0.6 * Math.abs(Math.sin(i * 1.7) * Math.cos(i / 5))), dur: 0 }; }
  }
  App.musicLibrary = (opts) => {
    opts = opts || {};
    const canClip = opts.clip !== false;
    let tab = "foryou", list = [], query = "", seq = 0, sel = null, start = 0, len = CLIP, dur = CLIP, m = null, drag = false, grab = 0;
    const saved = (url) => (App.cacheGet("audios") || []).some((a) => a.url === url);
    const play = () => { App.stopChip(); App.playClip({ url: sel.url, start, len: canClip ? len : 0 }); };
    const paint = () => {
      const box = $(".lib10-list", m.el); if (!box) return;
      $$("img", box).forEach((im) => im.removeAttribute("src"));
      box.innerHTML = "";
      box.innerHTML = list.length ? list.map((t, i) => `<div class="mlib-row ${sel && sel.url === t.url ? "playing" : ""}" data-i="${i}"><span class="cv">${art(t)}<span class="eq"><i></i><i></i><i></i></span></span>
        <div class="grow"><b class="ellipsis">${sel && sel.url === t.url ? '<span class="eq"><i></i><i></i><i></i></span>' : ""}${esc(t.title)}</b><div class="muted small ellipsis">${esc(t.artist || "")}${t.dur ? " · " + App.dur(t.dur) : ""}</div></div>
        <button type="button" class="lib10-bm ${saved(t.url) ? "on" : ""}" data-bm aria-label="Save audio">${icon("bookmark")}</button></div>`).join("") : '<p class="muted small center">No songs found.</p>';
    };
    const load = async () => {
      const my = ++seq, box = $(".lib10-list", m.el); if (!box) return;
      $$("[data-tab10]", m.el).forEach((b) => b.classList.toggle("on", !query && b.dataset.tab10 === tab));
      box.innerHTML = '<div class="spinner"></div>';
      try { const r = query.length >= 2 ? await search(query) : await tracksFor(tab); if (my === seq) { list = r; paint(); } }
      catch (e) { if (my === seq) box.innerHTML = `<p class="muted small center">${esc(App.errText(e))}</p>`; }
    };
    m = modal(`<div class="lib10-body"><h3>${esc(opts.title || "Music")}</h3><input class="lib10-q" type="search" placeholder="Search songs or artists" autocomplete="off">
      <div class="lib10-tabs">${TABS.map(([k, l]) => `<button type="button" data-tab10="${k}">${l}</button>`).join("")}</div><div class="lib10-list"></div>
      <div class="lib10-dock" hidden><div class="lib10-wave" hidden><div class="wave v21-wave" data-noswipe></div><div class="wave-meta"><span class="from"></span><b class="span"></b><span class="to"></span></div></div>
      <div class="lib10-now"><span class="cv"></span><div class="grow"><b class="ellipsis"></b><div class="muted small ellipsis"></div></div><button type="button" class="ok" data-ok aria-label="Use this song">${icon("check")}</button></div></div></div>`,
      { cls: "wide stack2 note-win lib10", noFocus: true, onClose: () => App.stopClip() });
    const waveBox = $(".lib10-wave", m.el), wave = $(".wave", waveBox);
    const layout = () => {
      const win = $(".win", wave); if (!win) return;
      win.style.left = (start / dur) * 100 + "%"; win.style.width = (len / dur) * 100 + "%";
      const bars = $$(":scope > i", wave);
      bars.forEach((n, i) => { const t = ((i + 0.5) / bars.length) * dur; n.classList.toggle("in", t >= start && t <= start + len); });
      $(".from", waveBox).textContent = "0:00"; $(".to", waveBox).textContent = App.dur(dur);
      $(".span", waveBox).textContent = App.dur(start) + " - " + App.dur(start + len);
    };
    const buildWave = async () => {
      const url = sel.url; wave.dataset.url = ""; wave.innerHTML = '<div class="spinner"></div>';
      const p = await peaks(url, 56);
      if (!sel || sel.url !== url) return;
      dur = p.dur || (url.includes("audius.co") && sel.dur) || CLIP; len = Math.min(CLIP, dur); start = 0; wave.dataset.url = url;
      wave.innerHTML = p.bars.map((b) => `<i style="height:${Math.round(b * 100)}%"></i>`).join("") + '<div class="win"></div>';
      layout();                       // v28.5: the row tap already started the song; don't start it again
    };
    const at = (e) => { const r = wave.getBoundingClientRect(); return Math.max(0, Math.min(dur, ((e.clientX - r.left) / r.width) * dur)); };
    const move = (e) => { start = Math.max(0, Math.min(dur - len, at(e) - grab)); layout(); };
    wave.addEventListener("pointerdown", (e) => {
      if (!sel || wave.dataset.url !== sel.url) return;
      const x = at(e); grab = x > start && x < start + len ? x - start : len / 2; drag = true;
      try { wave.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
      move(e);
    });
    wave.addEventListener("pointermove", (e) => { if (drag) move(e); });
    const release = () => { if (drag) { drag = false; play(); } };
    wave.addEventListener("pointerup", release);
    wave.addEventListener("pointercancel", release);
    m.el.addEventListener("click", (e) => {
      const tb = e.target.closest("[data-tab10]");
      if (tb) { tab = tb.dataset.tab10; query = ""; $(".lib10-q", m.el).value = ""; load(); return; }
      const row = e.target.closest(".mlib-row");
      if (row) {
        const t = list[Number(row.dataset.i)]; if (!t) return;
        if (t.dz) {   // Deezer links expire: swap in the iTunes preview before playing, saving or picking
          const i = Number(row.dataset.i), bm = !!e.target.closest("[data-bm]");
          search(t.title + " " + t.artist).then((found) => {
            if (!found.length) { toast("No preview for this song", "err"); return; }
            if (list[i] !== t) return;
            list[i] = found[0]; paint();
            const again = $(`.mlib-row[data-i="${i}"]`, m.el);
            if (again) (bm ? $("[data-bm]", again) : again).click();
          }).catch((er) => fail(er));
          return;
        }
        if (e.target.closest("[data-bm]")) { App.toggleAudio({ title: t.title, artist: t.artist, url: t.url, cover: t.cover }).then(paint); paint(); return; }
        sel = t; start = 0; len = CLIP; dur = t.dur || CLIP;
        const dock = $(".lib10-dock", m.el); dock.hidden = false;
        const dockCv = $(".lib10-now .cv", dock);
        $$("img", dockCv).forEach((im) => im.removeAttribute("src"));
        dockCv.innerHTML = "";
        dockCv.innerHTML = art(t);
        $(".lib10-now b", dock).textContent = t.title; $(".lib10-now .muted", dock).textContent = t.artist || "";
        waveBox.hidden = !canClip; play(); paint();
        if (canClip) buildWave();
        return;
      }
      if (e.target.closest("[data-ok]") && sel) {
        const picked = { title: sel.title, artist: sel.artist || "", url: sel.url, cover: sel.cover || "" };
        if (canClip) Object.assign(picked, { start: Math.round(start * 10) / 10, len: Math.round(len * 10) / 10 });
        App.stopClip(); m.close(); if (opts.onPick) opts.onPick(picked);
      }
    });
    $(".lib10-q", m.el).addEventListener("input", () => $$(".lib10-list img", m.el).forEach((im) => im.removeAttribute("src")));
    $(".lib10-q", m.el).addEventListener("input", App.debounce((e) => { query = e.target.value.trim(); load(); }, 350));
    App.loadAudios().then(paint).catch(() => {});
    load();
    return m;
  };

  // ============================================================ 6a. You hub
  let stats = null;
  async function loadStats() {
    if (stats && stats.uid === uid() && Date.now() - stats.at < 60000) return;
    stats = { uid: uid(), at: Date.now(), posts: "·", followers: "·", following: "·", bio: (S.user && S.user.bio) || "" };
    try {
      const [me, mine] = await Promise.all([api.get("/auth/me"), api.get("/posts/feed?tab=mine&limit=60")]);
      const n = mine.posts.filter((p) => p.type !== "story").length;
      Object.assign(stats, { posts: mine.posts.length >= 60 ? n + "+" : n, followers: App.num(me.followers || 0), following: App.num(me.following || 0), bio: me.bio || "" });
      $$(".v21-stats, .v21-bio").forEach((e) => e.remove()); scan();
    } catch (e) { stats.at = 0; }
  }
  function decorateYou() {
    const you = $("#v18-you"), me = you && $(".v18-me", you); if (!me || !S.user) return;
    if (!$(".v21-stats", you)) {
      loadStats();
      const col = $(".grow", me) || me;
      col.insertAdjacentHTML("beforeend", `<div class="v21-stats">${["posts", "followers", "following"].map((k) => `<span><b style="color:#fff">${esc(String(stats ? stats[k] : "·"))}</b>${k.charAt(0).toUpperCase() + k.slice(1)}</span>`).join("")}</div>`);
      if (stats && stats.bio && !$(".v21-bio", you)) me.insertAdjacentHTML("afterend", `<p class="v21-bio">${esc(stats.bio)}</p>`);
    }
    const hist = $('[data-to="/history"] b', you);
    if (hist && hist.textContent !== "History") hist.textContent = "History";
    const av = $(".avatar", me); if (av) av.classList.add("v21-hold");
  }
  // ---- long-press own picture
  let hold = 0, holdAt = null, heldAt = 0;
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest || !e.target.closest("#v18-you .v18-me .avatar")) return;
    holdAt = { x: e.clientX, y: e.clientY };
    hold = setTimeout(() => { heldAt = Date.now(); pfp(); }, 450);
  }, true);
  const unhold = () => clearTimeout(hold);
  document.addEventListener("pointermove", (e) => { if (holdAt && Math.hypot(e.clientX - holdAt.x, e.clientY - holdAt.y) > 10) unhold(); }, true);
  document.addEventListener("pointerup", unhold, true);
  document.addEventListener("pointercancel", unhold, true);
  window.addEventListener("click", (e) => { if (Date.now() - heldAt < 600 && e.target.closest && e.target.closest(".v21-pfp, #v18-you .v18-me")) { e.stopPropagation(); e.preventDefault(); } }, true);   // v23: only swallow the release on the held picture, never other taps
  document.addEventListener("contextmenu", (e) => { if (e.target.closest && e.target.closest(".v21-hold")) e.preventDefault(); });
  function pfp() {
    $$(".v21-pfp").forEach((x) => x.remove());
    const el = document.createElement("div"); el.className = "v21-pfp"; el.dataset.noswipe = "";
    const act = (k, ic, label) => `<button type="button" data-k="${k}"><span>${ic}</span>${label}</button>`;
    el.innerHTML = `<div class="v21-pfp-av">${avatar(S.user, "xl")}<button type="button" data-k="edit" aria-label="Edit picture">${icon("edit")}</button></div>
      <div class="v21-acts">${act("share", icon("share"), "Share profile")}${act("copy", icon("copy"), "Copy link")}${act("qr", "▦", "QR code")}${act("avatar", icon("add"), "Add avatar")}</div>`;
    document.body.appendChild(el);
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const b = e.target.closest("[data-k]");
      if (!b) { if (e.target === el) el.remove(); return; }
      const k = b.dataset.k;
      if (k === "share") nativeShare("@" + S.user.username + " on LokaChat", profileUrl());
      else if (k === "copy") copy(profileUrl());
      else if (k === "qr") { el.remove(); qr(); }
      else if (k === "edit") { el.remove(); App.pickAvatar(); }
      else { el.remove(); App.actions["edit-profile"](b); }
    });
  }
  /** The QR is drawn on this device; only the library comes from the CDN. */
  function qr() {
    const m = modal('<h3>Your QR code</h3><div class="v21-qr" style="display:grid;place-items:center;background:#fff;padding:16px;border-radius:12px;min-height:232px"></div>');
    const draw = () => { const box = $(".v21-qr", m.el); if (box) new window.QRCode(box, { text: profileUrl(), width: 200, height: 200 }); };
    if (window.QRCode) { draw(); return; }
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"; s.onload = draw;
    s.onerror = () => toast("Couldn't load the QR generator", "err");
    document.head.appendChild(s);
  }

  // ============================================================ 6b. edit profile page
  App.actions["edit-profile"] = () => {
    App.closeAllModals();
    const u = S.user, extraKey = "loka_v21_profile:" + u.id, x = read(extraKey, {});
    const field = (label, name, value, attrs) => `<label class="v21-f"><small>${label}</small><input name="${name}" value="${esc(value || "")}" ${attrs || ""}></label>`;
    const el = full("Edit profile", `<div class="pic">${avatar(u, "xl")}<button type="button" class="v21-link" data-pic>Edit picture or avatar</button><input type="file" accept="image/*" hidden></div>
      ${field("Name", "display_name", u.display_name, 'maxlength="40"')}${field("Username (can't be changed)", "username", u.username, "readonly")}
      ${field("Pronouns", "pronouns", x.pronouns, 'maxlength="30"')}
      <label class="v21-f"><small>Bio</small><textarea name="bio" maxlength="160" rows="3">${esc(u.bio || "")}</textarea></label>
      ${field("Links (New)", "links", x.links, 'maxlength="200" placeholder="https://"')}
      <button type="button" class="v21-line" data-banner><span class="grow">Banners (New)</span><span class="muted">Not available yet</span></button>
      <label class="v21-f"><small>Gender</small><select name="gender">${["Prefer not to say", "Female", "Male", "Non-binary"].map((g) => `<option ${g === x.gender ? "selected" : ""}>${g}</option>`).join("")}</select></label>
      <label class="v21-line"><span class="grow">AI-generated profile</span><input type="checkbox" name="ai" ${x.ai ? "checked" : ""}></label>
      <button type="button" class="v21-line" data-pro><span class="grow v21-link">Switch to Professional account</span></button>
      <p class="muted small">Pronouns, links, gender and the AI label are saved on this device only for now.</p>`, "Save");
    const file = $("input[type=file]", el), val = (n) => $(`[name="${n}"]`, el).value.trim();
    $("[data-pic]", el).addEventListener("click", () => file.click());
    file.addEventListener("change", () => { const f = file.files[0]; if (f) $("[data-pic]", el).textContent = "Picture selected: " + f.name; });
    $("[data-banner]", el).addEventListener("click", () => toast("Profile banners aren't available yet."));
    $("[data-pro]", el).addEventListener("click", () => App.actions["v12-ptype"]());
    $(".save", el).addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      if (!val("display_name")) { toast("Name can't be empty", "err"); return; }
      btn.disabled = true;
      try {
        const changes = { display_name: val("display_name"), bio: val("bio") }, f = file.files[0];
        if (f) {
          if (f.size > 5 * 1024 * 1024) throw new Error("Pictures can be up to 5 MB");
          const path = `${u.id}/avatar-${Date.now()}.${(f.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5)}`;
          await api.upload(path, f, f.type); changes.avatar_path = path;
        }
        S.user = { ...S.user, ...(await api.patch("/users/me", changes)) };
        write(extraKey, { pronouns: val("pronouns"), links: val("links"), gender: val("gender"), ai: $('[name="ai"]', el).checked });
        stats = null; el.remove(); toast("Profile saved"); App.route();
      } catch (er) { btn.disabled = false; fail(er, "Couldn't save"); }
    });
  };

  // ============================================================ 6c. view profile: no empty "For You"
  function decorateChannel() {
    const page = $("#v18-channel"), mine = page && App.cacheGet("mine:all"); if (!mine) return;
    const list = Array.isArray(mine) ? mine : mine.posts || [];
    if (list.some((p) => p.type === "video" && !isReel(p))) return;
    $$("h1, h2, h3, h4, .v18-h", page).forEach((h) => {
      if (!/^\s*For You/i.test(h.textContent)) return;
      const next = h.nextElementSibling;
      if (next && next.classList.contains("v18-strip")) next.remove();
      h.remove();
    });
  }

  // ============================================================ one batched observer for everything above
  let queued = false;
  const steps = [addSpark, sideFlip, wireReels, badgeReels, composeIcon, decorateHead, decorateMessages, scrollButton, paintNotes, decorateYou, decorateChannel];
  const mo = new MutationObserver(() => scan());
  function scan() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      steps.forEach((fn) => { try { fn(); } catch (e) { console.warn("v21 " + fn.name, e); } });
      mo.takeRecords();   // our own edits must not schedule another pass
    });
  }
  mo.observe(document.body, { subtree: true, childList: true });
  scan();
})();
