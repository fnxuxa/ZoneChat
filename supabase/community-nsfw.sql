-- Posts da comunidade com imagem +18: marcados no cliente (deteccao automatica ou manual)
-- e exibidos borrados com selo +18. Rode no Supabase SQL Editor.
alter table public.community_posts
add column if not exists is_nsfw boolean not null default false;
