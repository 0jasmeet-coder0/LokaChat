/* =====================================================================
   LokaChat v31: Hybrid R2/B2 Client Uploader & Compression,
   Cost-Controlled On-Demand AI Guardrails, and Shared Sticker Packs.
   Exposes window.LokaUploader.
   ===================================================================== */
(function () {
  "use strict";

  const App = window.App || {};
  const api = window.LokaApi;
  const $ = App.$ || ((s, r) => (r || document).querySelector(s));
  const esc = App.esc || ((s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const toast = App.toast || ((m) => console.log("[v31]", m));
  const fail = App.fail || ((e, p) => toast((p ? p + ": " : "") + (e && e.message ? e.message : String(e)), "err"));

  const R2_MAX_BYTES = 52428800;   // 50 MB
  const B2_MAX_BYTES = 262144000;  // 250 MB
  const REEL_MAX_SEC = 90;

  // -------------------------------------------------------------------
  // 1. Pass-through R2/B2 https:// URLs in LokaApi.publicUrl & Block Auto-Ingest
  // -------------------------------------------------------------------
  if (api && typeof api.publicUrl === "function") {
    const origPublicUrl = api.publicUrl;
    api.publicUrl = (path) => (/^https?:\/\//i.test(String(path || "")) ? String(path) : origPublicUrl(path));
  }

  let lastPostCreateAt = 0;
  let allowManualIngest = false;
  if (typeof window.fetch === "function") {
    const origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      try {
        const urlStr = typeof input === "string" ? input : (input && input.url) || "";
        const method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
        if (method === "POST" && /\/posts\/create(?:\?|$)/.test(urlStr)) {
          lastPostCreateAt = Date.now();
        }
        // Zero Auto-Ingestion on Upload: block fire-and-forget /ai/ingest/* triggered by v19_ai.js right after upload
        if (method === "POST" && /\/ai\/ingest\//.test(urlStr) && !allowManualIngest && Date.now() - lastPostCreateAt < 5000) {
          return Promise.resolve(
            new Response(JSON.stringify({ status: "deferred_on_demand" }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            })
          );
        }
      } catch (e) { /* ignore wrapper error */ }
      return origFetch(input, init);
    };
  }

  // -------------------------------------------------------------------
  // 2. Scoped styles for v31 sticker packs & on-demand AI sheet
  // -------------------------------------------------------------------
  function injectStyles() {
    if (document.getElementById("v31-style")) return;
    const style = document.createElement("style");
    style.id = "v31-style";
    style.textContent = `
      .v31-stk-bar{display:flex;align-items:center;gap:6px;padding:7px 10px;border-top:1px solid rgba(255,255,255,.07);border-bottom:0;background:#0F1115;overflow-x:auto;scrollbar-width:none}
      .v31-stk-bar::-webkit-scrollbar{display:none}
      .v31-stk-tab{flex:none;display:inline-flex;align-items:center;gap:5px;padding:6px 11px;border-radius:999px;border:1px solid rgba(255,255,255,.08);background:#171920;color:#9CA3AF;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
      .v31-stk-tab.on{background:#22252E;color:#FFFFFF;border-color:rgba(255,255,255,.16);font-weight:700}
      .v31-stk-tab svg{width:14px;height:14px;color:currentColor;flex:none}
      .v31-stk-tab img{width:18px;height:18px;object-fit:contain;border-radius:4px;flex:none}
      .v31-stk-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding:10px;background:#0F1115}
      .v31-stk-cell{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:8px 6px 6px;border-radius:12px;border:1px solid rgba(255,255,255,.05);background:#171920;color:#FFFFFF;cursor:pointer;transition:transform .12s,background .12s}
      .v31-stk-cell:hover{background:#22252E}
      .v31-stk-cell:active{transform:scale(.94)}
      .v31-stk-cell img{width:58px;height:58px;object-fit:contain}
      .v31-stk-cell span{font-size:11px;margin-top:2px;opacity:.78;color:#D1D5DB;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .v31-stk-star{position:absolute;top:4px;right:4px;width:22px;height:22px;border-radius:50%;border:0;background:rgba(15,17,21,.72);color:#9CA3AF;display:grid;place-items:center;padding:0;cursor:pointer;opacity:.72;transition:opacity .12s,color .12s,transform .12s}
      .v31-stk-cell:hover .v31-stk-star,.v31-stk-star.on{opacity:1}
      .v31-stk-star.on{color:#FBBF24}
      .v31-stk-star svg{width:12px;height:12px}
      .bubble.media img.gif[src*="/stickers/"],.bubble.media img.gif[src*="stipop"],.bubble.media img.gif[src*="tenor"],.bubble.media img.gif.loka-stk-img{background:transparent!important;max-width:148px;max-height:148px;object-fit:contain;border-radius:8px}
      .v31-exp-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px}
      .v31-pack-card{display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:14px;background:var(--bg-card,#0F1115);border:1px solid var(--border-subtle,#222630);margin-bottom:10px}
      .v31-pack-head{display:flex;align-items:center;gap:10px}
      .v31-pack-cover{width:44px;height:44px;border-radius:10px;object-fit:contain;background:var(--bg-elevated,#181B22);flex:none}
      .v31-pack-strip{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px}
      .v31-pack-strip img{width:48px;height:48px;object-fit:contain;border-radius:8px;background:rgba(255,255,255,.03);flex:none;padding:3px}
      .v31-stk-drafts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0;max-height:220px;overflow-y:auto}
      .v31-stk-draft{display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px;border-radius:10px;background:var(--bg-elevated,#181B22);border:1px solid var(--border-subtle,#222630)}
      .v31-stk-draft img{width:54px;height:54px;object-fit:contain}
      .v31-stk-draft input{width:100%;text-align:center;font-size:12px;padding:3px 4px;border-radius:6px}
      .v31-ai-tabs{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}
      .v31-ai-tab{padding:6px 12px;border-radius:999px;border:1px solid var(--border-subtle,#222630);background:var(--bg-elevated,#181B22);color:var(--text-main,#fff);font-size:12px;cursor:pointer}
      .v31-ai-tab.on{background:var(--accent-blue,#38BDF8);color:#000;border-color:transparent;font-weight:600}
      .v31-ai-badge{display:inline-flex;align-items:center;gap:4px;font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(56,189,248,.14);color:#38BDF8;margin-bottom:8px}
      .v31-prem-gate{padding:14px;border-radius:14px;background:linear-gradient(135deg,rgba(56,189,248,.12),rgba(255,59,107,.12));border:1px solid rgba(56,189,248,.3);display:flex;flex-direction:column;gap:10px}
      .v31-chap-row{display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.06)}
    `;
    document.head.appendChild(style);
  }
  injectStyles();

  // -------------------------------------------------------------------
  // 3. Client-side Video Probe + Downscaling / Compression (1080p / 720p H.264 MP4)
  // -------------------------------------------------------------------
  function emitProgress(onProgress, percent, info) {
    if (typeof onProgress !== "function") return;
    try {
      onProgress(Math.max(0, Math.min(100, Math.round(percent))), info || {});
    } catch (e) { /* ignore callback errors */ }
  }

  function probeVideo(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement("video");
      v.preload = "metadata";
      v.muted = true;
      v.playsInline = true;
      let settled = false;
      const finish = (meta) => {
        if (settled) return;
        settled = true;
        URL.revokeObjectURL(url);
        resolve(meta);
      };
      v.onloadedmetadata = () => finish({
        duration: Number.isFinite(v.duration) ? v.duration : 0,
        width: v.videoWidth || 0,
        height: v.videoHeight || 0,
      });
      v.onerror = () => finish({ duration: 0, width: 0, height: 0 });
      setTimeout(() => finish({ duration: 0, width: 0, height: 0 }), 7000);
      v.src = url;
    });
  }

  function pickRecorderMime() {
    if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return "";
    const candidates = [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4;codecs=avc1.4D401E,mp4a.40.2",
      "video/mp4;codecs=avc1",
      "video/mp4",
      "video/webm;codecs=h264,opus",
      "video/webm;codecs=h264",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    }
    return "";
  }

  function evenDim(n) {
    const v = Math.max(2, Math.round(n));
    return v % 2 === 0 ? v : v - 1;
  }

  async function compressVideo(file, mediaType, meta, onProgress) {
    const maxEdge = mediaType === "chat_media" ? 720 : (file.size > 40 * 1024 * 1024 && mediaType === "reel" ? 720 : 1080);
    const maxBytes = mediaType === "long_video" ? B2_MAX_BYTES : R2_MAX_BYTES;
    const skipThreshold = mediaType === "long_video" ? 45 * 1024 * 1024 : 14 * 1024 * 1024;
    const curMaxEdge = Math.max(meta.width || 0, meta.height || 0);
    const needsResize = curMaxEdge > maxEdge;
    const needsShrink = file.size > maxBytes || file.size > skipThreshold;

    if (!needsResize && !needsShrink) {
      return file;
    }

    const recMime = pickRecorderMime();
    if (!recMime || typeof document.createElement("canvas").captureStream !== "function") {
      return file;
    }

    emitProgress(onProgress, 4, { stage: "compressing", message: "Optimizing video..." });

    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      video.src = url;

      let settled = false;
      let rafId = 0;
      let recorder = null;
      const done = (outFile) => {
        if (settled) return;
        settled = true;
        if (rafId) cancelAnimationFrame(rafId);
        try { video.pause(); } catch (e) { /* ignore */ }
        URL.revokeObjectURL(url);
        resolve(outFile);
      };

      const failSafe = setTimeout(() => done(file), Math.max(30000, ((meta.duration || 15) * 1800) + 15000));

      video.onerror = () => { clearTimeout(failSafe); done(file); };

      video.onloadedmetadata = async () => {
        try {
          const vw = video.videoWidth || 1280;
          const vh = video.videoHeight || 720;
          const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : (meta.duration || 10);
          const scale = Math.min(1, maxEdge / Math.max(vw, vh));
          const tw = evenDim(vw * scale);
          const th = evenDim(vh * scale);

          const canvas = document.createElement("canvas");
          canvas.width = tw;
          canvas.height = th;
          const ctx = canvas.getContext("2d");
          if (!ctx) { clearTimeout(failSafe); return done(file); }

          const stream = canvas.captureStream(30);
          // Preserve audio track when the browser exposes captureStream on <video>
          try {
            const vStream = video.captureStream ? video.captureStream() : (video.mozCaptureStream ? video.mozCaptureStream() : null);
            if (vStream) {
              vStream.getAudioTracks().forEach((track) => stream.addTrack(track));
            }
          } catch (e) { /* muted/no-audio fallback */ }

          // Compute target bitrate within bucket limit (leave ~15% headroom for audio/container)
          const capBps = Math.floor(((maxBytes * 0.85) * 8) / Math.max(1, dur));
          const defaultBps = maxEdge >= 1080 ? 2_600_000 : 1_400_000;
          const videoBitsPerSecond = Math.max(350_000, Math.min(defaultBps, capBps));

          const chunks = [];
          recorder = new MediaRecorder(stream, { mimeType: recMime, videoBitsPerSecond });
          recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
          recorder.onstop = () => {
            clearTimeout(failSafe);
            const cleanMime = recMime.split(";")[0] || "video/mp4";
            const ext = cleanMime.includes("mp4") ? "mp4" : "webm";
            const blob = new Blob(chunks, { type: cleanMime });
            if (blob.size > 0 && blob.size < file.size) {
              const baseName = (file.name || "video").replace(/\.[^.]+$/, "");
              done(new File([blob], `${baseName}.${ext}`, { type: cleanMime }));
            } else {
              done(file);
            }
          };

          const drawFrame = () => {
            if (settled) return;
            if (!video.paused && !video.ended) {
              ctx.drawImage(video, 0, 0, tw, th);
              const pct = 5 + Math.min(30, (video.currentTime / Math.max(0.1, dur)) * 30);
              emitProgress(onProgress, pct, { stage: "compressing", message: "Compressing video..." });
              rafId = requestAnimationFrame(drawFrame);
            }
          };

          video.onended = () => {
            ctx.drawImage(video, 0, 0, tw, th);
            if (recorder && recorder.state === "recording") recorder.stop();
          };

          recorder.start(250);
          await video.play();
          drawFrame();
        } catch (e) {
          clearTimeout(failSafe);
          done(file);
        }
      };
    });
  }

  async function compressImageIfNeeded(file, mediaType) {
    if (mediaType === "sticker" || !file.type || !file.type.startsWith("image/")) return file;
    if (file.type === "image/gif" || file.size <= 3.5 * 1024 * 1024) return file;
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const maxSide = 1440;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        if (!ctx) return resolve(file);
        ctx.drawImage(img, 0, 0, w, h);
        const outType = file.type === "image/png" ? "image/png" : "image/jpeg";
        c.toBlob((blob) => {
          if (blob && blob.size > 0 && blob.size < file.size) {
            const ext = outType === "image/png" ? "png" : "jpg";
            resolve(new File([blob], (file.name || "image").replace(/\.[^.]+$/, "") + "." + ext, { type: outType }));
          } else {
            resolve(file);
          }
        }, outType, 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }

  function xhrPut(url, file, contentType, provider, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", url, true);
      if (contentType) xhr.setRequestHeader("Content-Type", contentType);
      xhr.upload.onprogress = (ev) => {
        if (!ev.lengthComputable) return;
        const frac = ev.loaded / Math.max(1, ev.total);
        emitProgress(onProgress, 38 + frac * 57, {
          stage: "uploading",
          provider,
          loaded: ev.loaded,
          total: ev.total,
          message: "Uploading...",
        });
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else reject(new Error(`Direct upload failed (${xhr.status})`));
      };
      xhr.onerror = () => reject(new Error("Network error during direct upload"));
      xhr.onabort = () => reject(new Error("Upload aborted"));
      xhr.send(file);
    });
  }

  /**
   * Main v31 Upload API:
   *   await window.LokaUploader.upload(file, mediaType, onProgress)
   * mediaType: "reel" | "chat_media" | "long_video" | "sticker"
   */
  async function upload(file, mediaType = "chat_media", onProgress) {
    if (!api) throw new Error("LokaApi is not initialized");
    if (!file) throw new Error("No file selected");
    const kind = ["reel", "chat_media", "long_video", "sticker"].includes(mediaType) ? mediaType : "chat_media";
    const maxBytes = kind === "long_video" ? B2_MAX_BYTES : R2_MAX_BYTES;

    emitProgress(onProgress, 2, { stage: "preparing", message: "Inspecting media..." });

    let durationSec = 0;
    let readyFile = file;
    const mime = (file.type || "application/octet-stream").split(";")[0].trim().toLowerCase();

    if (mime.startsWith("video/")) {
      const meta = await probeVideo(file);
      durationSec = Math.round((meta.duration || 0) * 100) / 100;
      if (kind === "reel" && durationSec > REEL_MAX_SEC) {
        throw new Error(`Reels must be ${REEL_MAX_SEC} seconds or shorter`);
      }
      readyFile = await compressVideo(file, kind, meta, onProgress);
    } else if (mime.startsWith("image/")) {
      readyFile = await compressImageIfNeeded(file, kind);
    }

    if (readyFile.size > maxBytes) {
      const mb = Math.round(maxBytes / (1024 * 1024));
      throw new Error(`File exceeds the ${mb} MB limit (${Math.round(readyFile.size / (1024 * 1024))} MB)`);
    }

    const finalMime = (readyFile.type || mime || "application/octet-stream").split(";")[0].trim().toLowerCase();
    emitProgress(onProgress, 36, { stage: "presigning", message: "Requesting upload slot..." });

    const presign = await api.post("/media/presign", {
      media_type: kind,
      content_type: finalMime,
      bytes: readyFile.size,
      duration_sec: durationSec,
      filename: readyFile.name || `upload.${finalMime.split("/")[1] || "bin"}`,
    });

    if (presign.upload_url) {
      await xhrPut(presign.upload_url, readyFile, finalMime, presign.provider, onProgress);
    } else if (presign.provider === "supabase") {
      emitProgress(onProgress, 55, { stage: "uploading", provider: "supabase", message: "Uploading..." });
      await api.upload(presign.object_key, readyFile, finalMime);
      emitProgress(onProgress, 92, { stage: "uploading", provider: "supabase", message: "Uploading..." });
    } else {
      throw new Error("No upload URL returned by server");
    }

    emitProgress(onProgress, 96, { stage: "confirming", message: "Saving metadata..." });
    const confirmed = await api.post("/media/confirm", {
      media_type: kind,
      storage_provider: presign.provider,
      object_key: presign.object_key,
      public_url: presign.public_url,
      bytes: readyFile.size,
      duration_sec: durationSec,
    });

    emitProgress(onProgress, 100, { stage: "done", message: "Complete" });
    return {
      asset: confirmed && confirmed.asset ? confirmed.asset : null,
      provider: presign.provider,
      object_key: presign.object_key,
      public_url: presign.public_url,
      bytes: readyFile.size,
      duration_sec: durationSec,
      content_type: finalMime,
    };
  }

  // -------------------------------------------------------------------
  // 4. Cost-Controlled On-Demand AI Guardrails (/api/ai/on-demand)
  // -------------------------------------------------------------------
  async function requestAiOnDemand(videoId, featureType, question) {
    if (!api) throw new Error("LokaApi is not initialized");
    return api.post("/ai/on-demand", {
      video_id: videoId,
      feature_type: featureType,
      ...(question ? { question } : {}),
    });
  }

  function renderAiPayload(featureType, res) {
    const p = (res && res.payload) || {};
    const badge = res && res.cached
      ? '<span class="v31-ai-badge">Cached · 0 AI calls</span>'
      : '<span class="v31-ai-badge">Generated via Gemini</span>';

    if (featureType === "summary") {
      const pts = Array.isArray(p.key_points) ? p.key_points : [];
      return `${badge}<div class="v13-ai-msg">${esc(p.summary || "")}</div>`
        + (pts.length ? `<ul style="margin:8px 0 0 18px;font-size:13px;opacity:.9">${pts.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
    }
    if (featureType === "chapters_rag") {
      const chaps = Array.isArray(p.chapters) ? p.chapters : [];
      const hl = Array.isArray(p.highlights) ? p.highlights : [];
      return `${badge}`
        + (chaps.length ? chaps.map((c) => `
            <div class="v31-chap-row">
              <button type="button" class="link-btn" data-v31-seek="${Number(c.timestamp_sec) || 0}">[${esc(c.timestamp || "00:00")}]</button>
              <div><b>${esc(c.title || "")}</b><div class="muted small">${esc(c.summary || "")}</div></div>
            </div>`).join("") : '<p class="muted small">No chapters extracted.</p>')
        + (hl.length ? `<div style="margin-top:8px"><b class="small">Highlights</b><ul style="margin:4px 0 0 18px;font-size:13px">${hl.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : "");
    }
    const clusters = Array.isArray(p.clusters) ? p.clusters : [];
    return `${badge}` + (clusters.length ? clusters.map((c) => `
      <div class="w-card" style="margin-bottom:8px">
        <b>${esc(c.label || "")}</b> <span class="muted small">· ${Number(c.comment_count) || 0} · ${esc(c.sentiment || "")}</span>
        <div class="small" style="margin-top:3px">${esc(c.summary || "")}</div>
      </div>`).join("") : '<p class="muted small">No comment themes found yet.</p>');
  }

  function renderPremiumGateHtml(msg) {
    return `<div class="v31-prem-gate">
      <b>${esc(msg || "Loka Premium required")}</b>
      <span class="muted small">On-demand AI analysis runs once per video for Loka Premium members and is cached free for everyone afterwards.</span>
      <button type="button" class="btn sm primary" data-v31-prem>Upgrade to Loka Premium</button>
    </div>`;
  }

  if (App.actions && typeof App.p1Sheet === "function") {
    App.actions["v13-ask"] = (el) => {
      const videoId = el && el.dataset && el.dataset.id;
      if (!videoId) return;
      let activeFeature = "summary";
      const sheet = App.p1Sheet({
        title: "On-Demand Video AI",
        cls: "v13-ask-sheet",
        info: "Cached results load free with 0 AI calls. Generating new AI insights requires Loka Premium.",
        html: `<div class="v13-ask-wrap">
          <div class="v31-ai-tabs">
            <button type="button" class="v31-ai-tab on" data-v31-feat="summary">Summary</button>
            <button type="button" class="v31-ai-tab" data-v31-feat="chapters_rag">Chapters</button>
            <button type="button" class="v31-ai-tab" data-v31-feat="comment_clusters">Comment Topics</button>
          </div>
          <div class="v13-ask-body"></div>
          <form class="v13-askbar" data-v31-qform>
            <input class="v13-ask-inp" name="q" maxlength="500" placeholder="Optional chapter focus..." autocomplete="off">
            <button type="submit" class="v13-send" aria-label="Run AI">Go</button>
          </form>
        </div>`,
      });
      const body = $(".v13-ask-body", sheet.el);
      const qForm = $("[data-v31-qform]", sheet.el);

      const loadFeature = async (feat, question) => {
        activeFeature = feat;
        sheet.el.querySelectorAll("[data-v31-feat]").forEach((b) => b.classList.toggle("on", b.dataset.v31Feat === feat));
        body.innerHTML = '<div class="spinner"></div>';
        try {
          const res = await requestAiOnDemand(videoId, feat, question);
          body.innerHTML = renderAiPayload(feat, res);
        } catch (err) {
          if (err && err.status === 403 && /premium/i.test(err.message || "")) {
            body.innerHTML = renderPremiumGateHtml(err.message);
          } else {
            body.innerHTML = `<p class="muted small">${esc(App.errText ? App.errText(err) : (err.message || "AI request failed"))}</p>`;
          }
        }
      };

      sheet.el.addEventListener("click", (ev) => {
        const ft = ev.target.closest("[data-v31-feat]");
        if (ft) { loadFeature(ft.dataset.v31Feat); return; }
        const sk = ev.target.closest("[data-v31-seek]");
        if (sk) {
          const v = $("#w-stage video") || $(".vplayer video");
          if (v) { v.currentTime = Number(sk.dataset.v31Seek) || 0; v.play().catch(() => {}); }
          return;
        }
        if (ev.target.closest("[data-v31-prem]")) {
          if (App.openPremium) App.openPremium(() => loadFeature(activeFeature));
          else toast("Open Loka Premium in Settings or Locker");
        }
      });

      if (qForm) {
        qForm.addEventListener("submit", (ev) => {
          ev.preventDefault();
          const q = (qForm.elements.q.value || "").trim();
          qForm.elements.q.value = "";
          loadFeature(q ? "chapters_rag" : activeFeature, q);
        });
      }

      loadFeature("summary");
    };
  }

  // -------------------------------------------------------------------
  // 5. Shared WhatsApp-Style Sticker Packs + Stipop/Tenor Search + Recent/Starred
  // -------------------------------------------------------------------
  const STK_RECENT_TAB = "__recent__";
  const STK_STAR_TAB = "__starred__";
  const STK_TREND_TAB = "__trending__";

  const ICO_CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const ICO_STAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.9z"/></svg>';
  const ICO_STAR_FILL = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.9z"/></svg>';
  const ICO_TREND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c.9 3.6 4.5 5.4 4.5 9.2a4.5 4.5 0 1 1-9 0c0-2 .8-3.8 2-5.2.3 1.4 1.2 2.2 2.2 2.5-.2-2.2.3-4.6.3-6.5z"/></svg>';
  const ICO_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

  let myPacksCache = null;
  let trendingCache = null;
  const searchCache = new Map();
  let activePackId = "";
  let searchSeq = 0;

  const stkUid = () => (App.S && App.S.user && App.S.user.id) || "anon";
  const recentKey = () => `loka_v31_stk_recent:${stkUid()}`;
  const favKey = () => `loka_v31_stk_fav:${stkUid()}`;

  function readStkStore(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(parsed) ? parsed.filter((x) => x && x.image_url) : [];
    } catch (e) {
      return [];
    }
  }
  function writeStkStore(key, list) {
    try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* storage full */ }
  }
  function getRecentStickers() { return readStkStore(recentKey()); }
  function getFavStickers() { return readStkStore(favKey()); }
  function isFavSticker(url) { return !!url && getFavStickers().some((x) => x.image_url === url); }

  function recordRecentSticker(item) {
    if (!item || !item.image_url) return;
    const clean = {
      image_url: item.image_url,
      emoji_tag: item.emoji_tag || "",
      pack_title: item.pack_title || "Sticker",
      at: Date.now(),
    };
    const next = [clean, ...getRecentStickers().filter((x) => x.image_url !== clean.image_url)].slice(0, 36);
    writeStkStore(recentKey(), next);
  }

  function toggleFavSticker(item) {
    if (!item || !item.image_url) return false;
    const cur = getFavStickers();
    const exists = cur.some((x) => x.image_url === item.image_url);
    const next = exists
      ? cur.filter((x) => x.image_url !== item.image_url)
      : [{ image_url: item.image_url, emoji_tag: item.emoji_tag || "", pack_title: item.pack_title || "Sticker", at: Date.now() }, ...cur].slice(0, 60);
    writeStkStore(favKey(), next);
    return !exists;
  }

  async function giphyStickersFallback(q, limit = 24) {
    const key = (window.LOKA_CONFIG || {}).GIPHY_KEY;
    if (!key) return [];
    try {
      const term = (q || "").trim();
      const url = `https://api.giphy.com/v1/stickers/${term ? "search" : "trending"}?api_key=${encodeURIComponent(key)}&limit=${limit}&rating=g${term ? "&q=" + encodeURIComponent(term) : ""}`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const { data } = await res.json();
      return (data || []).map((g) => ({
        id: "giphy-stk:" + g.id,
        image_url: (g.images && (g.images.fixed_height_small && g.images.fixed_height_small.url || g.images.fixed_height && g.images.fixed_height.url)) || "",
        emoji_tag: (g.title || term || "Sticker").slice(0, 32),
        pack_title: "Trending Stickers",
        source: "giphy",
      })).filter((x) => x.image_url);
    } catch (e) {
      return [];
    }
  }

  const stickerApi = {
    explore: (q = "", limit = 30) => api.get(`/stickers/explore?q=${encodeURIComponent(q)}&limit=${limit}`),
    search: async (q = "", limit = 30, page = 1) => {
      const term = String(q || "").trim();
      const ck = `${term.toLowerCase()}|${limit}|${page}`;
      if (searchCache.has(ck)) return searchCache.get(ck);
      let res = null;
      try {
        res = await api.get(`/stickers/search?q=${encodeURIComponent(term)}&limit=${limit}&page=${page}`);
      } catch (e) {
        res = { query: term, stickers: [], packs: [] };
      }
      const list = Array.isArray(res && res.stickers) ? res.stickers.slice() : [];
      if (list.length < 8) {
        const giphy = await giphyStickersFallback(term, Math.max(12, limit - list.length));
        const seen = new Set(list.map((s) => s.image_url));
        giphy.forEach((s) => { if (!seen.has(s.image_url)) { seen.add(s.image_url); list.push(s); } });
      }
      const out = { query: term, source: (res && res.source) || "hybrid", stickers: list.slice(0, limit), packs: (res && res.packs) || [] };
      if (out.stickers.length) searchCache.set(ck, out);
      return out;
    },
    trending: async (limit = 30) => {
      if (trendingCache) return trendingCache;
      const out = await stickerApi.search("", limit, 1);
      if (out.stickers.length) trendingCache = out;
      return out;
    },
    mine: async (force = false) => {
      if (!force && myPacksCache) return myPacksCache;
      const res = await api.get("/stickers/mine");
      myPacksCache = (res && res.packs) || [];
      return myPacksCache;
    },
    create: async (payload) => {
      const res = await api.post("/stickers/create", payload);
      myPacksCache = null;
      trendingCache = null;
      searchCache.clear();
      return res;
    },
    install: async (packId, uninstall = false) => {
      const res = await api.post(`/stickers/install/${encodeURIComponent(packId)}`, { uninstall: !!uninstall });
      myPacksCache = null;
      return res;
    },
    recent: getRecentStickers,
    starred: getFavStickers,
    toggleStar: toggleFavSticker,
    openExplorer,
    openCreator,
  };

  function sendPackSticker(imageUrl, tag, packTitle) {
    recordRecentSticker({ image_url: imageUrl, emoji_tag: tag || "", pack_title: packTitle || "Sticker" });
    if (App.actions && typeof App.actions["pk-gif"] === "function") {
      App.actions["pk-gif"]({ dataset: { u: imageUrl, t: tag || "Sticker", stk: "1" } });
      return;
    }
    const comp = $("#composer");
    const chatId = comp && comp.dataset && comp.dataset.id;
    if (chatId && typeof App.sendToChat === "function") {
      const p = $("#picker");
      if (p) p.hidden = true;
      App.sendToChat(chatId, { k: "gif", u: imageUrl, t: tag || "Sticker", stk: 1 });
    }
  }

  function renderStickerCells(grid, stickers, emptyMsg, fallbackTitle = "Sticker") {
    if (!grid) return;
    grid.className = "pk-grid v31-stk-grid";
    const favUrls = new Set(getFavStickers().map((x) => x.image_url));
    grid.innerHTML = (stickers || []).map((s) => {
      const url = s.image_url;
      const tag = s.emoji_tag || "";
      const title = s.pack_title || fallbackTitle;
      const isStar = favUrls.has(url);
      return `<div class="v31-stk-cell" role="button" tabindex="0" data-v31-send-stk data-u="${esc(url)}" data-t="${esc(tag || title)}" data-pt="${esc(title)}" title="${esc(tag || title)}">
        <button type="button" class="v31-stk-star ${isStar ? "on" : ""}" data-v31-star data-u="${esc(url)}" data-t="${esc(tag)}" data-pt="${esc(title)}" aria-label="${isStar ? "Remove from starred" : "Star sticker"}">${isStar ? ICO_STAR_FILL : ICO_STAR}</button>
        <img src="${esc(url)}" alt="${esc(tag || "Sticker")}" loading="lazy">
        ${tag ? `<span>${esc(tag)}</span>` : ""}
      </div>`;
    }).join("") || `<p class="muted small" style="grid-column:1/-1;padding:14px;text-align:center">${esc(emptyMsg || "No stickers found.")}</p>`;
  }

  function renderPackGrid(grid, pack, query = "") {
    if (!grid || !pack) return;
    const term = String(query || "").trim().toLowerCase();
    const allStks = pack.stickers || [];
    const stks = term
      ? allStks.filter((s) => (s.emoji_tag || "").toLowerCase().includes(term) || (pack.title || "").toLowerCase().includes(term))
      : allStks;
    renderStickerCells(
      grid,
      stks.map((s) => ({ ...s, pack_title: pack.title })),
      term ? "No matching stickers in this pack." : "This pack has no stickers yet.",
      pack.title
    );
  }

  function openExplorer(onChanged) {
    if (typeof App.modal !== "function") return;
    const m = App.modal(`
      <div class="v31-exp-top">
        <h3 style="margin:0">Sticker Packs</h3>
        <button type="button" class="btn sm primary" data-v31-exp-create>+ Create Pack</button>
      </div>
      <p class="muted small">Browse WhatsApp-style &amp; community sticker packs, or create your own.</p>
      <input type="search" id="v31-exp-q" placeholder="Search sticker packs..." autocomplete="off" style="width:100%;margin:8px 0 12px">
      <div id="v31-exp-list"><div class="spinner"></div></div>`, { cls: "wide", noFocus: true });

    const listEl = $("#v31-exp-list", m.el);
    const qEl = $("#v31-exp-q", m.el);

    const load = async (q = "") => {
      listEl.innerHTML = '<div class="spinner"></div>';
      try {
        const res = await stickerApi.explore(q, 40);
        const sbPacks = (res && res.packs) || [];
        const stipopPacks = (res && res.stipop_packs) || [];
        const packs = sbPacks.concat(stipopPacks);
        if (!packs.length) {
          listEl.innerHTML = '<p class="muted small">No sticker packs found. Tap + Create Pack to make one!</p>';
          return;
        }
        listEl.innerHTML = packs.map((p) => {
          const isStipop = p.source === "stipop";
          const authorLabel = isStipop
            ? esc((p.creator && p.creator.display_name) || "Stipop")
            : "@" + esc((p.creator && p.creator.username) || "user");
          const strip = (p.stickers || []).slice(0, 8);
          return `<div class="v31-pack-card" data-pid="${esc(p.id)}">
            <div class="v31-pack-head">
              <img class="v31-pack-cover" src="${esc(p.cover_url)}" alt="">
              <div class="grow">
                <b>${esc(p.title)}</b>
                <div class="muted small">${authorLabel}${strip.length ? ` · ${strip.length} stickers` : ""} · ${Number(p.install_count || 0)} installs</div>
              </div>
              ${isStipop
                ? `<button type="button" class="btn sm primary" data-v31-stipop-use="${esc(p.package_id || "")}">Browse</button>`
                : `<button type="button" class="btn sm ${p.installed ? "" : "primary"}" data-v31-inst="${esc(p.id)}" data-uninst="${p.installed ? "1" : "0"}">${p.installed ? "Installed" : "Add"}</button>`}
            </div>
            ${strip.length ? `<div class="v31-pack-strip">${strip.map((s) => `<img src="${esc(s.image_url)}" alt="" loading="lazy">`).join("")}</div>` : ""}
          </div>`;
        }).join("");
      } catch (e) {
        listEl.innerHTML = `<p class="muted small">${esc(e.message || "Couldn't load sticker packs")}</p>`;
      }
    };

    m.el.addEventListener("click", async (ev) => {
      if (ev.target.closest("[data-v31-exp-create]")) {
        m.close();
        openCreator((pack) => {
          if (pack && pack.id) activePackId = pack.id;
          if (typeof onChanged === "function") onChanged(pack);
        });
        return;
      }
      const stipopBtn = ev.target.closest("[data-v31-stipop-use]");
      if (stipopBtn) {
        const pkgId = stipopBtn.dataset.v31StipopUse;
        if (!pkgId) return;
        stipopBtn.disabled = true;
        try {
          const r = await api.get(`/stickers/stipop/${encodeURIComponent(pkgId)}`);
          if (r && r.pack && r.pack.stickers && r.pack.stickers.length) {
            trendingCache = { query: "", source: "stipop", stickers: r.pack.stickers.map((s) => ({ ...s, pack_title: r.pack.title })), packs: [r.pack] };
            activePackId = STK_TREND_TAB;
            m.close();
            if (typeof onChanged === "function") onChanged(r.pack);
          }
        } catch (e) {
          fail(e, "Couldn't load Stipop pack");
        } finally {
          stipopBtn.disabled = false;
        }
        return;
      }
      const btn = ev.target.closest("[data-v31-inst]");
      if (!btn) return;
      const pid = btn.dataset.v31Inst;
      const uninstall = btn.dataset.uninst === "1";
      btn.disabled = true;
      try {
        const res = await stickerApi.install(pid, uninstall);
        btn.dataset.uninst = res.installed ? "1" : "0";
        btn.textContent = res.installed ? "Installed" : "Add";
        btn.classList.toggle("primary", !res.installed);
        toast(res.installed ? "Sticker pack added to your tray" : "Sticker pack removed");
        if (typeof onChanged === "function") onChanged(res.pack);
      } catch (e) {
        fail(e, "Couldn't update sticker pack");
      } finally {
        btn.disabled = false;
      }
    });

    if (qEl) {
      let t = 0;
      qEl.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => load(qEl.value), 250); });
    }
    load("");
  }

  function openCreator(onCreated) {
    if (typeof App.modal !== "function") return;
    const drafts = [];
    const m = App.modal(`
      <h3>Create Sticker Pack</h3>
      <p class="muted small">Upload transparent PNG, WebP, or GIF stickers (stored on Cloudflare R2) to share with anyone.</p>
      <form id="v31-stk-form">
        <div class="field"><label>Pack Title</label><input name="title" maxlength="60" placeholder="e.g. Cozy Cats" required></div>
        <div class="field">
          <label><input type="checkbox" name="is_public" checked> Public pack (anyone can explore &amp; add)</label>
        </div>
        <div class="field">
          <label>Stickers (PNG / WebP / GIF, up to 30)</label>
          <input type="file" id="v31-stk-files" accept="image/png,image/webp,image/gif" multiple>
        </div>
        <div class="v31-stk-drafts" id="v31-stk-drafts"></div>
        <div id="v31-stk-prog" class="muted small" hidden></div>
        <div class="modal-actions">
          <button type="submit" class="btn primary">Upload &amp; Create Pack</button>
        </div>
      </form>`, { cls: "wide", noFocus: true });

    const filesEl = $("#v31-stk-files", m.el);
    const draftsEl = $("#v31-stk-drafts", m.el);
    const progEl = $("#v31-stk-prog", m.el);
    const formEl = $("#v31-stk-form", m.el);

    const paintDrafts = () => {
      draftsEl.innerHTML = drafts.map((d, idx) => `
        <div class="v31-stk-draft">
          <img src="${esc(d.preview)}" alt="">
          <input type="text" data-draft-tag="${idx}" maxlength="8" placeholder="Emoji 😀" value="${esc(d.emoji)}">
        </div>`).join("");
    };

    filesEl.addEventListener("change", () => {
      drafts.forEach((d) => URL.revokeObjectURL(d.preview));
      drafts.length = 0;
      const list = Array.from(filesEl.files || []).slice(0, 30);
      for (const f of list) {
        drafts.push({ file: f, preview: URL.createObjectURL(f), emoji: "" });
      }
      paintDrafts();
    });

    draftsEl.addEventListener("input", (ev) => {
      const inp = ev.target.closest("[data-draft-tag]");
      if (!inp) return;
      const idx = Number(inp.dataset.draftTag);
      if (drafts[idx]) drafts[idx].emoji = inp.value;
    });

    formEl.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const title = (formEl.elements.title.value || "").trim();
      if (!title) return toast("Enter a pack title", "err");
      if (!drafts.length) return toast("Select at least 1 PNG, WebP, or GIF sticker", "err");

      const submitBtn = formEl.querySelector("button[type=submit]");
      submitBtn.disabled = true;
      progEl.hidden = false;
      try {
        const uploadedStickers = [];
        for (let i = 0; i < drafts.length; i++) {
          const d = drafts[i];
          const res = await upload(d.file, "sticker", (pct) => {
            progEl.textContent = `Uploading sticker ${i + 1}/${drafts.length} (${pct}%)...`;
          });
          uploadedStickers.push({
            image_url: res.public_url,
            emoji_tag: (d.emoji || "").trim(),
            sort_order: i,
          });
        }
        progEl.textContent = "Publishing sticker pack...";
        const created = await stickerApi.create({
          title,
          cover_url: uploadedStickers[0].image_url,
          is_public: !!formEl.elements.is_public.checked,
          stickers: uploadedStickers,
        });
        toast("Sticker pack created!");
        drafts.forEach((d) => URL.revokeObjectURL(d.preview));
        m.close();
        if (typeof onCreated === "function" && created && created.pack) onCreated(created.pack);
      } catch (e) {
        fail(e, "Failed to create sticker pack");
        submitBtn.disabled = false;
        progEl.hidden = true;
      }
    });
  }

  function sortPacksDefaultFirst(packs) {
    return [...(packs || [])].sort((a, b) => {
      const aLoka = String(a && a.title || "").trim().toLowerCase() === "loka stickers" ? 1 : 0;
      const bLoka = String(b && b.title || "").trim().toLowerCase() === "loka stickers" ? 1 : 0;
      if (aLoka !== bLoka) return bLoka - aLoka;
      const aDef = a && a.is_default ? 1 : 0;
      const bDef = b && b.is_default ? 1 : 0;
      return bDef - aDef;
    });
  }

  async function enhanceStickerPicker(query) {
    const p = $("#picker");
    if (!p || p.hidden || p.dataset.tab !== "sticker") return;
    const grid = $("#pk-grid", p);
    if (!grid) return;

    let bar = $(".v31-stk-bar", p);
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "v31-stk-bar";
      grid.after(bar);
    } else if (grid.nextElementSibling !== bar) {
      grid.after(bar);
    }

    let packs = myPacksCache;
    if (!packs) {
      if (bar.dataset.loading === "1") return;
      bar.dataset.loading = "1";
      grid.innerHTML = '<div class="spinner" style="grid-column:1/-1"></div>';
      try {
        packs = await stickerApi.mine();
      } catch (e) {
        packs = [];
      } finally {
        bar.dataset.loading = "0";
      }
    }
    if (!p.isConnected || p.hidden || p.dataset.tab !== "sticker") return;

    const sortedPacks = sortPacksDefaultFirst(packs);
    const qInput = $("#pk-q", p);
    const q = (typeof query === "string" ? query : (qInput ? qInput.value : "")).trim();

    if (!activePackId) {
      activePackId = sortedPacks.length ? sortedPacks[0].id : STK_TREND_TAB;
    } else if (![STK_RECENT_TAB, STK_STAR_TAB, STK_TREND_TAB].includes(activePackId) && !sortedPacks.some((pk) => pk.id === activePackId)) {
      activePackId = sortedPacks.length ? sortedPacks[0].id : STK_TREND_TAB;
    }

    bar.innerHTML = `
      <button type="button" class="v31-stk-tab ${activePackId === STK_RECENT_TAB ? "on" : ""}" data-v31-pack="${STK_RECENT_TAB}" title="Recent stickers">${ICO_CLOCK}<span>Recent</span></button>
      <button type="button" class="v31-stk-tab ${activePackId === STK_STAR_TAB ? "on" : ""}" data-v31-pack="${STK_STAR_TAB}" title="Starred stickers">${ICO_STAR}<span>Starred</span></button>
      <button type="button" class="v31-stk-tab ${activePackId === STK_TREND_TAB ? "on" : ""}" data-v31-pack="${STK_TREND_TAB}" title="Trending stickers">${ICO_TREND}<span>Trending</span></button>
      ${sortedPacks.map((pk) => `
        <button type="button" class="v31-stk-tab ${activePackId === pk.id ? "on" : ""}" data-v31-pack="${esc(pk.id)}" title="${esc(pk.title)}">
          ${pk.cover_url ? `<img src="${esc(pk.cover_url)}" alt="">` : ""}
          <span>${esc(pk.title)}</span>
        </button>`).join("")}
      <button type="button" class="v31-stk-tab" data-v31-plus title="Browse or create sticker packs">${ICO_PLUS}</button>
    `;

    const bindEventsOnce = () => {
      if (p.dataset.v31Bound) return;
      p.dataset.v31Bound = "1";
      p.addEventListener("click", (ev) => {
        const starBtn = ev.target.closest("[data-v31-star]");
        if (starBtn) {
          ev.stopPropagation();
          ev.preventDefault();
          const nowOn = toggleFavSticker({
            image_url: starBtn.dataset.u,
            emoji_tag: starBtn.dataset.t || "",
            pack_title: starBtn.dataset.pt || "Sticker",
          });
          starBtn.classList.toggle("on", nowOn);
          starBtn.innerHTML = nowOn ? ICO_STAR_FILL : ICO_STAR;
          starBtn.setAttribute("aria-label", nowOn ? "Remove from starred" : "Star sticker");
          toast(nowOn ? "Sticker added to Starred" : "Removed from Starred");
          if (activePackId === STK_STAR_TAB) enhanceStickerPicker();
          return;
        }
        const packBtn = ev.target.closest("[data-v31-pack]");
        if (packBtn) {
          activePackId = packBtn.dataset.v31Pack;
          enhanceStickerPicker();
          return;
        }
        if (ev.target.closest("[data-v31-plus], [data-v31-explore]")) {
          openExplorer((pack) => {
            if (pack && pack.installed) activePackId = pack.id;
            enhanceStickerPicker();
          });
          return;
        }
        if (ev.target.closest("[data-v31-create]")) {
          openCreator((pack) => {
            if (pack && pack.id) activePackId = pack.id;
            enhanceStickerPicker();
          });
          return;
        }
        const stkBtn = ev.target.closest("[data-v31-send-stk]");
        if (stkBtn) {
          sendPackSticker(stkBtn.dataset.u, stkBtn.dataset.t, stkBtn.dataset.pt);
        }
      });
    };
    bindEventsOnce();

    if (q) {
      const seqId = ++searchSeq;
      const localMatches = [];
      const seen = new Set();
      const lower = q.toLowerCase();
      const pushMatch = (s, pt) => {
        if (!s || !s.image_url || seen.has(s.image_url)) return;
        const tag = (s.emoji_tag || "").toLowerCase();
        const title = (pt || s.pack_title || "").toLowerCase();
        if (tag.includes(lower) || title.includes(lower)) {
          seen.add(s.image_url);
          localMatches.push({ image_url: s.image_url, emoji_tag: s.emoji_tag || "", pack_title: pt || s.pack_title || "Sticker" });
        }
      };
      getRecentStickers().forEach((s) => pushMatch(s));
      getFavStickers().forEach((s) => pushMatch(s));
      sortedPacks.forEach((pk) => (pk.stickers || []).forEach((s) => pushMatch(s, pk.title)));

      if (localMatches.length) {
        renderStickerCells(grid, localMatches, "Searching stickers...");
      } else {
        grid.className = "pk-grid v31-stk-grid";
        grid.innerHTML = '<div class="spinner" style="grid-column:1/-1"></div>';
      }

      const res = await stickerApi.search(q, 32);
      if (seqId !== searchSeq || !p.isConnected || p.hidden || p.dataset.tab !== "sticker") return;
      const curQ = ($("#pk-q", p) ? $("#pk-q", p).value : "").trim();
      if (curQ !== q) return;
      const combined = localMatches.slice();
      (res.stickers || []).forEach((s) => {
        if (s && s.image_url && !seen.has(s.image_url)) {
          seen.add(s.image_url);
          combined.push(s);
        }
      });
      renderStickerCells(grid, combined, `No stickers found for "${q}".`);
      return;
    }

    if (activePackId === STK_RECENT_TAB) {
      renderStickerCells(grid, getRecentStickers(), "Stickers you send will appear here instantaneously.");
      return;
    }
    if (activePackId === STK_STAR_TAB) {
      renderStickerCells(grid, getFavStickers(), "Tap the star on any sticker to save it here.");
      return;
    }
    if (activePackId === STK_TREND_TAB) {
      const seqId = ++searchSeq;
      if (trendingCache && trendingCache.stickers.length) {
        renderStickerCells(grid, trendingCache.stickers, "No trending stickers available right now.");
        return;
      }
      grid.className = "pk-grid v31-stk-grid";
      grid.innerHTML = '<div class="spinner" style="grid-column:1/-1"></div>';
      const res = await stickerApi.trending(32);
      if (seqId !== searchSeq || !p.isConnected || p.hidden || p.dataset.tab !== "sticker" || activePackId !== STK_TREND_TAB) return;
      const fallbackInstalled = sortedPacks.flatMap((pk) => (pk.stickers || []).map((s) => ({ ...s, pack_title: pk.title })));
      const items = (res.stickers && res.stickers.length) ? res.stickers : fallbackInstalled;
      renderStickerCells(grid, items, "No trending stickers yet. Tap + to explore or create a pack.");
      return;
    }

    const sel = sortedPacks.find((pk) => pk.id === activePackId) || sortedPacks[0];
    if (sel) {
      renderPackGrid(grid, sel, q);
    } else {
      grid.className = "pk-grid v31-stk-grid";
      grid.innerHTML = '<p class="muted small" style="grid-column:1/-1;padding:12px">No sticker packs yet. Tap + to explore or create.</p>';
    }
  }

  // Hook into picker open & tab switch + LokaBus DOM changes
  if (App.actions) {
    ["pick-toggle", "pk-tab"].forEach((act) => {
      const orig = App.actions[act];
      if (typeof orig === "function") {
        App.actions[act] = function () {
          const out = orig.apply(this, arguments);
          queueMicrotask(() => enhanceStickerPicker());
          return out;
        };
      }
    });
  }
  if (window.LokaBus && typeof window.LokaBus.onDomChange === "function") {
    window.LokaBus.onDomChange(() => {
      const p = $("#picker");
      if (p && !p.hidden && p.dataset.tab === "sticker" && !$(".v31-stk-bar", p)) {
        enhanceStickerPicker();
      }
    });
  }

  if (typeof App.resetChat === "function") {
    const origResetChat = App.resetChat;
    App.resetChat = function () {
      myPacksCache = null;
      trendingCache = null;
      searchCache.clear();
      activePackId = "";
      return origResetChat.apply(this, arguments);
    };
  }

  // -------------------------------------------------------------------
  // 6. Export window.LokaUploader
  // -------------------------------------------------------------------
  window.LokaUploader = {
    upload,
    compressVideo,
    probeVideo,
    requestAiOnDemand,
    stickers: stickerApi,
    renderStickerGrid: (q) => enhanceStickerPicker(q),
    limits: {
      R2_MAX_BYTES,
      B2_MAX_BYTES,
      REEL_MAX_SEC,
    },
    _setAllowIngest: (v) => { allowManualIngest = !!v; },
  };
})();
