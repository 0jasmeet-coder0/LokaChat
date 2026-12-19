/* LokaChat v23 (loaded last): instant 1-tap sheets, optimistic Share sheet, 24h Notes (themes, gold triggers, live iTunes/Audius
   vibe songs, audiences, prompts, affinity-ranked tray, DM note snapshots). Everything here overrides older behaviour. */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, toast, fail, modal } = App;
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full */ } };
  const svg = (d, fill) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="${fill || "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    x: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
    check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
    user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>'),
    users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3c2.2.7 3.5 2.6 3.5 5.7"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    palette: svg('<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.8 0-1.2-1-1.5-1-2.6 0-.9.7-1.6 1.7-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="14.5" cy="7" r="1"/>'),
    bookmark: svg('<path d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4.5L5 21V4.5a1 1 0 0 1 1-1z"/>'),
    bookmarkOn: svg('<path d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4.5L5 21V4.5a1 1 0 0 1 1-1z"/>', "currentColor"),
    pin: svg('<path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
    chat: svg('<path d="M4 5h16v11H9l-5 4z"/>'),
    star: svg('<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'),
    starOn: svg('<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', "currentColor"),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>'),
    heart: svg('<path d="M12 20.5s-8-4.8-8-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.9c0 5.8-8 10.6-8 10.6z"/>'),
    heartOn: svg('<path d="M12 20.5s-8-4.8-8-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.9c0 5.8-8 10.6-8 10.6z"/>', "currentColor"),
    play: svg('<path d="M8 5v14l11-7z"/>', "currentColor"),
    pause: svg('<path d="M8 5v14M16 5v14"/>'),
    send: svg('<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>'),
    trash: svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
    story: svg('<circle cx="12" cy="12" r="9" stroke-dasharray="3 2.5"/><path d="M12 8v8M8 12h8"/>'),
    sparkle: svg('<path d="M12 3c.8 5 4 8.2 9 9-5 .8-8.2 4-9 9-.8-5-4-8.2-9-9 5-.8 8.2-4 9-9z"/>'),
    link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
    out: svg('<path d="M12 3v12M7 8l5-5 5 5M5 14v6h14v-6"/>'),
    wa: svg('<path d="M4 20l1.4-4.2A8 8 0 1 1 8.3 18.7z"/><path d="M9 8.5c0 3.5 3 6.500 6.500 6.500l1-1.600-2.100-1-1 .9c-1-.4-2-1.400-2.400-2.400l.9-1-1-2.100z"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
    music: svg('<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>'),
    chevDown: svg('<path d="m6 9 6 6 6-6"/>'),
    chevLeft: svg('<path d="m15 5-7 7 7 7"/>'),
    groupPlus: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M19 8v6M16 11h6"/>'),
  };

  // ============================================================ 0. 1-tap: no double opens, no swallowed taps
  const LOCK = '[data-action="share"],[data-action="note-new"],[data-action="note-view"],[data-action="v23-note"],[data-action="new-chat"],[data-action="chat-info"],[data-action="v13-ask"]';
  window.addEventListener("click", (e) => {            // capture phase: a second tap inside 250ms never reaches the opener
    const el = e.target.closest && e.target.closest(LOCK); if (!el) return;
    if (el.dataset.busy) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    el.dataset.busy = "1"; setTimeout(() => { delete el.dataset.busy; }, 250);
  }, true);
  /** v17 rebuilds #v17-list on every sync; identical html is skipped so a tap is never lost to a re-render. */
  function guardList(list) {
    if (!list || list._v23) return;
    list._v23 = 1;
    const d = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML"); let last = null;
    Object.defineProperty(list, "innerHTML", { configurable: true, get() { return d.get.call(this); },
      set(v) { if (v === last && v !== "" && this.childElementCount) return; last = v; d.set.call(this, v); } });
  }

  // ============================================================ shared helpers
  const safeUrl = (u) => (/^https:\/\//i.test(String(u || "")) ? String(u) : "");
  const picOf = (u) => safeUrl(u && (u.avatar_url || u.avatar));
  /** Real profile picture, or a monochrome silhouette - never a coloured initial box. */
  const av = (u, cls) => picOf(u)
    ? `<img class="v23-av ${cls || ""}" src="${esc(picOf(u))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : `<span class="v23-av ph ${cls || ""}">${I.user}</span>`;
  document.addEventListener("error", (e) => {
    const t = e.target;
    if (t && t.tagName === "IMG" && t.classList.contains("v23-av")) t.replaceWith(Object.assign(document.createElement("span"), { className: "v23-av ph " + t.className.replace(/v23-av|ph/g, "").trim(), innerHTML: I.user }));
  }, true);
  const THEMES = ["default", "gold", "sunset", "midnight", "neon", "pastel", "dual_brand"];
  const theme = (t) => (THEMES.includes(t) ? t : "default");
  // v34.7: Instagram-style note "vibe" modes (Classic + 4 themed moods with a top-left special badge)
  const VIBES = ["classic", "heart", "disco", "chill", "fire"];
  const vibe = (v) => (VIBES.includes(v) ? v : "classic");
  const VB_LABEL = { classic: "Classic", heart: "Heart", disco: "Disco", chill: "Chill", fire: "Fire" };
  const vbSvg = (d) => `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">${d}</svg>`;
  const VB_BADGE = {
    heart: vbSvg('<path fill="#BE185D" d="M9 20 3.6 14C-1 8.5 5 3 9.4 7c4.4-4 10.2 1.5 5.6 7z"/><path fill="#FF4D8D" d="M14 20 7.8 13.5C3.6 8.8 9.6 3 14 7.6c4.6-4.6 10.2 1.3 6 6z"/><path fill="#FFF0F5" d="M9 9c1-1.7 3-2 4.4-.6-1.8-.4-3.1.4-4.4 1.7z"/><path fill="#FFB3D0" d="M16 17.7c2.4-2.1 4.1-4.2 4.5-6.1.2 2.6-1.6 4.8-4.5 6.1z"/>'),
    disco: vbSvg('<circle cx="11" cy="13" r="8" fill="#A5B4FC"/><path fill="#E0E7FF" d="m5 8 4-2 1 4-4 1zm5-2 4 .2 1 4-5-.2zM6 12l4-1v4l-4 .5zm5-1 4 .2-.3 4-3.7-.2z"/><path fill="#6366F1" d="m16 8 3 3v3l-4 1zm-10 8 4 .2 1 4-3-1zm5 0 4 .2-1 3.8-3 .2zm5-.2 3-1-2 4-2 1z"/><path fill="#FFF" d="m19 1 1.1 3.8L24 6l-3.9 1.1L19 11l-1.1-3.9L14 6l3.9-1.2z"/>'),
    chill: vbSvg('<path fill="#818CF8" d="M15.8 3.1A9.3 9.3 0 1 0 21 17.2 8.1 8.1 0 0 1 15.8 3.1z"/><path fill="#A5B4FC" d="M13.6 3.2A8.1 8.1 0 1 0 19 17 8 8 0 0 1 13.6 3.2z"/><path fill="#E0E7FF" d="m18 3 1.2 3.7L23 8l-3.8 1.2L18 13l-1.3-3.8L13 8l3.7-1.3z"/>'),
    fire: vbSvg('<path fill="#FB7185" d="M13 2c1 5 6 6.5 7 12a8 8 0 1 1-15.6 1c0-3.7 2.2-6.2 4.2-8 .1 3.1 1.5 4.6 2.5 5.2C9.8 8 13 5.7 13 2z"/><path fill="#FDBA74" d="M13.5 10c.6 3 4.2 4.5 4.2 8a5.2 5.2 0 0 1-10.3 0c0-2.2 1.6-4.4 3-5.6.1 2 1 3 2 3.7-.3-2.3 1.2-4.6 1.1-6.1z"/><path fill="#FFF1C2" d="M13 16c.4 1.4 2 2.2 2 3.7a2.8 2.8 0 0 1-5.6 0c0-1.5 1.6-2.7 2.1-3.7l.8 1.8z"/>'),
  };
  /** Top-left special badge (only for the four themed vibes; Classic stays clean). */
  const vibeBadge = (v) => (VB_BADGE[v] ? `<i class="v23-vb vb-b-${v}" aria-hidden="true">${VB_BADGE[v]}</i>` : "");
  // v34.8: living decorative stage behind the floating cinema lyrics on an emotional Vibe Note (pure CSS; pointer-events: none)
  const particles = (kind, count) => Array.from({ length: count }, (_, i) =>
    `<i class="v23-particle ${kind}" style="--x:${(i * 37 + 11) % 100}%;--size:${5 + (i * 7) % 20}px;--duration:${5 + (i * 3) % 6}s;--delay:-${(i * 1.7) % 11}s;--drift:${(i % 2 ? 1 : -1) * (12 + i % 32)}px"></i>`).join("");
  const VB_FX = {
    disco: '<div class="v23-ball"><span class="v23-cord"></span><canvas width="88" height="88" aria-hidden="true"></canvas></div><div class="v23-light left"></div><div class="v23-light right"></div><div class="v23-sparks">' + particles("spark", 24) + '</div>',
    heart: '<div class="v23-spot"></div><div class="v23-fl-hearts">' + particles("heart", 18) + '</div><div class="v23-dust">' + particles("dust", 32) + '</div>',
    // Chill / Night stays pure code (no chill.mp4): aurora + starfield + one main comet and three small extra comets from varied sky positions / angles
    chill: '<div class="v23-aurora"></div><div class="v23-stars"></div><div class="v23-shoot"></div><div class="v23-shoot c2"></div><div class="v23-shoot c3"></div><div class="v23-shoot c4"></div>',
    fire: '<div class="v23-dusk"></div><div class="v23-embers">' + particles("ember", 32) + '</div>',
  };
  // Project latitude and longitude tiles onto the visible hemisphere.
  function mountDiscoBall(canvas) {
    const ctx = canvas && canvas.getContext("2d");
    if (!ctx) return () => {};
    const size = 88, scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvas.height = Math.round(size * scale);
    ctx.scale(scale, scale);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const colors = ["#A5B4FC", "#67E8F9", "#E0E7FF", "#C084FC", "#F0ABFC", "#818CF8"];
    const point = (lat, lon) => [
      44 + 41 * Math.cos(lat) * Math.sin(lon),
      44 + 41 * Math.sin(lat),
      Math.cos(lat) * Math.cos(lon)
    ];
    let frame = 0, start = null, alive = true;
    function draw(time) {
      if (!alive) return;
      if (start === null) start = time;
      const phase = reduced ? 0 : (time - start) * 0.00065;
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.beginPath(); ctx.arc(44, 44, 42, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = "#17152E"; ctx.fillRect(0, 0, size, size);
      const tiles = [];
      for (let row = 0; row < 16; row++) {
        const a = -Math.PI / 2 + row * Math.PI / 16, b = a + Math.PI / 16;
        for (let col = 0; col < 32; col++) {
          const l = col * Math.PI * 2 / 32 + phase, r = l + Math.PI * 2 / 32;
          const z = Math.cos((a + b) / 2) * Math.cos((l + r) / 2);
          if (z <= 0) continue;
          tiles.push({ z, row, col, points: [point(a, l), point(a, r), point(b, r), point(b, l)] });
        }
      }
      tiles.sort((a, b) => a.z - b.z);
      tiles.forEach(({ z, row, col, points }) => {
        ctx.beginPath();
        points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.closePath();
        ctx.fillStyle = colors[(row * 11 + col * 7 + (row * col) % 5) % colors.length];
        ctx.fill();
        ctx.strokeStyle = "rgba(20,18,48," + (0.35 + (1 - z) * 0.5) + ")";
        ctx.lineWidth = 0.8; ctx.stroke();
      });
      const shade = ctx.createRadialGradient(28, 23, 2, 44, 44, 44);
      shade.addColorStop(0, "rgba(255,255,255,.65)");
      shade.addColorStop(.34, "rgba(255,255,255,.08)");
      shade.addColorStop(.72, "rgba(16,12,42,.15)");
      shade.addColorStop(1, "rgba(8,6,26,.85)");
      ctx.fillStyle = shade; ctx.fillRect(0, 0, size, size);
      ctx.restore();
      if (!reduced) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => { alive = false; cancelAnimationFrame(frame); };
  }
  // v35.3: Disco / Heart / Fire play a looping .mp4 whose baked-in grey/white checkerboard is keyed out live onto a canvas.
  // Chill is deliberately absent (pure code). If a file is missing or fails to decode, the CSS stage above simply stays.
  const VB_MP4 = { fire: "assets/vibes/fire.mp4" };
  /** Mounts the hidden <video> + keyed <canvas class="v23-mp4-canvas"> inside `fx`. Returns a teardown that stops the rAF loop and releases the video. */
  function mountVibeMp4(fx, vb) {
    const src = VB_MP4[vb];
    if (!fx || !src || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) return () => {};
    const video = document.createElement("video");
    video.className = "v23-mp4-src";
    video.muted = true; video.defaultMuted = true; video.loop = true; video.autoplay = true; video.playsInline = true;
    ["muted", "loop", "playsinline", "webkit-playsinline", "autoplay"].forEach((a) => video.setAttribute(a, ""));
    video.preload = "auto";
    const canvas = document.createElement("canvas");
    canvas.className = "v23-mp4-canvas";
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return () => {};
    fx.appendChild(video); fx.appendChild(canvas);
    let alive = true, raf = 0, last = 0, shown = false, W = 0, H = 0, K = null, state = null, queue = null;
    const stop = () => {
      if (!alive) return;
      alive = false; cancelAnimationFrame(raf);
      try { video.pause(); video.removeAttribute("src"); video.load(); } catch (e) { /* ignore */ }
      video.remove(); canvas.remove(); fx.classList.remove("has-mp4");
    };
    const size = () => {
      const vw = video.videoWidth, vh = video.videoHeight;
      if (!vw || !vh) return false;
      const s = Math.min(1, 320 / vw), w = Math.max(2, Math.round(vw * s)), h = Math.max(2, Math.round(vh * s));
      if (w !== W || h !== H) {
        W = w; H = h; canvas.width = w; canvas.height = h;
        K = new Uint8Array(w * h); state = new Uint8Array(w * h); queue = new Int32Array(w * h);
      }
      return true;
    };
    // Neutral near-white / light-grey (max-min < 22 and min > 165) is the checkerboard. Pixels get a feathered key (0..255);
    // connected key regions that are large or touch the frame edge are the backdrop (alpha -> 0), while small enclosed regions
    // (the white sparkle cores inside the glow) and every saturated colour pixel are kept.
    const keyFrame = (d) => {
      const N = W * H, maxCore = Math.max(60, Math.round(N * 0.012));
      for (let p = 0, i = 0; p < N; p++, i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b), sat = mx - mn;
        const ns = sat >= 22 ? 0 : sat <= 10 ? 1 : (22 - sat) / 12;
        const bs = mn <= 165 ? 0 : mn >= 185 ? 1 : (mn - 165) / 20;
        K[p] = (ns * bs * 255 + 0.5) | 0;
      }
      state.fill(0);
      for (let s = 0; s < N; s++) {
        if (K[s] <= 127 || state[s] !== 0) continue;
        let head = 0, tail = 0, edge = false;
        queue[tail++] = s; state[s] = 3;
        while (head < tail) {
          const p = queue[head++], x = p % W, y = (p / W) | 0;
          if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
          if (x > 0 && K[p - 1] > 127 && state[p - 1] === 0) { state[p - 1] = 3; queue[tail++] = p - 1; }
          if (x < W - 1 && K[p + 1] > 127 && state[p + 1] === 0) { state[p + 1] = 3; queue[tail++] = p + 1; }
          if (y > 0 && K[p - W] > 127 && state[p - W] === 0) { state[p - W] = 3; queue[tail++] = p - W; }
          if (y < H - 1 && K[p + W] > 127 && state[p + W] === 0) { state[p + W] = 3; queue[tail++] = p + W; }
        }
        const bg = edge || tail > maxCore ? 2 : 1;
        for (let q = 0; q < tail; q++) state[queue[q]] = bg;
      }
      for (let p = 0; p < N; p++) {
        const k = K[p];
        if (state[p] === 2) { d[p * 4 + 3] = k >= 200 ? 0 : (255 * (1 - (k - 110) / 90)) | 0; continue; }   // backdrop: feathered to fully clear
        if (k > 0 && state[p] !== 1) {                                                                         // soft fringe next to the backdrop
          const x = p % W, y = (p / W) | 0;
          if ((x > 0 && state[p - 1] === 2) || (x < W - 1 && state[p + 1] === 2) || (y > 0 && state[p - W] === 2) || (y < H - 1 && state[p + W] === 2)) d[p * 4 + 3] = (255 * (1 - k / 255)) | 0;
        }
      }
    };
    const frame = (t) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      if (t - last < 30 || video.readyState < 2 || !size()) return;   // ~30 fps is plenty for a decorative loop
      last = t;
      try {
        ctx.drawImage(video, 0, 0, W, H);
        const img = ctx.getImageData(0, 0, W, H);
        keyFrame(img.data);
        ctx.putImageData(img, 0, 0);
      } catch (e) { stop(); return; }
      if (!shown) { shown = true; fx.classList.add("has-mp4"); }
    };
    video.addEventListener("error", stop);      // missing / undecodable file: the CSS stage stays
    video.src = src;
    const go = video.play();
    if (go && go.catch) go.catch(() => {});
    raf = requestAnimationFrame(frame);
    return stop;
  }
  const stripNoteClose = (m) => {
    if (!m) return;
    [m.back, m.el].forEach((root) => {
      if (!root) return;
      $$('[data-bs="close"], .m-close, .v23-close, .x, [data-action="close-modal"], [data-k="x"]', root).forEach((btn) => btn.remove());
    });
    if (m.el) {
      $$("button, [role=button], [data-k], .v254-song", m.el).forEach((btn) => { btn.dataset.nolock = "1"; });
    }
  };
  const cover = (t, cls) => (t && safeUrl(t.cover_url || t.cover) ? `<img class="${cls || "v23-cv"}" src="${esc(safeUrl(t.cover_url || t.cover))}" alt="" loading="lazy" decoding="async">` : `<span class="${cls || "v23-cv"} ph">${I.bookmark}</span>`);
  const slideClose = (m) => {
    const el = m.el; el.style.transition = "transform 320ms cubic-bezier(0.32,0.72,0,1)"; el.style.transform = "translate3d(0,100%,0)";
    setTimeout(() => m.close(), 300);
  };

  // ============================================================ audio preview (singleton Audio; 30 s clip, src + startTime guard)
  const player = window.__LokaAudio || (window.__LokaAudio = new Audio());   // v28.3: one element for clips + previews
  let stopTimer = 0, playing = "", playKey = "", startedAt = 0, seq = 0, busy = false, cancelLoad = null, clip = null;
  const clearBuffering = () => $$(".v285-buffering").forEach((n) => n.classList.remove("v285-buffering"));
  const stopPreview = () => {
    seq++; busy = false;
    clearTimeout(stopTimer);
    if (cancelLoad) cancelLoad();
    if (playing) { try { player.pause(); player.removeAttribute("src"); player.load(); } catch (e) { /* ignore */ } }
    playing = ""; playKey = ""; startedAt = 0; clip = null;
    clearBuffering();
    $$(".v23-playing").forEach((n) => n.classList.remove("v23-playing"));
  };
  const origPlayClip = App.playClip, origStopClip = App.stopClip;
  if (origStopClip) App.stopClip = function () { stopPreview(); return origStopClip.apply(this, arguments); };
  if (origPlayClip) {
    App.playClip = function (t, muted) {
      if (t && t.url && $(".modal.lib10")) { App.lastClip = t; playTrim(t); return undefined; }   // music picker: buffered start
      stopPreview();
      return origPlayClip.call(this, t, muted);
    };
  }
  /** v28.5: buffer first, then seek, then call play() exactly once. */
  function buffered(url, from, node, onStart) {
    const my = seq;
    let done = false, timer = 0;
    playing = url; busy = true;
    [node, $(".modal.lib10")].forEach((n) => { if (n) n.classList.add("v285-buffering"); });
    const off = () => {
      done = true; clearTimeout(timer); cancelLoad = null;
      player.removeEventListener("loadeddata", go); player.removeEventListener("canplay", go); player.removeEventListener("error", bad);
    };
    const stopWith = (msg) => { stopPreview(); toast(msg, "err"); };
    function bad() { if (done) return; off(); stopWith("Couldn't play this preview"); }
    function go() {
      if (done) return;
      off();
      if (from && player.duration > 0 && from > player.duration - 2) { from = 0; if (clip) clip.from = 0; }   // trim past the end of the file
      if (from) { try { player.currentTime = from; } catch (e) { /* ignore */ } }
      player.play().then(() => {
        if (my !== seq) return;
        busy = false; startedAt = Date.now(); clearBuffering();
        if (onStart) onStart();
      }).catch((e) => { if (my === seq) stopWith(e && e.name === "NotAllowedError" ? "Tap again to play" : "Couldn't play this preview"); });
    }
    player.addEventListener("loadeddata", go); player.addEventListener("canplay", go); player.addEventListener("error", bad);
    cancelLoad = off;
    timer = setTimeout(bad, 20000);
    player.muted = false; player.preload = "auto"; player.src = url; player.load();
  }
  function preview(t, node) {
    const url = t && (t.preview_url || t.url);
    if (!url || !safeUrl(url)) return;
    const from = trimOf(t), key = url + "|" + from;
    if (playKey === key) {
      if (busy) { stopPreview(); return; }
      if (Date.now() - startedAt < 150) return;   // duplicate tap
      startedAt = Date.now();
      clearTimeout(stopTimer);
      if (player.paused) {                                 // tap again = resume from currentTime
        if (node) node.classList.add("v23-playing");
        player.play().catch(() => stopPreview());
      } else {                                             // tap = pause
        player.pause();
        if (node) node.classList.remove("v23-playing");
      }
      return;
    }
    stopPreview();
    try { if (App.stopClip) App.stopClip(); if (App.stopChip) App.stopChip(); } catch (e) { /* ignore */ }
    playKey = key;
    if (node) node.classList.add("v23-playing");
    clip = { from, len: 30 };                              // v31.3: the 30s window loops until the sheet closes
    buffered(url, from, node);
  }
  /** Music picker: loops the selected window. */
  function playTrim(o) {
    const from = Math.max(0, Number(o.start) || 0), key = "lib|" + o.url + "|" + from;
    if (playKey === key && (busy || !player.paused)) return;
    stopPreview();
    try { if (origStopClip) origStopClip.call(App); } catch (e) { /* ignore */ }
    playKey = key; clip = { from, len: Number(o.len) || 0 };
    buffered(o.url, from, null);
  }
  player.addEventListener("timeupdate", () => { if (clip && clip.len && !busy && player.currentTime >= clip.from + clip.len) player.currentTime = clip.from; });
  player.addEventListener("ended", () => {
    if (clip) { player.currentTime = clip.from; player.play().catch(() => {}); } else stopPreview();
  });

  // ============================================================ live song search: iTunes first, Audius fallback
  const MOODS = [
    ["study", /\b(study|studying|coding|code|exam|focus|late night|work)\b|💻|📚/i, "lofi study beats"],
    ["gym", /\b(gym|workout|lift|run|running|grind)\b|💪|🏋/i, "workout motivation"],
    ["missing", /\b(miss|missing|sad|lonely|alone|heartbreak|cry)\b|💔|😢|😭|🥺/i, "missing you"],
    ["rain", /\b(rain|rainy|monsoon|drive|driving|road)\b|🌧|☔|🚗/i, "rainy night drive"],
    ["birthday", /\b(birthday|hbd|congrats|win|party|celebrate)\b|🎉|🎂|🏆|🥳/i, "celebration party hits"],
    ["love", /\b(love|crush|date)\b|❤|😍|🥰/i, "romantic love songs"],
    ["sleep", /\b(sleep|tired|night|dream)\b|😴|🌙/i, "calm sleep acoustic"],
    ["happy", /\b(happy|good day|vibe|chill|sun)\b|😊|😎|☀/i, "feel good hits"],
  ];
  const termFor = (text) => { const m = MOODS.find((x) => x[1].test(text || "")); return m ? m[2] : "trending hits"; };
  const songCache = new Map();
  let appleChartCache = null;
  let appleChartPromise = null;
  const SEED_TRENDING = [
    { track_id: "seed_t1", title: "Aaj Ki Raat", artist: "Sachin-Jigar, Madhubanti Bagchi", dur: 210, search: "Aaj Ki Raat Sachin Jigar" },
    { track_id: "seed_t2", title: "Tauba Tauba", artist: "Karan Aujla", dur: 195, search: "Tauba Tauba Karan Aujla" },
    { track_id: "seed_t3", title: "Ishq", artist: "Faheem Abdullah, Rauhan Malik", dur: 224, search: "Ishq Faheem Abdullah" },
    { track_id: "seed_t4", title: "APT.", artist: "ROSE & Bruno Mars", dur: 170, search: "APT Rose Bruno Mars" },
    { track_id: "seed_t5", title: "Die With A Smile", artist: "Lady Gaga & Bruno Mars", dur: 251, search: "Die With A Smile Lady Gaga" },
    { track_id: "seed_t6", title: "Jo Tum Mere Ho", artist: "Anuv Jain", dur: 252, search: "Jo Tum Mere Ho Anuv Jain" },
  ];
  const SEED_FORYOU = [
    { track_id: "seed_f1", title: "Husn", artist: "Anuv Jain", dur: 218, search: "Husn Anuv Jain" },
    { track_id: "seed_f2", title: "Kesariya", artist: "Pritam, Arijit Singh", dur: 268, search: "Kesariya Arijit Singh" },
    { track_id: "seed_f3", title: "Night Changes", artist: "One Direction", dur: 226, search: "Night Changes One Direction" },
    { track_id: "seed_f4", title: "Birds of a Feather", artist: "Billie Eilish", dur: 210, search: "Birds of a Feather Billie Eilish" },
    { track_id: "seed_f5", title: "Apna Bana Le", artist: "Arijit Singh, Sachin-Jigar", dur: 261, search: "Apna Bana Le Arijit Singh" },
    { track_id: "seed_f6", title: "Blinding Lights", artist: "The Weeknd", dur: 200, search: "Blinding Lights The Weeknd" },
  ];
  const timed = (url, ms) => { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); return fetch(url, { signal: c.signal }).finally(() => clearTimeout(t)).then((r) => r.json()); };
  async function fromItunes(term) {
    const j = await timed("https://itunes.apple.com/search?media=music&entity=song&country=IN&limit=10&term=" + encodeURIComponent(term), 3500);
    return (j.results || []).filter((x) => x.previewUrl && x.trackName).map((x) => ({
      track_id: String(x.trackId), title: x.trackName, artist: x.artistName || "", preview_url: x.previewUrl, start_ms: 0,
      dur: x.trackTimeMillis ? Math.round(x.trackTimeMillis / 1000) : 0,
      cover_url: String(x.artworkUrl100 || "").replace("100x100", "200x200") }));
  }
  async function loadAppleCharts() {
    if (appleChartCache) return appleChartCache;
    if (appleChartPromise) return appleChartPromise;
    appleChartPromise = (async () => {
      let trending = [];
      let forYou = [];
      try {
        const rss = await timed("https://itunes.apple.com/in/rss/topsongs/limit=15/json", 3800);
        const entries = (rss && rss.feed && rss.feed.entry) || [];
        trending = entries.map((en) => {
          const links = Array.isArray(en.link) ? en.link : (en.link ? [en.link] : []);
          const enc = links.find((l) => l && l.attributes && l.attributes.rel === "enclosure");
          const imgs = Array.isArray(en["im:image"]) ? en["im:image"] : [];
          const art = (imgs[imgs.length - 1] && imgs[imgs.length - 1].label) || "";
          const rawId = (en.id && en.id.attributes && en.id.attributes["im:id"]) || "";
          return {
            track_id: String(rawId || (en["im:name"] && en["im:name"].label) || ""),
            title: (en["im:name"] && en["im:name"].label) || "",
            artist: (en["im:artist"] && en["im:artist"].label) || "",
            preview_url: (enc && enc.attributes && enc.attributes.href) || "",
            cover_url: String(art).replace(/\/\d+x\d+bb\./, "/200x200bb."),
            start_ms: 0,
            dur: 30,
          };
        }).filter((t) => t.title && /^https:\/\//i.test(t.preview_url || ""));
      } catch (e) { /* fallback below */ }
      try {
        const [tList, rList] = await Promise.all([
          trending.length ? Promise.resolve(trending) : fromItunes("top bollywood hits").catch(() => []),
          fromItunes("arijit singh anuv jain chill hits").catch(() => []),
        ]);
        trending = tList;
        forYou = rList;
      } catch (e) { /* ignore */ }
      const merged = {
        trending: trending.length ? trending : SEED_TRENDING.slice(),
        forYou: forYou.length ? forYou : SEED_FORYOU.slice(),
      };
      if (trending.length || forYou.length) appleChartCache = merged;
      return merged;
    })().finally(() => { appleChartPromise = null; });
    return appleChartPromise;
  }
  async function fromAudius(term) {
    const j = await timed("https://api.audius.co/v1/tracks/search?app_name=lokachat&limit=8&query=" + encodeURIComponent(term), 3500);
    return (j.data || []).map((t) => ({ track_id: String(t.id), title: t.title, artist: (t.user && t.user.name) || "", start_ms: 0,
      dur: t.duration ? Math.round(Number(t.duration)) : 0,
      cover_url: (t.artwork && (t.artwork["480x480"] || t.artwork["150x150"])) || "",
      preview_url: "https://api.audius.co/v1/tracks/" + encodeURIComponent(t.id) + "/stream?app_name=lokachat" }));
  }
  async function findSongs(term, mood) {
    if (songCache.has(term)) return songCache.get(term);
    let out = [];
    try { out = await fromItunes(term); } catch (e) { /* try the server, then Audius */ }
    if (!out.length && mood) { try { out = (await api.post("/notes/recommend-songs", { text: mood })).tracks || []; } catch (e) { /* next */ } }
    if (!out.length) { try { out = await fromAudius(term); } catch (e) { /* none */ } }
    if (out.length) songCache.set(term, out);
    return out;
  }
  async function resolveTrack(t) {
    if (!t) return null;
    if (/^https:\/\//i.test(t.preview_url || "")) return t;
    const q = t.search || `${t.title || ""} ${t.artist || ""}`.trim();
    const list = await findSongs(q, "");
    const match = (list && list[0]) || null;
    return match ? Object.assign({}, t, match) : null;
  }

  // ============================================================ notes state + tray
  let notes = [];
  const seenKey = () => "loka_v23_seen:" + (S.user ? S.user.id : "");
  const keyOf = (n) => n.user.id + ":" + n.created_at;
  const isSeen = (n) => read(seenKey(), []).includes(keyOf(n));
  const mark = (n) => { const l = read(seenKey(), []); if (!l.includes(keyOf(n))) write(seenKey(), l.concat(keyOf(n)).slice(-150)); };
  const mine = () => (S.user ? notes.find((n) => n.user.id === S.user.id) : null);
  const setNotes = (list) => { notes = list; try { App.cacheSet("notes", list); } catch (e) { /* cache optional */ } paintTray(); prefetchLyrics(list); };   // v26: lyrics are fetched before the note is ever opened

  let loading = false, notesLoadedUser = "";
  App.loadNotes = async function (force) {
    if (!S.user || loading) return notes;
    const uid = String(S.user.id || "");
    if (!force && notesLoadedUser === uid && App.cacheGet("notes")) return notes;
    loading = true;
    try {
      const keys = read(seenKey(), []).slice(-80).join(",");
      const r = await api.get("/notes/tray?seen=" + encodeURIComponent(keys));
      notesLoadedUser = uid;
      setNotes(r.notes || []);
    } catch (e) { /* keep the last good tray */ } finally { loading = false; }
    return notes;
  };

  /** v26: where the song clip starts, in seconds (start_ms from the scissors, or start_sec / clip_start when a note stores those). */
  function trimOf(t) { return Math.max(0, (Number(t && t.start_ms) || 0) / 1000 || Number(t && t.start_sec) || Number(t && t.clip_start) || 0); }

  const leftText = (n) => Math.max(1, Math.ceil((new Date(n.expires_at) - Date.now()) / 3600000)) + "h left";
  function bubble(n, own) {
    const t = n.music_track, q = n.prompt_question, vb = vibe(n.vibe), emo = vb !== "classic";
    // v34.8: an emotional Vibe Note marquees its song title so friends feel the mood before tapping; Classic stays clean
    const title = t ? (emo ? `<span class="v23-mq-clip"><b class="mq"><i>${esc(t.title)}</i></b></span>` : `<b>${esc(t.title)}</b>`) : "";
    return `<span class="v23-bub t-${theme(n.theme_color)} vb-${vb}" data-vibe="${vb}">${vibeBadge(vb)}${q ? `<i class="q">${esc(q)}</i>` : ""}${t ? `<span class="m"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 10v4M12 5v14M18 8v8"/></svg>${title}</span><small class="ar">${esc(t.artist || "")}</small>` : ""}${n.text ? `<span class="tx">${esc(n.text)}</span>` : ""}${own && !n.text && !t ? '<span class="tx">Note</span>' : ""}</span>`;
  }
  function trayHtml() {
    if (!S.user) return "";
    const me = mine(), list = notes.filter((n) => n.user.id !== S.user.id);
    list.sort((a, b) => isSeen(a) - isSeen(b));                    // seen notes slide to the right; server score orders the rest
    const own = me
      ? `<button type="button" class="v23-item own" data-action="v23-note" data-user="${esc(me.user.username)}">${bubble(me, true)}<span class="v23-ring">${av(S.user)}</span><small class="nm">Your note</small></button>`
      : `<button type="button" class="v23-item own" data-action="note-new"><span class="v23-bub t-default add"><span class="tx v29-ph">${["What's today...", "Share a thought...", "On your mind?", "Current vibe..."][Math.floor(Date.now() / 60000) % 4]}</span></span><span class="v23-ring">${av(S.user)}</span><small class="nm">Your note</small></button>`;
    return own + list.map((n) => `<button type="button" class="v23-item ${isSeen(n) ? "seen" : ""} ${n.close_friend ? "cf" : ""} ${n.glow || (n.user && (n.user.is_official === true || String(n.user.username || "").toLowerCase() === "jxss_oni")) ? "glow" : ""}" data-action="v23-note" data-user="${esc(n.user.username)}">${bubble(n)}<span class="v23-ring">${av(n.user)}${n.close_friend ? `<i class="cfs">${I.starOn}</i>` : ""}${n.liked ? `<i class="v24-hb">${I.heartOn}</i>` : ""}</span><small class="nm">${esc(n.user.username)}</small></button>`).join("");
  }
  function paintTray() {
    const box = $("#v23-tray"); if (!box) return;
    const html = trayHtml();
    if (box._h !== html) { box._h = html; box.innerHTML = html; }   // never rebuild identical markup mid-tap
  }
  function ensureTray() {
    const row = $("#notes-row");
    if (!row || !S.user) return;
    const existing = $("#v23-tray");
    if (existing && existing.parentElement !== row.parentElement) row.before(existing);
    if (!row.previousElementSibling || row.previousElementSibling.id !== "v23-tray") {
      $$("#v23-tray").forEach((n) => n.remove());
      const box = document.createElement("div"); box.id = "v23-tray"; box.dataset.noswipe = "";
      row.before(box); paintTray();
      if (!notes.length) App.loadNotes();
    }
    guardList($("#v17-list"));
  }

  // ============================================================ composer
  const PROMPT_FALLBACK = [["song_of_day", "What's your song of the day?"], ["weekend", "Weekend plans?"], ["hot_take", "Hot take of the day"], ["watching", "Currently watching..."], ["mood_emoji", "Mood in one emoji"]];
  const TRY = { song_of_day: ["Right now it's ", "On repeat: "], weekend: ["Chilling at home", "Out with friends"], hot_take: ["Unpopular opinion: ", "Tea > coffee"], watching: ["A movie night", "Binge-watching "], mood_emoji: ["😎", "🥹", "🔥"] };
  const GOLD = /\b(birthday|hbd|gold|congrats|win)\b|🏆|✨|🎉|👑/i;
  const AUD = [["mutual_followers", "Mutual followers", "users"], ["close_friends", "Close Friends", "star"], ["custom_list", "Custom list", "user"]];

  // v28.5: note privacy / audience settings cached on the device, so both sheets render with no network wait
  const cfgKey = () => "loka_v23_notecfg:" + (S.user ? S.user.id : "");
  const noteCfg = () => read(cfgKey(), {});
  const saveCfg = (patch) => write(cfgKey(), Object.assign(noteCfg(), patch));
  const closeEdits = new Map();   // Close Friends taps from this session win over an older server reply
  const editKey = (u) => (S.user ? S.user.id : "") + ":" + u;
  const withEdits = (list) => (list || []).map((p) => (closeEdits.has(editKey(p.username)) ? Object.assign({}, p, { close: closeEdits.get(editKey(p.username)) }) : p));

  function openComposer() {
    const old = mine(), saved = noteCfg();
    const st = { text: old ? old.text : "", theme: old ? theme(old.theme_color) : "default", manual: !!old && old.theme_color !== "default", vibe: old ? vibe(old.vibe) : "classic",
      track: old && old.music_track ? Object.assign({}, old.music_track) : null, prompt: old && old.prompt_id ? { id: old.prompt_id, q: old.prompt_question } : null,
      lyricOffsetSec: (old && old.lyric_offset_sec != null) ? Number(old.lyric_offset_sec) : (old && old.music_track && old.music_track.lyric_offset_sec != null ? Number(old.music_track.lyric_offset_sec) : null),
      aud: (old && old.audience_type) || saved.aud || "mutual_followers", custom: new Set((old && old.audience_usernames) || saved.custom || []), loc: old ? old.location_tag : "", panel: "", people: saved.people || null };
    let peopleAsked = false;
    // Clean header without X close cross (closes cleanly via backdrop tap or swipe down)
    const m = modal(`<div class="v24-grab" data-noswipe></div><div class="v23-head"><span class="v23-head-sp" aria-hidden="true"></span><b>New note</b><button type="button" class="v24-gear" data-k="set" data-nolock="1" aria-label="Note settings">${I.gear}</button></div>
      <div class="v23-stage"><div class="v23-q" hidden></div><div class="v23-bub big t-default"><textarea rows="2" maxlength="60" placeholder="Share a thought..." aria-label="Note text"></textarea><div class="v23-att" hidden></div></div><div class="v24-pfp"><span class="v23-me">${av(S.user, "l")}</span><button type="button" class="v24-pal" data-k="theme" data-nolock="1" aria-label="Theme colour">${I.palette}</button></div><small class="v23-count"></small></div>
      <div class="v23-lsync v31-lsync" hidden><div class="v23-lsync-info" role="button" tabindex="0" data-k="lplay" data-nolock="1" aria-label="Play to check lyric sync"><b>Lyric sync</b><small></small></div><div class="v23-lsync-btns v31-nudge" role="group" aria-label="Lyric timing"><button type="button" data-ls="-1" data-nolock="1" aria-label="Shift lyrics 1 second back">-1s</button><button type="button" data-ls="1" data-nolock="1" aria-label="Shift lyrics 1 second forward">+1s</button></div></div>
      <div class="v23-tools"><button type="button" data-k="music" data-nolock="1" aria-label="Music">${I.music}</button><button type="button" data-k="prompt" data-nolock="1" aria-label="Add a prompt">${I.chat}</button><button type="button" data-k="vibe" data-nolock="1" class="vibe" aria-label="Note vibe">${I.sparkle}</button><button type="button" data-k="aud" data-nolock="1" class="aud" aria-label="Audience">${I.users}<span></span><i class="v24-chev">${I.chevDown}</i></button></div>
      <div class="v23-panel" hidden></div><div class="v23-pills" aria-label="Song suggestions"></div>
      <div class="v24-sharebar"><button type="button" class="v23-go" data-k="go" data-nolock="1" disabled>Share</button></div>`, { cls: "v23-comp sheet11 v24-sheet", noFocus: true, onClose: () => { player.removeEventListener("timeupdate", lsLine); stopPreview(); } });
    stripNoteClose(m);
    const el = m.el, ta = $("textarea", el), bub = $(".v23-bub", el), panel = $(".v23-panel", el), pills = $(".v23-pills", el), lsync = $(".v23-lsync", el);
    let tracks = [], reqId = 0, syncData = null, syncReq = 0;
    function lsLine() {                                    // the sync line follows the audio, so nudges can be judged by ear
      if (!st.track || !syncData || !syncData.t.length || lsync.hidden || playing !== st.track.preview_url) return;
      const line = lineAtSec(syncData.t, player.currentTime + (st.lyricOffsetSec || 0)), out = $(".v23-lsync-info small", lsync);
      if (out.textContent !== line) out.textContent = line;
    }
    player.addEventListener("timeupdate", lsLine);
    const renderLyricSync = () => {
      if (!st.track || !syncData || !syncData.hasLyrics || !syncData.t || !syncData.t.length || syncData.isPlain) { lsync.hidden = true; return; }
      const isFull = /api\.audius\.co/.test(st.track.preview_url || "");
      if (isFull && st.autoStart) {                        // full track: move the 30s window onto the chorus
        st.autoStart = false;
        const c = Math.floor(syncData.chorus);
        if (c > 0 && c + 30 <= (st.track.dur || 0)) {
          const live = playing === st.track.preview_url;
          st.track.start_ms = c * 1000; st.track.end_ms = c * 1000 + 30000;
          if (live) preview(st.track);
        }
      }
      const off = st.lyricOffsetSec != null ? st.lyricOffsetSec : (isFull ? 0 : (syncData.chorus || 45));
      st.lyricOffsetSec = Math.max(isFull ? -30 : 0, Math.round(off * 10) / 10);
      st.track.lyric_offset_sec = st.lyricOffsetSec;
      const line = lineAtSec(syncData.t, trimOf(st.track) + st.lyricOffsetSec) || syncData.t[0][1];
      $(".v23-lsync-info b", lsync).textContent = `${isFull ? "Lyric shift" : "Lyrics start"} · ${st.lyricOffsetSec.toFixed(1)}s`;
      $(".v23-lsync-info small", lsync).textContent = line;
      lsync.hidden = false;
    };
    const syncComposerLyrics = () => {
      const id = ++syncReq;
      syncData = null;
      if (!st.track) { lsync.hidden = true; return; }
      const cached = lyricCached(null, st.track);
      if (cached !== undefined) { syncData = cached; renderLyricSync(); return; }
      lsync.hidden = true;
      lyricsFor(null, st.track).then((d) => { if (id === syncReq && el.isConnected) { syncData = d; renderLyricSync(); } });
    };
    const refresh = () => {
      bub.className = "v23-bub big t-" + st.theme + " vb-" + st.vibe;
      $$(".v23-vb", bub).forEach((b) => b.remove());
      if (VB_BADGE[st.vibe]) bub.insertAdjacentHTML("afterbegin", vibeBadge(st.vibe));
      $(".v23-count", el).textContent = st.text.length + "/60";
      $(".v23-go", el).disabled = !st.text.trim() && !st.track;
      const q = $(".v23-q", el); q.hidden = !st.prompt; q.textContent = st.prompt ? st.prompt.q : "";
      const att = $(".v23-att", el); att.hidden = !st.track;
      att.innerHTML = st.track ? `${cover(st.track, "v23-cv s")}<span><b>${esc(st.track.title)}</b><small>${esc(st.track.artist)}</small></span><button type="button" data-k="unattach" data-nolock="1" aria-label="Remove song">${I.x}</button>` : "";
      $(".aud span", el).textContent = (AUD.find((a) => a[0] === st.aud) || AUD[0])[1];
      $$(".v23-tools [data-k], .v24-pal", el).forEach((b) => b.classList.toggle("on", b.dataset.k === st.panel));
      if (!st.track) lsync.hidden = true;
    };
    const paintPills = () => {
      $$("img", pills).forEach((im) => im.removeAttribute("src"));
      pills.innerHTML = "";
      pills.innerHTML = tracks.slice(0, 5).map((t, i) => `<div class="v23-pill" role="button" tabindex="0" data-i="${i}" data-nolock="1">${cover(t, "v23-cv")}<span class="pt"><b>${esc(t.title)}</b><small>${esc(t.artist)}</small></span><button type="button" class="bm" data-bm="${i}" data-nolock="1" aria-label="Save song">${I.bookmark}</button></div>`).join("");
      pills.hidden = !tracks.length;
    };
    const suggest = async () => {
      const text = st.text.trim(), term = termFor(text), id = ++reqId;
      if (songCache.has(term)) { tracks = songCache.get(term); paintPills(); }       // instant from cache
      const out = await findSongs(term, text);
      if (id === reqId && out.length) { tracks = out; paintPills(); }
    };
    const onInput = App.debounce ? App.debounce(suggest, 120) : suggest;
    const autoGold = () => { if (!st.manual) st.theme = GOLD.test(st.text) ? "gold" : "default"; };

    const renderPanel = (k) => {
      if (k === "theme") panel.innerHTML = `<div class="v23-sw">${THEMES.map((t) => `<button type="button" class="t-${t} ${t === st.theme ? "on" : ""}" data-theme="${t}" aria-label="${t.replace("_", " ")} theme">${t === st.theme ? I.check : ""}</button>`).join("")}</div><small class="muted">Gold turns on automatically for birthdays and wins.</small>`;
      else if (k === "vibe") panel.innerHTML = `<div class="v23-lab">Note vibe</div><div class="v23-vrow">${VIBES.map((v) => `<button type="button" class="v23-vchip vb-${v} ${v === st.vibe ? "on" : ""}" data-vibe="${v}" aria-label="${VB_LABEL[v]} vibe"><i class="v23-vchip-ic vb-b-${v}">${VB_BADGE[v] || I.sparkle}</i><span>${VB_LABEL[v]}</span></button>`).join("")}</div>`;
      else if (k === "prompt") {
        const key = st.prompt ? st.prompt.id : "";
        panel.innerHTML = `<div class="v23-lab">Add a prompt</div><div class="v23-row">${PROMPT_FALLBACK.map((p) => `<button type="button" class="v23-chip ${p[0] === key ? "on" : ""}" data-prompt="${p[0]}">${esc(p[1])}</button>`).join("")}${st.prompt ? '<button type="button" class="v23-chip" data-prompt="">Remove</button>' : ""}</div>
          <div class="v23-lab">Try it</div><div class="v23-row">${(TRY[key] || ["Right now it's ", "Unpopular opinion: ", "Currently watching ", "😎"]).map((t) => `<button type="button" class="v23-chip" data-try="${esc(t)}">${esc(t.trim())}</button>`).join("")}</div>`;
      } else if (k === "loc") {
        panel.innerHTML = `<input class="v23-in" maxlength="40" placeholder="Add a location" value="${esc(st.loc)}" aria-label="Location">`;
        $("input", panel).addEventListener("input", (e) => { st.loc = e.target.value.trim(); });
      } else if (k === "music") {
        panel.innerHTML = `<div class="v23-find">${I.search}<input class="v23-in" placeholder="Search songs or artists" aria-label="Search songs"></div><div class="v23-res"></div>`;
        const inp = $("input", panel), res = $(".v23-res", panel);
        const show = (list) => {
          $$("img", res).forEach((im) => im.removeAttribute("src"));
          res.innerHTML = "";
          res.innerHTML = list.slice(0, 8).map((t, i) => `<div class="v23-pill row" role="button" tabindex="0" data-r="${i}">${cover(t, "v23-cv")}<span class="pt"><b>${esc(t.title)}</b><small>${esc(t.artist)}</small></span></div>`).join("");
          res._l = list;
        };
        inp.addEventListener("input", () => $$("img", res).forEach((im) => im.removeAttribute("src")));   // v28.3: no stale covers
        inp.addEventListener("input", App.debounce ? App.debounce(async () => { const q = inp.value.trim(); if (q.length > 1) show(await findSongs(q, "")); }, 250) : () => {});
        inp.focus();
      } else if (k === "aud") drawAudience();
    };
    const open = (k) => {
      st.panel = st.panel === k ? "" : k; panel.hidden = !st.panel; refresh();
      if (!st.panel) return;
      renderPanel(k);
    };
    function refreshPeople() {
      if (peopleAsked) return;
      peopleAsked = true;
      api.get("/notes/close-friends").then((r) => {
        st.people = withEdits(r.people);
        saveCfg({ people: st.people, mentions: r.note_mentions });
        if (st.panel === "aud") drawAudience();
      }).catch(() => { if (!st.people) { st.people = []; if (st.panel === "aud") drawAudience(); } });
    }
    function drawAudience() {
      const rows = (people) => people.map((p) => `<div class="v23-person" data-u="${esc(p.username)}">${av(p, "m")}<span class="grow"><b>@${esc(p.username)}</b></span>${st.aud === "custom_list" ? `<button type="button" class="v23-ck ${st.custom.has(p.username) ? "on" : ""}" data-pick="${esc(p.username)}" aria-label="Include">${I.check}</button>` : ""}<button type="button" class="v23-star ${p.close ? "on" : ""}" data-close="${esc(p.username)}" aria-label="Close friend">${p.close ? I.starOn : I.star}</button></div>`).join("") || '<small class="muted">Nobody follows you yet.</small>';
      panel.innerHTML = `<div class="v23-segs">${AUD.map((a) => `<button type="button" class="${a[0] === st.aud ? "on" : ""}" data-aud="${a[0]}">${I[a[2]]}<span>${a[1]}</span></button>`).join("")}</div>${st.aud === "mutual_followers" ? "" : '<div class="v23-people"></div>'}`;
      const box = $(".v23-people", panel); if (!box) return;
      if (!st.people) box.innerHTML = '<small class="muted">Loading...</small>';
      else box.innerHTML = rows(st.aud === "close_friends" ? st.people.filter((p) => p.close).concat(st.people.filter((p) => !p.close)) : st.people);
      refreshPeople();
    }

    ta.value = st.text; autoGold(); refresh(); syncComposerLyrics(); paintPills(); suggest(); refreshPeople();
    bub.addEventListener("click", (ev) => { if (!ev.target.closest("button")) { try { ta.focus({ preventScroll: true }); } catch (e) {} } });
    ta.addEventListener("input", () => { st.text = ta.value; autoGold(); refresh(); onInput(); });
    ta.addEventListener("focus", () => { if (st.panel && st.panel !== "music") { st.panel = ""; panel.hidden = true; refresh(); } });
    setTimeout(() => { try { ta.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 60);
    const vv = window.visualViewport;
    const lift = () => { if (vv) el.style.bottom = Math.max(0, window.innerHeight - vv.height - vv.offsetTop) + "px"; };
    if (vv) { vv.addEventListener("resize", lift); vv.addEventListener("scroll", lift); lift(); }
    const attach = (t, auto) => {
      let s = Number(t.start_ms) || 0;
      const len = Number(t.dur) || 0;
      st.autoStart = !!auto && !s && len > 45 && /api\.audius\.co/.test(t.preview_url || "");
      if (st.autoStart) s = Math.round(Math.min(len * 0.35, len - 30)) * 1000;
      st.lyricOffsetSec = t.lyric_offset_sec != null ? Number(t.lyric_offset_sec) : null;
      st.track = { track_id: t.track_id || "", title: t.title, artist: t.artist, cover_url: t.cover_url, preview_url: t.preview_url, start_ms: s, end_ms: s + 30000, dur: Number(t.dur) || 0 };
      if (st.lyricOffsetSec != null) st.track.lyric_offset_sec = st.lyricOffsetSec;
      refresh();
      syncComposerLyrics();
    };
    /** Note Music Picker sheet: pre-seeded + live Apple India Trending Now & For You lists immediately on open, with 1-tap preview + attach and zero X button. */
    const pickMusic = () => {
      try { ta.blur(); } catch (e) { /* ignore */ }
      stopPreview();
      const mm = modal(`<div class="v24-grab" data-noswipe></div>
        <div class="v23-mhead"><b>Music</b></div>
        <div class="v23-find">${I.search}<input class="v23-in" placeholder="Search songs or artists" aria-label="Search songs"></div>
        <div class="v23-mbody"><div class="v23-ms-lists"></div></div>`, { cls: "v23-msheet sheet11 v24-sheet", noFocus: true, onClose: () => stopPreview() });
      stripNoteClose(mm);
      const mel = mm.el;
      const inp = $("input", mel);
      const listBox = $(".v23-ms-lists", mel);
      const moodTerm = termFor(st.text);
      let rowTracks = [];
      let trendingList = (appleChartCache && appleChartCache.trending) || SEED_TRENDING.slice();
      let forYouList = songCache.get(moodTerm) || (appleChartCache && appleChartCache.forYou) || SEED_FORYOU.slice();
      let activeIdx = -1;
      const playGlyph = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10-6.5z"/></svg>';

      const rowHtml = (t) => {
        const idx = rowTracks.length;
        rowTracks.push(t);
        const cur = st.track && st.track.title === t.title && st.track.artist === t.artist;
        const on = idx === activeIdx;
        return `<div class="v23-mrow ${cur ? "cur" : ""} ${on ? "v23-playing" : ""}" data-mr="${idx}" data-nolock="1" role="button" tabindex="0">
          ${cover(t, "v23-cv")}
          <span class="pt"><b>${esc(t.title)}</b><small>${esc(t.artist)}</small></span>
          <button type="button" class="v23-mplay ${on ? "v23-playing" : ""}" data-mplay="${idx}" data-nolock="1" aria-label="Preview song">${playGlyph}</button>
          <button type="button" class="v23-muse" data-muse="${idx}" data-nolock="1">${cur ? "Added" : "Add"}</button>
        </div>`;
      };
      const renderDefault = () => {
        rowTracks = [];
        listBox.innerHTML = `<div class="v23-msec"><h4>Trending Now</h4>${trendingList.slice(0, 8).map(rowHtml).join("")}</div>
          <div class="v23-msec"><h4>For You / Recommended</h4>${forYouList.slice(0, 8).map(rowHtml).join("")}</div>`;
      };
      const renderSearch = (list) => {
        rowTracks = [];
        if (!list || !list.length) {
          listBox.innerHTML = '<div class="v23-mempty">No songs found. Try another search.</div>';
          return;
        }
        listBox.innerHTML = `<div class="v23-msec"><h4>Search results</h4>${list.slice(0, 12).map(rowHtml).join("")}</div>`;
      };

      renderDefault();

      // Hydrate live Apple India charts + mood recommendations in memory
      loadAppleCharts().then((charts) => {
        if (!mel.isConnected || inp.value.trim()) return;
        if (charts.trending && charts.trending.length) trendingList = charts.trending;
        if (!songCache.has(moodTerm) && charts.forYou && charts.forYou.length) forYouList = charts.forYou;
        renderDefault();
      });
      if (st.text.trim()) {
        findSongs(moodTerm, st.text).then((recs) => {
          if (!mel.isConnected || inp.value.trim()) return;
          if (recs && recs.length) { forYouList = recs; renderDefault(); }
        });
      }

      let sReq = 0;
      const runSearch = App.debounce ? App.debounce(async () => {
        const q = inp.value.trim();
        const id = ++sReq;
        if (q.length < 2) { if (mel.isConnected) renderDefault(); return; }
        listBox.innerHTML = '<div class="v23-mempty">Searching...</div>';
        const res = await findSongs(q, "");
        if (id === sReq && mel.isConnected) renderSearch(res);
      }, 220) : () => {};
      inp.addEventListener("input", () => {
        if (!inp.value.trim()) renderDefault();
        else runSearch();
      });

      mel.addEventListener("click", async (ev) => {
        const playBtn = ev.target.closest("[data-mplay]");
        const useBtn = ev.target.closest("[data-muse]");
        const row = ev.target.closest("[data-mr]");
        const b = playBtn || useBtn || row;
        if (!b || !mel.contains(b)) return;
        ev.stopPropagation();
        const idx = Number(playBtn ? playBtn.dataset.mplay : (useBtn ? useBtn.dataset.muse : row.dataset.mr));
        const raw = rowTracks[idx];
        if (!raw) return;
        const card = $(`[data-mr="${idx}"]`, listBox) || b;
        if (playBtn && activeIdx === idx && playing) {
          stopPreview();
          activeIdx = -1;
          renderDefault();
          return;
        }
        activeIdx = idx;
        const resolved = await resolveTrack(raw);
        if (!resolved || !resolved.preview_url) { toast("Preview unavailable for this track", "err"); return; }
        Object.assign(raw, resolved);
        attach(resolved, true);
        preview(st.track, card);
        toast("Song added");
        if (useBtn) slideClose(mm);
        else if (!inp.value.trim()) renderDefault();
      });
    };

    el.addEventListener("click", async (e) => {
      const b = e.target.closest("button, [role=button], [data-k], [data-theme], [data-vibe], [data-prompt], [data-try], [data-aud], [data-pick], [data-close], [data-i], [data-r], [data-bm], [data-ls]");
      if (!b || !el.contains(b)) return;
      e.stopPropagation();
      const d = b.dataset;
      if (d.ls !== undefined && st.track) {
        if (d.ls === "auto") {
          const isFull = /api\.audius\.co/.test(st.track.preview_url || "");
          st.lyricOffsetSec = isFull ? 0 : ((syncData && Number.isFinite(syncData.chorus)) ? syncData.chorus : 45);
        } else {
          const baseOff = st.lyricOffsetSec != null ? st.lyricOffsetSec : ((syncData && syncData.chorus) || 45);
          const low = /api\.audius\.co/.test(st.track.preview_url || "") ? -30 : 0;
          st.lyricOffsetSec = Math.max(low, Math.min(3600, baseOff + Number(d.ls)));
        }
        renderLyricSync();
        return;
      }
      if (d.bm !== undefined) {                                                    // bookmark a song to Saved Audios
        const t = tracks[+d.bm]; if (!t) return;
        b.classList.toggle("on"); b.innerHTML = b.classList.contains("on") ? I.bookmarkOn : I.bookmark;
        api.post("/audios/toggle", { title: t.title, artist: t.artist, url: t.preview_url, cover: t.cover_url }).catch(() => { b.classList.toggle("on"); b.innerHTML = b.classList.contains("on") ? I.bookmarkOn : I.bookmark; });
        return;
      }
      if (d.i !== undefined) { const t = tracks[+d.i]; if (t) { attach(t, true); preview(st.track, b); } return; }          // pill: attach + auto-preview 30 s
      if (d.r !== undefined) { const t = ($(".v23-res", panel)._l || [])[+d.r]; if (t) { attach(t, true); preview(st.track, b); } return; }
      if (d.k === "lplay") { if (st.track) preview(st.track); return; }
      if (d.theme) { st.theme = d.theme; st.manual = d.theme !== "default" || st.manual; st.panel = "theme"; panel.hidden = false; refresh(); renderPanel("theme"); return; }
      if (d.vibe) { st.vibe = vibe(d.vibe); st.panel = "vibe"; panel.hidden = false; refresh(); renderPanel("vibe"); return; }
      if (d.prompt !== undefined) { st.prompt = d.prompt ? { id: d.prompt, q: (PROMPT_FALLBACK.find((p) => p[0] === d.prompt) || [])[1] } : null; st.panel = ""; open("prompt"); return; }
      if (d.try !== undefined) { st.text = (d.try).slice(0, 60); ta.value = st.text; autoGold(); refresh(); onInput(); return; }
      if (d.aud) { st.aud = d.aud; saveCfg({ aud: st.aud }); drawAudience(); refresh(); return; }
      if (d.pick) { st.custom.has(d.pick) ? st.custom.delete(d.pick) : st.custom.add(d.pick); saveCfg({ custom: Array.from(st.custom) }); b.classList.toggle("on"); return; }
      if (d.close) {
        const p = (st.people || []).find((x) => x.username === d.close); if (!p) return;
        const flip = () => { p.close = !p.close; closeEdits.set(editKey(p.username), p.close); saveCfg({ people: st.people }); b.classList.toggle("on", p.close); b.innerHTML = p.close ? I.starOn : I.star; };
        flip();
        api.post("/notes/close-friends", { username: p.username, add: p.close }).catch((er) => { flip(); fail(er, "Couldn't update Close Friends"); });
        return;
      }
      if (d.k === "x") { stopPreview(); m.close(); }
      else if (d.k === "unattach") { st.track = null; st.lyricOffsetSec = null; syncData = null; stopPreview(); refresh(); }
      else if (d.k === "set") openSettings();
      else if (d.k === "go") submit();
      else if (d.k === "music") pickMusic();
      else if (d.k) open(d.k);
    });
    el.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches(".v23-pill")) { e.preventDefault(); e.target.click(); } });

    let sending = false;
    async function submit() {
      if (sending || (!st.text.trim() && !st.track)) return;
      if (st.aud === "custom_list" && !st.custom.size) { toast("Pick at least one follower", "err"); open("aud"); return; }
      sending = true;
      saveCfg({ aud: st.aud, custom: Array.from(st.custom) });
      let resolvedSync = syncData && syncData.hasLyrics ? syncData : (st.track ? lyricCached(null, st.track) : null);
      if (st.track && (!resolvedSync || !resolvedSync.hasLyrics)) {
        try {
          const waited = await Promise.race([
            lyricsFor(null, st.track),
            new Promise((r) => setTimeout(() => r(null), 500)),
          ]);
          if (waited && waited.hasLyrics) resolvedSync = waited;
        } catch (e) { /* keep submitting */ }
      }
      const rawSynced = resolvedSync && resolvedSync.hasLyrics && resolvedSync.rawSynced ? resolvedSync.rawSynced : (st.track && st.track.synced_lyrics ? String(st.track.synced_lyrics) : "");
      const rawPlain = resolvedSync && resolvedSync.hasLyrics && (resolvedSync.rawPlain || resolvedSync.rawSynced)
        ? (resolvedSync.rawPlain || resolvedSync.rawSynced)
        : (st.track && st.track.lyrics ? String(st.track.lyrics) : "");
      if (st.track) {
        if (st.lyricOffsetSec != null) st.track.lyric_offset_sec = st.lyricOffsetSec;
        if (rawSynced) st.track.synced_lyrics = rawSynced;
        if (rawPlain) st.track.lyrics = rawPlain;
      }
      const body = { text: st.text.trim(), music_track: st.track, theme_color: st.theme, vibe: st.vibe, prompt_id: st.prompt ? st.prompt.id : "", prompt_question: st.prompt ? st.prompt.q : "",
        lyric_offset_sec: st.track && st.lyricOffsetSec != null ? st.lyricOffsetSec : null,
        ...(rawSynced ? { synced_lyrics: rawSynced } : {}),
        ...(rawPlain ? { lyrics: rawPlain } : {}),
        ...(st.track && st.track.title ? { song_title: st.track.title, song_artist: st.track.artist || "" } : {}),
        audience_type: st.aud, audience_usernames: Array.from(st.custom), location_tag: st.loc, glow: !!((S.user.is_official === true || String(S.user.username || "").toLowerCase() === "jxss_oni") || ["creator", "business"].includes(S.user.profile_type)) };
      const before = notes, now = new Date();
      const local = { user: S.user, text: body.text, music_track: st.track, track: null, theme_color: st.theme, vibe: st.vibe, glow: body.glow, prompt_id: body.prompt_id, prompt_question: body.prompt_question,
        lyric_offset_sec: body.lyric_offset_sec,
        synced_lyrics: rawSynced || undefined,
        lyrics: rawPlain || undefined,
        song_title: st.track ? st.track.title : undefined,
        song_artist: st.track ? (st.track.artist || "") : undefined,
        mentions: [], location_tag: st.loc, audience_type: st.aud, close_friend: st.aud === "close_friends", created_at: now.toISOString(), expires_at: new Date(+now + 864e5).toISOString(), audience_usernames: body.audience_usernames, score: 9 };
      setNotes([local].concat(notes.filter((n) => n.user.id !== S.user.id)));      // optimistic: tray updates instantly
      stopPreview(); slideClose(m); toast("Note shared");
      api.put("/users/me/note", body).then(() => App.loadNotes(true)).catch((er) => { setNotes(before); fail(er, "Couldn't share your note"); });
    }
  }

  // ============================================================ note settings
  function openSettings() {
    const saved = noteCfg();
    const r = { people: saved.people || [], note_mentions: saved.mentions || (S.user && S.user.note_mentions) || "everyone" };
    let known = !!saved.people, touched = false;
    const peopleHtml = () => r.people.map((p) => `<div class="v23-person">${av(p, "m")}<span class="grow"><b>@${esc(p.username)}</b></span><button type="button" class="v23-star ${p.close ? "on" : ""}" data-close="${esc(p.username)}" aria-label="Close friend">${p.close ? I.starOn : I.star}</button></div>`).join("") || `<small class="muted">${known ? "Nobody follows you yet." : "Loading..."}</small>`;
    const opts = [["everyone", "Everyone"], ["following", "People I follow"], ["nobody", "No one"]];
    const m = modal(`<h3>Note settings</h3><div class="v23-lab">Who can mention you in notes</div><div class="v23-segs col">${opts.map((o) => `<button type="button" data-nolock="1" class="${o[0] === r.note_mentions ? "on" : ""}" data-m="${o[0]}"><span>${o[1]}</span>${I.check}</button>`).join("")}</div>
      <div class="v23-lab">Close Friends</div><div class="v23-people">${peopleHtml()}</div>`, { cls: "v23-set sheet11" });
    stripNoteClose(m);
    const markMentions = (v) => $$("[data-m]", m.el).forEach((x) => x.classList.toggle("on", x.dataset.m === v));
    api.get("/notes/close-friends").then((fresh) => {
      r.people = withEdits(fresh.people); known = true;
      saveCfg(touched ? { people: r.people } : { people: r.people, mentions: fresh.note_mentions });
      if (!touched) markMentions(fresh.note_mentions);
      const box = $(".v23-people", m.el); if (box) box.innerHTML = peopleHtml();
    }).catch((e) => { if (!known) fail(e); });
    m.el.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.m) {
        const before = noteCfg().mentions || r.note_mentions, next = b.dataset.m;
        touched = true; markMentions(next); saveCfg({ mentions: next });
        api.patch("/notes/settings", { note_mentions: next }).then(() => { S.user.note_mentions = next; }).catch((er) => { markMentions(before); saveCfg({ mentions: before }); fail(er); });
      } else if (b.dataset.close) {
        const p = r.people.find((x) => x.username === b.dataset.close); if (!p) return;
        const flip = () => { p.close = !p.close; closeEdits.set(editKey(p.username), p.close); saveCfg({ people: r.people }); b.classList.toggle("on", p.close); b.innerHTML = p.close ? I.starOn : I.star; };
        flip();
        api.post("/notes/close-friends", { username: p.username, add: p.close }).catch((er) => { flip(); fail(er); });
      }
    });
  }

  // ============================================================ viewer + reply
  const snapOf = (n) => ({ u: n.user.username, a: picOf(n.user), x: n.text || "", q: n.prompt_question || "", th: theme(n.theme_color), vb: vibe(n.vibe),
    tt: n.music_track ? n.music_track.title : "", ta: n.music_track ? n.music_track.artist : "", tc: n.music_track ? n.music_track.cover_url : "" });
  /** Note Snapshot card rendered inside a DM bubble (chat.js calls this for payloads carrying `ns`). */
  App.noteSnapshot = (ns) => {
    if (!ns || typeof ns !== "object") return "";
    const pic = safeUrl(ns.a), art = safeUrl(ns.tc);
    return `<div class="v23-snap t-${theme(ns.th)} vb-${vibe(ns.vb)}">${vibeBadge(vibe(ns.vb))}<div class="h">${pic ? `<img class="v23-av xs" src="${esc(pic)}" alt="" referrerpolicy="no-referrer">` : `<span class="v23-av xs ph">${I.user}</span>`}<small>@${esc(String(ns.u || "").slice(0, 30))}'s note</small></div>
      ${ns.q ? `<i class="q">${esc(String(ns.q).slice(0, 60))}</i>` : ""}${ns.x ? `<p>${esc(String(ns.x).slice(0, 60))}</p>` : ""}${ns.tt ? `<div class="m">${art ? `<img class="v23-cv s" src="${esc(art)}" alt="">` : ""}<span><b>${esc(String(ns.tt).slice(0, 80))}</b><small>${esc(String(ns.ta || "").slice(0, 80))}</small></span></div>` : ""}</div>`;
  };
  let replying = false;

  // v30.5: synced lyrics with chorus block auto-detection for 30s previews & saved note.lyric_offset_sec
  const LRC_KEY = "loka_v316_lrc";   // v31.6: bumped for /api/get + /api/search?q= fallback & saved synced_lyrics support
  const lyrMem = new Map();          // key -> { hasLyrics, isPlain, lines: [{t, text}], t: [[sec, text]], p, d, chorus }
  const lyrBusy = new Map();         // in-flight requests, so tray prefetch + viewer never fetch the same song twice
  try { const o = JSON.parse(sessionStorage.getItem(LRC_KEY) || "{}"); Object.keys(o).forEach((k) => lyrMem.set(k, o[k])); } catch (e) { /* storage blocked */ }
  const saveLyr = () => { try { const o = {}; Array.from(lyrMem.entries()).slice(-40).forEach(([k, v]) => { o[k] = v; }); sessionStorage.setItem(LRC_KEY, JSON.stringify(o)); } catch (e) { /* quota */ } };
  const cleanSongTitle = (raw) => String(raw || "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\s*[([].*$/, "")
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\b.*$/i, "")
    .replace(/\s*[-–—]\s*(?:single|ep|remaster(?:ed)?(?:\s+\d{4})?|radio\s+edit|live(?:\s+.*)?|bonus\s+track|acoustic(?:\s+version)?|album\s+version|clean|explicit|instrumental|deluxe(?:\s+edition)?|remix|version|official(?:\s+.*)?)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const cleanArtistName = (raw) => String(raw || "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\s*[-–—]\s*topic\s*$/i, "")
    .split(/\s*(?:,|;|•|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b)\s*/i)[0]
    .replace(/\s+/g, " ")
    .trim();
  const lyrKeyOf = (t) => {
    const title = cleanSongTitle(t && t.title);
    const artist = cleanArtistName(t && t.artist);
    return title ? title.toLowerCase() + "|" + artist.toLowerCase() + "|" + Math.round(Number(t && t.dur) || 0) : "";
  };
  const normName = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]/gu, "");
  const artistMatches = (gotRaw, wantClean) => {
    const want = normName(wantClean);
    if (!want) return true;
    const got = normName(cleanArtistName(gotRaw));
    if (!got) return false;
    if (got.includes(want) || want.includes(got)) return true;
    const wantParts = wantClean.split(/\s*(?:&|\/|\bx\b)\s*/i).map(normName).filter((x) => x.length >= 2);
    const gotParts = String(gotRaw || "").split(/\s*(?:,|&|\/|\bx\b|\bfeat\.?\b|\bft\.?\b)\s*/i).map(normName).filter((x) => x.length >= 2);
    return wantParts.some((wp) => gotParts.some((gp) => gp.includes(wp) || wp.includes(gp)));
  };
  const normLyrLine = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();
  const lineAtSec = (L, sec) => {
    if (!L || !L.length) return "";
    let lo = 0, hi = L.length - 1, ans = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (L[mid][0] <= sec) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
    return ans >= 0 ? L[ans][1] : L[0][1];
  };
  /** v31.4: iTunes/Apple 30s previews start mid-song, usually on the chorus. The anchor is the first repeated
      refrain block between 28s and 75s of the .lrc; that becomes the default preview offset. */
  const CHORUS_LO = 28, CHORUS_HI = 75;
  function detectChorusStartSec(lines, songDur) {
    if (!lines || !lines.length) return 45;
    const dur = Number(songDur) || 0;
    const seenAt = new Map();
    lines.forEach(([sec, txt]) => {
      const k = normLyrLine(txt);
      if (k.length < 8 || /^(verse|chorus|intro|outro|bridge|pre-chorus|instrumental)$/i.test(k)) return;
      if (!seenAt.has(k)) seenAt.set(k, []);
      seenAt.get(k).push(sec);
    });
    const repeats = (i) => { const times = i < lines.length && seenAt.get(normLyrLine(lines[i][1])); return !!times && times.some((t2) => Math.abs(t2 - lines[i][0]) >= 16); };
    for (const need of [2, 1]) {                           // a repeated two-line block first, then any repeated line
      for (let i = 0; i < lines.length; i++) {
        const sec = lines[i][0];
        if (sec >= CHORUS_LO && sec <= CHORUS_HI && repeats(i) && (need === 1 || repeats(i + 1))) return sec;
      }
    }
    const target = dur > 40 ? Math.min(Math.max(dur * 0.35, CHORUS_LO), CHORUS_HI) : 45;
    let best = null, bestDist = Infinity;
    lines.forEach(([sec]) => {
      if (sec < CHORUS_LO || sec > CHORUS_HI + 15) return;
      const dist = Math.abs(sec - target);
      if (dist < bestDist) { bestDist = dist; best = sec; }
    });
    return best != null ? best : lines[0][0];
  }
  function parseLyricsData(syncedRaw, plainRaw, hitDur = 0, trackDur = 0) {
    const syncedLines = [];
    String(syncedRaw || "").split(/\r?\n/).forEach((row) => {
      const tags = row.match(/\[\d+:\d+(?:\.\d+)?\]/g);
      if (!tags) return;
      const text = row.replace(/\[[^\]]*\]/g, "").trim();
      if (!text) return;
      tags.forEach((g) => {
        const m = g.match(/\[(\d+):(\d+(?:\.\d+)?)\]/);
        if (m) syncedLines.push({ t: Number(m[1]) * 60 + Number(m[2]), text });
      });
    });
    syncedLines.sort((a, b) => a.t - b.t);
    if (syncedLines.length > 0) {
      const tArr = syncedLines.map((l) => [l.t, l.text]);
      const chorus = detectChorusStartSec(tArr, hitDur || trackDur);
      const snippet = lineAtSec(tArr, chorus) || syncedLines[0].text;
      return {
        hasLyrics: true, isPlain: false, lines: syncedLines, t: tArr, p: snippet,
        d: Number(hitDur) || 0, chorus,
        rawSynced: String(syncedRaw || "").trim(),
        rawPlain: String(plainRaw || "").trim(),
      };
    }
    const plainSource = plainRaw || syncedRaw || "";
    const nonEmpty = String(plainSource).split(/\r?\n/)
      .map((row) => row.replace(/\[\d+:\d+(?:\.\d+)?\]/g, "").trim())
      .filter((txt) => txt.length > 0 && !/^\[[^\]]+\]$/.test(txt));
    if (nonEmpty.length > 0) {
      // Split non-empty plain lines evenly across the 30s preview window (~3.2s per line when > 9 lines)
      const windowLines = nonEmpty.length > 10 ? nonEmpty.slice(0, 9) : nonEmpty;
      const step = 30 / windowLines.length;
      const plainLines = windowLines.map((text, idx) => ({ t: Number((idx * step).toFixed(2)), text }));
      const tArr = plainLines.map((l) => [l.t, l.text]);
      return {
        hasLyrics: true, isPlain: true, lines: plainLines, t: tArr, p: plainLines[0].text,
        d: Number(hitDur) || 0, chorus: 0,
        rawSynced: "",
        rawPlain: String(plainSource).trim(),
      };
    }
    return { hasLyrics: false, isPlain: false, lines: [], t: [], p: "", d: Number(hitDur) || 0, chorus: 0 };
  }
  const parseLrc = (raw, hitDur = 0, trackDur = 0) => parseLyricsData(raw, raw, hitDur, trackDur);
  const NO_LYRICS = Object.freeze({ hasLyrics: false, isPlain: false, lines: [], t: [], p: "", d: 0, chorus: 0 });
  const savedNoteLyrics = (n, t) => {
    const trackDur = Number(t && t.dur) || 0;
    const syncedRaw = (n && (n.synced_lyrics || n.lyrics))
      || (t && (t.synced_lyrics || t.lyrics))
      || (n && n.music_track && (n.music_track.synced_lyrics || n.music_track.lyrics))
      || (n && n.track && (n.track.synced_lyrics || n.track.lyrics))
      || "";
    const plainRaw = (n && n.lyrics)
      || (t && t.lyrics)
      || (n && n.music_track && n.music_track.lyrics)
      || (n && n.track && n.track.lyrics)
      || "";
    if (Array.isArray(syncedRaw) && syncedRaw.length) {
      const lines = syncedRaw
        .map((x) => Array.isArray(x) ? { t: Number(x[0]) || 0, text: String(x[1] || "").trim() } : { t: Number(x && x.t) || 0, text: String((x && x.text) || "").trim() })
        .filter((x) => x.text)
        .sort((a, b) => a.t - b.t);
      if (lines.length) {
        const tArr = lines.map((l) => [l.t, l.text]);
        const chorus = detectChorusStartSec(tArr, trackDur);
        return { hasLyrics: true, isPlain: false, lines, t: tArr, p: lineAtSec(tArr, chorus) || lines[0].text, d: trackDur, chorus };
      }
    }
    if ((typeof syncedRaw === "string" && syncedRaw.trim()) || (typeof plainRaw === "string" && plainRaw.trim())) {
      const parsed = parseLyricsData(typeof syncedRaw === "string" ? syncedRaw : "", typeof plainRaw === "string" ? plainRaw : "", 0, trackDur);
      if (parsed.hasLyrics && parsed.lines.length > 0) return parsed;
    }
    return null;
  };
  /** Cached lyrics for a note, synchronously: parsed object ({ hasLyrics, lines, ... }) or undefined (not fetched yet). */
  const lyricCached = (n, t) => {
    const saved = savedNoteLyrics(n, t);
    if (saved) return saved;
    const k = lyrKeyOf(t);
    if (!k || !lyrMem.has(k)) return undefined;
    const v = lyrMem.get(k);
    if (!v || !v.hasLyrics || !v.lines || !v.lines.length) return NO_LYRICS;
    return v;
  };
  function lyricsFor(n, t) {
    const saved = savedNoteLyrics(n, t);
    if (saved) return Promise.resolve(saved);
    const titleRaw = (t && t.title) || (n && n.song_title) || "";
    const artistRaw = (t && t.artist) || (n && n.song_artist) || "";
    const normT = { ...(t || {}), title: titleRaw, artist: artistRaw };
    const key = lyrKeyOf(normT);
    if (!key) return Promise.resolve(NO_LYRICS);
    const cached = lyricCached(n, normT);
    if (cached && cached.hasLyrics) return Promise.resolve(cached);
    if (lyrBusy.has(key)) return lyrBusy.get(key);
    const title = cleanSongTitle(titleRaw), artist = cleanArtistName(artistRaw);
    const wantTitle = normName(title);
    const trackDur = Number(normT.dur) || 0;
    const fetchLrclibGet = async (trackName, artistName) => {
      const c = new AbortController(), to = setTimeout(() => c.abort(), 6000);
      const url = `https://lrclib.net/api/get?track_name=${encodeURIComponent(trackName)}&artist_name=${encodeURIComponent(artistName)}`;
      const r = await fetch(url, { signal: c.signal }).finally(() => clearTimeout(to));
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("lrclib " + r.status);
      return await r.json();
    };
    const fetchLrclibSearch = async (url) => {
      const c = new AbortController(), to = setTimeout(() => c.abort(), 6000);
      const r = await fetch(url, { signal: c.signal }).finally(() => clearTimeout(to));
      if (!r.ok) throw new Error("lrclib " + r.status);
      const json = await r.json();
      return Array.isArray(json) ? json : [];
    };
    const pickBest = (rows, allowFuzzyTitle) => {
      const scored = [];
      rows.forEach((x) => {
        if (!x || (x.instrumental && !x.syncedLyrics && !x.plainLyrics)) return;
        const rawT = normName(x.trackName), cleanT = normName(cleanSongTitle(x.trackName));
        const exactT = rawT === wantTitle || cleanT === wantTitle;
        const fuzzyT = allowFuzzyTitle && wantTitle.length >= 3 && (cleanT.includes(wantTitle) || wantTitle.includes(cleanT));
        if (!exactT && !fuzzyT) return;
        if (!artistMatches(x.artistName, artist)) return;
        const parsed = parseLyricsData(x.syncedLyrics, x.plainLyrics, Number(x.duration) || 0, trackDur);
        if (!parsed.hasLyrics || !parsed.lines.length) return;
        let sc = parsed.isPlain ? 40 : 120;
        if (exactT) sc += 30;
        if (trackDur > 45 && x.duration > 45) {
          const diff = Math.abs(Number(x.duration) - trackDur);
          sc -= diff > 60 ? 60 : Math.min(35, diff * 0.5);
        }
        scored.push({ sc, parsed });
      });
      scored.sort((a, b) => b.sc - a.sc);
      return scored.length ? scored[0].parsed : null;
    };
    const job = (async () => {
      let allSucceeded = true;
      try {
        let best = null;
        if (title && artist) {
          try {
            const exactHit = await fetchLrclibGet(title, artist);
            if (exactHit && !(exactHit.instrumental && !exactHit.syncedLyrics && !exactHit.plainLyrics)) {
              const parsed = parseLyricsData(exactHit.syncedLyrics, exactHit.plainLyrics, Number(exactHit.duration) || 0, trackDur);
              if (parsed.hasLyrics && parsed.lines.length) best = parsed;
            }
          } catch (e) { allSucceeded = false; }
          if (!best) {
            try {
              const strictUrl = `https://lrclib.net/api/search?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}`;
              const strictRows = await fetchLrclibSearch(strictUrl);
              best = pickBest(strictRows, true);
            } catch (e) { allSucceeded = false; }
          }
        }
        if (!best) {
          const q = (title + " " + artist).trim();
          if (q) {
            try {
              const fallbackUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
              const fallbackRows = await fetchLrclibSearch(fallbackUrl);
              best = pickBest(fallbackRows, true);
            } catch (e) { allSucceeded = false; }
          }
        }
        const out = best && best.hasLyrics && best.lines.length ? best : NO_LYRICS;
        if (out.hasLyrics) { lyrMem.set(key, out); saveLyr(); }
        else if (allSucceeded) { lyrMem.set(key, NO_LYRICS); }
        return out;
      } catch (e) { return NO_LYRICS; }      // network failure is not cached, so a later open can retry
      finally { lyrBusy.delete(key); }
    })();
    lyrBusy.set(key, job);
    return job;
  }
  function prefetchLyrics(list) { (list || []).forEach((n) => { if (n && n.user && n.music_track) lyricsFor(n, n.music_track); }); }

  /** v31.6: single-line lyric stage (collapsed to display:none unless real lyrics exist). Only ONE line is ever on screen;
      a line change drifts the old line up and out while the new one glides up into the centre. */
  const lyricBoxHtml = (n, t) => {
    if (!t && !(n && n.song_title)) return "";
    const cached = lyricCached(n, t);
    const ready = !!(cached && cached.hasLyrics && cached.lines && cached.lines.length > 0);
    return `<div class="v313-lyr${ready ? " has-lyrics" : ""}" data-lyr aria-live="off"${ready ? "" : ' hidden style="display:none"'}><div class="v313-track"></div></div>`;
  };
  function followLyrics(n, t, root, audioEl) {
    const box = $("[data-lyr]", root);
    const audio = audioEl || window.__LokaAudio || player;
    if (!box || !audio) return () => {};
    const track = box.firstElementChild;
    let data = null, lines = [], fillEl = null, lastPct = "", cur = -2, raf = 0, dead = false, autoOffset = 0;
    const previewUrl = (t && (t.preview_url || t.url)) || "";
    const isFullStream = /api\.audius\.co/.test(previewUrl);
    const resolvedPreviewUrl = (() => {
      if (!previewUrl) return "";
      try { return new URL(previewUrl, location.href).href; } catch (e) { return previewUrl; }
    })();
    const isTrackActive = () => !!previewUrl && (
      playing === previewUrl
      || audio.currentSrc === previewUrl
      || audio.src === previewUrl
      || (resolvedPreviewUrl && (audio.currentSrc === resolvedPreviewUrl || audio.src === resolvedPreviewUrl))
    );
    const base = () => {
      if (n && n.lyric_offset_sec != null && Number.isFinite(Number(n.lyric_offset_sec))) return Number(n.lyric_offset_sec);
      if (t && t.lyric_offset_sec != null && Number.isFinite(Number(t.lyric_offset_sec))) return Number(t.lyric_offset_sec);
      const explicit = (Number(t && t.lyric_offset_ms) || Number(t && t.song_offset_ms) || Number(t && t.preview_offset_ms) || 0) / 1000;
      return explicit || (isFullStream ? 0 : autoOffset);
    };
    const currentSec = () => (data && data.isPlain ? Math.max(0, audio.currentTime - trimOf(t)) : audio.currentTime + base());
    const at = (sec) => { const L = data.t; let lo = 0, hi = L.length - 1, ans = -1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (L[mid][0] <= sec) { ans = mid; lo = mid + 1; } else hi = mid - 1; } return ans; };
    // karaoke: the inner inline <i> carries the gradient, so wrapped lines fill one after another
    const render = (texts) => {
      lines = texts;
      track.innerHTML = "";
      box.hidden = false;
      box.removeAttribute("hidden");
      box.style.display = "grid";
      box.style.minHeight = "44px";
      box.style.opacity = "1";
      box.classList.add("has-lyrics");
    };
    const hideBox = () => {
      halt();
      track.innerHTML = "";
      box.classList.remove("has-lyrics");
      box.hidden = true;
      box.setAttribute("hidden", "");
      box.style.display = "none";
      box.style.removeProperty("min-height");
      box.style.removeProperty("opacity");
    };
    const fill = (pct) => { const v = pct.toFixed(1) + "%"; if (fillEl && v !== lastPct) { lastPct = v; fillEl.style.setProperty("--lyric-pct", v); } };
    const show = (i, instant) => {                         // i = -1: intro, nothing on stage yet
      cur = i; fillEl = null; lastPct = "";
      $$(".v313-l", track).forEach((old) => {              // outgoing line: fade + drift up, then drop the node
        if (instant || old.classList.contains("is-out")) { old.remove(); return; }
        old.classList.remove("is-active", "is-in"); old.classList.add("is-out");
        setTimeout(() => old.remove(), 300);
      });
      const text = i >= 0 ? lines[i] : "";
      if (!text) return;
      const el = document.createElement("div");
      el.className = "v313-l " + (instant ? "is-active" : "is-in");
      const initPct = (audio.paused || !isTrackActive()) ? "100.0%" : "0.0%";
      el.innerHTML = `<i class="v313-k" style="--lyric-pct:${initPct}">${esc(text)}</i>`;
      track.appendChild(el);
      if (!instant) { void el.offsetWidth; el.classList.remove("is-in"); el.classList.add("is-active"); }   // incoming: glide up into centre
      fillEl = el.firstElementChild;
      lastPct = initPct;
    };
    // lyrics are line-timed only: sweep until the next line, capped so instrumental gaps don't crawl
    const sweep = (i, sec) => {
      const L = data.t, from = L[i][0], est = Math.max(2, L[i][1].length * 0.12);
      const len = Math.max(0.4, i + 1 < L.length ? Math.min(L[i + 1][0] - from, est) : est);
      fill(Math.max(0, Math.min(1, (sec - from) / len)) * 100);
    };
    const syncStep = (instant) => {
      if (dead || !data || !data.hasLyrics || !data.t.length || !isTrackActive()) return;
      const sec = currentSec(), rawIdx = at(sec), i = rawIdx >= 0 ? rawIdx : 0;
      if (instant || i !== cur) show(i, !!instant);
      if (rawIdx >= 0) sweep(rawIdx, sec);
      else fill(audio.paused ? 100 : 0);
    };
    const frame = () => {
      raf = 0;
      if (dead) return;
      if (isTrackActive() && !audio.paused && !audio.ended) {
        syncStep(false);
        raf = requestAnimationFrame(frame);
      }
    };
    const run = () => { if (!raf && !dead && data && data.hasLyrics && data.t.length) raf = requestAnimationFrame(frame); };
    const halt = () => { if (raf) { cancelAnimationFrame(raf); raf = 0; } };
    const onPlay = () => { if (!isTrackActive() || !data || !data.hasLyrics) return; cur = -2; halt(); syncStep(true); run(); };
    const onPlaying = () => { if (!isTrackActive() || !data || !data.hasLyrics) return; syncStep(false); run(); };
    const onTimeUpdate = () => { if (!isTrackActive() || !data || !data.hasLyrics || audio.paused || audio.ended) return; syncStep(false); run(); };
    const onSeeked = () => { if (!isTrackActive() || !data || !data.hasLyrics) return; cur = -2; syncStep(true); if (!audio.paused && !audio.ended) run(); };
    const onReady = () => { if (!isTrackActive() || !data || !data.hasLyrics) return; cur = -2; syncStep(true); };
    audio.addEventListener("play", onPlay);
    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("seeked", onSeeked);
    audio.addEventListener("loadedmetadata", onReady);
    audio.addEventListener("canplay", onReady);
    audio.addEventListener("pause", halt);
    audio.addEventListener("ended", halt);
    const init = (d) => {
      if (dead || !root.isConnected) return;
      if (!d || !d.hasLyrics || !d.lines || !d.lines.length) { hideBox(); return; }
      data = d;
      autoOffset = d.isPlain ? 0 : (isFullStream ? 0 : (Number.isFinite(d.chorus) ? d.chorus : detectChorusStartSec(d.t, d.d || (t && t.dur) || 0)));
      render(d.lines.map((l) => l.text));
      const startSec = d.isPlain ? 0 : (trimOf(t) + base());
      const startIdx = at(startSec);
      show(startIdx >= 0 ? startIdx : 0, true);
      if (isTrackActive() && !audio.paused && !audio.ended) { syncStep(true); run(); }
    };
    const hit = lyricCached(n, t);
    if (hit && hit.hasLyrics) init(hit); else lyricsFor(n, t).then(init);
    return () => {
      dead = true; halt();
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("playing", onPlaying);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("seeked", onSeeked);
      audio.removeEventListener("loadedmetadata", onReady);
      audio.removeEventListener("canplay", onReady);
      audio.removeEventListener("pause", halt);
      audio.removeEventListener("ended", halt);
    };
  }

  function normalizeNoteTrack(n) {
    if (!n) return null;
    const raw = n.music_track
      || (n.track && n.track.title ? {
        title: n.track.title,
        artist: n.track.artist || "",
        preview_url: n.track.url || n.track.preview_url || "",
        cover_url: n.track.cover || n.track.cover_url || "",
        start_sec: Number(n.track.start || n.track.start_sec || 0) || 0,
        dur: Number(n.track.dur || 0) || 0,
        lyric_offset_sec: n.track.lyric_offset_sec,
        lyrics: n.track.lyrics,
        synced_lyrics: n.track.synced_lyrics,
      } : null)
      || (n.song_title ? { title: n.song_title, artist: n.song_artist || "", preview_url: "" } : null);
    if (!raw) return null;
    const t = Object.assign({}, raw);
    if (!t.start_ms && !t.start_sec && !t.clip_start && (n.start_sec || n.clip_start)) t.start_sec = Number(n.start_sec || n.clip_start) || 0;
    if (t.lyric_offset_sec == null && n.lyric_offset_sec != null) t.lyric_offset_sec = n.lyric_offset_sec;
    return t;
  }

  function openViewer(n) {
    mark(n); paintTray();
    const own = !!S.user && n.user.id === S.user.id, t = normalizeNoteTrack(n);
    // v34.8: strict split - Classic = calm inline lyrics; the four themed vibes = floating upper-screen cinema lyrics
    const vb = vibe(n.vibe), emo = vb !== "classic";
    // v25.4: two distinct layouts (someone else's note / my own). Creation screen is not involved.
    const mins = Math.max(1, Math.floor((Date.now() - new Date(n.created_at)) / 60000));
    const when = mins < 60 ? mins + "m" : Math.floor(mins / 60) + "h";
    const stroke = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
    const eq = `<svg ${stroke}><path d="M6 10v4M12 5v14M18 8v8"/></svg>`;
    // Explicitly-sized 20x20 play-disc so an SVG can never blow up to full width.
    const playDisc = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.2"/><path d="m10.6 8 5 4-5 4z" fill="currentColor" stroke="none"/></svg>`;
    const cap = n.prompt_question ? `<small class="muted">${esc(n.prompt_question)}</small><br>` : "";

    // v25.5: someone else's note - centred header, PFP + song pill, lyric/caption line, reply pill with quick emojis + heart
    const noteText = (n.text || "").trim();
    const theirCapHtml = (cap || (t && noteText)) ? `<div class="v254-cap center"><div class="v255-line">${cap}${t ? esc(n.text || "") : ""}</div></div>` : "";
    const mineCapHtml = (cap || noteText) ? `<div class="v254-cap center">${cap}${esc(n.text || "")}</div>` : "";
    const theirHtml = `<div class="v254-their">
        <div class="v254-head"><b>${esc(n.user.username)}${App.verifiedBadge(n.user)}</b><small>· ${when}</small><i class="v25-dot"></i></div>
        <div class="v254-row">
          <span class="v23-ring">${av(n.user, "l")}</span>
          ${t ? `<div class="v254-song v29-cloud" data-k="play">${playDisc}<span><b>${esc(t.title)}</b><small> · ${esc(t.artist)}</small></span></div>` : n.text ? `<div class="v254-song v29-cloud"><span class="tx v29-words">${esc(n.text)}</span></div>` : ""}
        </div>
        ${emo ? "" : lyricBoxHtml(n, t)}
        ${theirCapHtml}
        <form class="v25-nreply" data-form="v23-reply">
          <div class="v255-pill"><input name="text" maxlength="300" placeholder="Reply to ${esc(n.user.username)}..." enterkeyhint="send" autocomplete="off">
            ${[["✨", "sparkles"], ["😷", "mask"], ["😍", "heart eyes"]].map(([e, label]) => `<button type="button" class="v255-q" data-k="quick" data-e="${e}" aria-label="Send ${label}">${e}</button>`).join("")}</div>
          <button type="submit" class="v312-send" aria-label="Send reply">${I.send}</button>
          <button type="button" class="v254-heart ${n.liked ? "on" : ""}" data-k="like" aria-label="Like">${n.liked ? I.heartOn : I.heart}</button>
        </form>
      </div>`;

    // v25.4: my own note - centred PFP, song pill, caption, "Shared with friends", likers rows, Leave a new note + Delete
    const likers = (n.likers || []).map((u) => `<div class="v254-liker">
        <span class="v254-liker-av">${av(u, "xs")}<i class="v254-hbadge">${I.heartOn}</i></span>
        <b>${esc(u.username)}</b>
        <button type="button" class="v254-dm" data-k="dm" data-u="${esc(u.username)}" aria-label="Message ${esc(u.username)}">${I.send}</button>
      </div>`).join("");

    const mineHtml = `<div class="v254-own">
        <span class="v23-ring v254-av">${av(n.user, "l")}</span>
        ${t ? `<div class="v254-song own" data-k="play">${eq}<span><b>${esc(t.title)}</b><small> · ${esc(t.artist)}</small></span></div>` : ""}
        ${emo ? "" : lyricBoxHtml(n, t)}
        ${mineCapHtml}
        <small class="v254-when">${n.close_friend ? "Shared with close friends" : "Shared with friends"} · ${when}</small>
        ${likers ? `<div class="v254-likers">${likers}</div>` : ""}
        <button type="button" class="v25-primary" data-k="new">Leave a new note</button>
        <button type="button" class="v25-textbtn" data-k="del">Delete note</button>
      </div>`;
    let unfollow = () => {};
    // v34.8: an emotional Vibe Note opens on an intimate cinema stage - soft upper-screen scrim, floating upper-middle
    // lyrics and a living vibe backdrop - all pointer-events: none, torn down with a 180ms fade when the sheet closes.
    const stage = emo ? document.createElement("div") : null;
    if (stage) {
      stage.className = "v23-cinema-stage vb-" + vb;
      stage.setAttribute("aria-hidden", "true");
      stage.innerHTML = `<div class="v23-scrim"></div><div class="v23-fx vb-${vb}">${VB_FX[vb] || ""}</div><div class="v313-lyr v23-cinema-lyr" data-lyr hidden style="display:none"><div class="v313-track"></div></div>`;
    }
    let stopMp4 = () => {}, stopBall = () => {}, front = null;
    let stageObserver, stageFrame = 0;
    const m = modal(`<div class="v23-view vb-${vb}">${vibeBadge(vb)}${own ? mineHtml : theirHtml}</div>`, { cls: "v23-viewer sheet11 v24-sheet", noFocus: true, onClose: () => {
      unfollow(); stopPreview(); stopMp4(); stopBall();
      if (stageObserver) stageObserver.disconnect();
      cancelAnimationFrame(stageFrame);
      if (stage) { stage.classList.add("is-out"); setTimeout(() => stage.remove(), 180); }
    } });
    if (stage) {
      m.back.classList.add("v23-stage-back");
      m.back.prepend(stage);
      if (VB_MP4[vb]) stopMp4 = mountVibeMp4($(".v23-fx", stage), vb);
      if (vb === "disco") stopBall = mountDiscoBall($(".v23-ball canvas", stage));
      const particles = $$(".v23-fl-hearts, .v23-dust, .v23-embers, .v23-sparks, .vb-fire .v23-dusk", stage);
      if (particles.length) {
        front = document.createElement("div");
        front.className = "v23-cinema-stage v23-particle-front vb-" + vb;
        const fx = document.createElement("div");
        fx.className = "v23-fx vb-" + vb;
        particles.forEach((p) => fx.appendChild(p));
        front.appendChild(fx);
        m.back.appendChild(front);
      }
      const positionStage = () => {
        if (!m.el.isConnected) return;
        const top = window.innerHeight - m.el.offsetHeight;
        stage.style.setProperty("--sheet-top", Math.max(0, top) + "px");
        if (front) front.style.setProperty("--sheet-top", Math.max(0, top) + "px");
      };
      positionStage();
      stageFrame = requestAnimationFrame(positionStage);
      if (window.ResizeObserver) {
        stageObserver = new ResizeObserver(positionStage);
        stageObserver.observe(m.el);
      }
    }
    stripNoteClose(m);
    if (t) unfollow = followLyrics(n, t, stage || m.el, player);          // v26: own notes get the same synced lyrics as someone else's
    if (t && (t.preview_url || t.url)) preview(t, $(".v254-song", m.el));
    const form = $("form", m.el);
    const send = async (text) => {
      if (!text || replying) return;
      replying = true;
      slideClose(m); stopPreview(); toast("Sent");
      try {
        const ok = await App.sendToUser(n.user.username, { k: "text", t: text, ns: snapOf(n) });
        if (!ok) toast("Reply didn't send", "err");
      } catch (er) { fail(er, "Reply didn't send"); } finally { replying = false; }
    };
    if (form) {
      form.addEventListener("submit", (e) => { e.preventDefault(); send($("input", form).value.trim()); });
      form.addEventListener("input", (e) => form.classList.toggle("typing", e.target.value.length > 0));
      $(".v312-send", form).addEventListener("pointerdown", (e) => e.preventDefault());   // keep the keyboard up until the tap lands
    }
    m.el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-k]"); if (!b || !m.el.contains(b)) return;
      e.stopPropagation();
      const k = b.dataset.k;
      if (k === "x") { stopPreview(); m.close(); }
      else if (k === "play") {
        const songUrl = t && (t.preview_url || t.url);
        if (!songUrl) return;
        if (playing && playing === songUrl) stopPreview();
        else preview(t, $(".v254-song", m.el));
      }
      else if (k === "quick") send(b.dataset.e);
      else if (k === "like") {
        n.liked = !n.liked; b.classList.toggle("on", n.liked); b.innerHTML = n.liked ? I.heartOn : I.heart;
        paintTray();
        api.post("/notes/like", { username: n.user.username, like: n.liked }).catch((er) => { n.liked = !n.liked; b.classList.toggle("on", n.liked); b.innerHTML = n.liked ? I.heartOn : I.heart; paintTray(); fail(er); });
      } else if (k === "dm") {
        stopPreview(); m.close();
        const u = b.dataset.u;
        if (u) App.actions.dm({ dataset: { user: u } });
      } else if (k === "new") { stopPreview(); m.close(); setTimeout(openComposer, 40); }
      else if (k === "del") { stopPreview(); m.close(); App.actions["note-del"](b); }
    });
  }
  const find = (el) => notes.find((x) => x.user.username === (el.dataset.user || "")) || notes.find((x) => x.user.id === el.dataset.id);
  App.actions["v23-note"] = (el, ev) => { if (ev) ev.stopPropagation(); const n = find(el); if (n) openViewer(n); else openComposer(); };
  App.actions["note-view"] = App.actions["v23-note"];
  App.actions["note-new"] = (el, ev) => { if (ev) ev.stopPropagation(); openComposer(); };
  App.actions["note-menu"] = App.actions["note-new"];
  App.actions["note-del"] = () => {
    const before = notes;
    setNotes(notes.filter((n) => !S.user || n.user.id !== S.user.id)); toast("Note deleted");
    api.del("/users/me/note").catch((er) => { setNotes(before); fail(er, "Couldn't delete your note"); });
  };

  // ============================================================ share sheet: 1 tap, no re-render, optimistic send
  const isReel = (p) => !!p && (p.type === "clip" || p.format === "reel");
  const copyText = async (text) => { try { await navigator.clipboard.writeText(text); toast("Link copied"); } catch (e) { toast("Couldn't copy the link", "err"); } };
  App.actions.share = async (el, ev) => {
    if (ev) ev.stopPropagation();
    if ($(".v21-share")) return;
    const id = el.dataset.id;
    let p = S.postCache.get(id);
    if (!p) { try { [p] = App.remember([await api.get("/posts/" + encodeURIComponent(id))]); } catch (e) { fail(e); return; } }
    if ($(".v21-share")) return;
    const url = location.origin + location.pathname + (isReel(p) ? "#/reels/" : "#/watch/") + id;
    const payloadOf = () => ({ k: "share", t: (p.title || p.caption || "Post").slice(0, 90), pid: p.id, ty: p.type, fmt: p.format || (p.type === "clip" ? "reel" : "video"), th: App.postThumb(p) || "" });
    const people = new Map(), picked = new Set(), cards = new Map();
    const act = (k, ic, label) => `<button type="button" data-s="${k}"><span>${ic}</span>${label}</button>`;
    // v24: search bar + top-right Add Group button, contact grid, monochrome circles (Add to story / Copy link / Share), wide Send button
    const m = modal(`<div class="v24-grab" data-noswipe></div><div class="v21-top"><label class="v24-search">${I.search}<input type="search" placeholder="Search" autocomplete="off" aria-label="Search people"></label><button type="button" class="v24-addgroup" data-s="group" aria-label="Add group">${I.groupPlus}</button></div>
      <div class="v21-grid"></div>
      <div class="v21-sendbox" hidden><input class="v21-msg" maxlength="500" placeholder="Write a message..."><button type="button" class="v21-send" data-s="send">Send</button></div>
      <div class="v21-idle"><div class="v21-acts">${act("story", I.story, "Add to story")}${act("wa", I.wa, "WhatsApp")}${act("copy", I.link, "Copy link")}${act("more", I.out, "Share")}</div></div>`, { cls: "v21-share sheet11 v23-share v24-sheet", noFocus: true });
    m.el.dataset.v22 = "1";                                  // v22's older share-sheet decorator (WhatsApp Status, no Copy) must skip this sheet
    const grid = $(".v21-grid", m.el), q = $(".v21-top input", m.el), sendbox = $(".v21-sendbox", m.el), idle = $(".v21-idle", m.el);
    const card = (u) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "v21-p"; b.dataset.u = u.username; b.setAttribute("aria-pressed", "false");
      b.innerHTML = `<span class="v21-pa">${av(u, "l")}<i class="v23-badge">${I.check}</i></span><span class="ellipsis">${esc(u.display_name || u.username)}</span>`;
      b._t = (u.username + " " + (u.display_name || "")).toLowerCase();
      return b;
    };
    const add = (u) => { if (!u || !u.username || u.username === S.user.username || people.has(u.username)) return; people.set(u.username, u); const c = card(u); cards.set(u.username, c); grid.appendChild(c); filter(); };
    const filter = () => { const t = q.value.trim().toLowerCase(); cards.forEach((c) => { c.hidden = !!t && !c._t.includes(t); }); };
    S.chats.filter((c) => c.type === "direct").forEach((c) => add(c.members.find((u) => u.id !== S.user.id)));
    api.get("/users/following").then((r) => r.users.forEach(add)).catch(() => {});
    q.addEventListener("input", App.debounce(async () => {
      filter(); const t = q.value.trim().toLowerCase(); if (t.length < 2) return;
      try { const r = await api.get("/users/search?q=" + encodeURIComponent(t)); if (q.value.trim().toLowerCase() === t) r.users.filter((u) => !u.is_me).forEach(add); } catch (e) { /* local matches only */ }
    }, 300));
    const sync = () => { sendbox.hidden = !picked.size; idle.hidden = !!picked.size; };
    /** v24: "New group" screen: Name group (optional), Search, Suggested list, bottom Send to group. */
    const groupScreen = () => {
      const sel = new Set(), rows = new Map(), note = $(".v21-msg", m.el).value.trim();
      const g = modal(`<div class="v24-grab" data-noswipe></div><div class="v24-gh"><button type="button" data-g="back" aria-label="Back">${I.chevLeft}</button><b>New group</b><span></span></div>
        <input class="v24-gname" maxlength="60" placeholder="Name group (optional)" aria-label="Group name" autocomplete="off">
        <label class="v24-search">${I.search}<input class="v24-gq" type="search" placeholder="Search" autocomplete="off" aria-label="Search people"></label>
        <div class="v24-gl-h">Suggested</div><div class="v24-glist"></div>
        <div class="v24-gbar"><button type="button" class="v24-send" data-g="send" disabled>Send to group</button></div>`, { cls: "sheet11 v24-sheet v24-group v24-full", noFocus: true });
      g.el.dataset.v22 = "1";
      const list = $(".v24-glist", g.el), gq = $(".v24-gq", g.el), sendBtn = $(".v24-send", g.el);
      const addRow = (u) => {
        if (!u || !u.username || u.username === S.user.username || rows.has(u.username)) return;
        const r = document.createElement("button");
        r.type = "button"; r.className = "v24-gr"; r.dataset.u = u.username; r._t = (u.username + " " + (u.display_name || "")).toLowerCase();
        r.innerHTML = `${av(u, "m")}<span class="grow"><b>${esc(u.display_name || u.username)}</b><small>@${esc(u.username)}</small></span><i class="v24-ck">${I.check}</i>`;
        rows.set(u.username, r); list.appendChild(r);
      };
      const filter = () => { const t = gq.value.trim().toLowerCase(); rows.forEach((r) => { r.hidden = !!t && !r._t.includes(t); }); };
      people.forEach(addRow);
      gq.addEventListener("input", App.debounce(async () => {
        filter(); const t = gq.value.trim().toLowerCase(); if (t.length < 2) return;
        try { const r = await api.get("/users/search?q=" + encodeURIComponent(t)); if (gq.value.trim().toLowerCase() === t) { r.users.filter((u) => !u.is_me).forEach(addRow); filter(); } } catch (e) { /* local matches only */ }
      }, 300));
      let sent = false;
      g.el.addEventListener("click", (e) => {
        const r = e.target.closest(".v24-gr");
        if (r) {
          const on = !sel.has(r.dataset.u);
          on ? sel.add(r.dataset.u) : sel.delete(r.dataset.u);
          r.classList.toggle("on", on); sendBtn.disabled = !sel.size; sendBtn.textContent = sel.size ? "Send to group (" + sel.size + ")" : "Send to group";
          return;
        }
        const b = e.target.closest("[data-g]"); if (!b) return;
        if (b.dataset.g === "back") { slideClose(g); return; }
        if (b.dataset.g !== "send" || !sel.size || sent) return;
        sent = true;
        const names = Array.from(sel), title = ($(".v24-gname", g.el).value.trim() || names.slice(0, 3).join(", ")).slice(0, 60), payload = payloadOf();
        m.close(); slideClose(g); toast("Sent");
        (async () => {
          try {
            const res = await App.createGroup(title, names);
            const ok = await App.sendToChat(res.id, payload);
            if (ok && note) await App.sendToChat(res.id, { k: "text", t: note });
            if (!ok) toast("Couldn't send", "err");
          } catch (er) { fail(er, "Couldn't create the group"); }
        })();
      });
    };
    let slid = false;
    m.el.addEventListener("click", (e) => {
      const person = e.target.closest(".v21-p");
      if (person) {                                           // in-place toggle: ring + check badge, nothing is re-rendered
        const on = !picked.has(person.dataset.u);
        on ? picked.add(person.dataset.u) : picked.delete(person.dataset.u);
        person.classList.toggle("on", on); person.setAttribute("aria-pressed", String(on)); sync(); return;
      }
      const b = e.target.closest("[data-s]"); if (!b) return;
      const k = b.dataset.s;
      if (k === "send") {
        if (slid) return; slid = true;
        const note = $(".v21-msg", m.el).value.trim(), names = Array.from(picked);
        slideClose(m); toast("Sent");
        const payload = payloadOf();
        Promise.all(names.map(async (name) => { const ok = await App.sendToUser(name, payload); if (ok && note) await App.sendToUser(name, { k: "text", t: note }); return ok; }))
          .then((r) => { if (!r.some(Boolean)) toast("Couldn't send", "err"); else if (r.some((x) => !x)) toast("Some people didn't get it", "err"); })
          .catch((er) => fail(er, "Couldn't send"));
      } else if (k === "story") { m.close(); App.storyEditor({ post: p }); }
      else if (k === "ai") { m.close(); if (App.actions["v13-ask"]) App.actions["v13-ask"]({ dataset: { id } }); }
      else if (k === "wa") window.open("https://wa.me/?text=" + encodeURIComponent((p.title || "Watch on Aurora") + " " + url), "_blank", "noopener,noreferrer");
      else if (k === "copy") copyText(url);
      else if (k === "more") { (navigator.share ? navigator.share({ title: p.title || "Aurora", url }) : Promise.reject()).catch((er) => { if (!er || er.name !== "AbortError") copyText(url); }); }
      else if (k === "group") groupScreen();
    });
  };

  // ============================================================ observer (route-gated to messages via LokaBus)
  const runTray = () => { if ((S.route || document.body.dataset.route) === "messages") try { ensureTray(); } catch (e) {} };
  if (window.LokaBus) {
    window.LokaBus.onDomChange(runTray, { route: "messages", pauseOnBusy: true });
    window.LokaBus.onRoute(runTray);
  } else {
    let queued = false;
    const mo = new MutationObserver(() => {
      if (queued) return; queued = true;
      requestAnimationFrame(() => { queued = false; runTray(); mo.takeRecords(); });
    });
    mo.observe(document.body, { subtree: true, childList: true });
  }
  requestAnimationFrame(runTray);
  window.addEventListener("hashchange", () => { stopPreview(); if (S.user && (S.route || document.body.dataset.route) === "messages") App.loadNotes(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && S.user && $("#v23-tray")) App.loadNotes(); });
})();
