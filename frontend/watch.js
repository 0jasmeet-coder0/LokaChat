/* =====================================================================
   LokaChat - watch.js   (v4, extended in v6)
   Comments (optimistic, replies, likes), the custom video player, the
   YouTube-style Theater Watch page and the Instagram-style Reels feed.
   ===================================================================== */
(function () {
  "use strict";
  const { S, $, $$, esc, icon, avatar, toast, fail } = App;
  const api = window.LokaApi;
  const isVideo = (p) => (p.mime || "").startsWith("video/");

  // ============================================================ comments
  const ckey = (id) => "comments:" + id;
  const list = (id) => App.cacheGet(ckey(id)) || [];
  const postOf = (id) => S.postCache.get(id);

  const openThreads = new Set();
  const readSet = (k) => { try { return new Set(JSON.parse(localStorage.getItem(k) || "[]")); } catch (e) { return new Set(); } };
  const cDisliked = readSet("loka_disliked_c"), cSaved = readSet("loka_saved_c");   // device-only
  const flip1 = (set, key, id) => {
    set.has(id) ? set.delete(id) : set.add(id);
    try { localStorage.setItem(key, JSON.stringify(Array.from(set).slice(-300))); } catch (e) { /* ignore */ }
    return set.has(id);
  };
  function commentHtml(c, replies, post, kids) {
    const a = c.author || {}, tmp = c.id.startsWith("tmp-");
    const by = (post && post.author) || null;
    const ids = `data-cid="${esc(c.id)}" data-pid="${esc(c.post_id)}"`;
    const open = openThreads.has(c.id);
    // Creator Heart: the creator can heart any comment (it is their like); everyone else sees the badge
    const owner = !!(by && by.id === S.user.id);
    const badge = by ? `<span class="cm-heart" title="Liked by the creator">${avatar(by, "xs")}${icon("heart")}</span>` : "";
    const heart = owner && !tmp ? `<button type="button" data-action="c-like" ${ids} aria-label="Creator heart" aria-pressed="${!!c.liked}">${c.liked ? badge : icon("heart")}</button>`
      : (!owner && c.creator_liked ? badge : "");
    const gif = c.gif_url ? (c.gif_url.startsWith("sticker:") ? `<div class="cm-sticker">${esc(c.gif_url.slice(8))}</div>` : `<img class="cm-gif" src="${esc(c.gif_url)}" alt="GIF" loading="lazy">`) : "";
    return `<div class="cm ${tmp ? "pending" : ""} ${c.pinned ? "is-pinned" : ""}" data-cid="${esc(c.id)}"><span data-action="open-profile" data-user="${esc(a.username || "")}">${avatar(a, "s")}</span><div class="grow">
      ${c.pinned ? `<div class="cm-pinned">${icon("pin")}Pinned by @${esc((by && by.username) || "creator")}</div>` : ""}
      <div class="cm-h"><b class="${c.pinned ? "cm-pill" : ""}" data-action="open-profile" data-user="${esc(a.username)}">@${esc(a.username)}${App.verifiedBadge(a)}</b> <span class="muted small">${App.timeAgo(c.created_at)}</span></div>
      ${c.body ? `<div class="cm-b">${esc(c.body)}</div>` : ""}${gif}
      <div class="cm-a"><button type="button" class="${c.liked ? "on" : ""}" data-action="c-like" ${ids} aria-label="Like">${icon("thumbup")}<span>${c.likes ? App.num(c.likes) : ""}</span></button>
        <button type="button" class="${cDisliked.has(c.id) ? "on" : ""}" data-action="c-dislike" ${ids} aria-label="Dislike">${icon("thumbdown")}</button>
        ${heart}
        ${tmp ? "" : `<button type="button" data-action="c-reply" data-cid="${esc(c.id)}" data-user="${esc(a.username)}">Reply</button>`}
        ${tmp ? "" : `<button type="button" class="cm-more" data-action="c-more" ${ids} aria-label="Comment options">${icon("more")}</button>`}</div>
      ${replies.length ? `<button type="button" class="cm-toggle" data-action="c-replies" ${ids} aria-expanded="${open}">${replies.length} ${replies.length === 1 ? "reply" : "replies"}${icon("chevron-down")}</button>
      <div class="cm-replies" ${open ? "" : "hidden"}>${replies.map((r) => commentHtml(r, kids(r.id), post, kids)).join("")}</div>` : ""}</div></div>`;
  }
  App.actions["c-replies"] = (el) => {
    const cid = el.dataset.cid;
    openThreads.has(cid) ? openThreads.delete(cid) : openThreads.add(cid);
    paintComments(el.dataset.pid);
  };
  App.actions["c-dislike"] = (el) => { flip1(cDisliked, "loka_disliked_c", el.dataset.cid); paintComments(el.dataset.pid); };
  App.actions["c-more"] = (el) => {
    const pid = el.dataset.pid, c = list(pid).find((x) => x.id === el.dataset.cid), post = postOf(pid);
    if (!c) return;
    const a = c.author || {}, owner = !!(post && post.author.id === S.user.id), ref = { dataset: { cid: c.id, pid } };
    const rows = [
      [icon("share"), "Share", async () => {
        const text = `@${a.username}: ${c.body || "GIF"}\n${location.origin + location.pathname}#/watch/${pid}`;
        try { if (navigator.share && !App.isDesktop()) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast("Copied"); } }
        catch (e) { if (e && e.name !== "AbortError") toast("Couldn't share", "err"); }
      }],
      [icon("flag"), "Report", () => App.actions.report({ dataset: { type: "comment", id: c.id, label: "this comment" } })],
      [icon("bookmark"), cSaved.has(c.id) ? "Unsave" : "Save", () => toast(flip1(cSaved, "loka_saved_c", c.id) ? "Saved on this device" : "Removed")],
    ];
    if (owner && !c.parent_id) rows.push([icon("pin"), c.pinned ? "Unpin" : "Pin", () => App.actions["c-pin"](ref)]);
    if (owner || a.id === S.user.id) rows.push([icon("trash"), "Delete", () => App.actions["c-del"](ref)]);
    App.p1Menu(rows);
  };
  function paintComments(id) {
    const all = list(id), post = postOf(id);
    const newest = App.commentSort === "new";
    const tops = all.filter((c) => !c.parent_id).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (newest ? 0 : (b.likes || 0) - (a.likes || 0)) || new Date(b.created_at) - new Date(a.created_at)), kids = (pid) => all.filter((c) => c.parent_id === pid).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    $$(`[data-comments="${id}"]`).forEach((box) => {
      const body = $(".cm-list", box); if (!body) return;
      body.innerHTML = tops.length ? tops.map((c) => commentHtml(c, kids(c.id), post, kids)).join("") : `<p class="muted small center" style="padding:18px 0">No comments yet. Be the first.</p>`;
      watchLines(body);
      const h = $(".cm-count", box); if (h) h.textContent = all.length + (all.length === 1 ? " Comment" : " Comments");
    });
    $$(`[data-ccount="${id}"]`).forEach((n) => { n.textContent = App.num(all.length); });
    if (App.paintCommentPreview) App.paintCommentPreview(id);
  }
  /** Connector lines: from the bottom of a parent's picture to each reply's picture. */
  function drawLines(body) {
    $$(".cm-line", body).forEach((x) => x.remove());
    $$(".cm-replies:not([hidden])", body).forEach((wrap) => {
      const cm = wrap.parentElement.parentElement, base = cm.getBoundingClientRect(), pa = cm.firstElementChild.getBoundingClientRect();
      if (!pa.height) return;
      const x = pa.left + pa.width / 2;
      Array.from(wrap.children).forEach((kid) => {
        const a = kid.firstElementChild.getBoundingClientRect(), line = document.createElement("i");
        line.className = "cm-line";
        line.style.cssText = `left:${x - base.left - 0.75}px;top:${pa.bottom - base.top}px;width:${a.left - x + 0.75}px;height:${a.top + a.height / 2 - pa.bottom}px`;
        cm.appendChild(line);
      });
    });
  }
  function watchLines(body) {
    if (body.p1Lines) body.p1Lines.disconnect();
    drawLines(body);
    if (!window.ResizeObserver) return;
    body.p1Lines = new ResizeObserver(() => drawLines(body));      // GIFs and fonts change heights after paint
    $$(".cm", body).forEach((c) => body.p1Lines.observe(c));
  }
  /** Mount the comments UI for a post into `box` (renders cached comments instantly, then refreshes). */
  App.mountComments = (box, id) => {
    box.dataset.comments = id;
    box.innerHTML = `<div class="cm-sort">${[["top", "Top"], ["new", "Newest"]].map(([k, l]) => `<button type="button" class="${(App.commentSort || "top") === k ? "on" : ""}" data-action="c-sort" data-sort="${k}" data-pid="${esc(id)}">${l}</button>`).join("")}</div>
      <div class="cm-list"><div class="spinner"></div></div>
      <form class="cm-form" data-form="comment"><input type="hidden" name="post_id" value="${esc(id)}"><input type="hidden" name="parent_id" value="">
        <div class="cm-reply-chip" hidden><span></span><button type="button" data-action="c-reply-cancel" aria-label="Cancel reply">${icon("close")}</button></div>
        <input type="hidden" name="gif_url" value="">
        <div class="row">${avatar(S.user, "s")}<input name="body" maxlength="500" placeholder="Comment..." autocomplete="off">
        <button class="gif-btn" type="button" data-action="c-gif" aria-label="Add a GIF or sticker">GIF</button>
        <button class="cm-send" type="submit" aria-label="Send comment" title="Send">${icon("send")}</button></div>
        <div class="cm-gifchip" hidden></div><div class="cm-pick-host"></div></form>`;
    if (App.cacheGet(ckey(id))) paintComments(id);
    App.swr(ckey(id), async () => (await api.get(`/posts/${id}/comments`)).comments, () => paintComments(id), { fresh: 8000 })
      .catch((e) => { const l = $(".cm-list", box); if (l && !App.cacheGet(ckey(id))) l.innerHTML = `<p class="muted small center">${esc(App.errText(e))}</p>`; });
  };
  App.openComments = (id) => {
    const s = App.p1Sheet({ title: "Comments", cls: "p1-comments", info: "Comments are public and not encrypted. Dislikes and saved comments stay on this device." });
    App.mountComments(s.body, id);
  };
  App.actions.comments = (el, ev) => { ev.stopPropagation(); App.openComments(el.dataset.id); };
  App.actions["c-sort"] = (el) => {
    App.commentSort = el.dataset.sort;
    $$("button", el.parentNode).forEach((b) => b.classList.toggle("on", b === el));
    paintComments(el.dataset.pid);
  };

  App.forms.comment = async (form, data) => {
    const id = data.post_id, body = (data.body || "").trim(), gifUrl = data.gif_url || "";
    if (!body && !gifUrl) return;
    const input = form.querySelector("input[name=body]");
    input.value = ""; clearGif(form);
    const tmp = { id: "tmp-" + crypto.randomUUID(), post_id: id, parent_id: data.parent_id || null, body, gif_url: gifUrl, likes: 0, liked: false, created_at: new Date().toISOString(), author: { id: S.user.id, username: S.user.username, display_name: S.user.display_name, avatar_url: S.user.avatar_url } };
    const all = list(id); all.unshift(tmp); App.cacheSet(ckey(id), all);
    const p = postOf(id); if (p) p.comments = (p.comments || 0) + 1;
    for (let up = tmp.parent_id; up; up = (list(id).find((c) => c.id === up) || {}).parent_id) openThreads.add(up);
    resetReply(form); paintComments(id);
    try {
      const r = await api.post("/posts/comment", { post_id: id, body, parent_id: tmp.parent_id || undefined, gif_url: gifUrl || undefined });
      const cur = list(id), i = cur.findIndex((c) => c.id === tmp.id);
      if (i >= 0) cur[i] = r.comment;
      if (p) p.comments = r.comments;
      paintComments(id);
    } catch (e) {
      App.cacheSet(ckey(id), list(id).filter((c) => c.id !== tmp.id));
      if (p) p.comments = Math.max(0, (p.comments || 1) - 1);
      input.value = body; paintComments(id); throw e;
    }
  };
  function clearGif(form) {
    form.elements.gif_url.value = ""; const chip = $(".cm-gifchip", form); if (chip) { chip.hidden = true; chip.innerHTML = ""; }
    const host = $(".cm-pick-host", form); if (host) host.innerHTML = "";
  }
  App.actions["c-gif"] = (el) => {
    const form = el.closest("form"), host = $(".cm-pick-host", form);
    if (host.innerHTML) { host.innerHTML = ""; return; }
    host.innerHTML = '<div class="cm-picker"></div>';
    App.gifPicker($(".cm-picker", host), (url) => {
      form.elements.gif_url.value = url; host.innerHTML = "";
      const chip = $(".cm-gifchip", form); chip.hidden = false;
      chip.innerHTML = (url.startsWith("sticker:") ? `<span class="st">${esc(url.slice(8))}</span>` : `<img src="${esc(url)}" alt="">`) + `<span>attached</span><button type="button" class="icon-btn" data-action="c-gif-x" aria-label="Remove">${icon("close")}</button>`;
      form.elements.body.focus();
    });
  };
  App.actions["c-gif-x"] = (el) => clearGif(el.closest("form"));
  App.actions["c-pin"] = async (el) => {
    const id = el.dataset.pid, before = list(id).map((c) => ({ ...c })), c = list(id).find((x) => x.id === el.dataset.cid);
    if (!c) return;
    const to = !c.pinned;
    list(id).forEach((x) => { x.pinned = to && x.id === c.id; }); paintComments(id);
    try { await api.post("/comments/pin", { comment_id: c.id }); toast(to ? "Comment pinned" : "Comment unpinned"); const r = await api.get(`/posts/${id}/comments`); App.cacheSet(ckey(id), r.comments); paintComments(id); }
    catch (e) { App.cacheSet(ckey(id), before); paintComments(id); fail(e); }
  };
  function resetReply(form) {
    form.elements.parent_id.value = ""; const chip = $(".cm-reply-chip", form); if (chip) chip.hidden = true;
  }
  App.actions["c-reply"] = (el) => {
    const form = $(".cm-form", el.closest("[data-comments]")); if (!form) return;
    form.elements.parent_id.value = el.dataset.cid;
    const chip = $(".cm-reply-chip", form); chip.hidden = false; $("span", chip).textContent = "Replying to @" + el.dataset.user;
    form.elements.body.focus();
  };
  App.actions["c-reply-cancel"] = (el) => resetReply(el.closest("form"));
  App.actions["c-like"] = async (el) => {
    const id = el.dataset.pid, c = list(id).find((x) => x.id === el.dataset.cid);
    if (!c || c.id.startsWith("tmp-")) return;
    const was = { liked: c.liked, likes: c.likes, creator_liked: c.creator_liked };
    const post = postOf(id), byCreator = !!(post && post.author.id === S.user.id);
    c.liked = !c.liked; c.likes = Math.max(0, c.likes + (c.liked ? 1 : -1)); if (byCreator) c.creator_liked = c.liked; paintComments(id);
    try { const r = await api.post("/comments/like", { comment_id: c.id }); c.liked = r.liked; c.likes = r.likes; if (byCreator) c.creator_liked = r.liked; paintComments(id); }
    catch (e) { Object.assign(c, was); paintComments(id); fail(e); }
  };
  App.actions["c-del"] = async (el) => {
    const id = el.dataset.pid, before = list(id).slice();
    if (!(await App.confirm("Delete comment?", "Replies to it are removed too.", "Delete", true))) return;
    const gone = el.dataset.cid, dead = new Set([gone]);
    for (let n = 0; n < 3; n++) before.forEach((c) => { if (dead.has(c.parent_id)) dead.add(c.id); });
    App.cacheSet(ckey(id), before.filter((c) => !dead.has(c.id))); paintComments(id);
    try { const r = await api.del("/comments/" + gone); const p = postOf(id); if (p) p.comments = r.comments; paintComments(id); }
    catch (e) { App.cacheSet(ckey(id), before); paintComments(id); fail(e); }
  };

  // ============================================================ custom video player
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const QUALITIES = ["Auto", "1080p", "720p", "480p", "360p"];

  // ---------- v29: two-step quality sheet, choice remembered across videos ----------
  const QKEY = "loka_video_quality";
  const Q_BASIC = ["Auto", "High", "Saver"];
  const Q_ADV = ["1440p60", "1080p60", "720p60", "480p", "360p", "240p", "144p"];
  const Q_TIERS = {
    Auto: { h: 0, fps: 30, label: "Auto", name: "Auto" },
    High: { h: 2160, fps: 60, label: "High", name: "Higher picture quality" },
    Saver: { h: 360, fps: 24, label: "Saver", name: "Data saver" },
    "1440p60": { h: 1440, fps: 60, label: "1440p60", name: "1440p60" },
    "1080p60": { h: 1080, fps: 60, label: "1080p60", name: "1080p60" },
    "720p60": { h: 720, fps: 60, label: "720p60", name: "720p60" },
    "480p": { h: 480, fps: 30, label: "480p", name: "480p" },
    "360p": { h: 360, fps: 30, label: "360p", name: "360p" },
    "240p": { h: 240, fps: 24, label: "240p", name: "240p" },
    "144p": { h: 144, fps: 15, label: "144p", name: "144p" },
  };
  const Q_OLD = { "1080p": "1080p60", "720p": "720p60" };
  const qNorm = (q) => (Q_TIERS[q] ? q : Q_OLD[q] || "Auto");
  const qName = (q) => (Q_TIERS[qNorm(q)] ? Q_TIERS[qNorm(q)].name : q);
  const qShort = (q, eff) => (q === "Auto" ? "Auto" + (eff ? " · " + eff + "p" : "") : Q_TIERS[q] ? Q_TIERS[q].label : q);
  const savedQuality = () => { try { return qNorm(localStorage.getItem(QKEY)); } catch (e) { return "Auto"; } };
  const qSvg = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const Q_CHECK = qSvg('<path d="m5 12.5 4.5 4.5L19 7.5"/>');
  const Q_CHEV_R = qSvg('<path d="m9 5 7 7-7 7"/>');
  const Q_CHEV_L = qSvg('<path d="m15 5-7 7 7 7"/>');

  /** Enforce resolution + frame-rate playback constraints on the player element & canvas scaler. */
  function attachQualityScaler(root, v, onChange) {
    const canvas = document.createElement("canvas");
    canvas.className = "vp-canvas";
    v.insertAdjacentElement("afterend", canvas);
    const ctx = canvas.getContext("2d");
    let q = "Auto", target = 0, fps = 30, running = false, handle = 0, last = 0;
    const autoHeight = () => {
      const c = navigator.connection || {};
      if (c.saveData) return 360;
      if (c.effectiveType === "slow-2g" || c.effectiveType === "2g") return 240;
      if (c.effectiveType === "3g") return 480;
      const want = Math.ceil((root.clientHeight || 360) * (window.devicePixelRatio || 1));
      return [360, 480, 720, 1080, 1440].find((t) => t >= want) || 1440;
    };
    const stop = () => {
      running = false;
      if (v.cancelVideoFrameCallback && handle) { try { v.cancelVideoFrameCallback(handle); } catch (e) { /* ignore */ } }
      cancelAnimationFrame(handle);
      handle = 0;
    };
    const draw = () => {
      if (!running) return;
      const vw = v.videoWidth, vh = v.videoHeight, now = performance.now();
      const minGap = Math.max(15, Math.floor(1000 / Math.max(1, fps)) - 1);
      if (vw && vh && now - last >= minGap) {
        last = now;
        const w = Math.max(2, Math.round((target * vw) / vh));
        if (canvas.width !== w || canvas.height !== target) { canvas.width = w; canvas.height = target; }
        try { ctx.drawImage(v, 0, 0, w, target); } catch (e) { /* ignore */ }
      }
      handle = v.requestVideoFrameCallback ? v.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
    };
    const apply = () => {
      const tier = Q_TIERS[q] || Q_TIERS.Auto;
      const want = q === "Auto" ? autoHeight() : tier.h;
      const vh = v.videoHeight || 0;
      target = want;
      fps = tier.fps || 30;
      root.dataset.quality = q;
      v.dataset.quality = q;
      v.preload = (q === "Saver" || want <= 240) ? "metadata" : "auto";
      const scale = vh && want < vh;
      root.classList.toggle("scaled", !!scale);
      stop();
      if (scale) { running = true; draw(); }
      if (onChange) onChange({ q, effective: scale ? want : (vh || 0) });
    };
    v.addEventListener("loadedmetadata", apply);
    window.addEventListener("resize", apply);
    if (navigator.connection && navigator.connection.addEventListener) navigator.connection.addEventListener("change", apply);
    return {
      set(next) { q = qNorm(next); apply(); },
      get q() { return q; },
      destroy() {
        stop();
        v.removeEventListener("loadedmetadata", apply);
        window.removeEventListener("resize", apply);
        if (navigator.connection && navigator.connection.removeEventListener) navigator.connection.removeEventListener("change", apply);
        canvas.remove();
        root.classList.remove("scaled");
      },
    };
  }

  function openQualitySheet(current, effectiveP, pick) {
    const mr = $("#modal-root"), fs = document.fullscreenElement;
    if (mr && fs && mr.parentNode !== fs) fs.appendChild(mr);
    const row = (q, on) => `<button type="button" data-q="${esc(q)}" aria-pressed="${on}"><span class="v29-qck">${on ? Q_CHECK : ""}</span><span>${esc(q === "Auto" ? "Auto (recommended)" : qName(q))}</span></button>`;
    const currentText = current === "Auto" && effectiveP ? "Auto (" + effectiveP + "p)" : qName(current);
    const bodyHtml = (advanced) => `<div class="v29-qsheet" role="dialog" aria-label="Video quality">
      ${advanced ? `<button type="button" data-qback aria-label="Back to quality options"><span class="v29-qck">${Q_CHEV_L}</span><span>Advanced</span></button>`
        : `<h4>Quality for current video · ${esc(currentText)}</h4>`}
      ${(advanced ? Q_ADV : Q_BASIC).map((q) => row(q, q === current)).join("")}
      ${advanced ? "" : `<button type="button" data-adv aria-pressed="${Q_ADV.includes(current)}"><span class="v29-qck">${Q_ADV.includes(current) ? Q_CHECK : ""}</span><span>Advanced</span>${Q_CHEV_R}</button>`}
      <p>Scaled on this device from the one uploaded file. It does not change data use.</p></div>`;
    const m = modal(bodyHtml(false), { cls: "sheet11 v29-qmodal", noFocus: true });
    if (App.wireSheet) App.wireSheet(m.el);
    m.el.addEventListener("click", (e) => {
      e.stopPropagation();
      const b = e.target.closest("button"); if (!b) return;
      const box = $(".v29-qsheet", m.el);
      if (b.hasAttribute("data-adv") && box) { box.outerHTML = bodyHtml(true); return; }
      if (b.hasAttribute("data-qback") && box) { box.outerHTML = bodyHtml(false); return; }
      if (b.dataset.q) { pick(b.dataset.q); m.close(); }
    });
    return () => { try { m.close(); } catch (e) {} };
  }

  // Intercept page1.js settings sheet "Quality" click (which otherwise opens an empty menu) and decorate its label.
  document.addEventListener("click", (e) => {
    const gear = e.target.closest('[data-p1="settings"]');
    if (gear) {
      const vp = gear.closest(".vplayer");
      if (vp && vp._v29QualityLabel) {
        requestAnimationFrame(() => {
          const scope = document.fullscreenElement || document;
          const qRow = $$(".p1-sheet .p1-row", scope).find((r) => {
            const g = $(".grow", r);
            return g && g.textContent.trim() === "Quality";
          });
          const sub = qRow && $("small", qRow);
          if (sub) sub.textContent = vp._v29QualityLabel();
        });
      }
      return;
    }
    const row = e.target.closest(".p1-sheet .p1-row");
    if (!row) return;
    const grow = $(".grow", row);
    if (!grow || grow.textContent.trim() !== "Quality") return;
    const vp = row.closest(".vplayer") || $(".vplayer", $("#w-stage") || document);
    if (!vp || !vp._v29OpenQuality) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (App.actions["close-modal"]) App.actions["close-modal"](row);
    const back = row.closest(".modal-back");
    if (back && back.isConnected) back.remove();
    vp._v29OpenQuality();
  }, true);

  function makePlayer(box, p, opts) {
    opts = opts || {};
    box.innerHTML = `<div class="vplayer" tabindex="0" data-dbl="like-post" data-id="${esc(p.id)}">
      <video preload="metadata" playsinline ${p.poster_url ? `poster="${esc(p.poster_url)}"` : ""} src="${esc(p.media_url)}"></video>
      <div class="vp-center">${icon("play")}</div><div class="vp-cc"></div><div class="p1-bar0" aria-hidden="true"><b></b></div>
      <div class="p1-center" data-nodbl><button type="button" data-p="prev" aria-label="Previous video">${icon("prev")}</button><button type="button" data-p="center" aria-label="Play or pause">${icon("play")}</button><button type="button" data-p="next" aria-label="Next video">${icon("next")}</button></div>
      <button type="button" class="p1-unmute" data-p="unmute" data-nodbl hidden>${icon("mute")}Tap to unmute</button>
      <div class="vp-top" data-nodbl><div class="v31-vp-meta"><b class="v31-vp-title ellipsis">${esc(p.title || "Untitled")}</b>${p.author && p.author.username ? `<small class="v31-vp-author ellipsis">@${esc(p.author.username)}</small>` : ""}</div><button class="vp-gear" type="button" data-p="gear" aria-label="Quality, speed and captions" title="Settings">${icon("gear")}</button></div>
      <div class="mini-ctl" data-p="mini-max"><button type="button" data-p="mini-play" aria-label="Play or pause">${icon("pause")}</button><button type="button" class="mini-x" data-p="mini-close" aria-label="Close miniplayer">${icon("close")}</button></div>
      <div class="vp-bar" data-nodbl>
        <input class="vp-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="Seek">
        <div class="vp-row">
          <button class="vp-b" data-p="play" aria-label="Play">${icon("play")}</button>
          <button class="vp-b" data-p="mute" aria-label="Mute">${icon("volume")}</button>
          <input class="vp-vol" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume">
          <span class="vp-time">0:00 / 0:00</span><span class="grow"></span>
          <button class="vp-b vp-txt" data-p="cc" aria-label="Captions">CC</button>
          <button class="vp-b vp-txt" type="button" data-p="quality-sheet" data-m="quality" aria-label="Quality">Auto</button>
          <span class="vp-pop" data-pm="speed"><button class="vp-b vp-txt" data-p="menu" data-m="speed">1x</button><div class="vp-menu"><div class="vp-mh">Speed</div>
            ${SPEEDS.map((s) => `<button data-p="speed" data-s="${s}" class="${s === 1 ? "on" : ""}">${s === 1 ? "Normal" : s + "x"}</button>`).join("")}</div></span>
          <button class="vp-b" data-p="pip" aria-label="Picture in picture">${icon("pip")}</button>
          <button class="vp-b vp-txt v31-fit-btn" type="button" data-v31="fit" aria-label="Toggle Fit or Fill" aria-pressed="true" hidden>Fill</button>
          <button class="vp-b" data-p="full" aria-label="Fullscreen">${icon("full")}</button></div></div></div>`;
    const root = $(".vplayer", box), v = $("video", root), seek = $(".vp-seek", root), vol = $(".vp-vol", root), time = $(".vp-time", root);
    const fitBtn = $('[data-v31="fit"]', root);
    // v31.5: fullscreen HUD (outline SVGs)
    const svg = (d, c) => `<svg class="${c || ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const THUMB = '<path d="M7 10v10H3V10h4zm0 0 4-7c2 0 3 1 2.5 3L13 9h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 17.600 20H7"/>';
    const hud = document.createElement("div");
    hud.className = "v315-q";
    hud.innerHTML = [["like", "Like", THUMB], ["dislike", "Dislike", `<g transform="rotate(180 12 12)">${THUMB}</g>`], ["comment", "Comment", '<path d="M4 4h16v13H9l-5 4V4zM8 9h8M8 13h5"/>'], ["save", "Save", '<path d="M6 3h12v18l-6-5-6 5V3z"/>'], ["share", "Share", '<path d="M13 5l8 7-8 7v-4c-5 0-8 1-10 4 0-6 4-10 10-10V5z"/>'], ["ai", "Ask AI", '<path d="M12 3c1 5 4 8 9 9-5 1-8 4-9 9-1-5-4-8-9-9 5-1 8-4 9-9z"/>'], ["more", "More", '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.5"/>']]
      .map(([k, l, d]) => `<button type="button" data-v315="${k}" aria-label="${l}">${svg(d)}</button>`).join("") + '<button type="button" class="v315-next" data-v315="next"><span></span><img alt=""></button>';
    $(".vp-bar", root).appendChild(hud);
    $('[data-p="full"]', root).insertAdjacentHTML("beforeend", svg('<path d="M4 14h6v6M10 14l-7 7M20 10h-6V4M14 10l7-7"/>', "v315-exit"));
    hud.addEventListener("click", (e) => {
      e.stopPropagation();
      const b = e.target.closest("[data-v315]"); if (!b) return;
      const k = b.dataset.v315;
      if (k === "like") { App.toggleLike(p.id); return; }
      if (k === "dislike") { b.dataset.id = p.id; App.actions.dislike(b); return; }
      if (k === "more") { openPlayerSettingsSheet(); return; }
      exitFull();
      if (k === "comment") { App.openComments(p.id); return; }
      if (k === "next") { const n = $(".w-next"); if (n) n.scrollIntoView({ block: "nearest" }); resetShell(); return; }
      const t = $({ save: '.watch .w-actions [data-action*="save"]', share: '.watch .w-actions [data-action="share"]', ai: '.watch .w-actions :is([data-action*="ai"], [aria-label*="AI"])' }[k]);
      if (t) t.click(); else toast("Not available for this video");
    });
    const resetShell = () => { [document.documentElement, document.body, document.getElementById("app")].forEach((n) => { if (n) n.scrollLeft = 0; }); };
    let dragging = false, idleT = 0, clickT = 0, lastSent = 0, counted = false, docked = false, dismissed = false, releasedFromDrag = 0, floated = false;
    let fsMode = "", fitContain = false, dragSuppressUntil = 0, snapAnim = null, exitingNative = false, detailsOff = null;
    let quality = savedQuality(), closeQ = null, effectiveP = 0;
    const paintQ = () => {
      const l = $("[data-m=quality]", root), s = $("[data-qlabel]", root);
      if (l) l.textContent = qShort(quality, effectiveP);
      if (s) s.textContent = qName(quality);
    };
    const scaler = attachQualityScaler(root, v, ({ effective }) => { effectiveP = effective; paintQ(); });
    const setQuality = (q, save) => {
      quality = qNorm(q);
      if (save) { try { localStorage.setItem(QKEY, quality); } catch (e) { /* storage blocked */ } }
      scaler.set(quality);
      paintQ();
    };
    const openQ = () => {
      if (closeQ) closeQ();
      closeQ = openQualitySheet(quality, effectiveP, (q) => setQuality(q, true));
    };
    const openPlayerSettingsSheet = () => {
      if (App.p1Menu) {
        const mr = $("#modal-root"), fs = document.fullscreenElement;
        if (mr && fs && mr.parentNode !== fs) fs.appendChild(mr);
        App.p1Menu([
          [icon("gear"), "Quality", openQ, root._v29QualityLabel()],
          [icon("speed"), "Playback speed", () => App.p1Menu(SPEEDS.map((s) => [v.playbackRate === s ? icon("check") : "", s === 1 ? "Normal" : s + "x", () => {
            v.playbackRate = s;
            const sb = $("[data-m=speed]", root); if (sb) sb.textContent = s === 1 ? "1x" : s + "x";
            $$("[data-p=speed]", root).forEach((x) => x.classList.toggle("on", Number(x.dataset.s) === s));
          }])), v.playbackRate + "x"],
          ["CC", "Captions", () => { const ccb = $('.vp-top [data-p="cc"]', root); const on = cc.toggle(); if (ccb) ccb.classList.toggle("on", on); }],
          [icon(v.muted ? "mute" : "volume"), v.muted ? "Unmute" : "Mute", () => { v.muted = !v.muted; }],
        ]);
        return;
      }
      openQ();
    };
    root._v29OpenQuality = openQ;
    root._v29QualityLabel = () => (quality === "Auto" && effectiveP ? "Auto (" + effectiveP + "p)" : qName(quality));
    setQuality(quality, false);
    const cc = App.attachCC(root, v);
    const undock = () => {
      docked = false; tuckedSide = "";
      delete root.dataset.tucked;
      root.classList.remove("mini", "p1-tuck-l", "p1-tuck-r", "dragging", "dragged");
      root.style.transform = root.style.left = root.style.top = root.style.right = root.style.bottom = "";
      box.style.minHeight = "";
    };
    // v8: swipe-down collapses the stage into the floating miniplayer, swipe-up goes fullscreen
    const dockTo = (want) => {
      if (floated || fsMode) return;
      if (!want) dismissed = false;
      const on = want && !dismissed && (v.currentTime > 0 || !v.paused);
      if (on === docked) return;
      const from = root.getBoundingClientRect();
      root.style.transform = "";
      if (on) box.style.minHeight = box.getBoundingClientRect().height + "px";
      docked = on; tuckedSide = ""; mpos = { left: false, top: false };
      delete root.dataset.tucked;
      root.classList.toggle("mini", on);
      root.classList.remove("p1-tuck-l", "p1-tuck-r", "dragging", "dragged");
      root.style.left = root.style.top = root.style.right = root.style.bottom = "";
      if (!on) { box.style.minHeight = ""; if (root._p1ResetMini) root._p1ResetMini(); }
      else { rest(); flip(from); follow(); }
      syncMiniHome();
    };
    const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
    const SPRING_MS = 320;
    /** Animate from the old rectangle into wherever the player is now. */
    const flip = (from) => {
      const to = root.getBoundingClientRect();
      if (!root.animate || !to.width || !from.width) return;
      if (snapAnim) { try { snapAnim.cancel(); } catch (er) { /* ignore */ } snapAnim = null; }
      const base = root.style.transform;
      snapAnim = root.animate([
        { transformOrigin: "0 0", transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) ${base} scale(${from.width / to.width}, ${from.height / to.height})` },
        { transformOrigin: "0 0", transform: base || "none" }
      ], { duration: SPRING_MS, easing: EASE });
      snapAnim.onfinish = () => { snapAnim = null; };
    };
    const snapBack = () => {
      if (!root.style.transform) return;
      if (!root.animate) { root.style.transform = ""; return; }
      const fromT = root.style.transform;
      root.style.transform = "";
      if (snapAnim) { try { snapAnim.cancel(); } catch (er) { /* ignore */ } }
      snapAnim = root.animate([{ transform: fromT }, { transform: "none" }], { duration: SPRING_MS, easing: EASE });
      snapAnim.onfinish = () => { snapAnim = null; };
    };
    const syncFitUi = () => {
      root.classList.toggle("v31-fit", fitContain);
      if (fitBtn) {
        fitBtn.hidden = fsMode !== "9x16";
        fitBtn.textContent = fitContain ? "Fit" : "Fill";
        fitBtn.setAttribute("aria-pressed", String(!fitContain));
      }
    };
    const applyRot16x9 = () => {
      if (fsMode !== "16x9") { root.classList.remove("v31-fs-rot"); return; }
      root.classList.toggle("v31-fs-rot", window.innerHeight > window.innerWidth);
    };
    const enterFull = (mode) => {
      mode = mode === "9x16" ? "9x16" : "16x9";
      if (docked || floated || root.classList.contains("p1-locked")) return;
      if (fsMode === mode) return;
      const from = root.getBoundingClientRect();
      if (!fsMode) box.style.minHeight = box.getBoundingClientRect().height + "px";
      root.style.transform = "";
      root.classList.remove("v31-dragging", "v31-snapping");
      fsMode = mode;
      const nextImg = $(".w-next .thumb img");
      $(".v315-next span", root).textContent = mode === "9x16" ? "Up next" : "More videos";
      if (nextImg) $(".v315-next img", root).src = nextImg.src;
      root.classList.toggle("v31-fs-16x9", mode === "16x9");
      root.classList.toggle("v31-fs-9x16", mode === "9x16");
      document.body.classList.add("v31-fs-open");
      if (mode === "9x16") {
        root.classList.remove("v31-fs-rot");
        fitContain = false;
        syncFitUi();
        if (document.fullscreenElement === root && document.exitFullscreen) {
          exitingNative = true;
          document.exitFullscreen().catch(() => {}).finally(() => { exitingNative = false; });
        }
        try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (er) { /* ignore */ }
      } else {
        fitContain = false;
        syncFitUi();
        const lockLand = () => {
          if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock("landscape").then(() => {
              if (fsMode === "16x9") root.classList.remove("v31-fs-rot");
            }).catch(applyRot16x9);
          } else {
            applyRot16x9();
          }
        };
        if (root.requestFullscreen && !document.fullscreenElement) {
          root.requestFullscreen().then(lockLand).catch(lockLand);
        } else if (root.webkitRequestFullscreen && !document.webkitFullscreenElement) {
          try { root.webkitRequestFullscreen(); } catch (er) { /* ignore */ }
          lockLand();
        } else {
          lockLand();
        }
      }
      flip(from);
      showCtl();
    };
    const exitFull = () => {
      const nativeFs = document.fullscreenElement === root || document.webkitFullscreenElement === root;
      if (!fsMode && !nativeFs) return;
      const from = root.getBoundingClientRect();
      const hadMode = !!fsMode;
      fsMode = "";
      fitContain = false;
      syncFitUi();
      root.classList.remove("v31-fs-16x9", "v31-fs-9x16", "v31-fs-rot", "v31-fit", "v31-dragging", "v31-snapping");
      document.body.classList.remove("v31-fs-open");
      root.style.transform = "";
      box.style.minHeight = "";
      if (nativeFs) {
        exitingNative = true;
        const pExit = document.exitFullscreen ? document.exitFullscreen() : (document.webkitExitFullscreen ? Promise.resolve(document.webkitExitFullscreen()) : Promise.resolve());
        Promise.resolve(pExit).catch(() => {}).finally(() => { exitingNative = false; });
      }
      try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (er) { /* ignore */ }
      resetShell();
      if (hadMode) flip(from);
      showCtl();
    };
    const onFsChange = () => {
      if (exitingNative) return;
      if (!document.fullscreenElement && !document.webkitFullscreenElement && fsMode === "16x9") exitFull();
    };
    const onResizeRot = () => {
      if (fsMode === "16x9" && window.innerWidth >= window.innerHeight) root.classList.remove("v31-fs-rot");
    };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    window.addEventListener("resize", onResizeRot);
    window.addEventListener("orientationchange", onResizeRot);
    /** Flick down on the miniplayer: slide it off screen and stop the video. */
    const closeDown = () => {
      tuckedSide = "";
      delete root.dataset.tucked;
      const done = () => {
        if (floated) { App.closeFloat(); return; }
        dismissed = true; try { v.pause(); } catch (er) { /* ignore */ } undock();
      };
      if (!root.animate) { done(); return; }
      const a = root.animate([{ transform: root.style.transform || "none", opacity: 1 }, { transform: `${root.style.transform} translateY(${Math.max(120, window.innerHeight - root.getBoundingClientRect().top + 20)}px)`, opacity: 0 }],
        { duration: SPRING_MS, easing: EASE, fill: "forwards" });
      a.onfinish = () => { done(); a.cancel(); };
    };
    const step = (dir) => {
      const pool = (App.cacheGet("feed:recommended") || []).filter((x) => isVideo(x) && x.type !== "clip" && x.type !== "community" && !x.is_sponsored);
      const i = pool.findIndex((x) => x.id === p.id), n = i < 0 ? (dir > 0 ? pool[0] : null) : pool[i + dir];
      if (!n) { toast(dir > 0 ? "No next video" : "No previous video"); return; }
      App.go("/watch/" + n.id);
    };
    const toggleFull = () => { (fsMode || document.fullscreenElement || document.webkitFullscreenElement) ? exitFull() : enterFull("16x9"); };
    const fmt = (s) => App.dur(isFinite(s) ? s : 0);
    const setFill = (el, f) => el.style.setProperty("--p", (f * 100).toFixed(1) + "%");
    const paintPlay = () => {
      const paused = v.paused;
      root.classList.toggle("paused", paused);
      $("[data-p=play]", root).innerHTML = icon(paused ? "play" : "pause");
      $("[data-p=mini-play]", root).innerHTML = icon(paused ? "play" : "pause");
      $("[data-p=center]", root).innerHTML = icon(paused ? "play" : "pause");
    };
    const paintTime = () => {
      const d = v.duration || p.duration || 0;
      time.textContent = fmt(v.currentTime) + " / " + fmt(d);
      $(".p1-bar0 b", root).style.width = (d ? Math.min(100, (v.currentTime / d) * 100) : 0) + "%";
      if (!dragging) { const f = d ? v.currentTime / d : 0; seek.value = String(Math.round(f * 1000)); setFill(seek, f); }
    };
    const toggle = () => { if (!preDone) { startPreRoll(); return; } v.paused ? v.play().catch(() => {}) : v.pause(); };
    const send = (count) => api.post("/posts/view", { post_id: p.id, position: v.currentTime || 0, duration: isFinite(v.duration) ? v.duration : p.duration || 0, count })
      .then((r) => { if (count && r && typeof r.views === "number") p.views = r.views; }).catch(() => {});
    v.addEventListener("play", () => { paintPlay(); if (!counted) { counted = true; send(true); } });
    v.addEventListener("pause", paintPlay);
    // controls: "idle" = hidden. They fade after 3 s without activity while playing; a tap on the video toggles them.
    const arm = () => { clearTimeout(idleT); if (!v.paused) idleT = setTimeout(() => { if (!v.paused) root.classList.add("idle"); }, 3000); };
    const showCtl = () => { root.classList.remove("idle"); arm(); };
    const hideCtl = () => { clearTimeout(idleT); root.classList.add("idle"); };
    v.addEventListener("playing", arm);
    v.addEventListener("pause", showCtl);
    v.addEventListener("ended", () => { paintPlay(); send(false); });
    v.addEventListener("loadedmetadata", paintTime);
    v.addEventListener("timeupdate", () => {
      paintTime();
      if (!midDone && AD_PLACE === "midroll" && isFinite(v.duration) && v.duration && v.currentTime / v.duration >= 0.5) { midDone = true; try { v.pause(); } catch (er) { /* ignore */ } runAd(() => v.play().catch(() => {})); }
      if (Date.now() - lastSent > 10000) { lastSent = Date.now(); send(false); }
    });
    v.addEventListener("volumechange", () => { if (!v.muted) $(".p1-unmute", root).hidden = true; $("[data-p=mute]", root).innerHTML = icon(v.muted || v.volume === 0 ? "mute" : "volume"); });
    v.addEventListener("error", () => toast("This video couldn't be played", "err"));
    seek.addEventListener("input", () => { arm(); dragging = true; const d = v.duration || 0; if (d) v.currentTime = (seek.value / 1000) * d; setFill(seek, seek.value / 1000); });
    seek.addEventListener("change", () => { dragging = false; });
    vol.addEventListener("input", () => { v.volume = Number(vol.value); v.muted = v.volume === 0; setFill(vol, Number(vol.value)); });
    setFill(vol, 1);
    // single click toggles play, double click likes (delay tells them apart)
    $(".vp-center", root).addEventListener("click", () => { clearTimeout(clickT); clickT = setTimeout(toggle, 230); });
    // capture-phase: swallow post-drag click & intercept top chevron when in 16:9 or 9:16 fullscreen
    root.addEventListener("click", (e) => {
      if (Date.now() < dragSuppressUntil) { e.stopImmediatePropagation(); e.preventDefault(); return; }
      if (fsMode && e.target.closest('[data-p1="down"]')) { e.stopImmediatePropagation(); e.preventDefault(); exitFull(); }
    }, true);
    // touch: a tap on the video shows / hides the controls (the center button plays / pauses); mouse: click plays / pauses
    let ptype = "";
    root.addEventListener("pointerdown", (e) => { ptype = e.pointerType; if (e.target.closest("button, input")) arm(); }, true);
    root.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") showCtl(); });
    root.addEventListener("click", (e) => {
      if (root.classList.contains("mini") || e.target.closest("button, input, a, .vp-pop, #modal-root, .modal-back, #v29-save-toast, .mini-ctl, .ad-layer, .p1-lock, .v31-fit-btn")) return;
      clearTimeout(clickT);
      if (ptype === "mouse") { showCtl(); clickT = setTimeout(toggle, 230); return; }
      root.classList.contains("idle") ? showCtl() : hideCtl();
    });
    root.addEventListener("dblclick", () => clearTimeout(clickT), true);
    root.addEventListener("click", (e) => {
      const fit = e.target.closest('[data-v31="fit"]');
      if (fit) {
        e.stopPropagation();
        fitContain = !fitContain;
        syncFitUi();
        arm();
        return;
      }
      const b = e.target.closest("[data-p]"); if (!b) return;
      e.stopPropagation();
      const k = b.dataset.p;
      if (k === "play" || k === "center") toggle();
      else if (k === "prev") step(-1);
      else if (k === "next") step(1);
      else if (k === "unmute") { v.muted = false; b.hidden = true; v.play().catch(() => {}); }
      else if (k === "mute") { v.muted = !v.muted; }
      else if (k === "menu") { const pop = b.closest(".vp-pop"), open = !pop.classList.contains("open"); $$(".vp-pop", root).forEach((x) => x.classList.remove("open")); pop.classList.toggle("open", open); }
      else if (k === "speed") { v.playbackRate = Number(b.dataset.s); $("[data-m=speed]", root).textContent = b.dataset.s === "1" ? "1x" : b.dataset.s + "x"; $$("[data-p=speed]", root).forEach((x) => x.classList.toggle("on", x === b)); $$(".vp-pop", root).forEach((x) => x.classList.remove("open")); }
      else if (k === "q") { setQuality(Q_OLD[b.dataset.q] || b.dataset.q, true); }
      else if (k === "quality-sheet") { openQ(); }
      else if (k === "cc") { b.classList.toggle("on", cc.toggle()); }
      else if (k === "gear") { openPlayerSettingsSheet(); }
      else if (k === "mini-play") toggle();
      else if (k === "mini-close" && floated) { App.closeFloat(); }
      else if (k === "mini-close") { dismissed = true; try { v.pause(); } catch (er) { /* ignore */ } undock(); }
      else if (k === "mini-max" && floated) { if (Date.now() - releasedFromDrag >= 350) App.go("/watch/" + p.id); }
      else if (k === "mini-max") { if (Date.now() - releasedFromDrag < 350) return; undock(); box.scrollIntoView({ block: "nearest" }); resetShell(); showCtl(); }
      else if (k === "pip") {
        if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
        else if (v.requestPictureInPicture) v.requestPictureInPicture().catch(() => toast("Picture-in-picture isn't available here", "err"));
        else toast("Picture-in-picture isn't supported in this browser", "err");
      }
      else if (k === "full") { toggleFull(); }
    });
    // v31.5: zero-hold swipes. Touch events only, so taps are never delayed or captured.
    const is2xActive = () => {
      const b2x = $(".v285-2x", root);
      return v.playbackRate > 1.05 || !!(b2x && !b2x.hidden);
    };
    const NO_STAGE_SWIPE = "input, .vp-bar, .vp-pop, #modal-root, .modal-back, #v29-save-toast, .mini-ctl, .ad-layer, .p1-lock, .v285-upnext, .v20-jump";
    const swipe = (el, can, dirOk, paint, done) => {
      let s = null;
      const start = (e) => { const t = e.touches[0]; s = e.touches.length === 1 && can(e.target) ? { x: t.clientX, y: t.clientY, dx: 0, dy: 0, on: false } : null; };
      const move = (e) => {
        if (!s) return;
        if (e.touches.length > 1 || is2xActive()) { s = null; root.classList.remove("v31-dragging"); snapBack(); return; }
        const t = e.touches[0], mx = t.clientX - s.x, my = t.clientY - s.y, rot = root.classList.contains("v31-fs-rot");
        s.dy = rot ? -mx : my; s.dx = rot ? my : mx;
        const vertical = Math.abs(s.dy) > Math.abs(s.dx) * 1.3;
        if ((s.on || (vertical && dirOk(s.dy))) && e.cancelable) e.preventDefault();
        if (!s.on) { if (!vertical || Math.abs(s.dy) <= 16 || !dirOk(s.dy)) return; s.on = true; root.classList.add("v31-dragging"); }
        paint(s.dy);
      };
      const end = (e) => {
        const g = s; s = null;
        if (!g || !g.on) return;
        root.classList.remove("v31-dragging");
        dragSuppressUntil = Date.now() + 60;
        if (e.type === "touchend") done(g.dy); else snapBack();
      };
      const on = [["touchstart", start], ["touchmove", move], ["touchend", end], ["touchcancel", end]];
      on.forEach(([n, f]) => el.addEventListener(n, f, { passive: n !== "touchmove" }));
      return () => on.forEach(([n, f]) => el.removeEventListener(n, f));
    };
    swipe(root, (t) => !docked && !floated && !root.classList.contains("p1-locked") && !t.closest(NO_STAGE_SWIPE),
      (dy) => (fsMode === "16x9" ? dy > 0 : fsMode === "9x16" ? dy < 0 : true),
      (dy) => { root.style.transform = `translate3d(0, ${(dy * 0.5).toFixed(1)}px, 0)`; },
      (dy) => {
        if ((fsMode === "16x9" && dy > 44) || (fsMode === "9x16" && dy < -44)) exitFull();
        else if (!fsMode && dy < -44) enterFull("16x9");
        else if (!fsMode && dy > 60) { root.style.transform = ""; if (opts.onDown) opts.onDown(); else dockTo(true); }
        else snapBack();
      });
    // ---- miniplayer: 60fps 2D drag to any corner, explicit edge-tuck at dragged Y, lockstep bottomnav sync ----
    const ctl = $(".mini-ctl", root);
    root.dataset.v31Mini = "1";
    let pdrag = null, curX = 0, curY = 0, tuckedSide = "", tuckY = 0;
    const topClear = () => {
      const bar = document.getElementById("topbar"), br = bar && bar.getBoundingClientRect();
      return br && br.height && br.bottom > 0 && br.bottom < 120 ? br.bottom + 8 : 8;
    };
    const navLayout = () => {
      const n = document.getElementById("bottomnav");
      const b = document.body;
      if (!n) return { clear: 0, gap: 12 };
      const cs = getComputedStyle(n);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) return { clear: 0, gap: 12 };
      if (b.classList.contains("chrome-hidden") || b.classList.contains("in-chat")) return { clear: 0, gap: 12 };
      if (b.dataset.route === "home" && b.classList.contains("v32-mini-home")) return { clear: 0, gap: 12 };
      const rect = n.getBoundingClientRect();
      if (!rect || rect.height < 2 || rect.top >= window.innerHeight - 2) return { clear: 0, gap: 12 };
      const visibleH = Math.max(0, Math.min(rect.height, window.innerHeight - rect.top));
      const h = visibleH > 2 ? visibleH : (n.offsetHeight || App.navClear() || 58);
      return { clear: h, gap: 10 };
    };
    const targetNavClear = () => navLayout().clear;
    const targetBottomGap = () => navLayout().gap;
    const clampXY = (x, y) => {
      const w = root.offsetWidth || 220, h = root.offsetHeight || 124, pad = 10;
      const minY = Math.max(pad, topClear());
      const { clear, gap } = navLayout();
      return {
        x: Math.min(Math.max(pad, x), Math.max(pad, window.innerWidth - w - pad)),
        y: Math.min(Math.max(8, y), Math.max(8, window.innerHeight - h - gap - clear)),
        minY,
      };
    };
    // v31.7: pinned at (0,0) and moved exclusively via translate3d
    const place = (x, y) => {
      curX = Math.round(x);
      curY = Math.round(y);
      root.style.setProperty("left", "0px", "important");
      root.style.setProperty("top", "0px", "important");
      root.style.setProperty("right", "auto", "important");
      root.style.setProperty("bottom", "auto", "important");
      root.style.transform = `translate3d(${curX}px, ${curY}px, 0)`;
    };
    var mpos = { left: false, top: false }, followRaf = 0, followT = 0;
    function tuck(side, atY) {
      // Never tuck on the right; any edge tuck lands on the LEFT tuck tab at that Y height.
      const hTuck = 96;
      const maxY = Math.max(12, window.innerHeight - hTuck - 12 - targetNavClear());
      const baseY = typeof atY === "number" ? atY : curY;
      tuckY = Math.round(Math.max(12, Math.min(baseY, maxY)));
      tuckedSide = "l";
      root.dataset.tucked = "left";
      releasedFromDrag = Date.now();
      try { v.pause(); } catch (er) { /* ignore */ }
      root.classList.remove("p1-tuck-l", "p1-tuck-r", "dragging");
      void root.offsetWidth; // commit non-dragging transition so right-edge release glides to left tab
      root.classList.add("p1-tuck-l");
      place(0, tuckY);
    }
    function untuck() {
      const savedY = tuckY || curY;
      tuckedSide = "";
      delete root.dataset.tucked;
      releasedFromDrag = Date.now();
      const prevTrans = root.style.transition;
      root.style.transition = "none";
      root.classList.remove("p1-tuck-l", "p1-tuck-r");
      void root.offsetWidth;
      const w = root.offsetWidth || 220, h = root.offsetHeight || 124, pad = 10;
      const destY = Math.round(Math.max(8, Math.min(savedY, window.innerHeight - h - pad - targetNavClear())));
      const destX = pad;
      place(0, destY);
      void root.offsetWidth;
      root.style.transition = prevTrans;
      mpos.left = true;
      mpos.top = destY + h / 2 < window.innerHeight / 2;
      requestAnimationFrame(() => place(destX, destY));
      v.play().catch(() => {});
    }
    root._miniPlace = place;
    root._miniTuck = tuck;
    root._miniUntuck = untuck;
    function rest() {
      if (!root.classList.contains("mini") || pdrag) return;
      if (root.classList.contains("p1-tuck-r")) {
        root.classList.remove("p1-tuck-r");
        if (tuckedSide !== "l") { tuckedSide = ""; delete root.dataset.tucked; mpos.left = false; }
      }
      if (tuckedSide === "l" || root.classList.contains("p1-tuck-l")) {
        tuckedSide = "l";
        root.dataset.tucked = "left";
        root.classList.remove("p1-tuck-r");
        root.classList.add("p1-tuck-l");
        const maxY = Math.max(12, window.innerHeight - 96 - 12 - targetNavClear());
        tuckY = Math.round(Math.max(12, Math.min(tuckY || curY || 140, maxY)));
        place(0, tuckY);
        return;
      }
      const p2 = clampXY(mpos.left ? 10 : window.innerWidth, mpos.top ? topClear() : window.innerHeight);
      place(p2.x, p2.y);
    }
    root._miniRest = rest;
    const syncMiniHome = () => document.body.classList.toggle("v32-mini-home", !!(S.route === "home" && (docked || floated || root.classList.contains("mini"))));
    function follow() {
      syncMiniHome();
      if (!root.isConnected) { offFollow(); return; }
      if (!root.classList.contains("mini") || pdrag) return;
      if (!followRaf) followRaf = requestAnimationFrame(() => { followRaf = 0; rest(); });
      clearTimeout(followT); followT = setTimeout(rest, 540);
    }
    const FOLLOW_ON = ["resize", "hashchange", "popstate"];
    FOLLOW_ON.forEach((n) => window.addEventListener(n, follow, { passive: true }));
    window.addEventListener("loka-chrome", follow, { passive: true });
    const offBusRoute = window.LokaBus ? window.LokaBus.onRoute(follow) : null;
    const navEl = document.getElementById("bottomnav");
    const onNavTrans = (e) => {
      if (e.propertyName === "transform" || e.propertyName === "opacity") follow();
    };
    if (navEl) navEl.addEventListener("transitionend", onNavTrans);
    const offFollow = () => {
      FOLLOW_ON.forEach((n) => window.removeEventListener(n, follow));
      window.removeEventListener("loka-chrome", follow);
      if (offBusRoute) offBusRoute();
      if (navEl) navEl.removeEventListener("transitionend", onNavTrans);
    };
    // Untuck on release so the first tap survives drag click suppression.
    let tabPress = null, tabClickUntil = 0;
    const isTucked = () => !!tuckedSide || root.matches(".p1-tuck-l, .p1-tuck-r");
    root.addEventListener("pointerdown", (e) => {
      if (!root.classList.contains("mini") || (e.button && e.button !== 0) || !isTucked() ||
          e.target.closest('[data-p="mini-close"]')) return;
      tabPress = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      try { root.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    }, true);
    root.addEventListener("pointermove", (e) => {
      if (tabPress && e.pointerId === tabPress.id && (Math.abs(e.clientX - tabPress.x) >= 8 || Math.abs(e.clientY - tabPress.y) >= 8)) tabPress.moved = true;
    }, true);
    // One tap (dx < 8 && dy < 8) untucks at once. A pointercancel with no real movement (finger wobble) counts as the tap too,
    // so the first tap is never eaten by the browser taking over the gesture.
    const finishTabTap = (e, cancelled) => {
      if (!tabPress || e.pointerId !== tabPress.id) return;
      const p = tabPress; tabPress = null;
      try { root.releasePointerCapture(e.pointerId); } catch (er) { /* ignore */ }
      const tap = !p.moved && (cancelled || (Math.abs(e.clientX - p.x) < 8 && Math.abs(e.clientY - p.y) < 8));
      if (tap && root.classList.contains("mini") && isTucked()) {
        tabClickUntil = Date.now() + 500;
        e.stopPropagation();
        untuck();
      }
    };
    root.addEventListener("pointerup", (e) => finishTabTap(e, false), true);
    root.addEventListener("pointercancel", (e) => finishTabTap(e, true), true);
    root.addEventListener("click", (e) => {
      if (Date.now() < tabClickUntil) {
        tabClickUntil = 0; e.stopImmediatePropagation(); e.preventDefault(); return;
      }
      if (!root.classList.contains("mini")) return;
      if ((tuckedSide || root.matches(".p1-tuck-l, .p1-tuck-r")) && !e.target.closest('[data-p="mini-close"]')) {
        e.stopImmediatePropagation();
        e.preventDefault();
        untuck();
      }
    }, true);
    ctl.addEventListener("pointerdown", (e) => {
      if (!root.classList.contains("mini")) return;
      if (e.button && e.button !== 0) return;
      if (e.target.closest("button")) return;                 // let the play / close buttons work
      if (tuckedSide || root.matches(".p1-tuck-l, .p1-tuck-r")) return;     // tucked tab is tapped to untuck
      const r = root.getBoundingClientRect();
      pdrag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, w: r.width || 220, h: r.height || 124, rawX: r.left, maxY: Math.max(8, window.innerHeight - (r.height || 124) - 10 - targetNavClear()), moved: false, trail: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }] };
    });
    ctl.addEventListener("pointermove", (e) => {
      if (!pdrag || e.pointerId !== pdrag.id) return;
      pdrag.trail.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
      if (pdrag.trail.length > 12) pdrag.trail.shift();
      const dx = e.clientX - pdrag.sx, dy = e.clientY - pdrag.sy;
      if (!pdrag.moved && Math.hypot(dx, dy) < 8) return;    // a small wobble is still a tap
      if (!pdrag.moved) { pdrag.moved = true; root.classList.add("dragging", "dragged"); try { ctl.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } }
      // allow pushing past BOTH left and right edges so either edge push tucks into the LEFT tab
      const maxX = Math.max(10, window.innerWidth - pdrag.w - 10);
      const minDragX = -pdrag.w * 0.45, maxDragX = maxX + pdrag.w * 0.45;
      pdrag.rawX = Math.min(Math.max(minDragX, pdrag.ox + dx), maxDragX);
      place(pdrag.rawX, Math.min(Math.max(8, pdrag.oy + dy), pdrag.maxY));
    });
    const endDrag = (e) => {
      if (!pdrag || (e && e.pointerId !== pdrag.id)) return;
      const moved = pdrag.moved, trail = pdrag.trail, startY = pdrag.oy, startX = pdrag.ox, w = pdrag.w, h = pdrag.h, rawX = pdrag.rawX;
      pdrag = null;
      root.classList.remove("dragging");
      if (!moved) return;                                     // a tap -> the click handler maximizes
      releasedFromDrag = Date.now();                          // suppress the click that follows the drag
      const box2 = root.getBoundingClientRect();
      const startedTop = startY + h / 2 < window.innerHeight / 2;
      let toTop = box2.top + h / 2 < window.innerHeight / 2;
      let vx = 0, vy = 0;
      const from = e && e.type === "pointerup" && trail.find((s) => e.timeStamp - s.t <= 120);
      if (from) {
        const dt = Math.max(16, e.timeStamp - from.t);
        vx = (e.clientX - from.x) / dt;
        vy = (e.clientY - from.y) / dt;
      }
      const maxX = Math.max(10, window.innerWidth - w - 10);
      if (Math.abs(vy) > 0.4 && Math.abs(vy) > Math.abs(vx)) {
        if (vy > 0 && !startedTop) { closeDown(); return; }   // downward flick from bottom closes
        toTop = vy < 0;
      }
      // Left edge push or leftward flick near left edge -> tuck LEFT
      if (rawX < -24 || (rawX < 24 && vx < -0.45 && Math.abs(vx) > Math.abs(vy))) {
        tuck("l", box2.top);
        return;
      }
      // Right edge push or rightward flick past right side -> glide across and tuck into LEFT tab at that Y height
      if (rawX > maxX + 24 || (rawX >= maxX - 16 && vx > 0.45 && Math.abs(vx) > Math.abs(vy))) {
        tuck("l", box2.top);
        return;
      }
      // Normal drag inside bounds: snap to nearest corner as usual
      tuckedSide = "";
      delete root.dataset.tucked;
      root.classList.remove("p1-tuck-l", "p1-tuck-r");
      if (vx > 0.35 && Math.abs(vx) > Math.abs(vy)) {
        mpos.left = false;
      } else if (vx < -0.35 && Math.abs(vx) > Math.abs(vy)) {
        mpos.left = true;
      } else {
        mpos.left = box2.left + w / 2 < window.innerWidth / 2;
      }
      mpos.top = toTop;
      rest();
    };
    ctl.addEventListener("pointerup", endDrag);
    ctl.addEventListener("pointercancel", endDrag);
    // ---- sponsored ads: skippable 5s pre-roll and mid-roll (only for sponsored videos) ----
    const AD_PLACE = p.is_sponsored && !(S.user && (S.user.is_platform_premium || S.user.is_premium || S.user.is_admin || (App.isPremium && App.isPremium()))) ? (p.ad_placement || "none") : "none";   // v20: Premium is ad-free
    let preDone = AD_PLACE !== "preroll", midDone = false, adTick = 0, adNode = null;
    function runAd(done) {
      if (adNode) return;
      const wrap = document.createElement("div");
      wrap.innerHTML = `<div class="ad-layer"><div class="ad-top"><span class="spons">Sponsored</span><span class="ad-t ellipsis">${esc(p.title || "Promoted")} · ${esc(p.author.display_name)}</span></div>${p.poster_url ? `<img alt="" src="${esc(p.poster_url)}" style="width:100%;height:100%;object-fit:contain;background:#000">` : ""}<div class="ad-bot"><span class="ad-t" data-adcount>Ad · 5s</span><button type="button" class="ad-skip" data-p="ad-skip" disabled>Skip in 5</button></div></div>`;
      adNode = wrap.firstElementChild; root.appendChild(adNode);
      const skip = $("[data-p=ad-skip]", adNode), count = $("[data-adcount]", adNode);
      let left = 5, finished = false;
      const paint = () => { skip.textContent = left > 0 ? "Skip in " + left : "Skip Ad"; skip.disabled = left > 0; if (count) count.textContent = left > 0 ? "Ad · " + left + "s" : "Skip to continue"; };
      const finish = () => { if (finished) return; finished = true; clearInterval(adTick); if (adNode) { adNode.remove(); adNode = null; } if (done) done(); };
      paint();
      adTick = setInterval(() => { if (document.hidden) return; left -= 1; paint(); if (left <= 0) { clearInterval(adTick); setTimeout(finish, 2000); } }, 1000);
      skip.addEventListener("click", () => { if (!skip.disabled) finish(); });
    }
    function startPreRoll() { if (preDone || adNode) return; try { v.pause(); } catch (er) { /* ignore */ } runAd(() => { preDone = true; v.play().catch(() => {}); }); }
    const key = (e) => {
      if (S.route !== "watch" || /INPUT|TEXTAREA|SELECT/.test((e.target.tagName || "")) && e.target.type !== "range") return;
      if (e.key === " " || e.key === "k") { e.preventDefault(); toggle(); }
      else if (e.key === "ArrowRight") v.currentTime = Math.min(v.duration || 1e9, v.currentTime + 5);
      else if (e.key === "ArrowLeft") v.currentTime = Math.max(0, v.currentTime - 5);
      else if (e.key === "m") v.muted = !v.muted;
      else if (e.key === "f") $("[data-p=full]", root).click();
    };
    document.addEventListener("keydown", key);
    paintPlay(); paintTime();
    return {
      el: root, video: v, toggle,
      /** Dock into the floating miniplayer when the stage scrolls out of view (only once playback has started). */
      dock: dockTo,
      /** v9: lift the playing video out of the page so it keeps playing over other routes. */
      float() {
        if (floated) return true;
        if (!(v.currentTime > 0 || !v.paused)) return false;
        exitFull();
        resetShell();
        window.scrollTo(0, 0);
        const shell = document.getElementById("app"); if (shell) shell.scrollTop = 0;
        floated = docked = true;
        tuckedSide = ""; mpos = { left: false, top: false };
        delete root.dataset.tucked;
        const from = root.getBoundingClientRect();
        root.style.transform = "";
        root.classList.remove("p1-tuck-l", "p1-tuck-r", "dragging", "dragged");
        root.classList.add("mini", "v9-float");
        if (box.classList.contains("tall")) root.classList.add("v9-tall");
        root.style.left = root.style.top = root.style.right = root.style.bottom = "";
        box.style.minHeight = "";
        document.body.appendChild(root);           // moved synchronously, so playback continues
        rest(); flip(from); follow(); syncMiniHome();
        return true;
      },
      unfloat(host) {
        floated = docked = dismissed = false;
        tuckedSide = "";
        delete root.dataset.tucked;
        root.classList.remove("mini", "p1-tuck-l", "p1-tuck-r", "v9-float", "v9-tall", "dragging", "dragged");
        root.style.transform = root.style.left = root.style.top = root.style.right = root.style.bottom = "";
        if (root._p1ResetMini) root._p1ResetMini();
        host.appendChild(root);
        box = host;
        showCtl();
        syncMiniHome();
      },
      isFloating: () => floated,
      isFull: () => !!fsMode,
      enterFull,
      exitFull,
      /** v31.5: swipe DOWN on the details area while it is scrolled to the top -> 9:16 fullscreen */
      bindDetailsSwipe(area) {
        if (detailsOff) { detailsOff(); detailsOff = null; }
        if (!area) return;
        const atTop = (el) => { for (; el; el = el.parentElement) if (el.scrollTop > 2) return false; return (window.scrollY || 0) <= 2; };
        detailsOff = swipe(area,
          (t) => !fsMode && !docked && !floated && !root.classList.contains("p1-locked") && !t.closest("#w-stage, input, textarea, select, [contenteditable]") && atTop(t),
          (dy) => dy > 0,
          (dy) => { root.style.transform = `translate3d(0, ${(Math.max(0, Math.min(dy, 260)) * 0.35).toFixed(1)}px, 0)`; },
          (dy) => { if (dy > 48) enterFull("9x16"); else snapBack(); });
      },
      /** Start right away; if the browser blocks sound, start muted and offer an unmute button. */
      autoplay() {
        if (!preDone) { startPreRoll(); return; }
        v.play().catch((e) => {
          if (!e || e.name !== "NotAllowedError") return;
          v.muted = true;
          v.play().then(() => { $(".p1-unmute", root).hidden = false; }).catch(() => {});
        });
      },
      destroy() {
        if (detailsOff) { detailsOff(); detailsOff = null; }
        if (snapAnim) { try { snapAnim.cancel(); } catch (er) { /* ignore */ } snapAnim = null; }
        exitFull();
        document.body.classList.remove("v31-fs-open");
        document.removeEventListener("fullscreenchange", onFsChange);
        document.removeEventListener("webkitfullscreenchange", onFsChange);
        window.removeEventListener("resize", onResizeRot);
        window.removeEventListener("orientationchange", onResizeRot);
        if (closeQ) closeQ();
        scaler.destroy();
        cc.destroy();
        document.removeEventListener("keydown", key);
        offFollow();
        document.body.classList.remove("v32-mini-home");
        cancelAnimationFrame(followRaf); clearTimeout(followT);
        clearTimeout(clickT); clearTimeout(idleT); clearInterval(adTick);
        if (adNode) { adNode.remove(); adNode = null; }
        try { v.pause(); } catch (e) { /* ignore */ }
        if (counted) send(false);
        v.removeAttribute("src"); v.load();
      },
    };
  }
  App.makePlayer = makePlayer;
  /** Height the bottom tab bar currently covers (0 when hidden or on desktop). */
  App.navClear = () => {
    const n = document.getElementById("bottomnav"), r = n && n.getBoundingClientRect();
    return r && r.height && r.top < window.innerHeight ? window.innerHeight - r.top : 0;
  };

  // ============================================================ Watch page
  let player = null, stageIO = null, floating = null, ambientStop = null;   // floating = { player, id }
  function attachAmbient(stage, pObj, p) {
    if (ambientStop) { ambientStop(); ambientStop = null; }
    if (!stage || !pObj || !pObj.el) return;
    const prev = $(".v31-ambient", stage); if (prev) prev.remove();
    const amb = document.createElement("canvas");
    amb.className = "v31-ambient"; amb.width = 32; amb.height = 18; amb.setAttribute("aria-hidden", "true");
    stage.insertBefore(amb, pObj.el);
    const actx = amb.getContext("2d", { alpha: false });
    const v = pObj.video;
    const drawFrame = () => {
      if (!amb.isConnected || !actx || pObj.isFull() || pObj.el.classList.contains("mini")) return;
      if (v && v.readyState >= 2 && v.videoWidth) {
        try { actx.drawImage(v, 0, 0, 32, 18); amb.classList.add("on"); } catch (e) { /* ignore */ }
      }
    };
    if (p && p.poster_url) {
      const img = new Image();
      img.onload = () => { if (amb.isConnected && actx) { try { actx.drawImage(img, 0, 0, 32, 18); amb.classList.add("on"); } catch (e) { /* ignore */ } } };
      img.src = p.poster_url;
    }
    let tick = 0;
    const stopTick = () => { if (tick) { clearInterval(tick); tick = 0; } };
    const startTick = () => { if (!tick && v && !v.paused && !document.hidden) tick = setInterval(() => { if (!v || v.paused || document.hidden || !amb.isConnected) { stopTick(); return; } drawFrame(); }, 260); };
    const onPlay = () => { drawFrame(); startTick(); };
    if (v) { v.addEventListener("loadeddata", drawFrame); v.addEventListener("seeked", drawFrame); v.addEventListener("play", onPlay); v.addEventListener("pause", stopTick); v.addEventListener("ended", stopTick); }
    drawFrame();
    if (v && !v.paused) startTick();
    ambientStop = () => {
      stopTick();
      if (v) { v.removeEventListener("loadeddata", drawFrame); v.removeEventListener("seeked", drawFrame); v.removeEventListener("play", onPlay); v.removeEventListener("pause", stopTick); v.removeEventListener("ended", stopTick); }
      amb.remove();
    };
  }
  App.closeFloat = () => { if (!floating) return; const f = floating; floating = null; f.player.destroy(); f.player.el.remove(); };
  const disliked = new Set((() => { try { return JSON.parse(localStorage.getItem("loka_disliked") || "[]"); } catch (e) { return []; } })());
  const upNext = (cur) => {
    const pool = (App.cacheGet("feed:recommended") || []).filter((x) => x.id !== cur.id && x.type !== "community");
    return pool.map((x) => `<div class="next-item" data-action="open-post" data-id="${esc(x.id)}"><div class="thumb">${App.postThumb(x) ? `<img src="${esc(App.postThumb(x))}" alt="" loading="lazy" decoding="async">` : ""}${x.duration ? `<span class="dur">${App.dur(x.duration)}</span>` : ""}</div>
      <div class="grow"><div class="vtitle">${esc(x.title)}</div><div class="muted small">${esc(x.author.display_name)}<br>${icon("eye", "p1-eye")} ${App.num(x.views)} · ${App.timeAgo(x.created_at)}</div></div></div>`).join("")
      || `<p class="muted small">Nothing else to watch yet.</p>`;
  };
  function paintWatch(pane, p) {
    const vid = isVideo(p);
    pane.innerHTML = `<div class="watch"><div class="w-main">
      <div class="w-stage ${p.type === "clip" ? "tall" : ""}" id="w-stage"></div>
      <!-- Ad hook (AdSense / Ad Manager): append your ad unit here from JS. Hidden while empty; never delays the player. -->
      <div id="v28-ad-slot" data-post="${esc(p.id)}"></div>
      <h1 class="w-title">${esc(p.title || "Untitled")}</h1>
      ${p.is_sponsored ? `<div class="w-sponsor"><span class="spons">Sponsored</span><span class="muted small grow">Promoted by ${esc(p.author.display_name)}</span>${p.cta_label && p.cta_label !== "Watch" ? App.adCta(p) : ""}</div>` : ""}
      <div class="w-meta"><span class="row" data-action="open-profile" data-user="${esc(p.author.username)}" style="cursor:pointer">${avatar(p.author, "m")}<span><b>${esc(p.author.display_name)}${App.verifiedBadge(p.author)}</b><div class="muted small">@${esc(p.author.username)}</div></span></span>
        ${App.followBtn(p.author, "btn")}
        <span class="grow"></span>
        <div class="w-actions">${App.likeBtn(p)}<button class="chip-btn ${disliked.has(p.id) ? "liked" : ""}" data-action="dislike" data-id="${esc(p.id)}" aria-label="Dislike">${icon("thumbdown")}</button>
          <button class="chip-btn" data-action="share" data-id="${esc(p.id)}">${icon("share")}<span class="n">Share</span></button>${App.saveBtn(p)}
          ${vid && p.allow_download !== false ? `<button class="chip-btn" data-action="download-post" data-id="${esc(p.id)}">${icon("download")}<span class="n">Download</span></button>` : ""}
          ${p.author.id === S.user.id ? `<button class="chip-btn" data-action="delete-post" data-id="${esc(p.id)}">${icon("trash")}</button>` : ""}</div></div>
      <div class="w-desc w-card"><b>${icon("eye", "p1-eye")} ${App.num(p.views)} · ${App.timeAgo(p.created_at)}</b>${p.music ? `<div class="muted small">${icon("music", "p1-eye")} ${esc(App.musicLabel(p.music))}</div>${(() => { const mt = App.parseMusic(p.music); return mt && mt.url ? App.audioChip(mt.url, { start: mt.start, len: mt.len, label: "clip" }) : ""; })()}` : ""}<p>${p.caption ? esc(p.caption) : '<span class="muted">No description.</span>'}</p></div>
      <section class="w-comments w-card" id="w-comments"></section></div>
      <aside class="w-next"><h3>Up next</h3>${upNext(p)}</aside></div>`;
    const stage = $("#w-stage", pane);
    if (stageIO) { stageIO.disconnect(); stageIO = null; }
    if (ambientStop) { ambientStop(); ambientStop = null; }
    if (vid) {
      if (floating && floating.id === p.id) { player = floating.player; floating = null; player.unfloat(stage); }
      else {
        App.closeFloat();
        const mine = makePlayer(stage, p, { onDown: () => { if (mine.float()) floating = { player: mine, id: p.id }; App.go("/home"); } });
        player = mine;
        if (App.enhancePlayer) App.enhancePlayer(mine, p, () => { if (mine.float()) floating = { player: mine, id: p.id }; App.go("/home"); });   // page1.js
        mine.autoplay();
      }
      if ("IntersectionObserver" in window) { stageIO = new IntersectionObserver((es) => { if (player) player.dock(!es[0].isIntersecting); }, { threshold: 0.05 }); stageIO.observe(stage); }
    }
    else if (p.media_url) { stage.innerHTML = `<img class="w-img" src="${esc(App.cdnUrl ? App.cdnUrl(p.media_url) : p.media_url)}" alt="${esc(p.title)}" loading="eager" decoding="async" fetchpriority="high" data-dbl="like-post" data-id="${esc(p.id)}">`; api.post("/posts/view", { post_id: p.id, count: true }).catch(() => {}); }
    if (App.layoutWatch1) App.layoutWatch1(pane, p);          // page1.js: preview box + description sheet
    else App.mountComments($("#w-comments", pane), p.id);
    if (vid && player) {
      attachAmbient(stage, player, p);
      player.bindDetailsSwipe($(".w-main", pane));
    }
  }
  /** Download the video file - only offered when the creator allowed downloads. */
  App.actions["download-post"] = async (el) => {
    const p = postOf(el.dataset.id);
    if (!p || !p.media_url || p.allow_download === false) { toast("Downloads are off for this video", "err"); return; }
    const name = (p.title || "loka-video").replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "loka-video";
    try {
      const res = await fetch(p.media_url);
      if (!res.ok) throw new Error("Download failed (" + res.status + ")");
      const blob = await res.blob(), ext = (blob.type.split("/")[1] || "mp4").split(";")[0];
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name + "." + ext;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast("Downloading…");
    } catch (e) {
      // cross-origin fetch blocked: fall back to opening the file so the browser can save it
      try { window.open(p.media_url, "_blank", "noopener"); } catch (er) { fail(e, "Couldn't download"); }
    }
  };
  App.actions.dislike = (el) => {
    const id = el.dataset.id, on = !disliked.has(id);
    on ? disliked.add(id) : disliked.delete(id);
    try { localStorage.setItem("loka_disliked", JSON.stringify(Array.from(disliked).slice(-300))); } catch (e) { /* ignore */ }
    el.classList.toggle("liked", on);
    if (on) toast("Noted. Dislikes are private and kept on this device.");
  };
  App.routes.watch = {
    fresh: true,
    hide() { if (stageIO) { stageIO.disconnect(); stageIO = null; } if (ambientStop) { ambientStop(); ambientStop = null; } if (player) { if (!player.isFloating()) player.destroy(); player = null; } if (App.stopChip) App.stopChip(); },
    async show(ctx) {
      const id = ctx.args[0];
      let p = S.postCache.get(id);
      if (!p) {
        ctx.pane.innerHTML = '<div class="spinner"></div>';
        [p] = App.remember([await api.get("/posts/" + encodeURIComponent(id))]);
        if (ctx.stale()) return;
      }
      if (p.type === "community") { App.go("/home"); App.openComments(p.id); return; }
      paintWatch(ctx.pane, p);
      if (!App.swrIsFresh("feed:recommended", App.TTL_15M)) App.swr("feed:recommended", async () => App.remember((await api.get("/posts/feed?limit=40&tab=recommended")).posts), () => { const n = $(".w-next", ctx.pane); if (n && !ctx.stale()) n.innerHTML = "<h3>Up next</h3>" + upNext(p); }, { fresh: App.TTL_15M, skipFreshRender: true }).catch(() => {});
      // refresh counts (likes / comments) in the background
      api.get("/posts/" + encodeURIComponent(id)).then((fresh) => { if (!ctx.stale()) { const [q] = App.remember([fresh]); App.paintLike(q); } }).catch(() => {});
    },
  };

  // ============================================================ Reels + v30 Repost & Activity Bubbles
  const isMine = (p) => !!(p.author.is_me || p.author.id === S.user.id);
  const reelDisc = (p) => { const t = App.parseMusic(p.music); return t && t.cover ? `<span class="avatar av-xs"><img src="${esc(t.cover)}" alt=""></span>` : avatar(p.author, "xs"); };
  const REPOST = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>';
  const REPOST_SM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>';
  const HEART_SM = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>';

  const repostKey = () => `loka_v30_reposts_${(S.user && S.user.id) || "anon"}`;
  function readRepostCache() { try { return JSON.parse(localStorage.getItem(repostKey()) || "{}"); } catch (e) { return {}; } }
  function saveRepostCache(id, entry) {
    const map = readRepostCache();
    if (entry && entry.reposted) map[id] = entry; else delete map[id];
    try { localStorage.setItem(repostKey(), JSON.stringify(map)); } catch (e) {}
  }
  function hydrateLocalReposts(posts) {
    const map = readRepostCache();
    (posts || []).forEach((p) => {
      if (!p) return;
      if (p.reposted) {
        saveRepostCache(p.id, { reposted: true, reposts: p.reposts || 1, note: p.repost_note || "" });
      } else if (map[p.id] && map[p.id].reposted && !p.reposts) {
        p.reposted = true;
        p.reposts = Math.max(1, map[p.id].reposts || 1);
        p.repost_note = map[p.id].note || "";
      }
    });
    return posts;
  }

  function mergedActivity(p) {
    const raw = Array.isArray(p.activity_bubbles) ? p.activity_bubbles : [];
    const friends = [];
    const meId = S.user && S.user.id;
    raw.forEach((b) => {
      if (!b || !b.user) return;
      const isMe = b.is_me || (meId && b.user.id === meId);
      if (isMe) return;
      if (App.isFollowing(b.user)) friends.push({ ...b, is_me: false });
    });
    const mine = [];
    if (p.reposted && S.user) {
      mine.push({ kind: "repost", note: p.repost_note || "", is_me: true, user: S.user });
    } else if (p.liked && S.user) {
      mine.push({ kind: "like", note: "", is_me: true, user: S.user });
    }
    return [...friends, ...mine].slice(0, 8);
  }

  function activityBubblesHtml(p) {
    const list = mergedActivity(p);
    if (!list.length) return "";
    return list.map((b, idx) => {
      const isMe = !!b.is_me;
      const isRep = b.kind === "repost";
      const badge = isRep
        ? `<span class="v30-rb-ic repost">${REPOST_SM}</span>`
        : `<span class="v30-rb-ic like">${HEART_SM}</span>`;
      const thought = isMe && isRep
        ? `<div class="v30-tag-wrap"><button type="button" class="v30-tag-pill" data-nodbl data-action="reel-repost-note" data-id="${esc(p.id)}">${esc(b.note ? b.note : "Tag a friend...")}</button><div class="v30-tag-dots" aria-hidden="true"></div></div>`
        : "";
      const act = isMe && isRep
        ? `data-action="reel-repost-note" data-id="${esc(p.id)}" aria-label="Edit repost note"`
        : isRep
          ? `data-action="v30-reply-repost" data-id="${esc(p.id)}" data-user="${esc(b.user.username)}" data-name="${esc(b.user.display_name || b.user.username)}" aria-label="Reply to ${esc(b.user.display_name || b.user.username)}'s repost"`
          : `data-action="open-profile" data-user="${esc(b.user.username)}" aria-label="${esc(b.user.display_name || b.user.username)} liked this reel"`;
      const seedStr = `${p.id || ""}:${(b.user && b.user.username) || ""}:${b.kind || ""}:${idx}`;
      let h = 2166136261;
      for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
      const dur = (7.5 + ((h >>> 0) % 21) * 0.1).toFixed(2);
      const delay = (-(((h >>> 8) % 85) * 0.1 + idx * 1.37)).toFixed(2);
      const bkey = esc(`${b.kind || ""}:${(b.user && b.user.username) || ""}`);
      return `<div class="v30-rbub-item reel-bubble ${isMe ? "is-me" : ""}" data-bkey="${bkey}" style="--v30-dur:${dur}s;--v30-delay:${delay}s">${thought}<button type="button" class="v30-rb-btn" data-nodbl data-noswipe ${act}><span class="v30-rb-av">${avatar(b.user, "s")}</span>${badge}</button></div>`;
    }).join("");
  }

  function paintReelActivity(p) {
    if (!p) return;
    const eid = CSS.escape(p.id);
    $$(`[data-repost="${eid}"]`).forEach((b) => {
      b.classList.toggle("reposted", !!p.reposted);
      b.setAttribute("aria-pressed", p.reposted ? "true" : "false");
    });
    $$(`[data-rcount="${eid}"]`).forEach((n) => { n.textContent = App.num(p.reposts || 0); });
    $$(`[data-rbubs="${eid}"]`).forEach((box) => {
      box.innerHTML = activityBubblesHtml(p);
      // a repaint (like / repost) must not bring back a flicked bubble while this reel is still on screen
      if (box.v31Gone) $$(".v30-rbub-item", box).forEach((it) => it.classList.toggle("flung", box.v31Gone.has(it.dataset.bkey)));
    });
  }
  App.onLikePainted = paintReelActivity;

  // ---------- v31: grab and flick the floating Like / Repost bubbles (dismissal lasts for this view only) ----------
  let bubbleDragAt = 0;
  const resetBubbles = (root) => {
    if (!root) return;
    $$("[data-rbubs]", root).forEach((box) => {
      box.v31Gone = null;
      $$(".v30-rbub-item", box).forEach((item) => {
        item.classList.remove("flung", "grabbed");
        const b = $(".v30-rb-btn", item);
        if (b) { b.classList.remove("springing", "flying"); b.style.transform = ""; }
      });
    });
  };
  // swallow the click a drag leaves behind, before any action handler sees it
  window.addEventListener("click", (e) => {
    if (Date.now() - bubbleDragAt < 350 && e.target.closest && e.target.closest(".v30-rb-btn")) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  function wireBubbleFlick(wrap) {
    let d = null;
    wrap.addEventListener("pointerdown", (e) => {
      const btn = e.target.closest(".v30-rb-btn");
      if (!btn || d || (e.button && e.button !== 0)) return;
      e.stopPropagation();
      const item = btn.closest(".v30-rbub-item");
      d = { id: e.pointerId, btn, item, x: e.clientX, y: e.clientY, moved: false, trail: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }] };
      btn.classList.remove("springing");
      item.classList.add("grabbed");
      try { btn.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    });
    wrap.addEventListener("pointermove", (e) => {
      if (!d || e.pointerId !== d.id) return;
      e.stopPropagation();
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      d.trail.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
      if (d.trail.length > 12) d.trail.shift();
      if (!d.moved && Math.hypot(dx, dy) < 6) return;
      d.moved = true;
      d.btn.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    });
    const end = (e) => {
      if (!d || e.pointerId !== d.id) return;
      const { btn, item, x, y, moved, trail } = d; d = null;
      item.classList.remove("grabbed");
      if (!moved) return;                       // a plain tap keeps its normal action
      bubbleDragAt = Date.now();
      const dx = e.clientX - x, dy = e.clientY - y, dist = Math.hypot(dx, dy);
      const from = trail.find((s) => e.timeStamp - s.t <= 100);
      const dt = from ? Math.max(16, e.timeStamp - from.t) : 0;
      const vx = dt ? (e.clientX - from.x) / dt : 0, vy = dt ? (e.clientY - from.y) / dt : 0, speed = Math.hypot(vx, vy);
      if (e.type === "pointerup" && (speed > 0.42 || dist > 90)) {
        const ux = speed > 0.42 ? vx / speed : dx / dist, uy = speed > 0.42 ? vy / speed : dy / dist;
        const far = Math.max(window.innerWidth, window.innerHeight);
        btn.classList.add("flying");
        btn.style.transform = `translate3d(${dx + ux * far}px, ${dy + uy * far}px, 0)`;
        item.classList.add("flung");
        const box = item.closest("[data-rbubs]");
        if (box) (box.v31Gone || (box.v31Gone = new Set())).add(item.dataset.bkey);
      } else {
        btn.classList.add("springing");
        btn.style.transform = "";
      }
    };
    wrap.addEventListener("pointerup", end);
    wrap.addEventListener("pointercancel", end);
    wrap.addEventListener("touchstart", (e) => { if (e.target.closest(".v30-rb-btn")) e.stopPropagation(); }, { passive: true });
  }

  const likeSeq = new Map();
  App.toggleLike = async (id, only) => {
    let p = S.postCache.get(id);
    if (!p) {
      const hit = lastReels.find((x) => x && x.id === id);
      if (hit) p = App.remember([hit])[0];
    }
    if (!p || (only === "on" && p.liked)) return;
    const was = { liked: !!p.liked, likes: p.likes || 0 };
    const seq = (likeSeq.get(id) || 0) + 1;
    likeSeq.set(id, seq);
    p.liked = !was.liked;
    p.likes = Math.max(0, was.likes + (p.liked ? 1 : -1));
    App.paintLike(p);
    try {
      const r = await api.post("/posts/like", { post_id: id });
      if (likeSeq.get(id) !== seq) return;
      p.liked = !!r.liked;
      p.likes = Math.max(0, r.likes != null ? r.likes : p.likes);
      App.paintLike(p);
    } catch (e) {
      if (likeSeq.get(id) !== seq) return;
      Object.assign(p, was);
      App.paintLike(p);
      fail(e, "Couldn't like");
    }
  };

  const reelHtml = (p) => `<section class="reel ${isMine(p) ? "v15-mine" : ""}" data-id="${esc(p.id)}">
    <div class="reel-stage" data-dbl="like-post" data-id="${esc(p.id)}"><video data-src="${esc(p.media_url)}" ${p.poster_url ? `poster="${esc(p.poster_url)}"` : ""} loop playsinline preload="none"></video>
      <div class="reel-pause">${icon("play")}</div>
      <button type="button" class="v14-lens" data-nodbl data-action="v13-lens" data-id="${esc(p.id)}" aria-label="Lens: look up what is on screen">${icon("search")}<span>Lens</span></button></div>
    <div class="reel-side">
      ${App.likeBtn(p, "stack")}
      <button class="chip-btn stack" data-action="comments" data-id="${esc(p.id)}" aria-label="Comments">${icon("comment")}<span class="n" data-ccount="${esc(p.id)}">${App.num(p.comments)}</span></button>
      <button class="chip-btn stack v30-rep-btn ${p.reposted ? "reposted" : ""}" data-action="reel-repost" data-repost="${esc(p.id)}" aria-pressed="${p.reposted ? "true" : "false"}" aria-label="Repost">${REPOST}<span class="n" data-rcount="${esc(p.id)}">${App.num(p.reposts || 0)}</span></button>
      <button class="chip-btn stack" data-action="share" data-id="${esc(p.id)}" aria-label="Share">${icon("share")}<span class="n">Share</span></button>
      ${App.saveBtn(p).replace('class="chip-btn', 'class="chip-btn stack').replace("</button>", '<span class="n">Save</span></button>')}
      <button type="button" class="v13-more" data-action="v13-reel-menu" data-id="${esc(p.id)}" aria-label="Reel settings"><i></i><i></i></button>
      <span class="v13-disc" aria-hidden="true">${reelDisc(p)}</span></div>
    <div class="reel-info">
      <div class="v30-rbubs" data-rbubs="${esc(p.id)}">${activityBubblesHtml(p)}</div>
      ${isMine(p) ? `<div class="v15-own"><button type="button" class="v15-pill" data-action="v15-promote">Promote this Reel</button></div>` : ""}<div class="row v16-author"><span class="v13-av ${isMine(p) ? "" : "v16-pill"}"><span data-action="open-profile" data-user="${esc(p.author.username)}">${avatar(p.author, "s")}</span>${p.author.is_me || p.author.id === S.user.id ? "" : `<button class="v13-badge ${App.isFollowing(p.author) ? "on" : ""}" data-action="v13-follow" data-user="${esc(p.author.username)}" aria-label="${App.isFollowing(p.author) ? "Following" : "Follow"}">${App.isFollowing(p.author) ? icon("check") : "+"}</button>`}</span>
      <b data-action="open-profile" data-user="${esc(p.author.username)}">@${esc(p.author.username)}${App.verifiedBadge(p.author)}</b>${isMine(p) ? `<button type="button" class="v15-pill v16-analytics" data-action="v15-analytics" data-id="${esc(p.id)}">Analytics</button>` : ""}</div>
      ${p.is_sponsored ? `<div class="reel-ad"><span class="spons">Sponsored</span>${App.adCta(p)}</div>` : ""}
      <div class="reel-cap">${esc(p.title)}${p.caption ? " - " + esc(p.caption) : ""}</div>
      <div class="ticker"><span>${icon("music", "p1-eye")} ${esc(App.musicLabel(p.music) || "Original audio - " + p.author.display_name)} &nbsp;&nbsp;&nbsp;&nbsp; ${icon("music", "p1-eye")} ${esc(App.musicLabel(p.music) || "Original audio - " + p.author.display_name)} &nbsp;&nbsp;&nbsp;&nbsp;</span></div>${isMine(p) ? `<div class="v16-ownfoot"><span class="v15-vis">${p.visibility && p.visibility !== "public" ? esc(p.visibility.charAt(0).toUpperCase() + p.visibility.slice(1)) : "Public"} · ${App.num(p.views)} views</span><button type="button" class="v15-sharebtn" data-action="share" data-id="${esc(p.id)}">Share your video</button></div>` : ""}</div></section>`;

  let reelIO = null, reelLoadIO = null, activeReel = null;
  const reelVideos = () => $$("#reels video");
  // v15/v30: top-bar tabs + chips filter the loaded reels on this device
  let reelChip = "", lastReels = [];
  const byChip = (posts) => (reelChip === "subs"
    ? posts.filter((p) => App.isFollowing(p.author) || mergedActivity(p).some((b) => !b.is_me))
    : posts);
  /** v16: the Follow / Live chips show only while the reel on screen is paused by the viewer. */
  function syncPaused() {
    const top = $(".v15-top"); if (!top) return;
    top.classList.toggle("paused", !!(activeReel && document.body.contains(activeReel) && $(".reel-stage.paused", activeReel)));
  }
  const paintChips = () => {
    $$("[data-action=v15-chip]").forEach((b) => b.classList.toggle("on", b.dataset.chip === reelChip));
    const allTab = $("[data-v30-rtab='all']");
    if (allTab) allTab.classList.toggle("on", reelChip === "");
  };
  App.actions["v15-chip"] = (el) => {
    const k = el.dataset.chip || "";
    if (k === "live") { toast("No one is live right now"); return; }
    const next = k === "" ? "" : (reelChip === k && !el.dataset.v30Rtab ? "" : k);
    if (next === "subs" && !byChip(lastReels).length) {
      toast("No reels from people you follow yet"); return;
    }
    reelChip = next; paintChips();
    reelVideos().forEach((v) => v.pause()); activeReel = null;
    const wrap = $("#reels"); if (wrap) wrap.scrollTop = 0;
    paintReels(lastReels);
    if (wrap) wrap.scrollTop = 0;
  };
  App.actions["v15-back"] = () => { if (history.length > 1) history.back(); else App.go("/home"); };
  App.actions["v15-search"] = () => App.go("/search");

  App.actions["reel-repost"] = async (el, ev) => {
    if (ev) ev.stopPropagation();
    const id = el.dataset.repost || el.dataset.id;
    const p = S.postCache.get(id); if (!p) return;
    const prev = { reposted: !!p.reposted, reposts: p.reposts || 0, repost_note: p.repost_note || "" };
    p.reposted = !prev.reposted;
    p.reposts = Math.max(0, prev.reposts + (p.reposted ? 1 : -1));
    if (!p.reposted) p.repost_note = "";
    saveRepostCache(id, { reposted: p.reposted, reposts: p.reposts, note: p.repost_note });
    paintReelActivity(p);
    toast(p.reposted ? "Reposted to friends · Tap 'Tag a friend...' to add a note" : "Removed repost");
    try {
      const res = await api.post("/posts/repost", { post_id: id, remove: !p.reposted, note: p.repost_note });
      if (typeof res.reposted === "boolean") {
        p.reposted = res.reposted;
        p.reposts = Math.max(0, res.reposts ?? p.reposts);
        p.repost_note = res.note ?? p.repost_note;
        saveRepostCache(id, { reposted: p.reposted, reposts: p.reposts, note: p.repost_note });
        paintReelActivity(p);
      }
    } catch (err) {
      Object.assign(p, prev);
      saveRepostCache(id, prev);
      paintReelActivity(p);
      fail(err, "Couldn't update repost");
    }
  };

  App.actions["reel-repost-note"] = async (el, ev) => {
    if (ev) ev.stopPropagation();
    const id = el.dataset.id;
    const p = S.postCache.get(id); if (!p) return;
    const { body, close } = App.modal(`<div class="v30-tag-sheet">
      <h3 style="margin:0;font-size:17px;font-weight:800">Tag a friend or add a note</h3>
      <form data-v30-nform style="display:flex;gap:8px">
        <input class="in" name="note" maxlength="100" value="${esc(p.repost_note || "")}" placeholder="Tag a friend... (e.g. @alex)" autocomplete="off">
        <button type="submit" class="btn primary" style="width:auto;padding:0 16px">Save</button>
      </form>
      <div class="v30-tag-friends" data-v30-flist><div class="muted small">Loading friends...</div></div>
      ${p.reposted ? `<button type="button" class="btn" style="color:#F87171" data-v30-unrepost>Remove repost</button>` : ""}
    </div>`);
    const flist = $("[data-v30-flist]", body);
    const saveNote = async (noteText) => {
      const clean = String(noteText || "").trim().slice(0, 100);
      p.reposted = true;
      p.repost_note = clean;
      if (!p.reposts) p.reposts = 1;
      saveRepostCache(id, { reposted: true, reposts: p.reposts, note: clean });
      paintReelActivity(p);
      close();
      try {
        const res = await api.post("/posts/repost", { post_id: id, remove: false, note: clean });
        if (typeof res.reposts === "number") p.reposts = res.reposts;
        if (typeof res.note === "string") p.repost_note = res.note;
        saveRepostCache(id, { reposted: true, reposts: p.reposts, note: p.repost_note });
        paintReelActivity(p);
      } catch (e) { /* kept locally */ }
    };
    $("[data-v30-nform]", body).addEventListener("submit", (e) => {
      e.preventDefault();
      saveNote($("input[name=note]", body).value);
    });
    const unrep = $("[data-v30-unrepost]", body);
    if (unrep) unrep.addEventListener("click", () => { close(); App.actions["reel-repost"]({ dataset: { id } }); });

    const seen = new Set();
    const candidates = [];
    const addU = (u) => { if (u && u.username && !u.is_me && u.id !== (S.user && S.user.id) && !seen.has(u.username)) { seen.add(u.username); candidates.push(u); } };
    (S.chats || []).forEach((c) => (c.members || []).forEach(addU));
    S.postCache.forEach((post) => addU(post.author));
    if (!candidates.length) {
      try { ((await api.get("/people/suggested")) || []).forEach(addU); } catch (e) {}
    }
    if (flist) {
      flist.innerHTML = candidates.length
        ? candidates.slice(0, 12).map((u) => `<button type="button" class="v30-tag-frow" data-tag-u="${esc(u.username)}">${avatar(u, "s")}<span>${esc(u.display_name || u.username)}</span><small>@${esc(u.username)}</small></button>`).join("")
        : `<p class="muted small" style="margin:4px 0">Type any friend's @username above.</p>`;
      $$("[data-tag-u]", flist).forEach((b) => b.addEventListener("click", () => saveNote(`@${b.dataset.tagU}`)));
    }
  };

  App.actions["v30-reply-repost"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    const id = el.dataset.id, uname = el.dataset.user || "", dname = el.dataset.name || uname;
    const { body, close } = App.modal(`<div class="v30-tag-sheet">
      <h3 style="margin:0;font-size:17px;font-weight:800">Reply to ${esc(dname)}'s repost</h3>
      <form data-v30-repform style="display:flex;gap:8px">
        <input class="in" name="text" maxlength="280" placeholder="Send a reply mentioning @${esc(uname)}..." autocomplete="off">
        <button type="submit" class="btn primary" style="width:auto;padding:0 16px">Send</button>
      </form>
      <div style="display:flex;gap:8px">
        <button type="button" class="btn" data-v30-open-cm>View comments</button>
        <button type="button" class="btn" data-v30-open-prof>@${esc(uname)}</button>
      </div>
    </div>`);
    $("[data-v30-open-cm]", body).addEventListener("click", () => { close(); App.openComments(id); });
    $("[data-v30-open-prof]", body).addEventListener("click", () => { close(); App.go(`/u/${encodeURIComponent(uname)}`); });
    $("[data-v30-repform]", body).addEventListener("submit", async (e) => {
      e.preventDefault();
      const raw = ($("input[name=text]", body).value || "").trim();
      if (!raw) return;
      const msg = raw.includes(`@${uname}`) ? raw : `@${uname} ${raw}`;
      try {
        await api.post("/comments", { post_id: id, text: msg });
        const p = S.postCache.get(id);
        if (p) { p.comments = (p.comments || 0) + 1; $$(`[data-ccount="${id}"]`).forEach((n) => { n.textContent = App.num(p.comments); }); }
        toast(`Replied to ${dname}'s repost`);
        close();
      } catch (err) { fail(err, "Couldn't send reply"); }
    });
  };

  App.actions["v30-quick-react"] = async (el, ev) => {
    if (ev) ev.stopPropagation();
    const id = el.dataset.id, uname = el.dataset.user, dname = el.dataset.name || uname, react = el.dataset.react || "heart";
    const reel = el.closest(".reel");
    if (reel) {
      const stage = $(".reel-stage", reel);
      const r = el.getBoundingClientRect();
      if (stage) App.spawnHeart(stage, r.left, r.top - 40);
    }
    toast(`Sent reaction to ${dname}'s repost`);
    try {
      await api.post("/comments", { post_id: id, text: `@${uname} reacted (${react})` });
      const p = S.postCache.get(id);
      if (p) { p.comments = (p.comments || 0) + 1; $$(`[data-ccount="${id}"]`).forEach((n) => { n.textContent = App.num(p.comments); }); }
    } catch (e) { /* silent background */ }
  };

  App.actions["v15-promote"] = () => toast("Promoting an existing post isn't available yet");
  App.actions["v15-analytics"] = (el) => {
    const p = postOf(el.dataset.id); if (!p) return;
    const box = (v, l) => `<div><b>${App.num(v)}</b><span class="muted small">${l}</span></div>`;
    App.p1Sheet({ title: "Analytics", html: `<div class="p1-stats">${box(p.views, "Views")}${box(p.likes, "Likes")}${box(p.reposts || 0, "Reposts")}${box(p.comments, "Comments")}</div>` });
  };
  function playOnlyReel(targetReel) {
    if (!targetReel || S.route !== "reels" || document.hidden) {
      reelVideos().forEach((v) => v.pause());
      App.stopClip();
      return;
    }
    const targetVid = $("video", targetReel);
    reelVideos().forEach((v) => { if (v !== targetVid && !v.paused) v.pause(); });
    if (activeReel && activeReel !== targetReel) resetBubbles(activeReel);
    activeReel = targetReel;
    syncPaused();
    if (targetVid) {
      if (!targetVid.src) targetVid.src = targetVid.dataset.src;
      targetVid.muted = S.muted;
      if (targetVid.paused && targetVid.dataset.v28Starting !== "1") {
        targetVid.dataset.v28Starting = "1";
        targetVid.play().catch(() => {
          if (!targetVid.muted) {
            S.muted = true; targetVid.muted = true;
            targetVid.play().catch(() => {});
            syncMute(); toast("Tap the speaker to turn sound on");
          }
        }).finally(() => { delete targetVid.dataset.v28Starting; });
      }
    }
    const id = targetReel.dataset.id, rp = S.postCache.get(id), mt = rp && App.parseMusic(rp.music);
    if (mt && mt.url) App.playClip(mt, S.muted); else App.stopClip();
  }

  function paintReels(posts) {
    const wrap = $("#reels"); if (!wrap) return;
    hydrateLocalReposts(posts);
    lastReels = posts;
    posts = byChip(posts);
    if (!posts.length && reelChip) { reelChip = ""; paintChips(); posts = lastReels; }
    if (!posts.length) { wrap.dataset.key = ""; wrap.innerHTML = App.emptyBox("clips", "No reels yet", "Short vertical videos appear here.", `<button class="btn primary" data-action="create-type" data-type="clip">Post a reel</button>`); return; }
    const key = posts.map((p) => p.id).join();
    if (wrap.dataset.key === key && $(".reel", wrap)) return;   // same reels already on screen: don't restart them
    wrap.dataset.key = key;
    const prevScroll = wrap.scrollTop;
    wrap.innerHTML = posts.map(reelHtml).join("");
    wrap.scrollTop = prevScroll;
    if (reelIO) reelIO.disconnect();
    if (reelLoadIO) reelLoadIO.disconnect();
    const counted = paintReels.counted || (paintReels.counted = new Set());
    reelIO = new IntersectionObserver((entries) => {
      let winner = null;
      entries.forEach((en) => {
        if (en.isIntersecting && en.intersectionRatio >= 0.6) {
          if (!winner || en.intersectionRatio > winner.intersectionRatio) winner = en;
        } else {
          const vid = $("video", en.target);
          if (vid && !vid.paused) vid.pause();
        }
      });
      if (winner) {
        playOnlyReel(winner.target);
        const id = winner.target.dataset.id;
        if (!counted.has(id)) { counted.add(id); api.post("/posts/view", { post_id: id }).catch(() => {}); }
      }
    }, { root: wrap, threshold: [0, 0.6] });
    reelLoadIO = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { const v = $("video", en.target); if (!v.src) { v.preload = "metadata"; v.src = v.dataset.src; } } }), { root: wrap, rootMargin: "100% 0px" });
    $$(".reel", wrap).forEach((r) => { reelIO.observe(r); reelLoadIO.observe(r); });
  }
  /** Scroll the Reels player to a specific clip (used when a shared reel is opened from a chat). */
  function focusReel(id) {
    const wrap = $("#reels"); if (!wrap || !id) return;
    const el = $(`.reel[data-id="${id}"]`, wrap); if (!el) return;
    wrap.scrollTop = el.offsetTop;
  }
  /** v13: the requested reel always goes first, even when the ranked feed does not contain it. */
  const withTarget = (posts, tp) => (tp ? [tp].concat(posts.filter((p) => p.id !== tp.id)) : posts);
  async function targetPost(id) {
    if (!id) return null;
    const hit = S.postCache.get(id);
    if (hit) return hit;
    try { return App.remember([await api.get("/posts/" + encodeURIComponent(id))])[0]; }
    catch (e) { toast("That reel is no longer available"); return null; }
  }
  const syncMute = () => $$('[data-pane="reels"] .mute-ic').forEach((m) => { m.innerHTML = icon(S.muted ? "mute" : "volume"); });
  App.actions["reel-mute"] = () => { S.muted = !S.muted; reelVideos().forEach((v) => { v.muted = S.muted; }); if (App.muteClip) App.muteClip(S.muted); syncMute(); };

  let lastStageTap = null;
  App.routes.reels = {
    mount(pane) {
      pane.innerHTML = `<div class="reels" id="reels" data-keep><div class="spinner"></div></div>
        <div class="v15-top" data-noswipe><div class="v15-bar">
          <button type="button" data-action="v15-back" aria-label="Back">${icon("back")}</button>
          <div class="v30-top-tabs">
            <button type="button" class="v30-top-tab on" data-action="v15-chip" data-chip="" data-v30-rtab="all">Reels</button>
          </div>
          <span class="grow"></span>
          <div class="v16-actions"><button type="button" data-action="reel-mute" aria-label="Mute or unmute"><span class="mute-ic">${icon(S.muted ? "mute" : "volume")}</span></button>
          <button type="button" data-action="v15-search" aria-label="Search">${icon("search")}</button></div></div>
          <div class="v15-chips">${[["subs", "Follow"], ["live", "Live"]].map(([k, l]) => `<button type="button" data-action="v15-chip" data-chip="${k}">${l}</button>`).join("")}</div></div>`;
      wireBubbleFlick($("#reels", pane));
      $("#reels", pane).addEventListener("click", (e) => {
        if (e.target.closest("button, a, input, textarea, [data-action], [data-nodbl], .reel-side, .reel-bubble, .v30-rbub-item, .v21-scrub, .v13-av")) return;
        const reel = e.target.closest(".reel");
        const st = e.target.closest(".reel-stage") || (reel && $(".reel-stage", reel));
        if (!st) return;
        const v = $("video", st);
        if (!v) return;
        const wasPaused = v.paused;
        if (lastStageTap && lastStageTap.st === st && Date.now() - lastStageTap.at < 380) {
          lastStageTap.clicks += 1;
        } else {
          lastStageTap = { st, at: Date.now(), wasPaused, clicks: 1 };
        }
        if (wasPaused) {
          if (!v.src && v.dataset.src) v.src = v.dataset.src;
          v.play().catch(() => {});
          st.classList.remove("paused");
        } else {
          v.pause();
          st.classList.add("paused");
        }
        syncPaused();
      });
      ["play", "pause"].forEach((t) => $("#reels", pane).addEventListener(t, (e) => {
        const st = e.target && e.target.closest ? e.target.closest(".reel-stage") : null;
        if (st && e.target.tagName === "VIDEO") st.classList.toggle("paused", e.target.paused);
        requestAnimationFrame(syncPaused);
      }, true));
    },
    hide() { reelVideos().forEach((v) => v.pause()); resetBubbles($("#reels")); App.stopClip(); },
    async show(ctx) {
      App.closeFloat();
      const target = ctx.args[0] || null;
      if (target) {
        // v16: replace the old feed before any await, so the tapped reel is the first thing seen
        reelChip = ""; paintChips();
        reelVideos().forEach((v) => v.pause()); activeReel = null; syncPaused();
        const w = $("#reels", ctx.pane), hit = S.postCache.get(target);
        if (w) {
          delete w.dataset.key; w.scrollTop = 0;
          if (hit) { paintReels(withTarget(App.cacheGet("feed:clips") || [], hit)); w.scrollTop = 0; }
          else w.innerHTML = '<div class="spinner"></div>';
        }
      }
      syncMute();
      const tp = await targetPost(target);
      if (ctx.stale()) return;
      const posts = await App.swr("feed:clips", async () => App.remember((await api.get("/posts/feed?tab=clips&limit=30")).posts), (d) => { if (S.route === "reels" && !ctx.stale() && !$$("video").some((v) => !v.paused && v.currentTime > 0 && v.offsetParent)) paintReels(withTarget(d, tp)); }, { fresh: App.TTL_15M, skipFreshRender: true });
      if (ctx.stale()) return;
      const wrap = $("#reels");
      if (tp) { if (!$(`.reel[data-id="${CSS.escape(tp.id)}"]`, wrap)) { wrap.scrollTop = 0; paintReels(withTarget(posts, tp)); wrap.scrollTop = 0; } }
      else if (!$("#reels .reel") || !activeReel || !document.body.contains(activeReel)) paintReels(posts);
      else playOnlyReel(activeReel);
    },
  };
  App.cancelReelTap = (st) => {
    if (!lastStageTap || (st && lastStageTap.st !== st)) { lastStageTap = null; return; }
    const tap = lastStageTap;
    lastStageTap = null;
    if (tap.clicks === 1 && Date.now() - tap.at < 450) {
      const v = $("video", tap.st);
      if (!v) return;
      if (tap.wasPaused && !v.paused) {
        v.pause();
        tap.st.classList.add("paused");
      } else if (!tap.wasPaused && v.paused) {
        if (!v.src && v.dataset.src) v.src = v.dataset.src;
        v.play().catch(() => {});
        tap.st.classList.remove("paused");
      }
      syncPaused();
    }
  };
  // make the clips feed prefetch with the rest
  App.prefetchReels = () => App.swr("feed:clips", async () => App.remember((await api.get("/posts/feed?tab=clips&limit=30")).posts), () => {}, { fresh: App.TTL_15M, skipFreshRender: true }).catch(() => {});
  App.pullRefreshReels = async () => {
    const posts = await App.swr("feed:clips", async () => App.remember((await api.get("/posts/feed?tab=clips&limit=30")).posts), () => {}, { force: true, fresh: App.TTL_15M });
    if (S.route === "reels") {
      const wrap = $("#reels");
      if (wrap) wrap.scrollTop = 0;
      paintReels(posts || []);
    }
    return posts;
  };
})();
