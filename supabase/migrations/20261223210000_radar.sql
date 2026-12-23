-- On the radar by real activity (HEIS, 23 Dec 2026): the items that lead
-- the row on Home, best first. The app gives every other item a turn.
-- - Same points as the Heat Chart: request 5, save 2, view 1. Admins don't count.
-- - An item needs 10 points from the last 14 days before it leads, so one
--   or two visitors can't move Home.
-- - Points lose half their weight every 7 days, so quiet items slide back.
-- Only the order comes out, never the numbers.
create function public.radar_now()
returns table (item_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with people as (select id from public.profiles where role <> 'admin'),
  marks as (
    -- one request per person and item, their latest
    select r.product_id as item, 5 as points, max(r.created_at) as at
    from public.requests r
    where r.created_at > now() - interval '14 days' and r.status <> 'cancelled'
      and r.product_id is not null and r.client_id in (select id from people)
    group by r.product_id, r.client_id
    union all
    select w.item_id::text, 2, w.created_at
    from public.wishlist w
    where w.created_at > now() - interval '14 days' and w.user_id in (select id from people)
    union all
    select v.item_id::text, v.views, v.day::timestamp at time zone 'utc'
    from public.item_views v
    where v.day > (now() at time zone 'utc')::date - 14
  )
  select i.id
  from marks m
  join public.items i on i.id::text = m.item
  where i.state = 'published' and not i.heat_hidden
  group by i.id
  having sum(m.points) >= 10
  order by sum(m.points * power(0.5, extract(epoch from now() - m.at)::float8 / (7 * 86400))) desc, i.id
  limit 20;
$$;

revoke execute on function public.radar_now() from public, anon, authenticated;
grant execute on function public.radar_now() to anon, authenticated;
