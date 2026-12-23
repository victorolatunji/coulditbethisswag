-- Heat by views (HEIS, 23 Dec 2026): opening an item's page counts, signed
-- in or not. Points: request 5, save 2, view 1. Views take over from
-- "opened from a search", which only counted some of the same visits.
-- - One view per person, item and day. Admins and bots don't count.
-- - No cookie, and no IP address or account is stored. A visitor is kept as
--   a scrambled code that changes every day and is deleted the day after,
--   only so the same person isn't counted twice. What stays is one total
--   per item and day.

-- the totals: small, and kept
create table public.item_views (
  item_id uuid not null references public.items (id) on delete cascade,
  day date not null,
  views integer not null default 0,
  primary key (item_id, day)
);
create index item_views_day_idx on public.item_views (day);

-- today's visitors, and the day's secret that scrambles them
create table public.item_visitors (
  item_id uuid not null references public.items (id) on delete cascade,
  day date not null,
  who bytea not null, -- the person
  place bytea not null, -- their connection, to cap how often one can count
  primary key (item_id, day, who)
);
create table public.view_secrets (
  day date primary key,
  secret uuid not null default gen_random_uuid()
);

alter table public.item_views enable row level security;
alter table public.item_visitors enable row level security;
alter table public.view_secrets enable row level security;
revoke all on public.item_views, public.item_visitors, public.view_secrets from anon, authenticated;
create policy "item views: admins read" on public.item_views
  for select to authenticated
  using (public.is_admin());
grant select on public.item_views to authenticated;

create function public.count_item_view(p_item uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_headers jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  v_ip text := coalesce(v_headers ->> 'cf-connecting-ip', trim(split_part(v_headers ->> 'x-forwarded-for', ',', 1)), '');
  v_agent text := coalesce(v_headers ->> 'user-agent', '');
  v_day date := (now() at time zone 'utc')::date;
  v_secret text;
  v_who bytea;
  v_place bytea;
begin
  if public.is_admin() or v_ip = '' or v_agent = ''
    or v_agent ~* '(bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|python|curl|wget)'
    or not exists (select 1 from public.items where id = p_item and state = 'published') then
    return;
  end if;

  insert into public.view_secrets (day) values (v_day) on conflict do nothing;
  select secret::text into v_secret from public.view_secrets where day = v_day;
  v_who := sha256(convert_to(v_secret || coalesce(auth.uid()::text, v_ip || v_agent), 'UTF8'));
  v_place := sha256(convert_to(v_secret || v_ip, 'UTF8'));

  -- a family or an office is fine; one connection pretending to be a crowd isn't
  if (select count(*) from public.item_visitors where item_id = p_item and day = v_day and place = v_place) >= 20 then
    return;
  end if;

  insert into public.item_visitors (item_id, day, who, place) values (p_item, v_day, v_who, v_place)
  on conflict do nothing;
  if found then
    insert into public.item_views as v (item_id, day, views) values (p_item, v_day, 1)
    on conflict (item_id, day) do update set views = v.views + 1;
  end if;
end;
$$;

-- ------------------------------------------------------------------
-- the weekly count, now with views
-- ------------------------------------------------------------------
drop function public.heat_activity();
drop function public.heat_counts();

create function public.heat_counts()
returns table (item_id uuid, requests integer, saves integer, views integer)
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
  v as (
    -- the last 7 full days, so Monday's chart is Monday to Sunday,
    -- plus today so far
    select iv.item_id as item, sum(iv.views)::integer as n
    from public.item_views iv
    where iv.day >= (now() at time zone 'utc')::date - 7
    group by iv.item_id
  )
  select i.id, coalesce(r.n, 0), coalesce(w.n, 0), coalesce(v.n, 0)
  from public.items i
  left join r on r.item = i.id::text
  left join w on w.item = i.id::text
  left join v on v.item = i.id
  where r.n > 0 or w.n > 0 or v.n > 0;
$$;

create function public.heat_activity()
returns table (item_id uuid, requests integer, saves integer, views integer)
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.heat_counts() where public.is_admin();
$$;

create or replace function public.make_heat_chart()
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
  select v_week, c.item_id, c.requests * 5 + c.saves * 2 + c.views, c.requests
  from public.heat_counts() c;
  perform public.rank_heat();
end;
$$;

-- one item's weeks for admins, newest first: views and its place on the chart
create function public.item_view_weeks(p_item uuid)
returns table (week date, views integer, rank smallint)
language sql
stable
security definer
set search_path = ''
as $$
  select w.week, w.views, h.rank
  from (
    select date_trunc('week', iv.day)::date as week, sum(iv.views)::integer as views
    from public.item_views iv
    where iv.item_id = p_item
    group by 1
  ) w
  -- a week's views decide the chart that comes out the Monday after
  left join public.heat_chart h on h.item_id = p_item and h.week = w.week + 7
  where public.is_admin()
  order by w.week desc
  limit 26;
$$;

-- views replace these; they only held a week of marks
drop function public.count_item_search(uuid);
drop table public.heat_searches;

revoke execute on function
  public.count_item_view(uuid), public.heat_counts(), public.heat_activity(), public.item_view_weeks(uuid)
from public, anon, authenticated;
grant execute on function public.count_item_view(uuid) to anon, authenticated;
grant execute on function public.heat_activity(), public.item_view_weeks(uuid) to authenticated;

-- every night: forget yesterday's visitors and its secret
create function public.forget_visitors()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.item_visitors where day < (now() at time zone 'utc')::date;
  delete from public.view_secrets where day < (now() at time zone 'utc')::date;
$$;
revoke execute on function public.forget_visitors() from public, anon, authenticated;
select cron.schedule('forget-visitors', '10 0 * * *', 'select public.forget_visitors()');
