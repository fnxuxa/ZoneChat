-- Limpa visitas de perfil com mais de 2 dias.
-- Rode no Supabase SQL Editor.

create extension if not exists pg_cron;

select cron.unschedule(jobid)
from cron.job
where jobname = 'delete-old-profile-visits';

select cron.schedule(
  'delete-old-profile-visits',
  '0 * * * *',
  $$ delete from public.profile_visits where created_at < now() - interval '2 days' $$
);
