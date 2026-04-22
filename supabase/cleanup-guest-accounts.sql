-- ZoneChat cleanup de contas guest inativas.
-- Rode no Supabase SQL Editor.
--
-- O app atualiza profiles.last_seen_at para convidados.
-- Este cron apaga diariamente convidados sem atividade por 15 dias.
-- Ao apagar auth.users, as tabelas com FK on delete cascade limpam os dados ligados.

create extension if not exists pg_cron;

alter table public.profiles
  add column if not exists last_seen_at timestamptz default now();

update public.profiles
set last_seen_at = coalesce(last_seen_at, created_at, now())
where is_guest = true
  and last_seen_at is null;

create index if not exists profiles_guest_last_seen_idx
on public.profiles(last_seen_at)
where is_guest = true;

create or replace function public.cleanup_inactive_guest_accounts()
returns integer
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  deleted_count integer := 0;
begin
  with stale_guests as (
    select p.id
    from public.profiles p
    left join auth.users u on u.id = p.id
    where p.is_guest = true
      and coalesce(p.last_seen_at, u.last_sign_in_at, p.created_at, u.created_at) < now() - interval '15 days'
    limit 500
  ),
  deleted_auth as (
    delete from auth.users u
    using stale_guests s
    where u.id = s.id
    returning u.id
  ),
  deleted_orphan_profiles as (
    delete from public.profiles p
    using stale_guests s
    where p.id = s.id
      and not exists (select 1 from deleted_auth d where d.id = p.id)
    returning p.id
  )
  select count(*) into deleted_count
  from (
    select id from deleted_auth
    union all
    select id from deleted_orphan_profiles
  ) deleted_rows;

  return deleted_count;
end;
$$;

revoke all on function public.cleanup_inactive_guest_accounts() from public;
grant execute on function public.cleanup_inactive_guest_accounts() to service_role;

select cron.unschedule(jobid)
from cron.job
where jobname = 'cleanup-inactive-guest-accounts';

select cron.schedule(
  'cleanup-inactive-guest-accounts',
  '17 4 * * *',
  $$ select public.cleanup_inactive_guest_accounts(); $$
);
