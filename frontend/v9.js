/* =====================================================================
   LokaChat - v9.js  (loaded LAST, after app.js)
   Header actions, sliding tab underline, typing indicator, edge-swipe back,
   richer share payloads and the full-screen Note composer.
   ===================================================================== */
(function () {
  "use strict";
  const { S, $, esc, icon, avatar, toast, modal } = App;
  const api = window.LokaApi;

  // ---------- header ----------
  App.actions["v9-search"] = () => App.go("/search");

  // ---------- sliding underline under Home | Follow | Live | More ----------
  function moveIndicator() {
    const bar = $("#home-tabs"); if (!bar) return;
    let ind = $(".ind", bar);
    if (!ind) { ind = document.createElement("i"); ind.className = "ind"; bar.appendChild(ind); }
    const on = $("button.on", bar); if (!on) return;
    ind.style.width = on.offsetWidth + "px";
    ind.style.transform = "translateX(" + on.offsetLeft + "px)";
  }
  const paintFeed = App.paintFeed;
  App.paintFeed = (...a) => { paintFeed(...a); requestAnimationFrame(moveIndicator); };
  window.addEventListener("resize", () => requestAnimationFrame(moveIndicator));

  // ---------- live typing indicator ----------
  let room = null, roomId = null, hideT = 0, lastSent = 0;
  const bubble = (on) => {
    const old = $("#conv .typing");
    if (!on) { if (old) old.remove(); return; }
    const before = $("#reply-bar"); if (old || !before) return;
    const msgs = $("#msgs"), near = msgs && msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80;
    before.insertAdjacentHTML("beforebegin", '<div class="typing" role="status" aria-label="Typing"><i></i><i></i><i></i></div>');
    if (near) msgs.scrollTop = msgs.scrollHeight;
  };
  function leaveRoom() { clearTimeout(hideT); bubble(false); if (room) room.close(); room = null; roomId = null; }
  function syncRoom() {
    const h = App.parseHash(), id = S.user && h.name === "messages" ? h.args[0] || null : null;
    if (id === roomId) return;
    leaveRoom();
    const chat = id && S.chats.find((c) => c.id === id);
    if (!chat || chat.type === "channel") return;
    roomId = id;
    room = api.room("typing:" + id, (d) => {
      if (roomId !== id || d.u === S.user.id || !chat.members.some((m) => m.id === d.u)) return;
      clearTimeout(hideT);
      bubble(!!d.on);
      if (d.on) hideT = setTimeout(() => bubble(false), 3500);
    });
  }
  const sendTyping = (on) => { if (room && S.user) room.send({ u: S.user.id, on }); };
  document.addEventListener("input", (e) => {
    if (e.target.name !== "text" || !e.target.closest("#composer")) return;
    syncRoom();
    const on = !!e.target.value.trim();
    if (!on) { lastSent = 0; sendTyping(false); }
    else if (Date.now() - lastSent > 2000) { lastSent = Date.now(); sendTyping(true); }
  });
  document.addEventListener("submit", (e) => { if (e.target.id === "composer") { lastSent = 0; sendTyping(false); } }, true);
  const onMessage = App.chatRealtime.onMessage;
  App.chatRealtime.onMessage = (raw) => { if (raw.conversation_id === roomId && S.user && raw.sender_id !== S.user.id) bubble(false); return onMessage.call(App.chatRealtime, raw); };
  // chats may still be loading when the route changes, so sync again shortly after
  const onRouted = App.onRouted;
  App.onRouted = (name) => { if (onRouted) onRouted(name); syncRoom(); setTimeout(syncRoom, 1500); if (name === "home") requestAnimationFrame(moveIndicator); };
  window.addEventListener("hashchange", syncRoom);

  // ---------- swipe right from the left edge closes an open chat ----------
  let edge = null;
  document.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    edge = e.touches.length === 1 && t.clientX <= 32 && document.body.classList.contains("in-chat") && !e.target.closest(".modal-back,.drawer-back,.mctx-back") ? { x: t.clientX, y: t.clientY } : null;
  }, { passive: true, capture: true });
  document.addEventListener("touchend", (e) => {
    if (!edge) return;
    const t = e.changedTouches[0], dx = t.clientX - edge.x, dy = Math.abs(t.clientY - edge.y);
    edge = null;
    if (dx > 70 && dx > dy * 1.8) { e.stopPropagation(); if (App.closeCtx) App.closeCtx(); App.go("/messages"); }
  }, { passive: true, capture: true });

  // ---------- shared posts carry the creator, so the DM card can show a header ----------
  const sendToUser = App.sendToUser;
  App.sendToUser = (username, payload) => {
    const p = payload && payload.k === "share" && S.postCache.get(payload.pid);
    return sendToUser(username, p && p.author ? { ...payload, au: p.author.username, av: p.author.avatar_url || "" } : payload);
  };

  // ---------- full-screen Note composer ----------
  const PROMPTS = ["Song on repeat?", "Weekend plans?", "Hot take of the day", "Currently watching...", "Mood in one emoji"];
  let track = null, promptAt = 0;
  const trackChip = () => (track ? `<div class="trk-chip">${icon("music")}<span class="ellipsis">${esc(track.title)} · ${esc(track.artist || "")}</span><button type="button" data-action="n9-clear" aria-label="Remove song">${icon("close")}</button></div>` : "");
  const paintTrack = () => { const box = $("#n9-track"); if (box) box.innerHTML = trackChip(); };
  App.actions["note-menu"] = () => {
    const mine = (App.cacheGet("notes") || []).find((n) => n.user.id === S.user.id);
    track = mine ? App.safeTrack(mine.track) : null;
    modal(`<h3>New note</h3><form data-form="note9">
      <input class="n9-bubble" name="text" maxlength="60" autocomplete="off" placeholder="New thought incoming..." value="${esc(mine ? mine.text : "")}">
      ${avatar(S.user, "xl")}
      <div id="n9-track">${trackChip()}</div>
      <div class="n9-icons"><button type="button" data-action="n9-music" aria-label="Add music">${icon("music")}</button>
        <button type="button" data-action="n9-place" aria-label="Add location">📍</button>
        <button type="button" data-action="n9-prompt" aria-label="Use a prompt">💡</button></div>
      <button type="button" class="link-btn" data-action="n9-audience">Share with friends &gt;</button>
      <button type="button" class="link-btn" data-action="add-story">Add to your story</button>
      ${mine ? '<button type="button" class="link-btn danger-t" data-action="note-del">Delete current note</button>' : ""}
      <button class="btn primary n9-share" type="submit">Share</button></form>`, { cls: "note9" });
  };
  App.actions["n9-music"] = () => App.musicLibrary({ title: "Add music", onPick: (t) => { track = t; paintTrack(); } });
  App.actions["n9-clear"] = () => { track = null; paintTrack(); };
  App.actions["n9-place"] = () => {
    const input = $(".n9-bubble"), place = (window.prompt("Where are you? (added to your note as text)") || "").trim();
    if (input && place) input.value = (input.value + " 📍" + place).trim().slice(0, 60);
  };
  App.actions["n9-prompt"] = () => { const input = $(".n9-bubble"); if (input) { input.placeholder = PROMPTS[promptAt++ % PROMPTS.length]; input.value = ""; input.focus(); } };
  App.actions["n9-audience"] = () => toast("Notes are shared with your friends for 24 hours.");
  App.forms.note9 = async (form, data) => {
    const text = (data.text || "").trim();
    if (!text && !track) throw new Error("Write something or pick a song");
    await api.put("/users/me/note", { text, music: "", track, color: data.color || "" });
    App.closeAllModals(); App.stopClip();
    App.cacheDrop("notes");
    await App.loadNotes();
    if (S.route === "messages") App.route();
    toast("Note shared");
  };
})();
