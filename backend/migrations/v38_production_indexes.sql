-- =====================================================================
-- LokaChat / Aurora v38: Production Search, Hot Indexes, 2-Hop Mutual Graph & RLS Audit
-- Run in Supabase SQL Editor. Safe to re-run (100% idempotent).
--
-- 1. Enables `pg_trgm` extension for fast typo-tolerant fuzzy search.
-- 2. Creates GIN trigram inverted indexes (`gin_trgm_ops`) on:
--      - public.users(username)
--      - public.users(display_name)
--      - public.posts(caption) and public.posts(title)
-- 3. Creates composite B-tree indexes on all hot sort/filter columns:
--      - posts(created_at DESC), posts(author_id, created_at DESC)
--      - messages(conversation_id, created_at DESC)
--      - notifications(user_id, created_at DESC) [when table exists]
--      - follows(follower_id, following_id), follows(following_id, created_at DESC)
--      - post_likes, comments, post_reposts, saved_posts, conversation_members
--      - notes(expires_at) & ephemeral_notes(expires_at)
-- 4. Adds 2-hop mutual graph RPC `get_suggested_accounts(uuid, int)`,
--    fuzzy search RPCs (`search_users_fuzzy`, `search_posts_fuzzy`), and
--    batched chat helper `get_latest_messages(uuid[])`.
-- 5. Audits Row-Level Security (RLS) across all tables in `public` and
--    enforces `security_invoker = true` on views.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Enable pg_trgm extension
-- ---------------------------------------------------------------------
create extension if not exists pg_trgm;
set local search_path = public, extensions;

-- ---------------------------------------------------------------------
-- 2. GIN Trigram Inverted Indexes (fuzzy typo-tolerant search)
-- ---------------------------------------------------------------------
create index if not exists users_username_trgm_idx
  on public.users using gin (username gin_trgm_ops);

create index if not exists users_display_name_trgm_idx
  on public.users using gin (display_name gin_trgm_ops);

create index if not exists posts_caption_trgm_idx
  on public.posts using gin (caption gin_trgm_ops);

create index if not exists posts_title_trgm_idx
  on public.posts using gin (title gin_trgm_ops);

-- ---------------------------------------------------------------------
-- 3. Composite B-Tree Indexes for Hot Feeds, Chats, Notifications & Notes
-- ---------------------------------------------------------------------
create index if not exists posts_created_at_desc_idx
  on public.posts (created_at desc);

create index if not exists posts_author_created_idx
  on public.posts (author_id, created_at desc);

create index if not exists posts_public_feed_idx
  on public.posts (visibility, is_sponsored, type, created_at desc);

create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at desc);

create index if not exists follows_pair_idx
  on public.follows (follower_id, following_id);

create index if not exists follows_following_created_idx
  on public.follows (following_id, created_at desc);

create index if not exists follows_follower_created_idx
  on public.follows (follower_id, created_at desc);

create index if not exists post_likes_post_created_idx
  on public.post_likes (post_id, created_at desc);

create index if not exists post_likes_user_created_idx
  on public.post_likes (user_id, created_at desc);

create index if not exists comments_post_created_idx
  on public.comments (post_id, created_at desc);

create index if not exists conversations_last_msg_idx
  on public.conversations (last_message_at desc nulls last);

create index if not exists conversation_members_user_conv_idx
  on public.conversation_members (user_id, conversation_id);

-- Guard optional/evolved tables safely so migration never aborts
do $$
begin
  if to_regclass('public.ephemeral_notes') is not null then
    execute 'create index if not exists ephemeral_notes_expires_idx on public.ephemeral_notes (expires_at)';
  end if;

  if to_regclass('public.notes') is not null then
    execute 'create index if not exists notes_expires_idx on public.notes (expires_at)';
  end if;

  if to_regclass('public.notifications') is not null then
    execute 'create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc)';
  end if;

  if to_regclass('public.post_reposts') is not null then
    execute 'create index if not exists post_reposts_post_user_idx on public.post_reposts (post_id, user_id, created_at desc)';
  end if;

  if to_regclass('public.saved_posts') is not null then
    execute 'create index if not exists saved_posts_user_created_idx on public.saved_posts (user_id, created_at desc)';
  end if;

  if to_regclass('public.message_reactions') is not null then
    execute 'create index if not exists message_reactions_conv_updated_idx on public.message_reactions (conversation_id, updated_at desc)';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 4. 2-Hop Mutual Graph RPC ("Accounts to follow") & Fuzzy Search RPCs
-- ---------------------------------------------------------------------
create or replace function public.get_suggested_accounts(
  p_user_id uuid,
  p_limit int default 30
)
returns table (
  id uuid,
  username text,
  display_name text,
  bio text,
  avatar_path text,
  oauth_avatar_url text,
  is_official boolean,
  creator_milestone_badge boolean,
  verified_business_badge boolean,
  account_privacy text,
  mutuals bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with my_follows as (
    select f.following_id
    from public.follows f
    where f.follower_id = p_user_id
  ),
  blocked_ids as (
    select b.blocked_id as uid from public.blocks b where b.blocker_id = p_user_id
    union
    select b.blocker_id as uid from public.blocks b where b.blocked_id = p_user_id
  ),
  two_hop as (
    select
      f2.following_id as candidate_id,
      count(distinct f2.follower_id)::bigint as mutual_count
    from public.follows f1
    join public.follows f2 on f2.follower_id = f1.following_id
    where f1.follower_id = p_user_id
      and f2.following_id <> p_user_id
      and not exists (select 1 from my_follows mf where mf.following_id = f2.following_id)
      and not exists (select 1 from blocked_ids blk where blk.uid = f2.following_id)
    group by f2.following_id
  )
  select
    u.id,
    u.username,
    u.display_name,
    u.bio,
    u.avatar_path,
    u.oauth_avatar_url,
    coalesce(u.is_official, false) as is_official,
    coalesce(u.creator_milestone_badge, false) as creator_milestone_badge,
    coalesce(u.verified_business_badge, false) as verified_business_badge,
    coalesce(u.account_privacy, 'public') as account_privacy,
    t.mutual_count as mutuals
  from two_hop t
  join public.users u on u.id = t.candidate_id
  where u.is_verified = true
  order by t.mutual_count desc, u.created_at desc
  limit greatest(1, least(coalesce(p_limit, 30), 100));
$$;

revoke all on function public.get_suggested_accounts(uuid, int) from public, anon, authenticated;
grant execute on function public.get_suggested_accounts(uuid, int) to service_role;

-- Typo-tolerant user search powered by GIN pg_trgm indexes
create or replace function public.search_users_fuzzy(
  p_query text,
  p_limit int default 15,
  p_offset int default 0
)
returns table (
  id uuid,
  username text,
  display_name text,
  bio text,
  avatar_path text,
  oauth_avatar_url text,
  is_official boolean,
  creator_milestone_badge boolean,
  verified_business_badge boolean,
  account_privacy text,
  score real
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  with q as (
    select lower(trim(coalesce(p_query, ''))) as term
  )
  select
    u.id,
    u.username,
    u.display_name,
    u.bio,
    u.avatar_path,
    u.oauth_avatar_url,
    coalesce(u.is_official, false) as is_official,
    coalesce(u.creator_milestone_badge, false) as creator_milestone_badge,
    coalesce(u.verified_business_badge, false) as verified_business_badge,
    coalesce(u.account_privacy, 'public') as account_privacy,
    greatest(
      similarity(lower(u.username), q.term),
      similarity(lower(u.display_name), q.term),
      case when u.username ilike ('%' || q.term || '%') then 0.9 else 0.0 end,
      case when u.display_name ilike ('%' || q.term || '%') then 0.8 else 0.0 end
    )::real as score
  from public.users u, q
  where char_length(q.term) >= 2
    and u.is_verified = true
    and (
      u.username % q.term
      or u.display_name % q.term
      or u.username ilike ('%' || q.term || '%')
      or u.display_name ilike ('%' || q.term || '%')
    )
  order by score desc, u.created_at desc
  limit greatest(1, least(coalesce(p_limit, 15), 50))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke all on function public.search_users_fuzzy(text, int, int) from public, anon, authenticated;
grant execute on function public.search_users_fuzzy(text, int, int) to service_role;

-- Typo-tolerant post search powered by GIN pg_trgm indexes
create or replace function public.search_posts_fuzzy(
  p_query text,
  p_types text[] default array['video','photo','clip'],
  p_limit int default 30,
  p_offset int default 0
)
returns setof public.posts
language sql
stable
security definer
set search_path = public, extensions
as $$
  with q as (
    select lower(trim(coalesce(p_query, ''))) as term
  )
  select p.*
  from public.posts p, q
  where char_length(q.term) >= 2
    and p.visibility = 'public'
    and p.type = any(p_types)
    and (p.expires_at is null or p.expires_at > now())
    and (
      p.title % q.term
      or p.caption % q.term
      or p.title ilike ('%' || q.term || '%')
      or p.caption ilike ('%' || q.term || '%')
    )
  order by greatest(
    similarity(lower(p.title), q.term),
    similarity(lower(p.caption), q.term)
  ) desc, p.created_at desc
  limit greatest(1, least(coalesce(p_limit, 30), 60))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke all on function public.search_posts_fuzzy(text, text[], int, int) from public, anon, authenticated;
grant execute on function public.search_posts_fuzzy(text, text[], int, int) to service_role;

-- Single-trip latest message per conversation (eliminates list_chats N+1)
create or replace function public.get_latest_messages(p_conv_ids uuid[])
returns setof public.messages
language sql
stable
security definer
set search_path = public
as $$
  select distinct on (m.conversation_id) m.*
  from public.messages m
  where m.conversation_id = any(p_conv_ids)
  order by m.conversation_id, m.created_at desc;
$$;

revoke all on function public.get_latest_messages(uuid[]) from public, anon, authenticated;
grant execute on function public.get_latest_messages(uuid[]) to service_role;

-- ---------------------------------------------------------------------
-- 5. RLS Audit Across All Public Tables & Views
-- ---------------------------------------------------------------------
do $$
declare
  tbl record;
  vw record;
begin
  -- Ensure every base table in public has RLS enabled and anon cannot write
  for tbl in
    select c.relname as table_name, c.relrowsecurity as rls_on
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
  loop
    if not tbl.rls_on then
      execute format('alter table public.%I enable row level security', tbl.table_name);
      raise notice 'Enabled RLS on public.%', tbl.table_name;
    end if;
    execute format('revoke insert, update, delete, truncate on public.%I from anon', tbl.table_name);
  end loop;

  -- Enforce security_invoker = true on all non-extension views in public
  for vw in
    select c.relname as view_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    left join pg_depend d
      on d.objid = c.oid
     and d.classid = 'pg_class'::regclass
     and d.deptype = 'e'
    where c.relkind = 'v'
      and n.nspname = 'public'
      and d.objid is null
  loop
    begin
      execute format('alter view public.%I set (security_invoker = true)', vw.view_name);
    exception when others then
      raise notice 'Skipped view public.%: %', vw.view_name, sqlerrm;
    end;
  end loop;
end $$;

-- Audit output: verify RLS status across public tables
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
order by c.relname;

commit;
