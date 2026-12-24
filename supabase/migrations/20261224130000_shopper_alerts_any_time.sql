-- Shoppers get their alerts at any time of day (HEIS, 24 Dec 2026): new
-- requests, reminders and last reminders. It goes by the side an alert is
-- for, so a client's reminders still wait for the day (8:00 to 21:00).
-- Same functions as before otherwise: requests close together still go as
-- one, and everyone's own switches still count.

create or replace function public.push_open_requests()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wait interval;
  v_shopper record;
  v_count integer;
  v_title text;
  v_request uuid;
begin
  select wait into v_wait from public.alert_times where name = 'requests' and is_on;
  if v_wait is null then
    return;
  end if;
  for v_shopper in
    select s.id, l.sent_at from public.shoppers s
    left join public.push_log l on l.user_id = s.id and l.key = 'requests'
    where not s.suspended and not s.quoting_paused
      and (l.sent_at is null or l.sent_at <= now() - v_wait)
      and public.wants_push(s.id, 'shopper', 'requests')
  loop
    select count(*), (array_agg(r.title order by r.created_at desc))[1], (array_agg(r.id order by r.created_at desc))[1]
    into v_count, v_title, v_request
    from public.requests r
    where r.status in ('open', 'quoted') and r.shopper_id is null and r.client_id <> v_shopper.id
      and r.created_at > greatest(v_shopper.sent_at, now() - interval '12 hours')
      and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_shopper.id);
    continue when v_count = 0;
    insert into public.push_log (user_id, key) values (v_shopper.id, 'requests')
    on conflict (user_id, key) do update set sent_at = now();
    perform public.queue_push(v_shopper.id, 'shopper',
      case when v_count = 1 then 'New request' else v_count || ' new requests' end,
      left(v_title, 80) || case when v_count = 1 then ' · Send a quote' else ' and ' || (v_count - 1) || ' more' end,
      '/shopper/requests', 'new-requests', case when v_count = 1 then v_request end, 'requests');
  end loop;
end;
$$;

create or replace function public.send_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
        case v_due.kind when 'quote' then 'Less than a day left to accept' when 'arrived' then 'Tap Item arrived, or report a problem'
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
      and cancel_requested_at is null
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
