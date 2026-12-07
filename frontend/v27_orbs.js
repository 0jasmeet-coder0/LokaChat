/* LokaChat v27: Loka Orbs, Animated SVG Decors (320x320 @ 125%), @property Note Clouds, 16:5 Banners, Dual-Entry Shop, Watch Heartbeat & Unified Gifting */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  if (!App || !api) return;
  const { $, $$, esc, toast, fail } = App;

  // ============================================================ Vector SVG Icons (explicit width/height, zero emojis)
  const svg = (d, w = 18, h = 18, fill = "none") =>
    `<svg width="${w}" height="${h}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    orb: (w = 16) => svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="currentColor"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/>', w, w),
    shop: () => svg('<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>', 16, 16),
    spark: (w = 24) => svg('<path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/>', w, w),
    neon_heart: (w = 24) => svg('<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>', w, w, "currentColor"),
    cyber_rocket: (w = 24) => svg('<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/>', w, w),
    loka_crown: (w = 24) => svg('<path d="M3 18h18l-2-10-4 4-3-6-3 6-4-4-2 10z"/>', w, w, "currentColor"),
    gift: (w = 18) => svg('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5A4.8 4.8 0 0 1 12 8a4.8 4.8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>', w, w),
    crown: (w = 16) => svg('<path d="M3 18h18l-2-10-4 4-3-6-3 6-4-4-2 10z"/>', w, w),
    check: () => svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 14, 14),
    bolt: () => svg('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>', 16, 16),
  };

  // ============================================================ State & Catalog
  const ST = {
    wallet: null,
    catalog: null,
    itemsById: new Map(),
    cosmetics: new Map(), // uid -> { avatar_decor_id, note_decor_id, banner_id, premium }
    uidByName: new Map(), // username -> uid
    pendingUids: new Set(),
    supporters: new Set(),
    batchTimer: 0,
  };

  // ============================================================ 320x320 Animated SVG Decor & 16:5 Banner Engine
  function avatarDecorSvg(item) {
    if (!item || !item.style) return "";
    const cols = item.style.ring || ["#38BDF8", "#FF2E93"];
    const c1 = cols[0], c2 = cols[1] || cols[0], c3 = cols[2] || c1;
    const anim = item.style.anim || "none";
    const gid = `v27g_${item.id}`;
    let inner = `
      <defs>
        <linearGradient id="${gid}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${c1}"/><stop offset="50%" stop-color="${c2}"/><stop offset="100%" stop-color="${c3}"/>
        </linearGradient>
      </defs>
      <circle cx="160" cy="160" r="134" fill="none" stroke="url(#${gid})" stroke-width="10"/>`;
    if (anim === "orbit" || anim === "spin") {
      inner += `<circle cx="160" cy="26" r="10" fill="${c2}"/><circle cx="160" cy="294" r="7" fill="${c1}"/>
        <circle cx="160" cy="160" r="144" fill="none" stroke="${c2}" stroke-width="3" stroke-dasharray="28 18" opacity=".7"/>`;
    } else if (anim === "trace" || anim === "glitch") {
      inner += `<circle cx="160" cy="160" r="144" fill="none" stroke="${c1}" stroke-width="4" stroke-dasharray="16 10 6 10"/>
        <path d="M40 90 L70 90 L85 70 M280 230 L250 230 L235 250" fill="none" stroke="${c2}" stroke-width="5" stroke-linecap="round"/>`;
    } else if (anim === "shine" || anim === "rift") {
      inner += `<path d="M160 12 L168 38 L194 46 L168 54 L160 80 L152 54 L126 46 L152 38 Z" fill="${c1}"/>
        <circle cx="160" cy="160" r="144" fill="none" stroke="${c2}" stroke-width="3" stroke-dasharray="40 20" opacity=".8"/>`;
    } else if (anim === "wave" || anim === "pulse") {
      inner += `<circle cx="160" cy="160" r="145" fill="none" stroke="${c1}" stroke-width="3" opacity=".55"/>`;
    }
    return `<svg class="v27-av-svg anim-${esc(anim)}" width="320" height="320" viewBox="0 0 320 320" aria-hidden="true">${inner}</svg>`;
  }

  function noteTopperSvg(item) {
    if (!item || !item.style) return "";
    const cols = item.style.bubble || ["#38BDF8", "#FF2E93"];
    const c2 = cols[1] || cols[0];
    if (item.id === "nt_crown") return `<svg class="v27-note-top" width="20" height="20" viewBox="0 0 24 24" fill="${c2}" aria-hidden="true"><path d="M3 18h18l-2-10-4 4-3-6-3 6-4-4-2 10z"/></svg>`;
    return `<svg class="v27-note-top" width="20" height="20" viewBox="0 0 24 24" fill="${c2}" aria-hidden="true"><path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5Z"/></svg>`;
  }

  function bannerHtml(item, cls = "v27-banner") {
    if (!item || !item.style) return "";
    const g = item.style.gradient || ["#38BDF8", "#0F1115"];
    const anim = item.style.anim || "none";
    const bg = `linear-gradient(120deg, ${g.join(", ")})`;
    const pattern = anim === "grid"
      ? `<svg width="320" height="100" viewBox="0 0 320 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 25H320M0 50H320M0 75H320M40 0V100M80 0V100M120 0V100M160 0V100M200 0V100M240 0V100M280 0V100" stroke="rgba(255,255,255,.18)" stroke-width="1"/></svg>`
      : `<svg width="320" height="100" viewBox="0 0 320 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 72 Q80 35 160 68 T320 55 L320 100 L0 100 Z" fill="rgba(255,255,255,.12)"/></svg>`;
    return `<div class="${cls} anim-${esc(anim)}" style="background-image:${bg}">${pattern}</div>`;
  }

  // ============================================================ Catalog + Wallet + Batch Cosmetics
  async function ensureCatalog() {
    if (ST.catalog) return ST.catalog;
    try {
      const r = await api.get("/v27/shop/catalog");
      ST.catalog = r;
      ST.wallet = r.wallet;
      (r.items || []).forEach((it) => ST.itemsById.set(it.id, it));
      updateOrbPill();
      if (S.user && r.wallet) {
        ST.cosmetics.set(S.user.id, { ...r.wallet.equipped, premium: !!(r.wallet.premium && r.wallet.premium.active) });
      }
    } catch (e) { /* offline or logged out */ }
    return ST.catalog;
  }

  async function refreshWallet() {
    try {
      ST.wallet = await api.get("/v27/wallet");
      if (S.user && ST.wallet) {
        ST.cosmetics.set(S.user.id, { ...ST.wallet.equipped, premium: !!(ST.wallet.premium && ST.wallet.premium.active) });
      }
      updateOrbPill();
      applyCosmetics();
    } catch (e) { /* ignore */ }
    return ST.wallet;
  }

  function queueCosmetics(uids) {
    let added = false;
    uids.forEach((id) => {
      if (id && !ST.cosmetics.has(id) && !ST.pendingUids.has(id)) {
        ST.pendingUids.add(id);
        added = true;
      }
    });
    if (!added || ST.batchTimer) return;
    ST.batchTimer = setTimeout(async () => {
      ST.batchTimer = 0;
      const list = Array.from(ST.pendingUids);
      ST.pendingUids.clear();
      for (let i = 0; i < list.length; i += 100) {
        try {
          const r = await api.post("/v27/users/cosmetics-batch", { user_ids: list.slice(i, i + 100) });
          Object.entries(r.users || {}).forEach(([uid, c]) => ST.cosmetics.set(uid, c));
        } catch (e) { /* ignore */ }
      }
      applyCosmetics();
    }, 60);
  }

  function indexKnownUsers() {
    if (S.user) ST.uidByName.set(S.user.username, S.user.id);
    (S.chats || []).forEach((c) => (c.members || []).forEach((m) => { if (m && m.id && m.username) ST.uidByName.set(m.username, m.id); }));
  }

  function applyDecorToAvatar(el, uid) {
    if (!el || !uid) return;
    const c = ST.cosmetics.get(uid);
    if (!c) return;
    const item = c.avatar_decor_id ? ST.itemsById.get(c.avatar_decor_id) : null;
    const curId = el.dataset.v27Av || "";
    if (curId === (item ? item.id : "")) return;
    el.dataset.v27Av = item ? item.id : "";
    $$(".v27-av-svg", el).forEach((n) => n.remove());
    if (item) {
      el.classList.add("v27-av-host");
      el.insertAdjacentHTML("beforeend", avatarDecorSvg(item));
    }
  }

  function applyCosmetics() {
    if (!S.user) return;
    indexKnownUsers();
    const toFetch = [];

    // 1. Elements with explicit data-uid or data-user
    $$("[data-uid], [data-user]").forEach((el) => {
      const uid = el.dataset.uid || ST.uidByName.get(el.dataset.user);
      if (!uid) return;
      if (!ST.cosmetics.has(uid)) toFetch.push(uid);
      const av = el.classList.contains("avatar") || el.classList.contains("v26-av") ? el : $(".avatar, .v26-av", el);
      if (av) applyDecorToAvatar(av, uid);
    });

    // 2. Own profile avatar & rail avatar
    const railAv = $("#rail-avatar");
    if (railAv) applyDecorToAvatar(railAv, S.user.id);
    const youAv = $(".prof-head .avatar, .you-head .avatar");
    if (youAv) applyDecorToAvatar(youAv, S.user.id);

    // 3. 16:5 Profile Banner (own or viewed profile)
    const profHead = $(".prof-head, .you-head");
    if (profHead && !$(".v27-banner", profHead)) {
      const uname = ($(".prof-head [data-user]", profHead)?.dataset.user) || S.user.username;
      const uid = ST.uidByName.get(uname) || S.user.id;
      const c = ST.cosmetics.get(uid);
      const bn = c && c.banner_id ? ST.itemsById.get(c.banner_id) : null;
      if (bn) profHead.insertAdjacentHTML("afterbegin", bannerHtml(bn));
    }

    // 4. Chat header banner
    const convHead = $(".conv-head");
    if (convHead && !$(".v27-chat-banner", convHead)) {
      const myC = ST.cosmetics.get(S.user.id);
      const bn = myC && myC.banner_id ? ST.itemsById.get(myC.banner_id) : null;
      if (bn) convHead.insertAdjacentHTML("afterbegin", bannerHtml(bn, "v27-chat-banner"));
    }

    // 5. #v23-tray 24h Note clouds (@property conic-gradient + corner SVG topper)
    $$("#v23-tray .v23-tile").forEach((tile) => {
      const uname = tile.dataset.user || tile.dataset.u || "";
      const uid = tile.dataset.uid || (tile.classList.contains("me") ? S.user.id : ST.uidByName.get(uname));
      if (!uid) return;
      if (!ST.cosmetics.has(uid)) { toFetch.push(uid); return; }
      const c = ST.cosmetics.get(uid);
      if (!c) return;
      const av = $(".avatar, .v23-av", tile);
      if (av) applyDecorToAvatar(av, uid);
      const bub = $(".v23-bub", tile);
      const nt = c.note_decor_id ? ST.itemsById.get(c.note_decor_id) : null;
      if (bub && nt && bub.dataset.v27Nt !== nt.id) {
        bub.dataset.v27Nt = nt.id;
        bub.classList.add("v27-note-fx");
        const cols = (nt.style && nt.style.bubble) || ["#38BDF8", "#FF2E93"];
        bub.style.setProperty("--v27-c1", cols[0]);
        bub.style.setProperty("--v27-c2", cols[1] || cols[0]);
        $$(".v27-note-top", bub).forEach((x) => x.remove());
        bub.insertAdjacentHTML("beforeend", noteTopperSvg(nt));
      }
    });

    if (toFetch.length) queueCosmetics(toFetch);
  }

  // ============================================================ Dual-Entry Loka Shop
  function updateOrbPill() {
    const right = $("#topbar .tb-right");
    if (!right || !S.user) return;
    let pill = $(".v27-orb-pill", right);
    if (!pill) {
      pill = document.createElement("button");
      pill.type = "button";
      pill.className = "v27-orb-pill";
      pill.setAttribute("aria-label", "Open Loka Orbs Shop");
      pill.addEventListener("click", () => openShop("decors"));
      right.insertBefore(pill, right.firstChild);
    }
    const bal = ST.wallet ? ST.wallet.balance : 0;
    pill.innerHTML = `${I.orb(15)}<span>${App.num(bal)}</span>`;
  }

  function injectProfileShopButtons() {
    const acts = $(".ph-actions");
    if (acts && !$('[data-v27="shop"]', acts)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn sm";
      btn.dataset.v27 = "shop";
      btn.innerHTML = `${I.shop()} Decor &amp; Shop`;
      btn.addEventListener("click", () => openShop("decors"));
      acts.appendChild(btn);
    }
    const editForm = $('form[data-form="edit-profile"]');
    if (editForm && !$('[data-v27="shop"]', editForm)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn";
      btn.style.marginBottom = "10px";
      btn.dataset.v27 = "shop";
      btn.innerHTML = `${I.shop()} Decor &amp; Shop`;
      btn.addEventListener("click", () => openShop("decors"));
      editForm.prepend(btn);
    }
  }

  // ============================================================ Sheet Helper (.modal.sheet11 in #modal-root, NO X button)
  const sheets = [];
  function openSheet(render, onClose) {
    const root = $("#modal-root"); if (!root) return null;
    const scrim = document.createElement("div");
    scrim.className = "v27-scrim";
    scrim.innerHTML = `<div class="modal sheet11 v27-sheet" role="dialog" aria-modal="true"><div class="v27-sb"></div></div>`;
    const body = $(".v27-sb", scrim);
    const close = () => {
      const i = sheets.indexOf(h); if (i < 0) return;
      sheets.splice(i, 1); scrim.remove(); if (onClose) onClose();
    };
    const h = { scrim, el: scrim.firstElementChild, body, close };
    scrim.addEventListener("mousedown", (e) => { if (e.target === scrim) close(); });
    root.appendChild(scrim);
    sheets.push(h);
    render(body, h);
    return h;
  }
  const prevClose = App.actions["close-modal"];
  App.actions["close-modal"] = (el) => {
    const sc = el && el.closest && el.closest(".v27-scrim");
    if (sc) { const h = sheets.find((x) => x.scrim === sc); if (h) { h.close(); return; } }
    if (prevClose) prevClose(el);
  };

  async function openShop(initialTab = "decors") {
    await ensureCatalog();
    await refreshWallet();
    let tab = initialTab, filter = "all", previewId = null;
    let questsData = null, bundlesData = null;

    const loadExtras = async () => {
      if (tab === "quests" && !questsData) {
        try { const [q, b] = await Promise.all([api.get("/v27/quests"), api.get("/v27/topup/bundles")]); questsData = q; bundlesData = b; } catch (e) {}
      }
    };
    await loadExtras();

    openSheet((body) => {
      const render = () => {
        const w = ST.wallet || { balance: 0, premium: { active: false, multiplier: 1 }, equipped: {} };
        const items = (ST.catalog && ST.catalog.items) || [];
        const eq = w.equipped || {};
        const pvAv = ST.itemsById.get(previewId && ST.itemsById.get(previewId)?.kind === "avatar_decor" ? previewId : eq.avatar_decor_id);
        const pvNt = ST.itemsById.get(previewId && ST.itemsById.get(previewId)?.kind === "note_decor" ? previewId : eq.note_decor_id);
        const pvBn = ST.itemsById.get(previewId && ST.itemsById.get(previewId)?.kind === "banner" ? previewId : eq.banner_id);

        let content = "";
        if (tab === "decors") {
          const decors = items.filter((it) => it.kind !== "premium_pass" && (filter === "all" || it.kind === filter));
          content = `
            <div class="v27-filters">
              ${[["all", "All"], ["avatar_decor", "Avatar Decors"], ["note_decor", "Note Clouds"], ["banner", "16:5 Banners"]].map(([k, l]) => `<button type="button" data-flt="${k}" class="${filter === k ? "on" : ""}">${l}</button>`).join("")}
            </div>
            <div class="v27-grid">
              ${decors.map((it) => {
                const isSel = previewId === it.id;
                const actionBtn = it.equipped
                  ? `<button type="button" class="v27-btn ghost" data-uneq="${esc(it.kind)}">Unequip</button>`
                  : it.owned
                    ? `<button type="button" class="v27-btn" data-eq="${esc(it.id)}">Equip</button>`
                    : `<button type="button" class="v27-btn" data-buy="${esc(it.id)}">${I.orb(13)} ${it.price}</button>`;
                return `<div class="v27-item ${isSel ? "sel" : ""}" data-pv="${esc(it.id)}">
                  <span class="v27-rar ${esc(it.rarity)}">${esc(it.rarity)}</span>
                  <b>${esc(it.name)}</b>
                  ${actionBtn}
                </div>`;
              }).join("")}
            </div>`;
        } else if (tab === "passes") {
          const passes = items.filter((it) => it.kind === "premium_pass");
          content = `
            <div class="v27-rowcard"><span style="color:var(--v27-gold)">${I.bolt()}</span><div class="i">
              <b>${w.premium && w.premium.active ? "Loka Premium Active (1.2x Quests)" : "Loka Premium Pass"}</b>
              <small>${w.premium && w.premium.until ? `Active until ${new Date(w.premium.until).toLocaleDateString()}` : "Stackable passes boost all quest rewards by 1.2x."}</small>
            </div></div>
            ${passes.map((p) => `<div class="v27-rowcard"><span style="color:var(--v27-sky)">${I.crown(22)}</span><div class="i"><b>${esc(p.name)}</b><small>Extends active pass by ${p.days} days</small></div><button type="button" class="v27-btn" data-buy="${esc(p.id)}">${I.orb(13)} ${p.price}</button></div>`).join("")}`;
        } else {
          const qs = (questsData && questsData.quests) || [];
          const bs = (bundlesData && bundlesData.bundles) || [];
          const testMode = bundlesData && bundlesData.test_mode;
          content = `
            <div class="v27-rowcard"><span style="color:var(--v27-gold)">${I.bolt()}</span><div class="i"><b>Activity Streak: ${(questsData && questsData.streak && questsData.streak.count) || 0} days</b><small>Multiplier: ${(questsData && questsData.multiplier) || 1}x</small></div></div>
            ${qs.map((q) => {
              const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
              return `<div class="v27-rowcard"><div class="i"><b>${esc(q.title)}</b><small>${q.progress} / ${q.target} · +${q.reward_with_bonus} Orbs</small><div class="v27-prog"><i style="width:${pct}%"></i></div></div>
                ${q.claimed ? `<span class="v27-rar">Claimed</span>` : `<button type="button" class="v27-btn" data-claim="${esc(q.id)}" ${q.claimable ? "" : "disabled"}>Claim</button>`}
              </div>`;
            }).join("")}
            <h4 style="margin:6px 0 0;font-size:13px;color:var(--v27-mut)">Razorpay / UPI Top-Up Bundles</h4>
            ${bs.map((b) => `<div class="v27-rowcard"><span style="color:var(--v27-gold)">${I.orb(20)}</span><div class="i"><b>${App.num(b.orbs)} Orbs${b.bonus ? ` (+${b.bonus} bonus)` : ""}</b><small>INR ${b.inr}</small></div>
              <button type="button" class="v27-btn" data-topup="${esc(b.id)}" data-test="${testMode ? "1" : "0"}">${testMode ? "Test Top-Up" : `INR ${b.inr}`}</button></div>`).join("")}`;
        }

        const u = S.user || {};
        body.innerHTML = `
          <div class="v27-head"><h3>Loka Shop</h3><span class="v27-bal">${I.orb(15)} ${App.num(w.balance)} Orbs</span></div>
          <div class="v27-preview">
            ${pvBn ? bannerHtml(pvBn) : `<div class="v27-banner" style="display:grid;place-items:center;font-size:12px;color:var(--v27-mut)">16:5 Banner Preview</div>`}
            <div class="v27-pv-row">
              <div class="v27-pv-av">${u.avatar_url ? `<img src="${esc(u.avatar_url)}" alt="">` : esc((u.username || "U").charAt(0).toUpperCase())}${pvAv ? avatarDecorSvg(pvAv) : ""}</div>
              <div class="v27-pv-note" style="${pvNt ? `border-color:${(pvNt.style.bubble || [])[1] || "#38BDF8"}` : ""}">24h Note Preview${pvNt ? noteTopperSvg(pvNt) : ""}</div>
            </div>
          </div>
          <div class="v27-tabs">
            <button type="button" data-tab="decors" class="${tab === "decors" ? "on" : ""}">Decors &amp; Banners</button>
            <button type="button" data-tab="passes" class="${tab === "passes" ? "on" : ""}">Premium Passes</button>
            <button type="button" data-tab="quests" class="${tab === "quests" ? "on" : ""}">Orbs &amp; Quests</button>
          </div>
          ${content}`;
      };
      render();

      body.addEventListener("click", async (e) => {
        const tb = e.target.closest("[data-tab]");
        if (tb) { tab = tb.dataset.tab; await loadExtras(); render(); return; }
        const fb = e.target.closest("[data-flt]");
        if (fb) { filter = fb.dataset.flt; render(); return; }
        const pvb = e.target.closest("[data-pv]");
        if (pvb && !e.target.closest("button")) { previewId = pvb.dataset.pv; render(); return; }
        const buy = e.target.closest("[data-buy]");
        if (buy) {
          buy.disabled = true;
          try {
            await api.post("/v27/shop/buy", { item_id: buy.dataset.buy });
            ST.catalog = null; await ensureCatalog(); toast("Purchased!"); render();
          } catch (err) { fail(err); buy.disabled = false; }
          return;
        }
        const eq = e.target.closest("[data-eq]");
        if (eq) {
          try { await api.post("/v27/shop/equip", { item_id: eq.dataset.eq }); ST.catalog = null; await ensureCatalog(); toast("Equipped!"); applyCosmetics(); render(); }
          catch (err) { fail(err); }
          return;
        }
        const uneq = e.target.closest("[data-uneq]");
        if (uneq) {
          try { await api.post("/v27/shop/equip", { item_id: null, slot: uneq.dataset.uneq }); ST.catalog = null; await ensureCatalog(); toast("Unequipped"); applyCosmetics(); render(); }
          catch (err) { fail(err); }
          return;
        }
        const cl = e.target.closest("[data-claim]");
        if (cl) {
          cl.disabled = true;
          try { const r = await api.post("/v27/claim", { quest_id: cl.dataset.claim }); toast(`+${r.reward} Orbs claimed!`); questsData = null; await loadExtras(); await refreshWallet(); render(); }
          catch (err) { fail(err); cl.disabled = false; }
          return;
        }
        const tp = e.target.closest("[data-topup]");
        if (tp) {
          tp.disabled = true;
          try {
            if (tp.dataset.test === "1") {
              await api.post("/v27/topup/test", { bundle_id: tp.dataset.topup });
              toast("Test Orbs credited!"); await refreshWallet(); render();
            } else {
              const ord = await api.post("/v27/topup/order", { bundle_id: tp.dataset.topup });
              if (!window.Razorpay) { toast("Razorpay checkout not loaded", "err"); tp.disabled = false; return; }
              const rzp = new window.Razorpay({
                key: ord.key_id, amount: ord.amount, currency: ord.currency, order_id: ord.order_id, name: "LokaChat Orbs",
                handler: async (resp) => {
                  await api.post("/v27/topup/verify", resp);
                  toast("Orbs credited!"); await refreshWallet(); render();
                },
              });
              rzp.open();
              tp.disabled = false;
            }
          } catch (err) { fail(err); tp.disabled = false; }
        }
      });
    });
  }

  // ============================================================ Anti-AFK 60s Watch Heartbeat & Reel Scroll Tracker
  let lastActivityAt = Date.now(), lastReelId = "", lastReelBeatAt = 0;
  ["pointerdown", "keydown", "scroll", "wheel", "touchstart"].forEach((ev) =>
    window.addEventListener(ev, () => { lastActivityAt = Date.now(); }, { passive: true })
  );

  setInterval(() => {
    if (!S.user || document.visibilityState !== "visible") return;
    const idle_s = Math.floor((Date.now() - lastActivityAt) / 1000);
    if (idle_s > 90) return;

    const liveVid = $(".v26-roomwrap video");
    if (liveVid && !liveVid.paused && !liveVid.ended && liveVid.readyState >= 2) {
      api.post("/v27/heartbeat", { kind: "live", target_id: null, visible: true, idle_s }).catch(() => {});
      return;
    }
    const watchVid = $(".watch video");
    if (watchVid && !watchVid.paused && !watchVid.ended && watchVid.readyState >= 2) {
      const m = location.hash.match(/watch\/([^/?]+)/);
      api.post("/v27/heartbeat", { kind: "video", target_id: m ? m[1] : null, visible: true, idle_s }).catch(() => {});
    }
  }, 60000);

  function trackReelScroll() {
    if (!S.user || document.visibilityState !== "visible") return;
    const reels = $$("#reels .reel");
    for (const r of reels) {
      const rect = r.getBoundingClientRect();
      if (rect.top >= -40 && rect.top < window.innerHeight * 0.5) {
        const id = r.dataset.id;
        if (id && id !== lastReelId && Date.now() - lastReelBeatAt > 1600) {
          lastReelId = id; lastReelBeatAt = Date.now();
          api.post("/v27/heartbeat", { kind: "reel", target_id: id, visible: true, idle_s: 0 }).catch(() => {});
        }
        break;
      }
    }
  }

  // ============================================================ Unified Gifting (Videos, Reels, Live)
  function spawnBurst(gift) {
    const el = document.createElement("div");
    el.className = "v27-burst";
    el.style.color = gift.tier >= 4 ? "#F59E0B" : gift.tier >= 3 ? "#38BDF8" : "#FF2E93";
    el.innerHTML = `${(I[gift.id] || I.spark)(72)}<span>${esc(gift.name)} · ${gift.orbs} Orbs</span>`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1700);
  }

  async function openGiftSheet(surface, targetId, receiverId) {
    await ensureCatalog();
    await refreshWallet();
    const gifts = (ST.catalog && ST.catalog.gifts) || [
      { id: "spark", name: "Spark", orbs: 10, tier: 1 },
      { id: "neon_heart", name: "Neon Heart", orbs: 50, tier: 2 },
      { id: "cyber_rocket", name: "Cyber Rocket", orbs: 200, tier: 3 },
      { id: "loka_crown", name: "Loka Crown", orbs: 500, tier: 4 },
    ];
    openSheet((body, h) => {
      body.innerHTML = `
        <div class="v27-head"><h3>Send Loka Orbs Gift</h3><span class="v27-bal">${I.orb(15)} ${App.num((ST.wallet && ST.wallet.balance) || 0)}</span></div>
        <div class="v27-grid">${gifts.map((g) => `<button type="button" class="v27-item" data-g="${esc(g.id)}">
          <span style="color:${g.tier >= 4 ? "var(--v27-gold)" : g.tier >= 3 ? "var(--v27-sky)" : "var(--v27-coral)"}">${(I[g.id] || I.spark)(28)}</span>
          <b>${esc(g.name)}</b><span class="v27-rar">${g.orbs} Orbs</span></button>`).join("")}
        </div>`;
      body.addEventListener("click", async (e) => {
        const gb = e.target.closest("[data-g]"); if (!gb) return;
        gb.disabled = true;
        try {
          const ref = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          const r = await api.post("/v27/gifts/send", { surface, target_id: targetId, gift_id: gb.dataset.g, receiver_id: receiverId || null, client_ref: ref });
          ST.wallet = r.wallet; updateOrbPill();
          ST.supporters.add(targetId);
          spawnBurst(r.gift);
          injectGiftButtons();
          h.close();
        } catch (err) { fail(err); gb.disabled = false; }
      });
    });
  }

  function injectGiftButtons() {
    const wa = $(".w-actions");
    if (wa && !$('[data-v27="gift"]', wa)) {
      const m = location.hash.match(/watch\/([^/?]+)/);
      if (m) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "chip-btn"; b.dataset.v27 = "gift";
        b.innerHTML = `${I.gift(16)}<span class="n">Gift</span>`;
        b.addEventListener("click", () => openGiftSheet("video", m[1]));
        wa.appendChild(b);
      }
    }
    const wm = $(".w-meta");
    if (wm && !$(".v27-sup-badge", wm)) {
      const m = location.hash.match(/watch\/([^/?]+)/);
      if (m && ST.supporters.has(m[1])) {
        wm.insertAdjacentHTML("beforeend", `<span class="v27-sup-badge">${I.crown(12)} Supporter</span>`);
      }
    }
    $$("#reels .reel .reel-side").forEach((side) => {
      if ($('[data-v27="gift"]', side)) return;
      const pid = side.closest(".reel")?.dataset.id; if (!pid) return;
      const b = document.createElement("button");
      b.type = "button"; b.className = "chip-btn stack"; b.dataset.v27 = "gift";
      b.innerHTML = `${I.gift(20)}<span class="n">Gift</span>`;
      b.addEventListener("click", () => openGiftSheet("reel", pid));
      side.appendChild(b);
    });
  }

  // ============================================================ Global Wiring & Observers
  App.openOrbsShop = openShop;
  App.openOrbsGift = openGiftSheet;

  let scanTimer = 0;
  const scheduleScan = () => {
    if (scanTimer || !S.user) return;
    scanTimer = setTimeout(() => {
      scanTimer = 0;
      updateOrbPill();
      injectProfileShopButtons();
      injectGiftButtons();
      applyCosmetics();
      trackReelScroll();
    }, 120);
  };

  new MutationObserver(scheduleScan).observe(document.body, { childList: true, subtree: true });
  window.addEventListener("hashchange", scheduleScan);
  window.addEventListener("scroll", () => { trackReelScroll(); }, { capture: true, passive: true });
  setTimeout(() => { if (S.user) { ensureCatalog(); scheduleScan(); } }, 800);
})();
