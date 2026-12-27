-- Number 5: a new price before buying, luxury timings, and shops we can't pay.
--
-- New price: the price went up before the shopper bought it. They ask once,
-- with proof for our team. The client pays only the difference, or the deal is
-- cancelled with everything back and no mark for the shopper.
-- Luxury (deals.luxury, set when the quote was accepted): finishes by itself 7
-- days after delivery, wants an update from the shopper every week, never
-- cancels by itself, and our team answers cancel requests.
-- We pay: a shop that can't take our payment goes back to the shopper, who
-- finds another one, buys it themselves, or ends the deal without a mark.

create table public.price_asks (
  deal_id uuid primary key references public.deals (id) on delete cascade,
  old_price numeric(12,2) not null,
  price numeric(12,2) not null check (price > old_price),
  why text not null check (char_length(why) between 5 and 300),
  status text not null default 'asked' check (status in ('asked', 'accepted', 'declined', 'withdrawn', 'expired')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table public.price_asks enable row level security;
revoke all on public.price_asks from public, anon, authenticated;
grant select on public.price_asks to authenticated, service_role;
create policy "price asks: both sides and admin read" on public.price_asks for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.deals d where d.id = deal_id and (select auth.uid()) in (d.client_id, d.shopper_id)));

-- the proof is for our team only, so it isn't on the row the client can read
create table public.price_proofs (
  deal_id uuid primary key references public.price_asks (deal_id) on delete cascade,
  path text not null
);
alter table public.price_proofs enable row level security;
revoke all on public.price_proofs from public, anon, authenticated;
grant select on public.price_proofs to authenticated, service_role;
create policy "price proofs: admin read" on public.price_proofs for select to authenticated using (public.is_admin());

-- the difference is a payment of its own, next to the deal's main one. It has
-- no deal_id: that's how the main payment is found.
alter table public.payments add column extra_of uuid references public.payments (id) on delete cascade;
create index payments_extra_idx on public.payments (extra_of) where extra_of is not null;

alter table public.deal_buyers
  add column refused_at timestamptz, -- we can't pay this shop
  add column refused text check (char_length(refused) <= 300);

create function public.price_waiting(p_deal uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.price_asks where deal_id = p_deal and status = 'asked');
$$;

-- what the client pays on top for the new price: our fees on the whole new
-- price, minus what they already paid
create function public.price_extra(p_deal uuid)
returns table (main uuid, item numeric, service numeric, abroad numeric, total numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, x.item, x.service, x.abroad, x.item + x.service + x.abroad
  from public.price_asks a
  join public.payments p on p.deal_id = a.deal_id and p.status = 'paid'
  cross join public.payment_settings s
  cross join lateral (select a.price - p.item_price as item,
    greatest(round(greatest(a.price * s.service_share, s.service_min), 2) - p.service_fee, 0) as service,
    case when p.international_fee > 0
      then greatest(round(greatest(a.price * s.international_share, s.international_min), 2) - p.international_fee, 0) else 0 end as abroad) x
  where a.deal_id = p_deal and a.status = 'asked';
$$;
create function public.my_price_extra(p_deal uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('item', x.item, 'service', x.service, 'abroad', x.abroad, 'total', x.total)
  from public.price_extra(p_deal) x
  where exists (select 1 from public.deals d where d.id = p_deal and d.client_id = (select auth.uid()));
$$;

-- the shopper asks, before anything is bought
create function public.ask_price(p_deal uuid, p_price numeric, p_why text, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
  a public.price_asks;
  v_old numeric;
  v_why text := left(btrim(public.hide_contacts(coalesce(p_why, ''))), 300);
begin
  select * into d from public.deals where id = p_deal for update;
  if d.id is null or d.shopper_id is distinct from (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if d.status <> 'active' or d.stage <> 'sourcing' or d.pay_state is distinct from 'paid' or d.payout_hold
    or d.cancel_requested_at is not null or (d.escalated_at is not null and d.escalation_done_at is null) then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  if exists (select 1 from public.deal_receipts where deal_id = p_deal)
    or exists (select 1 from public.deal_buyers where deal_id = p_deal and paid_at is not null) then
    raise exception 'It''s already bought. A new price is only for before that.';
  end if;
  select * into a from public.price_asks where deal_id = p_deal for update;
  if a.status = 'asked' then
    raise exception 'You already asked. Waiting for the client.';
  elsif a.deal_id is not null and a.status <> 'withdrawn' then
    raise exception 'You can ask for a new price once per deal.';
  end if;
  select item_price into v_old from public.quotes where id = d.quote_id;
  if p_price is null or p_price <= v_old then
    raise exception 'You quoted %. The new price has to be higher.', public.cad(v_old);
  end if;
  if p_price >= 1000000 then
    raise exception 'Check the price.';
  end if;
  if char_length(v_why) < 5 then
    raise exception 'Say what changed.';
  end if;
  if public.photo_deal(p_path) is distinct from p_deal or not exists (
    select 1 from storage.objects where bucket_id = 'receipts' and name = p_path) then
    raise exception 'The photo didn''t upload. Try again.';
  end if;
  delete from public.price_asks where deal_id = p_deal;
  insert into public.price_asks (deal_id, old_price, price, why) values (p_deal, v_old, round(p_price, 2), v_why);
  insert into public.price_proofs (deal_id, path) values (p_deal, p_path);
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'New price asked: ' || public.cad(p_price) || ' instead of ' || public.cad(v_old) || ' for the item. The deal waits for the client.');
  perform public.queue_deal_email(p_deal, 'client', 'price_ask', p_deal || ':' || extract(epoch from now())::bigint,
    jsonb_build_object('old', public.cad(v_old), 'new', public.cad(p_price), 'why', v_why, 'luxury', d.luxury));
end;
$$;

create function public.withdraw_price(p_deal uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.deals where id = p_deal and shopper_id = (select auth.uid()) and status = 'active' for update;
  if not found then
    raise exception 'Not allowed';
  end if;
  update public.price_asks set status = 'withdrawn', decided_at = now() where deal_id = p_deal and status = 'asked';
  if not found then
    raise exception 'The client already answered. Refresh the page.';
  end if;
  update public.deals set moved_at = now() where id = p_deal; -- the wait wasn't the shopper's
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'New price taken back. The first price stays.');
end;
$$;

-- no, or no answer: everything back, no mark for the shopper
create function public.end_price_ask(p_deal uuid, p_by uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.price_asks set status = case when p_by is null then 'expired' else 'declined' end, decided_at = now()
    where deal_id = p_deal and status = 'asked';
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'Deal cancelled: ' || case when p_by is null then 'no answer to the new price' else 'the client said no to the new price' end
    || '. Full refund to the client.');
  update public.deals set status = 'cancelled', end_reason = 'price_changed', ended_by = p_by, closed_at = now() where id = p_deal;
end;
$$;
create function public.decline_price(p_deal uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.deals where id = p_deal and client_id = (select auth.uid()) and status = 'active' for update;
  if not found then
    raise exception 'Not allowed';
  end if;
  if not public.price_waiting(p_deal) then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  perform public.end_price_ask(p_deal, (select auth.uid()));
end;
$$;

-- yes: the client goes to the pay page for the difference
create function public.start_extra(p_deal uuid, p_total numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
  x record;
  v_pay public.payments;
begin
  select * into d from public.deals where id = p_deal for update;
  if d.id is null or d.client_id is distinct from (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  select * into x from public.price_extra(p_deal);
  if d.status <> 'active' or x.main is null then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  if p_total is null or abs(x.total - p_total) > 0.005 then
    raise exception 'The price just changed. Refresh the page and check it again.';
  end if;
  select * into v_pay from public.payments where extra_of = x.main and status = 'started' and item_price = x.item
    and total = x.total and created_at > now() - interval '20 minutes' order by created_at desc limit 1;
  if not found then
    insert into public.payments (quote_id, client_id, shopper_id, item_price, shopper_fee, shipping, service_fee, international_fee, luxury, extra_of)
    values (d.quote_id, d.client_id, d.shopper_id, x.item, 0, 0, x.service, x.abroad, d.luxury, x.main)
    returning * into v_pay;
  end if;
  return to_jsonb(v_pay) || jsonb_build_object('title', d.title, 'ship_to', (select ship_to from public.requests where id = d.request_id), 'deal', d.id);
end;
$$;

-- the difference is paid: the new price counts everywhere from now on
create function public.extra_done(p_payment uuid, p_session text, p_intent text, p_cents bigint, p_test boolean, p_charge text, p_fee numeric, p_ready_at timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
  m public.payments;
  d public.deals;
  a public.price_asks;
  v_ok boolean := false;
begin
  select y.* into m from public.payments y join public.payments x on x.extra_of = y.id where x.id = p_payment;
  select * into d from public.deals where id = m.deal_id for update; -- the deal first, as everywhere
  select * into p from public.payments where id = p_payment for update;
  if p.status <> 'started' then
    return case when p.problem is null then d.id end; -- told twice
  end if;
  update public.payments set status = 'paid', session_id = p_session, intent_id = p_intent, test = p_test, ready_at = p_ready_at
    where id = p_payment returning * into p;
  perform public.log_charge(p, p_charge, p_fee);
  begin
    if p_cents is distinct from round(p.total * 100)::bigint then
      raise exception 'The amount at Stripe is different';
    end if;
    select * into a from public.price_asks where deal_id = d.id for update;
    if d.status is distinct from 'active' or a.status is distinct from 'asked' or a.price <> m.item_price + p.item_price then
      raise exception 'The deal changed while paying';
    end if;
    update public.price_asks set status = 'accepted', decided_at = now() where deal_id = d.id;
    update public.quotes set item_price = a.price where id = d.quote_id;
    update public.deals set moved_at = now() where id = d.id;
    insert into public.messages (deal_id, sender_id, kind, body)
    values (d.id, null, 'system', 'New price accepted and paid: ' || public.cad(a.price) || ' for the item. The deal carries on.');
    v_ok := true;
  exception when others then
    update public.payments set todo = 'refund', problem = left(sqlerrm, 200) where id = p_payment; -- goes straight back
  end;
  if v_ok then
    perform public.queue_deal_email(d.id, 'client', 'charged', p.id::text,
      jsonb_build_object('total', p.total::text, 'extra', true, 'test', coalesce(p.test, true),
        'abroad', coalesce((select r.ship_to ~ ', [A-Z]{2}$' and r.ship_to !~ ', CA$' from public.requests r where r.id = d.request_id), false)));
    return d.id;
  end if;
  return null;
end;
$$;

-- nothing else happens to the deal while the client decides
create function public.wait_for_price()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.price_waiting(case tg_table_name when 'deals' then (to_jsonb(new) ->> 'id')::uuid else (to_jsonb(new) ->> 'deal_id')::uuid end) then
    raise exception 'Waiting for the client to answer the new price.';
  end if;
  return new;
end;
$$;
create trigger deals_wait_for_price before update of stage on public.deals
  for each row when (new.stage is distinct from old.stage) execute function public.wait_for_price();
create trigger deals_cancel_wait_for_price before update of cancel_requested_at on public.deals
  for each row when (new.cancel_requested_at is not null and old.cancel_requested_at is null) execute function public.wait_for_price();
create trigger buyers_wait_for_price before update of paid_at, asked_at, buyer on public.deal_buyers
  for each row execute function public.wait_for_price();
create trigger receipts_wait_for_price before insert on public.deal_receipts
  for each row execute function public.wait_for_price();

-- the deal ended another way: the question is closed too
create function public.close_price_ask()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.price_asks set status = 'withdrawn', decided_at = now() where deal_id = new.id and status = 'asked';
  return null;
end;
$$;
create trigger deals_close_price_ask after update of status on public.deals
  for each row when (old.status = 'active' and new.status <> 'active') execute function public.close_price_ask();

-- our team can't pay this shop (it only takes payment in person, say)
create function public.cant_pay(p_deal uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
  v_note text := coalesce(nullif(left(btrim(coalesce(p_note, '')), 300), ''), 'This shop only takes payment in person.');
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  select * into d from public.deals where id = p_deal for update;
  if d.status is distinct from 'active' or d.stage <> 'sourcing' then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  update public.deal_buyers set refused_at = now(), refused = v_note, asked_at = null
    where deal_id = p_deal and buyer = 'company' and paid_at is null and asked_at is not null;
  if not found then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  perform public.queue_push(d.shopper_id, 'shopper', 'We can''t pay this shop', left(d.title, 80) || ' · Find another shop, or see your options',
    '/shopper/chats/' || d.id, 'buy-' || d.id, d.request_id, 'deals');
end;
$$;

-- the last sign of life on a deal from its shopper
create function public.last_update(d public.deals)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(d.moved_at, d.start_from, (select max(m.created_at) from public.messages m where m.deal_id = d.id and m.kind = 'user' and m.sender_id = d.shopper_id));
$$;

-- a new price nobody answered, weekly luxury updates, and money held for long
create function public.price_and_luxury_nudges()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  x record;
begin
  for x in
    select d.id, d.title, d.client_id, d.request_id, d.luxury, a.created_at, a.price from public.price_asks a join public.deals d on d.id = a.deal_id
    where a.status = 'asked' and d.status = 'active' and a.created_at < now() - interval '1 day' for update of d skip locked
  loop
    if x.created_at < now() - interval '3 days' and not x.luxury then
      -- not in the middle of paying for it
      if not exists (select 1 from public.payments p join public.payments m on m.id = p.extra_of
        where m.deal_id = x.id and p.status = 'started' and p.created_at > now() - interval '40 minutes') then
        perform public.end_price_ask(x.id, null);
        perform public.email_both(x.id, 'price_expired');
      end if;
    elsif x.created_at < now() - interval '3 days' and public.first_time('price3:' || x.id || x.created_at) then
      perform public.push_team('No answer to a new price', left(x.title, 80) || ' · Waiting 3 days', '/admin/deals/' || x.id, 'price-' || x.id);
    elsif coalesce(public.is_daytime(x.client_id), true) and public.first_time('price1:' || x.id || x.created_at) then
      perform public.queue_push(x.client_id, 'client', 'Accept the new price?', left(x.title, 80) || ' · ' || public.cad(x.price) || ' for the item',
        '/chats/' || x.id, 'order-' || x.id, x.request_id, 'quotes');
    end if;
  end loop;

  for x in
    select d.id, d.title, d.shopper_id, d.request_id, public.last_update(d) as seen from public.deals d
    where d.status = 'active' and d.luxury and d.stage in ('sourcing', 'checked')
      and (d.escalated_at is null or d.escalation_done_at is not null)
      and not public.waiting_on_us(d.id) and public.last_update(d) < now() - interval '7 days'
  loop
    if public.first_time('week:' || x.id || x.seen) then
      perform public.queue_push(x.shopper_id, 'shopper', 'Send your weekly update', left(x.title, 80) || ' · A short message is enough',
        '/shopper/chats/' || x.id, 'order-' || x.id, x.request_id, 'deals');
    end if;
    if x.seen < now() - interval '10 days' and public.first_time('week10:' || x.id || x.seen) then
      perform public.push_team('No update for 10 days', left(x.title, 80), '/admin/deals/' || x.id, 'order-' || x.id);
    end if;
  end loop;

  -- Stripe holds money for 90 days at most
  for x in
    select d.id, d.title, l.at < now() - interval '80 days' as late
    from public.deals d join public.payments p on p.deal_id = d.id join public.money_log l on l.payment_id = p.id and l.kind = 'charge'
    where d.status = 'active' and p.status = 'paid' and l.at < now() - interval '60 days'
  loop
    if public.first_time('hold' || case when x.late then 80 else 60 end || ':' || x.id) then
      perform public.push_team(case when x.late then '80' else '60' end || ' days since the client paid', left(x.title, 80) || ' · Stripe''s limit is 90. Finish it or refund it.',
        '/admin/deals/' || x.id, 'hold-' || x.id);
    end if;
  end loop;
end;
$$;
select cron.schedule('price-luxury', '9-59/10 * * * *', 'select public.price_and_luxury_nudges()');

-- ------------------------------------------------------------------
-- Changed functions
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.payment_done(p_payment uuid, p_session text, p_intent text, p_cents bigint, p_test boolean, p_address jsonb, p_charge text DEFAULT NULL::text, p_fee numeric DEFAULT NULL::numeric, p_ready_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_pay public.payments;
  v_quote public.quotes;
  v_request public.requests;
  v_deal uuid;
  v_paid boolean := p_charge is not null;
begin
  select * into v_pay from public.payments where id = p_payment for update;
  if not found then
    raise exception 'No such payment';
  end if;
  if v_pay.status <> 'started' then
    return v_pay.deal_id; -- told twice: the pay page and Stripe's own message
  end if;
  if v_pay.extra_of is not null then
    raise exception 'Use extra_done';
  end if;
  update public.payments
    set status = case when v_paid then 'paid' else 'held' end, session_id = p_session, intent_id = p_intent,
        test = p_test, ready_at = p_ready_at
    where id = p_payment
    returning * into v_pay;

  begin
    if p_cents is distinct from round(v_pay.total * 100)::bigint then
      raise exception 'The amount at Stripe is different';
    end if;
    select * into v_quote from public.quotes where id = v_pay.quote_id for update;
    -- a quote that ran out while they were paying still counts
    if not found or v_quote.status::text not in ('pending', 'expired') or v_quote.expires_at < v_pay.created_at
      or v_quote.currency <> 'CAD' or v_quote.item_price <> v_pay.item_price
      or v_quote.shopper_fee <> v_pay.shopper_fee or v_quote.shipping <> v_pay.shipping then
      raise exception 'The quote changed while paying';
    end if;
    select * into v_request from public.requests where id = v_quote.request_id for update;
    if v_request.status not in ('open', 'quoted') then
      raise exception 'The request closed while paying';
    end if;

    insert into public.deals (request_id, quote_id, client_id, shopper_id, title, pay_state, luxury, start_from)
    values (v_request.id, v_quote.id, v_request.client_id, v_quote.shopper_id, v_request.title,
      v_pay.status, v_pay.luxury, p_ready_at)
    returning id into v_deal;
    update public.quotes set status = 'accepted' where id = v_quote.id;
    update public.quotes set status = 'declined'
      where request_id = v_request.id and id <> v_quote.id and status::text in ('pending', 'expired');
    update public.requests set status = 'accepted' where id = v_request.id;
    if p_address is not null then
      insert into public.deal_addresses (deal_id, address) values (v_deal, p_address);
    end if;
    insert into public.messages (deal_id, sender_id, kind, body)
    values (v_deal, null, 'system', case
      when v_paid then 'Quote accepted and paid. Sourcing opens once the payment is confirmed. This chat is for this deal only.'
      else 'Quote accepted. The card is held and only charged when Sourcing starts. This chat is for this deal only.' end);
    update public.payments set deal_id = v_deal where id = p_payment returning * into v_pay;
  exception when others then
    v_deal := null;
    update public.payments
      set todo = case when v_paid then 'refund' else 'release' end, problem = left(sqlerrm, 200)
      where id = p_payment returning * into v_pay;
  end;

  if v_paid then
    perform public.log_charge(v_pay, p_charge, p_fee);
  end if;
  return v_deal;
end;
$$;

CREATE OR REPLACE FUNCTION public.waiting_to_buy(p_deal uuid)
 RETURNS interval
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select now() - greatest(b.asked_at, p.ready_at, (select max(x.ready_at) from public.payments x where x.extra_of = p.id and x.status = 'paid' and x.problem is null))
  from public.deal_buyers b join public.deals d on d.id = b.deal_id left join public.payments p on p.deal_id = d.id
  where b.deal_id = p_deal and b.buyer = 'company' and b.asked_at is not null and b.paid_at is null and d.status = 'active' and d.stage = 'sourcing';
$$;

CREATE OR REPLACE FUNCTION public.waiting_on_us(p_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select exists (
    select 1 from public.deals d join public.deal_receipts r on r.deal_id = d.id
    where d.id = p_deal and d.reviewing and r.status = 'waiting')
    or public.waiting_to_buy(p_deal) is not null
    or public.price_waiting(p_deal);
$$;

CREATE OR REPLACE FUNCTION public.my_charge(p_deal uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select p.total + coalesce((select sum(x.total) from public.payments x where x.extra_of = p.id and x.status = 'paid' and x.problem is null), 0) from public.payments p
  where p.deal_id = p_deal and p.client_id = (select auth.uid()) and p.status = 'paid';
$$;

CREATE OR REPLACE FUNCTION public.deal_charges(p_deals uuid[])
 RETURNS TABLE(deal_id uuid, total numeric, status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select distinct on (p.deal_id) p.deal_id, p.total + coalesce((select sum(x.total) from public.payments x where x.extra_of = p.id and x.status in ('paid', 'refunded') and x.problem is null), 0), p.status
  from public.payments p
  where public.is_admin() and p.deal_id = any (p_deals)
  order by p.deal_id, p.created_at desc;
$$;

CREATE OR REPLACE FUNCTION public.deal_money(p_deal uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select jsonb_build_object(
    'item', p.item_price + coalesce((select sum(x.item_price) from public.payments x where x.extra_of = p.id and x.status in ('paid', 'refunded') and x.problem is null), 0), 'shipping', p.shipping, 'fee', p.shopper_fee, 'disputed', p.disputed, 'test', p.test, 'status', p.status,
    'bank', exists (select 1 from public.payout_accounts a where a.shopper_id = p.shopper_id and a.test = coalesce(p.test, true) and a.status = 'ready'),
    'moves', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'why', m.why, 'amount', m.amount, 'status', m.status,
      'problem', m.problem, 'at', coalesce(m.sent_at, m.created_at)) order by m.created_at) from public.money_moves m
      where m.payment_id in (select x.id from public.payments x where x.id = p.id or x.extra_of = p.id) and m.status <> 'dropped'), '[]'))
  from public.payments p
  where public.is_admin() and p.deal_id = p_deal and p.status in ('paid', 'refunded')
  order by p.created_at desc limit 1;
$$;

CREATE OR REPLACE FUNCTION public.we_paid(p_deal uuid, p_what text, p_amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  d public.deals;
  b public.deal_buyers;
  p public.payments;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  select * into d from public.deals where id = p_deal for update;
  select * into b from public.deal_buyers where deal_id = p_deal for update;
  select * into p from public.payments where deal_id = p_deal and status = 'paid';
  if b.buyer is distinct from 'company' or p.id is null or d.status not in ('active', 'completed') then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  select q.item_price into p.item_price from public.quotes q where q.id = d.quote_id; -- with a new price, if there was one
  if p_amount is null or p_amount <= 0 then
    raise exception 'Add the amount.';
  end if;
  if p_what = 'item' then
    if b.paid_at is not null then
      raise exception 'Already marked as paid.';
    end if;
    if p_amount > p.item_price then
      raise exception 'The quote is %. Never pay a store more than that.', public.cad(p.item_price);
    end if;
    update public.deal_buyers set paid = p_amount, paid_at = now() where deal_id = p_deal;
    perform public.queue_push(d.shopper_id, 'shopper', 'We paid for it', left(d.title, 80) || ' · Get the piece, then send the receipt',
      '/shopper/chats/' || d.id, 'buy-' || d.id, d.request_id, 'deals');
  elsif p_what = 'label' then
    if b.label is not null then
      raise exception 'Already marked as paid.';
    end if;
    update public.deal_buyers set label = p_amount where deal_id = p_deal;
  else
    raise exception 'Pick one.';
  end if;
  insert into public.money_log (kind, amount, payment_id, deal_id, test, note)
  values ('other', -p_amount, p.id, p_deal, coalesce(p.test, true), case p_what when 'item' then 'Paid the store' else 'Shipping label' end);
end;
$$;

CREATE OR REPLACE FUNCTION public.resolve_report(p_report uuid, p_outcome text, p_amount numeric, p_note text, p_shopper_covers boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_report public.deal_reports;
  v_deal public.deals;
  v_line text;
begin
  if not public.is_trusted() then
    raise exception 'Not allowed';
  end if;
  perform 1 from public.deals d join public.deal_reports r on r.deal_id = d.id where r.id = p_report for update of d; -- the deal first, as everywhere
  select * into v_report from public.deal_reports where id = p_report for update;
  if not found or v_report.status <> 'open' then
    raise exception 'This report has already been decided';
  end if;
  if p_outcome not in ('refunded', 'part_refunded', 'rejected') then
    raise exception 'Choose refunded, part_refunded or rejected';
  end if;
  if p_outcome = 'part_refunded' and (p_amount is null or p_amount <= 0) then
    raise exception 'Enter the part refund amount';
  end if;
  select * into v_deal from public.deals where id = v_report.deal_id for update;

  if p_outcome = 'part_refunded' and p_amount >= (select p.total + coalesce((select sum(x.total) from public.payments x where x.extra_of = p.id and x.status = 'paid' and x.problem is null), 0)
      from public.payments p where p.deal_id = v_deal.id and p.status = 'paid') then
    raise exception 'That''s everything they paid. Pick Full refund.';
  end if;

  update public.deal_reports
    set status = p_outcome, shopper_covers = coalesce(p_shopper_covers, true), refund_amount = case when p_outcome = 'part_refunded' then p_amount end,
        admin_note = nullif(left(trim(p_note), 1000), ''), resolved_at = now()
    where id = p_report;

  if p_outcome = 'refunded' then
    v_line := 'Problem reviewed: full refund to the client.';
    if v_report.kind = 'fake' then
      update public.shoppers set flagged = true where id = v_deal.shopper_id;
    end if;
  elsif p_outcome = 'part_refunded' then
    v_line := 'Problem reviewed: part refund to the client.';
  else
    v_line := 'Problem reviewed: no refund.';
  end if;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (v_deal.id, null, 'system', v_line);

  update public.deals
    set payout_hold = false,
        refund_amount = case when p_outcome = 'part_refunded' then p_amount else refund_amount end,
        status = case
          when p_outcome = 'refunded' then 'refunded'::public.deal_status
          when p_outcome = 'part_refunded' then 'completed'::public.deal_status
          else status
        end,
        end_reason = case when p_outcome = 'rejected' then end_reason else v_report.kind end,
        closed_at = case when p_outcome = 'rejected' then closed_at else coalesce(closed_at, now()) end
    where id = v_deal.id;
end;
$$;

CREATE OR REPLACE FUNCTION public.take_move(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  m public.money_moves;
  p public.payments;
  d public.deals;
  v_of public.money_moves;
  v_account text;
begin
  select y.* into p from public.payments y join public.money_moves x on x.payment_id = y.id where x.id = p_id;
  select * into d from public.deals where id = (select deal_id from public.money_moves where id = p_id) for update; -- the deal first, as everywhere
  select * into p from public.payments where id = p.id for update;
  select * into m from public.money_moves where id = p_id for update;
  if m.id is null or m.status <> 'waiting' or m.next_at > now() or p.disputed is not null then
    return null;
  end if;
  if m.kind = 'payout' then
    select account_id into v_account from public.payout_accounts where shopper_id = d.shopper_id and test = m.test and status = 'ready';
    if v_account is null or d.payout_hold then
      return null; -- no bank details yet, or our team is deciding
    end if;
  elsif m.kind = 'take_back' then
    select * into v_of from public.money_moves where id = m.of;
    if v_of.status <> 'sent' then
      return null;
    end if;
  end if;
  update public.money_moves
    set tries = tries + 1, next_at = now() + least(interval '10 minutes' * power(2, least(tries, 8)), interval '1 day')
    where id = p_id;
  return jsonb_build_object('id', m.id, 'kind', m.kind, 'cents', round(m.amount * 100)::bigint, 'tries', m.tries, 'payment', p.id, 'deal', d.id,
    'title', d.title, 'intent', p.intent_id, 'account', v_account, 'transfer', v_of.stripe_id,
    'charge', (select l.stripe_id from public.money_log l where l.payment_id = p.id and l.kind = 'charge'));
end;
$$;

CREATE OR REPLACE FUNCTION public.refund_seen(p_intent text, p_refund text, p_amount numeric, p_failed boolean, p_move uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  p public.payments;
  m public.money_moves;
begin
  select * into p from public.payments where intent_id = p_intent for update;
  if p.id is null then
    return;
  end if;
  p.deal_id := coalesce(p.deal_id, (select y.deal_id from public.payments y where y.id = p.extra_of and p.problem is null));
  select * into m from public.money_moves where stripe_id = p_refund or id = p_move limit 1;
  if m.id is null then
    if p_failed then
      return;
    end if;
    insert into public.money_moves (payment_id, deal_id, kind, why, amount, test, status, stripe_id, sent_at)
    values (p.id, p.deal_id, 'refund', 'by_hand', p_amount, coalesce(p.test, true), 'sent', p_refund, now());
    insert into public.money_log (kind, amount, payment_id, deal_id, stripe_id, test, note)
    values ('refund', -p_amount, p.id, p.deal_id, p_refund, coalesce(p.test, true), 'Made at Stripe')
    on conflict (kind, stripe_id) do nothing;
  elsif not p_failed then
    perform public.move_result(m.id, p_refund);
  elsif m.status <> 'failed' then
    perform public.move_result(m.id, p_refund);
    update public.money_moves set status = 'failed', problem = 'The client''s bank sent it back' where id = m.id;
    insert into public.money_log (kind, amount, payment_id, deal_id, stripe_id, test, note)
    values ('refund', m.amount, p.id, p.deal_id, p_refund || ':failed', m.test, 'Bounced') on conflict (kind, stripe_id) do nothing;
    perform public.push_team('A refund bounced', public.cad(m.amount) || ' · Send it another way', coalesce('/admin/deals/' || p.deal_id, '/admin/deals'), 'money-' || m.id);
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.dispute_seen(p_charge text, p_dispute text, p_amount numeric, p_state text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  p public.payments;
begin
  select y.* into p from public.payments y join public.money_log l on l.payment_id = y.id
    where l.kind = 'charge' and l.stripe_id = p_charge for update of y;
  if p.id is null then
    raise exception 'No such charge'; -- maybe not written down yet: Stripe tells us again
  end if;
  p.deal_id := coalesce(p.deal_id, (select y.deal_id from public.payments y where y.id = p.extra_of and p.problem is null));
  insert into public.money_log (kind, amount, payment_id, deal_id, stripe_id, test)
  values ('dispute', -p_amount, p.id, p.deal_id, p_dispute, coalesce(p.test, true)) on conflict (kind, stripe_id) do nothing;
  if p_state = 'won' then
    insert into public.money_log (kind, amount, payment_id, deal_id, stripe_id, test, note)
    values ('dispute', p_amount, p.id, p.deal_id, p_dispute || ':won', coalesce(p.test, true), 'Won') on conflict (kind, stripe_id) do nothing;
  end if;
  if p.disputed is not distinct from nullif(p_state, 'won') or (p_state = 'open' and p.disputed = 'lost') then
    return;
  end if;
  -- "open" can arrive after "won"
  if p_state = 'open' and exists (select 1 from public.money_log where kind = 'dispute' and stripe_id = p_dispute || ':won') then
    return;
  end if;
  update public.payments set disputed = nullif(p_state, 'won')
    where id = p.id or (p.problem is null and (id = p.extra_of or (extra_of = p.id and problem is null))); -- both halves wait
  perform public.push_team(case p_state when 'open' then 'A client went to their bank' when 'won' then 'Bank dispute won' else 'Bank dispute lost' end,
    public.cad(p_amount) || case p_state when 'open' then ' · Answer it at Stripe. Payments on this deal are paused.' else '' end,
    coalesce('/admin/deals/' || p.deal_id, '/admin/deals'), 'dispute-' || p.id);
  if p_state = 'won' then
    perform public.plan_money(case when p.problem is null then coalesce(p.extra_of, p.id) else p.id end);
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.plan_money(p_payment uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  p public.payments;
  xp public.payments; -- the difference paid for a new price
  yp public.payments;
  v_total numeric;
  v_price numeric;
  d public.deals;
  b public.deal_buyers;
  s public.payment_settings;
  m public.money_moves;
  rep public.deal_reports;
  v_mine boolean;    -- the shopper buys
  v_item numeric;    -- what the item cost, never above the quote. Empty: not known yet
  v_ship numeric;
  v_out numeric;     -- the shopper should have this in total. Empty: leave it as it is
  v_back numeric;    -- the client should get this back in total
  v_why text := 'end';
  v_back_why text := 'less';
  v_part numeric := 0;
  v_have numeric;
  v_left numeric;
  v_n numeric;
begin
  -- the deal first, then its payment: the same order as everywhere else
  perform 1 from public.deals x join public.payments y on y.deal_id = x.id where y.id = p_payment for update of x;
  select * into p from public.payments where id = p_payment for update;
  if p.id is null or p.status not in ('paid', 'refunded') or p.disputed is not null then
    return;
  end if;
  select * into s from public.payment_settings;
  select * into d from public.deals where id = p.deal_id;

  if d.id is null then
    if p.todo is distinct from 'refund' then
      return;
    end if;
    v_total := p.total;
    v_back := p.total; -- charged, but the quote was gone: no deal
    v_back_why := 'cancelled';
  else
    select * into xp from public.payments where extra_of = p.id and status in ('paid', 'refunded') and problem is null for update;
    v_total := p.total + coalesce(xp.total, 0);
    v_price := p.item_price + coalesce(xp.item_price, 0);
    select * into b from public.deal_buyers where deal_id = d.id;
    select * into rep from public.deal_reports where deal_id = d.id;
    v_mine := b.buyer is distinct from 'company';
    -- nothing counts before our team approved the receipt
    select case when v_mine then r.paid_cad else b.paid end into v_item
      from public.deal_receipts r where r.deal_id = d.id and r.status = 'approved' order by r.decided_at desc limit 1;
    v_ship := case when p.shipping = 0 then 0
      when v_mine then (select x.paid_cad from public.ship_receipts x where x.deal_id = d.id and x.status = 'approved')
      else b.label end;
    -- never above the quote. (least() skips an empty value, so it can't do this alone.)
    v_item := case when v_item > v_price then v_price else v_item end;
    v_ship := case when v_ship > p.shipping then p.shipping else v_ship end;

    if d.status = 'cancelled' then
      v_out := 0;
      v_back := v_total - case when p.keep_fee then coalesce((
        select -sum(l.amount) from public.money_log l where l.payment_id in (p.id, xp.id) and l.kind = 'stripe_fee'), 0) else 0 end;
      v_back_why := 'cancelled';
    elsif d.status = 'refunded' then
      v_out := case when v_mine and not coalesce(rep.shopper_covers, true) then coalesce(v_item, 0) + coalesce(v_ship, 0) else 0 end;
      v_back := v_total;
      v_back_why := 'refunded';
    elsif d.payout_hold then
      return; -- our team is deciding
    elsif d.status = 'active' then
      if v_mine and v_item is not null
        and (d.stage >= 'shipped' or exists (select 1 from public.shoppers x where x.id = d.shopper_id and x.vetted)) then
        v_out := v_item;
        v_why := 'item';
      end if;
    else -- finished
      if rep.status = 'part_refunded' then
        v_part := coalesce(rep.refund_amount, 0);
        v_back_why := 'part';
      end if;
      v_back := v_part;
      if v_item is not null and v_ship is not null then
        v_out := case when v_mine then v_item + v_ship else 0 end
          + round(p.shopper_fee * case when v_mine then s.shopper_share else s.company_share end, 2);
        v_out := greatest(v_out - case when rep.shopper_covers then v_part else 0 end, 0);
        v_back := v_back + v_price - v_item + p.shipping - v_ship;
      elsif v_mine and v_item is not null then
        v_out := v_item; -- the rest waits for the shipping receipt
        v_why := 'item';
      end if;
    end if;
  end if;

  -- the client's side
  if v_back is not null then
    v_back := least(v_back, v_total);
    select coalesce(sum(amount), 0) into v_have from public.money_moves where payment_id in (p.id, xp.id) and kind = 'refund' and status <> 'dropped';
    v_left := v_back - v_have;
    -- from the main payment first, never more than was paid on each
    for yp in select * from public.payments where id in (p.id, xp.id) order by (id = p.id) desc loop
      v_n := least(v_left, yp.total - coalesce((select sum(m2.amount) from public.money_moves m2 where m2.payment_id = yp.id and m2.kind = 'refund' and m2.status <> 'dropped'), 0));
      continue when v_n <= 0;
      update public.money_moves set amount = amount + v_n, why = v_back_why
        where id = (select id from public.money_moves where payment_id = yp.id and kind = 'refund' and status = 'waiting' and tries = 0 limit 1);
      if not found then
        insert into public.money_moves (payment_id, deal_id, kind, why, amount, test)
        values (yp.id, d.id, 'refund', v_back_why, v_n, coalesce(p.test, true));
      end if;
      v_left := v_left - v_n;
    end loop;
    if p.todo = 'refund' then
      update public.payments set todo = null where id = p.id;
    end if;
  end if;

  -- the shopper's side
  if v_out is not null then
    select coalesce(sum(case kind when 'payout' then amount else -amount end), 0) into v_have
      from public.money_moves where payment_id in (p.id, xp.id) and kind in ('payout', 'take_back') and status <> 'dropped';
    -- the fee isn't known yet: it can still cover what's missing
    if v_out < v_have and d.status = 'completed' and (v_item is null or v_ship is null) then
      return;
    end if;
    if v_out > v_have then
      v_left := v_out - v_have;
      -- each payout comes out of one charge, so never more than that charge
      for yp in select * from public.payments where id in (p.id, xp.id) order by (id = p.id) desc loop
      v_n := least(v_left, yp.total - coalesce((select sum(case m2.kind when 'payout' then m2.amount else -m2.amount end) from public.money_moves m2
        where m2.payment_id = yp.id and m2.kind in ('payout', 'take_back') and m2.status <> 'dropped'), 0));
      continue when v_n <= 0;
      update public.money_moves set amount = amount + v_n, why = v_why
        where id = (select id from public.money_moves where payment_id = yp.id and kind = 'payout' and status = 'waiting' and tries = 0 limit 1);
      if not found then
        insert into public.money_moves (payment_id, deal_id, kind, why, amount, test)
        values (yp.id, d.id, 'payout', v_why, v_n, coalesce(p.test, true));
      end if;
      v_left := v_left - v_n;
      end loop;
    elsif v_out < v_have then
      v_left := v_have - v_out;
      -- first what hasn't been sent yet, then back from the newest payout
      for m in select * from public.money_moves where payment_id in (p.id, xp.id) and kind = 'payout' and status in ('waiting', 'sent')
        order by (status = 'waiting' and tries = 0) desc, created_at desc
      loop
        exit when v_left <= 0;
        if m.status = 'waiting' and m.tries = 0 then
          v_n := least(v_left, m.amount);
          if v_n = m.amount then
            update public.money_moves set status = 'dropped' where id = m.id;
          else
            update public.money_moves set amount = amount - v_n where id = m.id;
          end if;
        else
          v_n := least(v_left, m.amount - coalesce((
            select sum(x.amount) from public.money_moves x where x.of = m.id and x.status <> 'dropped'), 0));
          if v_n > 0 then
            insert into public.money_moves (payment_id, deal_id, kind, why, amount, of, test)
            values (m.payment_id, d.id, 'take_back', case when d.status = 'completed' then 'part' else d.status::text end, v_n, m.id, m.test);
          end if;
        end if;
        v_left := v_left - greatest(v_n, 0);
      end loop;
    end if;
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.ask_to_pay(p_deal uuid, p_where text, p_price numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  d public.deals;
  v_where text := btrim(coalesce(p_where, ''));
  v_quoted numeric;
begin
  select * into d from public.deals where id = p_deal for update;
  if d.id is null or d.shopper_id is distinct from (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if d.status <> 'active' or d.stage <> 'sourcing' or not exists (
    select 1 from public.deal_buyers where deal_id = p_deal and buyer = 'company' and paid_at is null) then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  if char_length(v_where) not between 5 and 500 then
    raise exception 'Say where to buy it: a link, or the store and who to call.';
  end if;
  select item_price into v_quoted from public.quotes where id = d.quote_id;
  if p_price is null or p_price <= 0 then
    raise exception 'Add the price.';
  end if;
  if p_price > v_quoted then
    raise exception 'You quoted %. We can''t pay more than that.', public.cad(v_quoted);
  end if;
  update public.deal_buyers set asked_at = coalesce(asked_at, now()), buy_where = v_where, buy_price = p_price, refused_at = null, refused = null where deal_id = p_deal;
  perform public.push_team('Pay the store', left(d.title, 80) || ' · ' || public.cad(p_price), '/admin/deals/' || p_deal, 'buy-' || p_deal);
end;
$$;

CREATE OR REPLACE FUNCTION public.push_on_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_deal public.deals;
  v_by uuid := coalesce(new.sender_id, auth.uid());
  v_chat boolean := new.kind = 'user';
  v_item text;
  v_shopper text;
  v_shopper_face text;
  v_client text;
  v_client_face text;
  v_title text;
  v_body text; -- for the client
  v_tag text;
  v_only text := ''; -- the one side this is for, if it is
begin
  -- the reminder about contact details comes with a message that already alerts
  if not v_chat and new.body like 'Keep chats and payments in the app%' then
    return null;
  end if;
  select * into v_deal from public.deals where id = new.deal_id;
  select left(s.name, 40), s.photo_url into v_shopper, v_shopper_face from public.shoppers s where s.id = v_deal.shopper_id;
  select left(nullif(trim(p.display_name), ''), 40), p.avatar_url into v_client, v_client_face from public.profiles p where p.id = v_deal.client_id;
  v_shopper := coalesce(v_shopper, 'Your shopper');
  v_client := coalesce(v_client, 'Your client');
  v_item := left(v_deal.title, 80);
  v_tag := case when v_chat then 'chat-' else 'order-' end || v_deal.id;
  v_title := case when new.body like 'The deal is now: Checking%' then 'Checking'
                  when new.body like 'The deal is now:%' then initcap(v_deal.stage::text)
                  when new.body like 'Deal finished%' then 'Deal finished'
                  when new.body like 'Deal cancelled%' then 'Deal cancelled'
                  when new.body like 'Tracking updated%' then 'Tracking updated'
                  when new.body like 'Last reminder%' then case when v_deal.stage = 'accepted' then 'Last day to start' else 'Last day to check it' end
                  when not v_chat and new.body like 'New price asked%' then 'New price to answer'
                  when not v_chat and new.body like 'New price accepted%' then 'New price accepted'
                  else 'Deal update' end;
  if not v_chat and (new.body like 'Quote accepted%' or new.body like 'New price accepted%') then
    v_only := 'shopper'; -- the client just did it themselves
  elsif not v_chat and new.body like 'Last reminder%' then
    v_only := case when v_deal.stage = 'accepted' then 'shopper' else 'client' end;
  end if;

  if v_deal.client_id is distinct from v_by and v_only <> 'shopper' then
    v_body := v_item || ' · with ' || v_shopper;
    if not v_chat and new.body like 'The deal is now:%' then
      v_body := v_item || case v_deal.stage::text
        when 'sourcing' then ' · ' || v_shopper || ' is on it. Checking next.'
        when 'checked' then case
          when v_deal.reviewing then ' · Our team is reviewing the item. Shipping next.'
          when new.body like '%Review done%' then ' · Review done. Shipping next.'
          else ' · Checked by ' || v_shopper || '. Shipping next.' end
        when 'shipped' then ' · On its way to you.'
        when 'delivered' then ' · Has it arrived? Tap to confirm.'
        else '' end;
    elsif not v_chat and new.body like 'New price asked%' then
      v_body := v_item || ' · Accept it, or get a full refund';
    elsif v_only = 'client' then
      v_body := v_item || ' · Tap Item arrived, or report a problem';
    end if;
    perform public.queue_push(v_deal.client_id, 'client',
      case when v_chat then v_shopper || ' sent a message' else v_title end,
      case when v_chat then 'Your shopper · ' || v_item else v_body end,
      '/chats/' || v_deal.id, v_tag, v_deal.request_id, case when v_chat then 'messages' else 'quotes' end, v_shopper_face);
  end if;

  if v_deal.shopper_id is distinct from v_by and v_only <> 'client' then
    perform public.queue_push(v_deal.shopper_id, 'shopper',
      case when v_chat then v_client || ' sent a message'
           when new.body like 'Quote accepted%' then v_client || ' accepted your quote'
           else v_title end,
      case when v_chat then 'Your client · ' || v_item
           when new.body like 'Quote accepted%' then v_item
           when new.body like 'New price accepted%' then v_item || ' · You can carry on'
           when v_only = 'shopper' then v_item || ' · Move it to Sourcing, or it''s cancelled'
           else v_item || ' · with ' || v_client end,
      '/shopper/chats/' || v_deal.id, v_tag, v_deal.request_id, 'deals', v_client_face);
  end if;
  return null;
exception when others then
  raise warning 'push: %', sqlerrm;
  return null;
end;
$$;

CREATE OR REPLACE FUNCTION public.email_current(j email_jobs)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select case
    when j.kind = 'team_reply' then false -- no longer sent
    when j.kind = 'team_unread' then exists (select 1 from public.team_waiting())
    when j.kind = 'chat_unread' then exists (
      select 1 from public.unread_chats() u where u.user_id = j.user_id and u.side = j.side and j.data -> 'deals' ? u.deal_id::text)
    when j.kind = 'request_ask' then exists (
      select 1 from public.requests r
      where r.id::text in (select jsonb_array_elements_text(j.data -> 'ids')) and r.status in ('open', 'quoted') and r.asked_at is not null)
    when j.kind in ('start_last', 'stuck', 'admin_stuck', 'cancel_ask', 'arrived_last', 'delivered', 'shipped', 'slow_check', 'price_ask') then exists (
      select 1 from public.deals d
      where d.id = j.deal_id and case j.kind
        when 'start_last' then d.status = 'active' and d.stage = 'accepted'
        when 'cancel_ask' then d.status = 'active' and d.cancel_requested_at is not null
        when 'arrived_last' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'delivered' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'price_ask' then public.price_waiting(d.id)
        when 'slow_check' then d.status = 'active' and d.reviewing
        when 'shipped' then d.tracking is not distinct from (j.data ->> 'tracking')
        else d.status = 'active' and d.stage::text = j.data ->> 'stage' and d.cancel_requested_at is null
          and (d.escalated_at is null or d.escalation_done_at is not null)
      end)
    else true
  end;
$$;

CREATE OR REPLACE FUNCTION public.can_buy(p_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select coalesce((select coalesce(public.waiting_to_buy(p_deal) >= interval '3 days', false)
      or exists (select 1 from public.deal_buyers b where b.deal_id = d.id and b.refused_at is not null and b.paid_at is null and d.status = 'active' and d.stage = 'sourcing')
    from public.deals d where d.id = p_deal and d.shopper_id = (select auth.uid())), false);
$$;

CREATE OR REPLACE FUNCTION public.buy_it_myself(p_deal uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  d public.deals;
begin
  select * into d from public.deals where id = p_deal for update;
  if d.id is null or d.shopper_id is distinct from (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if not public.can_buy(p_deal) then
    raise exception 'We''re still arranging the payment. Message our team if it''s urgent.';
  end if;
  update public.deal_buyers set buyer = 'shopper', refused_at = null, refused = null where deal_id = p_deal and paid_at is null;
end;
$$;

CREATE OR REPLACE FUNCTION public.cancel_deal(p_deal uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_deal public.deals;
  v_me uuid := (select auth.uid());
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal has already ended';
  end if;
  if v_deal.stage >= 'shipped' then
    raise exception 'Shipped deals can''t be cancelled. Use Report a problem instead.';
  end if;

  if v_deal.client_id = v_me then
    if v_deal.stage <> 'accepted' then
      raise exception 'Sourcing has started, so send a cancel request instead.';
    end if;
    if p_reason not in ('changed_mind', 'found_elsewhere', 'too_slow', 'other') then
      raise exception 'Choose a reason';
    end if;
  elsif v_deal.shopper_id = v_me then
    if p_reason not in ('cant_get', 'failed_auth') then
      raise exception 'Choose a reason';
    end if;
    -- no mark when we took over 3 days to pay for it, or can't pay the shop
    if p_reason = 'cant_get' and not exists (select 1 from public.deal_buyers where deal_id = p_deal and refused_at is not null) and coalesce(public.waiting_to_buy(p_deal) < interval '3 days', true) then
      update public.shoppers set cant_get_count = cant_get_count + 1 where id = v_me;
    end if;
  elsif not public.is_trusted() then
    raise exception 'Not allowed';
  end if;

  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'Deal cancelled: ' || public.reason_label(p_reason) || '. ' || public.refund_words(v_deal, public.client_covers_fee(v_deal, p_reason, true)));
  update public.deals
    set status = 'cancelled', end_reason = p_reason, ended_by = v_me, closed_at = now(),
        cancel_request_reason = null, cancel_requested_at = null
    where id = p_deal;
end;
$$;

CREATE OR REPLACE FUNCTION public.auto_finish_deals()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_deal record;
  v_count integer := 0;
begin
  for v_deal in
    select id, luxury from public.deals
    where status = 'active'
      and stage = 'delivered'
      and not payout_hold
      and delivered_at < now() - case when luxury then interval '7 days' else interval '3 days' end
    for update skip locked
  loop
    insert into public.messages (deal_id, sender_id, kind, body)
    values (v_deal.id, null, 'system', 'Deal finished automatically ' || case when v_deal.luxury then 7 else 3 end || ' days after delivery.');
    update public.deals
      set status = 'completed', end_reason = 'completed', closed_at = now()
      where id = v_deal.id;
    perform public.email_both(v_deal.id, 'finished');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

CREATE OR REPLACE FUNCTION public.last_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  d record;
begin
  for d in
    select id, moved_at from public.deals
    where status = 'active' and stage = 'accepted' and moved_at < now() - interval '2 days'
      and cancel_requested_at is null and not luxury
  loop
    if public.queue_deal_email(d.id, 'shopper', 'start_last', d.id || ':' || extract(epoch from d.moved_at)::bigint) then
      insert into public.messages (deal_id, sender_id, kind, body)
      values (d.id, null, 'system', 'Last reminder: the shopper has about a day to start, or this deal is cancelled.');
    end if;
  end loop;
  for d in
    select id from public.deals
    where status = 'active' and stage = 'delivered' and not payout_hold
      and delivered_at < now() - case when luxury then interval '6 days' else interval '2 days' end
      and delivered_at > now() - case when luxury then interval '166 hours' else interval '70 hours' end
      and coalesce(public.is_daytime(client_id), true)
  loop
    if public.queue_deal_email(d.id, 'client', 'arrived_last', d.id::text) then
      insert into public.messages (deal_id, sender_id, kind, body)
      values (d.id, null, 'system', 'Last reminder: tap Item arrived, or report a problem. This deal finishes by itself within a day.');
    end if;
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION public.set_deal_stage(p_deal uuid, p_stage deal_stage)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_deal public.deals;
  v_reviewing boolean;
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or (v_deal.shopper_id <> (select auth.uid()) and not public.is_admin()) then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal is closed';
  end if;
  if v_deal.cancel_requested_at is not null then
    raise exception 'The client asked to cancel. Agree or decline first.';
  end if;
  if v_deal.escalated_at is not null and v_deal.escalation_done_at is null then
    raise exception 'Our team is reviewing a cancel on this deal. Please wait for our decision.';
  end if;
  if v_deal.payout_hold then
    raise exception 'A problem was reported on this deal. Please wait for our decision.';
  end if;
  if p_stage <= v_deal.stage then
    raise exception 'A deal can only move forward';
  end if;

  update public.deals
    set stage = p_stage,
        delivered_at = case when p_stage = 'delivered' then now() else delivered_at end
    where id = p_deal;
  -- waiting for our team's look at the receipt: Checking, not Checked yet
  select reviewing into v_reviewing from public.deals where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The deal is now: ' || case when p_stage = 'checked' and v_reviewing then 'Checking' else initcap(p_stage::text) end || '.' ||
    case when p_stage = 'checked' and v_reviewing
      then ' The shopper has the piece. Our team is reviewing it before it ships.'
      when p_stage = 'checked'
      then ' The shopper has checked the piece. Next step: shipping.'
      when p_stage = 'delivered'
      then ' Check your piece, then tap Item arrived to rate and finish. It finishes by itself in ' || case when v_deal.luxury then 7 else 3 end || ' days unless a problem is reported.'
      when p_stage = 'shipped' and v_deal.tracking is not null
      then ' ' || v_deal.courier || ', tracking ' || v_deal.tracking || '.'
      when p_stage = 'sourcing' and v_deal.pay_state = 'paid'
      then ' Payment confirmed.'
      else '' end);
  if p_stage = 'shipped' then
    perform public.email_shipped(p_deal);
  elsif p_stage = 'delivered' then
    perform public.email_delivered(p_deal);
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.email_delivered(p_deal uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  perform public.queue_deal_email(p_deal, 'client', 'delivered', p_deal::text,
    jsonb_build_object('days', (select case when luxury then 7 else 3 end from public.deals where id = p_deal)));
exception when others then
  raise warning 'email: %', sqlerrm; -- never stop the stage itself
end;
$$;

CREATE OR REPLACE FUNCTION public.is_stuck(d deals)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $$
  select d.status = 'active' and d.stage in ('sourcing', 'checked') and case when d.luxury then public.last_update(d) < now() - interval '10 days' else d.moved_at < now() - interval '7 days' end
    and not public.price_waiting(d.id)
    and d.cancel_requested_at is null and (d.escalated_at is null or d.escalation_done_at is not null);
$$;

CREATE OR REPLACE FUNCTION public.deal_nudges()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  d record;
  v_admin uuid;
begin
  for d in
    select x.id, x.cancel_requested_at from public.deals x
    where x.status = 'active' and x.cancel_requested_at < now() - interval '8 hours' and x.cancel_requested_at > now() - interval '23 hours'
  loop
    perform public.queue_deal_email(d.id, 'shopper', 'cancel_ask', d.id || ':' || extract(epoch from d.cancel_requested_at)::bigint);
  end loop;
  for d in
    select x.id, x.stage, x.moved_at from public.deals x join public.alert_times t on t.name = 'stuck' and t.is_on
    where x.status = 'active' and x.stage in ('sourcing', 'checked') and x.moved_at < now() - t.wait and not x.luxury
      and not public.waiting_on_us(x.id)
      and x.cancel_requested_at is null and (x.escalated_at is null or x.escalation_done_at is not null)
  loop
    perform public.queue_deal_email(d.id, 'shopper', 'stuck', d.id || ':' || extract(epoch from d.moved_at)::bigint, jsonb_build_object('stage', d.stage));
  end loop;
  for d in
    select x.id, x.stage, x.moved_at, x.title, s.name as shopper, p.display_name as client
    from public.deals x join public.shoppers s on s.id = x.shopper_id join public.profiles p on p.id = x.client_id
    where public.is_stuck(x)
  loop
    for v_admin in select id from public.profiles where role = 'admin' loop
      perform public.queue_email(v_admin, 'admin', 'admin_stuck', 'admin_stuck:' || v_admin || ':' || d.id || ':' || extract(epoch from d.moved_at)::bigint, d.id,
        jsonb_build_object('item', d.title, 'stage', d.stage, 'shopper', left(d.shopper, 40), 'client', left(coalesce(nullif(btrim(d.client), ''), 'No name'), 40)));
    end loop;
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION public.due_reminders()
 RETURNS TABLE(user_id uuid, side text, setting text, kind text, key text, title text, body text, path text, tag text, request_id uuid, face text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  with t as (select name, wait from public.alert_times where is_on),
  d as (
    select d.*, left(d.title, 80) as item, left(s.name, 40) as shopper, s.photo_url,
      coalesce(left(nullif(trim(p.display_name), ''), 40), 'Your client') as client, p.avatar_url
    from public.deals d
    join public.shoppers s on s.id = d.shopper_id
    join public.profiles p on p.id = d.client_id
    where d.status = 'active' and (d.escalated_at is null or d.escalation_done_at is not null)
  )
  select r.user_id, 'client', 'quotes', 'draft', 'draft:' || r.saved_at, 'Finish your request?', r.piece || ' · Send it to get quotes',
    '/request?left=1', 'draft', null::uuid, null::text
  from public.request_drafts r, t
  where t.name = 'draft' and r.saved_at < now() - t.wait and r.saved_at > now() - interval '24 hours'
  union all
  select r.client_id, 'client', 'quotes', 'quote', 'quote:' || q.id || q.expires_at, left(s.name, 40) || '''s quote ends soon',
    left(r.title, 80) || ' · Less than a day left', '/orders', 'request-' || r.id, r.id, s.photo_url
  from t, public.quotes q
  join public.requests r on r.id = q.request_id
  join public.shoppers s on s.id = q.shopper_id
  where t.name = 'quote' and q.status = 'pending' and r.status in ('open', 'quoted')
    and q.expires_at < now() + t.wait and q.expires_at > now() + interval '1 hour'
  union all
  select d.client_id, 'client', 'quotes', 'arrived', 'arrived:' || d.id, 'Did it arrive?',
    d.item || ' · Tap Item arrived, or report a problem', '/chats/' || d.id, 'order-' || d.id, d.request_id, d.photo_url
  from d, t
  where t.name = 'arrived' and d.stage = 'delivered' and not d.payout_hold and d.delivered_at < now() - t.wait
  union all
  select d.shopper_id, 'shopper', 'deals', 'cancel', 'cancel:' || d.id || d.cancel_requested_at, d.client || ' asked to cancel',
    d.item || ' · Answer, or it cancels by itself', '/shopper/chats/' || d.id, 'order-' || d.id, d.request_id, d.avatar_url
  from d, t
  where t.name = 'cancel' and d.cancel_requested_at < now() - t.wait
  union all
  select d.shopper_id, 'shopper', 'deals', 'start', 'start:' || d.id, 'Started on it yet?',
    d.item || ' · ' || d.client || ' is waiting. Move it to Sourcing', '/shopper/chats/' || d.id, 'order-' || d.id, d.request_id, d.avatar_url
  from d, t
  where t.name = 'start' and not d.luxury and d.stage = 'accepted' and d.cancel_requested_at is null
    and greatest(d.moved_at, d.start_from) < now() - t.wait -- not before the money is ready
  union all
  select d.shopper_id, 'shopper', 'deals', 'stuck', 'stuck:' || d.id || extract(epoch from d.moved_at)::bigint, 'Any update?',
    d.item || ' · ' || d.client || ' is waiting. Move it on, or send a message', '/shopper/chats/' || d.id, 'order-' || d.id, d.request_id, d.avatar_url
  from d, t
  where t.name = 'stuck' and not d.luxury and d.stage in ('sourcing', 'checked') and d.cancel_requested_at is null and d.moved_at < now() - t.wait
    and not public.waiting_on_us(d.id)
  union all
  -- the newest message from the other person, not opened
  select x.reader, x.side, case when x.side = 'client' then 'messages' else 'deals' end, 'chat', 'chat:' || d.id || ':' || m.id,
    x.sender || ' is waiting for you', case when x.side = 'client' then 'Your shopper · ' else 'Your client · ' end || d.item,
    x.base || d.id, 'chat-' || d.id, d.request_id, x.face
  from t, d
  cross join lateral (values
    (d.client_id, 'client', d.shopper, '/chats/', d.photo_url),
    (d.shopper_id, 'shopper', d.client, '/shopper/chats/', d.avatar_url)
  ) as x (reader, side, sender, base, face)
  cross join lateral (
    select m.id, m.created_at from public.messages m
    where m.deal_id = d.id and m.kind = 'user' and m.sender_id is distinct from x.reader
    order by m.id desc limit 1
  ) m
  left join public.deal_reads o on o.deal_id = d.id and o.user_id = x.reader
  where t.name = 'chat' and m.created_at < now() - t.wait and m.created_at > coalesce(o.read_at, '-infinity'::timestamptz);
$$;

CREATE OR REPLACE FUNCTION public.request_cancel(p_deal uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_deal public.deals;
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or v_deal.client_id <> (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal has already ended';
  end if;
  if v_deal.stage not in ('sourcing', 'checked') then
    raise exception 'A cancel request is only for Sourcing and Checked';
  end if;
  if v_deal.cancel_requested_at is not null then
    raise exception 'You''ve already asked. Waiting for the shopper.';
  end if;
  if v_deal.last_request_stage = v_deal.stage then
    raise exception 'You can ask to cancel once per stage.';
  end if;
  if v_deal.escalated_at is not null and v_deal.escalation_done_at is null then
    raise exception 'Our team is already reviewing this deal.';
  end if;
  if p_reason not in ('changed_mind', 'found_elsewhere', 'too_slow', 'other') then
    raise exception 'Choose a reason';
  end if;

  -- luxury: our team decides, and it never cancels by itself
  if v_deal.luxury then
    if public.price_waiting(p_deal) then
      raise exception 'Answer the new price first.';
    end if;
    update public.deals set last_request_stage = v_deal.stage, cancel_declined_at = null, escalated_at = now(), escalation_done_at = null where id = p_deal;
    insert into public.messages (deal_id, sender_id, kind, body)
    values (p_deal, null, 'system', 'The client asked to cancel: ' || public.reason_label(p_reason) || '. The deal is paused until our team decides.');
    perform public.push_team('Luxury cancel to decide', left(v_deal.title, 80) || ' · ' || public.reason_label(p_reason), '/admin/reviews?tab=cancels', 'cancel-' || p_deal);
    return;
  end if;

  update public.deals
    set cancel_request_reason = p_reason, cancel_requested_at = now(),
        last_request_stage = v_deal.stage, cancel_declined_at = null
    where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The client asked to cancel: ' || public.reason_label(p_reason) ||
    '. The shopper has 24 hours to answer, or the deal cancels automatically.');
end;
$$;

CREATE OR REPLACE FUNCTION public.reason_label(p_reason text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $$
  select case p_reason
    when 'changed_mind' then 'Changed my mind'
    when 'found_elsewhere' then 'Found it elsewhere'
    when 'too_slow' then 'Taking too long'
    when 'cant_get' then 'The shopper can''t get it'
    when 'failed_auth' then 'Failed authentication'
    when 'price_changed' then 'The price changed'
    when 'lost' then 'Lost in shipping'
    when 'fake' then 'Fake'
    when 'not_as_described' then 'Not as described'
    when 'already_bought' then 'Already bought and can''t be returned'
    when 'already_checked' then 'Already checked and about to ship'
    else 'Other'
  end;
$$;

-- ------------------------------------------------------------------
-- Who can call what
-- ------------------------------------------------------------------
revoke execute on function
  public.price_waiting(uuid), public.price_extra(uuid), public.my_price_extra(uuid), public.ask_price(uuid, numeric, text, text), public.withdraw_price(uuid),
  public.end_price_ask(uuid, uuid), public.decline_price(uuid), public.start_extra(uuid, numeric),
  public.extra_done(uuid, text, text, bigint, boolean, text, numeric, timestamptz), public.wait_for_price(), public.close_price_ask(),
  public.cant_pay(uuid, text), public.last_update(public.deals), public.price_and_luxury_nudges()
  from public, anon, authenticated;
grant execute on function
  public.my_price_extra(uuid), public.ask_price(uuid, numeric, text, text), public.withdraw_price(uuid), public.decline_price(uuid),
  public.start_extra(uuid, numeric), public.cant_pay(uuid, text)
  to authenticated;
grant execute on function public.extra_done(uuid, text, text, bigint, boolean, text, numeric, timestamptz) to service_role;
