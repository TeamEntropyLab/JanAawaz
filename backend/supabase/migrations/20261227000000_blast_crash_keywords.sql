-- Words for explosions and air crashes. Existing words, including officer edits, are kept.
insert into public.urgency_keywords (word, category, severity)
select v.word, v.category, v.severity from (values
  ('blast', 'fire', 10),
  ('विस्फोट', 'fire', 10),
  ('पड्कियो', 'fire', 9),
  ('बम विस्फोट', 'fire', 10),
  ('bomb', 'fire', 10),
  ('on fire', 'fire', 10),
  ('plane crash', 'disaster', 10),
  ('airplane crash', 'disaster', 10),
  ('airplane blast', 'disaster', 10),
  ('plane blast', 'disaster', 10),
  ('airplane explosion', 'disaster', 10),
  ('helicopter crash', 'disaster', 10),
  ('विमान दुर्घटना', 'disaster', 10),
  ('जहाज दुर्घटना', 'disaster', 10),
  ('जहाज खस्यो', 'disaster', 10),
  ('transformer blast', 'electricity', 10),
  ('ट्रान्सफर्मर पड्कियो', 'electricity', 10),
  ('ढल फुट', 'drainage', 7)
) as v(word, category, severity)
where exists (select 1 from public.urgency_keywords)
on conflict (word) do nothing;
