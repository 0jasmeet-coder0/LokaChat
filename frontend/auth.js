/* =====================================================================
   LokaChat - auth.js   (v7 Part 1)
   - "Continue with Google" through Supabase OAuth (PKCE) -> POST /auth/google
   - Onboarding stage for new Google users: choose @username + display name
   - Saved accounts on this device + the Instagram-style "@username v" switcher modal
   Plugs into app.js through App.authDecorate / App.authStages / App.authResume /
   App.oauthPending / App.oauthComplete / App.accounts / App.session / App.auth.
   Load order: ... v6.js -> auth.js -> app.js
   ===================================================================== */
(function () {
  "use strict";
  const { S, $, esc, toast } = App;
  const api = window.LokaApi;

  // ============================================================ saved accounts (this device only)
  // Each entry keeps that account's session token, exactly like the single "loka_token" already does,
  // so switching never asks for a password. A token is dropped when you log out of the account or it expires.
  const KEY = "loka_accounts_v1", MAX = 5;
  const read = () => {
    try { const a = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a.filter((x) => x && x.id && x.token) : []; }
    catch (e) { return []; }
  };
  const write = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* storage blocked */ } };
  let returnTo = null;   // "Add account" in progress: id of the account to go back to on Cancel

  const accounts = (App.accounts = {
    max: MAX,
    all: read,
    get: (id) => read().find((a) => a.id === id),
    save(user, token) {
      if (!user || !token) return;
      const entry = { id: user.id, username: user.username, display_name: user.display_name, avatar_url: user.avatar_url || null, token };
      let list = read();
      const i = list.findIndex((a) => a.id === user.id);
      if (i >= 0) list[i] = entry; else list.push(entry);
      while (list.length > MAX) { const j = list.findIndex((a) => a.id !== user.id); list.splice(j, 1); }
      write(list);
    },
    /** Called by app.js whenever an account becomes active. */
    sync(user) {
      accounts.save(user, api.getToken());
      returnTo = null;
      accounts.paint();
      try {
        const pendingLoc = localStorage.getItem("loka_pending_loc");
        if (pendingLoc && user && user.id) {
          localStorage.setItem("loka_user_loc:" + user.id, pendingLoc);
          localStorage.removeItem("loka_pending_loc");
          user.location = pendingLoc;
        }
      } catch (e) { /* ignore */ }
    },
    remove(id) { write(read().filter((a) => a.id !== id)); },
    /** Show "@username v" in the top bar. */
    paint() {
      const btn = $("#acct-trigger"), name = $("#acct-name");
      if (!btn || !name) return;
      btn.hidden = !S.user;
      if (S.user) name.textContent = S.user.username;
    },
    /** Pre-warm saved account avatars while #splash is visible so #auth renders with zero avatar pop-in. */
    preloadAvatars() {
      const list = read();
      return Promise.allSettled(list.filter((a) => a && a.avatar_url).slice(0, MAX).map((a) => new Promise((resolve) => {
        const img = new Image();
        img.onload = img.onerror = () => resolve();
        img.src = a.avatar_url;
        setTimeout(resolve, 700);
      })));
    },
  });

  // ============================================================ Continue with Google
  const PENDING = "loka_oauth_pending";
  const googleOk = () => !!(window.supabase && api.configured() && !api.isNative());   // native (Capacitor) needs a deep link - not in Part 1
  const G_LOGO = '<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

  // A dedicated client: PKCE needs to remember its code verifier across the redirect, which the app's main client
  // (persistSession:false) does not do. It is signed out again as soon as the OAuth token has been exchanged.
  let oauthClient = null;
  function oauth() {
    if (!oauthClient) {
      const c = window.LOKA_CONFIG;
      if (!window.supabase || !c || !c.SUPABASE_URL || !c.SUPABASE_ANON_KEY) {
        throw new Error("Google sign-in is not configured");
      }
      oauthClient = window.supabase.createClient(c.SUPABASE_URL, c.SUPABASE_ANON_KEY, {
        auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "loka-oauth" },
      });
    }
    return oauthClient;
  }
  const setPending = (on) => { try { on ? localStorage.setItem(PENDING, String(Date.now())) : localStorage.removeItem(PENDING); } catch (e) { /* ignore */ } };

  const OAUTH_QUERY_KEYS = ["code", "error", "error_code", "error_description", "state"];
  const OAUTH_DETECT_QUERY = ["code", "error", "error_code", "error_description"];
  const OAUTH_DETECT_HASH = ["access_token", "refresh_token", "error", "error_code", "error_description"];

  /** Capture OAuth callback parameters from the current URL before any router or expiry check mutates them. */
  function captureOAuthFromUrl() {
    let url;
    try { url = new URL(location.href); } catch (e) { return null; }
    const q = url.searchParams;
    const rawHash = url.hash.replace(/^#/, "");
    const hashPart = rawHash.includes("#") ? rawHash.slice(rawHash.lastIndexOf("#") + 1) : rawHash;
    const hashQuery = hashPart.startsWith("/") && hashPart.includes("?")
      ? hashPart.slice(hashPart.indexOf("?") + 1)
      : hashPart.replace(/^\?/, "");
    const h = new URLSearchParams(hashQuery);

    const hasQuery = OAUTH_DETECT_QUERY.some((k) => q.has(k));
    const hasHash = OAUTH_DETECT_HASH.some((k) => h.has(k));
    if (!hasQuery && !hasHash) return null;

    const code = q.get("code") || h.get("code");
    const accessToken = h.get("access_token");
    const refreshToken = h.get("refresh_token");
    const problem = q.get("error_description") || q.get("error") || h.get("error_description") || h.get("error")
      || q.get("error_code") || h.get("error_code");
    return { url, code, accessToken, refreshToken, problem };
  }

  /** Remove one-time OAuth query params and hash tokens from the URL. */
  function stripOAuthFromUrl(cap) {
    const url = new URL(cap.url.href);
    OAUTH_QUERY_KEYS.forEach((k) => url.searchParams.delete(k));
    const clean = url.pathname + url.search + "#/messages";   // tokens/errors are dropped; land in Messages (v25.6)
    try { history.replaceState(null, "", clean); } catch (e) { /* ignore */ }
  }

  function jwtExpMs(token) {
    try {
      const part = String(token || "").split(".")[1];
      if (!part) return 0;
      const b64 = part.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((part.length + 3) % 4);
      const claims = JSON.parse(atob(b64));
      return claims && claims.exp ? Number(claims.exp) * 1000 : 0;
    } catch (e) { return 0; }
  }

  /** Resolve a fresh Supabase access token from the captured callback parameters without extra round-trip failures. */
  async function resolveSupabaseToken(cap) {
    if (cap.problem && !cap.code && !cap.accessToken && !cap.refreshToken) {
      throw new Error(cap.problem.replace(/\+/g, " "));
    }
    if (!googleOk()) {
      throw new Error((cap.problem || "Google sign-in is not available").replace(/\+/g, " "));
    }

    if (cap.accessToken) {
      const expMs = jwtExpMs(cap.accessToken);
      if (!expMs || expMs - Date.now() > -30000) {
        return { accessToken: cap.accessToken, refreshToken: cap.refreshToken || null };
      }
      if (!cap.refreshToken) {
        throw new Error("Google sign-in expired. Please try again.");
      }
    }

    const c = oauth();
    try {
      if (cap.code) {
        const { data, error } = await c.auth.exchangeCodeForSession(cap.code);
        let session = data && data.session;
        if (!session && !error) {
          const s = await c.auth.getSession();
          session = s && s.data && s.data.session;
        }
        if (error || !session || !session.access_token) {
          const why = (error && error.message) || "Google sign-in failed";
          if (/verifier/i.test(why)) {
            throw new Error("Google sign-in must start and finish on the same address. You are now on " + location.origin + ". Add the address you started from to Supabase > Authentication > URL Configuration > Redirect URLs.");
          }
          throw new Error(why);
        }
        return { accessToken: session.access_token, refreshToken: session.refresh_token || null };
      }

      if (cap.refreshToken) {
        const { data, error } = await c.auth.refreshSession({ refresh_token: cap.refreshToken });
        if (error || !data || !data.session || !data.session.access_token) {
          throw new Error((error && error.message) || "Google sign-in expired. Please try again.");
        }
        return { accessToken: data.session.access_token, refreshToken: null };
      }
    } finally {
      try { await c.auth.signOut({ scope: "local" }); } catch (e) { /* the token is only needed once */ }
    }

    throw new Error((cap.problem || "Google sign-in was cancelled").replace(/\+/g, " "));
  }

  /** Exchange/capture Supabase OAuth token, POST to /auth/google, and save the returned LokaChat session token. */
  async function finishOAuth(cap) {
    setPending(false);
    stripOAuthFromUrl(cap);
    const { accessToken, refreshToken } = await resolveSupabaseToken(cap);
    let res;
    try {
      res = await api.post("/auth/google", { access_token: accessToken }, { auth: false });
    } catch (e) {
      if (e && e.status === 401 && refreshToken && googleOk()) {
        const c = oauth();
        try {
          const { data, error } = await c.auth.refreshSession({ refresh_token: refreshToken });
          if (error || !data || !data.session || !data.session.access_token) {
            throw new Error((error && error.message) || e.message || "Google sign-in expired. Please try again.");
          }
          res = await api.post("/auth/google", { access_token: data.session.access_token }, { auth: false });
        } finally {
          try { await c.auth.signOut({ scope: "local" }); } catch (err) { /* ignore */ }
        }
      } else {
        throw e;
      }
    }
    if (res && res.token) {
      api.setToken(res.token);
      if (res.user) accounts.save(res.user, res.token);
    }
    return res;
  }

  // Immediately capture and begin exchanging any OAuth callback on initial boot without looping.
  let bootOAuthPromise = null;
  let bootOAuthPending = false;
  let oauthHandled = false;
  const initialOAuth = captureOAuthFromUrl();
  if (initialOAuth) {
    oauthHandled = true;
    bootOAuthPending = true;
    App.oauthBusy = true;
    setPending(false);
    stripOAuthFromUrl(initialOAuth);
    bootOAuthPromise = finishOAuth(initialOAuth);
    bootOAuthPromise.catch(() => {});
  } else {
    let t = 0;
    try { t = Number(localStorage.getItem(PENDING)) || 0; } catch (e) { /* ignore */ }
    if (t && Date.now() - t > 15 * 60 * 1000) setPending(false);
  }

  App.actions["auth-google"] = (el) => App.busy(el, async () => {
    setPending(true);
    try { await oauth().auth.signOut({ scope: "local" }); } catch (e) { /* clear any stale oauth session */ }
    const { error } = await oauth().auth.signInWithOAuth({
      provider: "google",
      // select_account: lets people pick a different Google account when adding a second LokaChat account
      options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: "select_account" } },
    });
    if (error) { setPending(false); throw error; }
  });

  /** True when this page load is the redirect back from Google (?code / #access_token / #refresh_token / error). */
  App.oauthPending = () => bootOAuthPending || (!oauthHandled && !!captureOAuthFromUrl());

  /** Finish the OAuth redirect and return the /auth/google answer ({token,user} | {step:"totp",mfa_token} | {step:"setup",...}). */
  App.oauthComplete = async () => {
    if (bootOAuthPromise && bootOAuthPending) {
      bootOAuthPending = false;
      return bootOAuthPromise;
    }
    if (!oauthHandled) {
      const liveCap = captureOAuthFromUrl();
      if (liveCap) {
        oauthHandled = true;
        bootOAuthPending = false;
        bootOAuthPromise = finishOAuth(liveCap);
        return bootOAuthPromise;
      }
    }
    throw new Error("Google sign-in was cancelled");
  };

  /** app.js boot: continue the sign-in with the step the API asked for. */
  App.authResume = (res) => {
    if (res.step === "totp") App.auth.setStage("totp", { mfa_token: res.mfa_token });
    else if (res.step === "setup") {
      App.auth.setStage("gsetup", {
        setup_token: res.setup_token, username: res.suggested_username || "", display_name: res.display_name || "",
        avatar_url: res.avatar_url || null, destination: res.destination || "",
      });
    } else App.auth.render("Google sign-in returned an unexpected reply from the server.");
  };

  // ============================================================ smart auth helpers, step progress & validation
  const CHK_MINI = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 8.5 3.5 3.5L13 4.5"/></svg>';
  function detectSmartDefaults() {
    let tz = "UTC";
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (e) { /* ignore */ }
    const lang = (navigator.language || "en-US").toLowerCase();
    let dial = "+1";
    if (/kolkata|calcutta|india/i.test(tz) || lang.includes("-in")) dial = "+91";
    else if (/london|europe\/london/i.test(tz) || lang.includes("-gb")) dial = "+44";
    else if (/tokyo|asia\/tokyo/i.test(tz) || lang.includes("-jp")) dial = "+81";
    else if (/sydney|melbourne|australia/i.test(tz) || lang.includes("-au")) dial = "+61";
    else if (/dubai/i.test(tz)) dial = "+971";
    return { tz, dial };
  }
  const SMART_DEF = detectSmartDefaults();
  const signupDraft = { step: 1, contact: "", password: "", username: "", display_name: "", location: "", timezone: SMART_DEF.tz };

  function humanAuthError(raw) {
    const msg = String(raw || "").trim();
    if (!msg) return "";
    if (/invalid.*cred|wrong password|invalid login/i.test(msg)) return "Incorrect username/email or password. Double-check your spelling or create a new account.";
    if (/username.*taken|already exists|already registered/i.test(msg)) return "That @username or contact is already in use. Try logging in or pick a different @username.";
    if (/otp|code.*invalid|expired.*code/i.test(msg)) return "That 6-digit code didn't match or expired. Tap 'Send a new code' below to get a fresh one.";
    if (/failed to fetch|network|timeout/i.test(msg)) return "Couldn't reach Aurora right now. Check your internet connection and try again.";
    if (/password/i.test(msg) && /short|8/i.test(msg)) return "Your password needs at least 8 characters — add a number and symbol to make it stronger.";
    return msg;
  }
  App.humanAuthError = humanAuthError;

  function authStepBar(step, total, label) {
    const segs = [];
    for (let i = 1; i <= total; i++) {
      segs.push(`<span class="v34-step-seg ${i < step ? "done" : i === step ? "on" : ""}"></span>`);
    }
    return `<div class="v34-steps" role="progressbar" aria-valuenow="${step}" aria-valuemin="1" aria-valuemax="${total}">
      <div class="v34-step-top"><span>Step ${step} of ${total}</span><small>${esc(label || "")}</small></div>
      <div class="v34-step-track ${total === 2 ? "two" : ""}">${segs.join("")}</div>
    </div>`;
  }
  App.authStepBar = authStepBar;

  function openLegalModal(kind) {
    const isTerms = kind === "terms";
    App.modal(`<h3>${isTerms ? "Terms &amp; Conditions" : "Privacy Policy"}</h3>
      <div class="muted small" style="display:grid;gap:10px;line-height:1.5;max-height:55dvh;overflow-y:auto;padding-right:4px">
        ${isTerms
          ? `<p><b>1. Your Aurora Account:</b> Keep your credentials secure. You are responsible for content you post and messages you send.</p>
             <p><b>2. Community Respect:</b> Do not share spam, harassment, impersonation, or unlawful content.</p>
             <p><b>3. Subscriptions &amp; Tokens:</b> Optional Aurora Premium plans and cosmetics remain preview/account-scoped as shown in-app.</p>`
          : `<p><b>1. What We Collect:</b> Your @username, display name, contact (email/phone) for verification, and posts you choose to publish.</p>
             <p><b>2. Private Chats:</b> Direct and group chats are encrypted on your device; channels and public posts are visible to others.</p>
             <p><b>3. Device Controls:</b> Optional location tags and preferences are stored only when you provide them.</p>`}
      </div>
      <div class="modal-actions"><button type="button" class="btn primary" data-action="close-modal">Got it</button></div>`, { cls: "sheet11", noFocus: true });
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-v34-legal]");
    if (b) { e.preventDefault(); openLegalModal(b.dataset.v34Legal); }
  });

  function pwChecks(v) {
    const s = String(v || "");
    return { len: s.length >= 8, num: /\d/.test(s), sym: /[^A-Za-z0-9\s]/.test(s) };
  }
  function validateContact(v) {
    const s = String(v || "").trim();
    if (!s) return { ok: false, msg: "" };
    if (s.includes("@")) {
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)
        ? { ok: true, msg: "Valid email address" }
        : { ok: false, msg: "Enter a complete email like name@example.com" };
    }
    const digits = s.replace(/[\s\-().]/g, "");
    return /^\+?\d{8,15}$/.test(digits)
      ? { ok: true, msg: "Valid phone number" }
      : { ok: false, msg: `Include your country code (e.g. ${SMART_DEF.dial}9876543210) or use an email` };
  }
  function validateUsername(v) {
    const s = String(v || "").trim().replace(/^@/, "");
    if (!s) return { ok: false, msg: "" };
    if (s.length < 3) return { ok: false, msg: `Add ${3 - s.length} more character${3 - s.length === 1 ? "" : "s"} (min 3)` };
    if (!/^[A-Za-z0-9_.]{3,20}$/.test(s)) return { ok: false, msg: "Use only letters, numbers, dots (.) or underscores (_)" };
    return { ok: true, msg: "" };
  }

  // ============================================================ sign-in screen extras
  const HERO_LOGO_SRC = "assets/icon-192.png";
  let authBodyObserved = false;

  function ensureAuthHero() {
    const hero = $("#auth .ig-auth-hero");
    if (!hero) return;
    let img = hero.querySelector("img.ig-auth-logo");
    if (!img) {
      hero.innerHTML = `<img src="${HERO_LOGO_SRC}" alt="Aurora" class="ig-auth-logo" onerror="this.style.display='none'"><div class="wordmark xl"><span class="w-au">Aurora</span></div>`;
      return;
    }
    if (img.getAttribute("src") !== HERO_LOGO_SRC) img.setAttribute("src", HERO_LOGO_SRC);
    if (!img.getAttribute("onerror")) img.setAttribute("onerror", "this.style.display='none'");
  }

  function setAuthFooterSwitch(tab) {
    const sw = $("#auth-switch");
    if (!sw) return;
    if (tab === "in") {
      sw.innerHTML = `Don't have an account? <button class="ig-auth-link" type="button" data-action="auth-tab" data-tab="up">Sign up</button>`;
    } else if (tab === "up") {
      sw.innerHTML = `Already have an account? <button class="ig-auth-link" type="button" data-action="auth-tab" data-tab="in">Log in</button>`;
    } else {
      sw.innerHTML = "";
    }
  }

  function paintAuthForm(body, tab, errHtml) {
    const googleHtml = googleOk()
      ? `<div class="auth-or ig-auth-or"><span>OR</span></div>
        <button class="btn block g-btn ig-auth-gbtn" type="button" data-action="auth-google">${G_LOGO}<span>Continue with Google</span></button>`
      : "";
    const saved = accounts.all();
    const savedHtml = (tab === "in" && saved.length)
      ? `<div class="auth-saved ig-auth-saved"><ul class="sw-list ig-sw-list">${saved.map((a) => `<li>
          <button class="sw-row ig-sw-row" type="button" data-action="acct-switch" data-id="${esc(a.id)}">${App.avatar(a, "s")}
          <span class="sw-names ig-sw-names"><b>@${esc(a.username)}</b></span><span class="sw-go ig-sw-go">Continue</span></button></li>`).join("")}</ul></div>`
      : "";
    const cancelHtml = (returnTo && accounts.get(returnTo))
      ? `<p class="small muted center ig-auth-cancel"><button class="link-btn" type="button" data-action="acct-cancel-add">Cancel - go back to my account</button></p>`
      : "";

    if (tab === "up") {
      const step = signupDraft.step === 2 ? 2 : 1;
      if (step === 1) {
        const pc = pwChecks(signupDraft.password);
        body.innerHTML = `${authStepBar(1, 3, "Account credentials")}${errHtml}
          <form data-form="signup-step1" class="ig-auth-form" novalidate>
            <div class="v34-fwrap">
              <label class="v34-flbl"><span>Email or mobile</span><button type="button" class="link-btn small" data-v34-dial-fill>${esc(SMART_DEF.dial)} quick fill</button></label>
              <input class="ig-auth-input" name="contact" type="text" placeholder="you@example.com or ${esc(SMART_DEF.dial)}9876543210" autocomplete="email" value="${esc(signupDraft.contact)}" required>
              <span class="v34-field-hint">We'll send a 6-digit verification code here</span>
              <span class="v34-field-msg" data-v34-msg="contact"></span>
            </div>
            <div class="v34-fwrap">
              <label class="v34-flbl"><span>Password</span></label>
              <input class="ig-auth-input" name="password" type="password" placeholder="Create a strong password" minlength="8" maxlength="72" autocomplete="new-password" value="${esc(signupDraft.password)}" required>
              <div class="v34-pw-rules" data-v34-pwrules>
                <span class="v34-pw-rule ${pc.len ? "ok" : ""}" data-rule="len"><i>${CHK_MINI}</i>8+ chars</span>
                <span class="v34-pw-rule ${pc.num ? "ok" : ""}" data-rule="num"><i>${CHK_MINI}</i>1 number</span>
                <span class="v34-pw-rule ${pc.sym ? "ok" : ""}" data-rule="sym"><i>${CHK_MINI}</i>1 symbol</span>
              </div>
              <span class="v34-field-msg" data-v34-msg="password"></span>
            </div>
            <button class="btn primary block ig-auth-cta" type="submit">Continue to profile</button>
            <p class="v34-legal">By continuing, you agree to Aurora's <button type="button" data-v34-legal="terms">Terms &amp; Conditions</button> and <button type="button" data-v34-legal="privacy">Privacy Policy</button>.</p>
          </form>${googleHtml}${cancelHtml}`;
        wireStep1(body);
      } else {
        body.innerHTML = `${authStepBar(2, 3, "Your Aurora profile")}${errHtml}
          <form data-form="signup" class="ig-auth-form" novalidate>
            <input type="hidden" name="contact" value="${esc(signupDraft.contact)}">
            <input type="hidden" name="password" value="${esc(signupDraft.password)}">
            <div class="v34-fwrap">
              <label class="v34-flbl"><span>Username</span></label>
              <div class="at-input ig-auth-at"><span>@</span>
                <input id="su-username" name="username" type="text" placeholder="your_handle" autocomplete="username" minlength="3" maxlength="20" pattern="[A-Za-z0-9_.]{3,20}" value="${esc(signupDraft.username)}" autocapitalize="none" spellcheck="false" autofocus required>
              </div>
              <span class="v34-field-hint">Letters, numbers, dots, underscores · 3–20 chars</span>
              <span class="v34-field-msg" data-v34-msg="username"></span>
            </div>
            <div class="v34-fwrap">
              <label class="v34-flbl"><span>Display name</span></label>
              <input class="ig-auth-input" name="display_name" type="text" placeholder="Alex Rivera" maxlength="40" autocomplete="name" value="${esc(signupDraft.display_name)}" required>
              <span class="v34-field-hint">1–40 chars · how friends see you across chats &amp; reels</span>
              <span class="v34-field-msg" data-v34-msg="display_name"></span>
            </div>
            <div class="v34-fwrap">
              <label class="v34-flbl"><span>Location</span><span class="v34-opt-lbl">(Optional)</span></label>
              <input class="ig-auth-input" name="location" type="text" placeholder="City or region (e.g. Mumbai, India)" maxlength="80" autocomplete="off" value="${esc(signupDraft.location)}">
              <span class="v34-field-hint">Start typing for live city suggestions</span>
            </div>
            <div class="v34-tz-row">
              <span>Timezone <span class="v34-opt-lbl">(Optional · auto-detected)</span></span>
              <b>${esc(signupDraft.timezone || SMART_DEF.tz)}</b>
            </div>
            <div class="v34-auth-actions">
              <button type="button" class="v34-auth-back" data-v34-su-back>Back</button>
              <button class="btn primary block ig-auth-cta" type="submit" style="margin-top:0;flex:1">Create account</button>
            </div>
            <p class="v34-legal">By creating an account, you agree to Aurora's <button type="button" data-v34-legal="terms">Terms &amp; Conditions</button> and <button type="button" data-v34-legal="privacy">Privacy Policy</button>.</p>
          </form>${cancelHtml}`;
        wireStep2(body);
      }
    } else {
      signupDraft.step = 1;
      body.innerHTML = `${errHtml}
        <form data-form="login" class="ig-auth-form" novalidate>
          <div class="v34-fwrap">
            <input class="ig-auth-input" name="identifier" type="text" placeholder="Username, email or mobile" autocomplete="username" required>
            <span class="v34-field-hint">Enter your @handle, email, or phone with country code</span>
            <span class="v34-field-msg" data-v34-msg="identifier"></span>
          </div>
          <div class="v34-fwrap">
            <input class="ig-auth-input" name="password" type="password" placeholder="Password" autocomplete="current-password" required>
            <span class="v34-field-msg" data-v34-msg="login_pw"></span>
          </div>
          <button class="btn primary block ig-auth-cta" type="submit">Log in</button>
        </form>${googleHtml}${savedHtml}${cancelHtml}`;
      wireLoginHints(body);
    }
    setAuthFooterSwitch(tab);
  }

  function setInlineState(inp, msgEl, res) {
    if (!inp || !msgEl) return;
    inp.classList.toggle("v34-in-ok", !!res.ok);
    inp.classList.toggle("v34-in-err", !res.ok && !!res.msg);
    msgEl.textContent = res.msg || "";
    msgEl.className = "v34-field-msg " + (res.ok ? "ok" : res.msg ? "err" : "");
  }

  function wireLoginHints(body) {
    const idInp = body.querySelector('input[name="identifier"]');
    const pwInp = body.querySelector('input[name="password"]');
    const idMsg = body.querySelector('[data-v34-msg="identifier"]');
    const pwMsg = body.querySelector('[data-v34-msg="login_pw"]');
    if (idInp && idMsg) {
      idInp.addEventListener("blur", () => {
        if (!idInp.value.trim()) setInlineState(idInp, idMsg, { ok: false, msg: "Enter your username, email, or phone number to log in." });
        else setInlineState(idInp, idMsg, { ok: true, msg: "" });
      });
      idInp.addEventListener("input", () => { if (idInp.value.trim()) setInlineState(idInp, idMsg, { ok: false, msg: "" }); });
    }
    if (pwInp && pwMsg) {
      pwInp.addEventListener("input", () => { if (pwInp.value) setInlineState(pwInp, pwMsg, { ok: false, msg: "" }); });
    }
  }

  function wireStep1(body) {
    const form = body.querySelector('form[data-form="signup-step1"]');
    if (!form) return;
    const cInp = form.querySelector('input[name="contact"]');
    const pInp = form.querySelector('input[name="password"]');
    const cMsg = form.querySelector('[data-v34-msg="contact"]');
    const pMsg = form.querySelector('[data-v34-msg="password"]');
    const dialBtn = form.querySelector("[data-v34-dial-fill]");
    if (dialBtn && cInp) {
      dialBtn.addEventListener("click", () => {
        if (!cInp.value.startsWith("+")) cInp.value = SMART_DEF.dial + cInp.value.replace(/^0+/, "");
        cInp.focus();
        cInp.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    const updatePwRules = (val) => {
      const pc = pwChecks(val);
      const box = form.querySelector("[data-v34-pwrules]");
      if (!box) return pc;
      [["len", pc.len], ["num", pc.num], ["sym", pc.sym]].forEach(([k, on]) => {
        const el = box.querySelector(`[data-rule="${k}"]`);
        if (el) el.classList.toggle("ok", on);
      });
      return pc;
    };
    if (cInp) {
      cInp.addEventListener("input", () => {
        signupDraft.contact = cInp.value;
        if (!cInp.value.trim()) { setInlineState(cInp, cMsg, { ok: false, msg: "" }); return; }
        setInlineState(cInp, cMsg, validateContact(cInp.value));
      });
    }
    if (pInp) {
      pInp.addEventListener("input", () => {
        signupDraft.password = pInp.value;
        const pc = updatePwRules(pInp.value);
        if (!pInp.value) { setInlineState(pInp, pMsg, { ok: false, msg: "" }); return; }
        if (!pc.len) setInlineState(pInp, pMsg, { ok: false, msg: `Add ${8 - pInp.value.length} more character${8 - pInp.value.length === 1 ? "" : "s"} (minimum 8)` });
        else if (!pc.num || !pc.sym) setInlineState(pInp, pMsg, { ok: false, msg: `Add ${!pc.num ? "a number" : ""}${!pc.num && !pc.sym ? " and " : ""}${!pc.sym ? "a symbol (like ! or @)" : ""} for a stronger password` });
        else setInlineState(pInp, pMsg, { ok: true, msg: "Strong password" });
      });
    }
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const cv = validateContact(cInp ? cInp.value : "");
      if (!cv.ok) {
        setInlineState(cInp, cMsg, { ok: false, msg: cv.msg || "Enter your email or mobile number (with country code) to continue." });
        if (cInp) cInp.focus();
        return;
      }
      const pw = pInp ? pInp.value : "";
      const pc = pwChecks(pw);
      if (!pc.len) {
        setInlineState(pInp, pMsg, { ok: false, msg: "Password must be at least 8 characters — add a few more characters." });
        if (pInp) pInp.focus();
        return;
      }
      signupDraft.contact = cInp.value.trim();
      signupDraft.password = pw;
      signupDraft.step = 2;
      paintAuthForm(body, "up", "");
    });
  }

  function wireStep2(body) {
    const form = body.querySelector('form[data-form="signup"]');
    if (!form) return;
    const uInp = form.querySelector("#su-username");
    const dInp = form.querySelector('input[name="display_name"]');
    const lInp = form.querySelector('input[name="location"]');
    const uMsg = form.querySelector('[data-v34-msg="username"]');
    const dMsg = form.querySelector('[data-v34-msg="display_name"]');
    const backBtn = form.querySelector("[data-v34-su-back]");
    if (lInp && App.wireLocationInput) App.wireLocationInput(lInp);

    const checkAvail = App.debounce(async (val) => {
      if (!uInp || !uMsg || val.length < 3) return;
      try {
        const r = await api.get("/auth/username-available?username=" + encodeURIComponent(val));
        if (uInp.value !== val) return;
        setInlineState(uInp, uMsg, { ok: !!r.available, msg: r.available ? "@" + r.username + " is available" : (r.reason || "That @username is taken — try adding numbers or _") });
      } catch (e) { /* offline */ }
    }, 320);

    if (uInp) {
      uInp.addEventListener("input", () => {
        const clean = uInp.value.toLowerCase().replace(/^@/, "").replace(/[^a-z0-9_.]/g, "");
        if (clean !== uInp.value) uInp.value = clean;
        signupDraft.username = uInp.value;
        const vr = validateUsername(uInp.value);
        setInlineState(uInp, uMsg, vr);
        if (vr.ok) checkAvail(uInp.value);
      });
    }
    if (dInp) {
      dInp.addEventListener("input", () => {
        signupDraft.display_name = dInp.value;
        if (!dInp.value.trim()) setInlineState(dInp, dMsg, { ok: false, msg: "Enter your display name so friends can recognize you." });
        else setInlineState(dInp, dMsg, { ok: true, msg: "" });
      });
    }
    if (lInp) {
      lInp.addEventListener("input", () => { signupDraft.location = lInp.value; });
    }
    if (backBtn) {
      backBtn.addEventListener("click", () => { signupDraft.step = 1; paintAuthForm(body, "up", ""); });
    }
    form.addEventListener("submit", (e) => {
      const vr = validateUsername(uInp ? uInp.value : "");
      if (!vr.ok) {
        e.preventDefault(); e.stopImmediatePropagation();
        setInlineState(uInp, uMsg, { ok: false, msg: vr.msg || "Choose a 3–20 character @username using letters, numbers, . or _." });
        if (uInp) uInp.focus();
        return;
      }
      if (!dInp || !dInp.value.trim()) {
        e.preventDefault(); e.stopImmediatePropagation();
        setInlineState(dInp, dMsg, { ok: false, msg: "Enter a display name before creating your account." });
        if (dInp) dInp.focus();
        return;
      }
      if (lInp && lInp.value.trim()) {
        try { localStorage.setItem("loka_pending_loc", lInp.value.trim()); } catch (er) { /* ignore */ }
      }
    }, true);
  }

  /** Redesign Sign in / Create account forms into sleek Instagram-style OLED screen + Google + Saved Accounts. */
  App.authDecorate = (body, tab) => {
    ensureAuthHero();
    if (!authBodyObserved) {
      authBodyObserved = true;
      const syncFooter = () => {
        if (!body.querySelector('form[data-form="login"], form[data-form="signup"], form[data-form="signup-step1"]')) setAuthFooterSwitch(null);
      };
      if (window.LokaBus) window.LokaBus.onDomChange(syncFooter, { pauseOnBusy: true });
      else window.addEventListener("hashchange", syncFooter);
    }

    const errEl = body.querySelector(".notice.err");
    const errHtml = errEl ? errEl.outerHTML : "";
    paintAuthForm(body, tab, errHtml);
  };

  // ---------- onboarding stage for brand-new Google users ----------
  App.authStages = {
    gsetup: (a, err) => {
      ensureAuthHero();
      setAuthFooterSwitch(null);
      const c = a.ctx;
      const html = `${authStepBar(2, 2, "Finish your profile")}
        <h2 class="ig-stage-title">Finish your profile</h2>
        <p class="muted small">Signed in with Google as <b>${esc(c.destination)}</b>. Choose how people will find you on Aurora.</p>
        <div class="gs-av">${App.avatar({ avatar_url: c.avatar_url, display_name: c.display_name, username: c.username }, "m")}</div>${err}
        <form data-form="gsetup" class="ig-auth-form">
          <div class="v34-fwrap"><label class="v34-flbl"><span>Display name</span></label><input class="ig-auth-input" name="display_name" type="text" maxlength="40" value="${esc(c.display_name)}" autocomplete="name" required><span class="v34-field-hint">1–40 chars · shown on your profile</span></div>
          <div class="v34-fwrap"><label class="v34-flbl"><span>Username</span></label><div class="at-input ig-auth-at"><span>@</span>
            <input id="gs-username" name="username" type="text" value="${esc(c.username)}" minlength="3" maxlength="20" pattern="[a-z0-9_.]{3,20}" title="3-20 letters, numbers, . or _" autocapitalize="none" autocomplete="off" spellcheck="false" required></div>
            <span class="v34-field-hint">Letters, numbers, dots, underscores · 3–20 chars</span>
            <small class="gs-hint" id="gs-hint"></small></div>
          <div class="v34-fwrap"><label class="v34-flbl"><span>Location</span><span class="v34-opt-lbl">(Optional)</span></label><input id="gs-location" class="ig-auth-input" name="location" type="text" maxlength="80" placeholder="City or region (e.g. Mumbai, India)" autocomplete="off"><span class="v34-field-hint">Start typing for live city suggestions</span></div>
          <button class="btn primary block ig-auth-cta" type="submit">Continue</button></form>
        <p class="small muted ig-auth-cancel"><button class="link-btn" type="button" data-action="auth-back">Cancel</button></p>`;
      setTimeout(() => { const li = $("#gs-location"); if (li && App.wireLocationInput) App.wireLocationInput(li); }, 0);
      return html;
    },
  };
  App.forms.gsetup = async (form, data) => {
    const c = App.auth.state.ctx;
    c.username = data.username.trim(); c.display_name = data.display_name.trim();   // survive an error re-render
    if (data.location && data.location.trim()) {
      try { localStorage.setItem("loka_pending_loc", data.location.trim()); } catch (e) { /* ignore */ }
    }
    try {
      await App.session.start(await api.post("/auth/google/complete", { setup_token: c.setup_token, username: c.username, display_name: c.display_name }, { auth: false }));
    } catch (e) { App.auth.render(humanAuthError(e.message) || "Something went wrong — check your @username and try again."); }
  };

  // live @username rules + availability
  const checkName = App.debounce(async (input) => {
    const hint = $("#gs-hint");
    if (!hint) return;
    const v = input.value;
    if (v.length < 3) { hint.textContent = ""; hint.className = "gs-hint"; return; }
    try {
      const r = await api.get("/auth/username-available?username=" + encodeURIComponent(v));
      if (input.value !== v) return;                                   // typed on since
      hint.textContent = r.available ? "@" + r.username + " is available" : r.reason;
      hint.className = "gs-hint " + (r.available ? "ok" : "bad");
    } catch (e) { hint.textContent = ""; hint.className = "gs-hint"; }
  }, 350);
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (!t || t.id !== "gs-username") return;
    const clean = t.value.toLowerCase().replace(/^@/, "").replace(/[^a-z0-9_.]/g, "");
    if (clean !== t.value) t.value = clean;
    checkName(t);
  });

  // ============================================================ multi-account switcher (@username v)
  function openSwitcher() {
    if (!S.user) return;
    accounts.save(S.user, api.getToken());                              // refresh name/avatar of the active account
    const list = accounts.all();
    const rowsHtml = list.map((a) => {
      const on = a.id === S.user.id;
      return `<li class="sw-item"><button class="sw-row ${on ? "on" : ""}" type="button" data-action="acct-switch" data-id="${esc(a.id)}">${App.avatar(a, "m")}
        <span class="sw-names"><b>@${esc(a.username)}</b><small>${esc(a.display_name)}</small></span>${on ? `<span class="sw-check">${App.icon("check")}</span>` : ""}</button>
        ${on ? "" : `<button class="icon-btn sw-x" type="button" data-action="acct-remove" data-id="${esc(a.id)}" aria-label="Remove @${esc(a.username)} from this device">${App.icon("close")}</button>`}</li>`;
    }).join("");
    App.modal(`<h3 class="sw-title">Switch account</h3><ul class="sw-list">${rowsHtml}</ul>
      <button class="sw-add" type="button" data-action="acct-add"><span class="sw-plus">${App.icon("add")}</span>Add account</button>
      <p class="muted small sw-note">Up to ${MAX} accounts on this device. Log out of an account to forget it.</p>`, { cls: "switcher", noFocus: true });
  }
  App.actions["open-switcher"] = () => { App.closeMenus(); openSwitcher(); };

  /** Verify the saved token first (no side effects), then tear the old session down and enter the new one. */
  async function switchTo(id) {
    const a = accounts.get(id);
    if (!a) throw new Error("That account is no longer saved");
    let res;
    try { res = await fetch(api.apiRoot().replace(/\/+$/, "") + "/auth/me", { headers: { Authorization: "Bearer " + a.token } }); }
    catch (e) { throw new Error("Can't reach the server. Check your connection and try again."); }
    if (res.status === 401) { accounts.remove(id); throw new Error("Session expired for @" + a.username + ". Add the account again to sign in."); }
    if (!res.ok) throw new Error("Couldn't switch account (" + res.status + ")");
    const user = await res.json();
    App.closeAllModals();
    if (S.user) App.session.reset();
    api.setToken(a.token);
    await App.session.enter(user);
  }
  async function switchAction(id, btn) {
    if (S.user && S.user.id === id) { App.closeAllModals(); return; }
    if (btn) btn.disabled = true;
    try { await switchTo(id); }
    catch (e) {
      App.fail(e); if (btn) btn.disabled = false;
      if (App.topModal()) { App.closeAllModals(); openSwitcher(); } else if (!S.user) App.auth.render();   // list may have lost an expired account
    }
  }
  App.actions["acct-switch"] = (el) => switchAction(el.dataset.id, el);
  App.actions["acct-remove"] = (el) => {
    const a = accounts.get(el.dataset.id);
    if (!a) return;
    const prev = read();
    accounts.remove(a.id);
    App.closeAllModals(); openSwitcher();
    if (App.toastUndo) {
      App.toastUndo(`Removed @${a.username} from this device`, () => { write(prev); App.closeAllModals(); openSwitcher(); });
    }
  };
  App.actions["acct-add"] = () => {
    if (accounts.all().length >= MAX) { toast("You can add up to " + MAX + " accounts on this device", "err"); return; }
    const current = S.user && S.user.id;
    App.closeAllModals();
    App.session.reset();                                               // keeps every saved token
    returnTo = current;
    App.auth.show("#auth");
    App.auth.setStage("form", {});
  };
  App.actions["acct-cancel-add"] = (el) => {
    const id = returnTo;
    returnTo = null;
    if (id) switchAction(id, el);
  };
})();
