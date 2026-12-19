/* LokaChat v30.5: High-Res Native Mobile Camera + POST | STORY | INSTANTS + 60fps Restyle Color Grades */
(function () {
  "use strict";
  const App = window.App, S = App && App.S, api = window.LokaApi;
  if (!App || !api) return;
  const { $, $$, esc, toast, fail } = App;

  const ICONS = {
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3l4 4-4 4M4 7h16M8 21l-4-4 4-4M20 17H4"/></svg>',
    flashOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 9 8.5m4.5 2L20 10h-5l1-8z" opacity=".55"/><path d="M11 14 4 14l7-8.5M12 22l2.5-6.5"/><path d="m3 3 18 18"/></svg>',
    flashOn: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 10-12h-7z"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    aa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19 8.5 5 13 19M5.5 14.5h6"/><path d="M16 14.5c0-2 1.2-3 2.8-3 1.5 0 2.2.9 2.2 2.4V19M21 15.5c-2.8 0-4.5.8-4.5 2.1 0 1 .9 1.6 2 1.6 1.2 0 2.2-.7 2.5-1.7"/></svg>',
    boom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M18.18 8a4 4 0 1 1-5.66 5.66L11.48 12.6a4 4 0 1 0-5.66 5.66 4 4 0 0 0 5.66-5.66l1.04-1.06A4 4 0 0 1 18.18 8z"/></svg>',
    wand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 4.5 5 5L8 21 3 21l0-5L14.5 4.5z"/><path d="m12 7 5 5M5 3v4M3 5h4M19 15v4M17 17h4"/></svg>',
    layout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 3v18M12 12h9"/></svg>',
    handsFree: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><rect x="9" y="9" width="6" height="6" rx="1.2" fill="currentColor"/></svg>',
    chevDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    chevUp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>',
    flip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10a9 9 0 0 0-15.5-5.3L3 7"/><path d="M3 3v4h4"/><path d="M3 14a9 9 0 0 0 15.5 5.3L21 17"/><path d="M21 21v-4h-4"/></svg>',
    gallery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
  };

  // ============================================================ Clean Natural Mobile Color-Grade Restyle Filters
  const CATEGORIES = ["For You", "Lighting", "Film", "Monochrome"];

  // Unified filter descriptors: 60fps CSS filter + soft overlay on live preview, exact 2D bake on capture/record
  const EFFECTS = [
    {
      id: "normal", name: "Original", cats: ["For You"],
      cssFilter: "none",
      tintTop: "transparent", tintBot: "transparent", vig: 0,
      px: { contrast: 1, sat: 1, bright: 1, warm: 0, mono: 0 },
    },
    {
      id: "dusk", name: "Dusk", cats: ["For You", "Film", "Lighting"],
      cssFilter: "contrast(1.10) saturate(1.18) brightness(0.96) hue-rotate(-6deg)",
      tintTop: "rgba(99, 102, 241, 0.16)", tintBot: "rgba(190, 24, 93, 0.14)", vig: 0.28,
      px: { contrast: 1.10, sat: 1.18, bright: 0.96, warm: -0.08, mono: 0 },
    },
    {
      id: "warm_light", name: "Warm light", cats: ["For You", "Lighting"],
      cssFilter: "contrast(1.06) saturate(1.22) sepia(0.18) brightness(1.04)",
      tintTop: "rgba(251, 191, 36, 0.16)", tintBot: "rgba(249, 115, 22, 0.10)", vig: 0.16,
      px: { contrast: 1.06, sat: 1.22, bright: 1.04, warm: 0.24, mono: 0 },
    },
    {
      id: "rim_light", name: "Rim light", cats: ["For You", "Lighting"],
      cssFilter: "contrast(1.16) saturate(1.10) brightness(1.03)",
      tintTop: "rgba(253, 224, 71, 0.16)", tintBot: "rgba(15, 23, 42, 0.18)", vig: 0.30,
      px: { contrast: 1.16, sat: 1.10, bright: 1.03, warm: 0.10, mono: 0 },
    },
    {
      id: "dramatic", name: "Dramatic", cats: ["For You", "Film"],
      cssFilter: "contrast(1.28) saturate(0.84) brightness(0.94)",
      tintTop: "rgba(15, 23, 42, 0.12)", tintBot: "rgba(0, 0, 0, 0.26)", vig: 0.42,
      px: { contrast: 1.28, sat: 0.84, bright: 0.94, warm: -0.06, mono: 0 },
    },
    {
      id: "bw", name: "B&W", cats: ["For You", "Monochrome", "Lighting"],
      cssFilter: "grayscale(1) contrast(1.26) brightness(0.98)",
      tintTop: "rgba(255, 255, 255, 0.04)", tintBot: "rgba(0, 0, 0, 0.18)", vig: 0.34,
      px: { contrast: 1.26, sat: 0, bright: 0.98, warm: 0, mono: 1 },
    },
    {
      id: "lofi", name: "Lofi", cats: ["For You", "Film"],
      cssFilter: "contrast(1.08) saturate(0.88) sepia(0.16) brightness(1.02)",
      tintTop: "rgba(245, 158, 11, 0.12)", tintBot: "rgba(30, 41, 59, 0.16)", vig: 0.30,
      px: { contrast: 1.08, sat: 0.88, bright: 1.02, warm: 0.14, mono: 0 },
    },
    {
      id: "cool_mist", name: "Cool Mist", cats: ["Lighting", "Film"],
      cssFilter: "contrast(1.12) saturate(0.82) brightness(1.01) hue-rotate(8deg)",
      tintTop: "rgba(56, 189, 248, 0.14)", tintBot: "rgba(15, 23, 42, 0.18)", vig: 0.24,
      px: { contrast: 1.12, sat: 0.82, bright: 1.01, warm: -0.18, mono: 0 },
    },
    {
      id: "noir", name: "Noir Film", cats: ["Monochrome", "Film"],
      cssFilter: "grayscale(1) contrast(1.42) brightness(0.90)",
      tintTop: "transparent", tintBot: "rgba(0, 0, 0, 0.28)", vig: 0.46,
      px: { contrast: 1.42, sat: 0, bright: 0.90, warm: 0, mono: 1 },
    },
  ];

  const CREATE_BGS = [
    ["#FF3B6B", "#7C3AED"],
    ["#0EA5E9", "#1E1B4B"],
    ["#F59E0B", "#E11D48"],
    ["#10B981", "#0F172A"],
    ["#18181B", "#334155"],
  ];

  const supportsCanvasFilter = (() => {
    try {
      const c = document.createElement("canvas");
      const x = c.getContext("2d");
      return !!(x && typeof x.filter === "string");
    } catch (e) { return false; }
  })();

  function effectOverlayBg(ef) {
    if (!ef || ef.id === "normal") return "none";
    const parts = [];
    if (ef.vig > 0) {
      parts.push(`radial-gradient(circle at 50% 48%, rgba(0,0,0,0) 48%, rgba(0,0,0,${ef.vig.toFixed(2)}) 100%)`);
    }
    if ((ef.tintTop && ef.tintTop !== "transparent") || (ef.tintBot && ef.tintBot !== "transparent")) {
      parts.push(`linear-gradient(180deg, ${ef.tintTop || "transparent"} 0%, ${ef.tintBot || "transparent"} 100%)`);
    }
    return parts.length ? parts.join(", ") : "none";
  }

  function applyPixelGradeFallback(ctx, w, h, px) {
    if (!px || (px.contrast === 1 && px.sat === 1 && px.bright === 1 && !px.warm && !px.mono)) return;
    try {
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      const c = px.contrast || 1;
      const s = px.mono ? 0 : (px.sat ?? 1);
      const b = px.bright || 1;
      const wShift = (px.warm || 0) * 32;
      for (let i = 0; i < d.length; i += 4) {
        let r = d[i] * b + wShift;
        let g = d[i + 1] * b;
        let bl = d[i + 2] * b - wShift;
        const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
        r = lum + (r - lum) * s;
        g = lum + (g - lum) * s;
        bl = lum + (bl - lum) * s;
        r = (r - 128) * c + 128;
        g = (g - 128) * c + 128;
        bl = (bl - 128) * c + 128;
        d[i] = r < 0 ? 0 : r > 255 ? 255 : r;
        d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
        d[i + 2] = bl < 0 ? 0 : bl > 255 ? 255 : bl;
      }
      ctx.putImageData(img, 0, 0);
    } catch (e) {}
  }

  function drawCover2D(ctx, src, dw, dh) {
    const sw = src.videoWidth || src.naturalWidth || src.width || dw;
    const sh = src.videoHeight || src.naturalHeight || src.height || dh;
    if (!sw || !sh) return;
    const scale = Math.max(dw / sw, dh / sh);
    const cw = sw * scale, ch = sh * scale;
    ctx.drawImage(src, (dw - cw) / 2, (dh - ch) / 2, cw, ch);
  }

  function paintEffectToCanvas(ctx, src, w, h, ef, mirror) {
    const grade = ef || EFFECTS[0];
    ctx.save();
    if (supportsCanvasFilter) ctx.filter = grade.cssFilter || "none";
    if (mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    drawCover2D(ctx, src, w, h);
    ctx.restore();
    if (!supportsCanvasFilter && grade.id !== "normal") {
      applyPixelGradeFallback(ctx, w, h, grade.px);
    }
    if (grade.tintTop !== "transparent" || grade.tintBot !== "transparent") {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, grade.tintTop || "transparent");
      g.addColorStop(1, grade.tintBot || "transparent");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    if (grade.vig > 0) {
      const rOuter = Math.hypot(w, h) * 0.56;
      const vg = ctx.createRadialGradient(w * 0.5, h * 0.48, rOuter * 0.48, w * 0.5, h * 0.48, rOuter);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, `rgba(0,0,0,${grade.vig})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);
    }
  }

  function drawFallbackStudioFrame(ctx, w, h, t) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#141826");
    g.addColorStop(0.52, "#1E2235");
    g.addColorStop(1, "#0B0D14");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const cx = w * 0.5 + Math.sin(t * 0.7) * w * 0.05;
    const cy = h * 0.44 + Math.cos(t * 0.5) * h * 0.03;
    const rad = ctx.createRadialGradient(cx, cy, w * 0.04, cx, cy, w * 0.48);
    rad.addColorStop(0, "rgba(255, 210, 140, 0.85)");
    rad.addColorStop(0.45, "rgba(139, 92, 246, 0.42)");
    rad.addColorStop(1, "rgba(15, 23, 42, 0)");
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }

  // ============================================================ Camera Modal Singleton
  let activeCam = null;
  // v32: five capture modes, Create text fonts, and Reel-only tool icons
  const CAM_MODES = ["POST", "STORY", "INSTANTS", "REEL", "LIVE"];
  const CREATE_FONTS = [
    { name: "Modern", css: "system-ui, sans-serif", w: 800 },
    { name: "Serif", css: "Georgia, 'Times New Roman', serif", w: 700 },
    { name: "Mono", css: "ui-monospace, Menlo, Consolas, monospace", w: 700 },
    { name: "Script", css: "'Brush Script MT', 'Segoe Script', cursive", w: 600 },
    { name: "Round", css: "'Trebuchet MS', 'Arial Rounded MT Bold', sans-serif", w: 800 },
  ];
  const RICONS = {
    music: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
    green: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="12" cy="10" r="2.5"/><path d="M7 18a5 5 0 0 1 10 0"/></svg>',
    length: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/></svg>',
    tele: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 11h16M4 16h10M18 15l3 3-3 3"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  };

  function loadSettings() {
    try { return { grid: false, mirrorFront: true, timerSec: 0, alwaysFront: true, toolsSide: "left", reelLen: 15, lastFacing: "user", ...JSON.parse(localStorage.getItem("loka_v30_cam_cfg") || "{}") }; }
    catch (e) { return { grid: false, mirrorFront: true, timerSec: 0, alwaysFront: true, toolsSide: "left", reelLen: 15, lastFacing: "user" }; }
  }
  function saveSettings(cfg) { try { localStorage.setItem("loka_v30_cam_cfg", JSON.stringify(cfg)); } catch (e) {} }

  function closeCamera() {
    if (!activeCam) return;
    const cam = activeCam;
    activeCam = null;
    cam.root.classList.add("cam-closing");
    cam.cleanup();
    setTimeout(() => { cam.root.remove(); if (typeof syncEdgeStrip === "function") syncEdgeStrip(); }, 180);
  }

  let syncEdgeStrip = null;

  App.closeCamera = closeCamera;

  App.openCamera = function openCamera(initialMode = "STORY") {
    if (!S.user) return;
    if (activeCam) {
      activeCam.setMode(String(initialMode || "STORY").toUpperCase());
      return;
    }

    App.closeMenus();
    const cfg = loadSettings();
    let mode = CAM_MODES.includes(String(initialMode).toUpperCase()) ? String(initialMode).toUpperCase() : "STORY";
    let facingMode = cfg.alwaysFront === false && cfg.lastFacing === "environment" ? "environment" : "user";
    let flashOn = false;
    let torchSupported = false;
    let railExpanded = false;
    let createMode = false;
    let createBgIdx = 0;
    let boomerangMode = false;
    let layoutMode = false;
    let handsFreeMode = false;
    let activeEffect = EFFECTS[0];
    let recentIds = ["dusk", "warm_light"];
    let searchQ = "";
    let activeCat = "For You";

    let stream = null;
    let galleryImg = null;
    let galleryFile = null;
    let galleryObjUrl = "";
    let layoutShots = [];
    let recording = false;
    let recorder = null;
    let recChunks = [];
    let recStart = 0;
    let recTimer = 0;
    let holdTimer = 0;
    let didHold = false;
    let destroyed = false;
    let animRaf = 0;

    const lastThumb = (() => { try { return localStorage.getItem("loka_v30_last_thumb") || ""; } catch (e) { return ""; } })();

    const root = document.createElement("div");
    root.id = "loka-cam";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Camera");
    root.dataset.mode = mode;
    if (cfg.toolsSide === "right") root.classList.add("cam-tools-right");
    root.innerHTML = `
      <div class="cam-stage-wrap">
        <video class="cam-video mirror" playsinline webkit-playsinline muted autoplay data-loka-media="free"></video>
        <img class="cam-gallery-stage" alt="Selected photo" hidden>
        <canvas class="cam-fallback-stage" width="540" height="960" hidden></canvas>
        <div class="cam-grade-overlay" aria-hidden="true"></div>
        <canvas class="cam-canvas" width="1080" height="1920" hidden></canvas>
        <div class="cam-layout-grid" hidden></div>
        <div class="cam-grid-lines" ${cfg.grid ? "" : "hidden"}></div>
        <div class="cam-flash-burst"></div>

        <div class="cam-layout-badge" hidden>
          <span data-layout-txt>Layout 0/4</span>
          <button type="button" data-nolock data-cam-undo>Undo</button>
        </div>

        <div class="cam-rec-pill" hidden><i></i><span data-rec-sec>00:00</span></div>

        <div class="cam-create-layer" hidden>
          <div class="cam-create-box" data-create-box><button type="button" class="cam-create-move" data-nolock data-create-move aria-label="Drag text to move it or to the bin"></button><textarea class="cam-create-input" placeholder="Tap to type..." maxlength="180"></textarea></div>
          <button type="button" class="cam-create-bg-pill" data-nolock data-create-bg>Change backdrop</button>
          <button type="button" class="cam-create-bg-pill cam-create-font-pill" data-nolock data-create-font>Modern</button>
          <div class="cam-trash" data-create-trash hidden>${RICONS.trash}</div>
        </div>

        <div class="cam-fallback-msg" hidden>
          <p data-fb-text>Camera permission is blocked or unavailable. Use your device's Native Camera, retry access, or pick from Gallery.</p>
          <div class="cam-fallback-acts">
            <button type="button" class="cam-fb-pri" data-cam-native-btn>Native Camera</button>
            <button type="button" class="cam-fb-sec" data-cam-retry>Retry</button>
            <button type="button" class="cam-fb-sec" data-cam-pick>Gallery</button>
          </div>
        </div>

        <div class="cam-top">
          <button type="button" class="cam-top-btn" data-cam-close aria-label="Close camera">${ICONS.close}</button>
          <button type="button" class="cam-top-btn" data-cam-flash aria-label="Toggle flash">${ICONS.flashOff}</button>
          <button type="button" class="cam-top-btn" data-cam-settings aria-label="Camera settings">${ICONS.gear}</button>
        </div>

        <div class="cam-rail">
          <button type="button" class="cam-tool" data-nolock data-tool="create"><span class="cam-tool-ic">${ICONS.aa}</span><span class="cam-tool-lbl">Create</span></button>
          <button type="button" class="cam-tool" data-nolock data-tool="boomerang"><span class="cam-tool-ic">${ICONS.boom}</span><span class="cam-tool-lbl">Boomerang</span></button>
          <button type="button" class="cam-tool" data-nolock data-tool="effects"><span class="cam-tool-ic">${ICONS.wand}</span><span class="cam-tool-lbl">Effects</span></button>
          <button type="button" class="cam-tool cam-tool-extra" data-nolock data-tool="layout"><span class="cam-tool-ic">${ICONS.layout}</span><span class="cam-tool-lbl">Layout</span></button>
          <button type="button" class="cam-tool cam-tool-extra" data-nolock data-tool="handsfree"><span class="cam-tool-ic">${ICONS.handsFree}</span><span class="cam-tool-lbl">Hands-free</span></button>
          <button type="button" class="cam-tool cam-tool-extra cam-tool-reel" data-nolock data-rtool="music"><span class="cam-tool-ic">${RICONS.music}</span><span class="cam-tool-lbl">Music</span></button>
          <button type="button" class="cam-tool cam-tool-extra cam-tool-reel" data-nolock data-rtool="green"><span class="cam-tool-ic">${RICONS.green}</span><span class="cam-tool-lbl">Green Screen</span></button>
          <button type="button" class="cam-tool cam-tool-extra cam-tool-reel" data-nolock data-rtool="length"><span class="cam-tool-ic">${RICONS.length}</span><span class="cam-tool-lbl">15s</span></button>
          <button type="button" class="cam-tool cam-tool-extra cam-tool-reel" data-nolock data-rtool="tele"><span class="cam-tool-ic">${RICONS.tele}</span><span class="cam-tool-lbl">Teleprompter</span></button>
          <button type="button" class="cam-tool" data-nolock data-tool="expand"><span class="cam-tool-ic" data-exp-ic>${ICONS.chevDown}</span><span class="cam-tool-lbl" data-exp-lbl>Close</span></button>
        </div>

        <div class="cam-shutter-bar">
          <div class="cam-shutter-wrap">
            <div class="cam-shutter-ring"></div>
            <button type="button" class="cam-shutter-btn" data-nolock aria-label="Shutter / Hold for video"></button>
          </div>
          <div class="cam-quick-filters" data-quick-filters></div>
        </div>
      </div>

      <div class="cam-bottom">
        <button type="button" class="cam-gallery-btn" data-cam-pick aria-label="Open gallery">
          ${lastThumb ? `<img src="${esc(lastThumb)}" alt="">` : ICONS.gallery}
        </button>
        <div class="cam-modes">
          <button type="button" class="cam-mode-btn ${mode === "POST" ? "on" : ""}" data-cam-mode="POST">POST</button>
          <button type="button" class="cam-mode-btn ${mode === "STORY" ? "on" : ""}" data-cam-mode="STORY">STORY</button>
          <button type="button" class="cam-mode-btn ${mode === "INSTANTS" ? "on" : ""}" data-cam-mode="INSTANTS">INSTANTS</button>
          <button type="button" class="cam-mode-btn ${mode === "REEL" ? "on" : ""}" data-cam-mode="REEL">REEL</button>
          <button type="button" class="cam-mode-btn ${mode === "LIVE" ? "on" : ""}" data-cam-mode="LIVE">LIVE</button>
        </div>
        <button type="button" class="cam-flip-btn" data-nolock data-cam-flip aria-label="Flip camera">${ICONS.flip}</button>
      </div>

      <input type="file" accept="image/*,video/*" hidden data-cam-file>
      <input type="file" accept="image/*,video/*" capture="environment" hidden data-cam-native>

      <!-- Restyle Slide-Up Effects Sheet -->
      <div class="cam-sheet-back" data-restyle-sheet hidden>
        <div class="cam-sheet" role="dialog" aria-label="Restyle effects">
          <div class="cam-sheet-handle"></div>
          <h3 class="cam-sheet-title">Restyle</h3>
          <div class="cam-search-box">${ICONS.search}<input type="search" class="cam-search-in" data-ef-search placeholder="Search effects" autocomplete="off"></div>
          <div class="cam-cats" data-ef-cats></div>
          <div class="cam-ef-grid" data-ef-grid></div>
        </div>
      </div>

      <!-- Camera Settings Sheet -->
      <div class="cam-sheet-back" data-settings-sheet hidden>
        <div class="cam-sheet" role="dialog" aria-label="Camera settings">
          <div class="cam-sheet-handle"></div>
          <h3 class="cam-sheet-title">Camera settings</h3>
          <div class="cam-settings-list" data-set-list></div>
        </div>
      </div>

      <!-- Capture Review Overlay -->
      <div class="cam-review" hidden>
        <div class="cam-review-media" data-rev-media></div>
        <div class="cam-review-top">
          <button type="button" data-nolock data-rev-back>${ICONS.close}<span>Discard</span></button>
          <button type="button" data-nolock data-rev-save>Save</button>
        </div>
        <div class="cam-review-foot">
          <div class="cam-review-row">
            <input class="cam-review-cap" type="text" maxlength="200" data-rev-cap placeholder="Add a caption...">
            <button type="button" class="cam-review-send" data-rev-send>Share</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    const stageWrap = $(".cam-stage-wrap", root);
    const videoEl = $(".cam-video", root);
    videoEl.playsInline = true;
    videoEl.setAttribute("webkit-playsinline", "");
    videoEl.muted = true;
    const galleryStage = $(".cam-gallery-stage", root);
    const fallbackStage = $(".cam-fallback-stage", root);
    const fallbackCtx = fallbackStage.getContext("2d");
    const gradeOverlay = $(".cam-grade-overlay", root);
    const recCanvas = $(".cam-canvas", root);
    const recCtx = recCanvas.getContext("2d");

    const gridLines = $(".cam-grid-lines", root);
    const flashBurst = $(".cam-flash-burst", root);
    const createLayer = $(".cam-create-layer", root);
    const createInput = $(".cam-create-input", root);
    const fallbackBox = $(".cam-fallback-msg", root);
    const railEl = $(".cam-rail", root);
    const closeBtn = $("[data-cam-close]", root);
    const flashBtn = $("[data-cam-flash]", root);
    const layoutGrid = $(".cam-layout-grid", root);
    const layoutBadge = $(".cam-layout-badge", root);
    const layoutTxt = $("[data-layout-txt]", root);
    const shutterWrap = $(".cam-shutter-wrap", root);
    const shutterBtn = $(".cam-shutter-btn", root);
    const recPill = $(".cam-rec-pill", root);
    const recSec = $("[data-rec-sec]", root);
    const qfContainer = $("[data-quick-filters]", root);
    const fileInput = $("[data-cam-file]", root);
    const nativeInput = $("[data-cam-native]", root);
    const restyleBack = $("[data-restyle-sheet]", root);
    const settingsBack = $("[data-settings-sheet]", root);
    const reviewEl = $(".cam-review", root);
    const reviewMedia = $("[data-rev-media]", root);
    const reviewCap = $("[data-rev-cap]", root);
    const reviewSend = $("[data-rev-send]", root);

    let captured = null; // { blob, url, mime, isVideo }

    function shouldMirror() {
      return !galleryFile && facingMode === "user" && cfg.mirrorFront;
    }

    function applyLiveStageEffects() {
      const f = activeEffect ? activeEffect.cssFilter : "none";
      const ov = effectOverlayBg(activeEffect);
      videoEl.style.filter = f;
      galleryStage.style.filter = f;
      fallbackStage.style.filter = f;
      gradeOverlay.style.backgroundImage = ov;
      videoEl.classList.toggle("mirror", shouldMirror());
    }

    function setMode(m) {
      mode = CAM_MODES.includes(m) ? m : "STORY";
      root.dataset.mode = mode;
      if (mode === "LIVE") toast("Live isn't available yet");
      if (typeof syncReelUI === "function") syncReelUI();
      $$(".cam-mode-btn", root).forEach((b) => b.classList.toggle("on", b.dataset.camMode === mode));
    }

    function syncRailUI() {
      railEl.classList.toggle("expanded", railExpanded);
      closeBtn.innerHTML = railExpanded ? ICONS.swap : ICONS.close;
      $("[data-exp-ic]", railEl).innerHTML = railExpanded ? ICONS.chevUp : ICONS.chevDown;
      $("[data-exp-lbl]", railEl).textContent = railExpanded ? "Close" : "More";
      $('[data-tool="create"]', railEl).classList.toggle("on", createMode);
      $('[data-tool="boomerang"]', railEl).classList.toggle("on", boomerangMode);
      $('[data-tool="effects"]', railEl).classList.toggle("on", activeEffect.id !== "normal");
      $('[data-tool="layout"]', railEl).classList.toggle("on", layoutMode);
      $('[data-tool="handsfree"]', railEl).classList.toggle("on", handsFreeMode);
      createLayer.hidden = !createMode;
      if (createMode) {
        const bg = CREATE_BGS[createBgIdx % CREATE_BGS.length];
        createLayer.style.background = `linear-gradient(135deg, ${bg[0]}, ${bg[1]})`;
      }
      layoutBadge.hidden = !layoutMode;
      layoutGrid.hidden = !layoutMode;
      layoutTxt.textContent = `Layout ${layoutShots.length}/4`;
      if (layoutMode) {
        layoutGrid.innerHTML = [0, 1, 2, 3].map((i) => {
          const item = layoutShots[i];
          return `<div class="cam-layout-cell">${item ? `<img src="${esc(item.thumb)}" alt="">` : ""}</div>`;
        }).join("");
      }
      applyLiveStageEffects();
    }

    function stopStream() {
      torchSupported = false;
      if (stream) {
        stream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });
        stream = null;
      }
      try { videoEl.srcObject = null; } catch (e) {}
    }

    function computeOutputDims() {
      const r = stageWrap.getBoundingClientRect();
      const aspect = (r.width > 0 && r.height > 0) ? (r.width / r.height) : (9 / 16);
      const srcW = (galleryImg && galleryImg.naturalWidth) || videoEl.videoWidth || 1080;
      const srcH = (galleryImg && galleryImg.naturalHeight) || videoEl.videoHeight || 1920;
      const maxEdge = Math.max(1080, Math.min(1920, Math.max(srcW, srcH)));
      if (aspect <= 1) {
        const h = maxEdge;
        const w = Math.max(2, Math.round(h * aspect) & ~1);
        return { w, h };
      }
      const w = maxEdge;
      const h = Math.max(2, Math.round(w / aspect) & ~1);
      return { w, h };
    }

    async function applyTorch(on) {
      if (!stream || facingMode !== "environment") return;
      const track = stream.getVideoTracks && stream.getVideoTracks()[0];
      if (!track || !track.applyConstraints) return;
      if (!torchSupported && track.getCapabilities) {
        try {
          const caps = track.getCapabilities();
          if (caps && caps.torch === false) return;
        } catch (e) {}
      }
      try {
        await track.applyConstraints({ advanced: [{ torch: !!on }] });
      } catch (e) {}
    }

    async function startCamera(isVideo = false) {
      stopStream();
      galleryImg = null;
      galleryFile = null;
      galleryStage.hidden = true;
      fallbackBox.hidden = true;
      fallbackStage.hidden = true;
      videoEl.hidden = false;
      applyLiveStageEffects();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        videoEl.hidden = true;
        fallbackStage.hidden = false;
        fallbackBox.hidden = false;
        return;
      }

      const attempts = [
        {
          video: { facingMode: { ideal: facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
          audio: !!isVideo,
        },
        { video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
        { video: { facingMode: { ideal: facingMode } }, audio: false },
      ];

      let got = null;
      for (const constraints of attempts) {
        try {
          got = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err) {
          if (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) break;
        }
      }

      if (!got || destroyed) {
        if (got) got.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });
        videoEl.hidden = true;
        fallbackStage.hidden = false;
        fallbackBox.hidden = false;
        return;
      }

      stream = got;
      videoEl.srcObject = stream;
      videoEl.playsInline = true;
      videoEl.muted = true;
      await videoEl.play().catch(() => {});

      const vTrack = stream.getVideoTracks && stream.getVideoTracks()[0];
      if (vTrack && vTrack.getCapabilities) {
        try {
          const caps = vTrack.getCapabilities();
          torchSupported = !!(caps && caps.torch);
        } catch (e) { torchSupported = false; }
      }
      applyLiveStageEffects();
      if (flashOn) applyTorch(true);
    }

    function activeSource(tSec) {
      if (galleryFile && galleryImg) return galleryImg;
      if (stream && videoEl.readyState >= 2 && videoEl.videoWidth > 0) return videoEl;
      drawFallbackStudioFrame(fallbackCtx, fallbackStage.width, fallbackStage.height, tSec || 0);
      return fallbackStage;
    }

    function sampleThumbUrl() {
      const c = document.createElement("canvas");
      c.width = 160; c.height = 200;
      const ctx = c.getContext("2d");
      const src = activeSource(0);
      ctx.save();
      if (shouldMirror()) { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
      drawCover2D(ctx, src, c.width, c.height);
      ctx.restore();
      try { return c.toDataURL("image/jpeg", 0.72); } catch (e) { return ""; }
    }

    function renderQuickFilters() {
      const snap = sampleThumbUrl();
      const ids = Array.from(new Set(recentIds.concat(["rim_light"]))).slice(0, 2);
      qfContainer.innerHTML = ids.map((id) => {
        const ef = EFFECTS.find((x) => x.id === id);
        if (!ef) return "";
        return `<button type="button" class="cam-qf-btn ${activeEffect.id === ef.id ? "on" : ""}" data-nolock data-qf="${esc(ef.id)}" aria-label="${esc(ef.name)}">
          ${snap ? `<img class="cam-qf-thumb" src="${esc(snap)}" alt="" style="filter:${esc(ef.cssFilter)}">` : ""}
        </button>`;
      }).join("");
    }

    function renderRestyleGrid() {
      const catsEl = $("[data-ef-cats]", root);
      const gridEl = $("[data-ef-grid]", root);
      catsEl.innerHTML = CATEGORIES.map((c) => `<button type="button" class="cam-cat-pill ${c === activeCat ? "on" : ""}" data-nolock data-ef-cat="${esc(c)}">${esc(c)}</button>`).join("");
      const q = searchQ.trim().toLowerCase();
      const filtered = EFFECTS.filter((ef) => {
        if (q) return ef.name.toLowerCase().includes(q);
        return ef.cats.includes(activeCat);
      });
      const snap = sampleThumbUrl();
      gridEl.innerHTML = filtered.length
        ? filtered.map((ef) => {
          const ov = effectOverlayBg(ef);
          return `<button type="button" class="cam-ef-card ${activeEffect.id === ef.id ? "on" : ""}" data-nolock data-ef-id="${esc(ef.id)}">
            <div class="cam-ef-thumb">
              ${snap ? `<img class="cam-ef-img" src="${esc(snap)}" alt="" style="filter:${esc(ef.cssFilter)}">` : ""}
              <i class="cam-ef-ov" style="background-image:${esc(ov)}"></i>
            </div>
            <span class="cam-ef-lbl">${esc(ef.name)}</span>
          </button>`;
        }).join("")
        : `<p class="muted small" style="grid-column:1/-1;text-align:center;padding:20px 0">No matching effects</p>`;
    }

    function triggerFlash() {
      if (!flashOn) return;
      flashBurst.classList.add("on");
      setTimeout(() => flashBurst.classList.remove("on"), 150);
    }

    function snapshotProcessedCanvas() {
      const { w, h } = computeOutputDims();
      const out = document.createElement("canvas");
      out.width = w;
      out.height = h;
      const ctx = out.getContext("2d");
      if (createMode) {
        const bg = CREATE_BGS[createBgIdx % CREATE_BGS.length];
        const grad = ctx.createLinearGradient(0, 0, out.width, out.height);
        grad.addColorStop(0, bg[0]); grad.addColorStop(1, bg[1]);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, out.width, out.height);
        const txt = (createInput.value || "").trim();
        if (txt) {
          ctx.fillStyle = "#fff";
          const cf = CREATE_FONTS[createFontIdx % CREATE_FONTS.length];
          ctx.font = `${cf.w} ${Math.round(out.width * 0.068)}px ${cf.css}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const lines = txt.split(/\r?\n/);
          const lineH = Math.round(out.width * 0.085);
          const rr = stageWrap.getBoundingClientRect(), kx = rr.width ? out.width / rr.width : 1;
          const startY = out.height / 2 + oy * kx - ((lines.length - 1) * (lineH / 2));
          lines.forEach((line, i) => ctx.fillText(line, out.width / 2 + ox * kx, startY + i * lineH, out.width - 80));
        }
      } else {
        const src = activeSource(performance.now() / 1000);
        paintEffectToCanvas(ctx, src, out.width, out.height, activeEffect, shouldMirror());
      }
      return out;
    }

    function openReview(blob, mime, isVideo, thumbSource) {
      if (captured && captured.url) URL.revokeObjectURL(captured.url);
      const url = URL.createObjectURL(blob);
      captured = { blob, url, mime, isVideo };
      if (!isVideo && thumbSource) {
        try {
          const tc = document.createElement("canvas");
          tc.width = 76; tc.height = 76;
          drawCover2D(tc.getContext("2d"), thumbSource, 76, 76);
          const dataUrl = tc.toDataURL("image/jpeg", 0.72);
          localStorage.setItem("loka_v30_last_thumb", dataUrl);
          const gbtn = $(".cam-gallery-btn", root);
          if (gbtn) gbtn.innerHTML = `<img src="${esc(dataUrl)}" alt="">`;
        } catch (e) {}
      }
      reviewMedia.innerHTML = isVideo
        ? `<video src="${esc(url)}" autoplay loop playsinline webkit-playsinline controls data-loka-media="free"></video>`
        : `<img src="${esc(url)}" alt="Capture preview">`;
      reviewSend.textContent = mode === "REEL" ? "Share Reel" : mode === "POST" ? "Share Post" : mode === "INSTANTS" ? "Send Instant" : "Share Story";
      reviewCap.placeholder = mode === "INSTANTS" ? "Add a quick note..." : "Add a caption...";
      reviewCap.value = "";
      reviewSend.disabled = false;
      reviewEl.hidden = false;
    }

    async function capturePhoto() {
      triggerFlash();
      const shot = snapshotProcessedCanvas();
      if (layoutMode) {
        const thumb = shot.toDataURL("image/jpeg", 0.65);
        layoutShots.push({ canvas: shot, thumb });
        syncRailUI();
        if (layoutShots.length < 4) return;
        const { w, h } = computeOutputDims();
        const comp = document.createElement("canvas");
        comp.width = w; comp.height = h;
        const cctx = comp.getContext("2d");
        const hw = comp.width / 2, hh = comp.height / 2;
        layoutShots.slice(0, 4).forEach((tile, idx) => {
          const col = idx % 2, row = Math.floor(idx / 2);
          cctx.drawImage(tile.canvas, col * hw, row * hh, hw, hh);
        });
        cctx.strokeStyle = "#fff"; cctx.lineWidth = 4;
        cctx.beginPath(); cctx.moveTo(hw, 0); cctx.lineTo(hw, comp.height); cctx.moveTo(0, hh); cctx.lineTo(comp.width, hh); cctx.stroke();
        layoutShots = [];
        syncRailUI();
        comp.toBlob((b) => { if (b) openReview(b, "image/jpeg", false, comp); }, "image/jpeg", 0.92);
        return;
      }
      if (boomerangMode) {
        await captureBoomerang();
        return;
      }
      shot.toBlob((b) => { if (b) openReview(b, "image/jpeg", false, shot); }, "image/jpeg", 0.92);
    }

    async function captureBoomerang() {
      toast("Capturing Boomerang...");
      const frames = [];
      for (let i = 0; i < 12; i++) {
        if (destroyed) return;
        const f = document.createElement("canvas");
        f.width = 540; f.height = 960;
        const src = activeSource(performance.now() / 1000);
        paintEffectToCanvas(f.getContext("2d"), src, f.width, f.height, activeEffect, shouldMirror());
        frames.push(f);
        await new Promise((r) => setTimeout(r, 70));
      }
      const seq = frames.concat(frames.slice(1, -1).reverse());
      const out = document.createElement("canvas");
      out.width = 540; out.height = 960;
      const octx = out.getContext("2d");
      if (!out.captureStream || !window.MediaRecorder) {
        octx.drawImage(frames[0], 0, 0);
        out.toBlob((b) => { if (b) openReview(b, "image/jpeg", false, out); }, "image/jpeg", 0.92);
        return;
      }
      const cStream = out.captureStream(24);
      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8") ? "video/webm;codecs=vp8" : "video/webm";
      const rec = new MediaRecorder(cStream, { mimeType: mime });
      const parts = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
      rec.onstop = () => {
        cStream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(parts, { type: "video/webm" });
        openReview(blob, "video/webm", true);
      };
      rec.start();
      for (let loop = 0; loop < 2; loop++) {
        for (const fr of seq) {
          octx.drawImage(fr, 0, 0);
          await new Promise((r) => setTimeout(r, 45));
        }
      }
      rec.stop();
    }

    let recDrawRaf = 0;
    async function startRecording() {
      if (recording || !recCanvas.captureStream || !window.MediaRecorder) {
        await capturePhoto();
        return;
      }
      const { w, h } = computeOutputDims();
      // Keep real-time video encoding smooth (<=1080p vertical) with baked filter
      const scale = Math.min(1, 1080 / Math.max(w, h));
      recCanvas.width = Math.max(2, Math.round(w * scale) & ~1);
      recCanvas.height = Math.max(2, Math.round(h * scale) & ~1);

      recording = true;
      recChunks = [];
      shutterWrap.classList.add("recording");
      recPill.hidden = false;
      recStart = Date.now();
      recSec.textContent = "00:00";
      recTimer = setInterval(() => {
        const s = Math.floor((Date.now() - recStart) / 1000);
        recSec.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
        if (s >= recLimit()) stopRecording();
      }, 250);

      const drawRecLoop = () => {
        if (!recording || destroyed) return;
        const src = activeSource(performance.now() / 1000);
        paintEffectToCanvas(recCtx, src, recCanvas.width, recCanvas.height, activeEffect, shouldMirror());
        recDrawRaf = requestAnimationFrame(drawRecLoop);
      };
      drawRecLoop();

      const recStream = recCanvas.captureStream(30);
      try {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
        mic.getAudioTracks().forEach((t) => recStream.addTrack(t));
        recStream._mic = mic;
      } catch (e) {}

      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8") ? "video/webm;codecs=vp8" : "video/webm";
      recorder = new MediaRecorder(recStream, { mimeType: mime });
      recorder._stream = recStream;
      recorder.ondataavailable = (e) => { if (e.data && e.data.size) recChunks.push(e.data); };
      recorder.onstop = () => {
        cancelAnimationFrame(recDrawRaf);
        try { recStream.getTracks().forEach((t) => t.stop()); } catch (e) {}
        if (recStream._mic) recStream._mic.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunks, { type: "video/webm" });
        if (blob.size > 0 && !destroyed) openReview(blob, "video/webm", true);
      };
      recorder.start(200);
    }

    function stopRecording() {
      if (!recording) return;
      recording = false;
      cancelAnimationFrame(recDrawRaf);
      clearInterval(recTimer);
      shutterWrap.classList.remove("recording");
      recPill.hidden = true;
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch (e) {}
      }
    }

    function tickFallback(now) {
      if (destroyed) return;
      if (!fallbackStage.hidden && !galleryFile) {
        drawFallbackStudioFrame(fallbackCtx, fallbackStage.width, fallbackStage.height, now / 1000);
      }
      animRaf = requestAnimationFrame(tickFallback);
    }

    // ---- Events
    closeBtn.addEventListener("click", () => {
      if (railExpanded) { railExpanded = false; syncRailUI(); }
      else closeCamera();
    });

    flashBtn.addEventListener("click", () => {
      flashOn = !flashOn;
      flashBtn.classList.toggle("on", flashOn);
      flashBtn.innerHTML = flashOn ? ICONS.flashOn : ICONS.flashOff;
      applyTorch(flashOn);
      toast(flashOn ? (facingMode === "environment" && torchSupported ? "Torch on" : "Flash on") : "Flash off");
    });

    $("[data-cam-settings]", root).addEventListener("click", () => {
      const renderSet = () => {
        $("[data-set-list]", root).innerHTML = `
          <div class="cam-set-row"><span>Gridlines (3x3)</span><button type="button" class="${cfg.grid ? "on" : ""}" data-st="grid">${cfg.grid ? "On" : "Off"}</button></div>
          <div class="cam-set-row"><span>Mirror Front Camera</span><button type="button" class="${cfg.mirrorFront ? "on" : ""}" data-st="mirror">${cfg.mirrorFront ? "On" : "Off"}</button></div>
          <div class="cam-set-row"><span>Hands-free Timer</span><button type="button" class="${cfg.timerSec ? "on" : ""}" data-st="timer">${cfg.timerSec ? cfg.timerSec + "s" : "Off"}</button></div>
          <div class="cam-set-row"><span>Always start on front camera</span><button type="button" class="${cfg.alwaysFront !== false ? "on" : ""}" data-st="front">${cfg.alwaysFront !== false ? "On" : "Off"}</button></div>
          <div class="cam-set-row"><span>Camera tools</span><button type="button" class="on" data-st="tools">${cfg.toolsSide === "right" ? "Right side" : "Left side"}</button></div>
          <div class="cam-set-row"><span>Device Camera App</span><button type="button" class="on" data-st="native">Open</button></div>
        `;
      };
      renderSet();
      settingsBack.hidden = false;
      $("[data-set-list]", root).onclick = (e) => {
        const b = e.target.closest("[data-st]"); if (!b) return;
        const k = b.dataset.st;
        if (k === "grid") { cfg.grid = !cfg.grid; gridLines.hidden = !cfg.grid; }
        else if (k === "mirror") { cfg.mirrorFront = !cfg.mirrorFront; applyLiveStageEffects(); }
        else if (k === "timer") { cfg.timerSec = cfg.timerSec === 0 ? 3 : cfg.timerSec === 3 ? 5 : 0; }
        else if (k === "front") { cfg.alwaysFront = cfg.alwaysFront === false; }
        else if (k === "tools") { cfg.toolsSide = cfg.toolsSide === "right" ? "left" : "right"; root.classList.toggle("cam-tools-right", cfg.toolsSide === "right"); }
        else if (k === "native") {
          settingsBack.hidden = true;
          nativeInput.setAttribute("capture", facingMode === "user" ? "user" : "environment");
          nativeInput.click();
          return;
        }
        saveSettings(cfg);
        renderSet();
      };
    });

    railEl.addEventListener("click", (e) => {
      const toolBtn = e.target.closest("[data-tool]"); if (!toolBtn) return;
      const t = toolBtn.dataset.tool;
      if (t === "expand") { railExpanded = !railExpanded; syncRailUI(); return; }
      if (t === "effects") { renderRestyleGrid(); restyleBack.hidden = false; return; }
      if (t === "create") { createMode = !createMode; if (createMode) setTimeout(() => createInput.focus(), 40); }
      else if (t === "boomerang") { boomerangMode = !boomerangMode; layoutMode = false; layoutShots = []; toast(boomerangMode ? "Boomerang active" : "Boomerang off"); }
      else if (t === "layout") { layoutMode = !layoutMode; boomerangMode = false; layoutShots = []; toast(layoutMode ? "Layout 2x2 ready" : "Layout off"); }
      else if (t === "handsfree") { handsFreeMode = !handsFreeMode; toast(handsFreeMode ? "Hands-free recording ready" : "Hands-free off"); }
      syncRailUI();
    });

    $("[data-create-bg]", root).addEventListener("click", () => {
      createBgIdx = (createBgIdx + 1) % CREATE_BGS.length;
      syncRailUI();
    });

    // ---- v32: font switcher, drag-to-trash, Reel tools, teleprompter
    let createFontIdx = 0, teleOn = false, ox = 0, oy = 0, drag = null;
    const createBox = $("[data-create-box]", root), trashEl = $("[data-create-trash]", root), moveEl = $("[data-create-move]", root);
    const fontBtn = $("[data-create-font]", root);
    const tele = document.createElement("div");
    tele.className = "cam-tele"; tele.hidden = true;
    tele.innerHTML = '<textarea class="cam-tele-in" placeholder="Paste your script. It scrolls while you record." maxlength="3000"></textarea>';
    stageWrap.appendChild(tele);
    function recLimit() { return mode === "REEL" ? (cfg.reelLen || 15) : 15; }
    function applyCreateFont() {
      const f = CREATE_FONTS[createFontIdx % CREATE_FONTS.length];
      createInput.style.fontFamily = f.css; createInput.style.fontWeight = String(f.w);
      fontBtn.textContent = f.name;
    }
    function syncReelUI() {
      root.dataset.mode = mode;
      const len = $('[data-rtool="length"] .cam-tool-lbl', root); if (len) len.textContent = (cfg.reelLen || 15) + "s";
      const tb = $('[data-rtool="tele"]', root); if (tb) tb.classList.toggle("on", teleOn);
      tele.hidden = !(teleOn && mode === "REEL");
    }
    fontBtn.addEventListener("click", () => { createFontIdx = (createFontIdx + 1) % CREATE_FONTS.length; applyCreateFont(); });
    moveEl.addEventListener("pointerdown", (e) => { drag = { x: e.clientX - ox, y: e.clientY - oy }; try { moveEl.setPointerCapture(e.pointerId); } catch (er) {} trashEl.hidden = false; e.preventDefault(); });
    moveEl.addEventListener("pointermove", (e) => {
      if (!drag) return;
      ox = e.clientX - drag.x; oy = e.clientY - drag.y;
      createBox.style.transform = `translate3d(${ox}px,${oy}px,0)`;
      const t = trashEl.getBoundingClientRect();
      trashEl.classList.toggle("hot", e.clientX > t.left - 24 && e.clientX < t.right + 24 && e.clientY > t.top - 24 && e.clientY < t.bottom + 24);
    });
    const endDrag = () => {
      if (!drag) return;
      const hot = trashEl.classList.contains("hot");
      drag = null; trashEl.hidden = true; trashEl.classList.remove("hot");
      if (hot) { createInput.value = ""; ox = 0; oy = 0; createBox.style.transform = ""; toast("Text removed"); }
    };
    moveEl.addEventListener("pointerup", endDrag); moveEl.addEventListener("pointercancel", endDrag);
    railEl.addEventListener("click", (e) => {
      const b = e.target.closest("[data-rtool]"); if (!b) return;
      const t = b.dataset.rtool;
      if (t === "length") { const L = [15, 30, 60, 90]; cfg.reelLen = L[(L.indexOf(cfg.reelLen) + 1) % L.length]; saveSettings(cfg); toast("Reel length " + cfg.reelLen + "s"); }
      else if (t === "tele") { teleOn = !teleOn; if (teleOn) setTimeout(() => { const ta = $(".cam-tele-in", tele); if (ta) ta.focus(); }, 40); }
      else toast(t === "music" ? "Music for Reels isn't available yet" : "Green Screen isn't available yet");
      syncReelUI();
    });
    const teleTick = () => {
      if (destroyed) return;
      if (teleOn && recording && mode === "REEL") { const ta = $(".cam-tele-in", tele); if (ta) ta.scrollTop += 0.6; }
      requestAnimationFrame(teleTick);
    };
    requestAnimationFrame(teleTick);
    applyCreateFont(); syncReelUI();

    $("[data-cam-undo]", root).addEventListener("click", () => {
      if (layoutShots.length) { layoutShots.pop(); syncRailUI(); }
    });

    $("[data-cam-flip]", root).addEventListener("click", () => {
      facingMode = facingMode === "user" ? "environment" : "user";
      cfg.lastFacing = facingMode; saveSettings(cfg);
      if (facingMode === "user") flashOn = false;
      flashBtn.classList.toggle("on", flashOn);
      flashBtn.innerHTML = flashOn ? ICONS.flashOn : ICONS.flashOff;
      startCamera(false);
    });

    const handlePickedFile = (f) => {
      if (!f) return;
      if (f.size > 50 * 1024 * 1024) { toast("Files can be up to 50 MB", "err"); return; }
      galleryFile = f;
      stopStream();
      fallbackBox.hidden = true;
      fallbackStage.hidden = true;
      videoEl.hidden = true;
      if (galleryObjUrl) { try { URL.revokeObjectURL(galleryObjUrl); } catch (e) {} }
      galleryObjUrl = URL.createObjectURL(f);
      if (f.type.startsWith("video/")) {
        openReview(f, f.type || "video/mp4", true);
        return;
      }
      const img = new Image();
      img.onload = () => {
        galleryImg = img;
        galleryStage.src = galleryObjUrl;
        galleryStage.hidden = false;
        applyLiveStageEffects();
        renderQuickFilters();
      };
      img.src = galleryObjUrl;
    };

    $$("[data-cam-mode]", root).forEach((b) => b.addEventListener("click", () => setMode(b.dataset.camMode)));
    $$("[data-cam-pick]", root).forEach((b) => b.addEventListener("click", () => fileInput.click()));
    $("[data-cam-native-btn]", root).addEventListener("click", () => {
      nativeInput.setAttribute("capture", facingMode === "user" ? "user" : "environment");
      nativeInput.click();
    });
    $("[data-cam-retry]", root).addEventListener("click", () => startCamera(false));

    fileInput.addEventListener("change", () => handlePickedFile(fileInput.files && fileInput.files[0]));
    nativeInput.addEventListener("change", () => handlePickedFile(nativeInput.files && nativeInput.files[0]));

    // Shutter tap vs Hold-to-record + Hands-free
    shutterBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (handsFreeMode) {
        if (recording) { stopRecording(); return; }
        if (cfg.timerSec) {
          toast(`Recording in ${cfg.timerSec}s...`);
          setTimeout(() => { if (!destroyed && !recording) startRecording(); }, cfg.timerSec * 1000);
        } else startRecording();
        return;
      }
      didHold = false;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        didHold = true;
        if (!createMode && !layoutMode && !boomerangMode) startRecording();
      }, 280);
    });
    const endShutter = () => {
      clearTimeout(holdTimer);
      if (handsFreeMode) return;
      if (didHold) stopRecording();
      else capturePhoto();
    };
    shutterBtn.addEventListener("pointerup", endShutter);
    shutterBtn.addEventListener("pointercancel", () => { clearTimeout(holdTimer); if (recording && !handsFreeMode) stopRecording(); });

    qfContainer.addEventListener("click", (e) => {
      const b = e.target.closest("[data-qf]"); if (!b) return;
      const ef = EFFECTS.find((x) => x.id === b.dataset.qf);
      if (!ef) return;
      activeEffect = activeEffect.id === ef.id ? EFFECTS[0] : ef;
      renderQuickFilters();
      syncRailUI();
    });

    // Restyle sheet interactions
    restyleBack.addEventListener("click", (e) => {
      if (e.target === restyleBack) { restyleBack.hidden = true; return; }
      const cat = e.target.closest("[data-ef-cat]");
      if (cat) { activeCat = cat.dataset.efCat; renderRestyleGrid(); return; }
      const card = e.target.closest("[data-ef-id]");
      if (card) {
        const ef = EFFECTS.find((x) => x.id === card.dataset.efId) || EFFECTS[0];
        activeEffect = ef;
        if (ef.id !== "normal") {
          recentIds = [ef.id].concat(recentIds.filter((id) => id !== ef.id)).slice(0, 3);
          renderQuickFilters();
        }
        syncRailUI();
        restyleBack.hidden = true;
        toast(ef.id === "normal" ? "Effect removed" : `Applied ${ef.name}`);
      }
    });
    $("[data-ef-search]", root).addEventListener("input", (e) => {
      searchQ = e.target.value || "";
      renderRestyleGrid();
    });
    settingsBack.addEventListener("click", (e) => { if (e.target === settingsBack) settingsBack.hidden = true; });

    // Review screen actions
    $("[data-rev-back]", root).addEventListener("click", () => {
      reviewEl.hidden = true;
      reviewMedia.innerHTML = "";
    });
    $("[data-rev-save]", root).addEventListener("click", () => {
      if (!captured) return;
      const a = document.createElement("a");
      a.href = captured.url;
      const ext = captured.isVideo ? ((captured.mime || "").includes("mp4") ? "mp4" : "webm") : "jpg";
      a.download = `lokachat-capture.${ext}`;
      document.body.appendChild(a); a.click(); a.remove();
    });
    reviewSend.addEventListener("click", async () => {
      if (!captured || reviewSend.disabled) return;
      if (mode === "REEL" && !captured.isVideo) { toast("Reels need a video. Hold the shutter to record.", "err"); return; }
      reviewSend.disabled = true;
      const cap = (reviewCap.value || "").trim();
      const postType = mode === "REEL" ? "clip" : mode === "POST" ? (captured.isVideo ? "video" : "photo") : "story";
      const vis = mode === "POST" || mode === "REEL" ? "public" : "followers";
      const mime = captured.mime || (captured.isVideo ? "video/webm" : "image/jpeg");
      const ext = captured.isVideo ? (mime.includes("mp4") ? "mp4" : "webm") : (mime.includes("png") ? "png" : "jpg");
      toast(mode === "INSTANTS" ? "Sending Instant..." : mode === "POST" ? "Sharing post..." : "Adding to your story...");
      try {
        const path = `${S.user.id}/${crypto.randomUUID()}/media.${ext}`;
        await api.upload(path, captured.blob, mime);
        await api.post("/posts/create", {
          type: postType,
          title: mode === "POST" ? (cap.slice(0, 80) || "New photo") : mode === "REEL" ? (cap.slice(0, 80) || "New reel") : "",
          caption: cap,
          visibility: vis,
          media_path: path,
          mime,
        });
        App.cacheDrop("stories", "mine:", "profile:", "feed:recommended", "feed:following", "feed:clips");
        closeCamera();
        toast(mode === "REEL" ? "Reel shared" : mode === "POST" ? "Shared to feed" : mode === "INSTANTS" ? "Instant shared" : "Added to your story");
        App.route();
      } catch (err) {
        reviewSend.disabled = false;
        fail(err, "Couldn't upload capture");
      }
    });

    // Swipe right-to-left on viewfinder stage to dismiss camera cleanly
    let sw0 = null;
    root.addEventListener("touchstart", (e) => {
      if (e.target.closest(".cam-sheet, .cam-review, .cam-quick-filters, .cam-create-input") || e.touches.length !== 1) return;
      sw0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    }, { passive: true });
    root.addEventListener("touchend", (e) => {
      if (!sw0) return;
      const t = e.changedTouches[0], dx = t.clientX - sw0.x, dy = t.clientY - sw0.y, dt = Date.now() - sw0.t;
      sw0 = null;
      if (dx < -80 && Math.abs(dy) < 50 && dt < 600 && restyleBack.hidden && reviewEl.hidden) closeCamera();
    }, { passive: true });

    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (!reviewEl.hidden) { reviewEl.hidden = true; reviewMedia.innerHTML = ""; }
      else if (!restyleBack.hidden) restyleBack.hidden = true;
      else if (!settingsBack.hidden) settingsBack.hidden = true;
      else closeCamera();
    };
    document.addEventListener("keydown", onKey);

    activeCam = {
      root,
      setMode,
      cleanup() {
        destroyed = true;
        cancelAnimationFrame(animRaf);
        cancelAnimationFrame(recDrawRaf);
        clearInterval(recTimer);
        clearTimeout(holdTimer);
        stopRecording();
        stopStream();
        if (galleryObjUrl) { try { URL.revokeObjectURL(galleryObjUrl); } catch (e) {} }
        if (captured && captured.url) URL.revokeObjectURL(captured.url);
        document.removeEventListener("keydown", onKey);
      },
    };

    syncRailUI();
    renderQuickFilters();
    startCamera(false).then(() => { if (!destroyed) renderQuickFilters(); });
    animRaf = requestAnimationFrame(tickFallback);
  };

  // ============================================================ Overrides & Triggers (+ Create, Story+, Home Left-to-Right Swipe)
  App.actions["add-story"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    App.closeMenus(); App.closeAllModals();
    App.openCamera("STORY");
  };

  App.actions["create-type"] = function (el) {
    const t = el && el.dataset && el.dataset.type;
    App.closeMenus(); App.closeAllModals();
    if (t === "story") { App.openCamera("STORY"); return; }
    if (t === "post") { App.openCamera("POST"); return; }
    if (App.openCreate) App.openCreate(t === "community" ? "post" : "reel");
  };

  // Swipe left-to-right from far left edge ONLY on the main Home sub-tab with no modal/sheet open
  const canSwipeCamera = () => {
    if (!S.user || activeCam || S.route !== "home") return false;
    if ((S.homeTab || "recommended") !== "recommended") return false;
    const b = document.body;
    if (b.dataset.route && b.dataset.route !== "home") return false;
    if (b.classList.contains("in-chat") || b.classList.contains("v31-fs-open")) return false;
    if (document.querySelector(".modal-back:not(.v34-closing),.drawer-back:not(.v34-closing),.story-view,.mctx-back,.p1-bs,.v9-sheet-backdrop,.call-ov,.live-ov,#loka-cam,.v27-scrim,.v25-full,.v25-pfp")) return false;
    if (document.querySelector(".vplayer.dragging,.vplayer.v31-dragging")) return false;
    return true;
  };
  const edgeStrip = document.createElement("div");
  edgeStrip.id = "loka-cam-edge";
  edgeStrip.setAttribute("aria-hidden", "true");
  edgeStrip.style.cssText = "position:fixed;left:0;top:56px;bottom:64px;width:20px;z-index:60;background:transparent;touch-action:pan-y;display:none;";
  document.body.appendChild(edgeStrip);
  syncEdgeStrip = () => {
    edgeStrip.style.display = canSwipeCamera() ? "block" : "none";
  };
  syncEdgeStrip();
  if (window.LokaBus) {
    window.LokaBus.onRoute(syncEdgeStrip);
    window.LokaBus.onDomChange(syncEdgeStrip, { pauseOnBusy: true });
  }
  window.addEventListener("hashchange", syncEdgeStrip, { passive: true });
  document.addEventListener("click", () => requestAnimationFrame(syncEdgeStrip), { passive: true });

  let edgeStart = null;
  edgeStrip.addEventListener("touchstart", (e) => {
    edgeStart = null;
    if (!canSwipeCamera() || e.touches.length !== 1) return;
    const t = e.touches[0];
    edgeStart = { x: t.clientX, y: t.clientY, opened: false };
  }, { passive: true });
  edgeStrip.addEventListener("touchmove", (e) => {
    if (!edgeStart || edgeStart.opened || e.touches.length !== 1) return;
    const t = e.touches[0], dx = t.clientX - edgeStart.x, dy = t.clientY - edgeStart.y;
    if (Math.abs(dy) > 14 && Math.abs(dy) >= Math.max(0, dx)) {
      edgeStart = null;
      return;
    }
    if (dx > 48 && dx > Math.abs(dy) * 1.2 && canSwipeCamera()) {
      edgeStart.opened = true;
      App.openCamera("STORY");
      syncEdgeStrip();
    }
  }, { passive: true });
  edgeStrip.addEventListener("touchend", (e) => {
    if (!edgeStart) return;
    const st = edgeStart;
    edgeStart = null;
    if (st.opened || !e.changedTouches || !e.changedTouches.length) return;
    const t = e.changedTouches[0], dx = t.clientX - st.x, dy = t.clientY - st.y;
    if (dx > 48 && dx > Math.abs(dy) * 1.2 && canSwipeCamera()) {
      App.openCamera("STORY");
      syncEdgeStrip();
    }
  }, { passive: true });
  edgeStrip.addEventListener("touchcancel", () => { edgeStart = null; }, { passive: true });

  const isInHScroll = (target, x0) => {
    if (!target || !target.closest) return false;
    const sb = target.closest(".story-bar,.v25-stories");
    if (sb && x0 <= 28 && sb.scrollLeft <= 2) return false;
    if (target.closest(".hscroll,.story-bar,.v25-stories,#v23-tray,.x-carousel,.x-reels")) return true;
    for (let el = target.nodeType === 1 ? target : target.parentElement; el && el !== document.body; el = el.parentElement) {
      const ox = getComputedStyle(el).overflowX;
      if ((ox === "auto" || ox === "scroll") && el.scrollWidth > el.clientWidth + 2) return true;
    }
    return false;
  };
  let homeEdgeSwipe = null;
  document.addEventListener("touchstart", (e) => {
    homeEdgeSwipe = null;
    if (!canSwipeCamera() || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX > 28) return;
    if (isInHScroll(e.target, t.clientX)) return;
    if (e.target.closest(".modal-back:not(.v34-closing),.drawer-back:not(.v34-closing),.story-view,.mctx-back,.p1-bs,.v9-sheet-backdrop,.vplayer.mini,.vplayer.v9-float,.vplayer.dragging,.reel-stage,.v25-vprog,.v27-scrim,input,textarea,select,[data-noswipe]")) return;
    homeEdgeSwipe = { x: t.clientX, y: t.clientY, t: Date.now(), tab: S.homeTab || "recommended" };
  }, { passive: true });
  document.addEventListener("touchcancel", () => { homeEdgeSwipe = null; }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (!homeEdgeSwipe) return;
    const t = e.changedTouches[0], dx = t.clientX - homeEdgeSwipe.x, dy = t.clientY - homeEdgeSwipe.y, dt = Date.now() - homeEdgeSwipe.t, startTab = homeEdgeSwipe.tab;
    homeEdgeSwipe = null;
    if (startTab === "recommended" && dx > 48 && dx > Math.abs(dy) * 1.2 && dt < 750 && canSwipeCamera()) {
      App.openCamera("STORY");
      syncEdgeStrip();
    }
  }, { passive: true });
})();
