-- LokaChat v23: run in the Supabase SQL editor (after v11.sql) BEFORE deploying the v23 backend. Safe to re-run.

-- One active note per user; every read filters expires_at > now().
create table if not exists public.ephemeral_notes (
  user_id       uuid primary key references public.users(id) on delete cascade,
  payload       jsonb not null,
  audience_type text not null default 'mutual_followers'
                check (audience_type in ('mutual_followers', 'close_friends', 'custom_list')),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '24 hours'
);
create index if not exists ephemeral_notes_expires_idx on public.ephemeral_notes (expires_at);

create table if not exists public.close_friends (
  user_id    uuid not null references public.users(id) on delete cascade,
  friend_id  uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

create table if not exists public.note_likes (
  note_user_id uuid not null references public.users(id) on delete cascade,
  user_id      uuid not null references public.users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (note_user_id, user_id)
);

alter table public.users add column if not exists note_mentions text not null default 'everyone'
  check (note_mentions in ('everyone', 'following', 'nobody'));

-- RLS on with no policies: only the API (service_role) can read or write.
alter table public.ephemeral_notes enable row level security;
alter table public.close_friends  enable row level security;
alter table public.note_likes     enable row level security;
