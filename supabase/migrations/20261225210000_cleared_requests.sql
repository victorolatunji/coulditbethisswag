-- Shoppers can clear open requests they aren't interested in (HEIS, 25 Dec
-- 2026). Only that shopper stops seeing it: the client and other shoppers
-- see no change. Not for requests sent to one shopper only.
create table public.cleared_requests (
  shopper_id uuid not null default auth.uid() references public.shoppers (id) on delete cascade,
  request_id uuid not null references public.requests (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (shopper_id, request_id)
);
create index cleared_requests_request_idx on public.cleared_requests (request_id);

alter table public.cleared_requests enable row level security;
revoke all on public.cleared_requests from public, anon, authenticated;
grant select on public.cleared_requests to authenticated;
grant insert (request_id) on public.cleared_requests to authenticated;

-- Own rows only, admins too: the shopper's list leaves out every row it can
-- read here.
create policy "cleared requests: own" on public.cleared_requests
  for select to authenticated using (shopper_id = (select auth.uid()));
-- an open request to any shopper, that they can see and haven't quoted on
create policy "cleared requests: clear" on public.cleared_requests
  for insert to authenticated
  with check (
    shopper_id = (select auth.uid())
    and exists (
      select 1 from public.requests r
      where r.id = cleared_requests.request_id
        and r.shopper_id is null
        and r.status in ('open', 'quoted')
        and r.client_id <> (select auth.uid())
    )
    and not exists (
      select 1 from public.quotes q
      where q.request_id = cleared_requests.request_id and q.shopper_id = (select auth.uid())
    )
  );

-- The menu's numbers: same as in the team chat migration, without the
-- cleared ones.
create or replace function public.badge_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_out jsonb := '{}'::jsonb;
begin
  if v_me is null then
    return v_out;
  end if;

  -- client side
  v_out := v_out || jsonb_build_object(
    'orders',
    (select count(*) from public.quotes q join public.requests r on r.id = q.request_id
      where r.client_id = v_me and r.status in ('open', 'quoted') and q.status = 'pending')
    + (select count(*) from public.requests r where r.client_id = v_me and r.status in ('open', 'quoted') and r.asked_at is not null)
    + public.unread_deals(v_me, false),
    'team', public.unread_team(v_me, 'client')
  );

  -- shopper side: deals still running stay on the Deals menu until they end
  if exists (select 1 from public.shoppers s where s.id = v_me) then
    v_out := v_out || jsonb_build_object(
      'live', (select count(*) from public.deals d where d.shopper_id = v_me and d.status = 'active'),
      'team_shop', public.unread_team(v_me, 'shopper')
    );
  end if;

  if exists (select 1 from public.shoppers s where s.id = v_me and not s.suspended and not s.quoting_paused) then
    v_out := v_out || jsonb_build_object(
      'requests',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.client_id <> v_me
          and (r.shopper_id is null or r.shopper_id = v_me)
          and not exists (select 1 from public.cleared_requests c where c.request_id = r.id and c.shopper_id = v_me)
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me)),
      'deals', public.unread_deals(v_me, true) + public.receipts_wanted(v_me),
      -- requests sent to me personally that I haven't quoted yet
      'for_me',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.shopper_id = v_me
          and r.client_id <> v_me
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me))
    );
  end if;

  if public.is_admin() then
    v_out := v_out || public.team_counts();
  end if;
  return v_out;
end;
$$;

-- New request alerts: same as before, without the cleared ones.
create or replace function public.push_open_requests()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wait interval;
  v_shopper record;
  v_count integer;
  v_title text;
  v_request uuid;
begin
  select wait into v_wait from public.alert_times where name = 'requests' and is_on;
  if v_wait is null then
    return;
  end if;
  for v_shopper in
    select s.id, l.sent_at from public.shoppers s
    left join public.push_log l on l.user_id = s.id and l.key = 'requests'
    where not s.suspended and not s.quoting_paused
      and (l.sent_at is null or l.sent_at <= now() - v_wait)
      and public.wants_push(s.id, 'shopper', 'requests')
  loop
    select count(*), (array_agg(r.title order by r.created_at desc))[1], (array_agg(r.id order by r.created_at desc))[1]
    into v_count, v_title, v_request
    from public.requests r
    where r.status in ('open', 'quoted') and r.shopper_id is null and r.client_id <> v_shopper.id
      and r.created_at > greatest(v_shopper.sent_at, now() - interval '12 hours')
      and not exists (select 1 from public.cleared_requests c where c.request_id = r.id and c.shopper_id = v_shopper.id)
      and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_shopper.id);
    continue when v_count = 0;
    insert into public.push_log (user_id, key) values (v_shopper.id, 'requests')
    on conflict (user_id, key) do update set sent_at = now();
    perform public.queue_push(v_shopper.id, 'shopper',
      case when v_count = 1 then 'New request' else v_count || ' new requests' end,
      left(v_title, 80) || case when v_count = 1 then ' · Send a quote' else ' and ' || (v_count - 1) || ' more' end,
      '/shopper/requests', 'new-requests', case when v_count = 1 then v_request end, 'requests');
  end loop;
end;
$$;
