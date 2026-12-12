/* Private admin dashboard and presence heartbeat. Loaded after the app's route modules. */
(function () {
  "use strict";
  const { S, $, $$, esc, icon, toast } = App;
  const api = window.LokaApi;
  let heartbeat = null, refreshTimer = null, lastPing = 0, offset = 0, search = "", loading = false;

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
        box.innerHTML = `<div class="admin-denied"><h2>Admin access required</h2><p class="muted">This page is restricted to authorized administrators.</p><button class="btn" data-action="admin-back">Back to app</button></div>`;
        return;
      }
      await load();
      if (refreshTimer) clearInterval(refreshTimer);
      refreshTimer = setInterval(() => { if (document.visibilityState === "visible" && S.route === "admin") load(); }, 60000);
    },
    hide() { if (refreshTimer) clearInterval(refreshTimer); refreshTimer = null; },
  };
  App.actions["admin-back"] = () => App.go("/you");
  App.actions["admin-refresh"] = () => { offset = 0; load(true); };
  App.actions["admin-prev"] = () => { offset = Math.max(0, offset - 50); load(); };
  App.actions["admin-next"] = (el) => { offset += Number(el.dataset.step || 50); load(); };
  App.forms["admin-search"] = async (_form, data) => { search = String(data.q || "").trim().slice(0, 40); offset = 0; await load(); };

  async function load(showError) {
    const box = $("#admin-page");
    if (!box || !S.user || !S.user.is_admin || loading) return;
    loading = true;
    if (!box.querySelector(".admin-users")) box.innerHTML = '<div class="spinner"></div>';
    try {
      const params = new URLSearchParams({ offset: String(offset), limit: "50", q: search });
      const result = await api.get("/admin/users?" + params.toString());
      const total = Number(result.total || 0), summary = result.summary || {};
      box.innerHTML = `<header class="admin-head"><button class="icon-btn" data-action="admin-back" aria-label="Back">${icon("back")}</button><div class="grow"><h1>Admin dashboard</h1><p class="admin-sub">Account registration and recent activity</p></div><button class="icon-btn" data-action="admin-refresh" aria-label="Refresh">↻</button></header>
        <section class="admin-stats" aria-label="Account summary"><article class="admin-stat"><b>${Number(summary.registered || 0).toLocaleString()}</b><span>Registered users</span></article><article class="admin-stat"><b>${Number(summary.verified || 0).toLocaleString()}</b><span>Verified accounts</span></article><article class="admin-stat"><b>${Number(summary.online || 0).toLocaleString()}</b><span>Online now</span></article></section>
        <form class="admin-tools" data-form="admin-search"><input name="q" maxlength="40" value="${esc(search)}" placeholder="Search by username" aria-label="Search users"><button class="btn" type="submit">Search</button></form>
        <div class="admin-users">${(result.users || []).map(userCard).join("") || '<div class="empty"><h3>No users found</h3></div>'}</div>
        <nav class="admin-pager"><button class="btn" data-action="admin-prev" ${offset <= 0 ? "disabled" : ""}>Previous</button><span class="muted small">${total ? offset + 1 : 0}–${Math.min(offset + 50, total)} of ${total.toLocaleString()}</span><button class="btn" data-action="admin-next" data-step="50" ${offset + 50 >= total ? "disabled" : ""}>Next</button></nav>`;
    } catch (e) {
      if (e.status === 403) box.innerHTML = `<div class="admin-denied"><h2>Admin access required</h2><p class="muted">The server denied access to this dashboard.</p><button class="btn" data-action="admin-back">Back to app</button></div>`;
      else if (showError || !box.querySelector(".admin-users")) box.innerHTML = `<div class="admin-denied"><h2>Dashboard unavailable</h2><p class="muted">${esc(e.message || "Please try again.")}</p><button class="btn" data-action="admin-refresh">Retry</button></div>`;
      else toast("Could not refresh the admin dashboard", "err");
    } finally { loading = false; }
  }
  function userCard(u) {
    const last = !u.last_seen_at ? "Never seen" : u.is_online ? "Active now" : `Seen ${esc(App.timeAgo(u.last_seen_at))}`;
    return `<article class="admin-user"><div class="admin-user-name"><b>${esc(u.display_name || u.username || "Account")}</b><small>@${esc(u.username || "")}</small></div><div class="admin-user-meta"><div class="admin-badges"><span class="admin-pill ${u.is_online ? "online" : ""}">${u.is_online ? "Online" : "Offline"}</span>${u.is_verified ? '<span class="admin-pill verified">Verified</span>' : '<span class="admin-pill">Unverified</span>'}</div><span>${last}</span></div></article>`;
  }

  const settings = App.routes.settings;
  if (settings && settings.show) {
    const original = settings.show;
    settings.show = async function (ctx) {
      const result = await original.call(this, ctx);
      const box = $("#set-page");
      if (box && !box.querySelector(".presence-settings")) {
        const section = document.createElement("section");
        section.className = "set-list presence-settings";
        const mode = ["online", "dnd", "offline"].includes(S.user && S.user.presence_mode) ? S.user.presence_mode : "online";
        section.innerHTML = `<div class="presence-settings-head"><b>Chat presence</b><small>Choose what people in your chats can see</small></div><div class="presence-settings-options" role="group" aria-label="Chat presence setting">
          <button class="presence-option ${mode === "online" ? "on" : ""}" data-action="presence-set" data-mode="online"><span class="presence-dot online"></span><span><b>Online</b><small>Show when you are active</small></span></button>
          <button class="presence-option ${mode === "dnd" ? "on" : ""}" data-action="presence-set" data-mode="dnd"><span class="presence-dot dnd"></span><span><b>Do Not Disturb</b><small>Show DND, hide activity</small></span></button>
          <button class="presence-option ${mode === "offline" ? "on" : ""}" data-action="presence-set" data-mode="offline"><span class="presence-dot offline"></span><span><b>Appear offline</b><small>Hide your activity</small></span></button>
        </div><small class="presence-admin-note">Admins can see actual online activity.</small>`;
        box.appendChild(section);
      }
      if (box && S.user && S.user.is_admin && !box.querySelector("[data-action='admin-open']")) {
        const section = document.createElement("section"); section.className = "set-list admin-settings-entry";
        section.innerHTML = '<button class="set-row" data-action="admin-open"><svg class="ic"><use href="#i-shield"/></svg><span class="grow"><b>Admin dashboard</b><small>Users and account activity</small></span><span aria-hidden="true">›</span></button>';
        box.appendChild(section);
      }
      return result;
    };
  }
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
})();
