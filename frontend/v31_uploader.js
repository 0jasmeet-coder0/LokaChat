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
    if (!file || !file.type || !file.type.startsWith("image/")) return file;
    if (file.type === "image/gif" || (App.isGifFile && App.isGifFile(file))) return file;
    if (mediaType === "sticker" && file.type === "image/webp" && file.size <= 512 * 1024) return file;
    if (App.toWebp) {
      const converted = await App.toWebp(file, { maxEdge: 1600, quality: 0.84 });
      if (converted) return converted;
    }
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        if (!ctx) return resolve(file);
        ctx.drawImage(img, 0, 0, w, h);
        c.toBlob((blob) => {
          if (blob && blob.size > 0 && blob.type === "image/webp" && (file.type !== "image/webp" || scale < 1 || blob.size < file.size)) {
            resolve(new File([blob], (file.name || "image").replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" }));
          } else {
            resolve(file);
          }
        }, "image/webp", 0.84);
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }

  function xhrPut(url, file, contentType, provider, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", url, true);
      xhr.timeout = 25000;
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
      xhr.ontimeout = () => reject(new Error("Upload timed out — please check your connection and try again"));
      xhr.onabort = () => reject(new Error("Upload aborted"));
      xhr.send(file);
    });
  }

  // Cloudinary signed direct upload: multipart POST with live XHR progress.
  // Resolves with the returned secure_url so callers can confirm it via /media/confirm.
  function xhrCloudinaryUpload(presign, file, onProgress) {
    return new Promise((resolve, reject) => {
      const cfg = presign.cloudinary || {};
      const form = new FormData();
      form.append("file", file);
      form.append("api_key", cfg.api_key || "");
      form.append("timestamp", String(cfg.timestamp || ""));
      if (cfg.folder) form.append("folder", cfg.folder);
      if (cfg.public_id) form.append("public_id", cfg.public_id);
      if (cfg.signature) form.append("signature", cfg.signature);

      const xhr = new XMLHttpRequest();
      xhr.open("POST", presign.upload_url, true);
      xhr.timeout = 25000;
      xhr.upload.onprogress = (ev) => {
        if (!ev.lengthComputable) return;
        const frac = ev.loaded / Math.max(1, ev.total);
        emitProgress(onProgress, 38 + frac * 57, {
          stage: "uploading",
          provider: "cloudinary",
          loaded: ev.loaded,
          total: ev.total,
          message: "Uploading...",
        });
      };
      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) {
          reject(new Error(`Cloudinary upload failed (${xhr.status})`));
          return;
        }
        let body = {};
        try {
          body = JSON.parse(xhr.responseText || "{}");
        } catch (e) {
          reject(new Error("Cloudinary returned an invalid response"));
          return;
        }
        const url = body.secure_url || body.url || "";
        if (!url) {
          reject(new Error("Cloudinary did not return a secure_url"));
          return;
        }
        resolve(url);
      };
      xhr.onerror = () => reject(new Error("Network error during Cloudinary upload"));
      xhr.ontimeout = () => reject(new Error("Upload timed out — please check your connection and try again"));
      xhr.onabort = () => reject(new Error("Upload aborted"));
      xhr.send(form);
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

    let confirmedPublicUrl = presign.public_url;
    if (presign.provider === "cloudinary") {
      // Multipart POST direct to Cloudinary; server-predicted URL is replaced by the real secure_url.
      const secureUrl = await xhrCloudinaryUpload(presign, readyFile, onProgress);
      if (secureUrl) confirmedPublicUrl = secureUrl;
    } else if (presign.upload_url) {
      await xhrPut(presign.upload_url, readyFile, finalMime, presign.provider, onProgress);
    } else if (presign.provider === "supabase") {
      emitProgress(onProgress, 55, { stage: "uploading", provider: "supabase", message: "Uploading..." });
      await api.upload(presign.object_key, readyFile, finalMime);
      emitProgress(onProgress, 92, { stage: "uploading", provider: "supabase", message: "Uploading..." });
    } else {
      throw new Error("No upload URL returned by server");
    }

    emitProgress(onProgress, 96, { stage: "confirming", message: "Saving metadata..." });
    const deliveryUrl = App.cdnUrl ? App.cdnUrl(confirmedPublicUrl) : confirmedPublicUrl;
    const confirmed = await api.post("/media/confirm", {
      media_type: kind,
      storage_provider: presign.provider,
      object_key: presign.object_key,
      public_url: deliveryUrl,
      bytes: readyFile.size,
      duration_sec: durationSec,
    }, { timeoutMs: 25000 });

    emitProgress(onProgress, 100, { stage: "done", message: "Complete" });
    return {
      asset: confirmed && confirmed.asset ? confirmed.asset : null,
      provider: presign.provider,
      object_key: presign.object_key,
      public_url: deliveryUrl,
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
  // 5. Full WhatsApp-Style Sticker & GIF Drawer (100% Free, Zero Paywall)
  // -------------------------------------------------------------------
  const STK_ALL_TAB = "__all__";
  const STK_RECENT_TAB = "__recent__";
  const STK_STAR_TAB = "__starred__";
  const STK_TREND_TAB = "__trending__";

  const ICO_CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const ICO_STAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.9z"/></svg>';
  const ICO_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  const ICO_BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H5M11 6l-6 6 6 6"/></svg>';
  const ICO_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg>';
  const ICO_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  const ICO_TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
  const ICO_REORDER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 9h14M5 15h14"/></svg>';
  const ICO_STK_TAB = '<svg class="ic loka-stk-ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3H7a4 4 0 0 0-4 4v10a4 4 0 0 0 4 4h7l7-7V7a4 4 0 0 0-4-4z"/><path d="M14 21v-5a2 2 0 0 1 2-2h5"/><circle cx="9.25" cy="9.75" r="0.75" fill="currentColor" stroke="none"/><circle cx="14.75" cy="9.75" r="0.75" fill="currentColor" stroke="none"/><path d="M8.8 13.4a3.6 3.6 0 0 0 5.4.6"/></svg>';

  const MOODS = [
    { id: "hi", label: "Hi", kw: ["hi", "hello", "hey", "wave", "greet", "namaste", "welcome", "👋"], icon: '<span class="pk-mood-emo" aria-hidden="true">👋</span>' },
    { id: "haha", label: "Haha", kw: ["haha", "lol", "laugh", "funny", "lmao", "rofl", "smile", "😂", "🤣", "😆"], icon: '<span class="pk-mood-emo" aria-hidden="true">😂</span>' },
    { id: "love", label: "Love", kw: ["love", "heart", "kiss", "cute", "adore", "crush", "❤️", "😍", "🥰", "😘", "💕"], icon: '<span class="pk-mood-emo" aria-hidden="true">❤️</span>' },
    { id: "sad", label: "Sad", kw: ["sad", "cry", "sob", "sorry", "miss", "tears", "hurt", "😢", "😭", "🥺", "💔"], icon: '<span class="pk-mood-emo" aria-hidden="true">😢</span>' },
    { id: "wow", label: "Wow", kw: ["wow", "omg", "shock", "amazing", "cool", "mind", "😮", "🤯", "🤩"], icon: '<span class="pk-mood-emo" aria-hidden="true">😮</span>' },
    { id: "fire", label: "Fire", kw: ["fire", "lit", "hot", "🔥", "burn", "flame", "hype", "dope"], icon: '<span class="pk-mood-emo" aria-hidden="true">🔥</span>' },
  ];

  let myPacksCache = null;
  let trendingCache = null;
  const searchCache = new Map();
  let activePackId = STK_ALL_TAB;
  let activeMood = "";
  let manageMode = false;
  const selectedStkMap = new Map(); // image_url -> { image_url, emoji_tag, pack_title }
  let searchSeq = 0;

  const stkUid = () => (App.S && App.S.user && App.S.user.id) || "anon";
  const recentKey = () => `loka_v31_stk_recent:${stkUid()}`;
  const favKey = () => `loka_v31_stk_fav:${stkUid()}`;
  const orderKey = () => `loka_v33_pack_order:${stkUid()}`;
  const extraPacksKey = () => `loka_v33_extra_packs:${stkUid()}`;
  const hiddenPacksKey = () => `loka_v33_hidden_packs:${stkUid()}`;

  function readJsonStore(key, fallback) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "null");
      return parsed !== null ? parsed : fallback;
    } catch (e) { return fallback; }
  }
  function writeJsonStore(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* storage full */ }
  }
  function readStkStore(key) {
    const arr = readJsonStore(key, []);
    return Array.isArray(arr) ? arr.filter((x) => x && x.image_url) : [];
  }
  function getRecentStickers() { return readStkStore(recentKey()); }
  function getFavStickers() { return readStkStore(favKey()); }
  function getPackOrder() {
    const arr = readJsonStore(orderKey(), []);
    return Array.isArray(arr) ? arr : [];
  }
  function setPackOrder(ids) { writeJsonStore(orderKey(), ids); }
  function getExtraPacks() {
    const arr = readJsonStore(extraPacksKey(), []);
    return Array.isArray(arr) ? arr.filter((p) => p && p.id) : [];
  }
  function setExtraPacks(packs) { writeJsonStore(extraPacksKey(), packs); }
  function getHiddenPackIds() {
    const arr = readJsonStore(hiddenPacksKey(), []);
    return Array.isArray(arr) ? arr : [];
  }
  function setHiddenPackIds(ids) { writeJsonStore(hiddenPacksKey(), ids); }

  function recordRecentSticker(item) {
    if (!item || !item.image_url) return;
    const clean = {
      image_url: item.image_url,
      emoji_tag: item.emoji_tag || "",
      pack_title: item.pack_title || "Sticker",
      at: Date.now(),
    };
    const next = [clean, ...getRecentStickers().filter((x) => x.image_url !== clean.image_url)].slice(0, 36);
    writeJsonStore(recentKey(), next);
  }

  function toggleFavSticker(item) {
    if (!item || !item.image_url) return false;
    const cur = getFavStickers();
    const exists = cur.some((x) => x.image_url === item.image_url);
    const next = exists
      ? cur.filter((x) => x.image_url !== item.image_url)
      : [{ image_url: item.image_url, emoji_tag: item.emoji_tag || "", pack_title: item.pack_title || "Sticker", at: Date.now() }, ...cur].slice(0, 60);
    writeJsonStore(favKey(), next);
    return !exists;
  }

  function removeStickersByUrls(urlSet) {
    if (!urlSet || !urlSet.size) return 0;
    const recBefore = getRecentStickers();
    const favBefore = getFavStickers();
    const recNext = recBefore.filter((x) => !urlSet.has(x.image_url));
    const favNext = favBefore.filter((x) => !urlSet.has(x.image_url));
    writeJsonStore(recentKey(), recNext);
    writeJsonStore(favKey(), favNext);
    const extra = getExtraPacks().map((pk) => ({
      ...pk,
      stickers: (pk.stickers || []).filter((s) => !urlSet.has(s.image_url)),
    })).filter((pk) => (pk.stickers || []).length > 0);
    setExtraPacks(extra);
    return (recBefore.length - recNext.length) + (favBefore.length - favNext.length);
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

  const klipyCatsCache = { gifs: null, stickers: null };

  const klipyApi = {
    async gifsTrending(page = 1, perPage = 24) {
      try {
        return await api.get(`/klipy/gifs/trending?page=${page}&per_page=${perPage}`);
      } catch (e) {
        return { items: [], page, per_page: perPage, has_next: false };
      }
    },
    async gifsSearch(q, page = 1, perPage = 24, opts) {
      const term = (q || "").trim();
      if (!term) return klipyApi.gifsTrending(page, perPage);
      try {
        return await api.get(`/klipy/gifs/search?q=${encodeURIComponent(term)}&page=${page}&per_page=${perPage}`, opts);
      } catch (e) {
        if (e && e.name === "AbortError") throw e;
        return { items: [], page, per_page: perPage, has_next: false };
      }
    },
    async gifsCategories() {
      if (klipyCatsCache.gifs) return klipyCatsCache.gifs;
      try {
        const res = await api.get("/klipy/gifs/categories");
        const cats = (res && res.categories) || [];
        if (cats.length) klipyCatsCache.gifs = cats;
        return cats;
      } catch (e) {
        return [];
      }
    },
    async gifsRecent(page = 1, perPage = 24) {
      try {
        return await api.get(`/klipy/gifs/recent?page=${page}&per_page=${perPage}`);
      } catch (e) {
        return { items: [], page, per_page: perPage, has_next: false };
      }
    },
    gifsShare(slug, q = "") {
      if (!slug) return;
      try {
        api.post(`/klipy/gifs/share/${encodeURIComponent(slug)}${q ? `?q=${encodeURIComponent(q)}` : ""}`, {}).catch(() => {});
      } catch (e) { /* fire-and-forget */ }
    },
    async stickersTrending(page = 1, perPage = 24) {
      try {
        return await api.get(`/klipy/stickers/trending?page=${page}&per_page=${perPage}`);
      } catch (e) {
        return { items: [], page, per_page: perPage, has_next: false };
      }
    },
    async stickersSearch(q, page = 1, perPage = 24, opts) {
      const term = (q || "").trim();
      if (!term) return klipyApi.stickersTrending(page, perPage);
      try {
        return await api.get(`/klipy/stickers/search?q=${encodeURIComponent(term)}&page=${page}&per_page=${perPage}`, opts);
      } catch (e) {
        if (e && e.name === "AbortError") throw e;
        return { items: [], page, per_page: perPage, has_next: false };
      }
    },
    async stickersCategories() {
      if (klipyCatsCache.stickers) return klipyCatsCache.stickers;
      try {
        const res = await api.get("/klipy/stickers/categories");
        const cats = (res && res.categories) || [];
        if (cats.length) klipyCatsCache.stickers = cats;
        return cats;
      } catch (e) {
        return [];
      }
    },
    async stickersRecent(page = 1, perPage = 24) {
      try {
        return await api.get(`/klipy/stickers/recent?page=${page}&per_page=${perPage}`);
      } catch (e) {
        return { items: [], page, per_page: perPage, has_next: false };
      }
    },
    stickersShare(slug, q = "") {
      if (!slug) return;
      try {
        api.post(`/klipy/stickers/share/${encodeURIComponent(slug)}${q ? `?q=${encodeURIComponent(q)}` : ""}`, {}).catch(() => {});
      } catch (e) { /* fire-and-forget */ }
    },
  };

  async function giphyGifsSearch(q, page = 1, limit = 24) {
    const kRes = await klipyApi.gifsSearch(q, page, limit);
    const items = (kRes && kRes.items) || [];
    if (items.length || (kRes && kRes.configured !== false)) {
      return {
        items: items.map((g) => ({
          id: g.id,
          slug: g.slug || "",
          url: g.url || g.md_url || g.hd_url || g.preview_url,
          thumb: g.preview_url || g.sm_url || g.xs_url || g.url,
          title: g.title || "GIF",
          mp4_url: g.mp4_url || "",
          has_audio: !!g.has_audio,
          source: "klipy",
        })).filter((x) => x.url),
        has_next: !!(kRes && kRes.has_next),
      };
    }
    const key = (window.LOKA_CONFIG || {}).GIPHY_KEY;
    if (!key) return { items: [], has_next: false };
    try {
      const term = (q || "").trim();
      const offset = Math.max(0, (page - 1) * limit);
      const url = `https://api.giphy.com/v1/gifs/${term ? "search" : "trending"}?api_key=${encodeURIComponent(key)}&limit=${limit}&offset=${offset}&rating=g${term ? "&q=" + encodeURIComponent(term) : ""}`;
      const res = await fetch(url);
      if (!res.ok) return { items: [], has_next: false };
      const { data } = await res.json();
      const out = (data || []).map((g) => ({
        id: g.id,
        slug: "",
        url: g.images && g.images.fixed_height && g.images.fixed_height.url,
        thumb: g.images && g.images.fixed_height_small && g.images.fixed_height_small.url,
        title: g.title || "GIF",
        mp4_url: "",
        has_audio: false,
      })).filter((x) => x.url && x.thumb);
      return { items: out, has_next: false };
    } catch (e) {
      return { items: [], has_next: false };
    }
  }

  // v35.1: the built-in "Loka Stickers" / "Outline" default pack was removed for good.
  function isLegacyDefaultPack(pk) {
    if (!pk) return false;
    const t = String(pk.title || "").trim().toLowerCase();
    if (t === "loka stickers" || t === "outline") return true;
    return !!pk.is_default && !pk.is_creator;
  }

  function mergeAndOrderPacks(apiPacks) {
    const hidden = new Set(getHiddenPackIds());
    const byId = new Map();
    (apiPacks || []).forEach((pk) => {
      if (pk && pk.id && !hidden.has(pk.id) && !isLegacyDefaultPack(pk)) byId.set(pk.id, pk);
    });
    getExtraPacks().forEach((pk) => {
      if (pk && pk.id && !hidden.has(pk.id) && !isLegacyDefaultPack(pk) && !byId.has(pk.id)) byId.set(pk.id, pk);
    });
    const list = Array.from(byId.values());
    const order = getPackOrder();
    const orderIdx = new Map(order.map((id, i) => [id, i]));
    return list.sort((a, b) => {
      const ia = orderIdx.has(a.id) ? orderIdx.get(a.id) : 9999;
      const ib = orderIdx.has(b.id) ? orderIdx.get(b.id) : 9999;
      if (ia !== ib) return ia - ib;
      const ac = a.is_creator ? 1 : 0;
      const bc = b.is_creator ? 1 : 0;
      return bc - ac;
    });
  }

  const stickerApi = {
    explore: (q = "", limit = 30) => api.get(`/stickers/explore?q=${encodeURIComponent(q)}&limit=${limit}`),
    search: async (q = "", limit = 30, page = 1, opts) => {
      const term = String(q || "").trim();
      const ck = `${term.toLowerCase()}|${limit}|${page}`;
      if (searchCache.has(ck)) return searchCache.get(ck);
      let res = null;
      try {
        res = await api.get(`/stickers/search?q=${encodeURIComponent(term)}&limit=${limit}&page=${page}`, opts);
      } catch (e) {
        if (e && e.name === "AbortError") throw e;
        res = { query: term, stickers: [], packs: [] };
      }
      const list = Array.isArray(res && res.stickers) ? res.stickers.slice() : [];
      if (list.length < 10) {
        const kRes = await klipyApi.stickersSearch(term, page, Math.max(12, limit - list.length), opts);
        const seen = new Set(list.map((s) => s.image_url));
        ((kRes && kRes.items) || []).forEach((s) => {
          const u = s.url || s.md_url || s.preview_url;
          if (u && !seen.has(u)) {
            seen.add(u);
            list.push({
              image_url: u,
              preview_url: s.preview_url || s.sm_url || s.xs_url || u,
              emoji_tag: s.title || term || "Sticker",
              pack_title: "Trending Stickers",
              slug: s.slug || "",
              source: "klipy",
            });
          }
        });
      }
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
      if (!force && myPacksCache) return mergeAndOrderPacks(myPacksCache);
      try {
        const res = await api.get("/stickers/mine");
        myPacksCache = (res && res.packs) || [];
      } catch (e) {
        myPacksCache = myPacksCache || [];
      }
      return mergeAndOrderPacks(myPacksCache);
    },
    create: async (payload) => {
      const res = await api.post("/stickers/create", payload);
      myPacksCache = null;
      trendingCache = null;
      searchCache.clear();
      return res;
    },
    install: async (packId, uninstall = false) => {
      if (String(packId).startsWith("stipop-pkg:") || String(packId).startsWith("local-pkg:")) {
        const extra = getExtraPacks();
        const next = uninstall ? extra.filter((p) => p.id !== packId) : extra;
        setExtraPacks(next);
        return { installed: !uninstall, pack_id: packId };
      }
      const hidden = new Set(getHiddenPackIds());
      if (!uninstall && hidden.has(packId)) {
        hidden.delete(packId);
        setHiddenPackIds(Array.from(hidden));
      }
      const res = await api.post(`/stickers/install/${encodeURIComponent(packId)}`, { uninstall: !!uninstall });
      myPacksCache = null;
      return res;
    },
    recent: getRecentStickers,
    starred: getFavStickers,
    toggleStar: toggleFavSticker,
    getMood: () => activeMood,
    setMood: (moodId) => {
      activeMood = activeMood === moodId ? "" : (moodId || "");
      enhanceStickerPicker();
      return activeMood;
    },
    toggleManage: (force) => {
      manageMode = typeof force === "boolean" ? force : !manageMode;
      if (!manageMode) selectedStkMap.clear();
      enhanceStickerPicker();
      return manageMode;
    },
    openExplorer,
    openCreator,
    openSearch,
  };

  function sendPackSticker(imageUrl, tag, packTitle, klipyMeta) {
    recordRecentSticker({ image_url: imageUrl, emoji_tag: tag || "", pack_title: packTitle || "Sticker" });
    const slug = (klipyMeta && klipyMeta.slug) || "";
    if (slug) klipyApi.stickersShare(slug, (klipyMeta && klipyMeta.q) || "");
    if (App.actions && typeof App.actions["pk-gif"] === "function") {
      App.actions["pk-gif"]({ dataset: { u: imageUrl, t: tag || "Sticker", stk: "1", slug } });
      return;
    }
    const comp = $("#composer");
    const chatId = comp && comp.dataset && comp.dataset.id;
    if (chatId && typeof App.sendToChat === "function") {
      const p = $("#picker");
      if (p) p.hidden = true;
      App.sendToChat(chatId, { k: "gif", u: imageUrl, t: tag || "Sticker", stk: 1, ...(slug ? { slug, src: "klipy" } : {}) });
    }
  }

  function sendGifUrl(url, title, klipyMeta) {
    const slug = (klipyMeta && klipyMeta.slug) || "";
    if (slug) klipyApi.gifsShare(slug, (klipyMeta && klipyMeta.q) || "");
    if (App.actions && typeof App.actions["pk-gif"] === "function") {
      App.actions["pk-gif"]({
        dataset: {
          u: url,
          t: title || "GIF",
          slug,
          mp4: (klipyMeta && klipyMeta.mp4_url) || "",
          hasAudio: (klipyMeta && klipyMeta.has_audio) ? "1" : "",
        },
      });
    }
  }

  function stickerMatchesMood(s, packTitle, moodId) {
    if (!moodId) return true;
    const mood = MOODS.find((m) => m.id === moodId);
    if (!mood) return true;
    const hay = `${s.emoji_tag || ""} ${packTitle || s.pack_title || ""}`.toLowerCase();
    return mood.kw.some((k) => hay.includes(k));
  }

  let klipyTrendCache = null;

  function stickerCellHtml(s, fallbackTitle = "Sticker") {
    const url = s.image_url || s.url || "";
    const preview = s.preview_url || url;
    const tag = s.emoji_tag || s.title || "";
    const title = s.pack_title || fallbackTitle;
    const slug = s.slug || "";
    const isSel = selectedStkMap.has(url);
    const cutoutCls = s.is_klipy || s.source === "klipy" ? " klipy-stk-cutout" : "";
    return `<div class="v31-stk-cell${cutoutCls} ${isSel ? "is-sel" : ""}" role="button" tabindex="0" data-v31-send-stk data-u="${esc(url)}" data-t="${esc(tag || title)}" data-pt="${esc(title)}"${slug ? ` data-slug="${esc(slug)}"` : ""} title="${esc(tag || title)}">
      ${manageMode ? `<span class="wa-stk-chk ${isSel ? "on" : ""}" aria-hidden="true">${isSel ? ICO_CHECK : ""}</span>` : ""}
      <img src="${esc(preview)}" alt="${esc(tag || "Sticker")}" loading="lazy">
    </div>`;
  }

  function createTileHtml() {
    if (manageMode) return "";
    return `<button type="button" class="v31-stk-cell wa-stk-create" data-v31-create="1" aria-label="Create sticker">
      <span class="wa-stk-plus">${ICO_PLUS}</span><b>Create<br>sticker</b>
    </button>`;
  }

  function renderStickerCells(grid, stickers, emptyMsg, opts = {}) {
    if (!grid) return;
    grid.className = "pk-grid v31-stk-grid";
    const head = opts.includeCreate ? createTileHtml() : "";
    const body = (stickers || []).map((s) => stickerCellHtml(s, opts.fallbackTitle || "Sticker")).join("");
    grid.innerHTML = (head + body) || `<p class="muted small" style="grid-column:1/-1;padding:16px;text-align:center">${esc(emptyMsg || "No stickers found.")}</p>`;
  }

  function openAddToPackSheet(onDone) {
    const picked = Array.from(selectedStkMap.values());
    if (!picked.length) return;
    const packs = mergeAndOrderPacks(myPacksCache || []);
    const customPacks = packs.filter((pk) => pk.is_creator || String(pk.id).startsWith("local-pkg:"));
    const m = App.modal(`<div class="wa-addpk">
      <div class="wa-addpk-hd">
        <button type="button" class="icon-btn" data-addpk-close aria-label="Close">${ICO_CLOSE}</button>
        <b>Add to sticker pack</b>
      </div>
      <button type="button" class="wa-addpk-row" data-addpk-new>
        <span class="wa-addpk-ic">${ICO_PLUS}</span>
        <span class="grow"><b>New</b></span>
      </button>
      <form class="wa-addpk-newform" data-addpk-form hidden>
        <input type="text" name="title" maxlength="60" placeholder="Pack name..." autocomplete="off" required>
        <button type="submit" class="btn sm primary">Create</button>
      </form>
      <div class="wa-addpk-list">
        ${customPacks.map((pk) => `
          <button type="button" class="wa-addpk-row" data-addpk-id="${esc(pk.id)}">
            <img class="wa-addpk-thumb" src="${esc(pk.cover_url || (pk.stickers && pk.stickers[0] && pk.stickers[0].image_url) || "")}" alt="">
            <span class="grow"><b>${esc(pk.title)}</b></span>
            <span class="muted small">${(pk.stickers || []).length}</span>
          </button>`).join("")}
      </div>
    </div>`, { cls: "sheet11 wa-add-pack-sheet", noFocus: true });

    const newForm = $("[data-addpk-form]", m.el);
    m.el.addEventListener("click", async (ev) => {
      if (ev.target.closest("[data-addpk-close]")) { m.close(); return; }
      if (ev.target.closest("[data-addpk-new]")) {
        newForm.hidden = !newForm.hidden;
        if (!newForm.hidden) { const inp = $("input", newForm); if (inp) inp.focus(); }
        return;
      }
      const row = ev.target.closest("[data-addpk-id]");
      if (row) {
        const pid = row.dataset.addpkId;
        const target = customPacks.find((p) => p.id === pid);
        if (!target) return;
        const merged = (target.stickers || []).slice();
        const seen = new Set(merged.map((s) => s.image_url));
        picked.forEach((s, i) => {
          if (!seen.has(s.image_url)) {
            seen.add(s.image_url);
            merged.push({ id: "stk-" + Date.now() + "-" + i, image_url: s.image_url, emoji_tag: s.emoji_tag || "", sort_order: merged.length });
          }
        });
        if (String(pid).startsWith("local-pkg:")) {
          const extra = getExtraPacks().map((p) => p.id === pid ? { ...p, stickers: merged } : p);
          setExtraPacks(extra);
        } else {
          target.stickers = merged;
          const extra = getExtraPacks();
          if (extra.some((p) => p.id === pid)) setExtraPacks(extra.map((p) => p.id === pid ? { ...p, stickers: merged } : p));
          else setExtraPacks([{ ...target, stickers: merged }, ...extra]);
        }
        toast(`Added to "${target.title}"`);
        m.close();
        if (typeof onDone === "function") onDone();
      }
    });

    if (newForm) {
      newForm.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const title = (newForm.elements.title.value || "").trim();
        if (!title) return;
        const btn = $("button[type=submit]", newForm);
        if (btn) btn.disabled = true;
        try {
          const items = picked.slice(0, 30).map((s, idx) => ({
            image_url: s.image_url,
            emoji_tag: (s.emoji_tag || "").slice(0, 16),
            sort_order: idx,
          }));
          try {
            await stickerApi.create({
              title,
              cover_url: items[0].image_url,
              is_public: true,
              stickers: items,
            });
          } catch (apiErr) {
            const localPk = {
              id: "local-pkg:" + Date.now(),
              title,
              cover_url: items[0].image_url,
              is_public: false,
              is_default: false,
              is_creator: true,
              installed: true,
              creator: { username: (App.S && App.S.user && App.S.user.username) || "you" },
              stickers: items.map((s, i) => ({ ...s, id: "loc-" + i })),
            };
            setExtraPacks([localPk, ...getExtraPacks()]);
          }
          toast(`Created "${title}"`);
          m.close();
          if (typeof onDone === "function") onDone();
        } finally {
          if (btn) btn.disabled = false;
        }
      });
    }
  }

  // -------------------------------------------------------------------
  // Full-Screen "+" Sticker Browser (All | Your stickers) — 100% Free
  // -------------------------------------------------------------------
  function openExplorer(onChanged) {
    const existing = document.querySelector(".wa-stk-browser");
    if (existing) existing.remove();

    let tab = "all"; // "all" | "yours"
    const el = document.createElement("div");
    el.className = "wa-stk-browser";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.innerHTML = `
      <header class="wa-brw-head">
        <button type="button" class="icon-btn" data-brw-close aria-label="Back">${ICO_BACK}</button>
        <h2>Stickers</h2>
        <button type="button" class="wa-brw-create" data-brw-create>${ICO_PLUS}<span>Create</span></button>
      </header>
      <div class="wa-brw-tabs" role="tablist">
        <button type="button" class="wa-brw-tab on" data-brw-tab="all" role="tab" aria-selected="true">All</button>
        <button type="button" class="wa-brw-tab" data-brw-tab="yours" role="tab" aria-selected="false">Your stickers</button>
      </div>
      <div class="wa-brw-body" id="wa-brw-body"><div class="spinner"></div></div>
    `;
    document.body.appendChild(el);

    const bodyEl = $("#wa-brw-body", el);
    const closeBrowser = () => {
      el.remove();
      if (typeof onChanged === "function") onChanged();
    };

    const renderAll = async () => {
      bodyEl.innerHTML = '<div class="spinner"></div>';
      try {
        const res = await stickerApi.explore("", 40);
        if (!el.isConnected || tab !== "all") return;
        const sbPacks = (res && res.packs) || [];
        const stipopPacks = (res && res.stipop_packs) || [];
        const extraInstalled = new Set(getExtraPacks().map((p) => p.id));
        const hidden = new Set(getHiddenPackIds());
        const packs = sbPacks.concat(stipopPacks);
        if (!packs.length) {
          bodyEl.innerHTML = `<div class="wa-brw-empty"><p class="muted small">No sticker packs found yet.</p><button type="button" class="btn sm primary" data-brw-create>+ Create sticker pack</button></div>`;
          return;
        }
        bodyEl.innerHTML = packs.map((p) => {
          const isStipop = p.source === "stipop";
          const isInst = isStipop ? extraInstalled.has(p.id) : (!!p.installed && !hidden.has(p.id));
          const thumbs = (p.stickers || []).slice(0, 5);
          const author = isStipop
            ? ((p.creator && p.creator.display_name) || "Free Pack")
            : (p.is_default ? "Aurora" : "@" + ((p.creator && p.creator.username) || "user"));
          return `<div class="wa-brw-pack" data-pid="${esc(p.id)}">
            <div class="wa-brw-pack-top">
              <div class="wa-brw-pack-meta">
                <b>${esc(p.title)}</b>
                <small>${esc(author)}</small>
              </div>
              <button type="button" class="wa-brw-inst ${isInst ? "on" : ""}"
                data-brw-inst="${esc(p.id)}"
                data-stipop="${isStipop ? esc(p.package_id || "") : ""}"
                data-uninst="${isInst ? "1" : "0"}"
                aria-label="${isInst ? "Installed" : "Install pack"}">
                ${isInst ? ICO_CHECK : ICO_PLUS}
              </button>
            </div>
            <div class="wa-brw-strip">${thumbs.map((s) => `<img src="${esc(s.image_url)}" alt="" loading="lazy">`).join("")}</div>
          </div>`;
        }).join("");
      } catch (e) {
        if (el.isConnected && tab === "all") {
          bodyEl.innerHTML = `<p class="muted small" style="padding:18px">${esc(e.message || "Couldn't load sticker packs")}</p>`;
        }
      }
    };

    const renderYours = async () => {
      bodyEl.innerHTML = '<div class="spinner"></div>';
      const packs = await stickerApi.mine(true);
      if (!el.isConnected || tab !== "yours") return;
      if (!packs.length) {
        bodyEl.innerHTML = `<div class="wa-brw-empty"><p class="muted small">You have no sticker packs yet. Browse the All tab or create your own!</p></div>`;
        return;
      }
      bodyEl.innerHTML = `<div class="wa-brw-yours-list" id="wa-brw-yours-list">
        ${packs.map((p) => {
          const thumbs = (p.stickers || []).slice(0, 5);
          const author = p.is_default ? "Aurora" : (p.creator && p.creator.username ? "@" + p.creator.username : "Custom");
          return `<div class="wa-brw-pack yours" data-ypid="${esc(p.id)}">
            <div class="wa-brw-pack-top">
              <div class="wa-brw-pack-meta">
                <b>${esc(p.title)}</b>
                <small>${esc(author)} · ${(p.stickers || []).length} stickers</small>
              </div>
              <div class="wa-brw-yacts">
                <button type="button" class="wa-brw-ybtn" data-brw-del="${esc(p.id)}" aria-label="Remove pack">${ICO_TRASH}</button>
                <button type="button" class="wa-brw-ybtn wa-brw-drag" data-brw-drag="${esc(p.id)}" aria-label="Reorder pack">${ICO_REORDER}</button>
              </div>
            </div>
            <div class="wa-brw-strip">${thumbs.map((s) => `<img src="${esc(s.image_url)}" alt="" loading="lazy">`).join("")}</div>
          </div>`;
        }).join("")}
      </div>
      <p class="wa-brw-hint">Drag to reorder sticker packs</p>`;

      // Smooth pointer drag-to-reorder on the "=" handle
      const listEl = $("#wa-brw-yours-list", bodyEl);
      if (listEl) {
        let dragRow = null, startY = 0;
        const onMove = (ev) => {
          if (!dragRow) return;
          const y = ev.clientY ?? (ev.touches && ev.touches[0] && ev.touches[0].clientY) ?? startY;
          const dy = y - startY;
          dragRow.style.transform = `translate3d(0,${dy}px,0)`;
          const rows = Array.from(listEl.children).filter((r) => r !== dragRow);
          const dragRect = dragRow.getBoundingClientRect();
          const midY = dragRect.top + dragRect.height / 2;
          for (const r of rows) {
            const rr = r.getBoundingClientRect();
            if (midY < rr.top + rr.height / 2 && dragRow.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_PRECEDING) {
              listEl.insertBefore(dragRow, r);
              startY = y;
              dragRow.style.transform = "";
              break;
            }
            if (midY > rr.top + rr.height / 2 && dragRow.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING) {
              listEl.insertBefore(dragRow, r.nextSibling);
              startY = y;
              dragRow.style.transform = "";
              break;
            }
          }
        };
        const onUp = () => {
          if (!dragRow) return;
          dragRow.classList.remove("dragging");
          dragRow.style.transform = "";
          dragRow = null;
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          const order = Array.from(listEl.children).map((r) => r.dataset.ypid).filter(Boolean);
          setPackOrder(order);
        };
        listEl.addEventListener("pointerdown", (ev) => {
          const handle = ev.target.closest("[data-brw-drag]");
          if (!handle) return;
          ev.preventDefault();
          dragRow = handle.closest("[data-ypid]");
          if (!dragRow) return;
          startY = ev.clientY;
          dragRow.classList.add("dragging");
          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onUp);
        });
      }
    };

    el.addEventListener("click", async (ev) => {
      if (ev.target.closest("[data-brw-close]")) { closeBrowser(); return; }
      if (ev.target.closest("[data-brw-create]")) {
        el.remove();
        openCreator((pack) => {
          if (pack && pack.id) activePackId = STK_ALL_TAB;
          if (typeof onChanged === "function") onChanged(pack);
        });
        return;
      }
      const tabBtn = ev.target.closest("[data-brw-tab]");
      if (tabBtn) {
        tab = tabBtn.dataset.brwTab;
        el.querySelectorAll("[data-brw-tab]").forEach((b) => {
          const on = b.dataset.brwTab === tab;
          b.classList.toggle("on", on);
          b.setAttribute("aria-selected", on ? "true" : "false");
        });
        if (tab === "all") renderAll(); else renderYours();
        return;
      }
      const instBtn = ev.target.closest("[data-brw-inst]");
      if (instBtn) {
        const pid = instBtn.dataset.brwInst;
        const stipopPkg = instBtn.dataset.stipop;
        const uninstall = instBtn.dataset.uninst === "1";
        instBtn.disabled = true;
        try {
          if (stipopPkg) {
            if (uninstall) {
              setExtraPacks(getExtraPacks().filter((p) => p.id !== pid));
              instBtn.dataset.uninst = "0";
              instBtn.classList.remove("on");
              instBtn.innerHTML = ICO_PLUS;
              toast("Removed sticker pack");
            } else {
              const r = await api.get(`/stickers/stipop/${encodeURIComponent(stipopPkg)}`);
              if (r && r.pack) {
                const next = [r.pack, ...getExtraPacks().filter((p) => p.id !== r.pack.id)];
                setExtraPacks(next);
                instBtn.dataset.uninst = "1";
                instBtn.classList.add("on");
                instBtn.innerHTML = ICO_CHECK;
                toast("Sticker pack added");
              }
            }
          } else {
            const res = await stickerApi.install(pid, uninstall);
            const on = !!res.installed;
            instBtn.dataset.uninst = on ? "1" : "0";
            instBtn.classList.toggle("on", on);
            instBtn.innerHTML = on ? ICO_CHECK : ICO_PLUS;
            toast(on ? "Sticker pack added" : "Sticker pack removed");
          }
        } catch (e) {
          fail(e, "Couldn't update sticker pack");
        } finally {
          instBtn.disabled = false;
        }
        return;
      }
      const delBtn = ev.target.closest("[data-brw-del]");
      if (delBtn) {
        const pid = delBtn.dataset.brwDel;
        delBtn.disabled = true;
        try {
          if (String(pid).startsWith("stipop-pkg:") || String(pid).startsWith("local-pkg:")) {
            setExtraPacks(getExtraPacks().filter((p) => p.id !== pid));
          } else {
            try { await stickerApi.install(pid, true); } catch (e) { /* default pack -> hide locally */ }
            const hidden = new Set(getHiddenPackIds());
            hidden.add(pid);
            setHiddenPackIds(Array.from(hidden));
          }
          toast("Sticker pack removed");
          renderYours();
        } finally {
          delBtn.disabled = false;
        }
      }
    });

    renderAll();
  }

  // -------------------------------------------------------------------
  // Full-Screen Search View (<- Find new stickers / <- Search GIFs)
  // -------------------------------------------------------------------
  function openSearch(initialMode = "sticker") {
    const existing = document.querySelector(".wa-stk-search");
    if (existing) existing.remove();

    let mode = initialMode === "gif" ? "gif" : "sticker";
    let srchMood = "";
    let srchCat = "";
    let seq = 0;
    let curPage = 1;
    let hasMore = false;
    let loadingMore = false;

    const el = document.createElement("div");
    el.className = "wa-stk-search";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.innerHTML = `
      <div class="wa-srch-top">
        <div class="wa-srch-pill">
          <button type="button" class="wa-srch-back" data-srch-close aria-label="Back">${ICO_BACK}</button>
          <input type="search" id="wa-srch-q" placeholder="${mode === "gif" ? "Search KLIPY GIFs" : "Search Stickers & Packs"}" autocomplete="off">
          <button type="button" class="wa-srch-clr" data-srch-clear hidden aria-label="Clear">${ICO_CLOSE}</button>
        </div>
        <div class="wa-srch-seg" role="tablist">
          <button type="button" class="${mode === "gif" ? "on" : ""}" data-srch-mode="gif">GIF</button>
          <button type="button" class="${mode === "sticker" ? "on" : ""}" data-srch-mode="sticker">${ICO_STK_TAB}</button>
        </div>
        <div class="wa-srch-cats hscroll" id="wa-srch-cats"></div>
      </div>
      <div class="wa-srch-body" id="wa-srch-body"></div>
      <div class="klipy-attr">Powered by KLIPY</div>
    `;
    document.body.appendChild(el);

    const qInp = $("#wa-srch-q", el);
    const clrBtn = $("[data-srch-clear]", el);
    const bodyEl = $("#wa-srch-body", el);
    const catsEl = $("#wa-srch-cats", el);

    const renderCats = async () => {
      if (!catsEl) return;
      const cats = mode === "gif" ? await klipyApi.gifsCategories() : await klipyApi.stickersCategories();
      if (!el.isConnected || !catsEl.isConnected) return;
      catsEl.innerHTML = (cats || []).slice(0, 16).map((c) => {
        const name = c.name || c.query || "";
        const qVal = c.query || name;
        return `<button type="button" class="pk-cat-pill${srchCat === qVal ? " on" : ""}" data-srch-cat="${esc(qVal)}">${esc(name)}</button>`;
      }).join("");
    };

    const gifTileHtml = (g) => `<button type="button" class="wa-srch-gif" data-srch-send-gif data-u="${esc(g.url)}" data-t="${esc(g.title)}" data-slug="${esc(g.slug || "")}" data-mp4="${esc(g.mp4_url || "")}" data-has-audio="${g.has_audio ? "1" : ""}"><img src="${esc(g.thumb || g.url)}" alt="${esc(g.title || "GIF")}" loading="lazy"></button>`;
    const klipyStkTileHtml = (s) => `<button type="button" class="wa-srch-stk wa-srch-stk-cutout" data-srch-send-stk data-u="${esc(s.url || s.image_url)}" data-t="${esc(s.title || s.emoji_tag || "Sticker")}" data-pt="KLIPY Stickers" data-slug="${esc(s.slug || "")}"><img src="${esc(s.preview_url || s.image_url || s.url)}" alt="${esc(s.title || "Sticker")}" loading="lazy"></button>`;

    const loadMore = async () => {
      if (loadingMore || !hasMore) return;
      const rawQ = (qInp.value || "").trim();
      const term = rawQ || srchCat || srchMood;
      const mySeq = seq;
      loadingMore = true;
      const nextPage = curPage + 1;
      try {
        if (mode === "gif") {
          const res = await giphyGifsSearch(term, nextPage, 24);
          if (!el.isConnected || mySeq !== seq || mode !== "gif") return;
          const grid = $(".wa-srch-gif-grid", bodyEl);
          if (grid && (res.items || []).length) {
            grid.insertAdjacentHTML("beforeend", res.items.map(gifTileHtml).join(""));
          }
          curPage = nextPage;
          hasMore = !!res.has_next;
        } else {
          const res = await klipyApi.stickersSearch(term, nextPage, 24);
          if (!el.isConnected || mySeq !== seq || mode !== "sticker") return;
          const targetGrid = $("#wa-srch-trend", bodyEl) || $("#wa-srch-more", bodyEl);
          const items = (res && res.items) || [];
          if (targetGrid && items.length) {
            targetGrid.insertAdjacentHTML("beforeend", items.map(klipyStkTileHtml).join(""));
          }
          curPage = nextPage;
          hasMore = !!(res && res.has_next);
        }
      } finally {
        loadingMore = false;
      }
    };

    const runSearch = async () => {
      const mySeq = ++seq;
      curPage = 1;
      hasMore = false;
      loadingMore = false;
      const rawQ = (qInp.value || "").trim();
      if (clrBtn) clrBtn.hidden = !rawQ && !srchCat && !srchMood;
      const rawTerm = rawQ || srchCat || (MOODS.find((x) => x.id === srchMood)?.label || srchMood);
      const term = App.normQuery ? App.normQuery(rawTerm) : String(rawTerm || "").trim();

      if (mode === "gif") {
        bodyEl.innerHTML = '<div class="spinner"></div>';
        const res = await giphyGifsSearch(term, 1, 24);
        if (!el.isConnected || mySeq !== seq || mode !== "gif") return;
        const gifs = res.items || [];
        hasMore = !!res.has_next;
        bodyEl.innerHTML = gifs.length
          ? `<div class="wa-srch-gif-grid">${gifs.map(gifTileHtml).join("")}</div>`
          : (App.emptyTeach ? App.emptyTeach({ icon: "gif", title: term ? `No GIFs matched "${String(rawTerm).trim()}"` : "No GIFs found", text: "Try one of these reaction searches:", chips: ["Happy", "Love", "Funny", "Wow", "Dance"], target: "#wa-srch-q" }) : `<p class="muted small" style="padding:24px;text-align:center">No GIFs found${term ? ` for "${esc(term)}"` : ""}.</p>`);
        return;
      }

      const packs = await stickerApi.mine();
      if (!el.isConnected || mySeq !== seq || mode !== "sticker") return;
      const recent = getRecentStickers();
      const favs = getFavStickers();

      if (!term) {
        let html = "";
        if (recent.length) {
          html += `<div class="wa-srch-sec"><h4>Recent</h4><div class="wa-srch-stk-grid">${recent.slice(0, 15).map((s) =>
            `<button type="button" class="wa-srch-stk" data-srch-send-stk data-u="${esc(s.image_url)}" data-t="${esc(s.emoji_tag || "Sticker")}" data-pt="${esc(s.pack_title || "Recent")}"><img src="${esc(s.image_url)}" alt="" loading="lazy"></button>`
          ).join("")}</div></div>`;
        }
        html += `<div class="wa-srch-sec"><h4>Trending Stickers</h4><div class="wa-srch-stk-grid" id="wa-srch-trend"><div class="spinner" style="grid-column:1/-1"></div></div></div>`;
        packs.forEach((pk) => {
          if (!(pk.stickers || []).length) return;
          html += `<div class="wa-srch-sec"><h4>${esc(pk.title)}</h4><div class="wa-srch-stk-grid">${pk.stickers.map((s) =>
            `<button type="button" class="wa-srch-stk" data-srch-send-stk data-u="${esc(s.image_url)}" data-t="${esc(s.emoji_tag || pk.title)}" data-pt="${esc(pk.title)}"><img src="${esc(s.image_url)}" alt="" loading="lazy"></button>`
          ).join("")}</div></div>`;
        });
        bodyEl.innerHTML = html;

        const [kRes, stRes] = await Promise.all([
          klipyApi.stickersTrending(1, 24),
          stickerApi.trending(24),
        ]);
        if (!el.isConnected || mySeq !== seq || mode !== "sticker") return;
        const trEl = $("#wa-srch-trend", bodyEl);
        if (trEl) {
          const kItems = (kRes && kRes.items) || [];
          hasMore = !!(kRes && kRes.has_next);
          const seenTr = new Set();
          let trHtml = "";
          kItems.forEach((s) => {
            const u = s.url || s.image_url;
            if (!u || seenTr.has(u)) return;
            seenTr.add(u);
            trHtml += klipyStkTileHtml(s);
          });
          ((stRes && stRes.stickers) || []).forEach((s) => {
            if (!s.image_url || seenTr.has(s.image_url)) return;
            seenTr.add(s.image_url);
            trHtml += `<button type="button" class="wa-srch-stk" data-srch-send-stk data-u="${esc(s.image_url)}" data-t="${esc(s.emoji_tag || "Sticker")}" data-pt="${esc(s.pack_title || "Trending")}"><img src="${esc(s.image_url)}" alt="" loading="lazy"></button>`;
          });
          trEl.innerHTML = trHtml || '<p class="muted small" style="grid-column:1/-1">No trending stickers right now.</p>';
        }
        return;
      }

      // Query or Mood or Category active -> My stickers + KLIPY / Stipop
      const lower = term.toLowerCase();
      const myHits = [], seen = new Set();
      const pushHit = (s, pt) => {
        if (!s || !s.image_url || seen.has(s.image_url)) return;
        const tag = (s.emoji_tag || "").toLowerCase();
        const title = (pt || s.pack_title || "").toLowerCase();
        const match = srchMood && !rawQ
          ? stickerMatchesMood(s, pt, srchMood)
          : (App.fuzzyMatch ? App.fuzzyMatch(`${tag} ${title}`, rawTerm) : (tag.includes(lower) || title.includes(lower)));
        if (match) {
          seen.add(s.image_url);
          myHits.push({ ...s, pack_title: pt || s.pack_title || "My stickers" });
        }
      };
      recent.forEach((s) => pushHit(s));
      favs.forEach((s) => pushHit(s));
      packs.forEach((pk) => (pk.stickers || []).forEach((s) => pushHit(s, pk.title)));

      bodyEl.innerHTML = `
        ${myHits.length ? `<div class="wa-srch-sec"><h4>My stickers</h4><div class="wa-srch-stk-grid">${myHits.map((s) =>
          `<button type="button" class="wa-srch-stk" data-srch-send-stk data-u="${esc(s.image_url)}" data-t="${esc(s.emoji_tag || "Sticker")}" data-pt="${esc(s.pack_title)}"><img src="${esc(s.image_url)}" alt="" loading="lazy"></button>`
        ).join("")}</div></div>` : ""}
        <div class="wa-srch-sec"><h4>More stickers</h4><div class="wa-srch-stk-grid" id="wa-srch-more"><div class="spinner" style="grid-column:1/-1"></div></div></div>
      `;

      try {
        const [kRes, stRes] = await Promise.all([
          klipyApi.stickersSearch(term, 1, 24, { signal: searchSig }),
          stickerApi.search(term, 24, 1, { signal: searchSig }),
        ]);
        if (!el.isConnected || mySeq !== seq || mode !== "sticker" || (searchSig && searchSig.aborted)) return;
        const moreEl = $("#wa-srch-more", bodyEl);
        if (moreEl) {
          hasMore = !!(kRes && kRes.has_next);
          let moreHtml = "";
          ((kRes && kRes.items) || []).forEach((s) => {
            const u = s.url || s.image_url;
            if (!u || seen.has(u)) return;
            seen.add(u);
            moreHtml += klipyStkTileHtml(s);
          });
          ((stRes && stRes.stickers) || []).forEach((s) => {
            if (!s || !s.image_url || seen.has(s.image_url)) return;
            seen.add(s.image_url);
            moreHtml += `<button type="button" class="wa-srch-stk" data-srch-send-stk data-u="${esc(s.image_url)}" data-t="${esc(s.emoji_tag || "Sticker")}" data-pt="${esc(s.pack_title || "Stickers")}"><img src="${esc(s.image_url)}" alt="" loading="lazy" decoding="async"></button>`;
          });
          moreEl.innerHTML = moreHtml
            || (myHits.length ? "" : (App.emptyTeach ? `<div style="grid-column:1/-1">${App.emptyTeach({ icon: "sticker", title: `No stickers matched "${String(rawTerm).trim()}"`, text: "Search ignores punctuation and handles typos. Try:", chips: ["Happy", "Love", "Haha", "Sad", "Wow"], target: "#wa-srch-q" })}</div>` : `<p class="muted small" style="grid-column:1/-1;padding:18px;text-align:center">No stickers found for "${esc(term)}".</p>`));
        }
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    };

    let debounceT = 0, searchAc = null, searchSig = null;
    const triggerSearch = () => {
      if (searchAc) { try { searchAc.abort(); } catch (_) {} }
      searchAc = new AbortController();
      searchSig = searchAc.signal;
      runSearch();
    };
    qInp.addEventListener("input", () => {
      srchCat = "";
      el.querySelectorAll("[data-srch-cat]").forEach((b) => b.classList.remove("on"));
      clearTimeout(debounceT);
      debounceT = setTimeout(triggerSearch, 300);
    });
    bodyEl.addEventListener("scroll", () => {
      if (bodyEl.scrollTop + bodyEl.clientHeight >= bodyEl.scrollHeight - 240) loadMore();
    }, { passive: true });

    el.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-srch-close]")) { el.remove(); return; }
      if (ev.target.closest("[data-srch-clear]")) {
        qInp.value = "";
        srchMood = "";
        srchCat = "";
        el.querySelectorAll("[data-srch-mood], [data-srch-cat]").forEach((b) => b.classList.remove("on"));
        runSearch();
        qInp.focus();
        return;
      }
      const modeBtn = ev.target.closest("[data-srch-mode]");
      if (modeBtn) {
        mode = modeBtn.dataset.srchMode;
        srchCat = "";
        el.querySelectorAll("[data-srch-mode]").forEach((b) => b.classList.toggle("on", b.dataset.srchMode === mode));
        qInp.placeholder = mode === "gif" ? "Search KLIPY GIFs" : "Search Stickers & Packs";
        renderCats();
        runSearch();
        return;
      }
      const moodBtn = ev.target.closest("[data-srch-mood]");
      if (moodBtn) {
        const m = moodBtn.dataset.srchMood;
        srchMood = srchMood === m ? "" : m;
        srchCat = "";
        el.querySelectorAll("[data-srch-mood]").forEach((b) => b.classList.toggle("on", b.dataset.srchMood === srchMood));
        el.querySelectorAll("[data-srch-cat]").forEach((b) => b.classList.remove("on"));
        qInp.value = srchMood ? (MOODS.find((x) => x.id === srchMood)?.label || srchMood) : "";
        runSearch();
        return;
      }
      const catBtn = ev.target.closest("[data-srch-cat]");
      if (catBtn) {
        const cq = catBtn.dataset.srchCat || "";
        srchCat = srchCat === cq ? "" : cq;
        srchMood = "";
        el.querySelectorAll("[data-srch-cat]").forEach((b) => b.classList.toggle("on", b.dataset.srchCat === srchCat));
        el.querySelectorAll("[data-srch-mood]").forEach((b) => b.classList.remove("on"));
        qInp.value = srchCat;
        runSearch();
        return;
      }
      const stkBtn = ev.target.closest("[data-srch-send-stk]");
      if (stkBtn) {
        const qTerm = (qInp.value || "").trim() || srchCat || srchMood;
        el.remove();
        sendPackSticker(stkBtn.dataset.u, stkBtn.dataset.t, stkBtn.dataset.pt, { slug: stkBtn.dataset.slug || "", q: qTerm });
        return;
      }
      const gifBtn = ev.target.closest("[data-srch-send-gif]");
      if (gifBtn) {
        const qTerm = (qInp.value || "").trim() || srchCat || srchMood;
        el.remove();
        sendGifUrl(gifBtn.dataset.u, gifBtn.dataset.t, {
          slug: gifBtn.dataset.slug || "",
          mp4_url: gifBtn.dataset.mp4 || "",
          has_audio: gifBtn.dataset.hasAudio === "1",
          q: qTerm,
        });
      }
    });

    renderCats();
    runSearch();
    setTimeout(() => { if (qInp.isConnected) qInp.focus(); }, 40);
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
          <input type="text" data-draft-tag="${idx}" maxlength="16" placeholder="Tag (e.g. Haha)">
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

  function syncEditHeader(p) {
    const editBar = $(".wa-stk-editbar", p);
    const tabsBar = $(".pk-tabs", p);
    const moodsBar = $(".pk-moods", p);
    const oldBar = $(".v31-stk-bar", p);
    if (oldBar) oldBar.remove();
    p.classList.toggle("is-editing", manageMode);
    if (tabsBar) tabsBar.hidden = manageMode;
    if (moodsBar) moodsBar.hidden = manageMode;
    if (!manageMode) {
      if (editBar) editBar.remove();
      return;
    }
    const cnt = selectedStkMap.size;
    let eb = editBar;
    if (!eb) {
      eb = document.createElement("div");
      eb.className = "wa-stk-editbar";
      if (tabsBar) tabsBar.after(eb);
      else p.prepend(eb);
    }
    eb.innerHTML = `
      <button type="button" class="icon-btn" data-v31-edit-exit aria-label="Exit edit">${ICO_CLOSE}</button>
      <b class="wa-stk-edit-title">${cnt ? `${cnt} selected` : "Edit"}</b>
      <span class="grow"></span>
      <button type="button" class="wa-stk-edit-act" data-v31-edit-add ${cnt ? "" : "disabled"} aria-label="Add to sticker pack">${ICO_PLUS}</button>
      <button type="button" class="wa-stk-edit-act" data-v31-edit-del ${cnt ? "" : "disabled"} aria-label="Delete selected">${ICO_TRASH}</button>
    `;
  }

  // v35.1: clean bottom dock inside the Sticker tab — Recent | Fav | your packs | +
  function stickerDockHtml(packs) {
    const chips = [];
    chips.push(`<button type="button" class="v31-dock-chip ${activePackId === STK_RECENT_TAB ? "on" : ""}" data-stk-dock="recent" aria-label="Recent stickers">${ICO_CLOCK}<span>Recent</span></button>`);
    chips.push(`<button type="button" class="v31-dock-chip ${activePackId === STK_STAR_TAB ? "on" : ""}" data-stk-dock="fav" aria-label="Favourite stickers">${ICO_STAR}<span>Fav</span></button>`);
    (packs || []).forEach((pk) => {
      if (!pk || !pk.id || !(pk.stickers || []).length) return;
      const cover = pk.cover_url || (pk.stickers[0] && pk.stickers[0].image_url) || "";
      chips.push(`<button type="button" class="v31-dock-chip v31-dock-pack ${activePackId === pk.id ? "on" : ""}" data-stk-dock="pack" data-pack-id="${esc(pk.id)}" aria-label="${esc(pk.title)}">${cover ? `<img src="${esc(cover)}" alt="" loading="lazy">` : ""}<span>${esc(pk.title)}</span></button>`);
    });
    return `<div class="v31-dock-scroll">${chips.join("")}</div>
      <button type="button" class="v31-dock-add" data-stk-dock="add" aria-label="Create sticker pack">${ICO_PLUS}</button>`;
  }

  function renderStickerDock(p, packs) {
    if (!p) return;
    const grid = $("#pk-grid", p);
    if (!grid) return;
    let dock = $("#v31-stk-dock", p);
    if (!dock) {
      dock = document.createElement("div");
      dock.id = "v31-stk-dock";
      dock.className = "v31-stk-dock";
      dock.setAttribute("role", "group");
      dock.setAttribute("aria-label", "Sticker packs");
      grid.after(dock);
    }
    const html = stickerDockHtml(packs);
    if (dock._h !== html) { dock._h = html; dock.innerHTML = html; }
    dock.hidden = !!manageMode;
  }

  async function enhanceStickerPicker(query) {
    const p = $("#picker");
    if (!p || p.hidden || p.dataset.tab !== "sticker") return;
    const grid = $("#pk-grid", p);
    if (!grid) return;

    syncEditHeader(p);

    if (grid.dataset.v31Loading === "1") return;
    let packs = myPacksCache ? mergeAndOrderPacks(myPacksCache) : null;
    if (!packs) {
      grid.dataset.v31Loading = "1";
      grid.innerHTML = '<div class="spinner" style="grid-column:1/-1"></div>';
      try {
        packs = await stickerApi.mine();
      } catch (e) {
        packs = [];
      } finally {
        grid.dataset.v31Loading = "0";
      }
    }
    if (!p.isConnected || p.hidden || p.dataset.tab !== "sticker") return;

    const qInput = $("#pk-q", p);
    const q = (typeof query === "string" ? query : (qInput ? qInput.value : "")).trim();

    renderStickerDock(p, packs);

    const bindEventsOnce = () => {
      if (p.dataset.v31Bound) return;
      p.dataset.v31Bound = "1";

      // Long-press on sticker cell to Star/Unstar ("Touch and hold a sticker to add to Favourites")
      let lpTimer = 0, lpFired = false;
      p.addEventListener("touchstart", (ev) => {
        if (manageMode) return;
        const cell = ev.target.closest("[data-v31-send-stk]");
        if (!cell) return;
        lpFired = false;
        clearTimeout(lpTimer);
        lpTimer = setTimeout(() => {
          lpFired = true;
          const nowOn = toggleFavSticker({
            image_url: cell.dataset.u,
            emoji_tag: cell.dataset.t || "",
            pack_title: cell.dataset.pt || "Sticker",
          });
          toast(nowOn ? "Added to Starred" : "Removed from Starred");
        }, 420);
      }, { passive: true });
      ["touchend", "touchcancel", "touchmove"].forEach((eName) => p.addEventListener(eName, () => clearTimeout(lpTimer), { passive: true }));

      p.addEventListener("click", (ev) => {
        if (lpFired) { lpFired = false; return; }
        const dockBtn = ev.target.closest("[data-stk-dock]");
        if (dockBtn) {
          const kind = dockBtn.dataset.stkDock;
          if (kind === "add") {
            openCreator((pack) => {
              if (pack && pack.id) activePackId = pack.id;
              enhanceStickerPicker();
            });
            return;
          }
          const nextId = kind === "recent" ? STK_RECENT_TAB : kind === "fav" ? STK_STAR_TAB : dockBtn.dataset.packId;
          activePackId = activePackId === nextId ? STK_ALL_TAB : nextId;
          enhanceStickerPicker();
          return;
        }
        if (ev.target.closest("[data-v31-edit-exit]")) {
          manageMode = false;
          selectedStkMap.clear();
          enhanceStickerPicker();
          return;
        }
        if (ev.target.closest("[data-v31-edit-add]")) {
          openAddToPackSheet(() => {
            manageMode = false;
            selectedStkMap.clear();
            enhanceStickerPicker();
          });
          return;
        }
        if (ev.target.closest("[data-v31-edit-del]")) {
          const urls = new Set(selectedStkMap.keys());
          const removed = removeStickersByUrls(urls);
          selectedStkMap.clear();
          toast(removed ? `Removed ${removed} sticker${removed === 1 ? "" : "s"}` : "Removed from selection");
          enhanceStickerPicker();
          return;
        }
        if (ev.target.closest("[data-v31-plus], [data-v31-explore]")) {
          openExplorer(() => {
            enhanceStickerPicker();
          });
          return;
        }
        if (ev.target.closest("[data-v31-create]")) {
          openCreator((pack) => {
            if (pack && pack.id) activePackId = STK_ALL_TAB;
            enhanceStickerPicker();
          });
          return;
        }
        const stkBtn = ev.target.closest("[data-v31-send-stk]");
        if (stkBtn) {
          if (manageMode) {
            const url = stkBtn.dataset.u;
            if (selectedStkMap.has(url)) selectedStkMap.delete(url);
            else selectedStkMap.set(url, { image_url: url, emoji_tag: stkBtn.dataset.t || "", pack_title: stkBtn.dataset.pt || "Sticker" });
            const chk = $(".wa-stk-chk", stkBtn);
            const nowOn = selectedStkMap.has(url);
            stkBtn.classList.toggle("is-sel", nowOn);
            if (chk) { chk.classList.toggle("on", nowOn); chk.innerHTML = nowOn ? ICO_CHECK : ""; }
            syncEditHeader(p);
            return;
          }
          const slug = stkBtn.dataset.slug || "";
          const curQ = ($("#pk-q", p) && $("#pk-q", p).value || "").trim();
          sendPackSticker(stkBtn.dataset.u, stkBtn.dataset.t, stkBtn.dataset.pt, slug ? { slug, q: curQ } : undefined);
        }
      });
    };
    bindEventsOnce();

    // Mood filter or text query active: combine Recent + Starred + Loka Stickers + installed packs + KLIPY cutout stickers
    if (activeMood || q) {
      const seqId = ++searchSeq;
      const rawTerm = q || (MOODS.find((m) => m.id === activeMood)?.label || activeMood);
      const term = App.normQuery ? App.normQuery(rawTerm) : String(rawTerm || "").trim();
      const localMatches = [];
      const seen = new Set();
      const lower = term.toLowerCase();
      const pushMatch = (s, pt) => {
        if (!s || !s.image_url || seen.has(s.image_url)) return;
        const ok = activeMood && !q
          ? stickerMatchesMood(s, pt, activeMood)
          : (App.fuzzyMatch ? App.fuzzyMatch(`${s.emoji_tag || ""} ${pt || s.pack_title || ""}`, rawTerm) : ((s.emoji_tag || "").toLowerCase().includes(lower) || (pt || s.pack_title || "").toLowerCase().includes(lower)));
        if (ok) {
          seen.add(s.image_url);
          localMatches.push({ image_url: s.image_url, emoji_tag: s.emoji_tag || "", pack_title: pt || s.pack_title || "Sticker" });
        }
      };
      getRecentStickers().forEach((s) => pushMatch(s));
      getFavStickers().forEach((s) => pushMatch(s));
      packs.forEach((pk) => (pk.stickers || []).forEach((s) => pushMatch(s, pk.title)));

      if (localMatches.length) {
        renderStickerCells(grid, localMatches, "Searching stickers...", { includeCreate: false });
      } else {
        grid.className = "pk-grid v31-stk-grid";
        grid.innerHTML = '<div class="spinner" style="grid-column:1/-1"></div>';
      }

      const res = await stickerApi.search(term || rawTerm, 36);
      if (seqId !== searchSeq || !p.isConnected || p.hidden || p.dataset.tab !== "sticker") return;
      const combined = localMatches.slice();
      (res.stickers || []).forEach((s) => {
        if (s && s.image_url && !seen.has(s.image_url)) {
          seen.add(s.image_url);
          combined.push({ ...s, is_klipy: s.source === "klipy" || s.pack_title === "Trending Stickers" });
        }
      });
      if (!combined.length && App.emptyTeach) {
        grid.className = "pk-grid v31-stk-grid";
        grid.innerHTML = App.emptyTeach({ icon: "sticker", title: `No stickers matched "${String(rawTerm || "").trim()}"`, text: "Try a mood or emotion keyword:", chips: ["Happy", "Love", "Haha", "Wow", "Sad"], target: "#pk-q" });
        return;
      }
      renderStickerCells(grid, combined, `No stickers found for "${term || rawTerm}".`, { includeCreate: false });
      return;
    }

    // Unified Sticker grid: dock-selected view (Recent / Fav / one pack) or everything
    grid.className = "pk-grid v31-stk-grid";
    grid.dataset.v35Ready = "1";
    const recent = getRecentStickers();
    const seenUrls = new Set();
    const secHd = (id, label) => `<div class="wa-stk-sec-hd" data-stk-sec="${esc(id)}"><span>${esc(label)}</span></div>`;
    const cellsFor = (list, title) => (list || []).map((s) => {
      if (s.image_url) seenUrls.add(s.image_url);
      return stickerCellHtml(title ? { ...s, pack_title: title } : s, title || "Sticker");
    }).join("");
    const emptyNote = (msg) => `<p class="muted small" style="grid-column:1/-1;padding:16px;text-align:center">${esc(msg)}</p>`;

    if (activePackId === STK_RECENT_TAB || activePackId === STK_STAR_TAB) {
      const isRecent = activePackId === STK_RECENT_TAB;
      const list = isRecent ? recent : getFavStickers();
      grid.innerHTML = createTileHtml() + (list.length
        ? secHd(isRecent ? "__recent__" : "__starred__", isRecent ? "Recent" : "Favourites") + cellsFor(list, isRecent ? "Recent" : "Favourite")
        : emptyNote(isRecent ? "No recent stickers yet — send one and it lands here." : "No favourites yet — touch and hold a sticker to add it here."));
      return;
    }
    const singlePack = packs.find((pk) => pk.id === activePackId);
    if (singlePack) {
      const stks = singlePack.stickers || [];
      grid.innerHTML = createTileHtml() + (stks.length
        ? secHd(singlePack.id, singlePack.title) + cellsFor(stks, singlePack.title)
        : emptyNote("This pack is empty."));
      return;
    }

    let html = createTileHtml();
    if (recent.length) {
      html += secHd("__recent__", "Recent");
      html += cellsFor(recent, "Recent");
    }
    packs.forEach((pk) => {
      const stks = pk.stickers || [];
      if (!stks.length) return;
      html += secHd(pk.id, pk.title);
      html += cellsFor(stks, pk.title);
    });

    const paintKlipyCutouts = (items) => {
      const list = (items || []).filter((s) => {
        const u = s && (s.url || s.image_url);
        return u && !seenUrls.has(u);
      });
      if (!list.length) return "";
      return `<div class="wa-stk-sec-hd" data-stk-sec="__klipy__"><span>Stickers</span></div>`
        + list.map((s) => {
          const u = s.url || s.image_url;
          seenUrls.add(u);
          return stickerCellHtml({
            image_url: u,
            preview_url: s.preview_url || s.sm_url || s.xs_url || u,
            emoji_tag: s.title || "Sticker",
            pack_title: "KLIPY Stickers",
            slug: s.slug || "",
            is_klipy: true,
          }, "KLIPY Stickers");
        }).join("");
    };

    if (klipyTrendCache && klipyTrendCache.length) {
      html += paintKlipyCutouts(klipyTrendCache);
      grid.innerHTML = html;
      return;
    }

    grid.innerHTML = html;
    const seqId = ++searchSeq;
    klipyApi.stickersTrending(1, 24).then((res) => {
      const items = (res && res.items) || [];
      if (items.length) klipyTrendCache = items;
      if (seqId !== searchSeq || !p.isConnected || p.hidden || p.dataset.tab !== "sticker" || !grid.isConnected) return;
      const qNow = (($("#pk-q", p) && $("#pk-q", p).value) || "").trim();
      if (activeMood || qNow) return;
      const extra = paintKlipyCutouts(items);
      if (extra) grid.insertAdjacentHTML("beforeend", extra);
    }).catch(() => {});
  }

  // Hook into picker open & tab switch + LokaBus DOM changes
  if (App.actions) {
    ["pick-toggle", "pk-tab"].forEach((act) => {
      const orig = App.actions[act];
      if (typeof orig === "function") {
        App.actions[act] = function () {
          manageMode = false;
          selectedStkMap.clear();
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
      const g = p && $("#pk-grid", p);
      if (p && !p.hidden && p.dataset.tab === "sticker" && g && g.dataset.v35Ready !== "1") {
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
      activePackId = STK_ALL_TAB;
      activeMood = "";
      manageMode = false;
      selectedStkMap.clear();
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
    klipy: klipyApi,
    renderStickerGrid: (q) => enhanceStickerPicker(q),
    limits: {
      R2_MAX_BYTES,
      B2_MAX_BYTES,
      REEL_MAX_SEC,
    },
    _setAllowIngest: (v) => { allowManualIngest = !!v; },
  };
})();
