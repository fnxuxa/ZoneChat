-- Locais curados do app + histórico de buscas dos usuários
-- Rode este arquivo no Supabase SQL Editor.

create extension if not exists "uuid-ossp";

create table if not exists public.saved_places (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  label text not null,
  normalized_name text not null,
  search_text text not null,
  lat double precision not null,
  lng double precision not null,
  bounds jsonb,
  source text not null default 'manual',
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists saved_places_normalized_name_uidx
  on public.saved_places(normalized_name);

create index if not exists saved_places_active_idx
  on public.saved_places(is_active)
  where is_active = true;

create index if not exists saved_places_search_text_idx
  on public.saved_places(search_text);

create table if not exists public.place_search_logs (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.profiles(id) on delete set null,
  query text not null,
  normalized_query text not null,
  selected_label text,
  selected_lat double precision,
  selected_lng double precision,
  selected_bounds jsonb,
  source text not null default 'api',
  created_at timestamptz not null default now()
);

create index if not exists place_search_logs_query_idx
  on public.place_search_logs(normalized_query, created_at desc);

alter table public.saved_places enable row level security;
alter table public.place_search_logs enable row level security;

drop policy if exists "saved_places_read_active" on public.saved_places;
create policy "saved_places_read_active" on public.saved_places
for select using (is_active = true);

drop policy if exists "saved_places_staff_write" on public.saved_places;
create policy "saved_places_staff_write" on public.saved_places
for all
using (public.is_staff(auth.uid()))
with check (public.is_staff(auth.uid()));

drop policy if exists "place_search_logs_insert_own" on public.place_search_logs;
create policy "place_search_logs_insert_own" on public.place_search_logs
for insert
with check (auth.uid() = user_id);

drop policy if exists "place_search_logs_staff_read" on public.place_search_logs;
create policy "place_search_logs_staff_read" on public.place_search_logs
for select
using (public.is_staff(auth.uid()));
