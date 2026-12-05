-- LokaChat v20: account tiers, memberships, monetization ledger, AI credits. Safe to re-run.
-- Run AFTER v19_ai_vector.sql. (Re-running v19 afterwards would undo the new match_recommended_posts: re-run v20 then.)

begin;

create extension if not exists vector with schema extensions;
set local search_path = public, extensions;

do $$ begin
  if to_regclass('public.video_chunks') is null then raise exception 'Run v19_ai_vector.sql first'; end if;
end $$;

-- ---------------------------------------------------------------- users
alter table public.users
  add column if not exists creator_milestone_badge boolean not null default false,
  add column if not exists verified_business_badge boolean not null default false,
  add column if not exists is_platform_premium boolean not null default false,
  add column if not exists subscription_status text not null default 'free',
  add column if not exists ai_credits_used_today int not null default 0,
  add column if not exists ai_credits_day date;

alter table public.users drop constraint if exists users_profile_type_check;
update public.users set profile_type = 'personal' where profile_type = 'private';
-- A creator/business account that is currently PRIVATE becomes personal, so nobody's posts are exposed by this migration.
update public.users set profile_type = 'personal'
  where profile_type in ('creator','business') and account_privacy = 'private';
alter table public.users alter column profile_type set default 'personal';
alter table public.users add constraint users_profile_type_check check (profile_type in ('personal','creator','business'));

create or replace function public.enforce_account_tier()
returns trigger language plpgsql set search_path = public
as $$
begin
  if new.profile_type in ('creator','business') then new.account_privacy := 'public'; end if;
  if new.profile_type = 'business' and new.subscription_status not in ('active','dev_test') then
    if tg_op = 'INSERT' or old.profile_type is distinct from 'business' then
      raise exception 'A Business profile needs an active subscription';
    end if;
  end if;
  new.verified_business_badge := new.profile_type = 'business' and new.subscription_status in ('active','dev_test');
  return new;
end $$;
drop trigger if exists users_enforce_tier on public.users;
create trigger users_enforce_tier before insert or update on public.users
  for each row execute function public.enforce_account_tier();

create or replace function public.grant_milestone_badge()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  update users set creator_milestone_badge = true
   where id = new.following_id and not creator_milestone_badge
     and (select count(*) from follows f where f.following_id = new.following_id) >= 10000;
  return new;
end $$;
drop trigger if exists follows_milestone on public.follows;
create trigger follows_milestone after insert on public.follows
  for each row execute function public.grant_milestone_badge();
update public.users u set creator_milestone_badge = true
  where (select count(*) from public.follows f where f.following_id = u.id) >= 10000;

-- Atomic daily AI credit. Returns credits left, or -1 when today's limit is used up.
create or replace function public.consume_ai_credit(p_user uuid, p_limit int)
returns int language plpgsql set search_path = public
as $$
declare used int;
begin
  update users set
      ai_credits_used_today = case when ai_credits_day = current_date then ai_credits_used_today + 1 else 1 end,
      ai_credits_day = current_date
    where id = p_user and (ai_credits_day is distinct from current_date or ai_credits_used_today < p_limit)
    returning ai_credits_used_today into used;
  if used is null then return -1; end if;
  return p_limit - used;
end $$;

-- ---------------------------------------------------------------- memberships
create table if not exists public.channel_membership_tiers (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  price_cents int not null check (price_cents >= 0),
  perks text not null default ''
);
create table if not exists public.channel_memberships (
  user_id uuid not null references public.users(id) on delete cascade,
  creator_id uuid not null references public.users(id) on delete cascade,
  tier_id uuid references public.channel_membership_tiers(id) on delete cascade,
  status text not null default 'active',
  expires_at timestamptz,
  primary key (user_id, creator_id)
);

-- ---------------------------------------------------------------- posts
alter table public.posts
  add column if not exists access_level text not null default 'public'
    check (access_level in ('public','followers_only','member_only')),
  add column if not exists member_tier_id uuid references public.channel_membership_tiers(id) on delete set null,
  add column if not exists is_ai_generated boolean not null default false,
  add column if not exists brand_safety_score text not null default 'safe'
    check (brand_safety_score in ('safe','limited','demonetized')),
  add column if not exists sponsor_start_sec int,
  add column if not exists sponsor_end_sec int;
-- No posts.embedding: vectors stay in post_embeddings (v19), so browser reads and Realtime never carry them.

-- ---------------------------------------------------------------- ledger (append-only, no FKs on purpose)
create table if not exists public.monetization_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  creator_id uuid,
  post_id uuid,
  event_type text not null,
  gross_cents int not null default 0,
  creator_share_cents int not null default 0,
  platform_share_cents int not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  dedupe_key text unique,
  created_at timestamptz not null default now()
);
create or replace function public.ledger_is_immutable()
returns trigger language plpgsql as $$
begin raise exception 'monetization_ledger is append-only'; end $$;
drop trigger if exists ledger_no_change on public.monetization_ledger;
create trigger ledger_no_change before update or delete on public.monetization_ledger
  for each row execute function public.ledger_is_immutable();
drop trigger if exists ledger_no_truncate on public.monetization_ledger;
create trigger ledger_no_truncate before truncate on public.monetization_ledger
  for each statement execute function public.ledger_is_immutable();

-- ---------------------------------------------------------------- RLS
alter table public.channel_membership_tiers enable row level security;
alter table public.channel_memberships      enable row level security;
alter table public.monetization_ledger      enable row level security;
revoke all on public.channel_membership_tiers, public.channel_memberships, public.monetization_ledger from anon, authenticated;
grant select on public.channel_membership_tiers, public.channel_memberships to authenticated;
grant all on public.channel_membership_tiers, public.channel_memberships to service_role;
revoke update, delete, truncate on public.monetization_ledger from service_role;
grant select, insert on public.monetization_ledger to service_role;

drop policy if exists tiers_select on public.channel_membership_tiers;
create policy tiers_select on public.channel_membership_tiers for select to authenticated using (true);
drop policy if exists memberships_select on public.channel_memberships;
create policy memberships_select on public.channel_memberships for select to authenticated using (user_id = auth.uid());

-- RESTRICTIVE: ANDed with the v8 posts_select policy, which stays as it is.
drop policy if exists posts_access_gate on public.posts;
create policy posts_access_gate on public.posts as restrictive for select to authenticated using (
  author_id = auth.uid()
  or access_level = 'public'
  or (access_level = 'followers_only' and exists (select 1 from public.follows f
        where f.follower_id = auth.uid() and f.following_id = posts.author_id))
  or (access_level = 'member_only' and exists (
        select 1 from public.channel_memberships m
        join public.channel_membership_tiers t on t.id = m.tier_id
        where m.user_id = auth.uid() and m.creator_id = posts.author_id and m.status = 'active'
          and (m.expires_at is null or m.expires_at > now())
          and t.price_cents >= coalesce((select r.price_cents from public.channel_membership_tiers r
                                         where r.id = posts.member_tier_id), 0)))
);

-- ---------------------------------------------------------------- stage 1 retrieval
create or replace function public.match_recommended_posts(user_uuid uuid, match_count int default 20)
returns table (post_id uuid, score double precision, similarity double precision)
language plpgsql set search_path = public, extensions
as $$
#variable_conflict use_column
declare interest vector(768);
begin
  select u.embedding into interest from user_interest_vectors u where u.user_id = user_uuid;
  perform set_config('hnsw.ef_search', '200', true);
  return query
  with candidates as (
    (select e.post_id as pid from post_embeddings e where interest is not null
      order by e.embedding <=> interest limit 200)
    union
    (select s.post_id from post_rank_stats s order by s.trending_score desc limit 50)
    union
    (select p.id from posts p where p.visibility = 'public' and p.type = 'video'
      order by p.created_at desc limit 50)
  )
  select p.id,
    (coalesce(1 - (e.embedding <=> interest), 0))::double precision,
    (coalesce(1 - (e.embedding <=> interest), 0))::double precision
  from candidates c
  join posts p on p.id = c.pid
  join users a on a.id = p.author_id
  left join post_embeddings e on e.post_id = p.id
  where a.account_privacy <> 'private'
    and p.moderation_status in ('approved','unreviewed')
    and p.visibility = 'public' and p.type in ('video','photo')
    and not coalesce(p.is_sponsored, false)
    and (p.access_level = 'public'
      or (p.access_level = 'followers_only' and exists (select 1 from follows f
            where f.follower_id = user_uuid and f.following_id = p.author_id))
      or (p.access_level = 'member_only' and exists (select 1 from channel_memberships m
            where m.user_id = user_uuid and m.creator_id = p.author_id and m.status = 'active'
              and (m.expires_at is null or m.expires_at > now()))))
  order by 2 desc, p.created_at desc
  limit greatest(match_count, 0);
end $$;

revoke all on function public.match_recommended_posts(uuid, int) from public, anon, authenticated;
revoke all on function public.consume_ai_credit(uuid, int) from public, anon, authenticated;
revoke all on function public.grant_milestone_badge() from public, anon, authenticated;
grant execute on function public.match_recommended_posts(uuid, int) to service_role;
grant execute on function public.consume_ai_credit(uuid, int) to service_role;

commit;
