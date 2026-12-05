-- LokaChat v19: AI tables and RPCs. Safe to re-run.
-- Run after schema.sql and v4-v12.
-- Embeddings are 768-dim: request output_dimensionality=768 from the Gemini model.
-- Never mix vectors from different embedding models.

begin;

create schema if not exists extensions;
create extension if not exists vector with schema extensions;
set local search_path = public, extensions;

-- Safety columns. 'unreviewed' keeps existing posts visible.
-- The ingest pipeline sets 'pending' as soon as it picks up an upload.
alter table public.posts
  add column if not exists moderation_status text not null default 'unreviewed'
    check (moderation_status in ('unreviewed','pending','approved','flagged','rejected')),
  add column if not exists moderation_labels jsonb not null default '[]'::jsonb,
  add column if not exists perceptual_hash text;

create index if not exists posts_phash_idx on public.posts (perceptual_hash)
  where perceptual_hash is not null;

create table if not exists public.video_chunks (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  start_sec int not null check (start_sec >= 0),
  end_sec int not null check (end_sec > start_sec),
  transcript_text text,
  visual_ocr_text text,
  combined_text text not null,
  embedding vector(768),
  embedding_model text,
  created_at timestamptz not null default now(),
  unique (post_id, start_sec)
);
create index if not exists video_chunks_embedding_idx
  on public.video_chunks using hnsw (embedding vector_cosine_ops);

create table if not exists public.post_embeddings (
  post_id uuid primary key references public.posts(id) on delete cascade,
  embedding vector(768) not null,
  embedding_model text,
  updated_at timestamptz not null default now()
);
create index if not exists post_embeddings_embedding_idx
  on public.post_embeddings using hnsw (embedding vector_cosine_ops);

create table if not exists public.user_interest_vectors (
  user_id uuid primary key,
  embedding vector(768) not null,
  embedding_model text,
  updated_at timestamptz not null default now()
);

-- Ranking signals, filled by the backend. Both rates are 0..1.
create table if not exists public.post_rank_stats (
  post_id uuid primary key references public.posts(id) on delete cascade,
  completion_rate real not null default 0 check (completion_rate between 0 and 1),
  engagement_rate real not null default 0 check (engagement_rate between 0 and 1),
  trending_score real not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists post_rank_stats_trending_idx
  on public.post_rank_stats (trending_score desc);

create table if not exists public.comment_clusters (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  cluster_label text not null,
  summary text not null,
  comment_count int not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists comment_clusters_post_idx on public.comment_clusters (post_id);

create table if not exists public.post_audio_tracks (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  lang_code text not null,
  audio_url text,
  status text not null default 'pending'
    check (status in ('pending','processing','ready','failed')),
  created_at timestamptz not null default now(),
  unique (post_id, lang_code)
);

alter table public.post_audio_tracks add column if not exists translated_text jsonb;

alter table public.user_interest_vectors drop constraint if exists user_interest_user_fk;
alter table public.user_interest_vectors add constraint user_interest_user_fk
  foreign key (user_id) references public.users(id) on delete cascade;

-- Backend-only access: RLS on, no policies. service_role bypasses RLS.
alter table public.video_chunks          enable row level security;
alter table public.post_embeddings       enable row level security;
alter table public.user_interest_vectors enable row level security;
alter table public.post_rank_stats       enable row level security;
alter table public.comment_clusters      enable row level security;
alter table public.post_audio_tracks     enable row level security;

-- Two-stage feed: vector + trending + newest candidates, then rank.
-- Followed creators are blended in by the backend.
create or replace function public.match_recommended_posts(
  user_uuid uuid,
  match_count int default 20
)
returns table (post_id uuid, score double precision, similarity double precision)
language plpgsql
set search_path = public, extensions
as $$
#variable_conflict use_column
declare
  interest vector(768);
begin
  select u.embedding into interest
    from user_interest_vectors u where u.user_id = user_uuid;

  -- HNSW returns at most ef_search rows (default 40).
  perform set_config('hnsw.ef_search', '200', true);

  return query
  with candidates as (
    (select e.post_id as pid from post_embeddings e
      where interest is not null
      order by e.embedding <=> interest limit 200)
    union
    (select s.post_id from post_rank_stats s
      order by s.trending_score desc limit 50)
    union
    (select p.id from posts p
      where p.visibility = 'public' and p.type = 'video'
      order by p.created_at desc limit 50)
  ),
  scored as (
    select p.id as pid,
      coalesce(1 - (e.embedding <=> interest), 0)::double precision as sim,
      coalesce(s.completion_rate, 0)::double precision as completion,
      coalesce(s.engagement_rate, 0)::double precision as engagement,
      -- 3-day half-life
      power(0.5::double precision,
        greatest(extract(epoch from now() - p.created_at), 0)::double precision / 259200) as freshness
    from candidates c
    join posts p on p.id = c.pid
    left join post_embeddings e on e.post_id = p.id
    left join post_rank_stats s on s.post_id = p.id
    where p.moderation_status in ('approved','unreviewed')
      and p.visibility = 'public' and p.type in ('video','photo')
      and not coalesce(p.is_sponsored, false)
  )
  select x.pid,
         0.45 * x.sim + 0.25 * x.completion
           + 0.15 * x.engagement + 0.15 * x.freshness,
         x.sim
  from scored x
  order by 2 desc
  limit greatest(match_count, 0);
end;
$$;

-- Timestamp-aware chunk retrieval for one video.
-- Pass current_sec only when the question refers to "this", "here", etc.
create or replace function public.match_video_chunks(
  p_post_id uuid,
  query_embedding vector(768),
  current_sec int default null,
  match_count int default 6
)
returns table (start_sec int, end_sec int, combined_text text, score double precision)
language sql stable
set search_path = public, extensions
as $$
  select c.start_sec, c.end_sec, c.combined_text,
    coalesce(1 - (c.embedding <=> query_embedding), 0)
    + case when current_sec is not null
            and c.end_sec > current_sec - 60
            and c.start_sec <= current_sec + 15
           then 0.35 else 0 end as score
  from video_chunks c
  where c.post_id = p_post_id
  order by score desc
  limit greatest(match_count, 0);
$$;

revoke all on function public.match_recommended_posts(uuid, int)
  from public, anon, authenticated;
revoke all on function public.match_video_chunks(uuid, vector, int, int)
  from public, anon, authenticated;
grant execute on function public.match_recommended_posts(uuid, int) to service_role;
grant execute on function public.match_video_chunks(uuid, vector, int, int) to service_role;

grant all on public.video_chunks, public.post_embeddings, public.user_interest_vectors,
  public.post_rank_stats, public.comment_clusters, public.post_audio_tracks
  to service_role;

commit;
