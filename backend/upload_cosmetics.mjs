/**
 * LokaChat v30 - Custom Cosmetics Ingest & Supabase Uploader
 *
 * Scans:
 *   raw_cosmetics/avatar_decors/  (.png, .webp, .gif, .webm, .mp4)
 *   raw_cosmetics/nameplates/     (.png, .webp, .gif, .webm, .mp4)
 *
 * Generates:
 *   backend/custom_catalog.json   (loaded dynamically by backend/v27_orbs_engine.py)
 *
 * Usage:
 *   node backend/upload_cosmetics.mjs            # uploads to Supabase bucket "cosmetics" if SUPABASE_URL + SUPABASE_SERVICE_KEY are set; else writes local /cosmetics_media/ URLs
 *   node backend/upload_cosmetics.mjs --local    # force local /cosmetics_media/ URLs without uploading
 *   node backend/upload_cosmetics.mjs --github <owner/repo>  # rewrite asset_url to the aurora-assets GitHub CDN (jsDelivr, raw.githubusercontent.com for >19 MB files) — no Supabase egress
 *   node backend/upload_cosmetics.mjs --force    # re-upload all files even if already present in Supabase Storage
 *   node backend/upload_cosmetics.mjs --dry-run  # preview counts without uploading
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const RAW_DIR = path.join(ROOT_DIR, "raw_cosmetics");
const CATALOG_PATH = path.join(__dirname, "custom_catalog.json");

const ALLOWED_EXTS = new Set([".png", ".webp", ".gif", ".webm", ".mp4"]);
const VIDEO_EXTS = new Set([".webm", ".mp4"]);
const MIME_BY_EXT = {
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
};

// jsDelivr caps a single gh file at 20 MB; above the 19 MB safety margin we serve straight from GitHub raw.
const RAW_URL_THRESHOLD_BYTES = 19 * 1024 * 1024;
const GITHUB_BRANCH = "main";

/**
 * Build a card-free GitHub CDN URL for an asset.
 *   jsDelivr      -> https://cdn.jsdelivr.net/gh/<owner/repo>@main/<path>
 *   GitHub raw    -> https://raw.githubusercontent.com/<owner/repo>/main/<path>  (files > 19 MB)
 */
function githubAssetUrl(repo, encodedRemote, size) {
  return size > RAW_URL_THRESHOLD_BYTES
    ? `https://raw.githubusercontent.com/${repo}/${GITHUB_BRANCH}/${encodedRemote}`
    : `https://cdn.jsdelivr.net/gh/${repo}@${GITHUB_BRANCH}/${encodedRemote}`;
}

function parseDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  const text = fs.readFileSync(filePath, "utf8");
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

function loadEnv() {
  const envFromFiles = {
    ...parseDotEnv(path.join(ROOT_DIR, ".env")),
    ...parseDotEnv(path.join(__dirname, ".env")),
  };
  return {
    SUPABASE_URL: (process.env.SUPABASE_URL || envFromFiles.SUPABASE_URL || "").replace(/\/+$/, ""),
    SUPABASE_SERVICE_KEY: process.env.SUPABASE_SERVICE_KEY || envFromFiles.SUPABASE_SERVICE_KEY || "",
    COSMETICS_BUCKET: process.env.COSMETICS_BUCKET || envFromFiles.COSMETICS_BUCKET || "cosmetics",
  };
}

function toTitle(filename) {
  const base = path.basename(filename, path.extname(filename));
  return base
    .replace(/[_]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .split(" ")
    .map((word) => {
      if (!word) return "";
      const prefix = word.startsWith("(") ? "(" : "";
      const core = prefix ? word.slice(1) : word;
      if (!core) return prefix;
      if (/^[0-9]+$/.test(core)) return prefix + core;
      return prefix + core.charAt(0).toUpperCase() + core.slice(1);
    })
    .join(" ");
}

function toSlug(filename) {
  const base = path.basename(filename, path.extname(filename)).toLowerCase();
  const clean = base.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return clean || crypto.createHash("sha1").update(filename).digest("hex").slice(0, 10);
}

function hashInt(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const AV_PALETTES = [
  ["#38BDF8", "#818CF8", "#0F172A"],
  ["#F472B6", "#C084FC", "#1E1B4B"],
  ["#F59E0B", "#FB7185", "#18181B"],
  ["#34D399", "#06B6D4", "#064E3B"],
  ["#A855F7", "#EC4899", "#3B0764"],
  ["#60A5FA", "#F43F5E", "#111827"],
];

const NP_PALETTES = [
  ["#0F172A", "#38BDF8", "#818CF8"],
  ["#18181B", "#EC4899", "#F59E0B"],
  ["#1E1B4B", "#6366F1", "#C084FC"],
  ["#064E3B", "#10B981", "#38BDF8"],
  ["#3B0764", "#A855F7", "#F472B6"],
  ["#111827", "#EF4444", "#F59E0B"],
];

const COLLECTIONS = [
  { id: "av_featured", title: "Featured Avatar Frames", sub: "Custom collectible avatar decorations", g: ["#1E1B4B", "#4F46E5", "#38BDF8"], kind: "avatar_decor" },
  { id: "av_anime", title: "Anime & Characters", sub: "Expressive character rings & effects", g: ["#4C0519", "#BE185D", "#F472B6"], kind: "avatar_decor" },
  { id: "av_cosmic", title: "Cosmic & Fantasy", sub: "Celestial auras, butterflies & glowing halos", g: ["#3B0764", "#7C3AED", "#EC4899"], kind: "avatar_decor" },
  { id: "av_cyber", title: "Arcade & Cyber", sub: "Neon frames, tech HUDs & gaming drops", g: ["#0F172A", "#0284C7", "#22D3EE"], kind: "avatar_decor" },
  { id: "np_animated", title: "Animated Nameplates", sub: "Motion WebM nameplates for chats & profile", g: ["#0C4A6E", "#1D4ED8", "#A855F7"], kind: "nameplate" },
  { id: "np_atmospheric", title: "Scenic & World Plates", sub: "Skies, elements & zodiac motion banners", g: ["#064E3B", "#0F766E", "#38BDF8"], kind: "nameplate" },
];

function classifyCollection(kind, lowerName, h) {
  if (kind === "nameplate") {
    if (/(aurora|cloud|sky|twilight|dusk|sunset|star|moon|aries|aquarius|pisces|taurus|gemini|cancer|leo|virgo|libra|scorpio|sagittarius|capricorn|angel|winter|sakura|rain|forest|ocean|algeria|argentina)/.test(lowerName)) {
      return "np_atmospheric";
    }
    return "np_animated";
  }
  if (/(akuma|all_might|luffy|gojo|naruto|anime|aespa|miku|arcane|goku|vegeta|saitama|pochita|nezuko|frieren|valorant|cat|girl|boy|chan|kun)/.test(lowerName)) {
    return "av_anime";
  }
  if (/(cyber|pixel|arcade|neon|2077|glitch|game|controller|laser|tech|bot|mech|matrix|gta|minecraft|roblox)/.test(lowerName)) {
    return "av_cyber";
  }
  if (/(star|moon|cosmic|nebula|galaxy|butterfly|angel|wings|aurora|fire|flame|spirit|crystal|aura|lotus|petal|sakura|dragon|magic)/.test(lowerName)) {
    return "av_cosmic";
  }
  return h % 5 === 0 ? "av_cosmic" : "av_featured";
}

function priceAndRarity(h, isVideo) {
  const roll = h % 100;
  if (isVideo) {
    if (roll < 20) return { rarity: "legendary", price: 450, token_exclusive: true };
    if (roll < 55) return { rarity: "epic", price: 320, token_exclusive: false };
    return { rarity: "rare", price: 240, token_exclusive: false };
  }
  if (roll < 15) return { rarity: "legendary", price: 420, token_exclusive: true };
  if (roll < 45) return { rarity: "epic", price: 280, token_exclusive: false };
  if (roll < 80) return { rarity: "rare", price: 180, token_exclusive: false };
  return { rarity: "common", price: 120, token_exclusive: false };
}

function scanFolder(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((d) => d.isFile() && ALLOWED_EXTS.has(path.extname(d.name).toLowerCase()))
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
}

async function sbFetch(url, key, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      ...(options.headers || {}),
    },
  });
  return res;
}

async function ensureBucket(sbUrl, serviceKey, bucket) {
  const getRes = await sbFetch(`${sbUrl}/storage/v1/bucket/${encodeURIComponent(bucket)}`, serviceKey);
  if (getRes.ok) return;
  const createRes = await sbFetch(`${sbUrl}/storage/v1/bucket`, serviceKey, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: bucket, name: bucket, public: true }),
  });
  if (!createRes.ok && createRes.status !== 409) {
    const txt = await createRes.text().catch(() => "");
    throw new Error(`Failed creating Supabase bucket "${bucket}" (${createRes.status}): ${txt}`);
  }
}

async function listRemoteObjects(sbUrl, serviceKey, bucket, prefix) {
  const existing = new Set();
  let offset = 0;
  const limit = 1000;
  while (true) {
    const res = await sbFetch(`${sbUrl}/storage/v1/object/list/${encodeURIComponent(bucket)}`, serviceKey, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefix, limit, offset }),
    });
    if (!res.ok) break;
    const rows = await res.json();
    if (!Array.isArray(rows) || !rows.length) break;
    for (const r of rows) {
      if (r && r.name) existing.add(`${prefix}/${r.name}`);
    }
    if (rows.length < limit) break;
    offset += limit;
  }
  return existing;
}

async function runPool(items, concurrency, fn) {
  let idx = 0;
  let uploaded = 0;
  let skipped = 0;
  let failed = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length || 1) }, async () => {
    while (idx < items.length) {
      const i = idx++;
      const status = await fn(items[i], i, items.length);
      if (status === "uploaded") uploaded++;
      else if (status === "skipped") skipped++;
      else failed++;
    }
  });
  await Promise.all(workers);
  return { uploaded, skipped, failed };
}

async function main() {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  if (args.has("--help") || args.has("-h")) {
    console.log("Usage: node backend/upload_cosmetics.mjs [--local] [--force] [--dry-run] [--github <owner/repo>]");
    return;
  }

  // --github <owner/repo> (or --github=<owner/repo>): rewrite asset_url to the aurora-assets GitHub CDN.
  const ghIdx = argv.findIndex((a) => a === "--github" || a.startsWith("--github="));
  let githubRepo = "";
  if (ghIdx !== -1) {
    const raw = argv[ghIdx];
    githubRepo = (raw.includes("=") ? raw.slice(raw.indexOf("=") + 1) : argv[ghIdx + 1] || "")
      .trim()
      .replace(/^\/+|\/+$/g, "");
  }
  const useGithub = Boolean(githubRepo);

  const forceLocal = args.has("--local");
  const forceUpload = args.has("--force");
  const dryRun = args.has("--dry-run");
  const env = loadEnv();
  const canUpload = Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY && !forceLocal && !useGithub);

  const avFiles = scanFolder(path.join(RAW_DIR, "avatar_decors"));
  const npFiles = scanFolder(path.join(RAW_DIR, "nameplates"));

  console.log(`[cosmetics] Found ${avFiles.length} avatar_decors and ${npFiles.length} nameplates in raw_cosmetics/`);
  if (useGithub) {
    console.log(`[cosmetics] GitHub CDN mode (${GITHUB_BRANCH} branch of ${githubRepo}): rewriting asset_url to cdn.jsdelivr.net / raw.githubusercontent.com. No Supabase upload.`);
  }

  const seenIds = new Set();
  const uniqueId = (prefix, filename) => {
    const base = `${prefix}_${toSlug(filename)}`;
    let id = base;
    let n = 2;
    while (seenIds.has(id)) {
      id = `${base}_${n++}`;
    }
    seenIds.add(id);
    return id;
  };

  let existingRemote = new Set();
  if (canUpload && !dryRun) {
    console.log(`[cosmetics] Ensuring public Supabase bucket "${env.COSMETICS_BUCKET}" at ${env.SUPABASE_URL}...`);
    await ensureBucket(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, env.COSMETICS_BUCKET);
    if (!forceUpload) {
      const [avRemote, npRemote] = await Promise.all([
        listRemoteObjects(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, env.COSMETICS_BUCKET, "avatar_decors"),
        listRemoteObjects(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, env.COSMETICS_BUCKET, "nameplates"),
      ]);
      existingRemote = new Set([...avRemote, ...npRemote]);
      console.log(`[cosmetics] Found ${existingRemote.size} already uploaded objects in Supabase bucket "${env.COSMETICS_BUCKET}".`);
    }
  } else if (!useGithub && !canUpload) {
    console.log("[cosmetics] Generating catalog with local /cosmetics_media/ URLs (no SUPABASE_SERVICE_KEY or --local).");
  }

  const tasks = [];
  const items = [];

  for (const file of avFiles) {
    const ext = path.extname(file).toLowerCase();
    const isVideo = VIDEO_EXTS.has(ext);
    const id = uniqueId("av", file);
    const title = toTitle(file);
    const h = hashInt(file);
    const colors = AV_PALETTES[h % AV_PALETTES.length];
    const meta = priceAndRarity(h, isVideo);
    const collection = classifyCollection("avatar_decor", file.toLowerCase(), h);
    const encoded = encodeURIComponent(file);
    const remotePath = `avatar_decors/${file}`;
    const encodedRemote = `avatar_decors/${encoded}`;
    const localPath = path.join(RAW_DIR, "avatar_decors", file);
    const assetUrl = useGithub
      ? githubAssetUrl(githubRepo, encodedRemote, fs.statSync(localPath).size)
      : canUpload
        ? `${env.SUPABASE_URL}/storage/v1/object/public/${encodeURIComponent(env.COSMETICS_BUCKET)}/${encodedRemote}`
        : `/cosmetics_media/${encodedRemote}`;

    items.push({
      id,
      kind: "avatar_decor",
      ui_kind: "avatar_decor",
      name: title,
      price: meta.price,
      rarity: meta.rarity,
      collection,
      token_exclusive: meta.token_exclusive,
      token_redeemable: true,
      media_type: isVideo ? "video" : "image",
      black_bg: isVideo,
      asset_url: assetUrl,
      style: { ring: colors, anim: isVideo ? "pulse" : "static", effect: id },
    });

    if (canUpload && !dryRun) {
      tasks.push({
        localPath: path.join(RAW_DIR, "avatar_decors", file),
        remotePath,
        encodedRemote,
        mime: MIME_BY_EXT[ext] || "application/octet-stream",
      });
    }
  }

  for (const file of npFiles) {
    const ext = path.extname(file).toLowerCase();
    const isVideo = VIDEO_EXTS.has(ext);
    const id = uniqueId("np", file);
    const title = toTitle(file);
    const h = hashInt(file);
    const colors = NP_PALETTES[h % NP_PALETTES.length];
    const meta = priceAndRarity(h, isVideo);
    const collection = classifyCollection("nameplate", file.toLowerCase(), h);
    const encoded = encodeURIComponent(file);
    const remotePath = `nameplates/${file}`;
    const encodedRemote = `nameplates/${encoded}`;
    const localPath = path.join(RAW_DIR, "nameplates", file);
    const assetUrl = useGithub
      ? githubAssetUrl(githubRepo, encodedRemote, fs.statSync(localPath).size)
      : canUpload
        ? `${env.SUPABASE_URL}/storage/v1/object/public/${encodeURIComponent(env.COSMETICS_BUCKET)}/${encodedRemote}`
        : `/cosmetics_media/${encodedRemote}`;

    items.push({
      id,
      kind: "banner",
      ui_kind: "nameplate",
      name: title,
      price: meta.price,
      rarity: meta.rarity,
      collection,
      token_exclusive: meta.token_exclusive,
      token_redeemable: true,
      media_type: isVideo ? "video" : "image",
      black_bg: isVideo,
      asset_url: assetUrl,
      style: { gradient: colors, aspect: "16:5", anim: isVideo ? "drift" : "static", effect: id },
    });

    if (canUpload && !dryRun) {
      tasks.push({
        localPath: path.join(RAW_DIR, "nameplates", file),
        remotePath,
        encodedRemote,
        mime: MIME_BY_EXT[ext] || "application/octet-stream",
      });
    }
  }

  if (canUpload && !dryRun && tasks.length) {
    const res = await runPool(tasks, 6, async (t) => {
      if (!forceUpload && existingRemote.has(t.remotePath)) return "skipped";
      const buf = fs.readFileSync(t.localPath);
      const upUrl = `${env.SUPABASE_URL}/storage/v1/object/${encodeURIComponent(env.COSMETICS_BUCKET)}/${t.encodedRemote}`;
      const upRes = await sbFetch(upUrl, env.SUPABASE_SERVICE_KEY, {
        method: "POST",
        headers: {
          "Content-Type": t.mime,
          "x-upsert": "true",
          "cache-control": "31536000",
        },
        body: buf,
      });
      if (!upRes.ok) {
        const msg = await upRes.text().catch(() => "");
        console.warn(`[cosmetics] Upload failed (${upRes.status}) for ${t.remotePath}: ${msg}`);
        return "failed";
      }
      return "uploaded";
    });
    console.log(`[cosmetics] Upload summary: uploaded=${res.uploaded}, skipped=${res.skipped}, failed=${res.failed}`);
  }

  const catalog = {
    version: 30,
    generated_at: new Date().toISOString(),
    source_mode: useGithub ? "github" : canUpload ? "supabase" : "local",
    bucket: env.COSMETICS_BUCKET,
    ...(useGithub ? { github_repo: githubRepo, github_branch: GITHUB_BRANCH } : {}),
    collections: COLLECTIONS,
    counts: { avatar_decors: avFiles.length, nameplates: npFiles.length, total: items.length },
    items,
  };

  if (!dryRun) {
    fs.writeFileSync(CATALOG_PATH, JSON.stringify(catalog, null, 2), "utf8");
    console.log(`[cosmetics] Wrote ${CATALOG_PATH} (${items.length} items)`);
  } else {
    console.log(`[cosmetics] Dry run complete (${items.length} items ready)`);
  }
}

main().catch((err) => {
  console.error("[cosmetics] Fatal:", err);
  process.exit(1);
});
