/* =====================================================================
   LokaChat - v17.js (loaded last)
   You-tab picture, Search -> Saved collections, Instagram-style Messages,
   note reply sheet touches, New message / Group chat screen.
   ===================================================================== */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, icon, avatar, toast, fail, modal } = App;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast("Device storage is full", "err"); } };

  // ============================================================ 2.1 You tab picture
  const rail0 = App.setRailAvatar;
  App.setRailAvatar = function () {
    if (rail0) rail0.apply(this, arguments);
    const a = $('#bottomnav a[data-route="you"]');
    if (!a || !S.user) return;
    const old = $(".v17-me", a) || $("svg", a);
    const me = document.createElement("span");
    me.className = "v17-me";
    me.innerHTML = avatar(S.user, "xs");
    if (old) old.replaceWith(me); else a.prepend(me);
  };

  // ============================================================ 2.2 Search bookmark -> Saved collections
  const search = App.routes.search;
  if (search && search.mount) {
    const mount0 = search.mount;
    search.mount = function (pane) {
      const r = mount0.apply(this, arguments);
      const q = $("#q", pane);
      if (q && !$(".v17-searchrow", pane)) {
        const row = document.createElement("div");
        row.className = "v17-searchrow";
        q.before(row); row.appendChild(q);
        row.insertAdjacentHTML("beforeend", `<button type="button" class="v17-icbtn" data-action="v17-saved" aria-label="Saved collections">${icon("bookmark")}</button>`);
      }
      return r;
    };
  }
  App.actions["v17-saved"] = () => App.go("/saved");

  const collKey = () => "loka_collections:" + S.user.id;
  const colls = () => read(collKey(), []);
  const thumb = (p) => App.postThumb(p) || "";
  const tile = (p) => `<div class="v17-tile" data-action="open-post" data-id="${esc(p.id)}">${thumb(p) ? `<img src="${esc(thumb(p))}" alt="" loading="lazy">` : `<span>${esc((p.title || p.caption || "Post").slice(0, 80))}</span>`}</div>`;
  const cover = (posts) => {
    const t = posts.map(thumb).filter(Boolean).slice(0, 4);
    return t.length ? `<span class="v17-cover ${t.length < 4 ? "one" : ""}">${(t.length < 4 ? t.slice(0, 1) : t).map((u) => `<img src="${esc(u)}" alt="">`).join("")}</span>` : `<span class="v17-cover one">${icon("bookmark")}</span>`;
  };
  let savedOpen = "";        // "" = overview, "all", "audio" or a collection id
  function paintSaved() {
    const box = $("#v17-saved"); if (!box) return;
    const posts = App.cacheGet("feed:saved"), audios = App.cacheGet("audios") || [];
    if (!posts) { box.innerHTML = '<div class="spinner"></div>'; return; }
    const list = colls(), coll = list.find((c) => c.id === savedOpen);
    const inColl = (c) => posts.filter((p) => c.ids.includes(p.id));
    const title = savedOpen === "all" ? "All posts" : savedOpen === "audio" ? "Audio" : coll ? coll.name : "Saved";
    const head = `<div class="v17-top"><button type="button" class="v17-icbtn" data-action="v17-saved-back" aria-label="Back">${icon("back")}</button><h3 class="ellipsis">${esc(title)}</h3>
      ${coll ? `<button type="button" class="v17-icbtn" data-action="v17-coll-del" aria-label="Delete collection">${icon("trash")}</button>` : savedOpen ? "" : `<button type="button" class="v17-icbtn" data-action="v17-coll-new" aria-label="New collection">${icon("add")}</button>`}</div>`;
    let body;
    if (savedOpen === "audio") {
      body = audios.length ? `<div class="aud-list">${audios.map((t) => `<div class="aud-row card"><span class="cv">${t.cover ? `<img src="${esc(t.cover)}" alt="">` : ""}</span><div class="grow"><b class="ellipsis" style="display:block">${esc(t.title)}</b><div class="muted small ellipsis">${esc(t.artist)}</div>${App.audioChip(t.url, { label: "30s" })}</div></div>`).join("")}</div>`
        : App.emptyBox("music", "No saved audio", "Songs you save appear here.");
    } else if (savedOpen === "all" || coll) {
      const items = coll ? inColl(coll) : posts;
      body = items.length ? `<div class="v17-grid">${items.map(tile).join("")}</div>` : App.emptyBox("bookmark", "Nothing here yet", "Posts, reels and videos you save appear here.");
    } else {
      const card = (id, name, art, n) => `<button type="button" class="v17-coll" data-action="v17-coll-open" data-id="${esc(id)}">${art}<b class="ellipsis">${esc(name)}</b><small class="muted">${n}</small></button>`;
      body = `<div class="v17-colls">${card("all", "All posts", cover(posts), posts.length)}${card("audio", "Audio", `<span class="v17-cover one">${icon("music")}</span>`, audios.length)}${list.map((c) => card(c.id, c.name, cover(inColl(c)), inColl(c).length)).join("")}</div>`;
    }
    box.innerHTML = head + body;
  }
  App.routes.saved = {
    mount(pane) { pane.innerHTML = '<div class="page narrow" id="v17-saved"></div>'; },
    show() {
      paintSaved();
      App.swr("feed:saved", async () => App.remember((await api.get("/posts/feed?tab=saved&limit=60")).posts), () => paintSaved(), { fresh: 5000 })
        .then(paintSaved).catch((e) => fail(e, "Couldn't load saved items"));
      App.loadAudios().then(paintSaved).catch(() => {});
    },
  };
  App.actions["v17-saved-back"] = () => { if (savedOpen) { savedOpen = ""; paintSaved(); } else if (history.length > 1) history.back(); else App.go("/search"); };
  App.actions["v17-coll-open"] = (el) => { savedOpen = el.dataset.id; paintSaved(); };
  App.actions["v17-coll-del"] = () => {
    const prev = colls(), removed = prev.find((c) => c.id === savedOpen);
    const prevId = savedOpen;
    write(collKey(), prev.filter((c) => c.id !== savedOpen)); savedOpen = ""; paintSaved();
    if (App.toastUndo && removed) {
      App.toastUndo(`Deleted "${removed.name || "collection"}"`, () => { write(collKey(), prev); savedOpen = prevId; paintSaved(); });
    }
  };
  App.actions["v17-coll-new"] = () => {
    const posts = App.cacheGet("feed:saved") || [];
    const m = modal(`<h3>New collection</h3><p class="muted small">Collections are stored on this device.</p><input type="text" maxlength="30" placeholder="Collection name">
      <div class="v17-pick">${posts.map((p) => `<label>${thumb(p) ? `<img src="${esc(thumb(p))}" alt="">` : ""}<input type="checkbox" value="${esc(p.id)}"></label>`).join("")}</div>
      <div class="modal-actions"><button type="button" class="btn primary" data-v17="save">Create</button></div>`);
    m.el.addEventListener("click", (e) => {
      if (!e.target.closest('[data-v17="save"]')) return;
      const name = $('input[type="text"]', m.el).value.trim();
      if (!name) { toast("Give the collection a name", "err"); return; }
      write(collKey(), colls().concat({ id: crypto.randomUUID(), name, ids: $$(".v17-pick input:checked", m.el).map((i) => i.value) }));
      m.close(); paintSaved();
    });
  };

  // ============================================================ people suggestions (Messages + New message)
  let sugg = null, suggFlight = null, followReqs = [], view = "main", allSugg = false;
  const dismissKey = () => "loka_v17_dismiss:" + S.user.id;
  const dismissed = () => read(dismissKey(), []);
  const visibleSugg = () => (sugg || []).filter((u) => !dismissed().includes(u.username));
  function loadSugg(force) {
    if (!force && sugg) return Promise.resolve(sugg);
    if (!force && suggFlight) return suggFlight;
    const p = App.swr("people:suggested", async () => {
      let users = [];
      try { users = (await api.get("/people/suggested")).users; } catch (e) { /* backend not updated yet */ }
      if (!users.length) {
        const explorePosts = App.cacheGet("explore") || App.remember((await api.get("/posts/feed?tab=explore&limit=40")).posts);
        const seen = new Set([S.user.username]);
        explorePosts.forEach((pItem) => { const a = pItem && pItem.author; if (a && !seen.has(a.username) && !S.following.has(a.username)) { seen.add(a.username); users.push(a); } });
      }
      return users;
    }, (users) => {
      sugg = Array.isArray(users) ? users : [];
      sync();
    }, { force, fresh: Infinity }).then((users) => {
      sugg = Array.isArray(users) ? users : [];
      return sugg;
    }).finally(() => { if (suggFlight === p) suggFlight = null; });
    suggFlight = p;
    return p;
  }

  // ============================================================ 3.1 Messages list
  const ago = (iso) => {
    const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
    if (!(s >= 60)) return "now";
    for (const [d, u] of [[604800, "w"], [86400, "d"], [3600, "h"], [60, "m"]]) if (s >= d) return Math.floor(s / d) + u;
    return "now";
  };
  const WORDS = { Photo: "Sent a photo", Video: "Sent a video", "Voice message": "Sent a voice message", "Music clip": "Sent a music clip", GIF: "Sent a GIF", Sticker: "Sent a sticker", Document: "Sent a document", Location: "Shared a location", Contact: "Shared a contact", Poll: "Created a poll", Payment: "Sent tokens", Event: "Created an event" };
  const tidy = (text) => {
    const mine = text.startsWith("You: "), body = mine ? text.slice(5) : text;
    if (WORDS[body]) return WORDS[body];
    return /^Sent an? /.test(body) ? body : text;
  };
  const peerOf = (c) => c.members.find((u) => u.id !== S.user.id) || c.members[0] || {};
  function chatRow(c, src) {
    const el = src && $(`.chat-item[data-id="${c.id}"]`, src);
    const nameEl = el && $("b", el), prevEl = el && $(".muted", el), unread = S.unread[c.id] || 0;
    const name = nameEl ? nameEl.textContent : c.type === "direct" ? peerOf(c).display_name : c.title;
    let text = prevEl ? tidy(prevEl.textContent) : "", at = c.last_message ? c.last_message_at : "";
    const rx = c.last_reaction;
    if (rx && (!at || Date.parse(rx.at) > Date.parse(at)) && !String(rx.emoji || "").startsWith("poll:") && !String(rx.emoji || "").startsWith("ev:")) {
      text = "Reacted to your message"; at = rx.at;
    }
    const chMeta = App.channelMeta && App.channelMeta.get(c.id);
    const avUrl = c.avatar_url || (chMeta && chMeta.avatar_url);
    const avHtml = c.type === "direct"
      ? (App.presenceAvatar ? App.presenceAvatar(peerOf(c), "m") : avatar(peerOf(c), "m"))
      : `<span class="avatar av-m">${avUrl ? `<img class="v25-pic" src="${esc(avUrl)}" alt="">` : icon(c.type === "channel" ? "hash" : "users")}</span>`;
    return `<div class="v17-row" data-action="open-chat" data-id="${esc(c.id)}">${avHtml}
      <div class="grow"><b>${esc(name)}</b><div class="v17-line"><span>${esc(text)}</span>${at ? `<span>&nbsp;· ${ago(at)}</span>` : ""}</div></div>
      ${unread ? `<span class="unread">${unread}</span>` : ""}</div>`;
  }
  const personRow = (u, extra) => `<div class="v17-row" data-action="open-profile" data-user="${esc(u.username)}">${avatar(u, "m")}<div class="grow"><b>${esc(u.display_name)}</b><span class="sub">${esc(extra || "@" + u.username)}</span></div>`;

  function sync() {
    const list = $("#v17-list"), src = $("#chat-scroll"); if (!list || !src || !S.user) return;
    const tab = S.msgTab, chats = tab !== "channels" && tab !== "stories";
    list.hidden = !chats; src.hidden = chats;
    $("#v17-newch").hidden = tab !== "channels";
    $('[data-v17tab="chats"]').classList.toggle("on", chats && view === "main");
    $('[data-v17tab="channels"]').classList.toggle("on", tab === "channels");
    const reqChats = (S.chats || []).filter((c) => c.is_request);
    const link = $(".v17-req");
    link.textContent = "Requests" + (reqChats.length ? " (" + reqChats.length + ")" : "");
    link.classList.toggle("on", chats && view === "requests");
    if (!chats) return;
    if (view === "requests") {
      const reqHtml = `<div class="v17-sec">Message requests</div>` + (reqChats.length ? reqChats.map((c) => chatRow(c, src)).join("") : '<div class="v17-empty">No message requests.</div>');
      if (list._v17Html !== reqHtml) { list._v17Html = reqHtml; list.innerHTML = reqHtml; }
      return;
    }
    const q = ($("#chat-q").value || "").trim();
    const shownIds = $$('.chat-item[data-action="open-chat"]', src).map((n) => n.dataset.id);
    const active = shownIds.map((id) => S.chats.find((c) => c.id === id)).filter((c) => c && !c.is_request);
    let html = active.map((c) => chatRow(c, src)).join("");
    if (q) {
      const people = $("#chat-people", src);
      html += people ? people.innerHTML : "";
      const out = html || (App.emptyTeach
        ? App.emptyTeach({ icon: "chat", title: `No chats matched "${q}"`, text: "Search ignores case, punctuation, and small typos.", ctaLabel: "Clear search", ctaAction: "v34-chat-clr", target: "#chat-q" })
        : '<div class="v17-empty">No results.</div>');
      if (list._v17Html !== out) { list._v17Html = out; list.innerHTML = out; }
      return;
    }
    if (!active.length) html = App.emptyTeach
      ? App.emptyTeach({ icon: "chat", title: "No messages yet", text: "Start an encrypted conversation with friends or join a channel.", ctaLabel: "New message", ctaAction: "new-chat" })
      : '<div class="v17-empty">No messages yet.</div>';
    if (followReqs.length) {
      html += `<div class="v17-sec">Follow Requests</div>` + followReqs.map((r) => `${personRow(r.user)}
        <button type="button" class="v17-pill primary" data-action="v17-fr" data-user="${esc(r.user.username)}" data-ok="1">Confirm</button>
        <button type="button" class="v17-pill" data-action="v17-fr" data-user="${esc(r.user.username)}" data-ok="0">Delete</button></div>`).join("");
    }
    const people = visibleSugg();
    if (people.length) {
      html += `<div class="v17-sec">Accounts to follow${people.length > 5 ? `<button type="button" data-action="v17-all">${allSugg ? "Show less" : "See all"}</button>` : ""}</div>`
        + people.slice(0, allSugg ? 30 : 5).map((u) => `${personRow(u, u.mutuals ? u.mutuals + " mutual" + (u.mutuals > 1 ? "s" : "") : "")}
          ${App.followBtn(u)}<button type="button" class="v17-x" data-action="v17-dismiss" data-user="${esc(u.username)}" aria-label="Dismiss">${icon("close")}</button></div>`).join("");
    }
    if (list._v17Html !== html) { list._v17Html = html; list.innerHTML = html; }
  }
  function decorateNotes() {
    const notes = App.cacheGet("notes") || [];
    $$("#notes-row .nt-item").forEach((el) => {
      const n = notes.find((x) => x.user.id === el.dataset.id);
      if (n && n.liked && n.user.id !== S.user.id && !$(".v17-nheart", el)) el.insertAdjacentHTML("beforeend", `<i class="v17-nheart">${icon("heart")}</i>`);
    });
  }

  const msgs = App.routes.messages;
  const mount1 = msgs.mount;
  msgs.mount = function (pane) {
    mount1.apply(this, arguments);
    const head = $(".chat-head", pane), src = $("#chat-scroll", pane), notes = $("#notes-row", pane);
    head.classList.add("v17-head");
    head.innerHTML = `<span></span>${App.acctBtn()}<button type="button" class="v17-icbtn" data-action="new-chat" aria-label="New message">${icon("edit")}</button>`;
    $("#chat-q", pane).placeholder = "Search or ask Aurora AI";
    src.insertAdjacentHTML("beforebegin", `<div class="v17-mh"><button type="button" class="on" data-action="v17-tab" data-v17tab="chats">Messages</button><button type="button" data-action="v17-tab" data-v17tab="channels">Channels</button><button type="button" class="v17-req" data-action="v17-requests">Requests</button></div>
      <button type="button" class="btn sm" id="v17-newch" data-action="new-channel" hidden>New channel</button><div id="v17-list"></div>`);
    // chat.js keeps painting #chat-scroll; mirror it into the new list whenever it changes
    new MutationObserver(sync).observe(src, { childList: true, subtree: true });
    new MutationObserver(decorateNotes).observe(notes, { childList: true });
    $("#chat-q", pane).addEventListener("input", () => { view = "main"; });
  };
  App.loadFollowRequests = (force) => App.swr("follow-requests", async () => (await api.get("/follow-requests")).requests || [], (reqs) => {
    followReqs = reqs || [];
    sync();
  }, { force, fresh: Infinity }).catch(() => {});
  App.loadMessagesSugg = loadSugg;
  const show1 = msgs.show;
  msgs.show = function (ctx) {
    App.loadFollowRequests(false);
    loadSugg(false).catch(() => {});
    sync();   // v32: paint the list from what is already cached before anything is fetched
    const r = show1.apply(this, arguments);
    sync(); decorateNotes();
    return r;
  };
  App.actions["v17-tab"] = (el) => { view = "main"; App.actions["msg-tab"]({ dataset: { tab: el.dataset.v17tab } }); sync(); };
  App.actions["v17-requests"] = () => { view = view === "requests" ? "main" : "requests"; App.actions["msg-tab"]({ dataset: { tab: "chats" } }); sync(); };
  App.actions["v17-all"] = () => { allSugg = !allSugg; sync(); };
  App.actions["v17-fr"] = async (el, ev) => {
    if (ev) ev.stopPropagation();
    await App.busy(el, async () => {
      await api.post("/users/follow-requests/respond", { username: el.dataset.user, approve: el.dataset.ok === "1" });
      followReqs = followReqs.filter((r) => r.user.username !== el.dataset.user);
      sync();
    });
  };
  App.actions["v17-dismiss"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    write(dismissKey(), dismissed().concat(el.dataset.user).slice(-200));
    if (el.closest(".v17-full")) el.closest(".v17-row").remove();
    sync();
  };
  const rt = App.chatRealtime;
  if (rt && rt.onReaction) {
    const react0 = rt.onReaction, refresh = App.debounce(() => { if (S.user) App.loadChats(true).catch(() => {}); }, 1200);
    rt.onReaction = function (row) {
      react0.apply(this, arguments);
      if (row && row.user_id !== S.user.id) refresh();
    };
  }
  const reset0 = App.resetChat;
  App.resetChat = function () { try { if (S.user) localStorage.removeItem("loka_chat_prev:" + S.user.id); } catch (e) { /* ignore */ } sugg = null; followReqs = []; view = "main"; allSugg = false; savedOpen = ""; return reset0 ? reset0.apply(this, arguments) : undefined; };

  // ============================================================ 3.2 note reply sheet
  const noteView = App.actions["note-view"];
  App.actions["note-view"] = function (el) {
    noteView.apply(this, arguments);
    const n = (App.cacheGet("notes") || []).find((x) => x.user.id === el.dataset.id);
    const top = App.topModal();
    if (!n || n.user.id === S.user.id || !top) return;
    $$('.s-reply [data-action="note-emoji"]', top.el).forEach((b, i) => { const e = ["✨", "😷", "😍"][i]; if (e) { b.dataset.e = e; b.textContent = e; } });
    const disc = $(".s-disc", top.el), t = App.safeTrack(n.track);
    if (disc && t && t.cover) { disc.classList.add("v17-disc"); disc.innerHTML = `<img src="${esc(t.cover)}" alt="">`; }
  };

  // ============================================================ 3.3 New message / Group chat
  const channelForm = App.actions["new-chat"];
  App.actions["new-channel"] = () => {
    channelForm();
    const type = $("#nc-type");
    if (type) { type.value = "channel"; type.dispatchEvent(new Event("change")); }
  };
  function compose(startGroup) {
    App.closeDrawers(); App.closeMenus();
    let group = !!startGroup, query = "", found = [], following = [], seq = 0;
    const picked = new Map();
    const m = modal(`<div class="v17-top"><button type="button" class="v17-icbtn" data-action="close-modal" aria-label="Back">${icon("back")}</button><h3 data-h></h3></div>
      <div class="v17-to">To: <input type="search" data-to placeholder="Search" autocomplete="off"></div>
      <input type="text" class="v17-title" data-title maxlength="60" placeholder="Group name" hidden><div class="v17-body"></div>
      <button type="button" class="btn primary v17-create" data-v17="create" hidden></button>`, { cls: "v17-full", noFocus: true });
    const body = $(".v17-body", m.el), make = $('[data-v17="create"]', m.el), title = $("[data-title]", m.el);
    const paint = () => {
      $("[data-h]", m.el).textContent = group ? "Group chat" : "New message";
      title.hidden = make.hidden = !group;
      make.disabled = !picked.size;
      make.textContent = "Create group" + (picked.size ? " (" + picked.size + ")" : "");
      let users = found;
      if (!query) {
        const seen = new Set(), hide = dismissed();
        users = following.concat(sugg || []).filter((u) => !seen.has(u.username) && !hide.includes(u.username) && seen.add(u.username)).slice(0, 30);
      }
      body.innerHTML = (group || query ? "" : `<div class="v17-row" data-v17="group"><span class="v17-gic">${icon("users")}</span><div class="grow"><b>Group chat</b></div></div>`)
        + `<div class="v17-sec">${query ? "Results" : "Suggested"}</div>`
        + (users.map((u) => `<div class="v17-row" data-v17="person" data-user="${esc(u.username)}">${avatar(u, "m")}<div class="grow"><b>${esc(u.display_name)}</b><span class="sub">@${esc(u.username)}</span></div>
          ${group ? `<span class="v17-check ${picked.has(u.username) ? "on" : ""}">${picked.has(u.username) ? icon("check") : ""}</span>` : query ? "" : `<button type="button" class="v17-x" data-action="v17-dismiss" data-user="${esc(u.username)}" aria-label="Dismiss">${icon("close")}</button>`}</div>`).join("")
          || '<div class="v17-empty">No people found.</div>');
    };
    $("[data-to]", m.el).addEventListener("input", App.debounce(async (e) => {
      const raw = e.target.value;
      query = App.normQuery ? App.normQuery(raw) : raw.trim(); const my = ++seq;
      if (query.length < 2) { query = ""; paint(); return; }
      try { const r = await api.get("/users/search?q=" + encodeURIComponent(query)); if (my !== seq) return; found = r.users.filter((u) => !u.is_me); paint(); }
      catch (er) { fail(er); }
    }, 250));
    m.el.addEventListener("click", async (e) => {
      if (e.target.closest("[data-action]")) return;          // back and dismiss are handled globally
      const t = e.target.closest("[data-v17]"); if (!t) return;
      if (t.dataset.v17 === "group") { group = true; paint(); }
      else if (t.dataset.v17 === "person") {
        const u = t.dataset.user;
        if (!group) App.actions.dm(t);
        else { picked.has(u) ? picked.delete(u) : picked.set(u, true); paint(); }
      } else if (t.dataset.v17 === "create") {
        const name = title.value.trim();
        if (!name) { toast("Give the group a name", "err"); title.focus(); return; }
        await App.busy(t, () => App.forms["new-group"](null, { title: name, users: Array.from(picked.keys()).join(",") }));
      }
    });
    paint();
    api.get("/users/following").then((r) => { following = r.users; paint(); }).catch(() => {});
    loadSugg().then(paint).catch(() => {});
  }
  App.actions["new-chat"] = () => compose(false);
  App.actions["new-group"] = () => compose(true);
})();
