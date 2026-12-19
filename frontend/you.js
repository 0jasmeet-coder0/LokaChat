/* =====================================================================
   LokaChat - you.js   (v4)  Privacy-first Instagram + YouTube profile
   Avatar, name, @username, bio, counts (NO email/phone anywhere), Edit profile,
   Watch History carousel, Posts / Reels / Saved grids, and a "Security & 2FA"
   modal (account 2FA, local authenticator vault). Log out.
   ===================================================================== */
(function () {
  "use strict";
  const { S, $, $$, esc, icon, avatar, toast, fail, modal } = App;
  const api = window.LokaApi, C = window.LokaCrypto;

  const hasV18 = () => !!(App._v18 || (App.routes.you && App.routes.you._v18));

  // Classic/fallback you helpers preserved while v18.js owns App.routes.you & v32_screens.js owns App.routes.settings.
  App.refreshYou = () => { if (!hasV18() && S.route === "you") { paintSettings(); } };
  App.paintYouAudios = () => {};

  // ============================================================ profile editing
  // ---------- sidebar: Settings + More ----------
  // v7: Settings is now a full page (Settings & Activity); classic settings kept on /settings-classic.
  App.actions["open-settings"] = () => { App.closeMenus(); App.go("/settings"); };
  App.actions["settings-back"] = () => { if (history.length > 1) history.back(); else App.go("/you"); };
  App.actions["more-liked"] = () => goYou("tabs", "liked");
  App.routes["settings-classic"] = {
    mount(pane) { pane.innerHTML = '<div class="page settings-page" id="set-page"></div>'; },
    show() { paintSettings(); },
  };
  function paintSettings() {
    const box = $("#set-page"); if (!box) return;
    if (App.paintSettings11) return App.paintSettings11(box);     // v11.js
    const u = S.user, on = (u.totp_enabled ? "On" : "Off");
    const row = (act, ic, label, sub, dataset) => `<button class="set-row" data-action="${act}"${dataset || ""}>${icon(ic)}<span class="grow"><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span><svg class="ic chev" style="width:16px;height:16px"><use href="#i-arrow-right"/></svg></button>`;
    const sec = (t) => `<div class="set-sec">${esc(t)}</div>`;
    box.innerHTML = `<div class="page-head row"><button class="icon-btn" data-action="settings-back" aria-label="Back">${icon("back")}</button><h3 class="grow" style="margin:0">Settings &amp; Activity</h3></div>
      <div class="set-hero">${avatar(u, "xl")}<div class="grow"><b>${esc(u.display_name)}</b><span>@${esc(u.username)}</span></div></div>
      <div class="set-stat"><div><b>${App.num(u.posts)}</b><span>Posts</span></div><div><b>${App.num(u.followers)}</b><span>Followers</span></div><div><b>${App.num(u.following)}</b><span>Following</span></div></div>
      ${sec("Account")}
      <div class="set-list">${row("open-switcher", "user", "Switch account", "@" + u.username + " \u00b7 " + (u.auth_provider === "google" ? "Google" : "Password"))}
        ${row("edit-profile", "edit", "Edit profile", "Name, bio and photo")}
        ${row("open-privacy", "lock", "Privacy", "Visibility and encryption")}</div>
      ${sec("Activity")}
      <div class="set-list">${row("more-history", "clock", "History", "Reels and videos you watched")}
        ${row("more-saved", "bookmark", "Saved", "Posts you saved")}
        ${row("more-liked", "heart", "Liked videos", "Videos you liked")}</div>
      ${sec("Security")}
      <div class="set-list">${row("open-security", "shield", "Security & 2FA", "Two-factor is " + on)}
        ${row("more-vault", "key", "Authenticator vault", "Local encrypted codes")}</div>
      ${sec("App")}
      <div class="set-list">${row("toggle-pin", "pin", "Pin / collapse sidebar", "Desktop layout")}</div>
      <button class="btn danger block" style="margin-top:18px" data-action="logout">${icon("logout")}Log out</button>
      <p class="muted small center" style="margin:18px 0 6px">Aurora v8</p>`;
  }
  // ============================================================ v8: privacy, blocking, safety
  const seg = (field, value, opts) => `<div class="seg set-field" data-field="${field}">${opts.map(([v, l]) => `<button type="button" class="seg-b ${v === value ? "on" : ""}" data-action="privacy-set" data-field="${esc(field)}" data-value="${esc(v)}">${esc(l)}</button>`).join("")}</div>`;
  App.actions["open-privacy"] = () => {
    App.closeMenus();
    const u = S.user;
    modal(`<h3>Privacy &amp; safety</h3>
      <div class="set-sec">Account</div>
      <div class="field"><label>Who can see your posts</label>${seg("account_privacy", u.account_privacy || "public", [["public", "Public"], ["private", "Private"]])}
        <small class="muted">Private accounts approve followers first, and only followers see their posts.</small></div>
      <div class="field"><label>Who can message you</label>${seg("who_can_message", u.who_can_message || "everyone", [["everyone", "Everyone"], ["followers", "Followers"], ["nobody", "No one"]])}</div>
      <div class="field"><label>Who can comment on your posts</label>${seg("who_can_comment", u.who_can_comment || "everyone", [["everyone", "Everyone"], ["followers", "Followers"], ["nobody", "No one"]])}</div>
      <p class="muted small">Your email and phone number are never shown on your profile. Direct and group chats are encrypted. While cross-device sync is on, Aurora's server is able to open your key backup. Channels are public broadcasts.</p>
      <div class="set-sec">Blocked accounts</div>
      <div id="pv-blocks"><div class="spinner"></div></div>
      <div class="modal-actions"><button class="btn" data-action="close-modal">Done</button></div>`, { cls: "wide", noFocus: true });
    loadBlocks();
  };
  App.actions["privacy-set"] = async (el) => {
    const field = el.dataset.field, value = el.dataset.value, prev = S.user[field];
    if (prev === value) return;
    el.closest(".set-field").querySelectorAll(".seg-b").forEach((b) => b.classList.toggle("on", b === el));
    S.user[field] = value;
    try { const u = await api.patch("/users/me", { [field]: value }); S.user = { ...S.user, ...u }; }
    catch (e) { S.user[field] = prev; el.closest(".set-field").querySelectorAll(".seg-b").forEach((b) => b.classList.toggle("on", b.dataset.value === prev)); fail(e, "Couldn't save"); }
  };
  async function loadBlocks() {
    const box = $("#pv-blocks"); if (!box) return;
    try {
      const { users } = await api.get("/blocks");
      box.innerHTML = users.length ? `<div class="list-card">${users.map((p) => `<div class="user-row">${avatar(p, "s")}<div class="grow"><b>${esc(p.display_name)}</b><div class="muted small">@${esc(p.username)}</div></div>
        <button class="btn sm" data-action="unblock" data-user="${esc(p.username)}">Unblock</button></div>`).join("")}</div>`
        : `<p class="muted small">You haven't blocked anyone.</p>`;
    } catch (e) { box.innerHTML = `<p class="muted small">${esc(App.errText(e))}</p>`; }
  }
  App.actions["unblock"] = async (el) => {
    await App.busy(el, async () => { await api.post("/users/block", { username: el.dataset.user, block: false }); toast("Unblocked @" + el.dataset.user); loadBlocks(); });
  };
  const goYou = (scroll, tab) => {
    App.closeMenus();
    if (hasV18()) { App.go(scroll === "hist" ? "/history" : tab === "saved" ? "/saved" : "/you"); return; }
    if (tab) S.youTab = tab; S.scrollTo = scroll;
    if (S.route === "you") { if (tab) paintGrid(); const t = $(scroll === "hist" ? "#you-hist" : "#you-tabs"); S.scrollTo = null; if (t) t.scrollIntoView({ block: "start" }); } else location.hash = "#/you";
  };
  App.actions["more-history"] = () => goYou("hist");
  App.actions["more-vault"] = () => { App.closeMenus(); App.openSecurity("vault"); };

  // v8: Me page action row - Share profile (native share, clipboard fallback) and + add contact (starts a new chat).
  App.actions["share-profile"] = async () => {
    const u = S.user;
    const url = location.origin + location.pathname;
    const text = "@" + u.username + " on Aurora";
    const copy = async () => { try { await navigator.clipboard.writeText(url); toast("Profile link copied"); } catch (e) { toast("Couldn't copy the link", "err"); } };
    try { if (navigator.share) await navigator.share({ title: "Aurora", text, url }); else await copy(); }
    catch (e) { if (!e || e.name !== "AbortError") await copy(); }
  };
  App.actions["add-contact"] = () => { App.closeMenus(); if (App.actions["new-chat"]) App.actions["new-chat"](); };

  // ============================================================ Security & 2FA modal
  let vault = null; // { key, salt, data:{entries:[]} } while unlocked (memory only)
  let secTab = "2fa", vaultTimer = 0;
  const vaultKey = () => "loka_vault_" + S.user.id;
  const readBlob = () => { try { return JSON.parse(localStorage.getItem(vaultKey()) || "null"); } catch (e) { return null; } };
  const saveVault = async () => localStorage.setItem(vaultKey(), JSON.stringify(await C.sealJson(vault.key, vault.salt, vault.data)));
  App.lockVault = () => { vault = null; clearInterval(vaultTimer); };

  App.actions["open-security"] = (el, ev, tab) => {
    secTab = tab || "2fa";
    modal(`<h3>Security & 2FA</h3><div class="tabs hscroll" id="sec-tabs">${[["2fa", "Two-factor"], ["vault", "Authenticator vault"]].map(([k, l]) => `<button data-action="sec-tab" data-tab="${k}">${l}</button>`).join("")}</div>
      <div id="sec-body"></div>`, { cls: "wide", noFocus: true, onClose: () => clearInterval(vaultTimer) });
    renderSec();
  };
  App.openSecurity = (tab) => App.actions["open-security"](null, null, tab);
  App.actions["sec-tab"] = (el) => { secTab = el.dataset.tab; clearInterval(vaultTimer); renderSec(); };
  function renderSec() {
    $$("#sec-tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === secTab));
    const body = $("#sec-body"); if (!body) return;
    if (secTab === "2fa") renderTwoFactor(body); else renderVault(body);
  }

  // ---------- account 2FA (server-backed) ----------
  function renderTwoFactor(body) {
    const u = S.user;
    body.innerHTML = `<div class="card section"><div class="row"><span class="acc">${icon("shield")}</span><h3 class="grow" style="margin:0">Two-factor authentication</h3>
      <b class="${u.totp_enabled ? "acc" : "muted"}">${u.totp_enabled ? "On" : "Off"}</b></div>
      <p class="muted">${u.totp_enabled ? "Sign-in asks for a 6-digit code from your authenticator app." : "Sign-in currently sends a 6-digit code to your email or phone. Turn on 2FA to use an authenticator app (RFC 6238) instead."}</p>
      ${u.totp_enabled ? `<button class="btn danger" data-action="2fa-disable">Turn off 2FA</button>` : `<button class="btn primary" data-action="2fa-setup">Set up authenticator 2FA</button>`}</div>`;
  }
  App.actions["2fa-setup"] = async (el) => {
    await App.busy(el, async () => {
      const r = await api.post("/auth/2fa/setup", {});
      const grouped = r.secret.replace(/(.{4})/g, "$1 ").trim();
      modal(`<h3>Set up authenticator</h3><p class="muted small">Add this key to Google Authenticator, Authy, 1Password or the vault here, then enter the 6-digit code it shows.</p>
        <div class="secret-box">${esc(grouped)}</div>
        <div class="row wrap" style="margin:10px 0"><button class="btn sm" data-action="copy" data-text="${esc(r.secret)}">${icon("copy")}Copy key</button>
        <button class="btn sm" data-action="copy" data-text="${esc(r.otpauth_uri)}">Copy otpauth link</button>
        <button class="btn sm" data-action="2fa-to-vault" data-uri="${esc(r.otpauth_uri)}">Add to my vault</button></div>
        <form data-form="2fa-verify"><div class="field"><label>6-digit code</label><input class="otp-input" name="code" inputmode="numeric" pattern="\\d{6}" maxlength="6" required autocomplete="one-time-code"></div>
        <div class="modal-actions"><button class="btn primary" type="submit">Turn on 2FA</button></div></form>`, { cls: "stack2" });
    });
  };
  App.forms["2fa-verify"] = async (form, data) => {
    await api.post("/auth/2fa/verify", { code: data.code });
    S.user.totp_enabled = true;
    form.closest(".modal-back").remove(); toast("Two-factor authentication is on");
    const sb = $("#sec-body"); if (sb && secTab === "2fa") renderTwoFactor(sb);
  };
  App.actions["2fa-disable"] = () => modal(`<h3>Turn off 2FA</h3><form data-form="2fa-disable">
    <div class="field"><label>Password</label><input type="password" name="password" required autocomplete="current-password"></div>
    <div class="field"><label>Authenticator code</label><input class="otp-input" name="code" inputmode="numeric" maxlength="6" pattern="\\d{6}" required></div>
    <div class="modal-actions"><button class="btn danger" type="submit">Turn off</button></div></form>`, { cls: "stack2" });
  App.forms["2fa-disable"] = async (form, data) => {
    await api.post("/auth/2fa/disable", { password: data.password, code: data.code });
    S.user.totp_enabled = false;
    form.closest(".modal-back").remove(); toast("2FA turned off");
    const sb = $("#sec-body"); if (sb && secTab === "2fa") renderTwoFactor(sb);
  };
  App.actions.copy = async (el) => {
    try { await navigator.clipboard.writeText(el.dataset.text); toast("Copied"); } catch (e) { toast("Couldn't copy - select the text instead", "err"); }
  };
  App.actions["2fa-to-vault"] = async (el) => {
    if (!vault) { toast("Open the Authenticator vault tab and unlock it first", "err"); return; }
    await addEntry(C.parseOtpauth(el.dataset.uri), "Aurora " + S.user.username);
    toast("Added to your vault");
  };

  // ---------- local authenticator vault ----------
  function renderVault(body) {
    const blob = readBlob();
    if (!vault) {
      body.innerHTML = `<div class="card section" style="max-width:460px"><div class="row"><span class="acc">${icon("key")}</span><h3 style="margin:0">${blob ? "Unlock vault" : "Create your vault"}</h3></div>
        <p class="muted small">${blob ? "Enter your vault passphrase." : "A private place for authenticator codes. Entries are encrypted with a passphrase you choose and stored only in this browser. If you forget it, the vault can't be recovered."}</p>
        <form data-form="vault-${blob ? "unlock" : "create"}" style="display:grid;gap:12px">
        <div class="field"><label>Passphrase</label><input type="password" name="pass" minlength="8" required autocomplete="off"></div>
        ${blob ? "" : '<div class="field"><label>Repeat passphrase</label><input type="password" name="pass2" minlength="8" required autocomplete="off"></div>'}
        <button class="btn primary" type="submit">${blob ? "Unlock" : "Create vault"}</button></form></div>`;
      return;
    }
    const es = vault.data.entries;
    body.innerHTML = `<div class="page-head"><div class="muted">${es.length} account${es.length === 1 ? "" : "s"} · codes refresh every 30 s</div>
      <div class="row"><button class="btn sm primary" data-action="vault-add">+ Add account</button><button class="btn sm" data-action="vault-lock">Lock</button></div></div>
      ${es.length ? `<div class="card section list-card" style="padding:4px 18px">${es.map((e) => `<div class="vault-item" data-eid="${esc(e.id)}">
        <div class="grow"><b>${esc(e.name)}</b><div class="muted small">${esc(e.account || "")}</div><div class="vault-code" data-action="copy-code" data-eid="${esc(e.id)}" title="Click to copy">------</div></div>
        <svg class="countdown" viewBox="0 0 36 36"><circle class="bg" cx="18" cy="18" r="15"/><circle class="fg" cx="18" cy="18" r="15" stroke-dasharray="94.25" stroke-dashoffset="0"/></svg>
        <button class="icon-btn" data-action="vault-del" data-eid="${esc(e.id)}" aria-label="Remove">${icon("trash")}</button></div>`).join("")}</div>`
      : App.emptyBox("key", "No accounts yet", "Add a secret key or an otpauth:// link from any service that offers authenticator 2FA.", `<button class="btn primary" data-action="vault-add">+ Add account</button>`)}`;
    const codes = {};
    const tick = async () => {
      for (const e of es) {
        const row = $(`.vault-item[data-eid="${e.id}"]`, body);
        if (!row) continue;
        try {
          const code = await C.totp(e.secret, { digits: e.digits, period: e.period });
          codes[e.id] = code;
          $(".vault-code", row).textContent = code.length === 6 ? code.slice(0, 3) + " " + code.slice(3) : code;
        } catch (err) { $(".vault-code", row).textContent = "invalid"; }
        const left = e.period - (Math.floor(Date.now() / 1000) % e.period);
        $(".fg", row).style.strokeDashoffset = String(94.25 * (1 - left / e.period));
      }
      body.dataset.codes = JSON.stringify(codes);
    };
    tick();
    clearInterval(vaultTimer);
    vaultTimer = setInterval(() => { if (!document.body.contains(body)) clearInterval(vaultTimer); else tick(); }, 1000);
  }
  async function addEntry(p, fallbackName) {
    vault.data.entries.push({ id: crypto.randomUUID(), name: p.issuer || fallbackName || p.account || "Account", account: p.issuer ? p.account : "", secret: p.secret, digits: p.digits, period: p.period });
    await saveVault();
    if ($("#sec-body") && secTab === "vault") renderVault($("#sec-body"));
  }
  App.forms["vault-create"] = async (form, data) => {
    if (data.pass !== data.pass2) throw new Error("Passphrases don't match");
    const v = await C.vaultCreate(data.pass, { entries: [] });
    vault = { key: v.key, salt: v.salt, data: { entries: [] } };
    localStorage.setItem(vaultKey(), JSON.stringify(v.blob));
    renderVault($("#sec-body"));
  };
  App.forms["vault-unlock"] = async (form, data) => {
    try {
      const o = await C.vaultOpen(data.pass, readBlob());
      vault = { key: o.key, salt: o.salt, data: { entries: Array.isArray(o.data.entries) ? o.data.entries : [] } };
    } catch (e) { throw new Error("Wrong passphrase"); }
    renderVault($("#sec-body"));
  };
  App.actions["vault-lock"] = () => { vault = null; clearInterval(vaultTimer); renderVault($("#sec-body")); };
  App.actions["vault-add"] = () => modal(`<h3>Add account</h3><form data-form="vault-add">
    <div class="field"><label>Name</label><input name="name" placeholder="e.g. GitHub" maxlength="40"></div>
    <div class="field"><label>Secret key or otpauth:// link</label><input name="secret" required autocomplete="off" spellcheck="false" placeholder="JBSWY3DPEHPK3PXP"></div>
    <div class="modal-actions"><button class="btn primary" type="submit">Add</button></div></form>`, { cls: "stack2" });
  App.forms["vault-add"] = async (form, data) => {
    let p;
    try { p = C.parseOtpauth(data.secret); await C.totp(p.secret); } catch (e) { throw new Error("That doesn't look like a valid secret key"); }
    if (data.name.trim()) p.issuer = data.name.trim();
    await addEntry(p, "Account");
    form.closest(".modal-back").remove(); toast("Account added");
  };
  App.actions["vault-del"] = async (el) => {
    const e = vault.data.entries.find((x) => x.id === el.dataset.eid);
    if (!e || !(await App.confirm("Remove " + e.name + "?", "Make sure you can still sign in to that service without this code.", "Remove", true))) return;
    vault.data.entries = vault.data.entries.filter((x) => x.id !== e.id);
    await saveVault(); renderVault($("#sec-body"));
  };
  App.actions["copy-code"] = async (el) => {
    const c = JSON.parse($("#sec-body").dataset.codes || "{}")[el.dataset.eid];
    if (!c) return;
    try { await navigator.clipboard.writeText(c); toast("Code copied"); } catch (e) { toast("Couldn't copy", "err"); }
  };
})();
