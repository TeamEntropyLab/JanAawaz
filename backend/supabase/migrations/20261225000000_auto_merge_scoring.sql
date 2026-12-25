-- Auto-merge, explainable priority and more categories. Additive; run after 20261224000300.
-- Apply BEFORE deploying the matching backend.

-- Categories are defined in backend/data/categories.json, not in the database.
alter table public.complaints drop constraint if exists complaints_category_check;
alter table public.urgency_keywords drop constraint if exists urgency_keywords_category_check;

alter table public.complaints
  alter column priority_score type numeric(7,2),
  add column location_source text not null default 'map_pin' check (location_source in ('gps','map_pin')),
  add column base_severity smallint check (base_severity between 1 and 10),
  add column modifiers jsonb not null default '[]',
  add column possible_duplicate_of text,
  add column duplicate_score double precision,
  add column scoring_breakdown jsonb not null default '{}';

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor       text not null,
  action      text not null,
  report_id   text not null default '',
  cluster_id  text not null default '',
  detail      jsonb not null default '{}'
);
alter table public.audit_logs enable row level security;
revoke all on public.audit_logs from anon, authenticated;
grant select, insert on public.audit_logs to service_role;

-- Keywords that moved to a new category (left alone if an officer already changed them)
update public.urgency_keywords set category = 'fire' where word = 'fire' and category = 'safety';
update public.urgency_keywords set category = 'fire' where word = 'aago' and category = 'safety';
update public.urgency_keywords set category = 'fire' where word = 'आगो' and category = 'safety';
update public.urgency_keywords set category = 'fire' where word = 'आगलागी' and category = 'safety';
update public.urgency_keywords set category = 'gas_fuel' where word = 'gas leak' and category = 'safety';
update public.urgency_keywords set category = 'disaster' where word = 'landslide' and category = 'safety';
update public.urgency_keywords set category = 'disaster' where word = 'pahiro' and category = 'safety';
update public.urgency_keywords set category = 'disaster' where word = 'पहिरो' and category = 'safety';
update public.urgency_keywords set category = 'traffic' where word = 'accident' and category = 'safety';
update public.urgency_keywords set category = 'traffic' where word = 'durghatana' and category = 'safety';
update public.urgency_keywords set category = 'traffic' where word = 'दुर्घटना' and category = 'safety';
update public.urgency_keywords set category = 'traffic' where word = 'एक्सिडेन्ट' and category = 'safety';
update public.urgency_keywords set category = 'fire' where word = 'फायर' and category = 'safety';
update public.urgency_keywords set category = 'streetlight' where word = 'street light' and category = 'electricity';
update public.urgency_keywords set category = 'disaster' where word = 'flood' and category = 'water';
update public.urgency_keywords set category = 'disaster' where word = 'बाढी' and category = 'water';
update public.urgency_keywords set category = 'traffic' where word = 'traffic light' and category = 'road';
update public.urgency_keywords set category = 'traffic' where word = 'जाम' and category = 'road';
update public.urgency_keywords set category = 'traffic' where word = 'traffic jam' and category = 'road';
update public.urgency_keywords set category = 'drainage' where word = 'drain' and category = 'sanitation';
update public.urgency_keywords set category = 'drainage' where word = 'dhal' and category = 'sanitation';
update public.urgency_keywords set category = 'drainage' where word = 'ढल' and category = 'sanitation';
update public.urgency_keywords set category = 'drainage' where word = 'sewage' and category = 'sanitation';
update public.urgency_keywords set category = 'drainage' where word = 'sewer' and category = 'sanitation';

-- New keywords. Existing words, including officer edits, are kept.
-- An empty table is seeded by the backend itself.
insert into public.urgency_keywords (word, category, severity)
select v.word, v.category, v.severity from (values
  ('aaglagi', 'fire', 10),
  ('burning', 'fire', 9),
  ('smoke', 'fire', 8),
  ('धुवाँ', 'fire', 8),
  ('explosion', 'fire', 10),
  ('cylinder blast', 'fire', 10),
  ('forest fire', 'fire', 10),
  ('dadhelo', 'fire', 9),
  ('डढेलो', 'fire', 9),
  ('robbery', 'safety', 8),
  ('डकैती', 'safety', 8),
  ('vandalism', 'safety', 6),
  ('weapon', 'safety', 10),
  ('knife', 'safety', 9),
  ('stabbing', 'safety', 10),
  ('missing person', 'safety', 8),
  ('harayeko', 'safety', 7),
  ('हराएको', 'safety', 7),
  ('suspicious', 'safety', 6),
  ('unsafe', 'safety', 6),
  ('badhi', 'disaster', 9),
  ('earthquake', 'disaster', 10),
  ('bhukampa', 'disaster', 10),
  ('भूकम्प', 'disaster', 10),
  ('inundation', 'disaster', 9),
  ('डुबान', 'disaster', 9),
  ('duban', 'disaster', 9),
  ('storm', 'disaster', 8),
  ('हुरी', 'disaster', 8),
  ('lightning', 'disaster', 9),
  ('चट्याङ', 'disaster', 9),
  ('hailstorm', 'disaster', 7),
  ('cracks in ground', 'disaster', 8),
  ('ग्यास चुहावट', 'gas_fuel', 10),
  ('cylinder', 'gas_fuel', 7),
  ('lpg', 'gas_fuel', 6),
  ('cooking gas', 'gas_fuel', 5),
  ('ग्यास', 'gas_fuel', 5),
  ('petrol', 'gas_fuel', 5),
  ('diesel', 'gas_fuel', 5),
  ('इन्धन', 'gas_fuel', 5),
  ('fuel shortage', 'gas_fuel', 6),
  ('load shedding', 'electricity', 6),
  ('लोडसेडिङ', 'electricity', 6),
  ('batti gayo', 'electricity', 6),
  ('बत्ती गयो', 'electricity', 6),
  ('short circuit', 'electricity', 9),
  ('voltage', 'electricity', 6),
  ('meter box', 'electricity', 5),
  ('streetlight', 'streetlight', 4),
  ('sadak batti', 'streetlight', 4),
  ('सडक बत्ती', 'streetlight', 4),
  ('lamp post', 'streetlight', 4),
  ('solar light', 'streetlight', 4),
  ('dark street', 'streetlight', 5),
  ('bulb', 'streetlight', 4),
  ('street lite', 'streetlight', 4),
  ('no water', 'water', 6),
  ('water supply', 'water', 5),
  ('चुहावट', 'water', 6),
  ('contaminated water', 'water', 9),
  ('muddy water', 'water', 7),
  ('water tanker', 'water', 5),
  ('low pressure', 'water', 5),
  ('well', 'water', 4),
  ('इनार', 'water', 4),
  ('drainage', 'drainage', 5),
  ('blocked drain', 'drainage', 6),
  ('drain overflow', 'drainage', 7),
  ('waterlogging', 'drainage', 7),
  ('पानी जम्यो', 'drainage', 7),
  ('pani jamyo', 'drainage', 7),
  ('gutter', 'drainage', 5),
  ('septic', 'drainage', 6),
  ('नाली', 'drainage', 5),
  ('naali', 'drainage', 5),
  ('पुल', 'road', 6),
  ('manhole', 'road', 7),
  ('म्यानहोल', 'road', 7),
  ('broken road', 'road', 6),
  ('road crack', 'road', 6),
  ('footpath', 'road', 5),
  ('pavement', 'road', 5),
  ('speed breaker', 'road', 4),
  ('road digging', 'road', 6),
  ('dust on road', 'road', 4),
  ('culvert', 'road', 6),
  ('traffic', 'traffic', 4),
  ('illegal parking', 'traffic', 4),
  ('parking', 'traffic', 4),
  ('zebra crossing', 'traffic', 5),
  ('overspeeding', 'traffic', 6),
  ('road sign', 'traffic', 4),
  ('bus', 'public_transport', 3),
  ('बस', 'public_transport', 3),
  ('microbus', 'public_transport', 3),
  ('tempo', 'public_transport', 3),
  ('overcrowded', 'public_transport', 4),
  ('overcharging fare', 'public_transport', 5),
  ('bus fare', 'public_transport', 4),
  ('भाडा', 'public_transport', 4),
  ('bus stop', 'public_transport', 3),
  ('route', 'public_transport', 3),
  ('taxi meter', 'public_transport', 4),
  ('driver rude', 'public_transport', 4),
  ('rubbish', 'sanitation', 4),
  ('litter', 'sanitation', 4),
  ('public toilet', 'sanitation', 5),
  ('शौचालय', 'sanitation', 5),
  ('sauchalaya', 'sanitation', 5),
  ('open defecation', 'sanitation', 6),
  ('garbage truck', 'sanitation', 4),
  ('dumping', 'sanitation', 5),
  ('pollution', 'environment', 5),
  ('प्रदूषण', 'environment', 5),
  ('air pollution', 'environment', 6),
  ('dust', 'environment', 4),
  ('धुलो', 'environment', 4),
  ('dhulo', 'environment', 4),
  ('tree cutting', 'environment', 5),
  ('रुख कटान', 'environment', 5),
  ('fallen tree', 'environment', 7),
  ('रुख ढल्यो', 'environment', 7),
  ('river pollution', 'environment', 6),
  ('chemical waste', 'environment', 8),
  ('burning garbage', 'environment', 6),
  ('crusher', 'environment', 5),
  ('sand mining', 'environment', 6),
  ('deforestation', 'environment', 6),
  ('noise', 'noise', 3),
  ('loudspeaker', 'noise', 4),
  ('loud music', 'noise', 4),
  ('हल्ला', 'noise', 3),
  ('halla', 'noise', 3),
  ('horn', 'noise', 3),
  ('construction noise', 'noise', 4),
  ('party noise', 'noise', 3),
  ('dj', 'noise', 3),
  ('stray dog', 'animals', 5),
  ('kukur', 'animals', 4),
  ('कुकुर', 'animals', 4),
  ('dog bite', 'animals', 8),
  ('कुकुरले टोक्यो', 'animals', 8),
  ('cattle', 'animals', 4),
  ('stray cow', 'animals', 4),
  ('गाई', 'animals', 4),
  ('monkey', 'animals', 4),
  ('बाँदर', 'animals', 4),
  ('snake', 'animals', 7),
  ('सर्प', 'animals', 7),
  ('leopard', 'animals', 10),
  ('चितुवा', 'animals', 10),
  ('rabies', 'animals', 9),
  ('hospital', 'health', 5),
  ('अस्पताल', 'health', 5),
  ('health post', 'health', 5),
  ('ambulance', 'health', 8),
  ('एम्बुलेन्स', 'health', 8),
  ('medicine shortage', 'health', 7),
  ('औषधि', 'health', 5),
  ('dengue', 'health', 8),
  ('डेंगु', 'health', 8),
  ('cholera', 'health', 9),
  ('हैजा', 'health', 9),
  ('outbreak', 'health', 9),
  ('food poisoning', 'health', 8),
  ('doctor absent', 'health', 6),
  ('vaccine', 'health', 5),
  ('teacher', 'education', 4),
  ('शिक्षक', 'education', 4),
  ('school building', 'education', 6),
  ('school fee', 'education', 4),
  ('textbook', 'education', 4),
  ('पाठ्यपुस्तक', 'education', 4),
  ('classroom', 'education', 4),
  ('college', 'education', 3),
  ('scholarship', 'education', 4),
  ('midday meal', 'education', 5),
  ('खाजा', 'education', 3),
  ('illegal construction', 'construction', 6),
  ('अवैध निर्माण', 'construction', 6),
  ('encroachment', 'construction', 5),
  ('अतिक्रमण', 'construction', 5),
  ('unsafe building', 'construction', 8),
  ('old building', 'construction', 6),
  ('construction material', 'construction', 4),
  ('building permit', 'construction', 4),
  ('नक्सा पास', 'construction', 4),
  ('excavation', 'construction', 6),
  ('park', 'parks', 3),
  ('पार्क', 'parks', 3),
  ('playground', 'parks', 3),
  ('खेल मैदान', 'parks', 3),
  ('public land', 'parks', 4),
  ('bench', 'parks', 3),
  ('open space', 'parks', 3),
  ('pond', 'parks', 4),
  ('पोखरी', 'parks', 4),
  ('chautari', 'parks', 3),
  ('चौतारी', 'parks', 3),
  ('temple', 'heritage', 4),
  ('मन्दिर', 'heritage', 4),
  ('mandir', 'heritage', 4),
  ('stupa', 'heritage', 4),
  ('heritage', 'heritage', 5),
  ('सम्पदा', 'heritage', 5),
  ('monument', 'heritage', 4),
  ('idol theft', 'heritage', 8),
  ('मूर्ति चोरी', 'heritage', 8),
  ('pati', 'heritage', 3),
  ('पाटी', 'heritage', 3),
  ('internet', 'telecom', 3),
  ('इन्टरनेट', 'telecom', 3),
  ('wifi', 'telecom', 3),
  ('mobile network', 'telecom', 4),
  ('network problem', 'telecom', 4),
  ('no signal', 'telecom', 4),
  ('telephone', 'telecom', 3),
  ('टेलिफोन', 'telecom', 3),
  ('cable', 'telecom', 3),
  ('fiber', 'telecom', 3),
  ('tower', 'telecom', 4),
  ('overpricing', 'consumer', 5),
  ('महँगी', 'consumer', 4),
  ('mahango', 'consumer', 4),
  ('expired food', 'consumer', 7),
  ('adulteration', 'consumer', 7),
  ('मिसावट', 'consumer', 7),
  ('black market', 'consumer', 6),
  ('कालोबजारी', 'consumer', 6),
  ('fake product', 'consumer', 6),
  ('short weight', 'consumer', 5),
  ('no bill', 'consumer', 4),
  ('citizenship', 'government_service', 4),
  ('नागरिकता', 'government_service', 4),
  ('passport', 'government_service', 4),
  ('राहदानी', 'government_service', 4),
  ('ward office', 'government_service', 3),
  ('वडा कार्यालय', 'government_service', 3),
  ('delayed service', 'government_service', 5),
  ('office closed', 'government_service', 4),
  ('staff absent', 'government_service', 4),
  ('social security allowance', 'government_service', 5),
  ('भत्ता', 'government_service', 4),
  ('registration', 'government_service', 3),
  ('license', 'government_service', 3),
  ('लाइसेन्स', 'government_service', 3),
  ('corruption', 'corruption', 7),
  ('भ्रष्टाचार', 'corruption', 7),
  ('bribe', 'corruption', 8),
  ('ghus', 'corruption', 8),
  ('घुस', 'corruption', 8),
  ('misuse of funds', 'corruption', 7),
  ('kickback', 'corruption', 7),
  ('harassment', 'harassment', 8),
  ('दुर्व्यवहार', 'harassment', 8),
  ('domestic violence', 'harassment', 9),
  ('घरेलु हिंसा', 'harassment', 9),
  ('child abuse', 'harassment', 10),
  ('बाल दुर्व्यवहार', 'harassment', 10),
  ('assault', 'harassment', 9),
  ('कुटपिट', 'harassment', 9),
  ('kutpit', 'harassment', 9),
  ('stalking', 'harassment', 8),
  ('sexual abuse', 'harassment', 10),
  ('यौन हिंसा', 'harassment', 10),
  ('threat', 'harassment', 8),
  ('धम्की', 'harassment', 8)
) as v(word, category, severity)
where exists (select 1 from public.urgency_keywords)
on conflict (word) do nothing;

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
      priority_score    = coalesce((r->'scoring_breakdown'->>'priority_score')::numeric, (r->>'severity')::numeric),
      location_source       = r->>'location_source',
      base_severity         = (r->>'base_severity')::smallint,
      modifiers             = r->'modifiers',
      possible_duplicate_of = r->>'possible_duplicate_of',
      duplicate_score       = (r->>'duplicate_score')::double precision,
      scoring_breakdown     = r->'scoring_breakdown',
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

revoke execute on function public.ja_save_reports(jsonb) from public, anon, authenticated;
grant execute on function public.ja_save_reports(jsonb) to service_role;
