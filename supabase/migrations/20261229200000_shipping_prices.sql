-- HEIS, 26 Dec 2026: a realistic shipping price from the start, so nobody
-- loses money on it. The shopper picks a parcel size and we suggest a price.
-- When our label still costs more than the quote, we cover a few dollars and
-- the rest comes off the shopper's fee, once they agree. The client never pays more.

-- ------------------------------------------------------------------
-- Suggested prices, in CA$. Our team edits them in the admin app.
-- ------------------------------------------------------------------
create table public.ship_prices (
  parcel text not null check (parcel in ('small', 'shoebox', 'large')),
  area text not null check (area in ('home', 'us_ca', 'world')), -- same country, between Canada and the US, anywhere else
  price numeric(12,2) not null check (price > 0 and price <= 2000),
  estimate boolean not null default true, -- our starting guess, until our team saves its own price
  primary key (parcel, area)
);
insert into public.ship_prices (parcel, area, price) values
  ('small', 'home', 28), ('shoebox', 'home', 35), ('large', 'home', 50),
  ('small', 'us_ca', 35), ('shoebox', 'us_ca', 45), ('large', 'us_ca', 65),
  ('small', 'world', 60), ('shoebox', 'world', 90), ('large', 'world', 150);
alter table public.ship_prices enable row level security;
revoke all on public.ship_prices from public, anon, authenticated;
grant select, update on public.ship_prices to authenticated;
create policy "ship prices: signed in read" on public.ship_prices for select to authenticated using (true);
create policy "ship prices: admin edits" on public.ship_prices for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- A deal our team froze (after fraud): no pay, no store payment and no label
-- until we decide. Cancelling it still refunds the client.
alter table public.deals add column if not exists frozen_at timestamptz;
drop trigger deals_plan_money on public.deals;
create trigger deals_plan_money after update of status, stage, payout_hold, frozen_at on public.deals
  for each row when (new.pay_state = 'paid' and (old.status is distinct from new.status or old.stage is distinct from new.stage
    or old.payout_hold is distinct from new.payout_hold or old.frozen_at is distinct from new.frozen_at))
  execute function public.plan_on_deal();

-- what the shopper picked when quoting
alter table public.quotes add column parcel text check (parcel in ('small', 'shoebox', 'large'));

-- ------------------------------------------------------------------
-- A label that costs more than the quote
-- ------------------------------------------------------------------
alter table public.payment_settings add column label_cover numeric not null default 5; -- we cover up to this much per label
alter table public.deal_buyers
  add column extra_cost numeric(12,2) check (extra_cost > 0), -- the label price the shopper was asked about
  add column extra_state text check (extra_state in ('asked', 'agreed', 'declined')),
  add column extra_note text check (char_length(extra_note) <= 300), -- the cheaper way they know
  add column ship_extra numeric(12,2) not null default 0 check (ship_extra >= 0); -- what comes off their fee

-- the numbers behind it, for our team and this deal's shopper
create function public.label_terms(p_deal uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('quoted', p.shipping, 'cover', s.label_cover, 'pay', round(p.shopper_fee * s.company_share, 2))
  from public.payments p join public.deals d on d.id = p.deal_id cross join public.payment_settings s
  where p.deal_id = p_deal and p.status = 'paid' and (public.is_admin() or d.shopper_id = (select auth.uid()));
$$;

-- our team asks the shopper before it comes off their fee
create function public.ask_extra(p_deal uuid, p_cost numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
  t jsonb;
  v_off numeric;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  select * into d from public.deals where id = p_deal for update;
  if d.id is null or not public.label_missing(p_deal) or d.reviewing or d.frozen_at is not null or not exists (
    select 1 from public.deal_buyers where deal_id = p_deal and pack_at is not null) then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  t := public.label_terms(p_deal);
  v_off := round(p_cost, 2) - (t ->> 'quoted')::numeric - (t ->> 'cover')::numeric;
  if coalesce(v_off, 0) <= 0 then
    raise exception 'No need to ask: we cover this one.';
  end if;
  if v_off > (t ->> 'pay')::numeric then
    raise exception 'Their pay can''t cover that. Find a cheaper label, or cover it ourselves.';
  end if;
  update public.deal_buyers set extra_cost = round(p_cost, 2), extra_state = 'asked', extra_note = null where deal_id = p_deal;
  update public.deals set moved_at = now() where id = p_deal; -- their time to answer starts now
  perform public.queue_push(d.shopper_id, 'shopper', 'Your shipping label costs more', left(d.title, 80) || ' · ' || public.cad(v_off) || ' would come off your pay. Open it to answer.',
    '/shopper/chats/' || d.id, 'label-' || d.id, d.request_id, 'deals');
  perform public.queue_deal_email(p_deal, 'shopper', 'label_extra', p_deal || ':' || extract(epoch from now())::bigint,
    jsonb_build_object('cost', public.cad(round(p_cost, 2)), 'quoted', public.cad((t ->> 'quoted')::numeric), 'cover', public.cad((t ->> 'cover')::numeric), 'off', public.cad(v_off)));
end;
$$;

create function public.answer_extra(p_deal uuid, p_ok boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
begin
  select * into d from public.deals where id = p_deal for update;
  if d.id is null or d.shopper_id is distinct from (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if p_ok is null then
    raise exception 'Pick an answer.';
  end if;
  if not p_ok and char_length(coalesce(v_note, '')) < 5 then
    raise exception 'Tell us a cheaper way to send it.';
  end if;
  update public.deal_buyers set extra_state = case when p_ok then 'agreed' else 'declined' end, extra_note = case when p_ok then null else v_note end
    where deal_id = p_deal and extra_state = 'asked' and public.label_missing(p_deal);
  if not found then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  perform public.push_team(case when p_ok then 'Agreed: send the label' else 'The shopper knows a cheaper way' end, left(d.title, 80), '/admin/deals/' || p_deal, 'label-' || p_deal);
end;
$$;

CREATE OR REPLACE FUNCTION public.needs_label(p_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select public.label_missing(p_deal) and exists (select 1 from public.deal_buyers where deal_id = p_deal and pack_at is not null and extra_state is distinct from 'asked')
    and not exists (select 1 from public.deals where id = p_deal and frozen_at is not null);
$$;

CREATE OR REPLACE FUNCTION public.waiting_to_buy(p_deal uuid)
 RETURNS interval
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select now() - greatest(b.asked_at, p.ready_at, (select max(x.ready_at) from public.payments x where x.extra_of = p.id and x.status = 'paid' and x.problem is null))
  from public.deal_buyers b join public.deals d on d.id = b.deal_id left join public.payments p on p.deal_id = d.id
  where b.deal_id = p_deal and b.buyer = 'company' and b.asked_at is not null and b.paid_at is null and d.status = 'active' and d.stage = 'sourcing' and d.frozen_at is null;
$$;

CREATE OR REPLACE FUNCTION public.send_parcel(p_deal uuid, p_l numeric, p_w numeric, p_h numeric, p_kg numeric, p_from text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  d public.deals;
  v_from text := btrim(coalesce(p_from, ''));
  v_new boolean;
begin
  select * into d from public.deals where id = p_deal for update;
  if d.id is null or d.shopper_id is distinct from (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if not public.label_missing(p_deal) or d.reviewing then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  if coalesce(p_l, 0) not between 1 and 300 or coalesce(p_w, 0) not between 1 and 300 or coalesce(p_h, 0) not between 1 and 300 then
    raise exception 'Check the size: each side in cm, 1 to 300.';
  end if;
  if coalesce(p_kg, 0) not between 0.01 and 70 then
    raise exception 'Check the weight in kg, up to 70.';
  end if;
  if char_length(v_from) not between 10 and 300 then
    raise exception 'Add the full address it ships from.';
  end if;
  select pack_at is null into v_new from public.deal_buyers where deal_id = p_deal;
  update public.deal_buyers set pack_l = p_l, pack_w = p_w, pack_h = p_h, pack_kg = p_kg, pack_from = v_from, pack_at = now(), extra_cost = null, extra_state = null, extra_note = null where deal_id = p_deal;
  perform public.push_team(case when v_new then 'Send the shipping label' else 'Parcel details changed' end, left(d.title, 80), '/admin/deals/' || p_deal, 'label-' || p_deal);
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
    elsif d.payout_hold or d.frozen_at is not null then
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
          + round(p.shopper_fee * case when v_mine then s.shopper_share else s.company_share end, 2)
          - case when v_mine then 0 else b.ship_extra end; -- a dearer label they agreed to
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
    if v_account is null or d.payout_hold or (d.frozen_at is not null and d.status in ('active', 'completed')) then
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
  if d.frozen_at is not null then
    raise exception 'This deal is frozen. Decide on it first.';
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
    perform public.queue_push(d.shopper_id, 'shopper', 'We paid the store', left(d.title, 80) || ' · Get the piece, then send the receipt',
      '/shopper/chats/' || d.id, 'buy-' || d.id, d.request_id, 'deals');
    perform public.queue_deal_email(p_deal, 'shopper', 'store_paid', p_deal::text, jsonb_build_object('store', left(b.buy_where, 80), 'amount', public.cad(p_amount)));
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

CREATE OR REPLACE FUNCTION public.move_result(p_id uuid, p_stripe text, p_problem text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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
      if m.kind = 'payout' then
        perform public.queue_deal_email(d.id, 'shopper', 'paid', m.id::text,
          jsonb_build_object('amount', public.cad(m.amount), 'why', m.why, 'test', m.test));
      end if;
    end if;
  exception when others then
    raise warning 'push: %', sqlerrm;
  end;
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
    when j.kind in ('start_last', 'stuck', 'admin_stuck', 'cancel_ask', 'arrived_last', 'delivered', 'shipped', 'slow_check', 'price_ask', 'label', 'store_paid', 'label_extra') then exists (
      select 1 from public.deals d
      where d.id = j.deal_id and case j.kind
        when 'start_last' then d.status = 'active' and d.stage = 'accepted'
        when 'cancel_ask' then d.status = 'active' and d.cancel_requested_at is not null
        when 'arrived_last' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'delivered' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'label' then d.status = 'active' and d.stage = 'checked'
        when 'label_extra' then exists (select 1 from public.deal_buyers b where b.deal_id = d.id and b.extra_state = 'asked')
        when 'store_paid' then d.status = 'active' and d.stage = 'sourcing'
        when 'price_ask' then public.price_waiting(d.id)
        when 'slow_check' then d.status = 'active' and d.reviewing
        when 'shipped' then d.tracking is not distinct from (j.data ->> 'tracking')
        else d.status = 'active' and d.stage::text = j.data ->> 'stage' and d.cancel_requested_at is null
          and (d.escalated_at is null or d.escalation_done_at is not null)
      end)
    else true
  end;
$$;

drop function public.send_label(uuid, numeric, text, text, text);
CREATE OR REPLACE FUNCTION public.send_label(p_deal uuid, p_amount numeric, p_courier text, p_tracking text, p_path text, p_cover boolean default false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_over numeric;
  d public.deals;
  b public.deal_buyers;
  p public.payments;
  v_courier text := regexp_replace(btrim(coalesce(p_courier, '')), '\s+', ' ', 'g');
  v_tracking text := upper(regexp_replace(coalesce(p_tracking, ''), '\s', '', 'g'));
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  select * into d from public.deals where id = p_deal for update;
  select * into b from public.deal_buyers where deal_id = p_deal for update;
  select * into p from public.payments where deal_id = p_deal and status = 'paid';
  if b.buyer is distinct from 'company' or p.id is null or d.status <> 'active' or d.stage <> 'checked' then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  if d.reviewing then
    raise exception 'Approve the receipt first.';
  end if;
  if b.pack_at is null then
    raise exception 'The shopper hasn''t sent the parcel''s size yet.';
  end if;
  if b.label is null and coalesce(p_amount, 0) <= 0 then
    raise exception 'Add what the label cost.';
  end if;
  if d.frozen_at is not null then
    raise exception 'This deal is frozen. Decide on it first.';
  end if;
  if b.label is null then
    -- dearer than the quote: the shopper agreed to this price, or we cover all of it
    v_over := round(p_amount, 2) - p.shipping - (select label_cover from public.payment_settings);
    if v_over > 0 and not coalesce(p_cover, false) and (b.extra_state is distinct from 'agreed' or round(p_amount, 2) > b.extra_cost) then
      raise exception 'It costs more than the quote. Ask the shopper first, or cover it ourselves.';
    end if;
  end if;
  if v_courier !~ '^[[:alpha:]][[:alpha:] &''-]{1,29}$' then
    raise exception 'Add the courier''s name, letters only.';
  end if;
  if v_tracking !~ '^[A-Z0-9-]{6,40}$' or v_tracking !~ '\d' then
    raise exception 'Check the tracking number: 6 to 40 letters and numbers.';
  end if;
  if public.photo_deal(p_path) is distinct from p_deal or not exists (
    select 1 from storage.objects where bucket_id = 'receipts' and name = p_path) then
    raise exception 'The label didn''t upload. Try again.';
  end if;
  if b.label is null then
    insert into public.money_log (kind, amount, payment_id, deal_id, test, note)
    values ('other', -p_amount, p.id, p_deal, coalesce(p.test, true), 'Shipping label');
  end if;
  update public.deal_buyers set label = coalesce(label, p_amount), ship_extra = case when b.label is not null then ship_extra when coalesce(p_cover, false) then 0 else greatest(v_over, 0) end, label_path = p_path, label_courier = v_courier, label_tracking = v_tracking, label_at = now()
    where deal_id = p_deal;
  update public.deals set moved_at = now() where id = p_deal; -- the shopper's time starts now
  perform public.queue_push(d.shopper_id, 'shopper', 'Your shipping label is ready', left(d.title, 80) || ' · Print it and send the parcel',
    '/shopper/chats/' || d.id, 'label-' || d.id, d.request_id, 'deals');
  perform public.queue_deal_email(p_deal, 'shopper', 'label', p_deal || ':' || extract(epoch from now())::bigint,
    jsonb_build_object('courier', v_courier, 'tracking', v_tracking));
end;
$$;

revoke execute on function public.label_terms(uuid), public.ask_extra(uuid, numeric), public.answer_extra(uuid, boolean, text), public.send_label(uuid, numeric, text, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.label_terms(uuid), public.ask_extra(uuid, numeric), public.answer_extra(uuid, boolean, text), public.send_label(uuid, numeric, text, text, text, boolean)
  to authenticated;
