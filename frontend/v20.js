/* =====================================================================
   LokaChat - v20.js (loaded last)
   Badges, Personal | Creator | Business switcher, channel memberships,
   AI disclosure, upload options, Jump Ahead, free-tier ad + watch events.
   ===================================================================== */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, toast, fail, modal } = App;

  // ---------- badges: learn them from every API response, then decorate names ----------
  const badges = new Map();                    // username -> { c, b }
  function learn(x, depth) {
    if (!x || typeof x !== "object" || depth > 6) return;
    if (Array.isArray(x)) { x.forEach((y) => learn(y, depth + 1)); return; }
    if (typeof x.username === "string" && "avatar_url" in x) {
      if (x.creator_badge || x.business_badge) badges.set(x.username, { c: !!x.creator_badge, b: !!x.business_badge });
      else badges.delete(x.username);
    }
    Object.keys(x).forEach((k) => learn(x[k], depth + 1));
  }
  ["get", "post"].forEach((m) => {
    const orig = api[m];
    api[m] = (...a) => orig(...a).then((r) => { learn(r, 0); scan(); return r; });
  });
  const badgeHtml = (v) => (v.b ? '<i class="v20-badge biz" title="Verified Business" aria-label="Verified Business">✓</i>' : "")
    + (v.c ? '<i class="v20-badge star" title="Creator Milestone: 10K followers" aria-label="Creator Milestone">★</i>' : "");
  function decorate() {
    if (!badges.size) return;
    $$("#view b, #view h1, #view h2, #view h3, #view span, #view small, #modal-root b").forEach((el) => {
      if (el.children.length && !el.querySelector(".v20-badge")) return;
      const text = (el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild.textContent : "").trim();
      const host = el.closest("[data-user]");
      let name = /^@[a-z0-9_.]{3,20}$/.test(text) ? text.slice(1) : "";
      if (!name && host && el.tagName === "B") name = host.dataset.user;
      const v = name && badges.get(name);
      if (v && !el.querySelector(".v20-badge")) el.insertAdjacentHTML("beforeend", badgeHtml(v));
    });
  }

  // ---------- account tier switcher ----------
  const TIERS = {
    personal: ["Personal", "Your posts follow your privacy setting."],
    creator: ["Creator", "Public account. Memberships, AI upload tools and analytics."],
    business: ["Business", "Public account. Needs an active subscription. Everything in Creator plus business tools."],
  };
  App.actions["v12-ptype"] = () => {
    const cur = S.user.profile_type || "personal";
    const m = modal(`<h3>Account type</h3><div class="v12-types">${Object.keys(TIERS).map((t) => `<button type="button" class="v12-type ${t === cur ? "on" : ""}" data-t="${t}"><b>${TIERS[t][0]}${t === cur ? " (current)" : ""}</b><small>${TIERS[t][1]}</small></button>`).join("")}</div>`, { cls: "wide", noFocus: true });
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-t]"); if (!b || b.dataset.t === cur) return;
      const to = b.dataset.t; m.close();
      const warn = to === "personal" ? "Business and creator tools turn off." : "Your account becomes public and pending follow requests are approved.";
      if (!(await App.confirm(`Switch to ${TIERS[to][0]}?`, warn, "Switch"))) return;
      try {
        S.user = { ...S.user, ...(await api.post("/account/switch-tier", { profile_type: to })) };
        toast("You're now a " + TIERS[to][0] + " account");
        const box = $("#set-page"); if (box && App.paintSettings11) App.paintSettings11(box);
      } catch (er) { fail(er, "Couldn't switch"); }
    });
  };

  // ---------- channel memberships ----------
  const money = (c) => (c ? (c / 100).toFixed(2) + " / month" : "Free");
  async function membershipModal(username) {
    let r;
    try { r = await api.get(`/channel/${encodeURIComponent(username)}/tiers`); } catch (e) { fail(e); return; }
    const rows = r.tiers.map((t) => `<div class="w-card"><b>${esc(t.name)}</b> <span class="muted small">${money(t.price_cents)}</span><div class="small">${esc(t.perks)}</div>
      ${r.is_me ? "" : `<button type="button" class="btn sm primary" data-tier="${esc(t.id)}">${r.joined_tier_id === t.id ? "Joined · Leave" : "Join"}</button>`}</div>`).join("")
      || '<p class="muted small">No membership tiers yet.</p>';
    const form = r.is_me ? `<form class="v20-tier"><input name="name" maxlength="40" placeholder="Tier name" required><input name="price" type="number" min="0" max="1000" step="0.01" placeholder="Monthly price" required><input name="perks" maxlength="500" placeholder="Perks"><button class="btn primary">Add tier</button></form>` : "";
    const m = modal(`<h3>Channel memberships</h3>${rows}${form}`, { cls: "wide", noFocus: true });
    m.el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-tier]"); if (!b) return;
      try {
        if (r.joined_tier_id === b.dataset.tier) await api.del(`/channel/membership/${encodeURIComponent(username)}`);
        else await api.post("/channel/join", { tier_id: b.dataset.tier });
        m.close(); toast("Membership updated");
      } catch (er) { fail(er); }
    });
    const f = $(".v20-tier", m.el);
    if (f) f.addEventListener("submit", async (e) => {
      e.preventDefault(); e.stopPropagation();
      try {
        await api.post("/channel/tiers", { name: f.elements.name.value.trim(), price_cents: Math.round(Number(f.elements.price.value) * 100), perks: f.elements.perks.value.trim() });
        m.close(); membershipModal(username);
      } catch (er) { fail(er); }
    });
  }
  App.actions["v20-join"] = (el, ev) => { if (ev) ev.stopPropagation(); membershipModal(el.dataset.user); };
  const joinBtn = (u) => `<button type="button" class="chip-btn v20-join" data-action="v20-join" data-user="${esc(u)}">Join</button>`;
  /** "Join" next to the Follow button on watch and profile pages, only when the creator has tiers. */
  const hasTiers = new Map();
  function addJoin() {
    if (S.route !== "watch" && S.route !== "u") return;
    $$('#view [data-action="follow"][data-user]').forEach((b) => {
      const u = b.dataset.user;
      if (b.dataset.v20 || b.closest(".w-next, .reel, .cm")) return;
      b.dataset.v20 = "1";
      if (!hasTiers.has(u)) hasTiers.set(u, api.get(`/channel/${encodeURIComponent(u)}/tiers`).then((r) => r.tiers.length > 0).catch(() => false));
      hasTiers.get(u).then((yes) => { if (yes && b.isConnected && !b.parentNode.querySelector(".v20-join")) b.insertAdjacentHTML("afterend", joinBtn(u)); });
    });
  }
  const paint0 = App.paintSettings11;
  App.paintSettings11 = function (box) {
    if (paint0) paint0.apply(this, arguments);
    if (!["creator", "business"].includes(S.user.profile_type) || $(".v20-set", box)) return;
    box.insertAdjacentHTML("beforeend", `<div class="s11-sec v20-set"><button class="set-row" data-action="v20-join" data-user="${esc(S.user.username)}"><span class="grow">Channel memberships</span></button></div>`);
  };

  // ---------- upload options: AI disclosure + members only ----------
  let studio = null;
  const openCreate0 = App.openCreate;
  App.openCreate = function () {
    const r = openCreate0.apply(this, arguments);
    const m = App.topModal(), cap = m && $("#f-cap", m.el);
    if (cap && !$(".v20-up", m.el)) {
      const pro = ["creator", "business"].includes(S.user.profile_type);
      cap.insertAdjacentHTML("afterend", `<div class="v20-up"><label><input type="checkbox" data-v20="ai"> Contains AI-generated media</label>${pro ? '<label><input type="checkbox" data-v20="members"> Members only</label>' : ""}</div>`);
      studio = m.el;
    }
    return r;
  };
  const post1 = api.post;
  api.post = (path, body, opts) => {
    if (path === "/posts/create" && body && studio && studio.isConnected) {
      const ai = $("[data-v20=ai]", studio), mem = $("[data-v20=members]", studio);
      body = { ...body, ...(ai && ai.checked ? { is_ai_generated: true } : {}), ...(mem && mem.checked ? { access_level: "member_only" } : {}) };
    }
    return post1(path, body, opts);
  };

  // ---------- player: disclosure, Jump Ahead, free-tier ad, premium watch time ----------
  const AI_PILL = '<span class="v20-ai">Contains AI-generated media</span>';
  const enhance0 = App.enhancePlayer;
  App.enhancePlayer = function (player, p) {
    const out = enhance0 ? enhance0.apply(this, arguments) : undefined;
    const root = player.el, v = player.video;
    if (p.is_ai_generated) root.insertAdjacentHTML("beforeend", AI_PILL);
    api.get("/playback/" + encodeURIComponent(p.id)).then((info) => {
      if (info.jump_ahead) jumpAhead(root, v, info.jump_ahead);
      if (info.premium) watchTime(v, p.id);
      else if (info.ad) freeAd(root, v, p.id, info.ad);
    }).catch(() => {});
    return out;
  };
  function jumpAhead(root, v, seg) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "v20-jump"; b.textContent = "Jump Ahead ⏭"; b.hidden = true;
    b.setAttribute("data-nodbl", "");
    root.appendChild(b);
    b.addEventListener("click", (e) => { e.stopPropagation(); v.currentTime = seg.end; });
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    v.addEventListener("timeupdate", () => { b.hidden = !(v.currentTime >= seg.start && v.currentTime < seg.end - 0.5); });
  }
  function watchTime(v, id) {
    let played = 0, last = null;
    v.addEventListener("timeupdate", () => {
      const t = v.currentTime;
      if (last !== null && !v.paused && t > last && t - last < 2) played += t - last;
      last = t;
      if (played >= 30) { played = 0; api.post(`/playback/${id}/watch`, { seconds: 30 }).catch(() => {}); }
    });
  }
  /** One 5 s pre-roll for free viewers. The impression is logged only after it was on screen for the full 5 s. */
  function freeAd(root, v, id, ad) {
    let layer = null, done = false;
    const start = () => {
      if (done) return;
      if (layer) { v.pause(); return; }
      if ($(".ad-layer", root)) return;
      v.pause();
      root.insertAdjacentHTML("beforeend", `<div class="ad-layer"><div class="ad-top"><span class="spons">Sponsored</span><span class="ad-t ellipsis">${esc(ad.title)}</span></div>
        ${ad.poster_url ? `<img alt="" src="${esc(ad.poster_url)}" style="width:100%;height:100%;object-fit:contain;background:#000">` : ""}
        <div class="ad-bot">${/^https:\/\//.test(ad.cta_url) ? `<a class="ad-t" href="${esc(ad.cta_url)}" target="_blank" rel="noopener noreferrer">${esc(ad.cta_label || "Learn more")}</a>` : "<span></span>"}<button type="button" class="ad-skip" disabled>Skip in 5</button></div></div>`);
      layer = root.lastElementChild;
      const skip = $(".ad-skip", layer);
      let left = 5;
      const tick = setInterval(() => {
        if (!root.isConnected) { clearInterval(tick); return; }
        left -= 1;
        skip.textContent = left > 0 ? "Skip in " + left : "Skip Ad";
        if (left <= 0) { clearInterval(tick); skip.disabled = false; api.post(`/playback/${id}/impression`, { ad_id: ad.id }).catch(() => {}); }
      }, 1000);
      skip.addEventListener("click", (e) => { e.stopPropagation(); done = true; layer.remove(); v.play().catch(() => {}); });
    };
    v.addEventListener("play", start);
    if (!v.paused) start();
  }
  function reelPills() {
    $$("#reels .reel").forEach((r) => {
      const p = S.postCache.get(r.dataset.id);
      if (p && p.is_ai_generated && !$(".v20-ai", r)) r.insertAdjacentHTML("beforeend", AI_PILL);
    });
  }

  // ---------- one throttled LokaBus observer (route-gated & idle-deferred) ----------
  function scan() {
    if (!S.user) return;
    decorate();
    addJoin();
    if (S.route === "reels") reelPills();
  }
  if (window.LokaBus) {
    window.LokaBus.onDomChange(scan, { pauseOnBusy: true });
    window.LokaBus.onRoute(scan);
  } else {
    let raf = 0;
    const sched = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; scan(); }); };
    new MutationObserver(sched).observe(document.body, { subtree: true, childList: true });
  }
})();
