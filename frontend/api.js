/* =====================================================================
   LokaChat - api.js
   - fetch wrapper for the FastAPI backend (API_URL from config.js)
   - Supabase JS client (Storage uploads + Realtime) authenticated with the
     session JWT minted by the backend, so Row Level Security applies.
   ===================================================================== */
(function () {
  "use strict";
  const cfg = window.LOKA_CONFIG || {};
  const TOKEN_KEY = "loka_token";
  const BUCKET = "media";
  let token = null;
  try { token = localStorage.getItem(TOKEN_KEY); } catch (e) { /* storage blocked */ }
  let sb = null;
  let channel = null;
  let onUnauthorized = () => {};

  const configured = () => !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && apiRoot() && window.supabase);
  // Inside a Capacitor app the page origin is https://localhost, so a relative "/api" would hit
  // the app itself. There we use the absolute MOBILE_API_URL (your live Vercel URL + "/api").
  const isNative = () => { try { return !!(window.Capacitor && (window.Capacitor.isNativePlatform ? window.Capacitor.isNativePlatform() : window.Capacitor.getPlatform && window.Capacitor.getPlatform() !== "web")); } catch (e) { return false; } };
  const apiRoot = () => (isNative() && !/^https?:\/\//i.test(cfg.API_URL || "") ? (cfg.MOBILE_API_URL || "") : (cfg.API_URL || ""));
  const base = () => apiRoot().replace(/\/+$/, "");

  const DEFAULT_TIMEOUT_MS = 8000;
  const UPLOAD_TIMEOUT_MS = 25000;

  class ApiError extends Error {
    constructor(message, status, opts) {
      super(message);
      this.status = status;
      this.isTimeout = !!(opts && opts.timeout);
    }
  }

  function errMessage(data, status) {
    const d = data && data.detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d) && d.length) {
      const e = d[0];
      const field = (e.loc || []).slice(1).join(".");
      const msg = String(e.msg || "Invalid value").replace(/^Value error, /, "");
      return field && !/^(body|query)$/.test(field) ? `${field}: ${msg}` : msg;
    }
    return status === 429 ? "Too many attempts. Please wait a moment." : `Request failed (${status})`;
  }

  async function request(method, path, body, { auth = true, silent = false, timeoutMs, signal } = {}) {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (auth && token) headers.Authorization = "Bearer " + token;
    const ms = typeof timeoutMs === "number"
      ? timeoutMs
      : (path && path.indexOf("/media/") !== -1 ? UPLOAD_TIMEOUT_MS : DEFAULT_TIMEOUT_MS);
    const ac = new AbortController();
    let timedOut = false;
    const onExtAbort = () => { try { ac.abort(signal.reason); } catch (e) { ac.abort(); } };
    if (signal) {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      signal.addEventListener("abort", onExtAbort, { once: true });
    }
    const timer = ms > 0 ? setTimeout(() => { timedOut = true; ac.abort(); }, ms) : 0;
    let res;
    try {
      res = await fetch(base() + path, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ac.signal,
      });
    } catch (e) {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onExtAbort);
      if (e && e.name === "AbortError") {
        if (timedOut) throw new ApiError("Request timed out — tap Retry to try again.", 408, { timeout: true });
        throw e;
      }
      throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
    }
    if (timer) clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onExtAbort);
    let data = null;
    try { data = await res.json(); } catch (e) { /* empty body */ }
    if (!res.ok) {
      // wrong password on the 2FA-disable screen is not a dead session; `silent` requests (session probes) never trigger logout
      if (res.status === 401 && auth && token && !silent && path !== "/auth/2fa/disable") onUnauthorized();
      throw new ApiError(errMessage(data, res.status), res.status);
    }
    return data;
  }

  /** v11: is the stored session still valid? Only a real 401 counts as dead - a network/server hiccup keeps the user signed in. */
  async function verifySession() {
    if (!token) return false;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), DEFAULT_TIMEOUT_MS);
    try {
      const res = await fetch(base() + "/auth/me", {
        headers: { Authorization: "Bearer " + token },
        signal: ac.signal,
      });
      return res.status !== 401;
    } catch (e) { return true; }
    finally { clearTimeout(timer); }
  }

  // ---------- supabase client ----------
  function buildClient() {
    if (!configured()) return null;
    if (channel && sb) { try { sb.removeChannel(channel); } catch (e) { /* ignore */ } channel = null; }
    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: token ? { Authorization: "Bearer " + token } : {} },
      realtime: { params: { eventsPerSecond: 10 } },
    });
    if (token) sb.realtime.setAuth(token);
    return sb;
  }

  function setToken(t) {
    token = t || null;
    try { token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ }
    buildClient();
    // v11: rebuilding the client drops the live channel - re-subscribe so delivery survives a token refresh
    if (subUserId && sb) { resubTries = 0; if (resubTimer) { clearTimeout(resubTimer); resubTimer = null; } subscribe(subUserId, subHandlers); }
  }

  /** Direct message insert (RLS + trigger in migrations/v12.sql). Resolves to the stored row, or null when the
   *  caller should use POST /chats/send instead - only for errors where nothing was written. */
  let noDirectInsert = false;
  async function insertMessage(row) {
    if (!sb || noDirectInsert) return null;
    const { data, error } = await sb.from("messages").insert(row).select().single();
    if (!error) return data;
    const code = error.code || "", msg = error.message || "";
    if (code === "42501") { noDirectInsert = true; return null; }   // v12.sql not run yet
    if (code === "PGRST301") return null;                             // expired token: the API call signs out
    if (code === "23505") {                                           // a retry of a message that did arrive
      const found = await sb.from("messages").select().eq("id", row.id).single();
      if (found.data) return found.data;
    }
    if (code === "P0001") throw new ApiError(msg, /^(stale_epoch|rotation_required)/.test(msg) ? 409 : /^rate_limited/.test(msg) ? 429 : 403);
    throw new ApiError(msg || "Couldn't send the message", 0);
  }

  async function upload(path, file, contentType) {
    if (!sb) throw new ApiError("Storage is not configured", 0);
    let timer = 0;
    const uploadPromise = sb.storage.from(BUCKET).upload(path, file, {
      contentType: contentType || file.type || "application/octet-stream", upsert: false, cacheControl: "3600",
    });
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new ApiError("Upload timed out — check your connection and try again.", 408, { timeout: true })), UPLOAD_TIMEOUT_MS);
    });
    try {
      const { error } = await Promise.race([uploadPromise, timeoutPromise]);
      if (error) throw new ApiError(error.message || "Upload failed", 0);
      return path;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  async function removeFiles(paths) {
    const list = paths.filter(Boolean);
    if (sb && list.length) { try { await sb.storage.from(BUCKET).remove(list); } catch (e) { /* best effort */ } }
  }
  const publicUrl = (path) => (sb && path ? sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : "");

  /** Realtime: new messages, new memberships (someone started a chat with you), new posts.
   *  v11: stays subscribed with auto-reconnect (exponential backoff + re-auth) so live inserts/edits
   *  always land without a manual refresh. */
  let subUserId = null, subHandlers = null, resubTimer = null, resubTries = 0;

  function scheduleResub() {
    if (resubTimer || !subUserId) return;
    const delay = Math.min(1000 * Math.pow(2, resubTries), 15000);
    resubTries++;
    resubTimer = setTimeout(() => {
      resubTimer = null;
      if (!sb || !subUserId) return;
      if (token) { try { sb.realtime.setAuth(token); } catch (e) { /* ignore */ } }
      subscribe(subUserId, subHandlers);
    }, delay);
  }

  function subscribe(userId, handlers) {
    if (!sb) return;
    subUserId = userId; subHandlers = handlers || {};
    if (resubTimer) { clearTimeout(resubTimer); resubTimer = null; }
    if (channel) { try { sb.removeChannel(channel); } catch (e) { /* ignore */ } channel = null; }
    channel = sb.channel("loka-live-" + userId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) => subHandlers.onMessage && subHandlers.onMessage(p.new))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, (p) => subHandlers.onMessageEdit && subHandlers.onMessageEdit(p.new))
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages" }, (p) => subHandlers.onMessageDelete && subHandlers.onMessageDelete(p.old))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "conversation_members", filter: "user_id=eq." + userId },
        (p) => subHandlers.onMembership && subHandlers.onMembership(p.new))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "posts" }, (p) => subHandlers.onPost && subHandlers.onPost(p.new))
      .on("postgres_changes", { event: "*", schema: "public", table: "message_reactions" }, (p) => subHandlers.onReaction && subHandlers.onReaction(p.new || p.old))
      .subscribe((status) => {
        if (status === "SUBSCRIBED") resubTries = 0;
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") scheduleResub();
        subHandlers.onStatus && subHandlers.onStatus(status);
      });
  }
  function unsubscribe() {
    subUserId = null; subHandlers = null;
    if (resubTimer) { clearTimeout(resubTimer); resubTimer = null; }
    if (sb && channel) { try { sb.removeChannel(channel); } catch (e) { /* ignore */ } }
    channel = null;
  }
  // v11: coming back online should restore live delivery immediately, not after the backoff
  try { window.addEventListener("online", () => { if (subUserId && sb) { resubTries = 0; if (resubTimer) { clearTimeout(resubTimer); resubTimer = null; } sb.realtime.setAuth(token); subscribe(subUserId, subHandlers); } }); } catch (e) { /* ignore */ }

  /** v9: ephemeral Realtime broadcast room (typing indicator). Returns { send, close } or null. */
  function room(name, onData) {
    if (!sb) return null;
    const client = sb;
    try {
      const ch = client.channel(name, { config: { broadcast: { self: false } } });
      ch.on("broadcast", { event: "typing" }, (m) => onData(m.payload || {})).subscribe();
      return {
        send: (payload) => { try { ch.send({ type: "broadcast", event: "typing", payload }); } catch (e) { /* ignore */ } },
        close: () => { try { client.removeChannel(ch); } catch (e) { /* ignore */ } },
      };
    } catch (e) { return null; }
  }

  buildClient();

  // v38.0: Ring-buffered client error capture + batched beacon flush
  const ERROR_BUF = [];
  const MAX_ERROR_BUF = 20;
  const SEEN_ERRORS = new Map();
  let errorFlushTimer = 0;

  function captureClientError(entry) {
    try {
      const msg = String(entry && entry.message || "Unknown error").slice(0, 400);
      if (!msg || msg.indexOf("/client-errors") !== -1 || msg === "AbortError" || msg.indexOf("The user aborted a request") !== -1) return;
      const key = msg + "|" + (entry.source || "") + "|" + (entry.line || 0);
      const now = Date.now();
      const prev = SEEN_ERRORS.get(key) || 0;
      if (now - prev < 30000) return;
      SEEN_ERRORS.set(key, now);
      if (SEEN_ERRORS.size > 60) SEEN_ERRORS.clear();
      ERROR_BUF.push({
        kind: entry.kind || "error",
        message: msg,
        source: String(entry.source || "").slice(0, 180),
        line: Number(entry.line || 0),
        col: Number(entry.col || 0),
        stack: String(entry.stack || "").slice(0, 600),
        route: String(location.hash || "#/").slice(0, 120),
        ts: now,
      });
      if (ERROR_BUF.length > MAX_ERROR_BUF) ERROR_BUF.shift();
      try { sessionStorage.setItem("loka_client_errors_v1", JSON.stringify(ERROR_BUF.slice(-10))); } catch (_) {}
      if (!errorFlushTimer) {
        errorFlushTimer = setTimeout(() => { errorFlushTimer = 0; flushClientErrors(); }, 4000);
      }
    } catch (_) {}
  }

  function flushClientErrors() {
    if (!ERROR_BUF.length) return;
    const batch = ERROR_BUF.splice(0, ERROR_BUF.length);
    try {
      const url = base() + "/client-errors";
      const payload = JSON.stringify({ errors: batch, ts: Date.now() });
      if (typeof navigator !== "undefined" && navigator.sendBeacon) {
        const blob = new Blob([payload], { type: "application/json" });
        navigator.sendBeacon(url, blob);
      }
    } catch (_) {}
  }

  if (typeof window !== "undefined") {
    window.addEventListener("error", (ev) => {
      const err = ev && ev.error;
      captureClientError({
        kind: "error",
        message: (err && err.message) || (ev && ev.message) || "Script error",
        source: (ev && ev.filename) || "",
        line: (ev && ev.lineno) || 0,
        col: (ev && ev.colno) || 0,
        stack: (err && err.stack) || "",
      });
    });
    window.addEventListener("unhandledrejection", (ev) => {
      const r = ev && ev.reason;
      if (r && r.name === "AbortError") return;
      captureClientError({
        kind: "unhandledrejection",
        message: (r && (r.message || String(r))) || "Unhandled promise rejection",
        stack: (r && r.stack) || "",
      });
    });
    window.addEventListener("pagehide", flushClientErrors);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushClientErrors(); });
  }

  window.LokaApi = {
    room, insertMessage,
    configured, ApiError, request, setToken, upload, removeFiles, publicUrl, subscribe, unsubscribe, verifySession,
    reportError: captureClientError,
    getClientErrors: () => ERROR_BUF.slice(),
    hasToken: () => !!token,
    getToken: () => token,   // v7: the account switcher stores each account's session token
    apiRoot,
    isNative,
    onUnauthorized: (fn) => { onUnauthorized = fn; },
    get: (p, o) => request("GET", p, undefined, o),
    post: (p, b, o) => request("POST", p, b === undefined ? {} : b, o),
    patch: (p, b, o) => request("PATCH", p, b, o),
    put: (p, b, o) => request("PUT", p, b, o),
    del: (p, o) => request("DELETE", p, undefined, o),
  };
})();
