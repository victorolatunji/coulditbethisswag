-- A request sent to one shopper only: they can say they can't do it. The
-- client is told, and opens it to all shoppers or cancels. It never opens
-- to everyone by itself.
alter table public.requests
  add column turned_down_at timestamptz, -- the shopper it was sent to can't do it
  add column opened_at timestamptz; -- then opened to all shoppers

create function public.turn_down_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  r public.requests;
begin
  select * into r from public.requests where id = p_request for update;
  if not found or v_me is null or r.shopper_id is distinct from v_me or r.client_id = v_me or not public.is_vetted_shopper() then
    raise exception 'Not allowed';
  end if;
  if r.turned_down_at is not null then
    return; -- already did
  end if;
  if r.status not in ('open', 'quoted') then
    raise exception 'This request is already closed.';
  end if;
  if exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me) then
    raise exception 'You sent a quote on this one. Withdraw it instead.';
  end if;
  update public.requests set turned_down_at = now() where id = r.id;
  -- stays off their list if it's opened to everyone
  insert into public.cleared_requests (shopper_id, request_id) values (v_me, r.id) on conflict do nothing;
  begin
    perform public.queue_push(r.client_id, 'client', 'This shopper can''t take your request',
      left(r.title, 80) || ' · Open it to all shoppers, or cancel it', '/orders', 'request-' || r.id, r.id, 'quotes');
  exception when others then
    raise warning 'push: %', sqlerrm; -- the red number still shows it
  end;
end;
$$;

-- the client's choice
create function public.open_request_to_all(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.requests
  set shopper_id = null, turned_down_at = null, opened_at = now(), kept_at = now(), asked_at = null
  where id = p_request and client_id = (select auth.uid()) and status in ('open', 'quoted') and turned_down_at is not null;
  if not found then
    raise exception 'This request can''t be opened.';
  end if;
  begin
    perform public.push_open_requests();
  exception when others then
    raise warning 'push: %', sqlerrm;
  end;
end;
$$;

revoke execute on function public.turn_down_request(uuid), public.open_request_to_all(uuid) from public, anon, authenticated;
grant execute on function public.turn_down_request(uuid), public.open_request_to_all(uuid) to authenticated;

-- Same as before, except a turned down request counts for the client until
-- they choose, and not for the shopper.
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
    + (select count(*) from public.requests r where r.client_id = v_me and r.status in ('open', 'quoted') and (r.asked_at is not null or r.turned_down_at is not null))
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
          and r.turned_down_at is null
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

create or replace function public.push_badge(p_user uuid, p_side text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_side = 'own' then
    (select coalesce(sum(value::bigint), 0) from jsonb_each_text(public.team_counts()))
  else public.unread_deals(p_user, p_side = 'shopper') + public.unread_team(p_user, p_side) + case when p_side = 'shopper' then
    (select count(*) from public.requests r
      where r.status in ('open', 'quoted') and r.shopper_id = p_user and r.client_id <> p_user
        and r.turned_down_at is null
        and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = p_user))
    + public.receipts_wanted(p_user)
  else
    (select count(*) from public.quotes q join public.requests r on r.id = q.request_id
      where r.client_id = p_user and r.status in ('open', 'quoted') and q.status = 'pending')
    + (select count(*) from public.requests r where r.client_id = p_user and r.status in ('open', 'quoted') and (r.asked_at is not null or r.turned_down_at is not null))
  end end::integer;
$$;

-- Same as before, and a request opened to everyone later is new then.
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
      and (case when r.opened_at <= now() then r.opened_at else r.created_at end) > greatest(v_shopper.sent_at, now() - interval '12 hours')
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
