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

  // ---------- v37: Aurora AI (8-layer grounded assistant & help) ----------
  const auroraAi = {
    ask(message, opts = {}) {
      const payload = { message: String(message || "").trim().slice(0, 1500) };
      if (opts.postId) payload.post_id = opts.postId;
      if (opts.conversationId) payload.conversation_id = opts.conversationId;
      if (Array.isArray(opts.messages) && opts.messages.length) payload.messages = opts.messages.slice(0, 50);
      return post0("/ai/aurora/chat", payload);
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

  function renderAuroraReplyHtml(res) {
    const reply = (res && (res.reply || res.answer || res.summary)) || "I don't have that info.";
    const badge = res && res.cached
      ? '<span class="v31-ai-badge">Aurora AI · Cached</span>'
      : '<span class="v31-ai-badge">Aurora AI</span>';
    return `${badge}<div class="v13-ai-msg" style="line-height:1.5;white-space:pre-wrap">${esc(reply)}</div>`;
  }

  function openAuroraSheet(initialQuery, opts = {}) {
    const q0 = String(initialQuery || "").trim();
    const sheet = typeof App.p1Sheet === "function"
      ? App.p1Sheet({
        title: "Aurora AI",
        cls: "v13-ask-sheet",
        info: "Grounded in verified Aurora features and your viewable content.",
        html: `<div class="v13-ask-wrap">
          <div class="v13-ask-body"></div>
          <form class="v13-askbar" data-v19-aform>
            <input class="v13-ask-inp" name="q" maxlength="1500" placeholder="Ask Aurora AI..." autocomplete="off" value="${esc(q0)}">
            <button type="submit" class="v13-send" aria-label="Ask Aurora AI">Go</button>
          </form>
        </div>`,
      })
      : null;
    if (!sheet) return;
    const body = $(".v13-ask-body", sheet.el);
    const form = $("[data-v19-aform]", sheet.el);

    const runQuery = async (text) => {
      const clean = String(text || "").trim();
      if (!clean) {
        body.innerHTML = '<p class="muted small">Ask about Aurora features, E2EE chats, verification, or a video.</p>';
        return;
      }
      body.innerHTML = '<div class="spinner"></div>';
      try {
        const res = await auroraAi.ask(clean, opts);
        body.innerHTML = renderAuroraReplyHtml(res);
      } catch (err) {
        body.innerHTML = `<p class="muted small">${esc(App.errText ? App.errText(err) : (err && err.message) || "Aurora AI is unavailable")}</p>`;
      }
    };

    if (form) {
      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const q = (form.elements.q.value || "").trim();
        if (!q) return;
        form.elements.q.value = "";
        runQuery(q);
      });
    }
    runQuery(q0);
  }
  App.askAurora = openAuroraSheet;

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
