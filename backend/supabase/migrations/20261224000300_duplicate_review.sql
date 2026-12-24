-- Duplicate candidate review. Additive migration; run after 20261224000200_ai_worker.sql.
-- AI only proposes candidates here. Reports are never merged automatically; an officer
-- confirms or rejects each candidate. previous_link makes officer undo exact.

alter table public.complaints
  add column if not exists previous_link text;

alter table public.complaints
  add column if not exists previous_link text;

-- Add missing columns to duplicate_candidates table (created in 000000 migration)
alter table public.duplicate_candidates
  add column if not exists similarity double precision,
  add column if not exists distance_m double precision,
  add column if not exists keyword_score double precision,
  add column if not exists citizen_choice text check (citizen_choice in ('same', 'different')),
  add column if not exists decision text not null default 'pending'
                  check (decision in ('pending', 'confirmed', 'rejected')),
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists decided_at timestamptz;

-- Ensure primary key exists (it should from 000000 migration)
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'duplicate_candidates_pkey') then
    alter table public.duplicate_candidates add primary key (complaint_id, candidate_id);
  end if;
end $$;

create index if not exists duplicate_candidates_candidate_idx
  on public.duplicate_candidates (candidate_id);

alter table public.duplicate_candidates enable row level security;
revoke all on public.duplicate_candidates from anon, authenticated;
grant select, insert, update, delete on public.duplicate_candidates to service_role;

-- Save candidates for one report (insert or refresh; never changes a decision).
create or replace function public.ja_save_duplicate_candidates(p_complaint text, p_candidates jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_complaint uuid;
  v_candidate uuid;
  c jsonb;
begin
  select id into v_complaint from public.complaints where tracking_id = p_complaint;
  if v_complaint is null then
    raise exception 'unknown complaint %', p_complaint;
  end if;

  for c in select * from jsonb_array_elements(p_candidates) loop
    select id into v_candidate from public.complaints where tracking_id = c->>'id';
    if v_candidate is null or v_candidate = v_complaint then
      continue;
    end if;

    insert into public.duplicate_candidates
      (complaint_id, candidate_id, similarity, distance_m, keyword_score, citizen_choice)
    values
      (v_complaint, v_candidate,
       (c->>'similarity')::double precision,
       (c->>'distance_m')::double precision,
       (c->>'keyword_score')::double precision,
       nullif(c->>'citizen_choice', ''))
    on conflict (complaint_id, candidate_id) do update set
      similarity     = coalesce(excluded.similarity, public.duplicate_candidates.similarity),
      distance_m     = coalesce(excluded.distance_m, public.duplicate_candidates.distance_m),
      keyword_score  = coalesce(excluded.keyword_score, public.duplicate_candidates.keyword_score),
      citizen_choice = coalesce(excluded.citizen_choice, public.duplicate_candidates.citizen_choice);
  end loop;
end;
$$;

-- List candidates (all, or for one report) using public tracking IDs.
create or replace function public.ja_candidates(p_complaint text default null)
returns table (
  complaint_id     text,
  candidate_id     text,
  similarity       double precision,
  distance_m       double precision,
  citizen_choice   text,
  decision         text,
  created_at       timestamptz,
  decided_at       timestamptz
)
language sql
stable
set search_path = ''
as $$
  select cc.tracking_id, cand.tracking_id, dc.similarity, dc.distance_m,
         dc.citizen_choice, dc.decision, dc.created_at, dc.decided_at
  from public.duplicate_candidates dc
  join public.complaints cc on cc.id = dc.complaint_id
  join public.complaints cand on cand.id = dc.candidate_id
  where p_complaint is null or cc.tracking_id = p_complaint
  order by cc.tracking_id, dc.similarity desc nulls last, dc.created_at, cand.tracking_id;
$$;

-- Officer decision. Returns false when the candidate row does not exist.
create or replace function public.ja_decide_candidate(p_complaint text, p_candidate text, p_decision text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_found boolean;
begin
  if p_decision not in ('pending', 'confirmed', 'rejected') then
    raise exception 'invalid decision %', p_decision;
  end if;

  update public.duplicate_candidates dc
  set decision = p_decision,
      decided_at = case when p_decision = 'pending' then null else now() end
  from public.complaints c, public.complaints cand
  where dc.complaint_id = c.id
    and dc.candidate_id = cand.id
    and c.tracking_id = p_complaint
    and cand.tracking_id = p_candidate;

  v_found := found;
  return v_found;
end;
$$;

-- Undo support: a report's confirmed candidates return to pending.
create or replace function public.ja_reset_confirmed_candidates(p_report text)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.duplicate_candidates dc
  set decision = 'pending',
      decided_at = null
  from public.complaints c, public.complaints cand
  where dc.complaint_id = c.id
    and dc.candidate_id = cand.id
    and (c.tracking_id = p_report or cand.tracking_id = p_report)
    and dc.decision = 'confirmed';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Replace ja_save_reports so previous_link is persisted for exact undo.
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
      previous_link     = r->>'previous_link',
      link_type         = r->>'link_type',
      category          = r->>'category',
      severity          = (r->>'severity')::smallint,
      priority_score    = (r->>'severity')::integer,
      matched           = r->'matched',
      priority_reasons  = r->'matched',
      keywords          = array(select value->>'word' from jsonb_array_elements(r->'matched')),
      needs_review      = (r->>'needs_review')::boolean,
      text_en           = r->>'text_en',
      edited_transcript = r->>'edited_transcript',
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

revoke execute on function public.ja_save_duplicate_candidates(text, jsonb),
  public.ja_candidates(text), public.ja_decide_candidate(text, text, text),
  public.ja_reset_confirmed_candidates(text), public.ja_save_reports(jsonb)
  from public, anon, authenticated;
grant execute on function public.ja_save_duplicate_candidates(text, jsonb),
  public.ja_candidates(text), public.ja_decide_candidate(text, text, text),
  public.ja_reset_confirmed_candidates(text), public.ja_save_reports(jsonb)
  to service_role;
