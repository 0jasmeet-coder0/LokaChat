/* =====================================================================
   LokaChat - app.js
   Boot sequence, Sign in / Create account gate (password + 6-digit OTP or
   authenticator code), session handling, logout and realtime wiring.
   ===================================================================== */
(function () {
  "use strict";
  const { S, $, esc, icon, avatar, toast } = App;
  const api = window.LokaApi;

  // ============================================================ screens & launch prefs
  const SPLASH_ANIM_KEY = "aurora_splash_anim";
  const isSplashAnimEnabled = () => {
    try { return localStorage.getItem(SPLASH_ANIM_KEY) !== "0"; } catch (e) { return true; }
  };
  const shouldPlaySplashVideo = () => isSplashAnimEnabled();
  App.splashAnim = {
    key: SPLASH_ANIM_KEY,
    isEnabled: isSplashAnimEnabled,
    setEnabled(on) {
      try { localStorage.setItem(SPLASH_ANIM_KEY, on ? "1" : "0"); } catch (e) {}
      document.documentElement.dataset.splashAnim = shouldPlaySplashVideo() ? "on" : "off";
      return isSplashAnimEnabled();
    },
  };

  const show = (id) => {
    ["#splash", "#setup", "#auth", "#app"].forEach((s) => { const el = $(s); if (el) el.hidden = s !== id; });
  };
  const revealBehindSplash = (id) => {
    ["#setup", "#auth", "#app"].forEach((s) => { const el = $(s); if (el) el.hidden = s !== id; });
  };
  const releaseSplashVideo = () => {
    const vid = $("#sp-video");
    if (!vid) return;
    try {
      vid.pause();
      vid.removeAttribute("src");
      vid.load();
    } catch (e) { /* ignore */ }
  };
  App.setRailAvatar = () => { $("#rail-avatar").innerHTML = avatar(S.user, "xs"); };

  // ============================================================ auth gate
  let auth = { tab: "in", stage: "form", ctx: {}, pw: null }; // stage: form | otp | totp

  function field(label, name, type, extra) {
    return `<div class="field"><label>${label}</label><input name="${name}" type="${type || "text"}" ${extra || ""} required></div>`;
  }
  function renderAuth(error) {
    const body = $("#auth-body");
    const errText = error && App.humanAuthError ? App.humanAuthError(error) : error;
    const err = errText ? `<div class="notice err">${esc(errText)}</div>` : "";
    if (App.authStages && App.authStages[auth.stage]) { body.innerHTML = App.authStages[auth.stage](auth, err); return; }   // v7 (auth.js): Google onboarding
    if (auth.stage === "otp") {
      const c = auth.ctx;
      const stepHtml = c.kind === "signup" && App.authStepBar ? App.authStepBar(3, 3, "Verify your contact") : "";
      body.innerHTML = `${stepHtml}<h2 style="margin-top:12px">Enter your code</h2>
        <p class="muted small">We sent a 6-digit code to <b>${esc(c.destination || "your contact")}</b>. It expires in ${Math.round((c.expires_in || 600) / 60)} minutes.</p>
        ${c.dev_otp ? `<div class="notice dev">Dev mode: your code is <b>${esc(c.dev_otp)}</b> (shown because the server has OTP_DEV_MODE on)</div>` : ""}
        ${err}<form data-form="otp"><input class="otp-input" name="code" inputmode="numeric" pattern="\\d{6}" maxlength="6" placeholder="------" autocomplete="one-time-code" required autofocus>
        <span class="v34-field-hint">Enter the 6-digit verification code from your inbox or SMS</span>
        <button class="btn primary block" type="submit">Verify</button></form>
        <p class="small muted" style="margin-top:14px"><button class="link-btn" data-action="auth-resend">Send a new code</button> · <button class="link-btn" data-action="auth-back">Back</button></p>`;
    } else if (auth.stage === "totp") {
      body.innerHTML = `<h2 style="margin-top:18px">Two-factor code</h2><p class="muted small">Open your authenticator app and enter the 6-digit code for Aurora.</p>
        ${err}<form data-form="totp"><input class="otp-input" name="code" inputmode="numeric" pattern="\\d{6}" maxlength="6" placeholder="------" autocomplete="one-time-code" required autofocus>
        <span class="v34-field-hint">6 digits from Google Authenticator, Authy, or your Aurora Vault</span>
        <button class="btn primary block" type="submit">Verify</button></form>
        <p class="small muted" style="margin-top:14px"><button class="link-btn" data-action="auth-back">Back</button></p>`;
    } else if (auth.tab === "in") {
      body.innerHTML = `<div class="auth-tabs"><button class="on">Sign in</button><button data-action="auth-tab" data-tab="up">Create account</button></div>${err}
        <form data-form="login">${field("Username or email", "identifier", "text", 'autocomplete="username" autofocus')}${field("Password", "password", "password", 'autocomplete="current-password"')}
        <button class="btn primary block" type="submit">Sign in</button></form>`;
    } else {
      body.innerHTML = `<div class="auth-tabs"><button data-action="auth-tab" data-tab="in">Sign in</button><button class="on">Create account</button></div>${err}
        <form data-form="signup">${field("Username", "username", "text", 'autocomplete="username" pattern="[A-Za-z0-9_.]{3,20}" title="3-20 letters, numbers, . or _" autofocus')}
        ${field("Email or phone", "contact", "text", 'autocomplete="email" placeholder="you@example.com or +91..."')}
        ${field("Display name", "display_name", "text", 'maxlength="40" autocomplete="name"')}
        ${field("Password (min 8 characters)", "password", "password", 'minlength="8" maxlength="72" autocomplete="new-password"')}
        <button class="btn primary block" type="submit">Create account</button>
        <p class="muted small center" style="margin:0">We'll send a 6-digit code to verify it's you.</p></form>`;
    }
    if (App.authDecorate && auth.stage === "form") App.authDecorate(body, auth.tab);   // v7 (auth.js): Google button + saved accounts
  }
  App.actions["auth-tab"] = (el) => { auth = { tab: el.dataset.tab, stage: "form", ctx: {}, pw: null }; renderAuth(); };
  App.actions["auth-back"] = () => { auth = { tab: auth.tab, stage: "form", ctx: {}, pw: null }; renderAuth(); };

  const gotoOtp = (res, extra) => { auth.stage = "otp"; auth.ctx = { ...extra, destination: res.destination, expires_in: res.expires_in, dev_otp: res.dev_otp }; renderAuth(); };
  const fail = (e) => renderAuth((App.humanAuthError ? App.humanAuthError(e && e.message) : (e && e.message)) || "Something went wrong — please check your details and try again.");
  // v7: hooks used by auth.js (Google sign-in, onboarding stage, account switcher)
  App.auth = { get state() { return auth; }, setStage(stage, ctx) { auth = { tab: auth.tab, stage, ctx: ctx || {}, pw: null }; renderAuth(); }, render: renderAuth, show };

  App.forms.signup = async (form, data) => {
    auth.pw = data.password;
    try {
      const res = await api.post("/auth/signup", { username: data.username.trim(), contact: data.contact.trim(), display_name: data.display_name.trim(), password: data.password }, { auth: false });
      gotoOtp(res, { identifier: res.username, kind: "signup" });
    } catch (e) { fail(e); }
  };
  App.forms.login = async (form, data) => {
    auth.pw = data.password;
    try {
      const res = await api.post("/auth/login", { identifier: data.identifier.trim(), password: data.password }, { auth: false });
      if (res.step === "totp") { auth.stage = "totp"; auth.ctx = { mfa_token: res.mfa_token }; renderAuth(); }
      else if (res.step === "otp") gotoOtp(res, { mfa_token: res.mfa_token, kind: "login" });
      else gotoOtp(res, { identifier: res.identifier, kind: "signup" });
    } catch (e) { fail(e); }
  };
  App.forms.otp = async (form, data) => {
    const c = auth.ctx;
    try {
      const body = c.mfa_token ? { code: data.code, mfa_token: c.mfa_token } : { code: data.code, identifier: c.identifier };
      await startSession(await api.post("/auth/verify-otp", body, { auth: false }));
    } catch (e) { fail(e); }
  };
  App.forms.totp = async (form, data) => {
    try { await startSession(await api.post("/auth/2fa/verify", { code: data.code, mfa_token: auth.ctx.mfa_token }, { auth: false })); }
    catch (e) { fail(e); }
  };
  App.actions["auth-resend"] = async (el) => {
    await App.busy(el, async () => {
      const c = auth.ctx;
      const res = await api.post("/auth/resend-otp", c.mfa_token ? { mfa_token: c.mfa_token } : { identifier: c.identifier }, { auth: false });
      auth.ctx = { ...c, destination: res.destination || c.destination, expires_in: res.expires_in, dev_otp: res.dev_otp };
      renderAuth(); toast("New code sent");
    });
  };

  // ============================================================ session
  async function startSession(res) {
    auth.pw = null;
    api.setToken(res.token);
    await enterApp(res.user);
  }

  async function enterApp(user, opts) {
    S.user = user;
    try { S.unread = JSON.parse(localStorage.getItem("loka_unread:" + user.id) || "{}"); } catch (e) { S.unread = {}; }
    App.updateBadge();
    if (App.presence) App.presence.start();
    if (App.accounts) App.accounts.sync(user);   // v7: remember this account for the switcher
    // v13: during boot the app renders underneath the splash so it is ready when the splash fades
    if (opts && opts.behindSplash) { $("#setup").hidden = true; $("#auth").hidden = true; $("#app").hidden = false; }
    else show("#app");
    App.applyPin();
    App.setRailAvatar();
    document.body.classList.add("in-app");
    // paint the shell first (instant), then load the data
    if (!location.hash || location.hash === "#") location.hash = "#/home";
    App.route();
    // v11: track realtime health so a dropped channel (sleep/wifi blip) silently catches up on reconnect
    let liveDropped = false;
    api.subscribe(user.id, {
      onMessage: (m) => App.chatRealtime.onMessage(m),
      onMembership: () => App.chatRealtime.onMembership(),
      onReaction: (r) => App.chatRealtime.onReaction(r),
      onMessageEdit: (m) => App.chatRealtime.onEdit && App.chatRealtime.onEdit(m),
      onMessageDelete: (m) => App.chatRealtime.onDelete && App.chatRealtime.onDelete(m),
      onPost: () => { /* keep active home/reels feed stable until user pulls to refresh */ },
      onStatus: (status) => {
        if (status === "SUBSCRIBED") {
          if (liveDropped) { liveDropped = false; if (App.realtimeResync) App.realtimeResync(); }
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") liveDropped = true;
      },
    });
    // prefetch everything during #splash so tab switches never wait on the network
    const followP = api.get("/users/following")
      .then((r) => { S.following = new Set(((r && r.users) || []).map((u) => u.username)); })
      .catch(() => {});
    const homeP = App.loadFeedTab ? App.loadFeedTab("recommended").catch(() => {}) : Promise.resolve();
    if (App.prefetchHome) App.prefetchHome();
    if (App.prefetchReels) App.prefetchReels();
    const discoverP = (App.loadDiscoverChannels
      ? App.loadDiscoverChannels()
      : App.swr("channels:discover", async () => (await api.get("/channels/discover")).channels || [], () => {}, { fresh: App.TTL_15M || Infinity, skipFreshRender: true })
    ).catch(() => {});
    const channelMetaP = (App.channelMeta && App.channelMeta.refresh)
      ? App.channelMeta.refresh().catch(() => {})
      : Promise.resolve();
    const suggP = App.loadSuggestedUsers ? App.loadSuggestedUsers().catch(() => {}) : Promise.resolve();
    const msgSuggP = App.loadMessagesSugg ? App.loadMessagesSugg(false).catch(() => {}) : Promise.resolve();
    const chatsP = App.loadChats().then(() => Promise.allSettled([
      discoverP,
      channelMetaP,
      suggP,
      msgSuggP,
      App.prefetchMessages ? App.prefetchMessages(5) : Promise.resolve(),
    ])).then(() => (App.preloadCosmetics ? App.preloadCosmetics(true) : Promise.resolve())).catch(() => {});
    App.preload = Promise.allSettled([
      chatsP,
      discoverP,
      channelMetaP,
      App.loadStories ? App.loadStories().catch(() => {}) : Promise.resolve(),
      suggP,
      msgSuggP,
      followP,
      homeP,
      App.loadNotes ? App.loadNotes().catch(() => {}) : Promise.resolve(),
    ]);
    App.startNotifPolling();
    requestAnimationFrame(() => { if (App.scheduleDeferredModules) App.scheduleDeferredModules(); });
  }

  /** Tear the signed-in session down (state, caches, realtime, DOM) without touching the saved-accounts list. */
  function resetSession() {
    if (App.presence) App.presence.stop();
    api.unsubscribe();
    api.setToken(null);
    App.stopNotifPolling();
    if (App.lockVault) App.lockVault();
    if (App.resetChat) App.resetChat();
    if (App.closeFloat) App.closeFloat();
    App.closeAllModals(); App.closeDrawers();
    if (App.resetSessionCaches) App.resetSessionCaches();
    Object.assign(S, { user: null, chats: [], unread: {}, cache: {}, following: new Set(), route: null });
    S.postCache.clear();
    $("#view").innerHTML = "";
    document.body.classList.remove("in-app");
    location.hash = "";
  }
  function logout(message) {
    if (App.accounts && S.user) App.accounts.remove(S.user.id);   // v7: logged out (or expired) -> forget its saved token
    resetSession();
    auth = { tab: "in", stage: "form", ctx: {}, pw: null };
    show("#auth");
    renderAuth();
    if (message) toast(message, "err");
  }
  App.actions.logout = async () => {
    if (await App.confirm("Log out?", "You'll need your password and a code to sign back in.", "Log out", true)) { try { localStorage.removeItem("loka_own_msgs:" + App.S.user.id); } catch (e) { /* ignore */ } logout(); }
  };
  App.session = { reset: resetSession, enter: enterApp, start: startSession };   // v7: used by the account switcher
  // v11: a stray 401 can be transient (token refresh / clock skew / a background poll). Verify the session
  // against the server before locking the user out, so an active chat is never randomly dropped.
  api.onUnauthorized(async () => {
    if (!S.user) return;
    if (await api.verifySession()) { api.setToken(api.getToken()); return; }
    logout("Your session expired - please sign in again.");
  });

  // ---------- header / shell wiring ----------
  // v7: YouTube/Instagram style "hide-on-scroll" chrome state (top bar + bottom nav)
  let chromeY = 0, chromeAcc = 0;
  const setChrome = (hidden) => {
    const prev = document.body.classList.contains("chrome-hidden");
    document.body.classList.toggle("chrome-hidden", !!hidden);
    if (prev !== !!hidden) window.dispatchEvent(new CustomEvent("loka-chrome", { detail: { hidden: !!hidden } }));
  };
  const PAGE_TITLE = { home: "Home", reels: "Reels", search: "Search", messages: "Chats", you: "You" };
  App.onRouted = (name) => {
    const pill = $("#msg-pill-wrap");
    if (pill) pill.classList.toggle("gone", name === "messages");
    const tb = $("#tb-page"); if (tb) tb.textContent = PAGE_TITLE[name] || "";   // v8: per-page top bar title
    App.updateBadge();
    chromeY = 0; chromeAcc = 0; setChrome(false);   // reset the scroll chrome on every route change
    App.closeMenus();
  };

  /**
   * Hide the top bar + bottom nav while scrolling down and reveal them on scroll up
   * (Home / Search / Messages / You on mobile). Listeners use capture so the internal
   * scrollers (.chat-scroll, .msgs) drive the same behaviour as the window.
   */
  function initHideOnScroll() {
    const ROUTES = { home: 1, search: 1, messages: 1, you: 1 };
    const isMobile = () => window.matchMedia("(max-width: 767px)").matches;
    const onScroll = (ev) => {
      const t = ev.target;
      if (!isMobile() || !ROUTES[document.body.dataset.route]) { setChrome(false); chromeAcc = 0; return; }
      const scroller = t === document ? document.scrollingElement || document.documentElement : t;
      const y = Math.max(0, scroller.scrollTop || 0);
      if (y < 48) { chromeY = y; chromeAcc = 0; setChrome(false); return; }   // near the top -> always visible
      chromeAcc += y - chromeY;
      chromeY = y;
      if (chromeAcc > 18) { setChrome(true); chromeAcc = 0; }        // scrolling down steadily -> hide
      else if (chromeAcc < -14) { setChrome(false); chromeAcc = 0; } // scrolling up -> reveal
    };
    // v9: at most one measurement per animation frame
    let queued = null;
    document.addEventListener("scroll", (ev) => {
      const first = !queued;
      queued = { target: ev.target };
      if (first) requestAnimationFrame(() => { const q = queued; queued = null; onScroll(q); });
    }, { capture: true, passive: true });
    window.addEventListener("orientationchange", () => { chromeY = 0; chromeAcc = 0; setChrome(false); });
  }

  // ============================================================ boot
  function preloadLoggedOutWarmup() {
    const tasks = [];
    if (App.accounts && App.accounts.preloadAvatars) tasks.push(App.accounts.preloadAvatars());
    if (App.ensureAuroraWallpaperStill) tasks.push(App.ensureAuroraWallpaperStill());
    return Promise.allSettled(tasks);
  }

  async function boot() {
    const splashEl = $("#splash");
    const animOn = shouldPlaySplashVideo();
    if (splashEl) {
      splashEl.hidden = false;
      splashEl.classList.remove("out", "has-lottie", "sp-fallback", "sp-animate");
      splashEl.classList.toggle("sp-static", !animOn);
    }
    revealBehindSplash(null);
    if (!animOn) releaseSplashVideo();
    else {
      const vid = $("#sp-video");
      if (vid) {
        if (!vid.getAttribute("src")) vid.src = "assets/splash-aurora-16x9.mp4";
        const p = vid.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      }
      if (splashEl) {
        void splashEl.offsetWidth;
        splashEl.classList.add("sp-animate");
      }
    }

    // 180ms open Aurora sky -> 720ms smooth fold into Aurora letters -> hold so live sky + bouncing dots land cleanly
    const minSplashDone = new Promise((r) => setTimeout(r, animOn ? 1550 : 420));
    const maxPreloadCap = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);
    let next = "auth", user = null, err = null, oauth = null;

    const missing = [];
    const cfg = window.LOKA_CONFIG || {};
    if (!cfg.SUPABASE_URL) missing.push("SUPABASE_URL");
    if (!cfg.SUPABASE_ANON_KEY) missing.push("SUPABASE_ANON_KEY");
    if (!cfg.API_URL) missing.push("API_URL");
    else if (api.isNative && api.isNative() && !api.apiRoot()) missing.push("MOBILE_API_URL (full https://YOUR-APP.vercel.app/api URL, needed inside the mobile app)");
    if (!window.supabase) missing.push("Supabase SDK failed to load (check your internet connection)");

    // v7: returning from "Continue with Google" (?code=... in the URL)
    if (!missing.length && App.oauthPending && App.oauthPending()) {
      App.oauthBusy = true;   // v18: no service-worker reload while the one-time code is being exchanged
      try { oauth = await App.oauthComplete(); } catch (e) { err = e.message || "Google sign-in failed"; }
    }
    if (missing.length) next = "setup";
    else if (oauth) next = "oauth";
    else if (api.hasToken()) {
      try { user = await api.get("/auth/me"); next = "app"; }
      catch (e) {
        if (e.status === 401) api.setToken(null);
        else err = e.message;
      }
    }

    let entered = false;
    let preloadTask = null;
    if (next === "app") {
      entered = true;
      await enterApp(user, { behindSplash: true }).catch((e) => { entered = false; console.error(e); });
      preloadTask = App.preload || Promise.resolve();
    } else if (next === "oauth" && oauth && oauth.token) {
      entered = true;
      auth.pw = null;
      api.setToken(oauth.token);
      await enterApp(oauth.user, { behindSplash: true }).catch((e) => { entered = false; console.error(e); });
      preloadTask = App.preload || Promise.resolve();
    } else {
      preloadTask = preloadLoggedOutWarmup();
    }

    await Promise.all([
      minSplashDone,
      maxPreloadCap(preloadTask || Promise.resolve(), 2200),
    ]);

    // Prepare destination screen underneath #splash before fading out so there is zero blank flash
    if (next === "setup") {
      $("#setup-missing").innerHTML = missing.map((m) => `<li>${esc(m)}</li>`).join("");
      revealBehindSplash("#setup");
    } else if (next === "app" || (next === "oauth" && oauth && oauth.token)) {
      if (!entered) await enterApp((next === "app" ? user : oauth.user), { behindSplash: true });
      if (err) toast(err, "err");
    } else if (next === "oauth") {
      revealBehindSplash("#auth");
      App.authResume(oauth);
    } else {
      renderAuth(err);
      revealBehindSplash("#auth");
    }

    if (splashEl) {
      splashEl.classList.add("out");
      await new Promise((r) => setTimeout(r, 240));
      releaseSplashVideo();
      splashEl.hidden = true;
    }
    App.oauthBusy = false;
  }

  // PWA: register the service worker (skipped inside the Capacitor app and on non-https/localhost dev)
  function registerSW() {
    try {
      if (!("serviceWorker" in navigator) || (api.isNative && api.isNative())) return;
      if (location.protocol !== "https:" && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") return;
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      // a new service worker (new app version) just took over: reload once so the page runs the fresh JS
      navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !reloaded && !App.oauthBusy) { reloaded = true; location.reload(); } });
      window.addEventListener("load", () => navigator.serviceWorker.register("service-worker.js").catch(() => {}));
    } catch (e) { /* ignore */ }
  }
  registerSW();

  // v7: mobile chrome reacts to scrolling (top bar + bottom nav hide/reveal)
  initHideOnScroll();

  window.addEventListener("DOMContentLoaded", boot);
})();
