/* LokaChat v28.7 core performance layer. Load this FIRST (before every other script) so later files can register on it.
   - window.LokaBus  : ONE debounced (120ms) MutationObserver on document.body + one route bus, shared by v25 / v26 / v27.
                       The observer is disconnected while callbacks run, so a callback's own DOM writes never re-trigger the bus.
   - window.LokaMedia: global single-media lock. When an audible <video>/<audio> starts, every other audible one is paused.
                       Muted / zero-volume elements, cosmetic decor layers and WebRTC (srcObject) streams are exempt. */
(function () {
  "use strict";
  if (window.LokaBus) return;

  const now = () => (window.performance && performance.now ? performance.now() : Date.now());

  // ============================================================ 1. LokaBus: shared DOM + route bus
  const WAIT = 120;                                   // debounce window (ms): first mutation opens it, the batch flushes at the end
  const MAX_REMOVED = 400;                            // cap on removed-node records kept per batch
  const OPTS = { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden", "data-route"] };
  const domEntries = new Set(), routeFns = new Set();
  const stats = { flushes: 0, lastMs: 0, maxMs: 0, skipped: 0, deferred: 0 };
  let added = new Set(), text = new Set(), removed = [], attrs = false;
  let timer = 0, idleTimer = 0, idleRaf = 0, muteDepth = 0, observing = false;
  let scrollUntil = 0, typeUntil = 0;
  let idleAdded = new Set(), idleText = new Set(), idleRemoved = [], idleAttrs = false;

  const isScrolling = () => Date.now() < scrollUntil;
  const isTyping = () => Date.now() < typeUntil;
  const isBusy = () => isScrolling() || isTyping();

  const bumpScroll = () => { scrollUntil = Date.now() + 150; };
  const bumpType = () => { typeUntil = Date.now() + 190; };
  document.addEventListener("scroll", bumpScroll, { capture: true, passive: true });
  document.addEventListener("wheel", bumpScroll, { capture: true, passive: true });
  document.addEventListener("touchmove", bumpScroll, { capture: true, passive: true });
  document.addEventListener("input", bumpType, { capture: true, passive: true });
  document.addEventListener("keydown", bumpType, { capture: true, passive: true });
  document.addEventListener("compositionstart", bumpType, { capture: true, passive: true });

  const matchRoute = (rule, routeName) => {
    if (!rule) return true;
    if (typeof rule === "function") return !!rule(routeName);
    if (Array.isArray(rule)) return rule.includes(routeName);
    return routeName === rule;
  };

  function collect(list) {
    const scrollingNow = isScrolling();
    for (const m of list) {
      if (m.type === "childList") {
        m.addedNodes.forEach((n) => added.add(n));
        if (removed.length < MAX_REMOVED) m.removedNodes.forEach((n) => { if (removed.length < MAX_REMOVED) removed.push({ node: n, parent: m.target }); });
      } else if (m.type === "characterData") {
        text.add(m.target);
      } else {
        if (m.attributeName === "data-route" && m.target === document.body) {
          routeCheck();
          attrs = true;
          continue;
        }
        // Never queue deferred post-scroll batches from chrome-hidden / scroll-tilt / class churn on mounted pages
        if (m.attributeName === "class") {
          if (scrollingNow || m.target === document.body) continue;
          if (m.target && m.target.nodeType === 1 && m.target.closest && m.target.closest("#view, #main, .v32-page, #v18-channel, #v18-hist")) continue;
        }
        attrs = true;
      }
    }
  }
  const pending = () => added.size > 0 || text.size > 0 || removed.length > 0 || attrs;
  function schedule() {
    if (!timer && pending()) timer = setTimeout(flush, WAIT);
  }
  function scheduleIdleFlush() {
    if (idleTimer || idleRaf) return;
    const delay = Math.max(24, Math.max(scrollUntil, typeUntil) - Date.now() + 16);
    idleTimer = setTimeout(() => {
      idleTimer = 0;
      if (isBusy()) { scheduleIdleFlush(); return; }
      idleRaf = requestAnimationFrame(() => {
        idleRaf = 0;
        if (isBusy()) { scheduleIdleFlush(); return; }
        const idleEntries = Array.from(domEntries).filter((e) => e.pauseOnBusy);
        if (!idleEntries.length || (!idleAdded.size && !idleText.size && !idleRemoved.length && !idleAttrs)) {
          idleAdded.clear(); idleText.clear(); idleRemoved = []; idleAttrs = false;
          return;
        }
        const batch = { added: Array.from(idleAdded), text: Array.from(idleText), removed: idleRemoved, attrs: idleAttrs, at: now() };
        idleAdded = new Set(); idleText = new Set(); idleRemoved = []; idleAttrs = false;
        const rName = current().name;
        mute(() => {
          for (const entry of idleEntries) {
            if (!matchRoute(entry.route, rName)) continue;
            try { entry.fn(batch); } catch (e) { console.warn("LokaBus idle callback", e); }
          }
        });
      });
    }, delay);
  }
  const mo = new MutationObserver((list) => { collect(list); schedule(); });
  function connect() {
    if (observing || muteDepth > 0 || !document.body) return;
    mo.observe(document.body, OPTS);
    observing = true;
  }
  function disconnect() {
    if (!observing) return;
    collect(mo.takeRecords());                       // keep anything that happened before the pause
    mo.disconnect();
    observing = false;
  }

  function flush() {
    timer = 0;
    if (!pending()) return;
    if (!domEntries.size) { added = new Set(); text = new Set(); removed = []; attrs = false; stats.skipped++; return; }
    muteDepth++;
    disconnect();
    const batch = { added: Array.from(added), text: Array.from(text), removed, attrs, at: now() };
    added = new Set(); text = new Set(); removed = []; attrs = false;
    const t0 = now(), rName = current().name, busy = isBusy();
    let anyIdle = false;
    try {
      for (const entry of Array.from(domEntries)) {
        if (!matchRoute(entry.route, rName)) continue;
        if (entry.pauseOnBusy && busy) { anyIdle = true; continue; }
        try { entry.fn(batch); } catch (e) { console.warn("LokaBus dom callback", e); }
      }
      if (anyIdle) {
        stats.deferred++;
        batch.added.forEach((n) => idleAdded.add(n));
        batch.text.forEach((n) => idleText.add(n));
        if (idleRemoved.length < MAX_REMOVED) batch.removed.forEach((x) => { if (idleRemoved.length < MAX_REMOVED) idleRemoved.push(x); });
        if (batch.attrs) idleAttrs = true;
        scheduleIdleFlush();
      }
    } finally {
      muteDepth--;
      connect();                                     // writes made by the callbacks above are never observed
      const ms = now() - t0;
      stats.flushes++; stats.lastMs = ms; if (ms > stats.maxMs) stats.maxMs = ms;
    }
  }

  /** Run fn with the shared observer paused (synchronous work only). Nested calls are safe. */
  function mute(fn) {
    muteDepth++;
    disconnect();
    try { return fn(); }
    finally {
      muteDepth--;
      connect();
      schedule();
    }
  }

  // ---- route bus: hashchange, popstate and <body data-route> changes, de-duplicated
  let routeTimer = 0, lastKey = "";
  const current = () => {
    const b = document.body;
    const fromHash = (location.hash || "").replace(/^#\/?/, "").split(/[/?]/)[0];
    return { name: (b && b.dataset.route) || fromHash || "home", hash: location.hash || "" };
  };
  function routeCheck() {
    if (routeTimer) return;
    // deferred one tick so the app's own hashchange handler has set S.route / data-route first
    routeTimer = setTimeout(() => {
      routeTimer = 0;
      const r = current(), key = r.name + "|" + r.hash;
      if (key === lastKey) return;
      lastKey = key;
      for (const fn of Array.from(routeFns)) {
        try { fn(r.name, r); } catch (e) { console.warn("LokaBus route callback", e); }
      }
    }, 0);
  }
  window.addEventListener("hashchange", routeCheck);
  window.addEventListener("popstate", routeCheck);

  function start() {
    lastKey = (() => { const r = current(); return r.name + "|" + r.hash; })();
    connect();
  }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start, { once: true });

  // ---- layer audit (console helper): lists fixed/absolute body-level layers whose z-index sits outside the v28 tiers
  window.LokaLayers = {
    TIERS: { base: 1, header: 20, nav: 40, dock: 45, sheet: 100, overlay: 200, toast: 300 },
    audit() {
      const ok = new Set([1, 20, 40, 45, 90, 100, 200, 300]), out = [];
      document.querySelectorAll("body > *, #app > *").forEach((el) => {
        const cs = getComputedStyle(el), z = parseInt(cs.zIndex, 10);
        if ((cs.position === "fixed" || cs.position === "absolute") && !isNaN(z) && !ok.has(z)) {
          out.push({ el, z, id: el.id, cls: String(el.className || "") });
        }
      });
      if (console.table) console.table(out.map(({ id, cls, z }) => ({ id, cls, z })));
      return out;
    },
  };

  window.LokaBus = {
    /** fn(batch): batch = { added: Node[], text: Node[], removed: {node,parent}[], attrs: boolean, at }. opts: { route, pauseOnBusy }. Returns an unsubscribe. */
    onDomChange(fn, opts) {
      const o = opts || {};
      const entry = { fn, route: o.route || null, pauseOnBusy: !!o.pauseOnBusy };
      domEntries.add(entry);
      return () => domEntries.delete(entry);
    },
    /** fn(name, {name, hash}) after the route or hash changes. Returns an unsubscribe. */
    onRoute(fn) { routeFns.add(fn); return () => routeFns.delete(fn); },
    mute,
    flush() { clearTimeout(timer); timer = 0; disconnect(); connect(); flush(); },
    route: () => current(),
    isScrolling,
    isTyping,
    isBusy,
    stats,
    WAIT,
  };

  // ============================================================ 2. LokaMedia: one audible media element at a time
  const Media = window.HTMLMediaElement;
  if (!Media || !Media.prototype.play) return;
  const proto = Media.prototype, nativePlay = proto.play;
  const DECOR = ".v27-custom-asset, .v27-decor-img, .v27-banner-img, .v26-gl-stage video, [data-loka-decor], [data-loka-media='free']";
  const PINGPONG_MS = 450;                             // an element evicted this recently may not grab audio back without a user gesture
  const playing = new Set();                           // includes detached new Audio() objects, which querySelectorAll can't see
  const wired = new WeakSet(), freed = new WeakSet(), evictedAt = new WeakMap();
  let owner = null, claiming = false, enabled = true;

  const isFree = (el) => {
    if (!el || freed.has(el)) return true;
    if (el.srcObject) return true;                     // WebRTC calls / live rooms: never paused, never pause others
    if (el.muted || el.volume === 0) return true;      // silent previews and background decor
    try { return !!(el.matches && el.matches(DECOR)); } catch (e) { return false; }
  };
  const gesture = () => !navigator.userActivation || navigator.userActivation.isActive;

  function wire(el) {
    if (wired.has(el)) return;
    wired.add(el);
    const drop = () => { playing.delete(el); if (owner === el) owner = null; };
    el.addEventListener("pause", drop);
    el.addEventListener("ended", drop);
    el.addEventListener("emptied", drop);
    el.addEventListener("volumechange", () => { if (!el.paused && !isFree(el) && !claim(el)) el.pause(); });
  }

  /** Make el the single audible element. Returns false when el is ping-ponging against the current owner. */
  function claim(el) {
    if (!enabled || claiming || isFree(el)) return true;
    const out = evictedAt.get(el);
    if (out && now() - out < PINGPONG_MS && owner && owner !== el && !owner.paused && !gesture()) return false;
    claiming = true;
    try {
      const others = new Set(playing);
      document.querySelectorAll("video, audio").forEach((m) => others.add(m));
      others.forEach((m) => {
        if (m === el || m.paused || isFree(m)) return;
        evictedAt.set(m, now());
        try { m.pause(); } catch (e) { /* ignore */ }
      });
      owner = el;
    } finally { claiming = false; }
    return true;
  }

  proto.play = function () {
    let ok = true;
    try { wire(this); ok = claim(this); } catch (e) { ok = true; }
    if (!ok) return Promise.reject(new DOMException("Another media element is playing", "AbortError"));
    playing.add(this);
    return nativePlay.apply(this, arguments);
  };

  // autoplay attributes and native controls start playback without calling .play(): media events don't bubble, so capture
  document.addEventListener("play", (e) => {
    const el = e.target;
    if (!(el instanceof Media)) return;
    wire(el); playing.add(el);
    if (!claim(el)) el.pause();
  }, true);
  document.addEventListener("volumechange", (e) => {
    const el = e.target;
    if (el instanceof Media) wire(el);
  }, true);

  window.LokaMedia = {
    /** Pause every audible element except `keep`. */
    pauseAll(keep) {
      const all = new Set(playing);
      document.querySelectorAll("video, audio").forEach((m) => all.add(m));
      all.forEach((m) => { if (m !== keep && !m.paused && !isFree(m)) { try { m.pause(); } catch (e) { /* ignore */ } } });
    },
    /** Exempt an element (also works for detached Audio objects). */
    free(el) { if (el) freed.add(el); return el; },
    isFree,
    get owner() { return owner && !owner.paused ? owner : null; },
    get enabled() { return enabled; },
    set enabled(v) { enabled = !!v; },
  };
})();
