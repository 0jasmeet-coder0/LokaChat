-- v27: Loka Orbs wallet, shop and cosmetics, quests, gifts.
-- Run after v26 (or any time after v20). Idempotent: safe to run twice.
-- All of these tables are written ONLY by the API (service_role). RLS is on with no policies,
-- so the browser anon/authenticated roles cannot read or change balances.

-- ---------------------------------------------------------------- users: wallet + equipped cosmetics
alter table users
  add column if not exists earned_orbs bigint not null default 250,          -- starter orbs for everyone
  add column if not exists paid_orbs bigint not null default 0,
  add column if not exists creator_earnings_paise bigint not null default 0, -- cash-out balance in paise (1 INR = 100 paise)
  add column if not exists premium_until timestamptz,
  add column if not exists avatar_decor_id text,
  add column if not exists note_decor_id text,
  add column if not exists banner_id text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'users_orbs_nonneg') then
    alter table users add constraint users_orbs_nonneg
      check (earned_orbs >= 0 and paid_orbs >= 0 and creator_earnings_paise >= 0);
  end if;
end $$;

-- ---------------------------------------------------------------- group / channel nameplate
alter table conversations
  add column if not exists banner_id text;

-- ---------------------------------------------------------------- inventory (owned shop items)
create table if not exists user_inventory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  item_id text not null,
  kind text not null check (kind in ('avatar_decor', 'note_decor', 'banner')),
  acquired_at timestamptz not null default now(),
  unique (user_id, item_id)
);
create index if not exists user_inventory_user_idx on user_inventory (user_id);

-- ---------------------------------------------------------------- orb ledger (append-only audit trail)
create table if not exists orb_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  delta_earned bigint not null default 0,
  delta_paid bigint not null default 0,
  delta_paise bigint not null default 0,
  reason text not null,          -- shop_buy | pass | gift_sent | gift_received | quest | topup | topup_test | refund
  ref text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists orb_ledger_user_idx on orb_ledger (user_id, created_at desc);

-- ---------------------------------------------------------------- quests
create table if not exists quest_progress (
  user_id uuid not null references users(id) on delete cascade,
  quest_id text not null,
  period_key text not null,      -- daily: YYYY-MM-DD | weekly: YYYY-Www | streak: <start-day>:<cycle> | _streak/state
  progress integer not null default 0 check (progress >= 0),
  claimed boolean not null default false,
  meta jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, quest_id, period_key)
);

-- anti-AFK: one row per user and surface holding the last accepted watch heartbeat
create table if not exists watch_sessions (
  user_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('video', 'live', 'reel')),
  last_beat_at timestamptz not null default now(),
  target_id text,
  primary key (user_id, kind)
);

-- ---------------------------------------------------------------- gifts (live / reel / video)
create table if not exists post_gifts (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references users(id) on delete cascade,
  receiver_id uuid not null references users(id) on delete cascade,
  surface text not null check (surface in ('live', 'reel', 'video')),
  target_id text not null,       -- posts.id for reel/video, live id for live (no FK: live ids come from v26)
  gift_id text not null,
  orbs integer not null check (orbs > 0),
  earned_part integer not null default 0,
  paid_part integer not null default 0,
  creator_paise bigint not null default 0,
  client_ref text,
  created_at timestamptz not null default now()
);
create index if not exists post_gifts_receiver_idx on post_gifts (receiver_id, created_at desc);
create index if not exists post_gifts_target_idx on post_gifts (surface, target_id);
create unique index if not exists post_gifts_client_ref_uq on post_gifts (sender_id, client_ref) where client_ref is not null;

-- ---------------------------------------------------------------- Razorpay / UPI top-up orders
create table if not exists topup_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  bundle_id text not null,
  razorpay_order_id text not null unique,
  payment_id text unique,
  amount_paise bigint not null,
  orbs integer not null,
  status text not null default 'created' check (status in ('created', 'paid', 'failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists topup_orders_user_idx on topup_orders (user_id, created_at desc);

-- ---------------------------------------------------------------- RLS: API only
alter table user_inventory enable row level security;
alter table orb_ledger enable row level security;
alter table quest_progress enable row level security;
alter table watch_sessions enable row level security;
alter table post_gifts enable row level security;
alter table topup_orders enable row level security;
