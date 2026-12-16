/* =====================================================================
   LokaChat - v10.js   (loaded last)
   Mixed Home feed, music library + docked clipper, note GIF/sticker button,
   keyboard-safe chat, History page, search tab labels, splash asset.
   ===================================================================== */
(function () {
  "use strict";
  const { S, $, $$, esc, icon, avatar, toast, fail, modal } = App;
  const api = window.LokaApi;
  const isVid = (p) => (p.mime || "").startsWith("video/");
  const isReel = (p) => p.type === "clip" || p.format === "reel";
  const img = (src) => (src ? `<img src="${esc(src)}" alt="" loading="lazy">` : "");

  // ============================================================ mixed Home feed
  const loadExtra = (tab) => App.swr("feed:" + tab, async () => App.remember((await api.get("/posts/feed?limit=40&tab=" + tab)).posts),
    () => { if (S.route === "home" && ["recommended", "following", "live"].includes(S.homeTab)) App.paintFeed(); }, { fresh: Infinity }).catch(() => {});
  const loadExtras = () => { loadExtra("clips"); loadExtra("community"); };

  const adCard = (p) => `<article class="x-ad">
    <div class="x-ad-media" data-action="open-post" data-id="${esc(p.id)}">${isVid(p)
      ? `<video src="${esc(p.media_url)}" poster="${esc(p.poster_url || "")}" muted loop playsinline preload="metadata"></video>`
      : img(App.postThumb(p))}<div class="vp-cc"></div></div>
    <span class="x-tag">Sponsored</span>
    ${isVid(p) ? `<div class="x-ad-tools"><button type="button" data-p="cc" data-action="x-cc" aria-label="Captions">CC</button>
      <button type="button" data-action="x-mute" aria-label="Unmute">${icon("mute")}</button></div>` : ""}
    <div class="x-ad-foot">${avatar(p.author, "s")}<div class="grow"><b class="ellipsis">${esc(p.title || p.caption || "Sponsored")}</b>
      <div class="muted small ellipsis">${esc(p.author.display_name)}</div></div>${App.adCta(p)}</div></article>`;

  const reelCard = (p) => `<div class="x-reel" data-action="open-post" data-id="${esc(p.id)}">${img(App.postThumb(p))}
    <div class="x-reel-meta"><b>${esc(p.title || p.caption || "")}</b><span>${App.num(p.views)} views</span></div></div>`;
  const reelShelf = (list) => (list.length ? `<section><h3 class="x-h">${icon("clips")}Reels</h3><div class="x-reels">${list.map(reelCard).join("")}</div></section>` : "");

  const commSlide = (p, i, n) => `<article class="x-comm card" data-dbl="like-post" data-id="${esc(p.id)}"><span class="x-count">${i + 1}/${n}</span>
    <div class="row"><span data-action="open-profile" data-user="${esc(p.author.username)}">${avatar(p.author, "s")}</span>
      <div class="grow"><b>${esc(p.author.display_name)}</b><div class="muted small">${App.timeAgo(p.created_at)}</div></div></div>
    ${p.title ? `<b>${esc(p.title)}</b>` : ""}${p.caption ? `<p class="x-text">${esc(p.caption)}</p>` : ""}
    ${p.media_url ? `<img class="x-img" src="${esc(p.media_url)}" alt="" loading="lazy">` : ""}
    <div class="row x-acts">${App.likeBtn(p)}<button class="chip-btn" data-action="comments" data-id="${esc(p.id)}" aria-label="Comments">${icon("comment")}<span class="n" data-ccount="${esc(p.id)}">${App.num(p.comments)}</span></button>
      <span class="grow"></span><button class="chip-btn" data-action="share" data-id="${esc(p.id)}" aria-label="More">•••</button></div></article>`;

  let io = null;
  function watchAds(box) {
    if (io) io.disconnect();
    if (!window.IntersectionObserver) return;
    io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting && e.intersectionRatio >= 0.6) e.target.play().catch(() => {});
      else e.target.pause();
    }), { threshold: [0, 0.6] });
    $$(".x-ad video", box).forEach((v) => io.observe(v));
  }

  function paintMixed() {
    if (App.paintPage1) return App.paintPage1();      // page1.js owns the Home / Follow / Live layout
    const tab = S.homeTab, key = tab === "following" ? "following" : "recommended";
    const box = $("#feed"), main = App.cacheGet("feed:" + key);
    if (!box || !main) return;
    const followed = new Set(main.map((p) => p.author && p.author.id));
    const mineOnly = (list) => (tab === "following" ? list.filter((p) => followed.has(p.author && p.author.id)) : list);
    const clipFeed = mineOnly(App.cacheGet("feed:clips") || []);
    const comm = mineOnly(App.cacheGet("feed:community") || []).slice(0, 3);
    const seen = new Set();
    const uniq = (list) => list.filter((p) => !seen.has(p.id) && seen.add(p.id));
    const ads = uniq(main.concat(clipFeed).filter((p) => p.is_sponsored));
    const reels = uniq(clipFeed.concat(main).filter((p) => !p.is_sponsored && isReel(p)));
    const rest = uniq(main.filter((p) => !p.is_sponsored && !isReel(p) && p.type !== "community"));
    if (!ads.length && !reels.length && !comm.length && !rest.length) return;   // keep the original empty state
    App.remember(ads.concat(reels, comm, rest));

    let html = ads.length ? adCard(ads.shift()) : "";
    html += reelShelf(reels.splice(0, 4));
    const tunes = [];
    main.concat(clipFeed).forEach((p) => { const t = App.parseMusic(p.music); if (t && t.url && !tunes.some((x) => x.url === t.url)) tunes.push(t); });
    if (tunes.length) html += `<section><h3 class="x-h">${icon("music")}Music</h3><div class="x-carousel hscroll">${tunes.slice(0, 6).map((t) => `<div class="x-tune"><b class="ellipsis">${esc(t.title)}</b><span class="muted small ellipsis">${esc(t.artist || "")}</span>${App.audioChip(t.url, { start: t.start, len: t.len })}</div>`).join("")}</div></section>`;
    if (comm.length) html += `<section><h3 class="x-h">${icon("users")}Communities</h3><div class="x-carousel hscroll">${comm.map((p, i) => commSlide(p, i, comm.length)).join("")}</div></section>`;
    for (let i = 0, block = 0; i < rest.length; i += 3, block++) {
      html += `<div class="grid">${rest.slice(i, i + 3).map((p) => `<div class="x-vbox">${App.vcard(p)}<button type="button" class="x-more" data-action="share" data-id="${esc(p.id)}" aria-label="More">⋮</button></div>`).join("")}</div>`;
      if (block % 2 === 0) html += reelShelf(reels.splice(0, 2));
      else if (ads.length) html += adCard(ads.shift());
    }
    html += reelShelf(reels.splice(0, 2)) + ads.slice(0, 1).map(adCard).join("");
    const live = tab === "live" ? '<p class="muted center x-live">No one is live right now. Here is what to watch meanwhile.</p>' : "";
    box.innerHTML = `<div class="x-feed">${live}${html}</div>`;
    watchAds(box);
  }

  const prevPaint = App.paintFeed;
  App.paintFeed = function () { prevPaint.apply(this, arguments); if (["recommended", "following", "live"].includes(S.homeTab)) paintMixed(); };
  const homeShow = App.routes.home.show;
  App.routes.home.show = function (ctx) { loadExtras(); return homeShow.call(this, ctx); };

  App.actions["x-mute"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const v = $("video", el.closest(".x-ad")); if (!v) return;
    v.muted = !v.muted;
    el.innerHTML = icon(v.muted ? "mute" : "volume"); el.setAttribute("aria-label", v.muted ? "Unmute" : "Mute");
    if (!v.muted) v.play().catch(() => {});
  };
  const ccMap = new WeakMap();
  App.actions["x-cc"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const card = el.closest(".x-ad"), v = $("video", card); if (!v) return;
    if (!ccMap.has(v)) ccMap.set(v, App.attachCC(card, v));
    el.classList.toggle("on", ccMap.get(v).toggle());
  };

  // ============================================================ Music library + docked clipper
  const TABS = [["foryou", "For you"], ["trending", "Trending"], ["saved", "Saved"], ["original", "Original audio"]];
  const TERMS = { foryou: ["Arijit Singh", "Billie Eilish", "lofi chill beats"], trending: ["The Weeknd", "Taylor Swift", "Diljit Dosanjh"] };
  const SCISSORS = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/></svg>';
  const cache = new Map();

  /** v11: full-length sources. Audius (free streaming, no key, whole songs) is tried first, then the
   *  iTunes Search API (30 s previews) as a fallback, so a search always returns something playable. */
  let audiusOk = true;
  async function audiusSearch(q) {
    if (!audiusOk) throw new Error("audius off");
    let res;
    try { res = await fetch("https://api.audius.co/v1/tracks/search?app_name=LokaChat&limit=14&query=" + encodeURIComponent(q)); }
    catch (e) { audiusOk = false; throw e; }
    if (!res.ok) throw new Error("search failed");
    const data = (await res.json()).data || [];
    return data.map((r) => {
      const t = App.safeTrack({
        title: r.title, artist: (r.user && r.user.name) || "",
        url: "https://api.audius.co/v1/tracks/" + r.id + "/stream?app_name=LokaChat",
        cover: (r.artwork && (r.artwork["480x480"] || r.artwork["150x150"])) || "",
      });
      return t && Object.assign(t, { dur: Number(r.duration) || 0 });   // full track length (e.g. 188 s)
    }).filter(Boolean);
  }
  async function itunesTracks(q) {
    const res = await fetch("https://itunes.apple.com/search?media=music&entity=song&limit=12&term=" + encodeURIComponent(q));
    if (!res.ok) throw new Error("search failed");
    return (await res.json()).results.map((r) => {
      const t = App.safeTrack({ title: r.trackName, artist: r.artistName, url: r.previewUrl, cover: r.artworkUrl100 });
      return t && Object.assign(t, { dur: (r.trackTimeMillis || 0) / 1000 });
    }).filter(Boolean);
  }
  /** Multi-source full-length search: Audius -> iTunes. */
  async function search(q) {
    if (cache.has(q)) return cache.get(q);
    let out = [];
    try { out = await audiusSearch(q); } catch (e) { out = []; }
    if (!out.length) { try { out = await itunesTracks(q); } catch (e) { out = await App.itunesSearch(q); } }
    if (out.length) cache.set(q, out);
    return out;
  }
  async function tracksFor(tab) {
    if (tab === "saved") return ((await App.loadAudios()) || []).map((a) => App.safeTrack(a)).filter(Boolean);
    if (tab === "original") {   // sounds people on LokaChat attached to their reels
      const posts = (await api.get("/posts/feed?limit=40&tab=clips")).posts, seen = new Set();
      return posts.map((p) => App.parseMusic(p.music)).filter((t) => t && t.url && !seen.has(t.url) && seen.add(t.url))
        .map((t) => ({ title: t.title, artist: t.artist, url: t.url, cover: t.cover }));
    }
    const lists = await Promise.all(TERMS[tab].map((q) => search(q).catch(() => [])));
    const out = [], seen = new Set();
    for (let i = 0; i < 12; i++) lists.forEach((l) => { const t = l[i]; if (t && !seen.has(t.url)) { seen.add(t.url); out.push(t); } });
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
      return { bars: out.map((x) => Math.max(0.12, x / mx)), dur: buf.duration || 30 };   // v11: full song length, not 30 s
    } catch (e) { return { bars: Array.from({ length: n }, (_, i) => 0.25 + 0.6 * Math.abs(Math.sin(i * 1.7) * Math.cos(i / 5))), dur: 0 }; }
  }

  App.musicLibrary = (opts) => {
    opts = opts || {};
    const canClip = opts.clip !== false;
    let tab = "foryou", list = [], query = "", seq = 0, sel = null, start = 0, len = 15, m = null;
    const saved = (url) => (App.cacheGet("audios") || []).some((a) => a.url === url);
    const play = () => { App.stopChip(); App.playClip({ url: sel.url, start, len: $(".lib10-wave", m.el).hidden ? 0 : len }); };

    const paint = () => {
      const box = $(".lib10-list", m.el); if (!box) return;
      box.innerHTML = list.length ? list.map((t, i) => `<div class="mlib-row ${sel && sel.url === t.url ? "playing" : ""}" data-i="${i}">
        <span class="cv">${t.cover ? img(t.cover) : icon("music")}<span class="eq"><i></i><i></i><i></i></span></span>
        <div class="grow"><b class="ellipsis">${esc(t.title)}</b><div class="muted small ellipsis">${esc(t.artist || "")}${t.dur ? " · " + App.dur(t.dur) : ""}</div></div>
        <button type="button" class="lib10-bm ${saved(t.url) ? "on" : ""}" data-bm aria-label="Save audio" aria-pressed="${saved(t.url)}">${icon("bookmark")}</button></div>`).join("")
        : `<p class="muted small center">${tab === "saved" && !query ? "No saved audios yet." : "No songs found."}</p>`;
    };
    const load = async () => {
      const my = ++seq, box = $(".lib10-list", m.el); if (!box) return;
      $$("[data-tab10]", m.el).forEach((b) => b.classList.toggle("on", !query && b.dataset.tab10 === tab));
      box.innerHTML = '<div class="spinner"></div>';
      try {
        const r = query.length >= 2 ? await search(query) : await tracksFor(tab);
        if (my !== seq) return;
        list = r; paint();
      } catch (e) { if (my === seq) box.innerHTML = `<p class="muted small center">${esc(App.errText(e))}</p>`; }
    };

    m = modal(`<div class="lib10-body"><h3>${esc(opts.title || "Music")}</h3>
      <input class="lib10-q" type="search" placeholder="Search songs or artists" autocomplete="off">
      <div class="lib10-tabs">${TABS.map(([k, l]) => `<button type="button" data-tab10="${k}">${l}</button>`).join("")}</div>
      <div class="lib10-list"></div>
      <div class="lib10-dock" hidden>
        <div class="lib10-wave" hidden><div class="wave" data-noswipe></div><div class="wave-meta"><span class="from"></span><b class="span"></b><span class="to"></span></div></div>
        <div class="lib10-now"><span class="cv"></span><div class="grow"><b class="ellipsis"></b><div class="muted small ellipsis"></div></div>
          ${canClip ? `<button type="button" data-cut aria-label="Trim clip" aria-expanded="false">${SCISSORS}</button>` : ""}
          <button type="button" class="ok" data-ok aria-label="Use this song">${icon("check")}</button></div></div></div>`,
      { cls: "wide stack2 note-win lib10", noFocus: true, onClose: () => App.stopClip() });

    const waveBox = $(".lib10-wave", m.el), wave = $(".wave", waveBox);
    let dur = 30, waveUrl = "", mode = "", grab = 0;
    const layout = () => {
      const win = $(".win", wave); if (!win) return;
      win.style.left = (start / dur) * 100 + "%"; win.style.width = (len / dur) * 100 + "%";
      const bars = $$(":scope > i", wave);
      bars.forEach((el, i) => { const t = ((i + 0.5) / bars.length) * dur; el.classList.toggle("in", t >= start && t <= start + len); });
      $(".from", waveBox).textContent = App.dur(start); $(".to", waveBox).textContent = App.dur(start + len);
      $(".span", waveBox).textContent = Math.round(len) + "s selected";
    };
    const buildWave = async () => {
      const url = sel.url; if (waveUrl === url) { layout(); return; }
      wave.innerHTML = '<div class="spinner"></div>';
      const p = await peaks(url, 48);
      if (!sel || sel.url !== url) return;
      // undecodable: Audius streams are whole songs, iTunes URLs are 30 s previews
      waveUrl = url; dur = Math.max(5, p.dur || (url.includes("audius.co") && sel.dur) || 30); len = Math.min(len, dur); start = Math.min(start, dur - len);
      wave.innerHTML = p.bars.map((b) => `<i style="height:${Math.round(b * 100)}%"></i>`).join("") + '<div class="win"><u class="h l"></u><u class="h r"></u></div>';
      layout();
    };
    const at = (e) => { const r = wave.getBoundingClientRect(); return Math.max(0, Math.min(dur, ((e.clientX - r.left) / r.width) * dur)); };
    const WIN = 600;  // v11: both handles move freely; 600 s matches the server's clip limit
    const drag = (e) => {
      const x = at(e), end = start + len, min = Math.min(5, dur);
      if (mode === "l") { start = Math.max(0, Math.min(x, end - min)); len = Math.min(WIN, end - start); }
      else if (mode === "r") { len = Math.min(WIN, Math.max(min, Math.min(x, dur) - start)); }
      else start = Math.max(0, Math.min(dur - len, x - grab));
      layout();
    };
    wave.addEventListener("pointerdown", (e) => {
      if (waveUrl !== (sel && sel.url)) return;
      const x = at(e), edge = Math.min(dur * 0.07, len / 3);
      mode = Math.abs(x - start) < edge ? "l" : Math.abs(x - start - len) < edge ? "r" : "move";
      grab = x > start && x < start + len ? x - start : len / 2;
      try { wave.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
      drag(e);
    });
    wave.addEventListener("pointermove", (e) => { if (mode) drag(e); });
    const release = () => { if (mode) { mode = ""; play(); } };
    wave.addEventListener("pointerup", release);
    wave.addEventListener("pointercancel", release);

    const select = (t) => {
      sel = t; start = 0; len = 15; waveUrl = "";
      const dock = $(".lib10-dock", m.el); dock.hidden = false;
      $(".lib10-now .cv", dock).innerHTML = t.cover ? img(t.cover) : icon("music");
      $(".lib10-now b", dock).textContent = t.title; $(".lib10-now .muted", dock).textContent = t.artist || "";
      play(); paint();
      if (!waveBox.hidden) buildWave();
    };

    m.el.addEventListener("click", (e) => {
      const tb = e.target.closest("[data-tab10]");
      if (tb) { tab = tb.dataset.tab10; query = ""; $(".lib10-q", m.el).value = ""; load(); return; }
      const row = e.target.closest(".mlib-row");
      if (row) {
        const t = list[Number(row.dataset.i)]; if (!t) return;
        if (e.target.closest("[data-bm]")) { App.toggleAudio({ title: t.title, artist: t.artist, url: t.url, cover: t.cover }).then(paint); paint(); }
        else select(t);
        return;
      }
      const cut = e.target.closest("[data-cut]");
      if (cut) { waveBox.hidden = !waveBox.hidden; cut.setAttribute("aria-expanded", String(!waveBox.hidden)); if (!waveBox.hidden) buildWave(); play(); return; }
      if (e.target.closest("[data-ok]") && sel) {
        const picked = { title: sel.title, artist: sel.artist || "", url: sel.url, cover: sel.cover || "" };
        if (canClip) Object.assign(picked, { start: Math.round(start * 10) / 10, len: Math.round(len * 10) / 10 });
        App.stopClip(); m.close(); if (opts.onPick) opts.onPick(picked);
      }
    });
    $(".lib10-q", m.el).addEventListener("input", App.debounce((e) => { query = e.target.value.trim(); load(); }, 350));
    App.loadAudios().then(paint).catch(() => {});
    load();
    return m;
  };

  // ============================================================ Note composer: Music / Location / GIF / colour
  // Notes store text + a track + a bubble colour (the GIF button adds a sticker; animated GIFs would need a new column).
  const NOTE_COLORS = {
    grey: "#1C202B", magenta: "#9F1239", sky: "#0369A1", violet: "#5B21B6",
    emerald: "#065F46", amber: "#9A3412",
    dual: "linear-gradient(135deg,#0369A1 0%,#FB7185 100%)",
  };
  App.NOTE_COLORS = NOTE_COLORS;
  /** Shared with the note bubbles in Messages: colour key -> CSS background (empty when unknown). */
  App.noteBg = (key) => NOTE_COLORS[key] || "";
  const noteMenu = App.actions["note-menu"];
  App.actions["note-menu"] = async function () {
    await noteMenu.apply(this, arguments);
    const box = $(".modal.note9"), row = box && $(".n9-icons", box);
    if (!box) return;
    // v11: colour palette badge on the bottom-right of the avatar + a hidden color field for the form
    const form = $("form[data-form=note9]", box), av = form && $(".avatar.av-xl", form), bubble = $(".n9-bubble", box);
    const mine = (App.cacheGet("notes") || []).find((n) => n.user.id === S.user.id);
    const start = mine && NOTE_COLORS[mine.color] ? mine.color : "";
    if (form && !$('input[name="color"]', form)) {
      form.insertAdjacentHTML("afterbegin", `<input type="hidden" name="color" value="${esc(start)}">`);
      const colorsRow = `<div class="n9-colors" hidden>${Object.keys(NOTE_COLORS).map((k) => `<button type="button" class="n9-sw ${k}${k === start ? " on" : ""}" data-action="n9-color" data-nc="${k}" aria-label="${k} note colour"></button>`).join("")}</div>`;
      if (av) {
        const wrap = document.createElement("div"); wrap.className = "n9-avwrap";
        av.parentNode.insertBefore(wrap, av); wrap.appendChild(av);
        wrap.insertAdjacentHTML("beforeend", `<button type="button" class="n9-pal" data-action="n9-palette" aria-label="Note colour" aria-expanded="false">🎨</button>`);
        wrap.insertAdjacentHTML("afterend", colorsRow);
      } else if (bubble) bubble.insertAdjacentHTML("afterend", colorsRow);
    }
    if (bubble && start) { bubble.style.background = NOTE_COLORS[start]; bubble.style.borderColor = "transparent"; }
    if (row && !$(".n10-gif", row)) {
      const prompt = $('[data-action="n9-prompt"], .n9-prompt', row); if (prompt) prompt.remove();
      row.insertAdjacentHTML("beforeend", '<button type="button" class="n10-gif" aria-label="Add GIF sticker"><b>GIF</b></button>');
      row.insertAdjacentHTML("afterend", `<div class="n10-stk" hidden>${(App.STICKERS || []).slice(0, 24).map(([e]) => `<button type="button" data-n10="${esc(e)}">${esc(e)}</button>`).join("")}</div>`);
    }
    box.addEventListener("click", (e) => {
      const stk = $(".n10-stk", box), pick = e.target.closest("[data-n10]");
      if (e.target.closest(".n10-gif")) { stk.hidden = !stk.hidden; return; }
      if (!pick) return;
      const input = $(".n9-bubble", box), next = input.value + pick.dataset.n10;
      if (next.length <= 60) input.value = next; else toast("Your note is full", "err");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      stk.hidden = true;
    });
  };
  // v11: tapping the palette badge reveals the swatches; tapping a swatch live-updates the bubble preview + the form value
  App.actions["n9-palette"] = (el) => {
    const box = el.closest(".modal.note9"); if (!box) return;
    const row = $(".n9-colors", box); if (!row) return;
    row.hidden = !row.hidden; el.setAttribute("aria-expanded", String(!row.hidden));
  };
  App.actions["n9-color"] = (el) => {
    const box = el.closest(".modal.note9"); if (!box) return;
    const key = el.dataset.nc, hidden = $('input[name="color"]', box), bubble = $(".n9-bubble", box);
    const val = hidden && hidden.value === key ? "" : key;   // tapping the active swatch again clears the colour
    if (hidden) hidden.value = val;
    const bg = NOTE_COLORS[val];
    if (bubble) { bubble.style.background = bg || ""; bubble.style.borderColor = bg ? "transparent" : ""; }
    $$("[data-nc]", box).forEach((b) => b.classList.toggle("on", b.dataset.nc === val));
  };

  // ============================================================ Search tab labels
  const searchMount = App.routes.search.mount;
  App.routes.search.mount = function (pane) {
    searchMount.apply(this, arguments);
    const label = (f, text) => { const b = $(`#ex-filters [data-f="${f}"]`, pane); if (b) b.textContent = text; };
    label("audios", "Audio");   // v11: Search tabs are All | Users | Reels | Audio
    const q = $("#q", pane); if (q) q.placeholder = "Search";
  };

  // ============================================================ keyboard-safe full-screen chat
  const vv = window.visualViewport, root = document.documentElement;
  if (vv) {
    let atBottom = true;
    document.addEventListener("scroll", (e) => { const t = e.target; if (t && t.id === "msgs") atBottom = t.scrollHeight - t.scrollTop - t.clientHeight < 80; }, true);
    const sync = () => {
      if (vv.scale > 1.01) { root.style.removeProperty("--vvh"); root.style.removeProperty("--vvt"); return; }   // pinch-zoomed
      const stick = atBottom;
      root.style.setProperty("--vvh", vv.height + "px"); root.style.setProperty("--vvt", vv.offsetTop + "px");
      const msgs = $("#msgs");
      if (stick && msgs && document.body.classList.contains("in-chat")) requestAnimationFrame(() => { msgs.scrollTop = msgs.scrollHeight; });
    };
    vv.addEventListener("resize", sync); vv.addEventListener("scroll", sync); sync();
  }

  // ============================================================ History page (grouped by day)
  const SESSION_GAP = 3 * 60 * 1000;
  const dayLabel = (d) => {
    const mid = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((mid(new Date()) - mid(d)) / 86400000);
    return diff === 0 ? "Today" : diff === 1 ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  };
  /** items arrive newest first. Back-to-back reels (no video between, gap <= 3 min) form one session. */
  function groupDays(items) {
    const days = [];
    let session = null, last = 0;
    items.forEach((i) => {
      if (i.post.type === "story") return;
      const at = new Date(i.watched_at), label = dayLabel(at);
      let day = days[days.length - 1];
      if (!day || day.label !== label) { day = { label, sessions: [], videos: [] }; days.push(day); session = null; }
      if (isReel(i.post)) {
        if (session && last - at.getTime() <= SESSION_GAP) session.push(i); else { session = [i]; day.sessions.push(session); }
        last = at.getTime();
      } else { day.videos.push(i); session = null; }
    });
    return days;
  }
  const sessionCard = (s) => `<div class="h10-reel ${s.length > 1 ? "stack" : ""}" data-action="open-post" data-id="${esc(s[0].post.id)}">
    <div class="th">${img(App.postThumb(s[0].post))}${s.length > 1 ? `<span>${s.length} Reels watched</span>` : ""}</div>
    <div class="small ellipsis">${esc(s.length > 1 ? "Swipe session" : s[0].post.title || s[0].post.caption || "Reel")}</div></div>`;
  const videoRow = (i) => `<div class="h10-video" data-action="open-post" data-id="${esc(i.post.id)}">
    <div class="th">${img(App.postThumb(i.post))}${i.duration ? `<div class="hprog"><b style="width:${Math.min(100, (i.position / i.duration) * 100)}%"></b></div>` : ""}</div>
    <div class="grow"><div class="vtitle">${esc(i.post.title || i.post.caption || "Post")}</div><div class="muted small ellipsis">${esc(i.post.author.display_name)}</div></div></div>`;

  App.routes.history = {
    mount(pane) {
      pane.innerHTML = `<div class="page narrow h10"><div class="row h10-head"><button class="icon-btn" data-action="settings-back" aria-label="Back">${icon("back")}</button><h3 class="grow">History</h3></div><div class="h10-body"><div class="spinner"></div></div></div>`;
    },
    async show(ctx) {
      const box = $(".h10-body", ctx.pane); if (!box) return;
      try {
        const { items } = await api.get("/history?limit=200");
        if (ctx.stale()) return;
        items.forEach((i) => App.remember([i.post]));
        const days = groupDays(items);
        box.innerHTML = days.length ? days.map((d) => `<section><h4>${esc(d.label)}</h4>
          ${d.sessions.length ? `<div class="h10-reels hscroll">${d.sessions.map(sessionCard).join("")}</div>` : ""}
          ${d.videos.map(videoRow).join("")}</section>`).join("") : App.emptyBox("clock", "No history yet", "Videos and reels you watch show up here.");
      } catch (e) { box.innerHTML = ""; fail(e, "Couldn't load history"); }
    },
  };
  App.actions["more-history"] = () => { App.closeMenus(); App.go("/history"); };

  // ============================================================ splash: Figma-exported animation, CSS fallback
  window.LokaSplash = (async function splash() {
    const host = $("#splash");
    if (!host || host.hidden) return;
    const fallback = () => host.classList.add("sp-fallback");   // v24: only a static wordmark if the Lottie can't play (the CSS droplet is gone)
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { fallback(); return; }
    const name = "LokaChat · " + (window.matchMedia("(max-width: 767px)").matches ? "Mobile" : "Desktop") + " splash.json";
    try {
      const res = await fetch("assets/" + encodeURIComponent(name));
      if (!res.ok) { fallback(); return; }
      const data = await res.json();
      if (!data || !data.v || !Array.isArray(data.layers)) { fallback(); return; }   // not a Lottie export
      if (!window.lottie) {                                              // index.html already loads lottie-web; only fetch it if that failed
        await new Promise((ok, no) => {
          const s = document.createElement("script");
          s.src = "https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie.min.js";
          s.onload = ok; s.onerror = no; document.head.appendChild(s);
        });
      }
      if (host.hidden || !window.lottie) { fallback(); return; }
      const el = document.createElement("div"); el.className = "sp-lottie"; host.appendChild(el);
      // v24: autoplay is OFF. The animation is revealed and started exactly once, from frame 0, when the SVG is ready.
      const anim = window.lottie.loadAnimation({ container: el, renderer: "svg", loop: false, autoplay: false, animationData: data, rendererSettings: { preserveAspectRatio: "xMidYMid slice" } });
      let started = false;
      const start = () => { if (started) return; started = true; host.classList.add("has-lottie"); anim.goToAndPlay(0, true); };
      // resolve after the single full cycle (safety net = animation length + 2 s, so a broken file can't trap the user on the splash)
      await new Promise((done) => {
        anim.addEventListener("DOMLoaded", start);
        anim.addEventListener("complete", done);
        anim.addEventListener("data_failed", () => { fallback(); done(); });
        const ms = ((data.op - data.ip) / (data.fr || 30)) * 1000;
        setTimeout(() => { if (!started) fallback(); done(); }, Number.isFinite(ms) ? Math.max(5000, ms + 2000) : 8000);
      });
    } catch (e) { fallback(); }
  })();
})();
