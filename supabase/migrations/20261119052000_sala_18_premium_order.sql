-- Sala +18: ordem = boost ativo, depois premium, depois mais recente.
-- Premium aparece com selo (campo is_premium na saida).
drop function if exists public.sala18_online(text, text, text, text);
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
  is_premium boolean,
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
    coalesce(p.premium_until > now(), false) as is_premium,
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
  order by
    coalesce(p.boost_until > now(), false) desc,
    coalesce(p.premium_until > now(), false) desc,
    p.last_active_at desc
  limit 80
$$;

revoke all on function public.sala18_online(text, text, text, text) from public, anon;
grant execute on function public.sala18_online(text, text, text, text) to authenticated;
