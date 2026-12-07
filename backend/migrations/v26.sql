-- v26: Dual-mode (Video Live / Reels Live) Twitch-style live ecosystem. Run after v25.sql.
-- Everything is reached through the API (service_role) only: RLS is on and no browser policies exist.
-- Channel-level monetisation only (Bits, gifts, channel subs, channel points). No app-wide premium / ads.

create table if not exists public.live_streams (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.users(id) on delete cascade,
  mode text not null default 'video' check (mode in ('video', 'reel')),
  title text not null default '',
  category text not null default 'Just Chatting',
  status text not null default 'live' check (status in ('live', 'ended')),
  stream_type text not null default 'webrtc' check (stream_type in ('webrtc', 'hls')),
  source text not null default 'camera' check (source in ('camera', 'screen', 'hls')),
  hls_url text not null default '',
  viewer_count integer not null default 0,
  peak_viewers integer not null default 0,
  count_at timestamptz not null default now(),
  hype_level integer not null default 0,
  hype_progress integer not null default 0,
  hype_expires_at timestamptz,
  goal_title text not null default '',
  goal_kind text not null default 'bits' check (goal_kind in ('bits', 'followers')),
  goal_target bigint not null default 0,
  goal_current bigint not null default 0,
  chat_mode text not null default 'all' check (chat_mode in ('all', 'followers', 'subs')),
  slow_mode_sec integer not null default 0,
  shield_mode boolean not null default false,
  pinned_msg jsonb,
  active_poll jsonb,
  cohost_id uuid references public.users(id) on delete set null,
  cohost jsonb,
  raid_to uuid,
  raid_viewers integer not null default 0,
  vod_url text not null default '',
  last_beat timestamptz not null default now(),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists live_streams_feed_idx on public.live_streams (status, mode, viewer_count desc);
create index if not exists live_streams_host_idx on public.live_streams (host_id, status);

-- who is in the room right now (last_seen within ~30 s = present)
create table if not exists public.live_viewers (
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (stream_id, user_id)
);

-- the room's event bus: chat, gifts, cheers, subs, hype, polls, raids and WebRTC signaling (to_user set).
create table if not exists public.live_events (
  id bigserial primary key,
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  kind text not null,
  user_id uuid,
  to_user uuid,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists live_events_stream_idx on public.live_events (stream_id, id);
create index if not exists live_events_time_idx on public.live_events (stream_id, kind, created_at);

-- Loka Bits: spendable balance + creator earnings (100 Bits = 1 unit)
create table if not exists public.live_wallets (
  user_id uuid primary key references public.users(id) on delete cascade,
  bits bigint not null default 0 check (bits >= 0),
  earned_bits bigint not null default 0 check (earned_bits >= 0),
  starter_claimed boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.live_transactions (
  id bigserial primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  creator_id uuid references public.users(id) on delete set null,
  stream_id uuid references public.live_streams(id) on delete set null,
  kind text not null,               -- starter | topup | gift | cheer | sub | gift_sub | earning
  bits bigint not null,             -- negative = spent, positive = received
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists live_tx_user_idx on public.live_transactions (user_id, id desc);
create index if not exists live_tx_stream_idx on public.live_transactions (stream_id, kind);
create index if not exists live_tx_creator_idx on public.live_transactions (creator_id, kind);

-- free Channel Points: one balance per viewer per creator
create table if not exists public.channel_points (
  viewer_id uuid not null references public.users(id) on delete cascade,
  creator_id uuid not null references public.users(id) on delete cascade,
  points bigint not null default 0 check (points >= 0),
  bits_given bigint not null default 0,
  watch_streak integer not null default 0,
  streak_counted boolean not null default false,
  last_streak_at timestamptz,
  last_stream_id uuid,
  last_credit_at timestamptz,
  last_chest_at timestamptz,
  primary key (viewer_id, creator_id)
);

create table if not exists public.channel_rewards (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 40),
  cost integer not null check (cost between 1 and 1000000),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists channel_rewards_creator_idx on public.channel_rewards (creator_id);

create table if not exists public.channel_redemptions (
  id uuid primary key default gen_random_uuid(),
  reward_id uuid references public.channel_rewards(id) on delete set null,
  reward_title text not null default '',
  viewer_id uuid not null references public.users(id) on delete cascade,
  creator_id uuid not null references public.users(id) on delete cascade,
  stream_id uuid references public.live_streams(id) on delete set null,
  cost integer not null default 0,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

-- channel subscriptions (Tier 1 / 2 / 3, 30 days each) and gift subs
create table if not exists public.channel_subs (
  viewer_id uuid not null references public.users(id) on delete cascade,
  creator_id uuid not null references public.users(id) on delete cascade,
  tier smallint not null check (tier between 1 and 3),
  gifted_by uuid references public.users(id) on delete set null,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (viewer_id, creator_id)
);

create table if not exists public.live_roles (
  creator_id uuid not null references public.users(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null default 'mod',
  primary key (creator_id, user_id)
);

create table if not exists public.live_bans (
  creator_id uuid not null references public.users(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null check (kind in ('timeout', 'ban')),
  until timestamptz,
  created_at timestamptz not null default now(),
  primary key (creator_id, user_id)
);

-- live polls + Channel Point predictions
create table if not exists public.live_polls_predictions (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  creator_id uuid not null references public.users(id) on delete cascade,
  kind text not null check (kind in ('poll', 'prediction')),
  question text not null,
  options jsonb not null,
  status text not null default 'open' check (status in ('open', 'locked', 'resolved', 'cancelled')),
  winning_index integer,
  ends_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists live_polls_stream_idx on public.live_polls_predictions (stream_id, created_at desc);

create table if not exists public.live_poll_votes (
  poll_id uuid not null references public.live_polls_predictions(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  option_index smallint not null,
  wager bigint not null default 0,
  payout bigint not null default 0,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

alter table public.live_streams enable row level security;
alter table public.live_viewers enable row level security;
alter table public.live_events enable row level security;
alter table public.live_wallets enable row level security;
alter table public.live_transactions enable row level security;
alter table public.channel_points enable row level security;
alter table public.channel_rewards enable row level security;
alter table public.channel_redemptions enable row level security;
alter table public.channel_subs enable row level security;
alter table public.live_roles enable row level security;
alter table public.live_bans enable row level security;
alter table public.live_polls_predictions enable row level security;
alter table public.live_poll_votes enable row level security;
