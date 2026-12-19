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
  const BUBBLES = [["aurora", "Aurora Sky", "#1E2D45"], ["dual", "Dual Sky-Coral", "linear-gradient(135deg,#38BDF8,#FF3B6B)"], ["mono", "Monochrome", "#FFFFFF"], ["amber", "Sunset", "linear-gradient(135deg,#F59E0B,#EF4444)"], ["mint", "Emerald", "#10B981"], ["violet", "Violet", "#A855F7"], ["rose", "Crimson", "#F43F5E"], ["teal", "Teal", "linear-gradient(135deg,#0F766E,#0EA5E9)"]];
  const WALLS = [["aurora", "Aurora Sky (Default)"], ["black", "Pitch Black"], ["olive", "Olive Gold"], ["nebula", "Midnight Nebula"], ["sunset", "Sunset Dusk"], ["grid", "Cyber Grid"]];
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

  // chat-info is owned by v25.js + v27_orbs.js; note-view is owned by v23.js.
  App.actions["car-toggle"] = (el) => { const box = $(`[data-carbox="${el.dataset.car}"]`, el.parentNode); if (box) box.hidden = !box.hidden; };
  /** Restrict is device-only: it mutes that chat's alerts here. The other person is not blocked. */
  App.actions.restrict = (el) => {
    const name = el.dataset.user, list = read("loka_restrict", []), on = !list.includes(name);
    write("loka_restrict", on ? list.concat(name) : list.filter((x) => x !== name));
    try { on ? localStorage.setItem("loka_mute:" + el.dataset.id, "1") : localStorage.removeItem("loka_mute:" + el.dataset.id); } catch (e) { /* ignore */ }
    el.lastChild.textContent = on ? "Unrestrict" : "Restrict";
    toast(on ? "Restricted on this device: alerts from this chat are muted" : "Restriction removed");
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
    box.innerHTML = `<div class="s11-top"><button class="icon-btn" data-action="settings-back" aria-label="Back">${icon("back")}</button><h3>Advanced settings</h3></div>
      ${sec("Privacy &amp; Safety", row("open-privacy", "lock", "Account privacy", u.account_privacy === "private" ? "Private" : "Public")
        + row("s11-restricted", "shield", "Restricted", String(read("loka_restrict", []).length))
        + row("share-profile", "add", "Follow and invite friends"))}
      ${sec("Your activity", row("more-history", "clock", "History") + row("more-saved", "bookmark", "Saved") + row("more-liked", "heart", "Liked videos"))}
      ${sec("Security &amp; Account", row("open-security", "shield", "Security &amp; 2FA Authenticator Vault") + row("s11-about", "info", "About"))}
      ${sec("Login", `<button class="set-row s11-add" data-action="acct-add">Add account</button><button class="set-row s11-out" data-action="logout">Log out</button>`)}`;
  };
  App.actions["s11-soon"] = () => toast("This setting isn't available yet");
  App.actions["s11-about"] = () => modal('<h3>About</h3><p class="muted">Aurora v11</p>');
  App.actions["s11-restricted"] = () => {
    const list = read("loka_restrict", []);
    modal(`<h3>Restricted</h3><p class="muted small">Saved on this device. Restricting mutes a chat's alerts; remove it from that chat's Options.</p>
      ${list.map((n) => `<div class="user-row" data-action="open-profile" data-user="${esc(n)}">@${esc(n)}</div>`).join("") || '<p class="muted small">No restricted accounts.</p>'}`);
  };
})();
