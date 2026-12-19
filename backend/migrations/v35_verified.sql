-- v35: Official Verified Blue Tick.
--
-- NOTE ON NAMING: public.users.is_verified ALREADY EXISTS and means the account
-- has confirmed its email/OTP (it is the sign-in gate). To avoid handing every
-- email-verified user a free Blue Tick we use a DEDICATED column `is_official`
-- for the Blue Tick. The API still EXPOSES the tick to the frontend under the
-- JSON field name `is_verified` (see pub() in main.py).
create extension if not exists pgcrypto;

alter table public.users
  add column if not exists is_official boolean not null default false;

-- The owner gets the official Blue Tick automatically.
update public.users
  set is_official = true
  where lower(username) = 'jxss_oni';

create index if not exists users_is_official_idx
  on public.users (is_official)
  where is_official = true;

-- Blue Tick applications submitted by creators, reviewed by the owner/admin.
create table if not exists public.verification_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  username     text,
  full_name    text,
  category     text,
  reason       text,
  proof_link   text,
  status       text not null default 'pending'
               check (status in ('pending', 'approved', 'rejected')),
  reviewed_by  text,
  created_at   timestamptz default now(),
  updated_at   timestamptz default now()
);

create index if not exists verification_requests_status_idx
  on public.verification_requests (status, created_at desc);

create index if not exists verification_requests_user_idx
  on public.verification_requests (user_id, created_at desc);
