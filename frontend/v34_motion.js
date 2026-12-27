/* =====================================================================
   LokaChat / Aurora v34.0 - Hardware-Accelerated UI/UX Motion & Micro-Interactions
   Enhances existing components only (zero invented widgets or layout rewrites).
   Exposes window.LokaMotion.
   ===================================================================== */
(function () {
  "use strict";
  const App = window.App;
  if (!App) return;

  const $ = App.$ || ((s, r) => (r || document).querySelector(s));
  const $$ = App.$$ || ((s, r) => Array.from((r || document).querySelectorAll(s)));
  const esc = App.esc || ((s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const Bus = window.LokaBus;

  const EXIT_MS = 160;
  const THEME_KEY = "loka_theme_mode";
  const reducedMotion = () => (document.body && document.body.classList.contains("v32-reduce"))
    || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const safeCall = (fn) => { try { return fn(); } catch (e) { return undefined; } };

  // Keyboard-only focus outline state (never show bright focus box on touch typing)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && document.body) document.body.classList.add("using-keyboard");
  }, { capture: true, passive: true });
  document.addEventListener("pointerdown", () => {
    if (document.body) document.body.classList.remove("using-keyboard");
  }, { capture: true, passive: true });

  // =====================================================================
  // 0. Last Trigger Coordinates (Origin-Aware Popups & Ink Wipe)
  // =====================================================================
  let lastPtr = { x: window.innerWidth / 2, y: window.innerHeight / 2, t: 0 };
  document.addEventListener("pointerdown", (e) => {
    if (e.button && e.button !== 0) return;
    lastPtr = { x: e.clientX, y: e.clientY, t: performance.now() };
  }, { capture: true, passive: true });

  function pointFrom(el, ev) {
    if (
      ev &&
      typeof ev.clientX === "number" &&
      typeof ev.clientY === "number" &&
      Number.isFinite(ev.clientX) &&
      Number.isFinite(ev.clientY) &&
      (ev.clientX !== 0 || ev.clientY !== 0)
    ) {
      return { x: ev.clientX, y: ev.clientY };
    }
    if (el && typeof el.getBoundingClientRect === "function") {
      const r = el.getBoundingClientRect();
      if (r.width || r.height) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    return { x: lastPtr.x, y: lastPtr.y };
  }

  function applyOrigin(popup, pt) {
    if (!popup || !popup.getBoundingClientRect) return;
    const r = popup.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const ox = Math.max(0, Math.min(r.width, pt.x - r.left));
    const oy = Math.max(0, Math.min(r.height, pt.y - r.top));
    popup.style.setProperty("--v34-ox", Math.round(ox) + "px");
    popup.style.setProperty("--v34-oy", Math.round(oy) + "px");
  }

  // =====================================================================
  // 1. Origin-Aware Dropdowns, Popups & Shorter Exits (160ms)
  // =====================================================================
  const closeTimers = new WeakMap();

  function cancelClosing(el) {
    const t = closeTimers.get(el);
    if (t) { clearTimeout(t); closeTimers.delete(el); }
    el.classList.remove("v34-closing");
  }

  function closeWithExit(el, onDone) {
    if (!el || !el.isConnected) return;
    if (reducedMotion()) { onDone(); return; }
    cancelClosing(el);
    el.classList.add("v34-closing");
    const t = setTimeout(() => {
      closeTimers.delete(el);
      el.classList.remove("v34-closing");
      onDone();
    }, EXIT_MS);
    closeTimers.set(el, t);
  }

  // Dropdown menus (.menu): single owner without wrapping origToggleMenu (prevents double-tap race during EXIT_MS)
  App.closeMenus = (except) => {
    $$(".menu.open").forEach((m) => {
      if (m !== except) closeWithExit(m, () => m.classList.remove("open"));
    });
  };
  App.actions["toggle-menu"] = function (el, ev) {
    const target = el && el.dataset && $("#" + el.dataset.target);
    if (!target) { App.closeMenus(); return; }
    const isOpen = target.classList.contains("open") && !target.classList.contains("v34-closing");
    if (isOpen) {
      App.closeMenus();
      return;
    }
    App.closeMenus(target);
    cancelClosing(target);
    target.classList.add("open");
    applyOrigin(target, pointFrom(el, ev));
  };

  // Origin on attachment menu, player menu, messages pill popover & DM/more context menus
  document.addEventListener("click", (e) => {
    safeCall(() => {
      const trigger = e.target.closest('[data-action="att-toggle"], [data-p="menu"], [data-action="pill-toggle"], .vp-pop button, [data-action="ci-options"], [data-action="v30-more"], [data-action="v18-more"], [data-action="v29-pl"], [data-action="v32-pl-sort"], [data-action="v32-pick"]');
      if (!trigger) return;
      const pt = pointFrom(trigger, e);
      requestAnimationFrame(() => {
        $$(".att-menu.open, .vp-pop.open .vp-menu, #pill-pop.open, .modal .v25-opt-sheet, .modal .v25-opts-sheet").forEach((pop) => {
          cancelClosing(pop);
          applyOrigin(pop, pt);
        });
      });
    });
  }, { passive: true });

  // Wrap App.closeCtx for DM context menu shorter exit (cancels safely if another menu opens)
  let ctxExitT = 0;
  function hookCloseCtx() {
    if (!App.closeCtx || App.closeCtx._v34) return;
    const orig = App.closeCtx;
    const wrapped = function () {
      try {
        clearTimeout(ctxExitT);
        const els = $$(".mctx-back, .mctx-pill, .mctx-menu, .mctx-more, .mctx-clone");
        if (!els.length || reducedMotion()) return orig.apply(this, arguments);
        els.forEach((n) => {
          n.classList.add("v34-closing");
          n.style.pointerEvents = "none";
        });
        ctxExitT = setTimeout(() => {
          ctxExitT = 0;
          try {
            if (!document.querySelector(".mctx-menu:not(.v34-closing)")) orig.apply(this, arguments);
            else $$(".v34-closing.mctx-back, .v34-closing.mctx-pill, .v34-closing.mctx-menu, .v34-closing.mctx-more, .v34-closing.mctx-clone").forEach((n) => n.remove());
          } catch (e) {}
        }, EXIT_MS);
      } catch (e) {
        return orig.apply(this, arguments);
      }
    };
    wrapped._v34 = true;
    App.closeCtx = wrapped;
  }
  hookCloseCtx();

  // Origin-aware popups via App.modal wrap + shared LokaBus batching (zero private MutationObserver)
  const seenModalNodes = new WeakSet();
  function applyModalOrigin(root) {
    if (!root) return;
    const pt = { x: lastPtr.x, y: lastPtr.y };
    const targets = root.matches && root.matches(".modal:not(.sheet11), .v25-opt-sheet, .v25-opts-sheet")
      ? [root]
      : $$(".modal:not(.sheet11), .v25-opt-sheet, .v25-opts-sheet", root);
    targets.forEach((el) => {
      if (seenModalNodes.has(el)) return;
      seenModalNodes.add(el);
      applyOrigin(el, pt);
    });
  }
  function scanModalOrigins() {
    const root = $("#modal-root");
    if (root && root.firstElementChild) applyModalOrigin(root);
  }
  if (typeof App.modal === "function" && !App.modal._v34) {
    const origModal = App.modal;
    App.modal = function () {
      const h = origModal.apply(this, arguments);
      if (h && h.el) requestAnimationFrame(() => safeCall(() => applyModalOrigin(h.el)));
      if (h && h.back && typeof h.close === "function") {
        const origClose = h.close.bind(h);
        h.close = function () {
          const back = h.back;
          if (!back || back._v35Closed || reducedMotion()) return origClose();
          back._v35Closed = true;
          const realRemove = back.remove.bind(back);
          back.remove = () => {};
          try {
            origClose();
          } finally {
            back.remove = realRemove;
          }
          back.style.pointerEvents = "none";
          back.classList.add("v34-closing");
          setTimeout(() => { try { realRemove(); } catch (e) {} }, 185);
        };
      }
      return h;
    };
    App.modal._v34 = true;
  }

  if (typeof App.drawer === "function" && !App.drawer._v34) {
    const origDrawer = App.drawer;
    App.drawer = function (html, opts) {
      const d = origDrawer.call(this, html, opts);
      if (d && d.back && typeof d.close === "function") {
        const origClose = d.close.bind(d);
        d.close = function () {
          try { if (d.back) d.back.classList.add("v34-closing"); } catch (e) {}
          return origClose();
        };
      }
      return d;
    };
    App.drawer._v34 = true;
  }

  // =====================================================================
  // 2. Pulse-to-Confirm on Final Confirmation Actions
  // =====================================================================
  function pulseConfirm(el) {
    if (!el || !el.getBoundingClientRect || reducedMotion()) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const wave = document.createElement("div");
    wave.className = "v34-pulse-wave";
    wave.style.left = r.left + "px";
    wave.style.top = r.top + "px";
    wave.style.width = r.width + "px";
    wave.style.height = r.height + "px";
    document.body.appendChild(wave);
    setTimeout(() => wave.remove(), 360);
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest(
      '[data-action="confirm-yes"], .btn.primary[type="submit"], .v32-cta, .v32-playall, [data-action="v32-getprem"], .v18-send, .v21-send, .v13-send, .v25-primary'
    );
    if (btn && !btn.disabled) pulseConfirm(btn);
  }, { passive: true });

  // =====================================================================
  // 3. Toggle Squash on All On/Off Switches (survives innerHTML re-renders)
  // =====================================================================
  let pendingSquash = null;

  function switchKey(sw) {
    if (!sw) return "";
    const d = sw.dataset || {};
    return d.k || d.srv || d.pref || d.optMute || d.p1 || d.v32Dnd || d.action || (sw.textContent || "").trim().slice(0, 48);
  }

  function triggerSquash(sw) {
    if (!sw || reducedMotion()) return;
    sw.classList.remove("v34-squash");
    void sw.offsetWidth;
    sw.classList.add("v34-squash");
    clearTimeout(sw._v34SqT);
    sw._v34SqT = setTimeout(() => sw.classList.remove("v34-squash"), 290);
  }

  function applyPendingSquash() {
    if (!pendingSquash || performance.now() > pendingSquash.until) {
      pendingSquash = null;
      return;
    }
    const targetKey = pendingSquash.key;
    const match = $$('[role="switch"], .p1-auto, .v25-sw, .v32-sw').find((el) => {
      const host = el.closest('[role="switch"]') || el;
      return !host.classList.contains("v34-squash") && switchKey(host) === targetKey;
    });
    if (match) {
      pendingSquash = null;
      triggerSquash(match.closest('[role="switch"]') || match);
    }
  }

  document.addEventListener("click", (e) => {
    safeCall(() => {
      const sw = e.target.closest('[role="switch"], .p1-auto, .v25-sw, .v32-sw');
      if (!sw) return;
      const host = sw.closest('[role="switch"]') || sw;
      const key = switchKey(host);
      triggerSquash(host);
      if (key) {
        pendingSquash = { key, until: performance.now() + 300 };
        requestAnimationFrame(applyPendingSquash);
      }
    });
  }, { passive: true });

  document.addEventListener("change", (e) => {
    safeCall(() => {
      const inp = e.target;
      if (!inp || !inp.matches) return;
      if (inp.matches('.switch input[type="checkbox"], input[type="checkbox"].sw, input[type="checkbox"][role="switch"]')) {
        triggerSquash(inp.closest(".switch") || inp);
      }
    });
  }, { passive: true });

  // =====================================================================
  // 4. Tap Pill Glide on Segmented Tab Bars & Home Tabs Underline
  // =====================================================================
  const LINE_BARS = "#home-tabs, .loka-info-tabs, .v29-tabs .v18-chips, .prof-tabs, .wa-brw-tabs";
  const PILL_BARS = "#picker .pk-seg, #ex-filters, .cm-sort, .loka-media-chips, .tabs:not(.prof-tabs), .cr-tabs, .cr-seg, .seg, .wa-srch-seg, .v18-pfp-tabs";
  // Locker avatar-decor / nameplate tabs are toggled in place; never let the glide pill rebuild them (white box must never flicker)
  const NO_GLIDE_BARS = "[data-you-chips], [data-you-chips] .v18-chips, [data-hist-chips], #v18-you .v18-chips, #v18-you .v30-lib-chips, #v18-hist .v18-chips, .v32-chips, .v34-dial, .v31-lk-seg, .v27-locker-tabs, .v27-lk-tabs, [data-v27-slot], [data-v27-filter], [data-lk-tabs]";
  const ALL_BARS = `${LINE_BARS}, ${PILL_BARS}`;
  const tabRects = new Map();

  function stripGlideBars() {
    $$(NO_GLIDE_BARS).forEach((bar) => {
      bar.classList.remove("v34-tabhost", "v34-pill-active", "v34-line-active");
      $$(":scope > .v34-pill-ind, :scope > .v34-line-ind", bar).forEach((ind) => ind.remove());
    });
  }

  function barKey(bar) {
    if (bar.id) return "#" + bar.id;
    if (bar.dataset.v34Bar) return bar.dataset.v34Bar;
    if (bar.classList.contains("pk-seg") && bar.closest("#picker")) return "#picker .pk-seg";
    if (bar.classList.contains("v30-lib-chips") && bar.closest("#v18-you")) return "#v18-you .v30-lib-chips";
    if (bar.classList.contains("v18-chips") && bar.closest("#v18-you")) return "#v18-you .v18-chips";
    if (bar.classList.contains("v18-chips") && bar.closest("#v18-hist")) return "#v18-hist .v18-chips";
    if (bar.classList.contains("loka-info-tabs")) return ".loka-info-tabs";
    if (bar.classList.contains("loka-media-chips")) return ".loka-media-chips";
    if (bar.classList.contains("v34-dial")) return ".v34-dial";
    const pane = bar.closest("[data-pane]");
    const pKey = pane ? pane.dataset.pane : (bar.closest(".modal, .drawer") ? "overlay" : "doc");
    const actBtn = bar.querySelector("button[data-action], [data-cr-tab], [data-v17tab], [data-v34-dial], [data-tab10], [data-f], [data-pfp-tab], [data-lk-kind]");
    const sig = actBtn ? (actBtn.dataset.action || actBtn.dataset.tab10 || actBtn.dataset.f || Object.keys(actBtn.dataset)[0] || "") : "";
    return `${pKey}|${bar.className.replace(/\bv34-\S+/g, "").trim()}|${sig}`;
  }

  function activeTabBtn(bar) {
    return bar.querySelector('button.on, button.active, [role="tab"].on, [role="tab"][aria-selected="true"], button[aria-selected="true"]');
  }

  function measureBtnInBar(bar, btn) {
    const br = bar.getBoundingClientRect();
    const r = btn.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return {
      left: r.left - br.left + (bar.scrollLeft || 0),
      top: r.top - br.top + (bar.scrollTop || 0),
      width: r.width,
      height: r.height,
    };
  }

  function syncTabBar(bar, animate = true) {
    if (!bar || !bar.isConnected || bar.matches(NO_GLIDE_BARS)) return;
    const btn = activeTabBtn(bar);
    if (!btn) return;
    const isLine = bar.matches(LINE_BARS);
    const key = barKey(bar);
    const prev = tabRects.get(key);
    const next = measureBtnInBar(bar, btn);
    if (!next) return;

    bar.classList.add("v34-tabhost");
    let ind = bar.querySelector(isLine ? ":scope > .v34-line-ind" : ":scope > .v34-pill-ind");
    if (!ind) {
      ind = document.createElement("i");
      ind.className = isLine ? "v34-line-ind" : "v34-pill-ind";
      ind.setAttribute("aria-hidden", "true");
      bar.prepend(ind);
    }

    if (!isLine) {
      // Sample the button's active fill before making button background transparent
      bar.classList.remove("v34-pill-active");
      const cs = getComputedStyle(btn);
      const bg = cs.backgroundImage && cs.backgroundImage !== "none" ? cs.backgroundImage : cs.backgroundColor;
      const rad = cs.borderRadius;
      if (!bg || bg === "rgba(0, 0, 0, 0)" || bg === "transparent") {
        ind.style.display = "none";
        return;
      }
      ind.style.display = "";
      ind.style.background = bg;
      if (rad) ind.style.borderRadius = rad;
      bar.classList.add("v34-pill-active");
    } else {
      bar.classList.add("v34-line-active");
      if (bar.id === "home-tabs") {
        ind.style.background = "";
      } else {
        const cs = getComputedStyle(btn);
        if (cs.borderBottomColor && cs.borderBottomColor !== "rgba(0, 0, 0, 0)" && cs.borderBottomColor !== "transparent") {
          ind.style.background = cs.borderBottomColor;
        } else {
          ind.style.background = "var(--loka-cyan, #38BDF8)";
        }
      }
    }

    const applyRect = (rect) => {
      if (isLine) {
        ind.style.width = Math.round(rect.width) + "px";
        ind.style.transform = `translate3d(${Math.round(rect.left)}px, 0, 0)`;
      } else {
        ind.style.width = Math.round(rect.width) + "px";
        ind.style.height = Math.round(rect.height) + "px";
        ind.style.transform = `translate3d(${Math.round(rect.left)}px, ${Math.round(rect.top)}px, 0)`;
      }
    };

    if (animate && !reducedMotion() && prev && (Math.abs(prev.left - next.left) > 1 || Math.abs(prev.width - next.width) > 1)) {
      ind.style.transition = "none";
      applyRect(prev);
      void ind.offsetWidth;
      ind.style.transition = "";
      applyRect(next);
      if (!isLine) {
        ind.classList.remove("v34-pill-squish");
        void ind.offsetWidth;
        ind.classList.add("v34-pill-squish");
      }
    } else {
      ind.style.transition = "none";
      applyRect(next);
      requestAnimationFrame(() => { if (ind.isConnected) ind.style.transition = ""; });
    }
    tabRects.set(key, next);
  }

  function syncAllTabs() {
    stripGlideBars();
    $$(ALL_BARS).forEach((b) => safeCall(() => syncTabBar(b, true)));
  }

  // Snapshot current active tab rect right before any click triggers a re-render
  document.addEventListener("pointerdown", (e) => {
    safeCall(() => {
      const btn = e.target.closest("button, [role='tab']");
      if (!btn || btn.closest(NO_GLIDE_BARS)) return;
      const bar = btn.closest(ALL_BARS);
      if (!bar) return;
      const active = activeTabBtn(bar);
      if (active) {
        const r = measureBtnInBar(bar, active);
        if (r) tabRects.set(barKey(bar), r);
      }
    });
  }, { capture: true, passive: true });

  document.addEventListener("click", (e) => {
    safeCall(() => {
      const btn = e.target.closest("button, [role='tab']");
      if (!btn || btn.closest(NO_GLIDE_BARS)) return;
      const bar = btn.closest(ALL_BARS);
      if (bar) {
        requestAnimationFrame(() => { if (bar.isConnected) syncTabBar(bar, true); else syncAllTabs(); });
        setTimeout(() => { if (bar.isConnected) syncTabBar(bar, true); else syncAllTabs(); }, 45);
      }
    });
  }, { passive: true });

  window.addEventListener("resize", () => requestAnimationFrame(() => $$(ALL_BARS).forEach((b) => safeCall(() => syncTabBar(b, false)))), { passive: true });

  // =====================================================================
  // 5. Masked Scroll Edges & Velocity Tilt (±2.5deg)
  // =====================================================================
  const HSCROLL_SEL = ".hscroll, #story-bar, .v18-chips, .v32-chips:not(.icons), .v31-stk-bar, .pk-moods, .pk-cats, .loka-att-strip, .loka-media-chips, #v23-tray, .v18-strip, .v32-colrows, .v32-feats, .pills, .subtabs, .tabs, .lib-chips";
  const TILT_SEL = "#story-bar, .v31-stk-bar, .pk-moods, .pk-cats, .loka-att-strip, #v23-tray, .v18-strip, .pills";

  function updateFadeMask(el) {
    if (!el || !el.isConnected) return;
    const over = el.scrollWidth > el.clientWidth + 4;
    if (!over) {
      el.classList.remove("v34-fade-l", "v34-fade-r", "v34-fade-both");
      return;
    }
    const atL = el.scrollLeft <= 2;
    const atR = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
    el.classList.toggle("v34-fade-both", !atL && !atR);
    el.classList.toggle("v34-fade-r", atL && !atR);
    el.classList.toggle("v34-fade-l", !atL && atR);
  }

  function scanScrollMasks() {
    $$(HSCROLL_SEL).forEach((el) => safeCall(() => updateFadeMask(el)));
  }

  const tiltState = new WeakMap();
  document.addEventListener("scroll", (e) => {
    safeCall(() => {
      const el = e.target;
      if (!el || el.nodeType !== 1 || !el.matches) return;
      if (el.matches(HSCROLL_SEL)) updateFadeMask(el);
      if (reducedMotion() || !el.matches(TILT_SEL)) return;

      const now = performance.now();
      const x = el.scrollLeft;
      let st = tiltState.get(el);
      if (!st) {
        st = { x, t: now, timer: 0, raf: 0 };
        tiltState.set(el, st);
        el.classList.add("v34-tilt-strip");
        return;
      }
      const dt = Math.max(8, now - st.t);
      const vx = (x - st.x) / dt; // px / ms
      st.x = x;
      st.t = now;
      const deg = Math.max(-2.5, Math.min(2.5, -vx * 1.15));
      if (!st.raf) {
        st.raf = requestAnimationFrame(() => {
          st.raf = 0;
          el.classList.add("v34-tilting");
          el.style.setProperty("--v34-skew", deg.toFixed(2) + "deg");
        });
      }
      clearTimeout(st.timer);
      st.timer = setTimeout(() => {
        el.classList.remove("v34-tilting");
        el.style.setProperty("--v34-skew", "0deg");
      }, 95);
    });
  }, { capture: true, passive: true });

  // =====================================================================
  // 6. Liquid Heart SVG Burst & Quadratic Bézier Curved Arcs
  // =====================================================================
  let liquidSeq = 0;

  function liquidHeartSvg(w, h, idPrefix) {
    const uid = `${idPrefix}_${++liquidSeq}`;
    return `<svg viewBox="0 0 24 24" width="${w}" height="${h}" aria-hidden="true">
      <defs>
        <linearGradient id="${uid}_g" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stop-color="#19B9E6"/>
          <stop offset="55%" stop-color="#88C2CF"/>
          <stop offset="100%" stop-color="#F23094"/>
        </linearGradient>
        <clipPath id="${uid}_c">
          <path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>
        </clipPath>
      </defs>
      <path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.7)" stroke-width="2"/>
      <g clip-path="url(#${uid}_c)">
        <path class="v34-liquid-wave" fill="url(#${uid}_g)" d="M0 3 Q 6 0 12 3 T 24 3 L 24 26 L 0 26 Z"/>
      </g>
    </svg>`;
  }

  function likeParticlesHtml(spread) {
    const pts = [
      [0, -spread], [Math.round(spread * 0.86), -Math.round(spread * 0.5)],
      [Math.round(spread * 0.86), Math.round(spread * 0.5)], [0, spread],
      [-Math.round(spread * 0.86), Math.round(spread * 0.5)], [-Math.round(spread * 0.86), -Math.round(spread * 0.5)],
    ];
    return pts.map(([px, py], i) => `<i class="v34-like-pt" style="--px:${px}px;--py:${py}px;--pd:${i * 18}ms"></i>`).join("");
  }

  function spawnLiquidBurst(box, point) {
    if (!box || reducedMotion()) return;
    const host = box.tagName === "IMG" ? (box.parentElement || document.body) : box;
    const r = host.getBoundingClientRect();
    const x = point ? point.x - r.left : r.width / 2;
    const y = point ? point.y - r.top : r.height / 2;
    const h = document.createElement("div");
    h.className = "v34-liquid-burst";
    h.style.left = x + "px";
    h.style.top = y + "px";
    h.innerHTML = liquidHeartSvg(96, 96, "v34hb") + likeParticlesHtml(42);
    host.appendChild(h);
    setTimeout(() => h.remove(), 800);
  }

  function spawnMiniLiquidBurst(pt) {
    if (!pt || reducedMotion()) return;
    const h = document.createElement("div");
    h.className = "v34-liquid-burst mini";
    h.style.left = pt.x + "px";
    h.style.top = pt.y + "px";
    h.innerHTML = liquidHeartSvg(52, 52, "v34hm") + likeParticlesHtml(26);
    document.body.appendChild(h);
    setTimeout(() => h.remove(), 780);
  }

  function isVisibleRect(r) {
    return r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
  }

  function findHeartTarget(originEl) {
    const id = originEl && originEl.dataset && originEl.dataset.id;
    const isLikeSelector = '[data-like], .like-btn, [data-action="like"]';
    const pickHeartIcon = (btn) => (btn && (btn.querySelector("svg, .ic") || btn)) || null;

    // 1. Prefer the post/reel/video's own visible Like heart icon
    const sec = originEl && originEl.closest && originEl.closest(".reel, .ccard, .x-comm, .p1-card, .vcard, .watch, article");
    if (sec) {
      const candidates = $$(isLikeSelector, sec);
      for (const btn of candidates) {
        if (!id || !btn.dataset.id || btn.dataset.id === id) {
          const r = btn.getBoundingClientRect();
          if (isVisibleRect(r)) return pickHeartIcon(btn);
        }
      }
    }
    if (id) {
      const byId = $$(`[data-like="${CSS.escape(id)}"], .like-btn[data-id="${CSS.escape(id)}"], [data-action="like"][data-id="${CSS.escape(id)}"]`);
      for (const btn of byId) {
        const r = btn.getBoundingClientRect();
        if (isVisibleRect(r)) return pickHeartIcon(btn);
      }
    }

    // 2. Fallback only when no Like icon is visible (e.g. offscreen card controls)
    const tb = $("#topbar");
    const notif = $("#topbar .notif-btn");
    if (tb && notif && getComputedStyle(tb).display !== "none" && getComputedStyle(notif).display !== "none") {
      const r = notif.getBoundingClientRect();
      if (isVisibleRect(r)) return notif;
    }
    const navYou = $('#bottomnav a[data-route="you"], #rail a[data-route="you"]');
    if (navYou && isVisibleRect(navYou.getBoundingClientRect())) return navYou;
    return null;
  }

  function launchArcHeart(x0, y0, targetEl) {
    if (reducedMotion()) return;
    let x2 = window.innerWidth - 38;
    let y2 = 30;
    if (targetEl && targetEl.getBoundingClientRect) {
      const tr = targetEl.getBoundingClientRect();
      if (tr.width && tr.height) {
        x2 = tr.left + tr.width / 2;
        y2 = tr.top + tr.height / 2;
      }
    }
    if (Math.hypot(x2 - x0, y2 - y0) < 24) return;

    // Quadratic Bézier control point with natural lateral arc (never a straight line)
    const side = x0 <= x2 ? -1 : 1;
    const cx = (x0 + x2) * 0.5 + side * Math.min(110, Math.max(54, Math.abs(x2 - x0) * 0.38));
    const cy = Math.min(y0, y2) - Math.min(120, Math.max(56, Math.abs(y2 - y0) * 0.32));

    const gid = "v34ag_" + (++liquidSeq);
    const el = document.createElement("div");
    el.className = "v34-arc-heart";
    el.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#19B9E6"/><stop offset="100%" stop-color="#F23094"/></linearGradient></defs><path fill="url(#${gid})" d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>`;
    document.body.appendChild(el);

    const dur = 520;
    const start = performance.now();
    const step = (now) => {
      const raw = Math.min(1, (now - start) / dur);
      const t = 1 - Math.pow(1 - raw, 2.2); // smooth ease-out curve along the quadratic Bézier
      const inv = 1 - t;
      const x = inv * inv * x0 + 2 * inv * t * cx + t * t * x2;
      const y = inv * inv * y0 + 2 * inv * t * cy + t * t * y2;
      const sc = 1.15 - 0.45 * t;
      const rot = (side * 16) * (1 - t);
      const op = raw > 0.82 ? Math.max(0, 1 - (raw - 0.82) / 0.18) : 1;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${sc.toFixed(2)}) rotate(${rot.toFixed(1)}deg)`;
      el.style.opacity = op.toFixed(2);
      if (raw < 1) {
        requestAnimationFrame(step);
      } else {
        el.remove();
        if (targetEl && targetEl.isConnected) {
          targetEl.classList.remove("v34-target-pulse");
          void targetEl.offsetWidth;
          targetEl.classList.add("v34-target-pulse");
          setTimeout(() => targetEl.classList.remove("v34-target-pulse"), 320);
        }
      }
    };
    requestAnimationFrame(step);
  }

  // Upgrade App.burst & double-tap heart handlers
  App.burst = spawnLiquidBurst;

  if (App.dbl["like-post"]) {
    const origDblLike = App.dbl["like-post"];
    App.dbl["like-post"] = function (el, pt) {
      try {
        const r = el ? el.getBoundingClientRect() : null;
        const x = pt ? pt.x : (r ? r.left + r.width / 2 : window.innerWidth / 2);
        const y = pt ? pt.y : (r ? r.top + r.height / 2 : window.innerHeight / 2);
        if (el && el.classList && el.classList.contains("reel-stage")) {
          if (App.cancelReelTap) App.cancelReelTap(el);
          flashOnce(el, "v34-anticipate", 150);
          spawnLiquidBurst(el, pt);
          App.toggleLike(el.dataset.id, "on");
          setTimeout(() => launchArcHeart(x, y, findHeartTarget(el)), 160);
          return;
        }
        if (el) flashOnce(el, "v34-anticipate", 150);
        const res = origDblLike.apply(this, arguments);
        if (el) {
          setTimeout(() => launchArcHeart(x, y, findHeartTarget(el)), 160);
        }
        return res;
      } catch (e) {
        return origDblLike.apply(this, arguments);
      }
    };
  }

  // Radial micro-particles for a single-tap Like / Note Heart (odometer count roll handled by §7)
  function spawnLikeMicroParticles(btn) {
    if (!btn || reducedMotion() || !document.body) return;
    const r = btn.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const h = document.createElement("div");
    h.className = "v34-like-micro";
    h.style.left = Math.round(r.left + r.width / 2) + "px";
    h.style.top = Math.round(r.top + r.height / 2) + "px";
    h.innerHTML = likeParticlesHtml(20);
    document.body.appendChild(h);
    setTimeout(() => h.remove(), 420);
  }

  // Snappy lightweight bump on single-tap Like / Note Heart buttons (no big liquid flight)
  document.addEventListener("click", (e) => {
    safeCall(() => {
      const likeBtn = e.target.closest('[data-like], .like-btn, [data-action="like"], [data-action="note-heart"], .v254-heart, .s-heart');
      if (!likeBtn) return;
      likeBtn.classList.remove("v34-like-pop");
      void likeBtn.offsetWidth;
      likeBtn.classList.add("v34-like-pop");
      spawnLikeMicroParticles(likeBtn);
      setTimeout(() => likeBtn.classList.remove("v34-like-pop"), 320);
    });
  }, { capture: true, passive: true });

  // v34.7 — Everyday action micro-motions (<240ms). Repost 180° rotational snap + aurora tint swap,
  // Save/Bookmark downward ribbon snap-in + blurred outline-to-filled morph, and a tactile card
  // press (scale 0.975) that expands/crossfades 180ms into the player.
  const REPOST_ACT_SEL = '[data-action="reel-repost"], [data-action="repost"], [data-repost], .v30-rep-btn';
  const SAVE_ACT_SEL = '[data-action="save-post"], [data-save], [data-action="save"], [data-action="bookmark"]';
  const CARD_TAP_SEL = '[data-action="open-post"], .v32-gi, .next-item, .ex-tile';

  function flashOnce(el, cls, ms) {
    if (!el || !el.isConnected || reducedMotion()) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    clearTimeout(el._v34Flash);
    el._v34Flash = setTimeout(() => el.classList.remove(cls), ms);
  }

  document.addEventListener("click", (e) => {
    safeCall(() => {
      const rep = e.target.closest(REPOST_ACT_SEL);
      if (rep) flashOnce(rep, "v34-repost-snap", 320);
      const sv = e.target.closest(SAVE_ACT_SEL);
      if (sv) {
        flashOnce(sv, "v34-save-snap", 360);
        spawnLikeMicroParticles(sv);
      }
      if (e.target.closest("button, a, input, textarea, [data-nolock]")) return;
      const card = e.target.closest(CARD_TAP_SEL);
      if (card) flashOnce(card, "v34-card-expand", 220);
    });
  }, { capture: true, passive: true });

  // Tactile press feedback (scale 0.975) on Video / Reel / post cards
  let pressedCard = null;
  const releaseCardPress = () => {
    if (pressedCard) { pressedCard.classList.remove("v34-press"); pressedCard = null; }
  };
  document.addEventListener("pointerdown", (e) => {
    safeCall(() => {
      if (reducedMotion() || e.target.closest("button, a, input, textarea, [data-nolock]")) return;
      const card = e.target.closest(CARD_TAP_SEL);
      if (!card) return;
      releaseCardPress();
      pressedCard = card;
      card.classList.add("v34-press");
    });
  }, { capture: true, passive: true });
  document.addEventListener("pointerup", releaseCardPress, { capture: true, passive: true });
  document.addEventListener("pointercancel", releaseCardPress, { capture: true, passive: true });
  window.addEventListener("blur", releaseCardPress);

  // =====================================================================
  // 7. Number Odometer on Live Counters (Likes, Reposts, Comments, Followers)
  // =====================================================================
  const COUNTER_SEL = "[data-unread-chat], [data-likes], [data-like] .n, [data-ccount], [data-rcount], [data-repost] .n, .v30-rep-btn .n, .p1-cprev-n, [data-followers-of], .v34-fc, [data-stat='followers'], #badge-msg, #badge-msg-m, #pill-badge, #notif-dot, #notif-dot-r, .unread, .v29-stats b, .stats b, .set-stat b, .p1-stats b, .v12-an-b b";
  const lastCounterByKey = new Map();

  function counterKey(el) {
    if (!el || !el.dataset) return "";
    if (el.dataset.unreadChat) return "unread:" + el.dataset.unreadChat;
    if (el.dataset.likes) return "likes:" + el.dataset.likes;
    const likeHost = el.closest && el.closest("[data-like]");
    if (likeHost && likeHost.dataset.like) return "like:" + likeHost.dataset.like;
    if (el.dataset.rcount) return "rcount:" + el.dataset.rcount;
    if (el.dataset.ccount) return "ccount:" + el.dataset.ccount;
    if (el.dataset.followersOf) return "foll:" + el.dataset.followersOf;
    if (el.dataset.stat) return "stat:" + el.dataset.stat;
    if (el.id) return "id:" + el.id;
    return "";
  }

  function parseCompact(str) {
    const s = String(str || "").trim();
    const m = s.match(/^([\d.]+)\s*([KM])?(\+)?$/i);
    if (!m) return NaN;
    const v = parseFloat(m[1]);
    const mult = m[2] ? (m[2].toUpperCase() === "M" ? 1e6 : 1e3) : 1;
    return v * mult;
  }

  function animateOdometer(el, nextText) {
    if (!el || !el.isConnected) return;
    const next = String(nextText == null ? "" : nextText).trim();
    const ck = counterKey(el);
    let prev = el._v34Val;
    if (prev === undefined && ck && lastCounterByKey.has(ck)) {
      prev = lastCounterByKey.get(ck);
    }
    if (prev === undefined) {
      el._v34Val = next;
      if (ck) lastCounterByKey.set(ck, next);
      return;
    }
    if (prev === next || !next || el.hidden || reducedMotion()) {
      el._v34Val = next;
      if (ck) lastCounterByKey.set(ck, next);
      return;
    }
    el._v34Val = next;
    if (ck) lastCounterByKey.set(ck, next);
    const pNum = parseCompact(prev), nNum = parseCompact(next);
    const dir = (!isNaN(pNum) && !isNaN(nNum) && nNum < pNum) ? "down" : "up";

    const maxLen = Math.max(prev.length, next.length);
    const pPad = prev.padStart(maxLen, " ");
    const nPad = next.padStart(maxLen, " ");
    const cols = [];
    for (let i = 0; i < maxLen; i++) {
      const oc = pPad[i], nc = nPad[i];
      if (nc === " " && oc !== " ") continue;
      if (oc === nc) {
        cols.push(`<span>${esc(nc)}</span>`);
      } else {
        cols.push(`<span class="v34-odo-col"><span class="v34-odo-old">${esc(oc === " " ? "" : oc)}</span><span class="v34-odo-new">${esc(nc)}</span></span>`);
      }
    }
    el.innerHTML = `<span class="v34-odo ${dir}">${cols.join("")}</span>`;
    clearTimeout(el._v34OdoT);
    el._v34OdoT = setTimeout(() => {
      if (el.isConnected && el.querySelector(".v34-odo")) {
        el.textContent = el._v34Val;
      }
    }, 240);
  }

  App.animateUnread = (el, previous) => {
    if (!el || previous == null || String(previous) === el.textContent.trim()) return;
    el._v34Val = String(previous);
    animateOdometer(el, el.textContent.trim());
  };
  function scanCounters(animate) {
    const r = (App.S && App.S.route) || (document.body && document.body.dataset.route) || "";
    if (r === "search") animate = false;
    $$(COUNTER_SEL).forEach((el) => safeCall(() => {
      if (el.querySelector(".v34-odo")) return;
      const txt = el.textContent.trim();
      const isLiveEngagement = el.matches("[data-likes], [data-like] .n, [data-ccount], [data-rcount], [data-followers-of], .v34-fc, [data-stat='followers']");
      if (animate && (isLiveEngagement || !isTypingActive())) animateOdometer(el, txt);
      else if (el._v34Val === undefined) {
        el._v34Val = txt;
        const ck = counterKey(el);
        if (ck && !lastCounterByKey.has(ck)) lastCounterByKey.set(ck, txt);
      }
    }));
  }

  function wrapCounterAction(actionName, getSelector) {
    const orig = App.actions && App.actions[actionName];
    if (!orig || orig._v34Odo) return;
    const wrapped = function (el) {
      const sel = getSelector(el);
      const targets = sel ? $$(sel) : [];
      targets.forEach((n) => {
        if (n._v34Val === undefined && !n.querySelector(".v34-odo")) n._v34Val = n.textContent.trim();
      });
      const res = orig.apply(this, arguments);
      requestAnimationFrame(() => {
        (sel ? $$(sel) : []).forEach((n) => {
          if (!n.querySelector(".v34-odo")) animateOdometer(n, n.textContent.trim());
        });
      });
      return res;
    };
    wrapped._v34Odo = true;
    App.actions[actionName] = wrapped;
  }

  wrapCounterAction("reel-repost", (el) => el && el.dataset && el.dataset.id ? `[data-rcount="${CSS.escape(String(el.dataset.id))}"]` : "");
  if (App.actions && App.actions.follow && !App.actions.follow._v34Odo) {
    const origFollow = App.actions.follow;
    const wrappedFollow = function (el) {
      const user = el && el.dataset && el.dataset.user;
      const wasFollowing = el && el.dataset && el.dataset.following === "1";
      const fSel = user ? `[data-followers-of="${CSS.escape(user)}"]` : "";
      if (fSel) {
        $$(fSel).forEach((n) => {
          if (n._v34Val === undefined && !n.querySelector(".v34-odo")) n._v34Val = n.textContent.trim();
        });
      }
      const res = origFollow.apply(this, arguments);
      if (fSel) {
        const prof = user && App.cacheGet && App.cacheGet("profile:" + user);
        if (prof && typeof prof.followers === "number") {
          prof.followers = Math.max(0, prof.followers + (wasFollowing ? -1 : 1));
          const nextTxt = App.num ? App.num(prof.followers) : String(prof.followers);
          $$(fSel).forEach((n) => {
            n.textContent = nextTxt;
            animateOdometer(n, nextTxt);
          });
        } else {
          $$(fSel).forEach((n) => {
            const cur = parseInt((n._v34Val || n.textContent || "").replace(/[^\d]/g, ""), 10);
            if (!isNaN(cur) && !/\.|[KM]/i.test(n.textContent)) {
              const nextTxt = String(Math.max(0, cur + (wasFollowing ? -1 : 1)));
              n.textContent = nextTxt;
              animateOdometer(n, nextTxt);
            }
          });
        }
      }
      return res;
    };
    wrappedFollow._v34Odo = true;
    App.actions.follow = wrappedFollow;
  }

  if (App.paintLike) {
    const origPaintLike = App.paintLike;
    App.paintLike = function (p) {
      let targets = [];
      try {
        if (p && p.id) {
          const eid = CSS.escape(String(p.id));
          targets = $$(`[data-likes="${eid}"], [data-like="${eid}"] .n`);
          targets.forEach((el) => {
            if (el._v34Val === undefined && !el.querySelector(".v34-odo")) {
              el._v34Val = el.textContent.trim();
            }
          });
        }
      } catch (e) {}
      const r = origPaintLike.apply(this, arguments);
      try {
        targets.forEach((el) => {
          animateOdometer(el, el.textContent.trim());
        });
      } catch (e) {}
      return r;
    };
  }
  if (App.updateBadge) {
    const origBadge = App.updateBadge;
    App.updateBadge = function () {
      const sels = ["#badge-msg", "#badge-msg-m", "#pill-badge"];
      try {
        sels.forEach((sel) => {
          const el = $(sel);
          if (el && el._v34Val === undefined && !el.querySelector(".v34-odo")) el._v34Val = el.textContent.trim();
        });
      } catch (e) {}
      const r = origBadge.apply(this, arguments);
      try {
        sels.forEach((sel) => {
          const el = $(sel);
          if (el) animateOdometer(el, el.textContent.trim());
        });
      } catch (e) {}
      return r;
    };
  }

  // =====================================================================
  // 8. Button-to-Progress, SVG Checkmark Draw, Micro-Confetti, Blur Swaps & Dissolve
  // =====================================================================
  const CHECK_SVG = '<span class="v34-chk-wrap"><svg class="v34-chk-svg" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';
  const INLINE_CHECK_SVG = '<svg class="v34-chk-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  function isActionMorphBtn(btn) {
    if (!btn || !btn.matches || !btn.isConnected) return false;
    if (btn.classList.contains("v34-no-morph")) return false;
    return btn.matches('.btn.primary, button[type="submit"], .v32-cta, .v31-lk-btn, [data-lk-act="equip"], [data-action="download-post"], .v32-dlb, .v25-primary');
  }

  function spawnMicroConfetti(pt) {
    if (reducedMotion() || !document.body) return;
    const vw = window.innerWidth || 360;
    const x0 = pt && typeof pt.x === "number" ? pt.x : vw / 2;
    const y0 = pt && typeof pt.y === "number" ? pt.y : 64;
    const layer = document.createElement("div");
    layer.className = "v34-confetti-layer";
    const colors = ["#19B9E6", "#88C2CF", "#F23094", "#22C55E", "#FFFFFF"];
    const count = 14;
    let html = "";
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() * 0.35 - 0.17);
      const dist = 34 + Math.random() * 44;
      const cx = Math.round(Math.cos(ang) * dist);
      const cy = Math.round(Math.sin(ang) * dist - 14);
      const cr = Math.round((Math.random() - 0.5) * 320);
      const col = colors[i % colors.length];
      html += `<i class="v34-confetti-pt" style="left:${Math.round(x0)}px;top:${Math.round(y0)}px;background:${col};--cx:${cx}px;--cy:${cy}px;--cr:${cr}deg"></i>`;
    }
    layer.innerHTML = html;
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 660);
  }

  function celebrateSuccess(opts) {
    const o = opts || {};
    if (reducedMotion()) return;
    if (o.confetti) {
      const pt = o.pt || (o.anchorEl && o.anchorEl.isConnected ? pointFrom(o.anchorEl) : { x: (window.innerWidth || 360) / 2, y: 68 });
      spawnMicroConfetti(pt);
    }
    if (o.label && document.body) {
      $$(".v34-success-pill").forEach((n) => n.remove());
      const pill = document.createElement("div");
      pill.className = "v34-success-pill";
      pill.innerHTML = `<span class="v34-peak-badge">${INLINE_CHECK_SVG}</span><span>${esc(o.label)}</span>`;
      document.body.appendChild(pill);
      setTimeout(() => {
        if (!pill.isConnected) return;
        pill.style.transition = "opacity 160ms ease-out, transform 160ms ease-out";
        pill.style.opacity = "0";
        pill.style.transform = "translate3d(-50%, -8px, 0) scale(0.95)";
        setTimeout(() => pill.remove(), 180);
      }, 1500);
    }
  }

  function startBtnProgress(btn) {
    if (!btn || !btn.isConnected || btn._v34Prog) return null;
    btn._v34Prog = true;
    const origHtml = btn.innerHTML;
    const rect = btn.getBoundingClientRect();
    const prevMinW = btn.style.minWidth;
    const prevH = btn.style.height;
    if (rect.width) btn.style.minWidth = Math.round(rect.width) + "px";
    if (rect.height) btn.style.height = Math.round(rect.height) + "px";

    btn.classList.add("v34-btn-prog");
    const track = document.createElement("span");
    track.className = "v34-prog-track";
    track.innerHTML = '<span class="v34-prog-rail"><i class="v34-prog-fill"></i></span>';
    btn.appendChild(track);
    const fill = $(".v34-prog-fill", track);

    let p = 0.18;
    if (fill) fill.style.setProperty("--v34-p", String(p));
    let trickleRaf = 0, trickleAlive = true, lastTick = performance.now();
    const tickTrickle = (now) => {
      if (!trickleAlive || !btn.isConnected || !btn._v34Prog) return;
      if (now - lastTick >= 180) {
        lastTick = now;
        p = Math.min(0.88, p + (0.9 - p) * 0.18);
        if (fill) fill.style.setProperty("--v34-p", p.toFixed(3));
      }
      trickleRaf = requestAnimationFrame(tickTrickle);
    };
    trickleRaf = requestAnimationFrame(tickTrickle);

    const stopTrickle = () => { trickleAlive = false; if (trickleRaf) { cancelAnimationFrame(trickleRaf); trickleRaf = 0; } };
    const restore = () => {
      stopTrickle();
      btn._v34Prog = false;
      if (!btn.isConnected) return;
      btn.classList.remove("v34-btn-prog", "v34-btn-done");
      btn.innerHTML = origHtml;
      btn.style.minWidth = prevMinW;
      btn.style.height = prevH;
    };

    return {
      setProgress(frac) {
        p = Math.max(0.05, Math.min(1, frac));
        if (fill) fill.style.setProperty("--v34-p", p.toFixed(3));
      },
      succeed() {
        stopTrickle();
        if (!btn.isConnected) { btn._v34Prog = false; return; }
        if (fill) fill.style.setProperty("--v34-p", "1");
        setTimeout(() => {
          if (!btn.isConnected) { btn._v34Prog = false; return; }
          btn.classList.remove("v34-btn-prog");
          btn.classList.add("v34-btn-done");
          track.remove();
          btn.insertAdjacentHTML("beforeend", CHECK_SVG);
          setTimeout(restore, 680);
        }, 120);
      },
      fail() {
        restore();
      },
    };
  }

  function isTypingActive() {
    const ae = document.activeElement;
    return !!(ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable));
  }

  function triggerErrShake(target) {
    if (!target || reducedMotion()) return;
    const host = (target.closest && target.closest(".auth-card .ig-auth-main, .auth-card, .modal, form, .v32-inp, .field, .composer, .wa-comp, .srch")) || target;
    host.classList.remove("v34-err-shake");
    void host.offsetWidth;
    host.classList.add("v34-err-shake");
    clearTimeout(host._v34ShT);
    host._v34ShT = setTimeout(() => host.classList.remove("v34-err-shake"), 320);
  }
  App.shakeError = triggerErrShake;

  // Exaggerated error shake when auth login / OTP / 2FA fails
  function hookAuthShake() {
    if (App.auth && typeof App.auth.render === "function" && !App.auth.render._v34Shake) {
      const origAuthRender = App.auth.render;
      App.auth.render = function (error) {
        const res = origAuthRender.apply(this, arguments);
        if (error) {
          requestAnimationFrame(() => {
            const card = $("#auth .ig-auth-main") || $("#auth .auth-card");
            if (card) triggerErrShake(card);
          });
        }
        return res;
      };
      App.auth.render._v34Shake = true;
    }
    if (typeof App.fail === "function" && !App.fail._v34Shake) {
      const origFail = App.fail;
      App.fail = function () {
        const res = origFail.apply(this, arguments);
        const target = $(".modal-back:not(.v34-closing) .modal") || $("#auth .ig-auth-main") || $("#auth .auth-card");
        if (target) triggerErrShake(target);
        return res;
      };
      App.fail._v34Shake = true;
    }
  }
  hookAuthShake();

  let activeBusyCtrl = null, activeBusyBtn = null;
  App.onUploadProgress = (frac, b) => {
    if (activeBusyCtrl && (!b || b === activeBusyBtn)) activeBusyCtrl.setProgress(frac);
  };

  if (typeof App.busy === "function" && !App.busy._v34) {
    const origBusy = App.busy;
    App.busy = async function (btn, fn) {
      if (!btn || !isActionMorphBtn(btn) || reducedMotion()) {
        return origBusy.apply(this, arguments);
      }
      const pt = pointFrom(btn);
      const form = btn.closest ? btn.closest("form") : null;
      const isPublish = !!(form && form.dataset && form.dataset.form === "create-studio");
      const ctrl = startBtnProgress(btn);
      activeBusyCtrl = ctrl;
      activeBusyBtn = btn;
      let ok = true;
      try {
        btn.disabled = true;
        return await fn();
      } catch (e) {
        ok = false;
        triggerErrShake(btn.closest("form, .modal") || btn);
        App.fail(e);
      } finally {
        if (activeBusyCtrl === ctrl) { activeBusyCtrl = null; activeBusyBtn = null; }
        btn.disabled = false;
        if (ctrl) {
          if (ok) {
            ctrl.succeed();
            if (isPublish) spawnMicroConfetti(pt);
          } else {
            ctrl.fail();
          }
        }
      }
    };
    App.busy._v34 = true;
  }

  // Blur crossfade swaps (180ms filter: blur(3px) + opacity) on Follow, Save, Mute, Play, Copy, Equip
  const SWAP_TEXT_SEL = '[data-action="follow"], [data-action="story-follow"], .pill-follow, .p1-follow, [data-action="save-post"], [data-save], [data-p="play"], [data-p="mute"], [data-p="unmute"], .p1-unmute, [data-action="reel-mute"], [data-r="mute"], [data-r="mini-mute"], .reel-mute, .r-mute, .loka-ch-bell, [data-action="loka-mute"], [data-action="v25-mute"], [data-action="rec-toggle"], .ap-btn, [data-trk="play"], [data-action="play-clip"], [data-k="copy"], [data-a="copy"], [data-action="copy"], [data-action="copy-link"], [data-copy], .v25-copy-btn, [data-action="copy-key"], [data-action="v18-copy"], [data-lk-act="equip"], .v31-lk-btn, [data-action="v27-equip"], [data-equip]';

  function blurSwapEl(el) {
    if (!el || !el.isConnected || reducedMotion()) return;
    const target = el.matches(".v34-text-swap, .v34-ic-swap") ? el : el;
    target.classList.remove("v34-text-swap");
    void target.offsetWidth;
    target.classList.add("v34-text-swap");
    clearTimeout(target._v34SwT);
    target._v34SwT = setTimeout(() => target.classList.remove("v34-text-swap"), 200);
  }

  function swapSigOf(el) {
    if (!el) return "";
    const d = el.dataset || {};
    return [
      (el.textContent || "").trim().slice(0, 32),
      d.following || "",
      el.classList.contains("liked") ? "1" : "0",
      el.classList.contains("on") ? "1" : "0",
      el.classList.contains("muted") ? "1" : "0",
      el.classList.contains("muted-on") ? "1" : "0",
      el.getAttribute("aria-label") || "",
      el.getAttribute("aria-pressed") || "",
    ].join("|");
  }

  function scanSwapStates(forceTrigger) {
    $$(SWAP_TEXT_SEL).forEach((el) => safeCall(() => {
      const sig = swapSigOf(el);
      if (el._v34SwapSig === undefined) {
        el._v34SwapSig = sig;
        return;
      }
      if (el._v34SwapSig !== sig || forceTrigger) {
        el._v34SwapSig = sig;
        blurSwapEl(el);
      }
    }));
  }

  document.addEventListener("click", (e) => {
    safeCall(() => {
      const swapBtn = e.target.closest(SWAP_TEXT_SEL);
      if (swapBtn) {
        if (swapBtn._v34SwapSig === undefined) swapBtn._v34SwapSig = swapSigOf(swapBtn);
        requestAnimationFrame(() => {
          const nextSig = swapSigOf(swapBtn);
          if (swapBtn.matches('[data-p="play"], [data-p="mute"], [data-p="unmute"], .p1-unmute, [data-action="reel-mute"], [data-r="mute"], [data-r="mini-mute"], .reel-mute, .r-mute, [data-action="rec-toggle"], [data-k="copy"], [data-a="copy"], [data-action="copy"], [data-action="copy-link"], [data-copy], .v25-copy-btn, .ap-btn, [data-trk="play"], [data-action="play-clip"], [data-action="save-post"], [data-save]') || nextSig !== swapBtn._v34SwapSig) {
            swapBtn._v34SwapSig = nextSig;
            blurSwapEl(swapBtn);
          }
        });
      }
      const clrBtn = e.target.closest("[data-srch-clear], [data-clear], .v32-clr, [data-v32-clr], .srch-clear, .v29-clr");
      if (clrBtn) {
        const host = clrBtn.closest(".wa-srch-pill, .srch, .search-bar, .v32-srch, .v32-search, .v29-hbar, .v18-pfp-search, .chat-search, .field");
        const inp = host && $("input", host);
        if (inp && (inp._v34PrevVal || inp.value)) {
          spawnClearDissolve(inp, inp.value || inp._v34PrevVal);
        }
      }
    });
  }, { capture: true, passive: true });

  function spawnClearDissolve(inp, text) {
    if (!inp || !text || reducedMotion() || !document.body) return;
    const r = inp.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const cs = getComputedStyle(inp);
    const pl = parseFloat(cs.paddingLeft) || 0;
    const pr = parseFloat(cs.paddingRight) || 0;
    const ghost = document.createElement("div");
    ghost.className = "v34-clear-ghost";
    ghost.textContent = text;
    ghost.style.left = Math.round(r.left + pl) + "px";
    ghost.style.top = Math.round(r.top) + "px";
    ghost.style.width = Math.max(24, Math.round(r.width - pl - pr - 24)) + "px";
    ghost.style.height = Math.round(r.height) + "px";
    ghost.style.lineHeight = Math.round(r.height) + "px";
    ghost.style.fontSize = cs.fontSize || "15px";
    ghost.style.fontFamily = cs.fontFamily || "inherit";
    document.body.appendChild(ghost);
    setTimeout(() => ghost.remove(), 200);
  }

  document.addEventListener("invalid", (e) => {
    safeCall(() => triggerErrShake(e.target));
  }, true);

  document.addEventListener("submit", (e) => {
    safeCall(() => {
      const f = e.target;
      if (f && typeof f.checkValidity === "function" && !f.checkValidity()) {
        const bad = f.querySelector(":invalid");
        if (bad) triggerErrShake(bad);
      }
    });
  }, true);

  document.addEventListener("keydown", (e) => {
    const inp = e.target;
    if (inp && inp.tagName === "INPUT") {
      inp._v34LastKey = e.key;
      inp._v34LastKeyAt = performance.now();
    }
  }, { capture: true, passive: true });

  document.addEventListener("search", (e) => {
    safeCall(() => {
      const inp = e.target;
      if (!inp || inp.tagName !== "INPUT") return;
      if (!inp.value && inp._v34PrevVal) {
        spawnClearDissolve(inp, inp._v34PrevVal);
        inp._v34PrevVal = "";
      }
    });
  }, { passive: true });

  document.addEventListener("input", (e) => {
    safeCall(() => {
      const inp = e.target;
      if (!inp || (inp.tagName !== "INPUT" && inp.tagName !== "TEXTAREA")) return;
      const prevVal = inp._v34PrevVal || "";
      if (inp.type === "search" && prevVal.length >= 1 && inp.value === "") {
        const recentBackspace = (inp._v34LastKey === "Backspace" || inp._v34LastKey === "Delete" || inp._v34LastKey === "x" || inp._v34LastKey === "X")
          && (performance.now() - (inp._v34LastKeyAt || 0) < 120);
        if (!recentBackspace) spawnClearDissolve(inp, prevVal);
      }
      inp._v34PrevVal = inp.value;

      const hasVal = !!inp.value.trim();
      const wrap = inp.closest(".composer, .wa-comp, .wa-row");
      if (wrap && wrap._v34Has !== undefined && wrap._v34Has !== hasVal) {
        const micOrSend = $(".wa-mic-btn, [data-action='rec-toggle'], .wa-send-btn, button[type='submit']", wrap);
        if (micOrSend) blurSwapEl(micOrSend);
      }
      if (wrap) wrap._v34Has = hasVal;

      const srch = inp.closest(".srch, .search-bar, .v32-srch, .v29-hbar");
      if (srch) {
        const clr = $(".v32-clr, [data-v32-clr], [data-clear], .srch-clear, .v29-clr", srch);
        if (clr) clr.classList.toggle("v34-has-q", hasVal);
      }
    });
  }, { passive: true });

  if (App.actions["download-post"] && !App.actions["download-post"]._v34) {
    const origDl = App.actions["download-post"];
    const wrappedDl = async function (el) {
      const canMorph = el && el.isConnected && !reducedMotion() && (el.matches(".v32-dlb, .chip-btn, .btn"));
      const ctrl = canMorph ? startBtnProgress(el) : null;
      try {
        const res = await origDl.apply(this, arguments);
        if (ctrl) ctrl.succeed();
        return res;
      } catch (e) {
        if (ctrl) ctrl.fail();
        throw e;
      }
    };
    wrappedDl._v34 = true;
    App.actions["download-post"] = wrappedDl;
  }

  // =====================================================================
  // 9. Blurred Skeleton-to-Content Reveal (200ms ease-out blur(4px) -> 0)
  // =====================================================================
  const MEDIA_IMG_SEL = ".thumb img, .p1-media img, .p1-reel img, .x-reel img, .v32-th img, .v32-gi img, .gtile img, .ex-tile img, .c-img, .v18-card .th img, .v18-row .th img, .v30-hc .th img, .v30-hr .th img, .v18-folder .th img, .v32-cover img, .v18-id .avatar img, .v18-me .avatar img";

  function wireMediaImages(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const imgs = scope.matches && scope.matches(MEDIA_IMG_SEL) ? [scope] : $$(MEDIA_IMG_SEL, scope);
    imgs.forEach((img) => {
      if (img._v34Img) return;
      img._v34Img = true;
      const frame = img.parentElement;
      if (img.complete && img.naturalWidth > 0) {
        img.classList.add("v34-img-ready");
        if (frame) frame.classList.remove("v34-img-shimmer");
        return;
      }
      img.classList.add("v34-img-loading");
      if (frame) frame.classList.add("v34-img-shimmer");
      const done = () => {
        if (!img.isConnected) return;
        img.classList.remove("v34-img-loading");
        img.classList.add("v34-img-ready", "v34-img-reveal");
        if (frame) frame.classList.remove("v34-img-shimmer");
        setTimeout(() => img.classList.remove("v34-img-reveal"), 220);
      };
      img.addEventListener("load", done, { once: true });
      img.addEventListener("error", done, { once: true });
      setTimeout(done, 2500);
    });
  }

  const SKEL_HOSTS = "#feed, #v18-lib, #v18-user, #v18-channel, #v17-list, #results, #notif-list, .cm-list";
  const hadSpinner = new WeakMap();
  function checkSkeletonHandoffs() {
    $$(SKEL_HOSTS).forEach((host) => {
      const spin = !!host.querySelector(".spinner, .v32-load");
      const prev = hadSpinner.get(host);
      if (prev && !spin && host.firstElementChild && !reducedMotion()) {
        host.firstElementChild.classList.add("v34-skel-fade");
      }
      hadSpinner.set(host, spin);
    });
  }

  // =====================================================================
  // 10. Universal Directional Page Follow-Through & Exact Scroll Preservation
  // =====================================================================
  const TOP_ORDER = { home: 0, reels: 1, search: 2, messages: 3, you: 4 };
  const DEPTH = { home: 0, reels: 0, search: 0, messages: 0, you: 0, watch: 1, channel: 1, u: 1, history: 1, settings: 1, "settings-classic": 1, lib: 1, premium: 1, saved: 1, post: 1, admin: 1 };
  const SCROLLER_SELS = ["#reels", "#chat-scroll", "#v17-list", "#msgs"];

  function findVisibleScroller(sel) {
    const all = $$(sel);
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (!el.closest("[hidden]") && el.offsetParent !== null) return el;
    }
    return all[0] || null;
  }

  function syncSubpageScrollLock(routeName) {
    const b = document.body;
    const r = routeName || (b && b.dataset && b.dataset.route) || "";
    const modalOpen = !!document.querySelector(".modal-back:not(.v34-closing), .drawer-back:not(.v34-closing), #loka-cam, .story-view");
    const isFs = b && (b.classList.contains("v31-fs-open") || b.classList.contains("in-chat"));
    if (document.documentElement) document.documentElement.classList.remove("v34-subpage-lock");
    if (b) {
      b.classList.remove("v34-subpage-lock");
      if (r !== "watch") b.classList.remove("v31-fs-open");
    }
    const targets = [
      ...(modalOpen || isFs ? [] : [document.documentElement, b]),
      $("#app"),
      $("#main"),
      $("#view"),
      ...$$(".v32-page, #v18-channel, #v18-hist, #v18-user, #v18-you, .v18-page"),
    ];
    targets.forEach((el) => {
      if (!el || !el.style) return;
      if (el.style.overflow === "hidden") el.style.overflow = "";
      if (el.style.overflowY === "hidden") el.style.overflowY = "";
      if (el.style.height === "100%" || el.style.height === "100dvh") el.style.height = "";
    });
  }

  const scrollMap = new Map();
  let lastRouteName = "";
  let lastHashKey = location.hash || "#/home";
  let isPopNav = false;
  let lastAnimatedHash = "";
  let userScrollSeq = 0;
  const bumpUserScroll = () => { userScrollSeq++; };
  window.addEventListener("wheel", bumpUserScroll, { passive: true });
  window.addEventListener("touchstart", bumpUserScroll, { passive: true });

  window.addEventListener("popstate", () => { isPopNav = true; setTimeout(() => { isPopNav = false; }, 240); }, { passive: true });

  function captureScroll(hashKey) {
    if (!hashKey) return;
    const scrollers = [];
    SCROLLER_SELS.forEach((sel) => {
      const el = findVisibleScroller(sel);
      if (el && el.scrollTop > 0) scrollers.push({ sel, top: el.scrollTop });
    });
    scrollMap.set(hashKey, { winY: window.scrollY || window.pageYOffset || 0, scrollers });
  }

  function restoreScroll(hashKey) {
    const snap = scrollMap.get(hashKey);
    if (!snap) return;
    const seqAtStart = userScrollSeq;
    const apply = () => {
      if (userScrollSeq !== seqAtStart) return;
      if (location.hash && location.hash !== hashKey && hashKey !== "#/home") return;
      window.scrollTo(0, snap.winY);
      snap.scrollers.forEach(({ sel, top }) => {
        const el = findVisibleScroller(sel);
        if (el) el.scrollTop = top;
      });
    };
    apply();
    requestAnimationFrame(apply);
    setTimeout(apply, 60);
  }

  // Keep current route's scroll position updated continuously
  let scrollSaveRaf = 0;
  document.addEventListener("scroll", () => {
    if (scrollSaveRaf) return;
    scrollSaveRaf = requestAnimationFrame(() => {
      scrollSaveRaf = 0;
      captureScroll(location.hash || "#/home");
    });
  }, { capture: true, passive: true });

  function navDirection(fromName, toName, fromHash, toHash) {
    const d0 = DEPTH[fromName] ?? 1;
    const d1 = DEPTH[toName] ?? 1;
    if (fromName && fromName !== toName) {
      if (d1 !== d0) return d1 > d0 ? "fwd" : "back";
      if (fromName in TOP_ORDER && toName in TOP_ORDER) {
        return TOP_ORDER[toName] >= TOP_ORDER[fromName] ? "fwd" : "back";
      }
      return isPopNav ? "back" : "fwd";
    }
    if (fromName === toName) {
      const seg0 = String(fromHash || "").replace(/^#\/?/, "").split("/").filter(Boolean).length;
      const seg1 = String(toHash || "").replace(/^#\/?/, "").split("/").filter(Boolean).length;
      if (seg1 !== seg0) return seg1 > seg0 ? "fwd" : "back";
    }
    return isPopNav ? "back" : "fwd";
  }

  function getFollowThroughTarget(pane, routeName) {
    if (!pane) return null;
    if (routeName === "settings" || routeName === "premium" || routeName === "lib") return $(".v32-page", pane) || pane;
    if (routeName === "you" || routeName === "channel" || routeName === "u" || routeName === "history") return $(".v18-page", pane) || pane;
    if (routeName === "reels") return $("#reels", pane) || pane;
    if (routeName === "messages") return $(".chat-wrap", pane) || pane;
    return pane.firstElementChild || pane;
  }

  function animatePaneDirection(el, dir) {
    if (!el || reducedMotion()) return;
    if (el.closest && el.closest(".modal, .sheet11, .drawer")) return;
    const cls = dir === "back" ? "v34-nav-back" : "v34-nav-fwd";
    el.classList.remove("v34-nav-fwd", "v34-nav-back");
    void el.offsetWidth;
    el.classList.add(cls);
    // Async pages must scroll from millisecond 0: strip the animation the instant it ends
    // (animationend + 190ms fallback) and hand the element back with a neutral transform.
    const clear = () => {
      clearTimeout(el._v34NavT);
      el.removeEventListener("animationend", clear);
      el.classList.remove("v34-nav-fwd", "v34-nav-back");
      el.style.transform = "";
      el.style.willChange = "";
    };
    el.removeEventListener("animationend", clear);
    el.addEventListener("animationend", clear, { once: true });
    clearTimeout(el._v34NavT);
    el._v34NavT = setTimeout(clear, 190);
  }

  if (typeof App.route === "function" && !App.route._v34) {
    const origRoute = App.route;
    App.route = async function () {
      const prevHash = lastHashKey;
      const prevName = lastRouteName || (App.S && App.S.route) || "";
      safeCall(() => captureScroll(prevHash));

      const nextHash = location.hash || "#/home";
      let nextName = "home", parsed = { name: "home", args: [] };
      try {
        parsed = App.parseHash ? App.parseHash() : { name: "home" };
        nextName = App.routes[parsed.name] ? parsed.name : "home";
      } catch (e) {}
      const dir = safeCall(() => navDirection(prevName, nextName, prevHash, nextHash)) || "fwd";
      isPopNav = false;

      // Run synchronous route switch + mount + cached first-paint BEFORE awaiting async network fetches
      const routePromise = origRoute.apply(this, arguments);

      safeCall(() => {
        syncSubpageScrollLock(nextName);
        if (nextHash !== lastAnimatedHash) {
          lastAnimatedHash = nextHash;
          const pane = $(`#view > [data-pane="${nextName}"]`);
          const target = getFollowThroughTarget(pane, nextName);
          animatePaneDirection(target, dir);
        }
        lastRouteName = nextName;
        lastHashKey = nextHash;
      });

      const r = await routePromise;

      try {
        syncSubpageScrollLock(nextName);
        const pane = $(`#view > [data-pane="${nextName}"]`);
        const isFreshDetail = nextName === "watch" || nextName === "u" || nextName === "post";
        if (!isFreshDetail && (DEPTH[nextName] === 0 && scrollMap.has(nextHash))) {
          restoreScroll(nextHash);
        }

        requestAnimationFrame(() => safeCall(() => {
          syncSubpageScrollLock(nextName);
          syncAllTabs();
          scanScrollMasks();
          wireMediaImages(pane || document);
          scanCounters(false);
          scanSwapStates(false);
          syncDialControls();
          scanDragLists();
        }));
      } catch (e) { /* never block route completion */ }
      return r;
    };
    App.route._v34 = true;
  }

  // =====================================================================
  // 11. Top Toast Stack (prepend newest to .v34-toast-stack -> :nth-child(1) on top)
  // =====================================================================
  const MAX_TOASTS = 3;
  const activeToasts = [];
  const WARN_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18.1A2 2 0 0 0 3.5 21h17a2 2 0 0 0 1.7-2.9L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>';
  const BELL_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>';

  function getToastStack(root) {
    let stack = $(".v34-toast-stack", root);
    if (!stack) {
      stack = document.createElement("div");
      stack.className = "v34-toast-stack";
      root.appendChild(stack);
    }
    return stack;
  }

  function layoutToastStack() {
    activeToasts.forEach((item, i) => {
      item.el.setAttribute("data-slot", String(Math.min(i, MAX_TOASTS - 1)));
    });
  }

  function dismissToast(item) {
    const idx = activeToasts.indexOf(item);
    if (idx < 0) return;
    activeToasts.splice(idx, 1);
    clearTimeout(item.timer);
    item.el.classList.add("v34-toast-exit");
    layoutToastStack();
    setTimeout(() => item.el.remove(), EXIT_MS);
  }

  function pushTopToast(opts) {
    const root = $("#toast-root");
    if (!root) return null;
    const stack = getToastStack(root);
    const msgText = String(opts.msg || "").trim();
    const isPeakWin = !opts.err && /^(Published|Shared to feed|Reel shared|Added to your story|Note shared|Profile updated|Profile picture updated|Channel updated|Sticker pack created|Collection created|Playlist created|Equipped!?$)/i.test(msgText);
    const isConfettiWin = !opts.err && /^(Published|Shared to feed|Reel shared|Added to your story|Profile updated|Profile picture updated|Channel updated|Sticker pack created)/i.test(msgText);
    const titleText = String(opts.title || (opts.err ? "Something went wrong" : "Aurora")).trim();

    const el = document.createElement("div");
    el.className = "v34-toast-item v34-toast-enter" + (opts.err ? " err" : "");
    el.setAttribute("role", opts.err ? "alert" : "status");

    const lead = opts.pfpUrl
      ? `<span class="v34-toast-th"><img src="${esc(opts.pfpUrl)}" alt=""></span>`
      : opts.thumbHtml
        ? `<span class="v34-toast-th ${opts.reel ? "reel" : ""}">${opts.thumbHtml}</span>`
        : opts.err
          ? `<span class="v34-toast-err-ic" aria-hidden="true">${WARN_SVG}</span>`
          : `<span class="v34-toast-dot${isPeakWin ? " v34-peak-badge" : ""}" aria-hidden="true">${isPeakWin ? INLINE_CHECK_SVG : BELL_SVG}</span>`;
    const act = opts.actionLabel ? `<button type="button" class="v34-toast-btn">${esc(opts.actionLabel)}</button>` : "";
    el.innerHTML = `${lead}<div class="v34-toast-msg"><strong class="v34-toast-title">${esc(titleText)}</strong><span class="v34-toast-body">${esc(msgText)}</span></div>${act}<span class="v34-toast-time">now</span>`;

    const item = { el, timer: 0 };
    if (activeToasts.length >= MAX_TOASTS) {
      dismissToast(activeToasts[activeToasts.length - 1]);
    }
    activeToasts.unshift(item);
    stack.prepend(el);
    layoutToastStack();
    void el.offsetWidth;
    requestAnimationFrame(() => el.classList.remove("v34-toast-enter"));

    if (isConfettiWin) {
      setTimeout(() => spawnMicroConfetti({ x: (window.innerWidth || 360) / 2, y: 44 }), 60);
    }

    const dur = opts.duration || (opts.err ? 5600 : opts.actionLabel ? 4400 : 2800);
    item.timer = setTimeout(() => dismissToast(item), dur);

    if (opts.onAction) {
      const btn = $(".v34-toast-btn", el);
      if (btn) btn.addEventListener("click", (e) => { e.stopPropagation(); dismissToast(item); opts.onAction(); });
    }
    el.addEventListener("click", () => {
      dismissToast(item);
      if (opts.onTap) opts.onTap();
    });

    // Swipe-up or swipe-right to dismiss
    let sy = 0, sx = 0;
    el.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    el.addEventListener("touchend", (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (dy < -24 || Math.abs(dx) > 56) dismissToast(item);
    }, { passive: true });

    return item;
  }

  // v35.0: Crisp Web Audio API Water Droplet Sound (580Hz -> 1180Hz over 85ms) + Native Mobile Push
  let audioCtx = null;
  let lastDropletAt = 0;
  function getAudioCtx() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      try { audioCtx = new Ctx(); } catch (e) { return null; }
    }
    if (audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }
  const unlockAudio = () => {
    const ctx = getAudioCtx();
    if (ctx && ctx.state !== "suspended") {
      document.removeEventListener("pointerdown", unlockAudio, true);
      document.removeEventListener("keydown", unlockAudio, true);
    }
  };
  document.addEventListener("pointerdown", unlockAudio, { capture: true, passive: true });
  document.addEventListener("keydown", unlockAudio, { capture: true, passive: true });

  function isNotifMuted(kind) {
    try {
      const u = window.S && window.S.user;
      if (u && (u.presence_mode === "dnd" || u.presence_status === "dnd")) return true;
      if (u && u.id) {
        const raw = localStorage.getItem("loka_v32_prefs:" + u.id);
        if (raw) {
          const p = JSON.parse(raw);
          if (p && p.n_pause) return true;
          if (kind === "msg" && p && p.n_msg === false) return true;
          if (p && p.n_sleep) {
            const now = new Date(), cur = now.getHours() * 60 + now.getMinutes();
            const toMin = (s) => { const [a, b] = String(s).split(":"); return (+a || 0) * 60 + (+b || 0); };
            const from = toMin(p.t_from || "23:00"), to = toMin(p.t_to || "07:00");
            if (from > to ? (cur >= from || cur < to) : (cur >= from && cur < to)) return true;
          }
        }
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  function playDropletSound(force) {
    if (!force && isNotifMuted()) return;
    const nowMs = Date.now();
    if (!force && nowMs - lastDropletAt < 220) return;
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      lastDropletAt = nowMs;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(580, t);
      osc.frequency.exponentialRampToValueAtTime(1180, t + 0.085);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.125);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    } catch (e) { /* audio context blocked or unavailable */ }
  }
  App.playDropletSound = playDropletSound;

  // v35.1: soft, short send-confirmation tick (distinct from the receive droplet), gated by mute.
  let lastSendAt = 0;
  function playSendSound(force) {
    if (!force && isNotifMuted()) return;
    const nowMs = Date.now();
    if (!force && nowMs - lastSendAt < 120) return;
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      lastSendAt = nowMs;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(760, t);
      osc.frequency.exponentialRampToValueAtTime(520, t + 0.06);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.06, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.1);
    } catch (e) { /* audio context blocked or unavailable */ }
  }
  App.playSendSound = playSendSound;

  App.requestNotifPermission = async () => {
    if (typeof Notification === "undefined" || !Notification.requestPermission) return "unsupported";
    if (Notification.permission !== "default") return Notification.permission;
    try { return await Notification.requestPermission(); }
    catch (e) { return Notification.permission || "default"; }
  };

  App.notifyPush = (opts) => {
    const o = opts || {};
    if (isNotifMuted(o.kind)) return;
    playDropletSound();
    const title = String(o.title || "Aurora").trim();
    const body = String(o.body || "").trim();
    const url = o.url || "#/notifications";
    pushTopToast({
      title,
      msg: body,
      pfpUrl: o.pfpUrl || "",
      actionLabel: o.actionLabel,
      onAction: o.onAction,
      onTap: o.onTap || o.onAction || (() => {
        if (url && typeof App.go === "function") App.go(url.replace(/^#/, ""));
      }),
    });
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      const nOpts = {
        body,
        icon: "assets/icon-192.png",
        badge: "assets/icon-192.png",
        tag: o.tag || "loka-notif",
        renotify: true,
        data: o.chatId
          ? { chatId: o.chatId, url: "/#/messages?chat=" + encodeURIComponent(o.chatId) }
          : { url },
      };
      if (navigator.serviceWorker && navigator.serviceWorker.ready) {
        navigator.serviceWorker.ready
          .then((reg) => reg && reg.showNotification && reg.showNotification(title, nOpts))
          .catch(() => {});
      } else {
        try { new Notification(title, nOpts); } catch (e) { /* ignore */ }
      }
    }
  };

  if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
    navigator.serviceWorker.addEventListener("message", (ev) => {
      const d = ev && ev.data;
      if (d && d.type === "loka-notif-open") {
        if (d.chatId && App.openChat) App.openChat(d.chatId);
        else if (d.url && typeof App.go === "function") {
          App.go(String(d.url).replace(/^\/?#/, ""));
        }
      }
    });
  }

  App.toast = (msg, type) => {
    pushTopToast({ msg, err: type === "err" });
  };
  App.onToast = App.toast;
  App.onPromptPremiumGif = () => App.promptPremiumGif();

  App.promptPremiumGif = () => {
    pushTopToast({
      msg: "Animated GIF avatars require Aurora Premium",
      actionLabel: "Get Premium",
      duration: 5500,
      onAction: () => {
        App.closeAllModals();
        App.closeDrawers();
        if (App.openPremium) App.openPremium();
        else App.go("/premium");
      },
    });
  };

  // Unify views.js's #v29-save-toast into the top toast stack so saved alerts stack cleanly
  function interceptLegacySaveToast() {
    const legacy = $("#v29-save-toast");
    if (!legacy || !legacy.classList.contains("on") || legacy._v34Seen) return;
    legacy._v34Seen = true;
    const th = $(".v29-st-th", legacy);
    const txt = $(".v29-st-txt", legacy);
    const btn = $(".v29-st-view", legacy);
    const msg = txt ? txt.textContent : "Saved";
    const thumbHtml = th ? th.innerHTML : "";
    const reel = !!(th && th.classList.contains("reel"));
    const onView = btn && btn.onclick;
    legacy.classList.remove("on");
    legacy.style.display = "none";
    pushTopToast({
      msg,
      thumbHtml,
      reel,
      actionLabel: btn ? btn.textContent : "View",
      onAction: () => { if (onView) onView({ stopPropagation() {} }); },
    });
    setTimeout(() => { if (legacy) legacy._v34Seen = false; }, 100);
  }

  // =====================================================================
  // 12. Dark/Light Mode Ink Wipe + Automatic Day Dial (06:30 - 18:30) + System
  // =====================================================================
  const VALID_THEME_MODES = ["auto", "system", "dark", "light"];
  const sysLightMq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;

  function getSystemTheme() {
    return (sysLightMq && sysLightMq.matches) ? "light" : "dark";
  }

  function getThemeMode() {
    try {
      const m = localStorage.getItem(THEME_KEY);
      return VALID_THEME_MODES.includes(m) ? m : "dark";
    } catch (e) { return "dark"; }
  }

  function resolveTheme(mode) {
    if (mode === "light" || mode === "dark") return mode;
    if (mode === "system") return getSystemTheme();
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    return (mins >= 390 && mins < 1110) ? "light" : "dark"; // 06:30 to 18:30
  }

  function applyResolvedTheme(theme) {
    const html = document.documentElement;
    html.dataset.theme = theme;
    const tc = $('meta[name="theme-color"]');
    if (tc) tc.setAttribute("content", theme === "light" ? "#F4F6FB" : "#000000");
    const cs = $('meta[name="color-scheme"]');
    if (cs) cs.setAttribute("content", theme);
  }

  function arcDialGeometry(mode, resolved) {
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const isDayWindow = mins >= 390 && mins < 1110;
    let p = 0.5;
    if (mode === "auto") {
      p = isDayWindow ? (mins - 390) / 720 : ((mins >= 1110 ? mins - 1110 : mins + 330) / 720);
      p = Math.max(0.04, Math.min(0.96, p));
    }
    const theta = Math.PI * (1 - p);
    const r = 42;
    const cx = 60 + r * Math.cos(theta);
    const cy = 52 - r * Math.sin(theta);
    const arcLen = Math.PI * r; // ~131.95
    const dashOffset = arcLen * (1 - p);
    const startLbl = (mode === "auto" && !isDayWindow) ? "18:30" : "06:30";
    const endLbl = (mode === "auto" && !isDayWindow) ? "06:30" : "18:30";
    const pill = mode === "auto"
      ? `${hh}:${mm} · ${isDayWindow ? "06:30–18:30 Day" : "18:30–06:30 Night"}`
      : mode === "system"
        ? `OS ${resolved === "light" ? "Light" : "Dark"}`
        : mode === "light" ? "Always Day" : "Always Night";
    return { cx, cy, arcLen, dashOffset, pill, startLbl, endLbl };
  }

  function themeSubtitle(mode, cur) {
    if (mode === "auto") return `Day Dial (${cur === "light" ? "Light" : "Dark"} · Auto 06:30–18:30)`;
    if (mode === "system") return `System Default (${cur === "light" ? "Light" : "Dark"})`;
    return mode === "light" ? "Light Mode" : "Dark Mode";
  }

  function hydrateDialSlots() {
    $$("[data-v34-dial-slot]").forEach((slot) => {
      const compact = slot.dataset.v34DialSlot === "compact";
      slot.outerHTML = dayDialHtml(compact);
    });
  }

  function syncDialControls() {
    hydrateDialSlots();
    const mode = getThemeMode();
    const cur = resolveTheme(mode);
    const geo = arcDialGeometry(mode, cur);
    const sub = themeSubtitle(mode, cur);
    $$("[data-v34-dial]").forEach((b) => {
      const on = b.dataset.v34Dial === mode;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    $$("[data-v34-theme-sub]").forEach((el) => { el.textContent = sub; });
    $$("[data-v34-arc-pill]").forEach((el) => { el.textContent = geo.pill; });
    $$("[data-v34-arc-start]").forEach((el) => { el.textContent = geo.startLbl; });
    $$("[data-v34-arc-end]").forEach((el) => { el.textContent = geo.endLbl; });
    $$("[data-v34-dial-card]").forEach((card) => {
      card.dataset.mode = mode;
      card.dataset.resolved = cur;
    });
    $$("[data-v34-arc-orb]").forEach((orb) => {
      orb.style.setProperty("--v34-orb-x", geo.cx.toFixed(1) + "px");
      orb.style.setProperty("--v34-orb-y", geo.cy.toFixed(1) + "px");
      orb.style.transform = `translate(${geo.cx.toFixed(1)}px, ${geo.cy.toFixed(1)}px)`;
    });
    $$("[data-v34-arc-prog]").forEach((prog) => {
      prog.style.strokeDasharray = geo.arcLen.toFixed(1);
      prog.style.strokeDashoffset = geo.dashOffset.toFixed(1);
    });
  }

  let activeViewTransition = null;
  let activeFallbackCleanup = null;
  let isWipingTheme = false;

  function applyThemeWithInkWipe(nextTheme, triggerEl, evt, onApplied, opts) {
    const o = opts || {};
    const theme = nextTheme === "light" ? "light" : "dark";
    const pt = (typeof o.x === "number" && typeof o.y === "number")
      ? { x: o.x, y: o.y }
      : pointFrom(triggerEl, evt);
    const x = Math.round(pt.x);
    const y = Math.round(pt.y);
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    const endRadius = Math.ceil(Math.hypot(Math.max(x, vw - x), Math.max(y, vh - y)));
    const vtDuration = (typeof o.duration === "number" && o.duration > 0) ? o.duration : 520;
    const fbDuration = (typeof o.duration === "number" && o.duration > 0) ? o.duration : 460;

    if (activeFallbackCleanup) {
      safeCall(() => activeFallbackCleanup(true));
      activeFallbackCleanup = null;
    }
    if (activeViewTransition) {
      try {
        if (typeof activeViewTransition.skipTransition === "function") activeViewTransition.skipTransition();
      } catch (e) { /* ignore */ }
      activeViewTransition = null;
    }
    document.documentElement.classList.remove("v34-theme-wiping");
    $$(".v34-ink-wipe").forEach((el) => el.remove());

    let committed = false;
    const commitTheme = () => {
      if (committed) return;
      committed = true;
      applyResolvedTheme(theme);
      if (typeof onApplied === "function") safeCall(onApplied);
    };

    if (reducedMotion() || document.hidden) {
      isWipingTheme = false;
      commitTheme();
      return;
    }

    const spawnFallbackOverlay = () => {
      if (!document.body) {
        isWipingTheme = false;
        commitTheme();
        return;
      }
      isWipingTheme = true;
      const veil = document.createElement("div");
      veil.className = "v34-ink-wipe";
      veil.setAttribute("aria-hidden", "true");
      veil.style.position = "fixed";
      veil.style.inset = "0";
      veil.style.zIndex = "99999";
      veil.style.pointerEvents = "none";
      veil.style.background = theme === "light" ? "#FFFFFF" : "#000000";
      veil.style.clipPath = `circle(0px at ${x}px ${y}px)`;
      veil.style.webkitClipPath = `circle(0px at ${x}px ${y}px)`;
      document.body.appendChild(veil);

      let done = false;
      let safetyTimer = 0;
      let expandAnim = null;
      let fadeAnim = null;

      const finish = (cancelled) => {
        if (done) return;
        done = true;
        clearTimeout(safetyTimer);
        if (activeFallbackCleanup === finish) activeFallbackCleanup = null;
        isWipingTheme = false;
        try { if (expandAnim && expandAnim.cancel) expandAnim.cancel(); } catch (e) { /* ignore */ }
        try { if (fadeAnim && fadeAnim.cancel) fadeAnim.cancel(); } catch (e) { /* ignore */ }
        if (!cancelled) commitTheme();
        if (veil.isConnected) veil.remove();
      };
      activeFallbackCleanup = finish;

      const flipAndFadeOut = () => {
        if (done) return;
        commitTheme();
        requestAnimationFrame(() => {
          if (done) return;
          if (typeof veil.animate === "function") {
            try {
              fadeAnim = veil.animate(
                [{ opacity: 1 }, { opacity: 0 }],
                { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
              );
              fadeAnim.onfinish = () => finish(false);
              return;
            } catch (e) { /* fall back to CSS fade */ }
          }
          veil.style.transition = "opacity 220ms cubic-bezier(0.22, 1, 0.36, 1)";
          veil.style.opacity = "0";
          setTimeout(() => finish(false), 240);
        });
      };

      if (typeof veil.animate === "function") {
        try {
          expandAnim = veil.animate(
            [
              { clipPath: `circle(0px at ${x}px ${y}px)` },
              { clipPath: `circle(${endRadius}px at ${x}px ${y}px)` },
            ],
            { duration: fbDuration, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
          );
          expandAnim.onfinish = flipAndFadeOut;
          safetyTimer = setTimeout(() => finish(false), fbDuration + 480);
          return;
        } catch (e) { /* fall back to CSS clip-path transition */ }
      }

      veil.style.transition = `clip-path ${fbDuration}ms cubic-bezier(0.22, 1, 0.36, 1), -webkit-clip-path ${fbDuration}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      void veil.offsetWidth;
      veil.style.clipPath = `circle(${endRadius}px at ${x}px ${y}px)`;
      veil.style.webkitClipPath = `circle(${endRadius}px at ${x}px ${y}px)`;
      setTimeout(flipAndFadeOut, fbDuration);
      safetyTimer = setTimeout(() => finish(false), fbDuration + 520);
    };

    if (typeof document.startViewTransition === "function" && typeof document.documentElement.animate === "function") {
      try {
        isWipingTheme = true;
        const vt = document.startViewTransition(() => {
          document.documentElement.classList.add("v34-theme-wiping");
          commitTheme();
        });
        activeViewTransition = vt;
        const clearWiping = () => {
          if (activeViewTransition === vt) activeViewTransition = null;
          isWipingTheme = false;
          document.documentElement.classList.remove("v34-theme-wiping");
        };
        if (vt && vt.ready && typeof vt.ready.then === "function") {
          vt.ready.then(() => {
            try {
              const clipAnim = document.documentElement.animate(
                { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`] },
                { duration: vtDuration, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" }
              );
              if (clipAnim && clipAnim.finished && typeof clipAnim.finished.then === "function") {
                clipAnim.finished.then(clearWiping, clearWiping);
              }
            } catch (er) {
              clearWiping();
            }
          }).catch(() => {
            clearWiping();
            if (!committed) spawnFallbackOverlay();
          });
          if (vt.finished && typeof vt.finished.then === "function") {
            vt.finished.then(clearWiping, clearWiping);
          }
          return;
        }
        clearWiping();
        commitTheme();
        return;
      } catch (e) {
        isWipingTheme = false;
        activeViewTransition = null;
        document.documentElement.classList.remove("v34-theme-wiping");
        if (committed) return;
      }
    }

    spawnFallbackOverlay();
  }

  function setThemeMode(mode, ev, btn) {
    if (!VALID_THEME_MODES.includes(mode)) return;
    try { localStorage.setItem(THEME_KEY, mode); } catch (e) { /* ignore */ }
    const prev = document.documentElement.dataset.theme || resolveTheme(getThemeMode());
    const next = resolveTheme(mode);
    if (next !== prev) {
      applyThemeWithInkWipe(next, btn, ev, syncDialControls);
    } else {
      applyResolvedTheme(next);
      syncDialControls();
    }
    scheduleNextDialTick();
  }

  function dayDialButtonsHtml(mode) {
    return `<div class="v34-dial" role="group" aria-label="Appearance Theme Mode">
      <button type="button" data-nolock class="${mode === "auto" ? "on" : ""}" data-v34-dial="auto" aria-pressed="${mode === "auto"}" aria-label="Day Dial (Auto 06:30–18:30 Light / 18:30–06:30 Dark)">Day Dial</button>
      <button type="button" data-nolock class="${mode === "system" ? "on" : ""}" data-v34-dial="system" aria-pressed="${mode === "system"}" aria-label="System Default">System</button>
      <button type="button" data-nolock class="${mode === "dark" ? "on" : ""}" data-v34-dial="dark" aria-pressed="${mode === "dark"}">Dark</button>
      <button type="button" data-nolock class="${mode === "light" ? "on" : ""}" data-v34-dial="light" aria-pressed="${mode === "light"}">Light</button>
    </div>`;
  }

  function dayDialArcHtml(mode, cur) {
    const geo = arcDialGeometry(mode, cur);
    return `<div class="v34-dial-arc-wrap">
      <svg class="v34-dial-arc" viewBox="0 0 120 66" aria-hidden="true">
        <defs>
          <linearGradient id="v34-arc-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#F59E0B"/>
            <stop offset="50%" stop-color="#38BDF8"/>
            <stop offset="100%" stop-color="#818CF8"/>
          </linearGradient>
        </defs>
        <g class="v34-arc-stars">
          <circle cx="24" cy="22" r="1"/><circle cx="36" cy="14" r="1.3"/><circle cx="86" cy="15" r="1.1"/><circle cx="98" cy="26" r="1"/>
        </g>
        <line x1="12" y1="52" x2="108" y2="52" class="v34-arc-horizon"/>
        <path d="M 18 52 A 42 42 0 0 1 102 52" class="v34-arc-track"/>
        <path d="M 18 52 A 42 42 0 0 1 102 52" class="v34-arc-prog" data-v34-arc-prog stroke-dasharray="${geo.arcLen.toFixed(1)}" stroke-dashoffset="${geo.dashOffset.toFixed(1)}"/>
        <text x="12" y="62" class="v34-arc-edge" data-v34-arc-start>${esc(geo.startLbl)}</text>
        <text x="86" y="62" class="v34-arc-edge" data-v34-arc-end>${esc(geo.endLbl)}</text>
        <g class="v34-arc-orb" data-v34-arc-orb style="transform: translate(${geo.cx.toFixed(1)}px, ${geo.cy.toFixed(1)}px); --v34-orb-x: ${geo.cx.toFixed(1)}px; --v34-orb-y: ${geo.cy.toFixed(1)}px;">
          <circle r="8.5" class="v34-arc-halo"/>
          <g class="v34-arc-sun">
            <circle r="4.6" fill="#FBBF24"/>
            <path d="M0-7.4V-6M0 6v1.4M-7.4 0H-6M6 0h1.4M-5.2-5.2l1 1M4.2 4.2l1 1M-5.2 5.2l1-1M4.2-4.2l1-1" stroke="#F59E0B" stroke-width="1.9" stroke-linecap="round"/>
          </g>
          <g class="v34-arc-moon">
            <path d="M-1.5-5.2a5.4 5.4 0 1 0 6.8 6.8 4.2 4.2 0 0 1-6.8-6.8z" fill="#E0E7FF"/>
          </g>
        </g>
      </svg>
    </div>`;
  }

  function dayDialHtml(compact) {
    const mode = getThemeMode();
    const cur = resolveTheme(mode);
    const sub = themeSubtitle(mode, cur);
    const geo = arcDialGeometry(mode, cur);
    if (compact) {
      return `<div class="set-row v34-dial-row">
        <span class="grow"><b>Day Dial</b><small data-v34-theme-sub>${esc(sub)}</small></span>
        ${dayDialButtonsHtml(mode)}
      </div>`;
    }
    return `<div class="v34-dial-card" data-v34-dial-card data-mode="${esc(mode)}" data-resolved="${esc(cur)}">
      <div class="v34-dial-top">
        <div class="v34-dial-meta">
          <b>Day Dial &amp; Theme</b>
          <small data-v34-theme-sub>${esc(sub)}</small>
        </div>
        <span class="v34-arc-pill" data-v34-arc-pill>${esc(geo.pill)}</span>
      </div>
      ${dayDialArcHtml(mode, cur)}
      ${dayDialButtonsHtml(mode)}
    </div>`;
  }

  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest && e.target.closest("[data-v34-dial]");
    if (!b) return;
    e.stopPropagation();
    setThemeMode(b.dataset.v34Dial, e, b);
  });

  // Also inject Day Dial into classic settings (v11/v12 #set-page) when rendered
  if (typeof App.paintSettings11 === "function") {
    const origSet11 = App.paintSettings11;
    App.paintSettings11 = function (box) {
      const r = origSet11.apply(this, arguments);
      if (box && !$(".v34-dial", box)) {
        const sec = document.createElement("div");
        sec.className = "s11-sec";
        sec.innerHTML = `<div class="set-sec">Appearance</div>${dayDialHtml(true)}`;
        const firstSec = $(".s11-sec", box);
        if (firstSec) firstSec.before(sec);
        else box.appendChild(sec);
        syncDialControls();
      }
      return r;
    };
  }

  function runSkyPourWipe(nextTheme) {
    const cur = document.documentElement.dataset.theme || resolveTheme(getThemeMode());
    const theme = (nextTheme === "light" || nextTheme === "dark")
      ? nextTheme
      : (cur === "light" ? "dark" : "light");
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    applyThemeWithInkWipe(theme, null, null, syncDialControls, {
      x: vw / 2,
      y: 0,
      duration: 900,
    });
  }

  // Initial theme application & exact boundary-scheduled Day Dial timer (zero polling interval)
  let dialTimer = 0;
  function syncAutoDial(useSkyPour) {
    const mode = getThemeMode();
    if (mode !== "auto" && mode !== "system") return;
    const next = resolveTheme(mode);
    if (next !== document.documentElement.dataset.theme) {
      if (useSkyPour && mode === "auto" && document.visibilityState === "visible") {
        runSkyPourWipe(next);
        return;
      }
      applyResolvedTheme(next);
    }
    syncDialControls();
  }
  function scheduleNextDialTick() {
    clearTimeout(dialTimer);
    if (getThemeMode() !== "auto") return;
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    const nextBoundaryMin = mins < 390 ? 390 : mins < 1110 ? 1110 : 1440 + 390;
    const ms = Math.max(250, ((nextBoundaryMin - mins) * 60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 50);
    dialTimer = setTimeout(() => { syncAutoDial(true); scheduleNextDialTick(); }, ms);
  }
  if (sysLightMq) {
    const onSysChange = () => { if (getThemeMode() === "system") syncAutoDial(false); };
    if (typeof sysLightMq.addEventListener === "function") sysLightMq.addEventListener("change", onSysChange);
    else if (typeof sysLightMq.addListener === "function") sysLightMq.addListener(onSysChange);
  }
  applyResolvedTheme(resolveTheme(getThemeMode()));
  scheduleNextDialTick();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { syncAutoDial(false); scheduleNextDialTick(); } });
  window.addEventListener("focus", () => { syncAutoDial(false); scheduleNextDialTick(); });

  // =====================================================================
  // 13. Shared Undo Toast, Delete Collapse, Forgiving Search, Empty States,
  //     Location Autocomplete, Drag-Lift Reorder & Swipe-Left Actions
  // =====================================================================
  App.toastUndo = (msg, onUndo, opts) => {
    const o = opts || {};
    let undone = false;
    const t = pushTopToast({
      msg,
      actionLabel: o.actionLabel || "Undo",
      duration: o.duration || 5000,
      onAction: () => {
        if (undone) return;
        undone = true;
        if (typeof onUndo === "function") onUndo();
      },
    });
    return {
      toast: t,
      dismiss: () => { if (t) dismissToast(t); },
      isUndone: () => undone,
    };
  };

  App.collapseAndRemove = (el, onDone) => {
    if (!el || !el.isConnected) { if (onDone) onDone(); return; }
    if (reducedMotion()) {
      el.remove();
      if (onDone) onDone();
      return;
    }
    const h = el.getBoundingClientRect().height;
    el.style.height = h + "px";
    el.style.boxSizing = "border-box";
    void el.offsetHeight;
    el.classList.add("v34-collapse");
    setTimeout(() => {
      if (el.isConnected) el.remove();
      if (onDone) onDone();
    }, 225);
  };

  // ---- Forgiving Search ----
  function normQuery(str) {
    return String(str == null ? "" : str)
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/^[@#]+/, "")
      .replace(/[^\p{L}\p{N}\s]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function editDistanceMax(a, b, maxDist) {
    const la = a.length, lb = b.length;
    if (Math.abs(la - lb) > maxDist) return maxDist + 1;
    if (a === b) return 0;
    let prev = new Array(lb + 1);
    let curr = new Array(lb + 1);
    for (let j = 0; j <= lb; j++) prev[j] = j;
    for (let i = 1; i <= la; i++) {
      curr[0] = i;
      let rowMin = curr[0];
      const ca = a.charCodeAt(i - 1);
      for (let j = 1; j <= lb; j++) {
        const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
        const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
        curr[j] = val;
        if (val < rowMin) rowMin = val;
      }
      if (rowMin > maxDist) return maxDist + 1;
      const tmp = prev; prev = curr; curr = tmp;
    }
    return prev[lb];
  }

  function fuzzyScore(haystack, query) {
    const q = normQuery(query);
    if (!q) return 1;
    const h = normQuery(haystack);
    if (!h) return 0;
    if (h === q) return 100;
    if (h.includes(q)) return 80;
    const qCompact = q.replace(/\s+/g, "");
    const hCompact = h.replace(/\s+/g, "");
    if (qCompact.length >= 2 && hCompact.includes(qCompact)) return 72;

    const qTokens = q.split(" ").filter(Boolean);
    const hWords = h.split(" ").filter(Boolean);
    if (!qTokens.length || !hWords.length) return 0;

    let total = 0;
    for (let i = 0; i < qTokens.length; i++) {
      const qt = qTokens[i];
      let best = 0;
      for (let j = 0; j < hWords.length; j++) {
        const hw = hWords[j];
        if (hw === qt) { best = 30; break; }
        if (hw.startsWith(qt)) { best = Math.max(best, 24); continue; }
        if (hw.includes(qt)) { best = Math.max(best, 18); continue; }
        if (qt.length >= 4) {
          const maxD = qt.length >= 7 ? 2 : 1;
          const d = editDistanceMax(qt, hw.slice(0, Math.min(hw.length, qt.length + maxD)), maxD);
          if (d <= maxD) best = Math.max(best, 14 - d * 3);
        }
      }
      if (!best) return 0;
      total += best;
    }
    return total;
  }

  App.normQuery = normQuery;
  App.fuzzyScore = fuzzyScore;
  App.fuzzyMatch = (haystack, query) => fuzzyScore(haystack, query) > 0;

  // ---- Empty States That Teach ----
  const EMPTY_ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z"/>',
    sticker: '<path d="M15 3H6a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h6l9-9V6a3 3 0 0 0-3-3z"/><path d="M15 21v-6a3 3 0 0 1 3-3h3"/>',
    gif: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 10H8.5a1.5 1.5 0 0 0 0 4H10v-1.5H9M13 10v4M15.5 14v-4H18"/>',
    history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a7 7 0 0 1 4 5.5"/>',
    heart: '<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>',
    play: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M10 9l5 3-5 3z"/>',
    bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  };

  App.emptyTeach = (opts) => {
    const o = opts || {};
    const icPath = EMPTY_ICONS[o.icon] || EMPTY_ICONS.search;
    const chips = Array.isArray(o.chips) ? o.chips.filter(Boolean) : [];
    const targetAttr = o.target ? ` data-v34-target="${esc(o.target)}"` : "";
    const chipsHtml = chips.length
      ? `<div class="v34-empty-chips">${chips.map((c) => `<button type="button" class="v34-try-chip" data-v34-try-q="${esc(c)}"${targetAttr}>${esc(c)}</button>`).join("")}</div>`
      : "";
    const ctaHtml = o.ctaLabel
      ? `<button type="button" class="btn primary sm" ${o.ctaAction ? `data-action="${esc(o.ctaAction)}"` : ""} ${o.ctaTo ? `data-to="${esc(o.ctaTo)}"` : ""}>${esc(o.ctaLabel)}</button>`
      : "";
    return `<div class="v34-empty-teach">
      <span class="v34-empty-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icPath}</svg></span>
      <b>${esc(o.title || "Nothing here yet")}</b>
      ${o.text ? `<p>${esc(o.text)}</p>` : ""}
      ${chipsHtml}${ctaHtml}
    </div>`;
  };

  document.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-v34-try-q]");
    if (!chip) return;
    const q = chip.dataset.v34TryQ || "";
    const targetSel = chip.dataset.v34Target;
    const scope = chip.closest(".modal, .drawer, .wa-stk-search, .pane, .v32-page, #view") || document;
    const inp = (targetSel && ($(targetSel, scope) || $(targetSel)))
      || scope.querySelector('input[type="search"], input[data-v32-q], input[data-v32-ps], .v29-hq, #chat-q, #q, #pk-q, #wa-srch-q, [data-pfp-q]');
    if (!inp) return;
    inp.value = q;
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    inp.focus();
  });

  // ---- Location / Address Autocomplete ----
  const LOC_PLACES = [
    "Mumbai, Maharashtra, India", "New Delhi, Delhi, India", "Bengaluru, Karnataka, India",
    "Hyderabad, Telangana, India", "Chennai, Tamil Nadu, India", "Pune, Maharashtra, India",
    "Kolkata, West Bengal, India", "Ahmedabad, Gujarat, India", "Jaipur, Rajasthan, India",
    "Chandigarh, India", "Kochi, Kerala, India", "Goa, India",
    "New York, NY, USA", "Los Angeles, CA, USA", "San Francisco, CA, USA",
    "Seattle, WA, USA", "Austin, TX, USA", "Chicago, IL, USA", "Boston, MA, USA",
    "London, United Kingdom", "Manchester, United Kingdom", "Toronto, ON, Canada",
    "Vancouver, BC, Canada", "Sydney, NSW, Australia", "Melbourne, VIC, Australia",
    "Singapore", "Dubai, UAE", "Tokyo, Japan", "Seoul, South Korea",
    "Berlin, Germany", "Paris, France", "Amsterdam, Netherlands", "Dublin, Ireland",
  ];
  const PIN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>';

  App.wireLocationInput = (inp) => {
    if (!inp || inp._v34Loc) return;
    inp._v34Loc = true;
    let wrap = inp.closest(".v34-loc-wrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "v34-loc-wrap";
      inp.parentNode.insertBefore(wrap, inp);
      wrap.appendChild(inp);
    }
    const menu = document.createElement("div");
    menu.className = "v34-loc-menu";
    menu.hidden = true;
    wrap.appendChild(menu);

    let seq = 0;
    const renderOpts = (items) => {
      if (!items.length) { menu.hidden = true; menu.innerHTML = ""; return; }
      menu.innerHTML = items.slice(0, 6).map((label) =>
        `<button type="button" class="v34-loc-opt" data-loc-val="${esc(label)}">${PIN_SVG}<span>${esc(label)}</span></button>`
      ).join("");
      menu.hidden = false;
    };

    const runLookup = async () => {
      const q = inp.value.trim();
      if (q.length < 2) { menu.hidden = true; return; }
      const local = LOC_PLACES
        .map((p) => ({ p, s: fuzzyScore(p, q) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.p);
      renderOpts(local);
      if (q.length < 3 || typeof fetch !== "function") return;
      const my = ++seq;
      if (inp._locAc) { try { inp._locAc.abort(); } catch (_) {} }
      inp._locAc = new AbortController();
      const sig = inp._locAc.signal;
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`, { headers: { Accept: "application/json" }, signal: sig });
        if (!res.ok || my !== seq || sig.aborted || document.activeElement !== inp) return;
        const rows = await res.json();
        if (!Array.isArray(rows) || my !== seq || sig.aborted || document.activeElement !== inp) return;
        const remote = rows.map((r) => String(r.display_name || "").split(",").slice(0, 3).map((s) => s.trim()).filter(Boolean).join(", ")).filter(Boolean);
        const merged = Array.from(new Set(local.concat(remote)));
        renderOpts(merged);
      } catch (e) { /* offline, aborted, or blocked: local fuzzy matches already shown */ }
    };

    const debRun = App.debounce ? App.debounce(runLookup, 300) : runLookup;
    inp.addEventListener("input", debRun);
    inp.addEventListener("focus", () => { if (inp.value.trim().length >= 2) runLookup(); });
    menu.addEventListener("pointerdown", (e) => {
      const opt = e.target.closest("[data-loc-val]");
      if (!opt) return;
      e.preventDefault();
      inp.value = opt.dataset.locVal;
      menu.hidden = true;
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      inp.dispatchEvent(new Event("change", { bubbles: true }));
    });
    inp.addEventListener("blur", () => setTimeout(() => { menu.hidden = true; }, 160));
  };

  // ---- Drag-Lift Reordering ([data-drag-handle] instant OR 180ms short-hold on row / thumbnail front) ----
  function wireDragList(listEl, onReorder) {
    if (!listEl || listEl._v34Drag) return;
    listEl._v34Drag = true;
    listEl.dataset.v34Wired = "1";

    const HOLD_MS = 180;
    const MOVE_SLOP = 8;
    const hasTouch = "ontouchstart" in window || (navigator && navigator.maxTouchPoints > 0);
    const prevRows = () => Array.from(listEl.children).filter((c) => !c.classList.contains("v34-collapse"));

    let sess = null;

    function flipAnimateSibling(sib, deltaY) {
      if (!sib || !deltaY || reducedMotion()) return;
      sib.style.transition = "none";
      sib.style.transform = `translate3d(0, ${deltaY.toFixed(1)}px, 0)`;
      void sib.offsetHeight;
      sib.style.transition = "";
      sib.style.transform = "";
    }

    function applyRowVisualOffset(clientY) {
      if (!sess || !sess.active) return;
      const scrollNow = sess.scroller ? sess.scroller.scrollTop : (window.scrollY || 0);
      const dy = (clientY - sess.startY) + (scrollNow - sess.startScroll) - (sess.row.offsetTop - sess.anchorTop);
      sess.row.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0) scale(1.025)`;
    }

    function swapAtY(clientY) {
      if (!sess || !sess.active) return;
      const rows = prevRows();
      const idx = rows.indexOf(sess.row);
      if (idx < 0) return;

      if (idx > 0) {
        const prev = rows[idx - 1];
        const pr = prev.getBoundingClientRect();
        if (clientY < pr.top + pr.height * 0.5) {
          const prevOldTop = prev.offsetTop;
          listEl.insertBefore(sess.row, prev);
          const prevDelta = prevOldTop - prev.offsetTop;
          flipAnimateSibling(prev, prevDelta);
          sess.changed = true;
        }
      }
      const rows2 = prevRows();
      const idx2 = rows2.indexOf(sess.row);
      if (idx2 >= 0 && idx2 < rows2.length - 1) {
        const next = rows2[idx2 + 1];
        const nr = next.getBoundingClientRect();
        if (clientY > nr.top + nr.height * 0.5) {
          const nextOldTop = next.offsetTop;
          listEl.insertBefore(next, sess.row);
          const nextDelta = nextOldTop - next.offsetTop;
          flipAnimateSibling(next, nextDelta);
          sess.changed = true;
        }
      }
      applyRowVisualOffset(clientY);
    }

    function tickAutoScroll() {
      if (!sess || !sess.active) return;
      const sr = sess.scroller ? sess.scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
      const topZone = sr.top + 72;
      const botZone = sr.bottom - 72;
      let delta = 0;
      if (sess.lastY < topZone) delta = -Math.max(4, Math.min(16, (topZone - sess.lastY) * 0.28));
      else if (sess.lastY > botZone) delta = Math.max(4, Math.min(16, (sess.lastY - botZone) * 0.28));
      if (delta) {
        if (sess.scroller) sess.scroller.scrollTop += delta;
        else window.scrollBy(0, delta);
        swapAtY(sess.lastY);
      }
      sess.scrollRaf = requestAnimationFrame(tickAutoScroll);
    }

    function preventCtx(ev) {
      if (sess && (sess.active || sess.fromHandle)) ev.preventDefault();
    }

    function activateDrag() {
      if (!sess || sess.active || sess.cancelled) return;
      sess.active = true;
      closeOpenSwipe();
      listEl.dataset.v34Dragging = "1";
      listEl.classList.add("v34-drag-active");
      sess.anchorTop = sess.row.offsetTop;
      sess.startScroll = sess.scroller ? sess.scroller.scrollTop : (window.scrollY || 0);
      sess.row.classList.add("v34-drag-row", "v34-drag-lift");
      prevRows().forEach((c) => c.classList.add("v34-drag-row"));
      applyRowVisualOffset(sess.lastY);
      try { if (navigator.vibrate) navigator.vibrate(12); } catch (er) { /* ignore */ }
      if (!sess.scrollRaf) sess.scrollRaf = requestAnimationFrame(tickAutoScroll);
    }

    function cleanupSession(commit) {
      if (!sess) return;
      const s = sess;
      sess = null;
      clearTimeout(s.timer);
      if (s.scrollRaf) cancelAnimationFrame(s.scrollRaf);
      window.removeEventListener("contextmenu", preventCtx, true);
      if (s.unbindWin) s.unbindWin();

      delete listEl.dataset.v34Dragging;
      listEl.classList.remove("v34-drag-active");
      s.row.classList.remove("v34-drag-lift");
      s.row.style.transform = "";

      if (s.active || s.fromHandle) {
        const eatClick = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
        listEl.addEventListener("click", eatClick, { capture: true, once: true });
        setTimeout(() => listEl.removeEventListener("click", eatClick, true), 320);
      }

      if (commit && s.active) {
        const ids = prevRows().map((c) => c.dataset && c.dataset.id).filter(Boolean);
        if (s.changed || ids.join("|") !== s.initialOrder) {
          if (typeof onReorder === "function") onReorder(ids, listEl);
        }
      }
    }

    function startSession(row, handle, clientX, clientY, isTouch) {
      if (sess) cleanupSession(false);
      const scroller = listEl.closest(".v32-page, .v18-page, .modal, .drawer, #main");
      const fromHandle = Boolean(handle);
      const initialOrder = prevRows().map((c) => c.dataset && c.dataset.id).filter(Boolean).join("|");
      sess = {
        row,
        scroller,
        fromHandle,
        startX: clientX,
        startY: clientY,
        lastY: clientY,
        anchorTop: row.offsetTop,
        startScroll: scroller ? scroller.scrollTop : (window.scrollY || 0),
        initialOrder,
        active: false,
        cancelled: false,
        changed: false,
        isTouch,
        timer: 0,
        scrollRaf: 0,
        unbindWin: null,
      };
      window.addEventListener("contextmenu", preventCtx, true);
      if (fromHandle) {
        activateDrag();
      } else {
        sess.timer = setTimeout(() => {
          if (sess && !sess.cancelled) activateDrag();
        }, HOLD_MS);
      }
    }

    listEl.addEventListener("touchstart", (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      if (e.target.closest && e.target.closest('[data-action="v32-plrm"], [data-action="v18-del-pli"], [data-drag-no], .v34-swipe-act')) return;
      const handle = e.target.closest && e.target.closest("[data-drag-handle]");
      const row = (handle || e.target).closest && (handle || e.target).closest(".v32-vr, .v18-row, [data-id]");
      if (!row || row.parentElement !== listEl) return;
      const t = e.touches[0];
      if (handle) {
        // Hold the "=" bar: lift instantly, never let the row scroll away
        e.preventDefault();
        e.stopPropagation();
      }
      startSession(row, handle, t.clientX, t.clientY, true);
    }, { passive: false });

    listEl.addEventListener("touchmove", (e) => {
      if (!sess || !sess.isTouch || !e.touches || !e.touches.length) return;
      const t = e.touches[0];
      sess.lastY = t.clientY;
      if (!sess.active) {
        // Not lifted yet: a real scroll/swipe wins, cancel the pending hold
        if (Math.hypot(t.clientX - sess.startX, t.clientY - sess.startY) > MOVE_SLOP) {
          sess.cancelled = true;
          cleanupSession(false);
        }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      swapAtY(t.clientY);
    }, { passive: false });

    const onTouchEnd = (commit) => (e) => {
      if (!sess || !sess.isTouch) return;
      cleanupSession(commit);
    };
    listEl.addEventListener("touchend", onTouchEnd(true), { passive: true });
    listEl.addEventListener("touchcancel", onTouchEnd(false), { passive: true });

    listEl.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch" && hasTouch) return;
      if (e.button && e.button !== 0) return;
      if (e.target.closest && e.target.closest('[data-action="v32-plrm"], [data-action="v18-del-pli"], [data-drag-no], .v34-swipe-act')) return;
      const handle = e.target.closest && e.target.closest("[data-drag-handle]");
      const row = (handle || e.target).closest && (handle || e.target).closest(".v32-vr, .v18-row, [data-id]");
      if (!row || row.parentElement !== listEl) return;

      if (handle) {
        e.preventDefault();
        e.stopPropagation();
        try { handle.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
      }
      startSession(row, handle, e.clientX, e.clientY, false);

      const onMove = (ev) => {
        if (!sess || sess.isTouch) return;
        sess.lastY = ev.clientY;
        if (!sess.active) {
          if (Math.hypot(ev.clientX - sess.startX, ev.clientY - sess.startY) > MOVE_SLOP) {
            sess.cancelled = true;
            cleanupSession(false);
          }
          return;
        }
        ev.preventDefault();
        swapAtY(ev.clientY);
      };
      const onUp = () => { cleanupSession(true); };
      const onCancel = () => { cleanupSession(false); };
      sess.unbindWin = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  function scanDragLists() {
    if (typeof App.wireV34Lists === "function") safeCall(() => App.wireV34Lists());
    $$("[data-drag-list]").forEach((listEl) => {
      if (listEl._v34Drag) return;
      wireDragList(listEl);
    });
  }

  // ---- Swipe-Left Quick Action Reveal ----
  const TRASH_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
  let openSwipeHost = null;

  function closeOpenSwipe(except) {
    if (openSwipeHost && openSwipeHost !== except && openSwipeHost.isConnected) {
      openSwipeHost.classList.remove("v34-swipe-open");
      const body = $(".v34-swipe-body", openSwipeHost);
      if (body) body.style.transform = "";
    }
    if (!except || openSwipeHost !== except) openSwipeHost = null;
  }

  function wireSwipeHost(host, opts) {
    if (!host || host._v34Swipe) return;
    host._v34Swipe = true;
    const o = opts || {};
    host.classList.add("v34-swipe-host");

    let body = $(".v34-swipe-body", host);
    if (!body) {
      body = document.createElement("div");
      body.className = "v34-swipe-body";
      if (o.bodyClass) body.className += " " + o.bodyClass;
      while (host.firstChild) body.appendChild(host.firstChild);
      host.appendChild(body);
    }
    let act = $(".v34-swipe-act", host);
    if (!act) {
      act = document.createElement("button");
      act.type = "button";
      act.className = "v34-swipe-act";
      act.setAttribute("aria-label", o.label || "Remove");
      act.innerHTML = `${TRASH_IC}<span>${esc(o.label || "Remove")}</span>`;
      host.appendChild(act);
    }

    act.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeOpenSwipe();
      if (typeof o.onDelete === "function") o.onDelete(host);
    });

    let sx = 0, sy = 0, active = false, lockedOut = false, baseX = 0, curX = 0;
    host.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1 || host.closest("[data-v34-dragging]") || e.target.closest("[data-drag-handle], .v34-drag-handle, .v34-swipe-act")) {
        lockedOut = true;
        return;
      }
      if (document.body.dataset.route === "home" && e.touches[0].clientX <= 36) {
        lockedOut = true;
        return;
      }
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      active = false;
      lockedOut = false;
      // Interruptible motion: pick up from current animated translateX if touched mid-transition
      let liveX = host.classList.contains("v34-swipe-open") ? -84 : 0;
      try {
        const m = getComputedStyle(body).transform;
        if (m && m !== "none") {
          const parsed = new DOMMatrix(m);
          if (Number.isFinite(parsed.m41)) liveX = Math.max(-92, Math.min(0, parsed.m41));
        }
      } catch (err) {}
      baseX = liveX;
      curX = baseX;
      host.classList.add("v34-swiping");
      body.style.transform = `translate3d(${baseX.toFixed(1)}px, 0, 0)`;
    }, { passive: true });

    host.addEventListener("touchmove", (e) => {
      if (lockedOut || host.closest("[data-v34-dragging]") || e.touches.length !== 1 || e.target.closest("[data-drag-handle], .v34-drag-handle")) return;
      const dx = e.touches[0].clientX - sx;
      const dy = e.touches[0].clientY - sy;
      if (!active) {
        if (Math.abs(dy) > Math.abs(dx) + 4) {
          lockedOut = true;
          host.classList.remove("v34-swiping");
          body.style.transform = host.classList.contains("v34-swipe-open") ? "translate3d(-84px, 0, 0)" : "";
          return;
        }
        if (dx > -10 && baseX === 0) return;
        if (Math.abs(dx) < 10) return;
        active = true;
        closeOpenSwipe(host);
        host.classList.add("v34-swiping");
      }
      curX = Math.max(-92, Math.min(0, baseX + dx));
      host.classList.toggle("v34-swipe-ready", curX < -38);
      body.style.transform = `translate3d(${curX.toFixed(1)}px, 0, 0)`;
    }, { passive: true });

    const endTouch = () => {
      lockedOut = false;
      host.classList.remove("v34-swiping", "v34-swipe-ready");
      if (!active) {
        body.style.transform = host.classList.contains("v34-swipe-open") ? "translate3d(-84px, 0, 0)" : "";
        return;
      }
      active = false;
      const open = curX < -38;
      host.classList.toggle("v34-swipe-open", open);
      body.style.transform = open ? "translate3d(-84px, 0, 0)" : "";
      openSwipeHost = open ? host : null;
      if (open) {
        const eatClick = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
        host.addEventListener("click", eatClick, { capture: true, once: true });
        setTimeout(() => host.removeEventListener("click", eatClick, true), 260);
      }
    };
    host.addEventListener("touchend", endTouch, { passive: true });
    host.addEventListener("touchcancel", endTouch, { passive: true });
  }

  document.addEventListener("click", (e) => {
    if (openSwipeHost && !openSwipeHost.contains(e.target)) closeOpenSwipe();
  }, { capture: true, passive: true });

  // =====================================================================
  // 14. Shared LokaBus rAF-Coalesced DOM Wiring (Paused While Busy)
  //     Never mutate styles, transform, overflow, or innerHTML on already-mounted pages.
  // =====================================================================
  let pendingAdded = [];
  function onDomBatch() {
    if (Bus && Bus.isBusy && Bus.isBusy()) { scheduleDomBatch(); return; }
    const addedNodes = pendingAdded;
    pendingAdded = [];
    if (!addedNodes.length) return;
    const work = () => {
      safeCall(hookCloseCtx);
      safeCall(hookAuthShake);
      safeCall(scanModalOrigins);
      safeCall(interceptLegacySaveToast);
      safeCall(applyPendingSquash);
      safeCall(() => syncSubpageScrollLock());
      // Only wire newly inserted elements (e.g. modals, sheets, new feed chunks), never rewrite already-mounted pages
      for (let i = 0; i < addedNodes.length; i++) {
        const node = addedNodes[i];
        if (!node || !node.isConnected || node.nodeType !== 1) continue;
        safeCall(() => wireMediaImages(node));
        if (node.matches && node.matches("[data-drag-list]")) safeCall(() => wireDragList(node));
        else if (node.querySelector && node.querySelector("[data-drag-list]")) safeCall(scanDragLists);
        if (node.matches && node.matches(".notice.err")) {
          const authHost = node.closest("#auth .ig-auth-main, #auth .auth-card, .modal, form");
          if (authHost) safeCall(() => triggerErrShake(authHost));
        }
      }
    };
    if (Bus && typeof Bus.mute === "function") Bus.mute(work);
    else work();
  }

  let batchRaf = 0, batchBusyT = 0;
  function scheduleDomBatch(batch) {
    if (batch && Array.isArray(batch.added)) {
      for (let i = 0; i < batch.added.length; i++) {
        const n = batch.added[i];
        if (n && n.nodeType === 1) pendingAdded.push(n);
      }
    }
    if (!pendingAdded.length) return;
    if (Bus && Bus.isBusy && Bus.isBusy()) {
      clearTimeout(batchBusyT);
      batchBusyT = setTimeout(() => scheduleDomBatch(), 140);
      return;
    }
    if (batchRaf) return;
    batchRaf = requestAnimationFrame(() => { batchRaf = 0; onDomBatch(); });
  }

  if (Bus && typeof Bus.onDomChange === "function") {
    Bus.onDomChange(scheduleDomBatch, { pauseOnBusy: true });
  }
  if (Bus && typeof Bus.onRoute === "function") {
    Bus.onRoute((routeName) => {
      safeCall(() => syncSubpageScrollLock(routeName));
      requestAnimationFrame(() => safeCall(() => {
        syncSubpageScrollLock(routeName);
        syncAllTabs();
        scanScrollMasks();
        wireMediaImages(document);
        scanCounters(false);
        syncDialControls();
        scanDragLists();
      }));
    });
  }

  window.addEventListener("DOMContentLoaded", () => safeCall(() => {
    applyResolvedTheme(resolveTheme(getThemeMode()));
    syncSubpageScrollLock();
    syncAllTabs();
    scanScrollMasks();
    wireMediaImages(document);
    scanCounters(false);
    syncDialControls();
    scanDragLists();
  }), { once: true });

  // =====================================================================
  // 15. Horizontal Rubber-Banding & Desktop 3D Solid Drawing Tilt
  // =====================================================================
  let rbEl = null, rbStartX = 0, rbStartY = 0, rbPull = 0, rbActive = false;
  document.addEventListener("touchstart", (e) => {
    if (reducedMotion() || e.touches.length !== 1) return;
    const h = e.target.closest && e.target.closest(".hscroll, .v32-feats, .v18-strip");
    if (!h || h.closest(".v34-swipe-host")) return;
    rbEl = h;
    rbStartX = e.touches[0].clientX;
    rbStartY = e.touches[0].clientY;
    rbPull = 0;
    rbActive = false;
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!rbEl || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - rbStartX;
    const dy = e.touches[0].clientY - rbStartY;
    if (!rbActive) {
      if (Math.abs(dy) > Math.abs(dx) + 4) { rbEl = null; return; }
      const atStart = rbEl.scrollLeft <= 1 && dx > 6;
      const atEnd = rbEl.scrollLeft + rbEl.clientWidth >= rbEl.scrollWidth - 2 && dx < -6;
      if (!atStart && !atEnd) return;
      rbActive = true;
      rbEl.style.transition = "none";
    }
    rbPull = Math.sign(dx) * Math.min(26, Math.pow(Math.abs(dx), 0.72));
    rbEl.style.transform = `translate3d(${rbPull.toFixed(1)}px, 0, 0)`;
  }, { passive: true });
  const endRubber = () => {
    if (!rbEl) return;
    const el = rbEl;
    rbEl = null;
    if (rbActive) {
      el.style.transition = "transform 210ms cubic-bezier(0.32, 0.72, 0, 1)";
      el.style.transform = "translate3d(0, 0, 0)";
      setTimeout(() => { if (el.isConnected) { el.style.transition = ""; el.style.transform = ""; } }, 220);
    }
    rbActive = false;
  };
  document.addEventListener("touchend", endRubber, { passive: true });
  document.addEventListener("touchcancel", endRubber, { passive: true });

  // Solid Drawing: subtle desktop hover 3D tilt on featured cards/covers
  if (window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    let tiltCard = null, tiltRaf = 0, lastTiltEv = null;
    const TILT_CARD_SEL = ".v32-hero, .v32-cover, .v32-feat";
    document.addEventListener("pointermove", (e) => {
      if (reducedMotion()) return;
      const card = e.target.closest && e.target.closest(TILT_CARD_SEL);
      if (tiltCard && tiltCard !== card) {
        tiltCard.style.transform = "";
        tiltCard = null;
      }
      if (!card) return;
      tiltCard = card;
      lastTiltEv = e;
      if (tiltRaf) return;
      tiltRaf = requestAnimationFrame(() => {
        tiltRaf = 0;
        if (!tiltCard || !tiltCard.isConnected || !lastTiltEv) return;
        const r = tiltCard.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const nx = ((lastTiltEv.clientX - r.left) / r.width) - 0.5;
        const ny = ((lastTiltEv.clientY - r.top) / r.height) - 0.5;
        const rx = (-ny * 4).toFixed(2);
        const ry = (nx * 4).toFixed(2);
        tiltCard.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) translateZ(0)`;
      });
    }, { passive: true });
    document.addEventListener("pointerout", (e) => {
      if (tiltCard && (!e.relatedTarget || !tiltCard.contains(e.relatedTarget))) {
        tiltCard.style.transform = "";
        tiltCard = null;
      }
    }, { passive: true });
  }

  App.applyThemeWithInkWipe = applyThemeWithInkWipe;
  window.LokaTestSkyWipe = (theme) => runSkyPourWipe(theme);

  window.LokaMotion = {
    applyThemeWithInkWipe,
    runSkyPourWipe,
    setThemeMode,
    getThemeMode,
    getResolvedTheme: () => resolveTheme(getThemeMode()),
    dayDialHtml,
    syncDialControls,
    pulseConfirm,
    launchArcHeart,
    startBtnProgress,
    syncAllTabs,
    syncTabBar,
    celebrateSuccess,
    spawnMicroConfetti,
    wireDragList,
    wireSwipeHost,
    closeOpenSwipe,
  };
})();
