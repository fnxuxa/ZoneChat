-- Otimizacoes de egress / requisicoes (plano free do Supabase).
-- Rode uma vez no SQL Editor. O front tem fallback se estas funcoes nao existirem.

-- 1) Heatmap agregado no servidor: devolve so celulas {lat, lng, count} (poucos KB)
--    em vez de baixar todas as zonas ativas para cada usuario.
create or replace function public.get_heatmap_cells(cell_deg double precision default 18)
returns table(lat double precision, lng double precision, count integer)
language sql
stable
security definer
set search_path = public
as $$
  select
    floor(((z.bounds->>'north')::float8 + (z.bounds->>'south')::float8) / 2 / cell_deg) * cell_deg + cell_deg / 2 as lat,
    floor(((z.bounds->>'east')::float8 + (z.bounds->>'west')::float8) / 2 / cell_deg) * cell_deg + cell_deg / 2 as lng,
    count(*)::int as count
  from zones z
  where z.is_active is not false
    and (z.expires_at is null or z.expires_at > now())
    and z.bounds ? 'north' and z.bounds ? 'south' and z.bounds ? 'east' and z.bounds ? 'west'
  group by 1, 2;
$$;

revoke all on function public.get_heatmap_cells(double precision) from public;
grant execute on function public.get_heatmap_cells(double precision) to authenticated, anon;

-- 2) Resumo das conversas em 1 chamada (ultima mensagem + nao lidas),
--    substitui 2 queries por conversa (N+1) na lista de mensagens.
--    security invoker: o RLS de messages/conversations continua valendo.
create or replace function public.get_conversation_summaries()
returns table(conversation_id uuid, last_message jsonb, unread_count integer)
language sql
stable
security invoker
set search_path = public
as $$
  select
    c.id as conversation_id,
    (
      select to_jsonb(m) - 'media_url'
      from messages m
      where m.conversation_id = c.id
      order by m.created_at desc
      limit 1
    ) as last_message,
    (
      select count(*)::int
      from messages m
      where m.conversation_id = c.id
        and m.sender_id <> auth.uid()
        and not (auth.uid() = any(coalesce(m.read_by, '{}')))
    ) as unread_count
  from conversations c
  where c.user_a = auth.uid() or c.user_b = auth.uid();
$$;

grant execute on function public.get_conversation_summaries() to authenticated;

-- 3) Indices que sustentam as consultas acima / de polling.
create index if not exists zones_active_idx on zones(is_active, zone_mode);
create index if not exists messages_conv_sender_idx on messages(conversation_id, sender_id);
