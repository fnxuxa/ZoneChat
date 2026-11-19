-- ============================================================
-- Sala +18: pessoas online procurando +18 (lista + chat 1:1)
-- ============================================================

-- ── Perfil: idade, +18 ligado, o que procura, atividade ──────
alter table public.profiles add column if not exists birthdate date;
alter table public.profiles add column if not exists adult_enabled boolean not null default false;
alter table public.profiles add column if not exists adult_confirmed_at timestamptz;
alter table public.profiles add column if not exists seeking text not null default 'all';
alter table public.profiles add column if not exists last_active_at timestamptz;

alter table public.profiles drop constraint if exists profiles_seeking_check;
alter table public.profiles add constraint profiles_seeking_check
  check (seeking in ('female', 'male', 'all'));

create index if not exists profiles_sala18_idx
  on public.profiles(last_active_at desc) where adult_enabled = true;

-- Idade minima e +18 so com data de nascimento valida.
create or replace function public.guard_profile_age()
returns trigger
language plpgsql
as $$
begin
  if new.birthdate is not null then
    if new.birthdate > (current_date - interval '18 years')::date then
      raise exception 'underage' using hint = 'O ZoneChat e so para maiores de 18 anos.';
    end if;
    if new.birthdate < date '1920-01-01' then
      raise exception 'invalid_birthdate';
    end if;
  end if;
  if new.adult_enabled and new.birthdate is null then
    raise exception 'adult_requires_birthdate';
  end if;
  if new.adult_enabled and (tg_op = 'INSERT' or not coalesce(old.adult_enabled, false)) then
    new.adult_confirmed_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_age on public.profiles;
create trigger trg_guard_profile_age
before insert or update of birthdate, adult_enabled on public.profiles
for each row execute function public.guard_profile_age();

-- ── Sala: quem esta online agora com +18 ligado ──────────────
-- security definer para nao expor birthdate: devolve so a idade.
create or replace function public.sala18_online(
  p_scope text default 'brasil',
  p_state text default null,
  p_city text default null,
  p_gender text default 'all'
)
returns table (
  id uuid,
  username text,
  avatar_color text,
  avatar_url text,
  gender text,
  age int,
  city text,
  state text,
  is_verified boolean,
  is_guest boolean,
  boosted boolean,
  last_active_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.username,
    p.avatar_color,
    p.avatar_url,
    p.gender,
    extract(year from age(p.birthdate))::int as age,
    case when coalesce(p.hide_city, false) then null else p.city end as city,
    p.state,
    coalesce(p.is_verified, false),
    coalesce(p.is_guest, false),
    coalesce(p.boost_until > now(), false) as boosted,
    p.last_active_at
  from public.profiles p
  where p.adult_enabled = true
    and p.birthdate is not null
    and p.last_active_at > now() - interval '10 minutes'
    and not (coalesce(p.is_banned, false) and (p.banned_until is null or p.banned_until > now()))
    and (p_gender = 'all' or p.gender = p_gender)
    and (
      p_scope = 'brasil'
      or (p_scope = 'state' and p.state = p_state)
      or (p_scope = 'city' and p.state = p_state and lower(p.city) = lower(p_city))
    )
    and (auth.uid() is null or p.id <> auth.uid())
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = auth.uid() and b.blocked_id = p.id)
         or (b.blocker_id = p.id and b.blocked_id = auth.uid())
    )
  order by coalesce(p.boost_until > now(), false) desc, p.last_active_at desc
  limit 80
$$;

revoke all on function public.sala18_online(text, text, text, text) from public;
grant execute on function public.sala18_online(text, text, text, text) to authenticated;

-- Contador publico para a landing /chat-18 (sem dados pessoais).
create or replace function public.sala18_count()
returns table (online int, women int)
language sql
stable
security definer
set search_path = public
as $$
  select
    count(*)::int,
    count(*) filter (where gender = 'female')::int
  from public.profiles
  where adult_enabled = true
    and birthdate is not null
    and last_active_at > now() - interval '10 minutes'
$$;

revoke all on function public.sala18_count() from public;
grant execute on function public.sala18_count() to anon, authenticated;

-- Heartbeat barato (so a propria linha).
create or replace function public.touch_active()
returns void
language sql
security definer
set search_path = public
as $$
  update public.profiles set last_active_at = now() where id = auth.uid();
$$;

revoke all on function public.touch_active() from public;
grant execute on function public.touch_active() to authenticated;

-- ── Limite gratis: 5 conversas novas sem resposta por 24h ────
-- Conta conversas em que eu mandei mensagem e a outra pessoa nunca
-- respondeu. Premium ignora o limite. Vale para todos os generos
-- (genero e autodeclarado).
create or replace function public.guard_new_chat_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pending_count int;
  started_here boolean;
begin
  if new.type in ('system', 'adult_request', 'adult_response') then
    return new;
  end if;
  if public.is_premium_active(new.sender_id) then
    return new;
  end if;

  -- So conta quando esta mensagem "abre" a conversa (nada antes nela).
  select not exists (
    select 1 from public.messages m
    where m.conversation_id = new.conversation_id
      and m.type not in ('system', 'adult_request', 'adult_response')
  ) into started_here;
  if not started_here then
    return new;
  end if;

  select count(distinct m.conversation_id) into pending_count
  from public.messages m
  where m.sender_id = new.sender_id
    and m.created_at > now() - interval '24 hours'
    and m.type not in ('system', 'adult_request', 'adult_response')
    and not exists (
      select 1 from public.messages r
      where r.conversation_id = m.conversation_id
        and r.sender_id <> new.sender_id
        and r.type not in ('system', 'adult_request', 'adult_response')
    );

  if pending_count >= 5 then
    raise exception 'daily_new_chat_limit'
      using hint = 'Limite gratis: 5 conversas novas sem resposta por dia.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_new_chat_limit on public.messages;
create trigger trg_guard_new_chat_limit
before insert on public.messages
for each row execute function public.guard_new_chat_limit();

-- ── Convidado nao envia foto/video em conversa +18 ───────────
drop policy if exists messages_guest_adult_media_guard on public.messages;
create policy messages_guest_adult_media_guard
on public.messages
as restrictive
for insert
to authenticated
with check (
  type not in ('image', 'video')
  or not exists (
    select 1
    from public.conversations c
    join public.profiles p on p.id = auth.uid()
    where c.id = conversation_id
      and c.intent = 'adult'
      and coalesce(p.is_guest, false) = true
  )
);
