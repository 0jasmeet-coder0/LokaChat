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

  class ApiError extends Error {
    constructor(message, status) { super(message); this.status = status; }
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

  async function request(method, path, body, { auth = true, silent = false } = {}) {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (auth && token) headers.Authorization = "Bearer " + token;
    let res;
    try {
      res = await fetch(base() + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    } catch (e) {
      throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
    }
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
    try {
      const res = await fetch(base() + "/auth/me", { headers: { Authorization: "Bearer " + token } });
      return res.status !== 401;
    } catch (e) { return true; }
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
    const { error } = await sb.storage.from(BUCKET).upload(path, file, {
      contentType: contentType || file.type || "application/octet-stream", upsert: false, cacheControl: "3600",
    });
    if (error) throw new ApiError(error.message || "Upload failed", 0);
    return path;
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

  window.LokaApi = {
    room, insertMessage,
    configured, ApiError, request, setToken, upload, removeFiles, publicUrl, subscribe, unsubscribe, verifySession,
    hasToken: () => !!token,
    getToken: () => token,   // v7: the account switcher stores each account's session token
    apiRoot,
    isNative,
    onUnauthorized: (fn) => { onUnauthorized = fn; },
    get: (p) => request("GET", p),
    post: (p, b, o) => request("POST", p, b === undefined ? {} : b, o),
    patch: (p, b) => request("PATCH", p, b),
    put: (p, b) => request("PUT", p, b),
    del: (p) => request("DELETE", p),
  };
})();
