-- v33: private admin dashboard and chat presence settings.
-- The users table remains server-only; browser access continues through the API.
alter table public.users
  add column if not exists last_seen_at timestamptz;

create index if not exists users_last_seen_at_idx
  on public.users (last_seen_at desc)
  where last_seen_at is not null;

alter table public.users
  add column if not exists presence_mode text not null default 'online';

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'users_presence_mode_check'
      and conrelid = 'public.users'::regclass
  ) then
    alter table public.users
      add constraint users_presence_mode_check
      check (presence_mode in ('online', 'dnd', 'offline'));
  end if;
end $$;
