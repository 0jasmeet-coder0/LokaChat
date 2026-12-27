/* =====================================================================
   LokaChat - v17.js (loaded last)
   You-tab picture, Search -> Saved collections, Instagram-style Messages,
   note reply sheet touches, New message / Group chat screen.
   ===================================================================== */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, icon, avatar, toast, fail, modal } = App;
  // Only input gestures change the tucked state. Layout-driven scroll events never do.
  App.bindTuckGestures = (owner, resolveScroller, onGesture) => {
    let touch = null;
    const options = { passive: true, capture: true };
    const top = (scroller) => scroller === document
      ? Math.max(0, window.scrollY || (document.scrollingElement && document.scrollingElement.scrollTop) || 0)
      : Math.max(0, scroller.scrollTop);
    const dispose = () => {
      document.removeEventListener("touchstart", start, true);
      document.removeEventListener("touchmove", move, true);
      document.removeEventListener("touchend", end, true);
      document.removeEventListener("touchcancel", end, true);
      document.removeEventListener("wheel", wheel, true);
    };
    const resolve = (target) => {
      if (!owner.isConnected) { dispose(); return null; }
      return resolveScroller(target);
    };
    function start(e) {
      touch = null;
      if (e.touches.length !== 1) return;
      const scroller = resolve(e.target), p = e.touches[0];
      if (scroller) touch = { scroller, id: p.identifier, x: p.clientX, y: p.clientY, distance: 0, dx: 0 };
    }
    function move(e) {
      if (!touch || e.touches.length !== 1) { touch = null; return; }
      const p = Array.from(e.touches).find((t) => t.identifier === touch.id);
      if (!p) { touch = null; return; }
      const dy = p.clientY - touch.y;
      touch.dx += p.clientX - touch.x;
      touch.x = p.clientX; touch.y = p.clientY;
      if (dy && Math.sign(dy) !== Math.sign(touch.distance)) touch.distance = 0;
      touch.distance += dy;
      if (Math.abs(touch.dx) > Math.abs(touch.distance) && Math.abs(touch.dx) > 12) return;
      if (touch.distance < -10) onGesture("down", top(touch.scroller));
      else if (touch.distance > 12) onGesture("up", top(touch.scroller));
    }
    function end() { touch = null; }
    function wheel(e) {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const scroller = resolve(e.target);
      if (!scroller) return;
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
      if (dy > 10) onGesture("down", top(scroller));
      else if (dy < -12) onGesture("up", top(scroller));
    }
    document.addEventListener("touchstart", start, options);
    document.addEventListener("touchmove", move, options);
    document.addEventListener("touchend", end, options);
    document.addEventListener("touchcancel", end, options);
    document.addEventListener("wheel", wheel, options);
    return dispose;
  };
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
    let text = App.chatPreview ? App.chatPreview(c.id) : (prevEl ? tidy(prevEl.textContent) : "Message"), at = c.last_message ? c.last_message_at : "";
    const rx = c.last_reaction;
    if (rx && (!at || Date.parse(rx.at) > Date.parse(at)) && !String(rx.emoji || "").startsWith("poll:") && !String(rx.emoji || "").startsWith("ev:")) {
      text = "Reacted to your message"; at = rx.at;
    }
    const chMeta = App.channelMeta && App.channelMeta.get(c.id);
    const avUrl = c.avatar_url || (chMeta && chMeta.avatar_url);
    const avHtml = c.type === "direct"
      ? (App.presenceAvatar ? App.presenceAvatar(peerOf(c), "m") : avatar(peerOf(c), "m"))
      : `<span class="avatar av-m">${avUrl ? `<img class="v25-pic" src="${esc(avUrl)}" alt="">` : icon(c.type === "channel" ? "hash" : "users")}</span>`;
    return `<div class="loka-chat-slide" data-chat-id="${esc(c.id)}"><div class="loka-chat-actions"><button type="button" data-chat-op="archive">${App.isChatArchived && App.isChatArchived(c.id) ? "Unarchive" : "Archive"}</button><button type="button" data-chat-op="delete">Delete</button></div><div class="v17-row" data-action="open-chat" data-id="${esc(c.id)}">${avHtml}
      <div class="grow"><b>${esc(name)}${c.type === "direct" ? App.verifiedBadge(peerOf(c)) : ""}</b><div class="v17-line"><span>${esc(text)}</span>${at ? `<span>&nbsp;· ${ago(at)}</span>` : ""}</div></div>
      ${unread ? `<span class="unread" data-unread-chat="${esc(c.id)}">${unread > 99 ? "99+" : unread}</span>` : ""}</div></div>`;
  }
  // v34.8: plain username on the bold line (never "@username"), display name below
  const personRow = (u, extra) => `<div class="v17-row" data-action="open-profile" data-user="${esc(u.username)}">${avatar(u, "m")}<div class="grow"><b>${esc(u.display_name)}${App.verifiedBadge(u)}</b><span class="sub">${esc(extra || u.username)}</span></div>`;

  function renderChatRows(list, html) {
    if (list._v17Html === html && list.firstElementChild) return;
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const old = new Map($$(".loka-chat-slide", list).map(n => [n.dataset.chatId, n]));
    const oldPeople = new Map($$(':scope > .v17-row[data-user]', list).map(n => [n.dataset.user, n]));
    const identity = n => {
      const b = $(".v17-row b", n), img = $(".avatar img", n);
      return (b ? b.textContent : "") + "|" + (img ? img.getAttribute("src") : "");
    };
    $$(".loka-chat-slide", tpl.content).forEach(next => {
      const row = old.get(next.dataset.chatId);
      if (!row) { next._identity = identity(next); return; }
      const nextIdentity = identity(next);
      if (row._identity && row._identity !== nextIdentity) {
        $(".v17-row", row).replaceWith($(".v17-row", next));
      } else {
        const line = $(".v17-line", row), nextLine = $(".v17-line", next);
        if (line && nextLine && line.innerHTML !== nextLine.innerHTML) line.innerHTML = nextLine.innerHTML;
        const badge = $("[data-unread-chat]", row), nextBadge = $("[data-unread-chat]", next);
        if (badge && nextBadge) {
          if (badge.textContent !== nextBadge.textContent) {
            const previous = badge._lokaCount || badge.textContent;
            badge.textContent = nextBadge.textContent;
            badge._lokaCount = nextBadge.textContent;
            if (App.animateUnread) App.animateUnread(badge, previous);
          }
        } else if (badge) badge.remove();
        else if (nextBadge) $(".v17-row", row).appendChild(nextBadge);
      }
      row._identity = nextIdentity;
      const action = $('[data-chat-op="archive"]', row), nextAction = $('[data-chat-op="archive"]', next);
      if (action && nextAction) action.textContent = nextAction.textContent;
      next.replaceWith(row);
    });
    $$(':scope > .v17-row[data-user]', tpl.content).forEach(next => {
      const row = oldPeople.get(next.dataset.user);
      if (!row) return;
      const fBtn = $('[data-action="follow"]', row), nextFBtn = $('[data-action="follow"]', next);
      if (fBtn && nextFBtn && fBtn.outerHTML !== nextFBtn.outerHTML) fBtn.replaceWith(nextFBtn);
      next.replaceWith(row);
    });
    const preserveSugg = $(".v22-sugg", list);
    const hasMainSugg = $$(".v17-sec", tpl.content).some(s => /Accounts to follow/.test(s.textContent));
    if (preserveSugg && hasMainSugg) {
      $$(".v17-sec", tpl.content).filter(s => /Accounts to follow/.test(s.textContent)).forEach(s => s.remove());
      $$('[data-action="v17-dismiss"]', tpl.content).forEach(b => { const r = b.closest(".v17-row"); if (r) r.remove(); });
      tpl.content.appendChild(preserveSugg);
    }
    list.replaceChildren(tpl.content);
    list._v17Html = html;
    if (App.applyCachedCosmetics && S.user) App.applyCachedCosmetics(list);
  }

  let discoverFlight = null;
  function loadDiscoverChannels(force) {
    if (!force && App.cacheGet("channels:discover") && App.swrIsFresh && App.swrIsFresh("channels:discover", App.TTL_15M)) {
      return Promise.resolve(App.cacheGet("channels:discover"));
    }
    if (!force && discoverFlight) return discoverFlight;
    const p = App.swr("channels:discover", async () => (await api.get("/channels/discover")).channels || [], (channels, fromCache) => {
      if (!fromCache) syncChannels();
    }, { force, fresh: App.TTL_15M || Infinity, skipFreshRender: true }).finally(() => {
      if (discoverFlight === p) discoverFlight = null;
    });
    discoverFlight = p;
    return p;
  }
  App.loadDiscoverChannels = loadDiscoverChannels;

  function channelMineRow(c) {
    const unread = S.unread[c.id] || 0;
    const text = App.chatPreview ? App.chatPreview(c.id) : "Channel";
    const at = c.last_message ? c.last_message_at : "";
    const chMeta = App.channelMeta && App.channelMeta.get(c.id);
    const avUrl = c.avatar_url || (chMeta && chMeta.avatar_url);
    const avHtml = `<span class="avatar av-m">${avUrl ? `<img class="v25-pic" src="${esc(avUrl)}" alt="">` : icon("hash")}</span>`;
    return `<div class="v17-row" data-action="open-chat" data-id="${esc(c.id)}">${avHtml}
      <div class="grow"><b>${esc(c.title || "Channel")}</b><div class="v17-line"><span>${esc(text)}</span>${at ? `<span>&nbsp;· ${ago(at)}</span>` : ""}</div></div>
      ${unread ? `<span class="unread" data-unread-chat="${esc(c.id)}">${unread > 99 ? "99+" : unread}</span>` : ""}</div>`;
  }

  function channelDiscoverRow(c) {
    const chMeta = App.channelMeta && App.channelMeta.get(c.id);
    const avUrl = c.avatar_url || (chMeta && chMeta.avatar_url);
    const avHtml = `<span class="avatar av-m">${avUrl ? `<img class="v25-pic" src="${esc(avUrl)}" alt="">` : icon("hash")}</span>`;
    const sub = c.description || (c.owner ? "by " + (c.owner.display_name || c.owner.username) : "");
    const btn = c.joined
      ? `<button type="button" class="v17-pill" data-action="open-chat" data-id="${esc(c.id)}">Open</button>`
      : `<button type="button" class="v17-pill primary" data-action="join-channel" data-id="${esc(c.id)}">Follow</button>`;
    return `<div class="v17-row v17-disc-ch" data-id="${esc(c.id)}">${avHtml}
      <div class="grow"><b>${esc(c.title || "Channel")}</b><div class="v17-line"><span>${esc(sub)}</span></div></div>
      ${btn}</div>`;
  }

  function syncChannels(force) {
    const chList = $("#v17-channels");
    if (!chList || !S.user) return;
    const qRaw = ($("#chat-q") && $("#chat-q").value || "").trim();
    const matchQ = (c) => !qRaw || (App.fuzzyMatch
      ? App.fuzzyMatch(`${c.title || ""} ${c.description || ""}`, qRaw)
      : `${c.title || ""} ${c.description || ""}`.toLowerCase().includes(qRaw.toLowerCase()));
    const mine = (S.chats || []).filter((c) => c && c.type === "channel" && !(App.isChatPendingDelete && App.isChatPendingDelete(c.id)) && matchQ(c));
    const discover = (App.cacheGet("channels:discover") || []).filter((c) => c && matchQ(c));
    const html = (mine.length ? mine.map(channelMineRow).join("") : "")
      + `<div class="v17-sec">Channels to follow</div>`
      + (Array.isArray(App.cacheGet("channels:discover"))
        ? (discover.length ? discover.map(channelDiscoverRow).join("") : '<div class="v17-empty">No channels to follow yet.</div>')
        : '<div class="spinner"></div>');
    if (!force && chList._v17ChHtml === html && chList.firstElementChild) return;
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const oldRows = new Map($$(":scope > .v17-row[data-id]", chList).map((n) => [n.dataset.id + ":" + (n.classList.contains("v17-disc-ch") ? "d" : "m"), n]));
    const identity = (n) => {
      const b = $("b", n), img = $(".avatar img", n);
      return (b ? b.textContent : "") + "|" + (img ? img.getAttribute("src") : "");
    };
    $$(":scope > .v17-row[data-id]", tpl.content).forEach((next) => {
      const key = next.dataset.id + ":" + (next.classList.contains("v17-disc-ch") ? "d" : "m");
      const row = oldRows.get(key);
      if (!row) { next._identity = identity(next); return; }
      const nextId = identity(next);
      if (row._identity && row._identity !== nextId) return;
      const line = $(".v17-line", row), nextLine = $(".v17-line", next);
      if (line && nextLine && line.innerHTML !== nextLine.innerHTML) line.innerHTML = nextLine.innerHTML;
      const badge = $("[data-unread-chat]", row), nextBadge = $("[data-unread-chat]", next);
      if (badge && nextBadge) {
        if (badge.textContent !== nextBadge.textContent) badge.textContent = nextBadge.textContent;
      } else if (badge) badge.remove();
      else if (nextBadge) row.appendChild(nextBadge);
      const pill = $(".v17-pill", row), nextPill = $(".v17-pill", next);
      if (pill && nextPill && pill.outerHTML !== nextPill.outerHTML) pill.replaceWith(nextPill);
      row._identity = nextId;
      next.replaceWith(row);
    });
    chList.replaceChildren(tpl.content);
    chList._v17ChHtml = html;
    if (App.applyCachedCosmetics && S.user) App.applyCachedCosmetics(chList);
  }

  let showArchived = false;
  let lastChatView = "";
  App.syncChatList = () => { sync(); syncChannels(); };
  function sync() {
    const list = $("#v17-list"), chList = $("#v17-channels"), src = $("#chat-scroll");
    if (!list || !src || !S.user) return;
    const tab = S.msgTab, chats = tab !== "channels" && tab !== "stories", isChannels = tab === "channels", isStories = tab === "stories";
    document.body.dataset.msgTab = tab || "chats";
    list.hidden = !chats;
    if (chList) chList.hidden = !isChannels;
    src.hidden = !isStories;
    const currentView = chats ? (view === "requests" ? "requests" : showArchived ? "archive" : "chats") : tab;
    if (lastChatView && currentView !== lastChatView && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const target = chats ? list : isChannels && chList ? chList : src;
      if (target.animate) target.animate(
        [{ opacity: .6, transform: "translateX(8px)" }, { opacity: 1, transform: "translateX(0)" }],
        { duration: 220, easing: "cubic-bezier(.32,.72,0,1)" }
      );
    }
    lastChatView = currentView;
    $("#v17-newch").hidden = !isChannels;
    $('[data-v17tab="chats"]').classList.toggle("on", chats && view === "main" && !showArchived);
    $('[data-v17tab="channels"]').classList.toggle("on", isChannels);
    const reqChats = (S.chats || []).filter((c) => c.is_request);
    const link = $(".v17-req");
    link.textContent = "Requests" + (reqChats.length ? " (" + reqChats.length + ")" : "");
    link.classList.toggle("on", chats && view === "requests");
    const archived = (S.chats || []).filter(c => App.isChatArchived && App.isChatArchived(c.id));
    const ab = $(".v17-archive-icon");
    if (ab) {
      ab.hidden = !archived.length;
      ab.classList.toggle("has-unread", archived.some(c => S.unread[c.id]));
      ab.classList.toggle("on", chats && view === "main" && showArchived);
      ab.setAttribute("aria-pressed", String(chats && view === "main" && showArchived));
    }
    if (isChannels) {
      syncChannels();
      if (!App.swrIsFresh || !App.swrIsFresh("channels:discover", App.TTL_15M)) loadDiscoverChannels(false).catch(() => {});
      if (App.syncVexFab) App.syncVexFab();
      return;
    }
    if (!chats) { if (App.syncVexFab) App.syncVexFab(); return; }
    if (view === "requests") {
      const reqHtml = `<div class="v17-sec">Message requests</div>` + (reqChats.length ? reqChats.map((c) => chatRow(c, src)).join("") : '<div class="v17-empty">No message requests.</div>');
      renderChatRows(list, reqHtml);
      return;
    }
    const q = ($("#chat-q").value || "").trim();
    const shownIds = $$('.chat-item[data-action="open-chat"]', src).map((n) => n.dataset.id);
    const baseChats = (S.chats || []).filter((c) => c && c.type !== "channel" && !c.is_request &&
      !(App.isChatPendingDelete && App.isChatPendingDelete(c.id)) &&
      (showArchived === !!(App.isChatArchived && App.isChatArchived(c.id))) &&
      (!q || (App.fuzzyMatch ? App.fuzzyMatch(`${c.type === "direct" ? (peerOf(c).display_name + " " + (peerOf(c).username || "")) : c.title}`, q) : `${c.type === "direct" ? peerOf(c).display_name : c.title}`.toLowerCase().includes(q.toLowerCase()))));
    const orderIdx = new Map(shownIds.map((id, i) => [id, i]));
    const active = shownIds.length
      ? baseChats.slice().sort((a, b) => (orderIdx.has(a.id) ? orderIdx.get(a.id) : 9999) - (orderIdx.has(b.id) ? orderIdx.get(b.id) : 9999))
      : baseChats;
    let html = active.map((c) => chatRow(c, src)).join("");
    if (q) {
      const people = $("#chat-people", src);
      html += people ? people.innerHTML : "";
      const out = html || (App.emptyTeach
        ? App.emptyTeach({ icon: "chat", title: `No chats matched "${q}"`, text: "Search ignores case, punctuation, and small typos.", ctaLabel: "Clear search", ctaAction: "v34-chat-clr", target: "#chat-q" })
        : '<div class="v17-empty">No results.</div>');
      renderChatRows(list, out);
      return;
    }
    if (!active.length) html = App.emptyTeach
      ? App.emptyTeach({ icon: "chat", title: "No messages yet", text: "Start an encrypted conversation with friends or join a channel.", ctaLabel: "New message", ctaAction: "new-chat" })
      : '<div class="v17-empty">No messages yet.</div>';
    if (showArchived) {
      renderChatRows(list, html);
      return;
    }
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
    renderChatRows(list, html);
    if (App.syncVexFab) App.syncVexFab();
  }
  // Hold a row without taking over vertical scrolling or horizontal tab gestures.
  let held = null, opened = null, suppressClick = false;
  const closeRow = () => { if (opened) opened.classList.remove("is-open", "is-revealed"); opened = null; };
  const cancelHold = () => { if (held) clearTimeout(held.timer); held = null; };
  document.addEventListener("pointerdown", e => {
    suppressClick = false;
    if (e.target.closest(".av, .avatar, .v17-av, .pfp, [data-pfp], img")) { cancelHold(); return; }
    const row = e.target.closest("#v17-list .loka-chat-slide");
    if (!row || !row.contains(e.target.closest(".v17-row")) || e.button !== 0) {
      if (!opened || !opened.contains(e.target)) closeRow();
      return;
    }
    if (opened === row) { suppressClick = false; return; }
    closeRow(); cancelHold();
    held = { x: e.clientX, y: e.clientY, id: e.pointerId, timer: setTimeout(() => {
      if (!row.isConnected) return;
      opened = row;
      row.classList.add("is-open", "is-revealed");
      navigator.vibrate?.(12);
      suppressClick = true;
    }, 260) };
  }, true);
  document.addEventListener("pointermove", e => {
    if (held && held.id === e.pointerId && Math.hypot(e.clientX - held.x, e.clientY - held.y) > 9) cancelHold();
  }, true);
  document.addEventListener("pointerup", cancelHold, true);
  document.addEventListener("pointercancel", cancelHold, true);
  document.addEventListener("contextmenu", e => {
    if (e.target.closest("#v17-list .loka-chat-slide")) e.preventDefault();
  });
  document.addEventListener("click", e => {
    if (suppressClick && opened && opened.contains(e.target)) {
      e.preventDefault(); e.stopPropagation(); suppressClick = false; return;
    }
    const op = e.target.closest("[data-chat-op]");
    if (op) {
      e.preventDefault(); e.stopPropagation();
      const row = op.closest(".loka-chat-slide"), id = row && row.dataset.chatId;
      if (id) App.chatListAction(id, op.dataset.chatOp, row);
      closeRow(); return;
    }
    if (opened && opened.contains(e.target) && e.target.closest(".v17-row")) {
      e.preventDefault(); e.stopPropagation();
      if (!suppressClick) closeRow();
      suppressClick = false;
    } else if (opened) closeRow();
  }, true);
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
    src.insertAdjacentHTML("beforebegin", `<div class="v17-mh"><button type="button" class="on" data-action="v17-tab" data-v17tab="chats">Messages</button><button type="button" data-action="v17-tab" data-v17tab="channels">Channels</button><button type="button" class="v17-archive-icon" data-action="loka-archive-view" aria-label="Archived chats" hidden><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.3" stroke-linejoin="round"><rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v12h14V8M9 12h6"/></svg></button><button type="button" class="v17-req" data-action="v17-requests">Requests</button></div>
      <button type="button" class="btn sm" id="v17-newch" data-action="new-channel" hidden>New channel</button><div id="v17-list"></div><div id="v17-channels" hidden></div>`);
    // Shared LokaBus batching (route-gated to messages) instead of two private MutationObservers
    if (window.LokaBus) {
      window.LokaBus.onDomChange((batch) => {
        if (!src.isConnected) return;
        const touched = (n) => src.contains(n) || notes.contains(n);
        if ((batch.added || []).some(touched) || (batch.removed || []).some((x) => touched(x.parent))) {
          sync();
          if (S.msgTab === "channels") syncChannels();
          decorateNotes();
        }
      }, { route: "messages", pauseOnBusy: true });
    } else {
      new MutationObserver(() => { sync(); if (S.msgTab === "channels") syncChannels(); }).observe(src, { childList: true, subtree: true });
      new MutationObserver(decorateNotes).observe(notes, { childList: true });
    }
    const debChatChSync = App.debounce(() => { if (S.msgTab === "channels") syncChannels(); }, 300);
    $("#chat-q", pane).addEventListener("input", () => {
      view = "main";
      debChatChSync();
    });

    // v35.1: Smoothly tuck ONLY the Notes row (keeping header, search bar and the Messages|Channels|Requests row visible)
    const listWrap = $("#chat-list", pane), v17List = $("#v17-list", pane), v17Ch = $("#v17-channels", pane);
    const fallbackNotes = $("#notes-row", pane);
    if (listWrap && fallbackNotes && !$(".v23-tuck-shell", listWrap)) {
      const shell = document.createElement("div"), inner = document.createElement("div");
      shell.className = "v23-tuck-shell";
      inner.className = "v23-tuck-inner";
      fallbackNotes.before(shell);
      shell.appendChild(inner);
      inner.appendChild(fallbackNotes);
    }
    const setNotesHidden = (hide) => {
      if (!listWrap) return;
      if (document.body.classList.contains("in-chat")) return;
      listWrap.classList.toggle("notes-tucked", !!hide);
    };
    pane._v35SetNotesHidden = setNotesHidden;
    if (pane._disposeNotesTuck) pane._disposeNotesTuck();
    pane._disposeNotesTuck = App.bindTuckGestures(pane, (target) => {
      if (!["messages", "chats"].includes(document.body.dataset.route) || !(target instanceof Element) ||
          target.closest(".modal-back, .drawer, .hscroll, input, textarea")) return null;
      const el = target.closest("#v17-list, #v17-channels, #chat-scroll");
      return el && (el === v17List || el === v17Ch || el === src) && !el.hidden && el.getClientRects().length ? el : null;
    }, (direction, y) => {
      if (direction === "down") setNotesHidden(true);
      else if (y <= 24) setNotesHidden(false);
    });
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
    if (!App.swrIsFresh("channels:discover", App.TTL_15M)) loadDiscoverChannels(false).catch(() => {});
    const r = show1.apply(this, arguments);
    sync(); syncChannels(); decorateNotes();
    if (App.syncVexFab) App.syncVexFab();
    return r;
  };
  const ptrOrig = App.pullRefreshChats;
  App.pullRefreshChats = async () => {
    await Promise.allSettled([
      ptrOrig ? ptrOrig() : Promise.resolve(),
      loadDiscoverChannels(true).catch(() => {}),
      App.channelMeta && App.channelMeta.refresh ? App.channelMeta.refresh().catch(() => {}) : Promise.resolve(),
    ]);
    if (App.preloadCosmetics) await App.preloadCosmetics(true).catch(() => {});
    sync();
    syncChannels(true);
  };
  App.actions["loka-archive-view"] = () => {
    showArchived = true;
    view = "main";
    S.msgTab = "chats";
    sync();
  };
  App.actions["v17-tab"] = (el) => {
    showArchived = false;
    view = "main";
    S.msgTab = el.dataset.v17tab === "channels" ? "channels" : "chats";
    sync();
  };
  App.actions["v17-requests"] = () => {
    showArchived = false;
    view = view === "requests" ? "main" : "requests";
    S.msgTab = "chats";
    sync();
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
    let composeAc = null;
    $("[data-to]", m.el).addEventListener("input", App.debounce(async (e) => {
      const raw = e.target.value;
      query = App.normQuery ? App.normQuery(raw) : raw.trim(); const my = ++seq;
      if (composeAc) { try { composeAc.abort(); } catch (_) {} composeAc = null; }
      if (query.length < 2) { query = ""; paint(); return; }
      composeAc = new AbortController();
      const sig = composeAc.signal;
      try { const r = await api.get("/users/search?q=" + encodeURIComponent(query), { signal: sig }); if (my !== seq || sig.aborted) return; found = r.users.filter((u) => !u.is_me); paint(); }
      catch (er) { if (!er || er.name !== "AbortError") fail(er); }
    }, 300));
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
