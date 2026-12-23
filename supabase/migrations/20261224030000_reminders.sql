-- Alerts the app sends by itself (HEIS, 23 Dec 2026): new open requests for
-- shoppers, new pieces for clients, and reminders when something waits.
-- - Every 10 minutes the database looks for what's due (send_reminders).
-- - Each reminder goes once, several of a kind become one alert, and it's
--   gone the moment the thing is done.
-- - Only between 8:00 and 21:00 where the person is.
-- - To change a time or switch one off: edit alert_times in Supabase.
--   To stop them all: select cron.unschedule('reminders');

create table public.alert_times (
  name text primary key,
  wait interval not null,
  is_on boolean not null default true,
  about text not null
);
insert into public.alert_times (name, wait, about) values
  ('draft', '3 hours', 'Client: a request started but not sent, this long after the last change (drafts clear after 24 hours)'),
  ('quote', '24 hours', 'Client: a quote not answered, this long before it expires'),
  ('arrived', '1 day', 'Client: delivered but not finished, this long after Delivered (it finishes by itself after 3 days)'),
  ('cancel', '8 hours', 'Shopper: a cancel request not answered (the deal cancels by itself after 24 hours)'),
  ('start', '2 days', 'Shopper: an accepted deal that never moved to Sourcing'),
  ('chat', '1 day', 'Both: a chat message not opened'),
  ('requests', '30 minutes', 'Shopper: new open requests. The first goes straight away, more within this time wait and go as one'),
  ('drops', '1 day', 'Client: new pieces in their worlds, at most once in this time');

-- what was sent, so nothing goes twice
create table public.push_log (
  user_id uuid not null references public.profiles (id) on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- a request being written: only its name, so the app can remind you. The
-- rest of the draft stays on the device.
create table public.request_drafts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  piece text not null,
  saved_at timestamptz not null default now()
);

alter table public.alert_times enable row level security;
alter table public.push_log enable row level security;
alter table public.request_drafts enable row level security;
revoke all on public.alert_times, public.push_log, public.request_drafts from public, anon, authenticated;
grant select on public.request_drafts to authenticated;
create policy "own draft" on public.request_drafts
  for select to authenticated using (user_id = (select auth.uid()));

-- saves the draft's name; an empty one clears it
create function public.save_draft(p_piece text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_piece text := left(trim(coalesce(p_piece, '')), 80);
begin
  if auth.uid() is null then
    return;
  end if;
  if v_piece = '' then
    delete from public.request_drafts where user_id = auth.uid();
  else
    insert into public.request_drafts (user_id, piece) values (auth.uid(), v_piece)
    on conflict (user_id) do update set piece = excluded.piece, saved_at = now();
  end if;
end;
$$;

-- ------------------------------------------------------------------
-- What time it is where the person is: phones now say their time zone
-- ------------------------------------------------------------------
alter table public.push_phones add column tz text;

drop function public.save_push(text, text, text, text);
create function public.save_push(p_endpoint text, p_p256dh text, p_auth text, p_side text, p_tz text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_tz text := left(p_tz, 60);
begin
  if v_me is null or p_side not in ('client', 'shopper')
    or char_length(p_endpoint) > 1000 or char_length(p_p256dh) > 200 or char_length(p_auth) > 100
    or p_endpoint !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
  then
    raise exception 'That phone can''t be added.';
  end if;
  begin
    perform now() at time zone v_tz;
  exception when others then
    v_tz := null; -- not a time zone we know
  end;
  insert into public.push_phones as p (endpoint, user_id, p256dh, auth, sides, tz)
  values (p_endpoint, v_me, p_p256dh, p_auth, array[p_side], v_tz)
  on conflict (endpoint) do update set
    user_id = v_me,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    -- someone else signed in on this phone: start again with their side only
    sides = case when p.user_id <> v_me then array[p_side]
                 when p_side = any (p.sides) then p.sides
                 else p.sides || p_side end,
    tz = coalesce(excluded.tz, p.tz),
    seen_at = now();
  -- the 10 phones used last
  delete from public.push_phones where endpoint in (
    select endpoint from public.push_phones where user_id = v_me order by seen_at desc offset 10
  );
end;
$$;

-- between 8:00 and 21:00 there? Not known yet (null) until the app is opened once more.
create function public.is_daytime(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select extract(hour from now() at time zone p.tz) between 8 and 20
  from public.push_phones p
  where p.user_id = p_user and p.tz is not null
  order by p.seen_at desc limit 1;
$$;

-- ------------------------------------------------------------------
-- New open requests: every shopper who can quote, except the one asking
-- ------------------------------------------------------------------
create function public.push_open_requests()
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
      and coalesce(public.is_daytime(s.id), true)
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

create or replace function public.push_on_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.shopper_id is null then
    perform public.push_open_requests();
  elsif new.shopper_id <> new.client_id then
    -- sent to one shopper. No client name: the app only shows it once there's a deal.
    perform public.queue_push(new.shopper_id, 'shopper', 'New request for you', new.title,
      '/shopper/requests', 'request-' || new.id, new.id, 'requests');
  end if;
  delete from public.request_drafts where user_id = new.client_id; -- it's sent now
  return null;
exception when others then
  raise warning 'push: %', sqlerrm;
  return null;
end;
$$;
drop trigger requests_push on public.requests;
create trigger requests_push after insert on public.requests
  for each row execute function public.push_on_request();

-- ------------------------------------------------------------------
-- New pieces in your worlds: one alert, at most once a day. Waits until
-- half an hour after the last one was published, so a big batch is one.
-- ------------------------------------------------------------------
create function public.push_drops()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wait interval;
  v_client record;
  v_count integer;
  v_name text;
  v_id uuid;
  v_photo text;
begin
  select wait into v_wait from public.alert_times where name = 'drops' and is_on;
  if v_wait is null
    or not exists (select 1 from public.items where state = 'published' and published_at > now() - interval '2 days')
    or exists (select 1 from public.items where state = 'published' and published_at > now() - interval '30 minutes')
  then
    return;
  end if;
  for v_client in
    select p.id, p.worlds, l.sent_at from public.profiles p
    left join public.push_log l on l.user_id = p.id and l.key = 'drops'
    where cardinality(p.worlds) > 0
      and (l.sent_at is null or l.sent_at <= now() - v_wait)
      and public.wants_push(p.id, 'client', 'drops')
      and public.is_daytime(p.id)
  loop
    select count(*), (array_agg(i.name order by i.published_at desc))[1],
      (array_agg(i.id order by i.published_at desc))[1], (array_agg(i.photos[1] order by i.published_at desc))[1]
    into v_count, v_name, v_id, v_photo
    from public.items i
    where i.state = 'published' and i.worlds && v_client.worlds
      and i.published_at > greatest(v_client.sent_at, now() - interval '2 days');
    continue when v_count = 0;
    insert into public.push_log (user_id, key) values (v_client.id, 'drops')
    on conflict (user_id, key) do update set sent_at = now();
    perform public.queue_push(v_client.id, 'client',
      case when v_count = 1 then 'New in your worlds' else v_count || ' new pieces in your worlds' end,
      left(v_name, 80) || case when v_count = 1 then '' else ' and ' || (v_count - 1) || ' more' end,
      case when v_count = 1 then '/p/' || v_id else '/' end, 'drops', null, 'drops', null, v_photo);
  end loop;
end;
$$;

-- ------------------------------------------------------------------
-- Reminders: everything waiting on someone right now
-- ------------------------------------------------------------------
create function public.due_reminders()
returns table (user_id uuid, side text, setting text, kind text, key text, title text, body text, path text, tag text, request_id uuid, face text)
language sql
stable
security definer
set search_path = ''
as $$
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
  where t.name = 'start' and d.stage = 'accepted' and d.cancel_requested_at is null and d.created_at < now() - t.wait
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

create function public.send_reminders()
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
        and public.is_daytime(r.user_id)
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
          when 'cancel' then ' cancel requests to answer' when 'start' then ' deals to start' else ' chats waiting for you' end,
        case v_due.kind when 'quote' then 'Less than a day left to accept' when 'arrived' then 'Tap Item arrived, or report a problem'
          when 'cancel' then 'Answer, or they cancel by themselves' when 'start' then 'Move them to Sourcing when you start'
          else 'Open them to answer' end,
        case when v_due.side = 'client' then '/orders' else '/shopper/deals' end, 'waiting-' || v_due.kind, null, v_due.setting);
    end if;
  end loop;

  perform public.push_open_requests(); -- the ones that waited to go as one, or for the morning
  perform public.push_drops();
end;
$$;

revoke execute on function
  public.save_draft(text), public.save_push(text, text, text, text, text), public.is_daytime(uuid), public.push_open_requests(),
  public.push_drops(), public.due_reminders(), public.send_reminders()
  from public, anon, authenticated;
grant execute on function public.save_draft(text), public.save_push(text, text, text, text, text) to authenticated;

select cron.schedule('reminders', '*/10 * * * *', 'select public.send_reminders()');
