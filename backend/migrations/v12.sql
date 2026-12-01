-- LokaChat v12: let the browser insert its own chat messages directly (sub-second send).
-- Run once in the Supabase SQL editor, after v11.sql. Safe to re-run.
-- The checks POST /chats/send does are repeated here, so a direct insert can't skip them.

create index if not exists messages_sender_idx on public.messages (sender_id, created_at desc);

create or replace function public.guard_browser_message()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  c public.conversations%rowtype;
  my_role text;
begin
  -- the API (service_role) has already done its own checks
  if coalesce(auth.role(), '') <> 'authenticated' then return new; end if;

  if coalesce(auth.jwt() ->> 'scope', '') <> 'session' or new.sender_id is distinct from auth.uid() then
    raise exception 'You can''t send this message';
  end if;
  if not exists (select 1 from public.users u where u.id = auth.uid() and u.is_verified) then
    raise exception 'Account not found';
  end if;

  select m.role into my_role from public.conversation_members m
   where m.conversation_id = new.conversation_id and m.user_id = auth.uid();
  if not found then raise exception 'You are not a member of this conversation'; end if;
  select * into c from public.conversations where id = new.conversation_id;

  if char_length(new.ciphertext) < 1 or char_length(new.ciphertext) > 12000
     or char_length(coalesce(new.iv, '')) > 100
     or new.key_epoch is null or new.key_epoch < 0 or new.key_epoch > 1000000 then
    raise exception 'Invalid message';
  end if;

  if (select count(*) from public.messages x
       where x.sender_id = auth.uid() and x.created_at > now() - interval '60 seconds') >= 60 then
    raise exception 'rate_limited: please wait a moment';
  end if;

  if c.type = 'channel' then
    if my_role is null or my_role not in ('owner', 'admin') then raise exception 'Only channel admins can post'; end if;
    new.encrypted := false;
    new.iv := '';
    new.key_epoch := 0;
  else
    if coalesce(new.iv, '') = '' then raise exception 'Messages in chats must be end-to-end encrypted'; end if;
    new.encrypted := true;
    if c.type = 'direct' and exists (select 1 from public.conversation_members p
          where p.conversation_id = c.id and p.user_id <> auth.uid() and public.is_blocked(auth.uid(), p.user_id)) then
      raise exception 'You can''t message this account';
    end if;
    if new.key_epoch <> 0 then
      if coalesce(c.needs_rotation, false) then raise exception 'rotation_required: the chat key must be rotated first'; end if;
      if new.key_epoch <> coalesce(c.key_epoch, 0) then raise exception 'stale_epoch: the chat key changed'; end if;
    end if;
  end if;

  new.created_at := now();
  new.edited_at := null;
  return new;
end;
$$;

create or replace function public.touch_conversation_on_message()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end;
$$;

revoke all on function public.guard_browser_message() from public, anon, authenticated;
revoke all on function public.touch_conversation_on_message() from public, anon, authenticated;

drop trigger if exists messages_guard_browser on public.messages;
create trigger messages_guard_browser before insert on public.messages
  for each row execute function public.guard_browser_message();

drop trigger if exists messages_touch_conversation on public.messages;
create trigger messages_touch_conversation after insert on public.messages
  for each row execute function public.touch_conversation_on_message();

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.is_member(conversation_id));

-- only these columns; update and delete stay API-only
grant insert (id, conversation_id, sender_id, ciphertext, iv, encrypted, key_epoch) on public.messages to authenticated;

-- =====================================================================
-- v12 part B: hybrid profile types, AI controls, cached video summaries
-- =====================================================================
alter table public.users add column if not exists profile_type text not null default 'private';
alter table public.users drop constraint if exists users_profile_type_check;
alter table public.users add constraint users_profile_type_check check (profile_type in ('private', 'creator', 'business'));
alter table public.users add column if not exists ai_summaries_allowed boolean not null default true;
alter table public.users add column if not exists ai_auto_reply boolean not null default false;
alter table public.users add column if not exists ai_comment_rules text not null default '';
alter table public.users add column if not exists ai_knowledge_base text not null default '';
alter table public.users add column if not exists keyword_filters text not null default '';

create table if not exists public.video_summaries (
  post_id uuid primary key references public.posts(id) on delete cascade,
  summary text not null,
  created_at timestamptz not null default now()
);
-- RLS on with no policies: only the API (service_role) reads or writes summaries.
alter table public.video_summaries enable row level security;
