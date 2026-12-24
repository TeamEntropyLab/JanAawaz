-- JanAawaz initial schema
-- Only the FastAPI backend (secret key -> service_role) reads or writes these tables.
-- RLS is on with no policies, so anon/authenticated get nothing.

create extension if not exists pgcrypto with schema extensions;

-- Hard-to-guess tracking ID, e.g. JA-7K3P9Q (no 0/O/1/I)
create or replace function public.generate_tracking_id()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; -- 32 chars
  bytes bytea := extensions.gen_random_bytes(6);
  result text := 'JA-';
begin
  for i in 0..5 loop
    result := result || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  return result;
end;
$$;

-- Phone-verified citizens
create table public.citizens (
  id          uuid primary key default gen_random_uuid(),
  phone       text not null unique,
  created_at  timestamptz not null default now()
);

create table public.complaints (
  id                   uuid primary key default gen_random_uuid(),
  tracking_id          text not null unique default public.generate_tracking_id(),
  citizen_id           uuid not null references public.citizens(id),
  -- set only after an official confirms a duplicate; null again = undo
  main_complaint_id    uuid references public.complaints(id),

  status               text not null default 'submitted'
    check (status in ('submitted','under_review','in_progress','resolved','rejected')),
  processing_status    text not null default 'pending_processing'
    check (processing_status in ('pending_processing','processing','processed','failed')),

  audio_path           text,            -- path inside the private storage bucket
  original_transcript  text,            -- written once, never changed
  edited_transcript    text,            -- citizen's corrections
  structured_data      jsonb,
  keywords             text[] not null default '{}',

  latitude             double precision check (latitude between -90 and 90),
  longitude            double precision check (longitude between -180 and 180),
  address              text,
  municipality         text,
  ward                 smallint check (ward > 0),

  priority_score       integer,
  priority_reasons     jsonb not null default '[]',

  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  check (main_complaint_id <> id)
);

-- Progress history shown on the tracking page. public_note is visible to anyone with the ID.
create table public.status_history (
  id            bigint generated always as identity primary key,
  complaint_id  uuid not null references public.complaints(id) on delete cascade,
  status        text not null
    check (status in ('submitted','under_review','in_progress','resolved','rejected')),
  public_note   text,
  created_at    timestamptz not null default now()
);

create table public.duplicate_candidates (
  id              bigint generated always as identity primary key,
  complaint_id    uuid not null references public.complaints(id) on delete cascade,
  candidate_id    uuid not null references public.complaints(id) on delete cascade,
  keyword_score   real,
  distance_m      real,
  citizen_choice  text check (citizen_choice in ('same','different')),
  decision        text not null default 'pending'
    check (decision in ('pending','confirmed','rejected')),
  decided_at      timestamptz,
  created_at      timestamptz not null default now(),
  unique (complaint_id, candidate_id),
  check (complaint_id <> candidate_id)
);

-- Protect the original transcript, keep updated_at fresh
create or replace function public.before_complaint_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.original_transcript is not null
     and new.original_transcript is distinct from old.original_transcript then
    raise exception 'original_transcript cannot be changed';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger complaints_before_update
before update on public.complaints
for each row execute function public.before_complaint_update();

-- Record every status automatically
create or replace function public.log_complaint_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.status_history (complaint_id, status)
    values (new.id, new.status);
  end if;
  return new;
end;
$$;

create trigger complaints_log_status
after insert or update on public.complaints
for each row execute function public.log_complaint_status();

-- Indexes
create index on public.complaints (citizen_id);
create index on public.complaints (main_complaint_id);
create index on public.complaints (status);
create index on public.complaints (municipality, ward);
create index on public.complaints (latitude, longitude);
create index on public.complaints using gin (keywords);
create index on public.status_history (complaint_id);
create index on public.duplicate_candidates (candidate_id);

-- Security
alter table public.citizens             enable row level security;
alter table public.complaints           enable row level security;
alter table public.status_history       enable row level security;
alter table public.duplicate_candidates enable row level security;

revoke all on public.citizens, public.complaints,
  public.status_history, public.duplicate_candidates
  from anon, authenticated;

grant select, insert, update, delete on public.citizens, public.complaints,
  public.status_history, public.duplicate_candidates
  to service_role;

revoke execute on function public.generate_tracking_id() from public, anon, authenticated;
grant execute on function public.generate_tracking_id() to service_role;

-- Private bucket for voice recordings
insert into storage.buckets (id, name, public)
values ('complaint-audio', 'complaint-audio', false)
on conflict (id) do nothing;
