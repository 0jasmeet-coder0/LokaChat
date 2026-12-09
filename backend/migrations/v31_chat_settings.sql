-- =====================================================================
-- LokaChat v31 migration (Supabase -> SQL Editor -> New query -> paste -> Run)
-- Run AFTER v25.sql (and v8.sql). Idempotent: safe to re-run.
-- Adds:
--   1. Persistent Group & Channel settings JSONB on conversations and conversation_members.
--   2. Allow 'conversation' in public.reports target_type for Group & Channel reporting.
-- =====================================================================

alter table public.conversations
  add column if not exists settings jsonb not null default '{}'::jsonb;

alter table public.conversation_members
  add column if not exists settings jsonb not null default '{}'::jsonb;

alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports
  add constraint reports_target_type_check
  check (target_type in ('user', 'post', 'comment', 'message', 'conversation'));
