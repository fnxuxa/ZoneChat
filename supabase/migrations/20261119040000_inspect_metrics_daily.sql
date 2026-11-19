-- Somente leitura: serie diaria e quebras para analise de produto.
do $$
declare
  q text;
  v text;
  queries text[] := array[
    'cadastros por dia 28d~select string_agg(d||'':''||c, '' '' order by d) from (select to_char(created_at at time zone ''America/Sao_Paulo'',''MM-DD'') d, count(*) c from profiles where created_at > now()-interval ''28 days'' group by 1) x',
    'conversas por dia 28d~select string_agg(d||'':''||c, '' '' order by d) from (select to_char(created_at at time zone ''America/Sao_Paulo'',''MM-DD'') d, count(*) c from conversations where created_at > now()-interval ''28 days'' group by 1) x',
    'posts por dia 28d~select string_agg(d||'':''||c, '' '' order by d) from (select to_char(created_at at time zone ''America/Sao_Paulo'',''MM-DD'') d, count(*) c from community_posts where created_at > now()-interval ''28 days'' group by 1) x',
    'conversas total~select count(*) from conversations',
    'mensagens total (retidas)~select count(*) from messages',
    'mensagem mais antiga~select min(created_at)::text from messages',
    'genero 28d~select string_agg(g||'':''||c, '', '') from (select coalesce(gender,''?'') g, count(*) c from profiles where created_at > now()-interval ''28 days'' group by 1) x',
    'convidados 28d~select count(*) from profiles where created_at > now()-interval ''28 days'' and coalesce(is_guest,false)',
    'pedidos premium~select string_agg(p||''/''||s||'':''||c, '', '') from (select product_id p, status s, count(*) c from premium_orders group by 1,2) x',
    'boosts~select string_agg(s||'':''||c, '', '') from (select payment_status s, count(*) c from profile_boosts group by 1) x',
    'moedas~select string_agg(s||'':''||c, '', '') from (select payment_status s, count(*) c from coin_purchases group by 1) x',
    'zonas ativas~select count(*) from zones where is_active',
    'conversas por intent 28d~select string_agg(i||'':''||c, '', '') from (select intent i, count(*) c from conversations where created_at > now()-interval ''28 days'' group by 1) x',
    'cron jobs~select string_agg(jobname||''=''||schedule, '' ; '') from cron.job'
  ];
begin
  foreach q in array queries loop
    begin
      execute split_part(q, '~', 2) into v;
      raise notice 'METRIC % = %', split_part(q, '~', 1), coalesce(v, 'null');
    exception when others then
      raise notice 'METRIC % = ERRO (%)', split_part(q, '~', 1), sqlerrm;
    end;
  end loop;
end $$;
