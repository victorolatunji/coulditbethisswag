-- Item facts shown on the item page (HEIS, 22 Dec 2026). All optional: a
-- fact that isn't filled in doesn't show.
alter table public.items
  add column released smallint check (released between 1800 and 2100), -- the year it first came out
  add column model text check (char_length(model) <= 80),
  add column designer text check (char_length(designer) <= 80),
  add column colour text check (char_length(colour) <= 80);
