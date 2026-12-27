-- HEIS, 26 Dec 2026, after testing.

-- ------------------------------------------------------------------
-- A new price before buying: the client pays the difference and nothing on
-- top. The service and international fees stay what they were at Accept.
-- ------------------------------------------------------------------
create or replace function public.price_extra(p_deal uuid)
returns table (main uuid, item numeric, service numeric, abroad numeric, total numeric)
language sql stable security definer
set search_path = ''
as $$
  select p.id, a.price - p.item_price, 0::numeric, 0::numeric, a.price - p.item_price
  from public.price_asks a
  join public.payments p on p.deal_id = a.deal_id and p.status = 'paid'
  where a.deal_id = p_deal and a.status = 'asked';
$$;

-- ------------------------------------------------------------------
-- When we pay, a label dearer than the quote is ours to cover, or our team
-- finds a cheaper courier. Nothing comes off the shopper's pay any more.
-- (deal_buyers.ship_extra stays for the deals that already agreed to it.)
-- ------------------------------------------------------------------
drop function public.ask_extra(uuid, numeric);
drop function public.answer_extra(uuid, boolean, text);
drop function public.label_terms(uuid);
update public.deal_buyers set extra_state = null, extra_cost = null, extra_note = null where label_at is null and extra_state is not null;
alter table public.payment_settings drop column label_cover;

-- For our team: about what we keep on this deal if the label costs no more
-- than the quote. The fees, our part of the shopper's fee, minus the card fees.
create function public.label_margin(p_deal uuid)
returns numeric
language sql stable security definer
set search_path = ''
as $$
  select case when public.is_admin() then round(p.service_fee + p.international_fee
    + p.shopper_fee - round(p.shopper_fee * s.company_share, 2)
    + coalesce((select sum(l.amount) from public.money_log l
        where l.kind = 'stripe_fee' and l.payment_id in (select x.id from public.payments x where x.id = p.id or (x.extra_of = p.id and x.problem is null))), 0), 2) end
  from public.payments p cross join public.payment_settings s
  where p.deal_id = p_deal and p.status = 'paid';
$$;
revoke execute on function public.label_margin(uuid) from public, anon, authenticated;
grant execute on function public.label_margin(uuid) to authenticated;

drop function public.send_label(uuid, numeric, text, text, text, boolean);
CREATE OR REPLACE FUNCTION public.send_label(p_deal uuid, p_amount numeric, p_courier text, p_tracking text, p_path text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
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
  update public.deal_buyers set label = coalesce(label, p_amount), label_path = p_path, label_courier = v_courier, label_tracking = v_tracking, label_at = now()
    where deal_id = p_deal;
  update public.deals set moved_at = now() where id = p_deal; -- the shopper's time starts now
  perform public.queue_push(d.shopper_id, 'shopper', 'Your shipping label is ready', left(d.title, 80) || ' · Print it and send the parcel',
    '/shopper/chats/' || d.id, 'label-' || d.id, d.request_id, 'deals');
  perform public.queue_deal_email(p_deal, 'shopper', 'label', p_deal || ':' || extract(epoch from now())::bigint,
    jsonb_build_object('courier', v_courier, 'tracking', v_tracking));
end;
$$;
revoke execute on function public.send_label(uuid, numeric, text, text, text) from public, anon, authenticated;
grant execute on function public.send_label(uuid, numeric, text, text, text) to authenticated;

-- ------------------------------------------------------------------
-- "Item arrived" is now "Confirm delivery and rate shopper", in every alert and chat line
-- ------------------------------------------------------------------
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
    d.item || ' · Confirm delivery and rate shopper, or report a problem', '/chats/' || d.id, 'order-' || d.id, d.request_id, d.photo_url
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
      and cancel_requested_at is null and not luxury and frozen_at is null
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
      values (d.id, null, 'system', 'Last reminder: tap "Confirm delivery and rate shopper", or report a problem. This deal finishes by itself within a day.');
    end if;
  end loop;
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
$$;

CREATE OR REPLACE FUNCTION public.send_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_due record;
begin
  delete from public.request_drafts where saved_at < now() - interval '24 hours';
  delete from public.push_log where sent_at < now() - interval '60 days';

  for v_due in
    with due as (
      select r.* from public.due_reminders() r
      where not exists (select 1 from public.push_log l where l.user_id = r.user_id and l.key = r.key)
        and public.wants_push(r.user_id, r.side, r.setting)
        and (r.side = 'shopper' or public.is_daytime(r.user_id))
    ), sent as (
      insert into public.push_log (user_id, key) select due.user_id, due.key from due
      on conflict do nothing returning push_log.user_id, push_log.key
    )
    select due.user_id, due.side, due.setting, due.kind, count(*) as n, min(due.title) as title, min(due.body) as body,
      min(due.path) as path, min(due.tag) as tag, (array_agg(due.request_id))[1] as request_id, min(due.face) as face
    from due join sent on sent.user_id = due.user_id and sent.key = due.key
    group by due.user_id, due.side, due.setting, due.kind
  loop
    if v_due.n = 1 then
      perform public.queue_push(v_due.user_id, v_due.side, v_due.title, v_due.body, v_due.path, v_due.tag, v_due.request_id, v_due.setting, v_due.face);
    else
      perform public.queue_push(v_due.user_id, v_due.side,
        v_due.n || case v_due.kind when 'quote' then ' quotes end soon' when 'arrived' then ' orders to check'
          when 'cancel' then ' cancel requests to answer' when 'start' then ' deals to start'
          when 'stuck' then ' deals need an update' else ' chats waiting for you' end,
        case v_due.kind when 'quote' then 'Less than a day left to accept' when 'arrived' then 'Confirm delivery and rate shopper, or report a problem'
          when 'cancel' then 'Answer, or they cancel by themselves' when 'start' then 'Move them to Sourcing when you start'
          when 'stuck' then 'Move them on, or message your clients'
          else 'Open them to answer' end,
        case when v_due.side = 'client' then '/orders' else '/shopper/deals' end, 'waiting-' || v_due.kind, null, v_due.setting);
    end if;
  end loop;

  perform public.push_open_requests(); -- the ones that waited to go as one
  perform public.push_drops();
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
      then ' Check your piece, then tap "Confirm delivery and rate shopper". It finishes by itself in ' || case when v_deal.luxury then 7 else 3 end || ' days unless a problem is reported.'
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
