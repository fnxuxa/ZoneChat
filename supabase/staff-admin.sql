-- ZoneChat staff/admin moderation setup
-- Rode no Supabase SQL Editor depois de trocar o e-mail do owner no final.

alter table public.profiles
  add column if not exists role text not null default 'user',
  add column if not exists is_banned boolean not null default false,
  add column if not exists ban_reason text,
  add column if not exists banned_at timestamptz,
  add column if not exists banned_until timestamptz,
  add column if not exists banned_by uuid references public.profiles(id) on delete set null;

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('user', 'staff', 'admin', 'owner'));

alter table public.reports
  add column if not exists target_type text not null default 'conversation',
  add column if not exists staff_note text,
  add column if not exists resolved_by uuid references public.profiles(id) on delete set null,
  add column if not exists resolved_at timestamptz;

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

alter table public.reports
  drop constraint if exists reports_status_check;

alter table public.reports
  add constraint reports_status_check
  check (status in ('open', 'reviewing', 'resolved', 'dismissed'));

create table if not exists public.admin_bans (
  id uuid primary key default uuid_generate_v4(),
  target_user_id uuid references public.profiles(id) on delete cascade,
  target_kind text not null default 'account',
  target_value text,
  reason text not null,
  banned_by uuid references public.profiles(id) on delete set null,
  banned_until timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.admin_bans
  drop constraint if exists admin_bans_target_kind_check;

alter table public.admin_bans
  add constraint admin_bans_target_kind_check
  check (target_kind in ('account', 'google', 'guest', 'email', 'ip_hash', 'device_hash'));

create table if not exists public.admin_actions (
  id uuid primary key default uuid_generate_v4(),
  actor_id uuid references public.profiles(id) on delete set null,
  target_user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles(role);
create index if not exists profiles_banned_idx on public.profiles(is_banned) where is_banned = true;
create index if not exists reports_status_created_idx on public.reports(status, created_at desc);
create index if not exists reports_reported_user_idx on public.reports(reported_user_id, created_at desc);
create index if not exists admin_bans_target_idx on public.admin_bans(target_kind, target_value) where is_active = true;

create or replace function public.is_staff(uid uuid default auth.uid())
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = uid
      and p.role in ('staff', 'admin', 'owner')
      and coalesce(p.is_banned, false) = false
  );
$$;

grant execute on function public.is_staff(uuid) to authenticated;

alter table public.admin_bans enable row level security;
alter table public.admin_actions enable row level security;

drop policy if exists "profiles_staff_read" on public.profiles;
create policy "profiles_staff_read" on public.profiles
for select using (public.is_staff());

drop policy if exists "profiles_staff_update" on public.profiles;
create policy "profiles_staff_update" on public.profiles
for update using (public.is_staff())
with check (public.is_staff());

drop policy if exists "reports_staff_read" on public.reports;
create policy "reports_staff_read" on public.reports
for select using (public.is_staff());

drop policy if exists "reports_staff_update" on public.reports;
create policy "reports_staff_update" on public.reports
for update using (public.is_staff())
with check (public.is_staff());

drop policy if exists "zones_staff_read" on public.zones;
create policy "zones_staff_read" on public.zones
for select using (public.is_staff());

drop policy if exists "messages_staff_read" on public.messages;
create policy "messages_staff_read" on public.messages
for select using (public.is_staff());

drop policy if exists "group_messages_staff_read" on public.group_messages;
create policy "group_messages_staff_read" on public.group_messages
for select using (public.is_staff());

drop policy if exists "admin_bans_staff_all" on public.admin_bans;
create policy "admin_bans_staff_all" on public.admin_bans
for all using (public.is_staff())
with check (public.is_staff());

drop policy if exists "admin_actions_staff_all" on public.admin_actions;
create policy "admin_actions_staff_all" on public.admin_actions
for all using (public.is_staff())
with check (public.is_staff());

-- Troque pelo e-mail da sua conta dona do app e rode.
-- Se você entrou com Google, use o mesmo e-mail da conta Google.
update public.profiles p
set role = 'owner'
from auth.users u
where u.id = p.id
  and lower(u.email) = lower('SEU_EMAIL_AQUI');

-- Observação sobre IP:
-- Banimento real por IP precisa ser aplicado no backend/Edge Function,
-- lendo headers como x-forwarded-for, gerando hash com segredo e bloqueando
-- antes de liberar ações sensíveis. Não confie em IP enviado pelo frontend.
--
-- Edge Functions usadas pelo /staff:
-- supabase functions deploy admin-ban-user --project-ref SEU_PROJECT_REF --workdir ".\"
-- supabase functions deploy admin-unban-user --project-ref SEU_PROJECT_REF --workdir ".\"
-- Essas functions usam SUPABASE_SERVICE_ROLE_KEY, SUPABASE_URL e SUPABASE_ANON_KEY
-- providos automaticamente pelo Supabase no ambiente remoto.
