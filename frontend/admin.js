/* Private admin dashboard and presence heartbeat. Loaded after the app's route modules. */
(function () {
  "use strict";
  const { S, $, $$, esc, icon, toast } = App;
  const api = window.LokaApi;
  let heartbeat = null, refreshTimer = null, lastPing = 0, offset = 0, search = "", loading = false, searchAc = null;
  let tab = "users", vstatus = "pending", users = [], total = 0, summary = {}, verifs = null, pendingCount = 0;

  async function ping() {
    if (!S.user || document.visibilityState === "hidden" || Date.now() - lastPing < 45000) return;
    lastPing = Date.now();
    try { await api.post("/users/presence", {}); } catch (e) { /* Presence must not interrupt app use. */ }
  }
  function onVisibility() { if (document.visibilityState === "visible") { lastPing = 0; ping(); } }
  App.presence = {
    start() {
      this.stop(); ping(); heartbeat = setInterval(ping, 60000);
      document.addEventListener("visibilitychange", onVisibility);
    },
    stop() {
      if (heartbeat) clearInterval(heartbeat);
      heartbeat = null; lastPing = 0;
      document.removeEventListener("visibilitychange", onVisibility);
    },
  };

  App.routes.admin = {
    mount(pane) { pane.innerHTML = '<main class="admin-page" id="admin-page"></main>'; },
    async show() {
      const box = $("#admin-page"); if (!box) return;
      if (!S.user || !S.user.is_admin) {
        box.innerHTML = denied("This page is restricted to authorized administrators.");
        return;
      }
      await load();
      if (refreshTimer) clearInterval(refreshTimer);
      refreshTimer = setInterval(() => {
        if (document.visibilityState === "visible" && S.route === "admin") { if (tab === "reqs") loadVerifs(); else load(); }
      }, 60000);
    },
    hide() { if (refreshTimer) clearInterval(refreshTimer); refreshTimer = null; },
  };
  App.actions["admin-back"] = () => App.go("/you");
  App.actions["admin-refresh"] = () => { offset = 0; if (tab === "reqs") loadVerifs(); else load(true); };
  App.actions["admin-prev"] = () => { offset = Math.max(0, offset - 50); load(); };
  App.actions["admin-next"] = (el) => { offset += Number(el.dataset.step || 50); load(); };
  App.actions["admin-tab"] = (el) => { tab = el.dataset.k; if (tab === "reqs") loadVerifs(); else load(); };
  App.actions["admin-vtab"] = (el) => { vstatus = el.dataset.k; loadVerifs(); };
  App.forms["admin-search"] = async (_form, data) => { search = String(data.q || "").trim().slice(0, 40); offset = 0; await load(); };
  const debAdminSearch = App.debounce((val) => {
    search = String(val || "").trim().slice(0, 40);
    offset = 0;
    load();
  }, 300);
  document.addEventListener("input", (e) => {
    const inp = e.target && e.target.closest && e.target.closest('[data-form="admin-search"] input[name="q"]');
    if (inp) debAdminSearch(inp.value);
  });

  App.actions["admin-verify"] = async (el) => {
    if (!el || el.disabled) return;
    const want = el.dataset.want === "1";
    el.disabled = true;
    try {
      await api.post(`/admin/users/${encodeURIComponent(el.dataset.uid)}/verify`, { is_verified: want });
      toast(want ? "Blue tick granted" : "Blue tick removed");
      await load();
    } catch (e) { el.disabled = false; App.fail(e); }
  };
  App.actions["admin-vdecide"] = async (el) => {
    if (!el || el.disabled) return;
    const act = el.dataset.act;
    el.disabled = true;
    try {
      await api.post(`/admin/verifications/${encodeURIComponent(el.dataset.id)}/decide`, { action: act });
      toast(act === "approve" ? "Blue tick granted" : "Request rejected");
      await loadVerifs();
    } catch (e) { el.disabled = false; App.fail(e); }
  };

  function denied(msg, retry) {
    return `<div class="admin-denied"><h2>${retry ? "Dashboard unavailable" : "Admin access required"}</h2><p class="muted">${esc(msg)}</p><button class="btn" data-action="${retry ? "admin-refresh" : "admin-back"}">${retry ? "Retry" : "Back to app"}</button></div>`;
  }
  function headerHtml() {
    return `<header class="admin-head"><button class="icon-btn" data-action="admin-back" aria-label="Back">${icon("back")}</button><div class="grow"><h1>Admin dashboard</h1><p class="admin-sub">Accounts, verification and recent activity</p></div><button class="icon-btn" data-action="admin-refresh" aria-label="Refresh">↻</button></header>
      <section class="admin-stats" aria-label="Account summary"><article class="admin-stat"><b>${Number(summary.registered || 0).toLocaleString()}</b><span>Registered users</span></article><article class="admin-stat"><b>${Number(summary.verified || 0).toLocaleString()}</b><span>Verified accounts</span></article><article class="admin-stat"><b>${Number(summary.online || 0).toLocaleString()}</b><span>Online now</span></article></section>
      <nav class="admin-tabs" aria-label="Admin sections"><button type="button" class="admin-tab ${tab === "users" ? "on" : ""}" data-action="admin-tab" data-k="users">Users</button><button type="button" class="admin-tab ${tab === "reqs" ? "on" : ""}" data-action="admin-tab" data-k="reqs">Blue Tick Requests${pendingCount > 0 ? ` <span class="admin-tab-n">${pendingCount}</span>` : ""}</button></nav>`;
  }
  function usersBody() {
    return `<form class="admin-tools" data-form="admin-search"><input name="q" maxlength="40" value="${esc(search)}" placeholder="Search by username to grant or revoke the blue tick" aria-label="Search users"><button class="btn" type="submit">Search</button></form>
      <div class="admin-users">${users.map(userCard).join("") || '<div class="empty"><h3>No users found</h3></div>'}</div>
      <nav class="admin-pager"><button class="btn" data-action="admin-prev" ${offset <= 0 ? "disabled" : ""}>Previous</button><span class="muted small">${total ? offset + 1 : 0}–${Math.min(offset + 50, total)} of ${Number(total).toLocaleString()}</span><button class="btn" data-action="admin-next" data-step="50" ${offset + 50 >= total ? "disabled" : ""}>Next</button></nav>`;
  }
  function reqsBody() {
    if (verifs === null) return '<div class="admin-loading"><div class="spinner"></div></div>';
    const rows = verifs.map(reqCard).join("") || '<div class="empty"><h3>No requests</h3><p class="muted small">Nothing to review right now.</p></div>';
    const vt = (k, l) => `<button type="button" class="admin-vtab ${vstatus === k ? "on" : ""}" data-action="admin-vtab" data-k="${k}">${l}</button>`;
    return `<div class="admin-vtabs">${vt("pending", "Pending")}${vt("approved", "Approved")}${vt("rejected", "Rejected")}${vt("all", "All")}</div>
      <div class="admin-reqs">${rows}</div>`;
  }
  function renderRoot() {
    const box = $("#admin-page"); if (!box) return;
    box.innerHTML = headerHtml() + (tab === "reqs" ? reqsBody() : usersBody());
  }
  async function load(showError) {
    const box = $("#admin-page");
    if (!box || !S.user || !S.user.is_admin) return;
    if (searchAc) { try { searchAc.abort(); } catch (_) {} }
    searchAc = new AbortController();
    const sig = searchAc.signal;
    loading = true;
    const hadInputFocus = document.activeElement && document.activeElement.matches && document.activeElement.matches('[data-form="admin-search"] input[name="q"]');
    const selStart = hadInputFocus ? document.activeElement.selectionStart : null;
    if (!box.querySelector(".admin-stats")) box.innerHTML = App.skeletonCards ? App.skeletonCards(4, "row") : '<div class="spinner"></div>';
    try {
      const params = new URLSearchParams({ offset: String(offset), limit: "50", q: search });
      const result = await api.get("/admin/users?" + params.toString(), { signal: sig });
      if (sig.aborted) return;
      total = Number(result.total || 0); summary = result.summary || {}; users = result.users || [];
      if (tab === "reqs" && verifs === null) await fetchVerifs();
      renderRoot();
      if (hadInputFocus) {
        const nextInp = box.querySelector('[data-form="admin-search"] input[name="q"]');
        if (nextInp) { nextInp.focus(); if (typeof selStart === "number") try { nextInp.setSelectionRange(selStart, selStart); } catch (_) {} }
      }
    } catch (e) {
      if (e && e.name === "AbortError") return;
      if (e.status === 403) box.innerHTML = denied("The server denied access to this dashboard.");
      else if (showError || !box.querySelector(".admin-users")) box.innerHTML = denied(e.message || "Please try again.", true);
      else toast("Could not refresh the admin dashboard", "err");
    } finally { if (searchAc && searchAc.signal === sig) loading = false; }
  }
  async function fetchVerifs() {
    verifs = null;
    try {
      const r = await api.get("/admin/verifications?status=" + encodeURIComponent(vstatus));
      verifs = r.requests || [];
      if (vstatus === "pending") pendingCount = verifs.length;
    } catch (e) { verifs = []; App.fail(e); }
  }
  async function loadVerifs() {
    const box = $("#admin-page"); if (!box || !S.user || !S.user.is_admin || loading) return;
    loading = true; verifs = null; renderRoot();
    await fetchVerifs();
    loading = false; renderRoot();
  }
  function userCard(u) {
    const last = !u.last_seen_at ? "Never seen" : u.is_online ? "Active now" : `Seen ${esc(App.timeAgo(u.last_seen_at))}`;
    const tick = u.is_official ? '<span class="admin-pill verified">Blue tick</span>' : "";
    const action = u.is_official
      ? `<button type="button" class="admin-vbtn off" data-action="admin-verify" data-uid="${esc(u.id)}" data-want="0">Remove tick</button>`
      : `<button type="button" class="admin-vbtn" data-action="admin-verify" data-uid="${esc(u.id)}" data-want="1">Give tick</button>`;
    return `<article class="admin-user"><div class="admin-user-name"><b>${esc(u.display_name || u.username || "Account")}${App.verifiedBadge(u)}</b><small>@${esc(u.username || "")}</small></div><div class="admin-user-meta"><div class="admin-badges"><span class="admin-pill ${u.is_online ? "online" : ""}">${u.is_online ? "Online" : "Offline"}</span>${tick}<span class="admin-pill">${u.is_verified ? "Email verified" : "Email unverified"}</span></div><span>${last}</span></div>${action}</article>`;
  }
  function reqCard(r) {
    const u = r.user || {};
    const pill = r.status === "pending" ? '<span class="admin-pill pending">Pending</span>' : r.status === "approved" ? '<span class="admin-pill verified">Approved</span>' : '<span class="admin-pill">Rejected</span>';
    return `<article class="admin-req">
      <div class="admin-req-top">${App.avatar(u, "m")}<div class="grow"><b>${esc(r.full_name || u.display_name || r.username)}${App.verifiedBadge(u)}</b><small>@${esc(r.username)}${r.category ? " · " + esc(r.category) : ""} · ${Number(r.followers || 0).toLocaleString()} followers</small></div>${pill}</div>
      ${r.reason ? `<p class="admin-req-reason">${esc(r.reason)}</p>` : ""}
      ${r.proof_link ? `<a class="admin-req-link" href="${esc(r.proof_link)}" target="_blank" rel="noopener noreferrer">${esc(r.proof_link)}</a>` : ""}
      ${r.status === "pending" ? `<div class="admin-req-acts"><button type="button" class="btn primary" data-action="admin-vdecide" data-id="${esc(r.id)}" data-act="approve">Approve ✓</button><button type="button" class="btn" data-action="admin-vdecide" data-id="${esc(r.id)}" data-act="reject">Reject</button></div>` : ""}
    </article>`;
  }

  function ensureSettingsEntry() {
    const box = $("#set-page");
    if (box && S.user && S.user.is_admin && !box.querySelector("[data-action='admin-open']")) {
      const section = document.createElement("section"); section.className = "set-list admin-settings-entry";
      section.innerHTML = '<button class="set-row" data-action="admin-open"><svg class="ic"><use href="#i-shield"/></svg><span class="grow"><b>Admin dashboard</b><small>Blue tick requests, users and account activity</small></span><span aria-hidden="true">›</span></button>';
      box.appendChild(section);
    }
  }
  const settings = App.routes["settings-classic"] || App.routes.settings;
  if (settings && settings.show) {
    const original = settings.show;
    settings.show = async function (ctx) {
      const result = await original.call(this, ctx);
      ensureSettingsEntry();
      return result;
    };
  }
  if (window.LokaBus && window.LokaBus.onRoute) {
    window.LokaBus.onRoute((routeName) => {
      if (routeName === "settings" || routeName === "settings-classic") setTimeout(ensureSettingsEntry, 30);
    });
  }
  ensureSettingsEntry();
  App.actions["admin-open"] = () => App.go("/admin");
  App.actions["presence-set"] = async (el) => {
    const mode = el.dataset.mode;
    if (!["online", "dnd", "offline"].includes(mode) || mode === S.user.presence_mode) return;
    el.disabled = true;
    try {
      const updated = await api.patch("/users/me", { presence_mode: mode });
      S.user = { ...S.user, ...updated };
      $$(".presence-option").forEach((button) => { button.classList.toggle("on", button.dataset.mode === mode); button.disabled = false; });
      if (App.refreshChatPresence) App.refreshChatPresence();
      toast("Chat presence updated");
    } catch (e) { el.disabled = false; App.fail(e); }
  };
  // v38.0: When admin.js lazy-loads after enterApp(), start presence heartbeat if signed in.
  if (S.user && App.presence) App.presence.start();
})();
