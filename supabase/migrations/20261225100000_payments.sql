-- Payments, part 1: the client pays at Accept (HEIS, 25 Dec 2026).
--
-- Under CA$1,000 (item price): the card is only held at Accept. It's charged
-- when the shopper starts Sourcing. Cancelling before that drops the hold.
-- From CA$1,000: charged at Accept, and Sourcing opens once the money is ready.
-- Every payment is in Canadian dollars.
--
-- Nothing changes on the live site yet: accept_quote still works until
--   update public.payment_settings set required = true;
-- A deal made without a payment keeps working as before.
--
-- Only the website's server (with the secret key) can say a payment went
-- through. The functions for that are at the bottom, closed to everyone else.

-- ------------------------------------------------------------------
-- The numbers, in one place
-- ------------------------------------------------------------------
create table public.payment_settings (
  id boolean primary key default true check (id), -- one row only
  required boolean not null default false,        -- true: a deal can't start without a payment
  luxury_from numeric not null default 1000,      -- item price, CA$: charged at Accept
  receipt_from numeric not null default 300,      -- item price above this: address and shipping wait for the receipt
  service_share numeric not null default 0.05,    -- our fee to the client, on the item price
  service_min numeric not null default 5,
  international_share numeric not null default 0.04, -- added when the shopper is outside Canada
  international_min numeric not null default 5
);
insert into public.payment_settings default values;
alter table public.payment_settings enable row level security;
revoke all on public.payment_settings from public, anon, authenticated;

-- ------------------------------------------------------------------
-- Payments, addresses and the money record
-- ------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid references public.quotes (id) on delete set null,
  client_id uuid references public.profiles (id) on delete set null,
  shopper_id uuid references public.shoppers (id) on delete set null,
  deal_id uuid references public.deals (id) on delete set null,
  item_price numeric(12, 2) not null,
  shopper_fee numeric(12, 2) not null,
  shipping numeric(12, 2) not null,
  service_fee numeric(12, 2) not null,
  international_fee numeric(12, 2) not null,
  total numeric(12, 2) generated always as (item_price + shopper_fee + shipping + service_fee + international_fee) stored,
  currency text not null default 'CAD' check (currency = 'CAD'),
  luxury boolean not null, -- charged at Accept instead of held
  -- started: at the pay page. held: on the card. paid: charged.
  -- released: the hold was dropped. refunded: sent back.
  status text not null default 'started' check (status in ('started', 'held', 'paid', 'released', 'refunded')),
  todo text check (todo in ('release', 'refund')), -- waiting for the website to do it at Stripe
  problem text,                                    -- why that didn't work, for our team
  session_id text unique,
  intent_id text unique,
  test boolean,                                    -- pretend card
  ready_at timestamptz,                            -- charged money: when we can use it
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_quote_idx on public.payments (quote_id);
create index payments_deal_idx on public.payments (deal_id);
create index payments_todo_idx on public.payments (todo) where todo is not null;
create trigger payments_touch before update on public.payments
  for each row execute function public.touch_updated_at();
alter table public.payments enable row level security;
revoke all on public.payments from public, anon, authenticated;

-- one line for every time money really moves, never changed or deleted.
-- A held card isn't here: no money has moved yet.
create table public.money_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('charge', 'stripe_fee', 'refund', 'payout', 'payout_back', 'dispute', 'other')),
  amount numeric(12, 2) not null, -- in: more than 0, out: less than 0
  currency text not null default 'CAD',
  payment_id uuid references public.payments (id) on delete set null,
  deal_id uuid references public.deals (id) on delete set null,
  stripe_id text,
  test boolean not null,
  note text,
  unique (kind, stripe_id)
);
alter table public.money_log enable row level security;
revoke all on public.money_log from public, anon, authenticated;

-- where to send it, from the pay page. Read only through deal_address().
create table public.deal_addresses (
  deal_id uuid primary key references public.deals (id) on delete cascade,
  address jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.deal_addresses enable row level security;
revoke all on public.deal_addresses from public, anon, authenticated;

-- what both people on the deal may know
alter table public.deals
  add column pay_state text check (pay_state in ('held', 'paid')), -- empty: a deal from before payments
  add column luxury boolean not null default false,
  add column start_from timestamptz; -- Sourcing opens then

-- ------------------------------------------------------------------
-- The price of a quote, with our fees
-- ------------------------------------------------------------------
create function public.price_quote(p_quote uuid)
returns table (item_price numeric, shopper_fee numeric, shipping numeric, service_fee numeric, international_fee numeric, total numeric, currency text, luxury boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select q.item_price, q.shopper_fee, q.shipping, f.service, f.abroad,
    q.item_price + q.shopper_fee + q.shipping + f.service + f.abroad, q.currency, q.item_price >= s.luxury_from
  from public.quotes q
  join public.shoppers sh on sh.id = q.shopper_id
  cross join public.payment_settings s
  cross join lateral (
    select round(greatest(q.item_price * s.service_share, s.service_min), 2) as service,
      case when substring(sh.city from ', ([A-Z]{2})$') <> 'CA'
        then round(greatest(q.item_price * s.international_share, s.international_min), 2) else 0 end as abroad
  ) f
  where q.id = p_quote;
$$;

-- the client, before paying: what it comes to
create function public.my_quote_price(p_quote uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(p) from public.price_quote(p_quote) p
  where exists (
    select 1 from public.quotes q join public.requests r on r.id = q.request_id
    where q.id = p_quote and r.client_id = (select auth.uid()));
$$;

-- ------------------------------------------------------------------
-- 1. The client taps Pay
-- ------------------------------------------------------------------
-- (the same checks as accept_quote; the deal itself starts in payment_done)
create function public.start_payment(p_quote uuid, p_total numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes;
  v_request public.requests;
  v_price record;
  v_pay public.payments;
begin
  select * into v_quote from public.quotes where id = p_quote for update;
  if not found then
    raise exception 'This quote is no longer available';
  end if;
  select * into v_request from public.requests where id = v_quote.request_id;
  if v_request.client_id is distinct from (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if v_quote.status <> 'pending' or v_request.status not in ('open', 'quoted') then
    raise exception 'This quote is no longer available';
  end if;
  if v_quote.expires_at < now() then
    raise exception 'This quote has expired. Ask the shopper to renew it.';
  end if;
  if v_quote.currency <> 'CAD' then
    raise exception 'This quote isn''t in Canadian dollars. Ask the shopper to update it.';
  end if;
  select * into v_price from public.price_quote(p_quote);
  if p_total is null or abs(v_price.total - p_total) > 0.005 then
    raise exception 'The price just changed. Go back and check it again.';
  end if;

  -- too many open deals: say so before they pay (check_open_deals has the last word)
  if (select count(*) from public.deals where client_id = v_request.client_id and status = 'active') >= 5 then
    raise exception 'You already have 5 open deals. Finish one before accepting another quote.';
  end if;
  if (select count(*) from public.deals where shopper_id = v_quote.shopper_id and status = 'active')
    >= (select case when vetted then 20 else 10 end from public.shoppers where id = v_quote.shopper_id) then
    raise exception 'This shopper is fully booked right now. Pick another quote.';
  end if;

  -- tapped Pay before and came back: the same payment again
  select * into v_pay from public.payments
  where quote_id = p_quote and client_id = v_request.client_id and status = 'started'
    and item_price = v_price.item_price and shopper_fee = v_price.shopper_fee and shipping = v_price.shipping
    and service_fee = v_price.service_fee and international_fee = v_price.international_fee and luxury = v_price.luxury
    and created_at > now() - interval '20 minutes'
  order by created_at desc limit 1;
  if not found then
    insert into public.payments (quote_id, client_id, shopper_id, item_price, shopper_fee, shipping, service_fee, international_fee, luxury)
    values (p_quote, v_request.client_id, v_quote.shopper_id, v_price.item_price, v_price.shopper_fee, v_price.shipping,
      v_price.service_fee, v_price.international_fee, v_price.luxury)
    returning * into v_pay;
  end if;
  return to_jsonb(v_pay) || jsonb_build_object('title', v_request.title, 'ship_to', v_request.ship_to);
end;
$$;

-- ------------------------------------------------------------------
-- 2. The website heard from Stripe (server only)
-- ------------------------------------------------------------------
create function public.payment_session(p_payment uuid, p_session text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.payments set session_id = p_session where id = p_payment and status = 'started';
$$;

-- the charge, in the money record (each once, however often we hear about it)
create function public.log_charge(p public.payments, p_charge text, p_fee numeric)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.money_log (kind, amount, payment_id, deal_id, stripe_id, test)
  select v.kind, v.amount, p.id, p.deal_id, p_charge, coalesce(p.test, true)
  from (values ('charge', p.total), ('stripe_fee', -p_fee)) v (kind, amount)
  where v.amount is not null and v.amount <> 0
  on conflict (kind, stripe_id) do nothing;
$$;

-- The card is held (or charged). The deal starts here. If the quote is gone
-- or changed in the meantime, the money goes straight back.
-- Gives back the deal's id, or null when there's no deal.
create function public.payment_done(
  p_payment uuid, p_session text, p_intent text, p_cents bigint, p_test boolean, p_address jsonb,
  p_charge text default null, p_fee numeric default null, p_ready_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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

-- Sourcing starts: the held card was charged
create function public.payment_charged(p_payment uuid, p_charge text, p_fee numeric, p_ready_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.payments;
begin
  -- the deal first, then its payment: the same order as a cancel takes them
  perform 1 from public.deals d join public.payments p on p.deal_id = d.id where p.id = p_payment for update of d;
  select * into v_pay from public.payments where id = p_payment for update;
  if v_pay.status = 'held' then
    update public.payments
      set status = 'paid', ready_at = p_ready_at, problem = null,
          -- cancelled in the same moment: it goes back
          todo = case when exists (select 1 from public.deals d where d.id = v_pay.deal_id and d.status = 'active') then null else 'refund' end
      where id = p_payment returning * into v_pay;
    update public.deals set pay_state = 'paid' where id = v_pay.deal_id;
  end if;
  if v_pay.status = 'paid' then
    perform public.log_charge(v_pay, p_charge, p_fee);
  end if;
end;
$$;

-- a hold that was dropped at Stripe, or why that failed
create function public.payment_released(p_payment uuid, p_problem text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.payments
  set status = case when p_problem is null then 'released' else status end,
      todo = case when p_problem is null then null else todo end,
      problem = case when p_problem is null then problem else left(p_problem, 200) end
  where id = p_payment and status = 'held';
$$;

-- ------------------------------------------------------------------
-- A deal that ends early gives the money back
-- ------------------------------------------------------------------
-- The website does it at Stripe. (Refunds of charged cards are noted here
-- and sent in the next part.)
create function public.call_payments()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.payments where todo = 'release') then
    perform net.http_post(url := 'https://coulditbethis.com/api/pay/tidy', body := '{}'::jsonb, timeout_milliseconds := 15000);
  end if;
exception when others then
  raise warning 'payments not called: %', sqlerrm; -- tried again in 10 minutes
end;
$$;

create function public.pay_back_on_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.payments set todo = case status when 'held' then 'release' else 'refund' end
  where deal_id = new.id and status in ('held', 'paid') and todo is null;
  if found then
    perform public.call_payments();
  end if;
  return new;
end;
$$;
create trigger deals_pay_back after update of status on public.deals
  for each row when (old.status = 'active' and new.status in ('cancelled', 'refunded'))
  execute function public.pay_back_on_end();

select cron.schedule('payments', '7-57/10 * * * *', 'select public.call_payments()');

-- ------------------------------------------------------------------
-- Sourcing needs the money
-- ------------------------------------------------------------------
create function public.need_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from numeric;
  v_item numeric;
begin
  if new.stage is not distinct from old.stage or new.pay_state is null then
    return new; -- not a move, or a deal from before payments
  end if;
  if old.stage = 'accepted' then
    if new.pay_state <> 'paid' then
      raise exception 'The client''s card hasn''t been charged yet. Refresh and tap Mark as Sourcing again.';
    end if;
    if new.start_from > now() then
      raise exception 'The client''s payment is still being confirmed. You can start then.';
    end if;
  end if;
  -- above the receipt limit it can't leave before our team has seen the receipt
  if new.stage >= 'shipped' and old.stage < 'shipped' then
    select s.receipt_from, q.item_price into v_from, v_item
    from public.payment_settings s, public.quotes q where q.id = new.quote_id;
    if v_item > v_from and not exists (select 1 from public.deal_receipts r where r.deal_id = new.id and r.status = 'approved') then
      raise exception 'Waiting for our team to check your receipt. You can ship after that.';
    end if;
  end if;
  return new;
end;
$$;
create trigger deals_need_payment before update of stage on public.deals
  for each row execute function public.need_payment();

-- The full address: the client and our team always. The shopper while the
-- deal is on, and above the receipt limit only once the receipt is approved.
create function public.deal_address(p_deal uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d public.deals;
  v_me uuid := (select auth.uid());
  v_address jsonb;
begin
  select * into d from public.deals where id = p_deal;
  select a.address into v_address from public.deal_addresses a where a.deal_id = p_deal;
  if v_address is null then
    return null;
  end if;
  if d.client_id = v_me or public.is_admin() then
    return v_address;
  end if;
  if d.shopper_id is distinct from v_me or v_me is null or d.status <> 'active' then
    return null;
  end if;
  if (select q.item_price from public.quotes q where q.id = d.quote_id) > (select s.receipt_from from public.payment_settings s)
    and not exists (select 1 from public.deal_receipts r where r.deal_id = p_deal and r.status = 'approved') then
    return jsonb_build_object('waiting', true);
  end if;
  return v_address;
end;
$$;

-- ------------------------------------------------------------------
-- Same functions as before, with two changes: a payment can be required at
-- Accept, and luxury deals don't cancel by themselves while they wait
-- ------------------------------------------------------------------
create or replace function public.accept_quote(p_quote uuid, p_total numeric default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes;
  v_request public.requests;
  v_deal uuid;
begin
  if (select s.required from public.payment_settings s) then
    raise exception 'Payment is needed to accept. Refresh the page and try again.';
  end if;
  select * into v_quote from public.quotes where id = p_quote for update;
  if not found or v_quote.status <> 'pending' then
    raise exception 'This quote is no longer available';
  end if;
  -- first come, first served: accept only the price the client saw
  if p_total is not null
     and abs((v_quote.item_price + v_quote.shopper_fee + v_quote.shipping) - p_total) > 0.005 then
    raise exception 'The shopper just changed this quote. Check the new price.';
  end if;
  if v_quote.expires_at < now() then
    raise exception 'This quote has expired. Ask the shopper to renew it.';
  end if;

  select * into v_request from public.requests where id = v_quote.request_id for update;
  if v_request.client_id <> (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if v_request.status not in ('open', 'quoted') then
    raise exception 'This request is no longer open';
  end if;

  insert into public.deals (request_id, quote_id, client_id, shopper_id, title)
  values (v_request.id, v_quote.id, v_request.client_id, v_quote.shopper_id, v_request.title)
  returning id into v_deal;

  update public.quotes set status = 'accepted' where id = v_quote.id;
  update public.quotes set status = 'declined'
    where request_id = v_request.id and id <> v_quote.id and status::text in ('pending', 'expired');
  update public.requests set status = 'accepted' where id = v_request.id;

  insert into public.messages (deal_id, sender_id, kind, body)
  values (v_deal, null, 'system', 'Quote accepted. This chat is for this deal only.');

  return v_deal;
end;
$$;

create or replace function public.last_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
      and delivered_at < now() - interval '2 days' and delivered_at > now() - interval '70 hours'
      and coalesce(public.is_daytime(client_id), true)
  loop
    if public.queue_deal_email(d.id, 'client', 'arrived_last', d.id::text) then
      insert into public.messages (deal_id, sender_id, kind, body)
      values (d.id, null, 'system', 'Last reminder: tap Item arrived, or report a problem. This deal finishes by itself within a day.');
    end if;
  end loop;
end;
$$;

create or replace function public.cancel_unstarted()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
begin
  for d in
    select x.id from public.deals x
    where x.status = 'active' and x.stage = 'accepted' and x.moved_at < now() - interval '3 days' and x.cancel_requested_at is null
      and not x.luxury
      and exists (
        select 1 from public.email_jobs j
        where j.key = 'start_last:shopper:' || x.id || ':' || extract(epoch from x.moved_at)::bigint
          and j.created_at < now() - interval '12 hours')
    for update of x skip locked
  loop
    insert into public.messages (deal_id, sender_id, kind, body)
    values (d.id, null, 'system',
      'Deal cancelled: the shopper didn''t start within 3 days. If it was paid for, the client gets a full refund.');
    update public.deals set status = 'cancelled', end_reason = 'not_started', closed_at = now() where id = d.id;
    perform public.email_both(d.id, 'not_started');
  end loop;
end;
$$;

-- ------------------------------------------------------------------
-- Who can call what
-- ------------------------------------------------------------------
revoke execute on function
  public.price_quote(uuid), public.my_quote_price(uuid), public.start_payment(uuid, numeric), public.deal_address(uuid),
  public.payment_session(uuid, text), public.log_charge(public.payments, text, numeric),
  public.payment_done(uuid, text, text, bigint, boolean, jsonb, text, numeric, timestamptz),
  public.payment_charged(uuid, text, numeric, timestamptz), public.payment_released(uuid, text),
  public.call_payments(), public.pay_back_on_end(), public.need_payment()
  from public, anon, authenticated;
grant execute on function public.my_quote_price(uuid), public.start_payment(uuid, numeric), public.deal_address(uuid) to authenticated;
-- the website's server, with the secret key
grant select on public.payments to service_role;
grant execute on function
  public.payment_session(uuid, text),
  public.payment_done(uuid, text, text, bigint, boolean, jsonb, text, numeric, timestamptz),
  public.payment_charged(uuid, text, numeric, timestamptz), public.payment_released(uuid, text)
  to service_role;
