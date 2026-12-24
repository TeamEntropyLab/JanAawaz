-- Columns, tables and functions used by ai-worker. Run after the two earlier migrations.
-- Only the backend (service_role) can touch any of this.

alter table public.complaints
  add column group_id          text not null default ('g_' || replace(gen_random_uuid()::text, '-', '')),
  add column previous_group_id text,
  add column declined_group    text not null default '',   -- issue the citizen said is NOT the same
  add column link_type         text not null default 'new'
    check (link_type in ('new','auto','citizen','officer_merged','officer_unmerged')),
  add column category          text
    check (category in ('safety','electricity','water','road','sanitation','other')),
  add column severity          smallint check (severity between 1 and 10),
  add column matched           jsonb not null default '[]',
  add column needs_review      boolean not null default false,
  add column embedding         double precision[],
  add column text_en           text not null default '';

create index on public.complaints (group_id);
create index on public.complaints (created_at, tracking_id);

-- What is left of a deleted duplicate: enough to keep its tracking ID working
-- and to keep counting its sender as a supporter. No transcript, no location.
create table public.deleted_complaints (
  tracking_id  text primary key,
  main_id      uuid not null references public.complaints(id) on delete cascade,
  citizen_id   uuid not null references public.citizens(id),
  created_at   timestamptz not null,
  deleted_at   timestamptz not null default now()
);
create index on public.deleted_complaints (main_id);
create index on public.deleted_complaints (citizen_id);

create table public.urgency_keywords (
  id          bigint generated always as identity primary key,
  word        text not null unique,
  category    text not null
    check (category in ('safety','electricity','water','road','sanitation','other')),
  severity    smallint not null check (severity between 1 and 10),
  updated_at  timestamptz not null default now()
);

create table public.keyword_audit (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  action  text not null,
  detail  jsonb not null default '{}'
);

alter table public.deleted_complaints enable row level security;
alter table public.urgency_keywords   enable row level security;
alter table public.keyword_audit      enable row level security;
revoke all on public.deleted_complaints, public.urgency_keywords, public.keyword_audit
  from anon, authenticated;
grant select, insert, update, delete
  on public.deleted_complaints, public.urgency_keywords, public.keyword_audit
  to service_role;

-- Keep main_complaint_id in step with grouping: the oldest report of a group is the main one.
create or replace function public.sync_main_complaint(p_group text)
returns void
language sql
set search_path = ''
as $$
  with main as (
    select id from public.complaints
    where group_id = p_group
    order by created_at, tracking_id
    limit 1
  )
  update public.complaints c
  set main_complaint_id = nullif(main.id, c.id)
  from main
  where c.group_id = p_group
    and c.main_complaint_id is distinct from nullif(main.id, c.id);
$$;

create or replace function public.after_group_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.sync_main_complaint(new.group_id);
  elsif new.group_id is distinct from old.group_id then
    perform public.sync_main_complaint(old.group_id);
    perform public.sync_main_complaint(new.group_id);
  end if;
  return null;
end;
$$;

create trigger complaints_sync_main
after insert or update of group_id on public.complaints
for each row execute function public.after_group_change();

-- Save several reports in ONE transaction (merge, status change, re-scoring).
-- original_transcript is deliberately not writable here.
create or replace function public.ja_save_reports(p_reports jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  r jsonb;
  v_id uuid;
  v_old_status text;
  v_note text;
begin
  for r in select * from jsonb_array_elements(p_reports) loop
    select id, status into v_id, v_old_status
    from public.complaints where tracking_id = r->>'tracking_id' for update;
    if v_id is null then
      raise exception 'unknown complaint %', r->>'tracking_id';
    end if;

    v_note := nullif(r->>'note', '');
    perform set_config('app.public_note', coalesce(v_note, ''), true);

    update public.complaints set
      status            = r->>'status',
      processing_status = r->>'processing_status',
      group_id          = r->>'group_id',
      previous_group_id = r->>'previous_group_id',
      link_type         = r->>'link_type',
      category          = r->>'category',
      severity          = (r->>'severity')::smallint,
      priority_score    = (r->>'severity')::integer,
      matched           = r->'matched',
      priority_reasons  = r->'matched',
      keywords          = array(select value->>'word' from jsonb_array_elements(r->'matched')),
      needs_review      = (r->>'needs_review')::boolean,
      text_en           = r->>'text_en',
      embedding         = case when jsonb_typeof(r->'embedding') = 'array'
                            then array(select value::double precision
                                       from jsonb_array_elements_text(r->'embedding'))
                          end
    where id = v_id;

    perform set_config('app.public_note', '', true);

    -- the status trigger only logs changes, so a note on an unchanged status is logged here
    if v_note is not null and v_old_status = r->>'status' then
      insert into public.status_history (complaint_id, status, public_note)
      values (v_id, v_old_status, v_note);
    end if;
  end loop;
end;
$$;

-- Permanently delete a duplicate, keeping only a pointer to the main report.
create or replace function public.ja_delete_duplicate(p_tracking_id text, p_main_tracking_id text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_victim public.complaints%rowtype;
  v_main   public.complaints%rowtype;
begin
  select * into v_victim from public.complaints where tracking_id = p_tracking_id for update;
  select * into v_main from public.complaints where tracking_id = p_main_tracking_id for update;
  if v_victim.id is null or v_main.id is null or v_victim.id = v_main.id
     or v_victim.group_id <> v_main.group_id then
    raise exception 'not a duplicate of that report';
  end if;

  insert into public.deleted_complaints (tracking_id, main_id, citizen_id, created_at)
  values (v_victim.tracking_id, v_main.id, v_victim.citizen_id, v_victim.created_at);
  update public.deleted_complaints set main_id = v_main.id where main_id = v_victim.id;
  update public.complaints set main_complaint_id = null where main_complaint_id = v_victim.id;
  delete from public.complaints where id = v_victim.id;
  perform public.sync_main_complaint(v_main.group_id);
end;
$$;

revoke execute on function public.sync_main_complaint(text), public.ja_save_reports(jsonb),
  public.ja_delete_duplicate(text, text) from public, anon, authenticated;
grant execute on function public.sync_main_complaint(text), public.ja_save_reports(jsonb),
  public.ja_delete_duplicate(text, text) to service_role;
