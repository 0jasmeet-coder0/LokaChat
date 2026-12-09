/* =====================================================================
   LokaChat - v11.js (loaded last)
   Chat theme + wallpaper carousels, chat Options menu, note viewer sheets,
   Instagram-style profile header, categorized "Settings and activity".
   ===================================================================== */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const { esc, icon, avatar, modal, toast, fail } = App;

  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast("Device storage is full", "err"); return false; } };
  const chatById = (id) => (S.chats || []).find((c) => c.id === id);
  const peer = (chat) => (chat && chat.type === "direct" ? chat.members.find((u) => u.id !== S.user.id) : null);

  // ============================================================ chat: theme + wallpaper
  const BUBBLES = [["aurora", "Digital Aurora", "linear-gradient(135deg,#00F0FF 0%,#2E6BFF 50%,#A833FF 100%)"], ["dual", "Dual Sky-Coral", "linear-gradient(135deg,#38BDF8,#FF3B6B)"], ["mono", "Monochrome", "#FFFFFF"], ["amber", "Sunset", "linear-gradient(135deg,#F59E0B,#EF4444)"], ["mint", "Emerald", "#10B981"], ["violet", "Violet", "#A855F7"], ["rose", "Crimson", "#F43F5E"], ["teal", "Teal", "linear-gradient(135deg,#0F766E,#0EA5E9)"]];
  const WALLS = [["aurora", "Digital Aurora"], ["black", "Pitch Black"], ["olive", "Olive Gold"], ["nebula", "Midnight Nebula"], ["sunset", "Sunset Dusk"], ["grid", "Cyber Grid"]];
  const wallKey = (id) => "loka_chat_wall:" + id;

  App.applyWallpaper = (id, conv) => {
    const w = read(wallKey(id), { k: "aurora" });
    conv.dataset.wall = w.k || "aurora";
    conv.style.backgroundImage = w.k === "custom" && /^data:image\/jpeg;base64,/.test(w.img || "") ? `url("${w.img}")` : "";
  };

  const themeCards = (id) => {
    const cur = read2("loka_chat_theme:" + id) || "aurora";
    return BUBBLES.map(([k, name, bg]) => `<button type="button" class="theme-opt car-card ${k === cur ? "on" : ""}" data-action="set-theme" data-theme="${k}" data-chat="${esc(id)}">
      <span class="pv"><i class="them">Hey!</i><i class="me" style="background:${bg};color:${k === "mono" ? "#000" : "#fff"}">Looks good</i></span><span>${name}</span></button>`).join("");
  };
  function read2(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  const wallCards = (id) => {
    const cur = read(wallKey(id), { k: "aurora" }).k || "aurora";
    return WALLS.map(([k, name]) => `<button type="button" class="car-card ${k === cur ? "on" : ""}" data-action="set-wall" data-wall="${k}" data-chat="${esc(id)}"><span class="pv wall-${k}"></span><span>${name}</span></button>`).join("")
      + `<label class="car-card ${cur === "custom" ? "on" : ""}"><span class="pv up">+</span><span>Upload Photo</span><input type="file" accept="image/*" hidden data-wallfile="${esc(id)}"></label>`;
  };
  App.openChatCustomize = (id) => {
    modal(`<h3>Chat theme &amp; wallpaper</h3>
      <div class="sec-title"><h3>Bubble Theme</h3></div>
      <div class="theme-grid car11" data-carbox="theme" data-noswipe>${themeCards(id)}</div>
      <div class="sec-title"><h3>Wallpaper</h3></div>
      <div class="car11 wall-car" data-carbox="wall" data-noswipe>${wallCards(id)}</div>`, { cls: "sheet11", noFocus: true });
  };
  function setWall(id, value) {
    if (!write(wallKey(id), value)) return;
    const conv = $("#conv"); if (conv) App.applyWallpaper(id, conv);
    const row = $(".wall-car");
    if (row) row.innerHTML = wallCards(id);
  }
  App.actions["set-wall"] = (el) => setWall(el.dataset.chat, { k: el.dataset.wall });
  document.addEventListener("change", (e) => {
    const id = e.target.dataset && e.target.dataset.wallfile, file = id && e.target.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1080 / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      setWall(id, { k: "custom", img: c.toDataURL("image/jpeg", 0.78) });
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast("Couldn't read that image", "err"); };
    img.src = url;
  });

  const chatInfo = App.actions["chat-info"];
  App.actions["chat-info"] = function (el) {
    chatInfo.apply(this, arguments);
    const drawer = $$(".drawer.info").pop();
    if (drawer && drawer.classList.contains("loka-info-drawer")) return;
    const id = el.dataset.id, grid = $$(".drawer.info .theme-grid").pop();
    if (!grid) return;
    const head = grid.previousElementSibling;
    if (head && head.classList.contains("sec-title")) head.innerHTML = "<h3>Customize</h3>";
    grid.outerHTML = `<button class="set-row" data-action="car-toggle" data-car="theme">${icon("smile")}<span class="grow">Text Color / Theme</span></button>
      <div class="theme-grid car11" data-carbox="theme" data-noswipe hidden>${themeCards(id)}</div>
      <button class="set-row" data-action="car-toggle" data-car="wall">${icon("image")}<span class="grow">Background / Wallpaper</span></button>
      <div class="car11 wall-car" data-carbox="wall" data-noswipe hidden>${wallCards(id)}</div>`;
    const chat = chatById(id), other = peer(chat), box = $("#ci-options");
    if (box && other) box.insertAdjacentHTML("afterbegin", `<div class="opt11">
      <button type="button" data-action="restrict" data-user="${esc(other.username)}" data-id="${esc(id)}">${icon("eye")}${read("loka_restrict", []).includes(other.username) ? "Unrestrict" : "Restrict"}</button>
      <button type="button" data-action="block" data-user="${esc(other.username)}">${icon("close")}Block</button>
      <button type="button" class="danger-t" data-action="report" data-type="user" data-id="${esc(other.id)}" data-label="@${esc(other.username)}">${icon("info")}Report</button></div>`);
  };
  App.actions["car-toggle"] = (el) => { const box = $(`[data-carbox="${el.dataset.car}"]`, el.parentNode); if (box) box.hidden = !box.hidden; };
  /** Restrict is device-only: it mutes that chat's alerts here. The other person is not blocked. */
  App.actions.restrict = (el) => {
    const name = el.dataset.user, list = read("loka_restrict", []), on = !list.includes(name);
    write("loka_restrict", on ? list.concat(name) : list.filter((x) => x !== name));
    try { on ? localStorage.setItem("loka_mute:" + el.dataset.id, "1") : localStorage.removeItem("loka_mute:" + el.dataset.id); } catch (e) { /* ignore */ }
    el.lastChild.textContent = on ? "Unrestrict" : "Restrict";
    toast(on ? "Restricted on this device: alerts from this chat are muted" : "Restriction removed");
  };

  // ============================================================ note viewer sheets
  const eq = '<span class="eq"><i></i><i></i><i></i></span>';
  App.actions["note-view"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const n = (App.cacheGet("notes") || []).find((x) => x.user.id === el.dataset.id); if (!n) return;
    const mine = n.user.id === S.user.id, t = App.safeTrack(n.track), bg = App.noteBg ? App.noteBg(n.color) : "";
    const paintBg = bg ? ` style="background:${esc(bg)}"` : "";
    const song = t ? `${esc(t.title)}${t.artist ? " · " + esc(t.artist) : ""}` : "";
    const likers = (n.likers || []).map((u) => `<div class="user-row"><span class="liker">${avatar(u, "m")}<i>❤️</i></span><div class="grow"><b>${esc(u.display_name)}</b></div>
      <button type="button" class="icon-btn" data-action="dm" data-user="${esc(u.username)}" aria-label="Reply">${icon("send")}</button></div>`).join("");
    const body = mine
      ? `${avatar(n.user, "xl")}${t ? `<div class="s-song">${eq}<span class="ellipsis">${song}</span></div>` : ""}
        ${n.text ? `<div class="s-text"${paintBg}>${esc(n.text)}</div>` : ""}
        <div class="muted small">Shared with friends · ${App.timeAgo(n.created_at)}</div>
        <div class="s-likers">${likers}</div>
        <button type="button" class="s-primary" data-action="note-new">Leave a new note</button>
        <button type="button" class="s-delete" data-action="note-del">Delete note</button>`
      : `<div class="muted small">@${esc(n.user.username)} · ${App.timeAgo(n.created_at)}</div>
        <div class="s-head">${avatar(n.user, "l")}${t ? `<div class="s-pill"${paintBg}><span class="s-disc">${icon("music")}</span><span class="ellipsis">${song}</span></div>` : ""}</div>
        ${n.text ? `<div class="s-big"${!t ? paintBg : ""}>${esc(n.text)}</div>` : ""}
        <form class="s-reply" data-form="note-reply" data-user="${esc(n.user.username)}"><input name="text" maxlength="500" placeholder="Reply to @${esc(n.user.username)}" autocomplete="off" required>
          ${["🔥", "😢", "🎧"].map((e) => `<button type="button" data-action="note-emoji" data-e="${e}" data-user="${esc(n.user.username)}">${e}</button>`).join("")}
          <button type="button" class="s-heart ${n.liked ? "on" : ""}" data-action="note-heart" data-id="${esc(n.user.id)}" aria-label="Like" aria-pressed="${!!n.liked}">❤️</button></form>`;
    modal(`<div class="sheet-body">${body}</div>`, { cls: "sheet11", noFocus: true, onClose: () => App.stopClip() });
    if (t) App.playClip(t);
  };
  App.actions["note-emoji"] = (el) => App.busy(el, () => App.forms["note-reply"]({ dataset: { user: el.dataset.user } }, { text: el.dataset.e }));
  App.actions["note-heart"] = async (el) => {
    const n = (App.cacheGet("notes") || []).find((x) => x.user.id === el.dataset.id); if (!n) return;
    const like = !n.liked, set = (v) => { n.liked = v; el.classList.toggle("on", v); el.setAttribute("aria-pressed", String(v)); };
    set(like);
    try { await api.post("/notes/like", { username: n.user.username, like }); }
    catch (e) { set(!like); fail(e, "Couldn't like this note"); }
  };

  // ============================================================ profile header
  const hlKey = () => "loka_highlights:" + S.user.id;
  App.paintProfileHead = (box) => {
    const u = S.user, notes = App.cacheGet("notes");
    if (!notes) App.loadNotes().then(() => { if (App.cacheGet("notes")) App.paintProfileHead(box); }).catch(() => {});
    const note = (notes || []).find((n) => n.user.id === u.id), t = note && App.safeTrack(note.track);
    const stat = (v, l) => `<div><b>${App.num(v)}</b><span>${l}</span></div>`;
    const hl = read(hlKey(), []);
    box.innerHTML = `<div class="p11">
      <div class="p11-row"><div class="p11-av">
          <button type="button" class="p11-note" ${note ? `data-action="note-view" data-id="${esc(u.id)}"` : 'data-action="note-menu"'}>${esc(note ? note.text || (t && t.title) || "♪" : "Note...")}</button>
          ${avatar(u, "xl")}<button type="button" class="p11-plus" data-action="add-story" aria-label="Add story">+</button></div>
        <div class="grow"><b>${esc(u.display_name)}</b><div class="p11-stats">${stat(u.posts, "Posts")}${stat(u.followers, "Followers")}${stat(u.following, "Following")}</div></div></div>
      ${u.bio ? `<p class="p11-bio">${esc(u.bio)}</p>` : ""}
      <div class="p11-pills"><span>@${esc(u.username)}</span>${t ? `<button type="button" data-action="note-view" data-id="${esc(u.id)}">▷ <span class="ellipsis">${esc(t.title)}</span></button>` : ""}</div>
      <div class="p11-acts"><button class="btn sm" data-action="edit-profile">Edit profile</button><button class="btn sm" data-action="share-profile">Share profile</button>
        <button class="btn sm icon" data-action="discover" aria-label="Discover people">${icon("add")}${icon("user")}</button></div>
      <div class="p11-hl hscroll" data-noswipe><label><span class="ring">+</span>New<input type="file" accept="image/*" hidden data-hlfile></label>
        ${hl.map((h, i) => `<button type="button" data-action="hl-open" data-i="${i}"><span class="ring"><img src="${esc(h.img)}" alt=""></span><span class="ellipsis">${esc(h.title)}</span></button>`).join("")}</div></div>`;
  };
  App.actions.discover = () => App.go("/search");
  // Highlights are saved on this device only (there is no server table for them yet).
  document.addEventListener("change", (e) => {
    if (!e.target.matches || !e.target.matches("[data-hlfile]") || !e.target.files[0]) return;
    const url = URL.createObjectURL(e.target.files[0]), img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"), side = Math.min(img.width, img.height); c.width = c.height = 240;
      c.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 240, 240);
      URL.revokeObjectURL(url);
      const title = (window.prompt("Highlight name", "Highlights") || "").trim().slice(0, 15); if (!title) return;
      write(hlKey(), read(hlKey(), []).concat({ title, img: c.toDataURL("image/jpeg", 0.8) }).slice(-12));
      App.refreshYou();
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  });
  App.actions["hl-open"] = (el) => {
    const i = Number(el.dataset.i), h = read(hlKey(), [])[i]; if (!h) return;
    const m = modal(`<h3>${esc(h.title)}</h3><img src="${esc(h.img)}" alt="" style="width:100%;border-radius:12px"><div class="modal-actions"><button class="btn danger" data-del>Remove</button></div>`);
    $("[data-del]", m.el).addEventListener("click", () => { write(hlKey(), read(hlKey(), []).filter((_, k) => k !== i)); m.close(); App.refreshYou(); });
  };

  // ============================================================ Settings and activity
  App.paintSettings11 = (box) => {
    const u = S.user;
    const row = (act, ic, label, value) => `<button class="set-row" data-action="${act || "s11-soon"}">${icon(ic)}<span class="grow">${label}</span>
      <small class="muted">${act ? value || "" : "Soon"}</small>${icon("arrow-right", "chev")}</button>`;
    const sec = (title, rows) => `<div class="s11-sec"><div class="set-sec">${title}</div>${rows}</div>`;
    box.innerHTML = `<div class="s11-top"><button class="icon-btn" data-action="settings-back" aria-label="Back">${icon("back")}</button><h3>Settings and activity</h3></div>
      ${sec("Who can see your content", row("open-privacy", "lock", "Account privacy", u.account_privacy === "private" ? "Private" : "Public") + row("", "star", "Close Friends") + row("open-privacy", "close", "Blocked") + row("", "eye", "Story, live and location"))}
      ${sec("How others can interact with you", row("open-privacy", "send", "Messages and story replies") + row("", "hash", "Tags and mentions") + row("open-privacy", "comment", "Comments") + row("", "share", "Sharing")
        + row("s11-restricted", "shield", "Restricted", String(read("loka_restrict", []).length)) + row("", "edit", "Hidden Words") + row("share-profile", "add", "Follow and invite friends"))}
      ${sec("What you see", row("", "star", "Favorites") + row("", "mute", "Muted accounts") + row("", "play", "Content preferences") + row("", "heart", "Like and share counts"))}
      ${sec("Your activity", row("more-history", "clock", "History") + row("more-saved", "bookmark", "Saved") + row("more-liked", "heart", "Liked videos"))}
      ${sec("Your app and media", row("", "key", "Device permissions") + row("", "download", "Archiving and downloading") + row("", "user", "Accessibility") + row("", "translate", "Language and translations") + row("", "volume", "Data usage and media quality"))}
      ${sec("Security &amp; Account", row("open-security", "shield", "Security &amp; 2FA Authenticator Vault") + row("", "user", "Account Status") + row("open-privacy", "lock", "Privacy Center") + row("s11-about", "info", "About"))}
      ${sec("Login", `<button class="set-row s11-add" data-action="acct-add">Add account</button><button class="set-row s11-out" data-action="logout">Log out</button>`)}`;
  };
  App.actions["s11-soon"] = () => toast("This setting isn't available yet");
  App.actions["s11-about"] = () => modal('<h3>About</h3><p class="muted">LokaChat v11</p>');
  App.actions["s11-restricted"] = () => {
    const list = read("loka_restrict", []);
    modal(`<h3>Restricted</h3><p class="muted small">Saved on this device. Restricting mutes a chat's alerts; remove it from that chat's Options.</p>
      ${list.map((n) => `<div class="user-row" data-action="open-profile" data-user="${esc(n)}">@${esc(n)}</div>`).join("") || '<p class="muted small">No restricted accounts.</p>'}`);
  };
})();
