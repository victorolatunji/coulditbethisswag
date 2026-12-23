-- Heat Chart: last week, peak and weeks for every item (HEIS, 23 Dec 2026).
-- They follow the place an item really had on the chart each week, whether
-- it earned it or an admin pinned it there. Before, pinned weeks were left out.
create or replace function public.heat_now()
returns table (item_id uuid, rank smallint, pinned boolean, last_week smallint, peak smallint, weeks integer)
language sql
stable
set search_path = ''
as $$
  select h.item_id, h.rank, h.pinned,
    max(a.rank) filter (where a.week = h.week - 7),
    min(a.rank),
    count(a.week)::integer
  from public.heat_chart h
  join public.heat_chart a on a.item_id = h.item_id and a.rank is not null and a.week <= h.week
  where h.week = public.heat_week() and h.rank is not null
  group by h.item_id, h.week, h.rank, h.pinned
  order by h.rank;
$$;
