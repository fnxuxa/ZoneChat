-- ============================================================
-- ZoneChat v2: Mural por cidade (substitui o fluxo de zonas no mapa)
-- Rode no Supabase SQL Editor DEPOIS dos arquivos community-*.sql.
-- Idempotente: pode rodar mais de uma vez.
-- ============================================================

-- ── Helper: premium ativo (premium_until e a fonte de verdade) ──
create or replace function public.is_premium_active(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select p.premium_until > now()
    from public.profiles p
    where p.id = uid
  ), false)
$$;

-- ── Perfil: cidade e estado (UF) ─────────────────────────────
alter table public.profiles add column if not exists city text;
alter table public.profiles add column if not exists state text;
alter table public.profiles add column if not exists city_changed_at timestamptz;

create index if not exists profiles_state_city_idx on public.profiles(state, city);

-- Troca de cidade: gratis 1x a cada 7 dias (evita usar troca de cidade
-- como atalho para o beneficio premium de postar em qualquer cidade).
create or replace function public.guard_profile_city_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(new.city, '') is distinct from coalesce(old.city, '')
     or coalesce(new.state, '') is distinct from coalesce(old.state, '') then
    if auth.role() <> 'service_role'
       and old.city is not null
       and old.city_changed_at is not null
       and old.city_changed_at > now() - interval '7 days'
       and not public.is_premium_active(old.id) then
      raise exception 'city_change_cooldown' using hint = 'Voce pode trocar de cidade 1x a cada 7 dias.';
    end if;
    new.city_changed_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_city_change on public.profiles;
create trigger trg_guard_profile_city_change
before update on public.profiles
for each row execute function public.guard_profile_city_change();

-- ── Posts: estado, tag, expiracao e campos pagos ─────────────
alter table public.community_posts add column if not exists state text;
alter table public.community_posts add column if not exists tag text not null default 'geral';
alter table public.community_posts add column if not exists expires_at timestamptz;
alter table public.community_posts add column if not exists boosted_until timestamptz;
alter table public.community_posts add column if not exists national_until timestamptz;
alter table public.community_posts add column if not exists reply_count int4 not null default 0;

alter table public.community_posts drop constraint if exists community_posts_tag_check;
alter table public.community_posts add constraint community_posts_tag_check
  check (tag in ('geral', 'role', 'desabafo', 'pergunta', 'compra_venda', 'adulto'));

-- Posts antigos: expiram 24h depois de criados (exceto keep_forever).
update public.community_posts
set expires_at = created_at + interval '24 hours'
where expires_at is null
  and coalesce(keep_forever, false) = false;

create index if not exists community_posts_city_feed_idx
  on public.community_posts(state, city, created_at desc);
create index if not exists community_posts_expires_idx
  on public.community_posts(expires_at);
create index if not exists community_posts_boost_idx
  on public.community_posts(boosted_until) where boosted_until is not null;
create index if not exists community_posts_national_idx
  on public.community_posts(national_until) where national_until is not null;

-- Postar na propria cidade e gratis; postar em outra cidade e premium.
-- Posts sem cidade (feed Brasil) continuam liberados.
drop policy if exists community_posts_city_guard on public.community_posts;
create policy community_posts_city_guard
on public.community_posts
as restrictive
for insert
to authenticated
with check (
  city is null
  or public.is_premium_active(auth.uid())
  or exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and lower(coalesce(p.city, '')) = lower(community_posts.city)
      and coalesce(p.state, '') = coalesce(community_posts.state, '')
  )
);

-- ── Respostas aos posts ──────────────────────────────────────
create table if not exists public.community_replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists community_replies_post_idx
  on public.community_replies(post_id, created_at);
create index if not exists community_replies_user_idx
  on public.community_replies(user_id, created_at desc);

alter table public.community_replies enable row level security;

drop policy if exists community_replies_read on public.community_replies;
create policy community_replies_read
on public.community_replies
for select
using (
  exists (
    select 1 from public.community_posts cp
    where cp.id = community_replies.post_id
      and cp.is_visible = true
  )
);

drop policy if exists community_replies_insert_own on public.community_replies;
create policy community_replies_insert_own
on public.community_replies
for insert
to authenticated
with check (
  auth.uid() = user_id
  and length(trim(content)) between 1 and 280
  and exists (
    select 1 from public.community_posts cp
    where cp.id = post_id
      and cp.is_visible = true
      and (cp.expires_at is null or cp.expires_at > now())
  )
  and (
    select count(*) from public.community_replies r
    where r.user_id = auth.uid()
      and r.created_at > now() - interval '10 minutes'
  ) < 30
);

drop policy if exists community_replies_delete_own on public.community_replies;
create policy community_replies_delete_own
on public.community_replies
for delete
to authenticated
using (auth.uid() = user_id);

create or replace function public.sync_community_reply_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target uuid := coalesce(new.post_id, old.post_id);
begin
  -- roda como definer, mas o trigger de protecao checa auth.role();
  -- por isso usamos uma flag de sessao para liberar so este update.
  perform set_config('zonechat.allow_reply_count', 'on', true);
  update public.community_posts
  set reply_count = (select count(*) from public.community_replies r where r.post_id = target)
  where id = target;
  perform set_config('zonechat.allow_reply_count', 'off', true);
  return null;
end;
$$;

-- O servidor decide expiracao e campos pagos; o cliente nao consegue
-- forjar destaque nem esticar a duracao do post. O recontador de
-- respostas e liberado por uma flag de sessao local a transacao.
create or replace function public.protect_community_post_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.boosted_until := null;
    new.national_until := null;
    new.reply_count := 0;
    new.expires_at := now() + case
      when public.is_premium_active(new.user_id) then interval '72 hours'
      else interval '24 hours'
    end;
    return new;
  end if;

  new.boosted_until := old.boosted_until;
  new.national_until := old.national_until;
  new.expires_at := old.expires_at;
  if coalesce(current_setting('zonechat.allow_reply_count', true), 'off') <> 'on' then
    new.reply_count := old.reply_count;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_community_post_fields on public.community_posts;
create trigger trg_protect_community_post_fields
before insert or update on public.community_posts
for each row execute function public.protect_community_post_fields();

drop trigger if exists trg_sync_community_reply_count on public.community_replies;
create trigger trg_sync_community_reply_count
after insert or delete on public.community_replies
for each row execute function public.sync_community_reply_count();

-- ── Pedidos: produtos genericos (passes + impulsos de post) ──
alter table public.premium_orders add column if not exists target_id uuid;

-- ── Limpeza: posts expirados somem do banco apos 7 dias ──────
create extension if not exists pg_cron;

select cron.unschedule(jobid)
from cron.job
where jobname = 'delete-expired-community-posts';

select cron.schedule(
  'delete-expired-community-posts',
  '15 3 * * *',
  $$ delete from public.community_posts
     where expires_at is not null
       and expires_at < now() - interval '7 days'
       and coalesce(keep_forever, false) = false $$
);

-- Realtime para respostas (opcional, usado para atualizar contadores).
do $$
begin
  alter publication supabase_realtime add table public.community_replies;
exception when duplicate_object then null;
end $$;

-- ── Privacidade: esconder cidade nos posts (migration 20261119010000) ──
alter table public.profiles
  add column if not exists hide_city boolean not null default false;
