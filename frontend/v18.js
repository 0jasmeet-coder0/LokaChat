/* =====================================================================
   LokaChat - v18.js (loaded last)
   1. Ask / Summarize: auto-sent, answered on the device, "Continue in Gemini"
   2. Multi-select share sheet, Messages follow requests by account privacy
   3. You hub, History, Library, View profile, other user's profile
   ===================================================================== */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, icon, avatar, toast, fail, modal } = App;
  App._v18 = true;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full */ } };
  const isReel = (p) => p.type === "clip" || p.format === "reel";
  const isVideoPost = (p) => !isReel(p) && p.type === "video";
  const titleOf = (p) => p.title || p.caption || "Post";
  const img = (src) => (src ? `<img src="${esc(src)}" alt="" loading="lazy">` : "");
  const getPost = async (id) => S.postCache.get(id) || App.remember([await api.get("/posts/" + encodeURIComponent(id))])[0];

  // ============================================================ 1. Ask / Summarize (no backend AI call)
  const transcript = () => {
    const v = $("#w-stage video");
    if (!v) return "";
    return Array.from(v.textTracks || []).flatMap((t) => {
      if (t.mode === "disabled") t.mode = "hidden";
      return Array.from(t.cues || []).map((c) => c.text);
    }).join(" ");
  };
  const sentences = (text) => String(text || "").split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s.length > 3);
  const chaptersOf = (p) => String(p.caption || "").split("\n").map((l) => l.trim()).filter((l) => /^(\d{1,2}:)?\d{1,2}:\d{2}\b/.test(l));
  const tagsOf = (p) => Array.from(new Set((p.tags || []).map((t) => "#" + String(t).replace(/^#/, "")).concat(`${p.title || ""} ${p.caption || ""}`.match(/#[\p{L}\p{N}_]+/gu) || [])));

  function localSummary(p) {
    const body = sentences(p.caption).filter((s) => !/^(\d{1,2}:)?\d{1,2}:\d{2}\b/.test(s) && !/^#/.test(s));
    const spoken = sentences(transcript()), chapters = chaptersOf(p), tags = tagsOf(p);
    const out = [`${p.title || "Untitled"}`, `By ${(p.author && p.author.display_name) || "unknown"}${p.duration ? " · " + App.dur(p.duration) : ""}`];
    if (body.length) out.push("", "About", ...body.slice(0, 4).map((s) => "• " + s));
    if (chapters.length) out.push("", "Chapters", ...chapters.slice(0, 12));
    if (spoken.length) out.push("", "From the captions", ...spoken.slice(0, 5).map((s) => "• " + s));
    if (tags.length) out.push("", "Tags: " + tags.join(" "));
    if (!body.length && !chapters.length && !spoken.length) out.push("", "This video has no description or captions, so there is little to summarize here.");
    return out.join("\n");
  }
  function localAnswer(p, q) {
    if (/summar|about|overview/i.test(q)) return localSummary(p);
    const words = (q.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []);
    const hits = sentences(`${p.title || ""}\n${p.caption || ""}\n${transcript()}`).filter((s) => words.some((w) => s.toLowerCase().includes(w)));
    return hits.length ? "Matching lines from this video's text:\n" + hits.slice(0, 5).map((s) => "• " + s).join("\n")
      : "I couldn't find that in the title, description or captions. Try Continue in Gemini.";
  }
  const promptFor = (p, q) => `${q}\n\nVideo title: ${p.title || "Untitled"}\nCreator: ${(p.author && p.author.display_name) || ""}\nDescription: ${(p.caption || "").slice(0, 2000)}\nCaptions: ${transcript().slice(0, 4000) || "none"}`;

  /** Chrome's built-in model, only when it is already downloaded. Returns "" when unavailable. */
  async function builtIn(prompt) {
    const LM = window.LanguageModel;
    if (!LM || !LM.create) return "";
    let session = null;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
    try {
      if (LM.availability && (await LM.availability()) !== "available") return "";
      session = await LM.create({ signal: ctl.signal });
      return String(await session.prompt("Answer briefly, using only the video details given.\n\n" + prompt, { signal: ctl.signal })).trim();
    } catch (e) { return ""; } finally { clearTimeout(timer); if (session && session.destroy) session.destroy(); }
  }

  App.actions["v13-ask"] = async (el) => {
    let p;
    try { p = await getPost(el.dataset.id); } catch (e) { fail(e); return; }
    let lastQ = "Summarize this video";
    const sheet = App.p1Sheet({
      title: "Ask about this video", cls: "v13-ask-sheet",
      info: "Answers come from Chrome's built-in AI when this browser has it, otherwise they are put together on your device from the video's title, description and captions.",
      html: `<div class="v13-ask-wrap"><div class="v13-ask-body"></div>
        <button type="button" class="v18-gemini" data-v18-gemini>Continue in Gemini</button>
        <form class="v13-askbar"><input class="v13-ask-inp" name="q" placeholder="Ask a question..." autocomplete="off">
          <button type="submit" class="v13-send" aria-label="Send">${icon("send")}</button></form></div>`,
    });
    const body = $(".v13-ask-body", sheet.el), form = $("form", sheet.el);
    const ask = async (q) => {
      lastQ = q;
      body.insertAdjacentHTML("beforeend", `<div class="v13-q-msg">${esc(q)}</div><div class="v13-ai-msg v18-ans">Thinking…</div>`);
      const out = body.lastElementChild;
      body.scrollTop = body.scrollHeight;
      out.textContent = (await builtIn(promptFor(p, q))) || localAnswer(p, q);
      body.scrollTop = body.scrollHeight;
    };
    form.addEventListener("submit", (e) => { e.preventDefault(); const q = form.elements.q.value.trim(); if (!q) return; form.elements.q.value = ""; ask(q); });
    $("[data-v18-gemini]", sheet.el).addEventListener("click", () => {
      const copied = navigator.clipboard ? navigator.clipboard.writeText(promptFor(p, lastQ)) : Promise.reject(new Error("no clipboard"));
      copied.then(() => toast("Prompt copied — paste in Gemini"), () => toast("Couldn't copy the prompt", "err"));
      window.open("https://gemini.google.com/app", "_blank", "noopener,noreferrer");
    });
    ask(lastQ);
  };
  document.addEventListener("click", (e) => {          // tapping the "Ask" heading on the flip card also asks
    const head = e.target.closest && e.target.closest(".v13-ask-h");
    const btn = head && $('[data-action="v13-ask"]', head.parentNode);
    if (btn) btn.click();
  });

  // ============================================================ 2. multi-select share sheet
  App.actions.share = async (el, ev) => {
    if (ev) ev.stopPropagation();
    let p;
    try { p = await getPost(el.dataset.id); } catch (e) { fail(e); return; }
    const url = location.origin + location.pathname + "#/watch/" + p.id;
    const m = modal(`<h3>Share</h3><input type="search" class="v18-sq" placeholder="Search" autocomplete="off">
      <div class="v18-people"><div class="spinner"></div></div>
      <div class="v18-links"><button type="button" data-sh="copy">Copy link</button><button type="button" data-sh="wa">WhatsApp</button><button type="button" data-sh="x">X</button><button type="button" data-sh="more">More</button></div>
      <button type="button" class="v18-send">Send</button>`, { cls: "sheet11 v18-share", noFocus: true });
    const grid = $(".v18-people", m.el), send = $(".v18-send", m.el), q = $(".v18-sq", m.el);
    const people = new Map(), picked = new Set();
    S.chats.filter((c) => c.type === "direct").forEach((c) => { const o = c.members.find((u) => u.id !== S.user.id); if (o) people.set(o.username, o); });
    const paint = () => {
      const rawTerm = q.value, norm = App.normQuery ? App.normQuery(rawTerm) : rawTerm.trim().toLowerCase();
      const list = Array.from(people.values()).filter((u) => !norm || (App.fuzzyMatch ? App.fuzzyMatch(`${u.username} ${u.display_name || ""}`, rawTerm) : `${u.username} ${u.display_name}`.toLowerCase().includes(norm)));
      grid.innerHTML = list.map((u) => `<button type="button" class="v18-person ${picked.has(u.username) ? "on" : ""}" data-u="${esc(u.username)}" aria-pressed="${picked.has(u.username)}">
        <span class="v18-pav">${avatar(u, "l")}<i>✓</i></span><span class="ellipsis">${esc(u.display_name)}</span></button>`).join("")
        || (App.emptyTeach ? App.emptyTeach({ icon: "users", title: norm ? `No one matched "${rawTerm.trim()}"` : "No contacts yet", text: norm ? "Try a shorter name or check the spelling." : "Follow friends or search by @username to share directly.", target: ".v18-sq" }) : '<p class="muted small">No people found.</p>');
      send.classList.toggle("show", picked.size > 0);
      send.textContent = picked.size > 1 ? `Send (${picked.size})` : "Send";
    };
    q.addEventListener("input", App.debounce(async () => {
      paint();
      const term = App.normQuery ? App.normQuery(q.value) : q.value.trim();
      if (term.length < 2) return;
      try { (await api.get("/users/search?q=" + encodeURIComponent(term))).users.forEach((u) => { if (!u.is_me) people.set(u.username, u); }); paint(); } catch (e) { /* keep local matches */ }
    }, 250));
    m.el.addEventListener("click", async (e) => {
      const person = e.target.closest(".v18-person"), link = e.target.closest("[data-sh]");
      if (person) { const u = person.dataset.u; picked.has(u) ? picked.delete(u) : picked.add(u); paint(); return; }
      if (link) {
        const k = link.dataset.sh;
        if (k === "wa") window.open("https://wa.me/?text=" + encodeURIComponent(titleOf(p) + " " + url), "_blank", "noopener,noreferrer");
        else if (k === "x") window.open("https://twitter.com/intent/tweet?text=" + encodeURIComponent(titleOf(p)) + "&url=" + encodeURIComponent(url), "_blank", "noopener,noreferrer");
        else {
          try {
            if (k === "more" && navigator.share) await navigator.share({ title: titleOf(p), url });
            else { await navigator.clipboard.writeText(url); toast("Link copied"); }
          } catch (er) { if (!er || er.name !== "AbortError") toast("Couldn't share the link", "err"); }
        }
        return;
      }
      if (!e.target.closest(".v18-send") || !picked.size) return;
      await App.busy(send, async () => {
        const payload = { k: "share", t: titleOf(p).slice(0, 90), pid: p.id, ty: p.type, fmt: p.format || (p.type === "clip" ? "reel" : "video"), th: App.postThumb(p) || "" };
        let sent = 0;
        for (const u of Array.from(picked)) { if (await App.sendToUser(u, payload)) { sent++; picked.delete(u); } }
        if (sent) toast("Sent to " + sent + (sent > 1 ? " people" : " person"));
        if (!picked.size) m.close(); else paint();
      });
    });
    api.get("/users/following").then((r) => { r.users.forEach((u) => { if (!people.has(u.username)) people.set(u.username, u); }); paint(); }).catch(() => paint());
    if (people.size) paint();
  };

  // follow requests are only shown while the account is private (CSS reads this class)
  const markPrivacy = () => document.body.classList.toggle("v18-public", !!S.user && S.user.account_privacy !== "private");
  const msgs = App.routes.messages, msgShow = msgs.show;
  msgs.show = function (ctx) { markPrivacy(); return msgShow.apply(this, arguments); };

  // ============================================================ 3. shared bits
  const myId = () => S.user.id;
  const feed = (tab, extra) => api.get(`/posts/feed?tab=${tab}&limit=60${extra || ""}`).then((r) => App.remember(r.posts));
  const swr = (key, fetcher, render, force) => App.swr(key, fetcher, () => render(), { force, fresh: Infinity }).catch(() => {});
  const cardThumb = (p) => {
    const t = App.postThumb(p);
    if (t) return img(t);
    if (p && p.media_url && (p.type === "video" || isReel(p))) {
      return `<video src="${esc(p.media_url)}#t=0.1" muted preload="metadata" playsinline></video>`;
    }
    return icon(isReel(p) ? "clips" : "play");
  };
  const card = (p) => `<div class="v18-card ${isReel(p) ? "reel" : ""}" data-action="open-post" data-id="${esc(p.id)}"><div class="th">${cardThumb(p)}</div>
    <b>${esc(titleOf(p))}</b><small>${App.num(p.views)} views</small></div>`;
  const rowThumb = (p) => {
    const t = App.postThumb(p);
    if (t) return img(t);
    if (p && p.media_url && (p.type === "video" || isReel(p))) {
      return `<video src="${esc(p.media_url)}#t=0.1" muted preload="metadata" playsinline></video>`;
    }
    return icon(isReel(p) ? "clips" : "play");
  };
  const plOrderKey = () => "loka_pl_order:" + myId();
  const readPlOrders = () => read(plOrderKey(), {});
  const writePlOrder = (kind, ids) => { const m = readPlOrders(); m[kind] = ids; write(plOrderKey(), m); };
  const applyOrder = (list, orderIds) => {
    if (!Array.isArray(orderIds) || !orderIds.length) return list;
    const rank = new Map(orderIds.map((id, i) => [id, i]));
    return list.slice().sort((a, b) => (rank.has(a.id) ? rank.get(a.id) : 1e9) - (rank.has(b.id) ? rank.get(b.id) : 1e9));
  };
  const DRAG_EQ = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 9h14M5 15h14"/></svg>';
  const row = (p, progress, reorderable) => `<div class="v18-row" data-action="open-post" data-id="${esc(p.id)}"><div class="th">${rowThumb(p)}${progress ? `<i style="width:${progress}%"></i>` : ""}</div>
    <div class="grow"><b>${esc(titleOf(p))}</b><small>${esc((p.author && p.author.display_name) || "")} · ${App.num(p.views)} views</small></div>${reorderable ? `<button type="button" class="v34-drag-handle" data-drag-handle aria-label="Drag to reorder">${DRAG_EQ}</button>` : ""}</div>`;
  const strip = (list) => (list.length ? `<div class="v18-strip hscroll" data-noswipe>${list.map(card).join("")}</div>` : '<p class="muted small v18-pad">Nothing here yet.</p>');
  const rows = (list, reorderable) => (list.length ? `<div class="v18-lib-rows">${list.map((p) => row(p, 0, reorderable)).join("")}</div>` : (App.emptyTeach ? App.emptyTeach({ icon: "play", title: "Nothing here yet", text: "Save videos or add them to this list to see them here.", ctaLabel: "Explore Home", ctaAction: "v18-go", ctaTo: "/home" }) : '<p class="muted small v18-pad">Nothing here yet.</p>'));
  const chips = (action, items, on, cls = "") => `<div class="v18-chips${cls ? " " + cls : ""} hscroll" data-noswipe>${items.map(([k, l]) => `<button type="button" data-action="${action}" data-k="${k}" class="${k === on ? "on active" : ""}" aria-selected="${k === on ? "true" : "false"}">${l}</button>`).join("")}</div>`;
  const backBar = (title, right) => `<div class="v18-bar"><button type="button" class="v18-ib" data-action="v18-back" aria-label="Back">${icon("back")}</button><b class="grow ellipsis">${esc(title)}</b>${right || ""}</div>`;
  App.actions["v18-back"] = () => { if (history.length > 1) history.back(); else App.go("/you"); };
  App.actions["v18-go"] = (el) => App.go(el.dataset.to);
  const playlists = () => read("loka_collections:" + myId(), []);
  const defMeta = () => read("loka_save_defaults:" + myId(), { laterAdd: [], laterHide: [], reelsAdd: [], reelsHide: [] });
  const inLater = (p, dm = defMeta()) => (dm.laterAdd || []).includes(p.id) || (!isReel(p) && !(dm.laterHide || []).includes(p.id));
  const inReels = (p, dm = defMeta()) => (dm.reelsAdd || []).includes(p.id) || (isReel(p) && !(dm.reelsHide || []).includes(p.id));
  const downloads = () => read("loka_downloads:" + myId(), []);

  // ---------- v29.7 shared glyphs (badges, menus) ----------
  const glyph = (d, s = 16) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const G = {
    clock: glyph('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
    like: glyph('<path d="M7 10v10H4V10z"/><path d="M7 10l4-7a2 2 0 0 1 2 2v4h5.5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 17.3 20H7"/>'),
    reels: glyph('<rect x="4.5" y="3" width="15" height="18" rx="4.5"/><path d="M10 9l5 3-5 3z"/>'),
    list: glyph('<path d="M4 7h12M4 12h12M4 17h7"/><path d="M17 14l4 3-4 3z"/>'),
    play: glyph('<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M10 9l5 3-5 3z"/>', 30),
    down: glyph('<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>', 32),
  };
  const DH = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
  const DV = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
  const dotsBtn = (id, vertical) => `<button type="button" class="v30-dots${vertical ? " v" : ""}" data-action="v30-more" data-id="${esc(id)}" aria-label="More options">${vertical ? DV : DH}</button>`;

  const dl0 = App.actions["download-post"];
  if (dl0) App.actions["download-post"] = function (el) {
    const id = el.dataset.id;
    if (S.user && id) write("loka_downloads:" + myId(), [id].concat(downloads().filter((x) => x !== id)).slice(0, 60));
    return dl0.apply(this, arguments);
  };

  // ---------- history helpers ----------
  const history_ = () => (App.cacheGet("history") || []).filter((i) => i.post.type !== "story");
  const loadHistory = (render, force) => swr("history", async () => (await api.get("/history?limit=200")).items, () => { history_().forEach((i) => App.remember([i.post])); render(); }, force);
  const progressOf = (i) => (i.duration ? Math.min(100, (i.position / i.duration) * 100) : 0);
  const hubCard = (i, count) => `<div class="v18-card" data-action="open-post" data-id="${esc(i.post.id)}"><div class="th">${img(App.postThumb(i.post))}${progressOf(i) && !count ? `<i style="width:${progressOf(i)}%"></i>` : ""}</div>
    <b>${count ? `Reels · ${count} watched` : esc(titleOf(i.post))}</b><small>${esc((i.post.author && i.post.author.display_name) || "")}</small></div>`;
  /** Items arrive newest first. Reels watched back to back (3 min apart at most) become one card. */
  function sessions(items) {
    const out = [];
    let run = null, last = 0;
    items.forEach((i) => {
      const at = Date.parse(i.watched_at);
      if (!isReel(i.post)) { run = null; out.push({ i }); return; }
      if (run && last - at <= 180000) run.n++; else { run = { i, n: 1 }; out.push(run); }
      last = at;
    });
    return out;
  }

  // ============================================================ You hub + 0ms localStorage cache
  const YOU_KEY = (uid) => "loka_v18_you:" + uid;
  let hydratedUid = "";
  function hydrateYouCache() {
    const u = S.user;
    if (!u || !u.id || hydratedUid === u.id) return;
    hydratedUid = u.id;
    const c = read(YOU_KEY(u.id), null);
    if (!c || typeof c !== "object") return;
    if (c.user) {
      ["display_name", "avatar_url", "bio", "posts", "followers", "following"].forEach((k) => {
        if (u[k] == null && c.user[k] != null) u[k] = c.user[k];
      });
    }
    [["history", "history"], ["mine:all", "mine"], ["feed:saved", "saved"], ["feed:liked", "liked"], ["feed:liked_reels", "liked_reels"], ["audios", "audios"]].forEach(([ck, prop]) => {
      if (!App.cacheGet(ck) && Array.isArray(c[prop])) {
        if (prop === "history") App.remember(c[prop].map((i) => i && i.post).filter(Boolean));
        else if (prop !== "audios") App.remember(c[prop]);
        S.cache[ck] = { data: c[prop], at: 0 };
      }
    });
  }
  function saveYouCache() {
    const u = S.user;
    if (!u || !u.id) return;
    const prev = read(YOU_KEY(u.id), {});
    write(YOU_KEY(u.id), {
      user: {
        id: u.id,
        username: u.username,
        display_name: u.display_name,
        avatar_url: u.avatar_url || "",
        bio: u.bio || "",
        posts: u.posts,
        followers: u.followers,
        following: u.following,
      },
      history: (App.cacheGet("history") || prev.history || []).slice(0, 60),
      mine: (App.cacheGet("mine:all") || prev.mine || []).slice(0, 60),
      saved: (App.cacheGet("feed:saved") || prev.saved || []).slice(0, 60),
      liked: (App.cacheGet("feed:liked") || prev.liked || []).slice(0, 60),
      liked_reels: (App.cacheGet("feed:liked_reels") || prev.liked_reels || []).slice(0, 60),
      audios: (App.cacheGet("audios") || prev.audios || []).slice(0, 60),
      at: Date.now(),
    });
  }
  if (S.user) hydrateYouCache();

  let libFilter = "recents";
  function paintYou() {
    const box = $("#v18-you"); if (!box || !S.user) return;
    stripProfileBanners(box);
    hydrateYouCache();
    const u = S.user;
    const chev = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    const items = history_(), saved = App.cacheGet("feed:saved") || [], liked = (App.cacheGet("feed:liked") || []).concat(App.cacheGet("feed:liked_reels") || []);
    const mine = App.cacheGet("mine:all") || [], audios = App.cacheGet("audios") || [], dls = downloads();
    /** One 16:9 stacked-folder row. o: { sub, badge (bottom-right pill), center (centered icon), split (2-up reel collage), menu (... button), ic (fallback icon) } */
    const folder = (to, name, posts, o = {}) => {
      const thumbs = posts.map((p) => App.postThumb(p)).filter(Boolean);
      const cover = o.split && thumbs.length > 1 ? `<span class="v30-split">${thumbs.slice(0, 2).map((s) => img(s)).join("")}</span>` : img(thumbs[0]);
      const main = `<button type="button" class="v18-folder" data-action="v18-go" data-to="${esc(to)}">
        <span class="th">${cover || icon(o.ic)}${o.center ? `<em class="v30-center">${o.center}</em>` : ""}${o.badge ? `<em class="v30-badge">${o.badge}</em>` : ""}</span><span class="grow"><b>${esc(name)}</b>${o.sub ? `<small>${o.sub}</small>` : ""}</span></button>`;
      return `<div class="v29-plrow" data-pl-to="${esc(to)}" data-pl-name="${esc(name)}">${main}<button type="button" class="v29-more" data-action="v29-pl" data-to="${esc(to)}" data-name="${esc(name)}" aria-label="Options">${DV}</button></div>`;
    };
    const dlPosts = dls.map((id) => S.postCache.get(id)).filter(Boolean);
    const dm = defMeta();
    const lists = read("loka_collections:" + myId(), []).map((c) => folder("/lib/pl/" + c.id, c.name, c.ids.map((id) => saved.find((p) => p.id === id) || S.postCache.get(id)).filter(Boolean), { sub: "Private · Playlist", badge: G.list, menu: true, ic: "bookmark" })).join("");
    const orders = readPlOrders();
    const watchLater = applyOrder(saved.filter((p) => inLater(p, dm)), orders.later), savedReels = applyOrder(saved.filter((p) => inReels(p, dm)), orders.reels);
    const dlRow = folder("/lib/downloads", "Downloads", dlPosts, { sub: "Private", center: G.down, ic: "download" });
    const base = folder("/lib/later", "Watch later", watchLater, { sub: "Private", badge: G.clock, menu: true, ic: "clock" })
      + folder("/channel", "Your videos", mine, { sub: mine.length + (mine.length === 1 ? " video" : " videos"), center: G.play, ic: "play" })
      + folder("/lib/liked", "Liked videos", liked, { sub: "Private", badge: G.like, menu: true, ic: "heart" })
      + dlRow
      + folder("/lib/reels", "Saved Reels", savedReels, { sub: "Private", badge: G.reels, split: true, menu: true, ic: "clips" })
      + lists;
    const library = libFilter === "downloaded" ? dlRow
      : libFilter === "playlists" ? lists + `<button type="button" class="v18-pill" data-action="v18-go" data-to="/saved">New playlist</button>`
      : libFilter === "music" ? (audios.length ? audios.map((t) => `<div class="v18-folder"><span class="th">${img(t.cover) || icon("music")}</span><span class="grow"><b>${esc(t.title)}</b><small>${esc(t.artist || "")}</small>${App.audioChip(t.url, { label: "30s" })}</span></div>`).join("") : '<p class="muted small v18-pad">No saved music yet.</p>')
      : base;
    const reelsSeen = items.filter((i) => isReel(i.post));
    const deckCard = (seen) => `<div class="v18-card v30-pc deck" data-action="v18-go" data-to="/history"><div class="th"><span class="v30-col" style="--n:${Math.max(1, Math.min(3, seen.length))}">${seen.slice(0, 3).map((i) => img(App.postThumb(i.post))).join("")}</span><em class="v30-badge">${G.reels}</em><button type="button" class="v30-dots" data-action="v18-go" data-to="/history" aria-label="Open history">${DH}</button></div><b>Reels</b><small>${seen.length} watched</small></div>`;
    const wide = (p) => `<div class="v18-card v30-pc" data-action="open-post" data-id="${esc(p.id)}"><div class="th">${img(App.postThumb(p))}${dotsBtn(p.id)}</div><b>${esc(titleOf(p))}</b><small>${esc((p.author && p.author.display_name) || "")}</small></div>`;
    const preview = (reelsSeen.length ? deckCard(reelsSeen) : "")
      + items.filter((i) => !isReel(i.post)).slice(0, 14).map((i) => wide(i.post)).join("");
    const histHtml = preview ? `<div class="v18-strip v29-prev hscroll" data-v24="1" data-noswipe>${preview}</div>` : '<p class="muted small v18-pad">Videos you watch show up here.</p>';
    const chipsHtml = chips("v18-lib", [["recents", `<span>Recents</span>${chev("m6 9 6 6 6-6")}`], ["downloaded", "Downloaded"], ["playlists", "Playlists"], ["music", "Music"]], libFilter, "v30-lib-chips");
    const postCount = App.num((mine.length ? mine.filter((p) => p.type !== "story").length : u.posts) || 0);
    const followersCount = App.num(u.followers || 0);
    const followingCount = App.num(u.following || 0);
    const avKey = `${u.avatar_url || ""}|${u.display_name || ""}|${u.username || ""}`;

    const wireYouPlaylists = () => {
      if (!window.LokaMotion || !window.LokaMotion.wireSwipeHost) return;
      $$(".v29-plrow[data-pl-to^='/lib/pl/']", box).forEach((plRow) => {
        window.LokaMotion.wireSwipeHost(plRow, {
          label: "Delete",
          onDelete: (host) => {
            const to = host.dataset.plTo || "", pid = to.slice(8), pname = host.dataset.plName || "Playlist";
            const prev = playlists();
            write("loka_collections:" + myId(), prev.filter((c) => c.id !== pid));
            const finish = () => { box._libHtml = ""; paintYou(); };
            if (App.collapseAndRemove) App.collapseAndRemove(host, finish); else finish();
            if (App.toastUndo) {
              App.toastUndo(`Deleted "${pname}"`, () => { write("loka_collections:" + myId(), prev); box._libHtml = ""; paintYou(); });
            }
          },
        });
      });
    };
    if (box.dataset.youReady !== "1" || box.dataset.youUid !== u.id) {
      box.dataset.youReady = "1";
      box.dataset.youUid = u.id;
      box._avKey = avKey;
      box._histHtml = histHtml;
      box._chipsHtml = chipsHtml;
      box._libHtml = library;
      box.innerHTML = `<div class="v18-me"><span data-you-av>${avatar(u, "xl")}</span><div class="grow"><h2 data-you-name>${esc(u.display_name)}</h2><span class="muted" data-you-handle>@${esc(u.username)}</span>
          <div class="v29-stats"><div><b data-stat="posts">${postCount}</b><span>Posts</span></div><div><b data-stat="followers">${followersCount}</b><span>Followers</span></div><div><b data-stat="following">${followingCount}</b><span>Following</span></div></div></div></div>
        <div class="v18-two v31-acts"><button type="button" class="v18-pill v31-white" data-action="v18-go" data-to="/channel">View channel</button><button type="button" class="v18-pill v31-dark" data-action="v18-premium">Get Premium</button></div>
        <div class="v18-mini v30-mini"><button type="button" data-action="open-switcher">Switch account</button><button type="button" data-action="v18-google">Google Account</button></div>
        <button type="button" class="v18-h" data-v24="1" data-action="v18-go" data-to="/history"><b class="v24-hist">History<i class="v24-chev">${chev("m9 5 7 7-7 7")}</i></b></button>
        <div data-you-hist>${histHtml}</div>
        <div class="v18-h"><b>Library</b></div>
        <div data-you-chips>${chipsHtml}</div>
        <div class="v18-folders" data-you-lib>${library}</div>`;
      wireYouPlaylists();
      return;
    }

    // Refresh counts and changed sections in place (never tear down the header or History chevron)
    const nameEl = $("[data-you-name]", box), handleEl = $("[data-you-handle]", box), avEl = $("[data-you-av]", box);
    if (nameEl && nameEl.textContent !== String(u.display_name || "")) nameEl.textContent = u.display_name || "";
    if (handleEl && handleEl.textContent !== `@${u.username}`) handleEl.textContent = `@${u.username}`;
    if (avEl && box._avKey !== avKey) { box._avKey = avKey; avEl.innerHTML = avatar(u, "xl"); }
    const pEl = $('[data-stat="posts"]', box), frEl = $('[data-stat="followers"]', box), fgEl = $('[data-stat="following"]', box);
    if (pEl && pEl.textContent !== String(postCount)) pEl.textContent = String(postCount);
    if (frEl && frEl.textContent !== String(followersCount)) frEl.textContent = String(followersCount);
    if (fgEl && fgEl.textContent !== String(followingCount)) fgEl.textContent = String(followingCount);
    const histBox = $("[data-you-hist]", box), chipsBox = $("[data-you-chips]", box), libBox = $("[data-you-lib]", box);
    if (histBox && box._histHtml !== histHtml) { box._histHtml = histHtml; histBox.innerHTML = histHtml; }
    if (chipsBox) {
      if (!chipsBox.children.length) {
        box._chipsHtml = chipsHtml;
        chipsBox.innerHTML = chipsHtml;
      } else {
        $$("button[data-k]", chipsBox).forEach((b) => {
          const on = b.dataset.k === libFilter;
          b.classList.toggle("on", on);
          b.classList.toggle("active", on);
          b.setAttribute("aria-selected", String(on));
        });
      }
    }
    if (libBox && box._libHtml !== library) { box._libHtml = library; libBox.innerHTML = library; }
    wireYouPlaylists();
  }
  App.routes.you = {
    _v18: true,
    mount(pane) { pane.innerHTML = '<div class="page narrow v18-page" id="v18-you"></div>'; hydrateYouCache(); },
    show() {
      S.youTab = S.youTab || "posts"; S.scrollTo = null;
      hydrateYouCache();
      paintYou();
      const syncAndPaint = () => { saveYouCache(); paintYou(); };
      App.swr("auth:me", () => api.get("/auth/me"), (u) => { if (S.user && u) { S.user = { ...S.user, ...u }; syncAndPaint(); } }, { fresh: Infinity }).catch(() => {});
      loadHistory(syncAndPaint);
      swr("mine:all", () => feed("mine"), syncAndPaint);
      swr("feed:saved", () => feed("saved"), syncAndPaint);
      swr("feed:liked", () => feed("liked"), syncAndPaint);
      swr("feed:liked_reels", () => feed("liked_reels"), syncAndPaint);
      if (!App.swrIsFresh || !App.swrIsFresh("audios", Infinity)) {
        App.swr("audios", () => App.loadAudios(), syncAndPaint, { fresh: Infinity }).catch(() => {});
      }
    },
  };
  App.pullRefreshYou = async () => {
    const syncAndPaint = () => { saveYouCache(); paintYou(); };
    await Promise.allSettled([
      App.swr("auth:me", () => api.get("/auth/me"), (u) => { if (S.user && u) { S.user = { ...S.user, ...u }; } }, { force: true, fresh: Infinity }),
      loadHistory(() => {}, true),
      App.swr("mine:all", () => feed("mine"), () => {}, { force: true, fresh: Infinity }),
      App.swr("feed:saved", () => feed("saved"), () => {}, { force: true, fresh: Infinity }),
      App.swr("feed:liked", () => feed("liked"), () => {}, { force: true, fresh: Infinity }),
      App.swr("feed:liked_reels", () => feed("liked_reels"), () => {}, { force: true, fresh: Infinity }),
      App.swr("audios", () => App.loadAudios(true), () => {}, { force: true, fresh: Infinity }),
    ]);
    syncAndPaint();
  };
  App.refreshYou = () => { if (S.route === "you") { saveYouCache(); paintYou(); } };
  App.actions["v18-lib"] = (el) => { libFilter = el.dataset.k; paintYou(); };
  App.actions["v18-premium"] = () => {
    if (App.openPremium) App.openPremium(); else toast("Premium isn't available yet");
  };
  App.actions["v18-google"] = () => window.open("https://myaccount.google.com/", "_blank", "noopener,noreferrer");
  App.actions["more-saved"] = () => { App.closeMenus(); App.go("/saved"); };
  App.actions["more-liked"] = () => { App.closeMenus(); App.go("/lib/liked"); };

  // ---------- one library folder ----------
  App.routes.lib = {
    mount(pane) { pane.innerHTML = '<div class="page narrow v18-page" id="v18-lib"><div class="spinner"></div></div>'; },
    async show(ctx) {
      hydrateYouCache();
      const kind = ctx.args[0], box = $(".v18-page", ctx.pane);
      const pl = kind === "pl" && playlists().find((c) => c.id === ctx.args[1]);
      const title = kind === "liked" ? "Liked videos"
        : kind === "downloads" ? "Downloads"
        : kind === "later" ? "Watch later"
        : kind === "reels" ? "Saved Reels"
        : pl ? pl.name : "Library";
      const reorderable = kind === "later" || kind === "pl" || kind === "reels";
      const renderList = (list) => {
        if (ctx.stale()) return;
        const nextHtml = backBar(title) + rows(list, reorderable);
        if (box._v18LibHtml === nextHtml) return;
        box._v18LibHtml = nextHtml;
        box.innerHTML = nextHtml;
        const listWrap = $(".v18-lib-rows", box);
        if (listWrap && window.LokaMotion) {
          if (reorderable && window.LokaMotion.wireDragList) {
            window.LokaMotion.wireDragList(listWrap, (orderedIds) => {
              if (kind === "pl" && pl) {
                write("loka_collections:" + myId(), playlists().map((c) => (c.id === pl.id ? { ...c, ids: orderedIds } : c)));
              } else {
                writePlOrder(kind, orderedIds);
              }
            });
          }
          if (window.LokaMotion.wireSwipeHost) {
            $$(".v18-row[data-id]", listWrap).forEach((rEl) => {
              window.LokaMotion.wireSwipeHost(rEl, {
                label: "Remove",
                onDelete: (host) => {
                  const pid = host.dataset.id;
                  if (kind === "pl" && pl) {
                    const prev = playlists();
                    write("loka_collections:" + myId(), prev.map((c) => (c.id === pl.id ? { ...c, ids: c.ids.filter((x) => x !== pid) } : c)));
                    const done = () => { renderList(list.filter((x) => x.id !== pid)); paintYou(); };
                    if (App.collapseAndRemove) App.collapseAndRemove(host, done); else done();
                    if (App.toastUndo) App.toastUndo("Removed from playlist", () => { write("loka_collections:" + myId(), prev); renderList(list); paintYou(); });
                  } else if (kind === "later" || kind === "reels") {
                    const prevDm = defMeta();
                    const nextDm = { laterAdd: (prevDm.laterAdd || []).slice(), laterHide: (prevDm.laterHide || []).slice(), reelsAdd: (prevDm.reelsAdd || []).slice(), reelsHide: (prevDm.reelsHide || []).slice() };
                    if (kind === "later") { nextDm.laterAdd = nextDm.laterAdd.filter((x) => x !== pid); if (!nextDm.laterHide.includes(pid)) nextDm.laterHide.push(pid); }
                    else { nextDm.reelsAdd = nextDm.reelsAdd.filter((x) => x !== pid); if (!nextDm.reelsHide.includes(pid)) nextDm.reelsHide.push(pid); }
                    write("loka_save_defaults:" + myId(), nextDm);
                    const done = () => { renderList(list.filter((x) => x.id !== pid)); paintYou(); };
                    if (App.collapseAndRemove) App.collapseAndRemove(host, done); else done();
                    if (App.toastUndo) App.toastUndo("Removed from " + title, () => { write("loka_save_defaults:" + myId(), prevDm); renderList(list); paintYou(); });
                  }
                },
              });
            });
          }
        }
      };
      if (kind === "liked") {
        const paintLiked = () => {
          const orders = readPlOrders();
          renderList(applyOrder((App.cacheGet("feed:liked") || []).concat(App.cacheGet("feed:liked_reels") || []), orders.liked));
        };
        if (App.cacheGet("feed:liked") || App.cacheGet("feed:liked_reels")) paintLiked();
        swr("feed:liked", () => feed("liked"), () => { saveYouCache(); paintLiked(); });
        swr("feed:liked_reels", () => feed("liked_reels"), () => { saveYouCache(); paintLiked(); });
      } else if (kind === "downloads") {
        const cDls = downloads().map((id) => S.postCache.get(id)).filter(Boolean);
        if (cDls.length) renderList(cDls);
        const missing = downloads().filter((id) => !S.postCache.has(id));
        if (missing.length) {
          await Promise.all(missing.map((id) => getPost(id).catch(() => null)));
          renderList(downloads().map((id) => S.postCache.get(id)).filter(Boolean));
        } else if (!cDls.length) {
          renderList([]);
        }
      } else {
        const dm = defMeta();
        const extract = (saved) => {
          const orders = readPlOrders();
          if (kind === "later") return applyOrder(saved.filter((p) => inLater(p, dm)), orders.later);
          if (kind === "reels") return applyOrder(saved.filter((p) => inReels(p, dm)), orders.reels);
          if (pl) {
            const byId = new Map(saved.map((p) => [p.id, p]));
            return pl.ids.map((id) => byId.get(id) || S.postCache.get(id)).filter(Boolean);
          }
          return [];
        };
        const cachedSaved = App.cacheGet("feed:saved");
        if (Array.isArray(cachedSaved)) renderList(extract(cachedSaved));
        swr("feed:saved", () => feed("saved"), () => { saveYouCache(); renderList(extract(App.cacheGet("feed:saved") || [])); });
      }
    },
  };

  // ============================================================ full History
  let histFilter = "all", histQuery = "";
  const searchHistory = () => {
    const box = $("#v18-hist"); if (!box) return;
    const raw = histQuery;
    const norm = App.normQuery ? App.normQuery(raw) : raw.trim().toLowerCase();
    let visibleCount = 0;
    $$('[data-action="open-post"]', box).forEach((el) => {
      const hit = !norm || (App.fuzzyMatch ? App.fuzzyMatch(el.textContent, raw) : el.textContent.toLowerCase().includes(norm));
      el.hidden = !hit;
      if (hit) visibleCount++;
    });
    $$(".v18-day", box).forEach((h) => {
      let any = false;
      for (let n = h.nextElementSibling; n && !n.classList.contains("v18-day") && !n.classList.contains("v34-hist-empty"); n = n.nextElementSibling) {
        if (n.matches('[data-action="open-post"]') && !n.hidden) { any = true; break; }
        if (n.classList.contains("v18-strip") && $$('[data-action="open-post"]:not([hidden])', n).length) { any = true; break; }
      }
      h.hidden = !any;
    });
    const oldEmpty = $(".v34-hist-empty", box);
    if (norm && visibleCount === 0) {
      const samples = Array.from(new Set(history_().slice(0, 8).map((i) => (i.post && i.post.author && i.post.author.display_name) || titleOf(i.post).split(" ")[0]).filter((s) => s && s.length >= 3))).slice(0, 3);
      const html = `<div class="v34-hist-empty">${App.emptyTeach
        ? App.emptyTeach({ icon: "history", title: `No history matched "${raw.trim()}"`, text: "Search ignores punctuation and small typos. Try a creator name or clear the search:", chips: samples.length ? samples : ["Music", "Reels"], ctaLabel: "Clear search", ctaAction: "v34-hist-clr", target: ".v29-hq" })
        : '<p class="muted small v18-pad">No matching history.</p>'}</div>`;
      if (oldEmpty) oldEmpty.outerHTML = html;
      else box.insertAdjacentHTML("beforeend", html);
    } else if (oldEmpty) {
      oldEmpty.remove();
    }
  };
  App.actions["v34-hist-clr"] = () => { histQuery = ""; const inp = $(".v29-hq"); if (inp) inp.value = ""; searchHistory(); };
  document.addEventListener("input", (e) => { if (e.target.matches(".v29-hq")) { histQuery = e.target.value; searchHistory(); } });
  const dayLabel = (d) => {
    const mid = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((mid(new Date()) - mid(d)) / 86400000);
    return diff === 0 ? "Today" : diff === 1 ? "Yesterday" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  };
  const reelCard = (i) => { const p = i.post; return `<div class="v30-hc" data-action="open-post" data-id="${esc(p.id)}"><div class="th">${img(App.postThumb(p))}<span class="v30-scrim"></span>${dotsBtn(p.id)}<div class="v30-ov"><b>${esc(titleOf(p))}</b><small>${App.num(p.views)} views</small></div></div></div>`; };
  const videoRow = (i) => { const p = i.post, pr = progressOf(i); return `<div class="v30-hr" data-action="open-post" data-id="${esc(p.id)}"><div class="th">${img(App.postThumb(p))}${p.duration ? `<span class="v30-dur">${App.dur(p.duration)}</span>` : ""}${pr ? `<i style="width:${pr}%"></i>` : ""}</div><div class="grow"><b>${esc(titleOf(p))}</b><small>${esc((p.author && p.author.display_name) || "")}</small><small>${App.num(p.views)} views</small></div>${dotsBtn(p.id, true)}</div>`; };
  function paintHistory() {
    const box = $("#v18-hist"); if (!box) return;
    const days = new Map();
    history_().filter((i) => histFilter === "videos" ? !isReel(i.post) : histFilter === "reels" ? isReel(i.post) : histFilter === "music" ? !!i.post.music : true)
      .forEach((i) => { const k = dayLabel(new Date(i.watched_at)); if (!days.has(k)) days.set(k, []); days.get(k).push(i); });
    box.innerHTML = `<div class="v18-bar v30-hbar"><button type="button" class="v18-ib" data-action="v18-back" aria-label="Back">${icon("back")}</button><span class="grow"></span><button type="button" class="v18-ib" data-action="v30-hsearch" aria-label="Search">${icon("search")}</button><button type="button" class="v18-ib" data-action="v30-hmenu" aria-label="More">${DV}</button></div><h1 class="v30-h1">History</h1><input type="search" class="v18-sq v29-hq" placeholder="Search watch history" value="${esc(histQuery)}">` + chips("v18-hf", [["all", "All"], ["videos", "Videos"], ["reels", "Reels"], ["music", "Music"]], histFilter)
      + (Array.from(days).map(([day, list]) => {
        const reels = list.filter((i) => isReel(i.post)), videos = list.filter((i) => !isReel(i.post));
        return `<h3 class="v18-day">${esc(day)}</h3>${reels.length ? `<div class="v18-strip hscroll" data-noswipe>${reels.map(reelCard).join("")}</div>` : ""}${videos.map(videoRow).join("")}`;
      }).join("") || (App.emptyTeach ? App.emptyTeach({ icon: "history", title: "No watch history yet", text: "Videos and Reels you watch appear here so you can jump back in anytime.", ctaLabel: "Explore videos", ctaAction: "v18-go", ctaTo: "/home" }) : '<p class="muted small v18-pad">No history here yet.</p>'));
    searchHistory();
  }
  App.routes.history = {
    mount(pane) { pane.innerHTML = '<div class="page narrow v18-page" id="v18-hist"></div>'; },
    show() { paintHistory(); loadHistory(paintHistory); },
  };
  App.actions["v18-hf"] = (el) => { histFilter = el.dataset.k; paintHistory(); };
  App.actions["v30-hsearch"] = () => { const q = $(".v29-hq"); if (q) q.focus(); };
  App.actions["v30-hmenu"] = () => toast("History options aren't available yet");
  App.actions["v30-more"] = (el, ev) => {            // the ... on a watched card or row
    if (ev) ev.stopPropagation();
    const id = el.dataset.id; if (!id) return;
    const m = modal(`<h3>Options</h3><div class="v18-menu"><button type="button" data-o="open">Open</button><button type="button" data-o="share">Share</button></div>`, { cls: "sheet11", noFocus: true });
    m.el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-o]"); if (!b) return;
      m.close();
      if (b.dataset.o === "open") App.openPost(id); else App.actions.share({ dataset: { id } });
    });
  };

  // ============================================================ View profile + other users
  const links = (text) => (String(text || "").match(/https:\/\/[^\s]+/g) || []).map((l) => `<a href="${esc(l)}" target="_blank" rel="noopener noreferrer">${esc(l.replace(/^https:\/\//, ""))}</a>`).join("");
  const identity = (u, count) => `<div class="v18-id">${avatar(u, "xl")}<div class="grow"><h2>${esc(u.display_name || u.username)}</h2><span class="muted">@${esc(u.username)}</span>
      <div class="muted small">${App.num(u.followers || 0)} followers · ${App.num(count)} posts</div></div></div>
    ${u.bio ? `<p class="v18-bio">${esc(u.bio)}</p>` : ""}<div class="v18-links2">${links(u.bio)}</div>`;
  function tabBody(tab, posts, own) {
    const videos = posts.filter(isVideoPost), reels = posts.filter(isReel), other = posts.filter((p) => p.type === "photo" || p.type === "community");
    if (tab === "home") return `<div class="v18-h"><b>For You</b></div>${strip(videos)}<div class="v18-h"><b>Reels</b></div>${strip(reels)}${other.length ? `<div class="v18-h"><b>Posts</b></div>${rows(other)}` : ""}`;
    if (tab === "live") return '<p class="muted small v18-pad">No live streams yet.</p>';
    if (tab === "videos") return rows(videos);
    if (tab === "reels") return reels.length ? `<div class="v18-grid">${reels.map(card).join("")}</div>` : rows([]);
    if (tab === "posts") return rows(other);
    const lists = own ? playlists() : [];
    return lists.length ? lists.map((c) => `<button type="button" class="v18-folder" data-action="v18-go" data-to="/lib/pl/${esc(c.id)}"><span class="th">${icon("bookmark")}</span><span class="grow"><b>${esc(c.name)}</b><small>${c.ids.length} items</small></span></button>`).join("") : '<p class="muted small v18-pad">No playlists yet.</p>';
  }
  const listable = (posts) => posts.filter((p) => p.type !== "story");

  const stripProfileBanners = (root) => {
    if (!root) return;
    root.classList.remove("v27-has-banner");
    $$(".v18-banner, .v27-banner, .v27-you-banner-wrap", root).forEach((n) => n.remove());
  };
  if (window.LokaBus && typeof window.LokaBus.onDomChange === "function") {
    window.LokaBus.onDomChange(() => {
      ["#v18-you", "#v18-channel", "#v18-user"].forEach((sel) => {
        const el = $(sel);
        if (el) stripProfileBanners(el);
      });
    });
  }

  let tabRenderSeq = 0;
  function renderTabBodyLazy(body, tab, posts, own) {
    if (!body) return;
    const seq = ++tabRenderSeq;
    if (tab === "reels" || tab === "videos") {
      const list = posts.filter(tab === "reels" ? isReel : isVideoPost);
      if (!list.length) {
        body.innerHTML = rows([]);
        return;
      }
      const BATCH = 18;
      const first = list.slice(0, BATCH);
      const rest = list.slice(BATCH);
      if (tab === "reels") {
        body.innerHTML = `<div class="v18-grid">${first.map(card).join("")}</div>`;
        if (rest.length) {
          const grid = $(".v18-grid", body);
          let idx = 0;
          const step = () => {
            if (seq !== tabRenderSeq || !grid || !grid.isConnected) return;
            const chunk = rest.slice(idx, idx + BATCH);
            if (!chunk.length) return;
            grid.insertAdjacentHTML("beforeend", chunk.map(card).join(""));
            idx += BATCH;
            if (idx < rest.length) requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }
      } else {
        body.innerHTML = `<div class="v18-lib-rows">${first.map((p) => row(p)).join("")}</div>`;
        if (rest.length) {
          const listEl = $(".v18-lib-rows", body);
          let idx = 0;
          const step = () => {
            if (seq !== tabRenderSeq || !listEl || !listEl.isConnected) return;
            const chunk = rest.slice(idx, idx + BATCH);
            if (!chunk.length) return;
            listEl.insertAdjacentHTML("beforeend", chunk.map((p) => row(p)).join(""));
            idx += BATCH;
            if (idx < rest.length) requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }
      }
      return;
    }
    body.innerHTML = tabBody(tab, posts, own);
  }
  function syncProfileTabBtns(scope, activeKey) {
    $$(".v29-tabs .v18-chips button[data-k]", scope).forEach((b) => {
      const on = b.dataset.k === activeKey;
      b.classList.toggle("on", on);
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  const TABS = [["home", "Home"], ["videos", "Videos"], ["reels", "Reels"], ["live", "Live"], ["playlists", "Playlists"]];
  let myTab = "home";
  function paintChannel(tabOnly) {
    const box = $("#v18-channel"); if (!box || !S.user) return;
    const u = S.user, posts = listable(App.cacheGet("mine:all") || []);
    const identKey = `${u.id}|${u.username}|${u.display_name || ""}|${u.avatar_url || ""}|${u.bio || ""}|${u.followers || 0}|${posts.length}`;
    if (!tabOnly && (box.dataset.chUid !== u.id || box._identKey !== identKey || !$("[data-tab-body]", box))) {
      box.dataset.chUid = u.id;
      box._identKey = identKey;
      box.innerHTML = backBar("@" + u.username) + identity(u, posts.length)
        + `<div class="v18-two"><button type="button" class="v18-pill" data-action="v12-analytics">Analytics</button><button type="button" class="v18-pill" data-action="v29-edit">Edit channel</button></div>
        <button type="button" class="v18-pill wide" data-action="v18-ct" data-k="posts">Community</button>
        <div class="v29-tabs">${chips("v18-ct", TABS, myTab)}</div><div class="v18-tab-body" data-tab-body></div>`;
    } else {
      syncProfileTabBtns(box, myTab);
    }
    stripProfileBanners(box);
    renderTabBodyLazy($("[data-tab-body]", box), myTab, posts, true);
  }
  App.routes.channel = {
    mount(pane) { pane.innerHTML = '<div class="page narrow v18-page" id="v18-channel"></div>'; },
    show() { paintChannel(); swr("mine:all", () => feed("mine"), () => paintChannel()); },
  };
  App.actions["v18-ct"] = (el) => { myTab = el.dataset.k; paintChannel(true); };
  const editProfile = App.forms["edit-profile"];
  App.forms["edit-profile"] = async function () { await editProfile.apply(this, arguments); saveYouCache(); paintChannel(); paintYou(); };

  let other = { name: "", u: null, posts: [], tab: "home" };
  function paintOther(tabOnly) {
    const box = $("#v18-user"), u = other.u; if (!box || !u) return;
    const count = u.posts != null ? u.posts : other.posts.length;
    const identKey = `${u.id || u.username}|${u.username}|${u.display_name || ""}|${u.avatar_url || ""}|${u.bio || ""}|${u.followers || 0}|${count}|${!!u.locked}|${!!u.can_message}|${!!u.is_following}`;
    if (!tabOnly && (box.dataset.otherName !== u.username || box._identKey !== identKey || !$("[data-tab-body]", box))) {
      box.dataset.otherName = u.username;
      box._identKey = identKey;
      box.innerHTML = backBar("@" + u.username, `<button type="button" class="v18-ib" data-action="v18-go" data-to="/search" aria-label="Search">${icon("search")}</button>
          <button type="button" class="v18-ib" data-action="v18-more" aria-label="More">⋮</button>`)
        + identity(u, count)
        + `<div class="v18-two">${App.followBtn(u, "v18-pill")}${u.can_message ? `<button type="button" class="v18-pill" data-action="dm" data-user="${esc(u.username)}">Message</button>` : ""}</div>
        <div class="v29-tabs">${chips("v18-ot", TABS, other.tab)}</div>
        <div class="v18-tab-body" data-tab-body></div>`;
    } else {
      syncProfileTabBtns(box, other.tab);
    }
    stripProfileBanners(box);
    const body = $("[data-tab-body]", box);
    if (u.locked) {
      if (body) body.innerHTML = '<p class="muted center v18-pad">This account is private. Follow to see their posts.</p>';
      return;
    }
    renderTabBodyLazy(body, other.tab, other.posts, false);
  }
  App.routes.u = {
    mount(pane) { pane.innerHTML = '<div class="page narrow v18-page" id="v18-user"><div class="spinner"></div></div>'; },
    async show(ctx) {
      const name = ctx.args[0];
      if (!name) { App.go("/home"); return; }
      if (name === S.user.username) { App.go("/you"); return; }
      const cachedProf = App.cacheGet("profile:" + name);
      const cachedPosts = App.cacheGet("user_posts:" + name);
      if (other.name !== name) other = { name, u: cachedProf || null, posts: Array.isArray(cachedPosts) ? cachedPosts : [], tab: "home" };
      else {
        if (!other.u && cachedProf) other.u = cachedProf;
        if (!other.posts.length && Array.isArray(cachedPosts)) other.posts = cachedPosts;
      }
      if (other.u) paintOther();
      await App.swr("profile:" + name, () => api.get("/users/" + encodeURIComponent(name)), (u) => { if (!ctx.stale()) { other.u = u; paintOther(); } }, { fresh: Infinity });
      if (!other.u || other.u.locked || ctx.stale()) return;
      try {
        await App.swr("user_posts:" + name, async () => listable(await feed("user", "&username=" + encodeURIComponent(name))), (posts) => {
          if (!ctx.stale()) { other.posts = Array.isArray(posts) ? posts : []; paintOther(); }
        }, { fresh: Infinity });
      } catch (e) { if (!other.posts.length) fail(e, "Couldn't load posts"); }
    },
  };
  App.actions["v18-ot"] = (el) => { other.tab = el.dataset.k; paintOther(true); };
  App.actions["v18-more"] = () => {
    const u = other.u; if (!u) return;
    modal(`<h3>@${esc(u.username)}</h3><div class="v18-menu">
      <button type="button" data-action="report" data-type="user" data-id="${esc(u.id)}" data-label="@${esc(u.username)}">Report</button>
      <button type="button" data-action="block" data-user="${esc(u.username)}">Block</button></div>`, { cls: "sheet11", noFocus: true });
  };

  // ---------- v29.3 / v32.4: profile & channel avatar picker (GIFs + Photos tabs) + edit channel ----------
  const line = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const pfpIco = {
    gallery: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>',
    camera: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  };
  App.openAvatarPicker = function openAvatarPicker(opts) {
    opts = opts || {};
    const prefix = opts.prefix || "avatar";
    const applyFile = opts.onUpload || (async (file) => {
      const up = await App.prepareAvatarUpload(file, prefix);
      if (!up) return false;
      await api.upload(up.path, up.file, up.contentType);
      S.user = { ...S.user, ...(await api.patch("/users/me", { avatar_path: up.path })) };
      $$(".v29-pfp .avatar").forEach((av) => { av.outerHTML = avatar(S.user, "xl"); });
      App.setRailAvatar(); saveYouCache(); paintChannel(); paintYou();
      if (App.refreshCosmetics) App.refreshCosmetics();
      toast("Profile picture updated");
      return true;
    });

    const m = modal(`<div class="v18-pfp-sheet-wrap">
      <div class="v18-pfp-tabs" role="tablist">
        <button type="button" role="tab" aria-selected="true" class="on" data-pfp-tab="gifs">GIFs</button>
        <button type="button" role="tab" aria-selected="false" data-pfp-tab="photos">Photos</button>
      </div>
      <div class="v18-pfp-panel" data-pfp-panel="gifs">
        <div class="v18-pfp-search">${icon("search")}<input type="search" data-pfp-q placeholder="Search GIFs" autocomplete="off"></div>
        <div class="v18-pfp-prem" data-pfp-prem hidden>
          <span>Animated GIF avatars require Aurora Premium</span>
          <button type="button" class="v18-pfp-prem-btn" data-pfp-go-prem>Get Premium</button>
        </div>
        <div class="v18-pfp-grid" data-pfp-grid></div>
      </div>
      <div class="v18-pfp-panel" data-pfp-panel="photos" hidden>
        <div class="v18-pfp-photos">
          <button type="button" class="v18-pfp-act primary" data-pfp-browse>${pfpIco.gallery}<span>Browse from photos</span></button>
          <button type="button" class="v18-pfp-act" data-pfp-cam>${pfpIco.camera}<span>Take a photo</span></button>
          <input type="file" accept="image/*" data-pfp-file="gallery" hidden>
          <input type="file" accept="image/*" capture="environment" data-pfp-file="camera" hidden>
        </div>
      </div>
    </div>`, { cls: "sheet11 v18-pfp-sheet", noFocus: true });

    const grid = $("[data-pfp-grid]", m.el);
    const qInp = $("[data-pfp-q]", m.el);
    const premBox = $("[data-pfp-prem]", m.el);
    const galInp = $('[data-pfp-file="gallery"]', m.el);
    const camInp = $('[data-pfp-file="camera"]', m.el);
    let seq = 0, busyPick = false, gifOffset = 0, gifHasMore = false, gifLoading = false;
    const seenGifs = new Set();

    const setTab = (tab) => {
      $$("[data-pfp-tab]", m.el).forEach((b) => {
        const on = b.dataset.pfpTab === tab;
        b.classList.toggle("on", on);
        b.setAttribute("aria-selected", String(on));
      });
      $$("[data-pfp-panel]", m.el).forEach((p) => { p.hidden = p.dataset.pfpPanel !== tab; });
    };

    const syncMoreBtn = () => {
      const old = $("[data-pfp-more]", grid);
      if (old) old.remove();
      if (gifHasMore) {
        grid.insertAdjacentHTML("beforeend", '<button type="button" class="v18-pfp-more" data-pfp-more>Show more</button>');
      }
    };

    const loadGifs = async (append = false) => {
      const key = (window.LOKA_CONFIG || {}).GIPHY_KEY;
      const rawTerm = qInp.value || "";
      const term = App.normQuery ? App.normQuery(rawTerm) : rawTerm.trim();
      const my = append ? seq : ++seq;
      if (!key) {
        grid.innerHTML = '<p class="muted small center" style="grid-column:1/-1;padding:18px 0">GIF search is unavailable right now.</p>';
        return;
      }
      if (append) {
        if (gifLoading) return;
        const moreBtn = $("[data-pfp-more]", grid);
        if (moreBtn) { moreBtn.disabled = true; moreBtn.textContent = "Loading..."; }
      } else {
        gifOffset = 0;
        gifHasMore = false;
        seenGifs.clear();
        grid.innerHTML = '<div class="spinner" style="grid-column:1/-1"></div>';
      }
      gifLoading = true;
      try {
        const url = `https://api.giphy.com/v1/gifs/${term ? "search" : "trending"}?api_key=${encodeURIComponent(key)}&limit=24&offset=${gifOffset}&rating=g${term ? "&q=" + encodeURIComponent(term) : ""}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error("GIF search failed (" + res.status + ")");
        const payload = await res.json();
        if (my !== seq || !m.el.isConnected) return;
        const data = Array.isArray(payload.data) ? payload.data : [];
        const pag = payload.pagination || {};
        const step = typeof pag.count === "number" && pag.count > 0 ? pag.count : data.length;
        gifOffset = (typeof pag.offset === "number" ? pag.offset : gifOffset) + step;
        const totalCount = typeof pag.total_count === "number" ? pag.total_count : null;
        gifHasMore = data.length > 0 && (totalCount !== null ? gifOffset < totalCount : data.length >= 24);
        const list = data.filter((g) => {
          if (!g || !g.images || !(g.images.fixed_height?.url || g.images.original?.url)) return false;
          const full = (g.images.fixed_height && g.images.fixed_height.url) || (g.images.downsized_medium && g.images.downsized_medium.url) || g.images.original.url;
          const dedupKey = g.id || full;
          if (seenGifs.has(dedupKey)) return false;
          seenGifs.add(dedupKey);
          return true;
        });
        const cardsHtml = list.map((g) => {
          const full = (g.images.fixed_height && g.images.fixed_height.url) || (g.images.downsized_medium && g.images.downsized_medium.url) || g.images.original.url;
          const thumbUrl = (g.images.fixed_height_small && g.images.fixed_height_small.url) || full;
          return `<button type="button" class="v18-pfp-gif" data-gif-url="${esc(full)}" aria-label="${esc(g.title || "GIF")}"><img src="${esc(thumbUrl)}" alt="" loading="lazy"></button>`;
        }).join("");
        if (append) {
          const old = $("[data-pfp-more]", grid);
          if (old) old.remove();
          if (cardsHtml) grid.insertAdjacentHTML("beforeend", cardsHtml);
        } else {
          grid.innerHTML = cardsHtml || `<div style="grid-column:1/-1">${App.emptyTeach
            ? App.emptyTeach({ icon: "gif", title: term ? `No GIFs matched "${rawTerm.trim()}"` : "No GIFs found", text: "Try a broader mood or reaction:", chips: ["Happy", "Dance", "Sparkle", "Anime"], target: "[data-pfp-q]" })
            : '<p class="muted small center" style="padding:18px 0">No GIFs found</p>'}</div>`;
        }
        syncMoreBtn();
      } catch (err) {
        if (my === seq) {
          if (append) {
            const moreBtn = $("[data-pfp-more]", grid);
            if (moreBtn) { moreBtn.disabled = false; moreBtn.textContent = "Show more"; }
            toast(App.errText(err), "err");
          } else {
            grid.innerHTML = `<p class="muted small center" style="grid-column:1/-1;padding:18px 0">${esc(App.errText(err))}</p>`;
          }
        }
      } finally {
        if (my === seq) gifLoading = false;
      }
    };

    const handlePhoto = async (file) => {
      if (!file || busyPick) return;
      busyPick = true;
      try {
        const ok = await applyFile(file);
        if (ok !== false) m.close();
      } catch (err) {
        fail(err, "Couldn't update your picture");
      } finally {
        busyPick = false;
      }
    };

    qInp.addEventListener("input", App.debounce(() => loadGifs(false), 280));
    galInp.addEventListener("change", () => { const f = galInp.files && galInp.files[0]; galInp.value = ""; handlePhoto(f); });
    camInp.addEventListener("change", () => { const f = camInp.files && camInp.files[0]; camInp.value = ""; handlePhoto(f); });

    m.el.addEventListener("click", async (e) => {
      const tabBtn = e.target.closest("[data-pfp-tab]");
      if (tabBtn) { setTab(tabBtn.dataset.pfpTab); return; }
      if (e.target.closest("[data-pfp-more]")) { loadGifs(true); return; }
      if (e.target.closest("[data-pfp-go-prem]")) {
        App.closeAllModals();
        App.closeDrawers();
        if (App.openPremium) App.openPremium();
        else App.go("/premium");
        return;
      }
      if (e.target.closest("[data-pfp-browse]")) { galInp.click(); return; }
      if (e.target.closest("[data-pfp-cam]")) { camInp.click(); return; }
      const gifBtn = e.target.closest("[data-gif-url]");
      if (!gifBtn || busyPick) return;
      if (!App.isPremium()) {
        if (premBox) premBox.hidden = false;
        App.promptPremiumGif();
        return;
      }
      busyPick = true;
      gifBtn.classList.add("loading");
      try {
        const res = await fetch(gifBtn.dataset.gifUrl);
        if (!res.ok) throw new Error("Couldn't download GIF (" + res.status + ")");
        const blob = await res.blob();
        const file = new File([blob], "avatar.gif", { type: "image/gif" });
        const ok = await applyFile(file);
        if (ok !== false) m.close();
      } catch (err) {
        fail(err, "Couldn't set GIF avatar");
      } finally {
        busyPick = false;
        if (gifBtn.isConnected) gifBtn.classList.remove("loading");
      }
    });

    loadGifs();
    return m;
  };

  const channelUrl = () => location.origin + location.pathname + "#/u/" + encodeURIComponent(S.user.username);
  const locKey = () => "loka_user_loc:" + (S.user ? S.user.id : "");
  function editChannel() {
    const u = S.user, key = "loka_channel_prefs:" + u.id, prefs = read(key, {});
    let savedLoc = "";
    try { savedLoc = u.location || localStorage.getItem(locKey()) || ""; } catch (e) { /* ignore */ }
    const sw = (k, label) => `<button type="button" class="set-row" role="switch" data-pref="${k}" aria-checked="${!!prefs[k]}"><span class="grow">${label}</span><span class="v25-sw"></span></button>`;
    const m = modal(`<h3>Edit channel</h3><form data-form="v29-edit" novalidate>
      <button type="button" class="v29-pfp" data-v18-pfp-pick aria-label="Change photo">${avatar(u, "xl")}<i>${line('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>')}</i></button>
      <div class="field v34-fwrap"><label class="v34-flbl"><span>Display name</span></label><input name="display_name" maxlength="40" required value="${esc(u.display_name)}" autocomplete="name"><span class="v34-field-hint">1–40 characters · visible on your profile and chats</span><span class="v34-field-msg" data-v34-err="display_name"></span></div>
      <div class="field"><label>Handle</label><input readonly value="@${esc(u.username)}"><span class="v34-field-hint">Your unique @handle cannot be changed here</span></div>
      <div class="field"><label>Channel URL</label><div class="v29-url"><input readonly value="${esc(channelUrl())}"><button type="button" data-copy aria-label="Copy channel URL">${line('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>')}</button></div></div>
      <div class="field v34-fwrap"><label class="v34-flbl"><span>Description</span><span class="v34-opt-lbl">(Optional)</span></label><textarea name="bio" maxlength="160" placeholder="Tell people what you share">${esc(u.bio || "")}</textarea><span class="v34-field-hint">Up to 160 characters · https:// links become clickable</span><span class="v34-field-msg" data-v34-err="bio"></span></div>
      <div class="field v34-fwrap"><label class="v34-flbl"><span>Location</span><span class="v34-opt-lbl">(Optional)</span></label><input name="location" maxlength="80" placeholder="City or region (e.g. Mumbai, India)" value="${esc(savedLoc)}" autocomplete="off"><span class="v34-field-hint">Start typing a city or address for suggestions</span></div>
      <div class="field"><label class="v34-flbl"><span>Cosmetics</span><span class="v34-opt-lbl">(Optional)</span></label>
        <div class="v27-edit-cosmetics">
          <button type="button" class="set-row v27-locker-row" data-v27-locker-row="avatar_decor" data-action="v27-locker" data-kind="avatar_decor">
            ${line('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="10" r="2.6"/><path d="M7.5 17.5a5.5 5.5 0 0 1 9 0"/>')}<span class="grow">Avatar Decor</span><small class="muted" data-v27-eq-label="avatar_decor">None</small>${line('<path d="M9 6l6 6-6 6"/>')}
          </button>
          <button type="button" class="set-row v27-locker-row" data-v27-locker-row="nameplate" data-action="v27-locker" data-kind="nameplate">
            ${line('<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M7 10h6M7 14h9"/>')}<span class="grow">Nameplate</span><small class="muted" data-v27-eq-label="nameplate">None</small>${line('<path d="M9 6l6 6-6 6"/>')}
          </button>
        </div>
      </div>
      ${sw("posts", "Viewers can post")}${sw("subs", "Keep subscriptions private")}
      <p class="muted small">These two switches are saved on this device only and are not enforced yet.</p>
      <button class="btn primary block" type="submit">Save</button></form>`, { cls: "sheet11 v29-edit", noFocus: true });
    if (App.syncCosmeticLabels) App.syncCosmeticLabels();
    if (App.refreshCosmetics) App.refreshCosmetics();
    const locInp = $('input[name="location"]', m.el);
    if (locInp && App.wireLocationInput) App.wireLocationInput(locInp);
    const dnInp = $('input[name="display_name"]', m.el), bioInp = $('textarea[name="bio"]', m.el);
    const dnErr = $('[data-v34-err="display_name"]', m.el), bioErr = $('[data-v34-err="bio"]', m.el);
    const valName = () => {
      const v = dnInp ? dnInp.value.trim() : "";
      if (!v) { if (dnErr) { dnErr.textContent = "Enter a display name (at least 1 character) so friends recognize you."; dnErr.className = "v34-field-msg err"; } return false; }
      if (dnErr) { dnErr.textContent = "Looks good"; dnErr.className = "v34-field-msg ok"; }
      return true;
    };
    const valBio = () => {
      const len = bioInp ? bioInp.value.length : 0;
      if (bioErr) { bioErr.textContent = `${len}/160 characters`; bioErr.className = "v34-field-msg " + (len > 160 ? "err" : ""); }
      return len <= 160;
    };
    if (dnInp) dnInp.addEventListener("input", valName);
    if (bioInp) bioInp.addEventListener("input", valBio);
    $("[data-v18-pfp-pick]", m.el).addEventListener("click", () => App.openAvatarPicker({ prefix: "avatar" }));
    m.el.addEventListener("click", (e) => {
      const s = e.target.closest("[data-pref]");
      if (s) { prefs[s.dataset.pref] = !prefs[s.dataset.pref]; write(key, prefs); s.setAttribute("aria-checked", String(prefs[s.dataset.pref])); }
      if (e.target.closest("[data-copy]")) navigator.clipboard.writeText(channelUrl()).then(() => toast("Link copied"), () => toast("Couldn't copy the link", "err"));
    });
  }
  App.actions["v29-edit"] = editChannel;
  App.actions["edit-profile"] = editChannel;
  window.addEventListener("load", () => { App.actions["edit-profile"] = editChannel; });   // after later layers
  App.forms["v29-edit"] = async (form, data) => {
    const name = (data.display_name || "").trim();
    if (!name) {
      const dnErr = $('[data-v34-err="display_name"]', form);
      if (dnErr) { dnErr.textContent = "Enter a display name (1–40 characters) before saving."; dnErr.className = "v34-field-msg err"; }
      throw new Error("Please enter a display name before saving");
    }
    const loc = (data.location || "").trim();
    try { loc ? localStorage.setItem(locKey(), loc) : localStorage.removeItem(locKey()); } catch (e) { /* ignore */ }
    S.user = { ...S.user, ...(await api.patch("/users/me", { display_name: name, bio: (data.bio || "").trim() })), location: loc };
    App.closeAllModals(); saveYouCache(); paintChannel(); paintYou(); toast("Channel updated");
  };

  // ---------- v29.3: playlist options ----------
  App.actions["v29-pl"] = (el) => {
    const to = el.dataset.to, id = to.startsWith("/lib/pl/") ? to.slice(8) : "";
    const saved = App.cacheGet("feed:saved") || [], pl = playlists().find((c) => c.id === id);
    const list = to === "/channel" ? listable(App.cacheGet("mine:all") || []) : to === "/lib/downloads" ? downloads().map((pid) => S.postCache.get(pid)).filter(Boolean) : pl ? saved.filter((p) => pl.ids.includes(p.id))
      : to === "/lib/liked" ? (App.cacheGet("feed:liked") || []).concat(App.cacheGet("feed:liked_reels") || [])
      : saved.filter((p) => (to === "/lib/reels" ? inReels(p) : inLater(p)));
    const m = modal(`<h3>${esc(el.dataset.name)}</h3><div class="v18-menu"><button type="button" data-o="play">Play all</button><button type="button" data-o="share">Share</button>
      ${pl ? `<input class="v18-sq" maxlength="60" value="${esc(pl.name)}" aria-label="Playlist name"><button type="button" data-o="rename">Rename</button><button type="button" data-o="delete">Delete</button>` : ""}</div>`, { cls: "sheet11", noFocus: true });
    const save = (next) => { write("loka_collections:" + myId(), next); m.close(); paintYou(); };
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-o]"); if (!b) return;
      const o = b.dataset.o;
      if (o === "rename") { const name = $("input", m.el).value.trim(); if (name) save(playlists().map((c) => (c.id === id ? { ...c, name } : c))); return; }
      if (o === "delete") {
        const prev = playlists(), pname = (pl && pl.name) || el.dataset.name || "playlist";
        const rowEl = el.closest(".v29-plrow");
        write("loka_collections:" + myId(), prev.filter((c) => c.id !== id));
        m.close();
        const done = () => paintYou();
        if (App.collapseAndRemove && rowEl) App.collapseAndRemove(rowEl, done); else done();
        if (App.toastUndo) {
          App.toastUndo(`Deleted "${pname}"`, () => { write("loka_collections:" + myId(), prev); paintYou(); });
        } else {
          toast("Playlist deleted");
        }
        return;
      }
      if (!list.length) { toast("Nothing in this playlist yet"); return; }
      m.close();
      if (o === "play") { App.openPost(list[0].id); return; }
      const text = list.slice(0, 20).map((p) => location.origin + location.pathname + (isReel(p) ? "#/reels/" : "#/watch/") + p.id).join("\n");
      try { if (navigator.share) await navigator.share({ title: el.dataset.name, text }); else { await navigator.clipboard.writeText(text); toast("Links copied"); } }
      catch (er) { if (!er || er.name !== "AbortError") toast("Couldn't share", "err"); }
    });
  };

  // a different account must never see the previous one's screens
  const reset0 = App.resetChat;
  App.resetChat = function () { hydratedUid = ""; other = { name: "", u: null, posts: [], tab: "home" }; libFilter = "recents"; histFilter = "all"; myTab = "home"; return reset0 ? reset0.apply(this, arguments) : undefined; };
})();
