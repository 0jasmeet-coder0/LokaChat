/**
 * LokaChat v31 - Official Sticker Packs Ingest & Supabase Uploader
 *
 * Scans all subfolders inside raw_stickers/:
 *   raw_stickers/<PackName>/*.png (also .webp, .gif, .jpg, .jpeg)
 *
 * Uploads images to the public Supabase Storage bucket "stickers"
 * and upserts each subfolder as an official public default pack
 * (creator_id = null, is_public = true, is_default = true) in
 * public.sticker_packs and public.stickers.
 *
 * Usage:
 *   node backend/upload_stickers.mjs                # upload images & upsert packs/stickers
 *   node backend/upload_stickers.mjs --github <owner/repo>  # skip Storage; upsert packs/stickers from the aurora-assets GitHub CDN (jsDelivr, raw.githubusercontent.com for >19 MB files)
 *   node backend/upload_stickers.mjs --force        # re-upload all images even if already in Storage
 *   node backend/upload_stickers.mjs --skip-upload  # skip Storage upload, upsert DB rows only
 *   node backend/upload_stickers.mjs --dry-run      # preview packs, tags, and URLs without changes
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const RAW_DIR = path.join(ROOT_DIR, "raw_stickers");

const ALLOWED_EXTS = new Set([".png", ".webp", ".gif", ".jpg", ".jpeg"]);
const MIME_BY_EXT = {
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

// jsDelivr caps a single gh file at 20 MB; above the 19 MB safety margin we serve straight from GitHub raw.
const RAW_URL_THRESHOLD_BYTES = 19 * 1024 * 1024;
const GITHUB_BRANCH = "main";

/**
 * Build a card-free GitHub CDN URL for a sticker asset.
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
    SUPABASE_SERVICE_KEY:
      process.env.SUPABASE_SERVICE_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      envFromFiles.SUPABASE_SERVICE_KEY ||
      envFromFiles.SUPABASE_SERVICE_ROLE_KEY ||
      "",
    STICKERS_BUCKET: process.env.STICKERS_BUCKET || envFromFiles.STICKERS_BUCKET || "stickers",
  };
}

function toSlug(name) {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return clean || crypto.createHash("sha1").update(name).digest("hex").slice(0, 10);
}

function toPackTitle(folderName) {
  const normalized = folderName.replace(/[_]+/g, " ").replace(/\s{2,}/g, " ").trim();
  if (/^outline$/i.test(normalized)) return "Loka Stickers";
  const titled = normalized
    .split(" ")
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ""))
    .join(" ")
    .trim();
  return (titled || "Stickers").slice(0, 60).trim();
}

function toEmojiTag(filename) {
  let base = path.basename(filename, path.extname(filename));
  base = base.replace(/[_]+/g, " ").replace(/\s{2,}/g, " ").trim();
  // Strip trailing size suffixes such as " 256", "_512", "-128", " 256x256"
  base = base.replace(/(?:[\s_-]+(?:\d{2,4}x\d{2,4}|\d{2,4}))+$/i, "").trim();
  if (!base) {
    base = path.basename(filename, path.extname(filename)).trim();
  }
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function deterministicUuid(seed) {
  const buf = crypto.createHash("sha1").update(seed).digest().subarray(0, 16);
  buf[6] = (buf[6] & 0x0f) | 0x50; // version 5
  buf[8] = (buf[8] & 0x3f) | 0x80; // variant RFC 4122
  const hex = buf.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function scanSubfolders(rawDir) {
  if (!fs.existsSync(rawDir)) return [];
  const entries = fs
    .readdirSync(rawDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));

  const packs = [];
  for (const entry of entries) {
    const dirPath = path.join(rawDir, entry.name);
    const files = fs
      .readdirSync(dirPath, { withFileTypes: true })
      .filter((f) => f.isFile() && ALLOWED_EXTS.has(path.extname(f.name).toLowerCase()))
      .map((f) => f.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));

    if (!files.length) {
      console.warn(`[stickers] Skipping empty subfolder: ${entry.name}`);
      continue;
    }

    packs.push({
      folderName: entry.name,
      folderSlug: toSlug(entry.name),
      packTitle: toPackTitle(entry.name),
      dirPath,
      files,
    });
  }
  return packs;
}

async function sbFetch(url, key, options = {}) {
  return fetch(url, {
    ...options,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      ...(options.headers || {}),
    },
  });
}

async function ensureBucket(sbUrl, serviceKey, bucket) {
  const getRes = await sbFetch(`${sbUrl}/storage/v1/bucket/${encodeURIComponent(bucket)}`, serviceKey);
  if (getRes.ok) {
    const info = await getRes.json().catch(() => null);
    if (info && info.public === false) {
      const updRes = await sbFetch(`${sbUrl}/storage/v1/bucket/${encodeURIComponent(bucket)}`, serviceKey, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: bucket, name: bucket, public: true }),
      });
      if (!updRes.ok) {
        const txt = await updRes.text().catch(() => "");
        console.warn(`[stickers] Could not mark bucket "${bucket}" public (${updRes.status}): ${txt}`);
      }
    }
    return;
  }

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
      if (r && r.name && r.id !== null) {
        existing.add(`${prefix}/${r.name}`);
      }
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

async function findExistingOfficialPack(env, packTitle) {
  const baseUrl = `${env.SUPABASE_URL}/rest/v1/sticker_packs`;
  const titles = packTitle === "Loka Stickers" ? ["Loka Stickers", "Outline"] : [packTitle];
  let hasIsDefault = true;
  for (const title of titles) {
    const withDefaultUrl = `${baseUrl}?select=id,title,is_default,creator_id&title=eq.${encodeURIComponent(title)}&or=(creator_id.is.null,is_default.eq.true)&limit=1`;
    let res = await sbFetch(withDefaultUrl, env.SUPABASE_SERVICE_KEY);
    if (res.ok) {
      const rows = await res.json();
      if (rows?.[0]) return { existing: rows[0], hasIsDefault: true };
      continue;
    }

    const errText = await res.text().catch(() => "");
    if (errText.includes("is_default")) {
      hasIsDefault = false;
      const fallbackUrl = `${baseUrl}?select=id,title,creator_id&title=eq.${encodeURIComponent(title)}&creator_id=is.null&limit=1`;
      res = await sbFetch(fallbackUrl, env.SUPABASE_SERVICE_KEY);
      if (res.ok) {
        const rows = await res.json();
        if (rows?.[0]) return { existing: rows[0], hasIsDefault: false };
        continue;
      }
    }
    throw new Error(`Failed querying sticker_packs (${res.status}): ${errText}`);
  }
  return { existing: null, hasIsDefault };
}

async function upsertPackAndStickers(env, pack, items) {
  const { existing, hasIsDefault } = await findExistingOfficialPack(env, pack.packTitle);
  const packId = existing?.id || deterministicUuid(`lokachat:official_sticker_pack:${pack.folderSlug}`);
  const coverUrl = items[0].imageUrl;

  const packPayload = {
    id: packId,
    creator_id: null,
    title: pack.packTitle,
    cover_url: coverUrl,
    is_public: true,
    ...(hasIsDefault ? { is_default: true } : {}),
  };

  const packRes = await sbFetch(`${env.SUPABASE_URL}/rest/v1/sticker_packs?on_conflict=id`, env.SUPABASE_SERVICE_KEY, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=representation",
    },
    body: JSON.stringify(packPayload),
  });

  if (!packRes.ok) {
    const txt = await packRes.text().catch(() => "");
    if (txt.includes("creator_id") || txt.includes("is_default")) {
      throw new Error(
        `sticker_packs schema needs official default pack support. Re-run backend/migrations/v31_media_ai.sql in Supabase SQL Editor.\nDetails (${packRes.status}): ${txt}`
      );
    }
    throw new Error(`Failed upserting sticker_packs for "${pack.packTitle}" (${packRes.status}): ${txt}`);
  }

  // Fetch existing stickers for this pack to preserve IDs where image_url already matches
  const existingStickersRes = await sbFetch(
    `${env.SUPABASE_URL}/rest/v1/stickers?select=id,image_url&pack_id=eq.${encodeURIComponent(packId)}&limit=2000`,
    env.SUPABASE_SERVICE_KEY
  );
  const existingRows = existingStickersRes.ok ? await existingStickersRes.json().catch(() => []) : [];
  const existingById = new Map();
  const existingByUrl = new Map();
  for (const row of existingRows) {
    existingById.set(row.id, row);
    if (row.image_url) existingByUrl.set(row.image_url, row.id);
  }

  const stickerRows = items.map((item) => {
    const detId = deterministicUuid(`lokachat:official_sticker:${pack.folderSlug}:${item.file}`);
    const id = existingById.has(detId) ? detId : existingByUrl.get(item.imageUrl) || detId;
    return {
      id,
      pack_id: packId,
      image_url: item.imageUrl,
      emoji_tag: item.emojiTag,
      sort_order: item.sortOrder,
    };
  });

  const keepIds = new Set(stickerRows.map((s) => s.id));
  const CHUNK_SIZE = 100;
  for (let i = 0; i < stickerRows.length; i += CHUNK_SIZE) {
    const chunk = stickerRows.slice(i, i + CHUNK_SIZE);
    const stkRes = await sbFetch(`${env.SUPABASE_URL}/rest/v1/stickers?on_conflict=id`, env.SUPABASE_SERVICE_KEY, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(chunk),
    });
    if (!stkRes.ok) {
      const txt = await stkRes.text().catch(() => "");
      throw new Error(`Failed upserting stickers batch for "${pack.packTitle}" (${stkRes.status}): ${txt}`);
    }
  }

  // Delete any orphaned sticker rows no longer present in the folder
  const staleIds = existingRows.map((r) => r.id).filter((id) => !keepIds.has(id));
  if (staleIds.length) {
    const inList = staleIds.join(",");
    const delRes = await sbFetch(
      `${env.SUPABASE_URL}/rest/v1/stickers?pack_id=eq.${encodeURIComponent(packId)}&id=in.(${encodeURIComponent(inList)})`,
      env.SUPABASE_SERVICE_KEY,
      { method: "DELETE" }
    );
    if (!delRes.ok) {
      const txt = await delRes.text().catch(() => "");
      console.warn(`[stickers] Warning: could not prune ${staleIds.length} stale stickers (${delRes.status}): ${txt}`);
    }
  }

  return { packId, upsertedStickers: stickerRows.length, pruned: staleIds.length, hasIsDefault };
}

async function main() {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  if (args.has("--help") || args.has("-h")) {
    console.log("Usage: node backend/upload_stickers.mjs [--force] [--skip-upload] [--dry-run] [--github <owner/repo>]");
    return;
  }

  // --github <owner/repo> (or --github=<owner/repo>): serve stickers from the aurora-assets GitHub CDN instead of Supabase Storage.
  const ghIdx = argv.findIndex((a) => a === "--github" || a.startsWith("--github="));
  let githubRepo = "";
  if (ghIdx !== -1) {
    const raw = argv[ghIdx];
    githubRepo = (raw.includes("=") ? raw.slice(raw.indexOf("=") + 1) : argv[ghIdx + 1] || "")
      .trim()
      .replace(/^\/+|\/+$/g, "");
  }
  const useGithub = Boolean(githubRepo);

  const forceUpload = args.has("--force");
  // GitHub CDN mode never touches Supabase Storage — only the Postgres rows are upserted.
  const skipUpload = args.has("--skip-upload") || useGithub;
  const dryRun = args.has("--dry-run");
  const env = loadEnv();

  const packs = scanSubfolders(RAW_DIR);
  if (!packs.length) {
    console.log(`[stickers] No sticker subfolders with images found in ${RAW_DIR}`);
    return;
  }

  const totalFiles = packs.reduce((sum, p) => sum + p.files.length, 0);
  console.log(`[stickers] Found ${packs.length} pack(s) with ${totalFiles} sticker(s) in raw_stickers/`);
  if (useGithub) {
    console.log(`[stickers] GitHub CDN mode (${GITHUB_BRANCH} branch of ${githubRepo}): image_url -> cdn.jsdelivr.net / raw.githubusercontent.com. Storage upload skipped; only sticker_packs/stickers rows are upserted.`);
  }

  if (!dryRun && (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY)) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_KEY (set in environment or .env / backend/.env)");
  }

  if (!dryRun && !skipUpload) {
    console.log(`[stickers] Ensuring public Supabase bucket "${env.STICKERS_BUCKET}" at ${env.SUPABASE_URL}...`);
    await ensureBucket(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, env.STICKERS_BUCKET);
  }

  for (const pack of packs) {
    const items = pack.files.map((file, idx) => {
      const ext = path.extname(file).toLowerCase();
      const localPath = path.join(pack.dirPath, file);
      const remotePath = `${pack.folderSlug}/${file}`;
      const encodedRemote = `${encodeURIComponent(pack.folderSlug)}/${encodeURIComponent(file)}`;
      // GitHub CDN keeps the original folder name (e.g. stickers/Outline/<file>) rather than the DB slug.
      const githubRemote = `stickers/${encodeURIComponent(pack.folderName)}/${encodeURIComponent(file)}`;
      const baseHost = env.SUPABASE_URL || "https://<SUPABASE_PROJECT>.supabase.co";
      const storageUrl = `${baseHost}/storage/v1/object/public/${encodeURIComponent(env.STICKERS_BUCKET)}/${encodedRemote}`;
      const imageUrl = useGithub
        ? githubAssetUrl(githubRepo, githubRemote, fs.statSync(localPath).size)
        : storageUrl;

      return {
        file,
        ext,
        mime: MIME_BY_EXT[ext] || "application/octet-stream",
        localPath,
        remotePath,
        encodedRemote,
        emojiTag: toEmojiTag(file),
        sortOrder: idx,
        imageUrl,
      };
    });

    if (dryRun) {
      console.log(`\n[stickers] [DRY RUN] Pack "${pack.packTitle}" (${items.length} stickers, folder="${pack.folderName}")`);
      console.log(`  cover_url: ${items[0].imageUrl}`);
      for (const sample of items.slice(0, 5)) {
        console.log(`  - ${sample.file} -> emoji_tag="${sample.emojiTag}"`);
      }
      if (items.length > 5) {
        console.log(`  ... and ${items.length - 5} more`);
      }
      continue;
    }

    if (!skipUpload) {
      const existingRemote = forceUpload
        ? new Set()
        : await listRemoteObjects(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, env.STICKERS_BUCKET, pack.folderSlug);

      const res = await runPool(items, 6, async (item) => {
        if (!forceUpload && existingRemote.has(item.remotePath)) return "skipped";
        const buf = fs.readFileSync(item.localPath);
        const upUrl = `${env.SUPABASE_URL}/storage/v1/object/${encodeURIComponent(env.STICKERS_BUCKET)}/${item.encodedRemote}`;
        const upRes = await sbFetch(upUrl, env.SUPABASE_SERVICE_KEY, {
          method: "POST",
          headers: {
            "Content-Type": item.mime,
            "x-upsert": "true",
            "cache-control": "31536000",
          },
          body: buf,
        });
        if (!upRes.ok) {
          const msg = await upRes.text().catch(() => "");
          console.warn(`[stickers] Upload failed (${upRes.status}) for ${item.remotePath}: ${msg}`);
          return "failed";
        }
        return "uploaded";
      });

      console.log(
        `[stickers] Storage "${pack.packTitle}": uploaded=${res.uploaded}, skipped=${res.skipped}, failed=${res.failed}`
      );
      if (res.failed > 0) {
        throw new Error(`Aborting DB upsert for "${pack.packTitle}" because ${res.failed} upload(s) failed.`);
      }
    }

    const dbRes = await upsertPackAndStickers(env, pack, items);
    console.log(
      `[stickers] Upserted pack "${pack.packTitle}" (id=${dbRes.packId}, stickers=${dbRes.upsertedStickers}, pruned=${dbRes.pruned}, is_default=${dbRes.hasIsDefault})`
    );
  }

  console.log("[stickers] Done.");
}

main().catch((err) => {
  console.error("[stickers] Fatal:", err);
  process.exit(1);
});
