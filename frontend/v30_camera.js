/* LokaChat v30: Full-Screen Instagram Camera + POST | STORY | INSTANTS + Restyle WebGL Effects */
(function () {
  "use strict";
  const App = window.App, S = App && App.S, api = window.LokaApi;
  if (!App || !api) return;
  const { $, $$, esc, toast, fail } = App;

  const ICONS = {
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3l4 4-4 4M4 7h16M8 21l-4-4 4-4M20 17H4"/></svg>',
    flashOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 9 8.5m4.5 2L20 10h-5l1-8z" opacity=".55"/><path d="M11 14 4 14l7-8.5M12 22l2.5-6.5"/><path d="m3 3 18 18"/></svg>',
    flashOn: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 10-12h-7z"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    aa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19 8.5 5 13 19M5.5 14.5h6"/><path d="M16 14.5c0-2 1.2-3 2.8-3 1.5 0 2.2.9 2.2 2.4V19M21 15.5c-2.8 0-4.5.8-4.5 2.1 0 1 .9 1.6 2 1.6 1.2 0 2.2-.7 2.5-1.7"/></svg>',
    boom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M18.18 8a4 4 0 1 1-5.66 5.66L11.48 12.6a4 4 0 1 0-5.66 5.66 4 4 0 0 0 5.66-5.66l1.04-1.06A4 4 0 0 1 18.18 8z"/></svg>',
    wand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 4.5 5 5L8 21 3 21l0-5L14.5 4.5z"/><path d="m12 7 5 5M5 3v4M3 5h4M19 15v4M17 17h4"/></svg>',
    layout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 3v18M12 12h9"/></svg>',
    handsFree: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><rect x="9" y="9" width="6" height="6" rx="1.2" fill="currentColor"/></svg>',
    chevDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    chevUp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>',
    flip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10a9 9 0 0 0-15.5-5.3L3 7"/><path d="M3 3v4h4"/><path d="M3 14a9 9 0 0 0 15.5 5.3L21 17"/><path d="M21 21v-4h-4"/></svg>',
    gallery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
  };

  // ============================================================ Restyle Shaders / Filters Catalog (Screenshot 3)
  const CATEGORIES = ["For You", "Spotlight", "Personalized", "Film Effects", "Lighting"];

  // Shader param vector descriptions baked uniformly into WebGL + 2D fallback
  const EFFECTS = [
    { id: "normal", name: "Original", cats: ["For You"], p: { contrast: 1, sat: 1, warm: 0, bright: 0, blur: 0, sharp: 0, scribble: 0, mono: 0, rim: 0, grain: 0, vig: 0, glow: [0, 0, 0], sh: [0, 0, 0] } },
    { id: "dusk", name: "Dusk", cats: ["For You", "Film Effects", "Lighting"], p: { contrast: 1.14, sat: 1.24, warm: -0.06, bright: -0.03, blur: 0.15, sharp: 0.1, scribble: 0, mono: 0, rim: 0.12, grain: 0.04, vig: 0.34, glow: [0.22, 0.06, 0.28], sh: [0.08, 0.02, 0.14] } },
    { id: "blurry_blues", name: "Blurry blues", cats: ["For You", "Spotlight", "Film Effects"], p: { contrast: 1.18, sat: 0.52, warm: -0.26, bright: 0.02, blur: 0.65, sharp: 0, scribble: 0, mono: 0, rim: 0.18, grain: 0.03, vig: 0.32, glow: [0.06, 0.18, 0.34], sh: [0.01, 0.06, 0.16] } },
    { id: "rim_light", name: "Rim light", cats: ["For You", "Lighting", "Spotlight"], p: { contrast: 1.16, sat: 1.12, warm: 0.16, bright: 0.01, blur: 0.1, sharp: 0.15, scribble: 0, mono: 0, rim: 0.58, grain: 0.02, vig: 0.38, glow: [0.36, 0.24, 0.06], sh: [0.05, 0.03, 0.01] } },
    { id: "dramatic", name: "Dramatic", cats: ["For You", "Spotlight", "Film Effects"], p: { contrast: 1.32, sat: 0.88, warm: -0.05, bright: -0.06, blur: 0, sharp: 0.35, scribble: 0, mono: 0, rim: 0.08, grain: 0.05, vig: 0.44, glow: [0.08, 0.1, 0.1], sh: [0.01, 0.03, 0.04] } },
    { id: "warm_light", name: "Warm light", cats: ["For You", "Lighting", "Personalized"], p: { contrast: 1.08, sat: 1.26, warm: 0.28, bright: 0.05, blur: 0.18, sharp: 0, scribble: 0, mono: 0, rim: 0.22, grain: 0.02, vig: 0.22, glow: [0.34, 0.22, 0.08], sh: [0.1, 0.05, 0.01] } },
    { id: "super_hd", name: "Super HD", cats: ["For You", "Personalized"], p: { contrast: 1.2, sat: 1.22, warm: 0.02, bright: 0.02, blur: 0, sharp: 0.85, scribble: 0, mono: 0, rim: 0.05, grain: 0, vig: 0.12, glow: [0.04, 0.04, 0.05], sh: [0, 0, 0] } },
    { id: "scribble", name: "Scribble", cats: ["For You", "Spotlight", "Personalized"], p: { contrast: 1.15, sat: 1.08, warm: 0.04, bright: 0.01, blur: 0, sharp: 0.25, scribble: 1.0, mono: 0, rim: 0, grain: 0.03, vig: 0.15, glow: [0.02, 0.02, 0.02], sh: [0, 0, 0] } },
    { id: "bw_rim_light", name: "B-W rim light", cats: ["For You", "Lighting", "Spotlight"], p: { contrast: 1.38, sat: 0, warm: 0, bright: -0.04, blur: 0.08, sharp: 0.3, scribble: 0, mono: 1, rim: 0.72, grain: 0.05, vig: 0.48, glow: [0.24, 0.24, 0.26], sh: [0, 0, 0] } },
    { id: "lofi_dusk", name: "Lofi dusk", cats: ["For You", "Film Effects", "Personalized"], p: { contrast: 1.12, sat: 0.96, warm: 0.14, bright: 0.02, blur: 0.32, sharp: 0, scribble: 0, mono: 0, rim: 0.34, grain: 0.11, vig: 0.36, glow: [0.3, 0.2, 0.08], sh: [0.08, 0.06, 0.02] } },
    { id: "halation_35", name: "Halation 35mm", cats: ["Film Effects", "Spotlight"], p: { contrast: 1.18, sat: 1.1, warm: 0.18, bright: 0, blur: 0.22, sharp: 0.2, scribble: 0, mono: 0, rim: 0.36, grain: 0.1, vig: 0.3, glow: [0.34, 0.1, 0.05], sh: [0.06, 0.02, 0.01] } },
    { id: "neon_cyan", name: "Cyber cyan", cats: ["Spotlight", "Lighting"], p: { contrast: 1.24, sat: 1.25, warm: -0.22, bright: 0, blur: 0.12, sharp: 0.3, scribble: 0, mono: 0, rim: 0.42, grain: 0.03, vig: 0.35, glow: [0.04, 0.26, 0.36], sh: [0.04, 0.02, 0.18] } },
  ];

  const CREATE_BGS = [
    ["#FF3B6B", "#7C3AED"],
    ["#0EA5E9", "#1E1B4B"],
    ["#F59E0B", "#E11D48"],
    ["#10B981", "#0F172A"],
    ["#18181B", "#334155"],
  ];

  // ============================================================ WebGL Real-Time LUT + Edge Shader
  const VS_SRC = `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() {
      v_uv = a_pos * 0.5 + 0.5;
      v_uv.y = 1.0 - v_uv.y;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const FS_SRC = `
    precision mediump float;
    uniform sampler2D u_tex;
    uniform vec2 u_texel;
    uniform float u_time;
    uniform float u_mirror;
    uniform float u_contrast;
    uniform float u_sat;
    uniform float u_warm;
    uniform float u_bright;
    uniform float u_blur;
    uniform float u_sharp;
    uniform float u_scribble;
    uniform float u_mono;
    uniform float u_rim;
    uniform float u_grain;
    uniform float u_vig;
    uniform vec3 u_glow;
    uniform vec3 u_sh;
    varying vec2 v_uv;

    float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }

    void main() {
      vec2 uv = vec2(u_mirror > 0.5 ? 1.0 - v_uv.x : v_uv.x, v_uv.y);
      vec3 col = texture2D(u_tex, uv).rgb;
      vec2 d = u_texel * (1.2 + u_blur * 4.5);

      vec3 n = texture2D(u_tex, uv + vec2(0.0, -d.y)).rgb;
      vec3 s = texture2D(u_tex, uv + vec2(0.0, d.y)).rgb;
      vec3 e = texture2D(u_tex, uv + vec2(d.x, 0.0)).rgb;
      vec3 w = texture2D(u_tex, uv + vec2(-d.x, 0.0)).rgb;
      vec3 blurC = (col * 2.0 + n + s + e + w) / 6.0;

      if (u_blur > 0.01) {
        vec3 hBlur = (texture2D(u_tex, uv + vec2(u_texel.x * 5.0 * u_blur, 0.0)).rgb
                    + texture2D(u_tex, uv - vec2(u_texel.x * 5.0 * u_blur, 0.0)).rgb + blurC) / 3.0;
        col = mix(col, hBlur, clamp(u_blur * 0.72, 0.0, 0.85));
      }
      if (u_sharp > 0.01) {
        col = clamp(col + (col - blurC) * (u_sharp * 1.45), 0.0, 1.0);
      }

      // Edge magnitude for Rim Light & Scribble
      vec2 eStep = u_texel * 2.0;
      float lN = luma(texture2D(u_tex, uv + vec2(0.0, -eStep.y)).rgb);
      float lS = luma(texture2D(u_tex, uv + vec2(0.0, eStep.y)).rgb);
      float lE = luma(texture2D(u_tex, uv + vec2(eStep.x, 0.0)).rgb);
      float lW = luma(texture2D(u_tex, uv + vec2(-eStep.x, 0.0)).rgb);
      float edge = clamp(sqrt(pow(lE - lW, 2.0) + pow(lS - lN, 2.0)) * 3.2, 0.0, 1.0);

      // Color grading: brightness, contrast, temperature, saturation, split tone
      col += u_bright;
      col = (col - 0.5) * u_contrast + 0.5;
      col.r += u_warm * 0.14;
      col.b -= u_warm * 0.14;
      float lm = luma(col);
      col = mix(vec3(lm), col, u_sat);
      col = mix(col + u_sh, col, smoothstep(0.0, 0.55, lm));
      col += u_glow * smoothstep(0.45, 1.0, lm);

      if (u_rim > 0.01) {
        vec3 rimTint = u_mono > 0.5 ? vec3(1.0) : mix(vec3(1.0, 0.85, 0.55), vec3(1.0), 0.35);
        float rimGlow = pow(edge, 1.25) * u_rim * (0.4 + 0.8 * smoothstep(0.25, 0.9, lm));
        col += rimTint * rimGlow;
        if (u_mono > 0.5) {
          col = mix(col * 0.78, col, smoothstep(0.18, 0.85, lm + edge * 0.6));
        }
      }

      if (u_mono > 0.5) {
        float ml = luma(col);
        col = vec3(ml);
      }

      if (u_scribble > 0.5) {
        float jitter = hash(floor(uv * 160.0) + floor(u_time * 8.0)) * 0.18;
        float outline = smoothstep(0.32, 0.58, edge + jitter * 0.45);
        col = mix(col, vec3(0.98, 0.99, 1.0), outline * 0.92);
      }

      if (u_grain > 0.005) {
        float nVal = (hash(uv * 320.0 + fract(u_time * 13.7)) - 0.5) * u_grain;
        col += nVal;
      }

      if (u_vig > 0.01) {
        float dist = distance(v_uv, vec2(0.5, 0.5));
        col *= 1.0 - smoothstep(0.32, 0.88, dist) * u_vig;
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  function createShaderRenderer(canvas) {
    let gl = null;
    try { gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, premultipliedAlpha: false }); } catch (e) {}
    if (!gl) {
      const ctx2d = canvas.getContext("2d", { willReadFrequently: false });
      return {
        isWebGL: false,
        render(source, mirror, eff) {
          const p = (eff && eff.p) || EFFECTS[0].p;
          const w = canvas.width, h = canvas.height;
          if (!ctx2d || !w || !h) return;
          ctx2d.save();
          ctx2d.clearRect(0, 0, w, h);
          const bri = 1 + (p.bright || 0);
          ctx2d.filter = `contrast(${p.contrast || 1}) saturate(${p.mono ? 0 : (p.sat || 1)}) brightness(${bri})${p.blur ? ` blur(${(p.blur * 3.5).toFixed(1)}px)` : ""}`;
          if (mirror) { ctx2d.translate(w, 0); ctx2d.scale(-1, 1); }
          drawCover2D(ctx2d, source, w, h);
          ctx2d.restore();
          if (p.warm > 0.04) {
            ctx2d.fillStyle = `rgba(255,175,90,${(p.warm * 0.35).toFixed(2)})`;
            ctx2d.fillRect(0, 0, w, h);
          } else if (p.warm < -0.04) {
            ctx2d.fillStyle = `rgba(70,150,255,${(Math.abs(p.warm) * 0.32).toFixed(2)})`;
            ctx2d.fillRect(0, 0, w, h);
          }
          if (p.scribble) {
            ctx2d.strokeStyle = "rgba(255,255,255,.78)";
            ctx2d.lineWidth = 3;
            ctx2d.strokeRect(18, 18, w - 36, h - 36);
          }
        },
        destroy() {},
      };
    }

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS_SRC));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS_SRC));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const loc = (n) => gl.getUniformLocation(prog, n);
    const U = {
      texel: loc("u_texel"), time: loc("u_time"), mirror: loc("u_mirror"),
      contrast: loc("u_contrast"), sat: loc("u_sat"), warm: loc("u_warm"),
      bright: loc("u_bright"), blur: loc("u_blur"), sharp: loc("u_sharp"),
      scribble: loc("u_scribble"), mono: loc("u_mono"), rim: loc("u_rim"),
      grain: loc("u_grain"), vig: loc("u_vig"), glow: loc("u_glow"), sh: loc("u_sh"),
    };

    const cropCanvas = document.createElement("canvas");
    const cropCtx = cropCanvas.getContext("2d");

    return {
      isWebGL: true,
      render(source, mirror, eff, tSec) {
        const w = canvas.width, h = canvas.height;
        if (!w || !h || !source) return;
        if (cropCanvas.width !== w || cropCanvas.height !== h) {
          cropCanvas.width = w; cropCanvas.height = h;
        }
        drawCover2D(cropCtx, source, w, h);

        gl.viewport(0, 0, w, h);
        gl.useProgram(prog);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cropCanvas); } catch (e) { return; }

        const p = (eff && eff.p) || EFFECTS[0].p;
        gl.uniform2f(U.texel, 1 / w, 1 / h);
        gl.uniform1f(U.time, tSec || 0);
        gl.uniform1f(U.mirror, mirror ? 1 : 0);
        gl.uniform1f(U.contrast, p.contrast);
        gl.uniform1f(U.sat, p.sat);
        gl.uniform1f(U.warm, p.warm);
        gl.uniform1f(U.bright, p.bright);
        gl.uniform1f(U.blur, p.blur);
        gl.uniform1f(U.sharp, p.sharp);
        gl.uniform1f(U.scribble, p.scribble);
        gl.uniform1f(U.mono, p.mono);
        gl.uniform1f(U.rim, p.rim);
        gl.uniform1f(U.grain, p.grain);
        gl.uniform1f(U.vig, p.vig);
        gl.uniform3fv(U.glow, p.glow);
        gl.uniform3fv(U.sh, p.sh);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
      destroy() {
        try { gl.deleteTexture(tex); gl.deleteBuffer(buf); gl.deleteProgram(prog); } catch (e) {}
      },
    };
  }

  function drawCover2D(ctx, src, dw, dh) {
    const sw = src.videoWidth || src.naturalWidth || src.width || dw;
    const sh = src.videoHeight || src.naturalHeight || src.height || dh;
    if (!sw || !sh) return;
    const scale = Math.max(dw / sw, dh / sh);
    const cw = sw * scale, ch = sh * scale;
    ctx.drawImage(src, (dw - cw) / 2, (dh - ch) / 2, cw, ch);
  }

  function drawFallbackStudioFrame(ctx, w, h, t) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#141826");
    g.addColorStop(0.52, "#1E2235");
    g.addColorStop(1, "#0B0D14");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const cx = w * 0.5 + Math.sin(t * 0.7) * w * 0.05;
    const cy = h * 0.44 + Math.cos(t * 0.5) * h * 0.03;
    const rad = ctx.createRadialGradient(cx, cy, w * 0.04, cx, cy, w * 0.48);
    rad.addColorStop(0, "rgba(255, 210, 140, 0.85)");
    rad.addColorStop(0.45, "rgba(139, 92, 246, 0.42)");
    rad.addColorStop(1, "rgba(15, 23, 42, 0)");
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
    // Crisp high-contrast silhouette for Rim-light & Scribble previewing
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.beginPath();
    ctx.arc(cx, cy - h * 0.06, Math.min(w, h) * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy + h * 0.18, Math.min(w, h) * 0.22, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  // ============================================================ Camera Modal Singleton
  let activeCam = null;

  function loadSettings() {
    try { return { grid: false, mirrorFront: true, timerSec: 0, ...JSON.parse(localStorage.getItem("loka_v30_cam_cfg") || "{}") }; }
    catch (e) { return { grid: false, mirrorFront: true, timerSec: 0 }; }
  }
  function saveSettings(cfg) { try { localStorage.setItem("loka_v30_cam_cfg", JSON.stringify(cfg)); } catch (e) {} }

  function closeCamera() {
    if (!activeCam) return;
    const cam = activeCam;
    activeCam = null;
    cam.root.classList.add("cam-closing");
    cam.cleanup();
    setTimeout(() => cam.root.remove(), 180);
  }

  App.closeCamera = closeCamera;

  App.openCamera = function openCamera(initialMode = "STORY") {
    if (!S.user) return;
    if (activeCam) {
      activeCam.setMode(String(initialMode || "STORY").toUpperCase());
      return;
    }

    App.closeMenus();
    const cfg = loadSettings();
    let mode = ["POST", "STORY", "INSTANTS"].includes(String(initialMode).toUpperCase()) ? String(initialMode).toUpperCase() : "STORY";
    let facingMode = "user";
    let flashOn = false;
    let railExpanded = false;
    let createMode = false;
    let createBgIdx = 0;
    let boomerangMode = false;
    let layoutMode = false;
    let handsFreeMode = false;
    let activeEffect = EFFECTS[0];
    let recentIds = ["blurry_blues", "dusk"];
    let searchQ = "";
    let activeCat = "For You";

    let stream = null;
    let videoEl = document.createElement("video");
    videoEl.playsInline = true;
    videoEl.muted = true;
    videoEl.autoplay = true;
    let galleryImg = null;
    let galleryFile = null;
    let fallbackCanvas = document.createElement("canvas");
    fallbackCanvas.width = 540; fallbackCanvas.height = 960;
    let fallbackCtx = fallbackCanvas.getContext("2d");

    let layoutShots = [];
    let recording = false;
    let recorder = null;
    let recChunks = [];
    let recStart = 0;
    let recTimer = 0;
    let holdTimer = 0;
    let didHold = false;
    let destroyed = false;
    let rafId = 0;

    const lastThumb = (() => { try { return localStorage.getItem("loka_v30_last_thumb") || ""; } catch (e) { return ""; } })();

    const root = document.createElement("div");
    root.id = "loka-cam";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Camera");
    root.innerHTML = `
      <div class="cam-stage-wrap">
        <canvas class="cam-canvas" width="720" height="1280"></canvas>
        <div class="cam-layout-grid" hidden></div>
        <div class="cam-grid-lines" ${cfg.grid ? "" : "hidden"}></div>
        <div class="cam-flash-burst"></div>

        <div class="cam-layout-badge" hidden>
          <span data-layout-txt>Layout 0/4</span>
          <button type="button" data-nolock data-cam-undo>Undo</button>
        </div>

        <div class="cam-rec-pill" hidden><i></i><span data-rec-sec>00:00</span></div>

        <div class="cam-create-layer" hidden>
          <textarea class="cam-create-input" placeholder="Tap to type..." maxlength="180"></textarea>
          <button type="button" class="cam-create-bg-pill" data-nolock data-create-bg>Change backdrop</button>
        </div>

        <div class="cam-fallback-msg" hidden>
          <p data-fb-text>Allow camera access or pick a photo or video from your gallery to preview Restyle effects.</p>
          <div class="cam-fallback-acts">
            <button type="button" class="cam-fb-pri" data-cam-retry>Retry camera</button>
            <button type="button" class="cam-fb-sec" data-cam-pick>Gallery</button>
          </div>
        </div>

        <div class="cam-top">
          <button type="button" class="cam-top-btn" data-cam-close aria-label="Close camera">${ICONS.close}</button>
          <button type="button" class="cam-top-btn" data-cam-flash aria-label="Toggle flash">${ICONS.flashOff}</button>
          <button type="button" class="cam-top-btn" data-cam-settings aria-label="Camera settings">${ICONS.gear}</button>
        </div>

        <div class="cam-rail">
          <button type="button" class="cam-tool" data-nolock data-tool="create"><span class="cam-tool-ic">${ICONS.aa}</span><span class="cam-tool-lbl">Create</span></button>
          <button type="button" class="cam-tool" data-nolock data-tool="boomerang"><span class="cam-tool-ic">${ICONS.boom}</span><span class="cam-tool-lbl">Boomerang</span></button>
          <button type="button" class="cam-tool" data-nolock data-tool="effects"><span class="cam-tool-ic">${ICONS.wand}</span><span class="cam-tool-lbl">Effects</span></button>
          <button type="button" class="cam-tool cam-tool-extra" data-nolock data-tool="layout"><span class="cam-tool-ic">${ICONS.layout}</span><span class="cam-tool-lbl">Layout</span></button>
          <button type="button" class="cam-tool cam-tool-extra" data-nolock data-tool="handsfree"><span class="cam-tool-ic">${ICONS.handsFree}</span><span class="cam-tool-lbl">Hands-free</span></button>
          <button type="button" class="cam-tool" data-nolock data-tool="expand"><span class="cam-tool-ic" data-exp-ic>${ICONS.chevDown}</span><span class="cam-tool-lbl" data-exp-lbl>Close</span></button>
        </div>

        <div class="cam-shutter-bar">
          <div class="cam-shutter-wrap">
            <div class="cam-shutter-ring"></div>
            <button type="button" class="cam-shutter-btn" data-nolock aria-label="Shutter / Hold for video"></button>
          </div>
          <div class="cam-quick-filters" data-quick-filters></div>
        </div>
      </div>

      <div class="cam-bottom">
        <button type="button" class="cam-gallery-btn" data-cam-pick aria-label="Open gallery">
          ${lastThumb ? `<img src="${esc(lastThumb)}" alt="">` : ICONS.gallery}
        </button>
        <div class="cam-modes">
          <button type="button" class="cam-mode-btn ${mode === "POST" ? "on" : ""}" data-cam-mode="POST">POST</button>
          <button type="button" class="cam-mode-btn ${mode === "STORY" ? "on" : ""}" data-cam-mode="STORY">STORY</button>
          <button type="button" class="cam-mode-btn ${mode === "INSTANTS" ? "on" : ""}" data-cam-mode="INSTANTS">INSTANTS</button>
        </div>
        <button type="button" class="cam-flip-btn" data-nolock data-cam-flip aria-label="Flip camera">${ICONS.flip}</button>
      </div>

      <input type="file" accept="image/*,video/*" hidden data-cam-file>

      <!-- Restyle Slide-Up Effects Sheet -->
      <div class="cam-sheet-back" data-restyle-sheet hidden>
        <div class="cam-sheet" role="dialog" aria-label="Restyle effects">
          <div class="cam-sheet-handle"></div>
          <h3 class="cam-sheet-title">Restyle</h3>
          <div class="cam-search-box">${ICONS.search}<input type="search" class="cam-search-in" data-ef-search placeholder="Search effects" autocomplete="off"></div>
          <div class="cam-cats" data-ef-cats></div>
          <div class="cam-ef-grid" data-ef-grid></div>
        </div>
      </div>

      <!-- Camera Settings Sheet -->
      <div class="cam-sheet-back" data-settings-sheet hidden>
        <div class="cam-sheet" role="dialog" aria-label="Camera settings">
          <div class="cam-sheet-handle"></div>
          <h3 class="cam-sheet-title">Camera settings</h3>
          <div class="cam-settings-list" data-set-list></div>
        </div>
      </div>

      <!-- Capture Review Overlay -->
      <div class="cam-review" hidden>
        <div class="cam-review-media" data-rev-media></div>
        <div class="cam-review-top">
          <button type="button" data-nolock data-rev-back>${ICONS.close}<span>Discard</span></button>
          <button type="button" data-nolock data-rev-save>Save</button>
        </div>
        <div class="cam-review-foot">
          <div class="cam-review-row">
            <input class="cam-review-cap" type="text" maxlength="200" data-rev-cap placeholder="Add a caption...">
            <button type="button" class="cam-review-send" data-rev-send>Share</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    const canvas = $(".cam-canvas", root);
    const renderer = createShaderRenderer(canvas);
    const gridLines = $(".cam-grid-lines", root);
    const flashBurst = $(".cam-flash-burst", root);
    const createLayer = $(".cam-create-layer", root);
    const createInput = $(".cam-create-input", root);
    const fallbackBox = $(".cam-fallback-msg", root);
    const railEl = $(".cam-rail", root);
    const closeBtn = $("[data-cam-close]", root);
    const flashBtn = $("[data-cam-flash]", root);
    const layoutGrid = $(".cam-layout-grid", root);
    const layoutBadge = $(".cam-layout-badge", root);
    const layoutTxt = $("[data-layout-txt]", root);
    const shutterWrap = $(".cam-shutter-wrap", root);
    const shutterBtn = $(".cam-shutter-btn", root);
    const recPill = $(".cam-rec-pill", root);
    const recSec = $("[data-rec-sec]", root);
    const qfContainer = $("[data-quick-filters]", root);
    const fileInput = $("[data-cam-file]", root);
    const restyleBack = $("[data-restyle-sheet]", root);
    const settingsBack = $("[data-settings-sheet]", root);
    const reviewEl = $(".cam-review", root);
    const reviewMedia = $("[data-rev-media]", root);
    const reviewCap = $("[data-rev-cap]", root);
    const reviewSend = $("[data-rev-send]", root);

    let captured = null; // { blob, url, mime, isVideo }
    const thumbRenderers = new Map(); // effectId -> { canvas, r }

    function setMode(m) {
      mode = ["POST", "STORY", "INSTANTS"].includes(m) ? m : "STORY";
      $$(".cam-mode-btn", root).forEach((b) => b.classList.toggle("on", b.dataset.camMode === mode));
    }

    function syncRailUI() {
      railEl.classList.toggle("expanded", railExpanded);
      closeBtn.innerHTML = railExpanded ? ICONS.swap : ICONS.close;
      $("[data-exp-ic]", railEl).innerHTML = railExpanded ? ICONS.chevUp : ICONS.chevDown;
      $("[data-exp-lbl]", railEl).textContent = railExpanded ? "Close" : "More";
      $('[data-tool="create"]', railEl).classList.toggle("on", createMode);
      $('[data-tool="boomerang"]', railEl).classList.toggle("on", boomerangMode);
      $('[data-tool="effects"]', railEl).classList.toggle("on", activeEffect.id !== "normal");
      $('[data-tool="layout"]', railEl).classList.toggle("on", layoutMode);
      $('[data-tool="handsfree"]', railEl).classList.toggle("on", handsFreeMode);
      createLayer.hidden = !createMode;
      if (createMode) {
        const bg = CREATE_BGS[createBgIdx % CREATE_BGS.length];
        createLayer.style.background = `linear-gradient(135deg, ${bg[0]}, ${bg[1]})`;
      }
      layoutBadge.hidden = !layoutMode;
      layoutGrid.hidden = !layoutMode;
      layoutTxt.textContent = `Layout ${layoutShots.length}/4`;
      if (layoutMode) {
        layoutGrid.innerHTML = [0, 1, 2, 3].map((i) => {
          const item = layoutShots[i];
          return `<div class="cam-layout-cell">${item ? `<img src="${esc(item.thumb)}" alt="">` : ""}</div>`;
        }).join("");
      }
    }

    function stopStream() {
      if (stream) {
        stream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });
        stream = null;
      }
    }

    async function startCamera() {
      stopStream();
      galleryImg = null;
      galleryFile = null;
      fallbackBox.hidden = true;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        fallbackBox.hidden = false;
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode }, width: { ideal: 1080 }, height: { ideal: 1920 } },
          audio: false,
        });
        videoEl.srcObject = stream;
        await videoEl.play().catch(() => {});
        fallbackBox.hidden = true;
        applyTorch(flashOn);
      } catch (err) {
        fallbackBox.hidden = false;
      }
    }

    async function applyTorch(on) {
      if (!stream || facingMode !== "environment") return;
      const track = stream.getVideoTracks && stream.getVideoTracks()[0];
      if (!track || !track.applyConstraints) return;
      try { await track.applyConstraints({ advanced: [{ torch: !!on }] }); } catch (e) {}
    }

    function activeSource(tSec) {
      if (galleryFile && galleryImg) return galleryImg;
      if (stream && videoEl.readyState >= 2 && videoEl.videoWidth > 0) return videoEl;
      drawFallbackStudioFrame(fallbackCtx, fallbackCanvas.width, fallbackCanvas.height, tSec);
      return fallbackCanvas;
    }

    function shouldMirror() {
      return !galleryFile && facingMode === "user" && cfg.mirrorFront;
    }

    function renderQuickFilters() {
      const ids = Array.from(new Set(recentIds.concat(["rim_light"]))).slice(0, 2);
      qfContainer.innerHTML = ids.map((id) => {
        const ef = EFFECTS.find((x) => x.id === id);
        if (!ef) return "";
        return `<button type="button" class="cam-qf-btn ${activeEffect.id === ef.id ? "on" : ""}" data-nolock data-qf="${esc(ef.id)}" aria-label="${esc(ef.name)}"><canvas width="96" height="96"></canvas></button>`;
      }).join("");
    }

    function renderRestyleGrid() {
      const catsEl = $("[data-ef-cats]", root);
      const gridEl = $("[data-ef-grid]", root);
      catsEl.innerHTML = CATEGORIES.map((c) => `<button type="button" class="cam-cat-pill ${c === activeCat ? "on" : ""}" data-nolock data-ef-cat="${esc(c)}">${esc(c)}</button>`).join("");
      const q = searchQ.trim().toLowerCase();
      const filtered = EFFECTS.filter((ef) => {
        if (q) return ef.name.toLowerCase().includes(q);
        return ef.cats.includes(activeCat);
      });
      thumbRenderers.forEach((tr) => tr.r.destroy());
      thumbRenderers.clear();
      gridEl.innerHTML = filtered.length
        ? filtered.map((ef) => `<button type="button" class="cam-ef-card ${activeEffect.id === ef.id ? "on" : ""}" data-nolock data-ef-id="${esc(ef.id)}"><div class="cam-ef-thumb"><canvas width="150" height="200" data-ef-cv="${esc(ef.id)}"></canvas></div><span class="cam-ef-lbl">${esc(ef.name)}</span></button>`).join("")
        : `<p class="muted small" style="grid-column:1/-1;text-align:center;padding:20px 0">No matching effects</p>`;
      $$("[data-ef-cv]", gridEl).forEach((cv) => {
        thumbRenderers.set(cv.dataset.efCv, { canvas: cv, r: createShaderRenderer(cv) });
      });
    }

    function triggerFlash() {
      if (!flashOn) return;
      flashBurst.classList.add("on");
      setTimeout(() => flashBurst.classList.remove("on"), 150);
    }

    function snapshotProcessedCanvas() {
      const out = document.createElement("canvas");
      out.width = canvas.width;
      out.height = canvas.height;
      const ctx = out.getContext("2d");
      if (createMode) {
        const bg = CREATE_BGS[createBgIdx % CREATE_BGS.length];
        const grad = ctx.createLinearGradient(0, 0, out.width, out.height);
        grad.addColorStop(0, bg[0]); grad.addColorStop(1, bg[1]);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, out.width, out.height);
        const txt = (createInput.value || "").trim();
        if (txt) {
          ctx.fillStyle = "#fff";
          ctx.font = "800 54px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const lines = txt.split(/\r?\n/);
          const startY = out.height / 2 - ((lines.length - 1) * 34);
          lines.forEach((line, i) => ctx.fillText(line, out.width / 2, startY + i * 68, out.width - 80));
        }
      } else {
        ctx.drawImage(canvas, 0, 0, out.width, out.height);
      }
      return out;
    }

    function openReview(blob, mime, isVideo) {
      if (captured && captured.url) URL.revokeObjectURL(captured.url);
      const url = URL.createObjectURL(blob);
      captured = { blob, url, mime, isVideo };
      if (!isVideo) {
        try {
          const tc = document.createElement("canvas");
          tc.width = 76; tc.height = 76;
          tc.getContext("2d").drawImage(canvas, 0, 0, 76, 76);
          const dataUrl = tc.toDataURL("image/jpeg", 0.72);
          localStorage.setItem("loka_v30_last_thumb", dataUrl);
          const gbtn = $(".cam-gallery-btn", root);
          if (gbtn) gbtn.innerHTML = `<img src="${esc(dataUrl)}" alt="">`;
        } catch (e) {}
      }
      reviewMedia.innerHTML = isVideo
        ? `<video src="${esc(url)}" autoplay loop playsinline controls data-loka-media="free"></video>`
        : `<img src="${esc(url)}" alt="Capture preview">`;
      reviewSend.textContent = mode === "POST" ? "Share Post" : mode === "INSTANTS" ? "Send Instant" : "Share Story";
      reviewCap.placeholder = mode === "INSTANTS" ? "Add a quick note..." : "Add a caption...";
      reviewCap.value = "";
      reviewSend.disabled = false;
      reviewEl.hidden = false;
    }

    async function capturePhoto() {
      triggerFlash();
      const shot = snapshotProcessedCanvas();
      if (layoutMode) {
        const thumb = shot.toDataURL("image/jpeg", 0.65);
        layoutShots.push({ canvas: shot, thumb });
        syncRailUI();
        if (layoutShots.length < 4) return;
        const comp = document.createElement("canvas");
        comp.width = 720; comp.height = 1280;
        const cctx = comp.getContext("2d");
        const hw = comp.width / 2, hh = comp.height / 2;
        layoutShots.slice(0, 4).forEach((tile, idx) => {
          const col = idx % 2, row = Math.floor(idx / 2);
          cctx.drawImage(tile.canvas, col * hw, row * hh, hw, hh);
        });
        cctx.strokeStyle = "#fff"; cctx.lineWidth = 4;
        cctx.beginPath(); cctx.moveTo(hw, 0); cctx.lineTo(hw, comp.height); cctx.moveTo(0, hh); cctx.lineTo(comp.width, hh); cctx.stroke();
        layoutShots = [];
        syncRailUI();
        comp.toBlob((b) => { if (b) openReview(b, "image/jpeg", false); }, "image/jpeg", 0.92);
        return;
      }
      if (boomerangMode) {
        await captureBoomerang();
        return;
      }
      shot.toBlob((b) => { if (b) openReview(b, "image/jpeg", false); }, "image/jpeg", 0.92);
    }

    async function captureBoomerang() {
      toast("Capturing Boomerang...");
      const frames = [];
      for (let i = 0; i < 12; i++) {
        if (destroyed) return;
        const f = document.createElement("canvas");
        f.width = 480; f.height = 854;
        f.getContext("2d").drawImage(canvas, 0, 0, f.width, f.height);
        frames.push(f);
        await new Promise((r) => setTimeout(r, 70));
      }
      const seq = frames.concat(frames.slice(1, -1).reverse());
      const out = document.createElement("canvas");
      out.width = 480; out.height = 854;
      const octx = out.getContext("2d");
      if (!out.captureStream || !window.MediaRecorder) {
        out.getContext("2d").drawImage(frames[0], 0, 0);
        out.toBlob((b) => { if (b) openReview(b, "image/jpeg", false); }, "image/jpeg", 0.92);
        return;
      }
      const cStream = out.captureStream(20);
      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8") ? "video/webm;codecs=vp8" : "video/webm";
      const rec = new MediaRecorder(cStream, { mimeType: mime });
      const parts = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
      rec.onstop = () => {
        cStream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(parts, { type: "video/webm" });
        openReview(blob, "video/webm", true);
      };
      rec.start();
      for (let loop = 0; loop < 2; loop++) {
        for (const fr of seq) {
          octx.drawImage(fr, 0, 0);
          await new Promise((r) => setTimeout(r, 45));
        }
      }
      rec.stop();
    }

    async function startRecording() {
      if (recording || !canvas.captureStream || !window.MediaRecorder) {
        await capturePhoto();
        return;
      }
      recording = true;
      recChunks = [];
      shutterWrap.classList.add("recording");
      recPill.hidden = false;
      recStart = Date.now();
      recSec.textContent = "00:00";
      recTimer = setInterval(() => {
        const s = Math.floor((Date.now() - recStart) / 1000);
        recSec.textContent = `00:${String(Math.min(59, s)).padStart(2, "0")}`;
        if (s >= 15) stopRecording();
      }, 250);

      let recStream = canvas.captureStream(30);
      try {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
        mic.getAudioTracks().forEach((t) => recStream.addTrack(t));
        recStream._mic = mic;
      } catch (e) {}

      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8") ? "video/webm;codecs=vp8" : "video/webm";
      recorder = new MediaRecorder(recStream, { mimeType: mime });
      recorder._stream = recStream;
      recorder.ondataavailable = (e) => { if (e.data && e.data.size) recChunks.push(e.data); };
      recorder.onstop = () => {
        try { recStream.getTracks().forEach((t) => t.stop()); } catch (e) {}
        if (recStream._mic) recStream._mic.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunks, { type: "video/webm" });
        if (blob.size > 0 && !destroyed) openReview(blob, "video/webm", true);
      };
      recorder.start(200);
    }

    function stopRecording() {
      if (!recording) return;
      recording = false;
      clearInterval(recTimer);
      shutterWrap.classList.remove("recording");
      recPill.hidden = true;
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch (e) {}
      }
    }

    // ---- Animation Loop (Main viewfinder + visible Restyle tiles & Quick Filter circles)
    const t0 = performance.now();
    let frameN = 0;
    function tick(now) {
      if (destroyed) return;
      const tSec = (now - t0) / 1000;
      const src = activeSource(tSec);
      const mir = shouldMirror();
      renderer.render(src, mir, activeEffect, tSec);

      // Draw split Layout tiles onto live canvas cleanly
      if (layoutMode && layoutShots.length) {
        // Keep preview crisp in background canvas via CSS or 2D overlay if desired
      }

      // Throttle thumbnail updates to every ~4th frame for buttery 60fps main viewfinder
      if (frameN % 4 === 0) {
        $$(".cam-qf-btn", qfContainer).forEach((btn) => {
          const ef = EFFECTS.find((x) => x.id === btn.dataset.qf);
          const cv = $("canvas", btn);
          const ctx = cv && cv.getContext("2d");
          if (ef && ctx) {
            ctx.save();
            ctx.filter = `contrast(${ef.p.contrast}) saturate(${ef.p.mono ? 0 : ef.p.sat}) brightness(${1 + ef.p.bright})`;
            if (mir) { ctx.translate(cv.width, 0); ctx.scale(-1, 1); }
            drawCover2D(ctx, src, cv.width, cv.height);
            ctx.restore();
          }
        });
        if (!restyleBack.hidden) {
          thumbRenderers.forEach((tr, eid) => {
            const ef = EFFECTS.find((x) => x.id === eid);
            if (ef) tr.r.render(src, mir, ef, tSec);
          });
        }
      }
      frameN++;
      rafId = requestAnimationFrame(tick);
    }

    // ---- Events
    closeBtn.addEventListener("click", () => {
      if (railExpanded) { railExpanded = false; syncRailUI(); }
      else closeCamera();
    });

    flashBtn.addEventListener("click", () => {
      flashOn = !flashOn;
      flashBtn.classList.toggle("on", flashOn);
      flashBtn.innerHTML = flashOn ? ICONS.flashOn : ICONS.flashOff;
      applyTorch(flashOn);
      toast(flashOn ? "Flash on" : "Flash off");
    });

    $("[data-cam-settings]", root).addEventListener("click", () => {
      const renderSet = () => {
        $("[data-set-list]", root).innerHTML = `
          <div class="cam-set-row"><span>Gridlines (3x3)</span><button type="button" class="${cfg.grid ? "on" : ""}" data-st="grid">${cfg.grid ? "On" : "Off"}</button></div>
          <div class="cam-set-row"><span>Mirror Front Camera</span><button type="button" class="${cfg.mirrorFront ? "on" : ""}" data-st="mirror">${cfg.mirrorFront ? "On" : "Off"}</button></div>
          <div class="cam-set-row"><span>Hands-free Timer</span><button type="button" class="${cfg.timerSec ? "on" : ""}" data-st="timer">${cfg.timerSec ? cfg.timerSec + "s" : "Off"}</button></div>
        `;
      };
      renderSet();
      settingsBack.hidden = false;
      $("[data-set-list]", root).onclick = (e) => {
        const b = e.target.closest("[data-st]"); if (!b) return;
        const k = b.dataset.st;
        if (k === "grid") { cfg.grid = !cfg.grid; gridLines.hidden = !cfg.grid; }
        else if (k === "mirror") { cfg.mirrorFront = !cfg.mirrorFront; }
        else if (k === "timer") { cfg.timerSec = cfg.timerSec === 0 ? 3 : cfg.timerSec === 3 ? 5 : 0; }
        saveSettings(cfg);
        renderSet();
      };
    });

    railEl.addEventListener("click", (e) => {
      const toolBtn = e.target.closest("[data-tool]"); if (!toolBtn) return;
      const t = toolBtn.dataset.tool;
      if (t === "expand") { railExpanded = !railExpanded; syncRailUI(); return; }
      if (t === "effects") { renderRestyleGrid(); restyleBack.hidden = false; return; }
      if (t === "create") { createMode = !createMode; if (createMode) setTimeout(() => createInput.focus(), 40); }
      else if (t === "boomerang") { boomerangMode = !boomerangMode; layoutMode = false; layoutShots = []; toast(boomerangMode ? "Boomerang active" : "Boomerang off"); }
      else if (t === "layout") { layoutMode = !layoutMode; boomerangMode = false; layoutShots = []; toast(layoutMode ? "Layout 2x2 ready" : "Layout off"); }
      else if (t === "handsfree") { handsFreeMode = !handsFreeMode; toast(handsFreeMode ? "Hands-free recording ready" : "Hands-free off"); }
      syncRailUI();
    });

    $("[data-create-bg]", root).addEventListener("click", () => {
      createBgIdx = (createBgIdx + 1) % CREATE_BGS.length;
      syncRailUI();
    });

    $("[data-cam-undo]", root).addEventListener("click", () => {
      if (layoutShots.length) { layoutShots.pop(); syncRailUI(); }
    });

    $("[data-cam-flip]", root).addEventListener("click", () => {
      facingMode = facingMode === "user" ? "environment" : "user";
      startCamera();
    });

    $$("[data-cam-mode]", root).forEach((b) => b.addEventListener("click", () => setMode(b.dataset.camMode)));
    $$("[data-cam-pick]", root).forEach((b) => b.addEventListener("click", () => fileInput.click()));
    $("[data-cam-retry]", root).addEventListener("click", startCamera);

    fileInput.addEventListener("change", () => {
      const f = fileInput.files && fileInput.files[0]; if (!f) return;
      if (f.size > 50 * 1024 * 1024) { toast("Files can be up to 50 MB", "err"); return; }
      galleryFile = f;
      stopStream();
      fallbackBox.hidden = true;
      if (f.type.startsWith("video/")) {
        openReview(f, f.type || "video/mp4", true);
        return;
      }
      const img = new Image();
      img.onload = () => { galleryImg = img; };
      img.src = URL.createObjectURL(f);
    });

    // Shutter tap vs Hold-to-record + Hands-free
    shutterBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (handsFreeMode) {
        if (recording) { stopRecording(); return; }
        if (cfg.timerSec) {
          toast(`Recording in ${cfg.timerSec}s...`);
          setTimeout(() => { if (!destroyed && !recording) startRecording(); }, cfg.timerSec * 1000);
        } else startRecording();
        return;
      }
      didHold = false;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        didHold = true;
        if (!createMode && !layoutMode && !boomerangMode) startRecording();
      }, 280);
    });
    const endShutter = () => {
      clearTimeout(holdTimer);
      if (handsFreeMode) return;
      if (didHold) stopRecording();
      else capturePhoto();
    };
    shutterBtn.addEventListener("pointerup", endShutter);
    shutterBtn.addEventListener("pointercancel", () => { clearTimeout(holdTimer); if (recording && !handsFreeMode) stopRecording(); });

    qfContainer.addEventListener("click", (e) => {
      const b = e.target.closest("[data-qf]"); if (!b) return;
      const ef = EFFECTS.find((x) => x.id === b.dataset.qf);
      if (!ef) return;
      activeEffect = activeEffect.id === ef.id ? EFFECTS[0] : ef;
      renderQuickFilters();
      syncRailUI();
    });

    // Restyle sheet interactions
    restyleBack.addEventListener("click", (e) => {
      if (e.target === restyleBack) { restyleBack.hidden = true; return; }
      const cat = e.target.closest("[data-ef-cat]");
      if (cat) { activeCat = cat.dataset.efCat; renderRestyleGrid(); return; }
      const card = e.target.closest("[data-ef-id]");
      if (card) {
        const ef = EFFECTS.find((x) => x.id === card.dataset.efId) || EFFECTS[0];
        activeEffect = ef;
        if (ef.id !== "normal") {
          recentIds = [ef.id].concat(recentIds.filter((id) => id !== ef.id)).slice(0, 3);
          renderQuickFilters();
        }
        syncRailUI();
        restyleBack.hidden = true;
        toast(ef.id === "normal" ? "Effect removed" : `Applied ${ef.name}`);
      }
    });
    $("[data-ef-search]", root).addEventListener("input", (e) => {
      searchQ = e.target.value || "";
      renderRestyleGrid();
    });
    settingsBack.addEventListener("click", (e) => { if (e.target === settingsBack) settingsBack.hidden = true; });

    // Review screen actions
    $("[data-rev-back]", root).addEventListener("click", () => {
      reviewEl.hidden = true;
      reviewMedia.innerHTML = "";
    });
    $("[data-rev-save]", root).addEventListener("click", () => {
      if (!captured) return;
      const a = document.createElement("a");
      a.href = captured.url;
      a.download = captured.isVideo ? "lokachat-capture.webm" : "lokachat-capture.jpg";
      document.body.appendChild(a); a.click(); a.remove();
    });
    reviewSend.addEventListener("click", async () => {
      if (!captured || reviewSend.disabled) return;
      reviewSend.disabled = true;
      const cap = (reviewCap.value || "").trim();
      const postType = mode === "POST" ? (captured.isVideo ? "video" : "photo") : "story";
      const vis = mode === "POST" ? "public" : "followers";
      const ext = captured.isVideo ? "webm" : "jpg";
      const mime = captured.isVideo ? "video/webm" : "image/jpeg";
      toast(mode === "INSTANTS" ? "Sending Instant..." : mode === "POST" ? "Sharing post..." : "Adding to your story...");
      try {
        const path = `${S.user.id}/${crypto.randomUUID()}/media.${ext}`;
        await api.upload(path, captured.blob, mime);
        await api.post("/posts/create", {
          type: postType,
          title: mode === "POST" ? (cap.slice(0, 80) || "New photo") : "",
          caption: cap,
          visibility: vis,
          media_path: path,
          mime,
        });
        App.cacheDrop("stories", "mine:", "profile:", "feed:recommended", "feed:following");
        closeCamera();
        toast(mode === "POST" ? "Shared to feed" : mode === "INSTANTS" ? "Instant shared" : "Added to your story");
        App.route();
      } catch (err) {
        reviewSend.disabled = false;
        fail(err, "Couldn't upload capture");
      }
    });

    // Swipe right-to-left on viewfinder stage to dismiss camera cleanly
    let sw0 = null;
    root.addEventListener("touchstart", (e) => {
      if (e.target.closest(".cam-sheet, .cam-review, .cam-quick-filters, .cam-create-input") || e.touches.length !== 1) return;
      sw0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    }, { passive: true });
    root.addEventListener("touchend", (e) => {
      if (!sw0) return;
      const t = e.changedTouches[0], dx = t.clientX - sw0.x, dy = t.clientY - sw0.y, dt = Date.now() - sw0.t;
      sw0 = null;
      if (dx < -80 && Math.abs(dy) < 50 && dt < 600 && restyleBack.hidden && reviewEl.hidden) closeCamera();
    }, { passive: true });

    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (!reviewEl.hidden) { reviewEl.hidden = true; reviewMedia.innerHTML = ""; }
      else if (!restyleBack.hidden) restyleBack.hidden = true;
      else if (!settingsBack.hidden) settingsBack.hidden = true;
      else closeCamera();
    };
    document.addEventListener("keydown", onKey);

    activeCam = {
      root,
      setMode,
      cleanup() {
        destroyed = true;
        cancelAnimationFrame(rafId);
        clearInterval(recTimer);
        clearTimeout(holdTimer);
        stopRecording();
        stopStream();
        renderer.destroy();
        thumbRenderers.forEach((tr) => tr.r.destroy());
        thumbRenderers.clear();
        if (captured && captured.url) URL.revokeObjectURL(captured.url);
        document.removeEventListener("keydown", onKey);
      },
    };

    syncRailUI();
    renderQuickFilters();
    startCamera();
    rafId = requestAnimationFrame(tick);
  };

  // ============================================================ Overrides & Triggers (+ Create, Story+, Home Left-to-Right Swipe)
  App.actions["add-story"] = (el, ev) => {
    if (ev) ev.stopPropagation();
    App.closeMenus(); App.closeAllModals();
    App.openCamera("STORY");
  };

  const prevCreateType = App.actions["create-type"];
  App.actions["create-type"] = function (el) {
    const t = el && el.dataset && el.dataset.type;
    if (t === "story") { App.closeMenus(); App.closeAllModals(); App.openCamera("STORY"); return; }
    if (t === "post") { App.closeMenus(); App.closeAllModals(); App.openCamera("POST"); return; }
    if (prevCreateType) return prevCreateType.apply(this, arguments);
  };

  // Edge swipe left-to-right on Home opens Camera cleanly across mobile viewports
  let homeEdgeSwipe = null;
  document.addEventListener("touchstart", (e) => {
    homeEdgeSwipe = null;
    if (!S.user || S.route !== "home" || activeCam || e.touches.length !== 1) return;
    if (e.target.closest(".hscroll,.story-bar,.modal-back,.drawer-back,.story-view")) return;
    const t = e.touches[0];
    if (t.clientX <= 48 || S.homeTab === "recommended") {
      homeEdgeSwipe = { x: t.clientX, y: t.clientY, t: Date.now() };
    }
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (!homeEdgeSwipe) return;
    const t = e.changedTouches[0], dx = t.clientX - homeEdgeSwipe.x, dy = t.clientY - homeEdgeSwipe.y, dt = Date.now() - homeEdgeSwipe.t;
    homeEdgeSwipe = null;
    if (dx > 70 && Math.abs(dy) < 45 && Math.abs(dx) > Math.abs(dy) * 2 && dt < 650 && S.route === "home" && !activeCam) {
      App.openCamera("STORY");
    }
  }, { passive: true });
})();
