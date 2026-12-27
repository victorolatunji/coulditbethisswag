-- A request stays in the shopper's list after they withdraw their quote, until
-- they tap the x (HEIS, 26 Dec 2026). They can quote on it again: the same
-- quote goes back to the client with the new prices.

-- a withdrawn quote can be sent again while the request is open to them
CREATE OR REPLACE FUNCTION public.guard_quote()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $$
begin
  if public.is_trusted() then
    return new;
  end if;
  if old.status::text = 'expired' then
    if new.status::text <> 'pending' then
      raise exception 'Renew the quote to send it again';
    end if;
    if not exists (
      select 1 from public.requests r
      where r.id = old.request_id and r.status in ('open', 'quoted')
    ) then
      raise exception 'This request is no longer open';
    end if;
  elsif old.status::text = 'withdrawn' and new.status::text = 'pending' then
    if not exists (
      select 1 from public.requests r
      where r.id = old.request_id and r.status in ('open', 'quoted') and r.turned_down_at is null
        and (r.shopper_id is null or r.shopper_id = old.shopper_id)
    ) then
      raise exception 'This request is no longer open';
    end if;
  elsif old.status <> 'pending' then
    raise exception 'This quote can no longer be changed';
  elsif new.status::text not in ('pending', 'withdrawn') then
    raise exception 'Not allowed';
  end if;
  if new.request_id is distinct from old.request_id or new.shopper_id is distinct from old.shopper_id then
    raise exception 'Not allowed';
  end if;
  return new;
end;
$$;

-- with a fresh 48 hours
CREATE OR REPLACE FUNCTION public.set_quote_expiry()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $$
begin
  if tg_op = 'INSERT' then
    new.expires_at := now() + interval '48 hours';
  elsif new.status::text = 'pending' and (
      old.status::text in ('expired', 'withdrawn')
      or new.item_price is distinct from old.item_price
      or new.shopper_fee is distinct from old.shopper_fee
      or new.shipping is distinct from old.shipping
      or new.currency is distinct from old.currency
    ) then
    new.expires_at := now() + interval '48 hours';
  elsif not public.is_trusted() then
    new.expires_at := old.expires_at;
  end if;
  return new;
end;
$$;

-- the client hears about it like any new quote
create trigger quotes_push_again after update on public.quotes
  for each row when (old.status = 'withdrawn' and new.status = 'pending') execute function public.push_on_quote();

-- the x works once their quote is withdrawn: on an open request...
drop policy "cleared requests: clear" on public.cleared_requests;
create policy "cleared requests: clear" on public.cleared_requests
  for insert to authenticated
  with check (
    shopper_id = (select auth.uid())
    and exists (select 1 from public.requests r
      where r.id = request_id and r.shopper_id is null and r.status in ('open', 'quoted') and r.client_id <> (select auth.uid()))
    and not exists (select 1 from public.quotes q
      where q.request_id = cleared_requests.request_id and q.shopper_id = (select auth.uid()) and q.status <> 'withdrawn')
  );
-- ...and on one sent only to them
CREATE OR REPLACE FUNCTION public.turn_down_request(p_request uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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
  if exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me and q.status <> 'withdrawn') then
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

-- telling our team about one clears it from the list then too
CREATE OR REPLACE FUNCTION public.flag_request(p_request uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_me uuid := auth.uid();
  r public.requests;
begin
  select * into r from public.requests where id = p_request;
  if not found or v_me is null or r.client_id = v_me or not public.is_vetted_shopper()
    or (r.shopper_id is not null and r.shopper_id <> v_me) then
    raise exception 'Not allowed';
  end if;
  if r.status not in ('open', 'quoted') then
    raise exception 'This request is already closed.';
  end if;
  insert into public.request_flags (request_id, shopper_id, note)
  values (r.id, v_me, nullif(left(btrim(coalesce(p_note, '')), 300), ''))
  on conflict (request_id, shopper_id) do nothing;
  if not found then
    return; -- already told us
  end if;
  if r.shopper_id is null and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me and q.status <> 'withdrawn') then
    insert into public.cleared_requests (shopper_id, request_id) values (v_me, r.id) on conflict do nothing;
  end if;
  perform public.push_team('A shopper flagged a request', left(r.title, 80), '/admin/reviews', 'check-' || r.id);
end;
$$;

-- the red numbers match the list
CREATE OR REPLACE FUNCTION public.badge_counts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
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
    + (select count(*) from public.requests r where r.client_id = v_me
        and (r.status = 'declined' or (r.status in ('open', 'quoted') and (r.asked_at is not null or r.turned_down_at is not null))))
    + public.unread_deals(v_me, false),
    'team', public.unread_team(v_me, 'client')
  );

  -- shopper side: deals still running stay on the Deals menu until they end
  if exists (select 1 from public.shoppers s where s.id = v_me) then
    v_out := v_out || jsonb_build_object(
      'live', (select count(*) from public.deals d where d.shopper_id = v_me and d.status = 'active'),
      'deals', public.unread_deals(v_me, true) + public.receipts_wanted(v_me),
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
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me and q.status <> 'withdrawn')),
      -- requests sent to me personally that I haven't quoted yet
      'for_me',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.shopper_id = v_me
          and r.turned_down_at is null
          and r.client_id <> v_me
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me and q.status <> 'withdrawn'))
    );
  end if;

  if public.is_admin() then
    v_out := v_out || public.team_counts();
    v_out := v_out || jsonb_build_object('reports', (v_out ->> 'reports')::bigint + (select count(*) from public.deals where frozen_at is not null));
  end if;
  return v_out;
end;
$$;

CREATE OR REPLACE FUNCTION public.push_badge(p_user uuid, p_side text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select case when p_side = 'own' then
    (select coalesce(sum(value::bigint), 0) from jsonb_each_text(public.team_counts()))
  else public.unread_deals(p_user, p_side = 'shopper') + public.unread_team(p_user, p_side) + case when p_side = 'shopper' then
    (select count(*) from public.requests r
      where r.status in ('open', 'quoted') and r.shopper_id = p_user and r.client_id <> p_user
        and r.turned_down_at is null
        and exists (select 1 from public.shoppers s where s.id = p_user and not s.suspended and not s.quoting_paused)
        and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = p_user and q.status <> 'withdrawn'))
    + public.receipts_wanted(p_user)
  else
    (select count(*) from public.quotes q join public.requests r on r.id = q.request_id
      where r.client_id = p_user and r.status in ('open', 'quoted') and q.status = 'pending')
    + (select count(*) from public.requests r where r.client_id = p_user
        and (r.status = 'declined' or (r.status in ('open', 'quoted') and (r.asked_at is not null or r.turned_down_at is not null))))
  end end::integer;
$$;
