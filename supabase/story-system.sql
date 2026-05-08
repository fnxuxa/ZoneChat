-- ZoneChat stories na comunidade com expiração de 24h e denúncia.

create extension if not exists "uuid-ossp";
create extension if not exists pg_cron;

create table if not exists public.stories (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.profiles(id) on delete cascade,
  caption text,
  media_path text not null,
  adult_blur boolean not null default false,
  is_visible boolean not null default true,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz default now()
);

create table if not exists public.story_reports (
  id uuid default uuid_generate_v4() primary key,
  story_id uuid references public.stories(id) on delete cascade,
  reporter_id uuid references public.profiles(id) on delete cascade,
  reason text not null default 'other',
  created_at timestamptz default now()
);

create unique index if not exists story_reports_unique_story_reporter
  on public.story_reports(story_id, reporter_id);

create index if not exists stories_active_idx
  on public.stories(is_visible, expires_at desc);

create index if not exists story_reports_story_idx
  on public.story_reports(story_id, created_at desc);

alter table public.stories enable row level security;
alter table public.story_reports enable row level security;

drop policy if exists "stories_read_active" on public.stories;
create policy "stories_read_active" on public.stories
  for select using (is_visible = true and expires_at > now());

drop policy if exists "stories_insert_own" on public.stories;
create policy "stories_insert_own" on public.stories
  for insert with check (auth.uid() = user_id);

drop policy if exists "stories_update_own" on public.stories;
create policy "stories_update_own" on public.stories
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "stories_delete_own" on public.stories;
create policy "stories_delete_own" on public.stories
  for delete using (auth.uid() = user_id);

drop policy if exists "story_reports_insert_own" on public.story_reports;
create policy "story_reports_insert_own" on public.story_reports
  for insert with check (auth.uid() = reporter_id);

drop policy if exists "story_reports_read_own" on public.story_reports;
create policy "story_reports_read_own" on public.story_reports
  for select using (auth.uid() = reporter_id);

drop policy if exists "story_reports_staff_read" on public.story_reports;
create policy "story_reports_staff_read" on public.story_reports
  for select using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('staff', 'admin', 'owner')
    )
  );

drop policy if exists "stories_staff_read" on public.stories;
create policy "stories_staff_read" on public.stories
  for select using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('staff', 'admin', 'owner')
    )
  );

drop policy if exists "stories_staff_update" on public.stories;
create policy "stories_staff_update" on public.stories
  for update using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('staff', 'admin', 'owner')
    )
  )
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('staff', 'admin', 'owner')
    )
  );

drop policy if exists "stories_staff_delete" on public.stories;
create policy "stories_staff_delete" on public.stories
  for delete using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('staff', 'admin', 'owner')
    )
  );

drop policy if exists "media_stories_read" on storage.objects;
create policy "media_stories_read" on storage.objects
  for select using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = 'stories'
    and auth.uid() is not null
  );

drop policy if exists "media_stories_insert" on storage.objects;
create policy "media_stories_insert" on storage.objects
  for insert with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = 'stories'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

drop policy if exists "media_stories_delete_own" on storage.objects;
create policy "media_stories_delete_own" on storage.objects
  for delete using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = 'stories'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

drop policy if exists "media_stories_delete_staff" on storage.objects;
create policy "media_stories_delete_staff" on storage.objects
  for delete using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = 'stories'
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('staff', 'admin', 'owner')
    )
  );

do $$
begin
  perform cron.unschedule('delete-expired-stories');
exception
  when others then
    null;
end $$;

select cron.schedule(
  'delete-expired-stories',
  '0 * * * *',
  $$ delete from public.stories where expires_at < now() $$
);
