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
      const term = q.value.trim().toLowerCase();
      const list = Array.from(people.values()).filter((u) => !term || `${u.username} ${u.display_name}`.toLowerCase().includes(term));
      grid.innerHTML = list.map((u) => `<button type="button" class="v18-person ${picked.has(u.username) ? "on" : ""}" data-u="${esc(u.username)}" aria-pressed="${picked.has(u.username)}">
        <span class="v18-pav">${avatar(u, "l")}<i>✓</i></span><span class="ellipsis">${esc(u.display_name)}</span></button>`).join("") || '<p class="muted small">No people found.</p>';
      send.classList.toggle("show", picked.size > 0);
      send.textContent = picked.size > 1 ? `Send (${picked.size})` : "Send";
    };
    q.addEventListener("input", App.debounce(async () => {
      paint();
      const term = q.value.trim();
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
  const swr = (key, fetcher, render) => App.swr(key, fetcher, () => render(), { fresh: 15000 }).then(render).catch(() => {});
  const card = (p) => `<div class="v18-card ${isReel(p) ? "reel" : ""}" data-action="open-post" data-id="${esc(p.id)}"><div class="th">${img(App.postThumb(p))}</div>
    <b>${esc(titleOf(p))}</b><small>${App.num(p.views)} views</small></div>`;
  const row = (p, progress) => `<div class="v18-row" data-action="open-post" data-id="${esc(p.id)}"><div class="th">${img(App.postThumb(p))}${progress ? `<i style="width:${progress}%"></i>` : ""}</div>
    <div class="grow"><b>${esc(titleOf(p))}</b><small>${esc((p.author && p.author.display_name) || "")} · ${App.num(p.views)} views</small></div></div>`;
  const strip = (list) => (list.length ? `<div class="v18-strip hscroll" data-noswipe>${list.map(card).join("")}</div>` : '<p class="muted small v18-pad">Nothing here yet.</p>');
  const rows = (list) => (list.length ? list.map((p) => row(p)).join("") : '<p class="muted small v18-pad">Nothing here yet.</p>');
  const chips = (action, items, on) => `<div class="v18-chips hscroll" data-noswipe>${items.map(([k, l]) => `<button type="button" data-action="${action}" data-k="${k}" class="${k === on ? "on" : ""}">${l}</button>`).join("")}</div>`;
  const backBar = (title, right) => `<div class="v18-bar"><button type="button" class="v18-ib" data-action="v18-back" aria-label="Back">${icon("back")}</button><b class="grow ellipsis">${esc(title)}</b>${right || ""}</div>`;
  App.actions["v18-back"] = () => { if (history.length > 1) history.back(); else App.go("/you"); };
  App.actions["v18-go"] = (el) => App.go(el.dataset.to);
  const playlists = () => read("loka_collections:" + myId(), []);
  const downloads = () => read("loka_downloads:" + myId(), []);

  const dl0 = App.actions["download-post"];
  if (dl0) App.actions["download-post"] = function (el) {
    const id = el.dataset.id;
    if (S.user && id) write("loka_downloads:" + myId(), [id].concat(downloads().filter((x) => x !== id)).slice(0, 60));
    return dl0.apply(this, arguments);
  };

  // ---------- history helpers ----------
  const history_ = () => (App.cacheGet("history") || []).filter((i) => i.post.type !== "story");
  const loadHistory = (render) => swr("history", async () => (await api.get("/history?limit=200")).items, () => { history_().forEach((i) => App.remember([i.post])); render(); });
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

  // ============================================================ You hub
  let libFilter = "recents";
  function paintYou() {
    const box = $("#v18-you"); if (!box || !S.user) return;
    const u = S.user;
    // reuse v11's highlight strip (saved on this device) so existing highlights stay
    let highlights = "";
    if (App.paintProfileHead) {
      const tmp = document.createElement("div");
      App.paintProfileHead(tmp);
      const hl = $(".p11-hl", tmp);
      if (hl) highlights = hl.outerHTML;
    }
    const items = history_(), saved = App.cacheGet("feed:saved") || [], liked = (App.cacheGet("feed:liked") || []).concat(App.cacheGet("feed:liked_reels") || []);
    const mine = App.cacheGet("mine:all") || [], audios = App.cacheGet("audios") || [], dls = downloads();
    const folder = (to, name, posts, count, ic) => `<button type="button" class="v18-folder" data-action="v18-go" data-to="${esc(to)}">
      <span class="th">${img(posts.map(App.postThumb).find(Boolean)) || icon(ic)}</span><span class="grow"><b>${esc(name)}</b><small>${count} item${count === 1 ? "" : "s"}</small></span></button>`;
    const dlCard = folder("/lib/downloads", "Downloads", dls.map((id) => S.postCache.get(id)).filter(Boolean), dls.length, "download");
    const lists = playlists().map((c) => folder("/lib/pl/" + c.id, c.name, c.ids.map((id) => saved.find((p) => p.id === id)).filter(Boolean), c.ids.length, "bookmark")).join("");
    const watchLater = saved.filter((p) => !isReel(p)), savedReels = saved.filter(isReel);
    const library = libFilter === "downloaded" ? dlCard
      : libFilter === "playlists" ? (lists || '<p class="muted small v18-pad">No playlists yet.</p>') + `<button type="button" class="v18-pill" data-action="v18-go" data-to="/saved">New playlist</button>`
      : libFilter === "music" ? (audios.length ? audios.map((t) => `<div class="v18-folder"><span class="th">${img(t.cover) || icon("music")}</span><span class="grow"><b>${esc(t.title)}</b><small>${esc(t.artist || "")}</small>${App.audioChip(t.url, { label: "30s" })}</span></div>`).join("") : '<p class="muted small v18-pad">No saved music yet.</p>')
      : folder("/lib/later", "Watch later", watchLater, watchLater.length, "clock") + folder("/channel", "Your videos", mine, mine.length, "play")
        + folder("/lib/liked", "Liked videos", liked, liked.length, "heart") + dlCard + folder("/lib/reels", "Saved Reels", savedReels, savedReels.length, "clips") + lists;
    box.innerHTML = `<div class="v18-me">${avatar(u, "xl")}<div class="grow"><h2>${esc(u.display_name)}</h2><span class="muted">@${esc(u.username)}</span>
        <div class="v18-mini"><button type="button" data-action="open-switcher">Switch account</button><button type="button" data-action="v18-google">Google Account</button></div></div></div>
      <div class="v18-two"><button type="button" class="v18-pill" data-action="v18-go" data-to="/channel">View profile</button><button type="button" class="v18-pill" data-action="v18-premium">Get Premium</button></div>
      ${highlights}
      <button type="button" class="v18-h" data-action="v18-go" data-to="/history"><b>History ›</b><span>View all</span></button>
      ${items.length ? `<div class="v18-strip hscroll" data-noswipe>${sessions(items).slice(0, 14).map((s) => hubCard(s.i, s.n || 0)).join("")}</div>` : '<p class="muted small v18-pad">Videos you watch show up here.</p>'}
      <div class="v18-h"><b>Library</b></div>
      ${chips("v18-lib", [["recents", "Recents ⌄"], ["downloaded", "Downloaded"], ["playlists", "Playlists"], ["music", "Music"]], libFilter)}
      <div class="v18-folders">${library}</div>`;
  }
  App.routes.you = {
    mount(pane) { pane.innerHTML = '<div class="page narrow v18-page" id="v18-you"></div>'; },
    show() {
      S.youTab = "posts"; S.scrollTo = null;
      paintYou();
      api.get("/auth/me").then((u) => { if (S.user) { S.user = { ...S.user, ...u }; paintYou(); } }).catch(() => {});
      loadHistory(paintYou);
      swr("mine:all", () => feed("mine"), paintYou);
      swr("feed:saved", () => feed("saved"), paintYou);
      swr("feed:liked", () => feed("liked"), paintYou);
      swr("feed:liked_reels", () => feed("liked_reels"), paintYou);
      App.loadAudios().then(paintYou).catch(() => {});
    },
  };
  App.refreshYou = () => { if (S.route === "you") paintYou(); };
  App.actions["v18-lib"] = (el) => { libFilter = el.dataset.k; paintYou(); };
  App.actions["v18-premium"] = () => toast("Premium isn't available yet");
  App.actions["v18-google"] = () => window.open("https://myaccount.google.com/", "_blank", "noopener,noreferrer");
  App.actions["more-saved"] = () => { App.closeMenus(); App.go("/saved"); };
  App.actions["more-liked"] = () => { App.closeMenus(); App.go("/lib/liked"); };

  // ---------- one library folder ----------
  App.routes.lib = {
    fresh: true,
    mount(pane) { pane.innerHTML = '<div class="page narrow v18-page"><div class="spinner"></div></div>'; },
    async show(ctx) {
      const kind = ctx.args[0], box = $(".v18-page", ctx.pane);
      const pl = kind === "pl" && playlists().find((c) => c.id === ctx.args[1]);
      let title = "Library", list = [];
      if (kind === "liked") { title = "Liked videos"; list = (await feed("liked")).concat(await feed("liked_reels")); }
      else if (kind === "downloads") { title = "Downloads"; list = (await Promise.all(downloads().map((id) => getPost(id).catch(() => null)))).filter(Boolean); }
      else {
        const saved = await feed("saved");
        if (kind === "later") { title = "Watch later"; list = saved.filter((p) => !isReel(p)); }
        else if (kind === "reels") { title = "Saved Reels"; list = saved.filter(isReel); }
        else if (pl) { title = pl.name; list = saved.filter((p) => pl.ids.includes(p.id)); }
      }
      if (!ctx.stale()) box.innerHTML = backBar(title) + rows(list);
    },
  };

  // ============================================================ full History
  let histFilter = "all";
  const dayLabel = (d) => {
    const mid = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((mid(new Date()) - mid(d)) / 86400000);
    return diff === 0 ? "Today" : diff === 1 ? "Yesterday" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  };
  function paintHistory() {
    const box = $("#v18-hist"); if (!box) return;
    const days = new Map();
    history_().filter((i) => histFilter === "videos" ? !isReel(i.post) : histFilter === "reels" ? isReel(i.post) : histFilter === "music" ? !!i.post.music : true)
      .forEach((i) => { const k = dayLabel(new Date(i.watched_at)); if (!days.has(k)) days.set(k, []); days.get(k).push(i); });
    box.innerHTML = backBar("History") + chips("v18-hf", [["all", "All"], ["videos", "Videos"], ["reels", "Shorts/Reels"], ["music", "Music"]], histFilter)
      + (Array.from(days).map(([day, list]) => {
        const reels = list.filter((i) => isReel(i.post)), videos = list.filter((i) => !isReel(i.post));
        return `<h3 class="v18-day">${esc(day)}</h3>${reels.length ? `<div class="v18-strip hscroll" data-noswipe>${reels.map((i) => card(i.post)).join("")}</div>` : ""}${videos.map((i) => row(i.post, progressOf(i))).join("")}`;
      }).join("") || '<p class="muted small v18-pad">No history here yet.</p>');
  }
  App.routes.history = {
    mount(pane) { pane.innerHTML = '<div class="page narrow v18-page" id="v18-hist"></div>'; },
    show() { paintHistory(); loadHistory(paintHistory); },
  };
  App.actions["v18-hf"] = (el) => { histFilter = el.dataset.k; paintHistory(); };

  // ============================================================ View profile + other users
  const links = (text) => (String(text || "").match(/https:\/\/[^\s]+/g) || []).map((l) => `<a href="${esc(l)}" target="_blank" rel="noopener noreferrer">${esc(l.replace(/^https:\/\//, ""))}</a>`).join("");
  const identity = (u, count) => `<div class="v18-banner"></div>
    <div class="v18-id">${avatar(u, "xl")}<div class="grow"><h2>${esc(u.display_name || u.username)}</h2><span class="muted">@${esc(u.username)}</span>
      <div class="muted small">${App.num(u.followers || 0)} followers · ${App.num(count)} posts</div></div></div>
    ${u.bio ? `<p class="v18-bio">${esc(u.bio)}</p>` : ""}<div class="v18-links2">${links(u.bio)}</div>`;
  function tabBody(tab, posts, own) {
    const videos = posts.filter(isVideoPost), reels = posts.filter(isReel), other = posts.filter((p) => p.type === "photo" || p.type === "community");
    if (tab === "home") return `<div class="v18-h"><b>For You</b></div>${strip(videos.length ? videos : other)}<div class="v18-h"><b>Reels</b></div>${strip(reels)}`;
    if (tab === "videos") return rows(videos);
    if (tab === "reels") return reels.length ? `<div class="v18-grid">${reels.map(card).join("")}</div>` : rows([]);
    if (tab === "posts") return rows(other);
    const lists = own ? playlists() : [];
    return lists.length ? lists.map((c) => `<button type="button" class="v18-folder" data-action="v18-go" data-to="/lib/pl/${esc(c.id)}"><span class="th">${icon("bookmark")}</span><span class="grow"><b>${esc(c.name)}</b><small>${c.ids.length} items</small></span></button>`).join("") : '<p class="muted small v18-pad">No playlists yet.</p>';
  }
  const listable = (posts) => posts.filter((p) => p.type !== "story");

  let myTab = "home";
  function paintChannel() {
    const box = $("#v18-channel"); if (!box || !S.user) return;
    const u = S.user, posts = listable(App.cacheGet("mine:all") || []);
    box.innerHTML = backBar("@" + u.username) + identity(u, posts.length)
      + `<div class="v18-two"><button type="button" class="v18-pill" data-action="v12-analytics">Analytics</button><button type="button" class="v18-pill" data-action="edit-profile">Edit channel</button></div>
      <button type="button" class="v18-pill wide" data-action="v18-ct" data-k="posts">Community</button>
      ${chips("v18-ct", [["home", "Home"], ["reels", "Reels"], ["playlists", "Playlists"], ["posts", "Posts"]], myTab)}${tabBody(myTab, posts, true)}`;
  }
  App.routes.channel = {
    mount(pane) { pane.innerHTML = '<div class="page narrow v18-page" id="v18-channel"></div>'; },
    show() { paintChannel(); swr("mine:all", () => feed("mine"), paintChannel); },
  };
  App.actions["v18-ct"] = (el) => { myTab = el.dataset.k; paintChannel(); };
  const editProfile = App.forms["edit-profile"];
  App.forms["edit-profile"] = async function () { await editProfile.apply(this, arguments); paintChannel(); paintYou(); };

  let other = { name: "", u: null, posts: [], tab: "home" };
  function paintOther() {
    const box = $("#v18-user"), u = other.u; if (!box || !u) return;
    box.innerHTML = backBar("@" + u.username, `<button type="button" class="v18-ib" data-action="v18-go" data-to="/search" aria-label="Search">${icon("search")}</button>
        <button type="button" class="v18-ib" data-action="v18-more" aria-label="More">⋮</button>`)
      + identity(u, u.posts != null ? u.posts : other.posts.length)
      + `<div class="v18-two">${App.followBtn(u, "v18-pill")}${u.can_message ? `<button type="button" class="v18-pill" data-action="dm" data-user="${esc(u.username)}">Message</button>` : ""}</div>
      ${chips("v18-ot", [["home", "Home"], ["videos", "Videos"], ["reels", "Reels"], ["posts", "Posts"]], other.tab)}
      ${u.locked ? '<p class="muted center v18-pad">This account is private. Follow to see their posts.</p>' : tabBody(other.tab, other.posts, false)}`;
  }
  App.routes.u = {
    fresh: true,
    mount(pane) { pane.innerHTML = '<div class="page narrow v18-page" id="v18-user"><div class="spinner"></div></div>'; },
    async show(ctx) {
      const name = ctx.args[0];
      if (!name) { App.go("/home"); return; }
      if (name === S.user.username) { App.go("/you"); return; }
      if (other.name !== name) other = { name, u: null, posts: [], tab: "home" };
      await App.swr("profile:" + name, () => api.get("/users/" + encodeURIComponent(name)), (u) => { if (!ctx.stale()) { other.u = u; paintOther(); } }, { fresh: 20000 });
      if (!other.u || other.u.locked) return;
      try {
        const posts = listable(await feed("user", "&username=" + encodeURIComponent(name)));
        if (!ctx.stale()) { other.posts = posts; paintOther(); }
      } catch (e) { fail(e, "Couldn't load posts"); }
    },
  };
  App.actions["v18-ot"] = (el) => { other.tab = el.dataset.k; paintOther(); };
  App.actions["v18-more"] = () => {
    const u = other.u; if (!u) return;
    modal(`<h3>@${esc(u.username)}</h3><div class="v18-menu">
      <button type="button" data-action="report" data-type="user" data-id="${esc(u.id)}" data-label="@${esc(u.username)}">Report</button>
      <button type="button" data-action="block" data-user="${esc(u.username)}">Block</button></div>`, { cls: "sheet11", noFocus: true });
  };

  // a different account must never see the previous one's screens
  const reset0 = App.resetChat;
  App.resetChat = function () { other = { name: "", u: null, posts: [], tab: "home" }; libFilter = "recents"; histFilter = "all"; myTab = "home"; return reset0 ? reset0.apply(this, arguments) : undefined; };
})();
