-- Privacidade: a pessoa pode esconder o nome da cidade nos posts.
-- Com hide_city = true o mural mostra so o estado (UF). O post continua
-- entrando no mural da cidade (e isso que faz o mural local funcionar).
alter table public.profiles
  add column if not exists hide_city boolean not null default false;
