-- For every shopper who buys the piece: the item price goes back once the item
-- receipt is approved, the deal is marked Shipped AND our team approved the
-- shipping receipt. The client's own "it arrived" releases it too; a deal that
-- finishes by itself doesn't. What was already sent is left alone.

alter table public.deals add column confirmed_at timestamptz; -- the client confirmed delivery themselves

CREATE OR REPLACE FUNCTION public.close_deal(p_deal uuid, p_outcome deal_status)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_deal public.deals;
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal is already closed';
  end if;
  if p_outcome <> 'completed' then
    raise exception 'To cancel, use Cancel. Refunds after shipping go through Report a problem.';
  end if;
  if v_deal.payout_hold then
    raise exception 'A problem report is open on this deal. Our team will decide first.';
  end if;
  if not public.is_admin() and not (v_deal.client_id = (select auth.uid()) and v_deal.stage = 'delivered') then
    raise exception 'Not allowed';
  end if;

  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'Deal finished. Thanks for using CouldItBeThis.');
  update public.deals set status = 'completed', end_reason = 'completed', closed_at = now(),
      confirmed_at = case when v_deal.client_id = (select auth.uid()) then now() end where id = p_deal;
end;
$function$;

CREATE OR REPLACE FUNCTION public.plan_money(p_payment uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      if v_mine and v_item is not null and v_ship is not null and d.stage >= 'shipped' then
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
        if rep.shopper_covers and v_part > 0 then
          -- a part refund they cover: their fee goes first, what's missing comes off now
          v_out := greatest(least(v_item, v_item + round(p.shopper_fee * s.shopper_share, 2) - public.price_change(p.id) - v_part), 0);
        end if;
        if d.confirmed_at is null then
          -- finished without the client's own yes: nothing goes out before our
          -- team approved the shipping receipt. What was already sent stays.
          v_out := least(v_out, (select coalesce(sum(case kind when 'payout' then amount else -amount end), 0)
            from public.money_moves where payment_id in (p.id, xp.id) and kind in ('payout', 'take_back') and status <> 'dropped'));
        end if;
        if d.closed_at < now() - interval '3 days' then
          v_back := v_back + v_price - v_item; -- the client's difference on the item doesn't wait for shipping
        end if;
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
    -- shipping isn't known yet: only a part refund they cover comes off before that
    if v_out < v_have and d.status = 'completed' and (v_item is null or v_ship is null)
      and not (coalesce(rep.shopper_covers, false) and v_part > 0) then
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
$function$;

CREATE OR REPLACE FUNCTION public.money_nudges()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  -- finished, but the shopper never sent their shipping receipt (or the new one
  -- we asked for): told after 1 day and 3 days, then our team after 7
  for x in
    select d.id, d.title, d.shopper_id, d.request_id, now() - greatest(d.closed_at, r.decided_at) as wait, coalesce(r.decided_at, d.closed_at) as since
    from public.deals d
    join public.payments p on p.deal_id = d.id and p.extra_of is null and p.status = 'paid' and p.shipping > 0
    join public.deal_buyers b on b.deal_id = d.id and b.buyer = 'shopper'
    left join public.ship_receipts r on r.deal_id = d.id
    where d.status = 'completed' and d.frozen_at is null and not d.payout_hold and coalesce(r.status, 'again') = 'again'
      and greatest(d.closed_at, r.decided_at) between now() - interval '30 days' and now() - interval '1 day'
  loop
    if x.wait >= interval '7 days' then
      if public.first_time('noship7:' || x.id || x.since) then
        perform public.push_team('No shipping receipt for 7 days', left(x.title, 80) || ' · The shopper''s pay is waiting', '/admin/deals/' || x.id, 'receipt-' || x.id);
      end if;
    elsif public.first_time('noship' || case when x.wait >= interval '3 days' then 3 else 1 end || ':' || x.id || x.since) then
      perform public.queue_push(x.shopper_id, 'shopper', left(x.title, 40) || ': shipping receipt needed', 'Tap to send it, so we can pay you.', '/shopper/chats/' || x.id, 'receipt-' || x.id, x.request_id, 'deals');
      if x.wait >= interval '3 days' then
        perform public.queue_deal_email(x.id, 'shopper', 'ship_receipt', x.id || ':' || extract(epoch from x.since)::bigint);
      end if;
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
$function$;

-- our team hears about each receipt right away: the shopper's money waits for it
create function public.receipt_to_check()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  d public.deals;
begin
  select * into d from public.deals where id = new.deal_id;
  if d.status in ('active', 'completed') then
    perform public.push_team(case tg_table_name when 'ship_receipts' then 'Shipping receipt to check' else 'Receipt to check' end,
      left(d.title, 80) || ' · The shopper''s money waits for it', '/admin/deals/' || d.id, 'receipt-' || d.id);
  end if;
  return null;
end;
$$;
revoke execute on function public.receipt_to_check() from public, anon, authenticated;

create trigger receipts_tell_team after insert on public.deal_receipts
  for each row when (new.status = 'waiting') execute function public.receipt_to_check();
create trigger ship_receipts_tell_team after insert or update of path on public.ship_receipts
  for each row when (new.status = 'waiting') execute function public.receipt_to_check();

-- planned but not sent yet, and the shipping receipt isn't approved: it waits
-- for that now, and is planned again then
update public.money_moves m set status = 'dropped'
  from public.deals d
  where d.id = m.deal_id and d.status = 'active'
    and m.kind = 'payout' and m.why = 'item' and m.status = 'waiting' and m.tries = 0
    and exists (select 1 from public.payments p where p.deal_id = d.id and p.extra_of is null and p.shipping > 0)
    and not exists (select 1 from public.ship_receipts r where r.deal_id = d.id and r.status = 'approved');
