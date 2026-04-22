-- ZoneChat consentimento bilateral para chat +18.
-- Rode no Supabase SQL Editor antes de usar o switch "Chat +18".

alter table public.conversations
  add column if not exists adult_requested_by uuid references public.profiles(id) on delete set null,
  add column if not exists adult_requested_at timestamptz,
  add column if not exists adult_request_status text not null default 'none',
  add column if not exists adult_responded_by uuid references public.profiles(id) on delete set null,
  add column if not exists adult_responded_at timestamptz;

alter table public.conversations
  drop constraint if exists conversations_adult_request_status_check;

alter table public.conversations
  add constraint conversations_adult_request_status_check
  check (adult_request_status in ('none', 'pending', 'accepted', 'declined'));

alter table public.messages
  drop constraint if exists messages_type_check;

alter table public.messages
  add constraint messages_type_check
  check (type in (
    'text',
    'image',
    'audio',
    'video',
    'system',
    'adult_request',
    'adult_response'
  ));

create index if not exists conversations_adult_request_idx
on public.conversations(adult_request_status, adult_requested_at desc);

do $$
begin
  alter publication supabase_realtime add table public.conversations;
exception
  when duplicate_object then null;
end $$;
