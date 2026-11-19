-- Somente leitura: imprime a definicao atual do boost de perfil para
-- documentacao (nao altera nada no banco).
do $$
declare r record;
begin
  raise notice 'FUNC: %', pg_get_functiondef('public.activate_profile_boost'::regproc);
  for r in select conname, pg_get_constraintdef(c.oid) as def from pg_constraint c where conrelid = 'public.profile_boosts'::regclass loop
    raise notice 'CONSTRAINT %: %', r.conname, r.def;
  end loop;
  for r in select column_name, data_type, column_default from information_schema.columns where table_schema='public' and table_name='profile_boosts' order by ordinal_position loop
    raise notice 'COL %: % default %', r.column_name, r.data_type, r.column_default;
  end loop;
  for r in select conname, pg_get_constraintdef(c.oid) as def from pg_constraint c where conrelid = 'public.profile_visits'::regclass loop
    raise notice 'VISITS CONSTRAINT %: %', r.conname, r.def;
  end loop;
  for r in select polname, pg_get_expr(polqual, polrelid) as q, pg_get_expr(polwithcheck, polrelid) as w, polcmd from pg_policy where polrelid = 'public.profile_visits'::regclass loop
    raise notice 'VISITS POLICY % (%): using % check %', r.polname, r.polcmd, r.q, r.w;
  end loop;
end $$;
