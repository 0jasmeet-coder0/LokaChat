-- LokaChat v11: run after v8.sql in the Supabase SQL editor, BEFORE deploying the v11 backend.
alter table notes add column if not exists color text not null default '';

create table if not exists note_likes (
  note_user_id uuid not null references users(id) on delete cascade,
  user_id      uuid not null references users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (note_user_id, user_id)
);
-- RLS on with no policies: only the API (service_role) can read or write.
alter table note_likes enable row level security;
