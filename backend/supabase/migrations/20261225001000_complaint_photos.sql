-- Additive complaint photo metadata and private storage.
-- Photos stay attached to the individual complaint; merge fields do not change ownership.

create table if not exists public.complaint_photos (
  id             uuid primary key default gen_random_uuid(),
  complaint_id   uuid references public.complaints(id) on delete cascade,
  citizen_id     uuid not null references public.citizens(id),
  storage_key    text not null unique,
  content_type   text not null,
  size_bytes     integer not null check (size_bytes >= 0),
  created_at     timestamptz not null default now()
);

create index if not exists complaint_photos_complaint_idx
  on public.complaint_photos (complaint_id);
create index if not exists complaint_photos_citizen_idx
  on public.complaint_photos (citizen_id);

alter table public.complaint_photos enable row level security;
revoke all on public.complaint_photos from anon, authenticated;
grant select, insert, update, delete on public.complaint_photos to service_role;

insert into storage.buckets (id, name, public)
values ('complaint-photos', 'complaint-photos', false)
on conflict (id) do nothing;
