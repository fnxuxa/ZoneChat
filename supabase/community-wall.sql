-- ZoneChat comunidade: imagem nos posts, upload no Storage e limite anti-spam.
-- Convidados autenticados via Supabase Anonymous Auth entram como role "authenticated",
-- então também conseguem postar dentro dessas regras.
-- Rode no Supabase SQL Editor.

alter table public.community_posts
add column if not exists image_url text;

create index if not exists community_posts_user_created_idx
on public.community_posts(user_id, created_at desc);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'community-images',
  'community-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists community_images_read_public on storage.objects;
create policy community_images_read_public
on storage.objects
for select
using (bucket_id = 'community-images');

drop policy if exists community_images_insert_own on storage.objects;
create policy community_images_insert_own
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'community-images'
  and auth.uid() is not null
  and (storage.foldername(name))[1] = 'posts'
  and (storage.foldername(name))[2] = auth.uid()::text
);

drop policy if exists community_images_update_own on storage.objects;
create policy community_images_update_own
on storage.objects
for update
to authenticated
using (
  bucket_id = 'community-images'
  and owner::uuid = auth.uid()
)
with check (
  bucket_id = 'community-images'
  and owner::uuid = auth.uid()
);

drop policy if exists community_images_delete_own on storage.objects;
create policy community_images_delete_own
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'community-images'
  and owner::uuid = auth.uid()
);

drop policy if exists community_posts_insert_guard on public.community_posts;
create policy community_posts_insert_guard
on public.community_posts
as restrictive
for insert
to authenticated
with check (
  auth.uid() is not null
  and auth.uid() = user_id
  and length(trim(coalesce(content, ''))) between 1 and 280
  and (
    case
      when exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and coalesce(p.is_guest, false) = true
      ) then (
        select count(*)
        from public.community_posts cp
        where cp.user_id = auth.uid()
          and cp.created_at > now() - interval '1 hour'
      ) < 5
      else (
        select count(*)
        from public.community_posts cp
        where cp.user_id = auth.uid()
          and cp.created_at > now() - interval '1 hour'
      ) < 20
    end
  )
);
