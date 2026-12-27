/* LokaChat v25 (loaded last): SVG-only UI, bottom-sheet physics, channel FAB / pictures / stories, 1:1 image cropper. */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, toast, fail } = App;
  const svg = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const face = (mouth) => `<circle cx="12" cy="12" r="9"/><path d="M9 9.5h.01M15 9.5h.01${mouth}"/>`;

  // ============================================================ 0. Single-fire 220ms tap lock on heavy action buttons (fast toggles stay instant)
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button, [role=button], [data-action], [data-dock], [data-item], [data-g], [data-qpri], [data-qcta], [data-dbuy], [data-deq], [data-duneq], [data-mb], [data-k], a.rail-item, #bottomnav a");
    if (!btn || btn.disabled || btn.matches("input, textarea, select, [data-nolock], [role='switch'], [data-opt-mute], [data-p], [data-action='toggle-menu'], [data-action='close-modal'], [data-action='like'], [data-action='home-tab'], [data-action='v18-lib'], [data-action='v18-hf'], [data-action='v32-pl-filter'], [data-action='v32-sv-tab'], [data-action='v32-arc'], [data-v34-dial], #home-tabs button, .v18-chips button, .v32-chips button, .v312-play, .vp-b, .ap-b")) return;
    const now = Date.now(), until = Number(btn.dataset.v28Lock || 0);
    if (until > now) {
      e.stopImmediatePropagation();
      e.preventDefault();
      return;
    }
    btn.dataset.v28Lock = String(now + 220);
  }, true);

  // ============================================================ 1. no emoji / symbol glyphs in the UI
  const GLYPHS = [
    ["❤♥♡", '<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>'],
    ["\u{1F602}\u{1F923}", face("M8 13h8a4 4 0 0 1-8 0z")], ["\u{1F62E}", face("M12 15h.01")],
    ["\u{1F622}\u{1F62D}", face("M8.5 16a4 4 0 0 1 7 0")], ["\u{1F621}", face("M8.5 15.5h7M8 7l3 1M16 7l-3 1")],
    ["\u{1F44D}", '<path d="M7 10v11h10l3-8v-3h-6l1-6-7 8zM7 21H3V11h4"/>'],
    ["\u{1F525}", '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 3-6 1 2 2 2 2 2s-1-4 1-7z"/>'],
    ["✓✔✅", '<path d="m5 12.5 4.5 4.5L19 7.5"/>'], ["✕✖❌", '<path d="M6 6l12 12M18 6 6 18"/>'],
    ["▶►", '<path d="m8 5 11 7-11 7z"/>'], ["❚‖", '<path d="M9 5v14M15 5v14"/>'],
    ["♪♫\u{1F3B5}\u{1F3A7}", '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'],
    ["★☆⭐✦✨", '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>'],
    ["➕＋", '<path d="M12 5v14M5 12h14"/>'], ["›", '<path d="m9 5 7 7-7 7"/>'], ["‹", '<path d="m15 5-7 7 7 7"/>'], ["⌄", '<path d="m6 9 6 6 6-6"/>'],
    ["→➤", '<path d="M4 12h15M13 6l6 6-6 6"/>'], ["←", '<path d="M20 12H5M11 6l-6 6 6 6"/>'], ["☰═", '<path d="M4 7h16M4 12h16M4 17h16"/>'],
    ["\u{1F4CD}\u{1F4CC}", '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>'],
    ["\u{1F4A1}", '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 11v1h7v-1A6 6 0 0 0 12 3z"/>'],
    ["\u{1F3A8}", '<path d="M12 3a9 9 0 1 0 0 18c3 0 0-4 3-5s6 1 6-4a9 9 0 0 0-9-9z"/><path d="M8 10h.01M12 7.5h.01M16 10h.01"/>'],
    ["⚙", '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'],
    ["▦", '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>'],
    ["\u{1F512}", '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'],
  ];
  const ICONS = new Map();
  GLYPHS.forEach(([chars, d]) => Array.from(chars).forEach((c) => ICONS.set(c, d)));
  const RX = /(?![©®™#*0-9])[\p{Extended_Pictographic}►▶◀❚‖▦✓✔✕✖✦═♪♫☰⌄›‹➤→←♡♥★☆＋◎◔][️‍\u{1F3FB}-\u{1F3FF}]*/gu;
  const has = (s) => { RX.lastIndex = 0; return RX.test(s); };
  const USER = ".m-bubble,.m-text,.bubble,.cm-text,.tx,.v25-cap,.v255-line,.v25-nreply,.v23-snap,#picker .pk-grid.emo,.pk-mood-chip,.pk-mood-emo,[contenteditable],textarea,svg,script,style";
  const CHROME = "button,.btn,.menu,.att-menu,#toast-root,.tabs,h1,h2,h3,h4,label,header,.reacts,.mctx-pill,.mctx-menu,.v17-nheart,.liker,.v18-pav,.nb-trk,.v13-note,.muted";
  function cleanText(node) {
    const el = node.parentElement, text = node.nodeValue;
    if (!el || !text || !has(text) || el.closest(USER) || el.closest("#v18-you, #you-head, .you-sec, .v25-opt-sheet, .v25-opts-sheet") || !el.closest(CHROME)) return;
    const frag = document.createDocumentFragment();
    let last = 0; RX.lastIndex = 0;
    for (const m of text.matchAll(RX)) {
      frag.append(text.slice(last, m.index));
      const i = document.createElement("span");
      i.className = "v25-i";
      i.innerHTML = svg(ICONS.get(Array.from(m[0])[0]) || '<circle cx="12" cy="12" r="4"/>');
      frag.append(i);
      last = m.index + m[0].length;
    }
    frag.append(text.slice(last));
    node.replaceWith(frag);
  }
  function scrub(root) {
    if (root.nodeType === 3) { cleanText(root); return; }
    if (root.nodeType !== 1) return;
    if (root.closest && root.closest(".v25-opt-sheet, .v25-opts-sheet")) return;
    [root, ...root.querySelectorAll("[placeholder],[title],[aria-label]")].forEach((el) => {
      if (el.closest && el.closest(".v25-opt-sheet, .v25-opts-sheet")) return;
      ["placeholder", "title", "aria-label"].forEach((a) => {
        const v = el.getAttribute(a);
        if (v && has(v)) el.setAttribute(a, v.replace(RX, "").trim());
      });
    });
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), found = [];
    while (walker.nextNode()) found.push(walker.currentNode);
    found.forEach(cleanText);
  }
  // v28.7: no private body observer any more; the shared LokaBus (v28_core_perf.js) hands us each 120ms batch
  // with its observer already paused, so the scrub's own writes are never re-observed.
  const Bus = window.LokaBus;
  const isInOptSheet = (n) => {
    const el = n && n.nodeType === 3 ? n.parentElement : n;
    return !!(el && el.closest && el.closest(".v25-opt-sheet, .v25-opts-sheet"));
  };
  const onDom = (fn, opts) => {
    if (Bus) return Bus.onDomChange(fn, opts);
    let t = 0;   // fallback only if v28_core_perf.js failed to load
    const mo = new MutationObserver(() => { if (!t) t = setTimeout(() => { t = 0; mo.disconnect(); try { fn({ added: [document.body], text: [], removed: [], attrs: true }); } finally { mo.observe(document.body, { subtree: true, childList: true }); } }, 120); });
    mo.observe(document.body, { subtree: true, childList: true });
  };
  const onRoute = (fn) => (Bus ? Bus.onRoute(fn) : window.addEventListener("hashchange", () => fn(document.body.dataset.route)));
  const SKIP_SCRUB_ROUTES = new Set(["home", "reels", "watch", "you"]);
  const inModalNode = (n) => {
    const el = n && n.nodeType === 3 ? n.parentElement : n;
    return !!(el && el.closest && el.closest("#modal-root, .modal"));
  };
  onDom((batch) => {
    const r = (Bus && Bus.route && Bus.route().name) || document.body.dataset.route || "";
    const skipFeedScrub = SKIP_SCRUB_ROUTES.has(r);
    batch.added.forEach((n) => {
      if (!n.isConnected || isInOptSheet(n)) return;
      if (skipFeedScrub && !inModalNode(n)) return;
      if (n.nodeType === 3 || (n.nodeType === 1 && !n.classList.contains("v25-i"))) scrub(n);
    });
    batch.text.forEach((n) => {
      if (!n.isConnected || isInOptSheet(n)) return;
      if (skipFeedScrub && !inModalNode(n)) return;
      scrub(n);
    });
  }, { pauseOnBusy: true });
  if (Bus) Bus.mute(() => scrub(document.body)); else scrub(document.body);

  // ============================================================ 2. bottom sheets: never above the open point, swipe down anywhere
  const isSheet = (el) => el.classList.contains("sheet11") || window.matchMedia("(max-width: 767px)").matches;
  const FLAT = "M4 8 L18 8 L32 8";
  function morph(grab, p) { $("path", grab).setAttribute("d", `M${4 + 6 * p} ${8 - 3 * p} L18 ${8 + 3 * p} L${32 - 6 * p} ${8 - 3 * p}`); }
  function wire(el) {
    if (el._v25 || !isSheet(el)) return;
    el._v25 = 1; el.classList.add("v25-sheet");
    $$(":scope > .x", el).forEach((x) => x.remove());   // v25.3: every sheet closes by swipe or backdrop only
    // v25.5: exactly one handle per sheet (text check so a username ".handle" is never removed)
    $$(".grab, .handle, .sheet-grab, .sheet-bar, .drag-bar, .v21-grab, .v22-grab, .v23-grab, .v24-grab, .v25-grab, .v254-grab", el)
      .forEach((x) => { if (!x.textContent.trim() && !x.querySelector("input, img, button")) x.remove(); });
    const grab = document.createElement("div");
    grab.className = "v25-grab"; grab.dataset.noswipe = "";
    grab.innerHTML = `<svg width="36" height="16" viewBox="0 0 36 16" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${FLAT}"/></svg>`;
    el.insertBefore(grab, el.firstChild);
    const isExp = el.classList.contains("loka-att-modal") || el.dataset.expandable === "1";
    const setExpanded = (on) => {
      el.style.transition = "transform 300ms cubic-bezier(0.32,0.72,0,1), height 300ms cubic-bezier(0.32,0.72,0,1), max-height 300ms cubic-bezier(0.32,0.72,0,1), border-radius 240ms ease";
      void el.offsetHeight;
      el.classList.toggle("is-expanded", !!on);
      el.style.height = "";
      el.style.maxHeight = "";
      el.style.transform = "";
      morph(grab, 0);
      el.dispatchEvent(new CustomEvent("loka-sheet-expand", { detail: { expanded: !!on } }));
    };
    el._setExpanded = setExpanded;
    let y0 = null, x0 = 0, t0 = 0, dy = 0, live = false, baseH = 0;
    const atTop = (node) => { for (; node && node !== el.parentElement; node = node.parentElement) if (node.scrollTop > 1) return false; return true; };
    const start = (x, y, target) => {
      if (target.closest("input[type=range], .wave, [data-nosheet], [data-drag-handle], .v34-drag-handle") || !atTop(target)) { y0 = null; return; }
      x0 = x; y0 = y; t0 = performance.now(); dy = 0; live = false;
      baseH = el.getBoundingClientRect().height || 0;
    };
    const move = (x, y, ev) => {
      if (y0 === null) return;
      const d = y - y0;
      if (!live) {
        if (Math.abs(x - x0) > Math.abs(d) + 6) { y0 = null; return; }
        const expanded = isExp && el.classList.contains("is-expanded");
        if (d < -6) {
          if (!isExp || expanded) { y0 = null; return; }
          live = "up"; el.style.transition = "none";
        } else if (d >= 6) {
          live = "down"; el.style.transition = "none";
        } else {
          return;
        }
      }
      if (ev.cancelable) ev.preventDefault();
      if (live === "up") {
        dy = Math.min(0, d);
        const targetH = Math.min(window.innerHeight, Math.max(baseH, baseH - dy));
        el.style.maxHeight = targetH + "px";
        el.style.height = targetH + "px";
        morph(grab, Math.min(1, Math.abs(dy) / 50));
      } else {
        dy = Math.max(0, d);
        el.style.transform = `translate3d(0,${dy}px,0)`;
        morph(grab, Math.min(1, dy / 40));
      }
    };
    const end = () => {
      if (y0 === null) return;
      y0 = null; if (!live) return;
      const dir = live;
      live = false;
      const fast = Math.abs(dy) > 28 && Math.abs(dy) / Math.max(1, performance.now() - t0) > 0.5;
      el.style.transition = "transform 300ms cubic-bezier(0.32,0.72,0,1), height 300ms cubic-bezier(0.32,0.72,0,1), max-height 300ms cubic-bezier(0.32,0.72,0,1), border-radius 240ms ease";
      // v28.3: swallow only the click that trails a real drag; never leave it armed for the next tap
      if (Math.abs(dy) > 10) {
        const eat = (e) => { e.stopPropagation(); e.preventDefault(); };
        el.addEventListener("click", eat, { capture: true, once: true });
        setTimeout(() => el.removeEventListener("click", eat, true), 350);
      }
      if (dir === "up") {
        if (dy < -42 || fast) setExpanded(true);
        else setExpanded(false);
        return;
      }
      if (isExp && el.classList.contains("is-expanded")) {
        if (dy > 95 || fast) setExpanded(false);
        else { el.style.transform = ""; morph(grab, 0); }
        return;
      }
      if (dy > 95 || fast) { el.style.transform = "translate3d(0,100%,0)"; setTimeout(() => App.actions["close-modal"](el), 280); }
      else { el.style.transform = ""; morph(grab, 0); }
    };
    el.addEventListener("touchstart", (e) => start(e.touches[0].clientX, e.touches[0].clientY, e.target), { passive: true });
    el.addEventListener("touchmove", (e) => move(e.touches[0].clientX, e.touches[0].clientY, e), { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    grab.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") { start(e.clientX, e.clientY, grab); grab.setPointerCapture(e.pointerId); } });
    grab.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") move(e.clientX, e.clientY, e); });
    grab.addEventListener("pointerup", (e) => { if (e.pointerType === "mouse") end(); });
  }
  App.wireSheet = wire;
  const modalRoot = $("#modal-root");
  const modalAnchor = modalRoot && modalRoot.parentNode;
  const syncModalRootFs = () => {
    if (!modalRoot) return;
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    if (fs) { if (modalRoot.parentNode !== fs) fs.appendChild(modalRoot); }
    else if (modalAnchor && modalRoot.parentNode !== modalAnchor) { modalAnchor.appendChild(modalRoot); }
  };
  document.addEventListener("fullscreenchange", syncModalRootFs);
  document.addEventListener("webkitfullscreenchange", syncModalRootFs);
  const wireVisibleSheets = () => {
    if (modalRoot) $$(".modal", modalRoot).forEach(wire);
    $$(".vplayer .modal.sheet11").forEach(wire);
  };
  if (typeof App.modal === "function" && !App.modal._v25Wire) {
    const origModal = App.modal;
    App.modal = function () {
      const h = origModal.apply(this, arguments);
      if (h && h.el) wire(h.el);
      return h;
    };
    App.modal._v25Wire = true;
  }
  onDom(() => wireVisibleSheets());
  wireVisibleSheets();

  // ============================================================ 3. 1:1 circular cropper (JPEG + animated GIF) -> Blob (null when cancelled)
  function openCircleCropper({ natW, natH, size, mediaEl, draw, onSave }) {
    return new Promise((resolve, reject) => {
      const N = size || 720, el = document.createElement("div");
      el.className = "v25-full"; el.dataset.noswipe = "";
      el.innerHTML = `<div class="v25-crop"></div><input type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom">
        <div class="v25-cbar"><button type="button" class="v25-round" data-k="no" aria-label="Cancel">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button><button type="button" class="v25-round" data-k="ok" aria-label="Use this picture">${svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>')}</button></div>`;
      const box = $(".v25-crop", el);
      box.appendChild(mediaEl);
      document.body.appendChild(el);
      const zoom = $("input", el), base = N / Math.min(natW, natH);
      let z = 1, x = 0, y = 0, pinch = 0, busy = false;
      const pts = new Map();
      const clamp = () => {
        const w = natW * base * z, h = natH * base * z;
        x = Math.max(-(w - N) / 2, Math.min((w - N) / 2, x));
        y = Math.max(-(h - N) / 2, Math.min((h - N) / 2, y));
        return { w, h, dx: (N - w) / 2 + x, dy: (N - h) / 2 + y };
      };
      const repaint = () => draw(clamp(), z, x, y, N);
      const setZoom = (v) => { z = Math.max(1, Math.min(4, v)); zoom.value = z; repaint(); };
      box.addEventListener("pointerdown", (e) => { if (busy) return; box.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = 0; });
      box.addEventListener("pointermove", (e) => {
        if (busy) return;
        const p = pts.get(e.pointerId); if (!p) return;
        const k = N / Math.max(1, box.clientWidth), now = { x: e.clientX, y: e.clientY };
        pts.set(e.pointerId, now);
        if (pts.size === 2) {
          const [a, b] = Array.from(pts.values()), d = Math.hypot(a.x - b.x, a.y - b.y);
          if (pinch) setZoom(z * (d / pinch));
          pinch = d;
        } else { x += (now.x - p.x) * k; y += (now.y - p.y) * k; repaint(); }
      });
      const up = (e) => { pts.delete(e.pointerId); pinch = 0; };
      box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
      box.addEventListener("wheel", (e) => { if (busy) return; e.preventDefault(); setZoom(z - e.deltaY / 500); }, { passive: false });
      zoom.addEventListener("input", () => { if (!busy) setZoom(Number(zoom.value)); });
      el.addEventListener("click", async (e) => {
        e.stopPropagation();
        const b = e.target.closest("[data-k]"); if (!b || busy) return;
        if (b.dataset.k === "no") { el.remove(); resolve(null); return; }
        busy = true;
        b.disabled = true;
        b.innerHTML = '<span class="loka-ptr-spin" style="width:18px;height:18px;border-width:2px"></span>';
        try {
          const out = await onSave(clamp(), z, x, y, N);
          el.remove();
          resolve(out);
        } catch (err) {
          el.remove();
          reject(err);
        }
      });
      repaint();
    });
  }

  // ---- Pure-JS animated GIF crop & GIF89a encoder (with ImageDecoder fast path + binary parser fallback)
  function lzwDecodeGif(minCodeSize, data) {
    const clearCode = 1 << minCodeSize, eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1, nextCode = eoiCode + 1, bitPos = 0;
    const prefix = new Int32Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4096);
    const out = [];
    const reset = () => { codeSize = minCodeSize + 1; nextCode = eoiCode + 1; };
    const readCode = () => {
      let val = 0, read = 0;
      while (read < codeSize) {
        const byteIdx = bitPos >> 3;
        if (byteIdx >= data.length) return eoiCode;
        const bitOff = bitPos & 7, take = Math.min(codeSize - read, 8 - bitOff);
        val |= ((data[byteIdx] >> bitOff) & ((1 << take) - 1)) << read;
        bitPos += take; read += take;
      }
      return val;
    };
    let oldCode = -1, firstChar = 0;
    while (true) {
      const code = readCode();
      if (code === eoiCode) break;
      if (code === clearCode) { reset(); oldCode = -1; continue; }
      let top = 0, cur = code;
      if (cur >= nextCode) {
        if (cur > nextCode || oldCode < 0) break;
        stack[top++] = firstChar;
        cur = oldCode;
      }
      while (cur >= clearCode) {
        if (top >= 4096) break;
        stack[top++] = suffix[cur];
        cur = prefix[cur];
      }
      firstChar = cur & 255;
      stack[top++] = firstChar;
      for (let i = top - 1; i >= 0; i--) out.push(stack[i]);
      if (oldCode >= 0 && nextCode < 4096) {
        prefix[nextCode] = oldCode; suffix[nextCode] = firstChar; nextCode++;
        if (nextCode >= (1 << codeSize) && codeSize < 12) codeSize++;
      }
      oldCode = code;
    }
    return new Uint8Array(out);
  }

  function decodeGifBinary(bytes) {
    if (bytes.length < 13 || bytes[0] !== 0x47 || bytes[1] !== 0x49 || bytes[2] !== 0x46) throw new Error("Invalid GIF");
    let p = 6;
    const width = bytes[p] | (bytes[p + 1] << 8), height = bytes[p + 2] | (bytes[p + 3] << 8);
    const packed = bytes[p + 4]; p += 7;
    const readCT = (n) => { const ct = new Uint8Array(n * 3); ct.set(bytes.subarray(p, p + n * 3)); p += n * 3; return ct; };
    const gct = (packed & 0x80) ? readCT(1 << ((packed & 7) + 1)) : null;
    const skipSub = () => { while (p < bytes.length) { const len = bytes[p++]; if (!len) break; p += len; } };
    const readSub = () => {
      const parts = []; let total = 0;
      while (p < bytes.length) { const len = bytes[p++]; if (!len) break; parts.push(bytes.subarray(p, p + len)); total += len; p += len; }
      const buf = new Uint8Array(total); let o = 0;
      parts.forEach((pt) => { buf.set(pt, o); o += pt.length; });
      return buf;
    };
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    const imgData = ctx.createImageData(width, height), prevBuf = new Uint8ClampedArray(width * height * 4);
    let gce = { delay: 100, trans: -1, disposal: 0 };
    const frames = [];
    while (p < bytes.length) {
      const b = bytes[p++];
      if (b === 0x3b) break;
      if (b === 0x21) {
        const label = bytes[p++];
        if (label === 0xf9 && bytes[p] === 4) {
          const gp = bytes[p + 1], del = (bytes[p + 2] | (bytes[p + 3] << 8)) * 10;
          gce = { delay: del > 10 ? del : 100, trans: (gp & 1) ? bytes[p + 4] : -1, disposal: (gp >> 2) & 7 };
          p += 6;
        } else {
          if (label !== 0xf9) skipSub(); else p += (bytes[p] || 0) + 2;
        }
        continue;
      }
      if (b !== 0x2c) break;
      const fx = bytes[p] | (bytes[p + 1] << 8), fy = bytes[p + 2] | (bytes[p + 3] << 8);
      const fw = bytes[p + 4] | (bytes[p + 5] << 8), fh = bytes[p + 6] | (bytes[p + 7] << 8);
      const fp = bytes[p + 8]; p += 9;
      const ct = (fp & 0x80) ? readCT(1 << ((fp & 7) + 1)) : gct;
      const minCS = bytes[p++], idx = lzwDecodeGif(minCS, readSub());
      const interlace = !!(fp & 0x40);
      if (gce.disposal === 3) prevBuf.set(imgData.data);
      const rowOf = (r) => {
        if (!interlace) return r;
        const starts = [0, 4, 2, 1], steps = [8, 8, 4, 2];
        let acc = 0;
        for (let pass = 0; pass < 4; pass++) {
          const cnt = Math.ceil(Math.max(0, fh - starts[pass]) / steps[pass]);
          if (r < acc + cnt) return starts[pass] + (r - acc) * steps[pass];
          acc += cnt;
        }
        return r;
      };
      let k = 0;
      for (let ry = 0; ry < fh; ry++) {
        const yy = fy + rowOf(ry);
        for (let rx = 0; rx < fw; rx++, k++) {
          const ci = idx[k];
          if (ci === gce.trans || !ct) continue;
          const xx = fx + rx;
          if (xx < 0 || xx >= width || yy < 0 || yy >= height) continue;
          const off = (yy * width + xx) * 4, coff = ci * 3;
          imgData.data[off] = ct[coff]; imgData.data[off + 1] = ct[coff + 1]; imgData.data[off + 2] = ct[coff + 2]; imgData.data[off + 3] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);
      const snap = document.createElement("canvas"); snap.width = width; snap.height = height;
      snap.getContext("2d").drawImage(canvas, 0, 0);
      frames.push({ src: snap, delay: gce.delay });
      if (gce.disposal === 2) {
        for (let ry = 0; ry < fh; ry++) {
          const yy = fy + ry; if (yy >= height) continue;
          for (let rx = 0; rx < fw; rx++) {
            const xx = fx + rx; if (xx >= width) continue;
            const off = (yy * width + xx) * 4;
            imgData.data[off] = imgData.data[off + 1] = imgData.data[off + 2] = imgData.data[off + 3] = 0;
          }
        }
      } else if (gce.disposal === 3) imgData.data.set(prevBuf);
      gce = { delay: 100, trans: -1, disposal: 0 };
    }
    return frames;
  }

  function buildMedianCutPalette(samples) {
    const hist = new Int32Array(32768);
    for (let s = 0; s < samples.length; s++) {
      const d = samples[s];
      for (let i = 0; i < d.length; i += 8) {
        if (d[i + 3] < 128) continue;
        hist[((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3)]++;
      }
    }
    const cols = [];
    for (let k = 0; k < 32768; k++) if (hist[k]) cols.push({ r: (k >> 10) & 31, g: (k >> 5) & 31, b: k & 31, c: hist[k] });
    const makeBox = (arr) => {
      let r0 = 31, r1 = 0, g0 = 31, g1 = 0, b0 = 31, b1 = 0, tot = 0;
      arr.forEach((x) => { if (x.r < r0) r0 = x.r; if (x.r > r1) r1 = x.r; if (x.g < g0) g0 = x.g; if (x.g > g1) g1 = x.g; if (x.b < b0) b0 = x.b; if (x.b > b1) b1 = x.b; tot += x.c; });
      return { arr, r0, r1, g0, g1, b0, b1, tot, span: Math.max(r1 - r0, g1 - g0, b1 - b0) };
    };
    const boxes = cols.length ? [makeBox(cols)] : [];
    while (boxes.length > 0 && boxes.length < 255) {
      boxes.sort((a, b) => (b.arr.length > 1 ? b.span : -1) - (a.arr.length > 1 ? a.span : -1));
      const bx = boxes[0];
      if (!bx || bx.arr.length <= 1 || bx.span === 0) break;
      const axis = (bx.r1 - bx.r0 >= bx.g1 - bx.g0 && bx.r1 - bx.r0 >= bx.b1 - bx.b0) ? "r" : (bx.g1 - bx.g0 >= bx.b1 - bx.b0 ? "g" : "b");
      bx.arr.sort((a, b) => a[axis] - b[axis]);
      let half = bx.tot / 2, acc = 0, mid = 1;
      for (let i = 0; i < bx.arr.length - 1; i++) { acc += bx.arr[i].c; if (acc >= half) { mid = i + 1; break; } }
      boxes.shift();
      boxes.push(makeBox(bx.arr.slice(0, mid)), makeBox(bx.arr.slice(mid)));
    }
    const pal = new Uint8Array(256 * 3);
    const nCol = Math.max(1, Math.min(255, boxes.length));
    for (let i = 0; i < nCol; i++) {
      let sr = 0, sg = 0, sb = 0, sc = 0;
      boxes[i].arr.forEach((x) => { sr += ((x.r << 3) | (x.r >> 2)) * x.c; sg += ((x.g << 3) | (x.g >> 2)) * x.c; sb += ((x.b << 3) | (x.b >> 2)) * x.c; sc += x.c; });
      if (sc) { pal[i * 3] = Math.round(sr / sc); pal[i * 3 + 1] = Math.round(sg / sc); pal[i * 3 + 2] = Math.round(sb / sc); }
    }
    const lut = new Uint8Array(32768);
    lut.fill(255);
    const mapPixel = (r, g, b) => {
      const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      if (lut[k] !== 255) return lut[k];
      let best = 0, bestD = 1e9;
      for (let i = 0; i < nCol; i++) {
        const dr = r - pal[i * 3], dg = g - pal[i * 3 + 1], db = b - pal[i * 3 + 2];
        const d = dr * dr + dg * dg + db * db;
        if (d < bestD) { bestD = d; best = i; }
      }
      lut[k] = best;
      return best;
    };
    return { pal, mapPixel };
  }

  function lzwEncodeGif(indices) {
    const out = [8], bits = [];
    let curByte = 0, curBits = 0;
    const sub = [];
    const flushSub = () => { if (!sub.length) return; out.push(sub.length); sub.forEach((b) => out.push(b)); sub.length = 0; };
    const writeBits = (code, size) => {
      curByte |= code << curBits;
      curBits += size;
      while (curBits >= 8) {
        sub.push(curByte & 255);
        if (sub.length === 255) flushSub();
        curByte >>>= 8;
        curBits -= 8;
      }
    };
    const clear = 256, eoi = 257;
    let dict = new Int32Array(5003), keys = new Int32Array(5003);
    const clearDict = () => { dict.fill(-1); };
    clearDict();
    let codeSize = 9, nextCode = 258, maxCode = 511;
    writeBits(clear, codeSize);
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const ch = indices[i], fcode = (ch << 12) + prefix;
      let h = (ch << 4) ^ prefix;
      if (dict[h] !== -1 && keys[h] !== fcode) {
        const disp = h === 0 ? 1 : 5003 - h;
        while (dict[h] !== -1 && keys[h] !== fcode) { h -= disp; if (h < 0) h += 5003; }
      }
      if (dict[h] !== -1) { prefix = dict[h]; continue; }
      writeBits(prefix, codeSize);
      if (nextCode < 4096) {
        dict[h] = nextCode++; keys[h] = fcode;
        if (nextCode > maxCode + 1 && codeSize < 12) { codeSize++; maxCode = (1 << codeSize) - 1; }
      } else {
        writeBits(clear, codeSize);
        clearDict(); codeSize = 9; nextCode = 258; maxCode = 511;
      }
      prefix = ch;
    }
    writeBits(prefix, codeSize);
    writeBits(eoi, codeSize);
    if (curBits > 0) sub.push(curByte & 255);
    flushSub();
    out.push(0);
    return out;
  }

  function encodeAnimatedGif(w, h, rgbaFrames) {
    const { pal, mapPixel } = buildMedianCutPalette(rgbaFrames.map((f) => f.rgba));
    const bytes = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, w & 255, (w >> 8) & 255, h & 255, (h >> 8) & 255, 0xf7, 0, 0];
    for (let i = 0; i < pal.length; i++) bytes.push(pal[i]);
    // NETSCAPE2.0 infinite loop extension
    bytes.push(0x21, 0xff, 0x0b, 0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30, 0x03, 0x01, 0x00, 0x00, 0x00);
    const idx = new Uint8Array(w * h);
    rgbaFrames.forEach((f) => {
      const cs = Math.max(2, Math.round((f.delay || 100) / 10));
      bytes.push(0x21, 0xf9, 0x04, 0x00, cs & 255, (cs >> 8) & 255, 0, 0);
      bytes.push(0x2c, 0, 0, 0, 0, w & 255, (w >> 8) & 255, h & 255, (h >> 8) & 255, 0);
      const d = f.rgba;
      for (let i = 0, p = 0; i < idx.length; i++, p += 4) idx[i] = d[p + 3] < 64 ? 0 : mapPixel(d[p], d[p + 1], d[p + 2]);
      const enc = lzwEncodeGif(idx);
      for (let i = 0; i < enc.length; i++) bytes.push(enc[i]);
    });
    bytes.push(0x3b);
    return new Blob([new Uint8Array(bytes)], { type: "image/gif" });
  }

  App.cropImage = (file) => new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That image can't be opened")); };
    img.onload = () => {
      URL.revokeObjectURL(url);
      const N = 720, cv = document.createElement("canvas");
      cv.width = N; cv.height = N;
      const ctx = cv.getContext("2d");
      openCircleCropper({
        natW: img.width, natH: img.height, size: N, mediaEl: cv,
        draw: (r) => {
          ctx.fillStyle = "#000"; ctx.fillRect(0, 0, N, N);
          ctx.drawImage(img, r.dx, r.dy, r.w, r.h);
        },
        onSave: () => new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't crop the image"))), "image/webp", 0.84)),
      }).then(resolve, reject);
    };
    img.src = url;
  });

  App.cropGif = (file) => new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That GIF can't be opened")); };
    img.onload = () => {
      const N = 360;
      const pv = document.createElement("img");
      pv.src = url; pv.alt = ""; pv.draggable = false;
      pv.style.cssText = "position:absolute;left:0;top:0;max-width:none;max-height:none;pointer-events:none;transform-origin:0 0;";
      openCircleCropper({
        natW: img.naturalWidth || 360, natH: img.naturalHeight || 360, size: N, mediaEl: pv,
        draw: (r) => {
          const scale = 100 / N;
          pv.style.width = (r.w * scale) + "%";
          pv.style.height = (r.h * scale) + "%";
          pv.style.transform = `translate3d(${(r.dx / N) * 100}%, ${(r.dy / N) * 100}%, 0)`;
        },
        onSave: async (r, z, x, y) => {
          const nw = img.naturalWidth || 360, nh = img.naturalHeight || 360;
          if (nw === nh && z <= 1.01 && Math.abs(x) < 1 && Math.abs(y) < 1 && file.size <= 4 * 1024 * 1024) {
            URL.revokeObjectURL(url);
            return file;
          }
          const OUT = 224, ratio = OUT / N;
          const cv = document.createElement("canvas"); cv.width = OUT; cv.height = OUT;
          const ctx = cv.getContext("2d", { willReadFrequently: true });
          const rawBuf = await file.arrayBuffer();
          const rgbaFrames = [];
          const pushFrame = (srcCanvas, delay) => {
            ctx.fillStyle = "#000"; ctx.fillRect(0, 0, OUT, OUT);
            ctx.drawImage(srcCanvas, r.dx * ratio, r.dy * ratio, r.w * ratio, r.h * ratio);
            rgbaFrames.push({ rgba: new Uint8ClampedArray(ctx.getImageData(0, 0, OUT, OUT).data), delay: delay || 90 });
          };
          let usedNative = false;
          if (typeof ImageDecoder === "function") {
            try {
              if (await ImageDecoder.isTypeSupported("image/gif")) {
                const dec = new ImageDecoder({ data: rawBuf.slice(0), type: "image/gif" });
                await dec.tracks.ready;
                const count = dec.tracks.selectedTrack ? dec.tracks.selectedTrack.frameCount : 1;
                const step = count > 72 ? Math.ceil(count / 72) : 1;
                for (let i = 0; i < count; i += step) {
                  const res = await dec.decode({ frameIndex: i });
                  const ms = Math.max(30, Math.round(((res.image.duration || 90000) / 1000) * step));
                  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, OUT, OUT);
                  ctx.drawImage(res.image, r.dx * ratio, r.dy * ratio, r.w * ratio, r.h * ratio);
                  rgbaFrames.push({ rgba: new Uint8ClampedArray(ctx.getImageData(0, 0, OUT, OUT).data), delay: ms });
                  try { res.image.close(); } catch (e) {}
                  if (i % 6 === 5) await new Promise((t) => setTimeout(t, 0));
                }
                try { dec.close(); } catch (e) {}
                usedNative = rgbaFrames.length > 0;
              }
            } catch (e) { rgbaFrames.length = 0; }
          }
          if (!usedNative) {
            const parsed = decodeGifBinary(new Uint8Array(rawBuf));
            const step = parsed.length > 72 ? Math.ceil(parsed.length / 72) : 1;
            for (let i = 0; i < parsed.length; i += step) {
              pushFrame(parsed[i].src, (parsed[i].delay || 90) * step);
              if (i % 6 === 5) await new Promise((t) => setTimeout(t, 0));
            }
          }
          URL.revokeObjectURL(url);
          if (!rgbaFrames.length) return file;
          const outBlob = encodeAnimatedGif(OUT, OUT, rgbaFrames);
          return new File([outBlob], "avatar.gif", { type: "image/gif" });
        },
      }).then((res) => { if (!res) URL.revokeObjectURL(url); resolve(res); }, (err) => { URL.revokeObjectURL(url); reject(err); });
    };
    img.src = url;
  });
  const pickFile = (accept, done) => {
    const input = document.createElement("input");
    input.type = "file"; input.accept = accept; input.hidden = true;
    const cleanup = () => { if (input.isConnected) input.remove(); };
    input.addEventListener("change", () => { const f = input.files && input.files[0]; cleanup(); if (f) done(f); });
    input.addEventListener("cancel", cleanup);
    document.body.appendChild(input);
    input.click();
  };
  App.pickAvatar = () => {
    if (App.openAvatarPicker) { App.openAvatarPicker({ prefix: "avatar" }); return; }
    pickFile("image/*", async (f) => {
      try {
        const up = await App.prepareAvatarUpload(f, "avatar"); if (!up) return;
        await api.upload(up.path, up.file, up.contentType);
        S.user = { ...S.user, ...(await api.patch("/users/me", { avatar_path: up.path })) };
        toast("Profile picture updated"); App.route();
      } catch (e) { fail(e, "Couldn't update your picture"); }
    });
  };

  // ============================================================ 4. channels: FAB, pictures, group stories, persisted settings
  const DEFAULT_CH_SETTINGS = {
    public_channel: true,
    profile_privacy: true,
    group_reactions: true,
    disappearing_sec: 0,
    restricted_chat: false,
    muted: false,
    media_visibility: "default",
    chat_lock: false,
    restricted_local: false,
  };
  const chSetKey = (cid) => "loka_ch_settings:" + ((S.user && S.user.id) || "anon") + ":" + cid;
  const chatCosKey = (cid) => "loka_v28_chat_cos_" + cid;
  const readChatCos = (cid) => {
    if (!cid) return {};
    try { return JSON.parse(localStorage.getItem(chatCosKey(cid)) || "{}") || {}; }
    catch (e) { return {}; }
  };
  const writeChatCos = (cid, patch) => {
    if (!cid || !patch || typeof patch !== "object") return {};
    const cur = readChatCos(cid);
    const next = { ...cur, _at: Date.now() };
    if (patch.avatar_decor_id !== undefined) next.avatar_decor_id = patch.avatar_decor_id || null;
    if (patch.banner_id !== undefined) next.banner_id = patch.banner_id || null;
    try { localStorage.setItem(chatCosKey(cid), JSON.stringify(next)); } catch (e) { /* ignore */ }
    return next;
  };
  const readChLocal = (cid) => {
    try { return JSON.parse(localStorage.getItem(chSetKey(cid)) || "{}") || {}; }
    catch (e) { return {}; }
  };
  const writeChLocal = (cid, obj) => {
    try { localStorage.setItem(chSetKey(cid), JSON.stringify(obj)); } catch (e) { /* ignore */ }
    try {
      if (obj.muted || obj.restricted_local) localStorage.setItem("loka_mute:" + cid, "1");
      else localStorage.removeItem("loka_mute:" + cid);
    } catch (e) { /* ignore */ }
  };

  let meta = new Map(), metaFor = "", metaAt = 0, busy = false;
  function syncChatFromMeta(item) {
    if (!item) return;
    const local = readChLocal(item.id);
    const cachedCos = readChatCos(item.id);
    const merged = { ...DEFAULT_CH_SETTINGS, ...local, ...(item.settings || {}) };
    if (localStorage.getItem("loka_mute:" + item.id) && item.settings && item.settings.muted === undefined) merged.muted = true;
    const avId = item.avatar_decor_id !== undefined
      ? (item.avatar_decor_id || null)
      : (item.settings && item.settings.avatar_decor_id !== undefined ? (item.settings.avatar_decor_id || null) : cachedCos.avatar_decor_id);
    const bnId = item.banner_id !== undefined
      ? (item.banner_id || null)
      : (item.settings && item.settings.banner_id !== undefined ? (item.settings.banner_id || null) : cachedCos.banner_id);
    if (avId !== undefined) { item.avatar_decor_id = avId; merged.avatar_decor_id = avId || ""; }
    if (bnId !== undefined) { item.banner_id = bnId; merged.banner_id = bnId || ""; }
    if (avId !== undefined || bnId !== undefined) {
      writeChatCos(item.id, {
        ...(avId !== undefined ? { avatar_decor_id: avId } : {}),
        ...(bnId !== undefined ? { banner_id: bnId } : {}),
      });
    }
    item.settings = merged;
    writeChLocal(item.id, merged);
    const chat = (S.chats || []).find((c) => c.id === item.id);
    if (chat) {
      if (item.title) chat.title = item.title;
      if (typeof item.description === "string") chat.description = item.description;
      if (item.avatar_url) chat.avatar_url = item.avatar_url;
      if (item.member_count) chat.member_count = item.member_count;
      if (item.created_at && !chat.created_at) chat.created_at = item.created_at;
      if (avId !== undefined) chat.avatar_decor_id = avId;
      if (bnId !== undefined) chat.banner_id = bnId;
    }
  }
  function loadMeta(force) {
    if (busy) return force ? busy.then(() => loadMeta(true), () => loadMeta(true)) : busy;   // v25.6: callers can await the load in flight
    if (!S.user || (!force && metaFor === S.user.id && Date.now() - metaAt < 45000)) return Promise.resolve();
    const uid = S.user.id;
    busy = api.get("/v25/channels/meta")
      .then((r) => {
        metaAt = Date.now(); metaFor = uid;
        const items = r.items || [];
        Object.entries(r.cleared || {}).forEach(([cid, at]) => { if (setClearedAt(uid, cid, at) && App.applyCutoff) App.applyCutoff(cid); });
        items.forEach(syncChatFromMeta);
        meta = new Map(items.map((c) => [c.id, c]));
        paint();
        if (App.refreshCosmetics) App.refreshCosmetics();
      })
      .catch((e) => console.warn("v25 channels", e))
      .finally(() => { busy = false; });
    return busy;
  }
  App.channelMeta = {
    get: (id) => meta.get(id) || null,
    refresh: () => loadMeta(true),
    getCosmetics: (id) => readChatCos(id),
    setCosmetics: (id, patch) => {
      const next = writeChatCos(id, patch);
      const item = meta.get(id);
      if (item) {
        if (patch.avatar_decor_id !== undefined) item.avatar_decor_id = next.avatar_decor_id;
        if (patch.banner_id !== undefined) item.banner_id = next.banner_id;
        if (item.settings) {
          if (patch.avatar_decor_id !== undefined) item.settings.avatar_decor_id = next.avatar_decor_id || "";
          if (patch.banner_id !== undefined) item.settings.banner_id = next.banner_id || "";
        }
      }
      const chat = (S.chats || []).find((c) => c.id === id);
      if (chat) {
        if (patch.avatar_decor_id !== undefined) chat.avatar_decor_id = next.avatar_decor_id;
        if (patch.banner_id !== undefined) chat.banner_id = next.banner_id;
      }
      return next;
    },
    getSettings: (id) => {
      const m = meta.get(id);
      const local = readChLocal(id);
      const cos = readChatCos(id);
      let muteLs = false;
      try { muteLs = !!localStorage.getItem("loka_mute:" + id); } catch (e) { /* ignore */ }
      return {
        ...DEFAULT_CH_SETTINGS,
        ...(cos.avatar_decor_id ? { avatar_decor_id: cos.avatar_decor_id } : {}),
        ...(cos.banner_id ? { banner_id: cos.banner_id } : {}),
        ...local,
        ...(m && m.settings ? m.settings : {}),
        ...(m && m.avatar_decor_id !== undefined ? { avatar_decor_id: m.avatar_decor_id || "" } : {}),
        ...(m && m.banner_id !== undefined ? { banner_id: m.banner_id || "" } : {}),
        ...(muteLs && (!m || !m.settings || m.settings.muted === undefined) ? { muted: true } : {}),
      };
    },
    async updateSettings(id, patch) {
      const prev = App.channelMeta.getSettings(id);
      const prevCos = readChatCos(id);
      const next = { ...prev, ...patch };
      writeChLocal(id, next);
      if (patch.avatar_decor_id !== undefined || patch.banner_id !== undefined) writeChatCos(id, patch);
      let item = meta.get(id);
      if (item) {
        item.settings = next;
        if (typeof patch.title === "string") item.title = patch.title;
        if (typeof patch.description === "string") item.description = patch.description;
        if (patch.avatar_decor_id !== undefined) item.avatar_decor_id = patch.avatar_decor_id || null;
        if (patch.banner_id !== undefined) item.banner_id = patch.banner_id || null;
      }
      const chat = (S.chats || []).find((c) => c.id === id);
      if (chat) {
        if (typeof patch.title === "string") chat.title = patch.title;
        if (typeof patch.description === "string") chat.description = patch.description;
        if (patch.avatar_decor_id !== undefined) chat.avatar_decor_id = patch.avatar_decor_id || null;
        if (patch.banner_id !== undefined) chat.banner_id = patch.banner_id || null;
      }
      try {
        const res = await api.patch(`/v25/channels/${encodeURIComponent(id)}/settings`, patch);
        if (res && (res.settings || res.avatar_decor_id !== undefined || res.banner_id !== undefined)) {
          const confirmed = { ...next, ...(res.settings || {}) };
          if (res.avatar_decor_id !== undefined) confirmed.avatar_decor_id = res.avatar_decor_id || "";
          if (res.banner_id !== undefined) confirmed.banner_id = res.banner_id || "";
          writeChLocal(id, confirmed);
          if (confirmed.avatar_decor_id !== undefined || confirmed.banner_id !== undefined) {
            writeChatCos(id, {
              ...(confirmed.avatar_decor_id !== undefined ? { avatar_decor_id: confirmed.avatar_decor_id || null } : {}),
              ...(confirmed.banner_id !== undefined ? { banner_id: confirmed.banner_id || null } : {}),
            });
          }
          if (item) {
            item.settings = confirmed;
            if (typeof res.title === "string") item.title = res.title;
            if (typeof res.description === "string") item.description = res.description;
            if (confirmed.avatar_decor_id !== undefined) item.avatar_decor_id = confirmed.avatar_decor_id || null;
            if (confirmed.banner_id !== undefined) item.banner_id = confirmed.banner_id || null;
          }
          if (chat) {
            if (typeof res.title === "string") chat.title = res.title;
            if (typeof res.description === "string") chat.description = res.description;
            if (confirmed.avatar_decor_id !== undefined) chat.avatar_decor_id = confirmed.avatar_decor_id || null;
            if (confirmed.banner_id !== undefined) chat.banner_id = confirmed.banner_id || null;
          }
        }
        return res;
      } catch (e) {
        // Revert group-wide admin-only failures while keeping local device settings if needed
        if (e && (e.status === 403 || e.status === 422)) {
          writeChLocal(id, prev);
          writeChatCos(id, { avatar_decor_id: prevCos.avatar_decor_id ?? null, banner_id: prevCos.banner_id ?? null });
          if (item) item.settings = prev;
        }
        throw e;
      }
    },
    pickAvatar: (id, onDone) => {
      const uploadChatPic = async (f) => {
        const up = await App.prepareAvatarUpload(f, "channel"); if (!up) return false;
        await api.upload(up.path, up.file, up.contentType);
        const r = await api.put(`/v25/channels/${encodeURIComponent(id)}/avatar`, { path: up.path });
        const item = meta.get(id);
        if (item && r && r.avatar_url) item.avatar_url = r.avatar_url;
        const chat = (S.chats || []).find((c) => c.id === id);
        if (chat && r && r.avatar_url) chat.avatar_url = r.avatar_url;
        toast("Picture updated");
        await loadMeta(true);
        if (onDone) onDone(r && r.avatar_url);
        return true;
      };
      if (App.openAvatarPicker) { App.openAvatarPicker({ prefix: "channel", onUpload: uploadChatPic }); return; }
      pickFile("image/*", (f) => uploadChatPic(f).catch((e) => fail(e, "Couldn't update the picture")));
    },
    addStory: (id) => pickFile("image/*,video/*", (f) => publish(id, f, true)),
  };
  const fab = document.createElement("button");
  fab.type = "button"; fab.className = "v25-fab"; fab.hidden = true;
  fab.setAttribute("aria-label", "Create channel");
  fab.innerHTML = svg('<path d="M12 5v14M5 12h14"/>');
  fab.addEventListener("click", () => App.actions["new-channel"]());
  document.body.appendChild(fab);

  function openStories(c) {
    let i = 0, timer = 0;
    const el = document.createElement("div");
    el.className = "v25-full"; el.dataset.noswipe = "";
    const close = () => { clearTimeout(timer); el.remove(); window.removeEventListener("hashchange", close); };
    const show = () => {
      clearTimeout(timer);
      const s = c.stories[i]; if (!s) { close(); return; }
      el.innerHTML = (s.mime.startsWith("video/") ? `<video src="${esc(s.url)}" autoplay playsinline></video>` : `<img src="${esc(s.url)}" alt="">`)
        + `<button type="button" class="v25-round v25-x" aria-label="Close">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button>`;
      const v = $("video", el);
      if (v) v.addEventListener("ended", () => { i++; show(); }); else timer = setTimeout(() => { i++; show(); }, 5000);
    };
    el.addEventListener("click", (e) => { if (e.target.closest(".v25-x")) close(); else { i++; show(); } });
    window.addEventListener("hashchange", close);
    document.body.appendChild(el); show();
  }
  function dress(av, c) {
    if (!av) return;
    if (c.avatar_url && av.dataset.v25 !== c.avatar_url) {
      av.dataset.v25 = c.avatar_url;
      const img = $("img.v25-pic", av) || $("img:not(.v27-decor-img):not(.v27-av-svg)", av);
      if (img) {
        img.className = "v25-pic";
        img.src = c.avatar_url;
      } else {
        const decors = $$(".v27-av-svg, .v27-decor-img", av);
        av.innerHTML = `<img class="v25-pic" src="${esc(c.avatar_url)}" alt="">`;
        decors.forEach((d) => av.appendChild(d));
      }
    }
    av.classList.toggle("v25-ring", c.stories.length > 0);
  }
  function paint() {
    // v25.4 #2: FAB only shows on the Messages list, Channels sub-tab, when the messages pane is actually visible.
    const pane = $('[data-pane="messages"]');
    const onMessages = document.body.dataset.route === "messages"
      && !document.body.classList.contains("in-chat")
      && pane && pane.offsetParent !== null;
    const onChannels = S.msgTab === "channels"
      || !!document.querySelector('[data-pane="messages"] [data-v17tab="channels"].on')
      || !!document.querySelector('[data-pane="messages"] #msg-tabs button.active[data-tab="channels"]');
    fab.hidden = !(S.user && onMessages && onChannels);
    if (!S.user || metaFor !== S.user.id) return;
    $$('[data-action="open-chat"][data-id]').forEach((row) => { const c = meta.get(row.dataset.id); if (c) dress($(".avatar", row), c); });
    const info = $('.conv-head [data-action="chat-info"]'), open = info && meta.get(info.dataset.id);
    if (open) {
      const av = $(".conv-head .avatar"); dress(av, open);
      const chat = chatOf(open.id);
      const sub = $(".conv-head .conv-title small, .conv-head .grow small");
      if (chat && chat.type !== "direct" && sub && !sub.textContent.trim()) {
        const cnt = open.member_count || chat.member_count || (chat.members && chat.members.length) || 1;
        sub.textContent = chat.type === "channel"
          ? `${App.num ? App.num(cnt).replace(/\.0([KM])$/, "$1") : cnt} ${cnt === 1 ? "follower" : "followers"}`
          : `${cnt} ${cnt === 1 ? "member" : "members"}`;
      }
    }
    const list = $("#v17-list");
    if (!list) return;
    let bar = $("#v25-stories");
    const live = Array.from(meta.values()).filter((c) => c.stories.length);
    const key = live.map((c) => c.id + c.stories.length + c.avatar_url).join();
    if (!bar) { bar = document.createElement("div"); bar.id = "v25-stories"; bar.className = "v25-stories hscroll"; bar.dataset.noswipe = ""; list.before(bar); }
    if (bar.dataset.key !== key) {
      bar.dataset.key = key;
      bar.innerHTML = live.map((c) => `<button type="button" data-c="${esc(c.id)}"><span class="v25-ring">${c.avatar_url ? `<img class="v25-pic" src="${esc(App.cdnUrl ? App.cdnUrl(c.avatar_url) : c.avatar_url)}" alt="" loading="lazy" decoding="async">` : svg('<path d="M5 9h15M4 15h15M10 3 8 21M16 3l-2 18"/>')}</span><small>${esc(c.title)}</small></button>`).join("");
      bar.onclick = (e) => { const b = e.target.closest("[data-c]"); if (b) openStories(meta.get(b.dataset.c)); };
    }
    if (bar.hidden !== !live.length) bar.hidden = !live.length;
  }

  async function publish(id, file, story) {
    try {
      let blob = file;
      if (!story) { blob = await App.cropImage(file); if (!blob) return; }
      if (!(App.isGifFile && App.isGifFile(blob)) && (!blob.type || blob.type.startsWith("image/")) && App.toWebp) {
        blob = await App.toWebp(blob, { maxEdge: 1600, quality: 0.84 });
      }
      if (blob.size > 25 * 1024 * 1024) throw new Error("Files can be up to 25 MB");
      const mime = blob.type || "image/webp", ext = mime === "image/webp" ? "webp" : (mime.split("/")[1] || "jpg").replace(/[^a-z0-9]/g, "").slice(0, 5);
      const path = `${S.user.id}/channel-${Date.now()}.${ext}`;
      await api.upload(path, blob, mime);
      if (story) await api.post(`/v25/channels/${id}/stories`, { path, mime });
      else await api.put(`/v25/channels/${id}/avatar`, { path });
      toast(story ? "Story posted" : "Picture updated"); loadMeta(true);
    } catch (e) { fail(e, "Couldn't upload"); }
  }
  const P_CLEAR = '<svg class="ic" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
  // one-sided cutoff: only messages with created_at > cleared_at render for this user
  const clearedKey = (uid, cid) => "loka_cleared_" + uid + "_" + cid;
  const getClearedAt = (uid, cid) => {
    try {
      const a = localStorage.getItem(clearedKey(uid, cid)) || "", b = localStorage.getItem("loka_chat_cleared:" + uid + ":" + cid) || "";
      return (Date.parse(b) || 0) > (Date.parse(a) || 0) ? b : a;
    } catch (e) { return ""; }
  };
  function setClearedAt(uid, cid, at) {   // only ever moves forward
    if (!((Date.parse(at) || 0) > (Date.parse(getClearedAt(uid, cid)) || 0))) return false;
    try { localStorage.setItem(clearedKey(uid, cid), at); } catch (e) { return false; }
    return true;
  }
  App.clearedAt = (cid) => (S.user ? getClearedAt(S.user.id, cid) : "");
  function clearLocalChatData(uid, cid, at) {
    setClearedAt(uid, cid, at);
    try { localStorage.removeItem("loka_callcards:" + cid); } catch (e) { /* ignore */ }
    try { localStorage.removeItem("loka_v21_sys:" + uid + ":" + cid); } catch (e) { /* ignore */ }
    try {
      const raw = localStorage.getItem("loka_chat_cache_v12");
      if (raw) {
        const cache = JSON.parse(raw);
        if (cache && cache.uid === uid) {
          if (cache.msgs) cache.msgs[cid] = [];
          if (Array.isArray(cache.chats)) {
            const c = cache.chats.find((x) => x && x.id === cid);
            if (c) c.last_message = null;
          }
          localStorage.setItem("loka_chat_cache_v12", JSON.stringify(cache));
        }
      }
    } catch (e) { /* ignore */ }
    App.cacheDrop("chats", "msgs:" + cid);
  }
  const origApiGet = api.get;
  api.get = async function (path) {
    const r = await origApiGet.apply(this, arguments);
    const uid = S.user && S.user.id;
    if (!uid || !r) return r;
    const msgMatch = /^\/chats\/([^/?]+)\/messages/.exec(String(path));
    if (msgMatch && Array.isArray(r.messages)) {
      const cut = Date.parse(getClearedAt(uid, decodeURIComponent(msgMatch[1])) || "");
      if (cut) r.messages = r.messages.filter((m) => Date.parse(m.created_at) > cut);
    } else if (/^\/chats(?:\?|$)/.test(String(path)) && Array.isArray(r.chats)) {
      r.chats.forEach((c) => {
        const cut = Date.parse(getClearedAt(uid, c.id) || "");
        if (cut && c.last_message && Date.parse(c.last_message.created_at) <= cut) c.last_message = null;
      });
    }
    return r;
  };
  App.actions["v25-clear-chat"] = async (el) => {
    const id = el && el.dataset && el.dataset.id;
    const chat = chatOf(id);
    if (!chat || !S.user) return;
    if (!(await App.confirm("Clear chat?", "Messages are cleared for you only. Others still see them.", "Clear", true))) return;
    await App.busy(el, async () => {
      let at = (chat.last_message && chat.last_message.created_at) || new Date().toISOString(), synced = false;
      try {
        const r = await api.post("/v25/chats/" + encodeURIComponent(chat.id) + "/clear", {});
        if (r && r.cleared_at) { at = r.cleared_at; synced = r.persisted !== false; }
      } catch (e) { console.warn("clear chat sync", e); }
      clearLocalChatData(S.user.id, chat.id, at);
      chat.last_message = null;
      chat.pinned_message_id = null;
      App.closeAllModals();
      App.closeDrawers();
      if (App.refreshChats) await App.refreshChats();
      toast(synced ? "Chat cleared" : "Chat cleared on this device");
    });
  };

  const chatInfo = App.actions["chat-info"];
  App.actions["chat-info"] = function (el) {
    const r = chatInfo.apply(this, arguments), id = el && el.dataset && el.dataset.id;
    const drawer = $$(".drawer.info").pop();
    if (drawer && drawer.classList.contains("loka-info-drawer")) return r;
    if (id) {
      loadMeta(true).then(() => {
        if (!drawer || !drawer.isConnected || drawer.classList.contains("loka-info-drawer")) return;
        const c = meta.get(id), chat = chatOf(id), head = $(".info-head", drawer);
        if (!head) return;
        if (c) dress($(".avatar", head), c);
        const canManage = (c && c.can_manage) || canEditChat(chat);
        if (!canManage || $(".v25-manage", drawer)) return;
        const row = document.createElement("div");
        row.className = "v25-manage";
        row.innerHTML = '<button type="button" class="btn sm" data-k="pic">Change picture</button><button type="button" class="btn sm" data-k="story">Add story</button>';
        row.addEventListener("click", (e) => {
          const b = e.target.closest("[data-k]"); if (!b) return;
          const k = b.dataset.k;
          pickFile(k === "pic" ? "image/*" : "image/*,video/*", (f) => publish(id, f, k === "story"));
        });
        head.after(row);
      });
    }
    return r;
  };
  const P_BELL = svg('<path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 5.5 2.5 7 2.5 7H4s2.5-1.5 2.5-7z"/><path d="M10.2 20a2 2 0 0 0 3.6 0"/>');
  const P_CLOCK = svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>');
  const P_LOCK = svg('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>');
  const P_AV = svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="10" r="2.6"/><path d="M7.5 17.5a5.5 5.5 0 0 1 9 0"/>');
  const P_NP = svg('<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M7 10h6M7 14h9"/>');
  const P_CHEV = svg('<path d="m9 6 6 6-6 6"/>');
  const P_BLOCK = svg('<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>');
  const P_FLAG = svg('<path d="M5 21V4h12l-2 4 2 4H5"/>');
  const P_EYE = svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5h.01"/>');
  const P_PALETTE = svg('<path d="M12 3a9 9 0 1 0 0 18c2.6 0 1.4-3.4 3.4-4.6 1.6-1 5.6.4 5.6-4.4a9 9 0 0 0-9-9z"/><circle cx="8.5" cy="10.5" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="10.5" r="1" fill="currentColor" stroke="none"/>');
  const P_SEASON = svg('<path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93 4.93 19.07"/>');

  // ============================================================ 5b. Auto Location + Date Seasonal Chat Effects (Settings & activity controlled)
  const SEASON_ON_KEY = "loka_season_fx_enabled";
  const SEASON_MODE_KEY = "loka_season_fx_mode";
  const SEASONS = [
    { id: "winter", label: "Winter — Snowfall", desc: "Crisp rotating 6-point snowflake crystals", ico: P_SEASON },
    { id: "spring", label: "Spring — Soft Wind", desc: "Delicate blossom petals & curved spring leaves", ico: svg('<path d="M3 8h11a2.5 2.5 0 1 0-2.5-2.5M3 12h15a2.5 2.5 0 1 1-2.5 2.5M3 16h8a2 2 0 1 1-2 2"/>') },
    { id: "monsoon", label: "Monsoon — Rain", desc: "Sleek tapered diagonal raindrops", ico: svg('<path d="M4 14.5A4.5 4.5 0 0 1 8.2 7a5.5 5.5 0 0 1 10.6 1.5A3.5 3.5 0 0 1 19.5 15"/><path d="m9 17-1.5 4M13.5 17 12 21M17.5 17 16 21"/>') },
    { id: "autumn", label: "Autumn — Falling Leaves", desc: "Warm amber & crimson tumbling maple leaves", ico: svg('<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.8-5.4 5.1-6.7C9.5 13.3 12 12 13 10"/>') },
  ];
  const SEASON_IDS = new Set(SEASONS.map((s) => s.id));
  const SEASON_MODES = new Set(["auto", ...SEASONS.map((s) => s.id)]);
  const SOUTH_TZ_RX = /^(?:Australia|Antarctica)\/|^Pacific\/(?:Auckland|Chatham|Fiji|Guadalcanal|Noumea|Pago_Pago|Port_Moresby|Tahiti|Tongatapu|Apia|Norfolk|Niue|Pitcairn|Rarotonga|Wallis)|^America\/(?:Argentina|Buenos_Aires|Catamarca|Cordoba|Jujuy|La_Rioja|Mendoza|Rio_Gallegos|Salta|San_Juan|San_Luis|Tucuman|Ushuaia|Asuncion|Campo_Grande|Cuiaba|La_Paz|Lima|Montevideo|Porto_Velho|Punta_Arenas|Rio_Branco|Santiago|Sao_Paulo|Araguaina|Bahia|Fortaleza|Maceio|Noronha|Recife|Santarem)|^Africa\/(?:Blantyre|Brazzaville|Bujumbura|Gaborone|Harare|Johannesburg|Kigali|Kinshasa|Luanda|Lubumbashi|Lusaka|Maputo|Maseru|Mbabane|Windhoek)|^Indian\/(?:Antananarivo|Christmas|Cocos|Comoro|Kerguelen|Mauritius|Mayotte|Reunion)|^Atlantic\/(?:South_Georgia|St_Helena|Stanley)/i;

  function detectAutoSeason(now = new Date()) {
    let tz = "";
    try { tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || "").trim(); } catch (e) { tz = ""; }
    const south = SOUTH_TZ_RX.test(tz);
    const m = now.getMonth();
    const eff = south ? (m + 6) % 12 : m;
    const season = (eff === 11 || eff <= 1) ? "winter"
      : (eff >= 2 && eff <= 4) ? "spring"
      : (eff >= 5 && eff <= 8) ? "monsoon"
      : "autumn";
    const meta = SEASONS.find((s) => s.id === season) || SEASONS[0];
    return { season, meta, tz: tz || "Local time", hemisphere: south ? "Southern Hemisphere" : "Northern Hemisphere" };
  }
  const isSeasonEnabled = () => { try { return localStorage.getItem(SEASON_ON_KEY) !== "0"; } catch (e) { return true; } };
  const getSeasonMode = () => { try { const v = localStorage.getItem(SEASON_MODE_KEY) || "auto"; return SEASON_MODES.has(v) ? v : "auto"; } catch (e) { return "auto"; } };
  const resolveSeasonState = () => {
    const enabled = isSeasonEnabled(), mode = getSeasonMode(), auto = detectAutoSeason();
    const season = !enabled ? "none" : (mode === "auto" ? auto.season : mode);
    const meta = SEASONS.find((s) => s.id === season) || null;
    return { enabled, mode, season, meta, auto };
  };
  const setSeasonEnabled = (on) => {
    try { localStorage.setItem(SEASON_ON_KEY, on ? "1" : "0"); } catch (e) {}
    syncSeasonFx();
    return isSeasonEnabled();
  };
  const setSeasonMode = (mode) => {
    const val = SEASON_MODES.has(mode) ? mode : "auto";
    try {
      localStorage.setItem(SEASON_MODE_KEY, val);
      localStorage.setItem(SEASON_ON_KEY, "1");
    } catch (e) {}
    syncSeasonFx();
    return val;
  };
  const getChatSeason = () => resolveSeasonState().season;
  const seasonLabel = () => {
    const st = resolveSeasonState();
    return st.enabled && st.meta ? st.meta.label : "Off";
  };

  const seasonFxState = { raf: 0, canvas: null, ctx: null, season: "none", w: 0, h: 0, dpr: 1, lastTs: 0, items: [], streams: [], ro: null };

  function seedSeasonParticles(season, w, h) {
    const items = [], streams = [];
    const clampNum = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    if (season === "winter") {
      const count = Math.min(34, Math.max(16, Math.round((w * h) / 19000)));
      for (let i = 0; i < count; i++) {
        const depth = Math.random();
        items.push({
          x: Math.random() * w,
          y: Math.random() * h,
          r: clampNum(3.1 + depth * 2.8, 3.1, 5.9),
          vy: 14 + depth * 18,
          vx: (Math.random() - 0.5) * 9,
          swayAmp: 7 + Math.random() * 10,
          swayFreq: 0.45 + Math.random() * 0.65,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.72,
          alpha: 0.18 + depth * 0.28,
        });
      }
    } else if (season === "monsoon") {
      const count = Math.min(48, Math.max(24, Math.round((w * h) / 14000)));
      for (let i = 0; i < count; i++) {
        const depth = Math.random();
        items.push({
          x: Math.random() * (w + 110),
          y: Math.random() * h,
          len: clampNum(11 + depth * 8, 11, 19),
          vy: 235 + depth * 145,
          vx: -46 - depth * 24,
          lw: 0.85 + depth * 0.45,
          alpha: 0.14 + depth * 0.17,
        });
      }
    } else if (season === "autumn") {
      const palette = ["#F59E0B", "#EA580C", "#DC2626", "#E11D48", "#D97706"];
      const count = Math.min(20, Math.max(10, Math.round((w * h) / 32000)));
      for (let i = 0; i < count; i++) {
        const depth = Math.random();
        items.push({
          x: Math.random() * w,
          y: Math.random() * h,
          size: clampNum(6.2 + depth * 4.2, 6.2, 10.4),
          vy: 16 + depth * 15,
          vx: (Math.random() - 0.42) * 14,
          swayAmp: 12 + Math.random() * 14,
          swayFreq: 0.65 + Math.random() * 0.65,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 1.15,
          tilt: Math.random() * Math.PI * 2,
          vtilt: 0.9 + Math.random() * 1.1,
          col: palette[i % palette.length],
          alpha: 0.24 + depth * 0.26,
        });
      }
    } else if (season === "spring") {
      const petals = ["#FBCFE8", "#F9A8D4", "#FCE7F3", "#FDF2F8"];
      const leaves = ["#86EFAC", "#6EE7B7", "#A7F3D0"];
      const count = Math.min(18, Math.max(9, Math.round((w * h) / 38000)));
      for (let i = 0; i < count; i++) {
        const depth = Math.random();
        const isLeaf = i % 3 === 2;
        items.push({
          x: Math.random() * w,
          y: Math.random() * h,
          kind: isLeaf ? "leaf" : "petal",
          size: clampNum(isLeaf ? (5.5 + depth * 3.5) : (4.8 + depth * 3.2), 4.8, 9.0),
          vx: 26 + depth * 26,
          vy: 7 + depth * 10,
          swayAmp: 7 + Math.random() * 10,
          swayFreq: 0.8 + Math.random() * 0.7,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.95,
          col: isLeaf ? leaves[i % leaves.length] : petals[i % petals.length],
          alpha: 0.22 + depth * 0.26,
        });
      }
      for (let i = 0; i < 4; i++) {
        streams.push({
          x: Math.random() * w,
          y: (0.14 + (i / 4) * 0.72) * h + (Math.random() - 0.5) * 24,
          len: 50 + Math.random() * 65,
          vx: 58 + Math.random() * 40,
          amp: 4 + Math.random() * 6,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.03 + Math.random() * 0.04,
        });
      }
    }
    seasonFxState.items = items;
    seasonFxState.streams = streams;
  }

  /** Crisp 6-point vector snowflake crystal (3 intersecting arms + side branches). */
  function drawSnowflake(ctx, r, alpha, rot) {
    ctx.save();
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = "#E0F2FE";
    ctx.lineWidth = Math.max(0.7, r * 0.16);
    ctx.lineCap = "round";
    ctx.beginPath();
    const brPos = r * 0.58;
    const brLen = r * 0.34;
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const ca = Math.cos(a), sa = Math.sin(a);
      ctx.moveTo(0, 0);
      ctx.lineTo(ca * r, sa * r);
      const bx = ca * brPos, by = sa * brPos;
      const a1 = a + 0.62, a2 = a - 0.62;
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a1) * brLen, by + Math.sin(a1) * brLen);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a2) * brLen, by + Math.sin(a2) * brLen);
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Sculpted vector maple/autumn leaf silhouette + crisp center vein. */
  function drawMapleLeaf(ctx, size, col, alpha, rot, tilt) {
    const s = size * 0.62;
    const ySquash = 0.72 + 0.28 * Math.cos(tilt || 0);
    ctx.save();
    ctx.rotate(rot);
    ctx.scale(1, ySquash);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, -s * 1.05);
    ctx.bezierCurveTo(s * 0.18, -s * 0.65, s * 0.26, -s * 0.42, s * 0.52, -s * 0.56);
    ctx.bezierCurveTo(s * 0.64, -s * 0.22, s * 0.92, -s * 0.18, s * 1.02, -s * 0.04);
    ctx.bezierCurveTo(s * 0.78, s * 0.18, s * 0.58, s * 0.24, s * 0.64, s * 0.48);
    ctx.bezierCurveTo(s * 0.34, s * 0.44, s * 0.18, s * 0.52, s * 0.04, s * 0.62);
    ctx.lineTo(s * 0.04, s * 0.95);
    ctx.lineTo(-s * 0.04, s * 0.95);
    ctx.lineTo(-s * 0.04, s * 0.62);
    ctx.bezierCurveTo(-s * 0.18, s * 0.52, -s * 0.34, s * 0.44, -s * 0.64, s * 0.48);
    ctx.bezierCurveTo(-s * 0.58, s * 0.24, -s * 0.78, s * 0.18, -s * 1.02, -s * 0.04);
    ctx.bezierCurveTo(-s * 0.92, -s * 0.18, -s * 0.64, -s * 0.22, -s * 0.52, -s * 0.56);
    ctx.bezierCurveTo(-s * 0.26, -s * 0.42, -s * 0.18, -s * 0.65, 0, -s * 1.05);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = Math.min(1, alpha * 0.65);
    ctx.strokeStyle = "#FEF3C7";
    ctx.lineWidth = Math.max(0.55, s * 0.11);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, s * 0.72);
    ctx.lineTo(0, -s * 0.82);
    ctx.moveTo(0, s * 0.12);
    ctx.lineTo(s * 0.62, -s * 0.05);
    ctx.moveTo(0, s * 0.12);
    ctx.lineTo(-s * 0.62, -s * 0.05);
    ctx.stroke();
    ctx.restore();
  }

  /** Delicate vector sakura blossom petal. */
  function drawBlossomPetal(ctx, size, col, alpha, rot) {
    const s = size * 0.58;
    ctx.save();
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.75);
    ctx.bezierCurveTo(s * 0.88, s * 0.35, s * 0.82, -s * 0.65, s * 0.22, -s * 0.78);
    ctx.lineTo(0, -s * 0.56);
    ctx.lineTo(-s * 0.22, -s * 0.78);
    ctx.bezierCurveTo(-s * 0.82, -s * 0.65, -s * 0.88, s * 0.35, 0, s * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** Sparse curved spring leaf + fine center vein. */
  function drawSpringLeaf(ctx, size, col, alpha, rot) {
    const s = size * 0.56;
    ctx.save();
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s * 0.72, -s * 0.38, s * 0.58, s * 0.55, -s * 0.08, s);
    ctx.bezierCurveTo(-s * 0.54, s * 0.42, -s * 0.48, -s * 0.5, 0, -s);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = Math.min(1, alpha * 0.55);
    ctx.strokeStyle = "#ECFDF5";
    ctx.lineWidth = Math.max(0.5, s * 0.1);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-s * 0.04, s * 0.78);
    ctx.quadraticCurveTo(s * 0.08, 0, 0, -s * 0.74);
    ctx.stroke();
    ctx.restore();
  }

  function stopSeasonFx() {
    if (seasonFxState.raf) {
      cancelAnimationFrame(seasonFxState.raf);
      seasonFxState.raf = 0;
    }
    seasonFxState.lastTs = 0;
  }

  function removeSeasonCanvas() {
    stopSeasonFx();
    if (seasonFxState.ro) { try { seasonFxState.ro.disconnect(); } catch (e) {} seasonFxState.ro = null; }
    if (seasonFxState.canvas && seasonFxState.canvas.parentNode) seasonFxState.canvas.remove();
    seasonFxState.canvas = null;
    seasonFxState.ctx = null;
    seasonFxState.season = "none";
    seasonFxState.w = 0;
    seasonFxState.h = 0;
    seasonFxState.dpr = 1;
    seasonFxState.items = [];
    seasonFxState.streams = [];
  }

  function resizeSeasonCanvas(conv, canvas) {
    const cRect = canvas.getBoundingClientRect();
    const pRect = conv.getBoundingClientRect();
    const rawW = cRect.width > 0 ? cRect.width : pRect.width;
    const rawH = cRect.height > 0 ? cRect.height : pRect.height;
    const w = Math.max(0, Math.round(rawW));
    const h = Math.max(0, Math.round(rawH));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(rawW * dpr));
    const targetH = Math.max(1, Math.round(rawH * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH || w !== seasonFxState.w || h !== seasonFxState.h || dpr !== seasonFxState.dpr) {
      seasonFxState.w = w;
      seasonFxState.h = h;
      seasonFxState.dpr = dpr;
      canvas.width = targetW;
      canvas.height = targetH;
      if (w > 0 && h > 0) seedSeasonParticles(seasonFxState.season, w, h);
    }
  }

  function stepSeasonFx(ts) {
    seasonFxState.raf = 0;
    const { canvas, ctx, season } = seasonFxState;
    if (!canvas || !canvas.isConnected || !ctx || season === "none" || document.visibilityState === "hidden" || document.body.dataset.route !== "messages") {
      return;
    }
    const conv = canvas.parentNode;
    if (!conv || conv.offsetParent === null || !$("#msgs", conv)) return;
    resizeSeasonCanvas(conv, canvas);
    const { w, h, dpr } = seasonFxState;
    if (w <= 0 || h <= 0) {
      seasonFxState.raf = requestAnimationFrame(stepSeasonFx);
      return;
    }

    const dt = seasonFxState.lastTs ? Math.min(0.05, Math.max(0.001, (ts - seasonFxState.lastTs) / 1000)) : 0.016;
    seasonFxState.lastTs = ts;
    const tSec = ts * 0.001;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const items = seasonFxState.items;
    if (season === "winter") {
      for (let i = 0; i < items.length; i++) {
        const p = items[i];
        p.y += p.vy * dt;
        p.x += (p.vx + Math.sin(tSec * p.swayFreq + p.phase) * p.swayAmp) * dt;
        p.rot += p.vrot * dt;
        if (p.y > h + 10) { p.y = -10; p.x = Math.random() * w; }
        if (p.x < -14) p.x = w + 14;
        else if (p.x > w + 14) p.x = -14;
        ctx.save();
        ctx.translate(p.x, p.y);
        drawSnowflake(ctx, p.r, p.alpha, p.rot);
        ctx.restore();
      }
    } else if (season === "monsoon") {
      ctx.lineCap = "round";
      for (let i = 0; i < items.length; i++) {
        const p = items[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y > h + 24 || p.x < -30) {
          p.y = -20 - Math.random() * 40;
          p.x = Math.random() * (w + 140);
        }
        const dx = -p.len * 0.21;
        const dy = p.len;
        // Subtle tapered opacity: faint upper tail -> crisp lower leading streak
        ctx.strokeStyle = "#BAE6FD";
        ctx.globalAlpha = p.alpha * 0.36;
        ctx.lineWidth = Math.max(0.6, p.lw * 0.68);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + dx * 0.56, p.y + dy * 0.56);
        ctx.stroke();

        ctx.strokeStyle = "#E0F2FE";
        ctx.globalAlpha = p.alpha;
        ctx.lineWidth = p.lw;
        ctx.beginPath();
        ctx.moveTo(p.x + dx * 0.42, p.y + dy * 0.42);
        ctx.lineTo(p.x + dx, p.y + dy);
        ctx.stroke();
      }
    } else if (season === "autumn") {
      for (let i = 0; i < items.length; i++) {
        const p = items[i];
        p.y += p.vy * dt;
        p.x += (p.vx + Math.sin(tSec * p.swayFreq + p.phase) * p.swayAmp) * dt;
        p.rot += p.vrot * dt;
        p.tilt = (p.tilt || 0) + (p.vtilt || 1) * dt;
        if (p.y > h + 18) { p.y = -18; p.x = Math.random() * w; }
        if (p.x < -22) p.x = w + 22;
        else if (p.x > w + 22) p.x = -22;
        ctx.save();
        ctx.translate(p.x, p.y);
        drawMapleLeaf(ctx, p.size, p.col, p.alpha, p.rot, p.tilt);
        ctx.restore();
      }
    } else if (season === "spring") {
      const streams = seasonFxState.streams;
      ctx.strokeStyle = "#D1FAE5";
      ctx.lineWidth = 0.75;
      ctx.lineCap = "round";
      for (let i = 0; i < streams.length; i++) {
        const s = streams[i];
        s.x += s.vx * dt;
        if (s.x > w + 40) { s.x = -s.len - 20; s.y = (0.12 + Math.random() * 0.76) * h; }
        ctx.globalAlpha = s.alpha;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.quadraticCurveTo(s.x + s.len * 0.5, s.y + Math.sin(tSec * 1.4 + s.phase) * s.amp, s.x + s.len, s.y);
        ctx.stroke();
      }
      for (let i = 0; i < items.length; i++) {
        const p = items[i];
        p.x += p.vx * dt;
        p.y += (p.vy + Math.sin(tSec * p.swayFreq + p.phase) * p.swayAmp) * dt;
        p.rot += p.vrot * dt;
        if (p.x > w + 18) { p.x = -18; p.y = Math.random() * h; }
        if (p.y > h + 18) { p.y = -12; p.x = Math.random() * w; }
        else if (p.y < -18) p.y = h + 12;
        ctx.save();
        ctx.translate(p.x, p.y);
        if (p.kind === "leaf") drawSpringLeaf(ctx, p.size, p.col, p.alpha, p.rot);
        else drawBlossomPetal(ctx, p.size, p.col, p.alpha, p.rot);
        ctx.restore();
      }
    }

    ctx.globalAlpha = 1;
    seasonFxState.raf = requestAnimationFrame(stepSeasonFx);
  }

  function activeOpenChatId() {
    const comp = $("#composer");
    if (comp && comp.dataset && comp.dataset.id) return comp.dataset.id;
    const info = $('.conv-head [data-action="chat-info"]');
    if (info && info.dataset && info.dataset.id) return info.dataset.id;
    const m = /^#\/messages\/([^/?]+)/.exec(location.hash || "");
    return m ? decodeURIComponent(m[1]) : "";
  }

  function syncSeasonFx(forceChatId, targetConv) {
    const conv = targetConv || $("#conv");
    const route = document.body.dataset.route;
    if (!conv || !$("#msgs", conv) || route !== "messages" || document.visibilityState === "hidden" || conv.offsetParent === null) {
      stopSeasonFx();
      if (!conv || !$("#msgs", conv)) removeSeasonCanvas();
      return;
    }
    const cid = forceChatId || activeOpenChatId();
    const season = getChatSeason(cid);
    conv.dataset.season = season;
    if (season === "none") {
      removeSeasonCanvas();
      return;
    }
    let canvas = $(".v25-season-fx", conv);
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.className = "v25-season-fx";
      canvas.setAttribute("aria-hidden", "true");
      conv.prepend(canvas);
    }
    const seasonChanged = seasonFxState.season !== season || seasonFxState.canvas !== canvas;
    seasonFxState.canvas = canvas;
    seasonFxState.ctx = canvas.getContext("2d");
    seasonFxState.season = season;
    if (!seasonFxState.ro && typeof ResizeObserver === "function") {
      seasonFxState.ro = new ResizeObserver(() => {
        if (seasonFxState.canvas && seasonFxState.canvas.parentNode) resizeSeasonCanvas(seasonFxState.canvas.parentNode, seasonFxState.canvas);
      });
      seasonFxState.ro.observe(conv);
    }
    resizeSeasonCanvas(conv, canvas);
    if (seasonChanged && seasonFxState.w > 0 && seasonFxState.h > 0) {
      seedSeasonParticles(season, seasonFxState.w, seasonFxState.h);
    }
    if (!seasonFxState.raf) {
      seasonFxState.lastTs = 0;
      seasonFxState.raf = requestAnimationFrame(stepSeasonFx);
    }
  }
  App.syncSeasonFx = syncSeasonFx;
  App.getChatSeason = getChatSeason;
  App.seasonLabel = seasonLabel;
  App.seasonalFx = {
    SEASONS,
    isEnabled: isSeasonEnabled,
    setEnabled: setSeasonEnabled,
    getMode: getSeasonMode,
    setMode: setSeasonMode,
    detectAuto: detectAutoSeason,
    resolved: resolveSeasonState,
    sync: syncSeasonFx,
  };
  document.addEventListener("visibilitychange", () => syncSeasonFx());
  window.addEventListener("resize", () => {
    const conv = $("#conv");
    if (conv && $(".v25-season-fx", conv)) resizeSeasonCanvas(conv, $(".v25-season-fx", conv));
  });
  // ============================================================ 5c. Default Aurora Video Still Frame + Unified 3-Col Wallpaper Picker & Auto Bubble Colors
  const AURORA_STILL_KEY = "loka_aurora_still_v1";
  const AURORA_VIDEO_SRC = "assets/splash-aurora-16x9.mp4";
  const WALL_KEY = (id) => "loka_chat_wall:" + id;
  const WALLPAPER_FILES = [
    "assets/wallpapers/ahmetyuksek-curved-road-10072702_1920.jpg",
    "assets/wallpapers/arttower-forest-56930_1920.jpg",
    "assets/wallpapers/gab-rysia-autumn-10592325_1920.jpg",
    "assets/wallpapers/geralt-autumn-111315_1920.jpg",
    "assets/wallpapers/heungsoon-magnolia-4956533_1920.jpg",
    "assets/wallpapers/kanenori-landscape-9802950_1920.jpg",
    "assets/wallpapers/leonhard_niederwimmer-path-8357201_1920.jpg",
    "assets/wallpapers/ninalozej-church-10305658_1920.jpg",
    "assets/wallpapers/petalsandpines-daisy-9799036_1920.jpg",
    "assets/wallpapers/photoeightyeight-tree-7403295_1920.jpg",
    "assets/wallpapers/photostockeditor-umbrella-9710962_1920.jpg",
    "assets/wallpapers/taoyuetong-wildflower-5541118_1920.jpg",
    "assets/wallpapers/waleedkhalid-autumn-7514966_1920.jpg",
    "assets/wallpapers/wvrede-fern-9872693_1920.jpg",
  ];
  const readJsonSafe = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const writeJsonSafe = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast("Device storage is full", "err"); return false; } };

  const DEFAULT_BUBBLE_COLORS = { bubbleOut: "#1E2D45", bubbleIn: "#1C212C" };
  const MONO_BUBBLE_COLORS = { bubbleOut: "#2A3447", bubbleIn: "#181C24" };

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = 0;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return [h * 60, s, l];
  }

  function extractWallpaperColors(src) {
    return new Promise((resolve) => {
      if (!src) { resolve(DEFAULT_BUBBLE_COLORS); return; }
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const cv = document.createElement("canvas");
          cv.width = 24;
          cv.height = 24;
          const ctx = cv.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, 24, 24);
          const data = ctx.getImageData(0, 0, 24, 24).data;
          const BINS = 18;
          const bins = Array.from({ length: BINS }, () => ({ w: 0, hCos: 0, hSin: 0, s: 0, l: 0 }));
          let maxSat = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 32) continue;
            const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
            if (s > maxSat) maxSat = s;
            if (s < 0.12 || l < 0.06 || l > 0.94) continue;
            const weight = s * Math.max(0.15, 1 - Math.abs(l - 0.5) * 1.35);
            const idx = Math.floor(((h % 360) + 360) % 360 / (360 / BINS)) % BINS;
            const rad = (h * Math.PI) / 180;
            bins[idx].w += weight;
            bins[idx].hCos += Math.cos(rad) * weight;
            bins[idx].hSin += Math.sin(rad) * weight;
            bins[idx].s += s * weight;
            bins[idx].l += l * weight;
          }
          let best = null;
          for (const b of bins) {
            if (!best || b.w > best.w) best = b;
          }
          if (!best || best.w <= 0.05 || maxSat < 0.12) {
            resolve(MONO_BUBBLE_COLORS);
            return;
          }
          const avgH = Math.round(((Math.atan2(best.hSin, best.hCos) * 180) / Math.PI + 360) % 360);
          const avgS = best.s / best.w;
          const avgL = best.l / best.w;
          const outS = Math.max(48, Math.min(78, Math.round(avgS * 100)));
          const outL = Math.max(34, Math.min(45, Math.round(avgL * 100)));
          const inS = Math.max(12, Math.min(26, Math.round(outS * 0.35)));
          resolve({
            bubbleOut: `hsl(${avgH}, ${outS}%, ${outL}%)`,
            bubbleIn: `hsl(${avgH}, ${inS}%, 14%)`,
          });
        } catch (e) {
          resolve(MONO_BUBBLE_COLORS);
        }
      };
      img.onerror = () => resolve(DEFAULT_BUBBLE_COLORS);
      img.src = src;
    });
  }

  let auroraStillUrl = "";
  let auroraStillPromise = null;
  const setAuroraWallCss = (url) => {
    if (!url) return;
    auroraStillUrl = url;
    document.documentElement.style.setProperty("--aurora-wall-img", `url("${url}")`);
  };
  try {
    const cachedStill = localStorage.getItem(AURORA_STILL_KEY);
    if (cachedStill && /^data:image\/(jpeg|png|webp);base64,/i.test(cachedStill)) {
      setAuroraWallCss(cachedStill);
    }
  } catch (e) {}

  function ensureAuroraWallpaperStill() {
    if (auroraStillUrl) return Promise.resolve(auroraStillUrl);
    if (auroraStillPromise) return auroraStillPromise;
    auroraStillPromise = new Promise((resolve) => {
      try {
        const cached = localStorage.getItem(AURORA_STILL_KEY);
        if (cached && /^data:image\/(jpeg|png|webp);base64,/i.test(cached)) {
          setAuroraWallCss(cached);
          resolve(cached);
          return;
        }
      } catch (e) {}

      let done = false;
      const vid = document.createElement("video");
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = "auto";
      vid.crossOrigin = "anonymous";
      const cleanup = () => {
        try {
          vid.pause();
          vid.removeAttribute("src");
          vid.load();
        } catch (e) {}
      };
      const finish = (url) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        cleanup();
        resolve(url || "");
      };
      const timer = setTimeout(() => finish(""), 8000);
      vid.addEventListener("error", () => finish(""), { once: true });
      vid.addEventListener("loadedmetadata", () => {
        try {
          const d = vid.duration;
          const target = (d && isFinite(d) && d > 0.25) ? Math.min(1.8, Math.max(0.1, d - 0.1)) : 1.8;
          vid.currentTime = target;
        } catch (e) { finish(""); }
      }, { once: true });
      vid.addEventListener("seeked", () => {
        try {
          const vw = vid.videoWidth || 1280;
          const vh = vid.videoHeight || 720;
          const maxW = 960;
          const scale = Math.min(1, maxW / vw);
          const cw = Math.max(1, Math.round(vw * scale));
          const ch = Math.max(1, Math.round(vh * scale));
          const cv = document.createElement("canvas");
          cv.width = cw;
          cv.height = ch;
          const c2d = cv.getContext("2d");
          c2d.drawImage(vid, 0, 0, cw, ch);
          const dataUrl = cv.toDataURL("image/jpeg", 0.80);
          try {
            if (dataUrl && /^data:image\/jpeg;base64,/.test(dataUrl)) localStorage.setItem(AURORA_STILL_KEY, dataUrl);
          } catch (e) {}
          if (typeof cv.toBlob === "function") {
            cv.toBlob((blob) => {
              if (blob) {
                const blobUrl = URL.createObjectURL(blob);
                setAuroraWallCss(blobUrl);
                finish(blobUrl);
              } else {
                setAuroraWallCss(dataUrl);
                finish(dataUrl);
              }
            }, "image/jpeg", 0.84);
          } else {
            setAuroraWallCss(dataUrl);
            finish(dataUrl);
          }
        } catch (e) { finish(""); }
      }, { once: true });
      vid.src = AURORA_VIDEO_SRC;
      try { vid.load(); } catch (e) {}
    });
    return auroraStillPromise;
  }
  App.ensureAuroraWallpaperStill = ensureAuroraWallpaperStill;
  if (!auroraStillUrl) setTimeout(() => { ensureAuroraWallpaperStill(); }, 1600);

  App.applyWallpaper = function (id, conv) {
    if (!conv) return;
    const w = readJsonSafe(WALL_KEY(id), { k: "aurora" });
    const k = (w && w.k) ? String(w.k) : "aurora";
    const imgSrc = k === "custom" && w && /^data:image\/(?:jpeg|png|webp);base64,/i.test(w.img || "")
      ? w.img
      : (k === "preset" && w && typeof w.src === "string" && WALLPAPER_FILES.includes(w.src) ? w.src : "");
    if (imgSrc) {
      conv.dataset.wall = k;
      conv.style.backgroundImage = `linear-gradient(180deg, rgba(6, 9, 18, 0.28) 0%, rgba(6, 9, 18, 0.48) 100%), url("${imgSrc}")`;
      conv.style.backgroundSize = "cover";
      conv.style.backgroundPosition = "center";
      conv.style.backgroundRepeat = "no-repeat";
    } else {
      conv.dataset.wall = "aurora";
      conv.style.backgroundImage = "";
      conv.style.backgroundSize = "";
      conv.style.backgroundPosition = "";
      conv.style.backgroundRepeat = "";
      ensureAuroraWallpaperStill();
    }
    if (w && w.bubbleOut && w.bubbleIn && imgSrc) {
      conv.style.setProperty("--chat-bubble-out", w.bubbleOut);
      conv.style.setProperty("--chat-bubble-in", w.bubbleIn);
    } else {
      conv.style.removeProperty("--chat-bubble-out");
      conv.style.removeProperty("--chat-bubble-in");
    }
    requestAnimationFrame(() => syncSeasonFx(id, conv));
  };

  function isSelectedWallpaper(w, src) {
    return !!(w && w.k === "preset" && w.src === src);
  }

  function wallGridHtml(id) {
    const w = readJsonSafe(WALL_KEY(id), { k: "aurora" });
    const isCustom = !!(w && w.k === "custom" && /^data:image\/(?:jpeg|png|webp);base64,/i.test(w.img || ""));
    const customTile = `<label class="v25-wall-tile v25-wall-custom ${isCustom ? "on" : ""}">
      <span class="v25-wall-plus">+</span>
      <span>Custom wallpaper</span>
      <input type="file" accept="image/*" hidden data-v25-wallfile="${esc(id)}">
    </label>`;
    const presetTiles = WALLPAPER_FILES.map((src) => {
      const active = isSelectedWallpaper(w, src) ? "on" : "";
      return `<button type="button" class="v25-wall-tile ${active}" data-v25-pickwall="${esc(src)}" data-chat="${esc(id)}" aria-label="Select wallpaper">
        <img src="${esc(src)}" alt="" loading="lazy" decoding="async">
      </button>`;
    }).join("");
    return `<div class="v25-wall-head"><h3>Wallpaper</h3></div><div class="v25-wall-grid" data-noswipe>${customTile}${presetTiles}</div>`;
  }

  function setChatWall(id, value) {
    if (!writeJsonSafe(WALL_KEY(id), value)) return false;
    const conv = $("#conv");
    if (conv) App.applyWallpaper(id, conv);
    return true;
  }

  function openWallpaperPreview(modalEl, id, pending) {
    const src = pending.img || pending.src || "";
    const renderPreview = (cols) => {
      const bubbleIn = (cols && cols.bubbleIn) || DEFAULT_BUBBLE_COLORS.bubbleIn;
      const bubbleOut = (cols && cols.bubbleOut) || DEFAULT_BUBBLE_COLORS.bubbleOut;
      modalEl.innerHTML = `
        <div class="v25-wall-pv-head">
          <button type="button" class="v25-wall-back" data-v25-wall-back aria-label="Back to wallpapers">${svg('<path d="M15 5l-7 7 7 7"/>')}</button>
          <h3>Preview</h3>
          <span class="v25-wall-spacer"></span>
        </div>
        <div class="v25-wall-pv-stage" style="--chat-bubble-in:${esc(bubbleIn)};--chat-bubble-out:${esc(bubbleOut)};background-image:linear-gradient(180deg, rgba(6, 9, 18, 0.28) 0%, rgba(6, 9, 18, 0.48) 100%), url('${esc(src)}')">
          <div class="v25-wall-pv-msgs">
            <div class="v25-pv-bub in">Hey! How does this wallpaper look?</div>
            <div class="v25-pv-bub out">Love how the bubbles match the colors!</div>
            <div class="v25-pv-bub in">Clean and super easy to read.</div>
          </div>
        </div>
        <div class="v25-wall-pv-foot">
          <button type="button" class="v25-primary" data-v25-apply-wall>Set Wallpaper</button>
        </div>`;
      modalEl._pendingWall = { ...pending, bubbleIn, bubbleOut };
    };
    renderPreview(DEFAULT_BUBBLE_COLORS);
    extractWallpaperColors(src).then((cols) => {
      if (!modalEl.isConnected || !modalEl.querySelector("[data-v25-apply-wall]")) return;
      const stage = $(".v25-wall-pv-stage", modalEl);
      if (stage) {
        stage.style.setProperty("--chat-bubble-in", cols.bubbleIn);
        stage.style.setProperty("--chat-bubble-out", cols.bubbleOut);
      }
      modalEl._pendingWall = { ...pending, ...cols };
    });
  }

  App.openChatCustomize = (id) => {
    ensureAuroraWallpaperStill();
    const m = App.modal(wallGridHtml(id), { cls: "sheet11 v25-wall-sheet", noFocus: true });
    m.el.dataset.v25WallChat = id;
    if (m.el.dataset.v25WallBound) return;
    m.el.dataset.v25WallBound = "1";
    m.el.addEventListener("click", (e) => {
      const pickBtn = e.target.closest("[data-v25-pickwall]");
      if (pickBtn) {
        const src = pickBtn.dataset.v25Pickwall;
        openWallpaperPreview(m.el, id, { k: "preset", src });
        return;
      }
      if (e.target.closest("[data-v25-wall-back]")) {
        m.el.innerHTML = wallGridHtml(id);
        return;
      }
      if (e.target.closest("[data-v25-apply-wall]")) {
        const pending = m.el._pendingWall;
        if (pending && setChatWall(id, pending)) {
          m.close();
          toast("Wallpaper updated");
        }
      }
    });
  };
  document.addEventListener("change", (e) => {
    const inp = e.target;
    const id = inp && inp.dataset && inp.dataset.v25Wallfile;
    const file = id && inp.files && inp.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, 1080 / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * scale));
        c.height = Math.max(1, Math.round(img.height * scale));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        const dataUrl = c.toDataURL("image/jpeg", 0.80);
        const modalEl = inp.closest(".modal");
        if (modalEl) {
          openWallpaperPreview(modalEl, id, { k: "custom", img: dataUrl });
        } else {
          extractWallpaperColors(dataUrl).then((cols) => {
            setChatWall(id, { k: "custom", img: dataUrl, ...cols });
          });
        }
      } catch (err) { toast("Couldn't save that wallpaper", "err"); }
      finally { URL.revokeObjectURL(url); inp.value = ""; }
    };
    img.onerror = () => { URL.revokeObjectURL(url); inp.value = ""; toast("Couldn't read that image", "err"); };
    img.src = url;
  });
  const readList = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  const isChatMuted = (id) => {
    try {
      if (App.channelMeta && typeof App.channelMeta.getSettings === "function") {
        const st = App.channelMeta.getSettings(id);
        if (st && typeof st.muted === "boolean") return st.muted;
      }
      return !!localStorage.getItem("loka_mute:" + id);
    } catch (e) { return false; }
  };
  App.actions["ci-options"] = function (el) {
    const convInfo = $('.conv-head [data-action="chat-info"]');
    const id = (el && el.dataset && el.dataset.id) || (convInfo && convInfo.dataset.id);
    const chat = chatOf(id);
    if (!chat) return;
    // Group and Channel settings live cleanly inside their .loka-info-drawer without stacking duplicate sheets
    if (chat.type === "group") {
      if (App.actions["chat-info"]) App.actions["chat-info"]({ dataset: { id: chat.id, tab: "settings" } });
      return;
    }
    if (chat.type === "channel") {
      if (App.actions["chat-info"]) App.actions["chat-info"]({ dataset: { id: chat.id } });
      return;
    }
    // Close any already-open Options sheet before opening to avoid stacking modals or duplicate listeners
    $$(".modal .v25-opt-sheet, .modal .v25-opts-sheet").forEach((s) => App.actions["close-modal"](s));
    const isDm = chat.type === "direct", isCh = chat.type === "channel";
    const o = isDm && (chat.members || []).find((u) => u.id !== S.user.id);
    const restricted = o ? readList("loka_restrict").includes(o.username) : false;
    const muted = isChatMuted(chat.id);
    const exitLabel = isCh ? "Unfollow channel" : chat.type === "group" ? "Exit group" : "Leave conversation";
    const reportAttrs = isDm && o
      ? `data-action="report" data-type="user" data-id="${esc(o.id)}" data-label="@${esc(o.username)}"`
      : `data-action="ch-report" data-id="${esc(chat.id)}"`;
    const encAction = isCh ? `data-action="ci-privacy" data-id="${esc(chat.id)}"` : `data-action="grp-encryption" data-id="${esc(chat.id)}"`;
    const disAction = chat.type === "group" ? `data-action="grp-disappear" data-id="${esc(chat.id)}"` : `data-opt-disappear="${esc(chat.id)}"`;
    // DMs keep my own cosmetics; groups/channels edit the chat's own (admins only)
    const cosRow = (kind, icon, label) => `<button type="button" class="v25-opt-row" data-action="v27-locker" data-kind="${kind}"${isDm ? "" : ` data-chat-id="${esc(chat.id)}"`}>
        ${icon}<span class="grow"><b>${label}</b><small ${isDm ? `data-v27-eq-label="${kind}"` : `data-v27-chat-label="${kind}" data-chat-id="${esc(chat.id)}"`}>None</small></span>${P_CHEV}
      </button>`;
    const cosGroup = isDm || canEditChat(chat) ? `<div class="v25-grp">${cosRow("avatar_decor", P_AV, "Avatar Decor")}${cosRow("nameplate", P_NP, "Nameplate")}</div>` : "";

    const m = App.modal(`<h3>Options</h3><div class="v22-opts v25-opts-sheet v25-opt-sheet">
      <div class="v25-grp"><button type="button" class="v25-opt-row" role="switch" aria-checked="${muted}" data-opt-mute="${esc(chat.id)}">
        ${P_BELL}<span class="grow"><b>Mute notifications</b><small>${muted ? "Muted" : "On"}</small></span><span class="v25-sw"></span>
      </button></div>
      ${cosGroup}
      <div class="v25-grp">${isDm ? `<button type="button" class="v25-opt-row" data-opt-theme="${esc(chat.id)}">
        ${P_PALETTE}<span class="grow"><b>Wallpaper</b><small>Choose backdrop &amp; bubble colors</small></span>${P_CHEV}
      </button>` : ""}
      <button type="button" class="v25-opt-row" ${disAction}>
        ${P_CLOCK}<span class="grow"><b>Disappearing messages</b></span>${P_CHEV}
      </button>
      <button type="button" class="v25-opt-row" ${encAction}>
        ${P_LOCK}<span class="grow"><b>Encryption</b></span>${P_CHEV}
      </button></div>
      <div class="v25-grp"><button type="button" class="v25-opt-row danger-t" data-action="v25-clear-chat" data-id="${esc(chat.id)}">
        ${P_CLEAR}<span class="grow"><b>Clear chat</b></span>
      </button>
      ${isDm && o ? `<button type="button" class="v25-opt-row" data-action="restrict" data-user="${esc(o.username)}" data-id="${esc(chat.id)}">${P_EYE}<span class="grow"><b>${restricted ? "Unrestrict" : "Restrict"}</b></span></button>
      <button type="button" class="v25-opt-row danger-t" data-action="block" data-user="${esc(o.username)}">${P_BLOCK}<span class="grow"><b>Block</b></span></button>` : ""}
      <button type="button" class="v25-opt-row danger-t" data-action="leave-chat" data-id="${esc(chat.id)}">${App.icon("logout")}<span class="grow"><b>${exitLabel}</b></span></button>
      <button type="button" class="v25-opt-row danger-t" ${reportAttrs}>${P_FLAG}<span class="grow"><b>${isCh ? "Report channel" : chat.type === "group" ? "Report group" : "Report"}</b></span></button></div>
    </div>`, { cls: "sheet11", noFocus: true });

    if (cosGroup && App.syncCosmeticLabels) {
      if (Bus) Bus.mute(() => App.syncCosmeticLabels());
      else App.syncCosmeticLabels();
    }

    if (m.el.dataset.v25OptBound) return;
    m.el.dataset.v25OptBound = "1";
    m.el.addEventListener("click", (e) => {
      const muteBtn = e.target.closest("[data-opt-mute]");
      if (muteBtn) {
        const next = muteBtn.getAttribute("aria-checked") !== "true";
        const applyMuteDom = (val) => {
          muteBtn.setAttribute("aria-checked", String(val));
          muteBtn.classList.toggle("is-on", val);
          const sm = $("small", muteBtn);
          if (sm) sm.textContent = val ? "Muted" : "On";
          if (App.syncMuteUi) App.syncMuteUi(chat.id, val);
        };
        if (Bus) Bus.mute(() => applyMuteDom(next));
        else applyMuteDom(next);
        try { next ? localStorage.setItem("loka_mute:" + chat.id, "1") : localStorage.removeItem("loka_mute:" + chat.id); } catch (err) {}
        if (!isDm && App.channelMeta) {
          const prev = App.channelMeta.getSettings(chat.id);
          App.channelMeta.updateSettings(chat.id, { muted: next }).catch((err) => {
            if (err && (err.status === 403 || err.status === 422)) {
              if (muteBtn.isConnected) {
                if (Bus) Bus.mute(() => applyMuteDom(!!prev.muted));
                else applyMuteDom(!!prev.muted);
              }
              fail(err, "Couldn't update notifications");
            }
          });
        }
        toast(next ? (isDm ? "Muted on this device" : "Notifications muted") : (isDm ? "Unmuted" : "Notifications unmuted"));
        return;
      }
      const themeBtn = e.target.closest("[data-opt-theme]");
      if (themeBtn) {
        const cid = themeBtn.dataset.optTheme;
        m.close();
        if (typeof App.openChatCustomize === "function") App.openChatCustomize(cid);
        else if (App.actions["grp-customize"]) App.actions["grp-customize"]({ dataset: { id: cid } });
        return;
      }
      const disBtn = e.target.closest("[data-opt-disappear]");
      if (disBtn) {
        m.close();
        const key = "loka_disappear:" + chat.id;
        let cur = 0; try { cur = Number(localStorage.getItem(key) || 0); } catch (err) {}
        const opts = [[0, "Off"], [86400, "24 hours"], [604800, "7 days"], [2592000, "30 days"]];
        const dm = App.modal(`<h3>Disappearing messages</h3><div class="v22-opts">${opts.map(([sec, lbl]) =>
          `<button type="button" data-dsec="${sec}"><span>${lbl}</span><span class="grow"></span>${sec === cur ? svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>') : ""}</button>`).join("")}</div>`, { cls: "sheet11", noFocus: true });
        dm.el.addEventListener("click", (ev) => {
          const b = ev.target.closest("[data-dsec]"); if (!b) return;
          try { b.dataset.dsec === "0" ? localStorage.removeItem(key) : localStorage.setItem(key, b.dataset.dsec); } catch (err) {}
          dm.close();
          toast(b.dataset.dsec === "0" ? "Disappearing messages turned off" : `Timer preference saved (${b.textContent.trim()})`);
        });
        return;
      }
      const closeFirst = e.target.closest('[data-action="grp-disappear"], [data-action="grp-encryption"], [data-action="ci-privacy"], [data-action="v25-clear-chat"], [data-action="block"], [data-action="report"], [data-action="ch-report"], [data-action="leave-chat"]');
      if (closeFirst) m.close();
    });
  };

  // Defensive composer reset safety net right after submit
  document.addEventListener("submit", (e) => {
    const form = e.target && e.target.closest && e.target.closest("#composer");
    if (!form) return;
    queueMicrotask(() => {
      const inp = form.querySelector("textarea[name=text], input[name=text]");
      if (inp && !inp.value.trim()) {
        inp.style.height = "";
        form.classList.remove("has-text", "typing");
        const pill = form.querySelector(".pill-input");
        if (pill) pill.classList.remove("has-text", "typing");
      }
    });
  }, false);

  // ============================================================ 6. chat PFP preview + picture cropper (v25.3 #3)
  const svgBold = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const P_PROFILE = svgBold('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>');
  const P_MESSAGE = svgBold('<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z"/>');
  const P_SHARE = svgBold('<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>');
  const P_COPY = svgBold('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>');
  const P_PENCIL = svgBold('<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>');
  const CH_ICON = { channel: '<path d="M5 9h15M4 15h15M10 3 8 21M16 3l-2 18"/>', group: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a7 7 0 0 1 4 5.5"/>' };
  const PFP_SEL = ".conv-head .avatar, .chat-item .avatar, .sugg-row .avatar, .mrow .m-av, .mrow .m-av .avatar, .mrow .avatar, .ms-h .avatar, .v17-row[data-action] .avatar, .drawer.info .info-head .avatar, .v18-me .avatar, .v18-id .avatar, .story-view .story-top [data-user] .avatar, .v23-viewer .v23-ring[data-user] .v23-av";   // v36: + You, View profile, Stories viewer, Notes viewer
  const chatOf = (id) => (S.chats || []).find((c) => c.id === id);
  App.openChat = (id) => {
    if (!id) return;
    App.closeDrawers();
    App.closeMenus();
    App.go("/messages?chat=" + encodeURIComponent(id));
  };
  const otherOf = (chat) => chat.members.find((m) => m.id !== S.user.id) || chat.members[0] || {};
  const findPerson = (uname) => {
    if (!uname) return null;
    if (S.user && S.user.username === uname) return S.user;
    for (const ch of (S.chats || [])) {
      const m = (ch.members || []).find((x) => x && x.username === uname);
      if (m) return m;
    }
    return { username: uname };
  };
  const canEditChat = (c) => {
    if (!c || c.type === "direct") return false;
    const role = String(c.my_role || "").trim().toLowerCase();
    if (role === "owner" || role === "admin") return true;
    const uid = S.user && S.user.id;
    if (uid && (c.owner_id === uid || c.created_by === uid || c.creator_id === uid)) return true;
    const mem = uid && Array.isArray(c.members) && c.members.find((m) => m && m.id === uid);
    const mRole = String((mem && mem.role) || "").trim().toLowerCase();
    if (mRole === "owner" || mRole === "admin") return true;
    return !!(meta.get(c.id) || {}).can_manage;
  };
  const subjectFor0 = (av) => {
    const conv = av.closest(".conv-head");
    if (conv) {
      const info = conv.querySelector('[data-action="chat-info"]');
      const chat = info && (chatOf(info.dataset.id) || meta.get(info.dataset.id));
      if (chat) return { chat };
    }
    const drawer = av.closest(".drawer.info");
    if (drawer) {
      const idEl = drawer.querySelector("[data-id]");
      const chat = idEl && (chatOf(idEl.dataset.id) || meta.get(idEl.dataset.id));
      if (chat) return { chat };
    }
    const row = av.closest(".chat-item, .v17-row[data-action]");
    if (row) {
      if (row.dataset.id) {
        const chat = chatOf(row.dataset.id) || meta.get(row.dataset.id);
        if (chat) return { chat };
      }
      return row.dataset.user ? { user: row.dataset.user } : null;
    }
    const who = av.closest("[data-user]");
    return who && who.dataset.user ? { user: who.dataset.user } : null;
  };
  // v36: remember the tapped photo so profile / story / note PFPs of people outside your chats still preview with their picture
  const subjectFor = (av) => {
    const sub = subjectFor0(av);
    if (!sub) return sub;
    const im = av.tagName === "IMG" ? av : av.querySelector("img:not(.v27-decor-img):not(.v27-av-svg)");
    const src = im && (im.currentSrc || im.getAttribute("src"));
    return src ? Object.assign({}, sub, { pic: src }) : sub;
  };
  async function setChatPicture(id, file, circle) {
    try {
      const up = await App.prepareAvatarUpload(file, "channel"); if (!up) return false;
      await api.upload(up.path, up.file, up.contentType);
      const r = await api.put(`/v25/channels/${id}/avatar`, { path: up.path });
      if (circle && r && r.avatar_url) {
        const host = $(".avatar", circle) || circle;
        const img = $("img:not(.v27-decor-img):not(.v27-av-svg)", host);
        if (img) img.src = r.avatar_url;
        else {
          const decors = $$(".v27-av-svg, .v27-decor-img", host);
          const edit = $(".v25-pfp-edit", circle);
          host.innerHTML = `<img src="${esc(r.avatar_url)}" alt="">`;
          decors.forEach((d) => host.appendChild(d));
          if (edit && host === circle) circle.appendChild(edit);
        }
      }
      toast("Picture updated"); loadMeta(true);
      return true;
    } catch (e) { fail(e, "Couldn't update the picture"); return false; }
  }
  function openChatInfo(id) {
    const find = () => document.querySelector('.conv-head [data-action="chat-info"][data-id="' + CSS.escape(id) + '"]');
    const fire = (b) => { if (App.actions["chat-info"]) App.actions["chat-info"](b, { stopPropagation() {} }); };
    const hit = find(); if (hit) { fire(hit); return; }
    App.go("/messages/" + id);
    let n = 0;
    const waitInfo = () => {
      const b = find();
      if (b) { fire(b); return; }
      if (++n <= 18) setTimeout(waitInfo, 60);
    };
    setTimeout(waitInfo, 60);
  }
  let pfpEl = null;
  const closePfp = () => { if (pfpEl) { pfpEl.remove(); pfpEl = null; } };
  async function openPfpCircle(sub) {
    closePfp();
    const chat = sub.chat, direct = chat && chat.type === "direct" ? otherOf(chat) : null;
    let person = sub.user ? (typeof sub.user === "string" ? findPerson(sub.user) : sub.user) : direct;
    if (person && !person.avatar_url && sub.pic) person = Object.assign({}, person, { avatar_url: sub.pic });
    const c = chat && chat.type !== "direct" ? chat : null;
    const url = person ? location.origin + location.pathname + "#/u/" + encodeURIComponent(person.username || "")
      : c ? location.origin + location.pathname + "#/messages/" + c.id : location.origin + location.pathname;
    let inner;
    if (person) inner = `<span class="avatar" data-uid="${esc(person.id || "")}" data-user="${esc(person.username || "")}">${person.avatar_url ? `<img src="${esc(person.avatar_url)}" alt="">` : esc(((person.display_name || person.username || "?").trim().charAt(0) || "?").toUpperCase())}</span>`;
    else { const m = c && meta.get(c.id); const picUrl = (m && m.avatar_url) || (c && c.avatar_url) || ""; inner = `<span class="avatar" data-chat-id="${esc(c ? c.id : "")}">${picUrl ? `<img src="${esc(picUrl)}" alt="">` : svg(CH_ICON[(c && c.type) || "group"] || CH_ICON.group)}</span>`; }
    const name = person ? person.display_name || person.username || "" : c ? c.title || "" : "";
    const el = document.createElement("div");
    el.className = "v25-pfp"; el.dataset.noswipe = "";
    if (person && (person.id || person.username)) {
      if (person.id) el.dataset.uid = person.id;
      if (person.username) el.dataset.user = person.username;
    } else if (c && c.id) {
      el.dataset.chatId = c.id;
    }
    el.innerHTML = `<div class="v25-pfp-circle">${inner}${canEditChat(c) ? `<button type="button" class="v25-pfp-edit" data-k="edit" aria-label="Change picture">${P_PENCIL}</button>` : ""}</div>
      ${name ? `<div class="v25-pfp-name">${esc(name)}</div>` : ""}
      <div class="v25-pfp-acts">
        <button type="button" data-k="profile">${P_PROFILE}<span>Profile</span></button>
        <button type="button" data-k="message">${P_MESSAGE}<span>Message</span></button>
        <button type="button" data-k="share">${P_SHARE}<span>Share</span></button>
        <button type="button" data-k="copy">${P_COPY}<span>Copy link</span></button></div>`;
    const copy = () => navigator.clipboard.writeText(url).then(() => toast("Link copied")).catch(() => toast("Couldn't copy the link", "err"));
    el.addEventListener("click", (ev) => {
      if (ev.target === el) { closePfp(); return; }
      const b = ev.target.closest("[data-k]"); if (!b) return;
      const k = b.dataset.k;
      if (k === "edit") {
        if (App.openAvatarPicker) {
          App.openAvatarPicker({
            prefix: "channel",
            onUpload: (f) => setChatPicture(c.id, f, $(".v25-pfp-circle", el)),
          });
          return;
        }
        pickFile("image/*", (f) => setChatPicture(c.id, f, $(".v25-pfp-circle", el)));
        return;
      }
      closePfp();
      if (k === "copy") { copy(); return; }
      if (k === "share") { if (navigator.share && !App.isDesktop()) navigator.share({ title: name || "Aurora", url }).catch(() => {}); else copy(); return; }
      if (k === "message") {
        if (chat) App.go("/messages/" + chat.id);
        else if (person) { const btn = document.createElement("button"); btn.dataset.user = person.username; App.actions.dm(btn, { stopPropagation() {} }); }
        return;
      }
      if (person) App.openProfile(person.username);
      else if (c) openChatInfo(c.id);
    });
    document.body.appendChild(el); pfpEl = el;
    if (App.refreshCosmetics) App.refreshCosmetics();
    if (c) {
      await loadMeta(true);
      const circle = $(".v25-pfp-circle", el), m = meta.get(c.id);
      if (pfpEl !== el || !circle) return;
      if (m && m.avatar_url) {
        const host = $(".avatar", circle) || circle;
        const edit = $(".v25-pfp-edit", circle);
        const img = $("img:not(.v27-decor-img):not(.v27-av-svg)", host);
        if (!img) {
          const decors = $$(".v27-av-svg, .v27-decor-img", host);
          host.innerHTML = `<img src="${esc(m.avatar_url)}" alt="">`;
          decors.forEach((d) => host.appendChild(d));
          if (edit && host === circle) circle.appendChild(edit);
        } else if (img.getAttribute("src") !== m.avatar_url) {
          img.src = m.avatar_url;
        }
      }
      if (App.refreshCosmetics) App.refreshCosmetics();
      const allowed = (m && m.can_manage) || canEditChat(c);
      const existingEdit = $(".v25-pfp-edit", circle);
      if (allowed && !existingEdit) {
        circle.insertAdjacentHTML("beforeend", `<button type="button" class="v25-pfp-edit" data-k="edit" aria-label="Change picture">${P_PENCIL}</button>`);
      } else if (!allowed && existingEdit) {
        existingEdit.remove();
      }
    }
  }
  // v25.7: Tap vs Hold (420ms) on Channel/Group PFPs:
  // If active Story exists -> Tap opens Story Viewer, Hold (420ms) opens Blurred Circle PFP Preview;
  // If no Story -> Tap opens Circle PFP Preview directly.
  App.openPfpCircle = openPfpCircle;
  // v36: a tap OR a 320ms press-and-hold on ANY PFP (You, View profile, chat header + rows, Notes viewer, Stories viewer) opens the big circle preview.
  let holdTimer = 0, heldAv = null, heldFired = false, holdX = 0, holdY = 0;
  document.addEventListener("pointerdown", (e) => {
    heldFired = false;
    if (e.target.closest(".v25-pfp, .v25-pfp-edit, .loka-pfp-edit-btn, [data-no-pfp], [data-v18-pfp-pick] i")) return;
    const av = e.target.closest(PFP_SEL);
    if (!av) return;
    const sub = subjectFor(av); if (!sub) return;
    if (av.closest("#v17-list .loka-chat-slide")) e.stopPropagation();
    heldAv = av; holdX = e.clientX; holdY = e.clientY;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      heldFired = true; heldAv = null;
      try { if (navigator.vibrate) navigator.vibrate(8); } catch (er) { /* ignore */ }
      openPfpCircle(sub);
    }, 320);
  }, true);
  const cancelHold = () => {
    clearTimeout(holdTimer); heldAv = null;
    if (heldFired) setTimeout(() => { heldFired = false; }, 350);   // a stray click right after the hold must not re-trigger
  };
  document.addEventListener("pointermove", (e) => { if (heldAv && Math.hypot(e.clientX - holdX, e.clientY - holdY) > 10) { clearTimeout(holdTimer); heldAv = null; } }, true);
  document.addEventListener("contextmenu", (e) => { if (heldFired || (heldAv && e.target.closest(PFP_SEL))) e.preventDefault(); }, true);
  document.addEventListener("pointerup", cancelHold, true);
  document.addEventListener("pointercancel", cancelHold, true);
  document.addEventListener("click", (e) => {
    if (e.target.closest(".v25-pfp, .v25-pfp-edit, .loka-pfp-edit-btn, [data-no-pfp]")) return;
    const av = e.target.closest(PFP_SEL);
    if (!av) return;
    const sub = subjectFor(av); if (!sub) return;
    e.stopPropagation(); e.preventDefault();
    if (heldFired) { heldFired = false; return; }
    if (sub.chat && sub.chat.type !== "direct") {
      const m = meta.get(sub.chat.id);
      if (m && m.stories && m.stories.length) { openStories(m); return; }
    }
    openPfpCircle(sub);
  }, true);

  // ============================================================ 7. home feed inline autoplay controls (v25.3 #4)
  function dressVideo(media) {
    if (media._v25v) return;
    const v = media.querySelector("video[data-auto]"); if (!v) return;
    media._v25v = 1;
    const bar = document.createElement("div");
    bar.className = "v25-vprog"; bar.dataset.noswipe = ""; bar.innerHTML = "<b></b><i></i>";
    media.appendChild(bar);
    const fill = bar.children[0], dot = bar.children[1], dur = media.querySelector(".p1-dur");
    const paint = () => {
      const f = v.duration ? Math.max(0, Math.min(1, v.currentTime / v.duration)) : 0;
      fill.style.width = f * 100 + "%"; dot.style.left = f * 100 + "%";
      if (dur && v.duration) dur.textContent = "-" + App.dur(Math.max(0, v.duration - v.currentTime));
    };
    const seek = (e) => {
      if (!v.duration) return;
      const r = bar.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      v.currentTime = f * v.duration; paint();
    };
    bar.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); bar.classList.add("drag"); try { bar.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } seek(e); });
    bar.addEventListener("pointermove", (e) => { if (bar.classList.contains("drag")) seek(e); });
    bar.addEventListener("pointerup", (e) => { e.stopPropagation(); bar.classList.remove("drag"); });
    bar.addEventListener("pointercancel", () => bar.classList.remove("drag"));
    ["touchstart", "touchend", "click"].forEach((n) => bar.addEventListener(n, (e) => e.stopPropagation(), { passive: true }));
    v.addEventListener("timeupdate", paint);
    v.addEventListener("loadedmetadata", paint);
    paint();
  }

  // ============================================================ 8. reels sit above the measured bottom nav (v25.4 #5)
  function fitReelBox() {
    const w = document.getElementById("reels"); if (!w) return;
    // Static CSS defaults to 58px; measure the real nav and override for pixel-perfect fit.
    const nav = document.getElementById("bottomnav");
    const h = nav ? nav.getBoundingClientRect().height : 58;
    w.style.setProperty("--v25-nav-h", h + "px");
  }
  window.addEventListener("resize", fitReelBox);

  // ============================================================ 5. automatic key sync across devices (v25.6, switch in v29)
  // The bundle is sealed with a per-account secret that the server hands out on /auth/me. No password.
  // This means the server is able to open the backup: it is convenience sync, not end-to-end protection from the server.
  const KEYS = "loka_device_keys_v8", DEV = "loka_device_id_v8", PREV = "loka_device_prev_v8";
  const ls = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const parse = (k, d) => { try { return JSON.parse(ls(k)) || d; } catch (e) { return d; } };
  const byId = (list) => new Map(list.filter((p) => p && p.id && p.keys).map((p) => [p.id, p]));

  async function syncKeys(explicit) {
    const me = await api.get("/auth/me"), C = window.LokaCrypto;
    if (!me.e2ee_wrap_secret || !S.user || S.user.id !== me.id) return;
    S.user.key_backup = me.key_backup;
    if (me.presence_mode) {
      S.user.presence_mode = me.presence_mode;
      S.user.presence_status = me.presence_status || (me.presence_mode === "dnd" ? "dnd" : me.presence_mode === "offline" ? "offline" : "online");
    }
    const sw = $("#v29-sync [role='switch']");
    if (sw) sw.setAttribute("aria-checked", String(me.key_backup !== "off"));
    if (me.key_backup === "off") return;   // v29: switched off in Settings, keys stay on this device
    const pass = me.e2ee_wrap_secret + ":" + me.id, mark = "loka_sync:" + me.id;
    await C.ensureDevice();
    const local = { id: ls(DEV), keys: parse(KEYS, null) };
    if (!local.id || !local.keys) return;
    let data = null;
    if (me.key_backup) {
      try { data = await C.backupOpen(pass, me.key_backup); }
      catch (e) {
        // sealed another way (an old passphrase backup): only skip on passive autoSync, never on explicit ON toggle
        if (!explicit && !ls(mark) && ls("loka_bk:" + me.id) !== "have") return;
      }
    }
    if (data && !(data.deviceId && data.keys)) data = null;
    const mine = byId([local, ...parse(PREV, [])]);
    const theirs = byId(data ? [{ id: data.deviceId, keys: data.keys }, ...(data.prev || [])] : []);
    const gained = Array.from(theirs.keys()).some((id) => !mine.has(id));
    const primary = data ? theirs.get(data.deviceId) : local;
    const prev = Array.from(new Map([...mine, ...theirs]).values()).filter((p) => p.id !== primary.id).slice(-20);
    if (!data || Array.from(mine.keys()).some((id) => !theirs.has(id))) {
      await api.put("/e2ee/backup", { backup: await C.backupSeal(pass, { deviceId: primary.id, keys: primary.keys, prev }) });
    }
    localStorage.setItem(mark, primary.id);
    if (!gained) return;
    localStorage.setItem(PREV, JSON.stringify(prev));
    localStorage.setItem(KEYS, JSON.stringify(primary.keys));
    localStorage.setItem(DEV, primary.id);
    const once = "loka_sync_reload:" + me.id;
    if (!sessionStorage.getItem(once)) { sessionStorage.setItem(once, "1"); location.reload(); }   // re-read keys so history appears
  }

  const synced = new Set();
  let running = Promise.resolve();
  function autoSync() {
    if (!S.user || synced.has(S.user.id)) return;
    const id = S.user.id; synced.add(id);
    running = syncKeys(false).catch((e) => { synced.delete(id); console.warn("v25 key sync", e); });
  }
  async function setSync(on) {
    await running;
    if (!on) {
      await api.del("/e2ee/backup");
      const r = await api.post("/e2ee/sync", { enabled: false });
      S.user.key_backup = r.key_backup;
      return;
    }
    const r = await api.post("/e2ee/sync", { enabled: true });
    S.user.key_backup = r.key_backup;
    synced.delete(S.user.id);
    running = syncKeys(true);
    await running;
    synced.add(S.user.id);
  }
  const PRESENCE_LABELS = { online: "Online", dnd: "Do Not Disturb", offline: "Appears offline" };
  const PRESENCE_SVGS = {
    online: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="#23A55A"/></svg>',
    dnd: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="#F23F43"/><rect x="3.2" y="6.6" width="9.6" height="2.8" rx="1.4" fill="#000000"/></svg>',
    offline: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="#000000"/><circle cx="8" cy="8" r="6.5" fill="#787C85"/><circle cx="10.6" cy="5.4" r="5.4" fill="#000000"/></svg>',
  };
  const normPresence = (v) => (v === "online" || v === "dnd" || v === "offline" ? v : "offline");
  function presenceForUser(uid) {
    if (!uid) return "offline";
    if (S.user && S.user.id === uid) {
      if (S.user.presence_mode === "dnd") return "dnd";
      if (S.user.presence_mode === "offline") return "offline";
      return "online";
    }
    for (const c of S.chats || []) {
      const m = (c.members || []).find((x) => x && x.id === uid);
      if (m && m.presence_status) return normPresence(m.presence_status);
    }
    return "offline";
  }
  function applyPresenceDot(dot, status) {
    if (!dot) return;
    const s = normPresence(status);
    const label = PRESENCE_LABELS[s];
    if (dot.dataset.status !== s || !dot.firstElementChild) {
      dot.className = `presence-dot ${s}`;
      dot.dataset.status = s;
      dot.innerHTML = (App.presenceSvg ? App.presenceSvg(s) : PRESENCE_SVGS[s]);
    }
    if (dot.getAttribute("aria-label") !== label) dot.setAttribute("aria-label", label);
    if (dot.title !== label) dot.title = label;
  }
  function ensurePresenceHost(av, uid) {
    if (!av || !uid || !av.parentNode) return;
    const status = presenceForUser(uid);
    const existing = av.closest(".presence-avatar, .v32-pres-host");
    if (existing) {
      if (!existing.dataset.presenceUser) existing.dataset.presenceUser = uid;
      const dot = $(".presence-dot", existing);
      if (dot) { applyPresenceDot(dot, status); return; }
      const freshDot = document.createElement("span");
      applyPresenceDot(freshDot, status);
      freshDot.setAttribute("role", "img");
      existing.appendChild(freshDot);
      return;
    }
    const host = document.createElement("span");
    host.className = "presence-avatar v32-pres-host";
    host.dataset.presenceUser = uid;
    av.parentNode.insertBefore(host, av);
    host.appendChild(av);
    const dot = document.createElement("span");
    dot.setAttribute("role", "img");
    applyPresenceDot(dot, status);
    host.appendChild(dot);
  }
  function paintPresenceBadges() {
    const run = () => {
      $$("#v17-list .v17-row[data-id], #chat-scroll .chat-item[data-id]").forEach((row) => {
        const c = chatOf(row.dataset.id);
        if (!c || c.type !== "direct") return;
        const peer = otherOf(c);
        if (!peer || !peer.id) return;
        const av = $(".avatar", row);
        if (av) ensurePresenceHost(av, peer.id);
      });
      const headAv = $(".conv-head .avatar");
      const infoBtn = $('.conv-head [data-action="chat-info"]');
      if (headAv && infoBtn && infoBtn.dataset.id) {
        const openChat = chatOf(infoBtn.dataset.id);
        if (openChat && openChat.type === "direct") {
          const peer = otherOf(openChat);
          if (peer && peer.id) ensurePresenceHost(headAv, peer.id);
        }
      }
      const youAv = $("#v18-you .v18-me .avatar");
      if (youAv && S.user && S.user.id) ensurePresenceHost(youAv, S.user.id);
      $$(".presence-avatar[data-presence-user], .v32-pres-host[data-presence-user]").forEach((host) => {
        const uid = host.dataset.presenceUser;
        const dot = $(".presence-dot", host);
        if (uid && dot) applyPresenceDot(dot, presenceForUser(uid));
      });
    };
    if (Bus) Bus.mute(run); else run();
  }

  function paintDndRow() {
    const page = $("#set-page");
    if (!page || !S.user || $("#v32-dnd", page)) return;
    const dndOn = S.user.presence_mode === "dnd";
    const box = document.createElement("div");
    box.id = "v32-dnd";
    box.className = "s11-sec";
    box.innerHTML = `<div class="set-sec">Status</div><div class="set-list"><button type="button" class="set-row" role="switch" aria-checked="${dndOn}" data-v32-dnd>
      <span class="grow"><b>Do Not Disturb</b><small>${dndOn ? "ON · Online status hidden" : "OFF · Showing online status"}</small></span>
      <span class="v32-dnd-pill">${dndOn ? "ON" : "OFF"}</span>
      <span class="v25-sw"></span></button></div>`;
    const btn = $("button", box);
    const applyUi = (isDnd) => {
      btn.setAttribute("aria-checked", String(isDnd));
      const sm = $("small", btn);
      if (sm) sm.textContent = isDnd ? "ON · Online status hidden" : "OFF · Showing online status";
      const pill = $(".v32-dnd-pill", btn);
      if (pill) pill.textContent = isDnd ? "ON" : "OFF";
      S.user.presence_mode = isDnd ? "dnd" : "online";
      S.user.presence_status = isDnd ? "dnd" : "online";
      for (const chat of S.chats || []) {
        for (const m of chat.members || []) {
          if (m && m.id === S.user.id) {
            m.presence_status = S.user.presence_status;
            if (isDnd) m.presence_last_seen = null;
          }
        }
      }
      paintPresenceBadges();
    };
    btn.addEventListener("click", async () => {
      const next = btn.getAttribute("aria-checked") !== "true";
      const prevMode = S.user.presence_mode || "online";
      btn.disabled = true;
      applyUi(next);
      try {
        const res = await api.patch("/users/presence", { presence_mode: next ? "dnd" : "online" });
        if (res && res.presence_mode) S.user.presence_mode = res.presence_mode;
        toast(next ? "Do Not Disturb is ON" : "Do Not Disturb is OFF");
      } catch (e) {
        applyUi(prevMode === "dnd");
        fail(e, "Couldn't update Do Not Disturb");
      } finally {
        btn.disabled = false;
      }
    });
    const syncSec = $("#v29-sync", page);
    const out = $('[data-action="logout"]', page);
    const outSec = out && out.closest(".s11-sec");
    if (syncSec) syncSec.before(box);
    else if (outSec) outSec.before(box);
    else if (out) out.before(box);
    else page.append(box);
  }

  function paintSyncRow() {
    const page = $("#set-page");
    if (!page || !S.user || $("#v29-sync", page)) return;
    const box = document.createElement("div");
    box.id = "v29-sync";
    box.className = "s11-sec";
    box.innerHTML = `<div class="set-sec">Privacy &amp; Security</div><div class="set-list"><button type="button" class="set-row" role="switch" aria-checked="${S.user.key_backup !== "off"}">
      <span class="grow"><b>Sync encrypted messages across devices</b><small>Backs up your chat keys. Aurora's server is able to open this backup.</small></span><span class="v25-sw"></span></button></div>`;
    const btn = $("button", box);
    btn.addEventListener("click", async () => {
      const on = btn.getAttribute("aria-checked") !== "true";
      btn.disabled = true; btn.setAttribute("aria-checked", String(on));
      try { await setSync(on); toast(on ? "Sync is on" : "Sync is off. Keys stay on this device."); }
      catch (e) { btn.setAttribute("aria-checked", String(!on)); fail(e, "Couldn't change sync"); }
      finally { btn.disabled = false; }
    });
    const out = $('[data-action="logout"]', page);
    const outSec = out && out.closest(".s11-sec");
    if (outSec) outSec.before(box);
    else if (out) out.before(box);
    else page.append(box);
  }
  // Home shares the inbox gesture handler so layout changes cannot release the tuck.
  let homeTopHidden = false;
  const setHomeTopHidden = (on) => {
    if (homeTopHidden === !!on) return;
    homeTopHidden = !!on;
    document.body.classList.toggle("home-topbar-hidden", homeTopHidden);
    const home = $('[data-pane="home"]'), stories = home && $(".home-stories-tuck", home);
    if (stories) stories.inert = homeTopHidden;
  };
  const hasScrolledAncestor = (target) => {
    for (let n = target && target.nodeType === 1 ? target : target && target.parentElement; n && n !== document.body; n = n.parentElement) {
      if (n.scrollTop > 1) return true;
    }
    return false;
  };
  function syncHomeChrome() {
    if (document.body.dataset.route !== "home") setHomeTopHidden(false);
  }
  App.syncHomeChrome = syncHomeChrome;
  App.bindTuckGestures(document.body, (target) => {
    if (document.body.dataset.route !== "home" || !(target instanceof Element) ||
        target.closest(".modal-back, .drawer, .hscroll, input, textarea")) return null;
    const home = $('[data-pane="home"]');
    if (!home || !home.contains(target)) return null;
    for (let el = target; el && el !== document.body; el = el.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight) return el;
    }
    return document;
  }, (direction, y) => {
    if (direction === "down") setHomeTopHidden(true);
    else if (y <= 24) setHomeTopHidden(false);
  });

  const routed = App.onRouted;
  App.onRouted = function (name) {
    if (routed) routed.apply(this, arguments);
    setTimeout(autoSync, 100);
    if (name === "settings") { paintDndRow(); paintSyncRow(); }
    if (name === "messages" || name === "you") paintPresenceBadges();
    if (name === "messages") loadMeta();
    if (name === "home") {
      requestAnimationFrame(syncHomeChrome);
      setTimeout(() => $$(".p1-media").forEach(dressVideo), 150);
    } else {
      setHomeTopHidden(false);
    }
    if (name === "reels") setTimeout(fitReelBox, 60);
  };
  setTimeout(autoSync, 800);

  // ============================================================ 9. v31.4: call events are normal sided chat bubbles
  // Any call log row in #msgs (centred banner, red outline) is hidden and replaced by a directional bubble:
  // right side if I placed the call, left side if they called me. Detection is by markup + text, so it works
  // whichever older script rendered the row; the source row is kept (hidden) so re-renders stay in sync.
  const callSvg = (extra) => `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>${extra || ""}</svg>`;
  const P_CALL = callSvg(), P_CALL_MISSED = callSvg('<path d="m15 3 6 6M21 3l-6 6"/>');
  const P_VCALL = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="14" height="12" rx="2.5"/><path d="m16 10 6-3v10l-6-3z"/></svg>';
  const CALL_DUR = /(\d+\s*h\s*)?(\d+\s*m\s*)?\d+\s*s\b|\b\d{1,2}:\d{2}(?::\d{2})?\b(?!\s*[ap]\.?m)|\b\d+\s*(?:min|mins|minutes|sec|secs|seconds)\b/i;
  function callInfo(node, text) {
    const tEl = node.querySelector("time, .t, .m-time, .time, .ts, [class*='time']");
    const stamp = tEl ? tEl.textContent.trim() : "";
    const body = stamp ? text.replace(stamp, " ") : text;
    const cls = (node.getAttribute("class") || "") + " " + Array.from(node.querySelectorAll("[class]")).map((n) => n.getAttribute("class")).join(" ");
    const missed = /missed|no answer|unanswered|declined|cancel/i.test(body) || /miss/i.test(cls);
    const video = /video/i.test(body) || /video/i.test(cls);
    const dur = missed ? "" : ((body.match(CALL_DUR) || [""])[0] || "").trim();
    const uidEl = node.matches("[data-uid],[data-sender-id],[data-from],[data-caller]") ? node : node.querySelector("[data-uid],[data-sender-id],[data-from],[data-caller]");
    const uid = uidEl ? (uidEl.dataset.uid || uidEl.dataset.senderId || uidEl.dataset.from || uidEl.dataset.caller || "") : "";
    const dir = (node.dataset.dir || node.dataset.direction || "").toLowerCase();
    let mine = node.classList.contains("mine") || !!node.querySelector(".mine") || /^(out|outgoing|mine|me)$/.test(dir)
      || node.dataset.mine === "1" || node.dataset.mine === "true" || /\b(outgoing|out)\b/i.test(cls);
    if (!mine && uid && S.user) mine = uid === S.user.id;
    if (!mine && !uid && /\b(you called|outgoing|you cancelled|you started)\b/i.test(body)) mine = true;
    if (mine && /\b(incoming|called you|you missed)\b/i.test(body) && !node.classList.contains("mine")) mine = false;
    return { missed, video, dur, stamp, mine };
  }
  function callBubbleHtml(c) {
    const kind = c.video ? "video" : "voice";
    const title = c.mine
      ? (c.video ? "Video call" : "Audio call")
      : c.missed
        ? (c.video ? "Missed video call" : "Missed audio call")
        : (c.video ? "Video call" : "Audio call");
    const ic = !c.mine && c.missed ? P_CALL_MISSED : c.video ? P_VCALL : P_CALL;
    return `<div class="m-unit"><div class="bubble loka-call-bub" role="button" tabindex="0" data-v31-callback="${kind}" aria-label="${esc(title)}. Tap to call back">`
      + `<span class="txt loka-call-txt"><span class="loka-call-svg">${ic}</span><span>${esc(title)}</span></span>`
      + `${c.stamp ? `<span class="t">${esc(c.stamp)}</span>` : ""}</div></div>`;
  }
  function dressCalls(box) {
    $$(':scope > [data-v31-call="dressed"]', box).forEach((row) => {            // the source was re-rendered away: drop the orphan
      const src = row.previousElementSibling;
      if (!src || src.dataset.v31Call !== "src") row.remove();
    });
    Array.from(box.children).forEach((el) => {
      if (el.dataset.v31Call || el.dataset.callcard || el.hasAttribute("data-lk-day")) return;
      if (el.querySelector(".loka-call-bub")) return;
      const text = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!text || text.length > 140 || !/call/i.test(text)) return;
      const tagged = /call/i.test(el.getAttribute("class") || "") || !!el.querySelector('[class*="call" i], [data-call], [data-kind="call"]') || el.dataset.kind === "call" || el.hasAttribute("data-call");
      if (!tagged || el.querySelector("video, audio, textarea, input")) return;
      const row = document.createElement("div");
      const c = callInfo(el, text);
      row.className = "mrow" + (c.mine ? " mine" : "");
      row.dataset.v31Call = "dressed";
      if (el.dataset.ts) row.dataset.ts = el.dataset.ts;
      row.innerHTML = callBubbleHtml(c);
      el.dataset.v31Call = "src";
      el.style.setProperty("display", "none", "important");
      el.after(row);
    });
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-v31-callback]");
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const video = b.dataset.v31Callback === "video";
    const btns = $$('.conv-head .loka-dm-call, .conv-head [data-action*="call"]').filter((x) => x.offsetParent && !x.hidden);
    const pick = btns.find((x) => video === /video/i.test((x.dataset.action || "") + " " + (x.getAttribute("aria-label") || ""))) || btns[0];
    if (pick) pick.click(); else toast("Calling isn't available in this chat", "err");
  });

  // One date label per day (hide any other script's separator), and exactly one audio call button in a DM header.
  const DAY_RX = /^(today|yesterday|(mon|tues|wednes|thurs|fri|satur|sun)day|\d{1,2} [a-z]{3,9},? \d{4}|[a-z]{3,9} \d{1,2},? \d{4})$/i;
  function tidyChat() {
    const box = $("#msgs");
    if (box) Array.from(box.children).forEach((el) => {
      if (el.hasAttribute("data-lk-day") || el.classList.contains("mrow") || el.classList.contains("loka-older-row") || el.style.display === "none") return;
      if (DAY_RX.test(el.textContent.trim())) el.style.setProperty("display", "none", "important");
    });
    if (box) dressCalls(box);
    const mine = $(".conv-head .loka-dm-call");
    if (mine) {
      const other = $$('.conv-head [data-action*="call"]').some((b) => b !== mine && b.offsetParent);
      if (mine.hidden !== other) mine.hidden = other;
    }
  }

  // Smooth opacity fade-in for newly loaded feed cards, thumbnails & videos
  function armMediaFade(root) {
    const scope = root || document;
    $$("#feed img, #feed video, #reels img, #reels video, .w-next img", scope).forEach((el) => {
      if (el.dataset.fadeArmed) return;
      el.dataset.fadeArmed = "1";
      if (el.tagName === "IMG") {
        if (el.complete && el.naturalWidth > 0) { el.dataset.fade = "ready"; return; }
        el.dataset.fade = "pending";
        const done = () => { el.dataset.fade = "ready"; };
        el.addEventListener("load", done, { once: true });
        el.addEventListener("error", done, { once: true });
      } else if (el.tagName === "VIDEO") {
        if (el.readyState >= 2 || el.getAttribute("poster")) { el.dataset.fade = "ready"; return; }
        el.dataset.fade = "pending";
        let doneFlag = false;
        const done = () => { if (doneFlag) return; doneFlag = true; el.dataset.fade = "ready"; };
        ["loadeddata", "canplay", "playing", "error"].forEach((ev) => el.addEventListener(ev, done, { once: true }));
        setTimeout(done, 1200);
      }
    });
  }

  // v28.7: runs on the shared LokaBus batch (observer paused during the callback) instead of a private body observer
  onDom((batch) => {
    try {
      const r = document.body.dataset.route;
      if (batch) {
        const hasExternalAdd = (batch.added || []).some((n) => !isInOptSheet(n));
        const hasExternalText = (batch.text || []).some((n) => !isInOptSheet(n));
        if (!hasExternalAdd && !hasExternalText && $(".v25-opt-sheet, .v25-opts-sheet")) return;
      }
      paint();                       // v25.4 #2: always re-evaluate FAB visibility on any DOM/route change
      if (r === "messages" || r === "you") paintPresenceBadges();
      if (r === "messages") { tidyChat(); syncSeasonFx(); loadMeta(); }
      else {
        stopSeasonFx();
        if (r === "settings") { paintDndRow(); paintSyncRow(); }
        else if (r === "home") { $$(".p1-media").forEach(dressVideo); armMediaFade(document); }
        else if (r === "reels") { fitReelBox(); armMediaFade(document); }
      }
    } catch (e) { console.warn("v25 paint", e); }
  }, { pauseOnBusy: true });

  // v25.4 #2: re-evaluate FAB visibility on route changes, tab switches, and bottom-nav taps (immediate, no observer delay).
  onRoute((name) => { paint(); paintPresenceBadges(); syncHomeChrome(); armMediaFade(document); if (name === "messages") syncSeasonFx(); else stopSeasonFx(); });
  if (App.actions && App.actions["msg-tab"]) {
    const msgTab0 = App.actions["msg-tab"];
    App.actions["msg-tab"] = function () {
      const r = msgTab0.apply(this, arguments);
      requestAnimationFrame(paint);
      return r;
    };
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest(".v25-opt-sheet, .v25-opts-sheet, [data-opt-mute], [role='switch']")) return;
    if (e.target.closest("#bottomnav, [data-action], .tabs button, [data-v17tab]")) requestAnimationFrame(paint);
  }, true);

  // ============================================================ 10. Smooth Instagram-Style Pull-to-Refresh (zero overlap)
  const PTR_SPRING = "transform 280ms cubic-bezier(0.32, 0.72, 0, 1)";
  const ptrState = { route: "", active: false, busy: false, startX: 0, startY: 0, pullY: 0, cfg: null };

  function ensurePtrSlot(parent, anchor, cls, pill) {
    if (!parent) return null;
    let slot = parent.querySelector("." + cls);
    if (!slot) {
      slot = document.createElement("div");
      slot.className = "loka-ptr-slot " + cls;
      slot.setAttribute("aria-hidden", "true");
      slot.innerHTML = pill ? '<div class="loka-ptr-pill"><span class="loka-ptr-spin"></span></div>' : '<span class="loka-ptr-spin"></span>';
      if (anchor && anchor.parentNode === parent) anchor.after(slot);
      else parent.prepend(slot);
    }
    return slot;
  }

  function isPtrBlockedOverlayOrSubpage() {
    if ($(".modal-back, .drawer-back, .story-view, .v25-pfp, .v25-full, .v23-viewer, .v26-videowrap:not(.minimized), .p1-bs, #loka-cam, .wa-stk-browser, .wa-stk-search")) return true;
    const vis = (el) => !!(el && !el.closest("[hidden]") && (el.offsetParent !== null || getComputedStyle(el).position === "fixed"));
    if ($$(".v32-page, #v18-channel, #v18-user, #v18-hist, #v32-set, #v32-lib, #v32-prem").some(vis)) return true;
    return false;
  }

  function isPtrRouteAllowed() {
    if (isPtrBlockedOverlayOrSubpage()) return false;
    const r = document.body.dataset.route;
    const h = (location.hash || "").split("?")[0];
    if (r === "home") {
      return !h || h === "#" || h === "#/" || h === "#/home";
    }
    if (r === "messages") {
      if (document.body.classList.contains("in-chat") || $("#chat-wrap.has-conv")) return false;
      return h === "#/messages";
    }
    return false;
  }

  function getPtrConfig() {
    if (!isPtrRouteAllowed()) return null;
    const r = document.body.dataset.route;
    if (r === "home") {
      const page = $('[data-pane="home"] > .page'), tabs = $(".sticky-tabs", page), feed = $("#feed", page);
      if (!page || !tabs || !feed) return null;
      return {
        route: "home",
        canRefresh: () => !document.body.classList.contains("home-topbar-hidden"),
        maxPull: 92,
        threshold: 54,
        restPull: 52,
        canStart: (target) => !target.closest("#story-bar, .sticky-tabs, .hscroll, input, textarea, select, [data-drag-handle], .v34-drag-handle, .drawer, .modal, .v32-page, #v18-channel, .v18-page") && !hasScrolledAncestor(target) && getHomeScrollY() <= 1,
        targets: () => [$("#feed", page)],
        slot: () => ensurePtrSlot(page, tabs, "loka-ptr-home", false),
        layoutSlot: (slot, y) => {
          slot.style.height = y > 0 ? y + "px" : "0px";
          slot.style.marginBottom = y > 0 ? "-" + y + "px" : "0px";
        },
        refresh: () => (App.pullRefreshHome ? App.pullRefreshHome() : Promise.resolve()),
      };
    }
    if (r === "messages" && !document.body.classList.contains("in-chat")) {
      const listWrap = $('[data-pane="messages"] #chat-list'), search = $(".chat-search", listWrap);
      if (!listWrap || !search) return null;
      return {
        route: "messages",
        canRefresh: () => !$(("#chat-list"))?.classList.contains("notes-tucked"),
        maxPull: 92,
        threshold: 54,
        restPull: 52,
        canStart: (target) => {
          if (!target.closest("#chat-list") || target.closest(".chat-head, .chat-search, .hscroll, input, textarea, .drawer, .modal")) return false;
          const v17 = $("#v17-list"), v17Ch = $("#v17-channels"), src = $("#chat-scroll");
          const active = v17 && !v17.hidden ? v17 : (v17Ch && !v17Ch.hidden ? v17Ch : src);
          return !active || active.scrollTop <= 1;
        },
        targets: () => [$("#v23-tray", listWrap), $("#notes-row", listWrap), $(".v17-mh", listWrap), $("#v17-newch", listWrap), $("#v17-list", listWrap), $("#v17-channels", listWrap), $("#chat-scroll", listWrap)].filter(Boolean),
        slot: () => ensurePtrSlot(listWrap, search, "loka-ptr-chats", false),
        layoutSlot: (slot, y) => {
          slot.style.height = y > 0 ? y + "px" : "0px";
          slot.style.marginBottom = y > 0 ? "-" + y + "px" : "0px";
        },
        refresh: () => (App.pullRefreshChats ? App.pullRefreshChats() : Promise.resolve()),
      };
    }
    return null;
  }

  function applyPtrVisual(cfg, pullY, animate, spinning) {
    if (!cfg) return;
    const targets = cfg.targets();
    targets.forEach((el) => {
      el.style.transition = animate ? PTR_SPRING : "none";
      el.style.transform = pullY > 0 ? `translate3d(0, ${pullY.toFixed(1)}px, 0)` : "";
      el.style.willChange = pullY > 0 || animate ? "transform" : "";
    });
    const slot = cfg.slot();
    if (!slot) return;
    slot.classList.toggle("active", pullY > 6 || !!spinning);
    slot.classList.toggle("spinning", !!spinning);
    if (cfg.route !== "reels") {
      slot.style.transition = animate ? "height 280ms cubic-bezier(0.32, 0.72, 0, 1), margin-bottom 280ms cubic-bezier(0.32, 0.72, 0, 1)" : "none";
      slot.style.overflow = "hidden";
    }
    if (cfg.layoutSlot) cfg.layoutSlot(slot, pullY, !!spinning);
    const spin = $(".loka-ptr-spin", slot);
    if (spin && cfg.route !== "reels") {
      const p = Math.min(1, pullY / cfg.threshold);
      spin.style.opacity = spinning || pullY > 8 ? String(spinning ? 1 : Math.min(1, (pullY - 8) / 28)) : "0";
      if (!spinning) spin.style.transform = `scale(${(0.65 + 0.35 * p).toFixed(3)}) rotate(${Math.round(p * 220)}deg)`;
      else spin.style.transform = "";
    }
  }

  function settlePtr(cfg) {
    if (!cfg) return;
    applyPtrVisual(cfg, 0, true, false);
    setTimeout(() => {
      if (ptrState.active || ptrState.busy) return;
      cfg.targets().forEach((el) => { el.style.transition = ""; el.style.transform = ""; el.style.willChange = ""; });
      const slot = cfg.slot();
      if (slot) { slot.classList.remove("active", "spinning"); if (cfg.layoutSlot) cfg.layoutSlot(slot, 0, false); }
    }, 300);
  }

  let ptrId = null;
  document.addEventListener("touchstart", (e) => {
    if (!ptrState.busy) {
      ptrId = null;
      ptrState.active = false;
      ptrState.pullY = 0;
      ptrState.cfg = null;
      ptrState.route = "";
    }
    if (ptrState.busy || !e.touches || e.touches.length !== 1) return;
    if (!isPtrRouteAllowed()) return;
    if (e.target && e.target.closest && e.target.closest(".v32-page, #v18-channel, #v18-user, #v18-hist, .v18-page, .modal, .drawer, .p1-bs, [data-drag-handle], .v34-drag-handle, .v34-drag-lift")) return;
    const cfg = getPtrConfig();
    if (!cfg || (cfg.canRefresh && !cfg.canRefresh()) || !cfg.canStart(e.target)) return;
    const t = e.touches[0];
    if (cfg.route === "home" && t.clientX <= 36) return;
    ptrId = t.identifier;
    ptrState.cfg = cfg;
    ptrState.route = cfg.route;
    ptrState.active = false;
    ptrState.startX = t.clientX;
    ptrState.startY = t.clientY;
    ptrState.pullY = 0;
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (ptrState.busy || ptrId === null || !ptrState.cfg || !e.touches) return;
    if (!isPtrRouteAllowed()) {
      const cfg = ptrState.cfg, wasActive = ptrState.active;
      ptrId = null; ptrState.active = false; ptrState.pullY = 0; ptrState.cfg = null; ptrState.route = "";
      if (wasActive && cfg) settlePtr(cfg);
      return;
    }
    const t = Array.from(e.touches).find((x) => x.identifier === ptrId);
    if (!t) return;
    const dx = t.clientX - ptrState.startX;
    const dy = t.clientY - ptrState.startY;
    if (!ptrState.active) {
      if (ptrState.route === "home" && ptrState.startX <= 36) { ptrId = null; ptrState.cfg = null; return; }
      if (dy < -4 || Math.abs(dx) > Math.abs(dy) * 0.9) { ptrId = null; ptrState.cfg = null; return; }
      if (dy < 10) return;
      if (!ptrState.cfg.canStart(e.target)) { ptrId = null; ptrState.cfg = null; return; }
      ptrState.active = true;
    }
    if (e.cancelable) e.preventDefault();
    const raw = Math.max(0, dy - 10);
    const max = ptrState.cfg.maxPull;
    ptrState.pullY = max * (1 - Math.exp(-raw / (max * 1.55)));
    applyPtrVisual(ptrState.cfg, ptrState.pullY, false, ptrState.pullY >= ptrState.cfg.threshold);
  }, { passive: false });

  async function finishPtrTouch() {
    if (ptrId === null && !ptrState.active) return;
    ptrId = null;
    const cfg = ptrState.cfg, pulled = ptrState.pullY, wasActive = ptrState.active;
    ptrState.active = false;
    ptrState.pullY = 0;
    ptrState.cfg = null;
    if (!wasActive || !cfg) return;
    if (pulled >= cfg.threshold) {
      ptrState.busy = true;
      applyPtrVisual(cfg, cfg.restPull, true, true);
      try { await Promise.all([cfg.refresh(), new Promise((r) => setTimeout(r, 340))]); }
      catch (e) { /* keep current feed if offline */ }
      finally {
        ptrState.busy = false;
        settlePtr(cfg);
      }
    } else {
      settlePtr(cfg);
    }
  }
  document.addEventListener("touchend", finishPtrTouch, { passive: true });
  document.addEventListener("touchcancel", finishPtrTouch, { passive: true });
})();
