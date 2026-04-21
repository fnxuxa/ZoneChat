-- ZoneChat zone modes (+18) and cooldown moderation.
-- Rode no Supabase SQL Editor.

alter table public.profiles
  add column if not exists cooldown_until timestamptz,
  add column if not exists cooldown_reason text,
  add column if not exists cooldown_scope text;

alter table public.profiles
  drop constraint if exists profiles_cooldown_scope_check;

alter table public.profiles
  add constraint profiles_cooldown_scope_check
  check (
    cooldown_scope is null
    or cooldown_scope in ('all', 'chat', 'zone_create', 'adult')
  );

alter table public.zones
  add column if not exists zone_mode text not null default 'normal';

alter table public.zones
  drop constraint if exists zones_zone_mode_check;

alter table public.zones
  add constraint zones_zone_mode_check
  check (zone_mode in ('normal', 'adult'));

alter table public.conversations
  add column if not exists intent text not null default 'normal';

alter table public.conversations
  drop constraint if exists conversations_intent_check;

alter table public.conversations
  add constraint conversations_intent_check
  check (intent in ('normal', 'adult'));

alter table public.reports
  drop constraint if exists reports_reason_check;

alter table public.reports
  add constraint reports_reason_check
  check (reason in (
    'minor',
    'nudity_outside_18',
    'adult_outside_adult_zone',
    'harassment',
    'spam',
    'illegal',
    'chat',
    'other'
  ));

-- Remove o unique antigo de uma zona por usuario, se existir.
do $$
declare
  constraint_name text;
begin
  select con.conname into constraint_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'zones'
    and con.contype = 'u'
    and pg_get_constraintdef(con.oid) = 'UNIQUE (user_id)';

  if constraint_name is not null then
    execute format('alter table public.zones drop constraint %I', constraint_name);
  end if;
end $$;

create unique index if not exists zones_user_mode_active_uidx
on public.zones(user_id, zone_mode)
where is_active = true;

create index if not exists zones_mode_active_idx
on public.zones(zone_mode, is_active)
where is_active = true;

create index if not exists conversations_intent_idx
on public.conversations(intent);

create index if not exists profiles_cooldown_idx
on public.profiles(cooldown_until)
where cooldown_until is not null;
