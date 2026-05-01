-- Limpa posts da comunidade com mais de 2 meses.
-- Posts marcados com keep_forever = true nao entram na limpeza.
-- Rode no Supabase SQL Editor.

create extension if not exists pg_cron;

alter table public.community_posts
add column if not exists keep_forever boolean not null default false;

select cron.unschedule(jobid)
from cron.job
where jobname = 'delete-old-community-posts';

select cron.schedule(
  'delete-old-community-posts',
  '0 3 * * *',
  $$ delete from public.community_posts
     where created_at < now() - interval '2 months'
       and coalesce(keep_forever, false) = false $$
);
