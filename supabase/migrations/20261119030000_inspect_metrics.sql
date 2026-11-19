-- Somente leitura: imprime metricas agregadas para analise de produto.
do $$
declare
  q text;
  v text;
  queries text[] := array[
    'profiles total|select count(*) from profiles',
    'profiles guests|select count(*) from profiles where coalesce(is_guest,false)',
    'profiles novos 1d|select count(*) from profiles where created_at > now()-interval ''1 day''',
    'profiles novos 7d|select count(*) from profiles where created_at > now()-interval ''7 days''',
    'profiles novos 28d|select count(*) from profiles where created_at > now()-interval ''28 days''',
    'profiles com cidade|select count(*) from profiles where city is not null',
    'profiles genero|select string_agg(g||'':''||c, '', '') from (select coalesce(gender,''?'') g, count(*) c from profiles where created_at > now()-interval ''28 days'' group by 1) x',
    'conversas novas 1d|select count(*) from conversations where created_at > now()-interval ''1 day''',
    'conversas novas 7d|select count(*) from conversations where created_at > now()-interval ''7 days''',
    'conversas +18 aceitas 7d|select count(*) from conversations where adult_request_status=''accepted'' and created_at > now()-interval ''7 days''',
    'conversas com resposta 7d|select count(*) from (select conversation_id from messages where created_at > now()-interval ''7 days'' group by 1 having count(distinct sender_id) > 1) x',
    'mensagens 1d|select count(*) from messages where created_at > now()-interval ''1 day''',
    'mensagens 7d|select count(*) from messages where created_at > now()-interval ''7 days''',
    'remetentes unicos 1d|select count(distinct sender_id) from messages where created_at > now()-interval ''1 day''',
    'remetentes unicos 7d|select count(distinct sender_id) from messages where created_at > now()-interval ''7 days''',
    'mensagens por hora 7d (BRT)|select string_agg(h||''h:''||c, '' '' order by h) from (select extract(hour from created_at at time zone ''America/Sao_Paulo'')::int h, count(*) c from messages where created_at > now()-interval ''7 days'' group by 1) x',
    'posts 7d|select count(*) from community_posts where created_at > now()-interval ''7 days''',
    'posts 7d autores|select count(distinct user_id) from community_posts where created_at > now()-interval ''7 days''',
    'posts 7d com cidade|select count(*) from community_posts where created_at > now()-interval ''7 days'' and city is not null',
    'respostas total|select count(*) from community_replies',
    'premium ativos|select count(*) from profiles where premium_until > now()',
    'pedidos premium por status|select string_agg(product_id||''/''||status||'':''||c, '', '') from (select product_id, status, count(*) c from premium_orders group by 1,2) x',
    'receita premium aprovada|select coalesce(sum(amount),0) from premium_orders where granted_at is not null',
    'boosts por status|select string_agg(payment_status||'':''||c, '', '') from (select payment_status, count(*) c from profile_boosts group by 1) x',
    'boosts receita aprovada|select coalesce(sum(price_cents),0)/100.0 from profile_boosts where payment_status=''approved''',
    'moedas compras|select string_agg(k||'':''||c, '', '') from (select payment_status k, count(*) c from coin_purchases group by 1) x',
    'eventos patrocinados|select count(*) from sponsored_events',
    'denuncias 28d|select count(*) from reports where created_at > now()-interval ''28 days''',
    'denuncias comunidade 28d|select count(*) from community_reports where created_at > now()-interval ''28 days''',
    'banidos|select count(*) from profiles where coalesce(is_banned,false)',
    'push ativos|select count(*) from push_subscriptions where is_active',
    'grupos ativos|select count(*) from region_groups where is_active',
    'stories 7d|select count(*) from stories where created_at > now()-interval ''7 days'''
  ];
begin
  foreach q in array queries loop
    begin
      execute split_part(q, '|', 2) into v;
      raise notice 'METRIC % = %', split_part(q, '|', 1), coalesce(v, 'null');
    exception when others then
      raise notice 'METRIC % = ERRO (%)', split_part(q, '|', 1), sqlerrm;
    end;
  end loop;
end $$;
