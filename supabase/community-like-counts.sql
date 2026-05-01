-- Mantem public.community_posts.likes sincronizado com public.community_likes.
-- Rode no Supabase SQL Editor.

alter table public.community_posts
add column if not exists likes int4 not null default 0;

create or replace function public.sync_community_post_likes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.community_posts
    set likes = (
      select count(*)
      from public.community_likes cl
      where cl.post_id = new.post_id
    )
    where id = new.post_id;

    return new;
  end if;

  if tg_op = 'DELETE' then
    update public.community_posts
    set likes = (
      select count(*)
      from public.community_likes cl
      where cl.post_id = old.post_id
    )
    where id = old.post_id;

    return old;
  end if;

  return null;
end;
$$;

drop trigger if exists trg_sync_community_post_likes on public.community_likes;
create trigger trg_sync_community_post_likes
after insert or delete on public.community_likes
for each row
execute function public.sync_community_post_likes();

update public.community_posts cp
set likes = coalesce((
  select count(*)
  from public.community_likes cl
  where cl.post_id = cp.id
), 0);
