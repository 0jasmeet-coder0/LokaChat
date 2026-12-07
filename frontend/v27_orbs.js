/* LokaChat v28: Loka Tokens, High-Craft Cosmetics, Shop, Token Shop, Detail Sheets, Quests & You Dock */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  if (!App || !api) return;
  const { $, $$, esc, toast, fail } = App;

  // ============================================================ Vector SVG Icons (zero emojis)
  const svg = (d, w = 18, h = 18, fill = "none", sw = 2) =>
    `<svg width="${w}" height="${h}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

  const I = {
    // Crisp Token diamond-sparkle vector icon
    token: (w = 16) =>
      `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.8"/>
        <path d="M12 5.2L14.1 9.9L18.8 12L14.1 14.1L12 18.8L9.9 14.1L5.2 12L9.9 9.9Z" fill="currentColor"/>
      </svg>`,
    tokenGem: (w = 40) =>
      `<svg width="${w}" height="${w}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="v28gem" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#38BDF8"/><stop offset="50%" stop-color="#818CF8"/><stop offset="100%" stop-color="#EC4899"/>
          </linearGradient>
        </defs>
        <polygon points="32,4 56,18 56,46 32,60 8,46 8,18" fill="url(#v28gem)" stroke="rgba(255,255,255,0.45)" stroke-width="2"/>
        <polygon points="32,10 50,21 50,43 32,54 14,43 14,21" fill="rgba(11,12,16,0.45)"/>
        <path d="M32 16L36.8 27.2L48 32L36.8 36.8L32 48L27.2 36.8L16 32L27.2 27.2Z" fill="#FFFFFF"/>
      </svg>`,
    shop: (w = 18) => svg('<path d="M4 7l1.5-3.5h13L20 7v2a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0V7z"/><path d="M5 11v9h14v-9"/>', w, w),
    quests: (w = 18) => svg('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/>', w, w),
    premium: (w = 18) => svg('<path d="M12 3l2.6 5.5 6 .9-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.4 9.4l6-.9z"/>', w, w),
    settings: (w = 18) => svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', w, w),
    close: (w = 18) => svg('<path d="M18 6L6 18M6 6l12 12"/>', w, w),
    heart: (w = 16, filled = false) => svg('<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>', w, w, filled ? "currentColor" : "none"),
    menu: (w = 18) => svg('<path d="M4 6h16M4 12h16M4 18h16"/>', w, w),
    filter: (w = 16) => svg('<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>', w, w),
    chevRight: (w = 16) => svg('<path d="M9 6l6 6-6 6"/>', w, w),
    eye: (w = 16) => svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', w, w),
    gift: (w = 18) => svg('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5A4.8 4.8 0 0 1 12 8a4.8 4.8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>', w, w),
    check: (w = 14) => svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', w, w, "none", 2.5),
    verified: (w = 14) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="#22C55E" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m8.5 12.5 2.5 2.5 4.5-5" stroke="#0B0C10" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    more: (w = 16) => svg('<circle cx="6" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="18" cy="12" r="1.5" fill="currentColor"/>', w, w),
    userGhost: (w = 28) => svg('<circle cx="12" cy="9" r="4" fill="currentColor" stroke="none"/><path d="M5 20a7 7 0 0 1 14 0" fill="currentColor" stroke="none"/>', w, w),
    spark: (w = 24) => svg('<path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/>', w, w),
    neon_heart: (w = 24) => svg('<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>', w, w, "currentColor"),
    cyber_rocket: (w = 24) => svg('<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/>', w, w),
    loka_crown: (w = 24) => svg('<path d="M3 18h18l-2-10-4 4-3-6-3 6-4-4-2 10z"/>', w, w, "currentColor"),
    crown: (w = 16) => svg('<path d="M3 18h18l-2-10-4 4-3-6-3 6-4-4-2 10z"/>', w, w),
  };

  // ============================================================ State & Wishlist
  const WISH_KEY = () => `loka_wish_${(S.user && S.user.id) || "anon"}`;
  const loadWish = () => { try { return new Set(JSON.parse(localStorage.getItem(WISH_KEY()) || "[]")); } catch (e) { return new Set(); } };
  const saveWish = (set) => { try { localStorage.setItem(WISH_KEY(), JSON.stringify(Array.from(set))); } catch (e) {} };

  const ST = {
    wallet: null,
    catalog: null,
    itemsById: new Map(),
    cosmetics: new Map(),
    uidByName: new Map(),
    pendingUids: new Set(),
    supporters: new Set(),
    wishlist: loadWish(),
    variantPick: new Map(),
    batchTimer: 0,
    spotlightTimers: new Map(), // quest_id -> { sec, timer }
  };

  // ============================================================ High-Craft Multi-Layered Visual Effects
  function itemColors(item, variantId) {
    if (item && item.variants && item.variants.length) {
      const v = item.variants.find((x) => x.id === variantId) || item.variants[0];
      if (v && v.colors) return v.colors;
    }
    return (item && item.style && (item.style.ring || item.style.gradient)) || ["#38BDF8", "#FF2E93"];
  }

  function avatarDecorSvg(item, variantId) {
    if (!item || !item.style) return "";
    const cols = itemColors(item, variantId);
    const c1 = cols[0], c2 = cols[1] || cols[0], c3 = cols[2] || c1;
    const eff = item.style.effect || item.id;
    const anim = item.style.anim || "none";
    const gid = `v28g_${item.id}_${variantId || "d"}`;
    let inner = `
      <defs>
        <linearGradient id="${gid}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${c1}"/><stop offset="50%" stop-color="${c2}"/><stop offset="100%" stop-color="${c3}"/>
        </linearGradient>
        <filter id="${gid}_glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>`;

    if (eff === "sakura_ink") {
      inner += `
        <circle cx="160" cy="160" r="134" fill="none" stroke="#0B0C10" stroke-width="18" opacity=".88"/>
        <path d="M52 210 C22 140, 58 46, 152 30 C235 16, 294 82, 286 168 C280 232, 224 282, 146 286" fill="none" stroke="#18181B" stroke-width="14" stroke-linecap="round"/>
        <path d="M74 242 C32 186, 40 82, 128 42 C202 10, 276 62, 282 142" fill="none" stroke="${c2}" stroke-width="5" stroke-linecap="round" opacity=".85"/>
        <g class="v27-petal" fill="${c2}">
          <ellipse cx="92" cy="48" rx="9" ry="5" transform="rotate(-25 92 48)"/>
          <ellipse cx="222" cy="52" rx="10" ry="5" transform="rotate(32 222 52)"/>
          <ellipse cx="268" cy="118" rx="8" ry="4.5" transform="rotate(68 268 118)"/>
          <ellipse cx="242" cy="246" rx="9" ry="5" transform="rotate(-18 242 246)"/>
          <ellipse cx="64" cy="198" rx="8" ry="4.5" transform="rotate(42 64 198)"/>
          <ellipse cx="144" cy="28" rx="7" ry="4" transform="rotate(12 144 28)"/>
        </g>`;
    } else if (eff === "rose_bearer") {
      inner += `
        <circle cx="62" cy="72" r="34" fill="${c1}" stroke="#0B0C10" stroke-width="5"/>
        <circle cx="62" cy="72" r="18" fill="${c2}" opacity=".75"/>
        <circle cx="258" cy="72" r="34" fill="${c1}" stroke="#0B0C10" stroke-width="5"/>
        <circle cx="258" cy="72" r="18" fill="${c2}" opacity=".75"/>
        <circle cx="160" cy="160" r="134" fill="none" stroke="${c1}" stroke-width="18"/>
        <circle cx="160" cy="160" r="142" fill="none" stroke="#0B0C10" stroke-width="4"/>
        <ellipse cx="160" cy="36" rx="46" ry="20" fill="${c1}"/>
        <circle cx="144" cy="34" r="4.5" fill="#0B0C10"/><circle cx="176" cy="34" r="4.5" fill="#0B0C10"/>
        <ellipse cx="160" cy="40" rx="7" ry="4.5" fill="#0B0C10"/>
        <path d="M142 276 L160 286 L178 276 L178 294 L160 286 L142 294 Z" fill="${c2}" stroke="#0B0C10" stroke-width="3"/>
        <circle cx="72" cy="176" r="11" fill="${c2}" stroke="#0B0C10" stroke-width="3"/>`;
    } else if (eff === "infinite_swirl") {
      inner += `
        <circle cx="160" cy="160" r="138" fill="none" stroke="url(#${gid})" stroke-width="10" filter="url(#${gid}_glow)"/>
        <circle class="v27-inner-spin" cx="160" cy="160" r="148" fill="none" stroke="${c2}" stroke-width="4" stroke-dasharray="44 18 12 18" opacity=".9"/>
        <circle cx="160" cy="160" r="126" fill="none" stroke="${c3}" stroke-width="3" stroke-dasharray="28 24" opacity=".8"/>
        <circle cx="44" cy="86" r="6" fill="#fff"/><circle cx="278" cy="230" r="5" fill="${c2}"/>`;
    } else if (eff === "magic_mists") {
      inner += `
        <circle cx="160" cy="160" r="134" fill="none" stroke="url(#${gid})" stroke-width="11" filter="url(#${gid}_glow)"/>
        <path d="M38 140 C58 46, 178 16, 260 76" fill="none" stroke="${c1}" stroke-width="7" stroke-linecap="round" opacity=".8" filter="url(#${gid}_glow)"/>
        <path d="M282 180 C262 274, 142 304, 60 244" fill="none" stroke="${c2}" stroke-width="7" stroke-linecap="round" opacity=".85" filter="url(#${gid}_glow)"/>`;
    } else if (eff === "star_chart") {
      inner += `
        <rect x="26" y="26" width="268" height="268" rx="34" fill="none" stroke="url(#${gid})" stroke-width="6"/>
        <rect x="34" y="34" width="252" height="252" rx="28" fill="none" stroke="${c1}" stroke-width="2" stroke-dasharray="8 6" opacity=".7"/>
        <circle cx="160" cy="26" r="16" fill="#1E1B4B" stroke="${c1}" stroke-width="3"/>
        <path d="M160 16 L163 23 L170 26 L163 29 L160 36 L157 29 L150 26 L157 23 Z" fill="${c1}"/>
        <g class="v27-twk" fill="${c1}">
          <path d="M44 44 L47 51 L54 54 L47 57 L44 64 L41 57 L34 54 L41 51 Z"/>
          <path d="M276 44 L279 51 L286 54 L279 57 L276 64 L273 57 L266 54 L273 51 Z"/>
          <path d="M276 256 L279 263 L286 266 L279 269 L276 276 L273 269 L266 266 L273 263 Z"/>
        </g>`;
    } else if (eff === "dark_roses") {
      inner += `
        <circle cx="160" cy="160" r="134" fill="none" stroke="url(#${gid})" stroke-width="10" filter="url(#${gid}_glow)"/>
        <g fill="${c1}" stroke="#0B0C10" stroke-width="2.5">
          <circle cx="66" cy="68" r="16"/><circle cx="254" cy="68" r="16"/>
          <circle cx="52" cy="160" r="12"/><circle cx="268" cy="160" r="12"/>
          <circle cx="76" cy="252" r="15"/><circle cx="244" cy="252" r="15"/>
        </g>`;
    } else if (eff === "neon_cat") {
      inner += `
        <path d="M52 104 L42 28 L108 62 Z" fill="${c1}" stroke="#0B0C10" stroke-width="5"/>
        <path d="M268 104 L278 28 L212 62 Z" fill="${c2}" stroke="#0B0C10" stroke-width="5"/>
        <circle cx="160" cy="160" r="134" fill="none" stroke="url(#${gid})" stroke-width="14" filter="url(#${gid}_glow)"/>`;
    } else if (eff === "snow_flurries") {
      inner += `
        <circle cx="160" cy="160" r="134" fill="none" stroke="url(#${gid})" stroke-width="12" filter="url(#${gid}_glow)"/>
        <circle cx="160" cy="160" r="144" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="4 14" opacity=".85"/>`;
    } else {
      inner += `<circle cx="160" cy="160" r="134" fill="none" stroke="url(#${gid})" stroke-width="10" filter="url(#${gid}_glow)"/>`;
      if (anim === "orbit" || anim === "spin") {
        inner += `<circle cx="160" cy="26" r="10" fill="${c2}"/><circle cx="160" cy="294" r="7" fill="${c1}"/>
          <circle cx="160" cy="160" r="144" fill="none" stroke="${c2}" stroke-width="3" stroke-dasharray="28 18" opacity=".7"/>`;
      } else if (anim === "trace" || anim === "glitch") {
        inner += `<circle cx="160" cy="160" r="144" fill="none" stroke="${c1}" stroke-width="4" stroke-dasharray="16 10 6 10"/>`;
      } else if (anim === "shine" || anim === "rift") {
        inner += `<path d="M160 12 L168 38 L194 46 L168 54 L160 80 L152 54 L126 46 L152 38 Z" fill="${c1}"/>`;
      }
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

  function nameplateArtSvg(item) {
    const eff = (item && item.style && item.style.effect) || "";
    const g = (item && item.style && item.style.gradient) || ["#1E293B", "#38BDF8"];
    if (eff === "np_globe" || eff === "np_europe") {
      return `<svg class="v27-np-art" viewBox="0 0 320 64" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="np_${esc(item.id)}" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#111318"/><stop offset="55%" stop-color="${g[1]}" stop-opacity=".65"/><stop offset="100%" stop-color="${g[2] || g[1]}" stop-opacity=".85"/></linearGradient></defs>
        <rect width="320" height="64" fill="url(#np_${esc(item.id)})"/>
        <circle cx="272" cy="32" r="24" fill="#38BDF8" stroke="rgba(255,255,255,.35)" stroke-width="2"/>
        <path d="M258 24 Q272 16 286 28 Q276 42 262 38 Z" fill="#22C55E"/>
        <path d="M270 32 L280 28 L284 36 L274 40 Z" fill="#EF4444"/>
      </svg>`;
    }
    if (eff === "np_yule_cat") {
      return `<svg class="v27-np-art" viewBox="0 0 320 64" preserveAspectRatio="none" aria-hidden="true">
        <rect width="320" height="64" fill="linear-gradient(90deg,#0F172A,#1E293B)"/>
        <circle cx="250" cy="18" r="2" fill="#fff"/><circle cx="290" cy="12" r="2.5" fill="#BAE6FD"/><circle cx="210" cy="24" r="1.5" fill="#fff"/>
        <circle cx="274" cy="38" r="14" fill="#0B0C10"/><path d="M262 30 L264 18 L272 26 Z M286 30 L284 18 L276 26 Z" fill="#0B0C10"/>
        <circle cx="269" cy="36" r="2.2" fill="#FACC15"/><circle cx="279" cy="36" r="2.2" fill="#FACC15"/>
        <path d="M264 46 Q274 52 284 46" stroke="#EF4444" stroke-width="3" fill="none"/>
      </svg>`;
    }
    return `<svg class="v27-np-art" viewBox="0 0 320 64" preserveAspectRatio="none" aria-hidden="true">
      <circle cx="266" cy="32" r="22" fill="${g[2] || g[1]}" opacity=".35"/>
      <circle cx="266" cy="32" r="11" fill="#0B0C10" stroke="${g[1]}" stroke-width="2.5"/>
      <circle cx="230" cy="18" r="2" fill="#fff" opacity=".8"/><circle cx="295" cy="46" r="2.5" fill="#fff" opacity=".7"/>
    </svg>`;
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

  // ============================================================ Catalog + Wallet + Cosmetics Sync
  async function ensureCatalog() {
    if (ST.catalog) return ST.catalog;
    try {
      const r = await api.get("/v27/shop/catalog");
      ST.catalog = r;
      ST.wallet = r.wallet;
      ST.itemsById.clear();
      (r.items || []).forEach((it) => ST.itemsById.set(it.id, it));
      updateBalanceUI();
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
      updateBalanceUI();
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
      el.insertAdjacentHTML("beforeend", avatarDecorSvg(item, ST.variantPick.get(item.id)));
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
    const youAv = $(".prof-head .avatar, .you-head .avatar, .p11-av .avatar");
    if (youAv) applyDecorToAvatar(youAv, S.user.id);

    // 3. 16:5 Profile Banner / Nameplate
    const profHead = $(".prof-head, .you-head, .p11");
    if (profHead && !$(".v27-banner", profHead)) {
      const uname = ($("[data-user]", profHead)?.dataset.user) || S.user.username;
      const uid = ST.uidByName.get(uname) || S.user.id;
      const c = ST.cosmetics.get(uid);
      const bn = c && c.banner_id ? ST.itemsById.get(c.banner_id) : null;
      if (bn) profHead.insertAdjacentHTML("afterbegin", bannerHtml(bn));
    }

    // 4. Chat header banner / nameplate
    const convHead = $(".conv-head");
    if (convHead && !$(".v27-chat-banner", convHead)) {
      const myC = ST.cosmetics.get(S.user.id);
      const bn = myC && myC.banner_id ? ST.itemsById.get(myC.banner_id) : null;
      if (bn) convHead.insertAdjacentHTML("afterbegin", bannerHtml(bn, "v27-chat-banner"));
    }

    // 5. Chat list rows: Nameplate background when peer has a nameplate equipped
    $$(".chat-item").forEach((row) => {
      const uid = row.dataset.uid || (row.dataset.user ? ST.uidByName.get(row.dataset.user) : null);
      if (!uid || row.dataset.v27NpDone) return;
      const c = ST.cosmetics.get(uid);
      if (!c) return;
      const bn = c.banner_id ? ST.itemsById.get(c.banner_id) : null;
      if (bn && bn.ui_kind === "nameplate") {
        row.dataset.v27NpDone = "1";
        row.classList.add("v27-has-np");
        const g = (bn.style && bn.style.gradient) || ["#1E293B", "#38BDF8"];
        row.insertAdjacentHTML("afterbegin", `<div class="v27-np-bg" style="background-image:linear-gradient(120deg,${g.join(",")})"></div>`);
      }
    });

    // 6. #v23-tray 24h Note clouds (@property conic-gradient + corner SVG topper)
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

  // ============================================================ Home Top Bar Cleanup + You Page Card & Floating Dock
  function cleanTopbarPill() {
    $$("#topbar .v27-orb-pill").forEach((el) => el.remove());
  }

  function updateBalanceUI() {
    cleanTopbarPill();
    const bal = ST.wallet ? ST.wallet.balance : 0;
    const cardNum = $("#v27-you-bal-num");
    if (cardNum) cardNum.textContent = App.num(bal);
    $$("[data-v27-bal]").forEach((el) => { el.textContent = App.num(bal); });
  }

  function injectYouUI() {
    cleanTopbarPill();
    if (!S.user) return;
    // 1. Token Balance Card inside #you-head
    const youHead = $("#you-head");
    if (youHead && !$("#v27-you-tok-card", youHead)) {
      const bal = ST.wallet ? ST.wallet.balance : 0;
      const card = document.createElement("div");
      card.id = "v27-you-tok-card";
      card.className = "v27-tok-card";
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.innerHTML = `<span class="lbl">Token Balance</span><span class="v27-tok-pill">${I.token(16)}<span id="v27-you-bal-num">${App.num(bal)}</span></span>`;
      card.addEventListener("click", () => openShop("token_shop"));
      youHead.appendChild(card);
    }

    // 2. Floating Action Pill Dock (Quests, Shop, Premium, Settings) anchored above #bottomnav on You page
    if (!$("#v27-you-dock")) {
      const dock = document.createElement("nav");
      dock.id = "v27-you-dock";
      dock.className = "v27-you-dock";
      dock.setAttribute("aria-label", "Profile quick actions");
      dock.innerHTML = `
        <button type="button" class="v27-dock-btn" data-dock="quests">${I.quests(20)}<span>Quests</span></button>
        <button type="button" class="v27-dock-btn" data-dock="shop">${I.shop(20)}<i class="v27-dock-dot"></i><span>Shop</span></button>
        <button type="button" class="v27-dock-btn" data-dock="premium">${I.premium(20)}<span>Premium</span></button>
        <button type="button" class="v27-dock-btn" data-dock="settings">${I.settings(20)}<span>Settings</span></button>`;
      dock.addEventListener("click", (e) => {
        const b = e.target.closest("[data-dock]");
        if (!b) return;
        const k = b.dataset.dock;
        if (k === "quests") openQuests();
        else if (k === "shop") openShop("main");
        else if (k === "premium") openPremiumQuick();
        else if (k === "settings" && App.actions["open-settings"]) App.actions["open-settings"]();
      });
      document.body.appendChild(dock);
    }
  }

  // ============================================================ Sheet Helper
  const sheets = [];
  function openSheet(render, opts = {}) {
    const root = $("#modal-root"); if (!root) return null;
    const scrim = document.createElement("div");
    scrim.className = `v27-scrim${opts.stack ? " stack2" : ""}`;
    scrim.innerHTML = `<div class="modal sheet11 v27-sheet" role="dialog" aria-modal="true"><div class="v27-sb"></div></div>`;
    const body = $(".v27-sb", scrim);
    const close = () => {
      const i = sheets.indexOf(h); if (i < 0) return;
      sheets.splice(i, 1); scrim.remove(); if (opts.onClose) opts.onClose();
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

  // ============================================================ Shop Card Thumbnail Renderer
  function cardPreviewHtml(it) {
    const u = S.user || {};
    const uk = it.ui_kind || it.kind;
    if (uk === "premium_pass") {
      return `<div style="display:grid;place-items:center;width:100%;height:100%;background:radial-gradient(circle,rgba(129,140,248,.28),transparent 70%)">${I.tokenGem(56)}</div>`;
    }
    if (uk === "nameplate") {
      const g = (it.style && it.style.gradient) || ["#1E293B", "#38BDF8"];
      return `<div class="v27-mini-np">
        <div class="v27-mini-np-ghost"><i></i><b></b></div>
        <div class="v27-np-row" style="background-image:linear-gradient(120deg,${g.join(",")});padding:6px 8px">
          ${nameplateArtSvg(it)}
          <span style="width:20px;height:20px;border-radius:50%;background:rgba(255,255,255,.25);display:grid;place-items:center;flex:none">${I.userGhost(12)}</span>
          <span style="height:7px;width:44px;border-radius:4px;background:rgba(255,255,255,.85)"></span>
        </div>
        <div class="v27-mini-np-ghost"><i></i><b></b></div>
      </div>`;
    }
    if (uk === "bundle") {
      const firstId = (it.bundle_items && it.bundle_items[0]) || null;
      const firstIt = firstId ? ST.itemsById.get(firstId) : null;
      return `<div style="display:flex;align-items:center;justify-content:center;gap:6px;width:100%;height:100%">
        <div class="v27-mini-av" style="width:62px;height:62px">${I.userGhost(24)}${firstIt ? avatarDecorSvg(firstIt) : ""}</div>
      </div>`;
    }
    if (uk === "note_decor") {
      const cols = (it.style && it.style.bubble) || ["#38BDF8", "#FF2E93"];
      return `<div style="padding:10px 14px;border-radius:16px;background:#181B22;border:2px solid ${cols[1] || cols[0]};font-size:12px;font-weight:700;color:#fff;position:relative;box-shadow:0 0 16px ${cols[0]}55">24h Note${noteTopperSvg(it)}</div>`;
    }
    // Avatar Effect
    return `<div class="v27-mini-av">${I.userGhost(26)}${avatarDecorSvg(it, ST.variantPick.get(it.id))}</div>`;
  }

  function shopCardHtml(it, showTokenTag = false) {
    const wished = ST.wishlist.has(it.id);
    const swatches = (it.variants || []).map((v) => `<i style="background:${esc(v.swatch)}"></i>`).join("");
    const statusTxt = it.equipped ? "Equipped" : it.owned ? "Owned" : "";
    return `<div class="v27-card ${it.owned ? "owned" : ""}" data-item="${esc(it.id)}">
      <div class="v27-card-top">
        ${showTokenTag || it.token_exclusive ? `<span class="v27-tok-tag">${I.token(15)}</span>` : ""}
        <button type="button" class="v27-wish-btn ${wished ? "on" : ""}" data-wish="${esc(it.id)}" aria-label="Wishlist">${I.heart(15, wished)}</button>
        ${cardPreviewHtml(it)}
      </div>
      <div class="v27-card-title">${esc(it.name)}</div>
      <div class="v27-card-foot">
        <div class="v27-card-bar">${statusTxt ? esc(statusTxt) : `${I.token(11)}<span style="margin-left:4px">${App.num(it.price)}</span>`}</div>
        ${swatches ? `<div class="v27-swatches">${swatches}</div>` : ""}
      </div>
    </div>`;
  }

  // ============================================================ Item Detail Slide-Down Sheet (Screenshots 2, 4, 6, 9)
  function openItemDetail(itemId, onUpdated) {
    const it = ST.itemsById.get(itemId);
    if (!it) return;
    const uk = it.ui_kind || it.kind;
    let selectedBundleIdx = 0;

    openSheet((body, h) => {
      const render = () => {
        const w = ST.wallet || { balance: 0, equipped: {} };
        const u = S.user || {};
        const wished = ST.wishlist.has(it.id);
        const curVar = ST.variantPick.get(it.id) || (it.variants && it.variants[0] && it.variants[0].id);
        const varObj = it.variants ? (it.variants.find((v) => v.id === curVar) || it.variants[0]) : null;
        const pfpInner = u.avatar_url ? `<img src="${esc(u.avatar_url)}" alt="">` : esc((u.username || "U").charAt(0).toUpperCase());

        let stageHtml = "";
        let extraMeta = "";
        let primaryLabel = "Buy Decoration";

        if (uk === "premium_pass") {
          primaryLabel = "";
          stageHtml = `
            <div class="v27-pass-card">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span class="v27-pass-badge">${I.token(13)} TOKEN EXCLUSIVE</span>
                <button type="button" class="v27-wish-btn ${wished ? "on" : ""}" style="position:static" data-dwish>${I.heart(16, wished)}</button>
              </div>
              <div class="v27-pass-brand">LOKA PREMIUM</div>
              <div class="v27-pass-list">
                <div>${I.check(15)}<span>Custom effects anywhere</span></div>
                <div>${I.check(15)}<span>Custom profiles &amp; banners</span></div>
                <div>${I.check(15)}<span>1GB Uploads</span></div>
                <div>${I.check(15)}<span>HD video streaming</span></div>
                <div>${I.check(15)}<span>1.2x Quest Tokens &amp; app themes!</span></div>
              </div>
            </div>`;
        } else if (uk === "nameplate") {
          primaryLabel = "Buy Nameplate";
          const g = (it.style && it.style.gradient) || ["#1E293B", "#38BDF8"];
          stageHtml = `
            <div class="v27-dt-stage" style="padding:18px 14px">
              <div class="v27-dt-actions-top">
                <button type="button" class="v27-wish-btn ${wished ? "on" : ""}" style="position:static" data-dwish>${I.heart(16, wished)}</button>
              </div>
              <div class="v27-np-preview-box" style="margin-top:24px">
                <div class="v27-np-sec">Admins — 3</div>
                <div class="v27-np-member"><div class="av" style="background:#22C55E;color:#0B0C10">P</div><span>Phibi</span></div>
                <div class="v27-np-row" style="background-image:linear-gradient(120deg,${g.join(",")})">
                  ${nameplateArtSvg(it)}
                  <div class="v27-np-member" style="padding:0"><div class="av">${pfpInner}</div><span class="v27-np-name">${esc(u.display_name || u.username || "You")}</span></div>
                </div>
                <div class="v27-np-member"><div class="av" style="background:#EC4899;color:#fff">L</div><span>Locke</span></div>
                <div class="v27-np-sec">Online — 12</div>
              </div>
            </div>`;
        } else if (uk === "bundle") {
          primaryLabel = "Buy Bundle";
          const bItems = (it.bundle_items || []).map((bid) => ST.itemsById.get(bid)).filter(Boolean);
          const activeSub = bItems[selectedBundleIdx] || bItems[0];
          const subPreview = activeSub
            ? (activeSub.ui_kind === "nameplate"
              ? `<div class="v27-np-row" style="width:100%;background-image:linear-gradient(120deg,${(activeSub.style.gradient || ["#1E293B", "#38BDF8"]).join(",")})">${nameplateArtSvg(activeSub)}<div class="v27-np-member" style="padding:0"><div class="av">${pfpInner}</div><span class="v27-np-name">${esc(u.display_name || u.username || "You")}</span></div></div>`
              : activeSub.kind === "banner"
                ? bannerHtml(activeSub)
                : `<div class="v27-dt-av">${pfpInner}${avatarDecorSvg(activeSub)}</div>`)
            : "";
          stageHtml = `
            <div class="v27-dt-stage">
              <div class="v27-dt-actions-top">
                <button type="button" class="v27-icon-btn" data-dpv aria-label="Preview">${I.eye(17)}</button>
                <button type="button" class="v27-wish-btn ${wished ? "on" : ""}" style="position:static" data-dwish>${I.heart(16, wished)}</button>
              </div>
              ${subPreview}
            </div>`;
          extraMeta = `
            <div style="font-size:13px;color:var(--v27-mut);margin-top:4px">Bundle includes ${bItems.length} items</div>
            <div class="v27-bundle-thumbs">
              ${bItems.map((sub, idx) => `<button type="button" class="v27-bthumb ${idx === selectedBundleIdx ? "on" : ""}" data-bidx="${idx}">${cardPreviewHtml(sub)}</button>`).join("")}
            </div>
            ${activeSub ? `<div style="font-size:13px;color:#fff;font-weight:700">${esc(activeSub.name)} <span style="color:var(--v27-mut);font-weight:500">- ${activeSub.ui_kind === "nameplate" ? "Nameplate" : activeSub.kind === "banner" ? "Profile Banner" : activeSub.kind === "note_decor" ? "Note Effect" : "Avatar Effect"}</span></div>` : ""}`;
        } else {
          stageHtml = `
            <div class="v27-dt-stage">
              <div class="v27-dt-actions-top">
                <button type="button" class="v27-icon-btn" data-dpv aria-label="Preview">${I.eye(17)}</button>
                <button type="button" class="v27-wish-btn ${wished ? "on" : ""}" style="position:static" data-dwish>${I.heart(16, wished)}</button>
              </div>
              <div class="v27-dt-av">${pfpInner}${uk === "note_decor" ? "" : avatarDecorSvg(it, curVar)}</div>
              ${uk === "note_decor" ? `<div class="v27-pv-note" style="margin-top:14px;border-color:${(it.style.bubble || [])[1] || "#38BDF8"}">24h Note Preview${noteTopperSvg(it)}</div>` : ""}
            </div>`;
          if (it.variants && it.variants.length) {
            extraMeta = `
              <div style="font-size:13px;font-weight:700;color:#fff">Option <span style="color:var(--v27-mut);font-weight:500;margin-left:6px">${esc(varObj.label)}</span></div>
              <div class="v27-var-row">
                ${it.variants.map((v) => `<button type="button" class="v27-var-dot ${v.id === curVar ? "on" : ""}" style="background:${esc(v.swatch)}" data-var="${esc(v.id)}" aria-label="${esc(v.label)}"></button>`).join("")}
              </div>`;
          }
        }

        const desc = uk === "premium_pass"
          ? "A taste of the good life! Boosts all quest rewards by 1.2x."
          : uk === "nameplate"
            ? "Make your name stand out in servers and chats."
            : uk === "bundle"
              ? ""
              : "Give your avatar a new look.";

        let ctaHtml = "";
        if (it.equipped) {
          ctaHtml = `<div class="v27-cta-stack"><button type="button" class="v27-btn-primary" data-duneq>Unequip</button></div>`;
        } else if (it.owned && uk !== "premium_pass") {
          ctaHtml = `<div class="v27-cta-stack"><button type="button" class="v27-btn-primary" data-deq>Equip Now</button></div>`;
        } else if (uk === "premium_pass") {
          const canAfford = w.balance >= it.price;
          ctaHtml = `<div class="v27-cta-stack"><button type="button" class="v27-btn-redeem" data-dbuy ${canAfford ? "" : "disabled"}>Redeem ${I.token(15)} ${App.num(it.price)}</button></div>`;
        } else {
          const canAfford = w.balance >= it.price;
          ctaHtml = `
            <div class="v27-cta-stack">
              <div class="v27-cta-row">
                <button type="button" class="v27-btn-primary" data-dbuy ${canAfford ? "" : "disabled"}>${esc(primaryLabel)}</button>
                <button type="button" class="v27-btn-gift" data-dgift aria-label="Gift">${I.gift(18)}</button>
              </div>
              <button type="button" class="v27-btn-redeem" data-dbuy ${canAfford ? "" : "disabled"}>Redeem ${I.token(15)} ${App.num(it.price)}</button>
            </div>`;
        }

        body.innerHTML = `
          ${stageHtml}
          <div>
            <h3 style="margin:6px 0 4px;font-size:20px;font-weight:800;color:#fff">${esc(it.name)}${varObj ? ` (${esc(varObj.label)})` : ""}</h3>
            ${desc ? `<p style="margin:0;font-size:13.5px;color:var(--v27-mut)">${esc(desc)}</p>` : ""}
          </div>
          ${extraMeta}
          ${ctaHtml}`;
      };
      render();

      body.addEventListener("click", async (e) => {
        if (e.target.closest("[data-dwish]")) {
          if (ST.wishlist.has(it.id)) ST.wishlist.delete(it.id); else ST.wishlist.add(it.id);
          saveWish(ST.wishlist);
          render();
          if (onUpdated) onUpdated();
          return;
        }
        const vb = e.target.closest("[data-var]");
        if (vb) { ST.variantPick.set(it.id, vb.dataset.var); render(); return; }
        const bb = e.target.closest("[data-bidx]");
        if (bb) { selectedBundleIdx = Number(bb.dataset.bidx) || 0; render(); return; }
        if (e.target.closest("[data-dgift]")) { toast("Pick a recipient in chat or on a video to send a gift"); return; }
        const buy = e.target.closest("[data-dbuy]");
        if (buy) {
          buy.disabled = true;
          try {
            await api.post("/v27/shop/buy", { item_id: it.id });
            ST.catalog = null; await ensureCatalog();
            toast(uk === "premium_pass" ? "Premium Pass activated!" : "Redeemed!");
            h.close();
            if (onUpdated) onUpdated();
          } catch (err) { fail(err); buy.disabled = false; }
          return;
        }
        const eq = e.target.closest("[data-deq]");
        if (eq) {
          eq.disabled = true;
          try {
            await api.post("/v27/shop/equip", { item_id: it.id });
            ST.catalog = null; await ensureCatalog();
            applyCosmetics();
            toast("Equipped!");
            h.close();
            if (onUpdated) onUpdated();
          } catch (err) { fail(err); eq.disabled = false; }
          return;
        }
        const uneq = e.target.closest("[data-duneq]");
        if (uneq) {
          uneq.disabled = true;
          try {
            await api.post("/v27/shop/equip", { item_id: null, slot: it.kind === "bundle" ? "avatar_decor" : it.kind });
            ST.catalog = null; await ensureCatalog();
            applyCosmetics();
            toast("Unequipped");
            h.close();
            if (onUpdated) onUpdated();
          } catch (err) { fail(err); uneq.disabled = false; }
        }
      });
    }, { stack: true });
  }

  async function openPremiumQuick() {
    await ensureCatalog();
    if (ST.itemsById.has("pass_3d")) openItemDetail("pass_3d");
    else openShop("token_shop");
  }

  // ============================================================ Shop Sheet (Main Shop + Token Shop, Screenshots 5, 7, 8, 10)
  const COLLECTIONS = [
    { id: "ink_sakura", title: "Etched in Ink", sub: "Sumi-e brushes & sakura petals", g: ["#18181B", "#3F3F46", "#EC4899"] },
    { id: "cosmic", title: "Cosmic & Mystics", sub: "Star charts, swirls & auroras", g: ["#1E1B4B", "#4F46E5", "#A855F7"] },
    { id: "cozy_fantasy", title: "Cozy & Fantasy", sub: "Rose bearers, mooncaps & autumn", g: ["#4C0519", "#BE185D", "#F472B6"] },
    { id: "winter", title: "12 Days of Winter", sub: "Snow flurries & cozy cats", g: ["#0C4A6E", "#0284C7", "#38BDF8"] },
    { id: "world", title: "World Nameplates", sub: "Stand out in chats & member lists", g: ["#064E3B", "#0F766E", "#3B82F6"] },
  ];

  async function openShop(initialMode = "main") {
    await ensureCatalog();
    await refreshWallet();
    let mode = initialMode; // "main" | "token_shop"
    let catFilter = "all";
    let showCats = false;
    let wishlistOnly = false;

    openSheet((body, h) => {
      const render = () => {
        const w = ST.wallet || { balance: 0 };
        const items = (ST.catalog && ST.catalog.items) || [];
        let list = items;
        if (wishlistOnly) list = list.filter((it) => ST.wishlist.has(it.id));

        let innerHtml = "";
        if (mode === "token_shop") {
          const tokItems = list.filter((it) => it.token_exclusive || it.ui_kind === "premium_pass");
          innerHtml = `
            <div class="v27-tok-hero">
              <div style="flex:1;min-width:0">
                <h4>EARN THROUGH QUESTS.<br>SPEND IN THE SHOP.</h4>
                <p>Unlock passes, nameplates &amp; effects with your Tokens.</p>
                <button type="button" class="v27-earn-btn" data-go-quests>Earn Tokens</button>
              </div>
              <div style="flex:none">${I.tokenGem(74)}</div>
            </div>
            <div class="v27-sgrid">
              ${tokItems.map((it) => shopCardHtml(it, true)).join("")}
            </div>`;
        } else if (catFilter !== "all" || wishlistOnly) {
          const filtered = list.filter((it) => catFilter === "all" || (it.ui_kind || it.kind) === catFilter);
          innerHtml = filtered.length
            ? `<div class="v27-sgrid">${filtered.map((it) => shopCardHtml(it)).join("")}</div>`
            : `<p style="text-align:center;color:var(--v27-mut);padding:28px 0">No items in this view yet.</p>`;
        } else {
          innerHtml = COLLECTIONS.map((col) => {
            const cItems = list.filter((it) => it.collection === col.id);
            if (!cItems.length) return "";
            return `
              <div class="v27-col-banner" data-col="${esc(col.id)}" style="background:linear-gradient(125deg,${col.g.join(",")})">
                <div class="v27-col-meta"><b>${esc(col.title)}</b><small>${esc(col.sub)}</small></div>
                <span class="v27-col-arrow">${I.chevRight(16)}</span>
              </div>
              <div class="v27-sgrid">${cItems.map((it) => shopCardHtml(it)).join("")}</div>`;
          }).join("");
        }

        body.innerHTML = `
          <div class="v27-topbar">
            <div class="v27-tb-l">
              <button type="button" class="v27-icon-btn" data-close-s aria-label="Close">${I.close(18)}</button>
              <span class="v27-title">${I.shop(18)}<span>${mode === "token_shop" ? "Tokens" : "Shop"}</span></span>
            </div>
            <div class="v27-tb-r">
              <button type="button" class="v27-bal-chip" data-toggle-mode title="Token Shop">${I.token(15)}<span data-v27-bal>${App.num(w.balance)}</span></button>
              <button type="button" class="v27-icon-btn ${wishlistOnly ? "active" : ""}" data-toggle-wish aria-label="Wishlist">${I.heart(17, wishlistOnly)}</button>
              <button type="button" class="v27-icon-btn" data-toggle-cats aria-label="Categories">${I.menu(18)}</button>
            </div>
          </div>
          ${showCats ? `<div class="v27-cat-bar">
            ${[["all", "All"], ["bundle", "Bundles"], ["avatar_decor", "Avatar Effects"], ["nameplate", "Nameplates"], ["note_decor", "Note Effects"], ["token_shop", "Token Shop"]].map(([k, l]) =>
              `<button type="button" data-cat="${k}" class="${(k === "token_shop" && mode === "token_shop") || (mode === "main" && catFilter === k) ? "on" : ""}">${l}</button>`
            ).join("")}
          </div>` : ""}
          ${innerHtml}`;
      };
      render();

      body.addEventListener("click", (e) => {
        if (e.target.closest("[data-close-s]")) { h.close(); return; }
        if (e.target.closest("[data-toggle-mode]")) { mode = mode === "token_shop" ? "main" : "token_shop"; render(); return; }
        if (e.target.closest("[data-toggle-wish]")) { wishlistOnly = !wishlistOnly; render(); return; }
        if (e.target.closest("[data-toggle-cats]")) { showCats = !showCats; render(); return; }
        if (e.target.closest("[data-go-quests]")) { h.close(); openQuests(); return; }
        const cb = e.target.closest("[data-cat]");
        if (cb) {
          const k = cb.dataset.cat;
          if (k === "token_shop") { mode = "token_shop"; }
          else { mode = "main"; catFilter = k; }
          render();
          return;
        }
        const wb = e.target.closest("[data-wish]");
        if (wb) {
          e.stopPropagation();
          const id = wb.dataset.wish;
          if (ST.wishlist.has(id)) ST.wishlist.delete(id); else ST.wishlist.add(id);
          saveWish(ST.wishlist);
          render();
          return;
        }
        const card = e.target.closest("[data-item]");
        if (card) { openItemDetail(card.dataset.item, render); }
      });
    });
  }

  // ============================================================ Quests Slide-Down Sheet (Screenshot 1)
  function questCoverArt(q) {
    const cover = q.cover || q.period || "daily";
    const pal = cover === "spotlight_neon"
      ? ["#1E1B4B", "#0F172A", "#22C55E"]
      : cover === "spotlight_arcade"
        ? ["#0C4A6E", "#1E293B", "#38BDF8"]
        : cover === "weekly"
          ? ["#3B0764", "#1E1B4B", "#A855F7"]
          : ["#0F172A", "#1E293B", "#5865F2"];
    return `<svg class="v27-qart" viewBox="0 0 360 202" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="qg_${esc(q.id)}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${pal[0]}"/><stop offset="60%" stop-color="${pal[1]}"/><stop offset="100%" stop-color="${pal[2]}" stop-opacity=".65"/></linearGradient></defs>
      <rect width="360" height="202" fill="url(#qg_${esc(q.id)})"/>
      <circle cx="290" cy="48" r="68" fill="${pal[2]}" opacity=".22"/>
      <circle cx="70" cy="148" r="54" fill="#5865F2" opacity=".18"/>
      <text x="20" y="96" fill="rgba(255,255,255,0.92)" font-size="22" font-weight="900" font-family="system-ui,sans-serif">${esc((q.tag || "LOKACHAT QUEST").split(" ")[0])}</text>
      <text x="20" y="120" fill="rgba(255,255,255,0.58)" font-size="12" font-weight="700" font-family="system-ui,sans-serif">${esc(q.promoter || "LokaChat Spotlight")}</text>
    </svg>`;
  }

  async function openQuests() {
    await ensureCatalog();
    await refreshWallet();
    let questsData = null;
    try { questsData = await api.get("/v27/quests"); } catch (e) {}
    let periodFilter = "all";

    openSheet((body, h) => {
      const render = () => {
        const w = ST.wallet || { balance: 0 };
        const qs = ((questsData && questsData.quests) || []).filter((q) => periodFilter === "all" || q.period === periodFilter);
        body.innerHTML = `
          <div class="v27-topbar">
            <div class="v27-tb-l">
              <button type="button" class="v27-icon-btn" data-close-q aria-label="Close">${I.close(18)}</button>
              <span class="v27-title">${I.quests(18)}<span>Quests</span></span>
            </div>
            <div class="v27-tb-r">
              <button type="button" class="v27-bal-chip" data-open-tshop>${I.token(15)}<span data-v27-bal>${App.num(w.balance)}</span></button>
              <button type="button" class="v27-icon-btn blurple" data-qfilter aria-label="Filter quests">${I.filter(16)}</button>
            </div>
          </div>

          <div class="v27-lt-banner">
            <b>Limited-Time Quests</b>
            <span>Quick chances to earn tokens show up here. Check back soon.</span>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between">
            <h3 style="margin:0;font-size:17px;font-weight:800;color:#fff">Quests</h3>
            <span style="font-size:12px;color:var(--v27-mut)">Streak: ${(questsData && questsData.streak && questsData.streak.count) || 0}d</span>
          </div>

          ${qs.map((q) => {
            const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
            const st = ST.spotlightTimers.get(q.id);
            const priText = q.claimed
              ? "Claimed"
              : q.claimable
                ? "Claim"
                : st
                  ? `Watch ${st.sec}s`
                  : q.spotlight
                    ? `Watch ${q.target}s`
                    : `${q.progress}/${q.target}`;
            return `<div class="v27-qcard">
              <div class="v27-qcover">
                ${questCoverArt(q)}
                <div class="v27-qmeta">
                  <span class="v27-qprom">Promoted by ${I.verified(14)} <b>${esc(q.promoter || "LokaChat")}</b></span>
                  <span>${esc(q.ends || "")}</span>
                </div>
              </div>
              <div class="v27-qbody">
                <div class="v27-qgem">${I.tokenGem(38)}</div>
                <div class="v27-qinfo">
                  <span class="v27-qtag">${esc(q.tag || q.period)}</span>
                  <div class="v27-qreward">
                    <span>Claim ${I.token(14)} ${App.num(q.reward_with_bonus)}</span>
                    <button type="button" class="v27-unlock-pill" data-unlock-mult>Unlock 1.2x</button>
                  </div>
                  <div class="v27-qdesc">${esc(q.title)}</div>
                  <div class="v27-qprog-bar"><i style="width:${pct}%"></i></div>
                </div>
              </div>
              <div class="v27-qacts">
                <button type="button" class="v27-qbtn-sec" data-qcta="${esc(q.id)}">${esc(q.cta || "Open")}</button>
                <button type="button" class="v27-qbtn-pri" data-qpri="${esc(q.id)}" ${q.claimed || (!q.claimable && !q.spotlight) ? "disabled" : ""}>${esc(priText)}</button>
                <button type="button" class="v27-qbtn-more" aria-label="More">${I.more(16)}</button>
              </div>
            </div>`;
          }).join("")}`;
      };
      render();

      body.addEventListener("click", async (e) => {
        if (e.target.closest("[data-close-q]")) { h.close(); return; }
        if (e.target.closest("[data-open-tshop]")) { h.close(); openShop("token_shop"); return; }
        if (e.target.closest("[data-unlock-mult]")) { openPremiumQuick(); return; }
        if (e.target.closest("[data-qfilter]")) {
          periodFilter = periodFilter === "all" ? "daily" : periodFilter === "daily" ? "weekly" : "all";
          toast(`Filter: ${periodFilter}`);
          render();
          return;
        }
        const cta = e.target.closest("[data-qcta]");
        if (cta) {
          const q = ((questsData && questsData.quests) || []).find((x) => x.id === cta.dataset.qcta);
          h.close();
          if (q && q.id === "d_scroll_reels") App.go("/reels");
          else if (q && q.id === "d_send_chats") App.go("/messages");
          else App.go("/home");
          return;
        }
        const pri = e.target.closest("[data-qpri]");
        if (pri) {
          const qid = pri.dataset.qpri;
          const q = ((questsData && questsData.quests) || []).find((x) => x.id === qid);
          if (!q || q.claimed) return;
          if (q.claimable) {
            pri.disabled = true;
            try {
              const r = await api.post("/v27/claim", { quest_id: qid });
              toast(`+${r.reward} Tokens claimed!`);
              questsData = await api.get("/v27/quests");
              await refreshWallet();
              render();
            } catch (err) { fail(err); pri.disabled = false; }
            return;
          }
          if (q.spotlight && !ST.spotlightTimers.has(qid)) {
            let sec = q.target || 30;
            const entry = {
              sec,
              timer: setInterval(async () => {
                entry.sec -= 1;
                if (entry.sec <= 0) {
                  clearInterval(entry.timer);
                  ST.spotlightTimers.delete(qid);
                  try {
                    await api.post("/v27/quests/spotlight-complete", { quest_id: qid, watched_seconds: q.target || 30 });
                    questsData = await api.get("/v27/quests");
                    toast("Quest complete! Tap Claim.");
                  } catch (err) { /* ignore */ }
                }
                if (document.body.contains(body)) render();
              }, 1000),
            };
            ST.spotlightTimers.set(qid, entry);
            render();
          }
        }
      });
    }, {
      onClose: () => {
        ST.spotlightTimers.forEach((v) => clearInterval(v.timer));
        ST.spotlightTimers.clear();
      },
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

  // ============================================================ Unified Gifting (Videos, Live)
  function spawnBurst(gift) {
    const el = document.createElement("div");
    el.className = "v27-burst";
    el.style.color = gift.tier >= 4 ? "#F59E0B" : gift.tier >= 3 ? "#38BDF8" : "#FF2E93";
    el.innerHTML = `${(I[gift.id] || I.spark)(72)}<span>${esc(gift.name)} · ${gift.orbs}</span>`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1700);
  }

  async function openGiftSheet(surface, targetId, receiverId) {
    if (surface === "reel") return;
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
        <div class="v27-topbar">
          <div class="v27-tb-l"><span class="v27-title">${I.gift(18)}<span>Send Gift</span></span></div>
          <div class="v27-tb-r"><span class="v27-bal-chip">${I.token(15)}<span>${App.num((ST.wallet && ST.wallet.balance) || 0)}</span></span></div>
        </div>
        <div class="v27-grid">${gifts.map((g) => `<button type="button" class="v27-item" data-g="${esc(g.id)}">
          <span style="color:${g.tier >= 4 ? "var(--v27-gold)" : g.tier >= 3 ? "var(--v27-sky)" : "var(--v27-coral)"}">${(I[g.id] || I.spark)(28)}</span>
          <b>${esc(g.name)}</b><span class="v27-rar">${I.token(12)} ${g.orbs}</span></button>`).join("")}
        </div>`;
      body.addEventListener("click", async (e) => {
        const gb = e.target.closest("[data-g]"); if (!gb) return;
        gb.disabled = true;
        try {
          const ref = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          const r = await api.post("/v27/gifts/send", { surface, target_id: targetId, gift_id: gb.dataset.g, receiver_id: receiverId || null, client_ref: ref });
          ST.wallet = r.wallet; updateBalanceUI();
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
    $$('#reels .reel .reel-side [data-v27="gift"]').forEach((el) => el.remove());
  }

  // ============================================================ Global Wiring & Observers
  App.openOrbsShop = (tab) => openShop(tab === "quests" ? "main" : "main");
  App.openTokensShop = openShop;
  App.openQuests = openQuests;
  App.openOrbsGift = openGiftSheet;

  let scanTimer = 0;
  const scheduleScan = () => {
    if (scanTimer || !S.user) return;
    scanTimer = setTimeout(() => {
      scanTimer = 0;
      cleanTopbarPill();
      injectYouUI();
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
