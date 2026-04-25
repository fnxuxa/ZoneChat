alter table public.profiles
  add column if not exists last_ip_hash text,
  add column if not exists last_device_hash text;

create index if not exists profiles_last_ip_hash_idx
  on public.profiles(last_ip_hash);

create index if not exists profiles_last_device_hash_idx
  on public.profiles(last_device_hash);
