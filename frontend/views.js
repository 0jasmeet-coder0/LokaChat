/* =====================================================================
   LokaChat - views.js   (v4)
   Stories (bar + viewer), post cards with hover-preview, the Home video hub
   (Recommended / Following / Community), community posts, Create, Search,
   notifications drawer, follow helpers and the public-profile modal.
   The watch page, player, comments and Reels live in watch.js.
   ===================================================================== */
(function () {
  "use strict";
  const { S, $, $$, esc, icon, avatar, toast, fail, modal, confirm: confirmBox } = App;
  const api = window.LokaApi;
  const MAX_BYTES = 50 * 1024 * 1024; // matches the Supabase free-plan bucket limit set in schema.sql
  const isVideo = (p) => (p.mime || "").startsWith("video/");

  // ============================================================ follow (optimistic)
  const isFollowing = (u) => (u.is_following != null ? !!u.is_following : S.following.has(u.username));
  App.isFollowing = isFollowing;
  App.followBtn = (u, cls) => u.is_me || u.id === S.user.id ? "" :
    `<button class="${cls || "btn sm"} ${isFollowing(u) ? "" : "primary"}" data-action="follow" data-user="${esc(u.username)}" data-following="${isFollowing(u) ? 1 : 0}">${isFollowing(u) ? "Following" : "Follow"}</button>`;
  const paintFollow = (username, on) => $$(`[data-action="follow"][data-user="${username}"]`).forEach((b) => {
    const [off, yes] = (b.dataset.labels || "Follow|Following").split("|");
    b.dataset.following = on ? "1" : "0"; b.textContent = on ? yes : off; b.classList.toggle("primary", !on);
  });
  App.actions.follow = async (el, ev) => {
    ev.stopPropagation();
    const name = el.dataset.user, on = el.dataset.following !== "1";
    on ? S.following.add(name) : S.following.delete(name);
    paintFollow(name, on);
    try {
      await api.post("/users/follow", { username: name, follow: on });
      App.cacheDrop("feed:following", "stories", "notes", "profile:");
    } catch (e) {
      on ? S.following.delete(name) : S.following.add(name);
      paintFollow(name, !on); fail(e, "Couldn't update follow");
    }
  };

  // ============================================================ stories
  const VIEWED_KEY = "loka_viewed_stories";
  const viewed = new Set((() => { try { return JSON.parse(localStorage.getItem(VIEWED_KEY) || "[]"); } catch (e) { return []; } })());
  const markViewed = (id) => {
    viewed.add(id);
    try { localStorage.setItem(VIEWED_KEY, JSON.stringify(Array.from(viewed).slice(-500))); } catch (e) { /* ignore */ }
  };
  const groupSeen = (g) => g.items.every((s) => viewed.has(s.id));
  App.groupSeen = groupSeen;

  /** Stories (own + people you follow), grouped per author - own first, unseen before seen. Cached persistently via __LokaPageCache. */
  App.loadStories = async (force) => {
    return App.swr("stories", async () => {
      const { posts } = await api.get("/posts/feed?tab=stories");
      App.remember(posts);
      const map = new Map();
      posts.slice().reverse().forEach((p) => {
        if (!map.has(p.author.id)) map.set(p.author.id, { author: p.author, items: [] });
        map.get(p.author.id).items.push(p);
      });
      return Array.from(map.values()).sort((a, b) => {
        const mine = (g) => (g.author.id === S.user.id ? 0 : 1);
        return mine(a) - mine(b) || groupSeen(a) - groupSeen(b);
      });
    }, () => {}, { force, fresh: App.TTL_15M, skipFreshRender: true });
  };

  const STORY_PLUS_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  const FOLLOW_PLUS_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M16 11h6"/></svg>';
  const FOLLOW_CHECK_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

  App.loadSuggestedUsers = async (force) => {
    return App.swr("people:suggested", async () => {
      let users = [];
      try {
        const res = await api.get("/people/suggested");
        users = Array.isArray(res && res.users) ? res.users : [];
      } catch (e) { users = []; }
      if (!users.length) {
        const pool = (App.cacheGet("explore") || App.cacheGet("feed:recommended") || []);
        const seenU = new Set([S.user && S.user.username].filter(Boolean));
        pool.forEach((p) => {
          const a = p && p.author;
          if (a && a.username && a.id !== S.user.id && !seenU.has(a.username) && !S.following.has(a.username)) {
            seenU.add(a.username);
            users.push(a);
          }
        });
      }
      return users.filter((u) => u && u.id !== S.user.id && u.username && !S.following.has(u.username));
    }, () => {}, { force, fresh: App.TTL_15M, skipFreshRender: true });
  };

  App.actions["story-follow"] = async (el, ev) => {
    if (ev) ev.stopPropagation();
    const name = el.dataset.user;
    if (!name) return;
    const on = el.dataset.following !== "1";
    on ? S.following.add(name) : S.following.delete(name);
    el.dataset.following = on ? "1" : "0";
    el.classList.toggle("on", on);
    el.innerHTML = on ? FOLLOW_CHECK_SVG : FOLLOW_PLUS_SVG;
    paintFollow(name, on);
    try {
      await api.post("/users/follow", { username: name, follow: on });
      App.cacheDrop("feed:following", "stories", "notes", "profile:");
      if (on) toast("Following @" + name);
    } catch (e) {
      on ? S.following.delete(name) : S.following.add(name);
      el.dataset.following = !on ? "1" : "0";
      el.classList.toggle("on", !on);
      el.innerHTML = !on ? FOLLOW_CHECK_SVG : FOLLOW_PLUS_SVG;
      paintFollow(name, !on);
      fail(e, "Couldn't update follow");
    }
  };

  App.storyItemsHtml = (groups, withAdd, opts) => {
    const list = Array.isArray(groups) ? groups : [];
    const mine = list.find((g) => g.author.id === S.user.id);
    const others = list.filter((g) => g.author.id !== S.user.id);
    const unseen = others.filter((g) => !groupSeen(g));
    const seen = others.filter((g) => groupSeen(g));
    const storyIds = new Set(list.map((g) => g.author && g.author.id).filter(Boolean));
    const storyUsers = new Set(list.map((g) => g.author && g.author.username).filter(Boolean));
    const suggRaw = (opts && Array.isArray(opts.suggest)) ? opts.suggest : [];
    const suggested = suggRaw.filter((u) => u && u.id !== S.user.id && u.username && !storyIds.has(u.id) && !storyUsers.has(u.username)).slice(0, 12);

    const handleOf = (u) => (u && u.username ? String(u.username).replace(/^@+/, "") : (u && u.display_name) || "");
    let html = "";

    // 1. Your Story + Unwatched Stories first
    if (withAdd) {
      html += `<div class="story-item story-own" ${mine ? `data-action="open-story" data-id="${esc(S.user.id)}"` : 'data-action="add-story"'}>
        <span class="story-av-wrap"><span class="story-add">${avatar(S.user, "l", mine ? (groupSeen(mine) ? "seen" : "new") : null, mine ? S.user.id : null, { eager: true })}
        <span class="plus" data-action="add-story" aria-label="Add to story">${STORY_PLUS_SVG}</span></span></span><span class="nm ellipsis">Your story</span></div>`;
    } else if (mine) {
      html += `<div class="story-item ${groupSeen(mine) ? "story-seen" : ""}" data-action="open-story" data-id="${esc(S.user.id)}"><span class="story-av-wrap">${avatar(S.user, "l", groupSeen(mine) ? "seen" : "new", S.user.id, { eager: true })}</span>
        <span class="nm ellipsis">Your story</span></div>`;
    }
    unseen.forEach((g, idx) => {
      html += `<div class="story-item" data-action="open-story" data-id="${esc(g.author.id)}"><span class="story-av-wrap">${avatar(g.author, "l", "new", g.author.id, { eager: idx < 4 })}</span>
        <span class="nm ellipsis">${esc(handleOf(g.author))}${App.verifiedBadge(g.author)}</span></div>`;
    });

    // 2. Suggested Accounts right after unwatched stories
    suggested.forEach((u) => {
      const handle = handleOf(u);
      const on = isFollowing(u);
      html += `<div class="story-item story-suggest" data-action="open-profile" data-user="${esc(u.username)}">
        <span class="story-av-wrap"><span class="story-sugg-av">${avatar(u, "l")}
        <button type="button" class="story-follow-badge ${on ? "on" : ""}" data-action="story-follow" data-user="${esc(u.username)}" data-following="${on ? 1 : 0}" aria-label="${on ? "Following" : "Follow"} ${esc(handle)}">${on ? FOLLOW_CHECK_SVG : FOLLOW_PLUS_SVG}</button>
        </span></span>
        <span class="nm ellipsis">${esc(handle)}${App.verifiedBadge(u)}</span></div>`;
    });

    // 3. Already Watched Stories strictly at the far right end
    seen.forEach((g) => {
      html += `<div class="story-item story-seen" data-action="open-story" data-id="${esc(g.author.id)}"><span class="story-av-wrap">${avatar(g.author, "l", "seen", g.author.id)}</span>
        <span class="nm ellipsis">${esc(handleOf(g.author))}${App.verifiedBadge(g.author)}</span></div>`;
    });
    return html;
  };
  App.actions["open-story"] = async (el) => {
    const groups = await App.loadStories();
    const i = groups.findIndex((g) => g.author.id === el.dataset.id);
    if (i >= 0) openStories(groups, i);
  };

  function openStories(groups, gi) {
    let ii = 0, raf = 0, startedAt = 0, total = 5000, vid = null, gone = false;
    const root = document.createElement("div");
    root.className = "story-view";
    document.body.appendChild(root);
    const close = () => {
      gone = true; cancelAnimationFrame(raf); App.stopClip();
      document.removeEventListener("keydown", onKey, true);
      root.remove();
      groups.forEach((g) => $$(`[data-ring="${g.author.id}"]`).forEach((r) => r.classList.toggle("seen", groupSeen(g))));
      if (App.paintHomeStories && S.route === "home") App.paintHomeStories();
    };
    const onKey = (e) => {
      if (e.key === "Escape") { e.stopImmediatePropagation(); close(); }
      else if (e.key === "ArrowRight") next(); else if (e.key === "ArrowLeft") prev();
    };
    document.addEventListener("keydown", onKey, true);
    function show() {
      cancelAnimationFrame(raf);
      const g = groups[gi], s = g.items[ii];
      markViewed(s.id);
      if (s.author.id !== S.user.id) api.post("/posts/view", { post_id: s.id }).catch(() => {});
      const isVid = isVideo(s);
      root.innerHTML = `<div class="story-stage">
        <div class="story-top"><div class="story-bars">${g.items.map((_, k) => `<i><b style="width:${k < ii ? 100 : 0}%"></b></i>`).join("")}</div>
          <div class="row"><span class="v36-sv-av" data-user="${esc(g.author.username)}">${avatar(g.author, "s")}</span><div class="grow"><b>${esc(g.author.display_name)}${App.verifiedBadge(g.author)}</b>
          <span class="muted small"> ${App.timeAgo(s.created_at)}</span></div>
          ${s.author.id === S.user.id ? `<button class="icon-btn" data-sv="del" aria-label="Delete story">${icon("trash")}</button>` : ""}
          <button class="icon-btn" data-sv="close" aria-label="Close">${icon("close")}</button></div></div>
        <div class="story-tap l" data-sv="prev"></div><div class="story-tap r" data-sv="next"></div>
        ${isVid ? `<video src="${esc(s.media_url)}" autoplay playsinline></video>` : `<img src="${esc(s.media_url)}" alt="">`}
        ${s.caption ? `<div class="story-top" style="top:auto;bottom:0;background:linear-gradient(transparent,rgba(0,0,0,.8))">${esc(s.caption)}</div>` : ""}</div>`;
      vid = isVid ? root.querySelector("video") : null;
      const mt = App.parseMusic(s.music);                      // story music: the chosen part of the song loops under the story
      if (mt && mt.url) { App.playClip(mt); if (vid) vid.muted = true; } else App.stopClip();
      total = isVid ? Math.min(Math.max((s.duration || 8) * 1000, 3000), 60000) : 5000;
      startedAt = performance.now();
      const bar = root.querySelectorAll(".story-bars i b")[ii];
      const tick = (now) => {
        if (gone) return;
        const p = vid && vid.duration ? vid.currentTime / vid.duration : (now - startedAt) / total;
        bar.style.width = Math.min(100, p * 100) + "%";
        if (p >= 1 || (vid && vid.ended)) next(); else raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }
    function next() { const g = groups[gi]; if (ii < g.items.length - 1) { ii++; show(); } else if (gi < groups.length - 1) { gi++; ii = 0; show(); } else close(); }
    function prev() { if (ii > 0) { ii--; show(); } else if (gi > 0) { gi--; ii = 0; show(); } else show(); }
    root.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-sv]");
      if (!b) return;
      const k = b.dataset.sv;
      if (k === "next") next(); else if (k === "prev") prev(); else if (k === "close") close();
      else if (k === "del") {
        if (vid) vid.pause();
        cancelAnimationFrame(raf);
        if (!(await confirmBox("Delete story?", "This removes it for everyone.", "Delete", true))) { show(); return; }
        try {
          const s = groups[gi].items[ii];
          await api.del("/posts/" + s.id);
          groups[gi].items.splice(ii, 1);
          App.cacheDrop("stories");
          if (!groups[gi].items.length) { groups.splice(gi, 1); if (!groups.length) { close(); return; } ii = 0; if (gi >= groups.length) gi = groups.length - 1; }
          else if (ii >= groups[gi].items.length) ii = groups[gi].items.length - 1;
          show(); toast("Story deleted");
        } catch (err) { fail(err); show(); }
      }
    });
    show();
  }

  // ============================================================ cards
  const kindIcon = (p) => (p.type === "photo" ? "image" : p.type === "clip" ? "clips" : "play");
  const kindLabel = (p) => (p.type === "photo" ? "Photo" : p.type === "clip" ? "Reel" : "Video");
  App.postThumb = (p) => {
    const raw = p.poster_url || (p.type === "photo" || p.type === "community" ? p.media_url : "") || "";
    return raw && App.cdnUrl ? App.cdnUrl(raw) : raw;
  };

  function vcard(p) {
    if (p.type === "community") return ccard(p);
    const thumb = App.postThumb(p);
    return `<article class="vcard" data-action="open-post" data-id="${esc(p.id)}">
      <div class="thumb" ${isVideo(p) ? `data-prev="${esc(p.media_url)}"` : ""}>${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy" decoding="async">` : ""}
        ${App.sponsBadge(p)}<span class="kind">${icon(kindIcon(p))}${kindLabel(p)}</span>
        ${p.duration ? `<span class="dur">${App.dur(p.duration)}</span>` : ""}</div>
      <div class="vmeta"><span data-action="open-profile" data-user="${esc(p.author.username)}">${avatar(p.author, "s")}</span>
        <div class="grow"><div class="vtitle">${esc(p.title)}</div>
        <div class="muted small ellipsis">${esc(p.author.display_name)} · ${icon("eye", "p1-eye")} ${App.num(p.views)} · ${App.timeAgo(p.created_at)}</div>${App.adCta(p)}</div></div></article>`;
  }
  App.vcard = vcard;

  const likeBtn = (p, cls) => `<button class="chip-btn ${cls || ""} ${p.liked ? "liked" : ""}" data-action="like" data-like="${esc(p.id)}" data-id="${esc(p.id)}" aria-label="Like">${icon("heart")}<span class="n">${App.num(p.likes)}</span></button>`;
  const saveBtn = (p) => `<button class="chip-btn ${p.saved ? "liked" : ""}" data-action="save-post" data-save="${esc(p.id)}" data-id="${esc(p.id)}" aria-label="Save">${icon("bookmark")}</button>`;
  App.likeBtn = likeBtn; App.saveBtn = saveBtn;

  /** Community post card (text + optional image). Double-click / double-tap likes it. */
  function ccard(p) {
    return `<article class="ccard card" data-dbl="like-post" data-id="${esc(p.id)}">
      <div class="row"><span data-action="open-profile" data-user="${esc(p.author.username)}">${avatar(p.author, "s")}</span>
        <div class="grow"><b>${esc(p.author.display_name)}${App.verifiedBadge(p.author)}</b><div class="muted small">@${esc(p.author.username)} · ${App.timeAgo(p.created_at)}</div></div></div>
      ${p.title ? `<h3 class="c-title">${esc(p.title)}</h3>` : ""}
      ${p.caption ? `<p class="c-text">${esc(p.caption)}</p>` : ""}
      ${p.media_url ? `<img class="c-img" src="${esc(App.cdnUrl ? App.cdnUrl(p.media_url) : p.media_url)}" alt="" loading="lazy" decoding="async">` : ""}
      <div class="row c-actions">${likeBtn(p)}<button class="chip-btn" data-action="comments" data-id="${esc(p.id)}">${icon("comment")}<span class="n" data-ccount="${esc(p.id)}">${App.num(p.comments)}</span></button>
        <button class="chip-btn" data-action="share" data-id="${esc(p.id)}">${icon("share")}</button><span class="grow"></span>${saveBtn(p)}
        ${p.author.id === S.user.id ? `<button class="chip-btn" data-action="delete-post" data-id="${esc(p.id)}" aria-label="Delete">${icon("trash")}</button>` : ""}</div></article>`;
  }
  App.dbl["like-post"] = (el, pt) => { App.burst(el, pt); App.toggleLike(el.dataset.id, "on"); };

  App.actions["open-post"] = (el) => { const p = S.postCache.get(el.dataset.id); if (p) App.openPost(p); };
  // v7: route strictly by format - reels open in the Reels Player, videos in the Theater Player.
  App.postFormat = (p) => p.format || (p.type === "clip" ? "reel" : p.type === "video" ? "video" : "post");
  App.openPost = (p) => {
    App.closeAllModals();
    if (p.type === "community") { App.openComments(p.id); return; }
    App.go((App.postFormat(p) === "reel" ? "/reels/" : "/watch/") + p.id);
  };
  App.actions["open-profile"] = (el, ev) => { ev.stopPropagation(); openProfile(el.dataset.user); };

  const lsRead = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v === null ? d : v; } catch (e) { return d; } };
  const lsWrite = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const uidKey = () => (S.user && S.user.id) || "";
  const isReelPost = (p) => !!(p && (p.type === "clip" || p.format === "reel"));
  const getColls = () => lsRead("loka_collections:" + uidKey(), []);
  const setColls = (next) => lsWrite("loka_collections:" + uidKey(), next);
  const getDefMeta = () => {
    const d = lsRead("loka_save_defaults:" + uidKey(), null) || {};
    return {
      laterAdd: Array.isArray(d.laterAdd) ? d.laterAdd : [],
      laterHide: Array.isArray(d.laterHide) ? d.laterHide : [],
      reelsAdd: Array.isArray(d.reelsAdd) ? d.reelsAdd : [],
      reelsHide: Array.isArray(d.reelsHide) ? d.reelsHide : [],
    };
  };
  const setDefMeta = (d) => lsWrite("loka_save_defaults:" + uidKey(), d);
  const inWatchLater = (p, d = getDefMeta()) => d.laterAdd.includes(p.id) || (!!p.saved && !isReelPost(p) && !d.laterHide.includes(p.id));
  const inSavedReels = (p, d = getDefMeta()) => d.reelsAdd.includes(p.id) || (!!p.saved && isReelPost(p) && !d.reelsHide.includes(p.id));
  const paintSaveBtns = (id, on) => $$(`[data-save="${id}"]`).forEach((b) => b.classList.toggle("liked", !!on));

  async function syncServerSave(p, wantSaved) {
    if (!!p.saved === !!wantSaved) return !!p.saved;
    const prevSaved = !!p.saved;
    const sc = App.cacheGet("feed:saved");
    const prevSc = Array.isArray(sc) ? sc.slice() : null;
    p.saved = !!wantSaved;
    paintSaveBtns(p.id, p.saved);
    if (Array.isArray(sc)) {
      const idx = sc.findIndex((x) => x.id === p.id);
      if (p.saved && idx < 0) sc.unshift(p);
      else if (!p.saved && idx >= 0) sc.splice(idx, 1);
    } else {
      App.cacheDrop("feed:saved");
    }
    if (App.refreshYou) App.refreshYou();
    try {
      let r = await api.post("/posts/save", { post_id: p.id });
      if (!!r.saved !== !!wantSaved) r = await api.post("/posts/save", { post_id: p.id });
      p.saved = !!r.saved;
      paintSaveBtns(p.id, p.saved);
      if (App.refreshYou) App.refreshYou();
      return p.saved;
    } catch (e) {
      p.saved = prevSaved;
      paintSaveBtns(p.id, prevSaved);
      if (prevSc && Array.isArray(App.cacheGet("feed:saved"))) {
        const curSc = App.cacheGet("feed:saved");
        curSc.splice(0, curSc.length, ...prevSc);
      }
      if (App.refreshYou) App.refreshYou();
      throw e;
    }
  }

  let saveToastEl = null, saveToastTimer = 0;
  const thumbHtmlOf = (p) => {
    const th = p ? App.postThumb(p) : "";
    if (th) return `<img src="${esc(th)}" alt="">`;
    if (p && p.media_url && (p.type === "video" || isReelPost(p))) return `<video src="${esc(p.media_url)}#t=0.1" muted preload="metadata" playsinline></video>`;
    return icon("bookmark");
  };
  function hideSavedToast() {
    clearTimeout(saveToastTimer);
    if (saveToastEl) saveToastEl.classList.remove("on");
  }
  function showSavedToast(p) {
    if (!saveToastEl) {
      saveToastEl = document.createElement("div");
      saveToastEl.id = "v29-save-toast";
      saveToastEl.setAttribute("role", "status");
    }
    const host = document.fullscreenElement || document.body;
    if (saveToastEl.parentNode !== host) host.appendChild(saveToastEl);
    const reel = isReelPost(p);
    saveToastEl.innerHTML = `<span class="v29-st-th ${reel ? "reel" : ""}">${thumbHtmlOf(p)}</span>
      <span class="v29-st-txt">${reel ? "Saved Reel" : "Saved Video"}</span>
      <button type="button" class="v29-st-view">View</button>`;
    const viewBtn = $(".v29-st-view", saveToastEl);
    if (viewBtn) viewBtn.onclick = (e) => { e.stopPropagation(); hideSavedToast(); openSaveToSheet(p); };
    requestAnimationFrame(() => saveToastEl && saveToastEl.classList.add("on"));
    clearTimeout(saveToastTimer);
    saveToastTimer = setTimeout(hideSavedToast, 4200);
  }

  const BM_OUTLINE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>';
  const BM_FILLED = '<svg viewBox="0 0 24 24" width="22" height="22" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>';

  function openNewPlaylistSheet(onDone) {
    const m = App.modal(`<div class="v29-save-head"><h3>New playlist</h3></div>
      <form class="stack" style="gap:12px">
        <input type="text" maxlength="60" placeholder="Choose a title" required>
        <div class="muted small">Privacy: Private</div>
        <button type="submit" class="btn primary" style="width:100%;border-radius:999px;min-height:46px;font-weight:700">Create</button>
      </form>`, { cls: "sheet11 v29-save-sheet" });
    if (document.fullscreenElement) {
      const mr = $("#modal-root");
      if (mr && mr.parentNode !== document.fullscreenElement) document.fullscreenElement.appendChild(mr);
    }
    if (App.wireSheet) App.wireSheet(m.el);
    const inp = $("input", m.el);
    setTimeout(() => { try { inp.focus(); } catch (e) {} }, 60);
    $("form", m.el).onsubmit = (e) => {
      e.preventDefault();
      const name = inp.value.trim();
      if (!name) return;
      m.close();
      onDone(name);
    };
  }

  function openSaveToSheet(p) {
    if (!p) return;
    if (document.fullscreenElement) {
      const mr = $("#modal-root");
      if (mr && mr.parentNode !== document.fullscreenElement) document.fullscreenElement.appendChild(mr);
    }
    const m = App.modal('<div class="v29-save-head"><h3>Save to...</h3></div><div class="v29-save-list"></div><button type="button" class="v29-save-new" data-snew><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>New playlist</span></button>', { cls: "sheet11 v29-save-sheet", noFocus: true });
    if (App.wireSheet) App.wireSheet(m.el);
    const listBox = $(".v29-save-list", m.el);
    const render = () => {
      const saved = App.cacheGet("feed:saved") || [];
      const dm = getDefMeta();
      const colls = getColls();
      const laterPosts = saved.filter((x) => inWatchLater(x, dm));
      const reelsPosts = saved.filter((x) => inSavedReels(x, dm));
      const laterOn = inWatchLater(p, dm);
      const reelsOn = inSavedReels(p, dm);
      if (laterOn && !laterPosts.some((x) => x.id === p.id)) laterPosts.unshift(p);
      if (reelsOn && !reelsPosts.some((x) => x.id === p.id)) reelsPosts.unshift(p);
      const coverFor = (items, fallbackIc) => {
        const firstTh = items.map((x) => App.postThumb(x)).find(Boolean);
        return firstTh ? `<img src="${esc(firstTh)}" alt="">` : (items.length ? thumbHtmlOf(items[0]) : icon(fallbackIc));
      };
      const rowHtml = (key, title, items, on, fallbackIc) => `<button type="button" class="v29-save-row" data-pl-row="${esc(key)}" aria-pressed="${on}">
        <span class="v29-save-th">${coverFor(items, fallbackIc)}</span>
        <span class="v29-save-meta"><b>${esc(title)}</b><small>Private</small></span>
        <span class="v29-save-bm ${on ? "on" : ""}">${on ? BM_FILLED : BM_OUTLINE}</span>
      </button>`;
      let rows = rowHtml("later", "Watch later", laterPosts, laterOn, "clock")
        + rowHtml("reels", "Saved Reels", reelsPosts, reelsOn, "clips");
      rows += colls.map((c) => {
        const cItems = c.ids.map((id) => saved.find((x) => x.id === id) || S.postCache.get(id)).filter(Boolean);
        return rowHtml("c:" + c.id, c.name, cItems, c.ids.includes(p.id), "bookmark");
      }).join("");
      listBox.innerHTML = rows;
    };
    render();
    if (!App.cacheGet("feed:saved")) {
      api.get("/posts/feed?tab=saved&limit=60").then((r) => { App.remember(r.posts); if (m.el.isConnected) render(); }).catch(() => {});
    }
    m.el.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (e.target.closest("[data-snew]")) {
        openNewPlaylistSheet(async (name) => {
          const next = getColls();
          next.unshift({ id: "pl_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, ids: [p.id] });
          setColls(next);
          try { await syncServerSave(p, true); } catch (err) { fail(err, "Couldn't save"); }
          openSaveToSheet(p);
        });
        return;
      }
      const btn = e.target.closest("[data-pl-row]");
      if (!btn) return;
      const key = btn.dataset.plRow;
      const dm = getDefMeta();
      let colls = getColls();
      if (key === "later") {
        if (inWatchLater(p, dm)) {
          dm.laterAdd = dm.laterAdd.filter((id) => id !== p.id);
          if (!isReelPost(p) && !dm.laterHide.includes(p.id)) dm.laterHide.push(p.id);
        } else {
          dm.laterHide = dm.laterHide.filter((id) => id !== p.id);
          if (isReelPost(p) && !dm.laterAdd.includes(p.id)) dm.laterAdd.push(p.id);
        }
        setDefMeta(dm);
      } else if (key === "reels") {
        if (inSavedReels(p, dm)) {
          dm.reelsAdd = dm.reelsAdd.filter((id) => id !== p.id);
          if (isReelPost(p) && !dm.reelsHide.includes(p.id)) dm.reelsHide.push(p.id);
        } else {
          dm.reelsHide = dm.reelsHide.filter((id) => id !== p.id);
          if (!isReelPost(p) && !dm.reelsAdd.includes(p.id)) dm.reelsAdd.push(p.id);
        }
        setDefMeta(dm);
      } else if (key.startsWith("c:")) {
        const cid = key.slice(2);
        colls = colls.map((c) => {
          if (c.id !== cid) return c;
          const has = c.ids.includes(p.id);
          return { ...c, ids: has ? c.ids.filter((id) => id !== p.id) : [p.id, ...c.ids] };
        });
        setColls(colls);
      }
      const dmAfter = getDefMeta();
      const shouldBeSaved = inWatchLater({ ...p, saved: true }, dmAfter)
        || inSavedReels({ ...p, saved: true }, dmAfter)
        || colls.some((c) => c.ids.includes(p.id));
      render();
      try {
        await syncServerSave(p, shouldBeSaved);
        if (App.refreshYou) App.refreshYou();
      } catch (err) {
        fail(err, "Couldn't update saved item");
      }
    });
  }
  App.openSaveToSheet = openSaveToSheet;

  let saveHoldTimer = 0;
  document.addEventListener("pointerdown", (e) => {
    const btn = e.target.closest('[data-action="save-post"]');
    if (!btn || (e.button && e.button !== 0)) return;
    const p = S.postCache.get(btn.dataset.id);
    if (!p) return;
    const sx = e.clientX, sy = e.clientY;
    const cancel = () => { clearTimeout(saveHoldTimer); document.removeEventListener("pointerup", cancel); document.removeEventListener("pointercancel", cancel); document.removeEventListener("pointermove", onMove); };
    const onMove = (mv) => { if (Math.hypot(mv.clientX - sx, mv.clientY - sy) > 10) cancel(); };
    saveHoldTimer = setTimeout(async () => {
      cancel();
      btn._v29Hold = Date.now();
      hideSavedToast();
      if (!p.saved) {
        const dm = getDefMeta();
        if (isReelPost(p)) dm.reelsHide = dm.reelsHide.filter((id) => id !== p.id);
        else dm.laterHide = dm.laterHide.filter((id) => id !== p.id);
        setDefMeta(dm);
        try { await syncServerSave(p, true); } catch (err) { fail(err, "Couldn't save"); return; }
      }
      openSaveToSheet(p);
    }, 420);
    document.addEventListener("pointerup", cancel, { passive: true });
    document.addEventListener("pointercancel", cancel, { passive: true });
    document.addEventListener("pointermove", onMove, { passive: true });
  }, { passive: true });

  App.actions["save-post"] = async (el, ev) => {
    ev.stopPropagation();
    if (el._v29Hold && Date.now() - el._v29Hold < 900) { el._v29Hold = 0; return; }
    const p = S.postCache.get(el.dataset.id);
    if (!p) return;
    if (p.saved) {
      hideSavedToast();
      openSaveToSheet(p);
      return;
    }
    const dm = getDefMeta();
    if (isReelPost(p)) dm.reelsHide = dm.reelsHide.filter((id) => id !== p.id);
    else dm.laterHide = dm.laterHide.filter((id) => id !== p.id);
    setDefMeta(dm);
    showSavedToast(p);
    try {
      await syncServerSave(p, true);
    } catch (e) {
      hideSavedToast();
      fail(e, "Couldn't save");
    }
  };
  App.actions["delete-post"] = async (el) => {
    const id = el.dataset.id;
    const snapPost = S.postCache.get(id);
    const cacheKeys = ["feed:recommended", "feed:following", "feed:clips", "feed:community", "feed:saved", "feed:liked", "feed:liked_reels", "mine:all", "explore"];
    const cacheSnap = [];
    cacheKeys.forEach((ck) => {
      const arr = App.cacheGet(ck);
      if (!Array.isArray(arr)) return;
      const idx = arr.findIndex((x) => x && x.id === id);
      if (idx >= 0) {
        cacheSnap.push({ ck, idx, item: arr[idx] });
        arr.splice(idx, 1);
      }
    });
    S.postCache.delete(id);
    App.closeAllModals(); App.closeDrawers();
    const cards = Array.from(document.querySelectorAll(`[data-id="${CSS.escape(id)}"]`)).filter((n) => n.matches(".ccard, .vcard, .p1-card, .p1-reel, .next-item"));
    cards.forEach((c) => {
      if (App.collapseAndRemove) c._v34Restorer = App.collapseAndRemove(c, { keepDom: true });
      else c.hidden = true;
    });
    if (S.route === "watch") App.go("/home");
    else if (App.refreshYou) App.refreshYou();

    const restore = () => {
      if (snapPost) S.postCache.set(id, snapPost);
      cacheSnap.forEach(({ ck, idx, item }) => {
        const arr = App.cacheGet(ck);
        if (Array.isArray(arr) && !arr.some((x) => x && x.id === id)) arr.splice(Math.min(idx, arr.length), 0, item);
      });
      cards.forEach((c) => { c.hidden = false; c.classList.remove("v34-collapse"); c.style.height = ""; c.style.opacity = ""; });
      if (App.paintFeed) App.paintFeed(true);
      if (App.paintPage1) App.paintPage1(true);
      if (App.refreshYou) App.refreshYou();
    };

    let undone = false;
    const commitTimer = setTimeout(async () => {
      if (undone) return;
      try {
        await api.del("/posts/" + encodeURIComponent(id));
        App.cacheDrop("stories", "mine:", "profile:", "history");
        cards.forEach((c) => c.remove());
      } catch (e) {
        restore();
        fail(e, "Couldn't delete");
      }
    }, 5000);

    if (App.toastUndo) {
      App.toastUndo("Post deleted", () => {
        undone = true;
        clearTimeout(commitTimer);
        restore();
        toast("Post restored");
      }, 5000);
    } else {
      clearTimeout(commitTimer);
      api.del("/posts/" + encodeURIComponent(id)).catch((e) => { restore(); fail(e, "Couldn't delete"); });
    }
  };

  // ---------- hover-to-preview (muted live preview inside the thumbnail) ----------
  let hov = null, hovTimer = 0;
  const inHomePreviewBand = (el) => {
    if (S.route !== "home") return true;
    const r = el.getBoundingClientRect(), center = r.top + r.height / 2;
    return el.isConnected && r.height > 0 && center >= window.innerHeight * 0.30 && center <= window.innerHeight * 0.70;
  };
  const stopPreview = () => {
    clearTimeout(hovTimer);
    if (!hov) return;
    const v = hov.querySelector("video.prev");
    if (v) { v.pause(); try { v.currentTime = 0; } catch (e) { /* ignore */ } v.remove(); }
    hov.classList.remove("previewing"); hov = null;
  };
  document.addEventListener("mouseover", (e) => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    const t = e.target.closest && e.target.closest(".thumb[data-prev]");
    if (t === hov) return;
    stopPreview();
    if (!t || !inHomePreviewBand(t)) return;
    hov = t;
    hovTimer = setTimeout(() => {
      if (hov !== t || !inHomePreviewBand(t)) { stopPreview(); return; }
      const v = document.createElement("video");
      v.className = "prev"; v.muted = true; v.loop = true; v.playsInline = true; v.preload = "metadata"; v.src = t.dataset.prev;
      t.appendChild(v);
      v.play().then(() => t.classList.add("previewing")).catch(() => v.remove());
    }, 250);
  });
  document.addEventListener("mouseout", (e) => { if (hov && !hov.contains(e.relatedTarget)) stopPreview(); });
  document.addEventListener("scroll", () => { if (hov && !inHomePreviewBand(hov)) stopPreview(); }, { capture: true, passive: true });

  // ============================================================ Home hub
  const TABS = [["recommended", "Home"], ["following", "Follow"], ["live", "Live"], ["community", "More"]];
  const feedUrl = (tab) => "/posts/feed?limit=40&tab=" + tab;
  const activateFeedPane = (tab) => {
    const t = tab || "recommended";
    const host = $("#feed-host");
    if (!host) return $("#feed");
    let active = null;
    Array.from(host.children).forEach((pane) => {
      if (!pane.dataset || !pane.dataset.homeFeed) return;
      const on = pane.dataset.homeFeed === t;
      if (on) {
        pane.id = "feed";
        pane.style.display = "block";
        active = pane;
      } else {
        if (pane.id === "feed") pane.removeAttribute("id");
        pane.style.display = "none";
      }
    });
    if (!active) {
      active = document.createElement("div");
      active.className = "home-subpane";
      active.dataset.homeFeed = t;
      active.id = "feed";
      active.style.display = "block";
      host.appendChild(active);
    }
    return active;
  };
  const loadFeed = (tab, force) => tab === "live" ? Promise.resolve([]) : App.swr("feed:" + tab, async () => App.remember((await api.get(feedUrl(tab))).posts), (d, fromCache) => {
    if (!fromCache && (S.homeTab === tab || (tab === "clips" && ["recommended", "following", "live"].includes(S.homeTab))) && S.route === "home") {
      activateFeedPane(S.homeTab);
      App.paintFeed(true);
    }
  }, { force, fresh: App.TTL_15M, skipFreshRender: true });
  App.loadFeedTab = loadFeed;
  App.pullRefreshHome = async () => {
    const tasks = [App.loadStories(true), App.loadSuggestedUsers(true), loadFeed(S.homeTab, true)];
    if (["recommended", "following", "live"].includes(S.homeTab)) {
      tasks.push(loadFeed("clips", true));
      tasks.push(loadFeed("community", true));
    }
    await Promise.allSettled(tasks);
    if (S.route === "home") {
      if (App.paintHomeStories) App.paintHomeStories(true);
      activateFeedPane(S.homeTab);
      App.paintFeed(true);
      if (App.syncHomeChrome) requestAnimationFrame(App.syncHomeChrome);
    }
  };
  App.prefetchHome = () => { ["recommended", "following", "community", "clips"].forEach((t) => loadFeed(t).catch(() => {})); App.loadStories().catch(() => {}); App.loadSuggestedUsers().catch(() => {}); };

  App.paintFeed = (forcePaint) => {
    const tab = S.homeTab || "recommended";
    const box = activateFeedPane(tab) || $("#feed");
    if (!box) return;
    const posts = App.cacheGet("feed:" + tab);
    $$("#home-tabs button").forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", String(on));
    });
    const ht = $("#home-tabs");
    if (ht && window.LokaMotion && window.LokaMotion.syncTabBar) window.LokaMotion.syncTabBar(ht, true);
    if (tab === "live") {
      if (!forcePaint && box.dataset.tab === tab && $(".empty, .v26-home-live", box)) return;
      stopPreview(); box.dataset.tab = tab; box._p1Sig = ""; box.innerHTML = App.emptyBox("play", "No one is live right now", "Live streams will show up here."); return;
    }
    if (!posts) {
      if ($(".p1-feed, .grid, .community, .x-feed", box)) return;
      box.dataset.tab = ""; box._p1Sig = ""; box.innerHTML = App.skeletonCards ? App.skeletonCards(4, "grid") : '<div class="spinner"></div>'; return;
    }
    const sig = `${tab}|${App.cacheFetchedAt ? App.cacheFetchedAt("feed:" + tab) : ""}|${posts.length}|${posts[0] ? posts[0].id : ""}`;
    if (!forcePaint && box.dataset.tab === tab && box._renderedSig === sig && $(".p1-feed, .grid, .community, .x-feed", box)) return;
    box.dataset.tab = tab;
    box._renderedSig = sig;
    stopPreview();
    const list = posts;
    if (tab === "community") {
      box.innerHTML = `<div class="community">${list.length ? list.map(ccard).join("") : App.emptyBox("users", "No community posts yet", "Share an update, a poll idea or a photo with your followers.", `<button class="btn primary" data-action="create-type" data-type="community">Write a post</button>`)}</div>`;
      return;
    }
    box.innerHTML = list.length ? `<div class="grid">${list.map(vcard).join("")}</div>`
      : App.emptyBox("play", tab === "following" ? "Nothing from people you follow yet" : "No videos here yet",
        tab === "following" ? "Follow people from Search to fill this feed." : "Be the first - upload a video or photo.",
        `<a class="btn primary" href="#/${tab === "following" ? "search" : "post"}">${tab === "following" ? "Find people" : "Upload"}</a>`);
  };
  App.routes.home = {
    mount(pane) {
      const cur = S.homeTab || "recommended";
      const subPanes = TABS.map(([k]) => `<div class="home-subpane" data-home-feed="${k}"${k === cur ? ' id="feed"' : ""} style="display:${k === cur ? "block" : "none"}"></div>`).join("");
      pane.innerHTML = `<div class="page"><div class="home-stories-tuck"><div class="home-stories-inner"><div class="story-bar hscroll" id="story-bar"></div></div></div>
        <div class="sticky-tabs"><div class="subtabs hscroll" id="home-tabs" role="tablist">${TABS.map(([k, l]) => `<button type="button" role="tab" data-nolock data-action="home-tab" data-tab="${k}" class="${k === S.homeTab ? "on" : ""}" aria-selected="${k === S.homeTab ? "true" : "false"}">${l}</button>`).join("")}</div>
        <button type="button" class="dock-plus" data-action="create-type" data-type="post" aria-label="Create">+</button></div>
        <div id="feed-host" class="home-feed-host">${subPanes}</div></div>`;
    },
    async show(ctx) {
      const paintStories = (force) => {
        const b = $("#story-bar");
        if (!b) return;
        const groups = App.cacheGet("stories") || [];
        const sugg = App.cacheGet("people:suggested") || [];
        const sSig = `${App.cacheFetchedAt ? App.cacheFetchedAt("stories") : 0}|${groups.length}|${App.cacheFetchedAt ? App.cacheFetchedAt("people:suggested") : 0}|${sugg.length}`;
        if (!force && b._storySig === sSig && $(".story-item", b)) return;
        b._storySig = sSig;
        b.innerHTML = App.storyItemsHtml(groups, true, { suggest: sugg });
      };
      App.paintHomeStories = paintStories;
      paintStories(false);
      if (!App.swrIsFresh("stories", App.TTL_15M)) {
        App.loadStories().then(() => { if (!ctx.stale()) paintStories(false); }).catch(() => {});
      }
      if (!App.swrIsFresh("people:suggested", App.TTL_15M)) {
        App.loadSuggestedUsers().then(() => { if (!ctx.stale()) paintStories(false); }).catch(() => {});
      }
      activateFeedPane(S.homeTab);
      App.paintFeed(false);
      if (["recommended", "following", "live"].includes(S.homeTab) && !App.swrIsFresh("feed:clips", App.TTL_15M)) loadFeed("clips").catch(() => {});
      if (!App.swrIsFresh("feed:" + S.homeTab, App.TTL_15M)) {
        await loadFeed(S.homeTab);
        if (!ctx.stale()) { activateFeedPane(S.homeTab); App.paintFeed(false); }
      }
      if (App.syncHomeChrome) requestAnimationFrame(App.syncHomeChrome);
      const ht = $("#home-tabs");
      if (ht && window.LokaMotion && window.LokaMotion.syncTabBar) requestAnimationFrame(() => window.LokaMotion.syncTabBar(ht, false));
    },
  };
  App.actions["home-tab"] = (el) => {
    if (!el || !el.dataset || !el.dataset.tab) return;
    if (S.homeTab === el.dataset.tab) return;
    S.homeTab = el.dataset.tab;
    activateFeedPane(S.homeTab);
    App.paintFeed(false);
    loadFeed(S.homeTab).catch(fail);
    if (App.syncHomeChrome) requestAnimationFrame(App.syncHomeChrome);
  };
  document.addEventListener("DOMContentLoaded", () => {
    const outer = App.paintFeed;
    if (!outer || outer._subPaneWrapped) return;
    const fn = function () {
      if (S.route === "home") activateFeedPane(S.homeTab || "recommended");
      return outer.apply(this, arguments);
    };
    fn._subPaneWrapped = true;
    App.paintFeed = fn;
  }, { once: true });
  App.actions["v9-search"] = () => App.go("/search");

  // ============================================================ Notifications page (v35.0 pure #000000 + native push)
  let notifTimer = 0;
  let seenNotifKeys = null;
  let seenNotifUid = "";
  const setDot = (n) => {
    ["#notif-dot", "#notif-dot-m", "#notif-dot-r"].forEach((id) => { const d = $(id); if (d) { d.hidden = !n; d.textContent = n > 9 ? "9+" : String(n || ""); } });
  };
  const notifText = (n) => n.type === "follow" ? "started following you"
    : n.type === "like" ? `liked your ${n.post.type === "photo" ? "photo" : n.post.type === "community" ? "post" : n.post.type === "clip" ? "reel" : "video"}${n.post.title ? ": " + esc(n.post.title) : ""}`
    : `commented${n.text ? ": " + esc(n.text) : ""}`;
  const notifPlainText = (n) => n.type === "follow" ? "started following you"
    : n.type === "like" ? `liked your ${n.post && n.post.type === "photo" ? "photo" : n.post && n.post.type === "community" ? "post" : n.post && n.post.type === "clip" ? "reel" : "video"}`
    : `commented${n.text ? ": " + n.text : ""}`;
  const notifDismissKey = () => "loka_notif_dismissed:" + (S.user ? S.user.id : "");
  const getDismissedNotifs = () => { try { const a = JSON.parse(localStorage.getItem(notifDismissKey()) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const setDismissedNotifs = (arr) => { try { localStorage.setItem(notifDismissKey(), JSON.stringify(arr.slice(-200))); } catch (e) { /* ignore */ } };
  const notifKey = (n) => `${n.type || ""}:${n.user && n.user.username || ""}:${n.post && n.post.id || ""}:${n.at || ""}`;

  App.pollNotifs = async () => {
    try {
      const cached = App.cacheGet("notifs");
      const r = await api.get("/users/notifications");
      const uid = S.user ? S.user.id : "";
      if (uid && seenNotifUid !== uid) {
        seenNotifUid = uid;
        seenNotifKeys = new Set();
        if (cached && Array.isArray(cached.items)) cached.items.forEach((n) => seenNotifKeys.add(notifKey(n)));
        else if (r && Array.isArray(r.items)) r.items.forEach((n) => seenNotifKeys.add(notifKey(n)));
      }
      if (seenNotifKeys && r && Array.isArray(r.items)) {
        const fresh = [];
        for (const n of r.items) {
          const k = notifKey(n);
          if (!seenNotifKeys.has(k)) {
            seenNotifKeys.add(k);
            fresh.push(n);
          }
        }
        if (fresh.length && S.route !== "notifications" && App.notifyPush) {
          fresh.slice(0, 2).forEach((n) => {
            const u = n.user || {};
            const pfp = App.avatarUrl ? App.avatarUrl(u) : (u.avatar_url || "");
            App.notifyPush({
              title: u.username || u.display_name || "Aurora",
              body: notifPlainText(n),
              pfpUrl: pfp,
              tag: notifKey(n),
              url: "#/notifications",
              actionLabel: "View",
              onAction: () => {
                if (n.type === "follow" && u.username) openProfile(u.username);
                else App.go("/notifications");
              },
            });
          });
        }
      }
      App.cacheSet("notifs", r);
      setDot(r.unread);
      return r;
    } catch (e) { return null; }
  };
  App.startNotifPolling = () => {
    clearInterval(notifTimer);
    seenNotifKeys = null;
    seenNotifUid = "";
    App.pollNotifs();
    notifTimer = setInterval(() => { if (!document.hidden) App.pollNotifs(); }, 45000);
  };
  App.stopNotifPolling = () => { clearInterval(notifTimer); setDot(0); seenNotifKeys = null; seenNotifUid = ""; };

  const NOTIF_BADGE_ICONS = {
    like: '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
    comment: '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    follow: '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><path d="M20 8v6M23 11h-6"/></svg>',
  };

  // v36: one natural inline sentence per row - "<strong>name</strong> liked your reel. 2h"
  const notifAge = (iso) => {
    const raw = App.timeAgo ? App.timeAgo(iso) : "";
    return raw === "just now" ? "now" : raw.replace(/\s+ago$/, "");
  };
  const notifLine = (n) => {
    const p = n.post, kind = p && p.type === "photo" ? "photo" : p && p.type === "community" ? "post" : p && p.type === "clip" ? "reel" : "video";
    if (n.type === "follow") return "started following you.";
    if (n.type === "like") return `liked your ${kind}.`;
    const t = String(n.text || "").trim();
    return t ? `commented: ${esc(t.length > 70 ? t.slice(0, 69) + "..." : t)}` : `commented on your ${kind}.`;
  };
  const NEW_KEYS = new WeakMap();   // first N items (N = unread count) form the "New" section; remembered so undo / swipe re-renders keep it stable

  function notifGroupLabel(iso) {
    const date = new Date(iso), today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.round((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())) / 86400000);
    return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? "This week" : "Earlier";
  }

  function paintNotificationExtras(box) {
    box.insertAdjacentHTML("afterbegin", '<button type="button" class="v35-n-follow" data-action="v35-follow-requests"><span class="v35-n-follow-icon"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="14" cy="7" r="3"/><path d="M7 20c0-6 14-6 14 0zM3 10h6M6 7v6"/></svg></span><span><b>Follow requests</b><small>Approve or ignore requests</small></span></button>');
    box.insertAdjacentHTML("beforeend", '<section class="v35-n-suggest" hidden></section>');
    const section = box.querySelector(".v35-n-suggest");
    App.loadSuggestedUsers().then(() => {
      if (!section.isConnected) return;
      const users = (App.cacheGet("people:suggested") || []).filter(u => !dismissedSuggestions.has(u.username)).slice(0, 5);
      if (!users.length) return;
      section.hidden = false;
      section.innerHTML = '<h2 class="v35-n-sec-t">Suggested for you</h2>' + users.map(u =>
        `<div class="v35-n-follow">${avatar(u, "m")}<span class="grow">${esc(u.username)}</span>${App.followBtn(u)}<button type="button" class="v35-n-dismiss" data-action="v35-dismiss-suggestion" data-user="${esc(u.username)}" aria-label="Dismiss">×</button></div>`).join("");
    }).catch(() => {});
  }
  const dismissedSuggestions = new Set();
  App.actions["v35-dismiss-suggestion"] = el => { dismissedSuggestions.add(el.dataset.user); el.parentElement.remove(); };
  App.actions["v35-follow-requests"] = () => { App.go("/messages"); setTimeout(() => { if (App.actions["v17-requests"]) App.actions["v17-requests"](); }, 100); };
  function renderNotifsInto(box, r) {
    if (!box) return;
    const hiddenKeys = new Set(getDismissedNotifs());
    const items = ((r && r.items) || []).filter((n) => !hiddenKeys.has(notifKey(n)));
    if (!items.length) {
      box.innerHTML = '<div class="v35-n-caught"><span aria-hidden="true">✓</span><b>You’re all caught up</b></div>';
      paintNotificationExtras(box);
    if (App.applyCachedCosmetics && S.user) App.applyCachedCosmetics(box);
      return;
    }
    let newKeys = NEW_KEYS.get(r);
    if (!newKeys) { newKeys = new Set(items.slice(0, Math.max(0, Number(r.unread) || 0)).map(notifKey)); NEW_KEYS.set(r, newKeys); }
    const groups = { Today: [], Yesterday: [], "This week": [], Earlier: [] };
    items.forEach((n) => groups[notifGroupLabel(n.at)].push(n));
    const order = ["Today", "Yesterday", "This week", "Earlier"];
    const rowHtml = (n) => {
      const u = n.user || {};
      const badgeKind = n.type === "like" ? "like" : n.type === "follow" ? "follow" : "comment";
      const badgeSvg = NOTIF_BADGE_ICONS[badgeKind] || NOTIF_BADGE_ICONS.comment;
      const rightHtml = n.type === "follow"
        ? `<button type="button" class="v35-n-pill" data-action="dm" data-user="${esc(u.username)}">Message</button>`
        : n.post && n.post.poster_url
          ? `<img class="v35-n-thumb" src="${esc(n.post.poster_url)}" alt="">`
          : n.post
            ? `<span class="v35-n-thumb v35-n-thumb-ph">${icon(n.post.type === "photo" ? "image" : n.post.type === "community" ? "chat" : "play")}</span>`
            : "";
      const vBadge = App.verifiedBadge ? App.verifiedBadge(u) : "";
      return `<div class="v35-n-row" data-action="notif-open" data-notif-key="${esc(notifKey(n))}" data-type="${esc(n.type || "")}" data-user="${esc(u.username || "")}" ${n.post ? `data-id="${esc(n.post.id)}" data-ptype="${esc(n.post.type || "")}"` : ""}>
        <div class="v35-n-av">${avatar(u, "m")}<span class="v35-n-badge is-${badgeKind}" aria-hidden="true">${badgeSvg}</span></div>
        <div class="v35-n-body"><strong>${esc(u.username || u.display_name)}${vBadge}</strong> ${notifLine(n)} <span class="muted v35-n-time">${esc(notifAge(n.at))}</span></div>
        ${rightHtml}
      </div>`;
    };
    const featured = items.filter(n => newKeys.has(notifKey(n)));
    const featuredKeys = new Set(featured.map(notifKey));
    order.forEach(g => { groups[g] = groups[g].filter(n => !featuredKeys.has(notifKey(n))); });
    box.innerHTML = (featured.length ? `<section class="v35-n-sec"><h2 class="v35-n-sec-t">Featured</h2>${featured.map(rowHtml).join("")}</section>` : "")
      + '<div class="v35-n-caught"><span>✓</span><b>You’re all caught up</b></div>'
      + order.filter(g => groups[g].length)
      .map(g => `<section class="v35-n-sec"><h2 class="v35-n-sec-t">${g}</h2>${groups[g].map(rowHtml).join("")}</section>`).join("");
    paintNotificationExtras(box);
    if (App.applyCachedCosmetics && S.user) App.applyCachedCosmetics(box);
    if (window.LokaMotion && window.LokaMotion.wireSwipeHost) {
      $$(".v35-n-row[data-notif-key]", box).forEach((row) => {
        window.LokaMotion.wireSwipeHost(row, {
          label: "Remove",
          bodyClass: "v35-n-row-body",
          onDelete: (host) => {
            const nk = host.dataset.notifKey;
            const prev = getDismissedNotifs();
            if (!prev.includes(nk)) setDismissedNotifs(prev.concat(nk));
            const finish = () => { if (!box.querySelector(".v35-n-row")) renderNotifsInto(box, r); };
            if (App.collapseAndRemove) App.collapseAndRemove(host, finish); else { host.remove(); finish(); }
            if (App.toastUndo) {
              App.toastUndo("Notification removed", () => {
                setDismissedNotifs(getDismissedNotifs().filter((x) => x !== nk));
                if (box.isConnected) renderNotifsInto(box, r);
              });
            }
          },
        });
      });
    }
  }

  function paintNotifPermBar(pane) {
    const slot = $("#v35-n-perm", pane);
    if (!slot) return;
    if (typeof Notification === "undefined" || Notification.permission !== "default") {
      slot.innerHTML = "";
      slot.hidden = true;
      return;
    }
    slot.hidden = false;
    slot.innerHTML = `<div class="v35-n-perm-bar">
      <div class="v35-n-perm-copy"><b>Turn on mobile notifications</b><span>Get instant push popups and chime alerts for messages and activity.</span></div>
      <button type="button" class="v35-n-perm-btn" data-action="v35-enable-push">Enable</button>
    </div>`;
  }

  App.actions["v35-enable-push"] = async () => {
    const res = App.requestNotifPermission ? await App.requestNotifPermission() : "default";
    const pane = $('[data-pane="notifications"]');
    if (pane) paintNotifPermBar(pane);
    if (res === "granted") {
      if (App.playDropletSound) App.playDropletSound(true);
      toast("Push notifications enabled");
    } else if (res === "denied") {
      toast("Notifications are blocked in browser settings", "err");
    }
  };

  App.actions["v35-notifs-back"] = () => {
    if (history.length > 1) history.back();
    else App.go("/home");
  };

  App.routes.notifications = {
    mount(pane) {
      pane.innerHTML = `<section class="v35-notifs-page">
        <header class="v35-n-head">
          <button type="button" class="v35-n-back" data-action="v35-notifs-back" aria-label="Back">${icon("back")}</button>
          <h1>Notifications</h1>
          <span class="v35-n-filter-wrap"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-9-5M6 7c-1 4 1 8-3 11h13M10 21h4M3 3l18 18"/></svg><select class="v35-n-filter" aria-label="Filter notifications"><option value="all">All activity</option><option value="follow">Follows</option><option value="like">Likes</option><option value="comment">Comments</option></select></span>
        </header>
        <div id="v35-n-perm" hidden></div>
        <div id="notif-list" class="v35-n-list"><div class="spinner"></div></div>
      </section>`;
    },
    async show() {
      const pane = $('[data-pane="notifications"]');
      const box = $("#notif-list", pane);
      if (pane) {
        paintNotifPermBar(pane);
        const filter = pane.querySelector(".v35-n-filter");
        if (filter && !filter._wired) {
          filter._wired = true;
          filter.addEventListener("change", () => {
            box.querySelectorAll(".v35-n-row").forEach(row => { row.hidden = filter.value !== "all" && row.dataset.type !== filter.value; });
          });
        }
      }
      const cached = App.cacheGet("notifs");
      if (cached && box) renderNotifsInto(box, cached);
      const r = (await App.pollNotifs()) || cached;
      if (r && box) {
        renderNotifsInto(box, r);
        if (r.unread) {
          setDot(0);
          api.post("/users/notifications/seen", {}).then(() => { if (r.unread) r.unread = 0; }).catch(() => {});
        }
      }
    },
  };

  App.actions["open-notifs"] = () => {
    App.closeDrawers();
    if (App.requestNotifPermission) App.requestNotifPermission();
    App.go("/notifications");
  };
  App.actions["notif-open"] = async (el) => {
    App.closeDrawers();
    if (el.dataset.type === "follow") { openProfile(el.dataset.user); return; }
    try {
      let p = S.postCache.get(el.dataset.id);
      if (!p) [p] = App.remember([await api.get("/posts/" + el.dataset.id)]);
      App.openPost(p);
    } catch (e) { toast("That post is no longer available", "err"); }
  };

  // ============================================================ Profiles (v13: always a full page, route defined in v13.js)
  function openProfile(username) {
    if (!username) return;
    App.closeAllModals(); App.closeDrawers();
    App.go(username === S.user.username ? "/you" : "/u/" + encodeURIComponent(username));
  }
  App.openProfile = openProfile;

  // ============================================================ v8: report / block (community safety)
  const REPORT_REASONS = [["spam", "Spam"], ["harassment", "Harassment or bullying"], ["hate", "Hate speech"], ["violence", "Violence"], ["nudity", "Nudity or sexual content"], ["scam", "Scam or fraud"], ["self_harm", "Self-harm"], ["impersonation", "Impersonation"], ["other", "Something else"]];
  /** Open the shared report sheet. `el` carries data-type / data-id / data-label (optionally data-user). */
  App.actions.report = (el) => {
    const type = el.dataset.type || "user", id = el.dataset.id || "", label = el.dataset.label || "this";
    modal(`<h3>Report</h3><p class="muted small">You're reporting <b>${esc(label)}</b>. Reports are anonymous and reviewed by moderators.</p>
      <form data-form="report" data-type="${esc(type)}" data-id="${esc(id)}" data-user="${esc(el.dataset.user || "")}">
        <div class="field"><label>Why are you reporting this?</label><select name="reason">${REPORT_REASONS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></div>
        <div class="field"><label>More details (optional)</label><textarea name="details" maxlength="1000" rows="3"></textarea></div>
        <div class="modal-actions"><button class="btn primary" type="submit">Submit report</button></div></form>`);
  };
  App.forms.report = async (form, data) => {
    await api.post("/users/report", { target_type: form.dataset.type, target_id: form.dataset.id, reason: data.reason, details: (data.details || "").trim() });
    form.closest(".modal-back").remove();
    toast("Report submitted — thanks for keeping Aurora safe");
  };
  App.actions.block = async (el) => {
    const username = el.dataset.user;
    if (!username || !(await App.confirm("Block @" + username + "?", "They won't be able to find your profile, follow you or message you, and any follow between you is removed.", "Block", true))) return;
    await api.post("/users/block", { username, block: true });
    App.closeAllModals();
    if (S.following) S.following.delete(username);
    toast("Blocked @" + username);
  };
})();
