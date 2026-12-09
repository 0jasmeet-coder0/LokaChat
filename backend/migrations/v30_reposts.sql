-- v30: Reels Repost + friend activity bubbles (idempotent)
-- Safe to re-run; matches backend/schema.sql post_likes conventions.

alter table public.posts
  add column if not exists reposts integer not null default 0;

create table if not exists public.post_reposts (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  note text not null default '',
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists idx_post_reposts_post on public.post_reposts (post_id);
create index if not exists idx_post_reposts_user on public.post_reposts (user_id, created_at desc);

alter table public.post_reposts enable row level security;

do $$ begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'post_reposts' and policyname = 'post_reposts_read'
  ) then
    create policy post_reposts_read on public.post_reposts for select using (true);
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'post_reposts' and policyname = 'post_reposts_write'
  ) then
    create policy post_reposts_write on public.post_reposts for all
      using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;
