-- Policies para polls / poll_votes
-- Use este arquivo se o staff receber erro de RLS ao publicar enquete.

alter table public.polls enable row level security;
alter table public.poll_votes enable row level security;

drop policy if exists polls_read_all on public.polls;
create policy polls_read_all
on public.polls
for select
using (true);

drop policy if exists polls_staff_insert on public.polls;
create policy polls_staff_insert
on public.polls
for insert
with check (
  exists (
    select 1
    from public.profiles
    where profiles.id = auth.uid()
      and profiles.role in ('staff', 'admin', 'owner')
  )
);

drop policy if exists polls_staff_update on public.polls;
create policy polls_staff_update
on public.polls
for update
using (
  exists (
    select 1
    from public.profiles
    where profiles.id = auth.uid()
      and profiles.role in ('staff', 'admin', 'owner')
  )
)
with check (
  exists (
    select 1
    from public.profiles
    where profiles.id = auth.uid()
      and profiles.role in ('staff', 'admin', 'owner')
  )
);

drop policy if exists polls_staff_delete on public.polls;
create policy polls_staff_delete
on public.polls
for delete
using (
  exists (
    select 1
    from public.profiles
    where profiles.id = auth.uid()
      and profiles.role in ('staff', 'admin', 'owner')
  )
);

drop policy if exists poll_votes_read_all on public.poll_votes;
create policy poll_votes_read_all
on public.poll_votes
for select
using (true);

drop policy if exists poll_votes_insert_own on public.poll_votes;
create policy poll_votes_insert_own
on public.poll_votes
for insert
with check (
  auth.uid() is not null
  and auth.uid() = user_id
);
