-- Reminders for the client to confirm delivery, so their shopper gets paid:
-- - Delivered: alert and email at once (as before)
-- - 1 day later: alert. Luxury pieces: again after 3 days
-- - the last day (day 2, luxury day 6): alert and email (as before)
-- - still Shipped after 5 and 10 days: "Has it arrived?", day 10 by email too
-- The alerts open the deal at the confirm step (?confirm=1). None once they
-- confirmed or reported a problem.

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
  select d.client_id, 'client', 'quotes', 'arrived', case when d.luxury and d.delivered_at < now() - interval '3 days' then 'arrived3:' else 'arrived:' end || d.id, 'Has it arrived?', -- luxury pieces: again after 3 days
    d.item || ' · Confirm delivery' || case when d.pay_state = 'paid' then ' so your shopper gets paid' else ' and rate shopper' end || ', or report a problem', '/chats/' || d.id || '?confirm=1', 'order-' || d.id, d.request_id, d.photo_url
  from d, t
  where t.name = 'arrived' and d.stage = 'delivered' and not d.payout_hold and d.delivered_at < now() - t.wait
  union all
  select d.shopper_id, 'shopper', 'deals', 'cancel', 'cancel:' || d.id || d.cancel_requested_at, d.client || ' asked to cancel',
    d.item || case when public.is_bought(d.id) then ' · Answer, or our team decides'
      when public.can_prove_bought(d.id) then ' · Answer, or it cancels by itself. Already bought it? Send your receipt now.'
      else ' · Answer, or it cancels by itself' end, '/shopper/chats/' || d.id || case when public.can_prove_bought(d.id) then '?receipt=1' else '' end, 'order-' || d.id, d.request_id, d.avatar_url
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

CREATE OR REPLACE FUNCTION public.last_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d record;
begin
  for d in
    select id, moved_at from public.deals
    where status = 'active' and stage = 'accepted' and moved_at < now() - interval '2 days'
      and cancel_requested_at is null and not luxury and frozen_at is null
  loop
    if public.queue_deal_email(d.id, 'shopper', 'start_last', d.id || ':' || extract(epoch from d.moved_at)::bigint) then
      insert into public.messages (deal_id, sender_id, kind, body)
      values (d.id, null, 'system', 'Last reminder: the shopper has about a day to start, or this deal is cancelled.');
    end if;
  end loop;
  for d in
    select id, pay_state from public.deals
    where status = 'active' and stage = 'delivered' and not payout_hold
      and delivered_at < now() - case when luxury then interval '6 days' else interval '2 days' end
      and delivered_at > now() - case when luxury then interval '166 hours' else interval '70 hours' end
      and coalesce(public.is_daytime(client_id), true)
  loop
    if public.queue_deal_email(d.id, 'client', 'arrived_last', d.id::text, jsonb_build_object('paid', d.pay_state = 'paid')) then
      insert into public.messages (deal_id, sender_id, kind, body)
      values (d.id, null, 'system', 'Last reminder: tap "Confirm delivery and rate shopper", or report a problem. This deal finishes by itself within a day.');
    end if;
  end loop;
end;
$function$;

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

  -- the same question for the client, on the same days, by email too on day 10
  for d in
    select x.id, x.title, x.moved_at, x.client_id, x.request_id, x.pay_state from public.deals x
    where x.status = 'active' and x.stage = 'shipped' and not x.payout_hold
      and x.moved_at < now() - interval '5 days' and x.moved_at > now() - interval '14 days'
      and coalesce(public.is_daytime(x.client_id), true)
  loop
    v_days := case when d.moved_at < now() - interval '10 days' then 10 else 5 end;
    if public.first_time('came' || v_days || ':' || d.id) then
      perform public.queue_push(d.client_id, 'client', 'Has it arrived?', left(d.title, 80) || ' · Confirm delivery' || case when d.pay_state = 'paid' then ' so your shopper gets paid' else ' and rate shopper' end || ', or report a problem',
        '/chats/' || d.id || '?confirm=1', 'order-' || d.id, d.request_id, 'quotes');
      if v_days = 10 then
        perform public.queue_deal_email(d.id, 'client', 'has_arrived', d.id::text, jsonb_build_object('paid', d.pay_state = 'paid'));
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
    when j.kind in ('start_last', 'stuck', 'admin_stuck', 'mark_delivered', 'has_arrived', 'cancel_ask', 'arrived_last', 'delivered', 'shipped', 'slow_check', 'price_ask', 'label', 'store_paid', 'label_extra') then exists (
      select 1 from public.deals d
      where d.id = j.deal_id and case j.kind
        when 'start_last' then d.status = 'active' and d.stage = 'accepted'
        when 'cancel_ask' then d.status = 'active' and d.cancel_requested_at is not null
        when 'has_arrived' then d.status = 'active' and d.stage = 'shipped' and not d.payout_hold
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

CREATE OR REPLACE FUNCTION public.email_delivered(p_deal uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public.queue_deal_email(p_deal, 'client', 'delivered', p_deal::text,
    (select jsonb_build_object('days', case when luxury then 7 else 3 end, 'paid', pay_state = 'paid') from public.deals where id = p_deal));
exception when others then
  raise warning 'email: %', sqlerrm; -- never stop the stage itself
end;
$function$;
