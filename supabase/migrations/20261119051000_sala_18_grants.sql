-- A lista da Sala +18 e o heartbeat sao so para usuarios logados
-- (convidado anonimo do Supabase tambem e "authenticated").
revoke execute on function public.sala18_online(text, text, text, text) from anon;
revoke execute on function public.touch_active() from anon;
