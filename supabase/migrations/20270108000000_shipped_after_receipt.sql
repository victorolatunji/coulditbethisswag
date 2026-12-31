-- Our team approves the shipping receipt before a deal shows as Shipped.
--   The shopper sends courier, tracking and receipt as before. The client keeps
--   seeing Checked and hears nothing until our team approves: then the deal
--   moves to Shipped by itself, with the client's alert, email and tracking.
--   Another receipt needed: only the shopper is told.
--   Once it's sent, the deal can't be cancelled by either side.
--   Our own label (we pay) and deals without a card payment: as before.
-- Database BEFORE code.

-- kept here and not on the deal, where the client could read it
alter table public.ship_receipts add column courier text, add column tracking text;

-- does Shipped wait for a shipping receipt on this deal?
create function public.ship_receipt_first(p_deal uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.deal_buyers where deal_id = p_deal and buyer = 'shopper')
    and exists (select 1 from public.payments where deal_id = p_deal and extra_of is null and status = 'paid' and shipping > 0);
$$;

-- sent, and our team hasn't approved the receipt yet
create function public.ship_waiting(p_deal uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.ship_receipts r join public.deals d on d.id = r.deal_id
    where d.id = p_deal and d.status = 'active' and d.stage = 'checked' and r.status <> 'approved' and r.tracking is not null);
$$;
revoke all on function public.ship_receipt_first(uuid), public.ship_waiting(uuid) from public, anon, authenticated;

-- for the client's screen: only whether they can still ask to cancel
create function public.too_late_to_cancel(p_deal uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.is_deal_member(p_deal) and public.ship_waiting(p_deal);
$$;
revoke all on function public.too_late_to_cancel(uuid) from public, anon;
grant execute on function public.too_late_to_cancel(uuid) to authenticated;

-- ------------------------------------------------------------------
-- Changed: the same as before, except the lines about this
-- ------------------------------------------------------------------
create or replace function public.need_ship_receipt()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_status text;
begin
  if public.ship_receipt_first(new.id) then
    select status into v_status from public.ship_receipts where deal_id = new.id;
    if v_status is null then
      raise exception 'Send the shipping receipt first. If you don''t see where, close the app and open it again.';
    elsif v_status <> 'approved' then
      raise exception 'Our team is checking the shipping receipt first.';
    end if;
  end if;
  return new;
end;
$$;

CREATE OR REPLACE FUNCTION public.ship_deal(p_deal uuid, p_courier text, p_tracking text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d public.deals;
  v_courier text := regexp_replace(btrim(coalesce(p_courier, '')), '\s+', ' ', 'g');
  v_tracking text := upper(regexp_replace(coalesce(p_tracking, ''), '\s', '', 'g'));
begin
  select * into d from public.deals where id = p_deal for update;
  if not found or (d.shopper_id <> (select auth.uid()) and not public.is_admin()) then
    raise exception 'Not allowed';
  end if;
  if d.stage < 'shipped' and public.label_missing(p_deal) then
    raise exception 'Wait for our shipping label. We tell you when it''s ready.';
  end if;
  -- our own label already says who carries it
  if d.stage < 'shipped' then
    select coalesce(b.label_courier, v_courier), coalesce(b.label_tracking, v_tracking) into v_courier, v_tracking
      from public.deals x left join public.deal_buyers b on b.deal_id = x.id and b.buyer = 'company' where x.id = p_deal;
  end if;
  if v_courier !~ '^[[:alpha:]][[:alpha:] &''-]{1,29}$' then
    raise exception 'Add the courier''s name, letters only.';
  end if;
  if v_tracking !~ '^[A-Z0-9-]{6,40}$' or v_tracking !~ '\d' then
    raise exception 'Check the tracking number: 6 to 40 letters and numbers.';
  end if;

  -- our team looks at the shipping receipt first: the client hears nothing yet
  if d.stage < 'shipped' and public.ship_receipt_first(p_deal)
    and exists (select 1 from public.ship_receipts where deal_id = p_deal and status <> 'approved') then
    -- could it ship right now? Tried and undone, so approving never gets stuck
    begin
      update public.ship_receipts set status = 'approved' where deal_id = p_deal;
      perform public.set_deal_stage(p_deal, 'shipped');
      raise exception using errcode = 'CB001';
    exception when sqlstate 'CB001' then
      null;
    end;
    update public.ship_receipts set courier = v_courier, tracking = v_tracking where deal_id = p_deal;
    return;
  end if;

  if d.stage < 'shipped' then
    update public.deals set courier = v_courier, tracking = v_tracking where id = p_deal;
    perform public.set_deal_stage(p_deal, 'shipped');
    return;
  end if;
  if d.status <> 'active' or d.stage <> 'shipped' then
    raise exception 'Tracking can only be changed while it''s on its way.';
  end if;
  if d.courier is not distinct from v_courier and d.tracking is not distinct from v_tracking then
    return;
  end if;
  if d.tracking_edits >= 3 then
    raise exception 'Tracking was already changed 3 times. Tell your client in the chat.';
  end if;
  update public.deals set courier = v_courier, tracking = v_tracking, tracking_edits = tracking_edits + 1 where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'Tracking updated: ' || v_courier || ', ' || v_tracking || '.');
  perform public.email_shipped(p_deal);
end;
$function$;

CREATE OR REPLACE FUNCTION public.decide_ship_receipt(p_deal uuid, p_ok boolean, p_cad numeric DEFAULT NULL::numeric, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    -- it was waiting for this: now it's Shipped, and the client hears it
    if d.status = 'active' and d.stage = 'checked' and r.tracking is not null then
      update public.deals set courier = r.courier, tracking = r.tracking where id = p_deal;
      perform public.set_deal_stage(p_deal, 'shipped');
    end if;
  else
    if char_length(coalesce(v_note, '')) < 5 then
      raise exception 'Tell the shopper why.';
    end if;
    update public.ship_receipts set status = 'again', note = v_note, decided_at = now() where deal_id = p_deal;
    perform public.queue_push(d.shopper_id, 'shopper', 'Send another shipping receipt', left(d.title, 80) || ' · Open the deal to see why',
      '/shopper/chats/' || d.id, 'receipt-' || d.id, d.request_id, 'deals');
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.receipt_to_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d public.deals;
begin
  select * into d from public.deals where id = new.deal_id;
  if d.status in ('active', 'completed') then
    perform public.push_team(case tg_table_name when 'ship_receipts' then 'Shipping receipt to check' else 'Receipt to check' end,
      left(d.title, 80) || case when tg_table_name = 'ship_receipts' and d.stage = 'checked' then ' · The client is told it shipped once you approve' else ' · The shopper''s money waits for it' end, '/admin/deals/' || d.id, 'receipt-' || d.id);
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_cancel(p_deal uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if public.ship_waiting(p_deal) then
    raise exception 'This one can''t be cancelled any more. Need help? Message our team.';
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
    '. The shopper has 24 hours to answer, or ' || case when public.is_bought(p_deal) then 'our team decides.' else 'the deal cancels automatically.' end);
end;
$function$;

CREATE OR REPLACE FUNCTION public.escalate_cancel(p_deal uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_deal public.deals;
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or v_deal.client_id <> (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' or v_deal.stage >= 'shipped' then
    raise exception 'This deal can no longer be reviewed for a cancel';
  end if;
  if public.ship_waiting(p_deal) then
    raise exception 'This one can''t be cancelled any more. Need help? Message our team.';
  end if;
  if v_deal.cancel_declined_at is null then
    raise exception 'You can ask for a review after the shopper declines';
  end if;
  if v_deal.escalated_at is not null then
    raise exception 'You''ve already asked our team to review this deal';
  end if;
  update public.deals set escalated_at = now() where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The client asked our team to review the declined cancel. The deal is paused until we decide.');
end;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_deal(p_deal uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  if public.ship_waiting(p_deal) and not public.is_team() then
    raise exception 'You already sent it, so it can''t be cancelled. Message our team.';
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
  elsif not public.is_team() then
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
$function$;

CREATE OR REPLACE FUNCTION public.waiting_on_us(p_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.deals d join public.deal_receipts r on r.deal_id = d.id
    where d.id = p_deal and d.reviewing and r.status = 'waiting')
    or exists (select 1 from public.deals where id = p_deal and frozen_at is not null)
    or exists (select 1 from public.ship_receipts where deal_id = p_deal and status = 'waiting' and public.ship_waiting(p_deal))
    or public.waiting_to_buy(p_deal) is not null
    or public.price_waiting(p_deal)
    or public.needs_label(p_deal);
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
      where r.status = 'waiting' and r.created_at < now() - interval '1 day' and d.status in ('active', 'completed') and not public.ship_waiting(d.id)
  loop
    if public.first_time('receipt:' || x.key) then
      perform public.push_team('Receipt still to check', left(x.title, 80) || ' · The shopper waits for their money', '/admin/deals/' || x.id, 'receipt-' || x.id);
    end if;
  end loop;

  -- sent, but the client can't be told before we approve: every day until we do
  for x in
    select d.id, d.title, r.created_at, floor(extract(epoch from now() - r.created_at) / 86400)::integer as days
    from public.ship_receipts r join public.deals d on d.id = r.deal_id
    where r.status = 'waiting' and r.created_at < now() - interval '1 day' and public.ship_waiting(d.id)
  loop
    if public.first_time('shipwait' || x.days || ':' || x.id || x.created_at) then
      perform public.push_team('Client still not told it shipped', left(x.title, 80) || ' · Check the shipping receipt', '/admin/deals/' || x.id, 'receipt-' || x.id);
    end if;
  end loop;

  -- we asked for another one: the shopper after 1 and 3 days, then our team
  for x in
    select d.id, d.title, d.shopper_id, d.request_id, r.decided_at, floor(extract(epoch from now() - r.decided_at) / 86400)::integer as days
    from public.ship_receipts r join public.deals d on d.id = r.deal_id
    where r.status = 'again' and r.decided_at < now() - interval '1 day' and public.ship_waiting(d.id)
  loop
    if public.first_time('shipagain' || case when x.days >= 3 then 3 else 1 end || ':' || x.id || x.decided_at) then
      perform public.queue_push(x.shopper_id, 'shopper', 'Send another shipping receipt', left(x.title, 80) || ' · Your client can''t see it shipped until you do', '/shopper/chats/' || x.id, 'receipt-' || x.id, x.request_id, 'deals');
      if x.days >= 3 then
        perform public.push_team('No new shipping receipt for 3 days', left(x.title, 80) || ' · The client isn''t told it shipped', '/admin/deals/' || x.id, 'receipt-' || x.id);
      end if;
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
