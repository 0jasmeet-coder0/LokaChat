/* =====================================================================
   LokaChat - page1.js (loaded last)
   Page 1: Home / Follow / Live feed, watch view sheets, advanced miniplayer.
   ===================================================================== */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, icon, avatar, toast, fail, modal } = App;
  const isVid = (p) => (p.mime || "").startsWith("video/");
  const isReel = (p) => p.type === "clip" || p.format === "reel";
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } };
  const postOf = (id) => S.postCache.get(id);

  /** A bottom sheet of rows: [icon, label, handler, valueText]. */
  function sheet(title, rows, host) {
    const m = modal(`<div class="p1-sheet">${title ? `<h3>${esc(title)}</h3>` : ""}${rows.map((r, i) => `<button type="button" class="p1-row" data-i="${i}"><span class="p1-ic">${r[0]}</span><span class="grow">${esc(r[1])}</span><small class="muted">${esc(r[3] || "")}</small></button>`).join("")}</div>`, { cls: "sheet11", noFocus: true });
    if (host) host.appendChild(m.el.parentNode);          // stay visible while the player is fullscreen
    m.el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-i]"); if (!b) return;
      e.stopPropagation(); m.close(); rows[Number(b.dataset.i)][2]();
    });
    return m;
  }

  // ============================================================ feed
  const adCard = (p) => `<article class="p1-ad x-ad">
    <div class="p1-media" data-action="open-post" data-id="${esc(p.id)}">${isVid(p)
      ? `<video data-auto src="${esc(p.media_url)}" poster="${esc(p.poster_url || "")}" muted loop playsinline preload="metadata"></video>`
      : `<img src="${esc(App.postThumb(p))}" alt="">`}<div class="vp-cc"></div></div>
    ${isVid(p) ? pills() : ""}
    <div class="p1-foot">${avatar(p.author, "s")}<div class="grow"><b class="ellipsis">${esc(p.title || p.caption || "Sponsored")}</b>
      <div class="muted small ellipsis">Sponsored · ${esc(p.author.display_name)}</div></div>${App.adCta(p)}</div></article>`;

  function pills() {
    return `<div class="p1-pills"><button type="button" data-action="p1-mute" aria-label="Unmute">${icon("mute")}</button><button type="button" data-p="cc" data-action="p1-cc" aria-label="Captions">CC</button></div>`;
  }

  const videoCard = (p) => `<article class="p1-card x-ad">
    <div class="p1-media" data-action="open-post" data-id="${esc(p.id)}">${isVid(p)
      ? `<video data-auto ${p.poster_url ? `poster="${esc(p.poster_url)}" preload="none"` : 'preload="metadata"'} src="${esc(p.media_url)}" muted loop playsinline></video>`
      : `<img src="${esc(App.postThumb(p))}" alt="" loading="lazy">`}<div class="vp-cc"></div>
      ${p.duration ? `<span class="p1-dur">${App.dur(p.duration)}</span>` : ""}</div>
    ${isVid(p) ? pills() : ""}
    <div class="p1-meta"><span data-action="open-profile" data-user="${esc(p.author.username)}">${avatar(p.author, "s")}</span>
      <div class="grow" data-action="open-post" data-id="${esc(p.id)}"><b>${esc(p.title || p.caption || "Untitled")}</b>
        <div class="muted small">${esc(p.author.display_name)} · ${App.num(p.views)} views · ${App.timeAgo(p.created_at)}</div></div></div>
    <div class="p1-acts">${App.likeBtn(p)}<button class="chip-btn" data-action="comments" data-id="${esc(p.id)}" aria-label="Comments">${icon("comment")}<span class="n" data-ccount="${esc(p.id)}">${App.num(p.comments)}</span></button>
      ${App.saveBtn(p)}<span class="grow"></span><button class="chip-btn" data-action="share" data-id="${esc(p.id)}" aria-label="More">•••</button></div></article>`;

  const reelCard = (p) => `<div class="p1-reel" data-action="open-post" data-id="${esc(p.id)}">${App.postThumb(p) ? `<img src="${esc(App.postThumb(p))}" alt="" loading="lazy">` : `<video src="${esc(p.media_url)}#t=0.1" muted preload="metadata"></video>`}
    <button type="button" class="p1-dots" data-action="p1-reel-menu" data-id="${esc(p.id)}" aria-label="Reel options">•••</button>
    <div class="p1-reel-meta"><b>${esc(p.title || p.caption || "")}</b><span>${App.num(p.views)} views</span></div></div>`;

  /** Takes an EVEN number of reels (max `want`) off the list - never 1 or 3. */
  function reelShelf(list, want) {
    const n = Math.min(want, list.length - (list.length % 2));
    if (!n) return "";
    return `<section class="p1-shelf"><div class="p1-shelf-h">${icon("clips")}<b class="grow">Reels</b><button type="button" class="p1-dots" data-action="p1-shelf-menu" aria-label="Reels options">•••</button></div>
      <div class="p1-reels">${list.splice(0, n).map(reelCard).join("")}</div></section>`;
  }

  const communitySlide = (p) => `<article class="x-comm card" data-dbl="like-post" data-id="${esc(p.id)}"><div class="row">${avatar(p.author, "s")}<b class="grow">${esc(p.author.display_name)}</b></div>
    ${p.title ? `<b>${esc(p.title)}</b>` : ""}${p.caption ? `<p class="x-text">${esc(p.caption)}</p>` : ""}${p.media_url ? `<img class="x-img" src="${esc(p.media_url)}" alt="" loading="lazy">` : ""}
    <div class="row">${App.likeBtn(p)}<button class="chip-btn" data-action="comments" data-id="${esc(p.id)}" aria-label="Comments">${icon("comment")}</button></div></article>`;

  App.paintPage1 = () => {
    const tab = S.homeTab, key = tab === "following" ? "following" : "recommended";
    const box = $("#feed"), main = App.cacheGet("feed:" + key);
    if (!box || !main) return;
    const followed = new Set(main.map((p) => p.author && p.author.id));
    const mineOnly = (l) => (tab === "following" ? l.filter((p) => followed.has(p.author && p.author.id)) : l);
    const hidden = new Set(read("loka_hidden_posts", [])), seen = new Set();
    const uniq = (l) => l.filter((p) => !hidden.has(p.id) && !seen.has(p.id) && seen.add(p.id));
    const clips = mineOnly(App.cacheGet("feed:clips") || []);
    const comm = uniq(mineOnly(App.cacheGet("feed:community") || [])).slice(0, 3);
    const ads = uniq(main.concat(clips).filter((p) => p.is_sponsored));
    const reels = uniq(clips.concat(main).filter((p) => !p.is_sponsored && isReel(p)));
    const videos = uniq(main.filter((p) => !p.is_sponsored && !isReel(p) && p.type !== "community"));
    if (!ads.length && reels.length < 2 && !comm.length && !videos.length) return;   // keep the empty state
    App.remember(ads.concat(reels, comm, videos));
    const fewer = !!read("loka_fewer_reels", false);

    let html = ads.length ? adCard(ads.shift()) : "";
    if (tab === "live") html += '<p class="muted center p1-note">No one is live right now. Here is what to watch meanwhile.</p>';
    html += reelShelf(reels, fewer ? 2 : 4);
    const tunes = [];
    main.concat(clips).forEach((p) => { const t = App.parseMusic(p.music); if (t && t.url && !tunes.some((x) => x.url === t.url)) tunes.push(t); });
    if (tunes.length) html += `<section class="p1-box"><h3 class="x-h">${icon("music")}Music</h3><div class="x-carousel hscroll">${tunes.slice(0, 6).map((t) => `<div class="x-tune"><b class="ellipsis">${esc(t.title)}</b><span class="muted small ellipsis">${esc(t.artist || "")}</span>${App.audioChip(t.url, { start: t.start, len: t.len })}</div>`).join("")}</div></section>`;
    if (comm.length) html += `<section class="p1-box"><h3 class="x-h">${icon("users")}Communities</h3><div class="x-carousel hscroll">${comm.map(communitySlide).join("")}</div></section>`;
    for (let i = 0, block = 0; i < videos.length; i += 3, block++) {
      html += `<div class="p1-grid">${videos.slice(i, i + 3).map(videoCard).join("")}</div>`;
      if (block % 2 === 0 && !fewer) html += reelShelf(reels, 2);
      else if (ads.length) html += adCard(ads.shift());
    }
    box.innerHTML = `<div class="p1-feed">${html}</div>`;
    watch(box);
  };

  // ---------- inline autoplay: one muted video, the most centred one, once scrolling stops ----------
  let io = null, settle = 0;
  const ratios = new Map();
  const muteLabel = (v) => {
    const b = $('[data-action="p1-mute"]', v.closest(".x-ad")); if (!b) return;
    b.innerHTML = icon(v.muted ? "mute" : "volume"); b.setAttribute("aria-label", v.muted ? "Unmute" : "Mute");
  };
  function pick() {
    let best = null, dist = Infinity;
    ratios.forEach((r, v) => {
      if (r < 0.65 || !v.isConnected || S.route !== "home") return;
      const b = v.getBoundingClientRect(), d = Math.abs(b.top + b.height / 2 - window.innerHeight / 2);
      if (d < dist) { best = v; dist = d; }
    });
    ratios.forEach((r, v) => {
      if (v === best) { if (v.paused) { v.muted = true; muteLabel(v); v.play().catch(() => {}); } }
      else if (!v.paused) v.pause();
    });
  }
  const later = () => { clearTimeout(settle); settle = setTimeout(pick, 220); };
  function watch(box) {
    if (io) io.disconnect();
    ratios.clear();
    if (!window.IntersectionObserver) return;
    io = new IntersectionObserver((es) => { es.forEach((e) => ratios.set(e.target, e.isIntersecting ? e.intersectionRatio : 0)); later(); }, { threshold: [0, 0.65, 1] });
    $$("video[data-auto]", box).forEach((v) => io.observe(v));
  }
  document.addEventListener("scroll", () => { if (S.route === "home") later(); }, { capture: true, passive: true });
  window.addEventListener("hashchange", () => $$("#feed video").forEach((v) => v.pause()));

  App.actions["p1-mute"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const v = $("video", el.closest(".x-ad")); if (!v) return;
    v.muted = !v.muted; muteLabel(v); if (!v.muted) v.play().catch(() => {});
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
    sheet("", [["🚫", fewer ? "Show more Reels" : "Show fewer Reels", () => { write("loka_fewer_reels", !fewer); App.paintPage1(); toast(fewer ? "Showing more Reels" : "You'll see fewer Reels"); }]]);
  };
  App.actions["p1-reel-menu"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const id = el.dataset.id, p = postOf(id);
    sheet("", [
      [icon("send"), "Share", () => App.actions.share({ dataset: { id } })],
      ["🚫", "Not interested", () => { write("loka_hidden_posts", read("loka_hidden_posts", []).concat(id).slice(-300)); App.paintPage1(); toast("Hidden from your feed"); }],
      ["💬", "Send feedback", async () => {
        const text = (window.prompt("Your feedback about this reel (sent to moderators)") || "").trim(); if (!text) return;
        try { await api.post("/users/report", { target_type: "post", target_id: id, reason: "other", details: "[Feedback] " + text.slice(0, 900) }); toast("Feedback sent"); }
        catch (e) { fail(e, "Couldn't send feedback"); }
      }],
      ["🚩", "Report", () => App.actions.report({ dataset: { type: "post", id, label: (p && p.title) || "this reel" } })],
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
      follow.dataset.labels = "Subscribe|Subscribed";
      follow.textContent = follow.dataset.following === "1" ? "Subscribed" : "Subscribe";
    }
    // secondary actions move behind •••
    const extra = $$('[data-action="save-post"], [data-action="download-post"], [data-action="delete-post"]', acts);
    const more = document.createElement("button");
    more.type = "button"; more.className = "chip-btn"; more.textContent = "•••"; more.setAttribute("aria-label", "More");
    const tray = document.createElement("div"); tray.className = "p1-tray"; tray.hidden = true;
    extra.forEach((b) => tray.appendChild(b));
    more.addEventListener("click", () => { tray.hidden = !tray.hidden; });
    acts.appendChild(more); meta.after(tray);
    meta.insertAdjacentHTML("beforebegin", `<div class="p1-sub muted small">${App.num(p.views)} views · ${App.timeAgo(p.created_at)} <button type="button" data-action="p1-desc" data-id="${esc(p.id)}">...more</button></div>`);
    if (old) old.remove();
    comments.className = "w-card p1-cprev";
    comments.dataset.cprev = p.id;
    comments.innerHTML = `<button type="button" data-action="comments" data-id="${esc(p.id)}"><span><b>Comments</b> <span class="muted p1-cprev-n">${App.num(p.comments)}</span></span><span class="p1-cprev-b muted">Loading...</span></button>`;
    App.swr(commentsKey(p.id), async () => (await api.get(`/posts/${p.id}/comments`)).comments, () => App.paintCommentPreview(p.id), { fresh: 8000 })
      .then(() => App.paintCommentPreview(p.id)).catch(() => {});
  };

  App.actions["p1-desc"] = (el) => {
    const p = postOf(el.dataset.id); if (!p) return;
    const date = new Date(p.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    const box = (v, l) => `<div><b>${esc(String(v))}</b><span class="muted small">${l}</span></div>`;
    const m = modal(`<div class="p1-sheet"><h3>Description</h3><b>${esc(p.title || "Untitled")}</b>
      <div class="p1-stats">${box(App.num(p.likes), "Likes")}${box(App.num(p.views), "Views")}${box(date, "Date")}</div>
      <div class="p1-desc clamp">${p.caption ? esc(p.caption) : '<span class="muted">No description.</span>'}</div>
      ${p.caption && p.caption.length > 140 ? '<button type="button" class="link-btn" data-more>See more</button>' : ""}
      ${p.music ? `<div class="muted small">♪ ${esc(App.musicLabel(p.music))}</div>` : ""}
      <button type="button" class="btn block" data-transcript>Transcript</button><div class="p1-transcript muted small" hidden></div>
      <div class="row">${avatar(p.author, "s")}<b class="grow">${esc(p.author.display_name)}</b><button type="button" class="btn sm" data-action="open-profile" data-user="${esc(p.author.username)}">View channel</button></div></div>`, { cls: "sheet11", noFocus: true });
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
    if (root.dataset.p1) return;
    root.dataset.p1 = "1";
    const top = $(".vp-top", root), gear = $(".vp-gear", root);
    gear.removeAttribute("data-p"); gear.dataset.p1 = "settings";
    let auto = !!read("loka_autoplay", true);
    top.insertAdjacentHTML("afterbegin", `<button type="button" class="p1-tb p1-down" data-p1="down" aria-label="Minimize"><svg class="ic"><use href="#i-chevron-down"/></svg></button><span class="grow"></span>
      <button type="button" class="p1-auto ${auto ? "on" : ""}" data-p1="auto" role="switch" aria-checked="${auto}" aria-label="Autoplay next"><i></i></button>
      <button type="button" class="p1-tb" data-p="pip" aria-label="Picture in picture">${icon("pip")}</button>
      <button type="button" class="p1-tb" data-p="cc" aria-label="Captions">CC</button>`);
    root.insertAdjacentHTML("beforeend", '<div class="p1-lock" data-nodbl hidden><button type="button" data-p1="unlock">🔒 Tap to unlock</button></div>');
    const lock = $(".p1-lock", root);

    const press = (sel) => { const b = $(sel, root); if (b) b.click(); };
    const host = () => (document.fullscreenElement === root ? root : null);
    const choose = (title, items) => sheet(title, items.map(([label, sel, on]) => [on ? "✓" : "", label, () => press(sel)]), host());
    const settings = () => sheet("", [
      ["⚙️", "Quality", () => choose("Quality", $$(".vp-menu [data-p=q]", root).map((b) => [b.textContent.trim(), `.vp-menu [data-q="${b.dataset.q}"]`, b.classList.contains("on")]))],
      ["⏩", "Playback speed", () => choose("Playback speed", $$(".vp-menu [data-p=speed]", root).map((b) => [b.textContent.trim(), `.vp-menu [data-s="${b.dataset.s}"]`, b.classList.contains("on")])), v.playbackRate + "x"],
      ["CC", "Captions", () => press('.vp-top [data-p="cc"]')],
      ["🎧", "Audio Track", () => toast("This video has one audio track"), "Original"],
      ["🔒", "Lock screen", () => { lock.hidden = false; root.classList.add("p1-locked"); }],
      ["•••", "More", () => sheet("More", [
        [icon(v.muted ? "mute" : "volume"), v.muted ? "Unmute" : "Mute", () => { v.muted = !v.muted; }],
        ["🔁", v.loop ? "Turn loop off" : "Loop video", () => { v.loop = !v.loop; }],
        ["🚩", "Report", () => App.actions.report({ dataset: { type: "post", id: p.id, label: p.title || "this video" } })],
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
    // touch devices have no mousemove: a tap brings the controls back, then they fade
    let idle = 0;
    root.addEventListener("pointerup", () => { root.classList.remove("idle"); clearTimeout(idle); idle = setTimeout(() => { if (!v.paused) root.classList.add("idle"); }, 3000); });

    v.addEventListener("ended", () => {
      if (!auto || v.loop || S.route !== "watch" || root.classList.contains("v9-float")) return;
      const next = (App.cacheGet("feed:recommended") || []).find((x) => x.id !== p.id && isVid(x) && !isReel(x) && !x.is_sponsored);
      if (next) App.go("/watch/" + next.id);
    });
    miniplayer(root, v);
  };

  // ============================================================ miniplayer: progress line, edge tuck, pinch resize
  function miniplayer(root, v) {
    const ctl = $(".mini-ctl", root);
    ctl.insertAdjacentHTML("beforeend", '<i class="p1-prog"><b></b></i><span class="p1-arrow" aria-label="Show player"></span>');
    v.addEventListener("timeupdate", () => { $(".p1-prog b", ctl).style.width = (v.duration ? (v.currentTime / v.duration) * 100 : 0) + "%"; });

    const tucked = () => root.classList.contains("p1-tuck-l") || root.classList.contains("p1-tuck-r");
    const reset = () => { root.classList.remove("p1-tuck-l", "p1-tuck-r"); };
    const clearPos = () => { root.style.left = root.style.right = root.style.top = root.style.bottom = ""; };
    function tuck(side) {
      const top = Math.max(8, Math.min(root.getBoundingClientRect().top, window.innerHeight - 120));
      clearPos(); root.style.top = top + "px"; root.style.bottom = "auto";
      root.classList.add("p1-tuck-" + side);
    }
    function untuck() {
      const left = root.classList.contains("p1-tuck-l"), top = parseFloat(root.style.top) || 80;
      reset(); clearPos();
      const w = root.offsetWidth || 220;
      root.style.left = (left ? 10 : window.innerWidth - w - 10) + "px";
      root.style.top = Math.min(top, window.innerHeight - (root.offsetHeight || 124) - 10) + "px";
      root.style.right = root.style.bottom = "auto";
    }

    // drag past an edge -> tuck (the player's own handler clamps on screen; we read where the finger meant to go)
    let start = null, pinch = null, swallow = 0;
    ctl.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button") || tucked() || pinch) return;
      const r = root.getBoundingClientRect(); start = { id: e.pointerId, x: e.clientX, left: r.left, w: r.width };
    });
    ctl.addEventListener("pointerup", (e) => {
      if (!start || e.pointerId !== start.id) return;
      const left = start.left + (e.clientX - start.x), w = start.w; start = null;
      if (!root.classList.contains("mini")) return;
      if (left < -w * 0.2) tuck("l");
      else if (left + w > window.innerWidth + w * 0.2) tuck("r");
    });
    root.addEventListener("click", (e) => {
      if (!root.classList.contains("mini")) return;
      if (Date.now() - swallow < 400) { e.stopPropagation(); return; }
      if (tucked() && !e.target.closest('[data-p="mini-close"]')) { e.stopPropagation(); untuck(); }
      else if (e.target.closest('[data-p="mini-close"]')) reset();
    }, true);

    // two-finger pinch: 180px .. 88% of the screen width
    const spread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    ctl.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 2 || tucked() || !root.classList.contains("mini")) return;
      e.preventDefault(); start = null;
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
      root.style.left = Math.max(4, Math.min(r.left, window.innerWidth - r.width - 4)) + "px";
      root.style.top = Math.max(4, Math.min(r.top, window.innerHeight - r.height - 4)) + "px";
      root.style.right = root.style.bottom = "auto";
    }, { passive: false });
    const endPinch = (e) => { if (pinch && e.touches.length < 2) { pinch = null; swallow = Date.now(); root.classList.remove("dragging"); } };
    ctl.addEventListener("touchend", endPinch);
    ctl.addEventListener("touchcancel", endPinch);
    // stop the one-finger drag from moving the player while two fingers are down
    root.addEventListener("pointermove", (e) => { if (pinch) e.stopPropagation(); }, true);

    // leaving miniplayer mode forgets the custom size and tuck
    new MutationObserver(() => { if (!root.classList.contains("mini")) { if (tucked()) reset(); if (root.style.width) root.style.width = ""; } })
      .observe(root, { attributes: true, attributeFilter: ["class"] });
  }
})();
