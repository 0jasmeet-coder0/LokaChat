-- v25: channel / group pictures and 24h group stories. Run after v23_notes.sql.
alter table public.conversations add column if not exists avatar_path text;

create table if not exists public.channel_stories (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  author_id uuid not null references public.users(id) on delete cascade,
  media_path text not null,
  mime text not null default 'image/jpeg',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index if not exists channel_stories_conv_idx on public.channel_stories (conversation_id, expires_at);
-- API (service_role) only: no browser policies.
alter table public.channel_stories enable row level security;
