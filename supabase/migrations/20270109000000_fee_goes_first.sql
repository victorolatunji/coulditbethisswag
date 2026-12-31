-- A part refund when the shopper already has the item price back: their unpaid
-- fee goes first, we cover the rest. Before, we covered all of it.
--   Only when the piece is fake or not as described. They keep the item price
--   and shipping. Nothing already sent is taken back.
--   As before: lost parcels, company-paid deals, full refunds, and part refunds
--   before the item price is paid back (those come off the shopper's pay).
-- Cases decided before this keep what was decided.

-- how much of a part refund comes off the shopper's fee, when we cover the rest
alter table public.deal_reports add column from_fee numeric(12,2) not null default 0 check (from_fee >= 0);

CREATE OR REPLACE FUNCTION public.case_cover(p_report uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'shopper', b.buyer is distinct from 'company' and r.kind <> 'lost' and x.has <= 0,
    'has', greatest(x.has, 0), -- what we already paid the shopper, or are paying at this moment
    'company', b.buyer is not distinct from 'company',
    'fee', y.fee, -- of a part refund we cover, up to this much comes off their fee
    'owes', case when b.buyer = 'company' then coalesce(b.paid, 0) else greatest(x.has, 0) end) -- if it's fraud
  from public.deal_reports r
  left join public.deal_buyers b on b.deal_id = r.deal_id
  cross join lateral (
    select coalesce(sum(case m.kind when 'payout' then m.amount else -m.amount end), 0) as has from public.money_moves m
    where m.deal_id = r.deal_id and m.kind in ('payout', 'take_back') and (m.status = 'sent' or (m.status = 'waiting' and m.tries > 0))) x
  cross join lateral (
    select case when b.buyer is distinct from 'company' and r.kind in ('fake', 'not_as_described') and x.has > 0 then
      greatest(
        -- reopened: what they covered already stays covered
        case when r.before = 'part_refunded' then case when r.shopper_covers then r.refund_amount else r.from_fee end end,
        -- their fee, minus what was already sent of it
        (select f.fee - greatest(x.has - f.spent, 0) from (
          select greatest(round(p.shopper_fee * s.shopper_share, 2) - public.price_change(p.id), 0) as fee,
            least(coalesce((select c.paid_cad from public.deal_receipts c where c.deal_id = p.deal_id and c.status = 'approved' order by c.decided_at desc limit 1), 0),
              p.item_price + coalesce((select sum(e.item_price) from public.payments e where e.extra_of = p.id and e.status in ('paid', 'refunded') and e.problem is null), 0))
              + least(coalesce((select h.paid_cad from public.ship_receipts h where h.deal_id = p.deal_id and h.status = 'approved'), 0), p.shipping) as spent
          from public.payments p cross join public.payment_settings s
          where p.deal_id = r.deal_id and p.extra_of is null and p.status in ('paid', 'refunded')) f),
        0)
      else 0 end as fee) y
  where r.id = p_report and public.is_team();
$function$;

CREATE OR REPLACE FUNCTION public.resolve_report(p_report uuid, p_outcome text, p_amount numeric, p_note text, p_shopper_covers boolean DEFAULT NULL::boolean, p_fraud boolean DEFAULT false, p_back boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_report public.deal_reports;
  v_deal public.deals;
  v_out text := p_outcome;
  v_amount numeric := p_amount;
  v_cover jsonb;
  v_covers boolean;
  v_fee numeric := 0; -- of a part refund we cover, what comes off the shopper's fee
  v_owes numeric := 0;
  v_client text;
  v_shopper text;
begin
  if not public.is_team() then
    raise exception 'Not allowed';
  end if;
  perform 1 from public.deals d join public.deal_reports r on r.deal_id = d.id where r.id = p_report for update of d; -- the deal first, as everywhere
  select * into v_report from public.deal_reports where id = p_report for update;
  if not found or v_report.status <> 'open' then
    raise exception 'This report has already been decided';
  end if;
  if p_outcome is null or p_outcome not in ('refunded', 'part_refunded', 'rejected') then
    raise exception 'Choose refunded, part_refunded or rejected';
  end if;
  if p_outcome = 'part_refunded' and (p_amount is null or p_amount <= 0) then
    raise exception 'Enter the part refund amount';
  end if;
  if p_back and v_report.return_state is distinct from 'waiting' then
    raise exception 'This case has changed. Refresh the page.';
  end if;
  if p_fraud and p_outcome <> 'refunded' then
    raise exception 'Fraud means a full refund.';
  end if;
  select * into v_deal from public.deals where id = v_report.deal_id;

  -- a reopened case keeps what it already gave
  if v_report.before = 'part_refunded' and p_outcome = 'rejected' then
    v_out := 'part_refunded';
    v_amount := v_report.refund_amount;
  elsif v_report.before = 'part_refunded' and p_outcome = 'part_refunded' and p_amount <= v_report.refund_amount then
    raise exception 'They already got %. Enter the new total.', public.cad(v_report.refund_amount);
  end if;
  if v_out = 'part_refunded' and v_amount >= (select p.total + coalesce((select sum(x.total) from public.payments x where x.extra_of = p.id and x.status = 'paid' and x.problem is null), 0)
      from public.payments p where p.deal_id = v_deal.id and p.extra_of is null and p.status = 'paid') then
    raise exception 'That''s everything they paid. Pick Full refund.';
  end if;

  v_cover := public.case_cover(p_report);
  v_covers := case
    when p_fraud then true
    when p_shopper_covers is not null then p_shopper_covers
    -- nothing new: who covers it stays too
    when v_report.before = 'part_refunded' and p_outcome = 'rejected' then v_report.shopper_covers
    else (v_cover ->> 'shopper')::boolean end;

  if v_out = 'part_refunded' and not v_covers then
    v_fee := case when v_report.before = 'part_refunded' and p_outcome = 'rejected' then v_report.from_fee
      when p_shopper_covers is null then least(v_amount, coalesce((v_cover ->> 'fee')::numeric, 0)) else 0 end;
  end if;

  update public.deal_reports
    set status = v_out, shopper_covers = v_covers, from_fee = v_fee, refund_amount = case when v_out = 'part_refunded' then v_amount end,
        resolved_at = now(), fraud = coalesce(p_fraud, false),
        return_state = case when return_state = 'waiting' then case when p_back then 'back' else 'skipped' end else return_state end
    where id = p_report;
  insert into public.report_notes (report_id, note)
    select p_report, left(trim(p_note), 1000) where trim(p_note) <> ''
    on conflict (report_id) do update set note = excluded.note;
  if v_out = 'refunded' and (v_report.kind = 'fake' or p_fraud) then
    update public.shoppers set flagged = true where id = v_deal.shopper_id;
  end if;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (v_deal.id, null, 'system', 'Case ' || v_report.case_no || ' is closed.');

  update public.deals
    set payout_hold = false,
        refund_amount = case when v_out = 'part_refunded' then v_amount else refund_amount end,
        status = case
          when v_out = 'refunded' then 'refunded'::public.deal_status
          when v_out = 'part_refunded' then 'completed'::public.deal_status
          else status
        end,
        end_reason = case when v_out = 'rejected' then end_reason else v_report.kind end,
        closed_at = case when v_out = 'rejected' then closed_at else coalesce(closed_at, now()) end
    where id = v_deal.id;
  if v_deal.status = 'completed' and v_out = 'refunded' then
    -- it had ended already: the same as for a deal that was still open
    update public.shoppers set finds = greatest(finds - 1, 0) where id = v_deal.shopper_id;
    perform public.queue_deal_email(v_deal.id, 'client', 'ended', p_report || ':case', jsonb_build_object('by', 'admin', 'reviewed', true, 'case', p_report));
    perform public.queue_deal_email(v_deal.id, 'shopper', 'ended', p_report || ':case', jsonb_build_object('by', 'admin', 'reviewed', true, 'case', p_report));
    perform public.plan_deal(v_deal.id);
  end if;

  if p_fraud then
    v_owes := coalesce((v_cover ->> 'owes')::numeric, 0);
    if v_owes > 0 then
      insert into public.shopper_debts (shopper_id, deal_id, report_id, amount) values (v_deal.shopper_id, v_deal.id, p_report, v_owes);
    end if;
    begin
      perform public.add_strike(v_deal.shopper_id, 'shopper', 'Case ' || v_report.case_no || ': ' || case v_report.kind when 'fake' then 'the piece was fake on purpose.'
        when 'lost' then 'the piece was never shipped.' else 'fraud.' end, v_deal.id, true);
    exception when others then
      raise warning 'strike: %', sqlerrm; -- never stop the client's refund
    end;
  end if;

  v_client := case v_out
    when 'refunded' then 'Decision: full refund.' || case when v_deal.pay_state = 'paid' then ' Banks take 5 to 10 business days.' else '' end
    when 'part_refunded' then case when p_outcome = 'rejected' then 'Decision: no change. You keep your part refund.'
      else 'Decision: part refund' || case when v_deal.pay_state = 'paid' then ' of ' || public.cad(v_amount) || ' in total' else '' end || '.' end
    else 'Decision: no refund.' end;
  v_shopper := case v_out
    when 'refunded' then 'Decision: full refund to the client.' || case
      when p_fraud and v_owes > 0 then ' You owe ' || public.cad(v_owes) || ' back. Your account is suspended until it''s settled.'
      when p_fraud then ' Your account is suspended.'
      when v_covers then case when v_report.return_to = 'shopper' and p_back then ' The piece is back with you.' else '' end
      when (v_cover ->> 'company')::boolean then ''
      when (v_cover ->> 'has')::numeric > 0 then ' You keep the item price.'
      else ' You get back what you spent.' end
    when 'part_refunded' then case when p_outcome = 'rejected' then 'Decision: no change.'
      else 'Decision: part refund to the client.' || case when v_covers then ' It comes off your pay.' when v_fee >= v_amount then ' It comes off your fee.'
        when v_fee > 0 then ' ' || public.cad(v_fee) || ' comes off your fee, we cover the rest.' else ' We cover it.' end end
    else 'Decision: no refund.' || case when v_deal.status = 'active' then ' The deal carries on.' else '' end end;
  perform public.case_line(p_report, 'client', v_client, 'Your case is decided');
  perform public.case_line(p_report, 'shopper', v_shopper, 'Your case is decided');
  update public.case_chats set waiting_since = null where report_id = p_report;
  if v_out = 'rejected' then
    perform public.queue_deal_email(v_deal.id, 'client', 'case_closed', p_report || ':' || extract(epoch from now())::bigint,
      jsonb_build_object('case', p_report, 'no', v_report.case_no, 'again', not v_report.client_reopened and v_deal.status = 'active'));
  end if;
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
    select * into rep from public.deal_reports where deal_id = d.id and status in ('refunded', 'part_refunded') order by resolved_at desc limit 1;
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
        v_out := greatest(v_out - case when rep.shopper_covers then v_part when v_part > 0 then least(rep.from_fee, v_part) else 0 end, 0);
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
