-- HEIS, 26 Dec 2026: a shopper should know the price before they quote. When
-- they ask for a higher one and the client pays it, that second payment costs
-- us a card fee, and it comes off the shopper's fee. They see the amount as
-- "Price change" before they ask, and in their pay. The client still pays only
-- the difference. Prices asked before this keep the old rule.
alter table public.price_asks add column costs_shopper boolean not null default false;
alter table public.price_asks alter column costs_shopper set default true;

-- What comes off: 2.9% + 0.30 of the difference, the same amount they saw
-- (priceChange in src/lib/pay-words.ts), never more than their fee.
create function public.price_change(p_payment uuid)
returns numeric
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select least(round(x.total * 0.029 + 0.30, 2), round(m.shopper_fee * case when b.buyer = 'company' then s.company_share else s.shopper_share end, 2))
    from public.payments x join public.payments m on m.id = x.extra_of join public.price_asks a on a.deal_id = m.deal_id
      left join public.deal_buyers b on b.deal_id = m.deal_id cross join public.payment_settings s
    where x.extra_of = p_payment and x.status in ('paid', 'refunded') and x.problem is null and a.costs_shopper and a.status = 'accepted'), 0);
$$;
revoke execute on function public.price_change(uuid) from public, anon, authenticated;

-- the same, for the shopper's own deal
create function public.my_price_change(p_deal uuid)
returns numeric
language sql stable security definer
set search_path = ''
as $$
  select public.price_change(p.id) from public.payments p join public.deals d on d.id = p.deal_id
  where d.id = p_deal and d.shopper_id = (select auth.uid()) and p.extra_of is null and p.status in ('paid', 'refunded');
$$;
revoke execute on function public.my_price_change(uuid) from public, anon, authenticated;
grant execute on function public.my_price_change(uuid) to authenticated;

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
          - public.price_change(p.id) -- they raised the price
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

CREATE OR REPLACE FUNCTION public.label_margin(p_deal uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select case when public.is_admin() then round(p.service_fee + p.international_fee
    + p.shopper_fee - round(p.shopper_fee * s.company_share, 2) + public.price_change(p.id)
    + coalesce((select sum(l.amount) from public.money_log l
        where l.kind = 'stripe_fee' and l.payment_id in (select x.id from public.payments x where x.id = p.id or (x.extra_of = p.id and x.problem is null))), 0), 2) end
  from public.payments p cross join public.payment_settings s
  where p.deal_id = p_deal and p.status = 'paid';
$$;
