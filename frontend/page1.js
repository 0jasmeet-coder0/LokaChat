/* =====================================================================
   LokaChat - page1.js (loaded last)
   Page 1: Home / Follow / Live feed, watch view sheets, advanced miniplayer.
   ===================================================================== */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, icon, avatar, toast, fail, modal } = App;
  const isVid = (p) => (p.mime || "").startsWith("video/");
  const isReel = (p) => App.postFormat ? App.postFormat(p) === "reel" : p.type === "clip" || p.format === "reel";
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } };
  const postOf = (id) => S.postCache.get(id);

  /** A bottom sheet of rows: [icon, label, handler, valueText]. */
  function sheet(title, rows, host) {
    const mr = $("#modal-root"), fs = document.fullscreenElement;
    if (mr && fs && mr.parentNode !== fs) fs.appendChild(mr);
    const m = modal(`<div class="p1-sheet">${title ? `<h3>${esc(title)}</h3>` : ""}${rows.map((r, i) => `<button type="button" class="p1-row" data-i="${i}"><span class="p1-ic">${r[0]}</span><span class="grow">${esc(r[1])}</span><small class="muted">${esc(r[3] || "")}</small></button>`).join("")}</div>`, { cls: "sheet11", noFocus: true });
    if (host && (!fs || host !== fs)) host.appendChild(m.el.parentNode);          // keep inside fullscreen #modal-root when active
    if (App.wireSheet) App.wireSheet(m.el);
    m.el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-i]"); if (!b) return;
      e.stopPropagation(); m.close(); rows[Number(b.dataset.i)][2]();
    });
    return m;
  }

  App.p1Menu = (rows) => sheet("", rows);
  const eyeViews = (n) => `<span class="p1-views">${icon("eye")}${App.num(n)}</span>`;

  // ---------- bottom sheet under the video: slides up, drag down to dismiss ----------
  let openSheet = null;
  App.p1Sheet = ({ title, html, info, cls }) => {
    if (openSheet) openSheet.close(true);
    const el = document.createElement("section"), hash = location.hash, vv = window.visualViewport;
    el.className = "p1-bs " + (cls || "");
    el.setAttribute("role", "dialog"); el.setAttribute("aria-label", title); el.setAttribute("data-noswipe", "");
    el.innerHTML = `<header class="p1-bs-h"><i class="p1-grab"></i><b class="grow">${esc(title)}</b>${info ? `<button type="button" data-bs="info" aria-label="About">${icon("info")}</button>` : ""}<button type="button" data-bs="close" aria-label="Close">${icon("close")}</button></header><div class="p1-bs-b">${html || ""}</div>`;
    const stage = S.route === "watch" && $("#w-stage"), r = stage && stage.getBoundingClientRect(), vh = window.innerHeight;
    if (r && r.bottom > 80 && r.bottom < vh * 0.65) Object.assign(el.style, { top: r.bottom + "px", left: r.left + "px", width: r.width + "px", right: "auto", margin: "0", maxWidth: "none" });
    else el.style.top = vh * 0.3 + "px";
    const head = $(".p1-bs-h", el), body = $(".p1-bs-b", el);
    const kb = () => { el.style.bottom = Math.max(0, window.innerHeight - vv.height - vv.offsetTop) + "px"; };   // stay above the keyboard
    const onHash = () => { if (location.hash !== hash) close(true); };
    const onKey = (e) => { if (e.key === "Escape" && !App.topModal()) close(); };
    function close(now) {
      if (openSheet && openSheet.el === el) openSheet = null;
      window.removeEventListener("hashchange", onHash); document.removeEventListener("keydown", onKey);
      if (vv) vv.removeEventListener("resize", kb);
      el.classList.remove("open");
      if (now) el.remove(); else setTimeout(() => el.remove(), 300);
    }
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-bs]"); if (!b) return;
      if (b.dataset.bs === "close") close();
      else modal(`<h3>${esc(title)}</h3><p class="muted">${esc(info)}</p>`, { noFocus: true });
    });
    let y0 = null, dy = 0;
    const start = (y) => { y0 = y; dy = 0; };
    const move = (y) => { dy = Math.max(0, y - y0); el.style.transition = "none"; el.style.transform = `translateY(${dy}px)`; };
    const end = () => { if (y0 === null) return; y0 = null; el.style.transition = el.style.transform = ""; if (dy > 90) close(); dy = 0; };
    head.addEventListener("pointerdown", (e) => { if (e.target.closest("button")) return; start(e.clientY); try { head.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } });
    head.addEventListener("pointermove", (e) => { if (y0 !== null) move(e.clientY); });
    head.addEventListener("pointerup", end); head.addEventListener("pointercancel", end);
    // the content drags the sheet too, but only when it is already scrolled to the top
    body.addEventListener("touchstart", (e) => {
      const sc = e.target.closest(".cm-list, .p1-bs-b");
      if (!e.target.closest("form, input") && sc && sc.scrollTop <= 0) start(e.touches[0].clientY);
    }, { passive: true });
    body.addEventListener("touchmove", (e) => {
      if (y0 === null) return;
      const y = e.touches[0].clientY;
      if (y <= y0 && !dy) { y0 = null; return; }
      e.preventDefault(); move(y);
    }, { passive: false });
    body.addEventListener("touchend", end); body.addEventListener("touchcancel", end);
    window.addEventListener("hashchange", onHash); document.addEventListener("keydown", onKey);
    if (vv) vv.addEventListener("resize", kb);
    document.body.appendChild(el);
    void el.offsetHeight; el.classList.add("open");
    openSheet = { el, body, close };
    return openSheet;
  };

  // ============================================================ feed
  const adCard = (p, eager) => `<article class="p1-ad x-ad">
    <div class="p1-media" data-action="open-post" data-id="${esc(p.id)}">${isVid(p)
      ? `<video data-auto src="${esc(p.media_url)}" poster="${esc(App.cdnUrl ? App.cdnUrl(p.poster_url || "") : (p.poster_url || ""))}" muted loop playsinline preload="metadata"></video>`
      : `<img src="${esc(App.postThumb(p))}" alt="" loading="${eager ? "eager" : "lazy"}" decoding="async"${eager ? ' fetchpriority="high"' : ""}>`}<div class="vp-cc"></div></div>
    ${isVid(p) ? pills() : ""}
    <div class="p1-foot">${avatar(p.author, "s", null, null, { eager })}<div class="grow"><b class="ellipsis">${esc(p.title || p.caption || "Sponsored")}</b>
      <div class="muted small ellipsis">Sponsored · ${esc(p.author.display_name)}</div></div>${App.adCta(p)}</div></article>`;

  function pills() {
    return `<div class="p1-pills"><button type="button" data-action="p1-mute" aria-label="Unmute">${icon("mute")}</button><button type="button" data-p="cc" data-action="p1-cc" aria-label="Captions">CC</button></div>`;
  }

  const videoCard = (p, eager) => `<article class="p1-card x-ad">
    <div class="p1-media" data-action="open-post" data-id="${esc(p.id)}">${isVid(p)
      ? `<video data-auto ${p.poster_url ? `poster="${esc(App.cdnUrl ? App.cdnUrl(p.poster_url) : p.poster_url)}" preload="none"` : 'preload="metadata"'} src="${esc(p.media_url)}" muted loop playsinline></video>`
      : `<img src="${esc(App.postThumb(p))}" alt="" loading="${eager ? "eager" : "lazy"}" decoding="async">`}<div class="vp-cc"></div>
      ${p.duration ? `<span class="p1-dur">${App.dur(p.duration)}</span>` : ""}</div>
    ${isVid(p) ? pills() : ""}
    <div class="p1-meta"><span data-action="open-profile" data-user="${esc(p.author.username)}">${avatar(p.author, "s", null, null, { eager })}</span>
      <div class="grow" data-action="open-post" data-id="${esc(p.id)}"><b>${esc(p.title || p.caption || "Untitled")}</b>
        <div class="muted small p1-line"><span class="ellipsis">${esc(p.author.display_name)}${App.verifiedBadge(p.author)}</span>${eyeViews(p.views)}<span>${App.timeAgo(p.created_at)}</span></div></div>
      <div class="p1-acts">${App.likeBtn(p)}<button class="chip-btn" data-action="comments" data-id="${esc(p.id)}" aria-label="Comments">${icon("comment")}</button>
        ${App.saveBtn(p)}<button class="chip-btn" data-action="p1-reel-menu" data-id="${esc(p.id)}" aria-label="More">${icon("more")}</button></div></div></article>`;

  const V_DOTS = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5.5" r="1.75"/><circle cx="12" cy="12" r="1.75"/><circle cx="12" cy="18.5" r="1.75"/></svg>';
  const reelCard = (p, idx, eager) => `<div class="p1-reel" data-action="open-post" data-id="${esc(p.id)}">${App.postThumb(p) ? `<img src="${esc(App.postThumb(p))}" alt="" loading="${eager && idx < 2 ? "eager" : "lazy"}" decoding="async">` : `<video src="${esc(p.media_url)}#t=0.1" muted preload="metadata"></video>`}
    <button type="button" class="p1-dots" data-action="p1-reel-menu" data-id="${esc(p.id)}" aria-label="Reel options">${V_DOTS}</button>
    <div class="p1-reel-meta"><b>${esc(p.title || p.caption || "")}</b></div></div>`;

  /** Takes up to `want` reels off the list. */
  function reelShelf(list, want = 4, eager = false) {
    const n = Math.min(want, list.length);
    if (n < 2) return "";
    return `<section class="p1-shelf"><div class="p1-shelf-h">${icon("clips")}<b class="grow">Reels</b><button type="button" class="p1-dots" data-action="p1-shelf-menu" aria-label="Reels options">${icon("more")}</button></div>
      <div class="p1-reels">${list.splice(0, n).map((p, i) => reelCard(p, i, eager)).join("")}</div></section>`;
  }

  const communitySlide = (p) => `<article class="x-comm card" data-dbl="like-post" data-id="${esc(p.id)}"><div class="row">${avatar(p.author, "s")}<b class="grow">${esc(p.author.display_name)}${App.verifiedBadge(p.author)}</b></div>
    ${p.title ? `<b>${esc(p.title)}</b>` : ""}${p.caption ? `<p class="x-text">${esc(p.caption)}</p>` : ""}${p.media_url ? `<img class="x-img" src="${esc(App.cdnUrl ? App.cdnUrl(p.media_url) : p.media_url)}" alt="" loading="lazy" decoding="async">` : ""}
    <div class="row">${App.likeBtn(p)}<button class="chip-btn" data-action="comments" data-id="${esc(p.id)}" aria-label="Comments">${icon("comment")}</button></div></article>`;

  const reelFillRequested = new WeakSet();
  // Top-up pool for the 2x2 Reels shelf: filled from the clips + explore feeds when the Home slice has < 4 reels.
  let reelTopUp = [], reelTopUpAt = 0, reelTopUpBusy = false;
  function topUpReels() {
    if (reelTopUpBusy || Date.now() - reelTopUpAt < 60000) return;
    reelTopUpBusy = true;
    Promise.allSettled(["clips", "explore"].map((t) => api.get("/posts/feed?limit=40&tab=" + t))).then((rs) => {
      const posts = rs.flatMap((r) => (r.status === "fulfilled" && r.value && Array.isArray(r.value.posts) ? r.value.posts : []));
      const before = reelTopUp.length;
      try { App.remember(posts); } catch (e) { /* ignore */ }
      reelTopUp = posts.filter((p) => !p.is_sponsored && isReel(p));
      reelTopUpAt = Date.now(); reelTopUpBusy = false;
      if (reelTopUp.length !== before && S.route === "home") App.paintPage1(true);
    });
  }
  App.paintPage1 = (forcePaint) => {
    const tab = S.homeTab, key = tab === "following" ? "following" : "recommended";
    const box = $("#feed"), main = App.cacheGet("feed:" + key);
    if (!box || !main) return;
    const fewer = !!read("loka_fewer_reels", false);
    const sig = [
      tab,
      App.cacheFetchedAt ? App.cacheFetchedAt("feed:" + key) : main.length,
      App.cacheFetchedAt ? App.cacheFetchedAt("feed:clips") : 0,
      App.cacheFetchedAt ? App.cacheFetchedAt("feed:community") : 0,
      fewer ? 1 : 0,
      main.length,
      main[0] ? main[0].id : "",
      reelTopUp.length,
    ].join("|");
    if (!forcePaint && box._p1Sig === sig && $(".p1-feed", box)) return;
    box._p1Sig = sig;
    const followed = new Set(main.map((p) => p.author && p.author.id));
    const mineOnly = (l) => (tab === "following" ? l.filter((p) => followed.has(p.author && p.author.id)) : l);
    const hidden = new Set(read("loka_hidden_posts", [])), seen = new Set();
    const uniq = (l) => l.filter((p) => !hidden.has(p.id) && !seen.has(p.id) && seen.add(p.id));
    const clips = App.cacheGet("feed:clips") || [];
    const comm = uniq(mineOnly(App.cacheGet("feed:community") || [])).slice(0, 3);
    const ads = uniq(main.concat(clips).filter((p) => p.is_sponsored));
    const isShelfReel = (p) => p && !p.is_sponsored && isReel(p);
    const reels = uniq(clips.concat(main).filter(isShelfReel));
    if (reels.length < 4) {   // top up from every other cached source so the 2x2 grid is full whenever 4 reels exist
      const pool = [].concat(App.cacheGet("explore") || [], App.cacheGet("feed:recommended") || [], App.cacheGet("feed:following") || [], reelTopUp);
      reels.push(...uniq(pool.filter(isShelfReel)));
    }
    if (reels.length < 4) {
      if (!reelFillRequested.has(main) && App.loadFeedTab) {
        reelFillRequested.add(main);
        App.loadFeedTab("clips", true).catch(() => {});
      }
      topUpReels();
    }
    const videos = uniq(main.filter((p) => !p.is_sponsored && !isReel(p) && p.type !== "community"));
    if (!ads.length && reels.length < 2 && !comm.length && !videos.length) { box._p1Sig = ""; return; }   // keep the empty state
    App.remember(ads.concat(reels, comm, videos));

    let html = ads.length ? adCard(ads.shift(), true) : "";
    html += document.getElementById("v28-ad-slot") ? '<div class="v28-ad-slot home-ad-slot" data-placement="home"></div>' : '<div id="v28-ad-slot" class="v28-ad-slot home-ad-slot" data-placement="home"></div>';
    if (tab === "live") html += '<p class="muted center p1-note">No one is live right now. Here is what to watch meanwhile.</p>';
    html += reelShelf(reels, 4, true);
    const tunes = [];
    main.concat(clips).forEach((p) => { const t = App.parseMusic(p.music); if (t && t.url && !tunes.some((x) => x.url === t.url)) tunes.push(t); });
    if (tunes.length) html += `<section class="p1-box"><h3 class="x-h">${icon("music")}Music</h3><div class="x-carousel hscroll">${tunes.slice(0, 6).map((t) => `<div class="x-tune"><b class="ellipsis">${esc(t.title)}</b><span class="muted small ellipsis">${esc(t.artist || "")}</span>${App.audioChip(t.url, { start: t.start, len: t.len })}</div>`).join("")}</div></section>`;
    if (comm.length) html += `<section class="p1-box"><h3 class="x-h">${icon("users")}Communities</h3><div class="x-carousel hscroll">${comm.map(communitySlide).join("")}</div></section>`;
    for (let i = 0, block = 0; i < videos.length; i += 3, block++) {
      html += `<div class="p1-grid">${videos.slice(i, i + 3).map((v, vi) => videoCard(v, block === 0 && vi === 0)).join("")}</div>`;
      if (block % 2 === 0 && !fewer) html += reelShelf(reels, 4, false);
      else if (ads.length) html += adCard(ads.shift(), false);
    }
    box.innerHTML = `<div class="p1-feed">${html}</div>`;
    watch(box);
  };

  // Inline autoplay is restricted to the middle of the viewport.
  let io = null, frame = 0, current = null, userPlay = null;
  const candidates = new Set(), inBand = new WeakSet();
  const muteLabel = (v) => {
    const b = $('[data-action="p1-mute"]', v.closest(".x-ad")); if (!b) return;
    b.innerHTML = icon(v.muted ? "mute" : "volume"); b.setAttribute("aria-label", v.muted ? "Unmute" : "Mute");
  };
  function pick() {
    let best = null, dist = Infinity;
    candidates.forEach((v) => {
      if (!v.isConnected || S.route !== "home" || document.hidden) return;
      const b = (v.closest(".p1-card, .p1-ad") || v).getBoundingClientRect();
      const center = b.top + b.height / 2, d = Math.abs(center - window.innerHeight / 2);
      if (b.height && (!io || inBand.has(v)) && center >= window.innerHeight * 0.30 && center <= window.innerHeight * 0.70 && d < dist) {
        best = v; dist = d;
      }
    });
    current = best;
    if (userPlay && userPlay !== best) userPlay = null;
    candidates.forEach((v) => {
      if (v === best) { if (v.paused) { v.muted = true; muteLabel(v); v.play().catch(() => {}); } }
      else if (!v.paused) v.pause();
    });
  }
  const later = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; pick(); });
  };
  function watch(box) {
    if (io) io.disconnect();
    candidates.forEach((v) => v.pause());
    candidates.clear(); current = null;
    io = window.IntersectionObserver
      ? new IntersectionObserver((es) => { es.forEach((en) => { if (en.isIntersecting) inBand.add(en.target); else { inBand.delete(en.target); if (en.target === current) en.target.pause(); } }); later(); }, { rootMargin: "-28% 0px -28% 0px", threshold: 0 })
      : null;
    $$("video[data-auto]", box).forEach((v) => { candidates.add(v); if (io) io.observe(v); });
    later();
  }
  document.addEventListener("scroll", () => { if (S.route === "home") { pick(); later(); } }, { capture: true, passive: true });
  window.addEventListener("resize", later);
  document.addEventListener("visibilitychange", pick);
  // Catch-all: only pick() (middle band) or an explicit unmute tap may start a Home feed video; anything else is paused at once.
  document.addEventListener("play", (e) => {
    const v = e.target;
    if (!(v instanceof HTMLVideoElement) || !v.hasAttribute("data-auto") || S.route !== "home" || !candidates.has(v)) return;
    if (v !== current && v !== userPlay) v.pause();
  }, true);
  window.addEventListener("hashchange", () => $$("#feed video").forEach((v) => v.pause()));

  App.actions["p1-mute"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const v = $("video", el.closest(".x-ad")); if (!v) return;
    v.muted = !v.muted; muteLabel(v); if (!v.muted) { userPlay = v; v.play().catch(() => {}); }
  };
  const ccMap = new WeakMap();
  App.actions["p1-cc"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const card = el.closest(".x-ad"), v = $("video", card); if (!v) return;
    if (!ccMap.has(v)) ccMap.set(v, App.attachCC(card, v));
    el.classList.toggle("on", ccMap.get(v).toggle());
  };

  App.actions["p1-shelf-menu"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const fewer = !!read("loka_fewer_reels", false);
    sheet("", [[icon("ban"), fewer ? "Show more Reels" : "Show fewer Reels", () => { write("loka_fewer_reels", !fewer); App.paintPage1(); toast(fewer ? "Showing more Reels" : "You'll see fewer Reels"); }]]);
  };
  App.actions["p1-reel-menu"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const id = el.dataset.id, p = postOf(id);
    sheet("", [
      [icon("share"), "Share", () => App.actions.share({ dataset: { id }, closest: () => null }, { stopPropagation() {}, preventDefault() {} })],
      [icon("ban"), "Not interested", () => { write("loka_hidden_posts", read("loka_hidden_posts", []).concat(id).slice(-300)); App.paintPage1(); toast("Hidden from your feed"); }],
      [icon("comment"), "Send feedback", async () => {
        const text = (window.prompt("Your feedback about this post (sent to moderators)") || "").trim(); if (!text) return;
        try { await api.post("/users/report", { target_type: "post", target_id: id, reason: "other", details: "[Feedback] " + text.slice(0, 900) }); toast("Feedback sent"); }
        catch (e) { fail(e, "Couldn't send feedback"); }
      }],
      [icon("flag"), "Report", () => App.actions.report({ dataset: { type: "post", id, label: (p && p.title) || "this post" } })],
    ]);
  };

  // ============================================================ watch view layout
  const commentsKey = (id) => "comments:" + id;
  App.paintCommentPreview = (id) => {
    const box = $(`[data-cprev="${id}"]`); if (!box) return;
    const all = App.cacheGet(commentsKey(id)) || [], c = all.find((x) => x.pinned) || all[0];
    $(".p1-cprev-n", box).textContent = App.num(all.length);
    $(".p1-cprev-b", box).innerHTML = c ? `${avatar(c.author || {}, "xs")}<span class="ellipsis">${esc(c.body || "GIF")}</span>` : '<span class="muted">Add a comment...</span>';
  };

  App.layoutWatch1 = (pane, p) => {
    const old = $(".w-desc", pane), comments = $("#w-comments", pane), meta = $(".w-meta", pane), acts = $(".w-actions", pane);
    const follow = $('[data-action="follow"]', meta);
    if (follow) {
      follow.classList.remove("btn"); follow.classList.add("pill-follow", "p1-follow");
      follow.dataset.labels = "Follow|Following";
      follow.textContent = follow.dataset.following === "1" ? "Following" : "Follow";
    }
    const isMe = !!(p.author && (p.author.is_me || (S.user && p.author.id === S.user.id)));
    const isVidPost = p.type === "video" || p.type === "clip" || p.type === "live" || /\.(mp4|webm|mov|m4v|m3u8)(\?|$)/i.test(p.media_url || "");
    const download = $('[data-action="download-post"]', acts), del = $('[data-action="delete-post"]', acts);
    const save = $('[data-action*="save"]', acts);
    if (download) download.remove();
    const more = document.createElement("button");
    more.type = "button"; more.className = "chip-btn"; more.innerHTML = icon("more"); more.setAttribute("aria-label", "More");
    const tray = document.createElement("div"); tray.className = "p1-tray"; tray.hidden = true;
    if (del) tray.appendChild(del);          // stays hidden; clicked from the sheet so delegation still sees it
    if (save) tray.appendChild(save);
    const svg = (d) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round">${d}</svg>`;
    const shareBtn = $('[data-action="share"]', acts);
    if (shareBtn) {
      shareBtn.setAttribute("aria-label", "Share");
      shareBtn.innerHTML = svg('<path d="M13 5l8 7-8 7v-4c-5 0-8 1-10 4 0-6 4-10 10-10V5z"/>');
    }
    // 5-icon YouTube row: Like, Dislike, Share, AI Sparkle (✦), ••• (Download/Save/Promote/Report/Delete inside •••)
    more.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const rows = [];
      if (isVidPost && p.allow_download !== false) {
        rows.push([svg('<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>'), "Download", () => App.actions["download-post"]({ dataset: { id: p.id } })]);
      }
      if (save) rows.push([svg('<path d="M6 3h12v18l-6-4-6 4z"/>'), "Save", () => save.click()]);
      if (isMe && App.actions["v15-promote"]) {
        rows.push([svg('<path d="M3 10v4h4l9 5V5l-9 5zM19 9a4 4 0 0 1 0 6M7 14l1 6h3"/>'), "Promote", () => App.actions["v15-promote"]()]);
      }
      rows.push([svg('<path d="M5 21V4h12l-2 4 2 4H5"/>'), "Report", () => App.actions.report({ dataset: { type: "post", id: p.id, label: "this video" } })]);
      if (del) rows.push([icon("trash"), "Delete", () => del.click()]);
      sheet("", rows);
    });
    const like = $('[data-action="like"] .ic use', acts);
    if (like) like.setAttribute("href", "#i-thumbup");
    if (!$(".v13-spark, .v21-spark", acts)) {
      const spark = document.createElement("button");
      spark.type = "button"; spark.className = "chip-btn v21-spark";
      spark.dataset.action = "v13-ask"; spark.dataset.id = p.id;
      spark.setAttribute("aria-label", "Ask AI");
      spark.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c.9 5.6 4.4 9.1 10 10-5.6.9-9.1 4.4-10 10-.9-5.6-4.4-9.1-10-10 5.6-.9 9.1-4.4 10-10z"/></svg>';
      acts.appendChild(spark);
    }
    // one row: avatar + Subscribe on the left, bare borderless icons on the right
    acts.appendChild(more); acts.classList.add("p1-actrow"); meta.appendChild(acts); meta.classList.add("p1-creator"); meta.after(tray);
    meta.insertAdjacentHTML("beforebegin", `<div class="p1-sub"><span class="p1-handle" data-action="open-profile" data-user="${esc(p.author.username)}">@${esc(p.author.username)}</span><span><span data-likes="${esc(p.id)}">${App.num(p.likes)}</span> likes</span><span>${App.num(p.views)} views</span><span>${App.timeAgo(p.created_at)}</span><button type="button" data-action="p1-desc" data-id="${esc(p.id)}">...more</button></div>`);
    if (old) old.remove();
    comments.className = "p1-cprev";
    comments.dataset.cprev = p.id;
    comments.innerHTML = `<button type="button" class="p1-card0" data-action="comments" data-id="${esc(p.id)}"><span><b>Comments</b> <span class="muted p1-cprev-n">${App.num(p.comments)}</span></span><span class="p1-cprev-b muted">Loading...</span></button>`;
    App.swr(commentsKey(p.id), async () => (await api.get(`/posts/${p.id}/comments`)).comments, () => App.paintCommentPreview(p.id), { fresh: 8000 })
      .then(() => App.paintCommentPreview(p.id)).catch(() => {});
  };

  App.actions["p1-desc"] = (el) => {
    const p = postOf(el.dataset.id); if (!p) return;
    const date = new Date(p.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    const box = (v, l) => `<div><b>${esc(String(v))}</b><span class="muted small">${l}</span></div>`;
    const m = App.p1Sheet({ title: "Description", html: `<div class="p1-sheet"><b>${esc(p.title || "Untitled")}</b>
      <div class="p1-stats">${box(App.num(p.likes), "Likes")}${box(App.num(p.views), "Views")}${box(date, "Date")}</div>
      <div class="p1-desc clamp">${p.caption ? esc(p.caption) : '<span class="muted">No description.</span>'}</div>
      ${p.caption && p.caption.length > 140 ? '<button type="button" class="link-btn" data-more>See more</button>' : ""}
      ${p.music ? `<div class="muted small p1-views">${icon("music")}${esc(App.musicLabel(p.music))}</div>` : ""}
      <button type="button" class="btn block" data-transcript>Transcript</button><div class="p1-transcript muted small" hidden></div>
      <div class="row">${avatar(p.author, "s")}<b class="grow">${esc(p.author.display_name)}</b><button type="button" class="btn sm" data-action="open-profile" data-user="${esc(p.author.username)}">View channel</button></div></div>` });
    const more = $("[data-more]", m.el);
    if (more) more.addEventListener("click", () => { more.textContent = $(".p1-desc", m.el).classList.toggle("clamp") ? "See more" : "Show less"; });
    $("[data-transcript]", m.el).addEventListener("click", () => {
      const out = $(".p1-transcript", m.el), v = $("#w-stage video");
      const tracks = v ? Array.from(v.textTracks || []) : [];
      tracks.forEach((t) => { if (t.mode === "disabled") t.mode = "hidden"; });
      const lines = tracks.flatMap((t) => Array.from(t.cues || []).map((c) => c.text));
      out.hidden = false; out.textContent = lines.length ? lines.join(" ") : "No transcript is available for this video.";
    });
  };

  // ============================================================ player: top controls, settings sheet, lock
  App.enhancePlayer = (player, p, minimize) => {
    const root = player.el, v = player.video;
    if (root.dataset.p1on) return;
    root.dataset.p1on = "1";   // not data-p1: the click handler's closest("[data-p1]") would match the root and swallow every tap
    const top = $(".vp-top", root), gear = $(".vp-gear", root);
    gear.removeAttribute("data-p"); gear.dataset.p1 = "settings";
    let auto = !!read("loka_autoplay", true);
    top.insertAdjacentHTML("afterbegin", `<button type="button" class="p1-tb p1-down" data-p1="down" aria-label="Minimize"><svg class="ic"><use href="#i-chevron-down"/></svg></button><span class="grow"></span>
      <button type="button" class="p1-auto ${auto ? "on" : ""}" data-p1="auto" role="switch" aria-checked="${auto}" aria-label="Autoplay next"><i></i></button>
      <button type="button" class="p1-tb" data-p="pip" aria-label="Picture in picture">${icon("pip")}</button>
      <button type="button" class="p1-tb" data-p="cc" aria-label="Captions">CC</button>`);
    root.insertAdjacentHTML("beforeend", `<div class="p1-lock" data-nodbl hidden><button type="button" data-p1="unlock">${icon("lock")} Tap to unlock</button></div>`);
    const lock = $(".p1-lock", root);

    const press = (sel) => { const b = $(sel, root); if (b) b.click(); };
    const host = () => (document.fullscreenElement === root ? root : null);
    const choose = (title, items) => sheet(title, items.map(([label, sel, on]) => [on ? icon("check") : "", label, () => press(sel)]), host());
    const settings = () => sheet("", [
      [icon("gear"), "Quality", () => choose("Quality", $$(".vp-menu [data-p=q]", root).map((b) => [b.textContent.trim(), `.vp-menu [data-q="${b.dataset.q}"]`, b.classList.contains("on")]))],
      [icon("speed"), "Playback speed", () => choose("Playback speed", $$(".vp-menu [data-p=speed]", root).map((b) => [b.textContent.trim(), `.vp-menu [data-s="${b.dataset.s}"]`, b.classList.contains("on")])), v.playbackRate + "x"],
      ["CC", "Captions", () => press('.vp-top [data-p="cc"]')],
      [icon("headphones"), "Audio Track", () => (App.pickAudioTrack ? App.pickAudioTrack(p, host()) : toast("This video has one audio track")), "Original"],
      [icon("lock"), "Lock screen", () => { lock.hidden = false; root.classList.add("p1-locked"); }],
      [icon("more"), "More", () => sheet("More", [
        [icon(v.muted ? "mute" : "volume"), v.muted ? "Unmute" : "Mute", () => { v.muted = !v.muted; }],
        [icon("loop"), v.loop ? "Turn loop off" : "Loop video", () => { v.loop = !v.loop; }],
        [icon("flag"), "Report", () => App.actions.report({ dataset: { type: "post", id: p.id, label: p.title || "this video" } })],
      ], host())],
    ], host());

    // capture phase: runs before the player's own click handler
    root.addEventListener("click", (e) => {
      const b = e.target.closest("[data-p1]");
      if (!root.classList.contains("p1-locked") && !b) return;
      e.stopPropagation();
      const k = b && b.dataset.p1;
      if (k === "unlock") { lock.hidden = true; root.classList.remove("p1-locked"); }
      else if (k === "settings") settings();
      else if (k === "down") { if (document.fullscreenElement) document.exitFullscreen(); minimize(); }
      else if (k === "auto") { auto = !auto; write("loka_autoplay", auto); b.classList.toggle("on", auto); b.setAttribute("aria-checked", String(auto)); toast("Autoplay next " + (auto ? "on" : "off")); }
    }, true);
    ["pointerdown", "pointerup", "dblclick"].forEach((type) => root.addEventListener(type, (e) => { if (root.classList.contains("p1-locked")) e.stopPropagation(); }, true));
    // v28.5: 2.5 s "Up next" pill, then the first video in the Next Up list
    let upTimer = 0, upPill = null;
    const cancelNext = () => { clearTimeout(upTimer); if (upPill) { upPill.remove(); upPill = null; } };
    v.addEventListener("ended", () => {
      cancelNext();
      if (!auto || v.loop || S.route !== "watch" || root.classList.contains("v9-float")) return;
      const next = (App.cacheGet("feed:recommended") || []).find((x) => x.id !== p.id && x.type !== "community" && isVid(x));
      if (!next) return;
      upPill = document.createElement("div");
      upPill.className = "v285-upnext"; upPill.setAttribute("data-nodbl", ""); upPill.setAttribute("role", "status");
      upPill.innerHTML = `<span>Up next...</span><b class="ellipsis">${esc(next.title || "")}</b><button type="button">Cancel</button>`;
      $("button", upPill).addEventListener("click", (e) => { e.stopPropagation(); cancelNext(); });
      root.appendChild(upPill);
      upTimer = setTimeout(() => {
        cancelNext();
        if (auto && S.route === "watch" && root.isConnected && !root.classList.contains("v9-float") && location.hash.split("?")[0] === "#/watch/" + p.id) App.go("/watch/" + next.id);
      }, 2500);
    });
    ["play", "seeking", "emptied"].forEach((type) => v.addEventListener(type, cancelNext));

    // v28.5: press and hold (250 ms) = 2x; letting go restores 1x and opens the options sheet
    const badge = document.createElement("div");
    badge.className = "v285-2x"; badge.textContent = "2x Speed"; badge.hidden = true;
    root.appendChild(badge);
    const NO_HOLD = "button, input, a, .vp-pop, #modal-root, .modal-back, #v29-save-toast, .vp-bar, .vp-top, .mini-ctl, .ad-layer, .p1-lock, .v285-upnext";
    let hold = null, heldAt = 0;
    const release = (open, e) => {
      if (!hold) return;
      const fast = hold.fast;
      clearTimeout(hold.timer); hold = null;
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
      window.removeEventListener("pointermove", onMove, true);
      if (!fast) return;
      heldAt = Date.now();
      v.playbackRate = 1; badge.hidden = true;
      const label = $("[data-m=speed]", root); if (label) label.textContent = "1x";
      $$("[data-p=speed]", root).forEach((x) => x.classList.toggle("on", x.dataset.s === "1"));
      if (e) e.stopPropagation();
      if (e && e.pointerType === "mouse") {            // the click that trails a mouse hold must not pause the video
        const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
        window.addEventListener("click", eat, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", eat, true), 50);
      }
      if (open) setTimeout(() => { if (root.isConnected && S.route === "watch") settings(); }, 60);
    };
    const onUp = (e) => { if (hold && e.pointerId === hold.id) release(true, e); };
    const onCancel = (e) => { if (hold && e.pointerId === hold.id) release(false); };
    const onMove = (e) => {
      if (!hold || e.pointerId !== hold.id) return;
      if (hold.fast) e.stopPropagation();              // no swipe gesture while holding
      else if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) release(false);
    };
    root.addEventListener("pointerdown", (e) => {
      if (hold || e.button || v.paused || root.classList.contains("mini") || root.classList.contains("p1-locked") || e.target.closest(NO_HOLD)) return;
      hold = { id: e.pointerId, x: e.clientX, y: e.clientY, fast: false };
      hold.timer = setTimeout(() => {
        if (!hold) return;
        if (v.paused || !root.isConnected) { release(false); return; }
        hold.fast = true; v.playbackRate = 2; badge.hidden = false;
      }, 250);
      window.addEventListener("pointerup", onUp, true);
      window.addEventListener("pointercancel", onCancel, true);
      window.addEventListener("pointermove", onMove, true);
    });
    // a released hold is not a tap: no control toggle, no double-tap like
    root.addEventListener("touchend", (e) => { if (Date.now() - heldAt < 100) { e.preventDefault(); e.stopPropagation(); } }, { passive: false });
    root.addEventListener("contextmenu", (e) => { if (hold || Date.now() - heldAt < 600) e.preventDefault(); });
    v.addEventListener("emptied", () => release(false));
    miniplayer(root, v);
  };

  // ============================================================ miniplayer: progress line + pinch resize (drag/tuck owned by watch.js when v31Mini)
  function miniplayer(root, v) {
    const ctl = $(".mini-ctl", root);
    ctl.insertAdjacentHTML("beforeend", '<i class="p1-prog"><b></b></i><span class="p1-arrow" role="button" aria-label="Show player"><svg class="ic"><use href="#i-chevron-down"/></svg></span>');
    v.addEventListener("timeupdate", () => { $(".p1-prog b", ctl).style.width = (v.duration ? (v.currentTime / v.duration) * 100 : 0) + "%"; });

    const tucked = () => root.classList.contains("p1-tuck-l") || root.classList.contains("p1-tuck-r");
    let pinch = null, swallow = 0;

    // v31.7: watch.js owns drag, corner snap, tuck, and untuck via translate3d
    if (root.dataset.v31Mini === "1") {
      root.p1Tuck = (side) => { if (root._miniTuck) root._miniTuck(side); };
    } else {
      const reset = () => { root.classList.remove("p1-tuck-l", "p1-tuck-r"); };
      const clearPos = () => { root.style.left = root.style.right = root.style.top = root.style.bottom = ""; };
      function tuck(side) {
        const top = Math.max(8, Math.min(root.getBoundingClientRect().top, window.innerHeight - 120 - App.navClear()));
        swallow = Date.now();
        v.pause();
        reset(); clearPos(); root.style.top = top + "px"; root.style.bottom = "auto";
        root.classList.add("p1-tuck-" + side);
      }
      function untuck() {
        const left = root.classList.contains("p1-tuck-l"), top = parseFloat(root.style.top) || 80;
        root.style.transition = "none";
        reset(); clearPos();
        void root.offsetWidth;
        const w = root.offsetWidth || 220, h = root.offsetHeight || 124;
        const x = left ? 12 : window.innerWidth - w - 12;
        root.style.left = Math.max(12, Math.min(x, window.innerWidth - w - 12)) + "px";
        root.style.top = Math.max(8, Math.min(top, window.innerHeight - h - 10 - App.navClear())) + "px";
        root.style.right = root.style.bottom = "auto";
        void root.offsetWidth;
        root.style.transition = "";
        v.play().catch(() => {});
      }
      root.p1Tuck = tuck;
      let start = null;
      ctl.addEventListener("pointerdown", (e) => {
        if (e.target.closest("button") || tucked() || pinch) return;
        const r = root.getBoundingClientRect(); start = { id: e.pointerId, x: e.clientX, left: r.left, w: r.width };
      });
      ctl.addEventListener("pointerup", (e) => {
        if (!start || e.pointerId !== start.id) return;
        const left = start.left + (e.clientX - start.x), w = start.w; start = null;
        if (!root.classList.contains("mini")) return;
        if (left < -w * 0.2) tuck("l");
      });
      root.addEventListener("click", (e) => {
        if (!root.classList.contains("mini")) return;
        if (Date.now() - swallow < 400) { e.stopPropagation(); return; }
        if (tucked() && !e.target.closest('[data-p="mini-close"]')) { e.stopPropagation(); untuck(); }
        else if (e.target.closest('[data-p="mini-close"]')) reset();
      }, true);
    }

    // two-finger pinch: 180px .. 88% of the screen width
    const spread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    ctl.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 2 || tucked() || !root.classList.contains("mini")) return;
      e.preventDefault();
      pinch = { d: spread(e.touches) || 1, w: root.offsetWidth };
      root.classList.add("dragging");
    }, { passive: false });
    ctl.addEventListener("touchmove", (e) => {
      if (!pinch || e.touches.length < 2) return;
      e.preventDefault();
      const tall = root.classList.contains("v9-tall") || !!root.closest(".w-stage.tall");
      const min = tall ? 130 : 180, max = window.innerWidth * (tall ? 0.6 : 0.88);
      root.style.width = Math.max(min, Math.min(max, pinch.w * (spread(e.touches) / pinch.d))) + "px";
      const r = root.getBoundingClientRect();
      const x = Math.max(4, Math.min(r.left, window.innerWidth - r.width - 4));
      const y = Math.max(4, Math.min(r.top, window.innerHeight - r.height - 4 - App.navClear()));
      if (root._miniPlace) root._miniPlace(x, y);
      else { root.style.left = x + "px"; root.style.top = y + "px"; root.style.right = root.style.bottom = "auto"; }
    }, { passive: false });
    const endPinch = (e) => {
      if (pinch && e.touches.length < 2) {
        pinch = null; swallow = Date.now(); root.classList.remove("dragging");
        if (root._miniRest) root._miniRest();
      }
    };
    ctl.addEventListener("touchend", endPinch);
    ctl.addEventListener("touchcancel", endPinch);
    root.addEventListener("pointermove", (e) => { if (pinch) e.stopPropagation(); }, true);

    // reset custom size and tuck directly when watch.js leaves miniplayer mode (no MutationObserver)
    root._p1ResetMini = () => {
      if (tucked()) root.classList.remove("p1-tuck-l", "p1-tuck-r");
      if (root.style.width) root.style.width = "";
    };
  }
})();
