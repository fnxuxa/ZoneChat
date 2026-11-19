import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabaseConfigError = !SUPABASE_URL || !SUPABASE_ANON_KEY
  ? 'Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no ambiente do deploy.'
  : null

// Detecta Supabase fora do ar (402 = projeto restrito por cota; 502-504/52x =
// gateway). Dispara "zonechat-outage" para o App mostrar o aviso "voltamos ja".
const OUTAGE_STATUS = new Set([402, 502, 503, 504, 520, 521, 522, 523, 524])
let outageActive = false

function emitOutage(active) {
  if (outageActive === active || typeof window === 'undefined') return
  outageActive = active
  window.dispatchEvent(new CustomEvent('zonechat-outage', { detail: { active } }))
}

async function monitoredFetch(input, init) {
  const url = typeof input === 'string' ? input : input?.url || ''
  const watched = url.includes('/rest/v1/') || url.includes('/auth/v1/')
  const response = await fetch(input, init)
  if (watched) {
    if (OUTAGE_STATUS.has(response.status)) emitOutage(true)
    else if (response.ok) emitOutage(false)
  }
  return response
}

export const supabase = createClient(
  SUPABASE_URL || 'https://missing-env.supabase.co',
  SUPABASE_ANON_KEY || 'missing-anon-key',
  {
    realtime: { params: { eventsPerSecond: 10 } },
    global: { fetch: monitoredFetch },
  },
)

/*
  ============================================================
  SQL STAFF / ADMIN
  ============================================================

  Para habilitar /staff, denúncias completas e banimento:

  1. Rode o arquivo:
     supabase/staff-admin.sql

  2. No final do arquivo, troque SEU_EMAIL_AQUI pelo e-mail da conta owner.

  Campos/tabelas adicionados:
  - profiles.role, profiles.is_banned, ban_reason, banned_at, banned_until, banned_by
  - profiles.last_seen_at para limpeza de convidados inativos
  - profile_visits para "quem visitou seu perfil"
  - community_posts para mural temporario da comunidade (retencao sugerida: 2 meses via cron, exceto keep_forever)
    com limpeza automática de registros acima de 2 dias
  - profiles.bio, profiles.age
  - profile_photos para galeria de até 4 fotos com aprovação manual
  - reports.target_type, staff_note, resolved_by, resolved_at
  - admin_bans
  - admin_actions

  Observação: banimento real por IP precisa de backend/Edge Function para
  capturar e validar IP com segurança. O frontend não deve ser fonte confiável.

  Para apagar convidados inativos ha 15 dias:
  - Rode supabase/cleanup-guest-accounts.sql
  - O app atualiza profiles.last_seen_at para guests a cada ~6h.

  Para bio, idade e fotos moderadas no perfil:
  - Rode supabase/profile-photos-moderation.sql
  - Todas as fotos do perfil entram em aprovação manual no /staff
  - Somente fotos aprovadas manualmente ficam públicas para outros usuários

  Para mural da comunidade com imagem e limite anti-spam:
  - Rode supabase/community-wall.sql
  - Rode supabase/community-like-counts.sql para sincronizar `community_posts.likes`
  - Bucket `community-images` fica público com limite de 5 MB por imagem
  - Guests autenticados podem postar, mas com limite mais baixo por hora

  Para stories privados entre contatos que ja se responderam:
  - Rode supabase/private-stories.sql
  - Cria `stories`, `story_views` e `story_hides`
  - Story nasce no perfil, dura 24h e usa `media/stories/<user_id>/...`
  - Agora aceita mais de 1 story ativo por usuario ao mesmo tempo
  - So aparece para quem ja trocou ao menos 1 mensagem de cada lado
  - Block e ocultacao de stories removem a visibilidade
  - Quem curte aparece so com coracao na lista do dono; quem apenas viu aparece com olho
  - O cron apaga tanto a linha do banco quanto o arquivo do Storage ao expirar

  Para push notification real via Service Worker:
  - Rode supabase/push-notifications.sql
  - Configure VITE_WEB_PUSH_PUBLIC_KEY no frontend
  - Configure WEB_PUSH_PUBLIC_KEY, WEB_PUSH_PRIVATE_KEY e WEB_PUSH_SUBJECT
    nas envs das Edge Functions
  - A function `send-push-notification` dispara push para mensagens 1:1 e de grupo
  - Android/Chrome suporta aviso fora do site; no iPhone, o ideal e instalar o PWA

  Para lugares salvos e curadoria da busca do mapa:
  - Rode supabase/saved-places.sql
  - `saved_places` guarda os locais curados manualmente no /staff
  - `place_search_logs` registra quais lugares os usuários escolheram
  - O mapa busca primeiro em `saved_places`; se não achar, cai na API
  - No /staff você pode pesquisar pela API, conferir no mapa e salvar corrigido

  ============================================================
  SQL MODOS DE ZONA / +18 / COOLDOWN
  ============================================================

  Para habilitar zonas normal/+18 e punições temporárias:

  1. Rode o arquivo:
     supabase/zone-intents-and-cooldowns.sql

  Campos adicionados:
  - zones.zone_mode: 'normal' | 'adult'
  - conversations.intent: 'normal' | 'adult'
  - conversations.adult_requested_by, adult_requested_at,
    adult_request_status, adult_responded_by, adult_responded_at
  - messages.type tambem aceita 'system', 'adult_request', 'adult_response'
  - profiles.cooldown_until, cooldown_reason, cooldown_scope

  Free: 1 zona ativa total. Premium: 1 zona normal + 1 zona +18.
  Tutorial e avisos de area:
  - O tutorial de primeiro uso do mapa fica salvo no localStorage.
  - "Avisar quando alguem entrar nessa area" tambem fica salvo no navegador
    por enquanto e gera toast in-app; ainda nao e push notification.
  - "X pessoas passaram por essa area hoje" usa zonas ativas com updated_at
    no dia atual e intersecao de bounds no frontend.
  Preferencias locais de conversa:
  - Favoritar conversa, silenciar conversa e revelar midia de desconhecido
    estao salvos no localStorage por usuario.
  - O modo de notificacao "focado" prioriza favoritos e conversas em que
    o usuario ja respondeu, para reduzir spam sem quebrar chats iniciados.

  ============================================================
  SUPABASE — SQL GRUPOS (rode no SQL Editor)
  Rode isso ALÉM do SQL anterior já existente
  ============================================================

  -- ── Tabela de grupos de região ──────────────────────────

  create table region_groups (
    id uuid default uuid_generate_v4() primary key,
    name text not null,
    creator_id uuid references profiles(id) on delete cascade,
    bounds jsonb not null,
    -- { north, south, east, west }
    scale text not null default 'unknown',
    -- 'neighborhood' | 'city' | 'state' | 'country' | 'continent' | 'world'
    topic text not null default 'geral',
    member_count int default 1,
    max_members int default 100,
    is_active boolean default true,
    expires_at timestamptz,
    last_activity_at timestamptz default now(),
    created_at timestamptz default now()
  );

  -- ── Membros dos grupos ────────────────────────────────────

  create table region_group_members (
    id uuid default uuid_generate_v4() primary key,
    group_id uuid references region_groups(id) on delete cascade,
    user_id uuid references profiles(id) on delete cascade,
    joined_at timestamptz default now(),
    unique(group_id, user_id)
  );

  -- ── Mensagens de grupo ────────────────────────────────────

  create table group_messages (
    id uuid default uuid_generate_v4() primary key,
    group_id uuid references region_groups(id) on delete cascade,
    sender_id uuid references profiles(id) on delete cascade,
    content text not null default '',
    type text not null default 'text'
      check (type in ('text', 'image', 'audio', 'video')),
    media_url text,
    created_at timestamptz default now()
  );

  create table group_invites (
    id uuid default uuid_generate_v4() primary key,
    group_id uuid references region_groups(id) on delete cascade,
    inviter_id uuid references profiles(id) on delete cascade,
    invitee_id uuid references profiles(id) on delete cascade,
    status text not null default 'pending'
      check (status in ('pending', 'accepted', 'declined')),
    created_at timestamptz default now(),
    updated_at timestamptz default now(),
    unique(group_id, invitee_id)
  );

  create table blocks (
    id uuid default uuid_generate_v4() primary key,
    blocker_id uuid references profiles(id) on delete cascade,
    blocked_id uuid references profiles(id) on delete cascade,
    created_at timestamptz default now(),
    updated_at timestamptz default now(),
    unique(blocker_id, blocked_id)
  );

  create table reports (
    id uuid default uuid_generate_v4() primary key,
    reporter_id uuid references profiles(id) on delete cascade,
    reported_user_id uuid references profiles(id) on delete set null,
    conversation_id uuid references conversations(id) on delete set null,
    group_id uuid references region_groups(id) on delete set null,
    message_id uuid,
    reason text not null default 'other',
    status text not null default 'open',
    created_at timestamptz default now()
  );

  create table premium_orders (
    id uuid primary key,
    user_id uuid references profiles(id) on delete cascade,
    provider text not null default 'mercadopago',
    product_id text not null,
    hours int not null default 6,
    amount numeric(10,2) not null,
    currency text not null default 'BRL',
    status text not null default 'created',
    external_reference text unique,
    preference_id text,
    provider_payment_id text,
    raw jsonb,
    granted_at timestamptz,
    created_at timestamptz default now(),
    updated_at timestamptz default now()
  );

  create table push_subscriptions (
    id uuid default uuid_generate_v4() primary key,
    user_id uuid references profiles(id) on delete cascade,
    endpoint text unique not null,
    subscription jsonb not null,
    user_agent text,
    is_active boolean default true,
    last_used_at timestamptz default now(),
    created_at timestamptz default now(),
    updated_at timestamptz default now()
  );

  -- ── Índices ───────────────────────────────────────────────

  create index group_messages_group_idx on group_messages(group_id, created_at desc);
  create index group_messages_created_idx on group_messages(created_at);
  create index region_groups_active_idx on region_groups(is_active) where is_active = true;
  create index group_invites_invitee_idx on group_invites(invitee_id, status);
  create index blocks_blocker_idx on blocks(blocker_id);
  create index reports_status_idx on reports(status, created_at desc);
  create index premium_orders_user_idx on premium_orders(user_id, created_at desc);
  create index premium_orders_payment_idx on premium_orders(provider_payment_id);
  create index push_subscriptions_user_idx on push_subscriptions(user_id);

  -- ── RLS ──────────────────────────────────────────────────

  alter table region_groups enable row level security;
  alter table region_group_members enable row level security;
  alter table group_messages enable row level security;
  alter table group_invites enable row level security;
  alter table blocks enable row level security;
  alter table reports enable row level security;
  alter table premium_orders enable row level security;
  alter table push_subscriptions enable row level security;

  -- Grupos: leitura pública, escrita autenticada
  create policy "groups_read" on region_groups for select using (is_active = true and (expires_at is null or expires_at > now()));
  create policy "groups_insert" on region_groups for insert with check (auth.uid() is not null);
  create policy "groups_update_creator" on region_groups for update using (auth.uid() = creator_id);

  -- Membros
  create policy "members_read" on region_group_members for select using (true);
  create policy "members_write" on region_group_members for all using (auth.uid() = user_id);

  -- Mensagens de grupo: só membros
  create policy "group_messages_read" on group_messages for select
    using (
      exists (
        select 1 from region_group_members m
        where m.group_id = group_messages.group_id
        and m.user_id = auth.uid()
      )
    );

  create policy "group_messages_insert" on group_messages for insert
    with check (
      auth.uid() = sender_id
      and exists (
        select 1 from region_group_members m
        where m.group_id = group_messages.group_id
        and m.user_id = auth.uid()
      )
    );

  create policy "group_invites_read" on group_invites for select
    using (auth.uid() = inviter_id or auth.uid() = invitee_id);
  create policy "group_invites_insert" on group_invites for insert
    with check (
      auth.uid() = inviter_id
      and exists (
        select 1 from region_groups g
        where g.id = group_invites.group_id
        and g.creator_id = auth.uid()
      )
    );
  create policy "group_invites_update_invitee" on group_invites for update
    using (auth.uid() = invitee_id);

  create policy "blocks_own" on blocks for all
    using (auth.uid() = blocker_id)
    with check (auth.uid() = blocker_id);

  create policy "reports_insert" on reports for insert
    with check (auth.uid() = reporter_id);
  create policy "reports_read_own" on reports for select
    using (auth.uid() = reporter_id);

  create policy "premium_orders_read_own" on premium_orders for select
    using (auth.uid() = user_id);

  create policy "push_subscriptions_read_own" on push_subscriptions for select
    using (auth.uid() = user_id);
  create policy "push_subscriptions_insert_own" on push_subscriptions for insert
    with check (auth.uid() = user_id);
  create policy "push_subscriptions_update_own" on push_subscriptions for update
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);
  create policy "push_subscriptions_delete_own" on push_subscriptions for delete
    using (auth.uid() = user_id);

  -- ── Realtime ─────────────────────────────────────────────

  alter publication supabase_realtime add table group_messages;
  alter publication supabase_realtime add table region_group_members;

  -- ── Cron: apagar mensagens de grupo com mais de 48h ───────

  select cron.schedule(
    'delete-old-group-messages',
    '0 * * * *',
    $$ delete from group_messages where created_at < now() - interval '48 hours' $$
  );

  -- ── Função para atualizar member_count automaticamente ────

  create or replace function update_group_member_count()
  returns trigger as $$
  begin
    update region_groups
    set member_count = (
      select count(*) from region_group_members where group_id = coalesce(new.group_id, old.group_id)
    )
    where id = coalesce(new.group_id, old.group_id);
    return coalesce(new, old);
  end;
  $$ language plpgsql;

  create trigger trg_group_member_count
  after insert or delete on region_group_members
  for each row execute function update_group_member_count();

  ============================================================

  ============================================================
  SQL ORIGINAL — rode isso primeiro se ainda não rodou
  ============================================================

  create extension if not exists "uuid-ossp";
  create extension if not exists pg_cron;

  create table profiles (
    id uuid references auth.users on delete cascade primary key,
    username text unique not null,
    gender text check (gender in ('male', 'female', 'other')),
    age_confirmed boolean default false,
    is_guest boolean default false,
    avatar_color text default '#6c63ff',
    avatar_url text,
    is_premium boolean default false,
    plan text default 'free',
    premium_until timestamptz,
    cooldown_until timestamptz,
    cooldown_reason text,
    cooldown_scope text check (cooldown_scope is null or cooldown_scope in ('all', 'chat', 'zone_create', 'adult')),
    last_seen_at timestamptz default now(),
    created_at timestamptz default now()
  );

  create table zones (
    id uuid default uuid_generate_v4() primary key,
    user_id uuid references profiles(id) on delete cascade,
    zone_mode text not null default 'normal' check (zone_mode in ('normal', 'adult')),
    bounds jsonb not null,
    center_lat float,
    center_lng float,
    is_active boolean default true,
    expires_at timestamptz,
    locked_at timestamptz,
    free_changes_left int default 2,
    has_matches boolean default false,
    created_at timestamptz default now(),
    updated_at timestamptz default now()
  );

  create table conversations (
    id uuid default uuid_generate_v4() primary key,
    user_a uuid references profiles(id) on delete cascade,
    user_b uuid references profiles(id) on delete cascade,
    intent text not null default 'normal' check (intent in ('normal', 'adult')),
    adult_requested_by uuid references profiles(id) on delete set null,
    adult_requested_at timestamptz,
    adult_request_status text not null default 'none'
      check (adult_request_status in ('none', 'pending', 'accepted', 'declined')),
    adult_responded_by uuid references profiles(id) on delete set null,
    adult_responded_at timestamptz,
    created_at timestamptz default now(),
    unique(user_a, user_b)
  );

  create table messages (
    id uuid default uuid_generate_v4() primary key,
    conversation_id uuid references conversations(id) on delete cascade,
    sender_id uuid references profiles(id) on delete cascade,
    content text not null default '',
    type text not null default 'text'
      check (type in ('text', 'image', 'audio', 'video', 'system', 'adult_request', 'adult_response')),
    media_url text,
    read_by uuid[] default '{}',
    created_at timestamptz default now()
  );

  create table profile_visits (
    id uuid default uuid_generate_v4() primary key,
    viewer_id uuid references profiles(id) on delete cascade,
    viewed_id uuid references profiles(id) on delete cascade,
    source text not null default 'chat_open',
    created_at timestamptz default now()
  );

  create index messages_conversation_idx on messages(conversation_id, created_at desc);
  create index messages_created_idx on messages(created_at);
  create index zones_active_idx on zones(is_active) where is_active = true;
  create index profile_visits_viewed_idx on profile_visits(viewed_id, created_at desc);

  alter table profiles enable row level security;
  alter table zones enable row level security;
  alter table conversations enable row level security;
  alter table messages enable row level security;
  alter table profile_visits enable row level security;

  create policy "profiles_read_all" on profiles for select using (true);
  create policy "profiles_own_write" on profiles for all using (auth.uid() = id);
  create policy "zones_read_active" on zones for select using (is_active = true and (expires_at is null or expires_at > now()));
  create policy "zones_own_write" on zones for all using (auth.uid() = user_id);
  create policy "conversations_participant" on conversations for all
    using (auth.uid() = user_a or auth.uid() = user_b);
  create policy "messages_participant" on messages for all
    using (
      exists (
        select 1 from conversations c
        where c.id = messages.conversation_id
          and (c.user_a = auth.uid() or c.user_b = auth.uid())
      )
    );
  create policy "profile_visits_insert_own" on profile_visits for insert
    with check (auth.uid() = viewer_id);
  create policy "profile_visits_read_own" on profile_visits for select
    using (auth.uid() = viewed_id);

  alter publication supabase_realtime add table messages;
  alter publication supabase_realtime add table zones;

  select cron.schedule(
    'delete-old-messages',
    '0 * * * *',
    $$ delete from messages where created_at < now() - interval '48 hours' $$
  );

  select cron.schedule(
    'expire-old-zones',
    '0 * * * *',
    $$ update zones set is_active = false where is_active = true and expires_at is not null and expires_at < now() $$
  );

  select cron.schedule(
    'expire-old-region-groups',
    '0,30 * * * *',
    $$ update region_groups set is_active = false where is_active = true and expires_at is not null and expires_at < now() $$
  );

  -- Mantem cron.job_run_details pequeno (cada execucao gera uma linha + log)
  select cron.schedule(
    'purge-cron-history',
    '40 3 * * *',
    $ delete from cron.job_run_details where end_time < now() - interval '7 days' $
  );

  select cron.schedule(
    'delete-old-profile-visits',
    '0 * * * *',
    $$ delete from profile_visits where created_at < now() - interval '2 days' $$
  );

  select cron.schedule(
    'delete-old-community-posts',
    '0 3 * * *',
    $$ delete from community_posts
       where created_at < now() - interval '2 months'
         and coalesce(keep_forever, false) = false $$
  );

  -- Storage bucket media (criar manualmente ou via SQL)
  insert into storage.buckets (id, name, public) values ('media', 'media', false)
  on conflict do nothing;

  create policy "media_chat_read" on storage.objects
    for select using (
      bucket_id = 'media'
      and (
        (storage.foldername(name))[1] = 'avatars'
        or exists (
          select 1 from conversations c
          where (storage.foldername(name))[1] = 'chats'
          and c.id::text = (storage.foldername(name))[2]
          and (c.user_a = auth.uid() or c.user_b = auth.uid())
        )
        or exists (
          select 1 from region_group_members m
          where (storage.foldername(name))[1] = 'groups'
          and m.group_id::text = (storage.foldername(name))[2]
          and m.user_id = auth.uid()
        )
        or exists (
          select 1 from conversations c
          where c.id::text = (storage.foldername(name))[2]
          and (c.user_a = auth.uid() or c.user_b = auth.uid())
        )
      )
    );

  create policy "media_insert_auth" on storage.objects
    for insert with check (bucket_id = 'media' and auth.uid() is not null);

  create policy "media_delete_own" on storage.objects
    for delete using (bucket_id = 'media' and owner::uuid = auth.uid());

  -- Fotos de perfil moderadas manualmente
  create policy "media_profile_photos_insert" on storage.objects
    for insert with check (
      bucket_id = 'media'
      and (storage.foldername(name))[1] = 'profile_photos'
      and (storage.foldername(name))[2] = auth.uid()::text
    );

  create policy "media_avatars_insert" on storage.objects
    for insert with check (
      bucket_id = 'media'
      and (storage.foldername(name))[1] = 'avatars'
      and split_part(storage.filename(name), '.', 1) = auth.uid()::text
    );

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

  ============================================================
*/

