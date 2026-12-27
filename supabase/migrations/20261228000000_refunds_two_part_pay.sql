-- Refunds and paying shoppers in two parts (HEIS, 25 Dec 2026).
--
-- plan_money() holds every rule about who gets what: it works out what the
-- shopper and the client should have in total right now, and writes down the
-- difference as a money move. The website sends the moves at Stripe. Running
-- it again never pays twice.
--   Shopper buys: the item price goes back once our team approves the receipt
--   (new shoppers: also once it's shipped). Shipping and 80% of the fee when
--   the deal finishes. We pay: 70% of the fee when it finishes.
--   Client: what the item and shipping cost less than the quote comes back at
--   the end. Cancelled: everything back, minus the card fee if they changed
--   their mind after the card was charged.

alter table public.payment_settings
  add column shopper_share numeric not null default 0.80, -- of the shopper's fee, when they buy
  add column company_share numeric not null default 0.70; -- when we pay

alter table public.payments
  add column keep_fee boolean not null default false, -- the client changed their mind: the card fee stays off the refund
  add column disputed text check (disputed in ('open', 'lost')); -- the client went to their bank: nothing moves by itself

alter table public.deal_receipts add column paid_cad numeric(12, 2) check (paid_cad > 0);
update public.deal_receipts set paid_cad = paid where status = 'approved' and currency = 'CAD';

alter table public.deal_reports
  add column shopper_covers boolean not null default true; -- false: the shopper keeps what they spent, we cover it

-- when we pay for the item
alter table public.deal_buyers
  add column asked_at timestamptz, -- the shopper told us where to buy it
  add column buy_where text check (char_length(buy_where) <= 500),
  add column buy_price numeric(12, 2) check (buy_price > 0),
  add column paid numeric(12, 2) check (paid > 0), -- what we paid the store, CA$
  add column paid_at timestamptz,
  add column label numeric(12, 2) check (label >= 0); -- what the shipping label cost us, CA$

-- what shipping really cost the shopper. The client never sees it.
create table public.ship_receipts (
  deal_id uuid primary key references public.deals (id) on delete cascade,
  shopper_id uuid not null references public.shoppers (id) on delete cascade,
  paid numeric(12, 2) not null check (paid > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  path text not null,
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'again')),
  paid_cad numeric(12, 2) check (paid_cad > 0),
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index ship_receipts_open_idx on public.ship_receipts (status) where status in ('waiting', 'again');
alter table public.ship_receipts enable row level security;
revoke all on public.ship_receipts from public, anon, authenticated;
grant select on public.ship_receipts to authenticated;
create policy "ship receipts: own shopper and admin read" on public.ship_receipts
  for select to authenticated using (shopper_id = (select auth.uid()) or public.is_admin());

-- ------------------------------------------------------------------
-- The money moves
-- ------------------------------------------------------------------
create table public.money_moves (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id) on delete cascade,
  deal_id uuid references public.deals (id) on delete set null,
  -- refund: to the client's card. payout: to the shopper. take_back: from the shopper.
  kind text not null check (kind in ('refund', 'payout', 'take_back')),
  why text not null, -- item, end, less, part, cancelled, refunded, by_hand
  amount numeric(12, 2) not null check (amount > 0),
  of uuid references public.money_moves (id), -- take_back: which payout
  test boolean not null,
  -- dropped: not needed any more, never sent. failed: the bank sent it back.
  status text not null default 'waiting' check (status in ('waiting', 'sent', 'dropped', 'failed')),
  stripe_id text unique,
  problem text,
  tries integer not null default 0,
  next_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  check ((kind = 'take_back') = (of is not null))
);
create index money_moves_payment_idx on public.money_moves (payment_id);
create index money_moves_deal_idx on public.money_moves (deal_id);
create index money_moves_open_idx on public.money_moves (next_at) where status = 'waiting';
alter table public.money_moves enable row level security;
revoke all on public.money_moves from public, anon, authenticated;
grant select (id, deal_id, kind, why, amount, status, created_at, sent_at) on public.money_moves to authenticated;
grant select on public.money_moves to service_role;
-- the client never learns what the shopper is paid, or the other way round
create policy "money moves: own side and admin read" on public.money_moves
  for select to authenticated using (public.is_admin() or exists (
    select 1 from public.deals d
    where d.id = deal_id and case when kind = 'refund' then d.client_id else d.shopper_id end = (select auth.uid())));

-- did the client change their mind after the card was charged? Not when it
-- stood still for 3 days, or the shopper never answered.
create function public.client_covers_fee(d public.deals, p_reason text, p_answered boolean)
returns boolean
language sql
stable
set search_path = ''
as $$
  select d.pay_state is not distinct from 'paid'
    and coalesce(p_reason in ('changed_mind', 'found_elsewhere', 'too_slow', 'other'), false)
    and not (p_reason = 'too_slow' and (not p_answered
      or coalesce(d.cancel_requested_at, now()) - greatest(d.moved_at, d.start_from) > interval '3 days'));
$$;
create function public.refund_words(d public.deals, p_fee boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when d.pay_state = 'held' then 'The client''s card wasn''t charged.'
    when p_fee then 'The client gets their money back, minus the card fee.'
    else 'Full refund to the client.' end;
$$;

create function public.plan_money(p_payment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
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
    v_back := p.total; -- charged, but the quote was gone: no deal
    v_back_why := 'cancelled';
  else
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
    v_item := case when v_item > p.item_price then p.item_price else v_item end;
    v_ship := case when v_ship > p.shipping then p.shipping else v_ship end;

    if d.status = 'cancelled' then
      v_out := 0;
      v_back := p.total - case when p.keep_fee then coalesce((
        select -sum(l.amount) from public.money_log l where l.payment_id = p.id and l.kind = 'stripe_fee'), 0) else 0 end;
      v_back_why := 'cancelled';
    elsif d.status = 'refunded' then
      v_out := case when v_mine and not coalesce(rep.shopper_covers, true) then coalesce(v_item, 0) + coalesce(v_ship, 0) else 0 end;
      v_back := p.total;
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
        v_back := v_back + p.item_price - v_item + p.shipping - v_ship;
      elsif v_mine and v_item is not null then
        v_out := v_item; -- the rest waits for the shipping receipt
        v_why := 'item';
      end if;
    end if;
  end if;

  -- the client's side
  if v_back is not null then
    v_back := least(v_back, p.total);
    select coalesce(sum(amount), 0) into v_have from public.money_moves where payment_id = p.id and kind = 'refund' and status <> 'dropped';
    if v_back > v_have then
      update public.money_moves set amount = amount + v_back - v_have, why = v_back_why
        where id = (select id from public.money_moves where payment_id = p.id and kind = 'refund' and status = 'waiting' and tries = 0 limit 1);
      if not found then
        insert into public.money_moves (payment_id, deal_id, kind, why, amount, test)
        values (p.id, d.id, 'refund', v_back_why, v_back - v_have, coalesce(p.test, true));
      end if;
    end if;
    if p.todo = 'refund' then
      update public.payments set todo = null where id = p.id;
    end if;
  end if;

  -- the shopper's side
  if v_out is not null then
    select coalesce(sum(case kind when 'payout' then amount else -amount end), 0) into v_have
      from public.money_moves where payment_id = p.id and kind in ('payout', 'take_back') and status <> 'dropped';
    -- the fee isn't known yet: it can still cover what's missing
    if v_out < v_have and d.status = 'completed' and (v_item is null or v_ship is null) then
      return;
    end if;
    if v_out > v_have then
      update public.money_moves set amount = amount + v_out - v_have, why = v_why
        where id = (select id from public.money_moves where payment_id = p.id and kind = 'payout' and status = 'waiting' and tries = 0 limit 1);
      if not found then
        insert into public.money_moves (payment_id, deal_id, kind, why, amount, test)
        values (p.id, d.id, 'payout', v_why, v_out - v_have, coalesce(p.test, true));
      end if;
    elsif v_out < v_have then
      v_left := v_have - v_out;
      -- first what hasn't been sent yet, then back from the newest payout
      for m in select * from public.money_moves where payment_id = p.id and kind = 'payout' and status in ('waiting', 'sent')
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
            values (p.id, d.id, 'take_back', case when d.status = 'completed' then 'part' else d.status::text end, v_n, m.id, m.test);
          end if;
        end if;
        v_left := v_left - greatest(v_n, 0);
      end loop;
    end if;
  end if;
end;
$$;

-- for a deal, and never in the way of the step that called it: what goes
-- wrong here is tried again every 10 minutes
create function public.plan_deal(p_deal uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment uuid;
begin
  select id into v_payment from public.payments where deal_id = p_deal and status in ('paid', 'refunded');
  if v_payment is not null then
    perform public.plan_money(v_payment);
    perform public.call_payments();
  end if;
exception when others then
  raise warning 'money not planned: %', sqlerrm;
end;
$$;

create or replace function public.call_payments()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.payments where todo = 'release')
    or exists (select 1 from public.money_moves where status = 'waiting' and next_at <= now()) then
    perform net.http_post(url := 'https://coulditbethis.com/api/pay/tidy', body := '{}'::jsonb, timeout_milliseconds := 15000);
  end if;
exception when others then
  raise warning 'payments not called: %', sqlerrm; -- tried again in 10 minutes
end;
$$;

-- a safety net under the triggers below
create function public.plan_all()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  for v_id in
    select p.id from public.payments p left join public.deals d on d.id = p.deal_id
    where p.status = 'paid' and (d.closed_at is null or d.closed_at > now() - interval '90 days') and (d.id is not null or p.todo = 'refund')
  loop
    begin
      perform public.plan_money(v_id);
    exception when others then
      raise warning 'money not planned: %', sqlerrm;
    end;
  end loop;
  perform public.call_payments();
end;
$$;
select cron.schedule('payments', '7-57/10 * * * *', 'select public.plan_all()'); -- replaces the old one of this name

-- ------------------------------------------------------------------
-- When to look again
-- ------------------------------------------------------------------
create or replace function public.pay_back_on_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.payments set
    todo = case status when 'held' then 'release' else 'refund' end,
    keep_fee = new.status = 'cancelled' and public.client_covers_fee(old, new.end_reason, new.ended_by is not null)
  where deal_id = new.id and status in ('held', 'paid') and todo is null;
  if found then
    perform public.call_payments();
  end if;
  return new;
end;
$$;

create function public.plan_on_deal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.plan_deal(new.id);
  return null;
end;
$$;
create trigger deals_plan_money after update of status, stage, payout_hold on public.deals
  for each row when (new.pay_state = 'paid' and (old.status, old.stage, old.payout_hold) is distinct from (new.status, new.stage, new.payout_hold))
  execute function public.plan_on_deal();

create function public.plan_on_proof()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.plan_deal(new.deal_id);
  return null;
end;
$$;
create trigger receipts_plan_money after update of status, paid_cad on public.deal_receipts
  for each row when (new.status = 'approved') execute function public.plan_on_proof();
create trigger ship_receipts_plan_money after update of status, paid_cad on public.ship_receipts
  for each row when (new.status = 'approved') execute function public.plan_on_proof();
create trigger buyers_plan_money after update of paid, label on public.deal_buyers
  for each row execute function public.plan_on_proof();

-- charged, but there's no deal to go with it any more
create function public.plan_on_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.plan_money(new.id);
  perform public.call_payments();
  return null;
exception when others then
  raise warning 'money not planned: %', sqlerrm;
  return null;
end;
$$;
create trigger payments_plan_money after update of todo on public.payments
  for each row when (new.todo = 'refund') execute function public.plan_on_payment();

-- ------------------------------------------------------------------
-- The website sends a move at Stripe (server only)
-- ------------------------------------------------------------------
create function public.due_moves(p_test boolean)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id from public.money_moves m join public.payments p on p.id = m.payment_id
  where m.status = 'waiting' and m.next_at <= now() and m.test = p_test and p.disputed is null
  order by case m.kind when 'payout' then 1 when 'take_back' then 2 else 3 end, m.next_at
  limit 30;
$$;

-- Everything needed to send one, or nothing when it can't go now. Taking it
-- counts as a try: from then on it isn't changed or dropped any more, and
-- the next one waits, so two calls can't send it at the same time.
create function public.take_move(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.money_moves;
  p public.payments;
  d public.deals;
  v_of public.money_moves;
  v_account text;
begin
  select y.* into p from public.payments y join public.money_moves x on x.payment_id = y.id where x.id = p_id;
  select * into d from public.deals where id = p.deal_id for update; -- the deal first, as everywhere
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

create function public.cad(p numeric)
returns text
language sql
immutable
set search_path = ''
as $$ select 'CA$' || to_char(p, 'FM999,999,990.00'); $$;

-- it was sent (p_stripe), or why not (p_problem)
create function public.move_result(p_id uuid, p_stripe text, p_problem text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.money_moves;
  p public.payments;
  d public.deals;
begin
  select * into m from public.money_moves where id = p_id for update;
  if m.id is null or m.status <> 'waiting' then
    return;
  end if;
  select * into d from public.deals where id = m.deal_id;
  if p_stripe is null then
    update public.money_moves set problem = left(coalesce(p_problem, 'No answer'), 200) where id = p_id;
    if m.tries = 2 then
      perform public.push_team('Money didn''t go through', left(coalesce(d.title, 'A payment'), 80) || ' · ' || public.cad(m.amount),
        coalesce('/admin/deals/' || d.id, '/admin/deals'), 'money-' || m.id);
    end if;
    return;
  end if;
  update public.money_moves set status = 'sent', stripe_id = p_stripe, sent_at = now(), problem = null where id = p_id;
  select * into p from public.payments where id = m.payment_id;
  insert into public.money_log (kind, amount, payment_id, deal_id, stripe_id, test)
  values (case m.kind when 'take_back' then 'payout_back' else m.kind end, case m.kind when 'take_back' then m.amount else -m.amount end,
    m.payment_id, m.deal_id, p_stripe, m.test)
  on conflict (kind, stripe_id) do nothing;
  if m.kind = 'refund' and (d.id is null or d.status in ('cancelled', 'refunded')) and not exists (
    select 1 from public.money_moves where payment_id = p.id and kind = 'refund' and status = 'waiting') then
    update public.payments set status = 'refunded' where id = p.id;
  end if;

  -- tell them. Never in the way of the money itself.
  begin
    if m.kind = 'refund' then
      perform public.queue_push(p.client_id, 'client', public.cad(m.amount) || ' is on its way back to you',
        left(coalesce(d.title, 'Your payment'), 80) || ' · Banks take 5 to 10 business days', coalesce('/chats/' || d.id, '/orders'), 'refund-' || p.id, d.request_id, 'quotes');
      if d.status = 'completed' then
        perform public.queue_deal_email(d.id, 'client', 'refund', m.id::text,
          jsonb_build_object('amount', public.cad(m.amount), 'why', m.why, 'test', m.test));
      end if;
    else
      perform public.queue_push(d.shopper_id, 'shopper',
        public.cad(m.amount) || case when m.kind = 'payout' then ' is on its way to you' else ' was taken back' end,
        left(d.title, 80) || case when m.kind = 'take_back' then ' · The client got a refund'
          when m.why = 'item' then ' · Item price' else ' · Your pay' end,
        '/shopper/chats/' || d.id, 'pay-' || d.id, d.request_id, 'deals');
    end if;
  exception when others then
    raise warning 'push: %', sqlerrm;
  end;
end;
$$;

-- Stripe says a refund was made or bounced. One made by hand at Stripe is
-- written down too, so the app doesn't send that money again.
create function public.refund_seen(p_intent text, p_refund text, p_amount numeric, p_failed boolean, p_move uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
  m public.money_moves;
begin
  select * into p from public.payments where intent_id = p_intent for update;
  if p.id is null then
    return;
  end if;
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

-- the client went to their bank
create function public.dispute_seen(p_charge text, p_dispute text, p_amount numeric, p_state text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
begin
  select y.* into p from public.payments y join public.money_log l on l.payment_id = y.id
    where l.kind = 'charge' and l.stripe_id = p_charge for update of y;
  if p.id is null then
    raise exception 'No such charge'; -- maybe not written down yet: Stripe tells us again
  end if;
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
  update public.payments set disputed = nullif(p_state, 'won') where id = p.id;
  perform public.push_team(case p_state when 'open' then 'A client went to their bank' when 'won' then 'Bank dispute won' else 'Bank dispute lost' end,
    public.cad(p_amount) || case p_state when 'open' then ' · Answer it at Stripe. Payments on this deal are paused.' else '' end,
    coalesce('/admin/deals/' || p.deal_id, '/admin/deals'), 'dispute-' || p.id);
  if p_state = 'won' then
    perform public.plan_money(p.id);
  end if;
end;
$$;

-- the shopper's own bank said no
create function public.bank_said_no(p_account text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shopper public.shoppers;
begin
  select s.* into v_shopper from public.shoppers s join public.payout_accounts a on a.shopper_id = s.id where a.account_id = p_account;
  if v_shopper.id is not null then
    perform public.queue_push(v_shopper.id, 'shopper', 'Your bank didn''t take the payment', 'Check your bank details, and we''ll send it again.',
      '/shopper/profile/paid', 'bank', null, 'deals');
    perform public.push_team('A shopper''s bank said no', left(v_shopper.name, 60) || ' · They need to check their bank details', '/admin/accounts', 'bank-' || v_shopper.id);
  end if;
end;
$$;

-- ------------------------------------------------------------------
-- When we pay for the item
-- ------------------------------------------------------------------
-- since when this deal waits for us: not before the client's money is ready
create function public.waiting_to_buy(p_deal uuid)
returns interval
language sql
stable
security definer
set search_path = ''
as $$
  select now() - greatest(b.asked_at, p.ready_at)
  from public.deal_buyers b join public.deals d on d.id = b.deal_id left join public.payments p on p.deal_id = d.id
  where b.deal_id = p_deal and b.buyer = 'company' and b.asked_at is not null and b.paid_at is null and d.status = 'active' and d.stage = 'sourcing';
$$;

create function public.ask_to_pay(p_deal uuid, p_where text, p_price numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
  update public.deal_buyers set asked_at = coalesce(asked_at, now()), buy_where = v_where, buy_price = p_price where deal_id = p_deal;
  perform public.push_team('Pay the store', left(d.title, 80) || ' · ' || public.cad(p_price), '/admin/deals/' || p_deal, 'buy-' || p_deal);
end;
$$;

-- our team paid the store, or bought the shipping label
create function public.we_paid(p_deal uuid, p_what text, p_amount numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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

create function public.can_buy(p_deal uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select not d.luxury and public.waiting_to_buy(p_deal) >= interval '3 days'
    from public.deals d where d.id = p_deal and d.shopper_id = (select auth.uid())), false);
$$;

-- we took over 3 days: the shopper can buy it themselves after all
create function public.buy_it_myself(p_deal uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
  update public.deal_buyers set buyer = 'shopper' where deal_id = p_deal and paid_at is null;
end;
$$;

-- ------------------------------------------------------------------
-- When our team sees the receipt before it ships
-- ------------------------------------------------------------------
-- above the price limit, when the price paid is over 5% off the quote (or in
-- another currency, so it can't be compared), or after a strike
create function public.receipt_first(p_deal uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select d.pay_state is not null
      and not exists (select 1 from public.deal_receipts r where r.deal_id = d.id and r.status = 'approved')
      and (q.item_price > s.receipt_from or exists (
        select 1 from public.deal_receipts r where r.deal_id = d.id and ('price' = any (r.signs) or r.currency <> q.currency or r.status = 'strike')))
    from public.deals d join public.quotes q on q.id = d.quote_id cross join public.payment_settings s where d.id = p_deal), false);
$$;
-- the ones already at Checked
update public.deals set reviewing = true where status = 'active' and stage = 'checked' and not reviewing and public.receipt_first(id);

-- ------------------------------------------------------------------
-- The shipping receipt
-- ------------------------------------------------------------------
create function public.send_ship_receipt(p_deal uuid, p_paid numeric, p_currency text, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
begin
  select * into d from public.deals where id = p_deal for update;
  if d.id is null or d.shopper_id is distinct from (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if d.status not in ('active', 'completed') or d.stage < 'checked' then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  if exists (select 1 from public.deal_buyers where deal_id = p_deal and buyer = 'company') then
    raise exception 'We pay for shipping on this one.';
  end if;
  if p_paid is null or p_paid <= 0 or p_paid >= 1000000 then
    raise exception 'Add what shipping cost you.';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Pick the currency.';
  end if;
  if public.photo_deal(p_path) is distinct from p_deal or not exists (
    select 1 from storage.objects where bucket_id = 'receipts' and name = p_path) then
    raise exception 'The photo didn''t upload. Try again.';
  end if;
  insert into public.ship_receipts as r (deal_id, shopper_id, paid, currency, path)
  values (p_deal, d.shopper_id, p_paid, p_currency, p_path)
  on conflict (deal_id) do update
    set paid = excluded.paid, currency = excluded.currency, path = excluded.path, status = 'waiting', created_at = now(), decided_at = null, note = null
    where r.status <> 'approved';
  if not found then
    raise exception 'Our team already approved your shipping receipt.';
  end if;
end;
$$;

create function public.decide_ship_receipt(p_deal uuid, p_ok boolean, p_cad numeric default null, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.ship_receipts;
  d public.deals;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
  v_cad numeric;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  select * into d from public.deals where id = p_deal for update;
  select * into r from public.ship_receipts where deal_id = p_deal for update;
  if r.deal_id is null or r.status <> 'waiting' or p_ok is null then
    raise exception 'Already decided';
  end if;
  if p_ok then
    v_cad := coalesce(p_cad, case when r.currency = 'CAD' then r.paid end);
    if v_cad is null or v_cad <= 0 then
      raise exception 'Add what it comes to in CA$.';
    end if;
    update public.ship_receipts set status = 'approved', paid_cad = v_cad, decided_at = now() where deal_id = p_deal;
  else
    if char_length(coalesce(v_note, '')) < 5 then
      raise exception 'Tell the shopper why.';
    end if;
    update public.ship_receipts set status = 'again', note = v_note, decided_at = now() where deal_id = p_deal;
    perform public.queue_push(d.shopper_id, 'shopper', 'Send another shipping receipt', left(d.title, 80) || ' · Open the deal to see why',
      '/shopper/chats/' || d.id, 'receipt-' || d.id, d.request_id, 'deals');
  end if;
end;
$$;

-- ------------------------------------------------------------------
-- What our team sees about a deal's money
-- ------------------------------------------------------------------
create function public.deal_money(p_deal uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'item', p.item_price, 'shipping', p.shipping, 'fee', p.shopper_fee, 'disputed', p.disputed, 'test', p.test, 'status', p.status,
    'bank', exists (select 1 from public.payout_accounts a where a.shopper_id = p.shopper_id and a.test = coalesce(p.test, true) and a.status = 'ready'),
    'moves', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'why', m.why, 'amount', m.amount, 'status', m.status,
      'problem', m.problem, 'at', coalesce(m.sent_at, m.created_at)) order by m.created_at) from public.money_moves m
      where m.payment_id = p.id and m.status <> 'dropped'), '[]'))
  from public.payments p
  where public.is_admin() and p.deal_id = p_deal and p.status in ('paid', 'refunded')
  order by p.created_at desc limit 1;
$$;

-- try again now, not in a while
create function public.retry_money(p_deal uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  perform public.plan_deal(p_deal);
  -- 2 minutes: never while the last try could still be running
  update public.money_moves set next_at = now()
    where deal_id = p_deal and status = 'waiting' and next_at < now() + interval '1 day'
      and (tries = 0 or next_at - least(interval '10 minutes' * power(2, least(tries - 1, 8)), interval '1 day') < now() - interval '2 minutes');
end;
$$;

-- ------------------------------------------------------------------
-- Reminders
-- ------------------------------------------------------------------
create table public.nudges (key text primary key, at timestamptz not null default now()); -- each one goes once
alter table public.nudges enable row level security;
revoke all on public.nudges from public, anon, authenticated;
create function public.first_time(p_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.nudges (key) values (p_key) on conflict do nothing;
  return found;
end;
$$;

create function public.money_nudges()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  x record;
begin
  -- we still have to pay the store: our team after 1 and 2 days, the shopper after 3
  for x in
    select d.id, d.title, d.shopper_id, d.request_id, d.luxury, b.asked_at, public.waiting_to_buy(d.id) as wait
    from public.deals d join public.deal_buyers b on b.deal_id = d.id
    where d.status = 'active' and d.stage = 'sourcing' and b.buyer = 'company' and b.asked_at is not null and b.paid_at is null
  loop
    if x.wait >= interval '3 days' and not x.luxury then
      if public.first_time('buy3:' || x.id || x.asked_at) then
        perform public.queue_push(x.shopper_id, 'shopper', 'You can buy it yourself', left(x.title, 80) || ' · Or cancel, with no mark on your record',
          '/shopper/chats/' || x.id, 'buy-' || x.id, x.request_id, 'deals');
        perform public.push_team('3 days: the store isn''t paid', left(x.title, 80), '/admin/deals/' || x.id, 'buy-' || x.id);
      end if;
    elsif x.wait >= interval '1 day' and public.first_time('buy' || case when x.wait >= interval '2 days' then 2 else 1 end || ':' || x.id || x.asked_at) then
      perform public.push_team('Still to pay the store', left(x.title, 80) || ' · Waiting ' || case when x.wait >= interval '2 days' then '2 days' else '1 day' end,
        '/admin/deals/' || x.id, 'buy-' || x.id);
    end if;
  end loop;

  -- luxury deals never cancel by themselves: our team steps in
  for x in
    select d.id, d.title, s.name from public.deals d join public.shoppers s on s.id = d.shopper_id
    where d.status = 'active' and d.stage = 'accepted' and d.luxury and d.cancel_requested_at is null
      and greatest(d.moved_at, d.start_from) < now() - interval '3 days'
  loop
    if public.first_time('start:' || x.id) then
      perform public.push_team('Luxury deal not started', left(x.title, 80) || ' · with ' || left(x.name, 40), '/admin/deals/' || x.id, 'start-' || x.id);
    end if;
  end loop;

  -- a receipt waiting for us for a day
  for x in
    select r.id::text as key, d.id, d.title from public.deal_receipts r join public.deals d on d.id = r.deal_id
      where r.status = 'waiting' and r.created_at < now() - interval '1 day' and d.status in ('active', 'completed')
    union all
    select 'ship' || r.deal_id || r.created_at, d.id, d.title from public.ship_receipts r join public.deals d on d.id = r.deal_id
      where r.status = 'waiting' and r.created_at < now() - interval '1 day' and d.status in ('active', 'completed')
  loop
    if public.first_time('receipt:' || x.key) then
      perform public.push_team('Receipt still to check', left(x.title, 80) || ' · The shopper waits for their money', '/admin/deals/' || x.id, 'receipt-' || x.id);
    end if;
  end loop;

  -- the client waits over 2 days for our check
  for x in
    select d.id, d.title, d.client_id, d.request_id from public.deals d
    where d.status = 'active' and d.reviewing and d.moved_at < now() - interval '2 days' and coalesce(public.is_daytime(d.client_id), true)
  loop
    if public.queue_deal_email(x.id, 'client', 'slow_check', x.id::text) then
      perform public.queue_push(x.client_id, 'client', 'This is taking a little longer', left(x.title, 80) || ' · Your money is safe',
        '/chats/' || x.id, 'order-' || x.id, x.request_id, 'quotes');
    end if;
  end loop;

  -- there's money for a shopper, but no bank account to send it to
  for x in
    select distinct on (d.shopper_id) d.shopper_id, m.id from public.money_moves m join public.deals d on d.id = m.deal_id
    where m.kind = 'payout' and m.status = 'waiting' and m.tries = 0 and not exists (
      select 1 from public.payout_accounts a where a.shopper_id = d.shopper_id and a.test = m.test and a.status = 'ready')
  loop
    if public.first_time('bank:' || x.id) then
      perform public.queue_push(x.shopper_id, 'shopper', 'Add your bank details to get paid', 'Your money is waiting for you.', '/shopper/profile/paid', 'bank', null, 'deals');
    end if;
  end loop;
end;
$$;

-- ------------------------------------------------------------------
-- The same functions as before, with the changes for the above
-- ------------------------------------------------------------------
drop function public.decide_receipt(uuid, text, text);
drop function public.resolve_escalation(uuid, boolean, text);
drop function public.resolve_report(uuid, text, numeric, text);

CREATE OR REPLACE FUNCTION public.send_receipt(p_deal uuid, p_bought text, p_paid numeric, p_currency text, p_files jsonb, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  d public.deals;
  q public.quotes;
  v_last text;
  v_files jsonb;
  v_signs text[] := '{}';
begin
  select * into d from public.deals where id = p_deal for update;
  if not found or d.shopper_id <> (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  select status into v_last from public.deal_receipts where deal_id = p_deal order by created_at desc limit 1;
  if d.status not in ('active', 'completed') then
    raise exception 'This deal is closed';
  end if;
  if (v_last is null or v_last not in ('again', 'strike')) and (d.stage <> 'sourcing' or v_last is not null) then
    raise exception '%', case when v_last is null then 'Move the deal to Sourcing first.' else 'You already sent the receipt.' end;
  end if;
  if v_last is null and exists (select 1 from public.deal_buyers where deal_id = p_deal and buyer = 'company' and paid_at is null) then
    raise exception 'We haven''t paid for this one yet. Tell our team where to buy it first.';
  end if;
  if p_bought is null or p_bought not in ('store', 'online', 'private') then
    raise exception 'Pick where you bought it.';
  end if;
  if p_paid is null or p_paid <= 0 or p_paid >= 1000000000 then
    raise exception 'Add the item price you paid.';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Pick the currency.';
  end if;
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) not between 1 and 6 then
    raise exception 'Add 1 to 6 photos or files.';
  end if;

  -- only files really uploaded to this deal's folder, and only what we know
  select jsonb_agg(jsonb_build_object(
      'path', o.name, 'kind', f ->> 'kind', 'live', coalesce(f ->> 'live', '') = 'true',
      'hash', substring(f ->> 'hash' from '^[0-9a-f]{64}$'), 'etag', o.metadata ->> 'eTag', 'mark', left(f ->> 'mark', 40)))
    into v_files
    from jsonb_array_elements(p_files) f
    join storage.objects o on o.bucket_id = 'receipts' and o.name = f ->> 'path' and public.photo_deal(o.name) = p_deal
    where f ->> 'kind' in ('receipt', 'piece');
  if coalesce(jsonb_array_length(v_files), 0) <> jsonb_array_length(p_files) then
    raise exception 'A photo didn''t upload. Try again.';
  end if;
  if not v_files @> '[{"kind": "receipt"}]' then
    raise exception 'Add the receipt.';
  end if;
  if p_bought <> 'store' and not v_files @> '[{"kind": "piece"}]' then
    raise exception 'Add a photo of the piece.';
  end if;

  select * into q from public.quotes where id = d.quote_id;
  if p_currency = q.currency and abs(p_paid - q.item_price) > q.item_price * 0.05 then
    v_signs := v_signs || 'price'::text;
  end if;
  if exists (
    select 1 from public.deal_receipts r, jsonb_array_elements(r.files) old_f, jsonb_array_elements(v_files) f
    where r.deal_id <> p_deal and (old_f ->> 'hash' = f ->> 'hash' or old_f ->> 'etag' = f ->> 'etag')
  ) then
    v_signs := v_signs || 'same_file'::text;
  end if;
  if exists (select 1 from jsonb_array_elements(v_files) f where f ->> 'mark' <> '') then
    v_signs := v_signs || 'edited'::text;
  end if;
  if v_files @> jsonb_build_array(jsonb_build_object('kind', case when p_bought = 'store' then 'receipt' else 'piece' end, 'live', false)) then
    v_signs := v_signs || 'not_live'::text;
  end if;

  insert into public.deal_receipts (deal_id, shopper_id, bought, paid, currency, files, signs, reason)
  values (p_deal, d.shopper_id, p_bought, p_paid, p_currency, v_files, v_signs,
    case when 'price' = any (v_signs) then nullif(left(btrim(coalesce(p_reason, '')), 200), '') end);
  if d.status = 'active' and d.stage = 'sourcing' then
    perform public.set_deal_stage(p_deal, 'checked');
  elsif d.status = 'active' and d.stage = 'checked' then
    update public.deals set reviewing = true where id = p_deal and not reviewing and public.receipt_first(p_deal);
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.start_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  new.reviewing := new.stage = 'checked' and new.status = 'active'
    and public.receipt_first(new.id);
  return new;
end;
$$;

CREATE OR REPLACE FUNCTION public.need_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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
  -- it can't leave before our team has seen the receipt, when it has to
  if new.stage >= 'shipped' and old.stage < 'shipped' and public.receipt_first(new.id) then
    raise exception 'Waiting for our team to check your receipt. You can ship after that.';
  end if;
  return new;
end;
$$;

CREATE OR REPLACE FUNCTION public.deal_address(p_deal uuid, p_team boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  d public.deals;
  v_me uuid := (select auth.uid());
  v_address jsonb;
  v_place jsonb;
begin
  select * into d from public.deals where id = p_deal;
  select a.address into v_address from public.deal_addresses a where a.deal_id = p_deal;
  if v_address is null or v_me is null then
    return null;
  end if;
  if p_team then
    return case when public.is_admin() then v_address end;
  end if;
  if v_me is distinct from d.client_id and v_me is distinct from d.shopper_id then
    return null;
  end if;

  v_place := jsonb_build_object('city', v_address -> 'city', 'country', v_address -> 'country');
  if d.status <> 'active' or d.stage >= 'delivered' then
    return v_place;
  end if;
  if v_me = d.client_id then
    return v_address;
  end if;
  if public.receipt_first(p_deal) then
    return v_place || jsonb_build_object('waiting', 'approved');
  end if;
  if d.stage < 'checked' then
    return v_place || jsonb_build_object('waiting', 'checked');
  end if;
  return v_address;
end;
$$;

CREATE OR REPLACE FUNCTION public.decide_receipt(p_id uuid, p_decision text, p_note text DEFAULT NULL::text, p_cad numeric DEFAULT NULL::numeric, p_cancel boolean DEFAULT false, p_fraud boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  r public.deal_receipts;
  d public.deals;
  v_cad numeric;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if p_decision is null or p_decision not in ('approved', 'again', 'strike') then
    raise exception 'Pick an answer.';
  end if;
  -- the deal first, as everywhere
  perform 1 from public.deals x join public.deal_receipts y on y.deal_id = x.id where y.id = p_id for update of x;
  select * into r from public.deal_receipts where id = p_id for update;
  if not found or r.status <> 'waiting' then
    raise exception 'Already decided';
  end if;
  if p_decision <> 'approved' and char_length(coalesce(v_note, '')) < 5 then
    raise exception 'Tell the shopper why.';
  end if;
  select * into d from public.deals where id = r.deal_id;
  if p_decision = 'approved' then
    v_cad := coalesce(p_cad, case when r.currency = 'CAD' then r.paid end);
    if d.pay_state is not null and coalesce(v_cad, 0) <= 0 and not exists (
      select 1 from public.deal_buyers where deal_id = d.id and buyer = 'company') then
      raise exception 'Add what it comes to in CA$.';
    end if;
  end if;
  update public.deal_receipts set status = p_decision, note = v_note, paid_cad = v_cad, decided_at = now() where id = p_id;
  if p_decision = 'strike' then
    perform public.add_strike(r.shopper_id, 'shopper', 'Receipt for ' || left(d.title, 80) || ': ' || v_note, r.deal_id, p_fraud);
    -- before it ships our team can also end the deal. The client isn't told about a strike.
    if p_cancel and d.status = 'active' and d.stage < 'shipped' then
      insert into public.messages (deal_id, sender_id, kind, body)
      values (d.id, null, 'system', 'Deal cancelled: our team couldn''t confirm the purchase. ' || public.refund_words(d, false));
      update public.deals set status = 'cancelled', end_reason = 'receipt', ended_by = (select auth.uid()), closed_at = now(),
          cancel_request_reason = null, cancel_requested_at = null
        where id = d.id;
    elsif d.status = 'active' and d.stage = 'checked' then
      update public.deals set reviewing = true where id = d.id and not reviewing and public.receipt_first(d.id); -- a new one is needed first
    end if;
  elsif p_decision = 'again' and d.status in ('active', 'completed') then
    perform public.queue_push(r.shopper_id, 'shopper', 'Send another receipt', left(d.title, 80) || ' · Open the deal to see why',
      '/shopper/chats/' || d.id, 'receipt-' || d.id, d.request_id, 'deals');
  end if;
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
    -- no mark when we took over 3 days to pay for it
    if p_reason = 'cant_get' and coalesce(public.waiting_to_buy(p_deal) < interval '3 days', true) then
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

CREATE OR REPLACE FUNCTION public.answer_cancel(p_deal uuid, p_accept boolean, p_reason text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_deal public.deals;
  v_me uuid := (select auth.uid());
  v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or (v_deal.shopper_id <> v_me and not public.is_trusted()) then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' or v_deal.cancel_requested_at is null then
    raise exception 'There''s no cancel request to answer';
  end if;

  if p_accept then
    insert into public.messages (deal_id, sender_id, kind, body)
    values (p_deal, null, 'system', 'The shopper agreed to cancel. Deal cancelled. ' ||
      public.refund_words(v_deal, public.client_covers_fee(v_deal, v_deal.cancel_request_reason, true)));
    update public.deals
      set status = 'cancelled', end_reason = v_deal.cancel_request_reason, ended_by = v_me, closed_at = now(),
          cancel_request_reason = null, cancel_requested_at = null
      where id = p_deal;
  else
    if p_reason is null or p_reason not in ('already_bought', 'already_checked', 'other') then
      raise exception 'Choose a reason for declining';
    end if;
    update public.deals
      set cancel_request_reason = null, cancel_requested_at = null, cancel_declined_at = now()
      where id = p_deal;
    insert into public.messages (deal_id, sender_id, kind, body)
    values (p_deal, null, 'system',
      'The shopper declined the cancel request: ' || public.reason_label(p_reason) || '.' ||
      coalesce(' "' || v_note || '"', '') || ' The deal carries on.');
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.auto_cancel_requests()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_deal public.deals;
  v_fee boolean;
  v_count integer := 0;
begin
  for v_deal in
    select * from public.deals
    where status = 'active'
      and cancel_requested_at < now() - interval '24 hours'
    for update skip locked
  loop
    v_fee := public.client_covers_fee(v_deal, v_deal.cancel_request_reason, false);
    insert into public.messages (deal_id, sender_id, kind, body)
    values (v_deal.id, null, 'system',
      'Deal cancelled: the shopper didn''t answer the cancel request within 24 hours. ' || case when v_deal.pay_state is null
        then 'If it was paid for, the client gets a full refund.' else public.refund_words(v_deal, v_fee) end);
    update public.deals
      set status = 'cancelled', end_reason = v_deal.cancel_request_reason, closed_at = now(),
          cancel_request_reason = null, cancel_requested_at = null
      where id = v_deal.id;
    begin
      perform public.queue_deal_email(v_deal.id, 'client', 'cancel_unanswered', v_deal.id::text, jsonb_build_object('fee', v_fee));
      perform public.queue_deal_email(v_deal.id, 'shopper', 'cancel_unanswered', v_deal.id::text);
    exception when others then
      raise warning 'email: %', sqlerrm;
    end;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

CREATE OR REPLACE FUNCTION public.resolve_escalation(p_deal uuid, p_cancel boolean, p_note text DEFAULT NULL::text, p_changed_mind boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_deal public.deals;
  v_reason text := case when p_changed_mind then 'changed_mind' else 'admin' end;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
begin
  if not public.is_trusted() then
    raise exception 'Not allowed';
  end if;
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or v_deal.escalated_at is null or v_deal.escalation_done_at is not null then
    raise exception 'There''s no review waiting on this deal';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal has already ended';
  end if;

  if p_cancel then
    insert into public.messages (deal_id, sender_id, kind, body)
    values (p_deal, null, 'system',
      'Our team reviewed it: deal cancelled. ' || public.refund_words(v_deal, public.client_covers_fee(v_deal, v_reason, true)) || coalesce(' "' || v_note || '"', ''));
    update public.deals
      set escalation_done_at = now(), status = 'cancelled', end_reason = v_reason,
          ended_by = (select auth.uid()), closed_at = now()
      where id = p_deal;
  else
    insert into public.messages (deal_id, sender_id, kind, body)
    values (p_deal, null, 'system',
      'Our team reviewed it: the deal carries on.' || coalesce(' "' || v_note || '"', ''));
    update public.deals set escalation_done_at = now() where id = p_deal;
  end if;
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

  if p_outcome = 'part_refunded' and p_amount >= (select p.total from public.payments p where p.deal_id = v_deal.id and p.status = 'paid') then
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

CREATE OR REPLACE FUNCTION public.email_ended()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_kind text := case when new.status = 'completed' then 'done' else 'ended' end;
  v_more jsonb := jsonb_build_object(
    'by', case auth.uid() when new.client_id then 'client' when new.shopper_id then 'shopper' else 'admin' end,
    'reason', new.end_reason,
    'agreed', old.cancel_requested_at is not null and auth.uid() = new.shopper_id,
    'reviewed', old.payout_hold,
    'fee', new.status = 'cancelled' and public.client_covers_fee(old, new.end_reason, new.ended_by is not null));
begin
  if auth.uid() is null then
    return null;
  end if;
  if v_kind = 'done' or auth.uid() is distinct from new.client_id then
    perform public.queue_deal_email(new.id, 'client', v_kind, new.id::text, v_more);
  end if;
  perform public.queue_deal_email(new.id, 'shopper', v_kind, new.id::text, v_more);
  return null;
exception when others then
  raise warning 'email: %', sqlerrm; -- never stop the ending itself
  return null;
end;
$$;

CREATE OR REPLACE FUNCTION public.receipts_wanted(p_shopper uuid)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select (select count(*) from public.deals d
  where d.shopper_id = p_shopper and d.status in ('active', 'completed')
    and (select r.status from public.deal_receipts r where r.deal_id = d.id order by r.created_at desc limit 1) in ('again', 'strike'))
    + (select count(*) from public.ship_receipts r join public.deals d on d.id = r.deal_id
      where r.shopper_id = p_shopper and r.status = 'again' and d.status in ('active', 'completed'));
$$;

CREATE OR REPLACE FUNCTION public.team_counts()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select jsonb_build_object(
    'reports',
    (select count(*) from public.deal_reports where status = 'open')
    + (select count(*) from public.chat_flags where status = 'open')
    + (select count(*) from public.strikes where appeal_status = 'open'),
    'reviews',
    (select count(*) from public.deals where status = 'active' and escalated_at is not null and escalation_done_at is null)
    + (select count(*) from public.requests where status = 'review')
    + (select count(distinct f.request_id) from public.request_flags f join public.requests r on r.id = f.request_id
        where f.status = 'open' and r.status in ('open', 'quoted', 'accepted')),
    -- people applying to be a shopper, and shoppers asking to be vetted
    'accounts',
    (select count(*) from public.shoppers where not vetted and vetting_applied_at is not null)
    + (select count(*) from public.shopper_applications where status = 'waiting'),
    -- deals that stopped moving, or with a receipt to check
    'stuck', (select count(*) from public.deals d where public.is_stuck(d)
      or exists (select 1 from public.deal_receipts r where r.deal_id = d.id and r.status = 'waiting')
      or exists (select 1 from public.ship_receipts r where r.deal_id = d.id and r.status = 'waiting' and d.status in ('active', 'completed'))
      or exists (select 1 from public.money_moves m where m.deal_id = d.id and m.status = 'failed')
      or public.waiting_to_buy(d.id) is not null),
    'emails', (select count(*) from public.email_jobs where status = 'failed'),
    'support', (select count(*) from public.support_chats where waiting_since is not null)
  );
$$;

CREATE OR REPLACE FUNCTION public.run_deal_timers()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  begin perform public.last_reminders(); exception when others then raise warning 'last_reminders: %', sqlerrm; end;
  begin perform public.cancel_unstarted(); exception when others then raise warning 'cancel_unstarted: %', sqlerrm; end;
  begin perform public.deal_nudges(); exception when others then raise warning 'deal_nudges: %', sqlerrm; end;
  begin perform public.money_nudges(); exception when others then raise warning 'money_nudges: %', sqlerrm; end;
  begin perform public.request_timers(); exception when others then raise warning 'request_timers: %', sqlerrm; end;
  begin perform public.retry_emails(); exception when others then raise warning 'retry_emails: %', sqlerrm; end;
end;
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
    or public.waiting_to_buy(p_deal) is not null;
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
    when j.kind in ('start_last', 'stuck', 'admin_stuck', 'cancel_ask', 'arrived_last', 'delivered', 'shipped', 'slow_check') then exists (
      select 1 from public.deals d
      where d.id = j.deal_id and case j.kind
        when 'start_last' then d.status = 'active' and d.stage = 'accepted'
        when 'cancel_ask' then d.status = 'active' and d.cancel_requested_at is not null
        when 'arrived_last' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'delivered' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'slow_check' then d.status = 'active' and d.reviewing
        when 'shipped' then d.tracking is not distinct from (j.data ->> 'tracking')
        else d.status = 'active' and d.stage::text = j.data ->> 'stage' and d.cancel_requested_at is null
          and (d.escalated_at is null or d.escalation_done_at is not null)
      end)
    else true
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
      then ' Check your piece, then tap Item arrived to rate and finish. It finishes by itself in 3 days unless a problem is reported.'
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
  where t.name = 'start' and d.stage = 'accepted' and d.cancel_requested_at is null
    and greatest(d.moved_at, d.start_from) < now() - t.wait -- not before the money is ready
  union all
  select d.shopper_id, 'shopper', 'deals', 'stuck', 'stuck:' || d.id || extract(epoch from d.moved_at)::bigint, 'Any update?',
    d.item || ' · ' || d.client || ' is waiting. Move it on, or send a message', '/shopper/chats/' || d.id, 'order-' || d.id, d.request_id, d.avatar_url
  from d, t
  where t.name = 'stuck' and d.stage in ('sourcing', 'checked') and d.cancel_requested_at is null and d.moved_at < now() - t.wait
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

-- ------------------------------------------------------------------
-- Who can call what
-- ------------------------------------------------------------------
revoke execute on function
  public.receipt_first(uuid), public.client_covers_fee(public.deals, text, boolean), public.refund_words(public.deals, boolean), public.plan_money(uuid), public.plan_deal(uuid),
  public.plan_all(), public.plan_on_deal(), public.plan_on_proof(), public.plan_on_payment(), public.due_moves(boolean), public.take_move(uuid),
  public.cad(numeric), public.move_result(uuid, text, text), public.refund_seen(text, text, numeric, boolean, uuid),
  public.dispute_seen(text, text, numeric, text), public.bank_said_no(text), public.waiting_to_buy(uuid), public.ask_to_pay(uuid, text, numeric),
  public.we_paid(uuid, text, numeric), public.buy_it_myself(uuid), public.can_buy(uuid), public.send_ship_receipt(uuid, numeric, text, text),
  public.decide_ship_receipt(uuid, boolean, numeric, text), public.deal_money(uuid), public.retry_money(uuid), public.first_time(text),
  public.money_nudges(), public.decide_receipt(uuid, text, text, numeric, boolean, boolean), public.resolve_escalation(uuid, boolean, text, boolean),
  public.resolve_report(uuid, text, numeric, text, boolean)
  from public, anon, authenticated;
grant execute on function
  public.ask_to_pay(uuid, text, numeric), public.we_paid(uuid, text, numeric), public.buy_it_myself(uuid), public.can_buy(uuid),
  public.send_ship_receipt(uuid, numeric, text, text), public.decide_ship_receipt(uuid, boolean, numeric, text), public.deal_money(uuid),
  public.retry_money(uuid), public.decide_receipt(uuid, text, text, numeric, boolean, boolean),
  public.resolve_escalation(uuid, boolean, text, boolean), public.resolve_report(uuid, text, numeric, text, boolean)
  to authenticated;
grant execute on function
  public.due_moves(boolean), public.take_move(uuid), public.move_result(uuid, text, text),
  public.refund_seen(text, text, numeric, boolean, uuid), public.dispute_seen(text, text, numeric, text), public.bank_said_no(text)
  to service_role;

-- test deals that are already running or finished
select public.plan_all();
