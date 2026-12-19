/* =====================================================================
   LokaChat - v19_ai.js (loaded last)
   Recommended feed, ingest after upload, timestamp-aware Ask, comment Topics, audio tracks.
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
})();
