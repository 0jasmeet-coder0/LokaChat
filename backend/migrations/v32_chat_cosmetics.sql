-- v32: ensure conversations has avatar_decor_id, banner_id, and settings JSONB
alter table if exists conversations add column if not exists avatar_decor_id text;
alter table if exists conversations add column if not exists banner_id text;
alter table if exists conversations add column if not exists settings jsonb not null default '{}'::jsonb;
