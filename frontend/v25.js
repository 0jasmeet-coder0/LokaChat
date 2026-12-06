/* LokaChat v25 (loaded last): SVG-only UI, bottom-sheet physics, channel FAB / pictures / stories, 1:1 image cropper. */
(function () {
  "use strict";
  const App = window.App, S = App.S, api = window.LokaApi;
  const { $, $$, esc, toast, fail } = App;
  const svg = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const face = (mouth) => `<circle cx="12" cy="12" r="9"/><path d="M9 9.5h.01M15 9.5h.01${mouth}"/>`;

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
  const USER = ".m-bubble,.m-text,.bubble,.cm-text,.tx,.v25-cap,.v23-snap,[contenteditable],textarea,svg,script,style";
  const CHROME = "button,.btn,.menu,.att-menu,#toast-root,.tabs,h1,h2,h3,h4,label,header,.reacts,.mctx-pill,.mctx-menu,.v17-nheart,.liker,.v18-pav,.nb-trk,.v13-note,.muted";
  function cleanText(node) {
    const el = node.parentElement, text = node.nodeValue;
    if (!el || !text || !has(text) || el.closest(USER) || !el.closest(CHROME)) return;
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
    [root, ...root.querySelectorAll("[placeholder],[title],[aria-label]")].forEach((el) => ["placeholder", "title", "aria-label"].forEach((a) => {
      const v = el.getAttribute(a);
      if (v && has(v)) el.setAttribute(a, v.replace(RX, "").trim());
    }));
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), found = [];
    while (walker.nextNode()) found.push(walker.currentNode);
    found.forEach(cleanText);
  }
  new MutationObserver((list) => list.forEach((m) => {
    if (m.type === "characterData") cleanText(m.target); else m.addedNodes.forEach(scrub);
  })).observe(document.body, { subtree: true, childList: true, characterData: true });
  scrub(document.body);
  // without a GIPHY key the GIF drawer only holds emoji stickers, so its buttons are hidden
  if (!(window.LOKA_CONFIG || {}).GIPHY_KEY) {
    const css = document.createElement("style");
    css.textContent = '[data-action="pick-gif"]{display:none!important}';
    document.head.appendChild(css);
  }

  // ============================================================ 2. bottom sheets: never above the open point, swipe down anywhere
  const isSheet = (el) => el.classList.contains("sheet11") || window.matchMedia("(max-width: 767px)").matches;
  const FLAT = "M4 8 L18 8 L32 8";
  function morph(grab, p) { $("path", grab).setAttribute("d", `M${4 + 6 * p} ${8 - 3 * p} L18 ${8 + 3 * p} L${32 - 6 * p} ${8 - 3 * p}`); }
  function wire(el) {
    if (el._v25 || !isSheet(el)) return;
    el._v25 = 1; el.classList.add("v25-sheet");
    if (el.matches(".v21-share, .v18-share")) $$(":scope > .x", el).forEach((x) => x.remove());   // share closes by swipe or backdrop
    const grab = document.createElement("div");
    grab.className = "v25-grab"; grab.dataset.noswipe = "";
    grab.innerHTML = `<svg width="36" height="16" viewBox="0 0 36 16" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${FLAT}"/></svg>`;
    el.insertBefore(grab, el.firstChild);
    let y0 = null, x0 = 0, t0 = 0, dy = 0, live = false;
    const atTop = (node) => { for (; node && node !== el.parentElement; node = node.parentElement) if (node.scrollTop > 0) return false; return true; };
    const start = (x, y, target) => {
      if (target.closest("input[type=range], .wave, [data-nosheet]") || !atTop(target)) { y0 = null; return; }
      x0 = x; y0 = y; t0 = performance.now(); dy = 0; live = false;
    };
    const move = (x, y, ev) => {
      if (y0 === null) return;
      const d = y - y0;
      if (!live) {
        if (d < -6 || Math.abs(x - x0) > Math.abs(d) + 6) { y0 = null; return; }   // scrolling or sideways: leave it alone
        if (d < 6) return;
        live = true; el.style.transition = "none";
      }
      if (ev.cancelable) ev.preventDefault();
      dy = Math.max(0, d);                                                          // never upward past the open point
      el.style.transform = `translate3d(0,${dy}px,0)`;
      morph(grab, Math.min(1, dy / 40));
    };
    const end = () => {
      if (y0 === null) return;
      y0 = null; if (!live) return;
      live = false;
      const fast = dy > 30 && dy / Math.max(1, performance.now() - t0) > 0.6;
      el.style.transition = "transform 240ms cubic-bezier(0.22,1,0.36,1)";
      el.addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); }, { capture: true, once: true });
      if (dy > 110 || fast) { el.style.transform = "translate3d(0,100%,0)"; setTimeout(() => App.actions["close-modal"](el), 230); }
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
  const modalRoot = $("#modal-root");
  new MutationObserver(() => $$(".modal", modalRoot).forEach(wire)).observe(modalRoot, { childList: true, subtree: true });

  // ============================================================ 3. 1:1 circular cropper -> JPEG blob (null when cancelled)
  App.cropImage = (file) => new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That image can't be opened")); };
    img.onload = () => {
      URL.revokeObjectURL(url);
      const N = 720, el = document.createElement("div");
      el.className = "v25-full"; el.dataset.noswipe = "";
      el.innerHTML = `<div class="v25-crop"><canvas width="${N}" height="${N}"></canvas></div><input type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom">
        <div class="v25-cbar"><button type="button" class="v25-round" data-k="no" aria-label="Cancel">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button><button type="button" class="v25-round" data-k="ok" aria-label="Use this picture">${svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>')}</button></div>`;
      document.body.appendChild(el);
      const cv = $("canvas", el), ctx = cv.getContext("2d"), zoom = $("input", el), base = N / Math.min(img.width, img.height);
      let z = 1, x = 0, y = 0, pinch = 0;
      const pts = new Map();
      const draw = () => {
        const w = img.width * base * z, h = img.height * base * z;
        x = Math.max(-(w - N) / 2, Math.min((w - N) / 2, x)); y = Math.max(-(h - N) / 2, Math.min((h - N) / 2, y));
        ctx.fillStyle = "#000"; ctx.fillRect(0, 0, N, N);
        ctx.drawImage(img, (N - w) / 2 + x, (N - h) / 2 + y, w, h);
      };
      const setZoom = (v) => { z = Math.max(1, Math.min(4, v)); zoom.value = z; draw(); };
      const box = $(".v25-crop", el);
      box.addEventListener("pointerdown", (e) => { box.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = 0; });
      box.addEventListener("pointermove", (e) => {
        const p = pts.get(e.pointerId); if (!p) return;
        const k = N / box.clientWidth, now = { x: e.clientX, y: e.clientY };
        pts.set(e.pointerId, now);
        if (pts.size === 2) {
          const [a, b] = Array.from(pts.values()), d = Math.hypot(a.x - b.x, a.y - b.y);
          if (pinch) setZoom(z * (d / pinch));
          pinch = d;
        } else { x += (now.x - p.x) * k; y += (now.y - p.y) * k; draw(); }
      });
      const up = (e) => { pts.delete(e.pointerId); pinch = 0; };
      box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
      box.addEventListener("wheel", (e) => { e.preventDefault(); setZoom(z - e.deltaY / 500); }, { passive: false });
      zoom.addEventListener("input", () => setZoom(Number(zoom.value)));
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const b = e.target.closest("[data-k]"); if (!b) return;
        if (b.dataset.k === "no") { el.remove(); resolve(null); return; }
        cv.toBlob((blob) => { el.remove(); if (blob) resolve(blob); else reject(new Error("Couldn't crop the image")); }, "image/jpeg", 0.9);
      });
      draw();
    };
    img.src = url;
  });
  const pickFile = (accept, done) => {
    const input = document.createElement("input");
    input.type = "file"; input.accept = accept;
    input.addEventListener("change", () => { if (input.files[0]) done(input.files[0]); });
    input.click();
  };
  App.pickAvatar = () => pickFile("image/*", async (f) => {
    try {
      const blob = await App.cropImage(f); if (!blob) return;
      const path = `${S.user.id}/avatar-${Date.now()}.jpg`;
      await api.upload(path, blob, "image/jpeg");
      S.user = { ...S.user, ...(await api.patch("/users/me", { avatar_path: path })) };
      toast("Profile picture updated"); App.route();
    } catch (e) { fail(e, "Couldn't update your picture"); }
  });

  // ============================================================ 4. channels: FAB, pictures, group stories
  let meta = new Map(), metaFor = "", metaAt = 0, busy = false;
  async function loadMeta(force) {
    if (busy || !S.user || (!force && metaFor === S.user.id && Date.now() - metaAt < 45000)) return;
    busy = true; metaAt = Date.now(); metaFor = S.user.id;
    try { meta = new Map((await api.get("/v25/channels/meta")).items.map((c) => [c.id, c])); paint(); }
    catch (e) { console.warn("v25 channels", e); } finally { busy = false; }
  }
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
    if (c.avatar_url && av.dataset.v25 !== c.avatar_url) { av.dataset.v25 = c.avatar_url; av.innerHTML = `<img class="v25-pic" src="${esc(c.avatar_url)}" alt="">`; }
    av.classList.toggle("v25-ring", c.stories.length > 0);
  }
  function paint() {
    const onMessages = document.body.dataset.route === "messages" && !document.body.classList.contains("in-chat");
    fab.hidden = !(S.user && onMessages && S.msgTab === "channels");
    if (!S.user || metaFor !== S.user.id) return;
    $$('[data-action="open-chat"][data-id]').forEach((row) => { const c = meta.get(row.dataset.id); if (c) dress($(".avatar", row), c); });
    const info = $('.conv-head [data-action="chat-info"]'), open = info && meta.get(info.dataset.id);
    if (open) {
      const av = $(".conv-head .avatar"); dress(av, open);
      if (av && !av._v25) { av._v25 = 1; av.addEventListener("click", () => { const c = meta.get(open.id); if (c && c.stories.length) openStories(c); }); }
    }
    const list = $("#v17-list");
    if (!list) return;
    let bar = $("#v25-stories");
    const live = Array.from(meta.values()).filter((c) => c.stories.length);
    const key = live.map((c) => c.id + c.stories.length + c.avatar_url).join();
    if (!bar) { bar = document.createElement("div"); bar.id = "v25-stories"; bar.className = "v25-stories hscroll"; bar.dataset.noswipe = ""; list.before(bar); }
    if (bar.dataset.key !== key) {
      bar.dataset.key = key;
      bar.innerHTML = live.map((c) => `<button type="button" data-c="${esc(c.id)}"><span class="v25-ring">${c.avatar_url ? `<img class="v25-pic" src="${esc(c.avatar_url)}" alt="">` : svg('<path d="M5 9h15M4 15h15M10 3 8 21M16 3l-2 18"/>')}</span><small>${esc(c.title)}</small></button>`).join("");
      bar.onclick = (e) => { const b = e.target.closest("[data-c]"); if (b) openStories(meta.get(b.dataset.c)); };
    }
    if (bar.hidden !== !live.length) bar.hidden = !live.length;
  }

  async function publish(id, file, story) {
    try {
      let blob = file;
      if (!story) { blob = await App.cropImage(file); if (!blob) return; }
      if (blob.size > 25 * 1024 * 1024) throw new Error("Files can be up to 25 MB");
      const mime = blob.type || "image/jpeg", ext = (mime.split("/")[1] || "jpg").replace(/[^a-z0-9]/g, "").slice(0, 5);
      const path = `${S.user.id}/channel-${Date.now()}.${ext}`;
      await api.upload(path, blob, mime);
      if (story) await api.post(`/v25/channels/${id}/stories`, { path, mime });
      else await api.put(`/v25/channels/${id}/avatar`, { path });
      toast(story ? "Story posted" : "Picture updated"); loadMeta(true);
    } catch (e) { fail(e, "Couldn't upload"); }
  }
  const chatInfo = App.actions["chat-info"];
  App.actions["chat-info"] = function (el) {
    const r = chatInfo.apply(this, arguments), id = el.dataset.id;
    loadMeta().then(() => {
      const c = meta.get(id), drawer = $$(".drawer.info").pop(), head = drawer && $(".info-head", drawer);
      if (!c || !head) return;
      dress($(".avatar", head), c);
      if (!c.can_manage || $(".v25-manage", drawer)) return;
      const row = document.createElement("div");
      row.className = "v25-manage";
      row.innerHTML = '<button type="button" class="btn sm" data-k="pic">Change picture</button><button type="button" class="btn sm" data-k="story">Add story</button>';
      row.addEventListener("click", (e) => {
        const k = e.target.dataset.k; if (!k) return;
        pickFile(k === "pic" ? "image/*" : "image/*,video/*", (f) => publish(id, f, k === "story"));
      });
      head.after(row);
    });
    return r;
  };

  // ============================================================ 5. sync encrypted messages across devices (opt-in)
  // The key bundle is sealed here with a passphrase (PBKDF2 + AES-GCM). The passphrase is never sent or stored.
  const KEYS = "loka_device_keys_v8", DEV = "loka_device_id_v8", PREV = "loka_device_prev_v8";
  const ls = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const parse = (k, d) => { try { return JSON.parse(ls(k)) || d; } catch (e) { return d; } };
  const markKey = () => "loka_sync:" + S.user.id;
  const unlocked = () => (!!ls(DEV) && ls(markKey()) === ls(DEV)) || ls("loka_bk:" + S.user.id) === "have";   // second test: pre-25.1 backups
  const serverBlob = async () => { const b = (await api.get("/auth/me")).key_backup; return b && b !== "off" ? b : null; };

  function askPass(title, help, fresh) {
    return new Promise((done) => {
      let value = null;
      const field = (k, ph) => `<input type="password" data-${k} placeholder="${ph}" autocomplete="off" style="width:100%;margin-top:8px">`;
      const m = App.modal(`<h3>${title}</h3><p class="muted small">${help}</p>${field("a", "Sync passphrase")}${fresh ? field("b", "Repeat passphrase") : ""}
        <div class="modal-actions"><button type="button" class="btn primary" data-ok>Continue</button></div>`, { onClose: () => done(value) });
      $("[data-ok]", m.el).addEventListener("click", () => {
        const a = $("[data-a]", m.el).value;
        if (fresh && a.length < 8) { toast("Use at least 8 characters", "err"); return; }
        if (fresh && a !== $("[data-b]", m.el).value) { toast("Passphrases don't match", "err"); return; }
        if (a) { value = a; m.close(); }
      });
    });
  }
  async function upload(pass) {
    await window.LokaCrypto.ensureDevice();
    const bundle = { deviceId: ls(DEV), keys: parse(KEYS, null), prev: parse(PREV, []) };
    if (!bundle.keys) throw new Error("This browser couldn't save a key to sync");
    await api.put("/e2ee/backup", { backup: await window.LokaCrypto.backupSeal(pass, bundle) });
    localStorage.setItem(markKey(), bundle.deviceId);
  }
  async function unlock(blob) {
    const pass = await askPass("Unlock your messages", "Enter your sync passphrase to read your encrypted chats on this device.", false);
    if (!pass) return;
    let data;
    try { data = await window.LokaCrypto.backupOpen(pass, blob); } catch (e) { toast("Wrong passphrase", "err"); return; }
    if (!data || !data.keys || !data.deviceId) { toast("That backup is damaged", "err"); return; }
    await window.LokaCrypto.ensureDevice();
    const old = new Map();
    [...parse(PREV, []), ...(data.prev || []), { id: ls(DEV), keys: parse(KEYS, null) }]
      .forEach((p) => { if (p && p.id && p.keys && p.id !== data.deviceId) old.set(p.id, p); });
    localStorage.setItem(PREV, JSON.stringify(Array.from(old.values()).slice(-10)));
    localStorage.setItem(KEYS, JSON.stringify(data.keys));
    localStorage.setItem(DEV, data.deviceId);
    try { await upload(pass); }   // adds this browser's earlier identity to the backup for the other devices
    catch (e) { localStorage.setItem(markKey(), data.deviceId); console.warn("v25 sync upload", e); }
    location.reload();
  }

  const asked = new Set();
  async function autoUnlock() {
    if (!S.user || asked.has(S.user.id) || unlocked() || App.topModal()) return;
    asked.add(S.user.id);
    try { const blob = await serverBlob(); if (blob) await unlock(blob); }
    catch (e) { asked.delete(S.user.id); }
  }
  const routed = App.onRouted;
  App.onRouted = function () { if (routed) routed.apply(this, arguments); setTimeout(autoUnlock, 1200); };
  setTimeout(autoUnlock, 2500);

  const settings = App.paintSettings11;
  App.paintSettings11 = function (box) {
    if (settings) settings.apply(this, arguments);
    const sec = $$(".s11-sec", box).find((s) => /Privacy/.test(($(".set-sec", s) || {}).textContent || ""));
    if (!sec || $(".v25-sync", sec)) return;
    sec.insertAdjacentHTML("beforeend", `<button type="button" class="set-row v25-sync" role="switch" aria-checked="false" disabled>${App.icon("lock")}<span class="grow">Sync encrypted messages across devices</span><i class="v25-sw"></i></button>
      <button type="button" class="set-row v25-unlock" hidden>${App.icon("key")}<span class="grow">Enter sync passphrase on this device</span></button>`);
    const sw = $(".v25-sync", sec), again = $(".v25-unlock", sec);
    let blob = null;
    const show = () => { sw.disabled = false; sw.setAttribute("aria-checked", String(!!blob)); again.hidden = !blob; };
    serverBlob().then((b) => { blob = b; show(); }).catch(() => {});
    again.addEventListener("click", () => unlock(blob).catch((e) => fail(e, "Couldn't unlock")));
    sw.addEventListener("click", async () => {
      sw.disabled = true;
      try {
        if (blob) {
          if (await App.confirm("Turn off sync?", "The encrypted key backup is deleted. New devices won't read older messages. Devices you already unlocked keep their access.", "Turn off")) {
            await api.del("/e2ee/backup");
            localStorage.removeItem(markKey()); localStorage.removeItem("loka_bk:" + S.user.id);
            blob = null; toast("Sync is off");
          }
        } else {
          const pass = await askPass("Turn on sync", "Choose a passphrase. You'll type it once on each new device. LokaChat never receives it and can't reset it.", true);
          if (pass) { await upload(pass); blob = await serverBlob(); toast("Sync is on"); }
        }
      } catch (e) { fail(e, "Couldn't change sync"); }
      show();
    });
  };

  let queued = false;
  const mo = new MutationObserver(() => {
    if (queued) return; queued = true;
    requestAnimationFrame(() => {
      queued = false;
      try { if (document.body.dataset.route === "messages") loadMeta(); paint(); } catch (e) { console.warn("v25 paint", e); }
      mo.takeRecords();
    });
  });
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden", "data-route"] });
})();
