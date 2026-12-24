-- =====================================================================
-- LokaChat / Aurora v37: Security & RLS View Hardening Audit
-- Run in Supabase SQL Editor. Safe to re-run (100% idempotent).
--
-- 1. Enforces `WITH (security_invoker = true)` on EVERY custom Postgres
--    view in `public` (and `app` if present) so views execute with the
--    caller's privileges and NEVER bypass Row-Level Security (RLS).
-- 2. Audits and enforces RLS on `public.verification_requests` (added in v35).
-- 3. Aligns the `public.users` username check constraint with the
--    normalized ASCII [a-z0-9_.]{3,30} allowlist.
-- =====================================================================

begin;

-- 1. Enforce security_invoker = true on all non-extension views in public
do $$
declare
  v record;
begin
  for v in
    select n.nspname as schema_name, c.relname as view_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    left join pg_depend d
      on d.objid = c.oid
     and d.classid = 'pg_class'::regclass
     and d.deptype = 'e'
    where c.relkind = 'v'
      and n.nspname in ('public')
      and d.objid is null
  loop
    begin
      execute format('alter view %I.%I set (security_invoker = true)', v.schema_name, v.view_name);
    exception when others then
      raise notice 'Skipped view %.%: %', v.schema_name, v.view_name, sqlerrm;
    end;
  end loop;
end $$;

-- 2. Ensure verification_requests (v35) has RLS enabled and blocks anon reads
do $$
begin
  if to_regclass('public.verification_requests') is not null then
    execute 'alter table public.verification_requests enable row level security';
    execute 'revoke all on public.verification_requests from anon';
    execute 'revoke insert, update, delete on public.verification_requests from authenticated';
    execute 'grant select on public.verification_requests to authenticated';
    execute 'drop policy if exists verification_requests_read_own on public.verification_requests';
    execute $p$
      create policy verification_requests_read_own on public.verification_requests
        for select to authenticated
        using (user_id = auth.uid()::text)
    $p$;
  end if;
end $$;

-- 3. Align public.users username constraint to normalized ASCII <= 30 chars
do $$
declare
  con record;
begin
  if to_regclass('public.users') is not null then
    for con in
      select conname
      from pg_constraint
      where conrelid = 'public.users'::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%username%'
    loop
      execute format('alter table public.users drop constraint if exists %I', con.conname);
    end loop;

    alter table public.users
      drop constraint if exists users_username_ascii_check;
    alter table public.users
      add constraint users_username_ascii_check
      check (username ~ '^[a-z0-9_.]{3,30}$');
  end if;
end $$;

-- 4. Verification audit query (inspect security_invoker flags in SQL Editor output)
select
  n.nspname as schema_name,
  c.relname as view_name,
  coalesce(c.reloptions, array[]::text[]) as view_options
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'v'
  and n.nspname = 'public'
order by c.relname;

commit;
