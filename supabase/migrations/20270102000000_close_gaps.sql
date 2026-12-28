-- HEIS, 28 Dec 2026: three gaps and six smaller bugs, closed before real
-- payments open.

-- 1. A cancel request nobody answered for 24 hours. Once the piece is bought
-- our team decides; before that it still cancels by itself.
-- Bought: our team paid the store, or the shopper sent a receipt (which they
-- need for Checked). The same test as asking for a new price.
create function public.is_bought(p_deal uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.deals where id = p_deal and stage >= 'checked')
    or exists (select 1 from public.deal_receipts where deal_id = p_deal)
    or exists (select 1 from public.deal_buyers where deal_id = p_deal and paid_at is not null);
$$;
revoke all on function public.is_bought(uuid) from public, anon, authenticated;

-- for the two people on the deal. It never says who paid.
create function public.deal_bought(p_deal uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_deal_member(p_deal) and public.is_bought(p_deal);
$$;
revoke all on function public.deal_bought(uuid) from public, anon;
grant execute on function public.deal_bought(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.auto_cancel_requests()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    if public.is_bought(v_deal.id) then
      update public.deals
        set cancel_request_reason = null, cancel_requested_at = null, cancel_declined_at = null, escalated_at = now(), escalation_done_at = null
        where id = v_deal.id;
      insert into public.messages (deal_id, sender_id, kind, body)
      values (v_deal.id, null, 'system', 'No answer to the cancel request within 24 hours. The piece is already bought, so our team decides. The deal stays paused until then.');
      perform public.push_team('Cancel to decide', left(v_deal.title, 80) || ' · No answer, already bought', '/admin/reviews?tab=cancels', 'cancel-' || v_deal.id);
      v_count := v_count + 1;
      continue;
    end if;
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

CREATE OR REPLACE FUNCTION public.push_on_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                  when not v_chat and new.body like 'No answer to the cancel request%' then 'Our team decides the cancel'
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
        when 'delivered' then ' · Has it arrived? Confirm delivery and rate shopper.'
        else '' end;
    elsif not v_chat and new.body like 'New price asked%' then
      v_body := v_item || ' · Accept it, or get a full refund';
    elsif v_only = 'client' then
      v_body := v_item || ' · Confirm delivery and rate shopper, or report a problem';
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
$function$;

CREATE OR REPLACE FUNCTION public.due_reminders()
 RETURNS TABLE(user_id uuid, side text, setting text, kind text, key text, title text, body text, path text, tag text, request_id uuid, face text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    d.item || ' · Confirm delivery and rate shopper, or report a problem', '/chats/' || d.id, 'order-' || d.id, d.request_id, d.photo_url
  from d, t
  where t.name = 'arrived' and d.stage = 'delivered' and not d.payout_hold and d.delivered_at < now() - t.wait
  union all
  select d.shopper_id, 'shopper', 'deals', 'cancel', 'cancel:' || d.id || d.cancel_requested_at, d.client || ' asked to cancel',
    d.item || case when public.is_bought(d.id) then ' · Answer, or our team decides' else ' · Answer, or it cancels by itself' end, '/shopper/chats/' || d.id, 'order-' || d.id, d.request_id, d.avatar_url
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
$function$;

-- 2. Shipped, and nobody marked it Delivered. The client can say it arrived,
-- then confirms and rates as always.
create function public.it_arrived(p_deal uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
begin
  select * into d from public.deals where id = p_deal for update;
  if d.id is null or d.client_id is distinct from (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if d.status = 'active' and d.stage = 'delivered' then
    return; -- the shopper marked it in the same moment
  end if;
  if d.status <> 'active' or d.stage <> 'shipped' then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  if d.payout_hold then
    raise exception 'A problem report is open on this deal. Our team will decide first.';
  end if;
  update public.deals set stage = 'delivered', delivered_at = now() where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'The deal is now: Delivered. The client said it arrived.');
end;
$$;
revoke all on function public.it_arrived(uuid) from public, anon;
grant execute on function public.it_arrived(uuid) to authenticated;

-- the shopper is reminded 5 and 10 days after Shipped, our team hears after 14
CREATE OR REPLACE FUNCTION public.deal_nudges()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d record;
  v_admin uuid;
  v_days integer;
begin
  for d in
    select x.id, x.cancel_requested_at from public.deals x
    where x.status = 'active' and x.cancel_requested_at < now() - interval '8 hours' and x.cancel_requested_at > now() - interval '23 hours'
  loop
    perform public.queue_deal_email(d.id, 'shopper', 'cancel_ask', d.id || ':' || extract(epoch from d.cancel_requested_at)::bigint, jsonb_build_object('bought', public.is_bought(d.id)));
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

  for d in
    select x.id, x.title, x.moved_at, x.shopper_id, x.request_id from public.deals x
    where x.status = 'active' and x.stage = 'shipped' and not x.payout_hold and x.moved_at < now() - interval '5 days'
  loop
    v_days := case when d.moved_at < now() - interval '14 days' then 14 when d.moved_at < now() - interval '10 days' then 10 else 5 end;
    if public.first_time('ship' || v_days || ':' || d.id || ':' || extract(epoch from d.moved_at)::bigint) then
      if v_days = 14 then
        perform public.push_team('Shipped 14 days ago', left(d.title, 80) || ' · Not marked Delivered yet', '/admin/deals/' || d.id, 'order-' || d.id);
      else
        perform public.queue_push(d.shopper_id, 'shopper', 'Has it arrived?', left(d.title, 80) || ' · Check the tracking. If it''s there, mark it as Delivered', '/shopper/chats/' || d.id, 'order-' || d.id, d.request_id, 'deals');
        if v_days = 10 then
          perform public.queue_deal_email(d.id, 'shopper', 'mark_delivered', d.id || ':' || extract(epoch from d.moved_at)::bigint, jsonb_build_object('stage', 'shipped'));
        end if;
      end if;
    end if;
  end loop;

  -- 3. a deal we stopped before Sourcing: the hold on the client's card runs
  -- out after about 7 days
  for d in
    select x.id, x.title, p.created_at from public.deals x join public.payments p on p.deal_id = x.id and p.extra_of is null and p.status = 'held'
    where x.status = 'active' and x.stage = 'accepted' and x.frozen_at is not null and p.created_at < now() - interval '3 days'
  loop
    v_days := case when d.created_at < now() - interval '5 days' then 5 else 3 end;
    if public.first_time('cardhold' || v_days || ':' || d.id) then
      perform public.push_team('Card hold ends soon', left(d.title, 80) || ' · Held for ' || v_days || ' days. Decide this deal', '/admin/reports?tab=strikes', 'cardhold-' || d.id);
    end if;
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.email_current(j email_jobs)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when j.kind = 'team_reply' then false -- no longer sent
    when j.kind = 'team_unread' then exists (select 1 from public.team_waiting())
    when j.kind = 'chat_unread' then exists (
      select 1 from public.unread_chats() u where u.user_id = j.user_id and u.side = j.side and j.data -> 'deals' ? u.deal_id::text)
    when j.kind = 'request_ask' then exists (
      select 1 from public.requests r
      where r.id::text in (select jsonb_array_elements_text(j.data -> 'ids')) and r.status in ('open', 'quoted') and r.asked_at is not null)
    when j.kind in ('start_last', 'stuck', 'admin_stuck', 'mark_delivered', 'cancel_ask', 'arrived_last', 'delivered', 'shipped', 'slow_check', 'price_ask', 'label', 'store_paid', 'label_extra') then exists (
      select 1 from public.deals d
      where d.id = j.deal_id and case j.kind
        when 'start_last' then d.status = 'active' and d.stage = 'accepted'
        when 'cancel_ask' then d.status = 'active' and d.cancel_requested_at is not null
        when 'mark_delivered' then d.status = 'active' and d.stage = 'shipped' and not d.payout_hold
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
$function$;

-- the client can still walk away before Sourcing, and gets everything back
CREATE OR REPLACE FUNCTION public.keep_frozen()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if old.frozen_at is not null and new.frozen_at is not null then
    if not (old.stage = 'accepted' and new.stage = old.stage and new.status = 'cancelled' and auth.uid() = old.client_id)
      and old.status = 'active' and old.stage < 'shipped' and auth.uid() is not null and not public.is_admin()
      and (new.stage, new.status, new.cancel_requested_at, new.escalated_at) is distinct from (old.stage, old.status, old.cancel_requested_at, old.escalated_at) then
      raise exception 'Our team is checking this deal. Nothing changes until they''re done.';
    end if;
    if new.status in ('cancelled', 'refunded') then
      new.frozen_at := null; -- decided
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.client_covers_fee(d deals, p_reason text, p_answered boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select d.pay_state is not distinct from 'paid'
    and not (d.frozen_at is not null and d.stage = 'accepted') -- we stopped it, so leaving isn't on them
    and coalesce(p_reason in ('changed_mind', 'found_elsewhere', 'too_slow', 'other'), false)
    and not (p_reason = 'too_slow' and (not p_answered
      or coalesce(d.cancel_requested_at, now()) - greatest(d.moved_at, d.start_from) > interval '3 days'));
$function$;

-- 4. no quote without a real item price
CREATE OR REPLACE FUNCTION public.check_fee_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_max numeric;
begin
  if tg_op = 'UPDATE'
     and new.item_price is not distinct from old.item_price
     and new.shopper_fee is not distinct from old.shopper_fee
     and new.currency is not distinct from old.currency
     and not (new.status = 'pending' and old.status <> 'pending') then
    return new;
  end if;
  if new.status = 'pending' and not coalesce(new.item_price > 0 and new.item_price < 1000000, false) then
    raise exception 'Add the item price.';
  end if;
  if 'NaN'::numeric in (new.shopper_fee, new.shipping) then
    raise exception 'Check your fee and shipping.';
  end if;
  v_max := public.max_fee(new.item_price, new.currency);
  if v_max is not null and new.shopper_fee > v_max then
    raise exception 'Your fee can be up to % % on this item.', to_char(v_max, 'FM999999990.00'), new.currency;
  end if;
  return new;
end;
$function$;
update public.quotes set status = 'expired' where status = 'pending' and not (item_price > 0 and item_price < 1000000);

-- 5. a new price: up to double the quote, and from CA$1,000 the deal goes on
-- with the luxury timings
CREATE OR REPLACE FUNCTION public.ask_price(p_deal uuid, p_price numeric, p_why text, p_path text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if p_price > v_old * 2 then
    raise exception 'A new price can be up to double your quote: %. If it costs more, end the deal.', public.cad(v_old * 2);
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
$function$;

CREATE OR REPLACE FUNCTION public.extra_done(p_payment uuid, p_session text, p_intent text, p_cents bigint, p_test boolean, p_charge text, p_fee numeric, p_ready_at timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.payments;
  m public.payments;
  d public.deals;
  a public.price_asks;
  v_ok boolean := false;
  v_luxury boolean;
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
    update public.deals set moved_at = now(), luxury = luxury or a.price >= (select luxury_from from public.payment_settings) where id = d.id returning luxury into v_luxury;
    insert into public.messages (deal_id, sender_id, kind, body)
    values (d.id, null, 'system', 'New price accepted and paid: ' || public.cad(a.price) || ' for the item. The deal carries on.' ||
      case when v_luxury and not d.luxury then ' It''s now a luxury piece: the client has 7 days to check it, and our team decides cancels.' else '' end);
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
$function$;

-- 6. a report only while the deal is open, as the app says
CREATE OR REPLACE FUNCTION public.report_problem(p_deal uuid, p_kind text, p_note text, p_photos text[] DEFAULT '{}'::text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_deal public.deals;
  v_photos text[] := coalesce(p_photos, '{}');
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or v_deal.client_id <> (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if v_deal.stage < 'shipped' then
    raise exception 'Problems can be reported once a deal has shipped';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal has ended. Message our team from your Profile.';
  end if;
  if exists (select 1 from public.deal_reports where deal_id = p_deal) then
    raise exception 'You''ve already reported a problem on this deal';
  end if;
  if cardinality(v_photos) > 5 then
    raise exception 'Up to 5 photos';
  end if;
  if exists (select 1 from unnest(v_photos) p where public.photo_deal(p) is distinct from p_deal) then
    raise exception 'Those photos aren''t from this deal';
  end if;

  insert into public.deal_reports (deal_id, client_id, kind, note, photos)
  values (p_deal, v_deal.client_id, p_kind, nullif(left(trim(p_note), 1000), ''), v_photos);
  update public.deals set payout_hold = true where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The client reported a problem: ' || public.reason_label(p_kind) ||
    case when cardinality(v_photos) > 0 then ' (' || cardinality(v_photos) || ' photo' ||
      case when cardinality(v_photos) > 1 then 's' else '' end || ')' else '' end ||
    '. The deal is on hold until our team decides.');
end;
$function$;

-- 7. suspending a shopper while someone moves one of their deals. Both locked
-- the same rows in a different order. Now it's always the deals first, and a
-- strike no longer blocks alerts being queued for that person.
create function public.lock_deals(p_shopper uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select 1 from public.deals where shopper_id = p_shopper and (status = 'active' or frozen_at is not null) order by id for update;
$$;
revoke all on function public.lock_deals(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.add_strike(p_user uuid, p_side text, p_reason text, p_deal uuid DEFAULT NULL::uuid, p_fraud boolean DEFAULT false, p_flag uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid;
  v_n integer;
  v_suspend boolean;
  v_until timestamptz;
  v_what text;
begin
  -- one at a time for each person
  perform 1 from public.profiles where id = p_user and role <> 'admin' for no key update;
  if not found then
    raise exception 'This account can''t get a strike.';
  end if;
  if p_side is null or p_side not in ('client', 'shopper')
    or (p_side = 'shopper' and not exists (select 1 from public.shoppers where id = p_user)) then
    raise exception 'This account can''t get a strike.';
  end if;
  if p_side = 'shopper' then
    perform public.lock_deals(p_user);
  end if;
  -- already suspended: that was the last one
  if (case when p_side = 'shopper' then (select suspended from public.shoppers where id = p_user)
    else (select suspended from public.client_limits where user_id = p_user) end) then
    return null;
  end if;
  if public.count_strikes(p_user, p_side) >= 3 then
    perform public.drop_oldest_strike(p_user, p_side); -- let back in before this rule
  end if;
  insert into public.strikes (user_id, side, reason, deal_id, flag_id, fraud)
  values (p_user, p_side, left(btrim(coalesce(p_reason, '')), 1000), p_deal, p_flag, coalesce(p_fraud, false))
  returning id into v_id;

  v_n := public.count_strikes(p_user, p_side);
  v_suspend := v_n >= 3 or coalesce(p_fraud, false);
  v_until := case when v_n >= 2 then now() + interval '30 days' end;
  if p_side = 'shopper' then
    update public.shoppers set strikes = v_n, suspended = suspended or v_suspend,
      paused_until = coalesce(v_until, paused_until), quoting_paused = quoting_paused or v_until is not null,
      was_vetted = case when v_suspend then vetted else was_vetted end, vetted = vetted and not v_suspend,
      vetting_applied_at = case when v_suspend then null else vetting_applied_at end
    where id = p_user;
    if v_suspend then
      -- nobody can accept these any more, and deals already running wait for us
      update public.quotes set status = 'withdrawn' where shopper_id = p_user and status = 'pending';
      perform public.freeze_deals(p_user);
    end if;
  else
    insert into public.client_limits (user_id) values (p_user) on conflict do nothing;
    update public.client_limits set strikes = v_n, suspended = suspended or v_suspend, paused_until = coalesce(v_until, paused_until)
    where user_id = p_user;
    if v_suspend then
      update public.quotes q set status = 'declined' from public.requests r
      where r.id = q.request_id and r.client_id = p_user and r.status in ('open', 'quoted') and q.status in ('pending', 'expired');
      update public.requests set status = 'closed' where client_id = p_user and status in ('open', 'quoted', 'review');
    end if;
  end if;

  begin
    v_what := case when p_side = 'shopper' then 'Quoting' else 'New requests' end;
    perform public.queue_push(p_user, p_side,
      case when v_suspend then case when p_side = 'shopper' then 'Your shopper account is suspended' else 'Your account is suspended' end
        when v_until is not null then v_what || ' paused until ' || to_char(v_until, 'FMDD Mon')
        else 'You got a strike' end,
      'Strike ' || v_n || ' of 3. See why in your Profile. You can appeal.',
      case when p_side = 'shopper' then '/shopper/profile' else '/me' end, 'strike', null,
      case when p_side = 'shopper' then 'deals' else 'messages' end);
  exception when others then
    raise warning 'push: %', sqlerrm;
  end;
  begin
    perform public.queue_email(p_user, p_side, 'strike', 'strike:' || v_id, null, jsonb_build_object('reason', left(btrim(coalesce(p_reason, '')), 300),
      'n', v_n::text, 'suspended', v_suspend, 'until', case when v_until is not null then to_char(v_until, 'FMDD Mon') end));
  exception when others then
    raise warning 'email: %', sqlerrm;
  end;
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.remove_strike(p_strike uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  k public.strikes;
  v_n integer;
  v_stay boolean;
  v_was boolean;
begin
  select * into k from public.strikes where id = p_strike;
  perform 1 from public.profiles where id = k.user_id for no key update;
  if k.side = 'shopper' then
    perform public.lock_deals(k.user_id);
  end if;
  update public.strikes set status = 'removed', ended_at = now() where id = p_strike and status <> 'removed';
  if not found then
    return;
  end if;
  v_n := public.count_strikes(k.user_id, k.side);
  v_stay := v_n >= 3 or exists (select 1 from public.strikes where user_id = k.user_id and side = k.side and status = 'active' and fraud);
  if k.side = 'shopper' then
    select suspended into v_was from public.shoppers where id = k.user_id;
    update public.shoppers set strikes = v_n, quoting_paused = false, paused_until = null, suspended = suspended and v_stay where id = k.user_id;
    if v_was and not v_stay then
      -- it was a mistake: the badge comes back too
      update public.shoppers set vetted = vetted or coalesce(was_vetted, false), was_vetted = null where id = k.user_id;
      perform public.unfreeze_deals(k.user_id);
    end if;
  else
    update public.client_limits set strikes = v_n, paused_until = null, suspended = suspended and v_stay where user_id = k.user_id;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.lift_suspension(p_user uuid, p_side text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if p_side = 'shopper' then
    perform public.lock_deals(p_user);
    update public.shoppers set suspended = false, quoting_paused = false, paused_until = null, was_vetted = null where id = p_user and suspended;
  else
    update public.client_limits set suspended = false, paused_until = null where user_id = p_user and suspended;
  end if;
  if not found then
    raise exception 'Already lifted';
  end if;
  -- with 3 they'd have no way to get another: the oldest drops off
  perform public.drop_oldest_strike(p_user, p_side);
  if p_side = 'shopper' then
    update public.shoppers set strikes = public.count_strikes(p_user, p_side) where id = p_user;
    perform public.unfreeze_deals(p_user);
  else
    update public.client_limits set strikes = public.count_strikes(p_user, p_side) where user_id = p_user;
  end if;
  perform public.queue_email(p_user, p_side, 'account_open', 'account_open:' || p_side || ':' || p_user || ':' || extract(epoch from now())::bigint, null, '{}');
  perform public.queue_push(p_user, p_side, 'Your account is open again', case when p_side = 'shopper' then 'You can send quotes.' else 'You can send requests.' end,
    case when p_side = 'shopper' then '/shopper' else '/me' end, 'strike', null, case when p_side = 'shopper' then 'deals' else 'messages' end);
end;
$function$;

CREATE OR REPLACE FUNCTION public.give_strike(p_user uuid, p_side text, p_reason text, p_deal uuid DEFAULT NULL::uuid, p_fraud boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Say why. They see this.';
  end if;
  perform 1 from public.profiles where id = p_user for no key update;
  if exists (select 1 from public.strikes where user_id = p_user and side = p_side and flag_id is null and reason = left(btrim(p_reason), 1000) and created_at > now() - interval '2 minutes') then
    raise exception 'You just gave this strike.';
  end if;
  if public.add_strike(p_user, p_side, p_reason, p_deal, p_fraud) is null then
    raise exception 'They''re already suspended.';
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.take_off_strike(p_strike uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  k public.strikes;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  -- the person first, then the strike: the same order as everywhere else
  perform 1 from public.profiles p join public.strikes s on s.user_id = p.id where s.id = p_strike for no key update of p;
  select * into k from public.strikes where id = p_strike for update;
  if not found or k.status <> 'active' then
    raise exception 'This strike is already gone.';
  end if;
  if k.appeal_status = 'open' then
    perform public.decide_strike(p_strike, true); -- they appealed it: that's our answer
    return;
  end if;
  perform public.remove_strike(p_strike);
  perform public.email_answer(p_strike, 'removed');
  perform public.queue_push(k.user_id, k.side, 'Your strike was removed', 'Our team took it off.',
    case when k.side = 'shopper' then '/shopper/profile' else '/me' end, 'strike', null, case when k.side = 'shopper' then 'deals' else 'messages' end);
end;
$function$;

CREATE OR REPLACE FUNCTION public.decide_strike(p_strike uuid, p_remove boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  k public.strikes;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if p_remove is null then
    raise exception 'Pick an answer.';
  end if;
  -- the person first, then the strike: the same order as everywhere else
  perform 1 from public.profiles p join public.strikes s on s.user_id = p.id where s.id = p_strike for no key update of p;
  select * into k from public.strikes where id = p_strike for update;
  if not found or k.appeal_status is distinct from 'open' then
    raise exception 'No appeal waiting';
  end if;
  update public.strikes set appeal_status = case when p_remove then 'removed' else 'kept' end where id = p_strike;
  update public.chat_flags set appeal_status = case when p_remove then 'removed' else 'kept' end where id = k.flag_id;
  if p_remove then
    perform public.remove_strike(p_strike);
  end if;
  perform public.email_answer(p_strike, case when p_remove then 'approved' else 'rejected' end);
  perform public.queue_push(k.user_id, k.side, case when p_remove then 'Appeal approved' else 'Appeal rejected' end,
    case when p_remove then 'Your strike was removed.' else 'Your strike stays.' end,
    case when k.side = 'shopper' then '/shopper/profile' else '/me' end, 'strike', null, case when k.side = 'shopper' then 'deals' else 'messages' end);
end;
$function$;

-- 8. vetted needs a rating, not just no bad one
CREATE OR REPLACE FUNCTION public.apply_for_vetting()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  s public.shoppers;
begin
  select * into s from public.shoppers where id = (select auth.uid()) for update;
  if not found then
    raise exception 'Shoppers only';
  end if;
  if s.vetted then
    raise exception 'You''re already vetted';
  end if;
  if s.vetting_applied_at is not null then
    raise exception 'Already sent. We''ll let you know.';
  end if;
  if s.photo_url is null
    or char_length(coalesce(s.bio, '')) < 20
    or coalesce(array_length(s.worlds, 1), 0) < 2
    or coalesce(array_length(s.portfolio, 1), 0) < 3
    or s.finds < 3
    or coalesce(s.rating_avg, 0) < 4.5
    or s.strikes > 0 then
    raise exception 'Finish the checklist first';
  end if;
  update public.shoppers set vetting_applied_at = now() where id = s.id;
end;
$function$;

-- 9. our team's private note on a report could be read by both people on the
-- deal. It now has its own table, only for our team.
create table public.report_notes (
  report_id uuid primary key references public.deal_reports (id) on delete cascade,
  note text not null check (char_length(note) <= 1000)
);
alter table public.report_notes enable row level security;
revoke all on public.report_notes from anon, authenticated;
grant select on public.report_notes to authenticated;
create policy "report notes: only our team" on public.report_notes for select to authenticated using (public.is_admin());
insert into public.report_notes (report_id, note) select id, admin_note from public.deal_reports where admin_note is not null;
update public.deal_reports set admin_note = null where admin_note is not null;
CREATE OR REPLACE FUNCTION public.resolve_report(p_report uuid, p_outcome text, p_amount numeric, p_note text, p_shopper_covers boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        resolved_at = now()
    where id = p_report;
  insert into public.report_notes (report_id, note)
    select p_report, left(trim(p_note), 1000) where trim(p_note) <> ''
    on conflict (report_id) do update set note = excluded.note;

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
$function$;
