-- =====================================================================
-- LokaChat v31: Zero-Budget Hybrid Media, On-Demand AI Cache & Shared Sticker Packs
-- Run in Supabase SQL Editor after v27.sql / v31_chat_settings.sql.
-- Safe to re-run (idempotent).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. media_assets: tracks uploaded media across Cloudflare R2, Backblaze B2 & Supabase
-- ---------------------------------------------------------------------
create table if not exists public.media_assets (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.users(id) on delete cascade,
  media_type       text not null check (media_type in ('reel', 'chat_media', 'long_video', 'sticker', 'image', 'story', 'post', 'other')),
  storage_provider text not null check (storage_provider in ('r2', 'b2', 'supabase')),
  object_key       text not null,
  public_url       text not null,
  bytes            bigint not null default 0 check (bytes >= 0),
  duration_sec     real not null default 0 check (duration_sec >= 0),
  created_at       timestamptz not null default now()
);

create index if not exists media_assets_user_idx on public.media_assets (user_id, created_at desc);
create index if not exists media_assets_key_idx  on public.media_assets (object_key);

-- ---------------------------------------------------------------------
-- 2. ai_cache: cost-controlled on-demand AI cache (zero auto-ingestion)
-- ---------------------------------------------------------------------
create table if not exists public.ai_cache (
  id           uuid primary key default gen_random_uuid(),
  video_id     uuid not null references public.posts(id) on delete cascade,
  feature_type text not null check (feature_type in ('summary', 'chapters_rag', 'comment_clusters')),
  payload_json jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  unique (video_id, feature_type)
);

create index if not exists ai_cache_video_feature_idx on public.ai_cache (video_id, feature_type);

-- ---------------------------------------------------------------------
-- 3. Shared WhatsApp-style sticker packs
-- ---------------------------------------------------------------------
create table if not exists public.sticker_packs (
  id            uuid primary key default gen_random_uuid(),
  creator_id    uuid references public.users(id) on delete cascade,
  title         text not null check (char_length(trim(title)) between 1 and 60),
  cover_url     text not null default '',
  is_public     boolean not null default true,
  is_default    boolean not null default false,
  install_count integer not null default 0 check (install_count >= 0),
  created_at    timestamptz not null default now()
);

-- Ensure existing databases allow official default packs (creator_id IS NULL, is_default = true)
alter table public.sticker_packs alter column creator_id drop not null;
alter table public.sticker_packs add column if not exists is_default boolean not null default false;

create index if not exists sticker_packs_public_idx  on public.sticker_packs (is_public, install_count desc, created_at desc);
create index if not exists sticker_packs_creator_idx on public.sticker_packs (creator_id, created_at desc);
create index if not exists sticker_packs_default_idx on public.sticker_packs (is_default) where is_default = true;

create table if not exists public.stickers (
  id         uuid primary key default gen_random_uuid(),
  pack_id    uuid not null references public.sticker_packs(id) on delete cascade,
  image_url  text not null,
  emoji_tag  text not null default '',
  sort_order integer not null default 0
);

create index if not exists stickers_pack_idx on public.stickers (pack_id, sort_order asc);

create table if not exists public.user_sticker_packs (
  user_id      uuid not null references public.users(id) on delete cascade,
  pack_id      uuid not null references public.sticker_packs(id) on delete cascade,
  installed_at timestamptz not null default now(),
  primary key (user_id, pack_id)
);

create index if not exists user_sticker_packs_user_idx on public.user_sticker_packs (user_id);

-- ---------------------------------------------------------------------
-- 4. Row Level Security (writes go through FastAPI service_role)
-- ---------------------------------------------------------------------
alter table public.media_assets       enable row level security;
alter table public.ai_cache           enable row level security;
alter table public.sticker_packs      enable row level security;
alter table public.stickers           enable row level security;
alter table public.user_sticker_packs enable row level security;

drop policy if exists media_assets_read_own on public.media_assets;
create policy media_assets_read_own on public.media_assets
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists sticker_packs_read_visible on public.sticker_packs;
create policy sticker_packs_read_visible on public.sticker_packs
  for select to authenticated
  using (is_public = true or creator_id = auth.uid());

drop policy if exists stickers_read_visible on public.stickers;
create policy stickers_read_visible on public.stickers
  for select to authenticated
  using (
    exists (
      select 1 from public.sticker_packs p
      where p.id = pack_id and (p.is_public = true or p.creator_id = auth.uid())
    )
  );

drop policy if exists user_sticker_packs_read_own on public.user_sticker_packs;
create policy user_sticker_packs_read_own on public.user_sticker_packs
  for select to authenticated
  using (user_id = auth.uid());
