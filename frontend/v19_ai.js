/* =====================================================================
   LokaChat / Aurora - v19_ai.js (loaded last)
   Recommended feed, ingest after upload, comment Topics, audio tracks,
   and Aurora AI 8-layer grounded assistant integration.
   Every feature falls back to the earlier behaviour when the server can't help.
   ===================================================================== */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, icon, toast, fail } = App;

  // ---------- recommended feed (falls back to the engagement-ranked feed) ----------
  const get0 = api.get;
  api.get = (path) => {
    const m = /^\/posts\/feed\?(.*)$/.exec(path);
    const q = m && new URLSearchParams(m[1]);
    if (q && q.get("tab") === "recommended" && !q.get("q") && !q.get("before")) {
      return get0("/feed/ranked?limit=" + (Number(q.get("limit")) || 30)).catch(() => get0(path));
    }
    return get0(path);
  };

  // ---------- safety check + indexing after a video upload (fire and forget) ----------
  const post0 = api.post;
  api.post = (path, body, opts) => {
    const out = post0(path, body, opts);
    if (path === "/posts/create" && body && (body.type === "video" || body.type === "clip")) {
      out.then((p) => p && p.id && post0("/ai/ingest/" + p.id, {}).catch(() => {})).catch(() => {});
    }
    return out;
  };

  // Topics pill + audio picker helpers (v13-ask is owned solely by v31_uploader.js)

  // ---------- "Topics" pill in the comments sheet ----------
  const topicsHtml = (list) => list.map((c) => `<div class="w-card"><b>${esc(c.cluster_label)}</b>
    <span class="muted small"> · ${Number(c.comment_count) || 0}</span><div class="small">${esc(c.summary)}</div></div>`).join("")
    || '<p class="muted small center">No repeated themes yet.</p>';

  const mount0 = App.mountComments;
  App.mountComments = (box, id) => {
    mount0(box, id);
    const bar = $(".cm-sort", box);
    if (!bar) return;
    const pill = document.createElement("button");
    pill.type = "button"; pill.textContent = "Topics";
    bar.appendChild(pill);
    const panel = document.createElement("div");
    panel.hidden = true;
    panel.style.cssText = "max-height:35vh;overflow-y:auto;display:flex;flex-direction:column;gap:8px";
    panel.setAttribute("data-noswipe", "");
    bar.after(panel);
    pill.addEventListener("click", async (e) => {
      e.stopPropagation();
      panel.hidden = !panel.hidden;
      pill.classList.toggle("on", !panel.hidden);
      panel.style.display = panel.hidden ? "none" : "flex";
      if (panel.hidden) return;
      panel.innerHTML = '<div class="spinner"></div>';
      try {
        let r;
        try { r = await post0("/ai/cluster-comments/" + id, {}); }
        catch (err) { r = await get0("/ai/comment-clusters/" + id); if (!r.clusters.length) throw err; }
        panel.innerHTML = topicsHtml(r.clusters);
      } catch (err) { panel.innerHTML = `<p class="muted small center">${esc(App.errText(err))}</p>`; }
    });
  };

  // ---------- language / audio track (opened from the player settings sheet, see page1.js) ----------
  const LANGS = { hi: "Hindi", pa: "Punjabi", bn: "Bengali", ta: "Tamil", te: "Telugu", mr: "Marathi", en: "English",
    es: "Spanish", fr: "French", de: "German", ja: "Japanese", ar: "Arabic" };
  let dub = null;                                   // { audio, video, off() }
  const stopDub = () => { if (dub) { dub.off(); dub = null; } };
  function playDub(video, url) {
    stopDub();
    const audio = new Audio(url), wasMuted = video.muted;
    const sync = () => {
      if (!video.isConnected) { stopDub(); return; }
      audio.playbackRate = video.playbackRate;
      if (Math.abs(audio.currentTime - video.currentTime) > 0.4) audio.currentTime = video.currentTime;
      if (video.paused) audio.pause(); else if (audio.paused) audio.play().catch(() => {});
    };
    const events = ["play", "pause", "seeked", "ratechange", "timeupdate", "emptied"];
    events.forEach((n) => video.addEventListener(n, sync));
    video.muted = true;
    dub = { url, off: () => { events.forEach((n) => video.removeEventListener(n, sync)); audio.pause(); video.muted = wasMuted; } };
    sync();
  }
  window.addEventListener("hashchange", stopDub);

  App.pickAudioTrack = async (p, host) => {
    let r;
    try { r = await get0("/ai/tracks/" + p.id); } catch (e) { fail(e); return; }
    const rows = [[dub ? "" : icon("check"), "Original", stopDub]];
    r.tracks.forEach((t) => {
      const ready = t.status === "ready" && t.audio_url;
      rows.push([ready && dub && dub.url === t.audio_url ? icon("check") : "", (LANGS[t.lang_code] || t.lang_code) + (ready ? "" : " (" + t.status + ")"),
        () => { const v = videoEl(); if (ready && v) playDub(v, t.audio_url); else toast("Audio for this language isn't ready"); }]);
    });
    if (r.can_add) rows.push([icon("headphones"), "Add a language", () => App.p1Menu(
      Object.keys(LANGS).filter((c) => !r.tracks.some((t) => t.lang_code === c)).map((c) => ["", LANGS[c], async () => {
        toast("Translating…");
        try { await post0("/ai/dub/" + p.id, { lang_code: c }); toast(LANGS[c] + " transcript saved. Audio is pending."); } catch (e) { fail(e); }
      }]))]);
    const mr = document.getElementById("modal-root"), fs = document.fullscreenElement;
    if (mr && fs && mr.parentNode !== fs) fs.appendChild(mr);
    const menu = App.p1Menu(rows);
    if (host && (!fs || host !== fs)) host.appendChild(menu.el.parentNode);
    if (App.wireSheet) App.wireSheet(menu.el);
  };

  // ---------- v37: Aurora AI / Vex (8-layer grounded assistant & help) ----------
  const QUICK_PROMPTS = [
    "How does E2EE work?",
    "Request Blue Tick verification",
    "Notes & Music",
    "Account types",
  ];

  function localFallbackReply(query) {
    const q = String(query || "").toLowerCase();
    if (/e2ee|encrypt|privacy|private chat/.test(q)) {
      return "Aurora protects 1-on-1 and group private chats with end-to-end encryption using per-device ECDH P-256 keys and AES-256-GCM key epochs. Channels are public broadcasts and are not end-to-end encrypted.";
    }
    if (/blue\s*tick|verif/.test(q)) {
      return "You can apply for the Official Blue Tick under Settings > Your account > Request verification.";
    }
    if (/note|music|song|lyric/.test(q)) {
      return "Notes last 24 hours and support short text, music previews, synced lyrics, vibes, and audience controls.";
    }
    if (/account|creator|business|tier/.test(q)) {
      return "Aurora supports Personal, Creator (AI upload tools and analytics), and Business (Comment-to-DM rules and AI Knowledge Base) account types.";
    }
    if (/premium/.test(q)) {
      return "Aurora Premium includes ad-free viewing, background play, animated GIF avatars, exclusive Avatar Decors, and on-demand AI video summaries.";
    }
    return "I'm Vex, your Aurora AI assistant. I couldn't reach the live AI service right now—please try again in a moment.";
  }

  const auroraAi = {
    async ask(message, opts = {}) {
      const clean = String(message || "").trim().slice(0, 1500);
      const payload = { message: clean };
      if (opts.postId) payload.post_id = opts.postId;
      if (opts.conversationId) payload.conversation_id = opts.conversationId;
      if (Array.isArray(opts.messages) && opts.messages.length) payload.messages = opts.messages.slice(0, 50);
      try {
        return await post0("/ai/aurora/chat", payload);
      } catch (err) {
        if (err && (err.status === 401 || err.status === 403 || err.status === 429)) throw err;
        if (opts.postId) {
          try {
            const sum = await auroraAi.summarizeVideo(opts.postId, clean);
            const txt = (sum && (sum.summary || sum.reply || (sum.payload && sum.payload.summary))) || "";
            if (txt) return { reply: txt, cached: !!(sum && sum.cached), fallback: true };
          } catch (_) { /* fall through */ }
        } else if (!opts.conversationId && !(opts.messages && opts.messages.length)) {
          try {
            return await post0("/ai/chat", payload);
          } catch (_) {
            try {
              return await get0("/ai/aurora/help?q=" + encodeURIComponent(clean.slice(0, 300)));
            } catch (_2) { /* fall through */ }
          }
        }
        return { reply: localFallbackReply(clean), fallback: true };
      }
    },
    help(query) {
      return get0("/ai/aurora/help?q=" + encodeURIComponent(String(query || "").trim().slice(0, 300)));
    },
    summarizeVideo(postId, question) {
      return post0("/ai/on-demand", {
        video_id: postId,
        feature_type: "summary",
        ...(question ? { question } : {}),
      }).catch(() => post0("/ai/video-summary", { post_id: postId }));
    },
    summarizeChat(messages, conversationId) {
      return post0("/ai/summarize-chat", {
        messages: (messages || []).slice(0, 50),
        ...(conversationId ? { conversation_id: conversationId } : {}),
      });
    },
  };
  App.auroraAi = auroraAi;

  const VEX_LOGO_SRC = "assets/vex-logo.svg";

  function renderAuroraReplyHtml(res) {
    const reply = (res && (res.reply || res.answer || res.summary)) || "I don't have that info.";
    const badge = res && res.cached
      ? '<span class="v31-ai-badge">Vex · Aurora AI · Cached</span>'
      : '<span class="v31-ai-badge">Vex · Aurora AI</span>';
    return `<div class="v19-vex-a-head"><span class="v19-vex-av"><img src="${VEX_LOGO_SRC}" alt="Vex"></span>${badge}</div><div class="v13-ai-msg" style="line-height:1.5;white-space:pre-wrap">${esc(reply)}</div>`;
  }

  let vexFab = null;
  let vexWasHidden = true;

  function openAuroraSheet(initialQuery, opts = {}) {
    const q0 = String(initialQuery || "").trim();
    const originRect = opts.originEl && opts.originEl.getBoundingClientRect
      ? opts.originEl.getBoundingClientRect()
      : null;

    const sheet = typeof App.p1Sheet === "function"
      ? App.p1Sheet({
        title: "Vex · Aurora AI",
        cls: "v13-ask-sheet v19-vex-sheet",
        info: "Grounded in verified Aurora features and your viewable content.",
        html: `<div class="v13-ask-wrap">
          <div class="v13-ask-body"></div>
          <form class="v13-askbar" data-v19-aform>
            <input class="v13-ask-inp" name="q" maxlength="1500" placeholder="Ask Vex anything about Aurora..." autocomplete="off" value="${esc(q0)}">
            <button type="submit" class="v13-send" aria-label="Ask Vex">Go</button>
          </form>
        </div>`,
      })
      : null;
    if (!sheet) return;

    if (originRect && originRect.width > 0) {
      const sr = sheet.el.getBoundingClientRect();
      const dx = Math.round(((originRect.left + originRect.width / 2) - (sr.left + sr.width / 2)) * 0.35);
      const dy = Math.round(((originRect.top + originRect.height / 2) - (sr.top + sr.height / 2)) * 0.35);
      sheet.el.style.setProperty("--v19-dx", dx + "px");
      sheet.el.style.setProperty("--v19-dy", dy + "px");
      sheet.el.classList.add("v19-from-fab");
    }

    const close0 = sheet.close;
    sheet.close = function () {
      const out = close0.apply(this, arguments);
      requestAnimationFrame(() => syncVexFab());
      return out;
    };
    sheet.el.addEventListener("transitionend", () => {
      if (!sheet.el.classList.contains("open")) syncVexFab();
    });
    syncVexFab();

    const body = $(".v13-ask-body", sheet.el);
    const form = $("[data-v19-aform]", sheet.el);
    let hasTurns = false;

    const renderIntro = () => {
      body.innerHTML = `<div class="v19-vex-intro">
        <div class="v19-vex-a-head" style="margin-bottom:8px"><span class="v19-vex-av"><img src="${VEX_LOGO_SRC}" alt="Vex"></span><b>Vex · Aurora AI</b></div>
        <p class="muted small" style="margin:0 0 10px">Ask Vex about Aurora features, E2EE chats, verification, notes, or videos.</p>
        <div class="v19-vex-chips">${QUICK_PROMPTS.map((p) => `<button type="button" class="v19-vex-chip" data-v19-chip="${esc(p)}">${esc(p)}</button>`).join("")}</div>
      </div>`;
    };

    const runQuery = async (text) => {
      const clean = String(text || "").trim();
      if (!clean) {
        if (!hasTurns) renderIntro();
        return;
      }
      if (!hasTurns) {
        body.innerHTML = "";
        hasTurns = true;
      }
      const uBubble = document.createElement("div");
      uBubble.className = "v19-vex-u";
      uBubble.textContent = clean;
      const aBubble = document.createElement("div");
      aBubble.className = "v19-vex-a";
      aBubble.innerHTML = '<div class="spinner"></div>';
      body.appendChild(uBubble);
      body.appendChild(aBubble);
      body.scrollTop = body.scrollHeight;

      try {
        const res = await auroraAi.ask(clean, opts);
        aBubble.innerHTML = renderAuroraReplyHtml(res);
      } catch (err) {
        const msg = (err && err.status === 429 && err.message)
          ? err.message
          : localFallbackReply(clean);
        aBubble.innerHTML = renderAuroraReplyHtml({ reply: msg, fallback: true });
      }
      body.scrollTop = body.scrollHeight;
    };

    body.addEventListener("click", (ev) => {
      const chip = ev.target.closest("[data-v19-chip]");
      if (!chip) return;
      runQuery(chip.dataset.v19Chip || chip.textContent);
    });

    if (form) {
      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const q = (form.elements.q.value || "").trim();
        if (!q) return;
        form.elements.q.value = "";
        runQuery(q);
      });
    }
    if (q0) runQuery(q0);
    else renderIntro();
  }
  App.askAurora = openAuroraSheet;

  // ---------- Floating Grey Vex AI Button + Smooth Glide ----------
  function ensureVexFab() {
    if (vexFab && vexFab.isConnected) return vexFab;
    vexFab = document.getElementById("v19-vex-fab");
    if (!vexFab) {
      vexFab = document.createElement("button");
      vexFab.type = "button";
      vexFab.id = "v19-vex-fab";
      vexFab.className = "v19-vex-fab";
      vexFab.hidden = true;
      vexFab.setAttribute("aria-label", "Open Vex AI");
      vexFab.title = "Vex · Aurora AI";
      vexFab.innerHTML = `<img class="v19-vex-logo" src="${VEX_LOGO_SRC}" alt="Vex">`;
      vexFab.addEventListener("click", (e) => {
        e.stopPropagation();
        openAuroraSheet("", { originEl: vexFab });
      });
      document.body.appendChild(vexFab);
    }
    return vexFab;
  }

  function isOverlayOrKeyboardOpen(inChannel) {
    if (document.querySelector(
      "#modal-root .modal-back:not(.v34-closing), " +
      "#drawer-root .drawer-back.open:not(.v34-closing), " +
      ".p1-bs.open, .v25-full, .v25-pfp, #picker:not([hidden]), #v26-golive:not([hidden])"
    )) return true;
    const vv = window.visualViewport;
    if (vv && window.innerHeight && vv.height < window.innerHeight - 110) return true;
    const ae = document.activeElement;
    if (ae && ae.matches && ae.matches("input, textarea") && window.innerWidth < 768) {
      if (inChannel || ae.closest(".conv, #chat-q")) return true;
    }
    return false;
  }

  function syncVexFab() {
    const fab = ensureVexFab();
    const route = document.body.dataset.route || S.route || "";
    const pane = document.querySelector('#view > .pane[data-pane="messages"]');
    const onMessages = !!S.user && (route === "messages" || route === "chats") && !!pane && !pane.hidden;
    const inChat = document.body.classList.contains("in-chat") || !!document.querySelector('[data-pane="messages"] .chat-wrap.has-conv');
    const inChannel = inChat && !!document.querySelector('[data-pane="messages"] .conv .loka-ch-head');

    // Hide cleanly outside Messages or inside 1-on-1 DM / group chat views
    if (!onMessages || (inChat && !inChannel)) {
      fab.classList.remove("is-lifted", "is-suppressed", "is-entering");
      fab.hidden = true;
      vexWasHidden = true;
      return;
    }

    const blocked = isOverlayOrKeyboardOpen(inChannel);
    if (blocked) {
      fab.classList.add("is-suppressed");
      if (fab.hidden) vexWasHidden = true;
      return;
    }
    fab.classList.remove("is-suppressed");

    if (fab.hidden) {
      fab.hidden = false;
      if (vexWasHidden) {
        fab.classList.add("is-entering");
        void fab.offsetWidth;
        requestAnimationFrame(() => {
          if (fab) fab.classList.remove("is-entering");
        });
      }
      vexWasHidden = false;
    }

    let liftPx = 0;
    if (inChannel) {
      const comp = document.querySelector('[data-pane="messages"] .conv .composer, [data-pane="messages"] .conv .loka-ch-readonly');
      const rect = comp && comp.getBoundingClientRect();
      liftPx = rect && rect.height > 0 ? Math.max(64, Math.ceil(rect.height + 6)) : 64;
    } else {
      const onChannelsTab = S.msgTab === "channels"
        || document.body.dataset.msgTab === "channels"
        || !!document.querySelector('[data-pane="messages"] [data-v17tab="channels"].on');
      if (onChannelsTab) {
        const chFab = document.querySelector(".v25-fab:not([hidden])");
        const r = chFab && chFab.getBoundingClientRect();
        if (window.innerWidth < 768 || (r && r.height > 0 && r.bottom > window.innerHeight - 90)) {
          liftPx = r && r.height > 0 ? Math.max(64, Math.ceil(r.height + 8)) : 64;
        }
      }
    }

    if (liftPx > 0) {
      fab.style.setProperty("--v19-vex-lift", `-${liftPx}px`);
      fab.classList.add("is-lifted");
    } else {
      fab.classList.remove("is-lifted");
    }
  }
  App.syncVexFab = syncVexFab;

  if (window.LokaBus) {
    window.LokaBus.onRoute(syncVexFab);
    window.LokaBus.onDomChange(syncVexFab, { route: ["messages", "chats"] });
  }
  window.addEventListener("hashchange", () => requestAnimationFrame(syncVexFab));
  if (window.visualViewport) window.visualViewport.addEventListener("resize", syncVexFab);
  document.addEventListener("focusin", () => requestAnimationFrame(syncVexFab), true);
  document.addEventListener("focusout", () => setTimeout(syncVexFab, 60), true);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", syncVexFab, { once: true });
  else requestAnimationFrame(syncVexFab);

  // Wire the Messages "#chat-q" ("Search or ask Aurora AI") bar for quick Enter / tap-to-ask
  function ensureAuroraBar(inp) {
    const box = inp && inp.closest(".chat-search");
    if (!box) return;
    let bar = document.getElementById("v19-aurora-bar");
    const val = (inp.value || "").trim();
    if (!val || val.length < 2) {
      if (bar) bar.hidden = true;
      return;
    }
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "v19-aurora-bar";
      bar.style.cssText = "padding:6px 14px 2px;display:flex;align-items:center;justify-content:space-between;gap:8px";
      bar.innerHTML = `<button type="button" class="v12-ai-pill" data-action="v19-ask-aurora" style="width:100%;justify-content:flex-start"></button>`;
      box.after(bar);
    }
    bar.hidden = false;
    const btn = $("[data-action='v19-ask-aurora']", bar);
    if (btn) {
      btn.dataset.q = val;
      btn.textContent = "Ask Aurora AI: " + (val.length > 42 ? val.slice(0, 42) + "…" : val);
    }
  }

  App.actions["v19-ask-aurora"] = (el) => {
    const inp = document.getElementById("chat-q");
    const q = (el && el.dataset && el.dataset.q) || (inp && inp.value) || "";
    openAuroraSheet(q);
  };

  document.addEventListener("input", (e) => {
    if (e.target && e.target.id === "chat-q") ensureAuroraBar(e.target);
  }, true);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target && e.target.id === "chat-q") {
      const q = (e.target.value || "").trim();
      if (q.length >= 3 && (q.includes("?") || q.split(/\s+/).length >= 3)) {
        e.preventDefault();
        openAuroraSheet(q);
      }
    }
  }, true);
})();
