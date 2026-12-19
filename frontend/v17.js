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

  // search.mount bookmark button is built natively by v6.js; App.routes.saved is owned by v32_screens.js.

  // ============================================================ people suggestions (Messages + New message)
  let sugg = null, suggFlight = null, followReqs = [], view = "main", allSugg = false;
  const dismissKey = () => "loka_v17_dismiss:" + S.user.id;
  const dismissed = () => read(dismissKey(), []);
  const visibleSugg = () => (sugg || []).filter((u) => !dismissed().includes(u.username));
  function loadSugg(force) {
    if (!force && sugg && App.swrIsFresh("people:suggested", App.TTL_15M)) return Promise.resolve(sugg);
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
    }, (users, fromCache) => {
      sugg = Array.isArray(users) ? users : [];
      if (!fromCache) sync();
    }, { force, fresh: App.TTL_15M || Infinity, skipFreshRender: true }).then((users) => {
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
      <div class="grow"><b>${esc(name)}${c.type === "direct" ? App.verifiedBadge(peerOf(c)) : ""}</b><div class="v17-line"><span>${esc(text)}</span>${at ? `<span>&nbsp;· ${ago(at)}</span>` : ""}</div></div>
      ${unread ? `<span class="unread">${unread}</span>` : ""}</div>`;
  }
  // v34.8: plain username on the bold line (never "@username"), display name below
  const personRow = (u, extra) => `<div class="v17-row" data-action="open-profile" data-user="${esc(u.username)}">${avatar(u, "m")}<div class="grow"><b>${esc(u.display_name)}${App.verifiedBadge(u)}</b><span class="sub">${esc(extra || u.username)}</span></div>`;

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
    // Shared LokaBus batching (route-gated to messages) instead of two private MutationObservers
    if (window.LokaBus) {
      window.LokaBus.onDomChange((batch) => {
        if (!src.isConnected) return;
        const touched = (n) => src.contains(n) || notes.contains(n);
        if ((batch.added || []).some(touched) || (batch.removed || []).some((x) => touched(x.parent))) {
          sync();
          decorateNotes();
        }
      }, { route: "messages", pauseOnBusy: true });
    } else {
      new MutationObserver(sync).observe(src, { childList: true, subtree: true });
      new MutationObserver(decorateNotes).observe(notes, { childList: true });
    }
    $("#chat-q", pane).addEventListener("input", () => { view = "main"; });

    // v35.1: Smoothly tuck ONLY the Notes row (keeping header, search bar and the Messages|Channels|Requests row visible)
    const listWrap = $("#chat-list", pane), v17List = $("#v17-list", pane), qIn = $("#chat-q", pane);
    const fallbackNotes = $("#notes-row", pane);
    if (listWrap && fallbackNotes && !$(".v23-tuck-shell", listWrap)) {
      const shell = document.createElement("div"), inner = document.createElement("div");
      shell.className = "v23-tuck-shell";
      inner.className = "v23-tuck-inner";
      fallbackNotes.before(shell);
      shell.appendChild(inner);
      inner.appendChild(fallbackNotes);
    }
    let lastScrollY = { chats: 0, channels: 0 }, scrollTravel = { chats: 0, channels: 0 };
    // v23.js injects #v23-tray in place of #notes-row; either one is "the Notes row".
    const notesRow = () => {
      const tray = $("#v23-tray", pane);
      if (tray && tray.offsetHeight) return tray;
      return $("#notes-row", pane);
    };
    const syncNotesHeight = () => {
      if (!listWrap || listWrap.classList.contains("notes-tucked")) return;
      const el = notesRow();
      if (!el) return;
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 20) listWrap.style.setProperty("--v35-notes-h", h + 2 + "px");
    };
    // Binary snap: the class flips once and the 240ms CSS transition plays the whole tuck / untuck. While it plays the scroller
    // is resized by the collapsing row (which clamps scrollTop), so scroll events are ignored until it settles and then re-baselined.
    let tuckLockUntil = 0, rebaseT = 0;
    const rebase = () => {
      [[v17List, "chats"], [src, "channels"]].forEach(([el, k]) => { if (el) { lastScrollY[k] = Math.max(0, el.scrollTop); scrollTravel[k] = 0; } });
      const active = [v17List, src].find((el) => el && !el.hidden && el.getClientRects().length);
      if (active && active.scrollTop <= 8 && listWrap.classList.contains("notes-tucked")) setNotesHidden(false);
    };
    const setNotesHidden = (hide) => {
      if (!listWrap) return;
      if (hide && ((qIn && (document.activeElement === qIn || qIn.value.trim())) || document.body.classList.contains("in-chat"))) hide = false;
      const want = !!hide;
      syncNotesHeight();                          // capture the natural height before collapsing (no-op while tucked)
      if (want === listWrap.classList.contains("notes-tucked")) return;
      tuckLockUntil = performance.now() + 320;
      listWrap.classList.toggle("notes-tucked", want);
      clearTimeout(rebaseT); rebaseT = setTimeout(rebase, 340);
    };
    pane._v35SetNotesHidden = setNotesHidden;
    const onInboxScroll = (event) => {
        const el = event.target;
        const key = el === v17List ? "chats" : el === src ? "channels" : null;
        if (!pane.isConnected) { document.removeEventListener("scroll", onInboxScroll, true); return; }
        if (!key || !el || el.hidden || !el.getClientRects().length ||
            !["messages", "chats"].includes(document.body.dataset.route)) return;
        const y = Math.max(0, el.scrollTop);
        if (performance.now() < tuckLockUntil) { lastScrollY[key] = y; scrollTravel[key] = 0; return; }
        const dy = y - (lastScrollY[key] || 0);
        lastScrollY[key] = y;
        if (dy && Math.sign(dy) !== Math.sign(scrollTravel[key])) scrollTravel[key] = 0;
        scrollTravel[key] += dy;
        if (y <= 8) { setNotesHidden(false); scrollTravel[key] = 0; }
        else if (dy > 0 && y > 20) setNotesHidden(true);
        else if (scrollTravel[key] < -10) setNotesHidden(false);
    };
    document.addEventListener("scroll", onInboxScroll, { passive: true, capture: true });
    if (qIn) qIn.addEventListener("focus", () => setNotesHidden(false));
    requestAnimationFrame(syncNotesHeight);
  };
  App.loadFollowRequests = (force) => App.swr("follow-requests", async () => (await api.get("/follow-requests")).requests || [], (reqs, fromCache) => {
    followReqs = reqs || [];
    if (!fromCache) sync();
  }, { force, fresh: App.TTL_15M || Infinity, skipFreshRender: true }).catch(() => {});
  App.loadMessagesSugg = loadSugg;
  const show1 = msgs.show;
  msgs.show = function (ctx) {
    if (!App.swrIsFresh("follow-requests", App.TTL_15M)) App.loadFollowRequests(false);
    if (!App.swrIsFresh("people:suggested", App.TTL_15M)) loadSugg(false).catch(() => {});
    const r = show1.apply(this, arguments);
    sync(); decorateNotes();
    const pane = $('[data-pane="messages"]');
    if (pane && pane._v35SetNotesHidden) pane._v35SetNotesHidden(false);
    return r;
  };
  App.actions["v17-tab"] = (el) => {
    view = "main";
    App.actions["msg-tab"]({ dataset: { tab: el.dataset.v17tab } });
    sync();
    const pane = $('[data-pane="messages"]');
    if (pane && pane._v35SetNotesHidden) pane._v35SetNotesHidden(false);
  };
  App.actions["v17-requests"] = () => {
    view = view === "requests" ? "main" : "requests";
    App.actions["msg-tab"]({ dataset: { tab: "chats" } });
    sync();
    const pane = $('[data-pane="messages"]');
    if (pane && pane._v35SetNotesHidden) pane._v35SetNotesHidden(false);
  };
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
  App.resetChat = function () { try { if (S.user) localStorage.removeItem("loka_chat_prev:" + S.user.id); } catch (e) { /* ignore */ } sugg = null; followReqs = []; view = "main"; allSugg = false; return reset0 ? reset0.apply(this, arguments) : undefined; };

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
        + (users.map((u) => `<div class="v17-row" data-v17="person" data-user="${esc(u.username)}">${avatar(u, "m")}<div class="grow"><b>${esc(u.display_name)}</b><span class="sub">${esc(u.username)}</span></div>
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
