-- Heat Chart: weekly ranks from what people really do (HEIS, 22 and 23 Dec 2026).
-- - Every Monday (00:00 UTC) the last 7 days are counted, per item:
--     request = 5 points, save = 2, opened from a search = 1.
--   Each person counts once per item for each, and admins don't count.
-- - Admin control on top: pin an item to a place, or hide it. Pins show as
--   picks, never as earned ranks. A change re-orders this week straight away.
-- - Items ticked "Show on Heat" that didn't earn a rank show as our picks.

alter table public.items
  add column heat_pin smallint check (heat_pin between 1 and 10), -- the place it's held at
  add column heat_hidden boolean not null default false; -- never on Heat

-- the latest choice wins: hiding clears a pin or pick, and pinning or
-- picking brings a hidden item back
create function public.tidy_item_heat()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.heat_hidden and not old.heat_hidden then
    new.heat_pin := null;
    new.on_heat := false;
  elsif new.heat_hidden and (new.on_heat or new.heat_pin is not null) then
    new.heat_hidden := false;
  end if;
  return new;
end;
$$;

create trigger items_heat_tidy before update on public.items
  for each row execute function public.tidy_item_heat();

-- ------------------------------------------------------------------
-- items opened from a search: once per person, item and day
-- ------------------------------------------------------------------
create table public.heat_searches (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id uuid not null references public.items (id) on delete cascade,
  day date not null default current_date,
  primary key (user_id, item_id, day)
);
create index heat_searches_item_idx on public.heat_searches (item_id);

-- no policies: only the functions below read or write it
alter table public.heat_searches enable row level security;
revoke all on public.heat_searches from anon, authenticated;

create function public.count_item_search(p_item uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  insert into public.heat_searches (user_id, item_id)
  select auth.uid(), i.id from public.items i
  where i.id = p_item and i.state = 'published'
  on conflict do nothing;
end;
$$;

-- ------------------------------------------------------------------
-- the charts, one per week (week = its Monday)
-- ------------------------------------------------------------------
create table public.heat_chart (
  week date not null,
  item_id uuid not null references public.items (id) on delete cascade,
  points integer not null default 0,
  requests integer not null default 0,
  rank smallint, -- empty = not on the chart
  pinned boolean not null default false, -- held there by an admin, not earned
  primary key (week, item_id)
);
create index heat_chart_item_idx on public.heat_chart (item_id);

alter table public.heat_chart enable row level security;
create policy "heat chart: anyone sees ranks" on public.heat_chart
  for select to anon, authenticated
  using (rank is not null);
-- ranks are public, the counts behind them aren't
revoke all on public.heat_chart from anon, authenticated;
grant select (week, item_id, rank, pinned) on public.heat_chart to anon, authenticated;

create function public.heat_week()
returns date
language sql
stable
set search_path = ''
as $$
  select date_trunc('week', now() at time zone 'utc')::date;
$$;

-- what happened to each item in the last 7 days
create function public.heat_counts()
returns table (item_id uuid, requests integer, saves integer, searches integer)
language sql
stable
security definer
set search_path = ''
as $$
  with people as (select id from public.profiles where role <> 'admin'),
  r as (
    select product_id as item, count(distinct client_id)::integer as n
    from public.requests
    where created_at > now() - interval '7 days' and status <> 'cancelled'
      and product_id is not null and client_id in (select id from people)
    group by product_id
  ),
  w as (
    select wl.item_id as item, count(*)::integer as n
    from public.wishlist wl
    where wl.created_at > now() - interval '7 days' and wl.user_id in (select id from people)
    group by wl.item_id
  ),
  s as (
    select hs.item_id as item, count(distinct hs.user_id)::integer as n
    from public.heat_searches hs
    where hs.day > current_date - 7 and hs.user_id in (select id from people)
    group by hs.item_id
  )
  select i.id, coalesce(r.n, 0), coalesce(w.n, 0), coalesce(s.n, 0)
  from public.items i
  left join r on r.item = i.id::text
  left join w on w.item = i.id::text
  left join s on s.item = i.id
  where r.n > 0 or w.n > 0 or s.n > 0;
$$;

-- put this week's chart in order: most points first, pins at their place
create function public.rank_heat()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_week date := public.heat_week();
  v_pins uuid[];
  v_places smallint[];
  v_rest uuid[];
  v_item uuid;
  v_rank integer := 1;
  p integer := 1;
  r integer := 1;
begin
  perform pg_advisory_xact_lock(hashtext('rank_heat')); -- one at a time

  -- a pinned item is on the chart even with no activity
  insert into public.heat_chart (week, item_id)
  select v_week, id from public.items where heat_pin is not null and state = 'published'
  on conflict do nothing;

  update public.heat_chart set rank = null, pinned = false where week = v_week;

  select array_agg(i.id order by i.heat_pin, h.points desc, i.id), array_agg(i.heat_pin order by i.heat_pin, h.points desc, i.id)
    into v_pins, v_places
    from public.heat_chart h join public.items i on i.id = h.item_id
    where h.week = v_week and i.state = 'published' and not i.heat_hidden and i.heat_pin is not null;

  -- equal points: more requests first, then the newer item
  select array_agg(i.id order by h.points desc, h.requests desc, i.published_at desc, i.id)
    into v_rest
    from public.heat_chart h join public.items i on i.id = h.item_id
    where h.week = v_week and h.points > 0 and i.state = 'published' and not i.heat_hidden and i.heat_pin is null;

  while v_rank <= 20 and (p <= coalesce(cardinality(v_pins), 0) or r <= coalesce(cardinality(v_rest), 0)) loop
    if p <= coalesce(cardinality(v_pins), 0) and (v_places[p] <= v_rank or r > coalesce(cardinality(v_rest), 0)) then
      v_item := v_pins[p];
      update public.heat_chart set rank = v_rank, pinned = true where week = v_week and item_id = v_item;
      p := p + 1;
    else
      v_item := v_rest[r];
      update public.heat_chart set rank = v_rank where week = v_week and item_id = v_item;
      r := r + 1;
    end if;
    v_rank := v_rank + 1;
  end loop;
end;
$$;

-- count the week and make its chart
create function public.make_heat_chart()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_week date := public.heat_week();
begin
  delete from public.heat_chart where week = v_week;
  insert into public.heat_chart (week, item_id, points, requests)
  select v_week, c.item_id, c.requests * 5 + c.saves * 2 + c.searches, c.requests
  from public.heat_counts() c;
  perform public.rank_heat();
  delete from public.heat_searches where day < current_date - 30;
end;
$$;

-- a pin, hide, publish, take-down or delete shows straight away
create function public.rerank_heat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.rank_heat();
  return null;
end;
$$;

create trigger items_heat_changed after update of heat_pin, heat_hidden, state on public.items
  for each statement execute function public.rerank_heat();
create trigger items_heat_deleted after delete on public.items
  for each statement execute function public.rerank_heat();

-- ------------------------------------------------------------------
-- reading it
-- ------------------------------------------------------------------
-- This week's chart. Last week, peak and weeks only count earned ranks.
create function public.heat_now()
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
  left join public.heat_chart a on a.item_id = h.item_id and not a.pinned and a.rank is not null and a.week <= h.week
  where h.week = public.heat_week() and h.rank is not null
  group by h.item_id, h.week, h.rank, h.pinned
  order by h.rank;
$$;

-- the counts so far, for admins
create function public.heat_activity()
returns table (item_id uuid, requests integer, saves integer, searches integer)
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.heat_counts() where public.is_admin();
$$;

revoke execute on function
  public.tidy_item_heat(), public.count_item_search(uuid), public.heat_week(), public.heat_counts(),
  public.rank_heat(), public.make_heat_chart(), public.rerank_heat(), public.heat_now(), public.heat_activity()
from public, anon, authenticated;
grant execute on function public.heat_now(), public.heat_week() to anon, authenticated;
grant execute on function public.count_item_search(uuid), public.heat_activity() to authenticated;

-- Mondays, and the first chart now
select cron.schedule('heat-chart', '0 0 * * 1', 'select public.make_heat_chart()');
select public.make_heat_chart();
