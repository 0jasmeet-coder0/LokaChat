/* LokaChat v24 (loaded last): draggable bottom sheets (drag up = full height, drag down = close), Instagram-style audio picker skin,
   You page History row + individual history cards, History tab label, uniform 9:16 profile Reels grids.
   The composer, share sheet and tray live in v23.js, the reply unit in chat.js, the splash in v10.js. */
(function () {
  "use strict";
  const App = window.App, S = App.S;
  const { $, $$, esc } = App;
  const svg = (d, n) => `<svg viewBox="0 0 24 24" width="${n || 20}" height="${n || 20}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const CHEV = svg('<path d="m9 5 7 7-7 7"/>', 22);
  const SCISSORS = svg('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>', 26);
  const isReel = (p) => !!p && (p.type === "clip" || p.format === "reel");

  // ============================================================ draggable sheets
  const SNAP = "transform 240ms cubic-bezier(0.22,1,0.36,1)";
  function closeSheet(el) {
    el.style.transition = SNAP; el.style.transform = "translate3d(0,100%,0)";
    setTimeout(() => { try { App.actions["close-modal"](el); } catch (e) { /* already closed */ } }, 240);
  }
  function wireSheet(el) {
    if (!el || el._v24) return;
    el._v24 = 1;
    let grab = $(":scope > .v24-grab", el);
    if (!grab) { grab = document.createElement("div"); grab.className = "v24-grab"; grab.dataset.noswipe = ""; el.insertBefore(grab, el.firstChild); }
    let y0 = 0, t0 = 0, dy = 0, on = false;
    const full = () => el.classList.contains("v24-full");
    grab.addEventListener("pointerdown", (e) => {
      on = true; y0 = e.clientY; t0 = performance.now(); dy = 0; el.style.transition = "none";
      try { grab.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    });
    grab.addEventListener("pointermove", (e) => {
      if (!on) return;
      dy = e.clientY - y0;
      if (dy > 0) el.style.transform = `translate3d(0,${dy}px,0)`;
      else if (dy < -36 && !full()) { el.classList.add("v24-full"); el.style.transform = ""; y0 = e.clientY; dy = 0; }   // drag up -> full height
    });
    const end = () => {
      if (!on) return; on = false;
      const v = dy / Math.max(1, performance.now() - t0);                         // px per ms
      el.style.transition = SNAP;
      if (full() && dy > 110 && dy < 280 && v < 1.1) { el.classList.remove("v24-full"); el.style.transform = ""; }   // full -> half
      else if (dy > 110 || (dy > 30 && v > 0.7)) closeSheet(el);                                                   // half -> closed
      else el.style.transform = "";
      setTimeout(() => { if (!on) el.style.transition = ""; }, 260);
    };
    grab.addEventListener("pointerup", end);
    grab.addEventListener("pointercancel", end);
  }
  const root = document.getElementById("modal-root");
  const scanSheets = () => $$(".modal.sheet11, .modal.v24-music").forEach(wireSheet);
  if (root) new MutationObserver(scanSheets).observe(root, { childList: true, subtree: true });
  scanSheets();

  // ============================================================ audio picker skin: scissors SVG, sheet class
  const library = App.musicLibrary;
  if (library) {
    App.musicLibrary = function () {
      const m = library.apply(this, arguments);
      try {
        if (m && m.el) {
          m.el.classList.remove("wide", "note-win"); m.el.classList.add("sheet11", "v24-music");
          const cut = $(".v22-cut", m.el); if (cut) { cut.innerHTML = SCISSORS; cut.setAttribute("aria-label", "Trim clip"); }
          wireSheet(m.el);
        }
      } catch (e) { console.warn("v24 music", e); }
      return m;
    };
  }

  // ============================================================ You page + History + profile grids
  const thumbOf = (p) => { const t = App.postThumb ? App.postThumb(p) : ""; return t ? `<img src="${esc(t)}" alt="" loading="lazy">` : ""; };
  function youHub() {
    const you = $("#v18-you"); if (!you) return;
    const row = $('.v18-h[data-to="/history"]', you);
    if (!row) return;
    if (!row.dataset.v24) {                                       // "History ›" (bold monochrome chevron), no "View all"
      row.dataset.v24 = "1";
      row.innerHTML = `<b class="v24-hist">History<i class="v24-chev">${CHEV}</i></b>`;
      row.setAttribute("aria-label", "Open watch history");
    }
    const strip = row.nextElementSibling;
    if (strip && strip.classList.contains("v18-strip") && !strip.dataset.v24) {   // one card per Reel / video, each opens its own player
      const seen = new Set(), list = [];
      for (const i of (App.cacheGet("history") || [])) {
        if (!i || !i.post || i.post.type === "story" || seen.has(i.post.id)) continue;
        seen.add(i.post.id); list.push(i.post); if (list.length >= 16) break;
      }
      if (list.length) {
        strip.dataset.v24 = "1"; App.remember(list);
        strip.innerHTML = list.map((p) => `<div class="v18-card ${isReel(p) ? "reel" : ""}" data-action="open-post" data-id="${esc(p.id)}"><div class="th">${thumbOf(p)}</div>
          <b>${esc(p.title || p.caption || (isReel(p) ? "Reel" : "Video"))}</b><small>${esc((p.author && p.author.display_name) || "")}</small></div>`).join("");
      }
    }
  }
  function historyTabs() {
    const b = $('#v18-hist [data-action="v18-hf"][data-k="reels"]');
    if (b && b.textContent !== "Reels") b.textContent = "Reels";
  }
  function reelGrids() {
    $$(".gridp").forEach((g) => {
      const prof = g.closest(".v13-prof-page"), own = g.closest("#you-grid");
      const reels = !!((prof && $('.v13-ptabs [data-tab="reels"].on', prof)) || (own && $('#you-tabs [data-tab="reels"].on')));
      if (g.classList.contains("v24-reels") !== reels) g.classList.toggle("v24-reels", reels);
    });
  }
  let queued = false;
  const mo = new MutationObserver(() => {
    if (queued) return; queued = true;
    requestAnimationFrame(() => {
      queued = false;
      [youHub, historyTabs, reelGrids].forEach((fn) => { try { fn(); } catch (e) { console.warn("v24 " + fn.name, e); } });
      mo.takeRecords();
    });
  });
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
})();
