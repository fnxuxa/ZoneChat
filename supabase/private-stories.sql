-- ZoneChat stories privados:
-- - story criado no perfil
-- - expira em 24h
-- - visivel so para quem ja trocou mensagem dos dois lados
-- - bloqueio e ocultacao removem a visibilidade
-- - likes e views ficam no mesmo registro do viewer
-- Rode no Supabase SQL Editor.

create extension if not exists "uuid-ossp";
create extension if not exists pg_cron;

create table if not exists public.stories (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  caption text,
  media_path text not null,
  adult_blur boolean not null default false,
  is_visible boolean not null default true,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.story_views (
  id uuid primary key default uuid_generate_v4(),
  story_id uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  liked boolean not null default false,
  viewed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (story_id, viewer_id)
);

create table if not exists public.story_hides (
  id uuid primary key default uuid_generate_v4(),
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (viewer_id, owner_id)
);

create index if not exists stories_owner_created_idx
on public.stories(user_id, created_at desc);

do $$
declare
  story_constraint record;
  story_index record;
begin
  for story_constraint in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'stories'
      and c.contype = 'u'
  loop
    execute format('alter table public.stories drop constraint if exists %I', story_constraint.conname);
  end loop;

  for story_index in
    select i.indexname
    from pg_indexes i
    where i.schemaname = 'public'
      and i.tablename = 'stories'
      and i.indexdef like 'CREATE UNIQUE INDEX%'
      and i.indexname <> 'stories_pkey'
  loop
    execute format('drop index if exists public.%I', story_index.indexname);
  end loop;
end;
$$;

drop index if exists public.stories_one_visible_per_user_idx;

create index if not exists story_views_story_idx
on public.story_views(story_id, viewed_at desc);

create index if not exists story_views_viewer_idx
on public.story_views(viewer_id, viewed_at desc);

create index if not exists story_hides_viewer_idx
on public.story_hides(viewer_id, owner_id);

create or replace function public.touch_story_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists touch_story_updated_at on public.stories;
create trigger touch_story_updated_at
before update on public.stories
for each row
execute function public.touch_story_updated_at();

create or replace function public.can_view_story(owner uuid, viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    viewer is not null
    and owner is not null
    and owner <> viewer
    and not exists (
      select 1
      from public.blocks b
      where (b.blocker_id = viewer and b.blocked_id = owner)
         or (b.blocker_id = owner and b.blocked_id = viewer)
    )
    and not exists (
      select 1
      from public.story_hides h
      where h.viewer_id = viewer
        and h.owner_id = owner
    )
    and exists (
      select 1
      from public.conversations c
      where (
        (c.user_a = viewer and c.user_b = owner)
        or (c.user_a = owner and c.user_b = viewer)
      )
      and exists (
        select 1
        from public.messages m1
        where m1.conversation_id = c.id
          and m1.sender_id = viewer
          and coalesce(m1.type, 'text') not in ('system', 'adult_request', 'adult_response')
      )
      and exists (
        select 1
        from public.messages m2
        where m2.conversation_id = c.id
          and m2.sender_id = owner
          and coalesce(m2.type, 'text') not in ('system', 'adult_request', 'adult_response')
      )
    );
$$;

alter table public.stories enable row level security;
alter table public.story_views enable row level security;
alter table public.story_hides enable row level security;

drop policy if exists stories_owner_read on public.stories;
create policy stories_owner_read
on public.stories
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists stories_visible_to_contacts on public.stories;
create policy stories_visible_to_contacts
on public.stories
for select
to authenticated
using (
  is_visible = true
  and expires_at > now()
  and public.can_view_story(user_id, auth.uid())
);

drop policy if exists stories_owner_insert on public.stories;
create policy stories_owner_insert
on public.stories
for insert
to authenticated
with check (
  auth.uid() = user_id
  and media_path like ('stories/' || auth.uid()::text || '/%')
);

drop policy if exists stories_owner_update on public.stories;
create policy stories_owner_update
on public.stories
for update
to authenticated
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and media_path like ('stories/' || auth.uid()::text || '/%')
);

drop policy if exists stories_owner_delete on public.stories;
create policy stories_owner_delete
on public.stories
for delete
to authenticated
using (auth.uid() = user_id);

drop policy if exists story_views_owner_or_viewer_read on public.story_views;
create policy story_views_owner_or_viewer_read
on public.story_views
for select
to authenticated
using (
  viewer_id = auth.uid()
  or exists (
    select 1
    from public.stories s
    where s.id = story_id
      and s.user_id = auth.uid()
  )
);

drop policy if exists story_views_viewer_insert on public.story_views;
create policy story_views_viewer_insert
on public.story_views
for insert
to authenticated
with check (
  viewer_id = auth.uid()
  and exists (
    select 1
    from public.stories s
    where s.id = story_id
      and s.user_id <> auth.uid()
      and s.is_visible = true
      and s.expires_at > now()
      and public.can_view_story(s.user_id, auth.uid())
  )
);

drop policy if exists story_views_viewer_update on public.story_views;
create policy story_views_viewer_update
on public.story_views
for update
to authenticated
using (viewer_id = auth.uid())
with check (
  viewer_id = auth.uid()
  and exists (
    select 1
    from public.stories s
    where s.id = story_id
      and s.user_id <> auth.uid()
      and s.is_visible = true
      and s.expires_at > now()
      and public.can_view_story(s.user_id, auth.uid())
  )
);

drop policy if exists story_views_viewer_delete on public.story_views;
create policy story_views_viewer_delete
on public.story_views
for delete
to authenticated
using (viewer_id = auth.uid());

drop policy if exists story_hides_viewer_read on public.story_hides;
create policy story_hides_viewer_read
on public.story_hides
for select
to authenticated
using (viewer_id = auth.uid());

drop policy if exists story_hides_viewer_insert on public.story_hides;
create policy story_hides_viewer_insert
on public.story_hides
for insert
to authenticated
with check (viewer_id = auth.uid());

drop policy if exists story_hides_viewer_delete on public.story_hides;
create policy story_hides_viewer_delete
on public.story_hides
for delete
to authenticated
using (viewer_id = auth.uid());

drop policy if exists media_stories_read on storage.objects;
create policy media_stories_read
on storage.objects
for select
to authenticated
using (
  bucket_id = 'media'
  and (storage.foldername(name))[1] = 'stories'
  and exists (
    select 1
    from public.stories s
    where s.media_path = name
      and (
        s.user_id = auth.uid()
        or (
          s.is_visible = true
          and s.expires_at > now()
          and public.can_view_story(s.user_id, auth.uid())
        )
      )
  )
);

drop policy if exists media_stories_insert on storage.objects;
create policy media_stories_insert
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'media'
  and (storage.foldername(name))[1] = 'stories'
  and (storage.foldername(name))[2] = auth.uid()::text
);

drop policy if exists media_stories_update on storage.objects;
create policy media_stories_update
on storage.objects
for update
to authenticated
using (
  bucket_id = 'media'
  and (storage.foldername(name))[1] = 'stories'
  and (storage.foldername(name))[2] = auth.uid()::text
)
with check (
  bucket_id = 'media'
  and (storage.foldername(name))[1] = 'stories'
  and (storage.foldername(name))[2] = auth.uid()::text
);

drop policy if exists media_stories_delete on storage.objects;
create policy media_stories_delete
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'media'
  and (storage.foldername(name))[1] = 'stories'
  and (storage.foldername(name))[2] = auth.uid()::text
);

select cron.unschedule(jobid)
from cron.job
where jobname = 'delete-expired-stories';

create or replace function public.cleanup_expired_stories()
returns void
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  expired_paths text[];
begin
  select coalesce(array_agg(media_path), '{}'::text[])
    into expired_paths
  from public.stories
  where expires_at <= now()
     or is_visible = false;

  if array_length(expired_paths, 1) is not null then
    delete from storage.objects
    where bucket_id = 'media'
      and name = any(expired_paths);
  end if;

  delete from public.stories
  where expires_at <= now()
     or is_visible = false;
end;
$$;

select cron.schedule(
  'delete-expired-stories',
  '5 * * * *',
  $$ select public.cleanup_expired_stories() $$
);
