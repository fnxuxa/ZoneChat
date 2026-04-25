-- Perfil mínimo + fotos com aprovação manual
-- Rode este arquivo no Supabase SQL Editor.

create extension if not exists "uuid-ossp";

alter table public.profiles
  add column if not exists bio text,
  add column if not exists age int;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_age_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_age_check
      check (age is null or (age >= 18 and age <= 99));
  end if;
end $$;

create table if not exists public.profile_photos (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  position int not null,
  status text not null default 'pending',
  review_required boolean not null default true,
  moderation_provider text,
  moderation_score float8,
  moderation_summary text,
  moderation_raw jsonb not null default '{}'::jsonb,
  review_reason text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, position)
);

alter table public.profile_photos
  drop constraint if exists profile_photos_status_check;

alter table public.profile_photos
  add constraint profile_photos_status_check
  check (status in ('pending', 'approved', 'review', 'rejected'));

create index if not exists profile_photos_user_idx
  on public.profile_photos(user_id, position);

create index if not exists profile_photos_status_idx
  on public.profile_photos(status, created_at desc);

create or replace function public.set_updated_at_profile_photos()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profile_photos_updated_at on public.profile_photos;
create trigger trg_profile_photos_updated_at
before update on public.profile_photos
for each row execute function public.set_updated_at_profile_photos();

alter table public.profile_photos enable row level security;

drop policy if exists "profile_photos_owner_read" on public.profile_photos;
create policy "profile_photos_owner_read" on public.profile_photos
for select using (
  auth.uid() = user_id
  or public.is_staff()
  or status = 'approved'
);

drop policy if exists "profile_photos_owner_insert" on public.profile_photos;
create policy "profile_photos_owner_insert" on public.profile_photos
for insert with check (
  auth.uid() = user_id
);

drop policy if exists "profile_photos_owner_update" on public.profile_photos;
create policy "profile_photos_owner_update" on public.profile_photos
for update using (
  auth.uid() = user_id
  or public.is_staff()
)
with check (
  auth.uid() = user_id
  or public.is_staff()
);

drop policy if exists "profile_photos_owner_delete" on public.profile_photos;
create policy "profile_photos_owner_delete" on public.profile_photos
for delete using (
  auth.uid() = user_id
  or public.is_staff()
);

drop policy if exists "media_profile_photos_read" on storage.objects;
create policy "media_profile_photos_read" on storage.objects
for select using (
  bucket_id = 'media'
  and (storage.foldername(name))[1] = 'profile_photos'
  and (
    (storage.foldername(name))[2] = auth.uid()::text
    or public.is_staff()
    or exists (
      select 1
      from public.profile_photos p
      where p.storage_path = name
        and p.status = 'approved'
    )
    )
);

drop policy if exists "media_profile_photos_insert" on storage.objects;
create policy "media_profile_photos_insert" on storage.objects
for insert with check (
  bucket_id = 'media'
  and (storage.foldername(name))[1] = 'profile_photos'
  and (storage.foldername(name))[2] = auth.uid()::text
);

drop policy if exists "media_profile_photos_delete" on storage.objects;
create policy "media_profile_photos_delete" on storage.objects
for delete using (
  bucket_id = 'media'
  and (storage.foldername(name))[1] = 'profile_photos'
  and (
    (storage.foldername(name))[2] = auth.uid()::text
    or public.is_staff()
  )
);

drop policy if exists "media_avatars_read" on storage.objects;
create policy "media_avatars_read" on storage.objects
for select using (
  bucket_id = 'media'
  and (storage.foldername(name))[1] = 'avatars'
);

drop policy if exists "media_avatars_insert" on storage.objects;
create policy "media_avatars_insert" on storage.objects
for insert with check (
  bucket_id = 'media'
  and (storage.foldername(name))[1] = 'avatars'
  and split_part(storage.filename(name), '.', 1) = auth.uid()::text
);

drop policy if exists "media_avatars_update" on storage.objects;
create policy "media_avatars_update" on storage.objects
for update using (
  bucket_id = 'media'
  and (storage.foldername(name))[1] = 'avatars'
  and split_part(storage.filename(name), '.', 1) = auth.uid()::text
)
with check (
  bucket_id = 'media'
  and (storage.foldername(name))[1] = 'avatars'
  and split_part(storage.filename(name), '.', 1) = auth.uid()::text
);

drop policy if exists "media_avatars_delete" on storage.objects;
create policy "media_avatars_delete" on storage.objects
for delete using (
  bucket_id = 'media'
  and (storage.foldername(name))[1] = 'avatars'
  and split_part(storage.filename(name), '.', 1) = auth.uid()::text
);

