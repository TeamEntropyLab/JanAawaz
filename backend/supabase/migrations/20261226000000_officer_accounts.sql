-- Individual officer authentication with username/password
-- Run after 20261225001000_complaint_photos.sql
-- Adds username and password fields to existing staff table without breaking existing rows

-- Add authentication columns (nullable to support existing staff records without credentials)
alter table public.staff
  add column username           text,
  add column password_hash      text,
  add column password_set_at    timestamptz,
  add column password_updated_at timestamptz;

-- Create unique partial index: username must be unique where it exists
create unique index staff_username_key on public.staff (username) where username is not null;

-- Index on full_name for username generation queries
create index staff_full_name_idx on public.staff (lower(full_name));

comment on column public.staff.username is 'Generated username: normalized_name + number (e.g., suyog_pandey1)';
comment on column public.staff.password_hash is 'Argon2id password hash; null means no credentials provisioned';
comment on column public.staff.password_set_at is 'When credentials were first initialized';
comment on column public.staff.password_updated_at is 'Last password change';

-- RPC: Provision or update staff account credentials
-- Uses advisory lock to serialize username allocation for the same normalized name
create or replace function public.ja_provision_staff_account(
  p_staff_id         uuid,
  p_password_hash    text,
  p_force_new_username boolean default false
)
returns table(username text, is_new_username boolean)
language plpgsql
set search_path = ''
security definer
as $$
declare
  v_full_name      text;
  v_existing_username text;
  v_normalized     text;
  v_lock_key       bigint;
  v_next_number    int;
  v_candidate      text;
  v_is_new_username boolean;
begin
  -- Validate staff exists and is active
  select s.full_name, s.username
    into v_full_name, v_existing_username
    from public.staff s
   where s.id = p_staff_id and s.active;

  if not found then
    raise exception 'Staff member not found or inactive';
  end if;

  -- If username already exists and not forcing regeneration, update password only
  if v_existing_username is not null and not p_force_new_username then
    update public.staff
       set password_hash = p_password_hash,
           password_updated_at = now()
     where id = p_staff_id;

    return query select v_existing_username, false;
    return;
  end if;

  -- Generate username: normalize full_name and find next available number
  -- Normalize: lowercase, collapse spaces to underscores, strip punctuation
  v_normalized := lower(trim(v_full_name));
  v_normalized := regexp_replace(v_normalized, '[^\w\s]', '', 'g');
  v_normalized := regexp_replace(v_normalized, '\s+', '_', 'g');
  v_normalized := regexp_replace(v_normalized, '^_+|_+$', '', 'g');

  if v_normalized = '' then
    raise exception 'Full name contains no valid characters for username generation';
  end if;

  -- Acquire advisory lock for this normalized name to prevent concurrent duplicate allocation
  -- Use hash of normalized name as lock key
  v_lock_key := ('x' || substring(md5(v_normalized) from 1 for 15))::bit(60)::bigint;
  perform pg_advisory_xact_lock(v_lock_key);

  -- Find next available number
  v_next_number := 1;
  loop
    v_candidate := v_normalized || v_next_number::text;

    -- Check if this username is taken by another staff member
    if not exists (
      select 1 from public.staff
       where username = v_candidate
         and id != p_staff_id
    ) then
      exit;
    end if;

    v_next_number := v_next_number + 1;

    -- Safety limit to prevent infinite loops
    if v_next_number > 1000 then
      raise exception 'Could not generate unique username after 1000 attempts';
    end if;
  end loop;

  v_is_new_username := (v_existing_username is null or v_existing_username != v_candidate);

  -- Update staff record with generated username and password hash
  update public.staff
     set username = v_candidate,
         password_hash = p_password_hash,
         password_set_at = coalesce(password_set_at, now()),
         password_updated_at = now()
   where id = p_staff_id;

  return query select v_candidate, v_is_new_username;
end;
$$;

revoke execute on function public.ja_provision_staff_account(uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.ja_provision_staff_account(uuid, text, boolean)
  to service_role;

comment on function public.ja_provision_staff_account is 'Atomically generate username and set password hash for a staff member. Uses advisory lock for concurrent safety.';
