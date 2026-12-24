-- Operators and managers. Run after 20261224000000_init.sql.
-- Login method is not decided yet, so this stores only who they are and their role.

create table public.staff (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null,
  role        text not null check (role in ('operator','manager')),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

alter table public.staff enable row level security;
revoke all on public.staff from anon, authenticated;
grant select, insert, update, delete on public.staff to service_role;

-- Manager's urgency decision (kept apart from the system's priority_score)
alter table public.complaints
  add column urgency         text check (urgency in ('low','normal','high','urgent')),
  add column urgency_reason  text,
  add column urgency_set_by  uuid references public.staff(id),
  add column urgency_set_at  timestamptz;

alter table public.status_history
  add column changed_by uuid references public.staff(id);

alter table public.duplicate_candidates
  add column decided_by uuid references public.staff(id);

create index on public.complaints (urgency);

-- Only an active manager can set, change or clear urgency
create or replace function public.check_urgency_setter()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.urgency is null then return new; end if;
  elsif new.urgency is not distinct from old.urgency
    and new.urgency_reason is not distinct from old.urgency_reason
    and new.urgency_set_by is not distinct from old.urgency_set_by then
    return new;
  end if;

  if not exists (
    select 1 from public.staff
    where id = new.urgency_set_by and role = 'manager' and active
  ) then
    raise exception 'only an active manager can set urgency';
  end if;

  new.urgency_set_at := now();
  return new;
end;
$$;

create trigger complaints_check_urgency
before insert or update on public.complaints
for each row execute function public.check_urgency_setter();

-- Status log now records which staff member made the change
create or replace function public.log_complaint_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.status_history (complaint_id, status, public_note, changed_by)
    values (
      new.id,
      new.status,
      nullif(current_setting('app.public_note', true), ''),
      nullif(current_setting('app.staff_id', true), '')::uuid
    );
  end if;
  return new;
end;
$$;

-- The backend calls this to change a status
create or replace function public.set_complaint_status(
  p_complaint_id uuid,
  p_staff_id     uuid,
  p_status       text,
  p_public_note  text default null
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.staff where id = p_staff_id and active) then
    raise exception 'unknown or inactive staff member';
  end if;

  perform set_config('app.staff_id', p_staff_id::text, true);
  perform set_config('app.public_note', coalesce(p_public_note, ''), true);

  update public.complaints set status = p_status where id = p_complaint_id;

  perform set_config('app.staff_id', '', true);
  perform set_config('app.public_note', '', true);
end;
$$;

revoke execute on function public.set_complaint_status(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.set_complaint_status(uuid, uuid, text, text)
  to service_role;
